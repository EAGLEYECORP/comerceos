import type { Metadata } from 'next';
import Link from 'next/link';
import { safeNextPath } from '@/lib/redirect';
import { signUp } from '../actions';
import { AuthForm } from '../auth-form';
import { GoogleButton } from '../google-button';

export const metadata: Metadata = { title: 'Create your account' };

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const sp = await searchParams;
  const next = sp.next ? safeNextPath(sp.next) : undefined;
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Launch your business</h1>
        <p className="mt-1 text-[13px] text-muted-foreground">
          Website, store, invoices and marketing in one place. Free to start.
        </p>
      </div>
      <GoogleButton next={next ?? '/onboarding'} />
      <div className="flex items-center gap-3 text-xs text-muted-foreground">
        <span className="h-px flex-1 bg-border" />
        or
        <span className="h-px flex-1 bg-border" />
      </div>
      <AuthForm mode="signup" action={signUp} next={next} />
      <p className="text-center text-[13px] text-muted-foreground">
        Already have an account?{' '}
        <Link href={next ? `/login?next=${encodeURIComponent(next)}` : '/login'} className="font-medium text-accent hover:underline">
          Sign in
        </Link>
      </p>
      <p className="text-center text-xs text-muted-foreground">
        By creating an account you agree to the Terms of Service and Privacy Policy.
      </p>
    </div>
  );
}
