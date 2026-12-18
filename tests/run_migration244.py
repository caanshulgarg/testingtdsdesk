"""python3 run_migration244.py - migration 244 (next-problem-tabs): the claim of an entry deleted from FinCom's list, on a
throwaway PostgreSQL (pg_stand; nothing of a real database is touched). 243 then 244 twice (idempotent); a member claims a
deleted entry for its line, another line is refused (naming the holder); force is refused while the claim is under
15 minutes old, while the holder's line is there, or when its statement was never saved, and takes over once the line is
marked deleted or its saved statement is deleted; a record closed as a duplicate is never
claimed; reopen and a new close clear the claim, a state change (243's unclose: posted) keeps it; someone not of the firm is refused; a
tally_post_register_claim of another signature stops 244. Made-up firm, client, statements and lines."""
import sys, os, json
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import pg_stand
M243 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-243-post-register-close.sql")
M244 = os.path.join(HERE, "..", "server", "tally-cloud", "migration-244-post-register-claim.sql")
F, O, U = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222", "33333333-3333-3333-3333-333333333333"
fails = []
def ok(c, w): print(("  ok   " if c else "  FAIL ") + w); (None if c else fails.append(w))
db = pg_stand.start(int(os.environ.get("PG244_PORT") or 55744))
try:
    db.sql("""create table tally_post_register (id bigserial primary key, firm_id uuid, client_id text, fincom_id text, entry_id text, kind text, company text, book_id uuid, state text not null check (state in ('queued','sent','in_tally','refused','needs_review','released')),
      master_id text, id_inferred boolean default false, vch_type text, vch_no text, vch_date date, amount numeric, tally_words text, job_id text, source text, changed_by uuid, changed_at timestamptz default now(),
      queued_at timestamptz, sent_at timestamptz, settled_at timestamptz);
      create table tally_post_register_history (id bigserial, register_id bigint, firm_id uuid, fincom_id text, by_user uuid, source text, from_state text, to_state text, job_id text, master_id text, id_inferred boolean, words text, note text, at timestamptz default now());
      create table records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);
      insert into firms values ('%s', 'Demo'); insert into members values ('%s', '%s', 'Owner', 'owner', true), ('%s', '%s', 'Staff', 'staff', true);""" % (F, O, F, U, F))
    db.sql(open(M243).read())
    db.sql(open(M244).read()); db.sql(open(M244).read())
    ok(True, "243, then 244 twice (idempotent)")
    db.sql("""insert into tally_post_register (firm_id, client_id, fincom_id, entry_id, state, tally_words) values ('%s', 'c1', 'tagX', 's1-0', 'refused', 'x'), ('%s', 'c1', 'tagD', 's1-4', 'refused', 'x');
      insert into records values ('%s', 'bank_stmt', 'a1:s2', 'c1', '{}'), ('%s', 'bank_rows', 'a1:s2:0', 'c1', '{"rows": [{"id": "s2-0"}]}'), ('%s', 'bank_stmt', 'a1:s3', 'c1', '{}'), ('%s', 'bank_rows', 'a1:s3:0', 'c1', '{"rows": [{"id": "s3-0"}]}');""" % (F, F, F, F, F, F))
    J = lambda q, u=U: json.loads(db.one(q, u))
    db.sql("select tally_post_register_close(array['tagX'], 'superseded', 'Deleted from FinCom''s list by Owner', false)", O)
    db.sql("select tally_post_register_close(array['tagD'], 'duplicate', 'Same as Receipt 3397', false)", O)
    r = J("select tally_post_register_claim('tagX', 's2-0')"); ok(r == {"ok": True, "claimed_by": "s2-0"}, "a member claims a deleted entry for its line (%s)" % r)
    r = J("select tally_post_register_claim('tagX', 's2-0')"); ok(r.get("ok") is True, "the same line again: ok")
    r = J("select tally_post_register_claim('tagX', 's3-0')"); ok(r == {"ok": False, "claimed_by": "s2-0"}, "another line: refused, names the holder (%s)" % r)
    db.sql("""update records set data = '{"rows": [{"id": "s2-0", "ntDel": "2026-12-18"}]}' where id = 'a1:s2:0'""")
    r = J("select tally_post_register_claim('tagX', 's3-0', true)"); ok(r.get("ok") is False and r.get("claimed_by") == "s2-0" and "15 minutes" in r.get("error", ""), "force while the claim is under 15 minutes old: refused (%s)" % r)
    db.sql("""update records set data = '{"rows": [{"id": "s2-0"}]}' where id = 'a1:s2:0'; update tally_post_register set claimed_at = now() - interval '20 minutes' where fincom_id = 'tagX'""")
    r = J("select tally_post_register_claim('tagX', 's3-0', true)"); ok(r == {"ok": False, "claimed_by": "s2-0"}, "force while the holder's line is there: refused (%s)" % r)
    db.sql("""update tally_post_register set claimed_by = 's9-0' where fincom_id = 'tagX'""")
    r = J("select tally_post_register_claim('tagX', 's3-0', true)"); ok(r == {"ok": False, "claimed_by": "s9-0"}, "force when the holder's statement was never saved (deletion not proven): refused (%s)" % r)
    db.sql("""update tally_post_register set claimed_by = 's2-0' where fincom_id = 'tagX'; update records set data = '{"rows": [{"id": "s2-0", "ntDel": "2026-12-18"}]}' where id = 'a1:s2:0'""")
    r = J("select tally_post_register_claim('tagX', 's3-0', true)"); ok(r.get("ok") is True and r.get("taken_over") == "s2-0", "force when the holder's line is marked deleted: taken over (%s)" % r)
    db.sql("update records set deleted = true where id in ('a1:s3', 'a1:s3:0'); update tally_post_register set claimed_at = now() - interval '20 minutes' where fincom_id = 'tagX'")
    r = J("select tally_post_register_claim('tagX', 's4-0', true)"); ok(r.get("ok") is True and r.get("taken_over") == "s3-0", "force when the holder's statement is deleted: taken over (%s)" % r)
    r = J("select tally_post_register_claim('tagD', 's2-4')"); ok(r.get("ok") is False and "not an entry deleted" in r.get("error", ""), "a record closed as a duplicate is never claimed (%s)" % r)
    db.sql("select tally_post_register_close(array['tagX'], null, 'not a duplicate', true)", O)
    ok(db.one("select coalesce(claimed_by, '-') from tally_post_register where fincom_id = 'tagX'") == "-", "reopen clears the claim")
    db.sql("select tally_post_register_close(array['tagX'], 'superseded', 'Deleted from FinCom''s list again', false)", O)
    r = J("select tally_post_register_claim('tagX', 's5-0')"); ok(r.get("ok") is True, "closed again: claimable afresh (%s)" % r)
    db.sql("update tally_post_register set state = 'queued' where fincom_id = 'tagX'")
    ok(db.one("select coalesce(claimed_by, '-') || '|' || coalesce(closed_at::text, '-') from tally_post_register where fincom_id = 'tagX'") == "s5-0|-", "posted again (state changed): unclosed by 243, the claim KEPT (the line being posted)")
    r = J("select tally_post_register_claim('tagX', 's6-0', true)"); ok(r.get("ok") is False, "another copy then: refused (no longer an entry deleted from the list) (%s)" % r)
    try: J("select tally_post_register_claim('tagX', 's2-0')", "44444444-4444-4444-4444-444444444444"); ok(False, "a stranger refused")
    except Exception as e: ok("only a member" in str(e), "someone not of the firm: refused")
    db.sql("drop function tally_post_register_claim(text, text, boolean); create function tally_post_register_claim(a text, b text) returns jsonb language sql as $$ select '{}'::jsonb $$;")
    try: db.sql(open(M244).read()); ok(False, "the signature guard stops 244")
    except Exception as e: ok("another function named tally_post_register_claim exists" in str(e), "another tally_post_register_claim signature: 244 stops, nothing changed")
finally:
    db.stop()
print("FAILED %d" % len(fails) if fails else "all passed")
raise SystemExit(1 if fails else 0)
