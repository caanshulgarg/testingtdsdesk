"""Made-up files for tests/run_upload_progress.py (never a real document): a 12-page text PDF bank statement, the same
kind of statement as an Excel sheet and as a CSV, and a GST sales register (CSV) of a made-up client. make(dir) writes
them and returns {name: path}. Needs reportlab and openpyxl (tests/requirements.txt)."""
import os, io, csv, datetime, random
from upload_say_files import inr, statement_pdf, xlsx

ACCT, IFSC, BANK, HOLDER = "000401004321", "ICIC0004321", "ICICI Bank", "Sample Works Pvt Ltd"


def rows(n, start=datetime.date(2026, 4, 1), opening=500000.0, seed=11):
    """n made-up lines, two or three a day, with a running balance that adds up."""
    rnd, out, bal = random.Random(seed), [], opening
    for i in range(n):
        d = start + datetime.timedelta(days=i * 2 // 5)
        cr = i % 4 == 1
        amt = float(rnd.randrange(300, 9000)) + (0.5 if i % 3 == 0 else 0)
        bal = round(bal + amt if cr else bal - amt, 2)
        out.append({"date": d, "narr": ("NEFT CR MADEUP BUYER %d" % (i % 37)) if cr else ("UPI/DR/%06d/MADEUP SHOP %d" % (500000 + i, i % 53)), "dr": 0 if cr else amt, "cr": amt if cr else 0, "bal": bal})
    return out


def sheet_grid(rr):
    head = [[BANK + " - Statement of account"], ["Name : " + HOLDER], ["Account No : " + ACCT], ["IFSC : " + IFSC], [],
            ["Date", "Narration", "Withdrawal", "Deposit", "Balance"]]
    return head + [[r["date"].strftime("%d/%m/%Y"), r["narr"], r["dr"] or "", r["cr"] or "", r["bal"]] for r in rr]


def sales_rows(n, seed=5):
    rnd, out = random.Random(seed), []
    for i in range(n):
        tx = float(rnd.randrange(1000, 90000)); inter = i % 5 == 0
        g = round(tx * 0.18, 2)
        out.append(["MU/26/%04d" % (i + 1), (datetime.date(2026, 10, 1) + datetime.timedelta(days=i % 30)).strftime("%d/%m/%Y"), "Made-up Buyer %d" % (i % 41), "",
                    "Delhi" if inter else "Uttar Pradesh", "%.2f" % tx, "" if inter else "%.2f" % (g / 2), "" if inter else "%.2f" % (g / 2), "%.2f" % g if inter else "", "%.2f" % (tx + g)])
    return out


SALES_HEAD = ["Invoice Number", "Invoice Date", "Customer Name", "GSTIN", "Place of Supply", "Taxable Value", "CGST Amount", "SGST Amount", "IGST Amount", "Invoice Value"]


def make(d):
    os.makedirs(d, exist_ok=True)
    out = {}
    def put(name, data):
        p = os.path.join(d, name); open(p, "wb").write(data); out[name] = p
    put("statement-12-pages.pdf", statement_pdf(BANK, IFSC, ACCT, rows=rows(700)))
    put("statement-600-lines.xlsx", xlsx(sheet_grid(rows(600, seed=12, start=datetime.date(2026, 6, 1)))))
    b = io.StringIO(); w = csv.writer(b)
    for r in sheet_grid(rows(600, seed=13, start=datetime.date(2026, 8, 1))): w.writerow(r)
    put("statement-600-lines.csv", b.getvalue().encode())
    s = io.StringIO(); w = csv.writer(s); w.writerow(SALES_HEAD)
    for r in sales_rows(600): w.writerow(r)
    put("sales-register-600.csv", s.getvalue().encode())
    return out


if __name__ == "__main__":
    import sys
    print(make(sys.argv[1] if len(sys.argv) > 1 else "/tmp/upprog"))
