'use client';

import { formatMoney } from '@commerceos/commerce';
import { CreditCard, Landmark, Lock } from 'lucide-react';
import { useRef, useState } from 'react';
import { announceCart } from '@/components/cart-events';
import { LineImage, Totals } from '@/components/order-summary';
import type { Cart } from '@/lib/cart';

export type CheckoutConfig = { card: boolean; manual: { id: string; label: string; instructions: string | null }[]; countries: string[]; country: string | null };

const field = 'grid gap-1.5 text-sm';

export function CheckoutForm({ initial, config, countries, defaultCountry, locale }: {
  initial: Cart; config: CheckoutConfig; countries: { code: string; name: string }[]; defaultCountry: string; locale: string;
}) {
  const [cart, setCart] = useState(initial);
  const [country, setCountry] = useState(defaultCountry);
  const [rate, setRate] = useState<string | null>(initial.shipping?.id ?? null);
  const methods = [...(config.card ? [{ id: 'stripe', label: 'Credit or debit card', instructions: null }] : []), ...config.manual.map((m) => ({ ...m, id: `manual:${m.id}` }))];
  const [payment, setPayment] = useState(methods[0]?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);
  const money = (n: number) => formatMoney(n, cart.currency, locale);

  async function reprice(next: { country?: string; rate?: string | null }) {
    const c = next.country ?? country;
    const r = next.rate === undefined ? rate : next.rate;
    const n = ++seq.current;
    const res = await fetch(`/api/cart?country=${encodeURIComponent(c)}${r ? `&rate=${r}` : ''}`).then((x) => x.json()).catch(() => null) as { cart?: Cart | null } | null;
    if (n !== seq.current) return; // a newer request superseded this one
    if (res?.cart) {
      setCart(res.cart);
      setRate(res.cart.shipping?.id ?? null);
    } else if (res && res.cart === null) {
      window.location.href = '/cart';
    }
  }

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '');
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: get('email'), name: get('name'), phone: get('phone'), note: get('note'), accepts_marketing: f.get('accepts_marketing') === 'on',
          payment, shipping_rate_id: rate,
          address: { line1: get('line1'), line2: get('line2'), city: get('city'), postal_code: get('postal_code'), region: get('region'), country },
        }),
      });
      const json = (await res.json().catch(() => ({}))) as { redirect?: string; error?: string };
      if (!res.ok || !json.redirect) {
        setError(json.error ?? 'Something went wrong. Please try again.');
        setBusy(false);
        void reprice({}); // stock or prices may have changed
        return;
      }
      if (json.redirect.startsWith('/orders/')) announceCart(0);
      window.location.assign(json.redirect);
    } catch {
      setError('You seem to be offline. Please try again.');
      setBusy(false);
    }
  }

  const noShipping = cart.requires_shipping && !!country && (cart.errors.includes('no_shipping') || cart.shipping_options.length === 0);
  const blocked = methods.length === 0 || cart.errors.includes('stock') || noShipping || (cart.requires_shipping && !country);

  return (
    <form onSubmit={submit} className="mt-8 grid gap-10 lg:grid-cols-[1fr_24rem]" aria-busy={busy}>
      <div className="grid gap-8">
        <section className="grid gap-4" aria-labelledby="h-contact">
          <h2 id="h-contact" className="text-lg font-semibold">Contact</h2>
          <label className={field}><span>Email</span>
            <input name="email" type="email" required autoComplete="email" defaultValue={cart.email ?? ''} className="cos-input" maxLength={254} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="accepts_marketing" className="size-4" /> Email me news and offers
          </label>
        </section>

        <section className="grid gap-4" aria-labelledby="h-ship">
          <h2 id="h-ship" className="text-lg font-semibold">{cart.requires_shipping ? 'Shipping address' : 'Your details'}</h2>
          <label className={field}><span>Full name</span>
            <input name="name" required autoComplete="name" className="cos-input" maxLength={120} minLength={2} />
          </label>
          {cart.requires_shipping && (
            <>
              <label className={field}><span>Country</span>
                <select name="country" required value={country} className="cos-input" autoComplete="country"
                  onChange={(e) => { setCountry(e.target.value); void reprice({ country: e.target.value, rate: null }); }}>
                  <option value="" disabled>Select a country</option>
                  {countries.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
                </select>
              </label>
              <label className={field}><span>Address</span>
                <input name="line1" required autoComplete="address-line1" className="cos-input" maxLength={200} />
              </label>
              <label className={field}><span>Apartment, suite, etc. <span className="cos-muted">(optional)</span></span>
                <input name="line2" autoComplete="address-line2" className="cos-input" maxLength={200} />
              </label>
              <div className="grid gap-4 sm:grid-cols-3">
                <label className={field}><span>Postal code</span>
                  <input name="postal_code" required autoComplete="postal-code" className="cos-input" maxLength={20} />
                </label>
                <label className={`${field} sm:col-span-2`}><span>City</span>
                  <input name="city" required autoComplete="address-level2" className="cos-input" maxLength={100} />
                </label>
              </div>
              <label className={field}><span>State / region <span className="cos-muted">(optional)</span></span>
                <input name="region" autoComplete="address-level1" className="cos-input" maxLength={100} />
              </label>
            </>
          )}
          <label className={field}><span>Phone <span className="cos-muted">(optional, for delivery updates)</span></span>
            <input name="phone" type="tel" autoComplete="tel" className="cos-input" maxLength={40} />
          </label>
        </section>

        {cart.requires_shipping && (
          <section className="grid gap-3" aria-labelledby="h-method">
            <h2 id="h-method" className="text-lg font-semibold">Delivery</h2>
            {!country ? (
              <p className="cos-muted text-sm">Choose your country to see delivery options.</p>
            ) : noShipping ? (
              <p className="text-sm" role="alert" style={{ color: '#b42318' }}>Sorry, we don’t deliver to this country yet.</p>
            ) : (
              <div className="grid gap-2" role="radiogroup" aria-labelledby="h-method">
                {cart.shipping_options.map((o) => (
                  <label key={o.id ?? 'default'} className="flex cursor-pointer items-center gap-3 rounded-[var(--radius)] border p-4 text-sm"
                    style={{ borderColor: (cart.shipping?.id ?? null) === o.id ? 'var(--c-text)' : 'var(--c-border)' }}>
                    <input type="radio" name="rate" checked={(cart.shipping?.id ?? null) === o.id} onChange={() => { setRate(o.id); void reprice({ rate: o.id }); }} />
                    <span className="flex-1">{o.name}{o.estimate && <span className="cos-muted block">{o.estimate}</span>}</span>
                    <span className="tabular-nums">{o.amount === 0 ? 'Free' : money(o.amount)}</span>
                  </label>
                ))}
              </div>
            )}
          </section>
        )}

        <section className="grid gap-3" aria-labelledby="h-pay">
          <h2 id="h-pay" className="text-lg font-semibold">Payment</h2>
          {methods.length === 0 ? (
            <p className="rounded-[var(--radius)] border p-4 text-sm" style={{ borderColor: 'var(--c-border)' }}>This store isn’t taking online orders yet. Please contact the store to order.</p>
          ) : (
            <div className="grid gap-2" role="radiogroup" aria-labelledby="h-pay">
              {methods.map((m) => (
                <label key={m.id} className="grid cursor-pointer gap-2 rounded-[var(--radius)] border p-4 text-sm" style={{ borderColor: payment === m.id ? 'var(--c-text)' : 'var(--c-border)' }}>
                  <span className="flex items-center gap-3">
                    <input type="radio" name="payment" value={m.id} checked={payment === m.id} onChange={() => setPayment(m.id)} />
                    {m.id === 'stripe' ? <CreditCard className="size-4" aria-hidden /> : <Landmark className="size-4" aria-hidden />}
                    <span className="font-medium">{m.label}</span>
                  </span>
                  {payment === m.id && (
                    <span className="cos-muted pl-7">
                      {m.id === 'stripe' ? 'You’ll pay on a secure Stripe page, then come back here.' : 'You’ll see the payment details on the next page.'}
                    </span>
                  )}
                </label>
              ))}
            </div>
          )}
          <label className={field}><span>Note for the seller <span className="cos-muted">(optional)</span></span>
            <textarea name="note" rows={2} className="cos-input" maxLength={1000} />
          </label>
        </section>
      </div>

      <aside className="h-fit rounded-[var(--radius)] border p-5 lg:sticky lg:top-24" style={{ borderColor: 'var(--c-border)', background: 'var(--c-surface)' }}>
        <h2 className="text-lg font-semibold">Order summary</h2>
        <ul className="mt-4 grid gap-3">
          {cart.lines.map((l) => (
            <li key={l.variant_id} className="flex items-center gap-3 text-sm">
              <div className="relative">
                <LineImage path={l.image} alt={l.title} size="size-14" />
                <span className="absolute -right-2 -top-2 grid min-w-5 place-items-center rounded-full px-1 text-[11px] font-semibold leading-5" style={{ background: 'var(--c-text)', color: 'var(--c-bg)' }}>{l.quantity}</span>
              </div>
              <span className="min-w-0 flex-1">{l.title}{l.variant_title && <span className="cos-muted block">{l.variant_title}</span>}
                {l.error && <span className="block" style={{ color: '#b42318' }}>{l.error === 'sold_out' ? 'Sold out' : `Only ${l.available} left`}</span>}</span>
              <span className="tabular-nums">{money(l.line_total)}</span>
            </li>
          ))}
        </ul>
        <Totals cart={cart} money={money} stage="checkout" />
        {cart.errors.includes('stock') && <p className="mt-3 text-sm" style={{ color: '#b42318' }}>Some items are no longer available. <a href="/cart" className="underline">Update your cart</a>.</p>}
        {error && <p role="alert" className="mt-3 text-sm" style={{ color: '#b42318' }} data-testid="checkout-error">{error}</p>}
        <button type="submit" className="cos-btn mt-5 w-full" disabled={busy || blocked} data-testid="place-order">
          <Lock className="size-4" aria-hidden />
          {busy ? 'Placing your order…' : payment === 'stripe' ? `Pay ${money(cart.total)}` : `Place order · ${money(cart.total)}`}
        </button>
        <a href="/cart" className="cos-muted mt-3 block text-center text-sm hover:underline">Back to cart</a>
      </aside>
    </form>
  );
}
