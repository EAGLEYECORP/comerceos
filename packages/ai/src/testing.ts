import type { MeteringStore, Provider, ProviderRequest, ProviderResult } from './types';

/** In-memory MeteringStore for tests: mirrors the SQL reserve/settle/cache semantics. */
export function memoryStore(startingCredits = 100) {
  let seq = 0;
  const gens = new Map<string, { workspaceId: string; task: string; inputHash: string; version?: string; reserved: number; status: 'pending' | 'completed' | 'failed'; output?: unknown; charged: number }>();
  const ledger: number[] = [startingCredits];
  const store: MeteringStore & { balance(): number; generations: typeof gens } = {
    generations: gens,
    balance: () => ledger.reduce((a, b) => a + b, 0),
    async cacheLookup({ task, inputHash, version }) {
      for (const [id, g] of gens) if (g.task === task && g.inputHash === inputHash && g.version === version && g.status === 'completed') return { generationId: id, output: g.output };
      return null;
    },
    async reserve({ workspaceId, task, credits, inputHash }) {
      if (store.balance() < credits) throw new Error('Not enough AI credits');
      const id = `gen-${++seq}`;
      gens.set(id, { workspaceId, task, inputHash, reserved: credits, status: 'pending', charged: 0 });
      ledger.push(-credits);
      return id;
    },
    async settle({ generationId, success, credits, output, version }) {
      const g = gens.get(generationId)!;
      if (g.status !== 'pending') throw new Error('already settled');
      const charge = success ? Math.min(credits, g.reserved) : 0;
      Object.assign(g, { status: success ? 'completed' : 'failed', output, charged: charge, version });
      if (g.reserved > charge) ledger.push(g.reserved - charge);
    },
  };
  return store;
}

/** Provider that replays scripted outputs (or errors) and records requests. */
export function scriptedProvider(script: (unknown | Error)[]) {
  const requests: ProviderRequest[] = [];
  const provider: Provider & { requests: ProviderRequest[] } = {
    id: 'scripted',
    requests,
    async generate(req): Promise<ProviderResult> {
      requests.push(req);
      const next = script.shift();
      if (next === undefined) throw new Error('script exhausted');
      if (next instanceof Error) throw next;
      return { output: next, model: req.model, inputTokens: 100, outputTokens: 200 };
    },
  };
  return provider;
}
