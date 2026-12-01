'use client';

import {
  type BlockData, type CollectionSummary, type DataSource, googleFontsHref, type MenuItem, normalizeContent, type PageContent,
  PageRenderer, parseTheme, type ProductSummary, resolveBlockData, SiteFooter, SiteHeader, type Theme, ThemeRoot,
} from '@commerceos/blocks';
import { useEffect, useMemo, useRef, useState } from 'react';

export type PreviewMessage =
  | { type: 'cos:render'; content: PageContent; theme: Theme; selectedId: string | null; menus?: { header: MenuItem[]; footer: MenuItem[] } }
  | { type: 'cos:scroll-to'; id: string };

export function PreviewClient(props: {
  siteName: string; locale: string; currency: string; products: ProductSummary[]; collections: CollectionSummary[];
  membership: Record<string, string[]>; headerMenu: MenuItem[]; footerMenu: MenuItem[]; supabaseUrl: string;
}) {
  const [content, setContent] = useState<PageContent | null>(null);
  const [theme, setTheme] = useState<Theme>(parseTheme({}));
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [menus, setMenus] = useState({ header: props.headerMenu, footer: props.footerMenu });
  const [data, setData] = useState<Record<string, BlockData>>({});
  const rootRef = useRef<HTMLDivElement>(null);

  const source = useMemo<DataSource>(() => ({
    products: async (collection, limit) =>
      (collection ? props.products.filter((p) => props.membership[collection]?.includes(p.handle)) : props.products).slice(0, limit),
    collections: async (limit) => props.collections.slice(0, limit),
    product: async (handle) => props.products.find((p) => p.handle === handle) ?? null,
  }), [props.products, props.collections, props.membership]);

  const ctx = useMemo(() => ({
    mode: 'editor' as const,
    currency: props.currency,
    locale: props.locale,
    selectedId,
    mediaUrl: (path: string | null | undefined) => (path ? `${props.supabaseUrl}/storage/v1/object/public/public-media/${path}` : null),
  }), [props.currency, props.locale, props.supabaseUrl, selectedId]);

  // Messages from the editor (same origin only).
  useEffect(() => {
    document.documentElement.classList.add('cos-editing');
    const onMessage = (e: MessageEvent<PreviewMessage>) => {
      if (e.origin !== window.location.origin || e.source !== window.parent) return;
      const msg = e.data;
      if (msg?.type === 'cos:render') {
        setContent(normalizeContent(msg.content));
        setTheme(parseTheme(msg.theme));
        setSelectedId(msg.selectedId);
        if (msg.menus) setMenus(msg.menus);
      } else if (msg?.type === 'cos:scroll-to') {
        document.querySelector(`[data-cos-section="${CSS.escape(msg.id)}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
    window.addEventListener('message', onMessage);
    window.parent.postMessage({ type: 'cos:ready' }, window.location.origin);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!content) return;
    let live = true;
    resolveBlockData(content, source).then((d) => live && setData(d));
    return () => { live = false; };
  }, [content, source]);

  // Click selects a section; double-click edits text in place. Links and forms do nothing.
  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const post = (m: unknown) => window.parent.postMessage(m, window.location.origin);
    const onClick = (e: MouseEvent) => {
      const target = e.target as HTMLElement;
      if (target.closest('[contenteditable="plaintext-only"], [contenteditable="true"]')) return;
      if (target.closest('a, button, summary, input, textarea, select, label')) e.preventDefault();
      const section = target.closest<HTMLElement>('[data-cos-section]');
      if (section) post({ type: 'cos:select', id: section.dataset.cosSection });
    };
    const onDblClick = (e: MouseEvent) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-cos-field]');
      if (!el) return;
      e.preventDefault();
      el.contentEditable = 'plaintext-only';
      el.focus();
      const sel = window.getSelection();
      sel?.selectAllChildren(el);
      const finish = (commit: boolean) => {
        el.removeEventListener('blur', onBlur);
        el.removeEventListener('keydown', onKey);
        el.contentEditable = 'false';
        el.removeAttribute('contenteditable');
        if (commit) post({ type: 'cos:edit', id: el.dataset.cosOwner, field: el.dataset.cosField, value: (el.textContent ?? '').replace(/\s+/g, ' ').trim() });
      };
      const onBlur = () => finish(true);
      const onKey = (k: KeyboardEvent) => {
        if (k.key === 'Enter' && !k.shiftKey) { k.preventDefault(); el.blur(); }
        if (k.key === 'Escape') { finish(false); setContent((c) => (c ? { ...c } : c)); }
      };
      el.addEventListener('blur', onBlur);
      el.addEventListener('keydown', onKey);
    };
    const onSubmit = (e: Event) => e.preventDefault();
    root.addEventListener('click', onClick, true);
    root.addEventListener('dblclick', onDblClick);
    root.addEventListener('submit', onSubmit, true);
    return () => {
      root.removeEventListener('click', onClick, true);
      root.removeEventListener('dblclick', onDblClick);
      root.removeEventListener('submit', onSubmit, true);
    };
  }, []);

  return (
    <div ref={rootRef}>
      {/* eslint-disable-next-line @next/next/no-page-custom-font -- theme fonts change live in the preview */}
      <link rel="stylesheet" href={googleFontsHref(theme)} />
      <ThemeRoot theme={theme} className="min-h-dvh">
        <SiteHeader name={props.siteName} menu={menus.header} ctx={ctx} />
        {content ? (
          content.sections.length ? <PageRenderer content={content} data={data} ctx={ctx} /> : <p className="cos-muted px-6 py-32 text-center">This page is empty. Add a section from the left panel.</p>
        ) : (
          <p className="cos-muted px-6 py-32 text-center">Loading preview…</p>
        )}
        <SiteFooter name={props.siteName} menu={menus.footer} />
      </ThemeRoot>
    </div>
  );
}
