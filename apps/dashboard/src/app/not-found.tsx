import { Button } from '@commerceos/ui';
import Link from 'next/link';
import { Logo } from '@/components/logo';

export default function NotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <Logo withWordmark={false} />
      <h1 className="text-xl font-semibold">Page not found</h1>
      <p className="max-w-sm text-[13px] text-muted-foreground">
        This page doesn’t exist, or you don’t have access to this workspace.
      </p>
      <Button asChild variant="secondary"><Link href="/">Go to your workspaces</Link></Button>
    </main>
  );
}
