import { describe, expect, it } from 'vitest';
import { combinationCount, generateVariants, normalizeOptions, type VariantDraft } from './variants';

describe('normalizeOptions', () => {
  it('trims, dedupes and drops empties', () => {
    expect(normalizeOptions([
      { name: ' Size ', values: ['S', ' M', 'm', '', 'L'] },
      { name: 'size', values: ['XL'] },
      { name: '', values: ['x'] },
      { name: 'Color', values: [] },
    ])).toEqual([{ name: 'Size', values: ['S', 'M', 'L'] }]);
  });
});

describe('generateVariants', () => {
  const opts = [{ name: 'Size', values: ['S', 'M'] }, { name: 'Color', values: ['Red', 'Blue'] }];

  it('builds the cartesian product in option order', () => {
    const v = generateVariants(opts, [], { price: 4900 });
    expect(v.map((x) => x.title)).toEqual(['S / Red', 'S / Blue', 'M / Red', 'M / Blue']);
    expect(v.every((x) => x.price === 4900)).toBe(true);
    expect(combinationCount(opts)).toBe(4);
  });

  it('keeps existing variants (id, price, SKU, stock) when options change', () => {
    const first = generateVariants(opts, [], { price: 4900 });
    const edited: VariantDraft[] = first.map((v, i) => ({ ...v, id: `v${i}`, sku: `SKU-${i}`, price: 5000 + i, on_hand: i }));
    const next = generateVariants([{ name: 'Size', values: ['S', 'M', 'L'] }, { name: 'color', values: ['red', 'Blue'] }], edited, { price: 4900 });
    expect(next).toHaveLength(6);
    const sRed = next.find((v) => v.title === 'S / red')!;
    expect(sRed).toMatchObject({ id: 'v0', sku: 'SKU-0', price: 5000 }); // matched case-insensitively
    const lBlue = next.find((v) => v.title === 'L / Blue')!;
    expect(lBlue).toMatchObject({ price: 4900, sku: '' });
    expect(lBlue.id).toBeUndefined();
  });

  it('collapses to a single default variant without options, keeping its data', () => {
    const v = generateVariants([], [{ id: 'v1', title: 'S', option_values: { Size: 'S' }, price: 100, compare_at_price: null, sku: 'A', on_hand: 2, track_inventory: true }], { price: 0 });
    expect(v).toEqual([expect.objectContaining({ id: 'v1', title: 'Default', option_values: {}, sku: 'A' })]);
  });

  it('refuses more than 250 combinations', () => {
    const big = [1, 2, 3].map((n) => ({ name: `O${n}`, values: Array.from({ length: 7 }, (_, i) => `${n}-${i}`) }));
    expect(() => generateVariants(big, [], { price: 0 })).toThrow(/250/);
  });
});
