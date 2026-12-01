'use client';

import {
  Avatar, cn, DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@commerceos/ui';
import { Check, ChevronsUpDown, Plus } from 'lucide-react';
import Link from 'next/link';
import { useWorkspace } from './workspace-provider';

export function WorkspaceSwitcher({ compact = false }: { compact?: boolean }) {
  const { workspace, workspaces } = useWorkspace();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'flex h-9 items-center gap-2 rounded-control text-left outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring',
          compact ? 'w-9 justify-center' : 'w-full px-2',
        )}
        aria-label={`Workspace: ${workspace.name}. Switch workspace`}
      >
        <Avatar name={workspace.name} size={24} className="rounded-[6px]" />
        {!compact && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-semibold">{workspace.name}</span>
            </span>
            <ChevronsUpDown className="size-3.5 text-muted-foreground" aria-hidden />
          </>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-64">
        <DropdownMenuLabel>Workspaces</DropdownMenuLabel>
        {workspaces.map((w) => (
          <DropdownMenuItem key={w.slug} asChild>
            <Link href={`/w/${w.slug}`}>
              <Avatar name={w.name} size={20} className="rounded-[5px]" />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{w.name}</span>
                <span className="block text-xs text-muted-foreground">{w.role_name}</span>
              </span>
              {w.slug === workspace.slug && <Check className="!text-accent" aria-label="Current" />}
            </Link>
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/onboarding"><Plus /> Create workspace</Link>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
