import { customType, pgSchema, uuid, text } from 'drizzle-orm/pg-core';

/** Case-insensitive text (Postgres `citext` extension). */
export const citext = customType<{ data: string }>({ dataType: () => 'citext' });

/** The slice of Supabase's auth.users the public schema references. Owned by Supabase Auth. */
export const users = pgSchema('auth').table('users', {
  id: uuid('id').primaryKey(),
  email: text('email'),
});
