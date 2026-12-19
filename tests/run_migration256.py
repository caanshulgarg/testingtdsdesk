"""python3 run_migration256.py - migration 256 (next-ml-all-tasks): every ML task's labelled examples from a client's own
Tally books, on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). 246, 249, 252, then 256
twice (idempotent); the grants (ml_worker and service_role only, under Supabase's default privileges); each history
function's rows per task (never cancelled, optional, deleted, FinCom's own, Suspense or a gone ledger); firm B's book of the
same client id stays firm B's; the open items; add-only (the bank's tables and ml_examples_add unchanged; two new tables
with 249's RLS); a function of its names not its own stops 256 with nothing changed. Made-up firms, clients and books."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand, ml_books_fixture as FX
M = lambda n: os.path.join(HERE, "..", "server", "tally-cloud", n)
M246, M249, M252, M256 = (M(x) for x in ("migration-246-ml-examples.sql", "migration-249-ml-nightly.sql", "migration-252-ml-tally-history.sql", "migration-256-ml-all-tasks.sql"))
FA, FB = "11111111-1111-1111-1111-111111111111", "55555555-5555-5555-5555-555555555555"
UA = "33333333-3333-3333-3333-333333333333"
TA, TB = "aaaaaaaa-0000-0000-0000-00000000000a", "bbbbbbbb-0000-0000-0000-00000000000b"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG256_PORT") or 55756))
W = lambda s: db.rows("set role ml_worker; " + s)
try:
    db.sql("""insert into firms values ('%s', 'Demo A'), ('%s', 'Demo B'); insert into members values ('%s', '%s', 'Staff', 'staff', true);
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      insert into clients values ('cT', '%s', '{}', false), ('cT', '%s', '{}', false);
      create role service_role bypassrls;
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;""" % (FA, FB, UA, FA, FA, FB))
    db.sql(FX.SCHEMA)
    for m in (M246, M249, M252): db.sql(open(m).read())
    db.sql("""insert into ml_runs (model_version) values ('v'); insert into ml_client_metrics (run_id, firm_id, client_id, status) values (1, '%s', 'cT', 'ok');
      insert into ml_predictions (firm_id, client_id, item_ref, ledger, certainty, model_version) values ('%s', 'cT', 'fp1', 'Office Rent', 0.9, 'v')""" % (FA, FA))
    shape = lambda: db.rows("""select table_name, string_agg(column_name || ':' || data_type, ',' order by ordinal_position) c from information_schema.columns
                               where table_name in ('ml_client_metrics', 'ml_predictions', 'ml_examples') group by 1 order by 1""") + db.rows(
                            "select conname, pg_get_constraintdef(oid) d from pg_constraint where conrelid in ('ml_client_metrics'::regclass, 'ml_predictions'::regclass, 'ml_examples'::regclass) order by 1")
    before = shape(); src = db.one("select md5(prosrc) from pg_proc where proname = 'ml_examples_add'")
    db.sql(open(M256).read()); db.sql(open(M256).read())
    ok(True, "256 twice (idempotent)")
    ok(shape() == before and db.one("select md5(prosrc) from pg_proc where proname = 'ml_examples_add'") == src, "add-only: ml_client_metrics, ml_predictions, ml_examples and ml_examples_add exactly as before")
    ok(db.one("select count(*) from ml_client_metrics") == "1" and db.one("select count(*) from ml_predictions") == "1", "   the bank's rows untouched")
    db.sql("insert into ml_task_metrics (run_id, firm_id, client_id, task, status) values (1, '%s', 'cT', 'schedule3', 'skipped')" % FA)
    try: db.sql("insert into ml_task_predictions (firm_id, client_id, task, item_ref, ledger, certainty, model_version) values ('%s', 'cT', 'nope', 'x', 'y', 1, 'v')" % FA); ok(False, "an unknown task refused")
    except RuntimeError: ok(True, "the new tables ml_task_metrics and ml_task_predictions; an unknown task refused")
    tp = db.rows("""select r, has_table_privilege(r, 'public.ml_task_predictions', 'insert') ins, has_table_privilege(r, 'public.ml_task_metrics', 'select') sel
                    from unnest(array['anon', 'authenticated', 'ml_worker']) r""")
    ok(tp == [{"r": "anon", "ins": "f", "sel": "f"}, {"r": "authenticated", "ins": "f", "sel": "t"}, {"r": "ml_worker", "ins": "t", "sel": "t"}], "   their grants: members read, ml_worker writes (%s)" % tp)
    ok(db.rows("select tablename, policyname from pg_policies where tablename like 'ml_task_%' order by 1, 2") == [{"tablename": t, "policyname": t + k} for t in ("ml_task_metrics", "ml_task_predictions") for k in ("_read", "_worker")],
       "   RLS as 249's: read by the own firm, written by ml_worker")

    # grants
    fns = ["ml_task_history_rows(uuid,text,text)", "ml_open_task_items(uuid,text,text)", "ml_th_sales_ledger(uuid,text)", "ml_tds_section(text)", "ml_schedule3_head(text,text[])"]
    pv = {r: "".join("t" if db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (r, f)) == "t" else "f" for f in fns) for r in ("anon", "authenticated", "ml_worker", "service_role")}
    ok(pv == {"anon": "fffff", "authenticated": "fffff", "ml_worker": "ttfff", "service_role": "ttfff"}, "grants: only ml_worker and service_role run the two functions; the helpers nobody (%s)" % pv)
    sd = db.rows("select proname, prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname in ('ml_task_history_rows', 'ml_open_task_items', 'ml_th_purchase_ledger', 'ml_th_sales_ledger', 'ml_th_gst_rate', 'ml_th_tds_section', 'ml_th_payroll_head', 'ml_th_schedule3', 'ml_th_gstr2b_match') order by 1")
    ok(all(x["prosecdef"] == "t" and "search_path=public, pg_temp" in x["cfg"] for x in sd) and len(sd) == 9, "SECURITY DEFINER, search_path public, pg_temp")

    # books: firm A's client T, and firm B's book of the same client id
    db.sql("insert into tally_books (book_id, firm_id, client_id, from_date) values ('%s', '%s', 'cT', '2026-04-01'), ('%s', '%s', 'cT', '2026-04-01')" % (TA, FA, TB, FB))
    FX.seed(db, FA, "cT", TA, 40, tag=" A")
    FX.seed(db, FB, "cT", TB, 8, tag=" B")
    want = FX.expected(40)
    got = {t: int(W("select count(*) n from ml_task_history_rows('%s', 'cT', '%s')" % (FA, t))[0]["n"]) for t in FX.TASKS}
    ok(got == want, "each task's rows from the client's own books (%s; want %s)" % (got, want))
    labels = {t: {x["label"] for x in W("select label from ml_task_history_rows('%s', 'cT', '%s')" % (FA, t))} for t in FX.TASKS}
    ok(labels["purchase_ledger"] == {"Purchase GST 18%", "Purchase GST 5%", "Freight Inward A", "Professional Fees"}, "purchase_ledger: the expense ledger, never a tax, Suspense or gone ledger (%s)" % labels["purchase_ledger"])
    ok(labels["sales_ledger"] == {"Sales GST 18%", "Sales GST 5%"} and labels["gst_rate"] == {"18", "5"}, "sales_ledger: the sales ledger; gst_rate: each item's own rate, never 0 (%s %s)" % (labels["sales_ledger"], labels["gst_rate"]))
    ok(all(r["item_ref"].startswith("item:") for r in W("select item_ref from ml_task_history_rows('%s', 'cT', 'gst_rate')" % FA)), "   gst_rate from item lines only (never a ledger line)")
    ok(labels["tds_section"] == {"194C", "194J"}, "tds_section: Tally's section, else the real code in the TDS ledger's name ('TDS 194Jprof': 194J); a TDS ledger with none gives no row (%s)" % labels["tds_section"])
    sec = db.rows("select x, ml_tds_section(x) s from unnest(array['TDS 194C Payable', 'TDS 194Jprof', 'TDS u/s 194-IA', '194Q purchase', 'TDS Payable', 'TDS 194 Payable', 'A/c 19400', '206C(1H)']) x")
    ok([x["s"] for x in sec] == ["194C", "194J", "194IA", "194Q", "", "194", "", "206C"], "   ml_tds_section: only real codes (%s)" % sec)
    ok(labels["payroll_head"] == {"Basic Salary", "House Rent Allowance", "Employee PF"} and labels["gstr2b_match"] == {"accept", "reject"}, "payroll_head: the pay heads; gstr2b_match: accept / reject")
    s3 = {x["n"]: x["label"] for x in W("select features->>'narr' n, label from ml_task_history_rows('%s', 'cT', 'schedule3')" % FA)}
    ok(s3.get("HDFC Bank") == "Cash and cash equivalents" and s3.get("Demo OD") == "Short-term borrowings" and s3.get("Input IGST") == "Other current liabilities"
       and s3.get("Basic Salary") == "Employee benefits expense" and s3.get("Interest on Loan") == "Finance costs" and s3.get("Depreciation") == "Depreciation and amortisation expense"
       and s3.get("Freight Inward A") == "Other expenses" and s3.get("Demo Wages 3") == "Employee benefits expense" and s3.get("Machinery") == "Property, plant and equipment"
       and s3.get("Stock") == "Inventories" and s3.get("Demo Customer 0") == "Trade receivables" and "Unknown Payee" not in s3 and "Old Expense" not in s3,
       "schedule3: by Tally's groups up the chain (the client's own groups too), an expense by its name; never Suspense or a gone ledger")
    allA = json.dumps([W("select * from ml_task_history_rows('%s', 'cT', '%s')" % (FA, t)) for t in FX.TASKS])
    ok("Freight Inward B" not in allA and "Z1ZB" not in allA and "Freight Inward A" in allA and "LEFT OUT" not in allA and "left out" not in allA and "SUSPENSE BILL" not in allA and "GONE LEDGER" not in allA,
       "never firm B's book, a cancelled, optional, deleted or FinCom's own voucher, Suspense or a gone ledger")
    gotB = {t: int(W("select count(*) n from ml_task_history_rows('%s', 'cT', '%s')" % (FB, t))[0]["n"]) for t in FX.TASKS}
    ok(gotB == FX.expected(8), "firm B's client T gets its own book only (%s)" % gotB)
    ok(W("select count(*) n from ml_task_history_rows('%s', 'cNone', 'purchase_ledger')" % FA)[0]["n"] == "0" and W("select count(*) n from ml_task_history_rows('%s', 'cT', 'anomaly')" % FA)[0]["n"] == "0",
       "   a client with no book, or a task with no history: nothing")
    db.sql("update clients set deleted = true where id = 'cT' and firm_id = '%s'" % FB)
    ok(sum(int(W("select count(*) n from ml_task_history_rows('%s', 'cT', '%s')" % (FB, t))[0]["n"]) for t in FX.TASKS) == 0, "   a deleted client gives nothing")
    try: db.sql("set role ml_worker; select count(*) from tally_item_lines"); ok(False, "the worker reads no item lines directly")
    except RuntimeError as e: ok("permission denied" in str(e), "ml_worker cannot read Tally's tables directly (only through 256's functions)")
    try: db.sql("set role ml_worker; select * from ml_th_sales_ledger('%s', 'cT')" % FA); ok(False, "helpers")
    except RuntimeError as e: ok("permission denied" in str(e), "   nor the per-task functions directly")

    # open items
    FX.open_items(db, FA, "cT")
    op = {t: sorted(x["item_ref"] for x in W("select item_ref from ml_open_task_items('%s', 'cT', '%s')" % (FA, t))) for t in FX.TASKS}
    ok(op["purchase_ledger"] == ["entry:e1"] and op["sales_ledger"] == ["sales:v1"] and op["gst_rate"] == ["entry:e1:1", "sales:v1:1"] and len(op["schedule3"]) == want["schedule3"]
       and op["tds_section"] == op["payroll_head"] == op["gstr2b_match"] == [], "open items: the draft bill, the open invoice (never a posted one), their items, every ledger; none for the rest (%s)" % {k: len(v) for k, v in op.items()})

    # a function of the same name not made by 256 stops it
    db.sql("create or replace function public.ml_th_sales_ledger(p_firm uuid, p_client text) returns table (features jsonb, label text, event text, decided_at timestamptz, item_ref text) language sql as $$ select null::jsonb, ''::text, ''::text, now(), ''::text $$; comment on function public.ml_th_sales_ledger(uuid, text) is 'someone else'")
    try: db.sql(open(M256).read()); ok(False, "another ml_th_sales_ledger stops 256")
    except RuntimeError as e: ok("migration 256" in str(e) and "Nothing was changed" in str(e), "another function of its names stops 256, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
