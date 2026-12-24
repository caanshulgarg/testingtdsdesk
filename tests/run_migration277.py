"""python3 tests/run_migration277.py - server/gst-run/migration-277-gst-version-filed-keys.sql (next-tax-use2) on pg_stand:
over 159's gst_calc_version it runs twice and counts filed3b and portalFiled; over any other text it stops, nothing changed.
(The functions' bodies are not checked at creation here: the cloud copy's tables are run_migration153.py's.)"""
import os, sys
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
ROOT = os.path.dirname(HERE)
t159 = open(os.path.join(ROOT, "server", "gst-run", "migration-159-gst-posfix.sql")).read()
t277 = open(os.path.join(ROOT, "server", "gst-run", "migration-277-gst-version-filed-keys.sql")).read()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
OFF = "set check_function_bodies = off;\ndo $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;\ncreate table if not exists gst_calc_queue (x int);\n"
db = pg_stand.start(int(os.environ.get("PG277_PORT") or 31877))
try:
    db.sql(OFF + "create or replace function gst_calc_version(p_book uuid, p_client text) returns text language sql as $f$ select 'other' $f$;")
    try: db.sql(OFF + t277); ok(False, "over another text: stops")
    except RuntimeError as e: ok("not the text 159 left" in str(e), "over a text not 159's: stops, nothing changed")
    db.sql(OFF + t159); db.sql(OFF + t277); db.sql(OFF + t277)
    src = db.one("select prosrc from pg_proc where proname = 'gst_calc_version'")
    ok("'filed3b'" in src and "'portalFiled'" in src and "'gstPosFix'" in src, "over 159's: runs twice; filed3b and portalFiled counted, 159's keys kept")
    ok(db.one("select has_function_privilege('authenticated', 'gst_calc_version(uuid, text)', 'execute')") == "f" and db.one("select has_function_privilege('service_role', 'gst_calc_version(uuid, text)', 'execute')") == "t", "the service role only")
finally:
    db.stop()
print("\n" + ("%d FAILED" % len(fails) if fails else "all ok")); sys.exit(1 if fails else 0)
