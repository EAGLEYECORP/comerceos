import type { CollectionRule } from '@commerceos/db/types';
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';
import { deleteCollection } from '../actions';
import { CollectionForm } from '../collection-form';
import { ProductPicker } from './product-picker';

export default async function CollectionPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'catalog.write');
  const supabase = await createClient();
  const { data: collection } = await supabase.from('collections').select('id, title, handle, description_html, rules').eq('id', id).eq('workspace_id', workspace.id).maybeSingle();
  if (!collection) notFound();
  const { data: ids } = await supabase.rpc('collection_product_ids', { p_workspace: workspace.id, p_collection: id });
  const { data: products } = ids?.length
    ? await supabase.from('products').select('id, title').eq('workspace_id', workspace.id).in('id', ids.slice(0, 1000))
    : { data: [] as { id: string; title: string }[] };
  const order = new Map((ids ?? []).map((pid, i) => [pid, i]));
  const members = (products ?? [])
    .map((p) => ({ id: p.id, title: p.title, image_path: null }))
    .sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const rules = collection.rules as CollectionRule[] | null;

  return (
    <>
      <Link href={`/w/${ws}/products/collections`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden /> Collections
      </Link>
      <PageHeader
        title={collection.title}
        actions={canEdit && (
          <form action={deleteCollection.bind(null, ws, id)}>
            <Button type="submit" variant="ghost" className="text-danger hover:bg-danger-subtle">Delete collection</Button>
          </form>
        )}
      />
      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <CardHeader>
            <CardTitle>Products · {members.length}</CardTitle>
            {rules && <CardDescription>Products are added automatically when they match the conditions.</CardDescription>}
          </CardHeader>
          <CardContent>
            {rules ? (
              <ul className="divide-y divide-border">
                {members.map((m) => <li key={m.id} className="py-2 text-[13px]"><Link className="hover:underline" href={`/w/${ws}/products/${m.id}`}>{m.title}</Link></li>)}
                {members.length === 0 && <li className="py-3 text-[13px] text-muted-foreground">No products match yet.</li>}
              </ul>
            ) : (
              <ProductPicker ws={ws} collectionId={id} members={members} canEdit={canEdit} />
            )}
          </CardContent>
        </Card>
        <Card className="self-start">
          <CardHeader><CardTitle>Details</CardTitle></CardHeader>
          <CardContent>
            {canEdit ? <CollectionForm ws={ws} collection={{ id, title: collection.title, description_html: collection.description_html, rules }} /> : <p className="text-[13px] text-muted-foreground">/collections/{collection.handle}</p>}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
