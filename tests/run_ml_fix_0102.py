"""python3 run_ml_fix_0102.py - unit test (no database) for server/ml-nightly/train.py's 2-Jan-2027 fix: a last good model
saved before 1-Jan-2027 has no holdout count in its json (client: model->'served'->'holdout'; task: model->'holdout'), so
read_client / read_task take it from that row's own holdout column (staging: CONTOUR BUILDCON, run 10, 90% on 20 lines,
rolled back on 50% of 38). Made-up data only. ML_DIR: another train.py's folder (the RED run)."""
import os, sys, datetime
sys.path.insert(0, os.environ.get("ML_DIR") or os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "server", "ml-nightly"))
import train

fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
train.FILLED_ON = train.HISTORY = False

class Cur:   # the last good row (holdout column 20, as stored), 0 for counts, nothing else
    def __init__(self, good): self.good, self.q = good, ""
    def execute(self, q, a=None): self.q = q
    def fetchall(self): return []
    def fetchone(self):
        if "status = 'ok' order by" in self.q: return self.good
        if "count(*)" in self.q: return (0,) * 5
        return (0,)

T = datetime.datetime(2026, 12, 29, 21, tzinfo=datetime.timezone.utc)
old = lambda: {"served": {"name": "linear", "all_top1": 0.9, "at98": None}}
prev = train.read_client(Cur((old(), None, 10, T, 20)), "f", "c")[0]
ok(prev["served"].get("holdout") == 20, "client: last good json without the count: the row's holdout column (%s)" % prev["served"].get("holdout"))
prev = train.read_client(Cur(({"served": {"all_top1": 0.9, "holdout": 45}}, None, 10, T, 20)), "f", "c")[0]
ok(prev["served"]["holdout"] == 45, "   one stored in the json wins")
m = {"all_top1": 0.5, "holdout": 38}
prev = train.read_client(Cur((old(), None, 10, T, 20)), "f", "c")[0]
ok(train.rollback_why(prev["served"], m, at98=False) is None and "last good model on 20" in m.get("too_few", ""), "   CONTOUR: 90% on 20, tonight 50% on 38: too few to judge, no rollback")
tprev = train.read_task(Cur((None, {"all_top1": 0.9}, 10, 20)), "f", "c", "payroll_head")[3]
ok(tprev.get("holdout") == 20, "task: last good json without the count: the row's holdout column (%s)" % tprev.get("holdout"))

print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
