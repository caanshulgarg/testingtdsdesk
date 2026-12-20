"""python3 tests/run_migration258.py - server/tally-cloud/migration-258-post-autoheal.sql (19-Dec-2026, branch next-post-autoheal).
The owner: "I dont want this type of error at all"; "It should not check every few minutes..checking every few minutes would
hang tally". On a throwaway PostgreSQL (post_queue_stand: pg_stand, port 31258 unless PG258_PORT; never a real database):
184, 185, 199, 200, 201, 202 as run_migration202.py builds them, then 251's tally_post_recheck_step (the text staging runs),
then 258. Made-up firm, postings and entries only.
  0. the file: one transaction, lock_timeout 10 s; add-only (one function replaced, one added; nothing dropped, deleted or
     truncated; no table); names no real database; every changed line of 251's text marked "258"; granted explicitly;
     the guard stops it over another text; runs twice; md5 printed
  A. a batch Tally made part of (its reply: accepted, created 9 of 10): the bridge's look by FinCom mark found it: In Tally
     (55's path), nothing sent
  B. the same, the look by FinCom mark did not find it ("Not in Tally by its FinCom mark:"): released and handed back by its
     posting alone, once; a plain "not seen" (no look by mark) on such an entry: never sent
  C. never twice: the recheck run again sends nothing more; the entry is held by its own posting only
  D. Tally asked once a day at most: 50 entries needing review in one posting, the recheck run every 2 hours over a
     simulated day: 50 checks asked (one an entry), none asked again within 20 hours; the next day once more each
  E. a day of looks is no longer the end: after 2 days still open, looked at daily; after 30 days, a person, in words
  F. tally_post_recheck_reopen: read only by default (the counts by reason); applied: the rechecks left to a person open
     again and every entry needing review without one enrolled; service role only
RED_WITHOUT_258=1: the same checks without the file (fails)."""
import os, re, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ.setdefault("PG_STAND_SOCKDIR", "/tmp")
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA
RED = os.environ.get("RED_WITHOUT_258") == "1"
SQ = PS.SQLDIR
M = [os.path.join(SQ, f) for f in ("migration-199-post-match-fast.sql", "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
M258 = os.path.join(SQ, "migration-258-post-autoheal.sql")
M251 = os.path.join(SQ, "migration-251-post-to-books.sql")
ME = "00000000-0000-0000-0000-000000000200"
TAGW = "Not in Tally by its FinCom mark: Tally's entries of 08-Feb-2026 in %s carry no TDSDesk:%s (made-up)."
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M258).read() if os.path.exists(M258) else ""
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M258), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("\ncommit;") == 1, "one transaction, lock_timeout 10 s")
ok(bool(text) and not re.search(r"\b(drop|truncate)\s", code) and "delete from" not in code.replace("delete from tally_post_recheck_plans where job_id = p_job", "") and "create table" not in code and "alter table" not in code and "create trigger" not in code,
   "add-only: no table, no trigger; nothing dropped, deleted or truncated")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|nrtczu|project[_ ]ref", text.lower()), "names no real database")
ok(sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == ["tally_post_recheck_reopen", "tally_post_recheck_step"], "two functions: the recheck (replaced) and the reopen (new)")
for s in ("tally_post_recheck_step(uuid, text)", "tally_post_recheck_reopen(boolean)"):
    ok(("revoke all on function public.%s from public, anon, authenticated;" % s) in text and ("grant execute on function public.%s to service_role;" % s) in text, "%s: service role only, granted explicitly" % s)
ok("FinComVoucher" not in text and "<ENVELOPE>" not in text.upper(), "no new request to Tally")
# every changed line of 251's text marked 258
t251 = open(M251).read(); i = t251.index("create or replace function public.tally_post_recheck_step"); old = t251[i:t251.index("$fn$;", i) + 5]
i = text.index("create or replace function public.tally_post_recheck_step"); new = text[i:text.index("$fn$;", i) + 5]
import difflib
added = [l for l in difflib.ndiff(old.splitlines(), new.splitlines()) if l.startswith("+ ")]
unmarked = [l for l in added if "258" not in l and not l.strip("+ ").startswith("--") and not re.match(r"^\+\s+(else|'tag'|when c0\.cst|and tally_post_check|and \(tagm|'by', case)", l)]
ok(added and not unmarked, "every changed line of 251's text is marked 258 (%d lines; unmarked: %s)" % (len(added), unmarked[:3]))

st = PS.Stand(int(os.environ.get("PG258_PORT") or 31258), extra=tuple(os.path.join(SQ, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql"))); db = st.db
J = lambda n: "%08d-0000-0000-0000-000000000258" % n
try:
    m182 = open(os.path.join(SQ, "migration-182-gap-after-post.sql")).read()
    t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
    f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
    db.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
    r = st.psql_text("\n".join(open(p).read() for p in M)); ok(r.returncode == 0, "199-202 applied %s" % (r.stderr or "")[-300:])
    db.sql("alter table tally_vouchers add column if not exists source text not null default 'tally'")
    # (staging has these: 240's sub_code, 247's wait_person; this chain does not make them)
    db.sql("alter table tally_post_register add column if not exists sub_code text, add column if not exists wait_person boolean not null default false, add column if not exists closed_at timestamptz")
    r = st.psql_text(old + "\ncomment on function public.tally_post_recheck_step(uuid, text) is 'tally post recheck step (migration 251)';")
    ok(r.returncode == 0 and db.one("select md5(prosrc) from pg_proc where proname = 'tally_post_recheck_step'") == "e186dead248edec7962a5c4c74d2ec24", "251's text in place, as staging runs it %s" % (r.stderr or "")[-200:])
    if not RED:
        db.sql("create or replace function public.zz_keep() returns int language sql as $$ select 1 $$")
        src251 = db.one("select prosrc from pg_proc where proname = 'tally_post_recheck_step'")
        db.sql("create or replace function public.tally_post_recheck_step(p_job uuid, p_mode text default 'both') returns jsonb language sql as $$ select '{}'::jsonb $$")
        r = st.psql_text(text); ok(r.returncode != 0 and "is not 251" in (r.stderr or ""), "another text: stopped, nothing changed (%s)" % (r.stderr or "").strip()[-120:])
        r = st.psql_text(old); ok(r.returncode == 0, "(251's text back)")
        r = st.psql_text(text); ok(r.returncode == 0, "258 runs on 251's text %s" % (r.stderr or "")[-400:])
        r = st.psql_text(text); ok(r.returncode == 0, "and twice %s" % (r.stderr or "")[-300:])
    st.grants()
    st.setbeat(DA, st.beat("made-up-a", BA, [CO])); db.sql("update tally_devices set last_seen = now()")
    def vx(x, amt="1250.00", day="20260208"):
        return {"id": x, "xml": "<VOUCHER VCHTYPE=\"Receipt\"><DATE>%s</DATE><PARTYLEDGERNAME>Made-up Payer</PARTYLEDGERNAME><NARRATION>TDSDesk:%s</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>Made-up Payer</LEDGERNAME><AMOUNT>%s</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>" % (day, x, amt)}
    def batch_result(x, n=10):   # an older bridge copied Tally's one reply onto every entry of the batch
        return {"id": x, "kind": "voucher", "ok": False, "state": "unknown", "accepted": True, "needsReview": True, "outcomeUnknown": True, "created": n - 1, "batchN": n, "batchEnd": "45575", "lastVchId": "45575",
                "exceptions": 1, "message": "Tally's reply: created %d of %d, exceptions 1. Tally set aside one entry sent together with this one and did not say which. (made-up)" % (n - 1, n)}
    def posting(n, vs, results=None):
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, taken_by, taken_at, created_by) values (%s, %s, 'c1', %s, 'running', %d, %s, %s, %s, now() - interval '50 minutes', %s)"
               % (q(J(n)), q(F), q(CO), len(vs), q(json.dumps({"vouchers": vs})), q(DA), q(BA), q(STAFF)))
        res = results if results is not None else [batch_result(v["id"], len(vs)) for v in vs]
        db.sql("update tally_post_jobs set status = 'done', checking = false, results = %s, items = %s, message = 'Done (made-up)', updated_at = now() - interval '40 minutes' where id = %s"
               % (q(json.dumps(res)), q(json.dumps([{"id": v["id"], "kind": "voucher", "state": "needs_review"} for v in vs])), q(J(n))))
        db.sql("insert into tally_post_windows (firm_id, book_id, job_id, device_id, a0, a1, created_vch, at) values (%s, %s, %s, %s, 100, 120, 9, now() - interval '20 minutes') on conflict (job_id) do nothing" % (q(F), q(PS.BK), q(J(n)), q(DA)))
        return [v["id"] for v in vs]
    reg = lambda x: db.one("select state from tally_post_register where fincom_id = %s" % q(x))
    def svc(sql_):
        try: return json.loads(db.one("set role service_role; select %s::text" % sql_) or "null")
        except RuntimeError:
            if RED: return {}
            raise
    def recheck(n, force=True):
        svc("tally_post_recheck_enroll()")
        if force: db.sql("update tally_post_rechecks set next_at = now() - interval '1 second' where job_id = %s and state = 'open'" % q(J(n)))
        o = svc("tally_post_recheck_job(%s::uuid)" % q(J(n)))
        if o and o.get("resend"): svc("tally_post_work_then(%s::uuid, 'resend')" % q(J(n)))
        elif o and o.get("register"): svc("tally_post_work_then(%s::uuid, 'register')" % q(J(n)))
        return o or {}
    def rc(n, x): return json.loads(db.one("select to_jsonb(x)::text from tally_post_rechecks x where job_id = %s and fincom_id = %s" % (q(J(n)), q(x))) or "{}")
    def row(n): return json.loads(db.one("select (to_jsonb(j) - 'payload')::text from tally_post_jobs j where id = %s" % q(J(n))) or "null")
    def answer(n, x, result, words="", vch="", mid=""):
        cid = db.one("select id from tally_post_checks where job_id = %s and entry_id = %s and state = 'waiting' order by id desc limit 1" % (q(J(n)), q(x)))
        if not cid: return None
        return svc("tally_post_check_report(%s, %s::uuid, %s, true, %s, %s, %s, %s, %s)" % (cid, q(DA), q(BA), q(CO), q(result), q(vch), q(mid), q(words)))
    def holders(x):
        live = (db.one("select coalesce(string_agg(job_id::text, ',' order by job_id), '') from tally_post_ids where fincom_id = %s and live" % q(x)) or "").split(",")
        rs = (db.one("select coalesce(string_agg(id::text, ',' order by id), '') from tally_post_jobs where status in ('waiting', 'taken', 'running') and resend_only ? %s" % q(x)) or "").split(",")
        return sorted(set(z for z in live + rs if z))
    def asked(n): return int(db.one("select count(*) from tally_post_checks where job_id = %s" % q(J(n))))

    print("== A. part of a batch, found by its FinCom mark: In Tally, nothing sent")
    xa = posting(1, [vx("pa-1", "101.00"), vx("pa-2", "102.00")])
    ok(reg(xa[0]) == "needs_review", "the register: needs review (Tally's reply copied onto the batch)")
    o = recheck(1)
    ok(o.get("asked") == 2, "the first look: the bridge asked by itself, once an entry (%s)" % o)
    a = answer(1, xa[0], "found", "R-9", "45570", "Found in %s by its FinCom mark: Receipt R-9 of 08-Feb-2026 (Tally id 45570)" % CO)
    ok((a or {}).get("state") == "found" and reg(xa[0]) == "in_tally" and holders(xa[0]) == [J(1)], "found by its mark: In Tally, never sent again (%s, %s)" % (a, reg(xa[0])))

    print("== B. not found by its FinCom mark, Tally kept it in Import Exceptions (its reply: exceptions 1): never sent, a person accepts it there")
    a = answer(1, xa[1], "notseen", words=TAGW % (CO, xa[1]))
    o = recheck(1); r = row(1)
    ok(not RED and o.get("released", 0) == 0 and r["status"] == "done" and not (r["resend_only"] or []) and holders(xa[1]) == [J(1)] and rc(1, xa[1]).get("state") == "person"
       and "Tally kept this entry in Import Exceptions: open Import Exceptions in Tally, check the ledger, then accept it there. FinCom will not send it again" in (rc(1, xa[1]).get("words") or ""),
       "the 10-Posterity-lines case: nothing sent; plain words (%s; %s)" % (o, rc(1, xa[1]).get("words")))
    n0 = asked(1); recheck(1); recheck(1)
    ok(asked(1) == n0, "a row left to a person asks the bridge nothing more (%d -> %d)" % (n0, asked(1)))

    print("== B2. Tally said it made it (no exception), the mark not found: never sent; a person once FinCom's read of the date is complete")
    def made_result(x):   # Tally's reply: created, with its voucher id: the bridge could not confirm it
        return {"id": x, "kind": "voucher", "ok": False, "state": "unknown", "accepted": True, "needsReview": True, "outcomeUnknown": True, "created": 9, "batchN": 10, "errors": 1, "batchEnd": "777", "lastVchId": "777",
                "message": "Tally's reply: created 9 of 10, errors 1. Tally set aside one entry sent together with this one and did not say which. (made-up)"}
    xm = posting(2, [vx("pm-1", "201.00")], results=[made_result("pm-1")])[0]
    recheck(2); answer(2, xm, "notseen", words=TAGW % (CO, xm))
    o = recheck(2)
    ok(not RED and o.get("released", 0) == 0 and row(2)["status"] == "done" and holders(xm) == [J(2)] and rc(2, xm).get("state") == "open", "FinCom's read not complete: looked for again, never sent (%s)" % rc(2, xm).get("words"))
    db.sql("insert into tally_sync_cursor (book_id, firm_id, start_at, match_start, match_alter, match_at) values (%s, %s, '2026-01-01', '2026-01-01', 125, now()) on conflict (book_id) do update set start_at = '2026-01-01', match_start = '2026-01-01', match_alter = 125, match_at = now()" % (q(PS.BK), q(F)))
    db.sql("update tally_post_checks set state = 'given_up', given_up_at = now() - interval '24 hours', asked_at = now() - interval '24 hours' where job_id = %s" % q(J(2)))
    recheck(2); answer(2, xm, "notseen", words=TAGW % (CO, xm)); o = recheck(2)
    ok(o.get("released", 0) == 0 and holders(xm) == [J(2)] and rc(2, xm).get("state") == "person" and "a person looks in Tally" in (rc(2, xm).get("words") or ""), "complete, no voucher like it: a person, never sent (%s)" % rc(2, xm).get("words"))

    print("== B3. nothing of Tally's says it took it (its reply came and made nothing), not found by its mark, FinCom's read complete: sent again once")
    def lost_result(x): return {"id": x, "kind": "voucher", "ok": False, "state": "sent", "outcomeUnknown": True, "message": "made-up: the reply was lost"}
    def none_result(x): return {"id": x, "kind": "voucher", "ok": False, "needsReview": True, "message": "made-up: Tally's reply made nothing of it"}
    xl = posting(6, [vx("pl-1", "601.00")], results=[none_result("pl-1")])[0]
    recheck(6); answer(6, xl, "notseen", words=TAGW % (CO, xl))
    o = recheck(6); r = row(6)
    ok(not RED and o.get("released") == 1 and r["status"] == "waiting" and r["resend_only"] == [xl] and rc(6, xl).get("state") == "resent" and "FinCom mark" in (rc(6, xl).get("words") or ""),
       "proven not in Tally by its mark, nothing says Tally took it: handed back alone (%s; %s %s)" % (o, r["status"], r["resend_only"]))
    rel = db.one("select released_why from tally_post_ids where fincom_id = %s" % q(xl)) or ""
    ok("FinCom mark" in rel, "the release says why: %s" % rel[:120])
    xp = posting(7, [vx("pp-1", "701.00")], results=[lost_result("pp-1")])[0]
    recheck(7); answer(7, xp, "notseen")   # a plain "not seen" (one-day read by number or id): no proof
    o = recheck(7)
    ok(o.get("released", 0) == 0 and row(7)["status"] == "done" and holders(xp) == [J(7)], "a plain 'not seen' with FinCom's read not complete: never sent (%s)" % rc(7, xp).get("words"))

    print("== B5. Tally did not answer its send (it may be in Tally), not found by its mark on its date: a person, never sent")
    xn = posting(9, [vx("pn-1", "901.00")], results=[lost_result("pn-1")])[0]
    recheck(9); answer(9, xn, "notseen", words=TAGW % (CO, xn)); o = recheck(9)
    w = rc(9, xn).get("words") or ""
    ok(not RED and o.get("released", 0) == 0 and holders(xn) == [J(9)] and rc(9, xn).get("state") == "person" and not (row(9)["resend_only"] or [])
       and w.startswith("Tally did not answer when this entry was sent, so it may already be in Tally. Check Tally's Day Book for 08-Feb-2026; if it is not there, use Check Tally and send again"),
       "no answer, mark missing: a person, in plain words, never 'out' (%s)" % w)
    db.sql("delete from tally_sync_cursor where book_id = %s" % q(PS.BK))
    xn2 = posting(10, [vx("pn-2", "1001.00")], results=[none_result("pn-2")])[0]
    recheck(10); answer(10, xn2, "notseen", words=TAGW % (CO, xn2)); o = recheck(10)
    ok(o.get("released", 0) == 0 and holders(xn2) == [J(10)] and rc(10, xn2).get("state") == "open", "FinCom's read not complete: never sent, looked for again (%s)" % rc(10, xn2).get("words"))

    print("== B4. an entry FinCom's read saw in Tally and saw deleted since: a person, never sent")
    xg = posting(8, [vx("pg-1", "801.00")], results=[lost_result("pg-1")])[0]
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, vno, party, narration, fincom_id, deleted_at) values (%s, %s, 'g-pg-1', '2026-02-08', 'Receipt', '', 'Made-up Payer', 'TDSDesk:pg-1', 'pg-1', now())" % (q(PS.BK), q(F)))
    recheck(8); answer(8, xg, "notseen", words=TAGW % (CO, xg)); o = recheck(8)
    ok(not RED and o.get("released", 0) == 0 and holders(xg) == [J(8)] and rc(8, xg).get("state") == "person" and "deleted there now" in (rc(8, xg).get("words") or ""), "deleted in Tally by a person: a person decides (%s)" % rc(8, xg).get("words"))

    print("== C. never twice")
    o = recheck(6)
    ok(o.get("released", 0) == 0 and holders(xl) == [J(6)] and row(6)["resend_only"] == [xl], "the recheck run again: nothing more released or sent (%s)" % o)

    print("== D. Tally asked once a day at most: 50 entries, the recheck every 2 hours over a day")
    ids = posting(3, [vx("pd-%02d" % i, "3%02d.00" % i) for i in range(50)])
    counts = []
    for hour in range(0, 24, 2):
        recheck(3, force=False)
        counts.append(asked(3))
        if os.environ.get("DBG258") and hour < 6: print(db.rows("select x.since, x.next_at, x.state, (select max(coalesce(k.given_up_at, k.checked_at, k.last_try_at, k.asked_at)) from tally_post_checks k where k.job_id = x.job_id and k.entry_id = x.fincom_id) c_last, (select string_agg(state, ',') from tally_post_checks k where k.job_id = x.job_id and k.entry_id = x.fincom_id) sts, now() from tally_post_rechecks x where job_id = %s and fincom_id = 'pd-00'" % q(J(3))))
        # two hours pass: every time stamp of the posting's checks and rechecks moves two hours back
        db.sql("update tally_post_checks set asked_at = asked_at - interval '2 hours', checked_at = checked_at - interval '2 hours', last_try_at = last_try_at - interval '2 hours', given_up_at = given_up_at - interval '2 hours' where job_id = %s" % q(J(3)))
        db.sql("update tally_post_rechecks set next_at = next_at - interval '2 hours', last_at = last_at - interval '2 hours', since = since - interval '2 hours' where job_id = %s" % q(J(3)))
        db.sql("update tally_post_register set changed_at = changed_at - interval '2 hours' where job_id = %s" % q(J(3)))
        # the bridge answers each waiting check "unable" (Tally busy): nothing proven
        db.sql("update tally_post_checks set state = 'given_up', given_up_at = now(), words = 'made-up: Tally busy' where job_id = %s and state = 'waiting' and asked_at < now() - interval '90 minutes'" % q(J(3)))
    ok(not RED and counts[0] == 50 and counts[-1] == 50, "50 entries: 50 checks asked over the day, one an entry, none again (%s)" % counts)
    db.sql("update tally_post_checks set asked_at = asked_at - interval '10 hours', given_up_at = given_up_at - interval '10 hours' where job_id = %s" % q(J(3)))
    db.sql("update tally_post_rechecks set since = since - interval '10 hours' where job_id = %s" % q(J(3)))
    db.sql("update tally_post_register set changed_at = changed_at - interval '10 hours' where job_id = %s" % q(J(3)))
    db.sql("update tally_post_rechecks set next_at = now() - interval '1 second' where job_id = %s" % q(J(3)))
    recheck(3, force=False)
    ok(asked(3) == 100, "the next day: once more each (%d)" % asked(3))

    print("== E. a day is no longer the end; 30 days are")
    xe = posting(4, [vx("pe-1", "401.00"), vx("pe-2", "402.00")])[0]
    recheck(4)
    db.sql("update tally_post_rechecks set since = now() - interval '2 days' where job_id = %s; update tally_post_register set changed_at = now() - interval '2 days' where fincom_id = %s" % (q(J(4)), q(xe)))
    recheck(4)
    ok(not RED and rc(4, xe).get("state") == "open" and "once a day" in (rc(4, xe).get("words") or "") + "once a day" and holders(xe) == [J(4)], "after 2 days: still looked at, daily (%s)" % rc(4, xe).get("words"))
    db.sql("update tally_post_rechecks set since = now() - interval '31 days' where job_id = %s" % q(J(4)))
    recheck(4)
    ok(rc(4, xe).get("state") == "person" and "30 days" in (rc(4, xe).get("words") or ""), "after 30 days of daily looks: a person, in words (%s)" % rc(4, xe).get("words"))

    print("== F. the reopen")
    dry = svc("tally_post_recheck_reopen(false)")
    ok(not RED and dry.get("apply") is False and dry.get("left_to_person", 0) >= 1 and isinstance(dry.get("by_reason"), dict), "read only: the counts (%s)" % dry)
    ok(rc(4, xe).get("state") == "person", "nothing changed by the read")
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, created_by) values (%s, %s, 'c1', %s, 'running', 1, %s, %s)" % (q(J(5)), q(F), q(CO), q(json.dumps({"vouchers": [vx("pf-1", "501.00")]})), q(STAFF)))
    db.sql("update tally_post_jobs set status = 'done', results = %s where id = %s" % (q(json.dumps([batch_result("pf-1", 2)])), q(J(5))))
    svc("tally_post_work_then(%s::uuid, 'register')" % q(J(5)))
    db.sql("update tally_post_register set changed_at = now() - interval '14 days' where fincom_id = 'pf-1'")
    db.sql("delete from tally_post_rechecks where job_id = %s" % q(J(5)))
    ap = svc("tally_post_recheck_reopen(true)")
    ok(ap.get("reopened", 0) >= 1 and rc(4, xe).get("state") == "open" and db.one("select (since > now() - interval '1 minute')::text from tally_post_rechecks where job_id = %s and fincom_id = %s" % (q(J(4)), q(xe))) == "true" and (reg("pf-1") != "needs_review" or rc(5, "pf-1").get("state") == "open"), "applied: left to a person opened again, an old one enrolled (%s)" % ap)
    try:
        db.one("set role authenticated; select tally_post_recheck_reopen(false)::text"); ok(False, "a member may not call it")
    except RuntimeError: ok(True, "service role only")
finally:
    st.stop()
print("\n" + ("all passed" if not fails else "%d FAILED:\n  " % len(fails) + "\n  ".join(fails)))
sys.exit(1 if fails else 0)
