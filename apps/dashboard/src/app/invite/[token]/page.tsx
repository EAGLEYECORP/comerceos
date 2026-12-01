import { Button, Card, CardContent, FormMessage } from '@commerceos/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { signOut } from '@/app/(auth)/actions';
import { getUser } from '@/lib/session';
import { createClient } from '@/lib/supabase/server';
import { AcceptForm } from './accept-form';

export const metadata: Metadata = { title: 'Join workspace' };

export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const supabase = await createClient();
  const [{ data }, user] = await Promise.all([supabase.rpc('invitation_preview', { p_token: token }), getUser()]);
  const invite = data?.[0];
  const self = `/invite/${token}`;

  return (
    <main className="flex min-h-dvh flex-col items-center bg-surface px-4 pt-[12vh]">
      <Logo className="mb-8" />
      <Card className="w-full max-w-[420px]">
        <CardContent className="grid gap-5 p-6">
          {!invite ? (
            <Unavailable title="Invitation not found" body="This link is invalid. Ask the person who invited you to send a new one." />
          ) : invite.accepted ? (
            <Unavailable title="Invitation already used" body="This invitation has been accepted." cta={user ? { href: '/', label: 'Go to your workspaces' } : undefined} />
          ) : invite.expired ? (
            <Unavailable title="Invitation expired" body="Invitations are valid for 7 days. Ask for a new one." />
          ) : (
            <>
              <div>
                <h1 className="text-xl font-semibold tracking-tight">Join {invite.workspace_name}</h1>
                <p className="mt-1 text-[13px] text-muted-foreground">
                  You’ve been invited as <strong className="text-foreground">{invite.role_name}</strong>. The invitation was sent to{' '}
                  <strong className="text-foreground">{invite.email}</strong>.
                </p>
              </div>
              {!user ? (
                <div className="grid gap-2">
                  <Button asChild size="lg"><Link href={`/signup?next=${encodeURIComponent(self)}`}>Create an account to join</Link></Button>
                  <Button asChild size="lg" variant="secondary"><Link href={`/login?next=${encodeURIComponent(self)}`}>I already have an account</Link></Button>
                </div>
              ) : user.email?.toLowerCase() !== invite.email.toLowerCase() ? (
                <div className="grid gap-3">
                  <FormMessage>
                    You’re signed in as {user.email}. Sign in with {invite.email} to accept this invitation.
                  </FormMessage>
                  <form action={signOut}><Button type="submit" variant="secondary" className="w-full">Sign out</Button></form>
                </div>
              ) : (
                <AcceptForm token={token} />
              )}
            </>
          )}
        </CardContent>
      </Card>
    </main>
  );
}

function Unavailable({ title, body, cta }: { title: string; body: string; cta?: { href: string; label: string } }) {
  return (
    <div className="grid gap-3 text-center">
      <h1 className="text-lg font-semibold">{title}</h1>
      <p className="text-[13px] text-muted-foreground">{body}</p>
      {cta && <Button asChild variant="secondary"><Link href={cta.href}>{cta.label}</Link></Button>}
    </div>
  );
}
