'use server';

import { isValidSlug } from '@commerceos/auth';
import { normalizeContent, parseTheme, THEME_PRESETS } from '@commerceos/blocks';
import type { Json } from '@commerceos/db/types';
import { mergeCopy, sectionCopy, sectionRewriteTask } from '@commerceos/generator';
import { z } from 'zod';
import { runAiAction } from '@/lib/ai';
import { friendlyError, type ActionState } from '@/lib/errors';
import { ImageError, processImage } from '@/lib/images';
import { starterPages } from '@/lib/site-templates';
import { revalidateStorefront, revalidateWorkspaceStore } from '@/lib/storefront';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

// Mutations return a result and the client refreshes (see app/w/[ws]/layout.tsx).
// Edits go to drafts; publishSite makes them live and refreshes the storefront cache.

export async function createSite(_: ActionState, form: FormData): Promise<ActionState & { siteId?: string }> {
  const ws = String(form.get('ws'));
  const name = String(form.get('name') ?? '').trim();
  const subdomain = String(form.get('subdomain') ?? '').trim().toLowerCase();
  const preset = THEME_PRESETS.find((p) => p.id === form.get('preset')) ?? THEME_PRESETS[0]!;
  if (name.length < 2) return { error: 'Give your store a name.' };
  if (!isValidSlug(subdomain)) return { error: 'Use 3–40 lowercase letters, numbers or hyphens for the address.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_site', {
    p_workspace: workspace.id, p_name: name, p_subdomain: subdomain,
    p_theme: preset.theme as unknown as Json, p_pages: starterPages(workspace.businessType) as unknown as Json,
  });
  if (error || !data) return { error: friendlyError(error, 'Couldn’t create the site.') };
  return { ok: true, siteId: data };
}

export type SaveResult = { ok: true; savedAt: string } | { ok: false; error: string };

export async function savePageDraft(ws: string, pageId: string, content: unknown): Promise<SaveResult> {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) return { ok: false, error: 'You don’t have permission to edit the website.' };
  const normalized = normalizeContent(content); // never store anything the renderer wouldn't accept
  const supabase = await createClient();
  const { error, count } = await supabase
    .from('pages')
    .update({ draft_content: normalized as unknown as Json, updated_at: new Date().toISOString() }, { count: 'exact' })
    .eq('id', pageId)
    .eq('workspace_id', workspace.id);
  if (error || !count) return { ok: false, error: friendlyError(error, 'Couldn’t save the page.') };
  return { ok: true, savedAt: new Date().toISOString() };
}

export async function saveThemeDraft(ws: string, siteId: string, theme: unknown): Promise<SaveResult> {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error, count } = await supabase
    .from('sites')
    .update({ draft_theme: parseTheme(theme) as unknown as Json }, { count: 'exact' })
    .eq('id', siteId)
    .eq('workspace_id', workspace.id);
  if (error || !count) return { ok: false, error: friendlyError(error, 'Couldn’t save the theme.') };
  return { ok: true, savedAt: new Date().toISOString() };
}

export async function publishSite(ws: string, siteId: string): Promise<{ ok: true; refreshed: boolean } | { ok: false; error: string }> {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error } = await supabase.rpc('publish_site', { p_workspace: workspace.id, p_site: siteId });
  if (error) return { ok: false, error: friendlyError(error, 'Couldn’t publish. Please try again.') };
  return { ok: true, refreshed: await revalidateStorefront(siteId) };
}

const pageSchema = z.object({
  title: z.string().trim().min(1, 'Give the page a title.').max(80),
  path: z.string().trim().toLowerCase().regex(/^\/[a-z0-9]+(-[a-z0-9]+)*$/, 'Use a URL like /about-us.'),
});

export async function createPage(ws: string, siteId: string, input: { title: string; path: string }) {
  const parsed = pageSchema.safeParse(input);
  if (!parsed.success) return { ok: false as const, error: parsed.error.issues[0]?.message ?? 'Invalid page.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_page', { p_workspace: workspace.id, p_site: siteId, p_title: parsed.data.title, p_path: parsed.data.path });
  if (error || !data) return { ok: false as const, error: friendlyError(error, 'Couldn’t create the page.') };
  return { ok: true as const, id: data };
}

export async function deletePage(ws: string, pageId: string) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error, count } = await supabase.from('pages').delete({ count: 'exact' }).eq('id', pageId).eq('workspace_id', workspace.id).neq('path', '/');
  if (error || !count) return { ok: false as const, error: friendlyError(error, 'Couldn’t delete the page.') };
  return { ok: true as const };
}

const seoSchema = z.object({ title: z.string().trim().max(70).optional(), description: z.string().trim().max(200).optional(), noindex: z.boolean().optional() });

export async function savePageSettings(ws: string, pageId: string, input: { title: string; seo: z.infer<typeof seoSchema> }) {
  const seo = seoSchema.safeParse(input.seo);
  const title = input.title.trim();
  if (!seo.success || !title || title.length > 80) return { ok: false as const, error: 'Check the page title and SEO fields.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error, count } = await supabase.from('pages').update({ title, seo: seo.data as Json }, { count: 'exact' }).eq('id', pageId).eq('workspace_id', workspace.id);
  if (error || !count) return { ok: false as const, error: friendlyError(error, 'Couldn’t save page settings.') };
  return { ok: true as const };
}

const menuItem = z.object({ label: z.string().trim().min(1, 'Every menu link needs a label.').max(40, 'Menu labels can be up to 40 characters.'), href: z.string().trim().max(300).regex(/^(\/[^\s]*|https?:\/\/[^\s]+)$/, 'Links must start with / or https://') });

export async function saveMenus(ws: string, siteId: string, menus: { header: unknown; footer: unknown }) {
  const header = z.array(menuItem).max(12).safeParse(menus.header);
  const footer = z.array(menuItem).max(12).safeParse(menus.footer);
  if (!header.success || !footer.success) return { ok: false as const, error: (header.error ?? footer.error)?.issues[0]?.message ?? 'Check the menu links.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  for (const [key, items] of [['header', header.data], ['footer', footer.data]] as const) {
    const { error } = await supabase.from('navigation_menus').update({ draft_items: items as Json }).eq('site_id', siteId).eq('workspace_id', workspace.id).eq('key', key);
    if (error) return { ok: false as const, error: friendlyError(error, 'Couldn’t save the menus.') };
  }
  return { ok: true as const };
}

export async function restoreVersion(ws: string, pageId: string, versionId: number) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data: v } = await supabase.from('page_versions').select('content').eq('id', versionId).eq('page_id', pageId).eq('workspace_id', workspace.id).maybeSingle();
  if (!v) return { ok: false as const, error: 'Version not found.' };
  const res = await savePageDraft(ws, pageId, v.content);
  return res.ok ? { ok: true as const, content: normalizeContent(v.content) } : res;
}

export type SiteImage = { path: string; width: number; height: number };

export async function uploadSiteImage(ws: string, form: FormData): Promise<{ ok: true; image: SiteImage } | { ok: false; error: string }> {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) return { ok: false, error: 'You don’t have permission to upload images.' };
  const file = form.get('file');
  if (!(file instanceof File)) return { ok: false, error: 'Choose an image.' };
  try {
    const img = await processImage(Buffer.from(await file.arrayBuffer()));
    const path = `${workspace.id}/site/${crypto.randomUUID()}.webp`;
    const supabase = await createClient();
    const { error } = await supabase.storage.from('public-media').upload(path, img.data, { contentType: img.mime, cacheControl: '31536000' });
    if (error) throw new Error(error.message);
    await supabase.from('assets').insert({ workspace_id: workspace.id, storage_path: path, mime_type: img.mime, bytes: img.data.byteLength, width: img.width, height: img.height, source: 'upload' });
    return { ok: true, image: { path, width: img.width, height: img.height } };
  } catch (e) {
    if (!(e instanceof ImageError)) console.error('[site upload]', e);
    return { ok: false, error: e instanceof ImageError ? e.message : 'Upload failed. Please try again.' };
  }
}

/** Removes the generator's sample products (products edited by the merchant are no longer samples). */
export async function deleteSampleProducts(ws: string): Promise<{ ok: true; deleted: number } | { ok: false; error: string }> {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'catalog.write')) return { ok: false, error: 'You don’t have permission to delete products.' };
  const supabase = await createClient();
  const { error, count } = await supabase.from('products').delete({ count: 'exact' }).eq('workspace_id', workspace.id).eq('is_sample', true);
  if (error) return { ok: false, error: friendlyError(error, 'Couldn’t delete the samples.') };
  await revalidateWorkspaceStore(supabase, workspace.id);
  return { ok: true, deleted: count ?? 0 };
}

export type RewriteResult =
  | { ok: true; props: Record<string, unknown>; changes: { field: string; before: string; after: string }[]; credits: number }
  | { ok: false; error: string };

/** "Rewrite with AI" in the editor: new copy for one section, returned for review (nothing is saved here). */
export async function rewriteSection(ws: string, rawSection: unknown, instruction: string, pageTitle: string): Promise<RewriteResult> {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) return { ok: false, error: 'You don’t have permission to edit the website.' };
  const section = normalizeContent({ version: 1, sections: [rawSection] }).sections[0];
  if (!section) return { ok: false, error: 'This section can’t be rewritten.' };
  const task = sectionRewriteTask(section);
  if (!task) return { ok: false, error: 'This section has no text to rewrite.' };
  const res = await runAiAction(workspace, task, { section, instruction: instruction.trim().slice(0, 500), pageTitle: pageTitle.slice(0, 80) }, { regenerate: true });
  if (!res.ok) return { ok: false, error: res.error };
  const merged = normalizeContent({ version: 1, sections: [mergeCopy(section, res.output)] }).sections[0]!;
  return { ok: true, props: merged.props, changes: copyDiff(sectionCopy(section), sectionCopy(merged)), credits: res.credits };
}

function copyDiff(before: unknown, after: unknown, path = ''): { field: string; before: string; after: string }[] {
  if (typeof before === 'string' || typeof after === 'string') {
    return before !== after ? [{ field: path, before: typeof before === 'string' ? before : '', after: typeof after === 'string' ? after : '' }] : [];
  }
  const keys = new Set([...Object.keys((before ?? {}) as object), ...Object.keys((after ?? {}) as object)]);
  return [...keys].flatMap((k) => {
    const label = Array.isArray(before) || Array.isArray(after) ? `${path} ${Number(k) + 1}` : path ? `${path} › ${k}` : k;
    return copyDiff((before as Record<string, unknown> | undefined)?.[k], (after as Record<string, unknown> | undefined)?.[k], label.trim());
  });
}
