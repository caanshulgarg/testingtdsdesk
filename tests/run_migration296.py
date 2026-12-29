"""python3 run_migration296.py - migration 296 (next-job-alerts-1229): the review fixes to 295's job_alerts_scan, on a throwaway
PostgreSQL (pg_stand; nothing of a real database is touched; pg_cron a stand-in). Made-up clients and runs only. Checks: 296
refused before 295; 295 then 296 twice; the job's schedule and 60 s cap; a job with no name does not stop the scan; a daily
job's 3 failures over 3 days count; secrets hidden (JSON apikey, x-cron-key, *_key=, Basic, user:pw@ URLs, bare sb_secret_ /
sk-ant-); fn_http_errors needs one in the last 2 h; ml_client rollbacks alone no alert; tally_post_jobs dismissed / in
progress / old left out, stuck taken in; a handled_at in the future does not reopen; a changed scan or job stops 296."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M295 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-295-job-alerts.sql")
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-296-job-alerts-fixes.sql")
FA = "11111111-1111-1111-1111-111111111111"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG296_PORT") or 55797))
try:
    db.sql("""
      do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      create schema cron;
      create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
      create table cron.job_run_details (runid bigserial primary key, jobid bigint, status text, return_message text, start_time timestamptz, end_time timestamptz);
      create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
        insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      create table clients (id text, firm_id uuid, name text);
      create table night_runs (id bigserial, firm_id uuid, client_id text, night date, status text, tries integer default 1, why text, started_at timestamptz default now(), finished_at timestamptz);
      create table gst_calc_queue (firm_id uuid, client_id text, wanted_at timestamptz default now(), taken_at timestamptz, attempts integer default 0, too_big boolean default false, first_wanted timestamptz default now());
      create table fn_http_errors (id bigint primary key, at timestamptz, fn text, what text, status integer, code text, timed_out boolean default false);
      create table ml_runs (id bigserial primary key, started_at timestamptz default now(), finished_at timestamptz, status text, error text);
      create table ml_client_metrics (run_id bigint, firm_id uuid, client_id text, status text, error text, created_at timestamptz default now());
      create table tax_sources (id bigserial, name text, active boolean, last_checked_at timestamptz, last_ok_at timestamptz, last_error text, last_status text);
      create table tax_documents (id bigserial, ref_no text, title text, fetched_at timestamptz, attempts integer default 0, status text, created_at timestamptz default now());
      create table tally_post_jobs (id uuid primary key, firm_id uuid, client_id text, status text, attempts integer default 0, message text, dismissed_at timestamptz,
        created_at timestamptz default now(), updated_at timestamptz default now());
      insert into ml_runs (status) values ('ok');
    """)
    db.sql("insert into clients values ('c1', '%s', 'Demo Traders'), ('c2', '%s', 'Demo Exports')" % (FA, FA))
    try: db.sql(open(M).read()); ok(False, "296 refused before 295")
    except RuntimeError as e: ok("migration 295 is not there" in str(e), "296 refused before 295")
    db.sql(open(M295).read()); db.sql(open(M).read()); db.sql(open(M).read())
    ok(db.one("select schedule || ' | ' || command from cron.job where jobname = 'job-alerts-scan'") == "7-59/15 * * * * | set statement_timeout = '60s'; select public.job_alerts_scan()",
       "295 then 296 twice; the job at 7-59/15 with a 60 s cap")
    scan = lambda: db.one("select public.job_alerts_scan()")
    A = lambda: {(r["source"], r["key"]): r for r in db.rows("select * from job_alerts where status <> 'resolved'")}
    ok(scan() == "0" and A() == {}, "nothing failing: no alert")
    # cron: a job with no name; a daily job failing 3 days running; the secrets in their errors
    db.sql("insert into cron.job (jobname, schedule, command) values (null, '* * * * *', 'select 1'), ('demo-daily', '0 3 * * *', 'select 2'), ('demo-keys', '* * * * *', 'select 3')")
    secret = ('ERROR: {"apikey":"sb_secret_AAAA1111","x":1} x-cron-key: kkk222 gst_cron_key=ggg333 Authorization: Basic dXNlcjpwYXNz '
              'postgresql://user:pw444@db.example.co:5432/postgres bare sb_secret_BBBB5555 and sk-ant-CCCC6666 tail')
    def runs(where, sts, step, msg="ERROR: made-up"):
        for i, st in enumerate(sts):
            db.sql("insert into cron.job_run_details (jobid, status, return_message, start_time) select jobid, '%s', $m$%s$m$, now() - %d * interval '%s' from cron.job where %s"
                   % (st, msg, len(sts) - i, step, where))
    runs("jobname is null", ["failed"] * 3, "1 minute"); runs("jobname = 'demo-daily'", ["failed"] * 3, "1 day"); runs("jobname = 'demo-keys'", ["failed"] * 3, "1 minute", secret)
    scan(); a = A(); unnamed = "jobid " + db.one("select jobid from cron.job where jobname is null")
    ok(("cron", unnamed) in a and ("job_alerts_scan", "cron") not in a, "a job with no name: alerted as '%s', the scan not stopped" % unnamed)
    ok(("cron", "demo-daily") in a and a[("cron", "demo-daily")]["tries"] == "3", "a daily job's 3 failures over 3 days count (not a 3-day window)")
    e = a[("cron", "demo-keys")]["last_error"]
    ok(not any(x in e for x in ["AAAA1111", "kkk222", "ggg333", "dXNlcjpwYXNz", "pw444", "BBBB5555", "CCCC6666"]) and e.count("[hidden]") >= 7 and "tail" in e,
       "secrets hidden: JSON apikey, x-cron-key, *_key=, Basic, user:pw@ URL, bare sb_secret_ and sk-ant- (%s)" % e)
    # fn_http_errors: 3 in 24 h, none in the last 2 h: no alert; one more now: alert
    db.sql("insert into fn_http_errors select g, now() - interval '5 hours' - g * interval '1 minute', 'gst-run', 'share_parity bk1', 546, 'WORKER_LIMIT' from generate_series(1, 3) g")
    scan(); ok(("fn_http_errors", "gst-run share_parity bk1") not in A(), "fn_http_errors: an old burst (none in the last 2 h) no alert")
    db.sql("insert into fn_http_errors values (9, now() - interval '10 minutes', 'gst-run', 'share_parity bk1', 546, 'WORKER_LIMIT')")
    scan(); ok(("fn_http_errors", "gst-run share_parity bk1") in A(), "fn_http_errors: and one in the last 2 h: alert")
    # ml_client: 3 rollbacks no; rolled back, failed, failed yes
    db.sql("insert into ml_runs (status) values ('ok'), ('ok'), ('ok');"
           "insert into ml_client_metrics (run_id, firm_id, client_id, status) select r, '%s', 'c1', 'rolled_back' from generate_series(2, 4) r;"
           "insert into ml_client_metrics (run_id, firm_id, client_id, status) select r, '%s', 'c2', case r when 2 then 'rolled_back' else 'failed' end from generate_series(2, 4) r" % (FA, FA))
    scan(); a = A()
    ok(("ml_client", FA + "/c1") not in a and ("ml_client", FA + "/c2") in a, "ml_client: rollbacks alone no alert; with a failed night alert")
    # tally_post_jobs
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, status, attempts, dismissed_at, updated_at) values"
           " ('aaaaaaaa-0000-4000-8000-000000000001','%s','c1','failed',3,null,now()-interval '10 days'),"
           " ('aaaaaaaa-0000-4000-8000-000000000002','%s','c1','failed',3,now(),now()),"
           " ('aaaaaaaa-0000-4000-8000-000000000003','%s','c1','taken',3,null,now()-interval '30 minutes'),"
           " ('aaaaaaaa-0000-4000-8000-000000000004','%s','c1','running',3,null,now()-interval '3 hours'),"
           " ('aaaaaaaa-0000-4000-8000-000000000005','%s','c1','waiting',4,null,now()-interval '20 days')" % ((FA,) * 5))
    scan(); got = {k for s, k in A() if s == "tally_post_jobs"}
    ok(got == {"aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000004"},
       "tally_post_jobs: failed 10 days ago and stuck running 3 h in; dismissed, taken 30 min, older than 14 days out (%s)" % sorted(got))
    # reopen: a handled_at in the future does not reopen; 25 h ago does
    i = a[("ml_client", FA + "/c2")]["id"]
    db.sql("update job_alerts set status = 'handled', handled_at = now() + interval '2 days' where id = %s" % i); scan()
    ok(A()[("ml_client", FA + "/c2")]["status"] == "handled", "handled_at in the future: stays handled")
    db.sql("update job_alerts set handled_at = now() - interval '25 hours' where id = %s" % i); scan()
    ok(A()[("ml_client", FA + "/c2")]["status"] == "open", "handled 25 h ago, still failing: open again")
    # grants unchanged
    ok(db.one("select has_function_privilege('anon', 'public.job_alerts_scan()', 'execute')::text || has_function_privilege('service_role', 'public.job_alerts_scan()', 'execute')::text"
              " || has_function_privilege('service_role', 'public.job_alerts_open()', 'execute')::text") == "falsefalsetrue", "grants: the scan for nobody but its owner; open alerts for service_role")
    ok(db.one("select proconfig::text from pg_proc where proname = 'job_alerts_scan'") == '{"search_path=public, pg_temp"}', "the scan's search_path public, pg_temp")
    # guards: another job command, another scan
    db.sql("update cron.job set command = 'select 42' where jobname = 'job-alerts-scan'")
    try: db.sql(open(M).read()); ok(False, "a changed job stops 296")
    except RuntimeError as e: ok("job job-alerts-scan" in str(e) and db.one("select command from cron.job where jobname = 'job-alerts-scan'") == "select 42", "a changed job stops 296, nothing changed")
    db.sql("update cron.job set command = 'select public.job_alerts_scan()' where jobname = 'job-alerts-scan';"
           "create or replace function public.job_alerts_scan() returns integer language sql security definer set search_path = public, pg_temp as $$ select 7 $$")
    try: db.sql(open(M).read()); ok(False, "a changed scan stops 296")
    except RuntimeError as e: ok("not 295's or 296's" in str(e) and scan() == "7", "a changed scan stops 296, nothing changed")
finally:
    db.stop()
print("FAILED: %d" % len(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
