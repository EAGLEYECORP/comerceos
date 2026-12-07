'use client';

import { currencyDecimals, formatMoney } from '@commerceos/commerce';
import { Badge, Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Field, Input } from '@commerceos/ui';
import { Plus, Trash2, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { saveShipping, saveTaxes } from '@/app/w/[ws]/settings/commerce-actions';
import { MoneyInput } from '@/components/products/money-input';
import { COUNTRY_CODES, countryName, EU_COUNTRIES, VAT_SUGGESTIONS } from '@/lib/countries';

type Rate = { name: string; price: number; min_subtotal: number | null; delivery_estimate: string | null };
type Zone = { id?: string; name: string; countries: string[]; rates: Rate[] };
type Tax = { name: string; country: string | null; rate_bps: number; applies_to: 'all' | 'physical' | 'digital' | 'service' | 'shipping'; is_inclusive: boolean };

const selectCls = 'h-9 rounded-control border border-input bg-surface-raised px-2 text-[13px]';

function SaveBar({ dirty, pending, onSave }: { dirty: boolean; pending: boolean; onSave: () => void }) {
  return <div className="flex justify-end"><Button type="button" disabled={!dirty} loading={pending} onClick={onSave}>Save</Button></div>;
}

export function ShippingEditor({ ws, initial, currency, locale, homeCountry, canEdit }: { ws: string; initial: Zone[]; currency: string; locale: string; homeCountry: string | null; canEdit: boolean }) {
  const [zones, setZones] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = JSON.stringify(zones) !== JSON.stringify(initial);
  const used = new Set(zones.flatMap((z) => z.countries));
  const patchZone = (i: number, p: Partial<Zone>) => setZones((zs) => zs.map((z, k) => (k === i ? { ...z, ...p } : z)));
  const patchRate = (i: number, r: number, p: Partial<Rate>) => patchZone(i, { rates: zones[i]!.rates.map((x, k) => (k === r ? { ...x, ...p } : x)) });
  const freeOver = 50 * 10 ** currencyDecimals(currency);
  const sorted = COUNTRY_CODES.map((c) => ({ c, n: countryName(c, locale) })).sort((a, b) => a.n.localeCompare(b.n, locale));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Shipping</CardTitle>
        <CardDescription>
          {zones.length === 0
            ? 'No zones yet: physical products ship free, to any country. Add a zone to set prices and limit where you deliver.'
            : 'Customers can only order to countries in a zone. They pick from the rates of their zone at checkout.'}
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {zones.map((z, i) => (
          <fieldset key={i} className="grid gap-3 rounded-card border border-border p-4" disabled={!canEdit} data-testid="shipping-zone">
            <div className="flex items-end gap-2">
              <Field label="Zone name" htmlFor={`z-name-${i}`} className="flex-1"><Input id={`z-name-${i}`} value={z.name} maxLength={60} onChange={(e) => patchZone(i, { name: e.target.value })} /></Field>
              <Button type="button" variant="ghost" size="sm" aria-label={`Remove zone ${z.name}`} onClick={() => setZones((zs) => zs.filter((_, k) => k !== i))}><Trash2 /></Button>
            </div>
            <div className="grid gap-2">
              <span className="text-[13px] font-medium">Countries</span>
              <div className="flex flex-wrap gap-1.5">
                {z.countries.map((c) => (
                  <Badge key={c} className="gap-1 pr-1">{countryName(c, locale)}
                    <button type="button" aria-label={`Remove ${countryName(c, locale)}`} className="rounded-full p-0.5 hover:bg-black/10" onClick={() => patchZone(i, { countries: z.countries.filter((x) => x !== c) })}><X className="size-3" /></button>
                  </Badge>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Add a country" className={selectCls} value="" onChange={(e) => e.target.value && patchZone(i, { countries: [...z.countries, e.target.value] })}>
                  <option value="">Add a country…</option>
                  {sorted.filter(({ c }) => !used.has(c)).map(({ c, n }) => <option key={c} value={c}>{n}</option>)}
                </select>
                <Button type="button" size="sm" variant="secondary" onClick={() => patchZone(i, { countries: [...z.countries, ...EU_COUNTRIES.filter((c) => !used.has(c))] })}>Add EU countries</Button>
              </div>
            </div>
            <div className="grid gap-2">
              <span className="text-[13px] font-medium">Rates</span>
              {z.rates.map((r, k) => (
                <div key={k} className="grid items-end gap-2 sm:grid-cols-[1fr_7rem_8rem_auto]">
                  <Field label="Name" htmlFor={`r-${i}-${k}`}><Input id={`r-${i}-${k}`} value={r.name} placeholder="Standard" maxLength={60} onChange={(e) => patchRate(i, k, { name: e.target.value })} /></Field>
                  <Field label="Price" htmlFor={`rp-${i}-${k}`}><MoneyInput id={`rp-${i}-${k}`} value={r.price} currency={currency} onChange={(v) => patchRate(i, k, { price: v ?? 0 })} /></Field>
                  <Field label="For orders over" htmlFor={`rm-${i}-${k}`}><MoneyInput id={`rm-${i}-${k}`} value={r.min_subtotal} placeholder="Any" currency={currency} onChange={(v) => patchRate(i, k, { min_subtotal: v })} /></Field>
                  <Button type="button" variant="ghost" size="sm" aria-label="Remove rate" disabled={z.rates.length <= 1} onClick={() => patchZone(i, { rates: z.rates.filter((_, x) => x !== k) })}><Trash2 /></Button>
                  <Input className="sm:col-span-3" aria-label="Delivery estimate" placeholder="Delivery estimate, e.g. 2–4 business days" value={r.delivery_estimate ?? ''} maxLength={60} onChange={(e) => patchRate(i, k, { delivery_estimate: e.target.value || null })} />
                </div>
              ))}
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" variant="ghost" onClick={() => patchZone(i, { rates: [...z.rates, { name: '', price: 0, min_subtotal: null, delivery_estimate: null }] })}><Plus /> Add rate</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => patchZone(i, { rates: [...z.rates, { name: 'Free shipping', price: 0, min_subtotal: freeOver, delivery_estimate: null }] })}><Plus /> Free shipping over {formatMoney(freeOver, currency, locale)}</Button>
              </div>
            </div>
          </fieldset>
        ))}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" variant="secondary" onClick={() => setZones((zs) => [...zs, {
              name: zs.length === 0 && homeCountry ? countryName(homeCountry, locale) : 'New zone',
              countries: zs.length === 0 && homeCountry && !used.has(homeCountry) ? [homeCountry] : [],
              rates: [{ name: 'Standard', price: 0, min_subtotal: null, delivery_estimate: null }],
            }])}><Plus /> Add zone</Button>
            <div className="ml-auto">
              <SaveBar dirty={dirty} pending={pending} onSave={() => start(async () => {
                const res = await saveShipping(ws, zones);
                if (!res.ok) return void toast.error(res.error);
                toast.success('Shipping saved');
                router.refresh();
              })} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

export function TaxesEditor({ ws, initial, locale, homeCountry, canEdit }: { ws: string; initial: Tax[]; locale: string; homeCountry: string | null; canEdit: boolean }) {
  const [taxes, setTaxes] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = JSON.stringify(taxes) !== JSON.stringify(initial);
  const patch = (i: number, p: Partial<Tax>) => setTaxes((ts) => ts.map((t, k) => (k === i ? { ...t, ...p } : t)));
  const suggestion = homeCountry ? VAT_SUGGESTIONS[homeCountry] : undefined;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Taxes</CardTitle>
        <CardDescription>Included taxes are already in your prices (typical for VAT): checkout shows them. Added taxes go on top of the price. Check the rules that apply to you with an accountant.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {taxes.length === 0 && <p className="text-[13px] text-muted-foreground">No taxes: prices are charged as shown.</p>}
        {taxes.map((t, i) => (
          <fieldset key={i} className="grid items-end gap-2 rounded-card border border-border p-3 sm:grid-cols-[1fr_6rem_9rem_auto]" disabled={!canEdit} data-testid="tax-rate">
            <Field label="Name" htmlFor={`t-name-${i}`}><Input id={`t-name-${i}`} value={t.name} maxLength={60} onChange={(e) => patch(i, { name: e.target.value })} /></Field>
            <Field label="Rate %" htmlFor={`t-rate-${i}`}>
              <Input id={`t-rate-${i}`} inputMode="decimal" defaultValue={String(t.rate_bps / 100)}
                onChange={(e) => { const n = Number(e.target.value.replace(',', '.')); if (Number.isFinite(n) && n >= 0 && n <= 100) patch(i, { rate_bps: Math.round(n * 100) }); }} />
            </Field>
            <Field label="Country" htmlFor={`t-country-${i}`}>
              <select id={`t-country-${i}`} className={selectCls} value={t.country ?? ''} onChange={(e) => patch(i, { country: e.target.value || null })}>
                <option value="">All countries</option>
                {COUNTRY_CODES.map((c) => <option key={c} value={c}>{countryName(c, locale)}</option>)}
              </select>
            </Field>
            <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${t.name}`} onClick={() => setTaxes((ts) => ts.filter((_, k) => k !== i))}><Trash2 /></Button>
            <div className="flex flex-wrap items-center gap-4 text-[13px] sm:col-span-4">
              <label className="flex items-center gap-2"><Checkbox checked={t.is_inclusive} onChange={(e) => patch(i, { is_inclusive: e.target.checked })} /> Included in prices</label>
              <label className="flex items-center gap-2">Applies to
                <select className={selectCls} value={t.applies_to} onChange={(e) => patch(i, { applies_to: e.target.value as Tax['applies_to'] })}>
                  <option value="all">Products and shipping</option>
                  <option value="physical">Physical products</option>
                  <option value="digital">Digital products</option>
                  <option value="service">Services</option>
                  <option value="shipping">Shipping only</option>
                </select>
              </label>
            </div>
          </fieldset>
        ))}
        {canEdit && (
          <div className="flex flex-wrap items-center gap-2">
            {suggestion && !taxes.some((t) => t.country === homeCountry) && (
              <Button type="button" size="sm" variant="secondary" onClick={() => setTaxes((ts) => [...ts, { ...suggestion, country: homeCountry, applies_to: 'all', is_inclusive: true }])}><Plus /> {suggestion.name} ({countryName(homeCountry!, locale)})</Button>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={() => setTaxes((ts) => [...ts, { name: '', country: homeCountry, rate_bps: 0, applies_to: 'all', is_inclusive: true }])}><Plus /> Add tax</Button>
            <div className="ml-auto">
              <SaveBar dirty={dirty} pending={pending} onSave={() => start(async () => {
                const res = await saveTaxes(ws, taxes);
                if (!res.ok) return void toast.error(res.error);
                toast.success('Taxes saved');
                router.refresh();
              })} />
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
