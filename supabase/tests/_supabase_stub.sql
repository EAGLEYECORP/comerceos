-- Minimal stand-in for the parts of Supabase the migrations depend on, so the
-- schema and its tests run on plain Postgres (CI service container, local psql).
-- Not used against a real Supabase project.

-- Like Supabase: extensions live in their own schema, which is on the default
-- search_path but NOT inside functions that pin `set search_path = public`.
-- (A function that forgets `extensions` then fails here exactly as in production.)
create schema if not exists extensions;
-- Supabase pre-installs these two in `extensions`; the migrations create the rest (in public).
create extension if not exists pgcrypto with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
grant usage on schema extensions to public;
do $$ begin
  execute format('alter database %I set search_path = "$user", public, extensions', current_database());
end $$;
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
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

-- Storage (buckets/objects as Supabase Storage defines them, minus unused columns).
create schema if not exists storage;
create table if not exists storage.buckets (
  id text primary key, name text not null, public boolean default false,
  file_size_limit bigint, allowed_mime_types text[]
);
create table if not exists storage.objects (
  id uuid primary key default gen_random_uuid(),
  bucket_id text references storage.buckets(id),
  name text not null,
  owner uuid,
  metadata jsonb,
  created_at timestamptz default now()
);
alter table storage.objects enable row level security;
grant usage on schema storage to authenticated, anon;
grant select, insert, update, delete on storage.objects to authenticated;
grant select on storage.buckets to authenticated, anon;
