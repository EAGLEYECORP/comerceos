/**
 * A small durable step runner. A job is a fixed list of named steps; each
 * step's output is persisted as soon as it finishes, so a job that dies (deploy,
 * crash, timeout) resumes from the first unfinished step with the same inputs.
 * Steps must be idempotent at their side effects (they may run again if the
 * process dies after the side effect but before the output is saved).
 */
export type StepStatus = 'pending' | 'running' | 'done' | 'skipped' | 'failed';
export type ProgressItem = { step: string; label: string; status: StepStatus; note?: string };

export type StepResult = { output: unknown; note?: string; skipped?: boolean };
export type Step<C> = {
  id: string;
  label: string;
  run: (ctx: C, outputs: Record<string, unknown>) => Promise<StepResult>;
};

export interface JobStore {
  /** Raw saved state: one entry per finished step, as written by saveStep. */
  loadState(): Promise<Record<string, unknown>>;
  /** Persist one step's entry ({ output, note, skipped }) together with the progress list. */
  saveStep(stepId: string, output: unknown, progress: ProgressItem[]): Promise<void>;
  saveProgress(progress: ProgressItem[]): Promise<void>;
  heartbeat(): Promise<void>;
  complete(result: unknown, progress: ProgressItem[]): Promise<void>;
  fail(error: string, progress: ProgressItem[]): Promise<void>;
}

export type RunOutcome = { ok: true; result: unknown } | { ok: false; error: string };

export async function runSteps<C>(args: {
  steps: Step<C>[];
  ctx: C;
  store: JobStore;
  result: (outputs: Record<string, unknown>) => unknown;
  heartbeatMs?: number;
  /** Test hook: called before each step runs. */
  beforeStep?: (id: string) => void | Promise<void>;
}): Promise<RunOutcome> {
  const { steps, ctx, store } = args;
  const outputs = unpackState(await store.loadState());
  const progress: ProgressItem[] = steps.map((s) => ({ step: s.id, label: s.label, status: s.id in outputs ? 'done' : 'pending' }));
  // Keep notes from the previous attempt for finished steps.
  for (const p of progress) {
    const saved = outputs[`${p.step}:meta`] as { note?: string; skipped?: boolean } | undefined;
    if (saved?.note) p.note = saved.note;
    if (saved?.skipped) p.status = 'skipped';
  }

  const timer = setInterval(() => void store.heartbeat().catch(() => undefined), args.heartbeatMs ?? 10_000);
  try {
    for (const [i, step] of steps.entries()) {
      if (step.id in outputs) continue;
      progress[i] = { ...progress[i]!, status: 'running' };
      await store.saveProgress(progress);
      await args.beforeStep?.(step.id);
      let res: StepResult;
      try {
        res = await step.run(ctx, outputs);
      } catch (e) {
        const message = e instanceof Error ? e.message : String(e);
        progress[i] = { ...progress[i]!, status: 'failed', note: message };
        await store.fail(message, progress);
        return { ok: false, error: message };
      }
      outputs[step.id] = res.output ?? null;
      progress[i] = { ...progress[i]!, status: res.skipped ? 'skipped' : 'done', note: res.note };
      await store.saveStep(step.id, { output: res.output ?? null, note: res.note, skipped: res.skipped }, progress);
    }
    const result = args.result(outputs);
    await store.complete(result, progress);
    return { ok: true, result };
  } finally {
    clearInterval(timer);
  }
}

/** Unpacks state saved by saveStep ({ output, note, skipped } per step) into plain outputs. */
export function unpackState(raw: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(raw ?? {})) {
    const entry = v as { output?: unknown; note?: string; skipped?: boolean } | null;
    out[k] = entry?.output ?? null;
    if (entry?.note || entry?.skipped) out[`${k}:meta`] = { note: entry.note, skipped: entry.skipped };
  }
  return out;
}
