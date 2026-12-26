"""python3 tests/run_migration285.py - server/tally-cloud/migration-285-bank-held-release.sql (26-Dec-2026, branch
next-bank-held-release): "Not in Tally - release" of a Ready bank line Check with Tally held (bankCheckKeep), an owner
only. On a throwaway PostgreSQL (pg_stand, port 31285 unless PG285_PORT; never a real database), built as
run_migration183.py (its files, then 183), with a made-up firm, logins and company only. Checks:
  0. the file: one transaction, lock_timeout 10 s; add-only (one new function, no drop, delete, truncate, alter, insert or
     update); security definer, search_path public, pg_temp; grants explicit; names no real database; runs twice; never
     over a function of that name that is not this file's
  1. an owner releases a bank line whose register record is in_tally: the id freed, the register record released by the
     owner (source owner, changed_by the owner), the reason and "If it is in Tally, it will be posted twice" kept, history kept
  2. staff, a look-only member, a member of another firm and an inactive owner are refused; nothing changes
  3. refused while a posting of the line is waiting, taken or running (this one, or another holding its id), or its register
     record is queued or sent; a reason required; a bill's record is not released here
  4. privileges: anon may not run it; authenticated may
RED_WITHOUT_285=1: the same checks without the file (they fail)."""
import os, re, sys, json, hashlib, subprocess
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
ROOT = os.path.join(HERE, "..")
SQLDIR = os.path.join(ROOT, "server", "tally-cloud")
M285 = os.path.join(SQLDIR, "migration-285-bank-held-release.sql")
M174 = os.path.join(SQLDIR, "migration-174-post-jobs-safe.sql")
RED = os.environ.get("RED_WITHOUT_285") == "1"
src142 = open(os.path.join(HERE, "run_migration142.py")).read()
FILES = eval(compile(src142.split("\nFILES = ", 1)[1].split("\nfails = []", 1)[0], "run_migration142.py(FILES)", "eval"), {"os": os, "SQLDIR": SQLDIR, "HERE": HERE, "ROOT": ROOT})
FILES += [os.path.join(SQLDIR, f) for f in ("migration-111-post-register.sql", "migration-142-post-any-bridge.sql", "migration-128-client-removed-frees-tally.sql", "migration-161-split-tally.sql", "migration-174-post-jobs-safe.sql", "migration-183-post-release-any-member.sql")]
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def q(s): return "'" + str(s).replace("'", "''") + "'"
def part(path, name):
    s = open(path).read(); i = s.index(name + ' = r"""') if (name + ' = r"""') in s else s.index(name + ' = """')
    i = s.index('"""', i) + 3; return s[i:s.index('"""', i)]
def fbody(t_, name):
    i = t_.index("create or replace function public." + name + "(")
    return [l.strip() for l in t_[i:t_.index("$function$;", i)].splitlines() if l.strip()]

text = open(M285).read() if os.path.exists(M285) else ""
F, F2 = "99999999-9999-9999-9999-999999999285", "99999999-9999-9999-9999-999999999283"
OWNER, STAFF, LOOK, GONE, OTHER = ("%08d-5555-5555-5555-555555555285" % i for i in (1, 2, 3, 4, 5))
DA, BA = "d1000000-0000-0000-0000-0000000002a8", "go-aaaa000285"
BK, CO = "b0000001-0000-0000-0000-000000000285", "Made-up Heron Traders"
J = lambda n: "%08d-0000-0000-0000-000000000285" % n
db = pg_stand.start(int(os.environ.get("PG285_PORT") or 31285))
def psql_text(sql):
    return subprocess.run(["runuser", "-u", "postgres", "--", pg_stand.BIN + "/psql", "-h", "127.0.0.1", "-p", str(db.port), "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-f", "-"], input=sql, capture_output=True, text=True)
def rpc(uid, stmt, role="authenticated"):
    try: out = db.one("set role %s; %s" % (role, stmt), uid)
    except RuntimeError as e: return {"_error": str(e)[-400:]}
    try: return json.loads(out) if out else {}
    except (TypeError, ValueError): return {"_out": out}
def job(n, status, vid):
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, device_id, payload, n, status, target_bridge, taken_by, taken_at, first_taken_at, attempts, seq, results) values (%s, %s, 'c1', %s, %s, %s, 1, %s, %s, %s, now(), now(), 1, 1, %s)"
           % (q(J(n)), q(F), q(CO), q(DA), q(json.dumps({"masters": [], "vouchers": [{"id": vid, "xml": "<VOUCHER/>"}], "ledger": ""})), q(status), q(BA), q(BA), q(json.dumps([{"id": vid, "ok": True, "verified": True, "guid": "g-" + vid}]))))
    db.sql("insert into tally_post_ids (firm_id, client_id, fincom_id, entry_id, job_id, live) values (%s, 'c1', %s, %s, %s, true) on conflict do nothing" % (q(F), q(vid), q(vid), q(J(n))))
live = lambda n: db.one("select coalesce(string_agg(live::text, ','), '') from tally_post_ids where job_id = %s" % q(J(n)))
marks = lambda n: db.rows("select by_user::text u, note from tally_post_marks where job_id = %s and action = 'released'" % q(J(n)))
release = lambda uid, n, vid, why: rpc(uid, "select tally_post_bank_release(%s, %s, %s)::text" % (q(J(n)), q(vid), q(why)))
try:
    db.sql(part(os.path.join(HERE, "run_migration33.py"), "SCHEMA")); db.sql(part(os.path.join(HERE, "run_migration35.py"), "SCHEMA")); db.sql(part(os.path.join(HERE, "run_migration37.py"), "SCHEMA_X"))
    db.sql(part(os.path.join(HERE, "run_migration47.py"), "SCHEMA47"))
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if;
                          alter role service_role bypassrls;
                          if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then create role supabase_auth_admin; end if; end $$;
      grant usage on schema public to anon, authenticated, service_role; grant usage on schema auth to anon, authenticated, service_role, supabase_auth_admin;
      grant select on members to authenticated, service_role;
      insert into firms values (%(F)s, 'Made-up Firm 285'), (%(F2)s, 'Made-up Other Firm 285') on conflict do nothing;
      insert into members values (%(O)s, %(F)s, 'Owner Made-up', 'owner', true), (%(S)s, %(F)s, 'Staff Made-up', 'staff', true), (%(L)s, %(F)s, 'Look Made-up', 'readonly', true),
        (%(G)s, %(F)s, 'Gone Made-up', 'staff', false), (%(X)s, %(F2)s, 'Other Made-up', 'staff', true);
      create schema if not exists extensions; create extension if not exists pgcrypto schema extensions;
      insert into tally_devices (id, firm_id, name, key_hash, version, info, created_by) values (%(DA)s, %(F)s, 'SRV9 · made-up-a', 'ha', '2.5.4', '{}', %(O)s);
      create table if not exists clients (id text, firm_id uuid, name text, data jsonb, deleted boolean default false, tally_name text, gstin text, updated_at timestamptz default now(), primary key (firm_id, id));
      create table if not exists public.tally_companies (firm_id uuid not null references public.firms(id) on delete cascade, company text not null, client_id text, gstin text,
        device_id uuid references public.tally_devices(id) on delete set null, first_seen timestamptz not null default now(), last_seen timestamptz, linked_at timestamptz, linked_by uuid,
        book_id uuid not null default gen_random_uuid() unique, primary key (firm_id, company));
      grant select on public.tally_companies to authenticated;
      insert into clients (id, firm_id, name, data) values ('c1', %(F)s, 'Made-up Heron', '{}');
      insert into tally_companies (firm_id, company, client_id, device_id, last_seen, linked_at, book_id) values (%(F)s, %(CO)s, 'c1', %(DA)s, now(), now(), %(BK)s);
      insert into tally_books (book_id, firm_id, client_id, company, from_date) values (%(BK)s, %(F)s, 'c1', %(CO)s, '2025-04-01');
      create table if not exists auth.users (id uuid primary key, email text);""" % {"F": q(F), "F2": q(F2), "O": q(OWNER), "S": q(STAFF), "L": q(LOOK), "G": q(GONE), "X": q(OTHER), "DA": q(DA), "BK": q(BK), "CO": q(CO)})
    for path in FILES:
        r = psql_text(open(path).read())
        if r.returncode: ok(False, "%s runs: %s" % (os.path.basename(path), r.stderr[-300:])); raise SystemExit("cannot go on")
    db.sql("grant all on all tables in schema public to service_role; grant execute on all functions in schema public to service_role;")
    print("== 0. the file")
    code = "\n".join(l.split("--")[0] for l in text.lower().splitlines())
    ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1, "one transaction, lock_timeout 10 s")
    ok(bool(text) and "delete from" not in code and not re.search(r"\b(drop|truncate|alter|insert|update)\s", code.replace("for update", "")), "add-only: nothing dropped, deleted, truncated, altered or written")
    ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_post_bank_release"] and "create table" not in code, "one new function only")
    ok("security definer set search_path to 'public', 'pg_temp'" in text, "security definer, search_path public, pg_temp")
    ok("revoke all on function public.tally_post_bank_release(uuid, text, text) from public, anon;" in text and "grant execute on function public.tally_post_bank_release(uuid, text, text) to authenticated;" in text, "grants explicit")
    ok(bool(text) and not re.search(r"supabase\.co|https?://|qbocskai|nrtczu|project[_ ]ref", text.lower()), "names no real database")
    print("  md5 of the file: %s" % hashlib.md5(text.encode()).hexdigest())
    for n in (1, 2):
        if RED: ok(False, "run %d (RED_WITHOUT_285: not run)" % n); continue
        r = psql_text(text); ok(r.returncode == 0, "run %d %s" % (n, (r.stderr or "").strip()[-500:] if r.returncode else ""))
    if not RED:
        db.sql("comment on function public.tally_post_bank_release(uuid, text, text) is null")
        r = psql_text(text); ok(r.returncode != 0 and "nothing was changed" in (r.stderr or "").lower(), "over a function of that name that is not this file's: refused (%s)" % (r.stderr or "").strip()[-100:])
        db.sql("comment on function public.tally_post_bank_release(uuid, text, text) is 'tally post bank release, owner only (migration 285)'")
    db.sql("grant all on all tables in schema public to service_role; grant execute on all functions in schema public to service_role;")
    def reg(vid, n, state="in_tally", kind="bank"):
        db.sql("insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, kind, state, source, job_id, vch_type, vch_date, amount) values (%s, 'c1', %s, %s, %s, %s, 'reply', %s, 'Receipt', '2026-04-03', 1037) on conflict (firm_id, fincom_id) do update set state = excluded.state, job_id = excluded.job_id, kind = excluded.kind, source = 'reply'"
               % (q(F), q(vid), q(vid), q(kind), q(state), q(J(n))))
    regst = lambda vid: db.rows("select state, source, changed_by::text u, tally_words w from tally_post_register where firm_id = %s and fincom_id = %s" % (q(F), q(vid)))

    print("== 1. an owner releases a held bank line")
    job(1, "done", "B1"); reg("B1", 1)
    r = release(OWNER, 1, "B1", "not in the ICICI bank book for 03-Apr")
    g = (regst("B1") or [{}])[0]; m = marks(1)
    ok(r.get("ok") is True and r.get("bank") is True and live(1) == "false", "released, the id freed (%s, live %s)" % (r.get("_error") or r.get("error") or r.get("ok"), live(1)))
    ok(g.get("state") == "released" and g.get("source") == "owner" and g.get("u") == OWNER, "the register record: released by the owner (%s)" % g)
    ok(len(m) == 1 and m[0]["u"] == OWNER and "If it is in Tally, it will be posted twice" in m[0]["note"] and "ICICI bank book" in m[0]["note"], "the release kept with the owner and the reason (%s)" % m)
    ok(db.one("select count(*) from tally_post_register_history h where h.firm_id = %s and h.fincom_id = 'B1' and h.to_state = 'released' and h.by_user = %s" % (q(F), q(OWNER))) == "1", "its history row kept")

    print("== 2. who may not")
    for n, (who, vid, what) in enumerate(((STAFF, "S2", "staff"), (LOOK, "L3", "a look-only member"), (OTHER, "X4", "a member of another firm")), start=2):
        job(n, "done", vid); reg(vid, n)
        r = release(who, n, vid, "looked")
        ok("_error" in r and live(n) == "true" and (regst(vid) or [{}])[0].get("state") == "in_tally" and not marks(n), "%s is refused, nothing changes (%s)" % (what, r.get("_error", r)[-90:]))
    db.sql("update members set active = false where user_id = %s" % q(OWNER))
    job(5, "done", "G5"); reg("G5", 5)
    r = release(OWNER, 5, "G5", "looked"); ok("_error" in r and live(5) == "true", "an inactive owner is refused")
    db.sql("update members set active = true where user_id = %s" % q(OWNER))

    print("== 3. never while it is on its way")
    for n, st in ((6, "waiting"), (7, "taken"), (8, "running")):
        job(n, st, "W%d" % n); reg("W%d" % n, n)
        r = release(OWNER, n, "W%d" % n, "looked")
        ok(r.get("ok") is False and "queued or being sent" in str(r.get("error")) and live(n) == "true", "this posting %s: refused (%s)" % (st, r.get("error") or r.get("_error")))
    # the line sent again since: the old posting's id let go, a new posting waiting holds it (the register's duplicate guard
    # never lets two postings hold it live)
    job(9, "done", "Q9"); db.sql("update tally_post_ids set live = false where job_id = %s; update tally_post_register set state = 'released' where fincom_id = 'Q9'" % q(J(9))); job(10, "waiting", "Q9")
    r = release(OWNER, 9, "Q9", "looked")
    ok(r.get("ok") is False and live(10) == "true" and not marks(9), "another posting holds its id and waits: refused (%s)" % (r.get("error") or r.get("_error")))
    for n, st in ((11, "queued"), (12, "sent")):
        job(n, "done", "R%d" % n); reg("R%d" % n, n, st)
        r = release(OWNER, n, "R%d" % n, "looked")
        ok(r.get("ok") is False and live(n) == "true", "its register record %s: refused (%s)" % (st, r.get("error") or r.get("_error")))
    job(13, "done", "Y13"); reg("Y13", 13)
    ok("say where" in release(OWNER, 13, "Y13", "   ").get("_error", "") and live(13) == "true", "a reason required")
    job(14, "done", "BL14"); reg("BL14", 14, kind="bill")
    ok("not a bank line" in release(OWNER, 14, "BL14", "looked").get("_error", "") and live(14) == "true", "a bill's record: not released here")

    print("== 4. privileges")
    priv = lambda role: db.one("select has_function_privilege(%s, 'public.tally_post_bank_release(uuid, text, text)', 'execute')::text" % q(role))
    ok(priv("anon") == "false" and priv("authenticated") == "true", "anon may not, authenticated may (%s / %s)" % (priv("anon"), priv("authenticated")))
finally:
    db.stop()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
