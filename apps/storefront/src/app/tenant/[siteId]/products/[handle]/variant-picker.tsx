'use client';

import { formatMoney } from '@commerceos/commerce';
import { useMemo, useState } from 'react';

type Variant = { id: string; title: string; options: Record<string, string>; price: number; compare_at_price: number | null; currency: string; available: boolean };

/** Option selectors → matching variant's price and availability. Checkout arrives in Sprint 5. */
export function VariantPicker({ options, variants, locale }: { options: { name: string; values: string[] }[]; variants: Variant[]; locale: string }) {
  const initial = variants.find((v) => v.available) ?? variants[0]!;
  const [selected, setSelected] = useState<Record<string, string>>(initial.options ?? {});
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
      <div>
        <button type="button" className="cos-btn w-full sm:w-auto" disabled>
          {variant?.available === false ? 'Sold out' : 'Add to cart'}
        </button>
        <p className="cos-muted mt-2 text-sm">Online ordering opens soon.</p>
      </div>
    </div>
  );
}
