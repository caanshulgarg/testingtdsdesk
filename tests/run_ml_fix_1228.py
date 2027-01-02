"""python3 run_ml_fix_1228.py - unit tests (no database) for server/ml-nightly/train.py's 28-Dec-2026 fixes, on made-up data
only: a backlog of new examples is compared with the last good model on the same holdout (never a drop because the holdout
changed), and new examples that really make it worse still roll it back; read_client marks the examples added since the
last good run; one example more never moves the linear model's numbers by points (the solver converges); a model kept past
the rollback limit is flagged as drift; a client below the app's bar (mlShow.js) gets no suggestions written."""
import os, re, sys, datetime, random, warnings
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
train.AB, train.MODELS_ON, train.ROLLBACK_ON = False, False, True
T0 = datetime.datetime(2026, 12, 1, 10, 0, tzinfo=datetime.timezone.utc)

def row(i, narr, label, day, new=False, event="tally_history"):
    f = {"narr": narr, "dir": "out", "amt": 1000 + i, "date": (datetime.date(2026, 4, 1) + datetime.timedelta(days=day)).isoformat()}
    if new: f["_new"] = 1
    return (f, label, event, T0, "ref-%d" % i)

def night(prev, rows, streak=0):
    m, learned, preds = train.learn(prev, rows, [], "v-test")
    return train.finish(prev, streak, 0, m, learned, preds)

# 1. a backlog: an easy client (each payee always one ledger), then 135 corrections of lines a person had parked: 14 payees
#    never seen before, a third of their lines booked elsewhere, dated among the latest lines (most land in the holdout)
L = ["Rent", "Salary Payable", "Electricity", "Courier Charges", "Printing & Stationery", "Travel Expenses"]
old = [row(i, "UPI/%d/DEMOPAYEE%s/okdemo" % (10**8 + i, "ABCDEFGHIJKL"[i % 12]), L[i % 12 % len(L)], i) for i in range(130)]
back = [row(1000 + j, "NEFT/DEMOREF%d/DEMONEWPARTY%s" % (j, "MNOPQRSTUVWXYZ"[j % 14]), L[j % 14 % len(L)] if j % 3 else L[j * 5 % len(L)],
            60 + j * 70 // 135, new=True, event="correct_after_post") for j in range(135)]
m0, _, _ = night(None, old)
prev = m0["model"]
ok(m0["status"] == "ok" and prev["all_top1"] >= 0.9, "backlog: the last good model, on the easy lines alone: top-1 %.1f%%" % (prev["all_top1"] * 100))
m1, l1, p1 = night(prev, old + back)
sh = m1["model"].get("same_holdout") or {}
ok(m1["status"] == "ok", "backlog: 135 new corrections of parked lines are not a drop: kept (top-1 %.1f%% on a holdout of mostly new lines, %s)"
   % (m1["all_top1"] * 100, m1.get("error") or "no error"))
ok(sh.get("new") == 135 and sh.get("all_top1") is not None and sh.get("all_top1") <= m1["all_top1"] + 1e-9,
   "   compared on the same holdout: the last good model's data %s vs tonight's %.1f%% (model->'same_holdout' %s)"
   % ("%.1f%%" % (sh["all_top1"] * 100) if sh.get("all_top1") is not None else "-", m1["all_top1"] * 100, sh))
ok(not m1.get("drift"), "   and no drift is flagged for it (%s)" % m1.get("drift_why"))
# new examples that really are worse: the same payees booked to another ledger, all before the holdout
bad = [row(2000 + j, "UPI/%d/DEMOPAYEE%s/okdemo" % (10**8 + 2000 + j, "ABCDEFGHIJKL"[j % 12]), L[(j % 12 + 1) % len(L)], 40 + j % 60, new=True, event="correct_after_post") for j in range(120)]
m2, _, p2 = night(prev, old + bad)
ok(m2["status"] == "rolled_back" and "top-1 fell" in (m2.get("error") or "") and p2 == [],
   "   new examples that make it worse on the same holdout still roll it back (%s)" % m2.get("error"))

# 1c. read_client: examples created after the last good run's start are marked new; Tally history never is
class Cur:
    def __init__(self): self.q = ""
    def execute(self, sql, args=None): self.q = sql
    def fetchone(self):
        if "from ml_client_metrics" in self.q and "status = 'ok'" in self.q: return ({"all_top1": 0.9}, None, 7, T0, 40)
        if "count(*)" in self.q and "ml_predictions" in self.q: return (0, 0, 0, 0, 0)
        return (0,)
    def fetchall(self):
        if "ml_training_rows" in self.q:
            return [({"narr": "a"}, "Rent", "confirm", T0, "r1", T0 - datetime.timedelta(days=1)),
                    ({"narr": "b"}, "Rent", "correct_after_post", T0 - datetime.timedelta(days=20), "r2", T0 + datetime.timedelta(hours=3))]
        if "ml_tally_history_rows" in self.q: return [({"narr": "c"}, "Rent", "tally_history", T0, "r3")]
        return []
train.HISTORY = True
try:
    got = train.read_client(Cur(), "f", "c")
finally:
    train.HISTORY = False
rows = {r[4]: r for r in got[2]}
ok(len(got[2]) == 3 and all(len(r) == 5 for r in got[2]) and rows["r2"][0].get("_new") and not rows["r1"][0].get("_new") and not rows["r3"][0].get("_new"),
   "read_client: only an example created after the last good run started is new (%s)" % {k: bool(v[0].get("_new")) for k, v in rows.items()})

# 2. one example more: a noisy client of 150 ledgers, the same holdout, one duplicate line added in the training part
def noisy(seed=2, n=6000, k=150):
    r = random.Random(seed)
    words = ["demo%s%s" % (a, b) for a in "abcdefghij" for b in "klmnopqrst"]
    vend = [(" ".join(r.sample(words, 2)), r.randrange(k)) for _ in range(300)]
    F, y = [], []
    for i in range(n):
        v, l = r.choice(vend)
        if r.random() < 0.25: l = r.randrange(k)
        F.append({"narr": "UPI/%d/%s %s/demo@okdemo" % (r.randrange(10**9), v, r.choice(words)), "dir": r.choice(["out", "out", "in"]), "amt": r.randrange(100, 90000),
                  "date": (datetime.date(2026, 1, 1) + datetime.timedelta(days=i * 300 // n)).isoformat()})
        y.append("Ledger %03d" % l)
    return F, y
F, y = noisy()
cut = int(len(F) * 0.8)
with warnings.catch_warnings(record=True) as w:
    warnings.simplefilter("always")
    _, _, _, a1, a3 = train.scored(F, y, 0, cut, len(F))
conv = [x for x in w if "converge" in str(x.message).lower()]
G, z = F[:cut // 2] + [dict(F[10])] + F[cut // 2:], y[:cut // 2] + [y[10]] + y[cut // 2:]
_, _, _, b1, b3 = train.scored(G, z, 0, cut + 1, len(G))
ok(abs(a1.mean() - b1.mean()) < 0.015 and abs(a3.mean() - b3.mean()) < 0.015,
   "one example more, the same holdout: top-1 %.1f%% -> %.1f%%, top-3 %.1f%% -> %.1f%% (under 1.5 points each)" % (a1.mean() * 100, b1.mean() * 100, a3.mean() * 100, b3.mean() * 100))
ok(not conv, "   the linear model converges (no ConvergenceWarning: %d)" % len(conv))
mdl = train.Model().fit(F[:cut], y[:cut])
ok(mdl.lr.n_iter_ <= 30, "   in at most 30 passes, as many as before the fix (%d): the night's time box" % mdl.lr.n_iter_)

# 2b. the same-holdout comparison costs one fit more, never a whole evaluate (3 fits)
fits = [0]
real_fit = train.Model.fit
def counted(self, F, y): fits[0] += 1; return real_fit(self, F, y)
train.Model.fit = counted
try:
    train.learn(prev, old, [], "v"); plain = fits[0]; fits[0] = 0
    m3, _, _ = train.learn(prev, old + back, [], "v")
finally:
    train.Model.fit = real_fit
ok(fits[0] == plain + 1 and (m3.get("model") or {}).get("same_holdout"), "same holdout: one fit more than a night with nothing new (%d, %d)" % (fits[0], plain))
# every new line in the holdout: tonight is compared with itself (rollback moot), so drift still reads the stored number
late = [row(3000 + j, "NEFT/DEMOREF%d/DEMONEWPARTY%s" % (j, "MNOPQRSTUVWXYZ"[j % 14]), L[j % 14 % len(L)] if j % 3 else L[j * 5 % len(L)],
            200 + j, new=True, event="correct_after_post") for j in range(30)]
m4, _, _ = night(prev, old + late)
ok(m4["status"] == "ok" and m4.get("drift") and "accuracy fell from 100%" in (m4.get("drift_why") or ""),
   "   all new lines in the holdout: kept (the training lines are the same), drift read against the stored number (%s, %s)" % (m4["status"], m4.get("drift_why")))

# 3. kept past the rollback limit: flagged as drift
lin = lambda t1, at=None: {"status": "ok", "examples": 4000, "all_top1": t1, "at98": at, "threshold98": None,
                           "models": {"linear": {"all_top1": t1, "at98": at}}, "model": {"at98": at}}
last = {"all_top1": 0.477, "at98": {"accuracy": None}}
m, _, _ = train.finish(last, 3, 0, lin(0.431), [], [("r1", "Rent", 0.5, [], True)])
ok(m["status"] == "ok" and m.get("drift") is True and "kept past the %d-night rollback limit" % train.ROLLBACK_MAX in (m.get("drift_why") or "")
   and "top-1 fell from 47.7% to 43.1%" in (m.get("drift_why") or ""), "drift: kept on the 4th night at 43.1%% against 47.7%%: status ok, drift flagged (%s)" % m.get("drift_why"))
m, _, _ = train.finish(last, 0, 0, lin(0.431), [], [])
ok(m["status"] == "rolled_back", "   inside the limit it is still rolled back")
m, _, _ = train.finish(last, 3, 0, lin(0.47), [], [])
ok(m["status"] == "ok" and not m.get("drift"), "   past the limit but not worse than the rollback rule: no drift flag")

# 4. suggestions only above the app's bar (app/src/lib/mlShow.js: top-1 >= BAR, or proven at 98% on MIN98+ lines)
js = open(os.path.join(HERE, "..", "app", "src", "lib", "mlShow.js")).read()
jbar, jmin = float(re.search(r"\bBAR = ([\d.]+)", js).group(1)), int(re.search(r"\bMIN98 = (\d+)", js).group(1))
ok(getattr(train, "BAR", None) == jbar and getattr(train, "MIN98", None) == jmin, "bar: train.py's BAR %s and MIN98 %s are the app's (%s, %s)"
   % (getattr(train, "BAR", None), getattr(train, "MIN98", None), jbar, jmin))
P = [("r%d" % i, "Rent", 0.5, [], True) for i in range(40)]
def wrote(t1, thr=None, at=None):
    x = lin(t1, at); x["threshold98"] = thr
    m, _, p = train.finish(None, 0, 0, x, [], list(P))
    return len(p), m["predictions"]
ok(wrote(0.0) == (0, 0), "   top-1 0%% on 8 lines: no suggestions written (wrote %s)" % (wrote(0.0),))
ok(wrote(0.79) == (0, 0) and wrote(0.8) == (40, 40), "   79%: none; 80%: all 40")
ok(wrote(0.5, 0.99, {"accuracy": 0.99, "n": 20}) == (40, 40) and wrote(0.5, 0.99, {"accuracy": 0.99, "n": 19}) == (0, 0) and wrote(0.5, None, {"accuracy": 0.99, "n": 50}) == (0, 0),
   "   under 80% but proven at 98% (20+ lines, a threshold98): written; 19 lines or no threshold98: none")

print("all passed" if not fails else "%d failed" % len(fails))
sys.exit(1 if fails else 0)
