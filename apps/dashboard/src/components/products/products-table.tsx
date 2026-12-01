'use client';

import { formatPriceRange } from '@commerceos/commerce';
import type { ProductListRow } from '@commerceos/db/types';
import { Badge, Button, Checkbox, cn } from '@commerceos/ui';
import { ImageIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { deleteProducts, setProductsStatus } from '@/app/w/[ws]/products/actions';
import { mediaUrl } from '@/lib/media';

const STATUS_TONE = { active: 'success', draft: 'neutral', archived: 'warning' } as const;

export function ProductsTable({ ws, rows, currency, canEdit }: { ws: string; rows: ProductListRow[]; currency: string; canEdit: boolean }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  const router = useRouter();
  const allSelected = rows.length > 0 && selected.size === rows.length;
  const ids = [...selected];

  const bulk = (fn: () => Promise<{ ok: true; count: number } | { ok: false; error: string }>, done: (n: number) => string) =>
    start(async () => {
      const res = await fn();
      if (!res.ok) return void toast.error(res.error);
      toast.success(done(res.count));
      setSelected(new Set());
      router.refresh();
    });

  return (
    <div className="overflow-hidden rounded-card border border-border bg-surface-raised">
      {canEdit && selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 border-b border-border bg-accent-subtle/50 px-3 py-2" role="toolbar" aria-label="Bulk actions">
          <span className="mr-2 text-[13px] font-medium">{selected.size} selected</span>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => bulk(() => setProductsStatus(ws, ids, 'active'), (n) => `${n} set to active`)}>Set active</Button>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => bulk(() => setProductsStatus(ws, ids, 'draft'), (n) => `${n} set to draft`)}>Set draft</Button>
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => bulk(() => setProductsStatus(ws, ids, 'archived'), (n) => `${n} archived`)}>Archive</Button>
          <Button
            size="sm"
            variant="ghost"
            className="text-danger hover:bg-danger-subtle"
            disabled={pending}
            onClick={() => window.confirm(`Delete ${selected.size} ${selected.size === 1 ? 'product' : 'products'}? This can’t be undone.`) && bulk(() => deleteProducts(ws, ids), (n) => `${n} deleted`)}
          >
            Delete
          </Button>
        </div>
      )}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-[13px]">
          <thead className="border-b border-border text-left text-xs text-muted-foreground">
            <tr>
              {canEdit && (
                <th className="w-10 px-3 py-2.5">
                  <Checkbox aria-label="Select all products" checked={allSelected} onChange={(e) => setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())} />
                </th>
              )}
              <th className="px-3 py-2.5 font-medium">Product</th>
              <th className="px-3 py-2.5 font-medium">Status</th>
              <th className="px-3 py-2.5 font-medium">Inventory</th>
              <th className="px-3 py-2.5 font-medium">Category</th>
              <th className="px-3 py-2.5 text-right font-medium">Price</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.id} className={cn('hover:bg-muted/50', selected.has(r.id) && 'bg-accent-subtle/40')}>
                {canEdit && (
                  <td className="px-3 py-2">
                    <Checkbox aria-label={`Select ${r.title}`} checked={selected.has(r.id)} onChange={(e) => setSelected((s) => { const n = new Set(s); if (e.target.checked) n.add(r.id); else n.delete(r.id); return n; })} />
                  </td>
                )}
                <td className="px-3 py-2">
                  <Link href={`/w/${ws}/products/${r.id}`} className="flex items-center gap-3 font-medium hover:underline">
                    <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-[6px] border border-border bg-muted">
                      {r.image_path ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={mediaUrl(r.image_path) ?? ''} alt={r.image_alt ?? ''} className="size-full object-cover" loading="lazy" />
                      ) : (
                        <ImageIcon className="size-4 text-muted-foreground" aria-hidden />
                      )}
                    </span>
                    <span className="min-w-0 truncate">{r.title}</span>
                  </Link>
                </td>
                <td className="px-3 py-2"><Badge tone={STATUS_TONE[r.status]} className="capitalize">{r.status}</Badge></td>
                <td className={cn('px-3 py-2', r.low_stock && 'text-warning')}>
                  {r.tracks_inventory ? `${r.on_hand} in stock${r.variant_count > 1 ? ` · ${r.variant_count} variants` : ''}` : <span className="text-muted-foreground">Not tracked</span>}
                </td>
                <td className="px-3 py-2 text-muted-foreground">{r.product_type ?? '—'}</td>
                <td className="px-3 py-2 text-right font-mono tabular-nums">{formatPriceRange(r.min_price, r.max_price, r.currency ?? currency)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
