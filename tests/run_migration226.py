"""python3 run_migration226.py - server/tally-cloud/migration-226-front-days-wait.sql (30-Nov-2026, branch next-fix-days-handout).
The fault (staging, 30-Nov-2026, one book): two days FinCom queued by itself (222) were stopped by the bridge for 24 hours
(its pick-up word dayRetry: Tally was slow for them), so 222 held them back (tally_check_days.next_at a day on, tries 3+).
tally_gap_front's light day (a posted day's read back, 182 / 214) and tally_held_front (158 / 196) do not look at next_at or
parked_at: they handed the same two days out again every 30 minutes (12 and 13 hand-outs in under 8 hours), each refused
by the bridge again, each counted as one more try. No Tally request was made for them (the bridge refuses before asking),
but the book's one light read was spent on a day the bridge will not read, and the tries said 13 slow reads.
On a throwaway PostgreSQL (tests/tell_stand.py with 221 and 222: staging's functions as staging runs them, md5 checked),
made-up firm, book and entries only. Written before the file.
  0. the file: one transaction, lock_timeout 10 s; add-only (no table, column, row or index changed); names no real database;
     security definer with search_path public, pg_temp; each replaced function is its predecessor's text with every changed
     line marked "226"; the guard knows the md5 staging runs (and stops over another text); grants as live (service_role
     only); runs twice
  1. tally_gap_front: a light day whose check day waits (next_at ahead) or is parked is not handed out; once its time has
     come it is, as before; a light day never handed (no check day yet) as before
  2. tally_held_front: a held delete's day that waits (next_at ahead) or is parked is not handed out; once due, as before
RED_WITHOUT_226=1: the same checks without the file (they fail)."""
import os, re, sys, json, hashlib, datetime, difflib
os.environ["TMPDIR"] = os.environ.get("PG226_DIR") or "/tmp/pgs-dh/m226"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
RED = os.environ.get("RED_WITHOUT_226") == "1"
M226 = os.path.join(T.SQLDIR, "migration-226-front-days-wait.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M226).read() if os.path.exists(M226) and not RED else ""
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
ok(bool(text), "the migration file is there")
if text: print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M226), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "one transaction, lock_timeout 10 s")
body = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
ok(bool(text) and not re.search(r"\b(truncate|drop|alter\s+table|create\s+table|create\s+index|delete\s+from|insert\s+into|update\s+\w)", body), "add-only: no table, row or index changed by the file itself")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
nfn = len(re.findall(r"create or replace function public\.", text))
ok(bool(text) and nfn == 2 and low.count("security definer set search_path = public, pg_temp") == nfn, "two functions, each security definer with search_path public, pg_temp")
def block(t, name, args=None):
    ms = [m.start() for m in re.finditer(r"create or replace function public\." + name + r"\(" + (re.escape(args) if args else ""), t)]
    if not ms: return ""
    i = ms[-1]; m = re.compile(r"\$(\w*)\$").search(t, i); tag = m.group(0); k = t.index(tag, m.end()) + len(tag); return t[i:t.index(";", k) + 1]
def marked(old, new, what):
    d = [x for x in difflib.unified_diff(old.split("\n"), new.split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
    bad = [x for x in d if x.startswith("+") and not re.search(r"--.*\b226\b", x) and not re.match(r"^\+\s*--", x)]
    ok(bool(new) and bool(d) and not bad, "%s: its text with %d changed lines, each marked '226' (unmarked: %s)" % (what, len(d), bad[:1]))
fx = open(os.path.join(HERE, "fixtures", "migration-214-as-run-on-staging.sql")).read()
marked(block(fx, "tally_gap_front", "p_book uuid, p_max integer, p_idle boolean)"), block(text, "tally_gap_front", "p_book uuid, p_max integer, p_idle boolean)"), "tally_gap_front (214's as staging runs it)")
marked(block(open(os.path.join(T.SQLDIR, "migration-196-recorder-no-held.sql")).read(), "tally_held_front"), block(text, "tally_held_front"), "tally_held_front (196's)")
for g in ("revoke all on function public.tally_gap_front(uuid, integer, boolean) from public, anon, authenticated;", "grant execute on function public.tally_gap_front(uuid, integer, boolean) to service_role;",
          "revoke all on function public.tally_held_front(uuid, uuid, text, integer) from public, anon, authenticated;", "grant execute on function public.tally_held_front(uuid, uuid, text, integer) to service_role;"):
    ok(g in text, "grants as live on staging: " + g[:90])

st = T.build(int(os.environ.get("PG226_PORT") or 31226), with221=True, with222=True); db = st.db; j = st.j
def bye():
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
D = lambda n: TODAY - datetime.timedelta(days=n)
BK, CG = "819d4a59-4cee-4bf7-8f8c-000000001226", "b20abc61-0000-4000-8000-79149af01226"
DA, BA = "dddddddd-0000-4000-8000-00000000a226", "go-aaaaaa226226"
try:
    db.sql("insert into tally_devices (id, firm_id, name, key_hash, info, period_fetch, last_seen) values (%s, %s, 'MADEUP-PC1', 'kh226', '{}'::jsonb, true, now())" % (q(DA), q(F)))
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on) values (%s, %s, 'c1', 'MADE UP TRADERS 226', %s, %s)" % (q(BK), q(F), q(FY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    db.sql("insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, state, linked_at, device_id) values (%s, %s, 'c1', %s, 'MADE UP TRADERS 226', 'linked', now() - interval '3 days', %s)" % (q(F), q(BK), q(CG), q(DA)))
    db.sql("insert into tally_check_runs (book_id, firm_id, chosen_at, state) values (%s, %s, now() - interval '2 days', 'going')" % (q(BK), q(F)))
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state) values (%s, %s, %s, 'going')" % (q(BK), q(F), q(FY.isoformat())))
    if text:
        h = {fn: db.one("select md5(pg_get_functiondef('public.%s'::regprocedure))" % fn) for fn in ("tally_gap_front(uuid,integer,boolean)", "tally_held_front(uuid,uuid,text,integer)")}
        ok(all(v in text for v in h.values()), "the guard knows the md5s the stand runs (staging's, read 30-Nov-2026) (%s)" % h)
        for i in (1, 2):
            r = st.psql_text(text); ok(r.returncode == 0, "runs (%s time)%s" % ("first" if i == 1 else "second", "" if not r.returncode else ": " + r.stderr[-300:]))
        def can(fn, role): return db.one("select has_function_privilege(%s, %s, 'execute')" % (q(role), q(fn)))
        for fn in ("public.tally_gap_front(uuid,integer,boolean)", "public.tally_held_front(uuid,uuid,text,integer)"):
            ok(can(fn, "service_role") == "t" and can(fn, "authenticated") == "f" and can(fn, "anon") == "f", fn + ": service_role only")
    # the guard over a text that is neither staging's nor 226's (a fresh stand would be needed: checked on a copy's name instead)
    if text:
        g = re.search(r"do \$guard\$.*?end \$guard\$;", text, re.S).group(0)
        db.sql("create or replace function public.tally_held_front(p_book uuid, p_device uuid, p_bridge text, p_max integer) returns jsonb language sql security definer set search_path = public, pg_temp as $f$ select '[]'::jsonb $f$")
        r = st.psql_text("begin;\n" + g + "\nrollback;"); ok(r.returncode != 0 and "tally_held_front" in r.stderr and "Nothing was changed" in r.stderr, "the guard stops it over a tally_held_front that is neither staging's nor 226's (%s)" % r.stderr.strip()[-120:])
        r = st.psql_text(text); ok(r.returncode != 0, "the file is refused then")
        db.sql(block(open(os.path.join(T.SQLDIR, "migration-196-recorder-no-held.sql")).read(), "tally_held_front"))
        r = st.psql_text(text); ok(r.returncode == 0, "and runs again over 196's text" + ("" if not r.returncode else ": " + r.stderr[-300:]))

    print("== 1. tally_gap_front: a posted day's read back waits with its check day")
    W, P, R, N = D(20), D(21), D(22), D(23)      # waits (next_at ahead), parked, due (next_at past), new (no check day)
    def reset():
        db.sql("delete from tally_check_days where book_id = %s; delete from tally_light_days where book_id = %s; delete from tally_light_pace where book_id = %s" % (q(BK), q(BK), q(BK)))
    def gap_front():
        db.sql("update tally_light_pace set last_at = null, last_day = null, hour_n = 0, day_n = 0 where book_id = %s" % q(BK))
        r = j("select tally_gap_front(%s, 3, true)::text" % q(BK), role="service_role")
        return [x.get("day") for x in r] if isinstance(r, list) else ["error: %s" % r]
    d8 = lambda d: d.strftime("%Y%m%d")
    reset()
    db.sql("""insert into tally_light_days (book_id, firm_id, day, why, queued_at, handed_at) values
                (%(B)s, %(F)s, %(W)s, 'post', now() - interval '1 day', now() - interval '40 minutes'),
                (%(B)s, %(F)s, %(P)s, 'post', now() - interval '1 day', now() - interval '40 minutes');
              insert into tally_check_days (book_id, firm_id, day, source, queued_at, asked_at, tries, next_at, last_why) values
                (%(B)s, %(F)s, %(W)s, 'post', now() - interval '1 day', now() - interval '40 minutes', 3, now() + interval '23 hours', 'dayRetry');
              insert into tally_check_days (book_id, firm_id, day, source, queued_at, asked_at, parked_at) values
                (%(B)s, %(F)s, %(P)s, 'post', now() - interval '1 day', now() - interval '40 minutes', now() - interval '1 hour')"""
           % {"B": q(BK), "F": q(F), "W": q(W.isoformat()), "P": q(P.isoformat())})
    got = gap_front()
    ok(got == [], "a light day whose check day waits 24 hours (dayRetry), or is parked: not handed out (%s)" % got)
    ok(db.one("select tries from tally_check_days where book_id = %s and day = %s" % (q(BK), q(W.isoformat()))) == "3", "its tries stay 3 (no hand-out, so no refusal counted)")
    db.sql("update tally_check_days set next_at = now() - interval '1 minute' where book_id = %s and day = %s" % (q(BK), q(W.isoformat())))
    got = gap_front()
    ok(got == [d8(W)], "once its time has come: handed out as before (%s)" % got)
    reset()
    db.sql("insert into tally_light_days (book_id, firm_id, day, why, queued_at) values (%s, %s, %s, 'post', now() - interval '1 hour')" % (q(BK), q(F), q(N.isoformat())))
    got = gap_front()
    ok(got == [d8(N)], "a light day never handed (no check day yet): handed out as before (%s)" % got)
    ok(db.one("select source from tally_check_days where book_id = %s and day = %s" % (q(BK), q(N.isoformat()))) == "post", "and queued to the check as before")
    reset()
    db.sql("""insert into tally_light_days (book_id, firm_id, day, why, queued_at, handed_at) values (%(B)s, %(F)s, %(R)s, 'post', now() - interval '1 day', now() - interval '40 minutes');
              insert into tally_check_days (book_id, firm_id, day, source, queued_at, asked_at, tries, next_at) values (%(B)s, %(F)s, %(R)s, 'post', now() - interval '1 day', now() - interval '40 minutes', 1, null)"""
           % {"B": q(BK), "F": q(F), "R": q(R.isoformat())})
    got = gap_front()
    ok(got == [d8(R)], "a light day handed 40 minutes ago, its check not done and not held back: handed again as before (%s)" % got)
    # the gap's own days (a gap open an hour: from its first day to today, at most 7): one held back is left out, the other goes
    reset()
    db.sql("delete from tally_sync_cursor where book_id = %s" % q(BK))
    db.sql("""insert into tally_sync_cursor (book_id, firm_id, gap, gap_at) values (%(B)s, %(F)s, jsonb_build_object('since', to_char(now() - interval '1 day', 'YYYY-MM-DD"T"HH24:MI:SS"+00:00"'), 'tally_altvchid', '500'), now() - interval '1 hour');
              insert into tally_check_days (book_id, firm_id, day, source, queued_at, asked_at, tries, next_at, last_why) values
                (%(B)s, %(F)s, %(T)s, 'gap', now() - interval '1 hour', now() - interval '20 minutes', 1, now() + interval '40 minutes', 'slow')
                on conflict (book_id, day) do update set source = 'gap', done_at = null, upload_at = null, parked_at = null, asked_at = excluded.asked_at, tries = 1, next_at = excluded.next_at, last_why = 'slow'"""
           % {"B": q(BK), "F": q(F), "T": q(TODAY.isoformat())})
    first = (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(days=1)).astimezone(IST).date()
    got = gap_front()
    ok(got == [d8(d) for d in sorted({first, TODAY} - {TODAY}, reverse=True)], "a gap day held back an hour after a slow read: left out; the gap's other day handed out (%s)" % got)
    db.sql("update tally_check_days set next_at = now() - interval '1 minute' where book_id = %s and day = %s; update tally_check_days set asked_at = now() - interval '20 minutes' where book_id = %s" % (q(BK), q(TODAY.isoformat()), q(BK)))
    got = gap_front()
    ok(d8(TODAY) in got, "once due: handed out as before (%s)" % got)
    db.sql("delete from tally_sync_cursor where book_id = %s" % q(BK))

    print("== 2. tally_held_front: a held delete's day waits with its check day")
    reset()
    HW, HP, HD = D(30), D(31), D(32)
    db.sql("""insert into tally_check_days (book_id, firm_id, day, source, queued_at, asked_at, tries, next_at, last_why, parked_at) values
                (%(B)s, %(F)s, %(W)s, 'held', now() - interval '1 hour', now() - interval '10 minutes', 3, now() + interval '23 hours', 'dayRetry', null),
                (%(B)s, %(F)s, %(P)s, 'held', now() - interval '1 hour', now() - interval '10 minutes', 0, null, null, now() - interval '5 minutes'),
                (%(B)s, %(F)s, %(D)s, 'held', now() - interval '1 hour', now() - interval '10 minutes', 1, now() - interval '1 minute', 'slow', null)"""
           % {"B": q(BK), "F": q(F), "W": q(HW.isoformat()), "P": q(HP.isoformat()), "D": q(HD.isoformat())})
    for i, d in enumerate((HW, HP, HD)):
        db.sql("insert into tally_recorder_lines (firm_id, book_id, device_id, bridge, line_id, event, vch_date, received_at, state) values (%s, %s, %s, %s, %s, 'deleted', %s, now() - interval '1 hour', 'held')"
               % (q(F), q(BK), q(DA), q(BA), q("made-up-line-226-%d" % i), q(d.isoformat())))
    r = j("select tally_held_front(%s, %s, %s, 5)::text" % (q(BK), q(DA), q(BA)), role="service_role")
    got = [x.get("day") for x in r] if isinstance(r, list) else ["error: %s" % r]
    ok(got == [d8(HD)], "only the due day is handed out; the one waiting 24 hours and the parked one are not (%s)" % got)
finally:
    bye()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
