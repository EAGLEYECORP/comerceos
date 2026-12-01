import { Container, ProductCard } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { absoluteUrl, getSite, renderCtx } from '@/lib/site';
import { listProducts, storefrontRpc } from '@/lib/storefront-api';

type Props = { params: Promise<{ siteId: string; handle: string }>; searchParams: Promise<{ sort?: string; page?: string }> };
type Collection = { handle: string; title: string; description_html: string | null; seo: { meta_title?: string; meta_description?: string } | null };
const PAGE_SIZE = 24;
const SORTS = [{ value: 'featured', label: 'Featured' }, { value: 'newest', label: 'Newest' }, { value: 'price_asc', label: 'Price, low to high' }, { value: 'price_desc', label: 'Price, high to low' }];

async function loadCollection(siteId: string, handle: string): Promise<Collection> {
  if (!/^[a-z0-9-]{1,100}$/.test(handle)) notFound();
  if (handle === 'all') return { handle: 'all', title: 'All products', description_html: null, seo: null };
  const c = await storefrontRpc<Collection | null>('get_collection', { p_site: siteId, p_handle: handle }, { siteId });
  if (!c) notFound();
  return c;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { siteId, handle } = await params;
  const [site, c] = await Promise.all([getSite(siteId), loadCollection(siteId, handle)]);
  return {
    title: c.seo?.meta_title || c.title,
    description: c.seo?.meta_description || c.description_html?.replace(/<[^>]+>/g, ' ').trim().slice(0, 155) || `Shop ${c.handle === 'all' ? 'all products' : c.title} at ${site.name}.`,
    alternates: { canonical: absoluteUrl(site, `/collections/${c.handle}`) },
  };
}

export default async function CollectionPage({ params, searchParams }: Props) {
  const [{ siteId, handle }, sp] = await Promise.all([params, searchParams]);
  const [site, c] = await Promise.all([getSite(siteId), loadCollection(siteId, handle)]);
  const sort = SORTS.some((s) => s.value === sp.sort) ? sp.sort! : 'featured';
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const products = (await listProducts(siteId, { collection: handle, sort, limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })) ?? [];
  const total = products[0]?.total_count ?? 0;
  const ctx = renderCtx(site);
  const href = (p: number) => `/collections/${handle}?${new URLSearchParams({ ...(sort !== 'featured' ? { sort } : {}), page: String(p) })}`;

  return (
    <Container className="py-12 sm:py-16">
      <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold sm:text-4xl">{c.title}</h1>
          {c.description_html && <p className="cos-muted mt-2 max-w-2xl">{c.description_html.replace(/<[^>]+>/g, ' ').trim()}</p>}
        </div>
        <form className="flex items-center gap-2 text-sm">
          <label htmlFor="sort" className="cos-muted">Sort</label>
          <select id="sort" name="sort" defaultValue={sort} className="cos-input min-h-10 w-auto py-1.5">
            {SORTS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <button type="submit" className="cos-btn min-h-10 px-4 py-1.5" data-variant="secondary">Apply</button>
        </form>
      </div>
      {products.length === 0 ? (
        <p className="cos-muted py-16 text-center">No products here yet.</p>
      ) : (
        <div className="grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4">{products.map((p, i) => <ProductCard key={p.handle} product={p} ctx={ctx} priority={i < 4} headingLevel={2} />)}</div>
      )}
      {total > PAGE_SIZE && (
        <nav aria-label="Pagination" className="mt-12 flex justify-center gap-3">
          {page > 1 && <a href={href(page - 1)} className="cos-btn" data-variant="secondary" rel="prev">Previous</a>}
          {page * PAGE_SIZE < total && <a href={href(page + 1)} className="cos-btn" data-variant="secondary" rel="next">Next</a>}
        </nav>
      )}
    </Container>
  );
}
