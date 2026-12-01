'use server';

// Mutations return a result and the client calls router.refresh() on success (or the action
// redirects). Every workspace page is dynamic, so there is no cache to revalidate. See the note
// in app/w/[ws]/layout.tsx about loading.tsx.

import { imageAltText, productBullets, productContent, productDescription, productSeo, productTitle, type ProductFacts } from '@commerceos/ai';
import type { SaveProductPayload } from '@commerceos/db/types';
import { z } from 'zod';
import { runAiAction } from '@/lib/ai';
import { friendlyError } from '@/lib/errors';
import { ImageError, processImage } from '@/lib/images';
import { revalidateWorkspaceStore } from '@/lib/storefront';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

// Permissions are enforced in SQL (save_product, RLS, ai_reserve); checks here give readable errors early.

const minor = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const payloadSchema = z.object({
  id: z.string().uuid().optional(),
  title: z.string().trim().min(1, 'Add a product title.').max(200),
  handle: z.string().trim().max(80),
  handle_auto: z.boolean(),
  status: z.enum(['draft', 'active', 'archived']),
  kind: z.enum(['physical', 'digital', 'service']),
  description_html: z.string().max(50_000).nullable(),
  bullets: z.array(z.string().max(300)).max(10),
  vendor: z.string().max(100).nullable(),
  product_type: z.string().max(100).nullable(),
  tags: z.array(z.string().max(50)).max(50),
  options: z.array(z.object({ name: z.string().max(50), values: z.array(z.string().max(50)).max(100) })).max(3),
  seo: z.object({ meta_title: z.string().max(200).optional(), meta_description: z.string().max(500).optional() }),
  ai_content: z.any().optional(),
  variants: z
    .array(z.object({
      id: z.string().uuid().optional(),
      title: z.string().max(200),
      sku: z.string().max(100).nullable(),
      option_values: z.record(z.string(), z.string()),
      price: minor,
      compare_at_price: minor.nullable(),
      track_inventory: z.boolean(),
      on_hand: z.number().int().min(0).max(10_000_000).nullable(),
    }))
    .min(1)
    .max(250),
  media: z.array(z.object({ asset_id: z.string().uuid(), alt_text: z.string().max(300).nullable() })).max(50),
  collection_ids: z.array(z.string().uuid()).max(100),
});

export type SaveResult = { ok: true; id: string } | { ok: false; error: string };

export async function saveProduct(
  ws: string,
  payload: SaveProductPayload,
  aiOutcomes: { generationId: string; outcome: 'accepted' | 'edited' }[] = [],
): Promise<SaveResult> {
  const parsed = payloadSchema.safeParse(payload);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    return { ok: false, error: issue?.path[0] === 'variants' ? 'Every variant needs a valid price.' : (issue?.message ?? 'Check the highlighted fields.') };
  }
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'catalog.write')) return { ok: false, error: 'You don’t have permission to edit products.' };

  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc('save_product', { p_workspace: workspace.id, p_product: parsed.data as SaveProductPayload });
  if (error || !id) return { ok: false, error: friendlyError(error, 'Couldn’t save the product. Please try again.') };

  await Promise.all([
    ...aiOutcomes.slice(0, 20).map((o) => supabase.rpc('ai_record_outcome', { p_generation: o.generationId, p_outcome: o.outcome })),
    revalidateWorkspaceStore(supabase, workspace.id),
  ]);
  return { ok: true, id };
}

export async function setProductsStatus(ws: string, ids: string[], status: 'draft' | 'active' | 'archived') {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error, count } = await supabase
    .from('products')
    .update({ status, ...(status === 'active' ? { updated_at: new Date().toISOString() } : {}) }, { count: 'exact' })
    .eq('workspace_id', workspace.id)
    .in('id', ids.slice(0, 500));
  if (error) return { ok: false as const, error: friendlyError(error, 'Couldn’t update those products.') };
  await revalidateWorkspaceStore(supabase, workspace.id);
  return { ok: true as const, count: count ?? 0 };
}

export async function deleteProducts(ws: string, ids: string[]) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error, count } = await supabase.from('products').delete({ count: 'exact' }).eq('workspace_id', workspace.id).in('id', ids.slice(0, 500));
  if (error) return { ok: false as const, error: friendlyError(error, 'Couldn’t delete those products.') };
  if (!count) return { ok: false as const, error: 'You don’t have permission to delete products.' };
  await revalidateWorkspaceStore(supabase, workspace.id);
  return { ok: true as const, count };
}

// -----------------------------------------------------------------------------
// Media
// -----------------------------------------------------------------------------
export type UploadedAsset = { asset_id: string; path: string; alt_text: null; width: number; height: number };

export async function uploadProductImages(ws: string, form: FormData): Promise<{ assets: UploadedAsset[]; errors: string[] }> {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'catalog.write')) return { assets: [], errors: ['You don’t have permission to upload images.'] };
  const files = form.getAll('files').filter((f): f is File => f instanceof File).slice(0, 20);
  const supabase = await createClient();
  const assets: UploadedAsset[] = [];
  const errors: string[] = [];

  for (const file of files) {
    try {
      const img = await processImage(Buffer.from(await file.arrayBuffer()));
      const path = `${workspace.id}/products/${crypto.randomUUID()}.webp`;
      const { error: upErr } = await supabase.storage.from('public-media').upload(path, img.data, { contentType: img.mime, cacheControl: '31536000', upsert: false });
      if (upErr) throw new Error(upErr.message);
      const { data: asset, error: dbErr } = await supabase
        .from('assets')
        .insert({ workspace_id: workspace.id, storage_path: path, mime_type: img.mime, bytes: img.data.byteLength, width: img.width, height: img.height, source: 'upload' })
        .select('id')
        .single();
      if (dbErr || !asset) {
        await supabase.storage.from('public-media').remove([path]);
        throw new Error(dbErr?.message ?? 'asset insert failed');
      }
      assets.push({ asset_id: asset.id, path, alt_text: null, width: img.width, height: img.height });
    } catch (e) {
      errors.push(`${file.name}: ${e instanceof ImageError ? e.message : 'upload failed'}`);
      if (!(e instanceof ImageError)) console.error('[upload]', file.name, e);
    }
  }
  return { assets, errors };
}

// -----------------------------------------------------------------------------
// AI
// -----------------------------------------------------------------------------
const FIELD_TASKS = { title: productTitle, description: productDescription, bullets: productBullets, seo: productSeo } as const;
export type AiField = keyof typeof FIELD_TASKS;

const facts = (f: ProductFacts): ProductFacts => ({
  ...f,
  // The merchant's own description is the main source of facts; strip markup to save tokens.
  description: f.description?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 8000) || undefined,
});

export async function generateProductContent(ws: string, input: ProductFacts, productId?: string, regenerate = false) {
  const workspace = await getWorkspace(ws);
  return runAiAction(workspace, productContent, facts(input), { entity: productId ? { type: 'product', id: productId } : undefined, regenerate });
}

export async function generateProductField(ws: string, field: AiField, input: ProductFacts, productId?: string, regenerate = false) {
  const workspace = await getWorkspace(ws);
  const task = FIELD_TASKS[field];
  if (!task) return { ok: false as const, error: 'Unknown field.' };
  // Each field task has its own output type; the editor narrows by `field`.
  return runAiAction(workspace, task as typeof productTitle, facts(input), { entity: productId ? { type: 'product', id: productId } : undefined, regenerate }) as Promise<
    { ok: true; generationId: string; output: Record<string, unknown>; cached: boolean; credits: number } | { ok: false; error: string }
  >;
}

export async function generateAltText(ws: string, assetId: string, productTitle: string) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data: asset } = await supabase.from('assets').select('storage_path').eq('id', assetId).eq('workspace_id', workspace.id).maybeSingle();
  if (!asset) return { ok: false as const, error: 'Image not found.' };
  // Send the bytes rather than a URL: the storage URL may not be reachable from the model API
  // (local or private projects). Stored images are always WebP (processImage).
  const { data: blob, error } = await supabase.storage.from('public-media').download(asset.storage_path);
  if (error || !blob) return { ok: false as const, error: 'Couldn’t read that image. Please try again.' };
  const base64 = Buffer.from(await blob.arrayBuffer()).toString('base64');
  return runAiAction(
    workspace,
    imageAltText,
    { image: { base64, mediaType: 'image/webp' }, productTitle: productTitle || 'Product' },
    { entity: { type: 'asset', id: assetId } },
  );
}

export async function recordAiOutcome(ws: string, generationId: string, outcome: 'accepted' | 'regenerated' | 'discarded') {
  await getWorkspace(ws);
  const supabase = await createClient();
  await supabase.rpc('ai_record_outcome', { p_generation: generationId, p_outcome: outcome });
}
