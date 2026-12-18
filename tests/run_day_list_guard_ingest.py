"""python3 run_day_list_guard_ingest.py - tally-ingest (server/tally-cloud/index.ts under Deno, against the stand-in for
Supabase, fake_supabase.py), branch next-read-gaps (18-Dec-2026). The read-gap scorecard: on staging an empty Day Book read
twice marked entries deleted (tally_ingest_day's "second empty read") although Tally's whole list of that very day, taken
between the two reads (once a minute before), still named them (220 entries on 60 days of 7 books). A Day Book is no
longer trusted to REMOVE what the day's newest whole list names: such a day goes as a short read (what came is kept, nothing
marked) and is queued for a check of its own (tally_check_queue, source 'delete'), whose whole-list path removes an entry
only when two whole lists lack it and brings back one FinCom lacks. Written before the change. Checks:
  1. an empty day (empty:true) whose newest whole list names entries: no p_empty, p_n the list's entries the file lacks;
     the day queued ('delete')
  2. a full day (its count met) whose newest whole list names an entry the file lacks: p_n one more than the file (short:
     nothing marked); queued
  3. the newest list decides: a newer check list naming nothing beats an older period list naming entries (as before);
     a list read type by type (split) is no whole list (as before); a day with no list (as before); a list that names
     exactly the file's entries (as before, the bridge's count kept); an entry the reader leaves out by rule (no ledger
     line) is in the file, so it is not missing
  4. the lists cannot be read (an error): as before, said in the log; a cloud without the check queue: the ingest goes on
  5. one list read for the batch (period and check, once each), never per day
  6. (the review of e644d0cac, 3) a day whose check is still open is not queued again (tally_check_queue would reset it);
     a day a person queued (upload, check, fill) keeps its source when opened again; any other: 'delete'
Needs Deno (DENO). Made-up books only."""
import os, sys, json, time, hashlib, subprocess, threading, urllib.request, urllib.error, shutil, base64, gzip
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as FS
SQLDIR = os.path.join(HERE, "..", "server", "tally-cloud")
INDEX = os.environ.get("INDEX_TS") or os.path.join(SQLDIR, "index.ts")
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
FIRM, BOOK = "99999999-9999-9999-9999-999999999238", "11111111-1111-1111-1111-111111111238"
DA, KA = "d1000000-0000-0000-0000-000000000238", "fcd_" + "e" * 48
CG = "c0ffee00-0000-4000-8000-00000000a238"
G = lambda mid: CG + "-%08x" % mid
QUEUED = []
NO_QUEUE = [False]
real = FS.rpc
def rpc(name, a):
    if name == "tally_check_queue":
        FS.ARGS.setdefault(name, []).append(a)
        if NO_QUEUE[0]: raise LookupError("PGRST202")
        QUEUED.append((a.get("p_source"), sorted(a.get("p_days") or []))); return {"ok": True, "queued": len(a.get("p_days") or [])}
    return real(name, a)
FS.rpc = rpc
FS.T["tally_companies"] += [{"firm_id": FIRM, "company": "MADE UP CO", "client_id": "c1", "book_id": BOOK}]
FS.T["tally_devices"].append({"id": DA, "firm_id": FIRM, "name": "MADEUP-PC", "key_hash": hashlib.sha256(KA.encode()).hexdigest(), "revoked": False, "info": {}, "version": "2.5.21"})
FS.T["tally_books"] += [{"book_id": BOOK, "firm_id": FIRM, "client_id": "c1", "company": "MADE UP CO", "from_date": "2026-04-01", "open_as_on": "2026-03-31"}]
FS.T["clients"] += [{"id": "c1", "firm_id": FIRM, "name": "MADE UP CO", "tally_name": "MADE UP CO", "gstin": "", "deleted": False}]
FS.T.setdefault("tally_days", []); FS.T.setdefault("tally_period_days", []); FS.T.setdefault("tally_check_days", [])
FS.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % FS.PORT, SUPABASE_SERVICE_ROLE_KEY=FS.SERVICE, SUPABASE_ANON_KEY="anon-key")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", INDEX], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True, cwd=SQLDIR)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body, key=KA):
    h = {"Content-Type": "application/json", "x-fincom-device": key}
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers=h)
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except ValueError: return e.code, {}
def VX(day, mid, lines=True):
    g = G(mid)
    x = '<VOUCHER REMOTEID="%s" VCHTYPE="Receipt" ACTION="Create"><DATE>%s</DATE><GUID>%s</GUID><ALTERID>%d</ALTERID><VOUCHERTYPENAME>Receipt</VOUCHERTYPENAME><VOUCHERNUMBER>%d</VOUCHERNUMBER>' % (g, day, g, mid + 5000, mid)
    if lines:
        x += ('<ALLLEDGERENTRIES.LIST><LEDGERNAME>Cash</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-100.00</AMOUNT></ALLLEDGERENTRIES.LIST>'
              '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Made Up Party</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>100.00</AMOUNT></ALLLEDGERENTRIES.LIST>')
    else:
        x += '<INVENTORYENTRIES.LIST><STOCKITEMNAME>Bolt</STOCKITEMNAME><ACTUALQTY> 5 Nos</ACTUALQTY></INVENTORYENTRIES.LIST>'
    return x + '</VOUCHER>'
def dayfile(day, mids, nolines=()):
    xml = "<ENVELOPE><BODY><IMPORTDATA><REQUESTDATA>" + "".join("<TALLYMESSAGE>%s</TALLYMESSAGE>" % VX(day, m, m not in nolines) for m in mids) + "</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>" if mids else ""
    one = {"day": day, "gz": base64.b64encode(gzip.compress(xml.encode())).decode(), "n": len(mids)}
    if not mids: one["empty"] = True
    return one
iso = lambda d: d[:4] + "-" + d[4:6] + "-" + d[6:]
head = lambda mid: [G(mid), mid, mid + 5000, "Receipt"]
def plist(day, mids, at, via="day"): FS.T["tally_period_days"].append({"book_id": BOOK, "firm_id": FIRM, "day": iso(day), "tally_n": len(mids), "heads": [head(m) for m in mids], "via": via, "counted_at": at})
def clist(day, mids, at, via="day"): FS.T["tally_check_days"].append({"book_id": BOOK, "firm_id": FIRM, "day": iso(day), "tally_n": len(mids), "heads": [head(m) for m in mids], "via": via, "listed_at": at})
def ingests(since): return {a["p_day"].replace("-", ""): a for a in (FS.ARGS.get("tally_ingest_day") or [])[since:]}
try:
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    base = {"version": "2.5.21", "bridge": {"id": "go-aaaaaa238238", "computer": "MADEUP-PC", "user": "madeup", "mode": "main", "runMode": "user", "version": "2.5.21"}, "company": "MADE UP CO"}
    # the lists: A empty in the file, named 2 by the period's list; C full file of 1, list names 2; B: older period list names 1,
    # newer check list names none; S: only a split list; N: no list; E: list names exactly the file's; R: an entry with no ledger line
    A, B, C, S, N, E, R = "20260423", "20260424", "20260425", "20260426", "20260427", "20260428", "20260429"
    plist(A, [11, 12], "2026-11-30T11:06:49+00:00")
    plist(B, [21], "2026-11-30T11:00:00+00:00"); clist(B, [], "2026-11-30T12:00:00+00:00")
    plist(C, [31, 32], "2026-11-30T11:00:00+00:00")
    plist(S, [41], "2026-11-30T11:00:00+00:00", via="split")
    clist(E, [51, 52], "2026-11-30T11:00:00+00:00")
    plist(R, [61, 62], "2026-11-30T11:00:00+00:00")
    n0 = len(FS.ARGS.get("tally_ingest_day") or []); q0 = len(FS.QUERIES)
    c, r = call(dict(base, kind="days", days=[dayfile(A, []), dayfile(B, []), dayfile(C, [31]), dayfile(S, []), dayfile(N, []), dayfile(E, [51, 52]), dayfile(R, [61, 62], nolines=(62,))]))
    got = ingests(n0)
    print("== 1. an empty day its newest whole list names entries of")
    a = got.get(A) or {}
    ok(c == 200 and A in (r.get("done") or []) and "p_empty" not in a and a.get("p_n") == 2, "no p_empty, p_n 2 (the list's entries the file lacks): a short read, nothing marked (%s %s)" % (c, {k: a.get(k) for k in ("p_n", "p_empty")}))
    print("== 2. a full day whose newest whole list names an entry the file lacks")
    cc = got.get(C) or {}
    ok(len(cc.get("p_vouchers") or []) == 1 and cc.get("p_n") == 2 and "p_empty" not in cc, "the file's one entry kept, p_n 2 (short: nothing marked) (%s)" % {k: cc.get(k) for k in ("p_n", "p_empty")})
    ok(QUEUED[:1] == [("delete", [iso(A), iso(C)])], "the two days queued for a check of their own, source 'delete', in one call (%s)" % QUEUED)
    print("== 3. as before where the list agrees, is not whole, or is not there")
    b = got.get(B) or {}; s_ = got.get(S) or {}; nn = got.get(N) or {}; e = got.get(E) or {}; rr = got.get(R) or {}
    ok(b.get("p_empty") is True and b.get("p_n") == 0, "a newer check list naming nothing beats the older period list: empty as before (%s)" % {k: b.get(k) for k in ("p_n", "p_empty")})
    ok(s_.get("p_empty") is True, "a list read type by type (split) is no whole list: empty as before (%s)" % {k: s_.get(k) for k in ("p_n", "p_empty")})
    ok(nn.get("p_empty") is True, "no list: empty as before (%s)" % {k: nn.get(k) for k in ("p_n", "p_empty")})
    ok(e.get("p_n") == 2 and "p_empty" not in e and len(e.get("p_vouchers") or []) == 2, "a list naming exactly the file's entries: the bridge's count kept (%s)" % e.get("p_n"))
    ok(rr.get("p_n") == 1 and len(rr.get("p_vouchers") or []) == 1, "an entry with no ledger line is in the file (not missing): the count as before, 1 of 1 (%s)" % rr.get("p_n"))
    ok(len(QUEUED) == 1, "nothing else queued (%s)" % QUEUED)
    print("== 5. one list read a batch")
    qs = [x for x in FS.QUERIES[q0:] if x[0] == "GET" and x[1].rsplit("/", 1)[1] in ("tally_period_days", "tally_check_days")]
    ok(sorted(x[1].rsplit("/", 1)[1] for x in qs) == ["tally_check_days", "tally_period_days"], "the period's and the check's lists read once each for the batch (%s)" % [x[1] for x in qs])
    print("== 4. the lists cannot be read; a cloud without the check queue")
    FS.FAIL_SELECT["tally_period_days"] = {"message": "canceling statement due to statement timeout", "code": "57014"}
    n0 = len(FS.ARGS.get("tally_ingest_day") or []); l0 = len(log)
    c, r = call(dict(base, kind="days", days=[dayfile(A, [])]))
    a = ingests(n0).get(A) or {}
    time.sleep(0.3)
    ok(c == 200 and a.get("p_empty") is True, "a list read that fails: as before (empty), never a failed ingest (%s %s)" % (c, {k: a.get(k) for k in ("p_n", "p_empty")}))
    ok(any("day lists" in l and "not read" in l for l in log[l0:]), "said in the log (%s)" % [l.strip()[:120] for l in log[l0:] if "list" in l][:2])
    del FS.FAIL_SELECT["tally_period_days"]
    NO_QUEUE[0] = True
    n0 = len(FS.ARGS.get("tally_ingest_day") or [])
    c, r = call(dict(base, kind="days", days=[dayfile(A, [])]))
    a = ingests(n0).get(A) or {}
    ok(c == 200 and A in (r.get("done") or []) and a.get("p_n") == 2 and "p_empty" not in a, "a cloud without tally_check_queue: still a short read, the ingest goes on (%s %s)" % (c, {k: a.get(k) for k in ("p_n", "p_empty")}))
    print("== 6. (the review of e644d0cac, 3) a check already open is left to it; a person's check keeps its source")
    NO_QUEUE[0] = False
    P1, P2, P3, P4 = "20260501", "20260502", "20260503", "20260504"
    for d_ in (P1, P2, P3, P4): plist(d_, [71, 72], "2026-11-30T11:00:00+00:00")
    FS.T["tally_check_days"] += [{"book_id": BOOK, "firm_id": FIRM, "day": iso(P1), "source": "fill", "done_at": None, "upload_at": None},                       # open: left to it
                                 {"book_id": BOOK, "firm_id": FIRM, "day": iso(P2), "source": "check", "done_at": "2026-12-01T10:00:00+00:00", "upload_at": None},   # a person's, done
                                 {"book_id": BOOK, "firm_id": FIRM, "day": iso(P3), "source": "post", "done_at": "2026-12-01T10:00:00+00:00", "upload_at": None}]    # FinCom's own, done
    q0 = len(QUEUED)
    c, r = call(dict(base, kind="days", days=[dayfile(P1, []), dayfile(P2, []), dayfile(P3, []), dayfile(P4, [])]))
    got6 = sorted(QUEUED[q0:])
    ok(c == 200 and got6 == [("check", [iso(P2)]), ("delete", [iso(P3), iso(P4)])],
       "the open fill day not queued again; the person's done check opened again as 'check'; FinCom's own and a new day as 'delete' (%s)" % got6)
finally:
    fn.kill()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
