"""python3 run_ml_retry.py - the nightly job's retries (server/ml-nightly/train.py nightly(), 26-Dec-2026): the database
unreachable at 02:30 IST or lost mid-run is tried again at the next hourly firing until 07:00 IST; at 07:00 ml_runs gets a
failed row 'database unreachable since HH:MM'; a retry that runs notes 'ran on retry at HH:MM'; never two copies at once
(a lock), never again after a run finished. Unit tests (no database: main and connect are stand-ins), then, with a
throwaway PostgreSQL (pg_stand, skipped where there is none), the failure row and morning-report.sql's 'last night' line."""
import datetime, json, os, sys, tempfile, fcntl
import psycopg
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "server", "ml-nightly"))
sys.path.insert(0, HERE)
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
IST = train.IST
at = lambda hh, mm, day=27: datetime.datetime(2026, 12, day, hh, mm, tzinfo=IST)
DOWN = psycopg.OperationalError("connection failed: could not connect to server")

class Night:
    """a fresh state folder, a stand-in main (each call takes the next outcome: an exit code, or an exception to raise) and
    a stand-in connect (database down while self.db_up is False; the failure rows it would write are kept in self.rows)"""
    def __init__(self, outcomes, db_up=True):
        self.dir = tempfile.mkdtemp(prefix="mlretry-"); self.outcomes = list(outcomes); self.db_up = db_up
        self.calls, self.rows = [], []
    def main(self, argv):
        self.calls.append(list(argv)); o = self.outcomes.pop(0)
        if isinstance(o, BaseException): raise o
        return o
    def connect(self, dsn, read_only):
        if not self.db_up: raise DOWN
        night = self
        class Cur:
            def execute(self, q, args=None):
                if "insert into ml_runs" in q: night.rows.append(args)
        class Conn:
            def cursor(self): return Cur()
            def commit(self): pass
            def close(self): pass
        return Conn()
    def fire(self, t, argv=("--nightly",)):
        train.STATE_DIR, train.main, train.connect = self.dir, self.main, self.connect
        os.environ["FINCOM_ML_DSN"] = "postgresql://ml_worker:demo@db.example/postgres"
        return train.nightly(list(argv), clock=lambda: t)
    def state(self): return json.load(open(os.path.join(self.dir, "nightly.json")))

real_main, real_connect = train.main, train.connect
try:
    # 1. DB down at the start: an exit asking for a retry, the time it went down kept, no failure row yet (before 07:00)
    n = Night([DOWN])
    rc = n.fire(at(2, 30))
    ok(rc == 75 and n.state()["down_since"].startswith("2026-12-27T02:30") and not n.state().get("done") and n.rows == [],
       "DB down at 02:30: exit 75 (try again at the next firing), down since 02:30, not done, nothing recorded yet (%s %s)" % (rc, n.state()))

    # 2. DB down, then up at the 2nd retry (04:30): main gets the note 'ran on retry at 04:30 (database unreachable since 02:30)'
    n = Night([DOWN, DOWN, 0])
    r = [n.fire(at(2, 30)), n.fire(at(3, 30)), n.fire(at(4, 30))]
    note = n.calls[2][n.calls[2].index("--note") + 1] if "--note" in n.calls[2] else None
    ok(r == [75, 75, 0] and note == "ran on retry at 04:30 (database unreachable since 02:30)" and "--nightly" not in n.calls[2] and "--resume" in n.calls[2],
       "DB down at 02:30 and 03:30, up at 04:30: runs then, resuming tonight's run, noted '%s' (%s)" % (note, r))
    ok(n.state()["done"] and n.fire(at(5, 30)) == 0 and n.fire(at(6, 30)) == 0 and n.fire(at(7, 0)) == 0 and len(n.calls) == 3 and n.rows == [],
       "   after it ran: the 05:30, 06:30 and 07:00 firings do nothing (no retry after a finished run, no failure row)")

    # 3. a run that finishes at 02:30 (before 7 am): done, no note, the later firings do nothing; the next night runs again
    n = Night([0, 1])
    ok(n.fire(at(2, 30)) == 0 and "--note" not in n.calls[0] and "--resume" not in n.calls[0] and n.fire(at(3, 30)) == 0 and n.fire(at(7, 0)) == 0 and len(n.calls) == 1,
       "a run finished at 02:30: no note, nothing more that night")
    ok(n.fire(at(2, 30, day=28)) == 1 and len(n.calls) == 2, "   the next night runs again (and a run that finished with a failed client is not retried: exit 1)")
    ok(n.fire(at(3, 30, day=28)) == 0 and len(n.calls) == 2, "   a finished run with failed clients (not the database) is never retried")

    # 4. the connection lost mid-run (main raises after it started): retried at the next firing, down since the drop
    n = Night([psycopg.OperationalError("consuming input failed: server closed the connection unexpectedly"), 0])
    ok(n.fire(at(2, 30)) == 75 and n.state()["down_since"].startswith("2026-12-27T02:30"), "the connection lost mid-run: exit 75, retried at the next firing")
    ok(n.fire(at(3, 30)) == 0 and "ran on retry at 03:30" in n.calls[1][-1], "   the 03:30 retry runs (%s)" % n.calls[1][-1:])
    n = Night([psycopg.errors.QueryCanceled("canceling statement due to statement timeout")])
    try: n.fire(at(2, 30)); raised = False
    except psycopg.errors.QueryCanceled: raised = True
    ok(raised and n.state()["done"], "   an error the server sent back (a statement timeout) is not 'unreachable': raised, never retried")
    n = Night([psycopg.errors.AdminShutdown("terminating connection due to administrator command")])
    ok(n.fire(at(2, 30)) == 75, "   the server ending the connection (57P01, a Supabase restart) is retried")

    # 5. the lock: a second copy while one holds it does nothing (systemd also never starts an active unit twice)
    n = Night([0])
    os.makedirs(n.dir, exist_ok=True)
    held = os.open(os.path.join(n.dir, "nightly.lock"), os.O_RDONLY | os.O_CREAT, 0o644); fcntl.flock(held, fcntl.LOCK_EX)
    ok(n.fire(at(2, 30)) == 0 and n.calls == [], "the lock held by another copy: this one stops at once, main never called")
    os.close(held)
    ok(n.fire(at(3, 30)) == 0 and len(n.calls) == 1, "   the lock free again: the next firing runs")

    # 6. the 07:00 cutoff: still down -> no run, one failed row 'database unreachable since 02:30', and no more tries
    n = Night([DOWN] * 5)
    r = [n.fire(at(h, 30)) for h in (2, 3, 4, 5, 6)]
    ok(r == [75] * 5 and n.rows == [], "DB down at every firing 02:30 to 06:30: retried each hour, nothing recorded before 07:00")
    rc = n.fire(at(7, 0))
    ok(rc == 1 and len(n.calls) == 5 and len(n.rows) == 1 and n.rows[0][2] == "database unreachable since 02:30" and n.state()["done"] and not n.state().get("pending"),
       "   07:00: no run; one failed row 'database unreachable since 02:30' (%s)" % (n.rows,))
    ok(n.fire(at(8, 0)) == 0 and len(n.rows) == 1 and len(n.calls) == 5, "   later the same day: nothing more")
    # a drop mid-run that ends after 07:00 (the 06:30 run lost the database at 07:20): recorded at once, not retried
    n = Night([DOWN, DOWN]); n.fire(at(5, 30)); n.db_up = True
    clock = iter([at(6, 30), at(7, 20)]); train.STATE_DIR, train.main, train.connect = n.dir, n.main, n.connect
    ok(train.nightly(["--nightly"], clock=lambda: next(clock)) == 1 and n.rows and n.rows[0][2] == "database unreachable since 05:30" and n.state()["done"],
       "   a run started 06:30 lost the database at 07:20: the failure recorded at once (since 05:30), no retry after 07:00 (%s)" % (n.rows,))
    # still down at 07:00: the row waits in the state file and is written when the database answers (the next firing)
    n = Night([DOWN, 0], db_up=False)
    n.fire(at(6, 30)); rc = n.fire(at(7, 0))
    ok(rc == 1 and n.rows == [] and n.state()["pending"]["since"].startswith("2026-12-27T06:30"), "   the database still down at 07:00: the failure row kept to write later (%s)" % n.state().get("pending"))
    n.db_up = True
    ok(n.fire(at(2, 30, day=28)) == 0 and len(n.rows) == 1 and n.rows[0][2] == "database unreachable since 06:30" and not n.state().get("pending") and len(n.calls) == 2,
       "   written when it answers again (the next night, before its run), then that night runs")
    # a dry run (install.sh's check) and a run by hand: no window, no state, no lock
    n = Night([0, 0])
    ok(n.fire(at(14, 0), ("--dry-run",)) == 0 and n.fire(at(15, 0), ()) == 0 and len(n.calls) == 2 and not os.path.exists(os.path.join(n.dir, "nightly.json")),
       "a dry run or a run by hand at 14:00: runs, ignores the window, keeps no state")
    n = Night([0]); open(os.path.join(n.dir, "nightly.json"), "w").write("null")
    ok(n.fire(at(2, 30)) == 0 and len(n.calls) == 1 and n.state()["done"], "a state file holding null (not a dict): taken as a new night, runs")
    # a run by hand while the nightly run holds the lock: a plain message, exit 1, main never called (it would mark the live run's row failed)
    n = Night([0]); held = os.open(os.path.join(n.dir, "nightly.lock"), os.O_RDONLY | os.O_CREAT, 0o644); fcntl.flock(held, fcntl.LOCK_EX)
    seen = []; h = type("H", (train.logging.Handler,), {"emit": lambda self, r: seen.append(r.getMessage())})(); train.log.addHandler(h)
    rc = n.fire(at(14, 0), ()); train.log.removeHandler(h); os.close(held)
    ok(rc == 1 and n.calls == [] and "the nightly run is going; try later" in seen, "a run by hand while the nightly run goes: 'the nightly run is going; try later', exit 1 (%s %s)" % (rc, seen))
    ok(n.fire(at(14, 5), ()) == 0 and len(n.calls) == 1, "   the lock free: the run by hand runs")
    n = Night([0]); n.dir = os.path.join(n.dir, "none")
    ok(n.fire(at(14, 0), ()) == 0 and not os.path.exists(n.dir), "   no state folder (never installed here): a run by hand runs, creates nothing")
    n = Night([]); ok(n.fire(at(9, 0)) == 0 and n.calls == [] and n.rows == [], "a catch-up firing after 07:00 with no failure that night (the server was off): no run, nothing recorded")
finally:
    train.main, train.connect = real_main, real_connect

# 7. with a throwaway PostgreSQL: the failure row as written, and morning-report.sql's 'last night' line
if os.path.exists("/usr/lib/postgresql/16/bin/postgres"):
    import pg_stand
    db = pg_stand.start(int(os.environ.get("PGML_PORT") or 55751))
    try:
        db.sql("""create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
          create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false); create role service_role bypassrls;""")
        for m in ("migration-246-ml-examples.sql", "migration-249-ml-nightly.sql"): db.sql(open(os.path.join(HERE, "..", "server", "tally-cloud", m)).read())
        dsn = "postgresql://postgres@127.0.0.1:%d/postgres" % db.port
        db.sql("insert into ml_runs (started_at) values (now() - interval '2 hours')")   # a run that lost the database: left 'running'
        train.record_unreachable(dsn, (datetime.datetime.now(IST) - datetime.timedelta(hours=4)).isoformat(), datetime.datetime.now(IST).isoformat())
        rs = db.rows("select status, error, finished_at is not null as fin from ml_runs order by id")
        ok([r["status"] for r in rs] == ["failed", "failed"] and rs[0]["error"] == "stopped without finishing" and rs[1]["error"].startswith("database unreachable since ") and rs[1]["fin"] == "t",
           "record_unreachable: the left 'running' row closed, one failed row 'database unreachable since HH:MM' (%s)" % rs)
        SEC = open(os.path.join(HERE, "..", "server", "ml-nightly", "morning-report.sql")).read().split("\n-- section: last night\n")[1].split("\ncommit;")[0]
        line = lambda: db.rows("set role ml_worker;\nbegin read only;\n" + SEC)[0]["last_night"]
        l1 = line()
        ok(l1.startswith("Last night's learning did not run: database unreachable since ") and len(l1) == len("Last night's learning did not run: database unreachable since HH:MM"),
           "morning report: '%s'" % l1)
        db.sql("insert into ml_runs (started_at, finished_at, status, error) values (now() - interval '3 hours', now(), 'ok', 'ran on retry at 04:30 (database unreachable since 02:30)')")
        l2 = line(); ok(l2 == "Last night's learning ran on retry at 04:30 (database unreachable since 02:30): ok", "morning report: '%s'" % l2)
        db.sql("insert into ml_runs (started_at, finished_at, status, error) values (date_trunc('minute', now()) - interval '5 hours', now(), 'partial', '1 client(s) failed; see ml_client_metrics')")
        hm = db.one("select to_char((date_trunc('minute', now()) - interval '5 hours') at time zone 'Asia/Kolkata', 'HH24:MI')")
        l3 = line(); ok(l3 == "Last night's learning ran at %s IST: partial (1 client(s) failed; see ml_client_metrics)" % hm, "morning report: '%s'" % l3)
        db.sql("update ml_runs set started_at = started_at - interval '2 days', finished_at = finished_at - interval '2 days'")
        l4 = line(); ok(l4.startswith("Last night's learning did not run: no run recorded since ") and "IST" in l4, "morning report, no row last night: '%s'" % l4)
        whole = db._psql(["-f", os.path.join(HERE, "..", "server", "ml-nightly", "morning-report.sql")])
        ok("last_night" in whole and "did not run" in whole, "morning-report.sql runs whole with psql -f, the 'last night' line included")
    finally:
        db.stop()
else:
    print("  (skipped: no PostgreSQL 16 here for the failure row and the morning report's line)")

# 8. install.sh: the hourly firings to 06:30 and the 07:00 one, the job started with --nightly, still ends FINCOM-ML-JOB-READY
INS = open(os.path.join(HERE, "..", "server", "ml-nightly", "install.sh")).read()
ok("OnCalendar=*-*-* 02,03,04,05,06:30:00 Asia/Kolkata\nOnCalendar=*-*-* 07:00:00 Asia/Kolkata\n" in INS and "/opt/fincom-ml/job/train.py --nightly\n" in INS,
   "install.sh: the timer fires 02:30 to 06:30 hourly and at 07:00 IST; the service runs train.py --nightly")
ok('echo "FINCOM-ML-JOB-READY"' in INS, "install.sh still prints FINCOM-ML-JOB-READY when ready")
i = lambda t: INS.find(t)
ok(0 < i("systemctl stop fincom-ml.timer") < i("systemctl is-active --quiet fincom-ml.service") < i("systemctl start fincom-ml.service") < i("systemctl enable fincom-ml.timer") < i("systemctl restart fincom-ml.timer") < i('echo "FINCOM-ML-JOB-READY"')
   and INS.count("systemctl enable") == 1 and INS.count("systemctl restart fincom-ml.timer") == 1,
   "install.sh: the timer is stopped and a running job refused before the dry run; enabled and restarted only after it succeeded")
ok('[ "$INV" != "$BEFORE" ]' in INS, "   the dry run must be a new invocation of its own (never joined to a run already going)")

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
