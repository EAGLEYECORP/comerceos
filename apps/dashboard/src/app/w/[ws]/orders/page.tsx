import { formatMoney } from '@commerceos/commerce';
import { Badge, Button, cn, EmptyState, Input, PageHeader } from '@commerceos/ui';
import { Package, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { customerName, FULFILLMENT_LABEL, ORDER_TABS, PAYMENT_LABEL } from '@/lib/orders';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Orders' };

const PAGE_SIZE = 50;
type SP = { q?: string; tab?: string; page?: string };

export default async function OrdersPage({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }) {
  const [{ ws }, sp] = await Promise.all([params, searchParams]);
  const workspace = await getWorkspace(ws);
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const tab = ORDER_TABS.some((t) => t.key === sp.tab) ? sp.tab ?? '' : '';
  const q = sp.q?.trim().slice(0, 100) ?? '';

  const supabase = await createClient();
  let query = supabase
    .from('orders')
    .select('id, number, email, shipping_address, placed_at, total, currency, status, financial_status, fulfillment_status, payment_method', { count: 'exact' })
    .eq('workspace_id', workspace.id)
    .eq('checkout_state', 'placed')
    .order('placed_at', { ascending: false })
    .range((page - 1) * PAGE_SIZE, page * PAGE_SIZE - 1);
  if (tab === 'unpaid') query = query.eq('financial_status', 'pending').neq('status', 'cancelled');
  if (tab === 'unfulfilled') query = query.eq('fulfillment_status', 'unfulfilled').neq('status', 'cancelled');
  if (tab === 'completed') query = query.eq('status', 'completed');
  if (tab === 'cancelled') query = query.eq('status', 'cancelled');
  if (q) {
    const safe = q.replace(/[%_,()*\\]/g, ' ');
    query = query.or(`number.ilike.%${safe}%,email.ilike.%${safe}%`);
  }
  const { data: rows, count, error } = await query;
  if (error) throw new Error(`orders failed: ${error.message}`);
  const total = count ?? 0;
  const href = (patch: Partial<SP>) => {
    const p = new URLSearchParams(Object.entries({ q, tab, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/w/${ws}/orders${p.size ? `?${p}` : ''}`;
  };
  const filtered = !!(q || tab);

  return (
    <>
      <PageHeader title="Orders" />
      {!filtered && total === 0 ? (
        <EmptyState
          icon={<Package />}
          title="No orders yet"
          description="Orders from your store appear here as soon as customers check out. Set up payments and shipping so customers can buy."
          action={<Button asChild><Link href={`/w/${ws}/settings/payments`}>Set up payments</Link></Button>}
        />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Filter orders" className="flex gap-1 overflow-x-auto">
              {ORDER_TABS.map((t) => (
                <Link key={t.key} href={href({ tab: t.key, page: '' })} aria-current={tab === t.key ? 'page' : undefined}
                  className={cn('rounded-control px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground', tab === t.key && 'bg-muted text-foreground')}>
                  {t.label}
                </Link>
              ))}
            </nav>
            <form role="search" className="flex w-full items-center gap-2 sm:w-auto" action={`/w/${ws}/orders`}>
              {tab && <input type="hidden" name="tab" value={tab} />}
              <div className="relative min-w-40 flex-1 sm:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input name="q" defaultValue={q} placeholder="Order number or email" aria-label="Search orders" className="h-8 w-full pl-8 sm:w-56" />
              </div>
              <Button type="submit" size="sm" variant="secondary">Search</Button>
            </form>
          </div>

          {rows && rows.length > 0 ? (
            <div className="overflow-hidden rounded-card border border-border bg-surface-raised">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[640px] text-[13px]" data-testid="orders-table">
                  <thead className="border-b border-border text-left text-xs text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2.5 font-medium">Order</th>
                      <th className="px-3 py-2.5 font-medium">Date</th>
                      <th className="px-3 py-2.5 font-medium">Customer</th>
                      <th className="px-3 py-2.5 font-medium">Payment</th>
                      <th className="px-3 py-2.5 font-medium">Fulfillment</th>
                      <th className="px-3 py-2.5 text-right font-medium">Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {rows.map((o) => {
                      const [pay, payTone] = PAYMENT_LABEL[o.financial_status];
                      const [ful, fulTone] = FULFILLMENT_LABEL[o.fulfillment_status];
                      return (
                        <tr key={o.id} className={cn('hover:bg-muted/50', o.status === 'cancelled' && 'text-muted-foreground')}>
                          <td className="px-3 py-2.5"><Link href={`/w/${ws}/orders/${o.id}`} className="font-medium hover:underline">{o.number}</Link></td>
                          <td className="px-3 py-2.5 text-muted-foreground">{new Intl.DateTimeFormat(workspace.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: workspace.timezone }).format(new Date(o.placed_at))}</td>
                          <td className="max-w-48 truncate px-3 py-2.5">{customerName(o)}</td>
                          <td className="px-3 py-2.5">{o.status === 'cancelled' ? <Badge>Cancelled</Badge> : <Badge tone={payTone}>{pay}</Badge>}</td>
                          <td className="px-3 py-2.5">{o.status !== 'cancelled' && <Badge tone={fulTone}>{ful}</Badge>}</td>
                          <td className="px-3 py-2.5 text-right font-mono tabular-nums">{formatMoney(o.total, o.currency, workspace.locale)}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <EmptyState icon={<Search />} title="No orders match" description="Try a different search or filter." action={<Button asChild variant="secondary"><Link href={`/w/${ws}/orders`}>Clear filters</Link></Button>} />
          )}

          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between text-[13px] text-muted-foreground">
              <span>{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}</span>
              <div className="flex gap-2">
                {page > 1 && <Button asChild size="sm" variant="secondary"><Link href={href({ page: String(page - 1) })}>Previous</Link></Button>}
                {page * PAGE_SIZE < total && <Button asChild size="sm" variant="secondary"><Link href={href({ page: String(page + 1) })}>Next</Link></Button>}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
