"""python3 run_ml_nightly.py - migration 249 and the nightly learning job (server/ml-nightly/train.py) on a throwaway
PostgreSQL (pg_stand; nothing of a real database is touched). 246 and 249 twice (idempotent); the job runs as ml_worker
(its grants are the real ones). A dry run writes nothing; a run writes ml_runs and one metrics row per client; client B's
ledgers never appear in client A's suggestions; Suspense is never suggested; open bank lines (records bank_rows) are scored;
a second run writes what was learnt (new and corrected patterns) and where last night's suggestions were used; one client
failing does not stop the other; firm members read only their own firm's rows; install.sh carries train.py unchanged.
The job runs with FINCOM_ML_PY (default: this python), which needs numpy, scikit-learn and psycopg 3. Made-up data only."""
import sys, os, json, random, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pg_stand
ROOT = os.path.join(HERE, "..")
M246 = os.path.join(ROOT, "server", "tally-cloud", "migration-246-ml-examples.sql")
M249 = os.path.join(ROOT, "server", "tally-cloud", "migration-249-ml-nightly.sql")
JOB = os.path.join(ROOT, "server", "ml-nightly", "train.py")
FA, FB = "11111111-1111-1111-1111-111111111111", "55555555-5555-5555-5555-555555555555"
UA, UB = "22222222-2222-2222-2222-222222222222", "66666666-6666-6666-6666-666666666666"
LA = ["Office Rent", "Staff Salary", "Electricity Charges", "Courier Expenses", "Printing And Stationery"]
LB = ["Freight Inward B", "Commission Paid B", "Packing Material B"]
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
port = int(os.environ.get("PGML_PORT") or 55749)
db = pg_stand.start(port)
q = lambda s: "'" + str(s).replace("'", "''") + "'"
rnd = random.Random(7)
def examples(firm, client, ledgers, n, start_day=0, prefix="fp"):
    """made-up lines: each party always goes to one ledger; a few Suspense ones (flagged) that must never train"""
    out = []
    for i in range(n):
        p = rnd.randrange(12); l = ledgers[p % len(ledgers)]
        day = "2026-%02d-%02d" % (4 + (start_day + i) * 7 // 200, 1 + (start_day + i) % 28)
        f = {"narr": "UPI/DEMOPARTY%d/%d/okaxis" % (p, rnd.randrange(10**6, 10**7)), "amt": rnd.choice([500, 1200, 15000]), "dir": "out",
             "date": day, "mode": "UPI", "key": "upi:demoparty%d" % p}
        out.append((firm, client, "%s-%s-%d" % (prefix, client, start_day + i), "confirm", l, False, f, day))
    return out
def seed(rows):
    vals = ",".join("(%s::uuid, %s, 'bank_ledger', %s, %s, %s, %s, %s::jsonb, %s::timestamptz)" % (q(f), q(c), q(i), q(e), q(l), "true" if s else "false", q(json.dumps(ft)), q(d + "T10:00:00Z"))
                    for f, c, i, e, l, s, ft, d in rows)
    db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event, label, is_suspense, features, decided_at) values " + vals)
def job(*args):
    env = dict(os.environ, FINCOM_ML_DSN="postgresql://ml_worker:demo@127.0.0.1:%d/postgres" % db.port)
    return subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, JOB] + list(args), capture_output=True, text=True, env=env, timeout=600)
try:
    db.sql("""insert into firms values ('%s', 'Demo A'), ('%s', 'Demo B');
      insert into members values ('%s', '%s', 'Staff A', 'staff', true), ('%s', '%s', 'Staff B', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);""" % (FA, FB, UA, FA, UB, FB))
    for m in (M246, M246, M249, M249): db.sql(open(M246 if m == M246 else M249).read())
    ok(True, "246 and 249 twice (idempotent)")
    ok(db.one("select rolcanlogin from pg_roles where rolname = 'ml_worker'") == "f", "ml_worker is made NOLOGIN (the owner gives it a password)")
    db.sql("alter role ml_worker login password 'demo'")   # what the owner does in the dashboard
    seed(examples(FA, "cA", LA, 160) + examples(FB, "cB", LB, 120))
    # Suspense lines of client A, flagged as the page flags them: kept as examples, never trained on, never suggested
    seed([(FA, "cA", "sus-%d" % i, "confirm", "Suspense A/c", True, {"narr": "NEFT/UNKNOWN/%d" % i, "amt": 999, "dir": "in", "key": "neft:unknown"}, "2026-10-%02d" % (1 + i)) for i in range(25)])
    # client A's open lines on the server (records bank_rows), one of them an unknown party
    rows = [{"id": str(i), "fp": "open-%d" % i, "state": s, "narr": "UPI/DEMOPARTY%d/7777777/okaxis" % (i % 12), "debit": 1200, "credit": 0, "date": "2026-12-01", "dec": {"key": "upi:demoparty%d" % (i % 12), "mode": "UPI"}}
            for i, s in enumerate(["suggested"] * 8 + ["attention", "ready", "posted", "ignored"])]
    rows.append({"id": "x", "fp": "open-new", "state": "attention", "narr": "NEFT/UNKNOWN/55555", "debit": "", "credit": "999", "date": "2026-12-01", "dec": {"key": "neft:unknown"}})
    db.sql("insert into records values ('%s', 'bank_rows', 'cA:st1:0', 'cA', %s::jsonb, false)" % (FA, q(json.dumps({"rows": rows}))))

    r = job("--dry-run")
    ok(r.returncode == 0 and '"status": "ok"' in r.stdout, "dry run: reads and prints the metrics %s" % r.stderr[-300:])
    ok(db.one("select (select count(*) from ml_runs) + (select count(*) from ml_client_metrics) + (select count(*) from ml_predictions) + (select count(*) from ml_learned)") == "0", "dry run writes nothing")

    r = job()
    ok(r.returncode == 0, "the nightly run %s" % r.stderr[-400:])
    ok(db.rows("select status, clients_ok, clients_failed from ml_runs") == [{"status": "ok", "clients_ok": "2", "clients_failed": "0"}], "ml_runs: one row, ok, 2 clients")
    met = db.rows("select client_id, status, examples, holdout, all_top1, all_top3, threshold98, coverage98 from ml_client_metrics order by client_id")
    ok([x["client_id"] + "/" + x["status"] for x in met] == ["cA/ok", "cB/ok"] and all(float(x["all_top1"]) > 0.8 and x["holdout"] != "0" for x in met), "a metrics row per client, with its accuracy (%s)" % met)
    ok(met[0]["examples"] == "160", "client A trains on its 160 lines; the 25 Suspense ones never")
    pa = db.rows("select item_ref, ledger, open_line from ml_predictions where client_id = 'cA'")
    ok(sorted(x["item_ref"] for x in pa) == sorted(["open-%d" % i for i in range(10)] + ["open-new"]) and all(x["open_line"] == "t" for x in pa),
       "client A: its open lines are scored (attention, suggested, ready; never posted or ignored)")
    ok(not any(x["ledger"] in LB for x in pa) and db.one("select count(*) from ml_predictions p, jsonb_array_elements(p.top3) t where p.client_id = 'cA' and t->>'ledger' = any(array%s)" % json.dumps(LB).replace('"', "'")) == "0",
       "per-client isolation: none of client B's ledgers in client A's suggestions (top 3 included)")
    ok(db.one("select count(*) from ml_predictions p, jsonb_array_elements(p.top3) t where t->>'ledger' ilike '%suspense%'") == "0", "Suspense is never suggested")
    ok(db.one("select bool_and(not open_line) from ml_predictions where client_id = 'cB'") == "t", "client B has no open lines on the server: its recent lines are scored, marked so")
    ok(db.one("select count(*) from ml_learned where kind = 'new'") != "0", "first run: what was learnt (new patterns)")

    # a day later: a person confirms some suggested lines, corrects a party, and books a new one
    seed([(FA, "cA", "open-%d" % i, "confirm", db.one("select ledger from ml_predictions where item_ref = 'open-%d'" % i), False, {"narr": "x", "dir": "out", "key": "upi:demoparty%d" % i}, "2026-12-02") for i in range(3)]
         + [(FA, "cA", "open-3", "correct", "Repairs And Maintenance", False, {"narr": "x", "dir": "out", "key": "upi:demoparty3"}, "2026-12-02")])
    db.sql("update ml_examples set decided_at = now() + interval '1 minute' where item_ref like 'open-%'")
    seed([(FA, "cA", "fix-%d" % i, "correct", "Repairs And Maintenance", False, {"narr": "UPI/DEMOPARTY1/%d/okaxis" % i, "amt": 1200, "dir": "out", "date": "2026-12-03", "key": "upi:demoparty1"}, "2026-12-03") for i in range(30)]
         + [(FA, "cA", "nw-%d" % i, "confirm", "Bank Charges", False, {"narr": "NEFT/NEWPARTY/%d" % i, "amt": 50, "dir": "out", "date": "2026-12-04", "key": "neft:newparty"}, "2026-12-04") for i in range(3)])
    r = job()
    ok(r.returncode == 0, "the second run")
    run2 = db.one("select max(id) from ml_runs")
    lr = db.rows("select kind, pattern, ledger, was_ledger from ml_learned where run_id = %s and client_id = 'cA'" % run2)
    ok(any(x["kind"] == "new" and x["pattern"] == "neft:newparty / out" and x["ledger"] == "Bank Charges" for x in lr), "second run: a new pattern learnt (a new party)")
    ok(any(x["kind"] == "corrected" and x["pattern"] == "upi:demoparty1 / out" and x["ledger"] == "Repairs And Maintenance" for x in lr), "   and a corrected one (was %s)" % [x["was_ledger"] for x in lr if x["kind"] == "corrected"])
    u = db.rows("select used_lines, used_accepted, used_changed from ml_client_metrics where run_id = %s and client_id = 'cA'" % run2)[0]
    ok(u == {"used_lines": "4", "used_accepted": "3", "used_changed": "1"}, "where it was used: 4 suggestions decided since, 3 accepted, 1 changed (%s)" % u)

    # one client failing (a write refused for client B) does not stop the other
    db.sql("""create function fail_b() returns trigger language plpgsql as $$ begin if new.client_id = 'cB' then raise exception 'demo failure'; end if; return new; end $$;
              create trigger fail_b before insert on ml_predictions for each row execute function fail_b();""")
    r = job()
    run3 = db.one("select max(id) from ml_runs")
    st = {x["client_id"]: x["status"] for x in db.rows("select client_id, status from ml_client_metrics where run_id = %s" % run3)}
    ok(st == {"cA": "ok", "cB": "failed"} and db.one("select status from ml_runs where id = %s" % run3) == "partial" and r.returncode == 0,
       "one client failing: the other still runs, the run is 'partial' (%s)" % st)
    ok(db.one("select count(*) from ml_predictions where client_id = 'cB'") != "0", "   the failed client keeps last night's suggestions (nothing half written)")

    # RLS: a firm's member reads only their own firm's rows; nobody but ml_worker writes
    db.sql("grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated; grant select on members to authenticated")
    seen = lambda uid, t: db.one("set role authenticated; select string_agg(distinct client_id, ',') from %s" % t, uid)
    ok(all(seen(UA, t) == "cA" and seen(UB, t) == "cB" for t in ("ml_client_metrics", "ml_learned", "ml_predictions")), "RLS: each firm reads only its own metrics, learnt items and suggestions")
    try: db.sql("set role authenticated; insert into ml_predictions (firm_id, client_id, item_ref, ledger, certainty, model_version) values ('%s', 'cA', 'z', 'X', 1, 'v')" % FA, UA); ok(False, "members cannot write")
    except Exception as e: ok("permission denied" in str(e), "a firm's member cannot write suggestions")
    try: db.sql("set role ml_worker; select count(*) from records"); ok(False, "worker reads no records")
    except Exception as e: ok("permission denied" in str(e), "ml_worker cannot read records directly (only open lines, through ml_open_bank_lines)")
    ok(db.one("set role ml_worker; select count(*) from ml_examples where is_suspense") == "0", "ml_worker never sees a Suspense example")

    # install.sh carries train.py unchanged
    b = subprocess.run([sys.executable, os.path.join(ROOT, "server", "ml-nightly", "build_install.py"), "--check"], capture_output=True, text=True)
    ok(b.returncode == 0, "install.sh's embedded train.py equals train.py (%s)" % b.stdout.strip())
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
