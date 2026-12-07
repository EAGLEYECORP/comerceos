'use server';

import { createAccount, createAccountLink, StripeError, stripeConfig } from '@commerceos/commerce/stripe';
import { linkStripeAccount, paymentsDbConfigured } from '@commerceos/db/payments';
import { headers } from 'next/headers';
import { z } from 'zod';
import { publicEnv } from '@/env';
import { friendlyError } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

type Result = { ok: true } | { ok: false; error: string };
const NO_PERMISSION = 'You don’t have permission to change these settings.';

async function settingsCtx(ws: string, permission: 'settings.write' | 'marketing.write' = 'settings.write') {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, permission)) return null;
  return { workspace, supabase: await createClient() };
}

// --- Payments ---------------------------------------------------------------
const methodSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  label: z.string().trim().min(1, 'Give each payment method a name.').max(60),
  instructions: z.string().trim().max(1000),
  enabled: z.boolean(),
});

export async function savePaymentMethods(ws: string, methods: z.input<typeof methodSchema>[]): Promise<Result> {
  const c = await settingsCtx(ws);
  if (!c) return { ok: false, error: NO_PERMISSION };
  const parsed = z.array(methodSchema).max(10).safeParse(methods);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your payment methods.' };
  if (new Set(parsed.data.map((m) => m.id)).size !== parsed.data.length) return { ok: false, error: 'Two methods have the same id.' };
  const { error } = await c.supabase.from('payment_settings').upsert({ workspace_id: c.workspace.id, manual_methods: parsed.data }, { onConflict: 'workspace_id' });
  return error ? { ok: false, error: friendlyError(error, NO_PERMISSION) } : { ok: true };
}

/** Starts (or resumes) Stripe Connect onboarding; the browser follows the returned URL. */
export async function connectStripe(ws: string): Promise<{ ok: true; url: string } | { ok: false; error: string }> {
  const c = await settingsCtx(ws);
  if (!c) return { ok: false, error: NO_PERMISSION };
  const cfg = stripeConfig();
  if (!cfg || !paymentsDbConfigured()) return { ok: false, error: 'Card payments aren’t set up on this CommerceOS installation yet (Stripe keys missing).' };
  const { data: settings } = await c.supabase.from('payment_settings').select('stripe_account_id').eq('workspace_id', c.workspace.id).maybeSingle();
  const { data: ws_ } = await c.supabase.from('workspaces').select('country').eq('id', c.workspace.id).single();
  try {
    let account = settings?.stripe_account_id ?? null;
    if (!account) {
      const created = await createAccount(cfg, { country: ws_?.country, workspaceId: c.workspace.id });
      account = created.id;
      await linkStripeAccount(c.workspace.id, account);
    }
    const h = await headers();
    const host = h.get('x-forwarded-host') ?? h.get('host');
    const origin = host ? `${h.get('x-forwarded-proto') ?? 'http'}://${host}` : publicEnv().appUrl;
    const base = `${origin}/w/${ws}/settings/payments`;
    const link = await createAccountLink(cfg, account, { refreshUrl: `${base}?stripe=refresh`, returnUrl: `${base}?stripe=return` });
    return { ok: true, url: link.url };
  } catch (e) {
    console.error('[stripe] connect failed', e instanceof Error ? e.message : e);
    return { ok: false, error: e instanceof StripeError ? `Stripe: ${e.message}` : 'Couldn’t reach Stripe. Please try again.' };
  }
}

// --- Shipping ---------------------------------------------------------------
const money = z.number().int().min(0).max(100_000_000);
const zoneSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().trim().min(1, 'Name each shipping zone.').max(60),
  countries: z.array(z.string().regex(/^[A-Z]{2}$/)).min(1, 'Pick at least one country for each zone.').max(250),
  rates: z.array(z.object({
    name: z.string().trim().min(1, 'Name each shipping rate.').max(60),
    price: money,
    min_subtotal: money.nullable(),
    delivery_estimate: z.string().trim().max(60).nullable(),
  })).min(1, 'Add at least one rate to each zone.').max(10),
});

/** Replaces the workspace's zones and rates with the submitted set. */
export async function saveShipping(ws: string, zones: z.input<typeof zoneSchema>[]): Promise<Result> {
  const c = await settingsCtx(ws);
  if (!c) return { ok: false, error: NO_PERMISSION };
  const parsed = z.array(zoneSchema).max(20).safeParse(zones);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your shipping zones.' };
  const seen = new Set<string>();
  for (const z of parsed.data) for (const cc of z.countries) {
    if (seen.has(cc)) return { ok: false, error: `${cc} is in two zones. Each country can only be in one.` };
    seen.add(cc);
  }
  const wsId = c.workspace.id;
  const del = await c.supabase.from('shipping_zones').delete().eq('workspace_id', wsId);
  if (del.error) return { ok: false, error: friendlyError(del.error, NO_PERMISSION) };
  for (const z of parsed.data) {
    const { data: zone, error } = await c.supabase.from('shipping_zones').insert({ workspace_id: wsId, name: z.name, countries: z.countries }).select('id').single();
    if (error || !zone) return { ok: false, error: friendlyError(error, NO_PERMISSION) };
    const r = await c.supabase.from('shipping_rates').insert(z.rates.map((rate) => ({
      workspace_id: wsId, zone_id: zone.id, name: rate.name, price: rate.price, currency: c.workspace.currency,
      min_subtotal: rate.min_subtotal, delivery_estimate: rate.delivery_estimate || null,
    })));
    if (r.error) return { ok: false, error: friendlyError(r.error, NO_PERMISSION) };
  }
  return { ok: true };
}

const taxSchema = z.object({
  name: z.string().trim().min(1, 'Name each tax.').max(60),
  country: z.string().regex(/^[A-Z]{2}$/).nullable(),
  rate_bps: z.number().int().min(0).max(10000),
  applies_to: z.enum(['all', 'physical', 'digital', 'service', 'shipping']),
  is_inclusive: z.boolean(),
});

export async function saveTaxes(ws: string, taxes: z.input<typeof taxSchema>[]): Promise<Result> {
  const c = await settingsCtx(ws);
  if (!c) return { ok: false, error: NO_PERMISSION };
  const parsed = z.array(taxSchema).max(50).safeParse(taxes);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check your taxes.' };
  const del = await c.supabase.from('tax_rates').delete().eq('workspace_id', c.workspace.id);
  if (del.error) return { ok: false, error: friendlyError(del.error, NO_PERMISSION) };
  if (parsed.data.length) {
    const { error } = await c.supabase.from('tax_rates').insert(parsed.data.map((t, i) => ({ ...t, workspace_id: c.workspace.id, priority: i })));
    if (error) return { ok: false, error: friendlyError(error, NO_PERMISSION) };
  }
  return { ok: true };
}

// --- Discounts --------------------------------------------------------------
const discountSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9_-]{2,40}$/, 'Codes use 2–40 letters, numbers, - or _.'),
  type: z.enum(['percentage', 'fixed_amount', 'free_shipping']),
  value: z.number().int().min(0).max(100_000_000),
  min_subtotal: money.nullable(),
  usage_limit: z.number().int().min(1).max(1_000_000).nullable(),
  ends_at: z.string().datetime({ offset: true }).nullable(),
});

export async function createDiscount(ws: string, input: z.input<typeof discountSchema>): Promise<Result> {
  const c = await settingsCtx(ws, 'marketing.write');
  if (!c) return { ok: false, error: 'You don’t have permission to manage discounts.' };
  const parsed = discountSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the discount.' };
  const d = parsed.data;
  if (d.type === 'percentage' && (d.value < 100 || d.value > 10000)) return { ok: false, error: 'A percentage discount is between 1% and 100%.' };
  if (d.type === 'fixed_amount' && d.value < 1) return { ok: false, error: 'Enter the amount to take off.' };
  const { error } = await c.supabase.from('discounts').insert({
    workspace_id: c.workspace.id, code: d.code, type: d.type, value: d.type === 'free_shipping' ? 0 : d.value,
    currency: d.type === 'fixed_amount' ? c.workspace.currency : null, min_subtotal: d.min_subtotal, usage_limit: d.usage_limit, ends_at: d.ends_at,
  });
  if (error?.code === '23505') return { ok: false, error: `The code ${d.code} already exists.` };
  return error ? { ok: false, error: friendlyError(error, 'You don’t have permission to manage discounts.') } : { ok: true };
}

export async function endDiscount(ws: string, id: string): Promise<Result> {
  const c = await settingsCtx(ws, 'marketing.write');
  if (!c) return { ok: false, error: 'You don’t have permission to manage discounts.' };
  const { error } = await c.supabase.from('discounts').update({ ends_at: new Date().toISOString() }).eq('workspace_id', c.workspace.id).eq('id', z.string().uuid().parse(id));
  return error ? { ok: false, error: friendlyError(error) } : { ok: true };
}
