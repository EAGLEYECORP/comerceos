import type { Effort } from './types';

/**
 * Task → model routing. All tasks use Claude Opus 5.5 today; route individual
 * tasks elsewhere here (by id prefix) without touching feature code.
 */
export const DEFAULT_MODEL = 'claude-opus-5-5';

export type Route = { provider: 'anthropic'; model: string; effort?: Effort };

const ROUTES: { match: (task: string) => boolean; route: Route }[] = [];

export function routeFor(task: string): Route {
  return ROUTES.find((r) => r.match(task))?.route ?? { provider: 'anthropic', model: DEFAULT_MODEL };
}

/** USD per million tokens (input, output); used for cost telemetry, not billing. */
const PRICING: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-opus-5': [5, 25],
  'claude-opus-4-8': [5, 25],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};

export function costUsdMicros(model: string, inputTokens: number, outputTokens: number): number | undefined {
  const p = PRICING[model];
  if (!p) return undefined;
  return Math.round(inputTokens * p[0] + outputTokens * p[1]); // $/MTok == micro-dollars per token
}
