"""python3 run_bank_plus_newest.py - a bank statement PDF "without headings", printed NEWEST FIRST, five columns (date |
details with a serial no. and time | ref | amount | running balance), its withdrawals printed plain ("2,500.00") and its
deposits with a leading plus ("+12,000.00"), was read wrongly (04-Dec-2026): the "+" amounts were not read as money, and
the lines' amounts were worked out from the balance change in printed order, so deposits took the amount of the line
printed above them or were left out, and lines were held.

A MADE-UP statement in that shape (written here as a PDF with its text inside; nothing from a real statement): 15 lines
over 2 pages, lines of one day together (3 on one day), a deposit right after a deposit, the same deposit twice on one
day, the opening and closing printed at the top, a phone number with "+91" and reference numbers in the lines.
Checked:
  1. the page's own reader (readStatement, as an upload calls it) reads every line, in date order, each with its amount
     and side; 0 held, no amount marked as read from the balance change (no "≈"), the totals agreeing with the opening
     and closing; the "+12,000.00" is not left in the narration; "+91..." and the references are never money;
  2. the same lines in a sheet without headings (the Excel/CSV reader), and "+500.00" in an Amount column (a deposit, its
     direction stated); a leading "+" only on an amount with paise;
  3. a statement already read by the old reader (made-up stored lines: two deposits left out, one with the amount of the
     line above it, held lines, decisions taken on some) read again with "Read those pages again: Free": the lines left
     out are put back in their places, the wrong amount is corrected, every decision on the lines (ledger, type, state,
     splits, notes) is kept on the lines it reads the same; a line whose amount or side it corrects goes back to review (its
     ledger kept as a suggestion, its split and links cleared, "amount corrected from X to Y" on it), and every line fits;
     a line already in Tally is never changed: it is listed with both amounts until a person notes it;
  4. with the statement's file no longer on this computer: it is asked for, nothing is changed.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_plus_newest.py"""
import os, json, base64, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = 8483
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

def inr(v):
    """1,25,000.00: Indian grouping"""
    s = "%.2f" % v; whole, dec = s.split("."); neg = whole.startswith("-"); whole = whole.lstrip("-")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]; parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts + [tail])
    return ("-" if neg else "") + whole + "." + dec

OPENING = 100000.00
# (day, signed amount, details): made-up parties only; in date order
LINES = [(1, 25000.00, "NEFT/DEMO BUYERS LLP/N305261234"), (1, -2500.00, "UPI/SAMPLE STORES/611122223333/rent"), (1, 12000.00, "IMPS/FAKE CUSTOMER/Mob +91 98100 12345"),
         (3, 8000.00, "UPI/TEST CLIENT/611122224444/fees"), (3, -15750.50, "NEFT/MADEUP SUPPLIER PVT LTD/N30726"), (5, -1200.00, "POS/DEMO CAFE/card 4321"),
         (5, 3000.00, "UPI/SAMPLE PERSON/611122225555"), (5, 3000.00, "UPI/SAMPLE PERSON/611122225556"), (9, -40000.00, "RTGS/PLACEHOLDER TRADERS/R2026110"),
         (12, 60000.00, "NEFT/EXAMPLE EXPORTS/N31612"), (12, -999.99, "SMS CHARGES/GST INCL"), (15, 125000.00, "RTGS/DEMO CUSTOMER LTD/R2026115"),
         (15, -75000.00, "NEFT/FAKE LANDLORD/N31915"), (20, 450.25, "INT.PD/SAVINGS INTEREST"), (28, -10000.00, "ATM/CASH WDL/0042")]
TRUTH, bal = [], OPENING
for k, (d, a, n) in enumerate(LINES):
    bal = round(bal + a, 2)
    TRUTH.append({"date": "2026-11-%02d" % d, "debit": -a if a < 0 else 0, "credit": a if a > 0 else 0, "balance": bal, "narr": n, "k": k})
CLOSING = bal

# ---- a PDF with its text inside, Helvetica, every piece of text where a bank's statement prints it ----
W = {".": 278, ",": 278, "+": 584, "-": 333, " ": 278}
def width(s, size): return sum(W.get(ch, 556) for ch in s) * size / 1000.0
def esc(s): return s.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
def page_stream(items):
    return "\n".join("BT /F1 %d Tf %.2f %.2f Td (%s) Tj ET" % (sz, x, y, esc(s)) for (s, x, y, sz) in items).encode("latin-1")
def make_pdf(pages):
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", None, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"]
    kids = []
    for items in pages:
        st = page_stream(items)
        objs.append(b"<< /Length %d >>\nstream\n" % len(st) + st + b"\nendstream")
        cont = len(objs)
        objs.append("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents %d 0 R >>" % cont)
        kids.append(len(objs))
    objs[1] = "<< /Type /Pages /Kids [%s] /Count %d >>" % (" ".join("%d 0 R" % k for k in kids), len(kids))
    out, offs = bytearray(b"%PDF-1.4\n"), []
    for i, o in enumerate(objs):
        offs.append(len(out)); out += b"%d 0 obj\n" % (i + 1) + (o if isinstance(o, bytes) else o.encode()) + b"\nendobj\n"
    x = len(out)
    out += b"xref\n0 %d\n0000000000 65535 f \n" % (len(objs) + 1) + b"".join(b"%010d 00000 n \n" % o for o in offs)
    out += b"trailer\n<< /Size %d /Root 1 0 R >>\nstartxref\n%d\n%%%%EOF\n" % (len(objs) + 1, x)
    return bytes(out)
def right(s, edge, y, sz=8): return (s, edge - width(s, sz), y, sz)
MON = "Nov"
def statement_pdf():
    printed = list(reversed(TRUTH))                       # newest first
    pages, cut = [], 8
    for pi, chunk in enumerate([printed[:cut], printed[cut:]]):
        items, y = [], 800
        if pi == 0:
            for t in ["Sample Bank Ltd - Account Statement", "Account No. 9876543210", "Statement from 01 Nov 2026 to 30 Nov 2026"]:
                items.append((t, 40, y, 9)); y -= 14
            items.append(("Opening Balance", 40, y, 9)); items.append(right(inr(OPENING), 560, y, 9)); y -= 14
            items.append(("Closing Balance", 40, y, 9)); items.append(right(inr(CLOSING), 560, y, 9)); y -= 34
        for t in chunk:
            amt = inr(t["credit"]) if t["credit"] else inr(t["debit"])
            items += [("%02d %s 2026" % (int(t["date"][-2:]), MON), 40, y, 8), (t["narr"], 110, y, 8), ("REF%06d" % (900100 + t["k"]), 330, y, 8),
                      right(("+" if t["credit"] else "") + amt, 470, y), right(inr(t["balance"]), 560, y)]
            # the serial no. and time on the line below the details; a phone number with +91 under the reference
            items.append(("%d %02d:%02d AM" % (t["k"] + 1, 9 + t["k"] % 3, 10 + t["k"]), 110, y - 10, 7))
            if t["k"] == 2: items.append(("+919810012345", 330, y - 10, 7))
            y -= 28
        items.append(("Page %d of 2" % (pi + 1), 270, 30, 7))
        pages.append(items)
    return make_pdf(pages)
PDF = statement_pdf()
if os.environ.get("BANK_PLUS_PDF"): open(os.environ["BANK_PLUS_PDF"], "wb").write(PDF)

READ = r"""async ([b64, truth, opening, closing]) => {
  const bytes = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), file = new File([bytes], "nov-statement.pdf", {type: "application/pdf"});
  window.__pdf = file;
  let p;
  try { p = await readStatement(file); } catch (e){ return {n: 0, method: "error " + (e && e.code), tried: ((e && e.diag && e.diag.tried) || []).map(t => t.method + ":" + t.rows + ":" + t.score + ":" + t.error), got: [], narr3: ""}; }
  const rows = p.rows.map(r => Object.assign({}, r)), meta = Object.assign({}, p.meta), chk = checkBalances(rows, meta);
  const got = rows.map(r => [r.date, r.debit, r.credit, r.balance]), want = truth.map(t => [t.date, t.debit, t.credit, t.balance]);
  return {method: p.method, n: rows.length, same: JSON.stringify(got) === JSON.stringify(want), got: got.slice(0, 20), bad: chk.bad, sumOk: chk.summaryOk, totDr: chk.totDr, totCr: chk.totCr,
    opening: meta.opening, closing: meta.closing, repaired: rows.filter(r => r.repaired).length, plusInNarr: rows.filter(r => /\+\s?[\d,]+\.\d\d/.test(r.narr)).length,
    narr3: (rows[2] || {}).narr || "", tried: (p.diag && p.diag.tried || []).map(t => t.method + ":" + t.rows + ":" + t.score)};
}"""

SHEET = r"""([truth]) => {
  const fmt = v => v.toFixed(2);
  const grid = truth.slice().reverse().map(t => ["" + t.date.slice(8) + "/11/2026", t.narr, "REF" + (900100 + t.k), (t.credit ? "+" + fmt(t.credit) : fmt(t.debit)), fmt(t.balance)]);
  const p = parseByLines(sheetAsPages(grid)), rows = p.rows.map(r => Object.assign({}, r)), chk = checkBalances(rows, {opening: 100000});
  const got = rows.map(r => [r.date, r.debit, r.credit, r.balance]), want = truth.map(t => [t.date, t.debit, t.credit, t.balance]);
  const am = rowsFromCells([{cells: {date: "02/11/2026", narr: "X", amount: "+500.00", balance: "1,500.00"}}, {cells: {date: "03/11/2026", narr: "Y", amount: "-200.00", balance: "1,300.00"}}],
    {date: "date", narr: "narr", amount: "amount", balance: "balance"}, (r, k) => r.cells[k] || "", null, {guess: true});
  return {same: JSON.stringify(got) === JSON.stringify(want), bad: chk.bad, n: rows.length,
    amt: am.map(r => [r.debit, r.credit, r.dirSure]),
    money: ["+12,000.00", "+1,25,000.00", "+450.25", "+91", "+919810012345", "+9810012345", "+12000"].map(s => MONEY_TOKEN.test(s)),
    amounts: ["+12,000.00", "+919810012345", "+91 98100 12345", "12,000.00", "-12.00"].map(s => bankAmount(s))};
}"""

# the statement as the old reader kept it (made-up, in date order): T4 (8,000) and T10 (60,000) left out; T3 (12,000) with
# the amount of the line above it, "≈", its "+12,000.00" in the narration; T13 (a withdrawal of 75,000) with the amount
# of the line above it as a deposit
SETUP = r"""async ([truth, opening, closing, sentT13]) => {
  const c = newCompany({name: "Demo Traders Pvt Ltd", gstin: "09AAKFD1234C1Z5"}); c.bankAccounts = [{id: "a1", bank: "Sample Bank", acct: "9876543210", ledger: "Sample Bank"}];
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  const rows = [];
  truth.forEach(t => {
    if (t.k === 3 || t.k === 9) return;
    const r = {id: "s1-" + t.k, fp: "old" + t.k, date: t.date, debit: t.debit, credit: t.credit, balance: t.balance, narr: t.narr + " " + (t.k + 1) + " 09:10 AM", page: t.k >= 7 ? 1 : 2,
      ref: "", valueDate: "", noAmt: false, state: "attention", ledger: "", userSet: false, splits: [], dec: {mode: "OTHER", name: ""}};
    if (t.k === 2) Object.assign(r, {credit: 2500, repaired: true, narr: t.narr + " +12,000.00 3 09:10 AM", ledger: "Sales Party", vtype: "Receipt", state: "ready", userSet: true, note: "seen by CA"});
    if (t.k === 11) Object.assign(r, {ledger: "Demo Customer", state: "ready", userSet: true, splits: [{ledger: "Demo Customer", amt: 100000}, {ledger: "Interest Received", amt: 25000}]});
    if (t.k === 12) Object.assign(r, {debit: 0, credit: 125000, repaired: true, ledger: "Fake Landlord", state: sentT13 ? "sent" : "ready", userSet: true});
    if (t.k === 13) Object.assign(r, {ledger: "Interest Received", state: "ready", userSet: true, splits: [{ledger: "Interest Received", amt: 450.25}]});
    rows.push(r);
  });
  checkBalances(rows, {opening, closing});
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "Sample Bank", acct: "9876543210", from: "2026-11-01", to: "2026-11-30", n: rows.length, fileName: "nov-statement.pdf",
      opening, closing, method: "PDF without headings", badRows: rows.filter(r => r.balOk === false).length}], cur: "s1", rows, rules: [], wrules: [],
    ledgers: {list: [{name: "Sample Bank", group: "Bank Accounts"}, {name: "Sales Party", group: "Sundry Debtors"}, {name: "Demo Customer", group: "Sundry Debtors"}], importedAt: new Date().toISOString()},
    newLed: [], keys: {}, books: {}, filter: "review", grouped: false, showSettings: false, q: "", limit: 100, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(),
    undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  await BankDB.set("keys:" + c.id, {});
  render();
  return rows.filter(r => r.balOk === false).map(r => r.id);
}"""
AFTER = r"""() => {
  const rows = B().rows, st = curStmt(), by = id => rows.find(r => r.id === id) || {};
  const chk = checkBalances(rows.map(r => Object.assign({}, r)), {opening: st.opening, closing: st.closing});
  return {n: rows.length, rows: rows.map(r => [r.date, r.debit, r.credit, r.balance]), held: rows.filter(r => r.balOk === false).map(r => r.id), bad: chk.bad, sumOk: chk.summaryOk,
    t3: (({debit, credit, ledger, vtype, state, userSet, note, repaired, narr, amtFix}) => ({debit, credit, ledger, vtype, state, userSet, note, repaired: !!repaired, narr, amtFix: amtFix ? [amtFix.from, amtFix.to, amtFix.side] : null}))(by("s1-2")),
    t12: (({ledger, state, splits}) => ({ledger, state, splits}))(by("s1-11")), t13: (({debit, credit, state, ledger, vtype, userSet, tallyDiff}) => ({debit, credit, state, ledger, vtype, userSet: !!userSet, tallyDiff: tallyDiff ? [tallyDiff.debit, tallyDiff.credit] : null}))(by("s1-12")),
    flags: [...document.querySelectorAll('[data-amt-fix], [data-tally-diff]')].map(e => e.innerText), tdiff: (document.querySelector('[data-bank-tallydiff]') || {}).innerText || "",
    t14: (({state, splits}) => ({state, splits}))(by("s1-13")),
    added: rows.filter(r => !/^s1-\d+$/.test(r.id)).map(r => ({id: r.id, date: r.date, credit: r.credit, state: r.state, dec: !!r.dec, fp: r.fp})),
    ids: new Set(rows.map(r => r.id)).size, toasts: window.__toasts.slice(), stBad: st.badRows, stN: st.n};
}"""
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
HOOK = "() => { window.__toasts = []; if (!window.__hooked){ window.__hooked = 1; const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); }; } }"
want = [[t["date"], t["debit"], t["credit"], t["balance"]] for t in TRUTH]
totDr, totCr = round(sum(t["debit"] for t in TRUTH), 2), round(sum(t["credit"] for t in TRUTH), 2)

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(800)
    E = pg.evaluate
    b64 = base64.b64encode(PDF).decode()
    print("1. the PDF, newest first, \"+\" deposits")
    r = dict({"same": False, "bad": -1, "repaired": -1, "sumOk": None, "totDr": 0, "totCr": 0, "opening": None, "closing": None, "plusInNarr": -1}, **E(READ, [b64, TRUTH, OPENING, CLOSING]))
    ok(r["n"] == 15, "every line is read: %d of 15 (%s; readers %s)" % (r["n"], r["method"], r["tried"]))
    ok(r["same"], "each in date order with its own amount and side (%s)" % ("" if r["same"] else json.dumps(r["got"])))
    ok(r["bad"] == 0, "0 lines held (%d)" % r["bad"])
    ok(r["repaired"] == 0, "no amount worked out from the balance change, so no ≈ (%d)" % r["repaired"])
    ok(r["sumOk"] is True and abs(r["totDr"] - totDr) < 0.005 and abs(r["totCr"] - totCr) < 0.005 and r["opening"] == OPENING and r["closing"] == CLOSING,
       "the totals agree with the opening and closing (Dr %s / %s, Cr %s / %s, opening %s, closing %s)" % (r["totDr"], totDr, r["totCr"], totCr, r["opening"], r["closing"]))
    ok(r["plusInNarr"] == 0 and "FAKE CUSTOMER" in r["narr3"] and "+91 98100 12345" in r["narr3"], "no \"+12,000.00\" left in a narration; the line's own words kept, its \"+91\" phone too (%s)" % r["narr3"])
    print("2. a sheet without headings; an Amount column; what a \"+\" makes money")
    s = E(SHEET, [TRUTH])
    ok(s["same"] and s["bad"] == 0, "the sheet's lines, newest first with \"+\" deposits: all %d read in date order, 0 held (%s)" % (s["n"], s["bad"]))
    ok(s["amt"] == [[0, 500, True], [200, 0, True]], "\"+500.00\" in an Amount column is a deposit, \"-200.00\" a withdrawal, each stated (%s)" % s["amt"])
    ok(s["money"] == [True, True, True, False, False, False, False], "a \"+\" amount with paise is money; \"+91\", phone numbers and \"+12000\" are not (%s)" % s["money"])
    ok(s["amounts"] == [12000, None, None, 12000, -12], "bankAmount: \"+12,000.00\" is 12,000; a \"+91\" phone number is no amount (%s)" % s["amounts"])
    for sent in (False, True):
        print("3%s. a statement read by the old reader, read again (Free)%s" % ("b" if sent else "a", ": its wrong line already in Tally" if sent else ""))
        E(HOOK)
        held = E(SETUP, [TRUTH, OPENING, CLOSING, sent]); pg.wait_for_timeout(600)
        ok(len(held) == 4, "as kept by the old reader: 13 lines, %d held (%s)" % (len(held), held))
        E("() => { S.files['st:s1'] = window.__pdf; fixBreaks(null); }")
        pg.wait_for_function("() => !B().busy && window.__toasts.length", timeout=30000); pg.wait_for_timeout(300)
        a = E(AFTER)
        ok(a["n"] == 15 and a["ids"] == 15, "the 2 lines left out are put back: %d lines, ids of their own" % a["n"])
        ok(sorted(x["credit"] for x in a["added"]) == [8000, 60000] and all(x["state"] == "attention" and x["dec"] and x["fp"] for x in a["added"]),
           "the deposits of 8,000 and 60,000, each to be decided, read (%s)" % a["added"])
        ok(a["t3"]["credit"] == 12000 and a["t3"]["debit"] == 0 and not a["t3"]["repaired"] and "+12,000.00" not in a["t3"]["narr"],
           "the deposit with the amount of the line above it is corrected to 12,000, without ≈ or the amount in its narration (%s)" % a["t3"])
        ok(a["t3"]["ledger"] == "Sales Party" and a["t3"]["vtype"] == "Receipt" and a["t3"]["state"] == "suggested" and a["t3"]["note"] == "seen by CA" and a["t3"]["amtFix"] == [2500, 12000, False],
           "its amount changed, so it goes back to review: ledger and type kept as a suggestion, note kept, the correction kept on it (%s)" % a["t3"])
        ok(any("Amount corrected from" in f and "2,500.00" in f and "12,000.00" in f for f in a["flags"]), "the line says it: %s" % a["flags"])
        ok(a["t12"]["ledger"] == "Demo Customer" and a["t12"]["state"] == "ready" and len(a["t12"]["splits"]) == 2 and a["t14"]["state"] == "ready" and len(a["t14"]["splits"]) == 1,
           "the other lines' decisions and splits are kept (%s %s)" % (a["t12"], a["t14"]))
        if not sent:
            ok(a["rows"] == want, "every line now as printed (%s)" % ("" if a["rows"] == want else json.dumps(a["rows"])))
            ok(a["held"] == [] and a["bad"] == 0 and a["stBad"] == 0 and a["sumOk"] is True, "0 held, the totals agreeing (%s, %s)" % (a["held"], a["sumOk"]))
            ok(a["t13"] == {"debit": 75000, "credit": 0, "state": "suggested", "ledger": "Fake Landlord", "vtype": "Payment", "userSet": False, "tallyDiff": None},
               "the withdrawal shown as a deposit is a withdrawal again: back to review, a Payment, its ledger only a suggestion (%s)" % a["t13"])
            ok(any("2 lines added and 2 amounts corrected" in t and "Every line now fits" in t and "2 lines went back to review" in t and "side" in t for t in a["toasts"]), "said plainly: %s" % a["toasts"])
        else:
            ok(a["t13"]["debit"] == 0 and a["t13"]["credit"] == 125000 and a["t13"]["state"] == "sent" and a["t13"]["tallyDiff"] == [75000, 0], "the line already in Tally is not changed; the statement's amount is kept beside it (%s)" % a["t13"])
            ok(a["held"] == ["s1-12"] and a["stBad"] == 1, "only it is still held (%s)" % a["held"])
            ok(any("already in Tally" in t and "left as it is" in t and "check it in Tally" in t for t in a["toasts"]), "and the words say so: %s" % a["toasts"])
            ok("in Tally with a different amount" in a["tdiff"] and "125,000.00" in a["tdiff"].replace("1,25,000.00", "125,000.00") and "75,000.00" in a["tdiff"],
               "listed where it is seen, with both amounts: %s" % a["tdiff"][:200].replace("\n", " "))
            E("() => { document.querySelector('[data-tally-diff-row] button').click(); }"); pg.wait_for_timeout(600)
            ok(E("B().rows.filter(r => r.balOk === false).length") == 0 and E("curStmt().badRows") == 0 and not E("!!document.querySelector('[data-bank-tallydiff]')"), "OK, noted: it no longer holds the statement, the list goes")
    print("3c. a day that returns to the same balance")
    rc = E("""() => { const L = (d, c, b, id) => ({id, fp: id, date: "2026-11-07", debit: d, credit: c, balance: b, narr: "UPI/SAMPLE " + id, state: "attention"});
      // 1,000: +500, -500, +500, -500, +200; the old reading left out the first -500
      const truth = [L(0, 500, 1500, "t1"), L(500, 0, 1000, "t2"), L(0, 500, 1500, "t3"), L(500, 0, 1000, "t4"), L(0, 200, 1200, "t5")];
      const stored = [truth[0], truth[2], truth[3], truth[4]].map(r => Object.assign({}, r)); checkBalances(stored, {opening: 1000});
      const m = bankReconcile(stored, truth.map(r => Object.assign({}, r, {id: undefined, fp: undefined})), "a1", {}, 1000);
      return {n: m.rows.length, added: m.added.map(r => [r.debit, r.balance]), at: m.rows.map(r => r.balance), fix: m.fix.length}; }""")
    ok(rc == {"n": 5, "added": [[500, 1000]], "at": [1500, 1000, 1500, 1000, 1200], "fix": 0}, "the line left out is put back in its place, no line twice (%s)" % rc)
    print("4. the file not on this computer")
    E(HOOK); E(SETUP, [TRUTH, OPENING, CLOSING, False]); pg.wait_for_timeout(400)
    E("() => { delete S.files['st:s1']; fixBreaks(null); }"); pg.wait_for_timeout(800)
    t = E("window.__toasts.slice()"); n = E("B().rows.length")
    ok(n == 13 and any("not on this computer" in x and "nov-statement.pdf" in x and "nothing is changed" in x for x in t), "it is asked for, nothing changed (%d lines; %s)" % (n, t))
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
