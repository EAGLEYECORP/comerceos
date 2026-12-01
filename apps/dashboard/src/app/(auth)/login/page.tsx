import { FormMessage } from '@commerceos/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { safeNextPath } from '@/lib/redirect';
import { signIn } from '../actions';
import { AuthForm } from '../auth-form';
import { GoogleButton } from '../google-button';

export const metadata: Metadata = { title: 'Sign in' };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const sp = await searchParams;
  const next = sp.next ? safeNextPath(sp.next) : undefined;
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">Sign in to your CommerceOS account.</p>
      </div>
      {sp.error && <FormMessage>We couldn’t sign you in with that provider. Please try again.</FormMessage>}
      <GoogleButton next={next} />
      <Divider />
      <AuthForm mode="login" action={signIn} next={next} />
      <p className="text-center text-[13px] text-muted-foreground">
        New to CommerceOS?{' '}
        <Link href={next ? `/signup?next=${encodeURIComponent(next)}` : '/signup'} className="font-medium text-accent hover:underline">
          Create an account
        </Link>
      </p>
    </div>
  );
}

function Divider() {
  return (
    <div className="flex items-center gap-3 text-xs text-muted-foreground">
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}
