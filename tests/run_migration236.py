"""python3 tests/run_migration236.py - server/tally-cloud/migration-236-auto-check-futile.sql (17-Dec-2026, branch
next-fix-check-loop). Staging: a Tally Payroll part Tally set aside in its Import Exceptions ("created 0 of 1, exceptions 1",
no voucher number, lastVchId "0") had 202's recheck ask the bridge's check by narration again and again for a day (asked, 10
tries "unable", given up, asked again), which the bridge can never answer; while one waited, 212's tally_post_withdraw refused,
so Payroll's "post again" could not retire the part; once a part was withdrawn, 212's guard made the recheck fail every 10
minutes for ever. On a throwaway PostgreSQL (pg_stand, port 31236 unless PG236_PORT, its data under /tmp/cl236 unless
PG236_DIR, removed after; never a real database) with the posting queue of post_queue_stand (32 -> 174, 184, 185, 199-202),
then 212 (its triggers armed), 234 and 236; made-up firm, client and entries only.
  0. the file: one transaction, lock_timeout 10 s; nothing dropped, truncated or deleted; names no real database; grants
     explicit; security definer, search_path public, pg_temp; runs twice; the name guard
  1. tally_post_check_futile: true for a set-aside part (no number, no Tally id, lastVchId "0"), a numbered entry Tally made
     nothing of, an entry with no number and no reply; false for a numbered entry with no reply, a reply that made something,
     a Tally id in the reply or on the id row, an entry not in the posting
  2. 202's recheck of a set-aside part: no check asked (none made), no error, the recheck stays open; of an entry the bridge
     can look up (a number, no reply): asked as before. 200's ask the same (by the trigger, any check asked by itself)
  3. a withdrawn entry: 202's recheck asks nothing and does not fail (was: "Not possible: ... withdrawn" every 10 minutes);
     a person's check for it is still refused by 212's guard; a person's check for a set-aside entry is still made
  4. tally_post_withdraw: a waiting check asked by itself for the set-aside part is closed (superseded, "withdrawn: never
     sent again") and the part withdrawn; still busy (nothing closed) with a person's waiting check, a "not seen" one, a
     check of an entry the bridge could look up, or a running posting; a late bridge answer to the closed check changes
     nothing; the withdrawn part is never queued again
RED_WITHOUT_236=1: the same checks without the file (they fail)."""
import os, re, sys, json, shutil
os.environ["TMPDIR"] = os.environ.get("PG236_DIR") or "/tmp/cl236"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA, BK
RED = os.environ.get("RED_WITHOUT_236") == "1"
SQL = PS.SQLDIR
M236 = os.path.join(SQL, "migration-236-auto-check-futile.sql")
EXTRA = [os.path.join(SQL, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
                                         "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M236).read() if os.path.exists(M236) and not RED else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 10 s")
ok(bool(text) and not re.search(r"\b(drop|truncate|delete\s+from|insert\s+into)\b", code) and not re.search(r"\bupdate\s+public\.", code), "add-only: nothing dropped, truncated, deleted or written by the file itself")
ok(bool(text) and sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == ["tally_post_check_futile", "tally_post_checks_auto_skip", "tally_post_withdraw"], "its three functions only")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok(code.count("security definer set search_path = public, pg_temp") == 3, "security definer, search_path public, pg_temp (each)")
ok("revoke all on function public.tally_post_check_futile(uuid, text, boolean) from public, anon, authenticated;" in text and "grant execute on function public.tally_post_check_futile(uuid, text, boolean) to service_role;" in text
   and "revoke all on function public.tally_post_checks_auto_skip() from public, anon, authenticated, service_role;" in text
   and "revoke all on function public.tally_post_withdraw(uuid, text, text) from public, anon, authenticated, service_role;" in text and "grant execute on function public.tally_post_withdraw(uuid, text, text) to authenticated;" in text,
   "grants explicit: futile to service_role, the trigger's to nobody, withdraw to authenticated")

st = PS.Stand(int(os.environ.get("PG236_PORT") or 31236), extra=EXTRA); db = st.db
def bye():
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
def sql_try(stmt):
    try: db.sql(stmt); return ""
    except RuntimeError as e: return " ".join(l for l in str(e).splitlines() if "ERROR" in l)[:300] or str(e)[:300]
try:
    # 182's light days (234 needs the table) and auth.role as Supabase has it
    db.sql("""create table if not exists public.tally_light_days (book_id uuid not null references public.tally_books(book_id) on delete cascade, firm_id uuid not null, day date not null,
                why text not null check (why in ('post', 'fill')), queued_at timestamptz not null default now(), handed_at timestamptz, primary key (book_id, day));
              create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;""")
    for p in ("migration-212-post-withdraw.sql", "migration-234-post-auto-finish.sql"):
        r = st.psql_text(open(os.path.join(SQL, p)).read())
        if r.returncode: raise SystemExit("%s does not run on the stand: %s" % (p, r.stderr[-300:]))
    db.sql("select public.tally_post_withdraw_arm()")
    st.grants()
    if text:
        r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-400:]))
        r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        db.sql("create function public.tally_post_check_futile(p_x int) returns int language sql as 'select 1'")
        r = st.psql_text(text); ok(r.returncode != 0 and "tally_post_check_futile exists that is not 236" in r.stderr, "the name guard stops on another tally_post_check_futile (%s)" % r.stderr.strip()[-80:])
        db.sql("drop function public.tally_post_check_futile(int)")
        r = st.psql_text(open(os.path.join(SQL, "migration-212-post-withdraw.sql")).read())
        ok(r.returncode != 0 and "already used by something else" in r.stderr, "212's file run again after 236 is refused by its own guard (never puts the old withdraw back silently)")
        db.sql("revoke all on function public.tally_post_checks_auto_skip() from service_role; revoke all on function public.tally_post_withdraw(uuid, text, text) from service_role")
        st.grants(); db.sql("revoke all on function public.tally_post_checks_auto_skip() from service_role; revoke all on function public.tally_post_withdraw(uuid, text, text) from service_role")
        trg = db.one("select string_agg(tgname, ',' order by tgname) from pg_trigger where tgrelid = 'public.tally_post_checks'::regclass and not tgisinternal")
        ok(trg == "tally_post_checks_auto_skip,tally_post_checks_withdrawn", "the skip trigger sorts before 212's guard (%s)" % trg)
    ME = "00000000-0000-0000-0000-000000000200"
    J = lambda n: "%08d-0000-4000-8000-000000000236" % n
    PID = lambda n: "dc-tp-202611-c1-p%d" % n
    XML = lambda eid, no="": '<VOUCHER VCHTYPE="Payroll" ACTION="Create"><DATE>20261130</DATE>%s<NARRATION>Made-up salary | TDSDesk:%s</NARRATION><AMOUNT>-1000.00</AMOUNT></VOUCHER>' % (
        ("<VOUCHERNUMBER>%s</VOUCHERNUMBER>" % no) if no else "", eid)
    # the staging reply, made-up: Tally set it aside in its Import Exceptions
    SET_ASIDE = lambda eid: {"id": eid, "ok": False, "guid": "", "held": False, "kind": "voucher", "state": "unknown", "vchId": "", "vchNo": "", "batchN": 1, "errors": 0,
                             "reason": "Tally's reply: created 0 of 1, exceptions 1", "created": 0, "altered": 0, "ignored": 0, "accepted": True, "batchEnd": "0", "masterId": "",
                             "lastVchId": "0", "vchNumber": "", "exceptions": 1, "needsReview": True, "outcomeUnknown": True, "message": "Tally's reply: created 0 of 1, exceptions 1"}
    def job(n, eid, reply=None, no="", status="done", accepted=True, ids_extra=""):
        res = [reply] if reply else []
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, taken_at, first_taken_at, attempts, seq, results, items, updated_at) values (%s, %s, 'c1', %s, %s, %s, 1, %s, %s, %s, now() - interval '3 hours', now() - interval '3 hours', 1, 1, %s, %s, now() - interval '3 hours')"
               % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": [{"id": eid, "xml": XML(eid, no)}], "ledger": ""})), q(status), q(BA), q(BA), q(json.dumps(res)),
                  q(json.dumps([{"id": eid, "kind": "voucher", "state": "needs_review", "reason": "Tally's reply: created 0 of 1, exceptions 1"}]))))
        db.sql("insert into tally_post_ids (firm_id, client_id, fincom_id, entry_id, job_id, live, accepted_at%s) values (%s, 'c1', %s, %s, %s, true, %s%s) on conflict (job_id, fincom_id) do update set live = true"
               % ((", " + ids_extra.split("=")[0]) if ids_extra else "", q(F), q(eid), q(eid), q(J(n)), "now() - interval '3 hours'" if accepted else "null", (", " + ids_extra.split("=", 1)[1]) if ids_extra else ""))
        # 202: the register's record needs review (since 3 hours), its recheck due now
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, company, book_id, state, vch_type, vch_date, amount, job_id, source, changed_at) values (%s, 'c1', %s, %s, 'voucher', %s, %s, 'needs_review', 'Payroll', '2026-11-30', 1000, %s, 'reply', now() - interval '3 hours') on conflict (firm_id, fincom_id) do update set state = 'needs_review', job_id = excluded.job_id, changed_at = excluded.changed_at"
               % (q(F), q(eid), q(eid), q(CO), q(BK), q(J(n))))
        return eid
    futile = lambda n, eid: db.one("select tally_post_check_futile(%s, %s)::text" % (q(J(n)), q(eid))) if text else "n/a"
    checks = lambda n: json.loads(db.one("select coalesce(json_agg(json_build_array(state, auto, coalesce(words, '')) order by id), '[]')::text from tally_post_checks where job_id = %s" % q(J(n))))
    def recheck(n):
        db.one("select tally_post_recheck_enroll()::text")
        try: return json.loads(db.one("select tally_post_recheck_job(%s)::text" % q(J(n))))
        except RuntimeError as e: return {"_error": " ".join(l for l in str(e).splitlines() if "ERROR" in l)[:300]}
    rcrow = lambda n: json.loads(db.one("select row_to_json(t)::text from (select state, coalesce(words, '') words, tries from tally_post_rechecks where job_id = %s) t" % q(J(n))) or "null")
    def ask(n, eid, who=ME, auto=True, state="waiting"):
        return sql_try("insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, auto, state) values (%s, %s, %s, %s, %s, 'made-up', %s, %s)"
                       % (q(F), q(J(n)), q(eid), q(CO), q(who), "true" if auto else "false", q(state)))
    withdraw = lambda n, eid, uid=STAFF: st.rpc(uid, "select tally_post_withdraw(%s, %s, 'retired by Daily Check: made-up')::text" % (q(J(n)), q(eid)))

    print("== 1. tally_post_check_futile")
    e1 = job(1, PID(1), SET_ASIDE(PID(1)))
    e2 = job(2, PID(2), dict(SET_ASIDE(PID(2)), outcomeUnknown=False), no="P/7")                      # numbered, Tally made nothing
    e3 = job(3, PID(3), None)                                                                         # no number, no reply
    e4 = job(4, PID(4), None, no="P/9")                                                               # numbered, no reply: the bridge can look
    e5 = job(5, PID(5), dict(SET_ASIDE(PID(5)), created=1, ok=True, vchId="4471"))                    # made something
    e6 = job(6, PID(6), dict(SET_ASIDE(PID(6)), lastVchId="4472"))                                    # a Tally id (one-voucher request)
    e7 = job(7, PID(7), SET_ASIDE(PID(7)))                                                            # a Tally id on the id row
    db.sql("update tally_post_ids set reply_vch = '4473' where job_id = %s" % q(J(7)))
    got = [futile(n, e) for n, e in ((1, e1), (2, e2), (3, e3), (4, e4), (5, e5), (6, e6), (7, e7))] + [futile(1, "dc-tp-202611-c1-p99")]
    ok(got == ["true", "true", "true", "false", "false", "false", "false", "false"], "set aside / numbered made nothing / no number no reply: futile; numbered no reply / made something / Tally id in reply / on id row / not in the posting: not (%s)" % got)
    strict = [db.one("select tally_post_check_futile(%s, %s, true)::text" % (q(J(n)), q(e))) if text else "n/a" for n, e in ((1, e1), (2, e2), (3, e3))]
    ok(strict == ["true", "true", "false"], "strict (the withdraw's): a reply of Tally's required: no number and no reply is not futile (the bridge may settle it from its own record) (%s)" % strict)
    ok("tally_member_name(uuid, uuid)" in text, "the name guard requires tally_member_name (the review's nit)")

    print("== 2. 202's recheck asks no check that can never settle; one the bridge can look up, as before")
    o1 = recheck(1); o4 = recheck(4)
    ok("_error" not in str(o1) and checks(1) == [] and (rcrow(1) or {}).get("state") == "open", "set-aside part: no check asked, no error, its recheck open (%s; %s; %s)" % (o1, checks(1), rcrow(1)))
    ok([c[:2] for c in checks(4)] == [["waiting", True]], "numbered entry with no reply: asked by itself as before (%s)" % checks(4))
    # 200's way (any insert asked by itself goes through the trigger)
    ok(ask(3, e3) == "" and checks(3) == [], "an insert asked by itself for an entry with no number and no reply: not made (%s)" % checks(3))

    print("== 3. a withdrawn entry: the recheck asks nothing and does not fail; a person's check")
    e8 = job(8, PID(8), SET_ASIDE(PID(8)))
    db.sql("update tally_post_ids set withdrawn_at = now(), withdrawn_why = 'made-up' where job_id = %s" % q(J(8)))
    o8 = recheck(8); rc8 = rcrow(8) or {}
    ok("Not possible" not in json.dumps(o8) and "Could not be rechecked" not in rc8.get("words", "") and checks(8) == [], "withdrawn: no error, nothing asked (%s; %s)" % (o8, rc8))
    ok("withdrawn" in ask(8, e8, who=STAFF, auto=False), "a person's check for the withdrawn entry: still refused by 212 (in words)")
    ok(ask(1, e1, who=STAFF, auto=False) == "" and [c[:2] for c in checks(1)] == [["waiting", False]], "a person's check for a set-aside entry: made as before (%s)" % checks(1))

    print("== 4. tally_post_withdraw closes a futile check asked by itself, only that")
    e10 = job(10, PID(10), SET_ASIDE(PID(10)))
    db.sql("alter table tally_post_checks disable trigger tally_post_checks_auto_skip") if text else None
    ask(10, e10)   # (as one asked before 236: the trigger off for the made-up row)
    db.sql("alter table tally_post_checks enable trigger tally_post_checks_auto_skip") if text else None
    cid = db.one("select id::text from tally_post_checks where job_id = %s" % q(J(10)))
    r = withdraw(10, e10); c10 = checks(10)
    ok(r.get("ok") is True and c10[0][0] == "superseded" and "never sent again" in c10[0][2] and db.one("select (withdrawn_at is not null)::text from tally_post_ids where job_id = %s" % q(J(10))) == "true",
       "the set-aside part: its waiting check closed (superseded, words) and the part withdrawn (%s; %s)" % (r, c10))
    rep = json.loads(db.one("set role service_role; select tally_post_check_report(%s, %s, %s, true, %s, 'notseen', '', '', 'made-up late answer')::text" % (cid, q(DA), q(BA), q(CO))))
    row = json.loads(db.one("select row_to_json(t)::text from (select k.state, i.live, i.released_at is null as unreleased, j.status from tally_post_checks k join tally_post_ids i on i.job_id = k.job_id join tally_post_jobs j on j.id = k.job_id where k.id = %s) t" % cid))
    ok(rep.get("already") is True and row == {"state": "superseded", "live": True, "unreleased": True, "status": "done"}, "a late 'not seen' from the bridge: changes nothing, nothing released (%s; %s)" % (rep, row))
    qa = sql_try("update tally_post_jobs set status = 'waiting' where id = %s" % q(J(10)))
    ok(qa.startswith("ERROR") and db.one("select status from tally_post_jobs where id = %s" % q(J(10))) == "done", "the withdrawn part is never queued again (refused by the queue's guards) (%s)" % qa[:120])
    # still busy, nothing closed
    e11 = job(11, PID(11), SET_ASIDE(PID(11))); ask(11, e11, who=STAFF, auto=False)
    r = withdraw(11, e11); ok(r.get("busy") is True and [c[0] for c in checks(11)] == ["waiting"], "a person's waiting check: still busy, untouched (%s)" % r)
    e12 = job(12, PID(12), None, no="P/12"); ask(12, e12)
    r = withdraw(12, e12); ok(r.get("busy") is True and [c[0] for c in checks(12)] == ["waiting"], "a check the bridge could still answer (a number): still busy, untouched (%s)" % r)
    e13 = job(13, PID(13), SET_ASIDE(PID(13)))
    db.sql("insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, auto, state) values (%s, %s, %s, %s, %s, 'made-up', true, 'notseen')" % (q(F), q(J(13)), q(e13), q(CO), q(ME)))
    r = withdraw(13, e13); ok(r.get("busy") is True and [c[0] for c in checks(13)] == ["notseen"], "a 'not seen' check: still busy (%s)" % r)
    e15 = job(15, PID(15), None)   # (review F1) no number, no reply in the cloud: a lost report, the bridge may still settle it
    db.sql("alter table tally_post_checks disable trigger tally_post_checks_auto_skip") if text else None
    ask(15, e15)
    db.sql("alter table tally_post_checks enable trigger tally_post_checks_auto_skip") if text else None
    r = withdraw(15, e15); ok(r.get("busy") is True and [c[0] for c in checks(15)] == ["waiting"] and db.one("select (withdrawn_at is null)::text from tally_post_ids where job_id = %s" % q(J(15))) == "true",
                              "no number, no reply: withdraw still busy while the check asked by itself waits (%s)" % r)
    e14 = job(14, PID(14), SET_ASIDE(PID(14)))
    db.sql("alter table tally_post_checks disable trigger tally_post_checks_auto_skip") if text else None
    ask(14, e14)
    db.sql("alter table tally_post_checks enable trigger tally_post_checks_auto_skip") if text else None
    db.sql("update tally_post_jobs set status = 'running' where id = %s" % q(J(14)))
    r = withdraw(14, e14); ok(r.get("busy") is True and [c[0] for c in checks(14)] == ["waiting"] and db.one("select (withdrawn_at is null)::text from tally_post_ids where job_id = %s" % q(J(14))) == "true",
                              "a running posting: busy, its check left waiting (the closing undone) (%s)" % r)
    r = withdraw(10, "dc-tp-202611-c1-p77"); ok(r.get("ok") is False and "not in this posting" in str(r.get("error")), "an entry not in the posting: refused (%s)" % r)
    r = withdraw(10, e10, uid="77777777-7777-7777-7777-777777777236"); ok("_error" in r or r.get("ok") is False, "no member: refused")
    print("== 5. cost: 100 checks asked by itself on a posting of 5,000 entries (the trigger reads the posting for each)")
    import time
    db.sql("""insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, attempts, seq, results)
              select %s, %s, 'c1', %s, %s, jsonb_build_object('masters', '[]'::jsonb, 'ledger', '', 'vouchers', jsonb_agg(jsonb_build_object('id', 'big-' || g, 'xml', '<VOUCHER VCHTYPE="Payment"><DATE>20261130</DATE><NARRATION>x | TDSDesk:big-' || g || '</NARRATION></VOUCHER>')))
                     , 5000, 'done', %s, %s, 1, 1, jsonb_agg(jsonb_build_object('id', 'big-' || g, 'ok', false, 'created', 0, 'altered', 0, 'exceptions', 1, 'lastVchId', '0', 'batchN', 50))
                from generate_series(1, 5000) g""" % (q(J(50)), q(F), q(CO), q(DA), q(BA), q(BA)))
    t = time.time()
    db.sql("insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, auto) select %s, %s, 'big-' || g, %s, %s, 'made-up', true from generate_series(1, 100) g on conflict do nothing" % (q(F), q(J(50)), q(CO), q(ME)))
    dt = time.time() - t; n50 = db.one("select count(*)::text from tally_post_checks where job_id = %s" % q(J(50)))
    ok((n50 == "0" if text else True) and dt < 15, "100 asked: %s made, %.2f s" % (n50, dt))
finally:
    bye()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
