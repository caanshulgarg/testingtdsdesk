"""python3 run_bank_banner_figures.py - a statement's figures, banner and name (next-fix-bank-plus, 04-Dec-2026; made-up data):
the owner's ICICI statement, every line following its balance, showed "The statement's opening and closing do not agree
with its lines" forever, Withdrawals/Deposits from before a repair, and was named "State Bank of India".
  G. a statement kept with stale figures (totDr 99,999 / totCr 1 / summaryOk false) over three lines that follow their
     balances is healed on opening and saved: totals 3,500 / 500, opening 10,000, closing 7,000; checkBalances takes
     the lines' own opening and closing (a printed one that differs kept as printedOpening);
  H. no banner, no "opening and closing" words, on the page, the Statements list or the dashboard, without held lines;
  I. "OK, hide" closes the banner, kept with the statement (read again from storage: still closed); a new problem (another
     count of held lines) shows it again; the held lines stay held;
  J. the held-lines banner: plain words and one "Read page(s) N again" button (the three readers under More);
  K. the header's Withdrawals/Deposits come from the lines (a stale stored total is never shown); the foot says "N shown";
  L. a statement is named bank first, the last 4, then its whole period: the picker (two statements) and the Statements
     list (Bank and Period columns), never cut off at 1366 px; the bank of the account's confirmed ledger when the two differ;
  M. the bank of a statement is read from its heading, never from a narration's party bank or IFSC; a file name may say it;
  O. (review 5) a line held because the statement does not show its side: said once in those words, no Read page again,
     the line answers Paid out or Received; a statement whose every line reads two ways answers one question.
  Q. (check round 1 of 06-Dec-2026) every line asked and the balance printed once a day: one question (the opening
     printed) or the first line and one more answer set every line, those without a balance of their own too.
  P. (check round 1 of 06-Dec-2026) a complete statement whose first or last line prints no balance of its own shows no
     "page may be missing": a 'Closing Balance' row under the last line; a balance printed once a day with two lines on
     the first day, or two lines every day (made-up PDFs through the app's own upload). A statement whose lines really
     start from another figure than its printed opening still says so.
Screenshots: BANK_SHOTS=<dir> (new look). Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_banner_figures.py"""
import os, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
SHOTS = os.environ.get("BANK_SHOTS")
PORT = int(os.environ.get("BBF_PORT") or 8487)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# (P) made-up one-page text PDFs, drawn by hand (Helvetica widths for the right-aligned figures)
import base64
_W = {".": 278, ",": 278, "+": 584, "-": 333, " ": 278}
def _width(t, size): return sum(_W.get(ch, 556) for ch in t) * size / 1000.0
def _pdf(items):
    esc = lambda t: t.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
    st = "\n".join("BT /F1 %d Tf %.2f %.2f Td (%s) Tj ET" % (sz, x, y, esc(t)) for (t, x, y, sz) in items).encode("latin-1")
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [5 0 R] /Count 1 >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
            b"<< /Length %d >>\nstream\n" % len(st) + st + b"\nendstream", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents 4 0 R >>"]
    out, offs = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs): offs.append(len(out)); out += b"%d 0 obj\n" % (i + 1) + (o if isinstance(o, bytes) else o.encode()) + b"\nendobj\n"
    x = len(out); out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x); return base64.b64encode(bytes(out)).decode()
def _inr(v):
    w, d = ("%.2f" % abs(v)).split(".")
    if len(w) > 3:
        t, h, q = w[-3:], w[:-3], []
        while len(h) > 2: q.insert(0, h[-2:]); h = h[:-2]
        if h: q.insert(0, h)
        w = ",".join(q) + "," + t
    return w + "." + d
def made_up_statement(kind, acct, mon):
    """A: opening and closing at the top, a 'Closing Balance' row under the last line. B: the balance once a day, two lines
    on the first day. C: the balance once a day, two lines every day. All complete; the opening printed at the top."""
    it = []; T = lambda t, x, y, sz=8: it.append((t, x, y, sz)); R = lambda t, e, y, sz=8: it.append((t, e - _width(t, sz), y, sz))
    days = {"A": ["01", "02", "02", "05", "07", "09"], "B": ["01", "01", "02", "05", "07", "09"], "C": ["01", "01", "03", "03", "06", "06"]}[kind]
    L = [[days[i], w, c] for i, (w, c) in enumerate([(2500, 0), (0, 12000), (310.5, 0), (0, 780), (4999, 0), (0, 150.25)])]; bal = op = 45210.4
    y = 800; T("Sample Made-up Bank Ltd - Account Statement", 40, y, 9); y -= 14; T("Account No. " + acct, 40, y, 9); y -= 14; T("Statement from 01/%s/2026 to 30/%s/2026" % (mon, mon), 40, y, 9); y -= 14
    T("Opening Balance : " + _inr(op), 40, y, 9); y -= 14
    rows = []
    for d, w, c in L: bal = round(bal - w + c, 2); rows.append((d, w, c, bal))
    if kind != "B": T("Closing Balance : " + _inr(bal), 40, y, 9); y -= 14
    y -= 12; T("Date", 40, y); T("Particulars", 110, y); R("Withdrawal", 400, y); R("Deposit", 480, y); R("Balance", 560, y); y -= 16
    for i, (d, w, c, b) in enumerate(rows):
        T("%s/%s/2026" % (d, mon), 40, y); T("UPI/MADEUP PARTY %d/x@ok" % (i + 1), 110, y)
        R(_inr(w), 400, y) if w else R(_inr(c), 480, y)
        if kind == "A" or i == len(rows) - 1 or rows[i + 1][0] != d: R(_inr(b), 560, y)
        y -= 14
    if kind == "A": T("Closing Balance", 110, y); R(_inr(bal), 560, y); y -= 14
    T("Page 1 of 1", 270, 30, 7)
    return _pdf(it), [("W" if w else "D") + ("%g" % (w or c)) for d, w, c, b in rows]
P_SETUP = """([id, acct]) => { const c = newCompany({name: "Made-up Demo Works " + id, gstin: ""}); c.id = id; c.bankAccounts = [{id: "ba" + id, bank: "Sample Made-up Bank", acct, last4: acct.slice(-4), ledger: "Demo Bank A/c"}];
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c); S.coId = id; S.view = "company"; S.tab = "bank"; S.bank = null; render(); }"""

SETUP = r"""async () => {
  window.__toasts = []; if (!window.__hooked){ window.__hooked = 1; const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); }; }
  const c = newCompany({name: "Demo Traders Pvt Ltd", gstin: "09AAKFD1234C1Z5"});
  // the account's bank kept as another bank's; the person confirmed its Tally ledger, which names the right one
  c.bankAccounts = [{id: "a1", bank: "State Bank of India", last4: "4321", acct: "", ledger: "ICICI Bank 4321"}];
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const row = (i, date, debit, credit, balance) => ({id: "s1-" + i, fp: "f" + i, date, debit, credit, balance, narr: "UPI/MADEUP PARTY " + i + "/x@ok", page: 1, ref: "", valueDate: "", noAmt: false,
    state: "attention", ledger: "", userSet: false, splits: [], dec: {mode: "UPI", name: "MADEUP PARTY " + i}, balOk: true});
  const rows = [row(0, "2026-11-01", 2000, 0, 8000), row(1, "2026-11-02", 0, 500, 8500), row(2, "2026-11-03", 1500, 0, 7000)];
  const rows2 = [row(0, "2026-10-01", 100, 0, 10000)].map(r => Object.assign(r, {id: "s0-0", fp: "g0"}));
  const s0 = {id: "s0", acctId: "a1", bank: "State Bank of India", from: "2026-10-01", to: "2026-10-01", n: 1, fileName: "oct.pdf", opening: 10100, closing: 10000, totDr: 100, totCr: 0, summaryOk: true, badRows: 0};
  const s1 = {id: "s1", acctId: "a1", bank: "State Bank of India", ifsc: "SBIN0001234", from: "2026-11-01", to: "2026-11-03", n: 3, fileName: "ICICI 4321.pdf", method: "PDF without headings",
    opening: 10000, closing: 7000, totDr: 99999, totCr: 1, summaryOk: false, badRows: 0};
  await BankDB.set("stmts:" + c.id, [s0, s1]); await BankDB.set("stmt:" + c.id + ":s1", rows); await BankDB.set("stmt:" + c.id + ":s0", rows2); await BankDB.set("keys:" + c.id, {});
  await BankDB.set("ledgers:" + c.id, {list: [{name: "ICICI Bank 4321", group: "Bank Accounts"}], importedAt: new Date().toISOString()});
  await loadBank(c.id);
  await openStatement("s1");
  render();
  return c.id;
}"""
STATE = r"""() => { const st = curStmt(), body = document.body.innerText;
  return {st: {totDr: st.totDr, totCr: st.totCr, opening: st.opening, closing: st.closing, summaryOk: st.summaryOk, hid: st.hid || null, badRows: st.badRows},
    dr: (document.querySelector('[data-bank-dr] dd') || {}).innerText || "", cr: (document.querySelector('[data-bank-cr] dd') || {}).innerText || "",
    held: !!document.querySelector('[data-bank-held]'), heldText: (document.querySelector('[data-bank-held]') || {}).innerText || "",
    oc: /opening and closing do not agree/i.test(body), foot: (document.querySelector('[data-bank-totals]') || {}).innerText || ""};
}"""
SAVED = r"""async (cid) => (await BankDB.get("stmts:" + cid)).find(s => s.id === "s1")"""
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.query_selector(sel): pg.query_selector(sel).screenshot(path=os.path.join(SHOTS, name))
    else: pg.screenshot(path=os.path.join(SHOTS, name), clip={"x": 0, "y": 0, "width": 1366, "height": 520})

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1366, "height": 900})
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(800)
    E = pg.evaluate
    print("G. stale figures healed on opening")
    cid = E(SETUP); pg.wait_for_timeout(1500)
    s = E(STATE)
    ok(s["st"]["totDr"] == 3500 and s["st"]["totCr"] == 500 and s["st"]["opening"] == 10000 and s["st"]["closing"] == 7000 and s["st"]["summaryOk"] is True, "the figures from the lines: %s" % s["st"])
    sv = E(SAVED, cid)
    ok(sv and sv["totDr"] == 3500 and sv["totCr"] == 500 and sv["summaryOk"] is True, "and saved (%s)" % ({k: sv.get(k) for k in ("totDr", "totCr", "summaryOk")} if sv else None))
    m = E("""() => { const rows = [{date: "2026-11-01", debit: 2000, credit: 0, balance: 8000}, {date: "2026-11-02", debit: 0, credit: 500, balance: 8500}, {date: "2026-11-03", debit: 1500, credit: 0, balance: 7000}];
      const meta = {closing: 7100}, chk = checkBalances(rows, meta); return {o: meta.opening, c: meta.closing, pc: meta.printedClosing, ok: chk.summaryOk, bad: chk.bad}; }""")
    # (review of 04-Dec-2026) a printed closing the lines do not reach is a page missing: kept, the totals not agreeing
    ok(m == {"o": 10000, "c": 7100, "pc": 7100, "ok": False, "bad": 0}, "checkBalances: a printed closing the lines do not reach stays, the totals do not agree with it (%s)" % m)
    print("H. no banner without held lines")
    ok(not s["held"] and not s["oc"], "no banner and no \"opening and closing\" words on the page")
    E("() => { curStmt().summaryOk = false; render(); }"); pg.wait_for_timeout(300)
    ok(not E("/opening and closing do not agree/i.test(document.body.innerText)"), "not even with summaryOk false kept on the statement")
    E("() => { curStmt().summaryOk = true; render(); }")
    print("K. the header's totals from the lines; the foot")
    E("() => { curStmt().totDr = 1; curStmt().totCr = 2; render(); }"); pg.wait_for_timeout(300)
    s = E(STATE)
    ok("3,500.00" in s["dr"] and "500.00" in s["cr"], "Withdrawals %s / Deposits %s from the lines, never the stored 1 / 2" % (s["dr"], s["cr"]))
    ok("3 shown" in s["foot"], "the foot counts the lines shown: %s" % s["foot"][:80])
    E("() => stmtRefigure(curStmt(), B().rows)")
    print("H5. a page missing: the printed closing not reached by lines that all follow their balance")
    E("() => { curStmt().printedClosing = 7100; render(); }"); pg.wait_for_timeout(300)
    mw = E("(document.querySelector('[data-bank-missing]') || {}).innerText || ''")
    ok("closing balance is ₹7,100.00 but the last line read ends at ₹7,000.00" in mw and "last page may be missing" in mw and "Read the statement again" in mw and "OK, hide" in mw, "said plainly, with Read the statement again and OK, hide: %s" % mw.replace("\n", " ")[:220])
    shot(pg, "banner-missing-page.png", "[data-bank-missing]")
    E("document.querySelector('[data-bank-missing] [data-bank-hide]').click()"); pg.wait_for_timeout(500)
    ok(not E("!!document.querySelector('[data-bank-missing]')"), "OK, hide closes it")
    E("() => { delete curStmt().printedClosing; delete curStmt().hid; render(); }"); pg.wait_for_timeout(300)
    print("L. the statement's name")
    lab = E("() => [stmtLabel(curStmt()), stmtBank(curStmt())]")
    ok(lab[0] == "ICICI Bank ··4321 · 01-Nov-2026 to 03-Nov-2026" and lab[1] == "ICICI Bank", "bank first (the confirmed ledger's bank, not the account's kept SBI), last 4, whole period: %s" % lab[0])
    pk = E("""() => { const l = document.querySelector('[data-nl-stmtlbl]'); if (!l) return null; const sp = [...l.children].map(x => ({t: x.innerText, cut: x.scrollWidth > x.clientWidth + 1}));
      const box = l.closest('[data-nl-stmtpick]').getBoundingClientRect(); return {sp, w: box.width, opts: [...document.querySelectorAll('select.bk-stmtsel option')].map(o => o.textContent)}; }""")
    ok(pk and pk["sp"][0]["t"] == "ICICI Bank ··4321" and pk["sp"][1]["t"] == "01-Nov-2026 to 03-Nov-2026" and not any(x["cut"] for x in pk["sp"]), "the picker at 1366 px: the bank, then the whole period under it, nothing cut off (%s)" % pk)
    ok(pk and len(pk["opts"]) == 2 and all(" to " in o and o.startswith("ICICI Bank") for o in pk["opts"]), "each statement in the list named the same way (%s)" % (pk and pk["opts"]))
    ok(E("document.querySelectorAll('[data-bank-period]').length") == 0, "the period is not said a second time beside the picker")
    shot(pg, "picker-1366.png", "[data-bank-head]")
    E("() => { S.nlBankTab = 'stmts'; render(); }"); pg.wait_for_timeout(700)
    li = E("""() => ({heads: [...document.querySelectorAll('thead th')].map(t => t.innerText.trim()).filter(Boolean), bank: [...document.querySelectorAll('[data-nl-stmt-bank]')].map(x => x.innerText.replace(/\u00a0/g, ' ')),
      fit: (() => { const t = document.querySelector('[data-nl-stmts] table'); if (!t) return null; const w = t.parentElement, last = [...t.querySelectorAll('thead th')].pop(), done = [...t.querySelectorAll('thead th')].find(h => /Done/.test(h.innerText));
        return {scroll: w.scrollWidth - w.clientWidth, page: document.scrollingElement.scrollWidth - innerWidth, lastIn: last.getBoundingClientRect().right <= w.getBoundingClientRect().right + 1, doneIn: !!done && done.getBoundingClientRect().right <= w.getBoundingClientRect().right + 1}; })(),
      period: [...document.querySelectorAll('[data-nl-stmt-period]')].map(x => ({t: x.innerText, cut: x.scrollWidth > x.clientWidth + 1 || x.closest('td').scrollWidth > x.closest('td').clientWidth + 1})),
      oc: /opening and closing do not agree/i.test(document.body.innerText)})""")
    ok(any(h.startswith("Bank") for h in li["heads"]) and any(h.startswith("Period") for h in li["heads"]) and any(h.startswith("Lines") for h in li["heads"]), "the Statements list has Bank, Period and Lines columns (%s)" % li["heads"])
    ok(li["bank"] and all(b == "ICICI Bank ··4321" for b in li["bank"]) and "01-Nov-2026 to 03-Nov-2026" in [x["t"] for x in li["period"]] and not any(x["cut"] for x in li["period"]),
       "each row: the bank, then the whole period (%s %s)" % (li["bank"], li["period"]))
    ok(not li["oc"], "H: no \"opening and closing\" words in the list")
    ok(li["fit"] and li["fit"]["scroll"] <= 1 and li["fit"]["page"] <= 1 and li["fit"]["lastIn"] and li["fit"]["doneIn"], "every column of the list fits at 1366 px, Done and Open included, no sideways scroll (%s)" % li["fit"])
    shot(pg, "statements-list-1366.png")
    E("() => { S.nlBankTab = 'lines'; render(); }"); pg.wait_for_timeout(500)
    print("I/J. a held line: the banner, one button, OK hide")
    E("() => { const b = B(); b.rows[1].credit = 600; checkBalances(b.rows, {opening: 10000, closing: 7000}); curStmt().badRows = b.rows.filter(r => r.balOk === false).length; curStmt().summaryOk = false; render(); }"); pg.wait_for_timeout(400)
    s = E(STATE)
    btns = E("[...document.querySelectorAll('[data-bank-held] button')].map(b => b.innerText.trim())")
    ok(s["held"] and "match the bank’s running balance, so FinCom won’t post" in s["heldText"] and "Amount checked" in s["heldText"], "the banner in plain words: %s" % s["heldText"][:200])
    ok("Read page 1 again" in btns and "OK, hide" in btns and E("!!document.querySelector('[data-fix-more] summary')"), "one button to read the page again, the readers under More, OK hide (%s)" % btns)
    shot(pg, "banner-before-hide.png", "[data-bank-held]")
    E("document.querySelector('[data-fix-best]').click()"); pg.wait_for_timeout(500)
    ok(any("not on this computer" in t for t in E("window.__toasts")), "the button reads the statement again (here: asks for its file): %s" % E("window.__toasts")[-1:])
    E("document.querySelector('[data-bank-hide]').click()"); pg.wait_for_timeout(1500)
    s = E(STATE)
    ok(not s["held"] and s["st"]["hid"] and E("B().rows[1].balOk") is False, "OK, hide: the banner is gone, the line still held (%s)" % s["st"]["hid"])
    shot(pg, "banner-after-hide.png")
    E("async (cid) => { await loadBank(cid); await openStatement('s1'); render(); }", cid); pg.wait_for_timeout(1200)
    ok(not E(STATE)["held"] and (E(SAVED, cid) or {}).get("hid"), "read again from storage: still closed")
    E("() => { const b = B(); b.rows[2].debit = 1400; checkBalances(b.rows, {opening: 10000, closing: 7000}); curStmt().badRows = b.rows.filter(r => r.balOk === false).length; render(); }"); pg.wait_for_timeout(400)
    ok(E(STATE)["held"], "another count of held lines: the banner shows again")
    print("N. Reconciliation names the difference of a line in Tally whose amount the statement reads otherwise")
    E("""() => { const b = B(), st = curStmt(); b.rows.forEach(r => { r.balOk = true; }); b.rows[1].credit = 500; b.rows[2].debit = 1500;
      b.rows[1].state = "sent"; b.rows[1].tallyDiff = {debit: 0, credit: 650, at: new Date().toISOString()};
      S.recon = {sid: st.id, ledger: "ICICI Bank 4321", company: "Demo Traders Pvt Ltd", from: "2026-11-01", to: "2026-11-03", pairs: 3, at: new Date().toISOString(), unexplained: 0, sClose: 7000, tClose: 7000,
        missing: [], extra: [], differ: [], T: [], dupOf: [], pick: new Set(), dEff: 0, openDiff: 0, tOpen: 10000, sOpen: 10000, deleteProblems: []}; S.nlBankTab = 'recon'; render(); }"""); pg.wait_for_timeout(600)
    rc = E("() => ({sec: (document.querySelector('[data-recon-tallydiff]') || {}).innerText || '', rec: /Reconciled\./.test((document.querySelector('section.recon') || {}).innerText || '')})")
    ok("In Tally with another amount" in rc["sec"] and "deposit ₹650.00" in rc["sec"] and "deposit ₹500.00" in rc["sec"] and "+₹150.00" in rc["sec"] and not rc["rec"], "said with both amounts and the difference, never 'Reconciled' (%s)" % rc["sec"].replace("\n", " | ")[:220])
    E("() => { S.recon = null; S.nlBankTab = 'lines'; delete B().rows[1].tallyDiff; B().rows[1].state = 'attention'; render(); }")
    print("O. review 5: a line held only because the statement does not show its side")
    E("() => { const b = B(), st = curStmt(); delete st.hid; b.rows.forEach(r => { delete r.amtOk; delete r.tallyDiff; r.state = 'attention'; }); b.rows[0].debit = 0; b.rows[0].credit = 2000; Object.assign(b.rows[0], {sideAsk: true, unsure: true}); const c = checkBalances(b.rows, {closing: 7000}); st.badRows = c.bad; b.drawer = null; render(); }"); pg.wait_for_timeout(500)
    s = E(STATE)
    btns = E("[...document.querySelectorAll('[data-bank-held] button')].map(b => b.innerText.trim())")
    ok(s["held"] and "1 line: the statement does not show whether money was paid out or received." in s["heldText"] and "running balance" not in s["heldText"] and "missing" not in s["heldText"], "said plainly and once, never 'running balance' (%s)" % s["heldText"][:160])
    ok(not any("again" in x for x in btns) and "Show the line" in btns, "no Read page again for it; one button that shows the line (%s)" % btns)
    E("document.querySelector('[data-bank-ask-open]').click()"); pg.wait_for_timeout(500)
    dr = E("() => ({ask: (document.querySelector('[data-bank-drawer] [data-side-ask]') || {}).innerText || '', amt: !!document.querySelector('[data-bank-drawer] [data-drawer-act=amountok]')})")
    ok("Paid out" in dr["ask"] and "Received" in dr["ask"] and not dr["amt"] and "match the bank" not in dr["ask"], "the line asks Paid out or Received, no Amount checked (%s)" % dr["ask"][:120])
    E("document.querySelector('[data-bank-drawer] [data-drawer-act=sideout]').click()"); pg.wait_for_timeout(600)
    r0 = E("() => { const r = B().rows[0]; return {debit: r.debit, credit: r.credit, balOk: r.balOk, ask: !!r.sideAsk, vtype: r.vtype || '', amtOk: !!r.amtOk}; }")
    s = E(STATE)
    ok(r0["debit"] == 2000 and not r0["credit"] and r0["balOk"] is not False and not r0["ask"] and not r0["amtOk"] and r0["vtype"] == "Payment", "Paid out: a withdrawal, a Payment, released (%s)" % r0)
    ok(not s["held"] and not E("/does not follow the running balance|checked by a person/.test(document.body.innerText)"), "no banner after, never 'does not follow the running balance' for it")
    # every line reading two ways (a balance printed without a sign crossing zero): no opening printed, so either answer to
    # "overdrawn at the start?" still fits the balances two ways (from -6,000 or -10,000): the question would only lead to
    # another (review 7), so the first line is asked straight away, its side then setting the rest
    E("() => { const b = B(), st = curStmt(); delete st.hid; delete st.opening; delete st.printedOpening; b.drawer = null; b.rows.forEach(r => Object.assign(r, {sideAsk: true, unsure: true, ambAsk: true, dirSure: false})); delete b.rows[0].sideLog; const c = checkBalances(b.rows, {}); st.badRows = c.bad; render(); }"); pg.wait_for_timeout(500)
    s = E(STATE)
    ok(s["held"] and "3 lines: the statement does not show whether money was paid out or received." in s["heldText"] and "overdrawn at the start" not in s["heldText"] and not E("document.querySelectorAll('[data-bank-amb]').length") and E("!!document.querySelector('[data-bank-ask-open]')"), "no answer to 'overdrawn at the start?' would set the lines: not asked, the first line asked at once (%s)" % s["heldText"][:200])
    # (the first line Received still fits from 6,000 and from -10,000: one more answer sets the rest, the question for the
    # statement now that either answer alone would, else the next line)
    E("document.querySelector('[data-bank-ask-open]').click()"); pg.wait_for_timeout(500)
    E("document.querySelector('[data-bank-drawer] [data-drawer-act=sidein]').click()"); pg.wait_for_timeout(600)
    E("() => { B().drawer = null; render(); }"); pg.wait_for_timeout(300)
    if E("!!document.querySelector('[data-bank-amb=yes]')"): E("document.querySelector('[data-bank-amb=yes]').click()")
    else:
        E("document.querySelector('[data-bank-ask-open]').click()"); pg.wait_for_timeout(500)
        E("document.querySelector('[data-bank-drawer] [data-drawer-act=sideout]').click()")
    pg.wait_for_timeout(600)
    rr = E("() => B().rows.map(r => (r.debit ? 'W' + r.debit : 'D' + r.credit) + '/' + r.balance + (r.balOk === false ? 'H' : ''))")
    ok(rr == ["D2000/-8000", "W500/-8500", "D1500/-7000"] and not E(STATE)["held"], "two answers in all (the first line Received, then one more): every line follows the balance from below zero, none held (%s)" % rr)
    # the opening printed without its sign (10,000): either answer alone sets every line: one question for the statement
    E("() => { const b = B(), st = curStmt(); delete st.hid; delete st.ambStart; st.printedOpening = 10000; b.drawer = null; [[2000, 0], [0, 500], [1500, 0]].forEach(([d, c], i) => Object.assign(b.rows[i], {debit: d, credit: c, balance: [8000, 8500, 7000][i], sideAsk: true, unsure: true, ambAsk: true, dirSure: false})); b.rows.forEach(r => { delete r.sideLog; delete r.ambWas; }); const c = checkBalances(b.rows, {}); st.badRows = c.bad; render(); }"); pg.wait_for_timeout(500)
    s = E(STATE)
    ok(s["held"] and "Was the account overdrawn at the start of this statement?" in s["heldText"] and E("document.querySelectorAll('[data-bank-amb]').length") == 2, "the opening printed: one question for the statement, two answers (%s)" % s["heldText"][:200])
    E("document.querySelector('[data-bank-amb=yes]').click()"); pg.wait_for_timeout(800)
    rr = E("() => B().rows.map(r => (r.debit ? 'W' + r.debit : 'D' + r.credit) + '/' + r.balance + (r.balOk === false ? 'H' : ''))")
    ok(rr == ["D2000/-8000", "W500/-8500", "D1500/-7000"] and not E(STATE)["held"], "Yes, overdrawn: every line set from it, none held, no second question (%s)" % rr)
    # (check round 1 of 06-Dec-2026) every line asked, the balance printed once a day (two lines a day): the answers set the
    # lines without a balance of their own too. Opening printed: one question, one press. No opening: the first line,
    # then at most one more answer. Never one answer a line (31, 32 and 97 answers were needed)
    print("Q. every line asked, a balance once a day: one question sets them all")
    Q_ROWS = """(open) => { const b = B(), st = curStmt(); delete st.hid; delete st.ambStart; delete st.opening; delete st.printedOpening; if (open !== null) st.printedOpening = open; b.drawer = null;
      const L = [["2026-11-01", 2000, 0, null], ["2026-11-01", 0, 500, 8500], ["2026-11-02", 1500, 0, null], ["2026-11-02", 1000, 0, 6000], ["2026-11-03", 0, 300, null], ["2026-11-03", 100, 0, 6200]];
      const r0 = b.rows[0]; b.rows = L.map(([date, debit, credit, balance], i) => Object.assign({}, r0, {id: "q" + i, fp: "q" + i, date, debit, credit, balance, narr: "UPI/MADEUP PARTY " + i + "/x@ok", state: "attention", sideAsk: true, unsure: true, ambAsk: true, dirSure: false, balOk: true}));
      b.rows.forEach(r => { delete r.sideLog; delete r.ambWas; delete r.vtype; }); const c = checkBalances(b.rows, {}); st.badRows = c.bad; render(); return c.bad; }"""
    LINES = "() => B().rows.map(r => (r.debit ? 'W' + r.debit : 'D' + r.credit) + '/' + r.balance + (r.balOk === false ? 'H' : ''))"
    E(Q_ROWS, 10000); pg.wait_for_timeout(500)
    s = E(STATE)
    ok(s["held"] and "Was the account overdrawn at the start of this statement?" in s["heldText"] and E("document.querySelectorAll('[data-bank-amb]').length") == 2, "the opening printed, 6 lines asked, 3 without a balance: one question for the statement (%s)" % s["heldText"][:200])
    if E("!!document.querySelector('[data-bank-amb=no]')"): E("document.querySelector('[data-bank-amb=no]').click()"); pg.wait_for_timeout(800)
    rr = E(LINES)
    ok(rr == ["W2000/null", "D500/8500", "W1500/null", "W1000/6000", "D300/null", "W100/6200"] and not E(STATE)["held"], "No, in credit: one press, every line as read, none held (%s)" % rr)
    E(Q_ROWS, 10000); pg.wait_for_timeout(500)
    if E("!!document.querySelector('[data-bank-amb=yes]')"): E("document.querySelector('[data-bank-amb=yes]').click()"); pg.wait_for_timeout(800)
    rr = E(LINES)
    ok(rr == ["D2000/null", "W500/-8500", "D1500/null", "D1000/-6000", "W300/null", "D100/-6200"] and not E(STATE)["held"], "Yes, overdrawn: one press, every line the other way round, the balances below zero, none held (%s)" % rr)
    E(Q_ROWS, None); pg.wait_for_timeout(500)
    n = 0
    for _ in range(6):
        if not E(STATE)["held"]: break
        n += 1
        if E("!!document.querySelector('[data-bank-amb=no]')"): E("document.querySelector('[data-bank-amb=no]').click()")
        else:
            E("document.querySelector('[data-bank-ask-open]').click()"); pg.wait_for_timeout(500)
            E("document.querySelector('[data-bank-drawer] [data-drawer-act=sideout]').click()"); pg.wait_for_timeout(500)
            E("() => { B().drawer = null; render(); }")
        pg.wait_for_timeout(700)
    rr = E(LINES)
    ok(n <= 2 and rr == ["W2000/null", "D500/8500", "W1500/null", "W1000/6000", "D300/null", "W100/6200"] and not E(STATE)["held"], "no opening printed: the first line answered, then at most one more answer sets every line (%s answers; %s)" % (n, rr))
    print("P. a complete statement, its first or last line without a balance of its own: no 'page may be missing'")
    for kind, pid, acct, mon, what in (("A", "zzbanA", "9876501234", "11", "a 'Closing Balance' row under the last line"), ("B", "zzbanB", "9876505678", "10", "the balance once a day, two lines on the first day"), ("C", "zzbanC", "9876509012", "09", "the balance once a day, two lines every day")):
        b64, want = made_up_statement(kind, acct, mon)
        E(P_SETUP, [pid, acct])
        pg.wait_for_function("(cid) => { try { return B() && B().cid === cid && !B().loading; } catch (e) { return false; } }", arg=pid, timeout=15000)
        E("([b64, name]) => { const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); return uploadStatements([new File([bytes], name, {type: 'application/pdf'})]); }", [b64, "made-up-%s.pdf" % kind])
        try: pg.wait_for_function("() => { try { return !B().busy && B().stmts.length > 0 && B().rows && B().rows.length; } catch (e) { return false; } }", timeout=30000)
        except Exception as e: print("  wait failed", str(e)[:100])
        pg.wait_for_timeout(1200)
        o = E("""() => { const st = curStmt() || {}, b = B();
          return {rows: (b.rows || []).map(r => (r.debit ? "W" + r.debit : "D" + r.credit)), held: (b.rows || []).filter(r => r.balOk === false).length, summaryOk: st.summaryOk,
            missing: (document.querySelector('[data-bank-missing]') || {}).innerText || "", says: /may be missing/i.test(document.body.innerText), list: stmtMissing(st), withRows: stmtMissing(st, b.rows)}; }""")
        ok(o["rows"] == want and not o["held"], "%s: every line read, none held (%s)" % (kind, o["rows"]))
        ok(not o["missing"] and not o["says"] and not o["list"] and not o["withRows"], "%s (%s): no 'page may be missing', on the page or for the list (%s)" % (kind, what, o["missing"][:120] or o["list"] or o["withRows"]))
    mm = E("""() => { const row = (date, debit, credit, balance) => ({date, debit, credit, balance, balOk: true});
      const R = [row("2026-11-01", 100, 0, null), row("2026-11-01", 0, 300, 10200), row("2026-11-02", 50, 0, 10150)], st = {printedOpening: 9000, printedClosing: 10150};
      const a = stmtMissing(st, R), held = stmtMissing(st, R.map((r, i) => i ? r : Object.assign({}, r, {balOk: false}))); stmtRefigure(st, R);
      return {a, list: stmtMissing(st), held, end: stmtMissing({printedClosing: 9999}, R), noEnd: stmtMissing({printedClosing: 9999}, R.concat([row("2026-11-03", 10, 0, null)]))}; }""")
    ok(mm["a"] and mm["a"]["kind"] == "first" and mm["a"]["read"] == 10000 and mm["list"] and mm["list"]["read"] == 10000, "lines that really start from another figure than the printed opening (worked back through the day's lines): still said (%s)" % mm["a"])
    ok(mm["held"] is None and mm["end"] and mm["end"]["kind"] == "last" and mm["noEnd"] is None, "a held line before the first balance, or a last line with no balance, says nothing; a last line's own balance that differs is said (%s)" % mm)
    print("M. the bank from the statement's heading")
    mm = E("""() => ({narr: statementMeta(["Statement of account", "Account No. 123456781234", "Opening Balance 1,000.00", "NEFT-SBIN0001234-MADEUP PARTY-State Bank of India"]),
      head: statementMeta(["ICICI Bank Ltd", "Account No. 123456781234", "NEFT/SBIN0001234/DEMO SUPPLIER/State Bank of India", "IMPS paid to Punjab National Bank"]),
      lab: statementMeta(["Statement of account", "IFSC: HDFC0001234", "UPI/DEMO/ICICI Bank"]),
      names: ["ICICI 14921", "SBI CC A/c", "Central Bank of India 99", "Bank of India 12", "random.pdf", "+91 98100 12345"].map(x => bankNameOf(x)), only: ["State Bank of India 1234", "sbi_to_icici", "ICICI 4321"].map(x => bankNameOf(x, true))})""")
    ok(mm["narr"].get("bank", "") == "" and not mm["narr"].get("ifsc"), "a party's bank and IFSC in a narration name no bank (%s)" % mm["narr"])
    ok(mm["head"].get("bank") == "ICICI Bank" and not mm["head"].get("ifsc"), "the heading's bank wins over a narration's (%s)" % mm["head"])
    ok(mm["lab"].get("bank") == "HDFC Bank" and mm["lab"].get("ifsc") == "HDFC0001234", "a labelled IFSC in the heading still names it (%s)" % mm["lab"])
    ok(mm["names"] == ["ICICI Bank", "State Bank of India", "Central Bank of India", "Bank of India", "", ""], "a file or ledger name says the bank (%s)" % mm["names"])
    ok(mm["only"] == ["State Bank of India", "", "ICICI Bank"], "a file name gives the bank only when it names one bank (%s)" % mm["only"])
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
