import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from '@commerceos/ui';
import { Check, ChevronRight } from 'lucide-react';
import { PLACEHOLDER } from '@commerceos/generator/legal';
import Link from 'next/link';
import { getUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';

export default async function WorkspaceHome({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const [workspace, user] = await Promise.all([getWorkspace(ws), getUser()]);
  const supabase = await createClient();
  const [{ data: team }, { count: productCount }, { data: site }] = await Promise.all([
    supabase.rpc('workspace_team', { p_workspace: workspace.id }),
    supabase.from('products').select('id', { count: 'exact', head: true }).eq('workspace_id', workspace.id).eq('is_sample', false),
    supabase.from('sites').select('id, status').eq('workspace_id', workspace.id).maybeSingle(),
  ]);
  const { data: legal } = site ? await supabase.from('pages').select('draft_content').eq('site_id', site.id).eq('kind', 'legal') : { data: null };
  const legalIncomplete = (legal ?? []).some((p) => PLACEHOLDER.test(JSON.stringify(p.draft_content)));
  const firstName = ((user?.user_metadata as { full_name?: string })?.full_name ?? '').split(' ')[0];

  // Setup checklist (docs/03-features-and-flows.md §3.0). Items light up as their sprints ship.
  const checklist = [
    { label: 'Create your workspace', done: true },
    { label: 'Invite your team', done: (team?.length ?? 0) > 1, href: `/w/${ws}/settings/team` },
    { label: 'Generate your website', done: !!site, href: site ? `/w/${ws}/website` : `/w/${ws}/launch` },
    ...(legal?.length ? [{ label: 'Complete your legal pages', done: !legalIncomplete, href: `/w/${ws}/website` }] : []),
    { label: 'Publish your website', done: site?.status === 'published', href: `/w/${ws}/website` },
    { label: 'Add your products', done: (productCount ?? 0) > 0, href: `/w/${ws}/products/new` },
    { label: 'Connect payments', release: 'Sprint 5' },
    { label: 'Set shipping & taxes', release: 'Sprint 5' },
    { label: 'Connect your domain', release: 'Sprint 8' },
  ];
  const done = checklist.filter((c) => c.done).length;
  const money = new Intl.NumberFormat('en', { style: 'currency', currency: workspace.currency, maximumFractionDigits: 0 });

  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-xl font-semibold tracking-tight">{greeting()}{firstName ? `, ${firstName}` : ''}</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">Here’s what’s happening with {workspace.name}.</p>
      </div>

      <section aria-label="Key metrics" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: 'Revenue', value: money.format(0) },
          { label: 'Orders', value: '0' },
          { label: 'Conversion', value: '—' },
          { label: 'Sessions', value: '0' },
        ].map((k) => (
          <Card key={k.label}>
            <CardContent className="p-4">
              <p className="text-[13px] text-muted-foreground">{k.label}</p>
              <p className="mt-1 font-mono text-2xl font-semibold tracking-tight">{k.value}</p>
              <p className="mt-1 text-xs text-muted-foreground">Last 30 days</p>
            </CardContent>
          </Card>
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Set up your business</CardTitle>
              <span className="text-[13px] text-muted-foreground">{done} of {checklist.length}</span>
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted" role="progressbar" aria-valuemin={0} aria-valuemax={checklist.length} aria-valuenow={done} aria-label="Setup progress">
              <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${(done / checklist.length) * 100}%` }} />
            </div>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="divide-y divide-border">
              {checklist.map((item) => {
                const body = (
                  <>
                    <span className={`flex size-5 items-center justify-center rounded-full border ${item.done ? 'border-accent bg-accent text-white' : 'border-input'}`}>
                      {item.done && <Check className="size-3" strokeWidth={3} aria-hidden />}
                    </span>
                    <span className={`flex-1 text-[13px] ${item.done ? 'text-muted-foreground line-through' : 'font-medium'}`}>{item.label}</span>
                    {item.release && !item.done && <Badge>Coming {item.release}</Badge>}
                    {item.href && !item.done && <ChevronRight className="size-4 text-muted-foreground" aria-hidden />}
                  </>
                );
                return (
                  <li key={item.label}>
                    {item.href && !item.done ? (
                      <Link href={item.href} className="-mx-2 flex items-center gap-3 rounded-control px-2 py-2.5 hover:bg-muted">{body}</Link>
                    ) : (
                      <div className="flex items-center gap-3 py-2.5">{body}</div>
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Workspace</CardTitle>
            <CardDescription>Your plan and usage.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 text-[13px]">
            <Row label="Plan"><Badge tone="accent" className="capitalize">{workspace.plan}</Badge></Row>
            <Row label="Your role">{workspace.role.name}</Row>
            <Row label="AI credits"><span className="font-mono">{workspace.aiCredits.toLocaleString()}</span></Row>
            <Row label="Team">{team?.length ?? 1} {team?.length === 1 ? 'member' : 'members'}</Row>
            <Row label="Currency">{workspace.currency}</Row>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-muted-foreground">{label}</span>
      <span>{children}</span>
    </div>
  );
}

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}
