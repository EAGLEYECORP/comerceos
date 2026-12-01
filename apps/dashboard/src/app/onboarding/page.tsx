import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/logo';
import { requireUser } from '@/lib/session';
import { getMyWorkspaces } from '@/lib/workspace';
import { WorkspaceForm } from './workspace-form';

export const metadata: Metadata = { title: 'Create your workspace' };

export default async function OnboardingPage() {
  await requireUser('/onboarding');
  const existing = await getMyWorkspaces();
  return (
    <main className="flex min-h-dvh flex-col bg-surface">
      <header className="flex items-center justify-between px-6 py-5">
        <Logo />
        {existing[0] && (
          <Link href={`/w/${existing[0].slug}`} className="text-[13px] text-muted-foreground hover:text-foreground">
            Back to {existing[0].name}
          </Link>
        )}
      </header>
      <div className="flex flex-1 justify-center px-4 pt-[6vh] pb-16">
        <div className="w-full max-w-[520px]">
          <p className="text-[13px] font-medium text-accent">Step 1 of 4</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Tell us about your business</h1>
          <p className="mt-1 mb-8 text-[13px] text-muted-foreground">
            This sets up your workspace. Next, we’ll generate your brand, website and first products.
          </p>
          <WorkspaceForm />
        </div>
      </div>
    </main>
  );
}
