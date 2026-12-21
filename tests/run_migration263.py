"""python3 run_migration263.py - migration 263 (next-corrections-fix): 262's scan without its false "corrections", on a
throwaway PostgreSQL (pg_stand; nothing of a real database is touched). 246, 249, 262; made-up postings with each false
pattern found on staging (21-Dec-2026) next to real ones: FinCom's own provisional row retired ('fincom:<id>', source
'fincom'), a bulk removal (12 FinCom entries of a book out within an hour), the entry's FinCom tag live under another GUID,
a row deleted then back in Tally; a Day Book re-read step in the register's history (262 missed the person's change);
nine deletions within an hour (under the bulk line: recorded). 262's scan records the false ones (the bug), then 263
twice (idempotent): grants, SECURITY DEFINER; the clean-up's dry run counts by reason and removes nothing; with true it
removes exactly those; 263's scan records the missed change, never the false ones again; another function of its names
stops 263."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand, ml_books_fixture as FX
M = lambda n: os.path.join(HERE, "..", "server", "tally-cloud", n)
M246, M249, M262, M263 = M("migration-246-ml-examples.sql"), M("migration-249-ml-nightly.sql"), M("migration-262-post-corrections.sql"), M("migration-263-corrections-fix.sql")
FA = "11111111-1111-1111-1111-111111111111"
UA = "33333333-3333-3333-3333-333333333333"
TA, TC, TD = "aaaaaaaa-0000-0000-0000-00000000000a", "cccccccc-0000-0000-0000-00000000000c", "dddddddd-0000-0000-0000-00000000000d"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG263_PORT") or 55763))
W = lambda s: db.rows("set role ml_worker; " + s)
J = lambda x: "'" + json.dumps(x).replace("'", "''") + "'::jsonb"
try:
    db.sql("""insert into firms values ('%s', 'Demo A'); insert into members values ('%s', '%s', 'Staff', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      insert into clients values ('cT', '%s', '{}', false);
      create role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      grant usage on schema auth to authenticated, anon, service_role; grant select on members to authenticated;""" % (FA, UA, FA, FA))
    db.sql(FX.SCHEMA)
    db.sql("""create table tally_post_register (id bigint generated always as identity primary key, firm_id uuid not null, client_id text not null, fincom_id text not null,
        entry_id text, kind text, company text, book_id uuid, state text not null, master_id text, vch_type text, vch_no text, vch_date date, amount numeric,
        job_id uuid, settled_at timestamptz, changed_at timestamptz not null default now(), closed_at timestamptz);
      create table tally_voucher_versions (book_id uuid not null, firm_id uuid not null, tally_guid text not null, alter_id bigint not null, payload jsonb not null,
        seen_at timestamptz not null default now(), lines jsonb, primary key (book_id, tally_guid, alter_id));
      create table tally_post_register_history (id bigint generated always as identity primary key, register_id bigint, firm_id uuid not null, fincom_id text not null,
        at timestamptz not null default now(), source text, from_state text, to_state text not null);
      create index tally_post_register_history_reg on tally_post_register_history (register_id, id);""")
    for m in (M246, M249, M262): db.sql(open(m).read())
    db.sql("insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'cT', '2026-04-01'), ('%s', '%s', 'cT', '2026-04-01'), ('%s', '%s', 'cT', '2026-04-01')" % (TA, FA, TC, FA, TD, FA))

    def reg(book, fid, posted_ago="2 days"):
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, book_id, state, amount, vch_date, settled_at) values ('%s', 'cT', '%s', 'e-%s', 'bank', '%s', 'in_tally', 100, '2026-12-15', now() - interval '%s')"
               % (FA, fid, fid, book, posted_ago))
    def vch(book, fid, guid, versions, deleted_ago=None, source="tally"):
        last = versions[-1]
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, party, narration, cancelled, optional, fincom_id, deleted_at, source) values ('%s', '%s', '%s', '2026-12-15', %d, 'Payment', '1', 'Demo Party', 'n', false, false, '%s', %s, '%s')"
               % (book, FA, guid, last["alter"], fid, ("now() - interval '%s'" % deleted_ago) if deleted_ago else "null", source))
        for v in versions:
            db.sql("insert into tally_voucher_versions (book_id, firm_id, tally_guid, alter_id, payload, seen_at, lines) values ('%s', '%s', '%s', %d, %s, now() - interval '%s', %s)"
                   % (book, FA, guid, v["alter"], J({"day": "2026-12-15", "party": "Demo Party", "vtype": "Payment"}), v["seen"], J(v.get("lines", L0))))
    L0, L1 = [["Demo Bank", 100], ["Office Rent", -100]], [["Demo Bank", 100], ["Professional Fees", -100]]
    # real: a ledger swapped by a person; one entry deleted by a person
    reg(TA, "r1"); vch(TA, "r1", "g-r1", [{"alter": 10, "seen": "2 days"}, {"alter": 11, "seen": "1 day", "lines": L1}])
    reg(TA, "r2"); vch(TA, "r2", "g-r2", [{"alter": 20, "seen": "2 days"}], deleted_ago="1 hour")
    # false 1: FinCom's own provisional row, retired when Tally's read brought the entry (the real voucher is live)
    reg(TA, "p1"); vch(TA, "p1", "fincom:p1", [{"alter": 0, "seen": "2 days"}], deleted_ago="1 day 23 hours", source="fincom"); vch(TA, "p1", "g-p1", [{"alter": 30, "seen": "1 day 23 hours"}])
    # false 2: a bulk removal: 12 FinCom entries of one book out of Tally within the hour
    for i in range(12):
        reg(TC, "b%d" % i); vch(TC, "b%d" % i, "g-b%d" % i, [{"alter": 100 + i, "seen": "2 days"}], deleted_ago="5 hours %d minutes" % (i * 4))
    # false 3: the FinCom tag live in Tally under another GUID (the entry is still there)
    reg(TA, "t1"); vch(TA, "t1", "g-t1", [{"alter": 40, "seen": "2 days"}], deleted_ago="3 hours"); vch(TA, "t1", "g-t1b", [{"alter": 41, "seen": "3 hours"}])
    # false 4 (clean-up only): deleted when 262 ran, back in Tally later (set live after the 262 scan below)
    reg(TA, "k1"); vch(TA, "k1", "g-k1", [{"alter": 50, "seen": "2 days"}], deleted_ago="10 hours")
    # under the bulk line: nine deletions in another book within the hour: recorded
    for i in range(9):
        reg(TD, "n%d" % i); vch(TD, "n%d" % i, "g-n%d" % i, [{"alter": 200 + i, "seen": "2 days"}], deleted_ago="8 hours %d minutes" % (i * 5))
    # missed by 262: a person's change, then a Day Book re-read stamped in the history (in_tally -> in_tally)
    reg(TA, "d1"); vch(TA, "d1", "g-d1", [{"alter": 60, "seen": "2 days"}, {"alter": 61, "seen": "1 day", "lines": L1}])
    db.sql("insert into tally_post_register_history (register_id, firm_id, fincom_id, at, source, from_state, to_state) select id, firm_id, fincom_id, now() - interval '23 hours 50 minutes', 'daybook', 'in_tally', 'in_tally' from tally_post_register where fincom_id = 'd1'")

    n262 = W("select tally_corrections_scan(30) n")[0]["n"]
    got = sorted(r["fincom_id"] for r in db.rows("select fincom_id from tally_post_corrections"))
    false_ids = sorted(["p1", "t1", "k1"] + ["b%d" % i for i in range(12)])
    ok(sorted(set(false_ids) - set(got)) == [] and "d1" not in got and n262 == str(2 + 15 + 9),
       "262's scan (the bug): the 15 false ones recorded, the person's change behind a re-read missed (%s: %s)" % (n262, got))
    db.sql("update tally_vouchers set deleted_at = null where guid = 'g-k1'")

    db.sql(open(M263).read()); db.sql(open(M263).read())
    ok(True, "263 twice (idempotent)")
    pv = {r: "".join("t" if db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (r, f)) == "t" else "f" for f in ("tally_corrections_scan(integer)", "tally_corr_not_a_change(uuid,text,text,boolean)", "tally_corrections_cleanup(boolean)"))
          for r in ("anon", "authenticated", "ml_worker", "service_role")}
    ok(pv == {"anon": "fff", "authenticated": "fff", "ml_worker": "tff", "service_role": "tff"}, "grants: the scan as before (ml_worker, service_role); the helper and the clean-up nobody's but the owner's (%s)" % pv)
    sd = db.rows("select proname, prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname in ('tally_corrections_scan', 'tally_corr_not_a_change', 'tally_corrections_cleanup')")
    ok(len(sd) == 3 and all(x["prosecdef"] == "t" and "search_path=public, pg_temp" in x["cfg"] for x in sd), "SECURITY DEFINER, search_path public, pg_temp (%s)" % sd)
    ok(db.one("select count(*) from tally_post_corrections") == "26", "running 263 changes no row")

    dry = {r["reason"]: (r["found"], r["removed"]) for r in db.rows("select * from tally_corrections_cleanup()")}
    ok(dry == {"a change (kept)": ("11", "0"), "fincom_own_row": ("1", "0"), "bulk_removal": ("12", "0"), "fincom_entry_live": ("1", "0"), "back_in_tally": ("1", "0")}
       and db.one("select count(*) from tally_post_corrections") == "26", "the clean-up's dry run: counts by reason, nothing removed (%s)" % dry)
    db.sql("update tally_post_corrections set ml_example = 999 where fincom_id = 'b0'")
    app = {r["reason"]: (r["found"], r["removed"]) for r in db.rows("select * from tally_corrections_cleanup(true)")}
    left = sorted(r["fincom_id"] for r in db.rows("select fincom_id from tally_post_corrections"))
    ok(app.get("bulk_removal") == ("11", "11") and app.get("bulk_removal (kept: it fed ml_examples)") == ("1", "0") and app.get("fincom_own_row") == ("1", "1")
       and app.get("fincom_entry_live") == ("1", "1") and app.get("back_in_tally") == ("1", "1") and app.get("a change (kept)") == ("11", "0"),
       "the clean-up with true removes exactly the 14 that are no change, keeps one that fed ml_examples (%s)" % app)
    ok(left == sorted(["b0", "r1", "r2"] + ["n%d" % i for i in range(9)]), "   the real ones left: the swap, the single deletion, the nine under the bulk line (%s)" % left)
    db.sql("delete from tally_post_corrections where fincom_id = 'b0'")

    n263 = W("select tally_corrections_scan(30) n")[0]["n"]
    now = sorted(r["fincom_id"] for r in db.rows("select fincom_id from tally_post_corrections"))
    ok(n263 == "1" and "d1" in now and not (set(now) & set(false_ids)), "263's scan: the person's change behind a Day Book re-read found, no false one recorded again (%s: %s)" % (n263, now))
    d1 = db.rows("select kinds, alter_from, alter_to from tally_post_corrections where fincom_id = 'd1'")
    ok(d1 == [{"kinds": "{ledger}", "alter_from": "60", "alter_to": "61"}], "   as posted: the version before the person's change (%s)" % d1)
    ok(W("select tally_corrections_scan(30) n")[0]["n"] == "0", "263's scan again: nothing recorded twice")

    db.sql("drop function public.tally_corrections_cleanup(boolean); create function public.tally_corrections_cleanup(p boolean) returns int language sql as $$ select 1 $$; comment on function public.tally_corrections_cleanup(boolean) is 'someone else'")
    try: db.sql(open(M263).read()); ok(False, "another function stops 263")
    except RuntimeError as e: ok("migration 263" in str(e) and "Nothing was changed" in str(e), "another function of its names stops 263, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
