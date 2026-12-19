"""python3 run_migration259.py - migration-259-parked-list (19-Dec-2026, with FinCom Bridge 2.5.39: Tally's parked entries).
On a throwaway PostgreSQL (pg_stand, port 31259; never a real database). Made-up firm, books, marks and entries only.
Checks:
  0. the file: one transaction (lock_timeout 10 s), one new table, two new functions (SECURITY DEFINER, search_path public,
     pg_temp), names no real database, nothing dropped; runs twice; explicit grants: the table service_role reads and writes,
     authenticated reads its firm's rows only, anon nothing; the functions service_role only.
  1. tally_parked_put: a list kept a book and day (the mark only, folded), the log's held / seen counts by FinCom mark; the
     same day again replaces it; "can't list here" kept with its words; another firm's book, a day out of range, a list
     over 2,000: refused; 90 days kept.
  2. tally_parked_wanted: only books with entries held with Tally's exception words, not asked again the same day (India
     time) nor within 7 days of a "can't list"; nothing settles, sends or changes a register row.
  3. row security: a member reads the firm's rows only; anon nothing; a member cannot write."""
import os, re, sys, json, hashlib, subprocess, shutil
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-259-parked-list.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def q(s): return "'" + str(s).replace("'", "''") + "'"
F, F2 = "99999999-9999-9999-9999-999999999259", "88888888-8888-8888-8888-888888888259"
B, B2, B3 = "819d4a59-4cee-4bf7-8f8c-000000000259", "819d4a59-4cee-4bf7-8f8c-000000000260", "819d4a59-4cee-4bf7-8f8c-000000000261"
U, U2 = "11111111-1111-1111-1111-111111111259", "22222222-2222-2222-2222-222222222259"

text = open(M).read()
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "0. one transaction, lock_timeout 10 s")
ok(not re.search(r"\b(drop|truncate)\b", code) and re.findall(r"\balter\s+table\b[^;]*;", code) == ["alter table public.tally_parked_lists enable row level security;"], "0. nothing dropped; the only table change is the new table's row security")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://", low), "0. names no real database")
fns = sorted(set(re.findall(r"create or replace function public\.(\w+)\s*\(", text)))
ok(re.findall(r"create table if not exists public\.(\w+)", text) == ["tally_parked_lists"] and fns == ["tally_parked_put", "tally_parked_wanted"], "0. one new table, two new functions")
ok(code.count("security definer set search_path = public, pg_temp") == 2, "0. both functions SECURITY DEFINER, search_path public, pg_temp")
ok(not re.search(r"update\s+public\.tally_post_register|insert\s+into\s+public\.tally_post|delete\s+from\s+public\.tally_post", code), "0. no register row or posting written")

db = pg_stand.start(int(os.environ.get("PG259_PORT") or 31259))
def psql_text(sql):
    return subprocess.run(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-f", "-"], input=sql, capture_output=True, text=True)
def put(book, day, ok_, why, form, items, more=False, firm=F, role=None, read_at=None, unmarked=0):
    pre = ("set fincom.role = %s;\n" % q(role)) if role else ""
    try: return json.loads(db.one(pre + "select tally_parked_put(%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)::text" % (q(firm), q(book), q(day), "true" if ok_ else "false", q(why), "null" if form is None else form, q(json.dumps(items)), "true" if more else "false", "null" if read_at is None else q(read_at) + "::timestamptz", unmarked)))
    except RuntimeError as e: return {"_error": str(e)[-300:]}
def wanted(books, firm=F):
    return sorted(x for x in (db.one("select array_to_string(tally_parked_wanted(%s, array[%s]::uuid[]), ',')" % (q(firm), ",".join(q(b) for b in books))) or "").split(",") if x)
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('fincom.role', true), ''), 'service_role') $$;
      insert into firms values (%(F)s, 'Firm'), (%(F2)s, 'Other firm') on conflict do nothing;
      insert into members (user_id, firm_id, role, active) values (%(U)s, %(F)s, 'staff', true), (%(U2)s, %(F2)s, 'owner', true);
      insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%(B)s, %(F)s, 'c1', 'ZZ PARKED CO', '2026-04-01'), (%(B2)s, %(F2)s, 'c9', 'ZZ OTHER CO', '2026-04-01'), (%(B3)s, %(F)s, 'c2', 'ZZ CLEAN CO', '2026-04-01');
      create table if not exists tally_post_register (id bigint generated always as identity primary key, firm_id uuid not null, client_id text, fincom_id text not null, book_id uuid, state text not null, tally_words text, changed_at timestamptz default now());
      insert into tally_post_register (firm_id, client_id, fincom_id, book_id, state, tally_words) values
        (%(F)s, 'c1', 'bk7Ab12', %(B)s, 'needs_review', 'Voucher No. is missing'),
        (%(F)s, 'c1', 'pay99x', %(B)s, 'needs_review', 'Ledger ''ZZ Rent'' does not exist! Tally holds it in its Import Exceptions list'),
        (%(F)s, 'c1', 'gone1', %(B)s, 'needs_review', 'Referenced master is missing'),
        (%(F)s, 'c1', 'ok1', %(B)s, 'in_tally', null),
        (%(F)s, 'c2', 'nr1', %(B3)s, 'needs_review', 'No answer from Tally in 60 s');
      grant usage on schema public, auth to authenticated, anon, service_role; grant select on members to authenticated;""" % {"F": q(F), "F2": q(F2), "B": q(B), "B2": q(B2), "B3": q(B3), "U": q(U), "U2": q(U2)})
    for i in (1, 2):
        r = psql_text(text)
        ok(r.returncode == 0, "259 runs (%s time): %s" % ("first" if i == 1 else "second", r.stderr[-300:]))
    today = db.one("select ((now() at time zone 'Asia/Kolkata')::date)::text")
    reg0 = db.rows("select fincom_id, state, coalesce(tally_words, '') w from tally_post_register order by id")
    print("== 0. grants")
    priv = lambda rl, p: db.one("select has_table_privilege(%s, 'public.tally_parked_lists', %s)" % (q(rl), q(p))) in ("t", "true")
    ok(not any(priv("anon", p) for p in ("select", "insert", "update", "delete")), "0. anon: nothing")
    ok(priv("authenticated", "select") and not any(priv("authenticated", p) for p in ("insert", "update", "delete")), "0. authenticated: select only")
    ok(all(priv("service_role", p) for p in ("select", "insert", "update", "delete")), "0. service_role: reads and writes")
    for sig in ("tally_parked_put(uuid,uuid,date,boolean,text,integer,jsonb,boolean,timestamptz,integer)", "tally_parked_wanted(uuid,uuid[])"):
        ex = lambda rl: db.one("select has_function_privilege(%s, %s, 'execute')" % (q(rl), q(sig))) in ("t", "true")
        ok(ex("service_role") and not ex("authenticated") and not ex("anon"), "0. %s: service_role only" % sig.split("(")[0])

    print("== 2. which books the bridge is asked for")
    ok(wanted([B, B3]) == [B], "2. only the book with entries held with Tally's exception words (%s)" % wanted([B, B3]))
    ok(wanted([B2]) == [] and wanted([B], firm=F2) == [], "2. another firm's book: never")

    print("== 1. a list kept")
    ra = db.one("select to_char((now() - interval '10 minutes') at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS\"Z\"')")
    a = put(B, today, True, "", 1, [["TDSDesk:bk7Ab12", "Voucher No. is missing", "20261205", "Receipt", "", "g-1"], ["pay-99.x", "Referenced master is missing", "20261206", "Payment", "17", "g-2"], ["", "Referenced master is missing", "20261207", "Journal", "3", "g-3"], "not a row"], read_at=ra, unmarked=4)
    L = db.rows("select ok, form::text, items::text, held_n::text, seen_n::text, more, unmarked::text, (abs(extract(epoch from read_at - %s::timestamptz)) < 1)::text ra, (received_at > read_at + interval '9 minutes')::text rc from tally_parked_lists where book_id = %s" % (q(ra), q(B)))
    ok(a.get("ok") is True and a.get("kept") == 2 and a.get("held") == 3 and a.get("seen") == 2, "1. kept (a row without a mark never kept), the log: 3 held, 2 seen by FinCom mark (%s)" % a)
    ok(L[0]["unmarked"] == "4" and "g-3" not in L[0]["items"] and "Journal" not in L[0]["items"], "1. entries without a FinCom mark: a count only (%s)" % L[0]["unmarked"])
    ok(L[0]["ra"] == "true" and L[0]["rc"] == "true", "1. read_at is when the bridge read Tally; received_at when it came (%s)" % L[0])
    db.sql("delete from tally_parked_lists where book_id = %s" % q(B))
    put(B, today, True, "", 1, [], read_at="2099-01-01T00:00:00Z")
    ok(db.one("select (abs(extract(epoch from read_at - now())) < 60)::text from tally_parked_lists where book_id = %s" % q(B)) == "true", "1. a read_at in the future: the time received kept")
    db.sql("delete from tally_parked_lists where book_id = %s" % q(B))
    a = put(B, today, True, "", 1, [["TDSDesk:bk7Ab12", "Voucher No. is missing", "20261205", "Receipt", "", "g-1"], ["pay-99.x", "Referenced master is missing", "20261206", "Payment", "17", "g-2"]], read_at=ra, unmarked=1)
    L = db.rows("select ok, form::text, items::text, held_n::text, seen_n::text, more from tally_parked_lists where book_id = %s" % q(B))
    ok(len(L) == 1 and json.loads(L[0]["items"])[0][0] == "bk7Ab12" and json.loads(L[0]["items"])[1][0] == "pay99x", "1. marks folded to letters and digits (%s)" % L)
    ok(wanted([B]) == [], "2. a list today: not asked again today")
    b = put(B, today, True, "", 1, [["bk7Ab12", "Voucher No. is missing", "20261205", "Receipt", "", "g-1"]])
    L = db.rows("select items::text, seen_n::text from tally_parked_lists where book_id = %s" % q(B))
    ok(len(L) == 1 and len(json.loads(L[0]["items"])) == 1 and L[0]["seen_n"] == "1", "1. the same day again replaces it (%s)" % L)
    ok("not a list" in str(put(B, today, True, "", 1, [["m", "", "", "", "", ""]] * 2001).get("error")) and "not a list" in str(put(B, today, True, "", 2, []).get("error")) and "not a list" in str(put(B, today, True, "", 0, [], unmarked=-1).get("error")), "1. over 2,000 rows, form 2 (plain ErrorVouchers, dropped), a negative count: refused")
    ok("not a day" in str(put(B, "2099-01-01", True, "", 0, []).get("error")), "1. a day out of range: refused")
    ok(put(B2, today, True, "", 0, []).get("error") == "no such book in this firm", "1. another firm's book: refused")
    ok("not allowed" in str(put(B, today, True, "", 0, [], role="authenticated")), "1. a signed-in person cannot call it")
    db.sql("delete from tally_parked_lists")
    c = put(B, today, False, "Tally can't list parked entries here: form 2: Tally gave no such list", None, None)
    L = db.rows("select ok, why, items::text, form from tally_parked_lists where book_id = %s" % q(B))
    ok(c.get("ok") is True and L[0]["ok"] in ("f", "false", False) and L[0]["why"].startswith("Tally can't list") and L[0]["items"] == "[]" and L[0]["form"] in (None, ""), "1. \"can't list here\" kept (%s)" % L)
    db.sql("update tally_parked_lists set read_on = read_on - 3, read_at = now() - interval '3 days'")
    ok(wanted([B]) == [], "2. a \"can't list\" 3 days ago: not asked within 7 days")
    db.sql("update tally_parked_lists set read_on = read_on - 5, read_at = now() - interval '8 days'")
    ok(wanted([B]) == [B], "2. 8 days on: asked again")
    db.sql("insert into tally_parked_lists (book_id, firm_id, read_on, ok) values (%s, %s, current_date - 120, true)" % (q(B), q(F)))
    put(B, today, True, "", 0, [])
    ok(db.one("select count(*) from tally_parked_lists where book_id = %s and read_on < current_date - 95" % q(B)) == "0", "1. 90 days kept a book")
    ok(db.rows("select fincom_id, state, coalesce(tally_words, '') w from tally_post_register order by id") == reg0, "2. no register row changed")

    print("== 3. row security")
    db.sql("reset role; select tally_parked_put(%s, %s, %s, true, '', 0, '[]'::jsonb, false, null, 0);" % (q(F2), q(B2), q(today)))
    sel = lambda uid: db.rows("set role authenticated; set fincom.uid = %s; select distinct book_id::text b from public.tally_parked_lists;" % q(uid))
    ok([x["b"] for x in sel(U)] == [B] and [x["b"] for x in sel(U2)] == [B2], "3. a member reads the firm's rows only")
    try: db.rows("reset role; set role anon; select * from public.tally_parked_lists;"); ok(False, "3. anon reads nothing")
    except RuntimeError: ok(True, "3. anon reads nothing (refused)")
    try: db.sql("reset role; set role authenticated; set fincom.uid = %s; update public.tally_parked_lists set ok = false;" % q(U)); ok(False, "3. a member cannot write")
    except RuntimeError: ok(True, "3. a member cannot write (refused)")
except (RuntimeError, KeyError, TypeError, ValueError, IndexError) as e:
    ok(False, "the checks stopped: %s" % str(e)[-300:])
finally:
    db.stop(); shutil.rmtree(db.data, ignore_errors=True)
print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
raise SystemExit(1 if fails else 0)
