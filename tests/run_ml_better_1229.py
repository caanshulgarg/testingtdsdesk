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
bp = [None, ("r2", "B", 0.995, [{"ledger": "B", "p": 0.995}], True)]   # a blended line over 97.9% (never so from blend_eval): capped all the same
m, _, p = train.finish(None, 0, 7, dict(base), [], [("r1", "A", 0.995, [], True), ("r2", "C", 0.6, [], True)], mm={"status": "ok", "all_top1": 0.5, "holdout": 100, "at98": {"n": 0}, "blend": dict(B), "_bpreds": bp})
ok(m["model"]["served_model"] == "blend" and p[0][2] == 0.995 and p[1][1] == "B" and p[1][2] <= 0.979 and p[1][3][0]["p"] <= 0.979 and "_bpreds" not in m["model"]["models"]["meaning"] and m["model"]["models"]["blend"]["weight"] == 0.5,
   "finish: blend served: the linear model's 99.5%% line kept, the blended one capped (%s)" % ([x[:3] for x in p],))
ok(m["all_top1"] == 0.63 and m["model"]["served"]["at98"] == L["at98"], "   the app's bar reads the blend's top-1; its >= 98% bucket is the linear one's")


# 7. rollback with the blend served: judged as the linear one is, on tonight's holdout (same_holdout), so a data shift or
# +-3 points of holdout noise never freezes a client on stale suggestions (review of ed3fb3663, cases B and E)
train.ROLLBACK_ON = True
B98 = {"n": 30, "coverage": 0.3, "accuracy": 0.99}
def night(prev, streak, n, lin, bl, sh):
    m = {"status": "ok", "all_top1": lin, "all_top3": lin + .05, "holdout": 100, "threshold98": 0.99, "at98": dict(B98),
         "model": {"at98": dict(B98), "same_holdout": {"all_top1": sh, "at98": dict(B98)}}, "models": {"linear": {"all_top1": lin, "at98": dict(B98)}}}
    mm = {"status": "ok", "all_top1": 0.4, "holdout": 100, "at98": {"n": 3, "coverage": .03, "accuracy": .66},
          "blend": {"status": "ok", "all_top1": bl, "holdout": 100, "at98": dict(B98), "weight": .5}, "_bpreds": [None, ("r2", "B", 0.7, [{"ledger": "B", "p": 0.7}], True)]}
    return train.finish(prev, streak, n, m, [], [("r1", "A", 0.995, [], True), ("r2", "C", 0.6, [], True)], mm=mm)[0]
def nights(seq):
    prev, streak, out = None, 0, []
    for i, (lin, bl, sh) in enumerate(seq):
        m = night(prev, streak, 7 + i, lin, bl, sh)
        out.append((m["status"], m["model"]["served_model"]))
        if m["status"] == "ok": prev, streak = m["model"], 0
        else: streak += 1
    return out
e = nights([(0.63, 0.66, 0.63)] + [(0.58, 0.60, 0.58)] * 8)
ok(all(s == "ok" for s, _ in e) and all(v == "blend" for _, v in e), "rollback, blend served: the data shifts (linear 63 -> 58 on both holdouts, blend 66 -> 60): no night rolled back (%s)" % e)
b = nights([(0.60, 0.63, .60), (0.56, 0.585, .56), (0.58, 0.60, .58), (0.555, 0.575, .555), (0.56, 0.58, .56), (0.56, 0.58, .56), (0.56, 0.58, .56), (0.56, 0.58, .56)])
ok(all(s == "ok" for s, _ in b), "   +-3 points of holdout noise on both: never rolled back (%s)" % b)
w = nights([(0.63, 0.66, 0.63), (0.58, 0.60, 0.63)])
ok(w[1][0] == "rolled_back", "   the linear model itself worse on tonight's holdout (58 against the old data's 63): still rolled back (%s)" % w)
train.ROLLBACK_ON = False

# 8. no look-ahead: a books match never names a ledger first booked after the line (its date) in the client's own data
F2 = [line(i, "UPI/%d/PAYEE%s SHOP/x%d@ybl" % (i, "AB"[i % 2], i % 2), "upi:x%d" % (i % 2)) for i in range(60)]
y2 = ["Rent" if i % 2 == 0 else "Conveyance" for i in range(60)]
early = line(10, "MMT/IMPS/1/ARYANKHANN/HDFC0001717", "name:a1")   # 11-Apr, before Aryan Khanna's first booking (20-Apr)
late = line(30, "MMT/IMPS/2/ARYANKHANN/HDFC0001717", "name:a2")
train.BOOKS = train.books_index(["Rent", "Conveyance", "Aryan Khanna"])
train.BORN = {"Aryan Khanna": (d0 + datetime.timedelta(days=19)).isoformat()}
m3 = train.Model().fit(F2, y2); c3 = np.array(m3.classes); P3 = m3.proba([early, late, dict(late, date=None)])
ok(c3[P3[0].argmax()] != "Aryan Khanna" and c3[P3[1].argmax()] == "Aryan Khanna" and c3[P3[2].argmax()] == "Aryan Khanna",
   "no look-ahead: before the ledger's first booking no books match; after it (or no date: an open line) the match")
train.BOOKS, train.BORN = None, {}

# 9. learn: only ledgers a line can be matched to become extra classes; bank accounts are never books; None books: off
lines9 = [("o1", new[0])]
m9, _, _ = train.learn(None, rows, lines9, "v", books + ["Zebra Unmatched Ledger", "Quokka Other Ledger"])
got = sorted({l for v in (train.BOOKS or {}).values() for _, l in v})
ok(got == ["Aryan Khanna"], "learn: the extra classes are only the ledgers some line names (%s)" % got)
ok(train.book_ledgers(["HDFC Bank", "ICICI Bank A/c 1234", "Kotak OD", "Bank Charges", "Interest on FD", "Aryan Khanna", "Axis Bank Current Account"], ["Suspense"]) == ["Bank Charges", "Interest on FD", "Aryan Khanna"],
   "book_ledgers: bank accounts and ODs out (by name), bank charges and interest stay")
ok(train.books_index(None) == {}, "books_index(None): off")

# 10. the >= 98% bucket is the one the model has without the books (replay: Leads Brand Connect's moved from 99.2% to 98.4%
# right when the calibrator learnt from books-matched lines): its fit reads whether the answer WITHOUT the books was right,
# and never Z's books column
rng = np.random.RandomState(0)
Zp = rng.rand(400, 5 + 5 * len(train.KINDS)); okp = rng.rand(400) < 0.5 + 0.5 * Zp[:, 1]
Zq = Zp.copy(); Zq[:, -1] = 0
ok(np.allclose(train.Calibrator(Zp, okp).predict(Zp), train.Calibrator(Zq, okp).predict(Zq)), "Calibrator: the books column is not one of its features")
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import ml_realistic as R
rr = train.bydate(R.client(*R.CLIENTS[0][1:]))
Fr, yr = [r[0] for r in rr], [r[1] for r in rr]
cut = int(len(rr) * 0.8)
train.BOOKS, train.BORN = None, {}
e0 = train.evaluate(Fr, yr, cut)
train.BOOKS = train.books_index(sorted(set(yr)))
for f, l in zip(Fr, yr): train.BORN.setdefault(l, str(f.get("date"))[:10])
e1 = train.evaluate(Fr, yr, cut)
ok(e0["at98"]["n"] > 0 and e0["at98"] == e1["at98"] and e0["cal_h"].t == e1["cal_h"].t and np.array_equal(e0["pc"] >= train.TARGET, e1["pc"] >= train.TARGET),
   "evaluate: with the books, the same >= 98%% bucket line for line (%s), top-1 %.3f -> %.3f" % (e1["at98"], e0["all_top1"], e1["all_top1"]))
train.BOOKS, train.BORN = None, {}

# 11. a calibrated certainty of 0 never wipes the ranking (top-3 fell back to class order: the books answer lost)
class Zero:
    def predict(self, Z): return np.zeros(len(Z))
train.BOOKS, train.BORN = train.books_index(books), {}
m11 = train.Model().fit(F, y); m11.cal = Zero()
P11 = m11.proba(new); c11 = np.array(m11.classes)
ok(c11[P11[0].argmax()] == "Aryan Khanna" and 0 < P11[0].max() <= 1e-4, "proba: certainty 0: the books answer stays first, at a floor of 0.0001 (%s %.6f)" % (c11[P11[0].argmax()], P11[0].max()))
train.BOOKS = None

# 12. bank-named businesses stay matchable: only the bank account / OD ledgers are out
ok(train.book_ledgers(["Axis Electricals", "SBI Life Insurance", "ICICI Lombard General Insurance", "HDFC Ergo", "ICICI Prudential", "Union Traders", "HDFC Bank", "Kotak OD"])
   == ["Axis Electricals", "SBI Life Insurance", "ICICI Lombard General Insurance", "HDFC Ergo", "ICICI Prudential", "Union Traders"], "book_ledgers: insurers, electricals, traders with a bank's name stay")

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
