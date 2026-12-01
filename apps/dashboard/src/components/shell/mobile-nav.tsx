'use client';

import { can } from '@commerceos/auth';
import { cn } from '@commerceos/ui';
import { Home, MoreHorizontal, Package, Tag, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useOpenCommandMenu } from './command-menu';
import { useWorkspace } from './workspace-provider';

/** Bottom tab bar under 768px (docs/04-ui-ux.md §4.3). "More" opens the command menu. */
export function MobileNav() {
  const { workspace } = useWorkspace();
  const pathname = usePathname();
  const openCommand = useOpenCommandMenu();
  const base = `/w/${workspace.slug}`;
  const tabs = [
    { href: base, label: 'Home', icon: Home, show: true, exact: true },
    { href: `${base}/orders`, label: 'Orders', icon: Package, show: can(workspace.permissions, 'orders.read') },
    { href: `${base}/products`, label: 'Products', icon: Tag, show: can(workspace.permissions, 'catalog.read') },
    { href: `${base}/customers`, label: 'Customers', icon: Users, show: can(workspace.permissions, 'customers.read') },
  ].filter((t) => t.show);

  return (
    <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 flex h-16 border-t border-border bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden">
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link key={t.href} href={t.href} prefetch={false} aria-current={active ? 'page' : undefined} className={cn('flex flex-1 flex-col items-center justify-center gap-1 text-[11px]', active ? 'text-accent' : 'text-muted-foreground')}>
            <t.icon className="size-5" aria-hidden />
            {t.label}
          </Link>
        );
      })}
      <button type="button" onClick={openCommand} className="flex flex-1 flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground">
        <MoreHorizontal className="size-5" aria-hidden />
        More
      </button>
    </nav>
  );
}
