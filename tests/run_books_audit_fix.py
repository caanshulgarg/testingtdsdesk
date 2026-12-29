"""python3 run_books_audit_fix.py - the Books audit's fixes (next-fix-books-audit), on made-up books of a large client's size
(tests/mis_big_books.py: about 4,190 ledgers, 3,700 vouchers, FY 2025-26; today in the browser is in FY 2026-27):
  BOOKS-01 Trial balance & mapping: about 300 rows drawn, more on scroll; the search waits for typing to pause; opening and
           each key under TB_MAX ms (200); the totals and the count over every row, not the drawn ones
  BOOKS-02 a sales register with many parties not in Tally: "Create all N new parties" (with a confirm) and "Map all to one
           ledger…"; nothing added or sent until Add
  BOOKS-03 "Current year not yet read from Tally" only when the year viewed reaches the current year
  BOOKS-05 a broken PDF on Sales: Purchase's plain words
  BOOKS-06 Vendor ledger reconciliation with no Bridge: from FinCom's copy, saying when it was read
  BOOKS-07 Letters: drawn in parts, grown on scroll, no Show all; the Excel has every row; 40 px buttons on a phone; the
           header cells on one line
  BOOKS-09..15 the wording: 1 bill / bills, the opening's source, This quarter the same in Look up and MIS, an empty sheet,
           no Add 0, Clear filters only when filtered, the Reports search placeholder whole, phone titles whole, no "No bills
           to review" under bills not read
  and the statements' totals (profit before tax, balance sheet) as before.
Under the lock: flock /tmp/fincom-app.lock python3 tests/run_books_audit_fix.py (TDSDESK_SITE for another build)"""
import os, sys, csv, json, subprocess, tempfile, threading, functools, http.server
import openpyxl
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
DATA = os.path.join(HERE, "out", "mis-big")
TB_MAX = int(os.environ.get("TB_MAX") or 200)
if not os.path.exists(os.path.join(DATA, "Master.xml")): subprocess.run([sys.executable, os.path.join(HERE, "mis_big_books.py"), DATA], check=True)
FILES = tempfile.mkdtemp(prefix="books-audit-")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 8479), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
NOTE = "Current year not yet read from Tally; figures incomplete."
# the statements' totals on these books, as the audit found them (FINDINGS.md: PBT and the balance sheet total)
WANT_PBT, WANT_BS = 76728852, 208248038.71

# the upload files: a sales register with 40 invoices to 15 customers not in Tally, an empty sheet, a header only, broken PDFs
wb = openpyxl.Workbook(); ws = wb.active
ws.append(["Invoice No", "Invoice Date", "Customer Name", "Customer GSTIN", "Taxable Value", "IGST", "CGST", "SGST", "Invoice Value"])
def gstin(body):  # a made-up GSTIN with a right check digit
    C = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ"; t = 0
    for i, ch in enumerate(body): v = C.index(ch) * (2 if i % 2 else 1); t += v // 36 + v % 36
    return body + C[(36 - t % 36) % 36]
OWN = {13: gstin("07AAACB1234Q1Z"), 14: gstin("07AAACB5678R1Z")}
BAD = "07AAACB12Q"   # buyer 12: a malformed sheet GSTIN, refused by Map all the same as a blank one
for i in range(40):
    t = 1000 + i * 10; ws.append(["BA/%03d" % (i + 1), "15-%02d-2026" % (4 + i % 8), "Brand New Buyer %02d" % (i % 15), OWN.get(i % 15, BAD if i % 15 == 12 else None), t, 0, t * 0.09, t * 0.09, round(t * 1.18, 2)])
wb.save(os.path.join(FILES, "many_new.xlsx"))
wb = openpyxl.Workbook(); wb.save(os.path.join(FILES, "empty.xlsx"))
wb = openpyxl.Workbook(); wb.active.append(["Invoice No", "Invoice Date", "Customer Name", "Taxable Value", "Invoice Value"]); wb.save(os.path.join(FILES, "header_only.xlsx"))
open(os.path.join(FILES, "zero.pdf"), "wb").close(); open(os.path.join(FILES, "notpdf.pdf"), "w").write("this is not a PDF at all")

SETUP = """async () => {
  try { Live.stop(); } catch (e) {}
  const c = newCompany({name: "Larkspur Fixture Events Private Limited", gstin: "07AAGCL4827M1Z3"}); c.pan = "AAGCL4827M";
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c);
  const get = async u => new Blob([await (await fetch(u)).arrayBuffer()], {type: "text/xml"});
  const ms = await Books.importMasters(await get("/__big/Master.xml")), db = await Books.importDayBook(await get("/__big/DayBook.xml"));
  const b = Object.assign({loading: false, challans: [], alloc: {}}, {vouchers: db.vouchers, meta: db.meta}, {cid: c.id, misCfg: {freq: "off"}, auditCfg: {freq: "off"}, ledInfo: ms.info, under: ms.under, groups: ms.groups, groupInfo: ms.groupInfo, states: ms.states, gstins: ms.gstins, pans: ms.pans});
  b.map = Books.mapLedgers(b.vouchers, {}); S.books = b; LedMaster.refresh(b);
  S.coId = c.id; S.view = "company"; S.tab = "books"; S.booksTab = "import"; render();
  const from = "20250401", to = "20260331", mv = MIS.moves(from, to), names = Object.keys(ms.info).sort();
  TallyRead.balances(b, {ledgers: names.map((n) => { const op = ms.info[n].ob || 0;
    return {name: n, parent: ms.info[n].group, open: String(op), close: String(Math.round((op + ((mv[n] || {}).t || 0)) * 100) / 100)}; })}, from, to);
  try { saveBooks(); } catch (e) {}
  window.__toasts = []; const t0 = window.toast; window.toast = (m, o) => { window.__toasts.push(String(m)); return t0(m, o); };
  return {vouchers: b.vouchers.length, ledgers: names.length, cid: c.id};
}"""
MK = """async (names) => Promise.all(names.map(async n => { const bl = await (await fetch('/__f/' + n)).blob();
  return new File([bl], n, {type: n.endsWith('.pdf') ? 'application/pdf' : n.endsWith('.csv') ? 'text/csv' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}); }))"""

def boot(br, phone=False):
    ctx = br.new_context(viewport={"width": 390, "height": 844} if phone else {"width": 1440, "height": 900}, is_mobile=phone, has_touch=phone, accept_downloads=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script("window.__lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => window.__lt.push(Math.round(e.duration)))).observe({type: 'longtask', buffered: true}); } catch (e) {}")
    pg.route("**/__big/*", lambda route: route.fulfill(path=os.path.join(DATA, route.request.url.rsplit("/", 1)[1]), content_type="text/xml"))
    pg.route("**/__f/*", lambda route: route.fulfill(path=os.path.join(FILES, route.request.url.rsplit("/", 1)[1])))
    pg.goto("http://localhost:8479/"); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1000)
    info = pg.evaluate(SETUP); pg.wait_for_timeout(2500)
    return ctx, pg, info
def lt(pg):
    v = pg.evaluate("window.__lt.splice(0)"); return max(v) if v else 0
def money(t):  # a figure as the statements write it: 1,23,456.78, (1,234.00) for a minus, "-" for nil
    t = str(t).strip(); return 0.0 if t in ("", "-") else float(t.replace(",", "").replace("(", "-").replace(")", ""))

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx, pg, info = boot(br)
    E = lambda js, *a: pg.evaluate(js, *a)
    print("books: %d vouchers, %d ledgers" % (info["vouchers"], info["ledgers"]))

    print("\nBOOKS-03 and the statements' totals")
    E("goClient('books:fs')"); pg.wait_for_timeout(4000)
    ok(E("fsYearNow()") == "2025", "the statements open on 2025-26 (%s)" % E("fsYearNow()"))
    ok(pg.locator("#app [data-books-year-note]").count() == 0, "BOOKS-03: no 'figures incomplete' over the complete 2025-26 statements")
    ok(E("booksYearNote(S.coId, '20260331')") == "" and E("booksYearNote(S.coId, '20270331')") == NOTE and E("booksYearNote(S.coId)") == NOTE,
       "BOOKS-03: the note for a view reaching into 2026-27 (and with no year given), none for one ending 31-Mar-2026")
    ok(E("() => { const all = S.books.vouchers; S.books.vouchers = all.filter(v => v.date <= '20251231'); try { return booksYearNote(S.coId, '20260331'); } finally { S.books.vouchers = all; } }") == NOTE,
       "BOOKS-03: a past year the copy does not cover to its end (entries to 31-Dec-2025, year to 31-Mar-2026) keeps the note")
    tot = E("() => { const d = FinSt.build('2025', {unit: 1, dec: 2}); return {bs: d.bs.total.eqL.cy, assets: d.bs.total.assets.cy, pbt: d.pl.pbt.cy, tb: d.tb.rows.reduce((a, x) => a + x.final, 0)}; }")
    ok(abs(tot["bs"] - WANT_BS) < 0.01 and abs(tot["assets"] - WANT_BS) < 0.01, "the balance sheet total as before (%s: %s)" % (WANT_BS, tot))
    ok(abs(tot["pbt"] - WANT_PBT) < 0.01, "the profit before tax as before (%s)" % WANT_PBT)
    ok(abs(tot["tb"]) < 0.01, "the trial balance's final column totals 0")

    print("\nBOOKS-01 Trial balance & mapping")
    pg.evaluate("window.__lt=[]")
    E("() => { S.fin = Object.assign(S.fin || {}, {tab: 'tb', rep: '', q: ''}); render(); }"); pg.wait_for_timeout(3000)
    t_open = lt(pg)
    T = E("""() => { const rows = FinSt.build('2025', {unit: 1, dec: 2}).tb.rows, s = (k, l) => l.reduce((a, r) => a + (+r[k] || 0), 0);
      return {n: rows.length, py: s('py', rows), cy: s('cy', rows), fin: s('final', rows)}; }""")
    drawn = E("document.querySelectorAll('[data-fin-table=tb] tbody tr[data-key]').length")
    foot = E("[...document.querySelectorAll('[data-fin-table=tb] tfoot td')].map(t => t.innerText.trim())")
    count = E("(document.querySelector('.fin-tools .note:last-child') || {}).innerText")
    ok(t_open <= TB_MAX, "opening: longest task %d ms (≤ %d)" % (t_open, TB_MAX))
    ok(0 < drawn <= 300 and drawn < T["n"], "about 300 rows drawn, not all %d (%d)" % (T["n"], drawn))
    ok(count == "%d ledgers" % T["n"], "the count is over every ledger (%s)" % count)
    ok(len(foot) >= 7 and abs(money(foot[3]) - T["py"]) < 0.01 and abs(money(foot[4]) - T["cy"]) < 0.01 and abs(money(foot[6]) - T["fin"]) < 0.01, "the totals are over every row (%s)" % foot[3:7])
    pg.locator("#finq").click()
    keys = []
    for ch in "Traders 00":
        pg.evaluate("window.__lt=[]"); pg.keyboard.type(ch); pg.wait_for_timeout(120); keys.append(lt(pg))
    pg.wait_for_timeout(700); keys.append(lt(pg))
    ok(max(keys) <= TB_MAX, "typing 'Traders 00': each key's longest task ≤ %d ms (%s)" % (TB_MAX, keys))
    F = E("""() => { const q = 'traders 00', rows = FinSt.build('2025', {unit: 1, dec: 2}).tb.rows.filter(r => r.ledger.toLowerCase().includes(q) || String(r.group).toLowerCase().includes(q));
      return {n: rows.length, fin: rows.reduce((a, r) => a + (+r.final || 0), 0)}; }""")
    foot = E("[...document.querySelectorAll('[data-fin-table=tb] tfoot td')].map(t => t.innerText.trim())")
    count = E("[...document.querySelectorAll('.fin-tools .note')].map(e => e.innerText).pop()")
    ok(count == "%d of %d ledgers" % (F["n"], T["n"]) and abs(money(foot[6]) - F["fin"]) < 0.01, "the search: count and totals over every match (%s, %s)" % (count, foot[6] if len(foot) > 6 else "-"))
    pg.locator("#finq").fill(""); pg.wait_for_timeout(700)
    for i in range(10): pg.mouse.wheel(0, 15000); pg.wait_for_timeout(250)
    ok(E("document.querySelectorAll('[data-fin-table=tb] tbody tr[data-key]').length") > drawn, "scrolled down: more rows drawn")
    pg.evaluate("window.scrollTo(0, 0)"); pg.wait_for_timeout(300)
    E("() => { S.fin.q = 'zzzz'; render(); S.fin.q = ''; render(); }"); pg.wait_for_timeout(800)
    ok(E("document.querySelectorAll('[data-fin-table=tb] tbody tr[data-key]').length") < T["n"], "before Print: drawn in parts")
    E("() => { window.dispatchEvent(new Event('beforeprint')); }"); pg.wait_for_timeout(1500)
    ok(E("document.querySelectorAll('[data-fin-table=tb] tbody tr[data-key]').length") == T["n"], "Print: every row is drawn (%d of %d)" % (E("document.querySelectorAll('[data-fin-table=tb] tbody tr[data-key]').length"), T["n"]))
    E("() => { window.dispatchEvent(new Event('afterprint')); }"); pg.wait_for_timeout(1500)
    ok(E("document.querySelectorAll('[data-fin-table=tb] tbody tr[data-key]').length") < T["n"], "after Print: drawn in parts again")
    pg.locator("#finq").fill("Traders 00"); pg.locator("[data-fin-table=tb] thead input[type=checkbox]").check(); pg.wait_for_timeout(600)
    nt = E("Object.keys(S.fin.sel || {}).filter(k => S.fin.sel[k]).length")
    ok(nt == F["n"], "tick all straight after typing acts on what is typed: %d ticked (want %d)" % (nt, F["n"]))
    E("() => { S.fin.sel = {}; S.fin.q = ''; S.fin.tab = 'bs'; render(); }")

    print("\nBOOKS-09, 10, 11: the words")
    E("goClient('books:lookup')"); pg.wait_for_timeout(2000)
    led = E("() => { const v = S.books.vouchers.find(v => (v.ent || []).some(e => /Traders/.test(e.l))); return v.ent.find(e => /Traders/.test(e.l)).l; }")
    note = E("(l) => LK.ledgerBooks(l, '20260401', '20270331').note", led)
    ok("worked out from FinCom" in note and "Opening from opening balances in the masters" not in note, "BOOKS-10: the opening's words say it is worked out from FinCom’s copy (%s)" % note[:120])
    q = E("() => ({lk: FC.period('quarter'), mis: misRangeQuick('quarter', S.books), lkm: FC.period('month'), mism: misRangeQuick('month', S.books), today: istToday()})")
    ok(q["lk"] == q["mis"] and q["lkm"] == q["mism"] and q["lk"]["to"] <= q["today"].replace("-", "").replace("-", ""), "BOOKS-11: This quarter and This month the same in Look up and MIS, never past today (%s)" % q)
    ok(E("() => { const x = FC.period('quarter', '20260215'); return x.from === '20260101' && x.to === '20260215'; }") and E("() => { const x = FC.period('lastquarter', '20260215'); return x.from === '20251001' && x.to === '20251231'; }"),
       "BOOKS-11: quarters are the financial year's (Jan-Mar is Q4), last quarter whole")
    E("goClient('books:audit')"); pg.wait_for_timeout(1500)
    E("() => { S.auditRange = {from: '2025-04-01', to: '2026-03-31'}; doAct('auditRun'); }"); pg.wait_for_timeout(15000)
    t = pg.inner_text("#app")
    ok("1 bills" not in t and "1 bill is in the books more than once" in t, "BOOKS-09: '1 bill is in the books more than once'")

    print("\nBOOKS-13: Reports' filter bar")
    E("goClient('books:reports')"); pg.wait_for_timeout(3000)
    ok(E("() => { const b = document.querySelector('#app .rpt-find [data-fb-clear]'); return !b || getComputedStyle(b).display === 'none'; }"), "no Clear filters with nothing filtered")
    fit = E("""() => { const i = document.querySelector('#rptQ'), cs = getComputedStyle(i), c = document.createElement('canvas').getContext('2d'); c.font = cs.font;
      return {w: c.measureText(i.placeholder).width, room: i.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight)}; }""")
    ok(fit["w"] <= fit["room"], "the search's placeholder is whole (%s)" % fit)
    E("() => setAndShow('rptQ', 'ageing')"); pg.wait_for_timeout(600)
    ok(E("() => { const b = document.querySelector('#app .rpt-find [data-fb-clear]'); return !!b && getComputedStyle(b).display !== 'none'; }"), "Clear filters once something is typed")
    E("() => setAndShow('rptQ', '')")

    print("\nBOOKS-07: Letters")
    E("goClient('books:letters')"); pg.wait_for_timeout(3500)
    nrows = E("LTR.confirmRows().rows.length")
    d0 = E("document.querySelectorAll('.ltr-t tbody tr[data-key]').length")
    ok(nrows > 1000 and 0 < d0 < nrows and pg.locator("#app [data-ltr-more]").count() == 0, "drawn in parts with no Show all (%d of %d)" % (d0, nrows))
    for i in range(8): pg.mouse.wheel(0, 15000); pg.wait_for_timeout(300)
    ok(E("document.querySelectorAll('.ltr-t tbody tr[data-key]').length") > d0, "scrolled down: more parties drawn")
    tops = E("() => [...document.querySelectorAll('.ltr-t thead th')].filter(th => th.innerText.trim()).map(th => { const r = document.createRange(); r.selectNodeContents(th); const t = [...r.getClientRects()].filter(x => x.height > 4); return [th.innerText.trim(), Math.round(t.length ? t[0].top : 0)]; })")
    ys = [y for _, y in tops]
    ok(ys and max(ys) - min(ys) <= 2, "the header cells' words on one line (%s)" % tops)
    with pg.expect_download() as dl: E("ltrAct('excel')")
    path = os.path.join(FILES, "letters.xlsx"); dl.value.save_as(path); xr = sum(1 for r in openpyxl.load_workbook(path).active.iter_rows(values_only=True) if any(c not in (None, "") for c in r))
    ok(xr >= nrows + 1, "the Excel has every party (%d rows for %d)" % (xr, nrows))

    print("\nBOOKS-06: Vendor ledger reconciliation with no Bridge")
    E("goClient('books:recon')"); pg.wait_for_timeout(1500)
    E("() => { reconGo && reconGo('vendor'); vrOpenLive(); }"); pg.wait_for_timeout(1200)
    sup = E("""() => { const cnt = {}; S.books.vouchers.forEach(v => v.ent.forEach(e => { if (/Supplies/.test(e.l)) cnt[e.l] = (cnt[e.l] || 0) + 1; })); return Object.entries(cnt).sort((a, b) => b[1] - a[1])[0][0]; }""")
    lines = E("""(l) => S.books.vouchers.filter(v => v.date >= '20250401' && v.date <= '20260331' && !v.cancel && !v.opt && v.ent.some(e => e.l === l)).sort((a, b) => a.date.localeCompare(b.date))
      .map(v => { const a = v.ent.filter(e => e.l === l).reduce((s, e) => s + e.a, 0); return [Audit.iso(v.date), (v.type || '') + ' ' + (v.no || '') + ' ' + (v.ref || ''), a > 0 ? Math.round(a * 100) / 100 : 0, a < 0 ? Math.round(-a * 100) / 100 : 0]; })""", sup)
    with open(os.path.join(FILES, "vendor.csv"), "w", newline="") as fh:
        w = csv.writer(fh); w.writerow(["Date", "Particulars", "Debit", "Credit"])
        for d, n, dr, cr in lines: w.writerow([d, n, dr or "", cr or ""])
        w.writerow(["2025-06-15", "Bill XTRA-999 vendor only", 4321, ""])
    ok(not E("Bridge.on() && Bridge.up()"), "the Bridge is not live here")
    rb = pg.locator('#app .vrec button:text-is("Reconcile")')
    ok(rb.count() == 1 and rb.is_enabled(), "Reconcile can be pressed with no Bridge")
    ok("FinCom’s copy" in pg.inner_text("#app .vrec") and "read" in pg.inner_text("#app .vrec"), "it says the reconciliation is from FinCom’s copy and when that was read (%s)" % pg.inner_text("#app .vrec")[:300].replace("\n", " | "))
    E("(l) => { vrSet('ledger', l); vrSet('from', '2025-04-01'); vrSet('to', '2026-03-31'); }", sup)
    E("async () => { const [f] = await (" + MK + ")(['vendor.csv']); vrFile(f); await runVendorRecon(); }"); pg.wait_for_timeout(1500)
    R = E("() => { const R = (VR.st() || {}).res; return R ? {T: R.T.length, pairs: R.pairs.length, src: R.src, tClose: R.tClose, company: R.company} : null; }")
    want_close = E("(l) => Math.round((Audit.balances('20250401', '20260331').at('20260331')[l] || 0) * 100) / 100", sup)
    ok(R and R["T"] == len(lines) and R["pairs"] >= len(lines) - 2 and R["src"] == "copy" and abs(R["tClose"] - want_close) < 0.01,
       "reconciled from FinCom’s copy: every entry of %s, the balance on 31-Mar-2026 (%s; want %d entries, %s)" % (sup, R, len(lines), want_close))
    vt = pg.inner_text("#app .vrec")
    ok("not in FinCom’s copy of Tally" in vt and "not in Tally" not in vt, "from the copy, the section says 'not in FinCom’s copy of Tally', never 'not in Tally'")
    # A: up to a day past the copy's last day: cut at 31-Mar-2026 and said
    E("() => vrSet('to', '2026-09-30')"); E("async () => { await runVendorRecon(); }"); pg.wait_for_timeout(1200)
    R = E("() => { const R = (VR.st() || {}).res; return R ? {to: R.to, T: R.T.length, cut: R.cut || ''} : null; }"); vt = pg.inner_text("#app .vrec")
    ok(R and R["to"] == "2026-03-31" and R["T"] == len(lines) and "goes up to 31-Mar-2026" in R["cut"] and "reconciled up to 31-Mar-2026 only" in vt,
       "A: a period past the copy's last day is cut there and said (%s)" % R)
    # B: a day the copy has not read inside the period: cut the day before it
    E("() => { window.__tb = TCloud.book; TCloud.book = (cid) => ({to: '2026-03-31', state: {doneTo: '20260331', skipped: ['20251015']}}); vrSet('to', '2026-03-31'); }")
    E("async () => { await runVendorRecon(); }"); pg.wait_for_timeout(1200)
    want_b = len([l for l in lines if l[0] <= "2025-10-14"])
    R = E("() => { const R = (VR.st() || {}).res; return R ? {to: R.to, T: R.T.length, cut: R.cut || ''} : null; }"); vt = pg.inner_text("#app .vrec")
    ok(R and R["to"] == "2025-10-14" and R["T"] == want_b and "15-Oct-2025" in R["cut"] and "reconciled up to 14-Oct-2025 only" in vt and "The ledgers agree." not in vt,
       "B: a day not read (15-Oct-2025) cuts the period the day before and says so (%s, want %d entries)" % (R, want_b))
    # C: a copy read on 30-Sep-2026 holding a post-dated cheque dated 31-Dec-2026 is still cut at 30-Sep
    E("() => { TCloud.book = (cid) => ({state: {}}); const m = S.books.meta; window.__m = {at: m.at, to: m.to}; m.at = '2026-09-30T10:00:00'; m.to = ''; S.books.vouchers.push({date: '20261231', type: 'Payment', no: 'PDC-1', ent: [], __pdc: 1}); }")
    R = E("() => VR.cover('2026-04-01', '2026-12-31')")
    ok(R["to"] == "2026-09-30" and "goes up to 30-Sep-2026" in R["say"], "C: a post-dated cheque (31-Dec-2026) in a copy read on 30-Sep-2026 does not extend the period: cut at 30-Sep (%s)" % R)
    E("() => { S.books.vouchers = S.books.vouchers.filter(v => !v.__pdc); Object.assign(S.books.meta, window.__m); }")
    E("() => { TCloud.book = window.__tb; vrClose(); }")

    print("\nBOOKS-02, 05, 12: Sales uploads")
    E("goClient('sales')"); pg.wait_for_timeout(3000)
    n0 = E("(S.sales.list || []).length")
    E("async () => { const fs = await (" + MK + ")(['many_new.xlsx']); uploadSales(fs); }"); pg.wait_for_timeout(4000)
    sv = pg.locator('button:text-is("Save for this client only")')
    if sv.count(): sv.first.click(); pg.wait_for_timeout(4000)
    nq = E("SheetImport.open().filter(q => q.kind === 'party').length")
    bulk = pg.locator("#app [data-sheet-bulk-create]")
    ok(nq == 15 and bulk.count() == 1 and bulk.inner_text().strip() == "Create all 15 new parties", "BOOKS-02: one button, 'Create all 15 new parties' (%d open, %s)" % (nq, bulk.inner_text() if bulk.count() else "none"))
    if bulk.count():
        bulk.click(); pg.wait_for_timeout(400)
        box = pg.locator("#confirmBox .cbx")
        bt = box.inner_text() if box.count() else ""
        ok("Sundry Debtors" in bt and "posted" in bt and "15" in bt, "a confirm says what happens: Sundry Debtors, when the entries are posted (%s)" % bt[:300].replace("\n", " | "))
        pg.locator('#confirmBox [data-cbx="yes"]').click(); pg.wait_for_timeout(600)
    ok(E("SheetImport.open().length") == 0 and E("SheetImport.docsToAdd().filter(d => d.newLedger).length") == 40, "every party answered Create it; the 40 invoices carry the new party")
    add = pg.locator("#app [data-sheet-add]")
    ok(add.count() == 1 and add.is_enabled() and add.inner_text().strip() == "Add 40 to To review" and E("(S.sales.list || []).length") == n0, "Add is ready; nothing added before it is pressed")
    E("() => SheetImport.close()"); pg.wait_for_timeout(500)
    E("async () => { const fs = await (" + MK + ")(['many_new.xlsx']); uploadSales(fs); }"); pg.wait_for_timeout(4000)
    sv = pg.locator('button:text-is("Save for this client only")')
    if sv.count(): sv.first.click(); pg.wait_for_timeout(4000)
    withg = E("() => Object.keys(S.books.ledInfo).find(n => /Debtors/.test(S.books.ledInfo[n].group || '') && exactLedger(n) && partyMaster(n) && partyMaster(n).gstin)")
    target = E("() => Object.keys(S.books.ledInfo).find(n => /Debtors/.test(S.books.ledInfo[n].group || '') && exactLedger(n) && !(partyMaster(n) || {}).gstin)")
    mb = pg.locator("#app [data-sheet-bulk-map]")
    ok(mb.count() == 1 and withg and target, "BOOKS-02: 'Map all to one ledger…' is there (ledgers %s / %s)" % (withg, target))
    def map_all(l):
        if not pg.locator("#app [data-sheet-bulk-ledger]").count(): mb.click(); pg.wait_for_timeout(300)
        box = pg.locator("#app [data-sheet-bulk-ledger] input, #app input[data-sheet-bulk-ledger]").first
        box.fill(l); box.press("Enter"); pg.wait_for_timeout(600)
    E("() => { window.__toasts = []; }")
    map_all(withg)
    said = " | ".join(E("window.__toasts"))
    ok(E("SheetImport.open().length") == 15 and pg.locator("#confirmBox .cbx").count() == 0 and "This ledger has a GSTIN; mapping 13 customers without their own GSTIN to it would show them as B2B sales to that GSTIN in GSTR-1" in said,
       "a ledger with a GSTIN is refused for 13 customers with none of their own (%s)" % said[:240])
    q12 = E("() => (SheetImport.open().find(q => q.party === 'Brand New Buyer 12') || {}).gstin")
    ok(q12 == BAD, "buyer 12 keeps its malformed sheet GSTIN on its question (%s), and is counted among the 13 refused as having none" % q12)
    map_all(target)
    bt = pg.locator("#confirmBox .cbx").inner_text() if pg.locator("#confirmBox .cbx").count() else ""
    ok("15" in bt and "remembered" in bt, "Map all asks first: names 15 and says it is remembered for this client (%s)" % bt[:240].replace("\n", " | "))
    if bt: pg.locator('#confirmBox [data-cbx="yes"]').click(); pg.wait_for_timeout(600)
    ok(E("SheetImport.open().length") == 0 and E("(l) => SheetImport.docsToAdd().every(d => d.mapped === exactLedger(l))", target), "every party mapped to %s" % target)
    pg.locator("#app [data-sheet-add]").click(); pg.wait_for_timeout(2500)
    gs = E("() => (S.sales.list || []).filter(v => /^BA\//.test(v.x.number)).map(v => [v.x.customerName, v.x.customerGstin || ''])")
    own = dict((n, g) for n, g in gs if n in ("Brand New Buyer 13", "Brand New Buyer 14")); rest = set(g for n, g in gs if n not in own)
    ok(len(gs) == 40 and own == {"Brand New Buyer 13": OWN[13], "Brand New Buyer 14": OWN[14]} and rest == {""}, "rows with their own GSTIN keep it; the others stay without one (%s, %s)" % (own, rest))
    E("() => SheetImport.close()"); pg.wait_for_timeout(500)

    E("async () => { const fs = await (" + MK + ")(['empty.xlsx']); uploadSales(fs); }"); pg.wait_for_timeout(2500)
    st = pg.locator('#app [data-up-step="stop"]')
    ok(st.count() == 1 and "no rows" in st.inner_text(), "BOOKS-12: an empty sheet: 'This sheet has no rows' (%s)" % (st.inner_text()[:120] if st.count() else "-"))
    E("() => SheetImport.close()"); pg.wait_for_timeout(400)
    E("async () => { const fs = await (" + MK + ")(['header_only.xlsx']); uploadSales(fs); }"); pg.wait_for_timeout(2500)
    sv = pg.locator('button:text-is("Save for this client only")')
    if sv.count(): sv.first.click(); pg.wait_for_timeout(2500)
    st = pg.locator('#app [data-up-step="stop"]')
    ok(pg.locator("#app [data-sheet-add]").count() == 0 and "Add 0" not in pg.inner_text("#app"), "BOOKS-12: a header only: no 'Add 0 to To review'")
    ok(st.count() == 1 and "no rows" in st.inner_text(), "BOOKS-12: a header only: 'no rows' (%s)" % (st.inner_text()[:120] if st.count() else pg.inner_text("#app [data-sheet-panel]")[:200] if pg.locator("#app [data-sheet-panel]").count() else "-"))
    E("() => SheetImport.close()"); pg.wait_for_timeout(400)

    for n in ["zero.pdf", "notpdf.pdf"]:
        E("() => { window.__toasts = []; }")
        E("async (n) => { const fs = await (" + MK + ")([n]); await uploadSales(fs); }", n); pg.wait_for_timeout(800)
        said = " | ".join(E("window.__toasts")) + " | " + " | ".join(E("[...document.querySelectorAll('.toast, #toast')].map(e => e.innerText)"))
        ok("could not be opened" in said and "could not tell why" not in said and "Create invoice" in said, "BOOKS-05: %s on Sales: Purchase's plain words (%s)" % (n, said[:200]))

    print("\nBOOKS-15: Purchase after a bill not read")
    E("goClient('bills')"); pg.wait_for_timeout(2000)
    E("() => { S.jobs = (S.jobs || []).concat([{id: 'jf1', cid: S.coId, target: S.coId, name: 'zero.pdf', status: 'failed', msg: 'This PDF could not be opened.', at: Date.now()}]); render(); }"); pg.wait_for_timeout(600)
    fail_rows = pg.locator("#app [data-upload-failed] li").count()
    ok(fail_rows >= 1 and "No bills to review" not in pg.inner_text("#app"), "a bill not read is shown, and no 'No bills to review' under it (%d rows)" % fail_rows)
    ctx.close()

    print("\nBOOKS-07, 14 on a phone")
    ctx, pg, info = boot(br, phone=True)
    E = lambda js, *a: pg.evaluate(js, *a)
    E("goClient('books:fs')"); pg.wait_for_timeout(3500)
    cut = E("() => [...document.querySelectorAll('header.top .tbar-title h2')].filter(h => h.offsetWidth).map(h => [h.innerText, h.scrollWidth, h.clientWidth])")
    ok(cut and all(s <= c + 1 for _, s, c in cut) and any("Financial statements" in t for t, _, _ in cut), "BOOKS-14: the page title is whole on a phone (%s)" % cut)
    E("goClient('books:letters')"); pg.wait_for_timeout(3500)
    # (next-design-phone, b43ad15d6 / 9e0445865, 26-Dec-2026) a phone row is a compact card: a tap opens its other cells,
    # Letter, Email and WhatsApp among them; the first 15 cards opened as a tap does, then every control shown measured
    E("() => [...document.querySelectorAll('.ltr-t tbody tr[data-key][data-card=more]')].slice(0, 15).forEach((r) => { if (!r.hasAttribute('data-open')) r.click(); })"); pg.wait_for_timeout(300)
    ok(E("() => document.querySelectorAll('.ltr-t tbody tr[data-key][data-open]').length") > 0, "BOOKS-07: a tap opens a letter's card on a phone")
    small = E("() => [...document.querySelectorAll('.ltr-t tbody tr[data-key] .ac button, .ltr-t tbody tr[data-key] input[type=checkbox]')].filter(b => b.getClientRects().length).slice(0, 60).map(b => { const r = (b.closest('label') || b).getBoundingClientRect(); return Math.min(r.height, r.width); }).filter(h => h < 40).length")
    ok(small == 0, "BOOKS-07: Letter, Email, WhatsApp and the ticks are 40 px on a phone (%d smaller)" % small)
    ok(E("document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1"), "no sideways scroll on Letters")
    ctx.close()
    br.close()
srv.shutdown()
ok(not errors, "no page errors %s" % errors[:3])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
