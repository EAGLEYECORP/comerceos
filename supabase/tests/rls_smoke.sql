-- RLS smoke test. Run against a database migrated with ../migrations/*.sql:
--   psql "$DB_URL" -f supabase/tests/rls_smoke.sql
-- Everything runs in one transaction and is rolled back. Each "expect" comment
-- states the required outcome; CI should port these to pgTAP assertions.
\set ON_ERROR_STOP 0
begin;

insert into auth.users(id,email) values
  ('00000000-0000-0000-0000-00000000000a','owner-a@test'),
  ('00000000-0000-0000-0000-00000000000b','owner-b@test'),
  ('00000000-0000-0000-0000-00000000000c','viewer-a@test');
insert into workspaces(id,name,slug,created_by) values
  ('10000000-0000-0000-0000-00000000000a','A','rls-a','00000000-0000-0000-0000-00000000000a'),
  ('10000000-0000-0000-0000-00000000000b','B','rls-b','00000000-0000-0000-0000-00000000000b');
insert into workspace_members select '10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000a',id from roles where key='owner';
insert into workspace_members select '10000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-00000000000b',id from roles where key='owner';
insert into workspace_members select '10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-00000000000c',id from roles where key='viewer';
insert into products(workspace_id,handle,title,status,tags) values
  ('10000000-0000-0000-0000-00000000000a','tee','A Tee','active','{summer}'),
  ('10000000-0000-0000-0000-00000000000b','mug','B Mug','active','{}');
insert into sites(workspace_id,name,subdomain,status) values
  ('10000000-0000-0000-0000-00000000000a','A','rls-alpha','published');
insert into product_variants(workspace_id,product_id,price,currency,track_inventory)
  select workspace_id,id,1999,'EUR',false from products where handle in ('tee','mug');

-- expect: INV-0001 | INV-0002 (gap-free numbering)
select app.next_number('10000000-0000-0000-0000-00000000000a','invoice') as n1,
       app.next_number('10000000-0000-0000-0000-00000000000a','invoice') as n2;

set local role authenticated;

-- Owner A ------------------------------------------------------------------
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
select 'owner A sees' as t, title from products;               -- expect: only "A Tee"

-- Owner B ------------------------------------------------------------------
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
select 'owner B sees' as t, title from products;               -- expect: only "B Mug"
savepoint s1;
insert into products(workspace_id,handle,title)                -- expect: ERROR row-level security
  values ('10000000-0000-0000-0000-00000000000a','hack','x');
rollback to savepoint s1;
insert into products(workspace_id,handle,title,tags)           -- expect: INSERT ok
  values ('10000000-0000-0000-0000-00000000000b','own','B own','{a,b}');

-- Viewer of A ----------------------------------------------------------------
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
select 'viewer A sees' as t, title from products;              -- expect: only "A Tee"
update products set title = 'changed';                         -- expect: UPDATE 0
savepoint s2;
insert into products(workspace_id,handle,title)                -- expect: ERROR row-level security
  values ('10000000-0000-0000-0000-00000000000a','v','viewer write');
rollback to savepoint s2;

-- Anonymous shopper ------------------------------------------------------------
reset role;
set local role anon;
savepoint s3;
select count(*) from products;                                 -- expect: ERROR permission denied
rollback to savepoint s3;
select (storefront.resolve_host('rls-alpha.commerceos.store')).site_id is not null as host_resolves;  -- expect: t
select title, price from storefront.search_products(
  (select site_id from storefront.resolve_host('rls-alpha.commerceos.store')), 'tee');               -- expect: A Tee | 1999
select storefront.get_product(
  (select site_id from storefront.resolve_host('rls-alpha.commerceos.store')), 'mug') is null
  as cross_tenant_blocked;                                                                            -- expect: t

rollback;
