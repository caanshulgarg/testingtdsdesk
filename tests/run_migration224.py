"""python3 run_migration224.py - server/tally-cloud/migration-224-tally-progress-now.sql (30-Nov-2026, branch
next-tally-progress-always). The owner: "while FinCom is reading a company's masters and entries from Tally, no progress
bar shows at all". 224 makes ONE read-only function, tally_progress_now(), the Tally page's one source for every book of
the firm: the masters' read (live, read, of), the days being brought (live, left, done) and the day up to which FinCom's
copy is complete (upTo, upAt). On a throwaway PostgreSQL (tests/tell_stand.py, port 31224 unless PG224_PORT, its data
under /tmp/reup224 unless PG224_DIR, removed after; never a real database); made-up firm, books and days only.
  0. the file: one transaction, lock_timeout 10 s; add-only (one function made; nothing dropped, deleted or altered);
     security definer with search_path public, pg_temp; revoked from public, anon, authenticated, granted to
     authenticated; runs twice
  1. masters: the bridge's progress going (fresh, not done): live with read / of; told 5 minutes ago: not live; done: done
  2. masters: a round of ledger_list batches going and no progress told: live, the rows so far, no total (of 0)
  3. entries: days handed a minute ago: live, left and done today counted once a day; days only waiting: not live;
     'check' days nobody handed out are not "left" (900 of them and one fill day: 1 left, never "0 of 906"); a parked
     day is not left
  4. upTo: the last day of the unbroken run held from the start (a Day Book's days or days read whole from Tally), up to
     yesterday (today is still being written), never past the day before the first day FinCom lacks: an open day of any
     source but 'check' (fill, post with a Day Book row, delete, future), parked or not; a check of a day held does not
     lower it; a book with no day of this year: last year's run; nothing held: null
  5. only the asker's firm; anon may not run it
  6. the name guard: another function of that name stops the file
RED_WITHOUT_224=1: the same checks without the file (they fail)."""
import os, re, sys, json, datetime
os.environ["TMPDIR"] = os.environ.get("PG224_DIR") or "/tmp/reup224"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F, OWNER, LOOK
RED = os.environ.get("RED_WITHOUT_224") == "1"
M224 = os.path.join(T.SQLDIR, "migration-224-tally-progress-now.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M224).read()
body = "\n".join(l for l in text.splitlines() if not l.strip().startswith("--"))
print("== 0. the file")
ok(body.strip().startswith("begin;") and body.strip().endswith("commit;") and "set local lock_timeout = '10s';" in body, "0. one transaction, lock_timeout 10 s")
ok(not re.search(r"\b(drop|delete\s+from|truncate|alter\s+table|insert\s+into|update\s+\w+\s+set)\b", body, re.I), "0. add-only: nothing dropped, deleted, altered or written")
ok("security definer set search_path = public, pg_temp" in body, "0. security definer, search_path public, pg_temp")
ok("revoke all on function public.tally_progress_now() from public, anon, authenticated;" in body and "grant execute on function public.tally_progress_now() to authenticated, service_role;" in body, "0. revoked from public, anon, authenticated; granted to authenticated")
ok(not re.search(r"qbocskaiewaxqcvaunzc|supabase\.co", text), "0. names no real database")

st = T.build(int(os.environ.get("PG224_PORT") or 31224), with221=True, with222=True); db = st.db; j = st.j
def bye():
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
D = lambda n: (TODAY - datetime.timedelta(days=n)).isoformat()
BK = {k: "819d4a59-4cee-4bf7-8f8c-0000000%02d224" % k for k in range(1, 16)}
PFY = datetime.date(FY.year - 1, 4, 1)
F2 = "99999999-9999-9999-9999-999999999998"
try:
    if not RED:
        r = st.psql_text(text); ok(r.returncode == 0, "0. the file runs (%s)" % r.stderr[-300:])
        r = st.psql_text(text); ok(r.returncode == 0, "0. and runs twice (%s)" % r.stderr[-300:])
    db.sql("insert into firms values (%s, 'Other Made-up Firm') on conflict do nothing" % q(F2))
    for k, b in BK.items():
        db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, %s, %s, %s)" % (q(b), q(F2 if k == 8 else F), q("c%d" % k), q("MADE UP CO %d" % k), q((PFY if k == 14 else FY).isoformat())))
    # 1. masters: book 1 going (fresh), book 2 told 5 minutes ago, book 3 done
    db.sql("""insert into tally_ledger_progress (book_id, firm_id, round, read, of, done, at) values
      (%s, %s, 'r1', 1200, 4191, false, now() - interval '10 seconds'), (%s, %s, 'r2', 300, 900, false, now() - interval '5 minutes'), (%s, %s, 'r3', 640, 640, true, now() - interval '1 hour')"""
           % (q(BK[1]), q(F), q(BK[2]), q(F), q(BK[3]), q(F)))
    # 2. book 4: a round of batches going, no progress told
    db.sql("insert into tally_ledger_rounds (book_id, round_id, firm_id, started_at, last_seen_at, batches, rows_received, complete) values (%s, 'r4', %s, now() - interval '40 seconds', now() - interval '5 seconds', 2, 2000, null)" % (q(BK[4]), q(F)))
    # 3. entries: book 5 days held to D(2); fill days D(10), D(9), D(8) open, D(9) handed a minute ago; D(7), D(6) done today;
    #    a check of a held day D(3), open (it does not lower upTo); book 6: 200 check days only waiting (never handed)
    db.sql("insert into tally_days (book_id, firm_id, day, n, at) select %s, %s, d::date, 3, now() - interval '2 hours' from generate_series(%s::date, %s::date, interval '1 day') d where d::date not in (%s::date, %s::date, %s::date)"
           % (q(BK[5]), q(F), q(FY.isoformat()), q(D(2)), q(D(10)), q(D(9)), q(D(8))))
    db.sql("""insert into tally_check_days (book_id, firm_id, day, source, asked_at, done_at) values
      (%(B)s, %(F)s, %(d10)s, 'fill', null, null), (%(B)s, %(F)s, %(d9)s, 'fill', now() - interval '1 minute', null), (%(B)s, %(F)s, %(d8)s, 'fill', null, null),
      (%(B)s, %(F)s, %(d7)s, 'fill', now() - interval '20 minutes', now() - interval '2 minutes'), (%(B)s, %(F)s, %(d6)s, 'fill', now() - interval '20 minutes', now() - interval '3 minutes'),
      (%(B)s, %(F)s, %(d3)s, 'check', null, null)""" % {"B": q(BK[5]), "F": q(F), "d10": q(D(10)), "d9": q(D(9)), "d8": q(D(8)), "d7": q(D(7)), "d6": q(D(6)), "d3": q(D(3))})
    db.sql("insert into tally_days (book_id, firm_id, day, n, at) select %s, %s, d::date, 1, now() - interval '1 day' from generate_series(%s::date, %s::date, interval '1 day') d" % (q(BK[6]), q(F), q(FY.isoformat()), q(D(1))))
    db.sql("insert into tally_check_days (book_id, firm_id, day, source) select %s, %s, d::date, 'check' from generate_series(%s::date, %s::date, interval '1 day') d limit 200" % (q(BK[6]), q(F), q(FY.isoformat()), q(D(1))))
    # book 7: no Day Book at all, the days read whole from Tally (tally_check_days done) from the start to D(20) and
    # D(10)..D(3): complete up to D(20) (the gap is never jumped)
    db.sql("insert into tally_check_days (book_id, firm_id, day, source, asked_at, done_at) select %s, %s, d::date, 'gap', now() - interval '1 day', now() - interval '1 day' from generate_series(%s::date, %s::date, interval '1 day') d"
           % (q(BK[7]), q(F), q(FY.isoformat()), q(D(20))))
    db.sql("insert into tally_check_days (book_id, firm_id, day, source, asked_at, done_at) select %s, %s, d::date, 'fill', now() - interval '1 day', now() - interval '1 day' from generate_series(%s::date, %s::date, interval '1 day') d"
           % (q(BK[7]), q(F), q(D(10)), q(D(3))))
    # S1: books 9 to 12, a Day Book's days from the start to today; one open day each: 9 a 'post' day D(30) (its Day Book
    # row there too), 10 a 'delete' day D(25), 11 a 'future' day D(15), 12 a PARKED 'gap' day D(12); book 13: none (to
    # yesterday, S4); book 14 (its books from last year): last year's days only, none of this year (S4)
    for k in (9, 10, 11, 12, 13):
        db.sql("insert into tally_days (book_id, firm_id, day, n, at) select %s, %s, d::date, 2, now() - interval '3 hours' from generate_series(%s::date, %s::date, interval '1 day') d" % (q(BK[k]), q(F), q(FY.isoformat()), q(D(0))))
    db.sql("""insert into tally_check_days (book_id, firm_id, day, source, asked_at, done_at, parked_at) values
      (%(b9)s, %(F)s, %(d30)s, 'post', null, null, null), (%(b10)s, %(F)s, %(d25)s, 'delete', null, null, null),
      (%(b11)s, %(F)s, %(d15)s, 'future', null, null, null), (%(b12)s, %(F)s, %(d12)s, 'gap', null, null, now())"""
           % {"F": q(F), "b9": q(BK[9]), "b10": q(BK[10]), "b11": q(BK[11]), "b12": q(BK[12]), "d30": q(D(30)), "d25": q(D(25)), "d15": q(D(15)), "d12": q(D(12))})
    db.sql("insert into tally_days (book_id, firm_id, day, n, at) select %s, %s, d::date, 2, now() - interval '200 days' from generate_series(%s::date, %s::date, interval '1 day') d"
           % (q(BK[14]), q(F), q(PFY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    # S3: book 15: 900 'check' days nobody handed out, one fill day handed a minute ago, 3 days done today
    db.sql("insert into tally_check_days (book_id, firm_id, day, source) select %s, %s, d::date, 'check' from generate_series(%s::date, %s::date, interval '1 day') d"
           % (q(BK[15]), q(F), q((TODAY - datetime.timedelta(days=905)).isoformat()), q(D(6))))
    db.sql("""insert into tally_check_days (book_id, firm_id, day, source, asked_at, done_at) values (%(b)s, %(F)s, %(d)s, 'fill', now() - interval '1 minute', null),
      (%(b)s, %(F)s, %(d1)s, 'fill', now() - interval '9 minutes', now() - interval '8 minutes'), (%(b)s, %(F)s, %(d2)s, 'fill', now() - interval '9 minutes', now() - interval '7 minutes'),
      (%(b)s, %(F)s, %(d3)s, 'fill', now() - interval '9 minutes', now() - interval '6 minutes')""" % {"b": q(BK[15]), "F": q(F), "d": q(D(1)), "d1": q(D(2)), "d2": q(D(3)), "d3": q(D(4))})
    # book 8: another firm's, reading
    db.sql("insert into tally_ledger_progress (book_id, firm_id, round, read, of, done, at) values (%s, %s, 'r8', 5, 50, false, now())" % (q(BK[8]), q(F2)))

    v = j("select tally_progress_now()", OWNER)
    bs = {b.get("book"): b for b in (v.get("books") or [])} if isinstance(v, dict) else {}
    print("   (answer: ok=%s, %d books)" % (v.get("ok") if isinstance(v, dict) else v, len(bs)))
    m = lambda k: (bs.get(BK[k]) or {}).get("masters") or {}
    e = lambda k: (bs.get(BK[k]) or {}).get("entries") or {}
    u = lambda k: (bs.get(BK[k]) or {}).get("upTo", "missing")
    print("== 1. masters: the bridge's progress")
    ok(m(1).get("live") is True and m(1).get("read") == 1200 and m(1).get("of") == 4191, "1. going: live, 1,200 of 4,191 (%s)" % m(1))
    ok(m(2).get("live") is False and m(2).get("done") is False, "1. told 5 minutes ago: not live (%s)" % m(2))
    ok(m(3).get("live") is False and m(3).get("done") is True and m(3).get("read") == 640, "1. done: done, 640 (%s)" % m(3))
    print("== 2. masters: a round of batches going")
    ok(m(4).get("live") is True and m(4).get("read") == 2000 and m(4).get("of") == 0, "2. live, 2,000 so far, no total (%s)" % m(4))
    print("== 3. entries")
    ok(e(5).get("live") is True and e(5).get("left") == 3 and e(5).get("done") == 2, "3. days handed a minute ago: live, 3 left (the open check day nobody handed out not counted), 2 done today (%s)" % e(5))
    ok(e(6).get("live") is False and e(6).get("left") == 0, "3. 200 check days only waiting: not live, none left (%s)" % e(6))
    ok(e(15).get("live") is True and e(15).get("left") == 1 and e(15).get("done") == 3, "3. 900 check days waiting and one fill day handed: 1 left, 3 done (never 0 of 906) (%s)" % e(15))
    ok(e(12).get("left") == 0, "3. a parked day is not left (%s)" % e(12))
    ok(e(1).get("live") is False and e(1).get("left") == 0, "3. a book with no days to bring: not live (%s)" % e(1))
    print("== 4. upTo")
    ok(u(5) == D(11), "4. the day before the first day FinCom lacks: %s (%s)" % (D(11), u(5)))
    ok(u(6) == D(1), "4. checks of days held do not lower it: %s (%s)" % (D(1), u(6)))
    ok(u(9) == D(31), "4 (S1). an open 'post' day with its Day Book row stops it: %s (%s)" % (D(31), u(9)))
    ok(u(10) == D(26), "4 (S1). an open 'delete' day stops it: %s (%s)" % (D(26), u(10)))
    ok(u(11) == D(16), "4 (S1). an open 'future' day stops it: %s (%s)" % (D(16), u(11)))
    ok(u(12) == D(13), "4 (S1). a PARKED lacking day stops it: %s (%s)" % (D(13), u(12)))
    ok(u(13) == D(1), "4 (S4). today held too: up to yesterday, %s (%s)" % (D(1), u(13)))
    ok(u(14) == (FY - datetime.timedelta(days=1)).isoformat(), "4 (S4). no day of this year: last year's run, %s (%s)" % ((FY - datetime.timedelta(days=1)).isoformat(), u(14)))
    ok(u(7) == D(20), "4. days read whole from Tally count, a gap is never jumped: %s (%s)" % (D(20), u(7)))
    ok(u(1) is None and (bs.get(BK[1]) or {}).get("upAt") is None, "4. no day held: null (%s)" % u(1))
    ok(bool((bs.get(BK[5]) or {}).get("upAt")), "4. upAt: when a day last came in (%s)" % (bs.get(BK[5]) or {}).get("upAt"))
    print("== 5. only the asker's firm")
    ok(BK[8] not in bs and len(bs) == 14, "5. another firm's book is never in the answer (%d books)" % len(bs))
    a = j("set role anon; select tally_progress_now()")
    ok(isinstance(a, dict) and "_error" in a and re.search(r"permission denied", a["_error"]), "5. anon may not run it (%s)" % str(a)[:160])
    au = j("set role authenticated; select tally_progress_now()", LOOK)
    ok(isinstance(au, dict) and au.get("ok") is True, "5. a member who may only look reads it (%s)" % str(au)[:120])
    print("== 6. the name guard")
    if not RED:
        db.sql("comment on function public.tally_progress_now() is 'someone else'")
        r = st.psql_text(text)
        ok(r.returncode != 0 and "not 224's" in r.stderr, "6. another function of that name stops the file (%s)" % r.stderr[-160:])
    else:
        ok(False, "6. the name guard (no file)")
finally:
    bye()
print("PASSED: 0 failures" if not fails else "FAILED: %d" % len(fails))
sys.exit(1 if fails else 0)
