"""python3 run_migration248.py - migration 248 (next-zero-exceptions, final review item 1): tally_post_take_for never hands
an older FinCom Bridge, nor a bridge reading a separate copy of the company, a posting whose entries need a newer bridge
(vouchers[].needs). On a throwaway PostgreSQL (pg_stand: nothing of a real database is touched) with the real chain of
migrations (post_queue_stand.py: 32 ... 174, then 184 ... 242), then 248 twice (idempotent). Made-up firm, logins,
computers and company only (post_queue_stand.py). Checked:
  1. the guard: 248 runs on 242's text and on its own (twice), and stops on any other four-argument text;
  2. a posting that needs 2.5.31, queued for bridge A whose beat says 2.5.30 (with the company open): A is handed nothing,
     the posting stays waiting and never taken (taken_by, taken_at, first_taken_at all empty: any bridge may take it later);
  3. A updated to 2.5.34: A takes it; a plain posting (no "needs") is taken by a 2.5.30 bridge as before;
  4. a bridge of the version reading another data place (a separate copy, the same GUID): handed nothing; reading the
     linked place: handed it;
  5. 142's pick-up (another computer's never-taken posting): an older bridge with the company open is never handed it,
     one of the version is;
  6. 185 (queued for no computer): an older bridge is never handed it;
  7. tally-ingest's move (needsTake: a never-taken posting moved to bridge B): B takes it at once (no posting left that no
     bridge can take: the final review's repro, needsback_pg.py, now ends taken);
  8. tally_post_needs_ok: versions as numbers (2.5.100 newer than 2.5.34), the newest need of the entries counts, a version
     not reported means no; service_role only."""
import os, sys, json, shutil, hashlib, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ.setdefault("PG_STAND_SOCKDIR", "/tmp")
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, DB, BA, BB, BK
M248 = os.path.join(PS.SQLDIR, "migration-248-post-take-needs.sql")
EXTRA = [os.path.join(PS.SQLDIR, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
  "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql", "migration-203-post-linked-guid.sql",
  "migration-219-post-copy-resend.sql", "migration-223-post-copy-resend-many.sql", "migration-228-post-old-ask.sql", "migration-242-post-take-skip.sql")]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
st = PS.Stand(int(os.environ.get("PG248_PORT") or 55748), extra=EXTRA, computers=("SRV9", "PC2")); db = st.db
VCH = lambda i, needs=None: dict({"id": i, "xml": '<VOUCHER VCHTYPE="Contra"><NARRATION>TDSDesk:%s | made up</NARRATION></VOUCHER>' % i}, **({"needs": needs} if needs is not None else {}))
n = [0]
def enqueue(vouchers, dev=DA, bridge=BA):
    n[0] += 1; jid = "00000001-0000-0000-0000-%012d" % (248000 + n[0])
    r = st.rpc(STAFF, "select tally_post_enqueue_to(%s::uuid, 'c1', %s::jsonb, null, null)::text" % (q(jid), q(json.dumps({"masters": [], "vouchers": vouchers}))))
    if not r.get("ok"): raise SystemExit("enqueue: %s" % r)
    db.sql("update tally_post_jobs set device_id = %s, target_bridge = %s where id = %s" % ("null" if dev is None else q(dev), "null" if bridge is None else q(bridge), q(jid)))
    return jid
row = lambda j: json.loads(db.one("select row_to_json(t)::text from (select status, device_id, target_bridge, taken_by, taken_at is not null as taken_at, first_taken_at is not null as first_taken from tally_post_jobs where id = %s) t" % q(j)))
take = lambda d, b: [x["id"] for x in db.rows("set role service_role; select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[]) t" % (q(d), q(b)))]
def beat(dev, user, bridge, version, open_=(CO,), folder=PS.FOLDER, computer=None):
    info = st.beat(user, bridge, list(open_), folder=folder, computer=computer or ("SRV9" if dev == DA else "PC2")); info["bridges"][bridge]["version"] = version; st.setbeat(dev, info)
done = lambda j: db.sql("update tally_post_jobs set status = 'done' where id = %s" % q(j))
try:
    # 1. the guard and twice
    r = st.psql_text(open(M248).read())
    ok(r.returncode == 0, "248 runs on 242's text (%s)" % r.stderr[-300:])
    src = db.one("select prosrc from pg_proc where oid = to_regprocedure('public.tally_post_take_for(uuid, text, boolean, uuid[])')")
    own = hashlib.md5(src.encode()).hexdigest()
    ok(("'%s'" % own) in open(M248).read(), "the guard names 248's own text (md5 of prosrc %s)" % own)
    r = st.psql_text(open(M248).read()); ok(r.returncode == 0, "and runs again on its own text (idempotent) (%s)" % r.stderr[-200:])
    db.sql("create or replace function public.tally_post_take_for(p_device uuid, p_bridge text, p_main boolean, p_skip uuid[]) returns setof public.tally_post_jobs language sql as $$ select * from tally_post_jobs where false $$")
    r = st.psql_text(open(M248).read()); ok(r.returncode != 0 and "neither 242" in r.stderr, "another four-argument text: stopped, not replaced")
    r = st.psql_text(open(os.path.join(PS.SQLDIR, "migration-242-post-take-skip.sql")).read().replace("if b is not null and b <> '488ea99b4c754e2cb6b185c8476076c5' then", "if false then"))
    r = st.psql_text(open(M248).read()); ok(r.returncode == 0, "(242's text put back, 248 again)")
    st.grants()
    # 2. older bridge with the company open: nothing, the posting never marked taken
    beat(DA, "made-up-a", BA, "2.5.30"); beat(DB, "made-up-b", BB, "2.5.30", open_=())
    j1 = enqueue([VCH("e1", "2.5.31"), VCH("e2")])
    ok(take(DA, BA) == [] and row(j1) == {"status": "waiting", "device_id": DA, "target_bridge": BA, "taken_by": None, "taken_at": False, "first_taken": False},
       "2. A (2.5.30, the company open): handed nothing; the posting waits, never taken (%s)" % row(j1))
    # 3. A updated: takes it; a plain posting to an old bridge as before
    beat(DA, "made-up-a", BA, "2.5.34")
    ok(take(DA, BA) == [j1] and row(j1)["taken_by"] == BA, "3. A updated to 2.5.34: takes it")
    done(j1); beat(DA, "made-up-a", BA, "2.5.30")
    j2 = enqueue([VCH("p1")])
    ok(take(DA, BA) == [j2], "3. a posting with no entry needing more: taken by a 2.5.30 bridge, as before")
    done(j2)
    # 4. a separate copy (another data place, the same GUID)
    beat(DA, "made-up-a", BA, "2.5.34")
    j3 = enqueue([VCH("e3", "2.5.31")])
    beat(DA, "made-up-a", BA, "2.5.34", folder="D:\\Made Up Copy")
    ok(take(DA, BA) == [] and row(j3)["first_taken"] is False, "4. a bridge of the version reading another data place (a separate copy): handed nothing")
    beat(DA, "made-up-a", BA, "2.5.34")
    ok(take(DA, BA) == [j3], "4. reading the linked place: handed it")
    done(j3)
    # 5. 142's pick-up: queued for B (its Tally without the company), A with it open
    beat(DA, "made-up-a", BA, "2.5.30"); beat(DB, "made-up-b", BB, "2.5.34", open_=())
    j4 = enqueue([VCH("e4", "2.5.31")], dev=DB, bridge=BB)
    ok(take(DA, BA) == [] and row(j4)["taken_by"] is None and row(j4)["first_taken"] is False, "5. 142's pick-up: an older bridge with the company open is never handed another computer's posting that needs more")
    beat(DA, "made-up-a", BA, "2.5.34")
    ok(take(DA, BA) == [j4] and row(j4)["device_id"] == DA, "5. one of the version is (picked up)")
    done(j4)
    # 6. 185: queued for no computer
    beat(DA, "made-up-a", BA, "2.5.30")
    j5 = enqueue([VCH("e5", "2.5.31")], dev=None, bridge=None)
    ok(take(DA, BA) == [] and row(j5)["device_id"] is None, "6. queued for no computer: an older bridge is never handed it")
    done(j5)
    # 7. tally-ingest's move of a never-taken posting (needsTake): the new bridge takes it at once
    beat(DA, "made-up-a", BA, "2.5.30"); beat(DB, "made-up-b", BB, "2.5.34", computer="SRV9")   # (B: another login on SRV9, the linked place)
    j6 = enqueue([VCH("e6", "2.5.31")])
    ok(take(DA, BA) == [] and row(j6)["first_taken"] is False, "7. the older bridge it was queued for: handed nothing, nothing stamped on it")
    db.sql("update tally_post_jobs set device_id = %s, target_bridge = %s, message = 'Moved...' where id = %s and status = 'waiting' and device_id = %s and target_bridge = %s and taken_by is null" % (q(DB), q(BB), q(j6), q(DA), q(BA)))
    ok(take(DB, BB) == [j6] and row(j6)["taken_by"] == BB, "7. moved to B (2.5.34, the linked place): B takes it at once (no posting left that no bridge can take)")
    done(j6); beat(DB, "made-up-b", BB, "2.5.34")
    # 8. the check itself
    beat(DA, "made-up-a", BA, "2.5.100")
    j7 = enqueue([VCH("e7", "2.5.31"), VCH("e8", "2.5.34")])
    ok(db.one("select tally_post_needs_ok(%s::uuid, %s::uuid, %s)::text" % (q(j7), q(DA), q(BA))) == "true", "8. versions as numbers: 2.5.100 is newer than 2.5.34")
    beat(DA, "made-up-a", BA, "2.5.33")
    ok(db.one("select tally_post_needs_ok(%s::uuid, %s::uuid, %s)::text" % (q(j7), q(DA), q(BA))) == "false", "8. the newest need of its entries counts (2.5.34 > 2.5.33)")
    info = st.beat("made-up-a", BA, [CO]); st.setbeat(DA, info)
    ok(db.one("select tally_post_needs_ok(%s::uuid, %s::uuid, %s)::text" % (q(j7), q(DA), q(BA))) == "false", "8. a bridge whose beat reports no version: no")
    g = db.one("select string_agg(grantee, ',' order by grantee) from information_schema.routine_privileges where routine_name = 'tally_post_needs_ok' and grantee <> 'postgres'")
    ok(g == "service_role", "8. service_role only (%s)" % g)
    done(j7)
    # 9. (final review of 9c60e3a37) the place: a shared UNC folder from two computers; a local path on two; a rename; a copy
    place = lambda d, b: db.one("select tally_post_place(%s::uuid, %s, %s::uuid, %s)" % (q(F), q(CO), q(d), q(b)))
    beat(DA, "made-up-a", BA, "2.5.34"); beat(DB, "made-up-b", BB, "2.5.34")
    ok(st.loc and place(DA, BA) == "ok" and place(DB, BB) == "unconfirmed", "9. the link's local folder (C:\\...) on SRV9: SRV9 ok; PC2 with the same path: not confirmed the same data (%s)" % place(DB, BB))
    j8 = enqueue([VCH("e9", "2.5.31")], dev=DB, bridge=BB)
    ok(take(DB, BB) == [] and row(j8)["first_taken"] is False, "9. so PC2 is never handed it there")
    beat(DA, "made-up-a", BA, "2.5.34", computer="SRV9-RENAMED")
    ok(place(DA, BA) == "ok", "9. SRV9 renamed (the same computer key, the same folder): still the linked place")
    beat(DA, "made-up-a", BA, "2.5.34", folder="D:\\Made Up Copy")
    ok(place(DA, BA) == "copy", "9. the same computer opening another folder: a separate copy")
    beat(DA, "made-up-a", BA, "2.5.34", folder="Data:")
    ok(place(DA, BA) == "unconfirmed", "9. Tally's \"Data:\" (no real folder known): not confirmed")
    UNC = "\\\\made-up-nas\\tally\\Data"
    beat(DA, "made-up-a", BA, "2.5.34", folder=UNC)
    loc = json.loads(db.one("select tally_link_loc(%s::uuid, %s, %s)::text" % (q(DA), q(BA), q(CO))))["loc"]
    db.sql("update tally_links set data_loc = %s, data_folder = %s" % (q(loc), q(UNC)))
    beat(DB, "made-up-b", BB, "2.5.34", folder=UNC.upper() + "\\")
    ok(place(DA, BA) == "ok" and place(DB, BB) == "ok", "9. the link's UNC folder (\\\\made-up-nas\\tally\\Data): the same share from PC2 (spelt in capitals, a trailing \\) is the same data")
    ok(take(DB, BB) == [j8] and row(j8)["taken_by"] == BB, "9. so PC2 takes it")
    done(j8)
    beat(DB, "made-up-b", BB, "2.5.34", folder="\\\\made-up-nas\\tally\\Other")
    ok(place(DB, BB) == "unconfirmed", "9. another share: not the same data")
    # 9b. (248 review F1) a "UNC" path to this computer's own disk is not a shared folder: the same computer is needed
    for k, loc_ in enumerate(["\\\\localhost\\c$\\Tally\\Data", "\\\\127.0.0.1\\c$\\Tally\\Data", "\\\\?\\C:\\Tally\\Data", "\\\\.\\C:\\Tally\\Data", "\\\\SRV9\\Tally\\Data"]):
        beat(DA, "made-up-a", BA, "2.5.34", folder=loc_)
        l9 = json.loads(db.one("select tally_link_loc(%s::uuid, %s, %s)::text" % (q(DA), q(BA), q(CO))))["loc"]
        db.sql("update tally_links set data_loc = %s, data_folder = %s, computer = 'SRV9'" % (q(l9), q(loc_)))
        beat(DB, "made-up-b", BB, "2.5.34", folder=loc_)
        ok(place(DA, BA) == "ok" and place(DB, BB) == "unconfirmed", "9b. %s: the linked computer ok, PC2 with the same path not confirmed (%s)" % (loc_, place(DB, BB)))
    beat(DA, "made-up-a", BA, "2.5.34", folder=UNC)
    db.sql("update tally_links set data_loc = %s, data_folder = %s" % (q(loc), q(UNC)))
    # 10. an entry's need that is not a version: that posting to no bridge; an ordinary posting as ever
    beat(DA, "made-up-a", BA, "2.5.100", folder=UNC)
    bad = []
    for k, nd in enumerate(["abc", "2.5", "2.5.31.1", 2.5, ""]):
        jb = enqueue([VCH("b%d" % k, nd), VCH("bb%d" % k)])
        bad.append(db.one("select tally_post_needs_ok(%s::uuid, %s::uuid, %s)::text" % (q(jb), q(DA), q(BA))) == "false" and take(DA, BA) == [])
        done(jb)
    jn = enqueue([VCH("nn", None), dict(VCH("nz"), needs=None)])
    ok(all(bad) and take(DA, BA) == [jn], "10. needs \"abc\", \"2.5\", \"2.5.31.1\", 2.5 or \"\": that posting goes to no bridge (%s); one with none (or null) goes as ever" % bad)
    done(jn)
finally:
    st.db.stop(); shutil.rmtree(db.data, ignore_errors=True)
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
