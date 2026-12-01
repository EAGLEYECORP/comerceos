-- Minimal stand-in for the parts of Supabase the migrations depend on, so the
-- schema and its tests run on plain Postgres (CI service container, local psql).
-- Not used against a real Supabase project.
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end $$;
create schema if not exists auth;
create table if not exists auth.users (
  id uuid primary key default gen_random_uuid(),
  email text,
  raw_user_meta_data jsonb not null default '{}'::jsonb
);
create or replace function auth.uid() returns uuid language sql stable as
  $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth to authenticated, anon;
grant execute on function auth.uid() to authenticated, anon;
-- Supabase grants table privileges to the API roles by default; RLS does the filtering.
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated, anon;
grant usage on schema public to authenticated, anon;
