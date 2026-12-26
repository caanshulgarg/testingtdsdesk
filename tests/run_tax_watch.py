"""python3 tests/run_tax_watch.py - the tax law watcher (server/tax-watch): migration 271 on pg_stand (never a real
database), run twice; tax_rate_at at the edges of a rule's dates, ignoring rules not verified or undone;
tax_rates_in_force; tax_change_apply closing the rule in force the day before (and refusing what it cannot do safely);
tax_change_undo for the console's owner or a platform admin only; who may read and write; the seed's SQL run twice
(server/tax-watch/seed.js with made-up CSVs). Then the edge function's own tests under Deno (index_test.ts: listing
pages, the gate, the run with Supabase, the pages and Claude stubbed) and the seed loader's under node (seed_test.mjs).
Needs Deno for the last part (DENO, else on the PATH or /opt/deno/deno); without it that part says skipped (on CI it fails)."""
import os, sys, shutil, subprocess, tempfile, json
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.join(HERE, "..")
sys.path.insert(0, HERE)
import pg_stand

M271 = os.path.join(ROOT, "server", "tax-watch", "migration-271-tax-watch.sql")
M273B = os.path.join(ROOT, "server", "tax-watch", "migration-273b-tax-review.sql")
fails = 0
def check(ok, what):
    global fails
    print(("  ok   " if ok else "  FAIL ") + what)
    if not ok: fails += 1

ADMIN = "aaaaaaaa-0000-4000-8000-0000000000a1"     # the console's owner (made up)
FIRM_OWNER = "aaaaaaaa-0000-4000-8000-0000000000b1" # a firm's owner: not allowed to undo platform rules
PRE = """
create table if not exists console_admins (user_id uuid primary key, role text, active boolean default true);
insert into console_admins values ('%s', 'owner', true) on conflict do nothing;
insert into firms values ('11111111-1111-4111-8111-111111111111', 'Made-up firm') on conflict do nothing;
insert into members (user_id, firm_id, name, role) values ('%s', '11111111-1111-4111-8111-111111111111', 'Owner', 'owner');
do $$ begin if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role bypassrls; end if; end $$;
grant usage on schema public to anon, authenticated, service_role;
grant usage on schema auth to anon, authenticated, service_role;
""" % (ADMIN, FIRM_OWNER)

db = pg_stand.start(55471)
try:
    db.sql(PRE)
    sql = open(M271).read()
    db.sql(sql); db.sql(sql)
    check(True, "migration 271 runs twice")
    db.sql("insert into tax_sources (name, area, kind, list_url) values ('Made-up source', 'tds_tcs', 'notification', 'https://incometaxindia.gov.in/list')")
    check(db.one("select count(*) from pg_indexes where indexname = 'tax_rates_lookup'") == "1", "the lookup index (area, code, effective_from)")
    one = lambda q, uid=None: db.one(q, uid)

    # rules: GST 2106 12% to 21 Sep 2025, 5% from 22 Sep 2025; an unverified one; an undone one
    db.sql("""
insert into tax_rates (area, code, item, value, effective_from, effective_to, status, created_by) values
 ('gst', '2106', 'Namkeens', '{"rate_pct": 12, "verified": true}', '2017-07-01', '2025-09-21', 'active', 'seed'),
 ('gst', '2106', 'Namkeens', '{"rate_pct": 5, "verified": true}', '2025-09-22', null, 'active', 'seed'),
 ('tds_tcs', '194H', 'Commission', '{"rate_pct": 2, "verified": false}', '2025-04-01', null, 'active', 'seed'),
 ('gst', '9999', 'Undone thing', '{"rate_pct": 18}', '2020-01-01', null, 'undone', 'seed'),
 ('tds_tcs', '194J', 'Fees for technical services', '{"rate_pct": 10, "verified": true}', '2020-04-01', null, 'active', 'seed');
""")
    at = lambda a, c, d: one("select tax_rate_at('%s', '%s', '%s') -> 'value' ->> 'rate_pct'" % (a, c, d))
    check(at("gst", "2106", "2017-06-30") in ("", None), "before the first rule: none")
    check(at("gst", "2106", "2017-07-01") == "12", "on the first day: 12%")
    check(at("gst", "2106", "2025-09-21") == "12", "on the last day: 12%")
    check(at("gst", "2106", "2025-09-22") == "5", "the next day: 5%")
    check(at("gst", "2106", "2099-01-01") == "5", "open-ended: 5%")
    check(at("tds_tcs", "194H", "2025-06-01") in ("", None), "a rule not verified is ignored")
    check(at("gst", "9999", "2025-06-01") in ("", None), "an undone rule is ignored")
    check(one("select count(*) from tax_rates_in_force('gst', '2025-09-21')") == "1", "in force on a day: one GST rule")
    check(one("select count(*) from tax_rates_in_force('tds_tcs', '2025-09-21')") == "1", "in force: the unverified one left out")

    # apply: 194J 10% -> 2% from 1 Apr 2026
    def change(code, val, frm, status="proposed", item="Fees for technical services", area="tds_tcs"):
        return one("""insert into tax_documents (source_id, ref_no, title, url, status) values ((select id from tax_sources where name = 'Made-up source'), 'T-%s-%s', 't', 'https://incometaxindia.gov.in/x', 'new')
          on conflict do nothing;
          insert into tax_changes (document_id, area, code, item, new_value, effective_from, citation, agree, status)
          values ((select id from tax_documents where ref_no = 'T-%s-%s'), '%s', '%s', '%s', '%s', '%s', 'made-up sentence', true, '%s') returning id"""
                   % (code, frm, code, frm, area, code, item, json.dumps(val), frm, status))
    c1 = change("194J", {"rate_pct": 2}, "2026-04-01")
    r = json.loads(one("select tax_change_apply(%s)" % c1))
    check(r.get("ok") is True and r.get("old_value", {}).get("rate_pct") == 10, "applied, old value returned: %s" % r)
    check(one("select effective_to from tax_rates where code = '194J' and created_by = 'seed'") == "2026-03-31", "the old rule closes the day before")
    check(one("select status from tax_rates where code = '194J' and created_by = 'seed'") == "superseded", "the old rule is superseded")
    check(one("select count(*) from tax_rates where code = '194J' and created_by = 'watcher' and status = 'active' and (value->>'verified')::boolean and document_id is not null") == "1", "the new rule, by the watcher, verified")
    check(at("tds_tcs", "194J", "2026-03-31") == "10" and at("tds_tcs", "194J", "2026-04-01") == "2", "10% to 31 Mar, 2% from 1 Apr (a future date waits for its day)")
    check(one("select status from tax_changes where id = %s" % c1) == "applied", "the change is applied")
    r = json.loads(one("select tax_change_apply(%s)" % c1))
    check(r.get("ok") is False, "applying twice is refused")
    c2 = change("194J", {"rate_pct": 1}, "2026-04-01")
    r = json.loads(one("select tax_change_apply(%s)" % c2))
    check(r.get("ok") is False and one("select status from tax_changes where id = %s" % c2) == "needs_review", "same start date as the rule in force: needs review (%s)" % r.get("reason"))
    c3 = change("194J", {"rate_pct": 1}, "2025-01-01")
    r = json.loads(one("select tax_change_apply(%s)" % c3))
    check(r.get("ok") is False and "later" in (r.get("reason") or ""), "a later rule already exists: needs review (%s)" % r.get("reason"))
    db.sql("""insert into tax_rates (area, code, item, value, effective_from, status, created_by) values
      ('gst', '8703', 'Cars up to 1200 cc', '{"rate_pct": 18, "verified": true}', '2025-09-22', 'active', 'seed'),
      ('gst', '8703', 'Cars over 1500 cc', '{"rate_pct": 40, "verified": true}', '2025-09-22', 'active', 'seed')""")
    c4 = change("8703", {"rate_pct": 28}, "2026-06-01", area="gst", item="Cars")
    r = json.loads(one("select tax_change_apply(%s)" % c4))
    check(r.get("ok") is False and "several" in (r.get("reason") or ""), "several rules for one code: needs review (%s)" % r.get("reason"))
    sev = json.loads(one("select tax_rate_at('gst', '8703', '2026-01-01')"))
    check(sev.get("several") is True and len(sev.get("rules", [])) == 2 and "value" not in sev,
          "tax_rate_at: one HSN with two rules answers both, never one picked at random: %s" % {k: v for k, v in sev.items() if k != "rules"})
    c5 = change("2106", {"rate_pct": 5}, "2026-01-01", area="gst", item="Namkeens")
    r = json.loads(one("select tax_change_apply(%s)" % c5))
    check(r.get("ok") is False and one("select status from tax_changes where id = %s" % c5) == "rejected", "the same value already in force: nothing to change (%s)" % r.get("reason"))
    c6 = change("NEW1", {"rate_pct": 18}, "2026-01-01", area="gst", item="A new code")
    r = json.loads(one("select tax_change_apply(%s)" % c6))
    check(r.get("ok") is True and at("gst", "NEW1", "2026-01-01") == "18", "a new code in a known area is added")

    # who may read and write
    def as_role(role, q, uid=None):
        try: db.sql("set role %s;\n%s" % (role, q), uid); return True
        except RuntimeError: return False
    check(as_role("authenticated", "select count(*) from tax_rates; select count(*) from tax_documents; select count(*) from tax_changes; select count(*) from tax_sources;", FIRM_OWNER), "a signed-in user may read")
    check(not as_role("authenticated", "insert into tax_rates (area, code, item, value, effective_from, created_by) values ('gst','1','x','{}','2026-01-01','me')", FIRM_OWNER), "a signed-in user may not write")
    check(not as_role("authenticated", "select tax_change_apply(%s)" % c1, FIRM_OWNER), "a signed-in user may not apply")
    check(not as_role("anon", "select count(*) from tax_rates"), "anon may not read")
    check(as_role("authenticated", "select tax_rate_at('gst', '2106', '2026-01-01'); select count(*) from tax_rates_in_force('gst', '2026-01-01')", FIRM_OWNER), "a signed-in user may look up rules")

    # undo
    check(not as_role("authenticated", "select tax_change_undo(%s)" % c1, FIRM_OWNER), "a firm's owner may not undo a platform rule")
    c7 = change("194J", {"rate_pct": 3}, "2026-07-01")
    check(json.loads(one("select tax_change_apply(%s)" % c7)).get("ok") is True, "a later change on top")
    check(not as_role("authenticated", "select tax_change_undo(%s)" % c1, ADMIN), "undo refused while a later change sits on top")
    check(as_role("authenticated", "select tax_change_undo(%s)" % c7, ADMIN), "the console's owner undoes the later one")
    check(as_role("authenticated", "select tax_change_undo(%s)" % c1, ADMIN), "then the first")
    check(at("tds_tcs", "194J", "2026-08-01") == "10", "the old rule is back in force")
    check(one("select effective_to is null and status = 'active' from tax_rates where code = '194J' and created_by = 'seed'") == "t", "reopened as it was")
    check(one("select string_agg(status || ':' || (undone_by is not null)::text, ',' order by id) from tax_changes where id in (%s, %s)" % (c1, c7)) == "undone:true,undone:true", "both changes undone, by whom")
    check(one("select count(*) from tax_rates where code = '194J' and created_by = 'watcher' and status = 'undone'") == "2", "the watcher's rules are kept, marked undone")

    # migration 273b: the owner's choice between two readings, never over missing evidence
    sql273 = open(M273B).read()
    db.sql(sql273); db.sql(sql273)
    check(True, "migration 273b runs twice")
    def err(role, q, uid=None):
        try: db.sql("set role %s;\n%s" % (role, q), uid); return ""
        except RuntimeError as e: return str(e)
    GOOD = {"complete": True, "quote_in_doc": True, "code_in_quote": True, "number_in_quote": True, "official_host": True, "area_known": True, "sane": True, "date_ok": True, "why": []}
    def bad(**k): g = dict(GOOD, **k); g["why"] = ["the quoted sentence was not found in the document"] if k.get("quote_in_doc") is False else ["the document is not on a listed government site (pib.gov.in)"] if k.get("official_host") is False else ["GST rate 13% is not one of the GST rates"]; return g
    def reading(frm, val, g): return {"area": "gst", "code": "3301", "item": "Essential oils", "new_value": val, "effective_from": frm, "effective_to": None, "citation": "made-up", "gate": g}
    def review(a, b, reason):
        return one("""insert into tax_documents (source_id, ref_no, title, url, status) values ((select id from tax_sources where name = 'Made-up source'), 'R-' || (select count(*) from tax_documents), 't', 'https://cbic-gst.gov.in/x', 'needs_review') returning id""") and one(
            "insert into tax_changes (document_id, area, code, item, new_value, effective_from, read_a, read_b, agree, status, reason) values ((select max(id) from tax_documents), 'gst', '3301', 'Essential oils', %s, %s, %s, %s, false, 'needs_review', %s) returning id"
            % tuple("$q$" + x + "$q$" if x is not None else "null" for x in (json.dumps(a["new_value"]), a["effective_from"], json.dumps(a), None if b is None else json.dumps(b), reason)))
    db.sql("""insert into tax_rates (area, code, item, value, effective_from, status, created_by) values ('gst', '3301', 'Essential oils', '{"rate_pct": 18, "verified": true}', '2017-07-01', 'active', 'seed')""")
    DIS = "the two readings disagreed on the start date (2026-10-01 vs 2026-11-01)"
    r1 = review(reading("2026-10-01", {"rate_pct": 5}, bad(quote_in_doc=False)), reading("2026-11-01", {"rate_pct": 5}, GOOD), DIS + "; reading A: the quoted sentence was not found in the document")
    e = err("authenticated", "select tax_review_choose(%s, 'a')" % r1, ADMIN)
    check("failed the evidence check" in e and "not in the notice" in e and "cannot be applied" in e, "choosing a reading whose quote is not in the notice is refused: " + e.strip().splitlines()[0][:160] if e else "choosing a reading whose quote is not in the notice is refused (it was applied)")
    check(one("select status from tax_changes where id = %s" % r1) == "needs_review", "and nothing changed")
    r2 = review(reading("2026-10-01", {"rate_pct": 5}, bad(official_host=False)), reading("2026-11-01", {"rate_pct": 5}, bad(official_host=False)), DIS)
    check("failed the evidence check" in err("authenticated", "select tax_review_choose(%s, 'b')" % r2, ADMIN), "a reading from a site that is not official is refused")
    r3 = review(reading("2026-10-01", {"rate_pct": 13}, bad(sane=False)), reading("2026-11-01", {"rate_pct": 5}, GOOD), DIS)
    check("failed the evidence check" in err("authenticated", "select tax_review_choose(%s, 'a')" % r3, ADMIN), "a reading whose value is not sane is refused")
    r4 = review(reading("2026-10-01", {"rate_pct": 5}, dict(GOOD)), dict(reading("2026-11-01", {"rate_pct": 5}, GOOD), item="x"), DIS + "; the document's issue date is not known")
    check("cannot be applied" in err("authenticated", "select tax_review_choose(%s, 'a')" % r4, ADMIN), "a change that waits for another reason than the disagreement is refused")
    r5 = review(reading("2026-10-01", {"rate_pct": 5}, {k: v for k, v in GOOD.items() if k != "sane"}), None, "only one read found this change")
    check("failed the evidence check" in err("authenticated", "select tax_review_choose(%s, 'a')" % r5, ADMIN), "a reading without every check recorded is refused")
    r6 = review(reading("2026-10-01", {"rate_pct": 5}, GOOD), reading("2026-11-01", {"rate_pct": 5}, GOOD), DIS)
    check("42501" in err("authenticated", "select tax_review_choose(%s, 'b')" % r6, FIRM_OWNER) or "only the console" in err("authenticated", "select tax_review_choose(%s, 'b')" % r6, FIRM_OWNER), "a firm's owner may not choose")
    check(err("authenticated", "select tax_review_choose(%s, 'b')" % r6, ADMIN) == "", "two valid readings that disagree: the owner's choice applies")
    check(one("select status from tax_changes where id = %s" % r6) == "applied" and at("gst", "3301", "2026-10-15") == "18" and at("gst", "3301", "2026-11-01") == "5", "reading B's date is used (18% to 31 Oct, 5% from 1 Nov)")
    r7 = review(reading("2026-12-01", {"rate_pct": 12}, GOOD), None, "only one read found this change")
    check(err("authenticated", "select tax_review_choose(%s, 'b')" % r7, ADMIN) != "", "no reading B: nothing to choose")
    check(err("authenticated", "select tax_review_ignore(%s)" % r7, FIRM_OWNER) != "", "a firm's owner may not set a change aside")
    check(err("authenticated", "select tax_review_ignore(%s)" % r7, ADMIN) == "" and one("select status from tax_changes where id = %s" % r7) == "rejected", "Not relevant: the change is set aside")
    check(one("select tax_review_allowed()", ADMIN) == "t" and one("select tax_review_allowed()", FIRM_OWNER) == "f", "tax_review_allowed: the console's owner only")

    # the seed's SQL, twice
    with tempfile.TemporaryDirectory() as tmp:
        mk = subprocess.run(["node", "--input-type=module", "-e",
            "import {madeUp} from '%s'; import {buildSql} from '%s'; process.stdout.write(buildSql(madeUp()))" %
            (os.path.join(ROOT, "server/tax-watch/fixtures/seed_csvs.mjs"), os.path.join(ROOT, "server/tax-watch/seed.js"))], capture_output=True, text=True)
        seed = mk.stdout
        check(mk.returncode == 0 and "commit;" in seed, "seed SQL built" + ("" if mk.returncode == 0 else ": " + mk.stderr[-500:]))
        before = int(one("select count(*) from tax_rates"))
        db.sql(seed)
        n1, s1 = int(one("select count(*) from tax_rates")), int(one("select count(*) from tax_sources"))
        db.sql(seed)
        n2, s2 = int(one("select count(*) from tax_rates")), int(one("select count(*) from tax_sources"))
        check(n1 > before and n1 == n2 and s1 == s2 and s1 >= 9, "seed twice: the same rows (%d rules, %d sources)" % (n1 - before, s1))
        check(one("select count(*) from tax_rates where created_by = 'seed' and value->>'verified' = 'false' and code in ('194C', '194H')") >= "1", "seed: not verified where it should be")
    # the real seed (server/tax-watch/seed-272-tax-rates.sql), twice, on a fresh database
    db.sql("truncate tax_changes, tax_rates, tax_documents, tax_sources restart identity cascade")
    seed272 = open(os.path.join(ROOT, "server/tax-watch/seed-272-tax-rates.sql")).read()
    db.sql(seed272)
    c1 = db.rows("select area, count(*) n, count(*) filter (where value->>'verified' = 'true') v from tax_rates group by area order by area")
    db.sql(seed272)
    c2 = db.rows("select area, count(*) n, count(*) filter (where value->>'verified' = 'true') v from tax_rates group by area order by area")
    check(c1 == c2 and len(c1) == 4, "seed 272 twice: the same rules " + ", ".join("%s %s (%s verified)" % (r["area"], r["n"], r["v"]) for r in c1))
    check(one("select count(*) from tax_rates where created_by <> 'seed' or status <> 'active'") == "0", "seed 272: all seed rows, active")
    sev = json.loads(one("select tax_rate_at('gst', '8703', '2026-01-01')") or "{}")
    check(sev.get("several") is True, "seed 272: HSN 8703 has several rules in force, answered as several")
    check(one("select count(*) from tax_rates where code like 'pt:%'") >= "1", "seed 272: professional tax by state (pt:MH ...)")
    m273 = open(os.path.join(ROOT, "server/tax-watch/migration-273-epfo-source.sql")).read()
    db.sql(m273); db.sql(m273)
    check(db.rows("select list_url, active from tax_sources where name like 'EPFO%' order by name") ==
          [{"list_url": "https://www.epfindia.nic.in/site_en/circulars.php", "active": "t"}, {"list_url": "https://www.epfo.gov.in/notices/", "active": "f"}],
          "migration 273 twice: EPFO points at the NIC host, one inactive candidate")
    for f in ["migration-274-tax-source-urls.sql", "migration-274b-epfo-switch.sql"]:
        m = open(os.path.join(ROOT, "server/tax-watch", f)).read()
        db.sql(m); db.sql(m)
    check(db.rows("select name, list_url, active from tax_sources where name like 'EPFO%' or name like 'Income Tax Department%' order by name") == [
        {"name": "EPFO: circulars", "list_url": "https://www.epfindia.nic.in/site_en/circulars.php", "active": "f"},
        {"name": "EPFO: circulars (epfo.gov.in)", "list_url": "https://www.epfo.gov.in/circulars/", "active": "t"},
        {"name": "Income Tax Department: circulars", "list_url": "https://www.incometaxindia.gov.in/circulars", "active": "t"},
        {"name": "Income Tax Department: notifications", "list_url": "https://www.incometaxindia.gov.in/notifications", "active": "t"}],
        "migrations 274 and 274b twice: new Income Tax pages; EPFO on epfo.gov.in/circulars/")
    m275 = open(os.path.join(ROOT, "server/tax-watch/migration-275-it-probe-candidates.sql")).read()
    db.sql(m275); db.sql(m275)
    check(db.rows("select count(*) n, bool_or(active) a from tax_sources where name like 'probe only:%' and list_url like 'https://www.incometaxindia.gov.in/o/%'") == [{"n": "3", "a": "f"}],
          "migration 275 twice: three probe-only Income Tax addresses, all off")
    # seeds 279-281 after 272, each twice: 281 confirms from the third Mumbai probe (24-Dec-2026) and never deletes
    for f in ["seed-279-tax-rates-gaps.sql", "seed-280-tax-rates-probe2.sql", "seed-281-tax-rates-probe3.sql", "seed-282-tax-rates-tds-chart.sql"]:
        m = open(os.path.join(ROOT, "server/tax-watch", f)).read()
        db.sql(m); db.sql(m)
    V = lambda q: db.rows("select code, effective_from::text f, coalesce(effective_to::text, '') t, status, value->>'verified' v, value->>'source_quality' q from tax_rates where " + q + " order by code, effective_from")
    tcs = V("area = 'tds_tcs' and code in ('206C(1) liquor', '206C(1) tendu', '206C(1) scrap', '206C(1) minerals', '206C(1C)', '206C(1G) tour')")
    check(len(tcs) == 12 and all((r["f"], r["t"], r["v"]) in (("2024-04-01", "2025-03-31", "false"), ("2025-04-01", "2026-03-31", "true")) for r in tcs)
          and all(r["q"] == "official" for r in tcs if r["v"] == "true"), "seed 281: the six 1961 TCS rows confirmed for FY 2025-26 (ITD TCS rates page), FY 2024-25 kept unverified " + json.dumps(tcs))
    check(one("select value->>'rate_pct' from tax_rates where code = '206C(1) tendu' and effective_from = '2025-04-01'") == "5"
          and one("select count(*) from tax_rates where source_url = 'https://wm.incometaxindia.gov.in/w/tcs-rates' and value ? 'rate_no_pan_pct'") == "0", "seed 281: tendu 5%; the no-PAN rate (not on the page) is not carried")
    adv = V("area = 'income_tax' and code = 'Advance tax instalments - s.211'")
    check(sorted((r["status"], r["v"]) for r in adv) == [("active", "true"), ("superseded", "false")], "seed 281: advance tax instalments confirmed (ITD FAQ), the old row superseded, kept " + json.dumps(adv))
    wb = V("area = 'payroll' and code = 'pt:WB'")
    check(sorted((r["f"], r["t"], r["status"], r["v"]) for r in wb) == [("2014-04-01", "2016-07-31", "active", "true"), ("2014-04-01", "2016-07-31", "superseded", "false"), ("2016-08-01", "", "active", "true")],
          "seed 281: West Bengal PT corrected (Rs 90 band to 31-07-2016), the old row closed " + json.dumps(wb))
    mh = V("area = 'payroll' and code = 'pt:MH'")
    check([(r["f"], r["t"], r["v"]) for r in mh] == [("2023-04-01", "2025-03-31", "true"), ("2026-12-23", "", "false")], "seed 281: Maharashtra PT confirmed 01-04-2023 to 31-03-2025 (schedule as on 31.03.2025); today's row unverified " + json.dumps(mh))
    check(V("area = 'payroll' and code in ('ESI employee share exemption - low daily wage', 'pt:TG')") and all((r["v"], r["q"]) == ("true", "official") for r in V("area = 'payroll' and code in ('ESI employee share exemption - low daily wage', 'pt:TG')")),
          "seed 281: ESI Rs 176 exemption confirmed (esic.gov.in); pt:TG official")
    check(one("select count(*) from tax_rates where area = 'payroll' and code = 'pt:MP' and value->>'verified' = 'true'") == "0", "seed 281: MP PT not confirmed by a 2003 compilation")
    check(one("select count(*) from tax_sources where name = 'probe only: ITD TDS rates chart' and not active") == "1", "seed 281: the TDS chart page stored for the next probe")
    # seed 282: ITD's TDS rates chart "[For Assessment year 2026-27]" confirms 18 of the 19 1961-Act TDS rows for FY 2025-26
    CH = "https://wm.incometaxindia.gov.in/w/tds-rates-1"
    t282 = db.rows("select code, value->>'rate_pct' r, value->>'threshold_aggregate_inr' th, value->'unconfirmed' u, value->>'source_quality' q from tax_rates where source_url = '%s' order by code, item" % CH)
    check(len(t282) == 18 and all(r["q"] == "official" for r in t282), "seed 282: 18 verified FY 2025-26 rows from the chart (%d)" % len(t282))
    cut = db.rows("select code, effective_to::text t, value->>'verified' v from tax_rates where area = 'tds_tcs' and effective_from = '2024-04-01' and code in ('192A', '194C', '194E', '194EE', '194-IC', '194LB', '194LBA', '194LBB', '194LC', '194LD', '194N', '194P', '194Q', '194R', '194S', '196A', '196D')")
    check(len(cut) == 18 and all((r["t"], r["v"]) == ("2025-03-31", "false") for r in cut), "seed 282: the loaded rows cut at 31-03-2025, FY 2024-25 left unverified " + json.dumps(cut))
    check(one("select effective_to::text || (value->>'verified') from tax_rates where area = 'tds_tcs' and code = '194J' and item like 'Director%' and effective_from = '2024-04-01'") == "2026-03-31false", "seed 282: 194J director fees (not named in the chart) untouched")
    c194 = {(r["code"], r["r"]): r for r in t282}
    check(("194C", "1") in c194 and ("194C", "2") in c194 and c194[("194C", "1")]["th"] in (None, "") and '"threshold_single_inr": 30000' in c194[("194C", "1")]["u"] and '"rate_no_pan_pct": 20' in c194[("194R", "10")]["u"]
          and c194[("194R", "10")]["th"] == "20000" and c194[("194N", "2")]["th"] == "10000000" and c194[("194Q", "0.1")]["th"] == "5000000",
          "seed 282: a threshold the chart prints is kept; one it does not (194C, no-PAN rates) moves to value.unconfirmed")
    check(one("select count(*) from tax_rates where source_url = '%s' and value->>'note' like 'Chart and Act agree%%'" % CH) == "18", "seed 282: every chart row records its check against the Gazette Acts (value.note)")
    check(one("select count(*) from tax_rates where code = '194D' and source_url = '%s'" % CH) == "0"
          and one("select value->>'rate_pct' from tax_rates where code = '194D' and item like '%%non-company%%' and effective_from = '2025-04-01' and value->>'verified' = 'true'") == "2", "seed 282: the chart's 194D 5% is never used; FY 2025-26 non-company stays 2% (Finance Act 2025)")
    # seed 284 (the TDS audit of 26-Dec-2026), twice: 194A by payer, 194-O's Rs 5 lakh for an individual/HUF, the FY 2025-26
    # tour rate as a number, the 393(1) Sl. 6(iii) column note; nothing deleted
    before284 = int(one("select count(*) from tax_rates"))
    m = open(os.path.join(ROOT, "server/tax-watch/seed-284-tax-rates-tds-audit.sql")).read()
    db.sql(m); n284 = int(one("select count(*) from tax_rates")); db.sql(m)
    check(n284 == before284 + 8 and int(one("select count(*) from tax_rates")) == n284, "seed 284 twice: 8 rows added once, none deleted (%d -> %d)" % (before284, n284))
    A = lambda code, day: db.rows("select value->>'payee_type' p, value->>'threshold_aggregate_inr' th from jsonb_array_elements(coalesce(tax_rate_at('tds_tcs', '%s', '%s')->'rules', jsonb_build_array(tax_rate_at('tds_tcs', '%s', '%s')))) r(x), lateral (select r.x->'value' as value) v order by 1" % (code, day, code, day))
    a25 = {r["p"]: r["th"] for r in A("194A", "2025-06-01")}
    check(a25 == {"resident (any), paid by a bank, co-operative bank or post office": "50000", "resident (any), paid by others": "10000", "resident individual/HUF (senior citizen)": "100000"},
          "seed 284: 194A FY 2025-26 by payer: bank 50,000, others 10,000, senior citizen 1,00,000 " + json.dumps(a25))
    a24 = {r["p"]: r["th"] for r in A("194A", "2024-06-01")}
    check(a24.get("resident (any), paid by a bank, co-operative bank or post office") == "40000" and a24.get("resident (any), paid by others") == "5000", "seed 284: 194A FY 2024-25: 40,000 / 5,000 " + json.dumps(a24))
    check(A("393(1) Sl.5(ii)", "2026-06-01") and {r["p"] for r in A("393(1) Sl.5(iii)", "2026-06-01")} == {"resident (any), paid by others"}, "seed 284: 393(1) Sl. 5(iii) from 2026-27: the others' row alone")
    check(one("select count(*) from tax_rates where code in ('194A', '393(1) Sl.5(ii)', '393(1) Sl.5(iii)', '206C(1G) tour') and status = 'superseded' and value->>'verified' = 'false' and value ? 'superseded_by'") == "7",
          "seed 284: the 7 rows replaced are kept, superseded and not verified")
    o = {r["p"]: r["th"] for r in A("393(1) Sl.8(v)", "2026-06-01")}
    check(o == {"resident (any)": "0", "resident individual/HUF": "500000"}, "seed 284: 194-O from 2026-27: Rs 5 lakh for an individual/HUF " + json.dumps(o))
    t = json.loads(one("select tax_rate_at('tds_tcs', '206C(1G) tour', '2025-06-01')") or "{}").get("value") or {}
    check(t.get("rate_pct") == 5 and t.get("rate_above_pct") == 20 and t.get("threshold_above_inr") == 1000000, "seed 284: the FY 2025-26 tour rate as numbers: 5, 20 above Rs 10 lakh " + json.dumps(t)[:200])
    check(one("select count(*) from tax_rates where value->>'seed' = '284' and source_url not like 'https://egazette.gov.in/%'") == "0", "seed 284: every row added cites the Gazette")
    check(t.get("rate_source") == "https://wm.incometaxindia.gov.in/w/tcs-rates" and "not Gazette-read" in t.get("rate_note", ""), "seed 284: the tour rates cite the ITD page, not the Gazette " + json.dumps(t.get("rate_note")))
    check(db.rows("select code, value->>'nature_ref' n from tax_rates where code like '393(1) Sl.6(iii)(_)' and value ? 'nature_ref' order by code") ==
          [{"code": "393(1) Sl.6(iii)(a)", "n": "393(1) Sl.6(iii).B(b) technical services"}, {"code": "393(1) Sl.6(iii)(b)", "n": "393(1) Sl.6(iii).B(a) professional services"}],
          "seed 284: 393(1) Sl. 6(iii): column B's letter beside the code (technical (b), professional (a))")
finally:
    db.stop()

# the edge function and the seed loader
DENO = os.environ.get("DENO") or shutil.which("deno") or ("/opt/deno/deno" if os.path.exists("/opt/deno/deno") else None)
r = subprocess.run(["node", "--test", "server/tax-watch/seed_test.mjs"], cwd=ROOT, capture_output=True, text=True, timeout=120)
check(r.returncode == 0, "node --test server/tax-watch/seed_test.mjs" + ("" if r.returncode == 0 else "\n" + (r.stdout + r.stderr)[-3000:]))
if not DENO:
    print("  FAIL no Deno (CI must run this test)" if os.environ.get("GITHUB_ACTIONS") else "  skipped: deno test server/tax-watch/index_test.ts (no deno; set DENO)")
    if os.environ.get("GITHUB_ACTIONS"): fails += 1
else:
    env = dict(os.environ, NO_COLOR="1")
    if os.path.exists("/root/.ccr/ca-bundle.crt"): env.setdefault("DENO_CERT", "/root/.ccr/ca-bundle.crt")
    r = subprocess.run([DENO, "test", "--allow-net", "--allow-env", "--allow-read", "server/tax-watch/index_test.ts", "server/tax-watch/cbic_test.ts", "server/tax-watch/itindia_test.ts"], cwd=ROOT, env=env, capture_output=True, text=True, timeout=300)
    for line in (r.stdout + r.stderr).splitlines():
        if " ... ok" in line or " ... FAILED" in line: print("   ", line.strip())
    check(r.returncode == 0, "deno test server/tax-watch/index_test.ts cbic_test.ts itindia_test.ts" + ("" if r.returncode == 0 else "\n" + (r.stdout + r.stderr)[-4000:]))
print("tax-watch: " + ("all passed" if not fails else "%d FAILED" % fails))
raise SystemExit(1 if fails else 0)
