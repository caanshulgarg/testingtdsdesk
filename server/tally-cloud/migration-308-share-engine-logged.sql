-- migration-308-share-engine-logged.sql (31-Dec-2026, branch next-fix-cron76-1231). Tested by tests/run_migration308.py.
-- Why (staging's job alert 76, fn_http_errors "(call not logged)", 3 in 24h): pg_net requests 335 (30-Dec 20:00:00 UTC),
-- 788, 791 and 794 (31-Dec 10:00, 10:30, 11:00) timed out at 5000 ms with no net_call_log row. All four were the job
-- gst-share-engine (170, */10): it calls net.http_post itself, so the call is not logged (fn/what NULL in fn_http_errors),
-- and with pg_net's default 5000 ms. Its neighbours 783-793 are the same call answering {"ok":true,"moved":false,...}
-- every 10 minutes; only the :00/:30 ones (when fincom-books-catchup */3 and the */5 jobs fire too) ran over 5 s: gst-run
-- booting (its share_engine is two tiny rpcs: gst_cron_ok, gst_share_engine_put). Harmless: share_engine only writes which
-- engine gst-run runs (idempotent; the next tick, and every share_* call, writes it again); no money, return or Tally post.
-- What 308 does: gst-share-engine calls gst_run_post (logged as gst-run 'share_engine', 120 s timeout, the way
-- gst-share-sweep, gst-run-warm and gst-share-parity call gst-run) and runs at 8,18,..,58 instead of :00/:30.
-- No table or function changed; gst_run_post's grants restated as they are (postgres only). Guarded by md5 on the job's
-- command (170's, or 308's own: safe twice).
-- Check after:  select schedule, command from cron.job where jobname = 'gst-share-engine';
--               select l.what, r.status_code, r.timed_out from public.net_call_log l join net._http_response r using (id)
--                where l.what = 'share_engine' order by l.id desc limit 5;
-- Undo (170's): select cron.schedule('gst-share-engine', '*/10 * * * *', <170's command, as in migration 170>);
begin;
set local lock_timeout = '3s';

do $g$
declare c text;
begin
  if to_regprocedure('public.gst_run_post(jsonb[])') is null then raise exception '308: public.gst_run_post(jsonb[]) is missing, nothing changed'; end if;
  if to_regprocedure('cron.schedule(text,text,text)') is null then raise exception '308: pg_cron is not there, nothing changed'; end if;
  select j.command into c from cron.job j where j.jobname = 'gst-share-engine';
  if c is null then raise exception '308: the job gst-share-engine is missing (needs 170), nothing changed'; end if;
  if md5(c) not in ('7eac68972296a2df3defc55767b584a1', '09c923d3eaba6cea40dbe28c7343bdad') then
    raise exception '308: the job gst-share-engine is not the command 170 made (md5 %), nothing changed', md5(c);
  end if;
end $g$;

revoke all on function public.gst_run_post(jsonb[]) from public, anon, authenticated;

select cron.schedule('gst-share-engine', '8-59/10 * * * *', $job$
      select public.gst_run_post(array['{"action":"share_engine"}'::jsonb]);
    $job$);

commit;
