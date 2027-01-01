"""python3 run_migration315.py - server/console/migration-315-refund-only-real.sql (1-Jan-2027, branch next-fix-charge-ref).
refund_charge (migration 119) gave money back even when it found no charge to reverse (a random idempotency key): staging
had 53 unbacked ₹1 refunds. After 315 it refunds only a real, unreversed charge with that code and ref.
On a throwaway PostgreSQL (pg_stand, port 31315 unless PG315_PORT; never a real database), set up as run_migration119.py
does (its stand-ins and made-up firms), migrations 118 and 119 run, then:
  0. the file: one transaction, lock_timeout, add-only (no drop, delete, truncate), SECURITY DEFINER with search_path
     public, pg_temp, revoke from public/anon/authenticated, grant to service_role only, md5 guard
  1. the guard: refuses (nothing changed) when refund_charge is not the body 119 left
  2. runs; runs a second time (same text); signature and grants as before (service_role only)
  3. a refund with no matching charge posts nothing and says so; a normal refund still works, linked to its charge;
     the same refund again posts nothing
RED_WITHOUT_315=1: the same checks without running the file (they fail)."""
import os, re, sys, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "console", "migration-315-refund-only-real.sql")
M118 = os.path.join(HERE, "..", "server", "console", "migration-118-console-foundation.sql")
M119 = os.path.join(HERE, "..", "server", "console", "migration-119-console-billing.sql")
RED = os.environ.get("RED_WITHOUT_315") == "1"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w); sys.stdout.flush()
    if not c: fails.append(w)
# the stand-ins and fixtures of run_migration119.py (AUTH, FIX and the firm ids), reused as they are
src = open(os.path.join(HERE, "run_migration119.py")).read()
ns = {}
exec(src[src.index('AUTH = r"""'):src.index("db = pg_stand.start")], ns)
ABC, A1 = ns["ABC"], ns["A1"]
text = open(M).read() if os.path.exists(M) else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
SIG = "public.refund_charge(uuid,numeric,text,text,uuid)"

print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '\d+s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout")
ok(not re.search(r"\b(drop|delete|truncate)\b", code), "add-only: no drop, delete, truncate")
ok("security definer set search_path = public, pg_temp" in code, "SECURITY DEFINER, search_path public, pg_temp")
ok("revoke all on function public.refund_charge(uuid, numeric, text, text, uuid) from public, anon, authenticated;" in code
   and "grant execute on function public.refund_charge(uuid, numeric, text, text, uuid) to service_role;" in code, "revoke public/anon/authenticated; grant service_role")
ok("md5(" in code, "an md5 guard")

db = pg_stand.start(int(os.environ.get("PG315_PORT") or 31315))
SR = "set role service_role; "
def try_sql(s):
    try: db.sql(s); return None
    except Exception as e: return str(e)
def one(qq):
    try: return db.one(qq)
    except Exception as e: return "ERR " + str(e)[:400]
def call(fn, *args):
    try: return json.loads(db.one(SR + "select public.%s(%s)::text" % (fn, ", ".join(args)))), None
    except Exception as e: return None, str(e)
q = lambda s: "'" + str(s).replace("'", "''") + "'"
NW = lambda: int(one("select count(*) from public.wallet_entries where firm_id = '%s'" % ABC))
BAL = lambda: one("select balance::numeric(20,2)::text from public.firms where id = '%s'" % ABC)
MD5 = lambda: one("select md5(prosrc) from pg_proc where oid = '%s'::regprocedure" % SIG)
ACL = lambda: one("select proacl::text from pg_proc where oid = '%s'::regprocedure" % SIG)
try:
    db.sql(ns["AUTH"]); db.sql(ns["FIX"]); db.sql(open(M118).read()); db.sql(open(M119).read())
    ok(MD5() == "931f9b2b8d27a5a5ce6379dfa620c885", "the stand's refund_charge is 119's body, as on staging (md5 %s)" % MD5())

    print("== 1. the guard")
    if not RED:
        db.sql("create or replace function public.refund_charge(p_firm uuid, p_amount numeric, p_code text, p_ref text, p_user uuid default null) "
               "returns jsonb language sql as $$ select '{}'::jsonb $$")
        other = MD5()
        e = try_sql(text)
        ok(e is not None and "315" in e and MD5() == other, "another body: refused, nothing changed (%s)" % (e or "")[:120])
        db.sql(open(M119).read())                          # 119's body back
    else:
        ok(False, "guard (not run)")

    print("== 2. runs, twice; signature and grants kept")
    acl0 = ACL()
    e1 = None if RED else try_sql(text)
    m1 = MD5()
    e2 = None if RED else try_sql(text)
    ok(e1 is None and e2 is None and m1 != "931f9b2b8d27a5a5ce6379dfa620c885" and MD5() == m1, "runs, and again: the same text (%s %s)" % ((e1 or "")[:160], (e2 or "")[:160]))
    ok(one("select prosecdef::text || ' ' || array_to_string(proconfig, ',') from pg_proc where oid = '%s'::regprocedure" % SIG) == "true search_path=public, pg_temp", "security definer, search_path public, pg_temp")
    ok(ACL() == acl0 and "service_role=X" in acl0 and not re.search(r"(^|[{,])(anon|authenticated)?=X", acl0 or ""), "grants as before: service_role only (%s)" % ACL())

    print("== 3. refunds only a real charge")
    n, b = NW(), BAL()
    r, e = call("refund_charge", q(ABC), "1", q("vision"), q("ocr"), q(A1))
    ok(e is None and r and r["ok"] is True and r["amount"] == 0 and r.get("refunded") is False and NW() == n and BAL() == b, "no matching charge: nothing posted, and it says so (%s)" % (e or json.dumps(r)))
    r, e = call("refund_charge", q(ABC), "1", q("vision"), q(""), q(A1))
    ok(e is None and r and r["amount"] == 0 and NW() == n and BAL() == b, "an empty ref: nothing posted")
    c, _ = call("charge_for", q(ABC), q(A1), q("vision"), "2", q("vision:11111111-2222-4333-8444-555555555555"), q("ocr"))
    n, b = NW(), BAL()
    r, e = call("refund_charge", q(ABC), "2", q("vision"), q("vision:11111111-2222-4333-8444-555555555555"), q(A1))
    ok(c and c["ok"] and e is None and r["ok"] and r["amount"] == 2 and NW() == n + 1 and float(BAL()) == float(b) + 2
       and one("select (reverses_id = (select id from public.wallet_entries where kind = 'charge' and ref = 'vision:11111111-2222-4333-8444-555555555555'))::text from public.wallet_entries order by id desc limit 1") == "true",
       "a real charge: refunded, linked to it (%s)" % (e or json.dumps(r)))
    n, b = NW(), BAL()
    r, e = call("refund_charge", q(ABC), "2", q("vision"), q("vision:11111111-2222-4333-8444-555555555555"), q(A1))
    ok(e is None and r["amount"] == 0 and NW() == n and BAL() == b, "the same refund again: nothing posted")
finally:
    db.stop()
print("\n%d failed" % len(fails) if fails else "\nall ok")
sys.exit(1 if fails else 0)
