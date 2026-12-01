import { type MenuItem, normalizeContent, parseTheme } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { SiteEditor } from '@/components/website/editor/site-editor';
import { storeUrl } from '@/lib/storefront';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Edit website' };

export default async function EditorPage({ params, searchParams }: { params: Promise<{ ws: string; pageId: string }>; searchParams: Promise<{ panel?: string }> }) {
  const [{ ws, pageId }, sp] = await Promise.all([params, searchParams]);
  if (!/^[0-9a-f-]{36}$/i.test(pageId)) notFound();
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) notFound();
  const supabase = await createClient();
  const { data: page } = await supabase.from('pages').select('id, site_id, title, path, draft_content, seo').eq('id', pageId).eq('workspace_id', workspace.id).maybeSingle();
  if (!page) notFound();

  const [{ data: site }, { data: pages }, { data: menus }, { data: versions }, { data: products }, { data: collections }, { data: assets }, { data: changes }] = await Promise.all([
    supabase.from('sites').select('id, name, subdomain, status, draft_theme').eq('id', page.site_id).single(),
    supabase.from('pages').select('id, title, path').eq('site_id', page.site_id).order('path'),
    supabase.from('navigation_menus').select('key, draft_items').eq('site_id', page.site_id),
    supabase.from('page_versions').select('id, label, created_at').eq('page_id', page.id).order('created_at', { ascending: false }).limit(10),
    supabase.rpc('list_products', { p_workspace: workspace.id, p_status: 'active', p_limit: 200 }),
    supabase.from('collections').select('handle, title').eq('workspace_id', workspace.id).order('title'),
    supabase.from('assets').select('storage_path').eq('workspace_id', workspace.id).like('mime_type', 'image/%').order('created_at', { ascending: false }).limit(60),
    supabase.rpc('site_changes', { p_workspace: workspace.id, p_site: page.site_id }),
  ]);
  if (!site) notFound();
  const c = changes?.[0];
  const menu = (k: string) => ((menus ?? []).find((m) => m.key === k)?.draft_items ?? []) as MenuItem[];

  return (
    <SiteEditor
      key={page.id}
      ws={ws}
      site={{ id: site.id, name: site.name, subdomain: site.subdomain, published: site.status === 'published' }}
      storeUrl={storeUrl(site.subdomain)}
      page={{ id: page.id, title: page.title, path: page.path, seo: (page.seo ?? {}) as { title?: string; description?: string; noindex?: boolean } }}
      pages={pages ?? []}
      initialContent={normalizeContent(page.draft_content)}
      initialTheme={parseTheme(site.draft_theme)}
      menus={{ header: menu('header'), footer: menu('footer') }}
      versions={versions ?? []}
      catalog={{
        products: (products ?? []).map((p) => ({ handle: p.handle, title: p.title })),
        collections: collections ?? [],
        pages: (pages ?? []).map((p) => ({ title: p.title, path: p.path })),
        assets: (assets ?? []).map((a) => ({ path: a.storage_path })),
      }}
      supabaseUrl={process.env.NEXT_PUBLIC_SUPABASE_URL ?? ''}
      unpublished={(c?.unpublished_pages ?? 0) + (c?.theme_changed ? 1 : 0) + (c?.menus_changed ? 1 : 0)}
      initialPanel={sp.panel === 'theme' ? 'theme' : sp.panel === 'page' ? 'page' : 'sections'}
    />
  );
}
