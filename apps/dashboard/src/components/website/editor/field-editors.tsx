'use client';

import type { FieldDef, ImageValue, LinkValue } from '@commerceos/blocks';
import { Button, Checkbox, cn, Input, Label, Select, Textarea } from '@commerceos/ui';
import { ChevronDown, ChevronUp, ImagePlus, Plus, Trash2, X } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { uploadSiteImage } from '@/app/w/[ws]/website/actions';

export type EditorCatalog = {
  ws: string;
  products: { handle: string; title: string }[];
  collections: { handle: string; title: string }[];
  pages: { title: string; path: string }[];
  assets: { path: string }[];
  mediaUrl: (path: string) => string;
  onAssetAdded: (path: string) => void;
};

export function FieldEditor({ field, value, onChange, catalog, idPrefix }: { field: FieldDef; value: unknown; onChange: (v: unknown) => void; catalog: EditorCatalog; idPrefix: string }) {
  const id = `${idPrefix}-${field.key}`;
  const label = (
    <Label htmlFor={id} className="text-xs">
      {field.label}
    </Label>
  );
  const hint = field.hint ? <p className="text-xs text-muted-foreground">{field.hint}</p> : null;
  const wrap = (control: React.ReactNode) => <div className="grid gap-1.5">{label}{control}{hint}</div>;

  switch (field.type) {
    case 'text':
      return wrap(<Input id={id} value={String(value ?? '')} maxLength={field.max ?? 300} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />);
    case 'textarea':
      return wrap(<Textarea id={id} rows={field.rows ?? 3} value={String(value ?? '')} maxLength={field.max ?? 5000} onChange={(e) => onChange(e.target.value)} />);
    case 'select':
      return wrap(
        <Select id={id} value={String(value ?? field.default)} onChange={(e) => onChange(e.target.value)}>
          {field.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </Select>,
      );
    case 'number':
      return wrap(
        <Input id={id} type="number" min={field.min} max={field.max} value={Number(value ?? field.default)}
          onChange={(e) => { const n = Number.parseInt(e.target.value, 10); if (!Number.isNaN(n)) onChange(Math.min(field.max, Math.max(field.min, n))); }} />,
      );
    case 'boolean':
      return (
        <label className="flex items-center gap-2 text-[13px]">
          <Checkbox id={id} checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} /> {field.label}
        </label>
      );
    case 'product':
      return wrap(
        <Select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">Newest product</option>
          {catalog.products.map((p) => <option key={p.handle} value={p.handle}>{p.title}</option>)}
        </Select>,
      );
    case 'collection':
      return wrap(
        <Select id={id} value={String(value ?? '')} onChange={(e) => onChange(e.target.value)}>
          <option value="">Newest products</option>
          {catalog.collections.map((c) => <option key={c.handle} value={c.handle}>{c.title}</option>)}
        </Select>,
      );
    case 'link':
      return <LinkEditor id={id} label={field.label} value={(value as LinkValue) ?? { label: '', href: '' }} onChange={onChange} catalog={catalog} />;
    case 'image':
      return <ImagePicker id={id} label={field.label} value={(value as ImageValue) ?? { path: '', alt: '' }} onChange={onChange} catalog={catalog} />;
    case 'list':
      return <ListEditor field={field} value={Array.isArray(value) ? (value as Record<string, unknown>[]) : []} onChange={onChange} catalog={catalog} idPrefix={id} />;
  }
}

function LinkEditor({ id, label, value, onChange, catalog }: { id: string; label: string; value: LinkValue; onChange: (v: LinkValue) => void; catalog: EditorCatalog }) {
  const listId = `${id}-targets`;
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-xs font-medium">{label}</legend>
      <div className="grid grid-cols-[1fr_1.3fr] gap-1.5">
        <Input id={id} aria-label={`${label} text`} placeholder="Text" value={value.label} maxLength={80} onChange={(e) => onChange({ ...value, label: e.target.value })} />
        <Input aria-label={`${label} link`} placeholder="/collections/all" list={listId} value={value.href} maxLength={500} onChange={(e) => onChange({ ...value, href: e.target.value })} className="font-mono text-xs" />
      </div>
      <datalist id={listId}>
        {catalog.pages.map((p) => <option key={p.path} value={p.path}>{p.title}</option>)}
        <option value="/collections/all">All products</option>
        {catalog.collections.map((c) => <option key={c.handle} value={`/collections/${c.handle}`}>{c.title}</option>)}
        {catalog.products.slice(0, 30).map((p) => <option key={p.handle} value={`/products/${p.handle}`}>{p.title}</option>)}
      </datalist>
    </fieldset>
  );
}

function ImagePicker({ id, label, value, onChange, catalog }: { id: string; label: string; value: ImageValue; onChange: (v: ImageValue) => void; catalog: EditorCatalog }) {
  const [open, setOpen] = useState(false);
  const [uploading, start] = useTransition();
  const fileRef = useRef<HTMLInputElement>(null);
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-xs font-medium">{label}</legend>
      <div className="flex items-center gap-2">
        <button type="button" id={id} onClick={() => setOpen((o) => !o)} aria-expanded={open}
          className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-control border border-input bg-muted hover:border-accent" aria-label={value.path ? 'Change image' : 'Choose image'}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {value.path ? <img src={catalog.mediaUrl(value.path)} alt="" className="size-full object-cover" /> : <ImagePlus className="size-5 text-muted-foreground" />}
        </button>
        <div className="grid flex-1 gap-1.5">
          <Input aria-label={`${label} alt text`} placeholder="Describe the image (alt text)" value={value.alt} maxLength={300} onChange={(e) => onChange({ ...value, alt: e.target.value })} className="h-8 text-xs" />
          {value.path && <Button type="button" size="sm" variant="ghost" className="h-7 justify-self-start px-1.5 text-xs" onClick={() => onChange({ path: '', alt: '' })}><X /> Remove</Button>}
        </div>
      </div>
      {open && (
        <div className="grid gap-2 rounded-control border border-border p-2">
          <div className="grid max-h-48 grid-cols-4 gap-1.5 overflow-y-auto">
            {catalog.assets.map((a) => (
              <button key={a.path} type="button" onClick={() => { onChange({ ...value, path: a.path }); setOpen(false); }}
                className={cn('aspect-square overflow-hidden rounded border', a.path === value.path ? 'border-accent ring-2 ring-accent' : 'border-border hover:border-input')}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={catalog.mediaUrl(a.path)} alt="" className="size-full object-cover" loading="lazy" />
              </button>
            ))}
            {catalog.assets.length === 0 && <p className="col-span-4 p-2 text-xs text-muted-foreground">No images yet. Upload one, or add product photos.</p>}
          </div>
          <Button type="button" size="sm" variant="secondary" loading={uploading} onClick={() => fileRef.current?.click()}><ImagePlus /> Upload image</Button>
          <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (!file) return;
            const form = new FormData();
            form.append('file', file);
            start(async () => {
              const res = await uploadSiteImage(catalog.ws, form);
              if (!res.ok) return void toast.error(res.error);
              catalog.onAssetAdded(res.image.path);
              onChange({ ...value, path: res.image.path });
              setOpen(false);
            });
          }} />
        </div>
      )}
    </fieldset>
  );
}

function ListEditor({ field, value, onChange, catalog, idPrefix }: { field: Extract<FieldDef, { type: 'list' }>; value: Record<string, unknown>[]; onChange: (v: unknown) => void; catalog: EditorCatalog; idPrefix: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const firstText = field.fields.find((f) => f.type === 'text' || f.type === 'textarea')?.key;
  const blank = () => Object.fromEntries(field.fields.map((f) => [f.key, 'default' in f && f.default !== undefined ? structuredClone(f.default) : f.type === 'image' ? { path: '', alt: '' } : f.type === 'link' ? { label: '', href: '' } : '']));
  const move = (i: number, d: -1 | 1) => {
    const next = [...value];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
    setOpen(j);
  };
  return (
    <fieldset className="grid gap-1.5">
      <legend className="mb-1.5 text-xs font-medium">{field.label}</legend>
      <ul className="grid gap-1.5">
        {value.map((item, i) => (
          <li key={i} className="rounded-control border border-border">
            <div className="flex items-center gap-1 px-2 py-1.5">
              <button type="button" className="min-w-0 flex-1 truncate text-left text-[13px]" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i}>
                {String((firstText && item[firstText]) || `${field.itemLabel[0]!.toUpperCase()}${field.itemLabel.slice(1)} ${i + 1}`)}
              </button>
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Move up" disabled={i === 0} onClick={() => move(i, -1)}><ChevronUp /></Button>
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label="Move down" disabled={i === value.length - 1} onClick={() => move(i, 1)}><ChevronDown /></Button>
              <Button type="button" size="icon" variant="ghost" className="size-6" aria-label={`Remove ${field.itemLabel}`} disabled={value.length <= (field.min ?? 0)} onClick={() => { onChange(value.filter((_, j) => j !== i)); setOpen(null); }}><Trash2 /></Button>
            </div>
            {open === i && (
              <div className="grid gap-3 border-t border-border p-2.5">
                {field.fields.map((f) => (
                  <FieldEditor key={f.key} field={f} value={item[f.key]} catalog={catalog} idPrefix={`${idPrefix}-${i}`} onChange={(v) => onChange(value.map((it, j) => (j === i ? { ...it, [f.key]: v } : it)))} />
                ))}
              </div>
            )}
          </li>
        ))}
      </ul>
      {value.length < field.max && (
        <Button type="button" size="sm" variant="secondary" className="justify-self-start" onClick={() => { onChange([...value, blank()]); setOpen(value.length); }}>
          <Plus /> Add {field.itemLabel}
        </Button>
      )}
    </fieldset>
  );
}
