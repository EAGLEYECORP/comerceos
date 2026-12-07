import type { Database } from '@commerceos/db/types';
import { createServerClient } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

const PUBLIC_PATHS = [/^\/login$/, /^\/signup$/, /^\/auth\//, /^\/invite\//, /^\/api\/webhooks\//];
const AUTH_PAGES = [/^\/login$/, /^\/signup$/];

/** Refreshes the Supabase session cookie and gates authenticated routes. */
export async function updateSession(request: NextRequest) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const path = request.nextUrl.pathname;
  const isPublic = PUBLIC_PATHS.some((re) => re.test(path));

  if (!url || !key) {
    // Unconfigured (e.g. first local run): let public pages render their config error.
    return isPublic ? NextResponse.next() : redirectTo(request, '/login', NextResponse.next());
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient<Database>(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(toSet) {
        toSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
      },
    },
  });

  // getUser() validates the JWT with Supabase Auth (getSession() would trust the cookie).
  const {
    data: { user },
  } = await supabase.auth.getUser().catch(() => ({ data: { user: null } }));

  if (!user && !isPublic) {
    const next = path === '/' ? '' : `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return redirectTo(request, `/login${next}`, response);
  }
  if (user && AUTH_PAGES.some((re) => re.test(path))) {
    return redirectTo(request, '/', response);
  }
  return response;
}

function redirectTo(request: NextRequest, target: string, carry: NextResponse) {
  const redirect = NextResponse.redirect(new URL(target, request.url));
  carry.cookies.getAll().forEach((c) => redirect.cookies.set(c));
  return redirect;
}
