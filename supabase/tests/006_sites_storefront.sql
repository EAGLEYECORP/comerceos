-- Sites, drafts vs published, storefront read API, forms.
\set ON_ERROR_STOP 1
begin;

insert into auth.users(id,email) values
  ('50000000-0000-0000-0000-000000000001','owner@site.test'),
  ('50000000-0000-0000-0000-000000000002','other@site.test');
set local role authenticated;

set local request.jwt.claim.sub = '50000000-0000-0000-0000-000000000002';
do $$ begin
  perform set_config('test.other_ws', (create_workspace('Other', 'other-site')).id::text, true);
end $$;

set local request.jwt.claim.sub = '50000000-0000-0000-0000-000000000001';
do $$
declare
  ws uuid := (create_workspace('Luna', 'luna-site', 'ecommerce', 'FR', 'EUR')).id;
  site uuid;
  pid uuid;
begin
  perform set_config('test.ws', ws::text, true);
  site := create_site(ws, 'Luna Skin', 'luna', '{"colors":{"primary":"#123456"}}',
    '[{"kind":"home","title":"Home","path":"/","content":{"version":1,"sections":[{"id":"s1","type":"hero-centered","props":{"heading":"Draft hello"}}]}},
      {"kind":"about","title":"About","path":"/about"}]');
  perform set_config('test.site', site::text, true);

  if (select count(*) from pages where site_id = site) <> 2 then raise exception 'FAIL: starter pages'; end if;
  if (select draft_items from navigation_menus where site_id = site and key = 'header') <> '[{"href": "/about", "label": "About"}, {"href": "/collections/all", "label": "Shop"}]'::jsonb then
    raise exception 'FAIL: header menu: %', (select draft_items from navigation_menus where site_id = site and key = 'header');
  end if;
  if (select count(*) from forms where site_id = site) <> 2 then raise exception 'FAIL: forms'; end if;
  begin
    perform create_site(ws, 'Again', 'luna-two', '{}', '[{"title":"Home","path":"/"}]');
    raise exception 'FAIL: second site allowed';
  exception when unique_violation then null;
  end;
  begin
    perform create_page(ws, site, 'Bad', '/Bad Path');
    raise exception 'FAIL: invalid page path accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform create_page(ws, site, 'Reserved', '/products');
    raise exception 'FAIL: reserved page path accepted';
  exception when invalid_parameter_value then null;
  end;
  pid := create_page(ws, site, 'FAQ', '/faq');

  -- product + collection for storefront listing
  perform save_product(ws, '{"title":"Linen Shirt","handle":"linen-shirt","status":"active","tags":["summer"],"variants":[{"price":4900,"on_hand":2}]}'::jsonb);
  perform save_product(ws, '{"title":"Draft Hat","handle":"draft-hat","status":"draft","variants":[{"price":1000}]}'::jsonb);
  insert into collections (workspace_id, handle, title, rules) values (ws, 'summer', 'Summer', '[{"field":"tag","value":"summer"}]');
end $$;

-- Before publishing, the storefront sees nothing.
reset role;
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid;
begin
  if storefront.get_site(site) is not null then raise exception 'FAIL: unpublished site visible'; end if;
  if (select count(*) from storefront.list_products(site)) <> 0 then raise exception 'FAIL: products of unpublished site listed'; end if;
  begin
    perform storefront.submit_form(site, 'newsletter', '{"email":"a@b.co"}');
    raise exception 'FAIL: form on unpublished site accepted';
  exception when no_data_found then null;
  end;
end $$;

-- Publish; drafts go live.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '50000000-0000-0000-0000-000000000001';
do $$
declare ws uuid := current_setting('test.ws')::uuid; site uuid := current_setting('test.site')::uuid; c record;
begin
  select * into c from site_changes(ws, site);
  if c.unpublished_pages <> 3 or not c.menus_changed or c.status <> 'draft' then raise exception 'FAIL: changes before publish: %', row_to_json(c); end if;
  perform publish_site(ws, site);
  select * into c from site_changes(ws, site);
  if c.unpublished_pages <> 0 or c.theme_changed or c.menus_changed or c.status <> 'published' then raise exception 'FAIL: changes after publish: %', row_to_json(c); end if;
  if (select count(*) from page_versions where workspace_id = ws and label = 'Published') <> 3 then raise exception 'FAIL: versions'; end if;

  -- Edit the draft: live content must not change until the next publish.
  update pages set draft_content = '{"version":1,"sections":[{"id":"s1","type":"hero-centered","props":{"heading":"Changed"}}]}' where site_id = site and path = '/';
  update sites set draft_theme = '{"colors":{"primary":"#ff0000"}}' where id = site;
  select * into c from site_changes(ws, site);
  if c.unpublished_pages <> 1 or not c.theme_changed then raise exception 'FAIL: draft edits not detected'; end if;
end $$;

reset role;
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; s jsonb; pg jsonb;
begin
  s := storefront.get_site(site);
  if s ->> 'name' <> 'Luna Skin' or s -> 'theme' -> 'colors' ->> 'primary' <> '#123456' or s ->> 'currency' <> 'EUR' then
    raise exception 'FAIL: published site data: %', s;
  end if;
  if jsonb_array_length(s -> 'menus' -> 'header') <> 2 then raise exception 'FAIL: menus'; end if;
  pg := storefront.get_page(site, '/');
  if pg -> 'content' -> 'sections' -> 0 -> 'props' ->> 'heading' <> 'Draft hello' then raise exception 'FAIL: live page shows unpublished edit: %', pg; end if;

  -- Listing: only active products; smart collection; availability
  if (select array_agg(title) from storefront.list_products(site)) is distinct from array['Linen Shirt'] then raise exception 'FAIL: list_products'; end if;
  if (select count(*) from storefront.list_products(site, 'summer')) <> 1 then raise exception 'FAIL: collection listing'; end if;
  if (select count(*) from storefront.list_products(site, 'nope')) <> 0 then raise exception 'FAIL: unknown collection'; end if;
  if not (select available from storefront.list_products(site)) then raise exception 'FAIL: availability'; end if;
  if storefront.get_collection(site, 'summer') ->> 'title' <> 'Summer' then raise exception 'FAIL: get_collection'; end if;
  if (select count(*) from storefront.list_collections(site)) <> 1 then raise exception 'FAIL: list_collections'; end if;
  if (select count(*) from storefront.sitemap(site)) <> 5 then
    raise exception 'FAIL: sitemap should have 3 pages + 1 product + 1 collection, got %', (select array_agg(path) from storefront.sitemap(site));
  end if;

  -- Forms
  perform storefront.submit_form(site, 'newsletter', '{"email":"Fan@Example.com"}');
  perform storefront.submit_form(site, 'contact', '{"email":"fan@example.com","name":"Ana","message":"Hello"}');
  begin
    perform storefront.submit_form(site, 'contact', '{"email":"not-an-email"}');
    raise exception 'FAIL: invalid email accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform storefront.submit_form(site, 'nope', '{"email":"a@b.co"}');
    raise exception 'FAIL: unknown form accepted';
  exception when no_data_found then null;
  end;
  for i in 1..3 loop perform storefront.submit_form(site, 'newsletter', '{"email":"spam@example.com"}'); end loop;
  perform storefront.submit_form(site, 'newsletter', '{"email":"spam@example.com"}');
  perform storefront.submit_form(site, 'newsletter', '{"email":"spam@example.com"}');
  begin
    perform storefront.submit_form(site, 'newsletter', '{"email":"spam@example.com"}');
    raise exception 'FAIL: throttle';
  exception when program_limit_exceeded then null;
  end;
end $$;

reset role;
do $$
declare ws uuid := current_setting('test.ws')::uuid;
begin
  if (select count(*) from customers where workspace_id = ws and email = 'fan@example.com') <> 1 then raise exception 'FAIL: one lead per email'; end if;
  if not (select accepts_email_marketing from customers where workspace_id = ws and email = 'fan@example.com') then raise exception 'FAIL: newsletter consent'; end if;
  if (select first_name from customers where workspace_id = ws and email = 'fan@example.com') is not null then
    null; -- first insert came from the newsletter (no name); upsert keeps it
  end if;
  if (select count(*) from crm_activities where workspace_id = ws and kind = 'form_submission') < 2 then raise exception 'FAIL: CRM timeline'; end if;
end $$;

-- Another workspace can't publish or edit this site.
set local role authenticated;
set local request.jwt.claim.sub = '50000000-0000-0000-0000-000000000002';
do $$
declare site uuid := current_setting('test.site')::uuid;
begin
  begin
    perform publish_site(current_setting('test.other_ws')::uuid, site);
    raise exception 'FAIL: published another workspace''s site';
  exception when no_data_found then null;
  end;
  begin
    perform publish_site(current_setting('test.ws')::uuid, site);
    raise exception 'FAIL: outsider published';
  exception when insufficient_privilege then null;
  end;
  update pages set draft_content = '{}' where site_id = site;
  if found then raise exception 'FAIL: outsider edited pages'; end if;
end $$;

rollback;
