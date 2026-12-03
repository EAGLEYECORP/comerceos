import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@commerceos/ui';
import { ExternalLink, Menu as MenuIcon, Palette, Sparkles } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { CreateSiteForm } from '@/components/website/create-site-form';
import { DeleteSamplesButton } from '@/components/website/delete-samples-button';
import { PagesList } from '@/components/website/pages-list';
import { PublishButton } from '@/components/website/publish-button';
import { storeUrl } from '@/lib/storefront';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Website' };

export default async function WebsitePage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'site.write');
  const supabase = await createClient();
  const { data: site } = await supabase.from('sites').select('id, name, subdomain, status, published_at').eq('workspace_id', workspace.id).maybeSingle();

  if (!site) {
    return (
      <>
        <PageHeader title="Website" description="Your online store, built from ready-made sections you can edit." />
        {canEdit && (
          <Card className="mb-6 max-w-2xl border-accent/40">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><Sparkles className="size-4 text-accent" /> Generate your website with AI</CardTitle>
              <CardDescription>Answer three questions and get a complete site: pages written for your business, a matching design, legal pages and sample products.</CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild size="lg"><Link href={`/w/${ws}/launch`}>Start the generator</Link></Button>
            </CardContent>
          </Card>
        )}
        <Card className="max-w-2xl">
          <CardHeader>
            <CardTitle>Or start from a template</CardTitle>
            <CardDescription>We’ll set up a home page, About and Contact pages with your products. You can change everything before going live.</CardDescription>
          </CardHeader>
          <CardContent>
            {canEdit ? <CreateSiteForm ws={ws} defaultName={workspace.name} rootDomain={process.env.NEXT_PUBLIC_STORE_ROOT_DOMAIN ?? 'commerceos.store'} /> : <p className="text-[13px] text-muted-foreground">Ask an admin to create the website.</p>}
          </CardContent>
        </Card>
      </>
    );
  }

  const [{ data: pages }, { data: changes }, { count: samples }] = await Promise.all([
    supabase.from('pages').select('id, title, path, draft_content, published_content, is_published').eq('site_id', site.id).order('path'),
    supabase.rpc('site_changes', { p_workspace: workspace.id, p_site: site.id }),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('workspace_id', workspace.id).eq('is_sample', true),
  ]);
  const c = changes?.[0];
  const pending = (c?.unpublished_pages ?? 0) + (c?.theme_changed ? 1 : 0) + (c?.menus_changed ? 1 : 0);
  const url = storeUrl(site.subdomain);
  const home = pages?.find((p) => p.path === '/');

  return (
    <>
      <PageHeader
        title="Website"
        actions={
          <>
            {site.status === 'published' && <Button asChild variant="secondary"><a href={url} target="_blank" rel="noopener noreferrer"><ExternalLink /> View store</a></Button>}
            {canEdit && home && <Button asChild variant="secondary"><Link href={`/w/${ws}/website/editor/${home.id}`}>Edit site</Link></Button>}
            {canEdit && <PublishButton ws={ws} siteId={site.id} changes={site.status === 'published' ? pending : Math.max(pending, 1)} storeUrl={url} />}
          </>
        }
      />
      {(samples ?? 0) > 0 && (
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-card border border-warning/40 bg-warning-subtle px-4 py-3 text-[13px]" data-testid="sample-notice">
          <span><strong className="font-medium">{samples} sample {samples === 1 ? 'product is' : 'products are'} in your store.</strong> Replace them with your own before you start selling.</span>
          <span className="flex gap-2">
            <Button asChild size="sm" variant="secondary"><Link href={`/w/${ws}/products`}>Review products</Link></Button>
            {canEdit && <DeleteSamplesButton ws={ws} count={samples ?? 0} />}
          </span>
        </div>
      )}
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <div className="grid content-start gap-3">
          <h2 className="text-[15px] font-semibold">Pages</h2>
          <PagesList
            ws={ws}
            siteId={site.id}
            canEdit={canEdit}
            pages={(pages ?? []).map((p) => ({ id: p.id, title: p.title, path: p.path, published: p.is_published, changed: JSON.stringify(p.draft_content) !== JSON.stringify(p.published_content) }))}
          />
        </div>
        <div className="grid content-start gap-6">
          <Card>
            <CardHeader><CardTitle>Status</CardTitle></CardHeader>
            <CardContent className="grid gap-3 text-[13px]">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Store</span>
                <Badge tone={site.status === 'published' ? 'success' : 'neutral'}>{site.status === 'published' ? 'Live' : 'Not published yet'}</Badge>
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-muted-foreground">Address</span>
                <a href={url} target="_blank" rel="noopener noreferrer" className="truncate font-mono text-xs text-accent hover:underline">{url.replace(/^https?:\/\//, '')}</a>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Unpublished changes</span>
                <span>{pending}</span>
              </div>
              {site.published_at && <p className="text-xs text-muted-foreground">Last published {new Date(site.published_at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</p>}
            </CardContent>
          </Card>
          <Card className="divide-y divide-border">
            {home && <Link href={`/w/${ws}/website/editor/${home.id}?panel=theme`} className="flex items-center gap-3 px-4 py-3 text-[13px] hover:bg-muted/60"><Palette className="size-4 text-muted-foreground" /> Theme: colors and fonts</Link>}
            <Link href={`/w/${ws}/website/navigation`} className="flex items-center gap-3 px-4 py-3 text-[13px] hover:bg-muted/60"><MenuIcon className="size-4 text-muted-foreground" /> Navigation menus</Link>
          </Card>
        </div>
      </div>
    </>
  );
}
