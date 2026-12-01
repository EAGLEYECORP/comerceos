import { Button, cn, EmptyState, Input, PageHeader } from '@commerceos/ui';
import { Plus, Search, Tag } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ProductsTable } from '@/components/products/products-table';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Products' };

const PAGE_SIZE = 50;
const TABS = [
  { key: '', label: 'All' },
  { key: 'active', label: 'Active' },
  { key: 'draft', label: 'Draft' },
  { key: 'archived', label: 'Archived' },
  { key: 'low', label: 'Low stock' },
];

type SP = { q?: string; status?: string; page?: string; sort?: string };

export default async function ProductsPage({ params, searchParams }: { params: Promise<{ ws: string }>; searchParams: Promise<SP> }) {
  const [{ ws }, sp] = await Promise.all([params, searchParams]);
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'catalog.write');
  const page = Math.max(1, Number.parseInt(sp.page ?? '1', 10) || 1);
  const tab = TABS.some((t) => t.key === sp.status) ? sp.status ?? '' : '';
  const sort = ['updated_desc', 'created_desc', 'title_asc'].includes(sp.sort ?? '') ? sp.sort! : 'updated_desc';

  const supabase = await createClient();
  const { data: rows, error } = await supabase.rpc('list_products', {
    p_workspace: workspace.id,
    p_query: sp.q?.trim() || null,
    p_status: tab && tab !== 'low' ? tab : null,
    p_stock: tab === 'low' ? 'low' : null,
    p_sort: sort,
    p_limit: PAGE_SIZE,
    p_offset: (page - 1) * PAGE_SIZE,
  });
  if (error) throw new Error(`list_products failed: ${error.message}`);
  const total = rows?.[0]?.total_count ?? 0;
  const href = (patch: Partial<SP>) => {
    const q = new URLSearchParams(Object.entries({ q: sp.q, status: tab, sort: sort === 'updated_desc' ? '' : sort, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/w/${ws}/products${q.size ? `?${q}` : ''}`;
  };
  const filtered = !!(sp.q || tab);

  return (
    <>
      <PageHeader
        title="Products"
        actions={
          <>
            <Button asChild variant="secondary"><Link href={`/w/${ws}/products/collections`}>Collections</Link></Button>
            {canEdit && <Button asChild><Link href={`/w/${ws}/products/new`}><Plus /> Add product</Link></Button>}
          </>
        }
      />

      {!filtered && total === 0 ? (
        <EmptyState
          icon={<Tag />}
          title="Add your first product"
          description="Add products with photos, variants and stock. AI can write the title, description, SEO and marketing copy for you. Bulk import from CSV or Shopify arrives in Sprint 7."
          action={canEdit && <Button asChild><Link href={`/w/${ws}/products/new`}><Plus /> Add product</Link></Button>}
        />
      ) : (
        <div className="grid gap-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <nav aria-label="Filter products" className="flex gap-1 overflow-x-auto">
              {TABS.map((t) => (
                <Link
                  key={t.key}
                  href={href({ status: t.key, page: '' })}
                  aria-current={tab === t.key ? 'page' : undefined}
                  className={cn('rounded-control px-2.5 py-1.5 text-[13px] font-medium whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground', tab === t.key && 'bg-muted text-foreground')}
                >
                  {t.label}
                </Link>
              ))}
            </nav>
            <form role="search" className="flex w-full flex-wrap items-center gap-2 sm:w-auto" action={`/w/${ws}/products`}>
              {tab && <input type="hidden" name="status" value={tab} />}
              <div className="relative min-w-40 flex-1 sm:flex-none">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
                <Input name="q" defaultValue={sp.q} placeholder="Search title or SKU" aria-label="Search products" className="h-8 w-full pl-8 sm:w-56" />
              </div>
              <select name="sort" defaultValue={sort} aria-label="Sort products" className="h-8 rounded-control border border-input bg-surface-raised px-2 text-[13px]">
                <option value="updated_desc">Recently updated</option>
                <option value="created_desc">Newest</option>
                <option value="title_asc">Title A–Z</option>
              </select>
              <Button type="submit" size="sm" variant="secondary">Apply</Button>
            </form>
          </div>

          {rows && rows.length > 0 ? (
            <ProductsTable ws={ws} rows={rows} currency={workspace.currency} canEdit={canEdit} />
          ) : (
            <EmptyState icon={<Search />} title="No products match" description="Try a different search or filter." action={<Button asChild variant="secondary"><Link href={`/w/${ws}/products`}>Clear filters</Link></Button>} />
          )}

          {total > PAGE_SIZE && (
            <div className="flex items-center justify-between text-[13px] text-muted-foreground">
              <span>{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}</span>
              <div className="flex gap-2">
                {page > 1 && <Button asChild size="sm" variant="secondary"><Link href={href({ page: String(page - 1) })}>Previous</Link></Button>}
                {page * PAGE_SIZE < total && <Button asChild size="sm" variant="secondary"><Link href={href({ page: String(page + 1) })}>Next</Link></Button>}
              </div>
            </div>
          )}
        </div>
      )}
    </>
  );
}
