'use server';

import { INVITABLE_ROLES, SYSTEM_ROLES, type SystemRoleKey } from '@commerceos/auth';
import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { publicEnv } from '@/env';
import { inviteEmail, sendEmail } from '@/lib/email';
import { friendlyError, type ActionState } from '@/lib/errors';
import { getUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';

// Permissions are enforced by the RPCs (security definer + has_permission); these
// actions validate input and translate errors. The UI hides what you can't do.

const inviteSchema = z.object({
  ws: z.string().min(1),
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  role: z.enum(INVITABLE_ROLES as [SystemRoleKey, ...SystemRoleKey[]]),
});

export async function inviteMember(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = inviteSchema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const { ws, email, role } = parsed.data;
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_invitation', { p_workspace: workspace.id, p_email: email, p_role_key: role });
  const invite = data?.[0];
  if (error || !invite) return { error: friendlyError(error) };

  const inviteUrl = `${publicEnv().appUrl}/invite/${invite.token}`;
  const user = await getUser();
  const inviter = (user?.user_metadata as { full_name?: string })?.full_name || user?.email || 'A teammate';
  const sent = await sendEmail({ to: email, ...inviteEmail({ workspace: workspace.name, inviter, role: SYSTEM_ROLES[role].name, url: inviteUrl }) });

  revalidatePath(`/w/${ws}/settings/team`);
  return {
    ok: true,
    inviteUrl,
    message: sent ? `Invitation sent to ${email}.` : `Invitation created for ${email}. Email isn’t configured, so share this link with them:`,
  };
}

export async function revokeInvitation(ws: string, invitationId: string): Promise<ActionState> {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  // RLS on invitations requires team.write.
  const { error, count } = await supabase
    .from('invitations')
    .delete({ count: 'exact' })
    .eq('id', invitationId)
    .eq('workspace_id', workspace.id);
  if (error || !count) return { error: friendlyError(error, 'You can’t revoke this invitation.') };
  revalidatePath(`/w/${ws}/settings/team`);
  return { ok: true };
}

export async function changeRole(ws: string, userId: string, role: string): Promise<ActionState> {
  if (!(INVITABLE_ROLES as readonly string[]).includes(role)) return { error: 'Unknown role.' };
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { error } = await supabase.rpc('update_member_role', { p_workspace: workspace.id, p_user: userId, p_role_key: role });
  if (error) return { error: friendlyError(error) };
  revalidatePath(`/w/${ws}`, 'layout');
  return { ok: true };
}

export async function removeMember(ws: string, userId: string): Promise<ActionState> {
  const [workspace, user] = await Promise.all([getWorkspace(ws), getUser()]);
  const supabase = await createClient();
  const { error } = await supabase.rpc('remove_member', { p_workspace: workspace.id, p_user: userId });
  if (error) return { error: friendlyError(error) };
  if (userId === user?.id) redirect('/'); // left the workspace
  revalidatePath(`/w/${ws}/settings/team`);
  return { ok: true };
}
