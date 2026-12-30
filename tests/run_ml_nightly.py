"""python3 run_ml_nightly.py - migration 249 and the nightly learning job (server/ml-nightly/train.py) on a throwaway
PostgreSQL (pg_stand; nothing of a real database is touched). 246 and 249 twice (idempotent); the job runs as ml_worker
(its grants are the real ones). A dry run writes nothing; a run writes ml_runs and one metrics row per client; client B's
ledgers never appear in client A's suggestions; Suspense is never suggested; open bank lines (records bank_rows) are scored;
a second run writes what was learnt (new and corrected patterns) and where last night's suggestions were used; one client
failing does not stop the other; firm members read only their own firm's rows; install.sh carries train.py unchanged;
on realistic made-up data (ml_realistic.py) top-1 holds and the >= 98% bucket is >= 98% right; morning-report.sql reads.
The job runs with FINCOM_ML_PY (default: this python), which needs numpy, scikit-learn and psycopg 3. Made-up data only."""
import sys, os, json, random, subprocess
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pg_stand
ROOT = os.path.join(HERE, "..")
M246 = os.path.join(ROOT, "server", "tally-cloud", "migration-246-ml-examples.sql")
M249 = os.path.join(ROOT, "server", "tally-cloud", "migration-249-ml-nightly.sql")
M252 = os.path.join(ROOT, "server", "tally-cloud", "migration-252-ml-tally-history.sql")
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
    env = dict(os.environ, FINCOM_ML_STATE=os.environ.get("FINCOM_ML_STATE") or "/nonexistent-state", FINCOM_ML_DSN="postgresql://ml_worker:demo@127.0.0.1:%d/postgres" % db.port)
    return subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, JOB] + list(args), capture_output=True, text=True, env=env, timeout=600)
try:
    db.sql("""insert into firms values ('%s', 'Demo A'), ('%s', 'Demo B');
      insert into members values ('%s', '%s', 'Staff A', 'staff', true), ('%s', '%s', 'Staff B', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      create role service_role bypassrls;   -- Supabase's default privileges: every new table and function open to these roles
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;""" % (FA, FB, UA, FA, UB, FB))
    for m in (M246, M246, M249, M249): db.sql(open(M246 if m == M246 else M249).read())
    ok(True, "246 and 249 twice (idempotent)")
    pv = db.rows("""select r, has_function_privilege(r, 'public.ml_open_bank_lines(uuid,text)', 'execute') fn, has_table_privilege(r, 'public.ml_predictions', 'insert') ins,
                    has_table_privilege(r, 'public.ml_examples', 'select') ex from unnest(array['anon', 'authenticated', 'ml_worker']) r""")
    ok(pv == [{"r": "anon", "fn": "f", "ins": "f", "ex": "f"}, {"r": "authenticated", "fn": "f", "ins": "f", "ex": "t"}, {"r": "ml_worker", "fn": "t", "ins": "t", "ex": "t"}],
       "under Supabase's default privileges: only ml_worker runs ml_open_bank_lines and writes (%s)" % pv)
    ok(db.rows("select rolsuper, rolcreaterole, rolcreatedb, rolbypassrls from pg_roles where rolname = 'ml_worker'") == [{"rolsuper": "f", "rolcreaterole": "f", "rolcreatedb": "f", "rolbypassrls": "f"}], "ml_worker has no admin rights")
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
    os.environ["FINCOM_ML_DRYRUN"] = "1"; r = job(); del os.environ["FINCOM_ML_DRYRUN"]
    ok(r.returncode == 0 and db.one("select count(*) from ml_runs") == "0", "FINCOM_ML_DRYRUN=1 (install.sh's dry run inside the unit) also writes nothing")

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
    t1 = float(db.one("select all_top1 from ml_client_metrics where run_id = %s and client_id = 'cA'" % run2))
    ok(t1 < 0.8 and db.one("select count(*) from ml_predictions where client_id = 'cA'") == "0",
       "   top-1 %.0f%% (the 30 corrections are its holdout), under the app's bar: last night's suggestions deleted, none written" % (t1 * 100))
    # the party is booked the new way from then on: the next run learns it and clears the bar again
    seed([(FA, "cA", "fix2-%d" % i, "confirm", "Repairs And Maintenance", False, {"narr": "UPI/DEMOPARTY1/%d/okaxis" % (100 + i), "amt": 1200, "dir": "out", "date": "2026-12-05", "key": "upi:demoparty1"}, "2026-12-05") for i in range(30)])

    # one client failing (a write refused for client B) does not stop the other
    db.sql("""create function fail_b() returns trigger language plpgsql as $$ begin if new.client_id = 'cB' then raise exception 'demo failure'; end if; return new; end $$;
              create trigger fail_b before insert on ml_predictions for each row execute function fail_b();""")
    r = job()
    run3 = db.one("select max(id) from ml_runs")
    st = {x["client_id"]: x["status"] for x in db.rows("select client_id, status from ml_client_metrics where run_id = %s" % run3)}
    ok(st == {"cA": "ok", "cB": "failed"} and db.one("select status from ml_runs where id = %s" % run3) == "partial" and r.returncode == 1,
       "one client failing: the other still runs, the run is 'partial', the exit code 1 (%s)" % st)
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

    # the reviewer's cases on real-shaped data (robust.py, mem.py)
    seed(examples(FA, "cDup", LA, 160, prefix="d") + examples(FA, "cTiny", LA, 10, prefix="t")
         + [(FA, "cOne", "one-%d" % i, "confirm", "Office Rent" if i < 51 else "Staff Salary", False, {"narr": "UPI/DEMOPARTY%d/%d" % (i % 6, i), "amt": 1200, "dir": "out", "date": "2026-%02d-%02d" % (4 + i // 10, 1 + i % 28), "key": "upi:demoparty%d" % (i % 6)}, "2026-%02d-%02d" % (4 + i // 10, 1 + i % 28)) for i in range(60)]
         + examples(FA, "cSlow", LA, 40, prefix="s") + examples(FA, "cKill", LA, 40, prefix="k"))
    line = lambda fp, i, st="attention", **k: dict({"id": str(i), "fp": fp, "state": st, "narr": "UPI/DEMOPARTY1/1", "debit": 100, "credit": 0, "date": "2026-12-01", "dec": {"key": "upi:demoparty1"}}, **k)
    db.sql("insert into records values ('%s', 'bank_rows', 'cDup:st1:0', 'cDup', %s::jsonb, false), ('%s', 'bank_rows', 'cDup:st1:1', 'cDup', %s::jsonb, false)" % (
        FA, q(json.dumps({"rows": [line("dupfp", 0), line("dupfp", 1), line("", 2), line("mine", 3, "ready", userSet=True), line("auto", 4, "ready")]})), FA, q(json.dumps({"rows": [line("dupfp", 0)]}))))
    # a client whose read hangs past its time box, and one whose connection is dropped mid-run
    db.sql("""alter function ml_open_bank_lines(uuid, text) rename to ml_open_bank_lines_real;
      create function ml_open_bank_lines(p_firm uuid, p_client text) returns table (item_ref text, features jsonb) language plpgsql security definer set search_path = public, pg_temp as $f$
      begin if p_client = 'cSlow' then perform pg_sleep(20); end if; if p_client = 'cKill' then perform pg_terminate_backend(pg_backend_pid()); end if;
      return query select * from ml_open_bank_lines_real(p_firm, p_client); end $f$;
      grant execute on function ml_open_bank_lines(uuid, text) to ml_worker;
      insert into ml_runs (status) values ('running');""")
    stale = db.one("select max(id) from ml_runs")
    r = job("--client-seconds", "4")
    run4 = db.one("select max(id) from ml_runs")
    st = {x["client_id"]: x for x in db.rows("select client_id, status, error, holdout, used_lines, all_top1 from ml_client_metrics where run_id = %s" % run4)}
    ok(db.rows("select status, error from ml_runs where id = %s" % stale) == [{"status": "failed", "error": "stopped without finishing"}], "a run row left 'running' by a killed run is closed as failed at the next start")
    ok(st["cSlow"]["status"] == "failed" and "TimeBox" in st["cSlow"]["error"], "a client past its time box (in a database call) fails alone (%s)" % st["cSlow"]["error"])
    ok(st["cKill"]["status"] == "failed", "a client whose connection is dropped fails alone (%s)" % st["cKill"]["error"])
    ok(st["cA"]["status"] == "ok" and st["cDup"]["status"] == "ok" and st["cOne"]["status"] == "ok", "   the clients after them still run, on a fresh connection")
    ok(db.rows("select status, finished_at is not null fin, left(error, 18) error from ml_runs where id = %s" % run4) == [{"status": "partial", "fin": "t", "error": "3 client(s) failed"}] and r.returncode == 1,
       "   the run row is closed, partial, with the reason; exit code 1 for systemd")
    ok(sorted(x["item_ref"] for x in db.rows("select item_ref from ml_predictions where client_id = 'cDup'")) == ["2", "auto", "dupfp"],
       "open lines: a repeated fp is scored once, a ready line the person set is left out, an empty fp falls back to the line id")
    ok(st["cTiny"]["status"] == "skipped" and st["cTiny"]["error"] == "too few examples (10)" and st["cTiny"]["holdout"] == "0" and st["cTiny"]["used_lines"] == "0",
       "fewer than 30 examples: 'skipped', too few examples (10), defaults written")
    ok(st["cOne"]["all_top1"] == "" and st["cOne"]["error"].startswith("not evaluated") and db.one("select count(*) from ml_predictions where client_id = 'cOne'") == "0",
       "one ledger only in the first 80%: not evaluated; with no top-1 it is under the app's bar, so no suggestions written")
    r = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, JOB, "--env", "/nonexistent"], capture_output=True, text=True, env={k: v for k, v in os.environ.items() if k != "FINCOM_ML_DSN"})
    ok(r.returncode == 2 and "no database address" in r.stdout, "no database address: a plain error, exit code 2")
    unit = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-c", """
import sys, time, resource, random, numpy as np
sys.path.insert(0, %r); import train
p = np.array([0.99] * 20 + [0.9] * 30); good = np.array([True] * 20 + [False, False] + [True] * 28)
assert train.cover98(p, good) == (0.99, 0.4), train.cover98(p, good)     # 48/50 at 0.9 is 96%%: the tie group is never split
assert train.cover98(p[::-1].copy(), good[::-1].copy()) == (0.99, 0.4)
rnd = random.Random(1); n, k = 6000, 40; F, y = [], []
for i in range(n):
    q = rnd.randrange(k * 4)
    F.append({"narr": "NEFT/PARTY%%d %%s/%%d" %% (q, rnd.choice(["traders", "gst", "rent", "upi"]), rnd.randrange(10**9)), "amt": rnd.randrange(100, 10**6), "dir": rnd.choice(["in", "out"]), "key": "upi:party%%d" %% q}); y.append("Ledger %%d" %% (q %% k))
t = time.time(); m = train.evaluate(F, y, int(n * .8)); train.Model().fit(F, y).proba(F[:2000])
print("%%.0f s, %%.0f MB" %% (time.time() - t, resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024))
""" % os.path.dirname(JOB)], capture_output=True, text=True, timeout=600)
    secs, mb = (float(x.split()[0]) for x in unit.stdout.split(",")) if unit.returncode == 0 else (0, 0)
    ok(unit.returncode == 0 and secs < 300 and mb < 1500, "coverage ties never split; 6,000 lines and 40 ledgers train in %.0f s, %.0f MB (under the unit's 1500 MB) %s" % (secs, mb, unit.stderr[-300:]))

    pc = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-W", "ignore", "-c", """
import sys, numpy as np; sys.path.insert(0, JOBDIR); import train
assert train.parse("UPI/412345678901/RAMESH KUMAR/ramesh.k@okaxis/HDFC Bank") == ("upi", "# ramesh kumar hdfc bank", "ramesh kumar", "ramesh.k@okaxis")
assert train.parse("NEFT-HDFC0001234-ABC TRADERS PVT LTD-INV 2231-N123456789")[:3] == ("neft", "# abc traders pvt ltd inv #", "abc traders")
assert train.parse("CHQ PAID-MICR CTS-MUMBAI-UNITED PACKAGING")[2] == "united packaging" and train.parse("BY CLG 663080 SBI")[2] == ""
assert train.parse("ACH D- TP ACH TATA POWER-123456789")[:3] == ("ach", "d tata power #", "tata power")
assert train.parse("RENT FOR NOV RAMESH")[1] == train.parse("RENT FOR DEC RAMESH")[1] == "rent # ramesh"
Z = np.zeros((200, 29)); Z[:, 4], Z[:, 5], Z[:, 7] = 1, 1, np.log1p(5)          # a party booked 5 times to its top ledger, 200 right
c = train.Calibrator(Z, np.ones(200, bool)); assert (c.predict(Z) >= .98).all()
Z[:, 5] = .5; assert (c.predict(Z) < .98).all()                                 # booked two ways: never 98%
assert (train.Calibrator(Z[:60], np.ones(60, bool)).predict(Z[:60]) < .98).all() # 60 right in a row is too few for 98%
assert train.cover98(np.array([0.979] * 50), np.ones(50, bool)) == (None, 0.0)   # never a threshold below 98%: none
rr = [({"narr": "UPI/P%d/%d" % (i % 4, i), "amt": 100, "dir": "out", "key": "upi:p%d" % (i % 4), "date": "2026-01-%02d" % (1 + i % 28)}, "L%d" % (i % 4), "confirm", None, i) for i in range(45)]
m = train.learn(None, sorted(rr, key=lambda r: r[0]["date"]), [], "v")[0]   # too few lines to calibrate: never 98%
assert m["at98"]["calibrated"] is False and m["at98"]["coverage"] == 0 and m["threshold98"] is None and m["coverage98"] == 0, m
train.MAX_LINES = 50                                                            # the time box: the most recent lines only
m = train.learn(None, rr + rr[:40], [], "v")[0]; assert m["examples"] == 85 and m["holdout"] == 10, m
train.MAX_LINES, train.BUDGET_MB = 40000, 0
m = train.learn(None, [({"narr": "X%d" % (i % 3), "amt": 1, "dir": "out", "date": "2026-01-%02d" % (1 + i % 28)}, "L%d" % (i % 3), "confirm", None, i) for i in range(40)], [], "v")[0]
assert m["status"] == "skipped" and "too large" in m["error"], m
""".replace("JOBDIR", repr(os.path.dirname(JOB)))], capture_output=True, text=True, timeout=300)
    ok(pc.returncode == 0, "narration parsing (UPI, NEFT, cheque, ACH, months), the calibrator's gate (a two-way payee or 60 lines never reach 98%%), too large is skipped; uncalibrated or below 98%%: no 98%% bucket, no threshold98; only the most recent MAX_LINES train %s" % pc.stderr[-400:])

    # the law (tax_rates, made-up rules): 40% recognised, a 12% label after 22-09-2025 on an HSN whose only rule is 5% left
    # out, a cold start at <= 0.979 as model 'law', the client's model overruled and flagged, tax_rates unreachable: as before
    lw = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-W", "ignore", "-c", """
import sys, datetime, numpy as np; sys.path.insert(0, JOBDIR); import train
D = datetime.date; T = lambda s: datetime.datetime.fromisoformat(s + "T10:00:00")
V = lambda r, ok=True: {"rate_pct": r, "verified": ok}
rules = [("gst", "0401", "Milk", V(5), D(2025, 9, 22), None), ("gst", "2402", "Cigarettes", V(40), D(2025, 9, 22), None),
         ("gst", "1006", "Rice, pre-packaged", V(5), D(2025, 9, 22), None), ("gst", "1006", "Rice, other", V(18), D(2025, 9, 22), None),
         ("gst", "8471", "Computers", V(18), D(2025, 9, 22), None),
         ("tds_tcs", "393(1) Sl.6(i)", "Payment to contractor for work (incl. labour/manpower supply) — resident other", {"section_old": "194C", "rate_pct": 2, "verified": True}, D(2026, 4, 1), None),
         ("tds_tcs", "393(1) Sl.2(ii)(b)", "Rent for land, building (incl. factory), appurtenant land, furniture or fittings — resident (any)", {"section_old": "194-I(b)", "rate_pct": 10, "verified": True}, D(2026, 4, 1), None),
         ("tds_tcs", "393(1) Sl.2(ii)(a)", "Rent for machinery, plant or equipment — resident (any)", {"section_old": "194-I(a)", "rate_pct": 2, "verified": True}, D(2026, 4, 1), None)]
for x in rules: x[0] == "gst" and x[3].setdefault("hsn_text", x[1])   # each rule's description the bare code (strict matching)
L = train.Law(rules); assert L.ok, L.status
# 1. 40% is a slab; the built-in list has 40, 0.25, 1.5 and 3; a slab with no rule in force that day does not count
assert {40, 0.25, 1.5, 3} <= set(train.GST) and 40 in L.slabs(D(2026, 1, 10)) and 12 not in L.slabs(D(2026, 1, 10)), L.slabs(D(2026, 1, 10))
assert L.slabs(D(2024, 1, 1)) == train.GST and L.slabs(None) == train.GST   # before any rule: the built-in list
train.LAW = L
X = train.tfeatures([{"amt": 1400, "date": "2026-01-10", "narr": "x"}, {"amt": 1120, "date": "2026-01-10", "narr": "x"}], np.array([["a"], ["a"]]), np.array([[1.0], [1.0]]), train.Hist([], []))
g = dict(zip(train.GST, range(3, 3 + len(train.GST))))
assert X[0, g[40]] == 1 and X[1, g[12]] == 0 and X.shape[1] == train.NCOL + 2 + 5, X   # 1400 = 1000 + 40%; 1120 = 1000 + 12%, no 12% rule that day
# 2. label hygiene: the only rule is 5% from 22-09-2025
rows = [({"hsn": "04011000", "date": "2025-10-01"}, "12", "tally_history", T("2025-10-01"), "a"),   # against the law: out
        ({"hsn": "04011000", "date": "2025-09-01"}, "12", "tally_history", T("2025-09-01"), "b"),   # before the cut: kept
        ({"hsn": "1006", "date": "2025-10-01"}, "12", "tally_history", T("2025-10-01"), "c"),       # several rules: kept
        ({"hsn": "0401", "date": "2025-10-01"}, "5", "tally_history", T("2025-10-01"), "d"),        # the law's rate: kept
        ({"hsn": "9999", "date": "2025-10-01"}, "12", "tally_history", T("2025-10-01"), "e"),       # no rule: kept
        ({"hsn": "04", "date": "2025-10-01"}, "12", "tally_history", T("2025-10-01"), "f")]          # HSN 04 could be any 04xx, not only 0401: kept
kept, n = train.law_labels(rows, L)
assert n == 1 and [r[4] for r in kept] == ["b", "c", "d", "e", "f"], (n, [r[4] for r in kept])
# 3. cold start: 5% for the milk item, at most 0.979, as model 'law'; TDS from the payment's nature
m, p = train.learn_task("gst_rate", rows[:5], [("entry:1:1", {"hsn": "04012000", "date": "2026-12-01"}), ("entry:1:2", {"hsn": "1006"})], "v")
assert m["status"] == "skipped" and m["model"]["served_model"] == "law" and m["model"]["cold_start_served"] == 1 and p == [("entry:1:1", "5", 0.979, [{"ledger": "5", "p": 0.979, "model": "law"}])], (m, p)
items3 = [("x1", {"nature": "Payment to Contractors (Single Transaction)", "date": "2026-12-01"}), ("x2", {"nature": "Rent - Land & Building", "date": "2026-12-01"}),
          ("x3", {"nature": "Lottery winnings", "date": "2026-12-01"})]
assert train.LAW_COLD_TDS is False and train.learn_task("tds_section", rows[:3], items3, "v")[1] == []   # TDS cold start off: word overlap is not strict enough
train.LAW_COLD_TDS = True
m, p = train.learn_task("tds_section", rows[:3], items3, "v"); train.LAW_COLD_TDS = False
assert [(r, l) for r, l, c, _ in p] == [("x1", "194C"), ("x2", "194I")] and all(c <= 0.979 for _, _, c, _ in p), p   # (kept, off) no rule shares a word: nothing
# the law never auto-fills, whatever TASK_CAP becomes; an override never raises the model's certainty
train.TASK_CAP = 1.0
m, p = train.learn_task("gst_rate", rows[:5], [("entry:1:1", {"hsn": "04012000", "date": "2026-12-01"})], "v")
assert p and p[0][2] <= 0.979 and p[0][3][0]["p"] <= 0.979, p
train.TASK_CAP = 0.979
g, n = train.law_guard([("r", "12", 0.30, [{"ledger": "12", "p": 0.30}])], [("r", {"hsn": "0401", "date": "2026-12-01"})], L)
assert n == 1 and g[0][1] == "5" and g[0][2] <= 0.30 and g[0][3][0]["p"] <= 0.30 and g[0][3][0]["law_override"], g
# 4. the legal guard: the client's model learnt 12% for its milk (before the cut); on a bill of December 2026 the law says 5%
F = [({"hsn": "0401", "narr": "milk", "party": "Demo Dairy", "date": "2025-0%d-1%d" % (1 + i % 8, i % 10)}, "12", "tally_history", T("2025-01-01"), "m%d" % i) for i in range(30)]
F += [({"hsn": "8471", "narr": "laptop", "party": "Demo IT", "date": "2025-0%d-1%d" % (1 + i % 8, i % 10)}, "18", "tally_history", T("2025-01-01"), "c%d" % i) for i in range(30)]
it = [("entry:9:1", {"hsn": "0401", "narr": "milk", "party": "Demo Dairy", "date": "2026-12-01"}), ("entry:9:2", {"hsn": "8471", "narr": "laptop", "party": "Demo IT", "date": "2026-12-01"})]
m, p = train.learn_task("gst_rate", F, it, "v")
assert m["status"] == "ok" and m["model"]["law_overrides"] == 1 and p == [] and m["predictions"] == 0, m   # shadow: counted, nothing written
train.SUGGEST["gst_rate"] = True
m, p = train.learn_task("gst_rate", F, it, "v"); del train.SUGGEST["gst_rate"]
assert p[0][1] == "5" and p[0][2] <= 0.979 and p[0][3][0]["law_override"] is True and p[0][3][0]["model_said"] == "12" and p[1][1] == "18" and "law_override" not in p[1][3][0], p
# 6. strict matching, as the app's wholeHeading: a rule whose description says "other than X", names several codes, or
# whose heading has a finer rule under it is never "the one rule": no label left out, no cold start, no override
Q = lambda c, item, r, t=None: ("gst", c, item, {"rate_pct": r, "verified": True, "hsn_text": t or c}, D(2025, 9, 22), None)
S = train.Law([Q("0402", "Milk powder, other than in bulk", 5), Q("0403", "Curd", 5, "0403, 0404"), Q("0405", "Butter", 12), Q("04051000", "Butter, table", 5),
               Q("0406", "Cheese", 12), ("gst", "0406", "Cheese", {"rate_pct": 5, "verified": True, "hsn_text": "0406"}, D(2026, 1, 1), None)])
assert all(S.gst_rate(h, D(2026, 6, 1)) is None for h in ("04021000", "0402", "0403", "04059000", "04051000", "0406")), [S.gst_rate(h, D(2026, 6, 1)) for h in ("04021000", "0402", "0403", "04059000", "04051000", "0406")]
assert S.gst_rate("0406", D(2025, 10, 1)) is None   # the code's two rules overlap from 01-01-2026: not its only rule on every date
# 7. exemptions (12/2017-CT(R), seed-279: nil:<sac>), reverse charge (rcm:) and any: codes are no GST rate rule; a goods
# nil rate (10/2025-CT(R)) is one
X = train.Law([Q("9982", "Legal services", 18), ("gst", "nil:9982", "12/2017 S.45", {"rate_pct": 0, "verified": True, "hsn_text": "Heading 9982"}, D(2019, 10, 1), None),
               ("gst", "nil:9961", "12/2017 S.11A", {"rate_pct": 0, "verified": True, "hsn_text": "9961"}, D(2017, 11, 15), None), Q("0101", "Live horses", 0),
               ("gst", "rcm:9967", "GTA", {"rcm": True, "verified": True}, D(2017, 7, 1), None), ("gst", "any:12-2017-s-48", "12/2017 S.48 9983", {"rate_pct": 0, "verified": True}, D(2017, 7, 1), None)])
assert X.gst_rate("9982", D(2026, 6, 1)) == 18 and X.gst_rate("9961", D(2026, 6, 1)) is None and X.gst_rate("12201748", D(2026, 6, 1)) is None, (X.gst_rate("9982", D(2026, 6, 1)), X.gst_rate("9961", D(2026, 6, 1)))
assert X.gst_rate("0101", D(2026, 6, 1)) == 0 and len(X.gst) == 2, X.gst
train.LAW = S
F2 = [({**f, "hsn": "0402"}, l, e, t, r) for f, l, e, t, r in F]
it2 = [("entry:9:1", dict(it[0][1], hsn="0402"))]
assert train.law_labels([({"hsn": "04021000", "date": "2025-10-01"}, "12", "tally_history", T("2025-10-01"), "a")], S)[1] == 0
assert train.learn_task("gst_rate", F2[:5], it2, "v")[1] == []                      # no cold start
train.SUGGEST["gst_rate"] = True
m, p = train.learn_task("gst_rate", F2, it2, "v"); del train.SUGGEST["gst_rate"]
assert m["model"]["law_overrides"] == 0 and p[0][1] == "12" and "law_override" not in p[0][3][0], (m, p)   # the model's own rate stands
# 5. tax_rates unreachable (permission denied, no 277): rolled back, the built-in slabs, no law, every label kept
class Cur:
    class connection:
        rolled = False
        @classmethod
        def rollback(c): c.rolled = True
    def execute(self, q, *a):
        if "from public.tax_rates" in q: raise Exception("permission denied for table tax_rates")
    def fetchone(self): return (True,)
law = train.read_law(Cur())
assert not law.ok and Cur.connection.rolled and "unreachable" in law.status and law.slabs(D(2026, 1, 1)) == train.GST and law.gst_rate("0401", D(2026, 1, 1)) is None
train.LAW = law
assert train.law_labels(rows, law) == (rows, 0) and train.learn_task("gst_rate", rows[:5], it, "v")[1] == []
""".replace("JOBDIR", repr(os.path.dirname(JOB)))], capture_output=True, text=True, timeout=300)
    ok(lw.returncode == 0, "the law (made-up tax_rates): 40%% is a slab; a 12%% label after 22-09-2025 on an HSN whose only rule is 5%% is left out (several or no rule: kept); a cold start gives 5%% at <= 0.979 as model 'law' (TDS cold start off); an override never raises certainty (0.30 stays 0.30), the law's cap is 0.979 even with TASK_CAP 1.0; the client's 12%% is overruled and flagged law_override; an 'other than' heading, several codes or a finer rule never count; tax_rates unreachable falls back to the built-in slabs %s" % lw.stderr[-600:])

    # accuracy and calibration on realistic made-up data (tests/ml_realistic.py: Indian narrations, repeated and new payees,
    # two-ledger payees, nameless cheque deposits, 1% booked wrong): top-1 on the last 20% by date, and the >= 98% bucket
    # (calibrated on earlier lines only) really >= 98% right, for every client
    acc = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-W", "ignore", "-c", """
import sys, json; sys.path.insert(0, %r); sys.path.insert(0, %r); import train, ml_realistic as R
print(json.dumps({k: (lambda m: [m["holdout"], m["all_top1"], m["all_top3"], m["at98"]["coverage"], m["at98"]["accuracy"]])(R.measure(train, v)) for k, v in R.clients().items()}))
""" % (os.path.dirname(JOB), HERE)], capture_output=True, text=True, timeout=900)
    res = json.loads(acc.stdout) if acc.returncode == 0 else {}
    H = sum(v[0] for v in res.values()) or 1
    t1, n98 = sum(v[0] * v[1] for v in res.values()) / H, sum(v[0] * v[3] for v in res.values())
    a98 = sum(v[0] * v[3] * (v[4] or 0) for v in res.values()) / (n98 or 1)
    ok(len(res) == 6 and t1 >= 0.82 and n98 / H >= 0.5 and a98 >= 0.98 and all(v[4] is None or v[4] >= 0.98 for v in res.values()),
       "realistic data, 6 clients: top-1 %.1f%%, %.1f%% of lines at >= 98%% and %.1f%% right there; every client's >= 98%% bucket >= 98%% right (%s) %s"
       % (t1 * 100, n98 / H * 100, a98 * 100, {k.split()[0]: ["%.3f" % x if isinstance(x, float) else x for x in v] for k, v in res.items()}, acc.stderr[-300:]))

    # migration 252: each client's own past Tally bank entries as examples (made-up books; firm B's book holds the same client id)
    db.sql("""drop trigger fail_b on ml_predictions;
      alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists origin text, add column if not exists source text, add column if not exists fincom_id text;
      alter table tally_ledgers add column if not exists deleted_at timestamptz;""")
    r0 = db.rows("select count(*) n from ml_runs")
    for _ in range(2): db.sql(open(M252).read())
    ok(True, "252 twice (idempotent)")
    pv = db.rows("""select r, has_function_privilege(r, 'public.ml_tally_history_rows(uuid,text)', 'execute') h, has_function_privilege(r, 'public.ml_tally_history_clients()', 'execute') c
                    from unnest(array['anon', 'authenticated', 'ml_worker', 'service_role']) r""")
    ok([x["h"] + x["c"] for x in pv] == ["ff", "ff", "tt", "tt"], "252 under Supabase's default privileges: only ml_worker and service_role run it (%s)" % pv)
    TA, TB, TD = "aaaaaaaa-0000-0000-0000-00000000000a", "bbbbbbbb-0000-0000-0000-00000000000b", "dddddddd-0000-0000-0000-00000000000d"
    db.sql("""insert into clients (id, firm_id) values ('cT', '%s'), ('cT', '%s'), ('cGone', '%s');
      update clients set deleted = true where id = 'cGone';
      insert into tally_books (book_id, firm_id, client_id) values ('%s', '%s', 'cT'), ('%s', '%s', 'cT'), ('%s', '%s', 'cGone');""" % (FA, FB, FA, TA, FA, TB, FB, TD, FA))
    led = [("HDFC Bank", "Bank Accounts", "{Bank Accounts,Current Assets}"), ("Demo OD", "Demo OD Group", "{Demo OD Group,Bank OD A/c,Loans (Liability)}"),
           ("Office Rent", "Indirect Expenses", "{Indirect Expenses}"), ("Staff Salary", "Indirect Expenses", "{Indirect Expenses}"), ("Electricity Charges", "Indirect Expenses", "{Indirect Expenses}"),
           ("Demo Buyer", "Sundry Debtors", "{Sundry Debtors,Current Assets}"), ("TDS On Rent", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"),
           ("Unknown Receipts", "Suspense A/c", "{Suspense A/c}"), ("Old Ledger", "Indirect Expenses", "{Indirect Expenses}")]
    db.sql("insert into tally_ledgers (book_id, firm_id, name, parent, chain) values " + ",".join("('%s', '%s', %s, %s, %s)" % (b, f, q(n), q(p), q(c)) for b, f in ((TA, FA), (TD, FA)) for n, p, c in led)
           + ",('%s', '%s', 'HDFC Bank', 'Bank Accounts', '{Bank Accounts}'), ('%s', '%s', 'Freight Inward B', 'Direct Expenses', '{Direct Expenses}')" % (TB, FB, TB, FB))
    db.sql("update tally_ledgers set deleted_at = now() where name = 'Old Ledger'")
    V, L = [], []
    def vch(book, firm, g, vt, narr, lines, **k):   # lines: (ledger, amount); amount > 0 is credit, as in tally_lines
        V.append(dict(dict(book_id=book, firm_id=firm, guid=g, day="2026-%02d-%02d" % (4 + len(V) % 8, 1 + len(V) % 28), vtype=vt, party="", narration=narr, cancelled=False, optional=False), **k))
        L.extend((book, firm, g, V[-1]["day"], l, a) for l, a in lines)
    kinds = [("Payment", "NEFT RENT DEMO LANDLORD %d", "Office Rent", 1), ("Payment", "SALARY STAFF MONTH %d", "Staff Salary", 1),
             ("Payment", "ELEC BILL DEMOPOWER %d", "Electricity Charges", 1), ("Receipt", "NEFT FROM DEMO BUYER %d", "Demo Buyer", -1)]
    for i in range(200):
        vt, n, l, s = kinds[i % 4]; amt = rnd.choice([5000, 12000, 30000])
        if l == "Office Rent":   # rent with TDS: the contra is the larger debit (rent), never the TDS
            vch(TA, FA, "g%d" % i, vt, n % i, [("Office Rent", -amt), ("TDS On Rent", amt // 10), ("HDFC Bank", amt - amt // 10)])
        else:
            vch(TA, FA, "g%d" % i, vt, n % i, [(l, -s * amt), ("HDFC Bank", s * amt)])
    vch(TA, FA, "tr1", "Contra", "TRANSFER TO OD", [("HDFC Bank", 7000), ("Demo OD", -7000)])   # both bank lines, each the other's contra
    for i, k in enumerate([dict(cancelled=True), dict(optional=True), dict(deleted_at="2026-12-01"), dict(origin="fincom"), dict(source="fincom"), dict(fincom_id="F1")]):
        vch(TA, FA, "x%d" % i, "Payment", "SALARY STAFF LEFT OUT", [("Staff Salary", -100), ("HDFC Bank", 100)], **k)
    vch(TA, FA, "s1", "Receipt", "UNKNOWN CREDIT", [("Unknown Receipts", 900), ("HDFC Bank", -900)])
    vch(TA, FA, "o1", "Payment", "OLD LEDGER", [("Old Ledger", -50), ("HDFC Bank", 50)])
    vch(TA, FA, "j1", "Journal", "NO BANK", [("Office Rent", -10), ("Staff Salary", 10)])
    vch(TB, FB, "b1", "Payment", "FREIGHT B", [("Freight Inward B", -10), ("HDFC Bank", 10)])
    vch(TD, FA, "d1", "Payment", "GONE CLIENT", [("Office Rent", -10), ("HDFC Bank", 10)])
    cols = ["book_id", "firm_id", "guid", "day", "vtype", "party", "narration", "cancelled", "optional", "deleted_at", "origin", "source", "fincom_id"]
    db.sql("insert into tally_vouchers (%s) values " % ",".join(cols) + ",".join("(" + ",".join("null" if v.get(c) is None else q(v[c]) for c in cols) + ")" for v in V))
    db.sql("insert into tally_lines (book_id, firm_id, guid, day, ledger, amount) values " + ",".join("(%s, %s, %s, %s, %s, %s)" % tuple(map(q, x)) for x in L))
    h = db.rows("set role ml_worker; select label, features->>'dir' d, item_ref from ml_tally_history_rows('%s', 'cT')" % FA)
    ok(len(h) == 202 and {x["label"] for x in h} == {"Office Rent", "Staff Salary", "Electricity Charges", "Demo Buyer", "HDFC Bank", "Demo OD"},
       "ml_tally_history_rows: 200 bank lines and both sides of a transfer; never cancelled, optional, deleted, FinCom's own, Suspense, a gone ledger, TDS or a line with no bank (%d)" % len(h))
    ok({(x["label"], x["d"]) for x in h if x["label"] in ("Office Rent", "Demo Buyer")} == {("Office Rent", "out"), ("Demo Buyer", "in")}, "   a bank credit is money out, a bank debit money in")
    ok(db.one("set role ml_worker; select count(*) from ml_tally_history_rows('%s', 'cT') where label = 'Freight Inward B'" % FB) == "1" and not any(x["label"] == "Freight Inward B" for x in h),
       "   strictly per client and firm: firm B's book of the same client id stays firm B's")
    ok(db.one("set role ml_worker; select count(*) from ml_tally_history_rows('%s', 'cGone')" % FA) == "0" and
       db.one("set role ml_worker; select string_agg(x, ',' order by x) from (select client_id || '/' || (firm_id = '%s') x from ml_tally_history_clients()) s" % FA) == "cT/false,cT/true",
       "   a deleted client gives nothing; the client list holds each firm's own")
    try: db.sql("set role ml_worker; select count(*) from tally_vouchers"); ok(False, "worker reads no tally_vouchers")
    except Exception as e: ok("permission denied" in str(e), "ml_worker cannot read tally_vouchers directly (only through 252's functions)")
    db.sql("alter function ml_open_bank_lines(uuid, text) rename to ml_open_bank_lines_slow; alter function ml_open_bank_lines_real(uuid, text) rename to ml_open_bank_lines")
    r = job()
    run5 = db.one("select max(id) from ml_runs")
    mt = {(x["firm_id"] == FA, x["client_id"]): x for x in db.rows("select firm_id, client_id, status, examples, all_top1, error from ml_client_metrics where run_id = %s" % run5)}
    t = mt.get((True, "cT")) or {}
    ok(t.get("status") == "ok" and t.get("examples") == "202" and float(t.get("all_top1") or 0) > 0.9,
       "the nightly run trains client T on its Tally history alone: 202 examples, top-1 on the last 20%% above 90%% (%s)" % t)
    ok((mt.get((False, "cT")) or {}).get("status") == "skipped" and (mt.get((False, "cT")) or {}).get("error") == "too few examples (1)", "   firm B's client T is its own: 1 example, skipped")
    ok(db.one("select count(*) from ml_predictions p, jsonb_array_elements(p.top3) x where p.client_id = 'cT' and p.firm_id = '%s' and (x->>'ledger' in ('Freight Inward B', 'Unknown Receipts', 'Old Ledger', 'TDS On Rent') or x->>'ledger' ilike '%%suspense%%')" % FA) == "0"
       and db.one("select count(*) from ml_predictions where client_id = 'cT' and firm_id = '%s'" % FA) != "0",
       "   its suggestions (shadow mode, top 3 included) never hold firm B's, a Suspense, a gone or a never-contra ledger")
    ok(mt.get((True, "cA"), {}).get("status") == "ok" and mt.get((True, "cA"), {}).get("examples") == db.one("select count(*) from ml_training_rows where client_id = 'cA'"),
       "   a client with no Tally book learns from ml_training_rows as before")
    at = json.loads(db.one("select model->'at98' from ml_client_metrics where run_id = %s and client_id = 'cA'" % run5) or "null") or {}
    ok(set(at) >= {"n", "coverage", "accuracy", "calibrated"} and at["calibrated"], "ml_client_metrics.model holds at98: the last 20%%'s coverage and accuracy at a calibrated 98%% (%s)" % at)
    MR = open(os.path.join(ROOT, "server", "ml-nightly", "morning-report.sql")).read().split("\n-- section:")
    MR = [MR[0].split("\ncommit;")[0]] + [x.split("\n", 1)[1].split("\ncommit;")[0] for x in MR[1:]]
    mr = db.rows("set role ml_worker;\n" + MR[0])
    ok(len(mr) == len(mt) and {"top1_pct", "at98_coverage_pct", "at98_accuracy_pct", "open_at98", "why_not_auto"} <= set(mr[0]) and not any("NEFT" in json.dumps(x) or "UPI/" in json.dumps(x) for x in mr),
       "morning-report.sql (read-only, as ml_worker): a row per client of the last run, with why not auto-filled, and no narration (%s)" % (mr[:1],))
    keep = db.rows("select all_top1, threshold98 from ml_client_metrics where run_id = %s and client_id = 'cA'" % run5)[0]
    db.sql("update ml_client_metrics set all_top1 = 0.5, threshold98 = null where run_id = %s and client_id = 'cA'" % run5)
    why = [x["why_not_auto"] for x in db.rows("set role ml_worker;\n" + MR[0]) if x["client_id"] == "cA"]
    db.sql("update ml_client_metrics set all_top1 = %s, threshold98 = %s where run_id = %s and client_id = 'cA'" % (keep["all_top1"] or "null", keep["threshold98"] or "null", run5))
    ok(why and why[0].startswith("below the app's bar"), "   a client under the app's bar (top-1 50%%, not proven): why not auto-filled says so (%s)" % why)

    # memory: a made-up client of 2,000 ledgers and 20,000 lines trains in a child process held to 600 MB more address
    # space (or is skipped as too large); a client raising MemoryError fails alone, the run goes on and its row is closed
    big = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-c", """
import sys, random, datetime
sys.path.insert(0, %r); import train
rnd = random.Random(3); rows = []
for i in range(20000):
    q = rnd.randrange(2000)
    f = {"narr": "NEFT/VENDOR%%d %%s/%%d" %% (q, rnd.choice(["traders", "rent", "gst"]), rnd.randrange(10**9)), "amt": rnd.randrange(100, 10**6), "dir": "out", "key": "upi:v%%d" %% q}
    rows.append((f, "Ledger %%d" %% q, "confirm", datetime.datetime(2026, 4, 1) + datetime.timedelta(minutes=i), "r%%d" %% i))
m, l, p = train.run_child(train.learn, (None, rows, [], "v"), 600, 600)
print(m["status"], m.get("error"), m["peak_mb"], m.get("all_top1"))
""" % os.path.dirname(JOB)], capture_output=True, text=True, timeout=900)
    bo = big.stdout.split()
    ok(big.returncode == 0 and (bo[0] == "ok" or "too large tonight" in big.stdout) and int(bo[-2]) < 600,
       "2,000 ledgers, 20,000 lines under a 600 MB limit: %s %s" % (big.stdout.strip(), big.stderr[-300:]))
    seed(examples(FA, "cMem", LA, 40, prefix="mem"))
    mem = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-c", """
import sys; sys.path.insert(0, %r); import train
real = train.learn
def learn(prev, rows, lines, version, *books):
    if any(str(r[4]).startswith("mem-") for r in rows): raise MemoryError("demo: out of memory")
    return real(prev, rows, lines, version, *books)
train.learn = learn
sys.exit(train.main([]))
""" % os.path.dirname(JOB)], capture_output=True, text=True, timeout=900, env=dict(os.environ, FINCOM_ML_DSN="postgresql://ml_worker:demo@127.0.0.1:%d/postgres" % db.port))
    run6 = db.one("select max(id) from ml_runs")
    st = {x["client_id"]: x for x in db.rows("select client_id, status, error from ml_client_metrics where run_id = %s" % run6)}
    ok(st.get("cMem", {}).get("status") == "failed" and "MemoryError" in st["cMem"]["error"] and st.get("cA", {}).get("status") == "ok" and len(st) > 5,
       "a client raising MemoryError fails alone; the others still run (%s) %s" % ({k: v["status"] for k, v in st.items()}, mem.stderr[-300:]))
    ok(db.rows("select status, finished_at is not null fin from ml_runs where id = %s" % run6) == [{"status": "partial", "fin": "t"}] and mem.returncode == 1,
       "   the run's summary row is written: partial, finished")
    ok("MemoryMax=1500M" in open(os.path.join(ROOT, "server", "ml-nightly", "install.sh")).read(), "the installer caps the service at MemoryMax=1500M")

    # used_autofill counts only suggestions at >= 98%, whatever threshold98 a run stored (an old run's could be lower)
    db.sql("update ml_client_metrics set threshold98 = 0.5 where client_id = 'cA'; update ml_predictions set certainty = 0.9 where client_id = 'cA'")
    seed([(FA, "cA", x, "confirm", "Office Rent", False, {"narr": "x", "dir": "out"}, "2027-01-01") for x in db.rows("select item_ref from ml_predictions where client_id = 'cA' limit 3")[0].values()])
    db.sql("update ml_examples set decided_at = now() + interval '1 hour' where decided_at::date = '2027-01-01'")
    ua = subprocess.run([os.environ.get("FINCOM_ML_PY") or sys.executable, "-c", """
import sys; sys.path.insert(0, %r); import train
c = train.connect(%r, True); print(train.read_client(c.cursor(), %r, "cA")[1])
""" % (os.path.dirname(JOB), "postgresql://ml_worker:demo@127.0.0.1:%d/postgres" % db.port, FA)], capture_output=True, text=True, timeout=120)
    uv = eval(ua.stdout.strip() or "{}")
    ok(uv.get("used_lines", 0) >= 1 and uv.get("used_autofill") == 0, "used_autofill counts only suggestions at >= 98%%, not at a stored threshold98 of 0.5 (%s) %s" % (uv, ua.stderr[-300:]))

    # migration 256: every other task, from each client's own books (made-up books covering every task; firm B's small book
    # of the same client id: too few examples there, skipped with the reason), into its own tables
    import re, ml_books_fixture as FX
    M256 = os.path.join(ROOT, "server", "tally-cloud", "migration-256-ml-all-tasks.sql")
    db.sql(FX.SCHEMA); db.sql(open(M256).read())
    BA, BB = "aaaaaaaa-0000-0000-0000-0000000000a1", "bbbbbbbb-0000-0000-0000-0000000000b1"
    db.sql("""insert into clients (id, firm_id) values ('cAll', '%s'), ('cAll', '%s');
      insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'cAll', '2026-04-01'), ('%s', '%s', 'cAll', '2026-04-01');""" % (FA, FB, BA, FA, BB, FB))
    FX.seed(db, FA, "cAll", BA, 60, tag=" A"); FX.seed(db, FB, "cAll", BB, 8, tag=" B"); FX.open_items(db, FA, "cAll")
    bank_before = db.rows("select item_ref, ledger from ml_predictions where client_id = 'cB' order by 1")   # (cB: its examples never change from here)
    r = job("--dry-run")
    rep = json.JSONDecoder().raw_decode(r.stdout[r.stdout.index('{\n "status"'):])[0] if '{\n "status"' in r.stdout else {"clients": []}
    ok(r.returncode == 0 and {x.get("task") for x in rep["clients"] if x["client"] == "cAll"} >= set(FX.TASKS), "256: the dry run reports every task for each client %s" % r.stderr[-300:])
    ok(db.one("select (select count(*) from ml_task_metrics) + (select count(*) from ml_task_predictions)") == "0", "   and writes nothing")
    r = job()
    run7 = db.one("select max(id) from ml_runs")
    mt = {(x["firm_id"] == FA, x["task"]): x for x in db.rows("select firm_id, task, status, error, suggest, examples, holdout, all_top1, all_top3, coverage98, threshold98, predictions from ml_task_metrics where run_id = %s and client_id = 'cAll'" % run7)}
    trained = {t: (mt.get((True, t)) or {}).get("status") for t in FX.TASKS}
    ok(r.returncode == 0 and all(v == "ok" for v in trained.values()), "every task trained for client All, one ml_task_metrics row per task (%s) %s" % (trained, r.stderr[-300:]))
    ON = {"purchase_ledger", "sales_ledger"}
    ok(all(float(mt[(True, t)]["all_top1"] or 0) > 0.6 and mt[(True, t)]["all_top3"] != "" for t in FX.TASKS if t != "gstr2b_match")
       and all((mt[(True, t)]["suggest"] == "t") == (t in ON) for t in FX.TASKS)
       and all(mt[(True, t)]["coverage98"] == "" and mt[(True, t)]["threshold98"] == "" for t in FX.TASKS),
       "   with its top-1 and top-3 (measured on Tally history); no threshold98 or coverage98 for any task (%s)" % {t: (mt[(True, t)]["suggest"], mt[(True, t)]["all_top1"], mt[(True, t)]["coverage98"]) for t in FX.TASKS})
    want = FX.expected(60)
    ok(all(int(mt[(True, t)]["examples"]) == want[t] for t in FX.TASKS), "   on the client's own history rows (%s)" % {t: mt[(True, t)]["examples"] for t in FX.TASKS})
    sk = {t: ((mt.get((False, t)) or {}).get("status"), (mt.get((False, t)) or {}).get("error")) for t in FX.TASKS}
    ok(all(st == "skipped" and e.startswith("too few examples") for t, (st, e) in sk.items() if FX.expected(8)[t] < 30) and sk["schedule3"][0] == "ok",
       "firm B's client All: the tasks with under 30 examples skipped with the reason, schedule3 (%d ledgers) trained (%s)" % (FX.expected(8)["schedule3"], sk))
    pr = {x["task"]: x["n"] for x in db.rows("select task, count(*) n from ml_task_predictions where client_id = 'cAll' and firm_id = '%s' group by 1" % FA)}
    ok(pr == {"purchase_ledger": "1", "sales_ledger": "1"}, "suggestions only for the tasks that suggest, where an open item exists: the draft bill, the open invoice (%s)" % pr)
    ok(all(mt[(True, t)]["predictions"] == "0" for t in FX.TASKS if t not in ON) and db.one("select count(*) from ml_task_predictions where task not in ('purchase_ledger', 'sales_ledger')") == "0",
       "   gst_rate, schedule3, payroll_head, tds_section and 2B (suggest off): trained and measured, no suggestion written")
    ok(db.one("select max(greatest(p.certainty, (select max((x->>'p')::real) from jsonb_array_elements(p.top3) x))) <= 0.979 from ml_task_predictions p") == "t"
       and db.one("select bool_and(model->>'measured_on' like 'Tally history%%' and model->>'certainty_cap' = '0.979') from ml_task_metrics where status = 'ok'") == "t",
       "   a task's certainty is capped at 0.979 (never '98% sure' from Tally history alone); its metrics say they were measured on Tally history")
    ok(db.one("select ledger from ml_task_predictions where client_id = 'cAll' and task = 'purchase_ledger' and firm_id = '%s'" % FA) == "Purchase GST 18%"
       and db.one("select ledger from ml_task_predictions where client_id = 'cAll' and task = 'sales_ledger' and firm_id = '%s'" % FA) == "Sales GST 5%",
       "   the draft bill of supplier One: Purchase GST 18%; buyer Two's invoice: Sales GST 5%")
    ok(db.one("select count(*) from ml_task_predictions p, jsonb_array_elements(p.top3) x where p.client_id = 'cAll' and p.firm_id = '%s' and (x->>'ledger' ~* 'suspense|Freight Inward B|Old Expense')" % FA) == "0",
       "   never Suspense, a gone ledger or firm B's (top 3 included)")
    ok(db.rows("select item_ref, ledger from ml_predictions where client_id = 'cB' order by 1") == bank_before and db.one("select count(*) from ml_client_metrics where run_id = %s and client_id = 'cAll'" % run7) == "2"
       and db.one("select count(*) from ml_predictions where client_id = 'cAll'") == "0",
       "the bank's tables keep the bank's only: its suggestions as before, one metrics row a client (no task's)")
    peaks = [int(x) for x in re.findall(r"peak (\d+) MB", r.stdout)]
    ok(peaks and max(peaks) < 1000, "tasks run one after another, each child's peak under the 1000 MB a client may add (max %s MB of %d children)" % (max(peaks or [0]), len(peaks)))

    # migration 257: the shared generic model. Made-up books of four more firms: S1-S3 each book ESIC challans to their own
    # ESI ledger (each named differently), bank charges, SB interest; S1 and S2 alone have ZOOMCAR fuel; S1 alone a
    # landlord's rent; each pays a private vendor (a creditor ledger). S4's client New has ledgers and open bank lines but
    # no history at all.
    M257 = os.path.join(ROOT, "server", "tally-cloud", "migration-257-ml-shared-model.sql")
    for _ in range(2): db.sql(open(M257).read())
    ok(True, "257 twice (idempotent)")
    pv = db.rows("""select r, has_function_privilege(r, 'public.ml_client_heads(uuid,text)', 'execute') h, has_function_privilege(r, 'public.ml_canonical_head(text,text[])', 'execute') c,
                    has_table_privilege(r, 'public.ml_shared_patterns', 'select') s, has_table_privilege(r, 'public.ml_shared_patterns', 'insert') i, has_table_privilege(r, 'public.ml_shared_predictions', 'insert') pi
                    from unnest(array['anon', 'authenticated', 'ml_worker', 'service_role']) r""")
    ok([x["h"] + x["c"] + x["s"] + x["i"] + x["pi"] for x in pv] == ["fffff", "fffff", "tfttt", "tfttt"],
       "257 under Supabase's default privileges: no signed-in user reads the shared patterns; ml_worker writes, only it and service_role map ledgers (%s)" % pv)
    SF = ["5a000000-0000-0000-0000-00000000000%d" % i for i in range(1, 5)]
    SB = ["5b000000-0000-0000-0000-00000000000%d" % i for i in range(1, 5)]
    US4 = "5c000000-0000-0000-0000-000000000004"
    ESI = ["ESIC Payable", "ESI Contribution Payable", "Employees State Insurance Payable"]
    db.sql("insert into firms values " + ",".join("('%s', 'Demo S%d')" % (f, i + 1) for i, f in enumerate(SF)) + "; insert into members values ('%s', '%s', 'Staff S4', 'staff', true)" % (US4, SF[3]))
    db.sql("insert into clients (id, firm_id) values " + ",".join("('cS%d', '%s')" % (i + 1, f) for i, f in enumerate(SF[:3])) + ", ('cNew', '%s')" % SF[3])
    db.sql("insert into tally_books (book_id, firm_id, client_id, from_date) values " + ",".join("('%s', '%s', '%s', '2026-04-01')" % (b, f, "cS%d" % (i + 1) if i < 3 else "cNew") for i, (b, f) in enumerate(zip(SB, SF))))
    sled, sv, sl = [], [], []
    for i in range(3):
        b, f = SB[i], SF[i]
        sled += [(b, f, "Demo Bank S%d" % i, "Bank Accounts", "{Bank Accounts,Current Assets}"), (b, f, ESI[i], "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"),
                 (b, f, "Bank Charges", "Indirect Expenses", "{Indirect Expenses}"), (b, f, "Interest on SB", "Indirect Incomes", "{Indirect Incomes}"),
                 (b, f, "Rameshwar Vendor S%d" % i, "Sundry Creditors", "{Sundry Creditors,Current Liabilities}")]
        kinds = [("Payment", "ESIC CHALLAN %d", ESI[i], 1), ("Payment", "BANK CHARGES SMS ALERT %d", "Bank Charges", 1), ("Receipt", "SB INTEREST CREDIT %d", "Interest on SB", -1),
                 ("Payment", "NEFT RAMESHWAR PAYMENT %d", "Rameshwar Vendor S%d" % i, 1)]
        if i < 2:
            sled.append((b, f, ["Fuel Expenses", "Petrol"][i], "Indirect Expenses", "{Indirect Expenses}")); kinds.append(("Payment", "ZOOMCAR TRIP %d", ["Fuel Expenses", "Petrol"][i], 1))
        if i == 0:
            sled.append((b, f, "Office Rent", "Indirect Expenses", "{Indirect Expenses}")); kinds.append(("Payment", "DEMOLANDLORD RENT %d", "Office Rent", 1))
        for j in range(12 * len(kinds)):
            vt, n, l, sg = kinds[j % len(kinds)]
            g, day = "s%d-%d" % (i, j), "2026-%02d-%02d" % (4 + j % 8, 1 + j % 28)
            sv.append((b, f, g, day, vt, n % (100000 + j)))
            sl += [(b, f, g, day, l, -sg * 1000), (b, f, g, day, "Demo Bank S%d" % i, sg * 1000)]
    sled += [(SB[3], SF[3], "Axis Current", "Bank Accounts", "{Bank Accounts,Current Assets}"), (SB[3], SF[3], "ESIC Contribution", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"),
             (SB[3], SF[3], "HDFC Bank Charges", "Indirect Expenses", "{Indirect Expenses}"), (SB[3], SF[3], "Demo New Vendor", "Sundry Creditors", "{Sundry Creditors}")]
    db.sql("insert into tally_ledgers (book_id, firm_id, name, parent, chain) values " + ",".join("(%s)" % ",".join(map(q, x)) for x in sled))
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, narration, party, cancelled, optional) values " + ",".join("(%s, '', false, false)" % ",".join(map(q, x)) for x in sv))
    db.sql("insert into tally_lines (book_id, firm_id, guid, day, ledger, amount) values " + ",".join("(%s)" % ",".join(map(q, x)) for x in sl))
    nrows = [{"id": str(k), "fp": "new-%d" % k, "state": "attention", "narr": n, "debit": d, "credit": c, "date": "2026-12-10", "dec": {}} for k, (n, d, c) in enumerate(
        [("ESIC CHALLAN 99887766", 4100, 0), ("BANK CHARGES SMS ALERT Q3", 59, 0), ("SB INTEREST CREDIT 2026", 0, 812), ("ZOOMCAR TRIP 4411", 900, 0), ("UPI/RAMESHWAR/1234/okaxis", 500, 0)])]
    db.sql("insert into records values ('%s', 'bank_rows', 'cNew:st1:0', 'cNew', %s::jsonb, false)" % (SF[3], q(json.dumps({"rows": nrows}))))
    hd = {x["ledger"]: x["head"] for x in db.rows("set role ml_worker; select ledger, head from ml_client_heads('%s', 'cNew')" % SF[3])}
    ok(hd == {"Axis Current": "", "ESIC Contribution": "ESI Payable", "HDFC Bank Charges": "Bank Charges", "Demo New Vendor": ""}, "ml_client_heads: a client's ledgers with their kind, by Tally group and name (%s)" % hd)
    db.sql("insert into records values ('%s', 'bank_rows', 'cNew:st0:9', 'cNew', %s::jsonb, false)" % (SF[3], q(json.dumps({"rows": [
        {"id": "a", "fp": "lk-1", "state": "sent", "ledger": "ESIC Contribution", "billId": "B1"}, {"id": "b", "fp": "lk-2", "state": "sent", "ledger": "HDFC Bank Charges", "postVerified": True},
        {"id": "c", "fp": "lk-3", "state": "sent", "ledger": "Demo New Vendor", "salesIds": ["S1"]}, {"id": "d", "fp": "lk-4", "state": "sent", "ledger": "Demo New Vendor", "tdsAtPay": "120"},
        {"id": "e", "fp": "lk-5", "state": "ready", "ledger": "Demo New Vendor", "billId": None, "tdsAtPay": 0}]}))))
    lk = {x["item_ref"]: (x["ledger"], x["link"]) for x in db.rows("set role ml_worker; select * from ml_bank_line_links('%s', 'cNew')" % SF[3])}
    ok(lk == {"lk-1": ("ESIC Contribution", "bill"), "lk-2": ("HDFC Bank Charges", "tally"), "lk-3": ("Demo New Vendor", "invoice"), "lk-4": ("Demo New Vendor", "tds")},
       "257 ml_bank_line_links: lines linked to a bill, an invoice, a TDS payment, or confirmed by Tally's read-back; none without (%s)" % lk)
    pv = db.rows("select r, has_function_privilege(r, 'public.ml_bank_line_links(uuid,text)', 'execute') x from unnest(array['anon', 'authenticated', 'ml_worker', 'service_role']) r")
    ok([x["x"] for x in pv] == ["f", "f", "t", "t"], "   only ml_worker and service_role run it (%s)" % pv)
    pk = db.rows("set role ml_worker; select ledger, parking from ml_client_heads('%s', 'cT') where parking" % FA)
    ok([x["ledger"] for x in pk] == ["Unknown Receipts"], "257 ml_client_heads: the ledgers under Suspense A/c are parking (%s)" % pk)
    CH = [("ESIC Payable", "{Duties & Taxes}", "ESI Payable"), ("Employee PF", "{Duties & Taxes}", "PF Payable"), ("EPF Payable", "{Current Liabilities}", "PF Payable"),
          ("TDS 194C Payable", "{Duties & Taxes}", "TDS Payable"), ("Professional Tax", "{Duties & Taxes}", "PT Payable"), ("GST Electronic Cash Ledger", "{Duties & Taxes}", "GST Cash Ledger"),
          ("Salary Payable", "{Current Liabilities}", "Salary Payable"), ("Staff Reimbursement", "{Current Liabilities}", "Staff Reimbursement"), ("Office Rent", "{Indirect Expenses}", "Rent"),
          ("House Rent Allowance", "{Indirect Expenses}", ""), ("Electricity Charges", "{Indirect Expenses}", "Electricity"), ("Mobile & Internet", "{Indirect Expenses}", "Telephone/Internet"),
          ("Petrol", "{Indirect Expenses}", "Fuel"), ("Software Subscription", "{Indirect Expenses}", "Software Expenses"), ("Bank Charges", "{Indirect Expenses}", "Bank Charges"),
          ("Interest Received", "{Indirect Incomes}", "Interest Received"), ("HDFC FD 2231", "{Deposits (Asset),Current Assets}", "Fixed Deposit"), ("ESIC Payable", "{Sundry Creditors}", ""),
          ("Interest on Loan", "{Indirect Expenses}", ""), ("TDS Receivable", "{Loans & Advances (Asset),Current Assets}", ""), ("ESI Suspense", "{Suspense A/c}", "")]
    got = [db.one("select coalesce(ml_canonical_head(%s, %s), '')" % (q(n), q(g))) or "" for n, g, _ in CH]
    ok(got == [h for _, _, h in CH], "ml_canonical_head: group plus name words; a name in the wrong group, HRA, an expense's interest, Suspense: none (%s)" % [(n, x) for (n, _, h), x in zip(CH, got) if x != h])

    r = job("--dry-run")
    ok(r.returncode == 0 and '"task": "shared"' in r.stdout and db.one("select (select count(*) from ml_shared_patterns) + (select count(*) from ml_shared_predictions)") == "0",
       "257: the dry run reports the shared model and writes nothing %s" % r.stderr[-300:])
    r = job()
    ok(r.returncode == 0 and "shared model:" in r.stdout, "the nightly run with the shared model %s" % (r.stderr[-300:] or r.stdout[-300:]))
    pt = db.rows("select token, dir, head, clients, lines, share, vtype from ml_shared_patterns order by token, dir, head")
    tk = {(x["token"], x["dir"], x["head"]): x for x in pt}
    ok(int(tk.get(("esic", "out", "ESI Payable"), {}).get("clients") or 0) >= 3 and ("esic challan", "out", "ESI Payable") in tk and ("charges", "out", "Bank Charges") in tk
       and ("interest", "in", "Interest Received") in tk and tk[("esic", "out", "ESI Payable")]["vtype"] == "Payment" and tk[("interest", "in", "Interest Received")]["vtype"] == "Receipt",
       "patterns 3+ clients support are learnt (ESIC -> ESI Payable, charges -> Bank Charges, interest -> Interest Received; with their voucher type)")
    ok(not any(t[0] in ("zoomcar", "zoomcar trip", "demolandlord") or t[2] == "Fuel" for t in tk), "a pattern of 1 or 2 clients is not (ZOOMCAR fuel in two, a landlord in one)")
    cols = [x["column_name"] for x in db.rows("select column_name from information_schema.columns where table_schema = 'public' and table_name = 'ml_shared_patterns'")]
    lw = set()
    for x in db.rows("select name from tally_ledgers"): lw |= set(re.findall(r"[a-z]+", x["name"].lower()))
    import importlib.util
    spec = importlib.util.spec_from_file_location("trainmod", JOB); TR = importlib.util.module_from_spec(spec); spec.loader.exec_module(TR)
    bad = [x["token"] for x in pt if re.search(r"\d", x["token"]) or set(x["token"].split()) & (lw - TR.GENERIC)]
    ok(pt and not any(re.search(r"^(firm|client)_|ledger|amt|amount|party|item", c) for c in cols) and not bad and "rameshwar" not in " ".join(tk and [t[0] for t in tk]),
       "no client data in the shared table: no firm or client id, ledger, amount or party column (a count of clients only); no number; no word of any client's own ledger names but the heads' generic ones (%s; %s)" % (cols, bad))
    # every pattern traced back, independently of the job: the firms whose own books hold a line of that direction, booked to a
    # ledger of that head, whose narration has the token's words, side by side
    tr = db.rows("""select p.token, p.dir, p.head, p.clients, (select count(distinct (c.firm_id, c.client_id)) from (select distinct b.firm_id, b.client_id from tally_books b) c,
                      lateral ml_tally_history_rows(c.firm_id, c.client_id) h join lateral ml_client_heads(c.firm_id, c.client_id) m on m.ledger = h.label
                     where m.head = p.head and h.features->>'dir' = p.dir and lower(h.features->>'narr') ~ ('\\m' || p.token || '\\M')) as traced from ml_shared_patterns p""")
    ok(tr and all(int(x["traced"]) >= 3 and int(x["clients"]) >= 3 for x in tr), "no pattern can be traced to a client: each of the %d has 3+ clients behind it, recounted from the books (%s)"
       % (len(tr), [x for x in tr if int(x["traced"]) < 3][:3]))
    try: db.sql("insert into ml_shared_patterns (token, dir, head, clients, lines, share, model_version) values ('esic', 'in', 'ESI Payable', 2, 5, 0.5, 'v')"); ok(False, "2 clients refused")
    except Exception as e: ok("check" in str(e), "the table itself refuses a pattern of fewer than 3 clients, or a token with a number")
    sp = {x["item_ref"]: x for x in db.rows("select item_ref, ledger, head, certainty from ml_shared_predictions where client_id = 'cNew' and firm_id = '%s'" % SF[3])}
    ok(db.one("select status from ml_client_metrics where client_id = 'cNew' order by run_id desc limit 1") == "skipped"
       and {k: (v["ledger"], v["head"]) for k, v in sp.items() if k in ("new-0", "new-1")} == {"new-0": ("ESIC Contribution", "ESI Payable"), "new-1": ("HDFC Bank Charges", "Bank Charges")}
       and all(float(v["certainty"]) <= 0.979 for v in sp.values()),
       "a new client with no history: common-pattern suggestions mapped to its OWN ledgers, at most 97.9%% (%s)" % sp)
    ok(set(sp) == {"new-0", "new-1"}, "   none where it has no ledger of that kind (SB interest), none from a 2-firm pattern or a private name (%s)" % sorted(sp))
    ok(db.one("select count(*) from ml_shared_predictions p join ml_client_heads(p.firm_id, p.client_id) m on m.ledger = p.ledger and m.head = p.head") == db.one("select count(*) from ml_shared_predictions"),
       "   every shared suggestion is a ledger of the client's own books, of the head predicted")
    seen = lambda uid, t: db.one("set role authenticated; select count(*) from %s" % t, uid)
    ok(seen(US4, "ml_shared_predictions") == str(len(sp)) and seen(UA, "ml_shared_predictions") == db.one("select count(*) from ml_shared_predictions where firm_id = '%s'" % FA),
       "RLS: each firm reads its own shared suggestions only")
    try: seen(UA, "ml_shared_patterns"); ok(False, "a signed-in user reads the shared patterns")
    except Exception as e: ok("permission denied" in str(e), "   and no signed-in user reads the shared patterns (ml_worker and service_role only)")
    sm = [int(x) for x in re.findall(r"shared model: .* peak (\d+) MB", r.stdout)]
    ok(sm and sm[0] < 1500, "the shared model's pass stays inside the unit's 1500 MB (peak %s MB)" % sm)
    ok(db.one("select count(*) from ml_predictions where client_id = 'cNew'") == "0" and db.rows("select item_ref, ledger from ml_predictions where client_id = 'cB' order by 1") == bank_before,
       "the bank model's own tables are untouched by it")
    # the morning report counts the people's decisions on common-pattern suggestions (suggested_by 'shared')
    seed([(SF[3], "cNew", "new-0", "confirm", "ESIC Contribution", False, {"narr": "ESIC CHALLAN 99887766", "dir": "out"}, "2026-12-11")])
    db.sql("update ml_examples set suggested = 'ESIC Contribution', suggested_by = 'shared', decided_at = now() where item_ref = 'new-0'")
    job()
    MR = open(os.path.join(ROOT, "server", "ml-nightly", "morning-report.sql")).read().split("\n-- section:")
    MR = [MR[0].split("\ncommit;")[0]] + [x.split("\n", 1)[1].split("\ncommit;")[0] for x in MR[1:]]
    mr = {x["client_id"]: x for x in db.rows("set role ml_worker;\n" + MR[0])}
    ok(mr.get("cNew", {}).get("shared_accepted") == "1" and mr["cNew"]["shared_changed"] == "0", "morning-report.sql: common-pattern suggestions taken (1) and changed (0) (%s)" % mr.get("cNew"))
    ab = mr.get("cA", {})
    lb = json.loads(db.one("select model->'labels' from ml_client_metrics where client_id = 'cA' and run_id = (select max(id) from ml_runs)") or "null")
    ok(lb and set(lb) >= {"dropped_bad", "dropped_older", "merged", "weighted"}, "model->'labels': examples dropped, merged and weighted per client (%s)" % lb)
    ok(ab.get("served_model") == "linear" and "linear: top-1" in (ab.get("models") or "") and "trees: top-1" in ab["models"] and "meaning:" in ab["models"],
       "morning report: the three models side by side and the one served (%s; %s)" % (ab.get("served_model"), ab.get("models")))
    ok(ab.get("ab_old_top1_pct") not in (None, "") and ab.get("ab_new_top1_pct") not in (None, ""), "morning report: the cleaning's A/B, old and new top-1 on the same holdout (%s / %s)" % (ab.get("ab_old_top1_pct"), ab.get("ab_new_top1_pct")))
    sh = db.rows("set role ml_worker;\nbegin read only;\n" + MR[2])
    ok(len(sh) == 1 and sh[0]["status"] == "ok" and sh[0]["cold_clients"] != "" and sh[0]["precision_pct"] != "",
       "morning report, shared model: holdout precision %s%%, coverage %s%%, cold start %s of %s too-few-examples clients served" % tuple(sh[0][k] for k in ("precision_pct", "coverage_pct", "cold_served", "cold_clients")) if sh else sh)
    ok(sh and int(sh[0]["cold_served"]) >= 1, "   the new client with no history (too few examples) is among those served")

    # automatic rollback: client A's last good model said 100% top-1, so tonight's (lower by more than 3 points) is rolled back
    pred_before = db.rows("select item_ref, ledger, run_id from ml_predictions where client_id = 'cA' order by 1")
    lastok = db.one("select max(run_id) from ml_client_metrics where client_id = 'cA' and status = 'ok'")
    db.sql("update ml_client_metrics set model = jsonb_set(jsonb_set(model, '{all_top1}', '1.0'), '{served,all_top1}', '1.0') where client_id = 'cA' and run_id = %s" % lastok)
    for night in range(4):
        db.sql("update ml_runs set started_at = started_at - interval '1 day'")   # each run its own night (streak counts nights)
        job()
        rb = db.rows("select status, error from ml_client_metrics where client_id = 'cA' and run_id = (select max(id) from ml_runs)")[0]
        if night < 3:
            ok(rb["status"] == "rolled_back" and "top-1 fell from 100.0%" in rb["error"] and db.rows("select item_ref, ledger, run_id from ml_predictions where client_id = 'cA' order by 1") == pred_before,
               "rollback night %d: 'rolled_back' with the reason (%s); the last good model's suggestions stay untouched" % (night + 1, rb["error"]))
        else:
            ok(rb["status"] == "ok" and db.rows("select item_ref, ledger, run_id from ml_predictions where client_id = 'cA' order by 1") != pred_before,
               "   never a 4th night in a row: then tonight's model is kept (%s)" % rb)
    db.sql("update ml_client_metrics set status = 'rolled_back', error = 'rolled back: demo' where client_id = 'cA' and run_id = (select max(id) from ml_runs)")
    db.sql("update ml_task_metrics set status = 'rolled_back', error = 'rolled back: demo task' where run_id = (select max(id) from ml_runs) and client_id = 'cT'")
    rs = db.rows("set role ml_worker;\nbegin read only;\n" + MR[1])
    whole = db._psql(["-f", os.path.join(ROOT, "server", "ml-nightly", "morning-report.sql")])
    ok("rolled back" in whole and "cold_served" in whole, "morning-report.sql runs whole with psql -f (all sections, 257 in place)")
    ok(any(x["model"] == "client" and x["client_id"] == "cA" for x in rs) and any(x["model"] == "task" for x in rs), "morning report, rolled back: client and task models with why (%s)" % rs[:3])

    # the law in the nightly run: made-up tax_rates rules (271's table, its RLS on) for the fixture's HSNs: 8471 18%; 1006
    # 12% from 01-09-2026 (made up: so client All's 5% labels from then on are against it); rules not verified, undone or
    # superseded never count. Before 277 ml_worker cannot read tax_rates: the run goes on with the built-in slabs
    M277 = os.path.join(ROOT, "server", "ml-nightly", "migration-277-ml-tax-rates.sql")
    db.sql(open(M277).read())   # 271 not run yet: a notice, nothing changed
    db.sql("""create table tax_rates (id bigint generated by default as identity primary key, area text not null, code text not null, item text not null,
        value jsonb not null default '{}', effective_from date not null, effective_to date, status text not null default 'active', created_by text not null default 'seed');
      alter table tax_rates enable row level security;
      insert into tax_rates (area, code, item, value, effective_from, effective_to, status) values
        ('gst', '8471', 'Computers', '{"rate_pct": 18, "verified": true, "hsn_text": "8471"}', '2025-09-22', null, 'active'),
        ('gst', '8471', 'Computers (a secondary source)', '{"rate_pct": 28, "verified": false}', '2025-09-22', null, 'active'),
        ('gst', '8471', 'Computers (undone)', '{"rate_pct": 40, "verified": true}', '2025-09-22', null, 'undone'),
        ('gst', '1006', 'Rice (made up)', '{"rate_pct": 5, "verified": true, "hsn_text": "1006"}', '2025-09-22', '2026-08-31', 'superseded'),
        ('gst', '1006', 'Rice (made-up rise)', '{"rate_pct": 12, "verified": true, "hsn_text": "1006"}', '2026-09-01', null, 'active');""")
    r = job("--dry-run")
    ok(r.returncode == 0 and "tax_rates not read" in r.stdout and "built-in GST slabs" in r.stdout, "before 277: ml_worker cannot read tax_rates; the run goes on with the built-in slabs and no law %s" % (r.stderr[-300:] or r.stdout[-300:]))
    for _ in range(2): db.sql(open(M277).read())
    ok(db.one("select has_table_privilege('ml_worker', 'public.tax_rates', 'select')::text || has_table_privilege('ml_worker', 'public.tax_rates', 'insert')::text") == "truefalse"
       and db.one("set role ml_worker; select string_agg(code || '=' || (value->>'rate_pct'), ',' order by code) from tax_rates") == "1006=12,8471=18",
       "277 twice (idempotent): ml_worker reads tax_rates, only its verified, active rules, and writes nothing")
    FX.open_items(db, FB, "cAll")   # firm B's client All (too few examples): a draft bill of 8471 and an invoice of 1006
    r = job()
    run8 = db.one("select max(id) from ml_runs")
    lm = {(x["firm_id"] == FA, x["task"]): json.loads(x["model"]) for x in db.rows("select firm_id, task, model from ml_task_metrics where run_id = %s and client_id = 'cAll' and task in ('gst_rate', 'tds_section')" % run8)}
    against = db.one("set role ml_worker; select count(*) from ml_task_history_rows('%s', 'cAll', 'gst_rate') where features->>'hsn' = '1006' and (features->>'date')::date >= '2026-09-01' and label <> '12'" % FA)
    a, b = lm.get((True, "gst_rate"), {}), lm.get((False, "gst_rate"), {})
    ok(r.returncode == 0 and "the law: tax_rates: 2 GST" in r.stdout and int(against) > 0 and a.get("labels_excluded_by_law") == int(against),
       "the nightly run reads the law (2 rules); client All's 5%% labels on 1006 from 01-09-2026 are left out: %s of %s (%s)" % (a.get("labels_excluded_by_law"), against, r.stderr[-300:]))
    ok(a.get("law_overrides") == 1 and db.one("select count(*) from ml_task_predictions where task = 'gst_rate' and firm_id = '%s'" % FA) == "0",
       "   its model's 5%% for the open 1006 invoice contradicts the one rule (12%%): counted in law_overrides (%s), nothing written while gst_rate is in shadow" % a.get("law_overrides"))
    lp = {x["item_ref"]: x for x in db.rows("select item_ref, ledger, certainty, model_version, top3 from ml_task_predictions where task = 'gst_rate' and firm_id = '%s' and client_id = 'cAll'" % FB)}
    ok(b.get("served_model") == "law" and b.get("cold_start_served") == 2 and {k: (v["ledger"], v["model_version"]) for k, v in lp.items()} == {"entry:e1:1": ("18", "law"), "sales:v1:1": ("12", "law")}
       and all(float(v["certainty"]) <= 0.979 for v in lp.values()),
       "firm B's client All (too few examples): the law's rate for its open items, as model 'law', at most 0.979 (%s; %s)" % (b, lp))
    lr = db.rows("set role ml_worker;\nbegin read only;\n" + MR[3])
    ok(any(x["task"] == "gst_rate" and x["labels_excluded_by_law"] == against for x in lr) and sum(int(x["law_overrides"]) for x in lr) == 1 and sum(int(x["cold_start_served"]) for x in lr) == 2,
       "morning report, the law: labels_excluded_by_law, law_overrides, cold_start_served per client (%s)" % [x for x in lr if x["client_id"] == "cAll"])

    # a retry after the database dropped mid-run (nightly --resume, 26-Dec-2026): tonight's 02:30 run wrote clients A-M,
    # then the connection was lost (its row left 'running'); the 03:30 retry resumes that run: it trains N onward only, a
    # client that failed in it is trained again, the shared model gets every client's counts; nights and the rollback
    # streak count each night once (two runs the same night count one)
    db.sql("update ml_runs set started_at = started_at - interval '1 day'")
    L = [x["client_id"] for x in db.rows("select client_id from ml_client_metrics where run_id = %s and status = 'ok' and firm_id = '%s' order by client_id" % (run8, FA))]
    ch = "exists (select 1 from jsonb_each(coalesce(model -> 'models', '{}')) e where e.key <> 'linear' and e.value ->> 'all_top1' is not null)"
    m8 = lambda q, who: db.one("select %s from ml_client_metrics where run_id = %s and firm_id = '%s' and client_id = '%s'" % (q, run8, FA, who))
    c = next(x for x in L if m8(ch, x) == "t")                                                     # a challenger measured: nights count
    c2 = next(x for x in L if x != c and int(m8("coalesce(holdout, 0)", x)) >= 30)   # 30+ holdout lines: can be rolled back (fewer: too few to judge, 30-Dec-2026)
    F = next(x for x in L if x not in (c, c2))
    rest = sorted((x for x in L if x not in (c, c2, F)), key=lambda x: x != "cT")   # cT (every task) among the clients learnt before the drop
    H1, H2 = rest[:max(1, len(rest) // 2)], rest[max(1, len(rest) // 2):] + [c, c2, F]
    cols = lambda t: db.one("select string_agg(column_name, ', ' order by ordinal_position) from information_schema.columns where table_name = '%s' and column_name <> 'run_id'" % t)
    CM, TM = cols("ml_client_metrics"), cols("ml_task_metrics")
    night = lambda d, hm: "((now() at time zone 'Asia/Kolkata')::date - %d + time '%s') at time zone 'Asia/Kolkata'" % (d, hm)
    rid = lambda at: db.one("insert into ml_runs (started_at, finished_at, status) values (%s, %s, 'ok') returning id" % (at, at))
    R1, R2, R3 = rid(night(3, "02:30")), rid(night(2, "02:30")), rid(night(2, "03:30"))   # R2 and R3: the same night
    cp = lambda run, who, status: db.sql("insert into ml_client_metrics (run_id, %s) select %s, %s from ml_client_metrics where run_id = %s and firm_id = '%s' and client_id = '%s'"
                                          % (CM, run, CM.replace("status", "'%s'" % status), run8, FA, who))
    for r in (R2, R3): cp(r, c, "skipped")          # client c: two runs the same night, a challenger measured in each
    if True:   # client c2: its last good model said 200% (any night is worse); rolled back on 2 nights (3 rows: R2 and R3 the same night)
        db.sql("update ml_client_metrics set model = jsonb_set(jsonb_set(model, '{all_top1}', '2.0'), '{served,all_top1}', '2.0') where client_id = '%s' and firm_id = '%s' and run_id = %s" % (c2, FA, run8))
        for r in (R1, R2, R3): cp(r, c2, "rolled_back")
    nd, nc = (db.one("select count(%s) from ml_client_metrics m join ml_runs r on r.id = m.run_id where firm_id = '%s' and client_id = '%s' and %s" % (k, FA, c, ch))
              for k in ("distinct (r.started_at at time zone 'Asia/Kolkata')::date", "*"))
    runD = db.one("insert into ml_runs (status) values ('running') returning id")   # tonight's run: A-M written, then the drop
    for x in H1: cp(runD, x, "ok")
    db.sql("insert into ml_task_metrics (run_id, %s) select %s, %s from ml_task_metrics where run_id = %s and firm_id = '%s' and client_id = any(array[%s]) and task < 'p'"
           % (TM, runD, TM, run8, FA, ", ".join("'%s'" % x for x in H1)))   # the drop came in the middle of cT's tasks
    tbefore = db.rows("select client_id, task, seconds from ml_task_metrics where run_id = %s order by 1, 2" % runD)
    db.sql("insert into ml_client_metrics (run_id, firm_id, client_id, status, error) values (%s, '%s', '%s', 'failed', 'OperationalError: the connection was lost')" % (runD, FA, F))
    before = {x["client_id"]: x["seconds"] for x in db.rows("select client_id, seconds from ml_client_metrics where run_id = %s and firm_id = '%s'" % (runD, FA))}
    r = job("--resume", "--note", "ran on retry at 03:30 (database unreachable since 02:30)")
    rr = db.rows("select id, status, error, finished_at is not null fin from ml_runs where id >= %s" % runD)
    ok(r.returncode in (0, 1) and len(rr) == 1 and rr[0]["fin"] == "t" and rr[0]["status"] in ("ok", "partial") and "ran on retry at 03:30" in rr[0]["error"],
       "the retry resumes tonight's run %s (no new run row), closes it, noted (%s %s)" % (runD, rr, r.stderr[-300:]))
    after = {(x["client_id"]): x for x in db.rows("select client_id, status, seconds, model->>'nights' nights from ml_client_metrics where run_id = %s and firm_id = '%s'" % (runD, FA))}
    ok(all(after[x]["seconds"] == before[x] for x in H1) and set(after) >= set(L), "   clients already learnt tonight (%s) are not trained again; the rest (%s) are" % (H1, H2))
    ok(after[F]["status"] != "failed", "   a client that failed in the dropped run is trained again (%s)" % after[F]["status"])
    tk = db.rows("select firm_id, client_id, task, count(*) n from ml_task_metrics where run_id = %s group by 1, 2, 3 having count(*) > 1" % runD)
    tn = lambda run, who: db.one("select count(*) from ml_task_metrics where run_id = %s and firm_id = '%s' and client_id = any(array[%s])" % (run, FA, ", ".join("'%s'" % x for x in who)))
    tkept = db.rows("select client_id, task, seconds from ml_task_metrics where run_id = %s and task < 'p' and firm_id = '%s' and client_id = any(array[%s]) order by 1, 2" % (runD, FA, ", ".join("'%s'" % x for x in H1)))
    ok(tk == [] and tbefore and tkept == tbefore and tn(runD, H1) == tn(run8, H1) and tn(runD, H2) == tn(run8, H2) and int(tn(run8, H1)) > len(tbefore),
       "   tasks: each (client, task) once; the %d learnt before the drop kept, the rest trained (%s of %s) %s" % (len(tbefore), tn(runD, H1), tn(run8, H1), "" if tkept == tbefore else (tbefore, tkept)))
    ok(db.one("select clients from ml_shared_metrics where run_id = %s" % runD) == db.one("select clients from ml_shared_metrics where run_id = %s" % run8),
       "   the shared model learns from every client's counts, the skipped ones' included")
    ok(int(nd) < int(nc) and after[c]["nights"] == str(int(nd) + 1), "nights count each night once: client %s %s nights before tonight (%s rows), tonight's model says night %s" % (c, nd, nc, after[c]["nights"]))
    ok(after[c2]["status"] == "rolled_back", "the rollback streak counts nights: client %s rolled back on 2 nights (3 rows) is rolled back again tonight (%s)" % (c2, after[c2]["status"]))

    # migration 300 (30-Dec-2026): the job reads each client's ledger groups and bank accounts (its own only) and runs as before
    M300 = os.path.join(ROOT, "server", "tally-cloud", "migration-300-ml-ledger-groups.sql")
    for _ in range(2): db.sql(open(M300).read())
    db.sql("""update clients set data = coalesce(data, '{}'::jsonb) || '{"bankAccounts": [{"id": "ba1", "ledger": "HDFC Bank", "last4": "7032"}, {"id": "ba2", "ledger": null}, 7]}'::jsonb where id = 'cT' and firm_id = '%s'""" % FA)
    gr = db.rows("set role ml_worker; select count(*) n from ml_client_ledger_groups('%s', 'cT')" % FA) + db.rows("set role ml_worker; select count(*) n from ml_client_bank_accounts('%s', 'cT')" % FA)
    ok([x["n"] for x in gr][1] == "2" and int(gr[0]["n"]) > 0, "300: ml_worker reads a client's ledger groups and bank accounts (%s)" % gr)
    pv = db.rows("select r, has_function_privilege(r, 'public.ml_client_bank_accounts(uuid,text)', 'execute') a, has_function_privilege(r, 'public.ml_client_ledger_groups(uuid,text)', 'execute') g"
                 " from unnest(array['anon', 'authenticated', 'ml_worker', 'service_role']) r")
    ok([(x["a"], x["g"]) for x in pv] == [("f", "f"), ("f", "f"), ("t", "t"), ("t", "t")], "   under Supabase's default privileges: only ml_worker and service_role run them (%s)" % pv)
    r = job()
    run3 = db.one("select max(id) from ml_runs")
    st = db.rows("select client_id, status, error, model ? 'rules' r from ml_client_metrics where run_id = %s and firm_id = '%s' order by 1" % (run3, FA))
    ok(r.returncode in (0, 1) and st and not any(x["status"] == "failed" for x in st) and all(x["r"] == "t" for x in st if x["status"] == "ok"),
       "300: the nightly run with groups and accounts, no client failed, model->'rules' written (%s %s)" % ([(x["client_id"], x["status"], x["error"]) for x in st], r.stderr[-300:]))

    # migration 307 (30-Dec-2026): the nightly run writes the lines auto-fill really filled in model->'filled'; the shared
    # model's row says what the last good shared data scored on tonight's holdout (model->'same_holdout')
    db.sql(open(os.path.join(ROOT, "server", "tally-cloud", "migration-307-ml-bank-filled.sql")).read())
    db.sql("insert into records values ('%s', 'bank_rows', 'cA:fill:0', 'cA', %s::jsonb, false)" % (FA, q(json.dumps({"rows": [
        {"id": "f1", "fp": "fill-1", "state": "suggested", "source": "model", "userSet": False, "ledger": "Office Rent", "narr": "UPI/DEMOPARTY1/1/okaxis", "debit": 100, "credit": 0, "date": "2026-12-02"}]}))))
    r = job()
    run4 = db.one("select max(id) from ml_runs")
    fl = db.rows("select model -> 'filled' ->> 'filled_waiting' w, model -> 'filled' ->> 'filled_by_model' n, used_autofill from ml_client_metrics where run_id = %s and firm_id = '%s' and client_id = 'cA'" % (run4, FA))
    ok(r.returncode in (0, 1) and fl and fl[0]["w"] == "1" and fl[0]["n"] == "1" and fl[0]["used_autofill"] is not None,
       "307: the nightly run writes model->'filled' (1 line filled, waiting) beside used_autofill (%s %s)" % (fl, r.stderr[-300:]))
    sh = db.rows("select status, model -> 'same_holdout' sh from ml_shared_metrics order by run_id desc limit 1")   # (every run here is tonight's code)
    ok(sh and sh[0]["sh"] not in (None, "", "null") and "precision" in sh[0]["sh"], "the shared model's row carries model->'same_holdout' (%s)" % sh)

    # install.sh carries train.py unchanged
    b = subprocess.run([sys.executable, os.path.join(ROOT, "server", "ml-nightly", "build_install.py"), "--check"], capture_output=True, text=True)
    ok(b.returncode == 0, "install.sh's embedded train.py equals train.py (%s)" % b.stdout.strip())
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
