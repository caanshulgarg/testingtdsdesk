"""python3 run_migration300.py - migration 300 (next-ml-next-1229): the nightly job's ledger groups and bank accounts on a
throwaway PostgreSQL (pg_stand; nothing of a real database is touched). Without 257's ml_client_heads it stops with nothing
changed; after it, twice (idempotent): ml_client_ledger_groups gives each live ledger of the client's own books with its
parent and the groups above it (a deleted or merged ledger, another firm's or a deleted client's: none);
ml_client_bank_accounts the client's accounts (another client's: none); execute for ml_worker and service_role only;
SECURITY DEFINER, search_path public, pg_temp; the sources' md5s are the ones its guard names; another function of either
name stops it, nothing changed. Made-up firm, client and ledgers."""
import sys, os, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M300 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-300-ml-ledger-groups.sql")
F, G = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
B1, B2, B3 = "aaaaaaaa-0000-0000-0000-000000000001", "aaaaaaaa-0000-0000-0000-000000000002", "aaaaaaaa-0000-0000-0000-000000000003"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
def raises(sql, w):
    try: db.sql(sql); ok(False, w)
    except RuntimeError as e: ok("migration 300" in str(e) and "Nothing was changed" in str(e), w)
db = pg_stand.start(int(os.environ.get("PG300_PORT") or 55800))
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'ml_worker') then create role ml_worker; end if;
                if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      alter table tally_ledgers add column if not exists deleted_at timestamptz;
      create table clients (id text, firm_id uuid, data jsonb, deleted boolean default false);
      insert into clients values ('c1', '%(F)s', '{"bankAccounts": [{"id": "ba1", "ledger": "HDFC Bank 7032", "last4": "7032"}, {"id": "ba2", "bank": "ICICI"}, "junk", {"ledger": "no id"}]}', false),
                                 ('c2', '%(F)s', '{"bankAccounts": [{"id": "ba9", "ledger": "Other Client Bank"}]}', false),
                                 ('cx', '%(G)s', '{"bankAccounts": {"not": "a list"}}', true);
      insert into tally_books (book_id, firm_id, client_id, from_date) values ('%(B1)s', '%(F)s', 'c1', '2025-04-01'), ('%(B2)s', '%(F)s', 'c2', '2025-04-01'), ('%(B3)s', '%(G)s', 'cx', '2025-04-01');
      insert into tally_ledgers (book_id, firm_id, name, parent, chain, primary_group, merged_into, deleted_at) values
        ('%(B1)s', '%(F)s', 'HDFC Bank 7032', 'Bank Accounts', '{Bank Accounts,Current Assets}', 'Current Assets', '', null),
        ('%(B1)s', '%(F)s', 'HDFC OD', 'Bank OD A/c', '{Bank OD A/c,Loans (Liability)}', 'Loans (Liability)', null, null),
        ('%(B1)s', '%(F)s', 'Cash', 'Cash-in-Hand', null, 'Current Assets', '', null),
        ('%(B1)s', '%(F)s', 'Rent', 'Indirect Expenses', '{Indirect Expenses}', 'Indirect Expenses', '', null),
        ('%(B1)s', '%(F)s', 'My Banks', 'My Banks', '{}', null, '', null),
        ('%(B1)s', '%(F)s', 'Old Bank', 'Bank Accounts', '{Bank Accounts}', 'Current Assets', '', now()),
        ('%(B1)s', '%(F)s', 'Merged Bank', 'Bank Accounts', '{Bank Accounts}', 'Current Assets', 'HDFC Bank 7032', null),
        ('%(B2)s', '%(F)s', 'Other Client Bank', 'Bank Accounts', '{Bank Accounts}', 'Current Assets', '', null),
        ('%(B3)s', '%(G)s', 'Deleted Client Bank', 'Bank Accounts', '{Bank Accounts}', 'Current Assets', '', null);""" % globals())
    raises(open(M300).read(), "before 257 (no ml_client_heads): stops, nothing changed")
    ok(db.one("select count(*) from pg_proc where proname in ('ml_client_ledger_groups', 'ml_client_bank_accounts')") == "0", "   no function made")
    db.sql("create function public.ml_client_heads(p_firm uuid, p_client text) returns table (ledger text, head text, parking boolean) language sql as $$ select null::text, null::text, false $$")
    db.sql(open(M300).read()); db.sql(open(M300).read())
    ok(True, "300 twice (idempotent)")
    g = {r["ledger"]: (r["parent"], r["groups"], r["primary_group"]) for r in db.rows("select * from ml_client_ledger_groups('%s', 'c1')" % F)}
    ok(g == {"HDFC Bank 7032": ("Bank Accounts", "Bank Accounts|Bank Accounts|Current Assets|Current Assets", "Current Assets"), "HDFC OD": ("Bank OD A/c", "Bank OD A/c|Bank OD A/c|Loans (Liability)|Loans (Liability)", "Loans (Liability)"),
             "Cash": ("Cash-in-Hand", "Cash-in-Hand|Current Assets", "Current Assets"), "Rent": ("Indirect Expenses", "Indirect Expenses|Indirect Expenses|Indirect Expenses", "Indirect Expenses"),
             "My Banks": ("My Banks", "My Banks", "")},
       "ledger groups: the client's live ledgers with parent and groups (no deleted or merged one, no other client's): %s" % sorted(g))
    ok(db.rows("select * from ml_client_ledger_groups('%s', 'cx')" % G) == [] and db.rows("select * from ml_client_ledger_groups('%s', 'c2')" % G) == [], "   a deleted client's, or another firm asking: none")
    a = [(r["account_id"], r["ledger"], r["last4"]) for r in db.rows("select * from ml_client_bank_accounts('%s', 'c1') order by 1" % F)]
    ok(a == [("ba1", "HDFC Bank 7032", "7032"), ("ba2", "", "")], "bank accounts: id, ledger, last 4 (a non-object or no id skipped): %s" % a)
    ok(db.rows("select * from ml_client_bank_accounts('%s', 'cx')" % G) == [] and db.rows("select * from ml_client_bank_accounts('%s', 'c1')" % G) == [], "   a deleted client's (data not a list), or another firm asking: none")
    for fn in ("ml_client_ledger_groups(uuid,text)", "ml_client_bank_accounts(uuid,text)"):
        pr = {r: db.one("select has_function_privilege('%s', '%s', 'execute')" % (r, fn)) for r in ("ml_worker", "service_role", "anon", "authenticated", "public")}
        ok(pr == {"ml_worker": "t", "service_role": "t", "anon": "f", "authenticated": "f", "public": "f"}, "%s: execute for ml_worker and service_role only %s" % (fn, pr))
        ok(db.one("select prosecdef from pg_proc where oid = '%s'::regprocedure" % fn) == "t" and db.one("select array_to_string(proconfig, ',') from pg_proc where oid = '%s'::regprocedure" % fn) == "search_path=public, pg_temp",
           "   SECURITY DEFINER, search_path public, pg_temp")
    want = re.findall(r"f\.m not in \('([0-9a-f]{32})', '([0-9a-f]{32})'\)", open(M300).read())[0]
    have = (db.one("select md5(prosrc) from pg_proc where proname = 'ml_client_ledger_groups'"), db.one("select md5(prosrc) from pg_proc where proname = 'ml_client_bank_accounts'"))
    ok(tuple(want) == have, "the guard names the sources' md5s %s" % (have,))
    db.sql("comment on function public.ml_client_ledger_groups(uuid, text) is null; comment on function public.ml_client_bank_accounts(uuid, text) is null")
    db.sql(open(M300).read()); ok(True, "   so it runs again with the comments gone (the md5 alone)")
    db.sql("create or replace function public.ml_client_bank_accounts(p_firm uuid, p_client text) returns table (account_id text, ledger text, last4 text) language sql as $$ select 'x', 'y', 'z' $$;"
           " comment on function public.ml_client_bank_accounts(uuid, text) is 'a body of someone else''s (migration 300)'")
    raises(open(M300).read(), "another ml_client_bank_accounts stops it (even with this migration's words in its comment), nothing changed")
    ok(db.one("select ledger from ml_client_bank_accounts('%s', 'c1')" % F) == "y", "   that function left as it was")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
