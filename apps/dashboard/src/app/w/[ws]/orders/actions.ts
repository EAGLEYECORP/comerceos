'use server';

import { z } from 'zod';
import { friendlyError } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

// Permissions and state rules are enforced in SQL (mark_order_paid, fulfill_order, cancel_order).
type Result = { ok: true } | { ok: false; error: string };

async function ctx(ws: string) {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'orders.write')) return { error: 'You don’t have permission to edit orders.' } as const;
  return { workspace, supabase: await createClient() } as const;
}

const id = z.string().uuid();

export async function markOrderPaid(ws: string, orderId: string): Promise<Result> {
  const c = await ctx(ws);
  if ('error' in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.rpc('mark_order_paid', { p_workspace: c.workspace.id, p_order: id.parse(orderId) });
  return error ? { ok: false, error: friendlyError(error) } : { ok: true };
}

const fulfillSchema = z.object({
  carrier: z.string().trim().max(60),
  tracking: z.string().trim().max(100),
  url: z.string().trim().max(500).refine((v) => !v || /^https?:\/\//.test(v), 'The tracking link must start with https://'),
});

export async function fulfillOrder(ws: string, orderId: string, input: z.input<typeof fulfillSchema>): Promise<Result> {
  const c = await ctx(ws);
  if ('error' in c) return { ok: false, error: c.error! };
  const parsed = fulfillSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? 'Check the tracking details.' };
  const { error } = await c.supabase.rpc('fulfill_order', {
    p_workspace: c.workspace.id, p_order: id.parse(orderId),
    p_carrier: parsed.data.carrier || null, p_tracking: parsed.data.tracking || null, p_url: parsed.data.url || null,
  });
  return error ? { ok: false, error: friendlyError(error) } : { ok: true };
}

export async function cancelOrder(ws: string, orderId: string, restock: boolean): Promise<Result> {
  const c = await ctx(ws);
  if ('error' in c) return { ok: false, error: c.error! };
  const { error } = await c.supabase.rpc('cancel_order', { p_workspace: c.workspace.id, p_order: id.parse(orderId), p_restock: restock });
  return error ? { ok: false, error: friendlyError(error) } : { ok: true };
}
