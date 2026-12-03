-- Durable jobs: one runner at a time, stale runners replaced, attempts capped, RLS.
\set ON_ERROR_STOP 1
begin;
insert into auth.users(id,email) values
  ('60000000-0000-0000-0000-000000000001','owner@jobs.test'),
  ('60000000-0000-0000-0000-000000000002','other@jobs.test');
set local role authenticated;
set local request.jwt.claim.sub = '60000000-0000-0000-0000-000000000001';
do $$
declare ws uuid := (create_workspace('Jobs', 'jobs-test')).id; j uuid;
begin
  insert into jobs (workspace_id, kind, input, created_by) values (ws, 'site.generate', '{}', auth.uid()) returning id into j;
  perform set_config('test.job', j::text, true);
  if (select count(*) from claim_job(j)) <> 1 then raise exception 'FAIL: queued job not claimable'; end if;
  if (select count(*) from claim_job(j)) <> 0 then raise exception 'FAIL: running job claimed twice'; end if;
  if job_is_stale(j) then raise exception 'FAIL: fresh heartbeat reported stale'; end if;

  -- Runner dies: heartbeat goes stale → another runner can take over.
  update jobs set heartbeat_at = now() - interval '2 minutes' where id = j;
  if not job_is_stale(j) then raise exception 'FAIL: stale heartbeat not detected'; end if;
  if (select attempts from claim_job(j)) <> 2 then raise exception 'FAIL: stale job not reclaimed'; end if;

  -- Completed jobs are never claimed again.
  update jobs set status = 'completed' where id = j;
  if (select count(*) from claim_job(j)) <> 0 then raise exception 'FAIL: completed job claimed'; end if;

  -- Attempts are capped: the job fails instead of looping forever.
  update jobs set status = 'running', attempts = 5, heartbeat_at = now() - interval '2 minutes' where id = j;
  perform claim_job(j);
  if (select status from jobs where id = j) <> 'failed' then raise exception 'FAIL: attempt cap not enforced'; end if;
end $$;

set local request.jwt.claim.sub = '60000000-0000-0000-0000-000000000002';
do $$ begin
  if exists (select 1 from jobs) then raise exception 'FAIL: outsider sees jobs'; end if;
  if (select count(*) from claim_job(current_setting('test.job')::uuid)) <> 0 then raise exception 'FAIL: outsider claimed a job'; end if;
end $$;
rollback;
