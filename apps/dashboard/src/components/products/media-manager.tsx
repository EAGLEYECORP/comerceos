'use client';

import { Button, cn, Input } from '@commerceos/ui';
import { ChevronLeft, ChevronRight, ImagePlus, Sparkles, Trash2 } from 'lucide-react';
import { useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { generateAltText, uploadProductImages } from '@/app/w/[ws]/products/actions';
import { mediaUrl } from '@/lib/media';

export type MediaItem = { asset_id: string; path: string; alt_text: string | null; width: number | null; height: number | null };

export function MediaManager({
  ws,
  value,
  onChange,
  productTitle,
  canAi,
  onAiUsed,
}: {
  ws: string;
  value: MediaItem[];
  onChange: (next: MediaItem[]) => void;
  productTitle: string;
  canAi: boolean;
  onAiUsed: (credits: number, cached: boolean) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, startUpload] = useTransition();
  const [altLoading, setAltLoading] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const upload = (files: FileList | File[]) => {
    const list = Array.from(files).filter((f) => f.type.startsWith('image/') || f.type === '');
    if (!list.length) return;
    const form = new FormData();
    list.slice(0, 20).forEach((f) => form.append('files', f));
    startUpload(async () => {
      const res = await uploadProductImages(ws, form);
      if (res.assets.length) onChange([...value, ...res.assets]);
      res.errors.forEach((e) => toast.error(e));
    });
  };

  const move = (i: number, dir: -1 | 1) => {
    const next = [...value];
    const j = i + dir;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j]!, next[i]!];
    onChange(next);
  };

  const setAlt = (assetId: string, alt: string) => onChange(value.map((m) => (m.asset_id === assetId ? { ...m, alt_text: alt } : m)));

  return (
    <div className="grid gap-3">
      {value.length > 0 && (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          {value.map((m, i) => (
            <li key={m.asset_id} className="group overflow-hidden rounded-card border border-border">
              <div className="relative aspect-square bg-muted">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={mediaUrl(m.path) ?? ''} alt={m.alt_text ?? ''} className="size-full object-cover" loading="lazy" />
                {i === 0 && <span className="absolute top-2 left-2 rounded bg-black/60 px-1.5 py-0.5 text-[11px] font-medium text-white">Main</span>}
                <div className="absolute inset-x-2 bottom-2 flex justify-between opacity-100 transition-opacity sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
                  <span className="flex gap-1">
                    <IconBtn label="Move left" disabled={i === 0} onClick={() => move(i, -1)}><ChevronLeft /></IconBtn>
                    <IconBtn label="Move right" disabled={i === value.length - 1} onClick={() => move(i, 1)}><ChevronRight /></IconBtn>
                  </span>
                  <IconBtn label="Remove image" onClick={() => onChange(value.filter((x) => x.asset_id !== m.asset_id))}><Trash2 /></IconBtn>
                </div>
              </div>
              <div className="flex items-center gap-1 p-1.5">
                <Input
                  aria-label={`Alt text for image ${i + 1}`}
                  value={m.alt_text ?? ''}
                  placeholder="Alt text"
                  className="h-7 border-transparent bg-transparent px-1.5 text-xs hover:border-input"
                  onChange={(e) => setAlt(m.asset_id, e.target.value)}
                />
                {canAi && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-7 shrink-0 text-accent"
                    title="Write alt text with AI (1 credit)"
                    aria-label="Write alt text with AI"
                    loading={altLoading === m.asset_id}
                    onClick={async () => {
                      setAltLoading(m.asset_id);
                      const res = await generateAltText(ws, m.asset_id, productTitle);
                      setAltLoading(null);
                      if (!res.ok) return toast.error(res.error);
                      setAlt(m.asset_id, res.output.alt_text);
                      onAiUsed(res.credits, res.cached);
                    }}
                  >
                    {altLoading !== m.asset_id && <Sparkles />}
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => { e.preventDefault(); setDragOver(false); upload(e.dataTransfer.files); }}
        disabled={uploading}
        className={cn(
          'flex flex-col items-center justify-center gap-1 rounded-card border border-dashed px-4 py-6 text-center transition-colors hover:bg-muted/60 disabled:opacity-60',
          dragOver ? 'border-accent bg-accent-subtle' : 'border-input',
        )}
      >
        <ImagePlus className="size-5 text-muted-foreground" aria-hidden />
        <span className="text-[13px] font-medium">{uploading ? 'Uploading…' : value.length ? 'Add more images' : 'Add images'}</span>
        <span className="text-xs text-muted-foreground">Drop files or click. JPEG, PNG, WebP or AVIF up to 20 MB. Resized and optimised automatically.</span>
      </button>
      <input ref={inputRef} type="file" accept="image/*" multiple hidden onChange={(e) => { if (e.target.files) upload(e.target.files); e.target.value = ''; }} />
    </div>
  );
}

function IconBtn({ label, children, ...props }: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button type="button" aria-label={label} title={label} className="flex size-7 items-center justify-center rounded bg-black/60 text-white hover:bg-black/80 disabled:opacity-30 [&_svg]:size-4" {...props}>
      {children}
    </button>
  );
}
