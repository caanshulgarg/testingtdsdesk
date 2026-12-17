"""python3 run_migration237.py - server/tally-cloud/migration-237-parked-resend-solvable.sql (17-Dec-2026, branch
next-bridge-2534-vchno; the independent review of bridge 2.5.34). 234's tally_post_parked_resend sent an entry Tally set
aside once more whenever the bridge said why it gave no voucher number; for a reason no read of Tally settles (the year's
numbers jump, a type Tally does not list, a numbering word FinCom does not know, 2.5.31's unsure patterns) that makes a
second set-aside copy. 237 sends again only when the bridge's words say a books read settles it (payrollPost.js SOLVABLE) or
the bridge is older than 2.5.31. On a throwaway PostgreSQL (pg_stand, port 31237 unless PG237_PORT, its data under
/tmp/af237 unless PG237_DIR, removed after; never a real database), 234 first; made-up firm and entries only.
  0. the file: one transaction, lock_timeout 10 s; nothing dropped or truncated; names no real database; grants explicit
     (authenticated, as 234's); security definer, search_path public, pg_temp; runs twice; the name guard accepts 234's
     comment and its own, stops on another one; 234's file run again after it is refused by 234's own guard
  1. words no read settles: 'held', nothing released or sent (the outlier, a type not listed, a word not known, 2.5.31's
     copy that does not cover the year, "could not place the number")
  2. words a read settles (not known on this computer yet, Update now, change number, has not read yet), and an older
     bridge with no words: released and sent again once, as 234
RED_WITHOUT_237=1: the same checks without the file (they fail)."""
import os, re, sys, json
os.environ["TMPDIR"] = os.environ.get("PG237_DIR") or "/tmp/af237"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import shutil
import post_queue_stand as PS
from post_queue_stand import q, F, CO, OWNER, STAFF, DA, BA, BK
RED = os.environ.get("RED_WITHOUT_237") == "1"
M234 = os.path.join(PS.SQLDIR, "migration-234-post-auto-finish.sql")
M237 = os.path.join(PS.SQLDIR, "migration-237-parked-resend-solvable.sql")
EXTRA = [os.path.join(PS.SQLDIR, f) for f in ("migration-184-post-dupes.sql", "migration-185-post-unrouted.sql", "migration-199-post-match-fast.sql",
                                               "migration-200-post-settle-itself.sql", "migration-201-post-register-async.sql", "migration-202-post-recheck.sql")]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M237).read() if os.path.exists(M237) and not RED else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 10 s")
ok(bool(text) and not re.search(r"\b(drop|truncate)\b", code), "add-only: nothing dropped or truncated")
ok(bool(text) and sorted(set(re.findall(r"create or replace function public\.(\w+)\(", code))) == ["tally_post_parked_resend"], "its one function only")
ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|project[_ ]ref", text.lower()), "names no real database")
ok(text.count("security definer set search_path = public, pg_temp") == 1, "security definer, search_path public, pg_temp")
ok("revoke all on function public.tally_post_parked_resend(uuid, text[]) from public, anon, authenticated;" in text
   and "grant execute on function public.tally_post_parked_resend(uuid, text[]) to authenticated;" in text, "grants as 234's: revoked, then to authenticated")
ok("'tally post parked resend (migration 234)'" in text, "the guard accepts 234's comment")
# the function is 234's text with the one rule changed
t234 = open(M234).read()
f234 = t234[t234.index("create or replace function public.tally_post_parked_resend("):t234.index("end $function$;", t234.index("create or replace function public.tally_post_parked_resend(")) + 15]
f237 = text[text.index("create or replace function public.tally_post_parked_resend("):text.index("end $function$;") + 15] if text else ""
strip = lambda s: re.sub(r"\n\s*--[^\n]*", "", s).replace("        made0 := vno and ((nw <> '' and nw ~* 'not known on this computer yet|update now|nightly read|change number|has not read yet|has changes the copy') or older);", "        made0 := vno and (nw <> '' or older);")
ok(bool(f237) and strip(f237) == strip(f234), "234's function with only the made0 rule changed")

st = PS.Stand(int(os.environ.get("PG237_PORT") or 31237), extra=EXTRA); db = st.db
def bye():
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
try:
    db.sql("""create table if not exists public.tally_light_days (book_id uuid not null references public.tally_books(book_id) on delete cascade, firm_id uuid not null, day date not null,
                why text not null check (why in ('post', 'fill')), queued_at timestamptz not null default now(), handed_at timestamptz, primary key (book_id, day));
              alter table public.tally_light_days enable row level security;
              create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;""")
    r = st.psql_text(t234); ok(r.returncode == 0, "234 runs on the stand first" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    if text:
        r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
        r = st.psql_text(t234); ok(r.returncode != 0 and "not 234" in r.stderr, "234's file run again after it: refused by 234's own guard (%s)" % r.stderr.strip()[-80:])
        db.sql("create function public.tally_post_parked_resend(p_x int) returns int language sql as 'select 1'")
        r = st.psql_text(text); ok(r.returncode != 0 and "another function named tally_post_parked_resend" in r.stderr, "the name guard stops on another tally_post_parked_resend (%s)" % r.stderr.strip()[-90:])
        db.sql("drop function public.tally_post_parked_resend(int)")
        db.sql("comment on function public.tally_post_parked_resend(uuid, text[]) is 'something else'")
        r = st.psql_text(text); ok(r.returncode != 0 and "not 234" in r.stderr, "the name guard stops on a function that is not 234's (%s)" % r.stderr.strip()[-90:])
        r = st.psql_text(text.replace("not in ('tally post parked resend (migration 234)',", "not in ('something else',", 1)); ok(r.returncode == 0, "(put back)")
        st.grants()
        acl = db.one("select array_to_string(proacl, ',') from pg_proc where proname = 'tally_post_parked_resend'")
        ok("authenticated=X" in acl and "anon=" not in acl and not acl.startswith("=X"), "execute: authenticated, never anon or public (%s)" % acl)
    J = lambda n: "%08d-0000-0000-0000-000000000237" % n
    BASE = {"ok": False, "needsReview": True, "accepted": True, "parked": True, "numberGiven": False, "created": 0, "altered": 0, "errors": 0, "exceptions": 1, "ignored": 0, "batchN": 1,
            "bridgeVer": "2.5.34", "message": "Tally's reply: created 0 of 1, exceptions 1"}
    W = lambda why, tail=True: dict(BASE, numberWhy=why, message=BASE["message"] + (" " + why if tail else ""))
    def job(n, fids, results):
        vs = [{"id": "st%d-%d" % (n, i + 1), "bank": True,
               "xml": '<VOUCHER VCHTYPE="Payroll" ACTION="Create"><DATE>20261130</DATE><NARRATION>Made-up payroll | TDSDesk:%s</NARRATION></VOUCHER>' % f} for i, f in enumerate(fids)]
        res = [dict(results[i], id=v["id"]) for i, v in enumerate(vs)]
        db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, taken_at, first_taken_at, attempts, seq, results, updated_at) values (%s, %s, 'c1', %s, %s, %s, %d, 'done', %s, %s, now() - interval '3 hours', now() - interval '3 hours', 1, 1, %s, now() - interval '3 hours')"
               % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": vs, "ledger": "Demo Bank"})), len(vs), q(BA), q(BA), q(json.dumps(res))))
        for v, f in zip(vs, fids):
            db.sql("insert into tally_post_ids (firm_id, client_id, fincom_id, entry_id, job_id, live, accepted_at) values (%s, 'c1', %s, %s, %s, true, now() - interval '3 hours') on conflict (job_id, fincom_id) do update set live = true"
                   % (q(F), q(f), q(v["id"]), q(J(n))))
        return [v["id"] for v in vs]
    run = lambda n, ids: st.rpc(STAFF, "select tally_post_parked_resend(%s, %s::text[])::text" % (q(J(n)), q("{" + ",".join(ids) + "}")))
    jrow = lambda n: json.loads(db.one("select row_to_json(t)::text from (select status, resend_only from tally_post_jobs where id = %s) t" % q(J(n))))
    live = lambda n: dict(json.loads(db.one("select coalesce(json_agg(json_build_array(fincom_id, live) order by fincom_id), '[]')::text from tally_post_ids where job_id = %s" % q(J(n)))))
    items = lambda r: {x.get("id"): x for x in (r.get("items") or [])}

    print("== 1. words no read of Tally settles: held, nothing released or sent")
    HELD = [W("Tally numbers Payroll by hand; FinCom could not work out the next number: Tally's Payroll numbers this year go 1–11 and then 132313; FinCom does not guess the next number, so it did not send this entry: set the next number in Tally."),
            W("FinCom sent no voucher number for Made Up Type, and Tally did not list a voucher type of that name when FinCom read its voucher types just now."),
            W("FinCom sent no voucher number for Odd Type, and Tally gives its numbering as \"Weird\", which FinCom does not know, so it gives no number."),
            dict(BASE, bridgeVer="2.5.31", message=BASE["message"] + " Tally numbers Payment by hand; FinCom could not work out the next number: the copy does not cover the whole financial year and holds no number of this type in it."),
            dict(BASE, bridgeVer="2.5.32", message=BASE["message"] + " Tally numbers Payment by hand; FinCom could not place the number in the entry."),
            W("Tally numbers Payment by hand; FinCom could not work out the next number: which part of the number counts up is not certain (5/77).", tail=False)]
    hf = ["g1%s" % c for c in "abcdef"]
    job(1, hf, HELD)
    r = run(1, hf); it = items(r)
    ok(r.get("n") == 0 and r.get("resent") is False and [it.get(f, {}).get("state") for f in hf] == ["held"] * len(hf) and jrow(1)["status"] == "done" and all(live(1).values()),
       "the outlier, a type not listed, a word not known, 2.5.31's copy not covering the year, could not place, an unsure pattern: all held (%s)" % [it.get(f, {}).get("state") for f in hf])
    print("== 2. words a read of Tally settles, or an older bridge with none: released and sent again once")
    OKS = [W("FinCom sent no voucher number for Payroll, and how Tally numbers this voucher type is not known on this computer yet (its masters are read at the next Update now)."),
           W("FinCom sent no voucher number for Payroll: how Tally numbers it was not known on this computer yet (taken as Automatic). Tally set the entry aside; read again just now it is Manual, so posting it again gives it a number."),
           W("Tally numbers Payment by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (change number 12, the copy 10); the next Update now reads them."),
           dict(BASE, bridgeVer="2.5.30", message=BASE["message"])]
    gf = ["g2%s" % c for c in "abcd"]
    e2 = job(2, gf, OKS)
    r = run(2, gf); it = items(r); jr = jrow(2)
    ok(r.get("resent") is True and r.get("n") == len(gf) and all(it.get(f, {}).get("state") == "made0" for f in gf) and jr["status"] == "waiting" and sorted(jr["resend_only"] or []) == sorted(e2)
       and not any(live(2).values()), "not known yet, read again and Manual, the copy behind (change number), an older bridge: released and sent again (%s)" % [it.get(f, {}).get("state") for f in gf])
finally:
    bye()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails))); raise SystemExit(1 if fails else 0)
