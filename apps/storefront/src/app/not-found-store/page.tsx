import type { Metadata } from 'next';

export const metadata: Metadata = { title: 'Store not found', robots: { index: false } };

export default function StoreNotFound() {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-2 px-4 text-center">
      <h1 className="text-xl font-semibold">Store not found</h1>
      <p className="max-w-sm text-sm text-zinc-500">
        There’s no published store at this address. If this is your domain, check its setup in your CommerceOS dashboard.
      </p>
    </main>
  );
}
