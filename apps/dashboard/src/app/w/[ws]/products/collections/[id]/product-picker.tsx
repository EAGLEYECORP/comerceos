'use client';

import { Button, Input } from '@commerceos/ui';
import { ImageIcon, Plus, X } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { mediaUrl } from '@/lib/media';
import { searchProducts, setInCollection } from '../actions';

type P = { id: string; title: string; image_path: string | null };

export function ProductPicker({ ws, collectionId, members, canEdit }: { ws: string; collectionId: string; members: P[]; canEdit: boolean }) {
  const [q, setQ] = useState('');
  const [results, setResults] = useState<P[]>([]);
  const [pending, start] = useTransition();
  const router = useRouter();
  const memberIds = new Set(members.map((m) => m.id));

  useEffect(() => {
    if (!canEdit) return;
    const t = setTimeout(() => start(async () => setResults(await searchProducts(ws, q))), 250);
    return () => clearTimeout(t);
  }, [q, ws, canEdit]);

  const toggle = (p: P, add: boolean) =>
    start(async () => {
      const res = await setInCollection(ws, collectionId, p.id, add);
      if (!res.ok) toast.error(res.error);
      else router.refresh();
    });

  return (
    <div className="grid gap-4">
      {canEdit && (
        <div className="grid gap-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products to add" aria-label="Search products to add" />
          <ul className="max-h-56 divide-y divide-border overflow-y-auto rounded-control border border-border">
            {results.filter((r) => !memberIds.has(r.id)).map((r) => (
              <li key={r.id} className="flex items-center gap-2 px-3 py-1.5 text-[13px]">
                <Thumb path={r.image_path} />
                <span className="flex-1 truncate">{r.title}</span>
                <Button size="sm" variant="ghost" disabled={pending} onClick={() => toggle(r, true)}><Plus /> Add</Button>
              </li>
            ))}
            {results.filter((r) => !memberIds.has(r.id)).length === 0 && <li className="px-3 py-3 text-[13px] text-muted-foreground">{pending ? 'Searching…' : 'No other products found.'}</li>}
          </ul>
        </div>
      )}
      <ul className="divide-y divide-border">
        {members.map((m) => (
          <li key={m.id} className="flex items-center gap-2 py-2 text-[13px]">
            <Thumb path={m.image_path} />
            <span className="flex-1 truncate font-medium">{m.title}</span>
            {canEdit && <Button size="sm" variant="ghost" aria-label={`Remove ${m.title}`} disabled={pending} onClick={() => toggle(m, false)}><X /></Button>}
          </li>
        ))}
        {members.length === 0 && <li className="py-3 text-[13px] text-muted-foreground">No products in this collection yet.</li>}
      </ul>
    </div>
  );
}

function Thumb({ path }: { path: string | null }) {
  return (
    <span className="flex size-8 shrink-0 items-center justify-center overflow-hidden rounded border border-border bg-muted">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {path ? <img src={mediaUrl(path) ?? ''} alt="" className="size-full object-cover" /> : <ImageIcon className="size-3.5 text-muted-foreground" aria-hidden />}
    </span>
  );
}
