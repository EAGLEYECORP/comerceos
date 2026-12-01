-- =============================================================================
-- Sprint 1: tenancy RPCs (called from the dashboard with the user's JWT)
-- These are security definer so multi-table writes happen atomically, but each
-- one checks auth.uid() and permissions itself before doing anything.
-- =============================================================================

-- Profiles are created with the auth user.
create or replace function app.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into profiles (user_id, full_name, avatar_url)
  values (new.id,
          coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name'),
          new.raw_user_meta_data ->> 'avatar_url')
  on conflict (user_id) do nothing;
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function app.handle_new_user();

create or replace function app.is_valid_slug(s text) returns boolean
language sql immutable as $$
  select s ~ '^[a-z0-9](?:[a-z0-9]|-(?=[a-z0-9])){2,39}$'
     and s <> all (array['admin','api','app','auth','billing','dashboard','help','invite','login','logout',
                         'new','onboarding','settings','signup','status','support','www']);
$$;

-- -----------------------------------------------------------------------------
-- create_workspace: workspace + owner membership + defaults, in one transaction
-- -----------------------------------------------------------------------------
create or replace function public.create_workspace(
  p_name          text,
  p_slug          text,
  p_business_type text default 'ecommerce',
  p_country       text default null,
  p_currency      text default 'USD',
  p_locale        text default 'en',
  p_timezone      text default 'UTC'
) returns workspaces
language plpgsql security definer set search_path = public, app, extensions as $$
declare
  uid uuid := auth.uid();
  ws  workspaces;
  owner_role uuid;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  if coalesce(length(trim(p_name)), 0) not between 2 and 80 then
    raise exception 'Workspace name must be 2 to 80 characters' using errcode = '22023';
  end if;
  if not app.is_valid_slug(p_slug) then
    raise exception 'Invalid workspace URL' using errcode = '22023';
  end if;
  if p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Invalid currency code' using errcode = '22023';
  end if;
  if p_country is not null and p_country !~ '^[A-Z]{2}$' then
    raise exception 'Invalid country code' using errcode = '22023';
  end if;
  -- Abuse guard: cap workspaces a single user can create per day.
  if (select count(*) from workspaces where created_by = uid and created_at > now() - interval '1 day') >= 10 then
    raise exception 'Too many workspaces created today' using errcode = '54000';
  end if;

  insert into workspaces (name, slug, business_type, country, default_currency, default_locale, timezone, created_by)
  values (trim(p_name), p_slug, p_business_type, p_country, p_currency, p_locale, p_timezone, uid)
  returning * into ws;

  select id into owner_role from roles where workspace_id is null and key = 'owner';
  insert into workspace_members (workspace_id, user_id, role_id) values (ws.id, uid, owner_role);

  insert into inventory_locations (workspace_id, name, is_default) values (ws.id, 'Default location', true);
  insert into subscriptions (workspace_id) values (ws.id);
  insert into ai_credit_ledger (workspace_id, delta, reason)
    select ws.id, s.ai_credits_monthly, 'monthly_grant' from subscriptions s where s.workspace_id = ws.id;
  insert into brand_kits (workspace_id) values (ws.id);
  insert into audit_logs (workspace_id, actor_user_id, action, entity_type, entity_id)
    values (ws.id, uid, 'workspace.created', 'workspace', ws.id);

  return ws;
exception
  when unique_violation then
    raise exception 'That workspace URL is already taken' using errcode = '23505';
end $$;

-- -----------------------------------------------------------------------------
-- my_workspaces / workspace_context: what the signed-in user can access
-- -----------------------------------------------------------------------------
create or replace function public.my_workspaces()
returns table (id uuid, name text, slug text, role_key text, role_name text)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, w.slug::text, r.key, r.name
  from workspace_members m
  join workspaces w on w.id = m.workspace_id and w.deleted_at is null
  join roles r on r.id = m.role_id
  where m.user_id = auth.uid()
  order by w.created_at;
$$;

create or replace function public.workspace_context(p_slug text)
returns table (
  id uuid, name text, slug text, business_type text, default_currency text, plan text,
  role_key text, role_name text, permissions text[], ai_credits bigint
)
language sql stable security definer set search_path = public as $$
  select w.id, w.name, w.slug::text, w.business_type, w.default_currency::text, w.plan::text,
         r.key, r.name, r.permissions,
         (select coalesce(sum(l.delta), 0) from ai_credit_ledger l where l.workspace_id = w.id)
  from workspaces w
  join workspace_members m on m.workspace_id = w.id and m.user_id = auth.uid()
  join roles r on r.id = m.role_id
  where w.slug = p_slug::citext and w.deleted_at is null;
$$;

-- -----------------------------------------------------------------------------
-- Team: members (with emails), invitations, role changes, removal
-- -----------------------------------------------------------------------------
create or replace function public.workspace_team(p_workspace uuid)
returns table (user_id uuid, email text, full_name text, avatar_url text, role_key text, role_name text, joined_at timestamptz)
language plpgsql stable security definer set search_path = public, app, extensions as $$
begin
  if not app.is_member(p_workspace) then
    raise exception 'not a member' using errcode = '42501';
  end if;
  return query
    select m.user_id, u.email::text, p.full_name, p.avatar_url, r.key, r.name, m.created_at
    from workspace_members m
    join auth.users u on u.id = m.user_id
    left join profiles p on p.user_id = m.user_id
    join roles r on r.id = m.role_id
    where m.workspace_id = p_workspace
    order by m.created_at;
end $$;

-- Returns the raw token once; only its SHA-256 hash is stored.
create or replace function public.create_invitation(p_workspace uuid, p_email text, p_role_key text)
returns table (invitation_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = public, app, extensions as $$
declare
  uid uuid := auth.uid();
  v_role uuid;
  v_token text := encode(gen_random_bytes(24), 'hex');
  v_inv invitations;
begin
  if not app.has_permission(p_workspace, 'team.write') then
    raise exception 'You do not have permission to invite members' using errcode = '42501';
  end if;
  if p_role_key = 'owner' then
    raise exception 'Ownership is transferred, not invited' using errcode = '22023';
  end if;
  if p_email !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'Invalid email address' using errcode = '22023';
  end if;
  select id into v_role from roles
   where key = p_role_key and (workspace_id is null or workspace_id = p_workspace);
  if v_role is null then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  if exists (select 1 from workspace_members m join auth.users u on u.id = m.user_id
             where m.workspace_id = p_workspace and lower(u.email) = lower(p_email)) then
    raise exception 'This person is already a member' using errcode = '23505';
  end if;

  -- Re-inviting replaces any pending invitation for the same email.
  delete from invitations i
   where i.workspace_id = p_workspace and i.email = p_email::citext and i.accepted_at is null;

  insert into invitations (workspace_id, email, role_id, token_hash, invited_by)
  values (p_workspace, lower(p_email), v_role, encode(digest(v_token, 'sha256'), 'hex'), uid)
  returning * into v_inv;

  insert into audit_logs (workspace_id, actor_user_id, action, entity_type, entity_id, diff)
  values (p_workspace, uid, 'member.invited', 'invitation', v_inv.id, jsonb_build_object('email', lower(p_email), 'role', p_role_key));

  return query select v_inv.id, v_token, v_inv.expires_at;
end $$;

-- Public preview of an invitation (for the accept page, before sign-in).
create or replace function public.invitation_preview(p_token text)
returns table (workspace_name text, email text, role_name text, expired boolean, accepted boolean)
language sql stable security definer set search_path = public, extensions as $$
  select w.name, i.email::text, r.name, i.expires_at < now(), i.accepted_at is not null
  from invitations i
  join workspaces w on w.id = i.workspace_id
  join roles r on r.id = i.role_id
  where i.token_hash = encode(digest(p_token, 'sha256'), 'hex');
$$;

create or replace function public.accept_invitation(p_token text)
returns text   -- workspace slug
language plpgsql security definer set search_path = public, app, extensions as $$
declare
  uid uuid := auth.uid();
  v_email text;
  v_inv invitations;
  v_slug text;
begin
  if uid is null then
    raise exception 'not authenticated' using errcode = '28000';
  end if;
  select * into v_inv from invitations
   where token_hash = encode(digest(p_token, 'sha256'), 'hex')
   for update;
  if v_inv.id is null then
    raise exception 'Invitation not found' using errcode = 'P0002';
  end if;
  if v_inv.accepted_at is not null then
    raise exception 'Invitation already used' using errcode = '22023';
  end if;
  if v_inv.expires_at < now() then
    raise exception 'Invitation expired' using errcode = '22023';
  end if;
  select email into v_email from auth.users where id = uid;
  if lower(v_email) <> lower(v_inv.email::text) then
    raise exception 'This invitation was sent to a different email address' using errcode = '42501';
  end if;

  insert into workspace_members (workspace_id, user_id, role_id, invited_by)
  values (v_inv.workspace_id, uid, v_inv.role_id, v_inv.invited_by)
  on conflict (workspace_id, user_id) do nothing;
  update invitations set accepted_at = now() where id = v_inv.id;
  insert into audit_logs (workspace_id, actor_user_id, action, entity_type, entity_id)
  values (v_inv.workspace_id, uid, 'member.joined', 'invitation', v_inv.id);

  select slug::text into v_slug from workspaces where id = v_inv.workspace_id;
  return v_slug;
end $$;

create or replace function public.update_member_role(p_workspace uuid, p_user uuid, p_role_key text)
returns void
language plpgsql security definer set search_path = public, app, extensions as $$
declare
  v_role uuid;
  v_current text;
begin
  if not app.has_permission(p_workspace, 'team.write') then
    raise exception 'You do not have permission to change roles' using errcode = '42501';
  end if;
  if p_role_key = 'owner' then
    raise exception 'Use ownership transfer to make someone the owner' using errcode = '22023';
  end if;
  select r.key into v_current from workspace_members m join roles r on r.id = m.role_id
   where m.workspace_id = p_workspace and m.user_id = p_user;
  if v_current is null then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if v_current = 'owner' then
    raise exception 'The owner''s role cannot be changed' using errcode = '42501';
  end if;
  select id into v_role from roles where key = p_role_key and (workspace_id is null or workspace_id = p_workspace);
  if v_role is null then
    raise exception 'Unknown role' using errcode = '22023';
  end if;
  update workspace_members set role_id = v_role where workspace_id = p_workspace and user_id = p_user;
  insert into audit_logs (workspace_id, actor_user_id, action, entity_type, entity_id, diff)
  values (p_workspace, auth.uid(), 'member.role_changed', 'user', p_user,
          jsonb_build_object('from', v_current, 'to', p_role_key));
end $$;

create or replace function public.remove_member(p_workspace uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = public, app, extensions as $$
declare
  v_current text;
begin
  select r.key into v_current from workspace_members m join roles r on r.id = m.role_id
   where m.workspace_id = p_workspace and m.user_id = p_user;
  if v_current is null then
    raise exception 'Member not found' using errcode = 'P0002';
  end if;
  if v_current = 'owner' then
    raise exception 'The owner cannot be removed' using errcode = '42501';
  end if;
  -- Anyone may leave; removing others needs team.write.
  if p_user <> auth.uid() and not app.has_permission(p_workspace, 'team.write') then
    raise exception 'You do not have permission to remove members' using errcode = '42501';
  end if;
  delete from workspace_members where workspace_id = p_workspace and user_id = p_user;
  insert into audit_logs (workspace_id, actor_user_id, action, entity_type, entity_id)
  values (p_workspace, auth.uid(), 'member.removed', 'user', p_user);
end $$;

-- -----------------------------------------------------------------------------
-- Grants: RPCs for signed-in users; invitation preview is public.
-- -----------------------------------------------------------------------------
revoke execute on function public.create_workspace(text, text, text, text, text, text, text),
                           public.my_workspaces(), public.workspace_context(text), public.workspace_team(uuid),
                           public.create_invitation(uuid, text, text), public.invitation_preview(text),
                           public.accept_invitation(text), public.update_member_role(uuid, uuid, text),
                           public.remove_member(uuid, uuid)
  from public;
grant execute on function public.create_workspace(text, text, text, text, text, text, text),
                          public.my_workspaces(), public.workspace_context(text), public.workspace_team(uuid),
                          public.create_invitation(uuid, text, text), public.invitation_preview(text),
                          public.accept_invitation(text), public.update_member_role(uuid, uuid, text),
                          public.remove_member(uuid, uuid)
  to authenticated;
grant execute on function public.invitation_preview(text) to anon;
grant execute on function app.is_valid_slug(text) to authenticated, anon;

-- -----------------------------------------------------------------------------
-- Fix: partitions don't inherit RLS when queried directly. Lock down the events
-- partition (deny-all; reads go through the parent's policies or the service role).
-- The pg_cron job that creates monthly partitions must do the same for each one.
-- -----------------------------------------------------------------------------
alter table events_default enable row level security;
revoke all on events_default from anon, authenticated;
