import { formatMoney } from '@commerceos/commerce';
import type { ManualMethod } from '@commerceos/db/types';
import { Badge, Card, CardContent, CardHeader, CardTitle } from '@commerceos/ui';
import { ArrowLeft, ExternalLink, ImageIcon } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { OrderActions } from '@/components/orders/order-actions';
import { mediaUrl } from '@/lib/media';
import { customerName, FULFILLMENT_LABEL, PAYMENT_LABEL, paymentMethodLabel } from '@/lib/orders';
import { storeUrl } from '@/lib/storefront';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Order' };

export default async function OrderPage({ params }: { params: Promise<{ ws: string; id: string }> }) {
  const { ws, id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data: order } = await supabase.from('orders').select('*').eq('workspace_id', workspace.id).eq('id', id).eq('checkout_state', 'placed').maybeSingle();
  if (!order) notFound();
  const [items, payments, fulfillments, settings, site] = await Promise.all([
    supabase.from('order_items').select('*').eq('order_id', id).order('title'),
    supabase.from('payments').select('*').eq('order_id', id).order('created_at'),
    supabase.from('fulfillments').select('*').eq('order_id', id).order('created_at'),
    supabase.from('payment_settings').select('manual_methods').eq('workspace_id', workspace.id).maybeSingle(),
    order.site_id ? supabase.from('sites').select('subdomain').eq('id', order.site_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const money = (n: number) => formatMoney(n, order.currency, workspace.locale);
  const date = (s: string) => new Intl.DateTimeFormat(workspace.locale, { dateStyle: 'medium', timeStyle: 'short', timeZone: workspace.timezone }).format(new Date(s));
  const [pay, payTone] = PAYMENT_LABEL[order.financial_status];
  const [ful, fulTone] = FULFILLMENT_LABEL[order.fulfillment_status];
  const manual = (settings.data?.manual_methods ?? []) as ManualMethod[];
  const a = order.shipping_address;
  const cancelled = order.status === 'cancelled';
  const row = 'flex justify-between gap-4';

  return (
    <>
      <div className="mb-6">
        <Link href={`/w/${ws}/orders`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ArrowLeft className="size-4" aria-hidden /> Orders</Link>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-xl font-semibold" data-testid="order-number">{order.number}</h1>
            {cancelled ? <Badge tone="danger">Cancelled</Badge> : <><Badge tone={payTone} data-testid="payment-badge">{pay}</Badge><Badge tone={fulTone} data-testid="fulfillment-badge">{ful}</Badge></>}
            <span className="text-[13px] text-muted-foreground">{date(order.placed_at)}</span>
          </div>
          {hasPermission(workspace, 'orders.write') && !cancelled && (
            <OrderActions ws={ws} orderId={order.id} paid={order.financial_status === 'paid'} fulfilled={order.fulfillment_status === 'fulfilled'} total={money(order.total)} />
          )}
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="grid h-fit gap-4">
          <Card>
            <CardHeader><CardTitle>Items</CardTitle></CardHeader>
            <CardContent className="grid gap-3">
              {(items.data ?? []).map((i) => (
                <div key={i.id} className="flex items-center gap-3 text-[13px]">
                  <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-border bg-muted">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {i.image_path ? <img src={mediaUrl(i.image_path) ?? ''} alt="" className="size-full object-cover" /> : <ImageIcon className="size-4 text-muted-foreground" aria-hidden />}
                  </span>
                  <span className="min-w-0 flex-1">
                    {i.product_id ? <Link href={`/w/${ws}/products/${i.product_id}`} className="font-medium hover:underline">{i.title}</Link> : <span className="font-medium">{i.title}</span>}
                    {(i.variant_title || i.sku) && <span className="block text-muted-foreground">{[i.variant_title, i.sku && `SKU ${i.sku}`].filter(Boolean).join(' · ')}</span>}
                  </span>
                  <span className="font-mono tabular-nums text-muted-foreground">{money(i.unit_price)} × {i.quantity}</span>
                  <span className="w-24 text-right font-mono tabular-nums">{money(i.unit_price * i.quantity)}</span>
                </div>
              ))}
              <dl className="mt-2 grid gap-1.5 border-t border-border pt-3 text-[13px] tabular-nums">
                <div className={row}><dt>Subtotal</dt><dd className="font-mono">{money(order.subtotal)}</dd></div>
                {order.discount_total > 0 && <div className={row}><dt>Discount {order.discount_codes.length ? `(${order.discount_codes.join(', ')})` : ''}</dt><dd className="font-mono">−{money(order.discount_total)}</dd></div>}
                {order.shipping_method && <div className={row}><dt>Shipping · {order.shipping_method.name}</dt><dd className="font-mono">{money(order.shipping_total)}</dd></div>}
                {order.tax_lines.map((t) => <div key={t.name} className={`${row} text-muted-foreground`}><dt>{t.name}{t.inclusive ? ' (included)' : ''}</dt><dd className="font-mono">{money(t.amount)}</dd></div>)}
                <div className={`${row} text-sm font-semibold`}><dt>Total</dt><dd className="font-mono" data-testid="order-total">{money(order.total)}</dd></div>
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader><CardTitle>Payment</CardTitle></CardHeader>
            <CardContent className="grid gap-2 text-[13px]">
              <p>Method: <strong>{paymentMethodLabel(order.payment_method, manual)}</strong></p>
              {(payments.data ?? []).map((p) => (
                <p key={p.id} className="flex flex-wrap items-center gap-2 text-muted-foreground">
                  <Badge tone={p.status === 'succeeded' ? 'success' : p.status === 'pending' ? 'warning' : 'neutral'} className="capitalize">{p.status}</Badge>
                  <span className="font-mono">{money(p.amount)}</span>
                  {p.gateway_ref && <span className="truncate font-mono text-xs">{p.gateway_ref}</span>}
                  <span>{date(p.created_at)}</span>
                </p>
              ))}
              {order.financial_status === 'pending' && !cancelled && order.payment_method?.startsWith('manual:') && (
                <p className="text-muted-foreground">Mark the order as paid once you receive the money. Stock is held for this order until then.</p>
              )}
            </CardContent>
          </Card>

          {(fulfillments.data ?? []).length > 0 && (
            <Card>
              <CardHeader><CardTitle>Fulfillment</CardTitle></CardHeader>
              <CardContent className="grid gap-2 text-[13px]">
                {(fulfillments.data ?? []).map((f) => (
                  <p key={f.id} className="flex flex-wrap items-center gap-2">
                    <Badge tone="success">Shipped</Badge>
                    {f.shipped_at && <span className="text-muted-foreground">{date(f.shipped_at)}</span>}
                    {f.carrier && <span>{f.carrier}</span>}
                    {f.tracking_number && <span className="font-mono">{f.tracking_number}</span>}
                    {f.tracking_url && <a href={f.tracking_url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent hover:underline">Track <ExternalLink className="size-3" aria-hidden /></a>}
                  </p>
                ))}
              </CardContent>
            </Card>
          )}
        </div>

        <div className="grid h-fit gap-4">
          <Card>
            <CardHeader><CardTitle>Customer</CardTitle></CardHeader>
            <CardContent className="grid gap-1 text-[13px]">
              <p className="font-medium">{customerName(order)}</p>
              {order.email && <a href={`mailto:${order.email}`} className="text-accent hover:underline">{order.email}</a>}
              {order.phone && <a href={`tel:${order.phone}`} className="text-muted-foreground">{order.phone}</a>}
            </CardContent>
          </Card>
          {a && (
            <Card>
              <CardHeader><CardTitle>Shipping address</CardTitle></CardHeader>
              <CardContent>
                <address className="text-[13px] leading-5 not-italic">{a.name}<br />{a.line1}{a.line2 && <><br />{a.line2}</>}<br />{a.postal_code} {a.city}{a.region && <>, {a.region}</>}<br />{a.country}</address>
              </CardContent>
            </Card>
          )}
          {order.notes && (
            <Card>
              <CardHeader><CardTitle>Customer note</CardTitle></CardHeader>
              <CardContent><p className="text-[13px] whitespace-pre-line">{order.notes}</p></CardContent>
            </Card>
          )}
          {site.data && (
            <a href={`${storeUrl(site.data.subdomain)}/orders/${order.public_token}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[13px] text-accent hover:underline">
              Customer’s order page <ExternalLink className="size-3" aria-hidden />
            </a>
          )}
        </div>
      </div>
    </>
  );
}
