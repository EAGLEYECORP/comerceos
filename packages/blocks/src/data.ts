import { BLOCKS_BY_TYPE } from './registry';
import type { BlockData, DataRequest, DataSource, PageContent } from './types';

const key = (r: DataRequest) => JSON.stringify(r);

/** Fetches what each section needs, de-duplicating identical requests. Returns data by section id. */
export async function resolveBlockData(content: PageContent, source: DataSource): Promise<Record<string, BlockData>> {
  const requests = new Map<string, DataRequest>();
  const bySection: [string, string][] = [];
  for (const s of content.sections) {
    const req = BLOCKS_BY_TYPE[s.type]?.data?.(s.props);
    if (!req) continue;
    requests.set(key(req), req);
    bySection.push([s.id, key(req)]);
  }
  const results = new Map<string, BlockData>();
  await Promise.all(
    [...requests].map(async ([k, r]) => {
      try {
        if (r.kind === 'products') results.set(k, { products: await source.products(r.collection, r.limit) });
        else if (r.kind === 'collections') results.set(k, { collections: await source.collections(r.limit) });
        else results.set(k, { product: await source.product(r.handle) });
      } catch (e) {
        console.error('[blocks] data request failed', r, e);
        results.set(k, {});
      }
    }),
  );
  return Object.fromEntries(bySection.map(([id, k]) => [id, results.get(k) ?? {}]));
}
