import 'server-only';
import type { Database } from '@commerceos/db/types';
import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Public URL of a store. In development, set NEXT_PUBLIC_STORE_URL_TEMPLATE to
 * e.g. "http://{subdomain}.localhost:3001" (browsers resolve *.localhost locally).
 */
export function storeUrl(subdomain: string): string {
  const tpl = process.env.NEXT_PUBLIC_STORE_URL_TEMPLATE ?? `https://{subdomain}.${process.env.NEXT_PUBLIC_STORE_ROOT_DOMAIN ?? 'commerceos.store'}`;
  return tpl.replace('{subdomain}', subdomain);
}

/** Asks the storefront to drop its cache for a site. Best effort: pages also refresh within 60s. */
export async function revalidateStorefront(siteId: string): Promise<boolean> {
  const base = process.env.STOREFRONT_INTERNAL_URL;
  const secret = process.env.REVALIDATE_SECRET;
  if (!base || !secret) return false;
  try {
    const res = await fetch(`${base}/api/revalidate`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ siteId }),
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch (e) {
    console.error('[storefront] revalidate failed', e);
    return false;
  }
}

/** Catalog changes are live immediately: refresh the workspace's store cache if it has one. */
export async function revalidateWorkspaceStore(supabase: SupabaseClient<Database>, workspaceId: string) {
  const { data } = await supabase.from('sites').select('id').eq('workspace_id', workspaceId).eq('status', 'published').maybeSingle();
  if (data) await revalidateStorefront(data.id);
}
