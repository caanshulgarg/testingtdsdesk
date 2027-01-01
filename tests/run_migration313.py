"""python3 tests/run_migration313.py - server/security/subusers/migration-313-subusers-on.sql (01-Jan-2027, branch
next-quick-subusers-on). The owner approved sub-users for every firm: the console flag "subusers" (feature_flags, 123)
goes default_on = true; a firm rule false (the console's Flags page) still switches one firm off.
On a throwaway PostgreSQL (pg_stand, port 31313 unless PG313_PORT; never a real database). Made-up firms only.
  0. the file: one transaction, lock_timeout 3 s; no drop/delete/alter; touches only the 'subusers' row
  1. without the sub-users database work (286-290): refuses, nothing changed
  2. with it: default_on true; a firm with no rule gets it ('default'); a firm rule false keeps that firm off; runs twice
RED before the file exists (0 fails)."""
import os, re, sys
os.environ["TMPDIR"] = os.environ.get("PG313_DIR") or "/tmp/reup313"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M = os.path.join(HERE, "..", "server", "security", "subusers", "migration-313-subusers-on.sql")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M).read() if os.path.exists(M) else ""
code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
print("== 0. the file")
ok(re.search(r"^begin;\s*\nset local lock_timeout = '3s';", text, re.M) is not None and text.rstrip().endswith("commit;"), "one transaction, lock_timeout 3 s")
ok(text and not re.search(r"\b(drop|truncate|delete\s+from|alter\s+table|create\s+table)\b", code), "no drop, delete or table change")
ok(text and set(re.findall(r"'([a-z_.]+)'", re.sub(r"\$g\$.*?\$g\$", "", code, flags=re.S))) <= {"subusers", "3s"}, "only the 'subusers' flag row")
ok(not re.search(r"supabase\.co|https?://|qbocskai", text.lower()), "names no real database")
if not text:
    print("\n%d FAIL (no migration 313)" % len(fails)); sys.exit(1)

# 123's flag tables and flags_resolve as on staging (read 01-Jan-2027)
FLAGS = r"""
create table public.feature_flags (key text primary key, description text not null default '', default_on boolean not null default false,
  created_at timestamptz not null default now(), updated_by uuid, updated_at timestamptz not null default now());
create table public.feature_flag_rules (id bigint generated always as identity primary key, flag_key text not null references public.feature_flags (key),
  scope text not null check (scope in ('plan', 'firm')), target_id uuid not null, value boolean not null, until timestamptz, unique (flag_key, scope, target_id));
create function public.flags_resolve(p_firm uuid, p_plan uuid) returns table(key text, value boolean, why text) language sql stable as $f$
  select f.key, coalesce(fr.value, pr.value, f.default_on),
         case when fr.value is not null then 'firm' when pr.value is not null then 'plan' else 'default' end
    from public.feature_flags f
    left join public.feature_flag_rules fr on fr.flag_key = f.key and fr.scope = 'firm' and p_firm is not null and fr.target_id = p_firm and (fr.until is null or fr.until > now())
    left join public.feature_flag_rules pr on pr.flag_key = f.key and pr.scope = 'plan' and p_plan is not null and pr.target_id = p_plan and (pr.until is null or pr.until > now())
$f$;
insert into public.feature_flags (key, description) values ('subusers', 'old words'), ('zoho_books', 'Zoho');
"""
# what 286-290 leave, as far as 313 asks for it
SUB = r"""
create table public.clients (id text, firm_id uuid);
alter table public.clients enable row level security;
create table public.member_clients (firm_id uuid, user_id uuid, client_id text, taken_at timestamptz);
create function public.my_clients() returns setof text language sql stable as $f$ select client_id from public.member_clients where user_id = auth.uid() and taken_at is null $f$;
create function public.access_ask_dismiss(p_ask bigint) returns jsonb language sql as $f$ select '{}'::jsonb $f$;
create policy clients_read on public.clients for select using (id = any (array(select public.my_clients())));
"""
A, B = "aaaaaaaa-0000-4000-8000-000000000313", "bbbbbbbb-0000-4000-8000-000000000313"
db = pg_stand.start(int(os.environ.get("PG313_PORT") or 31313))
try:
    db.sql(FLAGS)
    db.sql("insert into public.feature_flag_rules (flag_key, scope, target_id, value) values ('subusers', 'firm', '%s', false)" % B)
    run = lambda: db.sql(text)
    flag = lambda firm: db.rows("select value, why from public.flags_resolve('%s', null) where key = 'subusers'" % firm)[0]
    print("== 1. without 286-290")
    try: run(); refused = ""
    except RuntimeError as e: refused = str(e)
    ok("313:" in refused, "refuses with 313's words (%s)" % refused.strip().splitlines()[-1][:120] if refused else "refuses")
    ok(db.one("select default_on from public.feature_flags where key = 'subusers'") == "f", "nothing changed")
    print("== 2. with 286-290")
    db.sql(SUB); run()
    ok(db.one("select default_on from public.feature_flags where key = 'subusers'") == "t", "default_on true")
    ok(flag(A) == {"value": "t", "why": "default"}, "a firm with no rule: on (default)")
    ok(flag(B) == {"value": "f", "why": "firm"}, "a firm rule false: still off for that firm")
    ok(db.one("select default_on from public.feature_flags where key = 'zoho_books'") == "f", "another flag untouched")
    ok(db.one("select count(*) from public.feature_flag_rules") == "1", "firm rules untouched")
    at = db.one("select updated_at from public.feature_flags where key = 'subusers'"); run()
    ok(db.one("select updated_at from public.feature_flags where key = 'subusers'") == at, "runs twice: the second run changes nothing")
    db.sql("delete from public.feature_flag_rules; delete from public.feature_flags where key = 'subusers'"); run()
    ok(db.one("select default_on from public.feature_flags where key = 'subusers'") == "t", "a database with no 'subusers' row gets it, on")
finally:
    db.stop(); import shutil; shutil.rmtree(db.data, ignore_errors=True)
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
print("\n%s" % ("ALL OK" if not fails else "%d FAIL" % len(fails)))
sys.exit(1 if fails else 0)
