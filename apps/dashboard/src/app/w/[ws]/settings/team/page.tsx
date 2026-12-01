import { SYSTEM_ROLES } from '@commerceos/auth';
import { Avatar, Badge, Card, CardContent, CardDescription, CardHeader, CardTitle, PageHeader } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { getUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';
import { InviteForm } from './invite-form';
import { RemoveMemberButton, RevokeInviteButton, RoleSelect } from './member-actions';

export const metadata: Metadata = { title: 'Team & roles' };

export default async function TeamPage({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const [workspace, user] = await Promise.all([getWorkspace(ws), getUser()]);
  const canManage = hasPermission(workspace, 'team.write');
  const supabase = await createClient();

  const [{ data: members }, invitesRes, rolesRes] = await Promise.all([
    supabase.rpc('workspace_team', { p_workspace: workspace.id }),
    canManage
      ? supabase.from('invitations').select('id, email, role_id, expires_at, created_at').eq('workspace_id', workspace.id).is('accepted_at', null).order('created_at', { ascending: false })
      : Promise.resolve({ data: [] as { id: string; email: string; role_id: string; expires_at: string; created_at: string }[] }),
    supabase.from('roles').select('id, name'),
  ]);
  const roleName = new Map((rolesRes.data ?? []).map((r) => [r.id, r.name]));
  const invites = invitesRes.data ?? [];
  const dateFmt = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric', year: 'numeric' });

  return (
    <>
      <Link href={`/w/${ws}/settings`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground">
        <ChevronLeft className="size-4" aria-hidden /> Settings
      </Link>
      <PageHeader title="Team & roles" description="People with access to this workspace and what they can do." />

      <div className="grid gap-6">
        {canManage && (
          <Card>
            <CardHeader>
              <CardTitle>Invite a teammate</CardTitle>
              <CardDescription>They’ll get a link to join. Invitations expire after 7 days.</CardDescription>
            </CardHeader>
            <CardContent><InviteForm ws={ws} /></CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Members <span className="font-normal text-muted-foreground">· {members?.length ?? 0}</span></CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <ul className="divide-y divide-border">
              {(members ?? []).map((m) => {
                const name = m.full_name || m.email;
                const self = m.user_id === user?.id;
                return (
                  <li key={m.user_id} className="flex flex-wrap items-center gap-3 py-3">
                    <Avatar name={name} src={m.avatar_url} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium">
                        {name} {self && <span className="font-normal text-muted-foreground">(you)</span>}
                      </p>
                      <p className="truncate text-[13px] text-muted-foreground">{m.email}</p>
                    </div>
                    {canManage && m.role_key !== 'owner' && !self ? (
                      <RoleSelect ws={ws} userId={m.user_id} roleKey={m.role_key} name={name} />
                    ) : (
                      <Badge tone={m.role_key === 'owner' ? 'accent' : 'neutral'}>{m.role_name}</Badge>
                    )}
                    {m.role_key !== 'owner' && (self || canManage) && (
                      <RemoveMemberButton ws={ws} userId={m.user_id} name={name} self={self} />
                    )}
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>

        {canManage && invites.length > 0 && (
          <Card>
            <CardHeader><CardTitle>Pending invitations</CardTitle></CardHeader>
            <CardContent className="pt-3">
              <ul className="divide-y divide-border">
                {invites.map((i) => {
                  const expired = new Date(i.expires_at) < new Date();
                  return (
                    <li key={i.id} className="flex flex-wrap items-center gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[13px] font-medium">{i.email}</p>
                        <p className="text-[13px] text-muted-foreground">
                          {roleName.get(i.role_id)} · {expired ? 'Expired' : `Expires ${dateFmt.format(new Date(i.expires_at))}`}
                        </p>
                      </div>
                      {expired && <Badge tone="warning">Expired</Badge>}
                      <RevokeInviteButton ws={ws} id={i.id} email={i.email} />
                    </li>
                  );
                })}
              </ul>
            </CardContent>
          </Card>
        )}

        <Card>
          <CardHeader>
            <CardTitle>Roles</CardTitle>
            <CardDescription>Custom roles are planned for a later release.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 pt-3 sm:grid-cols-2">
            {Object.entries(SYSTEM_ROLES).map(([key, r]) => (
              <div key={key} className="rounded-control border border-border p-3">
                <p className="text-[13px] font-medium">{r.name}</p>
                <p className="mt-0.5 text-[13px] text-muted-foreground">{r.description}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      </div>
    </>
  );
}
