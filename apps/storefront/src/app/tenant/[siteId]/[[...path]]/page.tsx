import { contentDescription, normalizeContent, PageRenderer, resolveBlockData } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { absoluteUrl, getSite, renderCtx } from '@/lib/site';
import { dataSource, storefrontRpc } from '@/lib/storefront-api';

type Props = { params: Promise<{ siteId: string; path?: string[] }> };
type Page = { id: string; title: string; content: unknown; seo: { title?: string; description?: string; noindex?: boolean } | null; kind: string };

async function load(props: Props) {
  const { siteId, path } = await props.params;
  const p = `/${(path ?? []).join('/')}`;
  if (!/^\/[a-z0-9/-]*$/.test(p) || p.length > 200) notFound();
  const site = await getSite(siteId);
  const page = await storefrontRpc<Page | null>('get_page', { p_site: siteId, p_path: p }, { siteId });
  if (!page) notFound();
  return { site, page, path: p };
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const { site, page, path } = await load(props);
  const isHome = path === '/';
  const description = page.seo?.description || contentDescription(normalizeContent(page.content)) || `${page.title} · ${site.name}`;
  return {
    title: isHome ? { absolute: page.seo?.title || site.name } : page.seo?.title || page.title,
    description,
    alternates: { canonical: absoluteUrl(site, path) },
    robots: page.seo?.noindex ? { index: false } : undefined,
    openGraph: { title: page.seo?.title || page.title, description, url: absoluteUrl(site, path) },
  };
}

export default async function ContentPage(props: Props) {
  const { site, page } = await load(props);
  const content = normalizeContent(page.content);
  const data = await resolveBlockData(content, dataSource(site.id));
  if (content.sections.length === 0) {
    return <div className="mx-auto max-w-xl px-5 py-32 text-center"><h1 className="text-3xl font-semibold">{page.title}</h1></div>;
  }
  return <PageRenderer content={content} data={data} ctx={renderCtx(site)} />;
}
