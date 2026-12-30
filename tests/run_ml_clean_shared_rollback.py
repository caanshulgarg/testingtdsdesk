"""python3 run_ml_clean_shared_rollback.py - unit tests (no database) for server/ml-nightly/train.py's 20-Dec-2026 items:
the bank narration cleaner (clean: channel + one counterparty token, on made-up narrations in HDFC, ICICI, SBI, Axis and
Kotak formats), the shared model's owner rule (a pattern only when 3+ different clients have it; 2 are not enough; no
client string ever in it) and the automatic rollback decision (rollback_why). Made-up data only."""
import os, re, sys, datetime
from collections import Counter
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))

# 1. the cleaner: (narration, channel, counterparty)
CASES = [
    # UPI, every bank's own layout
    ("UPI/PAYTM/9876543210@ybl/SWIGGY/412345678901", "upi", "swiggy"),
    ("UPI-SWIGGY-swiggy.stores@axb-UTIB0000321-412345678901-UPI", "upi", "swiggy"),                       # HDFC
    ("UPI-RAMESH KUMAR-ramesh.kum@okaxis-SBIN0012345-412345678901-INV 2231", "upi", "rameshkumar"),       # HDFC
    ("UPI-SHREE BALAJI TRA-shreebal@ybl-HDFC0012345-412345678901-PAYMENT", "upi", "shreebalajit"),        # HDFC, name cut at 16
    ("UPI-SHREE BALAJI TRADERS-shreebal@ybl-HDFC0012345-412345678901-NOV", "upi", "shreebalajit"),        # the same payee, cut at 20
    ("UPI/412345678901/Payment from Ph/ramesh.k@okaxis/HDFC", "upi", "rameshk"),                         # ICICI: no name, the VPA's letters
    ("UPI/412345678901/NA/swiggy.stores@axb/ICICI", "upi", "swiggystores"),                               # ICICI
    ("UPI/412345678901/Sent using Paytm/9876543210@paytm/SBI", "upi", ""),                               # ICICI: a phone number VPA
    ("UPI/412345678901/ZOMATO ORDER/zomato@hdfcbank/HDFC", "upi", "zomato"),                             # ICICI with a merchant
    ("BY TRANSFER-UPI/DR/412345678901/PRIYA SHARMA/SBIN/priya.sha@oksbi/UPI", "upi", "priyasharma"),      # SBI
    ("TO TRANSFER-UPI/DR/412345678901/AMIT PATEL/HDFC/amitp@okhdfcbank/RENT NOV", "upi", "amitpatel"),    # SBI
    ("BY TRANSFER-UPI/CR/412345678901/NEHA GUPTA/ICIC/neha@ibl/Payment", "upi", "nehagupta"),            # SBI
    ("UPI/P2A/412345678901/VIKAS JAIN/HDFC/NA", "upi", "vikasjain"),                                    # Axis
    ("UPI/P2M/412345678901/BIGBASKET/ICICI/ORDER", "upi", "bigbasket"),                                 # Axis
    ("UPI/ANJALI MEHTA/412345678901/UPI/anjali.m@okaxis", "upi", "anjalimehta"),                        # Kotak
    ("UPI/OM SAI AGENCIES/412345678901/BILL 221/omsai@ybl", "upi", "omsaiagencie"),                     # Kotak
    ("UPI/DMART/412345678901/NA/dmart@yesbank", "upi", "dmart"),                                        # Kotak
    # NEFT / RTGS
    ("NEFT-HDFC0001234-ABC TRADERS PVT LTD-INV 2231-N123456789", "neft", "abctraders"),
    ("NEFT CR-ICIC0000104-GLOBAL STEELS-FINCOM DEMO-ICICN12345678901", "neft", "globalsteels"),
    ("BY TRANSFER-NEFT*SBIN0004567*SBINN12345678901*KRISHNA TEXTILES", "neft", "krishnatexti"),
    ("TO TRANSFER-NEFT/SBINN12345678901/UNITED PACKAGING/PAYMENT", "neft", "unitedpackag"),
    ("NEFT/AXISN12345678901/SAI LOGISTICS", "neft", "sailogistics"),
    ("RTGS-UTIB0000321-ROYAL CHEMICALS-PAYMENT-UTIBR12345678901", "rtgs", "royalchemica"),
    ("RTGS CR-KKBK0000958-PRIME INDUSTRIES-FINCOM DEMO-KKBKR52024121900012345", "rtgs", "primeindustr"),
    ("NEFT-HDFC0001234-M/S JAI MAA ENTERPRISES-ADVANCE-N123456789", "neft", "jaimaaenterp"),
    # IMPS
    ("IMPS/P2A/412345678901/SANJAY RAO/HDFC/SALARY", "imps", "sanjayrao"),
    ("MMT/IMPS/412345678901/IMPS/DEEPAK DAS/UTIB", "imps", "deepakdas"),
    ("IMPS-412345678901-KAVITA IYER-SBIN-XXXXXXXX1234-RENT", "imps", "kavitaiyer"),
    # ACH / NACH / ECS, bills
    ("ACH D- TP ACH TATA POWER-123456789", "ach", "tatapower"),
    ("NACH DR/BAJAJ FINANCE LTD/ICIC7021102200012345", "ach", "bajajfinance"),
    ("ECS/LIC OF INDIA/123456789/DEC2026", "ach", "lic"),
    ("ACH/HDFC LIFE INSURANCE/0001234567", "ach", "lifeinsuranc"),
    # cards
    ("POS 4321XXXXXX1234 AMAZON RETAIL", "card", "amazon"),
    ("VPS/SWIGGY/123456/191226", "card", "swiggy"),
    ("ECOM PUR/FLIPKART INTERNET/1234567890", "card", "flipkartinte"),
    ("PCA/RELIANCE DIGITAL/MUMBAI/221226", "card", "reliancedigi"),
    # cash, cheque, charges, interest, transfers
    ("ATM WDL/NWD 123456 MG ROAD", "cash", "mgroad"),
    ("CASH WDL SELF 123456", "cash", ""),
    ("BY CLG 663080 SBI", "cheque", ""),
    ("CHQ PAID-MICR CTS-MUMBAI-UNITED PACKAGING", "cheque", "unitedpackag"),
    ("CHQ DEP/123456/PUNE", "cheque", ""),
    ("CHRG/SMS ALERT CHARGES QTR DEC26", "charges", "smsalertqtr"),
    ("INT.PD:01-09-26 TO 30-11-26", "interest", ""),
    ("IB FUNDS TRANSFER TO 1234XXXX5678", "transfer", ""),
    ("GST CPIN 12345678901234 HDFC", "", "gstcpin"),
    ("ESIC CHALLAN 99887766", "", "esicchallan"),
]
bad = [(n, train.clean(n), (c, p)) for n, c, p in CASES if train.clean(n) != (c, p)]
ok(len(CASES) >= 40 and not bad, "clean: %d made-up narrations (HDFC, ICICI, SBI, Axis, Kotak; UPI, NEFT, RTGS, IMPS, ACH, card, cash, cheque, charges): channel and counterparty%s"
   % (len(CASES), "".join("\n         %r -> %r, wanted %r" % x for x in bad)))
ok(train.clean(None) == ("", "") and train.clean("") == ("", ""), "clean: an empty narration gives nothing")
ok(not any(re.search(r"\d|@", train.clean(n)[1]) for n, _, _ in CASES), "clean: never a number, reference, phone number or VPA in the counterparty")

# the model keeps the raw text features beside the token, and the A/B switch turns the token off
f = {"narr": "UPI/PAYTM/9876543210@ybl/SWIGGY/412345678901", "dir": "out", "amt": 250}
pr = train.parse(f["narr"]) + (train.clean(f["narr"])[1],)
ok("ct=swiggy|out" in train.meta(f, pr) and "cp=swiggy|out" in train.meta(f, pr) and train.keys(f, pr).get("ct") == "ct:swiggy|out", "features: the cleaned token (ct) beside the raw payee (cp) and text")
ok("ct" not in train.keys(f, train.parse(f["narr"])), "   without CLEAN (the A/B's old model) no ct key")

# 2. the shared model: 3+ different clients, no client string
def row(narr, label, i, d="out", name=""):
    return ({"narr": narr, "dir": d, "date": "2026-%02d-%02d" % (4 + i % 8, 1 + i % 28), "name": name, "vtype": "Payment"}, label, "confirm", datetime.datetime(2026, 4, 1) + datetime.timedelta(days=i), "r%d" % i)
def client_rows(esi_ledger, party, extra=()):
    rows = [row("ESIC CHALLAN %d" % (10**6 + i), esi_ledger, i) for i in range(10)]
    rows += [row("NEFT-HDFC0001234-%s-PAYMENT-N%d" % (party, 10**8 + i), party.title() + " Ledger", 20 + i) for i in range(10)]
    rows += [row("UPI/%s/412345678901/RENT/x@ybl" % party, "Office Rent", 40 + i) for i in range(10)]
    rows += list(extra)
    return rows
heads = lambda esi: {esi: "ESI Payable", "Office Rent": "Rent", "Fuel Exp": "Fuel"}
zoom = [row("ZOOMCAR TRIP %d" % (10**5 + i), "Fuel Exp", 60 + i) for i in range(10)]
C = {("f1", "c1"): train.shared_client(client_rows("ESIC Payable", "RAMESHWAR STEELS", zoom), heads("ESIC Payable")),
     ("f1", "c2"): train.shared_client(client_rows("ESI Contribution", "KAMDHENU TRADERS", zoom), heads("ESI Contribution")),   # same firm, another client
     ("f2", "c3"): train.shared_client(client_rows("Employees State Insurance", "SURYODAY AGENCIES"), heads("Employees State Insurance"))}
pats = train.shared_patterns({k: x[:2] for k, x in C.items()})
tk = {(p[0], p[1], p[2]): p for p in pats}
ok(("esic", "out", "ESI Payable") in tk and tk[("esic", "out", "ESI Payable")][3] == 3, "shared: ESIC -> ESI Payable, seen in 3 clients (two of them in one firm: clients count, not firms)")
ok(not any(t[0].startswith("zoomcar") for t in tk), "shared: ZOOMCAR -> Fuel, seen in 2 clients only, is excluded")
pats2 = train.shared_patterns({k: x[:2] for k, x in list(C.items())[:2]})
ok(not pats2, "shared: with 2 clients nothing at all is learnt (%s)" % pats2)
client_words = {"rameshwar", "steels", "kamdhenu", "traders", "suryoday", "agencies", "contribution", "employees", "state", "insurance", "office", "ledger"}
allc = set()
for x in C.values():
    allc |= {w for (t, _, _) in x[0] for w in t.split()}
ok(not (allc & (client_words - train.GENERIC)), "shared: no party name (NEFT / UPI counterparty) or client ledger word is ever counted (%s)" % sorted(allc & client_words))
ok(all(re.fullmatch(r"[a-z]{2,}( [a-z]{2,})?", p[0]) and set(p[0].split()) <= train.ALLOW and len(p) == 7 for p in pats), "shared: a pattern is allow-list words, a direction, a head and counts only")
# the reviewer's narrations: no name ever becomes a token, while the generic word still does
for n in ["SALARY ANSHUL GARG", "To Rent Mehta Properties", "INB/GUPTA AND SONS/RENT", "NEFT-HDFC0001234-RAJESH KUMAR-SHARMA TRADERS-RENT NOV-N123456789",
          "UPI/RAMESH/412345678901/SALARY/ramesh@okaxis", "IMPS/P2A/412345678901/PRIYA NAIR/HDFC/RENT DEC"]:
    t = train.stoks(n)
    ok(all(set(x.split()) <= train.ALLOW for x in t) and not ({"anshul", "garg", "mehta", "properties", "gupta", "sons", "rajesh", "kumar", "sharma", "traders", "ramesh", "priya", "nair"} & {w for x in t for w in x.split()}),
       "shared tokens of %r: allow-list words only, no name (%s)" % (n, sorted(t)))
ok("anshul" not in train.ALLOW and "garg" not in train.ALLOW and {"rent", "salary", "gst", "esic", "swiggy"} <= train.ALLOW and len(train.ALLOW) > 100,
   "shared_words.txt: %d generic words and public brands, no person's name" % len(train.ALLOW))
ok(train.shared_words("/nonexistent") == frozenset(), "   no allow-list file: nothing (the shared model learns nothing)")
names_c = {("f", "c%d" % i): train.shared_client([row("SALARY ANSHUL GARG %d" % j, "Salary Payable", j) for j in range(5)], {"Salary Payable": "Salary Payable"}) for i in range(3)}
np_ = train.shared_patterns({k: x[:2] for k, x in names_c.items()})
ok({p[0] for p in np_} == {"salary"} and np_[0][3] == 3, "   one name in 3 clients never passes; the list word 'salary' does, with 3 clients (%s)" % np_)
ok(("rent", "out", "Rent") in tk, "   while the generic word of a UPI rent line (RENT -> Rent) is kept")
n, cov, prec = train.shared_holdout(C)
ok(n > 0 and cov is not None and prec == 1.0, "shared: holdout (first 80%% by date -> last 20%%): %d lines, coverage %.2f, precision %.2f" % (n, cov or 0, prec or 0))
kept = {("f2", "c9"): ({"ESIC Contribution": "ESI Payable"}, Counter({"ESIC Contribution": 1}), [("o1", {"narr": "ESIC CHALLAN 5555", "dir": "out"}), ("o2", {"narr": "UPI/X/1/okaxis", "dir": "out"})])}
sp = train.shared_predict(train.by_token(pats), *[kept[("f2", "c9")][i] for i in (2, 0, 1)])
ok(sp and sp[0][:3] == ("o1", "ESIC Contribution", "ESI Payable") and sp[0][3] <= 0.979 and len(sp) == 1, "shared: a cold-start client's line gets its OWN ledger of the head, under 98%% (%s)" % sp)

# 3. rollback decision
R = train.rollback_why
g = {"all_top1": 0.90, "at98": {"accuracy": 0.985}}
ok(R(g, {"all_top1": 0.86, "at98": {"accuracy": 0.99}}) and "top-1 fell from 90.0% to 86.0%" in R(g, {"all_top1": 0.86, "at98": {"accuracy": 0.99}}), "rollback: top-1 down more than 3 points")
ok(R(g, {"all_top1": 0.871, "at98": {"accuracy": 0.99}}) is None and R(g, {"all_top1": 0.87, "at98": {"accuracy": 0.99}}) is None, "   down 3 points or less: kept")
ok("accuracy at 98%" in (R(g, {"all_top1": 0.91, "at98": {"accuracy": 0.97}}) or ""), "rollback: the >= 98% bucket falls under 98% right where it was >= 98%")
ok(R({"all_top1": 0.9, "at98": {"accuracy": 0.96}}, {"all_top1": 0.9, "at98": {"accuracy": 0.95}}) is None, "   it was under 98% already: not a rollback")
ok(R(g, {"all_top1": 0.9, "at98": {"accuracy": None}}) is None, "   nothing at 98% tonight (nothing would auto-fill): not a rollback")
ok(R(None, {"all_top1": 0.1}) is None and R({}, {"all_top1": 0.1}) is None, "   no last good model (first night): kept")
g0 = {"all_top1": 0.90, "at98": {"accuracy": 0.96}}   # (a last good model whose >= 98% bucket was proven is held: run_ml_fix_1227.py)
ok(R(g0, {"all_top1": 0.5}, streak=train.ROLLBACK_MAX) is None and R(g0, {"all_top1": 0.5}, streak=train.ROLLBACK_MAX - 1), "   never more than %d nights in a row" % train.ROLLBACK_MAX)
ok(R(g, {"all_top1": 0.9, "at98": {"accuracy": 0.5}}, at98=False) is None, "   tasks and the shared model: top-1 (precision) only")
# the decision after a client's models ran (finish): a rolled-back night writes no suggestions
train.ROLLBACK_ON = True
rr = [({"narr": "UPI/P%d/%d" % (i % 4, i), "amt": 100, "dir": "out", "key": "upi:p%d" % (i % 4), "date": "2026-01-%02d" % (1 + i % 28)}, "L%d" % (i % 4), "confirm", None, i) for i in range(200)]   # 40 holdout lines: over ROLLBACK_MIN (fewer: too few to judge, run_ml_fix_1230.py)
run = lambda streak=0: train.finish({"all_top1": 1.5}, streak, 0, *train.learn({"all_top1": 1.5}, rr, [("x", {"narr": "UPI/P1/9", "dir": "out"})], "v"))
m, learned, preds = run()
ok(m["status"] == "rolled_back" and "top-1 fell" in m["error"] and preds == [] and learned == [], "finish: a worse night is 'rolled_back', with no suggestions to write (%s)" % m.get("error"))
m, _, preds = run(streak=3)
ok(m["status"] == "ok" and preds, "   the 4th night in a row: tonight's model is kept")
ok("ab" in m and set(m["ab"]) == {"old", "new"} and m["model"]["ab"] == m["ab"], "learn: the A/B (without and with the cleaned token, same holdout) is in model->'ab'")
ok(m["model"]["served_model"] == "linear" and set(m["model"]["models"]) >= {"linear", "trees"}, "finish: the models measured side by side, the linear one served (%s)" % sorted(m["model"]["models"]))
m, _, _ = train.finish({"all_top1": 0.5, "served": {"all_top1": 1.5}}, 0, 0, *train.learn(None, rr, [], "v"))
ok(m["status"] == "rolled_back", "   rollback compares the served model's numbers with the last good night's served ones")

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
