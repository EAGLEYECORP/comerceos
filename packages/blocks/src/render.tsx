import { Menu, Search } from 'lucide-react';
import { BLOCKS_BY_TYPE } from './registry';
import { type Theme, themeCssVars } from './theme';
import type { BlockData, PageContent, RenderContext } from './types';
import { Container, Img } from './ui';

export type MenuItem = { label: string; href: string };

export function PageRenderer({ content, data, ctx }: { content: PageContent; data: Record<string, BlockData>; ctx: RenderContext }) {
  return (
    <>
      {content.sections.map((s) => {
        const def = BLOCKS_BY_TYPE[s.type];
        if (!def) return null;
        const Render = def.Render;
        return <Render key={s.id} id={s.id} props={s.props} style={s.style} data={data[s.id] ?? {}} ctx={ctx} />;
      })}
    </>
  );
}

/** Root wrapper that applies a theme (CSS variables + button style). */
export function ThemeRoot({ theme, children, className }: { theme: Theme; children: React.ReactNode; className?: string }) {
  return (
    <div className={`cos-root ${className ?? ''}`} data-buttons={theme.buttons} style={themeCssVars(theme) as React.CSSProperties}>
      {children}
    </div>
  );
}

/** `cart` is the storefront's live cart link (a client component), rendered after search. */
export function SiteHeader({ name, logoPath, menu, ctx, cart }: { name: string; logoPath?: string | null; menu: MenuItem[]; ctx: RenderContext; cart?: React.ReactNode }) {
  return (
    <header className="sticky top-0 z-30 border-b backdrop-blur" style={{ borderColor: 'var(--c-border)', background: 'color-mix(in srgb, var(--c-bg) 88%, transparent)' }}>
      <Container className="flex h-16 items-center gap-6">
        <a href="/" className="flex shrink-0 items-center gap-2 text-lg font-semibold no-underline" style={{ fontFamily: 'var(--font-heading)' }}>
          {logoPath ? <Img path={logoPath} alt={name} ctx={ctx} sizes="160px" className="h-8 w-auto object-contain" /> : name}
        </a>
        <nav aria-label="Main" className="ml-auto hidden items-center gap-6 text-sm font-medium md:flex">
          {menu.map((m) => <a key={m.href + m.label} href={m.href} className="no-underline opacity-80 hover:opacity-100">{m.label}</a>)}
        </nav>
        <a href="/search" aria-label="Search" className="ml-auto rounded-full p-2 md:ml-0"><Search className="size-5" aria-hidden /></a>
        {cart}
        <details className="relative md:hidden">
          <summary className="list-none rounded-full p-2" aria-label="Menu"><Menu className="size-5" aria-hidden /></summary>
          <nav aria-label="Mobile" className="absolute right-0 mt-2 grid min-w-48 gap-1 rounded-xl border p-2 shadow-lg" style={{ background: 'var(--c-bg)', borderColor: 'var(--c-border)' }}>
            {menu.map((m) => <a key={m.href + m.label} href={m.href} className="rounded-lg px-3 py-2 no-underline hover:bg-black/5">{m.label}</a>)}
          </nav>
        </details>
      </Container>
    </header>
  );
}

export function SiteFooter({ name, menu, legalName }: { name: string; menu: MenuItem[]; legalName?: string | null }) {
  return (
    <footer className="border-t py-12 text-sm" style={{ borderColor: 'var(--c-border)' }}>
      <Container className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
        <nav aria-label="Footer" className="flex flex-wrap gap-x-6 gap-y-2">
          {menu.map((m) => <a key={m.href + m.label} href={m.href} className="cos-muted no-underline hover:underline">{m.label}</a>)}
        </nav>
        <p className="cos-muted">© {new Date().getFullYear()} {legalName || name}</p>
      </Container>
    </footer>
  );
}
