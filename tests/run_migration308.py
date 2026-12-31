"""python3 run_migration308.py - migration 308: the gst-share-engine job calls gst-run through gst_run_post (logged in
net_call_log, 120 s timeout) and runs off :00/:30 (staging's job alert 76, 30/31-Dec-2026: its own net.http_post timed out
at pg_net's default 5000 ms, unlogged), on a throwaway PostgreSQL (pg_stand). pg_cron, net, net_call_log and gst_run_post
are stand-ins; the job's command is 170's own text (md5 checked by 308's guard, = staging's). Checks: 308 twice
(idempotent); the job runs gst_run_post with {"action":"share_engine"} once, at 8,18,..,58; a changed job, or none, or no
gst_run_post stops 308 with nothing changed; gst_run_post stays postgres-only. Made-up data only."""
import sys, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-308-share-engine-logged.sql")
M170 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-170-gst-share-engine.sql")
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
JOB170 = re.search(r"perform cron\.schedule\('gst-share-engine', '\*/10 \* \* \* \*', \$job\$(.*?)\$job\$\);", open(M170).read(), re.S).group(1)
sql = open(M).read()
ok(not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+or\s+replace)\b", sql, re.I), "308: add-only (no drop, delete, table or function change)")
db = pg_stand.start(int(os.environ.get("PG308_PORT") or 55808))
try:
    db.sql("""create schema cron;
      create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
      create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
        insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      create table public.net_call_log (id bigserial primary key, fn text, what text);
      create function public.gst_run_post(p_bodies jsonb[]) returns integer language sql security definer set search_path = public, pg_temp as $$
        insert into public.net_call_log (fn, what) select 'gst-run', b->>'action' from unnest(p_bodies) b; select coalesce(array_length(p_bodies, 1), 0) $$;
      revoke all on function public.gst_run_post(jsonb[]) from public;""")
    db.sql("select cron.schedule('gst-share-engine', '*/10 * * * *', $j$%s$j$)" % JOB170)
    ok(db.one("select md5(command) from cron.job where jobname = 'gst-share-engine'") == "7eac68972296a2df3defc55767b584a1", "the stand's job is staging's (170's) command")
    db.sql(sql); db.sql(sql)
    j = db.rows("select schedule, command from cron.job where jobname = 'gst-share-engine'")[0]
    ok(j["schedule"] == "8-59/10 * * * *" and "net.http_post" not in j["command"] and "gst_run_post" in j["command"], "308 twice: gst_run_post, at 8,18,..,58 (%s)" % j)
    ok(db.one("select md5(command) from cron.job where jobname = 'gst-share-engine'") == "09c923d3eaba6cea40dbe28c7343bdad", "   the new command is the md5 308's guard takes as its own")
    ok(db.one("select count(*) from cron.job") == "1", "   no other job made")
    db.sql(j["command"])
    ok(db.rows("select fn, what from public.net_call_log") == [{"fn": "gst-run", "what": "share_engine"}], "the job's run is one logged gst-run call, share_engine (fn_http_errors can name it)")
    ok(all(db.one("select has_function_privilege('%s', 'public.gst_run_post(jsonb[])', 'execute')" % r) == "f" for r in ("anon", "authenticated")), "gst_run_post: not callable by anon or authenticated")
    db.sql("update cron.job set command = 'select 1' where jobname = 'gst-share-engine'")
    try: db.sql(sql); ok(False, "a changed job stops 308")
    except RuntimeError as e: ok("not the command 170 made" in str(e) and db.one("select command from cron.job") == "select 1", "a changed job stops 308, nothing changed")
    db.sql("delete from cron.job")
    try: db.sql(sql); ok(False, "no job stops 308")
    except RuntimeError as e: ok("is missing" in str(e) and db.one("select count(*) from cron.job") == "0", "no job: 308 stops, makes none")
    db.sql("select cron.schedule('gst-share-engine', '*/10 * * * *', $j$%s$j$); drop function public.gst_run_post(jsonb[])" % JOB170)
    try: db.sql(sql); ok(False, "no gst_run_post stops 308")
    except RuntimeError as e: ok("gst_run_post(jsonb[]) is missing" in str(e) and db.one("select md5(command) from cron.job") == "7eac68972296a2df3defc55767b584a1", "no gst_run_post: 308 stops, the job as 170 left it")
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
