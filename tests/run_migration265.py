"""python3 tests/run_migration265.py - server/tally-cloud/migration-265-first-week.sql (21-Dec-2026, branch next-autolink).
On a throwaway PostgreSQL (tests/tell_stand.py: port 31265 unless PG265_PORT, its data under /tmp/rg265 unless PG265_DIR,
removed after; never a real database): the real chain as run_migration251.py builds it (221, 222, 231, 238, 250, 251),
then 265. Made-up firm, book and days only.
  0. the file: one transaction, lock_timeout 10 s; add-only; names no real database; security definer, search_path public,
     pg_temp; 251's text with every changed line marked "265"; the guard knows staging's md5 of 251's text (and the stand
     runs that text); grants explicit; runs twice; the guard stops it over another text; md5 printed
  1. ledgers first: a book with no ledger list and a period under 2 minutes old gets no days; with its list, or after 2
     minutes, it does
  2. the last 7 days first: by day (3) the week's days not read whole go first as days to fetch, newest first, counted or
     not; a day handed out a moment ago after the others; the week read: 238's 2 + 1 answer as before; at night (30) the
     week's 7 then the rest; a one-day answer: the week's day
  3. tally_first_week: days read of 7, done and doneAt (the latest of them), a skipped (upload) day counts as read; another
     firm's member not allowed; no period: period false"""
import os, re, sys, json, hashlib, difflib, datetime
os.environ["TMPDIR"] = os.environ.get("PG265_DIR") or "/tmp/rg265"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
SQ = T.SQLDIR
M = lambda n: os.path.join(SQ, sorted(x for x in os.listdir(SQ) if x.startswith("migration-%s-" % n) and "index" not in x)[0])
M251, M265 = M("251"), M("265")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M265).read(); low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
STAGING_251_MD5, STAGING_222Q_MD5 = re.findall(r"md5\(p\.prosrc\) = '([0-9a-f]{32})'", text)[:2]
print("== 0. the file")
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M265), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("\ncommit;") == 1, "one transaction, lock_timeout 10 s")
outer = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
ok(not re.search(r"\b(drop|truncate|alter\s+table|create\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set)\b", outer), "add-only: nothing dropped, no table or column, no row written by the file itself")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_period_next_paced", "tally_autoday_queue_of", "tally_first_week"], "its three functions only")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
ok(low.count("security definer set search_path = public, pg_temp") == 3, "security definer, search_path public, pg_temp")
def block(t, name):
    i = t.index("create or replace function public." + name + "("); m = re.compile(r"\bas\s+(\$\w*\$)", re.I).search(t, i); tag = m.group(1)
    k = t.index(tag, m.end()); return t[i:t.index(";", k + len(tag)) + 1]
d = [x for x in difflib.unified_diff(block(open(M251).read(), "tally_period_next_paced").split("\n"), block(text, "tally_period_next_paced").split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
bad = [x for x in d if x.startswith("+") and not re.search(r"--.*\b265\b", x)]
d2 = [x for x in difflib.unified_diff(block(open(M("222")).read(), "tally_autoday_queue_of").split("\n"), block(text, "tally_autoday_queue_of").split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
ok(len(d2) == 2 and re.search(r"--.*\b265\b", d2[1]) and "else today end" in d2[1] and "k2.from_date > b.from_date" in d2[1], "222's tally_autoday_queue_of with ONE line changed, marked 265 (%s)" % d2)
ok(d and not bad, "251's text with %d changed lines, each marked '265' (unmarked: %s)" % (len(d), bad[:2]))
ok(re.search(r"grant execute on function public\.tally_first_week\(uuid\) to authenticated, service_role;", text) and re.search(r"grant execute on function public\.tally_period_next_paced\(uuid, integer, boolean\) to service_role;", text), "grants explicit")
ok(not re.search(r"tallyrequest|<envelope|formcollection|fincomvoucher", low.split("begin;", 1)[1]), "no Tally request in the file")

st = T.build(int(os.environ.get("PG265_PORT") or 31265), with221=True, with222=True); db = st.db; j = st.j
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
BK = "819d4a59-4cee-4bf7-8f8c-000000001265"
CG = "b20abc61-0000-4000-8000-79149af01265"
G = lambda mid: CG + "-%08x" % mid
WEEK = [TODAY - datetime.timedelta(days=k) for k in range(7) if TODAY - datetime.timedelta(days=k) >= FY]
d8 = lambda d: d.strftime("%Y%m%d")
try:
    for n in ("231", "238", "250"):
        r = st.psql_text(open(M(n)).read()); ok(r.returncode == 0, "%s runs on the stand%s" % (n, "" if not r.returncode else ": " + r.stderr[-300:]))
    db.sql("""alter table tally_vouchers add column if not exists source text not null default 'tally';
      alter table tally_post_ids add column if not exists withdrawn_at timestamptz, add column if not exists withdrawn_by uuid, add column if not exists withdrawn_why text,
        add column if not exists undone_at timestamptz, add column if not exists undone_by uuid, add column if not exists undone_why text;
      create table if not exists gst_returns (firm_id uuid, gstin text, form text, period text, status text, data jsonb);""")
    db.sql("create or replace function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = job_name returning true $$")
    r = st.psql_text(open(M251).read()); ok(r.returncode == 0, "251 runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    md = db.one("select md5(prosrc) from pg_proc where oid = 'public.tally_period_next_paced(uuid,integer,boolean)'::regprocedure")
    ok(md == STAGING_251_MD5, "the stand runs 251's text, the md5 the guard knows (%s)" % md)
    mq = db.one("select md5(prosrc) from pg_proc where oid = 'public.tally_autoday_queue_of(uuid)'::regprocedure")
    ok(mq == STAGING_222Q_MD5, "the stand runs 222's tally_autoday_queue_of, the md5 the guard knows (%s)" % mq)
    r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-400:]))
    r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    for fn, want in (("tally_period_next_paced", "EXECUTE:service_role"), ("tally_first_week", "EXECUTE:authenticated,EXECUTE:service_role")):
        g = db.one("select string_agg(privilege_type || ':' || grantee, ',' order by grantee) from information_schema.role_routine_grants where routine_name = %s and grantee in ('anon', 'authenticated', 'public', 'service_role')" % q(fn))
        ok(g == want, "%s grants: %s" % (fn, g))
    db.sql("comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'something else'")
    db.sql("create or replace function public.tally_period_next_paced(p_book uuid, p_max integer, p_night boolean) returns jsonb language sql as $x$ select '[]'::jsonb $x$")
    r = st.psql_text(text); ok(r.returncode != 0 and "not the text staging runs" in r.stderr, "the guard stops on another text (%s)" % r.stderr.strip()[-90:])
    db.sql("comment on function public.tally_period_next_paced(uuid, integer, boolean) is 'tally period first week (migration 265)'")
    r = st.psql_text(text); ok(r.returncode == 0, "265's own text (by its comment) runs again" + ("" if not r.returncode else ": " + r.stderr[-300:]))

    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on, ledgers_at) values (%s, %s, 'c1', 'MADE UP TRADERS', %s, %s, null)" % (q(BK), q(F), q(FY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state, chosen_at) values (%s, %s, %s, 'going', now())" % (q(BK), q(F), q(FY.isoformat())))
    nxt = lambda mx=3, night=False: j("set role service_role; select tally_period_next_paced(%s::uuid, %d, %s)::text" % (q(BK), mx, "true" if night else "false"))
    days = lambda out: [(x.get("day"), x.get("fetch")) for x in (out if isinstance(out, list) else [])]
    mid = [100]
    def counted(day, n, held=0, done=False, upload=False):
        hs = []
        for _ in range(n): mid[0] += 1; hs.append([G(mid[0]), mid[0], mid[0] + 5000, "Receipt"])
        db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, via, counted_at, done_at, upload_at, seen) values (%s, %s, %s, %d, %d, %s::jsonb, 'day', now() - interval '1 day', %s, %s, '{}'::jsonb) on conflict (book_id, day) do update set tally_n = excluded.tally_n, held_n = excluded.held_n, heads = excluded.heads, done_at = excluded.done_at, upload_at = excluded.upload_at, asked_at = null"
               % (q(BK), q(F), q(day.isoformat()), n, held, q(json.dumps(hs)), "now() - interval '1 day'" if done else "null", "now()" if upload else "null"))
    def reset(): db.sql("delete from tally_period_days where book_id = %s; delete from tally_vouchers where book_id = %s" % (q(BK), q(BK)))

    print("== 1. ledgers first")
    ok(days(nxt(3)) == [], "no ledger list, the period just started: no days yet")
    db.sql("update tally_period_pulls set chosen_at = now() - interval '3 minutes' where book_id = %s" % q(BK))
    ok(len(days(nxt(3))) > 0, "2 minutes on without a list: the days go all the same")
    reset(); db.sql("update tally_period_pulls set chosen_at = now() where book_id = %s; update tally_books set ledgers_at = now() where book_id = %s" % (q(BK), q(BK)))
    ok(len(days(nxt(3))) > 0, "with the ledger list in: the days go at once")

    print("== 2. the last 7 days first")
    reset()
    o = days(nxt(3)); W = [d8(x) for x in WEEK]
    ok(o[:2] == [(w, True) for w in W[:2]] and len(o) == 3 and o[2][0] not in W, "by day: the 2 newest days, to fetch though not counted, one place left for the rest (%s)" % o)
    o = days(nxt(3))
    ok(o[:2] == [(w, True) for w in W[2:4]] and len(o) == 3, "the next beat: the next 2 of the week, those handed a moment ago after (%s)" % o)
    for dd in WEEK[:5]: counted(dd, 2, held=2, done=True)
    counted(WEEK[5], 3, held=1)            # counted, not read whole
    o = days(nxt(3))
    ok(len(WEEK) < 7 or (o[:2] == [(W[6], True), (W[5], True)] or o[:2] == [(W[5], True), (W[6], True)]), "the week's two left go first, counted or not (%s)" % o)
    ok(len(o) == 3 and o[2][0] not in W, "the room left: the rest of the period as before (%s)" % o)
    for dd in WEEK: counted(dd, 1, held=1, done=True)
    older = [FY + datetime.timedelta(days=i) for i in range((TODAY - FY).days - 7)][-12:]
    for dd in older[:6]: counted(dd, 2, held=0)
    o = days(nxt(3))
    ok(len(o) == 3 and sum(1 for x in o if x[1]) == 1 and not any(x[0] in W for x in o), "the week read: 238's 3-day answer, 2 + 1, as before (%s)" % o)
    reset()
    o = days(nxt(30, True))
    ok(o[:len(W)] == [(w, True) for w in W] and len(o) == 30 and all(not x[1] for x in o[len(W):]), "at night (30): the week's days to fetch, then the year's count (%s ...)" % o[:9])
    reset(); db.sql("update tally_period_days set asked_at = null where book_id = %s" % q(BK))
    o = days(nxt(1)); ok(o == [(W[0], True)], "a one-day answer: the week's newest day (%s)" % o)
    reset(); counted(WEEK[0], 4, held=0, upload=True)
    db.sql("insert into tally_period_day_retry (book_id, firm_id, day, retry_at) values (%s, %s, %s, now() + interval '1 hour') on conflict do nothing" % (q(BK), q(F), q(WEEK[1].isoformat()))) if len(WEEK) > 1 else None
    o = days(nxt(3)); ok(W[0] not in [x[0] for x in o] and (len(W) < 2 or W[1] not in [x[0] for x in o]), "a day marked to upload or held by 197: not handed (%s)" % o)
    db.sql("delete from tally_period_day_retry where book_id = %s" % q(BK))

    print("== 2b. week days that never read whole: first only for an hour")
    reset()
    for dd in WEEK[:3]: counted(dd, 3, held=1)     # never done
    o = days(nxt(3)); ok([x for x in o if x[0] in W[:3]] and len(o) == 3, "within the hour: first (%s)" % o)
    db.sql("update tally_period_days set first_asked_at = now() - interval '2 hours', asked_at = now() - interval '2 hours' where book_id = %s" % q(BK))
    db.sql("delete from tally_period_days where book_id = %s and day not in (%s)" % (q(BK), ",".join(q(x.isoformat()) for x in WEEK[:3])))
    before = int(db.one("select count(*) from tally_period_days where book_id = %s and tally_n is not null" % q(BK)))
    seen = []
    for _ in range(6):
        o = days(nxt(3)); seen.append(o)
        db.sql("update tally_period_days set tally_n = 0, held_n = 0, done_at = now(), counted_at = now() where book_id = %s and tally_n is null" % q(BK))
    week_hits = sum(1 for o in seen for x in o if x[0] in W[:3])
    counted_now = int(db.one("select count(*) from tally_period_days where book_id = %s and tally_n is not null" % q(BK)))
    ok(all(sum(1 for x in o if x[0] in W[:3]) <= 1 for o in seen) and counted_now - before >= 12, "after an hour: 238's rules (at most its one fetch place a beat: %d in 6 beats, not 2 of 3) and the count moves (%d days counted in 6 beats)" % (week_hits, counted_now - before))
    reset()

    print("== 2c. 222's period started by itself: this financial year")
    OB = "819d4a59-4cee-4bf7-8f8c-000000002265"
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, 'c2', 'MADE UP OLD BOOKS', '2019-04-01')" % (q(OB), q(F)))
    db.sql("insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, state, linked_at) values (%s, %s, 'c2', 'b20abc61-0000-4000-8000-79149af02265', 'MADE UP OLD BOOKS', 'linked', now())" % (q(F), q(OB)))
    db.one("select tally_autoday_queue_of(%s::uuid)::text" % q(OB))
    fy = db.one("select fy_start::text from tally_period_pulls where book_id = %s" % q(OB))
    ok(fy == FY.isoformat(), "books from 1-Apr-2019: the period is %s, this year (%s)" % (FY.isoformat(), fy))
    SB, NB = "819d4a59-4cee-4bf7-8f8c-000000003265", "819d4a59-4cee-4bf7-8f8c-000000004265"
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, 'c3', 'MADE UP SPLIT 2019', '2019-04-01'), (%s, %s, 'c3', 'MADE UP SPLIT 2024', '2024-04-01')" % (q(SB), q(F), q(NB), q(F)))
    db.sql("insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, state, linked_at) values (%s, %s, 'c3', 'b20abc61-0000-4000-8000-79149af03265', 'MADE UP SPLIT 2019', 'linked', now()), (%s, %s, 'c3', 'b20abc61-0000-4000-8000-79149af04265', 'MADE UP SPLIT 2024', 'linked', now())" % (q(F), q(SB), q(F), q(NB)))
    db.one("select tally_autoday_queue_of(%s::uuid)::text" % q(SB)); db.one("select tally_autoday_queue_of(%s::uuid)::text" % q(NB))
    fs = db.one("select fy_start::text from tally_period_pulls where book_id = %s" % q(SB)); fn = db.one("select fy_start::text from tally_period_pulls where book_id = %s" % q(NB))
    ok(fs == "2019-04-01" and fn == FY.isoformat(), "a split's earlier years (a later linked book of the client): its own year 2019-04-01 (%s); the later book: this year (%s)" % (fs, fn))

    print("== 3. tally_first_week")
    reset()
    me = lambda: j("select tally_first_week(%s::uuid)::text" % q(BK), uid=T.STAFF, role="authenticated")
    w = me(); ok(w.get("ok") is True and w.get("days") == len(WEEK) and w.get("read") == 0 and w.get("done") is False and w.get("doneAt") is None and w.get("ledgersAt"), "nothing read: 0 of %d, not done, the ledgers' time (%s)" % (len(WEEK), w))
    for dd in WEEK[1:]: counted(dd, 2, held=2, done=True)
    w = me(); ok(w.get("read") == len(WEEK) - 1 and w.get("done") is False, "%d of %d (%s)" % (len(WEEK) - 1, len(WEEK), w))
    db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, counted_at, done_at) values (%s, %s, %s, 0, 0, now(), now() - interval '5 seconds')" % (q(BK), q(F), q(WEEK[0].isoformat())))
    db.sql("update tally_period_days set done_at = now() - interval '1 hour' where book_id = %s and day <> %s" % (q(BK), q(WEEK[0].isoformat())))
    w = me(); last = db.one("select to_json(max(done_at))#>>'{}' from tally_period_days where book_id = %s" % q(BK))
    ok(w.get("done") is True and w.get("read") == len(WEEK) and w.get("doneAt") and w["doneAt"][:19] == last[:19], "all read: done, doneAt the last day's time (%s / %s)" % (w.get("doneAt"), last))
    counted(WEEK[-1], 3, held=0, upload=True)
    w = me(); ok(w.get("done") is True and w.get("skipped") == 1, "a day given up counts as read, said as skipped (%s)" % w)
    OUT = "12121212-0000-4000-8000-000000000265"; OF = "13131313-0000-4000-8000-000000000265"
    db.sql("insert into firms values (%s, 'Other Made-up Firm'); insert into members values (%s, %s, 'Other', 'owner', true)" % (q(OF), q(OUT), q(OF)))
    x = j("select tally_first_week(%s::uuid)::text" % q(BK), uid=OUT, role="authenticated")
    ok("_error" in x and "not allowed" in x["_error"], "another firm's member: not allowed (%s)" % str(x)[:80])
    db.sql("delete from tally_period_pulls where book_id = %s" % q(BK))
    w = me(); ok(w.get("ok") is True and w.get("period") is False and w.get("done") is False, "no period: period false (%s)" % w)
finally:
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
