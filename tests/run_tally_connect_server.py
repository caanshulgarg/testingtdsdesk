"""python3 tests/run_tally_connect_server.py - tally-ingest's part of migration 269 (Tally connect, 22-Dec-2026, branch
tally-connect-w1). The real cloud function (server/tally-cloud/index.ts) under Deno against the stand-in for Supabase
(fake_supabase.py); the SQL itself is tested by run_migration269.py. Needs Deno (DENO, default: the deno on the PATH).
  1. claim_install, with no computer key and no sign-in: the code goes to tally_install_token_claim with the caller's
     address; {ok, key, url} or {ok:false, reason}; the answer names no firm; 20 tries an hour from one address, then 429
  2. mint_install / pause / resume / resume_all as the signed-in person (owner or staff; a member who only looks: 403);
     pause without a company: 400; a cloud without 269: said plainly
  3. companies: a company the firm disconnected is false, the other linked one true
  4. posts_take: the disconnected company's waiting posting is skipped (tally_paused_jobs into p_skip), the other is taken"""
import os, sys, json, time, hashlib, subprocess, urllib.request, shutil, threading
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as F
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
FIRM = "f-269"; KEY = "fcd_" + "a" * 48; GOOD = "ab" * 16
BR = {"id": "go-aaaa000269", "computer": "MADEUP-PC", "user": "MADEUP-PC\\someone", "mode": "main", "runMode": "user", "version": "2.5.40", "port": 9101}
F.USERS.update({"tok-owner": {"id": "u-owner", "email": "o@zz.test"}, "tok-look": {"id": "u-look", "email": "l@zz.test"}})
F.T["members"] += [{"user_id": "u-owner", "firm_id": FIRM, "role": "owner", "active": True}, {"user_id": "u-look", "firm_id": FIRM, "role": "readonly", "active": True}]
F.T["clients"] += [{"id": "c-a", "firm_id": FIRM, "name": "ZZ ALPHA", "gstin": "", "deleted": False}, {"id": "c-b", "firm_id": FIRM, "name": "ZZ BETA", "gstin": "", "deleted": False}]
F.T["tally_companies"] += [{"firm_id": FIRM, "company": "ZZ ALPHA", "client_id": "c-a", "book_id": "b-a"}, {"firm_id": FIRM, "company": "ZZ BETA", "client_id": "c-b", "book_id": "b-b"}]
F.T["tally_links"] = [{"firm_id": FIRM, "book_id": "b-a", "client_id": "c-a", "company_name": "ZZ ALPHA", "state": "linked", "paused_at": "2026-12-22T10:00:00Z"},
                      {"firm_id": FIRM, "book_id": "b-b", "client_id": "c-b", "company_name": "ZZ BETA", "state": "linked", "paused_at": None}]
F.T["tally_devices"].append({"id": "d-269", "firm_id": FIRM, "name": "MADEUP-PC", "key_hash": hashlib.sha256(KEY.encode()).hexdigest(), "revoked": False, "info": {}, "version": "2.5.40"})
F.T["tally_post_jobs"] += [{"id": "p-alpha", "firm_id": FIRM, "client_id": "c-a", "device_id": "d-269", "company": "ZZ ALPHA", "status": "waiting", "payload": {"vouchers": []}, "created_at": "2026-12-22T09:00:00Z", "target_bridge": None},
                           {"id": "p-beta", "firm_id": FIRM, "client_id": "c-b", "device_id": "d-269", "company": "ZZ BETA", "status": "waiting", "payload": {"vouchers": []}, "created_at": "2026-12-22T09:01:00Z", "target_bridge": None}]
F.T["tally_bridge_ids"] = [{"bridge_id": BR["id"], "device_id": "d-269", "firm_id": FIRM}]
# migration 269's functions, as the stand-in answers them (their SQL: run_migration269.py)
base_rpc = F.rpc
def rpc(fn, a):
    if fn == "tally_install_token_claim":
        F.ARGS.setdefault(fn, []).append(a)
        return {"ok": True, "key": "fcd_" + "c" * 48, "device_id": "d-new"} if a.get("p_token") == GOOD else {"ok": False, "reason": "used"}
    if fn in ("tally_install_token_mint", "tally_link_pause", "tally_link_resume", "tally_link_resume_all"):
        F.ARGS.setdefault(fn, []).append(a)
        return {"token": "cd" * 16, "expires_at": "2026-12-22T10:10:00Z"} if fn == "tally_install_token_mint" else {"book_id": a.get("p_book"), "version": 2}
    if fn == "tally_paused_jobs":
        F.ARGS.setdefault(fn, []).append(a)
        paused = {l["company_name"] for l in F.T["tally_links"] if l["firm_id"] == a["p_firm"] and l.get("paused_at")}
        return [j["id"] for j in F.T["tally_post_jobs"] if j["firm_id"] == a["p_firm"] and j["status"] == "waiting" and j["company"] in paused]
    return base_rpc(fn, a)
F.rpc = rpc
F.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % F.PORT, SUPABASE_SERVICE_ROLE_KEY=F.SERVICE, SUPABASE_ANON_KEY="anon-key")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body, key=None, tok=None, ip=None):
    h = {"Content-Type": "application/json"}
    if key: h["x-fincom-device"] = key
    if tok: h["Authorization"] = "Bearer " + tok
    if ip: h["x-forwarded-for"] = ip + ", 10.0.0.1"
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers=h)
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e:
        try: return e.code, json.loads(e.read() or b"{}")
        except ValueError: return e.code, {}
try:
    t0 = time.time()
    while time.time() - t0 < 120 and not any("Listening" in l for l in log): time.sleep(0.2)
    ok(any("Listening" in l for l in log), "tally-ingest started under Deno")

    print("-- 1. claim_install")
    c, r = call({"kind": "claim_install", "token": GOOD.upper(), "name": "MADEUP-PC", "version": "2.5.40"}, ip="203.0.113.7")
    a = (F.ARGS.get("tally_install_token_claim") or [{}])[-1]
    ok(c == 200 and r.get("ok") is True and r.get("key") == "fcd_" + "c" * 48 and str(r.get("url", "")).endswith("/functions/v1/tally-ingest") and set(r) == {"ok", "key", "url"},
       "a good code: {ok, key, url}, nothing else (%s)" % sorted(r))
    ok(a.get("p_token") == GOOD and a.get("p_name") == "MADEUP-PC" and (a.get("p_info") or {}).get("ip") == "203.0.113.7", "the code (lower case), the computer's name and the caller's address went to the database")
    c, r = call({"kind": "claim_install", "token": "ef" * 16}, ip="203.0.113.7")
    ok(c == 200 and r == {"ok": False, "reason": "used"}, "a used code: {ok:false, reason:used} (%s)" % r)
    for _ in range(18): call({"kind": "claim_install", "token": "ef" * 16}, ip="203.0.113.7")
    c, r = call({"kind": "claim_install", "token": GOOD}, ip="203.0.113.7")
    ok(c == 429 and "Too many tries" in r.get("error", ""), "the 21st try in an hour from one address: 429 (%s)" % c)
    c, r = call({"kind": "claim_install", "token": GOOD}, ip="198.51.100.4")
    ok(c == 200 and r.get("ok") is True, "another address still may")
    c, r = call({"kind": "beat"})
    ok(c == 401, "no key and not a claim: as before (%s)" % c)

    print("-- 2. the person's kinds")
    c, r = call({"kind": "mint_install"}, tok="tok-owner")
    ok(c == 200 and r.get("token") == "cd" * 16 and r.get("expires_at"), "mint_install: the code and its expiry (%s)" % r)
    c, r = call({"kind": "pause", "book": "819d4a59-4cee-4bf7-8f8c-000000001269"}, tok="tok-owner")
    ok(c == 200 and (F.ARGS.get("tally_link_pause") or [{}])[-1] == {"p_book": "819d4a59-4cee-4bf7-8f8c-000000001269"}, "pause: tally_link_pause with the book (%s)" % c)
    c, r = call({"kind": "pause"}, tok="tok-owner"); ok(c == 400, "pause without a company: 400")
    c, r = call({"kind": "resume_all"}, tok="tok-owner"); ok(c == 200 and "tally_link_resume_all" in F.ARGS, "resume_all")
    n = len(F.ARGS.get("tally_link_resume", []))
    c, r = call({"kind": "resume", "book": "819d4a59-4cee-4bf7-8f8c-000000001269"}, tok="tok-look")
    ok(c == 403 and len(F.ARGS.get("tally_link_resume", [])) == n, "a member who only looks: 403, nothing asked")
    c, r = call({"kind": "toString"}, tok="tok-owner"); ok(c in (400, 404) and "toString" not in F.ARGS, "a kind named like a built-in: not a connect call (%s)" % c)
    F.NO_FN.add("tally_install_token_mint")
    c, r = call({"kind": "mint_install"}, tok="tok-owner"); ok(c == 409 and r.get("notReady") is True and "migration 269" in r.get("error", ""), "a cloud without 269: said plainly (%s)" % r)
    F.NO_FN.discard("tally_install_token_mint")

    print("-- 3. companies")
    c, r = call({"kind": "companies", "bridge": BR, "version": "2.5.40", "companies": [{"name": "ZZ ALPHA"}, {"name": "ZZ BETA"}]}, key=KEY)
    ok(c == 200 and r.get("links", {}).get("ZZ ALPHA") is False and r.get("links", {}).get("ZZ BETA") is True, "the disconnected company false, the other true (%s)" % r.get("links"))

    print("-- 4. posts_take")
    call({"kind": "beat", "version": "2.5.40", "bridge": BR, "tally": True, "tallyState": "open", "open": ["ZZ ALPHA", "ZZ BETA"]}, key=KEY)
    c, r = call({"kind": "posts_take", "version": "2.5.40", "bridge": BR}, key=KEY)
    take = (F.ARGS.get("tally_post_take_for") or [{}])[-1]
    st = {j["id"]: j["status"] for j in F.T["tally_post_jobs"] if j["firm_id"] == FIRM}
    ok("p-alpha" in (take.get("p_skip") or []) and st == {"p-alpha": "waiting", "p-beta": "taken"}, "the disconnected company's posting skipped and still waiting, the other taken (%s; %s)" % (take.get("p_skip"), st))
finally:
    if os.environ.get("SHOW_LOG"): print("".join(log[-40:]))
    fn.kill()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
