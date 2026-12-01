'use client';

import { parseMoney, toMajorString } from '@commerceos/commerce';
import { cn } from '@commerceos/ui';
import { useState } from 'react';

/** Amount input that stores integer minor units; accepts "49", "49,90", "1 299.00"… */
export function MoneyInput({
  value,
  onChange,
  currency,
  id,
  placeholder = '0.00',
  className,
  'aria-label': ariaLabel,
}: {
  value: number | null;
  onChange: (minor: number | null) => void;
  currency: string;
  id?: string;
  placeholder?: string;
  className?: string;
  'aria-label'?: string;
}) {
  const [text, setText] = useState(() => toMajorString(value, currency));
  const [lastValue, setLastValue] = useState(value);
  const [invalid, setInvalid] = useState(false);
  // Follow external changes (e.g. "set all prices") without fighting the user's typing.
  if (value !== lastValue) {
    setLastValue(value);
    setText(toMajorString(value, currency));
    setInvalid(false);
  }
  const symbol = new Intl.NumberFormat('en', { style: 'currency', currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find((p) => p.type === 'currency')?.value ?? currency;

  return (
    <div className={cn('flex h-9 items-center rounded-control border bg-surface-raised focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20', invalid ? 'border-danger' : 'border-input', className)}>
      <span className="pl-2.5 text-[13px] text-muted-foreground select-none">{symbol}</span>
      <input
        id={id}
        inputMode="decimal"
        aria-label={ariaLabel}
        aria-invalid={invalid || undefined}
        value={text}
        placeholder={placeholder}
        className="h-full w-full min-w-0 bg-transparent px-2 text-sm tabular-nums outline-none"
        onChange={(e) => {
          setText(e.target.value);
          const parsed = e.target.value.trim() === '' ? null : parseMoney(e.target.value, currency);
          setInvalid(e.target.value.trim() !== '' && parsed === null);
          if (e.target.value.trim() === '' || parsed !== null) {
            setLastValue(parsed);
            onChange(parsed);
          }
        }}
        onBlur={() => !invalid && setText(toMajorString(lastValue, currency))}
      />
    </div>
  );
}
