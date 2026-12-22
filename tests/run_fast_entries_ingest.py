"""python3 tests/run_fast_entries_ingest.py - fast-entries-on (22-Dec-2026): tally-ingest (server/tally-cloud/index.ts under
Deno, against the stand-in for Supabase, fake_supabase.py).
  1. the beat answer's fastEntries from the console flag tally.fast_entries (migration 270): no row false; default_on
     true: true; a firm rule false: false (another firm's, or an ended one: true); default_on false: false even with a
     firm rule true; the flag's read failing: false
  2. the days a book per answer to a bridge reading windows (periodPull.fast.on), by its busiest known day
     (periodpace.js fastDays): none known 3, a 100-entry day 30, a 1,087-entry day 3; applied to every bridge of 2.5.41 or later and any whose beat says fast on (first beat
     after the flag goes on, a restart, the night pace 30 all capped); a 2.5.40 bridge as before (30 idle or at night)
Needs Deno (DENO). Made-up firm, computer and book only."""
import os, sys, json, time, hashlib, subprocess, threading, urllib.request, urllib.error, shutil, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as FS
SQLDIR = os.path.join(HERE, "..", "server", "tally-cloud")
DENO = os.environ.get("DENO") or shutil.which("deno") or "/opt/deno/deno"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
FIRM, OTHER, BOOK = "99999999-9999-9999-9999-999999990270", "99999999-9999-9999-9999-999999990271", "11111111-1111-1111-1111-111111110270"
DA, KA = "d1000000-0000-0000-0000-000000000270", "fcd_" + "f" * 48
CG = "a2f776bd-4a48-4f7d-9c73-48a8f0870270"
GA = {"id": "go-aaaaaa270270", "computer": "MADEUP-PC", "user": "madeup", "mode": "main", "runMode": "user", "version": "2.5.41"}
NEXT = [{"day": "202508%02d" % d, "fetch": True, "types": ["Sales"], "chosenAt": "2026-11-07T14:50:15+00:00"} for d in range(1, 32)]
real = FS.rpc
def rpc(name, a):
    if name in ("tally_period_next", "tally_period_next_paced"): FS.ARGS.setdefault(name, []).append(a); return NEXT[: a["p_max"]]
    if name == "tally_period_gate": return True
    if name.startswith("tally_check") or name.startswith("tally_held") or name.startswith("tally_gap") or name == "tally_period_retry_days": return []
    return real(name, a)
FS.rpc = rpc
FS.T["tally_companies"] += [{"firm_id": FIRM, "company": "MADE UP CO", "client_id": "c1", "book_id": BOOK}]
FS.T["tally_devices"].append({"id": DA, "firm_id": FIRM, "name": "MADEUP-PC", "key_hash": hashlib.sha256(KA.encode()).hexdigest(), "revoked": False, "info": {}, "version": "2.5.41", "period_fetch": True})
FS.T["tally_books"] += [{"book_id": BOOK, "firm_id": FIRM, "client_id": "c1", "company": "MADE UP CO", "from_date": "2025-04-01", "open_as_on": "2025-03-31"}]
FS.T["clients"] += [{"id": "c1", "firm_id": FIRM, "name": "MADE UP CO", "tally_name": "MADE UP CO", "gstin": "", "deleted": False}]
FS.T["tally_sync_cursor"] = [{"book_id": BOOK, "company_guid": CG}]
for t in ("tally_days", "tally_jobs", "tally_period_days", "feature_flags", "feature_flag_rules"): FS.T.setdefault(t, [])
FS.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % FS.PORT, SUPABASE_SERVICE_ROLE_KEY=FS.SERVICE, SUPABASE_ANON_KEY="anon-key", TALLY_FAST_FLAG_MS="1", TALLY_BUSIEST_MS="1")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(SQLDIR, "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=SQLDIR)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body):
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-fincom-device": KA})
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except ValueError: return e.code, {}
now = lambda: datetime.datetime.utcnow().strftime("%Y-%m-%dT%H:%M:%SZ")
def beat(fast=False, ver="2.5.41"):
    pp = {"companies": {"MADE UP CO": {}}}
    if fast: pp["fast"] = {"on": True}
    elif fast is None: pp["fast"] = {"on": False}
    return {"version": ver, "bridge": dict(GA, version=ver), "kind": "beat", "tally": True, "open": ["MADE UP CO"], "companies": [{"name": "MADE UP CO", "open": True, "guid": CG}],
            "pickups": [], "periodPull": pp, "reqs": {"last": {"ms": 120, "at": now()}}, "lastKeySec": 300}
def fe(tag, want, fast=False):
    time.sleep(5.3)     # one list of days every 5 s a computer
    c, r = call(beat(fast))
    ok(c == 200 and r.get("fastEntries") is want, "1. %s: fastEntries %s (%s %r)" % (tag, want, c, r.get("fastEntries")))
FLAG = lambda on: [{"key": "tally.fast_entries", "description": "", "default_on": on}]
RULE = lambda firm, v, until=None: {"id": len(FS.T["feature_flag_rules"]) + 1, "flag_key": "tally.fast_entries", "scope": "firm", "target_id": firm, "value": v, "until": until}
try:
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    h0 = (datetime.datetime.utcnow() + datetime.timedelta(hours=5, minutes=30)).hour
    next(x for x in FS.T["tally_devices"] if x["id"] == DA).update(period_night_from=(h0 + 2) % 24, period_night_to=(h0 + 4) % 24, period_night_sunday=False)
    print("== 1. fastEntries from the console flag")
    fe("no flag row (migration 270 not run)", False)
    FS.T["feature_flags"][:] = FLAG(True); fe("default_on true: every firm", True)
    FS.T["feature_flag_rules"][:] = [RULE(OTHER, False)]; fe("another firm's rule false", True)
    FS.T["feature_flag_rules"][:] = [RULE(FIRM, False, "2020-01-01T00:00:00Z")]; fe("this firm's rule false, ended", True)
    FS.T["feature_flag_rules"][:] = [RULE(FIRM, False)]; fe("this firm's rule false: off for it", False)
    FS.T["feature_flag_rules"][:] = [RULE(FIRM, False, "2099-01-01T00:00:00Z")]; fe("this firm's rule false until 2099", False)
    FS.T["feature_flag_rules"][:] = [RULE(FIRM, True)]; FS.T["feature_flags"][:] = FLAG(False); fe("global off, firm rule true: the kill switch wins", False)
    FS.T["feature_flag_rules"][:] = []; FS.T["feature_flags"][:] = FLAG(True)
    FS.FAIL_SELECT["feature_flags"] = {"message": "boom", "code": "XX000"}; fe("the flag's read fails", False)
    del FS.FAIL_SELECT["feature_flags"]
    FS.FAIL_SELECT["feature_flag_rules"] = {"message": "boom", "code": "XX000"}; fe("the rules' read fails", False)
    del FS.FAIL_SELECT["feature_flag_rules"]; fe("read again: on", True)

    print("== 2. days a book per answer to a bridge reading windows")
    def pmax(fast, ver="2.5.41"):
        time.sleep(5.3); n = len(FS.ARGS.get("tally_period_next_paced") or []); c, r = call(beat(fast, ver))
        l = FS.ARGS.get("tally_period_next_paced") or []
        return c, (l[-1].get("p_max") if len(l) > n else None), len(r.get("periodDays") or [])
    c, p, n = pmax(True); ok(c == 200 and p == 3 and n == 3, "2. no count known: 3 asked and listed (%s %s %s)" % (c, p, n))
    # review: a 2.5.41 bridge applies the answer's fastEntries before its days, so its own report is not trusted to say "off"
    c, p, n = pmax(None); ok(p == 3 and n == 3, "2. 2.5.41 saying fast off, the flag on (first beat after the flag goes on): capped 3 (%s %s)" % (p, n))
    c, p, n = pmax(False); ok(p == 3 and n == 3, "2. 2.5.41 with no fast in its beat (just restarted): capped 3 (%s %s)" % (p, n))
    c, p, n = pmax(False, "2.5.40"); ok(p == 30, "2. a 2.5.40 bridge (no window read from FinCom), Tally left alone: 30 as before (%s)" % p)
    c, p, n = pmax(True, "2.5.40"); ok(p == 3, "2. an older bridge with FastEntries set by hand (beat says on): capped 3 (%s)" % p)
    dv = next(x for x in FS.T["tally_devices"] if x["id"] == DA)
    dv.update(period_night_from=(h0 - 1) % 24, period_night_to=(h0 + 2) % 24)
    c, p, n = pmax(False); ok(p == 3 and n == 3, "2. at night (pace 30), 2.5.41 saying nothing of fast: capped 3 (%s %s)" % (p, n))
    c, p, n = pmax(False, "2.5.40"); ok(p == 30, "2. at night, a 2.5.40 bridge: 30 as before (%s)" % p)
    dv.update(period_night_from=(h0 + 2) % 24, period_night_to=(h0 + 4) % 24)
    FS.T["tally_days"][:] = [{"book_id": BOOK, "firm_id": FIRM, "day": "2025-08-02", "n": 100}]
    c, p, n = pmax(True); ok(p == 30 and n == 30, "2. busiest day 100: 30 (%s %s)" % (p, n))
    FS.T["tally_period_days"][:] = [{"book_id": BOOK, "firm_id": FIRM, "day": "2025-08-03", "tally_n": 1087}, {"book_id": BOOK, "firm_id": FIRM, "day": "2025-08-04", "tally_n": None}]
    c, p, n = pmax(True); ok(p == 3 and n == 3, "2. busiest day 1,087 (tally_period_days): 3 (%s %s)" % (p, n))
    c, p, n = pmax(False); ok(p == 3, "2. 2.5.41 saying nothing of fast, busiest 1,087: still capped 3 (%s)" % p)
    FS.FAIL_SELECT["tally_period_days"] = {"message": "boom", "code": "XX000"}
    c, p, n = pmax(True); ok(c == 200 and p == 30, "2. tally_period_days not read: tally_days' 100 counts (%s %s)" % (c, p))
    del FS.FAIL_SELECT["tally_period_days"]
finally:
    fn.terminate()
    try: fn.wait(10)
    except Exception: fn.kill()
if fails: print("".join(log[-40:]))
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
