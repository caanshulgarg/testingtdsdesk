"""python3 run_migration266.py - migration 266 (next-health): ttfv_mine(), a signed-in member's OWN firm's time-to-first-value
milestones for Getting started, on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). Made-up firms:
after 264, a firm with Tally answering and a link gets its times (worked out on the call), unknown steps are null, another
firm's marks are never seen; no sign-in: refused; grants, SECURITY DEFINER; twice is the same; without 264 or with another
ttfv_mine, 266 stops and changes nothing."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M264 = os.path.join(HERE, "..", "server", "console", "migration-264-ttfv.sql")
M266 = os.path.join(HERE, "..", "server", "console", "migration-266-ttfv-mine.sql")
U = lambda n: "00000000-0000-4000-8000-%012d" % n
FA, FB, UA, UB = U(1), U(2), U(11), U(12)
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG266_PORT") or 55766))
try:
    db.sql("""alter table firms add column created_at timestamptz not null default now(), add column is_test boolean not null default false;
      create role service_role bypassrls;
      grant usage on schema auth to authenticated, anon, service_role; grant select on members to authenticated;
      create table tally_companies (firm_id uuid, company text, client_id text, first_seen timestamptz not null default now(), last_seen timestamptz,
        linked_at timestamptz, book_id uuid, primary key (firm_id, company));
      create table tally_links (firm_id uuid, book_id uuid, company_name text, state text default 'linked', linked_at timestamptz);
      create table tally_connect_steps (id bigserial primary key, firm_id uuid not null, user_id uuid, at timestamptz not null default now(), step text not null, detail text);
      create table tally_devices (id uuid primary key, firm_id uuid, name text, revoked boolean not null default false, info jsonb default '{}');
      create table tally_days (book_id uuid, firm_id uuid, day date, n integer default 0, at timestamptz not null default now(), primary key (book_id, day));""")
    try: db.sql(open(M266).read()); ok(False, "without 264: stops")
    except RuntimeError as e: ok("migration 266" in str(e) and "ttfv_marks (migration 264) is missing" in str(e) and "Nothing was changed" in str(e), "without 264: 266 stops, nothing changed")
    db.sql("""insert into firms (id, name, created_at) values ('%s', 'Alpha & Co', now() - interval '20 minutes'), ('%s', 'Beta Associates', now() - interval '1 hour');
      insert into members values ('%s', '%s', 'A', 'owner', true), ('%s', '%s', 'B', 'staff', true);""" % (FA, FB, UA, FA, UB, FB))
    db.sql(open(M264).read())
    db.sql(open(M266).read()); db.sql(open(M266).read())
    ok(True, "266 twice (idempotent)")
    # Alpha: Tally answering 2 min after sign-up and a link 5 min after, AFTER 264 ran: worked out on the call
    db.sql("""insert into tally_companies (firm_id, company, first_seen, linked_at) values ('%s', 'Alpha Client', now() - interval '18 minutes', now() - interval '15 minutes');
      insert into tally_companies (firm_id, company, first_seen) values ('%s', 'Beta Client', now() - interval '50 minutes');""" % (FA, FB))
    db.sql("select ttfv_mark('firm_set_up')", uid=UA)
    a = json.loads(db.one("select ttfv_mine()", uid=UA))
    ok(set(a) == {"signed_up", "firm_set_up", "tally_answering", "company_linked", "days_read", "health_opened"}, "the six keys (%s)" % sorted(a))
    ok(a["signed_up"] and a["firm_set_up"] and a["tally_answering"] and a["company_linked"] and a["days_read"] is None and a["health_opened"] is None,
       "Alpha: signed up, set up, answering, linked (worked out on the call); days read and health unknown (null) (%s)" % a)
    b = json.loads(db.one("select ttfv_mine()", uid=UB))
    ok(b["tally_answering"] and b["company_linked"] is None and b["firm_set_up"] is None and b["tally_answering"] != a["tally_answering"], "Beta (staff): its own firm's only (%s)" % b)
    try: db.sql("set role authenticated; select ttfv_mine()"); ok(False, "no sign-in: refused")
    except RuntimeError as e: ok("not allowed" in str(e), "no sign-in (no firm): refused")
    pv = {r: db.one("select has_function_privilege('%s', 'public.ttfv_mine()', 'execute')" % r) for r in ("anon", "authenticated", "service_role")}
    ok(pv == {"anon": "f", "authenticated": "t", "service_role": "t"}, "grants: signed-in members and the service role (%s)" % pv)
    sd = db.rows("select prosecdef, array_to_string(proconfig, ',') cfg from pg_proc where proname = 'ttfv_mine'")
    ok(len(sd) == 1 and sd[0]["prosecdef"] == "t" and "search_path=public, pg_temp" in sd[0]["cfg"], "SECURITY DEFINER, search_path public, pg_temp")
    ok(db.one("select count(*) from ttfv_marks where firm_id = '%s'" % FA) == "3", "the marks Alpha's call kept (264's table, 3 rows)")
    db.sql("drop function public.ttfv_mine(); create function public.ttfv_mine() returns jsonb language sql as $$ select '{}'::jsonb $$; comment on function public.ttfv_mine() is 'someone else'")
    try: db.sql(open(M266).read()); ok(False, "another ttfv_mine stops 266")
    except RuntimeError as e: ok("migration 266" in str(e) and "Nothing was changed" in str(e), "another ttfv_mine stops 266, nothing changed")
finally:
    db.stop()
print("\n%s: %d failed" % ("FAIL" if fails else "PASS", len(fails))); sys.exit(1 if fails else 0)
