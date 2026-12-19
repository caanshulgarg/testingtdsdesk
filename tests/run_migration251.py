"""python3 tests/run_migration251.py - server/tally-cloud/migration-251-post-to-books.sql (19-Dec-2026, branch
next-post-to-books). On a throwaway PostgreSQL (tests/tell_stand.py: port 8391 unless PG251_PORT, its data under /tmp/rg251
unless PG251_DIR, removed after; never a real database): the real chain as run_migration250.py builds it, with 231, 238 and
250, the columns staging has that the chain here does not make (tally_vouchers.source, 75; tally_post_ids.withdrawn_at /
undone_at, 212), then 251. Made-up firm, book, ledgers and entries only. The entries are read with the real parse.js (node),
the posted XML as tally-ingest's postToBooks reads it, the Day Book as the read-back reads it.
  0. the file: one transaction, lock_timeout 10 s; add-only; names no real database; security definer, search_path public,
     pg_temp; each function it writes again is staging's text with every changed line marked "251" (and a skipped one where
     this cloud has none); grants explicit; runs twice; the guard stops it over another text; md5 printed
  1. accepted: the entry is in the books at once (header, lines, bill, the company GSTIN, the day's totals), source and origin 'fincom'
  2. the read-back of its day (Tally's GUID): still ONE live row for the FinCom id, Tally's (source 'tally'), the totals once;
     the same GUID from the reply: the same row turns Tally's
  3. refused (no acceptance), released, withdrawn: nothing written; an entry released / withdrawn / undone after it was
     written: out of the books (marked as a read marks it, kept), the totals back
  4. a day count with an accepted entry not read yet: the day is still unread (250's status), 238's count still asks it
  5. a filed period: a locked month and a month a GST return was filed for are never written; a day read without the entry
     takes it out and it is never brought back
  6. on the posting queue's stand (post_queue_stand with 199-202, 219 ... 247, 57, 234, 237, 212: where the post register's
     functions live) 251 writes those again too, and the dangerous case holds: an entry Tally accepted whose FinCom row a
     day read took out is never "deleted in Tally" for copy_resend (it is "none", as before 251: nothing sent)"""
import os, re, sys, json, hashlib, difflib, subprocess, datetime
os.environ["TMPDIR"] = os.environ.get("PG251_DIR") or "/tmp/rg251"
os.makedirs(os.environ["TMPDIR"], exist_ok=True); os.chmod(os.environ["TMPDIR"], 0o777)
os.environ.setdefault("PG_STAND_SOCKDIR", os.environ["TMPDIR"])
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tell_stand as T
from tell_stand import q, F
SQ = T.SQLDIR
M = lambda n: os.path.join(SQ, sorted(x for x in os.listdir(SQ) if x.startswith("migration-%s-" % n) and "index" not in x)[0])
M251 = M("251")
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

text = open(M251).read(); low = text.lower(); code = "\n".join(l.split("--")[0] for l in low.splitlines())
print("== 0. the file")
print("  md5 of %s: %s (%d bytes)" % (os.path.basename(M251), hashlib.md5(text.encode()).hexdigest(), len(text.encode())))
ok(re.search(r"^begin;\s*\nset local lock_timeout = '10s';", text, re.M) is not None and text.rstrip().endswith("commit;") and code.count("\nbegin;") == 1 and code.count("\ncommit;") == 1, "one transaction, lock_timeout 10 s")
outer = re.sub(r"\$x251\$.*?\$x251\$", "", re.sub(r"\$function\$.*?\$function\$", "", code, flags=re.S), flags=re.S)
ok(not re.search(r"\b(drop\s+table|drop\s+function|truncate|alter\s+table|create\s+table|delete\s+from|insert\s+into|update\s+\w+\s+set|drop\s+column)\b", outer), "add-only: nothing dropped, no table or column made, no row written by the file itself")
ok(re.findall(r"drop trigger if exists (\w+)", code) == ["tally_vouchers_post_books", "tally_lines_post_books", "tally_period_days_books_done", "tally_check_days_books_done", "tally_post_ids_books_out"], "only its own five triggers made again")
ok(not re.search(r"supabase\.co|\.supabase\.|qbocskaiewaxqcvaunzc|https?://|project[_ ]ref", low), "names no real database")
ok(all(re.search(r"create or replace function public\.%s\([^$]*security definer set search_path = public, pg_temp as \$function\$" % f, low) for f in ("tally_post_books_acc", "tally_post_books_read_after", "tally_post_books_retire", "tally_post_books_put", "tally_vouchers_post_books", "tally_lines_post_books", "tally_post_books_read_done", "tally_post_ids_books_out")), "its eight functions: security definer, search_path public, pg_temp")
ok("create or replace function public.tally_post_books_cap() returns jsonb\nlanguage plpgsql security definer set search_path = public, pg_temp set lock_timeout = '5s' as $function$" in low, "the cap: security definer, search_path, its own lock_timeout")
SPEC = {"tally_unread_status": 250, "tally_period_next_paced": 250, "tally_recorder_gap_check": 182, "tally_post_copy_resend": 247, "tally_post_copy_resend_many": 247, "tally_post_person_resend": 247,
        "tally_post_parked_resend": 237, "tally_post_register_dup_verdicts": 247, "tally_post_register_settle_book": 111, "tally_post_recheck_step": 202}
def block(t, name):
    i = t.index("create or replace function public." + name + "("); m = re.compile(r"\bas\s+(\$\w*\$)", re.I).search(t, i); tag = m.group(1)
    k = t.index(tag, m.end()); return t[i:t.index(";", k + len(tag)) + 1]
for name, n in SPEC.items():
    d = [x for x in difflib.unified_diff(block(open(M(n)).read(), name).split("\n"), block(text, name).split("\n"), lineterm="", n=0) if x[:1] in "+-" and x[:3] not in ("+++", "---")]
    plus = [x for x in d if x.startswith("+")]
    bad = [x for x in plus if not re.search(r"--.*\b251\b", x)]
    ok(plus and not bad and any("source <> 'fincom'" in x for x in plus), "%s: %s's text, %d lines changed or added, each marked 251, FinCom's rows left out" % (name, n, len(plus)))
    ok(("comment on function public.%s(" % name) in text and re.search(r"grant execute on function public\.%s\(" % name, text), "%s: its grants explicit" % name)

st = T.build(int(os.environ.get("PG251_PORT") or 8391), with221=True, with222=True); db = st.db; j = st.j
IST = datetime.timezone(datetime.timedelta(hours=5, minutes=30))
TODAY = datetime.datetime.now(datetime.timezone.utc).astimezone(IST).date()
FY = datetime.date(TODAY.year if TODAY.month >= 4 else TODAY.year - 1, 4, 1)
BK = "819d4a59-4cee-4bf7-8f8c-000000001251"
CO = "MADE UP LAMPS PVT LTD"
CG = "c30abc61-0000-4000-8000-79149af01251"
GST = "29AAAAA0000A1Z5"
JOB = lambda n: "%08d-0000-4000-8000-000000000251" % n
D1, D2, D3, D4 = (TODAY - datetime.timedelta(days=k) for k in (3, 4, 5, 6))
d8 = lambda d: d.strftime("%Y%m%d")

def posted_xml(fid, day, rent=10000, party="Made Up Estates", no=""):
    """a Journal as FinCom posts it (no GUID, no AlterID; its tag in the narration): rent to a party with TDS and a bill"""
    tds = round(rent * 0.1, 2)
    return ('<VOUCHER VCHTYPE="Journal" ACTION="Create" OBJVIEW="Accounting Voucher View" REMOTEID="FinCom-%s"><DATE>%s</DATE><EFFECTIVEDATE>%s</EFFECTIVEDATE>'
            '<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>%s<PARTYLEDGERNAME>%s</PARTYLEDGERNAME><NARRATION>Rent for the month TDSDesk:%s</NARRATION>'
            '<CMPGSTIN>%s</CMPGSTIN><ISOPTIONAL>No</ISOPTIONAL><ISCANCELLED>No</ISCANCELLED>'
            '<ALLLEDGERENTRIES.LIST><LEDGERNAME>Rent</LEDGERNAME><ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE><AMOUNT>-%.2f</AMOUNT></ALLLEDGERENTRIES.LIST>'
            '<ALLLEDGERENTRIES.LIST><LEDGERNAME>TDS on Rent</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>%.2f</AMOUNT></ALLLEDGERENTRIES.LIST>'
            '<ALLLEDGERENTRIES.LIST><LEDGERNAME>%s</LEDGERNAME><ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE><AMOUNT>%.2f</AMOUNT>'
            '<BILLALLOCATIONS.LIST><NAME>RENT-%s</NAME><BILLTYPE>New Ref</BILLTYPE><AMOUNT>%.2f</AMOUNT></BILLALLOCATIONS.LIST></ALLLEDGERENTRIES.LIST></VOUCHER>'
            % (fid, d8(day), d8(day), ("<VOUCHERNUMBER>%s</VOUCHERNUMBER>" % no) if no else "", party, fid, GST, rent, tds, party, rent - tds, fid, rent - tds))

JS = r"""
import { parseDay } from %s;
const xesc = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
// tally-ingest's withIds (index.ts): the GUID and AlterID put in, FinCom's REMOTEID taken off
function withIds(xml, guid, alter) {
  const open = xml.match(/<VOUCHER\b[^>]*>/);
  if (!open || open.index === undefined) return "";
  let body = xml.slice(open.index + open[0].length).replace(/<GUID>[^<]*<\/GUID>/g, "").replace(/<ALTERID>[^<]*<\/ALTERID>/g, "");
  const head = open[0].replace(/\sREMOTEID="[^"]*"/g, "");
  body = "<GUID>" + xesc(guid) + "</GUID>" + (alter !== null ? "<ALTERID>" + alter + "</ALTERID>" : "") + body;
  const out = xml.slice(0, open.index) + head + body;
  return out.indexOf("</VOUCHER>") >= 0 ? out : "";
}
const job = JSON.parse(process.argv[2]), out = [];
for (const x of job) {
  const r = parseDay(withIds(x.xml, x.guid, x.alter));
  const iso = (d) => d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8);
  out.push({ vouchers: r.vouchers.map((v) => ({ ...v, no: v.no || x.no || "", day: iso(v.date) })), lines: r.lines });
}
console.log(JSON.stringify(out));
"""
def parse(items):
    """[{xml, guid, alter, no}] -> [{vouchers, lines}], read with the real parse.js"""
    path = os.path.join(os.environ["TMPDIR"], "parse251.mjs")
    open(path, "w").write(JS % json.dumps("file://" + os.path.join(SQ, "parse.js")))
    r = subprocess.run(["node", path, json.dumps(items)], capture_output=True, text=True)
    if r.returncode: raise SystemExit("parse.js: " + r.stderr[-500:])
    return json.loads(r.stdout)

def post(n, fid, day, accept=True, **kw):
    """a posting of one entry (its id row made by the sync), accepted by Tally when accept"""
    xml = posted_xml(fid, day, **kw)
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status) values (%s, %s, 'c1', %s, %s::jsonb, 1, 'done')"
           % (q(JOB(n)), q(F), q(CO), q(json.dumps({"vouchers": [{"id": fid, "xml": xml}]}))))
    if accept: j("select tally_post_id_accept(%s::uuid, %s, '77')::text" % (q(JOB(n)), q(fid)))
    return xml
def item(fid, xml, guid=None, no=""):
    """an entry as tally-ingest's postToBooks builds it from the posted XML"""
    p = parse([{"xml": xml, "guid": guid or "fincom:" + fid, "alter": 0, "no": no}])[0]
    return {"fid": fid, "vouchers": p["vouchers"], "lines": p["lines"]}
def put_many(items):
    return j("select tally_post_books_put(%s::uuid, %s::uuid, %s::jsonb)::text" % (q(F), q(BK), q(json.dumps(items))))
def put(fid, xml, guid=None, no=""):
    a = put_many([item(fid, xml, guid, no)])
    return (a.get("results") or [a])[0]
def read_day(day, entries, n=None):
    """the read-back: the day's Day Book (each entry as Tally gives it: its GUID, AlterID and number) through tally_ingest_day"""
    p = parse([{"xml": x, "guid": g, "alter": a, "no": no} for x, g, a, no in entries])
    vs = [v for e in p for v in e["vouchers"]]; ls = [l for e in p for l in e["lines"]]
    return j("select tally_ingest_day(%s::uuid, %s::date, %s::jsonb, %s::jsonb, %d, 0, 100)::text" % (q(BK), q(day.isoformat()), q(json.dumps(vs)), q(json.dumps(ls)), len(vs) if n is None else n))
rows = lambda fid: [{**r, "gone": r["gone"] in (True, "t", "true"), "alter_id": int(r["alter_id"])} for r in
                    db.rows("select guid, source, origin, fincom_id, deleted_at is not null as gone, alter_id, vno from tally_vouchers where book_id = %s and fincom_id = %s order by guid" % (q(BK), q(fid)))]
live = lambda fid: [r for r in rows(fid) if not r["gone"]]
def day_tot(day, ledger):
    v = db.one("select coalesce(sum(amount), 0)::text from tally_ledger_day where book_id = %s and day = %s and ledger = %s" % (q(BK), q(day.isoformat()), q(ledger)))
    return float(v or 0)

try:
    for n in ("231", "238", "250"):
        r = st.psql_text(open(M(n)).read()); ok(r.returncode == 0, "%s runs on the stand%s" % (n, "" if not r.returncode else ": " + r.stderr[-300:]))
    # the columns staging has (75: source; 212: withdrawn / undone) that this chain does not make
    db.sql("""alter table tally_vouchers add column if not exists source text not null default 'tally';
      alter table tally_post_ids add column if not exists withdrawn_at timestamptz, add column if not exists withdrawn_by uuid, add column if not exists withdrawn_why text,
        add column if not exists undone_at timestamptz, add column if not exists undone_by uuid, add column if not exists undone_why text;
      create table if not exists gst_returns (firm_id uuid, gstin text, form text, period text, status text, data jsonb);""")
    db.sql("create or replace function cron.unschedule(job_name text) returns boolean language sql as $$ delete from cron.job where jobname = job_name returning true $$")     # pg_cron's, made plain
    have = {x["proname"] for x in db.rows("select proname from pg_proc where pronamespace = 'public'::regnamespace and proname in (%s)" % ",".join(q(k) for k in SPEC))}
    r = st.psql_text(text); ok(r.returncode == 0, "runs on the stand" + ("" if not r.returncode else ": " + r.stderr[-600:]))
    skipped = sorted(set(re.findall(r"migration 251: (\w+) is not here: skipped", r.stderr)))
    ok(skipped == sorted(set(SPEC) - have), "a function this cloud lacks is skipped, the rest written (skipped: %s)" % skipped)
    r = st.psql_text(text); ok(r.returncode == 0, "runs twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    jobs = db.rows("select jobname, schedule, command from cron.job where jobname = 'tally-post-books-cap'")
    ok(len(jobs) == 1 and jobs[0]["schedule"] == "13,43 * * * *" and jobs[0]["command"] == "select public.tally_post_books_cap()", "pg_cron: one job every 30 minutes, the same after a second run (%s)" % jobs)
    for fn in sorted(have):
        md = db.one("select coalesce(obj_description(p.oid, 'pg_proc'), '') from pg_proc p where proname = %s" % q(fn))
        ok(md.endswith("(migration 251)"), "%s: replaced (its comment: %s)" % (fn, md))
    g = db.rows("select p.proname, p.prosecdef, array_to_string(p.proconfig, ',') cfg, coalesce((select string_agg(a.grantee::regrole::text, ',' order by a.grantee::regrole::text) from aclexplode(p.proacl) a where a.privilege_type = 'EXECUTE' and a.grantee <> p.proowner), '') ex from pg_proc p where p.proname in ('tally_post_books_put', 'tally_vouchers_post_books', 'tally_post_ids_books_out', 'tally_unread_status', 'tally_period_next_paced', 'tally_recorder_gap_check') order by 1")
    gx = {x["proname"]: x for x in g}
    ok(all(x["prosecdef"] and "search_path=public, pg_temp" in x["cfg"] for x in g), "security definer and search_path on every one (%s)" % [(x["proname"], x["cfg"]) for x in g])
    ok(gx["tally_post_books_put"]["ex"] == "service_role" and gx["tally_vouchers_post_books"]["ex"] == "" and gx["tally_post_ids_books_out"]["ex"] == ""
       and gx["tally_unread_status"]["ex"] == "authenticated,service_role" and gx["tally_period_next_paced"]["ex"] == "service_role", "grants: %s" % {k: v["ex"] for k, v in gx.items()})
    tg = [x["tgname"] for x in db.rows("select tgname from pg_trigger where tgrelid = 'public.tally_vouchers'::regclass and not tgisinternal and tgtype & 2 = 2 order by tgname")]
    ok("tally_vouchers_origin" in tg and tg.index("tally_vouchers_origin") < tg.index("tally_vouchers_post_books"), "the merge runs after the FinCom-id trigger (%s)" % tg)
    db.sql("comment on function public.tally_unread_status(uuid) is 'something else'; create or replace function public.tally_unread_status(p_book uuid) returns jsonb language sql as $x$ select '{}'::jsonb $x$")
    r = st.psql_text(text); ok(r.returncode != 0 and "is not the text staging runs" in r.stderr and "Nothing was changed" in r.stderr, "the guard stops on another text (%s)" % r.stderr.strip()[-120:])
    db.sql("comment on function public.tally_unread_status(uuid) is 'tally unread status (migration 251)'")
    r = st.psql_text(text); ok(r.returncode == 0, "251's own text (by its comment) runs again" + ("" if not r.returncode else ": " + r.stderr[-300:]))

    # the book, its company (the posting's), made up
    db.sql("insert into tally_books (book_id, firm_id, client_id, company, from_date, open_as_on) values (%s, %s, 'c1', %s, %s, %s)" % (q(BK), q(F), q(CO), q(FY.isoformat()), q((FY - datetime.timedelta(days=1)).isoformat())))
    db.sql("insert into tally_companies (firm_id, company, client_id, gstin, book_id) values (%s, %s, 'c1', %s, %s)" % (q(F), q(CO), q(GST), q(BK)))

    print("== 1. accepted: in the books at once")
    x1 = post(1, "pbk-001", D1)
    a = put("pbk-001", x1)
    ok(a.get("written") is True and a.get("guid") == "fincom:pbk-001", "written under fincom:<id> (%s)" % a)
    rw = rows("pbk-001")
    ok(len(rw) == 1 and rw[0]["source"] == "fincom" and rw[0]["origin"] == "fincom" and not rw[0]["gone"] and rw[0]["alter_id"] == 0, "one row, source and origin fincom, live (%s)" % rw)
    ls = {x["ledger"]: float(x["amount"]) for x in db.rows("select ledger, amount from tally_lines where book_id = %s and guid = 'fincom:pbk-001'" % q(BK))}
    ok(ls == {"Rent": -10000.0, "TDS on Rent": 1000.0, "Made Up Estates": 9000.0}, "its lines, as the read reads them (%s)" % ls)
    bl = db.rows("select name, type, amount::text a from tally_bills where book_id = %s and guid = 'fincom:pbk-001'" % q(BK))
    ok(len(bl) == 1 and bl[0]["name"] == "RENT-pbk-001" and bl[0]["type"] == "New Ref" and float(bl[0]["a"]) == 9000.0, "its bill (%s)" % bl)
    ok(day_tot(D1, "Rent") == -10000.0 and day_tot(D1, "Made Up Estates") == 9000.0, "the day's totals have it (%s, %s)" % (day_tot(D1, "Rent"), day_tot(D1, "Made Up Estates")))
    cg = db.one("select cmp_gstin from tally_vouchers where book_id = %s and guid = 'fincom:pbk-001'" % q(BK))
    ok(cg == GST, "its company GSTIN for the GST readers (%s)" % cg)
    a = put("pbk-001", x1); ok(a.get("skipped") == "in the books already" and len(rows("pbk-001")) == 1, "put again (a later report): skipped, still one row (%s)" % a)

    print("== 2. the read-back: still one row, Tally's")
    g1 = CG + "-%08x" % 501
    rd = read_day(D1, [(x1, g1, 9101, "J-17")])
    rw = rows("pbk-001"); lv = live("pbk-001")
    ok(len(lv) == 1 and lv[0]["guid"] == g1 and lv[0]["source"] == "tally" and lv[0]["vno"] == "J-17", "one live row, Tally's (%s; %s)" % (lv, rd))
    ok(len(rw) == 2 and [r for r in rw if r["guid"] == "fincom:pbk-001"][0]["gone"], "FinCom's row taken out as a read takes an entry out, kept (%s)" % rw)
    ok(day_tot(D1, "Rent") == -10000.0 and day_tot(D1, "Made Up Estates") == 9000.0, "the totals once, not twice (%s)" % day_tot(D1, "Rent"))
    a = put("pbk-001", x1); ok(a.get("skipped") == "in the books from Tally" and len(live("pbk-001")) == 1, "a later put writes nothing over Tally's row (%s)" % a)
    # the reply gave Tally's GUID: the same row turns Tally's on the read
    x2 = post(2, "pbk-002", D1)
    g2 = CG + "-%08x" % 502
    a = put("pbk-002", x2, guid=g2); ok(a.get("written") is True and a.get("guid") == g2, "under the reply's GUID (%s)" % a)
    rd = read_day(D1, [(x1, g1, 9101, "J-17"), (x2, g2, 9102, "J-18")])
    rw = rows("pbk-002")
    ok(len(rw) == 1 and rw[0]["source"] == "tally" and rw[0]["alter_id"] == 9102 and not rw[0]["gone"], "the same GUID: the same row, now Tally's (%s)" % rw)
    ok(day_tot(D1, "Rent") == -20000.0, "the totals: two entries, each once (%s)" % day_tot(D1, "Rent"))
    # the recorder's way (tally_ingest_entries, another GUID): the same rule
    x3 = post(3, "pbk-003", D2); put("pbk-003", x3)
    p = parse([{"xml": x3, "guid": CG + "-%08x" % 503, "alter": 9103, "no": "J-19"}])[0]
    j("select tally_ingest_entries(%s::uuid, %s::jsonb, %s::jsonb, true, false)::text" % (q(BK), q(json.dumps(p["vouchers"])), q(json.dumps(p["lines"]))))
    ok([r["source"] for r in live("pbk-003")] == ["tally"] and day_tot(D2, "Rent") == -10000.0, "an entry line's body: one live row, Tally's; the totals once (%s)" % live("pbk-003"))

    print("== 3. only accepted entries; released, withdrawn, undone: out")
    x4 = post(4, "pbk-004", D2, accept=False)
    a = put("pbk-004", x4); ok(a.get("skipped") == "not accepted" and rows("pbk-004") == [], "refused / on its way (no acceptance): nothing written (%s)" % a)
    db.sql("update tally_post_ids set accepted_at = now(), released_at = now(), released_by = 'bridge' where job_id = %s" % q(JOB(4)))
    a = put("pbk-004", x4); ok(a.get("skipped") == "not accepted" and rows("pbk-004") == [], "accepted then released: nothing written (%s)" % a)
    for n, fid, col in ((5, "pbk-005", "released_at"), (6, "pbk-006", "withdrawn_at"), (7, "pbk-007", "undone_at")):
        xx = post(n, fid, D3); put(fid, xx)
        before = day_tot(D3, "Rent")
        db.sql("update tally_post_ids set %s = now() where job_id = %s" % (col, q(JOB(n))))
        rw = rows(fid)
        ok(len(rw) == 1 and rw[0]["gone"] and rw[0]["source"] == "fincom" and day_tot(D3, "Rent") == before + 10000.0, "%s: out of the books, kept, the totals back (%s, %s -> %s)" % (col, rw, before, day_tot(D3, "Rent")))
        a = put(fid, xx); ok(a.get("skipped") == "not accepted" and live(fid) == [], "%s: never written again (%s)" % (col, a))
    # another live acceptance of the same id keeps it
    x8 = post(8, "pbk-008", D3); put("pbk-008", x8)
    db.sql("insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status) values (%s, %s, 'c1', %s, '{\"vouchers\": []}'::jsonb, 1, 'done');"
           "insert into tally_post_ids (firm_id, client_id, fincom_id, job_id, entry_id, live, accepted_at) values (%s, 'c1', 'pbk-008', %s, 'pbk-008', false, now())" % (q(JOB(9)), q(F), q(CO), q(F), q(JOB(9))))
    db.sql("update tally_post_ids set released_at = now() where job_id = %s" % q(JOB(8)))
    ok(len(live("pbk-008")) == 1, "released in one posting, accepted live in another: kept (%s)" % rows("pbk-008"))

    print("== 4. the day counts: an accepted entry not read yet")
    x10 = post(10, "pbk-010", D4); put("pbk-010", x10)
    db.sql("insert into tally_period_pulls (book_id, firm_id, fy_start, state, chosen_at) values (%s, %s, %s, 'going', now() - interval '3 days') on conflict do nothing" % (q(BK), q(F), q(FY.isoformat())))
    db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, counted_at) values (%s, %s, %s, 1, 0, %s::jsonb, now())"
           % (q(BK), q(F), q(D4.isoformat()), q(json.dumps([[CG + "-%08x" % 510, 510, 9110, "Journal"]]))))
    us = j("select tally_unread_status(%s::uuid)::text" % q(BK))
    ok(us.get("n") == 1 and us.get("from") == d8(D4), "250's status: the day is still unread, its 1 entry counted (%s)" % us)
    cnt = db.one("select count(*) from tally_period_days x where x.book_id = %s and x.tally_n > (select count(*) from tally_vouchers v where v.book_id = %s and v.day = x.day and v.deleted_at is null and v.source <> 'fincom')" % (q(BK), q(BK)))
    ok(int(cnt) == 1, "238's count (as 251 writes it) still asks the day")
    read_day(D4, [(x10, CG + "-%08x" % 510, 9110, "J-20")])
    us = j("select tally_unread_status(%s::uuid)::text" % q(BK))
    ok(us.get("n") == 0 and [r["source"] for r in live("pbk-010")] == ["tally"], "read back: nothing unread, one row, Tally's (%s)" % us)

    print("== 5. filed periods; a day read without the entry")
    old = FY + datetime.timedelta(days=40)
    db.sql("insert into tally_month_locks (firm_id, client_id, book_id, month) values (%s, 'c1', %s, %s)" % (q(F), q(BK), q(old.replace(day=1).isoformat())))
    x11 = post(11, "pbk-011", old); a = put("pbk-011", x11)
    ok(str(a.get("skipped", "")).startswith("month locked") and rows("pbk-011") == [], "a locked month: nothing written (%s)" % a)
    gm = old + datetime.timedelta(days=31)
    read_day(gm, [(posted_xml("tly-900", gm, rent=5000), CG + "-%08x" % 900, 9900, "J-90")])     # the month as filed: one entry from Tally
    fig = lambda: db.one("select md5(string_agg(ledger || day || amount, ',' order by ledger, day)) from tally_ledger_day where book_id = %s and date_trunc('month', day) = %s" % (q(BK), q(gm.replace(day=1).isoformat())))
    tb = fig()
    db.sql("insert into gst_returns (firm_id, gstin, form, period, status) values (%s, %s, 'GSTR3B', %s, 'ok')" % (q(F), q(GST.lower()), q(gm.strftime("%m%Y"))))
    x12 = post(12, "pbk-012", gm); a = put("pbk-012", x12)
    ok(str(a.get("skipped", "")).startswith("a GST return is filed") and rows("pbk-012") == [], "a month a GST return was filed for: nothing written (%s)" % a)
    ok(tb is not None and fig() == tb, "the filed month's figures unchanged (%s)" % tb)
    # a complete day read that does not hold the entry: taken out as any entry, never brought back by a later put
    x13 = post(13, "pbk-013", D4); put("pbk-013", x13)
    read_day(D4, [(x10, CG + "-%08x" % 510, 9110, "J-20")])
    ok([r["gone"] for r in rows("pbk-013")] == [True] and live("pbk-010") != [], "a read of its day without it: out (kept), the others as they were (%s)" % rows("pbk-013"))
    a = put("pbk-013", x13); ok(a.get("skipped") == "taken out after the acceptance" and live("pbk-013") == [], "never brought back by a later put (%s)" % a)
    ok(db.one("select released_at is null and withdrawn_at is null from tally_post_ids where job_id = %s" % q(JOB(13))) in (True, "t", "true"), "its post id untouched (the post register's rules decide)")
    # service role only
    x = j("select tally_post_books_put(%s::uuid, %s::uuid, '[]'::jsonb)::text" % (q(F), q(BK)), uid=T.STAFF, role="authenticated")
    ok("not allowed" in str(x.get("_error", "")), "a member cannot call it (%s)" % str(x)[:80])

    print("== 7. B3: FinCom's row lives only until the first complete read of its day after the acceptance")
    Dk = lambda k: TODAY - datetime.timedelta(days=k)
    untag = lambda xml, fid: xml.replace("TDSDesk:" + fid, "edited in Tally")
    # (a) a complete Day Book read: Tally's row lost the tag (an edited narration): counted once, FinCom's row retired at once
    x20 = post(20, "pbk-020", Dk(8)); put("pbk-020", x20)
    rd = read_day(Dk(8), [(untag(x20, "pbk-020"), CG + "-%08x" % 520, 9120, "J-31")])
    nl = int(db.one("select count(*) from tally_vouchers where book_id = %s and day = %s and deleted_at is null" % (q(BK), q(Dk(8).isoformat()))))
    ok(nl == 1 and [r["gone"] for r in rows("pbk-020")] == [True] and day_tot(Dk(8), "Rent") == -10000.0, "a Day Book read, Tally's row untagged: one live entry, FinCom's retired, the totals once (%s live)" % nl)
    # (b) a recorder body (not a complete read): untagged, matched exactly one to one: retired in the same call
    x21 = post(21, "pbk-021", Dk(9)); put("pbk-021", x21)
    p = parse([{"xml": untag(x21, "pbk-021"), "guid": CG + "-%08x" % 521, "alter": 9121, "no": "J-32"}])[0]
    j("select tally_ingest_entries(%s::uuid, %s::jsonb, %s::jsonb, true, false)::text" % (q(BK), q(json.dumps(p["vouchers"])), q(json.dumps(p["lines"]))))
    ok([r["gone"] for r in rows("pbk-021")] == [True] and day_tot(Dk(9), "Rent") == -10000.0, "an entry line's body, untagged, exactly the same: FinCom's retired, the totals once (%s)" % day_tot(Dk(9), "Rent"))
    # (b') two FinCom rows it could be: ambiguous, left to the day's read; that read then retires both
    x22 = post(22, "pbk-022", Dk(10)); put("pbk-022", x22); x23 = post(23, "pbk-023", Dk(10)); put("pbk-023", x23)
    tx = untag(x22, "pbk-022").replace("RENT-pbk-022", "RENT-X")
    p = parse([{"xml": tx, "guid": CG + "-%08x" % 522, "alter": 9122, "no": "J-33"}])[0]
    j("select tally_ingest_entries(%s::uuid, %s::jsonb, %s::jsonb, true, false)::text" % (q(BK), q(json.dumps(p["vouchers"])), q(json.dumps(p["lines"]))))
    ok(len(live("pbk-022")) == 1 and len(live("pbk-023")) == 1, "ambiguous (two FinCom rows fit): both kept for the day's read")
    read_day(Dk(10), [(tx, CG + "-%08x" % 522, 9122, "J-33")])
    ok(live("pbk-022") == [] and live("pbk-023") == [] and day_tot(Dk(10), "Rent") == -10000.0, "the day's complete read: both retired, Tally's one entry counted once (%s)" % day_tot(Dk(10), "Rent"))
    # (c) a period fetch done: its list taken after the acceptance retires; one taken before does not
    x24 = post(24, "pbk-024", Dk(11)); put("pbk-024", x24)
    db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, counted_at, done_at) values (%s, %s, %s, 0, 0, '[]'::jsonb, now() - interval '1 hour', now())" % (q(BK), q(F), q(Dk(11).isoformat())))
    ok(len(live("pbk-024")) == 1, "a period fetch done on a list taken before the acceptance: kept")
    x25 = post(25, "pbk-025", Dk(12)); put("pbk-025", x25)
    db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, counted_at) values (%s, %s, %s, 0, 0, '[]'::jsonb, now() + interval '1 second')" % (q(BK), q(F), q(Dk(12).isoformat())))
    db.sql("update tally_period_days set done_at = now() where book_id = %s and day = %s" % (q(BK), q(Dk(12).isoformat())))
    ok(live("pbk-025") == [] and day_tot(Dk(12), "Rent") == 0.0, "a period fetch done on a list taken after it: retired, the totals back (%s)" % day_tot(Dk(12), "Rent"))
    # a whole-day check done after it: retired; in a locked month: kept
    x26 = post(26, "pbk-026", Dk(13)); put("pbk-026", x26)
    db.sql("insert into tally_check_days (book_id, firm_id, day, listed_at, done_at) values (%s, %s, %s, now() + interval '1 second', now() + interval '1 second')" % (q(BK), q(F), q(Dk(13).isoformat())))
    ok(live("pbk-026") == [], "a whole-day check done after the acceptance: retired")
    lm = FY + datetime.timedelta(days=100)
    x27 = post(27, "pbk-027", lm); put("pbk-027", x27)
    db.sql("insert into tally_month_locks (firm_id, client_id, book_id, month) values (%s, 'c1', %s, %s)" % (q(F), q(BK), q(lm.replace(day=1).isoformat())))
    db.sql("insert into tally_check_days (book_id, firm_id, day, listed_at, done_at) values (%s, %s, %s, now() + interval '1 second', now() + interval '1 second')" % (q(BK), q(F), q(lm.isoformat())))
    ok(len(live("pbk-027")) == 1, "the same in a month locked since: never touched")
    # (d) the day read completely after the acceptance: nothing written, the read is the truth
    x28 = post(28, "pbk-028", Dk(14))
    read_day(Dk(14), [(posted_xml("tly-901", Dk(14), rent=3000), CG + "-%08x" % 901, 9901, "J-91")])
    a = put("pbk-028", x28); ok(a.get("skipped") == "its day was read from Tally after the acceptance" and rows("pbk-028") == [], "put after a complete read of the day: skipped (%s)" % a)
    # (e) a short read: nothing retired
    x29 = post(29, "pbk-029", Dk(15)); put("pbk-029", x29)
    read_day(Dk(15), [(posted_xml("tly-902", Dk(15), rent=3000), CG + "-%08x" % 902, 9902, "J-92")], n=2)
    ok(len(live("pbk-029")) == 1, "a short read (1 of 2): kept")

    print("== 8. B4 and the rest: one call, each entry on its own; a delete already received")
    x30 = post(30, "pbk-030", Dk(16)); x31 = post(31, "pbk-031", Dk(16)); x32 = post(32, "pbk-032", Dk(16))
    bad = item("pbk-031", x31); bad["lines"][0][2] = "not a number"
    a = put_many([item("pbk-030", x30), {"fid": "no id!", "vouchers": [], "lines": []}, bad, item("pbk-032", x32)])
    rs = {x["fid"]: x for x in a.get("results", [])}
    ok(a.get("written") == 2 and rs["pbk-030"].get("written") and rs["pbk-032"].get("written") and rs["no id!"].get("skipped") == "no FinCom id" and "error" in rs["pbk-031"] and rows("pbk-031") == [],
       "four in one call: two written, a bad id skipped, one that fails reported while the others go on (%s)" % {k: v.get("written") or v.get("skipped") or v.get("error", "")[:40] for k, v in rs.items()})
    ok(day_tot(Dk(16), "Rent") == -20000.0, "the day's totals right after the one call (%s)" % day_tot(Dk(16), "Rent"))
    gr = CG + "-%08x" % 533
    x33 = post(33, "pbk-033", Dk(17))
    db.sql("insert into tally_recorder_lines (firm_id, book_id, event, state, object_guid, alter_id) values (%s, %s, 'deleted', 'applied', %s, 99999)" % (q(F), q(BK), q(gr)))
    a = put("pbk-033", x33, guid=gr)
    ok(a.get("skipped") == "deleted or cancelled in Tally since" and live("pbk-033") == [] and day_tot(Dk(17), "Rent") == 0.0, "a delete already received undoes it at once: not reported as written (%s)" % a)

    print("== 9. an edited Tally row the exact match cannot pair: the day is read again an hour after the acceptance")
    D9 = Dk(18)
    x40 = post(40, "pbk-040", D9); put("pbk-040", x40)
    g40 = CG + "-%08x" % 540
    ed = untag(x40, "pbk-040").replace("<AMOUNT>-10000.00</AMOUNT>", "<AMOUNT>-12000.00</AMOUNT>").replace("<AMOUNT>9000.00</AMOUNT>", "<AMOUNT>11000.00</AMOUNT>")
    p = parse([{"xml": ed, "guid": g40, "alter": 9140, "no": "J-40"}])[0]
    j("select tally_ingest_entries(%s::uuid, %s::jsonb, %s::jsonb, true, false)::text" % (q(BK), q(json.dumps(p["vouchers"])), q(json.dumps(p["lines"]))))
    ok(len(live("pbk-040")) == 1, "the recorder brings Tally's edited row (no tag, other amounts): FinCom's row stays (no exact match)")
    # the day as 238 left it: counted and done hours ago, its entry held
    db.sql("insert into tally_period_days (book_id, firm_id, day, tally_n, held_n, heads, counted_at, done_at, asked_at) values (%s, %s, %s, 1, 1, %s::jsonb, now() - interval '3 hours', now() - interval '3 hours', now() - interval '7 hours')"
           % (q(BK), q(F), q(D9.isoformat()), q(json.dumps([[g40, 540, 9140, "Journal"]]))))
    ok(len(live("pbk-040")) == 1, "a list taken before the acceptance retires nothing")
    nxt = lambda: j("set role service_role; select tally_period_next_paced(%s::uuid, 30, false)::text" % q(BK))
    fetch = lambda out: [e["day"] for e in (out if isinstance(out, list) else []) if e.get("fetch")]
    u0 = j("select tally_unread_status(%s::uuid)::text" % q(BK)).get("n")
    ok(d8(D9) not in fetch(nxt()), "accepted under an hour ago: not yet a day to read again")
    db.sql("update tally_post_ids set accepted_at = now() - interval '2 hours' where job_id = %s" % q(JOB(40)))
    u1 = j("select tally_unread_status(%s::uuid)::text" % q(BK))
    ok(u1.get("n") == u0 + 1, "an hour on: 250's status counts it unread (%s -> %s)" % (u0, u1))
    out = nxt()
    ok(d8(D9) in fetch(out), "an hour on: a day to fetch again, done as it is (%s)" % fetch(out))
    ok(d8(D9) not in fetch(nxt()), "238's back-off: not handed out again at once")
    # the fetch: Tally's list of the day taken now (tally_period_heads), the edited entry held by its GUID: done, the row retired
    r = j("set role service_role; select tally_period_heads(%s::uuid, %s::date, %s::jsonb, 'period')::text" % (q(BK), q(D9.isoformat()), q(json.dumps([[g40, 540, 9140, "Journal"]]))))
    lv = int(db.one("select count(*) from tally_vouchers where book_id = %s and day = %s and deleted_at is null" % (q(BK), q(D9.isoformat()))))
    ok(live("pbk-040") == [] and lv == 1 and day_tot(D9, "Rent") == -12000.0, "the fetch done on a list taken after the acceptance: FinCom's row retired, Tally's entry counted once (%s live, Rent %s; %s)" % (lv, day_tot(D9, "Rent"), str(r)[:80]))
    ok(j("select tally_unread_status(%s::uuid)::text" % q(BK)).get("n") == u0, "and the status line no longer counts it")

    print("== 10. the hard cap: 24 hours after the acceptance, by the scheduled job")
    D10 = Dk(19)
    x50 = post(50, "pbk-050", D10); put("pbk-050", x50); x51 = post(51, "pbk-051", D10); put("pbk-051", x51)
    lm2 = FY + datetime.timedelta(days=130)
    x52 = post(52, "pbk-052", lm2); put("pbk-052", x52)
    db.sql("insert into tally_month_locks (firm_id, client_id, book_id, month) values (%s, 'c1', %s, %s)" % (q(F), q(BK), q(lm2.replace(day=1).isoformat())))
    gm2 = FY + datetime.timedelta(days=160)     # a month whose GST return is filed after the entry went in (inside the 24 hours)
    x53 = post(53, "pbk-053", gm2); put("pbk-053", x53)
    db.sql("insert into gst_returns (firm_id, gstin, form, period, status) values (%s, %s, 'GSTR1', %s, 'ok')" % (q(F), q(GST), q(gm2.strftime("%m%Y"))))
    db.sql("update tally_post_ids set accepted_at = now() - interval '25 hours' where job_id = %s" % q(JOB(53)))
    db.sql("update tally_post_ids set accepted_at = now() - interval '25 hours' where job_id in (%s, %s); update tally_post_ids set accepted_at = now() - interval '23 hours' where job_id = %s"
           % (q(JOB(50)), q(JOB(52)), q(JOB(51))))
    ok(day_tot(D10, "Rent") == -20000.0, "before: both on the day's totals")
    cap = j(db.one("select command from cron.job where jobname = 'tally-post-books-cap'") + "::text")
    ok(live("pbk-050") == [] and len(live("pbk-051")) == 1 and len(live("pbk-052")) == 1 and cap.get("retired") == 1,
       "the job: 25 hours on retired, 23 hours kept, a locked month untouched (%s)" % cap)
    ok(day_tot(D10, "Rent") == -10000.0, "the day's totals rebuilt (%s)" % day_tot(D10, "Rent"))
    ok(len(live("pbk-053")) == 1 and day_tot(gm2, "Rent") == -10000.0, "a month whose GST return was filed since: untouched, its figures as filed (%s)" % day_tot(gm2, "Rent"))
    src = db.one("select prosrc from pg_proc where proname = 'tally_post_books_cap'")
    ok("f.fincom_id is not null and f.source = 'fincom'" in src, "the cap's filter names fincom_id is not null")
    pl = " ".join(str(list(x.values())[0]) for x in db.rows("set enable_seqscan = off; explain select f.book_id from tally_vouchers f where f.fincom_id is not null and f.source = 'fincom' and f.deleted_at is null"))
    ok("tally_vouchers_fincom" in str(pl), "its rows found through the partial index tally_vouchers_fincom (%s)" % pl[:200])
    ok(db.one("select (released_at is null and withdrawn_at is null and undone_at is null)::text from tally_post_ids where job_id = %s" % q(JOB(50))) == "true",
       "its post id untouched: nothing released or marked")
    cap = j("select tally_post_books_cap()::text"); ok(cap.get("retired") == 0, "again: nothing more (%s)" % cap)
finally:
    st.stop()

print("== 6. the post register's functions (the posting queue's stand)")
import post_queue_stand as PS
P = PS.Stand(int(os.environ.get("PG251_PORT2") or 8392), extra=(M("184"), M("185"))); pdb = P.db
try:
    m182 = open(M("182")).read()
    t0_ = m182.index("create table if not exists public.tally_light_days ("); t1_ = m182.index(");", t0_) + 2
    f0_ = m182.index("create or replace function public.tally_post_job_read_back()"); f1_ = m182.index("end $$;", f0_) + len("end $$;")
    pdb.sql(m182[t0_:t1_] + "\n" + m182[f0_:f1_])
    bad = []
    r = P.psql_text("\n".join(open(M(n)).read() for n in ("199", "200", "201", "202")))
    if r.returncode: bad.append(("199-202", r.stderr[-200:]))
    pdb.sql("create or replace function auth.role() returns text language sql stable as $$ select nullif(current_setting('fincom.role', true), '') $$;"
            "create table if not exists records (firm_id uuid, kind text, id text, client_id text, data jsonb, deleted boolean default false);"
            "alter table tally_vouchers add column if not exists deleted_at timestamptz, add column if not exists fincom_id text, add column if not exists optional boolean;"
            "create table if not exists tally_period_days (book_id uuid, firm_id uuid, day date, counted_at timestamptz, done_at timestamptz, upload_at timestamptz, primary key (book_id, day));")
    for n in ("219", "223", "229", "230", "240", "243", "244", "247", "56", "57", "234", "237", "migration-212-post-withdraw.sql"):
        r = P.psql_text(open(os.path.join(SQ, n) if n.endswith(".sql") else M(n)).read())
        if r.returncode: bad.append((n, r.stderr[-200:]))
    pdb.sql("alter table tally_vouchers add column if not exists source text not null default 'tally'")
    # this chain's gap check is an older one (staging runs 182's, checked on the first stand): taken off here, 251 skips it
    pdb.sql("drop function if exists public.tally_recorder_gap_check(uuid, uuid, bigint, timestamp with time zone)")
    pdb.sql("do $c$ begin if to_regclass('cron.job') is not null then create or replace function cron.unschedule(job_name text) returns boolean language sql as $f$ delete from cron.job where jobname = job_name returning true $f$; end if; end $c$")
    ok(not bad, "the chain applies (%s)" % bad)
    REG = ["tally_post_copy_resend", "tally_post_copy_resend_many", "tally_post_person_resend", "tally_post_parked_resend", "tally_post_register_dup_verdicts", "tally_post_register_settle_book", "tally_post_recheck_step"]
    md0 = {x["proname"]: x["m"] for x in pdb.rows("select proname, md5(prosrc) m from pg_proc where proname in (%s)" % ",".join(q(k) for k in REG))}
    ok(len(md0) == 7, "staging's texts of the seven are here (%s)" % sorted(md0))
    r = P.psql_text(text); ok(r.returncode == 0, "251 runs on it" + ("" if not r.returncode else ": " + r.stderr[-400:]))
    r = P.psql_text(text); ok(r.returncode == 0, "and twice" + ("" if not r.returncode else ": " + r.stderr[-300:]))
    for fn in REG:
        x = pdb.rows("select coalesce(obj_description(p.oid, 'pg_proc'), '') c, prosrc s from pg_proc p where proname = %s" % q(fn))[0]
        ok(x["c"].endswith("(migration 251)") and x["s"].count("source <> 'fincom'") >= 1, "%s: written again by 251" % fn)
    # the dangerous case: accepted, FinCom's row written, then a day read without it took the row out
    J = "00000101-0000-4000-8000-000000000251"
    pdb.sql("insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status) values (%s, %s, 'c1', %s, %s::jsonb, 1, 'done')"
            % (q(J), q(PS.F), q(PS.CO), q(json.dumps({"vouchers": [{"id": "pbk-101", "xml": "<VOUCHER><NARRATION>TDSDesk:pbk-101</NARRATION></VOUCHER>"}]}))))
    pdb.sql("update tally_post_ids set accepted_at = now() - interval '1 hour' where job_id = %s" % q(J))
    pdb.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, party, narration, cancelled, optional, fincom_id, source, origin, deleted_at) values "
            "(%s, %s, 'fincom:pbk-101', current_date - 1, 0, 'Journal', '', 'Made Up Estates', 'TDSDesk:pbk-101', false, false, 'pbk-101', 'fincom', 'fincom', now() - interval '5 minutes')" % (q(PS.BK), q(PS.F)))
    pdb.sql("insert into tally_days (book_id, firm_id, day, n, at) values (%s, %s, current_date - 1, 0, now()) on conflict (book_id, day) do update set at = now()" % (q(PS.BK), q(PS.F)))
    x = P.rpc(PS.OWNER, "select tally_post_copy_resend(%s::uuid, 'pbk-101')::text" % q(J))
    ok(x.get("ok") is False and x.get("state") == "none", "copy_resend: FinCom's own row taken out is no proof of a delete in Tally: none, nothing sent (%s)" % str(x)[:200])
    # B1: the many-at-once Post again (the browser calls it first) on the same case: nothing sent
    J2 = "00000102-0000-4000-8000-000000000251"
    pdb.sql("insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status) values (%s, %s, 'c1', %s, %s::jsonb, 1, 'done')"
            % (q(J2), q(PS.F), q(PS.CO), q(json.dumps({"vouchers": [{"id": "pbk-102", "xml": "<VOUCHER><NARRATION>TDSDesk:pbk-102</NARRATION></VOUCHER>"}]}))))
    pdb.sql("update tally_post_ids set accepted_at = now() - interval '1 hour' where job_id = %s" % q(J2))
    pdb.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, party, narration, cancelled, optional, fincom_id, source, origin, deleted_at) values "
            "(%s, %s, 'fincom:pbk-102', current_date - 1, 0, 'Journal', '', 'Made Up Estates', 'TDSDesk:pbk-102', false, false, 'pbk-102', 'fincom', 'fincom', now() - interval '5 minutes')" % (q(PS.BK), q(PS.F)))
    x = P.rpc(PS.OWNER, "select tally_post_copy_resend_many(%s::uuid, array['pbk-102'])::text" % q(J2))
    st2 = pdb.one("select status from tally_post_jobs where id = %s" % q(J2))
    ok("deleted" not in json.dumps(x) and st2 == "done", "copy_resend_many: FinCom's row taken out is no proof of a delete: nothing sent, the posting as it was (%s; %s)" % (str(x)[:220], st2))
    # the hard cap's retire, then both Post again paths: never "deleted in Tally", nothing sent
    J3 = "00000103-0000-4000-8000-000000000251"
    pdb.sql("insert into tally_post_jobs (id, firm_id, client_id, company, payload, n, status) values (%s, %s, 'c1', %s, %s::jsonb, 1, 'done')"
            % (q(J3), q(PS.F), q(PS.CO), q(json.dumps({"vouchers": [{"id": "pbk-103", "xml": "<VOUCHER><NARRATION>TDSDesk:pbk-103</NARRATION></VOUCHER>"}]}))))
    pdb.sql("update tally_post_ids set accepted_at = now() - interval '25 hours' where job_id = %s" % q(J3))
    pdb.sql("insert into tally_vouchers (book_id, firm_id, guid, day, alter_id, vtype, vno, party, narration, cancelled, optional, fincom_id, source, origin) values "
            "(%s, %s, 'fincom:pbk-103', current_date - 1, 0, 'Journal', '', 'Made Up Estates', 'TDSDesk:pbk-103', false, false, 'pbk-103', 'fincom', 'fincom')" % (q(PS.BK), q(PS.F)))
    pdb.sql("insert into tally_days (book_id, firm_id, day, n, at) values (%s, %s, current_date - 1, 0, now()) on conflict (book_id, day) do update set at = now()" % (q(PS.BK), q(PS.F)))
    cap = json.loads(pdb.one("select tally_post_books_cap()::text"))
    ok(cap.get("retired") == 1 and pdb.one("select (deleted_at is not null)::text from tally_vouchers where guid = 'fincom:pbk-103'") == "true", "the cap retires it (%s)" % cap)
    x = P.rpc(PS.OWNER, "select tally_post_copy_resend_many(%s::uuid, array['pbk-103'])::text" % q(J3))
    y = P.rpc(PS.OWNER, "select tally_post_copy_resend(%s::uuid, 'pbk-103')::text" % q(J3))
    ok("deleted" not in json.dumps(x) and y.get("state") == "none" and pdb.one("select status from tally_post_jobs where id = %s" % q(J3)) == "done",
       "after the cap: copy_resend_many and copy_resend never say deleted in Tally, nothing sent (%s; %s)" % (str(x)[:150], str(y)[:150]))
    x = P.rpc(PS.OWNER, "select tally_post_person_resend(%s::uuid, 'pbk-101', false)::text" % q(J))
    ok(x.get("copy") in (None, "none") and x.get("state") != "deleted", "person_resend: the copy says none (%s)" % str(x)[:200])
finally:
    pdb.stop()
print("\n" + ("all passed" if not fails else "%d FAILED:\n  " % len(fails) + "\n  ".join(fails)))
sys.exit(1 if fails else 0)
