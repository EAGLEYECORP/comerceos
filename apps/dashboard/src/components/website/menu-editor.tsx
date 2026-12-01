'use client';

import type { MenuItem } from '@commerceos/blocks';
import { Button, Card, CardContent, CardHeader, CardTitle, Input } from '@commerceos/ui';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { saveMenus } from '@/app/w/[ws]/website/actions';

export function MenuEditor({ ws, siteId, header, footer, targets, canEdit }: { ws: string; siteId: string; header: MenuItem[]; footer: MenuItem[]; targets: MenuItem[]; canEdit: boolean }) {
  const [menus, setMenus] = useState({ header, footer });
  const [saving, start] = useTransition();
  const router = useRouter();
  return (
    <div className="grid max-w-3xl gap-6">
      <datalist id="menu-targets">{targets.map((t) => <option key={t.href} value={t.href}>{t.label}</option>)}</datalist>
      {(['header', 'footer'] as const).map((key) => (
        <Card key={key}>
          <CardHeader><CardTitle>{key === 'header' ? 'Header menu' : 'Footer menu'}</CardTitle></CardHeader>
          <CardContent className="grid gap-2">
            {menus[key].map((item, i) => (
              <div key={i} className="flex items-center gap-2">
                <Input aria-label="Label" value={item.label} disabled={!canEdit} onChange={(e) => setMenus((m) => ({ ...m, [key]: m[key].map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) }))} />
                <Input aria-label="Link" value={item.href} list="menu-targets" disabled={!canEdit} className="font-mono text-xs" onChange={(e) => setMenus((m) => ({ ...m, [key]: m[key].map((x, j) => (j === i ? { ...x, href: e.target.value } : x)) }))} />
                {canEdit && (
                  <>
                    <Button size="icon" variant="ghost" aria-label="Move up" disabled={i === 0} onClick={() => setMenus((m) => { const a = [...m[key]]; [a[i - 1], a[i]] = [a[i]!, a[i - 1]!]; return { ...m, [key]: a }; })}><ArrowUp /></Button>
                    <Button size="icon" variant="ghost" aria-label="Move down" disabled={i === menus[key].length - 1} onClick={() => setMenus((m) => { const a = [...m[key]]; [a[i + 1], a[i]] = [a[i]!, a[i + 1]!]; return { ...m, [key]: a }; })}><ArrowDown /></Button>
                    <Button size="icon" variant="ghost" aria-label="Remove link" onClick={() => setMenus((m) => ({ ...m, [key]: m[key].filter((_, j) => j !== i) }))}><Trash2 /></Button>
                  </>
                )}
              </div>
            ))}
            {canEdit && menus[key].length < 12 && (
              <Button size="sm" variant="secondary" className="justify-self-start" onClick={() => setMenus((m) => ({ ...m, [key]: [...m[key], { label: '', href: '/' }] }))}><Plus /> Add link</Button>
            )}
          </CardContent>
        </Card>
      ))}
      {canEdit && (
        <Button className="justify-self-start" loading={saving} onClick={() => start(async () => {
          const r = await saveMenus(ws, siteId, menus);
          if (!r.ok) return void toast.error(r.error);
          toast.success('Menus saved. Publish to make them live.');
          router.refresh();
        })}>Save menus</Button>
      )}
    </div>
  );
}
