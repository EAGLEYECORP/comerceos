'use client';

import { formatMoney } from '@commerceos/commerce';
import { Minus, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { announceCart, cartRequest } from '@/components/cart-events';
import { LineImage, Totals } from '@/components/order-summary';
import type { Cart } from '@/lib/cart';

export function CartView({ initial, locale, loadError }: { initial: Cart | null; locale: string; loadError: string | null }) {
  const [cart, setCart] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(loadError);
  const [code, setCode] = useState('');

  // Keep the header badge in step with what the server says.
  useEffect(() => announceCart(initial?.item_count ?? 0), [initial]);

  async function update(body: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const res = await cartRequest<Cart>(body);
    setBusy(false);
    if (res.error) setError(res.error);
    else if (res.cart) setCart(res.cart);
    return res;
  }

  if (!cart || cart.lines.length === 0) {
    return (
      <div className="mt-10 rounded-[var(--radius)] border p-10 text-center" style={{ borderColor: 'var(--c-border)' }}>
        <p className="text-lg">Your cart is empty.</p>
        {error && <p role="alert" className="mt-2 text-sm" style={{ color: '#b42318' }}>{error}</p>}
        <a href="/collections/all" className="cos-btn mt-6 inline-flex">Continue shopping</a>
      </div>
    );
  }

  const money = (n: number) => formatMoney(n, cart.currency, locale);
  const stockProblem = cart.errors.includes('stock');
  const codeError = cart.errors.includes('discount_invalid')
    ? 'That code isn’t valid or has expired.'
    : cart.errors.includes('discount_min_subtotal') ? 'Your cart doesn’t reach the minimum for that code yet.' : null;

  return (
    <div className="mt-8 grid gap-10 lg:grid-cols-[1fr_22rem]" aria-busy={busy}>
      <ul className="divide-y" style={{ borderColor: 'var(--c-border)' }} data-testid="cart-lines">
        {cart.lines.map((l) => (
          <li key={l.variant_id} className="flex gap-4 py-5" style={{ borderColor: 'var(--c-border)' }}>
            <LineImage path={l.image} alt={l.title} />
            <div className="flex min-w-0 flex-1 flex-col gap-2">
              <div className="flex justify-between gap-4">
                <div className="min-w-0">
                  <a href={`/products/${l.handle}`} className="font-medium no-underline hover:underline">{l.title}</a>
                  {l.variant_title && <p className="cos-muted text-sm">{l.variant_title}</p>}
                  <p className="cos-muted text-sm tabular-nums">{money(l.unit_price)}</p>
                </div>
                <p className="shrink-0 font-medium tabular-nums">{money(l.line_total)}</p>
              </div>
              <div className="flex items-center gap-3">
                <div className="flex items-center rounded-[var(--radius)] border" style={{ borderColor: 'var(--c-border)' }}>
                  <button type="button" aria-label={`Decrease quantity of ${l.title}`} className="grid size-10 place-items-center disabled:opacity-40" disabled={busy || l.quantity <= 1}
                    onClick={() => update({ set: { variant_id: l.variant_id, quantity: l.quantity - 1 } })}><Minus className="size-4" aria-hidden /></button>
                  <span className="w-8 text-center tabular-nums" aria-label={`Quantity ${l.quantity}`}>{l.quantity}</span>
                  <button type="button" aria-label={`Increase quantity of ${l.title}`} className="grid size-10 place-items-center disabled:opacity-40" disabled={busy || l.quantity >= 99 || (l.available !== null && l.quantity >= l.available)}
                    onClick={() => update({ set: { variant_id: l.variant_id, quantity: l.quantity + 1 } })}><Plus className="size-4" aria-hidden /></button>
                </div>
                <button type="button" className="cos-muted inline-flex min-h-10 items-center gap-1.5 text-sm hover:underline" disabled={busy}
                  onClick={() => update({ set: { variant_id: l.variant_id, quantity: 0 } })}><Trash2 className="size-4" aria-hidden /> Remove</button>
              </div>
              {l.error && (
                <p className="text-sm" style={{ color: '#b42318' }}>
                  {l.error === 'sold_out' ? 'Sold out. Remove it to continue.' : `Only ${l.available} left. Lower the quantity to continue.`}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>

      <aside className="h-fit rounded-[var(--radius)] border p-5" style={{ borderColor: 'var(--c-border)', background: 'var(--c-surface)' }}>
        <h2 className="text-lg font-semibold">Summary</h2>
        <form
          className="mt-4 flex gap-2"
          onSubmit={async (e) => {
            e.preventDefault();
            if (code.trim()) {
              const res = await update({ code: code.trim() });
              if (!res.error) setCode('');
            }
          }}
        >
          <label htmlFor="discount-code" className="sr-only">Discount code</label>
          <input id="discount-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Discount code" autoComplete="off"
            className="cos-input min-w-0 flex-1 text-sm" />
          <button type="submit" className="cos-btn px-4 text-sm" data-variant="secondary" disabled={busy || !code.trim()}>Apply</button>
        </form>
        {cart.codes.length > 0 && (
          <p className="mt-2 flex items-center justify-between text-sm">
            <span>Code <strong>{cart.codes[0]}</strong></span>
            <button type="button" className="cos-muted hover:underline" onClick={() => update({ code: null })}>Remove</button>
          </p>
        )}
        {codeError && <p className="mt-1 text-sm" style={{ color: '#b42318' }}>{codeError}</p>}
        <Totals cart={cart} money={money} stage="cart" />
        {error && <p role="alert" className="mt-3 text-sm" style={{ color: '#b42318' }}>{error}</p>}
        {stockProblem || codeError ? (
          <button type="button" className="cos-btn mt-5 w-full" disabled>Checkout</button>
        ) : (
          <a href="/checkout" className="cos-btn mt-5 flex w-full justify-center" data-testid="go-checkout">Checkout</a>
        )}
        <a href="/collections/all" className="cos-muted mt-3 block text-center text-sm hover:underline">Continue shopping</a>
      </aside>
    </div>
  );
}
