"""python3 run_migration294.py - migration 294 (next-bulkfix-1229): the GST bulk fix's labelled examples (task 'gst_fix') on
a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). After 246 and 253: before 294 they are skipped;
294 twice (idempotent); then kept, the bank's and the bills' still are, an undo takes back the one it names; the
function's source as 253 wrote it has the md5 294 checks. With 288's shape (the body renamed ml_examples_add__inner behind
a wrapper): 294 replaces the body, the wrapper stays, the signed-in may not call the body. Another function stops 294 with
nothing changed. Made-up firm, client and entries."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
D = os.path.join(HERE, "..", "server", "tally-cloud")
M246, M253, M294 = [os.path.join(D, f) for f in ("migration-246-ml-examples.sql", "migration-253-ml-bill-fields.sql", "migration-294-ml-gst-fix.sql")]
F, U = "11111111-1111-1111-1111-111111111111", "33333333-3333-3333-3333-333333333333"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
def gst(eid, ev="confirm", label="tax:igst", undoes=None):
    x = {"eid": eid, "client_id": "c1", "task": "gst_fix", "item_ref": "entry:g-1", "event": ev, "label": label, "suggested": "tax:igst", "suggested_by": "rule",
         "features": {"party": "Demo Party", "gstin_state": "09", "own": "07", "tally_pos": "", "charged": "cs", "b2b": True, "amt": 1180}}
    if undoes: x["undoes"] = undoes
    return x
BANK = {"eid": "k1", "client_id": "c1", "task": "bank_ledger", "item_ref": "fp1", "event": "confirm", "label": "Office Rent", "features": {"narr": "DEMO"}}
BILL = {"eid": "b1", "client_id": "c1", "task": "bill_field", "item_ref": "e1:invoice_no", "event": "correct", "label": "FT-1", "features": {"field": "invoice_no"}}
db = pg_stand.start(int(os.environ.get("PG294_PORT") or 55794))
add = lambda rows: int(db.one("select ml_examples_add('%s'::jsonb)" % json.dumps(rows).replace("'", "''"), U))
def fresh():
    db.sql("drop table if exists ml_examples, ml_examples_daily cascade; drop function if exists ml_examples_add(jsonb); drop function if exists ml_examples_add__inner(jsonb); drop view if exists ml_training_rows")
    db.sql(open(M246).read()); db.sql(open(M253).read())
try:
    db.sql("""insert into firms values ('%s', 'Demo'); create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      insert into clients values ('c1', '%s', '{}', false); insert into members values ('%s', '%s', 'Staff', 'staff', true);""" % (F, F, U, F))
    fresh()
    ok(db.one("select md5(prosrc) from pg_proc where proname = 'ml_examples_add'") == "b29e5b29d765a211a1d821b5376eb799", "253's ml_examples_add has the source 294 expects")
    ok(add([gst("g1")]) == 0, "before 294: a gst_fix example is skipped")
    db.sql(open(M294).read()); db.sql(open(M294).read())
    ok(True, "294 twice (idempotent)")
    ok(add([gst("g2"), BANK, BILL]) == 3, "after: the gst_fix example kept, the bank's and the bill's still")
    ok(add([gst("g3", "undo", undoes="g2")]) == 1 and db.one("select count(*) from ml_examples where task = 'gst_fix' and superseded_by is null and event <> 'undo'") == "0", "an undo takes back the one it names")
    ok(add([dict(BANK, eid="k2", task="nope")]) == 0, "an unknown task is still skipped")
    try: db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event) values ('%s', 'c1', 'nope', 'x', 'confirm')" % F); ok(False, "the check refuses an unknown task")
    except RuntimeError: ok(True, "the table's check refuses an unknown task")
    ok(db.one("select prosecdef from pg_proc where proname = 'ml_examples_add'") == "t" and "search_path=public, pg_temp" in db.one("select array_to_string(proconfig, ',') from pg_proc where proname = 'ml_examples_add'"), "SECURITY DEFINER, search_path public, pg_temp")
    ok(db.one("select has_function_privilege('anon', 'ml_examples_add(jsonb)', 'execute')") == "f" and db.one("select has_function_privilege('authenticated', 'ml_examples_add(jsonb)', 'execute')") == "t", "grants: authenticated yes, anon no")
    # 288's shape: the body renamed behind a wrapper
    fresh()
    db.sql("""alter function public.ml_examples_add(jsonb) rename to ml_examples_add__inner;
      create or replace function public.ml_examples_add(p_rows jsonb) returns integer language sql security definer set search_path = public, pg_temp as $$ select * from public.ml_examples_add__inner($1) $$;
      comment on function public.ml_examples_add(jsonb) is 'subusers guard: jsonrows (migration 288); the body is ml_examples_add__inner';
      revoke all on function public.ml_examples_add(jsonb) from public, anon; grant execute on function public.ml_examples_add(jsonb) to authenticated;
      revoke execute on function public.ml_examples_add__inner(jsonb) from public, anon, authenticated;""")
    ok(add([gst("h1")]) == 0, "288's shape, before 294: skipped")
    db.sql(open(M294).read()); db.sql(open(M294).read())
    ok(add([gst("h2"), BANK]) == 2, "288's shape, after 294 (twice): kept through the wrapper")
    ok("migration 288" in db.one("select obj_description('public.ml_examples_add(jsonb)'::regprocedure, 'pg_proc')"), "the wrapper is 288's still")
    ok(db.one("select has_function_privilege('authenticated', 'ml_examples_add__inner(jsonb)', 'execute')") == "f", "the body: not for the signed-in directly")
    # another function stops it
    db.sql("create or replace function public.ml_examples_add__inner(p_rows jsonb) returns integer language sql as $$ select 0 $$; comment on function public.ml_examples_add__inner(jsonb) is 'someone else'")
    try: db.sql(open(M294).read()); ok(False, "another function stops 294")
    except RuntimeError as e: ok("migration 294" in str(e) and "Nothing was changed" in str(e), "another function stops 294, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
