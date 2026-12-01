import { createHash } from 'node:crypto';

/** Key-order-independent JSON, so equal inputs always hash the same. */
export function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
}

export function hashInput(task: string, version: string, input: unknown, context: unknown): string {
  return createHash('sha256').update(`${task}\n${version}\n${stableStringify(input)}\n${stableStringify(context)}`).digest('hex');
}
