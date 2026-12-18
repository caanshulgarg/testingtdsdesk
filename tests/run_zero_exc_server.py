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
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % F.PORT, SUPABASE_SERVICE_ROLE_KEY=F.SERVICE, SUPABASE_ANON_KEY="anon-key", TALLY_HANDOVER_BEAT_MS="1000", TALLY_WAIT_WORDS_MS="1000")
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
    ok(r.get("job") is None and args and J("j-other")["status"] == "waiting" and not J("j-other").get("taken_by"), "4. another computer's posting that needs a newer bridge: the older bridge is handed nothing (migration 248's take)")
    ok(J("j-other")["message"] == "Queued." and J("j-other")["status"] == "waiting", "4. (third review L2) a bridge that can is there with the linked books open: its words left as they are, never the Needs words (%r)" % J("j-other")["message"])
    # 5. a posting another computer took is never moved; 6. a capable bridge it was queued for keeps it
    job("j-taken", "d-a", BA["id"], "2026-12-18T09:06:00Z", taken_by=BA["id"], taken_at="2026-12-18T09:07:00Z")
    F.T["tally_devices"][0]["info"]["bridges"][BA["id"]]["version"] = "2.5.30"
    job("j-keep", "d-a", "go-cccc000003", "2026-12-18T09:08:00Z")
    F.T["tally_devices"][0]["info"]["bridges"]["go-cccc000003"] = {"at": "2026-12-18T09:08:00Z", "version": "2.5.34", "user": "PCA\\gamma"}
    F.SERVES[("d-a", "go-cccc000003")] = True; F.PLACE[("d-a", "go-cccc000003")] = {"loc": "\\\\server\\tally\\data\\10001", "folder": "10001"}
    c, r = call(KB, take(BB))
    ok(J("j-taken")["device_id"] == "d-a" and J("j-keep")["device_id"] == "d-a" and (r.get("job") or {}).get("id") in (None, "j-other"),
       "5/6. a posting another bridge took, and one its own capable bridge waits for, stay where they are (%s, %s)" % (J("j-taken")["device_id"], J("j-keep")["device_id"]))
    # ---------------- third review
    import datetime as _dt
    NOWS = lambda: _dt.datetime.now(_dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    for j in F.T["tally_post_jobs"]: j["status"] = "done"
    # L2: no bridge that can has the linked books open (go-new's place now another copy): the Needs words
    F.PLACE[("d-b", BB["id"])] = {"loc": "D:\\Another copy\\10001", "folder": "10001"}
    F.SERVES[("d-a", "go-cccc000003")] = False
    job("j-l2", "d-b", BB["id"], "2026-12-18T10:00:00Z")
    time.sleep(1.2); c, r = call(KA, take(BA))
    ok(J("j-l2")["message"] == WORDS, "L2. no bridge that can with the linked books open: the posting says it needs one (%r)" % J("j-l2")["message"])
    # M2: the bridge it was sent to has the company open from another data place (a separate copy, same GUID): not handed it, said
    c, r = call(KB, take(BB))
    ok(r.get("job") is None and J("j-l2")["status"] == "waiting" and "can't confirm is the same data" in J("j-l2")["message"] and "separate copy" not in J("j-l2")["message"],
       "M2. sent to another computer whose local folder FinCom can't confirm is the linked data: not handed it there, said so, never 'separate copy' (%r)" % J("j-l2")["message"])
    # ... and a bridge that can, with the linked books, takes it (needsTake: the one it names lacks them)
    KC = "fcd_" + "c" * 48; BC = {"id": "go-dddd000004", "computer": "PCC", "user": "PCC\\gamma", "mode": "main", "runMode": "user", "version": "2.5.34", "port": 9103}
    F.T["tally_devices"].append({"id": "d-c", "firm_id": FIRM, "name": "d-c", "key_hash": hashlib.sha256(KC.encode()).hexdigest(), "revoked": False, "info": {}, "wake_token": "c" * 64, "version": "2.5.34"})
    c, r = call(KC, beat(BC)); F.SERVES[("d-c", BC["id"])] = True; F.PLACE[("d-c", BC["id"])] = {"loc": "\\\\server\\tally\\data\\10001", "folder": "10001"}
    c, r = call(KC, take(BC))
    ok((r.get("job") or {}).get("id") == "j-l2" and J("j-l2")["device_id"] == "d-c", "M2. another computer with the linked books (GUID and data place) takes it (%s)" % (r.get("job") or {}).get("id"))
    # L3: more than 20 such postings: oldest first, none starved
    for k in range(30): job("j-many-%02d" % k, "d-a", BA["id"], "2026-12-18T11:%02d:00Z" % k)
    got = []
    for k in range(32):
        c, r = call(KC, take(BC))
        if not r.get("job"): break
        got.append(r["job"]["id"]); J(r["job"]["id"])["status"] = "done"
    ok(got == ["j-many-%02d" % k for k in range(30)], "L3. 30 postings stuck on a bridge that cannot take them: all taken, oldest first (%d, first %s)" % (len(got), got[:2]))
    # L4: a posting the downgraded bridge took and started: only an update there finishes it, said exactly
    job("j-l4", "d-a", BA["id"], "2026-12-18T12:00:00Z", taken_by=BA["id"], taken_at="2026-12-18T12:01:00Z", first_taken_at="2026-12-18T12:01:00Z", attempts=1)
    time.sleep(1.2); c, r = call(KA, take(BA))
    ok(r.get("job") is None and J("j-l4")["message"].startswith("Needs FinCom Bridge 2.5.31 or later \u2014 update FinCom Bridge on the computer that started this posting"), "L4. started on a bridge since downgraded: kept there, the words say update the bridge on that computer (%r)" % J("j-l4")["message"])
    c, r = call(KC, take(BC))
    ok(r.get("job") is None and J("j-l4")["device_id"] == "d-a", "L4. never moved to another computer (never posted twice)")
    J("j-l4")["status"] = "done"
    # final review 2: a read of postings that need a newer bridge failing never stops ordinary postings (no fail-closed path:
    # migration 248's take decides), and is logged
    job("j-plain", "d-a", BA["id"], "2026-12-18T13:00:00Z", payload={"vouchers": [{"id": "p1", "xml": "<VOUCHER/>"}]})
    F.FAIL_SELECT["tally_post_jobs"] = {"message": "made-up read failure", "code": "57014"}
    c, r = call(KA, take(BA))
    F.FAIL_SELECT.pop("tally_post_jobs", None)
    ok((r.get("job") or {}).get("id") == "j-plain", "final 2. a read that fails: the bridge's ordinary posting still goes (%s)" % (r.get("job") or {}).get("id"))
    J("j-plain")["status"] = "done"
    # final review 1: a posting no bridge could ever take is gone: the older bridge's take stamps nothing on a posting it is
    # not handed (taken_by, taken_at, first_taken_at stay empty), so a bridge that can takes it at once
    job("j-race", "d-a", BA["id"], "2026-12-18T08:00:00Z")
    c, r = call(KA, take(BA))
    jr = J("j-race")
    ok(r.get("job") is None and jr["status"] == "waiting" and not jr.get("taken_by") and not jr.get("first_taken_at"), "final 1. the older bridge is handed nothing and nothing is stamped on the posting (%s)" % {k: jr.get(k) for k in ("status", "taken_by", "first_taken_at")})
    c, r = call(KC, take(BC))
    ok((r.get("job") or {}).get("id") == "j-race" and J("j-race")["first_taken_at"], "final 1. a bridge that can takes it (moved, then handed out) (%s)" % (r.get("job") or {}).get("id"))
    J("j-race")["status"] = "done"
    # final review 4 (placeskip_words.py): the company simply not open on the bridge it was sent to: never "a separate copy"
    F.T["tally_companies"].append({"firm_id": FIRM, "company": "ZZ OTHER CO", "book_id": "book-oth"})
    F.SERVES[("d-c", BC["id"])] = False; F.PLACE[("d-c", BC["id"])] = {"loc": "D:\\Copy\\10001", "folder": "10001"}
    job("j-notopen", "d-c", BC["id"], "2026-12-18T14:00:00Z", message="Waiting: ZZ MADE UP CO is not open in Tally on PCC.")
    time.sleep(1.2)
    c, r = call(KC, dict(beat(BC), open=["ZZ OTHER CO"])); c, r = call(KC, take(BC))
    ok(r.get("job") is None and "separate copy" not in J("j-notopen")["message"], "final 4. the company not open there: its words never say a separate copy (%r)" % J("j-notopen")["message"])
    F.SERVES[("d-c", BC["id"])] = True; F.PLACE[("d-c", BC["id"])] = {"loc": "D:\\Copy\\10001", "folder": "D:\\Copy\\10001"}
    F.T["tally_links"][0]["device_id"] = "d-c"   # (the link made from this very computer key: another folder there is a copy)
    J("j-notopen")["message"] = "Queued."
    time.sleep(1.2)
    c, r = call(KC, take(BC))
    ok(r.get("job") is None and "separate copy" in J("j-notopen")["message"], "final 4. open there from another data folder (the same GUID): a separate copy, said (%r)" % J("j-notopen")["message"])
    J("j-notopen")["status"] = "done"
    F.T["tally_links"][0]["device_id"] = None
    # a cloud without migration 248: said loudly in the log (deploy 248 first)
    ok(not any("migration 248 not run" in l for l in log), "with 248 there: no warning")
    # final review of 9c60e3a37, item 2: a cloud without migration 248 (a fresh tally-ingest): such postings kept from an older
    # bridge by its own p_skip, ordinary ones as ever, said loudly
    fn.terminate(); fn.wait(10)
    F.NO_248[0] = True
    for j in F.T["tally_post_jobs"]: j["status"] = "done"
    job("j-no248", "d-a", BA["id"], "2026-12-18T15:00:00Z"); job("j-no248p", "d-a", BA["id"], "2026-12-18T15:01:00Z", payload={"vouchers": [{"id": "q1", "xml": "<VOUCHER/>"}]})
    fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    n0 = len(F.ARGS.get("tally_post_take_for", []))
    c, r = call(KA, take(BA))
    a1 = F.ARGS.get("tally_post_take_for", [])[n0:]
    ok((r.get("job") or {}).get("id") == "j-no248p" and a1 and "j-no248" in (a1[0].get("p_skip") or []) and J("j-no248")["status"] == "waiting",
       "final 2. without 248: the posting that needs a newer bridge named in p_skip (kept from the older bridge), the ordinary one handed out (%s)" % (r.get("job") or {}).get("id"))
    time.sleep(0.5)
    ok(any("migration 248 not run" in l for l in log), "final 2. and said loudly in the log: migration 248 not run")
    F.NO_248[0] = False
    # 248 review F2: an error asking whether 248 is there (not a missing function): not kept; that call fails closed
    # (p_skip), the next asks again and, 248 answering, takes with 248's own check (nothing in p_skip)
    fn.terminate(); fn.wait(10)
    for j in F.T["tally_post_jobs"]: j["status"] = "done"
    job("j-f2", "d-a", BA["id"], "2026-12-18T16:00:00Z")
    F.FAIL_RPC["tally_post_needs_ok"] = {"message": "made-up statement timeout", "code": "57014"}
    fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
    threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    n0 = len(F.ARGS.get("tally_post_take_for", [])); nlog = len(log)
    c, r = call(KA, take(BA)); a1 = F.ARGS.get("tally_post_take_for", [])[n0:]
    ok(r.get("job") is None and a1 and "j-f2" in (a1[0].get("p_skip") or []), "248 F2. asking for 248 failed (not missing): that call keeps the posting from the older bridge itself (p_skip)")
    F.FAIL_RPC.pop("tally_post_needs_ok", None)
    n0 = len(F.ARGS.get("tally_post_take_for", []))
    c, r = call(KA, take(BA)); a2 = F.ARGS.get("tally_post_take_for", [])[n0:]
    ok(r.get("job") is None and a2 and not (a2[0].get("p_skip") or []) and J("j-f2")["status"] == "waiting", "248 F2. asked again (not kept after that error): 248 there, its own check keeps it (nothing in p_skip)")
    ok(not any("migration 248 not run" in l for l in log[nlog:]), "248 F2. an error is never taken for 248 missing")
finally:
    fn.terminate()
    try: fn.wait(10)
    except Exception: fn.kill()
if fails: print("".join(log[-40:]))
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
