"""python3 tests/run_migration233.py - server/security/migration-233-firm-merge.sql (DRAFT, not applied anywhere), on a
throwaway PostgreSQL (pg_stand, port 55633 unless PG233_PORT; its data dir under the worktree's .pg233 unless PG233_TMP,
removed at the end; never a real database), with public.clients and public.records as staging has them (the columns,
the column rights of authenticated, touch_row, records_skip_same), Supabase's roles. Made-up firms and clients only.
  0. guards: no clients/records table stops it, nothing made; run twice: no error, nothing doubled
  1. the rule: every case of tests/firm_merge_cases.json through public.record_merge (the firm record), the same merged
     data and conflict paths as app/src/lib/recordMerge.js (tests/run_firm_merge_unit.mjs)
  2. who may: no firm (not a member, two-step not done) and a look-only member: 42501; another firm's row: missing;
     a bad kind or id: refused; a deleted row or one not there: {ok:false}, nothing written
  3. version and merge_meta: bumped by any change of data or deleted (an older page's PATCH too), stamped per key with who
     and which page; an update that changes nothing keeps them; authenticated cannot write either column
  4. a conflict: the later save wins, both values in record_merge_log with who and which page lost and won; the firm's
     members read their own firm's rows only (RLS); a value over 64 KB logged as its size and md5
  5. the tables' guards still hold through record_merge (migration 19: a filled firm setting never emptied; migration 30:
     a client's top-level key never dropped)
  6. two saves at the same moment (two sessions): the second waits for the first's lock and merges over it; both kept
  7. grants: record_merge to authenticated only; the helpers to nobody; record_merge_log select only
  also: the log's previews (1 KB), 50 rows a save and one for the rest, the page id kept only as a plain label, the
  purge (90 days, a removed client) and its daily pg_cron job (a stand-in cron here), a 3 s lock wait, the 5 s deadline,
  a 20,000-item list merged quickly"""
import os, re, sys, json, time, shutil, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
ROOT = os.path.dirname(HERE)
TMP = os.environ.get("PG233_TMP") or os.path.join(ROOT, ".pg233")   # the postgres user must reach it
MADE = not os.path.exists(TMP)
os.makedirs(TMP, exist_ok=True); os.chmod(TMP, 0o755); shutil.chown(TMP, "postgres", "postgres")
os.environ["TMPDIR"] = TMP
os.environ.setdefault("PG_STAND_SOCKDIR", TMP)
import pg_stand, csv
csv.field_size_limit(1 << 30)
M = os.environ.get("M233_FILE") or os.path.join(ROOT, "server", "security", "migration-233-firm-merge.sql")
SQL = open(M).read()
CASES = json.load(open(os.path.join(HERE, "firm_merge_cases.json")))["cases"]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def raises(fn):
    try: fn(); return None
    except RuntimeError as e: return str(e)
F1, F2 = "f1000000-0000-0000-0000-000000000233", "f2000000-0000-0000-0000-000000000233"
UA, UB, UR, UX = ("aaaaaaaa-0000-0000-0000-000000000233", "bbbbbbbb-0000-0000-0000-000000000233",
                  "cccccccc-0000-0000-0000-000000000233", "dddddddd-0000-0000-0000-000000000233")
TABLES = """
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated;
grant select on members to authenticated;
create table clients (id text not null, firm_id uuid not null, name text not null default '', gstin text not null default '', pan text not null default '',
  tally_name text not null default '', data jsonb not null default '{}'::jsonb, updated_at timestamptz not null default now(), updated_by uuid,
  deleted boolean not null default false, delete_reason text, primary key (firm_id, id));
create table records (firm_id uuid not null, client_id text not null default '', kind text not null, id text not null, data jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(), updated_by uuid, deleted boolean not null default false, delete_reason text, primary key (firm_id, kind, id));
alter table clients enable row level security; alter table records enable row level security;
create policy clients_read on clients for select to authenticated using (firm_id = my_firm());
create policy records_read on records for select to authenticated using (firm_id = my_firm());
create policy clients_update on clients for update to authenticated using (firm_id = my_firm() and can_write()) with check (firm_id = my_firm());
create policy records_update on records for update to authenticated using (firm_id = my_firm() and can_write()) with check (firm_id = my_firm());
-- as on staging: SELECT on the table, INSERT and UPDATE column by column
grant select on clients, records to anon, authenticated;
grant insert (gstin, id, name, tally_name, deleted, data, pan, firm_id), update (firm_id, deleted, data, id, tally_name, name, gstin, delete_reason, pan) on clients to authenticated;
grant insert (client_id, data, deleted, firm_id, id, kind), update (kind, id, firm_id, deleted, delete_reason, data, client_id) on records to authenticated;
create or replace function touch_row() returns trigger language plpgsql set search_path to '' as $f$ begin new.updated_at := now(); new.updated_by := auth.uid(); return new; end $f$;
create trigger clients_touch before update on clients for each row execute function touch_row();
create trigger records_touch before update on records for each row execute function touch_row();
create or replace function records_skip_same() returns trigger language plpgsql set search_path to 'public', 'pg_temp' as $f$
begin if (to_jsonb(new) - 'updated_at' - 'updated_by') = (to_jsonb(old) - 'updated_at' - 'updated_by') then return null; end if; return new; end $f$;
create trigger h_records_skip_same before update on records for each row execute function records_skip_same();
-- a stand-in for pg_cron (its job table, schedule, unschedule), to check the purge job is scheduled once, by name
create schema if not exists cron;
create table if not exists cron.job (jobid bigserial primary key, jobname text, schedule text, command text);
create or replace function cron.schedule(n text, sch text, cmd text) returns bigint language sql as $f$ insert into cron.job (jobname, schedule, command) values (n, sch, cmd) returning jobid $f$;
create or replace function cron.unschedule(id bigint) returns boolean language sql as $f$ delete from cron.job where jobid = id returning true $f$;
insert into members (user_id, firm_id, name, role) values
  ('%s', '%s', 'ZZ Asha', 'owner'), ('%s', '%s', 'ZZ Rahul', 'staff'), ('%s', '%s', 'ZZ Reader', 'readonly'), ('%s', '%s', 'ZZ Other', 'owner');
""" % (UA, F1, UB, F1, UR, F1, UX, F2)
def q(v): return "'" + json.dumps(v).replace("'", "''") + "'::jsonb"
def lit(s): return "null" if s is None else "'" + str(s).replace("'", "''") + "'"
def call(db, uid, kind, rid, base_ver, set_, del_, base, origin=None):
    arr = "array[" + ",".join(lit(k) for k in del_) + "]::text[]" if del_ else "'{}'::text[]"
    out = db.one("set role authenticated; select public.record_merge(%s, %s, %s, %s, %s, %s, %s)::text" % (lit(kind), lit(rid), "null" if base_ver is None else int(base_ver), q(set_), arr, q(base), lit(origin)), uid)
    return json.loads(out)
def firm_data(db, f=F1): return json.loads(db.one("select data::text from records where firm_id = '%s' and kind = 'firm' and id = 'firm'" % f) or "null")
def setfirm(db, data, f=F1):
    db.sql("delete from records where firm_id = '%s' and kind = 'firm'; insert into records (firm_id, kind, id, data) values ('%s', 'firm', 'firm', %s);" % (f, f, q(data)))
def stable(v): return json.dumps(v, sort_keys=True)

PORT = int(os.environ.get("PG233_PORT") or 55633)
db = pg_stand.start(PORT)
try:
    # ---------- 0. guards, run twice
    r = raises(lambda: db.sql(SQL))
    ok(r and "public.clients or public.records is not on this database" in r, "0. no clients/records table: stopped")
    ok(db.one("select to_regclass('public.record_merge_log') is null") == "t", "   and nothing was made")
    db.sql(TABLES)
    db.sql("insert into clients (firm_id, id, name, data) values ('%s', 'zzc1', 'ZZ Traders', %s);" % (F1, q({"name": "ZZ Traders", "gst": {"igst": "ZZ IGST"}})))
    db.sql(SQL); db.sql(SQL)
    ok(True, "   the migration runs, and runs again, without error")
    ok(db.one("select version from clients where id = 'zzc1'") == "0" and db.one("select merge_meta is null from clients where id = 'zzc1'") == "t", "   rows there before: version 0, no stamps (no row rewritten)")
    ok(db.one("select count(*) from pg_trigger where tgname = 'zz_merge_stamp'") == "2", "   one stamp trigger per table, not doubled")
    ok(db.one("select count(*) || ' ' || min(schedule) || ' ' || min(command) from cron.job where jobname = 'fincom-record-merge-log-purge'") == "1 47 21 * * * select public.record_merge_log_purge()",
       "   the daily purge job, by name, once (unscheduled and scheduled again on the second run)")

    # ---------- 1. the cases, through record_merge on the firm record
    print("1. the cases (%d)" % len(CASES))
    for c in CASES:
        setfirm(db, c["cur"])
        res = call(db, UA, "firm", "firm", None, c["set"], c["del"], c["base"], "pcase")
        got = sorted(x["path"] for x in res.get("conflicts", []))
        good = res.get("ok") and stable(res["data"]) == stable(c["want"]) and stable(firm_data(db)) == stable(c["want"]) and got == sorted(c["conflicts"])
        ok(good, "   " + c["name"] + ("" if good else "\n         got " + json.dumps(res)[:600]))

    # ---------- 2. who may
    print("2. who may")
    setfirm(db, {"firmName": "ZZ Associates", "rules": {}})
    r = raises(lambda: call(db, "eeeeeeee-0000-0000-0000-000000000233", "firm", "firm", None, {"rules": {"x": 1}}, [], {"rules": {}}))
    ok(r and "not allowed" in r, "   not a member of any firm: refused (42501)")
    r = raises(lambda: call(db, UR, "firm", "firm", None, {"rules": {"x": 1}}, [], {"rules": {}}))
    ok(r and "owner or staff" in r and stable(firm_data(db)) == stable({"firmName": "ZZ Associates", "rules": {}}), "   a look-only member: refused, nothing written")
    res = call(db, UX, "firm", "firm", None, {"rules": {"x": 1}}, [], {"rules": {}})
    ok(res == {"ok": False, "missing": True} and stable(firm_data(db)) == stable({"firmName": "ZZ Associates", "rules": {}}), "   another firm's owner: its own firm has no such record (missing); firm 1's untouched")
    ok("kind must be" in (raises(lambda: call(db, UA, "entry", "x", None, {}, [], {})) or ""), "   a kind other than client or firm: refused")
    ok("not a record id" in (raises(lambda: call(db, UA, "firm", "other", None, {}, [], {})) or "") and "not a record id" in (raises(lambda: call(db, UA, "client", "a'b", None, {}, [], {})) or ""), "   a bad id: refused")
    ok(call(db, UA, "client", "zznone", None, {"name": "ZZ"}, [], {}) == {"ok": False, "missing": True}, "   a client not there: {ok:false, missing} (the app saves it the old way)")
    db.sql("insert into clients (firm_id, id, name, data, deleted) values ('%s', 'zzgone', 'ZZ Gone', '{\"name\": \"ZZ Gone\"}', true);" % F1)
    ok(call(db, UA, "client", "zzgone", None, {"name": "ZZ Back"}, [], {"name": "ZZ Gone"}) == {"ok": False, "deleted": True} and db.one("select data->>'name' from clients where id = 'zzgone'") == "ZZ Gone", "   a deleted client: {ok:false, deleted}, not brought back")

    # ---------- 3. version and merge_meta
    print("3. version, merge_meta")
    v0 = int(db.one("select version from clients where id = 'zzc1'"))
    res = call(db, UA, "client", "zzc1", v0, {"pan": "ZZZZZ1234Z"}, [], {}, "pA")
    meta = json.loads(db.one("select merge_meta::text from clients where id = 'zzc1'"))
    ok(res["ok"] and res["version"] == v0 + 1 and res["changed_since_base"] is False, "   a save: version %d -> %d, not changed since its base" % (v0, res["version"]))
    ok(meta.get("pan", {}).get("u") == UA and meta["pan"].get("o") == "pA" and meta["pan"].get("v") == v0 + 1 and "name" not in meta, "   the changed key stamped with who and which page; the others not: " + json.dumps(meta))
    ok(db.one("select pan from clients where id = 'zzc1'") == "ZZZZZ1234Z", "   the client's own columns follow its data (pan)")
    db.sql("set role authenticated; update clients set data = data || '{\"tallyName\": \"ZZ Traders Pvt\"}' where id = 'zzc1';", UB)
    meta = json.loads(db.one("select merge_meta::text from clients where id = 'zzc1'"))
    ok(db.one("select version from clients where id = 'zzc1'") == str(v0 + 2) and meta["tallyName"]["u"] == UB and meta["tallyName"]["o"] is None,
       "   an older page's PATCH bumps the version too, stamped with who (no page)")
    db.sql("set role authenticated; update clients set data = data where id = 'zzc1';", UB)
    ok(db.one("select version from clients where id = 'zzc1'") == str(v0 + 2), "   an update that changes nothing keeps the version")
    r = raises(lambda: db.sql("set role authenticated; update clients set version = 99 where id = 'zzc1';", UA))
    r2 = raises(lambda: db.sql("set role authenticated; update records set merge_meta = '{}' where kind = 'firm';", UA))
    ok(r and "permission denied" in r and r2 and "permission denied" in r2, "   authenticated cannot write version or merge_meta")
    res = call(db, UA, "client", "zzc1", 1, {"pan": "ZZZZZ1234Z"}, [], {"pan": ""}, "pA")
    ok(res["ok"] and res["version"] == v0 + 2 and res["changed_since_base"] is True and not res["conflicts"], "   a save that changes nothing: no write, the version as it is, said changed since an old base")
    db.sql("insert into records (firm_id, client_id, kind, id, data) values ('%s', 'zzc1', 'entry', 'zze1', '{\"billNo\": \"ZZ/1\"}'); update records set data = '{\"billNo\": \"ZZ/2\"}' where id = 'zze1';" % F1)
    ok(db.one("select version::text || coalesce(merge_meta::text, '-') from records where id = 'zze1'") == "0-", "   records other than the firm's are not versioned (no trigger work on bills and bank lines)")

    # ---------- 4. a conflict
    print("4. a conflict")
    setfirm(db, {"firmName": "ZZ Associates", "ledTpl": {"rent": "ZZ Rent"}, "sheetPicks": {"x": 1}})
    base = firm_data(db)
    ra = call(db, UA, "firm", "firm", 0, {"ledTpl": {"rent": "ZZ Rent (Asha)"}, "sheetPicks": {"x": 2}}, [], {"ledTpl": base["ledTpl"], "sheetPicks": base["sheetPicks"]}, "pageA")
    rb = call(db, UB, "firm", "firm", 0, {"ledTpl": {"rent": "ZZ Rent (Rahul)"}, "firmName": "ZZ Associates LLP"}, [], {"ledTpl": base["ledTpl"], "firmName": base["firmName"]}, "pageB")
    d = firm_data(db)
    ok(d == {"firmName": "ZZ Associates LLP", "ledTpl": {"rent": "ZZ Rent (Rahul)"}, "sheetPicks": {"x": 2}}, "   A's other change (sheetPicks) and B's (firmName) both kept; the same setting: B's, the later")
    ok(not ra["conflicts"] and [c["path"] for c in rb["conflicts"]] == ["ledTpl.rent"] and rb["conflicts"][0]["theirs"] == "ZZ Rent (Asha)" and rb["conflicts"][0]["lost_by"] == UA,
       "   B is told it replaced A's value: " + json.dumps(rb["conflicts"]))
    log = db.rows("select tbl, row_id, key, path, theirs::text, mine::text, base::text, lost_by::text, lost_origin, won_by::text, won_origin from record_merge_log order by id desc limit 1")[0]
    ok(log["path"] == "ledTpl.rent" and log["theirs"] == '"ZZ Rent (Asha)"' and log["mine"] == '"ZZ Rent (Rahul)"' and log["base"] == '"ZZ Rent"' and log["lost_by"] == UA and log["lost_origin"] == "pageA"
       and log["won_by"] == UB and log["won_origin"] == "pageB" and log["key"] == "ledTpl", "   both values logged, with who and which page lost and won: " + json.dumps(log))
    ok(db.one("set role authenticated; select count(*) from record_merge_log where lost_origin = 'pageA'", UA) == "1", "   A reads its own firm's row by its page (as the app does)")
    ok(db.one("set role authenticated; select count(*) from record_merge_log", UX) == "0", "   another firm's member reads none of it (RLS)")
    ok("permission denied" in (raises(lambda: db.sql("set role authenticated; insert into record_merge_log (firm_id, tbl, row_id, key, path) values ('%s', 'firm', 'firm', 'x', 'x');" % F1, UA)) or ""), "   nobody writes the log through the API")
    big = "z" * 70000
    setfirm(db, {"firmName": "ZZ Associates", "crossBook": "small"})
    call(db, UA, "firm", "firm", None, {"crossBook": big}, [], {"crossBook": "old"}, "pageA")
    t = json.loads(db.one("select mine::text from record_merge_log order by id desc limit 1"))
    ok(t.get("truncated") is True and t.get("bytes", 0) > 65536 and len(t.get("md5", "")) == 32, "   a large value is logged as its size and md5, not the value")
    setfirm(db, {"firmName": "ZZ Associates", "ledTpl": "small"})
    res = call(db, UA, "firm", "firm", None, {"ledTpl": "y" * 1500}, [], {"ledTpl": "old"}, "pageA")
    t = json.loads(db.one("select mine::text from record_merge_log order by id desc limit 1"))
    ok(t.get("truncated") is True and res["conflicts"][0]["mine"].get("truncated") is True and res["data"]["ledTpl"] == "y" * 1500,
       "   over 1 KB: only its size and md5 in the log and the answer's conflict (the record itself keeps the value)")
    n0 = int(db.one("select count(*) from record_merge_log"))
    setfirm(db, {"firmName": "ZZ Associates", "rules": {"r%d" % i: "a" for i in range(70)}})
    res = call(db, UB, "firm", "firm", None, {"rules": {"r%d" % i: "b" for i in range(70)}}, [], {"rules": {"r%d" % i: "o" for i in range(70)}}, "pageB")
    rows = db.rows("select key, path, mine::text from record_merge_log where id > (select max(id) - 51 from record_merge_log) order by id")
    ok(int(db.one("select count(*) from record_merge_log")) - n0 == 51 and rows[-1]["key"] == "*" and json.loads(rows[-1]["mine"]) == {"more": 20}
       and len(res["conflicts"]) == 50 and res["more_conflicts"] == 20, "   70 conflicts in one save: 50 rows and one saying 20 more (the answer: 50, more_conflicts 20)")
    setfirm(db, {"firmName": "ZZ Associates", "a": 1})
    call(db, UA, "firm", "firm", None, {"a": 2}, [], {"a": 1}, "bad origin <script>")
    call(db, UB, "firm", "firm", None, {"a": 3}, [], {"a": 1}, "pageB")
    ok(db.one("select coalesce(lost_origin, '(none)') from record_merge_log order by id desc limit 1") == "(none)", "   a page id that is not a plain label is not kept (only [A-Za-z0-9_-], 40 at most)")
    # the purge: 90 days, and the rows of a removed client
    db.sql("insert into record_merge_log (at, firm_id, tbl, row_id, key, path) values (now() - interval '91 days', '%s', 'firm', 'firm', 'zzold', 'zzp'), (now(), '%s', 'client', 'zzgone', 'name', 'zzp'), (now(), '%s', 'client', 'zzc1', 'name', 'zzp');" % (F1, F1, F1))
    n = db.one("select public.record_merge_log_purge()")
    left_ = db.one("select string_agg(key || ':' || row_id, ',') from record_merge_log where path = 'zzp'")
    ok(n == "2" and left_ == "name:zzc1", "   the purge: a row over 90 days and the rows of a removed client go; a live client's stay (%s gone)" % n)
    ok(db.one("select has_function_privilege('authenticated', 'public.record_merge_log_purge()', 'execute')") == "f", "   the purge: nobody through the API")

    # ---------- 5. the tables' guards through record_merge
    print("5. the guards of migrations 19 and 30")
    db.sql(pg_stand.migration_body(os.path.join(ROOT, "server", "security", "migration-19-sync-guard.sql")))
    db.sql(pg_stand.migration_body(os.path.join(ROOT, "server", "security", "migration-30-client-keys-kept.sql")))
    setfirm(db, {"firmName": "ZZ Associates", "rules": {"a": 1}})
    res = call(db, UA, "firm", "firm", None, {"firmName": ""}, [], {"firmName": "ZZ Associates"})
    ok(firm_data(db)["firmName"] == "ZZ Associates" and res["data"]["firmName"] == "ZZ Associates", "   the firm's filled name is never emptied (sync guard), and the answer says what the server kept")
    res = call(db, UA, "client", "zzc1", None, {}, ["gst"], {"gst": {"igst": "ZZ IGST"}})
    ok("gst" in json.loads(db.one("select data::text from clients where id = 'zzc1'")) and "gst" in res["data"], "   a client's top-level key is not dropped (keys kept), and the answer has it")

    # ---------- 6. two at the same moment
    print("6. two saves at the same moment")
    setfirm(db, {"firmName": "ZZ Associates", "a": 0, "b": 0})
    held = "set fincom.uid = '%s'; set role authenticated; begin; select public.record_merge('firm', 'firm', null, '{\"a\": 1}'::jsonb, '{}'::text[], '{\"a\": 0}'::jsonb, 'pA'); select pg_sleep(2); commit;" % UA
    p1 = subprocess.Popen(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", held],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    time.sleep(0.7); t0 = time.time()
    res = call(db, UB, "firm", "firm", None, {"b": 2}, [], {"b": 0}, "pB"); waited = time.time() - t0
    p1.wait(timeout=30)
    ok(p1.returncode == 0 and waited > 0.8 and firm_data(db) == {"firmName": "ZZ Associates", "a": 1, "b": 2} and res["data"].get("a") == 1,
       "   the second waited for the first's lock (%.1f s) and merged over it: both kept" % waited)

    # a save waiting longer than 3 s for another's lock gives up (55P03): no save holds the row for long
    held = held.replace("pg_sleep(2)", "pg_sleep(4.5)")
    p1 = subprocess.Popen(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", held],
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    time.sleep(0.7); t0 = time.time()
    r = raises(lambda: call(db, UB, "firm", "firm", None, {"b": 5}, [], {"b": 2}, "pB")); waited = time.time() - t0
    p1.wait(timeout=30)
    ok(r and "lock timeout" in r and 2.5 < waited < 4.2, "   waiting for another save's lock: given up after %.1f s (lock timeout), sent again by the app" % waited)
    # the deadline: 5 s after the statement began, the merge stops (57014) and the transaction rolls back
    r = raises(lambda: db.sql("do $$ begin perform pg_sleep(5.2); perform public.record_merge_val('1', '2', '3', 'x', 1); end $$;"))
    ok(r and "took too long" in r, "   the merge's own deadline: 5 s into the statement it stops")
    # a long list merged set by set, not item by item onto a growing list
    big_b = [{"id": "x%d" % i, "v": 0} for i in range(20000)]
    big_c = big_b + [{"id": "c%d" % i, "v": 1} for i in range(200)]
    big_n = [dict(x, v=2) if i % 1000 == 0 else x for i, x in enumerate(big_b)] + [{"id": "n%d" % i, "v": 3} for i in range(200)]
    setfirm(db, {"firmName": "ZZ Associates", "postLog": big_c})
    t0 = time.time(); res = call(db, UA, "firm", "firm", None, {"postLog": big_n}, [], {"postLog": big_b}, "pA"); took = time.time() - t0
    ok(res["ok"] and len(res["data"]["postLog"]) == 20400 and not res["conflicts"] and took < 4, "   a list of 20,000 items, both sides adding and one changing: merged in %.2f s, all kept" % took)

    # ---------- 7. grants
    print("7. grants")
    fn = "public.record_merge(text, text, bigint, jsonb, text[], jsonb, text)"
    g = lambda role, f: db.one("select has_function_privilege('%s', '%s', 'execute')" % (role, f))
    ok(g("authenticated", fn) == "t" and g("anon", fn) == "f", "   record_merge: authenticated yes, anon no")
    helpers = ["public.record_merge_val(jsonb, jsonb, jsonb, text, int)", "public.record_merge_key(jsonb)", "public.record_merge_objlist(jsonb)", "public.record_merge_small(jsonb)", "public.record_merge_stamp()"]
    ok(all(g(r, h) == "f" for r in ("anon", "authenticated") for h in helpers), "   the helpers: nobody through the API")
    ok(db.one("select prosecdef and proconfig::text like '%%search_path=public, pg_temp%%' from pg_proc where proname = 'record_merge'") == "t", "   record_merge: SECURITY DEFINER, search_path public, pg_temp")
    privs = db.one("select string_agg(privilege_type, ',' order by privilege_type) from information_schema.role_table_grants where table_name = 'record_merge_log' and grantee in ('anon', 'authenticated')")
    ok(privs == "SELECT", "   record_merge_log: authenticated SELECT only (%s)" % privs)
finally:
    db.stop()
    if MADE: shutil.rmtree(TMP, ignore_errors=True)       # only the folder this run made
print("\nFAILED: %d" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
