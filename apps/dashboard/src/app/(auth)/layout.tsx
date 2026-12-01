import Link from 'next/link';
import { Logo } from '@/components/logo';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex min-h-dvh flex-col bg-surface">
      <header className="px-6 py-5">
        <Link href="/" aria-label="CommerceOS home"><Logo /></Link>
      </header>
      <div className="flex flex-1 items-start justify-center px-4 pt-[8vh] pb-16">
        <div className="w-full max-w-[380px]">{children}</div>
      </div>
    </main>
  );
}
