"""python3 tests/run_migration234.py - server/security/migration-234-db-retention.sql (DRAFT, not applied anywhere), on a
throwaway PostgreSQL (pg_stand, port 55634 unless PG234_PORT; its data dir under the worktree's .pg234 unless PG234_TMP,
removed at the end; never a real database), with a stand-in pg_cron (cron.job, cron.job_run_details, schedule,
unschedule), client_book_items_history and fb_audit_log (with its keep trigger) as staging has them. Made-up rows only.
  0. Supabase's default privileges modelled (anon, authenticated, service_role get ALL on new tables, sequences,
     routines); guards: no history table stops it, nothing made; the index file through tools/apply_concurrent_indexes.py
     (twice), valid; the file as ONE query through tests/api_standin.py, twice: no error, two jobs by name once each,
     the settings row not reset by the second run
  1. batches and the cap: 12,000 run-log rows older than 7 days and 300 newer; a cap of 7,000 with batches of 5,000
     deletes 7,000 in 2 batches (more: true); the next run the other 5,000 (more: false); the newer rows stay
  2. history: 90 days; rows of 89 days stay, rows of 91 days go; history_days under 90 is refused by the settings
  3. fb_audit_log: never deleted, its oldest reported
  4. a lock held on an old history row: that batch gives up after 5 s (lock timeout), the run log is still cleaned
  5. the time budget: run_seconds 0 deletes nothing (more: true)
  6. the disk warning: at 70% or more one notice a day (twice the same day: one row), its words; below 70%: none;
     WAL skipped (its error in the answer) when pg_ls_waldir is not permitted to the function's owner
  7. rights: fincom_retention a procedure, not SECURITY DEFINER, no SET, no execute for public, anon, authenticated,
     service_role; fincom_disk_check SECURITY DEFINER with search_path public, pg_temp, execute service_role only; the
     tables' rights exactly as meant despite the default privileges; notices read only by a superadmin (RLS)
  8. commits per batch: the SQL editor's way (the CALL alone, the session's statement_timeout 2 min) works, its budget
     100 s; a statement_timeout that cuts the call off keeps the batches already committed; inside BEGIN, or after a
     SET in the same query, it is refused (invalid transaction termination), so the job is the CALL alone"""
import os, sys, json, time, shutil, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
ROOT = os.path.dirname(HERE)
TMP = os.environ.get("PG234_TMP") or os.path.join(ROOT, ".pg234")   # the postgres user must reach it
MADE = not os.path.exists(TMP)
os.makedirs(TMP, exist_ok=True); os.chmod(TMP, 0o755); shutil.chown(TMP, "postgres", "postgres")
os.environ["TMPDIR"] = TMP
os.environ.setdefault("PG_STAND_SOCKDIR", TMP)
import pg_stand
M = os.environ.get("M234_FILE") or os.path.join(ROOT, "server", "security", "migration-234-db-retention.sql")
IFILE = os.path.join(ROOT, "server", "security", "migration-234-indexes.sql")
SQL = open(M).read()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def raises(fn):
    try: fn(); return None
    except RuntimeError as e: return str(e)
TABLES = r"""
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
-- is_superadmin() from a setting here (staging: platform_admins and two-step)
create or replace function is_superadmin() returns boolean language sql stable as $f$ select coalesce(current_setting('fincom.super', true), '') = 'on' $f$;
grant execute on function is_superadmin() to authenticated;
create table client_book_items_history (id bigserial primary key, firm_id uuid, client_id text, key text, item text, data jsonb, deleted boolean,
  seq bigint, saved_at timestamptz, saved_by uuid, replaced_at timestamptz not null default now(), replaced_by uuid);
create table fb_audit_log (seq bigint generated always as identity primary key, book_id uuid, at timestamptz not null default now(), action text);
create or replace function fb_no_change_trg() returns trigger language plpgsql as $f$ begin raise exception 'FinCom Books: a row of % is never changed or deleted', tg_table_name using errcode = '42501'; end $f$;
create trigger fb_audit_log_keep before delete or update on fb_audit_log for each row execute function fb_no_change_trg();
insert into fb_audit_log (at, action) values (now() - interval '800 days', 'old'), (now(), 'new');
-- a stand-in for pg_cron
create schema if not exists cron;
create table if not exists cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
create table if not exists cron.job_run_details (jobid bigint, runid bigserial primary key, job_pid int, database text, username text, command text,
  status text, return_message text, start_time timestamptz, end_time timestamptz);
create or replace function cron.schedule(n text, sch text, cmd text) returns bigint language sql as $f$ insert into cron.job (jobname, schedule, command) values (n, sch, cmd) returning jobid $f$;
create or replace function cron.unschedule(id bigint) returns boolean language sql as $f$ delete from cron.job where jobid = id returning true $f$;
"""
PORT = int(os.environ.get("PG234_PORT") or 55634)
db = pg_stand.start(PORT)
def ret(args=""): return json.loads(db.one("call public.fincom_retention(%s)" % args))
def api(sql, opts=""):
    path = os.path.join(TMP, "q.sql"); open(path, "w").write(sql); os.chmod(path, 0o644)
    r = subprocess.run(["python3", os.path.join(HERE, "api_standin.py"), str(db.port), path], capture_output=True, text=True, env=dict(os.environ, STANDIN_PGOPTIONS=opts))
    return json.loads(r.stdout)
def disk(): return json.loads(db.one("select public.fincom_disk_check()::text"))
def runlog(old, new):
    # as pg_cron: runid follows start_time (the old rows below every runid there, the new ones above)
    db.sql("insert into cron.job_run_details (jobid, runid, status, start_time, end_time) select 1, (select least(coalesce(min(runid), 0), 0) from cron.job_run_details) - g, 'succeeded', now() - interval '8 days' - g * interval '1 second', now() - interval '8 days' - g * interval '1 second' + interval '1 second' from generate_series(%d, 1, -1) g;"
           "insert into cron.job_run_details (jobid, status, start_time, end_time) select 1, 'succeeded', now() - interval '6 days' + g * interval '1 second', null from generate_series(1, %d) g;" % (old, new))
try:
    # ---------- 0. guards, run twice
    db.sql("do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;"
           "alter default privileges for role postgres in schema public grant all on tables to anon, authenticated, service_role;"
           "alter default privileges for role postgres in schema public grant all on sequences to anon, authenticated, service_role;"
           "alter default privileges for role postgres in schema public grant all on functions to anon, authenticated, service_role;")
    r = raises(lambda: db.sql(SQL))
    ok(r and "client_book_items_history is not on this database" in r, "0. no history table: stopped")
    ok(db.one("select to_regclass('public.platform_notices') is null and to_regclass('public.fincom_retention_settings') is null") == "t", "   and nothing was made")
    db.sql(TABLES)
    runner = "python3 %s %d" % (os.path.join(HERE, "api_standin.py"), db.port)
    for k in (1, 2):
        ri = subprocess.run(["python3", os.path.join(ROOT, "tools", "apply_concurrent_indexes.py"), "--run", runner, "--pause", "1", IFILE], capture_output=True, text=True)
        ok(ri.returncode == 0 and db.one("select i.indisvalid from pg_index i where i.indexrelid = 'public.client_book_items_history_replaced_at'::regclass") == "t",
           "   the index file (run %d) through apply_concurrent_indexes.py: built CONCURRENTLY, valid" % k + ("" if ri.returncode == 0 else ri.stdout[-400:] + ri.stderr[-400:]))
    a1 = api(SQL)
    db.sql("update fincom_retention_settings set warn_pct = 71")
    a2 = api(SQL)
    ok(not (isinstance(a1, dict) or isinstance(a2, dict)), "   the migration runs as one query, and runs again, without error %s %s" % (a1 if isinstance(a1, dict) else "", a2 if isinstance(a2, dict) else ""))
    jobs = db.rows("select jobname, schedule, command from cron.job order by jobname")
    ok([(j["jobname"], j["schedule"]) for j in jobs] == [("fincom-disk-warning-daily", "58 2 * * *"), ("fincom-retention-daily", "27 21 * * *")],
       "   two jobs by name, once each (unscheduled and scheduled again): %s" % [(j["jobname"], j["schedule"]) for j in jobs])
    ok(jobs[1]["command"] == "call public.fincom_retention()", "   the job: call public.fincom_retention(), on its own")
    ok(db.one("select warn_pct from fincom_retention_settings") == "71" and db.one("select count(*) from fincom_retention_settings") == "1", "   the settings row kept as changed (not reset by the second run)")
    db.sql("update fincom_retention_settings set warn_pct = 70")

    # ---------- 1. batches and the cap
    print("1. the run log: batches and the cap")
    runlog(12000, 300)
    r = ret("5000, 7000")["cron.job_run_details"]
    ok(r["deleted"] == 7000 and r["batches"] == 2 and r["more"] is True and not r["error"], "   cap 7,000, batch 5,000: %s" % r)
    ok(db.one("select count(*) from cron.job_run_details") == str(12000 - 7000 + 300), "   5,300 rows left")
    ok(db.one("select min(start_time) > now() - interval '9 days' from cron.job_run_details") == "t", "   the oldest went first")
    r = ret("5000, 7000")["cron.job_run_details"]
    ok(r["deleted"] == 5000 and r["more"] is False, "   the next run: the other 5,000, more false (%s)" % r)
    ok(db.one("select count(*) from cron.job_run_details") == "300", "   the 300 started less than 7 days ago stay")
    r = ret()["cron.job_run_details"]
    ok(r["deleted"] == 0 and r["batches"] == 0, "   nothing old: no batch at all (the oldest row checked first)")
    runlog(11000, 0)
    r = ret()["cron.job_run_details"]
    ok(r["deleted"] == 11000 and r["batches"] == 3 and r["more"] is False, "   the defaults (5,000 a batch, 50,000 a run): 11,000 in 3 batches %s" % r)

    # ---------- 2. history, 90 days
    print("2. client_book_items_history: 90 days")
    db.sql("insert into client_book_items_history (key, item, data, replaced_at) select 'map', 'L' || g, '{}'::jsonb, now() - interval '91 days' - g * interval '1 minute' from generate_series(1000, 1, -1) g;"
           "insert into client_book_items_history (key, item, data, replaced_at) select 'map', 'N' || g, '{}'::jsonb, now() - interval '89 days' + g * interval '1 minute' from generate_series(1, 500) g;")
    r = ret("300, 50000")["client_book_items_history"]
    ok(r["deleted"] == 1000 and r["batches"] == 4 and db.one("select count(*) from client_book_items_history") == "500"
       and db.one("select bool_and(item like 'N%') from client_book_items_history") == "t", "   91 days old: gone (1,000 in 4 batches of 300); 89 days old: kept (500)")
    r = raises(lambda: db.sql("update fincom_retention_settings set history_days = 30"))
    ok(r and "check" in r, "   history_days under 90: refused")

    # ---------- 3. fb_audit_log
    print("3. fb_audit_log")
    r = ret()["fb_audit_log"]
    ok(r["deleted"] == 0 and db.one("select count(*) from fb_audit_log") == "2" and r["oldest"], "   never deleted (an 800-day-old row stays); its oldest reported")

    # ---------- 4. a lock on an old history row
    print("4. a lock held by another session")
    db.sql("insert into client_book_items_history (id, key, item, data, replaced_at) select -g, 'map', 'L' || g, '{}'::jsonb, now() - interval '100 days' - g * interval '1 second' from generate_series(1, 50) g;")
    runlog(200, 0)
    held = "begin; select id from public.client_book_items_history where item = 'L25' for update; select pg_sleep(8); commit;"
    p1 = subprocess.Popen(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-q", "-c", held],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    time.sleep(0.8); t0 = time.time()
    r = ret("20, 50000"); took = time.time() - t0
    p1.wait(timeout=30)
    h, c = r["client_book_items_history"], r["cron.job_run_details"]
    ok(h["error"] and "lock timeout" in h["error"] and h["more"] is True and 4 < took < 7.5, "   history: gave up after %.1f s (%s), the batches before it kept: %d" % (took, (h["error"] or "")[:60], h["deleted"]))
    ok(c["deleted"] == 200 and not c["error"], "   the run log still cleaned (200) %s" % r)
    ok(db.one("select count(*) from client_book_items_history where replaced_at < now() - interval '90 days'") == str(50 - h["deleted"]), "   the rows of the failed batch are still there")
    r = ret()["client_book_items_history"]
    ok(r["deleted"] == 50 - h["deleted"] and not r["error"], "   the next run (no lock): the rest")

    # ---------- 5. the time budget
    print("5. the time budget")
    runlog(100, 0)
    db.sql("update fincom_retention_settings set run_seconds = 0")
    r = ret()["cron.job_run_details"]
    ok(r["deleted"] == 0 and r["more"] is True, "   run_seconds 0: nothing deleted, more true %s" % r)
    db.sql("update fincom_retention_settings set run_seconds = 120")

    # ---------- 6. the disk warning
    print("6. the disk warning")
    used = int(db.one("select pg_database_size(current_database()) + (select coalesce(sum(size), 0) from pg_ls_waldir())"))
    db.sql("update fincom_retention_settings set disk_bytes = %d" % int(used / 0.60))
    r = disk()
    ok(r["warned"] is False and db.one("select count(*) from platform_notices") == "0", "   at %s%%: no notice" % r["pct"])
    db.sql("update fincom_retention_settings set disk_bytes = %d" % int(used / 0.6999))
    r = disk()
    ok(r["warned"] is False and db.one("select count(*) from platform_notices") == "0", "   just under 70%% (%s%%): no notice" % r["pct"])
    db.sql("update fincom_retention_settings set disk_bytes = %d" % int(used / 0.725))
    r = disk()
    words = db.one("select words from platform_notices")
    ok(r["warned"] and r["notice_added"] and r["wal"] == "counted" and db.one("select count(*) from platform_notices") == "1", "   at %s%%: one notice" % r["pct"])
    ok(words.startswith("FinCom's cloud database is 72% full (") and words.endswith(" GB). Increase the disk in Supabase › Project Settings › Compute and Disk."), "   its words: " + words)
    r = disk()
    ok(r["warned"] and not r["notice_added"] and db.one("select count(*) from platform_notices") == "1", "   again the same day: no second notice")
    db.sql("update platform_notices set day = day - 1")
    r = disk()
    ok(r["notice_added"] and db.one("select count(*) from platform_notices") == "2", "   the next day: a new notice")
    db.sql("update fincom_retention_settings set disk_bytes = 8589934592")
    r = disk()
    ok(r["disk_bytes"] == 8589934592 and r["warned"] is False, "   8 GB: %s%%, no notice" % r["pct"])
    # the owner cannot list the WAL: skipped, the database alone
    db.sql("create role migr nologin bypassrls; grant usage on schema public to migr; grant select, insert on platform_notices, fincom_retention_settings to migr; grant usage on sequence platform_notices_id_seq to migr;"
           "alter function public.fincom_disk_check() owner to migr; delete from platform_notices;")
    db.sql("update fincom_retention_settings set disk_bytes = %d" % int(int(db.one("select pg_database_size(current_database())")) / 0.9))
    r = disk()
    ok(r["wal_bytes"] is None and r["wal"].startswith("skipped: permission denied") and r["db_bytes"] > 0 and r["notice_added"],
       "   pg_ls_waldir not permitted: WAL skipped (%s), the database alone counted (%s%%), the notice added" % (r["wal"][:50], r["pct"]))
    db.sql("alter function public.fincom_disk_check() owner to postgres")

    # ---------- 7. rights
    print("7. rights")
    g = lambda role, f: db.one("select has_function_privilege('%s', '%s', 'execute')" % (role, f))
    pr = "public.fincom_retention(int, int, jsonb)"
    ok(all(g(x, pr) == "f" for x in ("public", "anon", "authenticated", "service_role")) and g("postgres", pr) == "t", "   fincom_retention: nobody but its owner")
    ok(db.one("select prokind = 'p' and not prosecdef and proconfig is null from pg_proc where oid = '%s'::regprocedure" % pr) == "t", "   fincom_retention: a procedure, not SECURITY DEFINER, no SET clause")
    f = "public.fincom_disk_check()"
    ok(all(g(x, f) == "f" for x in ("public", "anon", "authenticated")) and g("service_role", f) == "t", "   fincom_disk_check: service_role only")
    ok(db.one("select prosecdef and proconfig::text like '%%search_path=public, pg_temp%%' from pg_proc where oid = '%s'::regprocedure" % f) == "t", "   fincom_disk_check: SECURITY DEFINER, search_path public, pg_temp")
    tp = lambda tbl: db.one("select string_agg(grantee || ':' || privilege_type, ',' order by grantee, privilege_type) from information_schema.role_table_grants where table_schema = 'public' and table_name = '%s' and grantee in ('anon', 'authenticated', 'service_role', 'PUBLIC')" % tbl)
    ok(tp("fincom_retention_settings") == "service_role:SELECT,service_role:UPDATE", "   the settings: service_role select, update; nobody else (%s)" % tp("fincom_retention_settings"))
    ok(tp("platform_notices") == "authenticated:SELECT,service_role:SELECT", "   platform_notices: select for authenticated and service_role only (%s)" % tp("platform_notices"))
    cp = db.one("select string_agg(grantee || ':' || privilege_type || '(' || column_name || ')', ',' order by grantee, column_name) from information_schema.column_privileges where table_name = 'platform_notices' and privilege_type <> 'SELECT' and grantee in ('anon', 'authenticated', 'service_role')")
    ok(cp == "service_role:UPDATE(read_at),service_role:UPDATE(read_by)", "   platform_notices: service_role updates read_at, read_by only (%s)" % cp)
    sq = db.one("select has_sequence_privilege('service_role', 'public.platform_notices_id_seq', 'usage') or has_sequence_privilege('anon', 'public.platform_notices_id_seq', 'usage') or has_sequence_privilege('authenticated', 'public.platform_notices_id_seq', 'usage')")
    ok(sq == "f", "   its sequence: nobody")
    ok(db.one("select has_table_privilege('anon', 'public.platform_notices', 'select')") == "f", "   platform_notices: nothing for anon")
    db.sql("grant select on platform_notices to authenticated;")   # (already) the RLS decides
    n_plain = db.one("set role authenticated; select count(*) from public.platform_notices")
    n_super = db.one("set fincom.super = 'on'; set role authenticated; select count(*) from public.platform_notices")
    ok(n_plain == "0" and n_super == "1", "   a signed-in person reads none (%s), a superadmin reads them (%s)" % (n_plain, n_super))

    # ---------- 8. commits per batch
    print("8. commits per batch")
    runlog(12000, 0)
    n0 = int(db.one("select count(*) from cron.job_run_details where start_time < now() - interval '7 days'"))
    a = api("call public.fincom_retention();", "-c statement_timeout=2min")
    pr_ = json.loads(a[0]["p_result"]) if isinstance(a, list) else {}
    ok(pr_.get("cron.job_run_details", {}).get("deleted") == n0 and pr_.get("budget_seconds") == 100 and db.one("select count(*) from cron.job_run_details where start_time < now() - interval '7 days'") == "0",
       "   the SQL editor's way (the CALL alone, statement_timeout 2 min): all %d old rows deleted, budget %s s" % (n0, pr_.get("budget_seconds", a)))
    runlog(6000, 0)
    db.sql("insert into client_book_items_history (id, key, item, data, replaced_at) select -1000 - g, 'map', 'T' || g, '{}'::jsonb, now() - interval '120 days' - g * interval '1 second' from generate_series(1, 30) g;")
    held = "begin; select id from public.client_book_items_history where item = 'T5' for update; select pg_sleep(8); commit;"
    p1 = subprocess.Popen(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-q", "-c", held],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    time.sleep(0.8)
    a = api("call public.fincom_retention(1000, 50000);", "-c statement_timeout=3s")
    p1.wait(timeout=30)
    left = db.one("select count(*) from cron.job_run_details where start_time < now() - interval '7 days'")
    ok(isinstance(a, dict) and "statement timeout" in a["message"] and left == "0",
       "   cut off by statement_timeout (3 s, waiting on a lock): the run log's 6 batches already committed stay deleted (%s left; %s)" % (left, a.get("message", a)[:70] if isinstance(a, dict) else a))
    r = raises(lambda: db.sql("begin; call public.fincom_retention(); commit;"))
    ok(r and "invalid transaction termination" in r, "   inside BEGIN ... COMMIT: refused (%s)" % (r or "")[:60])
    a = api("set statement_timeout = '2min'; call public.fincom_retention();")
    ok(isinstance(a, dict) and "invalid transaction termination" in a["message"], "   \"set ...; call ...\" as one query: refused too (so the job is the CALL alone)")
finally:
    db.stop()
    if MADE: shutil.rmtree(TMP, ignore_errors=True)       # only the folder this run made
print("\nFAILED: %d" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
