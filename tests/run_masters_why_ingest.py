"""python3 run_masters_why_ingest.py - FinCom Bridge 2.5.37 (next-bridge-masters, migration 255): tally-ingest
(server/tally-cloud/index.ts under Deno, against the stand-in for Supabase, fake_supabase.py; never a real database) keeps
why a masters read failed and Tally's own ledger count.
Checks:
  E. a ledger_progress round's end with why (which list came back empty, the head of Tally's answer) and tallyOf reaches
     tally_ledger_progress_note (p_why, p_tally_of); a progress not done does not; no tallyOf: p_tally_of null;
  D. a beat never asks a whole-list re-read from Tally's count (the owner: precise, in one go; the bridge re-reads only the
     missing ledgers itself): the beat's ledgers stay empty;
  F. a cloud without migration 255: ledger_progress and the beat as before (200, nothing asked again).
Needs Deno (DENO, default: the deno on the PATH or /opt/deno/deno)."""
import os, sys, json, time, hashlib, subprocess, urllib.request, urllib.error, shutil, threading
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as FS
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
SQLDIR = os.path.join(HERE, "..", "server", "tally-cloud")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
FIRM = "99999999-9999-9999-9999-999999999237"
BA, BB, BC, BD, BE = ("11111111-1111-1111-1111-11111111237%d" % i for i in range(5))
DEV, KEY = "d1000000-0000-0000-0000-000000000237", "fcd_" + "a" * 42 + "237237"
GO = {"id": "go-aaaaaa237237", "computer": "PC-M", "user": "user-m", "mode": "main", "runMode": "user", "version": "2.5.37"}
NAMES = {BA: "ALPHA TRADERS", BB: "BLANK CO", BC: "STEADY CO", BD: "OLD CLOUD CO", BE: "OLD BRIDGE CO"}
FS.T["clients"] += [{"id": "c%d" % i, "firm_id": FIRM, "name": n, "tally_name": n, "gstin": "", "deleted": False} for i, n in enumerate(NAMES.values())]
FS.T["tally_companies"] += [{"firm_id": FIRM, "company": n, "client_id": "c%d" % i, "book_id": b, "device_id": DEV, "last_seen": "2026-11-11T00:00:00Z"} for i, (b, n) in enumerate(NAMES.items())]
FS.T["tally_books"] += [{"book_id": b, "firm_id": FIRM, "client_id": "c%d" % i, "company": n, "from_date": "2025-04-01", "open_as_on": "2025-03-31", "ledgers_at": None} for i, (b, n) in enumerate(NAMES.items())]
FS.T["tally_devices"].append({"id": DEV, "firm_id": FIRM, "name": "PC-M", "key_hash": hashlib.sha256(KEY.encode()).hexdigest(), "revoked": False, "info": {}, "version": "2.5.13", "wake_token": None})
FS.T.setdefault("tally_ledgers", []); FS.T.setdefault("tally_groups", []); FS.T.setdefault("tally_ledger_aliases", []); FS.T.setdefault("tally_vouchers", [])
FS.T.setdefault("tally_ledger_rounds", [])
real = FS.rpc
def rpc(fn, a):
    if fn == "tally_book_for":
        c = next((c for c in FS.T["tally_companies"] if c["firm_id"] == a["p_firm"] and c["company"] == a["p_company"]), None)
        return c["book_id"] if c and c.get("client_id") and c.get("book_id") else None
    if fn == "tally_ledger_round_batch":     # as migration 34 does it: the round's batches and GUIDs seen, summed
        FS.ARGS.setdefault(fn, []).append(a)
        r = next((x for x in FS.T["tally_ledger_rounds"] if x["book_id"] == a["p_book"] and x["round_id"] == a["p_round"]), None)
        if not r:
            r = {"book_id": a["p_book"], "round_id": a["p_round"], "firm_id": FIRM, "batches": 0, "rows_received": 0, "seen_n": 0, "note": None}
            FS.T["tally_ledger_rounds"].append(r)
        r["batches"] += 1; r["rows_received"] += a["p_rows"] or 0; r["seen_n"] += len(a.get("p_seen") or [])
        r["rows_read"], r["complete"] = a["p_rows_read"], a["p_complete"]
        return {"ok": True, "round": r["round_id"], "batches": r["batches"], "rows": r["rows_received"], "rowsRead": r["rows_read"], "complete": r["complete"], "seen": r["seen_n"]}
    if fn == "tally_ledgers_mark_gone":
        FS.ARGS.setdefault(fn, []).append(a)
        r = next((x for x in FS.T["tally_ledger_rounds"] if x["book_id"] == a["p_book"] and x["round_id"] == a["p_round"]), None)
        if r: r["note"] = "nothing to mark: the round saw every live ledger with a GUID"
        return {"ok": True, "marked": 0, "held": 0, "gone": 0, "note": "nothing to mark: the round saw every live ledger with a GUID"}
    if fn in ("tally_ledger_progress_save", "tally_ledger_progress_note") and fn not in FS.NO_FN:
        FS.ARGS.setdefault(fn, []).append(a)
        return {"ok": True}
    if fn == "tally_ledger_fetch_plan" and fn not in FS.NO_FN:
        return {"names": [], "full": False}
    return real(fn, a)
FS.rpc = rpc
FS.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % FS.PORT, SUPABASE_SERVICE_ROLE_KEY=FS.SERVICE, SUPABASE_ANON_KEY="anon-key")
def boot():
    p = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(SQLDIR, "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    threading.Thread(target=lambda: [log.append(l) for l in p.stdout], daemon=True).start()
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    return p
log = []
def call(body):
    body = dict({"version": "2.5.37", "bridge": GO}, **body)
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-fincom-device": KEY})
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
row = lambda g, name, parent, op="0": ["g-" + g, 1, 1, name, parent, op, "", "", 0, ""]
GROUPS = [["Sundry Debtors", ""], ["Cash-in-Hand", ""]]
def lst(company, rnd, rows, seen, last, rows_read, groups=True):
    b = {"kind": "ledger_list", "company": company, "complete": True, "rowsRead": rows_read, "seen": seen, "last": last, "ledgers": rows}
    if rnd is not None: b["round"] = rnd
    if groups: b["groups"] = GROUPS
    return call(b)
book = lambda b: next(x for x in FS.T["tally_books"] if x["book_id"] == b)
notes = lambda b: [x for x in (FS.ARGS.get("tally_ledger_progress_note") or []) if x["p_book"] == b]
def prog(company, rnd, read, of, done, **kw):
    return call(dict({"kind": "ledger_progress", "company": company, "company_guid": "", "round": rnd, "read": read, "of": of, "done": done, "at": "2026-12-19T10:00:00Z"}, **kw))
def beat(open_=("ALPHA TRADERS",), idle=True):
    cos = [{"name": n, "open": n in open_, "guid": "cg-%d" % i} for i, n in enumerate(NAMES.values())]
    # (the typing gate quiet: the bridge's pick-ups and older-entries state said, its last request quick; else unknown)
    gate = {"pickups": [], "periodPull": {"companies": {}}, "reqs": {"last": {"ms": 100}}} if idle else {}
    return call(dict({"kind": "beat", "tally": True, "open": list(open_), "companies": cos}, **gate))
WHY = "Tally gave no masters for this company: the ledger list came back empty (Tally's answer: <ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>)"
fn = boot()
try:
    c, r = beat(tuple(NAMES.values()))     # (the computer names its companies: FinCom answers it only for its own)
    ok(c == 200, "the first beat (%s)" % c)
    print("== E. the round's end keeps why and Tally's count")
    c, r = prog("BLANK CO", "r-b", 0, 0, True, why=WHY)
    n = notes(BB)
    ok(c == 200 and len(n) == 1 and n[0]["p_why"] == WHY and n[0]["p_round"] == "r-b" and n[0]["p_tally_of"] is None, "E. why kept (%s %s)" % (c, n))
    c, r = prog("ALPHA TRADERS", "r-a", 2, 9, False)
    ok(c == 200 and notes(BA) == [], "E. a progress not done: no note (%s)" % notes(BA))
    c, r = prog("ALPHA TRADERS", "r-a", 5, 7, True, tallyOf=7)
    n = notes(BA)
    ok(c == 200 and len(n) == 1 and n[0]["p_tally_of"] == 7 and n[0]["p_why"] is None, "E. Tally's count kept, no why (%s)" % n)
    print("== D. no whole-list re-read from the count")
    c, r = beat()
    ok(c == 200 and not (r.get("ledgers") or {}), "D. the beat's ledgers empty (%s)" % r.get("ledgers"))
    print("== F. a cloud without migration 255")
    FS.NO_FN.add("tally_ledger_progress_note")
    c, r = prog("STEADY CO", "r-c", 4, 4, True, tallyOf=4)
    ok(c == 200 and notes(BC) == [], "F. ledger_progress as before (%s %s)" % (c, r))
    c, r = beat(("STEADY CO",))
    ok(c == 200 and r.get("ok") is True, "F. the beat as before (%s)" % c)
finally:
    fn.terminate()
    try: fn.wait(10)
    except Exception: pass
if fails:
    print("".join(log[-40:]))
    print("FAILED %d" % len(fails)); raise SystemExit(1)
print("ALL PASSED")
