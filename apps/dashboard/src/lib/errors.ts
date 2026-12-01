/** SQLSTATEs our RPCs raise with messages written for end users (see migrations). */
const USER_FACING = new Set(['22023', '23505', '42501', 'P0002', '54000', '28000']);

export type ActionState = { error?: string; ok?: boolean; message?: string; inviteUrl?: string };

export function friendlyError(error: { code?: string; message?: string } | null | undefined, fallback = 'Something went wrong. Please try again.'): string {
  if (!error) return fallback;
  if (error.code && USER_FACING.has(error.code) && error.message) return error.message;
  return fallback;
}

export function authErrorMessage(message: string | undefined): string {
  if (!message) return 'Something went wrong. Please try again.';
  if (/invalid login credentials/i.test(message)) return 'Incorrect email or password.';
  if (/email not confirmed/i.test(message)) return 'Please confirm your email first. Check your inbox for the link.';
  if (/already registered|already exists/i.test(message)) return 'An account with this email already exists. Try signing in.';
  if (/password should be at least/i.test(message)) return message;
  if (/rate limit/i.test(message)) return 'Too many attempts. Please wait a minute and try again.';
  if (/fetch failed|ECONNREFUSED|network/i.test(message)) return 'Can’t reach the authentication service. Please try again shortly.';
  return 'Something went wrong. Please try again.';
}
