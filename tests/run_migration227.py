"""python3 run_migration227.py - server/tally-cloud/migration-227-post-readback-once.sql (03-Dec-2026, branch next-fix-post-readback).
The fault (staging, one book): the check of today's date was stopped by the bridge (over2s), so 222 held its check day back
(tally_check_days: done_at and upload_at empty, tries 2, last_why dayRetry, next_at about 3 hours ahead). A voucher dated
today was then posted and taken by Tally; the posting queued the day for its read back (tally_light_days, why 'post',
handed_at empty: 182 / 201). 226's line in tally_gap_front's light days keeps out every day whose check day is held back,
so the posted entry did not come back until the old hold was over (and longer if that retry failed again).
227: a day posted on AFTER its check day's last hand-out, and not handed since that post, gets ONE read back at the light
pace (idle, tally_light_may, one light day); its hand-out stamps handed_at, so once it is handed (or fails again) 226's hold
applies as before. A parked day (its book no longer linked) never; a day 197 holds (tally_period_day_retry, which
tally-ingest leaves out) not until that hold is over.
On a throwaway PostgreSQL (tests/tell_stand.py with 221, 222, then 226: staging's functions), made-up firm, book and
entries only. Written before the file.
  0. the file: one transaction, lock_timeout 10 s; add-only; names no real database; security definer with search_path
     public, pg_temp; 226's tally_gap_front with every changed line marked "227"; the guard knows 226's md5 (and stops over
     another text); grants as live (service_role only); runs twice
  a. a held-back check day posted on after its last try: handed once, at the light pace
  b. not handed again right after (nor 40 minutes on) and not after the attempt failed (tally_autoday_pickup over2s, which
     counts no try for it: h below): the hold applies again; a NEW post after that attempt earns one more
  c. a held-back day with no new post: still not handed (226 kept)
  d. a post queued BEFORE the last try: not handed early
  e. a parked day: not handed even with a new post; once linked again (parked_at cleared) the new post is read back
  f. the pace as before: not idle, a posting waiting, tally_light_may false: nothing; a 'fill' light day held back: not
     handed; a day 197 holds: not handed until that hold is over
  g. (03-Dec-2026, the owner's "fix bridge hold") the item of a 'post' light day carries "posted": the post's own time
     (tally_light_days.queued_at, UTC); a new post: a new mark; a 'fill' light day or a gap day: none. Bridge 2.5.23 reads
     a day so marked ONCE despite its own 24-hour hold; older bridges ignore the key
  h. the review's missing case (197's retry_at over, the check day held back, the bridge's own 24 hours still on): an older
     bridge refuses the posted day (dayRetry): tally_autoday_pickup counts nothing (tries and next_at as they were) and it
     is not handed again; a dayRetry of an ordinary hand-out counts as before (222)
  i. the posted one-off stopped at 2 s (tally_period_day_stop): nothing counted (197's fails and retry_at, the check day's
     tries and next_at as they were); a stop of an ordinary hand-out counts as before; any other slow word no escalation
  j. 226 run again after 227: refused, 227's text kept (226's guard knew any text with "-- 226")
RED_WITHOUT_227=1: the same checks without the file (a, the second half of b, e and the end of f fail)."""
import os, re, sys, json, hashlib, datetime, difflib
os.environ["TMPDIR"] = os.environ.get("PG227_DIR") or "/tmp/pgs-pr/m227"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
RED = os.environ.get("RED_WITHOUT_227") == "1"
M226 = os.path.join(T.SQLDIR, "migration-226-front-days-wait.sql")
M227 = os.path.join(T.SQLDIR, "migration-227-post-readback-once.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M227).read() if os.path.exists(M227) and not RED else ""
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
ok(bool(text), "the migration file is there")
if text: print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M227), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "one transaction, lock_timeout 10 s")
body = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
ok(bool(text) and not re.search(r"\b(truncate|drop|alter\s+table|create\s+table|create\s+index|delete\s+from|insert\s+into|update\s+\w)", body), "add-only: no table, row or index changed by the file itself")
ok(not re.search(r"supabase\.co|\.supabase\.|https?://|project[_ ]ref", low), "names no real database")
nfn = len(re.findall(r"create or replace function public\.", text))
ok(bool(text) and nfn == 3 and low.count("security definer set search_path = public, pg_temp") == nfn, "three functions (tally_gap_front, tally_autoday_pickup, tally_period_day_stop), each security definer with search_path public, pg_temp")
def block(t, name, args=None):
    ms = [m.start() for m in re.finditer(r"create or replace function public\." + name + r"\(" + (re.escape(args) if args else ""), t)]
    if not ms: return ""
    i = ms[-1]; m = re.compile(r"\$(\w*)\$").search(t, i); tag = m.group(0); k = t.index(tag, m.end()) + len(tag); return t[i:t.index(";", k) + 1]
GF = "p_book uuid, p_max integer, p_idle boolean)"
old, new = block(open(M226).read(), "tally_gap_front", GF), block(text, "tally_gap_front", GF)
d = [x for x in difflib.unified_diff(old.split("\n"), new.split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
bad = [x for x in d if x.startswith("+") and not re.search(r"--.*\b227\b", x) and not re.match(r"^\+\s*--", x)]
ok(bool(new) and bool(d) and not bad, "tally_gap_front: 226's text with %d changed lines, each marked '227' (unmarked: %s)" % (len(d), bad[:1]))
gone = [x for x in d if x.startswith("-")]
ok(len(gone) == 1 and "226: not while its check day is held back" in gone[0], "only 226's hold line of the light days is replaced (%s)" % [x.strip()[:60] for x in gone[:2]])
M222 = os.path.join(T.SQLDIR, "migration-222-tally-autoday.sql")
for fn, args in (("tally_autoday_pickup", "p_book uuid, p_day date, p_code text)"), ("tally_period_day_stop", "p_book uuid, p_day date, p_why text)")):
    o2, n2 = block(open(M222).read(), fn, args), block(text, fn, args)
    d2 = [x for x in difflib.unified_diff(o2.split("\n"), n2.split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
    bad2 = [x for x in d2 if x.startswith("+") and not re.search(r"--.*\b227\b", x) and not re.match(r"^\+\s*--", x)]
    ok(bool(n2) and bool(d2) and not bad2 and not [x for x in d2 if x.startswith("-")], "%s: 222's text with %d lines added, each marked '227', none taken out (unmarked: %s)" % (fn, len(d2), bad2[:1]))
ok(bool(new) and "'posted'" in new, "tally_gap_front: a 'post' light day's item carries posted")
for g in ("revoke all on function public.tally_gap_front(uuid, integer, boolean) from public, anon, authenticated;", "grant execute on function public.tally_gap_front(uuid, integer, boolean) to service_role;",
          "revoke all on function public.tally_autoday_pickup(uuid, date, text) from public, anon, authenticated;", "grant execute on function public.tally_autoday_pickup(uuid, date, text) to service_role;",
          "revoke all on function public.tally_period_day_stop(uuid, date, text) from public, anon, authenticated;", "grant execute on function public.tally_period_day_stop(uuid, date, text) to service_role;"):
    ok(g in text, "grants as live: " + g[:100])

st = T.build(int(os.environ.get("PG227_PORT") or 31227), with221=True, with222=True); db = st.db; j = st.j
def bye():
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
D = lambda n: TODAY - datetime.timedelta(days=n)
d8 = lambda x: x.strftime("%Y%m%d")
BK, CG = "819d4a59-4cee-4bf7-8f8c-000000001227", "b20abc61-0000-4000-8000-79149af01227"
DA = "dddddddd-0000-4000-8000-00000000a227"
CO = "MADE UP TRADERS 227"
try:
    r = st.psql_text(open(M226).read()); ok(r.returncode == 0, "226 runs on the stand (staging's text)" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    db.sql("insert into tally_devices (id, firm_id, name, key_hash, info, period_fetch, last_seen) values (%s, %s, 'MADEUP-PC1', 'kh227', '{}'::jsonb, true, now())" % (q(DA), q(F)))
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on) values (%s, %s, 'c1', %s, %s, %s)" % (q(BK), q(F), q(CO), q(FY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    db.sql("insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, state, linked_at, device_id) values (%s, %s, 'c1', %s, %s, 'linked', now() - interval '3 days', %s)" % (q(F), q(BK), q(CG), q(CO), q(DA)))
    db.sql("insert into tally_check_runs (book_id, firm_id, chosen_at, state) values (%s, %s, now() - interval '2 days', 'going')" % (q(BK), q(F)))
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state) values (%s, %s, %s, 'going')" % (q(BK), q(F), q(FY.isoformat())))
    if text:
        h = db.one("select md5(pg_get_functiondef('public.tally_gap_front(uuid,integer,boolean)'::regprocedure))")
        ok(h in text and h == "5c1e687c3991128cf6f859d420b64433", "the guard knows the md5 the stand runs after 226, staging's (%s)" % h)
        for fn in ("tally_autoday_pickup(uuid,date,text)", "tally_period_day_stop(uuid,date,text)"):
            h2 = db.one("select md5(pg_get_functiondef('public.%s'::regprocedure))" % fn)
            ok(h2 in text, "the guard knows %s's md5 as 222 makes it (%s)" % (fn, h2))
        for i in (1, 2):
            r = st.psql_text(text); ok(r.returncode == 0, "runs (%s time)%s" % ("first" if i == 1 else "second", "" if not r.returncode else ": " + r.stderr[-300:]))
        can = lambda fn, role: db.one("select has_function_privilege(%s, %s, 'execute')" % (q(role), q(fn)))
        for fn in ("public.tally_gap_front(uuid,integer,boolean)", "public.tally_autoday_pickup(uuid,date,text)", "public.tally_period_day_stop(uuid,date,text)"):
            ok(can(fn, "service_role") == "t" and can(fn, "authenticated") == "f" and can(fn, "anon") == "f" and can(fn, "public") == "f", fn + ": service_role only")
            ok(db.one("select p.prosecdef and p.proconfig::text like '%%search_path=public, pg_temp%%' and p.prosrc like '%%-- 227%%' from pg_proc p where p.oid = %s::regprocedure" % q(fn)) == "t", fn + ": 227's, security definer, search_path public, pg_temp as run")
        ok(db.one("select prosrc like '%%auth.role() <> ''service_role''%%' from pg_proc where oid = 'public.tally_autoday_pickup(uuid,date,text)'::regprocedure") == "t"
           and db.one("select prosrc like '%%tally_service_or_owner()%%' from pg_proc where oid = 'public.tally_period_day_stop(uuid,date,text)'::regprocedure") == "t", "each function keeps its own role check (auth.role(), tally_service_or_owner)")
        # the guard over a text that is neither 226's nor 227's
        g = re.search(r"do \$guard\$.*?end \$guard\$;", text, re.S).group(0)
        db.sql("create or replace function public.tally_gap_front(p_book uuid, p_max integer, p_idle boolean) returns jsonb language sql security definer set search_path = public, pg_temp as $f$ select '[]'::jsonb $f$")
        r = st.psql_text("begin;\n" + g + "\nrollback;"); ok(r.returncode != 0 and "tally_gap_front" in r.stderr and "Nothing was changed" in r.stderr, "the guard stops it over a tally_gap_front that is neither 226's nor 227's (%s)" % r.stderr.strip()[-120:])
        r = st.psql_text(text); ok(r.returncode != 0, "the file is refused then")
        db.sql(block(open(M226).read(), "tally_gap_front", GF))
        r = st.psql_text(text); ok(r.returncode == 0, "and runs again over 226's text" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        for fn, args, sig in (("tally_autoday_pickup", "p_book uuid, p_day date, p_code text)", "(p_book uuid, p_day date, p_code text)"), ("tally_period_day_stop", "p_book uuid, p_day date, p_why text)", "(p_book uuid, p_day date, p_why text)")):
            db.sql("create or replace function public.%s%s returns jsonb language sql security definer set search_path = public, pg_temp as $f$ select '{}'::jsonb $f$" % (fn, sig))
            r = st.psql_text("begin;\n" + g + "\nrollback;"); ok(r.returncode != 0 and fn in r.stderr and "Nothing was changed" in r.stderr, "the guard stops it over a %s that is neither 222's nor 227's (%s)" % (fn, r.stderr.strip()[-120:]))
            db.sql(block(open(M222).read(), fn, args))
        r = st.psql_text(text); ok(r.returncode == 0, "and runs again over 222's texts" + ("" if not r.returncode else ": " + r.stderr[-300:]))

    T0 = TODAY
    def reset():
        db.sql("delete from tally_check_days where book_id = %s; delete from tally_light_days where book_id = %s; delete from tally_light_pace where book_id = %s; delete from tally_period_day_retry where book_id = %s; delete from tally_post_jobs where firm_id = %s"
               % (q(BK), q(BK), q(BK), q(BK), q(F)))
    def pace_free():
        db.sql("update tally_light_pace set last_at = null, last_day = null, hour_n = 0, day_n = 0 where book_id = %s" % q(BK))
    def gap_front(idle=True, free=True):
        if free: pace_free()
        r = j("select tally_gap_front(%s, 3, %s)::text" % (q(BK), "true" if idle else "false"), role="service_role")
        return [x.get("day") for x in r] if isinstance(r, list) else ["error: %s" % r]
    def held(day, asked_ago="1 hour", tries=2, next_in="3 hours", why="dayRetry", parked=False, source="check"):
        db.sql("""insert into tally_check_days (book_id, firm_id, day, source, queued_at, asked_at, first_asked_at, tries, next_at, last_why, parked_at)
                  values (%s, %s, %s, %s, now() - interval '5 hours', now() - interval %s, now() - interval '5 hours', %d, now() + interval %s, %s, %s)"""
               % (q(BK), q(F), q(day.isoformat()), q(source), q(asked_ago), tries, q(next_in), q(why), "now() - interval '10 minutes'" if parked else "null"))
    njob = [0]
    def post(day):
        """a posting of a voucher dated day, taken by Tally: the real read-back trigger queues the light day"""
        njob[0] += 1
        jid = "00000000-0000-4000-8000-%012d" % (227000 + njob[0])
        db.sql("""insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status) values (%s, %s, 'c1', %s, %s::jsonb, 1, 'running');
                  update tally_post_jobs set status = 'done', updated_at = now() - interval '31 minutes' where id = %s"""
               % (q(jid), q(F), q(CO), q(json.dumps({"vouchers": [{"id": "made-up-v227-%d" % njob[0], "xml": "<VOUCHER><DATE>%s</DATE><NARRATION>made up</NARRATION></VOUCHER>" % d8(day)}]})), q(jid)))
    def light(day, col):
        return db.one("select %s from tally_light_days where book_id = %s and day = %s" % (col, q(BK), q(day.isoformat())))
    def chk(day, col):
        return db.one("select %s from tally_check_days where book_id = %s and day = %s" % (col, q(BK), q(day.isoformat())))

    print("== a. a held-back check day posted on after its last try: handed once")
    reset(); held(T0); post(T0)
    ok(light(T0, "why") == "post" and light(T0, "handed_at") in (None, ""), "the posting queued the day's read back (why post, not handed)")
    got = gap_front()
    ok(got == [d8(T0)], "the posted day is handed out at once, though its check day waits 3 hours (%s)" % got)
    ok(light(T0, "handed_at") not in (None, ""), "its hand-out is stamped (handed_at)")
    ok(chk(T0, "tries") == "2" and db.one("select next_at > now() + interval '2 hours' from tally_check_days where book_id = %s and day = %s" % (q(BK), q(T0.isoformat()))) == "t",
       "the check day keeps its tries and its hold (nothing of 222's count changed by the hand-out)")
    ok(db.one("select last_day from tally_light_pace where book_id = %s" % q(BK)) == T0.isoformat(), "the light pace took it (tally_light_took)")

    print("== b. not again right after; the hold applies again after a failed attempt; a new post earns one more")
    got = gap_front()
    ok(got == [], "right after: not handed again (%s)" % got)
    r = j("select tally_autoday_pickup(%s, %s, 'over2s')::text" % (q(BK), q(T0.isoformat())), role="service_role")
    ok(isinstance(r, dict) and r.get("tries") == 2, "the attempt fails (the bridge's word over2s): no try counted for the posted one-off, tries 2 (227 c) (%s)" % r)
    db.sql("update tally_light_days set handed_at = now() - interval '40 minutes' where book_id = %s" % q(BK))
    got = gap_front()
    ok(got == [], "40 minutes on (182's 30-minute re-hand), its check not done but held back: not handed (%s)" % got)
    for k in range(3):
        got = gap_front()
        ok(got == [], "beat %d after the failure: not handed (the hold applies again) (%s)" % (k + 1, got))
    post(T0)
    got = gap_front()
    ok(got == [d8(T0)], "a NEW post after that attempt: one more read back (%s)" % got)
    got = gap_front()
    ok(got == [], "and again only once (%s)" % got)

    print("== c. a held-back day with no new post: still not handed (226)")
    reset(); C1 = D(1)
    held(C1, asked_ago="20 minutes")
    db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at, handed_at) values (%s, %s, %s, 'post', now() - interval '2 hours', now() - interval '1 hour')" % (q(BK), q(F), q(C1.isoformat())))
    got = gap_front()
    ok(got == [], "a posted day already handed, its check held back since: not handed (%s)" % got)
    db.sql("update tally_check_days set next_at = now() - interval '1 minute' where book_id = %s" % q(BK))
    got = gap_front()
    ok(got == [d8(C1)], "once its hold is over: handed as before (%s)" % got)

    print("== d. a post queued BEFORE the last try: not handed early")
    reset(); D1 = D(2)
    held(D1, asked_ago="1 hour")
    db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at, handed_at) values (%s, %s, %s, 'post', now() - interval '2 hours', null)" % (q(BK), q(F), q(D1.isoformat())))
    got = gap_front()
    ok(got == [], "posted 2 hours ago, its check day last tried an hour ago and held back: not handed (%s)" % got)

    print("== e. a parked day (its book no longer linked)")
    reset(); E1 = D(3)
    held(E1, parked=True); post(E1)
    got = gap_front()
    ok(got == [], "parked, with a new post: not handed (%s)" % got)
    db.sql("update tally_check_days set parked_at = null where book_id = %s" % q(BK))
    got = gap_front()
    ok(got == [d8(E1)], "linked again (parked_at cleared), its hold still ahead: the post is read back once (%s)" % got)

    print("== f. the pace and the stops as before")
    reset(); held(T0); post(T0)
    got = gap_front(idle=False)
    ok(got == [], "the computer not idle: nothing (%s)" % got)
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status, updated_at) values ('00000000-0000-4000-8000-000000227999', %s, 'c1', %s, '{}'::jsonb, 1, 'waiting', now())" % (q(F), q(CO)))
    got = gap_front()
    ok(got == [], "a posting of the company waiting: nothing (%s)" % got)
    db.sql("delete from tally_post_jobs where id = '00000000-0000-4000-8000-000000227999'")
    gap_front(idle=False)        # the pace row there, idle stamped empty
    db.sql("update tally_light_pace set last_at = now() - interval '5 seconds', last_day = %s, last_kind = 'check', idle_at = now() where book_id = %s" % (q(D(9).isoformat()), q(BK)))
    got = gap_front(free=False)
    ok(got == [], "tally_light_may false (a light day handed 5 s ago): nothing (%s)" % got)
    ok(light(T0, "handed_at") in (None, ""), "and the post's one read back is still to come (not stamped)")
    got = gap_front()
    ok(got == [d8(T0)], "the pace free again: handed (%s)" % got)
    reset(); F1 = D(4)
    held(F1)
    db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at, handed_at) values (%s, %s, %s, 'fill', now() - interval '5 minutes', null)" % (q(BK), q(F), q(F1.isoformat())))
    got = gap_front()
    ok(got == [], "a 'fill' light day (From Tally's older days) whose check day is held back: not handed, as 226 (%s)" % got)
    reset(); G1 = D(5)
    held(G1); post(G1)
    db.sql("insert into tally_period_day_retry (book_id, firm_id, day, fails, retry_at, why) values (%s, %s, %s, 1, now() + interval '20 minutes', 'over2s')" % (q(BK), q(F), q(G1.isoformat())))
    got = gap_front()
    ok(got == [], "a day 197 holds (tally-ingest leaves it out): not handed, and the read back not spent (%s)" % got)
    ok(light(G1, "handed_at") in (None, ""), "its handed_at stays empty")
    db.sql("update tally_period_day_retry set retry_at = now() - interval '1 minute' where book_id = %s" % q(BK))
    got = gap_front()
    ok(got == [d8(G1)], "once 197's hold is over: the post's one read back goes (%s)" % got)
    reset(); H1, H2 = D(6), D(7)
    held(H1); held(H2); post(H1); post(H2)
    got = gap_front()
    ok(got == [d8(H1)], "two such days: one light day a beat, the newest (%s)" % got)
    got = gap_front()
    ok(got == [d8(H2)], "the other at the next free pace (%s)" % got)
    reset(); N1 = D(8)
    db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'post', now() - interval '1 hour')" % (q(BK), q(F), q(N1.isoformat())))
    got = gap_front()
    ok(got == [d8(N1)], "a posted day with no check day: handed as before (%s)" % got)

    def items(idle=True):
        pace_free()
        r = j("select tally_gap_front(%s, 3, %s)::text" % (q(BK), "true" if idle else "false"), role="service_role")
        return r if isinstance(r, list) else [{"error": r}]
    def mark(day):
        return db.one("""select to_char(queued_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') from tally_light_days where book_id = %s and day = %s""" % (q(BK), q(day.isoformat())))
    def pick(day, code):
        return j("select tally_autoday_pickup(%s, %s, %s)::text" % (q(BK), q(day.isoformat()), q(code)), role="service_role")
    def dstop(day, why="over2s"):
        return j("select tally_period_day_stop(%s, %s, %s)::text" % (q(BK), q(day.isoformat()), q(why)), role="service_role")
    def kd(day):
        return db.one("select tries || '|' || coalesce(to_char(next_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'), '-') from tally_check_days where book_id = %s and day = %s" % (q(BK), q(day.isoformat())))
    def drs(day):
        return db.one("select coalesce(fails::text, '-') || '|' || coalesce(to_char(retry_at at time zone 'UTC', 'YYYY-MM-DD HH24:MI:SS.US'), '-') from tally_period_day_retry where book_id = %s and day = %s" % (q(BK), q(day.isoformat())))
    def retry_over(day, fails=1):
        """197's hold of the day over (a 1-hour hold after the bridge's 2 s stop): the bridge's own 24 hours still on"""
        db.sql("insert into tally_period_day_retry (book_id, firm_id, day, fails, first_at, last_at, retry_at, why) values (%s, %s, %s, %d, now() - interval '70 minutes', now() - interval '70 minutes', now() - interval '10 minutes', 'over2s')" % (q(BK), q(F), q(day.isoformat()), fails))

    if text:
        print("== g. the posted mark")
        reset(); held(T0); post(T0)
        m0 = mark(T0)
        it = items()
        ok(len(it) == 1 and it[0].get("day") == d8(T0) and it[0].get("posted") == m0, "the posted day's item carries posted = the post's time (%s; %s)" % (it, m0))
        ok(it and it[0].get("check") is True and it[0].get("fetch") is True and it[0].get("gap") is True, "and the item's other keys as before")
        post(T0)
        m1 = mark(T0)
        it = items()
        ok(len(it) == 1 and it[0].get("posted") == m1 and m1 != m0, "a NEW post: handed once more with a new mark (%s, before %s)" % (m1, m0))
        reset(); N2 = D(8)
        db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'post', now() - interval '1 hour')" % (q(BK), q(F), q(N2.isoformat())))
        it = items()
        ok(len(it) == 1 and it[0].get("posted") == mark(N2), "a posted day with no check day held: the mark too (the bridge's own hold may still stand: 222 holds 1 h / 3 h, the bridge 24 h) (%s)" % it)
        reset(); F2 = D(4)
        db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'fill', now() - interval '5 minutes')" % (q(BK), q(F), q(F2.isoformat())))
        it = items()
        ok(len(it) == 1 and "posted" not in it[0], "a 'fill' light day: no mark (%s)" % it)

        print("== h. the review's missing case: 197's hold over, the bridge's own 24 hours on; an older bridge refuses")
        reset(); held(T0, tries=2, next_in="3 hours"); retry_over(T0); post(T0)
        before, dr0 = kd(T0), drs(T0)
        it = items()
        ok(len(it) == 1 and it[0].get("posted"), "handed once, marked (%s)" % it)
        r = pick(T0, "dayRetry")
        ok(isinstance(r, dict) and r.get("ok") is True and r.get("tries") == 2, "an older bridge refuses it (dayRetry): tally_autoday_pickup counts no try (%s)" % r)
        ok(kd(T0) == before, "the check day's tries and next_at exactly as they were (%s, before %s)" % (kd(T0), before))
        ok(drs(T0) == dr0, "197's row as it was")
        ok(chk(T0, "last_why") == "dayRetry", "its last why kept (dayRetry)")
        for k in range(2):
            got = gap_front()
            ok(got == [], "beat %d after: not handed again (the post's one hand-out spent) (%s)" % (k + 1, got))
        r = pick(T0, "dayRetry")
        ok(kd(T0) == before, "the same word said again (a second beat): still nothing counted")
        db.sql("update tally_check_days set next_at = now() - interval '1 minute' where book_id = %s" % q(BK))
        db.sql("update tally_light_days set handed_at = now() - interval '40 minutes' where book_id = %s" % q(BK))
        got = items()
        ok([x.get("day") for x in got] == [d8(T0)], "once the check day's hold is over: handed as before (%s)" % got)
        r = pick(T0, "dayRetry")
        ok(isinstance(r, dict) and r.get("tries") == 3, "a dayRetry of that ordinary hand-out counts as before (222: tries 3) (%s)" % r)
        reset(); C2 = D(1)
        held(C2, tries=1, next_in="-1 minute")
        db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'fill', now() - interval '5 minutes')" % (q(BK), q(F), q(C2.isoformat())))
        got = gap_front()
        ok(got == [d8(C2)], "an ordinary (fill) day whose hold is over: handed (%s)" % got)
        r = pick(C2, "dayRetry")
        ok(isinstance(r, dict) and r.get("tries") == 2, "its dayRetry counts as before (tries 2) (%s)" % r)
        reset(); held(T0, tries=1, next_in="2 hours"); post(T0)
        items()
        before = kd(T0)
        for code in ("slow", "stopped", "window", "over2s"):
            pick(T0, code)
            ok(kd(T0) == before, "the posted one-off refused with %s: no escalation (%s)" % (code, kd(T0)))
        r = pick(T0, "typing")
        ok(kd(T0) == before and chk(T0, "last_why") == "typing", "typing: nothing counted, as before")
        r = pick(T0, "started")
        ok(kd(T0) == before and chk(T0, "last_why") in (None, ""), "started: as before (the why cleared)")

        print("== i. the posted one-off stopped at 2 s: nothing counted")
        reset(); held(T0, tries=2, next_in="3 hours"); retry_over(T0); post(T0)
        items()
        before, dr0 = kd(T0), drs(T0)
        r = dstop(T0, "over2s")
        ok(isinstance(r, dict) and r.get("ok") is True and r.get("upload") is False and r.get("fails") == 1, "tally_period_day_stop answers ok, no upload, 197's fails as they were (%s)" % r)
        ok(kd(T0) == before and drs(T0) == dr0, "the check day's tries / next_at and 197's fails / retry_at exactly as they were (%s %s)" % (kd(T0), drs(T0)))
        got = gap_front()
        ok(got == [], "not handed again after the stop (%s)" % got)
        r = dstop(T0, "window")
        ok(kd(T0) == before and drs(T0) == dr0, "a second stop word for it (the bridge tells again until taken): still nothing counted")
        reset(); S1 = D(2)
        held(S1, tries=1, next_in="-1 minute"); retry_over(S1)
        db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'fill', now() - interval '5 minutes')" % (q(BK), q(F), q(S1.isoformat())))
        got = gap_front()
        ok(got == [d8(S1)], "an ordinary (fill) day whose hold is over: handed (%s)" % got)
        r = dstop(S1, "over2s")
        ok(isinstance(r, dict) and r.get("fails") == 2 and chk(S1, "tries") == "2" and db.one("select next_at > now() + interval '2 hours' from tally_check_days where book_id = %s and day = %s" % (q(BK), q(S1.isoformat()))) == "t",
           "its 2 s stop counts as before (222: fails 2, tries 2, held 3 hours) (%s)" % r)
        reset(); N3 = D(8)
        post(N3)
        got = items()
        ok([x.get("day") for x in got] == [d8(N3)] and got[0].get("posted"), "a posted day with no check day held: handed, marked (%s)" % got)
        r = dstop(N3, "over2s")
        ok(isinstance(r, dict) and r.get("fails") == 1 and drs(N3).startswith("1|"), "its 2 s stop counts as before (fails 1: a first real try, not held back) (%s)" % r)

        print("== j. 226 run again after 227")
        r = st.psql_text(open(M226).read())
        ok(r.returncode != 0 and "Nothing was changed" in r.stderr, "226 is refused over 227's text (%s)" % r.stderr.strip()[-140:])
        ok(db.one("select prosrc like '%%-- 227%%' from pg_proc where oid = 'public.tally_gap_front(uuid,integer,boolean)'::regprocedure") == "t", "227's tally_gap_front kept")
finally:
    bye()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
