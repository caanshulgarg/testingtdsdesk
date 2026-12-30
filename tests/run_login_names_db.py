#!/usr/bin/env python3
"""python3 tests/run_login_names_db.py [--applied] - migration 303 (login names) on STAGING (qbocskaiewaxqcvaunzc), in one
transaction that is always rolled back (it ends by raising its results): an owner may name a login; a member who is not an
owner, a caller with no person and anon are refused; bad codes, long names and HTML are refused; empty removes; the read
gives only the caller's firm's names. Without --applied the migration's own text runs first inside the same transaction
(a dry run); with --applied it tests what is on staging. Exits 1 on a failure."""
import json, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
MIG = os.path.join(HERE, "..", "server", "tally-cloud", "migration-303-login-names.sql")
URL = "https://api.supabase.com/v1/projects/qbocskaiewaxqcvaunzc/database/query"


def q(sql):
    r = subprocess.run(["curl", "-s", "-X", "POST", URL, "-H", "Authorization: Bearer dummy", "-H", "Content-Type: application/json",
                        "--cacert", "/root/.ccr/ca-bundle.crt", "-d", "@-"], input=json.dumps({"query": sql}), capture_output=True, text=True)
    return r.stdout


mig = "" if "--applied" in sys.argv else "\n".join(l for l in open(MIG).read().split("\n") if l.strip() not in ("begin;", "commit;"))
CHECK = r"""
create temp table t303(owner uuid, firm uuid, other uuid) on commit drop;
insert into t303 select m.user_id, m.firm_id, (select m2.user_id from members m2 where m2.firm_id <> m.firm_id and m2.active limit 1)
  from members m where m.active and m.role = 'owner' limit 1;
grant select on t303 to authenticated, anon;
select set_config('t.res', '', true);
create function pg_temp.res(w text) returns void language sql as $$ select set_config('t.res', current_setting('t.res') || w || '; ', true) $$;
grant execute on function pg_temp.res(text) to authenticated, anon;
create function pg_temp.as_user(u uuid) returns void language sql as $$
  select set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal2')::text, true),
         set_config('request.jwt.claim.sub', coalesce(u::text, ''), true) $$;
-- the owner names a login, renames it, the name is read back
select pg_temp.as_user((select owner from t303));
set local role authenticated;
do $$ begin
  perform public.tally_login_name_set('ab3cd', '  Monu   K ');
  if (select name from public.tally_login_names() where code = 'AB3CD') = 'Monu K' then perform pg_temp.res('ok owner sets (trimmed, code upper)'); else perform pg_temp.res('FAIL owner sets'); end if;
  perform public.tally_login_name_set('AB3CD', 'Front desk');
  if (select count(*) from public.tally_login_names() where code = 'AB3CD' and name = 'Front desk') = 1 then perform pg_temp.res('ok owner renames'); else perform pg_temp.res('FAIL owner renames'); end if;
  begin perform public.tally_login_name_set('AB3CD', repeat('x', 31)); perform pg_temp.res('FAIL 31 chars taken'); exception when others then perform pg_temp.res('ok 31 chars refused'); end;
  begin perform public.tally_login_name_set('AB3CD', '<b>x</b>'); perform pg_temp.res('FAIL html taken'); exception when others then perform pg_temp.res('ok html refused'); end;
  begin perform public.tally_login_name_set('AB3CD', 'a' || chr(10) || 'b'); perform pg_temp.res('ok newline joined as a space'); exception when others then perform pg_temp.res('ok newline refused'); end;
  begin perform public.tally_login_name_set('AB3CD', 'a' || chr(8238) || 'b'); perform pg_temp.res('FAIL text-direction char taken'); exception when others then perform pg_temp.res('ok text-direction char refused'); end;
  begin perform public.tally_login_name_set('ab;--', 'x'); perform pg_temp.res('FAIL bad code taken'); exception when others then perform pg_temp.res('ok bad code refused'); end;
  begin insert into public.tally_login_names values ((select firm from t303), 'ZZZZZ', 'direct', null, now()); perform pg_temp.res('FAIL direct insert taken'); exception when others then perform pg_temp.res('ok direct table write refused'); end;
end $$;
reset role;
-- a member of another firm reads none of these names, and (not that firm's owner) cannot write into it
select pg_temp.as_user((select other from t303));
set local role authenticated;
do $$ begin
  if (select other from t303) is null then perform pg_temp.res('skip other firm (none on staging)');
  elsif not exists (select 1 from public.tally_login_names() where code = 'AB3CD' and name = 'Front desk') then perform pg_temp.res('ok other firm reads none of them');
  else perform pg_temp.res('FAIL other firm reads them'); end if;
end $$;
reset role;
-- a staff member of the same firm (made up for this transaction): refused
create temp table s303 on commit drop as select gen_random_uuid() as uid;
grant select on s303 to authenticated;
insert into auth.users (id, email) select uid, 'staff-303-test@example.invalid' from s303;
insert into members (user_id, firm_id, role, active) select uid, (select firm from t303), 'staff', true from s303;
select pg_temp.as_user((select uid from s303));
set local role authenticated;
do $$ begin
  begin perform public.tally_login_name_set('AB3CD', 'Hacked'); perform pg_temp.res('FAIL staff set a name'); exception when insufficient_privilege then perform pg_temp.res('ok staff refused'); end;
  begin perform public.tally_login_name_set('AB3CD', ''); perform pg_temp.res('FAIL staff removed a name'); exception when insufficient_privilege then perform pg_temp.res('ok staff cannot remove'); end;
  if (select name from public.tally_login_names() where code = 'AB3CD') in ('a b', 'Front desk') then perform pg_temp.res('ok staff reads the name'); else perform pg_temp.res('FAIL staff read'); end if;
end $$;
reset role;
-- no person (signed out) and anon: refused
select pg_temp.as_user(null);
set local role authenticated;
do $$ begin begin perform public.tally_login_name_set('AB3CD', 'x'); perform pg_temp.res('FAIL no person set'); exception when others then perform pg_temp.res('ok no person refused'); end; end $$;
reset role;
set local role anon;
do $$ begin begin perform public.tally_login_name_set('AB3CD', 'x'); perform pg_temp.res('FAIL anon set'); exception when insufficient_privilege then perform pg_temp.res('ok anon refused (no grant)'); end; end $$;
reset role;
-- the owner removes it with an empty name
select pg_temp.as_user((select owner from t303));
set local role authenticated;
do $$ begin perform public.tally_login_name_set('AB3CD', '   ');
  if not exists (select 1 from public.tally_login_names() where code = 'AB3CD') then perform pg_temp.res('ok empty removes'); else perform pg_temp.res('FAIL empty removes'); end if; end $$;
reset role;
do $$ begin raise exception 'RESULTS: %', current_setting('t.res'); end $$;
"""
out = q(mig + "\n" + CHECK)
m = re.search(r"RESULTS: (.*?)(?:\\n|\"|$)", out)
if not m:
    print("no results:", out[:2000]); sys.exit(1)
items = [x.strip() for x in m.group(1).split(";") if x.strip()]
for x in items:
    print("  " + x)
bad = [x for x in items if x.startswith("FAIL")]
print(("%d FAILED" % len(bad)) if bad else "all passed (rolled back: nothing kept)")
sys.exit(1 if bad or len(items) < 15 else 0)
