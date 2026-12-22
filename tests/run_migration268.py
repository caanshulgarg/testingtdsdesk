"""python3 tests/run_migration268.py - server/tally-cloud/migration-268-recheck-person.sql (22-Dec-2026, branch fix-recheck-268).
The owner: never check Tally every few minutes (it hangs Tally). On a throwaway PostgreSQL (post_queue_stand, port 31268 unless
PG268_PORT; never a real database): 199-202 and 251 as run_migration258.py builds them, then 258, then 268. Made-up data only.
  0. the file: lock_timeout 5 s, one transaction, add-only, granted explicitly, guarded, runs twice; md5 printed
  K. a voucher of the same day and amount in Tally, not like the entry: a person at once, in the same words; the bridge not asked
  T. Tally's reply says it took it, not found: stays open, next look in 24 hours, the bridge asked once; after 30 days a person, not asked
  1. tally_post_checks_for: an auto check tried once is given up, not handed out; a person's check tried once is handed out
  2. tally_post_recheck_run: an auto check waiting over 24 hours is given up with no bridge polling; a person's is not"""
import os, re, sys, json, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
os.environ.setdefault("PG_STAND_SOCKDIR", "/tmp")
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA
SQ = PS.SQLDIR
M = [os.path.join(SQ, f) for f in ("migration-199-post-match-fast.sql", "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
M251 = os.path.join(SQ, "migration-251-post-to-books.sql")
M258 = os.path.join(SQ, "migration-258-post-autoheal.sql")
M268 = os.path.join(SQ, "migration-268-recheck-person.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M268).read()
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M268), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^set lock_timeout = '5s';\nbegin;", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("\ncommit;") == 1, "lock_timeout 5 s, one transaction")
ok(not re.search(r"\b(drop|truncate)\s", code) and "delete from" not in code.replace("delete from tally_post_recheck_plans where job_id = p_job", "") and "create table" not in code and "alter table" not in code, "add-only")
ok(not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok(sorted(re.findall(r"create or replace function public\.(\w+)\(", code)) == ["tally_post_checks_for", "tally_post_recheck_run", "tally_post_recheck_step"], "three functions replaced")
for s in ("tally_post_recheck_step(uuid, text)", "tally_post_checks_for(uuid, text, boolean)", "tally_post_recheck_run(uuid[])"):
    ok(("revoke all on function public.%s from public, anon, authenticated;" % s) in text and ("grant execute on function public.%s to service_role;" % s) in text, "%s: service role only" % s)
ok(code.count("security definer\n set search_path to 'public', 'pg_temp'") == 3, "security definer, search_path public, pg_temp (x3)")

st = PS.Stand(int(os.environ.get("PG268_PORT") or 31268), extra=tuple(os.path.join(SQ, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql"))); db = st.db
J = lambda n: "%08d-0000-0000-0000-000000000268" % n
md5 = lambda f: db.one("select md5(prosrc) from pg_proc where oid = to_regprocedure('public.%s')" % f)
try:
    m182 = open(os.path.join(SQ, "migration-182-gap-after-post.sql")).read()
    t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
    f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
    db.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
    r = st.psql_text("\n".join(open(p).read() for p in M)); ok(r.returncode == 0, "199-202 applied %s" % (r.stderr or "")[-300:])
    db.sql("alter table tally_vouchers add column if not exists source text not null default 'tally'")
    db.sql("alter table tally_post_register add column if not exists sub_code text, add column if not exists wait_person boolean not null default false, add column if not exists closed_at timestamptz")
    t251 = open(M251).read(); i = t251.index("create or replace function public.tally_post_recheck_step"); old = t251[i:t251.index("$fn$;", i) + 5]
    r = st.psql_text(old); ok(r.returncode == 0, "251's recheck %s" % (r.stderr or "")[-200:])
    r = st.psql_text(open(M258).read()); ok(r.returncode == 0, "258 %s" % (r.stderr or "")[-300:])
    ok(md5("tally_post_recheck_step(uuid,text)") == "9d19e57dc15aff6b8dc74241e34461d0", "258's recheck here is the text staging runs")
    for f, m in (("tally_post_checks_for(uuid,text,boolean)", "538e96501895e81f24caafa1d46c827e"), ("tally_post_recheck_run(uuid[])", "f758984601ec4e9340e7f60a5648306c")):
        ok(md5(f) == m, "%s here is the text staging runs" % f)
    src = db.one("select prosrc from pg_proc where proname = 'tally_post_checks_for'")
    db.sql("create or replace function public.tally_post_checks_for(p_device uuid, p_bridge text, p_main boolean) returns jsonb language sql as $$ select '[]'::jsonb $$")
    r = st.psql_text(text); ok(r.returncode != 0 and "is not the text staging runs" in (r.stderr or "") and md5("tally_post_recheck_step(uuid,text)") == "9d19e57dc15aff6b8dc74241e34461d0", "guard: another text stops it, nothing changed (%s)" % (r.stderr or "").strip()[-140:])
    db.sql("create or replace function public.tally_post_checks_for(p_device uuid, p_bridge text, p_main boolean) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $f$%s$f$" % src)
    r = st.psql_text(text); ok(r.returncode == 0, "268 runs %s" % (r.stderr or "")[-400:])
    r = st.psql_text(text); ok(r.returncode == 0, "and twice %s" % (r.stderr or "")[-300:])
    acl = db.one("select string_agg(proacl::text, ' ') from pg_proc where proname in ('tally_post_recheck_step', 'tally_post_checks_for', 'tally_post_recheck_run')") or ""
    ok("anon" not in acl and "authenticated" not in acl and "=X/" in acl and not re.search(r"(^|[{,])=X", acl), "grants: no public, anon or authenticated (%s)" % acl)
    st.grants()
    st.setbeat(DA, st.beat("made-up-a", BA, [CO])); db.sql("update tally_devices set last_seen = now()")
    def vx(x, amt, day="20260208"):
        return {"id": x, "xml": "<VOUCHER VCHTYPE=\"Receipt\"><DATE>%s</DATE><PARTYLEDGERNAME>Made-up Payer</PARTYLEDGERNAME><NARRATION>TDSDesk:%s</NARRATION><ALLLEDGERENTRIES.LIST><LEDGERNAME>Made-up Payer</LEDGERNAME><AMOUNT>%s</AMOUNT></ALLLEDGERENTRIES.LIST></VOUCHER>" % (day, x, amt)}
    def took(x):   # (258's batch reply, with no exception): Tally's reply says it took it
        return {"id": x, "kind": "voucher", "ok": False, "state": "unknown", "accepted": True, "needsReview": True, "outcomeUnknown": True, "created": 1, "batchN": 2, "batchEnd": "4501", "lastVchId": "4501",
                "message": "Tally's reply: created 1 of 2. (made-up)"}
    def posting(n, vs):
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, taken_by, taken_at, created_by) values (%s, %s, 'c1', %s, 'running', %d, %s, %s, %s, now() - interval '50 minutes', %s)"
               % (q(J(n)), q(F), q(CO), len(vs), q(json.dumps({"vouchers": vs})), q(DA), q(BA), q(STAFF)))
        db.sql("update tally_post_jobs set status = 'done', checking = false, results = %s, items = %s, message = 'Done (made-up)', updated_at = now() - interval '40 minutes' where id = %s"
               % (q(json.dumps([took(v["id"]) for v in vs])), q(json.dumps([{"id": v["id"], "kind": "voucher", "state": "needs_review"} for v in vs])), q(J(n))))
        db.sql("insert into tally_post_windows (firm_id, book_id, job_id, device_id, a0, a1, created_vch, at) values (%s, %s, %s, %s, 100, 120, 9, now() - interval '20 minutes') on conflict (job_id) do nothing" % (q(F), q(PS.BK), q(J(n)), q(DA)))
        return [v["id"] for v in vs]
    def svc(sql_): return json.loads(db.one("set role service_role; select %s::text" % sql_) or "null")
    def recheck(n):
        svc("tally_post_recheck_enroll()")
        db.sql("update tally_post_rechecks set next_at = now() - interval '1 second' where job_id = %s and state = 'open'" % q(J(n)))
        return svc("tally_post_recheck_job(%s::uuid)" % q(J(n))) or {}
    def rc(n, x): return json.loads(db.one("select to_jsonb(x)::text from tally_post_rechecks x where job_id = %s and fincom_id = %s" % (q(J(n)), q(x))) or "{}")
    def asked(n): return int(db.one("select count(*) from tally_post_checks where job_id = %s" % q(J(n))))

    print("== K. a voucher of the same day and amount, not like it: a person now, the bridge not asked")
    xk = posting(1, [vx("rk-1", "1311.00")])[0]
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, vno, party, narration) values (%s, %s, 'g-rk-1', '2026-02-08', 'Payment', 'P-7', 'Another Party', 'made-up')" % (q(PS.BK), q(F)))
    db.sql("insert into tally_lines (book_id, firm_id, guid, day, ledger, amount) values (%s, %s, 'g-rk-1', '2026-02-08', 'Another Party', -1311.00)" % (q(PS.BK), q(F)))
    ok(db.one("select state from tally_post_register where fincom_id = %s" % q(xk)) == "needs_review", "the register: needs review")
    o = recheck(1); r = rc(1, xk)
    ok(o.get("kept") == 1 and r.get("state") == "person" and (r.get("words") or "").startswith("A voucher of the same day and amount is in") and "a person must look" in r["words"] and asked(1) == 0,
       "a person at once, same words, nothing asked (%s; %s; asked %d)" % (o, r.get("words"), asked(1)))
    n0 = asked(1); recheck(1); ok(asked(1) == n0 and rc(1, xk).get("state") == "person", "the run again: still a person, nothing asked")

    print("== T. Tally's reply says it took it, not found: open, next look a day later, asked once")
    xt = posting(2, [vx("rt-1", "1322.00")])[0]
    o = recheck(2); r = rc(2, xt)
    nxt = db.one("select round(extract(epoch from next_at - now()) / 3600)::int::text from tally_post_rechecks where job_id = %s" % q(J(2)))
    ok(o.get("kept") == 1 and r.get("state") == "open" and nxt == "24" and asked(2) == 1 and "Tally's reply says it took" in (r.get("words") or ""), "open, next look in %s h, asked %d (%s)" % (nxt, asked(2), r.get("words")))
    db.sql("update tally_post_rechecks set since = now() - interval '31 days' where job_id = %s; update tally_post_register set changed_at = now() - interval '31 days' where fincom_id = %s" % (q(J(2)), q(xt)))
    db.sql("update tally_post_checks set state = 'given_up', given_up_at = now() - interval '24 hours' where job_id = %s" % q(J(2)))
    n0 = asked(2); o = recheck(2); ok(asked(2) == n0 and rc(2, xt).get("state") == "person" and "30 days" in (rc(2, xt).get("words") or ""), "after 30 days: a person, as before, the bridge not asked (%s; %s)" % (o, rc(2, xt)))

    print("== 1. the bridge's turn: an auto check gets one try, a person's ten")
    xa = posting(3, [vx("ra-1", "1333.00"), vx("ra-2", "1334.00")])
    db.sql("insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, auto, tries) values (%s, %s, 'ra-1', %s, %s, 'made-up auto', true, 1), (%s, %s, 'ra-2', %s, %s, 'made-up manual', false, 1)"
           % (q(F), q(J(3)), q(CO), q(STAFF), q(F), q(J(3)), q(CO), q(STAFF)))
    out = svc("tally_post_checks_for(%s::uuid, %s, true)" % (q(DA), q(BA))) or []
    st_ = {x["entry_id"]: x["state"] for x in db.rows("select entry_id, state from tally_post_checks where job_id = %s" % q(J(3)))}
    ok([x["entry"] for x in out if x["entry"] in ("ra-1", "ra-2")] == ["ra-2"] and st_ == {"ra-1": "given_up", "ra-2": "waiting"}, "auto tried once: given up; manual: handed out (%s; %s)" % ([x["entry"] for x in out], st_))
    db.sql("insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, auto, tries) values (%s, %s, 'ra-1', %s, %s, 'made-up auto, untried', true, 0)" % (q(F), q(J(3)), q(CO), q(STAFF)))
    out = svc("tally_post_checks_for(%s::uuid, %s, true)" % (q(DA), q(BA))) or []
    ok(sorted(x["entry"] for x in out if x["entry"] in ("ra-1", "ra-2")) == ["ra-1", "ra-2"], "an untried auto check: handed out once")

    print("== 2. the every-minute run: auto checks waiting over 24 hours given up, no bridge needed")
    db.sql("update tally_devices set last_seen = now() - interval '30 days'")
    xs = posting(4, [vx("rs-1", "1344.00"), vx("rs-2", "1345.00"), vx("rs-3", "1346.00")])
    db.sql("insert into tally_post_checks (firm_id, job_id, entry_id, company, asked_by, why, auto, asked_at) values (%s, %s, 'rs-1', %s, %s, 'made-up', true, now() - interval '9 days'), (%s, %s, 'rs-2', %s, %s, 'made-up', false, now() - interval '9 days'), (%s, %s, 'rs-3', %s, %s, 'made-up', true, now() - interval '2 hours')"
           % (q(F), q(J(4)), q(CO), q(STAFF), q(F), q(J(4)), q(CO), q(STAFF), q(F), q(J(4)), q(CO), q(STAFF)))
    svc("tally_post_recheck_run('{}')")
    st_ = {x["entry_id"]: x["state"] for x in db.rows("select entry_id, state from tally_post_checks where job_id = %s" % q(J(4)))}
    w = db.one("select words from tally_post_checks where job_id = %s and entry_id = 'rs-1'" % q(J(4))) or ""
    ok(st_ == {"rs-1": "given_up", "rs-2": "waiting", "rs-3": "waiting"} and w.startswith("FinCom stopped looking in Tally for this entry by itself"), "old auto: given up in today's words; manual and fresh auto: untouched (%s)" % st_)
    try:
        db.one("set role authenticated; select tally_post_recheck_run('{}')::text"); ok(False, "a member may not call the run")
    except RuntimeError: ok(True, "service role only")
finally:
    st.stop()
print("\n" + ("all passed" if not fails else "%d FAILED:\n  " % len(fails) + "\n  ".join(fails)))
sys.exit(1 if fails else 0)
