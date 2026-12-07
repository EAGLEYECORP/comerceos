import { Container } from '@commerceos/blocks';
import { formatMoney } from '@commerceos/commerce';
import { CheckCircle2, Clock, Package, Truck, XCircle } from 'lucide-react';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { LineImage, Totals } from '@/components/order-summary';
import { getSite } from '@/lib/site';
import { storefrontCall } from '@/lib/storefront-api';
import { SyncCart } from './sync-cart';

export const metadata: Metadata = { title: 'Your order', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

type Order = {
  number: string; state: 'awaiting_payment' | 'placed' | 'expired'; status: 'open' | 'completed' | 'cancelled';
  financial_status: string; fulfillment_status: string; email: string; currency: string;
  subtotal: number; discount_total: number; shipping_total: number; tax_total: number; total: number;
  tax_lines: { name: string; amount: number; inclusive: boolean }[];
  shipping_address: { name: string; line1: string; line2: string | null; city: string; postal_code: string; region: string | null; country: string } | null;
  shipping_method: { name: string; amount: number } | null; placed_at: string; payment_method: string | null;
  instructions: string | null; payment_label: string | null;
  items: { title: string; variant_title: string | null; quantity: number; unit_price: number; total: number; image: string | null }[];
  tracking: { carrier: string | null; number: string | null; url: string | null }[] | null;
};

export default async function OrderPage({ params }: { params: Promise<{ siteId: string; token: string }> }) {
  const { siteId, token } = await params;
  if (!/^[0-9a-f]{32}$/.test(token)) notFound();
  const [site, res] = await Promise.all([getSite(siteId), storefrontCall<Order | null>('get_order', { p_site: siteId, p_token: token })]);
  if (!res.ok || !res.data) notFound();
  const o = res.data;
  const money = (n: number) => formatMoney(n, o.currency, site.locale);
  const paid = o.financial_status === 'paid';
  const a = o.shipping_address;

  let icon = <CheckCircle2 className="size-10" aria-hidden />;
  let title = `Thank you! Order ${o.number} is confirmed.`;
  let sub = 'Bookmark this page to follow your order.';
  if (o.state === 'awaiting_payment') {
    icon = <Clock className="size-10" aria-hidden />;
    title = 'Confirming your payment…';
    sub = 'This usually takes a few seconds. This page refreshes on its own.';
  } else if (o.state === 'expired') {
    icon = <XCircle className="size-10" aria-hidden />;
    title = 'This checkout expired';
    sub = 'No payment was taken. Your items are back in the store if you’d like to try again.';
  } else if (o.status === 'cancelled') {
    icon = <XCircle className="size-10" aria-hidden />;
    title = `Order ${o.number} was cancelled`;
    sub = 'Contact the store if you have any questions.';
  } else if (o.fulfillment_status === 'fulfilled') {
    icon = <Truck className="size-10" aria-hidden />;
    title = `Order ${o.number} is on its way`;
  }

  return (
    <Container className="max-w-3xl py-10 sm:py-14">
      {o.state === 'awaiting_payment' && <meta httpEquiv="refresh" content="3" />}
      <SyncCart />
      <div className="flex items-start gap-4">
        <span style={{ color: 'var(--c-primary)' }}>{icon}</span>
        <div>
          <h1 className="text-2xl font-semibold sm:text-3xl" style={{ fontFamily: 'var(--font-heading)' }} data-testid="order-title">{title}</h1>
          <p className="cos-muted mt-1">{sub}</p>
        </div>
      </div>

      {o.state === 'placed' && o.status !== 'cancelled' && !paid && o.instructions && (
        <section className="mt-8 rounded-[var(--radius)] border p-5" style={{ borderColor: 'var(--c-primary)' }} data-testid="payment-instructions">
          <h2 className="font-semibold">How to pay{o.payment_label ? `: ${o.payment_label}` : ''}</h2>
          <p className="mt-2 whitespace-pre-line text-sm">{o.instructions}</p>
          <p className="mt-3 text-sm">Amount: <strong className="tabular-nums">{money(o.total)}</strong> · Reference: <strong>{o.number}</strong></p>
        </section>
      )}

      {o.tracking?.some((t) => t.number || t.url) && (
        <section className="mt-6 rounded-[var(--radius)] border p-5 text-sm" style={{ borderColor: 'var(--c-border)' }}>
          <h2 className="flex items-center gap-2 font-semibold"><Package className="size-4" aria-hidden /> Tracking</h2>
          {o.tracking.map((t, i) => (
            <p key={i} className="mt-2">{t.carrier ?? 'Carrier'} {t.number}{' '}
              {t.url && /^https?:\/\//.test(t.url) && <a href={t.url} className="underline" rel="noopener noreferrer" target="_blank">Track package</a>}
            </p>
          ))}
        </section>
      )}

      {o.state !== 'expired' && (
        <div className="mt-8 grid gap-8 sm:grid-cols-[1fr_16rem]">
          <section>
            <h2 className="font-semibold">Items</h2>
            <ul className="mt-3 grid gap-3">
              {o.items.map((i, k) => (
                <li key={k} className="flex items-center gap-3 text-sm">
                  <LineImage path={i.image} alt={i.title} size="size-14" />
                  <span className="min-w-0 flex-1">{i.title}{i.variant_title && <span className="cos-muted block">{i.variant_title}</span>}<span className="cos-muted block">Qty {i.quantity}</span></span>
                  <span className="tabular-nums">{money(i.unit_price * i.quantity)}</span>
                </li>
              ))}
            </ul>
            <Totals stage="order" money={money} cart={{
              subtotal: o.subtotal, discount_total: o.discount_total, shipping: o.shipping_method, shipping_total: o.shipping_total,
              requires_shipping: !!o.shipping_method, tax_lines: o.tax_lines, total: o.total,
            }} />
          </section>
          <section className="grid h-fit gap-5 text-sm">
            {a && (
              <div>
                <h2 className="font-semibold">Shipping to</h2>
                <address className="cos-muted mt-2 not-italic leading-6">{a.name}<br />{a.line1}{a.line2 && <><br />{a.line2}</>}<br />{a.postal_code} {a.city}{a.region && <>, {a.region}</>}<br />{a.country}</address>
              </div>
            )}
            <div>
              <h2 className="font-semibold">Payment</h2>
              <p className="cos-muted mt-2">{o.payment_method === 'stripe' ? 'Card' : o.payment_label ?? 'Manual'} · {paid ? 'Paid' : o.status === 'cancelled' ? 'Not charged' : 'Awaiting payment'}</p>
            </div>
          </section>
        </div>
      )}
      <a href={o.state === 'expired' ? '/cart' : '/collections/all'} className="cos-btn mt-10 inline-flex">{o.state === 'expired' ? 'Back to cart' : 'Continue shopping'}</a>
    </Container>
  );
}
