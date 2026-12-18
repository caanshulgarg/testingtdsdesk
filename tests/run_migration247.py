"""python3 run_migration247.py - migration 247 (next-problem-table): what FinCom proves of the posting register by itself,
on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). Made-up firm, client, entries and vouchers.
The rule (review of fe7308505): FinCom closes an entry by itself ONLY when its own data (the voucher it sent, in its
posting's payload) and exactly one live voucher in Tally agree on (a) a sales invoice's number, party, date and amount, or
(b) a bank line's narration, bank ledger, date and amount; and the Day Book copy of that date was read after the entry was
last sent or refused. Checked here:
  - 243, 244 and 247, then 247 again (idempotent); lock_timeout in the functions;
  - closed: the bank line (same line and ledger, its first copy deleted in Tally) and the sales invoice (number, party);
  - never closed, "possible" only (H1): a purchase bill with no number whose date and amount match another vendor's bill;
    a journal; payroll parts of one month; a sales invoice with no number of its own, or another party; a bank twin in
    another bank ledger (both ledgers named); a bank entry with no payload of its own; two twins; one twin two entries
    point at; a near match; a stale Day Book copy (read before the entry was last refused);
  - optional vouchers (H3): a twin optional in Tally is no twin; its own voucher optional is not "in Tally";
  - a twin in another Tally book is no twin;
  - (H2) FinCom's own close checked again each run: its twin deleted, cancelled or optional in Tally -> reopened, with the
    history line "Twin deleted in Tally — this entry is not in Tally", shown as twin_gone; a person's close never touched;
  - (b) its own voucher live by FinCom id: In Tally from the Day Book; (c) its own voucher deleted, no twin: 'deleted',
    left open, never queued or sent;
  - (M2) a record closed as a duplicate is never queued or released (the trigger refuses it, release says so); a
    superseded close (244's), an open record and a record found in Tally: as before;
  - (M4) resolve_all carries on past one client's error and reports it;
  - a person's reopen is never closed again by FinCom; a stranger is refused; resolve_all is the service role's; another
    signature stops 247."""
import sys, os, re, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pg_stand
MIG = lambda n: os.path.join(HERE, "..", "server", "tally-cloud", n)
M111, M243, M244, M247 = MIG("migration-111-post-register.sql"), MIG("migration-243-post-register-close.sql"), MIG("migration-244-post-register-claim.sql"), MIG("migration-247-post-register-resolve.sql")
F, O, U, X = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333", "44444444-4444-4444-4444-444444444444"
BK, BK2 = "55555555-5555-5555-5555-555555555555", "66666666-6666-6666-6666-666666666666"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
t111 = open(M111).read()
def fn111(name):
    m = re.search(r"create or replace function public\.%s\(.*?\n\$fn\$;" % re.escape(name), t111, re.S)
    if not m: raise SystemExit("migration 111 has no " + name)
    return m.group(0)
db = pg_stand.start(int(os.environ.get("PG247_PORT") or 55747))
CO, CO2 = "Contour Demo Pvt Ltd", "Contour Demo Two"
N = [0]
def jid():
    N[0] += 1; return "00000000-0000-0000-0000-%012d" % N[0]
try:
    db.sql("""create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('fincom.role', true), '') $$;
      do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists fincom_id text;
      create table tally_companies (firm_id uuid, company text, book_id uuid, last_seen timestamptz);
      create table tally_period_days (book_id uuid, firm_id uuid, day date, counted_at timestamptz, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));
      create table tally_post_jobs (id uuid primary key, firm_id uuid, client_id text, company text, status text, payload jsonb, created_by uuid, created_at timestamptz default now());
      create table tally_post_register (id bigserial primary key, firm_id uuid, client_id text, fincom_id text, entry_id text, kind text, company text, book_id uuid, state text not null check (state in ('queued','sent','in_tally','refused','needs_review','released')),
        master_id text, id_inferred boolean default false, vch_type text, vch_no text, vch_date date, amount numeric, tally_words text, job_id uuid, source text, changed_by uuid, changed_at timestamptz default now(),
        queued_by uuid, queued_at timestamptz, sent_at timestamptz, settled_at timestamptz, sub_code text, unique (firm_id, fincom_id));
      create table tally_post_register_history (id bigserial, register_id bigint, firm_id uuid, fincom_id text, by_user uuid, source text, from_state text, to_state text, job_id uuid, master_id text, id_inferred boolean, words text, note text, at timestamptz default now());
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      create table tally_post_checks (job_id uuid, entry_id text, state text);
      create function tally_post_id_match(a text, b text, c text) returns boolean language sql as $$ select a = c $$;
      create function tally_post_settle_ask(j uuid, i text, w text) returns jsonb language sql as $$ select '{"ok": true}'::jsonb $$;
      create function tally_post_id_release_owner(j uuid, i text, w text) returns jsonb language sql as $$ select '{"ok": true}'::jsonb $$;
      create table tally_post_ids (firm_id uuid, job_id uuid, fincom_id text, entry_id text, live boolean, released_at timestamptz, created_at timestamptz default now());
      create table tally_post_rechecks (job_id uuid, fincom_id text, firm_id uuid, entry_id text, since timestamptz, next_at timestamptz, state text default 'open', words text, primary key (job_id, fincom_id));
      -- (the functions 247 writes again, from 200, 202, 219, 223 and 229: stand-ins here, their real chain in run_migration247_chain.py)
      create function tally_post_resend_owed(p_firm uuid, p_job uuid) returns table (job_id uuid, entry_id text, fincom_id text, check_id bigint, checked_bridge text, checked_device uuid) language sql as $$ select null::uuid, null::text, null::text, null::bigint, null::text, null::uuid where false $$;
      create function tally_post_recheck_enroll() returns integer language sql as $$ select 0 $$;
      create function tally_post_recheck_any() returns boolean language sql as $$ select false $$;
      create function tally_post_copy_resend(p_job uuid, p_id text) returns jsonb language sql as $$ select '{}'::jsonb $$;
      create function tally_post_copy_resend_many(p_job uuid, p_ids text[]) returns jsonb language sql as $$ select '{}'::jsonb $$;
      create function tally_post_person_resend(p_job uuid, p_id text, p_force boolean default false) returns jsonb language sql as $$ select '{}'::jsonb $$;
      insert into firms values ('%s', 'Demo'); insert into members values ('%s', '%s', 'Owner', 'owner', true), ('%s', '%s', 'Staff', 'staff', true);
      insert into tally_books (book_id, firm_id, client_id, company) values ('%s', '%s', 'c1', '%s'), ('%s', '%s', 'c1', '%s');""" % (F, O, F, U, F, BK, F, CO, BK2, F, CO2))
    db.sql("\n".join(fn111(n) for n in ("tally_post_register_rank", "tally_post_register_book", "tally_post_register_put")))
    # (111's Not in Tally: 247 writes it again, the same with a duplicate's close refused; a stand-in here before 247)
    db.sql("create function public.tally_post_register_release(p_fincom_id text, p_why text) returns jsonb language sql as $$ select '{}'::jsonb $$;")
    db.sql(open(M243).read()); db.sql(open(M244).read())
    # (201's tally_post_enqueue_core as written there: 247's guard takes only that one, or its own; its chain in the chain test)
    s201 = open(MIG("migration-201-post-register-async.sql")).read(); i201 = s201.index("create or replace function public.tally_post_enqueue_core(")
    db.sql("set check_function_bodies = off;\ncreate function tally_fincom_id(v jsonb) returns text language sql as $$ select v->>'id' $$;\n" + s201[i201:s201.index("end $function$;", i201) + 15])
    NOCHK = "set check_function_bodies = off;\n"   # (200's and 202's tables that 247's copies of them read are not on this stand)
    db.sql(NOCHK + open(M247).read()); db.sql(NOCHK + open(M247).read())
    ok(True, "243, 244, then 247 twice (idempotent)")
    cfg = {r["proname"]: r["cfg"] or "" for r in db.rows("select proname, array_to_string(proconfig, ',') cfg from pg_proc where proname in ('tally_post_register_resolve', 'tally_post_register_resolve_for', 'tally_post_register_resolve_all')")}
    ok(len(cfg) == 3 and all("lock_timeout=5s" in c for c in cfg.values()), "(M4) the three functions carry lock_timeout 5 s (%s)" % cfg)

    G1 = "already sent from this computer on 11-12-2026 (Tally id 99001), job 00000000-0000-0000-0000-000000000001"
    def xml_bank(fid, line, bank, cp="Demo Buyer"):
        return ("<VOUCHER VCHTYPE=\"Receipt\"><DATE>20261205</DATE><NARRATION>%s | TDSDesk:%s</NARRATION><PARTYLEDGERNAME>%s</PARTYLEDGERNAME>"
                "<ALLLEDGERENTRIES.LIST><LEDGERNAME>%s</LEDGERNAME><BANKALLOCATIONS.LIST><AMOUNT>-1</AMOUNT></BANKALLOCATIONS.LIST></ALLLEDGERENTRIES.LIST>"
                "<ALLLEDGERENTRIES.LIST><LEDGERNAME>%s</LEDGERNAME></ALLLEDGERENTRIES.LIST></VOUCHER>") % (line, fid, cp, bank, cp)
    def xml_doc(fid, no, party, vt="Sales"):
        return "<VOUCHER VCHTYPE=\"%s\"><DATE>20261205</DATE>%s<PARTYLEDGERNAME>%s</PARTYLEDGERNAME><NARRATION>TDSDesk:%s</NARRATION></VOUCHER>" % (vt, "<VOUCHERNUMBER>%s</VOUCHERNUMBER>" % no if no else "", party, fid)
    def reg(fid, state, amt, day="2026-12-05", kind="bank", vt="Receipt", no=None, xml=None, words="x", sub=None, co=CO, bk=BK, jst="done"):
        j = jid()
        if xml is not None:
            db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, payload) values ('%s', '%s', 'c1', '%s', '%s', %s::jsonb)"
                   % (j, F, co, jst, "'" + json.dumps({"vouchers": [{"id": fid, "xml": xml}]}).replace("'", "''") + "'"))
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, company, book_id, state, vch_type, vch_no, vch_date, amount, tally_words, source, sub_code, job_id, settled_at) values ('%s', 'c1', '%s', '%s', '%s', '%s', '%s', '%s', '%s', %s, '%s', %s, '%s', 'reply', %s, '%s', now())"
               % (F, fid, fid, kind, co, bk, state, vt, "'%s'" % no if no else "null", day, amt, words, "'%s'" % sub if sub else "null", j))
    def vch(fid, vno, day="2026-12-05", line="NEFT CR DEMO BUYER", deleted=False, party="Demo Bank", vt="Receipt", optional=False, cancelled=False, bk=BK):
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, vno, party, narration, cancelled, optional, fincom_id, deleted_at) values ('%s', '%s', 'g-%s', '%s', '%s', '%s', '%s', 'TDSDesk:%s | %s', %s, %s, '%s', %s)"
               % (bk, F, fid + vno, day, vt, vno, party, fid, line, cancelled, optional, fid, "now() - interval '6 days'" if deleted else "null"))
    L = "NEFT CR DEMO BUYER"
    # ---- closed: (b) the bank line, (a) the sales invoice
    reg("old1", "needs_review", 5546.13, sub="duplicate_guard", words=G1, xml=xml_bank("old1", L, "Demo Bank")); vch("old1", "3384", deleted=True, party="Demo Bank")
    reg("new1", "in_tally", 5546.13); vch("new1", "3403")
    reg("s10", "refused", 2360, kind="sales", vt="Sales", no="DEMO/0010", xml=xml_doc("s10", "DEMO/0010", "Demo Buyer")); reg("s10b", "in_tally", 2360, kind="sales", vt="Sales", no="DEMO/0010"); vch("s10b", "DEMO/0010", party="Demo Buyer", vt="Sales")
    # ---- H1: never closed
    reg("billA", "refused", 11800, kind="bill", vt="Purchase", xml=xml_doc("billA", None, "Demo Vendor A", "Purchase")); reg("billB", "in_tally", 11800, kind="bill", vt="Purchase"); vch("billB", "", party="Demo Vendor B", vt="Purchase")
    reg("jA", "refused", 5000, kind="journal", vt="Journal", xml=xml_doc("jA", None, "Rent", "Journal")); reg("jB", "in_tally", 5000, kind="journal", vt="Journal"); vch("jB", "", party="Rent", vt="Journal")
    reg("dc-tp-202611-c1-p2", "refused", 42000, day="2026-11-30", kind="voucher", vt="Payroll", xml=xml_doc("dc-tp-202611-c1-p2", None, "Salary Payable", "Payroll"))
    reg("dc-tp-202611-c1-p1", "in_tally", 42000, day="2026-11-30", kind="voucher", vt="Payroll"); vch("dc-tp-202611-c1-p1", "P1", day="2026-11-30", party="Salary Payable", vt="Payroll")
    reg("s11", "refused", 2470, kind="sales", vt="Sales", xml=xml_doc("s11", None, "Demo Buyer")); reg("s11b", "in_tally", 2470, kind="sales", vt="Sales", no="DEMO/0099"); vch("s11b", "DEMO/0099", party="Demo Buyer", vt="Sales")
    reg("s12", "refused", 2580, kind="sales", vt="Sales", no="DEMO/0012", xml=xml_doc("s12", "DEMO/0012", "Demo Buyer")); reg("s12b", "in_tally", 2580, kind="sales", vt="Sales", no="DEMO/0012"); vch("s12b", "DEMO/0012", party="Another Buyer", vt="Sales")
    reg("ob13", "needs_review", 3690, sub="duplicate_guard", words=G1, xml=xml_bank("ob13", L, "Demo Bank A")); vch("ob13", "4401", deleted=True, party="Demo Bank A")
    reg("tw13", "in_tally", 3690); vch("tw13", "4402", party="Demo Bank B")
    reg("np14", "refused", 3800); reg("tw14", "in_tally", 3800); vch("tw14", "4501")
    reg("two2", "refused", 700, xml=xml_bank("two2", L, "Demo Bank")); reg("tw2a", "in_tally", 700); vch("tw2a", "3501"); reg("tw2b", "in_tally", 700); vch("tw2b", "3502")
    reg("sh3a", "refused", 810, xml=xml_bank("sh3a", L, "Demo Bank")); reg("sh3b", "needs_review", 810, xml=xml_bank("sh3b", L, "Demo Bank")); reg("tw3", "in_tally", 810); vch("tw3", "3601")
    reg("near4", "refused", 920, xml=xml_bank("near4", L, "Demo Bank")); reg("tw4", "in_tally", 920.5); vch("tw4", "3701")
    reg("st15", "refused", 1500, day="2026-12-06", xml=xml_bank("st15", L, "Demo Bank")); reg("tw15", "in_tally", 1500, day="2026-12-06"); vch("tw15", "4601", day="2026-12-06")
    # ---- H3 and another book
    reg("optA", "needs_review", 777, xml=xml_bank("optA", L, "Demo Bank")); vch("optA", "5001", deleted=True); reg("optB", "in_tally", 777); vch("optB", "5002", optional=True)
    reg("ownOpt", "needs_review", 888, xml=xml_bank("ownOpt", L, "Demo Bank")); vch("ownOpt", "5101", optional=True)
    reg("bkA", "needs_review", 999, xml=xml_bank("bkA", L, "Demo Bank")); vch("bkA", "5201", deleted=True); reg("bkB", "in_tally", 999, co=CO2, bk=BK2); vch("bkB", "5202", bk=BK2)
    # ---- (b) own voucher live; (c) deleted, no twin
    reg("own8", "needs_review", 1360, sub="duplicate_guard", words=G1); vch("own8", "4101")
    reg("del9", "needs_review", 1470, sub="duplicate_guard", words=G1); vch("del9", "4201", deleted=True)
    # ---- H2: proven duplicates whose twin is then deleted, or cancelled
    reg("eA", "needs_review", 1234, xml=xml_bank("eA", L, "Demo Bank")); vch("eA", "5301", deleted=True); reg("eB", "in_tally", 1234); vch("eB", "5302")
    reg("cA", "needs_review", 1345, xml=xml_bank("cA", L, "Demo Bank")); vch("cA", "5401", deleted=True); reg("cB", "in_tally", 1345); vch("cB", "5402")
    # ---- (second review) a bank line re-addressed: its first copy (deleted in Tally) in another bank ledger than its latest send
    reg("ra1", "needs_review", 4710, sub="duplicate_guard", words=G1, xml=xml_bank("ra1", L, "Demo Bank")); vch("ra1", "4701", deleted=True, party="Old Bank")
    reg("tra1", "in_tally", 4710); vch("tra1", "4702")
    # ... or an earlier posting of it (another job carrying its FinCom id) addressed to another bank
    reg("ra2", "needs_review", 4820, sub="duplicate_guard", words=G1, xml=xml_bank("ra2", L, "Demo Bank")); reg("tra2", "in_tally", 4820); vch("tra2", "4802")
    jold = jid(); db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, status, payload, created_at) values ('%s', '%s', 'c1', '%s', 'done', %s::jsonb, now() - interval '2 days'); insert into tally_post_ids (firm_id, job_id, fincom_id, entry_id, live) values ('%s', '%s', 'ra2', 'ra2', false)"
           % (jold, F, CO, "'" + json.dumps({"vouchers": [{"id": "ra2", "xml": xml_bank("ra2", L, "Earlier Bank")}]}).replace("'", "''") + "'", F, jold))
    # (H-1 c) a proven duplicate whose posting is still live (waiting): not closed until it has finished
    reg("lv1", "refused", 4930, xml=xml_bank("lv1", L, "Demo Bank"), jst="waiting"); reg("tlv1", "in_tally", 4930); vch("tlv1", "4902")
    # ---- (check F1) a proven duplicate in a FAILED posting: never closed (a person's whole Retry would send it again)
    reg("fp1", "refused", 5040, xml=xml_bank("fp1", L, "Demo Bank"), jst="failed"); reg("tfp1", "in_tally", 5040); vch("tfp1", "5042")
    # ---- a person's close
    reg("p12", "refused", 2690, xml=xml_bank("p12", L, "Demo Bank")); reg("tw12", "in_tally", 2690); vch("tw12", "4301")
    db.sql("select tally_post_register_close(array['p12'], 'superseded', 'Deleted from FinCom''s list by Owner', false)", O)
    # the Day Book copies: read after every refusal above, but 06-Dec read a day ago (before st15 was refused)
    db.sql("""insert into tally_period_days (book_id, firm_id, day, done_at) select '%s', '%s', d::date, now() + interval '1 hour' from generate_series('2026-11-25'::date, '2026-12-10'::date, '1 day') d;
      update tally_period_days set done_at = now() - interval '1 day' where day = '2026-12-06';
      insert into tally_period_days (book_id, firm_id, day, done_at) values ('%s', '%s', '2026-12-05', now() + interval '1 hour');""" % (BK, F, BK2, F))
    before = {r["fincom_id"]: r["state"] for r in db.rows("select fincom_id, state from tally_post_register")}
    v = {r["fincom_id"]: r for r in db.rows("select * from tally_post_register_dup_verdicts('%s', 'c1')" % F)}
    V = lambda k: (v.get(k) or {}).get("verdict")
    ok(V("old1") == "duplicate" and v["old1"]["vch_no"] == "3403" and v["old1"]["own_ledger"] == v["old1"]["twin_ledger"] == "Demo Bank", "(b) the bank line again in Tally, the same line and bank ledger (its own, from the voucher it sent): duplicate of 3403 (%s)" % v.get("old1"))
    ok(V("s10") == "duplicate", "(a) the sales invoice: the same number, party, date and amount: duplicate")
    ok(V("billA") == "possible" and V("jA") == "possible" and V("dc-tp-202611-c1-p2") == "possible", "(H1) a purchase bill with no number, a journal, a payroll part: possible only, never closed (%s, %s, %s)" % (V("billA"), V("jA"), V("dc-tp-202611-c1-p2")))
    ok(V("s11") == "possible" and V("s12") == "possible", "(H1) a sales invoice with no number of its own, or another party in Tally: possible only (%s, %s)" % (V("s11"), V("s12")))
    ok(V("ob13") == "possible" and v["ob13"]["why"] == "other_ledger" and v["ob13"]["own_ledger"] == "Demo Bank A" and v["ob13"]["twin_ledger"] == "Demo Bank B", "a bank twin in another bank ledger: possible, both ledgers named (%s)" % v.get("ob13"))
    ok(V("np14") == "possible" and v["np14"]["why"] == "not_proven", "a bank entry with no voucher of its own (no payload): possible (%s)" % v.get("np14"))
    ok(V("two2") == "possible" and v["two2"]["why"] == "many" and V("sh3a") == "possible" and V("sh3b") == "possible", "two twins; one twin two entries point at: possible")
    ok(V("near4") == "possible" and v["near4"]["why"] == "near", "a near match (Rs 0.50 off): possible")
    ok(V("st15") == "possible" and v["st15"]["why"] == "stale", "(H2 freshness) the Day Book copy of the date read before the entry was last refused: possible, never closed (%s)" % v.get("st15"))
    ok(V("optA") in ("deleted", None) and V("ownOpt") != "in_tally", "(H3) a twin optional in Tally is no twin; its own voucher optional is not 'in Tally' (%s, %s)" % (V("optA"), V("ownOpt")))
    ok(V("bkA") == "deleted", "a twin in another Tally book is no twin (%s)" % V("bkA"))
    ok(V("own8") == "in_tally" and V("del9") == "deleted" and v["del9"]["deleted_vno"] == "4201", "(b) its own voucher live: in_tally; (c) deleted, no twin: deleted")
    ok("p12" not in v, "a record a person closed is not judged")
    ok(V("ra1") == "possible" and v["ra1"]["why"] == "readdressed" and v["ra1"]["first_ledger"] == "Old Bank" and v["ra1"]["own_ledger"] == "Demo Bank",
       "(second review) re-addressed: its first copy in Tally was in Old Bank, its latest send to Demo Bank: possible, both named, never proven (%s)" % v.get("ra1"))
    ok(V("ra2") == "possible" and v["ra2"]["why"] == "readdressed" and v["ra2"]["first_ledger"] == "Earlier Bank", "(second review) re-addressed by an earlier posting to another bank: possible (%s)" % v.get("ra2"))
    r = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    closed = sorted(x["fincom_id"] for x in db.rows("select fincom_id from tally_post_register where closed_as = 'duplicate'"))
    it1 = {x["fincom_id"]: x for x in r["items"]}
    ok(it1.get("fp1", {}).get("verdict") == "possible" and it1["fp1"].get("why") == "posting_not_done", "(F1) a proven duplicate in a failed posting: never closed, shown as possible (%s)" % it1.get("fp1"))
    db.sql("update tally_post_jobs set status = 'waiting' where id = (select job_id from tally_post_register where fincom_id = 'fp1')")
    db.sql("update tally_post_register set state = 'queued' where fincom_id = 'fp1'")
    ok(db.one("select state || '|' || coalesce(closed_at::text, '-') from tally_post_register where fincom_id = 'fp1'") == "queued|-", "(F1) its posting's whole Retry sends it as normal (it is not closed)")
    db.sql("update tally_post_register set state = 'refused' where fincom_id = 'fp1'")
    ok(closed == ["cA", "eA", "old1", "s10"] and r["settled"] == 1, "resolve: closed only the proven ones (%s), 1 marked In Tally; not lv1 (its posting still waiting)" % closed)
    db.sql("update tally_post_jobs set status = 'done' where id = (select job_id from tally_post_register where fincom_id = 'lv1')")
    json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(db.one("select closed_as from tally_post_register where fincom_id = 'lv1'") == "duplicate", "(H-1 c) once its posting finished: closed")
    g = db.rows("select closed_note, closed_twin_guid from tally_post_register where fincom_id = 'old1'")[0]
    ok(g["closed_note"].startswith("Duplicate — already in Tally as Receipt 3403 dated 05-Dec-2026. Closed by FinCom: the same bank line, bank ledger, date and amount") and g["closed_twin_guid"] == "g-new13403", "closed_note and the twin it rests on (%s)" % g)
    h = db.rows("select source, note from tally_post_register_history where fincom_id = 'old1'")
    ok(len(h) == 1 and h[0]["source"] == "fincom", "kept in the history, by FinCom")
    after = {x["fincom_id"]: x["state"] for x in db.rows("select fincom_id, state from tally_post_register")}
    ok({k: (before[k], after[k]) for k in after if before[k] != after[k]} == {"own8": ("needs_review", "in_tally")}, "no state changed but (b)'s; nothing queued or sent")
    ok(json.loads(db.one("select tally_post_register_resolve('c1')", U))["closed"] == 0, "a second call closes nothing more")
    # ---- H2: the twin deleted (eB), cancelled (cB) in Tally -> reopened, said
    db.sql("update tally_vouchers set deleted_at = now() where guid = 'g-eB5302'; update tally_vouchers set cancelled = true where guid = 'g-cB5402'")
    r = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    st = {x["fincom_id"]: x for x in db.rows("select fincom_id, coalesce(closed_at::text, '') closed_at from tally_post_register where fincom_id in ('eA', 'cA', 'old1')")}
    hh = db.rows("select note from tally_post_register_history where fincom_id = 'eA' and note like 'reopened by FinCom:%'")
    items = {x["fincom_id"]: x for x in r["items"]}
    ok(r["reopened"] == 2 and not st["eA"]["closed_at"] and not st["cA"]["closed_at"] and st["old1"]["closed_at"], "(H2) the twin deleted or cancelled in Tally: FinCom's close reopened (%s); the others kept" % r["reopened"])
    ok(db.one("select wait_person::text || '|' || coalesce(closed_twin_guid, '-') from tally_post_register where fincom_id = 'eA'") == "true|-", "(M-2) reopened by FinCom: it waits for a person (wait_person), the twin columns cleared")
    db.sql("update tally_vouchers set deleted_at = null where guid = 'g-eB5302'")
    json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(not db.one("select coalesce(closed_at::text, '') from tally_post_register where fincom_id = 'eA'") and {x["fincom_id"]: x for x in json.loads(db.one("select tally_post_register_resolve('c1')", U))["items"]}.get("eA", {}).get("why") == "reopened",
       "(M-3) its twin back in Tally: never closed again by FinCom, 'possible' only")
    # (M-3) a twin's row missing from FinCom's copy proves nothing: no reopen
    db.sql("delete from tally_vouchers where guid = 'g-tlv14902'")
    r_ = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(r_["reopened"] == 0 and db.one("select closed_as from tally_post_register where fincom_id = 'lv1'") == "duplicate", "(M-3) the twin's row missing from the copy: kept closed (no positive evidence)")
    # (M-3) the twin deleted, but the Day Book copy of its date read before the close: kept closed
    db.sql("update tally_vouchers set deleted_at = now() where guid = 'g-s10bDEMO/0010'; update tally_period_days set done_at = now() - interval '1 day' where book_id = '%s' and day = '2026-12-05'" % BK)
    r_ = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(r_["reopened"] == 0 and db.one("select closed_as from tally_post_register where fincom_id = 's10'") == "duplicate", "(M-3) the twin deleted but the copy of its date not read since the close: kept closed")
    db.sql("update tally_vouchers set deleted_at = null where guid = 'g-s10bDEMO/0010'; update tally_period_days set done_at = now() + interval '1 hour' where book_id = '%s' and day = '2026-12-05'" % BK)
    ok(hh and "Twin deleted in Tally — this entry is not in Tally" in hh[0]["note"] and items.get("eA", {}).get("verdict") == "twin_gone", "(H2) the history says 'Twin deleted in Tally — this entry is not in Tally'; the page is told (%s)" % items.get("eA"))
    db.sql("update tally_vouchers set optional = true where guid = 'g-new13403'")
    r = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(r["reopened"] == 1 and not db.one("select coalesce(closed_at::text, '') from tally_post_register where fincom_id = 'old1'"), "(H2, H3) the twin made optional in Tally: reopened too")
    db.sql("update tally_vouchers set optional = false where guid = 'g-new13403'")
    # (M-2) a record FinCom reopened: a change of state (a person's Post again) ends its wait
    db.sql("update tally_post_register set state = 'queued' where fincom_id = 'old1'")
    ok(db.one("select state || '|' || coalesce(wait_person::text, '-') from tally_post_register where fincom_id = 'old1'") == "queued|-", "(M-2) its next change of state (a person's Post again) ends wait_person")
    ok(db.one("select closed_note from tally_post_register where fincom_id = 'p12'").startswith("Deleted from FinCom"), "a person's close is never touched")
    # ---- (M2, second review H-1/H-2) a record closed as a duplicate: a system writer leaves its row as it is and carries on
    db.sql("update tally_post_register set state = 'queued' where fincom_id in ('s10', 'del9')")
    ok(db.one("select string_agg(fincom_id || ':' || state || ':' || coalesce(closed_as, '-'), ',' order by fincom_id) from tally_post_register where fincom_id in ('s10', 'del9')") == "del9:queued:-,s10:refused:duplicate",
       "(H-1) one UPDATE over a closed duplicate and an open record: the closed row left as it is (no error), the open one queued")
    db.sql("update tally_post_register set state = 'needs_review' where fincom_id = 'del9'")
    rel = json.loads(db.one("select tally_post_register_release('s10', 'not in the Day Book')", U))
    ok(rel.get("ok") is False and rel.get("closed") is True and db.one("select state from tally_post_register where fincom_id = 's10'") == "refused", "(M2) Not in Tally (release, a person's): refused in words, nothing changed (%s)" % rel.get("error", "")[:80])
    db.sql("update tally_post_register set state = 'queued' where fincom_id = 'p12'")
    ok(db.one("select state || '|' || coalesce(closed_at::text, '-') from tally_post_register where fincom_id = 'p12'") == "queued|-", "(M2) a superseded close (244's deleted entry posted afresh): queued as before, the close ended by 243")
    db.sql("update tally_post_register set state = 'in_tally' where fincom_id = 'cA'")
    db.sql("update tally_post_register set state = 'in_tally' where fincom_id = 'lv1'")
    ok(db.one("select state || '|' || coalesce(closed_at::text, '-') || '|' || coalesce(closed_twin_guid, '-') from tally_post_register where fincom_id = 'lv1'") == "in_tally|-|-", "(M2) found in Tally (in_tally): allowed, the close ends (243), the twin columns cleared")
    # ---- a person's reopen; strangers; resolve_all
    db.sql("select tally_post_register_close(array['s10'], null, 'not a duplicate after all', true)", O)
    ok(db.one("select coalesce(closed_twin_guid, '-') || '|' || coalesce(closed_twin_book::text, '-') from tally_post_register where fincom_id = 's10'") == "-|-", "(L-1) a person's Reopen (243) clears the twin columns")
    json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(not db.one("select coalesce(closed_at::text, '') from tally_post_register where fincom_id = 's10'"), "a person's reopen: never closed again by FinCom")
    try: db.one("select tally_post_register_resolve('c1')", X); ok(False, "a stranger refused")
    except Exception as e: ok("only a member" in str(e), "someone not of the firm: refused")
    try: db.sql("set fincom.role = 'authenticated'; select tally_post_register_resolve_all();"); ok(False, "resolve_all refused to a member")
    except Exception as e: ok("service role only" in str(e), "resolve_all: not for a signed-in member")
    # (M4) one client's error: reported, the run carries on
    db.sql("""insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, company, book_id, state, vch_type, vch_date, amount, source) values ('%s', 'cbad', 'bad1', 'bad1', 'bank', 'X', null, 'refused', 'Receipt', '2026-12-05', 1, 'reply');
      create or replace function public.tally_post_register_book(p_firm uuid, p_company text) returns uuid language plpgsql stable as $f$ begin if p_company = 'X' then raise exception 'demo failure'; end if;
        return (select b.book_id from tally_books b where b.firm_id = p_firm and lower(b.company) = lower(p_company) limit 1); end $f$;""" % F)
    r3 = json.loads(db.one("select tally_post_register_resolve_all()"))
    ok(r3["ok"] is True and r3["clients"] >= 1 and [e["client"] for e in r3["errors"]] == ["cbad"] and "demo failure" in r3["errors"][0]["error"], "(M4) resolve_all: one client's error reported, the others resolved (%s)" % {k: r3[k] for k in ("clients", "errors")})
    db.sql("drop function tally_post_register_resolve(text); create function tally_post_register_resolve(a text, b text) returns jsonb language sql as $$ select '{}'::jsonb $$;")
    try: db.sql(NOCHK + open(M247).read()); ok(False, "the signature guard stops 247")
    except Exception as e: ok("another function named tally_post_register_resolve exists" in str(e), "another tally_post_register_resolve signature: 247 stops, nothing changed")
    # (the 243 hole) 247 writes 201's tally_post_enqueue_core again only over 201's own (or its own): a later change to it stops 247
    db.sql("create or replace function public.tally_post_enqueue_core(p_id uuid, p_client text, p_payload jsonb, p_device uuid, p_target text) returns jsonb language plpgsql as $f$ begin return '{}'::jsonb; end $f$;")
    try: db.sql(NOCHK + open(M247).read()); ok(False, "the enqueue_core guard stops 247")
    except Exception as e: ok("tally_post_enqueue_core is not migration 201's" in str(e), "a later change to tally_post_enqueue_core: 247 stops, nothing changed")
finally:
    db.stop()
print("FAILED %d" % len(fails) if fails else "all passed")
raise SystemExit(1 if fails else 0)
