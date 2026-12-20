"""python3 run_migration260.py - migration-260-notin-index (20-Dec-2026, next-fix-popup: the firm-wide notice of entries not in
Tally yet). On a throwaway PostgreSQL (pg_stand, port 31260; never a real database). Made-up rows only.
Checks: one transaction with lock_timeout, add-only (one index, nothing dropped or altered), runs twice; the notice's read
(the firm's open rows: queued, sent, refused, needs_review, not closed) uses the index on a register of 60,000 rows."""
import os, re, sys, hashlib
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-260-notin-index.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
text = open(M).read()
print("  md5 of %s: %s" % (os.path.basename(M), hashlib.md5(text.encode()).hexdigest()))
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;"), "one transaction, lock_timeout 10 s")
ok(not re.search(r"\b(drop|truncate|alter|grant|revoke|insert|update|delete)\b", code) and code.count("create index if not exists") == 1 and "concurrently" not in code, "add-only: one index, nothing else")
db = pg_stand.start(int(os.environ.get("PG260_PORT") or 31260))
try:
    db.sql("""create table tally_post_register (id bigserial primary key, firm_id uuid not null, client_id text, fincom_id text, entry_id text, kind text, state text, sub_code text, tally_words text,
      queued_at timestamptz, sent_at timestamptz, changed_at timestamptz, closed_at timestamptz);
      insert into tally_post_register (firm_id, client_id, fincom_id, kind, state, queued_at, closed_at)
      select ('00000000-0000-0000-0000-' || lpad((i % 40)::text, 12, '0'))::uuid, 'c' || (i % 300), 'f' || i, 'bank',
             case when i % 300 = 0 then 'refused' when i % 301 = 0 then 'needs_review' when i % 997 = 0 then 'queued' else 'in_tally' end,
             now() - (i || ' minutes')::interval, case when i % 3000 = 0 then now() end
        from generate_series(1, 60000) i;""")
    db.sql(open(M).read()); db.sql(open(M).read())
    ok(len(db.rows("select indexname from pg_indexes where indexname = 'tally_post_register_open_firm'")) == 1, "the index is there; the file runs twice")
    db.sql("analyze tally_post_register")
    plan = "\n".join(r["QUERY PLAN"] for r in db.rows("""explain select client_id, fincom_id, entry_id, kind, state, sub_code, tally_words, queued_at, sent_at, changed_at, closed_at
      from tally_post_register where firm_id = '00000000-0000-0000-0000-000000000007' and closed_at is null and state in ('queued', 'sent', 'refused', 'needs_review')"""))
    print("\n".join("      " + l for l in plan.splitlines()))
    ok("tally_post_register_open_firm" in plan and "Seq Scan" not in plan, "the notice's read uses the index, no full scan")
finally:
    db.stop()
print("FAILED: %d" % len(fails) if fails else "all passed")
sys.exit(1 if fails else 0)
