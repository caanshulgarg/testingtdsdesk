"""python3 run_books_opening.py - a client's books are never saved while they are still opening (next-fix-books-opening).

openBooksNow (src/js/18) first puts up a bare placeholder ({cid, loading: true}) and then reads the client's books from this
browser's store. Saving that placeholder wrote {cid, <the part just set>} over the client's whole store. Made-up data only;
the REAL saveBooks, openBooks, Books store (IndexedDB) and BookItems; only the opening's own read of the store is held
(a large client's read takes seconds), so every step below happens while the books are still opening:
  i.   Payroll: Keep with the books / Replace them are disabled, "Opening <client>'s books…" beside them; nothing written
  ii.  ITR: its controls are disabled with the same line; nothing written
  iii. saveBooks() on the placeholder: refused ({ok: false, why}), the plain words shown, the store byte-identical
  iv.  a live item arriving meanwhile: held, applied once the books have opened (in the books and the store), store not wiped
  v.   once open: Keep with the books saves, and every other part of the stored books is byte-identical
  vi.  books opened from this browser's copy (cached) and a client with no copy here still save while they open
  vii. no sync push (BookSync blob or BookItems) of the placeholder; tried again later
Runs on the React build: TDSDESK_SITE=../app/dist-test (cd app && npm run build:test)."""
import os, sys, json, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BOOKSOPEN_PORT") or 8731)
OUT = os.path.join(HERE, "out", "books-opening"); os.makedirs(OUT, exist_ok=True)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
SHEET = "\n".join([
    "Emp Code,Employee Name,Days Paid,Basic,HRA,Gross Salary,PF (Employee),Prof Tax,TDS,Net Pay,Month",
    "T01,Made Up Person One,31,20000,8000,28000,1800,200,1000,25000,Oct-2026",
    "T02,Made Up Person Two,31,15000,6000,21000,1800,200,0,19000,Oct-2026",
])
tmp = tempfile.mkdtemp(prefix="bo-", dir=OUT); SF = os.path.join(tmp, "salary-oct.csv"); open(SF, "w").write(SHEET)
NAME = "Alpha Sample Traders Pvt Ltd"
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
KEPT = {"name": "Kept Person", "code": "", "month": "202610", "date": "", "days": 31, "gross": 10000, "tds": 0, "profTax": 0, "pf": 0, "esi": 0, "net": 10000, "pfEr": 0, "esiEr": 0, "earn": {}, "ded": {}, "otherDed": 0, "src": "manual"}
# made-up books: 5 entries, 2 ledgers in the map, a challan, an allocation, a PAN; saved to this browser's store by the
# real Books.save, then opened (the real openBooks) and saved once, so the store is as an opening leaves it
SEED = """async ([name, o]) => { S.firm.firmName = "Sample & Co";
  window.loadRegisters = async () => {}; window.SheetAI = undefined; Cloud.on = () => false;
  S.account = {me: {role: "owner", name: "Made-up Person"}};
  const mk = (id, nm) => { const co = newCompany({name: nm}); co.id = id; co.stats = {}; S.companies[id] = co; S.data[id] = {parties: {}, entries: {}, loaded: true}; co.payrollMethod = {value: "journal", by: "made.up@example.com", at: "2026-11-01T10:00:00Z"}; return co; };
  mk("c1", name); mk("c3", "Gamma Sample LLP");
  const b = {cid: "c1", vouchers: [], meta: {from: "20260401", to: "20270331"}, challans: [{id: "chMU0", section: "194C", amt: 500, date: "20261007"}], alloc: {"mv0": "chMU0"}, pans: {"Made Up Vendor": "AAAPZ1234Z"}, salary: o.salary || []};
  for (let i = 0; i < 5; i++) b.vouchers.push({id: "mv" + i, date: "202610" + String(1 + i).padStart(2, "0"), type: "Journal", no: String(i + 1), narr: "Made-up entry " + i, ent: [{l: "Rent", a: -1000 - i}, {l: "Cash", a: 1000 + i}]});
  b.map = {Rent: {group: "Indirect Expenses"}, Cash: {group: "Cash-in-Hand"}};
  await Books.save("c1", b); Books.mem.clear();
  S.books = null; S.coId = "c1"; await openBooks("c1"); await saveBooks(); await (Books.q.c1 || Promise.resolve());
  S.view = "company"; S.tab = "books"; S.booksTab = o.tab || "payroll"; S.step = null; S.loadingCo = false; render(); return true; }"""
# the client's records in this browser's store, exactly as stored
RAW = """async (cid) => { await (Books.q[cid] || Promise.resolve()); const r = await IDBStore.gets(Books.K(cid)); return JSON.stringify(r); }"""
PARTS = """async (cid) => { await (Books.q[cid] || Promise.resolve()); const [e, w] = await IDBStore.gets(Books.K(cid)); const d = Object.assign({}, (w && w.d) || {}); const o = {}; Object.keys(d).sort().forEach((k) => { if (d[k] !== undefined) o[k] = JSON.stringify(d[k]); });
  return {e: JSON.stringify(e && e.v), n: (e && e.v || []).length, parts: o}; }"""
# the opening's own read of the store held (the next Books.load only); everything else reads the store as it is
HOLD = """() => { if (!window.__realLoad) window.__realLoad = Books.load; window.__rel = null;
  Books.load = function(cid) { Books.load = window.__realLoad; return new Promise((ok) => { window.__rel = () => ok(window.__realLoad.call(Books, cid)); }); }; }"""
REOPEN = """(cid) => { S.books = null; Books.mem.clear(); openBooks(cid); render(); return S.books && S.books.loading && !S.books.cached && !Array.isArray(S.books.vouchers); }"""
RELEASE = """async (cid) => { if (window.__rel) window.__rel(); window.__rel = null; const t0 = Date.now(); while ((!S.books || S.books.cid !== cid || S.books.loading) && Date.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 50));
  await new Promise((r) => setTimeout(r, 400)); await (Books.q[cid] || Promise.resolve()); return !!(S.books && S.books.cid === cid && !S.books.loading); }"""
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def page(br, o):
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.on("dialog", lambda d: d.accept())
    pg.goto(URL); pg.wait_for_timeout(800); pg.evaluate(READY); pg.wait_for_timeout(300)
    pg.evaluate("() => { window.__toasts = []; const t = window.toast; window.toast = function(m) { window.__toasts.push(String(m)); return t.apply(this, arguments); }; }")
    pg.evaluate(SEED, [NAME, o]); settle(pg, 700)
    return ctx, pg
def upload(pg):
    pg.set_input_files("[data-sheet-in]", SF); settle(pg, 600)
    if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
    pg.wait_for_selector("[data-step=read]", timeout=10000)
def toasts(pg): return pg.evaluate("() => window.__toasts.slice()")
def opening_line(pg, sel):
    return pg.inner_text(sel) if pg.locator(sel).count() else ""
LINE = "Opening " + NAME + "’s books…"

with sync_playwright() as p:
    br = p.chromium.launch()
    try:
        print("== i. Payroll: Keep with the books while the books open")
        ctx, pg = page(br, {})
        pg.wait_for_selector("[data-payroll]", timeout=15000)
        upload(pg)
        s0 = pg.evaluate(RAW, "c1"); p0 = pg.evaluate(PARTS, "c1")
        ok(p0["n"] == 5 and "Rent" in p0["parts"].get("map", ""), "i. the store holds the client's books (5 entries, 2 ledgers)")
        pg.evaluate(HOLD)
        ok(pg.evaluate(REOPEN, "c1"), "i. the books are the bare placeholder while the store is read")
        settle(pg, 300)
        keep = pg.locator("[data-keep]")
        ok(keep.count() == 1 and keep.is_disabled(), "i. Keep with the books is disabled while the books open")
        ok(LINE in opening_line(pg, "[data-step=read] [data-opening]"), "i. 'Opening <client>'s books…' beside it (%r)" % opening_line(pg, "[data-step=read] [data-opening]"))
        pg.screenshot(path=os.path.join(OUT, "01-payroll-opening.png"))
        if keep.count() and not keep.is_disabled(): keep.click(); settle(pg, 600)
        ok(pg.evaluate(RAW, "c1") == s0, "i. nothing written: the stored books byte-identical")
        print("== v. once the books are open: Keep with the books saves; every other part byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "v. the books opened")
        settle(pg, 300)
        ok(pg.locator("[data-keep]").count() == 1 and not pg.locator("[data-keep]").is_disabled() and not pg.locator("[data-opening]").count(), "v. Keep with the books back, no opening line")
        if pg.locator("[data-keep]").count() and not pg.locator("[data-keep]").is_disabled(): pg.click("[data-keep]"); settle(pg, 800)
        p1 = pg.evaluate(PARTS, "c1")
        same = p1["e"] == p0["e"] and all(p1["parts"].get(k) == p0["parts"].get(k) for k in set(p0["parts"]) | set(p1["parts"]) if k != "salary")
        ok(same, "v. every other part of the books byte-identical (entries %d)" % p1["n"])
        ok("Made Up Person One" in p1["parts"].get("salary", "") and "Made Up Person Two" in p1["parts"].get("salary", ""), "v. the salaries saved")
        ctx.close()

        print("== i (b). Replace them while the books open")
        ctx, pg = page(br, {"salary": [KEPT]})
        pg.wait_for_selector("[data-payroll]", timeout=15000)
        upload(pg)
        if pg.locator("[data-keep]").count() and not pg.locator("[data-keep]").is_disabled(): pg.click("[data-keep]"); settle(pg, 500)
        ok(pg.locator("[data-keep-sure]").count() == 1, "i. the month has salaries kept: Replace them is asked")
        s0 = pg.evaluate(RAW, "c1")
        pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1"); settle(pg, 300)
        rep = pg.locator("[data-keep-sure]")
        # (the placeholder holds no salaries, so the question is not shown; held open from this browser's copy, it is, disabled)
        ok(rep.count() == 0 or rep.is_disabled(), "i. Replace them cannot be pressed while the books open")
        ok(pg.locator("[data-keep]").count() == 1 and pg.locator("[data-keep]").is_disabled() and LINE in opening_line(pg, "[data-step=read] [data-opening]"), "i. nor Keep with the books (disabled), 'Opening <client>'s books…' beside it")
        if rep.count() and not rep.is_disabled(): rep.click(); settle(pg, 600)
        if pg.locator("[data-keep]").count() and not pg.locator("[data-keep]").is_disabled(): pg.click("[data-keep]"); settle(pg, 600)
        ok(pg.evaluate(RAW, "c1") == s0, "i. nothing written by Replace: the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "i. the books opened")
        # the books opened from this browser's copy and still loading (cached): Replace them shown, disabled, said
        pg.evaluate("() => { window.__realUsage = window.usageSoon; window.__urel = null; window.usageSoon = (b) => new Promise((ok) => { window.__urel = () => ok(window.__realUsage(b)); }); }")
        pg.evaluate(REOPEN, "c1"); pg.wait_for_function("() => S.books && S.books.cid === 'c1' && S.books.cached && S.books.loading", timeout=10000); pg.evaluate("() => render()"); settle(pg, 300)
        rep = pg.locator("[data-keep-sure]")
        ok(rep.count() == 1 and rep.is_disabled() and LINE in opening_line(pg, "[data-replace-warn] [data-opening]"), "i. books still loading from this browser's copy: Replace them disabled, 'Opening <client>'s books…' beside it")
        pg.evaluate("() => { window.__urel && window.__urel(); window.usageSoon = window.__realUsage; }"); settle(pg, 600)
        ok(pg.locator("[data-keep-sure]").count() == 1 and not pg.locator("[data-keep-sure]").is_disabled(), "i. once open: Replace them can be pressed")
        ctx.close()

        print("== ii. ITR while the books open")
        ctx, pg = page(br, {"tab": "itr"})
        pg.wait_for_selector("[data-itr-form]", timeout=20000); settle(pg, 400)
        s0 = pg.evaluate(RAW, "c1")
        pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1"); settle(pg, 300)
        sel = pg.locator("[data-itr-form]")
        ok(sel.count() == 1 and sel.is_disabled(), "ii. the ITR's controls are disabled while the books open")
        ok(LINE in opening_line(pg, "[data-itr-opening]"), "ii. 'Opening <client>'s books…' on the ITR (%r)" % opening_line(pg, "[data-itr-opening]"))
        pg.screenshot(path=os.path.join(OUT, "02-itr-opening.png"))
        if sel.count() and not sel.is_disabled(): sel.select_option("ITR-3"); settle(pg, 600)
        ok(pg.evaluate(RAW, "c1") == s0, "ii. nothing written: the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "ii. the books opened")
        settle(pg, 300)
        ok(pg.locator("[data-itr-form]").count() == 1 and not pg.locator("[data-itr-form]").is_disabled() and not pg.locator("[data-itr-opening]").count(), "ii. once open: the ITR's controls back")
        p0 = pg.evaluate(PARTS, "c1")
        pg.locator("[data-itr-form]").select_option("ITR-3"); settle(pg, 700)
        p1 = pg.evaluate(PARTS, "c1")
        ok("ITR-3" in p1["parts"].get("itr", "") and p1["e"] == p0["e"] and all(p1["parts"].get(k) == p0["parts"].get(k) for k in set(p0["parts"]) | set(p1["parts"]) if k != "itr"), "ii. once open: the form chosen is saved, every other part byte-identical")
        ctx.close()

        print("== iii. saveBooks() on the placeholder")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate("() => { window.__toasts = []; }")
        pg.evaluate(HOLD); ok(pg.evaluate(REOPEN, "c1"), "iii. the bare placeholder")
        r = pg.evaluate("async () => { S.books.salary = [{name: 'Only This', month: '202610'}]; return await saveBooks(); }")
        ok(bool(r) and r.get("ok") is False and r.get("why") == "The books are still opening. Try again in a moment.", "iii. saveBooks refuses: %s" % r)
        ok("The books are still opening. Try again in a moment." in toasts(pg), "iii. the plain words shown (%s)" % toasts(pg)[-2:])
        ok(pg.evaluate(RAW, "c1") == s0, "iii. the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "iii. the books opened")
        ok(pg.evaluate("() => (S.books.salary || []).length") == 0 and pg.evaluate("() => (S.books.vouchers || []).length") == 5, "iii. the refused save left nothing behind; the books opened whole")
        ctx.close()
        print("== iv. a live item arriving while the books open")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1")
        # iv. a change from the server arriving while the books open (a live item, the 45-second round, the prefetch)
        pg.evaluate("""async () => { await BookItems.queue('c1', () => BookItems.take('c1', [{key: 'challans', item: '#chLive1', ord: 1, data: {id: 'chLive1', section: '194J', amt: 777, date: '20261009'}, seq: 5, updated_at: new Date().toISOString(), updated_by: 'someone-else'}], {first: false, cursor: false})); }""")
        settle(pg, 300)
        ok(pg.evaluate(RAW, "c1") == s0, "iv. the item arriving while the books open: the store not written (not wiped)")
        ok("The books are still opening. Try again in a moment." not in toasts(pg), "iv. a change from the server says nothing about the opening")
        ok(pg.evaluate(RELEASE, "c1"), "iv. the books opened")
        settle(pg, 800)
        got = pg.evaluate("() => ({n: (S.books.vouchers || []).length, live: (S.books.challans || []).some((c) => c.id === 'chLive1'), old: (S.books.challans || []).some((c) => c.id === 'chMU0'), map: Object.keys(S.books.map || {}).length})")
        ok(got["live"] and got["old"] and got["n"] == 5 and got["map"] >= 2, "iv. the item is in the opened books, nothing else lost (%s)" % got)
        pl = pg.evaluate(PARTS, "c1")
        ok("chLive1" in pl["parts"].get("challans", "") and "chMU0" in pl["parts"].get("challans", "") and pl["n"] == 5 and "Rent" in pl["parts"].get("map", ""), "iv. and in the store (entries %d)" % pl["n"])
        ctx.close()
        print("== vii. no sync push of the books while they open")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        s0 = pg.evaluate(RAW, "c1"); pg.evaluate(HOLD); pg.evaluate(REOPEN, "c1")
        # vii. a push while the books open: nothing sent, tried again
        r7 = pg.evaluate("""async () => { const c = {rpc: 0, api: 0, sch: 0, isch: 0}; const keep = {on: BookSync.on, loadBase: BookSync.loadBase, rpc: BookSync.rpc, api: Cloud.api, sch: BookSync.schedule, isch: BookItems.schedule};
          BookSync.on = () => true; BookSync.loadBase = async (cid) => { const s = BookSync.of(cid); s.rev = 0; s.base = null; return s; };
          BookSync.rpc = async () => { c.rpc++; return {ok: true, rev: 1}; }; Cloud.api = async () => { c.api++; return {ok: true, items: []}; };
          BookSync.schedule = () => { c.sch++; }; BookItems.schedule = () => { c.isch++; };
          const race = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 1500))]);
          await race(BookSync.push('c1')); BookSync.on = keep.on; await race(BookItems.pushNow('c1'));
          await new Promise((r) => setTimeout(r, 2600));
          Object.assign(BookSync, {loadBase: keep.loadBase, rpc: keep.rpc, schedule: keep.sch}); Cloud.api = keep.api; BookItems.schedule = keep.isch; return c; }""")
        ok(r7["rpc"] == 0 and r7["api"] == 0, "vii. nothing sent while the books open (blob %d, items %d)" % (r7["rpc"], r7["api"]))
        ok(r7["sch"] >= 1 and r7["isch"] >= 1, "vii. both tried again later (%s)" % r7)
        ok(pg.evaluate(RAW, "c1") == s0, "vii. the stored books byte-identical")
        ok(pg.evaluate(RELEASE, "c1"), "vii. the books opened")
        ctx.close()

        print("== vi. books opened from this browser's copy (cached), and a client with no copy here, save while opening")
        ctx, pg = page(br, {"tab": "import"}); settle(pg, 300)
        pg.evaluate("() => { window.__realUsage = window.usageSoon; window.__urel = null; window.usageSoon = (b) => new Promise((ok) => { window.__urel = () => ok(window.__realUsage(b)); }); }")
        pg.evaluate(REOPEN, "c1")
        pg.wait_for_function("() => S.books && S.books.cid === 'c1' && S.books.cached && S.books.loading", timeout=10000)
        r = pg.evaluate("async () => { S.books.salary = [{name: 'Cached Save Person', month: '202610'}]; return await saveBooks(); }")
        pb = pg.evaluate(PARTS, "c1")
        ok(not (r and r.get("ok") is False) and "Cached Save Person" in pb["parts"].get("salary", "") and pb["n"] == 5 and "Rent" in pb["parts"].get("map", ""), "vi (b). the cached copy saves while opening (entries %d)" % pb["n"])
        pg.evaluate("async () => { window.__urel && window.__urel(); }"); settle(pg, 600)
        ok(pg.evaluate("async () => (await IDBStore.gets(Books.K('c3'))).every((x) => !x)"), "vi (c). c3 has no copy in this browser")
        pg.evaluate("() => { S.coId = 'c3'; }"); pg.evaluate(REOPEN, "c3")
        pg.wait_for_function("() => S.books && S.books.cid === 'c3' && S.books.loading && Array.isArray(S.books.vouchers)", timeout=10000)
        r = pg.evaluate("async () => { S.books.salary = [{name: 'Empty Shell Person', month: '202610'}]; return await saveBooks(); }")
        pc = pg.evaluate(PARTS, "c3")
        ok(not (r and r.get("ok") is False) and "Empty Shell Person" in pc["parts"].get("salary", ""), "vi (c). the empty shell of a client with no copy here saves while opening")
        pg.evaluate("async () => { window.__urel && window.__urel(); window.usageSoon = window.__realUsage; }"); settle(pg, 400)
        ctx.close()
    finally:
        br.close()
print("page errors:", errors[:5])
ok(not errors, "no page error")
print("\n%d failed" % len(fails) if fails else "\nALL BOOKS-OPENING CHECKS PASSED")
sys.exit(1 if fails else 0)
