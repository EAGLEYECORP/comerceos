'use client';

import { cn, Kbd } from '@commerceos/ui';
import { PanelLeftClose, PanelLeftOpen } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect } from 'react';
import { useLocalFlag } from '@/lib/use-local-flag';
import { NAV_SECTIONS, type NavItem } from './nav';
import { useWorkspace } from './workspace-provider';
import { WorkspaceSwitcher } from './workspace-switcher';

export function Sidebar() {
  const { workspace, can } = useWorkspace();
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useLocalFlag('cos.sidebar.collapsed');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (e.key !== '[' || e.metaKey || e.ctrlKey || t.closest('input,textarea,select,[contenteditable=true]')) return;
      setCollapsed((c) => !c);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setCollapsed]);

  const isActive = (item: NavItem) => {
    const href = item.href(workspace.slug);
    return item.key === 'home' ? pathname === href : pathname === href || pathname.startsWith(`${href}/`);
  };

  return (
    <aside
      className={cn(
        'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface transition-[width] duration-200 md:flex',
        collapsed ? 'w-[60px]' : 'w-[232px]',
      )}
    >
      <div className={cn('flex h-14 items-center px-3', collapsed && 'justify-center px-0')}>
        <WorkspaceSwitcher compact={collapsed} />
      </div>
      <nav aria-label="Main" className="flex-1 overflow-y-auto px-2 pb-2">
        {NAV_SECTIONS.map((section, i) => (
          <ul key={i} className={cn('grid gap-0.5', i > 0 && 'mt-3 border-t border-border pt-3')}>
            {section
              .filter((item) => !item.permission || can(item.permission))
              .map((item) => {
                const active = isActive(item);
                return (
                  <li key={item.key}>
                    <Link
                      href={item.href(workspace.slug)}
                      // Workspace pages are dynamic and per-user; prefetching all of them on
                      // every view costs a full server render each (auth + queries).
                      prefetch={false}
                      aria-current={active ? 'page' : undefined}
                      title={collapsed ? item.label : undefined}
                      className={cn(
                        'group flex h-8 items-center gap-2.5 rounded-control px-2 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                        active && 'bg-muted text-foreground',
                        collapsed && 'justify-center px-0',
                      )}
                    >
                      <item.icon className={cn('size-4 shrink-0', active && 'text-accent')} aria-hidden />
                      {!collapsed && <span className="flex-1 truncate">{item.label}</span>}
                      {!collapsed && item.release && (
                        <span className="text-[10px] font-normal text-muted-foreground/70 opacity-0 transition-opacity group-hover:opacity-100">{item.release}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
          </ul>
        ))}
      </nav>
      <div className={cn('flex items-center border-t border-border p-2', collapsed ? 'justify-center' : 'justify-between')}>
        {!collapsed && (
          <span className="px-2 text-xs text-muted-foreground">
            <span className="font-mono">{workspace.aiCredits.toLocaleString()}</span> AI credits
          </span>
        )}
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex size-8 items-center justify-center rounded-control text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title="Toggle sidebar  ["
        >
          {collapsed ? <PanelLeftOpen className="size-4" /> : <PanelLeftClose className="size-4" />}
        </button>
      </div>
      <span className="sr-only">Press <Kbd>[</Kbd> to toggle the sidebar.</span>
    </aside>
  );
}
