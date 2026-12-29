"""python3 run_migration295.py - migration 295 (next-job-alerts-1229): job alerts, on a throwaway PostgreSQL (pg_stand;
nothing of a real database is touched). pg_cron is a stand-in (cron.job, cron.job_run_details, a cron.schedule that only
records). Made-up clients and runs only. Checks: 295 twice (safe twice); each source raises an alert at 3 failures in a
row and not at 2 or after a success; one live alert per source and key, kept (tries updated) on the next scan; resolved
when healthy; handled kept, reopened after 24 h still failing; a source the scan cannot read raises its own alert and
keeps that source's alerts; secrets hidden in the error; grants; the job; another job of its name stops 295."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-295-job-alerts.sql")
FA = "11111111-1111-1111-1111-111111111111"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG295_PORT") or 55795))
try:
    db.sql("""
      do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      create schema cron;
      create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
      create table cron.job_run_details (runid bigserial primary key, jobid bigint, status text, return_message text, start_time timestamptz, end_time timestamptz);
      create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
        insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      create table clients (id text, firm_id uuid, name text);
      create table night_runs (id bigserial, firm_id uuid, client_id text, night date, status text, tries integer default 1, why text, started_at timestamptz default now(), finished_at timestamptz,
        unique (firm_id, client_id, night));
      create table gst_calc_queue (firm_id uuid, client_id text, wanted_at timestamptz default now(), taken_at timestamptz, attempts integer default 0, too_big boolean default false, first_wanted timestamptz default now());
      create table fn_http_errors (id bigint primary key, at timestamptz, fn text, what text, status integer, code text, timed_out boolean default false);
      create table ml_runs (id bigserial primary key, started_at timestamptz default now(), finished_at timestamptz, status text, error text);
      create table ml_client_metrics (run_id bigint, firm_id uuid, client_id text, status text, error text, created_at timestamptz default now());
      create table tax_sources (id bigserial, name text, active boolean, last_checked_at timestamptz, last_ok_at timestamptz, last_error text, last_status text);
      create table tax_documents (id bigserial, ref_no text, title text, fetched_at timestamptz, attempts integer default 0, status text, created_at timestamptz default now());
      create table tally_post_jobs (id uuid primary key, firm_id uuid, client_id text, status text, attempts integer default 0, message text, created_at timestamptz default now(), updated_at timestamptz default now());
    """)
    db.sql("insert into clients values ('c1', '%s', 'Demo Traders'), ('c2', '%s', 'Demo Exports')" % (FA, FA))
    db.sql(open(M).read()); db.sql(open(M).read())
    ok(db.one("select count(*) from cron.job where jobname = 'job-alerts-scan' and schedule = '*/15 * * * *' and command = 'select public.job_alerts_scan()'") == "1", "295 runs twice; the scan every 15 minutes")
    scan = lambda: db.one("select public.job_alerts_scan()")
    A = lambda: {(r["source"], r["key"]): r for r in db.rows("select * from job_alerts where status <> 'resolved'")}
    ok(scan() == "0" and A() == {}, "nothing failing: no alert")
    # cron: 2 fails no, 3 fails yes; a success after 3 fails clears it
    db.sql("insert into cron.job (jobname, schedule, command) values ('demo-a', '* * * * *', 'select 1'), ('demo-b', '* * * * *', 'select 2'), ('demo-off', '* * * * *', 'select 3')")
    db.sql("update cron.job set active = false where jobname = 'demo-off'")
    def runs(job, sts):
        for i, st in enumerate(sts):
            db.sql("insert into cron.job_run_details (jobid, status, return_message, start_time) select jobid, '%s', '%s', now() - interval '%d minutes' from cron.job where jobname = '%s'"
                   % (st, "ERROR: made-up failure token=abc123secret" if st == "failed" else "1 row", 60 - i, job))
    runs("demo-a", ["succeeded", "failed", "failed", "failed"]); runs("demo-b", ["failed", "failed", "failed", "succeeded", "failed", "failed"]); runs("demo-off", ["failed"] * 4)
    # night_runs: c1 failed after 3 tries (latest night), c2 failed earlier but ok tonight
    db.sql("insert into night_runs (firm_id, client_id, night, status, tries, why) values ('%s','c1',current_date-1,'failed',3,'not reached tonight'),('%s','c1',current_date,'failed',3,'not reached tonight'),"
           "('%s','c2',current_date-1,'failed',3,'x'),('%s','c2',current_date,'ok',1,'')" % ((FA,) * 4))
    db.sql("insert into gst_calc_queue (firm_id, client_id, attempts) values ('%s','c1',3),('%s','c2',2); insert into gst_calc_queue (firm_id, client_id, attempts, too_big) values ('%s','c3',5,true)" % ((FA,) * 3))
    db.sql("insert into fn_http_errors select g, now() - g * interval '1 minute', 'gst-run', 'share_parity bk1', 546, 'WORKER_LIMIT' from generate_series(1, 3) g;"
           "insert into fn_http_errors select 10 + g, now(), 'gst-run', 'warm', 503, '' from generate_series(1, 2) g;"
           "insert into fn_http_errors select 20 + g, now() - interval '2 days', 'x', 'old', 500, '' from generate_series(1, 5) g")
    db.sql("insert into ml_runs (started_at, status, error) values (now()-interval '3 days','ok',null),(now()-interval '2 days','ok',null),(now()-interval '1 day','ok',null),(now()-interval '2 hours','failed','database unreachable since 02:30')")
    db.sql("insert into ml_client_metrics (run_id, firm_id, client_id, status, error) select r, '%s', 'c1', case r when 2 then 'failed' else 'rolled_back' end, 'rolled back (linear model)' from generate_series(2, 4) r;"
           "insert into ml_client_metrics (run_id, firm_id, client_id, status) select r, '%s', 'c2', case r when 3 then 'ok' else 'failed' end from generate_series(2, 4) r" % (FA, FA))
    db.sql("insert into tax_sources (name, active, last_checked_at, last_ok_at, last_status, last_error) values ('Demo src bad', true, now(), now()-interval '5 days', 'no_answer', 'timeout'),"
           "('Demo src ok', true, now(), now(), 'ok', null), ('Demo src off', false, now(), null, 'error', 'x'), ('Demo src new', true, now(), now()-interval '1 day', 'error', 'x')")
    db.sql("insert into tax_documents (ref_no, title, attempts, status) values ('N1/2026', 'Demo notification', 3, 'failed'), ('N2', 'Demo', 2, 'new'), ('N3', 'Demo', 5, 'read')")
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, status, attempts, message) values ('aaaaaaaa-0000-4000-8000-000000000001','%s','c1','failed',3,'Ledger Demo Party narration 12,345'),"
           "('aaaaaaaa-0000-4000-8000-000000000002','%s','c1','done',4,''),('aaaaaaaa-0000-4000-8000-000000000003','%s','c2','waiting',1,'')" % ((FA,) * 3))
    n = scan(); a = A()
    want = {("cron", "demo-a"), ("night_runs", FA + "/c1"), ("gst_calc_queue", FA + "/c1"), ("fn_http_errors", "gst-run share_parity bk1"), ("ml_runs", "nightly"),
            ("ml_client", FA + "/c1"), ("tax_sources", "Demo src bad"), ("tax_documents", "1"), ("tally_post_jobs", "aaaaaaaa-0000-4000-8000-000000000001")}
    ok(set(a) == want and n == str(len(want)), "3 failures in a row raise an alert, each source; 2, a success after, inactive jobs, too_big, old errors, a source down < 3 days do not (%s)" % sorted(set(a) ^ want))
    ok(a[("cron", "demo-a")]["tries"] == "3" and "[hidden]" in a[("cron", "demo-a")]["last_error"] and "abc123secret" not in a[("cron", "demo-a")]["last_error"], "cron: the streak counted, the secret in its error hidden")
    ok("Demo Traders" in a[("night_runs", FA + "/c1")]["last_error"] and a[("night_runs", FA + "/c1")]["tries"] == "3", "night_runs: the client's name and tries")
    ok("narration" not in a[("tally_post_jobs", "aaaaaaaa-0000-4000-8000-000000000001")]["last_error"] and "Ledger" not in a[("tally_post_jobs", "aaaaaaaa-0000-4000-8000-000000000001")]["last_error"],
       "tally_post_jobs: the posting's message (entries, narration) not copied")
    ok(len(db.rows("select * from public.job_alerts_open()")) == len(want), "job_alerts_open: the open alerts")
    # next scan: same rows, tries updated, no duplicates
    runs("demo-a", ["failed"]); id0 = a[("cron", "demo-a")]["id"]; scan(); a2 = A()
    ok(db.one("select count(*) from job_alerts") == str(len(want)) and a2[("cron", "demo-a")]["id"] == id0 and a2[("cron", "demo-a")]["tries"] == "4", "the next scan keeps one alert, tries 4")
    # handled: kept handled; 24 h later still failing: open again
    db.sql("update job_alerts set status = 'handled', handled_at = now(), note = 'on it' where id = %s" % id0); scan()
    ok(A()[("cron", "demo-a")]["status"] == "handled", "handled stays handled while being fixed")
    db.sql("update job_alerts set handled_at = now() - interval '25 hours' where id = %s" % id0); scan()
    ok(A()[("cron", "demo-a")]["status"] == "open" and A()[("cron", "demo-a")]["note"] == "on it", "handled 24 h ago and still failing: open again (note kept)")
    # healthy again: resolved; failing again later: a new alert
    runs("demo-a", ["succeeded"]); db.sql("update night_runs set status = 'ok' where client_id = 'c1' and night = current_date; update tax_documents set status = 'read' where ref_no = 'N1/2026'"); scan()
    r = {(x["source"], x["key"]): x["status"] for x in db.rows("select source, key, status from job_alerts")}
    ok(r[("cron", "demo-a")] == "resolved" and r[("night_runs", FA + "/c1")] == "resolved" and r[("tax_documents", "1")] == "resolved" and r[("ml_runs", "nightly")] == "open", "healthy again: resolved; the rest stay open")
    runs("demo-a", ["failed"] * 3); scan()
    ok(db.one("select count(*) from job_alerts where source = 'cron' and key = 'demo-a'") == "2" and A()[("cron", "demo-a")]["status"] == "open", "failing again later: a new alert (the old one kept, resolved)")
    # a source the scan cannot read: its own alert, that source's alerts kept
    db.sql("alter table tax_sources rename column last_status to last_state"); scan()
    a = A()
    ok(("job_alerts_scan", "tax_sources") in a and "could not read" in a[("job_alerts_scan", "tax_sources")]["last_error"] and ("tax_sources", "Demo src bad") in a and ("ml_runs", "nightly") in a,
       "a source that errors: an alert for the scan, its alerts kept, the others scanned")
    db.sql("alter table tax_sources rename column last_state to last_status"); scan()
    ok(("job_alerts_scan", "tax_sources") not in A(), "readable again: the scan's alert resolved")
    # ml_runs: no night for 30 hours
    db.sql("update ml_runs set status = 'ok', started_at = now() - interval '31 hours' where id = 4"); scan()
    ok("no night started" in A()[("ml_runs", "nightly")]["last_error"], "ml_runs: no night started in 30 hours")
    # grants
    g = db.rows("select has_function_privilege('anon', 'public.job_alerts_open()', 'execute') ao, has_function_privilege('authenticated', 'public.job_alerts_open()', 'execute') uo,"
                " has_function_privilege('service_role', 'public.job_alerts_open()', 'execute') so, has_function_privilege('anon', 'public.job_alerts_scan()', 'execute') asn,"
                " has_function_privilege('service_role', 'public.job_alerts_scan()', 'execute') ssn, has_table_privilege('anon', 'public.job_alerts', 'select') at,"
                " has_table_privilege('authenticated', 'public.job_alerts', 'select') ut, has_table_privilege('service_role', 'public.job_alerts', 'select') st,"
                " has_table_privilege('service_role', 'public.job_alerts', 'delete') sd")[0]
    ok(g == {"ao": "f", "uo": "f", "so": "t", "asn": "f", "ssn": "f", "at": "f", "ut": "f", "st": "t", "sd": "f"}, "grants: open alerts for service_role only; the scan for nobody but its owner; the table not for anon/authenticated (%s)" % g)
    # nothing of the sources changed
    ok(db.one("select count(*) from tally_post_jobs where message like 'Ledger%' and status = 'failed' and attempts = 3") == "1", "the sources are only read")
    # another job of its name stops 295
    db.sql("select cron.schedule('job-alerts-scan', '* * * * *', 'select 42')")
    try: db.sql(open(M).read()); ok(False, "another job named job-alerts-scan stops 295")
    except RuntimeError as e: ok("another job named job-alerts-scan" in str(e) and db.one("select command from cron.job where jobname = 'job-alerts-scan'") == "select 42", "another job named job-alerts-scan stops 295, nothing changed")
finally:
    db.stop()
print("FAILED: %d" % len(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
