"""python3 run_migration247.py - migration 247 (next-problem-table): what FinCom proves of the posting register by itself,
on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). Made-up firm, client, entries and vouchers.
  - 243, 244 and 247, then 247 again (idempotent);
  - (a) a refused / in-review record whose twin (same client, kind, type, book, date and amount; the same bank line) is in
    Tally and live: closed as 'duplicate' with "Duplicate — already in Tally as Receipt 3403 dated 05-Dec-2026", kept in
    the history; a second call changes nothing;
  - strict: a bank twin in another bank / card ledger, or whose own ledger is not known -> 'possible' (both ledgers named);
    two twins in Tally -> 'possible'; one voucher two open records point at -> both 'possible'; the amount or the
    date off -> 'possible' (a near match), never closed; another bank line -> not a twin; a twin deleted in Tally -> not a twin;
  - (b) its own voucher live in Tally (by FinCom id): In Tally from the Day Book, Tally's number;
  - (c) its own voucher deleted in Tally and no twin: 'deleted', left open, its state unchanged, never queued or sent;
  - a person's close stands; a stranger is refused; resolve_all is the service role's; another signature stops 247."""
import sys, os, re, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pg_stand
MIG = lambda n: os.path.join(HERE, "..", "server", "tally-cloud", n)
M111, M243, M244, M247 = MIG("migration-111-post-register.sql"), MIG("migration-243-post-register-close.sql"), MIG("migration-244-post-register-claim.sql"), MIG("migration-247-post-register-resolve.sql")
F, O, U, X = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333", "44444444-4444-4444-4444-444444444444"
BK = "55555555-5555-5555-5555-555555555555"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
# migration 111's helpers that 247 calls (rank, book, put), as written there
t111 = open(M111).read()
def fn111(name):
    m = re.search(r"create or replace function public\.%s\(.*?\n\$fn\$;" % re.escape(name), t111, re.S)
    if not m: raise SystemExit("migration 111 has no " + name)
    return m.group(0)
db = pg_stand.start(int(os.environ.get("PG247_PORT") or 55747))
try:
    db.sql("""create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('fincom.role', true), '') $$;
      do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists fincom_id text;
      create table tally_companies (firm_id uuid, company text, book_id uuid, last_seen timestamptz);
      create table tally_post_register (id bigserial primary key, firm_id uuid, client_id text, fincom_id text, entry_id text, kind text, company text, book_id uuid, state text not null check (state in ('queued','sent','in_tally','refused','needs_review','released')),
        master_id text, id_inferred boolean default false, vch_type text, vch_no text, vch_date date, amount numeric, tally_words text, job_id uuid, source text, changed_by uuid, changed_at timestamptz default now(),
        queued_by uuid, queued_at timestamptz, sent_at timestamptz, settled_at timestamptz, sub_code text, unique (firm_id, fincom_id));
      create table tally_post_register_history (id bigserial, register_id bigint, firm_id uuid, fincom_id text, by_user uuid, source text, from_state text, to_state text, job_id uuid, master_id text, id_inferred boolean, words text, note text, at timestamptz default now());
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      insert into firms values ('%s', 'Demo'); insert into members values ('%s', '%s', 'Owner', 'owner', true), ('%s', '%s', 'Staff', 'staff', true);
      insert into tally_books (book_id, firm_id, client_id, company) values ('%s', '%s', 'c1', 'Contour Demo Pvt Ltd');""" % (F, O, F, U, F, BK, F))
    db.sql("\n".join(fn111(n) for n in ("tally_post_register_rank", "tally_post_register_book", "tally_post_register_put")))
    db.sql(open(M243).read()); db.sql(open(M244).read())
    db.sql(open(M247).read()); db.sql(open(M247).read())
    ok(True, "243, 244, then 247 twice (idempotent)")
    CO = "Contour Demo Pvt Ltd"
    def reg(fid, state, amt, day="2026-12-05", kind="bank", vt="Receipt", no=None, sub=None, words="x"):
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, company, book_id, state, vch_type, vch_no, vch_date, amount, tally_words, source, sub_code) values ('%s', 'c1', '%s', '%s', '%s', '%s', '%s', '%s', '%s', %s, '%s', %s, '%s', 'reply', %s)"
               % (F, fid, fid, kind, CO, BK, state, vt, "'%s'" % no if no else "null", day, amt, words, "'%s'" % sub if sub else "null"))
    def vch(fid, vno, amt_day="2026-12-05", line="NEFT CR DEMO BUYER", deleted=False, party="Demo Bank", vt="Receipt"):
        db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, vtype, vno, party, narration, cancelled, fincom_id, deleted_at) values ('%s', '%s', 'g-%s', '%s', '%s', '%s', '%s', 'TDSDesk:%s | %s', false, '%s', %s)"
               % (BK, F, fid + vno, amt_day, vt, vno, party, fid, line, fid, "now() - interval '6 days'" if deleted else "null"))
    # (a) the shape seen on staging, made up: the first copy posted and deleted in Tally, sent again and refused by the guard; the copy
    # uploaded again in Tally
    G1 = "already sent from this computer on 11-12-2026 (Tally id 99001), job 00000000-0000-0000-0000-000000000001"
    reg("old1", "needs_review", 5546.13, sub="duplicate_guard", words=G1); vch("old1", "3384", deleted=True)
    reg("new1", "in_tally", 5546.13); vch("new1", "3403")
    # strict: two twins
    reg("old2", "refused", 700); reg("tw2a", "in_tally", 700); vch("tw2a", "3501"); reg("tw2b", "in_tally", 700); vch("tw2b", "3502")
    # one voucher, two open records
    reg("old3a", "refused", 810); reg("old3b", "needs_review", 810); reg("tw3", "in_tally", 810); vch("tw3", "3601")
    # near: the amount off by 0.50 the same day; the same amount two days later
    reg("old4", "refused", 920); reg("tw4", "in_tally", 920.5); vch("tw4", "3701")
    reg("old5", "refused", 1030, day="2026-12-01"); reg("tw5", "in_tally", 1030, day="2026-12-03"); vch("tw5", "3801", amt_day="2026-12-03")
    # another bank line: not a twin (and no near match either)
    reg("old6", "refused", 1140); vch("old6", "3900", line="NEFT CR DEMO BUYER A", deleted=True); reg("tw6", "in_tally", 1140); vch("tw6", "3901", line="NEFT CR DEMO BUYER B")
    # a twin whose voucher was deleted in Tally: not a twin
    reg("old7", "refused", 1250); reg("tw7", "in_tally", 1250); vch("tw7", "4001", deleted=True)
    # (b) its own voucher live
    reg("own8", "needs_review", 1360, sub="duplicate_guard", words=G1); vch("own8", "4101")
    # (c) deleted in Tally, no twin
    reg("del9", "needs_review", 1470, sub="duplicate_guard", words=G1); vch("del9", "4201", deleted=True)
    # a sales invoice: the same number, party, date and amount in Tally -> duplicate; another number -> not a twin
    reg("s10", "refused", 2360, kind="sales", vt="Sales", no="DEMO/0010"); reg("s10b", "in_tally", 2360, kind="sales", vt="Sales", no="DEMO/0010"); vch("s10b", "DEMO/0010", party="Demo Buyer", vt="Sales")
    reg("s11", "refused", 2470, kind="sales", vt="Sales", no="DEMO/0011"); reg("s11b", "in_tally", 2470, kind="sales", vt="Sales", no="DEMO/0099"); vch("s11b", "DEMO/0099", party="Demo Buyer", vt="Sales")
    # (the owner's rule) a bank twin in ANOTHER bank ledger, the same line, date and amount: possible, naming both ledgers;
    # a bank record whose own voucher FinCom never saw (its ledger unknown): possible
    reg("old13", "needs_review", 3690, sub="duplicate_guard", words=G1); vch("old13", "4401", deleted=True, party="Demo Bank A")
    reg("tw13", "in_tally", 3690); vch("tw13", "4402", party="Demo Bank B")
    reg("old14", "refused", 3800); reg("tw14", "in_tally", 3800); vch("tw14", "4501")
    # a person's close stands
    reg("p12", "refused", 2580); reg("tw12", "in_tally", 2580); vch("tw12", "4301")
    db.sql("select tally_post_register_close(array['p12'], 'superseded', 'Deleted from FinCom''s list by Owner', false)", O)
    before = {r["fincom_id"]: r["state"] for r in db.rows("select fincom_id, state from tally_post_register")}
    v = {r["fincom_id"]: r for r in db.rows("select * from tally_post_register_dup_verdicts('%s', 'c1')" % F)}
    ok(v["old1"]["verdict"] == "duplicate" and v["old1"]["vch_no"] == "3403" and v["old1"]["match_fincom_id"] == "new1", "(a) the copy deleted in Tally whose bank line is in Tally again: duplicate of Receipt 3403 (%s)" % v.get("old1"))
    ok(v["old2"]["verdict"] == "possible" and v["old2"]["n"] == "2", "two twins in Tally: possible, 2 (%s)" % v.get("old2"))
    ok(v["old3a"]["verdict"] == "possible" and v["old3b"]["verdict"] == "possible", "one voucher, two open records: both possible")
    ok(v["old4"]["verdict"] == "possible" and v["old5"]["verdict"] == "possible", "the amount 0.50 off, or the date 2 days off: possible, never a duplicate")
    ok(v["old6"]["verdict"] == "deleted" and v["old7"].get("verdict") is None if "old7" in v else v["old6"]["verdict"] == "deleted", "another bank line: no twin (its own copy deleted: 'deleted'); a twin deleted in Tally: no twin (%s, %s)" % (v.get("old6"), v.get("old7")))
    ok(v["own8"]["verdict"] == "in_tally" and v["own8"]["vch_no"] == "4101", "(b) its own voucher live in Tally: in_tally, 4101")
    ok(v["del9"]["verdict"] == "deleted" and v["del9"]["deleted_vno"] == "4201", "(c) deleted in Tally, no twin: deleted (4201)")
    ok(v["s10"]["verdict"] == "duplicate" and "s11" not in v, "a sales invoice: the same number in Tally is a duplicate; another number is not a twin")
    ok("p12" not in v, "a record a person closed is not judged")
    ok(v["old13"]["verdict"] == "possible" and v["old13"]["own_ledger"] == "Demo Bank A" and v["old13"]["twin_ledger"] == "Demo Bank B" and v["old13"]["vch_no"] == "4402",
       "a bank twin in another bank ledger: possible, never closed, both ledgers named (%s)" % v.get("old13"))
    ok(v["old14"]["verdict"] == "possible", "a bank twin when the entry's own ledger is not known: possible (%s)" % v.get("old14"))
    ok(v["old1"]["own_ledger"] == v["old1"]["twin_ledger"] == "Demo Bank", "the duplicate: the same bank ledger on both")
    r = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(r["closed"] == 2 and r["settled"] == 1, "resolve (a member): 2 closed as duplicates, 1 marked In Tally (%s)" % {k: r[k] for k in ("closed", "settled")})
    items = {x["fincom_id"]: x["verdict"] for x in r["items"]}
    ok(items.get("del9") == "deleted" and items.get("old2") == "possible" and items.get("old4") == "possible" and items.get("old13") == "possible", "the page is told the possible and deleted ones (%s)" % items)
    g = db.rows("select state, closed_as, closed_note from tally_post_register where fincom_id = 'old1'")[0]
    ok(g["closed_as"] == "duplicate" and g["closed_note"].startswith("Duplicate — already in Tally as Receipt 3403 dated 05-Dec-2026") and g["state"] == "needs_review",
       "closed_note: %s" % g["closed_note"][:90])
    h = db.rows("select source, note, by_user from tally_post_register_history where fincom_id = 'old1'")
    ok(len(h) == 1 and h[0]["source"] == "fincom" and h[0]["note"].startswith("closed as duplicate: Duplicate"), "kept in the history, by FinCom (%s)" % h)
    g = db.rows("select state, vch_no, source from tally_post_register where fincom_id = 'own8'")[0]
    ok(g == {"state": "in_tally", "vch_no": "4101", "source": "daybook"} or (g["state"] == "in_tally" and g["source"] == "daybook"), "(b) In Tally from the Day Book (%s)" % g)
    after = {r["fincom_id"]: r["state"] for r in db.rows("select fincom_id, state from tally_post_register")}
    moved = {k: (before[k], after[k]) for k in after if before[k] != after[k]}
    ok(moved == {"own8": ("needs_review", "in_tally")}, "no state changed but (b)'s; nothing queued or sent, the deleted one untouched (%s)" % moved)
    ok(db.one("select count(*) from tally_post_register where state in ('queued', 'sent')") == "0", "nothing queued or sent: FinCom never posts again by itself")
    ok(db.one("select coalesce(closed_at::text, '-') from tally_post_register where fincom_id = 'del9'") == "-", "(c) the deleted one stays open (Post again is a person's)")
    r2 = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok(r2["closed"] == 0 and r2["settled"] == 0, "a second call changes nothing (%s)" % {k: r2[k] for k in ("closed", "settled")})
    ok(db.one("select closed_note from tally_post_register where fincom_id = 'p12'").startswith("Deleted from FinCom"), "a person's close stands")
    db.sql("select tally_post_register_close(array['old1'], null, 'not a duplicate after all', true)", O)
    ok(db.one("select coalesce(closed_at::text, '-') from tally_post_register where fincom_id = 'old1'") == "-", "Reopen (243) works on a record FinCom closed")
    try: db.one("select tally_post_register_resolve('c1')", X); ok(False, "a stranger refused")
    except Exception as e: ok("only a member" in str(e), "someone not of the firm: refused")
    try: db.sql("set fincom.role = 'authenticated'; select tally_post_register_resolve_all();"); ok(False, "resolve_all refused to a member")
    except Exception as e: ok("service role only" in str(e), "resolve_all: not for a signed-in member")
    r3 = json.loads(db.one("select tally_post_register_resolve_all()"))
    ok(r3["ok"] is True and r3["closed"] == 0 and db.one("select coalesce(closed_at::text, '-') from tally_post_register where fincom_id = 'old1'") == "-",
       "resolve_all (service role): a record a person reopened is never closed again by FinCom (%s)" % r3)
    r4 = json.loads(db.one("select tally_post_register_resolve('c1')", U))
    ok({x["fincom_id"]: x["verdict"] for x in r4["items"]}.get("old1") == "possible", "it is shown as a possible duplicate instead")
    db.sql("drop function tally_post_register_resolve(text); create function tally_post_register_resolve(a text, b text) returns jsonb language sql as $$ select '{}'::jsonb $$;")
    try: db.sql(open(M247).read()); ok(False, "the signature guard stops 247")
    except Exception as e: ok("another function named tally_post_register_resolve exists" in str(e), "another tally_post_register_resolve signature: 247 stops, nothing changed")
finally:
    db.stop()
print("FAILED %d" % len(fails) if fails else "all passed")
raise SystemExit(1 if fails else 0)
