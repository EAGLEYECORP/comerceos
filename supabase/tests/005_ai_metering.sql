-- AI credits: reserve → settle, refunds on failure, cache, permissions.
\set ON_ERROR_STOP 1
begin;

insert into auth.users(id,email) values
  ('40000000-0000-0000-0000-000000000001','owner@ai.test'),
  ('40000000-0000-0000-0000-000000000002','viewer@ai.test');
set local role authenticated;
set local request.jwt.claim.sub = '40000000-0000-0000-0000-000000000001';
do $$
declare ws uuid; g uuid;
begin
  ws := (create_workspace('AI Shop', 'ai-shop')).id;
  perform set_config('test.ws', ws::text, true);
  if ai_credit_balance(ws) <> 100 then raise exception 'FAIL: starting balance should be 100'; end if;

  -- success: 8 reserved, 8 charged
  g := ai_reserve(ws, 'product.all', 'catalog', 8, '{"title":"Tee"}', 'hash-1');
  if ai_credit_balance(ws) <> 92 then raise exception 'FAIL: reservation not deducted'; end if;
  perform ai_settle(g, true, 8, 'anthropic', 'claude-opus-5-5', 'v1', '{"title":"Great Tee"}', null, 120, 300, 6400, 900);
  if ai_credit_balance(ws) <> 92 then raise exception 'FAIL: settled charge wrong'; end if;
  begin
    perform ai_settle(g, true, 8, 'anthropic', 'm', 'v1');
    raise exception 'FAIL: settled twice';
  exception when invalid_parameter_value then null;
  end;

  -- cache hit for same task/input/prompt version, miss for a new version
  if (select output from ai_cache_lookup(ws, 'product.all', 'hash-1', 'v1')) <> '{"title":"Great Tee"}' then
    raise exception 'FAIL: cache miss for identical input';
  end if;
  if exists (select 1 from ai_cache_lookup(ws, 'product.all', 'hash-1', 'v2')) then raise exception 'FAIL: cache ignored prompt version'; end if;

  -- failure: full refund, failed generations are never cached
  g := ai_reserve(ws, 'product.title', 'catalog', 2, '{}', 'hash-2');
  perform ai_settle(g, false, 2, 'anthropic', 'claude-opus-5-5', 'v1', null, 'provider timeout');
  if ai_credit_balance(ws) <> 92 then raise exception 'FAIL: failed generation not refunded'; end if;
  if exists (select 1 from ai_cache_lookup(ws, 'product.title', 'hash-2', 'v1')) then raise exception 'FAIL: failed output cached'; end if;

  -- insufficient credits
  begin
    perform ai_reserve(ws, 'product.all', 'catalog', 93, '{}', 'hash-3');
    raise exception 'FAIL: reserved more than the balance';
  exception when program_limit_exceeded then null;
  end;

  -- outcome tracking
  perform ai_record_outcome((select id from ai_generations where input_hash = 'hash-1'), 'accepted');
  if (select outcome from ai_generations where input_hash = 'hash-1') <> 'accepted' then raise exception 'FAIL: outcome not recorded'; end if;

  -- ledger is not writable directly
  begin
    insert into ai_credit_ledger (workspace_id, delta, reason) values (ws, 100000, 'topup');
    raise exception 'FAIL: member wrote to the credit ledger';
  exception when insufficient_privilege then null;
  end;

  perform set_config('test.viewer_token', (select token from create_invitation(ws, 'viewer@ai.test', 'viewer')), true);
end $$;

-- Viewer cannot spend credits or settle someone else's generation.
set local request.jwt.claim.sub = '40000000-0000-0000-0000-000000000002';
do $$
declare ws uuid := current_setting('test.ws')::uuid;
begin
  perform accept_invitation(current_setting('test.viewer_token'));
  begin
    perform ai_reserve(ws, 'product.all', 'catalog', 1, '{}', 'h');
    raise exception 'FAIL: viewer reserved credits';
  exception when insufficient_privilege then null;
  end;
  begin
    perform ai_settle((select id from ai_generations where input_hash = 'hash-1'), true, 0, 'x', 'x', 'x');
    raise exception 'FAIL: settled another user''s generation';
  exception when no_data_found then null;
  end;
end $$;

rollback;
