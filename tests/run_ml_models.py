"""python3 run_ml_models.py - unit tests (no database) for the nightly job's phase 2 (server/ml-nightly/train.py, 20-Dec-2026):
the trees' feature builder (tfeatures), the rule choosing the model a client is served (choose: the linear one for 7
nights; then a challenger only if its >= 98% bucket is >= 98% right AND it beats the linear one on both top-1 and accuracy
at 98%), the memory-skip path of the meaning model, its missing-files path, and (with FINCOM_ML_EMB pointing at the model
files) the meaning model end to end. Made-up data only."""
import datetime, os, sys
import numpy as np
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))

# 1. the feature builder
F = [{"narr": "UPI/PAYTM/9876543210@ybl/SWIGGY/412345678901", "amt": 1180, "dir": "out", "date": "2026-12-19"}]
H = train.Hist([{"narr": "UPI/X/1@ybl/SWIGGY/1", "dir": "out", "date": "2026-12-09"}] * 3 + [{"narr": "POS 1234XXXX AMAZON", "dir": "out", "date": "2026-12-01"}],
               ["Staff Welfare", "Staff Welfare", "Staff Welfare", "Office Expenses"])
X = train.tfeatures(F, np.array([["Staff Welfare", "Office Expenses", "Conveyance"]]), np.array([[0.7, 0.2, 0.1]]), H)
r0, r1 = X[0], X[1]
# the columns: amount (3), one "whole before GST" flag per slab in train.GST (8 since bd16919a5), then q.. the rest
q, NF = 3 + len(train.GST), 3 + len(train.GST) + 11
ok(X.shape == (3, NF) and train.NCOL == q + 4, "tfeatures: one row per candidate, %d features (%s)" % (NF, X.shape))
ok(abs(r0[0] - np.log10(1181)) < 1e-9 and r0[1] == 0 and r0[2] == 0 and list(r0[3:q]) == [r == 18 for r in train.GST], "   amount: log, not round, a whole 1,000 before 18% GST (1180 / 1.18) and before no other slab")
ok(r0[q] == 0 and r0[q + 1] == 19 and r0[q + 2] == datetime.date(2026, 12, 19).weekday() and r0[q + 3] == train.CHANNELS.index("upi"), "   money out, day 19, its weekday, channel upi")
ok(abs(r0[q + 4] - np.log1p(3)) < 1e-9 and r0[q + 5] == 10, "   its counterparty (swiggy) seen 3 times, last 10 days before")
ok(np.allclose(r0[q + 6:], [0, 0.7, 0, 1, 1.0]) and np.allclose(r1[q + 6:], [1, 0.2, 0.5, 0, 0.0]), "   candidates: rank, share, gap to the first, the counterparty's last ledger and its share of it")
G = [{"narr": "NEW PAYEE", "amt": 0, "dir": "in", "date": "bad"}]
g = train.tfeatures(G, np.array([["A", "B"]]), np.array([[0.6, 0.4]]), H)
ok(g.shape == (2, NF) and g[0][q + 1] == -1 and g[0][q + 4] == 0 and g[0][q + 5] == -1, "   an unknown payee, no date, no amount: defaults, never an error")

# 2. choose
L = {"all_top1": 0.85, "at98": {"coverage": 0.60, "accuracy": 0.985}}
T = {"status": "ok", "all_top1": 0.87, "at98": {"coverage": 0.65, "accuracy": 0.99}}
M = {"status": "ok", "all_top1": 0.88, "at98": {"coverage": 0.62, "accuracy": 0.99}}
ok(train.choose({"linear": L, "trees": T, "meaning": M}, 6) == "linear", "choose: the first 7 nights, always the linear model")
ok(train.choose({"linear": L, "trees": T, "meaning": M}, 7) == "trees", "choose: night 8, the challenger with the most lines at 98% (trees 65% over meaning 62%)")
ok(train.choose({"linear": L, "trees": dict(T, at98={"coverage": 0.62, "accuracy": 0.99}), "meaning": M}, 9) == "meaning", "   a coverage tie: the higher top-1")
ok(train.choose({"linear": L, "trees": dict(T, all_top1=0.84)}, 9) == "linear", "   must beat on BOTH: better at 98% but lower top-1 -> linear")
ok(train.choose({"linear": L, "trees": dict(T, at98={"coverage": 0.9, "accuracy": 0.984})}, 9) == "linear", "   must beat on BOTH: higher top-1 but less right at 98% -> linear")
ok(train.choose({"linear": L, "trees": dict(T, at98={"coverage": 0.9, "accuracy": 0.97})}, 9) == "linear", "   a bucket under 98% right is never served")
ok(train.choose({"linear": L, "meaning": {"status": "shadow_skipped: memory"}}, 9) == "linear", "   a skipped model is never served")
ok(train.choose({"linear": {"all_top1": 0.8, "at98": {"coverage": 0, "accuracy": None}}, "trees": T}, 9) == "trees", "   the linear model has nothing at 98%: a challenger that does may be served")

# 3. finish serves what choose says, falls back to the linear suggestions when the challenger has none
base = lambda: {"status": "ok", "all_top1": 0.85, "at98": L["at98"], "model": {}, "models": {"linear": dict(L), "trees": dict(T)}, "_tpreds": [("r1", "Trees Ledger", 0.9, [], True)]}
m, _, p = train.finish(None, 0, 7, base(), [], [("r1", "Linear Ledger", 0.9, [], True)])
ok(m["model"]["served_model"] == "trees" and p[0][1] == "Trees Ledger" and m["model"]["nights"] == 8, "finish: night 8, trees served: its suggestions are written")
b = base(); b["_tpreds"] = [("r1", "Trees Ledger", 0.995, [{"ledger": "Trees Ledger", "p": 0.995}], True)]
m, _, p = train.finish(None, 0, 7, b, [], [("r1", "Linear Ledger", 0.99, [], True)])
ok(p[0][2] <= 0.979 and p[0][3][0]["p"] <= 0.979, "   a served challenger's suggestions are capped at 97.9%%: never auto-filled (%s)" % (p,))
m, _, p = train.finish(None, 0, 3, base(), [], [("r1", "Linear Ledger", 0.99, [], True)])
ok(p[0][2] == 0.99, "   the linear model's own (served) are not capped")
b = base(); b["_tpreds"] = []
m, _, p = train.finish(None, 0, 7, b, [], [("r1", "Linear Ledger", 0.9, [], True)])
ok(m["model"]["served_model"] == "linear" and p[0][1] == "Linear Ledger", "   a challenger with no suggestion tonight: the linear one's")
m, _, _ = train.finish(None, 0, 0, base(), [], [], mm={"status": "shadow_skipped: memory"})
ok(m["model"]["models"]["meaning"]["status"] == "shadow_skipped: memory" and m["model"]["served_model"] == "linear", "   the meaning model skipped for memory: recorded so, the linear one served")

# 3b. a client too large for the extra measuring: the linear model alone, said so
train.SHADOW_MAX_LINES, train.AB = 40, True
rr = [({"narr": "UPI/P%d/%d" % (i % 4, i), "amt": 100, "dir": "out", "key": "upi:p%d" % (i % 4), "date": "2026-01-%02d" % (1 + i % 28)}, "L%d" % (i % 4), "confirm", None, i) for i in range(60)]
m, _, p = train.learn(None, rr, [], "v")
ok(m["status"] == "ok" and "ab" not in m and set(m["models"]) == {"linear"} and m["model"]["shadow"].startswith("skipped: 60 lines") and p,
   "a client over SHADOW_MAX_LINES: no A/B, no challengers, the linear model alone (%s)" % m["model"]["shadow"])
train.SHADOW_MAX_LINES = 15000

# 4. the meaning model: missing files, and the memory limit (the child's MemoryError, never raising the limit)
import ml_realistic as R
rows = R.client(*R.CLIENTS[3][1:])
mm, mp = train.learn_meaning(rows, [], None, "/nonexistent")
ok(mm["status"].startswith("shadow_skipped: no model files") and mp == [], "meaning: no model files: skipped, says why")
EMB = os.environ.get("FINCOM_ML_EMB")
if EMB and os.path.exists(os.path.join(EMB, "model.onnx")):
    try:
        train.run_child(train.learn_meaning, (rows, [], None, EMB), 60, 300); ok(False, "60 MB is too little")
    except MemoryError as e:
        ok(True, "meaning: under a 60 MB limit the child stops with MemoryError (the job records shadow_skipped: memory) (%s)" % str(e)[:60])
    mm, mp = train.run_child(train.learn_meaning, (rows, [], None, EMB), train.CLIENT_MB, 600)
    ok(mm["status"] == "ok" and mm["all_top1"] > 0.6 and mm["peak_mb"] < 1000 and mp and all(p[2] < 0.98 or mm["at98"]["n"] > 0 for p in mp),
       "meaning: %d lines, top-1 %.1f%%, at 98%%: %s, peak %d MB (under the 1000 MB a client's child may add) in %.0f s" % (len(rows), mm["all_top1"] * 100, mm["at98"], mm["peak_mb"], mm["seconds"]))
    import tempfile
    train.STATE_DIR = tempfile.mkdtemp()
    a, n1 = train.embed_all(["upi swiggy", "neft rent"], "f|c"); b, n2 = train.embed_all(["upi swiggy", "neft rent", "gst cpin"], "f|c")
    ok(n1 == 2 and n2 == 1 and np.allclose(a, b[:2], atol=1e-3) and a.shape == (2, 384), "meaning: the cache embeds only new texts (2, then 1)")
else:
    print("  (skipped: set FINCOM_ML_EMB to the folder with model.onnx and tokenizer.json for the meaning model's own checks)")

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
