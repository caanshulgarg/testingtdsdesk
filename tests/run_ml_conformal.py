"""python3 run_ml_conformal.py - unit tests (no database) for server/ml-nightly/train.py's split conformal gate (1-Jan-2027):
a client's line auto-fills only when its prediction set at alpha = 0.02, calibrated on that client's own holdout, holds
exactly one ledger; under 30 calibration lines: no auto-fill. Made-up data only. ML_DIR: another train.py's folder."""
import os, sys, datetime, random
import numpy as np
sys.path.insert(0, os.environ.get("ML_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
D0 = datetime.datetime(2026, 1, 1, tzinfo=datetime.timezone.utc)

# 1. the threshold: the ceil((n+1)(1-alpha))-th largest share of the right ledger; none under 30 lines or when n+1 lines can't reach it
ok(train.conformal_t(np.linspace(0.5, 1, 29)) is None, "29 calibration lines: no threshold (no auto-fill)")
ok(train.conformal_t(np.linspace(0.5, 1, 40)) is None, "40 lines: ceil(41 x 0.98) = 41 > 40, no threshold")
p = np.arange(1, 101) / 100.0   # 100 lines: k = ceil(101 x 0.98) = 99 -> the 99th largest = 0.02
ok(abs(train.conformal_t(p) - 0.02) < 1e-12, "100 lines: the 99th largest share (0.02)")
ok(abs(train.conformal_t(p, alpha=0.1) - 0.10) < 1e-12, "alpha 0.1: the 91st largest (0.10)")

# 2. one ledger in the set: top share at or over t, second under it; no threshold: never
v = np.array([[0.99, 0.005], [0.6, 0.3], [0.9, 0.1], [0.01, 0.005]])
ok(list(train.single(v, 0.05)) == [True, False, False, False], "singletons at t = 0.05")
ok(not train.single(v, None).any(), "no threshold: no singleton")
pc = np.array([0.99, 0.99, 0.5, 0.985])
g = train.gate(pc, v, 0.05)
ok(g[0] == 0.99 and g[1] < train.TARGET and g[2] == 0.5 and g[3] < train.TARGET, "gate: only a singleton keeps >= 98%")

# 3. the guarantee on exchangeable made-up scores: the set holds the right ledger >= 98% of the time, on average
rng, cov = np.random.default_rng(7), []
for _ in range(400):
    pt = rng.beta(5, 1, 300)   # the right ledger's share, calibration 200 then 100 new lines
    t = train.conformal_t(pt[:200])
    cov.append((pt[200:] >= t).mean())
ok(np.mean(cov) >= 0.98 - 0.002, "marginal coverage >= 98%% on made-up exchangeable lines (%.4f)" % np.mean(cov))

# 4. evaluate: a client with clean payees gets a conformal report; every >= 98% holdout line is a singleton at its threshold
def day(i): return D0 + datetime.timedelta(hours=6 * i)
def rows(n, seed=1, noise=0.0):
    r, out = random.Random(seed), []
    pay = [("UPI/%s/okaxis" % nm, led) for nm, led in [("RAMU TEA", "Staff Welfare"), ("SHREE PACK", "Packing Material"), ("OM FUEL", "Conveyance"),
                                                       ("SAI PRINT", "Printing And Stationery"), ("JAI TRANS", "Freight Inward")]]
    for i in range(n):
        narr, led = pay[i % len(pay)]
        if r.random() < noise: led = r.choice([x[1] for x in pay])
        out.append(({"narr": narr + "/" + str(100000 + i), "dir": "out", "date": day(i).date().isoformat(), "vtype": "Payment"}, led))
    return [f for f, _ in out], [l for _, l in out]
F, y = rows(1000)
m = train.evaluate(F, y, 800)
c = (m["at98"] or {}).get("conformal") or {}
ok(c.get("alpha") == 0.02 and c.get("n_cal", 0) >= 30 and c.get("t") is not None, "evaluate: at98.conformal has alpha, n_cal, t (%s)" % c)
ok(m.get("conf_t") is not None and 30 <= m.get("conf_n") <= 200, "evaluate: the serving threshold from the holdout's gated lines (%s)" % m.get("conf_n"))
ok(c.get("set_coverage") is not None and 0 <= c["set_coverage"] <= 1 and "singles" in c and "singles_accuracy" in c, "the report: set coverage, singleton share and accuracy")
ok(m["at98"]["n"] > 0 and m["at98"]["accuracy"] >= train.TARGET, "clean made-up client: still auto-fills, >= 98%% right (%s)" % m["at98"])
ok(m["at98"]["n"] <= round(c["singles"] * m["holdout"]), "every >= 98% line is a singleton")

# 5. a client with under 30 calibration lines never auto-fills
F, y = rows(120)
m = train.evaluate(F, y, 96)
ok(m["at98"]["n"] == 0 and m.get("conf_t") is None, "120 lines (24 holdout, 38 earlier): no threshold, no auto-fill (%s)" % m["at98"])

# 6. served: the final model's certainty is >= 98% only for a singleton at the client's own threshold
F, y = rows(1000)
m = train.evaluate(F, y, 800)
mdl = train.Model().fit(F, y); mdl.cal = m["cal"]
G = F[-50:]
mdl.conf_t = m["conf_t"]; P1 = mdl.proba(G, mdl.score(G))
mdl.conf_t = None; P0 = mdl.proba(G, mdl.score(G))
ok(P0.max() < train.TARGET, "no threshold (too few lines): served certainty never >= 98%")
o, vv = mdl.top3(mdl.score(G)[0]); s = train.single(vv, m["conf_t"])
ok(not (P1.max(axis=1) >= train.TARGET)[~s].any(), "with a threshold: >= 98% only on singletons")
ok(train.Model.conf_t is None, "a model never calibrated has no threshold")

# 7. rollback: a last good >= 98% bucket measured before the conformal gate is not compared with tonight's gated one
prev = {"all_top1": 0.9, "at98": {"n": 50, "coverage": 0.3, "accuracy": 0.99}, "holdout": 200}
tonight = {"all_top1": 0.9, "at98": {"n": 0, "coverage": 0.0, "accuracy": None, "conformal": {"alpha": 0.02}}, "holdout": 200}
ok(train.hold_why(prev, tonight) is None, "hold: an ungated last good bucket never holds back the gated model")
ok(train.rollback_why(prev, tonight, streak=3) is None, "past the limit: the gated model replaces it")
prev_g = dict(prev, at98=dict(prev["at98"], conformal={"alpha": 0.02}))
ok(train.hold_why(prev_g, tonight) is not None, "both gated: a lost bucket still holds as before")
tonight2 = dict(tonight, at98={"n": 40, "coverage": 0.2, "accuracy": 0.95, "conformal": {"alpha": 0.02}})
ok(train.rollback_why(prev_g, tonight2) is not None and train.rollback_why(prev, tonight2) is None, "accuracy-at-98 rollback only between gated buckets")

print("\n%d failed" % len(fails) if fails else "\nall passed"); sys.exit(1 if fails else 0)
