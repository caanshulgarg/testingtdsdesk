"""python3 run_migration234.py - server/tally-cloud/migration-234-post-auto-finish.sql (16-Dec-2026, branch next-auto-finish).
The owner: "if any entry is pending, it should automatically come and entry should not be held..it should go". Staging: 144
bank lines answered "Tally's reply: created 0 of 1, exceptions 1" (set aside in Tally's Import Exceptions) stayed "Needs
review" with nothing ready to post. On a throwaway PostgreSQL (pg_stand, port 31234 unless PG234_PORT, its data under
/tmp/af234 unless PG234_DIR, removed after; never a real database), the posting queue as post_queue_stand builds it (174,
184, 185, 199-202); made-up firm and entries only.
  0. the file: one transaction, lock_timeout 10 s; no drop/truncate; names no real database; grants explicit; security
     definer, search_path public, pg_temp; runs twice; the name guard
  1. tally_post_parked_resend: a posting of four lines, three answered "created 0 of 1, exceptions 1" (accepted: the
     bridge's needs review), one posted: the three released (an owner's release) and the posting handed back ONCE for them
     (resend_only), the posted one untouched; a line whose answer made something, or gave no answer, is 'notmade0'
     (nothing changed); a line FinCom's copy has as a regular voucher: 'there'
  1e. second review: one fresh send per entry ('again' after it); counts too big for an integer clamped, no error
  1c/1d. review F4: a missing master named (does not exist, Referenced master: lineError, tally_words, message), a number
     given (numberGiven), or other words with exceptions: 'held', nothing released or sent; "Voucher No. is missing" or no
     words, no number given (and errors without a missing master): released and sent again
  2. one parked line asked alone while another parked line of the posting stays unreleased: released, the hand-back held
     by 36b's guard (said), never sent beside an unsettled one
  3. a running posting: busy; a look-only member and anon refused
  4. tally_post_day_again: the posted-day read back queued for the client's book (why post, handed_at empty), not again
     within 5 minutes; a look-only member refused
  5. tally_post_reread_due: a posting done 10 minutes ago with an unsettled entry has its day queued once (never twice);
     one done a minute ago, or with every entry posted, is left alone
RED_WITHOUT_234=1: the same checks without the file (they fail)."""
import os, re, sys, json
os.environ["TMPDIR"] = os.environ.get("PG234_DIR") or "/tmp/af234"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import shutil
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA, BK
RED = os.environ.get("RED_WITHOUT_234") == "1"
M234 = os.path.join(PS.SQLDIR, "migration-234-post-auto-finish.sql")
EXTRA = [os.path.join(PS.SQLDIR, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
                                               "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M234).read() if os.path.exists(M234) and not RED else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 10 s")
ok(bool(text) and not re.search(r"\b(drop|truncate)\b", code), "add-only: nothing dropped or truncated")
ok(bool(text) and sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == ["tally_post_cnt234", "tally_post_day_again", "tally_post_parked_resend", "tally_post_reread_due"], "its four functions only")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok(text.count("security definer set search_path = public, pg_temp") == 3 and "set search_path = public, pg_temp" in text, "security definer, search_path public, pg_temp")
for fn, args, to in (("tally_post_parked_resend", "uuid, text[]", "authenticated"), ("tally_post_day_again", "text, date[]", "authenticated"), ("tally_post_reread_due", "", "service_role")):
    ok("revoke all on function public.%s(%s) from public, anon, authenticated;" % (fn, args) in text and "grant execute on function public.%s(%s) to %s;" % (fn, args, to) in text, "grants of %s: revoked, then to %s" % (fn, to))
ok("revoke all on table public.tally_post_rereads from public, anon, authenticated;" in text and "enable row level security" in text, "its table: row security on, service_role only")
ok("'public.firms'" in text, "the guard checks public.firms (third review, NIT 6)")
ok("revoke all on table public.tally_post_parked_sent from public, anon, authenticated;" in text and "alter table public.tally_post_parked_sent enable row level security;" in text, "its table of fresh sends: row security on, service_role only")
ok("grant execute on function public.tally_post_cnt234(jsonb, text) to service_role;" in text and "tally_post_cnt234(jsonb, text) to authenticated" not in text and "('tally_post_cnt234', 'p jsonb, k text'" in text, "its helper: service_role only, in the name guard")

st = PS.Stand(int(os.environ.get("PG234_PORT") or 31234), extra=EXTRA); db = st.db
def bye():
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
try:
    # 182's light days, as 182 makes the table (the stand's chain stops before it)
    db.sql("""create table if not exists public.tally_light_days (book_id uuid not null references public.tally_books(book_id) on delete cascade, firm_id uuid not null, day date not null,
                why text not null check (why in ('post', 'fill')), queued_at timestamptz not null default now(), handed_at timestamptz, primary key (book_id, day));
              alter table public.tally_light_days enable row level security;
              create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;""")
    if text:
        r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        db.sql("create function public.tally_post_parked_resend(p_x int) returns int language sql as 'select 1'")
        r = st.psql_text(text); ok(r.returncode != 0 and "tally_post_parked_resend exists that is not 234" in r.stderr, "the name guard stops on another tally_post_parked_resend (%s)" % r.stderr.strip()[-90:])
        db.sql("drop function public.tally_post_parked_resend(int)")
        st.grants()
    LOOK = "77777777-7777-7777-7777-777777777234"
    db.sql("insert into members values (%s, %s, 'Look', 'readonly', true) on conflict do nothing" % (q(LOOK), q(F)))
    J = lambda n: "%08d-0000-0000-0000-000000000234" % n
    # (a 2.5.31 bridge's reply: its parked / numberGiven marks, and why it could give no number appended: the second review's F3)
    TAIL = " Tally numbers Payment by hand; FinCom could not work out the next number: the copy does not cover the whole financial year and holds no number of this type in it."
    PARK = lambda vid: {"id": vid, "ok": False, "needsReview": True, "accepted": True, "parked": True, "numberGiven": False, "created": 0, "altered": 0, "errors": 0, "exceptions": 1, "ignored": 0, "batchN": 1, "message": "Tally's reply: created 0 of 1, exceptions 1" + TAIL}
    # a bridge older than 2.5.31 (the third review, M2: by the posting bridge's version when kept, else sent before 2.5.31's
    # commit, 16-Dec-2026 12:38:26 UTC): sent on 15-Dec, as the staging statement's 144 lines; never by the keys' absence
    OLDB = lambda vid: {"id": vid, "ok": False, "needsReview": True, "accepted": True, "created": 0, "altered": 0, "errors": 0, "exceptions": 1, "ignored": 0, "batchN": 1, "sentAt": "2026-12-15T10:00:00+05:30", "message": "Tally's reply: created 0 of 1, exceptions 1"}
    def job(n, fids, results, status="done", done_ago="3 hours"):
        vs = [{"id": "st%d-%d" % (n, i + 1), "bank": True,
               "xml": '<VOUCHER VCHTYPE="Payment" ACTION="Create"><DATE>20261210</DATE><NARRATION>Made-up payment | TDSDesk:%s</NARRATION></VOUCHER>' % f} for i, f in enumerate(fids)]
        res = [results(v["id"], i) for i, v in enumerate(vs)]
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, taken_at, first_taken_at, attempts, seq, results, updated_at) values (%s, %s, 'c1', %s, %s, %s, %d, %s, %s, %s, now() - interval '3 hours', now() - interval '3 hours', 1, 1, %s, now() - interval %s)"
               % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": vs, "ledger": "Demo Bank"})), len(vs), q(status), q(BA), q(BA), q(json.dumps([x for x in res if x])), q(done_ago)))
        for v, f, x in zip(vs, fids, res):
            db.sql("insert into tally_post_ids (firm_id, client_id, fincom_id, entry_id, job_id, live, accepted_at) values (%s, 'c1', %s, %s, %s, %s, now() - interval '3 hours') on conflict (job_id, fincom_id) do update set live = excluded.live, accepted_at = excluded.accepted_at"
                   % (q(F), q(f), q(v["id"]), q(J(n)), "true" if status in ("done", "running") else "false"))
        return [v["id"] for v in vs]
    run = lambda uid, n, ids, role="authenticated": st.rpc(uid, "select tally_post_parked_resend(%s, %s::text[])::text" % (q(J(n)), q("{" + ",".join(ids) + "}")), role)
    jrow = lambda n: json.loads(db.one("select row_to_json(t)::text from (select status, resend_only, message from tally_post_jobs where id = %s) t" % q(J(n))))
    live = lambda n: dict(json.loads(db.one("select coalesce(json_agg(json_build_array(fincom_id, live) order by fincom_id), '[]')::text from tally_post_ids where job_id = %s" % q(J(n)))))
    items = lambda r: {x.get("id"): x for x in (r.get("items") or [])}

    print("== 1. three lines Tally set aside, one posted: the three released and sent again together")
    POSTED = lambda vid: {"id": vid, "ok": True, "byReply": True, "verified": False, "kind": "voucher", "state": "posted", "created": 1, "altered": 0}
    e1 = job(1, ["f1a", "f1b", "f1c", "f1d"], lambda vid, i: POSTED(vid) if i == 3 else PARK(vid))
    r = run(STAFF, 1, ["f1a", "f1b", "f1c"]); it = items(r); jr = jrow(1)
    ok(r.get("ok") is True and r.get("resent") is True and r.get("n") == 3 and all(it.get(f, {}).get("state") == "made0" for f in ("f1a", "f1b", "f1c")), "the answer: three sent again (%s)" % r)
    ok(jr["status"] == "waiting" and sorted(jr["resend_only"] or []) == sorted(e1[:3]) and "Import Exceptions" in (jr["message"] or ""), "the posting handed back ONCE for the three (%s)" % jr)
    ok(live(1) == {"f1a": False, "f1b": False, "f1c": False, "f1d": True}, "the three released, the posted one kept (%s)" % live(1))
    why = db.one("select coalesce(released_by, '') || '|' || coalesce(released_why, '') from tally_post_ids where job_id = %s and fincom_id = 'f1a'" % q(J(1)))
    ok(why.startswith("owner|") and "made nothing" in why, "an owner's release, with why (%s)" % why)
    print("== 1b. made something, no answer, or in FinCom's copy: never released by this")
    job(2, ["f2a", "f2b", "f2c", "f2d"], lambda vid, i: [dict(PARK(vid), created=1), dict(PARK(vid), outcomeUnknown=True), None, PARK(vid)][i])
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, narration, cancelled, optional, fincom_id, deleted_at) values (%s, %s, 'g-f2d', '2026-12-10', 9, 'Payment', 'P/9', 'x | TDSDesk:f2d', false, false, 'f2d', null)" % (q(BK), q(F)))
    r = run(STAFF, 2, ["f2a", "f2b", "f2c", "f2d"]); it = items(r)
    ok(r.get("n") == 0 and [it.get(f, {}).get("state") for f in ("f2a", "f2b", "f2c", "f2d")] == ["notmade0", "notmade0", "notmade0", "there"] and jrow(2)["status"] == "done" and all(live(2).values()),
       "created 1, outcome unknown, no result: notmade0; in the copy: there; nothing changed (%s)" % [it.get(f, {}).get("state") for f in ("f2a", "f2b", "f2c", "f2d")])
    print("== 1c. review F4: a missing master named, or a number given: Tally holds that copy; never released or sent again")
    HELD = [dict(PARK("x"), lineError=["Ledger 'Made Up Ledger' does not exist!"]),
            dict(PARK("x"), message="Tally's reply: created 0 of 1, exceptions 1: Referenced master is missing"),
            dict(PARK("x"), tally_words="Referenced Master 'Zed' is missing"),
            dict(PARK("x"), numberGiven=True, vchNumber="R-17"),
            dict(PARK("x"), numberGiven=True, message="Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"),
            dict(PARK("x"), lineError=["Cost Centre 'Q' is not allowed"], message="Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Q' is not allowed"),
            dict(PARK("x"), exceptions=0, errors=1, message="Tally's reply: created 0 of 1, errors 1: Ledger 'Made Up' does not exist!"),
            # second review: F1 a number given back (vchNumber, numberGiven not true); F4 numberGiven "true", tally_words an object,
            # reason; F2 a voucher-number word beside another word, a ledger "not found" / "could not find"; F3 a 2.5.31 bridge
            # that said no number was lacking (no numberWhy): Tally's own words, or none
            dict(PARK("x"), vchNumber="2", message="Tally's reply: created 0 of 1, exceptions 1"),
            dict(PARK("x"), numberGiven="true"),
            dict(PARK("x"), tally_words={"line": "Ledger 'Zed' does not exist!"}),
            dict(OLDB("x"), message="", reason="Tally's reply: created 0 of 1, exceptions 1: Ledger 'Zed' not found"),
            dict(OLDB("x"), message="Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing | Cost Centre 'Q' is not allowed"),
            dict(OLDB("x"), lineError=["Voucher No. is missing", "Could not find Ledger 'A'"]),
            dict(PARK("x"), message="Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"),
            dict(PARK("x"), message="Tally's reply: created 0 of 1, exceptions 1"),
            # third review: M2 no keys at all, sent since 2.5.31 (the ingest drops them; never "older" by that); a 2.5.31 bridge's
            # version kept though sent before; LOW 4 lineError a bare number; numberGiven 1
            dict(OLDB("x"), sentAt="2026-12-17T09:00:00+05:30"),
            dict(OLDB("x"), bridgeVer="2.5.31", sentAt="2026-12-16T09:00:00+05:30"),
            dict(OLDB("x"), lineError=42),
            dict(OLDB("x"), numberGiven=1),
            # the review that passed (SHIP): a send time that is no time (a rolled-over date, an hour 25, a zone +99:00, no zone)
            # is not older, never an error; the cut-off is 2.5.31's commit, 16-Dec-2026 12:38:26 UTC (565f2c447)
            dict(OLDB("x"), sentAt="2026-02-30T10:00:00Z"), dict(OLDB("x"), sentAt="2026-12-15T25:00:00Z"), dict(OLDB("x"), sentAt="2026-12-15T10:00:00+99:00"),
            dict(OLDB("x"), sentAt="2026-12-15T10:00:00"), dict(OLDB("x"), sentAt="2026-12-16T12:40:00Z")]
    hf = ["f9%s" % c for c in "abcdefghijklmnopqrstuvwx"]
    job(9, hf, lambda vid, i: dict(HELD[i], id=vid))
    r = run(STAFF, 9, hf); it = items(r)
    ok(r.get("n") == 0 and r.get("resent") is False and [it.get(f, {}).get("state") for f in hf] == ["held"] * len(hf) and jrow(9)["status"] == "done" and all(live(9).values()),
       "missing ledger (lineError), 'Referenced master is missing' (message), Referenced Master (tally_words), numberGiven, numberGiven with 'Voucher No. is missing', other words with exceptions, a missing ledger refused: all held, nothing released or sent (%s)" % [it.get(f, {}).get("state") for f in hf])
    ok(all("Import Exceptions" in (it.get(f, {}).get("error") or "") for f in hf), "the held ones say why (%s)" % (it.get("f9a", {}).get("error") or "")[:120])
    print("== 1d. still sent again: 'Voucher No. is missing' with no number given, no words, a refusal without a missing master")
    OKS = [dict(OLDB("x"), message="Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing"),
           dict(OLDB("x"), tally_words="Voucher No. is missing"),
           dict(PARK("x"), message="Tally's reply: created 0 of 1, exceptions 1 FinCom sent no voucher number for this Payment: Tally numbers Payment by hand", numberWhy="Tally numbers Payment by hand"),
           dict(PARK("x"), exceptions=0, errors=1, message="Tally's reply: created 0 of 1, errors 1: Something else"),
           # second review: F3 an older bridge, no words; 2.5.31's number tail; F5 its "could not place the number" tail
           OLDB("x"), PARK("x"),
           dict(PARK("x"), message="Tally's reply: created 0 of 1, exceptions 1 Tally numbers Payment by hand; FinCom could not place the number in the entry."),
           # third review: M2 the 144 staging lines as the new ingest keeps them (parked / numberGiven false), sent 15-Dec; a
           # posting bridge's version kept, older than 2.5.31, sent since; NIT 5 a word with spaces about it
           dict(OLDB("x"), parked=False, numberGiven=False, sentAt="2026-12-15T23:59:00Z"),
           dict(OLDB("x"), bridgeVer="2.5.30", sentAt="2026-12-17T09:00:00+05:30"),
           dict(OLDB("x"), lineError=["   Voucher No. is missing   "]),
           dict(OLDB("x"), sentAt="2026-12-16T12:38:25Z"), dict(OLDB("x"), sentAt="2026-12-16T18:08:00+05:30")]
    gf = ["f10%s" % c for c in "abcdefghijkl"]
    e10 = job(10, gf, lambda vid, i: dict(OKS[i], id=vid))
    r = run(STAFF, 10, gf); it = items(r); jr = jrow(10)
    ok(r.get("resent") is True and r.get("n") == len(gf) and all(it.get(f, {}).get("state") == "made0" for f in gf) and jr["status"] == "waiting" and sorted(jr["resend_only"] or []) == sorted(e10)
       and not any(live(10).values()), "'Voucher No. is missing' (message or words) from an older bridge; the bridge's number tails (both kinds); no words from an older bridge; errors without a missing master: released and sent again (%s)" % [it.get(f, {}).get("state") for f in gf])
    print("== 1e. second review F3: one fresh send per entry; F6: counts too big for an integer")
    jr0 = jrow(10)
    # the bridge sent them again and Tally set them aside again: its new answers, the posting done, the entries held again
    db.sql("update tally_post_jobs set status = 'done', resend_only = null, results = %s where id = %s; update tally_post_ids set live = true where job_id = %s"
           % (q(json.dumps([dict(OKS[i], id=v) for i, v in enumerate(e10)])), q(J(10)), q(J(10))))
    r = run(STAFF, 10, gf[:2]); it = items(r)
    ok(r.get("n") == 0 and [it.get(f, {}).get("state") for f in gf[:2]] == ["again"] * 2 and jrow(10)["status"] == "done" and all(live(10).values()) and "once" in (it.get(gf[0], {}).get("error") or ""),
       "set aside again after one fresh send: 'again', nothing released or sent a second time (%s)" % [(it.get(f, {}).get("state"), (it.get(f, {}).get("error") or "")[:60]) for f in gf[:2]])
    job(12, ["f12a", "f12b"], lambda vid, i: [dict(PARK(vid), created=99999999999), dict(PARK(vid), exceptions="99999999999", errors=1e30)][i])
    r = run(STAFF, 12, ["f12a", "f12b"]); it = items(r)
    ok("_error" not in r and it.get("f12a", {}).get("state") == "notmade0", "a count too big for an integer: no error, read as made something (%s)" % str(r)[:160])
    try: cl = db.one("select coalesce(tally_post_cnt234('{\"c\": 1e30}'::jsonb, 'c'), -1)::text || ',' || coalesce(tally_post_cnt234('{\"c\": \"99999999999\"}'::jsonb, 'c'), -1)::text || ',' || coalesce(tally_post_cnt234('{\"c\": -5e20}'::jsonb, 'c'), -1)::text")
    except Exception as e: cl = str(e)[-120:]
    ok(cl == "2147483647,2147483647,-2147483648", "tally_post_cnt234 clamps (%s)" % cl)
    print("== 2. one asked while another set-aside line of the posting stays unreleased: never sent beside it")
    job(3, ["f3a", "f3b"], lambda vid, i: PARK(vid))
    r = run(STAFF, 3, ["f3a"]); it = items(r)
    ok(it.get("f3a", {}).get("released") is True and it.get("f3a", {}).get("review") is True and jrow(3)["status"] == "done" and live(3) == {"f3a": False, "f3b": True}, "released, the hand-back held by 36b's guard (%s; %s)" % (it, jrow(3)))
    r = run(STAFF, 3, ["f3b"]); jr = jrow(3)
    ok(jr["status"] == "waiting" and jr["resend_only"] == [ "st3-2" ], "the last one asked: handed back (36b's guard clear) (%s)" % jr)
    print("== 3. busy, and who may")
    job(4, ["f4a"], lambda vid, i: PARK(vid), status="running")
    r = run(STAFF, 4, ["f4a"]); ok(r.get("state") == "busy" and live(4) == {"f4a": True}, "a running posting: busy (%s)" % r.get("state"))
    job(5, ["f5a"], lambda vid, i: PARK(vid))
    r = run(LOOK, 5, ["f5a"]); ok("_error" in r and live(5) == {"f5a": True}, "a look-only member is refused (%s)" % str(r)[:100])
    r = run(STAFF, 5, ["f5a"], role="anon"); ok("_error" in r and live(5) == {"f5a": True}, "anon may not run it (%s)" % str(r)[:100])
    print("== 4. tally_post_day_again")
    day = lambda: json.loads(db.one("select coalesce(json_agg(json_build_array(day::text, why, handed_at is null)), '[]')::text from tally_light_days where book_id = %s" % q(BK)))
    db.sql("delete from tally_light_days")
    r = st.rpc(STAFF, "select tally_post_day_again('c1', '{2026-11-30}'::date[])::text")
    ok(r.get("ok") is True and r.get("queued") == 1 and day() == [["2026-11-30", "post", True]], "the day queued for the client's book: why post, not handed yet (%s; %s)" % (r, day()))
    db.sql("update tally_light_days set handed_at = now()")
    r = st.rpc(STAFF, "select tally_post_day_again('c1', '{2026-11-30}'::date[])::text")
    ok(r.get("queued") == 0 and day()[0][2] is False, "asked again within 5 minutes: nothing more (%s)" % r)
    db.sql("update tally_light_days set queued_at = now() - interval '6 minutes'")
    r = st.rpc(STAFF, "select tally_post_day_again('c1', '{2026-11-30}'::date[])::text")
    ok(r.get("queued") == 1 and day()[0][2] is True, "after 5 minutes: queued again (%s)" % r)
    r = st.rpc(LOOK, "select tally_post_day_again('c1', '{2026-11-30}'::date[])::text"); ok("_error" in r, "a look-only member is refused")
    print("== 5. tally_post_reread_due (no page open)")
    db.sql("delete from tally_light_days")
    job(6, ["f6a"], lambda vid, i: PARK(vid), done_ago="10 minutes")
    job(7, ["f7a"], lambda vid, i: PARK(vid), done_ago="1 minute")
    job(8, ["f8a"], lambda vid, i: POSTED(vid), done_ago="10 minutes")
    db.sql("update tally_post_jobs set updated_at = now() - interval '3 days' where id not in (%s, %s, %s)" % (q(J(6)), q(J(7)), q(J(8))))
    r = st.rpc(None, "set local request.jwt.claim.role = 'service_role'; select tally_post_reread_due()::text", role="service_role")
    rr = json.loads(db.one("select coalesce(json_agg(json_build_array(job_id::text, days) order by job_id), '[]')::text from tally_post_rereads where job_id in (%s, %s, %s)" % (q(J(6)), q(J(7)), q(J(8)))))
    ok(r.get("postings") == 1 and rr == [[J(6), 1], [J(8), 0]] and day() == [["2026-12-10", "post", True]], "the posting done 10 minutes ago with an unsettled entry: its day queued once; the settled one noted, never looked at again; the one done a minute ago left (%s; %s; %s)" % (r, rr, day()))
    db.sql("update tally_light_days set handed_at = now()")
    r = st.rpc(None, "set local request.jwt.claim.role = 'service_role'; select tally_post_reread_due()::text", role="service_role")
    ok(r.get("postings") == 0 and day()[0][2] is False, "run again: never twice (%s)" % r)
    r = st.rpc(STAFF, "select tally_post_reread_due()::text"); ok("_error" in r, "a member may not run the timer's function")
    db.sql("insert into tally_post_rereads (job_id) values (%s) on conflict do nothing" % q(J(5)))
    r = run(STAFF, 5, ["f5a"]); gone = db.one("select count(*)::text from tally_post_rereads where job_id = %s" % q(J(5)))
    ok(r.get("resent") is True and gone == "0", "a posting sent again by tally_post_parked_resend is read again once done again (its note dropped) (%s, %s)" % (r.get("resent"), gone))
    r = st.rpc(STAFF, "select tally_post_cnt234('{\"created\": 0}'::jsonb, 'created')::text"); ok("_error" in r, "a member may not call the helper (%s)" % str(r)[:80])
finally:
    bye()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
