"""python3 tests/run_payroll_leave.py - Payroll's salaries not saved, and the app's own leave question (next-fix-payroll-clear,
review 6 #1/#2). The real books store, the real openBooks and saveBooks; made-up clients and employees only.
The rule: the leave question's Save is offered, and saves, only into the open, fully opened books of the client the rows
belong to; "saved" is said only once saveBooks has done it. In every other case (the books still opening, another client
open) nothing is written anywhere: the rows stay kept for that client and month, and the question says so.
  A. (#1) c1's store read slow (its books still opening), then left for c2: no Save offered, "Kept for <client>, <month>.
     Open Payroll for <client> to save them.", "Leave, keep for later"; nothing written; c1 again: the rows there, Save
     saves them, and a later save of c1 keeps them
  B. (#2) a save of c1 still being written (slow write), then left for c2: no write over it (the newer change kept)
  C. the same client, its books fully open (to another page of it): Save offered and saves, said after the save; this
     client's books open from this browser's copy but still loading: nothing written, kept, said
  D. a save that fails: kept for its client and month, never "saved"
  E. (review 7 #1) left with "Leave, keep for later": the rows kept in memory only, so the browser asks before a reload or
     close (beforeunload prevented); signed out: nothing kept, nothing asked
  F. (review 7 #1) another month picked and "Leave without saving" (set aside for their month): the browser asks too
  G. (review 7 #2) the page's own Save, and the leave card's "Save them", when the store refuses the write: never "saved",
     the rows still on the page and kept, the reason said, the page not left
  H. (review 7 low 3) the leave question's Save, its write still going on: not stamped "saved" yet and the browser still asks;
     stamped once stored; a save whose write fails keeps the rows and the browser asks
  I. (review 8 #1) a leave-question save that fails takes back only its own rows: a later save of the client said saved stays
  J. (review 8 #2) that failure while the client's Payroll is open: the rows set aside there, kept and shown
  K. (review 8 #3/#7) salaries typed and not saved: the browser asks; the owner's "Remove these salaries" drops kept rows
  L. (review 8 #11) a refused Save, another client, back: never shown as saved (Books.mem), the browser asks
  M. (review 8 #7) a viewer's rows are shown only: never kept, nothing asked
  N. (check 1 #1/#6, U1/T1) salaries typed in, Use these salaries, saved by the leave question: nothing held, the browser
     does not ask, the page never says them typed or not saved
  O. (check 1 #6, U2) typing started and cancelled, the month's sheet saved on the page: the typed draft dropped too
  P. (check 1 #2, T3) a failed leave-question save handed to the open page never replaces newer rows set aside there
  Q. (check 1 #3) a saved month opened with Edit and closed with Cancel: nothing said typed; the page and the browser agree
  R. (check 1 #4) the books could not be opened, another month set aside: one primary (Try again)
  S. (check 1 lows 1/4) a month still being written by the leave question is not listed as saved; Remove says what it did;
     a month set aside said on a saved month too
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
tmp = tempfile.mkdtemp(prefix="payroll-leave-"); SF = os.path.join(tmp, "salary-oct.csv"); open(SF, "w").write(SHEET)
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
        ok((n == 2 and not held and any("2 employees saved: Oct 2026 salaries for Sample Traders Pvt Ltd" in t for t in ts)) or (n == 0 and held and not saidSaved(ts) and (KEPT in q or any(KEPT in t for t in ts))), "B. leaving: the rows either saved into c1 (and said) or kept for c1 and said so (never silent, never said saved): store %s, kept %s, toasts %s" % (st["sal"], held, ts[-2:]))
        ctx.close()
        print("== C. the same client, its books fully open: Save saves, said after; still loading: kept")
        ctx, pg = page(br); upload(pg)
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        q = ask(pg)
        ok(pg.locator("[data-leave-ask] [data-leave=save]").count() == 1 and "Oct 2026 salaries for Sample Traders Pvt Ltd" in q, "C. another page of the same client, books open: Save offered: " + q)
        press(pg, "save"); settle(pg, 900)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and st["n"] >= 4 and any("2 employees saved: Oct 2026 salaries for Sample Traders Pvt Ltd" in t for t in toasts(pg)), "C. saved into c1's books, and said (%s, %s)" % (st["sal"], toasts(pg)[-1:]))
        ok("c1" not in pg.evaluate("() => window.FinComPayrollHeld()"), "C. nothing held any more")
        ctx.close()
        ctx, pg = page(br); upload(pg)
        st0 = pg.evaluate(STORED, "c1")
        pg.evaluate("async () => { Books.mem.delete('c1'); const m = await Books.load('c1'); window.__full = S.books; S.books = Object.assign({loading: true, cached: true}, m); }")
        r = pg.evaluate("() => Drafts.save('payroll:c1')"); settle(pg, 700)
        ok(r is False and pg.evaluate(STORED, "c1") == st0 and any(KEPT in t for t in toasts(pg)) and not saidSaved(toasts(pg)), "C. c1's books still loading from this browser's copy: nothing written, kept and said (%s, %s)" % (r, toasts(pg)[-1:]))
        ok("c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "C. still loading: the rows kept for c1")
        ctx.close()
        print("== D. a save that fails: kept, never 'saved'")
        ctx, pg = page(br); upload(pg)
        pg.evaluate("() => { window.saveBooks = async () => ({ok: false, why: 'Made-up failure.'}); }")
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        press(pg, "save"); settle(pg, 700)
        ts = toasts(pg)
        ok(not saidSaved(ts) and any(KEPT in t for t in ts) and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "D. failed: kept for its client and month, said (%s)" % ts[-2:])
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
        press(pg, "save"); settle(pg, 700)
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "E. the leave question's Save failed: kept for c1 (%s), the browser asks (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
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
        print("== H. (review 7 low 3) the leave question's Save while its write goes on")
        ctx, pg = page(br); upload(pg)
        pg.evaluate(SLOW_WRITE)
        pg.evaluate("() => goClient('bank')"); settle(pg, 300)
        press(pg, "save"); pg.wait_for_timeout(300)
        st0 = pg.evaluate("() => !!((S.companies.c1.saved || {})['payroll:c1'])")
        ok(not st0 and pg.evaluate(BU), "H. still being written: not stamped saved (%s), the browser asks (%s)" % (st0, pg.evaluate(BU)))
        pg.wait_for_timeout(3500)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and pg.evaluate("() => !!((S.companies.c1.saved || {})['payroll:c1'])") and not pg.evaluate(BU) and not pg.evaluate(HELD), "H. once stored: stamped, nothing kept, nothing asked (%s)" % st["sal"])
        ctx.close()
        print("== I. (review 8 #1) a leave-question save that fails takes back only its own rows: a later save of the client stays")
        SLOWFAIL = """(ms) => { const r = Books.saveNow; window.__sf = 1; Books.saveNow = function() { const self = this, a = arguments;
          if (window.__sf) { window.__sf = 0; return new Promise((ok, no) => setTimeout(() => no(new Error('Made-up write failure')), ms)); }
          return r.apply(self, a); }; if (typeof Engine === 'object') Engine.canStore = () => false; }"""
        SFN = os.path.join(tmp, "salary-nov.csv"); open(SFN, "w").write(SHEET.replace("Oct-2026", "Nov-2026").replace("T01,Test Person One", "N01,Test Person Three").replace("T02,Test Person Two", "N02,Test Person Four"))
        ctx, pg = page(br)
        pg.set_input_files("[data-sheet-in]", SFN); settle(pg, 600)
        if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 600)
        if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 600)
        upload(pg)
        pg.evaluate(SLOWFAIL, 5000)
        pg.evaluate("() => goClient('bank')"); pg.wait_for_timeout(500)
        press(pg, "save"); pg.wait_for_timeout(300)
        route(pg, "#/c/c1/books/payroll", 600)
        if pg.locator("[data-pr-continue]").count(): pg.click("[data-pr-continue]"); settle(pg, 500)
        ok(pg.locator("[data-keep]").count() == 1 and "Nov 2026" in pg.inner_text("[data-step=read]"), "I. Nov (set aside) open again, to save")
        pg.click("[data-keep]"); pg.wait_for_timeout(7500)
        ts = toasts(pg)
        ok(any("2 employees saved for Nov 2026" in t for t in ts) and any("Made-up write failure" in t and "Kept for" in t for t in ts), "I. Nov said saved, Oct's failed save said kept (%s)" % ts[-3:])
        mem = pg.evaluate("() => (S.books.salary || []).map((r) => r.month + '/' + r.name)")
        ok(sum(1 for x in mem if x.startswith("202611/")) == 2 and not any(x.startswith("202610/") for x in mem), "I. memory: Nov still there, only Oct's rows taken out (%s)" % mem)
        ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "I. Oct still kept for c1 (%s), the browser asks (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
        pg.evaluate("async () => { S.books.meta = Object.assign({}, S.books.meta, {note: 'LATER-EDIT'}); await saveBooks(); }"); settle(pg, 800)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202611/")) == 2 and st["note"] == "LATER-EDIT", "I. a later save of c1: Nov, said saved, still in the store (%s)" % st)
        ctx.close()
        print("== J. (review 8 #2) the leave question's save fails while that client's Payroll is open: the rows kept, shown there")
        ctx, pg = page(br); upload(pg)
        pg.evaluate(SLOWFAIL, 2500)
        pg.evaluate("() => goClient('bank')"); pg.wait_for_timeout(500)
        press(pg, "save"); pg.wait_for_timeout(200)
        route(pg, "#/c/c1/books/payroll", 300)
        pg.wait_for_timeout(3200)
        ts = toasts(pg)
        ok(any(KEPT in t for t in ts) and not saidSaved(ts), "J. the failure said: kept (%s)" % ts[-1:])
        pg.evaluate("() => render()"); settle(pg, 500)
        held = pg.evaluate(HELD)
        body = pg.inner_text("[data-payroll]")
        ok("c1" in held and pg.evaluate(BU), "J. after a redraw: still kept for c1 (%s), the browser asks" % held)
        ok(("You uploaded salaries for Oct 2026 and did not save them." in body and pg.locator("[data-pr-continue]").count() == 1) or ("Oct 2026’s salaries are not saved yet." in body and pg.locator("[data-pr-aside='202610']").count() == 1), "J. the page says so, with the way to them: " + body[:200].replace("\n", " | "))
        for sel in ("[data-pr-continue]", "[data-pr-aside]"):
            if pg.locator(sel).count(): pg.click(sel); settle(pg, 500); break
        if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 900)
        st = pg.evaluate(STORED, "c1")
        ok(sum(1 for x in st["sal"] if x.startswith("202610/")) == 2 and not pg.evaluate(HELD), "J. Continue, Save: stored, nothing kept any more (%s)" % st["sal"])
        ctx.close()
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
            print("== N. (check 1 #1/#6) typed in, Use these salaries, saved by the leave question: nothing held, nothing asked")
            ctx, pg = page(br); typein(pg)
            pg.click("[data-manual-done]"); settle(pg, 500)
            pg.evaluate("() => goClient('bank')"); settle(pg, 900)
            press(pg, "save"); settle(pg, 900)
            st, ts = pg.evaluate(STORED, "c1"), toasts(pg)
            ok(any(x.endswith("/Test Person Five") for x in st["sal"]) and any("1 employee saved: " in t for t in ts), "N. saved by the leave question, and said (%s, %s)" % (st["sal"], ts[-1:]))
            ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "N. nothing held (%s), the browser does not ask (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
            route(pg, "#/c/c1/books/payroll", 900)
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
            upload(pg)
            pg.click("[data-keep]"); settle(pg, 900)
            ok(sum(1 for x in pg.evaluate(STORED, "c1")["sal"] if x.startswith("202610/")) == 2, "O. Oct's sheet saved on the page")
            ok(not pg.evaluate(HELD) and not pg.evaluate(BU), "O. nothing held (%s), the browser does not ask (%s)" % (pg.evaluate(HELD), pg.evaluate(BU)))
            pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 600)
            n = pg.inner_text("[data-pr-now]")
            ok("not saved yet" not in n and "did not save them" not in n, "O. on Nov: Oct never said not saved: " + n.replace("\n", " | "))
            ctx.close()
        if want("P"):
            print("== P. (check 1 #2) a failed leave-question save never replaces newer rows set aside for the same month")
            SFB = os.path.join(tmp, "salary-oct-b.csv"); open(SFB, "w").write("\n".join(SHEET.split("\n")[:2]).replace("Test Person One", "Other Person Three"))
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOWFAIL, 6000)
            pg.evaluate("() => goClient('bank')"); settle(pg, 500)
            press(pg, "save"); pg.wait_for_timeout(200)
            route(pg, "#/c/c1/books/payroll", 600)
            pg.set_input_files("[data-sheet-in]", SFB); settle(pg, 600)
            if pg.locator("[data-step=map] [data-save-rule]").count(): pg.click("[data-save-rule]"); settle(pg, 500)
            pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 500)
            if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 500)
            pg.wait_for_timeout(6500); settle(pg, 400)
            ts = toasts(pg)
            ok(any("Made-up write failure" in t for t in ts) and not saidSaved(ts), "P. the failure said, never 'saved' (%s)" % ts[-1:])
            ok(any("not kept" in t for t in ts), "P. said that the failed save's salaries were not kept, the newer ones are (%s)" % ts[-1:])
            if pg.locator("[data-pr-aside]").count(): pg.click("[data-pr-aside]"); settle(pg, 600)
            body = pg.inner_text("[data-payroll]")
            ok("1 employee · gross ₹28,000" in body and "49,000" not in body, "P. Oct's set-aside rows are still the newer sheet B (1 employee, gross 28,000; sheet A had 2, gross 49,000): " + body[:400].replace("\n", " | "))
            ok("c1" in pg.evaluate(HELD) and pg.evaluate(BU), "P. B still kept for c1, the browser asks")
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
            print("== S. (check 1 lows 1/4) still being written: not listed as saved; Remove says what it did; aside said on a saved month")
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOWFAIL, 3000)
            pg.evaluate("() => goClient('bank')"); settle(pg, 500)
            press(pg, "save"); pg.wait_for_timeout(200)
            route(pg, "#/c/c1/books/payroll", 500)
            ok(pg.locator("[data-kept-open='202610']").count() == 0 and pg.locator("[data-kept-saving='202610']").count() == 1, "S. still being written: Oct not listed as saved, said as saving (%s)" % pg.evaluate("() => [...document.querySelectorAll('[data-kept]')].map((e) => e.innerText)"))
            pg.wait_for_timeout(3500); settle(pg, 400)
            ok(pg.locator("[data-kept='202610']").count() == 0, "S. the write failed: Oct not listed as saved")
            ctx.close()
            ctx, pg = page(br); upload(pg)
            pg.evaluate(SLOW_WRITE)
            pg.evaluate("() => goClient('bank')"); settle(pg, 300)
            press(pg, "save"); pg.wait_for_timeout(200)
            route(pg, "#/c/c1/books/payroll", 300)
            pg.wait_for_timeout(3500); settle(pg, 400)
            ok(pg.locator("[data-kept-open='202610']").count() == 1 and pg.locator("[data-kept-saving]").count() == 0, "S. once written: Oct listed as saved, with Open")
            ctx.close()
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
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error (%s)" % errors[:3])
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails)))
sys.exit(1 if fails else 0)
