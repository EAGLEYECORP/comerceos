'use server';

// Mutations return a result and the client calls router.refresh() on success (or the action
// redirects). Every workspace page is dynamic, so there is no cache to revalidate. See the note
// in app/w/[ws]/layout.tsx about loading.tsx.

import { friendlyError } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';

export async function setStock(ws: string, variantId: string, next: number) {
  if (!Number.isInteger(next) || next < 0 || next > 10_000_000) return { ok: false as const, error: 'Enter a whole number of 0 or more.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  // Absolute target: the RPC computes the change under a row lock, so a repeated save is a no-op.
  const { data, error } = await supabase.rpc('set_inventory', { p_workspace: workspace.id, p_variant: variantId, p_on_hand: next });
  if (error) return { ok: false as const, error: friendlyError(error, 'Couldn’t update stock.') };
  return { ok: true as const, onHand: data ?? next };
}

export async function setThreshold(ws: string, variantId: string, threshold: number) {
  if (!Number.isInteger(threshold) || threshold < 0 || threshold > 1_000_000) return { ok: false as const, error: 'Enter a whole number of 0 or more.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error } = await supabase.rpc('set_low_stock_threshold', { p_workspace: workspace.id, p_variant: variantId, p_threshold: threshold });
  if (error) return { ok: false as const, error: friendlyError(error, 'Couldn’t update the alert level.') };
  return { ok: true as const };
}

export async function stockHistory(ws: string, variantId: string) {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data } = await supabase.rpc('inventory_history', { p_workspace: workspace.id, p_variant: variantId, p_limit: 15 });
  return data ?? [];
}
