import { defineConfig } from 'drizzle-kit';

// SQL in supabase/migrations is the source of truth. After adding a migration,
// apply it to a local database and run `pnpm --filter @commerceos/db db:pull`.
export default defineConfig({
  dialect: 'postgresql',
  out: './drizzle',
  schemaFilter: ['public', 'app'],
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgresql://postgres:postgres@127.0.0.1:54322/postgres' },
  introspect: { casing: 'camel' },
});
