import type { MenuItem } from '@commerceos/blocks';
import { PageHeader } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { MenuEditor } from '@/components/website/menu-editor';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Navigation' };

export default async function NavigationPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data: site } = await supabase.from('sites').select('id').eq('workspace_id', workspace.id).maybeSingle();
  if (!site) notFound();
  const [{ data: menus }, { data: pages }, { data: collections }] = await Promise.all([
    supabase.from('navigation_menus').select('key, draft_items').eq('site_id', site.id),
    supabase.from('pages').select('title, path').eq('site_id', site.id).order('path'),
    supabase.from('collections').select('handle, title').eq('workspace_id', workspace.id).order('title'),
  ]);
  const menu = (k: string) => ((menus ?? []).find((m) => m.key === k)?.draft_items ?? []) as MenuItem[];
  const targets = [
    ...(pages ?? []).map((p) => ({ label: p.title, href: p.path })),
    { label: 'All products', href: '/collections/all' },
    ...(collections ?? []).map((c) => ({ label: c.title, href: `/collections/${c.handle}` })),
    { label: 'Search', href: '/search' },
  ];
  return (
    <>
      <Link href={`/w/${ws}/website`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden /> Website</Link>
      <PageHeader title="Navigation" description="Menus in your store’s header and footer. Changes go live when you publish." />
      <MenuEditor ws={ws} siteId={site.id} header={menu('header')} footer={menu('footer')} targets={targets} canEdit={hasPermission(workspace, 'site.write')} />
    </>
  );
}
