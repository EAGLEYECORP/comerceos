import { verifyWebhook, type StripeEvent } from '@commerceos/commerce/stripe';
import { checkoutExpired, checkoutPaid, claimWebhookEvent, finishWebhookEvent, stripeAccountUpdated } from '@commerceos/db/payments';
import { NextResponse } from 'next/server';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Stripe → CommerceOS (Connect webhook: events from every connected store account).
 *   checkout.session.completed / async_payment_succeeded → order paid and placed
 *   checkout.session.expired / async_payment_failed      → hold released
 *   account.updated                                      → card payments on/off for that store
 * Signature checked, each event processed once (webhook_events), errors → 500 so Stripe retries.
 */
export async function POST(req: Request) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: 'Webhooks are not configured' }, { status: 503 });
  const payload = await req.text();
  let event: StripeEvent;
  try {
    event = await verifyWebhook(payload, req.headers.get('stripe-signature'), secret);
  } catch {
    return NextResponse.json({ error: 'Invalid signature' }, { status: 400 });
  }

  const claim = await claimWebhookEvent('stripe', event.id, event);
  if (!claim.fresh) return NextResponse.json({ received: true, duplicate: true });

  try {
    await handle(event);
    await finishWebhookEvent(claim.id, null);
    return NextResponse.json({ received: true });
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error(`[stripe] ${event.type} ${event.id} failed: ${message}`);
    await finishWebhookEvent(claim.id, message.slice(0, 500)).catch(() => {});
    return NextResponse.json({ error: 'Processing failed' }, { status: 500 });
  }
}

async function handle(event: StripeEvent) {
  const o = event.data.object;
  // A store's Stripe account may run other checkouts too: only ours carry an order token.
  const ours = !!(o.metadata as Record<string, string> | undefined)?.order_token;
  if (event.type.startsWith('checkout.session.') && !ours) return;
  switch (event.type) {
    case 'checkout.session.completed':
    case 'checkout.session.async_payment_succeeded': {
      // Delayed methods (e.g. SEPA debit) complete unpaid first; wait for async_payment_succeeded.
      if (o.payment_status !== 'paid') return;
      await checkoutPaid('stripe', String(o.id), Number(o.amount_total), String(o.currency), { session: o.id, payment_intent: o.payment_intent ?? null, account: event.account ?? null });
      return;
    }
    case 'checkout.session.expired':
    case 'checkout.session.async_payment_failed':
      await checkoutExpired('stripe', String(o.id));
      return;
    case 'account.updated':
      await stripeAccountUpdated(String(o.id), o.charges_enabled === true, o.details_submitted === true);
      return;
    default:
      return; // not subscribed / not needed
  }
}
