import { Badge, Card, CardContent, CardHeader, CardTitle, EmptyState, PageHeader } from '@commerceos/ui';
import { ChevronLeft, Layers } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';
import { CollectionForm } from './collection-form';

export const metadata: Metadata = { title: 'Collections' };

export default async function CollectionsPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'catalog.write');
  const supabase = await createClient();
  const { data: collections } = await supabase.from('collections').select('id, title, handle, rules').eq('workspace_id', workspace.id).order('title');
  const counts = await Promise.all(
    (collections ?? []).map(async (c) => (await supabase.rpc('collection_product_ids', { p_workspace: workspace.id, p_collection: c.id })).data?.length ?? 0),
  );

  return (
    <>
      <Link href={`/w/${ws}/products`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden /> Products
      </Link>
      <PageHeader title="Collections" description="Group products for your store’s navigation and pages." />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <div>
          {collections?.length ? (
            <Card className="divide-y divide-border">
              {collections.map((c, i) => (
                <Link key={c.id} href={`/w/${ws}/products/collections/${c.id}`} className="flex items-center gap-3 px-4 py-3 hover:bg-muted/60">
                  <span className="flex size-8 items-center justify-center rounded-control bg-muted text-muted-foreground"><Layers className="size-4" aria-hidden /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{c.title}</span>
                    <span className="block text-xs text-muted-foreground">{counts[i]} {counts[i] === 1 ? 'product' : 'products'}</span>
                  </span>
                  <Badge tone={c.rules ? 'info' : 'neutral'}>{c.rules ? 'Automatic' : 'Manual'}</Badge>
                </Link>
              ))}
            </Card>
          ) : (
            <EmptyState icon={<Layers />} title="No collections yet" description="Create collections like “New arrivals” or “Summer” to organise your store." />
          )}
        </div>
        {canEdit && (
          <Card className="self-start">
            <CardHeader><CardTitle>New collection</CardTitle></CardHeader>
            <CardContent><CollectionForm ws={ws} /></CardContent>
          </Card>
        )}
      </div>
    </>
  );
}
