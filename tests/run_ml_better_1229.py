"""python3 run_ml_better_1229.py - unit tests (no database) for the nightly job's 29-Dec-2026 bank improvements
(server/ml-nightly/train.py): the client's own books' ledger names matched in a narration (books_index, book_match; the
linear model's answer for a payee it never saw), and the blend of the linear and meaning models (blend_pick, the weight
chosen on the window before the holdout, served only where better, the linear model's >= 98% lines kept as they are).
Made-up data only."""
import datetime, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))

# 1. book_match: the client's own ledger the narration spells out
ix = train.books_index(["Aryan Khanna", "K9", "AC", "Car", "Pooja Mishra", "Shipra Jha", "Slv Motors", "Santosh Bhawsar", "Ram Traders", "Ram Traders Pvt Ltd", "12345"])
bm = lambda narr, name="": train.book_match({"narr": narr, "name": name}, ix)
ok(bm("MMT/IMPS/631716594467/BULD82327647/ARYANKHANN/HDFC0001717") == "Aryan Khanna", "book_match: a name the bank cut short (ARYANKHANN -> Aryan Khanna)")
ok(bm("INF/INFT/046702012181/82340479     /SHIPRAJHA/SHIPRAJHA") == "Shipra Jha", "   run together (SHIPRAJHA -> Shipra Jha)")
ok(bm("NEFT DR-ICIC0002181-SLV MOTORS-NETBANK, MUM-HDFCH01259853260-NBMY") == "Slv Motors", "   inside a NEFT line (SLV MOTORS)")
ok(bm("IMPS-626820694213-SANTOSHBHAWSAR-SBIN-XXXXXXX1702-BILLPAYMENT") == "Santosh Bhawsar", "   IMPS (SANTOSHBHAWSAR)")
ok(bm("UPI/1234/SWIGGY/9876@ybl") is None and bm("POS 4111XXXX CAR WASH K9 AC") is None, "   no ledger named, or only short ones (AC, K9, Car: under 5 letters): none")
ok(bm("NEFT-RAM TRADERS PVT LTD") is None, "   two ledgers the same once the legal words go (Ram Traders / Ram Traders Pvt Ltd): none, never a guess")
ok(bm("CHQ 12345 DEPOSIT") is None, "   a ledger named by digits only never matches")
ok(bm("", "POOJA MISHRA") == "Pooja Mishra", "   the party's name field too")
ok(train.books_index([]) == {} and train.book_match({"narr": "ARYANKHANN"}, {}) is None, "   no books: off")

# 2. the linear model: a payee it never saw, whose ledger the books have, gets that ledger; a known payee is untouched
d0 = datetime.date(2026, 4, 1)
def line(i, narr, key):
    return {"narr": narr, "amt": 1000 + i, "dir": "out", "key": key, "date": (d0 + datetime.timedelta(days=i)).isoformat()}
F, y = [], []
for i in range(120):
    p = i % 4
    F.append(line(i, "UPI/%d/PAYEE%s SHOP/x%d@ybl" % (i, "ABCD"[p], p), "upi:x%d" % p)); y.append(["Rent", "Staff Welfare", "Office Expenses", "Conveyance"][p])
books = ["Rent", "Staff Welfare", "Office Expenses", "Conveyance", "Aryan Khanna", "Pooja Mishra"]
new = [line(200, "MMT/IMPS/631716594467/BULD82327647/ARYANKHANN/HDFC0001717", "name:aryankhann"), line(201, "UPI/9/PAYEEA SHOP/x0@ybl", "upi:x0")]
train.BOOKS = None; train.AB = train.MODELS_ON = True
m0 = train.Model().fit(F, y)
P0 = m0.proba(new)
train.BOOKS = train.books_index(books)
m1 = train.Model().fit(F, y)
P1 = m1.proba(new)
c1 = np.array(m1.classes)
ok("Aryan Khanna" not in m0.classes and c1[P0.shape[1]:].tolist() == ["Aryan Khanna", "Pooja Mishra"], "Model: the books' ledgers it never trained on are extra classes (%s)" % c1[len(m0.classes):].tolist())
ok(c1[P1[0].argmax()] == "Aryan Khanna" and P1[0].max() < train.TARGET, "   a payee never seen, named in the books: its ledger first, under 98%% (%.3f)" % P1[0].max())
ok(c1[P1[1].argmax()] == "Rent" and abs(P1[1].max() - P0[1].max()) < 1e-6, "   a payee it knows: the same answer and certainty as without the books")
train.BOOKS = None; train.AB = train.MODELS_ON = True
m2 = train.Model().fit(F, y)
ok(m2.classes == m0.classes and np.allclose(m2.proba(new), P0), "   no books: as before (BOOKS None)")

# 3. learn passes the books through; the extra classes never reach the >= 98% bucket
rows = [(f, l, "tally_history", datetime.datetime(2026, 4, 1, tzinfo=datetime.timezone.utc), "r%d" % i) for i, (f, l) in enumerate(zip(F, y))]
train.AB, train.MODELS_ON = False, False
m, _, preds = train.learn(None, rows, [("o1", new[0]), ("o2", new[1])], "v", books)
ok(m["status"] == "ok" and preds[0][1] == "Aryan Khanna" and preds[0][2] < train.TARGET and preds[1][1] == "Rent", "learn(books): the open line names its ledger from the books (%s)" % (preds[0][:3],))
ok("_lin" in m and len(m["_lin"]["open"]) == 2 and m["_lin"]["ho"][0].shape[1] <= 3, "   and hands the meaning child the linear model's raw top 3 (holdout, open lines)")
train.BOOKS = None; train.AB = train.MODELS_ON = True

# 4. the blend: linear's raw shares and the meaning model's vote, a-weighted
lt, lp = np.array([["A", "B", "C"]]), np.array([[0.5, 0.4, 0.1]])
ok(train.blend_pick(lt[0], lp[0], ["B", "D"], [0.9, 0.1], 0.5)[0] == "B", "blend_pick: linear A .5 / B .4, meaning B .9: B")
ok(train.blend_pick(lt[0], lp[0], ["B", "D"], [0.9, 0.1], 0.0)[0] == "A", "   weight 0: the linear model's own")
ok(train.blend_pick(lt[0], lp[0], [], [], 0.5)[0] == "A", "   the meaning model silent: the linear one's")
ok(train.blend_pick(np.array([train.OTHER, "B", "C"]), np.array([0.6, 0.3, 0.1]), [], [], 0.5)[0] == "B", "   OTHER is never an answer")

# 5. choose: the blend is served only past the shadow nights, on the same 50+ holdout lines, 2+ points better
L = {"all_top1": 0.60, "holdout": 100, "at98": {"n": 20, "coverage": 0.2, "accuracy": 0.99}}
B = {"status": "ok", "all_top1": 0.63, "holdout": 100, "at98": L["at98"], "weight": 0.5}
ok(train.choose({"linear": L, "blend": B}, 7) == "blend", "choose: the blend 3 points better, a >= 98% bucket too (the blend keeps it as it is): blend")
ok(train.choose({"linear": L, "blend": B}, 6) == "linear", "   the first 7 nights: linear")
ok(train.choose({"linear": L, "blend": dict(B, all_top1=0.61)}, 9) == "linear", "   1 point better: linear")
ok(train.choose({"linear": L, "blend": dict(B, all_top1=0.61)}, 9, {"served": {"name": "blend"}}) == "blend", "   served last night and still better: kept (no flip-flop)")
ok(train.choose({"linear": L, "blend": dict(B, holdout=40)}, 9) == "linear", "   under 50 holdout lines: linear")
ok(train.choose({"linear": dict(L, at98={"n": 0}), "blend": B, "meaning": {"status": "ok", "all_top1": 0.70, "holdout": 100, "at98": {"n": 0}}}, 9) == "meaning",
   "   the meaning one better still (and allowed on top-1): meaning")

# 6. finish: the blend served keeps the linear model's >= 98% lines (their certainty), every other line capped at 97.9%
base = {"status": "ok", "all_top1": 0.60, "holdout": 100, "threshold98": 0.99, "at98": L["at98"], "model": {"at98": L["at98"]}, "models": {"linear": dict(L)}}
bp = [("r1", "A", 0.995, [{"ledger": "A", "p": 0.995}], True), ("r2", "B", 0.979, [{"ledger": "B", "p": 0.979}], True)]
m, _, p = train.finish(None, 0, 7, dict(base), [], [("r1", "A", 0.995, [], True), ("r2", "C", 0.6, [], True)], mm={"status": "ok", "all_top1": 0.5, "holdout": 100, "at98": {"n": 0}, "blend": dict(B), "_bpreds": bp})
ok(m["model"]["served_model"] == "blend" and p[0][2] == 0.995 and p[1][1] == "B" and p[1][2] <= 0.979 and "_bpreds" not in m["model"]["models"]["meaning"] and m["model"]["models"]["blend"]["weight"] == 0.5,
   "finish: blend served: the linear model's 99.5%% line kept, the blended one capped (%s)" % ([x[:3] for x in p],))
ok(m["all_top1"] == 0.63 and m["model"]["served"]["at98"] == L["at98"], "   the app's bar reads the blend's top-1; its >= 98% bucket is the linear one's")

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
