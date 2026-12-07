'use client';

import { Button, Field, Input } from '@commerceos/ui';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { createDiscount, endDiscount } from '@/app/w/[ws]/settings/commerce-actions';
import { MoneyInput } from '@/components/products/money-input';

const selectCls = 'h-9 rounded-control border border-input bg-surface-raised px-2 text-[13px]';

export function DiscountForm({ ws, currency }: { ws: string; currency: string }) {
  const [type, setType] = useState<'percentage' | 'fixed_amount' | 'free_shipping'>('percentage');
  const [amount, setAmount] = useState<number | null>(null);
  const [minimum, setMinimum] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <form
      className="grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const f = new FormData(form);
        const percent = Number(String(f.get('percent') ?? '').replace(',', '.'));
        const limit = String(f.get('usage_limit') ?? '').trim();
        const ends = String(f.get('ends_at') ?? '');
        start(async () => {
          setError(null);
          const res = await createDiscount(ws, {
            code: String(f.get('code') ?? ''), type,
            value: type === 'percentage' ? Math.round(percent * 100) : type === 'fixed_amount' ? amount ?? 0 : 0,
            min_subtotal: minimum, usage_limit: limit ? Number(limit) : null,
            ends_at: ends ? new Date(`${ends}T23:59:59`).toISOString() : null,
          });
          if (!res.ok) return void setError(res.error);
          toast.success('Discount created');
          form.reset();
          setAmount(null);
          setMinimum(null);
          router.refresh();
        });
      }}
    >
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Code" htmlFor="d-code"><Input id="d-code" name="code" required placeholder="WELCOME10" maxLength={40} className="uppercase" autoComplete="off" /></Field>
        <Field label="Type" htmlFor="d-type">
          <select id="d-type" className={selectCls} value={type} onChange={(e) => setType(e.target.value as typeof type)}>
            <option value="percentage">Percentage off</option>
            <option value="fixed_amount">Amount off</option>
            <option value="free_shipping">Free shipping</option>
          </select>
        </Field>
        {type === 'percentage' && <Field label="Percent" htmlFor="d-percent"><Input id="d-percent" name="percent" inputMode="decimal" required placeholder="10" /></Field>}
        {type === 'fixed_amount' && <Field label="Amount" htmlFor="d-amount"><MoneyInput id="d-amount" value={amount} currency={currency} onChange={setAmount} /></Field>}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Minimum order" htmlFor="d-min" hint="Optional"><MoneyInput id="d-min" value={minimum} currency={currency} placeholder="None" onChange={setMinimum} /></Field>
        <Field label="Total uses" htmlFor="d-limit" hint="Optional"><Input id="d-limit" name="usage_limit" type="number" min={1} placeholder="Unlimited" /></Field>
        <Field label="Ends on" htmlFor="d-ends" hint="Optional"><Input id="d-ends" name="ends_at" type="date" /></Field>
      </div>
      {error && <p className="text-[13px] text-danger" role="alert">{error}</p>}
      <div className="flex justify-end"><Button type="submit" loading={pending}>Create code</Button></div>
    </form>
  );
}

export function EndDiscountButton({ ws, id, code }: { ws: string; id: string; code: string }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <Button size="sm" variant="ghost" loading={pending} onClick={() => window.confirm(`End ${code} now? Customers won’t be able to use it anymore.`) && start(async () => {
      const res = await endDiscount(ws, id);
      if (!res.ok) return void toast.error(res.error);
      toast.success(`${code} ended`);
      router.refresh();
    })}>End</Button>
  );
}
