"""python3 run_migration247_chain.py - migration 247 on the real chain (review of fe7308505): the posting queue's stand
(post_queue_stand: 32 -> ... -> 111, 142, 128, 161, 174), then 199, 200, 201, 202, 230, 240, 243, 244 and 247, then 247
again. Made-up firm and client only, on a throwaway PostgreSQL. Checked:
  - every one applies; 247 twice (idempotent);
  - 247's functions: SECURITY DEFINER, search_path public, pg_temp, lock_timeout in the three that write; EXECUTE only for
    the roles named (resolve: authenticated; resolve_all: service_role; the helpers: nobody);
  - pg_cron, the house way: one job tally-post-register-resolve, the same after a second run;
  - the trigger that refuses a duplicate's close being posted again runs before 243's unclose (name order);
  - 111's release replaced with the same signature and grants."""
import sys, os, json, glob
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import post_queue_stand as P
SQ = os.path.join(HERE, "..", "server", "tally-cloud")
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
st = P.Stand(int(os.environ.get("PG247C_PORT") or 55793))
db = st.db
try:
    db.sql("create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('fincom.role', true), '') $$;"
           "do $$ begin if not exists (select 1 from pg_roles where rolname='service_role') then create role service_role; end if; end $$;"
           "create table if not exists records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);"
           "alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists fincom_id text, add column if not exists optional boolean;"
           "create table if not exists tally_period_days (book_id uuid, firm_id uuid, day date, counted_at timestamptz, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));")
    # a stand-in pg_cron (its two functions and its table), as the house's other chain tests do
    print("  pg_cron on the stand:", db.rows("select p.oid::regprocedure::text f from pg_proc p where p.pronamespace = (select oid from pg_namespace where nspname = 'cron')"))
    db.sql("do $$ begin if to_regprocedure('cron.schedule(text,text,text)') is null then create schema if not exists cron; create table if not exists cron.job (jobid bigserial, jobname text unique, schedule text, command text);"
           " create function cron.schedule(text, text, text) returns bigint language sql as 'insert into cron.job (jobname, schedule, command) values ($1, $2, $3) on conflict (jobname) do update set schedule = excluded.schedule, command = excluded.command returning jobid'; end if;"
           " if to_regprocedure('cron.unschedule(bigint)') is null then create function cron.unschedule(bigint) returns boolean language sql as 'delete from cron.job where jobid = $1 returning true'; end if; end $$;")
    want = ("199", "200", "201", "202", "230", "240", "243", "244", "247")   # (204: speed only, its calc tables are not on this stand)
    files = sorted([f for f in glob.glob(os.path.join(SQ, "migration-*.sql")) if os.path.basename(f).split("-")[1] in want], key=lambda p: int(os.path.basename(p).split("-")[1]))
    bad = []
    for f in files:
        try: db.sql(open(f).read())
        except Exception as e: bad.append((os.path.basename(f), str(e)[-200:]))
    ok(not bad and len(files) >= len(want), "the chain applies: %s (%s)" % (", ".join(os.path.basename(f).split("-")[1] for f in files), bad))
    db.sql(open(os.path.join(SQ, "migration-247-post-register-resolve.sql")).read())
    ok(True, "247 a second time")
    fx = {r["proname"]: r for r in db.rows("""select p.proname, p.prosecdef::text sd, coalesce(array_to_string(p.proconfig, ','), '') cfg,
        coalesce((select string_agg(distinct a.grantee::regrole::text, ',' order by a.grantee::regrole::text) from aclexplode(p.proacl) a where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '') ex
        from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('tally_post_register_resolve', 'tally_post_register_resolve_for', 'tally_post_register_resolve_all',
          'tally_post_register_dup_verdicts', 'tally_post_register_line_text', 'tally_post_register_xml_tag', 'tally_post_register_xml_bank', 'tally_post_register_vlive',
          'tally_post_register_closed_guard', 'tally_post_register_release')""")}
    ok(len(fx) == 10 and all("search_path=public, pg_temp" in r["cfg"] for r in fx.values()), "every 247 function: search_path public, pg_temp (%d)" % len(fx))
    ok(all(fx[n]["sd"] == "true" for n in ("tally_post_register_resolve", "tally_post_register_resolve_for", "tally_post_register_resolve_all", "tally_post_register_dup_verdicts", "tally_post_register_release", "tally_post_register_closed_guard")),
       "SECURITY DEFINER where it reads or writes the register")
    ok(all("lock_timeout=5s" in fx[n]["cfg"] for n in ("tally_post_register_resolve", "tally_post_register_resolve_for", "tally_post_register_resolve_all")), "lock_timeout in the three that write")
    ex = {n: fx[n]["ex"] for n in fx}
    ok(ex["tally_post_register_resolve"] == "authenticated" and ex["tally_post_register_resolve_all"] == "service_role" and "authenticated" in ex["tally_post_register_release"].split(",") and "anon" not in ex["tally_post_register_release"]
       and all(ex[n] == "" for n in ("tally_post_register_resolve_for", "tally_post_register_dup_verdicts", "tally_post_register_line_text", "tally_post_register_xml_tag", "tally_post_register_xml_bank", "tally_post_register_vlive", "tally_post_register_closed_guard")),
       "EXECUTE: resolve and release for authenticated (release keeps 111's grants), resolve_all for service_role, the rest for nobody (%s)" % ex)
    jobs = db.rows("select jobname, schedule, command from cron.job where jobname like 'tally-post-register%' order by 1")
    ok([j["jobname"] for j in jobs].count("tally-post-register-resolve") == 1 and any(j["command"] == "select public.tally_post_register_resolve_all()" for j in jobs), "pg_cron: one job, the same after a second run (%s)" % jobs)
    tg = [r["tgname"] for r in db.rows("select tgname from pg_trigger where tgrelid = 'public.tally_post_register'::regclass and not tgisinternal and tgtype & 16 = 16 order by tgname")]
    ok("tally_post_register_aclosed_guard" in tg and "tally_post_register_unclose" in tg and tg.index("tally_post_register_aclosed_guard") < tg.index("tally_post_register_unclose"), "the duplicate's guard runs before 243's unclose (%s)" % tg)
finally:
    db.stop()
print("FAILED %d" % len(fails) if fails else "all passed")
raise SystemExit(1 if fails else 0)
