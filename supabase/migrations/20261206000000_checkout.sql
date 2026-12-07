-- =============================================================================
-- Sprint 5: carts, server-side pricing, checkout, payments, orders.
--
-- Money flow:
--   cart (anon, by unguessable id) → storefront.place_order: reprice on the
--   server, reserve stock (a conditional UPDATE, so the last unit can't be sold
--   twice), create customer + order + pending payment.
--   Manual payment (bank transfer, pay on delivery): the order is placed at once;
--   the merchant marks it paid. Card (Stripe Checkout): the order waits for the
--   webhook (checkout_paid, service role) and expires otherwise, releasing stock.
--   Reserved stock is committed (on_hand decremented) when the order is paid or
--   fulfilled, and released when it's cancelled or the checkout expires.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table payment_settings (
  workspace_id            uuid primary key references workspaces(id) on delete cascade,
  manual_methods          jsonb not null default '[]'::jsonb,  -- [{id, label, instructions, enabled}]
  stripe_account_id       text,
  stripe_charges_enabled  boolean not null default false,
  stripe_details_submitted boolean not null default false,
  updated_at              timestamptz not null default now()
);
alter table payment_settings enable row level security;
create policy tenant_read on payment_settings for select to authenticated using (app.has_permission(workspace_id, 'orders.read'));
create policy tenant_write on payment_settings for all to authenticated
  using (app.has_permission(workspace_id, 'settings.write')) with check (app.has_permission(workspace_id, 'settings.write'));

-- Stripe fields come from Stripe (server-side), never from a merchant's session: a merchant
-- can't switch card payments on by editing the row.
create or replace function app.payment_settings_guard() returns trigger
language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    if tg_op = 'INSERT' then
      new.stripe_account_id := null; new.stripe_charges_enabled := false; new.stripe_details_submitted := false;
    else
      new.stripe_account_id := old.stripe_account_id; new.stripe_charges_enabled := old.stripe_charges_enabled;
      new.stripe_details_submitted := old.stripe_details_submitted;
    end if;
  end if;
  if jsonb_typeof(new.manual_methods) <> 'array' or jsonb_array_length(new.manual_methods) > 10 then
    raise exception 'Up to 10 payment methods' using errcode = '22023';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger payment_settings_guard before insert or update on payment_settings for each row execute function app.payment_settings_guard();

create table inventory_reservations (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  order_id      uuid not null references orders(id) on delete cascade,
  variant_id    uuid not null references product_variants(id) on delete cascade,
  location_id   uuid not null references inventory_locations(id) on delete cascade,
  quantity      integer not null check (quantity > 0),
  status        text not null default 'active' check (status in ('active','committed','released')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index on inventory_reservations (order_id);
alter table inventory_reservations enable row level security;
create policy tenant_read on inventory_reservations for select to authenticated using (app.has_permission(workspace_id, 'orders.read'));
-- Written only by the checkout functions below.

alter table orders
  add column checkout_state text not null default 'placed' check (checkout_state in ('awaiting_payment','placed','expired')),
  add column payment_method text,           -- 'manual:<id>' | 'stripe'
  add column expires_at timestamptz,        -- awaiting_payment only
  add column cart_id uuid references carts(id) on delete set null;
create index orders_awaiting on orders (expires_at) where checkout_state = 'awaiting_payment';
alter table order_items add column image_path text;

-- Only placed orders count as orders in the dashboard.
create index orders_placed on orders (workspace_id, placed_at desc) where checkout_state = 'placed';

-- -----------------------------------------------------------------------------
-- Pricing: the single source of truth for what a cart costs.
-- -----------------------------------------------------------------------------
create or replace function app.default_location(p_ws uuid) returns uuid
language plpgsql security definer set search_path = public as $$
declare v uuid;
begin
  select id into v from inventory_locations where workspace_id = p_ws and is_default limit 1;
  if v is null then
    insert into inventory_locations (workspace_id, name, is_default) values (p_ws, 'Default location', true) returning id into v;
  end if;
  return v;
end $$;

-- Splits p_amount over p_weights proportionally (largest remainder), so the parts add up exactly.
create or replace function app.allocate(p_amount bigint, p_weights bigint[]) returns bigint[]
language plpgsql immutable as $$
declare
  total bigint := 0; parts bigint[] := '{}'; rems numeric[] := '{}'; given bigint := 0; i int; best int; w bigint;
begin
  foreach w in array coalesce(p_weights, '{}') loop total := total + w; end loop;
  if total = 0 or p_amount = 0 then
    return array_fill(0::bigint, array[coalesce(array_length(p_weights, 1), 0)]);
  end if;
  for i in 1 .. array_length(p_weights, 1) loop
    parts := parts || floor(p_amount::numeric * p_weights[i] / total)::bigint;
    rems := rems || (p_amount::numeric * p_weights[i] / total - floor(p_amount::numeric * p_weights[i] / total));
    given := given + parts[i];
  end loop;
  while given < p_amount loop
    best := 1;
    for i in 2 .. array_length(rems, 1) loop if rems[i] > rems[best] then best := i; end if; end loop;
    parts[best] := parts[best] + 1; rems[best] := -1; given := given + 1;
  end loop;
  return parts;
end $$;

create or replace function app.price_cart(p_ws uuid, p_items jsonb, p_codes text[], p_country text, p_rate uuid)
returns jsonb
language plpgsql stable security definer set search_path = public, app as $$
declare
  v_currency char(3);
  v_lines jsonb := '[]';
  v_errors jsonb := '[]';
  v_line record;
  v_subtotal bigint := 0;
  v_weight int := 0;
  v_requires_shipping boolean := false;
  v_discount discounts;
  v_code text;
  v_discount_amount bigint := 0;
  v_free_shipping boolean := false;
  v_eligible bigint := 0;
  v_alloc bigint[];
  v_weights bigint[] := '{}';
  v_after bigint;
  v_options jsonb := '[]';
  v_shipping jsonb := null;
  v_shipping_amount bigint := 0;
  v_zones int;
  v_country text := upper(nullif(trim(coalesce(p_country, '')), ''));
  v_tax_lines jsonb := '[]';
  v_tax_exclusive bigint := 0;
  v_tax_total bigint := 0;
  v_rate tax_rates;
  v_base bigint;
  v_t bigint;
  i int;
  v_line_tax bigint[];
begin
  select default_currency into v_currency from workspaces where id = p_ws;

  -- Lines: merge duplicates, only active products of this workspace, quantities 1..99.
  for v_line in
    with req as (
      select (e ->> 'variant_id')::uuid as variant_id, sum(greatest(least(coalesce((e ->> 'quantity')::int, 1), 99), 0))::int as qty
      from jsonb_array_elements(coalesce(p_items, '[]')) e
      where (e ->> 'variant_id') ~ '^[0-9a-f-]{36}$'
      group by 1
    )
    select v.id as variant_id, p.id as product_id, p.title, v.title as variant_title, v.sku, v.price, p.kind,
           least(r.qty, 99) as qty, coalesce(v.weight_grams, 0) as weight, p.handle::text as handle,
           (v.track_inventory and not v.allow_backorder) as limited,
           coalesce((select sum(il.on_hand - il.reserved) from inventory_levels il where il.variant_id = v.id), 0)::int as available,
           (select a.storage_path from product_media pm join assets a on a.id = pm.asset_id where pm.product_id = p.id order by pm.position limit 1) as image
    from req r
    join product_variants v on v.id = r.variant_id and v.workspace_id = p_ws
    join products p on p.id = v.product_id and p.status = 'active'
    where r.qty > 0
    order by p.title, v.position
  loop
    v_lines := v_lines || jsonb_build_object(
      'variant_id', v_line.variant_id, 'product_id', v_line.product_id, 'handle', v_line.handle,
      'title', v_line.title, 'variant_title', case when v_line.variant_title = 'Default' then null else v_line.variant_title end,
      'sku', v_line.sku, 'image', v_line.image, 'kind', v_line.kind,
      'unit_price', v_line.price, 'quantity', v_line.qty, 'line_total', v_line.price * v_line.qty,
      'available', case when v_line.limited then greatest(v_line.available, 0) else null end,
      'error', case
        when v_line.limited and v_line.available <= 0 then 'sold_out'
        when v_line.limited and v_line.available < v_line.qty then 'insufficient'
      end);
    v_subtotal := v_subtotal + v_line.price * v_line.qty;
    v_weight := v_weight + v_line.weight * v_line.qty;
    v_requires_shipping := v_requires_shipping or v_line.kind = 'physical';
  end loop;

  if exists (select 1 from jsonb_array_elements(v_lines) l where l ->> 'error' is not null) then
    v_errors := v_errors || '["stock"]'::jsonb;
  end if;

  -- Discount: the first code that applies.
  foreach v_code in array coalesce(p_codes, '{}') loop
    select * into v_discount from discounts d
     where d.workspace_id = p_ws and d.code = trim(v_code)::citext
       and d.starts_at <= now() and (d.ends_at is null or d.ends_at > now())
       and (d.usage_limit is null or d.used_count < d.usage_limit);
    if v_discount.id is null then
      v_errors := v_errors || jsonb_build_array('discount_invalid');
      continue;
    end if;
    if v_discount.min_subtotal is not null and v_subtotal < v_discount.min_subtotal then
      v_errors := v_errors || jsonb_build_array('discount_min_subtotal');
      v_discount := null;
      continue;
    end if;
    exit;
  end loop;

  -- Eligible lines (all products, or a list of product ids).
  select coalesce(array_agg(case when v_discount.id is null then 0
                                 when coalesce((v_discount.applies_to ->> 'all')::boolean, false) then (l ->> 'line_total')::bigint
                                 when v_discount.applies_to -> 'product_ids' ? (l ->> 'product_id') then (l ->> 'line_total')::bigint
                                 else 0 end order by ord), '{}')
    into v_weights
    from jsonb_array_elements(v_lines) with ordinality as t(l, ord);
  select coalesce(sum(w), 0) into v_eligible from unnest(v_weights) w;

  if v_discount.id is not null then
    if v_discount.type = 'percentage' then
      v_discount_amount := round(v_eligible::numeric * least(v_discount.value, 10000) / 10000);
    elsif v_discount.type = 'fixed_amount' then
      v_discount_amount := least(v_discount.value, v_eligible);
    else
      v_free_shipping := true;
    end if;
    v_alloc := app.allocate(v_discount_amount, v_weights);
    for i in 1 .. coalesce(array_length(v_alloc, 1), 0) loop
      v_lines := jsonb_set(v_lines, array[(i - 1)::text, 'discount'], to_jsonb(v_alloc[i]));
    end loop;
  end if;
  v_after := v_subtotal - v_discount_amount;

  -- Shipping: rates of the zone covering the country; free when no zones exist yet.
  if v_requires_shipping then
    select count(*) into v_zones from shipping_zones where workspace_id = p_ws;
    if v_zones = 0 then
      v_options := jsonb_build_array(jsonb_build_object('id', null, 'name', 'Standard shipping', 'amount', 0, 'estimate', null));
    elsif v_country is not null then
      select coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'name', r.name, 'amount', r.price, 'estimate', r.delivery_estimate) order by r.price, r.name), '[]')
        into v_options
        from shipping_rates r join shipping_zones z on z.id = r.zone_id
       where r.workspace_id = p_ws and v_country = any(z.countries)
         and (r.min_subtotal is null or v_after >= r.min_subtotal)
         and (r.max_subtotal is null or v_after <= r.max_subtotal)
         and (r.min_weight_grams is null or v_weight >= r.min_weight_grams)
         and (r.max_weight_grams is null or v_weight <= r.max_weight_grams);
      if jsonb_array_length(v_options) = 0 then v_errors := v_errors || '["no_shipping"]'::jsonb; end if;
    end if;
    if jsonb_array_length(v_options) > 0 then
      select o into v_shipping from jsonb_array_elements(v_options) o
       where p_rate is not null and o ->> 'id' = p_rate::text limit 1;
      v_shipping := coalesce(v_shipping, v_options -> 0);
      v_shipping_amount := case when v_free_shipping then 0 else (v_shipping ->> 'amount')::bigint end;
      v_shipping := v_shipping || jsonb_build_object('amount', v_shipping_amount);
    end if;
  end if;

  -- Taxes: rates for the country (or for every country), inclusive or added on top.
  v_line_tax := array_fill(0::bigint, array[jsonb_array_length(v_lines)]);
  for v_rate in
    select * from tax_rates
     where workspace_id = p_ws and (country is null or country = v_country)
     order by priority, name
  loop
    v_base := 0;
    for i in 0 .. jsonb_array_length(v_lines) - 1 loop
      if v_rate.applies_to in ('all', v_lines -> i ->> 'kind') then
        v_t := ((v_lines -> i ->> 'line_total')::bigint - coalesce((v_lines -> i ->> 'discount')::bigint, 0));
        v_base := v_base + v_t;
        v_line_tax[i + 1] := v_line_tax[i + 1] + case when v_rate.is_inclusive
          then round(v_t::numeric * v_rate.rate_bps / (10000 + v_rate.rate_bps)) else round(v_t::numeric * v_rate.rate_bps / 10000) end;
      end if;
    end loop;
    if v_rate.applies_to in ('all', 'shipping') then v_base := v_base + v_shipping_amount; end if;
    continue when v_base = 0;
    v_t := case when v_rate.is_inclusive then round(v_base::numeric * v_rate.rate_bps / (10000 + v_rate.rate_bps))
                else round(v_base::numeric * v_rate.rate_bps / 10000) end;
    v_tax_lines := v_tax_lines || jsonb_build_object('name', v_rate.name, 'rate_bps', v_rate.rate_bps, 'amount', v_t, 'inclusive', v_rate.is_inclusive);
    v_tax_total := v_tax_total + v_t;
    if not v_rate.is_inclusive then v_tax_exclusive := v_tax_exclusive + v_t; end if;
  end loop;
  for i in 1 .. coalesce(array_length(v_line_tax, 1), 0) loop
    v_lines := jsonb_set(v_lines, array[(i - 1)::text, 'tax'], to_jsonb(v_line_tax[i]));
  end loop;

  return jsonb_build_object(
    'currency', v_currency,
    'lines', v_lines,
    'item_count', (select coalesce(sum((l ->> 'quantity')::int), 0) from jsonb_array_elements(v_lines) l),
    'subtotal', v_subtotal,
    'discount', case when v_discount.id is null then null else jsonb_build_object('code', v_discount.code::text, 'type', v_discount.type, 'amount', v_discount_amount, 'free_shipping', v_free_shipping) end,
    'requires_shipping', v_requires_shipping,
    'shipping_options', v_options,
    'shipping', v_shipping,
    'tax_lines', v_tax_lines,
    'tax_total', v_tax_total,
    'total', v_after + v_shipping_amount + v_tax_exclusive,
    'errors', v_errors
  );
end $$;

-- -----------------------------------------------------------------------------
-- Stock: reserve / commit / release (internal; called by the functions below)
-- -----------------------------------------------------------------------------
create or replace function app.reserve_stock(p_ws uuid, p_order uuid, p_variant uuid, p_qty int, p_title text)
returns void language plpgsql security definer set search_path = public, app as $$
declare v_loc uuid := app.default_location(p_ws); v_limited boolean;
begin
  select track_inventory and not allow_backorder into v_limited from product_variants where id = p_variant;
  if not coalesce(v_limited, false) then return; end if;
  insert into inventory_levels (variant_id, location_id, workspace_id, on_hand) values (p_variant, v_loc, p_ws, 0)
  on conflict do nothing;
  -- One statement: the row lock + re-check makes concurrent buyers of the last unit queue up; only one wins.
  update inventory_levels set reserved = reserved + p_qty, updated_at = now()
   where variant_id = p_variant and location_id = v_loc and on_hand - reserved >= p_qty;
  if not found then
    raise exception '% just sold out. Update your cart and try again.', p_title using errcode = '22023';
  end if;
  insert into inventory_reservations (workspace_id, order_id, variant_id, location_id, quantity)
  values (p_ws, p_order, p_variant, v_loc, p_qty);
end $$;

create or replace function app.commit_stock(p_order uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare r inventory_reservations;
begin
  for r in select * from inventory_reservations where order_id = p_order and status = 'active' for update loop
    update inventory_levels set on_hand = on_hand - r.quantity, reserved = reserved - r.quantity, updated_at = now()
     where variant_id = r.variant_id and location_id = r.location_id;
    insert into inventory_movements (workspace_id, variant_id, location_id, delta, reason, reference_id, actor_user_id)
    values (r.workspace_id, r.variant_id, r.location_id, -r.quantity, 'sale', p_order, auth.uid());
    update inventory_reservations set status = 'committed', updated_at = now() where id = r.id;
  end loop;
end $$;

create or replace function app.release_stock(p_order uuid, p_restock_committed boolean default false) returns void
language plpgsql security definer set search_path = public, app as $$
declare r inventory_reservations;
begin
  for r in select * from inventory_reservations where order_id = p_order and status in ('active', 'committed') for update loop
    if r.status = 'active' then
      update inventory_levels set reserved = reserved - r.quantity, updated_at = now()
       where variant_id = r.variant_id and location_id = r.location_id;
    elsif p_restock_committed then
      update inventory_levels set on_hand = on_hand + r.quantity, updated_at = now()
       where variant_id = r.variant_id and location_id = r.location_id;
      insert into inventory_movements (workspace_id, variant_id, location_id, delta, reason, reference_id, actor_user_id)
      values (r.workspace_id, r.variant_id, r.location_id, r.quantity, 'cancel', p_order, auth.uid());
    else
      continue;
    end if;
    update inventory_reservations set status = 'released', updated_at = now() where id = r.id;
  end loop;
end $$;

-- Placed: final number, discount usage, customer stats, cart emptied.
create or replace function app.order_placed(p_order uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare o orders;
begin
  select * into o from orders where id = p_order for update;
  if o.checkout_state = 'placed' then return; end if;
  update orders set checkout_state = 'placed', number = app.next_number(o.workspace_id, 'order'), placed_at = now(), expires_at = null
   where id = p_order;
  update discounts set used_count = used_count + 1
   where workspace_id = o.workspace_id and code = any(o.discount_codes::citext[]);
  update customers set orders_count = orders_count + 1, total_spent = total_spent + o.total, last_order_at = now(),
                       stage = case when orders_count >= 1 then 'repeat'::app.customer_stage else 'customer'::app.customer_stage end
   where id = o.customer_id;
  update carts set items = '[]', discount_codes = '{}', recovered_order_id = p_order where id = o.cart_id;
end $$;

-- An unpaid card checkout ends: its stock goes back on sale.
create or replace function app.expire_order(p_order uuid) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  perform app.release_stock(p_order);
  update orders set checkout_state = 'expired', financial_status = 'voided', expires_at = null where id = p_order;
  update payments set status = 'failed' where order_id = p_order and status = 'pending';
end $$;

-- Lazily expire abandoned card checkouts (no cron needed).
create or replace function app.expire_checkouts(p_ws uuid) returns void
language plpgsql security definer set search_path = public, app as $$
declare o record;
begin
  for o in select id from orders where workspace_id = p_ws and checkout_state = 'awaiting_payment' and expires_at < now()
           for update skip locked loop
    perform app.expire_order(o.id);
  end loop;
end $$;

revoke execute on function app.default_location(uuid), app.allocate(bigint, bigint[]), app.price_cart(uuid, jsonb, text[], text, uuid),
  app.reserve_stock(uuid, uuid, uuid, int, text), app.commit_stock(uuid), app.release_stock(uuid, boolean), app.order_placed(uuid),
  app.expire_checkouts(uuid), app.expire_order(uuid) from public;

-- -----------------------------------------------------------------------------
-- Storefront API (anon): cart, checkout config, place order, order status
-- -----------------------------------------------------------------------------
create or replace function storefront.site_workspace(p_site uuid) returns uuid
language sql stable security definer set search_path = public as $$
  select workspace_id from sites where id = p_site and status = 'published';
$$;

create or replace function storefront.cart(p_site uuid, p_cart uuid, p_country text default null, p_rate uuid default null)
returns jsonb language plpgsql stable security definer set search_path = public, app as $$
declare c carts; v_ws uuid := storefront.site_workspace(p_site);
begin
  if v_ws is null or p_cart is null then return null; end if;
  select * into c from carts where id = p_cart and site_id = p_site and recovered_order_id is null;
  if c.id is null then return null; end if;
  return jsonb_build_object('id', c.id, 'email', c.email, 'codes', to_jsonb(c.discount_codes))
         || app.price_cart(v_ws, c.items, c.discount_codes, p_country, p_rate);
end $$;

-- p_op: {"add": {"variant_id", "quantity"}} | {"set": {"variant_id", "quantity"}} | {"code": "SAVE10" | null} | {"email": "..."}
create or replace function storefront.cart_update(p_site uuid, p_cart uuid, p_op jsonb)
returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  c carts; v_ws uuid := storefront.site_workspace(p_site); v_variant uuid; v_qty int; v_items jsonb;
begin
  if v_ws is null then raise exception 'Store not found' using errcode = 'P0002'; end if;
  select * into c from carts where id = p_cart and site_id = p_site and recovered_order_id is null for update;
  if c.id is null then
    insert into carts (workspace_id, site_id, currency) select v_ws, p_site, default_currency from workspaces where id = v_ws returning * into c;
  end if;
  v_items := c.items;

  if p_op ? 'add' or p_op ? 'set' then
    v_variant := nullif(coalesce(p_op -> 'add', p_op -> 'set') ->> 'variant_id', '')::uuid;
    v_qty := coalesce((coalesce(p_op -> 'add', p_op -> 'set') ->> 'quantity')::int, 1);
    if not exists (select 1 from product_variants v join products p on p.id = v.product_id and p.status = 'active'
                    where v.id = v_variant and v.workspace_id = v_ws) then
      raise exception 'This product is no longer available' using errcode = '22023';
    end if;
    if p_op ? 'add' then
      v_qty := v_qty + coalesce((select (e ->> 'quantity')::int from jsonb_array_elements(v_items) e where e ->> 'variant_id' = v_variant::text), 0);
    end if;
    v_qty := least(greatest(v_qty, 0), 99);
    select coalesce(jsonb_agg(e), '[]') into v_items from jsonb_array_elements(v_items) e where e ->> 'variant_id' <> v_variant::text;
    if v_qty > 0 then v_items := v_items || jsonb_build_array(jsonb_build_object('variant_id', v_variant, 'quantity', v_qty)); end if;
    if jsonb_array_length(v_items) > 50 then raise exception 'Your cart is full' using errcode = '22023'; end if;
    update carts set items = v_items where id = c.id;
  elsif p_op ? 'code' then
    update carts set discount_codes = case when nullif(trim(p_op ->> 'code'), '') is null then '{}' else array[upper(left(trim(p_op ->> 'code'), 40))] end
     where id = c.id;
  elsif p_op ? 'email' then
    update carts set email = nullif(left(trim(p_op ->> 'email'), 254), '') where id = c.id;
  end if;
  return storefront.cart(p_site, c.id);
end $$;

create or replace function storefront.checkout_config(p_site uuid)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'card', coalesce(ps.stripe_charges_enabled and ps.stripe_account_id is not null, false),
    'stripe_account', case when ps.stripe_charges_enabled then ps.stripe_account_id end,
    'manual', coalesce((select jsonb_agg(jsonb_build_object('id', m ->> 'id', 'label', m ->> 'label', 'instructions', m ->> 'instructions'))
                        from jsonb_array_elements(ps.manual_methods) m where coalesce((m ->> 'enabled')::boolean, true)), '[]'),
    'countries', coalesce((select jsonb_agg(distinct c order by c) from shipping_zones z, unnest(z.countries) c where z.workspace_id = s.workspace_id), '[]'),
    'country', w.country
  )
  from sites s join workspaces w on w.id = s.workspace_id
  left join payment_settings ps on ps.workspace_id = s.workspace_id
  where s.id = p_site and s.status = 'published';
$$;

-- p_details: {email, name, phone?, address: {line1, line2?, city, postal_code, region?, country}, shipping_rate_id?,
--             payment: 'stripe' | 'manual:<id>', accepts_marketing?, note?}
create or replace function storefront.place_order(p_site uuid, p_cart uuid, p_details jsonb)
returns jsonb language plpgsql security definer set search_path = public, app as $$
declare
  v_ws uuid := storefront.site_workspace(p_site);
  c carts;
  v_price jsonb;
  v_email text := lower(trim(coalesce(p_details ->> 'email', '')));
  v_name text := left(trim(coalesce(p_details ->> 'name', '')), 120);
  v_addr jsonb := p_details -> 'address';
  v_country text := upper(trim(coalesce(p_details -> 'address' ->> 'country', '')));
  v_payment text := coalesce(p_details ->> 'payment', '');
  v_manual jsonb;
  v_settings payment_settings;
  v_customer uuid;
  v_order orders;
  v_line jsonb;
  v_is_card boolean;
begin
  if v_ws is null then raise exception 'Store not found' using errcode = 'P0002'; end if;
  perform app.expire_checkouts(v_ws);
  select * into c from carts where id = p_cart and site_id = p_site and recovered_order_id is null for update;
  if c.id is null or jsonb_array_length(c.items) = 0 then raise exception 'Your cart is empty' using errcode = '22023'; end if;
  -- Back from an abandoned card payment: that attempt's hold is replaced by this one.
  perform app.expire_order(o.id) from orders o where o.cart_id = c.id and o.checkout_state = 'awaiting_payment';

  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or length(v_email) > 254 then raise exception 'Enter a valid email address' using errcode = '22023'; end if;
  if length(v_name) < 2 then raise exception 'Enter your name' using errcode = '22023'; end if;

  v_price := app.price_cart(v_ws, c.items, c.discount_codes, v_country, nullif(p_details ->> 'shipping_rate_id', '')::uuid);
  if jsonb_array_length(v_price -> 'lines') = 0 then raise exception 'Your cart is empty' using errcode = '22023'; end if;
  if (v_price -> 'errors') ? 'stock' then raise exception 'Some items are no longer available in that quantity. Check your cart.' using errcode = '22023'; end if;
  if (v_price -> 'errors') ? 'discount_invalid' or (v_price -> 'errors') ? 'discount_min_subtotal' then
    raise exception 'Your discount code no longer applies. Remove it to continue.' using errcode = '22023';
  end if;
  if (v_price ->> 'requires_shipping')::boolean then
    if v_country !~ '^[A-Z]{2}$' or coalesce(trim(v_addr ->> 'line1'), '') = '' or coalesce(trim(v_addr ->> 'city'), '') = ''
       or coalesce(trim(v_addr ->> 'postal_code'), '') = '' then
      raise exception 'Enter your full shipping address' using errcode = '22023';
    end if;
    if (v_price -> 'errors') ? 'no_shipping' or v_price -> 'shipping' is null then
      raise exception 'We don''t ship to this country yet' using errcode = '22023';
    end if;
  end if;

  select * into v_settings from payment_settings where workspace_id = v_ws;
  v_is_card := v_payment = 'stripe';
  if v_is_card then
    if not coalesce(v_settings.stripe_charges_enabled, false) then raise exception 'Card payments aren''t available' using errcode = '22023'; end if;
  else
    select m into v_manual from jsonb_array_elements(coalesce(v_settings.manual_methods, '[]')) m
     where 'manual:' || (m ->> 'id') = v_payment and coalesce((m ->> 'enabled')::boolean, true);
    if v_manual is null then raise exception 'Choose a payment method' using errcode = '22023'; end if;
  end if;

  insert into customers (workspace_id, email, first_name, last_name, phone, source, accepts_email_marketing, stage)
  values (v_ws, v_email, split_part(v_name, ' ', 1), nullif(substr(v_name, length(split_part(v_name, ' ', 1)) + 2), ''),
          nullif(left(trim(coalesce(p_details ->> 'phone', '')), 40), ''), 'storefront', coalesce((p_details ->> 'accepts_marketing')::boolean, false), 'lead')
  on conflict (workspace_id, email) where email is not null and deleted_at is null
  do update set accepts_email_marketing = customers.accepts_email_marketing or excluded.accepts_email_marketing,
                phone = coalesce(excluded.phone, customers.phone), updated_at = now()
  returning id into v_customer;

  insert into orders (workspace_id, site_id, number, customer_id, email, phone, currency, subtotal, discount_total, shipping_total,
                      tax_total, total, shipping_address, billing_address, shipping_method, discount_codes, tax_lines, source,
                      notes, checkout_state, payment_method, expires_at, cart_id)
  values (v_ws, p_site, 'CHK-' || encode(extensions.gen_random_bytes(5), 'hex'), v_customer, v_email, nullif(trim(coalesce(p_details ->> 'phone', '')), ''),
          v_price ->> 'currency', (v_price ->> 'subtotal')::bigint, coalesce((v_price -> 'discount' ->> 'amount')::bigint, 0),
          coalesce((v_price -> 'shipping' ->> 'amount')::bigint, 0), (v_price ->> 'tax_total')::bigint, (v_price ->> 'total')::bigint,
          case when (v_price ->> 'requires_shipping')::boolean then jsonb_build_object(
            'name', v_name, 'line1', left(trim(v_addr ->> 'line1'), 200), 'line2', nullif(left(trim(coalesce(v_addr ->> 'line2', '')), 200), ''),
            'city', left(trim(v_addr ->> 'city'), 100), 'postal_code', left(trim(v_addr ->> 'postal_code'), 20),
            'region', nullif(left(trim(coalesce(v_addr ->> 'region', '')), 100), ''), 'country', v_country) end,
          null, v_price -> 'shipping',
          case when v_price -> 'discount' is null then '{}' else array[v_price -> 'discount' ->> 'code'] end,
          v_price -> 'tax_lines', 'storefront', nullif(left(trim(coalesce(p_details ->> 'note', '')), 1000), ''),
          'awaiting_payment',   -- manual orders move to placed just below
          v_payment, case when v_is_card then now() + interval '35 minutes' end, c.id)
  returning * into v_order;

  for v_line in select * from jsonb_array_elements(v_price -> 'lines') loop
    insert into order_items (workspace_id, order_id, product_id, variant_id, title, variant_title, sku, quantity, unit_price,
                             discount_total, tax_total, total, image_path)
    values (v_ws, v_order.id, (v_line ->> 'product_id')::uuid, (v_line ->> 'variant_id')::uuid, v_line ->> 'title', v_line ->> 'variant_title',
            v_line ->> 'sku', (v_line ->> 'quantity')::int, (v_line ->> 'unit_price')::bigint, coalesce((v_line ->> 'discount')::bigint, 0),
            coalesce((v_line ->> 'tax')::bigint, 0), (v_line ->> 'line_total')::bigint - coalesce((v_line ->> 'discount')::bigint, 0), v_line ->> 'image');
    perform app.reserve_stock(v_ws, v_order.id, (v_line ->> 'variant_id')::uuid, (v_line ->> 'quantity')::int, v_line ->> 'title');
  end loop;

  insert into payments (workspace_id, order_id, gateway, status, amount, currency, method)
  values (v_ws, v_order.id, case when v_is_card then 'stripe' else 'manual' end, 'pending', v_order.total, v_order.currency,
          case when v_is_card then 'card' else v_manual ->> 'id' end);

  update carts set email = v_email where id = c.id;
  if not v_is_card then
    perform app.order_placed(v_order.id);
    select * into v_order from orders where id = v_order.id;
  end if;

  return jsonb_build_object('token', v_order.public_token, 'number', v_order.number, 'total', v_order.total, 'currency', v_order.currency,
                            'state', v_order.checkout_state, 'email', v_email, 'lines', v_price -> 'lines',
                            'stripe_account', case when v_is_card then v_settings.stripe_account_id end);
end $$;

-- Links the Stripe Checkout Session to the pending card payment (storefront server, right after creating it).
create or replace function storefront.attach_checkout_session(p_site uuid, p_token text, p_session text)
returns boolean language sql security definer set search_path = public as $$
  with o as (select id from orders where site_id = p_site and public_token = p_token and checkout_state = 'awaiting_payment')
  update payments set gateway_ref = left(p_session, 255)
   where order_id = (select id from o) and gateway = 'stripe' and status = 'pending' and gateway_ref is null
  returning true;
$$;

-- The card payment page couldn't be opened: give the stock back right away.
create or replace function storefront.cancel_checkout(p_site uuid, p_token text)
returns void language plpgsql security definer set search_path = public, app as $$
declare v_id uuid;
begin
  select o.id into v_id from orders o where o.site_id = p_site and o.public_token = p_token and o.checkout_state = 'awaiting_payment'
     and not exists (select 1 from payments p where p.order_id = o.id and p.gateway_ref is not null)
   for update;
  if v_id is not null then perform app.expire_order(v_id); end if;
end $$;

create or replace function storefront.get_order(p_site uuid, p_token text)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'number', o.number, 'state', o.checkout_state, 'status', o.status, 'financial_status', o.financial_status,
    'fulfillment_status', o.fulfillment_status, 'email', o.email, 'currency', o.currency,
    'subtotal', o.subtotal, 'discount_total', o.discount_total, 'shipping_total', o.shipping_total, 'tax_total', o.tax_total,
    'tax_lines', o.tax_lines, 'total', o.total, 'shipping_address', o.shipping_address, 'shipping_method', o.shipping_method,
    'placed_at', o.placed_at, 'payment_method', o.payment_method,
    'instructions', (select m ->> 'instructions' from payment_settings ps, jsonb_array_elements(ps.manual_methods) m
                     where ps.workspace_id = o.workspace_id and 'manual:' || (m ->> 'id') = o.payment_method),
    'payment_label', (select m ->> 'label' from payment_settings ps, jsonb_array_elements(ps.manual_methods) m
                      where ps.workspace_id = o.workspace_id and 'manual:' || (m ->> 'id') = o.payment_method),
    'items', (select coalesce(jsonb_agg(jsonb_build_object('title', i.title, 'variant_title', i.variant_title, 'quantity', i.quantity,
                     'unit_price', i.unit_price, 'total', i.total, 'image', i.image_path) order by i.title), '[]')
              from order_items i where i.order_id = o.id),
    'tracking', (select jsonb_agg(jsonb_build_object('carrier', f.carrier, 'number', f.tracking_number, 'url', f.tracking_url)) from fulfillments f where f.order_id = o.id)
  )
  from orders o where o.site_id = p_site and o.public_token = p_token;
$$;

grant execute on all functions in schema storefront to anon, authenticated;

-- -----------------------------------------------------------------------------
-- Payment webhooks (service role only)
-- -----------------------------------------------------------------------------
create or replace function public.checkout_paid(p_gateway text, p_ref text, p_amount bigint, p_currency text, p_raw jsonb default null)
returns uuid language plpgsql security definer set search_path = public, app as $$
declare p payments; o orders;
begin
  select * into p from payments where gateway = p_gateway and gateway_ref = p_ref for update;
  if p.id is null then raise exception 'Unknown payment %', p_ref using errcode = 'P0002'; end if;
  if p.status = 'succeeded' then return p.order_id; end if;                -- webhook retries are harmless
  if p.amount <> p_amount or upper(p.currency) <> upper(p_currency) then
    raise exception 'Amount mismatch for %', p_ref using errcode = '22023';
  end if;
  select * into o from orders where id = p.order_id for update;
  update payments set status = 'succeeded', raw = p_raw where id = p.id;
  if o.checkout_state = 'expired' then
    -- Paid after expiry: re-reserve what we can; the merchant sees the order either way.
    update inventory_reservations set status = 'active' where order_id = o.id and status = 'released';
    update inventory_levels il set reserved = il.reserved + r.quantity from inventory_reservations r
     where r.order_id = o.id and r.status = 'active' and il.variant_id = r.variant_id and il.location_id = r.location_id;
  end if;
  update orders set financial_status = 'paid' where id = o.id;
  perform app.order_placed(o.id);
  perform app.commit_stock(o.id);
  return o.id;
end $$;

create or replace function public.checkout_expired(p_gateway text, p_ref text)
returns void language plpgsql security definer set search_path = public, app as $$
declare v_order uuid;
begin
  select p.order_id into v_order from payments p join orders o on o.id = p.order_id
   where p.gateway = p_gateway and p.gateway_ref = p_ref and p.status = 'pending' and o.checkout_state = 'awaiting_payment'
   for update of o;
  if v_order is null then return; end if;
  perform app.expire_order(v_order);
end $$;

create or replace function public.stripe_account_updated(p_account text, p_charges boolean, p_details boolean)
returns void language sql security definer set search_path = public as $$
  update payment_settings set stripe_charges_enabled = p_charges, stripe_details_submitted = p_details, updated_at = now()
   where stripe_account_id = p_account;
$$;

revoke execute on function public.checkout_paid(text, text, bigint, text, jsonb), public.checkout_expired(text, text),
  public.stripe_account_updated(text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.checkout_paid(text, text, bigint, text, jsonb), public.checkout_expired(text, text),
  public.stripe_account_updated(text, boolean, boolean) to service_role;

-- -----------------------------------------------------------------------------
-- Merchant actions (dashboard; invoker + permission checks)
-- -----------------------------------------------------------------------------
create or replace function public.mark_order_paid(p_workspace uuid, p_order uuid)
returns void language plpgsql security definer set search_path = public, app as $$
declare o orders;
begin
  if not app.has_permission(p_workspace, 'orders.write') then raise exception 'You do not have permission to edit orders' using errcode = '42501'; end if;
  select * into o from orders where id = p_order and workspace_id = p_workspace and checkout_state = 'placed' for update;
  if o.id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status = 'cancelled' then raise exception 'This order was cancelled' using errcode = '22023'; end if;
  if o.financial_status = 'paid' then return; end if;
  update payments set status = 'succeeded' where order_id = o.id and status = 'pending';
  update orders set financial_status = 'paid',
                    status = case when fulfillment_status = 'fulfilled' then 'completed'::app.order_status else status end
   where id = o.id;
  perform app.commit_stock(o.id);
  perform app.audit(p_workspace, 'order.marked_paid', 'order', o.id);
end $$;

create or replace function public.fulfill_order(p_workspace uuid, p_order uuid, p_carrier text default null, p_tracking text default null, p_url text default null)
returns uuid language plpgsql security definer set search_path = public, app as $$
declare o orders; v_id uuid; v_items jsonb;
begin
  if not app.has_permission(p_workspace, 'orders.write') then raise exception 'You do not have permission to edit orders' using errcode = '42501'; end if;
  select * into o from orders where id = p_order and workspace_id = p_workspace and checkout_state = 'placed' for update;
  if o.id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status = 'cancelled' then raise exception 'This order was cancelled' using errcode = '22023'; end if;
  if o.fulfillment_status = 'fulfilled' then raise exception 'This order is already fulfilled' using errcode = '22023'; end if;
  if p_url is not null and p_url !~ '^https?://' then raise exception 'The tracking link must start with http(s)://' using errcode = '22023'; end if;
  select jsonb_agg(jsonb_build_object('order_item_id', id, 'qty', quantity - fulfilled_qty)) into v_items
    from order_items where order_id = o.id and quantity > fulfilled_qty;
  insert into fulfillments (workspace_id, order_id, location_id, items, carrier, tracking_number, tracking_url, status, shipped_at)
  values (p_workspace, o.id, app.default_location(p_workspace), coalesce(v_items, '[]'), nullif(trim(p_carrier), ''),
          nullif(trim(p_tracking), ''), nullif(trim(p_url), ''), 'in_transit', now())
  returning id into v_id;
  update order_items set fulfilled_qty = quantity where order_id = o.id;
  update orders set fulfillment_status = 'fulfilled',
                    status = case when financial_status = 'paid' then 'completed'::app.order_status else status end
   where id = o.id;
  perform app.commit_stock(o.id);   -- pay-on-delivery orders leave the shelf now
  perform app.audit(p_workspace, 'order.fulfilled', 'order', o.id);
  return v_id;
end $$;

create or replace function public.cancel_order(p_workspace uuid, p_order uuid, p_restock boolean default true)
returns void language plpgsql security definer set search_path = public, app as $$
declare o orders;
begin
  if not app.has_permission(p_workspace, 'orders.write') then raise exception 'You do not have permission to edit orders' using errcode = '42501'; end if;
  select * into o from orders where id = p_order and workspace_id = p_workspace and checkout_state = 'placed' for update;
  if o.id is null then raise exception 'Order not found' using errcode = 'P0002'; end if;
  if o.status = 'cancelled' then return; end if;
  perform app.release_stock(o.id, p_restock);
  update orders set status = 'cancelled', cancelled_at = now(),
                    financial_status = case when financial_status = 'pending' then 'voided'::app.financial_status else financial_status end
   where id = o.id;
  update payments set status = 'failed' where order_id = o.id and status = 'pending';
  perform app.audit(p_workspace, 'order.cancelled', 'order', o.id);
end $$;

-- Home page numbers: paid revenue and orders over the last N days.
create or replace function public.sales_summary(p_workspace uuid, p_days int default 30)
returns table (revenue bigint, orders bigint, unpaid bigint, to_fulfill bigint)
language sql stable security invoker set search_path = public as $$
  select coalesce(sum(total) filter (where financial_status = 'paid'), 0)::bigint,
         count(*)::bigint,
         count(*) filter (where financial_status = 'pending' and status <> 'cancelled')::bigint,
         count(*) filter (where fulfillment_status = 'unfulfilled' and status <> 'cancelled')::bigint
  from orders
  where workspace_id = p_workspace and checkout_state = 'placed' and placed_at > now() - make_interval(days => p_days);
$$;

revoke execute on function public.mark_order_paid(uuid, uuid), public.fulfill_order(uuid, uuid, text, text, text),
  public.cancel_order(uuid, uuid, boolean), public.sales_summary(uuid, int) from public, anon;
grant execute on function public.mark_order_paid(uuid, uuid), public.fulfill_order(uuid, uuid, text, text, text),
  public.cancel_order(uuid, uuid, boolean), public.sales_summary(uuid, int) to authenticated;

-- Storefront routes that pages can't take over.
create or replace function public.create_page(p_workspace uuid, p_site uuid, p_title text, p_path text, p_content jsonb default null)
returns uuid
language plpgsql security invoker set search_path = public, app as $$
declare v_id uuid;
begin
  if not app.has_permission(p_workspace, 'site.write') then
    raise exception 'You do not have permission to edit the website' using errcode = '42501';
  end if;
  if p_path !~ '^/[a-z0-9]+(-[a-z0-9]+)*$' or p_path in ('/products', '/collections', '/search', '/cart', '/checkout', '/orders', '/account', '/api') then
    raise exception 'Page URLs use lowercase letters, numbers and hyphens, like /about-us' using errcode = '22023';
  end if;
  if exists (select 1 from pages where site_id = p_site and path = p_path) then
    raise exception 'Another page already uses %', p_path using errcode = '23505';
  end if;
  insert into pages (workspace_id, site_id, kind, title, path, locale, draft_content, updated_by)
  select p_workspace, s.id, 'custom', trim(p_title), p_path, s.default_locale,
         coalesce(p_content, '{"version":1,"sections":[]}'), auth.uid()
  from sites s where s.id = p_site and s.workspace_id = p_workspace
  returning id into v_id;
  if v_id is null then raise exception 'Site not found' using errcode = 'P0002'; end if;
  return v_id;
end $$;
