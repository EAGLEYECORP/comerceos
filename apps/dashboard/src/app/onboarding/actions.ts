'use server';

import { isValidSlug } from '@commerceos/auth';
import { redirect } from 'next/navigation';
import { z } from 'zod';
import { friendlyError, type ActionState } from '@/lib/errors';
import { createClient } from '@/lib/supabase/server';

const schema = z.object({
  name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80),
  slug: z.string().trim().toLowerCase().refine(isValidSlug, 'Use 3–40 lowercase letters, numbers or hyphens.'),
  businessType: z.enum(['ecommerce', 'services', 'hybrid']),
  country: z.string().regex(/^[A-Z]{2}$/).optional().or(z.literal('').transform(() => undefined)),
  currency: z.string().regex(/^[A-Z]{3}$/, 'Choose a currency.'),
  timezone: z.string().max(64).optional(),
});

export async function createWorkspace(_: ActionState, form: FormData): Promise<ActionState> {
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success) return { error: parsed.error.issues[0]?.message };
  const d = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.rpc('create_workspace', {
    p_name: d.name,
    p_slug: d.slug,
    p_business_type: d.businessType,
    p_country: d.country ?? null,
    p_currency: d.currency,
    p_timezone: d.timezone || 'UTC',
  });
  if (error || !data) return { error: friendlyError(error) };
  redirect(`/w/${data.slug}/launch`); // first stop: the website generator
}
