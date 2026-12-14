"""python3 run_bridge_rekey_ingest.py - next-fix-bridge-rekey (staging 14-Dec-2026): a bridge handed a second computer key by
the page some 20 s after its first, before its first heartbeat, asked to move to it (own_key) and was refused as "another
Windows user's" for the very same Windows login; the second key was then refused for ever ("it belongs to ...").
tally-ingest (server/tally-cloud/index.ts under Deno, against the stand-in for Supabase, fake_supabase.py; its
tally_bridge_own_key_move given the database's rule: the Windows user FinCom has for the bridge on the old key, lower-cased,
must equal the one asked with). Made-up computer, logins and keys only. Checks:
  1. a hello that binds a bridge keeps its line on the key at once (computer, Windows user, version, port), before any
     heartbeat; a later hello leaves a line FinCom already has as it is.
  2. the move right after the first hello (no heartbeat yet): moved (it was refused as another Windows user's).
  3. the same login written without its computer ("madeup" for "PC-MADEUP\\madeup"): moved, asked with the name FinCom has.
  4. another Windows login: refused, as before. A key FinCom has heard nothing of the bridge on: refused in plain words, never
     "another Windows user's".
Needs Deno (DENO, default: the deno on the PATH or /opt/deno/deno)."""
import os, sys, json, time, hashlib, subprocess, threading, urllib.request, urllib.error, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as FS
DENO = os.environ.get("DENO") or shutil.which("deno") or "/opt/deno/deno"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
FIRM = "99999999-9999-9999-9999-999999991214"
def key(ch): return "fcd_" + ch * 48
def dev(n, ch, info=None):
    d = {"id": "d1214000-0000-0000-0000-00000000000%d" % n, "firm_id": FIRM, "name": "PC-MADEUP · PC-MADEUP\\madeup", "key_hash": hashlib.sha256(key(ch).encode()).hexdigest(), "revoked": False, "info": info or {}, "version": "2.5.27"}
    FS.T["tally_devices"].append(d); return d
D1, D2, D3, D4, D5, D6 = dev(1, "a"), dev(2, "b"), dev(3, "c"), dev(4, "d"), dev(5, "e"), dev(6, "f")
D7, D8 = dev(7, "7"), dev(8, "8")
G = lambda bid, user="PC-MADEUP\\madeup": {"id": bid, "computer": "PC-MADEUP", "user": user, "mode": "main", "runMode": "user", "version": "2.5.27", "port": 9101}
B1, B2, B3, B4, B5 = "go-aaaa00001214", "go-bbbb00001214", "go-cccc00001214", "go-dddd00001214", "go-eeee00001214"
real = FS.rpc
def rpc(fn, a):
    # migration 54's tally_bridge_own_key_move, its Windows user check (tally_bridge_user(p_from, b) = lower(btrim(p_user)))
    if fn == "tally_bridge_own_key_move":
        FS.ARGS.setdefault(fn, []).append(a)
        d = next((x for x in FS.T["tally_devices"] if x["id"] == a["p_from"]), {})
        u = (((d.get("info") or {}).get("bridges") or {}).get(a["p_bridge"]) or {}).get("user")
        if not u or u.strip().lower() != str(a.get("p_user") or "").strip().lower():
            return {"ok": False, "moved": False, "bridge": a["p_bridge"], "error": "Not moved: FinCom knows that bridge on the old key as another Windows user's."}
        for x in FS.T.get("tally_bridge_ids", []):
            if x["bridge_id"] == a["p_bridge"] and x["device_id"] == a["p_from"]: x["device_id"] = a["p_to"]
        return {"ok": True, "moved": True, "bridge": a["p_bridge"]}
    return real(fn, a)
FS.rpc = rpc
FS.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % FS.PORT, SUPABASE_SERVICE_ROLE_KEY=FS.SERVICE, SUPABASE_ANON_KEY="anon-key")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body, k):
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-fincom-device": k})
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
def hello(g, k): return call({"kind": "hello", "version": "2.5.27", "bridge": g, "info": {"computer": "PC-MADEUP", "user": g["user"]}}, k)
def own(g, newk, oldk): return call({"kind": "own_key", "version": "2.5.27", "bridge": g, "oldKey": oldk}, newk)
def line(d, bid): return ((d.get("info") or {}).get("bridges") or {}).get(bid)
try:
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    print("== 1. the hello that binds a bridge keeps its line at once")
    c, r = hello(G(B1), key("a"))
    l = line(D1, B1) or {}
    ok(c == 200 and l.get("user") == "PC-MADEUP\\madeup" and l.get("computer") == "PC-MADEUP" and l.get("version") == "2.5.27" and l.get("port") == 9101 and l.get("at"), "1. kept on its key before any heartbeat (%s %s)" % (c, l))
    D1["info"]["bridges"][B1]["open"] = ["Made Up Traders"]
    hello(G(B1), key("a"))
    ok((line(D1, B1) or {}).get("open") == ["Made Up Traders"], "1. a later hello leaves the line FinCom has as it is")
    print("== 2. the move right after the first hello")
    c, r = own(G(B1), key("b"), key("a"))
    ok(c == 200 and r.get("moved") is True, "2. moved to the second key (%s %s)" % (c, r))
    c, r = hello(G(B1), key("b"))
    ok(c == 200, "2. and its hello with the second key is taken (%s %s)" % (c, r))
    print("== 3. the same login written without its computer")
    hello(G(B2), key("c"))
    c, r = own(G(B2, "madeup"), key("d"), key("c"))
    asked = (FS.ARGS.get("tally_bridge_own_key_move") or [{}])[-1]
    ok(c == 200 and r.get("moved") is True and asked.get("p_user") == "PC-MADEUP\\madeup", "3. moved, asked with the name FinCom has (%s %s %s)" % (c, r, asked.get("p_user")))
    print("== 3b. the bare name on ANOTHER computer is not the same login")
    hello(dict(G(B5, "PC-OTHER\\madeup"), computer="PC-OTHER"), key("7"))
    c, r = own(G(B5, "madeup"), key("8"), key("7"))
    ok(c == 409 and r.get("moved") is False, "3b. 'PC-OTHER\\madeup' (on PC-OTHER) vs 'madeup' (on PC-MADEUP): refused (%s %s)" % (c, r))
    print("== 4. another login; nothing heard")
    hello(G(B3), key("e"))
    c, r = own(G(B3, "PC-MADEUP\\someone"), key("f"), key("e"))
    ok(c == 409 and r.get("moved") is False and "another Windows user" in str(r.get("error")), "4. another Windows login: refused (%s %s)" % (c, r))
    D6["info"] = {}
    FS.T.setdefault("tally_bridge_ids", []).append({"bridge_id": B4, "device_id": D5["id"], "firm_id": FIRM})
    D5["info"] = {}
    n = len(FS.ARGS.get("tally_bridge_own_key_move") or [])
    c, r = own(G(B4), key("f"), key("e"))
    ok(c == 409 and r.get("moved") is False and "has not yet heard" in str(r.get("error")) and "another Windows user" not in str(r.get("error"))
       and len(FS.ARGS.get("tally_bridge_own_key_move") or []) == n, "4. nothing heard of it on the old key: plain words, the database not asked (%s %s)" % (c, r))
finally:
    fn.terminate()
if fails:
    print("".join(log[-40:]))
print("\n" + ("PASSED" if not fails else "FAILED: %d" % len(fails)))
raise SystemExit(1 if fails else 0)
