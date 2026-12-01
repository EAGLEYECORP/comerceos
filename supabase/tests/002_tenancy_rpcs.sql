-- Workspace creation, invitations and team management RPCs.
\set ON_ERROR_STOP 1
begin;

insert into auth.users(id,email,raw_user_meta_data) values
  ('20000000-0000-0000-0000-000000000001','jade@luna.test','{"full_name":"Jade Martin"}'),
  ('20000000-0000-0000-0000-000000000002','sam@luna.test','{}'),
  ('20000000-0000-0000-0000-000000000003','mallory@evil.test','{}');

do $$ begin
  if (select full_name from profiles where user_id = '20000000-0000-0000-0000-000000000001') <> 'Jade Martin' then
    raise exception 'FAIL: profile not created from auth user metadata';
  end if;
end $$;

set local role authenticated;

-- Jade creates a workspace and gets owner + defaults.
set local request.jwt.claim.sub = '20000000-0000-0000-0000-000000000001';
do $$
declare ws workspaces; ctx record;
begin
  ws := create_workspace('Luna Skin', 'luna-skin', 'ecommerce', 'FR', 'EUR', 'fr', 'Europe/Paris');
  select * into ctx from workspace_context('luna-skin');
  if ctx.role_key <> 'owner' then raise exception 'FAIL: creator is not owner'; end if;
  if ctx.ai_credits <> 100 then raise exception 'FAIL: expected 100 starting AI credits, got %', ctx.ai_credits; end if;
  if ctx.default_currency <> 'EUR' then raise exception 'FAIL: currency not stored'; end if;
  if (select count(*) from inventory_locations where workspace_id = ws.id and is_default) <> 1 then
    raise exception 'FAIL: default inventory location missing';
  end if;
  if (select count(*) from brand_kits where workspace_id = ws.id) <> 1 then raise exception 'FAIL: brand kit missing'; end if;
  if (select count(*) from my_workspaces()) <> 1 then raise exception 'FAIL: my_workspaces should list 1'; end if;

  begin
    perform create_workspace('Bad', 'Bad Slug!');
    raise exception 'FAIL: invalid slug accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform create_workspace('Reserved', 'admin');
    raise exception 'FAIL: reserved slug accepted';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform create_workspace('Dup', 'luna-skin');
    raise exception 'FAIL: duplicate slug accepted';
  exception when unique_violation then null;
  end;

  -- Invite Sam as staff and Mallory-targeted invite for Sam's address check later.
  perform set_config('test.ws', ws.id::text, true);
  perform set_config('test.token', (select token from create_invitation(ws.id, 'Sam@Luna.test', 'staff')), true);
  perform set_config('test.token2', (select token from create_invitation(ws.id, 'other@luna.test', 'viewer')), true);
  begin
    perform create_invitation(ws.id, 'x@luna.test', 'owner');
    raise exception 'FAIL: owner role was invitable';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform create_invitation(ws.id, 'jade@luna.test', 'staff');
    raise exception 'FAIL: existing member was re-invited';
  exception when unique_violation then null;
  end;
end $$;

-- Tokens are stored hashed, never raw.
reset role;
do $$ begin
  if exists (select 1 from invitations where token_hash = current_setting('test.token')) then
    raise exception 'FAIL: raw invitation token stored';
  end if;
end $$;
set local role authenticated;

-- Mallory: not a member, sees nothing and can do nothing.
set local request.jwt.claim.sub = '20000000-0000-0000-0000-000000000003';
do $$ begin
  if exists (select 1 from workspace_context('luna-skin')) then raise exception 'FAIL: outsider got workspace context'; end if;
  if exists (select 1 from workspaces) then raise exception 'FAIL: outsider can see workspaces'; end if;
  begin
    perform create_invitation(current_setting('test.ws')::uuid, 'm2@evil.test', 'admin');
    raise exception 'FAIL: outsider created an invitation';
  exception when insufficient_privilege then null;
  end;
  begin
    perform workspace_team(current_setting('test.ws')::uuid);
    raise exception 'FAIL: outsider listed the team';
  exception when insufficient_privilege then null;
  end;
  begin  -- stolen token for someone else's address
    perform accept_invitation(current_setting('test.token'));
    raise exception 'FAIL: invitation accepted by the wrong email';
  exception when insufficient_privilege then null;
  end;
end $$;

-- Sam accepts and becomes staff (no team management).
set local request.jwt.claim.sub = '20000000-0000-0000-0000-000000000002';
do $$
declare p record;
begin
  select * into p from invitation_preview(current_setting('test.token'));
  if p.workspace_name <> 'Luna Skin' or p.role_name <> 'Staff' or p.expired or p.accepted then
    raise exception 'FAIL: invitation preview wrong: %', row_to_json(p);
  end if;
  if accept_invitation(current_setting('test.token')) <> 'luna-skin' then raise exception 'FAIL: accept returned wrong slug'; end if;
  if (select role_key from workspace_context('luna-skin')) <> 'staff' then raise exception 'FAIL: Sam is not staff'; end if;
  begin
    perform accept_invitation(current_setting('test.token'));
    raise exception 'FAIL: invitation reused';
  exception when invalid_parameter_value then null;
  end;
  begin
    perform create_invitation(current_setting('test.ws')::uuid, 'x@luna.test', 'viewer');
    raise exception 'FAIL: staff created an invitation';
  exception when insufficient_privilege then null;
  end;
  if (select count(*) from workspace_team(current_setting('test.ws')::uuid)) <> 2 then
    raise exception 'FAIL: team should have 2 members';
  end if;
end $$;

-- Jade manages roles; the owner is protected.
set local request.jwt.claim.sub = '20000000-0000-0000-0000-000000000001';
do $$ begin
  begin
    perform update_member_role(current_setting('test.ws')::uuid, '20000000-0000-0000-0000-000000000001', 'staff');
    raise exception 'FAIL: owner role changed';
  exception when insufficient_privilege then null;
  end;
  perform update_member_role(current_setting('test.ws')::uuid, '20000000-0000-0000-0000-000000000002', 'admin');
end $$;

-- Sam (now admin) can invite but cannot remove the owner; then leaves.
set local request.jwt.claim.sub = '20000000-0000-0000-0000-000000000002';
do $$ begin
  perform create_invitation(current_setting('test.ws')::uuid, 'new@luna.test', 'viewer');
  begin
    perform remove_member(current_setting('test.ws')::uuid, '20000000-0000-0000-0000-000000000001');
    raise exception 'FAIL: owner removed';
  exception when insufficient_privilege then null;
  end;
  perform remove_member(current_setting('test.ws')::uuid, '20000000-0000-0000-0000-000000000002');
  if exists (select 1 from workspace_context('luna-skin')) then raise exception 'FAIL: Sam still has access after leaving'; end if;
end $$;

reset role;
do $$ begin
  if (select count(*) from audit_logs where workspace_id = current_setting('test.ws')::uuid) < 6 then
    raise exception 'FAIL: team actions were not audit-logged';
  end if;
end $$;

rollback;
