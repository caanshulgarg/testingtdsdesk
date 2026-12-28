"""python3 run_migration292.py - migration 292 (next-fix-srv-1228): the night's parity runs 2 books a minute in turn, and
the failed answers of pg_net kept and reported, on a throwaway PostgreSQL (pg_stand; nothing of a real database is
touched). pg_cron, pg_net and Vault are stand-ins (tables and a cron.schedule / net.http_post that only record); 209's
gst_run_post, 164's gst_share_books_all and the job's command are staging's own text (their md5 checked against the
guard's). Made-up books, clients and answers only. Checks: 292 twice (idempotent); the books taken 2 at a time, each
once before any again, none tried in the last 4 minutes, a book whose run was cut off not taken first again; each call
logged with its action; a 546 WORKER_LIMIT answer kept once with the function and action (the code only, not the body's
text); fn_health_report: function errors over the threshold, a client whose night check failed (nights of the last 7),
clients waiting for GST 3B, a failed cron job; grants; the jobs; another function of its names, a changed gst_run_post
or a changed job stops 292 with nothing changed."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "tally-cloud", "migration-292-night-batches.sql")
FA = "11111111-1111-1111-1111-111111111111"
B = ["bbbbbbbb-0292-4000-8000-00000000000%d" % i for i in range(1, 6)]
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
JOB = ("\n      select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', d.book_id) from public.gst_share_books_all(200) d));\n    ")
NIGHT = "\n  select net.http_post(\n    url := (select decrypted_secret from vault.decrypted_secrets where name = 'fincom_project_url') || '/functions/v1/assistant-night',\n    headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', (select decrypted_secret from vault.decrypted_secrets where name = 'gst_cron_key')),\n    body := jsonb_build_object('action', 'client', 'firm_id', d.firm_id, 'client_id', d.client_id),\n    timeout_milliseconds := 120000)\n  from public.night_due(null) d\n"
# staging's text (28-Dec-2026, read-only): tally_calc_version (migration 152)
CALCV = "CREATE OR REPLACE FUNCTION public.tally_calc_version(p_book uuid)\n RETURNS text\n LANGUAGE sql\n STABLE SECURITY DEFINER\n SET search_path TO 'public', 'pg_temp'\nAS $function$\n  -- every part in its place: a part with no value is the marker ~ (concat_ws would drop it and shift the rest)\n  select md5(array_to_string(array['CALC_V=152.3', b.days_at::text, b.ledgers_at::text, b.from_date::text,\n           (select array_to_string(array[count(*), max(v.alter_id), count(v.deleted_at), count(*) filter (where v.cancelled), count(*) filter (where v.optional)]::text[] || max(v.deleted_at)::text, ':', '~')\n              from tally_vouchers v where v.book_id = b.book_id),\n           (select array_to_string(array[count(*), sum(hashtext(array_to_string(array[l.name, l.parent, l.open::text, l.chain::text, l.primary_group, l.merged_into, (l.deleted_at is null)::text], '~', '^'))::bigint)]::text[], ':', '~')\n              from tally_ledgers l where l.book_id = b.book_id),\n           (select array_to_string(array[count(*), sum(hashtext(g.name || '~' || coalesce(g.parent, '^'))::bigint)]::text[], ':', '~') from tally_groups g where g.book_id = b.book_id),\n           (select array_to_string(array[count(*), sum(hashtext(d.ledger)::numeric * d.amount)]::text[], ':', '~') from tally_ledger_day d where d.book_id = b.book_id and d.merged_into is null),\n           (select array_to_string(array[count(*), sum(hashtext(x.ledger || '|' || coalesce(x.name, '') || '|' || coalesce(x.type, ''))::numeric * x.amount + coalesce(x.credit_days, 0))]::text[], ':', '~')\n              from tally_bills x where x.book_id = b.book_id),\n           (select array_to_string(array[count(*)::text, max(i.seq)::text, max(i.updated_at)::text], ':', '~') from client_book_items i\n             where i.firm_id = b.firm_id and i.client_id = b.client_id and i.key = 'map'),\n           -- 152: the work its parts read, each a count, the highest change and an order-free sum of row hashes\n           (select array_to_string(array[count(*)::text, max(i.seq)::text, max(i.updated_at)::text,\n                     sum(hashtext(i.key || '~' || i.item || '~' || coalesce(i.data::text, '^') || '~' || i.deleted::text)::bigint)::text], ':', '~') from client_book_items i\n             where i.firm_id = b.firm_id and i.client_id = b.client_id and i.key in ('ledInfo', 'msme', 'fs', 'misCfg', 'challans')),\n           (select coalesce(md5((c.data -> 'choices')::text), '^') from clients c where c.firm_id = b.firm_id and c.id::text = b.client_id)], '|', '~'))\n    from tally_books b where b.book_id = p_book;\n$function$\n;\n"
# staging's text (28-Dec-2026, read-only): gst_run_post (migration 209) and gst_share_books_all (164)
STAGING = r"""
create or replace function public.gst_run_post(p_bodies jsonb[])
 returns integer language plpgsql security definer set search_path to 'public', 'pg_temp'
AS $function$
declare u text; k text; b jsonb; n integer := 0;
begin
  if coalesce(array_length(p_bodies, 1), 0) = 0 then return 0; end if;      -- nothing to send: the vault is not read
  select max(s.decrypted_secret) filter (where s.name = 'fincom_project_url'), max(s.decrypted_secret) filter (where s.name = 'gst_cron_key')
    into u, k from vault.decrypted_secrets s where s.name in ('fincom_project_url', 'gst_cron_key');
  if u is null or k is null then raise notice 'gst_run_post: Vault has no fincom_project_url or gst_cron_key'; return 0; end if;
  foreach b in array p_bodies loop
    perform net.http_post(url := u || '/functions/v1/gst-run', headers := jsonb_build_object('Content-Type', 'application/json', 'x-cron-key', k), body := b);
    n := n + 1;
  end loop;
  return n;
end $function$;
comment on function public.gst_run_post(jsonb[]) is 'gst share sweep (migration 209)';
create or replace function public.gst_share_books_all(p_n integer DEFAULT 200)
 returns table(book_id uuid) language sql stable security definer set search_path to 'public', 'pg_temp'
AS $function$
  select b.book_id from tally_books b
   where b.client_id is not null and exists (select 1 from gst_month m where m.book_id = b.book_id)
   order by (select max(p.at) from calc_parity p where p.book_id = b.book_id) nulls first, b.book_id
   limit greatest(1, least(coalesce(p_n, 200), 500));
$function$;
"""
db = pg_stand.start(int(os.environ.get("PG292_PORT") or 55792))
try:
    db.sql("""
      do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if;
                  if not exists (select 1 from pg_roles where rolname = 'ml_worker') then create role ml_worker; end if; end $$;
      -- Supabase's default: new tables and functions granted to the API roles (292 must take that back)
      alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
      alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
      create schema cron; create schema net; create schema vault;
      create table cron.job (jobid bigserial primary key, jobname text unique, schedule text, command text, active boolean default true);
      create table cron.job_run_details (runid bigserial, jobid bigint, status text, return_message text, start_time timestamptz, end_time timestamptz);
      create function cron.schedule(n text, s text, c text) returns bigint language sql as $$
        insert into cron.job (jobname, schedule, command) values (n, s, c) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid $$;
      create table net.http_request_queue (id bigserial primary key, url text, body jsonb, timeout_ms integer);
      create table net._http_response (id bigint, status_code integer, content_type text, headers jsonb, content text, timed_out boolean, error_msg text, created timestamptz not null default now());
      create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds integer default 5000) returns bigint
        language sql as $$ insert into net.http_request_queue (url, body, timeout_ms) values (url, body, timeout_milliseconds) returning id $$;
      create table vault.decrypted_secrets (name text, decrypted_secret text);
      insert into vault.decrypted_secrets values ('fincom_project_url', 'https://made-up.local'), ('gst_cron_key', 'made-up-key');
      create table clients (id text, firm_id uuid, name text, deleted boolean default false, data jsonb);
      -- the columns tally_calc_version reads, as on staging
      alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists irn text, add column if not exists gst_reg_type text,
        add column if not exists gst_nature text, add column if not exists gst_taxability text, add column if not exists gst_supply text, add column if not exists gst_rcm boolean,
        add column if not exists gst_ineligible boolean, add column if not exists gst_mixed boolean, add column if not exists gst_alter_id bigint;
      alter table tally_ledgers add column if not exists deleted_at timestamptz;
      alter table tally_ledger_day add column if not exists merged_into text;
      create table if not exists tally_groups (book_id uuid, name text, parent text);
      create table if not exists tally_bills (book_id uuid, guid text, ledger text, name text, type text, amount numeric, credit_days integer);
      create table gst_month (book_id uuid, ym text, reg text);
      create table calc_parity (book_id uuid, calc text, ym text, reg text, ok boolean, at timestamptz default now());
      create table night_runs (id bigserial, firm_id uuid, client_id text, night date, status text, tries integer default 1, why text, started_at timestamptz default now(), finished_at timestamptz);
      create table gst_calc_queue (firm_id uuid, client_id text, wanted_at timestamptz, too_big boolean default false);
    """)
    db.sql(STAGING); db.sql(CALCV)
    db.sql("insert into cron.job (jobname, schedule, command) values ('assistant-night-a', '30-50/10 20 * * *', %s), ('assistant-night-b', '*/10 21-23 * * *', %s)" % (("'" + NIGHT.replace("'", "''") + "'",) * 2))
    mv = db.one("select md5(prosrc) from pg_proc where proname = 'tally_calc_version'"), db.one("select string_agg(distinct md5(command), ',') from cron.job where jobname like 'assistant-night-%'")
    ok(mv == ("582f7077f3a52083878939c1684a9f55", "759f369c8f9ebe27c373d2f472689db7"), "the fixtures are staging's text: tally_calc_version and assistant-night's jobs match 292's guard (%s)" % (mv,))
    db.sql("insert into cron.job (jobname, schedule, command) values ('gst-share-parity', '*/5 20-23 * * *', %s)" % ("'" + JOB.replace("'", "''") + "'"))
    md = db.rows("select md5(prosrc) m from pg_proc where proname = 'gst_run_post'")[0]["m"], db.one("select md5(command) from cron.job where jobname = 'gst-share-parity'")
    ok(md == ("74c3620b1238004afbf6816b314c5938", "5d32b1356c05a035c3a2606417ca0aeb"), "the fixtures are staging's text: gst_run_post and the job's command match 292's guard (%s)" % (md,))
    for i, b in enumerate(B):
        db.sql("insert into tally_books (book_id, firm_id, client_id, company) values ('%s', '%s', 'c%d', 'Demo Book %d'); insert into gst_month values ('%s', '202604', '07')" % (b, FA, i, i, b))
    db.sql("insert into clients values ('c1', '%s', 'Demo Traders', false), ('c2', '%s', 'Demo Exports', false)" % (FA, FA))
    MR = open(os.path.join(HERE, "..", "server", "ml-nightly", "morning-report.sql")).read()
    MR = MR[MR.index("-- Server health"):]
    ok(db._psql([], MR).strip() == "", "morning-report.sql's server health section: left out on a database without 292 (psql's \\if)")
    db.sql(open(M).read()); db.sql(open(M).read())
    ok(db.one("select count(*) from cron.job where jobname in ('gst-share-parity', 'fn-http-errors-capture')") == "2", "292 runs twice (safe twice)")
    job = db.rows("select schedule, command from cron.job where jobname = 'gst-share-parity'")[0]
    ok(job["schedule"] == "* 20-23 * * *" and "gst_share_books_parity(2)" in job["command"] and "gst_run_post(" in job["command"], "the parity job: every minute 20:00-24:00 UTC, 2 books a call (%s)" % job["schedule"])
    ok(db.one("select schedule from cron.job where jobname = 'fn-http-errors-capture'") == "*/5 * * * *", "the capture job every 5 minutes")
    # 0. tally_calc_version: an entry re-read with the same alter_id but another HSN, rate or GST type moves it
    db.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, gst_reg_type) values ('%s', '%s', 'g1', '2026-05-02', 7, 'Purchase', 'Regular');"
           "insert into tally_lines (book_id, firm_id, guid, day, ledger, amount, hsn, rate) values ('%s', '%s', 'g1', '2026-05-02', 'Demo Purchase', -1000, '8471', 18)" % (B[0], FA, B[0], FA))
    V = lambda: db.one("select public.tally_calc_version('%s')" % B[0])
    v0 = V(); db.sql("update tally_lines set hsn = '8473' where guid = 'g1'"); v1 = V(); db.sql("update tally_lines set rate = 12 where guid = 'g1'"); v2 = V()
    db.sql("update tally_vouchers set gst_reg_type = 'Composition' where guid = 'g1'"); v3 = V(); db.sql("update tally_vouchers set gst_alter_id = 3 where guid = 'g1'"); v4 = V()
    db.sql("update tally_lines set ledger = 'Demo Purchase B' where guid = 'g1'"); v5 = V()
    ok(len({v0, v1, v2, v3, v4, v5}) == 6 and V() == v5 and db.one("select alter_id from tally_vouchers where guid = 'g1'") == "7",
       "tally_calc_version moves on an HSN, rate, GST type, gst_alter_id or ledger change with the same alter_id, and stays put otherwise")
    ok("CALC_V=292.1" in db.one("select prosrc from pg_proc where proname = 'tally_calc_version'"), "CALC_V 292.1")
    # assistant-night: one client a call every 2 minutes, the body and its 120 s as they were
    nj = {r["jobname"]: r for r in db.rows("select jobname, schedule, command from cron.job where jobname like 'assistant-night-%'")}
    ok(nj["assistant-night-a"]["schedule"] == "30-58/2 20 * * *" and nj["assistant-night-b"]["schedule"] == "*/2 21-23 * * *"
       and all(nj[k]["command"] == NIGHT.replace("night_due(null)", "night_due(1)") for k in nj), "assistant-night's jobs: night_due(1) every 2 minutes, nothing else in the command changed")
    # 1. the books in turn
    picks = [sorted(r["book_id"] for r in db.rows("select book_id from public.gst_share_books_parity(2)")) for _ in range(3)]
    flat = [x for p in picks for x in p]
    ok([len(p) for p in picks] == [2, 2, 1] and sorted(flat) == sorted(B), "2 books a call, each once before any again, none tried in the last 4 minutes (%s)" % [len(p) for p in picks])
    ok(db.rows("select book_id from public.gst_share_books_parity(2)") == [], "every book tried in the last 4 minutes: none (a run may still be going)")
    # a run cut off writes no parity: the book whose run was cut off is NOT first again (the others have parity rows now)
    db.sql("update gst_parity_tries set tried_at = now() - interval '10 minutes' - (ascii(right(book_id::text, 1)) - 48) * interval '1 second'")
    db.sql("insert into calc_parity (book_id, calc, ym, reg, ok) select book_id, 'gst-share', '202604', '07', true from tally_books where book_id <> '%s'" % B[0])
    nxt = [r["book_id"] for r in db.rows("select book_id from public.gst_share_books_parity(2)")]
    ok(B[0] not in nxt and len(nxt) == 2 and set(nxt) == {B[4], B[3]}, "the least recently tried first, not the book with no parity yet (its run cut off) every time (%s)" % nxt)
    ok(db.one("select tries from gst_parity_tries where book_id = '%s'" % B[4]) == "2", "each take counted (tries)")
    # 2. the calls logged, the failed answers kept once
    n = db.one("select public.gst_run_post(array(select jsonb_build_object('action', 'share_parity', 'book_id', b) from unnest(array['%s', '%s']::uuid[]) b))" % (B[0], B[1]))
    log = db.rows("select l.id, l.fn, l.what from net_call_log l join net.http_request_queue q on q.id = l.id order by l.id")
    ok(db.one("select string_agg(distinct timeout_ms::text, ',') from net.http_request_queue") == "120000", "gst_run_post waits up to 120 s for gst-run (not pg_net's 5 s)")
    ok(n == "2" and [x["what"] for x in log] == ["share_parity " + B[0], "share_parity " + B[1]] and all(x["fn"] == "gst-run" for x in log), "each call gst_run_post makes logged: its request id, gst-run, the action and book")
    ids = [x["id"] for x in log]
    db.sql("insert into net._http_response (id, status_code, content) values (%s, 546, '{\"code\":\"WORKER_LIMIT\",\"message\":\"Made-up client name in a message\"}'), (%s, 200, '{\"ok\":true}')" % (ids[0], ids[1]))
    db.sql("insert into net._http_response (id, status_code, content, timed_out) select 9000 + g, case when g = 6 then null else 546 end, '{\"code\":\"WORKER_LIMIT\"}', g = 6 from generate_series(1, 6) g")
    c1, c2 = db.one("select public.fn_http_errors_capture()"), db.one("select public.fn_http_errors_capture()")
    e = db.rows("select fn, what, status, code, timed_out from fn_http_errors where id = %s" % ids[0])
    ok(c1 == "7" and c2 == "0" and e == [{"fn": "gst-run", "what": "share_parity " + B[0], "status": "546", "code": "WORKER_LIMIT", "timed_out": "f"}],
       "a 546 kept once with its function, action and code (%s, then %s); the 200 not kept" % (c1, c2))
    ok(db.one("select count(*) from fn_http_errors where code ~* 'client|name|message'") == "0", "the answer's text is not kept, only its code")
    # 3. the report
    db.sql("""insert into night_runs (firm_id, client_id, night, status, tries, why) values
        ('%s', 'c1', current_date - 1, 'failed', 3, 'not reached tonight'), ('%s', 'c1', current_date, 'failed', 3, 'not reached tonight'),
        ('%s', 'c2', current_date, 'ok', 1, null);
      insert into gst_calc_queue values ('%s', 'c1', now() - interval '3 days', false), ('%s', 'c2', now() - interval '1 hour', false);
      insert into cron.job_run_details (jobid, status, return_message, start_time) select jobid, 'failed', 'job startup timeout', now() - interval '1 hour' from cron.job where jobname = 'gst-share-parity'""" % (FA, FA, FA, FA, FA))
    rep = db.rows("set role ml_worker; select * from public.fn_health_report(24, 5)")
    by = {(r["check_name"], r["subject"]): r for r in rep}
    ok(("function errors", "(a call not logged)") in by and by[("function errors", "(a call not logged)")]["n"] == "6" and "546 WORKER_LIMIT" in by[("function errors", "(a call not logged)")]["detail"]
       and "timeout" in by[("function errors", "(a call not logged)")]["detail"] and ("function errors", "gst-run share_parity") not in by,
       "function errors: 6 unlogged calls (546 and a timeout) over the threshold of 5; gst-run's single 546 under it (%s)" % [k for k in by])
    ok(by.get(("night check failed", "Demo Traders"), {}).get("n") == "2" and "Demo Exports" not in json.dumps(rep), "a client whose night check failed, with the nights of the last 7 (2); one that ran, not")
    ok(by.get(("gst 3b waiting", "clients waiting over a day"), {}).get("n") == "1", "clients waiting over a day for their GST 3B run (1)")
    ok(by.get(("cron job failed", "gst-share-parity"), {}).get("n") == "1", "a failed cron job")
    out = db._psql([], "set role ml_worker;\n" + MR)
    ok("WORKER_LIMIT" in out and "Demo Traders" in out and "night check failed" in out, "morning-report.sql's server health section prints the report (as ml_worker, read-only)")
    ok(any(r["check_name"] == "function errors" and r["subject"] == "gst-run share_parity" for r in db.rows("select * from public.fn_health_report(24, 1)")), "with a threshold of 1: gst-run's 546 named by function and action")
    # 4. grants
    fns = ("fn_health_report(integer,integer)", "tally_calc_version(uuid)", "gst_share_books_parity(integer)", "fn_http_errors_capture()", "gst_run_post(jsonb[])")
    pv = {r: "".join("t" if db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (r, f)) == "t" else "f" for f in fns) for r in ("anon", "authenticated", "service_role", "ml_worker")}
    ok(pv == {"anon": "fffff", "authenticated": "fffff", "service_role": "ttfff", "ml_worker": "tffff"}, "grants: the report for service_role and ml_worker, the version for service_role (as 152); the rest only pg_cron's (%s)" % pv)
    tv = {t: db.one("select has_table_privilege('authenticated', 'public.%s', 'select') or has_table_privilege('anon', 'public.%s', 'select')" % (t, t)) for t in ("gst_parity_tries", "net_call_log", "fn_http_errors")}
    ok(set(tv.values()) == {"f"}, "the new tables: no API role reads them (%s)" % tv)
    sd = db.rows("select proname, prosecdef, proconfig::text c from pg_proc where proname in ('fn_health_report', 'gst_share_books_parity', 'fn_http_errors_capture', 'gst_run_post', 'tally_calc_version') order by 1")
    ok(all(r["prosecdef"] == "t" and "search_path=public, pg_temp" in r["c"] for r in sd), "SECURITY DEFINER with search_path public, pg_temp (%s)" % [r["c"] for r in sd])
    # 5. the guards
    db.sql("create or replace function public.fn_health_report(p_hours integer default 24, p_min integer default 5) returns table (check_name text, subject text, n bigint, detail text) language sql as $$ select null::text, null::text, 0::bigint, null::text $$; comment on function public.fn_health_report(integer, integer) is 'someone else'")
    try: db.sql(open(M).read()); ok(False, "another function stops 292")
    except RuntimeError as x: ok("migration 292" in str(x) and "Nothing was changed" in str(x), "another function named fn_health_report stops 292, nothing changed")
    db.sql("comment on function public.fn_health_report(integer, integer) is 'night batches (migration 292)'")
    db.sql("update cron.job set command = 'select 1' where jobname = 'gst-share-parity'")
    try: db.sql(open(M).read()); ok(False, "a changed job stops 292")
    except RuntimeError as x: ok("gst-share-parity" in str(x) and db.one("select command from cron.job where jobname = 'gst-share-parity'") == "select 1", "a job changed since 209 stops 292, the job as it was")
    db.sql("update cron.job set command = %s where jobname = 'gst-share-parity'" % ("'" + JOB.replace("'", "''") + "'"))
    db.sql(STAGING.replace("n := n + 1;", "n := n + 2;"))
    try: db.sql(open(M).read()); ok(False, "a changed gst_run_post stops 292")
    except RuntimeError as x: ok("gst_run_post is not the text" in str(x) and "n := n + 2;" in db.one("select prosrc from pg_proc where proname = 'gst_run_post'") and db.one("select count(*) from cron.job where command like '%%gst_share_books_all(200)%%'") == "1", "a gst_run_post changed since 209 stops 292, nothing changed")
    db.sql(STAGING)
    db.sql("update cron.job set command = replace(command, 'night_due(1)', 'night_due(5)') where jobname = 'assistant-night-a'")
    try: db.sql(open(M).read()); ok(False, "a changed assistant-night job stops 292")
    except RuntimeError as x: ok("assistant-night-a" in str(x) and "night_due(5)" in db.one("select command from cron.job where jobname = 'assistant-night-a'"), "an assistant-night job changed since stops 292, nothing changed")
    db.sql("update cron.job set command = %s where jobname = 'assistant-night-a'" % ("'" + NIGHT.replace("'", "''") + "'"))
    db.sql(CALCV.replace("CALC_V=152.3", "CALC_V=999").replace("$function$\n", "$function$\n", 1)); db.sql("comment on function public.tally_calc_version(uuid) is null")
    try: db.sql(open(M).read()); ok(False, "a changed tally_calc_version stops 292")
    except RuntimeError as x: ok("tally_calc_version is not the text" in str(x), "a tally_calc_version changed since 152 stops 292, nothing changed")
finally:
    db.stop()
print("\n" + ("FAIL: %d failed" % len(fails) if fails else "PASS: 0 failed"))
sys.exit(1 if fails else 0)
