'use server';

import { isValidSlug } from '@commerceos/auth';
import type { Json } from '@commerceos/db/types';
import {
  briefSchema, directionTheme, FAMILIES, familyFor, plannedProgress, presetDirection, siteBrand,
  type Direction, type ProgressItem,
} from '@commerceos/generator';
import { after } from 'next/server';
import { z } from 'zod';
import { runAiAction } from '@/lib/ai';
import { runGenerationJob } from '@/lib/generation';
import { createClient } from '@/lib/supabase/server';
import { getWorkspace, hasPermission } from '@/lib/workspace';

const directionsInput = z.object({
  businessName: z.string().trim().min(2).max(80),
  niche: z.string().trim().min(2).max(80),
  nicheLabel: z.string().trim().max(80),
  description: z.string().trim().max(600),
  businessType: z.enum(['ecommerce', 'services', 'hybrid']),
  language: z.string().min(2).max(5),
  shuffle: z.number().int().min(0).max(50).default(0),
});

export type DirectionsResult = { ok: true; directions: Direction[]; note?: string } | { ok: false; error: string };

/** Three looks for step 2: AI directions when available, otherwise the family's presets (always works). */
export async function suggestDirections(ws: string, raw: z.input<typeof directionsInput>): Promise<DirectionsResult> {
  const parsed = directionsInput.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Tell us your business name and what you sell first.' };
  const d = parsed.data;
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) return { ok: false, error: 'You don’t have permission to create the website.' };
  const family = FAMILIES[familyFor(d.niche, d.businessType)];
  const presets = [0, 1, 2].map((i) => presetDirection(family, i));

  const res = await runAiAction(
    workspace,
    siteBrand,
    { businessName: d.businessName, nicheLabel: d.nicheLabel || d.niche, description: d.description, currency: workspace.currency },
    { regenerate: d.shuffle > 0, brand: { businessName: d.businessName, niche: d.nicheLabel || d.niche, language: d.language } },
  );
  if (!res.ok) return { ok: true, directions: presets, note: res.code === 'not_configured' ? undefined : res.error };
  const directions: Direction[] = res.output.directions.map((o, i) => ({
    id: `ai-${i}`, name: o.name, tagline: o.tagline, theme: directionTheme(o), voice: { tone: o.tone, audience: o.audience }, source: 'ai',
  }));
  return { ok: true, directions };
}

export type StartResult = { ok: true; jobId: string } | { ok: false; error: string };

export async function startGeneration(ws: string, raw: unknown): Promise<StartResult> {
  const parsed = briefSchema.safeParse(raw);
  if (!parsed.success) return { ok: false, error: 'Some answers are missing. Go back and check each step.' };
  const brief = parsed.data;
  if (!isValidSlug(brief.subdomain)) return { ok: false, error: 'Use 3–40 lowercase letters, numbers or hyphens for the store address.' };
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) return { ok: false, error: 'You don’t have permission to create the website.' };
  const supabase = await createClient();

  const [{ data: site }, { data: running }] = await Promise.all([
    supabase.from('sites').select('id').eq('workspace_id', workspace.id).maybeSingle(),
    supabase.from('jobs').select('id').eq('workspace_id', workspace.id).eq('kind', 'site.generate').in('status', ['queued', 'running']).limit(1).maybeSingle(),
  ]);
  if (running) return { ok: true, jobId: running.id };
  if (site) return { ok: false, error: 'This workspace already has a website. Open it from the Website page.' };

  const { data: auth } = await supabase.auth.getUser();
  const { data: job, error } = await supabase
    .from('jobs')
    .insert({ workspace_id: workspace.id, kind: 'site.generate', input: brief as unknown as Json, progress: plannedProgress(brief) as unknown as Json, created_by: auth.user?.id ?? null })
    .select('id')
    .single();
  if (error || !job) return { ok: false, error: 'Couldn’t start generating. Please try again.' };

  // Runs after the response is sent; the wizard polls getJob for progress.
  after(() => runGenerationJob(supabase, job.id));
  return { ok: true, jobId: job.id };
}

export type JobView = {
  status: 'queued' | 'running' | 'completed' | 'failed';
  progress: ProgressItem[];
  siteId: string | null;
  homePageId: string | null;
  error: string | null;
  stale: boolean;
};

export async function getJob(ws: string, jobId: string): Promise<JobView | null> {
  const workspace = await getWorkspace(ws);
  const supabase = await createClient();
  const { data: job } = await supabase.from('jobs').select('status, progress, result, error').eq('id', jobId).eq('workspace_id', workspace.id).maybeSingle();
  if (!job) return null;
  const siteId = (job.result as { siteId?: string } | null)?.siteId ?? null;
  let homePageId: string | null = null;
  if (siteId) {
    const { data: home } = await supabase.from('pages').select('id').eq('site_id', siteId).eq('path', '/').maybeSingle();
    homePageId = home?.id ?? null;
  }
  const { data: stale } = job.status === 'running' ? await supabase.rpc('job_is_stale', { p_job: jobId }) : { data: false };
  return { status: job.status, progress: (job.progress ?? []) as ProgressItem[], siteId, homePageId, error: job.error, stale: !!stale };
}

/** Restarts a job whose runner died (stale heartbeat) or retries a failed one, from its last finished step. */
export async function resumeGeneration(ws: string, jobId: string): Promise<{ ok: boolean }> {
  const workspace = await getWorkspace(ws);
  if (!hasPermission(workspace, 'site.write')) return { ok: false };
  const supabase = await createClient();
  const { data: job } = await supabase.from('jobs').select('status').eq('id', jobId).eq('workspace_id', workspace.id).maybeSingle();
  if (!job || job.status === 'completed') return { ok: false };
  if (job.status === 'failed') await supabase.from('jobs').update({ status: 'queued', error: null, attempts: 0, finished_at: null }).eq('id', jobId);
  after(() => runGenerationJob(supabase, jobId));
  return { ok: true };
}

/** Store address check for step 1 (another tenant's site is invisible under RLS, so ask the storefront schema). */
export async function checkSubdomain(subdomain: string): Promise<{ ok: boolean; error?: string }> {
  if (!isValidSlug(subdomain)) return { ok: false, error: 'Use 3–40 lowercase letters, numbers or hyphens.' };
  const supabase = await createClient();
  const { data } = await supabase.rpc('subdomain_available', { p_subdomain: subdomain });
  return data === false ? { ok: false, error: 'That address is taken. Try another.' } : { ok: true };
}
