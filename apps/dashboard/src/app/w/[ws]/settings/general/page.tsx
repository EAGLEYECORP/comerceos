import { Card, CardContent, CardDescription, CardHeader, CardTitle, Field, Input, PageHeader, Textarea } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';
import { saveGeneral } from '../actions';
import { SettingsForm } from '../settings-form';

export const metadata: Metadata = { title: 'General settings' };

type Legal = { legal_name?: string | null; tax_id?: string | null; registration_number?: string | null; address?: string | null };

export default async function GeneralSettings({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data } = await supabase.from('workspaces').select('legal_info, country').eq('id', workspace.id).single();
  const legal = (data?.legal_info ?? {}) as Legal;
  const timezones = Intl.supportedValuesOf('timeZone');

  return (
    <>
      <Link href={`/w/${ws}/settings`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden /> Settings</Link>
      <PageHeader title="General" description="Business details used across your store, invoices and AI content." />
      <Card className="max-w-2xl">
        <CardContent className="p-6">
          <SettingsForm action={saveGeneral} ws={ws} canEdit={hasPermission(workspace, 'settings.write')}>
            <Field label="Business name" htmlFor="name"><Input id="name" name="name" defaultValue={workspace.name} required /></Field>
            <Field label="What you sell" htmlFor="niche" hint="A few words, e.g. “natural skincare”. Helps AI write relevant copy.">
              <Input id="niche" name="niche" defaultValue={workspace.niche ?? ''} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Timezone" htmlFor="timezone">
                <select id="timezone" name="timezone" defaultValue={workspace.timezone} className="h-9 rounded-control border border-input bg-surface-raised px-3 text-sm">
                  {timezones.map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, ' ')}</option>)}
                </select>
              </Field>
              <Field label="Currency" htmlFor="currency" hint="Set when the workspace was created.">
                <Input id="currency" value={workspace.currency} disabled readOnly />
              </Field>
            </div>
            <CardHeader className="p-0 pt-2">
              <CardTitle>Legal details</CardTitle>
              <CardDescription>Printed on invoices (Sprint 6). Some countries require these.</CardDescription>
            </CardHeader>
            <Field label="Legal business name" htmlFor="legal_name"><Input id="legal_name" name="legal_name" defaultValue={legal.legal_name ?? ''} /></Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="VAT / tax ID" htmlFor="tax_id"><Input id="tax_id" name="tax_id" defaultValue={legal.tax_id ?? ''} /></Field>
              <Field label="Registration number" htmlFor="registration_number" hint="e.g. SIRET, company number"><Input id="registration_number" name="registration_number" defaultValue={legal.registration_number ?? ''} /></Field>
            </div>
            <Field label="Registered address" htmlFor="address"><Textarea id="address" name="address" rows={3} defaultValue={legal.address ?? ''} /></Field>
          </SettingsForm>
        </CardContent>
      </Card>
    </>
  );
}
