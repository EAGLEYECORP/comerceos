import 'server-only';
import { AiError, AnthropicProvider, runTask, type BrandContext, type MeteringStore, type TaskDefinition } from '@commerceos/ai';
import type { BrandVoice, Json } from '@commerceos/db/types';
import { createClient } from './supabase/server';
import type { WorkspaceContext } from './workspace';

let provider: AnthropicProvider | undefined;
const getProvider = () => (provider ??= new AnthropicProvider());

/** Metering via the ai_* RPCs, as the signed-in user (they check permissions). */
function supabaseStore(supabase: Awaited<ReturnType<typeof createClient>>): MeteringStore {
  return {
    async cacheLookup({ workspaceId, task, inputHash, version }) {
      const { data } = await supabase.rpc('ai_cache_lookup', { p_workspace: workspaceId, p_task: task, p_input_hash: inputHash, p_prompt_version: version });
      const row = data?.[0];
      return row ? { generationId: row.generation_id, output: row.output } : null;
    },
    async reserve(a) {
      const { data, error } = await supabase.rpc('ai_reserve', {
        p_workspace: a.workspaceId, p_task: a.task, p_module: a.module, p_credits: a.credits,
        p_input: a.input as Json, p_input_hash: a.inputHash, p_entity_type: a.entityType ?? null, p_entity_id: a.entityId ?? null,
      });
      if (error || !data) {
        if (error?.code === '54000') throw new AiError(error.message, error.message, 'insufficient_credits');
        if (error?.code === '42501') throw new AiError(error.message, 'You don’t have permission to use AI here.', 'forbidden');
        throw new AiError(error?.message ?? 'reserve failed', 'Couldn’t start the AI request. Please try again.', 'failed');
      }
      return data;
    },
    async settle(a) {
      const { error } = await supabase.rpc('ai_settle', {
        p_generation: a.generationId, p_success: a.success, p_credits: a.credits, p_provider: a.provider, p_model: a.model,
        p_prompt_version: a.version, p_output: (a.output ?? null) as Json, p_error: a.error ?? null,
        p_input_tokens: a.inputTokens ?? null, p_output_tokens: a.outputTokens ?? null,
        p_cost_usd_micros: a.costUsdMicros ?? null, p_latency_ms: a.latencyMs ?? null,
      });
      if (error) throw new Error(`ai_settle failed: ${error.message}`);
    },
  };
}

export async function brandContext(workspace: WorkspaceContext): Promise<BrandContext> {
  const supabase = await createClient();
  const { data } = await supabase.from('brand_kits').select('voice').eq('workspace_id', workspace.id).limit(1).maybeSingle();
  const voice = (data?.voice ?? {}) as BrandVoice;
  return {
    businessName: workspace.name,
    niche: workspace.niche,
    language: workspace.locale,
    tone: voice.tone || null,
    audience: voice.audience || null,
    bannedWords: voice.banned_words ?? [],
  };
}

export type AiActionResult<O> =
  | { ok: true; generationId: string; output: O; cached: boolean; credits: number }
  | { ok: false; error: string; code?: AiError['code'] };

type Supabase = Awaited<ReturnType<typeof createClient>>;

/** Runs a task with an explicit client and brand (background jobs); never throws AI errors. */
export async function runAiTask<I, O>(
  supabase: Supabase,
  workspaceId: string,
  brand: BrandContext,
  task: TaskDefinition<I, O>,
  input: I,
  opts: { entity?: { type: string; id: string }; regenerate?: boolean } = {},
): Promise<AiActionResult<O>> {
  try {
    const res = await runTask({
      task,
      input,
      workspaceId,
      brand,
      store: supabaseStore(supabase),
      provider: getProvider(),
      entity: opts.entity,
      skipCache: opts.regenerate,
    });
    return { ok: true, ...res };
  } catch (e) {
    if (e instanceof AiError) {
      if (e.code !== 'insufficient_credits' && e.code !== 'forbidden' && e.code !== 'not_configured') console.error(`[ai] ${task.id} failed: ${e.code}: ${e.message}`);
      return { ok: false, error: e.userMessage, code: e.code };
    }
    console.error(`[ai] ${task.id} failed`, e);
    return { ok: false, error: 'Something went wrong while generating. Please try again.', code: 'failed' };
  }
}

/** Runs a task for a server action as the signed-in user, with the workspace's brand voice. */
export async function runAiAction<I, O>(
  workspace: WorkspaceContext,
  task: TaskDefinition<I, O>,
  input: I,
  opts: { entity?: { type: string; id: string }; regenerate?: boolean; brand?: BrandContext } = {},
): Promise<AiActionResult<O>> {
  const supabase = await createClient();
  return runAiTask(supabase, workspace.id, opts.brand ?? (await brandContext(workspace)), task, input, opts);
}
