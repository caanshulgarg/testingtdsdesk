"""python3 run_update_now_ingest.py - FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now for the company it
was pressed for, in tally-ingest (server/tally-cloud/index.ts under Deno, against the stand-in for Supabase,
fake_supabase.py; never a real database; no migration). Made-up firm, clients, companies and computers only. Checks:
  A. the press ({kind:"wake", what:"now", client}) from a signed-in member: the computers tally_want_update wakes (the
     company's own, the person's own key) get want_update_at and info.nowFor[company] merged by migration 232's
     tally_now_for_add (stood in for here as its SQL does it); {ok, asked, companies};
  B. the heartbeat's answer: updateNow {companies:[the company], press} once, then false; a person's press in press;
     the press never writes the computer's record whole (a heartbeat written meanwhile is kept);
  C. a press from an older FinCom (tally_want_update: want_update_at only): plain true, as before; one still to be told
     when a new press comes: kept as every company (true), never narrowed; a cloud without 232: want_update_at alone;
  D. a client not linked: {asked: 0, notLinked}; an unknown what: 400 (FinCom then asks tally_want_update);
  E. the beat's keepWait: "backoff" with until (an ISO time only) and "upload" kept; any other until dropped.
Needs Deno (DENO, default: the deno on the PATH or /opt/deno/deno)."""
import os, sys, json, time, hashlib, subprocess, threading, urllib.request, urllib.error, shutil, datetime
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as FS
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
FIRM = "99999999-9999-9999-9999-999999992531"
DEV, KEY = "d1000000-0000-0000-0000-000000002531", "fcd_" + "a" * 48
DEV2, KEY2 = "d2000000-0000-0000-0000-000000002531", "fcd_" + "b" * 48
DEV3 = "d3000000-0000-0000-0000-000000002531"
GO = {"id": "go-aaaaaa253125", "computer": "PC-NOW", "user": "user-now", "mode": "main", "runMode": "user", "version": "2.5.31"}
FS.USERS["tok-staff"] = {"id": "u-staff", "email": "staff@zz.test"}
FS.T["members"] += [{"user_id": "u-staff", "firm_id": FIRM, "role": "staff", "active": True}]
FS.T["clients"] += [{"id": "c1", "firm_id": FIRM, "name": "NOW CO", "deleted": False}, {"id": "c2", "firm_id": FIRM, "name": "OTHER CO", "deleted": False},
                    {"id": "c3", "firm_id": FIRM, "name": "LONE CO", "deleted": False}]
FS.T["tally_companies"] += [{"firm_id": FIRM, "company": "NOW CO", "client_id": "c1", "device_id": DEV, "last_seen": "2026-12-16T00:00:00Z"},
                            {"firm_id": FIRM, "company": "OTHER CO", "client_id": "c2", "device_id": DEV, "last_seen": "2026-12-16T00:00:00Z"}]
FS.T["tally_devices"].append({"id": DEV, "firm_id": FIRM, "name": "PC-NOW", "key_hash": hashlib.sha256(KEY.encode()).hexdigest(), "revoked": False,
                              "info": {"bridges": {GO["id"]: {"open": ["NOW CO", "OTHER CO"]}}}, "version": "2.5.31"})
# the person's own key (another computer): woken as tally_want_update wakes it; a computer with nothing of this client: not
FS.T["tally_devices"].append({"id": DEV2, "firm_id": FIRM, "name": "OFFICE", "key_hash": hashlib.sha256(KEY2.encode()).hexdigest(), "revoked": False, "created_by": "u-staff", "info": {}, "version": "2.5.31"})
FS.T["tally_devices"].append({"id": DEV3, "firm_id": FIRM, "name": "FAR", "key_hash": "x", "revoked": False, "info": {}, "version": "2.5.31"})
# migration 232's tally_now_for_add, as its SQL does it (the merge of nowFor and nowPress only, under the row's lock)
MISSING = {"on": False}
real = FS.rpc
def iso_ms(t): return t.astimezone(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.") + "%03dZ" % (t.microsecond // 1000)
def pts(v):
    try: return datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00"))
    except Exception: return None
def rpc(fn, a):
    if fn == "tally_now_for_add":
        FS.ARGS.setdefault(fn, []).append(a)
        if MISSING["on"]: raise LookupError("PGRST202")
        d = next((x for x in FS.T["tally_devices"] if x["id"] == a["p_device"] and x["firm_id"] == a["p_firm"] and not x.get("revoked")), None)
        if not d: return {"ok": False}
        at = pts(a["p_at"]); s = iso_ms(at); info = d.get("info") or {}
        keep = lambda o: {k: v for k, v in (o if isinstance(o, dict) else {}).items() if pts(v) and pts(v) > at - datetime.timedelta(hours=1)}
        nf, np = keep(info.get("nowFor")), keep(info.get("nowPress"))
        w, sent = pts(d.get("want_update_at")), pts(d.get("want_sent_at"))
        raw = info.get("nowFor") if isinstance(info.get("nowFor"), dict) else {}
        pending = bool(w and (not sent or w > sent) and not any(pts(v) == w for v in raw.values()))
        for c in a.get("p_companies") or []:
            c = str(c).strip()[:200]
            if c and c != "*":
                nf[c] = s
                if a.get("p_press"): np[c] = s
        if pending: nf["*"] = s
        d["want_update_at"] = s; d["info"] = dict(info, nowFor=nf, nowPress=np)
        return {"ok": True, "pending": pending}
    return real(fn, a)
FS.rpc = rpc
FS.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % FS.PORT, SUPABASE_SERVICE_ROLE_KEY=FS.SERVICE, SUPABASE_ANON_KEY="anon-key")
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body, device=True):
    h = {"Content-Type": "application/json"}
    if device: h["x-fincom-device"] = KEY; body = dict({"version": "2.5.31", "bridge": GO}, **body)
    else: h["Authorization"] = "Bearer tok-staff"
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers=h)
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read() or b"{}")
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
def dev(i): return next(d for d in FS.T["tally_devices"] if d["id"] == i)
def ms(v): return datetime.datetime.fromisoformat(str(v).replace("Z", "+00:00")).timestamp()
beat = lambda **k: call(dict({"kind": "beat", "tally": True, "open": ["NOW CO", "OTHER CO"], "companies": [], "every": 30}, **k))
press = lambda client="c1", person=False: call(dict({"kind": "wake", "what": "now", "client": client}, **({"press": True} if person else {})), device=False)
try:
    for i in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    beat()   # the bridge's record (its open companies) as a real one has it

    print("== A. the press")
    c, r = press()
    d1, d2, d3 = dev(DEV), dev(DEV2), dev(DEV3)
    nf = (d1.get("info") or {}).get("nowFor") or {}
    ok(c == 200 and r.get("ok") is True and r.get("asked") == 2 and r.get("devices") == 2 and r.get("companies") == ["NOW CO"], "A. two computers asked, the company named (%s)" % r)
    ok(d1.get("want_update_at") and nf.get("NOW CO") and ms(nf["NOW CO"]) == ms(d1["want_update_at"]) and "OTHER CO" not in nf, "A. want_update_at and nowFor in one write (%s, %s)" % (d1.get("want_update_at"), nf))
    ok(d2.get("want_update_at") and ((d2.get("info") or {}).get("nowFor") or {}).get("NOW CO"), "A. the person's own key asked too (%s)" % d2.get("info"))
    ok(not d3.get("want_update_at") and not (d3.get("info") or {}).get("nowFor"), "A. a computer with nothing of this client: not asked")
    ok((d1.get("info") or {}).get("bridges"), "A. the computer's record kept (%s)" % list((d1.get("info") or {}).keys()))

    print("== B. the heartbeat's answer")
    c, r = beat()
    ok(c == 200 and r.get("updateNow") == {"companies": ["NOW CO"], "press": []}, "B. updateNow names the company, no person's press (%s)" % r.get("updateNow"))
    c, r = beat()
    ok(c == 200 and r.get("updateNow") is False, "B. told once (%s)" % r.get("updateNow"))
    time.sleep(0.01)
    press(); press("c2")
    c, r = beat()
    ok(r.get("updateNow") == {"companies": ["NOW CO", "OTHER CO"], "press": []}, "B. two presses before the beat: both companies (%s)" % r.get("updateNow"))
    time.sleep(0.01)
    press(person=True)
    c, r = beat()
    ok(r.get("updateNow") == {"companies": ["NOW CO"], "press": ["NOW CO"]}, "B. a person's press: said as press (%s)" % r.get("updateNow"))
    # the press never writes the record whole (a heartbeat written meanwhile is kept): no PATCH of tally_devices
    n0 = len([x for x in FS.CALLS if x == ("PATCH", "/rest/v1/tally_devices")])
    dev(DEV)["info"]["beat"]["marker"] = "written by a beat meanwhile"
    press()
    ok(len([x for x in FS.CALLS if x == ("PATCH", "/rest/v1/tally_devices")]) == n0 and (dev(DEV)["info"].get("beat") or {}).get("marker"), "B. the press merges nowFor only (no record written whole)")

    print("== C. an older FinCom's press")
    dev(DEV)["want_update_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()   # tally_want_update: the time only
    c, r = beat()
    ok(r.get("updateNow") is True, "C. plain true, every company, as before (%s)" % r.get("updateNow"))
    time.sleep(0.01)
    dev(DEV)["want_update_at"] = datetime.datetime.now(datetime.timezone.utc).isoformat()
    time.sleep(0.01)
    press()
    ok(((dev(DEV).get("info") or {}).get("nowFor") or {}).get("*"), "C. the older press still to be told kept as every company (%s)" % (dev(DEV).get("info") or {}).get("nowFor"))
    c, r = beat()
    ok(r.get("updateNow") is True, "C. never narrowed to the newer press's company (%s)" % r.get("updateNow"))
    press()
    c, r = beat()
    ok(r.get("updateNow") == {"companies": ["NOW CO"], "press": []}, "C. the next press alone: its company again (%s)" % r.get("updateNow"))
    MISSING["on"] = True
    time.sleep(0.01)
    c, r = press()
    c2, r2 = beat()
    ok(c == 200 and r.get("asked") == 2 and r2.get("updateNow") is True, "C. a cloud without migration 232: want_update_at alone, every company (%s, %s)" % (r, r2.get("updateNow")))
    MISSING["on"] = False

    print("== D. not linked, unknown")
    c, r = press("c3")
    ok(c == 200 and r.get("asked") == 0 and r.get("notLinked") is True and r.get("devices") == 0, "D. a client not linked (%s)" % r)
    c, r = call({"kind": "wake", "what": "later", "client": "c1"}, device=False)
    ok(c == 400 and "now" in str(r.get("error")), "D. an unknown what: 400 (%s %s)" % (c, r))

    print("== E. keepWait")
    c, r = beat(keepWait={"reason": "backoff", "words": "Waiting: Tally did not answer in time, so the bridge leaves it alone until 15:04. Press Update now to try again at once.", "since": "", "until": "2026-12-16T09:34:00Z"})
    kw = ((dev(DEV).get("info") or {}).get("beat") or {}).get("keepWait")
    ok(kw and kw.get("reason") == "backoff" and kw.get("until") == "2026-12-16T09:34:00Z" and "Press Update now" in kw.get("words", ""), "E. backoff with until kept (%s)" % kw)
    beat(keepWait={"reason": "upload", "words": "Sending what was read from Tally to FinCom's cloud.", "since": "2026-12-16T09:30:00Z", "until": "15:04"})
    kw = ((dev(DEV).get("info") or {}).get("beat") or {}).get("keepWait")
    ok(kw and kw.get("reason") == "upload" and "until" not in kw, "E. upload kept, an until not an ISO time dropped (%s)" % kw)
finally:
    fn.terminate()
if fails:
    print("".join(log[-40:]))
print("\n" + ("PASSED" if not fails else "FAILED: %d" % len(fails)))
raise SystemExit(1 if fails else 0)
