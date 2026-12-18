"""python3 tests/run_post_sub_sql.py - migration-240 on a throwaway PostgreSQL (pg_stand): tally_post_register.sub_code is
set by the trigger on insert and when the words or the state change, for every reason the register held on staging
(made-up names), the same code as server/_shared/postreasons.js gives (node, run here); applied twice (idempotent); the
rows in Tally carry none. Nothing of a real database is touched. PG_PORT (55471)."""
import os, sys, json, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
# the corpus of tests/run_post_reasons.mjs (every reason the register held, and the rest of the table), each as a register
# row: in Tally (no code), no words (no_answer), and the words with their state
WORDS = json.loads(subprocess.check_output(["node", "-e", "const t = require('fs').readFileSync(process.argv[1], 'utf8'); const a = t.slice(t.indexOf('const LIVE = ['), t.indexOf('];', t.indexOf('const LIVE = [')) + 1); console.log(JSON.stringify(eval(a.replace('const LIVE = ', '(') + ')').map(([w, c, m, s]) => [s || 'needs_review', w])))", os.path.join(HERE, "run_post_reasons.mjs")]))
WORDS += [("queued", None), ("needs_review", "   "), ("in_tally", "Posted")]
js = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
  "import {postSub} from '%s'; const w = JSON.parse(process.argv[1]); console.log(JSON.stringify(w.map(([s, t]) => s === 'in_tally' ? null : postSub({tally_words: t, state: s}))));" % os.path.join(HERE, "..", "server", "_shared", "postreasons.js"), json.dumps(WORDS)]))
db = pg_stand.start(int(os.environ.get("PG_PORT") or 55471))
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      create table if not exists tally_post_register (id bigserial primary key, firm_id uuid, fincom_id text, kind text, state text not null, tally_words text, job_id uuid);""")
    for s, t in WORDS: db.sql("insert into tally_post_register (kind, state, tally_words) values ('bank', %s, %s)" % ("'" + s + "'", "null" if t is None else "'" + t.replace("'", "''") + "'"))
    mig = open(os.path.join(HERE, "..", "server", "tally-cloud", "migration-240-post-sub-code.sql")).read()
    db.sql(mig); db.sql(mig)
    ok(True, "applied twice")
    got = [None if r["c"] == "-" else r["c"] for r in db.rows("select coalesce(sub_code, '-') c from tally_post_register order by id")]
    ok(got == js, "the same %d register rows through the SQL and the JS give the same codes%s" % (len(js), "" if got == js else ": " + str([(w, g, j) for (w, g, j) in zip(WORDS, got, js) if g != j][:5])))
    db.sql("insert into tally_post_register (kind, state, tally_words) values ('sales', 'needs_review', 'Voucher No. is missing')")
    ok(db.rows("select sub_code from tally_post_register order by id desc limit 1")[0]["sub_code"] == "voucher_no_missing", "a new row: set on insert")
    db.sql("update tally_post_register set state = 'in_tally' where tally_words = 'Voucher No. is missing'")
    ok(db.rows("select coalesce(sub_code, '-') c from tally_post_register order by id desc limit 1")[0]["c"] == "-", "in Tally now: no code")
    ok(db.rows("select has_function_privilege('authenticated', 'public.fc_post_sub(text,text)', 'execute') a, has_function_privilege('anon', 'public.fc_post_sub(text,text)', 'execute') b")[0] in ({"a": True, "b": False}, {"a": "t", "b": "f"}), "fc_post_sub: authenticated yes, anon no")
finally:
    db.stop()
print("\n%d failed" % len(fails)); sys.exit(1 if fails else 0)
