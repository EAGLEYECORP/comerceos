-- Guardrail: every table in public must have RLS enabled, and tenant tables must
-- carry policies (or be explicitly service-only). Fails when a new table forgets.
\set ON_ERROR_STOP 1
do $$
declare
  missing text;
  unguarded text;
  anon_grants text;
  service_only constant text[] := array['webhook_events', 'events_default'];
begin
  select string_agg(c.relname, ', ') into missing
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p') and not c.relrowsecurity;
  if missing is not null then raise exception 'FAIL: RLS disabled on: %', missing; end if;

  select string_agg(c.relname, ', ') into unguarded
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relkind in ('r','p')
    and not (c.relname = any(service_only))
    and not exists (select 1 from pg_policy p where p.polrelid = c.oid);
  if unguarded is not null then raise exception 'FAIL: tables with RLS but no policies (unusable or forgotten): %', unguarded; end if;

  select string_agg(distinct table_name, ', ') into anon_grants
  from information_schema.role_table_grants
  where grantee = 'anon' and table_schema = 'public';
  if anon_grants is not null then raise exception 'FAIL: anon has table grants on: %', anon_grants; end if;
end $$;
