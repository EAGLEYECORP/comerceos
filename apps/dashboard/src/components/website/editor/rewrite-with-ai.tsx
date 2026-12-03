'use client';

import type { Section } from '@commerceos/blocks';
import { sectionCopySchema } from '@commerceos/generator/copy-schema';
import { Button, Textarea } from '@commerceos/ui';
import { Sparkles } from 'lucide-react';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { rewriteSection, type RewriteResult } from '@/app/w/[ws]/website/actions';

const IDEAS = ['Shorter and punchier', 'Warmer, more personal', 'More professional', 'Focus on quality'];

/** Rewrites a section's text with the merchant's instruction; shows a before/after review before applying. */
export function RewriteWithAi({ ws, section, pageTitle, onApply }: { ws: string; section: Section; pageTitle: string; onApply: (props: Record<string, unknown>) => void }) {
  const [open, setOpen] = useState(false);
  const [instruction, setInstruction] = useState('');
  const [result, setResult] = useState<Extract<RewriteResult, { ok: true }> | null>(null);
  const [pending, start] = useTransition();
  if (!sectionCopySchema(section)) return null;

  const run = () =>
    start(async () => {
      const res = await rewriteSection(ws, section, instruction, pageTitle);
      if (!res.ok) return void toast.error(res.error);
      if (!res.changes.length) return void toast.info('The AI kept the same text. Try a more specific instruction.');
      setResult(res);
    });

  if (!open) {
    return (
      <Button variant="secondary" size="sm" className="justify-self-start" onClick={() => setOpen(true)}>
        <Sparkles /> Rewrite with AI
      </Button>
    );
  }

  return (
    <div className="grid gap-2 rounded-card border border-accent/40 bg-accent/5 p-3" data-testid="rewrite">
      {!result ? (
        <>
          <label htmlFor={`rw-${section.id}`} className="text-xs font-medium">How should we rewrite this section?</label>
          <Textarea id={`rw-${section.id}`} rows={2} maxLength={500} value={instruction} placeholder="e.g. mention our free gift wrapping" onChange={(e) => setInstruction(e.target.value)} />
          <div className="flex flex-wrap gap-1">
            {IDEAS.map((i) => (
              <button key={i} type="button" onClick={() => setInstruction(i)} className="rounded-full border border-border bg-background px-2 py-0.5 text-[11px] text-muted-foreground hover:text-foreground">{i}</button>
            ))}
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
            <Button size="sm" loading={pending} onClick={run}>{!pending && <Sparkles />} Rewrite</Button>
          </div>
          <p className="text-[11px] text-muted-foreground">Uses 1 AI credit. You’ll review the changes before they’re applied.</p>
        </>
      ) : (
        <>
          <p className="text-xs font-medium">Review the changes</p>
          <ul className="grid max-h-72 gap-2 overflow-y-auto text-xs">
            {result.changes.map((c) => (
              <li key={c.field} className="grid gap-0.5">
                <span className="font-medium capitalize text-muted-foreground">{c.field}</span>
                {c.before && <del className="text-muted-foreground decoration-danger/60">{c.before}</del>}
                <ins className="no-underline text-foreground">{c.after}</ins>
              </li>
            ))}
          </ul>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="ghost" onClick={() => setResult(null)}>Discard</Button>
            <Button size="sm" variant="secondary" loading={pending} onClick={run}>Try again</Button>
            <Button size="sm" onClick={() => { onApply(result.props); setResult(null); setOpen(false); toast.success('Applied. Undo is available.'); }}>Apply</Button>
          </div>
        </>
      )}
    </div>
  );
}
