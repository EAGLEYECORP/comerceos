import type { CollectionSummary, DataSource, ProductSummary } from '@commerceos/blocks';

const DEFAULT_REVALIDATE = 60; // seconds; publishing also revalidates on demand by tag

/**
 * Calls the public `storefront.*` RPCs through PostgREST with the anon key.
 * Requires `storefront` in the project's exposed schemas (supabase/config.toml does this locally).
 * Cached per tag `site:<id>` so a publish can refresh a whole site at once.
 */
export async function storefrontRpc<T>(fn: string, args: Record<string, unknown>, opts: { siteId?: string; revalidate?: number | false } = {}): Promise<T | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Content-Profile': 'storefront', 'Accept-Profile': 'storefront' },
      body: JSON.stringify(args),
      ...(opts.revalidate === false
        ? { cache: 'no-store' as const }
        : { next: { revalidate: opts.revalidate ?? DEFAULT_REVALIDATE, tags: opts.siteId ? [`site:${opts.siteId}`] : [] } }),
    });
    if (!res.ok) {
      if (res.status >= 500) console.error(`[storefront] ${fn} failed: ${res.status}`);
      return null;
    }
    return (await res.json()) as T;
  } catch (e) {
    console.error(`[storefront] ${fn} failed`, e);
    return null;
  }
}

export function mediaUrl(path: string | null | undefined): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!path || !base) return null;
  return `${base}/storage/v1/object/public/public-media/${path.split('/').map(encodeURIComponent).join('/')}`;
}

type ListRow = ProductSummary & { total_count: number };

export function listProducts(siteId: string, opts: { collection?: string | null; sort?: string; limit?: number; offset?: number } = {}) {
  return storefrontRpc<ListRow[]>('list_products', {
    p_site: siteId, p_collection: opts.collection ?? null, p_sort: opts.sort ?? 'featured', p_limit: opts.limit ?? 24, p_offset: opts.offset ?? 0,
  }, { siteId });
}

export function dataSource(siteId: string): DataSource {
  return {
    products: async (collection, limit) => (await listProducts(siteId, { collection, limit })) ?? [],
    collections: async (limit) => (await storefrontRpc<CollectionSummary[]>('list_collections', { p_site: siteId, p_limit: limit }, { siteId })) ?? [],
    product: async (handle) => {
      const p = await getProduct(siteId, handle);
      if (!p) return null;
      const prices = p.variants.map((v) => v.price);
      return {
        handle: p.handle, title: p.title, min_price: Math.min(...prices), max_price: Math.max(...prices),
        compare_at_price: p.variants.find((v) => v.compare_at_price && v.compare_at_price > v.price)?.compare_at_price ?? null,
        currency: p.variants[0]?.currency ?? null, image: p.media[0]?.path ?? null, image_alt: p.media[0]?.alt ?? null,
        available: p.variants.some((v) => v.available),
      };
    },
  };
}

export type ProductDetail = {
  id: string;
  handle: string;
  title: string;
  description_html: string | null;
  bullets: string[];
  options: { name: string; values: string[] }[];
  seo: { meta_title?: string; meta_description?: string };
  media: { path: string; alt: string | null; w: number | null; h: number | null }[];
  variants: { id: string; title: string; options: Record<string, string>; price: number; compare_at_price: number | null; currency: string; available: boolean }[];
};

export function getProduct(siteId: string, handle: string) {
  return storefrontRpc<ProductDetail | null>('get_product', { p_site: siteId, p_handle: handle }, { siteId });
}

export type RpcResult<T> = { ok: true; data: T } | { ok: false; status: number; code?: string; message: string };

/** Uncached RPC for writes and per-visitor reads; keeps the database's message for user-facing errors (22023). */
export async function storefrontCall<T>(fn: string, args: Record<string, unknown>): Promise<RpcResult<T>> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { ok: false, status: 503, message: 'The store is not available right now.' };
  try {
    const res = await fetch(`${url}/rest/v1/rpc/${fn}`, {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json', 'Content-Profile': 'storefront', 'Accept-Profile': 'storefront' },
      body: JSON.stringify(args),
      cache: 'no-store',
    });
    if (res.ok) {
      const body = await res.text(); // void functions answer with an empty body
      return { ok: true, data: (body ? JSON.parse(body) : null) as T };
    }
    const err = (await res.json().catch(() => ({}))) as { code?: string; message?: string };
    if (err.code === '22023' || err.code === 'P0002') return { ok: false, status: 422, code: err.code, message: err.message ?? 'Invalid request.' };
    console.error(`[storefront] ${fn} failed: ${res.status} ${err.code ?? ''}`);
    return { ok: false, status: 500, code: err.code, message: 'Something went wrong. Please try again.' };
  } catch (e) {
    console.error(`[storefront] ${fn} failed`, e);
    return { ok: false, status: 503, message: 'The store is not reachable right now. Please try again.' };
  }
}
