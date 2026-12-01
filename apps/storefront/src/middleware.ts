import { NextResponse, type NextRequest } from 'next/server';
import { normalizeHost } from '@/lib/host';
import { storefrontRpc } from '@/lib/storefront-api';

// Per-isolate cache of host → site (docs/01-architecture.md §1.3). Redis-backed in Sprint 3.
const cache = new Map<string, { siteId: string | null; expires: number }>();
const TTL_MS = 60_000;

export async function middleware(request: NextRequest) {
  const root = process.env.NEXT_PUBLIC_STORE_ROOT_DOMAIN ?? 'commerceos.store';
  const host = normalizeHost(request.headers.get('host'), root);
  if (!host) return NextResponse.rewrite(new URL('/not-found-store', request.url));

  let entry = cache.get(host);
  if (!entry || entry.expires < Date.now()) {
    const rows = await storefrontRpc<{ site_id: string }[]>('resolve_host', { host });
    entry = { siteId: rows?.[0]?.site_id ?? null, expires: Date.now() + TTL_MS };
    cache.set(host, entry);
  }
  if (!entry.siteId) return NextResponse.rewrite(new URL('/not-found-store', request.url));

  const url = request.nextUrl.clone();
  url.pathname = `/_sites/${entry.siteId}${request.nextUrl.pathname}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ['/((?!_next/|_sites/|not-found-store|favicon.ico|.*\\.(?:png|jpg|jpeg|svg|webp|avif|ico|woff2?)$).*)'],
};
