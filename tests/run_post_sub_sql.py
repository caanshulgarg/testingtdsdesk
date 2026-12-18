"""python3 tests/run_post_sub_sql.py - migration-238 on a throwaway PostgreSQL (pg_stand): tally_post_register.sub_code is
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
WORDS = [
  ("needs_review", "Tally's reply: created 0 of 1, exceptions 1"), ("refused", "Tally's reply: created 0 of 10, exceptions 10"), ("needs_review", "Tally's reply: created 1 of 2, exceptions 1"),
  ("needs_review", "Tally's reply: created 44 of 50, exceptions 6: Ledger 'ALPHA SAMPLE SERVICES PRIVATE LIMITED' does not exist!"), ("needs_review", "Tally's reply: created 0 of 2, exceptions 2: Ledger 'SUSPENS' does not exist!"),
  ("needs_review", "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Demo Person' does not exist!"), ("refused", "Tally's reply: created 0 of 39: Could not set 'SVCurrentCompany' to 'SAMPLE GAMES PRIVATE LIMITED'"),
  ("refused", "Tally could not be reached for over 6 hours (FinCom Bridge off, or the company not open in Tally), so this was not posted. Send it again once both are on."),
  ("needs_review", "already sent from this computer on 11-12-2026 (Tally id 32352), job 00000000-0000-0000-0000-000000000000"),
  ("needs_review", "The Tally computer did not finish this posting after 5 tries. Check Tally on that computer, then post again."),
  ("refused", "Not sent: Tally already has Sales UP no. INV/2026-27/0439 for Sample Directorate dated 01-11-2026, a different entry. Give this invoice its own number (Tally refuses a second voucher with the same number), or mark it In Tally if it is that entry."),
  ("refused", "Not sent: Tally has more than one ledger matching “KAPPA PVT LTD” (Kappa Pvt Ltd, K.A.P.P.A. Private Limited). Choose the right one in FinCom, then send again."),
  ("queued", None), ("in_tally", "Posted")]
js = json.loads(subprocess.check_output(["node", "--input-type=module", "-e",
  "import {postSub} from '%s'; const w = JSON.parse(process.argv[1]); console.log(JSON.stringify(w.map(([s, t]) => s === 'in_tally' ? null : t == null ? 'waiting_computer' : postSub({tally_words: t, state: s}))));" % os.path.join(HERE, "..", "server", "_shared", "postreasons.js"), json.dumps(WORDS)]))
db = pg_stand.start(int(os.environ.get("PG_PORT") or 55471))
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      create table if not exists tally_post_register (id bigserial primary key, firm_id uuid, fincom_id text, kind text, state text not null, tally_words text, job_id uuid);""")
    for s, t in WORDS: db.sql("insert into tally_post_register (kind, state, tally_words) values ('bank', %s, %s)" % ("'" + s + "'", "null" if t is None else "'" + t.replace("'", "''") + "'"))
    mig = open(os.path.join(HERE, "..", "server", "tally-cloud", "migration-238-post-sub-code.sql")).read()
    db.sql(mig); db.sql(mig)
    ok(True, "applied twice")
    got = [None if r["c"] == "-" else r["c"] for r in db.rows("select coalesce(sub_code, '-') c from tally_post_register order by id")]
    ok(got == js, "the backfill gives the JS codes: %s" % got)
    db.sql("insert into tally_post_register (kind, state, tally_words) values ('sales', 'needs_review', 'Voucher No. is missing')")
    ok(db.rows("select sub_code from tally_post_register order by id desc limit 1")[0]["sub_code"] == "voucher_no_missing", "a new row: set on insert")
    db.sql("update tally_post_register set state = 'in_tally' where tally_words = 'Voucher No. is missing'")
    ok(db.rows("select coalesce(sub_code, '-') c from tally_post_register order by id desc limit 1")[0]["c"] == "-", "in Tally now: no code")
    ok(db.rows("select has_function_privilege('authenticated', 'public.fc_post_sub(text,text)', 'execute') a, has_function_privilege('anon', 'public.fc_post_sub(text,text)', 'execute') b")[0] in ({"a": True, "b": False}, {"a": "t", "b": "f"}), "fc_post_sub: authenticated yes, anon no")
finally:
    db.stop()
print("\n%d failed" % len(fails)); sys.exit(1 if fails else 0)
