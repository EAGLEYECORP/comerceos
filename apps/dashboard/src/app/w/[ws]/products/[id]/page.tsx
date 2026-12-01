import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductEditor } from '@/components/products/product-editor';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Edit product' };

const UUID = /^[0-9a-f-]{36}$/i;

export default async function ProductPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!UUID.test(id)) notFound();
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const [{ data: product }, { data: collections }] = await Promise.all([
    supabase.rpc('get_product_detail', { p_workspace: workspace.id, p_product: id }),
    supabase.from('collections').select('id, title').eq('workspace_id', workspace.id).is('rules', null).order('title'),
  ]);
  if (!product) notFound();
  const canEdit = hasPermission(workspace, 'catalog.write');
  return <ProductEditor key={product.updated_at} ws={ws} product={product} currency={workspace.currency} collections={collections ?? []} canEdit={canEdit} canAi={canEdit} />;
}
