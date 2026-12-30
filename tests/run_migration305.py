"""python3 tests/run_migration305.py - server/tally-cloud/migration-305-check-gone-empty.sql (30-Dec-2026, branch
next-autogone-1230). The owner, staging 30-Dec, IX Designs: "why did it stuck if we have found that these entries are deleted
then it should remove from fincom also and move ahead..". Entries deleted in Tally came up as "altered" with no body; Tally
answered their GUID empty twice ("<line id>:resolved", body {}, its XML came); the lines stayed 'fetching', and 222's
tally_check_heads never removes an entry with a line being brought: the day was listed again and again, never done.
On a throwaway PostgreSQL (tests/tell_stand.py, port 31305 unless PG305_PORT; never a real database): 221, 222, then 305.
Made-up firm, books and entries only.
  0. the file: one transaction, lock_timeout 3 s; add-only; md5 guard on staging's body; grants service_role only
  1. staging's case: two whole lists a minute apart without the entry, Tally answered it empty twice: removed (version, fetch
     log 'deleted'), its lines (by GUID, and the delete sent without one whose MasterID makes it) closed 'stale' with the
     words, the day done; the entry Tally still lists untouched
  2. Tally's entry came after the first empty answer: kept, lines still fetching, day not done
  3. a line being brought carries Tally's entry: kept
  4. empty answers less than a minute apart (one batch): kept
  5. an empty answer with a reason the bridge could not read Tally, or with no XML size (an older bridge): not counted
  6. a split list (one voucher type): kept, even with two empty answers
  7. a locked month: kept, lines still fetching, the day waits for the unlock (222's words)
  8. heads again after: harmless; 305 runs twice; another body stops 305 with nothing changed
RED_WITHOUT_305=1: the same checks without the file (1 fails)."""
import os, re, sys, hashlib, datetime
os.environ["TMPDIR"] = os.environ.get("PG305_DIR") or "/tmp/reup305"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, js, F
RED = os.environ.get("RED_WITHOUT_305") == "1"
M305 = os.path.join(T.SQLDIR, "migration-305-check-gone-empty.sql")
R305 = os.path.join(T.SQLDIR, "rollback-305-check-gone-empty.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
text = open(M305).read() if os.path.exists(M305) else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;"), "one transaction, lock_timeout 3 s")
top = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)     # outside the function bodies (222's own body writes its fetch log)
ok(text and not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table|insert\s+into|update\s+\w+\s+set)\b", top), "add-only: no table, no drop, no row changed by the file itself")
ok(sorted(re.findall(r"create or replace function public\.(\w+)\(", code)) == ["tally_check_gone_lines", "tally_check_heads"], "two bodies: tally_check_gone_lines (new), tally_check_heads")
ok("c72a9b39fb12869dbcc47b225d09989d" in text, "md5 guard on staging's body (222's)")
ok(code.count("security definer") == 2 and code.count("set search_path = public, pg_temp") == 2, "security definer, search_path public, pg_temp")
for fn in ("tally_check_gone_lines(uuid, date, text)", "tally_check_heads(uuid, date, jsonb, text)"):
    ok(("revoke execute on function public.%s from public, anon, authenticated;" % fn) in code and ("grant execute on function public.%s to postgres, service_role;" % fn) in code, "%s: service_role only" % fn)
ok(not re.search(r"supabase\.co|https?://|qbocskai", text.lower()), "names no real database")
for n_, body in re.findall(r"create or replace function public\.(\w+)\(.*?\$function\$(.*?)\$function\$", text, re.S):
    ok(hashlib.md5(body.encode()).hexdigest() in text, "the guard names 305's own %s body (md5), so it runs twice" % n_)

st = T.build(int(os.environ.get("PG305_PORT") or 31305), with221=True, with222=True); db = st.db; j = st.j
def bye():
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
D = lambda n: TODAY - datetime.timedelta(days=n)
BK = {k: "819d4a59-4cee-4bf7-8f8c-0000000%02d305" % k for k in range(1, 10)}
CG = {k: "c908b9c9-0000-4000-8000-0000000%02d305" % k for k in range(1, 10)}
DA = "dddddddd-0000-4000-8000-00000000a305"
G = lambda k, mid: CG[k] + "-%08x" % mid
def V(guid, alter, d, no):
    return {"guid": guid, "alter": alter, "type": "Purchase", "no": no, "party": "Made-up Glass", "narr": "", "cancel": False, "opt": False, "gstin": "", "pos": "", "ref": "", "refDate": "", "cmp": "", "fid": None, "day": d.isoformat()}
def LNS(vs): return [x for v in vs for x in [[v["guid"], "Made-up Glass", 118.0, "", None, []], [v["guid"], "Purchase", -118.0, "", None, []]]]
REAL = {"lines": [], "vouchers": [{"guid": "x", "no": "9", "type": "Purchase"}]}
n_line = [0]
def line(k, d, guid, event="altered", resolved=None, body=None, payload=None, state="fetching", ago="1 day", mid=None, read=None):
    """a recorder line; resolved: the line_id it answers (a ':resolved' row)"""
    n_line[0] += 1
    lid = (resolved + ":resolved") if resolved else "ln305-%d" % n_line[0]
    db.sql("set session_replication_role = replica; insert into tally_recorder_lines (firm_id, client_id, book_id, device_id, line_id, event, received_at, state, vch_date, object_guid, master_id, company_guid, body, payload) "
           "values (%s, %s, %s, %s, %s, %s, now() - interval %s, %s, %s, %s, %s, %s, %s, %s || jsonb_build_object('received_at', to_char((now() - interval %s) at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'))); set session_replication_role = origin"
           % (q(F), q("c%d" % k), q(BK[k]), q(DA), q(lid), q(event), q(ago), q(state), q(d.isoformat()), q(guid), q(mid), q(CG[k]),
              "'{}'::jsonb" if body is None else js(body), js(payload if payload is not None else {"xmlBytes": 716}), q(read or ago)))
    return lid
def book(k, day, mids, lock=False):
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%s, %s, %s, %s, %s)" % (q(BK[k]), q(F), q("c%d" % k), q("MADE UP CO %d" % k), q(FY.isoformat())))
    vs = [V(G(k, m), 1000 + m, day, str(m)) for m in mids]
    r = j("select tally_ingest_day(%s, %s, %s, %s, %d, %d, 0)::text" % (q(BK[k]), q(day.isoformat()), js(vs), js(LNS(vs)), len(vs), 1000 + max(mids)))
    db.sql("insert into tally_check_days (book_id, firm_id, day, source, lists, tries, last_why) values (%s, %s, %s, 'held', 8, 3, 'unfinished') on conflict do nothing" % (q(BK[k]), q(F), q(day.isoformat())))
    if lock: db.sql("insert into tally_month_locks (firm_id, client_id, book_id, month) values (%s, %s, %s, %s)" % (q(F), q("c%d" % k), q(BK[k]), q(day.replace(day=1).isoformat())))
    return r
def heads(k, day, mids, via="day"):
    return j("select tally_check_heads(%s, %s, %s, %s)::text" % (q(BK[k]), q(day.isoformat()), js([[G(k, m), m, 1000 + m, "Purchase"] for m in mids]), q(via)))
def twice(k, day, mids, via="day"):
    heads(k, day, mids, via); db.sql("update tally_check_days set gone1_at = now() - interval '2 minutes' where book_id = %s and day = %s" % (q(BK[k]), q(day.isoformat())))
    return heads(k, day, mids, via)
live = lambda k, day: sorted(r_["m"] for r_ in db.rows("select ('x' || right(guid, 8))::bit(32)::int::text as m from tally_vouchers where book_id = %s and day = %s and deleted_at is null" % (q(BK[k]), q(day.isoformat()))))
states = lambda k: sorted(set(r_["state"] for r_ in db.rows("select state from tally_recorder_lines where book_id = %s and line_id like 'ln305-%%' or (book_id = %s and line_id like '%%:resolved')" % (q(BK[k]), q(BK[k])))))
done = lambda k, day: db.one("select (done_at is not null)::text from tally_check_days where book_id = %s and day = %s" % (q(BK[k]), q(day.isoformat())))
def ix(k, day, gone=63091, keep=(63090, 63092), **kw):
    """staging's shape: an 'altered' line with no body, Tally's empty answer to it twice (and once more to a second line), a
    delete sent without a GUID whose MasterID makes it"""
    book(k, day, list(keep) + [gone], lock=kw.get("lock", False))
    a = line(k, day, G(k, gone), ago="20 hours", mid=str(gone)); b = line(k, day, G(k, gone), ago="19 hours", mid=str(gone))
    line(k, day, None, event="deleted", ago="20 hours", mid=str(gone), payload={"heldWhy": "not deleted in this Tally: held", "guidHeld": True})
    return a, b
try:
    if not RED:
        r = st.psql_text(text); ok(r.returncode == 0, "305 runs (%s)" % r.stderr[-300:])
        r = st.psql_text(text); ok(r.returncode == 0, "and runs twice (%s)" % r.stderr[-300:])
    print("== 1. staging's case (IX Designs, 23-Nov)")
    k = 1; d1 = D(37); a, b = ix(k, d1)
    line(k, d1, G(k, 63091), resolved=a, ago="19 hours", mid="63091"); line(k, d1, G(k, 63091), resolved=b, ago="2 hours", mid="63091"); line(k, d1, G(k, 63091), resolved=a, ago="2 hours", mid="63091")
    r = twice(k, d1, [63090, 63092])
    ok(live(k, d1) == ["63090", "63092"], "the entry Tally deleted is out of FinCom's copy, the two Tally lists stay (%s, %s)" % (live(k, d1), r))
    ok(done(k, d1) == "true", "the day is done on that list (%s)" % r)
    ok(states(k) == ["stale"], "every line of it closed 'stale' (%s)" % states(k))
    w = db.rows("select distinct held_why from tally_recorder_lines where book_id = %s" % q(BK[k]))
    ok(len(w) == 1 and w[0]["held_why"].startswith("Tally no longer lists this entry on ") and "deleted in Tally" in w[0]["held_why"], "with plain words (%s)" % w)
    ok(db.one("select count(*) from tally_fetch_log where book_id = %s and via = 'check' and what = 'deleted' and guid = %s" % (q(BK[k]), q(G(k, 63091)))) == "1", "shown as a deletion found in Tally (fetch log 'check', 'deleted')")
    ok(db.one("select (deleted_at is not null)::text from tally_vouchers where book_id = %s and guid = %s" % (q(BK[k]), q(G(k, 63091)))) == "true", "soft-deleted (the row kept, deleted_at set), as every deletion found in Tally")
    print("== 2. Tally's entry came after the first empty answer")
    k = 2; d2 = D(36); a, b = ix(k, d2)
    line(k, d2, G(k, 63091), resolved=a, ago="19 hours"); line(k, d2, G(k, 63091), resolved=b, ago="2 hours")
    line(k, d2, G(k, 63091), resolved=a, ago="1 hour", body=REAL, state="applied")
    twice(k, d2, [63090, 63092])
    ok(live(k, d2) == ["63090", "63091", "63092"] and done(k, d2) == "false" and "fetching" in states(k), "kept; lines still being brought; day not done (%s, %s)" % (live(k, d2), states(k)))
    print("== 3. a line being brought carries Tally's entry")
    k = 3; d3 = D(35); a, b = ix(k, d3)
    line(k, d3, G(k, 63091), resolved=a, ago="19 hours"); line(k, d3, G(k, 63091), resolved=b, ago="2 hours")
    line(k, d3, G(k, 63091), ago="30 hours", body=REAL, state="held")
    twice(k, d3, [63090, 63092])
    ok(live(k, d3) == ["63090", "63091", "63092"] and done(k, d3) == "false", "kept (%s)" % live(k, d3))
    print("== 4. one empty answer (or two at the same moment)")
    k = 4; d4 = D(34); a, b = ix(k, d4)
    line(k, d4, G(k, 63091), resolved=a, ago="2 hours"); line(k, d4, G(k, 63091), resolved=b, ago="2 hours")
    db.sql("update tally_recorder_lines set received_at = now() - interval '2 hours' + interval '20 seconds' * (id %% 2) where book_id = %s and line_id like '%%:resolved'" % q(BK[k]))     # one batch: seconds apart
    twice(k, d4, [63090, 63092])
    ok(live(k, d4) == ["63090", "63091", "63092"] and done(k, d4) == "false", "kept (%s)" % live(k, d4))
    print("== 5. an answer with a reason Tally was not read, or no XML size")
    k = 5; d5 = D(33); a, b = ix(k, d5)
    line(k, d5, G(k, 63091), resolved=a, ago="19 hours", payload={"xmlBytes": 716, "heldWhy": "the entry was not read from Tally: Tally did not answer"})
    line(k, d5, G(k, 63091), resolved=b, ago="2 hours", payload={})
    line(k, d5, G(k, 63091), resolved=b, ago="1 hours")
    twice(k, d5, [63090, 63092])
    ok(live(k, d5) == ["63090", "63091", "63092"] and done(k, d5) == "false", "not counted: kept (%s)" % live(k, d5))
    print("== 6. a split list")
    k = 6; d6 = D(32); a, b = ix(k, d6)
    line(k, d6, G(k, 63091), resolved=a, ago="19 hours"); line(k, d6, G(k, 63091), resolved=b, ago="2 hours")
    db.sql("update tally_check_days set gone1 = %s, gone1_at = now() - interval '5 minutes' where book_id = %s" % (js([G(k, 63091)]), q(BK[k])))
    twice(k, d6, [63090, 63092], via="split")
    ok(live(k, d6) == ["63090", "63091", "63092"] and done(k, d6) == "false" and "fetching" in states(k), "kept (%s)" % live(k, d6))
    print("== 7. a locked month")
    k = 7; d7 = D(31); a, b = ix(k, d7, lock=True)
    line(k, d7, G(k, 63091), resolved=a, ago="19 hours"); line(k, d7, G(k, 63091), resolved=b, ago="2 hours")
    twice(k, d7, [63090, 63092])
    up = db.one("select coalesce(upload_words, '-') from tally_check_days where book_id = %s" % q(BK[k]))
    ok(live(k, d7) == ["63090", "63091", "63092"] and "fetching" in states(k) and "stale" not in states(k), "kept, lines not closed (%s, %s)" % (live(k, d7), states(k)))
    ok("month is locked" in (up or ""), "the day waits for the unlock, 222's words (%s)" % up)
    print("== 9. an entry moved to another date (its line of the new date)")
    k = 8; d8 = D(30); a, b = ix(k, d8)
    db.sql("update tally_recorder_lines set vch_date = %s where book_id = %s and line_id = %s" % (q(D(20).isoformat()), q(BK[k]), q(b)))
    line(k, d8, G(k, 63091), resolved=a, ago="19 hours"); line(k, d8, G(k, 63091), resolved=b, ago="2 hours")
    twice(k, d8, [63090, 63092])
    ok(live(k, d8) == ["63090", "63091", "63092"] and "stale" not in states(k), "kept (%s)" % live(k, d8))
    print("== 10. a change line after the empty answers; one answer resent")
    k = 9; d9 = D(29); a, b = ix(k, d9)
    line(k, d9, G(k, 63091), resolved=a, ago="19 hours"); line(k, d9, G(k, 63091), resolved=b, ago="18 hours")
    line(k, d9, G(k, 63091), ago="3 hours", mid="63091")
    twice(k, d9, [63090, 63092])
    ok(live(k, d9) == ["63090", "63091", "63092"], "a newer change line: kept (%s)" % live(k, d9))
    db.sql("update tally_recorder_lines set state = 'stale' where book_id = %s and line_id like 'ln305-%%' and received_at > now() - interval '4 hours'" % q(BK[k]))
    line(k, d9, G(k, 63091), resolved=a, ago="2 hours", read="2 hours"); line(k, d9, G(k, 63091), resolved=a, ago="1 hour", read="2 hours")
    db.sql("update tally_recorder_lines set received_at = now() - interval '3 hours' where book_id = %s and line_id like 'ln305-%%' and state = 'fetching'" % q(BK[k]))
    db.sql("update tally_recorder_lines set state = 'stale' where book_id = %s and line_id like '%%:resolved' and received_at < now() - interval '10 hours'" % q(BK[k]))
    db.sql("update tally_check_days set done_at = null where book_id = %s" % q(BK[k]))
    twice(k, d9, [63090, 63092])
    ok(live(k, d9) == ["63090", "63091", "63092"], "one answer sent twice (read once by the bridge): kept (%s)" % live(k, d9))
    print("== 8. again, twice, the guard")
    r = heads(1, d1, [63090, 63092])
    ok(live(1, d1) == ["63090", "63092"] and r == {"ok": True, "mine": False}, "heads again on the done day: nothing (%s)" % r)
    if not RED:
        h = db.one("select md5(prosrc) from pg_proc where oid = 'public.tally_check_heads(uuid,date,jsonb,text)'::regprocedure")
        ok(h in text, "the body on the stand is 305's (%s)" % h)
        ok(db.one("select has_function_privilege('authenticated', 'public.tally_check_gone_lines(uuid,date,text)', 'execute')::text") == "false"
           and db.one("select has_function_privilege('service_role', 'public.tally_check_gone_lines(uuid,date,text)', 'execute')::text") == "true", "the helper: service_role only")
        r = st.psql_text(open(R305).read()); ok(r.returncode == 0 and db.one("select md5(prosrc) from pg_proc where oid = 'public.tally_check_heads(uuid,date,jsonb,text)'::regprocedure") == "c72a9b39fb12869dbcc47b225d09989d"
                                                 and db.one("select to_regprocedure('public.tally_check_gone_lines(uuid,date,text)')::text") is None, "the rollback puts 222's body back (%s)" % r.stderr[-200:])
        r = st.psql_text(text); ok(r.returncode == 0, "305 again after the rollback (%s)" % r.stderr[-200:])
        db.sql("create or replace function public.tally_check_heads(p_book uuid, p_day date, p_heads jsonb, p_via text) returns jsonb language sql security definer set search_path = public, pg_temp as $f$ select '{}'::jsonb $f$")
        r = st.psql_text(text)
        ok(r.returncode != 0 and db.one("select tally_check_heads(null, null, null, null)::text") == "{}", "another body stops 305, nothing changed (%s)" % r.stderr[-160:])
    else:
        ok(False, "the guard (no file)")
finally:
    bye()
print("PASSED: 0 failures" if not fails else "FAILED: %d" % len(fails))
sys.exit(1 if fails else 0)
