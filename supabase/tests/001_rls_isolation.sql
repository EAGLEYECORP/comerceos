-- Tenant isolation: members see only their workspace; roles limit writes;
-- shoppers (anon) only reach published data through storefront.* RPCs.
\set ON_ERROR_STOP 1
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
  select workspace_id,id,1999,'EUR',false from products;

do $$ begin
  if app.next_number('10000000-0000-0000-0000-00000000000a','invoice') <> 'INV-0001'
  or app.next_number('10000000-0000-0000-0000-00000000000a','invoice') <> 'INV-0002' then
    raise exception 'FAIL: invoice numbering is not sequential';
  end if;
end $$;

set local role authenticated;

-- Owner A sees only A's data.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000a';
do $$ begin
  if (select array_agg(title) from products) is distinct from array['A Tee'] then
    raise exception 'FAIL: owner A should see only A Tee, saw %', (select array_agg(title) from products);
  end if;
end $$;

-- Owner B cannot write into A, but can write into B.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000b';
do $$ begin
  begin
    insert into products(workspace_id,handle,title) values ('10000000-0000-0000-0000-00000000000a','hack','x');
    raise exception 'FAIL: owner B inserted a product into workspace A';
  exception when insufficient_privilege then null;
  end;
  insert into products(workspace_id,handle,title,tags) values ('10000000-0000-0000-0000-00000000000b','own','B own','{a,b}');
  if (select count(*) from products) <> 2 then raise exception 'FAIL: owner B should see 2 products'; end if;
end $$;

-- Viewer of A can read but not write.
set local request.jwt.claim.sub = '00000000-0000-0000-0000-00000000000c';
do $$
declare n int;
begin
  if (select count(*) from products) <> 1 then raise exception 'FAIL: viewer should see 1 product'; end if;
  update products set title = 'changed';
  get diagnostics n = row_count;
  if n <> 0 then raise exception 'FAIL: viewer updated % rows', n; end if;
  begin
    insert into products(workspace_id,handle,title) values ('10000000-0000-0000-0000-00000000000a','v','viewer write');
    raise exception 'FAIL: viewer inserted a product';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Anonymous shopper: no table access, published data via RPCs only.
reset role;
set local role anon;
do $$
declare site uuid;
begin
  begin
    perform count(*) from products;
    raise exception 'FAIL: anon can read products table';
  exception when insufficient_privilege then null;
  end;
  begin
    perform count(*) from events_default;
    raise exception 'FAIL: anon can read events partition';
  exception when insufficient_privilege then null;
  end;
  select site_id into site from storefront.resolve_host('rls-alpha.commerceos.store');
  if site is null then raise exception 'FAIL: published site did not resolve'; end if;
  if (select array_agg(title) from storefront.search_products(site, 'tee')) is distinct from array['A Tee'] then
    raise exception 'FAIL: storefront search returned wrong products';
  end if;
  if storefront.get_product(site, 'mug') is not null then
    raise exception 'FAIL: storefront exposed another tenant''s product';
  end if;
  if storefront.resolve_host('unknown.example.com') is not null then
    raise exception 'FAIL: unknown host resolved';
  end if;
end $$;

rollback;
