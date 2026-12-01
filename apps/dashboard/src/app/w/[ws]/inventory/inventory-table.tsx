'use client';

import type { InventoryRow } from '@commerceos/db/types';
import { Badge, Button, cn, Input } from '@commerceos/ui';
import { History, ImageIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { mediaUrl } from '@/lib/media';
import { setStock, setThreshold, stockHistory } from './actions';

const REASONS: Record<string, string> = {
  sale: 'Sale', refund: 'Refund', cancel: 'Order cancelled', restock: 'Restock', adjustment: 'Manual adjustment', import: 'Import', transfer: 'Transfer', initial: 'Initial stock',
};

export function InventoryTable({ ws, rows, canEdit }: { ws: string; rows: InventoryRow[]; canEdit: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const [history, setHistory] = useState<Record<string, Awaited<ReturnType<typeof stockHistory>>>>({});
  const dateFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

  return (
    <div className="overflow-x-auto rounded-card border border-border bg-surface-raised">
      <table className="w-full min-w-[680px] text-[13px]">
        <thead className="border-b border-border text-left text-xs text-muted-foreground">
          <tr>
            <th className="px-3 py-2.5 font-medium">Product</th>
            <th className="px-3 py-2.5 font-medium">SKU</th>
            <th className="px-3 py-2.5 font-medium">Alert at</th>
            <th className="px-3 py-2.5 font-medium">In stock</th>
            <th className="w-10 px-3 py-2.5"><span className="sr-only">History</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {rows.map((r) => (
            <Fragment key={r.variant_id}>
              <tr className="hover:bg-muted/40">
                <td className="px-3 py-2">
                  <Link href={`/w/${ws}/products/${r.product_id}`} className="flex items-center gap-3 hover:underline">
                    <span className="flex size-9 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-border bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {r.image_path ? <img src={mediaUrl(r.image_path) ?? ''} alt="" className="size-full object-cover" loading="lazy" /> : <ImageIcon className="size-4 text-muted-foreground" aria-hidden />}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-medium">{r.product_title}</span>
                      {r.variant_title !== 'Default' && <span className="block truncate text-xs text-muted-foreground">{r.variant_title}</span>}
                    </span>
                  </Link>
                </td>
                <td className="px-3 py-2 font-mono text-xs text-muted-foreground">{r.sku ?? '—'}</td>
                <td className="w-28 px-3 py-2">
                  <NumberCell label={`Low-stock alert level for ${r.product_title} ${r.variant_title}`} value={r.low_stock_threshold} disabled={!canEdit}
                    onCommit={(n) => setThreshold(ws, r.variant_id, n)} />
                </td>
                <td className="w-40 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <NumberCell label={`Stock for ${r.product_title} ${r.variant_title}`} value={r.on_hand} disabled={!canEdit}
                      onCommit={(n) => setStock(ws, r.variant_id, n)} />
                    {r.on_hand <= 0 ? <Badge tone="danger">Out</Badge> : r.on_hand <= r.low_stock_threshold ? <Badge tone="warning">Low</Badge> : null}
                  </div>
                </td>
                <td className="px-3 py-2">
                  <Button size="icon" variant="ghost" aria-label="Stock history" aria-expanded={open === r.variant_id}
                    onClick={async () => {
                      if (open === r.variant_id) return setOpen(null);
                      setOpen(r.variant_id);
                      const h = await stockHistory(ws, r.variant_id);
                      setHistory((x) => ({ ...x, [r.variant_id]: h }));
                    }}>
                    <History />
                  </Button>
                </td>
              </tr>
              {open === r.variant_id && (
                <tr className="bg-muted/30">
                  <td colSpan={5} className="px-6 py-3">
                    {!history[r.variant_id] ? (
                      <p className="text-muted-foreground">Loading…</p>
                    ) : history[r.variant_id]!.length === 0 ? (
                      <p className="text-muted-foreground">No stock changes yet.</p>
                    ) : (
                      <ul className="grid gap-1">
                        {history[r.variant_id]!.map((h, i) => (
                          <li key={i} className="flex gap-3">
                            <span className={cn('w-12 text-right font-mono tabular-nums', h.delta > 0 ? 'text-success' : 'text-danger')}>{h.delta > 0 ? `+${h.delta}` : h.delta}</span>
                            <span className="flex-1">{REASONS[h.reason] ?? h.reason} · {h.actor_name}</span>
                            <span className="text-muted-foreground">{dateFmt.format(new Date(h.created_at))}</span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              )}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Edits a count; saves on Enter or blur when the value changed. */
function NumberCell({ value, onCommit, label, disabled }: { value: number; onCommit: (n: number) => Promise<{ ok: boolean; error?: string }>; label: string; disabled: boolean }) {
  const [text, setText] = useState(String(value));
  const [base, setBase] = useState(value);
  const [pending, start] = useTransition();
  const router = useRouter();
  const [committed, setCommitted] = useState<number | null>(null);
  if (value !== base) {
    setBase(value);
    setText(String(value));
  }
  const commit = () => {
    const n = Number(text);
    if (text.trim() === '' || !Number.isInteger(n) || n < 0) return setText(String(value));
    if (n === value || n === committed) return; // Enter then blur must not save twice
    setCommitted(n);
    start(async () => {
      const res = await onCommit(n);
      if (!res.ok) {
        toast.error(res.error ?? 'Couldn’t save');
        setCommitted(null);
        setText(String(value));
      } else {
        router.refresh(); // badges, sorting and history reflect the new level
      }
    });
  };
  return (
    <Input aria-label={label} type="number" min={0} inputMode="numeric" value={text} disabled={disabled || pending} className="h-8 w-20 tabular-nums"
      onChange={(e) => setText(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit())} />
  );
}
