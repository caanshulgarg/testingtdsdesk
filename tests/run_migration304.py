"""python3 tests/run_migration304.py - server/tally-cloud/migration-304-progress-waiting-days.sql (30-Dec-2026, branch
fix-readstuck-1230). The owner, staging 30-Dec 07:51 IST, IX Designs: "it is showing 4 of 8 from very long time.. no
progress..". Three of the four days left (04, 18, 23-Nov) had been listed 8 times without coming out whole and were set
to wait 24 hours (tally_check_days.next_at tomorrow, last_why 'unfinished'), yet tally_progress_now counted them as days
being read now, and a fourth day handed out kept the row "live": the bar sat at "4 of 8 days". 304: a day not done that
waits for its next_at is not in hand (not left, not "reading now"); it still lowers upTo (FinCom still lacks it).
On a throwaway PostgreSQL (tests/tell_stand.py, port 31304 unless PG304_PORT; never a real database): 221, 222, 224, 288's
rename (tally_progress_now -> __inner, the wrapper), then 304. Made-up firm and books only.
  0. the file: one transaction, lock_timeout 3 s; add-only; md5 guard on staging's body; grants as 288 left them
  1. book A (staging's case): 4 days done today, 3 days waiting until tomorrow (asked a minute ago), 1 day handed now:
     left 1, done 4, live
  2. book B: 2 days done today, 2 days waiting until tomorrow (asked a minute ago), none handed: not live, left 0
  3. upTo still stops before a waiting day (FinCom lacks it)
  4. another body stops 304 with nothing changed
RED_WITHOUT_304=1: the same checks without the file (1 and 2 fail)."""
import os, re, sys, hashlib, datetime
os.environ["TMPDIR"] = os.environ.get("PG304_DIR") or "/tmp/reup304"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F, OWNER
RED = os.environ.get("RED_WITHOUT_304") == "1"
M224 = os.path.join(T.SQLDIR, "migration-224-tally-progress-now.sql")
M304 = os.path.join(T.SQLDIR, "migration-304-progress-waiting-days.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
text = open(M304).read() if os.path.exists(M304) else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;"), "one transaction, lock_timeout 3 s")
ok(text and not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table|insert\s+into|update\s+\w+\s+set)\b", code), "add-only: no table, no drop, no row changed")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_progress_now__inner"], "one body: tally_progress_now__inner")
ok("dadcc48c990437db3aaa223961591904" in text, "md5 guard on staging's body")
ok("revoke execute on function public.tally_progress_now__inner() from public, anon, authenticated;" in code, "the inner body stays closed to public, anon, authenticated (288)")
ok(not re.search(r"supabase\.co|https?://|qbocskai", text.lower()), "names no real database")
for n_, body in re.findall(r"create or replace function public\.(\w+)\(\).*?\$function\$(.*?)\$function\$", text, re.S):
    ok(hashlib.md5(body.encode()).hexdigest() in text, "the guard names 304's own body (md5), so it runs twice")

st = T.build(int(os.environ.get("PG304_PORT") or 31304), with221=True, with222=True); db = st.db; j = st.j
def bye():
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
D = lambda n: (TODAY - datetime.timedelta(days=n)).isoformat()
A, B = "819d4a59-4cee-4bf7-8f8c-0000000a0304", "819d4a59-4cee-4bf7-8f8c-0000000b0304"
try:
    r = st.psql_text(open(M224).read()); ok(r.returncode == 0, "224 runs (%s)" % r.stderr[-200:])
    db.sql("alter function public.tally_progress_now() rename to tally_progress_now__inner")     # 288's shape
    db.sql("create function public.tally_progress_now() returns jsonb language sql stable security definer set search_path = public, pg_temp as $w$ select public.tally_progress_now__inner(); $w$")
    db.sql("grant execute on function public.tally_progress_now() to authenticated, service_role")
    if not RED:
        r = st.psql_text(text); ok(r.returncode == 0, "304 runs (%s)" % r.stderr[-300:])
        r = st.psql_text(text); ok(r.returncode == 0, "and runs twice (%s)" % r.stderr[-300:])
    for b in (A, B):
        db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, %s, 'MADE UP CO', %s)" % (q(b), q(F), q("c" + b[-5:]), q(FY.isoformat())))
        db.sql("insert into tally_days (book_id, firm_id, day, n, at) select %s, %s, d::date, 2, now() - interval '3 hours' from generate_series(%s::date, %s::date, interval '1 day') d" % (q(b), q(F), q(FY.isoformat()), q(D(1))))
    ins = lambda b, d, src, asked, done, nxt, why: db.sql("insert into tally_check_days (book_id, firm_id, day, source, asked_at, done_at, next_at, last_why, lists, tries) values (%s, %s, %s, %s, %s, %s, %s, %s, 8, 3)"
        % (q(b), q(F), q(d), q(src), asked, done, nxt, "null" if why is None else q(why)))
    # A: 4 done today, 3 waiting until tomorrow (asked a minute ago), 1 handed now (its next_at passed)
    for n in (11, 12, 13, 14): ins(A, D(n), "delete", "now() - interval '9 minutes'", "now() - interval '8 minutes'", "null", None)
    for n in (56, 42, 37): ins(A, D(n), "held", "now() - interval '1 minute'", "null", "now() + interval '24 hours'", "unfinished")
    ins(A, D(55), "held", "now() - interval '30 seconds'", "null", "now() - interval '11 hours'", "dayRetry")
    # B: 2 done today, 2 waiting until tomorrow, none handed
    for n in (11, 12): ins(B, D(n), "delete", "now() - interval '9 minutes'", "now() - interval '8 minutes'", "null", None)
    for n in (50, 40): ins(B, D(n), "held", "now() - interval '1 minute'", "null", "now() + interval '24 hours'", "unfinished")
    v = j("select tally_progress_now()", OWNER)
    bs = {x.get("book"): x for x in (v.get("books") or [])} if isinstance(v, dict) else {}
    e = lambda b: (bs.get(b) or {}).get("entries") or {}
    print("== 1. staging's case")
    ok(e(A).get("live") is True and e(A).get("left") == 1 and e(A).get("done") == 4, "A: 1 left (the day handed), 4 done, live; the 3 waiting days not 'reading now' (%s)" % e(A))
    print("== 2. only waiting days")
    ok(e(B).get("live") is False and e(B).get("left") == 0 and e(B).get("done") == 2, "B: not live, none left, 2 done (%s)" % e(B))
    print("== 3. upTo")
    ok((bs.get(A) or {}).get("upTo") == D(57), "A: up to the day before the first waiting day, %s (%s)" % (D(57), (bs.get(A) or {}).get("upTo")))
    ok((bs.get(B) or {}).get("upTo") == D(51), "B: %s (%s)" % (D(51), (bs.get(B) or {}).get("upTo")))
    print("== 4. the guard")
    if not RED:
        db.sql("create or replace function public.tally_progress_now__inner() returns jsonb language sql stable security definer set search_path = public, pg_temp as $f$ select '{}'::jsonb $f$")
        r = st.psql_text(text)
        ok(r.returncode != 0 and db.one("select public.tally_progress_now__inner()::text") == "{}", "another body stops 304, nothing changed (%s)" % r.stderr[-160:])
    else:
        ok(False, "the guard (no file)")
finally:
    bye()
print("PASSED: 0 failures" if not fails else "FAILED: %d" % len(fails))
sys.exit(1 if fails else 0)
