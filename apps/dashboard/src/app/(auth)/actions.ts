'use server';

import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { publicEnv } from '@/env';
import { authErrorMessage, type ActionState } from '@/lib/errors';
import { safeNextPath } from '@/lib/redirect';
import { createClient } from '@/lib/supabase/server';

const credentials = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.'),
  password: z.string().min(8, 'Password must be at least 8 characters.').max(72),
});

async function origin() {
  const h = await headers();
  const host = h.get('x-forwarded-host') ?? h.get('host');
  const proto = h.get('x-forwarded-proto') ?? 'http';
  return host ? `${proto}://${host}` : publicEnv().appUrl;
}

export async function signIn(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = credentials.safeParse({ email: form.get('email'), password: form.get('password') });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: authErrorMessage(error.message) };
  redirect(safeNextPath(form.get('next') as string | null));
}

const signUpSchema = credentials.extend({
  fullName: z.string().trim().min(1, 'Enter your name.').max(80),
});

export async function signUp(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = signUpSchema.safeParse({
    email: form.get('email'),
    password: form.get('password'),
    fullName: form.get('fullName'),
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const next = safeNextPath(form.get('next') as string | null, '/onboarding');
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: { full_name: parsed.data.fullName },
      emailRedirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}`,
    },
  });
  if (error) return { error: authErrorMessage(error.message) };
  // With email confirmation on, there is no session yet.
  if (!data.session) return { ok: true, message: `We sent a confirmation link to ${parsed.data.email}. Open it to finish creating your account.` };
  redirect(next);
}

export async function signInWithGoogle(form: FormData) {
  const supabase = await createClient();
  const next = safeNextPath(form.get('next') as string | null);
  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: `${await origin()}/auth/callback?next=${encodeURIComponent(next)}` },
  });
  if (error || !data.url) redirect(`/login?error=oauth`);
  redirect(data.url);
}

export async function signOut() {
  const supabase = await createClient();
  await supabase.auth.signOut();
  redirect('/login');
}
