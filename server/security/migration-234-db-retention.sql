-- Migration 234 (12-Dec-2026, branch next-fix-db-retention). A DRAFT: written and tested here (tests/run_migration234.py on
-- pg_stand); NOT run anywhere. The owner reads it and it is run on staging; the app works before and after it.
-- WHEN TO RUN: any time. It changes no existing table (it makes two small new ones) and deletes nothing itself; lock_timeout
-- is 10 s, so if something holds a lock it stops with "lock timeout" and nothing is changed: run it again a little later.
-- HOW TO APPLY (two steps, in this order):
--   1. FIRST its index, one statement per call, checked valid (an invalid one left by a cut-off build is dropped and
--      built again; exit 1 if it stays invalid); CONCURRENTLY, so reads and writes of the table go on while it builds:
--        python3 tools/apply_concurrent_indexes.py --run "sbq.sh" server/security/migration-234-indexes.sql
--      (client_book_items_history_replaced_at: the 90-day purge finds its oldest rows by it, not by a table scan)
--   2. then this file, as one query:                      sbq.sh server/security/migration-234-db-retention.sql
--
--
-- Database clean-up, after the 11-Dec stop (the 2 GB disk filled; now 8 GB with autoscale): old rows go by themselves,
-- in small batches, every night; and a warning once a day when the disk is 70% full or more.
--   fincom_retention     a PROCEDURE that COMMITS after each batch (migration 157's cron_run_details_trim is the model):
--                        no SET clause, not SECURITY DEFINER (either forbids COMMIT), every name schema-qualified;
--                        lock_timeout 5 s set again with set_config after each commit. Only its owner may call it
--                        (postgres: the role every pg_cron job runs as; public, anon, authenticated and service_role have
--                        no right). Deletes, oldest first, 5,000 rows a batch, at most 50,000 rows a table a run, within a
--                        time budget of 120 s that is cut to fit the session's statement_timeout, if it has one (half
--                        of it, or 20 s under it if more: 100 s in the SQL editor's 2 min), so the call returns before
--                        the timeout.
--                        Each batch is committed when done: a later failure (a lock wait over 5 s cuts that batch off;
--                        it alone is undone; the next table is still done) or a cut-off connection never undoes the
--                        batches already committed. What is left goes the next night. Called as a statement ON ITS OWN:
--                          call public.fincom_retention();
--                        Not inside BEGIN ... COMMIT, and not after another statement in the same query ("set ...; call
--                        ..." is one implicit transaction block, and its COMMIT is refused: "invalid transaction
--                        termination"; tested). So the job sets no statement_timeout: postgres has none of its own on
--                        staging (pg_roles, 12-Dec); the 120 s budget, the caps and lock_timeout bound the run, as for
--                        'cron-run-details-trim' (a lone CALL that commits, succeeding daily on staging).
--                        WAL: 50,000 run-log rows are about 20 MB, spread over 10 commits; the space freed is reused by
--                        the tables after autovacuum (the disk does not shrink).
--                        Answers p_result (and RAISE NOTICE) {table: {deleted, batches, more, cutoff, error}, seconds}:
--                          cron.job_run_details              pg_cron's run log: older than 7 days by
--                                                            coalesce(start_time, end_time). On 12-Dec: 173,183 rows, of
--                                                            which 89,533 are older than 7 days (the existing 14-day trim
--                                                            keeps the rest): two nights (50,000, then the rest), then about
--                                                            11,500 a night (one day's runs). Every row is username postgres.
--                          public.client_book_items_history  what each save_book_items replaced: older than 90 days
--                                                            (replaced_at). Nothing today (the oldest is 29-Oct-2026); the
--                                                            first rows go on 27-Jan-2027. Nothing in the app reads it (only
--                                                            save_book_items writes it; RLS select for the firm's members).
--                          public.fb_audit_log               NEVER deleted here (reported only, deleted 0): FinCom Books'
--                                                            edit log is append-only by design (trigger fb_audit_log_keep
--                                                            raises on any DELETE; the nightly fb_selfcheck verifies the hash
--                                                            chain from its first row, the vouchers' versions and every row's
--                                                            last after-image against it, and turns a book read-only if any
--                                                            is missing; docs/FULL-BOOKS-PLAN.md 7.4: 8 years, removed only by
--                                                            an archive step the owner confirms). The 1-year floor holds.
--   fincom_disk_check()  SECURITY DEFINER, search_path public, pg_temp. pg_database_size(current_database()) + the WAL
--                        (sum of pg_ls_waldir(); on any error skipped, its message in the answer, the check goes on)
--                        against the disk set in fincom_retention_settings (8 GB). At 70% or more: one row a day (India date) in
--                        platform_notices, kind 'db_disk': "FinCom's cloud database is 72% full (5.8 of 8 GB). Increase the
--                        disk in Supabase › Project Settings › Compute and Disk." Below 70%: nothing written.
--   fincom_retention_settings  one row: the disk size (8 GB), the warning level (70%), the days kept (7, 90), the batch,
--                        the cap and the time budget. Change a value with an UPDATE (a second run of this file keeps it).
--   platform_notices     notices for FinCom's owner (platform admins), not for a firm: kind, India day (one a kind a day),
--                        the words, the figures, read_at/read_by. RLS: read by a superadmin only (is_superadmin():
--                        platform_admins and two-step); the service role (the console) reads it and marks it read. No
--                        page shows it yet: the console's Health or the app's bell can read it later.
--                        (No existing table fits: tally_alerts and app_alert_dismissals are a firm's bell, announcements
--                        go to firms. platform_admins is empty on staging on 12-Dec: only the service role reads it now.)
--   pg_cron jobs         'fincom-retention-daily'    21:27 UTC = 02:57 India time: call public.fincom_retention()
--                        'fincom-disk-warning-daily' 02:58 UTC = 08:28 India time: set statement_timeout 1 min;
--                                                    select public.fincom_disk_check()
--                        (02:47 India time, 21:17 UTC, is taken by 'call-retention' and 'tally-recorder-archive-trim').
--                        Each unscheduled by name first if there, then scheduled.
--   Left as it is: 'cron-run-details-trim' (21:53 UTC, public.cron_run_details_trim: 14 days). It finds nothing once this
--   runs. Not unscheduled here: the owner decides.
-- ADD-ONLY: one index (step 1), two tables, a procedure, a function, two pg_cron jobs. Nothing is dropped, changed or
-- deleted by running this file; the deletes happen only when the job (or a person) calls fincom_retention. Safe to run twice (if not exists, create or
-- replace, the settings row inserted only if missing, the jobs unscheduled by name and scheduled again).
-- Rights (Supabase's default privileges give anon, authenticated and service_role ALL on new tables, sequences and
-- routines, so each is revoked from all four first): fincom_retention: its owner only; fincom_disk_check: execute for
-- service_role; fincom_retention_settings: select, update for service_role; platform_notices: select for authenticated
-- through RLS (superadmin only), select and update (read_at, read_by) for service_role; its sequence: nobody.
-- To run the clean-up now, by hand, in the SQL editor, this line ALONE in the box (each call at most 50,000 rows a
-- table, 100 s at most under the editor's 2 min):   call public.fincom_retention();
-- UNDO (only if the owner asks; nothing deleted comes back):
--   select cron.unschedule('fincom-retention-daily'); select cron.unschedule('fincom-disk-warning-daily');
--   drop procedure public.fincom_retention(int, int, jsonb); drop function public.fincom_disk_check();
--   drop table public.platform_notices; drop table public.fincom_retention_settings;
--   drop index concurrently public.client_book_items_history_replaced_at;
begin;
set local lock_timeout = '10s';

do $names$
begin
  if to_regclass('public.client_book_items_history') is null then
    raise exception 'migration 234: public.client_book_items_history is not on this database. Nothing was changed.';
  end if;
  if to_regprocedure('public.is_superadmin()') is null then
    raise exception 'migration 234: public.is_superadmin() is not on this database. Nothing was changed.';
  end if;
end $names$;

-- ---------------------------------------------------------------- settings (one row)
create table if not exists public.fincom_retention_settings (
  id            boolean primary key default true check (id),
  disk_bytes    bigint  not null default 8589934592 check (disk_bytes > 0),   -- the disk set in Supabase: 8 GB
  warn_pct      numeric not null default 70 check (warn_pct > 0 and warn_pct <= 100),
  cron_log_days int     not null default 7 check (cron_log_days >= 1),
  history_days  int     not null default 90 check (history_days >= 90),
  batch_rows    int     not null default 5000 check (batch_rows between 100 and 20000),
  cap_rows      int     not null default 50000 check (cap_rows between 100 and 500000),   -- per table per run
  run_seconds   int     not null default 120 check (run_seconds between 0 and 1800),
  updated_at    timestamptz not null default now()
);
insert into public.fincom_retention_settings (id) values (true) on conflict (id) do nothing;
alter table public.fincom_retention_settings enable row level security;
revoke all on table public.fincom_retention_settings from public, anon, authenticated, service_role;
grant select, update on table public.fincom_retention_settings to service_role;

-- ---------------------------------------------------------------- notices for FinCom's owner
create table if not exists public.platform_notices (
  id       bigserial primary key,
  kind     text not null,                 -- 'db_disk'
  day      date not null,                 -- India date: one notice a kind a day
  words    text not null,
  data     jsonb not null default '{}'::jsonb,
  at       timestamptz not null default now(),
  read_at  timestamptz,
  read_by  uuid,
  unique (kind, day)
);
alter table public.platform_notices enable row level security;
drop policy if exists platform_notices_read on public.platform_notices;
create policy platform_notices_read on public.platform_notices for select to authenticated using ((select is_superadmin()));
revoke all on table public.platform_notices from public, anon, authenticated, service_role;
grant select on table public.platform_notices to authenticated;
grant select, update (read_at, read_by) on table public.platform_notices to service_role;
revoke all on sequence public.platform_notices_id_seq from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- the clean-up
-- A procedure that commits after each batch (as cron_run_details_trim, migration 157): no SET clause and not SECURITY
-- DEFINER (either forbids COMMIT); every name schema-qualified; only its owner (postgres, the role pg_cron runs every job
-- as) may call it. lock_timeout 5 s is set again after each commit (a COMMIT starts a new transaction).
create or replace procedure public.fincom_retention(p_batch int default null, p_cap int default null, inout p_result jsonb default null)
language plpgsql as $procedure$
declare
  st record; lim int := 5000; cap int := 50000; run_s numeric := 120; budget interval; st_ms bigint;
  cron_days int := 7; hist_days int := 90; t0 timestamptz := clock_timestamp();
  names text[]; tbls text[]; ords text[]; ages text[]; days int[]; i int;
  cut timestamptz; head timestamptz; want int; n int; done int; b int; err text; more boolean; res jsonb := '{}'::jsonb;
begin
  perform set_config('lock_timeout', '5s', true);
  select * into st from public.fincom_retention_settings where id;
  if found then
    lim := st.batch_rows; cap := st.cap_rows; run_s := st.run_seconds;
    cron_days := st.cron_log_days; hist_days := st.history_days;
  end if;
  lim := least(greatest(coalesce(p_batch, lim), 1), 20000);
  cap := least(greatest(coalesce(p_cap, cap), 0), 500000);
  hist_days := greatest(hist_days, 90);                     -- the floor, whatever the settings say
  -- the time budget, and never past the session's statement_timeout (the SQL editor's 2 min; the job has none): it stops
  -- in time to return, so what it did is kept and reported
  select s.setting::bigint into st_ms from pg_catalog.pg_settings s where s.name = 'statement_timeout';
  if coalesce(st_ms, 0) > 0 then run_s := least(run_s, greatest(st_ms / 2000.0, (st_ms - 20000) / 1000.0)); end if;
  budget := make_interval(secs => run_s);

  -- table, the order rows go in (its key or an index), the age of a row, the days kept
  names := array['cron.job_run_details', 'client_book_items_history'];
  tbls  := array['cron.job_run_details', 'public.client_book_items_history'];
  ords  := array['x.runid', 'x.replaced_at'];
  ages  := array['coalesce(x.start_time, x.end_time)', 'x.replaced_at'];
  days  := array[cron_days, hist_days];
  for i in 1 .. array_length(names, 1) loop
    done := 0; b := 0; err := null; more := false;
    if to_regclass(tbls[i]) is null then
      res := res || jsonb_build_object(names[i], jsonb_build_object('deleted', 0, 'error', 'not on this database'));
      continue;
    end if;
    cut := now() - make_interval(days => days[i]);
    -- the first rows in that order: when none of them is older than the cut there is nothing to do, and no table scan
    execute format('select min(e) from (select %s as e from %s x order by %s limit $1) h', ages[i], tbls[i], ords[i]) into head using lim;
    if head < cut then
      loop
        if clock_timestamp() - t0 >= budget then more := true; exit; end if;
        want := least(lim, cap - done);
        if want <= 0 then more := true; exit; end if;
        begin
          execute format('delete from %1$s d where d.ctid = any (array(select x.ctid from %1$s x where %2$s < $1 order by %3$s limit $2))',
                         tbls[i], ages[i], ords[i])
            using cut, want;
          get diagnostics n = row_count;
        exception when others then
          err := sqlstate || ' ' || sqlerrm; n := -1;
        end;
        if n < 0 then more := true; exit; end if;
        commit;                                               -- this batch is kept, whatever comes after
        perform set_config('lock_timeout', '5s', true);
        done := done + n; b := b + 1;
        exit when n < want;
      end loop;
    end if;
    res := res || jsonb_build_object(names[i], jsonb_build_object('deleted', done, 'batches', b, 'more', more, 'cutoff', cut, 'error', err));
  end loop;

  -- FinCom Books' edit log: never deleted (append-only, kept 8+ years); its oldest row, for the record
  if to_regclass('public.fb_audit_log') is not null then
    execute 'select l.at from public.fb_audit_log l order by l.seq limit 1' into head;
    res := res || jsonb_build_object('fb_audit_log', jsonb_build_object('deleted', 0, 'oldest', head,
             'kept', 'all rows: append-only edit log of FinCom Books, kept 8+ years; never deleted here'));
  end if;
  p_result := res || jsonb_build_object('seconds', round(extract(epoch from clock_timestamp() - t0)::numeric, 2), 'budget_seconds', run_s);
  raise notice 'fincom_retention: %', p_result;
end $procedure$;
revoke all on procedure public.fincom_retention(int, int, jsonb) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------- the disk warning
create or replace function public.fincom_disk_check()
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $function$
declare
  cap bigint := 8589934592; warn numeric := 70; db bigint; wal bigint; used bigint; raw numeric; pct numeric; v_words text; gib numeric := 1073741824;
  v_day date := (now() at time zone 'Asia/Kolkata')::date; n int := 0; capt text; wal_err text;
begin
  select s.disk_bytes, s.warn_pct into cap, warn from fincom_retention_settings s where s.id;
  cap := coalesce(cap, 8589934592); warn := coalesce(warn, 70);
  db := pg_database_size(current_database());
  begin
    select coalesce(sum(w.size), 0) into wal from pg_ls_waldir() w;
  exception when others then wal := null; wal_err := sqlerrm;    -- not permitted (or any error): the database alone
  end;
  used := db + coalesce(wal, 0);
  raw := used * 100.0 / cap; pct := round(raw, 1);
  capt := case when round(cap / gib, 1) = trunc(cap / gib) then trunc(cap / gib)::text else round(cap / gib, 1)::text end;
  if raw >= warn then
    v_words := format('FinCom''s cloud database is %s%% full (%s of %s GB). Increase the disk in Supabase › Project Settings › Compute and Disk.',
                    floor(raw), round(used / gib, 1), capt);
    insert into platform_notices (kind, day, words, data)
    values ('db_disk', v_day, v_words, jsonb_build_object('pct', pct, 'db_bytes', db, 'wal_bytes', wal, 'disk_bytes', cap, 'warn_pct', warn))
    on conflict (kind, day) do nothing;
    get diagnostics n = row_count;
  end if;
  return jsonb_build_object('pct', pct, 'db_bytes', db, 'wal_bytes', wal, 'wal', case when wal is null then 'skipped: ' || coalesce(wal_err, '') else 'counted' end,
                            'disk_bytes', cap, 'warn_pct', warn, 'warned', raw >= warn, 'notice_added', n > 0, 'words', v_words);
end $function$;
revoke all on function public.fincom_disk_check() from public, anon, authenticated, service_role;
grant execute on function public.fincom_disk_check() to service_role;

-- ---------------------------------------------------------------- the two daily jobs: unscheduled by name if there, then scheduled
do $cron$
declare j record;
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('cron.job') is null then
    raise notice 'migration 234: pg_cron is not here: nothing scheduled (run call public.fincom_retention() and select public.fincom_disk_check() by hand)';
  else
    for j in select * from (values
        ('fincom-retention-daily', '27 21 * * *', 'call public.fincom_retention()'),
        ('fincom-disk-warning-daily', '58 2 * * *', 'set statement_timeout = ''1min''; select public.fincom_disk_check()')
      ) v(name, sch, cmd) loop
      perform cron.unschedule(c.jobid) from cron.job c where c.jobname = j.name;
      perform cron.schedule(j.name, j.sch, j.cmd);
    end loop;
  end if;
end $cron$;

commit;
