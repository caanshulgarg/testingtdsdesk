"""python3 tests/run_migration283.py - server/tally-cloud/migration-283-person-link-pick.sql (26-Dec-2026, branch
next-fix-ci-copy). The owner's report of 24-Dec: C&I's link, made by a person, kept company_guid NULL. Another computer
still had an older company of the same name (another GUID), so 155's fill leaves it for a person, but 203 marked nothing
for a person to pick (it looks only at the beating bridge's own list). The GUID is NEVER guessed: 283 marks guid_pick when
the firm's beats show more than one GUID for the name, and an owner picks the exact company on the Tally page.
On a throwaway PostgreSQL (post_queue_stand: port 31283 unless PG283_PORT; never a real database), 184, 185, 199-202,
201a and 203 as on staging, then 283. Made-up firm, computers and companies only.
  0. the file: one transaction; add-only; guarded on staging's text (md5) or its own comment; names no real database
  1. RED: without 283, C&I's shape (NULL GUID; an older same-name company on another computer, closed; the new one on the
     linked computer) marks nothing and fills nothing
  2. with 283: C&I's shape: pick marked with both GUIDs, never filled; an owner picks; postings then go to that GUID only
  3. the same EXACT name open on two computers (FY24-25 on A, FY25-26 on B): pick marked, never filled, whichever computer
     beats; no posting handed out on either computer until an owner picks
  4. two clients whose names differ only by case, one GUID seen: neither filled (155's B2), nothing marked
  5. unchanged: an auto link is not marked from other computers; one GUID firm-wide still fills (155); a link with a GUID
     is never marked; runs twice"""
import os, re, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as PS
from post_queue_stand import q, F, OWNER, STAFF, DA, DB, BA, BB, BK, CO, GUID
S = lambda f: os.path.join(PS.SQLDIR, f)
PRE = [S("migration-184-post-dupes.sql"), S("migration-185-post-unrouted.sql")]
M199_202 = [S(f) for f in ("migration-199-post-match-fast.sql", "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
M201A, M203, M283 = S("migration-201a-post-grants.sql"), S("migration-203-post-linked-guid.sql"), S("migration-283-person-link-pick.sql")
OLD = "bb000000-0000-0000-0000-000000000283"    # a made-up older company of the same name (C&I's bb53d633 shape)
BK2 = "b0000002-0000-0000-0000-000000000283"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M283).read() if os.path.exists(M283) else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file  md5 %s" % hashlib.md5(text.encode()).hexdigest())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 3 s")
ok(bool(text) and not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table|insert\s+into)\b", code)
   and not re.search(r"\bupdate\s+tally_links\s+set\s+company_guid", code), "add-only; never writes a company_guid")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_link_guid_pick_mark", "tally_link_guid_pick_facts"], "its two functions only")
ok("revoke all on function public.tally_link_guid_pick_facts(uuid) from public, anon;" in text and "grant execute on function public.tally_link_guid_pick_facts(uuid) to authenticated, service_role;" in text, "the facts: grants explicit")
ok("b0e90be5a78e5c609c3fa4b42002857e" in text and "(migration 283)" in text and "comment on function public.tally_link_guid_pick_mark(uuid, uuid, text) is" in text,
   "guarded on staging's text (md5 of prosrc) or its own comment")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok("revoke all on function public.tally_link_guid_pick_mark(uuid, uuid, text) from public, anon, authenticated;" in text
   and "grant execute on function public.tally_link_guid_pick_mark(uuid, uuid, text) to service_role;" in text, "grants explicit (service role only)")

st = PS.Stand(int(os.environ.get("PG283_PORT") or 31283), extra=PRE); db = st.db
import atexit; atexit.register(lambda: st.stop())
m182 = open(S("migration-182-gap-after-post.sql")).read()
t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
db.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
for p in (M199_202, [M201A], [M203]):
    r = st.psql_text("\n".join(open(x).read() for x in p)); ok(r.returncode == 0, "%s runs %s" % (os.path.basename(p[-1]), (r.stderr or "").strip()[-200:]))
st.grants()
ok(db.one("select md5(prosrc) from pg_proc where proname = 'tally_link_guid_pick_mark'") == "b0e90be5a78e5c609c3fa4b42002857e", "the stand runs staging's text of tally_link_guid_pick_mark")
one = lambda s: db.one(s) or ""
J = lambda n: "%08d-0000-0000-0000-000000000283" % n
def job(n, dev=DA):
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, created_by) values (%s, %s, 'c1', %s, 'waiting', 1, %s, %s, %s)"
           % (q(J(n)), q(F), q(CO), q(json.dumps({"vouchers": [{"id": "e%d" % n, "xml": "<VOUCHER/>"}]})), q(dev), q(STAFF)))
def take(dev=DA, bridge=BA):
    r = db.rows("set role service_role; select id::text, coalesce(to_jsonb(t) ->> 'company_guid', '') g from tally_post_take_for(%s::uuid, %s, true) t" % (q(dev), q(bridge)))
    return r[0] if r else None
def beat(dev, user, bridge, cos, closed=()):
    """cos: open now (the bridge's list and the beat); closed: in the beat's companies only, open false"""
    info = st.beat(user, bridge, [n for n, _ in cos]); info["bridges"][bridge]["cos"] = [list(c) for c in cos]
    info["beat"]["companies"] = [{"name": n, "guid": g, "open": True} for n, g in cos] + [{"name": n, "guid": g, "open": False} for n, g in closed]
    st.setbeat(dev, info)
def reset(how="person", guid=None, dev=DA):
    db.sql("update tally_post_jobs set status = 'done' where status in ('waiting', 'taken', 'running')")
    db.sql("delete from tally_links where book_id = %s" % q(BK2)); db.sql("delete from tally_companies where book_id = %s" % q(BK2))
    db.sql("update tally_links set company_guid = %s, guid_pick = null, how = %s, device_id = %s, state = 'linked', client_id = 'c1' where book_id = %s" % ("null" if guid is None else q(guid), q(how), q(dev), q(BK)))
    db.sql("delete from tally_sync_cursor where book_id = %s" % q(BK)) if one("select to_regclass('public.tally_sync_cursor') is not null") == "t" else None
fill = lambda dev=DA, bridge=BA: one("select tally_link_guid_fill(%s::uuid, %s::uuid, %s)" % (q(F), q(dev), q(bridge)))
lg = lambda bk=BK: one("select coalesce(company_guid, '') from tally_links where book_id = %s" % q(bk))
pk = lambda bk=BK: one("select coalesce(guid_pick::text, '') from tally_links where book_id = %s" % q(bk))
def cni():
    # C&I's shape: the new year open on the linked computer A; the older same-name company in B's beat, closed
    reset(); beat(DA, "made-up-a", BA, [(CO, GUID)]); beat(DB, "made-up-b", BB, [("Made-up Other Co", "cc000000-0000-0000-0000-000000000283")], closed=[(CO.upper(), OLD)])
def exact():
    # the same EXACT name open on two computers: FY24-25 on A, FY25-26 on B; the link (its computer copied from the last report) on A
    reset(); beat(DA, "made-up-a", BA, [(CO, OLD)]); beat(DB, "made-up-b", BB, [(CO, GUID)])

print("== 1. RED: without 283")
cni(); fill(); fill(DB, BB)
ok(lg() == "" and pk() == "", "C&I's shape: nothing filled, nothing marked for an owner (%r, %r)" % (lg(), pk()))

if text:
    r = st.psql_text(text); ok(r.returncode == 0, "283 runs %s" % (r.stderr or "").strip()[-300:])
    r = st.psql_text(text); ok(r.returncode == 0, "283 runs twice (its comment) %s" % (r.stderr or "").strip()[-200:])
    db.sql("create or replace function public.tally_link_guid_pick_mark(p_firm uuid, p_device uuid, p_bridge text) returns integer language sql as $$ select 0 $$; comment on function public.tally_link_guid_pick_mark(uuid, uuid, text) is null")
    r = st.psql_text(text); ok(r.returncode != 0 and "nothing was changed" in (r.stderr or "").lower(), "over another text: refused, nothing changed (%s)" % (r.stderr or "").strip()[-120:])
    r = st.psql_text(open(M203).read()); r = st.psql_text(text); ok(r.returncode == 0, "283 over 203's text again %s" % (r.stderr or "").strip()[-200:])
    st.grants()

print("== 2. C&I's shape: an owner picks")
cni(); fill()
p = pk(); ok(lg() == "" and GUID in p and OLD in p, "pick marked with both GUIDs, never filled (%r, %s)" % (lg(), p[:110]))
job(1); ok(take() is None, "no posting handed out before an owner picks")
r = st.rpc(STAFF, "select tally_link_guid_pick(%s::uuid, %s)::text" % (q(BK), q(GUID)))
ok("_error" in r, "staff may not pick")
r = st.rpc(OWNER, "select tally_link_guid_pick(%s::uuid, %s)::text" % (q(BK), q(GUID)))
ok("_error" not in r and lg() == GUID and pk() == "", "an owner picks the new year (%s)" % str(r)[:100])
t = take(); ok(t is not None and t["g"] == GUID, "then the posting goes to that GUID on its computer: %s" % t)
job(2, dev=DB); ok(take(DB, BB) is None, "and never to the older company on the other computer")

print("== 3. the same exact name open on two computers")
for who in ((DA, BA), (DB, BB)):
    exact(); fill(*who)
    p = pk(); ok(lg() == "" and GUID in p and OLD in p, "beat of %s: pick marked, never filled (%r, %s)" % (who[1], lg(), p[:110]))
exact(); fill(); fill(DB, BB); job(3); job(4, dev=DB)
ok(take() is None and take(DB, BB) is None and lg() == "", "no posting handed out on either computer before an owner picks")
fill(); ok(pk() != "", "the mark stays on the next beat")

print("== 4. two clients, names differing only by case, one GUID seen")
reset(); beat(DA, "made-up-a", BA, [(CO, GUID)]); beat(DB, "made-up-b", BB, [])
db.sql("insert into tally_companies (firm_id, company, client_id, device_id, last_seen, book_id) values (%s, %s, 'c2', %s, now(), %s)" % (q(F), q(CO.upper()), q(DA), q(BK2)))
db.sql("insert into tally_links (firm_id, book_id, client_id, company_name, device_id, computer, posting_allowed, state) values (%s, %s, 'c2', %s, %s, 'SRV9', true, 'linked') on conflict (firm_id, book_id) do update set client_id = 'c2', state = 'linked', company_guid = null, guid_pick = null, how = 'person'" % (q(F), q(BK2), q(CO.upper()), q(DA)))
fill(); fill(DB, BB)
ok(lg() == "" and lg(BK2) == "", "neither link takes the GUID (%r, %r)" % (lg(), lg(BK2)))
ok(pk() == "" and pk(BK2) == "", "one GUID: nothing to pick (%r, %r)" % (pk(), pk(BK2)))

print("== 5. unchanged")
cni(); db.sql("update tally_links set how = 'auto' where book_id = %s" % q(BK)); fill()
ok(lg() == "" and pk() == "", "an auto link: not marked from another computer's beat (%r, %r)" % (lg(), pk()))
reset(); beat(DA, "made-up-a", BA, [(CO, GUID)]); beat(DB, "made-up-b", BB, []); n = fill()
ok(lg() == GUID and pk() == "", "one GUID firm-wide: 155's fill as before (%s %r)" % (n, lg()))
cni(); db.sql("update tally_links set company_guid = %s where book_id = %s" % (q(GUID), q(BK))); fill()
ok(pk() == "" and lg() == GUID, "a link with a GUID: never marked, never changed")

print("== 6. the facts that tell the companies apart (tally_link_guid_pick_facts)")
db.sql("""create table if not exists tally_vouchers (book_id uuid, firm_id uuid, guid text, day date, deleted_at timestamptz);
          create table if not exists tally_ledgers (book_id uuid, firm_id uuid, name text, deleted_at timestamptz);""")
db.sql("alter table tally_vouchers add column if not exists day date; alter table tally_vouchers add column if not exists deleted_at timestamptz; alter table tally_ledgers add column if not exists deleted_at timestamptz")
st.grants()
BKO = "b0000003-0000-0000-0000-000000000283"   # the older company's book (FY 2026-27 shape: 0 entries, 3 ledgers)
cni(); fill()
db.sql("delete from tally_vouchers where book_id in (%s, %s); delete from tally_ledgers where book_id in (%s, %s)" % (q(BK), q(BKO), q(BK), q(BKO)))
db.sql("insert into tally_sync_cursor (book_id, firm_id, company_guid) values (%s, %s, %s) on conflict (book_id) do update set company_guid = excluded.company_guid" % (q(BK), q(F), q(GUID)))
db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, '', %s, '2026-04-01') on conflict (book_id) do nothing" % (q(BKO), q(F), q(CO.upper())))
db.sql("insert into tally_sync_cursor (book_id, firm_id, company_guid) values (%s, %s, %s) on conflict (book_id) do update set company_guid = excluded.company_guid" % (q(BKO), q(F), q(OLD)))
db.sql("insert into tally_vouchers (book_id, firm_id, guid, day) select %s, %s, 'v' || i, date '2025-04-01' + i * 11 from generate_series(1, 24) i" % (q(BK), q(F)))
db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, deleted_at) values (%s, %s, 'gone', '2026-03-31', now())" % (q(BK), q(F)))
db.sql("insert into tally_ledgers (book_id, firm_id, name) select %s, %s, 'L' || i from generate_series(1, 19) i" % (q(BK), q(F)))
db.sql("insert into tally_ledgers (book_id, firm_id, name) select %s, %s, 'L' || i from generate_series(1, 3) i" % (q(BKO), q(F)))
r = st.rpc(STAFF, "select tally_link_guid_pick_facts(%s::uuid)::text" % q(BK))
fx = {x["guid"]: x for x in (r.get("picks") or [])} if isinstance(r, dict) else {}
ok(fx.get(GUID, {}).get("from") == "2025-04-01" and fx.get(GUID, {}).get("entries") == 24 and fx.get(GUID, {}).get("ledgers") == 19 and fx.get(GUID, {}).get("last") == "2025-12-21",
   "the new year: from 2025-04-01, 24 entries, 19 ledgers, last 21-Dec-2025 (a deleted entry not counted): %s" % fx.get(GUID))
ok(fx.get(OLD, {}).get("from") == "2026-04-01" and fx.get(OLD, {}).get("entries") == 0 and fx.get(OLD, {}).get("ledgers") == 3 and fx.get(OLD, {}).get("last") is None,
   "the older company: from 2026-04-01, 0 entries, 3 ledgers, no last entry: %s" % fx.get(OLD))
UNK = "dd000000-0000-0000-0000-000000000283"
db.sql("update tally_links set guid_pick = jsonb_build_object('guids', jsonb_build_array(%s, %s)) where book_id = %s" % (q(GUID), q(UNK), q(BK)))
r = st.rpc(STAFF, "select tally_link_guid_pick_facts(%s::uuid)::text" % q(BK)); fx = {x["guid"]: x for x in (r.get("picks") or [])} if isinstance(r, dict) else {}
ok(UNK in fx and fx[UNK].get("from") is None and fx[UNK].get("entries") == 0, "a GUID FinCom never read: nothing known (%s)" % fx.get(UNK))
r = st.rpc("00000000-0000-0000-0000-00000000dead", "select tally_link_guid_pick_facts(%s::uuid)::text" % q(BK))
ok(not r or r.get("picks") is None, "someone of no firm: nothing (%s)" % str(r)[:80])
r = st.rpc(STAFF, "select tally_link_guid_pick_facts(%s::uuid)::text" % q(BK), role="anon")
ok("_error" in r, "anon: refused")

print("\n%d failed" % len(fails) if fails else "\nall ok")
for w in fails: print("  - " + w)
sys.exit(1 if fails else 0)
