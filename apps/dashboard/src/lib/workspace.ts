import 'server-only';
import { can, type Permission } from '@commerceos/auth';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { createClient } from './supabase/server';

export type WorkspaceContext = {
  id: string;
  name: string;
  slug: string;
  businessType: string;
  currency: string;
  plan: string;
  role: { key: string; name: string };
  permissions: string[];
  aiCredits: number;
  niche: string | null;
  locale: string;
  timezone: string;
};

/** Resolves /w/[ws] for the signed-in user. 404s for non-members (no existence leak). */
export const getWorkspace = cache(async (slug: string): Promise<WorkspaceContext> => {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('workspace_context', { p_slug: slug });
  const row = data?.[0];
  if (error || !row) notFound();
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    businessType: row.business_type,
    currency: row.default_currency,
    plan: row.plan,
    role: { key: row.role_key, name: row.role_name },
    permissions: row.permissions,
    aiCredits: Number(row.ai_credits),
    niche: row.niche,
    locale: row.default_locale,
    timezone: row.timezone,
  };
});

export const getMyWorkspaces = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.rpc('my_workspaces');
  return data ?? [];
});

export function hasPermission(ws: WorkspaceContext, permission: Permission) {
  return can(ws.permissions, permission);
}
