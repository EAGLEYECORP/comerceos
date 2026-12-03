-- Site generator support: menu placement in create_site, apply_brand.
\set ON_ERROR_STOP 1
begin;
insert into auth.users(id,email) values
  ('70000000-0000-0000-0000-000000000001','owner@gen.test'),
  ('70000000-0000-0000-0000-000000000002','other@gen.test');
set local role authenticated;
set local request.jwt.claim.sub = '70000000-0000-0000-0000-000000000001';
do $$
declare ws uuid := (create_workspace('Gen', 'gen-test')).id; site uuid; header jsonb; footer jsonb;
begin
  perform set_config('test.ws', ws::text, true);
  site := create_site(ws, 'Gen', 'gen-store', '{}', '[
    {"title":"Home","path":"/","kind":"home","menu":"none"},
    {"title":"About","path":"/about","kind":"about","menu":"header"},
    {"title":"Contact","path":"/contact"},
    {"title":"Terms of sale","path":"/terms","kind":"legal","menu":"footer"},
    {"title":"Privacy policy","path":"/privacy","kind":"legal","menu":"footer"}]');
  select draft_items into header from navigation_menus where site_id = site and key = 'header';
  select draft_items into footer from navigation_menus where site_id = site and key = 'footer';
  if header <> '[{"label":"About","href":"/about"},{"label":"Contact","href":"/contact"},{"label":"Shop","href":"/collections/all"}]'::jsonb then
    raise exception 'FAIL: header menu %', header;
  end if;
  if footer <> '[{"label":"Shop","href":"/collections/all"},{"label":"Search","href":"/search"},{"label":"Terms of sale","href":"/terms"},{"label":"Privacy policy","href":"/privacy"}]'::jsonb then
    raise exception 'FAIL: footer menu %', footer;
  end if;
  if (select kind from pages where site_id = site and path = '/terms') <> 'legal' then raise exception 'FAIL: page kind'; end if;

  if subdomain_available('gen-store') then raise exception 'FAIL: taken subdomain reported available'; end if;
  if not subdomain_available('gen-store-2') then raise exception 'FAIL: free subdomain reported taken'; end if;
  if subdomain_available('a') then raise exception 'FAIL: invalid subdomain reported available'; end if;

  perform apply_brand(ws, 'Light, made slowly', '{"tone":"Warm","audience":"Home lovers"}', '{"primary":"#7c4a2d"}', '{"heading":"Fraunces","body":"Inter"}', 'candles');
  if (select tagline from brand_kits where workspace_id = ws) <> 'Light, made slowly' then raise exception 'FAIL: tagline'; end if;
  if (select voice ->> 'tone' from brand_kits where workspace_id = ws) <> 'Warm' then raise exception 'FAIL: voice'; end if;
  if (select niche from workspaces where id = ws) <> 'candles' then raise exception 'FAIL: niche'; end if;
end $$;

set local request.jwt.claim.sub = '70000000-0000-0000-0000-000000000002';
do $$ begin
  if subdomain_available('gen-store') then raise exception 'FAIL: outsider sees taken subdomain as free'; end if;
  begin
    perform apply_brand(current_setting('test.ws')::uuid, 'Hacked', '{}', null, null, 'x');
    raise exception 'FAIL: outsider applied a brand';
  exception when insufficient_privilege then null;
  end;
end $$;
rollback;
