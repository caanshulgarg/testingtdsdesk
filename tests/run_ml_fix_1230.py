"""python3 run_ml_fix_1230.py - unit tests (no database) for server/ml-nightly/train.py's 30-Dec-2026 fixes:
1. the shared model's rollback compares tonight's model with the last good one's data ON THE SAME HOLDOUT (shared_holdout
   old: tonight's first 80% less the lines decided since the last good shared run), never with a number stored on
   another night's lines; 2. a drop measured on fewer than ROLLBACK_MIN (30) holdout lines is not a rollback: "too few to
   judge" is recorded instead (client, task and shared). Made-up data only. ML_DIR: another train.py's folder (the RED run)."""
import os, sys, datetime
sys.path.insert(0, os.environ.get("ML_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
D0 = datetime.datetime(2026, 6, 1, tzinfo=datetime.timezone.utc)
day = lambda i: D0 + datetime.timedelta(days=i)
def row(i, narr, label):
    return ({"narr": narr, "dir": "out", "date": day(i).date().isoformat(), "vtype": "Payment"}, label, "confirm", day(i), "r%d" % i)
HEADS = {"ESIC Payable": "ESI Payable", "Office Rent": "Rent", "Fuel Exp": "Fuel"}

class Cur:   # what shared_run asks the database: the last good shared model (stored precision), the nights rolled back since
    def __init__(self, stored): self.stored, self.ins, self.last = stored, [], None
    def execute(self, q, a=None):
        self.last = q
        if q.startswith("insert into ml_shared_metrics"): self.ins.append(a)
    def executemany(self, q, a): pass
    def fetchone(self):
        if "select model, run_id from ml_shared_metrics" in self.last: return ({"precision": self.stored}, 7)
        if "count(distinct" in self.last: return (0,)
        raise AssertionError(self.last)

def run(clients, stored):
    cur = Cur(stored)
    m = train.shared_run(cur, 8, "v-test", clients, {}, False)
    model = cur.ins[0][-1].obj if hasattr(cur.ins[0][-1], "obj") else cur.ins[0][-1]
    return m, model

# 1a. a harder holdout tonight, no line new since the last good run: tonight's model IS that model's data -> never rolled
#     back, however far under the stored 100% it measures (the 30-Dec morning: 89.9% against 93.5%, 0 of 9 cold clients)
def hard(k):
    rows = [row(i, "ESIC CHALLAN" if i % 2 else "RENT", "ESIC Payable" if i % 2 else "Office Rent") for i in range(80)]
    rows += [row(80 + i, "ESIC CHALLAN" if i % 2 else "RENT", "ESIC Payable" if i % 2 else "Fuel Exp") for i in range(20)]   # rent booked to fuel tonight
    return train.shared_client(rows, HEADS, day(500))
A = {("f%d" % k, "c%d" % k): hard(k) for k in range(3)}
n, cov, prec = train.shared_holdout(A)
ok(n == 60 and abs(prec - 0.5) < 1e-9, "1a: tonight's holdout precision is 50%% on %d lines (%s)" % (n, prec))
m, model = run(A, 1.0)
ok(m["status"] == "ok", "1a: no line decided since the last good run: not rolled back against its stored 100%% (%s: %s)" % (m["status"], m["error"]))
ok((model.get("same_holdout") or {}).get("same_training") is True and abs(model["same_holdout"]["precision"] - 0.5) < 1e-9,
   "1a: model->'same_holdout' says the last good data is tonight's own, on the same holdout (%s)" % model.get("same_holdout"))

# 1b. lines decided since the last good run teach rent -> fuel: on the same holdout the last good data is right (100%),
#     tonight's 50% -> rolled back, although the stored number (50%) would have said "no drop"
def poisoned(k):
    rows = [row(i, "ESIC CHALLAN" if i % 5 else "RENT", "ESIC Payable" if i % 5 else "Office Rent") for i in range(50)]
    rows += [row(50 + i, "RENT", "Fuel Exp") for i in range(30)]                                  # new since day 49
    rows += [row(80 + i, "ESIC CHALLAN" if i % 2 else "RENT", "ESIC Payable" if i % 2 else "Office Rent") for i in range(20)]
    return train.shared_client(rows, HEADS, day(49))
B = {("f%d" % k, "c%d" % k): poisoned(k) for k in range(3)}
ok(abs(train.shared_holdout(B)[2] - 0.5) < 1e-9 and abs(train.shared_holdout(B, old=True)[2] - 1.0) < 1e-9,
   "1b: same holdout: tonight's data 50%%, the last good model's data 100%% (%s, %s)" % (train.shared_holdout(B)[2], train.shared_holdout(B, old=True)[2]))
m, model = run(B, 0.5)
ok(m["status"] == "rolled_back" and "precision fell from 100.0% to 50.0%" in (m["error"] or ""), "1b: rolled back on the same holdout, not on the stored number (%s)" % m["error"])
ok(model["same_holdout"] == {"precision": 1.0, "same_training": False}, "1b: model->'same_holdout' keeps the last good data's precision (%s)" % model.get("same_holdout"))
ok(len(train.shared_client([row(1, "RENT", "Office Rent")], HEADS)) == 5 and not train.shared_client([row(1, "RENT", "Office Rent")], HEADS)[4],
   "   with no last good run (since None), nothing counts as new")

# 2. too few to judge
R = train.rollback_why
g = {"all_top1": 1.0}
m14 = {"all_top1": 0.786, "holdout": 14}
ok(R(g, m14, at98=False) is None and m14.get("too_few", "").startswith("too few to judge (14 holdout lines, under 30): top-1 fell from 100.0% to 78.6%"),
   "2: 100%% -> 78.6%% on 14 holdout lines (Leads Insurance payroll): no rollback, 'too few to judge' (%s)" % m14.get("too_few"))
ok(train.ROLLBACK_MIN == train.MIN_EXAMPLES == 30, "   the floor is the job's own MIN_EXAMPLES, 30")
m30 = {"all_top1": 0.786, "holdout": 30}
ok(R(g, m30, at98=False) and "too_few" not in m30, "   on 30 holdout lines the same drop rolls back")
ok(R(g, {"all_top1": 0.5}, at98=False), "   no holdout count given (the old callers' numbers): judged as before")
ok(R(g, {"all_top1": 0.99, "holdout": 5}) is None, "   no drop on few lines: nothing noted either")
# the shared model: precision is over the lines it suggested on
C = {k: (x[0], x[1], x[2], {kk: 1 for kk in list(x[3])[:1]}, x[4]) for k, x in B.items()}
m, model = run(C, 0.5)
ok(m["status"] == "ok" and "too few to judge" in (model.get("too_few") or "") and "precision fell" in model["too_few"],
   "2: the shared model on a holdout of a few lines: kept, 'too few to judge' in its model (%s)" % model.get("too_few"))
# a client: finish on a small holdout keeps tonight's model, noted in model->'too_few'
train.ROLLBACK_ON = True
rr = lambda n: [({"narr": "UPI/P%d/%d" % (i % 4, i), "amt": 100, "dir": "out", "key": "upi:p%d" % (i % 4), "date": "2026-01-%02d" % (1 + i % 28)}, "L%d" % (i % 4), "confirm", None, i) for i in range(n)]
m, _, preds = train.finish({"all_top1": 1.5}, 0, 0, *train.learn({"all_top1": 1.5}, rr(60), [("x", {"narr": "UPI/P1/9", "dir": "out"})], "v"))
ok(m["status"] == "ok" and "too few to judge (12 holdout lines" in (m["model"].get("too_few") or ""), "2: a client's 12 holdout lines: kept, noted (%s)" % m["model"].get("too_few"))
m, _, _ = train.finish({"all_top1": 1.5}, 0, 0, *train.learn({"all_top1": 1.5}, rr(200), [("x", {"narr": "UPI/P1/9", "dir": "out"})], "v"))
ok(m["status"] == "rolled_back" and "too_few" not in m["model"], "   on 40 holdout lines: rolled back as before (%s)" % m.get("error"))
# past the rollback limit (streak 3), a drop on too few lines is still noted
m, _, _ = train.finish({"all_top1": 1.5}, train.ROLLBACK_MAX, 0, *train.learn({"all_top1": 1.5}, rr(60), [("x", {"narr": "UPI/P1/9", "dir": "out"})], "v"))
ok(m["status"] == "ok" and "too few to judge" in (m["model"].get("too_few") or ""), "   past the %d-night limit on 12 lines: kept, still noted (%s)" % (train.ROLLBACK_MAX, m["model"].get("too_few")))
# a task
tr = lambda n: [({"party": "Party %d" % (i % 4), "narr": "bill %d" % i, "date": "2026-%02d-%02d" % (1 + i // 28 % 12, 1 + i % 28)}, "Ledger %d" % (i % 4), "tally_history", D0, "t%d" % i) for i in range(n)]
m, _ = train.learn_task("payroll_head", tr(70), [], "v", prev={"all_top1": 1.5})
ok(m["status"] == "ok" and m["holdout"] == 14 and "too few to judge (14 holdout lines" in (m["model"].get("too_few") or ""), "2: a task on 14 holdout lines: kept, noted (%s)" % (m.get("model") or {}).get("too_few"))
m, _ = train.learn_task("payroll_head", tr(200), [], "v", prev={"all_top1": 1.5})
ok(m["status"] == "rolled_back", "   on 40: rolled back as before (%s)" % m.get("error"))

# 3. (1-Jan-2027) the last good model's own holdout counts too: its score on a tiny holdout never holds a client back
g20 = {"all_top1": 0.9, "holdout": 20}
m38 = {"all_top1": 0.5, "holdout": 38}
ok(R(g20, m38, at98=False) is None and m38.get("too_few", "").startswith("too few to judge (last good model on 20 holdout lines, under 30): top-1 fell from 90.0% to 50.0%"),
   "3: last good 90%% on 20 lines, tonight 50%% on 38: no rollback, 'too few to judge' (%s)" % m38.get("too_few"))
m38 = {"all_top1": 0.5, "holdout": 38}
ok(R({"all_top1": 0.9, "holdout": 40}, m38, at98=False) and "too_few" not in m38, "   both holdouts 30+ (40 and 38): rolls back as before")
m38 = {"all_top1": 0.5, "holdout": 38}
ok(R({"all_top1": 0.9}, m38, at98=False) and "too_few" not in m38, "   a last good record without its holdout (stored before 1-Jan-2027): unknown, judged on tonight's alone, as before")
m12 = {"all_top1": 0.5, "holdout": 12}
ok(R(g20, m12, at98=False) is None and "(12 holdout lines, under 30)" in m12.get("too_few", ""), "   both small: tonight's count is the one named")
# the count is stored with the last good model: a client's served record, a task's model
m, _, _ = train.finish(None, 0, 0, *train.learn(None, rr(200), [("x", {"narr": "UPI/P1/9", "dir": "out"})], "v"))
ok(m["status"] == "ok" and m["model"]["served"].get("holdout") == m["holdout"] == 40, "3: a client's model->'served' keeps its holdout count (%s)" % m["model"]["served"].get("holdout"))
m, _, _ = train.finish({"served": {"all_top1": 1.5, "holdout": 20}}, 0, 0, *train.learn({"served": {"all_top1": 1.5, "holdout": 20}}, rr(200), [("x", {"narr": "UPI/P1/9", "dir": "out"})], "v"))
ok(m["status"] == "ok" and "last good model on 20 holdout lines" in (m["model"].get("too_few") or ""), "   finish: last good served on 20 lines, tonight on 40: kept, noted (%s)" % m["model"].get("too_few"))
m, _ = train.learn_task("payroll_head", tr(200), [], "v")
ok(m["status"] == "ok" and m["model"].get("holdout") == 40, "3: a task's model keeps its holdout count (%s)" % m["model"].get("holdout"))
m, _ = train.learn_task("payroll_head", tr(200), [], "v", prev={"all_top1": 1.5, "holdout": 20})
ok(m["status"] == "ok" and "last good model on 20 holdout lines" in (m["model"].get("too_few") or ""), "   a task: last good on 20 lines, tonight on 40: kept, noted (%s)" % (m.get("model") or {}).get("too_few"))

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
