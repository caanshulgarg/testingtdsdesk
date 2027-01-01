"""python3 run_migration311.py - migration 311 (voice typing: Mumbai first, the console may choose Groq only) on a throwaway
PostgreSQL (pg_stand): ai_features made as migration 121 makes it, with 121's "voice" row. Checks: 311 twice; the row gets
model_settable and the two choices, model left null (the function's own choice: Mumbai first); no other row touched;
anon and authenticated still cannot read the table; without the voice row 311 stops and changes nothing."""
import sys, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
ROOT = os.path.join(HERE, "..")
M121 = open(os.path.join(ROOT, "server", "console", "migration-121-ai-control.sql")).read()
M311 = open(os.path.join(ROOT, "server", "console", "migration-311-voice-mumbai.sql")).read()
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
table = re.search(r"create table if not exists public\.ai_features \(.*?\n\);", M121, re.S).group(0)
voice = re.search(r" \('voice',.*?'fincom-transcribe'\)", M121, re.S).group(0)
call = re.search(r" \('call_captions',.*?'fincom-call, action \"caption\"'\)", M121, re.S).group(0)
cols = re.search(r"insert into public\.ai_features \((.*?)\)\s*values", M121, re.S).group(1)
db = pg_stand.start(int(os.environ.get("PG311_PORT") or 55811))
try:
    db.sql("create role service_role bypassrls; " + table + "\ninsert into public.ai_features (" + cols + ") values" + voice + "," + call + ";"
           " grant select on public.ai_features to anon;")   # a wrong grant, for 311's restatement to take away
    before = db.rows("select * from public.ai_features where code = 'call_captions'")
    for _ in range(2): db.sql(M311)
    v = db.rows("select model_settable, models_allowed, model, model_default, provider, enabled from public.ai_features where code = 'voice'")[0]
    ok(v["model_settable"] == "t" and v["models_allowed"] == "{tinyasr-mumbai,whisper-groq}" and v["model"] == "", "311 twice: voice settable, the two choices, model null (%s)" % v)
    ok("Mumbai" in v["model_default"] and v["provider"] == "groq" and v["enabled"] == "t", "   the words for the screen; provider and the switch as they were")
    ok(db.rows("select * from public.ai_features where code = 'call_captions'") == before, "call captions untouched")
    pv = db.rows("select r, has_table_privilege(r, 'public.ai_features', 'select') x from unnest(array['anon', 'authenticated', 'service_role']) r")
    ok([p["x"] for p in pv] == ["f", "f", "t"], "grants as 121: only service_role (%s)" % pv)
    db.sql("delete from public.ai_features where code = 'voice'")
    try:
        db.sql(M311); ok(False, "without the voice row 311 must stop")
    except Exception as e:
        ok("311: the feature voice is missing" in str(e), "without the voice row: stops, nothing changed")
finally:
    db.stop()
print("migration 311: %s" % ("FAIL (%d)" % len(fails) if fails else "ok"))
raise SystemExit(1 if fails else 0)
