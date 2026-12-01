'use client';

import type { ProductContent } from '@commerceos/ai';
import { Badge, Button, Checkbox, Dialog, DialogClose, DialogDescription, DialogTitle, SheetContent } from '@commerceos/ui';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import { useState } from 'react';

export type ReviewField = 'title' | 'description_html' | 'bullets' | 'meta_title' | 'meta_description';

const FIELDS: { key: ReviewField; label: string }[] = [
  { key: 'title', label: 'Title' },
  { key: 'description_html', label: 'Description' },
  { key: 'bullets', label: 'Bullet points' },
  { key: 'meta_title', label: 'Meta title' },
  { key: 'meta_description', label: 'Meta description' },
];

/** Side-by-side review of "Generate all" output; nothing changes until the merchant applies it. */
export function AiReviewSheet({
  open,
  suggestion,
  current,
  regenerating,
  onApply,
  onRegenerate,
  onDismiss,
}: {
  open: boolean;
  suggestion: ProductContent | null;
  current: Record<ReviewField, string | string[]>;
  regenerating: boolean;
  onApply: (fields: ReviewField[]) => void;
  onRegenerate: () => void;
  onDismiss: () => void;
}) {
  const [selected, setSelected] = useState<Set<ReviewField>>(() => new Set(FIELDS.map((f) => f.key)));
  const [lastSuggestion, setLastSuggestion] = useState(suggestion);
  if (suggestion !== lastSuggestion) {
    setLastSuggestion(suggestion);
    setSelected(new Set(FIELDS.map((f) => f.key)));
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onDismiss()}>
      <SheetContent>
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <DialogTitle className="flex items-center gap-2 text-[15px] font-semibold"><Sparkles className="size-4 text-accent" /> Review AI content</DialogTitle>
            <DialogDescription className="mt-0.5 text-[13px] text-muted-foreground">Pick what to use. You can edit everything afterwards; nothing is saved until you save the product.</DialogDescription>
          </div>
          <DialogClose className="rounded p-1 text-muted-foreground hover:bg-muted" aria-label="Close"><X className="size-4" /></DialogClose>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4">
          {!suggestion ? (
            <p className="text-[13px] text-muted-foreground">Generating…</p>
          ) : (
            <ul className="grid gap-4">
              {FIELDS.map(({ key, label }) => {
                const next = suggestion[key];
                const prev = current[key];
                const empty = Array.isArray(prev) ? prev.length === 0 : !prev;
                return (
                  <li key={key} className="rounded-card border border-border">
                    <label className="flex cursor-pointer items-center gap-2 border-b border-border px-3 py-2">
                      <Checkbox
                        checked={selected.has(key)}
                        onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(key); else n.delete(key); return n; })}
                      />
                      <span className="flex-1 text-[13px] font-medium">{label}</span>
                      {empty && <Badge tone="accent">New</Badge>}
                    </label>
                    <div className="grid gap-2 px-3 py-2.5 text-[13px]">
                      <Preview value={next} field={key} />
                      {!empty && (
                        <details className="text-muted-foreground">
                          <summary className="cursor-pointer text-xs">Current</summary>
                          <div className="mt-1 opacity-80"><Preview value={prev} field={key} trustedHtml={false} /></div>
                        </details>
                      )}
                    </div>
                  </li>
                );
              })}
              <li className="rounded-card border border-dashed border-border px-3 py-2.5 text-[13px] text-muted-foreground">
                The ad copy and 3 social posts are saved to the product’s <strong className="text-foreground">Marketing copy</strong> section.
              </li>
            </ul>
          )}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-border px-5 py-3">
          <Button type="button" variant="ghost" onClick={onRegenerate} loading={regenerating} disabled={!suggestion}>
            {!regenerating && <RefreshCw />} Regenerate
          </Button>
          <div className="flex gap-2">
            <Button type="button" variant="secondary" onClick={onDismiss}>Discard</Button>
            <Button type="button" disabled={!suggestion || selected.size === 0} onClick={() => onApply([...selected])}>
              Use {selected.size === FIELDS.length ? 'all' : `${selected.size} selected`}
            </Button>
          </div>
        </div>
      </SheetContent>
    </Dialog>
  );
}

function Preview({ value, field, trustedHtml = true }: { value: string | string[] | undefined; field: ReviewField; trustedHtml?: boolean }) {
  if (!value || (Array.isArray(value) && value.length === 0)) return <p className="text-muted-foreground italic">Empty</p>;
  if (Array.isArray(value)) return <ul className="ml-4 list-disc space-y-0.5">{value.map((b, i) => <li key={i}>{b}</li>)}</ul>;
  if (field === 'description_html') {
    // Existing content may come from imports: show it as text, never as markup.
    if (!trustedHtml) return <p>{value.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()}</p>;
    // AI output is sanitised server-side (sanitizeDescription) before it reaches the client.
    return <div className="[&_li]:ml-4 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:list-disc" dangerouslySetInnerHTML={{ __html: value }} />;
  }
  return <p>{value} <span className="text-xs text-muted-foreground">({value.length})</span></p>;
}
