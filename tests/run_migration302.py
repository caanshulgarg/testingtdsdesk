"""python3 tests/run_migration302.py - server/tally-cloud/migration-302-post-always.sql (29-Dec-2026, branch
next-fix-post-always-1229). The owner: "It should post whenever we try to post irrespective of days of opening of bridge".
Staging 29-Dec: job 904939ad (100 bank lines) sat 'waiting', 0 attempts, pinned to a bridge silent since 17-Dec; the one
live bridge with the company open, on the same server with the link's GUID, reports Tally's folder as "Data:", so no rule
let it take the posting. On a throwaway PostgreSQL (post_queue_stand: port 31302 unless PG302_PORT; never a real database):
248's chain (184 ... 242, 248), 288's shape, 301, then 302. Made-up firms, computers and companies only. One shared server
SRV9: A = the link's key and folder, B = another login; C = a login of ANOTHER firm.
  0. the file: one transaction, lock_timeout 3 s; add-only; md5 guards; grants explicit; no real database
  1. RED (before 302): B "Data:" never takes a posting pinned to silent A; routing pins to silent A; a posting 3 days old
     never taken is held (228)
  2. with 302 (run twice): B "Data:" (same computer, the link's GUID) takes it, exactly once when two bridges race;
     routing from the staff member whose own bridge is silent, and from the owner, goes to B
  3. refused still: B with a different real folder (a copy); B "Data:" on another computer; B "Data:" with another GUID;
     B sending no folder or an unresolved %VAR% folder (only Tally's own "Data:" is accepted);
     B "Data:" with two companies of the name (two GUIDs); a bridge of another firm
  4. the 12-hour hold lifted: a 3-day-old posting never taken is taken (pick-up, own, for no computer) and counted
  5. another body stops 302 with nothing changed"""
import os, re, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as PS
from post_queue_stand import q, F, OWNER, STAFF, DA, DB, BA, BB, BK, CO, GUID, FOLDER
S = lambda f: os.path.join(PS.SQLDIR, f)
M302 = S("migration-302-post-always.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
text = open(M302).read()
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file  md5 %s" % hashlib.md5(text.encode()).hexdigest())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 3 s")
ok(not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table|insert\s+into|update\s+\w+\s+set)\b", code), "add-only: no table, no drop, no row changed")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_post_place", "tally_post_pickable_ok", "tally_post_serving_bridge", "tally_post_unrouted_ok"], "its four bodies (and the three age clauses)")
ok(all(m in text for m in ("43059e9c70a9e835a4d21261c7c02e17", "060edde087ef41fdd47c9193b7d17e83", "6ebd57ca83845004ccdea456e0a71f7a", "f9e076e12cf8aa31350d067dc595c259",
                           "f36f9bb13f2ca8f908b6e28ccd71f9be", "0bd617763831e39909967606669a98ee", "59511da008f42eb6eaf7b0eedb95c537")), "md5 guards on staging's seven texts")
ok(code.count("revoke all on function") == 7 and code.count("to service_role;") == 7 and "authenticated;" in code and "to authenticated" not in code and "to anon" not in code, "grants explicit: service_role only")
ok(code.count("security definer set search_path = public, pg_temp") == 4, "SECURITY DEFINER, search_path public, pg_temp")
ok(not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
# the four new bodies' md5s, as the guard names them
for n_, body in re.findall(r"create or replace function public\.(\w+)\(.*?\$function\$(.*?)\$function\$", text, re.S):
    ok(hashlib.md5(body.encode()).hexdigest() in text, "the guard names 302's own %s (md5)" % n_)

EXTRA = [S(f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql", "migration-200-post-settle-itself.sql",
  "migration-201-post-register-async.sql", "migration-202-post-recheck.sql", "migration-203-post-linked-guid.sql", "migration-219-post-copy-resend.sql",
  "migration-223-post-copy-resend-many.sql", "migration-228-post-old-ask.sql", "migration-242-post-take-skip.sql", "migration-248-post-take-needs.sql")]
st = PS.Stand(int(os.environ.get("PG302_PORT") or 31302), extra=EXTRA); db = st.db
import atexit; atexit.register(lambda: st.stop())
F2, DC, BC = "99999999-9999-9999-9999-999999999302", "d1000000-0000-0000-0000-0000000003c8", "go-cccc000302"
J = lambda n: "%08d-0000-0000-0000-000000000302" % n
V = lambda *ids: [{"id": i, "xml": "<VOUCHER/>"} for i in ids]
def enq(n, ids, uid=STAFF):
    return st.rpc(uid, "select tally_post_enqueue_to(%s::uuid, 'c1', %s::jsonb, null, null)::text" % (q(J(n)), q(json.dumps({"vouchers": V(*ids)}))))
def put(n, dev=DA, bridge=BA, age="0"):
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, target_bridge, created_by, created_at) values (%s, %s, 'c1', %s, 'waiting', 1, %s, %s, %s, %s, now() - interval %s)"
           % (q(J(n)), q(F), q(CO), q(json.dumps({"vouchers": V("V%d" % n)})), "null" if dev is None else q(dev), "null" if bridge is None else q(bridge), q(STAFF), q(age)))
def take(dev, bridge):
    r = db.rows("set role service_role; select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[])" % (q(dev), q(bridge)))
    return r[0]["id"] if r else None
pick = lambda n, dev=DB, bridge=BB: db.one("select tally_post_pickable_ok(%s, %s, %s)::text" % (q(J(n)), q(dev), q(bridge))) == "true"
place = lambda dev=DB, bridge=BB: db.one("select tally_post_place(%s, %s, %s, %s)" % (q(F), q(CO), q(dev), q(bridge)))
count = lambda dev, bridge: int(db.one("select tally_post_count_for(%s::uuid, %s, true)" % (q(dev), q(bridge))))
row = lambda n: (db.rows("select coalesce(device_id::text, '') dev, coalesce(target_bridge, '') tb, coalesce(taken_by, '') taken_by, status from tally_post_jobs where id = %s" % q(J(n))) or [{}])[0]
def clear(): db.sql("update tally_post_jobs set status = 'cancelled' where status in ('waiting', 'taken', 'running')")
def beat(dev, user, bridge, open_=(CO,), computer="SRV9", **k):
    info = st.beat(user, bridge, list(open_), computer=computer, **k); info["bridges"][bridge]["version"] = "2.5.42"; st.setbeat(dev, info)
A = lambda open_=(CO,), **k: beat(DA, "made-up-a", BA, open_, **k)
B = lambda open_=(CO,), **k: beat(DB, "made-up-b", BB, open_, **k)
SILENT = 2 * 24 * 60
try:
    # 288's shape, then 301 (as on staging)
    db.sql("""alter function public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid) rename to tally_post_enqueue_to__inner;
      create or replace function public.tally_post_enqueue_to(p_id uuid, p_client text, p_payload jsonb, p_target text default null, p_device uuid default null)
        returns jsonb language sql security definer set search_path = public, pg_temp as $$ select * from public.tally_post_enqueue_to__inner($1, $2, $3, $4, $5) $$;
      revoke all on function public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid) from public, anon, authenticated;
      grant execute on function public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid) to postgres, service_role, authenticated;""")
    r = st.psql_text(open(S("migration-301-post-not-stale-bridge.sql")).read()); ok(r.returncode == 0, "301 on the stand (%s)" % r.stderr[-300:])
    st.grants()
    db.sql("insert into tally_member_bridges (firm_id, user_id, device_id, bridge_id) values (%s, %s, %s, %s) on conflict (firm_id, user_id) do update set device_id = excluded.device_id, bridge_id = excluded.bridge_id" % (q(F), q(STAFF), q(DA), q(BA)))
    # another firm, its own login C on the same server, the same company and GUID open
    db.sql("insert into firms values (%s, 'Made-up Firm 302') on conflict do nothing; insert into tally_devices (id, firm_id, name, key_hash, version, info, created_by) values (%s, %s, 'SRV9 · made-up-c', 'hc', '2.5.42', '{}', %s)" % (q(F2), q(DC), q(F2), q(OWNER)))
    beat(DC, "made-up-c", BC, folder="Data:"); db.one("select tally_bridge_bind(%s::uuid, %s)::text" % (q(DC), q(BC)))
    # the stand's 228/248 texts differ from staging's in places the age clause is not: the guard is pointed at them here
    t302 = text
    for sig, live_old, live_new in (("tally_post_take_for(uuid,text,boolean,uuid[])", "f36f9bb13f2ca8f908b6e28ccd71f9be", "3150c753377a780e6eeef8cf53773fdb"),
                                    ("tally_post_take_for(uuid,text,boolean)", "0bd617763831e39909967606669a98ee", "2ae75076a704c0d92c4b83ddd955ac26"),
                                    ("tally_post_count_for(uuid,text,boolean)", "59511da008f42eb6eaf7b0eedb95c537", "79f71f94d4e073e37bad748cfc3f95ab")):
        o, n_ = db.rows("select md5(prosrc) o, md5(replace(replace(prosrc, 'j.created_at > now() - interval ''12 hours''', 'true'), '-- 228: an old posting never handed out waits for a person', '-- 302: never held for its age (228''s hold lifted)')) n from pg_proc where oid = to_regprocedure('public.%s')" % sig)[0].values()
        if o != live_old: print("  (stand's %s is not staging's text: guard pointed at %s)" % (sig, o)); t302 = t302.replace(live_old, o).replace(live_new, n_)
    for sig in ("tally_post_place(uuid,text,uuid,text)", "tally_post_pickable_ok(uuid,uuid,text)", "tally_post_serving_bridge(uuid,text,text,uuid)", "tally_post_unrouted_ok(uuid,uuid,text)"):
        ok(db.one("select md5(prosrc) from pg_proc where oid = to_regprocedure('public.%s')" % sig) in text, "the stand's %s is staging's text (md5)" % sig)

    print("== 1. RED: before 302")
    A([CO], ago=SILENT); B([CO], folder="Data:")
    put(1)
    ok(json.loads(db.one("select tally_link_loc(%s, %s, %s)::text" % (q(DB), q(BB), q(CO))))["loc"] is None, "B's Tally shows \"Data:\": no location of its own")
    ok(not pick(1) and take(DB, BB) is None, "B \"Data:\": not pickable, handed nothing (job 904939ad's shape)")
    clear()
    r = enq(2, ["V2"]); ok(row(2).get("tb") == BA, "routing: the staff member's silent own A (B \"Data:\" not counted as serving) (%s)" % row(2))
    clear()
    A([CO]); put(3, age="3 days")
    ok(take(DA, BA) is None, "228: a 3-day-old posting never taken is held from its own bridge A")
    clear()

    print("== 2. with 302")
    for n in (1, 2):
        rr = st.psql_text(t302); ok(rr.returncode == 0, "run %d %s" % (n, (rr.stderr or "").strip()[-400:]))
    priv = lambda role, sig: db.one("select has_function_privilege(%s, %s, 'execute')::text" % (q(role), q(sig)))
    ok(all(priv(r_, "public." + s_) == "false" for r_ in ("anon", "authenticated") for s_ in ("tally_post_place(uuid,text,uuid,text)", "tally_post_pickable_ok(uuid,uuid,text)",
           "tally_post_serving_bridge(uuid,text,text,uuid)", "tally_post_unrouted_ok(uuid,uuid,text)", "tally_post_take_for(uuid,text,boolean,uuid[])", "tally_post_count_for(uuid,text,boolean)"))
       and priv("service_role", "public.tally_post_take_for(uuid,text,boolean,uuid[])") == "true", "grants: service_role only")
    ok(db.one("select count(*) from pg_proc where proname in ('tally_post_take_for', 'tally_post_count_for') and (prosrc like '%12 hours%' or prosrc like '%228: an old posting never handed out waits%')") == "0", "no age clause (nor 228's words for it) left in the hand-out or the count")
    st.grants()
    A([CO], ago=SILENT); B([CO], folder="Data:")
    put(21)
    ok(place() == "ok" and pick(21), "B \"Data:\", same computer, the link's GUID open: the place is 'ok', pickable")
    a, b = st.pair("set role service_role; select coalesce((select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[])), 'none');" % (q(DB), q(BB)),
                   "set role service_role; select coalesce((select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[])), 'none');" % (q(DB), q(BB)), hold=1.0)
    ok(sorted([a, b]) == sorted([J(21), "none"]) and row(21)["taken_by"] == BB, "B takes it, exactly once at the same moment (%s / %s)" % (a, b))
    clear()
    # two bridges racing: A back (its own posting) and B (pick-up) at the same moment
    A([CO], folder="Data:"); B([CO], folder="Data:"); put(4)
    a, b = st.pair("set role service_role; select coalesce((select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[])), 'none');" % (q(DA), q(BA)),
                   "set role service_role; select coalesce((select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[])), 'none');" % (q(DB), q(BB)), hold=1.0)
    ok(sorted([a, b]) == sorted([J(4), "none"]) and row(4)["status"] == "taken", "A and B racing: one of them takes it, once (%s / %s, %s)" % (a, b, row(4)))
    clear()
    A([CO], ago=SILENT); B([CO], folder="Data:")
    r = enq(5, ["V5"]); ok(r.get("ok") is True and row(5).get("tb") == BB and row(5).get("dev") == DB, "Send again by the staff member (own A silent): routed to live B (%s)" % row(5))
    ok(take(DB, BB) == J(5), "and B takes it")
    clear()
    A([CO], ago=2); B([CO], folder="Data:")
    srv = json.loads(db.one("select tally_post_serving_bridge(%s, %s, %s, null)::text" % (q(F), q(CO), q(GUID))) or "{}")
    ok(srv.get("bridge") == BA, "routing: A reading the link's very folder comes before B \"Data:\" with a newer beat (%s)" % srv)
    A([CO], ago=SILENT)
    r = enq(6, ["V6"], uid=OWNER); ok(r.get("ok") is True and row(6).get("tb") == BB, "by the owner (no own bridge): B (%s)" % row(6))
    clear()

    print("== 3. refused still")
    A([CO], ago=SILENT)
    for i, (words, kw) in enumerate((("B with a different real folder on the same computer (a copy)", dict(folder="D:\\Other\\Data")),
                      ("B \"Data:\" on another computer", dict(folder="Data:", computer="PC2")),
                      ("B \"Data:\" with another GUID", dict(folder="Data:", guid="ffffffff-0000-0000-0000-000000000302")),
                      ("B sending no folder (blank: no tally.ini, or Tally on another computer)", dict(folder="")),
                      ("B with an unresolved %APPDATA%\\Tally", dict(folder="%APPDATA%\\Tally")))):
        B([CO], **kw); put(30 + i)
        ok(place() != "ok" and not pick(30 + i) and take(DB, BB) is None and row(30 + i)["status"] == "waiting", words + ": refused (place %s)" % place())
        r = enq(40 + i, ["V%d" % (40 + i)]); ok(row(40 + i).get("tb") != BB, words + ": routing never picks it (%s)" % row(40 + i))
        clear()
    B([CO], folder="Data:"); info = json.loads(db.one("select info::text from tally_devices where id = %s" % q(DB)))
    info["beat"]["companies"].append({"name": CO, "guid": "eeeeeeee-0000-0000-0000-000000000302", "open": True}); st.setbeat(DB, info)
    put(9); ok(place() != "ok" and take(DB, BB) is None, "B \"Data:\" with two companies of the name (two GUIDs): refused")
    clear()
    B([CO], folder="Data:"); put(10)
    ok(db.one("select tally_post_place(%s, %s, %s, %s)" % (q(F), q(CO), q(DC), q(BC))) != "ok" and not pick(10, DC, BC) and take(DC, BC) is None and row(10)["status"] == "waiting",
       "a bridge of another firm (same server, GUID, \"Data:\"): refused")
    clear()

    print("== 4. the 12-hour hold lifted")
    A([CO], ago=SILENT); B([CO], folder="Data:"); put(11, age="3 days")
    ok(count(DB, BB) >= 1 and take(DB, BB) == J(11), "a 3-day-old posting never taken: counted for B and taken by B")
    clear()
    A([CO]); put(12, age="3 days")
    ok(count(DA, BA) >= 1 and take(DA, BA) == J(12), "its own bridge A takes a 3-day-old posting")
    clear()
    A([], ago=SILENT); B([CO], folder="Data:"); put(13, dev=None, bridge=None, age="5 days")
    ok(take(DB, BB) == J(13) and row(13)["taken_by"] == BB, "a 5-day-old posting queued for no computer: taken by B \"Data:\" (%s)" % row(13))
    clear()

    print("== 5. another body stops 302")
    db.sql("create or replace function public.tally_post_pickable_ok(p_job uuid, p_device uuid, p_bridge text) returns boolean language sql as $$ select false $$")
    rr = st.psql_text(t302); ok(rr.returncode != 0 and "migration 302" in rr.stderr and "Nothing was changed" in rr.stderr, "refused, nothing changed")
finally:
    pass
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
