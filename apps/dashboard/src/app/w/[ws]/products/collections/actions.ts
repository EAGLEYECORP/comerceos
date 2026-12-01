'use server';

// Mutations return a result and the client calls router.refresh() on success (or the action
// redirects). Every workspace page is dynamic, so there is no cache to revalidate. See the note
// in app/w/[ws]/layout.tsx about loading.tsx.

import { slugify } from '@commerceos/auth';
import type { CollectionRule } from '@commerceos/db/types';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';

const rule = z.object({ field: z.enum(['tag', 'product_type', 'vendor', 'title']), value: z.string().trim().min(1).max(100) });
const schema = z.object({
  title: z.string().trim().min(1, 'Give the collection a name.').max(120),
  description: z.string().max(5000).optional(),
  type: z.enum(['manual', 'smart']),
  rules: z.array(rule).max(10),
});

function parseForm(form: FormData) {
  const rules: CollectionRule[] = [];
  const fields = form.getAll('rule_field');
  const values = form.getAll('rule_value');
  fields.forEach((f, i) => {
    const v = String(values[i] ?? '').trim();
    if (v) rules.push({ field: String(f) as CollectionRule['field'], value: v });
  });
  return schema.safeParse({ title: form.get('title'), description: form.get('description') ?? undefined, type: form.get('type'), rules });
}

export async function createCollection(_: ActionState, form: FormData): Promise<ActionState> {
  const ws = String(form.get('ws'));
  const parsed = parseForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (parsed.data.type === 'smart' && parsed.data.rules.length === 0) return { error: 'Add at least one condition for a smart collection.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const base = slugify(parsed.data.title) || 'collection';
  let handle = base;
  for (let n = 2; n < 50; n++) {
    const { count } = await supabase.from('collections').select('id', { count: 'exact', head: true }).eq('workspace_id', workspace.id).eq('handle', handle);
    if (!count) break;
    handle = `${base}-${n}`;
  }
  const { data, error } = await supabase
    .from('collections')
    .insert({ workspace_id: workspace.id, title: parsed.data.title, handle, description_html: parsed.data.description || null, rules: parsed.data.type === 'smart' ? parsed.data.rules : null })
    .select('id')
    .single();
  if (error || !data) return { error: friendlyError(error, 'Couldn’t create the collection. You may not have permission.') };
  redirect(`/w/${ws}/products/collections/${data.id}`);
}

export async function updateCollection(_: ActionState, form: FormData): Promise<ActionState> {
  const ws = String(form.get('ws'));
  const id = String(form.get('id'));
  const parsed = parseForm(form);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  if (parsed.data.type === 'smart' && parsed.data.rules.length === 0) return { error: 'Add at least one condition for a smart collection.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error, count } = await supabase
    .from('collections')
    .update({ title: parsed.data.title, description_html: parsed.data.description || null, rules: parsed.data.type === 'smart' ? parsed.data.rules : null }, { count: 'exact' })
    .eq('id', id)
    .eq('workspace_id', workspace.id);
  if (error || !count) return { error: friendlyError(error, 'Couldn’t save. You may not have permission.') };
  return { ok: true, message: 'Collection saved' };
}

export async function deleteCollection(ws: string, id: string) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  await supabase.from('collections').delete().eq('id', id).eq('workspace_id', workspace.id);
  redirect(`/w/${ws}/products/collections`);
}

export async function setInCollection(ws: string, collectionId: string, productId: string, inCollection: boolean) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error } = inCollection
    ? await supabase.from('collection_products').upsert({ collection_id: collectionId, product_id: productId, workspace_id: workspace.id, position: 0 })
    : await supabase.from('collection_products').delete().eq('collection_id', collectionId).eq('product_id', productId);
  if (error) return { ok: false as const, error: friendlyError(error, 'Couldn’t update the collection.') };
  return { ok: true as const };
}

export async function searchProducts(ws: string, q: string) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data } = await supabase.rpc('list_products', { p_workspace: workspace.id, p_query: q.trim() || null, p_limit: 20 });
  return (data ?? []).map((r) => ({ id: r.id, title: r.title, image_path: r.image_path }));
}
