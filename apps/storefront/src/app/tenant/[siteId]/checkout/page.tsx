import { Container } from '@commerceos/blocks';
import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { loadCart } from '@/lib/cart';
import { COUNTRY_CODES, countryOptions } from '@/lib/countries';
import { getSite } from '@/lib/site';
import { storefrontCall } from '@/lib/storefront-api';
import { CheckoutForm, type CheckoutConfig } from './checkout-form';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };
export const dynamic = 'force-dynamic';

export default async function CheckoutPage({ params, searchParams }: { params: Promise<{ siteId: string }>; searchParams: Promise<{ cancelled?: string }> }) {
  const { siteId } = await params;
  const { cancelled } = await searchParams;
  const site = await getSite(siteId);
  const [cfg, cart0] = await Promise.all([storefrontCall<CheckoutConfig | null>('checkout_config', { p_site: siteId }), loadCart(siteId)]);
  if (!cart0.ok || !cart0.data || cart0.data.lines.length === 0) redirect('/cart');
  const config: CheckoutConfig = cfg.ok && cfg.data ? cfg.data : { card: false, manual: [], countries: [], country: null };
  const country = config.countries.length === 1 ? config.countries[0]! : config.country && (config.countries.length === 0 || config.countries.includes(config.country)) ? config.country : '';
  const cart = country ? await loadCart(siteId, { country }) : cart0;
  const countries = countryOptions(config.countries.length ? config.countries : COUNTRY_CODES, site.locale);
  // Card payments need the platform's Stripe keys as well as a connected account.
  const card = config.card && !!process.env.STRIPE_SECRET_KEY;

  return (
    <Container className="py-10 sm:py-14">
      <h1 className="text-3xl font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>Checkout</h1>
      {cancelled && <p className="mt-4 rounded-[var(--radius)] border p-3 text-sm" style={{ borderColor: 'var(--c-border)' }} role="status">Payment cancelled. Your cart is still here. You can try again or choose another method.</p>}
      <CheckoutForm
        initial={cart.ok && cart.data ? cart.data : cart0.data}
        config={{ ...config, card }}
        countries={countries}
        defaultCountry={country}
        locale={site.locale}
      />
    </Container>
  );
}
