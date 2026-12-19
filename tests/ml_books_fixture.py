"""Made-up Tally books for every ML task (migration 256), on pg_stand: the staging columns pg_stand's tables lack, the
tables 256 reads (tally_item_lines, tally_tds_lines, gst_2b_*), and seed(db, firm, client, book, n) for one client's book:
purchases, sales (with item lines), payments with TDS (Tally's detail and a TDS ledger by name), payroll, and the
ledgers of every reserved group, plus the rows each task must leave out. Used by run_migration256.py and run_ml_nightly.py."""
import json

SCHEMA = """
alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists origin text, add column if not exists source text,
  add column if not exists fincom_id text;
alter table tally_ledgers add column if not exists deleted_at timestamptz, add column if not exists gstin text, add column if not exists pay_type text,
  add column if not exists pay_stat_type text, add column if not exists tds_nature text, add column if not exists seen_at timestamptz;
create table if not exists tally_item_lines (id bigint generated always as identity, book_id uuid, firm_id uuid, guid text, alter_id bigint, day date, line_no integer, item text,
  qty numeric, unit text, rate numeric, taxable numeric, hsn text not null default '', gst_rate numeric, cgst numeric, sgst numeric, igst numeric, cess numeric, tax_basis text,
  at timestamptz default now(), gone_at timestamptz);
create table if not exists tally_tds_lines (id bigint generated always as identity, book_id uuid, firm_id uuid, guid text, alter_id bigint, day date, line_no integer, ledger text,
  nature text, section text, rate numeric, assessable numeric, amount numeric, party text, deductee_type text, at timestamptz default now(), gone_at timestamptz,
  section_from text, rate_worked_out boolean, exempt boolean);
create table if not exists gst_2b_inputs (firm_id uuid, gstin text, fy text, side text, period text not null default '', client_id text, rows jsonb default '[]', n integer default 0,
  ai_allowed boolean default false, by_user uuid, at timestamptz default now(), primary key (firm_id, gstin, fy, side, period));
create table if not exists gst_2b_decisions (firm_id uuid, gstin text, fy text, pair_id text, decision text, by_user uuid, at timestamptz default now(), primary key (firm_id, gstin, fy, pair_id));
"""

LEDGERS = [  # name, parent, chain (parent first, up to the primary group)
    ("HDFC Bank", "Bank Accounts", "{Bank Accounts,Current Assets}"), ("Cash", "Cash-in-Hand", "{Cash-in-Hand,Current Assets}"),
    ("Demo OD", "Bank OD A/c", "{Bank OD A/c,Loans (Liability)}"), ("Capital A/c", "Capital Account", "{Capital Account}"),
    ("Demo Supplier One", "Sundry Creditors", "{Sundry Creditors,Current Liabilities}"), ("Demo Supplier Two", "Sundry Creditors", "{Sundry Creditors,Current Liabilities}"),
    ("Demo Buyer One", "Sundry Debtors", "{Sundry Debtors,Current Assets}"), ("Demo Buyer Two", "Sundry Debtors", "{Sundry Debtors,Current Assets}"),
    ("Purchase GST 18%", "Purchase Accounts", "{Purchase Accounts}"), ("Purchase GST 5%", "Purchase Accounts", "{Purchase Accounts}"),
    ("Office Rent", "Indirect Expenses", "{Indirect Expenses}"), ("Professional Fees", "Indirect Expenses", "{Indirect Expenses}"),
    ("Freight Inward", "Demo Direct Costs", "{Demo Direct Costs,Direct Expenses}"),   # under the client's own group
    ("Sales GST 18%", "Sales Accounts", "{Sales Accounts}"), ("Sales GST 5%", "Sales Accounts", "{Sales Accounts}"),
    ("Input IGST", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"), ("Output IGST", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"),
    ("TDS 194C Payable", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"), ("TDS 194Jprof", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"),
    ("TDS Payable Misc", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"),
    ("Basic Salary", "Indirect Expenses", "{Indirect Expenses}"), ("House Rent Allowance", "Indirect Expenses", "{Indirect Expenses}"),
    ("Employee PF", "Duties & Taxes", "{Duties & Taxes,Current Liabilities}"), ("Salary Payable", "Current Liabilities", "{Current Liabilities}"),
    ("Interest on Loan", "Indirect Expenses", "{Indirect Expenses}"), ("Depreciation", "Indirect Expenses", "{Indirect Expenses}"),
    ("Machinery", "Fixed Assets", "{Fixed Assets}"), ("Stock", "Stock-in-Hand", "{Stock-in-Hand,Current Assets}"),
    ("Unknown Payee", "Suspense A/c", "{Suspense A/c}"), ("Old Expense", "Indirect Expenses", "{Indirect Expenses}"),
]
PAY = {"Basic Salary": ("Earnings for Employees", ""), "House Rent Allowance": ("Earnings for Employees", ""), "Employee PF": ("Employees' Statutory Deductions", "PF Account (A/c No. 1)")}
TASKS = ["purchase_ledger", "sales_ledger", "gst_rate", "tds_section", "payroll_head", "schedule3", "gstr2b_match"]


def q(s):
    return "null" if s is None else "'" + str(s).replace("'", "''") + "'"


def seed(db, firm, client, book, n=40, tag=""):
    """one client's book of n vouchers per kind (purchase, sales, TDS payment, payroll), its ledgers, and the rows every task
    must leave out. tag marks this book's own ledgers (another firm's book is told apart by them)."""
    V, L, I, T = [], [], [], []
    def vch(g, vt, narr, party, lines, gstin="", **k):
        day = "2026-%02d-%02d" % (4 + len(V) % 8, 1 + len(V) % 28)
        V.append(dict(dict(guid=g, day=day, vtype=vt, narr=narr, party=party, gstin=gstin, cancelled=False, optional=False), **k))
        L.extend((g, day, l, a) for l, a in lines)
        return day
    sup = [("Demo Supplier One", "27AAACD1111A1Z1", "Purchase GST 18%", 18, "8471"), ("Demo Supplier Two", "27AAACD2222A1Z2", "Purchase GST 5%", 5, "1006")]
    for i in range(n):
        s, gst, led, rate, hsn = sup[i % 2]; amt = 1000 * (1 + i % 5)
        if i % 4 == 3:   # a freight bill booked by journal with a creditor (its own group, under Direct Expenses)
            vch("pj%d" % i, "Journal", "FREIGHT BILL %d" % i, "", [("Freight Inward" + tag, -amt), (s, amt)])
        else:
            d = vch("p%d" % i, "Purchase", "PURCHASE BILL %d" % i, s, [(led, -amt), ("Input IGST", -amt * rate // 100), (s, amt + amt * rate // 100)], gst)
            I.append(("p%d" % i, d, 1, "Demo item %s" % hsn, hsn, rate, amt))
        b, bg, sl, rate2, hsn2 = [("Demo Buyer One", "27AAACB1111B1Z1", "Sales GST 18%", 18, "8471"), ("Demo Buyer Two", "27AAACB2222B1Z2", "Sales GST 5%", 5, "1006")][i % 2]
        d = vch("s%d" % i, "Sales", "INVOICE %d" % i, b, [(sl, amt), ("Output IGST", amt * rate2 // 100), (b, -(amt + amt * rate2 // 100))], bg)
        I.append(("s%d" % i, d, 1, "Demo product %s" % hsn2, hsn2, rate2, amt))
        if i == 0: I.append(("s0", d, 2, "Demo exempt item", "0401", 0, 50))   # rate 0: never a gst_rate example
        if i % 2 == 0:   # rent with Tally's TDS detail (section 194I given by Tally)
            d = vch("t%d" % i, "Payment", "RENT %d" % i, "Demo Supplier One", [("Office Rent", -amt), ("TDS 194C Payable", amt // 10), ("HDFC Bank", amt - amt // 10)])
            T.append(("t%d" % i, d, 1, "TDS 194C Payable", "Contract", "194C", amt, amt // 10, "Demo Supplier One"))
        else:            # professional fees, no TDS detail: the section in the TDS ledger's name ('TDS 194Jprof': 194J)
            vch("t%d" % i, "Journal", "PROFESSIONAL FEES %d" % i, "", [("Professional Fees", -amt), ("TDS 194Jprof", amt // 10), ("Demo Supplier Two", amt - amt // 10)])
        vch("y%d" % i, "Payroll", "SALARY %d" % i, "", [("Basic Salary", -amt), ("House Rent Allowance", -amt // 2), ("Employee PF", amt // 10), ("Salary Payable", amt + amt // 2 - amt // 10)])
    # left out: cancelled, optional, deleted, FinCom's own, a Suspense label, a gone ledger
    for j, k in enumerate([dict(cancelled=True), dict(optional=True), dict(deleted_at="2026-12-01"), dict(origin="fincom"), dict(source="fincom"), dict(fincom_id="F1")]):
        vch("x%d" % j, "Purchase", "LEFT OUT", "Demo Supplier One", [("Purchase GST 18%", -100), ("Demo Supplier One", 100)], **k)
        I.append(("x%d" % j, V[-1]["day"], 1, "left out", "8471", 12, 100))
    vch("xt", "Journal", "TDS NO SECTION", "", [("Professional Fees", -100), ("TDS Payable Misc", 10), ("Demo Supplier Two", 90)])   # tds_section: no section, no example
    vch("xs", "Purchase", "SUSPENSE BILL", "Demo Supplier One", [("Unknown Payee", -100), ("Demo Supplier One", 100)])
    vch("xo", "Purchase", "GONE LEDGER", "Demo Supplier One", [("Old Expense", -100), ("Demo Supplier One", 100)])
    led = [(nm + tag if nm == "Freight Inward" else nm, p, c) for nm, p, c in LEDGERS]
    # the client's parties and expenses, some under its own groups (schedule3 learns where they go)
    kinds = [("Demo Customer %d", "Sundry Debtors", "{Sundry Debtors,Current Assets}"), ("Demo Vendor %d", "Sundry Creditors", "{Sundry Creditors,Current Liabilities}"),
             ("Demo Expense %d", "Demo Admin Costs", "{Demo Admin Costs,Indirect Expenses}"), ("Demo Wages %d", "Demo Staff Costs", "{Demo Staff Costs,Indirect Expenses}")]
    led += [(kinds[k % 4][0] % k, kinds[k % 4][1], kinds[k % 4][2]) for k in range(n)]
    # a person's accept or reject of a 2B pair, for the client the purchases were sent for
    db.sql("insert into gst_2b_inputs (firm_id, gstin, fy, side, period, client_id) values (%s, '27AAACZ0000Z1Z%s', '2026-27', 'books', '', %s) on conflict do nothing" % (q(firm), tag[-1:] or "0", q(client)))
    db.sql("insert into gst_2b_decisions (firm_id, gstin, fy, pair_id, decision, at) values " + ",".join(
        "(%s, '27AAACZ0000Z1Z%s', '2026-27', %s, %s, '2026-%02d-01')" % (q(firm), tag[-1:] or "0", q("bk%d:INV-%d>2b%d:INV-%d" % (k, k, k, k if k % 3 else k + 7)), q("accept" if k % 3 else "reject"), 4 + k % 8)
        for k in range(n)))
    db.sql("insert into tally_ledgers (book_id, firm_id, name, parent, chain, primary_group, pay_type, pay_stat_type) values "
           + ",".join("(%s, %s, %s, %s, %s, %s, %s, %s)" % (q(book), q(firm), q(nm), q(p), q(c), q(c.strip("{}").split(",")[-1]), q(PAY.get(nm, ("", ""))[0]), q(PAY.get(nm, ("", ""))[1]))
                      for nm, p, c in led))
    db.sql("update tally_ledgers set deleted_at = now() where book_id = %s and name = 'Old Expense'" % q(book))
    cols = ["guid", "day", "vtype", "narr", "party", "gstin", "cancelled", "optional", "deleted_at", "origin", "source", "fincom_id"]
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, narration, party, gstin, cancelled, optional, deleted_at, origin, source, fincom_id) values "
           + ",".join("(%s, %s, %s)" % (q(book), q(firm), ",".join(q(v.get(c)) for c in cols)) for v in V))
    db.sql("insert into tally_lines (book_id, firm_id, guid, day, ledger, amount) values " + ",".join("(%s, %s, %s, %s, %s, %s)" % (q(book), q(firm), q(g), q(d), q(l), a) for g, d, l, a in L))
    db.sql("insert into tally_item_lines (book_id, firm_id, guid, day, line_no, item, hsn, gst_rate, taxable) values "
           + ",".join("(%s, %s, %s, %s, %s, %s, %s, %s, %s)" % (q(book), q(firm), q(g), q(d), n_, q(it), q(h), r, t) for g, d, n_, it, h, r, t in I))
    db.sql("insert into tally_tds_lines (book_id, firm_id, guid, day, line_no, ledger, nature, section, assessable, amount, party) values "
           + ",".join("(%s, %s, %s, %s, %s, %s, %s, %s, %s, %s, %s)" % (q(book), q(firm), q(g), q(d), n_, q(l), q(nt), q(s), a, t, q(p)) for g, d, n_, l, nt, s, a, t, p in T))
    return {"vouchers": len(V)}


def expected(n=40):
    """the rows each history function gives for seed(n)"""
    return {"purchase_ledger": n + n // 2 + 1, "sales_ledger": n, "gst_rate": n - n // 4 + n, "tds_section": n, "payroll_head": 3 * n,
            "schedule3": len(LEDGERS) - 2 + n, "gstr2b_match": n}


def open_items(db, firm, client):
    """a draft bill and an open sales invoice on the server (records), and a posted one that is not open"""
    bill = {"id": "e1", "status": "draft", "narration": "", "x": {"vendorName": "Demo Supplier One", "vendorGstin": "27AAACD1111A1Z1", "taxable": "5000", "description": "Demo item 8471",
            "invoiceDate": "2026-12-01", "items": [{"desc": "Demo item 8471", "hsn": "8471", "taxable": 5000}]}}
    sale = {"id": "v1", "status": "review", "x": {"customerName": "Demo Buyer Two", "customerGstin": "27AAACB2222B1Z2", "taxable": "300", "date": "2026-12-01",
            "items": [{"desc": "Demo product 1006", "hsn": "1006", "taxable": 300}]}}
    done = dict(sale, id="v2", status="posted")
    db.sql("insert into records (firm_id, kind, id, client_id, data, deleted) values " + ",".join("(%s, %s, %s, %s, %s::jsonb, false)" % (q(firm), q(k), q(client + ":" + d["id"]), q(client), q(json.dumps(d)))
                                                                                                for k, d in (("entry", bill), ("sales", sale), ("sales", done))))
