'use client';

import { Button } from '@commerceos/ui';

export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const unconfigured = error.message?.startsWith('Supabase is not configured');
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-3 px-4 text-center">
      <h1 className="text-xl font-semibold">{unconfigured ? 'Setup needed' : 'Something went wrong'}</h1>
      <p className="max-w-md text-[13px] text-muted-foreground">
        {unconfigured ? error.message : 'An unexpected error occurred. Try again, and contact support if it keeps happening.'}
      </p>
      {error.digest && <p className="font-mono text-xs text-muted-foreground">Reference: {error.digest}</p>}
      {!unconfigured && <Button variant="secondary" onClick={reset}>Try again</Button>}
    </main>
  );
}
