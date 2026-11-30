"""python3 run_migration223.py - server/tally-cloud/migration-223-post-copy-resend-many.sql (30-Nov-2026, branch
next-fix-gone-repost). Bank lines FinCom posted, deleted in Tally since (FinCom's copy of Tally shows them deleted), did not
post again: 219's tally_post_copy_resend hands its posting back for ONE entry (resend_only replaced, the posting waiting
again), so the second line of the same posting was answered "still being sent" and a statement of hundreds of such lines
went back a line or two per press. 223 decides every entry of one earlier posting at once, by 219's own rules, and hands
that posting back once for all the entries it released.
On a throwaway PostgreSQL (pg_stand, port 31223 unless PG223_PORT, its data under /tmp/reup223 unless PG223_DIR, removed
after; never a real database), the posting queue as post_queue_stand builds it (174, then 184, 185, 199-202) and 219;
made-up firm and entries only.
  0. the file: one transaction, lock_timeout 10 s; add-only (one function made; nothing dropped, deleted or altered);
     names no real database; grants (authenticated; revoked from public, anon); security definer, search_path; runs twice
  1. one posting of four lines (entry ids unlike their FinCom ids, as a statement uploaded again gives them): two deleted
     in a fresh copy, one a regular voucher there, one with nothing in the copy: the two released (an owner's release, the
     copy's words) and the posting handed back ONCE for both (resend_only both entry ids); the other two untouched, said
  2. the entries asked by FinCom id or by entry id alike; an id not in the posting is said, the others still decided
  3. a stale copy (nothing applied since the send): every entry 'unsure', nothing changes
  4. a recorder line of one voucher's day still fetching: that entry 'unsure', the others go
  5. a failed, a cancelled and a running posting: refused with their own words, nothing changes
  6. a look-only member and anon may not run it
  7. the name guard: another function of that name stops the file
RED_WITHOUT_223=1: the same checks without the file (they fail)."""
import os, re, sys, json
os.environ["TMPDIR"] = os.environ.get("PG223_DIR") or "/tmp/reup223"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import shutil
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA, BK
RED = os.environ.get("RED_WITHOUT_223") == "1"
M219 = os.path.join(PS.SQLDIR, "migration-219-post-copy-resend.sql")
M223 = os.path.join(PS.SQLDIR, "migration-223-post-copy-resend-many.sql")
EXTRA = [os.path.join(PS.SQLDIR, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
                                               "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
FN = "tally_post_copy_resend_many"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M223).read() if os.path.exists(M223) and not RED else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 10 s")
body = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
ok(bool(text) and not re.search(r"\b(drop|truncate|alter|delete from|create table|insert into|update)\b", body), "add-only outside the function: nothing dropped, deleted, altered or written")
ok(bool(text) and sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == [FN], "makes %s only" % FN)
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok("revoke all on function public.%s(uuid, text[]) from public, anon, authenticated;" % FN in text and "grant execute on function public.%s(uuid, text[]) to authenticated;" % FN in text,
   "grants: revoked from public, anon, authenticated, then granted to authenticated")
ok("security definer set search_path = public, pg_temp" in text, "security definer, search_path public, pg_temp")

st = PS.Stand(int(os.environ.get("PG223_PORT") or 31223), extra=EXTRA); db = st.db
def bye():
    st.stop(); shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
try:
    r = st.psql_text(open(M219).read()); ok(r.returncode == 0, "219 runs on the stand first" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    if text:
        r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        r = st.psql_text(text); ok(r.returncode == 0, "runs twice")
        db.sql("create function public.%s(p_x int) returns int language sql as 'select 1'" % FN)
        r = st.psql_text(text); ok(r.returncode != 0 and ("named %s exists" % FN) in r.stderr, "the name guard stops on another %s (%s)" % (FN, r.stderr.strip()[-90:]))
        db.sql("drop function public.%s(int)" % FN)
        st.grants()
    LOOK = "77777777-7777-7777-7777-777777777223"
    db.sql("insert into members values (%s, %s, 'Look', 'readonly', true) on conflict do nothing" % (q(LOOK), q(F)))
    J = lambda n: "%08d-0000-0000-0000-000000000223" % n
    DAY = {"a": "2026-09-03", "b": "2026-09-04", "c": "2026-09-05", "d": "2026-09-06"}
    # a bank posting: entries "<stmt>-<n>" carrying the FinCom id "f<...>" in the narration, as the Bank screen sends them
    def job(n, fids, status="done", accepted=True, sent_now=False):
        vs = [{"id": "st%d-%d" % (n, i + 1), "bank": True,
               "xml": '<VOUCHER VCHTYPE="Payment" ACTION="Create"><DATE>%s</DATE><NARRATION>Made-up payment | TDSDesk:%s</NARRATION></VOUCHER>' % (DAY.get(f[-1], "2026-09-07").replace("-", ""), f)} for i, f in enumerate(fids)]
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, taken_at, first_taken_at, attempts, seq, results) values (%s, %s, 'c1', %s, %s, %s, %d, %s, %s, %s, %s, %s, 1, 1, %s)"
               % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": vs, "ledger": "Demo Bank"})), len(vs), q(status), q(BA), q(BA),
                  *(["now()"] * 2 if sent_now else ["now() - interval '3 hours'"] * 2),
                  q(json.dumps([{"id": v["id"], "ok": True, "byReply": True, "verified": False, "kind": "voucher", "state": "posted"} for v in vs]))))
        for v, f in zip(vs, fids):
            db.sql("insert into tally_post_ids (firm_id, client_id, fincom_id, entry_id, job_id, live, accepted_at) values (%s, 'c1', %s, %s, %s, %s, %s) on conflict (job_id, fincom_id) do update set live = excluded.live, accepted_at = excluded.accepted_at"
                   % (q(F), q(f), q(v["id"]), q(J(n)), "true" if status == "done" else "false", "now() - interval '3 hours'" if accepted else "null"))
        return [v["id"] for v in vs]
    def copy(fid, deleted=False):
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, narration, cancelled, optional, fincom_id, deleted_at) values (%s, %s, %s, %s, 9, 'Payment', %s, %s, false, false, %s, %s)"
               % (q(BK), q(F), q("g-" + fid), q(DAY.get(fid[-1], "2026-09-07")), q("P/" + fid), q("Made-up payment | TDSDesk:" + fid), q(fid), "now() - interval '1 hour'" if deleted else "null"))
    def line(state="applied", day=None):
        db.sql("insert into tally_recorder_lines (firm_id, client_id, book_id, device_id, line_id, event, received_at, state, vch_date) values (%s, 'c1', %s, %s, %s, 'altered', now(), %s, %s)"
               % (q(F), q(BK), q(DA), q("line-%s" % db.one("select (count(*) + 1)::text from tally_recorder_lines")), q(state), q(day) if day else "null"))
    run = lambda uid, n, ids, role="authenticated": st.rpc(uid, "select %s(%s, %s::text[])::text" % (FN, q(J(n)), q("{" + ",".join(ids) + "}")), role)
    jrow = lambda n: json.loads(db.one("select row_to_json(t)::text from (select status, resend_only, message from tally_post_jobs where id = %s) t" % q(J(n))))
    live = lambda n: dict(json.loads(db.one("select coalesce(json_agg(json_build_array(fincom_id, live) order by fincom_id), '[]')::text from tally_post_ids where job_id = %s" % q(J(n)))))
    why = lambda n, f: db.one("select coalesce(released_by, '') || '|' || coalesce(released_why, '') from tally_post_ids where job_id = %s and fincom_id = %s" % (q(J(n)), q(f)))
    untouched = lambda n: jrow(n)["status"] == "done" and jrow(n)["resend_only"] is None
    items = lambda r: {x.get("id"): x for x in (r.get("items") or [])}

    print("== 3. a stale copy: every entry unsure, nothing changes")
    job(3, ["f3a", "f3b"]); copy("f3a", deleted=True); copy("f3b", deleted=True)
    r = run(STAFF, 3, ["f3a", "f3b"]); it = items(r)
    ok(set(it) == {"f3a", "f3b"} and all(x.get("state") == "unsure" for x in it.values()) and untouched(3) and live(3) == {"f3a": True, "f3b": True}, "stale: unsure, nothing released (%s)" % r)
    line()
    print("== 1. one posting of four lines: two deleted in a fresh copy go back together; the other two are said")
    e1 = job(1, ["f1a", "f1b", "f1c", "f1d"]); copy("f1a", deleted=True); copy("f1b", deleted=True); copy("f1c"); line()
    r = run(STAFF, 1, ["f1a", "f1b", "f1c", "f1d"]); it = items(r); jr = jrow(1)
    ok(r.get("ok") is True and r.get("resent") is True and r.get("n") == 2, "the answer: two sent again (%s)" % {k: r.get(k) for k in ("ok", "resent", "n", "state", "error")})
    ok(it.get("f1a", {}).get("state") == "deleted" and it.get("f1a", {}).get("resent") is True and it.get("f1b", {}).get("resent") is True, "each deleted one: deleted, sent again (%s)" % [it.get("f1a"), it.get("f1b")])
    ok(it.get("f1c", {}).get("state") == "there" and it.get("f1c", {}).get("vno") == "P/f1c" and it.get("f1d", {}).get("state") == "none", "the regular voucher: there; nothing in the copy: none (%s)" % [it.get("f1c"), it.get("f1d")])
    ok(jr["status"] == "waiting" and sorted(jr["resend_only"] or []) == sorted(e1[:2]), "the posting handed back ONCE, for both entries (%s)" % jr)
    ok(live(1) == {"f1a": False, "f1b": False, "f1c": True, "f1d": True} and why(1, "f1a").startswith("owner|") and "deleted in Tally" in why(1, "f1a"), "the two released as an owner's release with the copy's words; the others kept (%s; %s)" % (live(1), why(1, "f1a")))
    reg = dict(json.loads(db.one("select coalesce(json_agg(json_build_array(fincom_id, state) order by fincom_id), '[]')::text from tally_post_register where fincom_id like 'f1%'")))
    ok(reg.get("f1a") in ("queued", "released") and reg.get("f1b") in ("queued", "released") and reg.get("f1c") not in ("queued", "released"), "the posting register no longer says the two are in Tally (%s)" % reg)
    r2 = run(STAFF, 1, ["f1c"])
    ok(r2.get("state") == "busy" and live(1)["f1c"] is True, "asked again while handed back: busy, nothing changes (%s)" % r2.get("state"))
    print("== 2. asked by entry id, and an id not in the posting")
    e2 = job(2, ["f2a", "f2b"]); copy("f2a", deleted=True); copy("f2b", deleted=True); line()
    r = run(OWNER, 2, [e2[0], "f2b", "fzz"]); it = items(r)
    ok(it.get(e2[0], {}).get("resent") is True and it.get("f2b", {}).get("resent") is True and it.get("fzz", {}).get("state") == "notin", "by entry id and by FinCom id alike; the stranger said (%s)" % it)
    ok(sorted(jrow(2)["resend_only"] or []) == sorted(e2), "both handed back (%s)" % jrow(2))
    print("== 4. a recorder line of one voucher's day still fetching: that one unsure, the other goes")
    # (the stand's recorder table as staging has it now: 'fetching' among its states, as run_migration219.py sets it)
    db.sql("alter table tally_recorder_lines drop constraint if exists tally_recorder_lines_state_check; alter table tally_recorder_lines add constraint tally_recorder_lines_state_check check (state = any (array['received', 'applied', 'duplicate', 'stale', 'held', 'failed', 'replaced', 'fetching']))")
    e4 = job(4, ["f4a", "f4b"], sent_now=True); copy("f4a", deleted=True); copy("f4b", deleted=True); line(); line("fetching", day=DAY["b"])
    r = run(STAFF, 4, ["f4a", "f4b"]); it = items(r)
    ok(it.get("f4a", {}).get("resent") is True and it.get("f4b", {}).get("state") == "unsure" and jrow(4)["resend_only"] == [e4[0]] and live(4) == {"f4a": False, "f4b": True}, "the fetching day's entry waits, the other goes (%s; %s)" % (it, jrow(4)))
    print("== 5. a failed, a cancelled and a running posting")
    for n, s, word in [(5, "failed", "Retry"), (6, "cancelled", "cancelled"), (7, "running", "still being sent")]:
        job(n, ["f%da" % n], status=s); copy("f%da" % n, deleted=True); line()
        before = jrow(n)
        r = run(STAFF, n, ["f%da" % n])
        ok(r.get("ok") is False and word in (r.get("error") or "") and jrow(n) == before, "a %s posting: refused with its words, nothing changes (%s)" % (s, r.get("error")))
    print("== 6. who may")
    job(8, ["f8a"]); copy("f8a", deleted=True); line()
    r = run(LOOK, 8, ["f8a"]); ok("_error" in r and untouched(8), "a look-only member is refused (%s)" % str(r)[:120])
    r = run(STAFF, 8, ["f8a"], role="anon"); ok("_error" in r and untouched(8), "anon may not run it (%s)" % str(r)[:120])
finally:
    bye()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
