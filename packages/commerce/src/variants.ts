export type ProductOption = { name: string; values: string[] };

export type VariantDraft = {
  id?: string;
  title: string;
  option_values: Record<string, string>;
  price: number | null;
  compare_at_price: number | null;
  sku: string;
  on_hand: number | null;
  track_inventory: boolean;
};

export const MAX_OPTIONS = 3;
export const MAX_VARIANTS = 250;

/** Trims, de-duplicates (case-insensitive) and drops empty options/values. */
export function normalizeOptions(options: ProductOption[]): ProductOption[] {
  const seen = new Set<string>();
  return options
    .map((o) => ({
      name: o.name.trim(),
      values: o.values.map((v) => v.trim()).filter((v, i, arr) => v && arr.findIndex((x) => x.toLowerCase() === v.toLowerCase()) === i),
    }))
    .filter((o) => {
      const key = o.name.toLowerCase();
      if (!o.name || o.values.length === 0 || seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, MAX_OPTIONS);
}

export function combinationCount(options: ProductOption[]): number {
  return normalizeOptions(options).reduce((n, o) => n * o.values.length, 1);
}

/** Case-insensitive on both option names and values, so renaming "Color" → "color" keeps variants. */
const keyOf = (values: Record<string, string>, names: string[]) => {
  const lower = new Map(Object.entries(values).map(([k, v]) => [k.toLowerCase(), v.toLowerCase()]));
  return names.map((n) => `${n.toLowerCase()}=${lower.get(n.toLowerCase()) ?? ''}`).join('|');
};

/**
 * Cartesian product of option values → variants, keeping existing variants
 * (id, price, SKU, stock) whose option values still exist. New combinations
 * inherit the default price. Order follows the option value order.
 */
export function generateVariants(options: ProductOption[], existing: VariantDraft[], defaults: { price: number | null }): VariantDraft[] {
  const opts = normalizeOptions(options);
  if (opts.length === 0) {
    const base = existing[0];
    return [{ ...(base ?? emptyVariant(defaults.price)), title: 'Default', option_values: {} }];
  }
  if (combinationCount(opts) > MAX_VARIANTS) throw new Error(`That makes more than ${MAX_VARIANTS} variants. Remove some option values.`);

  const names = opts.map((o) => o.name);
  const byKey = new Map(existing.map((v) => [keyOf(v.option_values, names), v]));
  let combos: Record<string, string>[] = [{}];
  for (const o of opts) combos = combos.flatMap((c) => o.values.map((v) => ({ ...c, [o.name]: v })));

  return combos.map((values) => {
    const prev = byKey.get(keyOf(values, names));
    const title = names.map((n) => values[n]).join(' / ');
    return prev ? { ...prev, title, option_values: values } : { ...emptyVariant(defaults.price), title, option_values: values };
  });
}

function emptyVariant(price: number | null): VariantDraft {
  return { title: 'Default', option_values: {}, price, compare_at_price: null, sku: '', on_hand: 0, track_inventory: true };
}
