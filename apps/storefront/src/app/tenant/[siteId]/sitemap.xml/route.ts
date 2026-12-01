import { absoluteUrl, getSite } from '@/lib/site';
import { storefrontRpc } from '@/lib/storefront-api';

const esc = (s: string) => s.replace(/[<>&'"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!);

export async function GET(_: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  const site = await getSite(siteId);
  const rows = (await storefrontRpc<{ path: string; lastmod: string | null }[]>('sitemap', { p_site: siteId }, { siteId })) ?? [];
  const urls = [{ path: '/collections/all', lastmod: null }, ...rows]
    .map((r) => `<url><loc>${esc(absoluteUrl(site, r.path))}</loc>${r.lastmod ? `<lastmod>${new Date(r.lastmod).toISOString()}</lastmod>` : ''}</url>`)
    .join('');
  return new Response(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls}</urlset>`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'public, max-age=3600' },
  });
}
