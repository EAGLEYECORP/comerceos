/**
 * Minimal Stripe REST client (server only): the few calls CommerceOS makes, with no SDK.
 * STRIPE_API_BASE points it at a mock in tests (default https://api.stripe.com).
 * Connect model: each store is a Standard connected account; checkouts are direct
 * charges on that account (Stripe-Account header), so payouts go straight to the merchant.
 */
export class StripeError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export type StripeConfig = { secretKey: string; apiBase?: string };

export function stripeConfig(env: Record<string, string | undefined> = process.env): StripeConfig | null {
  const secretKey = env.STRIPE_SECRET_KEY;
  if (!secretKey) return null;
  return { secretKey, apiBase: env.STRIPE_API_BASE || 'https://api.stripe.com' };
}

/** Stripe's form encoding: nested objects and arrays as a[b][0][c]=v. */
export function formEncode(data: Record<string, unknown>, prefix = ''): string {
  const parts: string[] = [];
  for (const [k, v] of Object.entries(data)) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === 'object') parts.push(formEncode(item as Record<string, unknown>, `${key}[${i}]`));
        else parts.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(String(item))}`);
      });
    } else if (typeof v === 'object') {
      parts.push(formEncode(v as Record<string, unknown>, key));
    } else {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(String(v))}`);
    }
  }
  return parts.filter(Boolean).join('&');
}

async function call<T>(cfg: StripeConfig, method: 'GET' | 'POST', path: string, body?: Record<string, unknown>, opts: { account?: string; idempotencyKey?: string } = {}): Promise<T> {
  const res = await fetch(`${cfg.apiBase ?? 'https://api.stripe.com'}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${cfg.secretKey}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      'Stripe-Version': '2025-08-27.basil',
      ...(opts.account ? { 'Stripe-Account': opts.account } : {}),
      ...(opts.idempotencyKey ? { 'Idempotency-Key': opts.idempotencyKey } : {}),
    },
    body: body ? formEncode(body) : undefined,
    cache: 'no-store',
  });
  const json = (await res.json().catch(() => ({}))) as { error?: { message?: string; code?: string } };
  if (!res.ok) throw new StripeError(json.error?.message ?? `Stripe request failed (${res.status})`, res.status, json.error?.code);
  return json as T;
}

export type CheckoutSession = { id: string; url: string | null; amount_total: number | null; currency: string | null; payment_status: string; status: string; metadata?: Record<string, string> };
export type StripeAccount = { id: string; charges_enabled: boolean; details_submitted: boolean };

export function createCheckoutSession(cfg: StripeConfig, account: string, args: {
  orderToken: string; siteId: string; storeName: string; amount: number; currency: string; email: string;
  description: string; successUrl: string; cancelUrl: string; expiresAt: number;
}) {
  return call<CheckoutSession>(cfg, 'POST', '/v1/checkout/sessions', {
    mode: 'payment',
    customer_email: args.email,
    client_reference_id: args.orderToken,
    success_url: args.successUrl,
    cancel_url: args.cancelUrl,
    expires_at: args.expiresAt,
    // One line for the whole order: totals (discounts, shipping, tax) were computed by CommerceOS.
    line_items: [{ quantity: 1, price_data: { currency: args.currency.toLowerCase(), unit_amount: args.amount, product_data: { name: `Order from ${args.storeName}`.slice(0, 120), description: args.description.slice(0, 500) || undefined } } }],
    metadata: { order_token: args.orderToken, site_id: args.siteId },
    payment_intent_data: { metadata: { order_token: args.orderToken, site_id: args.siteId } },
  }, { account, idempotencyKey: `checkout-${args.orderToken}` });
}

export function createAccount(cfg: StripeConfig, args: { country?: string | null; email?: string | null; workspaceId: string }) {
  return call<StripeAccount>(cfg, 'POST', '/v1/accounts', {
    type: 'standard',
    country: args.country || undefined,
    email: args.email || undefined,
    metadata: { workspace_id: args.workspaceId },
  }, { idempotencyKey: `account-${args.workspaceId}` });
}

export function createAccountLink(cfg: StripeConfig, account: string, args: { refreshUrl: string; returnUrl: string }) {
  return call<{ url: string }>(cfg, 'POST', '/v1/account_links', { account, refresh_url: args.refreshUrl, return_url: args.returnUrl, type: 'account_onboarding' });
}

export function retrieveAccount(cfg: StripeConfig, account: string) {
  return call<StripeAccount>(cfg, 'GET', `/v1/accounts/${encodeURIComponent(account)}`);
}

const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, '0')).join('');

export async function signPayload(payload: string, secret: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${payload}`)));
}

export type StripeEvent = { id: string; type: string; account?: string; data: { object: Record<string, unknown> } };

/** Verifies a Stripe-Signature header (t=…,v1=…) and returns the event; throws on a bad or stale signature. */
export async function verifyWebhook(payload: string, header: string | null, secret: string, toleranceSec = 300, now = Date.now()): Promise<StripeEvent> {
  if (!header) throw new StripeError('Missing signature', 400);
  const fields = header.split(',').map((p) => p.split('=') as [string, string]);
  const t = Number(fields.find(([k]) => k === 't')?.[1]);
  const sigs = fields.filter(([k]) => k === 'v1').map(([, v]) => v);
  if (!Number.isFinite(t) || !sigs.length) throw new StripeError('Malformed signature', 400);
  if (Math.abs(now / 1000 - t) > toleranceSec) throw new StripeError('Signature too old', 400);
  const expected = await signPayload(payload, secret, t);
  const same = (a: string, b: string) => a.length === b.length && [...a].reduce((d, c, i) => d | (c.charCodeAt(0) ^ b.charCodeAt(i)), 0) === 0;
  if (!sigs.some((s) => same(s, expected))) throw new StripeError('Bad signature', 400);
  return JSON.parse(payload) as StripeEvent;
}
