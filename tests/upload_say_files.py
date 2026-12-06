"""Made-up files for tests/run_upload_say.py (never a real document): bank statements of made-up banks and accounts, and
files that are not bank statements (a scanned registry copy, a sale deed, an invoice, a GST return, a Form 26AS, sheets
that are not statements, a password-protected PDF, broken and unsupported files). make(dir) writes them all and returns
{name: path}; make_more(dir) the files of tests/run_upload_say2.py. Needs reportlab, pillow and openpyxl (tests/requirements.txt)."""
import os, io, datetime, zipfile, random
from reportlab.pdfgen import canvas
from reportlab.lib.utils import ImageReader
from PIL import Image, ImageDraw, ImageFont

CLIENT = "Sample Works Pvt Ltd"


def inr(v):
    s = "%.2f" % v; whole, dec = s.split("."); neg = whole.startswith("-"); whole = whole.lstrip("-")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]; parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts) + "," + tail
    return ("-" if neg else "") + whole + "." + dec


def stmt_rows(n=12, start=datetime.date(2026, 10, 1), opening=100000.0, seed=1):
    rnd, rows, bal, d = random.Random(seed), [], opening, start
    for i in range(n):
        cr = i % 4 == 1
        amt = float(rnd.randrange(500, 9000)) + (0.5 if i % 3 == 0 else 0)
        bal = round(bal + amt if cr else bal - amt, 2)
        rows.append({"date": d, "narr": ("NEFT CR MADEUP BUYER %d" % i) if cr else ("UPI/DR/%06d/MADEUP SHOP %d" % (400000 + i, i)), "dr": 0 if cr else amt, "cr": amt if cr else 0, "bal": bal})
        d += datetime.timedelta(days=2)
    return rows


def statement_pdf(bank, ifsc, acct, holder=CLIENT, rows=None, title="STATEMENT OF ACCOUNT", kind="", password=None):
    """A text PDF laid out as net banking prints a savings account statement: the heading, then Date | Narration |
    Withdrawal | Deposit | Balance."""
    rows = rows if rows is not None else stmt_rows()
    buf = io.BytesIO(); W, H = 842, 1190
    kw = {"pagesize": (W, H)}
    if password:
        from reportlab.lib import pdfencrypt
        kw["encrypt"] = pdfencrypt.StandardEncryption(password, canPrint=1)
    c = canvas.Canvas(buf, **kw)
    c.setFont("Helvetica-Bold", 16); c.drawString(40, H - 50, bank.upper())
    c.setFont("Helvetica", 11)
    y = H - 80
    opening = rows[0]["bal"] + rows[0]["dr"] - rows[0]["cr"] if rows else 0
    for s in [title + (" - " + kind if kind else ""), "Name : " + holder, "Account No : " + acct, "IFSC : " + ifsc,
              "Statement period : From %s To %s" % (rows[0]["date"].strftime("%d/%m/%Y"), rows[-1]["date"].strftime("%d/%m/%Y")) if rows else "",
              "Opening Balance : " + inr(opening)]:
        c.drawString(40, y, s); y -= 18
    y -= 10
    c.setFont("Helvetica-Bold", 11)
    for x, s in [(40, "Date"), (120, "Narration"), (500, "Withdrawal"), (610, "Deposit"), (720, "Balance")]: c.drawString(x, y, s)
    c.setFont("Helvetica", 10); y -= 22
    for r in rows:
        if y < 60: c.showPage(); c.setFont("Helvetica", 10); y = H - 60
        c.drawString(40, y, r["date"].strftime("%d/%m/%Y")); c.drawString(120, y, r["narr"])
        if r["dr"]: c.drawRightString(570, y, inr(r["dr"]))
        if r["cr"]: c.drawRightString(680, y, inr(r["cr"]))
        c.drawRightString(800, y, inr(r["bal"])); y -= 18
    if rows: c.drawString(40, y - 10, "Closing Balance : " + inr(rows[-1]["bal"]))
    c.save(); return buf.getvalue()


def text_pdf(lines, pages=1):
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(595, 842))
    for p in range(pages):
        y = 800
        for s in lines:
            c.setFont("Helvetica-Bold" if s.isupper() else "Helvetica", 11); c.drawString(50, y, s); y -= 20
        c.showPage()
    c.save(); return buf.getvalue()


def page_image(lines, w=1240, h=1754, stamp=True):
    """A page of a scanned document: dark text on off-white, a stamp box, a little noise (a photo of paper)."""
    im = Image.new("RGB", (w, h), (246, 243, 236)); g = ImageDraw.Draw(im)
    try: f = ImageFont.truetype("DejaVuSans.ttf", 30)
    except Exception: f = ImageFont.load_default()
    y = 120
    for s in lines: g.text((110, y), s, fill=(40, 38, 35), font=f); y += 54
    if stamp: g.rectangle((820, 1350, 1150, 1580), outline=(90, 60, 140), width=6); g.text((850, 1440), "SUB-REGISTRAR", fill=(90, 60, 140), font=f)
    rnd = random.Random(7)
    for _ in range(1500): x, yy = rnd.randrange(w), rnd.randrange(h); g.point((x, yy), fill=(200, 196, 188))
    return im


def jpg_bytes(im, q=70):
    b = io.BytesIO(); im.save(b, "JPEG", quality=q); return b.getvalue()


def image_pdf(images):
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(595, 842))
    for im in images:
        c.drawImage(ImageReader(io.BytesIO(jpg_bytes(im))), 0, 0, 595, 842); c.showPage()
    c.save(); return buf.getvalue()


REGISTRY = ["REGISTRATION OF SALE DEED", "Document No. 4521 of 2026, Book I", "Sub-Registrar Office, Sample Nagar",
            "Seller: Made-up Person One", "Buyer: Made-up Person Two", "Property: Plot No. 12, Sample Colony",
            "Consideration Rs. 45,00,000.00", "Stamp duty Rs. 3,15,000.00", "Registration fee Rs. 45,000.00",
            "Presented on 12-03-2026 at 11:20", "Signature of the Sub-Registrar"]

SALE_DEED = ["SALE DEED", "This deed of sale is made on 12-03-2026 at Sample Nagar between", "Made-up Person One (the Seller) and Made-up Person Two (the Buyer).",
             "The Seller sells Plot No. 12, Sample Colony, for a consideration of Rs. 45,00,000.00", "received as follows:",
             "10-02-2026   Advance by cheque no. 000123          5,00,000.00", "12-03-2026   Balance by RTGS                       40,00,000.00",
             "Stamp duty paid on 11-03-2026                       3,15,000.00", "Registration fee paid on 12-03-2026                  45,000.00",
             "In witness whereof the parties have signed this deed."]

LETTER = ["To whom it may concern", "This is to say that the office of Sample Works Pvt Ltd has moved", "to the new building at Sample Colony.",
          "Please write to us at the new address.", "With regards", "Made-up Person"]

INVOICE = ["TAX INVOICE", "Made-up Supplies Pvt Ltd   GSTIN 09ZZZPS1234Z1Z5", "Invoice No. MS/2026/118   Invoice Date 14-10-2026",
           "Bill to: Sample Works Pvt Ltd   GSTIN 09ZZZPX1234Z1Z5", "Description            HSN     Qty   Rate      Taxable value",
           "Printer paper A4       4802    20    250.00    5,000.00", "CGST 9%                                           450.00",
           "SGST 9%                                           450.00", "Total invoice value                             5,900.00"]

GSTR3B = ["FORM GSTR-3B", "[See rule 61(5)]", "Year 2026-27   Period October", "GSTIN of the supplier 09ZZZPX1234Z1Z5",
          "Legal name of the registered person Sample Works Pvt Ltd", "3.1 Details of Outward Supplies and inward supplies liable to reverse charge",
          "(a) Outward taxable supplies   1,25,000.00   IGST 0.00   CGST 11,250.00   SGST 11,250.00", "4. Eligible ITC   CGST 4,500.00   SGST 4,500.00",
          "Date of ARN 20-11-2026"]

F26AS = ["FORM 26AS", "Annual Tax Statement", "PAN ZZZPX1234Z   Assessment Year 2027-28", "PART-I - Details of Tax Deducted at Source",
         "Sr  Section  Transaction Date   Status  Date of Booking   Amount Paid   Tax Deducted   TDS Deposited",
         "1   194C     15-Apr-2026        F       30-Jun-2026        50,000.00     500.00         500.00",
         "2   194J     10-May-2026        F       31-Jul-2026        80,000.00     8,000.00       8,000.00",
         "3   194C     20-Jun-2026        F       31-Jul-2026        40,000.00     400.00         400.00"]

CARD = [r for r in stmt_rows(8, seed=5)]


def xlsx(rows):
    from openpyxl import Workbook
    wb = Workbook(); ws = wb.active
    for r in rows: ws.append(r)
    b = io.BytesIO(); wb.save(b); return b.getvalue()


def make(d):
    os.makedirs(d, exist_ok=True)
    out = {}
    def put(name, data):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p
    reg_pages = [page_image(REGISTRY if i == 0 else ["Page %d of 12" % (i + 1), "Schedule of the property", "Boundaries: North - road; South - Plot 13", "Witness: Made-up Person Three"]) for i in range(12)]
    put("registry-copy.pdf", image_pdf(reg_pages[:1]))
    put("registry-copy-12-pages.pdf", image_pdf(reg_pages))
    put("registry-photo.jpg", jpg_bytes(reg_pages[0]))
    put("sale-deed.pdf", text_pdf(SALE_DEED))
    put("office-letter.pdf", text_pdf(LETTER))
    put("invoice-118.pdf", text_pdf(INVOICE))
    put("gstr3b-oct.pdf", text_pdf(GSTR3B))
    put("form-26as.pdf", text_pdf(F26AS))
    put("ledger-export.xlsx", xlsx([["Sample Works Pvt Ltd"], ["Ledger: Made-up Supplies Pvt Ltd"], ["Date", "Particulars", "Vch Type", "Vch No.", "Debit", "Credit"],
                                    ["01-10-2026", "Purchase", "Purchase", "12", "", "5900"], ["14-10-2026", "HDFC Bank", "Payment", "7", "5900", ""], ["", "Closing Balance", "", "", "", "0"]]))
    put("salary-sheet.xlsx", xlsx([["Salary for October 2026"], ["Employee", "Basic", "HRA", "Gross", "TDS", "Net"], ["Made-up Person A", 25000, 10000, 35000, 1500, 33500], ["Made-up Person B", 30000, 12000, 42000, 2000, 40000]]))
    put("locked-statement.pdf", statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", rows=stmt_rows(8, start=datetime.date(2026, 8, 1), seed=21), password="4321"))
    put("empty.pdf", b"")
    put("broken.pdf", b"%PDF-1.4\n" + bytes(random.Random(3).randrange(256) for _ in range(4000)))
    # over the 100 MB limit (sparse on disk): said without reading it
    big = os.path.join(d, "big-scan.pdf")
    with open(big, "wb") as f: f.write(b"%PDF-1.4\n"); f.seek(101 * 1024 * 1024 - 1); f.write(b"0")
    out["big-scan.pdf"] = big
    zb = io.BytesIO(); zf = zipfile.ZipFile(zb, "w"); zf.writestr("word/document.xml", "<w:document/>"); zf.close()
    put("notes.docx", zb.getvalue())
    put("statements.zip", zb.getvalue())
    put("photo.heic", b"\x00\x00\x00\x18ftypheic" + b"\x00" * 2000)
    # bank statements (made-up banks' formats, made-up account numbers)
    put("hdfc-1234-oct.pdf", statement_pdf("HDFC Bank", "HDFC0001234", "50100012341234"))
    put("icici-4321-oct.pdf", statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", rows=stmt_rows(10, seed=2)))
    put("icici-4321-overlap.pdf", statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", rows=stmt_rows(10, seed=2)[5:] + stmt_rows(6, start=datetime.date(2026, 10, 21), opening=stmt_rows(10, seed=2)[-1]["bal"], seed=9)))
    put("axis-7777-other-client.pdf", statement_pdf("Axis Bank", "UTIB0007777", "917020047777", holder="Made-up Other Traders", rows=stmt_rows(9, seed=3)))
    put("sbi-5555-other-holder.pdf", statement_pdf("State Bank of India", "SBIN0005555", "30020045555", holder="Made-up Person Nine", rows=stmt_rows(9, seed=4)))
    put("icici-4321-other-holder.pdf", statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", holder="Made-up Person Nine", rows=stmt_rows(7, start=datetime.date(2026, 11, 1), opening=50000, seed=11)))
    put("credit-card-oct.pdf", statement_pdf("HDFC Bank", "HDFC0001234", "4386XXXXXXXX9012", rows=CARD, title="CREDIT CARD STATEMENT", kind="Card No. 4386 XXXX XXXX 9012  Total Amount Due 12,345.00  Minimum Amount Due 620.00"))
    put("loan-account.pdf", statement_pdf("Axis Bank", "UTIB0007777", "923060012345", rows=stmt_rows(6, seed=6), title="LOAN ACCOUNT STATEMENT", kind="Home Loan  Loan A/c No 923060012345  Principal Outstanding 9,50,000.00  EMI 15,000.00"))
    # a scanned page whose words cannot be read (a faint, blurred copy): the free reader finds next to nothing
    from PIL import ImageFilter
    faint = page_image(["." * 3] * 4, stamp=False).filter(ImageFilter.GaussianBlur(6))
    put("faint-scan.pdf", image_pdf([faint, faint]))
    # a passbook photographed: the statement's table as an image
    pb = stmt_rows(6, start=datetime.date(2026, 7, 1), seed=31)
    put("passbook-photo.jpg", jpg_bytes(page_image(["ICICI BANK PASSBOOK  Account No 000401004321", "Date        Particulars              Withdrawal   Deposit    Balance"] +
        ["%s  %-22s %10s %10s %12s" % (r["date"].strftime("%d/%m/%Y"), r["narr"][:22], inr(r["dr"]) if r["dr"] else "", inr(r["cr"]) if r["cr"] else "", inr(r["bal"])) for r in pb], stamp=False), 90))
    return out


def table_pdf(head_lines, cols, rows, cell):
    """A text PDF: heading lines, then a table with the given columns [(x, title, 'l' or 'r')], one line a row."""
    buf = io.BytesIO(); W, H = 842, 1190; c = canvas.Canvas(buf, pagesize=(W, H)); y = H - 50
    for s in head_lines: c.setFont("Helvetica", 11); c.drawString(40, y, s); y -= 18
    y -= 10; c.setFont("Helvetica-Bold", 10)
    for x, s, al in cols: (c.drawRightString if al == "r" else c.drawString)(x, y, s)
    y -= 20; c.setFont("Helvetica", 9)
    for r in rows:
        for (x, s, al), v in zip(cols, cell(r)):
            if v: (c.drawRightString if al == "r" else c.drawString)(x, y, v)
        y -= 16
    c.save(); return buf.getvalue()


def make_more(d):
    """More made-up files for tests/run_upload_say2.py: real statements whose heading or narration carries words of
    another kind of document, sheets with whole-rupee amounts, ledgers and registers with a running balance, a big text
    statement, a file over the limit, sheets no reader follows, a scanned statement with a blurred table."""
    import csv as _csv
    from PIL import ImageFilter
    os.makedirs(d, exist_ok=True); out = {}
    def put(name, data):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p
    R = stmt_rows(12, seed=3)
    DC = [(40, "Tran Date", "l"), (120, "Particulars", "l"), (600, "Debit", "r"), (760, "Credit", "r")]
    dc = lambda r: [r["date"].strftime("%d-%m-%Y"), r["narr"], inr(r["dr"]) if r["dr"] else "", inr(r["cr"]) if r["cr"] else ""]
    WDB = [(40, "Txn Date", "l"), (120, "Particulars", "l"), (560, "Withdrawals", "r"), (670, "Deposits", "r"), (800, "Balance", "r")]
    wdb = lambda r: [r["date"].strftime("%d/%m/%Y"), r["narr"], inr(r["dr"]) if r["dr"] else "", inr(r["cr"]) if r["cr"] else "", inr(r["bal"])]
    # real statements printed with no balance on each line, whose heading has "salary" and "basic", or "stamp duty"
    put("sbi-salary-account.pdf", table_pdf(["STATE BANK OF INDIA", "Account Type : SALARY ACCOUNT", "Product : BASIC SAVINGS", "Customer Name : " + CLIENT, "Account No : 00000031236666"], DC, R, dc))
    put("canara-stamp-vendor.pdf", table_pdf(["CANARA BANK", "Customer Name : Sample Stamp Duty Vendors", "Account No : 1234567896666"], DC, R, dc))
    # a savings statement whose heading says there is no linked loan account
    put("icici-linked-loan-none.pdf", table_pdf(["ICICI BANK LTD", "Statement of Transactions in Savings Account", "Customer Name : " + CLIENT, "Account No : 000401004321", "Linked Loan Account : None"], WDB, stmt_rows(12, start=datetime.date(2026, 12, 1), seed=8), wdb))
    # CSV exports with whole-rupee amounts and narrations with words of other documents
    def csv_rows(narrs, seed):
        rnd, bal, d, rows = random.Random(seed), 100000, datetime.date(2026, 10, 1), []
        for i in range(12):
            cr = i % 4 == 1; amt = rnd.randrange(500, 9000); bal = bal + amt if cr else bal - amt
            rows.append([d.strftime("%d/%m/%Y"), narrs[i % len(narrs)], "" if cr else str(amt), str(amt) if cr else "", str(bal)]); d += datetime.timedelta(days=1)
        b = io.StringIO(); w = _csv.writer(b); w.writerow(["Date", "Narration", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"]); [w.writerow(r) for r in rows]
        return b.getvalue().encode()
    put("csv-rupees-invoice.csv", csv_rows(["NEFT CR ALPHA TRADERS", "PAYMENT AGAINST INVOICE NO 2231", "UPI/DR/401234/MADEUP SHOP", "RTGS CR BETA BUYER"], 11))
    put("csv-rupees-gst.csv", csv_rows(["NEFT CR ALPHA TRADERS", "GST PMT GSTR3B OCT-26", "UPI/DR/401234/MADEUP SHOP", "RTGS CR BETA BUYER"], 12))
    put("csv-rupees-salary.csv", csv_rows(["NEFT CR SALARY OCT NET PAY", "UPI/DR/401234/MADEUP SHOP", "ATM WDL", "RTGS CR BETA BUYER"], 13))
    # a Tally ledger export with a running balance, a party ledger in PDF, a cash book, a fixed deposit advice
    put("tally-ledger-running.xlsx", xlsx([["Made-up Traders"], ["Ledger: Alpha Supplies"], ["1-Oct-2026 to 31-Oct-2026"], ["Date", "Particulars", "Vch Type", "Vch No.", "Debit", "Credit", "Balance"]] +
        [[r["date"].strftime("%d-%m-%Y"), r["narr"], "Payment" if r["dr"] else "Receipt", str(i + 1), "%.2f" % r["dr"] if r["dr"] else "", "%.2f" % r["cr"] if r["cr"] else "", "%.2f" % r["bal"]] for i, r in enumerate(R)]))
    put("party-ledger.pdf", table_pdf(["Made-up Traders", "Ledger Account", "Alpha Supplies", "1-Apr-2026 to 30-Sep-2026"], [(40, "Date", "l"), (120, "Particulars", "l"), (380, "Vch Type", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")], R,
        lambda r: [r["date"].strftime("%d-%b-%y"), r["narr"][:20], "Payment" if r["dr"] else "Receipt", inr(r["dr"]) if r["dr"] else "", inr(r["cr"]) if r["cr"] else "", inr(r["bal"]) + " Dr"]))
    put("cash-book.pdf", table_pdf(["Made-up Traders", "Cash Book", "1-Oct-2026 to 31-Oct-2026"], [(40, "Date", "l"), (120, "Particulars", "l"), (560, "Payments", "r"), (670, "Receipts", "r"), (800, "Balance", "r")], R, wdb))
    put("fd-advice.pdf", table_pdf(["ICICI BANK LTD", "Fixed Deposit Advice", "Account No : 000401004321", "Deposit No : 7700012345"], [(40, "Date", "l"), (120, "Details", "l"), (700, "Amount", "r")],
        [(datetime.date(2026, 10, 1), "Principal", 200000.0), (datetime.date(2027, 10, 1), "Maturity value", 214000.0)], lambda r: [r[0].strftime("%d/%m/%Y"), r[1], inr(r[2])]))
    # a 35 MB text statement (a heavy scanner's padding: pdf.js reads past it) and a file over the limit (sparse on disk)
    base = statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", rows=stmt_rows(12, start=datetime.date(2026, 6, 1), seed=14))
    nl = base.find(b"\n") + 1
    put("icici-35mb.pdf", base[:nl] + b"%PADDING " + b"x" * (35 * 1024 * 1024) + b"\n" + base[nl:])
    huge = os.path.join(d, "huge-scan.pdf")
    with open(huge, "wb") as f: f.write(b"%PDF-1.4\n"); f.seek(101 * 1024 * 1024 - 1); f.write(b"0")
    out["huge-scan.pdf"] = huge
    # sheets that look like statements (bank words) with no dated lines any reader can follow
    for i in (1, 2):
        put("odd-export-%d.csv" % i, ("STATEMENT OF ACCOUNT\nAccount No,00040100%04d\nOpening Balance,1000.00\nRef,Remarks,Out,In\n" % (4321 + i) +
            "\n".join("R%d,MADE UP REMARK %d,%d.00,," % (k, k, 100 + k) for k in range(6)) + "\nClosing Balance,400.00\n").encode())
    # a scanned statement: a clear heading with bank words, the table blurred (the free reader reads no line)
    head = ["ICICI BANK", "STATEMENT OF ACCOUNT", "Name : " + CLIENT, "Account No : 000401004321", "IFSC : ICIC0004321  Branch : Sample Nagar",
            "Statement period : From 01/06/2026 To 30/06/2026", "Opening Balance : 10,000.00", "Date   Narration   Withdrawal   Deposit   Balance"]
    rows = ["%02d/06/2026  UPI/DR/4000%02d/MADEUP SHOP   %d.00        %d.00" % (k, k, 300 + k, 9000 - k * 10) for k in range(2, 20)]
    im = page_image(head + rows, stamp=False)
    top = 120 + 54 * len(head)
    im.paste(im.crop((0, top, im.width, im.height)).filter(ImageFilter.GaussianBlur(7)), (0, top))
    put("scan-blurred-table.pdf", image_pdf([im]))
    # the next month of HDFC ..1234; statements of the known account, one a month (a pile of answers)
    put("hdfc-1234-nov.pdf", statement_pdf("HDFC Bank", "HDFC0001234", "50100012341234", rows=stmt_rows(8, start=datetime.date(2026, 11, 1), seed=40)))
    for m in range(1, 11):
        put("icici-4321-m%02d.pdf" % m, statement_pdf("ICICI Bank", "ICIC0004321", "000401004321", rows=stmt_rows(3, start=datetime.date(2025, m, 1), opening=20000 + m * 1000, seed=100 + m)))
    return out


def make_review2(d):
    """Made-up files for tests/run_upload_say3.py (the second review of next-fix-upload-say): statements of a masked SBI
    account and of real HDFC accounts that share its last four digits; real savings statements whose heading carries
    another document's words (no colon: 'Linked Loan Account   NIL', a credit card promo, a sweep FD line), a newest-first
    statement with +/- amounts and no bank heading, exports titled 'Salary Account' or 'Invoice Date based search'; and
    documents that are not statements titled a little differently (a party's 'Ledger Account', 'CASH ACCOUNT', a 'Term
    Deposit Confirmation', a GSTR-2B sheet)."""
    os.makedirs(d, exist_ok=True); out = {}
    def put(name, data):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p
    def pdf(pages):
        buf = io.BytesIO(); W, H = 842, 1190; c = canvas.Canvas(buf, pagesize=(W, H))
        for head, cols, body in pages:
            y = H - 50
            for s in head: c.setFont("Helvetica", 11); c.drawString(40, y, s); y -= 18
            y -= 8
            if cols:
                c.setFont("Helvetica-Bold", 10)
                for x, s, al in cols: (c.drawRightString if al == "r" else c.drawString)(x, y, s)
                y -= 20
            c.setFont("Helvetica", 9)
            for cells in body:
                for (x, s, al), v in zip(cols, cells):
                    if v: (c.drawRightString if al == "r" else c.drawString)(x, y, v)
                y -= 16
            c.showPage()
        c.save(); return buf.getvalue()
    R = stmt_rows(12, seed=3)
    WDB = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal Amt.", "r"), (670, "Deposit Amt.", "r"), (800, "Closing Balance", "r")]
    wdb = lambda r: [r["date"].strftime("%d/%m/%Y"), r["narr"], inr(r["dr"]) if r["dr"] else "", inr(r["cr"]) if r["cr"] else "", inr(r["bal"])]
    DCB = [(40, "Date", "l"), (120, "Description", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    dcb = lambda r, dr="": [r["date"].strftime("%d/%m/%Y"), r["narr"], inr(r["dr"]) if r["dr"] else "", inr(r["cr"]) if r["cr"] else "", inr(r["bal"]) + dr]
    HEAD = ["ICICI BANK LIMITED", "Statement of Transactions in Saving Account", "Customer Name : " + CLIENT, "Account No : 000401004321", "IFSC : ICIC0004321"]
    # accounts: a masked SBI ..9999 (no IFSC), its next month, and real HDFC ..9999 accounts (this client's, the other's)
    put("sbi-masked-9999.pdf", statement_pdf("State Bank of India", "", "XXXXXXXX9999", rows=stmt_rows(8, seed=41)))
    put("sbi-masked-9999-nov.pdf", statement_pdf("State Bank of India", "", "XXXXXXXX9999", rows=stmt_rows(8, start=datetime.date(2026, 11, 1), seed=46)))
    put("hdfc-9999-real.pdf", statement_pdf("HDFC Bank", "HDFC0009999", "50100077779999", rows=stmt_rows(8, start=datetime.date(2026, 11, 1), seed=42)))
    put("hdfc-9999-other.pdf", statement_pdf("HDFC Bank", "HDFC0009999", "50100077779999", holder="Made-up Other Traders", rows=stmt_rows(8, start=datetime.date(2026, 12, 1), seed=43)))
    put("hdfc-1234-dec-other.pdf", statement_pdf("HDFC Bank", "HDFC0001234", "50100012341234", holder="Made-up Other Traders", rows=stmt_rows(8, start=datetime.date(2026, 9, 1), seed=47)))
    # real statements with another document's words in the heading
    put("icici-linked-loan-nocolon.pdf", pdf([(["ICICI BANK LIMITED", "Account Number   000401004321", "Customer Name   " + CLIENT, "Account Type   Savings", "Linked Loan Account   NIL"], WDB, [wdb(r) for r in R])]))
    put("icici-promo-credit-card.pdf", pdf([(HEAD + ["Get your Credit Card statement on WhatsApp - apply today"], WDB, [wdb(r) for r in R])]))
    put("icici-sweep-fd-line.pdf", pdf([(HEAD + ["Auto sweep Fixed Deposit receipt is available in net banking"], WDB, [wdb(r) for r in R])]))
    PM = [(40, "Date", "l"), (120, "Details", "l"), (650, "Amount", "r"), (800, "Balance", "r")]
    put("newest-first-plusminus.pdf", pdf([(["Transactions", "01 Oct 2026 - 23 Oct 2026"], PM, [[r["date"].strftime("%d %b %Y"), r["narr"], ("+" if r["cr"] else "-") + inr(r["dr"] or r["cr"]), inr(r["bal"])] for r in reversed(R)])]))
    put("salary-account-export.xlsx", xlsx([["Salary Account - transactions"], ["Gross interest earned this year 1,234.00"], ["Date", "Description", "Debit", "Credit", "Balance"]] + [[r["date"].strftime("%d/%m/%Y"), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for r in R]))
    put("current-account-invoice-date.pdf", pdf([(["Current account transactions", "Invoice Date based search"], DCB, [dcb(r) for r in R])]))
    # not statements, titled a little differently
    put("party-ledger-title-after.pdf", pdf([(["Made-up Traders", "Alpha Supplies - Ledger Account", "1-Apr-2026 to 30-Sep-2026"], DCB, [dcb(r, " Dr") for r in R])]))
    put("cash-account.pdf", pdf([(["Made-up Traders", "CASH ACCOUNT"], [(40, "Date", "l"), (120, "Particulars", "l"), (560, "Payments", "r"), (670, "Receipts", "r"), (800, "Balance", "r")], [wdb(r) for r in R])]))
    put("term-deposit-confirmation.pdf", pdf([(["ICICI BANK LTD", "Term Deposit Confirmation", "Account No 000401004321", "Deposit No 7700012345"], [(40, "Date", "l"), (120, "Details", "l"), (700, "Amount", "r")], [["01/10/2026", "Principal", "2,00,000.00"], ["01/10/2027", "Maturity value", "2,14,000.00"]])]))
    put("gstr2b.xlsx", xlsx([["GSTR-2B"], ["GSTIN of supplier", "Invoice number", "Invoice Date", "Invoice Value", "Taxable Value", "IGST"]] + [["09ZZZPS1234Z1Z5", "INV%d" % i, r["date"].strftime("%d-%m-%Y"), r["dr"] or r["cr"], round((r["dr"] or r["cr"]) / 1.18, 2), round((r["dr"] or r["cr"]) * .18 / 1.18, 2)] for i, r in enumerate(R)]))
    return out


def make_review3(d):
    """Made-up files for tests/run_upload_say4.py (the third review of next-fix-upload-say): ledgers and a cash book whose
    heading has a bank's name or a common bank word (a Tally ledger of a bank account, a party ledger with a Narration
    column, a debtor's ledger of 'All transactions', a cash book with Deposits / Withdrawals columns); savings statements
    whose heading carries a credit card or loan promo worded a little differently."""
    os.makedirs(d, exist_ok=True); out = {}
    def put(name, data):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p
    def pdf(pages):
        buf = io.BytesIO(); W, H = 842, 1190; c = canvas.Canvas(buf, pagesize=(W, H))
        for head, cols, body in pages:
            y = H - 50
            for s in head: c.setFont("Helvetica", 11); c.drawString(40, y, s); y -= 18
            y -= 8
            if cols:
                c.setFont("Helvetica-Bold", 10)
                for x, s, al in cols: (c.drawRightString if al == "r" else c.drawString)(x, y, s)
                y -= 20
            c.setFont("Helvetica", 9)
            for cells in body or []:
                for (x, s, al), v in zip(cols, cells):
                    if v: (c.drawRightString if al == "r" else c.drawString)(x, y, v)
                y -= 16
            c.showPage()
        c.save(); return buf.getvalue()
    R = stmt_rows(12, seed=5)
    f = lambda r: r["date"].strftime("%d/%m/%Y")
    I = lambda v: inr(v) if v else ""
    WDB = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal Amt.", "r"), (670, "Deposit Amt.", "r"), (800, "Closing Balance", "r")]
    wdb = lambda r: [f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"])]
    DCB = [(40, "Date", "l"), (120, "Particulars", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    ICICI = ["ICICI BANK LIMITED", "Statement of Transactions in Saving Account", "Customer Name : " + CLIENT, "Account No : 000401004321", "IFSC : ICIC0004321"]
    # ledgers and a cash book with a bank's name or a bank word in the heading
    put("tally-bank-ledger.xlsx", xlsx([["Made-up Traders"], ["ICICI Bank"], ["Ledger Account"], ["Date", "Particulars", "Vch Type", "Vch No.", "Debit", "Credit"]] +
        [[f(r), r["narr"], "Payment" if r["dr"] else "Receipt", str(i + 1), r["dr"] or None, r["cr"] or None] for i, r in enumerate(R)]))
    put("tally-bank-ledger-title.pdf", pdf([(["Made-up Traders", "ICICI Bank A/c - Ledger Account", "1-Oct-2026 to 31-Oct-2026"], DCB, [[f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"] for r in R])]))
    put("bank-book-tally.pdf", pdf([(["Made-up Traders", "HDFC Bank Ledger Account", "Bank Book 1-Oct-2026 to 31-Oct-2026"], [(40, "Date", "l"), (120, "Particulars", "l"), (380, "Vch Type", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")],
        [[f(r), r["narr"][:28], "Payment", I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"] for r in R])]))
    put("party-ledger-narration.pdf", pdf([(["Made-up Traders", "Alpha Supplies Ledger Account"], [(40, "Date", "l"), (120, "Narration", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")], [[f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"] for r in R])]))
    put("debtors-ledger-transactions.pdf", pdf([(["Made-up Traders", "Beta Stores - Ledger Account", "All transactions 1-Apr-2026 to 30-Sep-2026"], DCB, [[f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"] for r in R])]))
    put("cash-book-deposits.pdf", pdf([(["Made-up Traders", "CASH BOOK"], [(40, "Date", "l"), (120, "Particulars", "l"), (560, "Deposits", "r"), (670, "Withdrawals", "r"), (800, "Balance", "r")], [[f(r), r["narr"], I(r["cr"]), I(r["dr"]), inr(r["bal"])] for r in R])]))
    # savings statements whose heading carries a credit card or loan promo
    put("promo-cc-start.pdf", pdf([(ICICI + ["Credit Card statement now on WhatsApp - apply today"], WDB, [wdb(r) for r in R])]))
    put("promo-home-loan.pdf", pdf([(ICICI + ["Home Loan Statement and interest certificate available in iMobile"], WDB, [wdb(r) for r in R])]))
    put("promo-get-loan.pdf", pdf([(ICICI + ["Get loan statement on WhatsApp"], WDB, [wdb(r) for r in R])]))
    put("cover-loan-summary.pdf", pdf([(ICICI + ["Your relationship summary", "Loan Account Statement available on request at the branch", "Thank you for banking with us"], None, []), (["Page 2"], WDB, [wdb(r) for r in R])]))
    return out


def pages_pdf(pages):
    """A text PDF of pages [(heading lines, columns [(x, title, 'l' or 'r')] or None, rows of cells)]."""
    buf = io.BytesIO(); W, H = 842, 1190; c = canvas.Canvas(buf, pagesize=(W, H))
    for head, cols, body in pages:
        y = H - 50
        for s in head: c.setFont("Helvetica", 11); c.drawString(40, y, s); y -= 18
        y -= 8
        if cols:
            c.setFont("Helvetica-Bold", 10)
            for x, s, al in cols: (c.drawRightString if al == "r" else c.drawString)(x, y, s)
            y -= 20
        c.setFont("Helvetica", 9)
        for cells in body or []:
            for (x, s, al), v in zip(cols, cells):
                if v: (c.drawRightString if al == "r" else c.drawString)(x, y, v)
            y -= 16
        c.showPage()
    c.save(); return buf.getvalue()


# The classify table of tests/run_upload_say5.py (the fourth review of next-fix-upload-say, changed by the sixth): made-up
# headings and column sets, each with what FinCom should do with the file. add: added with no question, no line about its
# kind and no "remove it" line; notadd: never added unasked as if it were a statement: added with the line "If this is not
# a bank statement (it looks like ...), remove it." and its Remove button, or (no dated lines with amounts read) not added,
# with no question about its kind. The statements carry the client's own made-up account number (000401004321) or none,
# so no account question comes first. Sixth review (the lead's design): what kind of document a file is never decides
# whether dated lines read from it are added (no question, no refusal, no "looks like a loan / credit card" label); a
# Tally signal (Vch Type, Voucher Type, a voucher number with no Withdrawals / Deposits column) or another kind's title
# only adds that one line and button. (Before: loan / card were labels, Tally ledgers were asked about.)
def make_review4(d):
    os.makedirs(d, exist_ok=True); out, want = {}, {}
    def put(name, data, expect):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p; want[name] = expect
    R = stmt_rows(12, seed=7); RN = list(reversed(R))
    f = lambda r, fm="%d/%m/%Y": r["date"].strftime(fm)
    I = lambda v: inr(v) if v else ""
    AC, CL = "000401004321", CLIENT
    C5 = lambda a, b, c, e, g: [(40, a, "l"), (120, b, "l"), (560, c, "r"), (670, e, "r"), (800, g, "r")]
    WDB = C5("Date", "Narration", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance")
    DCB = C5("Date", "Particulars", "Debit", "Credit", "Balance")
    WD = C5("Date", "Particulars", "Withdrawals", "Deposits", "Balance")
    row = lambda r, dr="": [f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"]) + dr]
    rows = lambda rr=R, dr="": [row(r, dr) for r in rr]
    st = lambda head, cols=WDB, rr=R: pages_pdf([(head, cols, rows(rr))])
    # real statements: public, private and co-operative banks
    put("t01-sbi-savings.pdf", st(["STATE BANK OF INDIA", "Account Statement", "Account Name : " + CL, "Account Number : " + AC, "IFSC Code : SBIN0004321"], DCB), "add")
    put("t02-hdfc-savings.pdf", st(["HDFC BANK LTD", "Statement of account", "Account No : " + AC, "RTGS/NEFT IFSC : HDFC0004321"]), "add")
    put("t03-icici-current.pdf", st(["ICICI BANK LIMITED", "Statement of Transactions in Current Account", "Customer Name : " + CL, "Account No : " + AC]), "add")
    put("t04-kotak-newest.pdf", st(["KOTAK MAHINDRA BANK", "Account Statement", "Account No. " + AC], DCB, RN), "add")
    put("t05-pnb-od-sanction.pdf", st(["PUNJAB NATIONAL BANK", "Statement of Overdraft Account", "Account No : " + AC, "Sanctioned Limit : 10,00,000.00", "Rate of Interest : 10.25% p.a."], DCB), "add")
    put("t06-bob-cash-credit.pdf", st(["BANK OF BARODA", "Cash Credit Account Statement", "A/c No : " + AC, "Drawing Power : 8,00,000.00", "Interest Rate : 9.75%", "Outstanding : 4,12,000.00"], DCB), "add")
    put("t07-canara-promo-loan-emi.pdf", st(["CANARA BANK", "Statement of Account", "Account No : " + AC, "Get loan statement on WhatsApp - pay your EMI in one tap"], DCB), "add")
    put("t08-union-promo-card-due.pdf", st(["UNION BANK OF INDIA", "Statement of Account", "Account No : " + AC, "Credit Card statement on WhatsApp - see your total amount due anytime"], DCB), "add")
    put("t09-idbi-promo-home-loan.pdf", st(["IDBI BANK", "Account Statement", "Account No : " + AC, "Home Loan Statement and interest certificate available in net banking"], DCB), "add")
    put("t10-icici-od-sanction-promo.pdf", st(["ICICI BANK LIMITED", "Statement of Transactions in Overdraft Account", "Customer Name : " + CL, "Account No : " + AC, "IFSC : ICIC0004321", "Sanctioned Limit : 10,00,000.00", "Get loan statement on WhatsApp"]), "add")
    put("t11-icici-cc-rate-promo.pdf", st(["ICICI BANK LIMITED", "Statement of Transactions in Cash Credit Account", "Account No : " + AC, "IFSC : ICIC0004321", "Rate of Interest : 9.50% p.a.", "Loan statement and interest certificate available in iMobile"]), "add")
    put("t12-axis-promo-personal-loan.pdf", st(["AXIS BANK", "Statement of Account", "Account No : " + AC, "Personal loan at 10.5% interest - EMI from Rs 2,100"], DCB), "add")
    put("t13-federal-linked-loan.pdf", st(["FEDERAL BANK", "Statement of Account", "Account No : " + AC, "Linked Loan Account : None"], DCB), "add")
    put("t14-yes-sweep-fd.pdf", st(["YES BANK", "Statement of Account", "Account No : " + AC, "Auto sweep Fixed Deposit receipt is available in net banking"], DCB), "add")
    put("t15-indusind-salary.pdf", st(["INDUSIND BANK", "Salary Account Statement", "Account No : " + AC, "Net pay credited monthly"], DCB), "add")
    put("t16-coop-ledger-ac-colon.pdf", st(["Sample Urban Co-operative Bank Ltd", "LEDGER ACCOUNT", "A/c : SB " + AC, "Customer : " + CL], WD), "add")
    put("t17-coop-savings-ledger-acdot.pdf", st(["Sample Nagrik Sahakari Bank Ltd", "Savings Ledger Account", "A/c. No. " + AC], WD), "add")
    put("t18-coop-ledger-newest.pdf", st(["Sample Urban Co-operative Bank Ltd", "LEDGER ACCOUNT", "Acct No: " + AC], WD, RN), "add")
    put("t19-coop-ledger-hash.pdf", st(["Sample District Central Co-operative Bank", "Current Ledger Account", "Account # " + AC], DCB), "add")
    put("t20-coop-ledger-ifsc-folio.pdf", st(["Sample Mercantile Co-op Bank Ltd", "LEDGER ACCOUNT", "Ledger Folio No : 112", "A/c No : " + AC, "IFSC : SMCB0000112"], DCB), "add")
    put("t21-coop-ledger-nobal.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "LEDGER ACCOUNT", "A/c : SB " + AC], [(40, "Tran Date", "l"), (120, "Particulars", "l"), (600, "Debit", "r"), (760, "Credit", "r")], [[f(r, "%d-%m-%Y"), r["narr"], I(r["dr"]), I(r["cr"])] for r in R])]), "add")
    put("t22-coop-ledger-oddcols.xlsx", xlsx([["Sample Urban Co-operative Bank Ltd"], ["LEDGER ACCOUNT"], ["A/c : SB " + AC], ["Txn Dt", "Remarks", "Out", "In", "Bal"]] + [[f(r), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for r in R]), "add")
    put("t23-coop-ledger-std.xlsx", xlsx([["Sample Urban Co-operative Bank Ltd"], ["LEDGER ACCOUNT"], ["A/c : SB " + AC], ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]] + [[f(r), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for r in R]), "add")
    put("t24-coop-od-ledger-promo.pdf", st(["Sample Peoples Co-operative Bank Ltd", "OD Ledger Account", "A/c No : " + AC, "Sanctioned Limit : 5,00,000.00", "Gold loan at low interest - ask at the branch"], WD), "add")
    put("t25-noheading-current.pdf", st(["Current account transactions", "1 Oct 2026 - 31 Oct 2026"], DCB), "add")
    put("t26-yes-statement.xlsx", xlsx([["YES BANK"], ["Statement of Account"], ["Account No", AC], ["Date", "Description", "Debit", "Credit", "Balance"]] + [[f(r), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for r in R]), "add")
    put("t27-loan-title-only.pdf", st(["AXIS BANK", "LOAN ACCOUNT STATEMENT", "Loan A/c No : " + AC], DCB), "add")
    # a loan account's or a credit card's own columns or totals
    put("t28-loan-totals.pdf", st(["HDFC BANK LTD", "Home Loan Account Statement", "Loan A/c No : " + AC, "Principal Outstanding 9,50,000.00   Interest Rate 9.10%   EMI 15,000.00"], DCB), "add")
    # (review 5: a loan's columns are its own column heading, just above the first dated line, never a heading sentence)
    LC = [(40, "Date", "l"), (110, "Particulars", "l"), (300, "Principal", "r"), (390, "Interest", "r"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    put("t29-loan-columns.pdf", pages_pdf([(["AXIS BANK", "LOAN ACCOUNT STATEMENT - Home Loan", "Account No : " + AC], LC, [[f(r), r["narr"][:22], "", "", I(r["dr"]), I(r["cr"]), inr(r["bal"])] for r in R])]), "add")
    put("t30-credit-card.pdf", st(["HDFC BANK LTD", "CREDIT CARD STATEMENT", "Card No : " + AC, "Total Amount Due : 12,345.00", "Minimum Amount Due : 620.00"], DCB), "add")
    # Tally's own ledgers, day books and cash books (Vch Type / Vch No. columns), with and without A/c No or IFSC
    VT = [(40, "Date", "l"), (110, "Particulars", "l"), (330, "Vch Type", "l"), (420, "Vch No.", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    vt = lambda r, i: [f(r, "%d-%m-%Y"), r["narr"][:24], "Payment" if r["dr"] else "Receipt", str(i + 1), I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"]
    tl = lambda head, cols=VT: pages_pdf([(head, cols, [vt(r, i) for i, r in enumerate(R)])])
    tx = lambda head: xlsx([[h] for h in head] + [["Date", "Particulars", "Vch Type", "Vch No.", "Debit", "Credit", "Balance"]] + [[f(r, "%d-%m-%Y"), r["narr"], "Payment" if r["dr"] else "Receipt", str(i + 1), r["dr"] or None, r["cr"] or None, r["bal"]] for i, r in enumerate(R)])
    put("m01-tally-ledger-icici-acno.pdf", tl(["Made-up Traders", "Ledger: ICICI Bank A/c No " + AC, "1-Oct-2026 to 31-Oct-2026"]), "notadd")
    put("m02-tally-ledger-acno-title.xlsx", tx(["Made-up Traders", "ICICI Bank A/c No. " + AC, "Ledger Account"]), "notadd")
    put("m03-tally-ledger-hdfc-number.pdf", tl(["Made-up Traders", "HDFC Bank Current Account Number 50200012345678 Ledger Account", "1-Oct-2026 to 31-Oct-2026"]), "notadd")
    put("m04-tally-ledger-sbi-ifsc.pdf", tl(["Made-up Traders", "Ledger: SBI Current A/c (IFSC SBIN0001234)", "1-Oct-2026 to 31-Oct-2026"]), "notadd")
    put("m05-tally-ledger-plain.pdf", tl(["Made-up Traders", "Ledger: ICICI Bank", "1-Oct-2026 to 31-Oct-2026"]), "notadd")
    put("m06-tally-day-book-acno.xlsx", tx(["Made-up Traders", "Day Book", "Bank A/c No " + AC]), "notadd")
    put("m07-tally-cash-book-acno.pdf", tl(["Made-up Traders", "Cash Book", "Cash and ICICI Bank A/c No " + AC, "IFSC : ICIC0004321"]), "notadd")
    put("m08-tally-cash-book.pdf", tl(["Made-up Traders", "Cash Book", "1-Oct-2026 to 31-Oct-2026"]), "notadd")
    put("m09-tally-day-book-nobal.pdf", pages_pdf([(["Made-up Traders", "Day Book", "1-Oct-2026 to 31-Oct-2026"], VT[:6], [vt(r, i)[:6] for i, r in enumerate(R)])]), "notadd")
    put("m10-tally-bank-ledger-nobal.xlsx", xlsx([["Made-up Traders"], ["ICICI Bank"], ["Ledger Account"], ["Date", "Particulars", "Vch Type", "Vch No.", "Debit", "Credit"]] + [[f(r), r["narr"], "Payment" if r["dr"] else "Receipt", str(i + 1), r["dr"] or None, r["cr"] or None] for i, r in enumerate(R)]), "notadd")
    put("m11-tally-voucher-type.pdf", tl(["Made-up Traders", "State Bank of India A/c 30020045555 IFSC SBIN0005555", "Ledger Account"], [(40, "Date", "l"), (110, "Particulars", "l"), (330, "Voucher Type", "l"), (420, "Voucher No.", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]), "notadd")
    put("m12-tally-ledger-bank-words.pdf", tl(["Made-up Traders", "ICICI Bank Savings Account - Statement of Transactions", "Withdrawals and Deposits 1-Oct-2026 to 31-Oct-2026"]), "notadd")
    # books not laid out as Tally prints them, with a consistent running balance: nothing extra (when unsure, say nothing)
    put("b01-cash-book-acno-wd.pdf", st(["Made-up Traders", "Cash Book", "Cash and ICICI Bank A/c No " + AC], WD), "add")
    put("b02-bank-book-receipts.pdf", st(["Made-up Traders", "Bank Book - ICICI Bank", "1-Oct-2026 to 31-Oct-2026"], C5("Date", "Particulars", "Payments", "Receipts", "Balance")), "add")
    put("b03-party-ledger-narration.pdf", st(["Made-up Traders", "Alpha Supplies Ledger Account"], C5("Date", "Narration", "Debit", "Credit", "Balance")), "add")
    # not statements, with no running balance: never added unasked
    put("n01-fd-advice.pdf", pages_pdf([(["ICICI BANK LTD", "Fixed Deposit Advice", "Account No : " + AC, "Deposit No : 7700012345"], [(40, "Date", "l"), (120, "Details", "l"), (700, "Amount", "r")], [["01/10/2026", "Principal", "2,00,000.00"], ["01/10/2027", "Maturity value", "2,14,000.00"]])]), "notadd")
    put("n02-term-deposit.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "Term Deposit Confirmation", "A/c No " + AC], [(40, "Date", "l"), (120, "Details", "l"), (700, "Amount", "r")], [["01/10/2026", "Deposit", "1,00,000.00"], ["01/04/2027", "Maturity value", "1,04,500.00"]])]), "notadd")
    put("n03-form-26as.pdf", text_pdf(F26AS), "notadd")
    put("n04-invoice.pdf", text_pdf(INVOICE), "notadd")
    put("n05-salary-register.xlsx", xlsx([["Salary Register for October 2026"], ["Date", "Employee", "Basic", "HRA", "Gross", "Net Pay"]] + [["31-10-2026", "Made-up Person %d" % i, 20000 + i * 1000, 8000, 28000 + i * 1000, 26000 + i * 900] for i in range(6)]), "notadd")
    put("n06-invoice-list.xlsx", xlsx([["Tax Invoice"], ["Invoice Date", "Invoice No", "Party", "Taxable", "GST", "Total"]] + [[f(r), "INV-%d" % i, "Made-up Buyer %d" % i, round((r["dr"] or r["cr"]) / 1.18, 2), round((r["dr"] or r["cr"]) * .18 / 1.18, 2), r["dr"] or r["cr"]] for i, r in enumerate(R)]), "notadd")
    # review 5 (made-up): a real statement with no balance column, or with 1-2 lines, whose heading has one sentence that
    # starts with FD or EMI-schedule words; card and loan words in a savings or OD statement's advisory or summary line
    NB = [(40, "Tran Date", "l"), (120, "Particulars", "l"), (600, "Debit", "r"), (760, "Credit", "r")]
    nb = lambda head: pages_pdf([(head, NB, [[f(r, "%d-%m-%Y"), r["narr"], I(r["dr"]), I(r["cr"])] for r in R])])
    COOP = ["Sample Urban Co-operative Bank Ltd", "LEDGER ACCOUNT", "A/c : SB " + AC]
    SBI = ["STATE BANK OF INDIA", "Account Statement", "Account Name : " + CL, "Account Number : " + AC, "IFSC Code : SBIN0004321"]
    put("q01-coop-nobal-fd-receipt-promo.pdf", nb(COOP + ["Fixed Deposit Receipts now at 7.50% - ask at the branch"]), "add")
    put("q02-coop-nobal-emi-schedule-promo.pdf", nb(COOP + ["EMI Schedule of your gold loan is at the branch"]), "add")
    put("q03-coop-nobal-plain.pdf", nb(COOP), "add")
    put("q04-sbi-nobal-term-deposit-cert-line.pdf", nb(["STATE BANK OF INDIA", "Account Statement", "Account Number : " + AC, "Term Deposit Certificate is sent by e-mail"]), "add")
    put("s01-sbi-promo-card-total-min.pdf", st(SBI + ["Pay your credit card Total Amount Due, not just the Minimum Amount Due"], DCB), "add")
    put("s02-hdfc-promo-card-two-lines.pdf", st(["HDFC BANK LTD", "Statement of account", "Account No : " + AC, "Credit Card: pay the Total Amount Due on time", "Paying only the Minimum Amount Due adds interest"], DCB), "add")
    put("s03-axis-promo-principal-interest.pdf", st(["AXIS BANK", "Statement of Account", "Account No : " + AC, "Loan against FD - repay principal and interest anytime in the app"], DCB), "add")
    put("s04-pnb-od-summary-principal-interest.pdf", st(["PUNJAB NATIONAL BANK", "Statement of Overdraft Account", "Account No : " + AC, "Sanctioned Limit : 10,00,000.00", "Principal Outstanding : 4,12,000.00   Interest Accrued : 3,250.00"], DCB), "add")
    put("s05-yes-2lines-sweep-fd-receipt.pdf", st(["YES BANK", "Statement of Account", "Account No : " + AC, "Sweep Fixed Deposit Receipt is available in net banking"], DCB, R[:2]), "add")
    put("s06-icici-2lines-emi-schedule-promo.pdf", st(["ICICI BANK LIMITED", "Statement of Transactions in Savings Account", "Account No : " + AC, "EMI Schedule of your loans is in iMobile"], DCB, R[:2]), "add")
    put("s11-coop-ledger-2lines-fd-promo.xlsx", xlsx([["Sample Urban Co-operative Bank Ltd"], ["LEDGER ACCOUNT"], ["A/c : SB " + AC], ["Fixed Deposit Receipt renewals at 7.5%"], ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]] + [[f(r), r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for r in R[:2]]), "add")
    put("s12-hdfc-loan-promo-table.pdf", st(["HDFC BANK LTD", "Statement of account", "Account No : " + AC, "Pre-approved loan: Amount 5,00,000  EMI 10,600  Principal + Interest in 60 months"], DCB), "add")
    put("s13-kotak-sweep-summary.pdf", st(["KOTAK MAHINDRA BANK", "Account Statement", "Account No. " + AC, "ActivMoney sweep deposits: Principal 50,000.00 Interest 6.50%"], DCB), "add")
    put("s08-coop-ledger-vch-no-wd.pdf", pages_pdf([(["Sample Nagrik Sahakari Bank Ltd", "Savings Ledger Account", "A/c No : " + AC], [(40, "Date", "l"), (110, "Particulars", "l"), (420, "Vch No", "l"), (560, "Withdrawals", "r"), (670, "Deposits", "r"), (800, "Balance", "r")], [[f(r), r["narr"][:24], str(9000 + i), I(r["dr"]), I(r["cr"]), inr(r["bal"])] for i, r in enumerate(R)])]), "add")
    # an FD advice or a repayment schedule whose columns name Principal and Interest: asked, never "a loan account"
    put("n07-fd-advice-principal-interest-cols.pdf", pages_pdf([(["ICICI BANK LTD", "Fixed Deposit Advice", "Account No : " + AC], [(40, "Date", "l"), (200, "Deposit No", "l"), (450, "Principal", "r"), (600, "Rate of Interest", "r"), (800, "Maturity Value", "r")], [["01/10/2026", "7700012345", "2,00,000.00", "7.00", "2,14,000.00"]])]), "notadd")
    put("n08-fd-advice-2lines-cols.pdf", pages_pdf([(["STATE BANK OF INDIA", "Term Deposit Advice", "Deposit A/c : " + AC], [(40, "Date", "l"), (120, "Particulars", "l"), (560, "Principal", "r"), (670, "Interest", "r"), (800, "Balance", "r")], [["01/04/2026", "Deposit placed", "1,00,000.00", "", "1,00,000.00"], ["01/10/2026", "Interest credited", "", "3,500.00", "1,03,500.00"]])]), "notadd")
    sched, sb = [], 500000.0
    for i in range(12):
        it = round(sb * 0.0075, 2); pr = round(10600.0 - it, 2); sb = round(sb - pr, 2); sched.append(((datetime.date(2025, 11, 5) + datetime.timedelta(days=30 * i)).strftime("%d/%m/%Y"), pr, sb))
    put("n09-schedule-past-debit-credit.pdf", pages_pdf([(["HDFC BANK LTD", "Loan Repayment Schedule", "Loan A/c No : " + AC, "Borrower : " + CL, "EMI 10,600.00 = Principal + Interest"], DCB, [[d, "EMI %d principal" % (i + 1), "", inr(pr), inr(sb)] for i, (d, pr, sb) in enumerate(sched)])]), "notadd")
    # Tally with only a voucher number column, Busy's Vch/Bill No: asked
    put("m13-tally-voucher-no-only.pdf", pages_pdf([(["Made-up Traders", "Ledger: ICICI Bank", "1-Oct-2026 to 31-Oct-2026"], [(40, "Date", "l"), (110, "Particulars", "l"), (330, "Voucher No.", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")], [[f(r, "%d-%m-%Y"), r["narr"][:24], str(i + 1), I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"] for i, r in enumerate(R)])]), "notadd")
    put("m14-busy-ledger-vch-bill.pdf", pages_pdf([(["Made-up Traders", "Ledger Account : ICICI Bank", "1-Oct-2026 to 31-Oct-2026"], [(40, "Date", "l"), (110, "Vch/Bill No", "l"), (220, "Particulars", "l"), (560, "Debit(Rs.)", "r"), (670, "Credit(Rs.)", "r"), (800, "Balance(Rs.)", "r")], [[f(r, "%d-%m-%Y"), str(i + 1), r["narr"][:24], I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"] for i, r in enumerate(R)])]), "notadd")
    # fix round 2 (made-up): co-operative statements with a voucher number beside Withdrawals / Deposits whose first line
    # under the column heading is no transaction (an opening balance row, the amounts' unit "(Rs.)"): added as statements
    CO1 = ["Sample Urban Co-operative Bank Ltd", "Account No : " + AC, "IFSC : SUCB0000401", "Statement of Account"]
    VWD = [(40, "Date", "l"), (110, "Voucher No", "l"), (190, "Particulars", "l"), (560, "Withdrawals", "r"), (670, "Deposits", "r"), (800, "Balance", "r")]
    vwd = lambda r, i: [f(r), str(7100 + i), r["narr"][:30], I(r["dr"]), I(r["cr"]), inr(r["bal"])]
    ob = R[0]["bal"] + R[0]["dr"] - R[0]["cr"]
    put("c02-coop-voucher-wd-opening-row.pdf", pages_pdf([(CO1, VWD, [["", "", "Opening Balance", "", "", inr(ob)]] + [vwd(r, i) for i, r in enumerate(R)])]), "add")
    put("c04-coop-vchno-wd-rs-row.pdf", pages_pdf([(CO1, [(x, t.replace("Voucher No", "Vch No"), al) for x, t, al in VWD], [["", "", "", "(Rs.)", "(Rs.)", "(Rs.)"]] + [vwd(r, i) for i, r in enumerate(R)])]), "add")
    put("c10-coop-xlsx-voucher-wd-opening.xlsx", xlsx([["Sample Urban Co-operative Bank Ltd"], ["Statement of Account"], ["Account No", AC], ["Date", "Voucher No", "Particulars", "Withdrawals", "Deposits", "Balance"], ["", "", "Opening Balance", None, None, ob]] + [[f(r), 7100 + i, r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for i, r in enumerate(R)]), "add")
    # a cash book with a running balance, an FD advice titled with a trailing word: added only with the remove line
    put("n10-cash-book-running.pdf", pages_pdf([(["Made-up Traders", "Cash Book", "1-Oct-2026 to 31-Oct-2026"], DCB, rows())]), "notadd")
    put("n11-fd-advice-renewal.pdf", pages_pdf([(["ICICI BANK LTD", "Fixed Deposit Advice - Renewal", "Account No : " + AC, "Deposit No : 7700012345"], [(40, "Date", "l"), (120, "Details", "l"), (700, "Amount", "r")], [["01/10/2026", "Principal", "2,00,000.00"], ["01/10/2027", "Maturity value", "2,14,000.00"]])]), "notadd")
    return out, want


# Review 6 (made-up): co-operative bank statements with a voucher number column beside Debit / Credit (added, as before
# the branch: at most the "If this is not a bank statement ... remove it" line), savings and OD statements with a linked
# loan or card summary box in the heading (added, nothing said about their kind), a co-op OD ledger whose heading has a
# deposit receipt line (added), and Tally / Busy ledgers in edge layouts. want: add (added, no question, no remove line),
# added (added, no question; the remove line may be there), rm (added with the remove line), notadd (never added unasked:
# added with the remove line, or not added with no kind question)
def make_review6(d):
    os.makedirs(d, exist_ok=True); out, want = {}, {}
    def put(name, data, expect):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p; want[name] = expect
    R = stmt_rows(12, seed=11); RN = list(reversed(R))
    f = lambda r, fm="%d/%m/%Y": r["date"].strftime(fm)
    I = lambda v: inr(v) if v else ""
    AC, CL = "000401004321", CLIENT
    VN = lambda lab: [(40, "Date", "l"), (110, lab, "l"), (190, "Particulars", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    vr = lambda r, i: [f(r), str(5100 + i), r["narr"][:30], I(r["dr"]), I(r["cr"]), inr(r["bal"])]
    put("v01-coop-ledger-vchno-dc.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "LEDGER ACCOUNT", "A/c No : " + AC, "IFSC : SUCB0000401"], VN("Vch No"), [vr(r, i) for i, r in enumerate(R)])]), "added")
    put("v02-coop-sb-voucherno-dc.pdf", pages_pdf([(["Sample Nagari Sahakari Bank Ltd", "Statement of Account", "Account No : " + AC], VN("Voucher No."), [vr(r, i) for i, r in enumerate(R)])]), "added")
    put("v03-coop-ledger-vchno-newest.pdf", pages_pdf([(["Sample District Central Co-op Bank Ltd", "Savings Ledger Account", "A/c No : " + AC], VN("Vch. No."), [vr(r, i) for i, r in enumerate(RN)])]), "added")
    put("v04-coop-voucherno.xlsx", xlsx([["Sample Urban Co-operative Bank Ltd"], ["LEDGER ACCOUNT"], ["A/c No", AC], ["Date", "Voucher No", "Particulars", "Debit", "Credit", "Balance"]] + [[f(r), 5100 + i, r["narr"], r["dr"] or None, r["cr"] or None, r["bal"]] for i, r in enumerate(R)]), "added")
    put("v05-coop-vchno-nobal.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "LEDGER ACCOUNT", "A/c No : " + AC], [(40, "Tran Date", "l"), (110, "Vch No", "l"), (190, "Particulars", "l"), (600, "Debit", "r"), (760, "Credit", "r")], [[f(r, "%d-%m-%Y"), str(5100 + i), r["narr"][:30], I(r["dr"]), I(r["cr"])] for i, r in enumerate(R)])]), "added")
    put("v12-coop-vchno-2lines.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "Statement of Account", "A/c No : " + AC], VN("Vch No"), [vr(r, i) for i, r in enumerate(R[:2])])]), "added")
    put("v13-coop-voucherno-1line.pdf", pages_pdf([(["Sample Nagari Sahakari Bank Ltd", "LEDGER ACCOUNT", "A/c No : " + AC], VN("Voucher No."), [vr(r, i) for i, r in enumerate(R[:1])])]), "added")
    put("v14-coop-chqno-2lines.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "Statement of Account", "A/c No : " + AC], VN("Chq No"), [vr(r, i) for i, r in enumerate(R[:2])])]), "add")
    WDB = [(40, "Date", "l"), (120, "Narration", "l"), (560, "Withdrawal Amt.", "r"), (670, "Deposit Amt.", "r"), (800, "Closing Balance", "r")]
    DCB = [(40, "Date", "l"), (120, "Particulars", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    wdb = lambda r: [f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"])]
    H = ["Sample Private Bank Ltd", "Consolidated Account Statement", "Customer Name : " + CL, "Savings Account No : " + AC, "IFSC : SPBL0000401"]
    put("v07-savings-linked-card-box.pdf", pages_pdf([(H + ["Your Credit Card XXXX1234", "Total Amount Due : 12,345.00   Minimum Amount Due : 620.00   Due Date : 20/11/2026"], WDB, [wdb(r) for r in R])]), "add")
    put("v08-savings-linked-loan-box.pdf", pages_pdf([(H + ["Your linked loans", "Loan A/c No : LN0012345   Principal Outstanding : 9,50,000.00   EMI : 15,000.00"], WDB, [wdb(r) for r in R])]), "add")
    put("v15-savings-linked-card-nodate.pdf", pages_pdf([(H + ["Your Credit Card XXXX1234", "Total Amount Due : 12,345.00   Minimum Amount Due : 620.00"], WDB, [wdb(r) for r in R])]), "add")
    put("v16-od-linked-loan-box.pdf", pages_pdf([(["Sample Private Bank Ltd", "Statement of Transactions in Overdraft Account", "Account No : " + AC, "Relationship summary", "Loan Account No : LN0099887   Principal Outstanding : 4,10,000.00   Next EMI Amount : 9,800.00"], WDB, [wdb(r) for r in R])]), "add")
    put("v09-coop-od-fd-title.pdf", pages_pdf([(["Sample Urban Co-operative Bank Ltd", "Overdraft Ledger Account", "Term Deposit Receipt", "A/c No : " + AC], DCB, [[f(r), r["narr"], I(r["dr"]), I(r["cr"]), inr(r["bal"])] for r in R])]), "add")
    VT = [(40, "Date", "l"), (110, "Particulars", "l"), (330, "Vch Type", "l"), (420, "Vch No.", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    vt = lambda r, i: [f(r, "%d-%m-%Y"), r["narr"][:24], "Payment" if r["dr"] else "Receipt", str(i + 1), I(r["dr"]), I(r["cr"]), inr(r["bal"]) + " Dr"]
    put("w01-ledger-opening-above-cols.pdf", pages_pdf([(["Made-up Traders", "Ledger: ICICI Bank A/c No " + AC, "Opening Balance as on 01-10-2026 1,00,000.00 Dr"], VT, [vt(r, i) for i, r in enumerate(R)])]), "rm")
    BZ = [(40, "Date", "l"), (110, "Vch/Bill No", "l"), (220, "Particulars", "l"), (560, "Debit(Rs.)", "r"), (670, "Credit(Rs.)", "r"), (800, "Balance", "r")]
    put("w02-busy-ledger-fixed-deposits.pdf", pages_pdf([(["Made-up Traders", "Ledger Account of Fixed Deposits with SBI", "From 01-10-2026 to 31-10-2026"], BZ, [[f(r, "%d-%m-%Y"), str(i + 1), r["narr"][:30], I(r["dr"]), I(r["cr"]), inr(r["bal"])] for i, r in enumerate(R)])]), "rm")
    VNo = [(40, "Date", "l"), (110, "Particulars", "l"), (420, "Vch No.", "l"), (560, "Debit", "r"), (670, "Credit", "r"), (800, "Balance", "r")]
    put("w03-tally-ledger-vchno-deposits.pdf", pages_pdf([(["Made-up Traders", "Ledger: Security Deposits - HDFC Bank", "1-Oct-2026 to 31-Oct-2026"], VNo, [[f(r, "%d-%m-%Y"), r["narr"][:30], str(i + 1), I(r["dr"]), I(r["cr"]), inr(r["bal"])] for i, r in enumerate(R)])]), "rm")
    return out, want


if __name__ == "__main__":
    import sys
    for k, v in make(sys.argv[1] if len(sys.argv) > 1 else "/tmp/upload-say-files").items(): print(k, os.path.getsize(v))
