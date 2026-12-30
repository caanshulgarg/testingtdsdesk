"""python3 run_migration307.py - migration 307 (ml_bank_filled) and train.py's read_filled: the bank lines auto-fill really
filled (source 'model'), and of those how many a person kept or changed, on a throwaway PostgreSQL (pg_stand; 246 and
249 are the real ones, the job's read runs as ml_worker). Checks: 307 twice; only ml_worker (and service_role) run it;
waiting = lines filled and not yet decided, once each (a line in two parts once), never another client's, a deleted
statement's, a person's own ledger or a suggestion only; kept / changed from the examples a press on a filled line sent
(features ml 'filled'), a decision on a line only suggested not counted; used_autofill as before; another function of the
name stops 307. Made-up data only."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, os.environ.get("ML_DIR") or os.path.join(ROOT, "server", "ml-nightly"))
import train, psycopg
M246, M249 = [os.path.join(ROOT, "server", "tally-cloud", "migration-%s.sql" % n) for n in ("246-ml-examples", "249-ml-nightly")]
M307 = os.path.join(ROOT, "server", "tally-cloud", "migration-307-ml-bank-filled.sql")
FA, FB, UA = "11111111-1111-1111-1111-111111111111", "55555555-5555-5555-5555-555555555555", "22222222-2222-2222-2222-222222222222"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
q = lambda s: "'" + str(s).replace("'", "''") + "'"
db = pg_stand.start(int(os.environ.get("PG307_PORT") or 55807))
try:
    db.sql("""insert into firms values ('%s', 'Demo A'), ('%s', 'Demo B');
      insert into members values ('%s', '%s', 'Staff A', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      create role service_role bypassrls;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;""" % (FA, FB, UA, FA))
    for m in (M246, M249): db.sql(open(m).read())
    db.sql("alter role ml_worker login password 'demo'")
    for _ in range(2): db.sql(open(M307).read())
    pv = db.rows("select r, has_function_privilege(r, 'public.ml_bank_filled(uuid,text)', 'execute') x from unnest(array['anon', 'authenticated', 'ml_worker', 'service_role']) r")
    ok([p["x"] for p in pv] == ["f", "f", "t", "t"], "307 twice; only ml_worker and service_role run ml_bank_filled (%s)" % pv)
    line = lambda i, **k: dict({"id": str(i), "fp": "fp-%d" % i, "state": "attention", "narr": "UPI/X%d" % i, "debit": 100, "credit": 0, "date": "2026-12-01"}, **k)
    filled = dict(source="model", state="suggested", userSet=False, ledger="Office Rent")
    part1 = [line(1, **filled), line(2, **filled), line(3, **filled),
             line(4, source="model", state="ready", userSet=True, ledger="Office Rent"),   # filled, then a person kept it: counted from its example
             line(5, source="rule", state="suggested", ledger="Fuel"),                      # a rule's, not auto-fill
             line(6, source="", state="attention"),                                          # nothing
             line(7, source="model", state="suggested", userSet=True, ledger="Fuel")]       # a person set it: decided
    part2 = [line(3, **filled), line(8, **filled)]                                           # line 3 again in the next part: once
    db.sql("insert into records values ('%s', 'bank_rows', 'cA:st1:0', 'cA', %s::jsonb, false), ('%s', 'bank_rows', 'cA:st1:1', 'cA', %s::jsonb, false),"
           " ('%s', 'bank_rows', 'cA:old:0', 'cA', %s::jsonb, true), ('%s', 'bank_rows', 'cB:st1:0', 'cB', %s::jsonb, false)"
           % (FA, q(json.dumps({"rows": part1})), FA, q(json.dumps({"rows": part2})), FA, q(json.dumps({"rows": [line(9, **filled)]})), FB, q(json.dumps({"rows": [line(10, **filled)] * 3}))))
    ok(db.one("select waiting from ml_bank_filled('%s', 'cA')" % FA) == "4", "waiting: lines 1, 2, 3 (in two parts: once) and 8; not a deleted statement's, a rule's, a person's")
    ok(db.one("select waiting from ml_bank_filled('%s', 'cA')" % FB) == "0" and db.one("select waiting from ml_bank_filled('%s', 'cB')" % FB) == "1", "   another firm's or client's lines never counted")
    # the examples a press sent (learnLoop.js example: a filled line has features.ml 'filled' and suggested_by 'model')
    ex = [("k1", "confirm", "Office Rent", "Office Rent", "model", "filled"), ("k2", "confirm", "Office Rent", "Office Rent", "model", "filled"),
          ("k3", "correct", "Fuel", "Office Rent", "model", "filled"),
          ("s1", "correct", "Fuel", "Office Rent", "model", "shown"),      # a suggestion shown, not filled: not a fill
          ("n1", "confirm", "Fuel", None, "none", None)]
    db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event, label, suggested, suggested_by, features, decided_at) values " + ",".join(
        "('%s', 'cA', 'bank_ledger', %s, %s, %s, %s, %s, %s::jsonb, now())" % (FA, q(i), q(e), q(l), q(s) if s else "null", q(b), q(json.dumps({"narr": "x", **({"ml": m} if m else {})}))) for i, e, l, s, b, m in ex))
    conn = psycopg.connect("postgresql://ml_worker:demo@127.0.0.1:%d/postgres" % db.port, autocommit=True)
    train.FILLED_ON = True
    got = train.read_filled(conn.cursor(), FA, "cA")
    ok(got == {"filled_by_model": 7, "filled_waiting": 4, "filled_kept": 2, "filled_changed": 1}, "read_filled as ml_worker: 4 waiting, 2 kept, 1 changed, 7 filled (%s)" % got)
    prev, used, rows, lines, streak, nights = train.read_client(conn.cursor(), FA, "cA")
    ok(used.get("filled") == got and used["used_autofill"] == 0 and "used_autofill_right" in used, "read_client: used['filled'] beside the old used_* fields (%s)" % used)
    train.FILLED_ON = False
    ok("filled" not in train.read_client(conn.cursor(), FA, "cA")[1], "   without 307 (FILLED_ON false): not read, as before")
    conn.close()
    db.sql("drop function ml_bank_filled(uuid, text); create function ml_bank_filled(p_firm uuid, p_client text) returns table (waiting bigint) language sql as $$ select 0::bigint $$;")
    try: db.sql(open(M307).read()); ok(False, "another ml_bank_filled stops 307")
    except RuntimeError as e: ok("another function named ml_bank_filled" in str(e), "another ml_bank_filled stops 307, nothing changed")
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
