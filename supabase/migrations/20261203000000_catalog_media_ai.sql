-- =============================================================================
-- Sprint 2: media storage, catalog RPCs, inventory, AI credit metering
-- Catalog RPCs are SECURITY INVOKER: they run as the caller, so RLS applies to
-- every row they touch. They add an explicit permission check up front only to
-- return a readable error instead of a bare RLS violation.
-- AI metering RPCs are SECURITY DEFINER because the credit ledger is
-- service-write-only; they check membership and permissions themselves.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Storage: buckets and path-scoped policies ({workspace_id}/...)
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('public-media', 'public-media', true, 20 * 1024 * 1024,
   array['image/jpeg','image/png','image/webp','image/avif','image/gif','image/svg+xml']),
  ('private', 'private', false, 50 * 1024 * 1024, null)
on conflict (id) do nothing;

-- First path segment as a workspace id; null (never an error) when it isn't a uuid.
create or replace function app.path_workspace(object_name text) returns uuid
language sql immutable as $$
  select case
    when split_part(object_name, '/', 1) ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then split_part(object_name, '/', 1)::uuid
  end;
$$;
grant execute on function app.path_workspace(text) to authenticated, anon;

create policy media_write on storage.objects for insert to authenticated
  with check (bucket_id = 'public-media' and (app.has_permission(app.path_workspace(name), 'catalog.write')
                                           or app.has_permission(app.path_workspace(name), 'site.write')));
create policy media_update on storage.objects for update to authenticated
  using (bucket_id = 'public-media' and (app.has_permission(app.path_workspace(name), 'catalog.write')
                                      or app.has_permission(app.path_workspace(name), 'site.write')));
create policy media_delete on storage.objects for delete to authenticated
  using (bucket_id = 'public-media' and (app.has_permission(app.path_workspace(name), 'catalog.write')
                                      or app.has_permission(app.path_workspace(name), 'site.write')));
create policy private_read on storage.objects for select to authenticated
  using (bucket_id = 'private' and app.is_member(app.path_workspace(name)));
create policy private_write on storage.objects for insert to authenticated
  with check (bucket_id = 'private' and app.is_member(app.path_workspace(name)));

-- -----------------------------------------------------------------------------
-- Catalog: list, detail, save (atomic product + variants + stock + media)
-- -----------------------------------------------------------------------------
create or replace function public.list_products(
  p_workspace uuid,
  p_query text default null,
  p_status text default null,          -- draft | active | archived | null (all)
  p_stock text default null,           -- low | out | null
  p_sort text default 'updated_desc',  -- updated_desc | created_desc | title_asc
  p_limit int default 50,
  p_offset int default 0
) returns table (
  id uuid, title text, handle text, status text, product_type text, vendor text, tags text[],
  image_path text, image_alt text, variant_count int, min_price bigint, max_price bigint, currency text,
  on_hand bigint, tracks_inventory boolean, low_stock boolean, updated_at timestamptz, total_count bigint
)
language sql stable security invoker set search_path = public as $$
  with stock as (
    select v.product_id,
           count(*)::int as variant_count,
           min(v.price) as min_price, max(v.price) as max_price, min(v.currency) as currency,
           coalesce(sum(il.on_hand) filter (where v.track_inventory), 0) as on_hand,
           bool_or(v.track_inventory) as tracks_inventory,
           bool_or(v.track_inventory and coalesce(il.on_hand, 0) <= coalesce(il.low_stock_threshold, 5)) as low_stock,
           bool_or(v.track_inventory and coalesce(il.on_hand, 0) <= 0) as out_of_stock
    from product_variants v
    left join inventory_levels il on il.variant_id = v.id
    where v.workspace_id = p_workspace
    group by v.product_id
  )
  select p.id, p.title, p.handle::text, p.status::text, p.product_type, p.vendor, p.tags,
         img.storage_path, img.alt_text,
         coalesce(s.variant_count, 0), s.min_price, s.max_price, s.currency::text,
         coalesce(s.on_hand, 0), coalesce(s.tracks_inventory, false), coalesce(s.low_stock, false),
         p.updated_at, count(*) over ()
  from products p
  left join stock s on s.product_id = p.id
  left join lateral (
    select a.storage_path, a.alt_text from product_media pm join assets a on a.id = pm.asset_id
    where pm.product_id = p.id order by pm.position limit 1
  ) img on true
  where p.workspace_id = p_workspace
    and (p_status is null or p.status::text = p_status)
    and (p_query is null or p_query = ''
         or p.search @@ websearch_to_tsquery('simple', p_query)
         or p.title ilike '%' || p_query || '%'
         or exists (select 1 from product_variants v where v.product_id = p.id and v.sku ilike p_query || '%'))
    and (p_stock is null
         or (p_stock = 'low' and coalesce(s.low_stock, false))
         or (p_stock = 'out' and coalesce(s.out_of_stock, false)))
  order by
    case when p_sort = 'title_asc' then lower(p.title) end asc,
    case when p_sort = 'created_desc' then p.created_at end desc,
    p.updated_at desc
  limit least(greatest(p_limit, 1), 200) offset greatest(p_offset, 0);
$$;

create or replace function public.get_product_detail(p_workspace uuid, p_product uuid)
returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object(
    'id', p.id, 'title', p.title, 'handle', p.handle, 'status', p.status, 'kind', p.kind,
    'description_html', p.description_html, 'bullets', p.bullets, 'vendor', p.vendor,
    'product_type', p.product_type, 'tags', p.tags, 'options', p.options, 'seo', p.seo,
    'ai_content', p.ai_content, 'is_sample', p.is_sample, 'updated_at', p.updated_at,
    'variants', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', v.id, 'title', v.title, 'sku', v.sku, 'barcode', v.barcode, 'option_values', v.option_values,
        'price', v.price, 'compare_at_price', v.compare_at_price, 'cost', v.cost, 'currency', v.currency,
        'weight_grams', v.weight_grams, 'track_inventory', v.track_inventory, 'allow_backorder', v.allow_backorder,
        'position', v.position,
        'on_hand', coalesce((select sum(il.on_hand) from inventory_levels il where il.variant_id = v.id), 0),
        'low_stock_threshold', coalesce((select min(il.low_stock_threshold) from inventory_levels il where il.variant_id = v.id), 5)
      ) order by v.position, v.created_at)
      from product_variants v where v.product_id = p.id), '[]'::jsonb),
    'media', coalesce((
      select jsonb_agg(jsonb_build_object(
        'asset_id', a.id, 'path', a.storage_path, 'alt_text', a.alt_text, 'width', a.width, 'height', a.height
      ) order by pm.position)
      from product_media pm join assets a on a.id = pm.asset_id where pm.product_id = p.id), '[]'::jsonb),
    'collection_ids', coalesce((
      select jsonb_agg(cp.collection_id) from collection_products cp where cp.product_id = p.id), '[]'::jsonb)
  )
  from products p
  where p.workspace_id = p_workspace and p.id = p_product;
$$;

-- Atomic stock change at the default location; every change is recorded.
create or replace function public.adjust_inventory(
  p_workspace uuid, p_variant uuid, p_delta int, p_reason text default 'adjustment', p_reference uuid default null
) returns int   -- new on_hand
language plpgsql security invoker set search_path = public, app as $$
declare
  v_location uuid;
  v_new int;
begin
  if not app.has_permission(p_workspace, 'catalog.write') then
    raise exception 'You do not have permission to change inventory' using errcode = '42501';
  end if;
  if p_reason not in ('sale','refund','cancel','restock','adjustment','import','transfer','initial') then
    raise exception 'Unknown inventory reason' using errcode = '22023';
  end if;
  if not exists (select 1 from product_variants where id = p_variant and workspace_id = p_workspace) then
    raise exception 'Variant not found' using errcode = 'P0002';
  end if;
  select id into v_location from inventory_locations where workspace_id = p_workspace and is_default limit 1;
  if v_location is null then
    insert into inventory_locations (workspace_id, name, is_default) values (p_workspace, 'Default location', true)
    returning id into v_location;
  end if;

  insert into inventory_levels (variant_id, location_id, workspace_id, on_hand)
  values (p_variant, v_location, p_workspace, 0)
  on conflict (variant_id, location_id) do nothing;

  update inventory_levels
     set on_hand = on_hand + p_delta, updated_at = now()
   where variant_id = p_variant and location_id = v_location
     and on_hand + p_delta >= 0
  returning on_hand into v_new;
  if v_new is null then
    raise exception 'Stock can''t go below zero' using errcode = '22023';
  end if;

  if p_delta <> 0 then
    insert into inventory_movements (workspace_id, variant_id, location_id, delta, reason, reference_id, actor_user_id)
    values (p_workspace, p_variant, v_location, p_delta, p_reason, p_reference, auth.uid());
  end if;
  return v_new;
end $$;

-- Set stock to an absolute level (manual counts, editor saves). The level row is
-- locked, so repeated or concurrent saves of the same value write no movement,
-- and the recorded delta is always relative to the real current stock.
create or replace function public.set_inventory(p_workspace uuid, p_variant uuid, p_on_hand int, p_reason text default 'adjustment')
returns int
language plpgsql security invoker set search_path = public, app as $$
declare
  v_current int;
begin
  if p_on_hand is null or p_on_hand < 0 then
    raise exception 'Stock can''t go below zero' using errcode = '22023';
  end if;
  perform adjust_inventory(p_workspace, p_variant, 0);  -- permission check; creates the level row
  select il.on_hand into v_current
    from inventory_levels il join inventory_locations l on l.id = il.location_id and l.is_default
   where il.variant_id = p_variant
   for update of il;
  if v_current = p_on_hand then
    return v_current;
  end if;
  return adjust_inventory(p_workspace, p_variant, p_on_hand - v_current, p_reason);
end $$;

create or replace function app.unique_handle(p_workspace uuid, p_base text, p_exclude uuid) returns text
language plpgsql stable set search_path = public as $$
declare
  candidate text := p_base;
  n int := 1;
begin
  while exists (select 1 from products where workspace_id = p_workspace and handle = candidate::citext
                and (p_exclude is null or id <> p_exclude)) loop
    n := n + 1;
    candidate := left(p_base, 72) || '-' || n;
  end loop;
  return candidate;
end $$;
grant execute on function app.unique_handle(uuid, text, uuid) to authenticated;

/*
 * Create or update a product with its variants, stock, media order and collections.
 * Payload (snake_case JSON): see packages/db/src/types.ts → SaveProductPayload.
 * Variants not present in the payload are deleted. Returns the product id.
 */
create or replace function public.save_product(p_workspace uuid, p_product jsonb)
returns uuid
language plpgsql security invoker set search_path = public, app as $$
declare
  v_id uuid := nullif(p_product ->> 'id', '')::uuid;
  v_currency char(3);
  v_handle text := lower(coalesce(nullif(trim(p_product ->> 'handle'), ''), 'product'));
  v_status app.product_status := coalesce(nullif(p_product ->> 'status', ''), 'draft')::app.product_status;
  v_keep uuid[] := '{}';
  v_variant jsonb;
  v_variant_id uuid;
  v_target int;
  v_pos int := 0;
  v_media jsonb;
begin
  if not app.has_permission(p_workspace, 'catalog.write') then
    raise exception 'You do not have permission to edit products' using errcode = '42501';
  end if;
  if coalesce(length(trim(p_product ->> 'title')), 0) = 0 then
    raise exception 'A product needs a title' using errcode = '22023';
  end if;
  if v_handle !~ '^[a-z0-9]+(-[a-z0-9]+)*$' or length(v_handle) > 80 then
    raise exception 'The URL handle can only contain lowercase letters, numbers and hyphens' using errcode = '22023';
  end if;
  if jsonb_array_length(coalesce(p_product -> 'variants', '[]')) = 0 then
    raise exception 'A product needs at least one variant' using errcode = '22023';
  end if;
  if jsonb_array_length(p_product -> 'variants') > 250 then
    raise exception 'A product can have at most 250 variants' using errcode = '22023';
  end if;

  select default_currency into v_currency from workspaces where id = p_workspace;

  if coalesce((p_product ->> 'handle_auto')::boolean, false) then
    v_handle := app.unique_handle(p_workspace, v_handle, v_id);
  elsif exists (select 1 from products where workspace_id = p_workspace and handle = v_handle::citext
                and (v_id is null or id <> v_id)) then
    raise exception 'Another product already uses the URL handle "%"', v_handle using errcode = '23505';
  end if;

  if v_id is null then
    insert into products (workspace_id, kind, status, handle, title, description_html, bullets, vendor,
                          product_type, tags, options, seo, ai_content, published_at)
    values (p_workspace,
            coalesce(p_product ->> 'kind', 'physical'), v_status, v_handle, trim(p_product ->> 'title'),
            p_product ->> 'description_html',
            coalesce(array(select jsonb_array_elements_text(p_product -> 'bullets')), '{}'),
            nullif(trim(p_product ->> 'vendor'), ''), nullif(trim(p_product ->> 'product_type'), ''),
            coalesce(array(select lower(trim(t)) from jsonb_array_elements_text(p_product -> 'tags') t where trim(t) <> ''), '{}'),
            coalesce(p_product -> 'options', '[]'), coalesce(p_product -> 'seo', '{}'), coalesce(p_product -> 'ai_content', '{}'),
            case when v_status = 'active' then now() end)
    returning id into v_id;
  else
    update products set
      kind = coalesce(p_product ->> 'kind', kind),
      status = v_status,
      handle = v_handle,
      title = trim(p_product ->> 'title'),
      description_html = p_product ->> 'description_html',
      bullets = coalesce(array(select jsonb_array_elements_text(p_product -> 'bullets')), '{}'),
      vendor = nullif(trim(p_product ->> 'vendor'), ''),
      product_type = nullif(trim(p_product ->> 'product_type'), ''),
      tags = coalesce(array(select lower(trim(t)) from jsonb_array_elements_text(p_product -> 'tags') t where trim(t) <> ''), '{}'),
      options = coalesce(p_product -> 'options', '[]'),
      seo = coalesce(p_product -> 'seo', '{}'),
      ai_content = coalesce(p_product -> 'ai_content', ai_content),
      is_sample = false,
      published_at = case when v_status = 'active' then coalesce(published_at, now()) else published_at end
    where id = v_id and workspace_id = p_workspace;
    if not found then
      raise exception 'Product not found' using errcode = 'P0002';
    end if;
  end if;

  -- Variants: upsert those in the payload, delete the rest.
  for v_variant in select * from jsonb_array_elements(p_product -> 'variants') loop
    if (v_variant ->> 'price') is null or (v_variant ->> 'price')::bigint < 0 then
      raise exception 'Every variant needs a price of zero or more' using errcode = '22023';
    end if;
    v_variant_id := nullif(v_variant ->> 'id', '')::uuid;
    if v_variant_id is not null and exists (select 1 from product_variants where id = v_variant_id and product_id = v_id) then
      update product_variants set
        title = coalesce(nullif(v_variant ->> 'title', ''), 'Default'),
        sku = nullif(trim(v_variant ->> 'sku'), ''),
        barcode = nullif(trim(v_variant ->> 'barcode'), ''),
        option_values = coalesce(v_variant -> 'option_values', '{}'),
        price = (v_variant ->> 'price')::bigint,
        compare_at_price = nullif(v_variant ->> 'compare_at_price', '')::bigint,
        cost = nullif(v_variant ->> 'cost', '')::bigint,
        weight_grams = nullif(v_variant ->> 'weight_grams', '')::int,
        track_inventory = coalesce((v_variant ->> 'track_inventory')::boolean, true),
        allow_backorder = coalesce((v_variant ->> 'allow_backorder')::boolean, false),
        position = v_pos
      where id = v_variant_id;
    else
      insert into product_variants (workspace_id, product_id, title, sku, barcode, option_values, price,
                                    compare_at_price, cost, currency, weight_grams, track_inventory, allow_backorder, position)
      values (p_workspace, v_id, coalesce(nullif(v_variant ->> 'title', ''), 'Default'),
              nullif(trim(v_variant ->> 'sku'), ''), nullif(trim(v_variant ->> 'barcode'), ''),
              coalesce(v_variant -> 'option_values', '{}'), (v_variant ->> 'price')::bigint,
              nullif(v_variant ->> 'compare_at_price', '')::bigint, nullif(v_variant ->> 'cost', '')::bigint, v_currency,
              nullif(v_variant ->> 'weight_grams', '')::int,
              coalesce((v_variant ->> 'track_inventory')::boolean, true),
              coalesce((v_variant ->> 'allow_backorder')::boolean, false), v_pos)
      returning id into v_variant_id;
    end if;
    v_keep := v_keep || v_variant_id;
    v_pos := v_pos + 1;

    -- Stock: set to the requested level through the ledger.
    if (v_variant ->> 'on_hand') is not null then
      v_target := greatest((v_variant ->> 'on_hand')::int, 0);
      perform set_inventory(p_workspace, v_variant_id, v_target,
                            case when not exists (select 1 from inventory_movements where variant_id = v_variant_id)
                                 then 'initial' else 'adjustment' end);
    end if;
    if (v_variant ->> 'low_stock_threshold') is not null then
      perform adjust_inventory(p_workspace, v_variant_id, 0);  -- ensures the level row exists
      update inventory_levels set low_stock_threshold = greatest((v_variant ->> 'low_stock_threshold')::int, 0)
       where variant_id = v_variant_id;
    end if;
  end loop;
  delete from product_variants where product_id = v_id and not (id = any(v_keep));

  -- Media order and alt text.
  if p_product ? 'media' then
    delete from product_media where product_id = v_id;
    v_pos := 0;
    for v_media in select * from jsonb_array_elements(p_product -> 'media') loop
      insert into product_media (product_id, asset_id, workspace_id, position)
      select v_id, a.id, p_workspace, v_pos from assets a
       where a.id = (v_media ->> 'asset_id')::uuid and a.workspace_id = p_workspace;
      if v_media ? 'alt_text' then
        update assets set alt_text = nullif(trim(v_media ->> 'alt_text'), '')
         where id = (v_media ->> 'asset_id')::uuid and workspace_id = p_workspace;
      end if;
      v_pos := v_pos + 1;
    end loop;
  end if;

  -- Manual collection membership.
  if p_product ? 'collection_ids' then
    delete from collection_products cp
     using collections c
     where cp.product_id = v_id and c.id = cp.collection_id and c.rules is null
       and not (cp.collection_id = any(array(select (jsonb_array_elements_text(p_product -> 'collection_ids'))::uuid)));
    insert into collection_products (collection_id, product_id, workspace_id, position)
    select c.id, v_id, p_workspace, 0 from collections c
     where c.workspace_id = p_workspace and c.rules is null
       and c.id = any(array(select (jsonb_array_elements_text(p_product -> 'collection_ids'))::uuid))
    on conflict do nothing;
  end if;

  return v_id;
end $$;

-- Inventory view: one row per tracked variant with stock at the default location.
create or replace function public.list_inventory(
  p_workspace uuid, p_query text default null, p_filter text default null, -- low | out | null
  p_limit int default 100, p_offset int default 0
) returns table (
  variant_id uuid, product_id uuid, product_title text, variant_title text, sku text, image_path text,
  on_hand int, low_stock_threshold int, track_inventory boolean, updated_at timestamptz, total_count bigint
)
language sql stable security invoker set search_path = public as $$
  select v.id, p.id, p.title, v.title, v.sku,
         (select a.storage_path from product_media pm join assets a on a.id = pm.asset_id
           where pm.product_id = p.id order by pm.position limit 1),
         coalesce(il.on_hand, 0), coalesce(il.low_stock_threshold, 5), v.track_inventory,
         coalesce(il.updated_at, v.updated_at), count(*) over ()
  from product_variants v
  join products p on p.id = v.product_id
  left join inventory_levels il on il.variant_id = v.id
  where v.workspace_id = p_workspace and p.status <> 'archived' and v.track_inventory
    and (p_query is null or p_query = '' or p.title ilike '%' || p_query || '%' or v.sku ilike p_query || '%')
    and (p_filter is null
         or (p_filter = 'low' and coalesce(il.on_hand, 0) <= coalesce(il.low_stock_threshold, 5))
         or (p_filter = 'out' and coalesce(il.on_hand, 0) <= 0))
  order by coalesce(il.on_hand, 0) <= coalesce(il.low_stock_threshold, 5) desc, lower(p.title), v.position
  limit least(greatest(p_limit, 1), 500) offset greatest(p_offset, 0);
$$;

create or replace function public.inventory_history(p_workspace uuid, p_variant uuid, p_limit int default 20)
returns table (delta int, reason text, actor_name text, created_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select m.delta, m.reason, coalesce(pr.full_name, 'System'), m.created_at
  from inventory_movements m left join profiles pr on pr.user_id = m.actor_user_id
  where m.workspace_id = p_workspace and m.variant_id = p_variant
  order by m.created_at desc, m.id desc limit least(greatest(p_limit, 1), 100);
$$;

-- Low-stock threshold without touching stock.
create or replace function public.set_low_stock_threshold(p_workspace uuid, p_variant uuid, p_threshold int)
returns void
language plpgsql security invoker set search_path = public, app as $$
begin
  perform adjust_inventory(p_workspace, p_variant, 0);
  update inventory_levels set low_stock_threshold = greatest(p_threshold, 0)
   where variant_id = p_variant and workspace_id = p_workspace;
end $$;

-- Smart collections: all conditions must match. Fields: tag | product_type | vendor | title.
create or replace function public.collection_product_ids(p_workspace uuid, p_collection uuid)
returns setof uuid
language plpgsql stable security invoker set search_path = public as $$
declare
  v_rules jsonb;
begin
  select rules into v_rules from collections where id = p_collection and workspace_id = p_workspace;
  if v_rules is null then
    return query select cp.product_id from collection_products cp where cp.collection_id = p_collection order by cp.position;
    return;
  end if;
  return query
    select p.id from products p
    where p.workspace_id = p_workspace
      and not exists (
        select 1 from jsonb_array_elements(v_rules) r
        where not case r ->> 'field'
          when 'tag'          then lower(r ->> 'value') = any(p.tags)
          when 'product_type' then lower(coalesce(p.product_type, '')) = lower(r ->> 'value')
          when 'vendor'       then lower(coalesce(p.vendor, '')) = lower(r ->> 'value')
          when 'title'        then p.title ilike '%' || (r ->> 'value') || '%'
          else false
        end)
    order by p.title;
end $$;

-- -----------------------------------------------------------------------------
-- AI metering: reserve → (provider call) → settle; cache lookup; outcomes
-- -----------------------------------------------------------------------------
alter table ai_generations add column if not exists input_hash text;
alter table ai_generations add column if not exists reserved_credits integer not null default 0;
alter table ai_generations add column if not exists status text not null default 'completed'
  check (status in ('pending','completed','failed'));
create index if not exists ai_generations_cache on ai_generations (workspace_id, task, input_hash, created_at desc)
  where status = 'completed';

create or replace function public.ai_credit_balance(p_workspace uuid) returns bigint
language plpgsql stable security definer set search_path = public, app as $$
begin
  if not app.is_member(p_workspace) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  return (select coalesce(sum(delta), 0) from ai_credit_ledger where workspace_id = p_workspace);
end $$;

-- Reserves credits and opens a pending generation. Serialised per workspace.
create or replace function public.ai_reserve(
  p_workspace uuid, p_task text, p_module text, p_credits int, p_input jsonb, p_input_hash text,
  p_entity_type text default null, p_entity_id uuid default null
) returns uuid
language plpgsql security definer set search_path = public, app as $$
declare
  v_balance bigint;
  v_id uuid;
begin
  if p_module not in ('site','catalog','marketing','social','ads','seo','invoices','customers') then
    raise exception 'Unknown AI module' using errcode = '22023';
  end if;
  if not app.has_permission(p_workspace, p_module || '.write') then
    raise exception 'You do not have permission to use AI here' using errcode = '42501';
  end if;
  if p_credits < 0 or p_credits > 10000 then
    raise exception 'Invalid credit amount' using errcode = '22023';
  end if;
  perform 1 from subscriptions where workspace_id = p_workspace for update;  -- serialise reservations
  select coalesce(sum(delta), 0) into v_balance from ai_credit_ledger where workspace_id = p_workspace;
  if v_balance < p_credits then
    raise exception 'Not enough AI credits (% needed, % left). Upgrade your plan or buy a top-up.', p_credits, v_balance
      using errcode = '54000';
  end if;

  insert into ai_generations (workspace_id, task, prompt_version, provider, model, entity_type, entity_id,
                              input, input_hash, reserved_credits, credits, status, created_by)
  values (p_workspace, p_task, '-', '-', '-', p_entity_type, p_entity_id,
          coalesce(p_input, '{}'), p_input_hash, p_credits, p_credits, 'pending', auth.uid())
  returning id into v_id;
  if p_credits > 0 then
    insert into ai_credit_ledger (workspace_id, delta, reason, reference_id) values (p_workspace, -p_credits, 'reservation', v_id);
  end if;
  return v_id;
end $$;

-- Closes a pending generation. On failure, all reserved credits are refunded.
create or replace function public.ai_settle(
  p_generation uuid, p_success boolean, p_credits int, p_provider text, p_model text, p_prompt_version text,
  p_output jsonb default null, p_error text default null, p_input_tokens int default null,
  p_output_tokens int default null, p_cost_usd_micros bigint default null, p_latency_ms int default null
) returns void
language plpgsql security definer set search_path = public, app as $$
declare
  g ai_generations;
  v_charge int;
begin
  select * into g from ai_generations where id = p_generation for update;
  if g.id is null or g.created_by is distinct from auth.uid() then
    raise exception 'Generation not found' using errcode = 'P0002';
  end if;
  if g.status <> 'pending' then
    raise exception 'Generation already settled' using errcode = '22023';
  end if;
  v_charge := case when p_success then least(greatest(p_credits, 0), g.reserved_credits) else 0 end;

  update ai_generations set
    status = case when p_success then 'completed' else 'failed' end,
    credits = v_charge, provider = p_provider, model = p_model, prompt_version = p_prompt_version,
    output = p_output, error = left(p_error, 2000), input_tokens = p_input_tokens, output_tokens = p_output_tokens,
    cost_usd_micros = p_cost_usd_micros, latency_ms = p_latency_ms
  where id = p_generation;

  if g.reserved_credits > v_charge then
    insert into ai_credit_ledger (workspace_id, delta, reason, reference_id)
    values (g.workspace_id, g.reserved_credits - v_charge, 'refund', g.id);
  end if;
end $$;

-- A recent identical generation (same task, same input) is reused for free.
create or replace function public.ai_cache_lookup(p_workspace uuid, p_task text, p_input_hash text, p_prompt_version text)
returns table (generation_id uuid, output jsonb)
language plpgsql stable security definer set search_path = public, app as $$
begin
  if not app.is_member(p_workspace) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  return query
    select g.id, g.output from ai_generations g
    where g.workspace_id = p_workspace and g.task = p_task and g.input_hash = p_input_hash
      and g.prompt_version = p_prompt_version and g.status = 'completed'
      and g.output is not null and g.created_at > now() - interval '7 days'
    order by g.created_at desc limit 1;
end $$;

create or replace function public.ai_record_outcome(p_generation uuid, p_outcome text) returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if p_outcome not in ('accepted','edited','regenerated','discarded') then
    raise exception 'Unknown outcome' using errcode = '22023';
  end if;
  update ai_generations g set outcome = p_outcome
   where g.id = p_generation and app.is_member(g.workspace_id) and g.status = 'completed';
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  public.list_products(uuid, text, text, text, text, int, int), public.get_product_detail(uuid, uuid),
  public.adjust_inventory(uuid, uuid, int, text, uuid), public.save_product(uuid, jsonb),
  public.collection_product_ids(uuid, uuid), public.ai_credit_balance(uuid),
  public.ai_reserve(uuid, text, text, int, jsonb, text, text, uuid),
  public.ai_settle(uuid, boolean, int, text, text, text, jsonb, text, int, int, bigint, int),
  public.ai_cache_lookup(uuid, text, text, text), public.ai_record_outcome(uuid, text),
  public.list_inventory(uuid, text, text, int, int), public.inventory_history(uuid, uuid, int),
  public.set_low_stock_threshold(uuid, uuid, int), public.set_inventory(uuid, uuid, int, text)
from public;
grant execute on function
  public.list_products(uuid, text, text, text, text, int, int), public.get_product_detail(uuid, uuid),
  public.adjust_inventory(uuid, uuid, int, text, uuid), public.save_product(uuid, jsonb),
  public.collection_product_ids(uuid, uuid), public.ai_credit_balance(uuid),
  public.ai_reserve(uuid, text, text, int, jsonb, text, text, uuid),
  public.ai_settle(uuid, boolean, int, text, text, text, jsonb, text, int, int, bigint, int),
  public.ai_cache_lookup(uuid, text, text, text), public.ai_record_outcome(uuid, text),
  public.list_inventory(uuid, text, text, int, int), public.inventory_history(uuid, uuid, int),
  public.set_low_stock_threshold(uuid, uuid, int), public.set_inventory(uuid, uuid, int, text)
to authenticated;

-- -----------------------------------------------------------------------------
-- workspace_context: add niche, locale and timezone (used for AI brand context).
-- Return columns changed, so the function is recreated.
-- -----------------------------------------------------------------------------
drop function public.workspace_context(text);
create function public.workspace_context(p_slug text)
returns table (
  id uuid, name text, slug text, business_type text, default_currency text, plan text,
  role_key text, role_name text, permissions text[], ai_credits bigint,
  niche text, default_locale text, timezone text
)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, w.slug::text, w.business_type, w.default_currency::text, w.plan::text,
         r.key, r.name, r.permissions,
         (select coalesce(sum(l.delta), 0) from ai_credit_ledger l where l.workspace_id = w.id),
         w.niche, w.default_locale, w.timezone
  from workspaces w
  join workspace_members m on m.workspace_id = w.id and m.user_id = auth.uid()
  join roles r on r.id = m.role_id
  where w.slug = p_slug::citext and w.deleted_at is null;
$$;
revoke execute on function public.workspace_context(text) from public;
grant execute on function public.workspace_context(text) to authenticated;
