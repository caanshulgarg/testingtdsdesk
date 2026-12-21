"""python3 run_migration267.py - migration 267 (next-console-nototp): the console's authenticator-code switch, on a throwaway
PostgreSQL (pg_stand; nothing of a real database is touched). Migration 118's console tables and functions (taken from
the file itself) and 119's console_settings. Without them 267 stops and changes nothing; with them: the switch is OFF
(staging, the owner's words in the change history once), twice is the same (and never undoes an owner's "back on");
console_require_code() true with no row; console_signin_code_on: owner only, audited, a second time "same_value";
grants (the service role only), SECURITY DEFINER, search_path public, pg_temp."""
import sys, os, json, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
CON = os.path.join(HERE, "..", "server", "console")
M267 = open(os.path.join(CON, "migration-267-console-signin-code.sql")).read()
m118 = open(os.path.join(CON, "migration-118-console-foundation.sql")).read()
m119 = open(os.path.join(CON, "migration-119-console-billing.sql")).read()
# 118: the tables, guards, console_audit_add and console_admin_owner_check (up to console_admins_list)
FOUNDATION = m118[m118.index("-- ---------------------------------------------------------------- tables"):m118.index("create or replace function public.console_admins_list()")]
SETTINGS = re.search(r"create table if not exists public\.console_settings.*?to service_role;\n", m119, re.S).group(0)
U = lambda n: "00000000-0000-4000-8000-%012d" % n
OWNER, SUPPORT = U(1), U(2)
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG267_PORT") or 55767))
try:
    db.sql("""create role service_role bypassrls;
      create table if not exists auth.users (id uuid primary key, email text);
      insert into auth.users values ('%s', 'owner@fincom.live'), ('%s', 'support@fincom.live');""" % (OWNER, SUPPORT))
    try: db.sql(M267); ok(False, "without 118/119: stops")
    except RuntimeError as e: ok("migration 267" in str(e) and "console_settings (migration 119) is missing" in str(e) and "Nothing was changed" in str(e), "without 118/119: 267 stops, nothing changed")
    ok(db.one("select count(*) from pg_proc where proname in ('console_require_code', 'console_signin_code_on')") == "0", "no function left behind")
    db.sql(FOUNDATION + SETTINGS)
    db.sql("insert into console_admins (user_id, role) values ('%s', 'owner'), ('%s', 'support')" % (OWNER, SUPPORT))
    db.sql(M267)
    ok(db.one("select value::text from console_settings where key = 'signin'") == '{"require_code": false}', "staging: the switch is OFF")
    ok(db.one("select console_require_code()") == "f", "console_require_code() -> false")
    a = db.rows("select who, role, action, reason, before::text b, after::text a from console_audit")
    ok(len(a) == 1 and a[0]["action"] == "settings.signin_code_off" and a[0]["who"] == "" and "Dont use totp as of now, just by passord it ahould open" in a[0]["reason"]
       and "21-Dec-2026" in a[0]["reason"], "the change history: the owner's words, once (%s)" % a)
    db.sql(M267)
    ok(db.one("select count(*) from console_audit") == "1" and db.one("select console_require_code()") == "f", "twice is the same")
    try: db.sql("select console_signin_code_on('%s', 'x', null, null)" % SUPPORT); ok(False, "support refused")
    except RuntimeError as e: ok("console: not_owner" in str(e), "Support cannot turn it back on (not_owner)")
    r = json.loads(db.one("select console_signin_code_on('%s', 'set up my phone', '1.2.3.4', '[aal1] test')" % OWNER))
    ok(r == {"require_code": True} and db.one("select console_require_code()") == "t", "the owner turns it back on")
    a = db.rows("select who, role, action, reason, ip, user_agent, before::text b, after::text a from console_audit where action = 'settings.signin_code_on'")
    ok(len(a) == 1 and a[0]["who"] == OWNER and a[0]["role"] == "owner" and a[0]["user_agent"] == "[aal1] test" and a[0]["reason"] == "set up my phone"
       and a[0]["b"] == '{"require_code": false}' and a[0]["a"] == '{"require_code": true}', "in the change history, with the aal1 user agent (%s)" % a)
    try: db.sql("select console_signin_code_on('%s', null, null, null)" % OWNER); ok(False, "twice refused")
    except RuntimeError as e: ok("console: same_value" in str(e), "already on: same_value")
    db.sql(M267)
    ok(db.one("select console_require_code()") == "t" and db.one("select count(*) from console_audit") == "2", "267 again never undoes the owner's \"back on\"")
    db.sql("delete from console_settings where key = 'signin'")
    ok(db.one("select console_require_code()") == "t", "no row: required (the default)")
    for fn in ("public.console_require_code()", "public.console_signin_code_on(uuid,text,text,text)"):
        pv = {r: db.one("select has_function_privilege('%s', '%s', 'execute')" % (r, fn)) for r in ("anon", "authenticated", "service_role")}
        ok(pv == {"anon": "f", "authenticated": "f", "service_role": "t"}, "%s: the service role only (%s)" % (fn, pv))
    sd = db.rows("select proname, prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname in ('console_require_code', 'console_signin_code_on')")
    ok(len(sd) == 2 and all(x["prosecdef"] == "t" and "search_path=public, pg_temp" in x["cfg"] for x in sd), "SECURITY DEFINER, search_path public, pg_temp")
    pv = {r: db.one("select has_table_privilege('%s', 'public.console_settings', 'select')" % r) for r in ("anon", "authenticated", "service_role")}
    ok(pv == {"anon": "f", "authenticated": "f", "service_role": "t"}, "console_settings: the service role only (%s)" % pv)
    ok("set local lock_timeout" in M267, "lock_timeout set")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
