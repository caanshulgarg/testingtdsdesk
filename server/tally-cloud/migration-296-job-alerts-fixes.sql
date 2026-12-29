-- migration 296: job alerts fixes (branch next-job-alerts-1229, 29-Dec-2026). After 295 (replaces its job_alerts_scan).
-- Review of 295; job_alerts_scan() now:
--   cron            a job with no name ('jobid N') no longer stops the scan (job_alerts.key is not null); each job's last runs
--                   (the last 60000 runs by runid), not a 3-day window, so a daily job's 3 failures in a row count
--   fn_http_errors  3 or more in 24 h AND one in the last 2 hours (an old burst resolves)
--   ml_client       the last 3 nights failed or rolled back, at least one failed (rollbacks alone are the guard working)
--   tally_post_jobs not dismissed; taken/running only when stuck over 2 hours; updated (or created) in the last 14 days
--   redaction       also user:password@ in URLs, authorization / x-cron-key / *_key / apikey / token values (JSON, headers,
--                   Bearer/Basic), bare sb_secret_ / sb_publishable_ / sk- keys
--   reopen          a handled alert reopens on least(handled_at, now()) older than 24 h
-- Job job-alerts-scan: every 15 minutes at 7, 22, 37, 52 (off the :00 crowd), 60 s cap. The cap is in the job's command: a
-- function's own SET statement_timeout does not limit the statement that calls it (tested), the job's SET does.
-- Guards: job_alerts_scan must be 295's or 296's (md5 of its body), the job's command 295's or 296's. Nothing else changed,
-- nothing deleted. One transaction, lock_timeout 3 s, safe twice. SECURITY DEFINER, search_path public, pg_temp; grants explicit.
-- How to apply:  sbq.sh server/tally-cloud/migration-296-job-alerts-fixes.sql
-- Check after:   select schedule, command from cron.job where jobname = 'job-alerts-scan'; select public.job_alerts_scan();
-- Undo:          re-run migration-295-job-alerts.sql's function and schedule (its guard refuses 296's job command: run its parts by hand)
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; src text; cmd text;
begin
  if to_regclass('public.job_alerts') is null or to_regclass('cron.job') is null then bad := bad || 'migration 295 is not there'::text; end if;
  select p.prosrc into src from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname = 'job_alerts_scan' and p.pronargs = 0;
  if src is null or md5(src) not in ('0881a896106df25a9b9d72352b6a025e', '97c20b1d04c157e6a3f9f6de0142030e') then bad := bad || 'job_alerts_scan is not 295''s or 296''s'::text; end if;
  if to_regclass('cron.job') is not null then
    select j.command into cmd from cron.job j where j.jobname = 'job-alerts-scan';
    if not found or cmd not in ('select public.job_alerts_scan()', 'set statement_timeout = ''60s''; select public.job_alerts_scan()') then
      bad := bad || 'job job-alerts-scan is missing or not 295''s or 296''s'::text; end if;
  end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 296: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create or replace function public.job_alerts_scan()
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare ok text[] := '{}'; s text; n integer;
begin
  create temp table if not exists job_alerts_now (source text, key text, first_at timestamptz, last_at timestamptz, tries integer, err text) on commit drop;
  truncate pg_temp.job_alerts_now;
  foreach s in array array['cron', 'night_runs', 'gst_calc_queue', 'fn_http_errors', 'ml_runs', 'ml_client', 'tax_sources', 'tax_documents', 'tally_post_jobs'] loop
    begin
      if s = 'cron' then   -- each job's last runs (the last 60000 runs, read by runid: its only index); the failures since the last run that did not fail
        insert into pg_temp.job_alerts_now
        select 'cron', coalesce(j.jobname, 'jobid ' || j.jobid), min(d.start_time) filter (where d.rn <= d.streak), max(d.start_time), d.streak, 'last: ' || max(d.return_message) filter (where d.rn = 1)
          from (select x.*, coalesce(min(x.rn) filter (where x.status <> 'failed') over (partition by x.jobid), max(x.rn) over (partition by x.jobid) + 1) - 1 as streak
                  from (select r.jobid, r.status, r.return_message, r.start_time, row_number() over (partition by r.jobid order by r.runid desc) rn
                          from cron.job_run_details r
                         where r.runid > (select max(runid) from cron.job_run_details) - 60000
                           and r.status not in ('starting', 'running')) x) d
          join cron.job j on j.jobid = d.jobid and j.active
         where d.streak >= 3 group by j.jobid, j.jobname, d.streak;
      elsif s = 'night_runs' then
        insert into pg_temp.job_alerts_now
        select 'night_runs', r.firm_id || '/' || r.client_id, f.first_at, coalesce(r.finished_at, r.started_at), greatest(r.tries, f.n),
               coalesce(c.name, r.client_id) || ': night ' || r.night || ' ' || r.status || ' after ' || r.tries || ' tries; ' || f.n || ' failed of the last 7 nights; ' || coalesce(r.why, '')
          from (select distinct on (y.firm_id, y.client_id) y.* from public.night_runs y where y.night >= current_date - 3 order by y.firm_id, y.client_id, y.night desc) r
          left join public.clients c on c.firm_id = r.firm_id and c.id = r.client_id
          cross join lateral (select count(*)::int n, min(z.started_at) first_at from public.night_runs z
                               where z.firm_id = r.firm_id and z.client_id = r.client_id and z.status = 'failed' and z.night > current_date - 8) f
         where (r.status = 'failed' and r.tries >= 3) or (r.status = 'running' and r.started_at < now() - interval '3 hours');
      elsif s = 'gst_calc_queue' then
        insert into pg_temp.job_alerts_now
        select 'gst_calc_queue', q.firm_id || '/' || q.client_id, q.first_wanted, coalesce(q.taken_at, q.wanted_at), q.attempts,
               coalesce(c.name, q.client_id) || ': GST run not finished after ' || q.attempts || ' attempts (the queue stops at 3)'
          from public.gst_calc_queue q left join public.clients c on c.firm_id = q.firm_id and c.id = q.client_id
         where q.attempts >= 3 and not q.too_big;
      elsif s = 'fn_http_errors' then
        insert into pg_temp.job_alerts_now
        select 'fn_http_errors', coalesce(e.fn, '(call not logged)') || coalesce(' ' || nullif(e.what, ''), ''), min(e.at), max(e.at), count(*)::int,
               string_agg(distinct coalesce(e.status::text, case when e.timed_out then 'timeout' else 'no answer' end) || coalesce(' ' || nullif(e.code, ''), ''), ', ')
          from public.fn_http_errors e where e.at > now() - interval '24 hours' group by e.fn, e.what
        having count(*) >= 3 and max(e.at) > now() - interval '2 hours';   -- an old burst resolves
      elsif s = 'ml_runs' then
        insert into pg_temp.job_alerts_now
        select 'ml_runs', 'nightly', r.started_at, coalesce(r.finished_at, r.started_at), 1,
               case when r.status = 'failed' then 'night failed: ' || coalesce(r.error, '')
                    when r.status = 'running' and r.started_at < now() - interval '8 hours' then 'running since ' || to_char(r.started_at at time zone 'UTC', 'DD-Mon HH24:MI') || ' UTC'
                    else 'no night started since ' || to_char(r.started_at at time zone 'UTC', 'DD-Mon HH24:MI') || ' UTC' end
          from (select * from public.ml_runs order by id desc limit 1) r
         where r.status = 'failed' or (r.status = 'running' and r.started_at < now() - interval '8 hours') or r.started_at < now() - interval '30 hours';
      elsif s = 'ml_client' then
        insert into pg_temp.job_alerts_now
        select 'ml_client', m.firm_id || '/' || m.client_id, min(m.created_at), max(m.created_at), count(*)::int,
               max(coalesce(c.name, m.client_id)) || ': last 3 nights ' || string_agg(m.status, ', ' order by m.run_id) || '; last: ' || coalesce((array_agg(m.error order by m.run_id desc))[1], '')
          from public.ml_client_metrics m left join public.clients c on c.firm_id = m.firm_id and c.id = m.client_id
         where m.run_id in (select id from public.ml_runs order by id desc limit 3)
         group by m.firm_id, m.client_id having count(*) = 3 and bool_and(m.status in ('failed', 'rolled_back')) and bool_or(m.status = 'failed');   -- rollbacks alone are the guard working
      elsif s = 'tax_sources' then
        insert into pg_temp.job_alerts_now
        select 'tax_sources', t.name, t.last_ok_at, t.last_checked_at, 3, coalesce(t.last_status, 'never read') || coalesce(': ' || t.last_error, '')
               || '; last good read ' || coalesce(to_char(t.last_ok_at at time zone 'UTC', 'DD-Mon HH24:MI') || ' UTC', 'never')
          from public.tax_sources t
         where t.active and t.last_checked_at is not null and t.last_status is distinct from 'ok' and coalesce(t.last_ok_at, '-infinity') < now() - interval '3 days';
      elsif s = 'tax_documents' then
        insert into pg_temp.job_alerts_now
        select 'tax_documents', d.id::text, d.created_at, coalesce(d.fetched_at, d.created_at), d.attempts,
               d.status || ' after ' || d.attempts || ' attempts: ' || coalesce(d.ref_no, '') || ' ' || coalesce(d.title, '')
          from public.tax_documents d where d.status in ('new', 'failed') and d.attempts >= 3;
      elsif s = 'tally_post_jobs' then   -- read only: the job's id, status, attempts and client name; never its entries or message
        insert into pg_temp.job_alerts_now
        select 'tally_post_jobs', p.id::text, p.created_at, coalesce(p.updated_at, p.created_at), p.attempts,
               coalesce(c.name, p.client_id) || ': posting ' || p.status || ' after ' || p.attempts || ' attempts'
          from public.tally_post_jobs p left join public.clients c on c.firm_id = p.firm_id and c.id = p.client_id
         where p.attempts >= 3 and p.dismissed_at is null and coalesce(p.updated_at, p.created_at) > now() - interval '14 days'
           and (p.status in ('waiting', 'failed') or (p.status in ('taken', 'running') and coalesce(p.updated_at, p.created_at) < now() - interval '2 hours'));   -- in progress: only stuck
      end if;
      ok := ok || s;
    exception when others then   -- this source left as it is; the scan's own alert says why
      insert into pg_temp.job_alerts_now values ('job_alerts_scan', s, now(), now(), 1, 'could not read: ' || sqlstate || ' ' || sqlerrm);
    end;
  end loop;
  ok := ok || 'job_alerts_scan'::text;

  insert into public.job_alerts as a (source, key, first_failed_at, last_failed_at, tries, last_error)
  select distinct on (x.source, coalesce(left(x.key, 200), '(none)')) x.source, coalesce(left(x.key, 200), '(none)'), coalesce(x.first_at, now()), coalesce(x.last_at, now()), coalesce(x.tries, 0),
         -- no secrets: JWTs, user:password@ in URLs, key/token/authorization values (JSON or headers), sb_secret_/sk- keys hidden; short
         left(regexp_replace(coalesce(x.err, ''), '(eyJ[A-Za-z0-9_-]{8,}[A-Za-z0-9._-]*|\w+://[^\s/@]+@\S*|(authorization|x-cron-key|\w*_key|apikey|api[_-]?key|token|secret|password)"?\s*[=:]\s*"?(bearer\s+|basic\s+)?[^\s",}]+|bearer\s+\S+|\m(sb_secret_|sb_publishable_|sk-)[A-Za-z0-9_-]+)', '[hidden]', 'gi'), 240)
    from pg_temp.job_alerts_now x order by x.source, coalesce(left(x.key, 200), '(none)'), x.last_at desc nulls last
  on conflict (source, key) where status <> 'resolved' do update
     set last_failed_at = greatest(a.last_failed_at, excluded.last_failed_at), tries = excluded.tries, last_error = excluded.last_error, updated_at = now(),
         status = case when a.status = 'handled' and least(a.handled_at, now()) < now() - interval '24 hours' then 'open' else a.status end
   where (a.tries, a.last_error, a.last_failed_at) is distinct from (excluded.tries, excluded.last_error, greatest(a.last_failed_at, excluded.last_failed_at))
      or (a.status = 'handled' and least(a.handled_at, now()) < now() - interval '24 hours');

  update public.job_alerts a set status = 'resolved', resolved_at = now(), updated_at = now()
   where a.status <> 'resolved' and a.source = any(ok)
     and not exists (select 1 from pg_temp.job_alerts_now x where x.source = a.source and coalesce(left(x.key, 200), '(none)') = a.key);

  select count(*) into n from public.job_alerts where status = 'open';
  return n;
end $function$;
comment on function public.job_alerts_scan() is 'job alerts (migration 295)';
revoke all on function public.job_alerts_scan() from public, anon, authenticated, service_role;

select cron.schedule('job-alerts-scan', '7-59/15 * * * *', 'set statement_timeout = ''60s''; select public.job_alerts_scan()');
commit;
