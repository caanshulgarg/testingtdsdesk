"""python3 run_zero_exc_server.py - a posting whose entries need a newer FinCom Bridge (a voucher type Tally numbers by hand,
vouchers[].needs; next-zero-exceptions) never waits silently and is taken by any bridge that can (the owner: "if the bridge
is off or Tally isn't open, the entry stays in Ready to post with a reason; anyone's computer may post it"). The real cloud
function (server/tally-cloud/index.ts) under Deno against the stand-in for Supabase (fake_supabase.py). Made-up firm,
computers and company only. Needs Deno (DENO).
  1. the bridge chosen at send time was downgraded (2.5.30) and has the company open: it is not handed the posting, and
     the posting says why in plain words (Needs FinCom Bridge 2.5.31 or later - ...);
  2. a bridge that can (2.5.34) on another computer, with the company open (the link's GUID): its beat counts the posting,
     posts_take moves it there (one compare-and-set) and hands it out;
  3. never moved to a bridge that does not have the company open, nor one that reads another data place;
  4. a never-taken posting of ANOTHER computer that needs a newer bridge is in an older bridge's skip (142's pick-up never
     hands it to it), and says why;
  5. a posting another computer took is never moved;
  6. a capable bridge still on the job (2.5.34 on the computer it was queued for) keeps it."""
import os, sys, json, time, hashlib, subprocess, urllib.request, shutil, threading
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as F
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
FIRM, CO, GUID = "f-zz", "ZZ MADE UP CO", "guid-zz-0001"
KA, KB = "fcd_" + "a" * 48, "fcd_" + "b" * 48
BA = {"id": "go-aaaa000001", "computer": "PCA", "user": "PCA\\alpha", "mode": "main", "runMode": "user", "version": "2.5.30", "port": 9101}
BB = {"id": "go-bbbb000002", "computer": "PCB", "user": "PCB\\beta", "mode": "main", "runMode": "user", "version": "2.5.34", "port": 9102}
for i, k in (("d-a", KA), ("d-b", KB)):
    F.T["tally_devices"].append({"id": i, "firm_id": FIRM, "name": i, "key_hash": hashlib.sha256(k.encode()).hexdigest(), "revoked": False, "info": {}, "wake_token": i[-1] * 64, "version": "2.5.30"})
F.T["tally_companies"].append({"firm_id": FIRM, "company": CO, "book_id": "book-zz"})
F.T.setdefault("tally_links", []).append({"firm_id": FIRM, "book_id": "book-zz", "state": "linked", "company_guid": GUID, "data_loc": None})
F.T.setdefault("tally_post_checks", [])
NEEDY = {"vouchers": [{"id": "e1", "xml": "<VOUCHER/>", "needs": "2.5.31"}, {"id": "e2", "xml": "<VOUCHER/>"}]}
def job(i, dev, target, at, **kw): F.T["tally_post_jobs"].append(dict({"id": i, "firm_id": FIRM, "device_id": dev, "company": CO, "status": "waiting", "payload": NEEDY, "created_at": at, "target_bridge": target, "message": "Queued.", "taken_by": None, "taken_at": None, "attempts": 0}, **kw))
job("j-down", "d-a", BA["id"], "2026-12-18T09:00:00Z")
F.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % F.PORT, SUPABASE_SERVICE_ROLE_KEY=F.SERVICE, SUPABASE_ANON_KEY="anon-key", TALLY_HANDOVER_BEAT_MS="1000")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(key, body):
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-fincom-device": key})
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
J = lambda i: next(j for j in F.T["tally_post_jobs"] if j["id"] == i)
beat = lambda b: {"kind": "beat", "version": b["version"], "bridge": b, "tally": True, "tallyState": "open", "open": [CO], "windowsUser": b["user"], "bridgePort": b["port"], "tallyPort": 9001, "dataFolder": "D:\\Made Up"}
take = lambda b: {"kind": "posts_take", "version": b["version"], "bridge": b, "handover": True}
WORDS = "Needs FinCom Bridge 2.5.31 or later \u2014 open Tally and FinCom on a computer that has it, or update the bridge on this computer."
try:
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    c, r = call(KA, beat(BA)); ok(c == 200, "the downgraded bridge beats (%s %s)" % (c, r.get("error")))
    F.SERVES[("d-a", BA["id"])] = True
    c, r = call(KA, take(BA))
    ok(c == 200 and r.get("job") is None and J("j-down")["status"] == "waiting", "1. the bridge it was queued for, now 2.5.30 with the company open: not handed it (%s)" % (r.get("job") or {}).get("id"))
    ok(J("j-down")["message"] == WORDS, "1. the posting says why, in plain words (%r)" % J("j-down")["message"])
    # 3. a capable bridge without the company open: not moved
    c, r = call(KB, beat(dict(BB)))
    ok(c == 200, "the capable bridge beats (%s %s)" % (c, r.get("error")))
    c, r = call(KB, take(BB))
    ok(r.get("job") is None and J("j-down")["device_id"] == "d-a", "3. a bridge that can, without the company open in its Tally: not moved to it (%s)" % J("j-down")["device_id"])
    F.SERVES[("d-b", BB["id"])] = True
    F.T["tally_links"][0]["data_loc"] = "\\\\server\\tally\\data\\10001"
    F.PLACE[("d-b", BB["id"])] = {"loc": "D:\\Another copy\\10001", "folder": "10001"}
    c, r = call(KB, take(BB))
    ok(r.get("job") is None and J("j-down")["device_id"] == "d-a", "3. nor to one that reads another data place (a separate copy)")
    F.PLACE[("d-b", BB["id"])] = {"loc": "\\\\server\\tally\\data\\10001", "folder": "10001"}
    # 2. the beat counts it; posts_take moves it and hands it out
    time.sleep(1.2)
    c, r = call(KB, beat(BB))
    ok(c == 200 and (r.get("posts") or 0) >= 1, "2. a bridge that can, with the company open: its beat counts the posting (%s)" % r.get("posts"))
    c, r = call(KB, take(BB))
    ok(c == 200 and (r.get("job") or {}).get("id") == "j-down" and J("j-down")["device_id"] == "d-b" and J("j-down")["target_bridge"] == BB["id"], "2. posts_take moves it there and hands it out (%s, %s)" % ((r.get("job") or {}).get("id"), J("j-down")["target_bridge"]))
    # 4. another computer's never-taken posting: in the older bridge's skip, with the words
    job("j-other", "d-b", BB["id"], "2026-12-18T09:05:00Z")
    n0 = len(F.ARGS.get("tally_post_take_for", []))
    c, r = call(KA, take(BA))
    args = F.ARGS.get("tally_post_take_for", [])[n0:]
    ok(r.get("job") is None and args and "j-other" in (args[-1].get("p_skip") or []), "4. another computer's posting that needs a newer bridge is in the older bridge's skip (%s)" % (args[-1].get("p_skip") if args else None))
    ok(J("j-other")["message"] == WORDS and J("j-other")["status"] == "waiting", "4. and says why (%r)" % J("j-other")["message"])
    # 5. a posting another computer took is never moved; 6. a capable bridge it was queued for keeps it
    job("j-taken", "d-a", BA["id"], "2026-12-18T09:06:00Z", taken_by=BA["id"], taken_at="2026-12-18T09:07:00Z")
    F.T["tally_devices"][0]["info"]["bridges"][BA["id"]]["version"] = "2.5.30"
    job("j-keep", "d-a", "go-cccc000003", "2026-12-18T09:08:00Z")
    F.T["tally_devices"][0]["info"]["bridges"]["go-cccc000003"] = {"at": "2026-12-18T09:08:00Z", "version": "2.5.34", "user": "PCA\\gamma"}
    c, r = call(KB, take(BB))
    ok(J("j-taken")["device_id"] == "d-a" and J("j-keep")["device_id"] == "d-a" and (r.get("job") or {}).get("id") in (None, "j-other"),
       "5/6. a posting another bridge took, and one its own capable bridge waits for, stay where they are (%s, %s)" % (J("j-taken")["device_id"], J("j-keep")["device_id"]))
finally:
    fn.terminate()
    try: fn.wait(10)
    except Exception: fn.kill()
if fails: print("".join(log[-40:]))
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
