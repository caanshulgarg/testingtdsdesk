-- Migration 293 (29-Dec-2026, branch next-fix-night-mem-1229). DRAFT, written, NOT run: the owner reads it and runs it on
-- staging first. Add-only: one new function, two jobs' commands replaced (guarded by their text). Nothing dropped, no row
-- of an existing table changed. Needs 206 (night_due), 292 (net_call_log, fn_http_errors_capture), pg_cron, pg_net, Vault.
-- Why: assistant-night's jobs called net.http_post straight from the job, so its answers were never logged in
-- net_call_log, and fn_http_errors showed Leads Brand Connect's 546 WORKER_RESOURCE_LIMIT (28-Dec 20:40, 21:10, 21:42
-- UTC) with no function name ("(a call not logged)" in fn_health_report). Now the jobs call night_post(n): the same
-- request (the same body, headers and 120 s), each one logged as gst_run_post logs gst-run's: fn 'assistant-night',
-- what 'client <client_id>'. The reminders' job (assistant-night-remind) is left as it is.
-- One transaction, lock_timeout 3 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
-- How to apply:  sbq.sh server/assistant-night/migration-293-night-post-log.sql
-- Check after:   select jobname, schedule, command from cron.job where jobname in ('assistant-night-a', 'assistant-night-b');
--                (next night) select fn, what, status, code from public.fn_http_errors where fn = 'assistant-night';
-- To undo the jobs only (292's commands, as on staging 29-Dec-2026):
--   select cron.schedule(j.jobname, j.schedule, $c$
--     select net.http_post(
--       url := (select decrypted_secret from vault.decrypted_secrets where name = 'fincom_project_url') || '/functions/v1/assistant-night',
--       headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'gst_cron_key')),
--       body := jsonb_build_object('action', 'client', 'firm_id', d.firm_id, 'client_id', d.client_id),
--       timeout_milliseconds := 120000)
--     from public.night_due(1) d
--   $c$) from cron.job j where j.jobname in ('assistant-night-a', 'assistant-night-b');
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; p record; tag constant text := 'night post log (migration 293)';
begin
  if to_regprocedure('public.night_due(integer)') is null then bad := bad || 'night_due (migration 206) is missing'::text; end if;
  if to_regclass('public.net_call_log') is null then bad := bad || 'net_call_log (migration 292) is missing'::text; end if;
  if to_regclass('cron.job') is null or to_regprocedure('cron.schedule(text,text,text)') is null or to_regnamespace('net') is null or to_regclass('vault.decrypted_secrets') is null then
    bad := bad || 'pg_cron, pg_net or Vault is not there'::text; end if;
  -- the jobs: 292's command as on staging (md5) or already 293's
  for p in select j.jobname, j.command from cron.job j where j.jobname in ('assistant-night-a', 'assistant-night-b') loop
    if md5(p.command) <> '5df7256f6b0c267d516b806b47c7a9ca' and p.command not like '%night_post(%' then
      bad := bad || ('the job ' || p.jobname || ' is not the command on staging (changed since)'); end if;
  end loop;
  select coalesce(obj_description(x.oid, 'pg_proc'), '') c into p from pg_proc x where x.pronamespace = 'public'::regnamespace and x.proname = 'night_post' limit 1;
  if found and p.c <> tag then bad := bad || 'another function named night_post exists'::text; end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 293: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- the clients night_due gives (it claims them), each sent to assistant-night as the jobs sent them, each call logged
create or replace function public.night_post(p_n integer default 1)
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare u text; k text; d record; n integer := 0; rid bigint;
begin
  select max(s.decrypted_secret) filter (where s.name = 'fincom_project_url'), max(s.decrypted_secret) filter (where s.name = 'gst_cron_key')
    into u, k from vault.decrypted_secrets s where s.name in ('fincom_project_url', 'gst_cron_key');
  if u is null or k is null then raise notice 'night_post: Vault has no fincom_project_url or gst_cron_key'; return 0; end if;
  for d in select x.firm_id, x.client_id from public.night_due(p_n) x loop
    select net.http_post(url := u || '/functions/v1/assistant-night', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k),
      body := jsonb_build_object('action', 'client', 'firm_id', d.firm_id, 'client_id', d.client_id), timeout_milliseconds := 120000) into rid;
    insert into public.net_call_log (id, fn, what) values (rid, 'assistant-night', left('client ' || d.client_id, 80)) on conflict (id) do nothing;
    n := n + 1;
  end loop;
  return n;
end $function$;
comment on function public.night_post(integer) is 'night post log (migration 293)';
revoke all on function public.night_post(integer) from public, anon, authenticated, service_role;

-- the jobs: the same schedules, the command through night_post (cron.schedule with the same name replaces)
select cron.schedule(j.jobname, j.schedule, 'select public.night_post(1)') from cron.job j where j.jobname in ('assistant-night-a', 'assistant-night-b');

commit;
