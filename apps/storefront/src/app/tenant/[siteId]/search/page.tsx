import { Container, ProductCard, type ProductSummary } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { getSite, renderCtx } from '@/lib/site';
import { storefrontRpc } from '@/lib/storefront-api';

type Props = { params: Promise<{ siteId: string }>; searchParams: Promise<{ q?: string }> };
type Hit = { id: string; handle: string; title: string; price: number | null; currency: string | null; image: string | null };

export const metadata: Metadata = { title: 'Search', description: 'Search our products.', robots: { index: false } }; // results pages stay out of search engines

export default async function SearchPage({ params, searchParams }: Props) {
  const [{ siteId }, sp] = await Promise.all([params, searchParams]);
  const site = await getSite(siteId);
  const q = (sp.q ?? '').trim().slice(0, 100);
  const hits = q ? ((await storefrontRpc<Hit[]>('search_products', { p_site: siteId, q, lim: 48 }, { revalidate: false })) ?? []) : [];
  const products: ProductSummary[] = hits.map((h) => ({ handle: h.handle, title: h.title, min_price: h.price, max_price: h.price, compare_at_price: null, currency: h.currency, image: h.image, image_alt: h.title, available: true }));
  return (
    <Container className="py-12 sm:py-16">
      <h1 className="mb-6 text-3xl font-semibold">Search</h1>
      <form role="search" className="mb-10 flex max-w-xl gap-2">
        <label htmlFor="q" className="sr-only">Search products</label>
        <input id="q" name="q" defaultValue={q} placeholder="Search products" className="cos-input" autoFocus />
        <button type="submit" className="cos-btn">Search</button>
      </form>
      {q && <p className="cos-muted mb-6">{products.length} {products.length === 1 ? 'result' : 'results'} for “{q}”</p>}
      <div className="grid grid-cols-2 gap-x-5 gap-y-10 lg:grid-cols-4">{products.map((p) => <ProductCard key={p.handle} product={p} ctx={renderCtx(site)} headingLevel={2} />)}</div>
    </Container>
  );
}
