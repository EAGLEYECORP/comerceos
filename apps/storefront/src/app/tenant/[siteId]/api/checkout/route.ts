import { createCheckoutSession, stripeConfig } from '@commerceos/commerce/stripe';
import { revalidateTag } from 'next/cache';
import { NextResponse } from 'next/server';
import { cartId, isSecure, writeCartCookies } from '@/lib/cart';
import { getSite } from '@/lib/site';
import { storefrontCall } from '@/lib/storefront-api';

type Placed = {
  token: string; number: string; total: number; currency: string; state: 'placed' | 'awaiting_payment'; email: string;
  lines: { title: string; quantity: number; available: number | null }[]; stripe_account: string | null;
};

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/** Places the order (priced and stock-checked in the database), then hands card payments to Stripe Checkout. */
export async function POST(req: Request, { params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  const id = await cartId();
  if (!id) return NextResponse.json({ error: 'Your cart is empty.' }, { status: 422 });
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: 'Invalid request.' }, { status: 400 });
  const a = (b.address ?? {}) as Record<string, unknown>;
  const details = {
    email: str(b.email, 254), name: str(b.name, 120), phone: str(b.phone, 40), note: str(b.note, 1000),
    accepts_marketing: b.accepts_marketing === true, payment: str(b.payment, 80), shipping_rate_id: str(b.shipping_rate_id, 36) || null,
    address: { line1: str(a.line1, 200), line2: str(a.line2, 200), city: str(a.city, 100), postal_code: str(a.postal_code, 20), region: str(a.region, 100), country: str(a.country, 2).toUpperCase() },
  };

  const cfg = stripeConfig();
  if (details.payment === 'stripe' && !cfg) return NextResponse.json({ error: 'Card payments aren’t available right now. Choose another payment method.' }, { status: 422 });

  const placed = await storefrontCall<Placed>('place_order', { p_site: siteId, p_cart: id, p_details: details });
  if (!placed.ok) return NextResponse.json({ error: placed.message }, { status: placed.status });
  const order = placed.data;
  const secure = isSecure(req);
  // This order took the last units of something: refresh cached pages so they show "Sold out" now.
  if (order.lines.some((l) => l.available !== null && l.available - l.quantity <= 0)) revalidateTag(`site:${siteId}`);

  if (order.state === 'placed') {
    return writeCartCookies(NextResponse.json({ redirect: `/orders/${order.token}` }), null, secure);
  }

  // Card: open a Stripe Checkout page on the merchant's account. Stock stays reserved until it's paid or expires.
  const origin = `${secure ? 'https' : 'http'}://${req.headers.get('host')}`;
  try {
    const site = await getSite(siteId);
    const session = await createCheckoutSession(cfg!, order.stripe_account!, {
      orderToken: order.token, siteId, storeName: site.name, amount: order.total, currency: order.currency, email: order.email,
      description: order.lines.map((l) => `${l.quantity} × ${l.title}`).join(', '),
      successUrl: `${origin}/orders/${order.token}`, cancelUrl: `${origin}/checkout?cancelled=1`,
      expiresAt: Math.floor(Date.now() / 1000) + 31 * 60,
    });
    const attached = await storefrontCall<boolean | null>('attach_checkout_session', { p_site: siteId, p_token: order.token, p_session: session.id });
    if (!attached.ok || !session.url) throw new Error('could not attach the payment session');
    return NextResponse.json({ redirect: session.url });
  } catch (e) {
    console.error('[checkout] stripe session failed', e instanceof Error ? e.message : e);
    await storefrontCall('cancel_checkout', { p_site: siteId, p_token: order.token });
    return NextResponse.json({ error: 'We couldn’t open the card payment page. Please try again or choose another payment method.' }, { status: 502 });
  }
}
