-- migration 295: job alerts (branch next-job-alerts-1229, 29-Dec-2026)
-- The owner's rule: a job that keeps failing after its retries (3 or more in a row) is raised for Claude to look at and fix.
-- Adds (nothing changed or deleted, no job's behaviour touched; it only reads the jobs' own records):
--   job_alerts          one row per failing thing (source, key): first and last failure, tries, a short error (no secrets,
--                       no narrations or amounts; client names only), status open -> handled (Claude on it) -> resolved
--                       (the source healthy again, set by the scan). One live (open/handled) row per source and key.
--   job_alerts_scan()   every 15 minutes (job 'job-alerts-scan'); what it counts as failing:
--     cron            a pg_cron job (active) whose last 3 or more runs failed (runs of the last 3 days)
--     night_runs      a client's latest night (last 3 nights) failed after 3 tries, or 'running' over 3 hours
--     gst_calc_queue  a client with attempts >= 3 (the claim stops taking it at 3); too_big (parked on purpose) left out
--     fn_http_errors  a function and action (e.g. gst-run share_parity <book>) with 3 or more 5xx / 546 / timeouts in 24 h
--     ml_runs         the latest night failed (the ML server's hourly retries ran out: its 07:00 'database unreachable'
--                     row), running over 8 hours, or no night started in 30 hours
--     ml_client       a client whose last 3 ML nights were all failed or rolled back
--     tax_sources     an active source not ok and with no good read for 3 days (it is read daily)
--     tax_documents   a document still new or failed after 3 or more attempts
--     tally_post_jobs a posting not done after 3 or more attempts (updated in the last 3 days); read only
--     job_alerts_scan a source the scan itself could not read (its error), so a broken check is seen too
--   Each source is read on its own: one that errors leaves its alerts as they are. Alerts no longer failing: resolved.
--   A handled alert still failing 24 hours after it was handled opens again.
--   job_alerts_open()   the open alerts (service_role; nobody else).
-- One transaction, lock_timeout 3 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
-- How to apply:  sbq.sh server/tally-cloud/migration-295-job-alerts.sql
-- Check after:   select public.job_alerts_scan(); select * from public.job_alerts_open();
-- Mark handled:  update public.job_alerts set status = 'handled', handled_at = now(), note = '...' where id = N and status = 'open';
begin;
set local lock_timeout = '3s';

do $guard$
declare bad text[] := '{}'; p record; tag constant text := 'job alerts (migration 295)'; cmd text;
begin
  if to_regclass('cron.job') is null or to_regprocedure('cron.schedule(text,text,text)') is null then bad := bad || 'pg_cron is not there'::text; end if;
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('job_alerts_scan', 'job_alerts_open') loop
    if p.c <> tag then bad := bad || ('another function named ' || p.proname || ' exists'); end if;
  end loop;
  if to_regclass('public.job_alerts') is not null and coalesce(obj_description(to_regclass('public.job_alerts'), 'pg_class'), '') <> tag then
    bad := bad || 'another table named job_alerts exists'::text; end if;
  if to_regclass('cron.job') is not null then
    select j.command into cmd from cron.job j where j.jobname = 'job-alerts-scan';
    if found and md5(cmd) <> md5('select public.job_alerts_scan()') then bad := bad || 'another job named job-alerts-scan exists'::text; end if;
  end if;
  if array_length(bad, 1) > 0 then raise exception 'migration 295: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

create table if not exists public.job_alerts (
  id bigserial primary key,
  source text not null,
  key text not null,
  first_failed_at timestamptz not null default now(),
  last_failed_at timestamptz not null default now(),
  tries integer not null default 0,
  last_error text,
  status text not null default 'open' check (status in ('open', 'handled', 'resolved')),
  handled_at timestamptz,
  resolved_at timestamptz,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now());
comment on table public.job_alerts is 'job alerts (migration 295)';
create unique index if not exists job_alerts_live on public.job_alerts (source, key) where status <> 'resolved';
alter table public.job_alerts enable row level security;
revoke all on table public.job_alerts from public, anon, authenticated, service_role;
revoke all on sequence public.job_alerts_id_seq from public, anon, authenticated, service_role;
grant select, update (status, handled_at, note) on table public.job_alerts to service_role;

create or replace function public.job_alerts_scan()
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare ok text[] := '{}'; s text; n integer;
begin
  create temp table if not exists job_alerts_now (source text, key text, first_at timestamptz, last_at timestamptz, tries integer, err text) on commit drop;
  truncate pg_temp.job_alerts_now;
  foreach s in array array['cron', 'night_runs', 'gst_calc_queue', 'fn_http_errors', 'ml_runs', 'ml_client', 'tax_sources', 'tax_documents', 'tally_post_jobs'] loop
    begin
      if s = 'cron' then   -- runs of the last 3 days, read by runid (its index); the failures since the last run that did not fail
        insert into pg_temp.job_alerts_now
        select 'cron', j.jobname, min(d.start_time) filter (where d.rn <= d.streak), max(d.start_time), d.streak, 'last: ' || max(d.return_message) filter (where d.rn = 1)
          from (select x.*, coalesce(min(x.rn) filter (where x.status <> 'failed') over (partition by x.jobid), max(x.rn) over (partition by x.jobid) + 1) - 1 as streak
                  from (select r.jobid, r.status, r.return_message, r.start_time, row_number() over (partition by r.jobid order by r.runid desc) rn
                          from cron.job_run_details r
                         where r.runid > (select max(runid) from cron.job_run_details) - 60000 and r.start_time > now() - interval '3 days'
                           and r.status not in ('starting', 'running')) x) d
          join cron.job j on j.jobid = d.jobid and j.active
         where d.streak >= 3 group by j.jobname, d.streak;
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
          from public.fn_http_errors e where e.at > now() - interval '24 hours' group by e.fn, e.what having count(*) >= 3;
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
         group by m.firm_id, m.client_id having count(*) = 3 and bool_and(m.status in ('failed', 'rolled_back'));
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
        select 'tally_post_jobs', p.id::text, p.created_at, p.updated_at, p.attempts,
               coalesce(c.name, p.client_id) || ': posting ' || p.status || ' after ' || p.attempts || ' attempts'
          from public.tally_post_jobs p left join public.clients c on c.firm_id = p.firm_id and c.id = p.client_id
         where p.attempts >= 3 and p.status in ('waiting', 'taken', 'running', 'failed') and p.updated_at > now() - interval '3 days';
      end if;
      ok := ok || s;
    exception when others then   -- this source left as it is; the scan's own alert says why
      insert into pg_temp.job_alerts_now values ('job_alerts_scan', s, now(), now(), 1, 'could not read: ' || sqlstate || ' ' || sqlerrm);
    end;
  end loop;
  ok := ok || 'job_alerts_scan'::text;

  insert into public.job_alerts as a (source, key, first_failed_at, last_failed_at, tries, last_error)
  select distinct on (x.source, left(x.key, 200)) x.source, left(x.key, 200), coalesce(x.first_at, now()), coalesce(x.last_at, now()), coalesce(x.tries, 0),
         -- no secrets: tokens, bearer headers and key=value secrets hidden; short
         left(regexp_replace(coalesce(x.err, ''), '(eyJ[A-Za-z0-9_-]{8,}[A-Za-z0-9._-]*|bearer\s+\S+|(api[_-]?key|token|secret|password|apikey)\s*[=:]\s*\S+)', '[hidden]', 'gi'), 240)
    from pg_temp.job_alerts_now x order by x.source, left(x.key, 200), x.last_at desc nulls last
  on conflict (source, key) where status <> 'resolved' do update
     set last_failed_at = greatest(a.last_failed_at, excluded.last_failed_at), tries = excluded.tries, last_error = excluded.last_error, updated_at = now(),
         status = case when a.status = 'handled' and a.handled_at < now() - interval '24 hours' then 'open' else a.status end
   where (a.tries, a.last_error, a.last_failed_at) is distinct from (excluded.tries, excluded.last_error, greatest(a.last_failed_at, excluded.last_failed_at))
      or (a.status = 'handled' and a.handled_at < now() - interval '24 hours');

  update public.job_alerts a set status = 'resolved', resolved_at = now(), updated_at = now()
   where a.status <> 'resolved' and a.source = any(ok)
     and not exists (select 1 from pg_temp.job_alerts_now x where x.source = a.source and left(x.key, 200) = a.key);

  select count(*) into n from public.job_alerts where status = 'open';
  return n;
end $function$;
comment on function public.job_alerts_scan() is 'job alerts (migration 295)';
revoke all on function public.job_alerts_scan() from public, anon, authenticated, service_role;

create or replace function public.job_alerts_open()
returns setof public.job_alerts language sql stable security definer set search_path = public, pg_temp as $function$
  select * from public.job_alerts where status = 'open' order by last_failed_at desc, id;
$function$;
comment on function public.job_alerts_open() is 'job alerts (migration 295)';
revoke all on function public.job_alerts_open() from public, anon, authenticated;
grant execute on function public.job_alerts_open() to service_role;

select cron.schedule('job-alerts-scan', '*/15 * * * *', 'select public.job_alerts_scan()');
commit;
