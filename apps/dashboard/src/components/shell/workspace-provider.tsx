'use client';

import { can, type Permission } from '@commerceos/auth';
import { createContext, useContext } from 'react';

export type ClientWorkspace = {
  id: string;
  name: string;
  slug: string;
  role: { key: string; name: string };
  permissions: string[];
  aiCredits: number;
  plan: string;
};

export type ClientUser = { email: string; name: string; avatarUrl: string | null };

const Ctx = createContext<{ workspace: ClientWorkspace; user: ClientUser; workspaces: { name: string; slug: string; role_name: string }[] } | null>(null);

export function WorkspaceProvider({ value, children }: { value: NonNullable<React.ContextType<typeof Ctx>>; children: React.ReactNode }) {
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWorkspace() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useWorkspace must be used inside WorkspaceProvider');
  return { ...v, can: (p: Permission) => can(v.workspace.permissions, p) };
}
