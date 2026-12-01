/**
 * Calls the public `storefront.*` RPCs through PostgREST with the anon key.
 * Requires `storefront` in the project's exposed schemas (Supabase → API settings).
 */
export async function storefrontRpc<T>(fn: string, args: Record<string, unknown>, init?: { revalidate?: number; tags?: string[] }): Promise<T | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Content-Profile': 'storefront', 'Accept-Profile': 'storefront' },
      body: JSON.stringify(args),
      next: { revalidate: init?.revalidate ?? 60, tags: init?.tags },
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}
