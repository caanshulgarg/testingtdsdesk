"""Made-up text bank statements, one per bank layout FinCom knows by rule (app/src/lib/bankLayout.js BANK_RULES), for
tests/run_bank_rules.js. reportlab; every name, narration, account number and amount is invented (no client data). The
IFSC on each is a real branch code's shape from the public razorpay/ifsc list (a bank's first branch), as banks print.

    python3 tests/bankrules_files.py <out dir>   writes <bank>.pdf and <bank>.json (the lines as printed) for each bank,
                                                  plus the odd cases the test names (closing_off, bal_off, unread)

Each statement: the bank's name, account, IFSC, period and opening balance above the table; the bank's own column headings
(as its PDF statement prints them), repeated on page 2; 30 lines over two pages; every fifth narration wrapped onto a
second line; the closing balance printed under the last line."""
import io, json, os, sys, datetime
from reportlab.pdfgen import canvas

W, H = 595, 842
MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
WHO = ["NIMBUS MADEUP AGENCIES", "ORBIT FAKE HARDWARE", "PEBBLE INVENTED DAIRY", "QUARTZ DUMMY MOTORS", "RIVULET MOCK PRINTS"]

def inr(v):
    s = "%.2f" % abs(v); whole, dec = s.split(".")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]; parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts) + "," + tail
    return whole + "." + dec

DF = {  # how each bank prints a date
    "dmy2": lambda d: d.strftime("%d/%m/%y"), "dmy": lambda d: d.strftime("%d/%m/%Y"), "dmy-": lambda d: d.strftime("%d-%m-%Y"),
    "dmon": lambda d: "%d %s %d" % (d.day, MON[d.month - 1], d.year), "dmon-": lambda d: "%02d-%s-%d" % (d.day, MON[d.month - 1], d.year)}

# each bank: name, IFSC, date style, balance suffix, columns left to right: (key, heading, x, kind) where kind is "l" (text,
# x its left edge) or "r" (an amount, x its right edge)
BANKS = {
    "hdfc": ("HDFC Bank", "HDFC0000001", "dmy2", "", [("date", "Date", 30, "l"), ("narr", "Narration", 72, "l"), ("ref", "Chq./Ref.No.", 250, "l"),
             ("valueDate", "Value Dt", 322, "l"), ("debit", "Withdrawal Amt.", 425, "r"), ("credit", "Deposit Amt.", 495, "r"), ("balance", "Closing Balance", 570, "r")]),
    "sbi": ("State Bank of India", "SBIN0000001", "dmon", "", [("date", "Txn Date", 30, "l"), ("valueDate", "Value Date", 82, "l"), ("narr", "Description", 134, "l"),
             ("ref", "Ref No./Cheque No.", 300, "l"), ("debit", "Debit", 445, "r"), ("credit", "Credit", 505, "r"), ("balance", "Balance", 570, "r")]),
    "icici": ("ICICI Bank", "ICIC0000001", "dmy", "", [("sno", "S No.", 24, "l"), ("valueDate", "Value Date", 48, "l"), ("date", "Transaction Date", 100, "l"),
             ("ref", "Cheque Number", 170, "l"), ("narr", "Transaction Remarks", 232, "l"), ("debit", "Withdrawal Amount (INR)", 455, "r"), ("credit", "Deposit Amount (INR)", 512, "r"), ("balance", "Balance (INR)", 572, "r")]),
    "axis": ("Axis Bank", "UTIB0000001", "dmy-", "", [("date", "Tran Date", 26, "l"), ("ref", "Chq No", 80, "l"), ("narr", "Particulars", 130, "l"),
             ("debit", "Debit", 410, "r"), ("credit", "Credit", 470, "r"), ("balance", "Balance", 535, "r"), ("br", "Init. Br", 545, "l")]),
    "kotak": ("Kotak Mahindra Bank", "KKBK0000131", "dmy-", " Cr", [("date", "Date", 30, "l"), ("narr", "Narration", 84, "l"), ("ref", "Chq/Ref No", 280, "l"),
             ("debit", "Withdrawal (Dr)", 430, "r"), ("credit", "Deposit (Cr)", 495, "r"), ("balance", "Balance", 570, "r")]),
    "pnb": ("Punjab National Bank", "PUNB0001000", "dmy", "", [("tno", "Txn No.", 22, "l"), ("date", "Txn Date", 62, "l"), ("narr", "Description", 112, "l"),
             ("branch", "Branch Name", 280, "l"), ("ref", "Cheque No.", 330, "l"), ("debit", "Dr Amount", 418, "r"), ("credit", "Cr Amount", 470, "r"), ("balance", "Balance", 526, "r"), ("valueDate", "Value Date", 532, "l")]),
    "bob": ("Bank of Baroda", "BARB0AAMBUR", "dmy-", "", [("date", "Date", 30, "l"), ("narr", "Narration", 84, "l"), ("ref", "Chq.No.", 290, "l"),
             ("debit", "Debit", 430, "r"), ("credit", "Credit", 495, "r"), ("balance", "Balance", 570, "r")]),
    "yes": ("Yes Bank", "YESB0000001", "dmy", "", [("date", "Transaction Date", 24, "l"), ("valueDate", "Value Date", 92, "l"), ("ref", "Cheque No/Reference No", 146, "l"),
             ("narr", "Description", 250, "l"), ("debit", "Withdrawals", 450, "r"), ("credit", "Deposits", 510, "r"), ("balance", "Running Balance", 572, "r")]),
    "idfc": ("IDFC First Bank", "IDFB0010201", "dmon-", "", [("date", "Transaction Date", 24, "l"), ("valueDate", "Value Date", 92, "l"), ("narr", "Particulars", 150, "l"),
             ("ref", "Cheque No.", 320, "l"), ("debit", "Debit", 440, "r"), ("credit", "Credit", 505, "r"), ("balance", "Balance", 572, "r")]),
    # headings no rule knows (a made-up co-operative bank): never read by a rule
    "unknown": ("Lotus Valley Co-operative Bank", "HDFC0000001", "dmy", "", [("date", "Posted", 30, "l"), ("narr", "Particulars", 84, "l"),
             ("debit", "Paid Out", 430, "r"), ("credit", "Paid In", 495, "r"), ("balance", "Running Total", 570, "r")]),
}

def lines(seed, n=30, opening=250000.0):
    out, bal, d = [], opening, datetime.date(2026, 4, 1)
    for i in range(n):
        k = i * 7 + seed
        cr = k % 4 == 1
        amt = round(((k * 7919) % 90000) / 3.0 + 11, 2)
        if not cr and bal - amt < 1000: cr = True
        bal = round(bal + (amt if cr else -amt), 2)
        who = WHO[k % len(WHO)]
        narr = ("NEFT CR-" if cr else "UPI/DR/") + who + "/" + str(600000000 + k * 97)
        wrap = "INVENTED NOTE " + str(i) if i % 5 == 3 else ""
        out.append({"date": d.isoformat(), "d": d, "narr": narr, "wrap": wrap, "ref": str(4000000000 + k * 13)[:10] if i % 3 == 0 else "",
                    "debit": 0 if cr else amt, "credit": amt if cr else 0, "balance": bal})
        if i % 2: d += datetime.timedelta(days=1)
    return opening, out

def pdf(bank, seed=1, closing_off=0.0, bal_off_at=None, unread_at=None):
    name, ifsc, df, suf, cols = BANKS[bank]
    opening, L = lines(seed)
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(W, H))
    def head(y):
        c.setFont("Helvetica-Bold", 6.5)
        for key, text, x, kind in cols:
            (c.drawRightString if kind == "r" else c.drawString)(x, y, text)
        return y - 14
    def top():
        c.setFont("Helvetica-Bold", 11); c.drawString(30, 800, name)
        c.setFont("Helvetica", 8)
        c.drawString(30, 786, "Account No : 9900" + "%08d" % (seed * 1234567 % 10 ** 8)); c.drawString(300, 786, "IFSC : " + ifsc)
        c.drawString(30, 774, "Statement from " + DF["dmy"](L[0]["d"]) + " to " + DF["dmy"](L[-1]["d"]))
        c.drawString(30, 762, "Opening Balance : " + inr(opening) + suf)
        if bank == "sbi":   # SBI's own lines: a balance as on a date, in cells (a date and an amount, no transaction)
            c.drawString(300, 774, "Balance as on"); c.drawString(360, 774, DF[df](L[0]["d"])); c.drawRightString(470, 774, inr(opening))
        return head(740)
    y, per, printed = top(), 22, []
    for i, r in enumerate(L):
        if i == per:
            c.setFont("Helvetica", 6); c.drawString(30, 30, "Page 1 of 2"); c.showPage(); y = head(800)
        c.setFont("Helvetica", 6.5)
        bal = r["balance"] + (1000 if bal_off_at == i else 0)
        cell = {"date": DF[df](r["d"]), "valueDate": DF[df](r["d"]), "narr": r["narr"], "ref": r["ref"], "sno": str(i + 1), "tno": "T" + str(900 + i), "branch": "MADEUP BR", "br": "0%03d" % (i % 7),
                "debit": inr(r["debit"]) if r["debit"] else "", "credit": inr(r["credit"]) if r["credit"] else "", "balance": inr(bal) + suf}
        if unread_at == i: cell["debit" if r["debit"] else "credit"] = inr(r["debit"] or r["credit"])[:-1] + "O"   # an amount misprinted (its last digit a letter): no reader can take it
        for key, text, x, kind in cols:
            if cell.get(key): (c.drawRightString if kind == "r" else c.drawString)(x, y, cell[key])
        if r["wrap"]:
            y -= 8; nx = [x for key, _, x, _k in cols if key == "narr"][0]; c.drawString(nx, y, r["wrap"])
        printed.append({"date": r["date"], "narr": r["narr"] + (" " + r["wrap"] if r["wrap"] else ""), "debit": r["debit"], "credit": r["credit"], "balance": bal})
        y -= 11
    c.setFont("Helvetica-Bold", 7); c.drawString(30, y - 6, "Closing Balance : " + inr(L[-1]["balance"] + closing_off) + suf)
    if bank == "sbi":
        c.drawString(30, y - 18, "Available Balance as of"); c.drawString(140, y - 18, DF[df](L[-1]["d"])); c.drawRightString(260, y - 18, inr(L[-1]["balance"]))
    c.setFont("Helvetica", 6); c.drawString(30, 30, "Page 2 of 2")
    c.save()
    return buf.getvalue(), {"bank": name, "ifsc": ifsc, "opening": opening, "closing": round(L[-1]["balance"] + closing_off, 2), "lines": printed}

if __name__ == "__main__":
    out = sys.argv[1]; os.makedirs(out, exist_ok=True)
    cases = [(b, b, {}) for b in BANKS] + [("closing_off", "hdfc", {"closing_off": 500.0}), ("bal_off", "sbi", {"bal_off_at": 9}), ("unread", "axis", {"unread_at": 12})]
    for tag, bank, kw in cases:
        data, truth = pdf(bank, **kw)
        open(os.path.join(out, tag + ".pdf"), "wb").write(data)
        json.dump(truth, open(os.path.join(out, tag + ".json"), "w"), indent=1)
    print("wrote", len(cases), "statements to", out)
