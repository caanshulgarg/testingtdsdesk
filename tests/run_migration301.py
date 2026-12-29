"""python3 tests/run_migration301.py - server/tally-cloud/migration-301-post-not-stale-bridge.sql (29-Dec-2026, branch
next-fix-stale-bridge-1229). Staging, 29-Dec 15:25 IST: 100 bank lines were queued for the poster's saved own bridge, last
heard 17-Dec, and sat 'waiting' with 0 attempts; the one live bridge with the company open could not take it (its Tally
reports its data folder as "Data:", so the link's data location is not proved there).
On a throwaway PostgreSQL (post_queue_stand: port 31301 unless PG301_PORT; never a real database), 174, 184 and 185 as on
staging, then 288's shape (the body renamed tally_post_enqueue_to__inner behind a wrapper), then 301. Made-up firm,
computers and companies only. A = the link's key and data folder (the staff member's saved bridge), B = another login.
  0. the file: one transaction, lock_timeout 3 s; add-only; guarded on staging's text (md5); grants explicit; no real database
  1. RED (before 301): A silent for 2 days -> the posting is pinned to A (the staging shape)
  2. with 301 (run twice): A silent -> not pinned to A: queued for no computer; B with "Data:" never takes it (the
     data-location rule unchanged); B reading the link's folder takes it, once
  3. unchanged: A heard with the company open -> A; A heard without it and B serving -> B; A heard, nobody has it -> A;
     A silent and the link cannot queue for no computer (no data location) -> A as before, never refused
  4. an owner's own bridge (pick) silent -> not chosen
  5. a posting already pinned to a silent bridge: handed at pick-up to a bridge that passes 142's checks only (B "Data:"
     no; B with the link's folder yes), and to one bridge only
  6. another body stops 301 with nothing changed"""
import os, re, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as PS
from post_queue_stand import q, F, OWNER, STAFF, DA, DB, BA, BB, BK, CO, GUID, FOLDER
S = lambda f: os.path.join(PS.SQLDIR, f)
M301 = S("migration-301-post-not-stale-bridge.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
text = open(M301).read()
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file  md5 %s" % hashlib.md5(text.encode()).hexdigest())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 3 s")
ok(not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table|insert\s+into)\b", code) and code.count("update tally_post_jobs set") == 2, "add-only: no table or drop; no row changed (the body's two updates of its own posting, as 185)")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_bridge_heard", "tally_post_enqueue_to__inner"], "its two functions only (288's wrapper untouched)")
ok("7094a7cc62d4d48783e9f27dc28a3b8d" in text and "revoke all on function public.tally_bridge_heard(uuid, text, interval) from public, anon, authenticated;" in text
   and "revoke all on function public.tally_post_enqueue_to__inner(uuid, text, jsonb, text, uuid) from public, anon, authenticated;" in text, "md5 guard; grants explicit")
ok(code.count("security definer set search_path = public, pg_temp") == 2, "SECURITY DEFINER, search_path public, pg_temp")
ok(not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")

st = PS.Stand(int(os.environ.get("PG301_PORT") or 31301), extra=[S("migration-184-post-dupes.sql"), S("migration-185-post-unrouted.sql")]); db = st.db
import atexit; atexit.register(lambda: st.stop())
J = lambda n: "%08d-0000-0000-0000-000000000301" % n
V = lambda *ids: [{"id": i, "xml": "<VOUCHER/>"} for i in ids]
def enq(n, ids, uid=STAFF):
    return st.rpc(uid, "select tally_post_enqueue_to(%s::uuid, 'c1', %s::jsonb, null, null)::text" % (q(J(n)), q(json.dumps({"vouchers": V(*ids)}))))
def take(dev, bridge):
    r = db.rows("select id::text from tally_post_take_for(%s::uuid, %s, true)" % (q(dev), q(bridge)))
    return r[0]["id"] if r else None
row = lambda n: (db.rows("select coalesce(device_id::text, '') dev, coalesce(target_bridge, '') tb, coalesce(taken_by, '') taken_by, status from tally_post_jobs where id = %s" % q(J(n))) or [{}])[0]
def clear(): db.sql("update tally_post_jobs set status = 'cancelled' where status in ('waiting', 'taken', 'running')")
A = lambda open_=(CO,), **k: st.setbeat(DA, st.beat("made-up-a", BA, list(open_), **k))
B = lambda open_=(CO,), **k: st.setbeat(DB, st.beat("made-up-b", BB, list(open_), **k))
SILENT = 2 * 24 * 60
try:
    ok(db.one("select md5(prosrc) from pg_proc where proname = 'tally_post_enqueue_to'") == "7094a7cc62d4d48783e9f27dc28a3b8d", "185's tally_post_enqueue_to is staging's text (md5)")
    # 288's shape
    db.sql("""alter function public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid) rename to tally_post_enqueue_to__inner;
      create or replace function public.tally_post_enqueue_to(p_id uuid, p_client text, p_payload jsonb, p_target text default null, p_device uuid default null)
        returns jsonb language sql security definer set search_path = public, pg_temp as $$ select * from public.tally_post_enqueue_to__inner($1, $2, $3, $4, $5) $$;
      revoke all on function public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid) from public, anon, authenticated;
      grant execute on function public.tally_post_enqueue_to(uuid,text,jsonb,text,uuid) to postgres, service_role, authenticated;
      revoke execute on function public.tally_post_enqueue_to__inner(uuid,text,jsonb,text,uuid) from public, anon, authenticated;""")
    st.grants()
    db.sql("insert into tally_member_bridges (firm_id, user_id, device_id, bridge_id) values (%s, %s, %s, %s) on conflict (firm_id, user_id) do update set device_id = excluded.device_id, bridge_id = excluded.bridge_id" % (q(F), q(STAFF), q(DA), q(BA)))

    print("== 1. RED: before 301")
    A([], ago=SILENT); B([CO], folder="Data:")
    r = enq(1, ["V1"]); x = row(1)
    ok(r.get("ok") is True and x.get("dev") == DA and x.get("tb") == BA, "A silent 2 days: pinned to A, the staging shape (%s)" % x)
    ok(take(DB, BB) is None, "B (\"Data:\") does not take it")
    clear()

    print("== 2. with 301")
    for n in (1, 2):
        rr = st.psql_text(text); ok(rr.returncode == 0, "run %d %s" % (n, (rr.stderr or "").strip()[-400:]))
    ok(db.one("select md5(prosrc) from pg_proc where proname = 'tally_post_enqueue_to__inner'") == "6ff445f6b38ccf2e7c891535515f6715", "the body 301's guard names (md5)")
    priv = lambda role, sig: db.one("select has_function_privilege(%s, %s, 'execute')::text" % (q(role), q(sig)))
    ok(priv("authenticated", "public.tally_bridge_heard(uuid, text, interval)") == "false" and priv("anon", "public.tally_bridge_heard(uuid, text, interval)") == "false"
       and priv("authenticated", "public.tally_post_enqueue_to__inner(uuid, text, jsonb, text, uuid)") == "false"
       and priv("authenticated", "public.tally_post_enqueue_to(uuid, text, jsonb, text, uuid)") == "true" and priv("anon", "public.tally_post_enqueue_to(uuid, text, jsonb, text, uuid)") == "false",
       "grants: the helper and the body not for anon or the signed-in; the wrapper as 288")
    st.grants()
    A([], ago=SILENT); B([CO], folder="Data:")
    r = enq(2, ["V2"]); x = row(2)
    ok(r.get("ok") is True and x.get("dev") == "" and x.get("tb") == "" and x.get("status") == "waiting", "A silent: not pinned to A, queued for no computer (%s %s)" % (r.get("note") or r, x))
    ok(take(DB, BB) is None and row(2)["status"] == "waiting", "B with \"Data:\": never handed it (the data-location rule unchanged)")
    B([CO])
    ok(take(DB, BB) == J(2) and row(2)["taken_by"] == BB and take(DA, BA) is None, "B reading the link's folder takes it, once")
    A([CO], ago=SILENT); B([CO], folder="Data:")
    r = enq(3, ["V3"]); x = row(3)
    ok(x.get("tb") != BA and x.get("dev") == "", "A silent with the company still in its old beat: not pinned to A (%s)" % x)
    clear()

    print("== 3. unchanged")
    A([CO]); B([])
    enq(4, ["V4"]); ok(row(4).get("tb") == BA, "A heard with the company open -> A (%s)" % row(4))
    clear(); A([]); B([CO])
    enq(5, ["V5"]); ok(row(5).get("tb") == BB, "A heard without it, B serving -> B (%s)" % row(5))
    clear(); A([]); B([])
    enq(6, ["V6"]); ok(row(6).get("tb") == BA, "A heard, nobody has it open -> A, as before (%s)" % row(6))
    clear(); A([], ago=SILENT); B([])
    db.sql("update tally_links set data_loc = null where firm_id = %s and book_id = %s" % (q(F), q(BK)))
    r = enq(7, ["V7"]); ok(r.get("ok") is True and row(7).get("tb") == BA, "A silent, no data location on the link (no queue for no computer): A as before, not refused (%s)" % row(7))
    db.sql("update tally_links set data_loc = %s where firm_id = %s and book_id = %s" % (q(st.loc), q(F), q(BK)))
    clear()

    print("== 4. an owner's own bridge (pick)")
    A([CO], ago=SILENT); B([CO], folder="Data:")
    r = enq(8, ["V8"], uid=OWNER); x = row(8)
    ok(r.get("ok") is True and x.get("tb") != BA, "the owner's own A, silent with the company in its old beat: not chosen (%s)" % x)
    clear(); A([CO]); B([])
    enq(9, ["V9"], uid=OWNER); ok(row(9).get("tb") == BA, "heard: chosen as before (%s)" % row(9))
    clear()

    print("== 5. a posting already pinned to a silent bridge (job 904939ad's shape): pick-up under 142's checks")
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, target_bridge, created_by) values (%s, %s, 'c1', %s, 'waiting', 1, %s, %s, %s, %s)"
           % (q(J(10)), q(F), q(CO), q(json.dumps({"vouchers": V("V10")})), q(DA), q(BA), q(STAFF)))
    A([], ago=SILENT); B([CO], folder="Data:")
    ok(take(DB, BB) is None and row(10)["status"] == "waiting", "B with \"Data:\": not handed (shown plainly on the page instead)")
    B([CO])
    a, b = st.pair("select coalesce((select id::text from tally_post_take_for(%s::uuid, %s, true)), 'none');" % (q(DB), q(BB)),
                   "select coalesce((select id::text from tally_post_take_for(%s::uuid, %s, true)), 'none');" % (q(DB), q(BB)), hold=1.0)
    ok(sorted([a, b]) == sorted([J(10), "none"]) and row(10)["taken_by"] == BB, "B reading the link's folder: handed it, exactly once at the same moment (%s / %s)" % (a, b))
    clear()

    print("== 6. another body stops 301")
    db.sql("create or replace function public.tally_post_enqueue_to__inner(p_id uuid, p_client text, p_payload jsonb, p_target text default null, p_device uuid default null) returns jsonb language sql as $$ select '{}'::jsonb $$")
    rr = st.psql_text(text); ok(rr.returncode != 0 and "migration 301" in rr.stderr and "Nothing was changed" in rr.stderr, "refused, nothing changed")
finally:
    pass
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
