"""python3 bench_ml_time.py [BASE_REV] - the time one client's bank model takes (train.learn: the A/B, the main evaluate, the
weights' A/B, the same-holdout comparison, the trees; as the nightly run calls it), this checkout's train.py against BASE_REV's
(default origin/staging-next), on made-up clients: 15,000 lines / 400 ledgers and 40,000 lines / 150 ledgers, with a last
good model, 10% of examples weighted (a known match) and 5% new since the last good run, spread over the training part (the
worst case: every extra evaluate runs). Asserts this checkout takes at most MAX_RATIO (default 1.3) times the base on each.
Made-up data only; a few minutes."""
import os, sys, json, time, random, datetime, subprocess, tempfile
HERE = os.path.dirname(os.path.abspath(__file__))
ML = os.path.join(HERE, "..", "server", "ml-nightly")
MAX_RATIO = float(os.environ.get("MAX_RATIO") or 1.3)

CHILD = r"""
import sys, time, json, random, datetime, warnings; warnings.filterwarnings("ignore")
sys.path.insert(0, sys.argv[1]); import train
n, k = int(sys.argv[2]), int(sys.argv[3])
train.AB = train.MODELS_ON = train.ROLLBACK_ON = True
r = random.Random(11)
words = ["demo%s%s" % (a, b) for a in "abcdefghijklmnop" for b in "qrstuvwxyz"]
vend = [(" ".join(r.sample(words, 2)), r.randrange(k)) for _ in range(3 * k)]
t0 = datetime.datetime(2026, 12, 1, tzinfo=datetime.timezone.utc)
rows = []
for i in range(n):
    v, l = r.choice(vend)
    if r.random() < 0.25: l = r.randrange(k)
    f = {"narr": "UPI/%d/%s %s/demo@okdemo" % (r.randrange(10**9), v, r.choice(words)), "dir": r.choice(["out", "out", "in"]), "amt": r.randrange(100, 90000),
         "date": (datetime.date(2025, 4, 1) + datetime.timedelta(days=i * 600 // n)).isoformat()}
    if i % 10 == 3: f["_w"] = train.KNOWN_W
    if i % 20 == 7 and i < 0.8 * n: f["_new"] = 1
    rows.append((f, "Ledger %03d" % l, "tally_history", t0, "ref-%d" % i))
prev = {"all_top1": 0.5, "at98": {"n": 0, "accuracy": None}, "served": {"all_top1": 0.5, "at98": {"n": 0, "accuracy": None}}}
s = time.time()
m, _, _ = train.learn(prev, rows, [], "v")
print(json.dumps({"seconds": round(time.time() - s, 1), "top1": m.get("all_top1"), "status": m.get("status")}))
"""

def run(path, n, k):
    p = subprocess.run([sys.executable, "-c", CHILD, path, str(n), str(k)], capture_output=True, text=True, timeout=3600)
    if p.returncode: sys.exit("benchmark child failed: " + p.stderr[-800:])
    return json.loads(p.stdout.strip().splitlines()[-1])

base_rev = sys.argv[1] if len(sys.argv) > 1 else "origin/staging-next"
with tempfile.TemporaryDirectory() as d:
    open(os.path.join(d, "train.py"), "w").write(subprocess.run(["git", "show", base_rev + ":server/ml-nightly/train.py"], cwd=HERE, capture_output=True, text=True, check=True).stdout)
    open(os.path.join(d, "shared_words.txt"), "w").write(open(os.path.join(ML, "shared_words.txt")).read())
    fails = []
    for n, k in ((15000, 400), (40000, 150)):
        b, h = run(d, n, k), run(ML, n, k)
        ratio = h["seconds"] / b["seconds"]
        print("%6d lines, %3d ledgers: base %s s (top-1 %.3f), this %s s (top-1 %.3f): %.2fx" % (n, k, b["seconds"], b["top1"], h["seconds"], h["top1"], ratio), flush=True)
        if ratio > MAX_RATIO: fails.append("%d/%d: %.2fx" % (n, k, ratio))
print("all passed" if not fails else "over %.2fx: %s" % (MAX_RATIO, ", ".join(fails)))
sys.exit(1 if fails else 0)
