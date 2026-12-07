-- Carts, server-side pricing, checkout, stock reservation, payments, merchant order actions.
\set ON_ERROR_STOP 1
begin;

insert into auth.users(id,email) values ('90000000-0000-0000-0000-000000000001','owner@shop.test');
set local role authenticated;
set local request.jwt.claim.sub = '90000000-0000-0000-0000-000000000001';
do $$
declare
  ws uuid := (create_workspace('Shop', 'shop-co', 'ecommerce', 'FR', 'EUR')).id;
  site uuid;
  zone uuid;
begin
  perform set_config('test.ws', ws::text, true);
  site := create_site(ws, 'Shop', 'shopco', '{}', '[{"kind":"home","title":"Home","path":"/"}]');
  perform set_config('test.site', site::text, true);
  perform publish_site(ws, site);
  perform save_product(ws, '{"title":"Mug","handle":"mug","status":"active","variants":[{"price":2000,"on_hand":2,"weight_grams":400}]}'::jsonb);
  perform save_product(ws, '{"title":"Poster","handle":"poster","status":"active","variants":[{"price":1000,"track_inventory":false}]}'::jsonb);
  perform save_product(ws, '{"title":"Candle","handle":"candle","status":"active","variants":[{"price":1500,"on_hand":1}]}'::jsonb);
  perform save_product(ws, '{"title":"Hidden","handle":"hidden","status":"draft","variants":[{"price":100}]}'::jsonb);
  perform set_config('test.mug', (select v.id from product_variants v join products p on p.id = v.product_id where p.handle = 'mug')::text, true);
  perform set_config('test.poster', (select v.id from product_variants v join products p on p.id = v.product_id where p.handle = 'poster')::text, true);
  perform set_config('test.candle', (select v.id from product_variants v join products p on p.id = v.product_id where p.handle = 'candle')::text, true);
  perform set_config('test.hidden', (select v.id from product_variants v join products p on p.id = v.product_id where p.handle = 'hidden')::text, true);
  perform set_config('test.poster_pid', (select id from products where handle = 'poster')::text, true);

  insert into discounts (workspace_id, code, type, value) values (ws, 'SAVE10', 'percentage', 1000);
  insert into discounts (workspace_id, code, type, value, min_subtotal) values (ws, 'BIG5', 'fixed_amount', 500, 10000);
  insert into discounts (workspace_id, code, type, value) values (ws, 'SHIPFREE', 'free_shipping', 0);
  insert into discounts (workspace_id, code, type, value, applies_to) values
    (ws, 'POSTER50', 'percentage', 5000, jsonb_build_object('product_ids', jsonb_build_array(current_setting('test.poster_pid'))));
  insert into discounts (workspace_id, code, type, value, ends_at) values (ws, 'OLD', 'percentage', 1000, now() - interval '1 day');
end $$;

-- Before shipping/tax/payments are set up: free standard shipping, no tax, and checkout refuses (no payment method).
reset role;
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; c jsonb; cart uuid;
begin
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.mug'), 'quantity', 1)));
  cart := (c ->> 'id')::uuid;
  perform set_config('test.cart', cart::text, true);
  if (c ->> 'subtotal')::int <> 2000 or (c ->> 'item_count')::int <> 1 then raise exception 'FAIL: first add: %', c; end if;
  c := storefront.cart_update(site, cart, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.mug'), 'quantity', 1)));
  c := storefront.cart_update(site, cart, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.poster'), 'quantity', 2)));
  if (c ->> 'subtotal')::int <> 6000 or (c ->> 'item_count')::int <> 4 then raise exception 'FAIL: merged adds: %', c; end if;
  c := storefront.cart(site, cart, 'FR');
  if c -> 'shipping' ->> 'name' <> 'Standard shipping' or (c ->> 'total')::int <> 6000 or (c ->> 'tax_total')::int <> 0 then
    raise exception 'FAIL: unconfigured shipping/tax: %', c;
  end if;
  begin
    perform storefront.cart_update(site, cart, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.hidden'))));
    raise exception 'FAIL: draft product added';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform storefront.place_order(site, cart, '{"email":"a@b.co","name":"Ann Buyer","address":{"line1":"1 rue","city":"Paris","postal_code":"75001","country":"FR"},"payment":"manual:bank"}');
    raise exception 'FAIL: order without payment methods';
  exception when invalid_parameter_value then null;
  end;
  -- Another site's cart id is useless here.
  if storefront.cart(gen_random_uuid(), cart) is not null then raise exception 'FAIL: cart readable via other site'; end if;
end $$;

-- Merchant sets up shipping, VAT (inclusive) and payment methods.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '90000000-0000-0000-0000-000000000001';
do $$
declare ws uuid := current_setting('test.ws')::uuid; zone uuid;
begin
  insert into shipping_zones (workspace_id, name, countries) values (ws, 'France', '{FR}') returning id into zone;
  insert into shipping_rates (workspace_id, zone_id, name, price, currency) values (ws, zone, 'Colissimo', 500, 'EUR');
  insert into shipping_rates (workspace_id, zone_id, name, price, currency, delivery_estimate) values (ws, zone, 'Express', 1200, 'EUR', '1 day');
  insert into shipping_rates (workspace_id, zone_id, name, price, currency, min_subtotal) values (ws, zone, 'Free over 100', 0, 'EUR', 10000);
  insert into shipping_rates (workspace_id, zone_id, name, price, currency, max_weight_grams) values (ws, zone, 'Letter', 200, 'EUR', 300);
  insert into tax_rates (workspace_id, name, country, rate_bps, is_inclusive) values (ws, 'TVA 20%', 'FR', 2000, true);
  insert into payment_settings (workspace_id, manual_methods) values
    (ws, '[{"id":"bank","label":"Bank transfer","instructions":"IBAN FR76 0000","enabled":true},{"id":"cod","label":"Cash on delivery","enabled":false}]');
  perform set_config('test.express', (select id from shipping_rates where name = 'Express')::text, true);
  -- A merchant can't turn card payments on by editing the row.
  update payment_settings set stripe_account_id = 'acct_fake', stripe_charges_enabled = true where workspace_id = ws;
  if (select stripe_charges_enabled or stripe_account_id is not null from payment_settings where workspace_id = ws) then raise exception 'FAIL: stripe fields writable'; end if;
end $$;

reset role;
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; cart uuid := current_setting('test.cart')::uuid; c jsonb; cfg jsonb;
begin
  cfg := storefront.checkout_config(site);
  if (cfg ->> 'card')::boolean or jsonb_array_length(cfg -> 'manual') <> 1 or cfg -> 'countries' <> '["FR"]' or cfg ->> 'country' <> 'FR' then
    raise exception 'FAIL: checkout config: %', cfg;
  end if;

  -- 2 mugs (800g) + 2 posters: Colissimo 5€ (Letter is too light, Free over 100 too expensive). VAT included: 20/120 of 65€.
  c := storefront.cart(site, cart, 'FR');
  if jsonb_array_length(c -> 'shipping_options') <> 2 or (c -> 'shipping' ->> 'amount')::int <> 500 then raise exception 'FAIL: options: %', c -> 'shipping_options'; end if;
  if (c ->> 'total')::int <> 6500 or (c ->> 'tax_total')::int <> 1083 then raise exception 'FAIL: inclusive tax total: %', c; end if;
  c := storefront.cart(site, cart, 'FR', current_setting('test.express')::uuid);
  if (c ->> 'total')::int <> 7200 then raise exception 'FAIL: chosen rate: %', c -> 'shipping'; end if;
  c := storefront.cart(site, cart, 'DE');
  if not (c -> 'errors') ? 'no_shipping' then raise exception 'FAIL: unshippable country: %', c -> 'errors'; end if;

  -- Discounts.
  c := storefront.cart_update(site, cart, '{"code":"save10"}');
  c := storefront.cart(site, cart, 'FR');
  if (c -> 'discount' ->> 'amount')::int <> 600 or (c ->> 'total')::int <> 5900 then raise exception 'FAIL: SAVE10: %', c; end if;
  if (select sum((l ->> 'discount')::int) from jsonb_array_elements(c -> 'lines') l) <> 600 then raise exception 'FAIL: allocation: %', c -> 'lines'; end if;
  c := storefront.cart_update(site, cart, '{"code":"POSTER50"}');
  if (c -> 'discount' ->> 'amount')::int <> 1000 then raise exception 'FAIL: product-scoped discount: %', c -> 'discount'; end if;
  c := storefront.cart_update(site, cart, '{"code":"SHIPFREE"}');
  c := storefront.cart(site, cart, 'FR');
  if (c -> 'shipping' ->> 'amount')::int <> 0 or (c ->> 'total')::int <> 6000 then raise exception 'FAIL: free shipping: %', c; end if;
  c := storefront.cart_update(site, cart, '{"code":"BIG5"}');
  if not (c -> 'errors') ? 'discount_min_subtotal' or c -> 'discount' <> 'null' then raise exception 'FAIL: min subtotal: %', c; end if;
  c := storefront.cart_update(site, cart, '{"code":"OLD"}');
  if not (c -> 'errors') ? 'discount_invalid' then raise exception 'FAIL: expired code: %', c -> 'errors'; end if;
  begin
    perform storefront.place_order(site, cart, '{"email":"ann@buyer.test","name":"Ann Buyer","address":{"line1":"1 rue","city":"Paris","postal_code":"75001","country":"FR"},"payment":"manual:bank"}');
    raise exception 'FAIL: order with invalid code';
  exception when invalid_parameter_value then null;
  end;
  c := storefront.cart_update(site, cart, '{"code":"SAVE10"}');

  -- Stock limits.
  c := storefront.cart_update(site, cart, jsonb_build_object('set', jsonb_build_object('variant_id', current_setting('test.mug'), 'quantity', 3)));
  if not (c -> 'errors') ? 'stock' then raise exception 'FAIL: over stock not flagged: %', c; end if;
  begin
    perform storefront.place_order(site, cart, '{"email":"ann@buyer.test","name":"Ann Buyer","address":{"line1":"1 rue","city":"Paris","postal_code":"75001","country":"FR"},"payment":"manual:bank"}');
    raise exception 'FAIL: over-stock order';
  exception when invalid_parameter_value then null;
  end;
  c := storefront.cart_update(site, cart, jsonb_build_object('set', jsonb_build_object('variant_id', current_setting('test.mug'), 'quantity', 2)));

  -- Validation.
  begin
    perform storefront.place_order(site, cart, '{"email":"nope","name":"Ann","payment":"manual:bank"}');
    raise exception 'FAIL: bad email';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform storefront.place_order(site, cart, '{"email":"ann@buyer.test","name":"Ann Buyer","address":{"country":"FR"},"payment":"manual:bank"}');
    raise exception 'FAIL: missing address';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform storefront.place_order(site, cart, '{"email":"ann@buyer.test","name":"Ann Buyer","address":{"line1":"1 rue","city":"Paris","postal_code":"75001","country":"FR"},"payment":"manual:cod"}');
    raise exception 'FAIL: disabled payment method';
  exception when invalid_parameter_value then null;
  end;

  -- Manual order: placed at once, numbered, stock reserved, cart closed.
  c := storefront.place_order(site, cart, '{"email":"Ann@Buyer.test","name":"Ann Buyer","phone":"0600","address":{"line1":"1 rue","city":"Paris","postal_code":"75001","country":"fr"},"payment":"manual:bank","accepts_marketing":true}');
  if c ->> 'number' <> '#0001' or c ->> 'state' <> 'placed' or (c ->> 'total')::int <> 5900 then raise exception 'FAIL: manual order: %', c; end if;
  perform set_config('test.order1', c ->> 'token', true);
  if storefront.cart(site, cart) is not null then raise exception 'FAIL: cart still open after order'; end if;
  c := storefront.get_order(site, current_setting('test.order1'));
  if c ->> 'instructions' <> 'IBAN FR76 0000' or c ->> 'financial_status' <> 'pending' or jsonb_array_length(c -> 'items') <> 2 then
    raise exception 'FAIL: order page: %', c;
  end if;
  if storefront.get_order(gen_random_uuid(), current_setting('test.order1')) is not null then raise exception 'FAIL: order via other site'; end if;

  -- The last units are gone: a new cart sees the mug as sold out.
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.mug'))));
  if c -> 'lines' -> 0 ->> 'error' <> 'sold_out' then raise exception 'FAIL: sold out not shown: %', c -> 'lines'; end if;
  begin
    perform storefront.place_order(site, (c ->> 'id')::uuid, '{"email":"bob@buyer.test","name":"Bob","address":{"line1":"1 rue","city":"Lyon","postal_code":"69001","country":"FR"},"payment":"manual:bank"}');
    raise exception 'FAIL: oversold';
  exception when invalid_parameter_value then null;
  end;

  -- Anonymous visitors can't read orders or call merchant actions.
  begin
    perform 1 from orders limit 1;
    raise exception 'FAIL: anon read orders';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare ws uuid := current_setting('test.ws')::uuid; v record; cust record;
begin
  select on_hand, reserved into v from inventory_levels where variant_id = current_setting('test.mug')::uuid;
  if v.on_hand <> 2 or v.reserved <> 2 then raise exception 'FAIL: reservation: %', row_to_json(v); end if;
  select * into cust from customers where workspace_id = ws and email = 'ann@buyer.test';
  if cust.orders_count <> 1 or cust.total_spent <> 5900 or not cust.accepts_email_marketing or cust.stage <> 'customer' or cust.first_name <> 'Ann' then
    raise exception 'FAIL: customer: %', row_to_json(cust);
  end if;
  if (select used_count from discounts where code = 'SAVE10' and workspace_id = ws) <> 1 then raise exception 'FAIL: discount usage'; end if;
  if (select shipping_address ->> 'country' from orders where public_token = current_setting('test.order1')) <> 'FR' then raise exception 'FAIL: address'; end if;
  -- Enable card payments (as the Stripe webhook would).
  update payment_settings set stripe_account_id = 'acct_test', stripe_charges_enabled = true where workspace_id = ws;
end $$;

-- Card checkout: waits for payment, then the webhook places it.
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; c jsonb; o jsonb;
begin
  if not (storefront.checkout_config(site) ->> 'card')::boolean then raise exception 'FAIL: card not offered'; end if;
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.candle'))));
  perform set_config('test.cart2', c ->> 'id', true);
  o := storefront.place_order(site, (c ->> 'id')::uuid, '{"email":"cara@buyer.test","name":"Cara","address":{"line1":"2 rue","city":"Nice","postal_code":"06000","country":"FR"},"payment":"stripe"}');
  if o ->> 'state' <> 'awaiting_payment' or o ->> 'number' !~ '^CHK-' or o ->> 'stripe_account' <> 'acct_test' then raise exception 'FAIL: card order: %', o; end if;
  perform set_config('test.order2', o ->> 'token', true);
  if storefront.cart(site, (c ->> 'id')::uuid) is null then raise exception 'FAIL: cart closed before payment'; end if;
  if not storefront.attach_checkout_session(site, o ->> 'token', 'cs_test_1') then raise exception 'FAIL: attach session'; end if;
  if storefront.attach_checkout_session(site, o ->> 'token', 'cs_test_other') is not null then raise exception 'FAIL: session replaced'; end if;
  if (o ->> 'total')::int <> 1700 then raise exception 'FAIL: light parcel goes by letter: %', o; end if;
  -- Candle (1 in stock) is held for this checkout.
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.candle'))));
  if c -> 'lines' -> 0 ->> 'error' <> 'sold_out' then raise exception 'FAIL: reserved stock still sellable'; end if;
  begin
    perform public.checkout_paid('stripe', 'cs_test_1', 1700, 'eur');
    raise exception 'FAIL: anon confirmed a payment';
  exception when insufficient_privilege then null;
  end;
end $$;

reset role;
do $$
declare v record; o orders;
begin
  begin
    perform public.checkout_paid('stripe', 'cs_test_1', 100, 'eur');
    raise exception 'FAIL: amount mismatch accepted';
  exception when invalid_parameter_value then null;
  end;
  perform public.checkout_paid('stripe', 'cs_test_1', 1700, 'eur', '{"id":"cs_test_1"}');
  perform public.checkout_paid('stripe', 'cs_test_1', 1700, 'eur');   -- retry: no-op
  select * into o from orders where public_token = current_setting('test.order2');
  if o.number <> '#0002' or o.financial_status <> 'paid' or o.checkout_state <> 'placed' then raise exception 'FAIL: paid order: %', row_to_json(o); end if;
  select on_hand, reserved into v from inventory_levels where variant_id = current_setting('test.candle')::uuid;
  if v.on_hand <> 0 or v.reserved <> 0 then raise exception 'FAIL: committed stock: %', row_to_json(v); end if;
  if (select count(*) from inventory_movements where reference_id = o.id and reason = 'sale') <> 1 then raise exception 'FAIL: sale movement'; end if;
  if (select jsonb_array_length(items) from carts where id = current_setting('test.cart2')::uuid) <> 0 then raise exception 'FAIL: cart not emptied after payment'; end if;

  -- Abandoned card checkout expires and gives its stock back.
  update inventory_levels set on_hand = 1 where variant_id = current_setting('test.candle')::uuid;
end $$;

set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; c jsonb; o jsonb;
begin
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.candle'))));
  o := storefront.place_order(site, (c ->> 'id')::uuid, '{"email":"dan@buyer.test","name":"Dan","address":{"line1":"3 rue","city":"Nice","postal_code":"06000","country":"FR"},"payment":"stripe"}');
  perform set_config('test.order3', o ->> 'token', true);
  perform set_config('test.cart3', c ->> 'id', true);
end $$;
reset role;
update orders set expires_at = now() - interval '1 minute' where public_token = current_setting('test.order3');
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; c jsonb; o jsonb;
begin
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.candle'))));
  o := storefront.place_order(site, (c ->> 'id')::uuid, '{"email":"eve@buyer.test","name":"Eve","address":{"line1":"4 rue","city":"Nice","postal_code":"06000","country":"FR"},"payment":"manual:bank"}');
  if o ->> 'number' <> '#0003' then raise exception 'FAIL: expired stock not released: %', o; end if;
  if storefront.get_order(site, current_setting('test.order3')) ->> 'state' <> 'expired' then raise exception 'FAIL: expired state'; end if;
end $$;

-- Merchant: mark paid, fulfil, cancel with restock; sales summary.
reset role;
set local role authenticated;
set local request.jwt.claim.sub = '90000000-0000-0000-0000-000000000001';
do $$
declare ws uuid := current_setting('test.ws')::uuid; o1 uuid; o3 uuid; v record; s record;
begin
  select id into o1 from orders where public_token = current_setting('test.order1');
  select id into o3 from orders where number = '#0003' and workspace_id = ws;
  if (select count(*) from orders where workspace_id = ws and checkout_state = 'placed') <> 3 then raise exception 'FAIL: placed orders visible'; end if;

  perform mark_order_paid(ws, o1);
  if (select financial_status from orders where id = o1) <> 'paid' then raise exception 'FAIL: mark paid'; end if;
  select on_hand, reserved into v from inventory_levels where variant_id = current_setting('test.mug')::uuid;
  if v.on_hand <> 0 or v.reserved <> 0 then raise exception 'FAIL: commit on paid: %', row_to_json(v); end if;
  perform fulfill_order(ws, o1, 'La Poste', 'LP123', 'https://track.example/LP123');
  if (select status::text || fulfillment_status::text from orders where id = o1) <> 'completedfulfilled' then raise exception 'FAIL: fulfil'; end if;
  begin
    perform fulfill_order(ws, o1);
    raise exception 'FAIL: double fulfil';
  exception when invalid_parameter_value then null;
  end;

  -- Pay on delivery: fulfilling takes the stock off the shelf; cancelling with restock puts it back.
  perform fulfill_order(ws, o3);
  select on_hand, reserved into v from inventory_levels where variant_id = current_setting('test.candle')::uuid;
  if v.on_hand <> 0 or v.reserved <> 0 then raise exception 'FAIL: commit on fulfil: %', row_to_json(v); end if;
  perform cancel_order(ws, o3, true);
  select on_hand, reserved into v from inventory_levels where variant_id = current_setting('test.candle')::uuid;
  if v.on_hand <> 1 then raise exception 'FAIL: restock: %', row_to_json(v); end if;
  if (select financial_status from orders where id = o3) <> 'voided' then raise exception 'FAIL: cancel voids unpaid'; end if;

  select * into s from sales_summary(ws, 30);
  if s.revenue <> 5900 + 1700 or s.orders <> 3 or s.unpaid <> 0 then raise exception 'FAIL: summary: %', row_to_json(s); end if;
end $$;

-- Coming back from an abandoned card payment: re-checkout from the same cart replaces the hold;
-- a card page that never opened gives the stock back at once.
reset role;
set local role anon;
do $$
declare site uuid := current_setting('test.site')::uuid; c jsonb; o1 jsonb; o2 jsonb; addr text := '"address":{"line1":"5 rue","city":"Nice","postal_code":"06000","country":"FR"}';
begin
  c := storefront.cart_update(site, null, jsonb_build_object('add', jsonb_build_object('variant_id', current_setting('test.candle'))));
  o1 := storefront.place_order(site, (c ->> 'id')::uuid, ('{"email":"fay@buyer.test","name":"Fay",' || addr || ',"payment":"stripe"}')::jsonb);
  o2 := storefront.place_order(site, (c ->> 'id')::uuid, ('{"email":"fay@buyer.test","name":"Fay",' || addr || ',"payment":"stripe"}')::jsonb);
  if storefront.get_order(site, o1 ->> 'token') ->> 'state' <> 'expired' then raise exception 'FAIL: first attempt still holds stock'; end if;
  perform storefront.cancel_checkout(site, o2 ->> 'token');
  if storefront.get_order(site, o2 ->> 'token') ->> 'state' <> 'expired' then raise exception 'FAIL: cancel_checkout'; end if;
  c := storefront.cart(site, (c ->> 'id')::uuid);
  if c -> 'lines' -> 0 ->> 'error' is not null then raise exception 'FAIL: stock not back after cancel: %', c -> 'lines'; end if;
end $$;
reset role;
do $$ begin
  if (select reserved from inventory_levels where variant_id = current_setting('test.candle')::uuid) <> 0 then raise exception 'FAIL: reservations leaked'; end if;
end $$;

-- Another workspace's member can't touch these orders.
reset role;
insert into auth.users(id,email) values ('90000000-0000-0000-0000-000000000002','x@other.test');
set local role authenticated;
set local request.jwt.claim.sub = '90000000-0000-0000-0000-000000000002';
do $$
declare ws uuid := current_setting('test.ws')::uuid; o1 uuid;
begin
  perform create_workspace('Other', 'other-shop');
  if exists (select 1 from orders) then raise exception 'FAIL: orders leak across workspaces'; end if;
  begin
    perform cancel_order(ws, gen_random_uuid());
    raise exception 'FAIL: foreign cancel';
  exception when insufficient_privilege then null;
  end;
end $$;

rollback;
