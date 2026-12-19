"""python3 tests/run_migration250.py - server/tally-cloud/migration-250-auto-read-unread.sql (19-Dec-2026, branch
next-auto-read). On a throwaway PostgreSQL (tests/tell_stand.py: port 31250 unless PG250_PORT, its data under /tmp/rg250 unless
PG250_DIR, removed after; never a real database), the real chain with 221, 222, 231 and 238 applied first; made-up firm,
book and entries only.
  0. the file: one transaction, lock_timeout 10 s; add-only; names no real database; security definer, search_path public,
     pg_temp; 238's text with every changed line marked "250"; the guard knows staging's md5 of 238's text (and the stand
     runs that text); grants explicit; runs twice; the guard stops it over another text; md5 printed
  1. a one-day answer (p_max 1) with days to count and to fetch: count and fetch turn by turn (238: the count alone)
  2. the daytime catch-up (p_max 30 by day, p_night false): 20 counted + 10 fetched, the pace still "day"; 238's 3-day
     answer unchanged (2 + 1)
  3. tally_unread_status: the entries not held (98's rule by GUID: an entry held under another date counts as held; one
     kept as seen too), the first and last such day; days marked to upload left out; a member of the firm may read it,
     another firm's member not; none left: n 0"""
import os, re, sys, json, hashlib, datetime, difflib
os.environ["TMPDIR"] = os.environ.get("PG250_DIR") or "/tmp/rg250"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
M231 = os.path.join(T.SQLDIR, "migration-231-period-next-once.sql")
M238 = os.path.join(T.SQLDIR, "migration-238-period-fetch-no-wait.sql")
M250 = os.path.join(T.SQLDIR, "migration-250-auto-read-unread.sql")
STAGING_238_MD5 = "d51f0001e19cda550480e982da2fbddb"     # md5(prosrc) of tally_period_next_paced as staging runs it (238)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M250).read(); low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M250), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "one transaction, lock_timeout 10 s")
body = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
alters = re.findall(r"\balter\s+table\s+[^;]*;", body)
ok(alters == ["alter table public.tally_period_pulls add column if not exists fetch_turn boolean not null default false;"]
   and not re.search(r"\b(drop|truncate|delete\s+from|insert\s+into|update|create\s+table)\b", body), "add-only: one column added, nothing dropped or written (%s)" % alters)
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_period_next_paced", "tally_unread_status"], "its two functions only")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
ok(low.count("security definer set search_path = public, pg_temp") == 2, "security definer, search_path public, pg_temp")
def block(t, name):
    i = t.index("create or replace function public." + name + "("); m = re.compile(r"\$(\w*)\$").search(t, i); tag = m.group(0); k = t.index(tag, m.end()) + len(tag); return t[i:t.index(";", k) + 1]
d = [x for x in difflib.unified_diff(block(open(M238).read(), "tally_period_next_paced").split("\n"), block(text, "tally_period_next_paced").split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
bad = [x for x in d if x.startswith("+") and not re.search(r"--.*\b250\b", x)]
ok(d and not bad, "238's text with %d changed lines, each marked '250' (unmarked: %s)" % (len(d), bad[:2]))
ok(STAGING_238_MD5 in text, "the guard knows staging's md5 of 238's text")

st = T.build(int(os.environ.get("PG250_PORT") or 31250), with221=True, with222=True); db = st.db; j = st.j
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
YEAR = [FY + datetime.timedelta(days=i) for i in range((TODAY - FY).days + 1)]
BK = "819d4a59-4cee-4bf7-8f8c-000000001250"
CG = "b20abc61-0000-4000-8000-79149af01250"
G = lambda mid: CG + "-%08x" % mid
try:
    for path in (M231, M238):
        r = st.psql_text(open(path).read()); ok(r.returncode == 0, os.path.basename(path) + " runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    md = db.one("select md5(prosrc) from pg_proc where oid = 'public.tally_period_next_paced(uuid,integer,boolean)'::regprocedure")
    ok(md == STAGING_238_MD5, "the stand runs staging's text of 238 (md5 %s)" % md)
    r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-400:]))
    r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    for fn, want in (("tally_period_next_paced", "EXECUTE:service_role"), ("tally_unread_status", "EXECUTE:authenticated,EXECUTE:service_role")):
        g = db.one("select string_agg(privilege_type || ':' || grantee, ',' order by grantee) from information_schema.role_routine_grants where routine_name = %s and grantee in ('anon', 'authenticated', 'public', 'service_role')" % q(fn))
        ok(g == want, "%s grants: %s" % (fn, g))
    db.sql("comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'something else'")
    db.sql("create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb language sql as $x$ select '[]'::jsonb $x$")
    r = st.psql_text(text); ok(r.returncode != 0 and "not the text staging runs" in r.stderr, "the guard stops on another text (%s)" % r.stderr.strip()[-90:])
    db.sql("comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period one-day turn (migration 250)'")
    r = st.psql_text(text); ok(r.returncode == 0, "250's own text (by its comment) runs again" + ("" if not r.returncode else ": " + r.stderr[-300:]))

    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on) values (%s, %s, 'c1', 'MADE UP TRADERS', %s, %s)" % (q(BK), q(F), q(FY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state, chosen_at) values (%s, %s, %s, 'going', now() - interval '3 days')" % (q(BK), q(F), q(FY.isoformat())))
    nxt = lambda mx=3, night=False: j("set role service_role; select tally_period_next_paced(%s::uuid, %d, %s)::text" % (q(BK), mx, "true" if night else "false"))
    def reset(): db.sql("delete from tally_period_days where book_id = %s; delete from tally_vouchers where book_id = %s" % (q(BK), q(BK)))
    mid = [100]
    def counted(day, n, held=0, done=False, upload=False):
        hs = []
        for _ in range(n): mid[0] += 1; hs.append([G(mid[0]), mid[0], mid[0] + 5000, "Receipt"])
        for h in hs[:held]:
            db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype) values (%s, %s, %s, %s, %d, 'Receipt')" % (q(BK), q(F), q(h[0]), q(day.isoformat()), h[2]))
        db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, via, counted_at, done_at, upload_at, seen) values (%s, %s, %s, %d, %d, %s::jsonb, 'day', now() - interval '1 day', %s, %s, '{}'::jsonb)"
               % (q(BK), q(F), q(day.isoformat()), n, held, q(json.dumps(hs)), "now() - interval '1 day'" if done else "null", "now()" if upload else "null"))
        return hs
    days = lambda out: [(x.get("day"), x.get("fetch")) for x in (out if isinstance(out, list) else [])]

    print("== 1. a one-day answer turns between count and fetch")
    reset()
    short = YEAR[1:13]
    for dd in YEAR[:-40]: counted(dd, 2, held=0) if dd in short else counted(dd, 1, held=1, done=True)
    turns = [days(nxt(1)) for _ in range(4)]
    kinds = [t[0][1] if len(t) == 1 else None for t in turns]
    ok(kinds in ([True, False, True, False], [False, True, False, True]), "count and fetch in turn (%s)" % turns)

    print("== 2. the daytime catch-up: 30 by day, a third fetched, the pace still day")
    o = nxt(30, False); f = [x for x in days(o) if x[1]]; c = [x for x in days(o) if not x[1]]
    ok(len(o) == 30 and len(f) == 10 and len(c) == 20, "by day, 30 asked: 20 counted + 10 fetched (%d + %d)" % (len(c), len(f)))
    ok(db.one("select pace from tally_period_pulls where book_id = %s" % q(BK)) == "day", "the status line's pace stays day")
    db.sql("update tally_period_days set asked_at = null where book_id = %s" % q(BK))
    o = nxt(3); ok(len(o) == 3 and sum(1 for x in days(o) if x[1]) == 1, "238's 3-day answer unchanged: 2 + 1 (%s)" % days(o))

    print("== 3. tally_unread_status")
    reset()
    a, b, c_, up, moved = YEAR[3], YEAR[9], YEAR[5], YEAR[7], YEAR[6]
    counted(a, 5, held=2)                    # 3 not read
    counted(b, 4, held=3, done=True)          # 1 not read
    counted(c_, 2, held=2, done=True)         # whole
    counted(up, 6, held=0, upload=True)       # marked to upload: its own words
    hs = counted(moved, 1, held=1, done=True)
    db.sql("update tally_vouchers set day = %s where book_id = %s and guid = %s" % (q(YEAR[8].isoformat()), q(BK), q(hs[0][0])))     # held under another date
    me = lambda: j("select tally_unread_status(%s::uuid)::text" % q(BK), uid=T.STAFF, role="authenticated")
    u = me()
    ok(u.get("n") == 4 and u.get("from") == a.strftime("%Y%m%d") and u.get("to") == b.strftime("%Y%m%d"), "4 entries, first and last day (%s)" % u)
    OUT = "12121212-0000-4000-8000-000000000250"; OF = "13131313-0000-4000-8000-000000000250"
    db.sql("insert into firms values (%s, 'Other Made-up Firm'); insert into members values (%s, %s, 'Other', 'owner', true)" % (q(OF), q(OUT), q(OF)))
    x = j("select tally_unread_status(%s::uuid)::text" % q(BK), uid=OUT, role="authenticated")
    ok("_error" in x and "not allowed" in x["_error"], "another firm's member: not allowed (%s)" % str(x)[:80])
    db.sql("update tally_vouchers set deleted_at = null where book_id = %s" % q(BK))
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype) select %s, %s, h->>0, x.day, (h->>2)::bigint, 'Receipt' from tally_period_days x, jsonb_array_elements(x.heads) h where x.book_id = %s on conflict do nothing" % (q(BK), q(F), q(BK)))
    u = me(); ok(u.get("n") == 0 and u.get("from") is None, "all read: n 0, the line clears (%s)" % u)
finally:
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
