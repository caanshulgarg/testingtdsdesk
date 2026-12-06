"""python3 tests/run_payroll_leave.py - Payroll's salaries not saved, and the app's own leave question (next-fix-payroll-clear,
review 6 #1/#2). The real books store, the real openBooks and saveBooks; made-up clients and employees only.
The rule (check 2): the leave question never offers Save for Payroll's salaries and writes nothing: the rows stay kept for
their client and month, the question says so ("Leave, keep for later"), and they are saved on the Payroll page, whose Save
says "saved" only once saveBooks has done it.
  A. (#1) c1's store read slow (its books still opening), then left for c2: no Save offered, "Kept for <client>, <month>.
     Open Payroll for <client> to save them.", "Leave, keep for later"; nothing written; c1 again: the rows there, Save
     saves them, and a later save of c1 keeps them
  B. (#2) a save of c1 still being written (slow write), then left for c2: no write over it (the newer change kept)
  C. the same client, its books fully open (to another page of it): no Save offered, kept and said; back on Payroll the
     rows there and its Save stores them
  D. the leave question writes nothing (saveBooks never called from it)
  E. (review 7 #1) left with "Leave, keep for later": the rows kept in memory only, so the browser asks before a reload or
     close (beforeunload prevented); signed out: nothing kept, nothing asked
  F. (review 7 #1) another month picked and "Leave without saving" (set aside for their month): the browser asks too
  G. (review 7 #2) the page's own Save, and the leave card's "Save them", when the store refuses the write: never "saved",
     the rows still on the page and kept, the reason said, the page not left
  K. (review 8 #3/#7) salaries typed and not saved: the browser asks; the owner's "Remove these salaries" drops kept rows
  L. (review 8 #11) a refused Save, another client, back: never shown as saved (Books.mem), the browser asks
  M. (review 8 #7) a viewer's rows are shown only: never kept, nothing asked
  N. (check 1 #1/#6, U1/T1) salaries typed in, Use these salaries, the page left: kept, never saved; Save on the page: nothing
     held, the browser does not ask, the page never says them typed or not saved
  O. (check 1 #6, U2) typing started and cancelled, the month's sheet saved on the page: the typed draft dropped too, and said
  Q. (check 1 #3) a saved month opened with Edit and closed with Cancel: nothing said typed; the page and the browser agree
  R. (check 1 #4) the books could not be opened, another month set aside: one primary (Try again)
  S. (check 1 low 4) Remove says what it did; a month set aside said on a saved month too
  T. (check 2 #1/#7) salaries typed after leaving the page with others not saved: never removed by anything else ending
  U. (check 2 #3) Oct left not saved, back and Oct picked: never said saved while the store does not have it
  V. (check 2 #4/#6) Oct left not saved, back on that Payroll: the rows or the way to them shown with no forced redraw
  W. (check 3 #1) page Save, the page left and opened again while it is written, the write refused: kept, said where
  X. (check 3 #2) page Save, another month picked while it is written, the write refused: never 'Saved', the rows back
  Y. (check 4) page Save still being written: said as being saved at once, no second Save; another month's Save waits
  Z. (check 4) typed salaries saved on the page, the page left while they are written: once stored, never said typed
  c5a-c5h. (check 5) a Save that is written slowly and SUCCEEDS takes away only what it stored: (a) another month's rows whose
     leave card 'Save them' was refused ('still saving') stay on the page, the month picked then never opened later; (b, c)
     salaries typed for the month while its sheet is written stay (the page left and opened again too); (d) another month's
     rows left with 'Leave, keep for later' during the write stay kept; (e) a corrected sheet of the same month set aside
     during the write stays kept and can be opened; (f) a refused Save never puts its rows over a sheet whose columns are
     being checked; (g) a copy set aside before a Save of its month goes with that Save, as before;
     (h) a sheet read while the leave card's 'Save them' is written stays on the page
Run under flock /tmp/fincom-app.lock with the other screen tests. LEAVE_PORT (8743)."""
import os, sys, json, subprocess, threading, functools, http.server, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__))
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("LEAVE_PORT") or 8743)
fails, errors = [], []
ONLY = os.environ.get("LEAVE_ONLY", "")
def want(k): return not ONLY or k in ONLY
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions", "PF Payable": "Duties & Taxes", "ESI Payable": "Duties & Taxes" };
process.stdout.write(JSON.stringify(booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: PL }))));
"""
BOOKS = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
SHEET = "\n".join([
    "Emp Code,Employee Name,Days Paid,Basic,HRA,Gross Salary,PF (Employee),Prof Tax,TDS,Net Pay,Month",
    "T01,Test Person One,31,20000,8000,28000,1800,200,1000,25000,Oct-2026",
    "T02,Test Person Two,31,15000,6000,21000,1800,200,0,19000,Oct-2026",
])
tmp = tempfile.mkdtemp(prefix="payroll-leave-"); SF = os.path.join(tmp, "salary-oct.csv"); open(SF, "w").write(SHEET); SF2 = os.path.join(tmp, "salary-nov-y.csv"); open(SF2, "w").write(SHEET.replace("Oct-2026", "Nov-2026"))
NL_ON = "try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}"
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# two made-up clients, their books in this browser's store; the page opened on c1's Payroll by the real openBooks
SEED = """async (books) => { S.firm.firmName = "Sample & Co";
  const mk = (id, name) => { const co = newCompany({name}); co.id = id; co.stats = {}; S.companies[id] = co; S.data[id] = {parties: {}, entries: {}, loaded: true}; co.payrollMethod = {value: "journal", by: "Made-up Person", at: "2026-11-01T10:00:00Z"}; return co; };
  mk("c1", "Sample Traders Pvt Ltd"); mk("c2", "Other Sample LLP");
  S.account = {me: {role: "owner", name: "Made-up Person"}};
  const b1 = JSON.parse(JSON.stringify(books)); b1.cid = "c1"; b1.salary = []; b1.meta = Object.assign({}, b1.meta, {note: "ORIGINAL"});
  b1.vouchers = (b1.vouchers || []).concat([0, 1, 2, 3].map((i) => ({id: "a" + i, date: "2026100" + (i + 1), type: "Journal", no: "A" + i, narr: "Made-up entry " + i, ent: [{l: "Rent", a: -500 - i}, {l: "Cash", a: 500 + i}]})));
  const b2 = JSON.parse(JSON.stringify(books)); b2.cid = "c2"; b2.salary = []; b2.vouchers = [];
  await Books.save("c1", b1); await Books.save("c2", b2); Books.mem.clear();
  window.loadRegisters = async () => {}; window.SheetAI = undefined; Cloud.on = () => false;
  window.__toasts = []; const t = window.toast; window.toast = function(m) { window.__toasts.push(String(m)); return t.apply(this, arguments); };
  S.books = null; S.coId = "c1"; await openBooks("c1");
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return true; }"""
STORED = """async (cid) => { const d = await Books.read(cid, 0); return d ? {n: (d.vouchers || []).length, note: (d.meta || {}).note || "", sal: (d.salary || []).map((r) => r.month + "/" + r.name)} : null; }"""
MEMS = """(cid) => { const d = Books.mem.get(cid); return d ? {note: (d.meta || {}).note || "", sal: (d.salary || []).map((r) => r.month + "/" + r.name)} : null; }"""
KEPT = "Kept for Sample Traders Pvt Ltd, Oct 2026. Open Payroll for Sample Traders Pvt Ltd to save them."
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=6000)
    except Exception: pass
    pg.wait_for_timeout(150)
def page(br):
    ctx = br.new_context(viewport={"width": 1440, "height": 900}); ctx.add_init_script(NL_ON)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto(URL); pg.wait_for_timeout(800); pg.evaluate(READY); pg.wait_for_timeout(300)
    pg.evaluate(SEED, BOOKS); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg, 700)
    return ctx, pg
def upload(pg):
    pg.set_input_files("[data-sheet-in]", SF); settle(pg, 600)
    if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
def route(pg, h, ms=900): pg.evaluate("(h) => Route.apply(h)", h); settle(pg, ms)
def ask(pg): return pg.inner_text("[data-leave-ask]").replace("\n", " ") if pg.locator("[data-leave-ask]").count() else ""
def press(pg, b):
    if pg.locator("[data-leave-ask] [data-leave=%s]" % b).count(): pg.click("[data-leave-ask] [data-leave=%s]" % b); settle(pg, 700); return True
    return False
def toasts(pg): return pg.evaluate("() => window.__toasts.slice()")
def saidSaved(ts): return [t for t in ts if " saved" in t and "not saved" not in t.lower()]
SLOW_READ = """() => { const g = IDBStore.gets; window.__once = 1; IDBStore.gets = function(ks) { const p = g.apply(this, arguments); if (window.__once && String(ks[0]).endsWith(':c1')) { window.__once = 0; return p.then((v) => new Promise((ok) => setTimeout(() => ok(v), 2500))); } return p; }; Books.mem.clear(); }"""
def typein(pg):
    pg.click("[data-manual]"); settle(pg, 500)
    pg.fill("[aria-label='Employee row 1']", "Test Person Five"); pg.fill("[aria-label='Basic row 1']", "30000"); pg.fill("[aria-label='Net row 1']", "30000"); pg.wait_for_timeout(300)
PRIM = "() => [...document.querySelectorAll('[data-payroll] .primary')].filter((e) => e.offsetParent).map((e) => e.innerText.trim())"
BU = "() => { const e = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(e); return e.defaultPrevented; }"
HELD = "() => window.FinComPayrollHeld()"
SLOWFAIL = """(ms) => { const r = Books.saveNow; window.__sf = 1; Books.saveNow = function() { const self = this, a = arguments;
  if (window.__sf) { window.__sf = 0; return new Promise((ok, no) => setTimeout(() => no(new Error('Made-up write failure')), ms)); }
  return r.apply(self, a); }; if (typeof Engine === 'object') Engine.canStore = () => false; }"""
SLOW_WRITE_MS = """(ms) => { const r = Books.saveNow; Books.saveNow = function() { const self = this, a = arguments; return new Promise((ok) => setTimeout(ok, ms)).then(() => r.apply(self, a)); }; }"""
SLOW_WRITE = """() => { const r = Books.saveNow; Books.saveNow = function() { const self = this, a = arguments; return new Promise((ok) => setTimeout(ok, 2500)).then(() => r.apply(self, a)); }; }"""
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        print("== A. (#1) the books still opening, then another client: nothing saved, kept and said")
        ctx, pg = page(br); upload(pg)
        ok(pg.locator("[data-keep]").count() == 1 and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "A. Oct read, not saved: held for c1")
        route(pg, "#/c/c2/books/payroll")
        q = ask(pg)
        ok(KEPT in q and pg.locator("[data-leave-ask] [data-leave=save]").count() == 0, "A. leaving for another client: no Save offered, said kept for the client and month: " + q)
        ok(pg.locator("[data-leave-ask] [data-leave=drop]").count() == 1 and pg.inner_text("[data-leave-ask] [data-leave=drop]").strip() == "Leave, keep for later", "A. (low 10f) the way out says the salaries are kept: Leave, keep for later")
        press(pg, "drop")
        pg.evaluate(SLOW_READ)
        route(pg, "#/c/c1/books/payroll", 300)
        opening = pg.evaluate("() => !!(S.books && S.books.cid === 'c1' && S.books.loading)")
        route(pg, "#/c/c2/books/payroll", 300)
        q = ask(pg)
        ok(pg.locator("[data-leave-ask] [data-leave=save]").count() == 0 and KEPT in q, "A. c1 still opening (%s), then left for c2: no Save offered, kept and said: %s" % (opening, q))
        # (an old build offers Save here: pressed, as a person would, to show what it did)
        press(pg, "save") or press(pg, "drop")
        pg.wait_for_timeout(3500)
        st, mem, ts = pg.evaluate(STORED, "c1"), pg.evaluate(MEMS, "c1"), toasts(pg)
        ok(not saidSaved(ts) or any(x.startswith("202610/") for x in (mem or {}).get("sal", [])), "A. never 'saved' while c1's books in memory do not have them (toasts %s, memory %s)" % (ts[-3:], mem))
        ok(not any(x.startswith("202610/") for x in st["sal"]) and st["note"] == "ORIGINAL" and st["n"] >= 4, "A. nothing written into c1's store while it opened (%s)" % st)
        ok("c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "A. the rows still kept for c1")
        route(pg, "#/c/c1/books/payroll", 1800)
        ok(pg.locator("[data-keep]").count() == 1 and "Oct 2026 salaries" in pg.inner_text("[data-step=read]"), "A. c1 again: its Oct salaries there, to save")
        if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 900)
        ok(any("2 employees saved for Oct 2026" in t for t in toasts(pg)), "A. Save on c1's Payroll: saved, and said (%s)" % toasts(pg)[-2:])
        pg.evaluate("async () => { S.books.meta = Object.assign({}, S.books.meta, {note: 'LATER-EDIT'}); await saveBooks(); }"); settle(pg, 700)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and st["note"] == "LATER-EDIT" and st["n"] >= 4, "A. a later save of c1 keeps them, and every entry (%s)" % st)
        ctx.close()
        print("== B. (#2) a save of c1 still being written, then another client: never written over")
        ctx, pg = page(br); upload(pg)
        pg.evaluate(SLOW_WRITE)
        pg.evaluate("() => { S.books.meta = Object.assign({}, S.books.meta, {note: 'NEWER-CHANGE'}); saveBooks(); }")
        route(pg, "#/c/c2/books/payroll", 700)
        q = ask(pg)
        offered = pg.locator("[data-leave-ask] [data-leave=save]").count() == 1
        ok(not offered and KEPT in q, "B. leaving for another client: no Save offered, kept and said: " + q)
        press(pg, "save") or press(pg, "drop")
        pg.wait_for_timeout(7000)
        st, mem, ts = pg.evaluate(STORED, "c1"), pg.evaluate(MEMS, "c1"), toasts(pg)
        ok(st["note"] == "NEWER-CHANGE" and (mem is None or mem["note"] == "NEWER-CHANGE"), "B. the newer change kept in the store and in memory (store %s, memory %s)" % (st, mem))
        n = sum(1 for x in st["sal"] if x.startswith("202610/")); held = "c1" in pg.evaluate("() => window.FinComPayrollHeld()")
        # (check 3 low 7) the leave question saves nothing (check 2): only the kept branch
        ok(n == 0 and held and not saidSaved(ts) and KEPT in q, "B. leaving: the rows kept for c1 and said so (never written by the leave question, never said saved): store %s, kept %s, toasts %s" % (st["sal"], held, ts[-2:]))
        ctx.close()
        print("== C. (check 2) the same client, its books fully open: no Save offered, kept and said; saved on the page")
        ctx, pg = page(br); upload(pg)
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        q = ask(pg)
        ok(pg.locator("[data-leave-ask] [data-leave=save]").count() == 0 and KEPT in q and pg.inner_text("[data-leave-ask] [data-leave=drop]").strip() == "Leave, keep for later", "C. another page of the same client, books open: no Save offered, kept and said: " + q)
        press(pg, "save") or press(pg, "drop")
        st = pg.evaluate(STORED, "c1")
        ok(not any(x.startswith("202610/") for x in st["sal"]) and not saidSaved(toasts(pg)) and "c1" in pg.evaluate(HELD), "C. nothing written, never said saved, kept for c1 (%s, %s)" % (st["sal"], toasts(pg)[-1:]))
        route(pg, "#/c/c1/books/payroll", 900)
        if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 900)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and st["n"] >= 4 and any("2 employees saved for Oct 2026" in t for t in toasts(pg)) and not pg.evaluate(HELD), "C. back on Payroll, Save: stored, said, nothing held (%s, %s)" % (st["sal"], toasts(pg)[-1:]))
        ctx.close()
        ctx, pg = page(br); upload(pg)
        st0 = pg.evaluate(STORED, "c1")
        pg.evaluate("async () => { Books.mem.delete('c1'); const m = await Books.load('c1'); window.__full = S.books; S.books = Object.assign({loading: true, cached: true}, m); }")
        r = pg.evaluate("() => Drafts.save('payroll:c1')"); settle(pg, 700)
        ok(r is False and pg.evaluate(STORED, "c1") == st0 and any(KEPT in t for t in toasts(pg)) and not saidSaved(toasts(pg)), "C. c1's books still loading from this browser's copy: nothing written, kept and said (%s, %s)" % (r, toasts(pg)[-1:]))
        ok("c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "C. still loading: the rows kept for c1")
        ctx.close()
        print("== D. (check 2) the leave question writes nothing")
        ctx, pg = page(br); upload(pg)
        pg.evaluate("() => { const s = window.saveBooks; window.__sb = 0; window.saveBooks = function() { window.__sb++; return s.apply(this, arguments); }; }")
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        press(pg, "save") or press(pg, "drop"); settle(pg, 700)
        ts = toasts(pg)
        ok(pg.evaluate("() => window.__sb") == 0 and not saidSaved(ts) and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "D. nothing written (saveBooks called %d times), kept for c1 (%s)" % (pg.evaluate("() => window.__sb"), ts[-2:]))
        ctx.close()
        BU = "() => { const e = new Event('beforeunload', {cancelable: true}); window.dispatchEvent(e); return e.defaultPrevented; }"
        HELD = "() => window.FinComPayrollHeld()"
        print("== E. (review 7 #1) left with 'Leave, keep for later': the browser asks before a reload or close")
        ctx, pg = page(br); upload(pg)
        ok(pg.evaluate(BU), "E. control: on Payroll with Oct not saved, the browser asks before a reload")
        route(pg, "#/c/c2/books/payroll")
        press(pg, "drop")
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "E. left for c2 with 'Leave, keep for later': still kept for c1 (%s), the browser asks (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        pg.evaluate("() => { window.saveBooks = async () => ({ok: false, why: 'Made-up failure.'}); }")
        route(pg, "#/c/c1/books/payroll", 1200)
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        press(pg, "save") or press(pg, "drop")
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "E. left the same client's Payroll: kept for c1 (%s), the browser asks (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        pg.evaluate("() => { if (typeof forgetUnsaved === 'function') forgetUnsaved(); else window.FinComPayrollForget(); }"); settle(pg, 300)
        ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "E. signed out (forgetUnsaved): nothing kept, nothing asked (%s, %s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        ctx.close()
        print("== F. (review 7 #1) another month picked, 'Leave without saving': the browser asks")
        ctx, pg = page(br); upload(pg)
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 600)
        ok(pg.locator("[data-leave-go]").count() == 1, "F. the page asks first (Save them / Leave without saving / Stay)")
        if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 600)
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "F. Oct set aside for its month (%s): the browser asks before a reload (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "F. on another page: still kept, the browser asks (%s)" % pg.evaluate(BU))
        ctx.close()
        print("== G. (review 7 #2) the store refuses the write: never 'saved'")
        FAILW = """() => { const t = IDBStore.tx; window.__f = 1; IDBStore.tx = function() { if (window.__f) { window.__f = 0; return Promise.reject(new Error('Made-up write failure')); } return t.apply(this, arguments); }; if (typeof Engine === 'object') Engine.canStore = () => false; }"""
        ctx, pg = page(br); upload(pg)
        pg.evaluate(FAILW)
        pg.click("[data-keep]"); settle(pg, 900)
        ts, st = toasts(pg), pg.evaluate(STORED, "c1")
        stored = any(x.startswith("202610/") for x in st["sal"])
        ok(not (saidSaved(ts) and not stored), "G. Save: 'saved' said only when the store has the rows (said %s, store %s)" % (saidSaved(ts), st["sal"]))
        ok(stored or (pg.locator("[data-keep]").count() == 1 and "c1" in pg.evaluate(HELD) and any("Made-up write failure" in t for t in ts)), "G. not stored: the rows still on the page to save, kept for c1, the reason said (%s, %s)" % (pg.evaluate(HELD), ts[-1:]))
        pg.click("[data-keep]") if pg.locator("[data-keep]").count() else None; settle(pg, 900)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and any("2 employees saved for Oct 2026" in t for t in toasts(pg)), "G. Save again: stored, and said (%s)" % st["sal"])
        ctx.close()
        ctx, pg = page(br); upload(pg)
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 600)
        pg.evaluate(FAILW)
        if pg.locator("[data-leave-save]").count(): pg.click("[data-leave-save]"); settle(pg, 900)
        ts, st = toasts(pg), pg.evaluate(STORED, "c1")
        stored = any(x.startswith("202610/") for x in st["sal"])
        ok(not (saidSaved(ts) and not stored), "G. the leave card's 'Save them': never 'saved' when the store refused it (said %s, store %s)" % (saidSaved(ts), st["sal"]))
        ok(stored or (pg.locator("[data-step=read]").count() == 1 and "Oct 2026 salaries" in pg.inner_text("[data-step=read]") and pg.locator("[data-keep]").count() == 1), "G. not stored: still on Oct, its salaries there to save (not moved on to Nov)")
        ctx.close()
        SFN = os.path.join(tmp, "salary-nov.csv"); open(SFN, "w").write(SHEET.replace("Oct-2026", "Nov-2026").replace("T01,Test Person One", "N01,Test Person Three").replace("T02,Test Person Two", "N02,Test Person Four"))
        print("== K. (review 8 #3/#7) salaries typed in and not saved: the browser asks; Remove these salaries drops them")
        ctx, pg = page(br)
        pg.click("[data-manual]"); settle(pg, 500)
        pg.fill("[aria-label='Employee row 1']", "Test Person Five"); pg.fill("[aria-label='Basic row 1']", "30000"); pg.fill("[aria-label='Net row 1']", "30000"); pg.wait_for_timeout(300)
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "K. typed, not saved: kept for c1 (%s), the browser asks before a reload (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        pg.evaluate("() => goClient('bank')"); settle(pg, 800)
        ok(pg.evaluate(BU), "K. on another page: the browser still asks")
        route(pg, "#/c/c1/books/payroll", 900)
        ok("You typed salaries for" in pg.inner_text("[data-pr-now]") and pg.locator("[data-pr-now] [data-pr-remove]").count() == 1, "K. back: said, with Remove these salaries: " + pg.inner_text("[data-pr-now]"))
        if pg.locator("[data-pr-remove]").count(): pg.click("[data-pr-remove]"); settle(pg, 400)
        ok(not pg.evaluate(HELD) and not pg.evaluate(BU) and "You typed" not in pg.inner_text("[data-payroll]"), "K. removed: nothing kept, nothing asked")
        ctx.close()
        ctx, pg = page(br); upload(pg)
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 600)
        if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 600)
        n = pg.inner_text("[data-pr-now]")
        ok("Oct 2026’s salaries are not saved yet." in n and pg.locator("[data-pr-now] [data-pr-aside]").count() == 1 and pg.locator("[data-pr-now] [data-pr-remove]").count() == 1 and pg.evaluate("() => [...document.querySelectorAll('[data-payroll] .primary')].filter((e) => e.offsetWidth).length") == 1, "K. Oct set aside, the page on Sep: said once, Open them and Remove these salaries, Upload still the one primary: " + n)
        if pg.locator("[data-pr-remove]").count(): pg.click("[data-pr-remove]"); settle(pg, 400)
        ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "K. removed: nothing kept, nothing asked (%s)" % pg.evaluate(HELD))
        upload(pg)
        ok(pg.locator("[data-pr-now] [data-pr-remove]").count() == 1, "K. read, not saved: Remove these salaries beside the line")
        if pg.locator("[data-pr-remove]").count(): pg.click("[data-pr-remove]"); settle(pg, 400)
        ok(not pg.evaluate(HELD) and pg.locator("[data-keep]").count() == 0, "K. removed from the page too")
        ctx.close()
        print("== L. (review 8 #11) a refused Save, another client, back, reload: never shown as saved, the browser asks")
        ctx, pg = page(br); upload(pg)
        pg.evaluate(FAILW)
        pg.click("[data-keep]"); settle(pg, 900)
        mem = pg.evaluate(MEMS, "c1")
        ok(not any(x.startswith("202610/") for x in (mem or {}).get("sal", [])), "L. the copy held in memory without the refused rows (%s)" % mem)
        route(pg, "#/c/c2/books/payroll"); press(pg, "drop")
        route(pg, "#/c/c1/books/payroll", 1800)
        shown = pg.evaluate("() => Array.from(document.querySelectorAll('[data-kept]')).map((e) => e.getAttribute('data-kept'))")
        ok("202610" not in shown, "L. back on c1: Oct not listed as saved (%s)" % shown)
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU) and pg.locator("[data-keep]").count() == 1, "L. Oct kept for c1 to save (%s), the browser asks before a reload (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        ctx.close()
        print("== M. (review 8 #7) a viewer: rows read are shown only, never kept, nothing asked")
        ctx, pg = page(br)
        pg.evaluate("() => { S.account.me.role = 'viewer'; render(); }"); settle(pg, 400)
        upload(pg)
        ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "M. viewer, a sheet read: nothing kept (%s), nothing asked (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        ok("shown here only" in pg.inner_text("[data-pr-now]") and pg.locator("[data-pr-remove]").count() == 0, "M. the line says so: " + pg.inner_text("[data-pr-now]"))
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 600)
        pg.evaluate("() => goClient('bank')"); settle(pg, 800)
        ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "M. viewer, another month, another page: nothing kept, nothing asked")
        ctx.close()
        if want("N"):
            print("== N. (check 1 #1/#6) typed in, Use these salaries, the page left: kept; saved on the page: nothing held, nothing asked")
            ctx, pg = page(br); typein(pg)
            pg.click("[data-manual-done]"); settle(pg, 500)
            pg.evaluate("() => goClient('bank')"); settle(pg, 900)
            press(pg, "save") or press(pg, "drop")
            st, ts = pg.evaluate(STORED, "c1"), toasts(pg)
            ok(not any(x.endswith("/Test Person Five") for x in st["sal"]) and not saidSaved(ts) and "c1" in pg.evaluate(HELD) and pg.evaluate(BU), "N. left: not written, never said saved, kept, the browser asks (%s, %s)" % (st["sal"], ts[-1:]))
            route(pg, "#/c/c1/books/payroll", 900)
            if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 900)
            st, ts = pg.evaluate(STORED, "c1"), toasts(pg)
            ok(any(x.endswith("/Test Person Five") for x in st["sal"]) and any("1 employee saved for " in t for t in ts), "N. back on Payroll, Save: stored, and said (%s, %s)" % (st["sal"], ts[-1:]))
            ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "N. nothing held (%s), the browser does not ask (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
            n = pg.inner_text("[data-pr-now]")
            ok("did not save them" not in n and "not saved yet" not in n and not pg.evaluate(HELD), "N. back on Payroll: never said typed and not saved: " + n.replace("\n", " | "))
            ctx.close()
        if want("O"):
            print("== O. (check 1 #6) typing started, cancelled; the month's sheet saved on the page: the typed draft dropped too")
            ctx, pg = page(br)
            pg.click("[data-manual]"); settle(pg, 400)
            pg.fill("[data-step=manual] input[type=month]", "2026-10"); settle(pg, 300)
            pg.fill("[aria-label='Employee row 1']", "Test Person One"); pg.fill("[aria-label='Basic row 1']", "20000"); pg.wait_for_timeout(300)
            pg.click("[data-manual-cancel]"); settle(pg, 300)
            n0 = pg.inner_text("[data-pr-now]")
            upload(pg)
            pg.click("[data-keep]"); settle(pg, 900)
            ok(sum(1 for x in pg.evaluate(STORED, "c1")["sal"] if x.startswith("202610/")) == 2, "O. Oct's sheet saved on the page")
            ok("You typed salaries for Oct 2026" in n0 and any("The salaries you typed for Oct 2026 are replaced by these." in t for t in toasts(pg)), "O. (check 2 low 2) the typed salaries replaced by the sheet: said (%r, %s)" % (n0, toasts(pg)[-1:]))
            ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "O. nothing held (%s), the browser does not ask (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
            pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 600)
            n = pg.inner_text("[data-pr-now]")
            ok("not saved yet" not in n and "did not save them" not in n, "O. on Nov: Oct never said not saved: " + n.replace("\n", " | "))
            ctx.close()
        if want("Q"):
            print("== Q. (check 1 #3) a saved month opened with Edit and closed with Cancel: nothing said typed")
            ctx, pg = page(br); upload(pg); pg.click("[data-keep]"); settle(pg, 900)
            pg.click("[data-kept-edit='202610']"); settle(pg, 500)
            pg.click("[data-manual-cancel]"); settle(pg, 500)
            n, held = pg.inner_text("[data-pr-now]"), pg.evaluate(HELD)
            ok("You typed salaries" not in n and pg.locator("[data-pr-now] [data-pr-remove]").count() == 0, "Q. Edit, Cancel: not said typed, no Remove: " + n.replace("\n", " | "))
            ok(("not save" in n) == bool(held) and not pg.evaluate(BU), "Q. the page and the browser agree (held %s)" % held)
            ctx.close()
        if want("R"):
            print("== R. (check 1 #4) the books could not be opened, another month set aside: one primary")
            for w, h in ((1440, 900), (1366, 768), (390, 844)):
                ctx, pg = page(br); pg.set_viewport_size({"width": w, "height": h}); upload(pg)
                pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 500)
                if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 600)
                pg.evaluate("() => { window.__full = S.books; S.books = {cid: 'c1', loading: true, openFailed: 'made-up reason'}; render(); }"); settle(pg, 600)
                pr = pg.evaluate(PRIM)
                ok(pr == ["Try again"], "R. %d: books failed, Oct set aside: one primary, Try again (%s)" % (w, pr))
                ctx.close()
        if want("S"):
            print("== S. (check 1 low 4) Remove says what it did; aside said on a saved month")
            ctx, pg = page(br)
            SFN2 = os.path.join(tmp, "salary-nov2.csv"); open(SFN2, "w").write(SHEET.replace("Oct-2026", "Nov-2026"))
            upload(pg); pg.click("[data-keep]"); settle(pg, 900)
            pg.set_input_files("[data-sheet-in]", SFN2); settle(pg, 600)
            if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
            pg.click("[data-kept-open='202610']"); settle(pg, 500)
            if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 600)
            n = pg.inner_text("[data-pr-now]")
            ok("Nov 2026’s salaries are not saved yet." in n and pg.locator("[data-pr-now] [data-pr-aside='202611']").count() == 1, "S. Oct saved shown, Nov set aside: said on the saved month too: " + n.replace("\n", " | "))
            if pg.locator("[data-pr-now] [data-pr-remove]").count(): pg.click("[data-pr-now] [data-pr-remove]"); settle(pg, 400)
            ok(any("Nov 2026" in t and "removed" in t for t in toasts(pg)) and not pg.evaluate(HELD), "S. Remove: said what it did (%s), nothing held" % toasts(pg)[-1:])
            ctx.close()
        if want("T"):
            print("== T. (check 2 #1/#7) salaries typed after leaving the page with others not saved: never removed by anything else ending")
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOW_WRITE_MS, 4000)
            pg.evaluate("() => goClient('bank')"); settle(pg, 500)
            press(pg, "save") or press(pg, "drop")
            route(pg, "#/c/c1/books/payroll", 600)
            pg.click("[data-manual]"); settle(pg, 500)
            pg.fill("[data-step=manual] input[type=month]", "2026-10"); settle(pg, 300)
            pg.fill("[aria-label='Employee row 1']", "Test Person Nine"); pg.fill("[aria-label='Basic row 1']", "9000"); pg.wait_for_timeout(300)
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "T. typing Oct by hand: kept for c1, the browser asks")
            pg.wait_for_timeout(5500); settle(pg, 300)
            nm = pg.input_value("[aria-label='Employee row 1']") if pg.locator("[aria-label='Employee row 1']").count() else ""
            ok(nm == "Test Person Nine", "T. 5 s later the typed row is still in the open table (%r)" % nm)
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "T. still kept for c1 (%s), the browser still asks (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
            ctx.close()
        if want("U"):
            print("== U. (check 2 #3) Oct left not saved, back and Oct picked: never said saved while the store does not have it")
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOWFAIL, 3000)
            pg.evaluate("() => goClient('bank')"); settle(pg, 500)
            press(pg, "save") or press(pg, "drop")
            route(pg, "#/c/c1/books/payroll", 500)
            pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 500)
            if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 500)
            for when in ("during", "after"):
                if when == "after": pg.wait_for_timeout(3500); settle(pg, 300)
                n, body = pg.inner_text("[data-pr-now]"), pg.inner_text("[data-payroll]")
                st = pg.evaluate(STORED, "c1")
                inStore = any(x.startswith("202610/") for x in st["sal"])
                ok(inStore or (not n.startswith("Saved") and "replace the ones already saved" not in body and pg.locator("[data-kept='202610']").count() == 0), "U. %s: Oct not in the store, never said saved (%s): %s" % (when, st["sal"], n.replace("\n", " | ")))
            ok(not any(x.startswith("202610/") for x in pg.evaluate(STORED, "c1")["sal"]) and "c1" in pg.evaluate(HELD), "U. nothing written; Oct still kept for c1 (%s)" % pg.evaluate(HELD))
            ok(pg.locator("[data-keep]").count() == 1 and "Oct 2026 salaries" in pg.inner_text("[data-step=read]"), "U. Oct's rows on the page, to save")
            ctx.close()
        if want("V"):
            print("== V. (check 2 #4/#6) Oct left not saved, back on that Payroll: the rows shown there without a forced redraw; no 'Open Payroll' toast on it")
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOWFAIL, 2500)
            pg.evaluate("() => goClient('bank')"); settle(pg, 500)
            press(pg, "save") or press(pg, "drop")
            route(pg, "#/c/c1/books/payroll", 300)
            t0 = len(toasts(pg))
            pg.wait_for_timeout(3500)
            body = pg.inner_text("[data-payroll]")
            ok(pg.locator("[data-kept-saving]").count() == 0 and "Saving Oct 2026" not in body, "V. nothing said as being saved: " + body[:200].replace("\n", " | "))
            ok(("You uploaded salaries for Oct 2026 and did not save them." in body and pg.locator("[data-pr-continue]").count() == 1) or ("Oct 2026’s salaries are not saved yet." in body and pg.locator("[data-pr-aside='202610']").count() == 1) or (pg.locator("[data-keep]").count() == 1 and "Oct 2026 salaries" in pg.inner_text("[data-step=read]")), "V. Oct's rows there, or the way to them, with no forced redraw: " + body[:200].replace("\n", " | "))
            ok(not any("Open Payroll for Sample Traders" in t for t in toasts(pg)[t0:]), "V. no toast telling to open the Payroll that is open (%s)" % toasts(pg)[t0:])
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "V. kept for c1, the browser asks")
            ctx.close()
        def kept_list(pg): return pg.evaluate("() => [...document.querySelectorAll('[data-kept]')].map((e) => e.getAttribute('data-kept'))")
        if want("W"):
            print("== W. (check 3 #1) page Save, the page left and opened again while it is written, then the write fails: the rows kept, said where")
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOWFAIL, 3500)
            pg.click("[data-keep]"); pg.wait_for_timeout(400)
            pg.evaluate("() => goClient('bank')"); settle(pg, 500); press(pg, "drop")
            route(pg, "#/c/c1/books/payroll", 500)
            body = pg.inner_text("[data-payroll]")
            ok("202610" not in kept_list(pg) and "Oct 2026 · 2 employees" not in body, "W. during the write: Oct never listed under Months saved (%s)" % kept_list(pg))
            ok("Saving Oct 2026’s salaries…" in body, "W. during the write: said as being saved: " + body[:160].replace("\n", " | "))
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "W. during the write: held for c1, the browser asks (%s)" % pg.evaluate(HELD))
            pg.wait_for_timeout(3800); settle(pg, 300)
            ts = toasts(pg)
            ok(any("Made-up write failure" in t for t in ts) and not any("They stay on this page" in t for t in ts) and any("Kept for Sample Traders Pvt Ltd, Oct 2026" in t for t in ts), "W. the failure said, and where the rows are kept (never 'They stay on this page' of a page gone): %s" % ts[-1:])
            ok(not any("open Payroll for" in t for t in ts) and any("open them here to save them" in t for t in ts), "W. (check 4) Payroll open again when it failed: not told to open the Payroll that is open: %s" % ts[-1:])
            pg.evaluate("() => render()"); settle(pg, 400)
            body = pg.inner_text("[data-payroll]")
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "W. after the failure and a redraw: held for c1, the browser asks (%s)" % pg.evaluate(HELD))
            ok("You uploaded salaries for Oct 2026 and did not save them." in body and pg.locator("[data-pr-continue]").count() == 1 and "Months saved" not in body, "W. the page says Oct is not saved, with Continue: " + body[:200].replace("\n", " | "))
            pg.evaluate("() => goClient('bank')"); settle(pg, 500); press(pg, "drop")
            route(pg, "#/c/c1/books/payroll", 700)
            ok(pg.locator("[data-pr-continue]").count() == 1 or pg.locator("[data-pr-aside='202610']").count() == 1, "W. left and opened again: the way to Oct's rows still there")
            for b in ("[data-pr-continue]", "[data-pr-aside='202610']"):
                if pg.locator(b).count(): pg.click(b); settle(pg, 400); break
            pg.click("[data-keep]") if pg.locator("[data-keep]").count() else None; settle(pg, 900)
            st = pg.evaluate(STORED, "c1")
            ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and pg.evaluate(HELD) == [], "W. Continue, Save: stored, nothing held (%s, %s)" % (st["sal"], pg.evaluate(HELD)))
            ctx.close()
        if want("Y"):
            print("== Y. (check 4) page Save still being written: said as being saved at once, no second Save, nothing asked of rows being saved; another month's Save waits for it")
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOW_WRITE_MS, 3500)
            pg.click("[data-keep]"); pg.wait_for_timeout(400)
            ok(pg.locator("[data-saving]").count() == 1 and pg.locator("[data-keep]").count() == 0 and pg.inner_text("[data-pr-now]").startswith("Saving Oct 2026’s salaries…"), "Y. during the write: 'Saving Oct 2026’s salaries…', no Save to press again: " + pg.inner_text("[data-pr-now]"))
            pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
            ok(pg.locator("[data-leave-save]").count() == 0 and "not saved yet" not in pg.inner_text("[data-payroll]"), "Y. another month picked during the write: nothing asked about rows being saved")
            pg.set_input_files("[data-sheet-in]", SF2); settle(pg, 600)
            ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026 salaries" in pg.inner_text("[data-step=read]"), "Y. Nov's sheet read during the write, with Save")
            pg.click("[data-keep]"); settle(pg, 400)
            st = pg.evaluate(STORED, "c1")
            ok(any("still saving Oct 2026’s salaries" in t for t in toasts(pg)) and not saidSaved(toasts(pg)) and pg.locator("[data-keep]").count() == 1, "Y. Save of Nov during Oct's write: waits, said, Nov's rows stay with Save (%s)" % toasts(pg)[-1:])
            ok(st["sal"] == [] and kept_list(pg) == [] and "c1" in pg.evaluate(HELD), "Y. during the write: nothing in the store yet, no month listed as saved, held (%s, %s)" % (st["sal"], kept_list(pg)))
            pg.wait_for_timeout(3600); settle(pg, 400)
            st = pg.evaluate(STORED, "c1")
            ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and kept_list(pg) == ["202610"] and any("2 employees saved for Oct 2026." in t for t in toasts(pg)), "Y. Oct's write done: stored, listed, said (%s, %s)" % (st["sal"], kept_list(pg)))
            ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026 salaries" in pg.inner_text("[data-step=read]") and "c1" in pg.evaluate(HELD), "Y. Nov's rows still on the page, not saved, held")
            pg.click("[data-keep]"); pg.wait_for_timeout(3900); settle(pg, 400)
            st = pg.evaluate(STORED, "c1")
            ok(len(st["sal"]) == 4 and sorted(kept_list(pg)) == ["202610", "202611"] and pg.evaluate(HELD) == [] and not pg.evaluate(BU), "Y. Save of Nov after it: both months stored, nothing held (%s)" % st["sal"])
            ctx.close()
        if want("Z"):
            for back in (False, True):
                print("== Z. (check 4) typed salaries saved on the page, the page left while they are written (opened again meanwhile: %s): once stored, never said typed or not saved" % back)
                ctx, pg = page(br); typein(pg)
                pg.click("[data-manual-done]"); settle(pg, 500)
                pg.evaluate(SLOW_WRITE_MS, 3000)
                pg.click("[data-keep]"); pg.wait_for_timeout(400)
                pg.evaluate("() => goClient('bank')"); settle(pg, 500); press(pg, "drop")
                if back: route(pg, "#/c/c1/books/payroll", 500)
                ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "Z. during the write: held, the browser asks")
                pg.wait_for_timeout(3200); settle(pg, 400)
                st = pg.evaluate(STORED, "c1")
                ok(any(x.endswith("/Test Person Five") for x in st["sal"]) and pg.evaluate(HELD) == [] and not pg.evaluate(BU), "Z. written: stored, nothing held, the browser does not ask (%s, %s)" % (st["sal"], pg.evaluate(HELD)))
                if not back: route(pg, "#/c/c1/books/payroll", 700)
                pg.evaluate("() => render()"); settle(pg, 400)
                n = pg.inner_text("[data-pr-now]")
                ok("did not save them" not in n and "not saved yet" not in n and pg.locator("[data-pr-continue]").count() == 0 and len(kept_list(pg)) == 1 and pg.evaluate(HELD) == [], "Z. on Payroll: the month listed as saved, never said typed and not saved: " + n.replace("\n", " | "))
                ctx.close()
        if want("X"):
            for cloud in (False, True):
                print("== X. (check 3 #2) page Save, another month picked while it is written, the write refused (cloud %s): never 'Saved', the rows back on the page" % cloud)
                ctx, pg = page(br); upload(pg)
                if cloud: pg.evaluate("() => { Cloud.on = () => true; }")
                pg.evaluate(SLOWFAIL, 3500)
                pg.click("[data-keep]"); pg.wait_for_timeout(400)
                pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
                ok("202610" not in kept_list(pg) and pg.locator("[data-kept-open='202610']").count() == 0, "X. during the write: Oct not under Months saved, nothing to open as saved (%s)" % kept_list(pg))
                pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 400)
                ok(pg.locator("[data-saved]").count() == 0 and not pg.inner_text("[data-pr-now]").startswith("Saved"), "X. Oct picked during the write: never 'Saved': " + pg.inner_text("[data-pr-now]"))
                pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
                pg.wait_for_timeout(3800); settle(pg, 300)
                n = pg.inner_text("[data-pr-now]")
                ok(pg.locator("[data-saved]").count() == 0 and not n.startswith("Saved") and pg.locator("[data-keep]").count() == 1 and "Oct 2026 salaries" in pg.inner_text("[data-step=read]"), "X. refused: Oct's rows back on the page with Save, never 'Saved': " + n)
                ok(any("They stay on this page" in t for t in toasts(pg)), "X. refused: said they stay on this page (%s)" % toasts(pg)[-1:])
                pg.evaluate("() => render()"); settle(pg, 400)
                ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU) and pg.locator("[data-keep]").count() == 1, "X. after a redraw: still held for c1, the browser asks, the rows there (%s)" % pg.evaluate(HELD))
                pg.evaluate("() => goClient('bank')"); settle(pg, 700)
                ok(pg.locator("[data-leave-ask]").count() == 1, "X. leaving asks first")
                press(pg, "drop")
                route(pg, "#/c/c1/books/payroll", 700)
                body = pg.inner_text("[data-payroll]")
                ok("No salaries saved for this client yet." not in body and (pg.locator("[data-keep]").count() == 1 or pg.locator("[data-pr-continue]").count() == 1 or pg.locator("[data-pr-aside='202610']").count() == 1), "X. back on Payroll: Oct's rows or the way to them: " + body[:200].replace("\n", " | "))
                ctx.close()
        def sheet5(name, mon, people):
            f = os.path.join(tmp, name); open(f, "w").write("\n".join(["Emp Code,Employee Name,Days Paid,Basic,HRA,Gross Salary,PF (Employee),Prof Tax,TDS,Net Pay,Month"] + ["%s,%s,30,%d,0,%d,0,0,0,%d,%s" % (c, n, a, a, a, mon) for c, n, a in people])); return f
        def row1(pg): return pg.input_value("[aria-label='Employee row 1']") if pg.locator("[aria-label='Employee row 1']").count() else "(no table)"
        def up5(pg, f):
            pg.set_input_files("[data-sheet-in]", f); settle(pg, 600)
            if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
        if want("c5a"):
            print("== c5a. (check 5 #1) Oct being written; a changed Nov sheet on the page, Dec picked, 'Save them' refused (still saving): when Oct is stored the Nov rows are still there")
            nov = sheet5("nov-a.csv", "Nov-2026", [("T03", "Test Person Three", 30000), ("T04", "Test Person Four", 20000)])
            nov2 = sheet5("nov-b.csv", "Nov-2026", [("T03", "Test Person Three", 31000), ("T04", "Test Person Four", 21000)])
            ctx, pg = page(br); up5(pg, nov); pg.click("[data-keep]"); settle(pg, 900)
            ok(kept_list(pg) == ["202611"], "c5a. Nov saved first (%s)" % kept_list(pg))
            up5(pg, SF); pg.evaluate(SLOW_WRITE_MS, 3500); pg.click("[data-keep]"); pg.wait_for_timeout(300)
            up5(pg, nov2)
            pg.fill("[data-sheet-month] input", "2026-12"); settle(pg, 400)
            ok(pg.locator("[data-leave-save]").count() == 1, "c5a. Dec picked over Nov's changed rows: the page asks")
            if pg.locator("[data-leave-save]").count(): pg.click("[data-leave-save]"); settle(pg, 400)
            ok(any("still saving Oct 2026’s salaries" in t for t in toasts(pg)) and pg.locator("[data-keep]").count() == 1, "c5a. 'Save them' during Oct's write: waits, said, Nov's rows stay (%s)" % toasts(pg)[-1:])
            pg.wait_for_timeout(3800); settle(pg, 500)
            st = pg.evaluate(STORED, "c1"); body = pg.inner_text("[data-payroll]")
            ok(any("2 employees saved for Oct 2026." in t for t in toasts(pg)) and sum(1 for x in st["sal"] if x.startswith("202610/")) == 2, "c5a. Oct stored and said (%s)" % st["sal"])
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "c5a. Nov's rows not saved are still held, the browser asks (%s)" % pg.evaluate(HELD))
            ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026 salaries" in body and "52,000" in body, "c5a. Nov's changed rows still on the page with Save, the page not moved to Dec: " + pg.inner_text("[data-pr-now]"))
            if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 400)
            if pg.locator("[data-keep-sure]").count(): pg.click("[data-keep-sure]")
            pg.wait_for_timeout(3900); settle(pg, 500)
            m = pg.evaluate("async () => { const d = await Books.read('c1', 0); return (d.salary || []).filter((r) => r.month === '202611').map((r) => r.gross); }")
            ok(sorted(m) == [21000, 31000] and pg.evaluate(HELD) == [] and "Nov 2026" in pg.inner_text("[data-pr-now]") + pg.inner_text("[data-step=read]"), "c5a. Save, Replace them: the changed Nov stored, nothing held, the page still on Nov (%s)" % m)
            ctx.close()
        if want("c5b"):
            print("== c5b. (check 5 #2/#3) Oct's sheet being written; salaries typed for Oct meanwhile stay when it is stored")
            ctx, pg = page(br); upload(pg); pg.evaluate(SLOW_WRITE_MS, 3500); pg.click("[data-keep]"); pg.wait_for_timeout(300)
            typein(pg)
            ok(row1(pg) == "Test Person Five", "c5b. typed during the write")
            pg.wait_for_timeout(3800); settle(pg, 500)
            ok(any("2 employees saved for Oct 2026." in t for t in toasts(pg)), "c5b. Oct's sheet stored and said (%s)" % toasts(pg)[-1:])
            ok(row1(pg) == "Test Person Five", "c5b. the row typed during the write is still in the table (%r)" % row1(pg))
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU) and not any("you typed" in t for t in toasts(pg)), "c5b. still held, the browser asks, nothing said replaced (%s)" % pg.evaluate(HELD))
            ctx.close()
        if want("c5c"):
            print("== c5c. (check 5 #3) the same, typed on the Payroll page opened again during the write")
            ctx, pg = page(br); upload(pg); pg.evaluate(SLOW_WRITE_MS, 4500); pg.click("[data-keep]"); pg.wait_for_timeout(300)
            pg.evaluate("() => goClient('bank')"); settle(pg, 400); press(pg, "drop")
            route(pg, "#/c/c1/books/payroll", 500)
            typein(pg)
            ok(row1(pg) == "Test Person Five", "c5c. typed on the page opened again, during the write")
            pg.wait_for_timeout(4600); settle(pg, 500)
            st = pg.evaluate(STORED, "c1")
            ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2, "c5c. Oct's sheet stored (%s)" % st["sal"])
            ok(row1(pg) == "Test Person Five" and "c1" in pg.evaluate(HELD), "c5c. the typed row is still in the table, held (%r, %s)" % (row1(pg), pg.evaluate(HELD)))
            ctx.close()
        if want("c5d"):
            print("== c5d. (check 5 #4) Oct being written; Nov's sheet read, the page left with 'Leave, keep for later': Nov still kept when Oct is stored")
            ctx, pg = page(br); upload(pg); pg.evaluate(SLOW_WRITE_MS, 3500); pg.click("[data-keep]"); pg.wait_for_timeout(300)
            up5(pg, SF2)
            route(pg, "#/c/c1/books/bank", 500)
            a = ask(pg)
            ok("Kept for Sample Traders Pvt Ltd, Nov 2026" in a, "c5d. the leave question says Nov is kept: " + a)
            press(pg, "drop")
            ok("c1" in pg.evaluate(HELD), "c5d. held right after leaving")
            pg.wait_for_timeout(3800); settle(pg, 400)
            st = pg.evaluate(STORED, "c1")
            ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and not any(x.startswith("202611/") for x in st["sal"]), "c5d. Oct stored, Nov not (%s)" % st["sal"])
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "c5d. Oct's write done: Nov's rows still held, the browser asks (%s)" % pg.evaluate(HELD))
            route(pg, "#/c/c1/books/payroll", 900)
            body = pg.inner_text("[data-payroll]")
            ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026 salaries" in body, "c5d. back on Payroll: Nov's rows there with Save: " + pg.inner_text("[data-pr-now]"))
            if pg.locator("[data-keep]").count(): pg.click("[data-keep]")
            pg.wait_for_timeout(3900); settle(pg, 400)
            st = pg.evaluate(STORED, "c1")
            ok(len(st["sal"]) == 4 and pg.evaluate(HELD) == [] and not pg.evaluate(BU), "c5d. Save: both months stored, nothing held (%s)" % st["sal"])
            ctx.close()
        if want("c5e"):
            print("== c5e. (check 5 #5) Oct's sheet being written; a corrected Oct sheet read and set aside (Leave without saving): still kept when the first is stored")
            octb = os.path.join(tmp, "salary-oct-b.csv"); open(octb, "w").write(SHEET.replace("T02,Test Person Two,31,15000,6000,21000,1800,200,0,19000", "T02,Test Person Two,31,16000,6000,22000,1800,200,0,20000"))
            ctx, pg = page(br); upload(pg); pg.evaluate(SLOW_WRITE_MS, 3500); pg.click("[data-keep]"); pg.wait_for_timeout(300)
            pg.set_input_files("[data-sheet-in]", octb); settle(pg, 500)
            ok("50,000" in pg.inner_text("[data-payroll]"), "c5e. the corrected sheet on the page during the write")
            pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
            ok(pg.locator("[data-leave-go]").count() == 1, "c5e. Nov picked: the page asks")
            if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 400)
            ok("c1" in pg.evaluate(HELD) and "Oct 2026" in pg.inner_text("[data-pr-now]"), "c5e. set aside, said: " + pg.inner_text("[data-pr-now]").replace("\n", " | "))
            pg.wait_for_timeout(3800); settle(pg, 400)
            st = pg.evaluate(STORED, "c1"); n = pg.inner_text("[data-pr-now]").replace("\n", " | ")
            ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and any("2 employees saved for Oct 2026." in t for t in toasts(pg)), "c5e. the first sheet stored and said (%s)" % st["sal"])
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "c5e. the corrected sheet set aside is still held (%s)" % pg.evaluate(HELD))
            ok("Oct 2026" in n and ("did not save" in n or "not saved yet" in n), "c5e. the page still says Oct's salaries are not saved: " + n)
            w = "[data-pr-continue]" if pg.locator("[data-pr-continue]").count() else "[data-pr-aside='202610']"
            if pg.locator(w).count(): pg.click(w); settle(pg, 500)
            body = pg.inner_text("[data-payroll]")
            ok("50,000" in body and pg.locator("[data-keep]").count() == 1, "c5e. the corrected figures opened again, with Save: " + pg.inner_text("[data-pr-now]").replace("\n", " | "))
            ctx.close()
        if want("c5f"):
            print("== c5f. (check 5 low) a refused Save while another sheet's columns are being checked: that sheet stays, the rows kept for their month and said")
            other = os.path.join(tmp, "salary-other-layout.csv"); open(other, "w").write("\n".join(["Staff No,Staff Member,Paid Days,Basic Pay,Total Earnings,Take Home,Pay Month", "T09,Test Person Nine,30,9000,9000,9000,Nov-2026"]))
            ctx, pg = page(br); upload(pg); pg.evaluate(SLOWFAIL, 3000); pg.click("[data-keep]"); pg.wait_for_timeout(300)
            pg.set_input_files("[data-sheet-in]", other); settle(pg, 700)
            ok(pg.locator("[data-step=map]").count() == 1, "c5f. the other sheet's columns are being checked")
            pg.wait_for_timeout(3200); settle(pg, 400)
            ok(pg.locator("[data-step=map]").count() == 1 and "Staff Member" in pg.inner_text("[data-payroll]"), "c5f. refused: the sheet being checked is still on the page")
            ok(any("Kept for Sample Traders Pvt Ltd, Oct 2026" in t for t in toasts(pg)) and not saidSaved(toasts(pg)) and "c1" in pg.evaluate(HELD), "c5f. Oct's rows kept and said, never 'saved' (%s)" % toasts(pg)[-1:])
            ctx.close()
        if want("c5g"):
            print("== c5g. (check 5) a sheet set aside for Oct BEFORE another Oct sheet is saved goes with that save (as before): nothing said not saved after it")
            octb = os.path.join(tmp, "salary-oct-b.csv"); open(octb, "w").write(SHEET.replace("T02,Test Person Two,31,15000,6000,21000,1800,200,0,19000", "T02,Test Person Two,31,16000,6000,22000,1800,200,0,20000"))
            ctx, pg = page(br); upload(pg)
            pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
            if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 400)
            ok("c1" in pg.evaluate(HELD) and "Oct 2026’s salaries are not saved yet" in pg.inner_text("[data-pr-now]"), "c5g. Oct's first sheet set aside, said")
            pg.set_input_files("[data-sheet-in]", octb); settle(pg, 500)
            if pg.locator("[data-keep]").count(): pg.click("[data-keep]")
            settle(pg, 900)
            m = pg.evaluate("async () => { const d = await Books.read('c1', 0); return (d.salary || []).map((r) => r.gross); }")
            n = pg.inner_text("[data-pr-now]").replace("\n", " | ")
            ok(sorted(m) == [22000, 28000] and pg.evaluate(HELD) == [] and not pg.evaluate(BU) and "not saved yet" not in n and "did not save" not in n, "c5g. the corrected sheet saved: stored, nothing held, nothing said not saved (%s): %s" % (m, n))
            ctx.close()
        if want("c5h"):
            print("== c5h. (check 5) the leave card's 'Save them' still being written; another sheet read meanwhile: not thrown away when the save ends (the month picked is not opened over it)")
            ctx, pg = page(br); upload(pg)
            pg.fill("[data-sheet-month] input", "2026-12"); settle(pg, 400)
            pg.evaluate(SLOW_WRITE_MS, 3500)
            ok(pg.locator("[data-leave-save]").count() == 1, "c5h. Dec picked over Oct's rows: the page asks")
            if pg.locator("[data-leave-save]").count(): pg.click("[data-leave-save]")
            pg.wait_for_timeout(300)
            up5(pg, SF2)
            ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026 salaries" in pg.inner_text("[data-payroll]"), "c5h. Nov's sheet read during Oct's write")
            pg.wait_for_timeout(3800); settle(pg, 500)
            st = pg.evaluate(STORED, "c1")
            ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and any("2 employees saved for Oct 2026." in t for t in toasts(pg)), "c5h. Oct stored and said (%s)" % st["sal"])
            ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026 salaries" in pg.inner_text("[data-payroll]") and "c1" in pg.evaluate(HELD), "c5h. Nov's rows still on the page with Save, held: " + pg.inner_text("[data-pr-now]").replace("\n", " | "))
            ctx.close()
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error (%s)" % errors[:3])
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails)))
sys.exit(1 if fails else 0)
