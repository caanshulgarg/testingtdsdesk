"""python3 tests/run_migration298.py - migration 298 (next-asks-norepeat-1229): Daily Check never asks the client the same
thing twice. On a throwaway PostgreSQL (pg_stand), after 206 and 207, made-up firms, clients and lines only.
  1. guards: a night_apply that is not 207's stops it (nothing changed); a same-named function of something else stops it;
     it runs, and runs again; 207's night_apply body is staging's (md5)
  1b. ask_send_prepare(__inner): a group's head only, guarded by 206's md5
  2. grants: the page reads the new columns; nobody but the service role runs the regroup; nobody calls the helpers;
     the regroup's record is for the service role only (RLS on, nothing for anon or authenticated)
  3. one question per pattern: 14 lines of one key make 1 question (the group's words) + 13 lines under it; the same
     night twice adds nothing; every finding still has exactly one question row
  4. never re-asked: a new line of an open key goes under it (Draft or Asked, as the head is); a key answered: under the
     answer, "answered before"; a key answered and closed: a new question already Answered with that reply, never sent
  5. the lines follow their head: Asked (a send), Answered (its reply on every line), Closed and Opened again by a person
  6. a head settled by itself hands its question to the next open line; cleared lines too
  7. the old night input (no gk): exactly as 207 (one question a finding)
  8. the regroup: open Drafts never sent, one question per key; a sent one, or a group a person edited, untouched; undone by batch (only still Draft)
PG298_PORT (55798)."""
import os, sys, json, hashlib, re
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
D = os.path.join(HERE, "..", "server", "assistant-night")
MIG206, MIG207, MIG298 = (os.path.join(D, f) for f in ("migration-206-assistant-night.sql", "migration-207-night-close-drafts.sql", "migration-298-asks-norepeat.sql"))
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
def raises(fn):
    try: fn(); return ""
    except RuntimeError as e: return str(e) or "error"

S207 = open(MIG207).read()
b207 = re.search(r"create or replace function public\.night_apply\(.*?as \$\$(.*?)\$\$;", S207, re.S).group(1)
ok(hashlib.md5(b207.encode()).hexdigest() == "e07a52ab57cae62b36f5f6357a22e1e9", "1. 207's night_apply here is staging's (md5 as live on 29-Dec-2026)")
S298 = open(MIG298).read()
b298 = re.search(r"create or replace function public\.night_apply\(.*?as \$\$(.*?)\$\$;", S298, re.S).group(1)
ok(hashlib.md5(b298.encode()).hexdigest() in S298, "1. 298's guard knows its own night_apply (run twice)")

F1, F2 = "11111111-1111-1111-1111-111111111111", "22222222-2222-2222-2222-222222222222"
OWN, STAFF = "aaaaaaaa-0000-0000-0000-000000000001", "aaaaaaaa-0000-0000-0000-000000000002"
db = pg_stand.start(int(os.environ.get("PG298_PORT") or 55798))
try:
    db.sql("""do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role; end if; end $$;
      create extension if not exists pgcrypto;
      create or replace function my_firm() returns uuid language sql stable security definer set search_path = public as $f$ select firm_id from members where user_id = auth.uid() and active $f$;
      create or replace function can_write() returns boolean language sql stable security definer set search_path = public as $f$ select exists (select 1 from members where user_id = auth.uid() and active and role in ('owner', 'staff')) $f$;
      create table if not exists clients (id text, firm_id uuid, name text, deleted boolean default false, status text default 'active');
      grant usage on schema public to authenticated, anon, service_role;
      insert into firms values ('%s', 'Sample & Co'), ('%s', 'Other Firm');
      insert into members (user_id, firm_id, name, role) values ('%s', '%s', 'Owner', 'owner'), ('%s', '%s', 'Staff', 'staff');
      insert into clients (id, firm_id, name) values ('c1', '%s', 'Sample Traders');
      grant select on firms, members, clients to authenticated;
      create table if not exists auth.users (id uuid primary key, email text);
      alter default privileges in schema public grant all on tables to anon, authenticated;
      alter default privileges in schema public grant all on functions to anon, authenticated;
      alter default privileges in schema public grant all on sequences to anon, authenticated;""" % (F1, F2, OWN, F1, STAFF, F1, F1))
    db.sql(open(MIG206).read())
    # 1. guards
    e = raises(lambda: db.sql(S298))
    ok("is not migration 207" in e and db.one("select count(*) from information_schema.columns where table_name = 'client_asks' and column_name = 'group_key'") == "0", "1. before 207 (206's night_apply): stops, saying so; nothing changed")
    db.sql(S207)
    # as on staging: migration 288 renamed 206's ask_send_prepare to ask_send_prepare__inner (a guard in front of it)
    db.sql("alter function public.ask_send_prepare(text, uuid[], text) rename to ask_send_prepare__inner")
    db.sql("create function public.ask_regroup(a uuid, b text, c text) returns jsonb language sql as 'select null::jsonb'")
    e = raises(lambda: db.sql(S298))
    ok("ask_regroup" in e and db.one("select count(*) from information_schema.columns where table_name = 'client_asks' and column_name = 'group_key'") == "0", "1. a same-named function of something else: stops naming it, nothing changed")
    db.sql("drop function public.ask_regroup(uuid, text, text)")
    db.sql(S298); db.sql(S298)
    ok(True, "1. runs, and runs again")
    ok(db.one("select count(*) from pg_constraint where conrelid = 'public.client_asks'::regclass and conname like 'client_asks_group%'") == "3"
       and db.one("select count(*) from pg_trigger where tgname = 'client_asks_group_follow'") == "1", "1. its checks and trigger once each, not twice")
    ok(db.one("select md5(prosrc) from pg_proc where proname = 'ask_send_prepare__inner'") in S298 and db.one("select obj_description(to_regprocedure('public.ask_send_prepare__inner(text, uuid[], text)'), 'pg_proc')") == "daily check (migration 206)"
       and "group_of is null" in db.one("select prosrc from pg_proc where proname = 'ask_send_prepare__inner'"), "1. ask_send_prepare__inner (288's name): 206's body plus a group's head only, its comment kept, and known to the guard")
    ok(db.one("select to_regprocedure('public.ask_send_prepare(text, uuid[], text)')") in ("", None), "1. no second ask_send_prepare made beside the inner one")
    ok(db.one("select obj_description(to_regprocedure('public.night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text)'), 'pg_proc')") == "daily check (migration 206)", "1. night_apply keeps 206's comment (208's guard reads it)")
    # 2. grants
    fp = lambda role, f: db.one("select has_function_privilege('%s', 'public.%s', 'execute')" % (role, f)) == "t"
    ok(fp("service_role", "ask_regroup(uuid, text, text)") and fp("service_role", "ask_regroup_undo(text)") and not any(fp(r, f) for r in ("anon", "authenticated") for f in ("ask_regroup(uuid, text, text)", "ask_regroup_undo(text)")), "2. the regroup: the service role only")
    ok(not any(fp(r, f) for r in ("anon", "authenticated", "service_role") for f in ("ask_group_handover(uuid)", "ask_group_follow()")), "2. the helpers: nobody calls them")
    ok(fp("service_role", "night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text)") and not fp("authenticated", "night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text)") and not fp("anon", "night_apply(uuid, text, date, text, jsonb, jsonb, boolean, text)"), "2. night_apply: the service role only, as before")
    tp = lambda role, t, p: db.one("select has_table_privilege('%s', 'public.%s', '%s')" % (role, t, p)) == "t"
    ok(not any(tp(r, "client_asks_regroup", p) for r in ("anon", "authenticated") for p in ("select", "insert", "update", "delete")) and db.one("select relrowsecurity from pg_class where oid = 'public.client_asks_regroup'::regclass") == "t", "2. the regroup's record: nothing for anon or authenticated, RLS on")
    ok(db.one("select has_column_privilege('authenticated', 'public.client_asks', 'group_of', 'select')") == "t", "2. the page reads group_key and group_of")
    ok(db.one("select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('ask_group_handover','ask_group_follow','ask_regroup','ask_regroup_undo') and p.prosecdef and array_to_string(p.proconfig, ',') = 'search_path=public, pg_temp'") == "4", "2. SECURITY DEFINER, search_path public, pg_temp")

    def apply(findings, night="2026-12-01", complete=True):
        return json.loads(db.one("select public.night_apply('%s', 'c1', '%s', 'v1', '%s'::jsonb, '[]'::jsonb, %s)" % (F1, night, json.dumps(findings).replace("'", "''"), "true" if complete else "false")))
    def line(i, gk="bank:out:upi:landlord", party="Sample Landlord", n=14, state="ask", amt=25000):
        return {"kind": "bank_no_bill", "key": "bank:s1:r%d" % i, "state": state, "evidence": [{"t": "doc", "ref": "doc:%d" % i, "label": "Bill %d" % i}] if state == "resolved" else [],
                "facts": {"party": party, "amt": amt, "date": "202610%02d" % (1 + i % 28), "dir": "out", "row": "r%d" % i, "gk": gk, "gn": n, "gtext": "%d payments to %s: what are they for?" % (n, party),
                          "ask_text": "₹%d paid to %s: what is it for?" % (amt, party), "short": "Paid for what?"}}
    asks = lambda where="true": db.rows("select a.*, n.key from client_asks a join night_findings n on n.id = a.finding_id where a.client_id = 'c1' and %s order by n.key" % where)
    head_of = lambda key: db.one("select coalesce(a.group_of, a.id) from client_asks a join night_findings n on n.id = a.finding_id where n.key = '%s'" % key)

    # 3. one question per pattern
    L14 = [line(i) for i in range(14)]
    c = apply(L14)
    heads = asks("a.group_of is null and a.group_key = 'bank:out:upi:landlord'")
    ok(c["asks"] == 1 and c["joined"] == 13 and len(heads) == 1 and heads[0]["text"] == "14 payments to Sample Landlord: what are they for?", "3. 14 lines of one key: 1 question in the group's words + 13 lines under it (" + json.dumps(c) + ")")
    ok(db.one("select count(*) from client_asks where group_of = '%s' and state = 'draft'" % heads[0]["id"]) == "13", "3. ...the 13 under it, Draft like it")
    c = apply(L14)
    ok(c["asks"] == 0 and c["joined"] == 0 and db.one("select count(*) from client_asks") == "14", "3. the same night twice: nothing new")
    ok(db.one("select count(*) from night_findings n where n.state = 'ask' and (select count(*) from client_asks a where a.finding_id = n.id) <> 1") == "0", "3. no line silent: every question finding has exactly one question row")
    H = heads[0]["id"]
    # the owner's send: only the group's first question goes, even when its lines' ids are passed too
    db.sql("insert into client_contacts (firm_id, client_id, name, email, by_email) values ('%s', 'c1', 'Accounts', 'accounts@sampletraders.example', true)" % F1)
    ids = ",".join("'%s'" % r["id"] for r in asks("a.group_key = 'bank:out:upi:landlord'"))
    qs = json.loads(db.one("select public.ask_send_prepare__inner('c1', array[%s]::uuid[], 'email')" % ids, OWN))["questions"]
    ok(len(qs) == 1 and qs[0]["id"] == H, "3. the send's questions: the group's one question, never its 13 other lines (" + str(len(qs)) + ")")

    # 4. never re-asked
    c = apply(L14 + [line(14, n=15)], night="2026-12-02")
    ok(c["asks"] == 0 and c["joined"] == 1 and head_of("bank:s1:r14") == H, "4. a new line of an open key: under the open question, not asked again")
    ok(db.one("select text from client_asks where id = '%s'" % H) == "15 payments to Sample Landlord: what are they for?", "4. ...the Draft question's words follow tonight's lines")
    ok("put under the open question" in db.one("select history::text from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'bank:s1:r14'"), "4. ...its history says why")
    # the owner sends it (as ask_send_finish does): the head Asked, its lines follow
    db.sql("update client_asks set state = 'asked' where id = '%s'" % H)
    ok(db.one("select count(*) from client_asks where group_of = '%s' and state = 'asked'" % H) == "14", "5. the head Asked (sent): its 14 lines Asked with it")
    c = apply(L14 + [line(14), line(15, n=16)], night="2026-12-03")
    ok(c["joined"] == 1 and db.one("select a.state from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'bank:s1:r15'") == "asked", "4. a new line of an Asked key: under it, Asked (never a new question)")
    ok(db.one("select text from client_asks where id = '%s'" % H) == "15 payments to Sample Landlord: what are they for?", "4. ...the words already sent are not changed")
    # the client answers (staff types the reply)
    db.sql("set role authenticated; select public.ask_answer('%s', 'Office rent for the shop')" % H, STAFF)
    ok(db.one("select count(*) from client_asks where group_of = '%s' and state = 'answered' and answer = 'Office rent for the shop'" % H) == "15", "5. the reply on the head: every line under it Answered with that reply")
    c = apply(L14 + [line(14), line(15), line(16, n=17)], night="2026-12-04")
    r = db.rows("select a.state, a.answer, a.group_of, a.history::text h from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'bank:s1:r16'")[0]
    ok(c["earlier"] == 1 and c["asks"] == 0 and r["state"] == "answered" and r["answer"] == "Office rent for the shop" and r["group_of"] == H and "Answered before" in r["h"], "4. a key already answered: the line under the answer, Answered with it, 'answered before'")
    # staff entered them and closed the question; a month later another rent line
    db.sql("set role authenticated; select public.ask_close('%s', 'entered')" % H, STAFF)
    ok(db.one("select count(*) from client_asks where group_of = '%s' and state <> 'closed'" % H) == "0", "5. closed by a person: every line closed with it")
    c = apply(L14 + [line(i) for i in (14, 15, 16)] + [line(17, n=18)], night="2027-01-05")
    r = db.rows("select a.id, a.state, a.answer, a.group_of, a.history::text h from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'bank:s1:r17'")[0]
    ok(c["earlier"] == 1 and c["asks"] == 0 and r["state"] == "answered" and r["answer"] == "Office rent for the shop" and r["group_of"] == "" and "Answered before" in r["h"] and "Office rent" in r["h"], "4. answered and closed before: a new question already Answered with that reply (for the firm to enter), not asked")
    ok(db.one("select count(*) from client_asks a where a.state in ('draft', 'asked') and a.group_key = 'bank:out:upi:landlord'") == "0", "4. ...nothing of that key goes to the client")
    # reopened by a person: the lines a person's close closed open with it
    db.sql("set role authenticated; select public.ask_reopen('%s')" % H, STAFF)
    ok(db.one("select count(*) from client_asks where group_of = '%s' and state = 'draft'" % H) == "16", "5. opened again by a person: its lines open with it")
    db.sql("set role authenticated; select public.ask_close('%s', '')" % H, STAFF)

    # 6. a head settled by itself hands its question on
    G = [line(100 + i, gk="bank:out:name:samplepower", party="Sample Power", n=3, amt=4100) for i in range(3)]
    apply(L14 + [line(i) for i in (14, 15, 16, 17)] + G, night="2027-01-06")
    gh = head_of("bank:s1:r100")
    ok(db.one("select count(*) from client_asks where group_of = '%s'" % gh) == "2", "6. a second key: one question, two lines under it")
    G2 = [dict(G[0], state="resolved", evidence=[{"t": "doc", "ref": "doc:p0", "label": "Bill SP-1"}])] + G[1:]
    apply(L14 + [line(i) for i in (14, 15, 16, 17)] + G2, night="2027-01-07")
    nh = head_of("bank:s1:r101")
    ok(nh != gh and db.one("select state || '|' || closed_by || '|' || group_of from client_asks where id = '%s'" % gh) == "closed|document|" + nh
       and db.one("select state || '|' || coalesce(group_of::text, '-') || '|' || text from client_asks where id = '%s'" % nh) == "draft|-|3 payments to Sample Power: what are they for?"
       and head_of("bank:s1:r102") == nh, "6. the head's own line settled by its bill: closed alone; the next open line leads the question, the other line under it")
    apply(L14 + [line(i) for i in (14, 15, 16, 17)] + [G2[0], G[2]], night="2027-01-08")
    ok(db.one("select state || '|' || closed_by from client_asks where id = '%s'" % nh) == "closed|fincom" and db.one("select a.state || '|' || coalesce(a.group_of::text, '-') from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'bank:s1:r102'") == "draft|-",
       "6. a head no longer found (cleared): closed; its last open line leads the question (" + json.dumps(db.rows("select n.key, n.state ns, a.state, a.closed_by, a.group_of, a.id from client_asks a join night_findings n on n.id = a.finding_id where n.key like 'bank:s1:r10%' order by n.key")) + ")")
    ok(db.one("select count(*) from client_asks a join night_findings n on n.id = a.finding_id where n.state = 'ask' and a.state in ('draft','asked') and a.group_of is null and a.group_key = 'bank:out:name:samplepower'") == "1", "6. still exactly one question for the key")

    # 7. the old night input (no gk): as 207
    OLD = [{"kind": "round_sum", "key": "round:v%d" % i, "state": "ask", "facts": {"party": "Repairs", "amt": 50000, "ask_text": "₹50,000 entered to Repairs. What is it for?"}} for i in range(3)]
    c = apply(L14 + [line(i) for i in (14, 15, 16, 17)] + [G2[0], G[2]] + OLD, night="2027-01-09")
    ok(c["asks"] == 3 and db.one("select count(*) from client_asks a join night_findings n on n.id = a.finding_id where n.kind = 'round_sum' and a.group_of is null and a.group_key is null") == "3", "7. findings with no key (a night on the old code): one question each, as 207")

    # 8. the regroup of existing Drafts (made before 298: one question a line, no key on the question)
    db.sql("insert into night_findings (firm_id, client_id, kind, key, facts, state, first_seen, last_seen) select '%s', 'c1', 'no_narration', 'narr:old' || i, jsonb_build_object('party', 'Sample Retail', 'amt', 110000, 'gk', 'nn:receipt:sampleretail', 'gtext', '4 receipts from Sample Retail have no narration. What are they for?', 'ask_text', 'x'), 'ask', '2027-01-01', '2027-01-09' from generate_series(1, 4) i" % F1)
    db.sql("insert into client_asks (firm_id, client_id, finding_id, week, text, state, created_at) select firm_id, client_id, id, '2026-12-28', 'Receipt ' || key || ' has no narration. What is it for?', 'draft', now() - interval '1 day' + (right(key, 1)::int * interval '1 minute') from night_findings where key like 'narr:old%%'")
    # one of them was in a send (a test email): never regrouped
    db.sql("insert into ask_sends (firm_id, client_id, channel, test_mode, ask_ids, status, sent_by) select '%s', 'c1', 'email', true, array[a.id], 'sent', '%s' from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'narr:old4'" % (F1, OWN))
    # (review) a group where a person edited a question's words: left as it is
    db.sql("insert into night_findings (firm_id, client_id, kind, key, facts, state, first_seen, last_seen) select '%s', 'c1', 'round_sum', 'edt' || i, jsonb_build_object('party', 'Repairs', 'amt', 60000, 'gk', 'round:repairs', 'gtext', '2 round sums', 'ask_text', 'x'), 'ask', '2027-01-01', '2027-01-09' from generate_series(1, 2) i" % F1)
    db.sql("insert into client_asks (firm_id, client_id, finding_id, week, text, edited, state) select firm_id, client_id, id, '2026-12-28', 'Round sum ' || key, case when key = 'edt2' then 'Words a person wrote' end, 'draft' from night_findings where key like 'edt%%'")
    before = db.rows("select a.id, a.text, a.group_of, a.group_key from client_asks a join night_findings n on n.id = a.finding_id where n.key like 'narr:old%' order by n.key")
    ok(raises(lambda: db.sql("set role authenticated; select public.ask_regroup('%s', 'c1', 'b1')" % F1, OWN)) != "", "8. a member of the firm cannot run the regroup")
    r = json.loads(db.one("set role service_role; select public.ask_regroup('%s', 'c1', 'regroup-2026-12-29')" % F1))
    after = db.rows("select a.id, a.text, a.group_of, a.group_key, a.state from client_asks a join night_findings n on n.id = a.finding_id where n.key like 'narr:old%' order by n.key")
    ok(r["groups"] == 1 and r["joined"] == 2 and after[0]["group_of"] == "" and after[0]["text"].startswith("4 receipts from Sample Retail") and after[1]["group_of"] == after[0]["id"] and after[2]["group_of"] == after[0]["id"], "8. three open Drafts of one key: one question, two under it (" + json.dumps(r) + ")")
    ok(after[3]["group_of"] == "" and after[3]["text"] == before[3]["text"], "8. the one already in a send: untouched")
    ok(db.one("select count(*) from client_asks a join night_findings n on n.id = a.finding_id where n.key like 'edt%' and (a.group_of is not null or a.group_key is not null)") == "0", "8. a group with words a person edited: left as it is")
    ok(all(a["state"] == "draft" for a in after), "8. nothing sent, nothing closed")
    ok(raises(lambda: db.sql("set role service_role; select public.ask_regroup('%s', 'c1', 'regroup-2026-12-29')" % F1)) != "", "8. the same batch name twice: refused")
    u = json.loads(db.one("set role service_role; select public.ask_regroup_undo('regroup-2026-12-29')"))
    back = db.rows("select a.id, a.text, a.group_of, a.group_key from client_asks a join night_findings n on n.id = a.finding_id where n.key like 'narr:old%' order by n.key")
    ok(u["undone"] == 3 and [(b["text"], b["group_of"], b["group_key"]) for b in back] == [(b["text"], b["group_of"], b["group_key"]) for b in before], "8. undone: every question back as it was (" + json.dumps(u) + ")")
    # undo after a send: kept
    json.loads(db.one("set role service_role; select public.ask_regroup('%s', 'c1', 'b2')" % F1))
    hd = db.one("select a.id from client_asks a join night_findings n on n.id = a.finding_id where n.key = 'narr:old1'")
    db.sql("update client_asks set state = 'asked' where id = '%s'" % hd)
    u = json.loads(db.one("set role service_role; select public.ask_regroup_undo('b2')"))
    ok(u["undone"] == 0 and u["kept"] == 3, "8. a regroup already sent is not undone (kept as it went)")
    ok(db.one("select count(*) from daily_log where what in ('regroup', 'regroup_undo')") == "4", "8. each regroup and undo logged")
    # the send's questions changed by something else since: 298 stops, nothing changed
    db.sql("create or replace function public.ask_send_prepare__inner(p_client text, p_ids uuid[], p_channel text) returns jsonb language sql stable as 'select null::jsonb'")
    e = raises(lambda: db.sql(S298))
    ok("ask_send_prepare" in e and db.one("select prosrc from pg_proc where proname = 'ask_send_prepare__inner'").strip() == "select null::jsonb", "1b. a send function not 206's (nor 298's): stops, saying so, nothing changed")
finally:
    db.stop()
print(("%d failed" % len(fails)) if fails else "all passed")
sys.exit(1 if fails else 0)
