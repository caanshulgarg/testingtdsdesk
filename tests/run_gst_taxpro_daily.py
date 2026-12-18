"""python3 run_gst_taxpro_daily.py - gst-taxpro's daily run fetching a filed GSTR-3B again (the reviews of c8ef71e4c and
d617ca841: RETSUM says nothing of saved or filed, so a 3B fetched on or before the filing date the portal's return status
list (TRACK) gives may be the saved return): under Deno, against fake_supabase.py and a stand-in for TaxPro.
  S0 no TRACK entry, or no TRACK row: no 3B fetched again
  S1 fetched on the filing day: fetched again once, then not; fetched before the filing day: again; after: not
  S2 filed today: the day's five runs fetch it once (20 hours between fetches)
  S3 the fetch again failing (a portal error, HTTP 500, "Return not filed"): tried once in 20 hours, the 3B kept, its
     time kept, counted as failed, never as fetched
  S4 TRACK's odd rows (not filed, a bad date, no list, other shapes): the run goes on
  S5 three periods filed: each fetched again once
Needs Deno (DENO, default: the deno on the PATH, /opt/deno/deno or /tmp/deno-bin/deno)."""
import os, sys, json, time, threading, subprocess, http.server, urllib.request
from urllib.parse import urlparse, parse_qs
import shutil
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
R = os.path.join(HERE, "..")
import fake_supabase as F
F.PORT = 9352
DENO = os.environ.get("DENO") or shutil.which("deno") or next((p for p in ("/opt/deno/deno", "/tmp/deno-bin/deno") if os.path.exists(p)), None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w); 
    if not c: fails.append(w)
def per(n):
    t = time.gmtime(time.time() + 5.5 * 3600); y, m = t.tm_year, t.tm_mon - n
    while m < 1: m += 12; y -= 1
    return "%02d%d" % (m, y)
def istd(off_days=0): return time.strftime("%d-%m-%Y", time.gmtime(time.time() + 5.5 * 3600 + off_days * 86400))
def iso(off_days=0): return time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + off_days * 86400))
TP = {"calls": [], "fail3b": None, "track": []}
class TPH(http.server.BaseHTTPRequestHandler):
    def log_message(self, *a): pass
    def out(self, code, obj):
        b = json.dumps(obj).encode(); self.send_response(code); self.send_header("Content-Type", "application/json"); self.send_header("Content-Length", str(len(b))); self.end_headers(); self.wfile.write(b)
    def handle_any(self):
        u = urlparse(self.path); q = {k: v[0] for k, v in parse_qs(u.query).items()}; p = u.path
        n = int(self.headers.get("Content-Length") or 0); self.rfile.read(n) if n else None
        TP["calls"].append((p, q.get("action", ""), q.get("ret_period") or q.get("fy")))
        if p == "/taxpayerapi/dec/v1.0/authenticate":
            a = q["action"]
            if a == "OTPREQUEST": return self.out(200, {"status_cd": "1"})
            if a == "AUTHTOKEN": return self.out(200, {"status_cd": "1", "auth_token": "TOK1", "expiry": 360})
            if a == "REFRESHTOKEN": return self.out(200, {"status_cd": "1", "auth_token": "TOK2", "expiry": 360})
        if p.endswith("gstr3b"):
            if TP["fail3b"] == "error": return self.out(200, {"status_cd": "0", "error": {"message": "Something went wrong at GSTN", "error_cd": "RT-500"}})
            if TP["fail3b"] == "http": return self.out(500, {"message": "upstream"})
            if TP["fail3b"] == "none": return self.out(200, {"status_cd": "0", "error": {"message": "Return not filed for the period", "error_cd": "RET11402"}})
            return self.out(200, {"status_cd": "1", "data": {"ret_period": q["ret_period"], "v": len(TP["calls"])}})
        if p == "/taxpayerapi/dec/v1.0/returns" and q.get("action") == "RETTRACK":
            return self.out(200, {"status_cd": "1", "data": {"EFiledlist": TP["track"]}})
        if "gstr1" in p: return self.out(200, {"status_cd": "1", "data": {"ret_period": q.get("ret_period"), "sec_sum": []}})
        if "gstr2b" in p: return self.out(200, {"chksum": "x", "data": {"gstin": q["gstin"], "rtnprd": q["ret_period"], "docdata": {}}})
        self.out(404, {"message": "no such path " + p})
    def do_GET(self): self.handle_any()
    def do_POST(self): self.handle_any()
tps = http.server.ThreadingHTTPServer(("127.0.0.1", 9351), TPH); threading.Thread(target=tps.serve_forever, daemon=True).start()
FIRM, USER, JWT = "f-1", "u-1", "user-jwt-1"
F.USERS[JWT] = {"id": USER, "email": "a@b.c"}
F.T["members"].append({"user_id": USER, "firm_id": FIRM, "active": True, "role": "owner"})
G = "07AAACT1234A1Z5"
F.T["clients"] += [{"id": "c-0", "firm_id": FIRM, "gstin": G, "pan": None, "deleted": False, "status": "active"}]
F.SECRETS["gsp:taxpro:aspid"] = "ASP"; F.SECRETS["gsp:taxpro:password"] = "PW"
F.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % F.PORT, SUPABASE_SERVICE_ROLE_KEY=F.SERVICE, SUPABASE_ANON_KEY="anon-key",
           TAXPRO_BASE_URL="http://127.0.0.1:9351", TAXPRO_EINV_URL="http://127.0.0.1:9351", TAXPRO_ASP_ID="", TAXPRO_ASP_PASSWORD="")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(R, "server", "gst-taxpro", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
log = []; threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body, cron=False):
    h = {"Content-Type": "application/json"}
    if cron: h["x-cron-key"] = F.CRON_KEY
    else: h["Authorization"] = "Bearer " + JWT
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers=h)
    try: r = urllib.request.urlopen(rq, timeout=120); return json.loads(r.read())
    except urllib.error.HTTPError as e: return json.loads(e.read() or b"{}")
ret = lambda form, p: next((r for r in F.T.get("gst_returns", []) if r["gstin"] == G and r["form"] == form and r["period"] == p), None)
def fyOf(p): m, y = int(p[:2]), int(p[2:]); s = y if m >= 4 else y - 1; return "%d-%s" % (s, str(s + 1)[2:])
def seed(fetched3b_days, track):
    """every wanted return kept, fetched recently (not wanted again), the 3Bs fetched `fetched3b_days` days ago; TRACK kept with `track`"""
    F.T["gst_returns"] = []
    rows = [("2B", per(1))] + [(f, per(n)) for n in (1, 2, 3) for f in ("R1", "3B")]
    for f, p in rows:
        F.T["gst_returns"].append({"firm_id": FIRM, "gstin": G, "form": f, "period": p, "status": "ok", "fetched_at": iso(fetched3b_days if f == "3B" else 0), "data": {"ret_period": p, "v": 0}, "error": None})
    for fy in sorted({fyOf(per(0)), fyOf(per(3))}):
        F.T["gst_returns"].append({"firm_id": FIRM, "gstin": G, "form": "TRACK", "period": fy, "status": "ok", "fetched_at": iso(0), "data": {"EFiledlist": track}, "error": None})
n3 = lambda since: [c[2] for c in TP["calls"][since:] if c[0].endswith("gstr3b")]
try:
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    else: print("".join(log[-20:])); raise SystemExit("the function did not start")
    call({"action": "otp", "gstin": G, "username": "user1"}); r = call({"action": "auth", "gstin": G, "username": "user1", "otp": "575757", "days": 7})
    ok(r.get("ok"), "session: %s" % r)
    P1 = per(1)
    tr = lambda dof, st="Filed", rp=None: [{"valid": "Y", "mof": "ONLINE", "dof": dof, "rtntype": "GSTR3B", "ret_prd": rp or P1, "arn": "AA07X", "status": st}]
    # S0 no TRACK entries
    seed(-3, []); c = len(TP["calls"]); r = call({"action": "daily"}, cron=True)
    ok(r.get("ok") and n3(c) == [], "S0 no TRACK 3B entry: no 3B fetched again (%s, %s)" % (n3(c), r))
    # S0b no TRACK rows at all
    seed(-3, []); F.T["gst_returns"] = [x for x in F.T["gst_returns"] if x["form"] != "TRACK"]; c = len(TP["calls"]); r = call({"action": "daily"}, cron=True)
    ok(r.get("ok") and n3(c) == [], "S0b no TRACK row at all (it is fetched now): no 3B fetched again (%s, %s)" % (n3(c), {k: r.get(k) for k in ("fetched","none","failed")}))
    # S1 3B fetched 3 days ago, filed 3 days ago (same day): fetched again once
    seed(-3, tr(istd(-3))); c = len(TP["calls"]); r = call({"action": "daily"}, cron=True)
    ok(n3(c) == [P1] and ret("3B", P1)["fetched_at"][:10] == iso(0)[:10], "S1 fetched on the filing day: fetched again (%s) fetched_at now %s" % (n3(c), ret("3B", P1)["fetched_at"]))
    c = len(TP["calls"]); r = call({"action": "daily"}, cron=True)
    ok(n3(c) == [], "S1 next run: not again (%s)" % n3(c))
    # S1b fetched 3 days ago, filed 2 days ago: again; fetched 1 day ago, filed 2 days ago: not
    seed(-3, tr(istd(-2))); c = len(TP["calls"]); call({"action": "daily"}, cron=True); ok(n3(c) == [P1], "S1b fetched before filing day: fetched again (%s)" % n3(c))
    seed(-1, tr(istd(-2))); c = len(TP["calls"]); call({"action": "daily"}, cron=True); ok(n3(c) == [], "S1c fetched after filing day: not again (%s)" % n3(c))
    # S2 filed today: every run of the day fetches again (the day's 5 runs)
    seed(-1, tr(istd(0))); c = len(TP["calls"])
    for i in range(5): call({"action": "daily"}, cron=True)
    ok(n3(c) == [P1], "S2 filed today, the day's 5 runs: fetched again once (%s)" % n3(c))
    # S3 the fetch again fails: fetched_at stays, so it is tried at every run
    for mode in ("error", "http", "none"):
        seed(-3, tr(istd(-2))); TP["fail3b"] = mode; c = len(TP["calls"]); rs = []
        for i in range(3): rs.append(call({"action": "daily"}, cron=True))
        TP["fail3b"] = None
        rr = ret("3B", P1)
        ok(n3(c) == [P1] and rr["status"] == "ok" and rr["fetched_at"][:10] == iso(-3)[:10] and str(rr.get("error") or "").startswith("[tried ") and rs[0].get("failed") == 1 and rs[0].get("fetched") == 0 and all(x.get("failed") == 0 for x in rs[1:]),
           "S3[%s] the fetch again failing: tried once in 3 runs, the 3B and its time kept, the try kept, counted as failed (%s, %s, %s)" % (mode, n3(c), (rr.get("error") or "")[:60], [{k: x.get(k) for k in ("fetched","none","failed")} for x in rs]))
    # S4 TRACK oddities: not filed status, bad date, ret_prd quarter, missing list, other return types
    for name, t in (("not filed", tr(istd(-2), "Not Filed")), ("bad dof", tr("2026-12-01")), ("null list", None), ("weird", [{"rtntype": "GSTR-3B", "ret_prd": P1, "dof": istd(-2), "status": "filed"}, None, 5, "x"])):
        seed(-3, t); c = len(TP["calls"]); r = call({"action": "daily"}, cron=True)
        ok(r.get("ok") and (n3(c) == ([P1] if name == "weird" else [])), "S4[%s] the run goes on (%s, %s)" % (name, n3(c), r.get("error")))
    # S5 several periods filed: TRACK for per(1..3) - each fetched once
    seed(-30, [x for n in (1, 2, 3) for x in tr(istd(-20), rp=per(n))]); c = len(TP["calls"]); call({"action": "daily"}, cron=True)
    ok(sorted(n3(c)) == sorted([per(1), per(2), per(3)]), "S5 three periods: each fetched again once (%s)" % n3(c))
    c = len(TP["calls"]); call({"action": "daily"}, cron=True); ok(n3(c) == [], "S5 then none (%s)" % n3(c))
finally:
    fn.terminate(); fn.wait(5)
    errs = [l for l in log if "rror" in l and '"taxpro":' not in l][:8]  # the stand-in's portal errors are logged by design
    print("deno log errors:", errs)
    ok(not errs, "no error in the function's log (%s)" % errs)
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
