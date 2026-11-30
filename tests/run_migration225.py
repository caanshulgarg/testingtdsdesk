"""python3 run_migration225.py - server/tally-cloud/migration-225-recorder-dupkey.sql (30-Nov-2026, next-fix-recorder-dupkey;
FINCOM-CLOUD-STAGING-J / -H: on 25-Nov-2026 one book's recorder_lines request failed 24 times in a row with "duplicate key value
violates unique constraint", and the entries saved after it in Tally did not come in that day). On a throwaway PostgreSQL
(tests/tell_stand.py: port 31225 unless PG225_PORT, its data under /tmp/pgs-dup unless PG225_DIR, removed after; never a real
database), made-up firm, book, company GUID and entries only. Written before the file.
The cause, reproduced in 1: the add-on's line of a new entry carried the entry before it's ids (idsMismatch) and no body, so it
waited ('fetching'); the bridge then sent its "<line id>:resolved" line with Tally's entry under its own GUID, at the AlterID a line
already APPLIED (the entry's own line had come two seconds before). A line whose ids did not belong together skips the "same change
already here" check (51), so tally_recorder_line ended it 'applied' and its last UPDATE, outside its own exception block, broke
tally_recorder_lines_applied_once: the whole tally_recorder_apply rolled back, every line of the request with it, on every retry.
  0. the file (three functions: tally_recorder_line, tally_recorder_apply, tally_recorder_settle): one transaction, lock_timeout 10 s; add-only (no table changed, nothing dropped, deleted or truncated); names no real
     database; a guard that refuses it over a tally_recorder_line / tally_recorder_apply that is not the one staging runs (196's,
     53's) nor 225's, and over a second function of either name; each function its predecessor's text with every changed line
     marked "225"; security definer, search_path public, pg_temp; grants as live: tally_recorder_apply service_role only,
     tally_recorder_line nobody's; md5 printed
  1. the sequence of 25-Nov: entry line applied; the add-on's line of the next save with its MasterID, idsMismatch, no body:
     'fetching'; its ":resolved" line with Tally's entry at the same AlterID, in one request with a new entry: no error, the
     ":resolved" line 'duplicate' in plain words, the waiting line 'replaced', the new entry applied; one applied row of the change
  2. the same with any line id (not ":resolved"), and through tally_recorder_send: 'duplicate', never an error
  3. the ":resolved" line sent again (the bridge's retry): 'duplicate' (already), nothing stored twice
  4. any other error a line raises (direct path): that line alone 'failed' with plain words and its SQLSTATE, stored once as a
     'failed' row (sent again: the same row, its words updated), the rest of its request applied; once it goes in, the 'failed'
     row is settled ('replaced'). 4b: the answers in the request's order, the failed line going in later; an error that passes
     by itself (55P03, 40P01) raises the request as before, nothing stored
  7. the queue's path: a lock wait in the drain retries the message (applied whole once free); a line that keeps raising fails
     the message as before (retried, failed at the 5th try: tally_recorder_failures, 47's 'queued send failed' rows, the 'gap'
     alert), never 225's direct-path 'failed' answer
  5. a line that really is new at that AlterID (no applied twin) is still applied; the AlterID received still raised
  6. the file runs twice (the same functions after); the guard stops it over a function that is not staging's
RED_WITHOUT_225=1: the same checks without the file (1-6 fail)."""
import os, re, sys, json, hashlib, difflib
os.environ["TMPDIR"] = os.environ.get("PG225_DIR") or "/tmp/pgs-dup"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import pg_stand
import tell_stand as T
from tell_stand import q, js, F
M225 = os.path.join(T.SQLDIR, "migration-225-recorder-dupkey.sql")
RED = os.environ.get("RED_WITHOUT_225") == "1"
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

LINE_196 = "2733e41e483da8640486d059293d2483"     # md5(pg_get_functiondef) of tally_recorder_line on staging (30-Nov-2026) = 196's
APPLY_53 = "c5505b672a9f2d0404656b76aa714baf"     # the same for tally_recorder_apply = 53's
SETTLE_47 = "5ca563c856bdace199c74aed1ba3fd15"    # the same for tally_recorder_settle = 47's
text = open(M225).read() if os.path.exists(M225) and not RED else ""
low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
ok(bool(text), "the migration file is there")
if text: print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M225), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("commit;") == 1, "one transaction, lock_timeout 10 s")
body = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
ok(bool(text) and "delete from" not in code and not re.search(r"\b(truncate|drop)\b", code) and "create table" not in body and "alter table" not in body and "create index" not in body,
   "add-only: no table, index or row changed; nothing dropped, deleted or truncated")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
nfn = len(re.findall(r"create or replace function public\.", text))
ok(nfn == 3 and low.count("security definer set search_path = public, pg_temp") == nfn, "three functions, each security definer, search_path public, pg_temp (%d)" % nfn)
for g in ("revoke all on function public.tally_recorder_apply(uuid, uuid, uuid, jsonb) from public, anon, authenticated;",
          "grant execute on function public.tally_recorder_apply(uuid, uuid, uuid, jsonb) to service_role;",
          "revoke all on function public.tally_recorder_line(uuid, uuid, jsonb, bigint) from public, anon, authenticated, service_role;",
          "revoke all on function public.tally_recorder_settle(bigint, jsonb) from public, anon, authenticated, service_role;"):
    ok(g in text, "explicit: " + g)
ok(not re.search(r"grant execute on function public\.tally_recorder_(line|settle)\b", text), "tally_recorder_line, tally_recorder_settle: granted to nobody (as live)")
ok(LINE_196 in text and APPLY_53 in text and SETTLE_47 in text and "migration 225:" in text and "nothing was changed" in low, "the guard knows staging's three functions (md5) and says nothing was changed")
def block(t, name):
    ms = [m.start() for m in re.finditer(r"create or replace function public\." + name + r"\(", t)]
    if not ms: return ""
    i = ms[-1]; m = re.compile(r"\$(\w*)\$").search(t, i); tag = m.group(0); k = t.index(tag, m.end()) + len(tag); return t[i:t.index(";", k) + 1]
def marked(old, new, what):
    d = [x for x in difflib.unified_diff(old.split("\n"), new.split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
    bad = [x for x in d if x.startswith("+") and not re.search(r"--.*\b225\b", x) and not re.match(r"^\+\s*--", x)]
    ok(bool(new) and d and not bad, "%s: its text with %d changed lines, each marked '225' (unmarked: %s)" % (what, len(d), bad[:1]))
S = lambda f: open(os.path.join(T.SQLDIR, f)).read()
marked(block(S("migration-196-recorder-no-held.sql"), "tally_recorder_line"), block(text, "tally_recorder_line"), "tally_recorder_line (196's)")
marked(block(S("migration-53-recorder-placeholder-settled.sql"), "tally_recorder_apply"), block(text, "tally_recorder_apply"), "tally_recorder_apply (53's)")
marked(block(S("migration-47-recorder-queue-alerts.sql"), "tally_recorder_settle"), block(text, "tally_recorder_settle"), "tally_recorder_settle (47's)")

st = T.build(int(os.environ.get("PG225_PORT") or 31225), with221=True, with222=True)
db = st.db
def run_file(path):
    r = st.psql_text(open(path).read()); return r.returncode, (r.stderr or "")[-400:]
try:
    r = run_file(os.path.join(T.SQLDIR, "migration-224-tally-progress-now.sql")); ok(r[0] == 0, "the stand: 224 runs (as on staging) %s" % r[1][:200])
    fd = lambda fn: db.one("select md5(pg_get_functiondef('public.%s'::regprocedure))" % fn)
    ok(fd("tally_recorder_line(uuid,uuid,jsonb,bigint)") == LINE_196 and fd("tally_recorder_apply(uuid,uuid,uuid,jsonb)") == APPLY_53 and fd("tally_recorder_settle(bigint,jsonb)") == SETTLE_47,
       "the stand runs staging's tally_recorder_line, tally_recorder_apply and tally_recorder_settle (md5 of their definitions as read from staging)")
    if text:
        r = run_file(M225); ok(r[0] == 0, "the file runs: %s" % r[1][:300])
    B = "f79e4bc3-871d-4482-874d-000000000225"; D = "58d73e82-57f3-4f72-9f3d-14cc93a50225"; CG = "0c5fd9b3-7235-4cbb-b4cd-1124be590225"
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on) values (%s, %s, 'c225', 'MADE UP JOURNALS', '2026-04-01', '2026-03-31')" % (q(B), q(F)))
    db.sql("insert into tally_devices (id, firm_id, name, key_hash, version, info, last_seen) values (%s, %s, 'PC-225', 'h225', '2.5.6', '{}'::jsonb, now())" % (q(D), q(F)))
    db.sql("insert into tally_sync_cursor (book_id, firm_id, last_voucher_alterid, start_at, start_guid) values (%s, %s, 9000, '2026-11-01 10:00+05:30', %s)" % (q(B), q(F), q(CG)))
    G = lambda m: CG + "-%08x" % m
    def L(lid, mid, alt, guid=True, body=False, day="2026-10-27", no=None, ev="created", **kw):
        x = {"pc": "PC-225", "user": "Made-up User", "event": ev, "bridge": "go-test225", "vch_no": no or "J-%d" % mid, "line_id": lid, "alter_id": alt,
             "saved_at": "2026-11-25T09:16:00.000Z", "vch_date": day, "vch_type": "Journal", "master_id": str(mid), "object_guid": G(mid) if guid else None,
             "company_guid": CG, "company": "MADE UP JOURNALS", "again": ""}
        if body:
            x["vouchers"] = [{"guid": G(mid), "alter": alt, "type": "Journal", "no": no or "J-%d" % mid, "party": "Party A", "narr": "", "cancel": False, "opt": False,
                              "gstin": "", "pos": "", "ref": "", "refDate": "", "cmp": "", "fid": None, "day": day}]
            x["lines"] = [[G(mid), "Party A", -100.0, "", None, []], [G(mid), "Expense A", 100.0, "", None, []]]
        x.update(kw); return x
    def call(fn, lines, extra=""):
        return st.j("select %s(%s, %s, %s, %s%s)::text" % (fn, q(F), q(B), q(D), js(lines), extra))
    apply = lambda lines: call("tally_recorder_apply", lines)
    def res(r): return [(x.get("line_id"), x.get("state"), x.get("why") or "") for x in r.get("results", [])] if isinstance(r, dict) and "results" in r else [("error", "error", json.dumps(r)[:300])]
    def row(lid): return (db.rows("select id::text, state, coalesce(held_why, '') as why from tally_recorder_lines where book_id = %s and line_id = %s order by id desc limit 1" % (q(B), q(lid))) or [{"id": None, "state": None, "why": ""}])[0]
    def nrows(lid): return int(db.one("select count(*) from tally_recorder_lines where book_id = %s and line_id = %s" % (q(B), q(lid))))
    def napplied(mid, alt): return int(db.one("select count(*) from tally_recorder_lines where book_id = %s and object_guid = %s and alter_id = %d and state = 'applied'" % (q(B), q(G(mid)), alt)))
    def live(mid): return db.one("select count(*) from tally_vouchers where book_id = %s and guid = %s" % (q(B), q(G(mid)))) == "1"

    print("== 1. the sequence of 25-Nov-2026 (made-up ids)")
    r = res(apply([L("a-772", 772, 9411, body=True)])); ok(r[0][1] == "applied", "the entry's own line applied (%s)" % (r,))
    r = res(apply([L("b-772", 772, None, guid=False, idsMismatch=True, lineGuid=G(770), heldWhy="waiting: Tally busy (reading the entries saved before it)")]))
    ok(r[0][1] == "fetching", "the add-on's line of the next save, the same MasterID, ids not together, no body: 'fetching' (%s)" % (r,))
    r = apply([L("b-772:resolved", 772, 9411, body=True, idsMismatch=True), L("c-776", 776, 9415, body=True, day="2026-10-14", no="P-1914")])
    rr = res(r)
    ok("_error" not in r, "its ':resolved' line with Tally's entry at the applied AlterID, with a new entry in the same request: no error (%s)" % (r.get("_error", "")[:200] if isinstance(r, dict) else r))
    ok(rr[0][1] == "duplicate" and "already came as line" in rr[0][2], "the ':resolved' line: 'duplicate', in plain words (%s)" % (rr[:1],))
    ok(len(rr) > 1 and rr[1][1] == "applied" and live(776), "the new entry in the same request: applied, in the copy (%s)" % (rr[1:],))
    ok(row("b-772")["state"] == "replaced", "the waiting line: replaced by its ':resolved' line (%s)" % row("b-772")["state"])
    ok(napplied(772, 9411) == 1 and row("b-772:resolved")["state"] == "duplicate", "one applied row of that change; the ':resolved' row stored 'duplicate'")

    print("== 2. any line id; through tally_recorder_send")
    r = res(apply([L("x-772-again", 772, 9411, body=True, idsMismatch=True)])); ok(r[0][1] == "duplicate", "another line id, ids not together, Tally's entry at that AlterID: 'duplicate' (%s)" % (r,))
    r = call("tally_recorder_send", [L("y-772-again", 772, 9411, body=True, idsMismatch="true"), L("c-778", 778, 9417, body=True, day="2026-10-17", no="P-1931")], ", false")
    rr = res(r); ok("_error" not in r and rr[0][1] == "duplicate" and rr[1][1] == "applied", "tally_recorder_send: 'duplicate', the next entry applied (%s)" % (rr,))

    print("== 3. the bridge's retry of the ':resolved' line")
    n0 = nrows("b-772:resolved")
    r = res(apply([L("b-772:resolved", 772, 9411, body=True, idsMismatch=True), L("c-776", 776, 9415, body=True, day="2026-10-14", no="P-1914")]))
    ok([x[1] for x in r] == ["duplicate", "duplicate"] and nrows("b-772:resolved") == n0 and nrows("c-776") == 1, "sent again: both 'duplicate' (already), nothing stored twice (%s)" % ([x[:2] for x in r],))

    print("== 4. any other error of one line")
    db.sql("""create or replace function test225_boom() returns trigger language plpgsql as $t$ begin
                if new.state = 'received' and current_setting('test225.boom', true) = 'on' then
                  if new.line_id like 'boom%%' then raise exception 'made-up failure of the test'; end if;
                  if new.line_id like 'lock%%' then raise exception using errcode = '55P03', message = 'made-up lock wait'; end if;
                  if new.line_id like 'dead%%' then raise exception using errcode = '40P01', message = 'made-up deadlock'; end if;
                end if; return new; end $t$;
              create trigger test225_boom before insert on tally_recorder_lines for each row execute function test225_boom();""")
    db.sql("alter database postgres set test225.boom = 'on'")
    r = apply([L("boom-1", 780, 9420, body=True, day="2026-10-14", no="G-130"), L("c-782", 782, 9422, body=True, day="2026-10-15", no="G-131")])
    rr = res(r)
    ok("_error" not in r and rr[0][1] == "failed" and "could not store this line" in rr[0][2] and "sends it again" in rr[0][2], "the line that raised: 'failed', in plain words (%s)" % (rr[:1],))
    ok(r["results"][0].get("code") == "P0001", "its SQLSTATE in the answer, for tally-ingest's error report (%s)" % r["results"][0].get("code"))
    ok(len(rr) > 1 and rr[1][1] == "applied" and live(782), "the rest of its request applied (%s)" % (rr[1:],))
    ok(row("boom-1")["state"] == "failed" and nrows("boom-1") == 1 and not live(780), "a 'failed' row stored for it; its entry not in the copy")
    r = res(apply([L("boom-1", 780, 9420, body=True, day="2026-10-14", no="G-130")]))
    ok(r[0][1] == "failed" and nrows("boom-1") == 1, "sent again while it still fails: 'failed', still one row (%s)" % (r,))
    db.sql("alter database postgres set test225.boom = 'off'")
    failed_id = row("boom-1")["id"]
    r = res(apply([L("boom-1", 780, 9420, body=True, day="2026-10-14", no="G-130")]))
    ok(r[0][1] == "applied" and live(780), "sent again once it can be stored: applied (%s)" % (r,))
    old = db.rows("select state, held_why from tally_recorder_lines where id = %s" % failed_id)[0]
    ok(old["state"] == "replaced" and "sent again and stored: applied" in old["held_why"] and int(db.one("select count(*) from tally_recorder_lines where book_id = %s and line_id = 'boom-1' and state = 'failed'" % q(B))) == 0,
       "the earlier 'failed' row settled: replaced (%s)" % old)
    db.sql("alter database postgres set test225.boom = 'on'")
    print("== 4b. ordering after a failure; errors that pass by themselves")
    r = apply([L("o-1", 790, 9430, body=True, day="2026-10-20", no="O-1"), L("boom-o", 791, 9431, body=True, day="2026-10-20", no="O-2"), L("o-3", 792, 9432, body=True, day="2026-10-20", no="O-3")])
    ok([x[:2] for x in res(r)] == [("o-1", "applied"), ("boom-o", "failed"), ("o-3", "applied")], "the answers in the request's order: applied, failed, applied (%s)" % ([x[:2] for x in res(r)],))
    db.sql("alter database postgres set test225.boom = 'off'")
    r = res(apply([L("boom-o", 791, 9431, body=True, day="2026-10-20", no="O-2")]))
    ok(r[0][1] == "applied" and live(791) and int(db.one("select recorder_max_alter from tally_sync_cursor where book_id = %s" % q(B))) >= 9432, "the failed line goes in later, sent again: applied; the AlterID received is the highest (%s)" % (r,))
    db.sql("alter database postgres set test225.boom = 'on'")
    for lid, code in (("lock-1", "55P03"), ("dead-1", "40P01")):
        lines = [L("t-" + lid, 793 if lid == "lock-1" else 794, 9440 if lid == "lock-1" else 9441, body=True, day="2026-10-21", no="T-" + lid), L(lid, 795, 9442, body=True, day="2026-10-21", no="T-9")]
        p = st.psql_text("\\set VERBOSITY verbose\nselect tally_recorder_apply(%s, %s, %s, %s);" % (q(F), q(B), q(D), js(lines)))
        r = {"_error": p.stderr} if p.returncode else {"ok": p.stdout[:200]}
        ok("_error" in r and ("ERROR:  " + code) in r["_error"], "a line raising %s on the direct path: the request raises as before (tried again whole) (%s)" % (code, str(r)[:120]))
        ok(nrows(lid) == 0 and nrows("t-" + lid) == 0, "%s: nothing of that request stored, no 'failed' row" % code)
    db.sql("alter database postgres set test225.boom = 'off'")
    r = res(apply([L("t-lock-1", 793, 9440, body=True, day="2026-10-21", no="T-lock-1"), L("lock-1", 795, 9442, body=True, day="2026-10-21", no="T-9")]))
    ok([x[1] for x in r] == ["applied", "applied"], "sent again once the lock is free: applied (%s)" % ([x[:2] for x in r],))

    print("== 5. a new change is still applied")
    r = res(apply([L("d-785", 785, 9425, body=True, day="2026-10-27", no="G-140")]))
    ok(r[0][1] == "applied" and live(785), "a new entry with ids together: applied (%s)" % (r,))
    r = res(apply([L("d-785-alt", 785, 9427, body=True, day="2026-10-27", no="G-140", ev="altered", idsMismatch=True)]))
    ok(r[0][1] == "applied" and napplied(785, 9427) == 1, "its alteration (a new AlterID) with ids not together: applied (%s)" % (r,))
    ok(int(db.one("select recorder_max_alter from tally_sync_cursor where book_id = %s" % q(B)) or 0) >= 9425, "the AlterID received raised")

    print("== 7. the queue's path (tally_recorder_send queued, the drain): a line that raises fails the message as before")
    db.sql("alter database postgres set test225.boom = 'on'")
    def pend(m): return (db.rows("select state, tries::text, coalesce(why, '') as why from tally_recorder_pending where msg_id = %s" % m) or [{}])[0]
    def drain(): db.sql("select pgmq.set_vt('tally_recorder', msg_id, 0) from pgmq.q_tally_recorder"); return st.j("select tally_recorder_drain(5000)::text")
    q1 = call("tally_recorder_send", [L("q-1", 800, 9450, body=True, day="2026-10-22", no="Q-1"), L("lock-q", 801, 9451, body=True, day="2026-10-22", no="Q-2")], ", true")
    m1 = q1.get("msg"); ok(bool(m1) and q1.get("queued") == 2, "queued (%s)" % q1)
    d = drain()
    ok(d.get("retried") == 1 and d.get("done") == 0 and pend(m1).get("state") == "pending" and "lock was not free" in pend(m1).get("why", ""), "a lock wait in the drain: the message retried, never a 'failed' line (%s %s)" % (d, pend(m1)))
    ok(nrows("q-1") == 0 and nrows("lock-q") == 0, "nothing of it stored yet")
    db.sql("alter database postgres set test225.boom = 'off'")
    d = drain()
    ok(d.get("done") == 1 and pend(m1).get("state") == "done" and row("q-1")["state"] == "applied" and row("lock-q")["state"] == "applied", "the lock free: the message applied whole on its next try (%s)" % d)
    db.sql("alter database postgres set test225.boom = 'on'")
    q2 = call("tally_recorder_send", [L("q-3", 802, 9452, body=True, day="2026-10-23", no="Q-3"), L("boom-q", 803, 9453, body=True, day="2026-10-23", no="Q-4")], ", true")
    m2 = q2.get("msg"); ds = [drain() for _ in range(5)]
    ok([x.get("retried") for x in ds[:4]] == [1, 1, 1, 1] and ds[4].get("failed") == 1, "a line that raises: the message retried 4 times, failed at the 5th (%s)" % ([(x.get("retried"), x.get("failed")) for x in ds],))
    ok(pend(m2).get("state") == "failed" and int(db.one("select count(*) from tally_recorder_failures where msg_id = %s" % m2)) == 1, "the message failed, kept in tally_recorder_failures")
    qf = db.rows("select line_id, state, held_why from tally_recorder_lines where book_id = %s and line_id in ('q-3', 'boom-q') order by id" % q(B))
    ok([(x["line_id"], x["state"]) for x in qf] == [("q-3", "failed"), ("boom-q", "failed")] and all(x["held_why"].startswith("queued send failed after 5 tries") for x in qf),
       "its lines kept 'failed' with 47's words (the gap check counts 'queued send failed%%'): %s" % [(x["line_id"], x["held_why"][:40]) for x in qf])
    ok(not any("could not store this line" in x["held_why"] for x in qf), "never 225's direct-path words on the queue's path (the bridge marked those lines sent)")
    ok(int(db.one("select count(*) from tally_alerts where book_id = %s and kind = 'gap' and data ? 'queueFailed'" % q(B))) == 1, "the book's 'gap' alert raised")
    db.sql("alter database postgres set test225.boom = 'off'")

    print("== 6. runs twice; the guard")
    if text:
        fns = lambda: (fd("tally_recorder_line(uuid,uuid,jsonb,bigint)"), fd("tally_recorder_apply(uuid,uuid,uuid,jsonb)"), fd("tally_recorder_settle(bigint,jsonb)"))
        before = fns()
        r = run_file(M225); ok(r[0] == 0 and before == fns(), "runs again: the same three functions (%s)" % r[1][:200])
        print("  md5 of the definitions after 225: tally_recorder_line %s, tally_recorder_apply %s, tally_recorder_settle %s" % before)
        inner = pg_stand.migration_body(M225)
        r = st.psql_text("begin;\ncreate or replace function public.tally_recorder_apply(p_firm uuid, p_book uuid, p_device uuid, p_lines jsonb) returns jsonb language sql as $x$ select '{}'::jsonb $x$;\n" + inner + "\nrollback;\n")
        ok(r.returncode != 0 and "migration 225:" in r.stderr and "Nothing was changed" in r.stderr, "over a tally_recorder_apply that is not staging's: refused (%s)" % r.stderr.strip()[-160:])
        r = st.psql_text("begin;\ncreate function public.tally_recorder_line(p uuid) returns jsonb language sql as $x$ select '{}'::jsonb $x$;\n" + inner + "\nrollback;\n")
        ok(r.returncode != 0 and "migration 225:" in r.stderr, "with a second function named tally_recorder_line: refused (%s)" % r.stderr.strip()[-160:])
    else:
        ok(False, "runs twice (no file)")
    can = lambda fn, role: db.one("select has_function_privilege(%s, %s, 'execute')" % (q(role), q(fn)))
    A, LN = "public.tally_recorder_apply(uuid, uuid, uuid, jsonb)", "public.tally_recorder_line(uuid, uuid, jsonb, bigint)"
    ok(can(A, "service_role") == "t" and can(A, "anon") == "f" and can(A, "authenticated") == "f", "grants: tally_recorder_apply service_role only")
    ok(can(LN, "service_role") == "f" and can(LN, "anon") == "f" and can(LN, "authenticated") == "f", "grants: tally_recorder_line nobody's")
    SE = "public.tally_recorder_settle(bigint, jsonb)"
    ok(can(SE, "service_role") == "f" and can(SE, "anon") == "f" and can(SE, "authenticated") == "f", "grants: tally_recorder_settle nobody's")
finally:
    try: db.sql("alter database postgres reset test225.boom")
    except Exception: pass
    st.stop()
print("\n%s: %d failed" % ("FAILED" if fails else "PASSED", len(fails)))
raise SystemExit(1 if fails else 0)
