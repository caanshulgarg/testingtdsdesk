"""python3 run_migration254.py - migration-254-stock-positions (19-Dec-2026, with FinCom Bridge 2.5.36; the owner's decision of
19-Dec-2026: "Approved, read stock positions too"). On a throwaway PostgreSQL (pg_stand, port 31254; never a real database).
Made-up firm, books and items only. Checks:
  0. the file: one transaction (lock_timeout 10 s), one new table, one new function, names no real database; runs twice;
     explicit grants: the table service_role reads and writes, authenticated reads (its firm's rows only), anon nothing;
     the function service_role only.
  1. a day's read in parts: part 0 starts it (the day's rows replaced), later parts add; each item once by its GUID; the
     figures as sent (a negative value kept); a row that is not one skipped and counted; more than 2,000 rows, a day out of
     range, another firm's book: refused; one month kept (rows 32 days older let go at the next day's part 0).
  2. row security: a member reads the firm's rows only; anon reads nothing; a member cannot write."""
import os, re, sys, json, hashlib, subprocess, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
SQLDIR = os.path.join(HERE, "..", "server", "tally-cloud")
M = os.path.join(SQLDIR, "migration-254-stock-positions.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def q(s): return "'" + str(s).replace("'", "''") + "'"
F, F2 = "99999999-9999-9999-9999-999999999254", "88888888-8888-8888-8888-888888888254"
B, B2 = "819d4a59-4cee-4bf7-8f8c-000000000254", "819d4a59-4cee-4bf7-8f8c-000000000255"
U, U2 = "11111111-1111-1111-1111-111111111254", "22222222-2222-2222-2222-222222222254"

text = open(M).read()
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "0. one transaction, lock_timeout 10 s")
ok(not re.search(r"\b(drop|truncate)\b", code) and sorted(re.findall(r"\balter\s+table\b[^;]*;", code)) == ["alter table public.tally_stock_positions enable row level security;", "alter table public.tally_stock_positions_on enable row level security;"], "0. nothing dropped; the only table changes are the new tables' row security")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://", low), "0. names no real database")
ok(re.findall(r"create table if not exists public\.(\w+)", text) == ["tally_stock_positions", "tally_stock_positions_on"] and sorted(set(re.findall(r"create or replace function public\.(\w+)\s*\(", text))) == ["tally_stock_positions_put"], "0. one new table, one new function")

db = pg_stand.start(int(os.environ.get("PG254_PORT") or 31254))
def psql_text(sql):
    return subprocess.run(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-f", "-"], input=sql, capture_output=True, text=True)
def put(book, day, part, rows, firm=F, role=None):
    pre = ("set fincom.role = %s;\n" % q(role)) if role else ""
    try: return json.loads(db.one(pre + "select tally_stock_positions_put(%s, %s, %s, %s, %s::jsonb)::text" % (q(firm), q(book), q(day), part, q(json.dumps(rows)))))
    except RuntimeError as e: return {"_error": str(e)[-300:]}
def rows(book, day): return db.rows("select item_guid, master_id::text, name, unit, qty::text, value::text, godown from tally_stock_positions where book_id = %s and as_of = %s order by item_guid" % (q(book), q(day)))
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('fincom.role', true), ''), 'service_role') $$;
      insert into firms values (%(F)s, 'Firm'), (%(F2)s, 'Other firm') on conflict do nothing;
      insert into members (user_id, firm_id, role, active) values (%(U)s, %(F)s, 'staff', true), (%(U2)s, %(F2)s, 'owner', true);
      create table if not exists tally_devices (id uuid primary key, firm_id uuid);
      insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%(B)s, %(F)s, 'c1', 'ZZ STOCK CO', '2026-04-01'), (%(B2)s, %(F2)s, 'c9', 'ZZ OTHER CO', '2026-04-01');
      grant usage on schema public, auth to authenticated, anon, service_role; grant select on members to authenticated;""" % {"F": q(F), "F2": q(F2), "B": q(B), "B2": q(B2), "U": q(U), "U2": q(U2)})
    for i in (1, 2):
        r = psql_text(text)
        ok(r.returncode == 0, "254 runs (%s time): %s" % ("first" if i == 1 else "second", r.stderr[-300:]))
    print("== 0. grants")
    priv = lambda rl, p: db.one("select has_table_privilege(%s, 'public.tally_stock_positions', %s)" % (q(rl), q(p))) in ("t", "true")
    ok(not any(priv("anon", p) for p in ("select", "insert", "update", "delete")), "0. anon: nothing")
    ok(priv("authenticated", "select") and not any(priv("authenticated", p) for p in ("insert", "update", "delete")), "0. authenticated: select only")
    ok(all(priv("service_role", p) for p in ("select", "insert", "update", "delete")), "0. service_role: reads and writes")
    sig = "tally_stock_positions_put(uuid,uuid,date,integer,jsonb)"
    ex = lambda rl: db.one("select has_function_privilege(%s, %s, 'execute')" % (q(rl), q(sig))) in ("t", "true")
    ok(ex("service_role") and not ex("authenticated") and not ex("anon"), "0. the function: service_role only")

    pon = lambda rl, p: db.one("select has_table_privilege(%s, 'public.tally_stock_positions_on', %s)" % (q(rl), q(p))) in ("t", "true")
    ok(not any(pon(rl, p) for rl in ("anon", "authenticated") for p in ("select", "insert", "update", "delete")) and all(pon("service_role", p) for p in ("select", "insert", "delete"))
       and db.one("select count(*) from tally_stock_positions_on") == "0", "0. the switch: service_role only, no row (off for every computer)")
    print("== 1. a day's read")
    a = put(B, "2026-12-19", 0, [["si-1", 41, "ZZ Rice & Dal 5 kg", "Bag", "1250.00", "-312500.00"], ["si-2", 77, "ZZ Oil 1 L", "Btl", "-4.00", "520.00"]])
    b = put(B, "2026-12-19", 1, [["si-3", 78, "ZZ Empty", "Nos", "0", "0"], ["si-2", 77, "ZZ Oil 1 L", "Btl", "-5.00", "650.00"], ["", 1, "no guid", "", "1", "1"], ["si-9", 9, "ZZ Bad", "", "x", "1"]])
    R = rows(B, "2026-12-19")
    ok(a.get("kept") == 2 and b.get("kept") == 2 and b.get("skipped") == 2, "1. parts kept, bad rows skipped and counted (%s %s)" % (a, b))
    ok([x["item_guid"] for x in R] == ["si-1", "si-2", "si-3"] and R[0]["qty"] == "1250.0000" and R[0]["value"] == "-312500.00" and R[1]["qty"] == "-5.0000" and R[0]["godown"] == "" and R[0]["name"] == "ZZ Rice & Dal 5 kg", "1. each item once, as sent (%s)" % R)
    c = put(B, "2026-12-19", 0, [["si-1", 41, "ZZ Rice & Dal 5 kg", "Bag", "1000", "-250000"]])
    ok(c.get("ok") is True and [x["item_guid"] for x in rows(B, "2026-12-19")] == ["si-1"], "1. a new part 0 the same day replaces that day's read")
    ok("not a part" in str(put(B, "2026-12-19", 1, [["g", 1, "n", "", "1", "1"]] * 2001).get("error")), "1. more than 2,000 rows: refused")
    ok("not a day" in str(put(B, "2099-01-01", 0, []).get("error")) and "not a day" in str(put(B, "1999-01-01", 0, []).get("error")), "1. a day out of range: refused")
    ok(put(B2, "2026-12-19", 0, []).get("error") == "no such book in this firm", "1. another firm's book: refused")
    ok("not allowed" in str(put(B, "2026-12-19", 0, [], role="authenticated")), "1. a signed-in person cannot call it")
    put(B, "2026-11-10", 0, [["si-1", 41, "ZZ Rice", "Bag", "1", "1"]]); put(B, "2026-11-20", 0, [["si-1", 41, "ZZ Rice", "Bag", "1", "1"]])
    put(B, "2026-12-20", 0, [["si-1", 41, "ZZ Rice", "Bag", "1", "1"]])
    days = [x["d"] for x in db.rows("select distinct as_of::text d from tally_stock_positions where book_id = %s order by 1" % q(B))]
    ok(days == ["2026-11-20", "2026-12-19", "2026-12-20"], "1. one month kept: 32 days older let go (%s)" % days)

    print("== 2. row security")
    put(B2, "2026-12-19", 0, [], firm=F2); db.sql("reset role; select tally_stock_positions_put(%s, %s, '2026-12-19', 0, '[[\"so-1\", 5, \"ZZ Other\", \"Nos\", \"1\", \"1\"]]'::jsonb);" % (q(F2), q(B2)))
    sel = lambda uid: db.rows("set role authenticated; set fincom.uid = %s; select distinct book_id::text b from public.tally_stock_positions;" % q(uid))
    ok([x["b"] for x in sel(U)] == [B] and [x["b"] for x in sel(U2)] == [B2], "2. a member reads the firm's rows only")
    try: db.rows("reset role; set role anon; select * from public.tally_stock_positions;"); ok(False, "2. anon reads nothing")
    except RuntimeError: ok(True, "2. anon reads nothing (refused)")
    try: db.sql("reset role; set role authenticated; set fincom.uid = %s; update public.tally_stock_positions set qty = 1;" % q(U)); ok(False, "2. a member cannot write")
    except RuntimeError: ok(True, "2. a member cannot write (refused)")
except (RuntimeError, KeyError, TypeError, ValueError) as e:
    ok(False, "the checks stopped: %s" % str(e)[-300:])
finally:
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)
print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
raise SystemExit(1 if fails else 0)
