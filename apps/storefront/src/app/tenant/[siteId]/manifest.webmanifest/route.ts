import { getSite } from '@/lib/site';
import { mediaUrl } from '@/lib/storefront-api';

export async function GET(_: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const site = await getSite((await params).siteId);
  const logo = mediaUrl(site.logoPath);
  const manifest = {
    name: site.name,
    short_name: site.name.slice(0, 12),
    start_url: '/',
    display: 'standalone',
    background_color: site.theme.colors.background,
    theme_color: site.theme.colors.background,
    icons: logo
      ? [{ src: logo, sizes: '512x512', type: 'image/webp', purpose: 'any' }]
      : [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
  return Response.json(manifest, { headers: { 'Content-Type': 'application/manifest+json', 'Cache-Control': 'public, max-age=3600' } });
}
