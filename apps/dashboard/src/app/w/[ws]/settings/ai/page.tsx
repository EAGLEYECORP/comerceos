import type { BrandVoice } from '@commerceos/db/types';
import { Card, CardContent, Field, Input, PageHeader, Select, Textarea } from '@commerceos/ui';
import { ChevronLeft } from 'lucide-react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';
import { saveAiSettings } from '../actions';
import { SettingsForm } from '../settings-form';

export const metadata: Metadata = { title: 'AI settings' };

const LANGUAGES = [['en', 'English'], ['fr', 'French'], ['es', 'Spanish'], ['de', 'German'], ['it', 'Italian'], ['pt', 'Portuguese'], ['nl', 'Dutch'], ['ar', 'Arabic']];

export default async function AiSettings({ params }: { params: Promise<{ ws: string }> }) {
  const { ws } = await params;
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data } = await supabase.from('brand_kits').select('voice').eq('workspace_id', workspace.id).limit(1).maybeSingle();
  const voice = (data?.voice ?? {}) as BrandVoice;
  const canEdit = hasPermission(workspace, 'settings.write') && hasPermission(workspace, 'site.write');

  return (
    <>
      <Link href={`/w/${ws}/settings`} className="mb-3 inline-flex items-center gap-1 text-[13px] text-muted-foreground hover:text-foreground"><ChevronLeft className="size-4" aria-hidden /> Settings</Link>
      <PageHeader title="AI" description="How AI writes for your brand. Applies to every generation." />
      <div className="grid max-w-2xl gap-6">
        <Card>
          <CardContent className="p-6">
            <SettingsForm action={saveAiSettings} ws={ws} canEdit={canEdit}>
              <Field label="Content language" htmlFor="language" hint="AI writes product copy in this language.">
                <Select id="language" name="language" defaultValue={LANGUAGES.some(([c]) => c === workspace.locale) ? workspace.locale : 'en'}>
                  {LANGUAGES.map(([c, n]) => <option key={c} value={c}>{n}</option>)}
                </Select>
              </Field>
              <Field label="Brand voice" htmlFor="tone" hint="e.g. “Warm and expert, short sentences, no hype”.">
                <Textarea id="tone" name="tone" rows={2} defaultValue={voice.tone ?? ''} />
              </Field>
              <Field label="Audience" htmlFor="audience" hint="Who you sell to, e.g. “busy parents who care about natural ingredients”.">
                <Input id="audience" name="audience" defaultValue={voice.audience ?? ''} />
              </Field>
              <Field label="Words to avoid" htmlFor="banned_words" hint="Separate with commas. AI rewrites anything that uses them.">
                <Input id="banned_words" name="banned_words" defaultValue={(voice.banned_words ?? []).join(', ')} placeholder="cheap, best ever" />
              </Field>
            </SettingsForm>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="grid gap-1 p-6 text-[13px]">
            <p className="font-medium">Credits</p>
            <p className="text-muted-foreground">
              <span className="font-mono text-foreground">{workspace.aiCredits.toLocaleString()}</span> credits left. Generating all product content uses 8 credits, a single field 1–2, alt text 1.
              Repeating an identical request within 7 days is free, and failed generations are always refunded.
            </p>
          </CardContent>
        </Card>
      </div>
    </>
  );
}
