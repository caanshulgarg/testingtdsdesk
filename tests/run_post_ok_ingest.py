"""python3 run_post_ok_ingest.py - FinCom Bridge 2.5.15 (item 1, the owner's approval of 13-Nov-2026) in tally-ingest:
post_ok, the bridge's read-only question before it sends each part of a posting it took to Tally, and offlineSends
(the parts it sent while the cloud could not be reached) kept with posts_update's timing. tally-ingest
(server/tally-cloud/index.ts) under Deno against the stand-in for Supabase (fake_supabase.py). Made-up names only. Checks:
  1. a posting taken by this bridge, running: post true; nothing of the row written;
  2. stopped (stop_reason, migration 174): post false, stop "stopped", the reason as the words;
  3. cancelled; done / failed (nothing being checked): settled; not there (or another key's): gone;
  4. taken by another bridge, or queued for another bridge of this computer: notYours;
  5. done and being checked (checking): post false, stop "checking" (review L2: an owner may release or post it
     again), unless handed back to send some entries again (resend_only): post true; waiting (put back for this same
     bridge): post true; (migration 200, never twice) one whose re-send list was not handed back yet, or has an entry
     posted again in another posting since (tally_post_resend_ok's words): post false, stop "checking", those words; that
     answer not had (an error, no such function, or not within 2 s of the request, the bridge waiting 3 s): post false,
     never allowed; that refusal before any part was sent: the posting put back for the same bridge at once;
  6. not the main bridge any more (another of the same Windows user chosen): notMain;
  7. a cloud without 174 (no stop_reason): read without it, as before;
  8. posts_update with offlineSends: kept in the timing; without it the timing as before;
  9. (review L3) posts_update of a posting another FinCom Bridge took (taken_by): answered cancelled (notYours), its
     acceptances stamped first, nothing of the row written;
 10. (2.5.16) posts_update from a bridge in test mode: refused, its acceptances (a posting of this firm only) stamped first.
 11. (2.5.16) key_check: known for a bridge id this computer key holds, not for another, and asking binds nothing;
     never without a Windows user recorded and said; at most 30 an hour for one key.
 12. (migration 203, the owner's rule) a posting stamped with the linked GUID (company_guid) while the client's link now
     has another (tally_post_link_guid): post false, stop "stopped", 203's words; the same GUID: post true; the link's GUID
     not had (an error): refused, never allowed; a cloud without 203 (no company_guid): read without it, as before.
Needs Deno (DENO, default: the deno on the PATH or /opt/deno/deno)."""
import os, sys, json, time, hashlib, subprocess, urllib.request, urllib.error, shutil, threading
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import fake_supabase as F
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
if not DENO: print("skipped: no deno (set DENO)"); raise SystemExit(0)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
FIRM = "f-2515"; KEY = "fcd_" + "c" * 48
ME = {"id": "go-aaaa002515", "computer": "PC-MADEUP", "user": "PC-MADEUP\\madeup", "mode": "main", "runMode": "user", "version": "2.5.15", "port": 9101}
OTHER = "go-bbbb002515"
F.T["tally_devices"].append({"id": "d-2515", "firm_id": FIRM, "name": "PC-MADEUP", "key_hash": hashlib.sha256(KEY.encode()).hexdigest(), "revoked": False, "info": {"bridges": {ME["id"]: {"at": "2026-11-13T10:00:00Z"}}}, "version": "2.5.15"})
F.T["tally_companies"].append({"firm_id": FIRM, "company": "ZZ HERON CO", "client_id": "c1", "device_id": "d-2515", "book_id": "bk-2515"})
def job(i, status, **kw):
    return dict({"id": i, "firm_id": FIRM, "device_id": "d-2515", "company": "ZZ HERON CO", "status": status, "checking": False, "seq": 1, "message": "as the cloud has it",
                 "results": [], "items": [], "target_bridge": ME["id"], "taken_by": ME["id"], "row_version": 0, "stop_reason": None,
                 "payload": {"vouchers": [{"id": "K1", "xml": "<VOUCHER/>"}]}}, **kw)
row = lambda i: next(j for j in F.T["tally_post_jobs"] if j["id"] == i)
# (the sixth review) 36b's resend guard and tally_post_job_accepted, the real ones: a throwaway PostgreSQL (post_queue_stand,
# port 31204 unless PGOK_PORT) holds a copy of each posting the stand-in is asked to put back (as "waiting")
import uuid as _uuid
try:
    import post_queue_stand as PS
    PST = PS.Stand(int(os.environ.get("PGOK_PORT") or 31204), extra=tuple(os.path.join(PS.SQLDIR, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql")))
    m182 = open(os.path.join(PS.SQLDIR, "migration-182-gap-after-post.sql")).read()
    t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
    f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
    PST.db.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
    r_ = PST.psql_text("\n".join(open(os.path.join(PS.SQLDIR, f)).read() for f in ("migration-199-post-match-fast.sql", "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")))
    assert r_.returncode == 0, r_.stderr[-300:]
    PG = True
except Exception as e_:
    print("  (no PostgreSQL stand: %s)" % str(e_)[-200:]); PG = False; PST = None
def pg_copy(r):   # the posting and its ids as the stand-in holds them now, written to PostgreSQL (its triggers off for the copy)
    u = str(_uuid.uuid5(_uuid.NAMESPACE_URL, "post-ok/" + r["id"])); qq = PS.q
    ids = [x for x in F.T.get("tally_post_ids", []) if x.get("job_id") == r["id"]]
    PST.db.sql("set session_replication_role = replica; delete from tally_post_ids where job_id = %s or true; delete from tally_post_jobs where id = %s or true;"   # (the stand holds these copies only)
               "insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, taken_by, taken_at, results, items, resend_only, created_by) values (%s, %s, 'c1', %s, %s, %d, %s, %s, %s, now(), %s, %s, %s, %s);"
               % (qq(u), qq(u), qq(u), qq(PS.F), qq(PS.CO), qq(r["status"]), len(ids), qq(json.dumps(r.get("payload") or {})), qq(PS.DA), qq(PS.BA), qq(json.dumps(r.get("results") or [])), qq(json.dumps(r.get("items") or [])),
                  qq(json.dumps(r.get("resend_only"))) if r.get("resend_only") else "null", qq(PS.STAFF))
               + "".join("insert into tally_post_ids (firm_id, client_id, fincom_id, job_id, entry_id, live, accepted_at, released_at, released_by) values (%s, 'c1', %s, %s, %s, %s, %s, %s, %s);"
                         % (qq(PS.F), qq(x["fincom_id"]), qq(u), qq(x.get("entry_id") or x["fincom_id"]), "true" if x.get("live") else "false", qq(x["accepted_at"]) if x.get("accepted_at") else "null",
                            qq(x["released_at"]) if x.get("released_at") else "null", qq(x["released_by"]) if x.get("released_by") else "null") for x in ids)
               + " set session_replication_role = origin;")
    return u
def real_accepted(a):
    r = next(j for j in F.T["tally_post_jobs"] if j["id"] == a["p_job"]); u = pg_copy(r)
    return PST.db.one("set role service_role; select tally_post_job_accepted(%s::uuid, %s::jsonb, %s::jsonb)" % (PS.q(u), PS.q(json.dumps(a.get("p_results"))), PS.q(json.dumps(a.get("p_items")))))
def real_guard(old, d):   # the stand-in's PATCH of a posting to "waiting": the same update on PostgreSQL, its triggers on (rolled back)
    if not PG or d.get("status") != "waiting" or old.get("status") == "waiting" or not str(old.get("id", "")).startswith("p6"): return None
    u = pg_copy(old)
    try: PST.db.sql("begin; update tally_post_jobs set status = 'waiting', results = %s, items = %s where id = %s; rollback;"
                    % (PS.q(json.dumps(d.get("results", old.get("results")))), PS.q(json.dumps(d.get("items", old.get("items")))), PS.q(u))); return None
    except RuntimeError as e: return str(e).split("CONTEXT")[0].strip()[-300:] or "refused"
F.PATCH_GUARD["tally_post_jobs"] = real_guard
F.start()
env = dict(os.environ, SUPABASE_URL="http://127.0.0.1:%d" % F.PORT, SUPABASE_SERVICE_ROLE_KEY=F.SERVICE, SUPABASE_ANON_KEY="anon-key", TALLY_PAUSE_SWEEP_MS="3000")   # (next-post-resume-2: a sweep for pauses noted elsewhere every 3 s here)
fn = subprocess.Popen([DENO, "run", "--allow-net", "--allow-env", "--allow-read", os.path.join(HERE, "..", "server", "tally-cloud", "index.ts")], env=env, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True)
log = []
threading.Thread(target=lambda: [log.append(l) for l in fn.stdout], daemon=True).start()
def call(body):
    rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(body).encode(), headers={"Content-Type": "application/json", "x-fincom-device": KEY})
    try: r = urllib.request.urlopen(rq, timeout=60); return r.status, json.loads(r.read())
    except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
def ask(i): return call({"kind": "post_ok", "version": "2.5.15", "bridge": ME, "id": i})
patches = lambda: sum(1 for m, p in F.CALLS if m == "PATCH" and p.endswith("/tally_post_jobs"))
try:
    for _ in range(240):
        try: urllib.request.urlopen("http://127.0.0.1:8000/", timeout=1)
        except urllib.error.HTTPError: break
        except Exception: time.sleep(0.5)
    print("== 1. this bridge's, running")
    F.T["tally_post_jobs"].append(job("p1", "running"))
    n0 = patches(); c, r = ask("p1")
    ok(c == 200 and r == {"ok": True, "post": True}, "post true (%s %s)" % (c, r))
    ok(patches() == n0 and row("p1")["status"] == "running", "read only: nothing written")
    print("== 2. stopped")
    WHY = "Not posted: posting into Tally was stopped for ZZ Heron after this was queued. Allow it on the Tally page, then post again."
    F.T["tally_post_jobs"].append(job("p2", "running", stop_reason=WHY))
    c, r = ask("p2")
    ok(c == 200 and r.get("post") is False and r.get("stop") == "stopped" and r.get("error") == WHY, "post false, stopped, the reason (%s %s)" % (c, r))
    print("== 3. cancelled, settled, gone")
    for jid, st, chk, want in (("p31", "cancelled", False, "cancelled"), ("p32", "done", False, "settled"), ("p33", "failed", False, "settled")):
        F.T["tally_post_jobs"].append(job(jid, st, checking=chk))
        c, r = ask(jid)
        ok(c == 200 and r.get("post") is False and r.get("stop") == want, "%s (%s): %s (%s)" % (jid, st, want, r))
    F.T["tally_post_jobs"].append(job("p34", "running", device_id="d-another"))
    for jid in ("p-none", "p34"):
        c, r = ask(jid)
        ok(c == 200 and r.get("post") is False and r.get("stop") == "gone", "%s: gone (%s)" % (jid, r))
    print("== 4. another bridge's")
    F.T["tally_post_jobs"].append(job("p41", "running", taken_by=OTHER, target_bridge=None))
    F.T["tally_post_jobs"].append(job("p42", "taken", target_bridge=OTHER, taken_by=None))
    for jid in ("p41", "p42"):
        c, r = ask(jid)
        ok(c == 200 and r.get("post") is False and r.get("stop") == "notYours", "%s: notYours (%s)" % (jid, r))
    print("== 5. being checked; put back for this bridge")
    F.T["tally_post_jobs"].append(job("p51", "done", checking=True))
    c, r = ask("p51")
    ok(c == 200 and r.get("post") is False and r.get("stop") == "checking", "p51 held for checking: stop (%s)" % r)
    F.T["tally_post_jobs"].append(job("p53", "done", checking=True, resend_only=["K1"]))
    F.T["tally_post_jobs"].append(job("p52", "waiting", attempts=1, taken_at="2026-11-13T09:00:00Z"))
    for jid in ("p53", "p52"):
        c, r = ask(jid)
        ok(c == 200 and r.get("post") is True, "%s: post true (%s)" % (jid, r))
    NOT = "Not sent: K1 was posted again in posting p99 since it was released; it is not sent twice."
    F.T["tally_post_jobs"].append(job("p54", "waiting", attempts=1, resend_only=["K1"])); F.RESEND_OK["p54"] = NOT
    F.T["tally_post_jobs"].append(job("p55", "done", checking=True, resend_only=["K1"])); F.RESEND_OK["p55"] = "This posting is held for checking in FinCom; the entries released for sending again go when it is handed back, not before."
    for jid in ("p54", "p55"):
        c, r = ask(jid)
        ok(c == 200 and r.get("post") is False and r.get("stop") == "checking" and r.get("error") == F.RESEND_OK[jid], "%s: the re-send list may not go now: post false (%s)" % (jid, r))
    # (the fourth review; the fifth, B1) the whole answer within 2 s of the request (the bridge waits 3 s, then posts what it
    # holds): the re-send check, the posting's read or the computer's lookup not had in time, or an error: refused, never allowed
    UNSURE = "could not confirm in time"
    for jid, how in (("p56", "error"), ("p57", "missing"), ("p58", "slow check"), ("p581", "slow posting read"), ("p582", "slow computer lookup")):
        F.T["tally_post_jobs"].append(job(jid, "waiting", attempts=1, resend_only=["K1"]))
        if how == "error": F.FAIL_RPC["tally_post_resend_ok"] = {"code": "57014", "message": "canceling statement due to statement timeout"}
        if how == "missing": F.NO_FN.add("tally_post_resend_ok")
        if how == "slow check": F.RPC_DELAY["tally_post_resend_ok"] = 12
        if how == "slow posting read": F.TABLE_DELAY["tally_post_jobs"] = [12]
        if how == "slow computer lookup": F.TABLE_DELAY["tally_devices"] = [1.5]
        t0 = time.time(); c, r = ask(jid); t = time.time() - t0
        F.FAIL_RPC.pop("tally_post_resend_ok", None); F.NO_FN.discard("tally_post_resend_ok"); F.RPC_DELAY.pop("tally_post_resend_ok", None); F.TABLE_DELAY.pop("tally_post_jobs", None); F.TABLE_DELAY.pop("tally_devices", None)
        ok(c == 200 and r.get("post") is False and r.get("stop") == "checking" and UNSURE in str(r.get("error") or "") and t < 2.0,
           "%s: %s: refused within the bridge's 3 s, never allowed (%.2f s, %s)" % (jid, how, t, r))
    time.sleep(12)   # (the slow calls above end on the stand-in's side)
    # its refusal ends the bridge's job "stopped" (reported as taken, its words with it): nothing of it was sent, so the posting
    # is put back for the same bridge at once (it sends it once FinCom answers); a part sent already: left as it was (judged as before)
    for jid, part, want in (("p59", "1 of 1", "waiting"), ("p591", "2 of 2", "taken")):
        F.T["tally_post_jobs"].append(job(jid, "taken", attempts=1, resend_only=["K1"], items=[{"id": "K1", "kind": "voucher", "state": "waiting"}]))
        c, r = call({"kind": "posts_update", "version": "2.5.15", "bridge": ME, "id": jid, "status": "taken", "done": 0, "seq": 2, "updatedAt": "2026-11-13T10:00:00Z",
                     "message": "Stopped by FinCom before part %s was sent: FinCom %s that the entries released for sending again may go now, so nothing more is sent now." % (part, UNSURE),
                     "results": [], "items": [{"id": "K1", "kind": "voucher", "state": "waiting"}], "reqs": [], "secondsTotal": 0})
        j_ = row(jid)
        ok(c == 200 and j_["status"] == want and j_["taken_by"] == ME["id"] and j_.get("resend_only") == ["K1"] and (want != "waiting" or "put back" in j_["message"].lower()),
           "%s stopped before part %s: %s (%s %s; %s)" % (jid, part, want, c, r, j_["message"][:120]))
    # (the sixth review, item 1) the put-back meets 36b's resend guard: a re-send posting whose other entry X FinCom found in
    # Tally by itself (stamped accepted, its result FinCom's own) while the bridge's kept result for X says "sent, no answer".
    # The guard and tally_post_job_accepted are the REAL ones, on a throwaway PostgreSQL (the stand-in asks it)
    if PG:
        UN = "Stopped by FinCom before part 1 of 1 was sent: FinCom could not confirm in time that this posting may be sent now, so nothing more is sent now."
        XIN = {"id": "X1", "ok": True, "verified": True, "state": "in_tally", "by": "FinCom (by itself)", "byItself": True, "byItselfAt": "2026-11-19T06:00:00Z"}
        XOLD = {"id": "X1", "ok": True, "verified": True, "state": "posted"}   # (a result of the bridge's own, not FinCom's settlement)
        YOUT = {"id": "Y1", "ok": False, "verified": False, "state": "notfound", "byOwner": True, "byOwnerAt": "2026-11-19T06:00:00Z", "byItself": True}
        XBR = {"id": "X1", "ok": False, "outcomeUnknown": True, "sent": True, "state": "unknown", "message": "Sent; no answer from Tally"}
        for jid, xres, pre, want in (("p60", XIN, True, "waiting"), ("p61", XOLD, True, "taken"), ("p62", XOLD, False, "taken")):
            F.T["tally_post_jobs"].append(job(jid, "taken", attempts=1, resend_only=["Y1"], results=[xres, YOUT], items=[{"id": "X1", "kind": "voucher", "state": "posted"}, {"id": "Y1", "kind": "voucher", "state": "notfound", "byOwner": True}],
                                              payload={"vouchers": [{"id": "X1", "xml": "<VOUCHER/>"}, {"id": "Y1", "xml": "<VOUCHER/>"}]}))
            F.T.setdefault("tally_post_ids", []).extend([{"job_id": jid, "fincom_id": "X1", "entry_id": "X1", "accepted_at": "2026-11-19T06:00:00Z", "released_at": None, "live": True},
                                                         {"job_id": jid, "fincom_id": "Y1", "entry_id": "Y1", "accepted_at": None, "released_at": "2026-11-19T06:00:00Z", "released_by": "owner", "live": False}])
            F.JOB_ACCEPTED[0] = real_accepted if pre else (lambda a_: None)   # p62: the check passes (a race), the guard refuses at the write
            c, r = call({"kind": "posts_update", "version": "2.5.15", "bridge": ME, "id": jid, "status": "taken", "done": 0, "seq": 2, "updatedAt": "2026-11-19T07:00:00Z", "message": UN,
                         "results": [XBR], "items": [{"id": "X1", "kind": "voucher", "state": "unknown"}, {"id": "Y1", "kind": "voucher", "state": "waiting"}], "reqs": [], "secondsTotal": 0})
            j_ = row(jid); x_ = next((x for x in j_["results"] if x["id"] == "X1"), {})
            ok(c == 200 and j_["status"] == want and j_["taken_by"] == ME["id"] and j_.get("resend_only") == ["Y1"] and (jid != "p60" or x_.get("byItself") is True),
               "%s: %s (%s %s; X1 %s; %s)" % (jid, want, c, r, x_.get("state"), j_["message"][:90]))
        F.JOB_ACCEPTED[0] = None
    else: ok(False, "the put-back against the real resend guard (no PostgreSQL stand)")
    print("== 14. stopped part-way because FinCom could not confirm in time: carried on for the same bridge a few minutes later")
    # (next-fix-post-resume, the owner's "yes to both" of 23-Nov-2026) the bridge's own record (its kept results and
    # posted-ids.json) keeps what it sent from going again (bridge-go/postresume_test.go); FinCom puts the posting back for
    # that same bridge only, only after a few minutes, and only when 36b's resend guard takes it
    PAUSED = "Paused: FinCom's cloud was slow to answer"
    MID = "Stopped by FinCom before part %s was sent: FinCom could not confirm in time that this posting may be sent now, so nothing more is sent now."
    K1OK = {"id": "K1", "ok": True, "byReply": True, "state": "posted", "vchId": "41", "batchN": 1, "batchEnd": "41"}
    V3 = {"vouchers": [{"id": "K1", "xml": "<VOUCHER/>"}, {"id": "K2", "xml": "<VOUCHER/>"}, {"id": "K3", "xml": "<VOUCHER/>"}]}
    IT3 = [{"id": "K1", "kind": "voucher", "state": "posted"}, {"id": "K2", "kind": "voucher", "state": "waiting"}, {"id": "K3", "kind": "voucher", "state": "waiting"}]
    def stop_mid(jid, part="2 of 3", results=None, **kw):
        F.T["tally_post_jobs"].append(job(jid, "running", attempts=1, payload=V3, **kw))
        return call({"kind": "posts_update", "version": "2.5.19", "bridge": ME, "id": jid, "status": "taken", "done": 1, "seq": 5, "updatedAt": "2026-11-23T10:00:00Z",
                     "message": MID % part, "results": [K1OK] if results is None else results, "items": IT3, "reqs": [], "secondsTotal": 0.4})
    ago = lambda m: time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() - 60 * m))
    beat = lambda: call({"kind": "beat", "version": "2.5.19", "bridge": ME, "tally": True, "open": ["ZZ HERON CO"], "companies": [{"name": "ZZ HERON CO", "open": True}]})
    c, r = stop_mid("p141")
    j_ = row("p141")
    ok(c == 200 and j_["status"] == "taken" and j_["taken_by"] == ME["id"] and j_["message"].startswith(PAUSED) and "never sent again" in j_["message"],
       "stopped before part 2 of 3: kept taken by this bridge, said as paused (%s %s; %s)" % (c, r, j_["message"][:140]))
    beat()
    ok(row("p141")["status"] == "taken", "a moment later: not put back yet (FinCom's cloud may still be slow)")
    j_["updated_at"] = ago(4)
    c, r = beat(); j_ = row("p141")
    ok(c == 200 and j_["status"] == "waiting" and j_["taken_by"] == ME["id"] and j_.get("target_bridge") == ME["id"] and not j_["message"].startswith("Put back for the same FinCom Bridge") and "never sent again" in j_["message"],
       "a few minutes later, at this bridge's beat: put back for the SAME bridge (%s; %s)" % (j_["status"], j_["message"][:140]))
    ok(r.get("posts", 0) >= 1, "the beat tells the bridge a posting waits (it takes it at once): %s" % r.get("posts"))
    # another bridge's paused posting on this computer: never put back by this bridge's beat
    F.T["tally_post_jobs"].append(job("p142", "taken", taken_by=OTHER, target_bridge=OTHER, message=PAUSED + ": test", updated_at=ago(10), results=[K1OK], items=IT3))
    beat()
    ok(row("p142")["status"] == "taken" and row("p142")["taken_by"] == OTHER, "another bridge's paused posting: left to that bridge")
    # Tally accepted an entry FinCom has not confirmed (36b): not paused, the bridge's words kept (judged as before)
    F.JOB_ACCEPTED[0] = lambda a_: "K1" if a_.get("p_job") == "p143" else None
    c, r = stop_mid("p143", results=[{"id": "K1", "ok": False, "accepted": True, "lastVchId": "43", "message": "Tally replied CREATED 1 LASTVCHID 43"}])
    F.JOB_ACCEPTED[0] = None
    ok(c == 200 and row("p143")["status"] == "taken" and not row("p143")["message"].startswith(PAUSED), "an entry accepted, not confirmed: not paused (%s)" % row("p143")["message"][:100])
    # a re-send list (resend_only): never carried on this way (its own path judges it)
    c, r = stop_mid("p144", resend_only=["K2"])
    ok(c == 200 and row("p144")["status"] == "taken" and not row("p144")["message"].startswith(PAUSED), "a re-send list: not paused (%s)" % row("p144")["message"][:100])
    # paused, then an owner released one of its entries: not put back by itself
    c, r = stop_mid("p145")
    F.T.setdefault("tally_post_ids", []).append({"job_id": "p145", "fincom_id": "K2", "entry_id": "K2", "accepted_at": None, "released_at": "2026-11-23T10:01:00Z", "released_by": "owner", "live": False})
    row("p145")["updated_at"] = ago(4); beat()
    ok(row("p145")["status"] == "taken" and "released" in row("p145")["message"] and not row("p145")["message"].startswith(PAUSED), "an entry of it released meanwhile: not put back, says why (%s)" % row("p145")["message"][:90])
    # carried on, then FinCom slow again before the first part of that try (part 1 of 1): paused again, never failed
    c, r = stop_mid("p146", part="1 of 1", results=[])
    row("p146")["results"] = [K1OK]
    c, r = call({"kind": "posts_update", "version": "2.5.19", "bridge": ME, "id": "p146", "status": "taken", "done": 1, "seq": 9, "updatedAt": "2026-11-23T10:09:00Z",
                 "message": MID % "1 of 1", "results": [K1OK], "items": IT3, "reqs": [], "secondsTotal": 0.1})
    ok(c == 200 and row("p146")["status"] == "taken" and row("p146")["message"].startswith(PAUSED), "stopped again on the try that carried on: paused again (%s)" % row("p146")["message"][:100])
    # cancelled in FinCom while paused: never put back
    c, r = stop_mid("p147"); row("p147")["status"] = "cancelled"; row("p147")["updated_at"] = ago(4); beat()
    ok(row("p147")["status"] == "cancelled", "cancelled while paused: stays cancelled")
    print("== 14b. (next-post-resume-2) the review's follow-ups")
    CAP = "FinCom's cloud kept timing out; posting waits — tell FinCom support"
    RESUMED = "Carrying on: FinCom Bridge"
    up = lambda jid, sq, done=1, part="2 of 3", res=None: call({"kind": "posts_update", "version": "2.5.19", "bridge": ME, "id": jid, "status": "taken", "done": done, "seq": sq, "updatedAt": "2026-11-23T10:00:00Z",
                                       "message": MID % part, "results": [K1OK] if res is None else res, "items": IT3, "reqs": [], "secondsTotal": 0.4})
    # 3. a late repeat of the stopped report after the put-back: the put-back stands (still waiting, its words); once taken
    # again (seq cleared by the hand-out), a repeat keeps the Paused mark and is not counted as another pause
    ok(row("p141")["status"] == "waiting", "(p141 put back above)")
    c, r = up("p141", 5)
    ok(c == 200 and row("p141")["status"] == "waiting" and row("p141")["message"].startswith(RESUMED), "a late repeat while put back: still waiting, its words kept (%s; %s)" % (row("p141")["status"], row("p141")["message"][:80]))
    row("p141")["status"] = "taken"; row("p141")["seq"] = None
    c, r = up("p141", 5)
    n141 = (row("p141").get("timing") or {}).get("pauses")
    ok(c == 200 and row("p141")["status"] == "taken" and row("p141")["message"].startswith(PAUSED) and n141 == 1, "a late repeat once taken again: Paused, not counted again (pauses %s)" % n141)
    # (the third review, items 2 and 3) a late repeat on a waiting posting whose words changed since (203's gate): it stays
    # waiting, those words kept; one stop-flagged meanwhile: never kept waiting by the repeat
    stop_mid("p155"); row("p155").update(status="waiting", seq=None, message="Not posted yet: ZZ HERON CO is not open in Tally on this computer (made-up words of the gate).")
    c, r = up("p155", 5)
    ok(c == 200 and row("p155")["status"] == "waiting" and row("p155")["message"].startswith("Not posted yet"), "a late repeat, the words changed since: still waiting, its words kept (%s; %s)" % (row("p155")["status"], row("p155")["message"][:60]))
    stop_mid("p156"); row("p156").update(status="waiting", seq=None, message="Carrying on: FinCom Bridge sends the rest of this posting now; what it already sent to Tally is never sent again.",
                                        stop_reason="Not posted: posting into Tally was stopped for ZZ Heron after this was queued.")
    c, r = up("p156", 5)
    ok(c == 200 and row("p156")["status"] != "waiting", "a late repeat on a stop-flagged posting: not kept waiting (%s; %s)" % (row("p156")["status"], row("p156")["message"][:60]))
    # 1. it cannot carry on by itself: the words say what it waits for, never "in a few minutes"
    c, r = stop_mid("p151")   # an entry released meanwhile
    F.T["tally_post_ids"].append({"job_id": "p151", "fincom_id": "K2", "entry_id": "K2", "accepted_at": None, "released_at": "2026-11-23T10:01:00Z", "released_by": "owner", "live": False})
    c, r = stop_mid("p152")   # Tally accepted an entry FinCom has not confirmed (found at the put-back)
    c, r = stop_mid("p153"); row("p153")["resend_only"] = ["K2"]   # a re-send list
    for jid in ("p151", "p152", "p153"): row(jid)["updated_at"] = ago(4)
    F.JOB_ACCEPTED[0] = lambda a_: "K1" if a_.get("p_job") == "p152" else None
    beat(); F.JOB_ACCEPTED[0] = None
    for jid, want in (("p151", "released"), ("p152", "Tally accepted K1"), ("p153", "re-send")):
        m_ = row(jid)["message"]
        ok(row(jid)["status"] == "taken" and (jid == "p152" or not m_.startswith(PAUSED)) and "in a few minutes" not in m_ and want in m_, "%s: says what it waits for (%s)" % (jid, m_[:150]))
    # (the third review, item 4) the Post page offers "It is in Tally: mark posted (Tally id)" for a posting still taken, not
    # "Not in Tally - post again" (refused while it is being sent): the words name only what the person can do; once marked
    # posted it carries on by itself (it keeps the Paused mark)
    m_ = row("p152")["message"]
    ok("It is in Tally: mark posted (Tally id)" in m_ and "Not in Tally" not in m_ and "release" not in m_ and m_.startswith(PAUSED), "p152: the words name the Post page's own button (%s)" % m_)
    row("p152")["updated_at"] = ago(4); time.sleep(3.2); beat()   # (marked posted by a member: in the database, not through tally-ingest; the next sweep finds it)
    ok(row("p152")["status"] == "waiting", "p152: marked posted meanwhile (nothing named now): put back (%s)" % row("p152")["status"])
    # 2. blocked rows never starve another: the oldest read first, each acted on (put back or relabelled)
    F.HONOR_LIMIT[0] = True
    for k in range(6):
        stop_mid("p16%d" % k)
        F.T["tally_post_ids"].append({"job_id": "p16%d" % k, "fincom_id": "K2", "entry_id": "K2", "accepted_at": None, "released_at": "2026-11-23T10:01:00Z", "released_by": "owner", "live": False})
        row("p16%d" % k)["updated_at"] = ago(20 - k)
    stop_mid("p169"); row("p169")["updated_at"] = ago(4)
    beat(); beat()
    F.HONOR_LIMIT[0] = False
    ok(row("p169")["status"] == "waiting" and all(not row("p16%d" % k)["message"].startswith(PAUSED) for k in range(6)), "six blocked postings older than it: it is put back all the same (%s)" % row("p169")["status"])
    # 4. five pauses in a row with nothing more sent: no more put-backs, plain words
    c, r = stop_mid("p170")
    for i in range(2, 6):
        row("p170")["updated_at"] = ago(4); beat()
        ok(row("p170")["status"] == "waiting", "p170 pause %d: put back" % (i - 1))
        row("p170")["status"] = "taken"; row("p170")["seq"] = None
        up("p170", 5 + i)
    m_ = row("p170")["message"]
    ok(row("p170")["status"] == "taken" and CAP in m_ and not m_.startswith(PAUSED), "the fifth pause in a row: not put back again, plain words (%s)" % m_[:160])
    row("p170")["updated_at"] = ago(30); beat()
    ok(row("p170")["status"] == "taken", "and a beat later still waits (%s)" % row("p170")["status"])
    # (more sent between two pauses: a new run of pauses)
    c, r = stop_mid("p171"); row("p171")["updated_at"] = ago(4); beat(); row("p171")["status"] = "taken"; row("p171")["seq"] = None
    up("p171", 9, done=2, res=[K1OK, dict(K1OK, id="K2", vchId="42", batchEnd="42")])
    ok(row("p171")["message"].startswith(PAUSED) and (row("p171").get("timing") or {}).get("pauses") == 1, "more sent since the last pause: counted from 1 again (%s)" % (row("p171").get("timing") or {}).get("pauses"))
    # 6. no read of paused postings on every beat when none is paused
    # (each paused posting reported finished by its bridge, or answered cancelled)
    for j_ in list(F.T["tally_post_jobs"]):
        if j_.get("device_id") == "d-2515" and str(j_.get("message") or "").startswith(PAUSED):
            call({"kind": "posts_update", "version": "2.5.19", "bridge": ME, "id": j_["id"], "status": "done", "done": 3, "seq": 999, "message": "Posted 3 of 3", "results": [K1OK], "items": IT3, "reqs": [], "secondsTotal": 0.4})
    ok(not [j_["id"] for j_ in F.T["tally_post_jobs"] if j_.get("device_id") == "d-2515" and j_.get("taken_by") == ME["id"] and j_.get("status") != "cancelled" and str(j_.get("message") or "").startswith(PAUSED)], "(none of this bridge's paused now: %s)" % [j_["id"] for j_ in F.T["tally_post_jobs"] if str(j_.get("message") or "").startswith(PAUSED) and j_.get("status") != "cancelled"])
    beat()
    q0 = len(F.QUERIES); beat(); beat()
    reads = [x for x in F.QUERIES[q0:] if x[0] == "GET" and x[1].endswith("/tally_post_jobs") and "like" in x[2]]
    ok(not reads, "nothing paused: the next beats do not look for paused postings (%d reads)" % len(reads))
    # (the third review, item 1) two bridges on one computer key: one's beat never delays the other's put-back
    F.T["tally_devices"][0]["info"]["bridges"][OTHER] = {"at": "2026-11-23T10:00:00Z", "user": "PC-MADEUP\\other"}
    OB = dict(ME, id=OTHER, user="PC-MADEUP\\other")
    c, r = call({"kind": "beat", "version": "2.5.19", "bridge": OB, "tally": True, "open": ["ZZ HERON CO"], "companies": [{"name": "ZZ HERON CO", "open": True}]})
    ok(c == 200 and row("p142")["status"] == "waiting" and row("p142")["taken_by"] == OTHER, "the other bridge's paused posting: put back at its own beat (%s %s; %s)" % (c, r.get("error", ""), row("p142")["status"]))
    # 36b's resend guard and tally_post_job_accepted, the real ones (PostgreSQL): an entry stamped accepted by FinCom whose
    # result the bridge says "sent, no answer": not paused; one Tally's reply posted (confirmed): paused, then put back
    if PG:
        F.JOB_ACCEPTED[0] = real_accepted
        XBR2 = {"id": "K1", "ok": False, "outcomeUnknown": True, "sent": True, "state": "unknown", "message": "Sent; no answer from Tally"}
        for jid, res, want in (("p6m1", [XBR2], False), ("p6m2", [K1OK], True)):
            F.T.setdefault("tally_post_ids", []).append({"job_id": jid, "fincom_id": "K1", "entry_id": "K1", "accepted_at": "2026-11-23T10:00:00Z", "released_at": None, "live": True})
            F.T["tally_post_jobs"].append(job(jid, "running", attempts=1, payload=V3, results=[]))
            c, r = call({"kind": "posts_update", "version": "2.5.19", "bridge": ME, "id": jid, "status": "taken", "done": 1, "seq": 5, "updatedAt": "2026-11-23T10:00:00Z",
                         "message": MID % "2 of 3", "results": res, "items": IT3, "reqs": [], "secondsTotal": 0.4})
            j_ = row(jid)
            ok(c == 200 and j_["status"] == "taken" and j_["message"].startswith(PAUSED) == want, "%s (real guard): %s (%s)" % (jid, "paused" if want else "not paused", j_["message"][:100]))
            if want:
                j_["updated_at"] = ago(4); beat()
                ok(row(jid)["status"] == "waiting" and row(jid)["taken_by"] == ME["id"], "%s: the real resend guard takes the put-back (%s)" % (jid, row(jid)["status"]))
        F.JOB_ACCEPTED[0] = None
    else: ok(False, "the part-way put-back against the real resend guard (no PostgreSQL stand)")
    print("== 12. the client linked to another Tally company since the posting was stamped (203)")
    LINKED = "The client was linked to another Tally company after this posting was made: check the entries and post again"
    F.T["tally_post_jobs"].append(job("p121", "running", client_id="c1", company_guid="g-old-0001"))
    F.T["tally_post_jobs"].append(job("p122", "running", client_id="c1", company_guid="g-same-001"))
    F.LINK_GUID[(FIRM, "c1", "ZZ HERON CO")] = "g-same-001"
    c, r = ask("p121")
    ok(c == 200 and r.get("post") is False and r.get("stop") == "stopped" and str(r.get("error") or "").startswith(LINKED), "another GUID: stopped, 203's words (%s %s)" % (c, r))
    c, r = ask("p122")
    ok(c == 200 and r.get("post") is True, "the same GUID: post true (%s %s)" % (c, r))
    F.LINK_GUID.pop((FIRM, "c1", "ZZ HERON CO"))
    c, r = ask("p122")
    ok(c == 200 and r.get("post") is False and r.get("stop") == "stopped" and str(r.get("error") or "").startswith("The client's Tally link changed or was removed after this posting was made"),
       "the link has no GUID now: stopped, in words that fit it (%s %s)" % (c, r))
    F.LINK_GUID[(FIRM, "c1", "ZZ HERON CO")] = "g-same-001"
    F.FAIL_RPC["tally_post_link_guid"] = {"code": "57014", "message": "canceling statement due to statement timeout"}
    c, r = ask("p122"); F.FAIL_RPC.pop("tally_post_link_guid", None)
    ok(c == 200 and r.get("post") is False and r.get("stop") == "checking", "the link's GUID not had: refused (%s %s)" % (c, r))
    F.LINK_GUID.pop((FIRM, "c1", "ZZ HERON CO"))
    # next-fix-postok (staging 23-Nov-2026: a posting of 674 entries stopped after 230, post_ok answering "could not confirm
    # in time" while every round trip to the database took ~0.35 s): a slow but healthy database is answered within the
    # budget. The posting's reads go beside the bridge's binding (all read only), so the answer takes three round trips one
    # after another (the key, then the binding and the reads together, then the link's GUID), not five
    F.LINK_GUID[(FIRM, "c1", "ZZ HERON CO")] = "g-same-001"
    F.DELAY[0] = 0.38
    t0 = time.time(); c, r = ask("p122"); t = time.time() - t0
    F.DELAY[0] = 0.0
    ok(c == 200 and r.get("post") is True and t < 1.8, "each round trip 0.38 s: answered post true in time (%.2f s, %s %s)" % (t, c, r))
    F.T["tally_post_jobs"].append(job("p124", "running", client_id="c1", company_guid="g-old-0001"))
    F.DELAY[0] = 0.38
    c, r = ask("p124"); F.DELAY[0] = 0.0
    ok(c == 200 and r.get("post") is False and r.get("stop") == "stopped", "and a changed link is still stopped (%s %s)" % (c, r))
    F.TABLE_DELAY["tally_post_jobs"] = [12]
    t0 = time.time(); c, r = ask("p122"); t = time.time() - t0; F.TABLE_DELAY.pop("tally_post_jobs", None)
    ok(c == 200 and r.get("post") is False and r.get("stop") == "checking" and t < 2.0, "the posting's read not had in time: still refused, never allowed (%.2f s, %s)" % (t, r))
    F.LINK_GUID.pop((FIRM, "c1", "ZZ HERON CO"))
    j123 = job("p123", "running"); F.T["tally_post_jobs"].append(j123); F.NO_COL["tally_post_jobs"] = {"company_guid"}
    c, r = ask("p123"); F.NO_COL.pop("tally_post_jobs", None)
    ok(c == 200 and r.get("post") is True, "a cloud without 203: read without company_guid, post true (%s %s)" % (c, r))
    print("== 6. not the main bridge any more")
    dev = F.T["tally_devices"][0]
    dev["main_bridge"] = OTHER; dev["info"]["bridges"][OTHER] = {"at": "2026-11-13T10:00:00Z", "user": ME["user"]}
    c, r = ask("p1")
    ok(c == 200 and r.get("post") is False and r.get("stop") == "notMain", "notMain (%s)" % r)
    dev.pop("main_bridge"); dev["info"]["bridges"].pop(OTHER, None)
    print("== 7. a cloud without 174")
    j7 = job("p7", "running"); j7.pop("stop_reason"); F.T["tally_post_jobs"].append(j7)
    F.NO_COL["tally_post_jobs"] = {"stop_reason"}
    c, r = ask("p7")
    ok(c == 200 and r.get("post") is True, "read without stop_reason: post true (%s %s)" % (c, r))
    F.NO_COL.pop("tally_post_jobs", None)
    print("== 8. offlineSends kept with the timing")
    F.T["tally_post_jobs"].append(job("p8", "taken"))
    c, r = call({"kind": "posts_update", "version": "2.5.15", "bridge": ME, "id": "p8", "status": "running", "done": 1, "message": "Posting 1 entry", "seq": 2, "updatedAt": "2026-11-13T10:00:00Z",
                 "results": [{"id": "K1", "ok": True, "byReply": True, "state": "posted"}], "items": [{"id": "K1", "kind": "voucher", "state": "posted"}], "checking": False,
                 "reqs": [{"n": 1, "seconds": 0.2, "created": 1}], "secondsTotal": 0.2, "offlineSends": 1})
    tm = row("p8").get("timing") or {}
    ok(c == 200 and tm.get("offlineSends") == 1 and tm.get("secondsTotal") == 0.2, "kept in the timing (%s %s %s)" % (c, r, tm))
    ok(any("could not be reached" in l for l in log), "logged")
    F.T["tally_post_jobs"].append(job("p81", "taken"))
    c, r = call({"kind": "posts_update", "version": "2.5.15", "bridge": ME, "id": "p81", "status": "running", "done": 0, "message": "Posting", "seq": 2, "results": [], "items": [], "reqs": [], "secondsTotal": 0})
    tm = row("p81").get("timing") or {}
    ok(c == 200 and "offlineSends" not in tm, "without it: the timing as before (%s)" % tm)
    print("== 8b. (migration 234's third review, M2) the bridge's parked / numberGiven / numberWhy kept only when sent; its version on each result")
    F.T["tally_post_jobs"].append(job("p8b", "taken"))
    c, r = call({"kind": "posts_update", "version": "2.5.31", "bridge": ME, "id": "p8b", "status": "done", "done": 2, "message": "Posted", "seq": 2, "updatedAt": "2026-12-17T10:00:00Z",
                 "results": [{"id": "K1", "ok": False, "needsReview": True, "accepted": True, "parked": True, "numberGiven": 1, "numberWhy": "Tally numbers Payment by hand; made up.", "exceptions": 1, "created": 0},
                             {"id": "K2", "ok": False, "needsReview": True, "accepted": True, "exceptions": 1, "created": 0}], "items": [], "checking": False, "reqs": [], "secondsTotal": 0})
    rs = {x.get("id"): x for x in (row("p8b").get("results") or [])}
    ok(c == 200 and rs.get("K1", {}).get("parked") is True and rs["K1"].get("numberGiven") is True and "made up" in rs["K1"].get("numberWhy", "") and rs["K1"].get("bridgeVer") == "2.5.31",
       "sent: kept, numberGiven 1 as true, the bridge's version (%s)" % rs.get("K1"))
    ok(not any(k in rs.get("K2", {}) for k in ("parked", "numberGiven", "numberWhy")) and rs.get("K2", {}).get("bridgeVer") == "2.5.31", "not sent: no parked / numberGiven / numberWhy at all (%s)" % rs.get("K2"))
    print("== 8c. (bridge 2.5.34) the numbering method the bridge read (numberMethod) kept only when sent, numberWhy with it")
    F.T["tally_post_jobs"].append(job("p8c", "taken"))
    c, r = call({"kind": "posts_update", "version": "2.5.34", "bridge": ME, "id": "p8c", "status": "done", "done": 3, "message": "Posted", "seq": 2, "updatedAt": "2026-12-17T10:00:00Z",
                 "results": [{"id": "M1", "ok": False, "needsReview": True, "accepted": True, "parked": True, "numberMethod": "Automatic",
                              "numberWhy": "FinCom sent no voucher number for Payroll: made up.", "exceptions": 1, "created": 0},
                             {"id": "M2", "ok": True, "byReply": True, "numberGiven": True, "vchNumber": "12", "numberMethod": "Manual" + "x" * 80},
                             {"id": "M3", "ok": True, "byReply": True, "numberMethod": "  "},
                             {"id": "M4", "ok": False, "notSent": True, "numberMethod": "Manual", "numberWhy": "Tally numbers Payroll by hand; made up: set the next number in Tally",
                              "message": "Tally numbers Payroll by hand; made up. FinCom did not send it to Tally, so Tally holds no copy of it."},
                             {"id": "M5", "ok": False, "notSent": "true"}], "items": [], "checking": False, "reqs": [], "secondsTotal": 0})
    rs = {x.get("id"): x for x in (row("p8c").get("results") or [])}
    ok(c == 200 and rs.get("M1", {}).get("numberMethod") == "Automatic" and "made up" in rs["M1"].get("numberWhy", "") and rs["M1"].get("bridgeVer") == "2.5.34",
       "sent: numberMethod and numberWhy kept (%s)" % rs.get("M1"))
    ok(len(rs.get("M2", {}).get("numberMethod", "")) == 60, "numberMethod cut to 60 (%s)" % rs.get("M2"))
    ok("numberMethod" not in rs.get("M3", {}) and "numberMethod" not in rs.get("K1", {}), "blank or not sent: no numberMethod at all (%s)" % rs.get("M3"))
    ok(rs.get("M4", {}).get("notSent") is True and "made up" in rs["M4"].get("numberWhy", "") and rs["M4"].get("ok") is False, "(2.5.34 re-review F2) held back by the bridge: notSent kept with its numberWhy (%s)" % rs.get("M4"))
    ok("notSent" not in rs.get("M5", {}) and "notSent" not in rs.get("M1", {}), "notSent kept only when true (%s)" % rs.get("M5"))
    print("== 9. posts_update of another bridge's posting")
    F.T["tally_post_jobs"].append(job("p9", "running", taken_by=OTHER))
    n0 = patches()
    c, r = call({"kind": "posts_update", "version": "2.5.15", "bridge": ME, "id": "p9", "status": "running", "done": 1, "message": "Posting", "seq": 2,
                 "results": [{"id": "K1", "ok": False, "accepted": True, "lastVchId": "91", "message": "Tally replied CREATED 1 LASTVCHID 91"}], "items": [{"id": "K1", "state": "unknown"}]})
    st = [a for a in F.ARGS.get("tally_post_id_accept", []) if a.get("p_job") == "p9"]
    ok(c == 200 and r.get("cancelled") is True and r.get("notYours") is True and st and row("p9")["status"] == "running" and row("p9")["taken_by"] == OTHER and patches() == n0,
       "answered cancelled, stamped first, nothing written (%s %s, %d stamps)" % (c, r, len(st)))
    print("== 10. posts_update from a bridge in test mode (2.5.16)")
    F.T["tally_post_jobs"].append(job("p10", "running"))
    n0 = patches()
    c, r = call({"kind": "posts_update", "shadow": True, "version": "2.5.16", "bridge": ME, "id": "p10", "status": "running", "done": 1, "message": "Posting", "seq": 2,
                 "results": [{"id": "K1", "ok": False, "accepted": True, "lastVchId": "92", "message": "Tally replied CREATED 1 LASTVCHID 92"}, {"id": "K2", "ok": False, "message": "refused"}]})
    st = [a for a in F.ARGS.get("tally_post_id_accept", []) if a.get("p_job") == "p10"]
    ok(c == 403 and len(st) == 1 and st[0].get("p_vch") == "92" and row("p10")["status"] == "running" and patches() == n0,
       "refused, the acceptance stamped first, nothing written (%s %s, %s)" % (c, r, st))
    F.T["tally_post_jobs"].append(dict(job("p11", "running"), firm_id="f-other"))
    c, r = call({"kind": "posts_update", "shadow": True, "version": "2.5.16", "bridge": ME, "id": "p11", "status": "running", "results": [{"id": "K1", "ok": True}]})
    ok(c == 403 and not [a for a in F.ARGS.get("tally_post_id_accept", []) if a.get("p_job") == "p11"], "another firm's posting: refused, nothing stamped")
    print("== 13. the beat: a company open only in a Tally a posting would not use keeps where and why (203's reason)")
    c, r = call({"kind": "beat", "version": "2.5.16", "bridge": ME, "tally": True, "open": ["ZZ HERON CO", "ZZ OTHER"], "companies": [
        {"name": "ZZ HERON CO", "open": False, "guid": "", "openElsewhere": {"port": 9001, "why": "owner unknown", "guid": "g-no", "x": "y"}},
        {"name": "ZZ OTHER", "open": False, "openElsewhere": {"port": "bad", "why": "made up"}}]})
    bt = (next((d for d in F.T["tally_devices"]), {}).get("info") or {}).get("beat") or {}
    cs = {x.get("name"): x for x in bt.get("companies", [])}
    ok(c == 200 and cs.get("ZZ HERON CO", {}).get("openElsewhere") == {"port": 9001, "why": "owner unknown"} and "openElsewhere" not in cs.get("ZZ OTHER", {"openElsewhere": 1}),
       "kept as {port, why} only (no GUID); words not known: left out (%s)" % [cs.get(k) for k in cs])
    ok(bt.get("bridge") == ME.get("id"), "the beat names the bridge that sent it (203's words only from that bridge's beat): %s" % bt.get("bridge"))
    print("== 15. (next-handover, the owner's \"Yes\" of 17-Dec-2026) a posting stuck on another computer of the firm")
    # the posting's computer (d-orig, bridge ORIG) is off; this bridge (2.5.33) has the same company open (the link's GUID).
    # It is asked to prove the books (FinComTag in its Tally); the same books: the posting moves to it (send: only what the
    # first computer never sent; keep: its results); the first computer, back, is told it moved and nothing is written.
    # (re-review 3, 4) the place is never "the same" by itself today (neither Tally's company list nor the beat names the
    # company's own folder or number), so the owner's word ("the same books") is asked for each, and only a place the owner
    # said is not the books refuses
    KEY2 = "fcd_" + "e" * 48; ORIG = "go-dddd002533"; ME33 = dict(ME, version="2.5.33"); GH = "co-guid-h"
    F.BUMP_VERSION.add("tally_post_jobs")   # (migration 174's trigger: every update moves row_version on)
    F.T["tally_devices"].append({"id": "d-orig", "firm_id": FIRM, "name": "PC-MADEUP-2", "key_hash": hashlib.sha256(KEY2.encode()).hexdigest(), "revoked": False,
                                 "info": {"bridges": {ORIG: {"at": "2026-12-01T00:00:00Z", "version": "2.5.21"}}, "beat": {"companies": [{"name": "ZZ HERON CO", "guid": GH, "altvchid": 999999}]}}})
    for j_ in F.T["tally_post_jobs"]:
        if j_.get("device_id") == "d-2515" and j_.get("status") == "waiting": j_["status"] = "done"   # (the earlier sections' postings: out of the way)
    F.LINK_GUID[(FIRM, "c1", "ZZ HERON CO")] = GH
    HV = lambda i, d: {"id": i, "xml": "<VOUCHER><DATE>%s</DATE><NARRATION>TDSDesk:%s | made up</NARRATION></VOUCHER>" % (d, i)}
    def hjob(jid, **kw):
        return dict(job(jid, "waiting", device_id="d-orig", taken_by=ORIG, target_bridge=ORIG, client_id="c1", company_guid=GH, first_taken_at="2026-12-01T09:00:00Z", taken_at="2026-12-01T09:00:00Z", attempts=1, row_version=3,
                        updated_at=ago(40), payload={"vouchers": [HV("h1", "20261201"), HV("h2", "20261202"), HV("h3", "20261203")]},
                        results=[{"id": "h1", "ok": True, "byReply": True, "state": "posted", "vchId": "101"}, {"id": "h2", "ok": True, "byReply": True, "state": "posted"}],
                        items=[{"id": "h1", "state": "posted"}, {"id": "h2", "state": "posted"}, {"id": "h3", "state": "waiting"}], message="Still waiting after 6 hours (made up)"), **kw)
    F.T["tally_post_jobs"].append(hjob("ph1"))
    for jid in ("ph1",):
        F.T.setdefault("tally_post_ids", []).extend([{"job_id": jid, "fincom_id": "h1", "entry_id": "h1", "accepted_at": "2026-12-01T09:00:00Z", "released_at": None, "live": True},
                                                     {"job_id": jid, "fincom_id": "h2", "entry_id": "h2", "accepted_at": "2026-12-01T09:00:00Z", "released_at": None, "live": True},
                                                     {"job_id": jid, "fincom_id": "h3", "entry_id": "h3", "accepted_at": None, "released_at": None, "live": True}])
    F.T.setdefault("tally_vouchers", []).append({"book_id": "bk-2515", "fincom_id": "h2", "guid": GH + "-000000c8", "deleted_at": None})
    F.USERS["tok-owner-h"] = {"id": "u-owner-h", "email": "owner@zz.test"}; F.USERS["tok-staff-h"] = {"id": "u-staff-h", "email": "staff@zz.test"}
    F.T["members"].extend([{"user_id": "u-owner-h", "firm_id": FIRM, "role": "owner", "active": True}, {"user_id": "u-staff-h", "firm_id": FIRM, "role": "staff", "active": True}])
    def as_user(tok, b):
        rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(b).encode(), headers={"Content-Type": "application/json", "Authorization": "Bearer " + tok})
        try: rr = urllib.request.urlopen(rq, timeout=60); return rr.status, json.loads(rr.read())
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
    need = lambda jid: (row(jid).get("timing") or {}).get("handoverNeed") or {}
    def owner_ok(jid, at=None):   # the owner's button on the Post page: the time of the ask it showed
        return as_user("tok-owner-h", {"kind": "handover_ok", "id": jid, "client": "c1", "at": need(jid).get("at") if at is None else at})
    take = lambda v=ME33, h=True: call(dict({"kind": "posts_take", "version": v["version"], "bridge": v}, **({"handover": True} if h else {})))
    c, r = take()
    ok(c == 200 and not r.get("job") and not r.get("handover"), "its Tally does not have the company (the link's GUID) open: nothing asked (%s)" % r)
    F.LINKED_OK[("d-2515", ME["id"], "ZZ HERON CO")] = True
    F.SERVES[("d-orig", ORIG)] = True
    c, r = take()
    ok(c == 200 and not r.get("handover"), "the computer that took it serves the company again: left to it (%s)" % r)
    F.SERVES.pop(("d-orig", ORIG))
    c, r = take(dict(ME, version="2.5.32"))
    c2, r2 = take(h=False)
    ok(not r.get("handover") and not r2.get("handover"), "a bridge before 2.5.33, or one not asking: never asked (%s / %s)" % (r, r2))
    # (review of 8880c3ee6, B1) the first computer silent (no beat for weeks): it may be posting off the internet, so never
    # handed over by itself; the Post page asks the owner (timing.handoverNeed), no computer named
    UNC = {"loc": "f-new", "folder": "\\\\SRV-MADEUP\\Tally\\Data"}
    F.PLACE[("d-2515", ME["id"])] = UNC; F.PLACE[("d-orig", ORIG)] = {"loc": "f-orig", "folder": "//srv-madeup/tally/data/"}
    F.T.setdefault("tally_links", []).append({"firm_id": FIRM, "book_id": "bk-2515", "state": "linked", "data_loc": "f-orig"})
    # (review of next-any-computer, item 1: the laptop-sleep case) a silent first computer (no beat for weeks; a laptop
    # asleep, or its network up without the internet) could post its own copy when it wakes: never moved by itself, the
    # owner is asked once, in plain words, no computer named
    c, r = take()
    ok(c == 200 and not r.get("handover") and not r.get("job") and row("ph1")["device_id"] == "d-orig" and need("ph1").get("why") == ["silent"]
       and "is off. If it comes back without internet it could post its own copy" in row("ph1")["message"] and "PC-MADEUP" not in row("ph1")["message"],
       "(review item 1) a silent first computer (laptop asleep): no move by itself, only the owner's ask (%s; %s)" % (need("ph1"), row("ph1")["message"][:140]))
    c, r = take()
    ok(not r.get("handover") and not r.get("job") and row("ph1")["device_id"] == "d-orig", "(review item 1) asked again: still no move without the click (%s)" % r)
    row("ph1")["timing"] = {}
    # a fresh beat with Tally closed, but heard on end for 10 minutes only: not yet
    dorig = next(d for d in F.T["tally_devices"] if d["id"] == "d-orig")
    dnew = next(d for d in F.T["tally_devices"] if d["id"] == "d-2515")
    def first_beat(since_min, open_min=None, version="2.5.21", at_s=0, alt=None, busy_min=None):
        dorig["info"]["bridges"][ORIG] = {"at": time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() - at_s)), "version": version, "tally": False, "tallyState": "closed", "open": [],
                                          "watch": {"since": ago(since_min), "every": 30, "open": dict(({"zz heron co": ago(open_min)} if open_min is not None else {}), **({"*": ago(busy_min)} if busy_min is not None else {})),
                                                    "alt": {GH: alt} if alt else {}}}
    row("ph1")["timing"] = {}; row("ph1")["message"] = "Still waiting after 6 hours (made up)"
    # next-any-computer: no 30 minutes of watching: Tally closed a moment, the company open a while ago, a beat that did not
    # answer clearly, an old beat: asked at once (this bridge looks in its own Tally before every part)
    for lbl, kw in (("a fresh beat, Tally closed 10 minutes", {"since_min": 10}), ("the company open 12 minutes ago", {"since_min": 40, "open_min": 12}),
                    ("a beat 8 minutes ago that did not answer clearly (the last one did)", {"since_min": 40, "busy_min": 8})):
        first_beat(**kw); c, r = take()
        ok((r.get("handover") or {}).get("id") == "ph1" and not need("ph1"), "(next-any-computer) %s: asked at once, nothing asked of the owner (%s)" % (lbl, r))
    # (review item 1 / 4) not online and clear at its last beat: never moved, nothing asked: its last beat 150 s old; that
    # last beat not clear (a hung Tally: "*" at it); Tally busy at it; the company open at it
    for lbl, kw, extra in (("its last beat 150 s old", {"since_min": 40, "at_s": 150}, None), ("a hung Tally at its last beat", {"since_min": 40, "busy_min": 0}, None),
                           ("Tally busy at its last beat", {"since_min": 40}, {"tallyState": "busy", "tally": True}), ("the company open at its last beat", {"since_min": 40, "open_min": 0}, None)):
        first_beat(**kw)
        if extra: dorig["info"]["bridges"][ORIG].update(extra)
        c, r = take()
        ok(not r.get("handover") and not r.get("job") and not need("ph1") and row("ph1")["device_id"] == "d-orig", "(review item 1/4) %s: watching, never moved, nothing asked (%s)" % (lbl, r))
    # (review item 1) the first bridge holding the company's lease (unexpired): never
    F.T.setdefault("tally_company_lease", []).append({"book_id": "bk-2515", "firm_id": FIRM, "holder": ORIG, "device_id": "d-orig", "until": "2099-01-01T00:00:00Z", "released_at": None, "purpose": "post"})
    first_beat(40); c, r = take()
    ok(not r.get("handover") and not r.get("job") and row("ph1")["device_id"] == "d-orig", "(review item 1) the first bridge holds the company's lease: never (%s)" % r)
    F.T["tally_company_lease"][-1]["until"] = "2020-01-01T00:00:00Z"
    first_beat(40); c, r = take()
    ok((r.get("handover") or {}).get("id") == "ph1", "its lease run out: asked at once (%s)" % r)
    # a beat older than the moment the posting became waiting: not heard since: watching
    first_beat(40, at_s=60); row("ph1")["updated_at"] = ago(0.5); c, r = take()
    ok(not r.get("handover") and not r.get("job"), "(review item 1) no beat since the posting became waiting: watching (%s)" % r)
    row("ph1")["updated_at"] = ago(40)
    first_beat(40, version="2.5.14"); c, r = take()
    ok(not r.get("handover"), "(L1) a first bridge before 2.5.15 (it never hears \"moved\"): never (%s)" % r)
    first_beat(40, open_min=35)
    # next-any-computer: the owner's click only when a separate copy is detected: this computer's Tally reads the company
    # from another folder of the same network server (a backup or a copy)
    F.PLACE[("d-2515", ME["id"])] = {"loc": "f-new", "folder": "\\\\SRV-MADEUP\\Backup2025\\Data"}
    c, r = call({"kind": "beat", "version": "2.5.33", "bridge": ME33, "tally": True, "open": ["ZZ HERON CO"], "ports": [{"port": 9000, "ok": True, "state": "open", "reason": "open"}],
                 "companies": [{"name": "ZZ HERON CO", "open": True, "guid": GH, "altvchid": 600}]})
    w33 = dnew["info"]["bridges"][ME["id"]].get("watch") or {}
    ok(c == 200 and w33.get("since") and (w33.get("alt") or {}).get(GH) == 600 and (w33.get("open") or {}).get("*", "") < (w33.get("open") or {}).get("g:" + GH, ""), "the beat keeps its watch: the company's counter by GUID, a clear answer (%s)" % w33)
    nd = need("ph1")
    ok(nd.get("why") == ["place"] and "separate copy" in row("ph1")["message"] and "PC-MADEUP" not in row("ph1")["message"] and "SRV-MADEUP" not in row("ph1")["message"],
       "(next-any-computer) a separate copy detected (another folder of the same server): the owner asked, nothing named (%s; %s)" % (nd, row("ph1")["message"][:140]))
    c, r = as_user("tok-staff-h", {"kind": "handover_ok", "id": "ph1", "client": "c1", "at": nd.get("at")})
    ok(c == 403 and not (row("ph1").get("timing") or {}).get("handoverOk"), "staff: refused, nothing kept (%s %s)" % (c, r))
    c, r = owner_ok("ph1", at="2026-12-01T00:00:00.000Z")
    ok(c == 409 and not (row("ph1").get("timing") or {}).get("handoverOk"), "(re-review 1) the owner's click for another ask (not the one asked now): refused, nothing kept (%s %s)" % (c, r))
    c, r = owner_ok("ph1")
    hk = (row("ph1").get("timing") or {}).get("handoverOk") or {}
    ok(c == 200 and hk.get("by") == "u-owner-h" and hk.get("at") and hk.get("bridge") == ME["id"] and hk.get("why") == ["place"] and hk.get("needAt") == nd.get("at"), "the owner's word kept: who, when, for that bridge and that ask (%s %s; %s)" % (c, r, hk))
    k_calls = len(F.CALLS)
    first_beat(40, open_min=35); c, r = take()
    ho = r.get("handover") or {}; pr = ho.get("proof") or {}
    pres = {e["id"]: e for e in pr.get("present", [])}
    ok(c == 200 and not r.get("job") and ho.get("id") == "ph1" and ho.get("guid") == GH and pres.get("h1", {}).get("masterId") == "101" and pres.get("h2", {}).get("guid") == GH + "-000000c8"
       and "h3" not in pres and set(pr.get("dates", [])) == {"20261201", "20261202"}, "asked to prove the books: the posted entries with their Tally id or GUID (%s)" % ho)
    ok(row("ph1")["device_id"] == "d-orig" and row("ph1")["taken_by"] == ORIG and row("ph1")["status"] == "waiting", "asking moves nothing")
    F.PLACE[("d-2515", ME["id"])] = UNC   # (back to the same network folder as the first computer)
    def hdo(found, looked=("20261201", "20261202"), jid="ph1", same=True):
        if dorig["info"]["bridges"][ORIG].get("watch"): dorig["info"]["bridges"][ORIG]["at"] = ago(0)
        return call({"kind": "handover_take", "version": "2.5.33", "bridge": ME33, "id": jid, "found": found, "looked": list(looked), "same": same})
    c, r = hdo([{"id": "h1", "masterId": "101", "guid": "x"}, {"id": "h2", "guid": GH + "-000000c8", "masterId": "200"}], looked=("20261201",))
    ok(c == 200 and r.get("ok") is False and r.get("why") == "unable" and row("ph1")["device_id"] == "d-orig", "a date not looked at: nothing decided (%s)" % r)
    ok(((row("ph1").get("timing") or {}).get("handoverMiss") or {}).get(ME["id"], "") > ago(0), "(M1) 'unable' kept on the posting too, for a while (%s)" % (row("ph1").get("timing") or {}).get("handoverMiss"))
    c, r = hdo([{"id": "h1", "masterId": "777"}, {"id": "h2", "guid": GH + "-000000c8"}], same=False)
    ok(c == 200 and r.get("why") == "notsame" and row("ph1")["device_id"] == "d-orig" and row("ph1")["taken_by"] == ORIG and row("ph1")["message"].startswith("Not posted yet: another computer of the firm has ZZ HERON CO open, but not the same set of books"),
       "the same GUID, another copy (a posted entry with another Tally id): refused, in words, nothing moved (%s; %s)" % (r, row("ph1")["message"][:90]))
    ok("PC-MADEUP" not in row("ph1")["message"] and "madeup" not in row("ph1")["message"].lower(), "the words name no computer and no Windows user")
    c, r = hdo([{"id": "h1", "masterId": " 101"}, {"id": "h2", "guid": GH.upper() + "-000000C8"}])
    j_ = row("ph1"); hh = (r.get("job") or {}).get("handover") or {}
    ok(c == 200 and r.get("ok") is True and (r.get("job") or {}).get("id") == "ph1" and hh.get("send") == ["h3"] and {x["id"] for x in hh.get("keep", [])} == {"h1", "h2"} and (r.get("job") or {}).get("guid") == GH,
       "the same books: handed over; only h3 (never sent) to send, h1 and h2 kept as they are (%s)" % r)
    ok(j_["device_id"] == "d-2515" and j_["taken_by"] == ME["id"] and j_["target_bridge"] == ME["id"] and j_["status"] == "taken" and j_["message"].startswith("Moved to another computer of the firm")
       and ((j_.get("timing") or {}).get("handedOver") or {}).get("owner", {}).get("by") == "u-owner-h" and not (j_.get("timing") or {}).get("handoverNeed"), "the posting is this bridge's now, said plainly, the owner's word kept with the move (%s)" % j_["message"][:100])
    ok(not any(m_ == "POST" and p_.endswith("/rpc/tally_link_place_check") for m_, p_ in F.CALLS[k_calls:]), "(re-review 6) the place check never called by the take-over (it writes the places)")
    ok(not any(m_ in ("POST", "PATCH") and (p_.endswith("/tally_link_places") or p_.endswith("/tally_links")) for m_, p_ in F.CALLS[k_calls:]), "(re-review 6) nothing written to the places or the link")
    c, r = hdo([{"id": "h1", "masterId": "101"}, {"id": "h2", "guid": GH + "-000000c8"}])
    ok(r.get("ok") is False, "taken over once only (%s)" % r)
    def as_orig(b):
        rq = urllib.request.Request("http://127.0.0.1:8000/", data=json.dumps(b).encode(), headers={"Content-Type": "application/json", "x-fincom-device": KEY2})
        try: rr = urllib.request.urlopen(rq, timeout=60); return rr.status, json.loads(rr.read())
        except urllib.error.HTTPError as e: return e.code, json.loads(e.read() or b"{}")
    OB = {"id": ORIG, "computer": "PC-MADEUP-2", "user": "PC-MADEUP-2\\madeup", "mode": "main", "runMode": "user", "version": "2.5.21", "port": 9101}
    c, r = as_orig({"kind": "post_ok", "version": "2.5.21", "bridge": OB, "id": "ph1"})
    ok(c == 200 and r.get("post") is False and r.get("stop") == "gone" and "moved to another computer of the firm" in str(r.get("error")), "the first computer back: post_ok says it moved, nothing sent (%s)" % r)
    n0 = patches()
    c, r = as_orig({"kind": "posts_update", "version": "2.5.21", "bridge": OB, "id": "ph1", "status": "running", "done": 1, "seq": 9, "message": "Posting", "results": [{"id": "h3", "ok": False, "message": "made up"}], "items": []})
    ok(c == 200 and r.get("gone") is True and r.get("moved") is True and patches() == n0 and row("ph1")["taken_by"] == ME["id"], "its report: told it moved, nothing written (%s)" % r)
    c, r = as_orig({"kind": "posts_take", "version": "2.5.21", "bridge": OB})
    ok(c == 200 and not r.get("job"), "and it is never handed the posting again (%s)" % r)
    c, r = call({"kind": "posts_update", "version": "2.5.33", "bridge": ME33, "id": "ph1", "status": "running", "done": 3, "seq": 1, "message": "Posting", "reqs": [], "secondsTotal": 0.2,
                 "results": [{"id": "h1", "ok": True, "byReply": True, "state": "posted", "vchId": "101"}, {"id": "h2", "ok": True, "byReply": True, "state": "posted"}, {"id": "h3", "ok": True, "byReply": True, "state": "posted", "vchId": "103"}],
                 "items": [{"id": "h1", "state": "posted"}, {"id": "h2", "state": "posted"}, {"id": "h3", "state": "posted"}]})
    ok(c == 200 and (row("ph1").get("timing") or {}).get("handedOver") and len(row("ph1")["results"]) == 3, "the new computer's report: the move kept with the timing (%s)" % row("ph1").get("timing"))
    # one case at a time (each posting settled before the next); the first computer away on end
    def one(jid, **kw):
        for j_ in F.T["tally_post_jobs"]:
            if j_["id"] in ("ph2", "ph3") or (j_["id"][:2] in ("pb", "pr") and j_["status"] == "waiting"): j_["status"] = "done"
        F.T["tally_post_jobs"].append(hjob(jid, **kw)); first_beat(40, open_min=35)
        return take()
    # an older copy: its Tally counter behind the one the first computer's own beats last said (re-review 7c: not the
    # computer's last beat, which says 999999 here); refused in words
    F.T["tally_post_jobs"].append(hjob("ph2")); first_beat(40, open_min=35, alt=700)
    c, r = take()
    ok(not r.get("handover") and row("ph2")["device_id"] == "d-orig" and "older copy" in row("ph2")["message"], "an older copy (behind its own bridge's counter): never asked, said (%s; %s)" % (row("ph2")["message"][:120], r))
    row("ph2")["status"] = "done"
    F.T["tally_post_jobs"].append(hjob("ph3", results=[{"id": "h1", "ok": True, "byReply": True, "state": "posted"}], items=[{"id": "h1", "state": "posted"}, {"id": "h2", "state": "waiting"}, {"id": "h3", "state": "waiting"}],
                                      timing={"handoverOk": {"by": "u-owner-h", "at": ago(1), "bridge": ME["id"], "why": ["place"]}}))
    first_beat(40, open_min=35, alt=500); c, r = take()
    j3 = row("ph3"); h3 = (r.get("job") or {}).get("handover") or {}
    ok((r.get("job") or {}).get("id") == "ph3" and sorted(h3.get("send") or []) == ["h2", "h3"] and {x["id"] for x in h3.get("keep", [])} == {"h1"} and j3["device_id"] == "d-2515" and j3["taken_by"] == ME["id"]
       and j3["status"] == "taken" and j3["message"].startswith("Taken by another computer of the firm") and ((j3.get("timing") or {}).get("handedOver") or {}).get("taken") is True
       and ((j3.get("timing") or {}).get("handedOver") or {}).get("from", {}).get("device") == "d-orig", "(next-any-computer) nothing to prove the books with: taken at once as this bridge's posting, only what was never sent (%s; %s)" % (h3, j3["message"][:90]))
    c, r = take()
    ok(not (r.get("job") or {}).get("id") == "ph3", "taken once only (%s)" % r)
    # (re-review 1) its start refused there (posting switched off): never put back to the computer it came from (its own
    # record never looks in Tally); held from this bridge, nothing stored failed, not handed to it meanwhile
    ok(((j3.get("timing") or {}).get("handedOver") or {}).get("plain") == [ORIG], "(re-review 1) the first computer kept as a plain holder (%s)" % (j3.get("timing") or {}).get("handedOver"))
    c, r = call({"kind": "posts_update", "version": "2.5.33", "bridge": ME33, "id": "ph3", "status": "failed", "done": 0, "message": "The Tally computer could not start this posting: Posting to Tally is switched off (made up).", "results": []})
    j3 = row("ph3")
    ok(c == 200 and r.get("held") is True and j3["status"] == "waiting" and j3["device_id"] == "d-2515" and j3["taken_by"] == ME["id"] and len(j3["results"]) == 1
       and ((j3.get("timing") or {}).get("handedOver") or {}).get("refused", {}).get("bridge") == ME["id"] and ((j3.get("timing") or {}).get("handoverMiss") or {}).get(ME["id"]),
       "(re-review 1) a start refused there: held from that bridge, never back to the first computer, nothing stored failed (%s %s; %s)" % (c, r, j3.get("timing")))
    c, r = take()
    ok(not (r.get("job") or {}).get("id") == "ph3" and row("ph3")["status"] == "waiting", "and not handed to that bridge meanwhile (no taken/waiting loop) (%s)" % r)
    # (third review, item 1) only that posting is skipped: the bridge's other posting goes through meanwhile
    F.T["tally_post_jobs"].append(job("pk1", "waiting", created_at="2026-12-31T00:00:00Z"))
    c, r = take()
    ok((r.get("job") or {}).get("id") == "pk1" and row("ph3")["status"] == "waiting", "(third review 1) one posting held from the bridge: its other posting still handed out (%s)" % (r.get("job") or {}).get("id"))
    row("pk1")["status"] = "done"
    F.NO_TAKE_SKIP[0] = True
    F.T["tally_post_jobs"].append(job("pk2", "waiting", created_at="2026-12-31T00:00:01Z"))
    c, r = take()
    ok(not r.get("job") and r.get("held") == "ph3" and row("pk2")["status"] == "waiting", "(third review 1) a cloud without 242: none of its postings this time, as before (%s)" % r)
    F.NO_TAKE_SKIP[0] = False; row("pk2")["status"] = "done"
    c, r = as_orig({"kind": "posts_take", "version": "2.5.21", "bridge": OB})
    ok(not (r.get("job") or {}).get("id") == "ph3", "nor to the first computer (%s)" % r)
    # a posting moved once before with nothing to prove: never moved again without the proof
    j3.update({"device_id": "d-orig", "taken_by": ORIG, "target_bridge": ORIG})
    j3["timing"] = {"handedOver": {"at": ago(60), "taken": True}}; j3["timing"].pop("handoverMiss", None)
    time.sleep(1.1); first_beat(40, open_min=35, alt=500)
    c, r = take()
    ok(not (r.get("job") or {}).get("id") == "ph3" and row("ph3")["device_id"] == "d-orig" and "cannot prove" in row("ph3")["message"] and need("ph3").get("why") == ["place"],
       "moved once before, nothing to prove (no entry of it nor of the book): not moved, the owner asked (%s)" % row("ph3")["message"][:120])
    # (review of 8880c3ee6, B2; re-review 3, 4) the place: a recent copy or a restored backup holds every entry posted
    # before it was made
    F.T["tally_links"][-1]["data_loc"] = "f-elsewhere"
    c, r = one("pb1")
    ok((r.get("handover") or {}).get("id") == "pb1" and row("pb1")["device_id"] == "d-orig" and not need("pb1"),
       "(next-any-computer) the same network folder, place check false (a second computer's location names it): asked to prove at once (%s)" % r)
    F.T["tally_links"][-1]["data_loc"] = "f-orig"
    F.T.setdefault("tally_link_places", []).append({"firm_id": FIRM, "book_id": "bk-2515", "data_loc": "f-new", "state": "not_used", "data_folder": UNC["folder"]})
    c, r = one("pb2")
    ok(not r.get("handover") and row("pb2")["device_id"] == "d-orig" and "not the books" in row("pb2")["message"] and not need("pb2"), "a place the owner said is not the books (not_used): refused (%s; %s)" % (r, row("pb2")["message"][:140]))
    F.T["tally_link_places"][-1]["state"] = "chosen"
    c, r = one("pb3")
    ok((r.get("handover") or {}).get("id") == "pb3" and not need("pb3"), "(next-any-computer) the same network folder, place check true: asked to prove at once (%s)" % r)
    F.PLACE[("d-2515", ME["id"])] = {"loc": "f-new", "folder": "C:\\TallyPrime\\Data"}
    c, r = one("pb4")
    ok(not r.get("handover") and need("pb4").get("why") == ["place"] and need("pb4").get("loc") == "f-new", "(re-review 2) a place not known the same (a drive letter here, a network folder there): the first move there needs the owner's click (%s)" % need("pb4"))
    c, r = owner_ok("pb4")
    pl_ = next(x for x in F.T["tally_link_places"] if x.get("data_loc") == "f-new")
    ok(c == 200 and pl_.get("handover_ok_at") and pl_.get("handover_ok_by") == "u-owner-h", "(re-review 2) the owner's word kept with that place (%s)" % pl_)
    first_beat(40, open_min=35); c, r = take()
    ok((r.get("handover") or {}).get("id") == "pb4", "then asked to prove the books (%s)" % r)
    c, r = hdo([{"id": "h1", "masterId": "101"}], looked=("20261201",), jid="pb4")
    ok(r.get("ok") is True and row("pb4")["device_id"] == "d-2515" and ((row("pb4").get("timing") or {}).get("handedOver") or {}).get("owner", {}).get("by") == "u-owner-h" and not need("pb4"),
       "handed over once proven in Tally, the owner's word kept with the move (%s)" % row("pb4").get("timing"))
    c, r = one("pb7")
    ok((r.get("handover") or {}).get("id") == "pb7" and not need("pb7"), "(re-review 2) the same place again: asked to prove at once, no click (%s)" % r)
    # a separate copy detected: only with the owner's word, and still proven in Tally first
    F.PLACE[("d-2515", ME["id"])] = {"loc": "f-new", "folder": "\\\\SRV-MADEUP\\Backup2025\\Data"}
    c, r = one("pb6")
    ok(not r.get("handover") and need("pb6").get("why") == ["place"] and "separate copy" in row("pb6")["message"], "a separate copy detected: the owner asked on the Post page (%s; %s)" % (need("pb6"), row("pb6")["message"][:140]))
    c, r = owner_ok("pb6")
    first_beat(40, open_min=35); c, r = take()
    ok((r.get("handover") or {}).get("id") == "pb6", "then (still proven in Tally first) asked to prove the books (%s)" % r)
    c, r = hdo([{"id": "h1", "masterId": "101"}], looked=("20261201",), jid="pb6")
    ok(r.get("ok") is True and ((row("pb6").get("timing") or {}).get("handedOver") or {}).get("owner", {}).get("by") == "u-owner-h" and not need("pb6"),
       "handed over; the owner's word kept with the move (%s)" % row("pb6").get("timing"))
    # B1 with the owner: a silent first computer: asked; the owner's word; then asked to prove
    F.PLACE[("d-2515", ME["id"])] = UNC
    c, r = one("pb5"); dorig["info"]["bridges"][ORIG] = {"at": "2026-12-01T00:00:00Z", "version": "2.5.21"}
    c, r = take()
    ok(not r.get("handover") and need("pb5").get("why") == ["silent"], "(review item 1) silent, the same folder: the owner asked, no move (%s)" % row("pb5").get("timing"))
    c, r = owner_ok("pb5"); c, r = take()
    ok((r.get("handover") or {}).get("id") == "pb5", "one click: asked to prove the books (%s)" % r)
    # (M1) this computer refuses by itself (its own record of the posting, the company open under another name): kept on
    # the posting, not offered again
    c, r = call({"kind": "handover_take", "version": "2.5.33", "bridge": ME33, "id": "pb5", "same": False, "local": True, "why": "local"})
    ok(c == 200 and r.get("ok") is False and ((row("pb5").get("timing") or {}).get("handoverMiss") or {}).get(ME["id"]) and row("pb5")["device_id"] == "d-orig", "a refusal of its own: kept on the posting (%s)" % row("pb5").get("timing"))
    c, r = take()
    ok(not r.get("handover"), "and the same posting is not offered again (%s)" % r)
    print("== 16. (next-handover, re-review 1 and 2) the owner's word never outlives its stall; the first bridge takes a posting idle 30 minutes again")
    # 1: the word older than 2 hours: asked afresh (a new time), the old word dropped (next-any-computer: the owner is
    # asked only for a separate copy detected)
    F.PLACE[("d-2515", ME["id"])] = {"loc": "f-new", "folder": "\\\\SRV-MADEUP\\Backup2025\\Data"}
    c, r = one("pr1", timing={"handoverNeed": {"at": ago(200), "bridge": ME["id"], "why": ["silent", "place"]}, "handoverOk": {"by": "u-owner-h", "at": ago(130), "bridge": ME["id"], "why": ["silent", "place"], "needAt": ago(200)}})
    dorig["info"]["bridges"][ORIG] = {"at": "2026-12-01T00:00:00Z", "version": "2.5.21"}
    c, r = take()
    ok(not r.get("handover") and need("pr1").get("at", "") > ago(1) and not (row("pr1").get("timing") or {}).get("handoverOk"), "the owner's word of 130 minutes ago: not used, asked afresh (%s)" % row("pr1").get("timing"))
    # the first bridge took the posting again after the word (taken_at later): a later stall asks again, and the old ask is not answered
    old_at = need("pr1").get("at")
    c, r = owner_ok("pr1"); ok(c == 200, "(the owner's word for the current ask: %s %s)" % (c, r))
    row("pr1")["taken_at"] = time.strftime("%Y-%m-%dT%H:%M:%S.000Z", time.gmtime(time.time() + 1))
    time.sleep(1.2)
    c, r = take()
    ok(not r.get("handover") and need("pr1").get("at", "") > old_at and not (row("pr1").get("timing") or {}).get("handoverOk"), "taken again since the word: the word not used, asked afresh (%s)" % row("pr1").get("timing"))
    row("pr1")["timing"]["handoverNeed"]["at"] = ago(5); row("pr1")["taken_at"] = ago(1)
    c, r = owner_ok("pr1")
    ok(c == 409 and not (row("pr1").get("timing") or {}).get("handoverOk"), "an ask from before the posting was last taken: the click refused (%s %s)" % (c, r))
    # the first bridge reports on the posting (it is back): the ask and the word dropped
    row("pr1")["timing"] = {"handoverNeed": {"at": ago(1), "bridge": ME["id"], "why": ["silent"]}, "handoverOk": {"by": "u-owner-h", "at": ago(0), "bridge": ME["id"], "why": ["silent"]}, "pauses": 1}
    c, r = as_orig({"kind": "posts_update", "version": "2.5.21", "bridge": OB, "id": "pr1", "status": "taken", "done": 0, "seq": 3, "message": "Waiting for Tally (made up)", "results": [], "items": []})
    tm = row("pr1").get("timing") or {}
    ok(c == 200 and not tm.get("handoverNeed") and not tm.get("handoverOk") and tm.get("pauses") == 1, "the first bridge's report: the owner's ask and word dropped, the rest kept (%s %s; %s)" % (c, r, tm))
    # (final review, item 1) the same ask still live: its time kept whatever the words became (migration 174's 4a writes
    # "Still waiting after 6 hours ..." every minute once it waited 6 hours: left as they are, the two never take turns);
    # other words: the ask's words written back, its time kept; the owner's click for that time still taken
    c, r = one("pr4"); dorig["info"]["bridges"][ORIG] = {"at": "2026-12-01T00:00:00Z", "version": "2.5.21"}
    c, r = take()
    a0 = need("pr4").get("at"); w0 = row("pr4")["message"]
    ok(a0 and w0.startswith("Waiting: another computer of the firm"), "(item 1) asked (%s; %s)" % (need("pr4"), w0[:80]))
    SIX = "Still waiting after 6 hours (since 17-Dec-2026 01:00 IST) for the FinCom Bridge that started it, which started it (it is never posted from another computer). Open ZZ HERON CO in Tally there."
    row("pr4")["message"] = SIX; v0 = row("pr4")["row_version"]
    time.sleep(1.1); c, r = take(); c, r = take()
    ok(need("pr4").get("at") == a0 and row("pr4")["message"] == SIX and row("pr4")["row_version"] == v0, "(item 1) the 6-hour words: the ask's time kept, nothing written (%s; v%s/%s)" % (need("pr4"), v0, row("pr4")["row_version"]))
    row("pr4")["message"] = "Waiting for Tally (made up)"
    c, r = take()
    ok(need("pr4").get("at") == a0 and row("pr4")["message"] == w0, "(item 1) other words: the ask's words written back, its time kept (%s; %s)" % (need("pr4"), row("pr4")["message"][:60]))
    c, r = owner_ok("pr4", at=a0)
    ok(c == 200 and ((row("pr4").get("timing") or {}).get("handoverOk") or {}).get("needAt") == a0, "(item 1) the owner's click for the ask shown: taken (%s %s)" % (c, r))
    F.PLACE[("d-2515", ME["id"])] = UNC
    # 2: post_ok refuses the first bridge a posting waiting for it, unchanged 30 minutes: it takes it again first
    for j_ in F.T["tally_post_jobs"]:
        if j_["id"][:2] in ("pb", "pr") and j_["status"] in ("waiting", "taken"): j_["status"] = "done"
    F.T["tally_post_jobs"].append(hjob("pr2")); F.T["tally_post_jobs"].append(hjob("pr3", updated_at=ago(5)))
    c, r = as_orig({"kind": "post_ok", "version": "2.5.21", "bridge": OB, "id": "pr2"})
    ok(c == 200 and r.get("post") is False and "takes it from the queue again" in str(r.get("error")), "waiting 40 minutes: post false, take it again first (%s)" % r)
    c, r = as_orig({"kind": "post_ok", "version": "2.5.21", "bridge": OB, "id": "pr3"})
    ok(c == 200 and r.get("post") is True, "waiting 5 minutes (put back a moment ago): post true, as before (%s)" % r)
    v0 = row("pr2")["row_version"]
    c, r = as_orig({"kind": "posts_update", "version": "2.5.21", "bridge": OB, "id": "pr2", "status": "taken", "done": 2, "seq": 4,
                    "message": "Stopped by FinCom before part 1 of 1 was sent: " + str(r.get("error") or "This posting waited in FinCom's queue for 30 minutes or more, so this FinCom Bridge takes it from the queue again before it sends any more of it; nothing more is sent until then."),
                    "results": [{"id": "h1", "ok": True, "byReply": True, "state": "posted", "vchId": "101"}, {"id": "h2", "ok": True, "byReply": True, "state": "posted"}],
                    "items": [{"id": "h1", "state": "posted"}, {"id": "h2", "state": "posted"}, {"id": "h3", "state": "waiting"}]})
    j_ = row("pr2")
    ok(c == 200 and j_["status"] == "waiting" and j_["taken_by"] == ORIG and j_["device_id"] == "d-orig" and j_["row_version"] > v0 and j_["updated_at"] > ago(1),
       "its stopped report: kept waiting for it, its version moved on, not idle any more (%s %s; v%s)" % (c, r, j_["row_version"]))
    first_beat(40, open_min=35)
    F.SERVES[("d-orig", ORIG)] = True   # (next-any-computer: it reported a moment ago, its Tally has the company open)
    c, r = take()
    ok(not r.get("handover") or r["handover"].get("id") != "pr2", "its own bridge serving the company: no take-over offered for it (%s)" % r)
    F.SERVES.pop(("d-orig", ORIG))
    c, r = as_orig({"kind": "posts_take", "version": "2.5.21", "bridge": OB})
    ok(c == 200 and (r.get("job") or {}).get("id") == "pr2" and row("pr2")["status"] == "taken", "and the first bridge takes it again (%s)" % (r.get("job") or {}).get("id"))
    # (final review, item 4) the same stopped report, late, after the bridge took it again: put back to waiting for that
    # bridge (not left taken until the 2-hour requeue)
    c, r = as_orig({"kind": "posts_update", "version": "2.5.21", "bridge": OB, "id": "pr2", "status": "taken", "done": 2, "seq": 4,
                    "message": "Stopped by FinCom before part 1 of 1 was sent: This posting waited in FinCom's queue for 30 minutes or more, so this FinCom Bridge takes it from the queue again before it sends any more of it; nothing more is sent until then.",
                    "results": [{"id": "h1", "ok": True, "byReply": True, "state": "posted", "vchId": "101"}, {"id": "h2", "ok": True, "byReply": True, "state": "posted"}],
                    "items": [{"id": "h1", "state": "posted"}, {"id": "h2", "state": "posted"}, {"id": "h3", "state": "waiting"}]})
    j_ = row("pr2")
    ok(c == 200 and j_["status"] == "waiting" and j_["taken_by"] == ORIG and j_["device_id"] == "d-orig" and "takes it from the queue again" in j_["message"],
       "(item 4) the late retake report on the posting taken again: waiting for the same bridge (%s %s; %s %s)" % (c, r, j_["status"], j_["message"][:80]))
    c, r = as_orig({"kind": "posts_take", "version": "2.5.21", "bridge": OB})
    ok(c == 200 and (r.get("job") or {}).get("id") == "pr2" and row("pr2")["status"] == "taken", "(item 4) and taken by it again at once (%s)" % (r.get("job") or {}).get("id"))
    # another bridge's late report of the kind on a posting taken: not put back
    row("pr2")["taken_by"] = OTHER
    c, r = as_orig({"kind": "posts_update", "version": "2.5.21", "bridge": OB, "id": "pr2", "status": "taken", "done": 2, "seq": 4,
                    "message": "Stopped by FinCom before part 1 of 1 was sent: This posting waited in FinCom's queue for 30 minutes or more, so this FinCom Bridge takes it from the queue again before it sends any more of it; nothing more is sent until then.",
                    "results": [], "items": []})
    ok(row("pr2")["status"] == "taken" and row("pr2")["taken_by"] == OTHER, "(item 4) not its bridge: never put back by it (%s %s; %s)" % (c, r, row("pr2")["status"]))
    row("pr2")["taken_by"] = ORIG
    print("== 17. (review of next-any-computer) item 2: a proof from the book; item 3: a lost answer; item 6: no starving")
    def fresh(jid, **kw):
        for j_ in F.T["tally_post_jobs"]:
            if j_.get("device_id") == "d-orig" and j_["status"] in ("waiting", "taken"): j_["status"] = "done"
        F.T["tally_post_jobs"].append(hjob(jid, **dict({"results": [], "items": [{"id": x, "state": "waiting"} for x in ("h1", "h2", "h3")]}, **kw)))
        first_beat(40)
    F.PLACE[("d-2515", ME["id"])] = {"loc": "f-new", "folder": "C:\\TallyPrime\\Data"}   # a drive letter here, a network folder there: not known the same
    BK = [{"book_id": "bk-2515", "firm_id": FIRM, "fincom_id": "fq%d" % i, "guid": GH + "-0000000%d" % i, "day": "2026-12-1%d" % i, "narration": "made up | TDSDesk:fq%d" % i,
           "alter_id": 900 + i, "deleted_at": None, "cancelled": False, "optional": False} for i in (1, 2)]
    F.T["tally_vouchers"].extend(BK)
    fresh("pa1"); c, r = take()
    pr_ = (r.get("handover") or {}).get("proof") or {}
    ok((r.get("handover") or {}).get("id") == "pa1" and not r.get("job") and {e["id"] for e in pr_.get("present", [])} == {"book-fq1", "book-fq2"} and row("pa1")["device_id"] == "d-orig",
       "(review item 2) the place not known the same, nothing of the posting posted: proven with the book's own FinCom vouchers, nothing moved yet (%s)" % r)
    c, r = hdo([{"id": "book-fq1", "guid": "g-x"}, {"id": "book-fq2", "guid": GH + "-00000002"}], looked=pr_.get("dates", []), jid="pa1")
    ok(r.get("ok") is False and r.get("why") == "notsame" and row("pa1")["device_id"] == "d-orig", "(review item 2) a book voucher with another GUID there: a separate copy, not moved (%s)" % r)
    row("pa1")["timing"] = {}
    first_beat(40); c, r = take()
    ok({e["id"] for e in (((r.get("handover") or {}).get("proof") or {}).get("present") or [])} == {"book-fq1", "book-fq2"}, "(asked again: %s)" % r)
    # (re-review 2, minor) a newer FinCom voucher read in between: the take is judged against the set asked
    F.T["tally_vouchers"].append(dict(BK[0], fincom_id="fq9", guid=GH + "-00000009", day="2026-12-19", narration="TDSDesk:fq9", alter_id=999)); BK.append(F.T["tally_vouchers"][-1])
    c, r = hdo([{"id": "book-fq1", "guid": GH + "-00000001"}, {"id": "book-fq2", "guid": (GH + "-00000002").upper()}], looked=pr_.get("dates", []), jid="pa1")
    ok(r.get("ok") is True and sorted(((r.get("job") or {}).get("handover") or {}).get("send") or []) == ["h1", "h2", "h3"] and row("pa1")["device_id"] == "d-2515",
       "(review item 2) the book's vouchers found with their GUIDs: handed over (%s)" % r)
    F.T["tally_vouchers"] = [v for v in F.T["tally_vouchers"] if v not in BK]
    fresh("pa2"); c, r = take()
    ok(not r.get("handover") and not r.get("job") and row("pa2")["device_id"] == "d-orig" and need("pa2").get("why") == ["place"] and "cannot prove" in row("pa2")["message"],
       "(review item 2) nothing can prove the books (not the same folder): never moved by itself, the owner asked (%s; %s)" % (need("pa2"), row("pa2")["message"][:120]))
    c, r = owner_ok("pa2"); first_beat(40); c, r = take()
    j2 = row("pa2"); ho2 = ((r.get("job") or {}).get("handover") or {})
    ok((r.get("job") or {}).get("id") == "pa2" and sorted(ho2.get("send") or []) == ["h1", "h2", "h3"] and j2["device_id"] == "d-2515" and j2["status"] == "taken" and j2.get("seq") is None
       and ((j2.get("timing") or {}).get("handedOver") or {}).get("owner", {}).get("by") == "u-owner-h", "(review item 2) the owner's word: taken as a take-over (%s)" % j2.get("timing"))
    # item 3: the answer lost; the requeue puts it back waiting for this bridge: handed out again as the take-over it is
    j2["status"] = "waiting"
    c, r = take()
    ho3 = ((r.get("job") or {}).get("handover") or {})
    ok((r.get("job") or {}).get("id") == "pa2" and sorted(ho3.get("send") or []) == ["h1", "h2", "h3"] and row("pa2")["status"] == "taken",
       "(review item 3) taken again after a lost answer: still the take-over (handover send), never an ordinary posting (%s)" % r.get("job", {}).get("handover"))
    j2["status"] = "waiting"
    c, r = take(dict(ME, version="2.5.32"), h=False)
    ok(not (r.get("job") or {}).get("id") == "pa2" and row("pa2")["status"] == "waiting", "(review item 3, re-review minor) a bridge that cannot read a take-over: left waiting, not offered (no loop) (%s)" % r)
    F.T["tally_post_jobs"].append(job("pk3", "waiting", created_at="2026-12-31T00:00:02Z"))
    c, r = take(dict(ME, version="2.5.32"), h=False)
    ok((r.get("job") or {}).get("id") == "pk3" and row("pa2")["status"] == "waiting", "(third review 1) that bridge's other posting still goes (%s)" % (r.get("job") or {}).get("id"))
    row("pk3")["status"] = "done"
    c, r = take()
    c, r = call({"kind": "posts_update", "version": "2.5.33", "bridge": ME33, "id": "pa2", "status": "running", "done": 0, "seq": 1, "message": "Posting", "results": [], "items": [{"id": "h1", "state": "waiting"}]})
    row("pa2")["status"] = "waiting"
    c, r = take()
    ok((r.get("job") or {}).get("id") == "pa2" and "handover" not in (r.get("job") or {}), "(review item 3) once it reported (its own record, which keeps the take-over): handed out as before (%s)" % list((r.get("job") or {}).keys()))
    row("pa2")["status"] = "done"
    # (re-review 1, the blocker) B gets the moved posting, starts sending and goes off the internet before its first report
    # (seq still null); the cron puts it back waiting; B, back, is handed it again as a take-over; its bridge refuses
    # ("already has its own record": the take-over's own record, which looks in Tally first): it carries on from that record
    # (a plain hand-out from now on); never back to the first computer, which would resend blind
    F.PLACE[("d-2515", ME["id"])] = UNC
    fresh("pa4"); c, r = take()
    ok((r.get("job") or {}).get("id") == "pa4" and ((r.get("job") or {}).get("handover") or {}).get("send"), "(re-review 1) moved at once to B (the same folder) (%s)" % r)
    row("pa4")["status"] = "waiting"   # (B silent before its first report: the cron's requeue)
    c, r = take()
    ok((r.get("job") or {}).get("id") == "pa4" and (r.get("job") or {}).get("handover"), "(re-review 1) B back: handed it again as a take-over (%s)" % r.get("job", {}).get("handover"))
    c, r = call({"kind": "posts_update", "version": "2.5.33", "bridge": ME33, "id": "pa4", "status": "failed", "done": 0, "results": [],
                 "message": "The Tally computer could not start this posting: This computer already has its own record of this posting; it is not taken over here."})
    j4 = row("pa4"); h4 = (j4.get("timing") or {}).get("handedOver") or {}
    ok(c == 200 and r.get("resume") is True and j4["status"] == "waiting" and j4["device_id"] == "d-2515" and j4["taken_by"] == ME["id"] and h4.get("started") is True and h4.get("from", {}).get("device") == "d-orig",
       "(re-review 1) its own record: kept with B, never back to the first computer (%s %s; %s %s)" % (c, r, j4["device_id"], h4))
    c, r = as_orig({"kind": "posts_take", "version": "2.5.21", "bridge": OB})
    ok(not (r.get("job") or {}).get("id") == "pa4", "(re-review 1) the first computer is not handed it (%s)" % r)
    c, r = take()
    ok((r.get("job") or {}).get("id") == "pa4" and "handover" not in (r.get("job") or {}), "(re-review 1) B handed it plainly: it resumes its own record (%s)" % list((r.get("job") or {}).keys()))
    ok(row("pa4")["status"] == "failed" or row("pa4")["status"] in ("taken",), "(never stored failed: %s)" % row("pa4")["status"])
    # the same refusal from a bridge whose record is the posting's own ordinary one (a plain holder): held, never plain
    row("pa4").update({"status": "taken", "seq": None}); row("pa4")["timing"]["handedOver"] = dict(h4, started=False, plain=[ME["id"]])
    c, r = call({"kind": "posts_update", "version": "2.5.33", "bridge": ME33, "id": "pa4", "status": "failed", "done": 0, "results": [],
                 "message": "The Tally computer could not start this posting: This computer already has its own record of this posting; it is not taken over here."})
    h4 = (row("pa4").get("timing") or {}).get("handedOver") or {}
    ok(r.get("held") is True and not h4.get("started") and h4.get("refused", {}).get("bridge") == ME["id"], "(re-review 1) a plain holder's own record: held, never handed plainly (%s %s)" % (r, h4))
    row("pa4")["status"] = "done"
    # (third review, item 2) a take-over moved to a bridge that cannot read it (its beat says before 2.5.33) and never
    # started: 30 minutes after the move any other computer may take it over (looking first), even while that bridge has the
    # company open; before that, not
    F.PLACE[("d-2515", ME["id"])] = UNC
    F.T["tally_post_jobs"].append(hjob("pi1", seq=None, timing={"handedOver": {"at": ago(10), "bridge": ORIG, "plain": [], "taken": True, "from": {"device": "d-x", "bridge": "go-eeee000001"}}}))
    first_beat(40); dorig["info"]["bridges"][ORIG].update({"tally": True, "tallyState": "open", "open": ["ZZ HERON CO"]}); F.SERVES[("d-orig", ORIG)] = True
    c, r = take()
    ok(not (r.get("handover") or {}).get("id") == "pi1" and not (r.get("job") or {}).get("id") == "pi1", "(third review 2) 10 minutes after the move: its bridge keeps it (%s)" % r)
    row("pi1")["timing"]["handedOver"]["at"] = ago(40)
    c, r = take()
    ok((r.get("handover") or {}).get("id") == "pi1" or (r.get("job") or {}).get("id") == "pi1", "(third review 2) 30 minutes on, that bridge unable to read it: another computer may take it over (%s)" % r)
    F.SERVES.pop(("d-orig", ORIG)); row("pi1")["status"] = "done"
    # item 6: twelve older postings refused to this bridge do not hide a newer one
    F.PLACE[("d-2515", ME["id"])] = UNC
    for i in range(12):
        F.T["tally_post_jobs"].append(hjob("pz%02d" % i, created_at="2026-12-01T00:00:%02dZ" % i, timing={"handoverMiss": {ME["id"]: "2099-01-01T00:00:00.000Z"}}))
    F.T["tally_post_jobs"].append(hjob("pa3", created_at="2026-12-02T00:00:00Z")); first_beat(40)
    c, r = take()
    ok((r.get("handover") or {}).get("id") == "pa3", "(review item 6) twelve older ones refused to it: the newer one still offered (%s)" % r)
    for j_ in F.T["tally_post_jobs"]:
        if j_["id"][:2] in ("pz", "pa") and j_["status"] == "waiting": j_["status"] = "done"
    print("== 11. key_check (2.5.16): read only, before the id is bound")
    call({"kind": "beat", "version": "2.5.15", "bridge": ME, "tally": True, "open": [], "companies": []})   # (an earlier bridge's beat recorded its Windows user)
    c, r = call({"kind": "key_check", "version": "2.5.16", "bridge": ME})
    ok(c == 200 and r == {"ok": True, "known": True}, "this computer's own bridge id: known (%s %s)" % (c, r))
    NEW = dict(ME, id="go-cccc002516")
    c, r = call({"kind": "key_check", "version": "2.5.16", "bridge": NEW})
    c2, r2 = call({"kind": "key_check", "version": "2.5.16", "bridge": NEW})
    ok(c == 200 and r == {"ok": True, "known": False} and r2 == {"ok": True, "known": False}
       and not any(x.get("bridge_id") == NEW["id"] for x in F.T.get("tally_bridge_ids", [])), "an id this key never held: not known, and not bound by asking")
    c, r = call({"kind": "key_check", "version": "2.5.16", "bridge": dict(ME, id="nope")})
    ok(c == 400, "not a bridge id: refused (%s)" % c)
    c, r = call({"kind": "key_check", "version": "2.5.16", "bridge": dict(ME, user="")})
    ok(c == 200 and r == {"ok": True, "known": False}, "no Windows user said: not known (%s %s)" % (c, r))
    dv = next(d for d in F.T["tally_devices"] if d.get("key_hash") == hashlib.sha256(KEY.encode()).hexdigest())
    saved = json.loads(json.dumps(dv.get("info") or {}))
    (dv.setdefault("info", {}).setdefault("bridges", {}).get(ME["id"]) or {}).pop("user", None)
    c, r = call({"kind": "key_check", "version": "2.5.16", "bridge": ME})
    ok(c == 200 and r == {"ok": True, "known": False}, "no Windows user ever recorded for that id: not known, connect again (%s %s)" % (c, r))
    dv["info"] = saved
    codes = [call({"kind": "key_check", "version": "2.5.16", "bridge": ME})[0] for _ in range(30)]
    ok(codes.count(429) >= 1 and codes[0] == 200, "at most 30 an hour for one key, then 429 (%s)" % codes[-3:])
finally:
    if PST: PST.stop()
    fn.terminate()
    try: fn.wait(10)
    except Exception: fn.kill()
if fails: print("".join(log[-40:]))
print("\n%s: %d" % ("FAILED" if fails else "ALL PASSED", len(fails)))
raise SystemExit(1 if fails else 0)
