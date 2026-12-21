"""python3 run_migration262.py - migration 262 (next-accuracy-checks): entries FinCom posted that were later changed or deleted
in Tally, on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). 246 and 249, then 262 twice
(idempotent); grants (ml_worker and service_role run the functions; members read their own firm's rows); the scan over
made-up postings: a bank line's ledger swapped in Tally (kind ledger, suggested by the model, fed to ml_examples as
'correct_after_post' and so the latest training row), a bill deleted (staff), IGST turned into CGST + SGST (gst), an entry
unchanged, a narration edited, one posted 40 days ago, firm B's; each change recorded once; the report's counts, rate, kinds
and who; ml_examples_add unchanged, an unknown event still refused; another function of its names stops it.
WITH263=1: the same cases with 263 applied after 262 (263's scan must keep every one of them)."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand, ml_books_fixture as FX
M = lambda n: os.path.join(HERE, "..", "server", "tally-cloud", n)
M246, M249, M262 = M("migration-246-ml-examples.sql"), M("migration-249-ml-nightly.sql"), M("migration-262-post-corrections.sql")
FA, FB = "11111111-1111-1111-1111-111111111111", "55555555-5555-5555-5555-555555555555"
UA, UB = "33333333-3333-3333-3333-333333333333", "44444444-4444-4444-4444-444444444444"
TA, TB = "aaaaaaaa-0000-0000-0000-00000000000a", "bbbbbbbb-0000-0000-0000-00000000000b"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG262_PORT") or 55762))
W = lambda s: db.rows("set role ml_worker; " + s)
J = lambda x: "'" + json.dumps(x).replace("'", "''") + "'::jsonb"
try:
    db.sql("""insert into firms values ('%s', 'Demo A'), ('%s', 'Demo B'); insert into members values ('%s', '%s', 'Staff', 'staff', true), ('%s', '%s', 'Staff B', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      insert into clients values ('cT', '%s', '{}', false), ('cT', '%s', '{}', false);
      create role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      grant usage on schema auth to authenticated, anon, service_role; grant select on members to authenticated;""" % (FA, FB, UA, FA, UB, FB, FA, FB))
    db.sql(FX.SCHEMA)
    # as on staging: the register (111 + 240's closed_at) and the versions with their lines (32, 37)
    db.sql("""create table tally_post_register (id bigint generated always as identity primary key, firm_id uuid not null, client_id text not null, fincom_id text not null,
        entry_id text, kind text, company text, book_id uuid, state text not null, master_id text, vch_type text, vch_no text, vch_date date, amount numeric,
        job_id uuid, settled_at timestamptz, changed_at timestamptz not null default now(), closed_at timestamptz);
      create table tally_voucher_versions (book_id uuid not null, firm_id uuid not null, tally_guid text not null, alter_id bigint not null, payload jsonb not null,
        seen_at timestamptz not null default now(), lines jsonb, primary key (book_id, tally_guid, alter_id));
      create table tally_post_register_history (id bigint generated always as identity primary key, register_id bigint, firm_id uuid not null, fincom_id text not null,
        at timestamptz not null default now(), source text, from_state text, to_state text not null);
      create index tally_post_register_history_reg on tally_post_register_history (register_id, id);""")
    for m in (M246, M249): db.sql(open(m).read())
    # 262's view is 246's with the one more event, nothing else (fails if either file's text drifts)
    import re as _re
    vt = lambda f: _re.sub(r"\s+", " ", _re.search(r"create or replace view public\.ml_training_rows[\s\S]*?;", open(f).read()).group(0))
    ok(vt(M262).replace(",'correct_after_post'", "") == vt(M246), "262's ml_training_rows is 246's text with 'correct_after_post' added, nothing else")
    src = db.one("select md5(prosrc) from pg_proc where proname = 'ml_examples_add'")
    db.sql(open(M262).read()); db.sql(open(M262).read())
    ok(True, "262 twice (idempotent)")
    if os.environ.get("WITH263"): db.sql(open(M("migration-263-corrections-fix.sql")).read()); ok(True, "WITH263: 263's scan runs every case below")
    ok(db.one("select md5(prosrc) from pg_proc where proname = 'ml_examples_add'") == src, "ml_examples_add exactly as before")
    pv = {r: "".join("t" if db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (r, f)) == "t" else "f" for f in ("tally_corrections_scan(integer)", "tally_corrections_report(integer)", "tally_corr_lines(jsonb)"))
          for r in ("anon", "authenticated", "ml_worker", "service_role")}
    ok(pv == {"anon": "fff", "authenticated": "fff", "ml_worker": "ttf", "service_role": "ttf"}, "grants: only ml_worker and service_role run the scan and the report (%s)" % pv)
    sd = db.rows("select proname, prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname in ('tally_corrections_scan', 'tally_corrections_report', 'tally_corr_lines')")
    ok(len(sd) == 3 and all(x["prosecdef"] == "t" and "search_path=public, pg_temp" in x["cfg"] for x in sd), "SECURITY DEFINER, search_path public, pg_temp")
    tp = db.rows("select r, has_table_privilege(r, 'public.tally_post_corrections', 'select') s, has_table_privilege(r, 'public.tally_post_corrections', 'insert') i from unnest(array['anon','authenticated','ml_worker']) r")
    ok(tp == [{"r": "anon", "s": "f", "i": "f"}, {"r": "authenticated", "s": "t", "i": "f"}, {"r": "ml_worker", "s": "f", "i": "f"}], "the table: members read, nobody writes but the scan (%s)" % tp)

    # the made-up postings: register rows in Tally, their versions as posted and as read later
    db.sql("insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'cT', '2026-04-01'), ('%s', '%s', 'cT', '2026-04-01')" % (TA, FA, TB, FB))
    def post(firm, book, fid, entry, kind, amount, posted_ago, versions, deleted=False, day="2026-12-15", party="Demo Party"):
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, book_id, state, amount, vch_date, settled_at) values ('%s', 'cT', '%s', '%s', '%s', '%s', 'in_tally', %s, '%s', now() - interval '%s')"
               % (firm, fid, entry, kind, book, amount, day, posted_ago))
        last = versions[-1]
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, party, narration, cancelled, optional, fincom_id, deleted_at) values ('%s', '%s', 'g-%s', '%s', %d, 'Payment', '1', '%s', 'n', false, false, '%s', %s)"
               % (book, firm, fid, last.get("day", day), last["alter"], last.get("party", party), fid, "now() - interval '1 hour'" if deleted else "null"))
        for v in versions:
            db.sql("insert into tally_voucher_versions (book_id, firm_id, tally_guid, alter_id, payload, seen_at, lines) values ('%s', '%s', 'g-%s', %d, %s, now() - interval '%s', %s)"
                   % (book, firm, fid, v["alter"], J({"day": v.get("day", day), "party": v.get("party", party), "vtype": "Payment", "narration": v.get("narr", "n")}), v["seen"], J(v["lines"])))
    BANK0, BANK1 = [["HDFC Demo Bank", 1000], ["Office Rent", -1000]], [["HDFC Demo Bank", 1000], ["Professional Fees", -1000]]
    post(FA, TA, "f1", "line-1", "bank", 1000, "2 days", [{"alter": 10, "seen": "2 days - 1 minute", "lines": BANK0}, {"alter": 15, "seen": "1 day", "lines": BANK1}])
    post(FA, TA, "f2", "bill-2", "bill", 1180, "3 days", [{"alter": 20, "seen": "3 days", "lines": [["Demo Supplier", 1180], ["Purchase", -1000], ["Input IGST", -180]]}], deleted=True)
    post(FA, TA, "f3", "bill-3", "bill", 1180, "2 days", [{"alter": 30, "seen": "2 days", "lines": [["Demo Supplier", 1180], ["Purchase", -1000], ["Input IGST", -180]]},
                                                           {"alter": 31, "seen": "1 day", "lines": [["Demo Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]]}])
    post(FA, TA, "f4", "bill-4", "bill", 500, "2 days", [{"alter": 40, "seen": "2 days", "lines": [["Demo Supplier", 500], ["Purchase", -500]]}])
    post(FA, TA, "f5", "bill-5", "bill", 500, "2 days", [{"alter": 50, "seen": "2 days", "lines": [["Demo Supplier", 500], ["Purchase", -500]]},
                                                           {"alter": 51, "seen": "1 day", "narr": "edited", "lines": [["Demo Supplier", 500], ["Purchase", -500]]}])
    post(FA, TA, "f6", "bill-6", "bill", 500, "40 days", [{"alter": 60, "seen": "40 days", "lines": [["Demo Supplier", 500], ["Purchase", -500]]}, {"alter": 61, "seen": "1 day", "lines": [["Demo Supplier", 400], ["Purchase", -400]]}])
    post(FA, TA, "f7", "line-7", "bank", 300, "2 days", [{"alter": 70, "seen": "2 days", "lines": [["HDFC Demo Bank", 300], ["Old Ledger", -300]]},
                                                          {"alter": 71, "seen": "2 days - 20 minutes", "lines": [["HDFC Demo Bank", 300], ["Old Ledger", -300]]}])   # FinCom's own resend within 30 minutes: not a correction
    post(FB, TB, "fb1", "bill-b1", "bill", 700, "2 days", [{"alter": 80, "seen": "2 days", "lines": [["B Supplier", 700], ["Purchase", -700]]}], deleted=True)
    # the labelled examples FinCom holds: the bank line (model's suggestion, by its fingerprint), the deleted bill (staff)
    db.sql("""insert into ml_examples (firm_id, client_id, task, item_ref, event, label, suggested, suggested_by, features, is_human, decided_at) values
      ('%s', 'cT', 'bank_ledger', 'fp-line-1', 'confirm', 'Office Rent', 'Office Rent', 'model', '{"narr": "NEFT demo", "amt": 1000, "dir": "out", "date": "2026-12-15"}', true, now() - interval '2 days 1 hour'),
      ('%s', 'cT', 'purchase_ledger', 'bill-2', 'correct', 'Purchase', 'Purchase', 'you', '{}', true, now() - interval '3 days 1 hour')""" % (FA, FA))
    n = W("select tally_corrections_scan(30) n")[0]["n"]
    rows = {r["fincom_id"]: r for r in db.rows("select fincom_id, kinds, deleted, suggested_by, label_old, label_new, ml_example is not null fed, task, item_ref from tally_post_corrections order by fincom_id")}
    ok(n == "4" and sorted(rows) == ["f1", "f2", "f3", "fb1"], "4 changes found: the ledger swapped, the bill deleted, the GST heads, firm B's deletion (%s: %s)" % (n, sorted(rows)))
    r1 = rows.get("f1", {})
    ok(r1.get("kinds") == "{ledger}" and r1.get("suggested_by") == "model" and r1.get("label_old") == "Office Rent" and r1.get("label_new") == "Professional Fees" and r1.get("fed") == "t",
       "the bank line: ledger Office Rent -> Professional Fees, suggested by the model, fed to the learning (%s)" % r1)
    ok(rows.get("f2", {}).get("kinds") == "{deleted}" and rows["f2"]["suggested_by"] == "staff" and rows["f2"]["fed"] == "f", "the bill deleted in Tally: deleted, staff's (no label to learn)")
    ok(rows.get("f3", {}).get("kinds") == "{gst}" and rows["f3"]["suggested_by"] == "unknown", "IGST to CGST + SGST: gst, no example to say who (%s)" % rows.get("f3"))
    ok("f4" not in rows and "f5" not in rows and "f6" not in rows and "f7" not in rows, "unchanged, a narration edited, one posted 40 days ago, FinCom's own resend: none")
    ex = W("select task, item_ref, event, label, suggested, suggested_by, features->>'narr' narr from ml_training_rows where item_ref = 'fp-line-1'")
    ok(ex == [{"task": "bank_ledger", "item_ref": "fp-line-1", "event": "correct_after_post", "label": "Professional Fees", "suggested": "Office Rent", "suggested_by": "model", "narr": "NEFT demo"}],
       "the night learns Tally's correction: the latest training row of that line, its features kept (%s)" % ex)
    ok(W("select tally_corrections_scan(30) n")[0]["n"] == "0" and db.one("select count(*) from tally_post_corrections") == "4" and db.one("select count(*) from ml_examples where event = 'correct_after_post'") == "1",
       "the scan again: nothing recorded twice")
    # a later change of the same entry: recorded as its own row
    db.sql("insert into tally_voucher_versions (book_id, firm_id, tally_guid, alter_id, payload, seen_at, lines) values ('%s', '%s', 'g-f4', 41, %s, now(), %s); update tally_vouchers set alter_id = 41 where guid = 'g-f4'"
           % (TA, FA, J({"day": "2026-12-16", "party": "Demo Supplier", "vtype": "Payment"}), J([["Demo Supplier", 550], ["Purchase", -500], ["TDS 194C Payable", -50]])))
    W("select tally_corrections_scan(30)")
    k4 = db.one("select kinds from tally_post_corrections where fincom_id = 'f4'")
    ok(k4 == "{amount,date,ledger,party,tds}" or k4 == "{amount,date,party,tds}", "a later change: date, party, amount, TDS (%s)" % k4)
    rep = {r["client_id"] + r["firm_id"][:1]: r for r in W("select * from tally_corrections_report(7)")}
    a = rep.get("cT1", {})
    ok(a.get("posted") == "6" and a.get("corrected") == "4" and a.get("rate_pct") == "66.7", "the report: 6 put in Tally in 7 days, 4 corrected, 66.7%% (%s)" % a)
    ok(json.loads(a.get("by_kind", "{}")).get("deleted") == 1 and json.loads(a["by_kind"]).get("gst") == 1 and json.loads(a["by_who"]) == {"model": 1, "staff": 1, "unknown": 2},
       "   by kind and by who (%s %s)" % (a.get("by_kind"), a.get("by_who")))
    ra = [x["fincom_id"] for x in db.rows("set role authenticated; set fincom.uid = '%s'; select fincom_id from tally_post_corrections order by 1" % UA)]
    rb = [x["fincom_id"] for x in db.rows("set role authenticated; set fincom.uid = '%s'; select fincom_id from tally_post_corrections order by 1" % UB)]
    ok(ra == ["f1", "f2", "f3", "f4"] and rb == ["fb1"], "RLS: each firm's member reads its own firm's rows only (%s / %s)" % (ra, rb))
    mr = db._psql(["-f", os.path.join(HERE, "..", "server", "ml-nightly", "morning-report.sql")])
    ok("corrected" in mr and "66.7" in mr and "cT" in mr, "the morning report's section: corrections after posting (%s)" % mr.strip().splitlines()[-3:])
    # B4: the labels: a bank voucher's counter (party) ledger swapped is the bank line's label; a bill's label is its
    # purchase / expense ledger, never the party, a bank, a tax or round-off ledger; FinCom's own re-post is no correction
    db.sql("""insert into tally_ledgers (book_id, firm_id, name, parent, chain) values ('%(b)s', '%(f)s', 'HDFC Demo Bank', 'Bank Accounts', '{Bank Accounts,Current Assets}'),
      ('%(b)s', '%(f)s', 'Demo Supplier', 'Sundry Creditors', '{Sundry Creditors,Current Liabilities}'), ('%(b)s', '%(f)s', 'Other Supplier', 'Sundry Creditors', '{Sundry Creditors,Current Liabilities}'),
      ('%(b)s', '%(f)s', 'Round Off', 'Indirect Expenses', '{Indirect Expenses}')""" % {"b": TA, "f": FA})
    post(FA, TA, "f8", "line-8", "bank", 640, "2 days", [{"alter": 90, "seen": "2 days", "party": "Old Vendor", "lines": [["HDFC Demo Bank", 640], ["Old Vendor", -640]]},
                                                          {"alter": 91, "seen": "1 day", "party": "New Vendor", "lines": [["HDFC Demo Bank", 640], ["New Vendor", -640]]}], day="2026-12-14")
    post(FA, TA, "f9", "bill-9", "bill", 1180, "2 days", [{"alter": 100, "seen": "2 days", "party": "Demo Supplier", "lines": [["Demo Supplier", 1180], ["Purchase", -1000], ["Input IGST", -180]]},
                                                          {"alter": 101, "seen": "1 day", "party": "Demo Supplier", "lines": [["Demo Supplier", 1180], ["Freight Inward", -1000], ["Input CGST", -90], ["Input SGST", -90]]}])
    post(FA, TA, "f10", "bill-10", "bill", 500, "2 days", [{"alter": 110, "seen": "2 days", "party": "Demo Supplier", "lines": [["Demo Supplier", 500], ["Purchase", -500]]},
                                                           {"alter": 111, "seen": "1 day", "party": "Other Supplier", "lines": [["Other Supplier", 500], ["Purchase", -500]]}])
    post(FA, TA, "f11", "bill-11", "bill", 500, "2 days", [{"alter": 120, "seen": "2 days", "party": "Demo Supplier", "lines": [["Demo Supplier", 500], ["Purchase", -500]]},
                                                           {"alter": 121, "seen": "1 day - 5 minutes", "party": "Demo Supplier", "lines": [["Demo Supplier", 500], ["Office Rent", -500]]}])
    db.sql("insert into tally_post_register_history (register_id, firm_id, fincom_id, at, source, from_state, to_state) select id, firm_id, fincom_id, now() - interval '1 day', 'queue', 'in_tally', 'sent' from tally_post_register where fincom_id = 'f11'")
    pl = db._psql(["-c", "set enable_seqscan = off; explain select max(h.at) from tally_post_register_history h where h.register_id = 5 and h.to_state in ('queued', 'sent', 'in_tally')"])
    ok("tally_post_register_history_reg" in pl and "register_id = c.id" in open(M262).read() and "h.fincom_id = c.fincom_id" not in open(M262).read(), "the scan finds FinCom's re-sends by the history's index (register_id), never a scan of the history (%s)" % pl.strip().splitlines()[0])
    db.sql("""insert into ml_examples (firm_id, client_id, task, item_ref, event, label, suggested_by, features, is_human, decided_at) values
      ('%(f)s', 'cT', 'bank_ledger', 'fp-line-8', 'confirm', 'Old Vendor', 'rule', '{"narr": "IMPS demo", "amt": 640, "dir": "out", "date": "2026-12-14"}', true, now() - interval '2 days 1 hour'),
      ('%(f)s', 'cT', 'purchase_ledger', 'bill-9', 'confirm', 'Purchase', 'history', '{"vendor": "demo"}', true, now() - interval '2 days 1 hour'),
      ('%(f)s', 'cT', 'purchase_ledger', 'bill-10', 'confirm', 'Purchase', 'history', '{"vendor": "demo"}', true, now() - interval '2 days 1 hour'),
      ('%(f)s', 'cT', 'gst_rate', 'bill-9', 'confirm', '18', 'model', '{}', true, now() - interval '1 hour')""" % {"f": FA})
    n2 = W("select tally_corrections_scan(30) n")[0]["n"]
    r2 = {r["fincom_id"]: r for r in db.rows("select fincom_id, kinds, label_old, label_new, task, ml_example is not null fed from tally_post_corrections where fincom_id in ('f8', 'f9', 'f10', 'f11')")}
    ok(n2 == "3" and sorted(r2) == ["f10", "f8", "f9"], "three more; FinCom's own re-post (sent again, altered within 30 minutes of it) is no correction (%s %s)" % (n2, sorted(r2)))
    ok(r2.get("f8", {}).get("label_old") == "Old Vendor" and r2["f8"]["label_new"] == "New Vendor" and r2["f8"]["fed"] == "t" and r2["f8"]["task"] == "bank_ledger",
       "a bank voucher's counter (party) ledger swapped: the bank line's label, fed (%s)" % r2.get("f8"))
    ok(r2.get("f9", {}).get("label_old") == "Purchase" and r2["f9"]["label_new"] == "Freight Inward" and r2["f9"]["fed"] == "t" and r2["f9"]["task"] == "purchase_ledger",
       "a bill's expense ledger swapped (and its GST heads): purchase_ledger label, the bill's ledger task only, never gst_rate (%s)" % r2.get("f9"))
    ok(r2.get("f10", {}).get("label_new") == "" and r2["f10"]["fed"] == "f", "a bill's party swapped: no purchase_ledger label (%s)" % r2.get("f10"))
    try: db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event) values ('%s', 'cT', 'bank_ledger', 'x', 'made_up')" % FA); ok(False, "unknown event refused")
    except RuntimeError: ok(True, "an unknown event still refused")
    db.sql("drop function public.tally_corrections_report(integer); create function public.tally_corrections_report(p_days integer) returns table (firm_id uuid) language sql as $$ select null::uuid $$; comment on function public.tally_corrections_report(integer) is 'someone else'")
    try: db.sql(open(M262).read()); ok(False, "another function stops 262")
    except RuntimeError as e: ok("migration 262" in str(e) and "Nothing was changed" in str(e), "another function of its names stops 262, nothing changed")
    db.sql("drop function public.tally_corrections_report(integer)")
    db.sql("create or replace view public.ml_training_rows with (security_invoker = true) as select distinct on (e.firm_id, e.client_id, e.task, e.item_ref) e.* from public.ml_examples e where e.is_human and e.superseded_by is null and e.event in ('confirm','correct') order by e.firm_id, e.client_id, e.task, e.item_ref, e.decided_at desc, e.id desc")
    try: db.sql(open(M262).read()); ok(False, "a changed ml_training_rows stops 262")
    except RuntimeError as e: ok("ml_training_rows is not migration 246" in str(e), "ml_training_rows changed by another migration: 262 stops, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
