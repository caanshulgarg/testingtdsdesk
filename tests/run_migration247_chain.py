"""python3 run_migration247_chain.py - migration 247 on the real chain (reviews of fe7308505 and 5199a5da3): the posting
queue's stand (post_queue_stand: 32 -> ... -> 111, 142, 128, 161, 174, with 184 and 185), 182's read-back pieces, 199, 200,
201, 202, 219, 223, 229, then 230, 240, 243, 244 and 247, then 247 again. Made-up firm, client and entries only, on a
throwaway PostgreSQL.
  - every one applies; 247 twice (idempotent); its functions' search_path, SECURITY DEFINER, lock_timeout and grants; one
    pg_cron job the house way; the guard trigger before 243's unclose;
  - 200, 202, 219, 223, 229 as written again by 247: each the original with its one change marked (247), nothing else;
  - (H-1/H-2, the second review's repro) a closed duplicate never stalls a system writer: the cron's requeue (one UPDATE
    across all firms) with a closed record in J5 still requeues J6; 201's register pass of a big posting
    (register_sync_max 2) with one closed entry settles the others, no give-up;
  - (H-1 b) the RPCs a person calls say so: release, copy_resend, person_resend refuse a closed duplicate in words;
    copy_resend_many skips it, says so, and decides the others;
  - (M-2) 202's recheck never takes a closed record, nor one FinCom reopened (wait_person); an open one as before;
  - (L-1) a person's Reopen clears the twin columns."""
import sys, os, re, json, difflib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA
SQ = PS.SQLDIR
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
M = lambda n: os.path.join(SQ, sorted(x for x in os.listdir(SQ) if x.startswith("migration-%s-" % n))[0])
M247 = os.path.join(SQ, "migration-247-post-register-resolve.sql")
st = PS.Stand(int(os.environ.get("PG247C_PORT") or 55793), extra=(M("184"), M("185")))
db = st.db
J = lambda n: "%08d-0000-0000-0000-000000000247" % n
try:
    m182 = open(M("182")).read()
    t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
    f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
    db.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
    r = st.psql_text("\n".join(open(M(n)).read() for n in ("199", "200", "201", "202")))
    ok(r.returncode == 0, "199, 200, 201, 202 apply (%s)" % r.stderr[-200:])
    db.sql("create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('fincom.role', true), '') $$;"
           "create table if not exists records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);"
           "alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists fincom_id text, add column if not exists optional boolean;"
           "create table if not exists tally_period_days (book_id uuid, firm_id uuid, day date, counted_at timestamptz, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));")
    extra = []
    for n in ("219", "223", "229"):
        r = st.psql_text(open(M(n)).read()); extra.append((n, r.returncode, r.stderr[-200:]))
    ok(not [e for e in extra if e[1]], "219, 223, 229 apply (%s)" % [e for e in extra if e[1]])
    bad = []
    for n in ("230", "240", "243", "244", "247"):
        r = st.psql_text(open(M(n)).read())
        if r.returncode: bad.append((n, r.stderr[-300:]))
    ok(not bad, "230, 240, 243, 244, 247 apply (%s)" % bad)
    r = st.psql_text(open(M247).read()); ok(r.returncode == 0, "247 a second time (%s)" % r.stderr[-200:])
    fx = {x["proname"]: x for x in db.rows("""select p.proname, p.prosecdef::text sd, coalesce(array_to_string(p.proconfig, ','), '') cfg,
        coalesce((select string_agg(distinct a.grantee::regrole::text, ',' order by a.grantee::regrole::text) from aclexplode(p.proacl) a where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '') ex
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('tally_post_register_resolve', 'tally_post_register_resolve_for', 'tally_post_register_resolve_all',
          'tally_post_register_dup_verdicts', 'tally_post_register_line_text', 'tally_post_register_xml_tag', 'tally_post_register_xml_bank', 'tally_post_register_vlive',
          'tally_post_register_closed_guard', 'tally_post_register_closed_rechecks', 'tally_post_register_release')""")}
    ok(len(fx) == 11 and all("search_path=public, pg_temp" in x["cfg"] for x in fx.values()), "every 247 function: search_path public, pg_temp (%d)" % len(fx))
    ok(all(fx[n]["sd"] == "true" for n in ("tally_post_register_resolve", "tally_post_register_resolve_for", "tally_post_register_resolve_all", "tally_post_register_dup_verdicts", "tally_post_register_release", "tally_post_register_closed_guard", "tally_post_register_closed_rechecks")),
       "SECURITY DEFINER where it reads or writes the register")
    ok(all("lock_timeout=5s" in fx[n]["cfg"] for n in ("tally_post_register_resolve", "tally_post_register_resolve_for", "tally_post_register_resolve_all")), "lock_timeout in the three that write")
    ex = {n: fx[n]["ex"] for n in fx}
    ok(ex["tally_post_register_resolve"] == "authenticated" and ex["tally_post_register_resolve_all"] == "service_role" and "authenticated" in ex["tally_post_register_release"].split(",") and "anon" not in ex["tally_post_register_release"]
       and all(ex[n] == "" for n in ("tally_post_register_resolve_for", "tally_post_register_dup_verdicts", "tally_post_register_line_text", "tally_post_register_xml_tag", "tally_post_register_xml_bank", "tally_post_register_vlive", "tally_post_register_closed_guard", "tally_post_register_closed_rechecks")),
       "EXECUTE: resolve and release for authenticated, resolve_all for service_role, the rest for nobody (%s)" % ex)
    jobs = db.rows("select jobname, command from cron.job where jobname = 'tally-post-register-resolve'")
    ok(len(jobs) == 1 and jobs[0]["command"] == "select public.tally_post_register_resolve_all()", "pg_cron: one job, the same after a second run (%s)" % jobs)
    tg = [x["tgname"] for x in db.rows("select tgname from pg_trigger where tgrelid = 'public.tally_post_register'::regclass and not tgisinternal and tgtype & 2 = 2 order by tgname")]
    ok("tally_post_register_aclosed_guard" in tg and "tally_post_register_unclose" in tg and tg.index("tally_post_register_aclosed_guard") < tg.index("tally_post_register_unclose"), "the guard runs before 243's unclose (%s)" % tg)
    # ---- the functions 247 writes again: the original with its one change, nothing else (and the same grants)
    t247 = open(M247).read()
    def fn(text, name):
        i = text.index("create or replace function public.%s(" % name)
        j = re.compile(r"\n(end )?\$(function|fn)\$;\n").search(text, i).end()
        k = text.find("\n\n", j); tail = text[j:k if k > 0 else None]
        return text[i:j], [l for l in tail.splitlines() if l.startswith(("revoke", "grant", "comment"))]
    diffs = {}
    for n, name in (("200", "tally_post_resend_owed"), ("202", "tally_post_recheck_enroll"), ("202", "tally_post_recheck_any"), ("219", "tally_post_copy_resend"), ("223", "tally_post_copy_resend_many"), ("229", "tally_post_person_resend")):
        (a, ga), (b, gb) = fn(open(M(n)).read(), name), fn(t247, name)
        d = [l for l in difflib.unified_diff(a.splitlines(), b.splitlines(), lineterm="", n=0) if l[:1] in "+-" and not l.startswith(("+++", "---"))]
        rem, add = [l for l in d if l.startswith("-")], [l for l in d if l.startswith("+")]
        diffs[name] = {"removed": len(rem), "added": len(add), "only247": all(("closed" in l or "wait_person" in l or "(247)" in l or l.strip() == "+end if;" or re.match(r"^\+\s*end if;$", l)) for l in add), "grants": ga == gb}
    ok(all(v["only247"] and v["removed"] <= 1 and v["grants"] for v in diffs.values()), "200/202/219/223/229 written again: only the (247) change differs from the original, the same grants (%s)" % diffs)
    st.grants()
    st.setbeat(DA, st.beat("made-up-a", BA, [CO])); db.sql("update tally_devices set last_seen = now()")
    def vx(x, amt="1250.00"):
        return {"id": x, "xml": "<VOUCHER VCHTYPE=\"Receipt\"><DATE>20261117</DATE><PARTYLEDGERNAME>Made-up Kite</PARTYLEDGERNAME><NARRATION>line %s | TDSDesk:%s</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>Made-up Bank</LEDGERNAME><BANKALLOCATIONS.LIST><AMOUNT>-%s</AMOUNT></BANKALLOCATIONS.LIST><AMOUNT>-%s</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>" % (x, x, amt, amt)}
    def reg(x): return db.one("select state || coalesce(' closed:' || closed_as, '') from tally_post_register where fincom_id = %s" % q(x))
    def job(n): return db.one("select status from tally_post_jobs where id = %s" % q(J(n)))
    def enq(jid, xs): return st.rpc(STAFF, "select tally_post_enqueue_to(%s::uuid, 'c1', %s::jsonb, null, null)::text" % (q(jid), q(json.dumps({"masters": [], "vouchers": [vx(x) for x in xs]}))))
    def results(xs, review=False): return [dict({"id": x, "kind": "voucher", "ok": False, "state": "failed", "message": "made-up: already sent from this computer"}, **({"needsReview": True, "state": "needs_review", "message": "made-up: Tally's reply needs a look"} if review else {})) for x in xs]
    def close_dup(x):   # as 247's resolve writes a close
        db.sql("update tally_post_register set closed_at = now(), closed_as = 'duplicate', closed_note = 'Duplicate — already in Tally as Receipt 1 dated 17-Nov-2026. made-up', closed_twin_guid = 'g-twin', closed_twin_book = %s where fincom_id = %s" % (q(PS.BK), q(x)))
    def finish(n, xs, status="done", review=False):
        db.sql("update tally_post_jobs set status = 'taken', taken_by = %s, device_id = %s, taken_at = now() where id = %s" % (q(BA), q(DA), q(J(n))))
        db.sql("set role service_role; update tally_post_jobs set status = '%s', results = %s, items = '[]', updated_at = now() where id = %s" % (status, q(json.dumps(results(xs, review))), q(J(n))))
    # ---- (H-1/H-2) the cron's requeue across all firms: a closed record in J5 never stalls J6
    enq(J(5), ["d1", "d2"]); enq(J(6), ["e1", "e2"])
    for n in (5, 6):
        db.sql("update tally_post_jobs set status = 'taken', taken_by = %s, device_id = %s, taken_at = now() - interval '1 hour', seq = 1 where id = %s" % (q(BA), q(DA), q(J(n))))
    db.sql("set role service_role; update tally_post_jobs set status = 'running', results = %s, items = '[]', updated_at = now() where id = %s" % (q(json.dumps(results(["d1"]))), q(J(5))))
    db.sql("set role service_role; update tally_post_jobs set status = 'running', updated_at = now() where id = %s" % q(J(6)))
    close_dup("d1")
    db.sql("update tally_post_jobs set updated_at = now() - interval '3 hours', taken_at = now() - interval '3 hours' where id in (%s, %s)" % (q(J(5)), q(J(6))))
    r = st.psql_text("set role service_role; select tally_post_requeue();")
    ok(r.returncode == 0 and job(6) == "waiting", "(H-1) the cron's requeue with a closed record in J5: no error, J6 requeued (J5 %s, J6 %s; %s)" % (job(5), job(6), r.stderr[-160:]))
    ok(reg("d1") == "refused closed:duplicate" and reg("e1") == "queued", "(H-1) the closed row left as it was, the others queued (d1 %s, e1 %s)" % (reg("d1"), reg("e1")))
    # ---- (H-2) 201's register pass of a big posting (register_sync_max 2) with one closed entry
    enq(J(10), ["h1", "h2", "h3"]); finish(10, ["h1", "h2", "h3"], "failed"); close_dup("h1")
    db.sql("alter database postgres set fincom.register_sync_max = '2'")
    db.sql("set fincom.register_sync_max = '2'; set role service_role; update tally_post_jobs set status = 'waiting', taken_at = null where id = %s" % q(J(10)))
    outs = []
    for i in range(7):
        try: outs.append(db.one("set fincom.register_sync_max = '2'; set role service_role; select tally_post_register_step(%s::uuid, 2000)::text" % q(J(10))) or "")
        except Exception as e: outs.append("ERR " + str(e)[-160:])
    db.sql("alter database postgres reset fincom.register_sync_max")
    errs = db.one("select count(*)::text from tally_post_work_errors t where t::text like %s" % q("%" + J(10) + "%")) if db.one("select coalesce(to_regclass('public.tally_post_work_errors')::text, '')") else "0"
    ok(not any("gave_up" in o or o.startswith("ERR") or '"ok": false' in o for o in outs) and reg("h2") == "queued" and reg("h3") == "queued" and reg("h1") == "refused closed:duplicate" and errs == "0",
       "(H-2) a big posting's register pass with one closed entry: no give-up, the others queued, the closed one left (%s, %s, %s; %s; errors %s)" % (reg("h1"), reg("h2"), reg("h3"), [o[:70] for o in outs], errs))
    # ---- (H-1 b) the RPCs a person calls say so
    enq(J(1), ["a1", "a2", "a3"]); finish(1, ["a1", "a2", "a3"]); close_dup("a1")
    r1 = st.rpc(STAFF, "select tally_post_register_release('a1', 'made-up why')::text")
    ok(isinstance(r1, dict) and r1.get("ok") is False and r1.get("closed") is True, "(H-1 b) release (Not in Tally) of a closed duplicate: refused in words (%s)" % r1)
    r2 = st.rpc(STAFF, "select tally_post_copy_resend(%s::uuid, 'a1')::text" % q(J(1)))
    r3 = st.rpc(STAFF, "select tally_post_person_resend(%s::uuid, 'a1', true)::text" % q(J(1)))
    r4 = st.rpc(STAFF, "select tally_post_copy_resend_many(%s::uuid, array['a1', 'a2'])::text" % q(J(1)))
    it4 = {x.get("id"): x for x in (r4.get("items") or [])} if isinstance(r4, dict) else {}
    ok(isinstance(r2, dict) and r2.get("state") == "closed" and isinstance(r3, dict) and r3.get("state") == "closed", "(H-1 b) copy_resend and person_resend of a closed duplicate: refused in words (%s | %s)" % (r2, r3))
    ok(it4.get("a1", {}).get("state") == "closed" and "a2" in it4 and it4["a2"].get("state") != "closed", "(H-1 b) copy_resend_many: the closed one skipped and said, the other decided as before (%s)" % r4)
    # ---- (M-2) 202's recheck never takes a closed record, nor one FinCom reopened
    enq(J(11), ["k1", "k2", "k3"]); finish(11, ["k1", "k2", "k3"], "done", review=True)
    ks = (reg("k1"), reg("k2"), reg("k3"))
    close_dup("k1"); db.sql("update tally_post_register set wait_person = true where fincom_id = 'k3'")
    db.sql("set role service_role; select tally_post_recheck_enroll()")
    rc_ = {x["fincom_id"]: x["state"] for x in db.rows("select fincom_id, state from tally_post_rechecks where job_id = %s" % q(J(11)))}
    ok(ks[1] == "needs_review" and "k1" not in rc_ and "k3" not in rc_ and rc_.get("k2") == "open", "(M-2) 202's recheck takes the open one, never the closed one nor the one FinCom reopened (%s; %s)" % (rc_, ks))
    # ---- (check F1, asked: does 243 have the hole?) a person's own close (243) of a refused entry in a FAILED posting, then
    # the person's whole Retry of that posting (tally_post_enqueue -> 201's enqueue_core, resend_only null): reported, not fixed
    enq(J(12), ["m1", "m2"]); finish(12, ["m1", "m2"], "failed")
    c243 = st.rpc(OWNER, "select tally_post_register_close(array['m1'], 'duplicate', 'made-up: a person''s close', false)::text")
    payload = db.one("select payload::text from tally_post_jobs where id = %s" % q(J(12)))
    rt = st.rpc(STAFF, "select tally_post_enqueue(%s::uuid, 'c1', %s::jsonb)::text" % (q(J(12)), q(payload)))
    hole = db.one("select status || '|' || coalesce(resend_only::text, 'null') || '|' || (payload::text like '%%TDSDesk:m1%%')::text from tally_post_jobs where id = %s" % q(J(12)))
    print("  (243 hole) close:", c243, "| retry:", rt, "| posting:", hole, "| m1:", reg("m1"))
    ok(True, "(F1, reported) a person's 243 close then a whole Retry of its failed posting: posting %s, m1 %s" % (hole, reg("m1")))
    # ---- (L-1) a person's Reopen clears the twin columns
    st.rpc(OWNER, "select tally_post_register_close(array['a1'], null, 'not a duplicate after all (made-up)', true)::text")
    ok(db.one("select coalesce(closed_twin_guid, '-') || ' ' || coalesce(closed_twin_book::text, '-') from tally_post_register where fincom_id = 'a1'") == "- -", "(L-1) a person's Reopen clears the twin columns")
finally:
    db.stop()
print("FAILED %d" % len(fails) if fails else "all passed")
raise SystemExit(1 if fails else 0)
