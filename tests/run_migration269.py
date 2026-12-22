"""python3 tests/run_migration269.py - server/tally-cloud/migration-269-tally-connect.sql (22-Dec-2026, branch tally-connect-w1).
On a throwaway PostgreSQL (tests/tell_stand.py: port 31269 unless PG269_PORT, its data under /tmp/rg269 unless PG269_DIR,
removed after; never a real database): the chain run_migration265.py builds (221, 222, 231, 238, 250, 251, 265), 211's
tally_book_for, then 269. Made-up firm, clients, books and days only.
  0. the file: one transaction, lock_timeout 10 s; add-only; names no real database; security definer, search_path public,
     pg_temp; 211's and 265's texts with every changed line marked "269"; the guard knows staging's md5s (and the stand runs
     those texts); the guard stops it over another text with "Nothing was changed"; runs twice; grants explicit; md5 printed
  1. the download code: made by owner or staff (not a member who only looks), 32 hex, only its sha256 kept; used once (a
     second claim: used); 10 minutes (then: expired); a made-up code: expired; at most 5 waiting; the person who made it no
     longer owner or staff, or the firm paused: not allowed; the service role only claims; the key is a computer key
  2. Disconnect: the book is not given to the bridge (tally_book_for null), its waiting posting stays waiting and is named
     for the take to skip, nothing is queued for it; a member who only looks cannot; Reconnect gives it back; Reconnect all;
     unlinked while disconnected: the pause goes with the link
  3. older years: once the year FinCom started by itself is read, the year before it, one at a time, back to the book's first
     day; a year a person chose is never moved; the older year's days go out paced (at most 3 by day)
  4. tally_connect_status: one row a linked company, masters by type, years newest first with done / reading / queued and
     Tally's count only when every day is counted; the computer's name, never the Windows login; another firm sees nothing"""
import os, re, sys, json, hashlib, difflib, datetime
os.environ["TMPDIR"] = os.environ.get("PG269_DIR") or "/tmp/rg269"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
SQ = T.SQLDIR
M = lambda n: os.path.join(SQ, sorted(x for x in os.listdir(SQ) if x.startswith("migration-%s-" % n) and "index" not in x)[0])
M211, M251, M265, M269 = M("211"), M("251"), M("265"), M("269")
M98, M202, M203, M222 = M("98"), M("202"), M("203"), M("222")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M269).read(); low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M269), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("\ncommit;") == 1, "one transaction, lock_timeout 10 s")
outer = re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S)
ok(not re.search(r"\b(drop|truncate|delete\s+from|insert\s+into|update\s+\w+\s+set)\b", outer) and not re.search(r"alter\s+table\s+\S+\s+(drop|alter|rename)", outer), "add-only: nothing dropped or altered, no row written by the file itself")
ok(re.findall(r"create or replace function public\.(\w+)\(", code) == ["tally_install_token_mint", "tally_install_token_claim", "tally_link_pause", "tally_link_resume", "tally_link_resume_all",
   "tally_links_unpause", "tally_post_link_paused", "tally_period_year_done", "tally_book_for", "tally_autoday_queue_of", "tally_period_next_paced_part", "tally_period_next_paced",
   "tally_period_heads", "tally_period_entries", "tally_post_linked_ok", "tally_post_linked_open", "tally_connect_status"], "its functions only")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
ok(low.count("security definer set search_path = public, pg_temp") == 17, "security definer, search_path public, pg_temp (x17)")
ok("nothing was changed" in low and low.count("raise exception 'migration 269:") >= 5, "the guard says Nothing was changed")
ok(not re.search(r"tallyrequest|<envelope|formcollection|fincomvoucher", low.split("begin;", 1)[1]), "no Tally request in the file")
ok(not re.search(r"\b(ai|artificial intelligence|smart)\b", "\n".join(re.findall(r"'([^']{12,})'", text)).lower()), "plain words")
for fn, args, want in (("tally_install_token_mint", "", "authenticated, service_role"), ("tally_install_token_claim", "text, text, jsonb", "service_role"),
                       ("tally_link_pause", "uuid", "authenticated, service_role"), ("tally_link_resume", "uuid", "authenticated, service_role"),
                       ("tally_link_resume_all", "", "authenticated, service_role"), ("tally_post_link_paused", "uuid, text, text, text", "service_role"),
                       ("tally_period_next_paced", "uuid, integer, boolean", "service_role"), ("tally_period_next_paced_part", "uuid, integer, boolean, date", "service_role"),
                       ("tally_period_heads", "uuid, date, jsonb, text", "service_role"), ("tally_period_entries", "uuid, date, jsonb, jsonb, jsonb, jsonb", "service_role"),
                       ("tally_post_linked_ok", "uuid, text, text, uuid, text", "service_role"), ("tally_post_linked_open", "uuid, uuid, text", "service_role"),
                       ("tally_period_year_done", "uuid, date", "service_role"), ("tally_connect_status", "", "authenticated, service_role"),
                       ("tally_book_for", "uuid, text", "service_role")):
    ok(("revoke all on function public.%s(%s) from public, anon, authenticated;" % (fn, args)) in text and ("grant execute on function public.%s(%s) to %s;" % (fn, args, want)) in text, "%s: revoke all, grant %s" % (fn, want))
def block(t, name):
    i = t.index("create or replace function public." + name + "("); m = re.compile(r"\bas\s+(\$\w*\$)", re.I).search(t, i); tag = m.group(1)
    k = t.index(tag, m.end()); return t[m.end():k]
# every function replaced: staging's text with each added or changed line marked 269 (lines removed only where one was changed)
for fn, src, new, rm in (("tally_book_for", M211, "tally_book_for", 0), ("tally_autoday_queue_of", M265, "tally_autoday_queue_of", 0), ("tally_period_next_paced", M265, "tally_period_next_paced_part", 0),
                         ("tally_period_heads", M98, "tally_period_heads", 1), ("tally_period_entries", M222, "tally_period_entries", 1),
                         ("tally_post_linked_ok", M203, "tally_post_linked_ok", 0), ("tally_post_linked_open", M202, "tally_post_linked_open", 0)):
    d = [x for x in difflib.unified_diff(block(open(src).read(), fn).split("\n"), block(text, new).split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
    ok(d and all(re.search(r"--.*\b269\b", x) for x in d if x.startswith("+")) and sum(1 for x in d if x.startswith("-")) == rm, "%s: %s's text, %d lines changed, each marked 269 (%s)" % (new, os.path.basename(src)[:13], len(d), [x for x in d if not re.search(r"\b269\b", x)][:2]))

st = T.build(int(os.environ.get("PG269_PORT") or 31269), with221=True, with222=True); db = st.db; j = st.j
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
fy = lambda k: datetime.date(FY.year - k, 4, 1)
OF, OUT = "13131313-0000-4000-8000-000000000269", "12121212-0000-4000-8000-000000000269"
DEV = "d0d0d0d0-0000-4000-8000-000000000269"
BK, B2 = "819d4a59-4cee-4bf7-8f8c-000000001269", "819d4a59-4cee-4bf7-8f8c-000000002269"
def svc(s): return j("set role service_role; select (%s)::text" % s)
def as_(uid, s): return j("set role authenticated; select (%s)::text" % s, uid=uid, role="authenticated")
md5 = lambda f: db.one("select md5(prosrc) from pg_proc where oid = to_regprocedure('public.%s')" % f)
try:
    for n in ("231", "238", "250"):
        r = st.psql_text(open(M(n)).read()); ok(r.returncode == 0, "%s runs on the stand%s" % (n, "" if not r.returncode else ": " + r.stderr[-300:]))
    db.sql("""alter table tally_vouchers add column if not exists source text not null default 'tally';
      alter table tally_post_ids add column if not exists withdrawn_at timestamptz, add column if not exists withdrawn_by uuid, add column if not exists withdrawn_why text,
        add column if not exists undone_at timestamptz, add column if not exists undone_by uuid, add column if not exists undone_why text;
      create table if not exists gst_returns (firm_id uuid, gstin text, form text, period text, status text, data jsonb);""")
    db.sql("create or replace function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = job_name returning true $$")
    for p in (M251, M265):
        r = st.psql_text(open(p).read()); ok(r.returncode == 0, "%s runs on the stand%s" % (os.path.basename(p)[:13], "" if not r.returncode else ": " + r.stderr[-300:]))
    # staging's pieces the stand lacks: pgcrypto in schema extensions, the firm's status and subscriptions, 211's tally_book_for, a posting's GUID
    t211 = open(M211).read(); i = t211.index("create or replace function public.tally_book_for"); t211 = t211[i:t211.index("commit;", i)]
    db.sql("""create schema if not exists extensions; create extension if not exists pgcrypto with schema extensions;
      alter table firms add column if not exists status text not null default 'active';
      create table if not exists subscriptions (firm_id uuid, status text);
      alter table tally_post_jobs add column if not exists company_guid text;
      alter table tally_ledgers add column if not exists deleted_at timestamptz;""")
    r = st.psql_text(t211); ok(r.returncode == 0, "211's tally_book_for on the stand " + (r.stderr or "")[-200:])
    # 203's tally_post_linked_ok and 202's tally_post_linked_open (the posting path's own test: run_migration269_post.py)
    def fblock(path, name):
        t = open(path).read(); i = t.index("create or replace function public." + name + "("); m = re.compile(r"\bas\s+(\$\w*\$)", re.I).search(t, i); tag = m.group(1)
        k = t.index(tag, m.end()); return t[i:t.index(";", k + len(tag)) + 1]
    r = st.psql_text("set check_function_bodies = off;\n" + fblock(M203, "tally_post_link_guid") + "\n" + fblock(M203, "tally_post_beat_cos") + "\n" + fblock(M203, "tally_post_linked_ok") + "\n" + fblock(M202, "tally_post_linked_open"))
    ok(r.returncode == 0, "203's and 202's posting gates on the stand " + r.stderr[-200:])
    ok(md5("tally_book_for(uuid,text)") == "cccbd30f1d52cc3eee0e26bd4be54ad5", "the stand runs 211's tally_book_for, the md5 staging runs")
    ok(md5("tally_autoday_queue_of(uuid)") == "acdeeb5867fea924935187252f05fc1d", "the stand runs 265's tally_autoday_queue_of, the md5 staging runs")
    STAGING = {"tally_book_for(uuid,text)": "cccbd30f1d52cc3eee0e26bd4be54ad5", "tally_autoday_queue_of(uuid)": "acdeeb5867fea924935187252f05fc1d",
               "tally_period_next_paced(uuid,integer,boolean)": "6fb21a0344adbb9af86206f12ebe83dc", "tally_period_heads(uuid,date,jsonb,text)": "c8de3a5b7dfedaea9272c48f79adf670",
               "tally_period_entries(uuid,date,jsonb,jsonb,jsonb,jsonb)": "76db518897c0def398b79daaf46f7b75", "tally_post_linked_ok(uuid,text,text,uuid,text)": "9230a2ac11418069f9881000bfeb1f3e",
               "tally_post_linked_open(uuid,uuid,text)": "8f56297f81f4354e3363e6a331c1d5fc"}
    bad = {f: md5(f) for f, m in STAGING.items() if md5(f) != m}
    ok(not bad, "the stand runs staging's text of all seven functions replaced (%s)" % bad)
    ok(all(("('public.%s', '%s'," % (f, m)) in text for f, m in STAGING.items()), "the guard knows those seven md5s")
    # the guard: another text of tally_book_for stops it, nothing changed
    src = db.one("select prosrc from pg_proc where proname = 'tally_book_for'")
    db.sql("create or replace function public.tally_book_for(p_firm uuid, p_company text) returns uuid language sql as $x$ select null::uuid $x$")
    r = st.psql_text(text)
    ok(r.returncode != 0 and "Nothing was changed" in r.stderr and db.one("select to_regclass('public.tally_install_tokens')::text") is None
       and db.one("select count(*) from information_schema.columns where table_name = 'tally_links' and column_name = 'paused_at'") == "0", "guard: another text stops it, nothing changed (%s)" % r.stderr.strip()[-100:])
    db.sql("create or replace function public.tally_book_for(p_firm uuid, p_company text) returns uuid language plpgsql security definer set search_path = public, pg_temp as $function$%s$function$" % src)
    r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-500:]))
    r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    for fn, want in (("tally_install_token_claim", "EXECUTE:service_role"), ("tally_install_token_mint", "EXECUTE:authenticated,EXECUTE:service_role"), ("tally_connect_status", "EXECUTE:authenticated,EXECUTE:service_role"), ("tally_post_link_paused", "EXECUTE:service_role")):
        g = db.one("select string_agg(privilege_type || ':' || grantee, ',' order by grantee) from information_schema.role_routine_grants where routine_name = %s and grantee in ('anon', 'authenticated', 'public', 'PUBLIC', 'service_role')" % q(fn))
        ok(g == want, "%s grants: %s" % (fn, g))
    g = db.one("select coalesce(string_agg(privilege_type || ':' || grantee, ','), 'none') from information_schema.role_table_grants where table_name = 'tally_install_tokens' and grantee in ('anon', 'authenticated', 'PUBLIC')")
    ok(g == "none" and db.one("select relrowsecurity::text from pg_class where relname = 'tally_install_tokens'") == "true", "tally_install_tokens: RLS on, nothing granted to members (%s)" % g)

    print("== 1. the download code")
    db.sql("insert into firms (id, name) values (%s, 'Other Made-up Firm'); insert into members values (%s, %s, 'Other', 'owner', true)" % (q(OF), q(OUT), q(OF)))
    m = as_(T.STAFF, "tally_install_token_mint()")
    tok = m.get("token", "")
    ok(re.fullmatch(r"[0-9a-f]{32}", tok or "") is not None and m.get("expires_at"), "staff: a 32-hex code and its expiry (%s)" % {k: (v if k != "token" else "…") for k, v in m.items()})
    row = db.rows("select token_hash, extract(epoch from expires_at - created_at)::int as life, created_by::text as by from tally_install_tokens")
    ok(len(row) == 1 and row[0]["token_hash"] == hashlib.sha256(tok.encode()).hexdigest() and int(row[0]["life"]) == 600 and row[0]["by"] == T.STAFF
       and db.one("select count(*) from tally_install_tokens t where t::text like %s" % q("%" + tok + "%")) == "0", "only its sha256 kept, 10 minutes, made by staff")
    x = as_(T.LOOK, "tally_install_token_mint()"); ok("_error" in x and "not allowed" in x["_error"], "a member who only looks: not allowed")
    x = as_(T.OWNER, "tally_install_token_claim(%s, 'X', '{}'::jsonb)" % q(tok)); ok("_error" in x, "a member cannot claim (service role only)")
    c = svc("tally_install_token_claim(%s, 'OFFICE PC', '{\"ip\": \"203.0.113.9\"}'::jsonb)" % q(tok))
    key = c.get("key", "")
    dv = db.rows("select firm_id::text as f, name, key_hash, created_by::text as by from tally_devices where id = %s" % q(c.get("device_id"))) if c.get("device_id") else []
    ok(c.get("ok") is True and re.fullmatch(r"fcd_[0-9a-f]{48}", key) is not None and dv and dv[0]["f"] == F and dv[0]["name"] == "OFFICE PC"
       and dv[0]["key_hash"] == hashlib.sha256(key.encode()).hexdigest() and dv[0]["by"] == T.STAFF, "claimed: a computer key of the firm, made by the code's maker, only its sha256 kept")
    ok(db.one("select used_ip || '|' || (used_device is not null)::text from tally_install_tokens") == "203.0.113.9|true", "the code: used, the computer and address kept")
    c2 = svc("tally_install_token_claim(%s, 'OFFICE PC', '{}'::jsonb)" % q(tok)); ok(c2 == {"ok": False, "reason": "used"}, "a second claim: used (%s)" % c2)
    ok(db.one("select count(*) from tally_devices where firm_id = %s and name = 'OFFICE PC'" % q(F)) == "1", "one computer made, not two")
    tn = as_(T.OWNER, "tally_install_token_mint()")["token"]
    cn = svc("tally_install_token_claim(%s, %s, '{}'::jsonb)" % (q(tn), q("<b>NIGHT\nPC</b>'\x07 " + "y" * 90)))
    nm = db.one("select name from tally_devices where id = %s" % q(cn.get("device_id")))
    ok(cn.get("ok") is True and nm.startswith("bNIGHTPC/b") and len(nm) <= 60 and not re.search(r"[<>'\x00-\x1f]", nm), "the computer's name kept without markup or control characters, at most 60 (%r)" % nm[:16])
    t2 = as_(T.OWNER, "tally_install_token_mint()")["token"]
    db.sql("update tally_install_tokens set expires_at = now() - interval '1 second' where token_hash = %s" % q(hashlib.sha256(t2.encode()).hexdigest()))
    ok(svc("tally_install_token_claim(%s, 'A', '{}'::jsonb)" % q(t2)) == {"ok": False, "reason": "expired"}, "after 10 minutes: expired")
    ok(svc("tally_install_token_claim(%s, 'A', '{}'::jsonb)" % q("0" * 32)) == {"ok": False, "reason": "expired"} and svc("tally_install_token_claim('nonsense', 'A', '{}'::jsonb)") == {"ok": False, "reason": "expired"}, "a made-up code: expired")
    t3 = as_(T.STAFF, "tally_install_token_mint()")["token"]
    db.sql("update members set role = 'readonly' where user_id = %s" % q(T.STAFF))
    ok(svc("tally_install_token_claim(%s, 'A', '{}'::jsonb)" % q(t3)) == {"ok": False, "reason": "not_allowed"}, "its maker no longer staff: not allowed, no computer made")
    db.sql("update members set role = 'staff' where user_id = %s" % q(T.STAFF))
    t4 = as_(T.STAFF, "tally_install_token_mint()")["token"]
    db.sql("insert into subscriptions values (%s, 'paused')" % q(F))
    ok(svc("tally_install_token_claim(%s, 'A', '{}'::jsonb)" % q(t4)) == {"ok": False, "reason": "not_allowed"}, "the firm paused: not allowed")
    db.sql("delete from subscriptions")
    for _ in range(5): as_(T.OWNER, "tally_install_token_mint()")
    x = as_(T.OWNER, "tally_install_token_mint()"); ok("_error" in x and "Five download links" in x["_error"], "a sixth waiting code: refused in plain words")
    ok(db.one("select count(*) from tally_devices where firm_id = %s and name = 'A'" % q(F)) == "0", "no computer made by a refused claim")

    print("== 2. Disconnect and Reconnect")
    db.sql("""insert into tally_devices (id, firm_id, name, key_hash, last_seen, info) values (%(D)s, %(F)s, 'MADEUP-PC', 'kh269', now(), '{}'::jsonb);
      insert into clients (id, firm_id, name, gstin) values ('c269', %(F)s, 'Made-up Traders', ''), ('c269b', %(F)s, 'Made-up Mills', '');
      insert into tally_companies (firm_id, company, client_id, book_id, device_id) values (%(F)s, 'MADE UP TRADERS', 'c269', %(B)s, %(D)s), (%(F)s, 'MADE UP MILLS', 'c269b', %(B2)s, %(D)s);
      insert into tally_books (book_id, firm_id, client_id, company, from_date, ledgers_at) values (%(B)s, %(F)s, 'c269', 'MADE UP TRADERS', %(FROM)s, now()), (%(B2)s, %(F)s, 'c269b', 'MADE UP MILLS', null, now());
      insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, device_id, computer, windows_user, posting_allowed, state, linked_at, version, how)
      values (%(F)s, %(B)s, 'c269', 'b20abc61-0000-4000-8000-79149af01269', 'MADE UP TRADERS', %(D)s, 'MADEUP-PC', 'madeup-login', true, 'linked', now(), 1, 'auto'),
             (%(F)s, %(B2)s, 'c269b', 'b20abc61-0000-4000-8000-79149af02269', 'MADE UP MILLS', %(D)s, 'MADEUP-PC', 'madeup-login', true, 'linked', now(), 1, 'person');
      insert into tally_post_jobs (id, firm_id, client_id, company, status, n, payload, device_id, created_by, created_at)
      values ('00000001-0000-4000-8000-000000000269', %(F)s, 'c269', 'MADE UP TRADERS', 'waiting', 1, '{}'::jsonb, %(D)s, %(S)s, now()),
             ('00000002-0000-4000-8000-000000000269', %(F)s, 'c269b', 'MADE UP MILLS', 'waiting', 1, '{}'::jsonb, %(D)s, %(S)s, now());"""
           % {"D": q(DEV), "F": q(F), "B": q(BK), "B2": q(B2), "S": q(T.STAFF), "FROM": q((fy(2) + datetime.timedelta(days=90)).isoformat())})
    bookfor = lambda co: db.one("set role service_role; select tally_book_for(%s, %s)::text" % (q(F), q(co)))
    ok(bookfor("MADE UP TRADERS") == BK, "linked: the bridge's reads go into the book")
    x = as_(T.LOOK, "tally_link_pause(%s)" % q(BK)); ok("_error" in x and "not allowed" in x["_error"], "a member who only looks cannot disconnect")
    p = as_(T.STAFF, "tally_link_pause(%s)" % q(BK))
    ok(p.get("paused_at") and p.get("paused_by") == T.STAFF and p.get("paused_device") == DEV and p.get("version") == 2 and p.get("state") == "linked" and "windows_user" not in p,
       "disconnected: who, when, the computer, version 2, still linked, no Windows login in the answer")
    ok(as_(T.STAFF, "tally_link_pause(%s)" % q(BK)).get("version") == 2, "disconnect again: nothing changes")
    ok(bookfor("MADE UP TRADERS") is None and bookfor("MADE UP MILLS") == B2, "disconnected: no book for the bridge (its reads refused as not linked); the other company goes on")
    paused_post = lambda co, client: db.one("set role service_role; select tally_post_link_paused(%s, %s, %s, null)::text" % (q(F), q(client), q(co)))
    ok(paused_post("MADE UP TRADERS", "c269") == "true" and paused_post("MADE UP MILLS", "c269b") == "false", "its postings held back from every take (tally_post_link_paused), the other's not (take: run_migration269_post.py)")
    ok(j("set role service_role; select tally_period_next_paced(%s::uuid, 30, true)::text" % q(BK)) == [], "nothing handed out for it, at once")
    ok(db.one("select string_agg(status, ',' order by id) from tally_post_jobs where firm_id = %s" % q(F)) == "waiting,waiting", "both postings still waiting (nothing held, nothing removed)")
    n = db.one("select tally_autoday_queue_of(%s)::text" % q(BK))
    ok(n == "0" and db.one("select count(*) from tally_period_pulls where book_id = %s" % q(BK)) == "0", "nothing queued for it, no reading started")
    r_ = as_(T.STAFF, "tally_link_resume(%s)" % q(BK))
    ok(r_.get("paused_at") is None and r_.get("version") == 3 and bookfor("MADE UP TRADERS") == BK and paused_post("MADE UP TRADERS", "c269") == "false", "Reconnect: the book again, its postings go, version 3")
    as_(T.STAFF, "tally_link_pause(%s)" % q(BK)); as_(T.OWNER, "tally_link_pause(%s)" % q(B2))
    ra = as_(T.OWNER, "tally_link_resume_all()")
    ok(ra == {"ok": True, "resumed": 2} and bookfor("MADE UP TRADERS") == BK and bookfor("MADE UP MILLS") == B2, "Reconnect all: both (%s)" % ra)
    x = as_(OUT, "tally_link_pause(%s)" % q(BK)); ok("_error" in x, "another firm's owner cannot disconnect it")
    as_(T.STAFF, "tally_link_pause(%s)" % q(B2))
    db.sql("update tally_links set state = 'unlinked', client_id = null, posting_allowed = false where book_id = %s" % q(B2))
    ok(db.one("select coalesce(paused_at::text, 'none') from tally_links where book_id = %s" % q(B2)) == "none", "unlinked while disconnected: the pause goes with the link")
    db.sql("update tally_links set state = 'linked', client_id = 'c269b' where book_id = %s" % q(B2))

    print("== 3. older years, one at a time, as their own period; the current year's never moved")
    db.one("select tally_autoday_queue_of(%s)::text" % q(BK))
    pull = lambda b=BK: db.one("select fy_start::text from tally_period_pulls where book_id = %s" % q(b))
    older = lambda b=BK: db.one("select fy_start::text || ' ' || state from tally_period_older where book_id = %s" % q(b))
    ok(pull() == FY.isoformat() and older() is None, "started by itself: this year (%s), no older year yet" % pull())
    def read_year(k, upto=None):
        a = max(fy(k), fy(2) + datetime.timedelta(days=90)); z = min(datetime.date(fy(k).year + 1, 3, 31), TODAY)
        db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, counted_at, done_at) select %s, %s, g::date, 2, 2, now(), now() from generate_series(%s::date, %s::date, interval '1 day') g on conflict (book_id, day) do update set tally_n = 2, done_at = now(), counted_at = now()"
               % (q(BK), q(F), q(a.isoformat()), q((upto or z).isoformat())))
    nxt = lambda: j("set role service_role; select tally_period_next_paced(%s::uuid, 3, false)::text" % q(BK))
    dd = lambda x: datetime.datetime.strptime(x["day"], "%Y%m%d").date()
    in_fy = lambda d, k: fy(k) <= d <= datetime.date(fy(k).year + 1, 3, 31)
    read_year(0, TODAY - datetime.timedelta(days=1))
    db.one("select tally_autoday_queue_of(%s)::text" % q(BK)); ok(older() is None, "this year not read whole (today's day left): no older year yet")
    read_year(0); db.one("select tally_autoday_queue_of(%s)::text" % q(BK))
    ok(pull() == FY.isoformat() and older() == fy(1).isoformat() + " going", "this year read: the year before read as its own period (%s); this year's not moved (%s)" % (older(), pull()))
    db.one("select tally_autoday_queue_of(%s)::text" % q(BK)); ok(older() == fy(1).isoformat() + " going", "asked again before it is read: stays (one year at a time)")
    o = nxt()
    ok(isinstance(o, list) and 0 < len(o) <= 3 and all(in_fy(dd(x), 1) for x in o), "this year has nothing to do: the older year's days, paced (%s)" % ([x.get("day") for x in o] if isinstance(o, list) else o))
    # the current year's backstop (238): a done day Tally now counts higher than FinCom holds is read again, before the older year
    bd = TODAY - datetime.timedelta(days=20) if TODAY - datetime.timedelta(days=20) >= FY else TODAY
    db.sql("update tally_period_days set tally_n = 3, held_n = 0, heads = %s::jsonb, done_at = now() - interval '2 days', asked_at = now() - interval '2 days', refetch_n = 0, seen = '{}'::jsonb where book_id = %s and day = %s"
           % (q(json.dumps([["b20abc61-0000-4000-8000-79149af01269-%08x" % k, k, 9000 + k, "Receipt"] for k in (1, 2, 3)])), q(BK), q(bd.isoformat())))
    o = nxt()
    ok(isinstance(o, list) and bd.strftime("%Y%m%d") in [x["day"] for x in o if x.get("fetch")] and all(in_fy(dd(x), 0) for x in o),
       "after the older years started, a current-year day with a higher count in Tally is still read again, and first (%s)" % ([x.get("day") for x in o] if isinstance(o, list) else o))
    db.sql("update tally_period_days set tally_n = 2, held_n = 2, heads = null where book_id = %s and day = %s" % (q(BK), q(bd.isoformat())))
    od = fy(1) + datetime.timedelta(days=10)
    h = j("set role service_role; select tally_period_heads(%s::uuid, %s::date, '[]'::jsonb, 'day')::text" % (q(BK), q(od.isoformat())))
    e = j("set role service_role; select tally_period_entries(%s::uuid, %s::date, '[]'::jsonb, '[]'::jsonb, '{}'::jsonb, '[]'::jsonb)::text" % (q(BK), q(od.isoformat())))
    h3 = j("set role service_role; select tally_period_heads(%s::uuid, %s::date, '[]'::jsonb, 'day')::text" % (q(BK), q((fy(3) + datetime.timedelta(days=10)).isoformat())))
    ok(h.get("ok") is True and e.get("ok") is True and h3.get("ok") is False, "a day of the older year is taken (heads %s, entries %s); a year not asked is not (%s)" % (h.get("ok"), e.get("ok"), h3.get("error")))
    read_year(1); db.one("select tally_autoday_queue_of(%s)::text" % q(BK)); ok(older() == fy(2).isoformat() + " going" and pull() == FY.isoformat(), "read: the year of the book's first day (%s)" % older())
    read_year(2); db.one("select tally_autoday_queue_of(%s)::text" % q(BK)); ok(older() == fy(2).isoformat() + " done", "the book's first year read: done, no older year (%s)" % older())
    db.sql("update tally_period_older set state = 'going', fy_start = %s where book_id = %s" % (q(fy(1).isoformat()), q(BK)))
    as_(T.STAFF, "tally_link_pause(%s)" % q(BK))
    ok(nxt() == [], "disconnected: nothing handed out, older year or not")
    as_(T.STAFF, "tally_link_resume(%s)" % q(BK))
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date) values ('819d4a59-4cee-4bf7-8f8c-000000003269', %s, 'c269', 'X', '2015-04-01')" % q(F))
    db.sql("insert into tally_links (firm_id, book_id, client_id, company_guid, company_name, state, linked_at, version, how) values (%s, '819d4a59-4cee-4bf7-8f8c-000000003269', 'c269', 'b20abc61-0000-4000-8000-79149af03269', 'X', 'linked', now(), 1, 'person')" % q(F))
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state, chosen_by) values ('819d4a59-4cee-4bf7-8f8c-000000003269', %s, %s, 'going', %s)" % (q(F), q(FY.isoformat()), q(T.OWNER)))
    db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, counted_at, done_at) select '819d4a59-4cee-4bf7-8f8c-000000003269', %s, g::date, 0, 0, now(), now() from generate_series(%s::date, %s::date, interval '1 day') g" % (q(F), q(FY.isoformat()), q(TODAY.isoformat())))
    db.one("select tally_autoday_queue_of('819d4a59-4cee-4bf7-8f8c-000000003269')::text")
    ok(pull("819d4a59-4cee-4bf7-8f8c-000000003269") == FY.isoformat() and older("819d4a59-4cee-4bf7-8f8c-000000003269") is None, "a year a person chose: no older year by itself")

    print("== 4. tally_connect_status")
    db.sql("""insert into tally_ledgers (book_id, firm_id, name, parent, chain, primary_group) values
        (%(B)s, %(F)s, 'Party A', 'Sundry Debtors', '{Sundry Debtors,Current Assets}', 'Current Assets'),
        (%(B)s, %(F)s, 'Party B', 'Zoho Debtors', '{Zoho Debtors,Sundry Debtors,Current Assets}', 'Current Assets'),
        (%(B)s, %(F)s, 'Supplier C', 'Sundry Creditors', '{Sundry Creditors,Current Liabilities}', 'Current Liabilities'),
        (%(B)s, %(F)s, 'Rent', 'Indirect Expenses', '{Indirect Expenses}', 'Indirect Expenses');
      insert into tally_ledgers (book_id, firm_id, name, parent, deleted_at) values (%(B)s, %(F)s, 'Gone', 'Sundry Debtors', now());
      insert into tally_groups (book_id, firm_id, name, parent) values (%(B)s, %(F)s, 'Zoho Debtors', 'Sundry Debtors'), (%(B)s, %(F)s, 'Sundry Debtors', '');
      insert into tally_vouchers (book_id, firm_id, guid, day, vtype) values (%(B)s, %(F)s, 'g1', %(D1)s, 'Sales'), (%(B)s, %(F)s, 'g2', %(D1)s, 'Sales'), (%(B)s, %(F)s, 'g3', %(D2)s, 'Receipt');"""
           % {"B": q(BK), "F": q(F), "D1": q(TODAY.isoformat()), "D2": q(fy(1).isoformat())})
    db.sql("update tally_period_days set tally_n = null, done_at = null where book_id = %s and day = %s" % (q(BK), q((fy(1) + datetime.timedelta(days=3)).isoformat())))
    rows = j("select coalesce(json_agg(s), '[]')::text from (select * from tally_connect_status()) s", uid=T.LOOK, role="authenticated")
    ok(isinstance(rows, list) and [r["company"] for r in rows] == ["MADE UP MILLS", "MADE UP TRADERS", "X"], "a member who only looks reads it: one row a linked company (%s)" % ([r.get("company") for r in rows] if isinstance(rows, list) else rows))
    cols = list(rows[0].keys()) if isinstance(rows, list) and rows else []
    ok(cols == ["book_id", "client_id", "client_name", "company", "how", "linked_at", "paused", "paused_at", "link_version", "posting_allowed", "device_id", "computer", "bridge_online", "last_seen",
                "masters", "years", "last_change_at", "fail_reason"], "its columns (%s)" % cols)
    r0 = [r for r in rows if r["book_id"] == BK][0] if isinstance(rows, list) else {}
    ok(r0.get("computer") == "MADEUP-PC" and r0.get("bridge_online") is True and r0.get("how") == "auto" and r0.get("client_name") == "Made-up Traders" and "madeup-login" not in json.dumps(rows), "the computer's name, online, auto; the Windows login nowhere")
    ms = r0.get("masters") or {}
    ok(ms.get("ledgers") == 4 and ms.get("debtors") == 2 and ms.get("creditors") == 1 and ms.get("groups") == 2 and ms.get("stockItems") is None and ms.get("readAt"), "masters: ledgers 4, debtors 2, creditors 1, groups 2, no list of stock items (%s)" % ms)
    ys = r0.get("years") or []
    ok([y["fy"] for y in ys] == ["%d-%02d" % (fy(k).year, (fy(k).year + 1) % 100) for k in (0, 1, 2)], "years newest first, back to the book's first day (%s)" % [y.get("fy") for y in ys])
    y0, y1, y2 = (ys + [{}, {}, {}])[:3]
    ok(y0.get("state") == "done" and y0.get("pct") == 100 and y0.get("entries") == 2 and y0.get("tallyCount") == 2 * y0.get("days", -1), "this year: done, FinCom's 2 entries, Tally's count (%s)" % {k: y0.get(k) for k in ("state", "pct", "entries", "tallyCount", "days")})
    ok(y1.get("state") == "reading" and y1.get("tallyCount") is None and 0 < (y1.get("pct") or 0) < 100 and y1.get("entries") == 1, "the year being read: reading, %% read, Tally's count not known yet (%s)" % {k: y1.get(k) for k in ("state", "pct", "entries", "tallyCount")})
    ok(y2.get("state") == "done" and y2.get("from") == (fy(2) + datetime.timedelta(days=90)).isoformat(), "the first year: from the book's first day (%s)" % {k: y2.get(k) for k in ("state", "from")})
    db.sql("delete from tally_period_days where book_id = %s and day < %s" % (q(BK), q(fy(1).isoformat())))
    rows = j("select coalesce(json_agg(s), '[]')::text from (select * from tally_connect_status()) s", uid=T.LOOK, role="authenticated")
    y2 = [r for r in rows if r["book_id"] == BK][0]["years"][2]
    ok(y2.get("state") == "queued" and y2.get("tallyCount") is None, "an older year not read yet: queued (%s)" % y2.get("state"))
    as_(T.STAFF, "tally_link_pause(%s)" % q(BK))
    rows = j("select coalesce(json_agg(s), '[]')::text from (select * from tally_connect_status()) s", uid=T.LOOK, role="authenticated")
    r0 = [r for r in rows if r["book_id"] == BK][0]
    ok(r0["paused"] is True and r0["paused_at"] and all(y["state"] == "paused" for y in r0["years"]), "disconnected: paused, its years say paused")
    rows = j("select coalesce(json_agg(s), '[]')::text from (select * from tally_connect_status()) s", uid=OUT, role="authenticated")
    ok(rows == [], "another firm's member: nothing (%s)" % str(rows)[:80])
finally:
    st.stop()
    try: os.rmdir(os.environ["TMPDIR"])
    except OSError: pass
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
