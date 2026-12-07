import { Button, cn, EmptyState, Input, PageHeader } from '@commerceos/ui';
import { Boxes, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';
import { InventoryTable } from './inventory-table';

export const metadata: Metadata = { title: 'Inventory' };

const FILTERS = [{ key: '', label: 'All' }, { key: 'low', label: 'Low stock' }, { key: 'out', label: 'Out of stock' }];

export default async function InventoryPage({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<{ q?: string; filter?: string }> }) {
  const [{ ws }, sp] = await Promise.all([params, searchParams]);
  const workspace = await getWorkspace(ws);
  const filter = FILTERS.some((f) => f.key === sp.filter) ? sp.filter ?? '' : '';
  const supabase = await createClient();
  const { data: rows, error } = await supabase.rpc('list_inventory', { p_workspace: workspace.id, p_query: sp.q?.trim() || null, p_filter: filter || null, p_limit: 200 });
  if (error) throw new Error(`list_inventory failed: ${error.message}`);
  const total = rows?.[0]?.total_count ?? 0;

  return (
    <>
      <PageHeader title="Inventory" description="Orders hold stock as soon as they’re placed; it leaves the shelf when the order is paid or shipped. Every change is recorded." />
      {!sp.q && !filter && total === 0 ? (
        <EmptyState icon={<Boxes />} title="No stock to track yet" description="Products with stock tracking turned on appear here." action={<Button asChild><Link href={`/w/${ws}/products/new`}>Add product</Link></Button>} />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Filter inventory" className="flex gap-1">
              {FILTERS.map((f) => (
                <Link key={f.key} href={`/w/${ws}/inventory${f.key ? `?filter=${f.key}` : ''}`} aria-current={filter === f.key ? 'page' : undefined}
                  className={cn('rounded-control px-2.5 py-1.5 text-[13px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground', filter === f.key && 'bg-muted text-foreground')}>
                  {f.label}
                </Link>
              ))}
            </nav>
            <form role="search" action={`/w/${ws}/inventory`} className="relative w-full sm:w-auto">
              {filter && <input type="hidden" name="filter" value={filter} />}
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
              <Input name="q" defaultValue={sp.q} placeholder="Search product or SKU" aria-label="Search inventory" className="h-8 w-full pl-8 sm:w-60" />
            </form>
          </div>
          {rows?.length ? (
            <InventoryTable ws={ws} rows={rows} canEdit={hasPermission(workspace, 'catalog.write')} />
          ) : (
            <EmptyState icon={<Search />} title="Nothing matches" description="Try a different search or filter." />
          )}
          {total > 200 && <p className="text-[13px] text-muted-foreground">Showing the first 200 of {total}. Search to narrow down.</p>}
        </div>
      )}
    </>
  );
}
