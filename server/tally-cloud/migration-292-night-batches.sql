-- Migration 292 (28-Dec-2026, branch next-fix-srv-1228). DRAFT, written, NOT run: the owner reads it and runs it on
-- staging first. Add-only: two functions replaced in place (gst_run_post, guarded by its text; the job gst-share-parity,
-- guarded by its command), three new tables, three new functions, one new job. Nothing dropped, no row of an existing
-- table changed. Needs 164 (gst_share_books_all), 206 (night_runs), 209 (gst_run_post), pg_cron and pg_net.
-- Why (staging's logs, 21-27 Dec 2026):
--   1. Every night 20:00-24:00 UTC gst-run answered 546 WORKER_LIMIT ("CPU Time exceeded") 27-116 times (rising: 27, 54,
--      91, 108, 103, 116). The job gst-share-parity posted share_parity for ALL 27 books at once every 5 minutes; the edge
--      runtime runs those requests side by side in a few workers, one book's work counts against the others' CPU, and a
--      worker over its limit takes every request in it down (27 "CPU Time exceeded" lines on 27-Dec made 116 546s).
--      Side by side, the runs' own clock also ran 2-4 times slow, so most of the ones that lived stopped "over the run's
--      time" (part B checked 0-3 of each book's 8-21 months a night; the largest book 8 of 18 months of part A).
--      Now: 2 books a minute (gst_share_books_parity), the books taken in turn by when they were last tried (a book whose
--      run is cut off writes nothing, so "least recently checked" would take the same book first every time); each run
--      goes on from what the runs before kept (gst-run's handler, same branch: the entries made are kept once).
--   2. Nobody noticed for a week: pg_cron calls the functions through pg_net, so the job "succeeds" whatever the function
--      answers, and the logs that show the 546s are not in the database. Now:
--        net_call_log      the request id and action of each call gst_run_post makes (kept a day)
--        fn_http_errors    every pg_net answer of 5xx, a timeout or an error, with the function and action when logged
--                          (copied every 5 minutes: pg_net keeps its answers a few hours only; kept 30 days; the body's
--                          error code only, e.g. WORKER_LIMIT, never its text)
--        fn_health_report(hours, min)  what went wrong in the last hours: 5xx/timeouts by function (>= min), clients whose
--                          night check failed (Daily Check not run), clients waiting over a day for their GST 3B run,
--                          pg_cron jobs that failed. server/ml-nightly/morning-report.sql prints it ("server health").
--   3. (review) tally_calc_version, the key gst_calc_prep's entries are kept on, did not see an entry re-read with the same
--      alter_id but other lines (HSN, rate, amount, ledger) or GST fields (tally_ingest_entries does not move days_at); with
--      292 every book keeps such entries, so it now also counts an order-free hash of each voucher's GST fields and
--      gst_alter_id, and of each line's ledger, amount, HSN and rate. CALC_V 152.3 -> 292.1: every version moves once, so
--      every kept result on the old version (tally_calc_results: the cloud calcs and GST 3B months; gst_calc_prep) is
--      worked out again on its next ask; nothing is deleted. Staging's largest book (7R, 24,676 entries, 69,943 lines):
--      about 50 ms before, about 157 ms after (EXPLAIN ANALYZE, read-only, 28-Dec-2026).
--   4. (review) gst_run_post waits up to 120 s for gst-run's answer (pg_net's default 5 s marked every longer run a
--      timeout); assistant-night's jobs claim one client a call every 2 minutes (night_due(1)) instead of 4-20 at once.
-- One transaction, lock_timeout 3 s, safe twice. SECURITY DEFINER with search_path public, pg_temp; grants explicit.
-- How to apply:  sbq.sh server/tally-cloud/migration-292-night-batches.sql
-- Check after:   select jobname, schedule, command from cron.job where jobname in ('gst-share-parity', 'fn-http-errors-capture');
--                select * from public.fn_health_report(24, 5);
-- To undo the schedules only (the old ones: 209's parity job; assistant-night's as on staging, command night_due(null)):
--   select cron.schedule('gst-share-parity', '*/5 20-23 * * *', $$ select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', d.book_id) from public.gst_share_books_all(200) d)); $$);
--   select cron.schedule(j.jobname, case j.jobname when 'assistant-night-a' then '30-50/10 20 * * *' else '*/10 21-23 * * *' end,
--          replace(j.command, 'night_due(1)', 'night_due(null)')) from cron.job j where j.jobname in ('assistant-night-a', 'assistant-night-b');
begin;
set local lock_timeout = '3s';

-- ---------------------------------------------------------------- 0. what 292 needs, and its names free (or its own)
do $guard$
declare bad text[] := '{}'; p record; tag constant text := 'night batches (migration 292)'; cmd text;
begin
  if to_regprocedure('public.gst_share_books_all(integer)') is null then bad := bad || 'gst_share_books_all (migration 164) is missing'::text; end if;
  if to_regprocedure('public.gst_run_post(jsonb[])') is null then bad := bad || 'gst_run_post (migration 209) is missing'::text; end if;
  if to_regclass('public.night_runs') is null or to_regclass('public.gst_calc_queue') is null or to_regclass('public.clients') is null then
    bad := bad || 'night_runs (206), gst_calc_queue (153) or clients is missing'::text; end if;
  if to_regclass('cron.job') is null or to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('net._http_response') is null then
    bad := bad || 'pg_cron or pg_net is not there'::text; end if;
  -- gst_run_post: 209's text as on staging (md5 of its body) or already 292's
  select md5(x.prosrc) as m, coalesce(obj_description(x.oid, 'pg_proc'), '') as c into p from pg_proc x where x.oid = to_regprocedure('public.gst_run_post(jsonb[])');
  if found and p.c <> tag and p.m <> '74c3620b1238004afbf6816b314c5938' then bad := bad || 'gst_run_post is not the text 209 made (changed since)'::text; end if;
  -- the job: 209's command or already 292's
  select j.command into cmd from cron.job j where j.jobname = 'gst-share-parity';
  if cmd is not null and md5(cmd) <> '5d32b1356c05a035c3a2606417ca0aeb' and cmd not like '%gst_share_books_parity(%' then
    bad := bad || 'the job gst-share-parity is not the command 209 made (changed since)'::text; end if;
  -- tally_calc_version: staging's text (migration 152's, md5 of its body) or already 292's
  select md5(x.prosrc) as m, coalesce(obj_description(x.oid, 'pg_proc'), '') as c into p from pg_proc x where x.oid = to_regprocedure('public.tally_calc_version(uuid)');
  if not found then bad := bad || 'tally_calc_version (migration 152) is missing'::text;
  elsif p.c <> tag and p.m <> '582f7077f3a52083878939c1684a9f55' then bad := bad || 'tally_calc_version is not the text 152 made (changed since)'::text; end if;
  if to_regclass('public.tally_lines') is null then bad := bad || 'tally_lines is missing'::text; end if;
  -- assistant-night's jobs: staging's command or already one client a call
  for p in select j.jobname, j.command from cron.job j where j.jobname in ('assistant-night-a', 'assistant-night-b') loop
    if md5(p.command) <> '759f369c8f9ebe27c373d2f472689db7' and p.command not like '%night_due(1)%' then
      bad := bad || ('the job ' || p.jobname || ' is not the command on staging (changed since)'); end if;
  end loop;
  for p in select x.proname, coalesce(obj_description(x.oid, 'pg_proc'), '') c from pg_proc x
            where x.pronamespace = 'public'::regnamespace and x.proname in ('gst_share_books_parity', 'fn_http_errors_capture', 'fn_health_report') loop
    if p.c <> tag then bad := bad || ('another function named ' || p.proname || ' exists'); end if;
  end loop;
  for p in select c.relname, coalesce(obj_description(c.oid, 'pg_class'), '') d from pg_class c
            where c.relnamespace = 'public'::regnamespace and c.relname in ('gst_parity_tries', 'net_call_log', 'fn_http_errors') loop
    if p.d <> tag then bad := bad || ('another table named ' || p.relname || ' exists'); end if;
  end loop;
  if array_length(bad, 1) > 0 then raise exception 'migration 292: %. Nothing was changed.', array_to_string(bad, '; '); end if;
end $guard$;

-- ---------------------------------------------------------------- 1. the night's parity runs: 2 books a minute, in turn
create table if not exists public.gst_parity_tries (book_id uuid primary key references public.tally_books (book_id) on delete cascade,
  tried_at timestamptz not null default now(), tries bigint not null default 1);
comment on table public.gst_parity_tries is 'night batches (migration 292)';
alter table public.gst_parity_tries enable row level security;
revoke all on table public.gst_parity_tries from public, anon, authenticated, service_role;

-- the books gst_share_books_all gives, the least recently tried first, none tried in the last 4 minutes (a run still
-- going); each taken is marked tried now (so a run cut off by the CPU limit does not keep its book first)
create or replace function public.gst_share_books_parity(p_n integer default 2)
returns table (book_id uuid) language sql volatile security definer set search_path = public, pg_temp as $function$
  with c as (
    select a.book_id from public.gst_share_books_all(500) a left join public.gst_parity_tries t on t.book_id = a.book_id
     where t.tried_at is null or t.tried_at < now() - interval '4 minutes'
     order by t.tried_at nulls first, a.book_id
     limit greatest(1, least(coalesce(p_n, 2), 10)))
  insert into public.gst_parity_tries as t (book_id, tried_at) select c.book_id, now() from c
  on conflict on constraint gst_parity_tries_pkey do update set tried_at = now(), tries = t.tries + 1
  returning t.book_id;
$function$;
comment on function public.gst_share_books_parity(integer) is 'night batches (migration 292)';
revoke all on function public.gst_share_books_parity(integer) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2. what pg_net calls gst-run for, and what failed
create table if not exists public.net_call_log (id bigint primary key, fn text not null, what text, at timestamptz not null default now());
comment on table public.net_call_log is 'night batches (migration 292)';
alter table public.net_call_log enable row level security;
revoke all on table public.net_call_log from public, anon, authenticated, service_role;

create table if not exists public.fn_http_errors (id bigint primary key, at timestamptz not null, fn text, what text, status integer, code text, timed_out boolean not null default false);
comment on table public.fn_http_errors is 'night batches (migration 292)';
create index if not exists fn_http_errors_at on public.fn_http_errors (at);
alter table public.fn_http_errors enable row level security;
revoke all on table public.fn_http_errors from public, anon, authenticated, service_role;

-- 209's text, each call's request id and action logged (one insert a call), gst-run's answer waited for up to 120 s
-- (pg_net's default 5 s marked every longer run a timeout; assistant-night's jobs wait 120 s the same)
create or replace function public.gst_run_post(p_bodies jsonb[])
 returns integer language plpgsql security definer set search_path to 'public', 'pg_temp' as $function$
declare u text; k text; b jsonb; n integer := 0; rid bigint;
begin
  if coalesce(array_length(p_bodies, 1), 0) = 0 then return 0; end if;      -- nothing to send: the vault is not read
  select max(s.decrypted_secret) filter (where s.name = 'fincom_project_url'), max(s.decrypted_secret) filter (where s.name = 'gst_cron_key')
    into u, k from vault.decrypted_secrets s where s.name in ('fincom_project_url', 'gst_cron_key');
  if u is null or k is null then raise notice 'gst_run_post: Vault has no fincom_project_url or gst_cron_key'; return 0; end if;
  foreach b in array p_bodies loop
    select net.http_post(url := u || '/functions/v1/gst-run', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k), body := b, timeout_milliseconds := 120000) into rid;
    insert into public.net_call_log (id, fn, what) values (rid, 'gst-run', left(coalesce(b->>'action', '') || coalesce(' ' || (b->>'book_id'), ''), 80)) on conflict (id) do nothing;
    n := n + 1;
  end loop;
  return n;
end $function$;
comment on function public.gst_run_post(jsonb[]) is 'night batches (migration 292)';
revoke all on function public.gst_run_post(jsonb[]) from public, anon, authenticated, service_role;

-- pg_net's answers of the last 2 hours that failed, copied once (pg_net keeps them a few hours); the error code of the
-- body only (WORKER_LIMIT, ...), never its text; the log trimmed
create or replace function public.fn_http_errors_capture()
returns integer language plpgsql volatile security definer set search_path = public, pg_temp as $function$
declare n integer;
begin
  insert into public.fn_http_errors (id, at, fn, what, status, code, timed_out)
  select r.id, r.created, l.fn, l.what, r.status_code,
         left(coalesce(substring(r.content from '"code"\s*:\s*"([A-Za-z_]{1,40})"'), case when r.error_msg is not null then 'pg_net error' end, ''), 60), coalesce(r.timed_out, false)
    from net._http_response r left join public.net_call_log l on l.id = r.id
   where r.created > now() - interval '2 hours' and (r.status_code >= 500 or coalesce(r.timed_out, false) or r.error_msg is not null)
  on conflict (id) do nothing;
  get diagnostics n = row_count;
  delete from public.net_call_log where at < now() - interval '1 day';
  delete from public.fn_http_errors where at < now() - interval '30 days';
  return n;
end $function$;
comment on function public.fn_http_errors_capture() is 'night batches (migration 292)';
revoke all on function public.fn_http_errors_capture() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- 2b. the version gst_calc_prep's entries are kept on
-- 152's text (staging's, 28-Dec-2026) with two parts added ("292") and CALC_V 292.1
create or replace function public.tally_calc_version(p_book uuid)
 returns text language sql stable security definer set search_path to 'public', 'pg_temp'
as $function$
  -- every part in its place: a part with no value is the marker ~ (concat_ws would drop it and shift the rest)
  select md5(array_to_string(array['CALC_V=292.1', b.days_at::text, b.ledgers_at::text, b.from_date::text,
           (select array_to_string(array[count(*), max(v.alter_id), count(v.deleted_at), count(*) filter (where v.cancelled), count(*) filter (where v.optional)]::text[] || max(v.deleted_at)::text, ':', '~')
              from tally_vouchers v where v.book_id = b.book_id),
           -- 292: an entry re-read with the same alter_id but other GST fields, or other lines (ledger, amount, HSN, rate)
           (select array_to_string(array[sum(coalesce(v.gst_alter_id, 0)), sum(hashtext(concat_ws('~', v.guid, v.gstin, v.pos, v.cmp_gstin, v.gst_reg_type, v.gst_nature,
                     v.gst_taxability, v.gst_supply, v.gst_rcm, v.gst_ineligible, v.gst_mixed, v.ref, v.ref_date, v.irn))::bigint)]::text[], ':', '~')
              from tally_vouchers v where v.book_id = b.book_id),
           (select array_to_string(array[count(*), sum(l.amount * (hashtext(l.ledger) % 997)), sum(hashtext(coalesce(l.hsn, '^') || '~' || coalesce(l.rate::text, '^'))::bigint)]::text[], ':', '~')
              from tally_lines l where l.book_id = b.book_id),
           (select array_to_string(array[count(*), sum(hashtext(array_to_string(array[l.name, l.parent, l.open::text, l.chain::text, l.primary_group, l.merged_into, (l.deleted_at is null)::text], '~', '^'))::bigint)]::text[], ':', '~')
              from tally_ledgers l where l.book_id = b.book_id),
           (select array_to_string(array[count(*), sum(hashtext(g.name || '~' || coalesce(g.parent, '^'))::bigint)]::text[], ':', '~') from tally_groups g where g.book_id = b.book_id),
           (select array_to_string(array[count(*), sum(hashtext(d.ledger)::numeric * d.amount)]::text[], ':', '~') from tally_ledger_day d where d.book_id = b.book_id and d.merged_into is null),
           (select array_to_string(array[count(*), sum(hashtext(x.ledger || '|' || coalesce(x.name, '') || '|' || coalesce(x.type, ''))::numeric * x.amount + coalesce(x.credit_days, 0))]::text[], ':', '~')
              from tally_bills x where x.book_id = b.book_id),
           (select array_to_string(array[count(*)::text, max(i.seq)::text, max(i.updated_at)::text], ':', '~') from client_book_items i
             where i.firm_id = b.firm_id and i.client_id = b.client_id and i.key = 'map'),
           -- 152: the work its parts read, each a count, the highest change and an order-free sum of row hashes
           (select array_to_string(array[count(*)::text, max(i.seq)::text, max(i.updated_at)::text,
                     sum(hashtext(i.key || '~' || i.item || '~' || coalesce(i.data::text, '^') || '~' || i.deleted::text)::bigint)::text], ':', '~') from client_book_items i
             where i.firm_id = b.firm_id and i.client_id = b.client_id and i.key in ('ledInfo', 'msme', 'fs', 'misCfg', 'challans')),
           (select coalesce(md5((c.data -> 'choices')::text), '^') from clients c where c.firm_id = b.firm_id and c.id::text = b.client_id)], '|', '~'))
    from tally_books b where b.book_id = p_book;
$function$;
comment on function public.tally_calc_version(uuid) is 'night batches (migration 292)';
revoke all on function public.tally_calc_version(uuid) from public, anon, authenticated;
grant execute on function public.tally_calc_version(uuid) to service_role;

-- ---------------------------------------------------------------- 3. the report: what went wrong in the last hours
-- 5xx / timeouts by function and action (min or more), clients whose night check failed (with how many of the last 7
-- nights), clients waiting over a day for their GST 3B run, pg_cron jobs that failed. Names and counts only.
create or replace function public.fn_health_report(p_hours integer default 24, p_min integer default 5)
returns table (check_name text, subject text, n bigint, detail text) language sql stable security definer set search_path = public, pg_temp as $function$
  with w as (select now() - make_interval(hours => greatest(1, least(coalesce(p_hours, 24), 24 * 14))) as since, greatest(1, coalesce(p_min, 5)) as at_least)
  select 'function errors'::text, coalesce(e.fn, '(a call not logged)') || coalesce(' ' || nullif(split_part(e.what, ' ', 1), ''), ''), count(*),
         string_agg(distinct coalesce(e.status::text, case when e.timed_out then 'timeout' else 'no answer' end) || coalesce(' ' || nullif(e.code, ''), ''), ', ')
           || ', last ' || to_char(max(e.at) at time zone 'UTC', 'DD-Mon HH24:MI') || ' UTC'
    from public.fn_http_errors e, w where e.at > w.since group by 2, w.at_least having count(*) >= w.at_least
  union all
  select 'night check failed', coalesce(c.name, r.client_id), (select count(*) from public.night_runs x where x.firm_id = r.firm_id and x.client_id = r.client_id
            and x.status = 'failed' and x.night > (now() at time zone 'Asia/Kolkata')::date - 7), 'nights failed of the last 7; last: ' || left(coalesce(r.why, ''), 120)
    from public.night_runs r left join public.clients c on c.firm_id = r.firm_id and c.id::text = r.client_id, w
   where r.status = 'failed' and r.night = (select max(y.night) from public.night_runs y) and coalesce(r.started_at, now()) > w.since - interval '1 day'
  union all
  select 'gst 3b waiting', 'clients waiting over a day', count(*), 'oldest since ' || to_char(min(q.wanted_at) at time zone 'UTC', 'DD-Mon HH24:MI') || ' UTC'
    from public.gst_calc_queue q where not q.too_big and q.wanted_at < now() - interval '1 day' having count(*) > 0
  union all
  select 'cron job failed', coalesce(j.jobname, 'job ' || d.jobid), count(*), left(max(d.return_message), 120)
    from cron.job_run_details d left join cron.job j on j.jobid = d.jobid, w where d.status = 'failed' and d.start_time > w.since group by 2
  order by 1, 3 desc, 2;
$function$;
comment on function public.fn_health_report(integer, integer) is 'night batches (migration 292)';
revoke all on function public.fn_health_report(integer, integer) from public, anon, authenticated;
grant execute on function public.fn_health_report(integer, integer) to service_role;
do $g$ begin if exists (select 1 from pg_roles where rolname = 'ml_worker') then grant execute on function public.fn_health_report(integer, integer) to ml_worker; end if; end $g$;

-- ---------------------------------------------------------------- 4. the jobs (cron.schedule with the same name replaces)
select cron.schedule('gst-share-parity', '* 20-23 * * *', $job$
      select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', d.book_id) from public.gst_share_books_parity(2) d));
    $job$);
select cron.schedule('fn-http-errors-capture', '*/5 * * * *', 'select public.fn_http_errors_capture()');
-- assistant-night: one client a call every 2 minutes (the body and its 120 s as they are; only night_due(null) -> (1))
select cron.schedule(j.jobname, case j.jobname when 'assistant-night-a' then '30-58/2 20 * * *' else '*/2 21-23 * * *' end, replace(j.command, 'night_due(null)', 'night_due(1)'))
  from cron.job j where j.jobname in ('assistant-night-a', 'assistant-night-b');

commit;
