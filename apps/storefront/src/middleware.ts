import { NextResponse, type NextRequest } from 'next/server';
import { normalizeHost } from '@/lib/host';
import { storefrontRpc } from '@/lib/storefront-api';

// Per-isolate cache of host → site (docs/01-architecture.md §1.3). Redis-backed in Sprint 3.
const cache = new Map<string, { siteId: string | null; expires: number }>();
const TTL_MS = 60_000;
const MISS_TTL_MS = 5_000; // unknown hosts retry quickly, so a store is reachable seconds after its first publish

export async function middleware(request: NextRequest) {
  const root = process.env.NEXT_PUBLIC_STORE_ROOT_DOMAIN ?? 'commerceos.store';
  const host = normalizeHost(request.headers.get('host'), root);
  if (!host) return NextResponse.rewrite(new URL('/not-found-store', request.url), { status: 404 });

  let entry = cache.get(host);
  if (!entry || entry.expires < Date.now()) {
    const rows = await storefrontRpc<{ site_id: string }[]>('resolve_host', { host });
    const siteId = rows?.[0]?.site_id ?? null;
    entry = { siteId, expires: Date.now() + (siteId ? TTL_MS : MISS_TTL_MS) };
    cache.set(host, entry);
  }
  if (!entry.siteId) return NextResponse.rewrite(new URL('/not-found-store', request.url), { status: 404 });

  const url = request.nextUrl.clone();
  // No trailing slash for the homepage: "/tenant/<id>/" would trigger Next's slash redirect to an internal URL.
  const path = request.nextUrl.pathname === '/' ? '' : request.nextUrl.pathname;
  url.pathname = `/tenant/${entry.siteId}${path}`;
  return NextResponse.rewrite(url);
}

export const config = {
  matcher: ['/((?!_next/|api/revalidate|not-found-store|favicon.ico|icon.svg|.*\\.(?:png|jpg|jpeg|svg|webp|avif|ico|woff2?)$).*)'],
};
