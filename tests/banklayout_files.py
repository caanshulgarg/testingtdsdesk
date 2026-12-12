"""Made-up bank statements in an odd layout, for tests/run_bank_layout_learn.py (reportlab; nothing from a real statement).

The layout: Posted | Particulars | Running Total | Paid Out | Paid In. The balance is printed BEFORE the amounts, and no
heading says "Date" or "Balance", so FinCom's heading reader finds no headings and its heading-free reader (which takes
the right-most amount on a line for the balance) cannot make the balances tie. Some narrations wrap onto a second line.
The heading is printed again at the top of each page."""
import io, datetime
from reportlab.pdfgen import canvas

W, H = 595, 842
# x of each column: text columns by their left edge, amount columns by their right edge (amounts are right-aligned)
X_DATE, X_NARR, R_BAL, R_OUT, R_IN = 40, 112, 372, 462, 552
BANK = "Lotus Valley Co-operative Bank"


def inr(v):
    s = "%.2f" % v; whole, dec = s.split(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]; parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts) + "," + tail
    return whole + "." + dec


def rows(n, seed, start, opening):
    out, bal, d = [], opening, start
    for i in range(n):
        k = i * 7 + seed
        credit = k % 5 == 2
        amt = float([18500, 7250.5, 42000][k % 3]) if credit else float(450 + (k * 2711) % 9300) + (0.75 if k % 4 == 1 else 0)
        if not credit and amt >= bal: amt = round(bal / 3, 2)
        bal = round(bal + amt if credit else bal - amt, 2)
        narr = ["NEFT/%09d/Sample Traders %d" % (7100000 + k * 31, k % 9)] if credit else ["UPI/%010d/Shop %d" % (500000000 + k * 13, k % 11)]
        if k % 3 == 0: narr.append("Bill ref %d" % (k * 17))
        out.append({"date": d, "cd": "CR" if credit else "DR", "amt": amt, "bal": bal, "narr": narr})
        if i % 2 == 1: d += datetime.timedelta(days=1)
    return out


def pdf(rs, opening, acct, period):
    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=(W, H)); c.setTitle("Statement")
    def txt(x, y, s, size=9, bold=False): c.setFont("Helvetica-Bold" if bold else "Helvetica", size); c.drawString(x, y, s)
    def rtxt(xr, y, s, size=9): c.setFont("Helvetica", size); c.drawRightString(xr, y, s)
    def heading(y):
        for x, s in [(X_DATE, "Posted"), (X_NARR, "Particulars")]: txt(x, y, s, 9, True)
        for xr, s in [(R_BAL, "Running Total"), (R_OUT, "Paid Out"), (R_IN, "Paid In")]: c.setFont("Helvetica-Bold", 9); c.drawRightString(xr, y, s)
        c.line(36, y - 5, W - 36, y - 5)
    txt(40, 800, BANK, 14, True)
    txt(40, 780, "Account No: %s" % acct); txt(40, 767, "Customer: Sample Works Pvt Ltd")
    txt(40, 754, "Period: %s" % period); txt(40, 741, "Opening balance: %s" % inr(opening))
    heading(712)
    Y, page = 692, 1
    for r in rs:
        need = 14 * len(r["narr"]) + 6
        if Y - need < 60:
            txt(40, 36, "Page %d" % page); c.showPage(); page += 1
            heading(800); Y = 780
        txt(X_DATE, Y, r["date"].strftime("%d-%m-%Y"))
        for k, s in enumerate(r["narr"]): txt(X_NARR, Y - 11 * k, s)
        rtxt(R_BAL, Y, inr(r["bal"]))
        rtxt(R_OUT if r["cd"] == "DR" else R_IN, Y, inr(r["amt"]))
        Y -= 11 * len(r["narr"]) + 9
    txt(40, Y - 20, "Closing balance: %s" % inr(rs[-1]["bal"]))
    txt(40, 36, "Page %d" % page)
    c.save(); return buf.getvalue()


def make():
    """-> [(name, bytes, rows, opening)] three statements of the same layout, one account, one after the other"""
    o1 = 125000.0
    r1 = rows(34, 1, datetime.date(2026, 9, 1), o1)
    o2 = r1[-1]["bal"]
    r2 = rows(30, 4, datetime.date(2026, 10, 1), o2)
    o3 = r2[-1]["bal"]
    r3 = rows(12, 9, datetime.date(2026, 11, 2), o3)
    return [("lotus-sep-2026.pdf", pdf(r1, o1, "300123456789", "01-09-2026 to 30-09-2026"), r1, o1),
            ("lotus-oct-2026.pdf", pdf(r2, o2, "300123456789", "01-10-2026 to 31-10-2026"), r2, o2),
            ("lotus-nov-2026.pdf", pdf(r3, o3, "300123456789", "01-11-2026 to 30-11-2026"), r3, o3)]
