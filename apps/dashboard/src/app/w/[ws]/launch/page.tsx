import { slugify } from '@commerceos/auth';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { LaunchWizard } from '@/components/launch/launch-wizard';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Create your website' };

export default async function LaunchPage({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ job?: string }> }) {
  const { ws } = await params;
  const { job: jobParam } = await searchParams;
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) redirect(`/w/${ws}`);
  const supabase = await createClient();
  const [{ data: site }, { data: running }, { data: details }] = await Promise.all([
    supabase.from('sites').select('id').eq('workspace_id', workspace.id).maybeSingle(),
    supabase.from('jobs').select('id').eq('workspace_id', workspace.id).eq('kind', 'site.generate').in('status', ['queued', 'running', 'failed']).order('created_at', { ascending: false }).limit(1).maybeSingle(),
    supabase.from('workspaces').select('country').eq('id', workspace.id).single(),
  ]);
  // A finished site goes to the Website page, unless we are showing the job that just built it.
  if (site && !jobParam && !running) redirect(`/w/${ws}/website`);
  const { data: auth } = await supabase.auth.getUser();

  return (
    <LaunchWizard
      ws={ws}
      initialJobId={jobParam ?? running?.id ?? null}
      defaults={{
        businessName: workspace.name,
        businessType: workspace.businessType as 'ecommerce' | 'services' | 'hybrid',
        niche: workspace.niche ?? '',
        language: workspace.locale.slice(0, 2),
        country: details?.country ?? null,
        currency: workspace.currency,
        subdomain: slugify(workspace.name).slice(0, 40),
        contactEmail: auth.user?.email ?? '',
      }}
      rootDomain={process.env.NEXT_PUBLIC_STORE_ROOT_DOMAIN ?? 'commerceos.store'}
    />
  );
}
