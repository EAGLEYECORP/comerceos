'use client';

import { cn } from '@commerceos/ui';
import { X } from 'lucide-react';
import { useState } from 'react';

/** Chips input: Enter or comma adds, Backspace on empty removes the last chip. */
export function TagInput({
  value,
  onChange,
  placeholder,
  id,
  max = 50,
  lowercase = false,
  className,
  'aria-label': ariaLabel,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  id?: string;
  max?: number;
  lowercase?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  const [draft, setDraft] = useState('');
  const add = (raw: string) => {
    const items = raw.split(',').map((s) => (lowercase ? s.trim().toLowerCase() : s.trim())).filter(Boolean);
    const next = [...value];
    for (const item of items) if (!next.some((v) => v.toLowerCase() === item.toLowerCase()) && next.length < max) next.push(item);
    onChange(next);
    setDraft('');
  };
  return (
    <div className={cn('flex min-h-9 flex-wrap items-center gap-1.5 rounded-control border border-input bg-surface-raised px-2 py-1.5 focus-within:border-accent focus-within:ring-3 focus-within:ring-accent/20', className)}>
      {value.map((v) => (
        <span key={v} className="inline-flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs">
          {v}
          <button type="button" aria-label={`Remove ${v}`} className="text-muted-foreground hover:text-foreground" onClick={() => onChange(value.filter((x) => x !== v))}>
            <X className="size-3" />
          </button>
        </span>
      ))}
      <input
        id={id}
        aria-label={ariaLabel}
        value={draft}
        placeholder={value.length ? '' : placeholder}
        className="h-6 min-w-24 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
        onChange={(e) => (e.target.value.endsWith(',') ? add(e.target.value) : setDraft(e.target.value))}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault();
            if (draft.trim()) add(draft);
          } else if (e.key === 'Backspace' && !draft && value.length) {
            onChange(value.slice(0, -1));
          }
        }}
        onBlur={() => draft.trim() && add(draft)}
      />
    </div>
  );
}
