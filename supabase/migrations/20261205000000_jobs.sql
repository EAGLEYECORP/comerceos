-- =============================================================================
-- Sprint 4: durable background jobs (site generation first).
-- A job's steps record their output in `state`; a runner that dies mid-way is
-- replaced by claiming the job again once its heartbeat is stale, and it skips
-- every step that already has an output. Runners act as the signed-in user, so
-- all writes go through RLS and the usual permission checks.
-- =============================================================================

create table jobs (
  id            uuid primary key default gen_random_uuid(),
  workspace_id  uuid not null references workspaces(id) on delete cascade,
  kind          text not null check (kind in ('site.generate')),
  status        text not null default 'queued' check (status in ('queued','running','completed','failed')),
  input         jsonb not null default '{}'::jsonb,
  state         jsonb not null default '{}'::jsonb,   -- step name → output
  progress      jsonb not null default '[]'::jsonb,   -- [{step, label, status, note?}] for the UI
  result        jsonb,
  error         text,
  attempts      integer not null default 0,
  heartbeat_at  timestamptz,
  created_by    uuid references auth.users(id),
  created_at    timestamptz not null default now(),
  finished_at   timestamptz
);
create index on jobs (workspace_id, created_at desc);

alter table jobs enable row level security;
create policy tenant_read on jobs for select to authenticated using (app.has_permission(workspace_id, 'site.read'));
create policy tenant_write on jobs for all to authenticated
  using (app.has_permission(workspace_id, 'site.write')) with check (app.has_permission(workspace_id, 'site.write'));

-- A runner is considered gone after this long without a heartbeat.
create or replace function app.job_stale_after() returns interval language sql immutable as $$ select interval '45 seconds' $$;

/*
 * Claims a job for a runner: only when it's queued, or running with a stale
 * heartbeat. Concurrent claims are serialised by the row lock, so exactly one
 * runner wins. Returns the job, or nothing if someone else holds it / it's done.
 */
create or replace function public.claim_job(p_job uuid, p_max_attempts int default 5)
returns setof jobs
language plpgsql security invoker set search_path = public, app as $$
declare j jobs;
begin
  select * into j from jobs where id = p_job for update;
  if j.id is null then return; end if;
  if not app.has_permission(j.workspace_id, 'site.write') then
    raise exception 'You do not have permission to run this job' using errcode = '42501';
  end if;
  if j.status = 'queued' or (j.status = 'running' and (j.heartbeat_at is null or j.heartbeat_at < now() - app.job_stale_after())) then
    if j.attempts >= p_max_attempts then
      update jobs set status = 'failed', error = coalesce(error, 'Gave up after repeated interruptions'), finished_at = now()
       where id = p_job returning * into j;
      return;
    end if;
    update jobs set status = 'running', heartbeat_at = now(), attempts = attempts + 1, error = null
     where id = p_job returning * into j;
    return next j;
  end if;
end $$;

create or replace function public.job_is_stale(p_job uuid) returns boolean
language sql stable security invoker set search_path = public, app as $$
  select status = 'running' and (heartbeat_at is null or heartbeat_at < now() - app.job_stale_after()) from jobs where id = p_job;
$$;

revoke execute on function public.claim_job(uuid, int), public.job_is_stale(uuid) from public;
grant execute on function public.claim_job(uuid, int), public.job_is_stale(uuid) to authenticated;
grant execute on function app.job_stale_after() to authenticated;

-- -----------------------------------------------------------------------------
-- create_site: pages may say which menu they belong to ("header" by default,
-- "footer" for legal pages, "none" to stay out of menus).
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
                from jsonb_array_elements(p_pages) p
                where p ->> 'path' <> '/' and coalesce(p ->> 'menu', 'header') = 'header') ||
               '[{"label":"Shop","href":"/collections/all"}]'::jsonb),
    ('footer', '[{"label":"Shop","href":"/collections/all"},{"label":"Search","href":"/search"}]'::jsonb ||
               (select coalesce(jsonb_agg(jsonb_build_object('label', p ->> 'title', 'href', p ->> 'path')), '[]')
                from jsonb_array_elements(p_pages) p where p ->> 'menu' = 'footer'))
  ) as m(key, items)
  where s.id = v_site;

  insert into forms (workspace_id, site_id, key, name, fields, creates_lead) values
    (p_workspace, v_site, 'newsletter', 'Newsletter', '[{"name":"email","type":"email","required":true}]', true),
    (p_workspace, v_site, 'contact', 'Contact', '[{"name":"name","type":"text"},{"name":"email","type":"email","required":true},{"name":"message","type":"textarea","required":true}]', true);

  perform app.audit(p_workspace, 'site.created', 'site', v_site);
  return v_site;
end $$;

-- -----------------------------------------------------------------------------
-- apply_brand: the generator saves the chosen look and voice to the brand kit,
-- and records the niche on the workspace (workspaces are only writable by
-- settings managers, so this is a definer function gated on site.write).
-- -----------------------------------------------------------------------------
create or replace function public.apply_brand(p_workspace uuid, p_tagline text, p_voice jsonb, p_colors jsonb, p_fonts jsonb, p_niche text)
returns void
language plpgsql security definer set search_path = public, app as $$
begin
  if not app.has_permission(p_workspace, 'site.write') then
    raise exception 'You do not have permission to edit the brand' using errcode = '42501';
  end if;
  update brand_kits set
    tagline = coalesce(nullif(trim(p_tagline), ''), tagline),
    voice = voice || coalesce(p_voice, '{}'),
    colors = coalesce(p_colors, colors),
    fonts = coalesce(p_fonts, fonts),
    updated_at = now()
  where id = (select id from brand_kits where workspace_id = p_workspace order by created_at limit 1);
  update workspaces set niche = left(trim(p_niche), 80)
  where id = p_workspace and nullif(trim(coalesce(p_niche, '')), '') is not null;
  perform app.audit(p_workspace, 'brand.generated', 'workspace', p_workspace);
end $$;

revoke execute on function public.apply_brand(uuid, text, jsonb, jsonb, jsonb, text) from public;
grant execute on function public.apply_brand(uuid, text, jsonb, jsonb, jsonb, text) to authenticated;

-- Store address availability for the wizard (other tenants' sites are invisible under RLS).
create or replace function public.subdomain_available(p_subdomain text) returns boolean
language sql stable security definer set search_path = public, app as $$
  select app.is_valid_slug(p_subdomain) and not exists (select 1 from sites where subdomain = p_subdomain::citext);
$$;
revoke execute on function public.subdomain_available(text) from public;
grant execute on function public.subdomain_available(text) to authenticated;
