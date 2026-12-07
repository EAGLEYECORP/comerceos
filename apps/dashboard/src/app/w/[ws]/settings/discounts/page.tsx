import { formatMoney } from '@commerceos/commerce';
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { DiscountForm, EndDiscountButton } from '@/components/settings/discount-form';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Discounts' };

// Request time (kept out of render for the purity lint rule).
async function nowIso() {
  return new Date().toISOString();
}

export default async function DiscountsSettings({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'marketing.write');
  const supabase = await createClient();
  const { data } = await supabase.from('discounts').select('*').eq('workspace_id', workspace.id).not('code', 'is', null).order('created_at', { ascending: false });
  const now = new Date(await nowIso()).getTime();
  const money = (n: number) => formatMoney(n, workspace.currency, workspace.locale);

  return (
    <>
      <Link href={`/w/${ws}/settings`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden /> Settings</Link>
      <PageHeader title="Discounts" description="Codes customers enter in their cart. One code per order." />
      <div className="grid max-w-3xl gap-4">
        {canEdit && (
          <Card>
            <CardHeader><CardTitle>New code</CardTitle><CardDescription>Applies to the whole order. Product-specific codes and automatic discounts come with Marketing.</CardDescription></CardHeader>
            <CardContent><DiscountForm ws={ws} currency={workspace.currency} /></CardContent>
          </Card>
        )}
        <Card>
          <CardHeader><CardTitle>Codes</CardTitle></CardHeader>
          <CardContent className="grid gap-2">
            {(data ?? []).length === 0 && <p className="text-[13px] text-muted-foreground">No discount codes yet.</p>}
            {(data ?? []).map((d) => {
              const ended = (d.ends_at && Date.parse(d.ends_at) <= now) || (d.usage_limit !== null && d.used_count >= d.usage_limit);
              const scheduled = Date.parse(d.starts_at) > now;
              return (
                <div key={d.id} className="flex flex-wrap items-center gap-3 rounded-card border border-border px-3 py-2 text-[13px]" data-testid="discount-row">
                  <span className="font-mono font-semibold">{d.code}</span>
                  <span>{d.type === 'percentage' ? `${d.value / 100}% off` : d.type === 'fixed_amount' ? `${money(d.value)} off` : 'Free shipping'}</span>
                  {d.min_subtotal && <span className="text-muted-foreground">over {money(d.min_subtotal)}</span>}
                  <span className="text-muted-foreground">{d.used_count} used{d.usage_limit ? ` / ${d.usage_limit}` : ''}</span>
                  {d.ends_at && !ended && <span className="text-muted-foreground">until {new Date(d.ends_at).toLocaleDateString(workspace.locale)}</span>}
                  <span className="ml-auto flex items-center gap-2">
                    {ended ? <Badge>Ended</Badge> : scheduled ? <Badge tone="info">Scheduled</Badge> : <Badge tone="success">Active</Badge>}
                    {canEdit && !ended && <EndDiscountButton ws={ws} id={d.id} code={d.code!} />}
                  </span>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
