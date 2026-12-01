'use client';

import { Kbd } from '@commerceos/ui';
import { Search } from 'lucide-react';
import { useOpenCommandMenu } from './command-menu';
import { UserMenu } from './user-menu';
import { WorkspaceSwitcher } from './workspace-switcher';

export function Topbar() {
  const openCommand = useOpenCommandMenu();
  return (
    <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-border bg-background/85 px-4 backdrop-blur md:px-6">
      <div className="md:hidden">
        <WorkspaceSwitcher compact />
      </div>
      <button
        type="button"
        onClick={openCommand}
        className="flex h-8 w-full max-w-md items-center gap-2 rounded-control border border-border bg-surface px-2.5 text-[13px] text-muted-foreground transition-colors hover:border-input"
      >
        <Search className="size-4" aria-hidden />
        <span className="flex-1 text-left">Search or jump to…</span>
        <span className="hidden gap-1 sm:flex"><Kbd>⌘</Kbd><Kbd>K</Kbd></span>
      </button>
      <div className="ml-auto flex items-center gap-2">
        <UserMenu />
      </div>
    </header>
  );
}
