-- Products, variants, stock ledger, media, collections and the storage policies.
\set ON_ERROR_STOP 1
begin;

insert into auth.users(id,email) values
  ('30000000-0000-0000-0000-000000000001','owner@shop.test'),
  ('30000000-0000-0000-0000-000000000002','viewer@shop.test'),
  ('30000000-0000-0000-0000-000000000003','other@else.test');
set local role authenticated;
set local request.jwt.claim.sub = '30000000-0000-0000-0000-000000000003';
do $$ begin perform set_config('test.other', (create_workspace('Else', 'else-shop')).id::text, true); end $$;
set local request.jwt.claim.sub = '30000000-0000-0000-0000-000000000001';
do $$
declare ws uuid;
begin
  ws := (create_workspace('Shop', 'shop-test', 'ecommerce', 'FR', 'EUR')).id;
  perform set_config('test.ws', ws::text, true);
  perform set_config('test.viewer_token', (select token from create_invitation(ws, 'viewer@shop.test', 'viewer')), true);
end $$;

-- Create a product with 3 variants and stock.
do $$
declare
  ws uuid := current_setting('test.ws')::uuid;
  pid uuid;
  d jsonb;
  asset uuid;
begin
  insert into assets (workspace_id, storage_path, mime_type, width, height)
  values (ws, ws || '/products/a.webp', 'image/webp', 800, 800) returning id into asset;

  pid := save_product(ws, jsonb_build_object(
    'title', 'Linen Shirt', 'handle', 'linen-shirt', 'handle_auto', true, 'status', 'active',
    'tags', jsonb_build_array('Summer', ' linen '), 'options', '[{"name":"Size","values":["S","M","L"]}]'::jsonb,
    'media', jsonb_build_array(jsonb_build_object('asset_id', asset, 'alt_text', 'Blue linen shirt')),
    'variants', jsonb_build_array(
      jsonb_build_object('title','S','option_values','{"Size":"S"}'::jsonb,'price',4900,'sku','LS-S','on_hand',10),
      jsonb_build_object('title','M','option_values','{"Size":"M"}'::jsonb,'price',4900,'sku','LS-M','on_hand',3,'low_stock_threshold',4),
      jsonb_build_object('title','L','option_values','{"Size":"L"}'::jsonb,'price',5400,'sku','LS-L','on_hand',0))));
  perform set_config('test.pid', pid::text, true);

  d := get_product_detail(ws, pid);
  if jsonb_array_length(d -> 'variants') <> 3 then raise exception 'FAIL: expected 3 variants'; end if;
  if (d -> 'variants' -> 0 ->> 'currency') <> 'EUR' then raise exception 'FAIL: variant currency should follow the workspace'; end if;
  if (d -> 'tags') <> '["summer", "linen"]'::jsonb then raise exception 'FAIL: tags not normalised: %', d -> 'tags'; end if;
  if (d -> 'media' -> 0 ->> 'alt_text') <> 'Blue linen shirt' then raise exception 'FAIL: alt text not saved'; end if;
  if (select count(*) from inventory_movements where workspace_id = ws and reason = 'initial') <> 2 then
    raise exception 'FAIL: initial stock should be 2 ledger rows (zero stock writes none)';
  end if;

  -- list_products: aggregates, low-stock filter, search by title and SKU
  if (select min_price from list_products(ws)) <> 4900 or (select max_price from list_products(ws)) <> 5400 then
    raise exception 'FAIL: price range wrong';
  end if;
  if (select on_hand from list_products(ws)) <> 13 then raise exception 'FAIL: total stock should be 13'; end if;
  if (select count(*) from list_products(ws, p_stock => 'low')) <> 1 then raise exception 'FAIL: low-stock filter'; end if;
  if (select count(*) from list_products(ws, p_query => 'LS-M')) <> 1 then raise exception 'FAIL: SKU search'; end if;
  if (select count(*) from list_products(ws, p_query => 'shirt')) <> 1 then raise exception 'FAIL: title search'; end if;
  if (select count(*) from list_products(ws, p_status => 'draft')) <> 0 then raise exception 'FAIL: status filter'; end if;

  -- Auto handle avoids collisions; explicit duplicate handle is rejected.
  if (select handle from products where id = save_product(ws, '{"title":"Linen Shirt","handle":"linen-shirt","handle_auto":true,"variants":[{"price":100}]}'::jsonb)) <> 'linen-shirt-2' then
    raise exception 'FAIL: auto handle should become linen-shirt-2';
  end if;
  begin
    perform save_product(ws, '{"title":"Dup","handle":"linen-shirt","variants":[{"price":100}]}'::jsonb);
    raise exception 'FAIL: duplicate handle accepted';
  exception when unique_violation then null;
  end;
  begin
    perform save_product(ws, '{"title":"No variants","handle":"nv","variants":[]}'::jsonb);
    raise exception 'FAIL: product without variants accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform save_product(ws, '{"title":"Neg","handle":"neg","variants":[{"price":-1}]}'::jsonb);
    raise exception 'FAIL: negative price accepted';
  exception when invalid_parameter_value then null;
  end;
end $$;

-- Update: drop variant L, change M stock via the ledger.
do $$
declare
  ws uuid := current_setting('test.ws')::uuid;
  pid uuid := current_setting('test.pid')::uuid;
  d jsonb := get_product_detail(current_setting('test.ws')::uuid, current_setting('test.pid')::uuid);
begin
  perform save_product(ws, jsonb_build_object('id', pid, 'title', 'Linen Shirt', 'handle', 'linen-shirt', 'status', 'active',
    'tags', d -> 'tags',
    'variants', jsonb_build_array(
      (d -> 'variants' -> 0),
      (d -> 'variants' -> 1) || '{"on_hand": 8}'::jsonb)));
  d := get_product_detail(ws, pid);
  if jsonb_array_length(d -> 'variants') <> 2 then raise exception 'FAIL: removed variant still present'; end if;
  if (d -> 'variants' -> 1 ->> 'on_hand')::int <> 8 then raise exception 'FAIL: stock not updated'; end if;
  if not exists (select 1 from inventory_movements where workspace_id = ws and delta = 5 and reason = 'adjustment') then
    raise exception 'FAIL: stock change not recorded in the ledger';
  end if;

  -- adjust_inventory refuses to go negative
  begin
    perform adjust_inventory(ws, (d -> 'variants' -> 1 ->> 'id')::uuid, -9);
    raise exception 'FAIL: stock went negative';
  exception when invalid_parameter_value then null;
  end;
  if adjust_inventory(ws, (d -> 'variants' -> 1 ->> 'id')::uuid, -8, 'sale') <> 0 then raise exception 'FAIL: sale decrement'; end if;

  -- Inventory listing: out-of-stock first among low items; history newest first.
  if (select count(*) from list_inventory(ws)) <> 3 then raise exception 'FAIL: list_inventory should show 3 tracked variants'; end if;
  if (select count(*) from list_inventory(ws, p_filter => 'out')) <> 2 then raise exception 'FAIL: out-of-stock filter'; end if;
  if (select reason from inventory_history(ws, (d -> 'variants' -> 1 ->> 'id')::uuid) limit 1) <> 'sale' then
    raise exception 'FAIL: history should start with the latest movement';
  end if;
  -- set_inventory is idempotent: saving the same level twice writes one movement.
  perform set_inventory(ws, (d -> 'variants' -> 0 ->> 'id')::uuid, 25);
  perform set_inventory(ws, (d -> 'variants' -> 0 ->> 'id')::uuid, 25);
  if (select count(*) from inventory_movements where variant_id = (d -> 'variants' -> 0 ->> 'id')::uuid and delta = 15) <> 1 then
    raise exception 'FAIL: repeated set_inventory wrote duplicate movements';
  end if;
  if (select on_hand from list_inventory(ws) where variant_id = (d -> 'variants' -> 0 ->> 'id')::uuid) <> 25 then raise exception 'FAIL: set_inventory level'; end if;
  perform set_low_stock_threshold(ws, (d -> 'variants' -> 0 ->> 'id')::uuid, 20);
  if (select low_stock_threshold from list_inventory(ws) where variant_id = (d -> 'variants' -> 0 ->> 'id')::uuid) <> 20 then
    raise exception 'FAIL: threshold not saved';
  end if;
end $$;

-- Collections: manual membership via save_product, smart rules by tag.
do $$
declare
  ws uuid := current_setting('test.ws')::uuid;
  pid uuid := current_setting('test.pid')::uuid;
  manual uuid; smart uuid;
begin
  insert into collections (workspace_id, handle, title) values (ws, 'featured', 'Featured') returning id into manual;
  insert into collections (workspace_id, handle, title, rules) values (ws, 'summer', 'Summer', '[{"field":"tag","value":"Summer"}]') returning id into smart;
  perform save_product(ws, (get_product_detail(ws, pid) - 'collection_ids') || jsonb_build_object('collection_ids', jsonb_build_array(manual)));
  if (select count(*) from collection_product_ids(ws, manual)) <> 1 then raise exception 'FAIL: manual collection membership'; end if;
  if (select array_agg(x) from collection_product_ids(ws, smart) x) is distinct from array[pid] then raise exception 'FAIL: smart collection by tag'; end if;
end $$;

-- Storage: uploads only into your own workspace folder.
do $$
declare ws uuid := current_setting('test.ws')::uuid;
begin
  insert into storage.objects (bucket_id, name) values ('public-media', ws || '/products/x.webp');
  begin
    insert into storage.objects (bucket_id, name) values ('public-media', current_setting('test.other') || '/products/x.webp');
    raise exception 'FAIL: uploaded into another workspace';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into storage.objects (bucket_id, name) values ('public-media', 'not-a-uuid/x.webp');
    raise exception 'FAIL: uploaded outside a workspace folder';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Viewer: can read, cannot save or adjust stock; outsider sees nothing.
set local request.jwt.claim.sub = '30000000-0000-0000-0000-000000000002';
do $$
declare ws uuid := current_setting('test.ws')::uuid;
begin
  perform accept_invitation(current_setting('test.viewer_token'));
  if (select count(*) from list_products(ws)) <> 2 then raise exception 'FAIL: viewer should list products'; end if;
  begin
    perform save_product(ws, '{"title":"X","handle":"x","variants":[{"price":1}]}'::jsonb);
    raise exception 'FAIL: viewer saved a product';
  exception when insufficient_privilege then null;
  end;
  begin
    perform adjust_inventory(ws, (select id from product_variants limit 1), 1);
    raise exception 'FAIL: viewer adjusted stock';
  exception when insufficient_privilege then null;
  end;
end $$;
set local request.jwt.claim.sub = '30000000-0000-0000-0000-000000000003';
do $$ begin
  if (select count(*) from list_products(current_setting('test.ws')::uuid)) <> 0 then raise exception 'FAIL: outsider listed products'; end if;
  if get_product_detail(current_setting('test.ws')::uuid, current_setting('test.pid')::uuid) is not null then
    raise exception 'FAIL: outsider read product detail';
  end if;
end $$;

rollback;
