/**
 * Service-role database access. Bypasses RLS, so app code must not import this
 * (enforced by the shared ESLint config); worker and webhook handlers use it
 * through forWorkspace() only.
 */
import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from '../drizzle/schema';

export { forWorkspace, MissingWorkspaceError, type TenantTable } from './tenant';

let cached: ReturnType<typeof createServiceDb> | undefined;

export function createServiceDb(url = process.env.DATABASE_URL) {
  if (!url) throw new Error('DATABASE_URL is not set');
  const client = postgres(url, { prepare: false, max: 5 }); // prepare:false for Supavisor transaction mode
  return drizzle(client, { schema, casing: 'snake_case' });
}

export function serviceDb() {
  return (cached ??= createServiceDb());
}
