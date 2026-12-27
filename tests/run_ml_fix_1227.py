"""python3 run_ml_fix_1227.py - unit tests (no database) for server/ml-nightly/train.py's 27-Dec-2026 fixes, on made-up
data only: the cleaner never takes a bank's own code (ICICI's INF / INFT / BIL / VIN / GIB / NFS, a statement's AM / PM
time) for the counterparty; one cleaned token shared by many ledgers never drags every line to the last ledger booked (the
cliff a client hit when 3 lines in a row went to one ledger: 70% without the token, 50% with it); the rollback limit
never replaces a last good model with a proven >= 98% bucket by one clearly worse; the Suspense matcher takes SUSPENS /
SUSPENCES and nothing else."""
import os, sys, datetime
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))

# 1. the cleaner: a bank's own code or a statement's time is never the counterparty
CASES = [
    ("INF/NEFT/IN42600000000001/HDFC0001234/700 11111 /Travel advance /DemoPayeeA", "neft", "travel"),
    ("INF/INFT/040000000001/to petty cash /DEMOCOPC", "cash", "petty"),
    ("INF/INFT/040000000002/77700000 /DEMOPAYEE/DEMO JUL 2026 Salary", "", "demopayee"),
    ("BIL/ONL/001200000001/Demotel B2B/demotel bill", "", "demotel"),
    ("VIN/DEMOSHOPIN   /202607300000/620000000001/", "", "demoshopin"),
    ("GIB/002000000001/GST /26100000000001", "", "gst"),
    ("NFS/CASH WDL/04-12-26/DEMO ATM", "cash", "demo"),
    ("01/11/2026 05:35:28 PM \t-\tUPI/200000000001/Payment from Ph/XXde01@ibl/DemoBank/IBL0001", "upi", "demobank"),
    ("03/11/2026 11:16:48 AM \t-\tRTGS-HDFCR52026110300000001-DEMO TRADERS-50200000000001  -HDFC", "rtgs", "demotraders"),
]
bad = [(n, train.clean(n), (c, p)) for n, c, p in CASES if train.clean(n) != (c, p)]
ok(not bad, "clean: no bank code (INF, INFT, BIL, ONL, VIN, GIB, NFS) or statement time (AM, PM) is a counterparty%s"
   % "".join("\n         %r -> %r, wanted %r" % x for x in bad))

# 2. the cliff: an ICICI-style client, each purpose its own ledger, three lines in a row to one ledger just before the holdout
PURPOSE = [("Travel advance", "Travel Expenses"), ("Office rent", "Rent"), ("Staff salary", "Salary Payable"), ("Courier bill", "Courier Charges"),
           ("Hotel invoice", "Hotel Expenses"), ("Printing bill", "Printing & Stationery")]
NAMES = ["DemoPayee%s" % c for c in "ABCDEFGHIJKLMNOPQRSTUVWXYZ"]
def line(i, purpose, code="INF"):
    return {"narr": "%s/NEFT/IN426%011d/HDFC0001234/7%02d 11111 /%s /%s" % (code, i, i % 97, purpose, NAMES[i % len(NAMES)]), "dir": "out",
            "amt": 1000 + (i * 37) % 5000, "date": (datetime.date(2026, 4, 1) + datetime.timedelta(days=i // 3)).isoformat()}
def client(code="INF"):
    F, y = [], []
    for i in range(240):
        p, l = PURPOSE[i % len(PURPOSE)]; F.append(line(i, p, code)); y.append(l)
    for i in range(240, 243):   # three in a row to one ledger, the last lines the model trains on
        F.append(line(i, "Food advance", code)); y.append("Staff Welfare")
    cut = len(F)
    for i in range(243, 303):
        p, l = PURPOSE[i % len(PURPOSE)]; F.append(line(i, p, code)); y.append(l)
    return F, y, cut
def top1(F, y, cut, clean_on):
    train.CLEAN = clean_on
    try: return float(train.scored(F, y, 0, cut, len(F))[3].mean())
    finally: train.CLEAN = True
F, y, cut = client()
a, b = top1(F, y, cut, False), top1(F, y, cut, True)
ok(b >= a - 0.03 and b > 0.9, "the cliff (ICICI INF/...): with the cleaned token %.1f%%, without %.1f%%: level, never every line to the last ledger booked" % (b * 100, a * 100))
F, y, cut = client("ZQX")   # a bank code nobody listed: the token is on every line, booked to every ledger
a, b = top1(F, y, cut, False), top1(F, y, cut, True)
ok(b >= a - 0.03, "   an unknown bank code on every line (ZQX/...): a token booked to many ledgers is no memory key (with %.1f%%, without %.1f%%)" % (b * 100, a * 100))
G = [{"narr": "UPI/DEMOSHOP/4100000000%02d/ORDER/demoshop@ybl" % i, "dir": "out", "amt": 100 + i} for i in range(6)]
mdl = train.Model().fit(G + F[:60], ["Office Supplies"] * 6 + y[:60])
ok(mdl.mem.get("ct:demoshop|out", [None])[0] == "Office Supplies", "   a real payee booked one way is still remembered")

# 3. the rollback limit: a proven >= 98% bucket is never replaced by a clearly worse model
R = train.rollback_why
good = {"all_top1": 0.699, "at98": {"n": 20, "accuracy": 0.9828}}
why = R(good, {"all_top1": 0.499, "at98": {"accuracy": 0.9742}}, streak=train.ROLLBACK_MAX)
ok(why and "kept past the %d-night limit (%d nights held)" % (train.ROLLBACK_MAX, train.ROLLBACK_MAX + 1) in why and "top-1 fell from 69.9% to 49.9%" in why,
   "rollback: the 4th night, 20 points lower and the >= 98%% bucket lost: the last good model is kept, the reason logged (%s)" % why)
ok(R(good, {"all_top1": 0.66, "at98": {"accuracy": 0.9742}}, streak=5) and R(good, {"all_top1": 0.70, "at98": {"accuracy": None}}, streak=3),
   "   the bucket lost alone (under 98%, or no line at 98% tonight) also holds, however many nights")
ok(R(good, {"all_top1": 0.68, "at98": {"accuracy": 0.985}}, streak=3) is None, "   5 points or less lower and the bucket kept: after 3 nights the newer data wins")
ok(R(good, {"all_top1": 0.648, "at98": {"accuracy": 0.985}}, streak=3) and R(good, {"all_top1": 0.65, "at98": {"accuracy": 0.985}}, streak=3) is None,
   "   more than 5 points lower: held; exactly 5: not")
ok(R({"all_top1": 0.477, "at98": {"accuracy": None}}, {"all_top1": 0.431}, streak=3) is None,
   "   no proven bucket (a last good model never >= 98% right at 98%): the 3-night limit as before")
ok(R({"all_top1": 0.699, "at98": {"n": 19, "accuracy": 1.0}}, {"all_top1": 0.3, "at98": {"accuracy": None}}, streak=3) is None,
   "   a bucket of 19 lines is not proven (the app's proven(): 20 or more): the 3-night limit as before")
ok(R(good, {"all_top1": 0.3, "at98": {"accuracy": 0.5}}, streak=3, at98=False) is None, "   tasks and the shared model (top-1 only): the 3-night limit as before")
train.ROLLBACK_ON = True
m, learned, preds = train.finish({"all_top1": 0.699, "at98": {"n": 20, "accuracy": 0.9828}}, 3, 0, {"status": "ok", "examples": 300, "all_top1": 0.499, "at98": {"accuracy": 0.9742},
                                 "models": {"linear": {"all_top1": 0.499, "at98": {"accuracy": 0.9742}}}, "model": {}}, [("new", "k", "L", None, "s", 3)], [("r1", "L", 0.5, [], True)])
ok(m["status"] == "rolled_back" and "kept past" in m["error"] and preds == [] and learned == [] and "kept past" in m["model"]["rolled_back"],
   "finish: the 4th night writes nothing over the last good suggestions; ml_client_metrics.error says why (%s)" % m.get("error"))

# 4. the Suspense matcher
for name in ["Suspense", "Suspense A/c", "SUSPENS", "SUSPENCES", "suspence", "TDS Suspense", "SuspenseAc"]:
    ok(train.SUSPENSE.search(name) and train.BAD_LABEL.search(name), "Suspense: %r is parking" % name)
for name in ["Suspension Bridge Works", "Suspended Supplies", "Sus Pens Stationery"]:
    ok(not train.SUSPENSE.search(name) and not train.BAD_LABEL.search(name), "   %r is a real ledger" % name)

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
