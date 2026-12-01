'use client';

import { slugify } from '@commerceos/auth';
import { THEME_PRESETS } from '@commerceos/blocks';
import { Button, cn, Field, FormMessage, Input } from '@commerceos/ui';
import { useRouter } from 'next/navigation';
import { useActionState, useEffect, useState } from 'react';
import { createSite } from '@/app/w/[ws]/website/actions';

export function CreateSiteForm({ ws, defaultName, rootDomain }: { ws: string; defaultName: string; rootDomain: string }) {
  const [state, action, pending] = useActionState(createSite, {});
  const [name, setName] = useState(defaultName);
  const [subdomain, setSubdomain] = useState(slugify(defaultName));
  const [touched, setTouched] = useState(false);
  const [preset, setPreset] = useState(THEME_PRESETS[0]!.id);
  const router = useRouter();
  useEffect(() => {
    if (state.ok) router.refresh();
  }, [state, router]);

  return (
    <form action={action} className="grid gap-5">
      <input type="hidden" name="ws" value={ws} />
      <input type="hidden" name="preset" value={preset} />
      {state.error && <FormMessage>{state.error}</FormMessage>}
      <Field label="Store name" htmlFor="site-name">
        <Input id="site-name" name="name" value={name} required onChange={(e) => { setName(e.target.value); if (!touched) setSubdomain(slugify(e.target.value)); }} />
      </Field>
      <Field label="Store address" htmlFor="subdomain" hint="You can connect your own domain later.">
        <div className="flex items-center rounded-control border border-input bg-surface-raised focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20">
          <input id="subdomain" name="subdomain" value={subdomain} required className="h-9 min-w-0 flex-1 bg-transparent px-3 text-sm outline-none"
            onChange={(e) => { setTouched(true); setSubdomain(slugify(e.target.value) || e.target.value.toLowerCase()); }} />
          <span className="pr-3 text-sm text-muted-foreground select-none">.{rootDomain}</span>
        </div>
      </Field>
      <fieldset>
        <legend className="mb-2 text-[13px] font-medium">Look and feel</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {THEME_PRESETS.map((p) => (
            <label key={p.id} className={cn('cursor-pointer rounded-card border p-3 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring', preset === p.id ? 'border-accent ring-1 ring-accent' : 'border-border hover:border-input')}>
              <input type="radio" name="preset-choice" value={p.id} checked={preset === p.id} onChange={() => setPreset(p.id)} className="sr-only" />
              <span className="mb-2 flex h-12 overflow-hidden rounded-md border border-border" aria-hidden>
                <span className="flex-1" style={{ background: p.theme.colors.background }} />
                <span className="flex-1" style={{ background: p.theme.colors.surface }} />
                <span className="flex-1" style={{ background: p.theme.colors.primary }} />
              </span>
              <span className="block text-[13px] font-medium">{p.name}</span>
              <span className="block text-xs text-muted-foreground">{p.theme.fonts.heading}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Button type="submit" size="lg" loading={pending} className="justify-self-start">Create my website</Button>
    </form>
  );
}
