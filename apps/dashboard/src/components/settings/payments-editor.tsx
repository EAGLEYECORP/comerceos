'use client';

import type { ManualMethod } from '@commerceos/db/types';
import { Button, Checkbox, Field, Input, Textarea } from '@commerceos/ui';
import { Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { connectStripe, savePaymentMethods } from '@/app/w/[ws]/settings/commerce-actions';

const TEMPLATES: ManualMethod[] = [
  { id: 'bank-transfer', label: 'Bank transfer', instructions: 'Send the total to:\nIBAN: \nBIC: \nAccount holder: \nUse your order number as the reference. We ship once the payment arrives.', enabled: true },
  { id: 'cash-on-delivery', label: 'Cash on delivery', instructions: 'Pay the courier in cash when your order arrives.', enabled: true },
  { id: 'pickup', label: 'Pay at pickup', instructions: 'Pay when you collect your order. We’ll let you know when it’s ready.', enabled: true },
];

export function ManualMethodsEditor({ ws, initial, canEdit }: { ws: string; initial: ManualMethod[]; canEdit: boolean }) {
  const [methods, setMethods] = useState(initial);
  const [pending, start] = useTransition();
  const router = useRouter();
  const dirty = JSON.stringify(methods) !== JSON.stringify(initial);
  const unused = TEMPLATES.filter((t) => !methods.some((m) => m.id === t.id));
  const patch = (i: number, p: Partial<ManualMethod>) => setMethods((ms) => ms.map((m, k) => (k === i ? { ...m, ...p } : m)));

  return (
    <div className="grid gap-4">
      {methods.length === 0 && <p className="text-[13px] text-muted-foreground">No manual methods yet. Add one below.</p>}
      {methods.map((m, i) => (
        <fieldset key={m.id} className="grid gap-3 rounded-card border border-border p-4" disabled={!canEdit}>
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-[13px] font-medium">
              <Checkbox checked={m.enabled} onChange={(e) => patch(i, { enabled: e.target.checked })} aria-label={`Offer ${m.label} at checkout`} />
              Offer at checkout
            </label>
            <Button type="button" size="sm" variant="ghost" onClick={() => setMethods((ms) => ms.filter((_, k) => k !== i))} aria-label={`Remove ${m.label}`}><Trash2 /></Button>
          </div>
          <Field label="Name shown to customers" htmlFor={`pm-label-${m.id}`}>
            <Input id={`pm-label-${m.id}`} value={m.label} maxLength={60} onChange={(e) => patch(i, { label: e.target.value })} />
          </Field>
          <Field label="Instructions" htmlFor={`pm-ins-${m.id}`} hint="Shown on the order confirmation page.">
            <Textarea id={`pm-ins-${m.id}`} value={m.instructions} rows={4} maxLength={1000} onChange={(e) => patch(i, { instructions: e.target.value })} />
          </Field>
        </fieldset>
      ))}
      {canEdit && (
        <div className="flex flex-wrap items-center gap-2">
          {unused.map((t) => (
            <Button key={t.id} type="button" size="sm" variant="secondary" onClick={() => setMethods((ms) => [...ms, t])}><Plus /> {t.label}</Button>
          ))}
          {methods.length < 10 && (
            <Button type="button" size="sm" variant="ghost" onClick={() => setMethods((ms) => [...ms, { id: `custom-${Date.now().toString(36)}`, label: '', instructions: '', enabled: true }])}><Plus /> Custom</Button>
          )}
          <Button
            type="button"
            className="ml-auto"
            disabled={!dirty}
            loading={pending}
            onClick={() => start(async () => {
              const res = await savePaymentMethods(ws, methods);
              if (!res.ok) return void toast.error(res.error);
              toast.success('Payment methods saved');
              router.refresh();
            })}
          >
            Save
          </Button>
        </div>
      )}
    </div>
  );
}

export function ConnectStripeButton({ ws, resume }: { ws: string; resume: boolean }) {
  const [pending, start] = useTransition();
  return (
    <Button
      className="w-fit"
      loading={pending}
      onClick={() => start(async () => {
        const res = await connectStripe(ws);
        if (!res.ok) return void toast.error(res.error);
        window.location.assign(res.url);
      })}
    >
      {resume ? 'Continue Stripe setup' : 'Connect Stripe'}
    </Button>
  );
}
