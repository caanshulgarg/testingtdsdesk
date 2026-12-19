"""python3 run_migration251.py - migration 251 (next-bridge-masters, FinCom Bridge 2.5.37): a ledger round's end keeps why it
failed and Tally's own count. On a throwaway PostgreSQL (pg_stand: nothing of a real database is touched) with
tally_ledger_progress made as migration 98 makes it. Made-up firm and books only. Checks:
  0. the file: one transaction, lock_timeout 10 s, add-only (no drop, delete from or truncate; two columns added),
     SECURITY DEFINER with search_path public, pg_temp; runs twice; service_role only; names no real database;
     stops on a database without tally_ledger_progress.
  1. tally_ledger_progress_note keeps why and tally_of on the round's row; another round's row is left alone; a later
     end with no why clears it.
RED_WITHOUT_251=1: the same checks without the file (they fail)."""
import os, re, sys, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
SQLDIR = os.path.join(HERE, "..", "server", "tally-cloud")
M251 = os.path.join(SQLDIR, "migration-251-ledger-progress-why.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def q(s): return "'" + str(s).replace("'", "''") + "'"
F, B, B2 = "99999999-9999-9999-9999-999999999251", "11111111-1111-1111-1111-111111111251", "22222222-2222-2222-2222-222222222251"

text = "" if os.environ.get("RED_WITHOUT_251") == "1" or not os.path.exists(M251) else open(M251).read()
ok(bool(text), "the migration file is there")
if not text:
    print("\nFAILED: %d" % len(fails)); raise SystemExit(1)
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M251), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "0. one transaction, lock_timeout 10 s")
alters = re.findall(r"\balter\s+table\b[^;]*;", code)
ok("delete from" not in code and not re.search(r"\b(drop|truncate)\b", code) and len(alters) == 2 and all("add column if not exists" in a for a in alters), "0. add-only: two columns, nothing dropped or deleted")
fns = re.findall(r"create or replace function public\.(\w+)\s*\(", text)
ok(fns == ["tally_ledger_progress_note"] and code.count("security definer set search_path = public, pg_temp") == 1, "0. one function, SECURITY DEFINER with search_path public, pg_temp")
ok(not re.search(r"supabase\.co|\.supabase\.|https?://", low), "0. names no real database")

db = pg_stand.start(int(os.environ.get("PG251_PORT") or 30251))
def run(sql):
    try: db.sql(sql); return ""
    except RuntimeError as e: return str(e)
try:
    db.sql("do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;")
    ok("run 98 first" in run(text), "0. stops on a database without tally_ledger_progress")
    # tally_ledger_progress as migration 98 makes it
    m98 = open(os.path.join(SQLDIR, "migration-98-period-pull.sql")).read()
    db.sql(re.search(r"create table if not exists public\.tally_ledger_progress \([\s\S]*?\n\);", m98).group(0))
    ok(run(text) == "" and run(text) == "", "0. runs, and runs twice")
    g = db.one("select string_agg(distinct grantee, ',' order by grantee) from information_schema.routine_privileges where routine_name = 'tally_ledger_progress_note' and grantee <> 'postgres'")
    ok(g == "service_role", "0. service_role only (%s)" % g)
    db.sql("""insert into tally_books (book_id, firm_id, client_id, company) values (%(B)s, %(F)s, 'c1', 'ZZ CO'), (%(B2)s, %(F)s, 'c2', 'YY CO');
      insert into tally_ledger_progress (book_id, firm_id, round, read, of, done, at) values (%(B)s, %(F)s, 'r1', 0, 0, true, now() - interval '5 minutes'), (%(B2)s, %(F)s, 'q1', 3, 3, true, now() - interval '5 minutes');""" % {"F": q(F), "B": q(B), "B2": q(B2)})
    call = lambda s: db.one("set role service_role; select %s::text" % s)
    note = lambda book, rnd, why, of: call("tally_ledger_progress_note(%s, %s, %s, %s)" % (q(book), q(rnd), "null" if why is None else q(why), "null" if of is None else of))
    row = lambda book=B: db.rows("select coalesce(why, '') as why, coalesce(tally_of::text, '') as tally_of from tally_ledger_progress where book_id = %s" % q(book))[0]
    # 1. why and Tally's count
    WHY = "Tally gave no masters for this company: the ledger list came back empty (Tally's answer: <ENVELOPE><BODY></BODY></ENVELOPE>)"
    ok('"ok": true' in note(B, "r1", WHY, None) and row()["why"] == WHY and row()["tally_of"] == "", "1. a failed round's why kept")
    ok('"ok": false' in note(B, "r0", "other", 9) and row()["why"] == WHY, "1. another round's row left alone")
    db.sql("update tally_ledger_progress set round = 'r2', read = 5, of = 7 where book_id = %s" % q(B))
    note(B, "r2", "", 7)
    ok(row() == {"why": "", "tally_of": "7"}, "1. a round's end with no why clears it, Tally's count kept (%s)" % row())
finally:
    db.stop()
print("\nFAILED: %d" % len(fails) if fails else "\nall ok")
raise SystemExit(1 if fails else 0)
