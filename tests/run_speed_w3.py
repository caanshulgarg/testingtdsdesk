"""python3 tests/run_speed_w3.py - UX wave 3, speed: the page's longest task on the main flows, on made-up books of a
realistic size, at a 4x slower CPU (Sentry "Page blocked", FINCOM-APP-STAGING-K, G, M, H, 1C, 1J, 1K; the audit: "loading
4,620 vouchers takes 2.85 s on the main thread").

Made-up data only: the fixture's large client (tests/mis_big_books.py: 3,697 entries, 4,188 ledgers) copied COPIES times
(5: 18,485 entries over the years before and after, as run_hang_gst_year.py makes them), 8 more clients, 1,500 bills
(run_freeze_speed.py's BILLS_JS) and 1,000 bank lines in three statements with written rules (run_freeze_speed4.py's
BANK_JS), kept in this browser's store; the page reloaded, so the books are read from the store when the client opens.
Each flow is timed with a long-task observer (tasks over 50 ms) at CPU times slower (Emulation.setCPUThrottlingRate),
tried up to TRIES times (a shared machine), the best kept and every try said; the total blocking time (each task's time
over 50 ms) said with it.

Checks:
  B1. the books read from this browser's store by the small worker (app/src/lib/booksRead.js) are the records the store
      gives here (IDBStore.gets as before), value for value (JSON) and in their order, for the large client and a small
      one; and the worker did read them;
  T1. the large client opened from Today (the sidebar's "Back to" card, its books only in the store): every task within
      LONG_MS (300) - 380-520 ms before (the store's read of the books in one task, then the ledger matching and the
      Overview's drawing in one);
  A1. TDSAdj.list (src/js/89) in a drawing, every year, quarter and form, the same as outside one (afresh, as before);
  T2. the TDS page drawn again (render()): within LONG_MS;
  T3. Bank, GST and Transactions drawn again: within LONG_MS;
  (told) the first opening of Purchase, Bank, GST, TDS, Transactions, Daily Check, the Tally page and Today, with their
      longest task and total blocking time (most of each is the page's own figures worked out the first time and the
      browser laying the page out: not checked).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_speed_w3.py
  SPEED_CPU (4), LONG_MS (300), TRIES (3), COPIES (5), BIG_DIR (a folder with mis_big_books.py's Master.xml and DayBook.xml)"""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("SPEED_W3_PORT") or 8457)
CPU = float(os.environ.get("SPEED_CPU") or 4)
LONG_MS = int(os.environ.get("LONG_MS") or 300)
TRIES = int(os.environ.get("TRIES") or 3)
COPIES = int(os.environ.get("COPIES") or 5)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def part(f, name):
    return open(os.path.join(HERE, f)).read().split(name + ' = """', 1)[1].split('"""', 1)[0]
SEED = part("run_hang_gst_year.py", "SEED").replace("\\\\", "\\").replace("j < 14", "j < %d" % COPIES)
assert "j < %d" % COPIES in SEED
MORE, BANK_JS = part("run_freeze_speed4.py", "MORE"), part("run_freeze_speed4.py", "BANK_JS")
BILLS_JS = part("run_freeze_speed.py", "BILLS_JS")
BOOT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the long tasks from now on, [start, ms]
WATCH = """() => { window.__lt = []; if (!window.__lto){ window.__lto = new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lt || []).push([Math.round(e.startTime), Math.round(e.duration)])));
  window.__lto.observe({type: 'longtask'}); } }"""
SIDE = "(w) => { const b = document.querySelector('.side-link[data-side=\"' + w + '\"]'); if (!b) throw new Error('no sidebar item ' + w); b.click(); }"
OPENED = "() => S.view === 'company' && !!S.books && !S.books.loading && S.books.cid === S.coId"
# B1: the books' records read by the worker and as before
SAME_READ = """async (cid) => { const g = IDBStore.gets; if (!g.viaWorker) return {err: "no worker read in this build"};
  const keys = Books.K(cid).filter((k, i) => i !== 2), n0 = g.took;
  const a = await IDBStore.gets(keys), b = await g.here.call(IDBStore, keys), J = (x) => JSON.stringify(x === undefined ? "undefined" : x);
  const ra = a.map(J), rb = b.map(J);
  return {same: ra.every((x, i) => x === rb[i]) && ra.length === rb.length, took: g.took - n0, n: ((a[0] || {}).v || []).length, keys: Object.keys((a[1] || {}).d || {}).length,
    order: JSON.stringify(Object.keys((a[1] || {}).d || {})) === JSON.stringify(Object.keys((b[1] || {}).d || {})), len: ra.reduce((s, x) => s + x.length, 0)}; }"""
# A1: TDSAdj.list in a drawing (memoScope) against outside one
ADJ = """() => { if (typeof TDSAdj !== "object") return {err: "TDSAdj not loaded"}; const fys = [...new Set(S.books.vouchers.map(v => TDS.fyOf(v.date)))].sort(), out = [];
  fys.forEach(fy => ["Q1", "Q2", "Q3", "Q4"].forEach(q => ["26Q", "27Q", "24Q", "27EQ", ""].forEach(f => out.push([fy, q, f]))));
  const fresh = out.map(([fy, q, f]) => JSON.stringify(TDSAdj.list(fy, q, f))), kept = memoScope(() => out.map(([fy, q, f]) => JSON.stringify(TDSAdj.list(fy, q, f))));
  return {n: out.length, same: fresh.every((x, i) => x === kept[i]), found: fresh.filter(x => x !== "[]").length, items: fresh.reduce((s, x) => s + JSON.parse(x).length, 0)}; }"""
# made-up TDS ledger adjustments (a journal: TDS ledger Cr, Round Off Dr, no party), two a month, so A1 has some to find
ADJ_SEED = """() => { const b = S.books, tds = Object.keys(b.map || {}).filter(n => /tds/i.test(n)).slice(0, 3); if (!tds.length) return 0; let k = 0;
  const ms = [...new Set(b.vouchers.map(v => String(v.date).slice(0, 6)))];
  ms.forEach((m, i) => { for (let j = 0; j < 2; j++){ const a = r2(0.37 + i + j / 10);
    b.vouchers.push({id: "zzadj" + m + j, date: m + "1" + j, type: "Journal", no: "", narr: "", ent: [{l: tds[(i + j) % tds.length], a: a}, {l: "Round Off", a: -a}]}); k++; } });
  b.vouchers.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0); Books.touch(b); return k; }"""

# a made-up GSTR-2B for each month of 2025-26 (N lines a month, suppliers the books do not have), as GST2B reads them
# (S.books.twoBs: itc_books.py's shape), so GST › Filed vs books › 2B vs books has a year of lines in 2B, not in the books
TWOB_SEED = """(n) => { const b = S.books, g = (CO(b.cid) || {}).gstin || "07AAGCL4827M1Z3", reg = g.slice(0, 2); b.twoBs = b.twoBs || {}; let k = 0;
  for (let i = 0; i < 12; i++){ const y = i < 9 ? 2025 : 2026, m = String((i + 3) % 12 + 1).padStart(2, "0"), ym = y + m, per = m + y, rows = [];
    for (let j = 0; j < n; j++){ const s = "07AAZPQ" + String(1000 + (j * 7 + i) % 9000) + "K1Z", gs = s + gstinCheckChar(s + "0"), no = "ZB/" + i + "/" + j, d = ym + String(1 + j % 27).padStart(2, "0"), tx = 1000 + (j * 37) % 50000, c = r2(tx * 0.09);
      rows.push({no, noN: no.replace(/[^A-Z0-9]/gi, ""), ym, dir: 1, ims: "N", key: per + "|b2b|" + gs + "|" + no + "|" + d, pos: reg, rcm: false, sec: "b2b", typ: "R", val: r2(tx + 2 * c), cess: 0, cgst: c, sgst: c, igst: 0,
        date: d, gstin: gs, party: "Zz Made Up Supplier " + ((j * 7 + i) % 9000), itcavl: "Y", taxable: tx}); k++; }
    b.twoBs[g + "|" + per] = {ym, gstin: g, period: per, rows}; }
  return k; }"""
RECON_ROWS = "() => { const t = document.querySelector('#recon2b'); return t ? {rows: t.querySelectorAll('tbody tr[data-no]').length, foot: (t.querySelector('tfoot') || {}).innerText || '', grow: !!t.querySelector('tr[data-lt-grow]')} : null; }"

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

def measure(pg, cdp, act, wait, before=None, ready=None, label="", tries=None):
    """best of TRIES: (longest, tbt, every try's longest)"""
    got = []
    for k in range(tries or TRIES):
        if before: before(k)
        pg.evaluate(WATCH)
        if CPU > 1: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU})
        try:
            act()
            if ready:
                try: pg.wait_for_function(ready, timeout=60000, polling=250)
                except Exception: print("    (%s: not ready in 60 s)" % label)
            pg.wait_for_timeout(wait)
        finally:
            cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
        lt = pg.evaluate("window.__lt.splice(0)")
        got.append((max([d for s, d in lt] + [0]), sum(max(0, d - 50) for s, d in lt)))
        if got[-1][0] <= LONG_MS: break
    b = min(got)
    return b[0], b[1], [g[0] for g in got]

root = tempfile.mkdtemp(prefix="speedw3-")
try:
    os.symlink(os.path.abspath(SITE), os.path.join(root, "review"))
    big = os.environ.get("BIG_DIR")
    if not big or not os.path.exists(os.path.join(big, "DayBook.xml")):
        big = os.path.join(root, "bigxml")
        subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), big], check=True, stdout=subprocess.DEVNULL)
    os.symlink(os.path.abspath(big), os.path.join(root, "__big"))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=root)); srv.handle_error = lambda *a: None
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch(args=["--js-flags=--max-old-space-size=8192"])
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, service_workers="block"); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        cdp = ctx.new_cdp_session(pg)
        pg.goto("http://localhost:%d/review/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(1200)
        seed = pg.evaluate(SEED); pg.wait_for_timeout(2000); cid = seed["cid"]
        nadj = pg.evaluate(ADJ_SEED); n2b = pg.evaluate(TWOB_SEED, 300)
        ncl = pg.evaluate(MORE, 8); pg.wait_for_timeout(500)
        nb = pg.evaluate(BILLS_JS, 1500); nk = pg.evaluate(BANK_JS, 1000)
        pg.evaluate("""async () => { S.books.misCfg = {freq: 'off'}; Object.values(S.companies).forEach(c => Store.saveCompany(c));
          Object.keys(S.data).forEach(id => Object.values(S.data[id].entries || {}).forEach(e => Store.saveEntry(id, e))); await saveBooks(); await Promise.all(Object.values(Store.chains)); }""")
        pg.wait_for_timeout(2500)
        small = pg.evaluate("(cid) => { const o = Object.values(S.companies).find(c => c.id !== cid); const b = {cid: o.id, vouchers: S.books.vouchers.slice(0, 40).map(v => Object.assign({}, v)), map: {}, ledInfo: {}, meta: {from: '20250401', to: '20260331'}}; Books.save(o.id, b); return o.id; }", cid)
        pg.wait_for_timeout(1500)
        info = pg.evaluate("(cid) => ({v: S.books.vouchers.length, led: Object.keys(S.books.ledInfo || {}).length, cos: Object.keys(S.companies).length, bills: Object.keys((S.data[cid] || {}).entries || {}).length})", cid)
        ok(18000 <= info["v"] <= 20000 and info["led"] >= 1500 and info["cos"] >= 9 and nb == 1500 and nk == 1000 and nadj >= 40 and n2b == 3600,
           "made-up books: %d entries (%d TDS ledger adjustments), %d ledgers, %d clients, %d bills, %d bank lines, %d lines of GSTR-2B, kept in this browser's store" % (info["v"], nadj, info["led"], info["cos"], nb, nk, n2b))
        pg.evaluate("() => goHome()"); pg.wait_for_timeout(1500)
        pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(3000)
        pg.evaluate("(cid) => { S.coId = cid; Books.forget(cid); FinComNav.go(() => navHome('today')); }", cid); pg.wait_for_timeout(4000)
        pg.wait_for_selector("[data-side-client=back]", timeout=30000)

        print("\nB1. The books read from this browser's store")
        for c, name in [(cid, "the large client"), (small, "a small client")]:
            r = pg.evaluate(SAME_READ, c)
            if r.get("err"): ok(False, "B1. %s: %s" % (name, r["err"])); break
            ok(r["same"] and r["order"] and r["took"] == 1 and r["n"] > 0, "B1. %s: the worker's records the same as the store's here: %s, the rest's %d parts in their order: %s; %d entries, %d characters of JSON; read by the worker: %s"
               % (name, r["same"], r["keys"], r["order"], r["n"], r["len"], r["took"] == 1))

        print("\nT. Timings at a %gx slower CPU (the best of up to %d tries; budget %d ms)" % (CPU, TRIES, LONG_MS))
        def reset(k):
            if k:
                pg.evaluate("() => FinComNav.go(() => goHome())"); pg.wait_for_timeout(3000)
            pg.evaluate("(cid) => { Books.forget(cid); S.books = null; if (S.data[cid]) S.data[cid].loaded = false; }", cid); pg.wait_for_timeout(800)
        ms, tbt, tries = measure(pg, cdp, lambda: pg.click("[data-side-client=back]"), 7000, before=reset, ready=OPENED, label="open")
        st = pg.evaluate("(cid) => [S.view, S.tab, S.coId === cid, (S.books.vouchers || []).length]", cid)
        ok(ms <= LONG_MS and st[:3] == ["company", "dash", True] and st[3] == info["v"],
           "T1. the large client opened from Today, its books read from the store: the longest task %d ms (at most %d; 380-520 before), total blocking %d ms, tries %s; on %s" % (ms, LONG_MS, tbt, tries, st))
        told = []
        for side, wait in [("Purchase", 5000), ("Bank", 5000), ("Transactions", 5000), ("GST", 5000), ("TDS", 5000), ("Overview", 4000)]:
            def go(k, side=side):
                if k: pg.evaluate(SIDE, "Overview" if side != "Overview" else "Purchase"); pg.wait_for_timeout(4000)
            # (once: a second opening finds the page's figures kept from the first)
            m, t, tr = measure(pg, cdp, lambda: pg.evaluate(SIDE, side), wait, before=go, label=side, tries=1)
            told.append(("%s opened from the sidebar" % side, m, t, tr))
            if side in ("Bank", "GST", "Transactions", "TDS"):
                m2, t2, tr2 = measure(pg, cdp, lambda: pg.evaluate("() => window.render()"), 2000, label=side + " drawn again")
                if side == "TDS":
                    r = pg.evaluate(ADJ)
                    if r.get("err"): ok(False, "A1. %s" % r["err"])
                    else: ok(r["same"] and r["found"] >= 2 and r["items"] >= 4, "A1. TDSAdj.list in a drawing the same as outside one: %s (%d years × quarters × forms, %d with adjustments, %d items)" % (r["same"], r["n"], r["found"], r["items"]))
                    ok(m2 <= LONG_MS, "T2. the TDS page drawn again: the longest task %d ms (at most %d), total blocking %d ms, tries %s" % (m2, LONG_MS, t2, tr2))
                else:
                    ok(m2 <= LONG_MS, "T3. %s drawn again: the longest task %d ms (at most %d), total blocking %d ms, tries %s" % (side, m2, LONG_MS, t2, tr2))
        # T4: GST › Filed vs books › 2B vs books, 2025-26: a year of 2B lines not in the books
        def recon_off(k):
            pg.evaluate(SIDE, "Overview"); pg.wait_for_timeout(3000); pg.evaluate(SIDE, "GST"); pg.wait_for_timeout(4000)
        m4, t4, tr4 = measure(pg, cdp, lambda: pg.evaluate("() => FinComNav.go(() => { S.reconTab = 'twob'; S.gstvFy = '2025-26'; S.gstReg = '07'; gstPartGo('recon'); })"), 5000, before=recon_off, label="2B vs books")
        r = pg.evaluate(RECON_ROWS) or {}
        foot = r.get("foot", "")
        ok(m4 <= LONG_MS and ("%s documents" % "{:,}".format(n2b) in foot or "%d documents" % n2b in foot), "T4. GST › Filed vs books › 2B vs books (%d lines of 2B, none in the books) opened: the longest task %d ms (at most %d), total blocking %d ms, tries %s; %d rows drawn of them, the foot: %r"
           % (n2b, m4, LONG_MS, t4, tr4, r.get("rows", 0), foot[:60]))
        if r.get("grow"):
            pg.evaluate("() => document.querySelector('#recon2b tr[data-lt-grow]').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(2500)
            r2 = pg.evaluate(RECON_ROWS) or {}
            ok(r2.get("rows", 0) > r.get("rows", 0) and r2.get("foot") == foot, "     scrolled down: more rows drawn (%d, then %d), the foot the same" % (r.get("rows", 0), r2.get("rows", 0)))
        for home, label in [("daily", "Daily Check"), ("tally", "the Tally page"), ("today", "Today")]:
            m, t, tr = measure(pg, cdp, lambda: pg.evaluate("(h) => FinComNav.go(() => navHome(h))", home), 5000, before=(lambda k: (pg.evaluate("(cid) => FinComNav.go(() => goClient(cid))", cid), pg.wait_for_timeout(4000)) if k else None), label=label, tries=1)
            told.append(("%s opened" % label, m, t, tr))
        print("\n  (told, not checked: the first opening of each page)")
        for w, m, t, tr in told: print("  (told) %s: the longest task %d ms, total blocking %d ms, tries %s" % (w, m, t, tr))
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
