'use client';

import { formatMoney } from '@commerceos/commerce';
import { Check, Minus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { cartRequest } from '@/components/cart-events';

type Variant = { id: string; title: string; options: Record<string, string>; price: number; compare_at_price: number | null; currency: string; available: boolean };

/** Option selectors → matching variant's price and availability, quantity, add to cart. */
export function VariantPicker({ options, variants, locale }: { options: { name: string; values: string[] }[]; variants: Variant[]; locale: string }) {
  const initial = variants.find((v) => v.available) ?? variants[0]!;
  const [selected, setSelected] = useState<Record<string, string>>(initial.options ?? {});
  const [qty, setQty] = useState(1);
  const [state, setState] = useState<{ busy?: boolean; added?: boolean; error?: string }>({});
  const variant = useMemo(
    () => variants.find((v) => options.every((o) => v.options?.[o.name] === selected[o.name])) ?? null,
    [variants, options, selected],
  );

  return (
    <div className="mt-6 grid gap-6">
      <p className="text-2xl tabular-nums" aria-live="polite">
        {variant ? formatMoney(variant.price, variant.currency, locale) : 'Unavailable'}
        {variant?.compare_at_price != null && variant.compare_at_price > variant.price && (
          <s className="cos-muted ml-3 text-lg">{formatMoney(variant.compare_at_price, variant.currency, locale)}</s>
        )}
      </p>
      {options.map((o) => (
        <fieldset key={o.name}>
          <legend className="mb-2 text-sm font-medium">{o.name}: <span className="cos-muted">{selected[o.name]}</span></legend>
          <div className="flex flex-wrap gap-2">
            {o.values.map((val) => {
              const active = selected[o.name] === val;
              const exists = variants.some((v) => v.options?.[o.name] === val && options.every((x) => x.name === o.name || v.options?.[x.name] === selected[x.name]));
              return (
                <button
                  key={val}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelected((s) => ({ ...s, [o.name]: val }))}
                  className="min-h-11 rounded-[var(--radius)] border px-4 text-sm font-medium transition-colors"
                  style={{
                    borderColor: active ? 'var(--c-text)' : 'var(--c-border)',
                    background: active ? 'var(--c-text)' : 'transparent',
                    color: active ? 'var(--c-bg)' : 'var(--c-text)',
                    opacity: exists ? 1 : 0.45,
                    textDecoration: exists ? 'none' : 'line-through',
                  }}
                >
                  {val}
                </button>
              );
            })}
          </div>
        </fieldset>
      ))}
      <div className="grid gap-3">
        <div className="flex flex-wrap items-stretch gap-3">
          <div className="flex items-center rounded-[var(--radius)] border" style={{ borderColor: 'var(--c-border)' }}>
            <button type="button" aria-label="Decrease quantity" className="grid size-11 place-items-center disabled:opacity-40" disabled={qty <= 1} onClick={() => setQty((q) => Math.max(1, q - 1))}>
              <Minus className="size-4" aria-hidden />
            </button>
            <span className="w-8 text-center tabular-nums" aria-live="polite" aria-label={`Quantity ${qty}`}>{qty}</span>
            <button type="button" aria-label="Increase quantity" className="grid size-11 place-items-center disabled:opacity-40" disabled={qty >= 99} onClick={() => setQty((q) => Math.min(99, q + 1))}>
              <Plus className="size-4" aria-hidden />
            </button>
          </div>
          <button
            type="button"
            className="cos-btn flex-1 sm:flex-none"
            disabled={!variant || !variant.available || state.busy}
            onClick={async () => {
              if (!variant) return;
              setState({ busy: true });
              const res = await cartRequest({ add: { variant_id: variant.id, quantity: qty } });
              setState(res.error ? { error: res.error } : { added: true });
            }}
          >
            {!variant ? 'Unavailable' : !variant.available ? 'Sold out' : state.busy ? 'Adding…' : 'Add to cart'}
          </button>
        </div>
        <div aria-live="polite" className="min-h-6 text-sm">
          {state.added && (
            <p className="flex flex-wrap items-center gap-x-3 gap-y-1" data-testid="added-to-cart">
              <span className="inline-flex items-center gap-1.5"><Check className="size-4" aria-hidden /> Added to your cart.</span>
              <a href="/cart" className="font-medium underline">View cart</a>
              <a href="/checkout" className="font-medium underline">Checkout</a>
            </p>
          )}
          {state.error && <p role="alert" style={{ color: '#b42318' }}>{state.error}</p>}
        </div>
      </div>
    </div>
  );
}
