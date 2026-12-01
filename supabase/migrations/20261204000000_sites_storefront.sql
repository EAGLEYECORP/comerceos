-- =============================================================================
-- Sprint 3: sites, page builder drafts/publishing, storefront read API, forms
-- Editing happens on drafts (pages.draft_content, sites.draft_theme,
-- navigation_menus.draft_items); publish_site copies them live in one
-- transaction and records a version per page.
-- =============================================================================

alter table sites add column if not exists draft_theme jsonb not null default '{}'::jsonb;
alter table navigation_menus add column if not exists draft_items jsonb not null default '[]'::jsonb;
alter table forms add column if not exists key text;
create unique index if not exists forms_site_key on forms (site_id, key) where key is not null;

-- Audit entries from security-invoker functions (audit_logs is not writable by members directly).
-- The actor is always the caller; only members of the workspace can write to its log.
create or replace function app.audit(p_workspace uuid, p_action text, p_entity_type text, p_entity_id uuid, p_diff jsonb default null)
returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if not app.is_member(p_workspace) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  insert into audit_logs (workspace_id, actor_user_id, action, entity_type, entity_id, diff)
  values (p_workspace, auth.uid(), p_action, p_entity_type, p_entity_id, p_diff);
end $$;
revoke execute on function app.audit(uuid, text, text, uuid, jsonb) from public;
grant execute on function app.audit(uuid, text, text, uuid, jsonb) to authenticated;

-- -----------------------------------------------------------------------------
-- create_site: site + starter pages + menus + forms
-- -----------------------------------------------------------------------------
create or replace function public.create_site(p_workspace uuid, p_name text, p_subdomain text, p_theme jsonb, p_pages jsonb)
returns uuid
language plpgsql security invoker set search_path = public, app as $$
declare
  v_site uuid;
  v_page jsonb;
  v_home uuid;
begin
  if not app.has_permission(p_workspace, 'site.write') then
    raise exception 'You do not have permission to create a website' using errcode = '42501';
  end if;
  if not app.is_valid_slug(p_subdomain) then
    raise exception 'Use 3–40 lowercase letters, numbers or hyphens for the store address' using errcode = '22023';
  end if;
  if exists (select 1 from sites where workspace_id = p_workspace) then
    raise exception 'This workspace already has a website' using errcode = '23505';
  end if;
  if exists (select 1 from sites where subdomain = p_subdomain::citext) then
    raise exception 'That store address is taken. Try another.' using errcode = '23505';
  end if;

  insert into sites (workspace_id, name, subdomain, status, theme, draft_theme, default_currency, currencies,
                     default_locale, locales, brand_kit_id)
  select p_workspace, coalesce(nullif(trim(p_name), ''), w.name), p_subdomain, 'draft',
         coalesce(p_theme, '{}'), coalesce(p_theme, '{}'), w.default_currency, array[w.default_currency]::char(3)[],
         w.default_locale, array[w.default_locale],
         (select id from brand_kits where workspace_id = p_workspace order by created_at limit 1)
  from workspaces w where w.id = p_workspace
  returning id into v_site;

  for v_page in select * from jsonb_array_elements(coalesce(p_pages, '[]')) loop
    insert into pages (workspace_id, site_id, kind, title, path, locale, draft_content, seo, updated_by)
    values (p_workspace, v_site, coalesce(v_page ->> 'kind', 'custom'), v_page ->> 'title', v_page ->> 'path',
            (select default_locale from sites where id = v_site),
            coalesce(v_page -> 'content', '{"version":1,"sections":[]}'), coalesce(v_page -> 'seo', '{}'), auth.uid());
  end loop;
  select id into v_home from pages where site_id = v_site and path = '/';
  if v_home is null then
    raise exception 'A site needs a home page' using errcode = '22023';
  end if;

  insert into navigation_menus (workspace_id, site_id, key, locale, items, draft_items)
  select p_workspace, v_site, m.key, s.default_locale, '[]', m.items
  from sites s, (values
    ('header', (select coalesce(jsonb_agg(jsonb_build_object('label', p ->> 'title', 'href', p ->> 'path')), '[]')
                from jsonb_array_elements(p_pages) p where p ->> 'path' <> '/') ||
               '[{"label":"Shop","href":"/collections/all"}]'::jsonb),
    ('footer', '[{"label":"Shop","href":"/collections/all"},{"label":"Search","href":"/search"}]'::jsonb)
  ) as m(key, items)
  where s.id = v_site;

  insert into forms (workspace_id, site_id, key, name, fields, creates_lead) values
    (p_workspace, v_site, 'newsletter', 'Newsletter', '[{"name":"email","type":"email","required":true}]', true),
    (p_workspace, v_site, 'contact', 'Contact', '[{"name":"name","type":"text"},{"name":"email","type":"email","required":true},{"name":"message","type":"textarea","required":true}]', true);

  perform app.audit(p_workspace, 'site.created', 'site', v_site);
  return v_site;
end $$;

-- -----------------------------------------------------------------------------
-- Pages: create / delete (home can't be deleted)
-- -----------------------------------------------------------------------------
create or replace function public.create_page(p_workspace uuid, p_site uuid, p_title text, p_path text, p_content jsonb default null)
returns uuid
language plpgsql security invoker set search_path = public, app as $$
declare v_id uuid;
begin
  if not app.has_permission(p_workspace, 'site.write') then
    raise exception 'You do not have permission to edit the website' using errcode = '42501';
  end if;
  if p_path !~ '^/[a-z0-9]+(-[a-z0-9]+)*$' or p_path in ('/products', '/collections', '/search', '/cart', '/account', '/api') then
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

-- -----------------------------------------------------------------------------
-- publish_site: drafts → live, versions recorded, status published
-- -----------------------------------------------------------------------------
create or replace function public.publish_site(p_workspace uuid, p_site uuid)
returns timestamptz
language plpgsql security invoker set search_path = public, app as $$
declare v_now timestamptz := now();
begin
  if not app.has_permission(p_workspace, 'site.write') then
    raise exception 'You do not have permission to publish the website' using errcode = '42501';
  end if;
  perform 1 from sites where id = p_site and workspace_id = p_workspace for update;
  if not found then raise exception 'Site not found' using errcode = 'P0002'; end if;

  insert into page_versions (workspace_id, page_id, content, label, created_by)
  select p_workspace, p.id, p.draft_content, 'Published', auth.uid()
  from pages p
  where p.site_id = p_site and (p.published_content is distinct from p.draft_content or not p.is_published);

  update pages set published_content = draft_content, is_published = true, published_at = v_now
   where site_id = p_site and (published_content is distinct from draft_content or not is_published);
  update navigation_menus set items = draft_items where site_id = p_site;
  update sites set theme = draft_theme, status = 'published', published_at = v_now where id = p_site;

  perform app.audit(p_workspace, 'site.published', 'site', p_site);
  return v_now;
end $$;

-- Pages with unpublished changes (drives the editor's "Publish" state).
create or replace function public.site_changes(p_workspace uuid, p_site uuid)
returns table (unpublished_pages int, theme_changed boolean, menus_changed boolean, status text, published_at timestamptz)
language sql stable security invoker set search_path = public as $$
  select (select count(*)::int from pages p where p.site_id = s.id and (p.published_content is distinct from p.draft_content or not p.is_published)),
         s.theme is distinct from s.draft_theme,
         exists (select 1 from navigation_menus m where m.site_id = s.id and m.items is distinct from m.draft_items),
         s.status::text, s.published_at
  from sites s where s.id = p_site and s.workspace_id = p_workspace;
$$;

-- -----------------------------------------------------------------------------
-- Storefront read API (anon, published data only)
-- -----------------------------------------------------------------------------
create or replace function storefront.get_site(p_site uuid)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', s.id, 'name', s.name, 'theme', s.theme, 'locale', s.default_locale, 'currency', s.default_currency,
    'seo', s.seo_defaults, 'settings', s.settings, 'subdomain', s.subdomain,
    'primary_host', coalesce((select d.hostname::text from domains d where d.site_id = s.id and d.is_primary and d.status = 'active'),
                             s.subdomain || '.commerceos.store'),
    'logo_path', (select a.storage_path from brand_kits b join assets a on a.id = b.logo_asset_id where b.id = s.brand_kit_id),
    'menus', coalesce((select jsonb_object_agg(m.key, m.items) from navigation_menus m where m.site_id = s.id), '{}'::jsonb),
    'legal_name', w.legal_info ->> 'legal_name'
  )
  from sites s join workspaces w on w.id = s.workspace_id
  where s.id = p_site and s.status = 'published';
$$;

create or replace function storefront.list_products(
  p_site uuid, p_collection text default null, p_sort text default 'featured', p_limit int default 24, p_offset int default 0
) returns table (id uuid, handle text, title text, min_price bigint, max_price bigint, compare_at_price bigint,
                 currency text, image text, image_alt text, available boolean, total_count bigint)
language plpgsql stable security definer set search_path = public as $$
#variable_conflict use_column
declare
  v_ws uuid;
  v_coll collections;
begin
  select workspace_id into v_ws from sites where id = p_site and status = 'published';
  if v_ws is null then return; end if;
  if p_collection is not null and p_collection <> 'all' then
    select * into v_coll from collections where workspace_id = v_ws and handle = p_collection::citext;
    if v_coll.id is null then return; end if;
  end if;
  return query
    with members as (
      select p.id as pid, coalesce(cp.position, 0) as pos
      from products p
      left join collection_products cp on cp.product_id = p.id and cp.collection_id = v_coll.id
      where p.workspace_id = v_ws and p.status = 'active'
        and (v_coll.id is null
             or (v_coll.rules is null and cp.collection_id is not null)
             or (v_coll.rules is not null and not exists (
                   select 1 from jsonb_array_elements(v_coll.rules) r
                   where not case r ->> 'field'
                     when 'tag' then lower(r ->> 'value') = any(p.tags)
                     when 'product_type' then lower(coalesce(p.product_type, '')) = lower(r ->> 'value')
                     when 'vendor' then lower(coalesce(p.vendor, '')) = lower(r ->> 'value')
                     when 'title' then p.title ilike '%' || (r ->> 'value') || '%'
                     else false end)))
    )
    select p.id, p.handle::text, p.title,
           (select min(v.price) from product_variants v where v.product_id = p.id),
           (select max(v.price) from product_variants v where v.product_id = p.id),
           (select min(v.compare_at_price) from product_variants v where v.product_id = p.id and v.compare_at_price > v.price),
           (select min(v.currency)::text from product_variants v where v.product_id = p.id),
           (select a.storage_path from product_media pm join assets a on a.id = pm.asset_id where pm.product_id = p.id order by pm.position limit 1),
           (select a.alt_text from product_media pm join assets a on a.id = pm.asset_id where pm.product_id = p.id order by pm.position limit 1),
           exists (select 1 from product_variants v left join inventory_levels il on il.variant_id = v.id
                   where v.product_id = p.id and ((not v.track_inventory) or v.allow_backorder or coalesce(il.on_hand, 0) > 0)),
           count(*) over ()
    from members m join products p on p.id = m.pid
    order by
      case when p_sort = 'price_asc' then (select min(v.price) from product_variants v where v.product_id = p.id) end asc nulls last,
      case when p_sort = 'price_desc' then (select min(v.price) from product_variants v where v.product_id = p.id) end desc nulls last,
      case when p_sort = 'newest' then p.published_at end desc nulls last,
      m.pos, p.published_at desc nulls last, p.title
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end $$;

create or replace function storefront.get_collection(p_site uuid, p_handle text)
returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('handle', c.handle, 'title', c.title, 'description_html', c.description_html, 'seo', c.seo,
                            'image', (select a.storage_path from assets a where a.id = c.image_asset_id))
  from sites s join collections c on c.workspace_id = s.workspace_id
  where s.id = p_site and s.status = 'published' and c.handle = p_handle::citext;
$$;

create or replace function storefront.list_collections(p_site uuid, p_limit int default 12)
returns table (handle text, title text, image text)
language sql stable security definer set search_path = public as $$
  select c.handle::text, c.title,
         coalesce((select a.storage_path from assets a where a.id = c.image_asset_id),
                  (select a.storage_path from collection_products cp join product_media pm on pm.product_id = cp.product_id
                     join assets a on a.id = pm.asset_id where cp.collection_id = c.id order by cp.position, pm.position limit 1))
  from sites s join collections c on c.workspace_id = s.workspace_id
  where s.id = p_site and s.status = 'published'
  order by c.title limit least(greatest(p_limit, 1), 50);
$$;

create or replace function storefront.sitemap(p_site uuid)
returns table (path text, lastmod timestamptz)
language sql stable security definer set search_path = public as $$
  select p.path, p.published_at from pages p join sites s on s.id = p.site_id
   where s.id = p_site and s.status = 'published' and p.is_published and coalesce((p.seo ->> 'noindex')::boolean, false) = false
  union all
  select '/products/' || pr.handle, pr.updated_at from sites s join products pr on pr.workspace_id = s.workspace_id
   where s.id = p_site and s.status = 'published' and pr.status = 'active'
  union all
  select '/collections/' || c.handle, c.created_at from sites s join collections c on c.workspace_id = s.workspace_id
   where s.id = p_site and s.status = 'published';
$$;

-- Storefront forms (newsletter, contact): creates/updates a CRM lead and logs the submission.
create or replace function storefront.submit_form(p_site uuid, p_form text, p_data jsonb)
returns boolean
language plpgsql security definer set search_path = public as $$
declare
  f forms;
  v_ws uuid;
  v_email text := lower(trim(p_data ->> 'email'));
  v_customer uuid;
begin
  select workspace_id into v_ws from sites where id = p_site and status = 'published';
  select * into f from forms where site_id = p_site and key = p_form;
  if v_ws is null or f.id is null then
    raise exception 'Form not found' using errcode = 'P0002';
  end if;
  if v_email is null or v_email !~ '^[^@\s]{1,64}@[^@\s]+\.[^@\s]{2,}$' or length(v_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  if length(p_data::text) > 5000 then
    raise exception 'Message is too long' using errcode = '22023';
  end if;
  -- Throttle: at most 5 submissions per email per form per hour.
  if (select count(*) from form_submissions s where s.form_id = f.id and s.data ->> 'email' = v_email and s.created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many submissions. Please try again later.' using errcode = '54000';
  end if;

  if f.creates_lead then
    insert into customers (workspace_id, email, first_name, stage, source, accepts_email_marketing)
    values (v_ws, v_email, nullif(left(trim(p_data ->> 'name'), 100), ''), 'lead', 'form', p_form = 'newsletter')
    on conflict (workspace_id, email) where email is not null and deleted_at is null
    do update set accepts_email_marketing = customers.accepts_email_marketing or excluded.accepts_email_marketing
    returning id into v_customer;
  end if;
  insert into form_submissions (workspace_id, form_id, customer_id, data)
  values (v_ws, f.id, v_customer, jsonb_build_object(
    'email', v_email, 'name', left(p_data ->> 'name', 100), 'message', left(p_data ->> 'message', 4000)));
  if v_customer is not null then
    insert into crm_activities (workspace_id, customer_id, kind, body, data)
    values (v_ws, v_customer, 'form_submission', f.name, jsonb_build_object('form', p_form));
  end if;
  return true;
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function public.create_site(uuid, text, text, jsonb, jsonb), public.create_page(uuid, uuid, text, text, jsonb),
  public.publish_site(uuid, uuid), public.site_changes(uuid, uuid) from public;
grant execute on function public.create_site(uuid, text, text, jsonb, jsonb), public.create_page(uuid, uuid, text, text, jsonb),
  public.publish_site(uuid, uuid), public.site_changes(uuid, uuid) to authenticated;
grant execute on all functions in schema storefront to anon, authenticated;
