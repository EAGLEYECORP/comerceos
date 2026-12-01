import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { storefrontRpc } from '@/lib/storefront-api';

type Page = { id: string; title: string; content: { sections?: unknown[] } | null; seo: { title?: string; description?: string } | null };

type Props = { params: Promise<{ siteId: string; path?: string[] }> };

async function loadPage({ params }: Props) {
  const { siteId, path } = await params;
  const p = `/${(path ?? []).join('/')}`;
  return storefrontRpc<Page | null>('get_page', { p_site: siteId, p_path: p }, { tags: [`site:${siteId}`] });
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const page = await loadPage(props);
  return { title: page?.seo?.title ?? page?.title, description: page?.seo?.description };
}

/** Sprint 1 placeholder: the block renderer (@commerceos/blocks) replaces this in Sprint 3. */
export default async function SitePage(props: Props) {
  const page = await loadPage(props);
  if (!page) notFound();
  return (
    <main className="mx-auto max-w-3xl px-4 py-24 text-center">
      <h1 className="text-4xl font-semibold tracking-tight">{page.title}</h1>
      <p className="mt-3 text-zinc-500">This store is getting ready. Check back soon.</p>
    </main>
  );
}
