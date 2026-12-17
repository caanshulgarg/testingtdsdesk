"""python3 run_migration235.py - server/tally-cloud/migration-235-day-read-at.sql (17-Dec-2026, branch next-fix-payroll-stuck).
Staging, 17-Dec-2026 ~13:45 IST: Post to Tally said "FinCom is checking Tally's 30-Nov ..." for good, although the Tally
computer had read 30-Nov (234's read back): a day read that finds Tally the same as FinCom's copy uploads nothing, so
tally_days.at (the only read time a member could see) never moved. On a throwaway PostgreSQL (pg_stand, port 31235 unless
PG235_PORT, its data under /tmp/af235 unless PG235_DIR, removed after; never a real database); made-up firm and books only.
  0. the file: one transaction, lock_timeout 10 s; no drop/truncate; names no real database; grants explicit; security
     definer, search_path public, pg_temp; runs twice; the name guard
  1. tally_days_read_at: a day uploaded before the send and read whole since, the same (no upload): the read's time; a read
     that needed an upload, or not by the whole day, or not done: the upload's time (one not the same, done with no upload,
     counts as 182's tally_day_read_for counts it); a period count with
     no upload counts; a day never read: nothing; another firm's book: nothing; anon refused
RED_WITHOUT_235=1: the same checks without the file (they fail)."""
import os, re, sys, json
os.environ["TMPDIR"] = os.environ.get("PG235_DIR") or "/tmp/af235"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import shutil
import post_queue_stand as PS
from post_queue_stand import q, F, OWNER, BK
RED = os.environ.get("RED_WITHOUT_235") == "1"
M235 = os.path.join(PS.SQLDIR, "migration-235-day-read-at.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M235).read() if os.path.exists(M235) and not RED else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 10 s")
ok(bool(text) and not re.search(r"\b(drop|truncate|delete|update|insert)\b", code), "add-only: nothing dropped, truncated or written")
ok(bool(text) and sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == ["tally_days_read_at"], "its one function only")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok(text.count("security definer set search_path = public, pg_temp") == 1, "security definer, search_path public, pg_temp")
ok("revoke all on function public.tally_days_read_at(uuid[], date[]) from public, anon, authenticated;" in text and "grant execute on function public.tally_days_read_at(uuid[], date[]) to authenticated;" in text, "grants: revoked, then to authenticated")

st = PS.Stand(int(os.environ.get("PG235_PORT") or 31235)); db = st.db
def bye():
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
try:
    # the three day tables as the cloud has them (the columns 235 reads; the stand's chain stops before 98/133)
    db.sql("""create table if not exists public.tally_days (book_id uuid not null, firm_id uuid not null, day date not null, n int, alter_max bigint, bytes int, at timestamptz, empty_at timestamptz, note text, primary key (book_id, day));
              create table if not exists public.tally_check_days (book_id uuid not null, firm_id uuid not null, day date not null, source text, queued_at timestamptz, via text, listed_at timestamptz, same boolean, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));
              create table if not exists public.tally_period_days (book_id uuid not null, firm_id uuid not null, day date not null, counted_at timestamptz, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));
              alter table public.tally_check_days enable row level security; alter table public.tally_period_days enable row level security;""")
    if text:
        r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        db.sql("create function public.tally_days_read_at(p_x int) returns int language sql as 'select 1'")
        r = st.psql_text(text); ok(r.returncode != 0 and "tally_days_read_at exists that is not 235" in r.stderr, "the name guard stops on another tally_days_read_at (%s)" % r.stderr.strip()[-90:])
        db.sql("drop function public.tally_days_read_at(int)")
        st.grants()
    F2, BK2 = "99999999-9999-9999-9999-999999999235", "b0000002-0000-0000-0000-000000000235"
    db.sql("insert into firms values (%s, 'Made-up Firm 235') on conflict do nothing; insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, 'cx', 'Made-up Other Co', '2026-04-01') on conflict do nothing" % (q(F2), q(BK2), q(F2)))
    UP, SEND, READ = "2026-12-16 08:31:44+00", "2026-12-16 11:59:39+00", "2026-12-17 08:27:44+00"
    days = {"2026-11-30": "same", "2026-11-29": "upload", "2026-11-28": "list", "2026-11-27": "differs", "2026-11-26": "open", "2026-11-25": "period", "2026-11-24": "never"}
    for d, how in days.items():
        if how != "never": db.sql("insert into tally_days (book_id, firm_id, day, n, at) values (%s, %s, %s, 2, %s)" % (q(BK), q(F), q(d), q(UP)))
        if how in ("same", "upload", "list", "differs", "open"):
            db.sql("insert into tally_check_days (book_id, firm_id, day, source, queued_at, via, listed_at, same, done_at, upload_at) values (%s, %s, %s, 'post', %s, %s, %s, %s, %s, %s)"
                   % (q(BK), q(F), q(d), q(READ), q("list" if how == "list" else "day"), q(READ), "false" if how == "differs" else "true", "null" if how == "open" else q(READ), q(READ) if how == "upload" else "null"))
        if how == "period": db.sql("insert into tally_period_days (book_id, firm_id, day, counted_at, done_at, upload_at) values (%s, %s, %s, %s, %s, null)" % (q(BK), q(F), q(d), q(READ), q(READ)))
    db.sql("insert into tally_days (book_id, firm_id, day, n, at) values (%s, %s, '2026-11-30', 1, %s)" % (q(BK2), q(F2), q(UP)))
    arr = "array[%s]::date[]" % ",".join(q(d) for d in days)
    print("== 1. tally_days_read_at")
    r = st.rpc(OWNER, "select tally_days_read_at(array[%s, %s]::uuid[], %s)::text" % (q(BK), q(BK2), arr))
    got = {x["day"]: x["at"] for x in (r if isinstance(r, list) else [])}
    isread = lambda d: str(got.get(d, "")).startswith("2026-12-17T08:27:44")
    isup = lambda d: str(got.get(d, "")).startswith("2026-12-16T08:31:44")
    ok(isread("2026-11-30"), "30-Nov read whole since, the same as FinCom's copy (no upload): the read's time (%s)" % got.get("2026-11-30"))
    ok(isup("2026-11-29") and isup("2026-11-28") and isup("2026-11-26"), "a read that needed an upload, by a list, or not done: the upload's time only")
    # (review B) 182's tally_day_read_for: a whole-day read done with no upload means FinCom's copy matched Tally then, even
    # when it brought in other entries (same false): its time counts, as 182 counts it
    ok(isread("2026-11-27"), "a whole-day read done with no upload that brought in other entries (same false): the read's time, as 182 (%s)" % got.get("2026-11-27"))
    ok(isread("2026-11-25"), "a period count with no upload: its time")
    ok("2026-11-24" not in got, "a day never read: nothing")
    ok(isinstance(r, list) and all(x.get("book_id") == BK for x in r), "another firm's book: nothing of it (%s)" % json.dumps(r)[:200])
    ok("_error" in st.rpc(OWNER, "select tally_days_read_at(array[%s]::uuid[], %s)::text" % (q(BK), arr), "anon"), "anon refused")
    big = st.rpc(OWNER, "select tally_days_read_at(array[%s]::uuid[], array(select d::date from generate_series('2026-01-01'::date, '2026-03-31', '1 day') d))::text" % q(BK))
    ok(isinstance(big, dict) and big.get("ok") is False, "more than 62 days: refused in words")
finally:
    bye()
print("%d FAILED" % len(fails) if fails else "all passed")
sys.exit(1 if fails else 0)
