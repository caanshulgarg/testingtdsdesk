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
  k. (the independent review's F2) the posted one-off is recorded exactly: tally_check_days.posted_try_at (the one column
     227 adds) = the hand-out's time when tally_gap_front hands a posted day while it is held (222's next_at, or 197's
     retry_at); a refusal or stop counts no try only when posted_try_at = asked_at. P1: a slow word after a counted stop of
     an ordinary posted hand-out counts as 222; P3: a stop after a counted refusal counts as 222; P2: a second post between
     the one-off and an older bridge's refusal: still no try; P4: a posted hand-out under 197's hold (no check day held)
     stopped: no try, as far as the SQL goes; P4's known limit (the second review's finding 1): the same beat's check list
     (tally_check_next_open, its own transaction) may list that day again and stamp asked_at afresh, and its stop is then
     counted as any stop (shown, not claimed away); P5: unstamped by tally-ingest (an older bridge): not the one-off's
RED_WITHOUT_227=1: the same checks without the file (a, the second half of b, e, the end of f, g, h, i and P2/P4 of k fail).
M227_FILE=<path>: another text of the file (e.g. 227 before the review, for the red run of k: P1, P2, P3, P4 fail)."""
import os, re, sys, json, hashlib, datetime, difflib
os.environ["TMPDIR"] = os.environ.get("PG227_DIR") or "/tmp/pgs-pr/m227"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
RED = os.environ.get("RED_WITHOUT_227") == "1"
M226 = os.path.join(T.SQLDIR, "migration-226-front-days-wait.sql")
M227 = os.environ.get("M227_FILE") or os.path.join(T.SQLDIR, "migration-227-post-readback-once.sql")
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
ADDCOL = "alter table public.tally_check_days add column if not exists posted_try_at timestamptz;"
body2 = body.replace(ADDCOL, "", 1)
ok(bool(text) and ADDCOL in body and not re.search(r"\b(truncate|drop|alter\s+table|create\s+table|create\s+index|delete\s+from|insert\s+into|update\s+\w)", body2), "add-only: one nullable column added (tally_check_days.posted_try_at, if not exists); no other table, row or index changed by the file itself")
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

    print("== k. the posted one-off recorded exactly (the review's F2: tally_check_days.posted_try_at)")
    def kt(day):
        return db.one("select tries from tally_check_days where book_id = %s and day = %s" % (q(BK), q(day.isoformat())))
    def drf(day):
        return db.one("select coalesce(fails::text, '-') from tally_period_day_retry where book_id = %s and day = %s" % (q(BK), q(day.isoformat())))
    def ordinary(day, why):
        """a light day of why whose check day's hold is over (tries 1): handed as an ordinary hand-out"""
        held(day, tries=1, next_in="-1 minute")
        if why == "post": post(day)
        else: db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'fill', now() - interval '5 minutes')" % (q(BK), q(F), q(day.isoformat())))
        return items()
    # P1: an ordinary hand-out of a posted day stopped at 2 s (counted), then the bridge's slow word for it: counted as the
    # same sequence of an unposted day (222), never taken for the posted one-off
    res = {}
    for why, day in (("fill", D(10)), ("post", D(11))):
        reset(); got = ordinary(day, why)
        ok([x.get("day") for x in got] == [d8(day)] and (why == "fill" or got[0].get("posted")), "P1 %s: an ordinary hand-out (%s)" % (why, got))
        dstop(day, "over2s"); a = kt(day)
        pick(day, "over2s"); res[why] = (a, kt(day), drf(day))
    ok(res["post"] == res["fill"] and res["post"][1] == str(int(res["post"][0]) + 1), "P1: a slow word after a counted stop of an ordinary posted hand-out counts as 222, as for an unposted day (post %s, fill %s)" % (res["post"], res["fill"]))
    # P3: an ordinary hand-out of a posted day refused (counted), then stopped: the stop counts as 222, as for an unposted day
    res = {}
    for why, day in (("fill", D(12)), ("post", D(13))):
        reset(); ordinary(day, why)
        pick(day, "dayRetry"); a = kt(day)
        r = dstop(day, "over2s"); res[why] = (a, kt(day), drf(day), isinstance(r, dict) and r.get("posted"))
    ok(res["post"] == res["fill"] and res["post"][2] == "1" and not res["post"][3], "P3: a stop after a counted refusal of an ordinary posted hand-out counts as 222, as for an unposted day (post %s, fill %s)" % (res["post"], res["fill"]))
    # P2: the posted one-off, then a second post before an older bridge's refusal (handed_at emptied by the post): the
    # refusal is still the one-off's: no try
    reset(); held(T0, tries=2, next_in="3 hours"); post(T0)
    got = items(); before = kd(T0)
    ok([x.get("day") for x in got] == [d8(T0)] and got[0].get("posted"), "P2: the posted one-off handed, marked (%s)" % got)
    post(T0)
    ok(light(T0, "handed_at") in (None, ""), "P2: a second post empties handed_at")
    r = pick(T0, "dayRetry")
    ok(kd(T0) == before, "P2: the older bridge's refusal of the one-off, after a second post: no try (%s, before %s)" % (kd(T0), before))
    r = dstop(T0, "over2s")
    ok(kd(T0) == before and isinstance(r, dict) and r.get("posted") is True, "P2: and a stop of it: no try (%s)" % r)
    got = gap_front()
    ok(got == [d8(T0)], "P2: the second post still earns its own read back (%s)" % got)
    # P4: an ordinary posted hand-out while 197 holds the day (no check day held: tally-ingest passes it to a 2.5.23 bridge,
    # F3): its 2 s stop counts no try (197's fails and retry_at as they were)
    reset(); P4 = D(14)
    db.sql("insert into tally_period_day_retry (book_id, firm_id, day, fails, first_at, last_at, retry_at, why) values (%s, %s, %s, 1, now() - interval '20 minutes', now() - interval '20 minutes', now() + interval '40 minutes', 'over2s')" % (q(BK), q(F), q(P4.isoformat())))
    post(P4)
    got = items(); dr0 = drs(P4)
    ok([x.get("day") for x in got] == [d8(P4)] and got[0].get("posted"), "P4: a posted day 197 holds, no check day held: handed, marked (%s)" % got)
    r = dstop(P4, "over2s")
    ok(drs(P4) == dr0 and isinstance(r, dict) and r.get("posted") is True, "P4: its 2 s stop counts no try (197: %s, before %s; %s)" % (drs(P4), dr0, r))
    # P4, the known limit (the second review's finding 1): the SQL alone holds (above), but tally-ingest's same beat goes on
    # to the check's days (tally_days_claim / tally_check_next_open, a transaction of its own) after tally_gap_front; the day
    # is not held by 222 (no next_at ahead, its check day new), so that call may list it again and stamp asked_at afresh:
    # posted_try_at <> asked_at, and a 2 s stop of the posted read is counted as any stop (197's retry_at set afresh; the
    # bridge's 24-hour hold protects Tally). tally-ingest drops the repeat from its answer and no longer unstamps the day
    # (tellday.js laterTake, gapItemTake), but no call takes the days to leave out: documented in 227's header and the notes
    reset(); P4b = D(16)
    db.sql("insert into tally_period_day_retry (book_id, firm_id, day, fails, first_at, last_at, retry_at, why) values (%s, %s, %s, 1, now() - interval '20 minutes', now() - interval '20 minutes', now() + interval '40 minutes', 'over2s')" % (q(BK), q(F), q(P4b.isoformat())))
    post(P4b)
    got = items(); dr0 = drs(P4b)
    ok([x.get("day") for x in got] == [d8(P4b)] and got[0].get("posted"), "P4 limit: the posted day 197 holds is handed, marked (%s)" % got)
    again = j("select tally_check_next_open(%s, 30)::text" % q(BK), role="service_role")
    relisted = isinstance(again, list) and d8(P4b) in [x.get("day") for x in again]
    ok(relisted, "P4 limit: the same beat's check list lists the day again (%s)" % again)
    r = dstop(P4b, "over2s")
    ok(relisted and drs(P4b) != dr0 and isinstance(r, dict) and r.get("posted") is not True, "P4 limit (known, documented): after that re-listing its 2 s stop is counted as any stop (197: %s, before %s; %s)" % (drs(P4b), dr0, r))
    # an older bridge: tally-ingest left it out and unstamped it (tally_period_unstamp puts asked_at back): a stop or a
    # refusal then is not the one-off's (it never went out)
    reset(); P5 = D(15)
    db.sql("insert into tally_period_day_retry (book_id, firm_id, day, fails, first_at, last_at, retry_at, why) values (%s, %s, %s, 1, now() - interval '20 minutes', now() - interval '20 minutes', now() + interval '40 minutes', 'over2s')" % (q(BK), q(F), q(P5.isoformat())))
    post(P5); items()
    j("select tally_period_unstamp(%s, array[%s]::date[])::text" % (q(BK), q(P5.isoformat())), role="service_role")
    r = dstop(P5, "over2s")
    ok(isinstance(r, dict) and not r.get("posted"), "P5: unstamped by tally-ingest (an older bridge): not taken for the one-off (%s)" % r)
    ok(text == "" or db.one("select count(*) from information_schema.columns where table_schema = 'public' and table_name = 'tally_check_days' and column_name = 'posted_try_at' and data_type = 'timestamp with time zone' and is_nullable = 'YES'") == "1",
       "the one column added: tally_check_days.posted_try_at, timestamptz, nullable")

    if text:
        print("== j. 226 run again after 227")
        r = st.psql_text(open(M226).read())
        ok(r.returncode != 0 and "Nothing was changed" in r.stderr, "226 is refused over 227's text (%s)" % r.stderr.strip()[-140:])
        ok(db.one("select prosrc like '%%-- 227%%' from pg_proc where oid = 'public.tally_gap_front(uuid,integer,boolean)'::regprocedure") == "t", "227's tally_gap_front kept")
finally:
    bye()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
