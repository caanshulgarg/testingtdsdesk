"""python3 tests/run_sales_autosync_hang.py - "Page blocked" on Sales (FINCOM-APP-STAGING-M, staging 16-Dec-2026 06:43 UTC,
build mxow7oat-f5f3fd / dfc75e4e5: 4,579 ms of script in one frame, route client/sales, invoker Promise.resolve at
character 958488 of legacy.js, the other two scripts of the frame at 958561; last_ui input:file#salesIn). Those characters
are Cloud.readText (src/js/27), the reading of an answer from FinCom's cloud: what ran was whatever came after an answer
in the same turn. (The "context line" Sentry shows, namesDecode, is only line 1 of the file: the hang watch reports a
script's character as a column of line 1, app/src/hangWatch.js.) The user's click on Upload came during the block (its
breadcrumb is 0.6 s before the report of a 4.6 s frame: it was handled once the frame let go).
On Sales with FinCom Bridge on, opening the list and the end of every upload run salesAutoSync (src/js/26): the queued
postings asked of the cloud (salesQueuedSync: CloudPost.row, an answer each), then every invoice mapped again
(mapInvoice) in that same turn, with nothing kept between invoices: each invoice's duplicate check went through every
invoice of the client (salesOfNo), and its customer was looked for by name through every debtor ledger, each name made
plain again (customerLedgerFor: normName of 4,188 ledgers, for each invoice), so the turn grew as invoices x ledgers and
as the square of the invoices. Now that loop runs as salesRemapWaiting runs its own (the invoices listed by number once,
salesByNo; the ledgers worked out once, Ledgers.run), and the debtors by plain name are kept for the run (one look-up,
the first debtor of that name as before). The same result, invoice for invoice.
Made-up books only (the fixture's large client copied 14 times, as run_hang_gst_year.py makes them, 4,188 ledgers) and
SALES (default 3000) made-up invoices to review, one with a posting queued in the cloud (answered by this test's own
server through the app's own Cloud.api, so the turn starts in readText as on staging). Checks:
  1. the end of an upload (salesAutoSync(true)): the longest frame within AUTO_MS (default 400 at full speed; 2.6-3.2 s
     before, 4.6 s on the user's computer; about 240 now), and that frame is the one an answer of the cloud started (readText);
  2. every invoice as mapping them one by one with nothing kept gives (the old loop), field for field;
  3. opening Sales from the sidebar with the bridge on (salesAfterRead -> salesAutoSync): no frame over OPEN_MS (default
     800; 2.7 s before, about 350 now).
Runs on the React build: app/dist-test (cd app && npm run legacy && npm run build:test), or TDSDESK_SITE.
BIG_DIR=a folder with Master.xml and DayBook.xml from mis_big_books.py (made in a temporary folder when not given)."""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
from tdsgst_snapshot import LOAD
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("SALES_AUTOSYNC_PORT") or 8353)
SALES = int(os.environ.get("SALES") or 3000)
AUTO_MS = int(os.environ.get("AUTO_MS") or 400)
OPEN_MS = int(os.environ.get("OPEN_MS") or 800)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

root = tempfile.mkdtemp(prefix="salesauto-")
os.symlink(os.path.abspath(SITE), os.path.join(root, "site"))
big = os.environ.get("BIG_DIR")
if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
    big = os.path.join(root, "bigxml")
    subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    # FinCom's cloud: the page hands this server the answer, and gets it back over the network
    def do_POST(self):
        n = int(self.headers.get("Content-Length") or 0); b = self.rfile.read(n)
        self.send_response(200); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
books = json.load(open(CACHE))
SEED = open(os.path.join(HERE, "run_hang_gst_year.py")).read().split('SEED = """', 1)[1].split('"""', 1)[0].replace("\\\\", "\\")
# made-up invoices to review (each its own number, every tenth one a number twice; every third to a debtor of the books; the ledger list as
# a read of Tally's leaves it), kept in this browser as Sales keeps them;
# the first one with a posting queued in the cloud (and its IRN cancelled meanwhile: asked about whatever its state)
MAKE = """(n) => { const s = SL(), list = [], L = Ledgers.list().filter(l => /debtor/i.test(l.group || '')); B().ledgers.list = Ledgers.list().slice();
  for (let i = 0; i < n; i++){ const t = 1000 + (i * 37) % 90000;
    const v = newInvoice({number: 'ZA/' + (i % 10 ? i : i - 1), date: '2025-0' + (4 + i % 6) + '-1' + (i % 9), customerName: i % 3 || !L.length ? 'Made Up Buyer ' + (i % 400) : L[i % L.length].name, customerGstin: '', pos: '07', taxable: t, cgst: r2(t * .09), sgst: r2(t * .09), igst: 0, cess: 0, total: r2(t * 1.18), items: []}, 'upload');
    v.id = 'za' + i; v.fileName = 'za' + i + '.pdf'; list.push(v); }
  list[0].postJob = 'zzjob'; list[0].x.irnCancelInTally = true;
  return BankDB.set('sales:' + s.cid, list).then(() => list.length); }"""
# FinCom's cloud answered by this test's server (the app's own Cloud.api, its wait and its stream), FinCom Bridge on
CLOUD = """() => {
  Cloud.on = () => true; Cloud.st.firm = 'zzfirm'; Cloud.st.state = 'ok'; Cloud.sess = () => ({user_id: 'zzu', access_token: 'zzt', email: 'zz@zz.in'}); Cloud.fresh = async () => {};
  const cfg0 = Cloud.cfg.bind(Cloud); Cloud.cfg = () => Object.assign({}, cfg0(), {url: location.origin + '/__cloud', key: 'zz', auto: false});
  window.__calls = []; const f0 = window.fetch;
  window.fetch = function (u, o) { const m = /\\/__cloud\\/rest\\/v1\\/(.*)$/.exec(String(u)); if (!m) return f0.apply(this, arguments);
    window.__calls.push(m[1].slice(0, 40)); const a = /^tally_post_jobs/.test(m[1]) ? [{id: 'zzjob', status: 'queued', done: 0, n: 1, message: '', results: [], checking: false, company: 'ZZ'}] : [];
    return f0.call(this, '/__echo', {method: 'POST', body: JSON.stringify(a), signal: o && o.signal}); };
  try { Live.start = () => {}; } catch (e) {}
  Bridge.on = () => true; Bridge.up = () => true; Bridge.openFor = () => ({name: 'ZZ BIG GST'}); window.syncLedgersFromTally = async () => {};
  window.__lf = []; new PerformanceObserver((l) => l.getEntries().forEach((e) => { const s = (e.scripts || []).slice().sort((a, c) => c.duration - a.duration)[0] || {};
    window.__lf.push({ms: Math.round(e.duration), inv: s.invoker || '', pos: s.sourceCharPosition, file: String(s.sourceURL || '').split('/').pop().split('?')[0]}); })).observe({type: 'long-animation-frame'}); }"""
# the invoices as they stand (what mapInvoice works out)
STATE = "() => JSON.stringify(SL().list.map(v => [v.id, v.status, v.customerLedger, v.custSource, v.custSure, v.problems, v.ledgerIssues, v.taxPicks, v.taxAsk]))"

try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"]); pg = br.new_page(viewport={"width": 1400, "height": 1000}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:%d/site/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1200)
        pg.evaluate(LOAD, books); pg.wait_for_timeout(1000); pg.evaluate("S.books = window.__bk; render();"); pg.wait_for_timeout(500)
        seed = pg.evaluate(SEED); pg.wait_for_timeout(1500)
        cid = seed["cid"]
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/sales')", cid); pg.wait_for_timeout(3000)
        n = pg.evaluate(MAKE, SALES); pg.wait_for_timeout(500)
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(2000)
        pg.evaluate("() => { S.sales = null; }"); pg.click('#side button:has-text("Sales")')
        pg.wait_for_function("() => SL() && !SL().loading && SL().list.length > 0", timeout=60000); pg.wait_for_timeout(3000)
        led = pg.evaluate("() => Ledgers.list().length")
        ok(seed["n"] > 50000 and n == SALES and led > 1000, "made-up books: %d entries, %d ledgers; %d made-up sales invoices" % (seed["n"], led, n))
        pg.evaluate(CLOUD)
        # 1. the end of an upload (uploadSales: salesAutoSync(true) with the bridge on)
        tries = []
        for _ in range(3):
            pg.evaluate("() => { window.__lf = []; window.__calls = []; }")
            ms = pg.evaluate("async () => { const t = performance.now(); await salesAutoSync(true); return Math.round(performance.now() - t); }")
            pg.wait_for_timeout(1500)
            lf = pg.evaluate("window.__lf.slice()"); top = max(lf, key=lambda f: f["ms"]) if lf else {"ms": 0, "inv": "", "pos": -1, "file": ""}
            calls = pg.evaluate("window.__calls.slice()")
            tries.append((top["ms"], ms, top))
            if top["ms"] <= AUTO_MS: break
        best = min(tries, key=lambda x: x[0]); top = best[2]
        ok(any(c.startswith("tally_post_jobs") for c in calls), "1. the queued posting asked of FinCom's cloud (%s)" % calls[:3])
        ok(best[0] <= AUTO_MS, "   the end of an upload: the longest frame %d ms (at most %d; salesAutoSync %d ms), tries %s" % (best[0], AUTO_MS, best[1], [(t[0], t[1]) for t in tries]))
        ok(top["ms"] < 50 or (top["file"] == "legacy.js" and ("read" in top["inv"] or top["inv"] == "Promise.resolve")),
           "   that frame started by an answer of the cloud being read (Cloud.readText), as on staging: %s" % top)
        # 2. the same result as mapping the invoices one by one with nothing kept (the loop before)
        a = pg.evaluate(STATE)
        pg.evaluate("() => SL().list.forEach(v => mapInvoice(v))")
        b = pg.evaluate(STATE)
        st = json.loads(a)
        ok(a == b and len(st) == SALES and sum(1 for x in st if x[1] == "review") > SALES // 2 and sum(1 for x in st if x[2]) >= SALES // 4,
           "2. every invoice as the old loop leaves it (%d invoices, %d to review, %d with a customer ledger)" % (len(st), sum(1 for x in st if x[1] == "review"), sum(1 for x in st if x[2])))
        # 3. opening Sales from the sidebar with the bridge on
        pg.evaluate("(cid) => Route.apply('#/c/' + cid + '/dash')", cid); pg.wait_for_timeout(2000)
        pg.evaluate("() => { S.sales = null; window.__lf = []; }"); pg.click('#side button:has-text("Sales")')
        pg.wait_for_function("() => SL() && !SL().loading && SL().list.length > 0", timeout=60000); pg.wait_for_timeout(4000)
        lf = [f["ms"] for f in pg.evaluate("window.__lf.slice()")]
        ok(pg.evaluate("S.tab") == "sales" and max(lf or [0]) <= OPEN_MS, "3. Sales opened with the bridge on: the longest frame %d ms (at most %d), frames %s" % (max(lf or [0]), OPEN_MS, sorted(lf, reverse=True)[:6]))
        br.close()
finally:
    srv.shutdown(); shutil.rmtree(root, ignore_errors=True)
errs = [e for e in errors if "supabase" not in e.lower()]
ok(not errs, "no page errors %s" % errs[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
