"""python3 run_migration232.py - migration-232-update-now-company (FinCom Bridge 2.5.31; the independent review of 2.5.31:
the press of Update now merges only its companies into the computer's record). On throwaway PostgreSQL (pg_stand, port
30232; never a real database). Made-up firm and computer. Checks:
  0. the file: one transaction (begin; set local lock_timeout; ... commit;), no 'delete from', no 'drop'; runs twice;
  1. tally_now_for_add merges nowFor (and nowPress for a person's press) only: the rest of info (a heartbeat's) kept;
     want_update_at set; two presses for different clients: both companies (a union); older than an hour: dropped;
  2. an older FinCom's press not told yet: kept as every company ('*');
  3. the service role only: an authenticated member refused; another firm's computer, a removed one: ok false."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
SQL = os.path.join(HERE, "..", "server", "tally-cloud", "migration-232-update-now-company.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
F, F2 = "99999999-9999-9999-9999-999999992320", "88888888-8888-8888-8888-888888882320"
D, D2, D3 = "d2320000-0000-0000-0000-000000000001", "d2320000-0000-0000-0000-000000000002", "d2320000-0000-0000-0000-000000000003"
D4 = "d2320000-0000-0000-0000-000000000004"
text = open(SQL).read()
ok(text.count("\nbegin;") == 1 and "begin;" in text and "set local lock_timeout" in text and text.rstrip().endswith("commit;"), "0. one transaction with lock_timeout")
ok("delete from" not in text.lower() and "drop " not in text.lower(), "0. add-only: no delete, no drop")
ok("security definer set search_path = public, pg_temp" in text and "to service_role" in text and "from public, anon, authenticated" in text, "0. SECURITY DEFINER, search_path, grants")
db = pg_stand.start(30232)
try:
    db.sql("""
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
create or replace function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('fincom.role', true), ''), 'authenticated') $$;
create table if not exists tally_devices (id uuid primary key, firm_id uuid, name text, info jsonb not null default '{}'::jsonb, revoked boolean not null default false,
  want_update_at timestamptz, want_sent_at timestamptz);
insert into tally_devices (id, firm_id, name, info) values ('%s', '%s', 'PC-MADEUP', '{"beat": {"at": "2026-12-16T10:00:00Z"}, "bridges": {"go-x": {"open": ["NOW CO"]}}}'),
  ('%s', '%s', 'OTHER FIRM', '{}'), ('%s', '%s', 'REMOVED', '{}');
update tally_devices set revoked = true where id = '%s';
insert into tally_devices (id, firm_id, name, info) values ('%s', '%s', 'ODD RECORD', 'null'::jsonb);
""" % (D, F, D2, F2, D3, F, D3, D4, F))
    db.sql(text); db.sql(text)
    ok(True, "0. runs twice")
    call = lambda args, role="service_role": db.one("set fincom.role = '%s'; select tally_now_for_add(%s)::text" % (role, args))
    def info(): return json.loads(db.one("select info::text from tally_devices where id = '%s'" % D))
    r = json.loads(call("'%s', '%s', array['NOW CO'], '2026-12-16T10:00:00.123Z', false" % (F, D)))
    i = info()
    ok(r.get("ok") is True and i.get("nowFor") == {"NOW CO": "2026-12-16T10:00:00.123Z"} and i.get("nowPress") == {} and i.get("beat") == {"at": "2026-12-16T10:00:00Z"} and "bridges" in i, "1. nowFor merged, the rest kept (%s)" % i)
    ok(db.one("select to_char(want_update_at at time zone 'UTC', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS') from tally_devices where id = '%s'" % D) == "2026-12-16T10:00:00.123", "1. want_update_at set")
    db.sql("update tally_devices set info = jsonb_set(info, '{beat}', '{\"at\": \"2026-12-16T10:00:20Z\"}') where id = '%s'" % D)   # a beat meanwhile
    call("'%s', '%s', array['OTHER CO'], '2026-12-16T10:00:30.000Z', true" % (F, D))
    i = info()
    ok(i.get("nowFor") == {"NOW CO": "2026-12-16T10:00:00.123Z", "OTHER CO": "2026-12-16T10:00:30.000Z"} and i.get("nowPress") == {"OTHER CO": "2026-12-16T10:00:30.000Z"} and i["beat"]["at"] == "2026-12-16T10:00:20Z",
       "1. two presses: both companies, a person's in nowPress, the beat written meanwhile kept (%s)" % i)
    call("'%s', '%s', array['THIRD CO'], '2026-12-16T11:30:00.000Z', false" % (F, D))
    ok(info().get("nowFor") == {"THIRD CO": "2026-12-16T11:30:00.000Z"} and info().get("nowPress") == {}, "1. older than an hour: dropped (%s)" % info())
    db.sql("update tally_devices set want_update_at = '2026-12-16T11:40:00Z', want_sent_at = '2026-12-16T11:30:00Z' where id = '%s'" % D)   # an older FinCom's press
    r = json.loads(call("'%s', '%s', array['NOW CO'], '2026-12-16T11:41:00.000Z', false" % (F, D)))
    ok(r.get("pending") is True and info().get("nowFor", {}).get("*") == "2026-12-16T11:41:00.000Z", "2. an older press not told yet: every company (%s)" % info().get("nowFor"))
    try:
        call("'%s', '%s', array['NOW CO'], '2026-12-16T11:42:00.000Z', false" % (F, D), role="authenticated"); ok(False, "3. a member refused")
    except Exception as e:
        ok("not allowed" in str(e), "3. a member refused")
    ok(json.loads(call("'%s', '%s', array['X'], '2026-12-16T11:43:00.000Z', false" % (F, D2))).get("ok") is False, "3. another firm's computer: ok false")
    ok(json.loads(call("'%s', '%s', array['X'], '2026-12-16T11:43:00.000Z', false" % (F, D3))).get("ok") is False, "3. a removed computer: ok false")
    # the re-review's nits: a record that is JSON null, a kept value that is not a time: no error, taken as none
    db.sql("update tally_devices set info = '{\"nowFor\": {\"X\": \"not a time\", \"Y\": 5}}' where id = '%s'" % D)
    db.sql("update tally_devices set want_sent_at = want_update_at where id = '%s'" % D)
    r = json.loads(call("'%s', '%s', array['NOW CO'], '2026-12-16T12:00:00.000Z', false" % (F, D)))
    ok(r.get("ok") is True and info().get("nowFor") == {"NOW CO": "2026-12-16T12:00:00.000Z"}, "4. a kept value not a time: dropped, no error (%s)" % info().get("nowFor"))
    r = json.loads(call("'%s', '%s', array['NOW CO'], '2026-12-16T12:00:00.000Z', false" % (F, D4)))
    ok(r.get("ok") is True and json.loads(db.one("select info::text from tally_devices where id = '%s'" % D4)).get("nowFor") == {"NOW CO": "2026-12-16T12:00:00.000Z"}, "4. a record that is JSON null: taken as {}")
finally:
    db.stop()
print("\n" + ("PASSED" if not fails else "FAILED: %d" % len(fails)))
raise SystemExit(1 if fails else 0)
