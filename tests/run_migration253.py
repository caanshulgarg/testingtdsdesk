"""python3 run_migration253.py - migration 253 (next-bill-learn): a read bill's fields as labelled examples (task
'bill_field') on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). Before it, 246 skips them; 253
twice (idempotent); then they are kept, the bank's still are, and the nightly training rows' bank part is unchanged; 246's
function of another text stops 253 with nothing changed. Made-up firm, client and bills."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M246 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-246-ml-examples.sql")
M253 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-253-ml-bill-fields.sql")
F, U = "11111111-1111-1111-1111-111111111111", "33333333-3333-3333-3333-333333333333"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
def bill(field, eid): return {"eid": eid, "client_id": "c1", "task": "bill_field", "item_ref": "e1:" + field, "event": "correct", "label": "FT-7781", "suggested": "FT-778I",
                              "suggested_by": "bill", "features": {"field": field, "gstin": "07AAZFZ9876Q1Z9", "key": "zz fern", "how": "Claude (text only)"}}
BANK = {"eid": "k1", "client_id": "c1", "task": "bank_ledger", "item_ref": "fp1", "event": "confirm", "label": "Office Rent", "features": {"narr": "DEMO"}}
db = pg_stand.start(int(os.environ.get("PG253_PORT") or 55753))
add = lambda rows: int(db.one("select ml_examples_add('%s'::jsonb)" % json.dumps(rows).replace("'", "''"), U))
try:
    db.sql("""insert into firms values ('%s', 'Demo'); create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      insert into clients values ('c1', '%s', '{}', false); insert into members values ('%s', '%s', 'Staff', 'staff', true);""" % (F, F, U, F))
    db.sql(open(M246).read())
    ok(db.one("select md5(prosrc) from pg_proc where proname = 'ml_examples_add'") == "466c13a75e66566ad871ac3fbe8f9e27", "246's ml_examples_add has the source 253 expects")
    ok(add([bill("invoice_no", "b1")]) == 0, "before 253: a bill field is skipped")
    db.sql(open(M253).read()); db.sql(open(M253).read())
    ok(True, "253 twice (idempotent)")
    ok(add([bill("invoice_no", "b2"), bill("invoice_date", "b3"), BANK]) == 3, "after: bill fields kept, and the bank's example still")
    ok(db.one("select count(*) from ml_examples where task = 'bill_field'") == "2" and db.one("select count(*) from ml_examples where task = 'nope'") == "0", "   two bill_field rows")
    ok(add([dict(BANK, eid="k2", task="nope")]) == 0, "an unknown task is still skipped")
    try: db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event) values ('%s', 'c1', 'nope', 'x', 'confirm')" % F); ok(False, "the check refuses an unknown task")
    except RuntimeError: ok(True, "the table's check refuses an unknown task")
    ok(db.one("select count(*) from ml_training_rows where task = 'bank_ledger'") == "1", "the training rows' bank part: the one bank example")
    ok(db.one("select prosecdef from pg_proc where proname = 'ml_examples_add'") == "t" and "search_path=public, pg_temp" in db.one("select array_to_string(proconfig, ',') from pg_proc where proname = 'ml_examples_add'"), "SECURITY DEFINER, search_path public, pg_temp")
    ok(db.one("select has_function_privilege('anon', 'ml_examples_add(jsonb)', 'execute')") == "f" and db.one("select has_function_privilege('authenticated', 'ml_examples_add(jsonb)', 'execute')") == "t", "grants: authenticated only")
    db.sql("create or replace function public.ml_examples_add(p_rows jsonb) returns integer language sql as $$ select 0 $$; comment on function public.ml_examples_add(jsonb) is 'someone else'")
    try: db.sql(open(M253).read()); ok(False, "another ml_examples_add stops 253")
    except RuntimeError as e: ok("migration 253" in str(e) and "Nothing was changed" in str(e), "another ml_examples_add stops 253, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
