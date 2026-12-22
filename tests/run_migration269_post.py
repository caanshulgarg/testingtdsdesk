"""python3 tests/run_migration269_post.py - migration 269's Disconnect on the posting path (review of tally-connect-w1, items 1
and 2). On a throwaway PostgreSQL (post_queue_stand.py with the chain run_migration248.py builds: 32 ... 174, 184 ... 242,
248; port 31270 unless PG269P_PORT; never a real database), staging's texts of the functions 269 replaces that this stand
lacks put in place with check_function_bodies off (their own tests are run_migration269.py's), then 269. Made-up firm,
logins, computers and company only. Checked:
  1. the stand runs staging's tally_post_linked_ok (203) and tally_post_linked_open (202) (the guard's md5s); 269 runs, twice
  2. a disconnected book: no take hands out any of its postings (the computer's own, 142's pick-up by another computer,
     185's queued for no computer), however many wait (205), none held or failed, all still waiting; the take-over gate
     (tally_post_linked_ok) is false for it on every computer
  3. matched by the posting's GUID, and by the client and the company's name as tally_post_link_guid compares it (case,
     spaces, Tally's chr(4) at the ends)
  4. Reconnect: the postings are handed out again, oldest first"""
import os, sys, json, hashlib, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ.setdefault("PG_STAND_SOCKDIR", "/tmp")
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, DB, BA, BB, BK, GUID
SQ = PS.SQLDIR
M = lambda n: os.path.join(SQ, sorted(x for x in os.listdir(SQ) if x.startswith("migration-%s-" % n) and "index" not in x)[0])
EXTRA = [os.path.join(SQ, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
  "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql", "migration-203-post-linked-guid.sql",
  "migration-219-post-copy-resend.sql", "migration-223-post-copy-resend-many.sql", "migration-228-post-old-ask.sql", "migration-242-post-take-skip.sql",
  "migration-248-post-take-needs.sql")]
M269 = M("269")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def block(path, name):
    t = open(path).read(); i = t.index("create or replace function public." + name + "("); m = re.compile(r"\bas\s+(\$\w*\$)", re.I).search(t, i); tag = m.group(1)
    k = t.index(tag, m.end()); return t[i:t.index(";", k + len(tag)) + 1]
OFF = "set check_function_bodies = off;\n"
st = PS.Stand(int(os.environ.get("PG269P_PORT") or 31270), extra=EXTRA, computers=("SRV9", "PC2")); db = st.db
md5 = lambda f: db.one("select md5(prosrc) from pg_proc where oid = to_regprocedure('public.%s')" % f)
try:
    print("== 1. the stand and 269")
    ok(md5("tally_post_linked_ok(uuid,text,text,uuid,text)") == "9230a2ac11418069f9881000bfeb1f3e" and md5("tally_post_linked_open(uuid,uuid,text)") == "8f56297f81f4354e3363e6a331c1d5fc",
       "the stand runs staging's tally_post_linked_ok (203) and tally_post_linked_open (202)")
    db.sql("""create table if not exists tally_period_pulls (book_id uuid primary key, firm_id uuid, fy_start date, part text default 'year', state text default 'going', chosen_by uuid, chosen_at timestamptz default now());
      create table if not exists tally_period_days (book_id uuid, firm_id uuid, day date, tally_n int, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));
      create table if not exists tally_ledger_progress (book_id uuid primary key, firm_id uuid, read int, of int, done boolean, at timestamptz);
      alter table firms add column if not exists status text not null default 'active'; create table if not exists subscriptions (firm_id uuid, status text);""")
    stubs = "\n".join([block(M("211"), "tally_book_for"), block(M("265"), "tally_autoday_queue_of"), block(M("265"), "tally_period_next_paced"),
                       block(M("98"), "tally_period_heads"), block(M("222"), "tally_period_entries")])
    r = st.psql_text(OFF + stubs); ok(r.returncode == 0, "staging's texts of the other replaced functions put in place " + r.stderr[-200:])
    r = st.psql_text(OFF + open(M269).read()); ok(r.returncode == 0, "269 runs" + ("" if not r.returncode else ": " + r.stderr[-500:]))
    r = st.psql_text(OFF + open(M269).read()); ok(r.returncode == 0, "and twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    st.grants()

    print("== 2. a disconnected book: nothing handed out, nothing held")
    VCH = lambda i: {"id": i, "xml": '<VOUCHER VCHTYPE="Contra"><NARRATION>TDSDesk:%s | made up</NARRATION></VOUCHER>' % i}
    n = [0]
    def enqueue(dev=DA, bridge=BA):
        n[0] += 1; jid = "00000001-0000-0000-0000-%012d" % (269000 + n[0])
        r = st.rpc(STAFF, "select tally_post_enqueue_to(%s::uuid, 'c1', %s::jsonb, null, null)::text" % (q(jid), q(json.dumps({"masters": [], "vouchers": [VCH("v%d" % n[0])]}))))
        if not r.get("ok"): raise SystemExit("enqueue: %s" % r)
        db.sql("update tally_post_jobs set device_id = %s, target_bridge = %s, created_at = now() - interval '1 hour' + %d * interval '1 second' where id = %s"
               % ("null" if dev is None else q(dev), "null" if bridge is None else q(bridge), n[0], q(jid)))
        return jid
    take = lambda d, b: [x["id"] for x in db.rows("set role service_role; select id::text from tally_post_take_for(%s::uuid, %s, true, '{}'::uuid[]) t" % (q(d), q(b)))]
    def beat(dev, user, bridge, open_=(CO,), computer=None):
        info = st.beat(user, bridge, list(open_), computer=computer or ("SRV9" if dev == DA else "PC2")); info["bridges"][bridge]["version"] = "2.5.40"; st.setbeat(dev, info)
    linked_ok = lambda d, b, co=CO: db.one("set role service_role; select tally_post_linked_ok(%s, 'c1', %s, %s, %s)::text" % (q(F), q(co), q(d), q(b)))
    beat(DA, "made-up-a", BA); beat(DB, "made-up-b", BB)
    j0 = enqueue(); ok(take(DA, BA) == [j0], "linked: A takes its posting as before")
    db.sql("update tally_post_jobs set status = 'done' where id = %s" % q(j0))
    own = [enqueue() for _ in range(203)]; other = enqueue(DB, BB); none = enqueue(None, None)
    p = st.rpc(OWNER, "select tally_link_pause(%s::uuid)::text" % q(BK)); ok(p.get("paused_at") is not None, "Disconnect by the owner")
    beat(DB, "made-up-b", BB, open_=())     # (B without the company: A may pick B's posting up, 142)
    ok(take(DA, BA) == [] and take(DA, BA) == [], "A's take: nothing, of 205 waiting (its own, B's for 142's pick-up, one queued for no computer)")
    beat(DB, "made-up-b", BB)
    ok(take(DB, BB) == [], "B (the company open too): nothing")
    st_ = db.rows("select status, count(*)::int as n, count(*) filter (where stop_reason is not null)::int as held from tally_post_jobs where id <> %s group by status" % q(j0))
    ok(st_ == [{"status": "waiting", "n": "205", "held": "0"}], "all 205 still waiting, none held or failed (%s)" % st_)
    ok(linked_ok(DA, BA) == "false" and linked_ok(DB, BB) == "false", "the take-over gate (tally_post_linked_ok) is false on both computers")

    print("== 3. matched by GUID and by the name as the posting code compares it")
    lp = lambda client, co, g: db.one("set role service_role; select tally_post_link_paused(%s, %s, %s, %s)::text" % (q(F), q(client), q(co), "null" if g is None else q(g)))
    ok(lp("c1", "  made-up HERON traders \x04", None) == "true", "the client and the name with case, spaces and chr(4) at the ends")
    ok(lp("c-other", "Another Name", GUID.upper()) == "true", "the posting's GUID alone (any case)")
    ok(lp("c1", "Made-up Heron Traders Branch", None) == "false" and lp("c2", CO, None) == "false", "another name, or another client: not this book")

    print("== 4. Reconnect")
    r_ = st.rpc(OWNER, "select tally_link_resume(%s::uuid)::text" % q(BK)); ok(r_.get("paused_at") is None, "Reconnect by the owner")
    ok(take(DA, BA) == [own[0]] and linked_ok(DA, BA) == "true", "A takes the oldest waiting posting again; the gate open")
finally:
    st.stop()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
