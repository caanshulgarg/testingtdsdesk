"""python3 run_migration294.py - migration 294 (next-gst-warm-1229): the GST 3B queue's timer (job gst-run-warm), on a
throwaway PostgreSQL (pg_stand; nothing of a real database is touched). pg_cron, pg_net and Vault are stand-ins (tables and
a cron.schedule / net.http_post that only record); gst_run_post and net_call_log are 292's own text (read from its file,
md5 checked against staging's), gst_calc_held 153's. Made-up firms and clients only. Checks: 294 twice (idempotent); the
job every minute 00:00-19:59 UTC only (never beside the night's parity runs, 20-23 UTC), through gst_run_post (each call
logged as 'warm'), 20 s into the minute; at most 2 calls a minute, never past 3 gst-run calls in flight of any action, never more than clients waiting, none while 3 runs are going, none for a
client too big, taken in the last 2 minutes, run in the last 20 seconds, out of attempts or not yet due; grants; a
gst-run-warm job of another command or another function of its name stops 294 with nothing changed; 153's own job is
replaced."""
import sys, os, re, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "gst-run", "migration-294-gst-warm-job.sql")
S292 = open(os.path.join(HERE, "..", "server", "tally-cloud", "migration-292-night-batches.sql")).read()
S153 = open(os.path.join(HERE, "..", "server", "gst-run", "migration-153-gst-cloud.sql")).read()
FA = "11111111-1111-1111-1111-111111111111"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
POST = re.search(r"create or replace function public\.gst_run_post\(p_bodies jsonb\[\]\).*?\$function\$;", S292, re.S).group(0)
HELD = re.search(r"create or replace function public\.gst_calc_held\(p_msg bigint\).*?\$function\$;", S153, re.S).group(0)
JOB153 = re.search(r"\$job\$(.*?)\$job\$", S153, re.S).group(1)
ok(hashlib.md5(re.search(r"as \$function\$(.*?)\$function\$", POST, re.S).group(1).encode()).hexdigest() == "f8a97c5f49cb9f67dd51cdc3ed920c9e",
   "the fixture gst_run_post is staging's text (292's, md5 as live on 29-Dec-2026)")
db = pg_stand.start(int(os.environ.get("PG294_PORT") or 55794))
try:
    db.sql("""
      do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      create schema cron; create schema net; create schema vault;
      create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
      create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
        insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      create table net.http_request_queue (id bigserial primary key, url text, body jsonb, timeout_ms integer);
      create table net._http_response (id bigint);
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint
        language sql as $$ insert into net.http_request_queue (url, body, timeout_ms) values (url, body, timeout_milliseconds) returning id $$;
      create table vault.decrypted_secrets (name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('fincom_project_url', 'https://made-up.local'), ('gst_cron_key', 'made-up-key');
      create table public.net_call_log (id bigint primary key, fn text not null, what text, at timestamptz not null default now());
      create table public.gst_calc_queue (firm_id uuid not null, client_id text not null, why text not null default 'asked', wanted_at timestamptz not null default now(),
        taken_at timestamptz, ran_at timestamptz, attempts integer not null default 0, too_big boolean not null default false, big_n integer not null default 0, rev text,
        first_wanted timestamptz not null default now(), asked_at timestamptz not null default now(), after_msg bigint, primary key (firm_id, client_id));
    """)
    db.sql(POST + "\ncomment on function public.gst_run_post(jsonb[]) is 'night batches (migration 292)';"); db.sql(HELD)
    # 153's own job, as it would be where 153 found the Vault secrets (staging never had it)
    db.sql("select cron.schedule('gst-run-warm', '* * * * *', %s)" % ("'" + JOB153.replace("'", "''") + "'"))
    db.sql(open(M).read()); db.sql(open(M).read())
    job = db.rows("select schedule, command from cron.job where jobname = 'gst-run-warm'")
    ok(len(job) == 1 and job[0]["schedule"] == "* 0-19 * * *", "294 runs twice; one job, every minute 00:00-19:59 UTC (never beside the night's parity runs) (%s)" % job)
    ok("gst_run_post(" in job[0]["command"] and "gst_calc_warm_n(2)" in job[0]["command"] and job[0]["command"].index("pg_sleep(20)") < job[0]["command"].index("gst_run_post(") and "net.http_post" not in job[0]["command"], "the job goes through gst_run_post, at most 2 calls a minute (153's own job replaced)")
    N = lambda: int(db.one("select public.gst_calc_warm_n(2)"))
    RUN = lambda: db.one("select public.gst_run_post(array(select '{\"action\":\"warm\"}'::jsonb from generate_series(1, public.gst_calc_warm_n(2))))")
    ok(N() == 0 and RUN() == "0", "nobody waiting: no call")
    db.sql("insert into gst_calc_queue (firm_id, client_id, first_wanted) values ('%s', 'c1', now() - interval '40 days')" % FA)
    ok(N() == 1, "one client waiting: one call")
    for i in range(2, 7): db.sql("insert into gst_calc_queue (firm_id, client_id) values ('%s', 'c%d')" % (FA, i))
    ok(N() == 2, "six waiting: 2 calls (the cap)")
    ok(int(db.one("select public.gst_calc_warm_n(9)")) == 3 and int(db.one("select public.gst_calc_warm_n(null)")) == 1 and int(db.one("select public.gst_calc_warm_n(-4)")) == 0,
       "never more than 3 at once (153's own cap); null asks one; a negative asks none")
    n = RUN()
    calls = db.rows("select q.body::text b, q.timeout_ms t, l.fn, l.what from net.http_request_queue q join net_call_log l on l.id = q.id")
    ok(n == "2" and len(calls) == 2 and all(c["fn"] == "gst-run" and c["what"] == "warm" and c["t"] == "120000" and '"warm"' in c["b"] for c in calls),
       "each call to gst-run logged in net_call_log as 'warm', waited for up to 120 s (%s)" % calls)
    ok(N() == 2, "2 warm calls in flight not yet taken: not counted twice (counted once taken)")
    db.sql("insert into net_call_log (id, fn, what) values (-1, 'gst-run', 'share_sweep b1'), (-2, 'gst-run', 'share_parity b2'), (-3, 'other-fn', 'x')")
    ok(N() == 1, "a share_sweep and a share_parity call in flight: one call (3 at most; warm's own logged calls and another function's not counted)")
    db.sql("update gst_calc_queue set taken_at = now() - interval '30 seconds' where client_id = 'c6'")
    ok(N() == 0, "and one 3B run going (a member's miss): no call (added, not the larger of the two)")
    db.sql("update gst_calc_queue set taken_at = null where client_id = 'c6'")
    db.sql("insert into net._http_response (id) select id from net_call_log where fn = 'gst-run'; insert into net_call_log (id, fn, what, at) values (-4, 'gst-run', 'share_sweep b3', now() - interval '5 minutes')")
    ok(N() == 2, "their answers in (or a call 5 minutes old with none: lost): 2 calls again")
    db.sql("update gst_calc_queue set taken_at = now() - interval '30 seconds' where client_id in ('c1', 'c2')")
    ok(N() == 1, "2 runs going: one more call (3 at most)")
    db.sql("update gst_calc_queue set taken_at = now() - interval '30 seconds' where client_id = 'c3'")
    ok(N() == 0, "3 runs going: no call")
    db.sql("update gst_calc_queue set taken_at = now() - interval '3 minutes' where client_id in ('c1', 'c2', 'c3')")
    ok(N() == 2, "runs taken 3 minutes ago (dead, cut off): not counted, their clients wait again")
    db.sql("update gst_calc_queue set taken_at = null; update gst_calc_queue set too_big = true where client_id in ('c1', 'c2');"
           "update gst_calc_queue set attempts = 3 where client_id = 'c3'; update gst_calc_queue set ran_at = now() - interval '5 seconds' where client_id = 'c4';"
           "update gst_calc_queue set wanted_at = now() + interval '1 hour' where client_id = 'c5'")
    ok(N() == 1, "too big, out of attempts (3), run 5 seconds ago, not yet due: not counted (only c6)")
    db.sql("update gst_calc_queue set taken_at = now() where client_id = 'c6'")
    ok(N() == 0, "the only one left taken just now: no call")
    # grants
    pv = {r: db.one("select has_function_privilege('%s', 'public.gst_calc_warm_n(integer)', 'execute')" % r) for r in ("anon", "authenticated", "service_role")}
    ok(set(pv.values()) == {"f"}, "gst_calc_warm_n: no API role runs it, only the job's owner (%s)" % pv)
    sd = db.rows("select prosecdef, proconfig::text c from pg_proc where proname = 'gst_calc_warm_n'")[0]
    ok(sd["prosecdef"] == "t" and "search_path=public, pg_temp" in sd["c"], "SECURITY DEFINER with search_path public, pg_temp (%s)" % sd)
    # guards
    db.sql("update cron.job set command = 'select 1' where jobname = 'gst-run-warm'")
    try: db.sql(open(M).read()); ok(False, "a changed job stops 294")
    except RuntimeError as x: ok("migration 294" in str(x) and "Nothing was changed" in str(x) and db.one("select command from cron.job where jobname = 'gst-run-warm'") == "select 1",
                                 "a gst-run-warm job of another command stops 294, the job as it was")
    db.sql("delete from cron.job where jobname = 'gst-run-warm'; comment on function public.gst_calc_warm_n(integer) is 'someone else'")
    try: db.sql(open(M).read()); ok(False, "another function stops 294")
    except RuntimeError as x: ok("gst_calc_warm_n" in str(x) and db.one("select count(*) from cron.job where jobname = 'gst-run-warm'") == "0", "another function named gst_calc_warm_n stops 294, no job made")
    db.sql("comment on function public.gst_calc_warm_n(integer) is 'gst warm job (migration 294)'; comment on function public.gst_run_post(jsonb[]) is 'gst share sweep (migration 209)'")
    try: db.sql(open(M).read()); ok(False, "209's gst_run_post stops 294")
    except RuntimeError as x: ok("292" in str(x) and db.one("select count(*) from cron.job where jobname = 'gst-run-warm'") == "0", "gst_run_post without 292 (no call log) stops 294, no job made")
finally:
    db.stop()
print("\n" + ("FAIL: %d failed" % len(fails) if fails else "PASS: 0 failed"))
sys.exit(1 if fails else 0)
