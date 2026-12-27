"""python3 run_migration291.py - migration 291 (next-ml-fix-1227): corrections after posting linked to the learning, on a
throwaway PostgreSQL (pg_stand; nothing of a real database is touched). 246, 249, 262, 263; made-up bank entries posted to
a Suspense ledger spelt SUSPENS with no labelled example (a bulk Suspense posting), then changed in Tally: to a party
ledger, to a tax ledger (Input CGST, Duties & Taxes), split over two ledgers; one whose statement row has an example under
its fingerprint (suggested by the model); a date-only change. 263's scan records them unlinked (the bug), then 291 twice
(idempotent, no row changed by running it): the scan links each where the data allows (task, item = the row's
fingerprint, one correct_after_post example with the line's narration), records the split as a split (kinds, labels_new,
label_new the larger ledger), the tax answer as the new ledger; nothing twice; grants, SECURITY DEFINER; another function
of its names stops 291."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand, ml_books_fixture as FX
M = lambda n: os.path.join(HERE, "..", "server", "tally-cloud", n)
FA = "11111111-1111-1111-1111-111111111111"
UA = "33333333-3333-3333-3333-333333333333"
TA = "aaaaaaaa-0000-0000-0000-00000000000a"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG291_PORT") or 55791))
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
        at timestamptz not null default now(), source text, from_state text, to_state text not null);""")
    for m in ("migration-246-ml-examples.sql", "migration-249-ml-nightly.sql", "migration-262-post-corrections.sql", "migration-263-corrections-fix.sql"): db.sql(open(M(m)).read())
    db.sql("insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'cT', '2026-04-01')" % (TA, FA))
    db.sql("insert into tally_ledgers (book_id, firm_id, name, parent, chain) values " + ", ".join("('%s', '%s', '%s', '%s', '{}')" % (TA, FA, n, p) for n, p in
           [("Demo Bank", "Bank Accounts"), ("SUSPENS", "Suspense A/c"), ("Demo Vendor Pvt Ltd", "Sundry Creditors"), ("Input CGST", "Duties & Taxes"),
            ("Office Rent", "Indirect Expenses"), ("Professional Fees", "Indirect Expenses"), ("Demo Shop", "Sundry Creditors")]))
    rows = []
    def entry(fid, amt, after, day="2026-07-14", seen_change="1 day", row=True):
        """a bank payment FinCom posted to SUSPENS (its statement row stm-<fid>, fingerprint fp-<fid>), then changed in Tally to `after`"""
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, book_id, state, amount, vch_date, settled_at) values ('%s', 'cT', '%s', 'stm-%s', 'bank', '%s', 'in_tally', %s, '%s', now() - interval '2 days')"
               % (FA, fid, fid, TA, amt, day))
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, party, narration, cancelled, optional, fincom_id, source) values ('%s', '%s', 'g-%s', '%s', 11, 'Payment', '1', 'SUSPENS', 'n', false, false, '%s', 'tally')"
               % (TA, FA, fid, day, fid))
        for alter, seen, lines in ((10, "2 days", [["Demo Bank", amt], ["SUSPENS", -amt]]), (11, seen_change, [["Demo Bank", amt]] + after)):
            db.sql("insert into tally_voucher_versions (book_id, firm_id, tally_guid, alter_id, payload, seen_at, lines) values ('%s', '%s', 'g-%s', %d, %s, now() - interval '%s', %s)"
                   % (TA, FA, fid, alter, J({"day": day, "party": "SUSPENS", "vtype": "Payment"}), seen, J(lines)))
        if row: rows.append({"id": "stm-%s" % fid, "fp": "fp-%s" % fid, "date": day, "debit": str(amt), "credit": "0", "narr": "INF/NEFT/IN426000000%s/DEMO NARRATION %s" % (fid, fid), "state": "intally", "ledger": "Suspense"})
    entry("a1", 5000, [["Demo Vendor Pvt Ltd", -5000]])                                  # Suspense -> a party, no example anywhere
    entry("t1", 270, [["Input CGST", -270]], day="2026-07-15")                            # Suspense -> a tax ledger
    entry("s1", 1000, [["Office Rent", -700], ["Professional Fees", -300]], day="2026-07-16")   # a split
    entry("m1", 800, [["Demo Shop", -800]], day="2026-07-17")                              # its line has an example (the model's)
    entry("d1", 100, [["SUSPENS", -100]], day="2026-07-18")                                # a date-only change: kept as is
    db.sql("update tally_voucher_versions set payload = payload || '{\"day\": \"2026-07-19\"}' where tally_guid = 'g-d1' and alter_id = 11")
    db.sql("insert into records (firm_id, kind, id, client_id, data) values ('%s', 'bank_rows', 'stm', 'cT', %s)" % (FA, J({"rows": rows})))
    db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event, label, suggested_by, features, is_human, decided_at) values ('%s', 'cT', 'bank_ledger', 'fp-m1', 'confirm', 'SUSPENS', 'ml:v1', %s, true, now() - interval '3 days')"
           % (FA, J({"narr": "model's own features", "amt": 800, "dir": "out"})))
    db.sql("update ml_examples set is_suspense = true where item_ref = 'fp-m1'")

    n263 = W("select tally_corrections_scan(30) n")[0]["n"]
    before = db.rows("select fincom_id, task, ml_example, label_new from tally_post_corrections order by fincom_id")
    ok(n263 == "5" and not any(r["ml_example"] for r in before) and not {r["fincom_id"]: r["label_new"] for r in before}.get("s1")
       and not {r["fincom_id"]: r["label_new"] for r in before}.get("t1"),
       "263's scan (the bug): 5 recorded, none linked to an example; the split and the tax answer have no new ledger (%s)" % before)
    snap = db.rows("select * from tally_post_corrections order by id")

    db.sql(open(M("migration-291-corrections-link.sql")).read()); db.sql(open(M("migration-291-corrections-link.sql")).read())
    ok(True, "291 twice (idempotent)")
    after = db.rows("select * from tally_post_corrections order by id")
    ok([{k: v for k, v in r.items() if k != "labels_new"} for r in after] == snap and all(not r["labels_new"] for r in after), "running 291 changes no row")
    pv = {r: "".join("t" if db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (r, f)) == "t" else "f" for f in ("tally_corrections_scan(integer)", "tally_corrections_relink(integer)"))
          for r in ("anon", "authenticated", "ml_worker", "service_role")}
    ok(pv == {"anon": "ff", "authenticated": "ff", "ml_worker": "tf", "service_role": "tf"}, "grants: the scan as before; the relink nobody's but through the scan (%s)" % pv)
    sd = db.rows("select proname, prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname in ('tally_corrections_scan', 'tally_corrections_relink')")
    ok(len(sd) == 2 and all(x["prosecdef"] == "t" and "search_path=public, pg_temp" in x["cfg"] for x in sd), "SECURITY DEFINER, search_path public, pg_temp (%s)" % sd)

    n291 = W("select tally_corrections_scan(30) n")[0]["n"]
    got = {r["fincom_id"]: r for r in db.rows("select fincom_id, task, item_ref, label_old, label_new, labels_new, kinds, suggested_by, ml_example from tally_post_corrections")}
    ex = {r["item_ref"]: r for r in db.rows("select item_ref, task, label, suggested, suggested_by, is_suspense, features->>'narr' narr, features->>'amt' amt, features->>'dir' dir from ml_examples where event = 'correct_after_post'")}
    ok(n291 == "0", "291's scan: no change recorded twice (%s)" % n291)
    a = got["a1"]
    ok(a["task"] == "bank_ledger" and a["item_ref"] == "fp-a1" and a["ml_example"] and a["label_new"] == "Demo Vendor Pvt Ltd" and a["label_old"] == "SUSPENS",
       "a bulk Suspense posting with no example: linked by its statement row (task, the line's fingerprint, the example) (%s)" % a)
    ok(ex.get("fp-a1", {}).get("label") == "Demo Vendor Pvt Ltd" and ex["fp-a1"]["narr"].startswith("INF/NEFT/") and ex["fp-a1"]["amt"] == "5000" and ex["fp-a1"]["dir"] == "out"
       and ex["fp-a1"]["is_suspense"] == "f" and ex["fp-a1"]["suggested"] == "SUSPENS", "   its example: Tally's ledger, the line's narration, amount and direction as the page has them (%s)" % ex.get("fp-a1"))
    t = got["t1"]
    ok(t["label_new"] == "Input CGST" and t["ml_example"] and ex.get("fp-t1", {}).get("label") == "Input CGST", "Suspense -> a tax ledger: the tax ledger is the new ledger and the answer (%s)" % t)
    s = got["s1"]
    ok("split" in s["kinds"] and s["labels_new"] in ("{\"Office Rent\",\"Professional Fees\"}", "{\"Professional Fees\",\"Office Rent\"}") and s["label_new"] == "Office Rent"
       and ex.get("fp-s1", {}).get("label") == "Office Rent", "a split recorded as a split: kinds, every ledger in labels_new, the larger one learnt (%s)" % s)
    m = got["m1"]
    ok(m["item_ref"] == "fp-m1" and m["suggested_by"] == "model" and ex.get("fp-m1", {}).get("narr") == "model's own features" and ex["fp-m1"]["suggested_by"] == "ml:v1",
       "a line with an example under its fingerprint: that example's features, and who suggested it (the model) (%s)" % m)
    ok(not got["d1"]["ml_example"] and not got["d1"]["task"], "a date-only change: nothing to learn, left as it was (%s)" % got["d1"])
    ok(db.one("select count(*) from ml_examples where event = 'correct_after_post'") == "4", "4 examples, one each")
    ok(W("select tally_corrections_scan(30) n")[0]["n"] == "0" and db.one("select count(*) from ml_examples where event = 'correct_after_post'") == "4",
       "the scan again: nothing recorded or learnt twice")
    ok(db.one("select count(*) from ml_training_rows where item_ref = 'fp-a1' and label = 'Demo Vendor Pvt Ltd'") == "1", "the night's learning reads Tally's answer (ml_training_rows)")

    # two Rs 500 payments on one day: x1 posted to SUSPENS in bulk (its statement row, no example), p1 decided by a person.
    # Tally's correction of x1 is x1's: never p1's (its label stays the person's). y1 (no statement row) paid Rs 300 the day
    # a Rs 300 receipt was decided: the direction differs, nothing matched.
    rows.clear()
    entry("x1", 500, [["Office Rent", -500]], day="2026-07-20")
    entry("y1", 300, [["Office Rent", -300]], day="2026-07-21", row=False)
    rows.append({"id": "stm-p1", "fp": "fp-p1", "date": "2026-07-20", "debit": "500", "credit": "0", "narr": "UPI/PERSON DECIDED", "state": "intally", "ledger": "Demo Shop"})
    db.sql("insert into records (firm_id, kind, id, client_id, data) values ('%s', 'bank_rows', 'stm2', 'cT', %s)" % (FA, J({"rows": rows})))
    for ref, day, amt, d, lab in (("fp-p1", "2026-07-20", 500, "out", "Demo Shop"), ("fp-r1", "2026-07-21", 300, "in", "Demo Vendor Pvt Ltd")):
        db.sql("insert into ml_examples (firm_id, client_id, task, item_ref, event, label, suggested_by, features, is_human, decided_at) values ('%s', 'cT', 'bank_ledger', '%s', 'confirm', '%s', 'you', %s, true, now() - interval '3 days')"
               % (FA, ref, lab, J({"narr": "a person's", "date": day, "amt": amt, "dir": d})))
    pex = db.rows("select * from ml_examples where item_ref in ('fp-p1', 'fp-r1') order by id")
    ok(W("select tally_corrections_scan(30) n")[0]["n"] == "2", "x1 and y1 recorded")
    got = {r["fincom_id"]: r for r in db.rows("select fincom_id, task, item_ref, label_new, ml_example from tally_post_corrections where fincom_id in ('x1', 'y1')")}
    ok(got["x1"]["item_ref"] == "fp-x1" and got["x1"]["ml_example"] and db.one("select label from ml_examples where event = 'correct_after_post' and item_ref = 'fp-x1'") == "Office Rent",
       "same amount, same day: the correction goes to the Suspense line by its statement row (%s)" % got["x1"])
    ok(db.rows("select * from ml_examples where item_ref in ('fp-p1', 'fp-r1') order by id") == pex
       and db.one("select label from ml_training_rows where item_ref = 'fp-p1'") == "Demo Shop", "   the person's example unchanged, and still what the night learns")
    ok(not got["y1"]["ml_example"] and not got["y1"]["task"], "a payment never matched to a receipt of the same amount and day (%s)" % got["y1"])

    db.sql("drop function public.tally_corrections_relink(integer); create function public.tally_corrections_relink(p integer) returns int language sql as $$ select 1 $$; comment on function public.tally_corrections_relink(integer) is 'someone else'")
    try: db.sql(open(M("migration-291-corrections-link.sql")).read()); ok(False, "another function stops 291")
    except RuntimeError as e: ok("migration 291" in str(e) and "Nothing was changed" in str(e), "another function of its names stops 291, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
