"""python3 run_migration306.py - migration 306: the night's share_parity job takes 1 book a minute instead of 2 (staging,
29-Dec-2026: 5 WORKER_RESOURCE_LIMIT, two of them one minute's pair), on a throwaway PostgreSQL (pg_stand). pg_cron and
gst_share_books_parity are stand-ins; the job's command is 292's own text (md5 checked by 306's guard). Checks: 306 twice
(idempotent); the command asks gst_share_books_parity(1), schedule unchanged; a changed job, or none, stops 306 with
nothing changed. Made-up data only."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-306-parity-one-a-minute.sql")
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
JOB292 = "\n      select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', d.book_id) from public.gst_share_books_parity(2) d));\n    "
db = pg_stand.start(int(os.environ.get("PG306_PORT") or 55806))
try:
    db.sql("""create schema cron;
      create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
      create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
        insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      create function public.gst_share_books_parity(p_n integer default 2) returns table (book_id uuid) language sql as $$ select null::uuid where false $$;""")
    db.sql("select cron.schedule('gst-share-parity', '* 20-23 * * *', $j$%s$j$)" % JOB292)
    ok(db.one("select md5(command) from cron.job where jobname = 'gst-share-parity'") == "e075ce77aec9fd26bde0058dbe5d7a23", "the stand's job is staging's (292's) command")
    db.sql(open(M).read()); db.sql(open(M).read())
    j = db.rows("select schedule, command from cron.job where jobname = 'gst-share-parity'")[0]
    ok("gst_share_books_parity(1)" in j["command"] and "parity(2)" not in j["command"] and j["schedule"] == "* 20-23 * * *",
       "306 twice: 1 book a minute, 20-23 UTC as before (%s)" % j)
    ok(db.one("select count(*) from cron.job") == "1", "   no other job made")
    db.sql("update cron.job set command = 'select 1' where jobname = 'gst-share-parity'")
    try: db.sql(open(M).read()); ok(False, "a changed job stops 306")
    except RuntimeError as e: ok("not the command 292 made" in str(e) and db.one("select command from cron.job") == "select 1", "a changed job stops 306, nothing changed")
    db.sql("delete from cron.job")
    try: db.sql(open(M).read()); ok(False, "no job stops 306")
    except RuntimeError as e: ok("is missing" in str(e) and db.one("select count(*) from cron.job") == "0", "no job: 306 stops, makes none")
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
