import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ProductEditor } from '@/components/products/product-editor';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Add product' };

export default async function NewProductPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'catalog.write')) notFound();
  const supabase = await createClient();
  const { data: collections } = await supabase.from('collections').select('id, title').eq('workspace_id', workspace.id).is('rules', null).order('title');
  return <ProductEditor ws={ws} product={null} currency={workspace.currency} collections={collections ?? []} canEdit canAi />;
}
