import { eq } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import { describe, expect, it } from 'vitest';
import { products } from '../drizzle/schema';
import { forWorkspace, MissingWorkspaceError } from './tenant';

// postgres() connects lazily; .toSQL() never touches the network.
const db = drizzle(postgres('postgres://test@127.0.0.1:1/test'));
const WS = '10000000-0000-0000-0000-00000000000a';

describe('forWorkspace', () => {
  it('fails closed without a valid workspace id', () => {
    for (const bad of ['', 'abc', undefined, null, 42]) {
      expect(() => forWorkspace(db, bad as unknown as string)).toThrow(MissingWorkspaceError);
    }
  });

  it('scopes selects, updates and deletes by workspace_id', () => {
    const t = forWorkspace(db, WS);
    const sel = t.select(products, eq(products.status, 'active')).toSQL();
    expect(sel.sql).toMatch(/"workspace_id" = \$1 and .*"status" = \$2/);
    expect(sel.params[0]).toBe(WS);

    const upd = t.update(products, { title: 'x' }).toSQL();
    expect(upd.sql).toMatch(/where "products"\."workspace_id" = \$2/);
    expect(upd.params).toContain(WS);

    const del = t.delete(products).toSQL();
    expect(del.sql).toMatch(/where "products"\."workspace_id" = \$1/);
  });

  it('stamps inserts and rejects cross-workspace rows', () => {
    const t = forWorkspace(db, WS);
    const ins = t.insert(products, { handle: 'tee', title: 'Tee' }).toSQL();
    expect(ins.params).toContain(WS);
    expect(() => t.insert(products, { workspaceId: '20000000-0000-0000-0000-00000000000b', handle: 'x', title: 'x' })).toThrow();
    expect(() => t.update(products, { workspaceId: WS })).toThrow();
  });
});
