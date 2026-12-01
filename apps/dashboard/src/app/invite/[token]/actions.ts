'use server';

import { redirect } from 'next/navigation';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';

export async function acceptInvitation(_: ActionState, form: FormData): Promise<ActionState> {
  const token = String(form.get('token') ?? '');
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('accept_invitation', { p_token: token });
  if (error || !data) return { error: friendlyError(error) };
  redirect(`/w/${data}`);
}
