'use client';

import { slugify } from '@commerceos/auth';
import { Button, cn, Field, FormMessage, Input, Select } from '@commerceos/ui';
import { Briefcase, Layers, ShoppingBag } from 'lucide-react';
import { useActionState, useState } from 'react';
import type { ActionState } from '@/lib/errors';
import { COUNTRIES, CURRENCIES } from '@/lib/regions';
import { createWorkspace } from './actions';

const TYPES = [
  { value: 'ecommerce', label: 'Products', hint: 'Sell physical or digital goods', icon: ShoppingBag },
  { value: 'services', label: 'Services', hint: 'Quotes, invoices, bookings', icon: Briefcase },
  { value: 'hybrid', label: 'Both', hint: 'Products and services', icon: Layers },
] as const;

export function WorkspaceForm() {
  const [state, action, pending] = useActionState<ActionState, FormData>(createWorkspace, {});
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [type, setType] = useState<string>('ecommerce');
  const [country, setCountry] = useState('');
  const [currency, setCurrency] = useState('USD');
  const timezone = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'UTC';

  return (
    <form action={action} className="grid gap-5">
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <input type="hidden" name="timezone" value={timezone} />
      <Field label="Business name" htmlFor="name">
        <Input
          id="name"
          name="name"
          value={name}
          placeholder="Luna Skin"
          required
          autoFocus
          onChange={(e) => {
            setName(e.target.value);
            if (!slugTouched) setSlug(slugify(e.target.value));
          }}
        />
      </Field>
      <Field label="Workspace URL" htmlFor="slug" hint="You can connect your own domain to your store later.">
        <div className="flex items-center rounded-control border border-input bg-surface-raised focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
          <span className="pl-3 text-sm text-muted-foreground select-none">app.commerceos.io/w/</span>
          <input
            id="slug"
            name="slug"
            value={slug}
            required
            pattern="[a-z0-9-]{3,40}"
            className="h-9 min-w-0 flex-1 bg-transparent pr-3 text-sm outline-none"
            onChange={(e) => {
              setSlugTouched(true);
              setSlug(slugify(e.target.value) || e.target.value.toLowerCase());
            }}
          />
        </div>
      </Field>
      <fieldset className="grid gap-1.5">
        <legend className="mb-1.5 text-[13px] font-medium">What do you sell?</legend>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {TYPES.map((t) => (
            <label
              key={t.value}
              className={cn(
                'flex cursor-pointer flex-col gap-1 rounded-card border p-3 transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
                type === t.value ? 'border-accent bg-accent-subtle' : 'border-border hover:bg-muted',
              )}
            >
              <input type="radio" name="businessType" value={t.value} checked={type === t.value} onChange={() => setType(t.value)} className="sr-only" />
              <t.icon className={cn('size-4', type === t.value ? 'text-accent' : 'text-muted-foreground')} aria-hidden />
              <span className="text-[13px] font-medium">{t.label}</span>
              <span className="text-xs text-muted-foreground">{t.hint}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <Field label="Country" htmlFor="country">
          <Select
            id="country"
            name="country"
            value={country}
            onChange={(e) => {
              setCountry(e.target.value);
              const c = COUNTRIES.find((x) => x.code === e.target.value);
              if (c) setCurrency(c.currency);
            }}
          >
            <option value="">Select…</option>
            {COUNTRIES.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
          </Select>
        </Field>
        <Field label="Currency" htmlFor="currency">
          <Select id="currency" name="currency" value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {CURRENCIES.map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </Field>
      </div>
      <Button type="submit" size="lg" loading={pending} disabled={!name || !slug}>
        Create workspace
      </Button>
    </form>
  );
}
