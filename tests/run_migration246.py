"""python3 run_migration246.py - migration 246 (next-ml-phase0): labelled examples of the decisions on suggestions, on a
throwaway PostgreSQL (pg_stand; nothing of a real database is touched). 246 twice (idempotent); staff add a batch, firm and
person stamped from the sign-in (never the page's); rows with an unknown task or event, or no item, are skipped; a later
decision supersedes the earlier one of the same item and an undo takes it out of the training rows; Suspense never trains;
a member of another firm sees none of them, a viewer cannot add, nobody inserts directly; more than 500 at once is refused;
a client of another firm (or deleted) is skipped; Suspense is kept as an example by its flag (whatever the ledger's name)
and never trains; the same example sent twice (eid) is kept once; an undo takes out only the decision it undoes and puts
back the one before; 50,000 a firm a day, then a clear error with nothing of that call kept; an ml_examples_add of another
signature stops 246. Made-up firms, clients and lines."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-246-ml-examples.sql")
F, F2 = "11111111-1111-1111-1111-111111111111", "55555555-5555-5555-5555-555555555555"
O, U, V, X = "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333", "44444444-4444-4444-4444-444444444444", "66666666-6666-6666-6666-666666666666"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG246_PORT") or 55746))
def ex(item, event, label, **k):
    d = {"client_id": "c1", "task": "bank_ledger", "item_ref": item, "event": event, "label": label, "features": {"narr": "UPI/DEMO PAYEE/x@okaxis", "amt": 100}, "decided_at": "2026-12-18T10:00:00.000Z"}
    d.update(k); return d
def add(rows, uid=U): return int(db.one("select ml_examples_add('%s'::jsonb)" % json.dumps(rows).replace("'", "''"), uid))
try:
    db.sql("""insert into firms values ('%s', 'Demo'), ('%s', 'Other');
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      insert into clients values ('c1', '%s', '{}', false), ('c2', '%s', '{}', false), ('cx', '%s', '{}', true);
      insert into members values ('%s', '%s', 'Owner', 'owner', true), ('%s', '%s', 'Staff', 'staff', true), ('%s', '%s', 'Viewer', 'viewer', true), ('%s', '%s', 'Stranger', 'owner', true);""" % (F, F2, F, F2, F, O, F, U, F, V, F, X, F2))
    db.sql(open(M).read()); db.sql(open(M).read())
    ok(True, "246 twice (idempotent)")
    n = add([ex("fp1", "confirm", "Office Rent", firm_id=F2, decided_by=X, eid="fp1-c"), ex("fp2", "correct", "Salary Payable", suggested="Suspense A/c", suggested_by="rule"),
             ex("fp3", "confirm", "Parking", features={"suspense": True}), ex("fp9", "guess", "X"), ex("fp9", "confirm", "X", task="nope"), ex("", "confirm", "X")])
    ok(add([ex("fpz", "confirm", "Office Rent", client_id="c2"), ex("fpz", "confirm", "Office Rent", client_id="cx")]) == 0, "a client of another firm, or a deleted one: skipped")
    ok(n == 3, "a batch: 3 kept, an unknown event, an unknown task and a row without its item skipped (%d)" % n)
    ok(db.one("select string_agg(distinct firm_id::text || '/' || decided_by::text, ',') from ml_examples") == F + "/" + U, "firm and person from the sign-in, never the page's")
    ok(db.one("select count(*) from ml_training_rows") == "2" and db.one("select string_agg(item_ref, ',' order by item_ref) from ml_training_rows") == "fp1,fp2", "training rows: fp1 and fp2; the Suspense one (flagged, named Parking) never")
    ok(db.one("select is_suspense from ml_examples where item_ref = 'fp3'") == "t", "   kept as an example, is_suspense")
    add([ex("fp1", "correct", "Rent Payable", eid="fp1-r")])
    ok(db.one("select label from ml_training_rows where item_ref = 'fp1'") == "Rent Payable" and db.one("select count(*) from ml_examples where item_ref = 'fp1' and superseded_by is null") == "1",
       "a correction supersedes the confirm: one live example, the corrected ledger trains")
    add([ex("fp1", "undo", "Rent Payable", undoes="fp1-r")])
    ok(db.one("select label from ml_training_rows where item_ref = 'fp1'") == "Office Rent", "an undo naming the correction (undoes) takes out only it; the confirm before it trains again")
    add([ex("fp1", "undo", "Office Rent", undoes="fp1-c")])
    ok(db.one("select count(*) from ml_training_rows where item_ref = 'fp1'") == "0", "   undone again (naming the confirm): nothing of the line trains")
    # the reviewer's cases: (A) confirm, set aside, an undo of the set-aside: the confirm trains again
    add([ex("A", "confirm", "Office Rent", eid="A-c")]); add([ex("A", "ignore", "Office Rent", eid="A-i")]); add([ex("A", "undo", "Office Rent", undoes="A-i")])
    ok(db.rows("select event, label from ml_training_rows where item_ref = 'A'") == [{"event": "confirm", "label": "Office Rent"}], "(A) confirm, set aside, undo of the set-aside: the confirm trains again")
    # (B) confirm; an undo of a press that sent no example (names none): the person's confirm is NOT taken out
    add([ex("B", "confirm", "Office Rent", eid="B-c")]); add([ex("B", "undo", "Office Rent")])
    ok(db.rows("select event, label from ml_training_rows where item_ref = 'B'") == [{"event": "confirm", "label": "Office Rent"}], "(B) an undo naming no example takes nothing out: the confirm still trains")
    add([ex("B", "undo", "Office Rent", undoes="A-c")])
    ok(db.rows("select event from ml_training_rows where item_ref = 'B'") == [{"event": "confirm"}] and db.rows("select event from ml_training_rows where item_ref = 'A'") == [{"event": "confirm"}],
       "   an undo naming another line's example takes nothing out of either")
    ok(db.one("select count(*) from pg_indexes where indexname = 'ml_examples_superseded'") == "1", "an index on superseded_by for the put-back")
    ok(add([ex("fp7", "confirm", "Office Rent", eid="e-1"), ex("fp7", "confirm", "Office Rent", eid="e-1")]) == 1 and add([ex("fp7", "confirm", "Office Rent", eid="e-1")]) == 0,
       "the same example sent twice (its eid): kept once")
    add([ex("fp2", "ignore", "Salary Payable"), ex("fp4", "reject", "Office Rent")])
    ok(db.one("select count(*) from ml_training_rows where item_ref not in ('fp7', 'A', 'B')") == "0" and db.one("select count(*) from ml_examples where item_ref not in ('A', 'B')") == "9", "ignore and reject are kept as examples, never as training rows")
    db.sql("grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; grant select on members to authenticated")   # as Supabase has them
    seen = lambda uid: db.one("set role authenticated; select count(*) from ml_examples", uid)
    ok(seen(X) == "0" and seen(U) == "15", "RLS: another firm's member sees none, the firm's staff all 15 (%s, %s)" % (seen(X), seen(U)))
    try: add([ex("fp5", "confirm", "X")], V); ok(False, "a viewer refused")
    except Exception as e: ok("owner or staff" in str(e), "a viewer cannot add examples")
    try: db.sql("set role authenticated; insert into ml_examples (firm_id, client_id, task, item_ref, event) values ('%s', 'c1', 'bank_ledger', 'z', 'confirm')" % F, U); ok(False, "direct insert refused")
    except Exception as e: ok("permission denied" in str(e), "nobody inserts into the table directly")
    try: add([ex("f%d" % i, "confirm", "X") for i in range(501)]); ok(False, "501 refused")
    except Exception as e: ok("at most 500" in str(e), "more than 500 at once is refused")
    ok(add([ex("fp6", "confirm", "X", decided_at="2030-01-01T00:00:00Z")]) == 1 and db.one("select decided_at <= now() from ml_examples where item_ref = 'fp6'") == "t", "a page's clock in the future is taken as now")
    db.sql("insert into ml_examples_daily values ('%s', (now() at time zone 'utc')::date, 49999) on conflict (firm_id, day) do update set n = 49999" % F)
    was = db.one("select count(*) from ml_examples")
    try: add([ex("fq1", "confirm", "X"), ex("fq2", "confirm", "X")]); ok(False, "the daily cap")
    except Exception as e: ok("daily limit of 50,000 examples" in str(e) and db.one("select count(*) from ml_examples") == was, "50,000 a firm a day: a clear error, nothing of that call kept")
    db.sql("drop function ml_examples_add(jsonb); create function ml_examples_add(a text) returns int language sql as $$ select 0 $$;")
    try: db.sql(open(M).read()); ok(False, "the signature guard stops 246")
    except Exception as e: ok("another function named ml_examples_add exists" in str(e), "another ml_examples_add signature: 246 stops, nothing changed")
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
