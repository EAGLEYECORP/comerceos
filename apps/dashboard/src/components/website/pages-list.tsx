'use client';

import { Badge, Button, Input } from '@commerceos/ui';
import { FileText, Home, Pencil, Plus, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { createPage, deletePage } from '@/app/w/[ws]/website/actions';

type PageItem = { id: string; title: string; path: string; changed: boolean; published: boolean };

export function PagesList({ ws, siteId, pages, canEdit }: { ws: string; siteId: string; pages: PageItem[]; canEdit: boolean }) {
  const [adding, setAdding] = useState(false);
  const [title, setTitle] = useState('');
  const [path, setPath] = useState('');
  const [pending, start] = useTransition();
  const router = useRouter();

  return (
    <div className="grid gap-3">
      <ul className="divide-y divide-border rounded-card border border-border bg-surface-raised">
        {pages.map((p) => (
          <li key={p.id} className="flex items-center gap-3 px-4 py-3">
            <span className="flex size-8 items-center justify-center rounded-control bg-muted text-muted-foreground">{p.path === '/' ? <Home className="size-4" /> : <FileText className="size-4" />}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium">{p.title}</span>
              <span className="block font-mono text-xs text-muted-foreground">{p.path}</span>
            </span>
            {!p.published ? <Badge>Not published</Badge> : p.changed ? <Badge tone="warning">Unpublished changes</Badge> : null}
            {canEdit && (
              <>
                <Button asChild size="sm" variant="secondary"><Link href={`/w/${ws}/website/editor/${p.id}`}><Pencil /> Edit</Link></Button>
                {p.path !== '/' && (
                  <Button size="icon" variant="ghost" aria-label={`Delete ${p.title}`} disabled={pending} onClick={() => {
                    if (!window.confirm(`Delete the “${p.title}” page? It disappears from your store when you next publish.`)) return;
                    start(async () => { const r = await deletePage(ws, p.id); if (!r.ok) toast.error(r.error); else router.refresh(); });
                  }}><Trash2 /></Button>
                )}
              </>
            )}
          </li>
        ))}
      </ul>
      {canEdit && (adding ? (
        <form className="flex flex-wrap items-end gap-2 rounded-card border border-border p-3" onSubmit={(e) => {
          e.preventDefault();
          start(async () => {
            const r = await createPage(ws, siteId, { title, path });
            if (!r.ok) return void toast.error(r.error);
            router.push(`/w/${ws}/website/editor/${r.id}`);
          });
        }}>
          <label className="grid flex-1 gap-1 text-[13px] font-medium">Title<Input value={title} onChange={(e) => { setTitle(e.target.value); setPath('/' + e.target.value.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')); }} required /></label>
          <label className="grid flex-1 gap-1 text-[13px] font-medium">URL<Input value={path} onChange={(e) => setPath(e.target.value)} required className="font-mono" /></label>
          <Button type="submit" loading={pending}>Create page</Button>
          <Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button>
        </form>
      ) : (
        <Button variant="secondary" size="sm" className="justify-self-start" onClick={() => setAdding(true)}><Plus /> Add page</Button>
      ))}
    </div>
  );
}
