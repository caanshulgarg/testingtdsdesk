"""python3 tests/run_migration238.py - server/tally-cloud/migration-238-period-fetch-no-wait.sql (18-Dec-2026, branch
next-read-gaps). The read-gap scorecard: Tally's day counts ahead of FinCom's copy, every missing entry on a day the period
had counted but never handed out to fetch (231's fetch waits for the WHOLE year's count, and a day 197 holds for Tally's
slowness stays uncounted), and a day once done never read again when FinCom later held fewer entries than its count. On a
throwaway PostgreSQL (tests/tell_stand.py: port 31238 unless PG238_PORT, its data under /tmp/rg238 unless PG238_DIR, removed
after; never a real database), 221, 222 and 231 applied first, made-up firm, book and entries only. Written before the file.
  0. the file: one transaction, lock_timeout 10 s; add-only (one column added, one function replaced, nothing dropped,
     deleted, truncated or written by the file); names no real database; security definer, search_path public, pg_temp; 231's text with every
     changed line marked "238"; the guard knows staging's md5 of 231's text (and the stand runs that text); grants
     explicit (service_role only); runs twice; the guard stops it over another text; md5 printed
  1. a year counted but for 3 days 197 holds: the counted days missing entries are fetched (231: nothing handed at all)
  2. a year with uncounted days left: by day 2 counted + 1 fetched of 3; at night 20 + 10 of 30; nothing to fetch: the
     whole answer counts (as before); p_max 1: the count alone (as before)
  3. a done day whose count is more than FinCom holds live (an entry marked deleted since): fetched again, then after 6,
     12, 24... hours (refetch_n counts the re-reads); entries kept as seen (no ledger line) are not missing; an entry FinCom
     holds under another date is held (98's rule by GUID): never re-read; a locked month's done day never; a whole done day
     never handed again
  6. (the review of e644d0cac, 1) the reserved days to fetch come FIRST in the answer, so tally_days_claim (which asks for
     its room plus the days other bridges hold) and the beat (which keeps its room) never drop them; a day it drops gets
     its stamps back
  4. a locked month's counted day is marked to upload (222's words), not fetched, also while days are uncounted
  5. a day 197 holds is in neither list; each day listed once
RED_WITHOUT_238=1: the same checks without the file (they fail)."""
import os, re, sys, json, hashlib, datetime, difflib
os.environ["TMPDIR"] = os.environ.get("PG238_DIR") or "/tmp/rg238"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
RED = os.environ.get("RED_WITHOUT_238") == "1"
M231 = os.path.join(T.SQLDIR, "migration-231-period-next-once.sql")
M238 = os.path.join(T.SQLDIR, "migration-238-period-fetch-no-wait.sql")
STAGING_231_MD5 = "6dca0edae18dc640d85942ddf4d87024"     # md5(prosrc) of tally_period_next_paced as staging runs it (read 18-Dec-2026)
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M238).read() if os.path.exists(M238) and not RED else ""
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
ok(bool(text), "the migration file is there")
if text: print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M238), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "one transaction, lock_timeout 10 s")
body = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
alters = re.findall(r"\balter\s+table\s+[^;]*;", body)
ok(bool(text) and alters == ["alter table public.tally_period_days add column if not exists refetch_n smallint not null default 0;"]
   and not re.search(r"\b(drop|truncate|delete\s+from|insert\s+into|update|create\s+table)\b", body), "add-only: one column added (refetch_n), nothing dropped, truncated, deleted or written by the file itself (%s)" % alters)
ok(bool(text) and re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_period_next_paced"], "its one function only")
ok(bool(text) and not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
ok(bool(text) and low.count("security definer set search_path = public, pg_temp") == 1, "security definer, search_path public, pg_temp")
ok("revoke all on function public.tally_period_next_paced(uuid, integer, boolean) from public, anon, authenticated;" in text
   and "grant execute on function public.tally_period_next_paced(uuid, integer, boolean) to service_role;" in text, "grants explicit: service_role only")
def block(t, name):
    ms = [m.start() for m in re.finditer(r"create or replace function public\." + name + r"\(", t)]
    if not ms: return ""
    i = ms[-1]; m = re.compile(r"\$(\w*)\$").search(t, i); tag = m.group(0); k = t.index(tag, m.end()) + len(tag); return t[i:t.index(";", k) + 1]
d = [x for x in difflib.unified_diff(block(open(M231).read(), "tally_period_next_paced").split("\n"), block(text, "tally_period_next_paced").split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
bad = [x for x in d if x.startswith("+") and not re.search(r"--.*\b238\b", x) and not re.match(r"^\+\s*--", x)]
ok(bool(text) and d and not bad, "231's text with %d changed lines, each marked '238' (unmarked: %s)" % (len(d), bad[:2]))
ok(STAGING_231_MD5 in text, "the guard knows staging's md5 of 231's text")

st = T.build(int(os.environ.get("PG238_PORT") or 31238), with221=True, with222=True); db = st.db; j = st.j
def bye():
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
YEAR = [FY + datetime.timedelta(days=i) for i in range((TODAY - FY).days + 1)]
BK = "819d4a59-4cee-4bf7-8f8c-000000001238"
CG = "b20abc61-0000-4000-8000-79149af01238"
G = lambda mid: CG + "-%08x" % mid
def sql_err(s):
    try: db.sql(s); return ""
    except RuntimeError as e: return str(e)[-300:]
try:
    r = st.psql_text(open(M231).read()); ok(r.returncode == 0, "231 runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    md = db.one("select md5(prosrc) from pg_proc where oid = 'public.tally_period_next_paced(uuid,integer,boolean)'::regprocedure")
    ok(md == STAGING_231_MD5, "the stand runs staging's text of 231 (md5 %s)" % md)
    if text:
        r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-400:]))
        r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        g = db.one("select string_agg(privilege_type || ':' || grantee, ',' order by grantee) from information_schema.role_routine_grants where routine_name = 'tally_period_next_paced' and grantee in ('anon', 'authenticated', 'public', 'service_role')")
        ok(g == "EXECUTE:service_role", "execute: service_role only (%s)" % g)
        sec = db.one("select prosecdef::text || ' ' || array_to_string(proconfig, ',') from pg_proc where oid = 'public.tally_period_next_paced(uuid,integer,boolean)'::regprocedure")
        ok(sec == "true search_path=public, pg_temp", "security definer, search_path public, pg_temp on the stand (%s)" % sec)
        # the guard: another text is never replaced
        db.sql("comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'something else'")
        db.sql("create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb language sql as $x$ select '[]'::jsonb $x$")
        r = st.psql_text(text); ok(r.returncode != 0 and "not the text staging runs" in r.stderr, "the guard stops on another text (%s)" % r.stderr.strip()[-90:])
        db.sql("comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period fetch no wait (migration 238)'")
        r = st.psql_text(text); ok(r.returncode == 0, "238's own text (by its comment) runs again" + ("" if not r.returncode else ": " + r.stderr[-300:]))

    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on) values (%s, %s, 'c1', 'MADE UP TRADERS', %s, %s)" % (q(BK), q(F), q(FY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state, chosen_at) values (%s, %s, %s, 'going', now() - interval '3 days')" % (q(BK), q(F), q(FY.isoformat())))
    nxt = lambda mx=3, night=False: j("set role service_role; select tally_period_next_paced(%s::uuid, %d, %s)::text" % (q(BK), mx, "true" if night else "false"))
    def reset():
        db.sql("delete from tally_period_days where book_id = %s; delete from tally_period_day_retry where book_id = %s; delete from tally_vouchers where book_id = %s; delete from tally_month_locks where true" % (q(BK), q(BK), q(BK)) if db.one("select to_regclass('public.tally_month_locks')::text") else
               "delete from tally_period_days where book_id = %s; delete from tally_period_day_retry where book_id = %s; delete from tally_vouchers where book_id = %s" % (q(BK), q(BK), q(BK)))
    mid = [100]
    def counted(day, n, held=0, done=False, asked=None, seen=None):
        hs = []
        for _ in range(n): mid[0] += 1; hs.append([G(mid[0]), mid[0], mid[0] + 5000, "Receipt"])
        for h in hs[:held]:
            db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype) values (%s, %s, %s, %s, %d, 'Receipt')" % (q(BK), q(F), q(h[0]), q(day.isoformat()), h[2]))
        db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, via, counted_at, done_at, asked_at, seen) values (%s, %s, %s, %d, %d, %s::jsonb, 'day', now() - interval '1 day', %s, %s, %s::jsonb)"
               % (q(BK), q(F), q(day.isoformat()), n, held, q(json.dumps(hs)), "now() - interval '1 day'" if done else "null", q(asked) if asked else "null", q(json.dumps(seen or {}))))
        return hs
    def hold(day):   # 197: Tally was too slow for the day, held 24 hours
        db.sql("insert into tally_period_day_retry (book_id, firm_id, day, fails, first_at, last_at, retry_at, why) values (%s, %s, %s, 1, now(), now(), now() + interval '20 hours', 'over2s')" % (q(BK), q(F), q(day.isoformat())))
    days = lambda out: [(x.get("day"), x.get("fetch")) for x in (out if isinstance(out, list) else [])]
    ymd = lambda d_: d_.strftime("%Y%m%d")

    print("== 1. a year counted but for 3 days 197 holds: the counted days missing entries are fetched")
    reset()
    slow = YEAR[10:13]
    short = [YEAR[3], YEAR[5]]
    for dd in YEAR:
        if dd in slow: continue
        if dd in short: counted(dd, 4, held=0)
        else: counted(dd, 1, held=1, done=True)
    for dd in slow: hold(dd)
    o = nxt(3)
    ok(sorted(days(o)) == sorted([(ymd(x), True) for x in short]), "the two short counted days are fetched; the held days are not listed (%s)" % days(o))

    print("== 2. uncounted days left: a third of the answer fetches")
    reset()
    open_ = YEAR[-40:]                          # 40 newest days not counted yet
    short = [YEAR[1], YEAR[2], YEAR[3], YEAR[4], YEAR[6], YEAR[7], YEAR[8], YEAR[9], YEAR[11], YEAR[12], YEAR[13], YEAR[14]]
    for dd in YEAR[:-40]:
        if dd in short: counted(dd, 2, held=0)
        else: counted(dd, 1, held=1, done=True)
    o = nxt(3); f = [x for x in days(o) if x[1]]; c = [x for x in days(o) if not x[1]]
    ok(len(o) == 3 and len(f) == 1 and len(c) == 2 and f[0][0] == ymd(short[-1]) and all(x[0] in [ymd(z) for z in open_] for x in c),
       "by day: 2 counted + 1 fetched, the newest short day (%s)" % days(o))
    o = nxt(30, True); f = [x for x in days(o) if x[1]]; c = [x for x in days(o) if not x[1]]
    ok(len(o) == 30 and len(f) == 10 and len(c) == 20, "at night: 20 counted + 10 fetched of 30 (%d + %d)" % (len(c), len(f)))
    o = nxt(1); ok(len(o) == 1 and not o[0].get("fetch"), "p_max 1: the count alone (%s)" % days(o))
    db.sql("update tally_period_days set done_at = now() where book_id = %s and tally_n > 0" % q(BK))
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype) select %s, %s, h->>0, x.day, (h->>2)::bigint, 'Receipt' from tally_period_days x, jsonb_array_elements(x.heads) h where x.book_id = %s on conflict do nothing" % (q(BK), q(F), q(BK)))
    o = nxt(3); ok(len(o) == 3 and not any(x[1] for x in days(o)), "nothing to fetch: the whole answer counts, as before (%s)" % days(o))

    print("== 3. a done day FinCom now holds fewer entries of: fetched again, once in 6 hours")
    reset()
    for dd in YEAR: counted(dd, 1, held=1, done=True)
    gone = YEAR[20]
    db.sql("delete from tally_period_days where book_id = %s and day = %s; delete from tally_vouchers where book_id = %s and day = %s" % (q(BK), q(gone.isoformat()), q(BK), q(gone.isoformat())))
    hs = counted(gone, 3, held=3, done=True)
    db.sql("update tally_vouchers set deleted_at = now() where book_id = %s and guid = %s" % (q(BK), q(hs[1][0])))    # an empty Day Book marked it
    seenday = YEAR[21]
    db.sql("delete from tally_period_days where book_id = %s and day = %s; delete from tally_vouchers where book_id = %s and day = %s" % (q(BK), q(seenday.isoformat()), q(BK), q(seenday.isoformat())))
    hs2 = counted(seenday, 2, held=1, done=True, seen={})
    db.sql("update tally_period_days set seen = %s::jsonb where book_id = %s and day = %s" % (q(json.dumps({hs2[1][0]: hs2[1][2]})), q(BK), q(seenday.isoformat())))
    other = YEAR[22]       # its entry held under another date (moved in FinCom's copy): held by GUID, never re-read
    db.sql("delete from tally_period_days where book_id = %s and day = %s; delete from tally_vouchers where book_id = %s and day = %s" % (q(BK), q(other.isoformat()), q(BK), q(other.isoformat())))
    hs3 = counted(other, 1, held=1, done=True)
    db.sql("update tally_vouchers set day = %s where book_id = %s and guid = %s" % (q(YEAR[23].isoformat()), q(BK), q(hs3[0][0])))
    o = nxt(3)
    ok(days(o) == [(ymd(gone), True)], "the done day short by a deleted entry is fetched again; one short only by an entry kept as seen, or held under another date, is not (%s)" % days(o))
    def rn():
        try: return db.one("select refetch_n::text from tally_period_days where book_id = %s and day = %s" % (q(BK), q(gone.isoformat())))
        except RuntimeError: return "no refetch_n"
    ok(rn() == "1", "the re-read counted (refetch_n %s)" % rn())
    o = nxt(3); ok(days(o) == [], "not again within 6 hours (%s)" % days(o))
    db.sql("update tally_period_days set asked_at = now() - interval '7 hours' where book_id = %s and day = %s" % (q(BK), q(gone.isoformat())))
    o = nxt(3); ok(days(o) == [], "the second re-read waits 12 hours, not 6 (%s)" % days(o))
    db.sql("update tally_period_days set asked_at = now() - interval '13 hours' where book_id = %s and day = %s" % (q(BK), q(gone.isoformat())))
    o = nxt(3); ok(days(o) == [(ymd(gone), True)] and rn() == "2", "after 12 hours while still short (%s, refetch_n %s)" % (days(o), rn()))
    for k_, h_ in ((3, 25), (4, 49), (5, 97), (6, 193), (7, 193)):
        db.sql("update tally_period_days set asked_at = now() - interval '%d hours' where book_id = %s and day = %s" % (h_ - 2, q(BK), q(gone.isoformat())))
        a_ = days(nxt(3))
        db.sql("update tally_period_days set asked_at = now() - interval '%d hours' where book_id = %s and day = %s" % (h_, q(BK), q(gone.isoformat())))
        b_ = days(nxt(3))
        ok(a_ == [] and b_ == [(ymd(gone), True)], "re-read %d waits %d hours (before %s, after %s)" % (k_, h_ - 1, a_, b_))
    ok(rn() == "7", "never more often than every 192 hours after the 6th (refetch_n %s)" % rn())
    lockd = YEAR[24]       # a locked month's done day, short: never re-opened
    db.sql("delete from tally_period_days where book_id = %s and day = %s; delete from tally_vouchers where book_id = %s and day = %s" % (q(BK), q(lockd.isoformat()), q(BK), q(lockd.isoformat())))
    counted(lockd, 2, held=1, done=True)
    db.sql("insert into tally_month_locks (firm_id, client_id, book_id, month, locked_by) values (%s, 'c1', %s, %s, %s)" % (q(F), q(BK), q(lockd.replace(day=1).isoformat()), q(T.OWNER)))
    db.sql("update tally_period_days set asked_at = now() - interval '300 hours' where book_id = %s and day = %s" % (q(BK), q(gone.isoformat())))
    o = nxt(3); ok(ymd(lockd) not in [x[0] for x in days(o)], "a locked month's done day is never re-read (%s)" % days(o))
    db.sql("delete from tally_month_locks where book_id = %s" % q(BK))
    db.sql("update tally_vouchers set deleted_at = null where book_id = %s" % q(BK))
    db.sql("update tally_period_days set tally_n = 1, heads = heads - 1 where book_id = %s and day = %s" % (q(BK), q(lockd.isoformat())))
    db.sql("update tally_period_days set asked_at = now() - interval '300 hours' where book_id = %s and day = %s" % (q(BK), q(gone.isoformat())))
    o = nxt(3); ok(days(o) == [], "a whole done day is never handed again (%s)" % days(o))

    print("== 4. a locked month's day is marked to upload, not fetched, also while days are uncounted")
    reset()
    lockd = YEAR[2]
    for dd in YEAR[:-5]:
        if dd == lockd: counted(dd, 2, held=0)
        else: counted(dd, 1, held=1, done=True)
    lk = sql_err("insert into tally_month_locks (firm_id, client_id, book_id, month, locked_by) values (%s, 'c1', %s, %s, %s)" % (q(F), q(BK), q(lockd.replace(day=1).isoformat()), q(T.OWNER)))
    if lk: lk = sql_err("create or replace function public.tally_month_locked(p_book uuid, p_days date[]) returns date language sql stable as $x$ select d from unnest(p_days) d where d = %s::date limit 1 $x$" % q(lockd.isoformat()))
    o = nxt(3)
    w = db.one("select coalesce(upload_why, '') || '|' || coalesce(upload_words, '') from tally_period_days where book_id = %s and day = %s" % (q(BK), q(lockd.isoformat())))
    ok(not any(x[1] for x in days(o)) and w.startswith("locked|FinCom did not bring in") and "Unlock the month" in w, "marked to upload with 222's words, not fetched (%s; %s)" % (days(o), w[:60]))

    print("== 5. a day 197 holds is in neither list; each day listed once")
    reset()
    for dd in YEAR[:-3]: counted(dd, 2, held=0)
    for dd in YEAR[-3:]: hold(dd)
    hold(YEAR[-4]); hold(YEAR[-5])
    o = nxt(30, True); ds = [x[0] for x in days(o)]
    held = {ymd(x) for x in YEAR[-5:]}
    ok(len(o) == 30 and not (set(ds) & held) and len(ds) == len(set(ds)), "30 days, none held, none twice (%d listed, %d held among them)" % (len(ds), len(set(ds) & held)))

    print("== 6. the reserved days to fetch come first: the claim (room + others) and the beat (its room) keep them")
    reset()
    open_ = YEAR[-40:]
    short = [YEAR[1], YEAR[2]]
    for dd in YEAR[:-40]:
        if dd in short: counted(dd, 2, held=0, done=True)
        else: counted(dd, 1, held=1, done=True)
    db.sql("update tally_period_days set asked_at = now() - interval '7 hours' where book_id = %s" % q(BK))
    o = nxt(4); ds6 = days(o)
    ok(len(ds6) == 4 and ds6[0][1] is True, "p_max 4 (the room 3 plus another bridge's claim): the reserved day to fetch is first (%s)" % ds6)
    # the real claim: the room 3, another bridge of another computer holding one day (others = 1)
    reset()
    for dd in YEAR[:-40]:
        if dd in short: counted(dd, 2, held=0, done=True)
        else: counted(dd, 1, held=1, done=True)
    db.sql("update tally_period_days set asked_at = now() - interval '7 hours' where book_id = %s" % q(BK))
    DV, DV2, BR, BR2 = "dddddddd-0000-4000-8000-00000000a238", "dddddddd-0000-4000-8000-00000000b238", "go-0000aa111238", "go-0000aa222238"
    NOWS = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")
    for dv, br in ((DV, BR), (DV2, BR2)):
        info = {"bridges": {br: {"at": NOWS, "version": "2.5.21", "cos": [["MADE UP TRADERS", CG]], "tallyState": "open"}}}
        db.sql("insert into tally_devices (id, firm_id, name, key_hash, info, period_fetch, last_seen) values (%s, %s, %s, %s, %s::jsonb, true, now()) on conflict (id) do nothing" % (q(dv), q(F), q("MADEUP-" + br), q("kh-" + br), q(json.dumps(info))))
        db.sql("insert into tally_bridge_ids (bridge_id, device_id, firm_id) values (%s, %s, %s)" % (q(br), q(dv), q(F)))
    db.sql("insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, state, linked_at) values (%s, %s, 'c1', %s, 'MADE UP TRADERS', 'linked', now() - interval '9 days')" % (q(F), q(BK), q(CG)))
    serving = db.one("select count(*) from jsonb_array_elements(tally_read_serving(%s, %s))" % (q(F), q(BK)))
    ok(serving == "2", "(step) both bridges serve the book (%s)" % serving)
    db.sql("insert into tally_work_claims (firm_id, book_id, kind, unit, device_id, bridge_id, claimed_at, until) values (%s, %s, 'period', '19990101', %s, %s, now(), now() + interval '5 minutes')" % (q(F), q(BK), q(DV2), q(BR2)))
    got = j("set role service_role; select tally_days_claim(%s, %s, %s, %s, 'period', 3, false, true)::text" % (q(F), q(BK), q(DV), q(BR)))
    gd = days(got)
    ok(len(gd) == 3 and any(x[1] for x in gd), "the claim (room 3, others 1, so 4 asked): 3 handed, the day to fetch among them (%s)" % gd)
    left = [x for x in short if ymd(x) not in [y[0] for y in gd]]
    st_ = {ymd(x): db.one("select coalesce(asked_at::text, 'null') from tally_period_days where book_id = %s and day = %s" % (q(BK), q(x.isoformat()))) for x in short}
    ok(all(st_[ymd(x)] != "null" and st_[ymd(x)] < str(datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=6)) for x in left) or not left,
       "a day the claim did not hand out keeps its old stamp, so it is not made to wait 6 hours (%s)" % st_)
finally:
    bye()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
