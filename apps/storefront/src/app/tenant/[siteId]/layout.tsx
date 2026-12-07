import { googleFontsHref, SiteFooter, SiteHeader, ThemeRoot } from '@commerceos/blocks';
import type { Metadata, Viewport } from 'next';
import { CartLink } from '@/components/cart-link';
import { absoluteUrl, getSite, renderCtx } from '@/lib/site';

type Props = { params: Promise<{ siteId: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const site = await getSite((await params).siteId);
  return {
    metadataBase: new URL(absoluteUrl(site, '/')),
    title: { default: site.name, template: `%s · ${site.name}` },
    openGraph: { siteName: site.name, type: 'website' },
    manifest: '/manifest.webmanifest',
    appleWebApp: { capable: true, title: site.name },
  };
}

export async function generateViewport({ params }: Props): Promise<Viewport> {
  const site = await getSite((await params).siteId);
  return { themeColor: site.theme.colors.background };
}

export default async function SiteLayout({ children, params }: Props & { children: React.ReactNode }) {
  const site = await getSite((await params).siteId);
  const ctx = renderCtx(site);
  return (
    <>
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={googleFontsHref(site.theme)} precedence="default" />
      <ThemeRoot theme={site.theme} className="flex min-h-dvh flex-col">
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:p-3">Skip to content</a>
        <SiteHeader name={site.name} logoPath={site.logoPath} menu={site.menus.header} ctx={ctx} cart={<CartLink />} />
        <main id="main" className="flex-1">{children}</main>
        <SiteFooter name={site.name} menu={site.menus.footer} legalName={site.legalName} />
      </ThemeRoot>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: JSON.stringify({ '@context': 'https://schema.org', '@type': 'Organization', name: site.legalName || site.name, url: absoluteUrl(site, '/') }).replace(/</g, '\\u003c') }}
      />
      <script dangerouslySetInnerHTML={{ __html: "if('serviceWorker' in navigator){addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}" }} />
    </>
  );
}

export async function generateStaticParams() {
  return []; // rendered on first request, then cached (ISR)
}
