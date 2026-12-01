import { and, eq, type SQL } from 'drizzle-orm';
import type { PgColumn, PgTable } from 'drizzle-orm/pg-core';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type TenantTable = PgTable & { workspaceId: PgColumn };

export class MissingWorkspaceError extends Error {
  constructor(value: unknown) {
    super(`forWorkspace() requires a workspace uuid, got ${JSON.stringify(value)}`);
    this.name = 'MissingWorkspaceError';
  }
}

/**
 * Tenant-scoped access for service-role code (worker, webhooks), which bypasses RLS.
 * Every read, update and delete is filtered by workspace_id and every insert is
 * stamped with it; there is no unscoped escape hatch. Fails closed on a missing id.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function forWorkspace(db: PostgresJsDatabase<any>, workspaceId: string) {
  if (typeof workspaceId !== 'string' || !UUID.test(workspaceId)) throw new MissingWorkspaceError(workspaceId);
  const scope = (table: TenantTable, where?: SQL) => and(eq(table.workspaceId, workspaceId), where)!;

  return {
    workspaceId,
    select<T extends TenantTable>(table: T, where?: SQL) {
      return db.select().from(table as PgTable).where(scope(table, where));
    },
    insert<T extends TenantTable>(table: T, values: Record<string, unknown> | Record<string, unknown>[]) {
      const rows = (Array.isArray(values) ? values : [values]).map((v) => {
        if ('workspaceId' in v && v.workspaceId !== workspaceId) {
          throw new Error('forWorkspace(): refusing to insert a row for a different workspace');
        }
        return { ...v, workspaceId };
      });
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      return db.insert(table as PgTable).values(rows as any);
    },
    update<T extends TenantTable>(table: T, set: Record<string, unknown>, where?: SQL) {
      if ('workspaceId' in set) throw new Error('forWorkspace(): workspaceId cannot be changed');
      return db.update(table as PgTable).set(set).where(scope(table, where));
    },
    delete<T extends TenantTable>(table: T, where?: SQL) {
      return db.delete(table as PgTable).where(scope(table, where));
    },
  };
}
