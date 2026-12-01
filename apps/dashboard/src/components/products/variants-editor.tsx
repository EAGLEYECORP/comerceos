'use client';

import { combinationCount, generateVariants, MAX_OPTIONS, MAX_VARIANTS, normalizeOptions, type ProductOption, type VariantDraft } from '@commerceos/commerce';
import { Button, Checkbox, Input, Label } from '@commerceos/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { MoneyInput } from './money-input';
import { TagInput } from './tag-input';

export function VariantsEditor({
  options,
  variants,
  currency,
  onChange,
}: {
  options: ProductOption[];
  variants: VariantDraft[];
  currency: string;
  onChange: (next: { options: ProductOption[]; variants: VariantDraft[] }) => void;
}) {
  const [bulkPrice, setBulkPrice] = useState<number | null>(null);
  // Show the options UI as soon as a row exists, even before it has values;
  // variants are generated from the complete options only.
  const hasOptions = options.length > 0;
  const completeOptions = normalizeOptions(options).length;

  const updateOptions = (next: ProductOption[]) => {
    if (combinationCount(next) > MAX_VARIANTS) return toast.error(`That would create more than ${MAX_VARIANTS} variants.`);
    const defaultPrice = variants[0]?.price ?? null;
    onChange({ options: next, variants: generateVariants(next, variants, { price: defaultPrice }) });
  };
  const updateVariant = (i: number, patch: Partial<VariantDraft>) => onChange({ options, variants: variants.map((v, j) => (j === i ? { ...v, ...patch } : v)) });

  if (!hasOptions) {
    const v = variants[0]!;
    return (
      <div className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="grid gap-1.5">
            <Label htmlFor="price">Price</Label>
            <MoneyInput id="price" value={v.price} currency={currency} onChange={(price) => updateVariant(0, { price })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="compare">Compare-at price</Label>
            <MoneyInput id="compare" value={v.compare_at_price} currency={currency} placeholder="Optional" onChange={(compare_at_price) => updateVariant(0, { compare_at_price })} />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="sku">SKU</Label>
            <Input id="sku" value={v.sku} onChange={(e) => updateVariant(0, { sku: e.target.value })} placeholder="Optional" />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="stock">Stock</Label>
            <Input id="stock" type="number" min={0} inputMode="numeric" value={v.track_inventory ? (v.on_hand ?? 0) : ''} disabled={!v.track_inventory}
              onChange={(e) => updateVariant(0, { on_hand: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0) })} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-[13px]">
          <Checkbox checked={v.track_inventory} onChange={(e) => updateVariant(0, { track_inventory: e.target.checked })} />
          Track stock for this product
        </label>
        <Button type="button" variant="secondary" size="sm" className="justify-self-start" onClick={() => updateOptions([{ name: 'Size', values: [] }])}>
          <Plus /> Add options like size or color
        </Button>
      </div>
    );
  }

  return (
    <div className="grid gap-5">
      <div className="grid gap-3">
        {options.map((o, i) => (
          <div key={i} className="grid gap-2 rounded-control border border-border p-3 sm:grid-cols-[160px_1fr_auto] sm:items-start">
            <Input aria-label={`Option ${i + 1} name`} value={o.name} placeholder="Size" onChange={(e) => updateOptions(options.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
            <TagInput aria-label={`Values for ${o.name || `option ${i + 1}`}`} value={o.values} placeholder="Type a value and press Enter" onChange={(values) => updateOptions(options.map((x, j) => (j === i ? { ...x, values } : x)))} />
            <Button type="button" variant="ghost" size="icon" aria-label={`Remove option ${o.name || i + 1}`} onClick={() => updateOptions(options.filter((_, j) => j !== i))}><Trash2 /></Button>
          </div>
        ))}
        {options.length < MAX_OPTIONS && (
          <Button type="button" variant="secondary" size="sm" className="justify-self-start" onClick={() => updateOptions([...options, { name: '', values: [] }])}>
            <Plus /> Add another option
          </Button>
        )}
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-2">
          <p className="text-[13px] font-medium">
            {completeOptions === 0 ? 'Add values to create variants' : `${variants.length} ${variants.length === 1 ? 'variant' : 'variants'}`}
          </p>
          <div className="flex items-end gap-2">
            <MoneyInput aria-label="Price for all variants" value={bulkPrice} currency={currency} placeholder="Price for all" className="w-36" onChange={setBulkPrice} />
            <Button type="button" variant="secondary" size="sm" disabled={bulkPrice == null} onClick={() => onChange({ options, variants: variants.map((v) => ({ ...v, price: bulkPrice })) })}>
              Apply to all
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto rounded-control border border-border">
          <table className="w-full min-w-[620px] text-[13px]">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
              <tr><th className="px-3 py-2 font-medium">Variant</th><th className="px-2 py-2 font-medium">Price</th><th className="px-2 py-2 font-medium">Compare-at</th><th className="px-2 py-2 font-medium">SKU</th><th className="px-2 py-2 font-medium">Stock</th></tr>
            </thead>
            <tbody className="divide-y divide-border">
              {variants.map((v, i) => (
                <tr key={v.id ?? v.title}>
                  <td className="px-3 py-1.5 font-medium">{v.title}</td>
                  <td className="w-32 px-2 py-1.5"><MoneyInput aria-label={`Price for ${v.title}`} value={v.price} currency={currency} onChange={(price) => updateVariant(i, { price })} className="h-8" /></td>
                  <td className="w-32 px-2 py-1.5"><MoneyInput aria-label={`Compare-at price for ${v.title}`} value={v.compare_at_price} currency={currency} placeholder="—" onChange={(compare_at_price) => updateVariant(i, { compare_at_price })} className="h-8" /></td>
                  <td className="w-32 px-2 py-1.5"><Input aria-label={`SKU for ${v.title}`} value={v.sku} onChange={(e) => updateVariant(i, { sku: e.target.value })} className="h-8" /></td>
                  <td className="w-24 px-2 py-1.5"><Input aria-label={`Stock for ${v.title}`} type="number" min={0} inputMode="numeric" value={v.on_hand ?? 0} onChange={(e) => updateVariant(i, { on_hand: Math.max(0, Number.parseInt(e.target.value || '0', 10) || 0) })} className="h-8" /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
