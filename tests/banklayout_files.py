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


def day_end(n=24, start=datetime.date(2026, 12, 1), opening=80000.0):
    """A statement with the usual headings (Date | Narration | Withdrawal | Deposit | Balance) that prints the balance
    only on the last line of each day -> (bytes, rows): rows with "bal" None on the other lines"""
    rs, bal, d = [], opening, start
    for i in range(n):
        credit = i % 4 == 3
        amt = float(15000 + i * 10) if credit else float(300 + (i * 977) % 4100) + 0.25 * (i % 3)
        bal = round(bal + amt if credit else bal - amt, 2)
        last = i % 3 == 2 or i == n - 1
        rs.append({"date": d, "cd": "CR" if credit else "DR", "amt": amt, "bal": bal if last else None, "narr": ["NEFT/%08d/Vendor %d" % (3300000 + i * 7, i % 6)]})
        if last: d += datetime.timedelta(days=1)
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H))
    def txt(x, y, s, size=9, bold=False): c.setFont("Helvetica-Bold" if bold else "Helvetica", size); c.drawString(x, y, s)
    def rtxt(xr, y, s, size=9): c.setFont("Helvetica", size); c.drawRightString(xr, y, s)
    txt(40, 800, "Statement of account", 13, True); txt(40, 782, "Account No: 900011112222"); txt(40, 769, "Opening Balance: %s" % inr(opening))
    for x, s in [(40, "Date"), (112, "Narration")]: txt(x, 745, s, 9, True)
    for xr, s in [(400, "Withdrawal"), (470, "Deposit"), (552, "Balance")]: c.setFont("Helvetica-Bold", 9); c.drawRightString(xr, 745, s)
    Y = 725
    for r in rs:
        txt(40, Y, r["date"].strftime("%d/%m/%Y")); txt(112, Y, r["narr"][0])
        rtxt(400 if r["cd"] == "DR" else 470, Y, inr(r["amt"]))
        if r["bal"] is not None: rtxt(552, Y, inr(r["bal"]))
        Y -= 18
    c.save(); return buf.getvalue(), rs


def invoice():
    """A made-up tax invoice (not a statement): dated, with amounts"""
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H))
    c.setFont("Helvetica-Bold", 14); c.drawString(40, 800, "TAX INVOICE")
    c.setFont("Helvetica", 9)
    for i, s in enumerate(["ZZ Sample Supplies Pvt Ltd", "GSTIN: 09ZZZZZ1234Z1Z5", "Invoice No: ZZ/2026/118", "Invoice Date: 05/12/2026", "Bill to: Sample Works Pvt Ltd"]): c.drawString(40, 780 - 13 * i, s)
    for x, s in [(40, "Date"), (120, "Item"), (380, "Qty"), (450, "Rate"), (530, "Amount")]: c.drawString(x, 690, s)
    for i in range(6):
        y = 670 - 18 * i
        c.drawString(40, y, "05/12/2026"); c.drawString(120, y, "Item %d" % (i + 1)); c.drawRightString(400, y, str(i + 2))
        c.drawRightString(480, y, "%.2f" % (150 + i * 25)); c.drawRightString(560, y, inr((i + 2) * (150 + i * 25)))
    c.drawString(380, 540, "Total"); c.drawRightString(560, 540, inr(sum((i + 2) * (150 + i * 25) for i in range(6))))
    c.save(); return buf.getvalue()


def scanned():
    """The first statement as a scanned page: a picture only, no text"""
    from PIL import Image, ImageDraw
    img = Image.new("RGB", (1190, 1684), "white"); g = ImageDraw.Draw(img)
    g.text((80, 80), "Lotus Valley Co-operative Bank", fill="black")
    y = 300
    for r in rows(10, 2, datetime.date(2026, 9, 1), 50000.0):
        g.text((80, y), r["date"].strftime("%d-%m-%Y") + "    " + r["narr"][0] + "    " + inr(r["bal"]) + "    " + inr(r["amt"]), fill="black"); y += 40
    pb = io.BytesIO(); img.save(pb, "PNG"); pb.seek(0)
    from reportlab.lib.utils import ImageReader
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H)); c.drawImage(ImageReader(pb), 0, 0, W, H); c.save(); return buf.getvalue()


def private_page():
    """Page text with a made-up name and account number just above the column headings (for learn())"""
    it = lambda s, x, y, w: {"s": s, "x": x, "y": y, "w": w, "h": 9}
    return [{"w": W, "items": [it("ZZ Kumar Traders", 40, 735, 80), it("A/c 300123456789", 300, 735, 80), it("Posted", 40, 712, 30), it("Particulars", 112, 712, 48),
            it("Running Total", 312, 712, 60), it("Paid Out", 422, 712, 40), it("Paid In", 520, 712, 32), it("Kumar", 112, 722, 30),
            it("01-09-2026", 40, 692, 45), it("UPI/0500000013/Shop 1", 112, 692, 100), it("1,21,838.25", 322, 692, 50), it("3,161.75", 422, 692, 40)]}]
