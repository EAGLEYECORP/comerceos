import 'server-only';
import type { Database } from '@commerceos/db/types';
import { createServerClient } from '@supabase/ssr';
import { cookies } from 'next/headers';
import { publicEnv } from '@/env';

/** User-scoped client: every query runs as the signed-in user, so RLS applies. */
export async function createClient() {
  // Read cookies first: it marks the route dynamic, so builds never try to prerender
  // authenticated pages (and never need Supabase env vars at build time).
  const cookieStore = await cookies();
  const { supabaseUrl, supabaseAnonKey } = publicEnv();
  return createServerClient<Database>(supabaseUrl, supabaseAnonKey, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll(toSet) {
        try {
          toSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch {
          // Called from a Server Component: the middleware refreshes the session instead.
        }
      },
    },
  });
}
