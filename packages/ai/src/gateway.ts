import { aiInvalidOutput, AiError } from './errors';
import { hashInput } from './hash';
import { costUsdMicros, routeFor } from './router';
import type { BrandContext, MeteringStore, Provider, TaskDefinition } from './types';

export type RunResult<O> = { generationId: string; output: O; cached: boolean; credits: number };

const MAX_TOKENS = 16_000;

/**
 * Runs one AI task end to end:
 * validate input → cache lookup → reserve credits → call the model →
 * check output (one repair attempt) → finalise → settle (refund on any failure).
 */
export async function runTask<I, O>(args: {
  task: TaskDefinition<I, O>;
  input: I;
  workspaceId: string;
  brand: BrandContext;
  store: MeteringStore;
  provider: Provider;
  entity?: { type: string; id: string };
  skipCache?: boolean;
}): Promise<RunResult<O>> {
  const { task, workspaceId, brand, store, provider } = args;
  const input = task.input.parse(args.input);
  const inputHash = hashInput(task.id, task.version, input, brand);

  if (!args.skipCache) {
    const hit = await store.cacheLookup({ workspaceId, task: task.id, inputHash, version: task.version });
    if (hit) {
      const parsed = task.output.safeParse(hit.output);
      if (parsed.success) return { generationId: hit.generationId, output: parsed.data, cached: true, credits: 0 };
    }
  }

  const generationId = await store.reserve({
    workspaceId,
    task: task.id,
    module: task.module,
    credits: task.credits,
    input,
    inputHash,
    entityType: args.entity?.type,
    entityId: args.entity?.id,
  });

  const route = routeFor(task.id);
  const started = Date.now();
  let inputTokens = 0;
  let outputTokens = 0;
  let servedModel = route.model;

  try {
    const base = task.prompt(input, brand);
    let output: O | undefined;
    let problems: string[] = [];

    for (let attempt = 0; attempt < 2; attempt++) {
      const content =
        attempt === 0
          ? base.content
          : [
              ...base.content,
              {
                type: 'text' as const,
                text: `Your previous answer was:\n${JSON.stringify(output)}\n\nFix these problems and return the full corrected answer:\n- ${problems.join('\n- ')}`,
              },
            ];
      const res = await provider.generate({
        model: route.model,
        system: base.system,
        content,
        schema: task.output,
        effort: route.effort ?? task.effort,
        maxTokens: MAX_TOKENS,
      });
      inputTokens += res.inputTokens;
      outputTokens += res.outputTokens;
      servedModel = res.model;

      const parsed = task.output.safeParse(res.output);
      if (!parsed.success) throw aiInvalidOutput(`schema: ${parsed.error.message}`);
      output = parsed.data;
      problems = task.check?.(output, input, brand) ?? [];
      if (problems.length === 0) break;
    }
    if (problems.length > 0) throw aiInvalidOutput(`still failing checks after repair: ${problems.join(' | ')}`);

    const final = task.finalize ? task.finalize(output as O) : (output as O);
    await store.settle({
      generationId,
      success: true,
      credits: task.credits,
      provider: provider.id,
      model: servedModel,
      version: task.version,
      output: final,
      inputTokens,
      outputTokens,
      costUsdMicros: costUsdMicros(servedModel, inputTokens, outputTokens),
      latencyMs: Date.now() - started,
    });
    return { generationId, output: final, cached: false, credits: task.credits };
  } catch (e) {
    await store
      .settle({
        generationId,
        success: false,
        credits: 0,
        provider: provider.id,
        model: servedModel,
        version: task.version,
        error: e instanceof Error ? e.message : String(e),
        inputTokens,
        outputTokens,
        costUsdMicros: costUsdMicros(servedModel, inputTokens, outputTokens),
        latencyMs: Date.now() - started,
      })
      .catch((settleError) => console.error('[ai] failed to settle failed generation', generationId, settleError));
    if (e instanceof AiError) throw e;
    throw new AiError(e instanceof Error ? e.message : String(e), 'Something went wrong while generating. No credits were charged.', 'failed');
  }
}
