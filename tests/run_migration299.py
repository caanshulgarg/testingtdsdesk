"""python3 run_migration299.py - migration 299 (next-fix-trash-1229): client_trash, trash_put, trash_restore scoped to the
client, on a throwaway PostgreSQL (pg_stand; nothing of a real database is touched). Made-up firms, members and clients.
Checks: 299 twice, 17 over it then 299 again (17's firm-wide policy replaced); a changed trash_put stops 299; the owner keeps
and restores; a sub-user sees, keeps and restores only the clients given to them; a viewer cannot keep or restore; another
firm reads nothing, cannot keep for or restore another firm's client; a client not in the firm refused; restored twice
refused; anon has nothing; nobody writes or deletes the table directly; SECURITY DEFINER with search_path public, pg_temp."""
import sys, os
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
M17 = os.path.join(HERE, "..", "server", "books-sync", "migration-17-trash.sql")
M = os.path.join(HERE, "..", "server", "books-sync", "migration-299-client-trash.sql")
F1, F2 = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
OWN, SUB, VIEW, OTHER = ("aaaaaaaa-aaaa-aaaa-aaaa-%012d" % i for i in range(1, 5))
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
# staging's sub-user functions (29-Dec-2026), without mfa_ok(); auth.jwt() from the same setting as auth.uid()
STAND = r"""
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if; end $$;
create extension if not exists pgcrypto;
create or replace function auth.jwt() returns jsonb language sql stable as $$ select jsonb_build_object('sub', auth.uid(), 'email', 'u' || left(auth.uid()::text, 4) || '@x.test') $$;
create table if not exists public.clients (id text primary key, firm_id uuid, name text, deleted boolean default false);
create table if not exists public.member_clients (firm_id uuid, user_id uuid, client_id text, taken_at timestamptz);
create or replace function public.my_firm() returns uuid language sql stable security definer set search_path to 'public' as $$
  select firm_id from public.members where user_id = auth.uid() and active $$;
create or replace function public.can_write() returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (select 1 from public.members where user_id = auth.uid() and active and role in ('owner','staff')) $$;
create or replace function public.is_firm_admin() returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select exists (select 1 from public.members m where m.user_id = auth.uid() and m.active and m.role = 'owner' and m.firm_id = public.my_firm()) $$;
create or replace function public.my_clients() returns setof text language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select c.id from public.clients c where c.firm_id = public.my_firm() and public.is_firm_admin()
  union all
  select g.client_id from public.member_clients g where g.firm_id = public.my_firm() and g.user_id = auth.uid() and g.taken_at is null and not public.is_firm_admin() $$;
create or replace function public.can_see_client(p_client text) returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select public.my_firm() is not null and (public.is_firm_admin() or p_client = any(array(select public.my_clients()))) $$;
create or replace function public.can_work_client(p_client text) returns boolean language sql stable security definer set search_path to 'public', 'pg_temp' as $$
  select public.can_see_client(p_client) and public.can_write() $$;
grant usage on schema public, auth to anon, authenticated, service_role;
"""
db = pg_stand.start(int(os.environ.get("PG299_PORT") or 30299))
def err(s, uid=None):
    try: db.sql(s, uid); return ""
    except RuntimeError as e: return str(e)
def one(s, uid=None):
    try: return db.one(s, uid)
    except RuntimeError as e: return "ERROR " + str(e)[:300]
AS = "set role authenticated; "
def put(uid, client, kind="statement"): return one(AS + "select public.trash_put('%s', '%s', 'lbl', 'why', '{\"a\":1}'::jsonb)" % (client, kind), uid)
def restore(uid, i): return one(AS + "select public.trash_restore('%s') ->> 'kind'" % i, uid)
def seen(uid): return one(AS + "select coalesce(string_agg(client_id, ',' order by client_id), '') from (select distinct client_id from public.client_trash) x", uid)
try:
    db.sql(STAND + "insert into firms values ('%s', 'A'), ('%s', 'B');" % (F1, F2)
           + "insert into members (user_id, firm_id, role) values ('%s','%s','owner'), ('%s','%s','staff'), ('%s','%s','viewer'), ('%s','%s','owner');" % (OWN, F1, SUB, F1, VIEW, F1, OTHER, F2)
           + "insert into clients (id, firm_id, name) values ('c1','%s','Demo One'), ('c2','%s','Demo Two'), ('d1','%s','Other Firm Co');" % (F1, F1, F2)
           + "insert into member_clients values ('%s','%s','c1',null), ('%s','%s','c2',now()), ('%s','%s','c1',null);" % (F1, SUB, F1, SUB, F1, VIEW))
    e1 = err(open(M).read()); e2 = err(open(M).read())
    ok(not e1 and not e2, "299 on a database without 17, then again" + (": " + (e1 or e2)[:300] if e1 or e2 else ""))
    e3 = err(open(M17).read()); e4 = err(open(M).read())
    pol = one("select pg_get_expr(polqual, polrelid) from pg_policy where polrelid = 'public.client_trash'::regclass")
    ok(not e3 and not e4 and "my_clients" in pol, "17 over it, then 299 again: the client-scoped policy is back" + (": " + (e3 or e4)[:300] if e3 or e4 else ""))
    # objects, grants
    fn = db.rows("select proname, prosecdef, array_to_string(proconfig, ';') cfg from pg_proc where proname in ('trash_put','trash_restore') order by 1")
    ok(all(r["prosecdef"] == "t" and r["cfg"] == "search_path=public, pg_temp" for r in fn) and len(fn) == 2, "both SECURITY DEFINER, search_path public, pg_temp (%s)" % fn)
    priv = lambda role, obj, p: one("select has_function_privilege('%s', '%s', 'execute')" % (role, obj)) if p == "x" else one("select has_table_privilege('%s', 'public.client_trash', '%s')" % (role, p))
    ok(priv("anon", "public.trash_put(text,text,text,text,jsonb)", "x") == "f" and priv("anon", "public.trash_restore(uuid)", "x") == "f" and priv("anon", "", "select") == "f",
       "anon: no execute, no select")
    ok(priv("authenticated", "", "select") == "t" and all(priv("authenticated", "", p) == "f" for p in ("insert", "update", "delete", "truncate")),
       "authenticated: select only on the table")
    ok(priv("service_role", "", "delete") == "f", "service_role: no delete")
    ok(one("select relrowsecurity from pg_class where oid = 'public.client_trash'::regclass") == "t", "RLS on")
    # owner
    a1, a2 = put(OWN, "c1"), put(OWN, "c2", "books")
    ok(len(a1) == 36 and len(a2) == 36, "the owner keeps a removal of c1 and of c2")
    ok(seen(OWN) == "c1,c2", "the owner reads both")
    ok(one(AS + "select deleted_by::text || ' ' || deleted_by_email || ' ' || firm_id from public.client_trash where id = '%s'" % a1, OWN) == OWN + " uaaaa@x.test " + F1, "who and which firm kept")
    ok("not allowed" in put(OWN, "d1") and "not allowed" in put(OWN, "nope"), "the owner: another firm's client, or no such client, refused")
    # sub-user: c1 given, c2 taken back
    ok(seen(SUB) == "c1", "the sub-user reads c1 only (c2 taken back)")
    ok(len(put(SUB, "c1")) == 36 and "not allowed" in put(SUB, "c2"), "the sub-user keeps for c1, not for c2")
    ok("nothing kept" in restore(SUB, a2), "the sub-user cannot restore c2's removal (reads as not there)")
    # viewer: c1 given, cannot write
    ok(seen(VIEW) == "c1" and "not allowed" in put(VIEW, "c1") and "not allowed" in restore(VIEW, a1), "the viewer reads c1, cannot keep or restore")
    # other firm
    ok(seen(OTHER) in ("", None) and "not allowed" in put(OTHER, "c1") and "nothing kept" in restore(OTHER, a1), "another firm: reads nothing, cannot keep for or restore firm A's")
    ok(one(AS + "select count(*) from public.client_trash", None) == "0", "no one signed in: reads nothing")
    ok("permission denied" in err(AS + "select public.trash_put('c1','x','','','{}')".replace("select", "set role anon; select", 1)), "anon cannot call trash_put")
    # restore
    ok(restore(SUB, a1) == "statement", "the sub-user restores c1's removal")
    ok("already restored" in restore(OWN, a1), "restored twice refused")
    ok(one("select restored_by::text from client_trash where id = '%s'" % a1) == SUB, "who restored kept")
    # direct writes
    ok("permission denied" in err(AS + "delete from public.client_trash", OWN) and "permission denied" in err(AS + "update public.client_trash set restored_at = null", OWN)
       and "permission denied" in err(AS + "insert into public.client_trash (firm_id, client_id, kind) values ('%s','c1','x')" % F1, OWN), "no direct insert, update or delete")
    ok(one("select count(*) from client_trash") == "3", "nothing deleted: 3 rows")
    # guard
    db.sql("create or replace function public.trash_put(p_client text, p_kind text, p_label text, p_reason text, p_data jsonb) returns uuid language sql as $$ select null::uuid $$")
    e = err(open(M).read())
    ok("trash_put is not 17's or 299's" in e and "Nothing was changed" in e, "a changed trash_put stops 299")
finally:
    db.stop()
print("FAILED: %d" % len(fails) if fails else "all ok"); sys.exit(1 if fails else 0)
