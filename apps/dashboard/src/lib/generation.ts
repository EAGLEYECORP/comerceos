import 'server-only';
import { slugify } from '@commerceos/auth';
import { currencyDecimals } from '@commerceos/commerce';
import type { Json, SaveProductPayload } from '@commerceos/db/types';
import { briefSchema, runGeneration, SubdomainTakenError, type Brief, type GeneratorDeps, type JobStore, type ProgressItem, type ProductSeed } from '@commerceos/generator';
import { runAiTask } from './ai';
import { createClient } from './supabase/server';

type Supabase = Awaited<ReturnType<typeof createClient>>;

/**
 * Site generation runs as a durable job (supabase `jobs` table): every step's
 * output is saved as it finishes and the runner heartbeats. If the process
 * dies, the wizard notices the stale heartbeat and calls resumeGeneration,
 * which claims the job again and continues from the first unfinished step.
 * The runner acts as the signed-in user, so RLS and permissions apply.
 */
function jobStore(supabase: Supabase, jobId: string, initial: Record<string, unknown>): JobStore {
  const state = { ...initial };
  const update = async (patch: Record<string, unknown>) => {
    const { error } = await supabase.from('jobs').update(patch as never).eq('id', jobId);
    if (error) throw new Error(`job update failed: ${error.message}`);
  };
  return {
    loadState: async () => state,
    async saveStep(stepId, entry, progress) {
      state[stepId] = entry;
      await update({ state: state as Json, progress: progress as unknown as Json, heartbeat_at: new Date().toISOString() });
    },
    saveProgress: (progress) => update({ progress: progress as unknown as Json, heartbeat_at: new Date().toISOString() }),
    heartbeat: () => update({ heartbeat_at: new Date().toISOString() }),
    complete: (result, progress) => update({ status: 'completed', result: result as Json, progress: progress as unknown as Json, finished_at: new Date().toISOString() }),
    fail: (error, progress) => update({ status: 'failed', error: error.slice(0, 500), progress: progress as unknown as Json, finished_at: new Date().toISOString() }),
  };
}

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function generatorDeps(supabase: Supabase, workspaceId: string, brief: Brief): GeneratorDeps {
  const brand = { businessName: brief.businessName, niche: brief.nicheLabel || brief.niche, language: brief.language, tone: brief.direction?.voice.tone || null, audience: brief.direction?.voice.audience || null };
  return {
    async ai(task, input) {
      const res = await runAiTask(supabase, workspaceId, brand, task, input);
      return res.ok ? { ok: true, output: res.output } : { ok: false, error: res.error, code: res.code };
    },
    async findSite() {
      const { data } = await supabase.from('sites').select('id').eq('workspace_id', workspaceId).maybeSingle();
      return data;
    },
    async createSite({ name, subdomain, theme, pages }) {
      const { data, error } = await supabase.rpc('create_site', {
        p_workspace: workspaceId, p_name: name, p_subdomain: subdomain, p_theme: theme as unknown as Json, p_pages: pages as unknown as Json,
      });
      if (error?.code === '23505' && !/already has a website/.test(error.message)) throw new SubdomainTakenError();
      if (error || !data) throw new Error(error?.message ?? 'Couldn’t create the site');
      return data;
    },
    async saveProducts(products: ProductSeed[]) {
      const { data: existing } = await supabase.from('products').select('handle').eq('workspace_id', workspaceId);
      const taken = new Set((existing ?? []).map((p) => p.handle));
      const factor = 10 ** currencyDecimals(brief.currency);
      const ids: string[] = [];
      for (const p of products) {
        const handle = slugify(p.title).slice(0, 80) || 'product';
        if (taken.has(handle)) continue; // created by an earlier attempt of this job
        const kind = p.kind ?? 'physical';
        const payload: SaveProductPayload = {
          title: p.title, handle, handle_auto: false, status: 'active', kind,
          description_html: `<p>${escapeHtml(p.description)}</p>`, bullets: p.bullets, vendor: null, product_type: p.productType || null,
          tags: [...p.tags, 'sample'], options: [], seo: {},
          variants: [{ title: 'Default', sku: null, option_values: {}, price: Math.round(p.price * factor), compare_at_price: null, track_inventory: kind === 'physical', on_hand: kind === 'physical' ? 20 : null }],
          media: [], collection_ids: [],
        };
        const { data: id, error } = await supabase.rpc('save_product', { p_workspace: workspaceId, p_product: payload });
        if (error || !id) throw new Error(`Couldn’t add "${p.title}": ${error?.message}`);
        ids.push(id);
        taken.add(handle);
      }
      if (ids.length) {
        const { error } = await supabase.from('products').update({ is_sample: true }).in('id', ids);
        if (error) throw new Error(error.message);
      }
      return ids.length;
    },
    async saveBrand({ tagline, tone, audience, theme, niche }) {
      const { error } = await supabase.rpc('apply_brand', {
        p_workspace: workspaceId, p_tagline: tagline, p_voice: { tone, audience } as Json,
        p_colors: theme.colors as unknown as Json, p_fonts: theme.fonts as unknown as Json, p_niche: niche,
      });
      if (error) throw new Error(error.message);
    },
  };
}

/** Claims the job (if nobody else is running it) and runs it to the end. Safe to call repeatedly. */
export async function runGenerationJob(supabase: Supabase, jobId: string): Promise<void> {
  const { data: claimed, error } = await supabase.rpc('claim_job', { p_job: jobId });
  const job = claimed?.[0];
  if (error || !job) return; // someone else is running it, or it's finished
  const parsed = briefSchema.safeParse(job.input);
  const store = jobStore(supabase, jobId, (job.state ?? {}) as Record<string, unknown>);
  if (!parsed.success) {
    await store.fail('The job input is invalid. Start again from the wizard.', (job.progress ?? []) as ProgressItem[]);
    return;
  }
  try {
    await runGeneration({ brief: parsed.data, deps: generatorDeps(supabase, job.workspace_id, parsed.data), store, heartbeatMs: 5_000 });
  } catch (e) {
    console.error('[generation] job crashed', jobId, e);
    await store.fail(e instanceof Error ? e.message : String(e), (job.progress ?? []) as ProgressItem[]).catch(() => undefined);
  }
}
