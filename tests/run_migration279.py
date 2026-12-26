"""python3 tests/run_migration279.py - server/tally-cloud/migration-279-person-link-guid.sql (26-Dec-2026, branch
next-fix-ci-copy). The owner's report of 24-Dec: a client relinked by a person to a new year's company ("C&I Advisors
Private Limited", FY 2025-26) kept company_guid NULL, so nothing was read as served, the Tally page said "is another copy"
and every posting waited 6 hours and failed. 155's fill never filled it: another computer of the firm still beat an older
company of the same name (another GUID), which makes the fill leave it for a person - who had already chosen.
On a throwaway PostgreSQL (post_queue_stand: port 31279 unless PG279_PORT; never a real database), 184, 185, 199-202,
201a and 203 as on staging, then 279. Made-up firm, computers and companies only.
  0. the file: one transaction; add-only; names no real database; 203's fill with only the 279 block added; grants
  1. RED first: without 279 the person's link stays NULL (the other computer's same-name company blocks the fill)
  2. with 279: the person's link takes the GUID ITS OWN computer's bridge sees open for that name; a posting is then
     handed out on that computer with that GUID
  3. a different company with the same name on ANOTHER computer: the fill from that computer never takes its GUID, and a
     posting is never handed out there
  4. never filled: an auto link; two open companies of the name on the linked computer (an owner picks, guid_pick); the
     book's own recorded GUID names another; another linked book holds that GUID; a link that already has a GUID"""
import os, re, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as PS
from post_queue_stand import q, F, STAFF, DA, DB, BA, BB, BK, CO, GUID
S = lambda f: os.path.join(PS.SQLDIR, f)
PRE = [S("migration-184-post-dupes.sql"), S("migration-185-post-unrouted.sql")]
M199_202 = [S(f) for f in ("migration-199-post-match-fast.sql", "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
M201A, M203, M279 = S("migration-201a-post-grants.sql"), S("migration-203-post-linked-guid.sql"), S("migration-279-person-link-guid.sql")
OTHER = "f0f0f0f0-0000-0000-0000-000000000279"   # a made-up older company of the same name on the other computer
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M279).read() if os.path.exists(M279) else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file  md5 %s" % hashlib.md5(text.encode()).hexdigest())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 3 s")
ok(bool(text) and not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table)\b", code), "add-only: one function replaced, nothing else")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_link_guid_fill"], "its function only")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok("revoke all on function public.tally_link_guid_fill(uuid, uuid, text) from public, anon, authenticated;" in text
   and "grant execute on function public.tally_link_guid_fill(uuid, uuid, text) to service_role;" in text, "grants explicit (service role only)")
if text:
    a, b = PS.fbody(text, "tally_link_guid_fill"), PS.fbody(open(M203).read(), "tally_link_guid_fill")
    gone = [l for l in b if l not in a]
    ok(not gone and a[:len(b) - 3] == b[:len(b) - 3], "203's text kept, only the 279 block added (%d lines changed)" % len(gone))

st = PS.Stand(int(os.environ.get("PG279_PORT") or 31279), extra=PRE); db = st.db
import atexit; atexit.register(lambda: st.stop())
m182 = open(S("migration-182-gap-after-post.sql")).read()
t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
db.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
for p in (M199_202, [M201A], [M203]):
    r = st.psql_text("\n".join(open(x).read() for x in p)); ok(r.returncode == 0, "%s runs %s" % (os.path.basename(p[-1]), (r.stderr or "").strip()[-200:]))
st.grants()
one = lambda s: db.one(s) or ""
J = lambda n: "%08d-0000-0000-0000-000000000279" % n
def job(n, dev=DA):
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, created_by) values (%s, %s, 'c1', %s, 'waiting', 1, %s, %s, %s)"
           % (q(J(n)), q(F), q(CO), q(json.dumps({"vouchers": [{"id": "e%d" % n, "xml": "<VOUCHER/>"}]})), q(dev), q(STAFF)))
def take(dev=DA, bridge=BA):
    r = db.rows("set role service_role; select id::text, coalesce(to_jsonb(t) ->> 'company_guid', '') g from tally_post_take_for(%s::uuid, %s, true) t" % (q(dev), q(bridge)))
    return r[0] if r else None
def beat(dev, user, bridge, cos):
    info = st.beat(user, bridge, [n for n, _ in cos]); info["bridges"][bridge]["cos"] = [list(c) for c in cos]
    info["beat"]["companies"] = [{"name": n, "guid": g, "open": True} for n, g in cos]; st.setbeat(dev, info)
def reset(how="person", guid=None):
    db.sql("update tally_post_jobs set status = 'done' where status in ('waiting', 'taken', 'running')")
    db.sql("update tally_links set company_guid = %s, guid_pick = null, how = %s, device_id = %s, state = 'linked', client_id = 'c1' where book_id = %s" % ("null" if guid is None else q(guid), q(how), q(DA), q(BK)))
    db.sql("delete from tally_sync_cursor where book_id = %s" % q(BK)) if one("select to_regclass('public.tally_sync_cursor') is not null") == "t" else None
    beat(DA, "made-up-a", BA, [(CO, GUID)])
    beat(DB, "made-up-b", BB, [(CO.upper(), OTHER)])   # the other computer: an older company of the same name (case aside)
fill = lambda dev=DA, bridge=BA: one("select tally_link_guid_fill(%s::uuid, %s::uuid, %s)" % (q(F), q(dev), q(bridge)))
lg = lambda: one("select coalesce(company_guid, '') from tally_links where book_id = %s" % q(BK))

print("== 1. RED: without 279")
reset(); n = fill()
ok(lg() == "", "203's fill alone leaves the person's link NULL (the other computer's same-name company): %s %r" % (n, lg()))
job(1); ok(take() is None, "and a posting is never handed out (no linked GUID)")

if text:
    r = st.psql_text(text); ok(r.returncode == 0, "279 runs %s" % (r.stderr or "").strip()[-300:])
    r = st.psql_text(text); ok(r.returncode == 0, "279 runs twice %s" % (r.stderr or "").strip()[-200:])
    st.grants()

print("== 2. the person's link takes the GUID its own computer sees open for that name")
reset(); n = fill()
ok(n == "1" and lg() == GUID, "filled from the linked computer's bridge: %s %r" % (n, lg()))
job(2); t = take()
ok(t is not None and t["id"] == J(2) and t["g"] == GUID, "a posting is handed out on that computer with that GUID: %s" % t)

print("== 3. a different company with the same name on another computer: still refused")
reset(); n = fill(DB, BB)
ok(lg() == "", "the fill from the other computer never takes its GUID: %s %r" % (n, lg()))
fill(); job(3, dev=DB); t = take(DB, BB)
ok(lg() == GUID and t is None, "the posting on the other computer (its company another GUID) is not handed out: %s" % t)
ok(one("select status from tally_post_jobs where id = %s" % q(J(3))) == "waiting", "it stays waiting")

print("== 4. never filled")
reset(how="auto"); n = fill()
ok(lg() == "", "an auto link: left to 155's rules (%s %r)" % (n, lg()))
reset(); beat(DA, "made-up-a", BA, [(CO, GUID), (CO, OTHER)]); n = fill()
pk = one("select coalesce(guid_pick::text, '') from tally_links where book_id = %s" % q(BK))
ok(lg() == "" and GUID in pk and OTHER in pk, "two open companies of the name on the linked computer: nothing filled, an owner picks (%r, %s)" % (lg(), pk[:90]))
reset(); db.sql("insert into tally_sync_cursor (book_id, firm_id, company_guid) values (%s, %s, %s)" % (q(BK), q(F), q(OTHER))); n = fill()
ok(lg() == "", "the book's own recorded GUID names another: left (%s %r)" % (n, lg()))
reset(); db.sql("update tally_links set company_guid = %s where book_id = %s" % (q("a0000000-0000-0000-0000-00000000aaaa"), q(BK)))
n = fill(); ok(lg() == "a0000000-0000-0000-0000-00000000aaaa", "a link with a GUID is never changed (%s %r)" % (n, lg()))
reset(); db.sql("update tally_links set device_id = %s where book_id = %s" % (q(DB), q(BK))); n = fill()
ok(lg() == "", "the link is to the other computer: this computer's GUID is not taken (%s %r)" % (n, lg()))

print("\n%d failed" % len(fails) if fails else "\nall ok")
for w in fails: print("  - " + w)
sys.exit(1 if fails else 0)
