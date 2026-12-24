"""python3 tests/run_asst_live_rates.py - migration 276 (FinCom Assistant on the government's dated tax rules, branch
next-tax-use2) on a throwaway PostgreSQL (assistant_stand.py: 77 and the assistant migrations as staging has them, the
fixture books; 271's tax_rates and tax_rate_at). Checks:
  - the guards: each replaced function's text is the one 77 / 87 left (the md5s 276 checks); 276 runs twice; add-only;
  - with no rules in tax_rates: asst_tds_rule gives the copy's figures, asst_tds_missed and the due list as before;
  - a dated rule: from its effective_from only (a bill before it keeps the rule then in force, or the copy);
  - the due list: QRMP quarters (GSTR-1 on the 13th, 3B on the 22nd / 24th by state, PMT-06 on the 25th), monthly
    before the choice's quarter; TCS returns on the 15th to FY 2025-26, the 31st from 2026-27 (Form 143);
  - a GST return on file stays "filed"; another firm's member gets nothing."""
import os, sys, json, re, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import assistant_stand as A
ROOT = os.path.dirname(HERE)
M271 = os.path.join(ROOT, "server", "tax-watch", "migration-271-tax-watch.sql")
M276 = os.path.join(ROOT, "server", "assistant", "migration-276-asst-live-rates.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

text = open(M276).read()
body = re.sub(r"\b(revoke|grant)\b[^;]*;", "", re.sub(r"--[^\n]*", "", text).lower())
ok(not re.search(r"\bdelete\s+from\b|\bdrop\s+(table|column|function|index|policy)\b|\btruncate\b|\balter\s+table\s+\S+\s+drop\b", body), "add-only: no delete, drop or truncate")
ok(body.count("begin;") == 1 and "commit;" in body and "lock_timeout" in body, "one transaction with a lock timeout")
ok("set search_path = public, pg_temp" in text and "security definer" in text and "to anon" not in text, "SECURITY DEFINER with search_path public, pg_temp; nothing granted to anon")

db = A.start(55479)
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if; end $$;
create table if not exists console_admins (user_id uuid primary key, role text, active boolean default true);
grant usage on schema public to anon, authenticated, service_role;""")
    A.migrate(db)
    db.sql(open(M271).read())
    b = A.load_fixture(db)
    C = "'larkspur'"
    J = lambda q, uid=A.ME: A.askj(db, q, uid)
    rows = lambda r: r.get("rows") or []
    md5 = lambda sig: db.rows("select md5(prosrc) m from pg_proc where oid = to_regprocedure('%s')" % sig)[0]["m"]
    ok(md5("public.asst_tds_rule(text)") == "9c5c1f86a4499663e2677e08c3c2bcc7" and md5("public.asst_tds_missed(text,date,date,text)") == "8612fa77a321596c4e5b249383b0c7e8"
       and md5("public.asst_due_list(text,date,date)") == "290c52d819fbec438549bd4256699412", "the md5s 276 checks are those of 77's and 87's texts as run")
    # staging: 87 applied with its comment lines left out (asst_tds_missed md5 8f432d73...): the copy made the same way, 276 over it
    t87 = open(A.MIG87).read(); i87 = t87.index("create or replace function public.asst_tds_missed("); j87 = t87.index("$$", t87.index("$$", i87) + 2) + 2
    f87 = t87[i87:j87]; hb = f87.index("$$") + 2
    db.sql(f87[:hb] + "".join(l for l in f87[hb:-2].splitlines(True) if not l.lstrip().startswith("--")) + "$$;")
    ok(md5("public.asst_tds_missed(text,date,date,text)") == "8f432d733dfc7072340a69de59ce5375", "asst_tds_missed as staging runs it (87 without its comment lines: 8f432d73...)")
    num = lambda x: float(x) if x not in (None, "") else None
    RULE = lambda led, day: [dict(r, ri=num(r["ri"]), ro=num(r["ro"]), sn=num(r["sn"]), lim=num(r["lim"])) for r in db.rows("select rule, section, rate_ind ri, rate_oth ro, single sn, lim, basis from asst_tds_rule(%s%s)" % (A.q(led), ", '%s'" % day if day else ""))]
    copy = {l: RULE(l, None) for l in ["Office Rent", "Legal Fees", "Technical Fees", "Commission Paid", "Freight Charges", "Interest on Loan", "Printing"]}
    missed0, due0 = J("select asst_tds_missed(%s, null, null, null)" % C), J("select asst_due_list(%s, '2025-04-01', '2026-03-31')" % C)
    try: db.sql("begin; insert into tax_rates (area, code, item, value, effective_from) values ('gst', '1', 'x', '{}', '2020-01-01'); rollback;")
    except RuntimeError: pass

    db.sql(text); db.sql(text)
    ok(True, "migration 276 runs twice")
    try: db.sql("update pg_proc set prosrc = prosrc || ' ' where oid = 'public.asst_due_list(text,date,date)'::regprocedure; comment on function public.asst_due_list(text, date, date) is null;"); db.sql(text); ok(False, "a changed text stops 276")
    except RuntimeError as e: ok("not the text 77 / 87 left" in str(e), "a function whose text is neither 77's nor 276's stops 276, nothing changed")
    db.sql("comment on function public.asst_due_list(text, date, date) is 'asst due list, QRMP and TCS returns (migration 276)';")
    db.sql(text)

    print("no rules in tax_rates: as before")
    ok(all(RULE(l, None) == copy[l] for l in copy) and all(RULE(l, "2026-06-01") == copy[l] for l in copy), "asst_tds_rule: the copy's figures, today and dated (%s)" % RULE("Freight Charges", None))
    m1 = J("select asst_tds_missed(%s, null, null, null)" % C)
    ok(rows(m1) == rows(missed0) and m1["summary"] == missed0["summary"], "asst_tds_missed: the same rows (Ashvattha 40,000, TDS 400)")
    d1 = J("select asst_due_list(%s, '2025-04-01', '2026-03-31')" % C)
    ok(rows(d1) == rows(due0) and d1["summary"] == due0["summary"], "the due list: the same rows (%d)" % len(rows(d1)))

    print("dated rules")
    db.sql("""insert into tax_rates (area, code, item, value, effective_from, effective_to, status, created_by) values
 ('tds_tcs', '194C', 'Contractor - resident individual/HUF', '{"rate_pct":1,"threshold_single_inr":30000,"threshold_aggregate_inr":100000,"payee_type":"resident individual/HUF","verified":false}', '2024-04-01', '2026-03-31', 'active', 'seed'),
 ('tds_tcs', '393(1) Sl.6(i)', 'Contractor - resident individual/HUF', '{"rate_pct":1,"threshold_single_inr":50000,"threshold_aggregate_inr":150000,"payee_type":"resident individual/HUF","verified":true}', '2026-04-01', null, 'active', 'seed'),
 ('tds_tcs', '393(1) Sl.6(i)', 'Contractor - resident other', '{"rate_pct":2,"threshold_single_inr":50000,"threshold_aggregate_inr":150000,"payee_type":"resident other","verified":true}', '2026-04-01', null, 'active', 'seed'),
 ('tds_tcs', '194J(b)', 'Professional fees', '{"rate_pct":10,"threshold_aggregate_inr":30000,"payee_type":"resident (any)","verified":true}', '2024-04-01', '2025-03-31', 'active', 'seed'),
 ('tds_tcs', '194J(b)', 'Professional fees', '{"rate_pct":10,"threshold_aggregate_inr":50000,"payee_type":"resident (any)","verified":true}', '2025-04-01', '2026-03-31', 'active', 'seed'),
 ('tds_tcs', '194-I(b)', 'Rent: land, building', '{"rate_pct":10,"threshold_aggregate_inr":240000,"payee_type":"resident (any)","verified":true}', '2024-04-01', '2025-03-31', 'active', 'seed'),
 ('tds_tcs', '194-I(b)', 'Rent: land, building', '{"rate_pct":10,"threshold_single_inr":"50000 per month or part","payee_type":"resident (any)","verified":true}', '2025-04-01', '2026-03-31', 'active', 'seed'),
 ('tds_tcs', '194A', 'Interest by bank - resident (any)', '{"rate_pct":10,"threshold_aggregate_inr":50000,"payee_type":"resident (any)","verified":true}', '2025-04-01', '2026-03-31', 'active', 'seed'),
 ('tds_tcs', '194A', 'Interest other than on securities (other payers) - resident (any)', '{"rate_pct":10,"threshold_aggregate_inr":5000,"payee_type":"resident (any)","verified":true}', '2024-04-01', '2025-03-31', 'active', 'seed'),
 ('tds_tcs', '194A', 'Interest other than on securities (other payers) - resident (any)', '{"rate_pct":10,"threshold_aggregate_inr":10000,"payee_type":"resident (any)","verified":true}', '2025-04-01', '2026-03-31', 'active', 'seed'),
 ('tds_tcs', '194H', 'Commission', '{"rate_pct":2,"threshold_aggregate_inr":20000,"verified":true}', '2025-04-01', '2026-03-31', 'undone', 'seed');""")
    f = lambda r: (r[0]["ri"], r[0]["ro"], r[0]["sn"], r[0]["lim"], r[0]["basis"])
    ok(f(RULE("Freight Charges", "2026-03-31")) == (1, 2, 30000, 100000, "single_or_annual"), "194C on 31-03-2026: the 1961 rule is not verified, the copy's figures")
    ok(f(RULE("Freight Charges", "2026-04-01")) == (1, 2, 50000, 150000, "single_or_annual"), "194C from 01-04-2026: 393(1) Sl.6(i), individual 1%, others 2%, its limits (a made-up rule)")
    ok(f(RULE("Legal Fees", "2024-06-01")) == (10, 10, 0, 30000, "annual") and f(RULE("Legal Fees", "2025-06-01")) == (10, 10, 0, 50000, "annual"), "194J: 30,000 in 2024-25, 50,000 from 2025-26, each on its date")
    ok(f(RULE("Office Rent", "2024-06-01")) == (10, 10, 0, 240000, "annual") and f(RULE("Office Rent", "2025-06-01")) == (10, 10, 0, 50000, "monthly"), "194-I: 2,40,000 a year in 2024-25, 50,000 a month from 2025-26")
    ok(f(RULE("Interest on Loan", "2024-06-01"))[3] == 5000 and f(RULE("Interest on Loan", "2025-06-01"))[3] == 10000, "194A: the other payers' rule picked among several (5,000, then 10,000)")
    ok(f(RULE("Commission Paid", "2025-06-01")) == f(copy["Commission Paid"]), "an undone rule is not used: the copy")
    ok(RULE("Printing", "2026-04-01")[0]["section"] == "194C" and RULE("Bank Charges", "2026-04-01") == [], "the provision by the name as before (no rule for bank charges)")
    m2 = J("select asst_tds_missed(%s, null, null, null)" % C)
    ok(rows(m2) == rows(missed0), "asst_tds_missed for 2025-26 (bills before 01-04-2026): unchanged by the 2026-27 rule")
    ok(J("select asst_tds_missed(%s, null, null, null)" % C, A.STRANGER) in (None, {}) or not rows(J("select asst_tds_missed(%s, null, null, null)" % C, A.STRANGER)), "another firm's member gets nothing")

    print("the due list: QRMP and TCS")
    # the client's registration (07, Delhi) quarterly from Apr-2026; Maharashtra (27) quarterly too; a TCS payable ledger with an entry
    extra = [{"guid": "tcs-1", "day": "2025-05-10", "vtype": "Sales", "vno": "T1", "party": "Brindle Corporate Travels", "narration": "with TCS", "cancelled": False, "cmp": "07AAGCL4827M1Z3",
              "lines": [["Brindle Corporate Travels", 1010], ["Sales", -1000], ["TCS Payable", -10]]},
             {"guid": "tcs-2", "day": "2026-05-10", "vtype": "Sales", "vno": "T2", "party": "Brindle Corporate Travels", "narration": "with TCS", "cancelled": False, "cmp": "27AAGCL4827M1Z3",
              "lines": [["Brindle Corporate Travels", 1010], ["Sales", -1000], ["TCS Payable", -10]]}]
    db.sql("insert into tally_ledgers (book_id, firm_id, name, parent, open, chain) values (%s, %s, 'TCS Payable', 'Duties & Taxes', 0, array['Duties & Taxes', 'Current Liabilities']);" % (A.q(A.BOOK), A.q(A.FIRM)) +
           "insert into client_book_items (firm_id, client_id, key, item, data) values (%s, 'larkspur', 'map', '.TCS Payable', '{\"kind\":\"tcs_payable\"}');" % A.q(A.FIRM))
    for v in extra:
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, vno, party, narration, cancelled, optional, cmp_gstin) values (%s, %s, %s, %s, %s, %s, %s, %s, false, false, %s);" % tuple(A.q(x) for x in (A.BOOK, A.FIRM, v["guid"], v["day"], v["vtype"], v["vno"], v["party"], v["narration"], v["cmp"])) +
               "".join("insert into tally_lines (book_id, firm_id, guid, day, ledger, amount) values (%s, %s, %s, %s, %s, %s);" % (A.q(A.BOOK), A.q(A.FIRM), A.q(v["guid"]), A.q(v["day"]), A.q(l), a) for l, a in v["lines"]))
    db.sql("update tally_books set open_as_on = '2025-03-31' where book_id = %s;" % A.q(A.BOOK))
    db.sql("insert into client_book_items (firm_id, client_id, key, item, data) values (%s, 'larkspur', 'gstSet', '', '{\"$t\":\"obj\"}'), (%s, 'larkspur', 'gstSet', '.07', '{\"filing\":[{\"from\":\"202604\",\"type\":\"qrmp\"}]}'), (%s, 'larkspur', 'gstSet', '.27', '{\"filing\":[{\"from\":\"202501\",\"type\":\"monthly\"},{\"from\":\"202604\",\"type\":\"qrmp\"}]}');" % ((A.q(A.FIRM),) * 3))
    db.sql("insert into gst_returns (firm_id, gstin, form, period, status) values (%s, '07AAGCL4827M1Z3', '3B', '062026', 'ok');" % A.q(A.FIRM)) if db.rows("select to_regclass('public.gst_returns') r")[0]["r"] else None
    r = J("select asst_due_list(%s, '2026-03-01', '2026-06-30')" % C)
    d = {x["what"]: (x["due"], x["status"]) for x in rows(r)}
    w = sorted(d)
    ok(d.get("GSTR-1 Mar-2026 (07AAGCL4827M1Z3)", ("",))[0] == "2026-04-11" and d.get("GSTR-3B Mar-2026 (07AAGCL4827M1Z3)", ("",))[0] == "2026-04-20", "March 2026 (before the QRMP quarter): monthly, the 11th and the 20th")
    ok(not any(re.match(r"GSTR-(1|3B) (Apr|May)-2026 \((07|27)", k) for k in d) and "GSTR-1 Apr-2026 (09AAGCL4827M1ZZ)" in d, "QRMP (07, 27): no monthly GSTR-1 or 3B for April or May; a registration with no choice (09) monthly")
    ok(d.get("GSTR-1 (quarterly) Apr to Jun-2026 (07AAGCL4827M1Z3)", ("",))[0] == "2026-07-13", "QRMP GSTR-1 for Apr-Jun 2026: 13-Jul-2026 (%s)" % [k for k in w if "quarterly" in k])
    ok(d.get("GSTR-3B (quarterly) Apr to Jun-2026 (07AAGCL4827M1Z3)", ("",))[0] == "2026-07-24", "QRMP 3B, Delhi: the 24th (rule 61)")
    ok(d.get("GSTR-3B (quarterly) Apr to Jun-2026 (27AAGCL4827M1Z3)", ("",))[0] == "2026-07-22", "QRMP 3B, Maharashtra: the 22nd")
    ok(d.get("GSTR-3B (quarterly) Apr to Jun-2026 (07AAGCL4827M1Z3)", ("", ""))[1] == "filed (return on file)", "a quarter's 3B on file (period 062026): filed")
    ok(d.get("GST payment (PMT-06) Apr-2026 (07AAGCL4827M1Z3)", ("",))[0] == "2026-05-25" and d.get("GST payment (PMT-06) May-2026 (07AAGCL4827M1Z3)", ("",))[0] == "2026-06-25"
       and "GST payment (PMT-06) Jun-2026 (07AAGCL4827M1Z3)" not in d, "PMT-06 for April and May by the 25th, none for June")
    ok(d.get("TCS return (Form 143) Q1 2026-27", ("",))[0] == "2026-07-31" and d.get("TCS return (27EQ) Q4 2025-26", ("",))[0] == "2026-05-15", "TCS: Q4 2025-26 on 15-May-2026 (27EQ), Q1 2026-27 on 31-Jul-2026 (Form 143)")
    r = J("select asst_due_list(%s, '2025-04-01', '2025-12-31')" % C)
    d = {x["what"]: x["due"] for x in rows(r)}
    ok(d.get("TCS return (27EQ) Q1 2025-26") == "2025-07-15" and d.get("TCS return (27EQ) Q3 2025-26") == "2026-01-15" and d.get("GSTR-1 Apr-2025 (07AAGCL4827M1Z3)") == "2025-05-11", "2025-26: TCS on the 15th, GST monthly")
    r = J("select asst_due_list(%s, '2026-01-01', '2026-03-31')" % C)
    dd = {x["what"]: x["status"] for x in rows(r)}
    ok(dd.get("TDS deposit for Jan-2026") == "overdue" and dd.get("TDS deposit for Nov-2025") == "paid 07-Feb-2026", "the TDS deposits as before (77's check)")
    ok(J("select asst_due_list(%s, '2026-03-01', '2026-06-30')" % C, A.STRANGER) in (None, {}) or not any("larkspur" in json.dumps(x) for x in rows(J("select asst_due_list(%s, '2026-03-01', '2026-06-30')" % C, A.STRANGER))) and not any("TCS" in x["what"] for x in rows(J("select asst_due_list(%s, '2026-03-01', '2026-06-30')" % C, A.STRANGER))), "another firm's member: nothing of this client")
    try: A.ask(db, "select asst_due_list('larkspur', null, null)".replace("larkspur", "larkspur"), A.ME); ok(True, "a member runs it (authenticated)")
    except RuntimeError as e: ok(False, "a member runs it: " + str(e)[:200])
    g = db.rows("select has_function_privilege('anon', 'public.asst_tds_rule(text,date)', 'execute') a, has_function_privilege('anon', 'public.asst_due_list(text,date,date)', 'execute') b, has_function_privilege('authenticated', 'public.asst_tds_rule(text,date)', 'execute') c")[0]
    ok(str(g["a"]) in ("f", "False") and str(g["b"]) in ("f", "False") and str(g["c"]) in ("t", "True"), "grants: authenticated may run them, anon may not")
finally:
    db.stop()
print("\n" + ("%d FAILED" % len(fails) if fails else "all ok"))
sys.exit(1 if fails else 0)
