import { PageHeader } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { ShippingEditor, TaxesEditor } from '@/components/settings/shipping-editor';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

export const metadata: Metadata = { title: 'Shipping & taxes' };

export default async function ShippingSettings({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const canEdit = hasPermission(workspace, 'settings.write');
  const supabase = await createClient();
  const [zones, rates, taxes, w] = await Promise.all([
    supabase.from('shipping_zones').select('*').eq('workspace_id', workspace.id).order('name'),
    supabase.from('shipping_rates').select('*').eq('workspace_id', workspace.id).order('price'),
    supabase.from('tax_rates').select('*').eq('workspace_id', workspace.id).order('priority'),
    supabase.from('workspaces').select('country').eq('id', workspace.id).single(),
  ]);
  const initialZones = (zones.data ?? []).map((z) => ({
    id: z.id, name: z.name, countries: z.countries.map((c) => c.trim()),
    rates: (rates.data ?? []).filter((r) => r.zone_id === z.id).map((r) => ({ name: r.name, price: r.price, min_subtotal: r.min_subtotal, delivery_estimate: r.delivery_estimate })),
  }));

  return (
    <>
      <Link href={`/w/${ws}/settings`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden /> Settings</Link>
      <PageHeader title="Shipping & taxes" description="Where you deliver, what it costs, and the taxes added at checkout." />
      <div className="grid max-w-3xl gap-4">
        <ShippingEditor ws={ws} initial={initialZones} currency={workspace.currency} locale={workspace.locale} homeCountry={w.data?.country?.trim() ?? null} canEdit={canEdit} />
        <TaxesEditor ws={ws} initial={(taxes.data ?? []).map((t) => ({ name: t.name, country: t.country?.trim() ?? null, rate_bps: t.rate_bps, applies_to: t.applies_to, is_inclusive: t.is_inclusive }))}
          locale={workspace.locale} homeCountry={w.data?.country?.trim() ?? null} canEdit={canEdit} />
      </div>
    </>
  );
}
