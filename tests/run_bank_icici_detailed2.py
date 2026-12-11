"""python3 run_bank_icici_detailed2.py - owner, 11-Dec-2026: an ICICI "DETAILED STATEMENT" PDF (corporate net banking) failed
every time: 719 rows of ~950 read with no amount (worked out from the balances instead), the first row lost, and phantom rows.

The cause: in this variant the Available Balance (and often the Txn Posted Date) is printed top-aligned, about half a line
ABOVE the row line that holds the No., the Cr/Dr and the (smaller, lower) Transaction Amount. The heading-free reader grouped
the text into lines with one fixed tolerance, so the balance went on the value date's line without the amount, and a posted
date left on the row line made a second, phantom row of the amount. The fix is generic: the heading-free reader tries a few
line groupings and keeps the one whose running balance ties on the most rows (parseByLines, src/js/20-bank-statements.js).

Two MADE-UP statements (reportlab; nothing from a real statement):
  A. ICICI-style: No. | Transaction ID | Value Date | Txn Posted Date | ChequeNo. | Description | Cr/Dr | Transaction
     Amount(INR) | Available Balance(INR), headings split over lines ("Transactio"/"n ID", "Balance(INR"/")"), the balance
     top-aligned above the row line when it is wide, on it when narrow, the posted date above or on the row line, the amount
     smaller and lower, descriptions over 2-3 lines, about 3 pages of DR and CR rows;
  B. another layout: no serial numbers, separate Money Out / Money In columns, the balance bottom-aligned with the
     narration's second line, headings no reader knows by name (so the heading-free reader must do it).
Checked on the page's own reader (readStatement): every row read, row 1 too; every amount the printed one, none worked out
from the balances; DR/CR right; the running balance ties on every row; opening + credits - debits = the last balance; A's
bank and account from its heading; the narration in printed order.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_icici_detailed2.py"""
import os, io, base64, datetime, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = 8468
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def inr(v):
    s = "%.2f" % v; whole, dec = s.split("."); neg = whole.startswith("-"); whole = whole.lstrip("-")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]; parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts) + "," + tail
    return ("-" if neg else "") + whole + "." + dec

COMPANY, ACCT = "HERON FIELD SERVICES PRIVATE LIMITED", "445506078812"
PEOPLE = ["/AnilVermaKu", "/RituSharma", "/DeepakNairP", "/KavyaMenonS", "/RohanDasGu", "/IshaKapoorT"]
IFSCS = ["UCBA0000123", "HDFC0004567", "KKBK0007890", "PUNB0011100", "SBIN0022200"]

def rows_a(n=64):
    rows, bal, d = [], 1386000.55, datetime.date(2026, 8, 1)
    opening = bal
    for i in range(n):
        credit = i % 7 == 5 or i % 13 == 9
        amt = float([600000, 245000.5, 1200000][i % 3]) if credit else float(2000 + (i * 7919) % 61000) + (0.25 if i % 4 == 1 else 0)
        if not credit and amt >= bal: amt = round(bal / 4, 2)
        bal = round(bal + amt if credit else bal - amt, 2)
        if credit: desc = (["NEFT-HDFC%09d-HERON FIELD" % (i * 7331), "SERVICES PRIVATE LIMITE-", "ATTN PAYMENT -%011d-" % (i * 104729)], "top")
        elif i % 4 == 2: desc = (["INF/INFT/%012d/90012345" % (46250000000 + i), PEOPLE[i % 6] + "/Field Sep 2026 Payroll"], "split")
        else: desc = (["INF/NEFT/IN4262%010d/%s/759" % (i * 104729, IFSCS[i % 5]), "19756 /HFS Salary Sep 2026"] + (["/EXTRA%d" % i] if i % 3 == 0 else []), "name")
        rows.append({"no": i + 1, "id": "S%08d" % (47900000 + i * 977), "date": d, "cd": "CR" if credit else "DR", "amt": amt, "bal": bal,
                     "desc": desc[0], "kind": desc[1], "postedLow": i % 5 == 3})
        if i % 4 == 3: d += datetime.timedelta(days=1)
    return rows, opening

def pdf_a(rows):
    buf = io.BytesIO(); W, H = 920, 1320
    c = canvas.Canvas(buf, pagesize=(W, H)); c.setTitle("Detailed statement")
    def txt(x, y, s, size=12): c.setFont("Helvetica", size); c.drawString(x, y, s)
    def rtxt(xr, y, s, size=12): c.setFont("Helvetica", size); c.drawRightString(xr, y, s)
    c.setFont("Helvetica-Bold", 15); c.drawString(366, 1199.4, "DETAILED STATEMENT")
    txt(204.9, 1093.5, "Transactions List -"); txt(313, 1093.5, "-%s (INR) - %s" % (COMPANY, ACCT))
    for x, s in [(8, "No."), (37.6, "Transactio"), (105.8, "Value Date"), (199.1, "Txn Posted Date"), (337.2, "ChequeNo."), (518.2, "Description"), (695.3, "Cr/Dr"), (745.3, "Transaction"), (841.9, "Available")]: txt(x, 1072.6, s, 11)
    for x, s in [(58.2, "n ID"), (738.9, "Amount(INR)"), (822.4, "Balance(INR")]: txt(x, 1057.5, s, 11)
    txt(894.7, 1042.4, ")", 11)
    Y = 995.1
    for r in rows:
        tall = len(r["desc"]) > 2 or r["kind"] == "top"
        if Y - (21 if tall else 14) < 40: c.showPage(); Y = 1275.1
        b = inr(r["bal"]); up = 7 if len(b) >= 12 else 0           # a wide balance is top-aligned, above the row line
        dt = r["date"].strftime("%d/%m/%Y"); posted = dt + " 05:%02d:%02d PM" % (r["no"] % 60, (r["no"] * 7) % 60)
        rtxt(899, Y + up, b)                                        # (in the text before the row's No., as printed)
        rtxt(28.5, Y, str(r["no"])); txt(39.8, Y + 7, r["id"]); txt(109, Y + 7, dt); txt(184.3, Y if r["postedLow"] else Y + 7, posted); txt(369.5, Y, "-")
        ds = r["desc"]
        if r["kind"] == "top": [txt(417, Y + 14 - 14 * k, s) for k, s in enumerate(ds)]
        elif r["kind"] == "split": txt(417, Y + 7, ds[0]); txt(417, Y - 7, ds[1])
        else:
            txt(417, Y + 14, ds[0]); txt(417, Y, ds[1]); txt(610.4, Y, PEOPLE[r["no"] % 6])
            if len(ds) > 2: txt(417, Y - 14, ds[2])
        txt(704.3, Y + 0.7, r["cd"], 10); rtxt(819, Y + 0.7, inr(r["amt"]), 10)
        Y -= 62 if tall else 55
    c.save(); return buf.getvalue()

def narr_a(r):
    ds = r["desc"]
    return " ".join(ds) if r["kind"] != "name" else " ".join([ds[0], ds[1], PEOPLE[r["no"] % 6]] + ds[2:])

def rows_b(n=44):
    rows, bal, d = [], 52000.0, datetime.date(2026, 9, 1)
    opening = bal
    for i in range(n):
        credit = i % 5 == 2
        amt = float([45000, 12500.75, 80000][i % 3]) if credit else float(300 + (i * 3571) % 9000) + 0.5 * (i % 2)
        if not credit and amt >= bal: amt = round(bal / 3, 2)
        bal = round(bal + amt if credit else bal - amt, 2)
        rows.append({"date": d, "cd": "CR" if credit else "DR", "amt": amt, "bal": bal,
                     "desc": ["UPI/%010d/Payment to" % (812000000 + i * 37), "vendor %d store" % (i + 3)]})
        if i % 3 == 2: d += datetime.timedelta(days=1)
    return rows, opening

def pdf_b(rows):
    buf = io.BytesIO(); W, H = 640, 820
    c = canvas.Canvas(buf, pagesize=(W, H))
    def txt(x, y, s, size=9): c.setFont("Helvetica", size); c.drawString(x, y, s)
    def rtxt(xr, y, s, size=9): c.setFont("Helvetica", size); c.drawRightString(xr, y, s)
    txt(40, 780, "Statement of account", 13); txt(40, 760, "Account No: 778899001122"); txt(40, 748, "Period: 01-Sep-2026 to 30-Sep-2026")
    for x, s in [(40, "On"), (120, "Txn Details"), (420, "Money Out"), (500, "Money In"), (570, "Running Total")]: txt(x, 725, s)
    Y = 705
    for r in rows:
        if Y < 50: c.showPage(); Y = 780
        txt(40, Y, r["date"].strftime("%d-%b-%Y")); txt(120, Y, r["desc"][0]); txt(120, Y - 10, r["desc"][1])
        rtxt(475 if r["cd"] == "DR" else 550, Y, inr(r["amt"]))
        rtxt(630, Y - 10, inr(r["bal"]))                            # bottom-aligned with the narration's last line
        Y -= 26
    c.save(); return buf.getvalue()

JS = """async ([b64, name]) => { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
  const r = await readStatement(new File([bin], name, {type: 'application/pdf'}));
  const rows = r.rows.map(x => Object.assign({}, x)), meta = Object.assign({}, r.meta), chk = checkBalances(rows, meta);
  return {method: r.method, meta, chk, rows: rows.map(x => ({date: x.date, debit: x.debit, credit: x.credit, balance: x.balance, ok: x.balOk, narr: x.narr, rep: !!x.repaired, noAmt: !!x.noAmt}))}; }"""

def check(label, res, rows, opening, narr):
    got, meta, chk = res["rows"], res["meta"], res["chk"]
    print("%s read by: %s; %d rows; meta %s" % (label, res["method"], len(got), meta))
    ok(len(got) == len(rows), "%s: every row is read, the first too: %d of %d" % (label, len(got), len(rows)))
    ok(not any(g["rep"] or g["noAmt"] for g in got), "%s: no amount worked out from the balances (%d)" % (label, sum(1 for g in got if g["rep"] or g["noAmt"])))
    same = [i for i, (g, r) in enumerate(zip(got, rows)) if g["date"] == r["date"].isoformat() and abs(g["balance"] - r["bal"]) < 0.01
            and abs((g["credit"] if r["cd"] == "CR" else g["debit"]) - r["amt"]) < 0.01 and not (g["debit"] if r["cd"] == "CR" else g["credit"])]
    ok(len(same) == len(rows), "%s: each row's date, DR/CR, printed amount and balance (%d of %d; first wrong: %s)" % (label, len(same), len(rows), next((i + 1 for i in range(len(rows)) if i not in same), None)))
    ok(chk["bad"] == 0 and all(g["ok"] for g in got), "%s: the running balance ties on every row (%d do not)" % (label, chk["bad"]))
    cr, dr = sum(g["credit"] for g in got), sum(g["debit"] for g in got)
    ok(got and abs(opening + cr - dr - got[-1]["balance"]) < 0.01 and abs(got[-1]["balance"] - rows[-1]["bal"]) < 0.01,
       "%s: opening %s + credits %s - debits %s = the last balance %s" % (label, inr(opening), inr(cr), inr(dr), inr(rows[-1]["bal"])))
    ok(sum(1 for g in got if g["credit"]) == sum(1 for r in rows if r["cd"] == "CR"), "%s: %d credits, %d debits" % (label, sum(1 for r in rows if r["cd"] == "CR"), sum(1 for r in rows if r["cd"] == "DR")))
    # (a word wrapped at the cell's edge, "...759" / "19756", may be joined with or without a space)
    bad = [i + 1 for i, (g, r) in enumerate(zip(got, rows)) if g["narr"].replace(" ", "") != narr(r).replace(" ", "")]
    ok(not bad, "%s: the narration as printed, in order (wrong: %s; e.g. %r)" % (label, bad[:5], got[bad[0] - 1]["narr"] if bad else ""))
    return meta

RA, OA = rows_a(); RB, OB = rows_b()
with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })")
    print("A. ICICI-style DETAILED STATEMENT (balance above the row line, split headings)")
    ra = pg.evaluate(JS, [base64.b64encode(pdf_a(RA)).decode(), "detailed-statement.pdf"])
    meta = check("A", ra, RA, OA, narr_a)
    ok(meta.get("bank") == "ICICI Bank" and meta.get("acct") == ACCT, "A: the bank and account from the heading (%s, %s)" % (meta.get("bank"), meta.get("acct")))
    print("B. another layout (no serial numbers, Money Out / Money In, balance bottom-aligned)")
    rb = pg.evaluate(JS, [base64.b64encode(pdf_b(RB)).decode(), "statement.pdf"])
    meta = check("B", rb, RB, OB, lambda r: " ".join(r["desc"]))
    ok(meta.get("acct") == "778899001122", "B: the account number (%s)" % meta.get("acct"))
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
