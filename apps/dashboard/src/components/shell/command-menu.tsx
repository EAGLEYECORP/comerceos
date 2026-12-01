'use client';

import { Dialog, DialogContent, DialogTitle, Kbd } from '@commerceos/ui';
import { Command } from 'cmdk';
import { Building2, Monitor, Moon, Plus, Search, Sun, UserPlus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { ALL_NAV } from './nav';
import { useWorkspace } from './workspace-provider';

const OpenCtx = createContext<() => void>(() => {});
export const useOpenCommandMenu = () => useContext(OpenCtx);

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && !!t.closest('input,textarea,select,[contenteditable=true]');

export function CommandMenuProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  const { setTheme } = useTheme();
  const { workspace, workspaces, can } = useWorkspace();
  const pendingG = useRef<number | null>(null);

  const nav = ALL_NAV.filter((n) => !n.permission || can(n.permission));

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((o) => !o);
        return;
      }
      if (open || isTyping(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === '/') {
        e.preventDefault();
        setOpen(true);
        return;
      }
      // Linear-style "g then <key>" navigation.
      if (pendingG.current) {
        const item = nav.find((n) => n.shortcut === e.key.toLowerCase());
        window.clearTimeout(pendingG.current);
        pendingG.current = null;
        if (item) {
          e.preventDefault();
          router.push(item.href(workspace.slug));
        }
        return;
      }
      if (e.key === 'g') pendingG.current = window.setTimeout(() => (pendingG.current = null), 1200);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, nav, router, workspace.slug]);

  const run = useCallback((fn: () => void) => {
    setOpen(false);
    fn();
  }, []);

  return (
    <OpenCtx.Provider value={() => setOpen(true)}>
      {children}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-xl p-0" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Command menu</DialogTitle>
          <Command loop className="[&_[cmdk-group-heading]]:px-3 [&_[cmdk-group-heading]]:pt-3 [&_[cmdk-group-heading]]:pb-1 [&_[cmdk-group-heading]]:text-xs [&_[cmdk-group-heading]]:text-muted-foreground">
            <div className="flex items-center gap-2 border-b border-border px-3">
              <Search className="size-4 text-muted-foreground" aria-hidden />
              <Command.Input autoFocus placeholder="Search or jump to…" className="h-12 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
              <Kbd>Esc</Kbd>
            </div>
            <Command.List className="max-h-[min(60vh,420px)] overflow-y-auto p-1.5 pb-2">
              <Command.Empty className="px-3 py-8 text-center text-[13px] text-muted-foreground">No results.</Command.Empty>
              <Command.Group heading="Go to">
                {nav.map((n) => (
                  <Item key={n.key} onSelect={() => run(() => router.push(n.href(workspace.slug)))} keywords={[n.key]}>
                    <n.icon /> {n.label}
                    {n.shortcut && <span className="ml-auto flex gap-1"><Kbd>G</Kbd><Kbd>{n.shortcut.toUpperCase()}</Kbd></span>}
                  </Item>
                ))}
              </Command.Group>
              <Command.Group heading="Actions">
                {can('team.write') && (
                  <Item onSelect={() => run(() => router.push(`/w/${workspace.slug}/settings/team`))} keywords={['invite', 'member', 'team']}>
                    <UserPlus /> Invite a teammate
                  </Item>
                )}
                <Item onSelect={() => run(() => router.push('/onboarding'))} keywords={['new', 'workspace', 'business']}>
                  <Plus /> Create workspace
                </Item>
              </Command.Group>
              {workspaces.length > 1 && (
                <Command.Group heading="Switch workspace">
                  {workspaces.filter((w) => w.slug !== workspace.slug).map((w) => (
                    <Item key={w.slug} onSelect={() => run(() => router.push(`/w/${w.slug}`))}>
                      <Building2 /> {w.name}
                    </Item>
                  ))}
                </Command.Group>
              )}
              <Command.Group heading="Theme">
                <Item onSelect={() => run(() => setTheme('light'))}><Sun /> Light theme</Item>
                <Item onSelect={() => run(() => setTheme('dark'))}><Moon /> Dark theme</Item>
                <Item onSelect={() => run(() => setTheme('system'))}><Monitor /> System theme</Item>
              </Command.Group>
            </Command.List>
          </Command>
        </DialogContent>
      </Dialog>
    </OpenCtx.Provider>
  );
}

function Item({ children, ...props }: React.ComponentProps<typeof Command.Item>) {
  return (
    <Command.Item
      {...props}
      className="flex h-9 cursor-default items-center gap-2.5 rounded-[6px] px-3 text-[13px] select-none data-[selected=true]:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground"
    >
      {children}
    </Command.Item>
  );
}
