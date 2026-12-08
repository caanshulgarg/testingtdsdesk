"""python3 run_migration228.py - server/tally-cloud/migration-228-post-old-ask.sql, migration-229-post-person-resend.sql and
migration-230-post-alter-counts.sql (08-Dec-2026, branch next-fix-cloud3). On a throwaway PostgreSQL (pg_stand, port 31228
unless PG228_PORT, its data under /tmp/cloud3-228 unless PG228_DIR, removed after; never a real database), the posting
queue as post_queue_stand builds it (174, then 184, 185, 199-203, 219, 223), made-up firm and entries only.
  0. the files: one transaction each, lock_timeout 5 s; add-only; names no real database; grants (authenticated; not
     public, anon; take_for and judged_part keep service_role only); security definer, search_path public, pg_temp; each
     changed function is its latest text with only the lines marked 228 / 230 added or changed; each runs twice
  A. (228) a posting waiting 13 hours, never handed out, unconfirmed: skipped by tally_post_take_for while a newer one is
     taken (it never blocks the queue); Post now (tally_post_confirm_old(job, true)) makes it takeable; Cancel (false)
     cancels it and frees its ids (the same entry can be posted again); one once handed out (a hand-back) is never held;
     a look-only member, a member of another firm and anon refused
  B. (229) tally_post_person_resend: 'busy' while the posting waits, is taken or running; otherwise released (an owner's
     release, "Posted again by ...") and handed back for that entry alone, whatever the copy shows (there, none), with the
     copy's state, voucher no., type and day; a posting that does not hold it: 'notheld'; anon and a look-only member refused
  C. (230) a reply created 0 + altered 1 (no error): in_tally; with an error, or counts that do not add up: not in_tally; a
     batch of 2 created 1 + altered 1: in_tally, no guessed Tally id
RED_WITHOUT_228=1: the same checks without the three files (they fail)."""
import os, re, sys, json
os.environ["TMPDIR"] = os.environ.get("PG228_DIR") or "/tmp/cloud3-228"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import shutil
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA, BK
RED = os.environ.get("RED_WITHOUT_228") == "1"
M = {n: os.path.join(PS.SQLDIR, f) for n, f in (("228", "migration-228-post-old-ask.sql"), ("229", "migration-229-post-person-resend.sql"), ("230", "migration-230-post-alter-counts.sql"))}
EXTRA = [os.path.join(PS.SQLDIR, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
                                               "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql",
                                               "migration-203-post-linked-guid.sql", "migration-219-post-copy-resend.sql", "migration-223-post-copy-resend-many.sql")]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

T = {n: (open(p).read() if os.path.exists(p) and not RED else "") for n, p in M.items()}
print("== 0. the files")
MADE = {"228": ["tally_post_confirm_old", "tally_post_take_for"], "229": ["tally_post_person_resend"], "230": ["tally_post_register_judged_part"]}
NEW = {"tally_post_confirm_old": "uuid, boolean", "tally_post_person_resend": "uuid, text"}
for n, text in T.items():
    code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
    ok(re.search(r"^begin;\s*\nset local lock_timeout = '5s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, n + ": one transaction, lock_timeout 5 s")
    body = re.sub(r"\$(function|judge)\$.*?\$\1\$", "", code, flags=re.S)
    body = re.sub(r"alter table public\.tally_post_jobs add column if not exists confirmed_(at timestamptz|by uuid);", "", body)
    ok(bool(text) and not re.search(r"\b(drop|truncate|alter|delete from|create table|insert into|update)\b", body), n + ": add-only outside the functions (228: two nullable columns, if not exists)")
    ok(bool(text) and sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == sorted(MADE[n]), n + ": makes " + ", ".join(MADE[n]) + " only")
    ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), n + ": names no real database")
    ok(bool(text) and all(("security definer set search_path = public, pg_temp" in seg) for seg in code.split("create or replace function")[1:]), n + ": security definer, search_path public, pg_temp")
    for fn in MADE[n]:
        if fn in NEW:
            ok(("revoke all on function public.%s(%s) from public, anon;" % (fn, NEW[fn])) in text and ("grant execute on function public.%s(%s) to authenticated;" % (fn, NEW[fn])) in text
               and ("public.%s(%s) to service_role" % (fn, NEW[fn])) not in text, n + ": %s granted to authenticated only" % fn)
# each changed function: its latest text with only the marked lines
for fn, base, n, want in (("tally_post_take_for", "migration-203-post-linked-guid.sql", "228", (3, 0)), ("tally_post_register_judged_part", "migration-201-post-register-async.sql", "230", (2, 1))):
    if ("create or replace function public." + fn + "(") not in T[n]: ok(False, fn + ": not in " + n); continue
    a, b = PS.fbody(T[n], fn), PS.fbody(open(os.path.join(PS.SQLDIR, base)).read(), fn)
    added, gone = [l for l in a if l not in b], [l for l in b if l not in a]
    ok((len(added), len(gone)) == want and all(("-- " + n) in l for l in added), "%s: %s's text with %d added / %d changed lines, each marked %s (want %s): %s" % (fn, base.split("-")[1], len(added), len(gone), n, want, [l[:100] for l in added]))
ok("revoke all on function public.tally_post_take_for(uuid, text, boolean) from public, anon, authenticated;" in T["228"] and "grant execute on function public.tally_post_take_for(uuid, text, boolean) to service_role;" in T["228"], "228: take_for keeps its grants (service role only)")
ok("grant execute on function public.tally_post_register_judged_part" not in T["230"] or "to service_role" in T["230"], "230: judged_part keeps its grants (create or replace)")

st = PS.Stand(int(os.environ.get("PG228_PORT") or 31228), extra=EXTRA); db = st.db
def bye():
    st.stop(); shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
try:
    for n in ("228", "229", "230"):
        if not T[n]: continue
        r = st.psql_text(T[n]); ok(r.returncode == 0, n + " runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        r = st.psql_text(T[n]); ok(r.returncode == 0, n + " runs twice")
    st.grants()
    if T["228"]:
        ok(db.one("select string_agg(grantee || ':' || privilege_type, ',' order by grantee) from information_schema.routine_privileges where routine_name = 'tally_post_take_for' and grantee in ('anon', 'authenticated', 'PUBLIC')") is None, "take_for: still nothing for anon, authenticated")
        ok(db.one("select string_agg(column_name || ':' || data_type || ':' || is_nullable || ':' || coalesce(column_default, '-'), ',' order by column_name) from information_schema.columns where table_name = 'tally_post_jobs' and column_name like 'confirmed_%'")
           == "confirmed_at:timestamp with time zone:YES:-,confirmed_by:uuid:YES:-", "tally_post_jobs.confirmed_at, confirmed_by: nullable, no default")
    LOOK, OTHER, OF = "77777777-7777-7777-7777-777777777228", "88888888-8888-8888-8888-888888888228", "99999999-0000-0000-0000-000000000228"
    db.sql("insert into firms values (%s, 'Made-up Other Firm') on conflict do nothing" % q(OF))
    db.sql("insert into members values (%s, %s, 'Look', 'readonly', true), (%s, %s, 'Other', 'owner', true) on conflict do nothing" % (q(LOOK), q(F), q(OTHER), q(OF)))
    J = lambda n: "%08d-0000-0000-0000-000000000228" % n
    jrow = lambda n: json.loads(db.one("select row_to_json(t)::text from (select status, resend_only, message, confirmed_at is not null as confirmed, attempts from tally_post_jobs where id = %s) t" % q(J(n))) or "{}")
    def take():
        try: r = db.rows("set role service_role; select id::text from tally_post_take_for(%s::uuid, %s, true) t" % (q(DA), q(BA)))
        except RuntimeError as e: return "ERROR " + str(e)[-160:]
        return r[0]["id"] if r else None
    def enq(n, vid, hours=0):
        r = st.rpc(STAFF, "select tally_post_enqueue_to(%s::uuid, 'c1', %s::jsonb, null, null)::text" % (q(J(n)), q(json.dumps({"masters": [], "vouchers": [{"id": vid, "xml": '<VOUCHER VCHTYPE="Sales"><VOUCHERNUMBER>OA/%s</VOUCHERNUMBER><NARRATION>TDSDesk:%s | Made-up sale</NARRATION></VOUCHER>' % (vid, vid)}]}))))
        if hours: db.sql("update tally_post_jobs set created_at = now() - interval '%d hours' where id = %s" % (hours, q(J(n))))
        return r
    close_all = lambda: db.sql("update tally_post_jobs set status = 'done' where status in ('waiting', 'taken', 'running')")
    confirm = lambda uid, n, go, role="authenticated": st.rpc(uid, "select tally_post_confirm_old(%s::uuid, %s)::text" % (q(J(n)), "true" if go else "false"), role)

    print("== A. an old posting waits for a person; the newer ones go")
    close_all()
    r = enq(1, "oa1", hours=13); ok(r.get("ok") is True, "an entry queued, then made 13 hours old (%s)" % r)
    enq(2, "oa2", hours=1)
    t1 = take()
    ok(t1 == J(2), "take hands out the newer posting, the old one skipped (%s)" % t1)
    t2 = take()
    ok(t2 is None and jrow(1)["status"] == "waiting", "and nothing more: the old one stays waiting, not failed (%s, %s)" % (t2, jrow(1)["status"]))
    for who, uid, role in (("a look-only member", LOOK, "authenticated"), ("a member of another firm", OTHER, "authenticated"), ("anon", STAFF, "anon")):
        r = confirm(uid, 1, True, role)
        ok("_error" in r and not jrow(1)["confirmed"], "Post now: %s refused (%s)" % (who, str(r)[:110]))
    r = confirm(STAFF, 1, True)
    ok(r.get("ok") is True and r.get("state") == "confirmed" and jrow(1)["confirmed"], "Post now by staff: confirmed (%s)" % r)
    t3 = take()
    ok(t3 == J(1), "after Post now it is handed out (%s)" % t3)
    # Cancel
    close_all(); enq(3, "oa3", hours=14)
    ok(take() is None, "another old posting: not handed out")
    r = confirm(LOOK, 3, False)
    ok("_error" in r and jrow(3)["status"] == "waiting", "Cancel: a look-only member refused (%s)" % str(r)[:110])
    r = confirm(STAFF, 3, False)
    ok(r.get("ok") is True and r.get("state") == "cancelled" and jrow(3)["status"] == "cancelled", "Cancel by staff: cancelled (%s)" % r)
    ok(db.one("select count(*)::text from tally_post_ids where job_id = %s and live" % q(J(3))) == "0", "its entry's id freed")
    r = enq(4, "oa3")
    ok(r.get("ok") is True and jrow(4)["status"] == "waiting", "the same entry can be posted again (%s)" % r)
    ok(take() == J(4), "and that new posting goes")
    r = confirm(STAFF, 3, True)
    ok(r.get("ok") is False and r.get("state") == "cancelled", "Post now on a cancelled posting: nothing changes (%s)" % r)
    # a hand-back (attempts > 0) of an old posting is never held; a young one never held
    close_all(); enq(5, "oa5", hours=30)
    db.sql("update tally_post_jobs set attempts = 1 where id = %s" % q(J(5)))
    ok(take() == J(5), "an old posting handed back (attempts 1) is not held")

    print("== B. Post again by a person: always sent")
    close_all()
    def job(n, vid, status="done", live=True, hours=3):
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, taken_at, first_taken_at, attempts, seq, results, created_at) values (%s, %s, 'c1', %s, %s, %s, 1, %s, %s, %s, now() - interval '%d hours', now() - interval '%d hours', 1, 1, %s, now() - interval '%d hours')"
               % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": [{"id": vid, "xml": '<VOUCHER VCHTYPE="Sales"><VOUCHERNUMBER>PB/%s</VOUCHERNUMBER><NARRATION>TDSDesk:%s | Made-up sale</NARRATION></VOUCHER>' % (vid, vid)}], "ledger": ""})),
                  q(status), q(BA), q(BA), hours, hours, q(json.dumps([{"id": vid, "ok": True, "byReply": True, "verified": True, "kind": "voucher", "state": "in_tally"}])), hours))
        db.sql("insert into tally_post_ids (firm_id, client_id, fincom_id, entry_id, job_id, live) values (%s, 'c1', %s, %s, %s, %s) on conflict (job_id, fincom_id) do update set live = excluded.live"
               % (q(F), q(vid), q(vid), q(J(n)), str(live).lower()))
    def copy(vid):
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, narration, cancelled, optional, fincom_id) values (%s, %s, %s, '2026-12-05', 9, 'Sales', %s, %s, false, false, %s)"
               % (q(BK), q(F), q("g-" + vid), q("PB/" + vid), q("TDSDesk:" + vid + " | Made-up sale"), q(vid)))
    pr = lambda uid, n, vid, role="authenticated": st.rpc(uid, "select tally_post_person_resend(%s::uuid, %s)::text" % (q(J(n)), q(vid)), role)
    idrow = lambda n: json.loads(db.one("select row_to_json(t)::text from (select live, released_by, released_why from tally_post_ids where job_id = %s) t" % q(J(n))) or "{}")
    for n, stt in ((20, "waiting"), (21, "taken"), (22, "running")):
        job(n, "pb%d" % n, status=stt)
        r = pr(STAFF, n, "pb%d" % n)
        ok(r.get("state") == "busy" and idrow(n)["live"] is True and jrow(n)["status"] == stt, "a posting %s: 'busy', nothing changes (%s)" % (stt, r.get("state")))
    close_all()
    job(23, "pb23", hours=50); copy("pb23")
    c219 = st.rpc(STAFF, "select tally_post_copy_resend(%s::uuid, 'pb23')::text" % q(J(23)))
    ok(c219.get("state") == "there", "(219 alone: 'there', nothing sent: %s)" % c219.get("state"))
    for who, uid, role in (("anon", STAFF, "anon"), ("a look-only member", LOOK, "authenticated"), ("a member of another firm", OTHER, "authenticated")):
        r = pr(uid, 23, "pb23", role)
        ok("_error" in r and idrow(23)["live"] is True, "%s refused (%s)" % (who, str(r)[:110]))
    r = pr(OWNER, 23, "pb23"); ir, jr = idrow(23), jrow(23)
    ok(r.get("ok") is True and r.get("resent") is True and r.get("copy") == "there" and r.get("vno") == "PB/pb23" and r.get("vtype") == "Sales" and r.get("day") == "2026-12-05" and r.get("posted_at"),
       "the copy shows it posted: sent all the same, with the copy's state, no., type and day (%s)" % {k: r.get(k) for k in ("state", "copy", "vno", "vtype", "day")})
    ok(ir["live"] is False and ir["released_by"] == "owner" and ir["released_why"] == "Posted again by Owner (Not in Tally? Post again)", "released as an owner's release, in those words (%s)" % ir)
    ok(jr["status"] == "waiting" and jr["resend_only"] == ["pb23"], "handed back for that entry alone (%s)" % jr)
    ok(take() == J(23), "a 50-hour-old posting handed back so is taken at once (not held by 228)")
    close_all()
    job(24, "pb24")
    r = pr(STAFF, 24, "pb24")
    ok(r.get("resent") is True and r.get("copy") == "none" and r.get("day") is None and jrow(24)["resend_only"] == ["pb24"], "nothing in the copy: sent, copy 'none' (%s)" % {k: r.get(k) for k in ("state", "copy", "day")})
    job(25, "pb25", live=False)
    r = pr(STAFF, 25, "pb25")
    ok(r.get("state") == "notheld" and jrow(25)["status"] == "done", "a posting that does not hold it: 'notheld' (%s)" % r.get("state"))
    job(26, "pb26", status="failed")
    r = pr(STAFF, 26, "pb26")
    ok(r.get("state") == "failed" and jrow(26)["status"] == "failed", "a failed posting: its own words, nothing changes (%s)" % r.get("state"))

    print("== C. an alter counts as posted")
    def judged(n, vids, res):
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, results) values (%s, %s, 'c1', %s, %s, %s, %d, 'done', %s)"
               % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": [{"id": v, "xml": "<VOUCHER/>"} for v in vids]})), len(vids), q(json.dumps(res))))
        return db.rows("with j as (select x from tally_post_jobs x where x.id = %s), m as (select tally_post_register_maps((select x from j)) mp) "
                       "select t.fincom_id, t.state, coalesce(t.master_id, '') mid from m, tally_post_register_judged_part((select x from j), m.mp->'v', m.mp->'rm', m.mp->'im', m.mp->'mm') t order by t.ord" % q(J(n)))
    rep = lambda vid, **k: dict({"id": vid, "kind": "voucher", "ok": True, "byReply": True, "batchN": 1, "batchEnd": "0", "sentAt": "2026-12-05T10:00:00Z", "created": 0, "altered": 1, "errors": 0, "exceptions": 0}, **k)
    r = judged(30, ["ca1"], [rep("ca1")])
    ok([x["state"] for x in r] == ["in_tally"], "created 0 + altered 1, no error: in_tally (%s)" % r)
    r = judged(31, ["ca2"], [rep("ca2", errors=1)])
    ok([x["state"] for x in r] != ["in_tally"], "altered 1 with an error: not in_tally (%s)" % [x["state"] for x in r])
    r = judged(32, ["ca3"], [rep("ca3", lineError="Voucher totals do not match!")])
    ok([x["state"] for x in r] != ["in_tally"], "altered 1 with a line error: not in_tally (%s)" % [x["state"] for x in r])
    r = judged(33, ["ca4"], [rep("ca4", altered=2)])
    ok([x["state"] for x in r] != ["in_tally"], "counts that do not add up (altered 2 of 1 sent): not in_tally (%s)" % [x["state"] for x in r])
    r = judged(34, ["ca5", "ca6"], [rep(v, batchN=2, batchEnd="501", created=1, altered=1) for v in ("ca5", "ca6")])
    ok([x["state"] for x in r] == ["in_tally", "in_tally"] and [x["mid"] for x in r] == ["", ""], "a batch of 2, created 1 + altered 1: in_tally, no guessed id (%s)" % r)
    r = judged(35, ["ca7", "ca8"], [rep(v, batchN=2, batchEnd="501", created=2, altered=0) for v in ("ca7", "ca8")])
    ok([x["state"] for x in r] == ["in_tally", "in_tally"] and [x["mid"] for x in r] == ["500", "501"], "a batch of 2 created, as before: in_tally, ids 500 and 501 (%s)" % r)
finally:
    bye()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
