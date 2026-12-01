'use server';

// Mutations return a result and the client calls router.refresh() on success (or the action
// redirects). Every workspace page is dynamic, so there is no cache to revalidate. See the note
// in app/w/[ws]/layout.tsx about loading.tsx.

import { z } from 'zod';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace } from '@/lib/workspace';

const general = z.object({
  ws: z.string(),
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  niche: z.string().trim().max(80).optional(),
  timezone: z.string().max(64).refine((tz) => { try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true; } catch { return false; } }, 'Unknown timezone.'),
  legal_name: z.string().trim().max(200).optional(),
  tax_id: z.string().trim().max(60).optional(),
  registration_number: z.string().trim().max(60).optional(),
  address: z.string().trim().max(500).optional(),
});

export async function saveGeneral(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = general.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const workspace = await getWorkspace(d.ws);
  const supabase = await createClient();
  const { error, count } = await supabase
    .from('workspaces')
    .update(
      {
        name: d.name,
        niche: d.niche || null,
        timezone: d.timezone,
        legal_info: { legal_name: d.legal_name || null, tax_id: d.tax_id || null, registration_number: d.registration_number || null, address: d.address || null },
      },
      { count: 'exact' },
    )
    .eq('id', workspace.id);
  if (error || !count) return { error: friendlyError(error, 'You don’t have permission to change these settings.') };
  return { ok: true, message: 'Settings saved' };
}

const ai = z.object({
  ws: z.string(),
  language: z.enum(['en', 'fr', 'es', 'de', 'it', 'pt', 'nl', 'ar']),
  tone: z.string().trim().max(300).optional(),
  audience: z.string().trim().max(300).optional(),
  banned_words: z.string().max(1000).optional(),
});

export async function saveAiSettings(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = ai.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const workspace = await getWorkspace(d.ws);
  const supabase = await createClient();
  const banned = [...new Set((d.banned_words ?? '').split(/[,\n]/).map((w) => w.trim()).filter(Boolean))].slice(0, 50);
  const [{ error: wsErr, count }, { error: bkErr }] = await Promise.all([
    supabase.from('workspaces').update({ default_locale: d.language }, { count: 'exact' }).eq('id', workspace.id),
    supabase.from('brand_kits').update({ voice: { tone: d.tone || undefined, audience: d.audience || undefined, banned_words: banned } }).eq('workspace_id', workspace.id),
  ]);
  if (wsErr || bkErr || !count) return { error: friendlyError(wsErr ?? bkErr, 'You don’t have permission to change these settings.') };
  return { ok: true, message: 'AI settings saved' };
}
