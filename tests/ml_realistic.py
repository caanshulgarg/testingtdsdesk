"""Made-up but realistic bank lines for the nightly learning job (server/ml-nightly/train.py): several clients, a year of
Indian bank narrations (UPI, NEFT, RTGS, IMPS, ACH, card POS, cheque, ATM, charges, interest, GST / TDS challans) in each
client's bank's own format, repeated payees (a few often, most rarely, new ones all year), party ledgers and expense
heads, payees booked to two ledgers, a few that change ledger mid-year, cheque deposits with no name, 1% mislabelled.
Rows are shaped as train.read_client gives them: (features, label, event, decided_at, item_ref). Nothing real.

  python3 ml_realistic.py [old_train.py] new_train.py    the before / after table (top-1, top-3, coverage and accuracy at >= 98%;
                                                       ceiling: holdout lines whose ledger had 3+ earlier lines, the most top-1 can be)"""
import datetime, random

FIRST = "RAMESH SURESH MAHESH ANIL SUNIL PRIYA NEHA POOJA AMIT ROHIT VIKAS DEEPAK SANJAY RAJESH KAVITA ANJALI MANOJ ARUN VIJAY SEEMA".split()
LAST = "KUMAR SHARMA VERMA GUPTA PATEL SINGH YADAV JAIN AGARWAL REDDY NAIR IYER MEHTA SHAH JOSHI MISHRA RAO DAS".split()
TRADE = "TRADERS ENTERPRISES INDUSTRIES AGENCIES STEELS SUPPLIERS CORPORATION SOLUTIONS LOGISTICS PACKAGING CHEMICALS TEXTILES".split()
PRE = "SHREE SRI OM SAI BALAJI GANESH LAXMI KRISHNA JAI MAA DURGA ANAND GLOBAL PRIME UNITED STAR NEW ROYAL VISHAL SHIV".split()
EXP = ["Purchase Account", "Freight Inward", "Repairs And Maintenance", "Professional Fees", "Advertisement", "Printing And Stationery", "Packing Material",
       "Conveyance", "Staff Welfare", "Office Expenses", "Computer Expenses", "Travelling Expenses", "Job Work Charges", "Consumables"]
BANKS = {"HDFC": "HDFC0001234", "ICICI": "ICIC0000104", "SBI": "SBIN0004567", "AXIS": "UTIB0000321", "KOTAK": "KKBK0000958"}
APPS = ["okaxis", "ybl", "oksbi", "okhdfcbank", "paytm", "ibl", "axl"]


def _ref(r, n): return str(r.randrange(10 ** (n - 1), 10 ** n))


def _name(r, company):
    return ("%s %s %s" % (r.choice(PRE), r.choice(PRE), r.choice(TRADE)) if r.random() < .4 else "%s %s" % (r.choice(PRE), r.choice(TRADE))) if company \
        else "%s %s" % (r.choice(FIRST), r.choice(LAST))


def _title(n): return " ".join(w.capitalize() for w in n.split())


def _narr(r, bank, mode, d, name, handle, note):
    """the narration as the client's bank prints it (names cut at 20 letters by some banks)"""
    cut = name[:r.choice([20, 20, 16, 35])]
    ifsc, other = BANKS[bank], r.choice(list(BANKS.values()))
    if mode == "UPI":
        return {"HDFC": "UPI-%s-%s-%s-%s-%s" % (cut, handle, other[:4] + "0" + _ref(r, 6), _ref(r, 12), note or "UPI"),
                "ICICI": "UPI/%s/%s/%s/%s" % (_ref(r, 12), note or "Payment from Ph", handle, r.choice(list(BANKS))),
                "SBI": "BY TRANSFER-UPI/%s/%s/%s/%s/%s/%s" % ("DR" if d == "out" else "CR", _ref(r, 12), cut, other[:4], handle, note or "UPI"),
                "AXIS": "UPI/P2A/%s/%s/%s/%s" % (_ref(r, 12), cut, r.choice(list(BANKS)), note or "NA"),
                "KOTAK": "UPI/%s/%s/%s/%s" % (cut, _ref(r, 12), note or "UPI", handle)}[bank]
    if mode in ("NEFT", "RTGS"):
        utr = other[:4] + ("N" if mode == "NEFT" else "R") + _ref(r, 11)
        if d == "in":
            return r.choice(["%s CR-%s-%s-%s-%s" % (mode, other, cut, "FINCOM DEMO", utr), "BY TRANSFER-%s*%s*%s*%s" % (mode, other, utr, cut), "%s/%s/%s" % (mode, utr, cut)]) \
                if bank != "SBI" else "BY TRANSFER-%s*%s*%s*%s" % (mode, other, utr, cut)
        return {"SBI": "TO TRANSFER-%s/%s/%s/%s" % (mode, utr, cut, note or "")}.get(bank, "%s-%s-%s-%s-%s" % (mode, other, cut, note or "PAYMENT", utr))
    if mode == "IMPS":
        return r.choice(["IMPS/P2A/%s/%s/%s/%s" % (_ref(r, 12), cut, r.choice(list(BANKS)), note or ""), "MMT/IMPS/%s/%s/%s/%s" % (_ref(r, 12), note or "IMPS", cut, other[:4])])
    if mode == "CHQ":
        c = _ref(r, 6)
        if d == "in": return r.choice(["BY CLG %s %s" % (c, r.choice(list(BANKS))), "CHQ DEP/%s/%s" % (c, r.choice(["MUMBAI", "PUNE", "DELHI"]))])   # no name: realistic and hard
        return r.choice(["CHQ PAID-MICR CTS-%s-%s" % (r.choice(["MUMBAI", "PUNE", "DELHI"]), cut), "TO CLG %s %s" % (c, cut), "CLG/%s/%s" % (cut, c)])
    raise ValueError(mode)


def client(seed, bank, n, vendors, customers, party_ledgers):
    """one client's year of lines, in date order"""
    r = random.Random(seed)
    start = datetime.date(2025, 12, 1)
    pay = []   # (weight, payee dict)
    def payee(kind, company, ledger, mode, alt=None):
        nm = _name(r, company)
        h = "%s%s@%s" % (nm.split()[0].lower(), r.choice(["", ".", "_"]) + nm.split()[-1][:3].lower() if r.random() < .6 else _ref(r, 2), r.choice(APPS))
        return {"kind": kind, "name": nm, "handle": h, "mode": mode, "ledger": ledger, "alt": alt, "drift": None,
                "amt": r.choice([10 ** r.uniform(2.3, 5.5)]), "round": r.random() < .35, "since": 0}
    for i in range(vendors):
        company = r.random() < .7
        led = _title(_name(r, True)) if party_ledgers and company else r.choice(EXP)
        p = payee("vendor", company, led, r.choice(["NEFT", "NEFT", "UPI", "UPI", "IMPS", "RTGS", "CHQ"]))
        if r.random() < .15: p["alt"] = (r.choice(EXP), r.uniform(.15, .4))          # booked elsewhere some of the time
        if r.random() < .05: p["drift"] = r.choice(EXP)                                # changes ledger mid-year
        p["since"] = 0 if i < vendors * .6 else r.randrange(365)                       # new payees keep arriving
        pay.append((1 / (i + 1) ** .8, p))
    for i in range(customers):
        p = payee("customer", r.random() < .85, None, r.choice(["NEFT", "NEFT", "RTGS", "IMPS", "UPI", "CHQ"]))
        p["ledger"] = _title(p["name"]) if party_ledgers else "Sales Receipts"
        p["since"] = 0 if i < customers * .6 else r.randrange(365)
        pay.append((1.5 / (i + 1) ** .8, p))
    staff = [_name(r, False) for _ in range(r.randrange(3, 12))]
    landlord, utils = _name(r, False), r.sample([("TATA POWER", "Electricity Charges"), ("BSES RAJDHANI", "Electricity Charges"), ("AIRTEL", "Telephone Expenses"),
                                                ("JIO", "Telephone Expenses"), ("MAHANAGAR GAS", "Office Expenses"), ("ICICI PRU LIFE", "Insurance"), ("HDFC ERGO", "Insurance")], 4)
    merchants = [("AMAZON PAY INDIA", ["Office Expenses", "Computer Expenses", "Staff Welfare"]), ("SWIGGY", ["Staff Welfare"]), ("ZOMATO", ["Staff Welfare", "Business Promotion"]),
                 ("UBER INDIA", ["Conveyance"]), ("IRCTC", ["Travelling Expenses"]), ("MAKEMYTRIP", ["Travelling Expenses"]), ("FLIPKART", ["Office Expenses", "Computer Expenses"]),
                 ("INDIAN OIL", ["Vehicle Running Expenses"]), ("DMART", ["Office Expenses", "Staff Welfare"])]
    W = [w for w, _ in pay]
    rows, day = [], 0
    def add(d, f, label):
        f.update(date=d.isoformat())
        if r.random() < .01: label = r.choice(EXP)                                     # booked wrong by a person
        rows.append((f, label, "confirm", datetime.datetime.combine(d, datetime.time(10)) + datetime.timedelta(seconds=len(rows)), "rl-%d-%d" % (seed, len(rows))))
    for i in range(n):
        d = start + datetime.timedelta(days=int(365 * i / n))
        doy = (d - start).days
        x = r.random()
        if x < .62:
            p = r.choices([q for _, q in pay], W)[0]
            while p["since"] > doy: p = r.choices([q for _, q in pay], W)[0]
            dr = "out" if p["kind"] == "vendor" else "in"
            amt = round(p["amt"] * r.uniform(.3, 2.5), -2 if p["round"] else 0) or 100
            label = p["ledger"]
            if p["alt"] and r.random() < p["alt"][1]: label = p["alt"][0]
            if p["drift"] and doy > 200: label = p["drift"]
            note = r.choice(["", "", "INV " + _ref(r, 4), "PAYMENT", "BILL " + _ref(r, 3), "ADVANCE", d.strftime("%b").upper()])
            add(d, {"narr": _narr(r, bank, p["mode"], dr, p["name"], p["handle"], note), "amt": amt, "dir": dr, "mode": p["mode"]}, label)
        elif x < .70:
            m, labels = r.choice(merchants)
            add(d, {"narr": r.choice(["POS %sXXXXXX%s %s" % (_ref(r, 4), _ref(r, 4), m), "VPS/%s/%s/%s" % (m[:12], _ref(r, 6), d.strftime("%d%m%y")),
                                     "ECOM PUR/%s/%s" % (m, _ref(r, 10))]), "amt": round(r.uniform(150, 9000), 2), "dir": "out", "mode": "CARD"}, r.choice(labels))
        elif x < .78:
            s = r.choice(staff)
            add(d, {"narr": r.choice(["NEFT-%s-%s-SALARY %s-%s" % (BANKS[bank], s, d.strftime("%b %Y").upper(), _ref(r, 10)), "IMPS/P2A/%s/%s/SALARY" % (_ref(r, 12), s),
                                     "SALARY FOR %s" % d.strftime("%B %Y").upper()]), "amt": r.choice([18000, 22500, 25000, 32000, 45000]), "dir": "out", "mode": "NEFT"}, "Salary")
        elif x < .81:
            add(d, {"narr": r.choice(["IMPS/P2A/%s/%s/RENT %s" % (_ref(r, 12), landlord, d.strftime("%b").upper()), "RENT FOR %s %s" % (d.strftime("%b").upper(), landlord[:12])]),
                    "amt": 45000, "dir": "out", "mode": "IMPS"}, "Rent")
        elif x < .86:
            u, led = r.choice(utils)
            add(d, {"narr": r.choice(["ACH D- TP ACH %s-%s" % (u, _ref(r, 9)), "BILLPAY/%s/%s" % (u, _ref(r, 10)), "BBPS/%s/%s" % (_ref(r, 12), u)]),
                    "amt": round(r.uniform(400, 25000), 2), "dir": "out", "mode": "ACH"}, led)
        elif x < .90:
            add(d, r.choice([{"narr": "CHRG/SMS ALERT CHARGES QTR %s" % d.strftime("%b%y").upper(), "amt": 17.7, "dir": "out"},
                             {"narr": "IMPS CHARGES INCL GST %s" % _ref(r, 8), "amt": 5.9, "dir": "out"}, {"narr": "DEBIT CARD ANNUAL FEE %s" % _ref(r, 4), "amt": 590, "dir": "out"},
                             {"narr": "NEFT CHRGS %s" % _ref(r, 6), "amt": 2.95, "dir": "out"}]), "Bank Charges")
        elif x < .93:
            gst = r.random() < .6
            add(d, {"narr": ("GST CPIN %s %s" % (_ref(r, 14), bank)) if gst else "TDS CHALLAN 281 %s ITNS" % _ref(r, 7), "amt": round(r.uniform(2000, 90000)), "dir": "out", "mode": "NEFT"},
                "GST Payable" if gst else "TDS Payable")
        elif x < .95:
            add(d, {"narr": r.choice(["INT.PD:%s TO %s" % ((d - datetime.timedelta(90)).strftime("%d-%m-%y"), d.strftime("%d-%m-%y")), "CREDIT INTEREST CAPITALISED"]),
                    "amt": round(r.uniform(50, 3000), 2), "dir": "in"}, "Bank Interest")
        elif x < .98:
            add(d, {"narr": r.choice(["ATM WDL/NWD %s %s" % (_ref(r, 6), r.choice(["MG ROAD", "ANDHERI", "SECTOR 18"])), "CASH WDL SELF %s" % _ref(r, 6)]),
                    "amt": r.choice([5000, 10000, 20000]), "dir": "out", "mode": "CASH"}, "Cash")
        else:
            add(d, {"narr": "IB FUNDS TRANSFER TO %sXXXX%s" % (_ref(r, 4), _ref(r, 4)), "amt": r.choice([50000, 100000, 200000]), "dir": r.choice(["out", "in"])}, "OD Account")
    return rows


CLIENTS = [("rA trader, HDFC", 11, "HDFC", 900, 60, 40, True), ("rB services, ICICI", 12, "ICICI", 1600, 40, 25, False),
           ("rC distributor, SBI", 13, "SBI", 3500, 180, 120, True), ("rD small shop, AXIS", 14, "AXIS", 450, 30, 15, True),
           ("rE manufacturer, KOTAK", 15, "KOTAK", 6000, 250, 160, True), ("rF consultant, HDFC", 16, "HDFC", 700, 25, 30, False)]


def clients():
    return {c[0]: client(*c[1:]) for c in CLIENTS}


def measure(train, rows):
    """the last 20% by date, scored by a model trained on the rest (train.evaluate when it says at98, else the same by hand)"""
    import numpy as np
    F, y = [x[0] for x in rows], [x[1] for x in rows]
    cut = int(len(rows) * .8)
    m = train.evaluate(F, y, cut)
    if "at98" not in m:   # the job before calibration: its raw certainty at >= 98%
        mdl = train.Model().fit(F[:cut], y[:cut])
        P = mdl.proba(F[cut:]); ok = np.array(mdl.classes)[P.argmax(1)] == np.array(y[cut:]); at = P.max(1) >= .98
        m["at98"] = {"coverage": float(at.mean()), "accuracy": float(ok[at].mean()) if at.any() else None}
    return m


if __name__ == "__main__":
    import collections, importlib.util, sys, resource
    mods = []
    for i, p in enumerate(sys.argv[1:]):
        spec = importlib.util.spec_from_file_location("train%d" % i, p); m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); mods.append(m)
    tc = 0
    pct = lambda v: "-" if v is None else "%.1f%%" % (v * 100)
    data = clients()
    print("| client | lines | holdout | ceiling | " + " | ".join("%s top-1 | top-3 | cov@98 | acc@98" % ("before" if i == 0 and len(mods) > 1 else "after") for i in range(len(mods))) + " |")
    tot = [[0, 0, 0, 0, 0] for _ in mods]
    for name, rows in data.items():
        cells = []
        for j, mod in enumerate(mods):
            m = measure(mod, rows); a = m["at98"]; h = m["holdout"]
            cells += [pct(m["all_top1"]), pct(m["all_top3"]), pct(a["coverage"]), pct(a["accuracy"])]
            t = tot[j]; t[0] += h; t[1] += m["all_top1"] * h; t[2] += m["all_top3"] * h; n98 = a["coverage"] * h; t[3] += n98; t[4] += (a["accuracy"] or 0) * n98
        seen = collections.Counter(x[1] for x in rows[:len(rows) - h])
        ceil = sum(seen[x[1]] >= 3 for x in rows[len(rows) - h:]); tc += ceil
        print("| %s | %d | %d | %s | %s |" % (name, len(rows), h, pct(ceil / h), " | ".join(cells)))
    print("| all | %d | %d | %s | %s |" % (sum(map(len, data.values())), tot[0][0], pct(tc / tot[0][0]), " | ".join("%s | %s | %s | %s" % (pct(t[1] / t[0]), pct(t[2] / t[0]), pct(t[3] / t[0]), pct(t[4] / t[3] if t[3] else None)) for t in tot)))
    print("peak %.0f MB" % (resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / 1024), file=sys.stderr)
