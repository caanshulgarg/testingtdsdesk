"""python3 run_ml_meaning_1229.py - unit tests (no database) for server/ml-nightly/train.py's 29-Dec-2026 rule (the owner's
"ok"): the meaning model is served on top-1 alone where it beats the linear model by >= 5 points on the same holdout of 50+
lines, never where the linear model tonight or the last good served model has a line at >= 98% (the >= 98% bucket and
auto-fill stay as they are), its suggestions capped at 97.9%, the app's bar judged on the served model, rollback intact.
Made-up numbers only."""
import os, sys
sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
train.ROLLBACK_ON, train.MODELS_ON = True, True
NONE98 = {"n": 0, "coverage": 0, "accuracy": None}
L = lambda top1=0.634, n=71, at98=NONE98: {"all_top1": top1, "holdout": n, "at98": dict(at98)}
M = lambda top1=0.789, n=71, at98=NONE98: {"status": "ok", "all_top1": top1, "holdout": n, "at98": dict(at98)}
ch = lambda lin, mean, nights=8, prev=None: train.choose({"linear": lin, "meaning": mean}, nights, prev)

# 1. the rule
ok(ch(L(), M()) == "meaning", "choose: meaning 78.9% vs linear 63.4% on the same 71 lines: meaning served")
ok(ch(L(0.50), M(0.549)) == "linear", "   4.9 points better: the linear one")
ok(ch(L(0.50), M(0.55)) == "meaning", "   exactly 5 points better: meaning")
ok(ch(L(n=49), M(n=49)) == "linear", "   49 holdout lines: too few to trust 5 points (2-3 lines), the linear one")
ok(ch(L(n=50), M(n=50)) == "meaning", "   50 holdout lines: meaning")
ok(ch(L(n=71), M(n=60)) == "linear", "   not the same holdout (71 vs 60 lines): the linear one")
ok(ch(L(), M(), nights=6) == "linear", "   the first 7 nights: always the linear one")
ok(ch(L(at98={"n": 278, "coverage": 0.40, "accuracy": 0.978}), M(0.90)) == "linear", "   the linear one has lines at >= 98%: never switched (auto-fill keeps its bucket)")
ok(ch(L(at98={"n": 3, "coverage": 0.01, "accuracy": 1.0}), M(0.90)) == "linear", "   even 3 lines at >= 98%: the linear one")
ok(ch(L(), M(), prev={"served": {"name": "linear", "all_top1": 0.6, "at98": {"n": 30, "coverage": 0.3, "accuracy": 0.99}}}) == "linear",
   "   the last good served model had a >= 98% bucket: the linear one")
ok(ch(L(), dict(M(), status="shadow_skipped: memory")) == "linear", "   meaning skipped tonight: the linear one")
ok(ch(L(), {"status": "ok", "all_top1": None, "holdout": 71}) == "linear", "   meaning with no top-1: the linear one")
ok(ch(L(0.50), M(0.52), prev={"served": {"name": "meaning", "all_top1": 0.56, "at98": NONE98}}) == "meaning",
   "   already serving meaning: kept while it still beats the linear one (no flip-flop into a rollback at 4.9 points)")
ok(ch(L(0.50), M(0.50), prev={"served": {"name": "meaning", "all_top1": 0.56, "at98": NONE98}}) == "linear", "   ... but not once it no longer beats it")
T98 = {"status": "ok", "all_top1": 0.87, "at98": {"coverage": 0.65, "accuracy": 0.99}}
ok(train.choose({"linear": {"all_top1": 0.85, "at98": {"coverage": 0.6, "accuracy": 0.985}}, "trees": T98, "meaning": M(0.95)}, 8) == "trees",
   "   the older rule (a better >= 98% bucket AND top-1) still comes first")

# 2. finish: served, capped, the bar on the served model, rollback intact
def base(top1=0.85, mtop1=0.91, n=71):
    return {"status": "ok", "all_top1": top1, "all_top3": top1 + 0.05, "holdout": n, "threshold98": None, "at98": dict(NONE98), "model": {},
            "models": {"linear": {"all_top1": top1, "all_top3": top1 + 0.05, "at98": dict(NONE98)}}}
mm = lambda t, n=71: dict(M(t, n), all_top3=t + 0.03)
lin_p = [("r1", "Linear Ledger", 0.9, [{"ledger": "Linear Ledger", "p": 0.9}], True)]
mean_p = [("r1", "Meaning Ledger", 0.999, [{"ledger": "Meaning Ledger", "p": 0.999}, {"ledger": "Other", "p": 0.99}], True)]
m, _, p = train.finish(None, 0, 7, base(), [], lin_p, mm=mm(0.91), mpreds=mean_p)
ok(m["status"] == "ok" and m["model"]["served_model"] == "meaning" and p and p[0][1] == "Meaning Ledger", "finish: meaning served, its suggestions written")
ok(p[0][2] <= train.TASK_CAP and all(x["p"] <= train.TASK_CAP for x in p[0][3]), "   capped at 97.9%%: never auto-filled (%s)" % (p[0][2],))
ok(abs(m["all_top1"] - 0.91) < 1e-9 and abs(m["all_top3"] - 0.94) < 1e-9 and abs(m["model"]["models"]["linear"]["all_top1"] - 0.85) < 1e-9,
   "   the all_top1 column the app's bar reads is the served model's (91%%); the linear one's kept in models (%s)" % m["all_top1"])
m, _, p = train.finish(None, 0, 7, base(0.60, n=71), [], lin_p, mm=mm(0.70), mpreds=mean_p)
ok(m["status"] == "ok" and m["model"]["served_model"] == "meaning" and p == [] and abs(m["all_top1"] - 0.70) < 1e-9,
   "   meaning served at 70%%: still under the app's 80%% bar, so none written (%s)" % (p,))
m, _, p = train.finish(None, 0, 7, base(0.85, n=30), [], lin_p, mm=mm(0.95, 30), mpreds=mean_p)
ok(m["model"]["served_model"] == "linear" and p[0][1] == "Linear Ledger" and abs(m["all_top1"] - 0.85) < 1e-9, "   30 holdout lines: the linear one, its own numbers")
m, _, p = train.finish(None, 0, 7, base(), [], lin_p, mm=mm(0.91), mpreds=[])
ok(m["model"]["served_model"] == "linear" and p[0][1] == "Linear Ledger" and abs(m["all_top1"] - 0.85) < 1e-9, "   meaning with nothing to say tonight: the linear one, its own numbers")
prev = {"served": {"name": "meaning", "all_top1": 0.95, "at98": NONE98}, "all_top1": 0.85}
m, _, p = train.finish(prev, 0, 8, base(), [], lin_p, mm=mm(0.91), mpreds=mean_p)
ok(m["status"] == "rolled_back" and p == [], "   rollback intact: served meaning 95%% last good, 91%% tonight (4 points lower): rolled back (%s)" % m.get("error"))
# 3. meaning's own at98 has lines (n=6, 83%): served night after night, never read as a live bucket, no rollback churn
prev, seen = None, []
for night in range(7, 14):
    b = base(0.70); b["models"]["meaning"] = None
    m, _, p = train.finish(prev, 0, night, b, [], lin_p, mm=dict(mm(0.85), at98={"n": 6, "coverage": 0.08, "accuracy": 0.83}), mpreds=mean_p)
    seen.append((m["status"], m["model"]["served_model"]))
    if m["status"] == "ok": prev = m["model"]
ok(all(x == ("ok", "meaning") for x in seen), "7 nights in a row, meaning's own at98 n=6: served every night, never rolled back (%s)" % seen)
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
