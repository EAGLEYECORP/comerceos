'use client';

import { BLOCKS, BLOCKS_BY_TYPE, type BlockCategory, type MenuItem, newSection, type PageContent, type Section, type SectionStyle, type Theme } from '@commerceos/blocks';
import { Button, cn, Dialog, DialogContent, DialogTitle, Input, Label, Select, Textarea } from '@commerceos/ui';
import { ArrowDown, ArrowUp, ChevronLeft, Copy, ExternalLink, History, Monitor, Plus, Redo2, Smartphone, Tablet, Trash2, Undo2, X } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { restoreVersion, savePageDraft, savePageSettings, saveThemeDraft } from '@/app/w/[ws]/website/actions';
import { PublishButton } from '../publish-button';
import { type EditorCatalog, FieldEditor } from './field-editors';
import { RewriteWithAi } from './rewrite-with-ai';
import { SectionList } from './section-list';
import { ThemePanel } from './theme-panel';

type Props = {
  ws: string;
  site: { id: string; name: string; subdomain: string; published: boolean };
  storeUrl: string;
  page: { id: string; title: string; path: string; seo: { title?: string; description?: string; noindex?: boolean } };
  pages: { id: string; title: string; path: string }[];
  initialContent: PageContent;
  initialTheme: Theme;
  menus: { header: MenuItem[]; footer: MenuItem[] };
  versions: { id: number; label: string | null; created_at: string }[];
  catalog: Omit<EditorCatalog, 'onAssetAdded' | 'mediaUrl' | 'ws'>;
  supabaseUrl: string;
  unpublished: number;
  initialPanel: 'sections' | 'theme' | 'page';
};

type SaveState = 'saved' | 'unsaved' | 'saving' | 'error';
const DEVICES = { desktop: '100%', tablet: '768px', mobile: '390px' } as const;
const CATEGORIES: BlockCategory[] = ['Hero', 'Products', 'Content', 'Social proof', 'Engagement'];
const AUTOSAVE_MS = 1000;

export function SiteEditor(props: Props) {
  const router = useRouter();
  const [content, setContent] = useState<PageContent>(props.initialContent);
  const [past, setPast] = useState<PageContent[]>([]);
  const [future, setFuture] = useState<PageContent[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [theme, setTheme] = useState<Theme>(props.initialTheme);
  const [panel, setPanel] = useState(props.initialPanel);
  const [device, setDevice] = useState<keyof typeof DEVICES>('desktop');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [adding, setAdding] = useState(false);
  const [assets, setAssets] = useState(props.catalog.assets);
  const [changedSinceLoad, setChangedSinceLoad] = useState(false);
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const ready = useRef(false);
  const pending = useRef<{ content?: PageContent; theme?: Theme }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mediaUrl = useCallback((path: string) => `${props.supabaseUrl}/storage/v1/object/public/public-media/${path}`, [props.supabaseUrl]);
  const catalog: EditorCatalog = useMemo(
    () => ({ ...props.catalog, ws: props.ws, assets, mediaUrl, onAssetAdded: (path) => setAssets((a) => [{ path }, ...a]) }),
    [props.catalog, props.ws, assets, mediaUrl],
  );
  const selected = content.sections.find((s) => s.id === selectedId) ?? null;
  const selectedDef = selected ? BLOCKS_BY_TYPE[selected.type] : null;

  // ---------------------------------------------------------------- saving
  const flush = useCallback(async (): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const work = pending.current;
    pending.current = {};
    if (!work.content && !work.theme) return true;
    setSaveState('saving');
    const results = await Promise.all([
      work.content ? savePageDraft(props.ws, props.page.id, work.content) : Promise.resolve({ ok: true as const }),
      work.theme ? saveThemeDraft(props.ws, props.site.id, work.theme) : Promise.resolve({ ok: true as const }),
    ]);
    const failed = results.find((r) => !r.ok) as { ok: false; error: string } | undefined;
    if (failed) {
      pending.current = { ...work, ...pending.current }; // keep for retry
      setSaveState('error');
      toast.error(failed.error);
      return false;
    }
    setSaveState(pending.current.content || pending.current.theme ? 'unsaved' : 'saved');
    setChangedSinceLoad(true);
    return true;
  }, [props.ws, props.page.id, props.site.id]);

  const schedule = useCallback((work: { content?: PageContent; theme?: Theme }) => {
    pending.current = { ...pending.current, ...work };
    setSaveState('unsaved');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), AUTOSAVE_MS);
  }, [flush]);

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (pending.current.content || pending.current.theme) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, []);

  // ---------------------------------------------------------------- edits + history
  const commit = useCallback((next: PageContent) => {
    setPast((p) => [...p.slice(-99), content]);
    setFuture([]);
    setContent(next);
    schedule({ content: next });
  }, [content, schedule]);

  const updateSection = useCallback((id: string, patch: Partial<Section>) => {
    commit({ ...content, sections: content.sections.map((s) => (s.id === id ? { ...s, ...patch } : s)) });
  }, [commit, content]);

  const undo = useCallback(() => {
    const prev = past.at(-1);
    if (!prev) return;
    setPast(past.slice(0, -1));
    setFuture((f) => [content, ...f]);
    setContent(prev);
    schedule({ content: prev });
  }, [past, content, schedule]);

  const redo = useCallback(() => {
    const next = future[0];
    if (!next) return;
    setFuture(future.slice(1));
    setPast((p) => [...p, content]);
    setContent(next);
    schedule({ content: next });
  }, [future, content, schedule]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest('input, textarea, select, [contenteditable]');
      if (typing || !(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== 'z') return;
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  const addSection = (type: string) => {
    const s = newSection(type);
    const at = selectedId ? content.sections.findIndex((x) => x.id === selectedId) + 1 : content.sections.length;
    const sections = [...content.sections];
    sections.splice(at, 0, s);
    commit({ ...content, sections });
    setSelectedId(s.id);
    setAdding(false);
    setTimeout(() => post({ type: 'cos:scroll-to', id: s.id }), 150);
  };

  const moveSelected = (d: -1 | 1) => {
    const i = content.sections.findIndex((s) => s.id === selectedId);
    const j = i + d;
    if (i < 0 || j < 0 || j >= content.sections.length) return;
    const sections = [...content.sections];
    [sections[i], sections[j]] = [sections[j]!, sections[i]!];
    commit({ ...content, sections });
  };

  // ---------------------------------------------------------------- preview iframe
  const post = useCallback((msg: unknown) => {
    iframeRef.current?.contentWindow?.postMessage(msg, window.location.origin);
  }, []);

  useEffect(() => {
    if (ready.current) post({ type: 'cos:render', content, theme, selectedId, menus: props.menus });
  }, [content, theme, selectedId, post, props.menus]);

  useEffect(() => {
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== window.location.origin || e.source !== iframeRef.current?.contentWindow) return;
      const msg = e.data as { type: string; id?: string; field?: string; value?: string };
      if (msg.type === 'cos:ready') {
        ready.current = true;
        post({ type: 'cos:render', content, theme, selectedId, menus: props.menus });
      } else if (msg.type === 'cos:select' && msg.id) {
        setSelectedId(msg.id);
        setPanel('sections');
      } else if (msg.type === 'cos:edit' && msg.id && msg.field) {
        const s = content.sections.find((x) => x.id === msg.id);
        const field = s && BLOCKS_BY_TYPE[s.type]?.fields.find((f) => f.key === msg.field);
        if (s && field && (field.type === 'text' || field.type === 'textarea') && s.props[msg.field] !== msg.value) {
          updateSection(s.id, { props: { ...s.props, [msg.field]: (msg.value ?? '').slice(0, field.max ?? 300) } });
        }
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [content, theme, selectedId, post, props.menus, updateSection]);

  const unpublished = props.unpublished + (changedSinceLoad ? 1 : 0) + (props.site.published ? 0 : 1);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-surface">
      {/* Top bar */}
      <header className="flex h-12 shrink-0 items-center gap-2 border-b border-border bg-background px-2">
        <Button asChild variant="ghost" size="sm"><Link href={`/w/${props.ws}/website`} onClick={() => void flush()}><ChevronLeft /> Website</Link></Button>
        <Select aria-label="Page" className="h-8 w-44 text-[13px]" value={props.page.id} onChange={async (e) => { await flush(); router.push(`/w/${props.ws}/website/editor/${e.target.value}`); }}>
          {props.pages.map((p) => <option key={p.id} value={p.id}>{p.title} ({p.path})</option>)}
        </Select>
        <div className="mx-auto hidden items-center gap-0.5 rounded-control border border-border p-0.5 md:flex" role="group" aria-label="Preview size">
          {([['desktop', Monitor], ['tablet', Tablet], ['mobile', Smartphone]] as const).map(([d, Icon]) => (
            <button key={d} type="button" aria-pressed={device === d} aria-label={d} onClick={() => setDevice(d)} className={cn('rounded p-1.5', device === d ? 'bg-muted text-foreground' : 'text-muted-foreground hover:text-foreground')}>
              <Icon className="size-4" />
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-1">
          <Button variant="ghost" size="icon" aria-label="Undo" title="Undo (⌘Z)" disabled={!past.length} onClick={undo}><Undo2 /></Button>
          <Button variant="ghost" size="icon" aria-label="Redo" title="Redo (⌘⇧Z)" disabled={!future.length} onClick={redo}><Redo2 /></Button>
          <span className={cn('w-20 text-right text-xs', saveState === 'error' ? 'text-danger' : 'text-muted-foreground')} role="status" aria-live="polite">
            {{ saved: 'Saved', unsaved: 'Unsaved', saving: 'Saving…', error: 'Not saved' }[saveState]}
          </span>
          {props.site.published && <Button asChild variant="ghost" size="sm"><a href={props.storeUrl + props.page.path} target="_blank" rel="noopener noreferrer"><ExternalLink /> Live</a></Button>}
          <PublishButton ws={props.ws} siteId={props.site.id} changes={unpublished} storeUrl={props.storeUrl} beforePublish={flush} size="sm" />
        </div>
      </header>

      <div className="flex min-h-0 flex-1">
        {/* Left panel */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-background">
          <div className="flex border-b border-border text-[13px]" role="tablist">
            {(['sections', 'theme', 'page'] as const).map((p) => (
              <button key={p} type="button" role="tab" aria-selected={panel === p} onClick={() => setPanel(p)} className={cn('flex-1 py-2.5 font-medium capitalize', panel === p ? 'border-b-2 border-accent text-foreground' : 'text-muted-foreground hover:text-foreground')}>
                {p}
              </button>
            ))}
          </div>
          <div className="flex-1 overflow-y-auto p-3">
            {panel === 'sections' && (
              <div className="grid gap-3">
                <SectionList sections={content.sections} selectedId={selectedId} onSelect={(id) => { setSelectedId(id); post({ type: 'cos:scroll-to', id }); }} onReorder={(sections) => commit({ ...content, sections })} />
                <Button variant="secondary" size="sm" onClick={() => setAdding(true)}><Plus /> Add section</Button>
              </div>
            )}
            {panel === 'theme' && <ThemePanel theme={theme} onChange={(t) => { setTheme(t); schedule({ theme: t }); }} />}
            {panel === 'page' && <PageSettings ws={props.ws} page={props.page} versions={props.versions} onRestore={(c) => { setPast((p) => [...p, content]); setFuture([]); setContent(c); toast.success('Version restored. Publish to make it live.'); }} />}
          </div>
        </aside>

        {/* Preview */}
        <main className="flex min-w-0 flex-1 justify-center overflow-hidden bg-muted/50 p-3">
          <iframe
            ref={iframeRef}
            src={`/preview/${props.ws}`}
            title="Page preview"
            className="h-full rounded-card border border-border bg-white shadow-sm transition-[width] duration-200"
            style={{ width: DEVICES[device], maxWidth: '100%' }}
          />
        </main>

        {/* Settings for the selected section */}
        {selected && selectedDef && (
          <aside className="flex w-80 shrink-0 flex-col border-l border-border bg-background" aria-label={`${selectedDef.name} settings`}>
            <div className="flex items-center gap-1 border-b border-border px-3 py-2">
              <h2 className="flex-1 truncate text-[13px] font-semibold">{selectedDef.name}</h2>
              <Button size="icon" variant="ghost" className="size-7" aria-label="Move section up" onClick={() => moveSelected(-1)}><ArrowUp /></Button>
              <Button size="icon" variant="ghost" className="size-7" aria-label="Move section down" onClick={() => moveSelected(1)}><ArrowDown /></Button>
              <Button size="icon" variant="ghost" className="size-7" aria-label="Duplicate section" onClick={() => {
                const copy = { ...structuredClone(selected), id: newSection(selected.type).id };
                const i = content.sections.findIndex((s) => s.id === selected.id);
                const sections = [...content.sections];
                sections.splice(i + 1, 0, copy);
                commit({ ...content, sections });
                setSelectedId(copy.id);
              }}><Copy /></Button>
              <Button size="icon" variant="ghost" className="size-7 text-danger" aria-label="Delete section" onClick={() => { commit({ ...content, sections: content.sections.filter((s) => s.id !== selected.id) }); setSelectedId(null); }}><Trash2 /></Button>
              <Button size="icon" variant="ghost" className="size-7" aria-label="Close settings" onClick={() => setSelectedId(null)}><X /></Button>
            </div>
            <div className="grid flex-1 content-start gap-4 overflow-y-auto p-3">
              <p className="text-xs text-muted-foreground">{selectedDef.description} Double-click text in the preview to edit it in place.</p>
              <RewriteWithAi key={selected.id} ws={props.ws} section={selected} pageTitle={props.page.title} onApply={(p) => updateSection(selected.id, { props: p })} />
              {selectedDef.fields.map((f) => (
                <FieldEditor key={`${selected.id}-${f.key}`} field={f} value={selected.props[f.key]} catalog={catalog} idPrefix={selected.id}
                  onChange={(v) => updateSection(selected.id, { props: { ...selected.props, [f.key]: v } })} />
              ))}
              <fieldset className="grid gap-2 border-t border-border pt-4">
                <legend className="text-xs font-medium">Section style</legend>
                <div className="grid grid-cols-2 gap-2">
                  <Select aria-label="Background" value={selected.style?.background ?? 'default'} onChange={(e) => updateSection(selected.id, { style: { ...(selected.style ?? { padding: 'md' }), background: e.target.value as SectionStyle['background'] } as SectionStyle })}>
                    <option value="default">Default background</option>
                    <option value="surface">Alternate background</option>
                    <option value="primary">Accent background</option>
                  </Select>
                  <Select aria-label="Spacing" value={selected.style?.padding ?? 'md'} onChange={(e) => updateSection(selected.id, { style: { ...(selected.style ?? { background: 'default' }), padding: e.target.value as SectionStyle['padding'] } as SectionStyle })}>
                    <option value="sm">Tight spacing</option>
                    <option value="md">Normal spacing</option>
                    <option value="lg">Roomy spacing</option>
                  </Select>
                </div>
              </fieldset>
            </div>
          </aside>
        )}
      </div>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent className="max-w-2xl" aria-describedby={undefined}>
          <div className="flex items-center justify-between border-b border-border px-5 py-3">
            <DialogTitle className="text-[15px] font-semibold">Add a section</DialogTitle>
            <Button size="icon" variant="ghost" aria-label="Close" onClick={() => setAdding(false)}><X /></Button>
          </div>
          <div className="grid max-h-[60vh] gap-5 overflow-y-auto p-5">
            {CATEGORIES.map((cat) => (
              <section key={cat}>
                <h3 className="mb-2 text-xs font-medium text-muted-foreground">{cat}</h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  {BLOCKS.filter((b) => b.category === cat).map((b) => (
                    <button key={b.type} type="button" onClick={() => addSection(b.type)} className="rounded-card border border-border p-3 text-left hover:border-accent hover:bg-accent-subtle/40">
                      <span className="block text-[13px] font-medium">{b.name}</span>
                      <span className="block text-xs text-muted-foreground">{b.description}</span>
                    </button>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function PageSettings({ ws, page, versions, onRestore }: { ws: string; page: Props['page']; versions: Props['versions']; onRestore: (c: PageContent) => void }) {
  const [title, setTitle] = useState(page.title);
  const [seoTitle, setSeoTitle] = useState(page.seo.title ?? '');
  const [description, setDescription] = useState(page.seo.description ?? '');
  const [noindex, setNoindex] = useState(Boolean(page.seo.noindex));
  const [saving, start] = useTransition();
  const router = useRouter();
  return (
    <div className="grid gap-4">
      <div className="grid gap-1.5"><Label htmlFor="page-title" className="text-xs">Page title</Label><Input id="page-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={80} /></div>
      <p className="font-mono text-xs text-muted-foreground">{page.path}</p>
      <div className="grid gap-1.5"><Label htmlFor="seo-title" className="text-xs">Search title</Label><Input id="seo-title" value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} maxLength={70} placeholder={title} /><span className="text-xs text-muted-foreground">{seoTitle.length}/60</span></div>
      <div className="grid gap-1.5"><Label htmlFor="seo-desc" className="text-xs">Search description</Label><Textarea id="seo-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={200} /><span className="text-xs text-muted-foreground">{description.length}/155</span></div>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={noindex} onChange={(e) => setNoindex(e.target.checked)} /> Hide from search engines</label>
      <Button size="sm" loading={saving} onClick={() => start(async () => {
        const r = await savePageSettings(ws, page.id, { title, seo: { title: seoTitle || undefined, description: description || undefined, noindex } });
        if (!r.ok) return void toast.error(r.error);
        toast.success('Page settings saved');
        router.refresh();
      })}>Save page settings</Button>
      <div className="border-t border-border pt-4">
        <p className="mb-2 flex items-center gap-1.5 text-xs font-medium"><History className="size-3.5" /> Published versions</p>
        {versions.length === 0 ? <p className="text-xs text-muted-foreground">Versions appear here each time you publish.</p> : (
          <ul className="grid gap-1">
            {versions.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-2 text-xs">
                <span>{new Date(v.created_at).toLocaleString('en', { dateStyle: 'medium', timeStyle: 'short' })}</span>
                <Button size="sm" variant="ghost" className="h-7" onClick={async () => {
                  if (!window.confirm('Replace the current draft of this page with this version?')) return;
                  const r = await restoreVersion(ws, page.id, v.id);
                  if (!r.ok) return void toast.error(r.error);
                  onRestore(r.content);
                }}>Restore</Button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
