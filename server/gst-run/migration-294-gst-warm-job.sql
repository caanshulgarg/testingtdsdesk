-- Migration 294 (29-Dec-2026, branch next-gst-warm-1229). The GST 3B queue's timer, which staging never had.
-- Migration 153 made the job gst-run-warm (every minute, gst-run {action: "warm"} while clients wait) only where it found
-- the Vault secrets gst_cron_key and fincom_project_url; on staging it ran before those were there, so no job was made and
-- gst_calc_queue only moved when a member's miss kicked a run (29-Dec-2026: 31 clients waiting since 11-Nov, none taken).
-- What this adds (nothing dropped, no row changed; the job made, or 153's own job replaced):
--   gst_calc_warm_n(max)  how many warm calls to make now: the clients gst_calc_take would take (its own conditions, as on
--                         staging: not too big, under 3 attempts, due, not waiting on the drain, not taken in the last 2
--                         minutes, not run in the last 20 seconds), at most max, and only what is spare of 3 gst-run runs
--                         at once: 3B runs going (153's count) plus gst-run's other calls in flight (net_call_log, no
--                         pg_net answer yet). Known limit: gst-share-sweep (209) does not count warm's calls, so a minute
--                         where 3 books fall due while 2 warm runs are going can still make 5; on staging the sweep called in 27
--                         minutes of the 24 h to 29-Dec 03:20 UTC. fn_health_report shows any 546 by function and action.
--   job gst-run-warm      every minute 00:00-19:59 UTC (05:30-01:29 IST), 20 s in (after gst-share-sweep's calls of the
--                         same tick are logged), at most 2 calls: through gst_run_post (292), so
--                         each call is logged in net_call_log ('warm'), its 5xx/timeouts land in fn_http_errors with the
--                         function and action, and its answer is waited for up to 120 s. Not 20:00-23:59 UTC: the night's
--                         parity runs (gst-share-parity) and assistant-night then load gst-run; side by side they made
--                         546 WORKER_LIMIT (292). Each call takes a different client (gst_calc_take: skip locked), so a
--                         client with many months left holds one call a minute, never the queue.
--   Unchanged, and why a client cannot loop or hold the queue: gst_calc_take counts each run taken; a run that fails or is
--   cut off (546: gst_calc_done never called) keeps its attempt; at 3 the client is marked too big and left to the app,
--   which works its 3B out itself as today (gst_calc_want takes it back a day later when wanted again). Clients are taken
--   oldest first, skip locked.
-- One transaction, lock_timeout 3 s, safe twice. SECURITY DEFINER, search_path public, pg_temp; executable by the job's owner only.
-- Needs 153 (gst_calc_queue, gst_calc_held), 292 (gst_run_post with net_call_log), pg_cron, pg_net, the Vault secrets.
-- How to apply:  sbq.sh server/gst-run/migration-294-gst-warm-job.sql
-- Check after:   select jobname, schedule, active from cron.job where jobname = 'gst-run-warm';
--                select count(*), count(*) filter (where taken_at is not null), max(attempts) from public.gst_calc_queue;
-- To stop it:    select cron.unschedule('gst-run-warm');
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; p record; tag constant text := 'gst warm job (migration 294)'; cmd text;
begin
  if to_regclass('public.gst_calc_queue') is null or to_regprocedure('public.gst_calc_held(bigint)') is null then
    bad := bad || 'gst_calc_queue or gst_calc_held (migration 153) is missing'::text; end if;
  if to_regclass('cron.job') is null or to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('net._http_response') is null then
    bad := bad || 'pg_cron or pg_net is not there'::text; end if;
  if to_regclass('public.net_call_log') is null or coalesce(obj_description(to_regprocedure('public.gst_run_post(jsonb[])'), 'pg_proc'), '') <> 'night batches (migration 292)' then
    bad := bad || 'gst_run_post is not 292''s (calls logged in net_call_log): run 292 first'::text; end if;
  if to_regclass('vault.decrypted_secrets') is null
     or (select count(distinct name) from vault.decrypted_secrets where name in ('gst_cron_key', 'fincom_project_url')) <> 2 then
    bad := bad || 'Vault has no gst_cron_key or fincom_project_url'::text; end if;
  -- the job: none, 153's own command (md5 of its text), or already 294's
  if to_regclass('cron.job') is not null then
    select j.command into cmd from cron.job j where j.jobname = 'gst-run-warm';
    if cmd is not null and md5(cmd) <> '84d589805088ac5b245badb88395498c' and cmd not like '%gst_calc_warm_n(%' then
      bad := bad || 'the job gst-run-warm is not the command 153 made (changed since)'::text; end if;
  end if;
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname = 'gst_calc_warm_n' loop
    if p.c <> tag then bad := bad || ('another function named ' || p.proname || ' exists'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 294: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- the clients gst_calc_take would take now (its conditions as on staging), at most p_max (null: 1), and only what is spare
-- of 3 gst-run runs at once: the 3B runs going (taken in the last 2 minutes, by this job or a member's miss) plus gst-run's
-- other calls in flight (gst_run_post's calls logged in net_call_log with no answer from pg_net yet: share_sweep, share_parity)
create or replace function public.gst_calc_warm_n(p_max integer default 2)
returns integer language sql stable security definer set search_path = public, pg_temp as $function$
  select greatest(0, least(coalesce(p_max, 1),
         3 - (select count(*)::int from public.gst_calc_queue g where g.taken_at >= now() - interval '2 minutes')
           - (select count(*)::int from public.net_call_log l where l.fn = 'gst-run' and l.what is distinct from 'warm' and l.at > now() - interval '150 seconds'
                and not exists (select 1 from net._http_response r where r.id = l.id)),
         (select count(*)::int from public.gst_calc_queue q
           where not q.too_big and q.attempts < 3 and q.wanted_at <= now() and not public.gst_calc_held(q.after_msg)
             and (q.taken_at is null or q.taken_at < now() - interval '2 minutes') and (q.ran_at is null or q.ran_at < now() - interval '20 seconds'))));
$function$;
comment on function public.gst_calc_warm_n(integer) is 'gst warm job (migration 294)';
revoke all on function public.gst_calc_warm_n(integer) from public, anon, authenticated, service_role;

-- 20 s into the minute: gst-share-sweep's calls of the same tick are logged by then and counted
select cron.schedule('gst-run-warm', '* 0-19 * * *', $job$
      select pg_sleep(20);
      select public.gst_run_post(array(select '{"action":"warm"}'::jsonb from generate_series(1, public.gst_calc_warm_n(2))));
$job$);

commit;
