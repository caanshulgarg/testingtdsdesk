-- Migration 234 (12-Dec-2026, branch next-fix-db-retention). A DRAFT: written and tested here (tests/run_migration234.py on
-- pg_stand); NOT run anywhere. The owner reads it and it is run on staging; the app works before and after it.
-- WHEN TO RUN: any time. It changes no existing table (it makes two small new ones) and deletes nothing itself; lock_timeout
-- is 10 s, so if something holds a lock it stops with "lock timeout" and nothing is changed: run it again a little later.
--
--
-- Database clean-up, after the 11-Dec stop (the 2 GB disk filled; now 8 GB with autoscale): old rows go by themselves,
-- in small batches, every night; and a warning once a day when the disk is 70% full or more.
--   fincom_retention()   SECURITY DEFINER, search_path public, pg_temp, lock_timeout 5 s. Deletes, oldest first, in
--                        batches (5,000 rows a DELETE) with a cap per table per run (50,000 rows) and a time budget (120 s);
--                        each batch is its own subtransaction, so a batch that fails (a lock wait over 5 s) is undone alone,
--                        the batches before it stay, and the other table is still done. What is left goes the next night.
--                        The job sets statement_timeout (5 min) before the call, as 'tally-post-requeue' does (a SET inside
--                        the function would not reach the statement already running). WAL: 50,000 run-log rows are about
--                        20 MB; the space freed is reused by the tables after autovacuum (the disk does not shrink).
--                        Returns {table: {deleted, batches, more, cutoff, error}}:
--                          cron.job_run_details              pg_cron's run log: started more than 7 days ago.
--                                                            About 89,000 rows on 12-Dec: two nights (50,000, then the rest);
--                                                            then about 12,000 a night (one day's runs).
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
--                        (sum of pg_ls_waldir(); skipped, and said so in its answer, if not permitted) against the disk set
--                        in fincom_retention_settings (8 GB). At 70% or more: one row a day (India date) in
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
--   pg_cron jobs         'fincom-retention-daily'    21:27 UTC = 02:57 India time: set statement_timeout 5 min;
--                                                    select public.fincom_retention()
--                        'fincom-disk-warning-daily' 02:58 UTC = 08:28 India time: set statement_timeout 1 min;
--                                                    select public.fincom_disk_check()
--                        (02:47 India time, 21:17 UTC, is taken by 'call-retention' and 'tally-recorder-archive-trim').
--                        Each unscheduled by name first if there, then scheduled.
--   Left as it is: 'cron-run-details-trim' (21:53 UTC, public.cron_run_details_trim: 14 days). It finds nothing once this
--   runs; it may be unscheduled later (select cron.unschedule('cron-run-details-trim')).
-- ADD-ONLY: two tables, two functions, two pg_cron jobs. Nothing is dropped, changed or deleted by running this file; the
-- deletes happen only when the job (or a person) calls fincom_retention(). Safe to run twice (if not exists, create or
-- replace, the settings row inserted only if missing, the jobs unscheduled by name and scheduled again).
-- Rights: no right for public, anon or authenticated on either function or the settings; execute for service_role;
-- platform_notices select for authenticated through RLS (superadmin only).
-- To run the clean-up now, by hand (each call at most 50,000 rows a table): select public.fincom_retention();
-- UNDO (only if the owner asks; nothing deleted comes back):
--   select cron.unschedule('fincom-retention-daily'); select cron.unschedule('fincom-disk-warning-daily');
--   drop function public.fincom_retention(int, int); drop function public.fincom_disk_check();
--   drop table public.platform_notices; drop table public.fincom_retention_settings;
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
revoke all on table public.fincom_retention_settings from public, anon, authenticated;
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
revoke all on table public.platform_notices from public, anon, authenticated;
grant select on table public.platform_notices to authenticated;
grant select, update (read_at, read_by) on table public.platform_notices to service_role;
revoke all on sequence public.platform_notices_id_seq from public, anon, authenticated;

-- ---------------------------------------------------------------- the clean-up
create or replace function public.fincom_retention(p_batch int default null, p_cap int default null)
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $function$
declare
  st record; lim int := 5000; cap int := 50000; budget interval := interval '120 seconds';
  cron_days int := 7; hist_days int := 90; t0 timestamptz := clock_timestamp();
  sp record; cut timestamptz; head timestamptz; want int; n int; done int; b int; err text; more boolean; res jsonb := '{}'::jsonb;
begin
  select * into st from fincom_retention_settings where id;
  if found then
    lim := st.batch_rows; cap := st.cap_rows; budget := make_interval(secs => st.run_seconds);
    cron_days := st.cron_log_days; hist_days := st.history_days;
  end if;
  lim := least(greatest(coalesce(p_batch, lim), 1), 20000);
  cap := least(greatest(coalesce(p_cap, cap), 0), 500000);
  hist_days := greatest(hist_days, 90);                     -- the floor, whatever the settings say

  for sp in select * from (values
      ('cron.job_run_details', 'cron.job_run_details', 'runid', 'x.start_time', cron_days),
      ('client_book_items_history', 'public.client_book_items_history', 'id', 'x.replaced_at', hist_days)
    ) v(name, tbl, k, e, days) loop
    done := 0; b := 0; err := null; more := false;
    if to_regclass(sp.tbl) is null then
      res := res || jsonb_build_object(sp.name, jsonb_build_object('deleted', 0, 'error', 'not on this database'));
      continue;
    end if;
    cut := now() - make_interval(days => sp.days);
    -- the oldest rows (by key: the time follows the key) first: when none of the first batch is older than the cut there
    -- is nothing to do, and no table scan
    execute format('select min(e) from (select %s as e from %s x order by x.%I limit $1) h', sp.e, sp.tbl, sp.k) into head using lim;
    if head < cut then
      loop
        if clock_timestamp() - t0 >= budget then more := true; exit; end if;
        want := least(lim, cap - done);
        if want <= 0 then more := true; exit; end if;
        begin                                                 -- one batch, its own subtransaction
          execute format('delete from %1$s where %2$I in (select x.%2$I from %1$s x where %3$s < $1 order by x.%2$I limit $2)',
                         sp.tbl, sp.k, sp.e)
            using cut, want;
          get diagnostics n = row_count;
        exception when others then
          err := sqlstate || ' ' || sqlerrm; more := true; exit;
        end;
        done := done + n; b := b + 1;
        exit when n < want;
      end loop;
    end if;
    res := res || jsonb_build_object(sp.name, jsonb_build_object('deleted', done, 'batches', b, 'more', more, 'cutoff', cut, 'error', err));
  end loop;

  -- FinCom Books' edit log: never deleted (append-only, kept 8+ years); its oldest row, for the record
  if to_regclass('public.fb_audit_log') is not null then
    execute 'select at from public.fb_audit_log order by seq limit 1' into head;
    res := res || jsonb_build_object('fb_audit_log', jsonb_build_object('deleted', 0, 'oldest', head,
             'kept', 'all rows: append-only edit log of FinCom Books, kept 8+ years; never deleted here'));
  end if;
  return res || jsonb_build_object('seconds', round(extract(epoch from clock_timestamp() - t0)::numeric, 2));
end $function$;
revoke all on function public.fincom_retention(int, int) from public, anon, authenticated;
grant execute on function public.fincom_retention(int, int) to service_role;

-- ---------------------------------------------------------------- the disk warning
create or replace function public.fincom_disk_check()
returns jsonb language plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $function$
declare
  cap bigint := 8589934592; warn numeric := 70; db bigint; wal bigint; used bigint; raw numeric; pct numeric; v_words text; gib numeric := 1073741824;
  v_day date := (now() at time zone 'Asia/Kolkata')::date; n int := 0; capt text;
begin
  select s.disk_bytes, s.warn_pct into cap, warn from fincom_retention_settings s where s.id;
  cap := coalesce(cap, 8589934592); warn := coalesce(warn, 70);
  db := pg_database_size(current_database());
  begin
    select coalesce(sum(w.size), 0) into wal from pg_ls_waldir() w;
  exception when insufficient_privilege then wal := null;       -- not permitted: the database alone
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
  return jsonb_build_object('pct', pct, 'db_bytes', db, 'wal_bytes', wal, 'wal', case when wal is null then 'not permitted: skipped' else 'counted' end,
                            'disk_bytes', cap, 'warn_pct', warn, 'warned', raw >= warn, 'notice_added', n > 0, 'words', v_words);
end $function$;
revoke all on function public.fincom_disk_check() from public, anon, authenticated;
grant execute on function public.fincom_disk_check() to service_role;

-- ---------------------------------------------------------------- the two daily jobs: unscheduled by name if there, then scheduled
do $cron$
declare j record;
begin
  if to_regprocedure('cron.schedule(text,text,text)') is null or to_regclass('cron.job') is null then
    raise notice 'migration 234: pg_cron is not here: nothing scheduled (run select public.fincom_retention() and select public.fincom_disk_check() by hand)';
  else
    for j in select * from (values
        ('fincom-retention-daily', '27 21 * * *', 'set statement_timeout = ''5min''; select public.fincom_retention()'),
        ('fincom-disk-warning-daily', '58 2 * * *', 'set statement_timeout = ''1min''; select public.fincom_disk_check()')
      ) v(name, sch, cmd) loop
      perform cron.unschedule(c.jobid) from cron.job c where c.jobname = j.name;
      perform cron.schedule(j.name, j.sch, j.cmd);
    end loop;
  end if;
end $cron$;

commit;
