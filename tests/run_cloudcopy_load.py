"""python3 run_cloudcopy_load.py - "Could not bring in the cloud copy" (staging 18-Dec-2026, Safari): the cloud copy brought in
over books already here, in Chromium and in WebKit (Safari's engine; PLAYWRIGHT_BROWSERS_PATH_WEBKIT, default
/tmp/pw-webkit, skipped when not installed). Made-up books only. FinCom's cloud is answered by page.route.
Scenario (as the client's book stood on staging): books here up to 29-Nov; the cloud since has 30-Nov (entries, one of them a
Payroll voucher), and December's days are every one empty (the bridge's 23-byte gzip of nothing); the ledgers changed
(ledgersAt), 3 new entries the bridge sent.
Checks, per browser:
  1. the load ends with no error (TCloud.loadErr empty, no "Could not bring in the cloud copy" toast); 1b. again with every
     month read from this browser's copy, every day answered at once (two of the 16 readers took the last day and the one
     after it: "undefined is not an object (evaluating 'x.day')", src/js/49-tally-cloud.js loadNow);
  2. the new entries are in the books, meta.cloud has every day, meta.copy.seen moved on;
  3. a failure inside the load is reported to Sentry (window.__fincomReport) with its stack, and the toast names it;
  4. no page errors."""
import os, sys, json, gzip, threading, functools, http.server
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("CCL_PORT") or 8519)
WEBKIT = os.environ.get("PLAYWRIGHT_BROWSERS_PATH_WEBKIT", "/tmp/pw-webkit")
ONLY = os.environ.get("CCL_BROWSER", "")
import cloud_books
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
STAGE = "https://qbocskaiewaxqcvaunzc.supabase.co"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

GSTIN = "09AAKCZ9999Q1Z5"
def mk(i, day, typ="Payment", party="Demo Vendor", amt=1000.0, extra=None):
    v = {"id": "zz-guid-%04d" % i, "date": day, "type": typ, "no": str(i), "party": party, "narr": "made-up %d" % i, "cmp": GSTIN,
         "ent": [{"l": party, "a": -amt}, {"l": "Demo Bank", "a": amt}]}
    if extra: v.update(extra)
    return v
HERE_V = [mk(i, "202611%02d" % (1 + i % 29)) for i in range(40)]
# 30-Nov: two payments and a Payroll voucher (its employees' lines as Tally's day book gives a payroll voucher's ledgers)
NEW_V = [mk(100, "20261130"), mk(101, "20261130", "Receipt", "Demo Customer", 2500.0),
         mk(102, "20261130", "Payroll", "Salary Payable", 30000.0, {"ent": [{"l": "Basic Salary", "a": -30000.0}, {"l": "Salary Payable", "a": 30000.0}]})]
by_day = {}
for v in HERE_V + NEW_V: by_day.setdefault(v["date"], []).append(cloud_books.voucher(v))
DEC = ["202612%02d" % d for d in range(1, 18)]
GO_EMPTY = bytes.fromhex("1f8b08000000000000ff010000ffff0000000000000000")   # Go's compress/gzip of nothing (23 bytes)
AT0, AT1 = "2026-11-29T10:00:00+00:00", "2026-12-17T13:06:31+00:00"
DAYS = [{"day": d, "n": len(by_day[d]), "at": AT1 if d == "20261130" else AT0} for d in sorted(by_day)] + [{"day": d, "n": 0, "at": AT1} for d in DEC]
LED = [{"name": n, "parent": p, "open": 0} for n, p in [("Demo Vendor", "Sundry Creditors"), ("Demo Customer", "Sundry Debtors"), ("Demo Bank", "Bank Accounts"),
                                                       ("Basic Salary", "Indirect Expenses"), ("Salary Payable", "Current Liabilities")]]
def iso(d): return d[:4] + "-" + d[4:6] + "-" + d[6:]
HEADS = [{"guid": v["id"], "day": iso(v["date"]), "alter_id": 900 + k, "vtype": v["type"], "vno": v["no"], "party": v["party"], "narration": v["narr"], "cancelled": False, "optional": False,
          "deleted_at": None, "gstin": "", "pos": "", "ref": "", "ref_date": None, "cmp_gstin": GSTIN, "irn": "", "irn_ack_date": None, "tds_tally": None, "tds_tally_alter_id": None}
         for k, v in enumerate(NEW_V)]
LINES = [{"guid": v["id"], "ledger": e["l"], "amount": e["a"], "hsn": None, "rate": None} for v in NEW_V for e in v["ent"]]
THIN = [{"guid": v["id"], "alter_id": 100, "deleted_at": None, "tds_tally_alter_id": None} for v in HERE_V] + [{"guid": h["guid"], "alter_id": h["alter_id"], "deleted_at": None, "tds_tally_alter_id": None} for h in HEADS]
THIN.sort(key=lambda x: x["guid"])
calls = []
def route(r):
    from urllib.parse import urlparse, parse_qs, unquote
    u = urlparse(r.request.url); path = u.path; q = unquote(u.query); calls.append(path.rsplit("/", 1)[-1] + "?" + q[:80])
    qs = parse_qs(u.query); off = int((qs.get("offset") or ["0"])[0]); lim = int((qs.get("limit") or ["100000"])[0])
    j = lambda o: r.fulfill(status=200, content_type="application/json", body=json.dumps(o))
    pg_ = lambda rows: rows[off:off + lim]
    want = None
    if "guid=in.(" in q: want = set(x.strip('"') for x in q.split("guid=in.(", 1)[1].split(")", 1)[0].split(","))
    if path.endswith("/rpc/tally_status"):
        return j([{"book": "bkz", "company": "Demo Co", "from": "2026-04-01", "openAsOn": "2026-03-31", "ledgersAt": "2026-12-18T09:49:41Z", "daysAt": AT1,
                   "state": {"phase": "live", "seen": "2026-12-17T13:06:33"}, "days": len(DAYS), "entries": len(HERE_V) + len(NEW_V), "to": "2026-12-17"}])
    if path.endswith("/rpc/tally_days_list"): return j(pg_(DAYS))
    if "/storage/v1/object/authenticated/tally-days/" in path:
        d = path.rsplit("/", 1)[1][:8]
        body = GO_EMPTY if d in DEC else gzip.compress(("<ENVELOPE><BODY><DATA>" + "".join(by_day.get(d, [])) + "</DATA></BODY></ENVELOPE>").encode("utf-8"))
        return r.fulfill(status=200, content_type="application/gzip", body=body)
    if path.endswith("/tally_recorder_lines"):
        if "select=applied_at" in q: return j([{"applied_at": "2026-12-18T09:40:00+00:00"}])
        return j(pg_([{"object_guid": h["guid"]} for h in HEADS]))
    if path.endswith("/tally_vouchers"):
        if "select=guid,alter_id,deleted_at" in q: return j(pg_(THIN))
        return j(pg_([h for h in HEADS if not want or h["guid"] in want]))
    if path.endswith("/tally_lines"): return j(pg_([l for l in LINES if not want or l["guid"] in want]))
    if path.endswith("/tally_ledgers"): return j(pg_(LED))
    return j([])

BOOKS = r"""async (o) => {
  const c = newCompany({name: "Zeta Demo Consulting Pvt Ltd", gstin: o.gstin}); c.tallyName = "Demo Co"; S.companies[c.id] = c;
  S.data[c.id] = {parties: {}, entries: {}, loaded: true}; S.coId = c.id; S.view = "company"; S.tab = "books"; S.booksTab = "tds"; S.loadingCo = false;
  Cloud.setSess({access_token: "t", refresh_token: "r", at: Date.now(), expires_in: 3600}); Cloud.st.firm = "f-demo"; Cloud.st.state = "on";
  try { Live.start = () => {}; } catch (e) {}
  const res = await Books.importDayBook(new Blob([o.xml], {type: "text/xml"}));
  const b = {cid: c.id, loading: false, challans: [], alloc: {}, vouchers: res.vouchers, map: Books.mapLedgers(res.vouchers, {}), meta: {}};
  b.vouchers.forEach(v => { v.alt = 100; });
  TallyRead.balances(b, {ledgers: o.led.map(l => ({name: l.name, parent: l.parent, open: "0", close: ""}))}, "20260401", "20261129");
  b.meta = {from: "20260401", to: "20261129", gstins: [o.gstin], cloud: {book: "bkz", company: "Demo Co", ledgersAt: "2026-12-09T05:00:00Z", days: o.known, at: "2026-12-10T12:42:10Z"},
    copy: {book: "bkz", seen: "2026-12-10T12:42:10.525067+00:00", at: "2026-12-10T12:42:10Z", daysAt: "", fullAt: "2026-12-10T12:42:10Z"}};
  S.books = b; render();
  window.__toasts = []; const t0 = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  window.__reports = []; window.__fincomReport = (e, g) => { window.__reports.push({g: String(g || ""), m: String((e && e.message) || e), stack: String((e && e.stack) || "")}); };
  window.__dayText = {}; const d0 = TCloud.day; TCloud.__d0 = d0;
  TCloud.day = async function (bk, d) { const t = await d0.apply(this, arguments); window.__dayText[d] = t; return t; };
  return b.vouchers.length;
}"""
LOAD = r"""async () => { const n0 = S.books.vouchers.length; let r = null, thrown = "";
  try { r = await TCloud.load(true, true); } catch (e) { thrown = String((e && e.stack) || e); }
  const e = TCloud.loadErr; return {r, thrown, n0, n: S.books.vouchers.length, err: e ? String(e.message || e) : "", stack: e && e.stack ? String(e.stack) : "", toasts: window.__toasts.slice(),
    reports: window.__reports.slice(), days: Object.keys((S.books.meta.cloud || {}).days || {}).length, seen: (S.books.meta.copy || {}).seen || ""}; }"""
# every month read again, each day answered at once from this browser's copy (the days the first load kept): the race of
# 18-Dec-2026 (two workers both took the last day) whatever the engine's timing
AGAIN = r"""async () => { window.__toasts = []; const d0 = TCloud.day; TCloud.day = function (bk, d) { return Promise.resolve(window.__dayText[d] || ""); };
  S.books.meta.cloud.days = {}; let thrown = "";
  try { await TCloud.load(true, true); } catch (e) { thrown = String(e); } finally { TCloud.day = d0; }
  const e = TCloud.loadErr; return {err: e ? String(e.message || e) : thrown, toasts: window.__toasts.slice(), days: Object.keys((S.books.meta.cloud || {}).days || {}).length, n: S.books.vouchers.length}; }"""
# a failure inside the load (made here: one step of it throws): said with what it was, and sent to Sentry with its stack
BREAK = r"""async () => { window.__toasts = []; window.__reports = []; const f = Books.mapLedgers; Books.mapLedgers = function () { const x = null; return x.ent; };
  S.books.meta.cloud.days = {}; S.books.meta.cloud.ledgersAt = "old";
  try { await TCloud.load(true, true); } finally { Books.mapLedgers = f; }
  return {toasts: window.__toasts.slice(), reports: window.__reports.slice()}; }"""

def run(name, launch):
    print("\n== " + name, flush=True)
    errors = []
    br = launch(); pg = br.new_page(viewport={"width": 1400, "height": 1000}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route(STAGE + "/**", route)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
    here = [d for d in sorted(by_day) if d != "20261130"]
    xml = "<ENVELOPE><BODY><DATA>" + "".join("".join(by_day[d]) for d in here) + "</DATA></BODY></ENVELOPE>"
    n = pg.evaluate(BOOKS, {"gstin": GSTIN, "xml": xml, "led": LED, "known": {d: AT0 for d in here}})
    ok(n == len(HERE_V), "%s: made-up books here: %d entries up to 29-Nov" % (name, n))
    del calls[:]
    r = pg.evaluate(LOAD)
    if r["err"] or r["thrown"]: print("    the load's error:", r["err"] or r["thrown"]); print("    " + (r["stack"] or "")[:1500].replace("\n", "\n    "))
    ok(not r["err"] and not r["thrown"] and not any("cloud copy" in t for t in r["toasts"]), "%s: 1. the load ends with no error (%s)" % (name, r["err"] or r["thrown"] or "none"))
    ok(r["n"] == len(HERE_V) + len(NEW_V) and r["days"] == len(DAYS) and r["seen"].startswith("2026-12-18T09:40"),
       "%s: 2. the new entries are in (%d -> %d), every day kept (%d of %d), the last look moved on (%s)" % (name, r["n0"], r["n"], r["days"], len(DAYS), r["seen"]))
    a = pg.evaluate(AGAIN)
    ok(not a["err"] and not any("cloud copy" in t for t in a["toasts"]) and a["days"] == len(DAYS) and a["n"] == len(HERE_V) + len(NEW_V),
       "%s: 1b. every month read again, all %d days answered at once from this browser's copy: no error (%s), every day kept (%d), the entries kept (%d)" % (name, len(DAYS), a["err"] or "none", a["days"], a["n"]))
    b = pg.evaluate(BREAK)
    rep = [x for x in b["reports"] if x["g"] == "CloudCopy"]
    ok(rep and "ent" in rep[0]["m"] and len(rep[0]["stack"]) > 20 and any("cloud copy" in t for t in b["toasts"]),
       "%s: 3. a failure inside the load is sent to Sentry with its stack (%s) and said (%s)" % (name, (rep[0]["m"] if rep else "nothing sent"), b["toasts"][-1:] if b["toasts"] else "no toast"))
    ok(not errors, "%s: 4. no page errors%s" % (name, "" if not errors else ": " + errors[0]))
    br.close()

from playwright.sync_api import sync_playwright
os.environ["PLAYWRIGHT_BROWSERS_PATH"] = os.environ.get("PLAYWRIGHT_BROWSERS_PATH") or "/opt/pw-browsers"
if ONLY != "webkit":
    with sync_playwright() as p: run("chromium", lambda: p.chromium.launch())
if ONLY != "chromium":
    if os.path.isdir(WEBKIT):
        os.environ["PLAYWRIGHT_BROWSERS_PATH"] = WEBKIT
        with sync_playwright() as p: run("webkit", lambda: p.webkit.launch())
    else: print("\n== webkit: skipped (no WebKit at %s)" % WEBKIT)
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
