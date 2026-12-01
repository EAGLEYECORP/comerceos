import { absoluteUrl, getSite } from '@/lib/site';

export async function GET(_: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const site = await getSite((await params).siteId);
  const body = ['User-agent: *', 'Allow: /', 'Disallow: /search', 'Disallow: /api/', '', `Sitemap: ${absoluteUrl(site, '/sitemap.xml')}`, ''].join('\n');
  return new Response(body, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'public, max-age=3600' } });
}
