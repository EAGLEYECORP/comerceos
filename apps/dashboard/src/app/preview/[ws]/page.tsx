import '@commerceos/blocks/styles.css';
import type { CollectionSummary, MenuItem, ProductSummary } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { requireUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';
import { PreviewClient } from './preview-client';

export const metadata: Metadata = { title: 'Preview', robots: { index: false } };

/** Editor preview (iframe target). Renders drafts sent by the editor via postMessage. */
export default async function PreviewPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  await requireUser();
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data: site } = await supabase.from('sites').select('id, name, default_locale, default_currency').eq('workspace_id', workspace.id).maybeSingle();
  if (!site) notFound();

  const [{ data: rows }, { data: collections }, { data: menus }] = await Promise.all([
    supabase.rpc('list_products', { p_workspace: workspace.id, p_status: 'active', p_sort: 'created_desc', p_limit: 100 }),
    supabase.from('collections').select('id, handle, title').eq('workspace_id', workspace.id).order('title'),
    supabase.from('navigation_menus').select('key, draft_items').eq('site_id', site.id),
  ]);
  const products: ProductSummary[] = (rows ?? []).map((r) => ({
    handle: r.handle, title: r.title, min_price: r.min_price, max_price: r.max_price, compare_at_price: null,
    currency: r.currency, image: r.image_path, image_alt: r.image_alt, available: !r.tracks_inventory || r.on_hand > 0,
  }));
  const membership: Record<string, string[]> = {};
  await Promise.all((collections ?? []).map(async (c) => {
    const { data: ids } = await supabase.rpc('collection_product_ids', { p_workspace: workspace.id, p_collection: c.id });
    const handles = new Set((rows ?? []).filter((r) => ids?.includes(r.id)).map((r) => r.handle));
    membership[c.handle] = [...handles];
  }));
  const collectionSummaries: CollectionSummary[] = (collections ?? []).map((c) => ({
    handle: c.handle, title: c.title, image: products.find((p) => membership[c.handle]?.includes(p.handle))?.image ?? null,
  }));
  const menu = (key: string) => ((menus ?? []).find((m) => m.key === key)?.draft_items ?? []) as MenuItem[];

  return (
    <PreviewClient
      siteName={site.name}
      locale={site.default_locale}
      currency={site.default_currency}
      products={products}
      collections={collectionSummaries}
      membership={membership}
      headerMenu={menu('header')}
      footerMenu={menu('footer')}
      supabaseUrl={process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}
    />
  );
}
