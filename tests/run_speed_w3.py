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
  A2. the entries TDS.tcsRowsNow and paymentsFromBooksNow (src/js/09) pass by without working out their lines (no TCS
      ledger credited; no bank line) are none of those with TCS or a TDS payment in their lines (Books.linesNow);
  T2. the TDS page drawn again (render()): within LONG_MS;
  T3. Bank, GST and Transactions drawn again: within LONG_MS;
  T4. GST › Filed vs books › 2B vs books for 2025-26 (3,600 lines of made-up 2B, none in the books) opened the first time:
      no task of HANG_MS (2,000, Sentry's "Page blocked") or more - 48-61 s before (GST2B.run, server/_shared/gst3b.js,
      went through every document for each 2B line in tiers 5-7; then every 2B line drawn in one table); the rows drawn
      100 at a time as the page is scrolled, the foot the same. Opened again: told (0.7-0.9 s: not yet within LONG_MS);
  G1. GST2B.run's matching the same as before (tests/speed_w3_2b_before.js: the run of origin/staging-next, its memo
      left out), pair for pair, on the same books with made-up 2B lines only tiers 5, 6 and 7 match;
  A3. (speed part 2) the aggregate turnover of each year kept in a drawing (GSTF.aato, src/js/68: from each month's rows
      as GSTR keeps them) the same as the shared one (server/_shared/gst3b.js) worked out afresh; the open client's due
      list the same with either; GST's year grid as worked out ahead while the page was idle (GSTR.warmSoon, src/js/12),
      every month of it, the same as worked out afresh outside a drawing;
  T5. (speed part 2) Bank, Transactions and GST opened from the sidebar and Today from a client's page, each a first
      opening (a try after the first: the page loaded again, the client opened, 4 s on the page before it, then the page):
      every task within LONG_MS - before (origin/staging-next 3530bf06b):
      Bank 406-465 ms (the page's whole style and layout worked out inside the drawing by the frozen columns' measure,
      and again by the header's height set on <html>), Transactions 546-768 ms (300 rows of 1,500 bills drawn), GST
      434-718 ms (the year's grid working out every month's checks), Today 308-440 ms (the aggregate turnover of each
      year worked out from the open client's books for its due list, in the drawing's task);
  (told) the first opening of Purchase, TDS, the Overview, Daily Check and the Tally page, with their longest task and
      total blocking time (most of each is the page's own figures worked out the first time and the browser laying the
      page out: not checked).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_speed_w3.py
  SPEED_CPU (4), LONG_MS (300), HANG_MS (2000), TRIES (3), COPIES (5), BIG_DIR (a folder with mis_big_books.py's Master.xml and DayBook.xml)"""
import os, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("SPEED_W3_PORT") or 8457)
CPU = float(os.environ.get("SPEED_CPU") or 4)
LONG_MS = int(os.environ.get("LONG_MS") or 300)
HANG_MS = int(os.environ.get("HANG_MS") or 2000)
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
# A2: what TDS.tcsRowsNow and paymentsFromBooksNow (src/js/09) now pass by without working out an entry's lines: no entry
# with TCS in its lines lacks a TCS ledger credited, and none paying TDS over (or interest or fee) lacks a bank line
TDS_SKIP = """() => { let tcs = 0, paid = 0, bad = []; S.books.vouchers.forEach(v => { if (v.opt || v.cancel) return; const L = Books.linesNow(v);
  if ((L.tcs || []).length){ tcs++; if (!v.ent.some(e => e.a > 0 && Books.ledgerOf(e.l).kind === "tcs_payable")) bad.push(v.id); }
  if ((L.tdsPaid || []).length){ paid++; if (!v.ent.some(e => Books.ledgerOf(e.l).kind === "bank")) bad.push(v.id); } });
  return {tcs, paid, bad: bad.slice(0, 5), tcsRows: TDS.tcsRowsNow().length, payRows: TDS.paymentsFromBooksNow().length}; }"""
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
# G1: made-up 2B lines that only tiers 5, 6 and 7 of GST2B.run match (server/_shared/gst3b.js): an entry's bill with its
# supplier's other registration (the same PAN), a bill booked with no GSTIN by its number, and one by a similar name and
# the same amounts near in date; then the matching of now against the matching before (tests/speed_w3_2b_before.js)
TIERS_SEED = """() => { const b = S.books, g = (CO(b.cid) || {}).gstin || "07AAGCL4827M1Z3", reg = g.slice(0, 2), docs = GST2B.bookDocs().filter(d => d.reg === reg || !d.reg);
  const put = (d, x) => { const per = d.ym.slice(4) + d.ym.slice(0, 4), k = g + "|" + per; const t = b.twoBs[k] = b.twoBs[k] || {ym: d.ym, gstin: g, period: per, rows: []};
    const no = x.no || d.no, row = Object.assign({no, noN: GST2B.normNo(no), ym: d.ym, dir: d.dir, ims: "N", key: per + "|b2b|" + x.gstin + "|" + no + "|" + d.date, pos: reg, rcm: false, sec: "b2b", typ: "R",
      val: r2(d.taxable + d.igst + d.cgst + d.sgst), cess: d.cess || 0, cgst: d.cgst, sgst: d.sgst, igst: d.igst, date: d.date, party: d.party, itcavl: "Y", taxable: d.taxable}, x); t.rows.push(row); };
  const ng = docs.filter(d => !d.gstin && d.noN && d.dir > 0), wg = docs.filter(d => d.gstin && d.noN && d.dir > 0);
  ng.slice(0, 150).forEach((d, i) => put(d, {gstin: "07AAZPN" + String(1000 + i) + "K1ZZ", no: i % 2 ? d.no : "INV/" + d.no}));
  ng.slice(150, 300).forEach((d, i) => put(d, {gstin: "07AAZPM" + String(1000 + i) + "K1ZZ", no: "ZQ" + (9000 + i)}));
  wg.slice(0, 100).forEach(d => put(d, {gstin: (d.gstin.slice(0, 2) === "29" ? "27" : "29") + d.gstin.slice(2)}));
  GST2B._memo = null; return {reg, ng: ng.length, wg: wg.length}; }"""
SAME_2B = """([src, reg]) => { const old = (0, eval)(src), sum = (r) => JSON.stringify({pairs: r.pairs.map(x => [x.p.key, x.books.map(d => d.id), x.tier, x.how, x.status, x.issues, x.timing]),
    only2b: r.only2b.map(p => [p.key, p.bookedNoCredit || null]), onlyBooks: r.onlyBooks.map(d => d.id), noYear: r.noYear.map(d => d.id), rej: r.rejected.length, rev: r.reversed.map(x => [x[0].id, x[1].id])});
  let t = performance.now(); const a = old.call(GST2B, reg), ta = performance.now() - t;
  GST2B._memo = null; t = performance.now(); const n = GST2B.run(reg), tn = performance.now() - t;
  const tiers = {}; n.pairs.forEach(x => { tiers[x.tier] = (tiers[x.tier] || 0) + 1; });
  return {same: sum(a) === sum(n), pairs: n.pairs.length, only2b: n.only2b.length, tiers, ms_before: Math.round(ta), ms_now: Math.round(tn)}; }"""
# T5 (speed part 2): the first openings checked within LONG_MS, and what they took before (origin/staging-next 3530bf06b)
CHECKED = {"Bank": "406-465 ms", "Transactions": "546-768 ms", "GST": "434-718 ms", "Today": "308-440 ms"}
# (the page each is opened from, as in the first try: the page before it here)
PREV = {"Bank": "Purchase", "Transactions": "Bank", "GST": "Transactions"}
# A3: GSTF.aato kept in a drawing (src/js/68) against the shared one outside (server/_shared/gst3b.js), every year of the
# books; the open client's due list with each; GST's year grid as warmed (src/js/12 GSTR.warmSoon) against it afresh
KEPT_SAME = """() => { if (!GSTF.aato.shared || typeof GSTR.warmSoon !== "function") return {err: "no kept GSTF.aato or GSTR.warmSoon in this build"}; const fys = [...new Set(GSTR.months().map(m => GSTF.fyOf(m)))], co = CO(), b = S.books, J = JSON.stringify;
  const kept = fys.map(fy => J(memoScope(() => GSTF.aato(fy)))), fresh = fys.map(fy => J(GSTF.aato.shared.call(GSTF, fy)));
  const due = J(DueList.withBooks(co.id, b, () => DueList.items(co, b))), k = GSTF.aato; let due0;
  GSTF.aato = k.shared; try { due0 = J(DueList.withBooks(co.id, b, () => DueList.items(co, b))); } finally { GSTF.aato = k; }
  const reg = S.gstReg || String(co.gstin || '').slice(0, 2), y = +GSTF.fyOf(S.gstYm || GSTR.months().slice(-1)[0]).slice(0, 4), have = new Set(GSTR.months()), ms = [];
  for (let m = 4; m <= 15; m++){ const ym = (m <= 12 ? y : y + 1) + String(m <= 12 ? m : m - 12).padStart(2, '0'); if (have.has(ym)) ms.push(ym); }
  const w = GSTR._ck.get(b), warm = ms.filter(m => w && w.v['chk|' + m + '|' + reg]).length;
  const g1 = memoScope(() => ms.map(m => J([GSTR.errorsFor(m, reg), GSTR.docCount(m, reg)]))), g0 = ms.map(m => J([GSTR.errorsFor(m, reg), GSTR.docCount(m, reg)]));
  return {aato: kept.every((x, i) => x === fresh[i]), nfy: fys.length, vals: fresh.map(x => JSON.parse(x).v), due: due === due0, ndue: JSON.parse(due).length,
    gst: g1.every((x, i) => x === g0[i]), nm: ms.length, warm}; }"""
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
        # T5: a try after the first is a first opening again: the page loaded afresh (nothing of the screens' files, styles or
        # figures kept from the try before), the client opened, and a while on the page it is opened from (prev), as in the
        # first try
        def again(k, prev):
            if not k: return
            pg.reload(); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(2000)
            pg.evaluate("(cid) => FinComNav.go(() => goClient(cid))", cid); pg.wait_for_function(OPENED, timeout=60000); pg.wait_for_timeout(8000)
            if prev: pg.evaluate(SIDE, prev); pg.wait_for_timeout(4000)
        for side, wait in [("Purchase", 5000), ("Bank", 5000), ("Transactions", 5000), ("GST", 5000), ("TDS", 5000), ("Overview", 4000)]:
            def go(k, side=side):
                if k: pg.evaluate(SIDE, "Overview" if side != "Overview" else "Purchase"); pg.wait_for_timeout(4000)
            if side in CHECKED:
                m, t, tr = measure(pg, cdp, lambda: pg.evaluate(SIDE, side), wait, before=lambda k, side=side: again(k, PREV[side]), label=side)
                ok(m <= LONG_MS, "T5. %s opened from the sidebar, its first opening: the longest task %d ms (at most %d; %s before), total blocking %d ms, tries %s" % (side, m, LONG_MS, CHECKED[side], t, tr))
            else:
                # (once: a second opening finds the page's figures kept from the first)
                m, t, tr = measure(pg, cdp, lambda: pg.evaluate(SIDE, side), wait, before=go, label=side, tries=1)
                told.append(("%s opened from the sidebar" % side, m, t, tr))
            if side in ("Bank", "GST", "Transactions", "TDS"):
                m2, t2, tr2 = measure(pg, cdp, lambda: pg.evaluate("() => window.render()"), 2000, label=side + " drawn again")
                if side == "TDS":
                    r = pg.evaluate(ADJ)
                    if r.get("err"): ok(False, "A1. %s" % r["err"])
                    else: ok(r["same"] and r["found"] >= 2 and r["items"] >= 4, "A1. TDSAdj.list in a drawing the same as outside one: %s (%d years × quarters × forms, %d with adjustments, %d items)" % (r["same"], r["n"], r["found"], r["items"]))
                    r = pg.evaluate(TDS_SKIP)
                    ok(not r["bad"] and r["paid"] > 0, "A2. every entry with TCS in its lines has a TCS ledger credited (%d), every one paying TDS over a bank line (%d): %s; %d TCS rows, %d payments" % (r["tcs"], r["paid"], r["bad"] or "none without", r["tcsRows"], r["payRows"]))
                    ok(m2 <= LONG_MS, "T2. the TDS page drawn again: the longest task %d ms (at most %d), total blocking %d ms, tries %s" % (m2, LONG_MS, t2, tr2))
                else:
                    ok(m2 <= LONG_MS, "T3. %s drawn again: the longest task %d ms (at most %d), total blocking %d ms, tries %s" % (side, m2, LONG_MS, t2, tr2))
        # T4: GST › Filed vs books › 2B vs books, 2025-26: a year of 2B lines not in the books
        def recon_off(k):
            pg.evaluate(SIDE, "Overview"); pg.wait_for_timeout(3000); pg.evaluate(SIDE, "GST"); pg.wait_for_timeout(4000)
        go2b = lambda: pg.evaluate("() => FinComNav.go(() => { S.reconTab = 'twob'; S.gstvFy = '2025-26'; S.gstReg = '07'; gstPartGo('recon'); })")
        # (each try a first opening: the matching kept from the try before let go of; the best of TRIES, a shared machine)
        cold = lambda k: (recon_off(k), pg.evaluate("() => { GST2B._memo = null; }"))
        m4, t4, tr4 = measure(pg, cdp, go2b, 5000, before=cold, label="2B vs books")
        r = pg.evaluate(RECON_ROWS) or {}
        foot = r.get("foot", "")
        ok(m4 < HANG_MS and r.get("rows", 0) <= 100 and ("%s documents" % "{:,}".format(n2b) in foot or "%d documents" % n2b in foot), "T4. GST › Filed vs books › 2B vs books (%d lines of 2B, none in the books) opened the first time: the longest task %d ms (under %d, Sentry's \"Page blocked\"; 48-61 s before), total blocking %d ms, tries %s; %d rows drawn of them, the foot: %r"
           % (n2b, m4, HANG_MS, t4, tr4, r.get("rows", 0), foot[:60]))
        m5, t5, tr5 = measure(pg, cdp, go2b, 5000, before=recon_off, label="2B vs books again", tries=2)
        told.append(("2B vs books opened again (its matching kept; LONG_MS not met yet: the year's sales and purchases of each month worked out for the page)", m5, t5, tr5))
        if r.get("grow"):
            pg.evaluate("() => document.querySelector('#recon2b tr[data-lt-grow]').scrollIntoView({block: 'center'})"); pg.wait_for_timeout(2500)
            r2 = pg.evaluate(RECON_ROWS) or {}
            ok(r2.get("rows", 0) > r.get("rows", 0) and r2.get("foot") == foot, "     scrolled down: more rows drawn (%d, then %d), the foot the same" % (r.get("rows", 0), r2.get("rows", 0)))
        for home, label in [("daily", "Daily Check"), ("tally", "the Tally page"), ("today", "Today")]:
            if label in CHECKED:
                # (T5: each try from the client's page, the due list's figures kept from the try before let go of)
                m, t, tr = measure(pg, cdp, lambda: pg.evaluate("(h) => FinComNav.go(() => navHome(h))", home), 5000, before=lambda k: again(k, None), label=label)
                ok(m <= LONG_MS, "T5. %s opened from a client's page, its first opening: the longest task %d ms (at most %d; %s before), total blocking %d ms, tries %s" % (label, m, LONG_MS, CHECKED[label], t, tr))
                continue
            m, t, tr = measure(pg, cdp, lambda: pg.evaluate("(h) => FinComNav.go(() => navHome(h))", home), 5000, before=(lambda k: (pg.evaluate("(cid) => FinComNav.go(() => goClient(cid))", cid), pg.wait_for_timeout(4000)) if k else None), label=label, tries=1)
            told.append(("%s opened" % label, m, t, tr))
        print("\n  (told, not checked: the first opening of each page)")
        for w, m, t, tr in told: print("  (told) %s: the longest task %d ms, total blocking %d ms, tries %s" % (w, m, t, tr))
        # A3 (speed part 2): what is worked out ahead and kept the same as worked out afresh
        pg.evaluate("(cid) => FinComNav.go(() => goClient(cid))", cid); pg.wait_for_function(OPENED, timeout=60000); pg.wait_for_timeout(6000)
        r = pg.evaluate(KEPT_SAME)
        if r.get("err"): ok(False, "A3. %s" % r["err"])
        else: ok(r["aato"] and r["due"] and r["gst"] and r["nfy"] >= 2 and r["nm"] >= 6 and r["warm"] >= r["nm"], "A3. the aggregate turnover of each year kept (GSTF.aato in a drawing) the same as the shared one afresh: %s (%d years %s); the open client's due list the same with it: %s (%d items); GST's year grid worked out ahead (GSTR.warmSoon: %d of its months kept) the same as afresh: %s (%d months)"
              % (r["aato"], r["nfy"], r["vals"], r["due"], r["ndue"], r["warm"], r["gst"], r["nm"]))
        # (last: its made-up 2B lines and the matching worked out afresh would be in the openings above)
        print("\nG1. 2B matched against the books (GST2B.run), now and before")
        pg.evaluate("(cid) => FinComNav.go(() => goClient(cid))", cid); pg.wait_for_function(OPENED, timeout=60000); pg.wait_for_timeout(3000)
        tg = pg.evaluate(TIERS_SEED)
        r = pg.evaluate(SAME_2B, [open(os.path.join(HERE, "speed_w3_2b_before.js")).read(), tg["reg"]])
        ok(r["same"] and all(r["tiers"].get(str(t), 0) >= 1 for t in (5, 6, 7)), "G1. the same matches as before: %s (%d pairs, by tier %s; %d in 2B only; %d and %d books' documents with and without a GSTIN); worked out in %d ms at full speed, %d before"
           % (r["same"], r["pairs"], r["tiers"], r["only2b"], tg["wg"], tg["ng"], r["ms_now"], r["ms_before"]))
        br.close()
    srv.shutdown()
finally:
    shutil.rmtree(root, ignore_errors=True)
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
