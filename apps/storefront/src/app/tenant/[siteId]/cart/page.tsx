import { Container } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { loadCart } from '@/lib/cart';
import { getSite } from '@/lib/site';
import { CartView } from './cart-view';

export const metadata: Metadata = { title: 'Your cart', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function CartPage({ params }: { params: Promise<{ siteId: string }> }) {
  const { siteId } = await params;
  const [site, res] = await Promise.all([getSite(siteId), loadCart(siteId)]);
  return (
    <Container className="py-10 sm:py-14">
      <h1 className="text-3xl font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>Your cart</h1>
      <CartView initial={res.ok ? res.data : null} locale={site.locale} loadError={res.ok ? null : res.message} />
    </Container>
  );
}
