"""python3 tests/run_migration243.py - migration-243 on a throwaway PostgreSQL (pg_stand): an owner closes entries of the
posting register that are not to be posted (duplicate / superseded) with a reason, and reopens them; staff cannot; an
entry in Tally is not closed; a closed entry whose state changes (posted or queued again) is closed no more; each close
and reopen is in the history; applied twice. Made-up rows only. PG_PORT (55473)."""
import os, sys, json
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
F, O, ST = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333"
db = pg_stand.start(int(os.environ.get("PG_PORT") or 55473))
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      create table if not exists tally_post_register (id bigserial primary key, firm_id uuid, fincom_id text, kind text, state text not null check (state in ('queued','sent','in_tally','refused','needs_review','released')), tally_words text, job_id uuid, master_id text, id_inferred boolean);
      create table if not exists tally_post_register_history (id bigint generated always as identity primary key, register_id bigint not null references tally_post_register(id), firm_id uuid not null, fincom_id text not null,
        at timestamptz not null default now(), by_user uuid, source text not null, from_state text, to_state text not null, job_id uuid, master_id text, id_inferred boolean, words text, note text);
      insert into members (user_id, firm_id, name, role) values ('%s', '%s', 'Owner', 'owner'), ('%s', '%s', 'Staff', 'staff');
      insert into tally_post_register (firm_id, fincom_id, kind, state, tally_words) values ('%s', 'dup1', 'bank', 'needs_review', 'already sent'), ('%s', 'dup2', 'bank', 'needs_review', 'x'), ('%s', 'done1', 'bank', 'in_tally', null);""" % (O, F, ST, F, F, F, F))
    mig = open(os.path.join(HERE, "..", "server", "tally-cloud", "migration-243-post-register-close.sql")).read()
    db.sql(mig); db.sql(mig); ok(True, "applied twice")
    r = db.rows("select tally_post_register_close(array['dup1','dup2','done1'], 'duplicate', 'second copy of asst-made-up (Receipt 1)')::text j", uid=O)[0]["j"]
    j = json.loads(r); ok(j["closed"] == 2 and len(j["skipped"]) == 1 and "in_tally" in j["skipped"][0]["why"], "an owner closes two; the one in Tally is not closed: %s" % r)
    rows = db.rows("select fincom_id, coalesce(closed_as,'-') a, coalesce(closed_note,'-') n from tally_post_register order by id")
    ok(rows[0]["a"] == "duplicate" and rows[0]["n"].startswith("second copy") and rows[2]["a"] == "-", "closed_as and the note kept")
    try: db.sql("select tally_post_register_close(array['dup1'], 'duplicate', 'x')", uid=ST); ok(False, "staff cannot close")
    except Exception as e: ok("only an owner" in str(e), "staff cannot close")
    db.sql("update tally_post_register set state = 'queued' where fincom_id = 'dup2'")
    ok(db.rows("select coalesce(closed_as,'-') a from tally_post_register where fincom_id = 'dup2'")[0]["a"] == "-", "posted or queued again: the close ends by itself")
    r = json.loads(db.rows("select tally_post_register_close(array['dup1'], null, 'it was not a duplicate', true)::text j", uid=O)[0]["j"])
    ok(r["reopened"] == 1 and db.rows("select coalesce(closed_as,'-') a from tally_post_register where fincom_id = 'dup1'")[0]["a"] == "-", "reopened")
    h = db.rows("select note from tally_post_register_history order by id")
    ok(len(h) == 3 and h[0]["note"].startswith("closed as duplicate") and h[2]["note"].startswith("reopened"), "each close and reopen in the history: %s" % [x["note"][:30] for x in h])
finally:
    db.stop()
print("\n%d failed" % len(fails)); sys.exit(1 if fails else 0)
