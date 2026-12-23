"""python3 tests/run_tax_law_ui.py - the Tax law page (app/src/screens/taxlaw, #/tax-law) in the built app, with a stand-in for
the cloud that answers migration 271's tables with made-up rows and records every call (nothing reaches a real database).
  1. signed out: one calm line; the address is #/tax-law
  2. the sidebar's Tax law link with its badge: the count of tax_changes in needs_review (2); the new look's menu has it too
  3. the four tabs: Updates (applied only, newest first, its plain sentence, from date, notice number, Open notice, "Filled in
     automatically"), Needs a look (the reason in plain words, Reading A and B), Rates in force, Sites checked
  4. Rates in force: an unverified rule is hidden until "Show unconfirmed (not used)"; search and an area chip narrow;
     a row opens its history; the code shows the old section
  5. Sites checked: last checked, the status in plain words, notices found this month
  6. owner-only buttons: the platform owner (tax_review_allowed true) sees Undo, Use reading A and Not relevant, which call
     tax_change_undo / tax_review_choose / tax_review_ignore; anyone else sees none of them (read-only)
  7. a phone (390 px): no sideways scroll
SHOTS=<dir>: also saves the screenshots (deviceScaleFactor 2). UI_PORT (8481)."""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UI_PORT") or 8481)
SHOTS = os.environ.get("SHOTS", "")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT

# made-up rows, in 271's shape; times are worked out in the page (hours before now) so "today" reads as today
ROWS = r"""() => {
  const H = 3600000, at = (h) => new Date(Date.now() - h * H).toISOString(), mo = new Date(); mo.setDate(1);
  const GOV = "https://taxinformation.cbic.gov.in/", IT = "https://incometaxindia.gov.in/";
  const src = (id, name, area, url, st, docs) => ({ id, name, area, kind: "notification", list_url: url, active: true, last_checked_at: at(0.5), last_ok_at: at(0.5), last_error: st === "no_answer" ? "Site did not answer (timed out)" : null, last_status: st, _docs: docs });
  const sources = [
    src(1, "CBIC GST: Central Tax notifications", "gst", GOV + "notifications", "ok", 6), src(2, "CBIC GST: Central Tax (Rate) notifications", "gst", GOV + "rate", "ok", 3),
    src(3, "CBIC GST: circulars", "gst", GOV + "circulars", "ok", 4), src(4, "GST Council: press releases", "gst", "https://gstcouncil.gov.in/press", "ok", 1),
    src(5, "Income Tax Department: notifications", "income_tax", IT + "notifications", "ok", 5), src(6, "Income Tax Department: circulars", "tds_tcs", IT + "circulars", "ok", 2),
    src(7, "EPFO: circulars", "payroll", "https://www.epfindia.gov.in/circulars", "ok", 2), src(8, "ESIC: circulars", "payroll", "https://www.esic.gov.in/circulars", "no_answer", 0),
    src(9, "Maharashtra: professional tax", "other", "https://mahagst.gov.in/pt", "ok", 1), src(10, "Karnataka: professional tax", "other", "https://pt.kar.nic.in/", "ok", 0)];
  const tax_documents = [
    { id: 101, source_id: 2, ref_no: "Notification 9/2025-Central Tax (Rate)", title: "Seeks to notify CGST rates", url: GOV + "doc/9-2025-ctr.pdf", issued_on: "2025-09-17", status: "applied" },
    { id: 102, source_id: 5, ref_no: "Finance Act 2025, section 194J", title: "Finance Act 2025", url: IT + "doc/fa-2025.pdf", issued_on: "2025-03-29", status: "applied" },
    { id: 103, source_id: 5, ref_no: "Income-tax Act 2025, section 393", title: "Income-tax Act 2025", url: IT + "doc/ita-2025.pdf", issued_on: "2025-08-21", status: "applied" },
    { id: 104, source_id: 2, ref_no: "Notification 15/2025-Central Tax (Rate)", title: "Job work rates", url: GOV + "doc/15-2025-ctr.pdf", issued_on: "2025-09-20", status: "needs_review" },
    { id: 105, source_id: 9, ref_no: "PT notice 4/2025", title: "Maharashtra professional tax — new notice", url: "https://mahagst.gov.in/pt/4-2025.pdf", issued_on: "2025-11-02", status: "needs_review" }];
  sources.forEach((s) => { for (let i = 0; i < s._docs; i++) tax_documents.push({ id: 1000 + s.id * 10 + i, source_id: s.id, ref_no: "x" + i, url: s.list_url, status: "read", created_at: new Date(mo.getTime() + H).toISOString() }); delete s._docs; });
  tax_documents.forEach((d) => { d.created_at = d.created_at || new Date(mo.getTime() + 2 * H).toISOString(); });
  const GOOD = { complete: true, quote_in_doc: true, code_in_quote: true, number_in_quote: true, official_host: true, area_known: true, sane: true, date_ok: true, why: [] };
  const read = (o) => Object.assign({ citation: "", citations: [], gate: GOOD }, o);
  const tax_changes = [
    { id: 11, document_id: 101, area: "gst", code: "2106 90", item: "Namkeen and bhujia", old_value: { rate_pct: 12 }, new_value: { rate_pct: 5 }, effective_from: "2025-09-22", effective_to: null, citation: "", read_a: null, read_b: null, agree: true, status: "applied", reason: null, created_at: at(0.6), applied_at: at(0.5) },
    { id: 12, document_id: 102, area: "tds_tcs", code: "194J", item: "Professional fees", old_value: { rate_pct: 10, threshold_aggregate_inr: 30000 }, new_value: { threshold_aggregate_inr: 50000 }, effective_from: "2025-04-01", effective_to: null, citation: "", read_a: null, read_b: null, agree: true, status: "applied", reason: null, created_at: at(37), applied_at: at(36) },
    { id: 13, document_id: 103, area: "income_tax", code: "393", item: "Professional fees now under section 393 (old 194J)", old_value: { rate_pct: 10 }, new_value: { rate_pct: 10 }, effective_from: "2026-04-01", effective_to: null, citation: "", read_a: null, read_b: null, agree: true, status: "applied", reason: null, created_at: at(61), applied_at: at(60) },
    { id: 14, document_id: 104, area: "gst", code: "9988", item: "Job work for textiles", old_value: null, new_value: { rate_pct: 5 }, effective_from: "2025-10-01", effective_to: null, citation: "", agree: false, status: "needs_review", reason: "the two readings disagreed on the start date (2025-10-01 vs 2025-11-01)", created_at: at(12),
      read_a: read({ area: "gst", code: "9988", item: "Job work for textiles", new_value: { rate_pct: 5 }, effective_from: "2025-10-01", citation: "...shall come into force on the 1st day of October, 2025." }),
      read_b: read({ area: "gst", code: "9988", item: "Job work for textiles", new_value: { rate_pct: 5 }, effective_from: "2025-11-01", citation: "...in respect of supplies made on or after the 1st day of November, 2025." }) },
    { id: 17, document_id: 104, area: "gst", code: "9987", item: "Embroidery job work", old_value: null, new_value: { rate_pct: 5 }, effective_from: "2025-10-01", effective_to: null, citation: "", agree: false, status: "needs_review",
      reason: "the two readings disagreed on the value (5% vs 12%); reading A: the quoted sentence was not found in the document", created_at: at(30),
      read_a: read({ area: "gst", code: "9987", item: "Embroidery job work", new_value: { rate_pct: 5 }, effective_from: "2025-10-01", citation: "...embroidery job work at 5 per cent.", gate: Object.assign({}, GOOD, { quote_in_doc: false, why: ["the quoted sentence was not found in the document"] }) }),
      read_b: read({ area: "gst", code: "9987", item: "Embroidery job work", new_value: { rate_pct: 12 }, effective_from: "2025-10-01", citation: "...job work of embroidery (9987) at 12 per cent." }) },
    { id: 15, document_id: 105, area: "other", code: "MH PT", item: "", old_value: null, new_value: {}, effective_from: null, effective_to: null, citation: "", read_a: null, read_b: null, agree: false, status: "needs_review", reason: "the notice is a scanned image; no text could be taken out", created_at: at(48) },
    { id: 16, document_id: 104, area: "gst", code: "9989", item: "Old one", old_value: null, new_value: { rate_pct: 12 }, effective_from: "2025-10-01", status: "rejected", reason: "the same value is already in force", created_at: at(5) }];
  const R = (id, area, code, item, value, f, t, url, status) => ({ id, area, code, item, value, effective_from: f, effective_to: t || null, source_url: url, document_id: null, status: status || "active" });
  const ACT = "https://thc.nic.in/Income%20Tax%20Act,%202025.pdf";
  const tax_rates = [
    R(1, "tds_tcs", "393(1) Sl.6(iii)(b)", "Professional fees", { rate_pct: 10, threshold_aggregate_inr: 30000, section_old: "194J(b)" }, "2024-04-01", "2025-03-31", IT + "fa-2024.pdf", "superseded"),
    R(2, "tds_tcs", "393(1) Sl.6(iii)(b)", "Professional fees", { rate_pct: 10, threshold_aggregate_inr: 50000, section_old: "194J(b)" }, "2025-04-01", "2026-03-31", IT + "doc/fa-2025.pdf", "superseded"),
    R(3, "tds_tcs", "393(1) Sl.6(iii)(b)", "Professional fees", { rate_pct: 10, threshold_aggregate_inr: 50000, act: "2025", section_old: "194J(b)", verified: true }, "2026-04-01", null, ACT),
    R(4, "tds_tcs", "393(1) Sl.2(ii)(b)", "Rent of land or building", { rate_pct: 10, threshold_single_inr: "50000 per month or part", act: "2025", section_old: "194-I(b)", verified: true }, "2026-04-01", null, ACT),
    R(5, "tds_tcs", "393(1) Sl.6(i)", "Contractor payments", { rate_pct: 2, threshold_single_inr: 30000, threshold_aggregate_inr: 100000, act: "2025", section_old: "194C", verified: true }, "2026-04-01", null, ACT),
    R(6, "tds_tcs", "393(3) Sl.1", "Lottery and crossword winnings", { rate_pct: 30, threshold_single_inr: 10000, act: "2025", section_old: "194B", verified: false }, "2026-04-01", null, "https://www.indiabudget.gov.in/doc/Finance_Bill.pdf"),
    R(7, "gst", "2106 90", "Namkeen and bhujia", { rate_pct: 12, notification: "1/2017-CT(R)" }, "2017-07-01", "2025-09-21", GOV + "doc/1-2017.pdf", "superseded"),
    R(8, "gst", "2106 90", "Namkeen and bhujia", { rate_pct: 5, notification: "9/2025-CT(R)", verified: true }, "2025-09-22", null, GOV + "doc/9-2025-ctr.pdf"),
    R(9, "gst", "998821", "Job work for textiles", { rate_pct: 5, notification: "9/2025-CT(R)", verified: true }, "2025-09-22", null, GOV + "doc/9-2025-ctr.pdf"),
    R(10, "payroll", "EPF", "Provident fund", { rate_pct: 12, limit_inr: 15000, verified: true }, "2014-09-01", null, "https://www.epfindia.gov.in/"),
    R(11, "payroll", "ESI", "ESI (employee + employer)", { rate_pct: "0.75% + 3.25%", limit_inr: 21000, verified: true }, "2019-07-01", null, "https://www.esic.gov.in/"),
    R(12, "other", "MH PT", "Professional tax (Maharashtra)", { amount_inr: 200, threshold_single_inr: 10000, verified: true }, "2023-04-01", null, "https://mahagst.gov.in/pt"),
    R(13, "gst", "0402", "Milk powder", { rate_pct: 5, notification: "9/2025-CT(R)", verified: true }, "2025-09-22", null, GOV + "doc/9-2025-ctr.pdf", "undone")];
  return { tax_sources: sources, tax_documents, tax_changes, tax_rates };
}"""
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the stand-in for the cloud: PostgREST's filters the page uses (eq, in, gte, id=in), paging (offset), and rpc calls recorded
SEED = """([owner, go]) => { S.firm.firmName = "Sample & Co"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  const R = (%s)(); window.__tl = {calls: [], R};
  Cloud.on = () => true;
  Cloud.api = async (path, o) => { o = o || {}; window.__tl.calls.push([path, o.method || "GET", o.body || null, !!o.count]);
    const [t0, qs] = path.split("?"), t = t0;
    if (t === "rpc/tax_review_allowed") return owner;
    if (t.startsWith("rpc/")) { if (!owner) throw new Error("ERROR: tax_change_undo: only the console's owner or a platform admin"); return {ok: true}; }
    const p = new URLSearchParams(qs || ""); if (+(p.get("offset") || 0) > 0) return [];
    let rows = JSON.parse(JSON.stringify(window.__tl.R[t] || []));
    for (const [k, v] of p) {
      if (["select", "order", "limit", "offset"].includes(k)) continue;
      if (k === "and") {   // the Rates tab's filter: unverified hidden, and a search over item, code and the old section
        if (/verified/.test(v)) rows = rows.filter((x) => (x.value || {}).verified !== false);
        const w = (v.match(/ilike\\."\\*(.*?)\\*"/) || [])[1];
        if (w) rows = rows.filter((x) => (x.item + " " + x.code + " " + ((x.value || {}).section_old || "")).toLowerCase().includes(w.toLowerCase()));
        continue;
      }
      const m = v.match(/^(eq|neq|in|gte|lte|is)\\.(.*)$/); if (!m) continue;
      const val = m[2], want = m[1] === "in" ? val.replace(/^\\(|\\)$/g, "").split(",") : [val];
      rows = rows.filter((x) => m[1] === "gte" ? String(x[k]) >= val : m[1] === "lte" ? String(x[k]) <= val : m[1] === "is" ? x[k] == null : m[1] === "neq" ? String(x[k]) !== val : want.includes(String(x[k])));
    }
    if (o.count) return rows.length;
    if (p.get("limit")) rows = rows.slice(0, +p.get("limit"));
    return rows; };
  S.taxReview = undefined; S.view = "home"; if (go) navHome("tax-law"); else render(); return true; }""" % ROWS
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page]')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def start(br, w=1440, h=900, owner=True, seed=True, newlook=False):
    ctx = br.new_context(viewport={"width": w, "height": h}, device_scale_factor=2 if SHOTS else 1)
    if newlook: ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" and ("could not be drawn" in m.text or "Uncaught" in m.text) else None)
    pg.goto(URL); pg.wait_for_timeout(1500); pg.evaluate(READY); pg.wait_for_timeout(500)
    if SHOTS: pg.add_style_tag(content="body.is-test::after{display:none!important}.is-test header.top{box-shadow:none!important}.is-test .side-brand::after{display:none!important}#toast{display:none!important}")
    if seed: pg.evaluate(SEED, [owner, True]); pg.wait_for_selector("[data-taxlaw] [data-tx-tab]", timeout=15000); settle(pg)
    return ctx, pg
def shot(pg, name, full=True):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=full)
calls = lambda pg, fn: [c for c in pg.evaluate("() => window.__tl.calls") if c[0] == "rpc/" + fn]
tab = lambda pg, k: (pg.click("[data-tx-tab=%s]" % k), settle(pg, 200))
txt = lambda pg, sel: pg.locator(sel).first.inner_text() if pg.locator(sel).count() else ""

with sync_playwright() as p:
    br = p.chromium.launch()
    # 1. signed out
    ctx, pg = start(br, seed=False)
    pg.evaluate("() => { S.view = 'home'; navHome('tax-law'); }"); pg.wait_for_selector("[data-taxlaw]", timeout=15000); settle(pg)
    ok(pg.locator("[data-none=cloud]").count() == 1 and not pg.locator("[data-guard]").count(), "1. signed out: one calm line, no error box")
    ok(pg.evaluate("() => location.hash") == "#/tax-law", "1. the address is #/tax-law")
    ok(pg.locator(".side-link[data-side='Tax law']").count() == 0, "1. signed out: no Tax law link (nothing to read)")
    ctx.close()

    # 2-5. the owner
    ctx, pg = start(br)
    link = pg.locator(".side-link[data-side='Tax law']")
    ok(link.count() == 1, "2. the sidebar has Tax law")
    ok(txt(pg, ".side-link[data-side='Tax law'] .side-count") == "3", "2. its badge is the count in needs_review: " + txt(pg, ".side-link[data-side='Tax law'] .side-count"))
    ok(link.get_attribute("aria-current") == "page", "2. the link is lit on #/tax-law")
    allc = lambda: pg.evaluate("() => window.__tl.calls")
    ok(any(c[0].startswith("tax_changes?") and c[3] for c in allc()), "2. the badge is one count query")
    ok(not any(c[0].startswith("tax_rates") for c in allc()), "load: no rules fetched before Rates in force opens")
    ap = [c[0] for c in allc() if c[0].startswith("tax_changes?") and "status=eq.applied" in c[0]]
    ok(len(ap) == 1 and "applied_at=gte." in ap[0] and "limit=200" in ap[0], "load: applied changes of the last 90 days, at most 200: " + (ap[0][-120:] if ap else "none"))
    ok([t.strip() for t in pg.locator("[data-tx-tab]").all_inner_texts()] == ["Updates", "Needs a look3", "Rates in force", "Sites checked"] or
       [t.replace("\n", "").strip() for t in pg.locator("[data-tx-tab]").all_inner_texts()] == ["Updates", "Needs a look3", "Rates in force", "Sites checked"], "3. the four tabs, Needs a look with its count")
    ok("Tax law" in pg.locator("header.top").inner_text(), "3. the page's title, as the sidebar names it")
    cards = pg.locator("[data-tx-list=updates] [data-tx-change]")
    ok([cards.nth(i).get_attribute("data-tx-change") for i in range(cards.count())] == ["11", "12", "13"], "3. Updates: applied only, newest first")
    c1 = cards.nth(0).inner_text()
    ok("GST on namkeen and bhujia cut from 12% to 5%" in c1, "3. a plain sentence: " + c1.split("\n")[0])
    ok("From 22 Sep 2025" in c1 and "Notification 9/2025-Central Tax (Rate)" in c1, "3. the from date and the notice number")
    ok(cards.nth(0).locator("a", has_text="Open notice").get_attribute("href") == "https://taxinformation.cbic.gov.in/doc/9-2025-ctr.pdf", "3. Open notice is the document's url")
    ok("Filled in automatically — both readings agreed" in c1 and "found today" in c1, "3. Filled in automatically, found today")
    ok("limit raised from ₹30,000 to ₹50,000 a year" in cards.nth(1).inner_text(), "3. Indian number format in a limit: " + cards.nth(1).inner_text().split("\n")[0])
    ok("Posted entries and filed returns are never changed." in txt(pg, "[data-tx-foot]"), "3. the footer line")
    ok(pg.locator("[data-tx-undo]").count() == 3, "6. the owner sees Undo on each update")
    shot(pg, "1-updates")
    pg.click("[data-tx-undo='12']"); settle(pg, 400)
    ok([c[2] for c in calls(pg, "tax_change_undo")] == [{"p_id": 12}], "6. Undo calls tax_change_undo with the change")

    tab(pg, "review")
    rv = pg.locator("[data-tx-review]")
    ok(rv.count() == 3, "3. Needs a look: the three changes waiting")
    w = rv.nth(0).locator("[data-tx-why]").inner_text()
    ok("The two readings disagreed on the start date (1 Oct 2025 vs 1 Nov 2025)." in w, "3. the reason in plain words: " + w)
    ok("starts 1 Oct 2025" in rv.nth(0).locator("[data-tx-read=a]").inner_text() and "starts 1 Nov 2025" in rv.nth(0).locator("[data-tx-read=b]").inner_text(), "3. Reading A and B side by side")
    ok("1st day of October" in rv.nth(0).locator("[data-tx-read=a]").inner_text(), "3. the quoted sentence")
    sc = pg.locator("[data-tx-review='15']")
    ok("scanned image" in sc.locator("[data-tx-why]").inner_text() and sc.locator("[data-tx-choose]").is_disabled() and not sc.locator("[data-tx-ignore]").is_disabled(), "3. a notice not read: its reason; only Not relevant")
    ev = pg.locator("[data-tx-review='17']")
    ok("The two readings disagreed on the value (5% vs 12%)." in ev.locator("[data-tx-why]").inner_text(), "3. disagreeing on the value: " + ev.locator("[data-tx-why]").inner_text())
    ok("failed the evidence check (the quote is not in the notice)" in txt(pg, "[data-tx-review='17'] [data-tx-rwhy=a]") and "not found in the notice" in ev.locator("[data-tx-read=a]").inner_text(), "evidence: reading A's failed check is said under it")
    ok(ev.locator("[data-tx-choose]").inner_text().strip() == "Use reading B" and not ev.locator("[data-tx-choose]").is_disabled(), "evidence: the reading that passed is picked first")
    ev.locator("[data-tx-read=a]").click(); pg.wait_for_timeout(100)
    ok(ev.locator("[data-tx-choose]").is_disabled() and ev.locator("[data-tx-choose]").inner_text().strip() == "Use reading A", "evidence: a reading that failed the evidence check cannot be chosen")
    ok(pg.locator("[data-tx-review='14'] a.btn", has_text="Open notice").get_attribute("href") == "https://taxinformation.cbic.gov.in/doc/15-2025-ctr.pdf", "3. Open notice")
    shot(pg, "2-needs-a-look")
    j = pg.locator("[data-tx-review='14']")
    ok(j.locator("[data-tx-choose]").inner_text().strip() == "Use reading A" and not j.locator("[data-tx-choose]").is_disabled(), "6. two valid readings that disagree: either may be used")
    j.locator("[data-tx-read=b]").click(); pg.wait_for_timeout(100)
    ok(j.locator("[data-tx-choose]").inner_text().strip() == "Use reading B", "6. choosing B: the button says Use reading B")
    j.locator("[data-tx-choose]").click(); settle(pg, 300)
    ok([c[2] for c in calls(pg, "tax_review_choose")] == [{"p_id": 14, "p_read": "b"}], "6. Use reading B calls tax_review_choose(14, 'b')")
    pg.locator("[data-tx-ignore='15']").click(); settle(pg, 300)
    ok([c[2] for c in calls(pg, "tax_review_ignore")] == [{"p_id": 15}], "6. Not relevant calls tax_review_ignore(15)")

    tab(pg, "rates"); settle(pg, 200)
    rq = [c[0] for c in allc() if c[0].startswith("tax_rates?")]
    ok(len(rq) == 1 and "effective_to=is.null" in rq[0] and "status=eq.active" in rq[0] and "limit=200" in rq[0] and "verified" in rq[0], "load: the rules in force only, filtered on the server, at most 200")
    ids = lambda: pg.eval_on_selector_all("[data-tx-rate]", "els => els.map(e => e.dataset.txRate)")
    ok("6" not in ids() and pg.locator("[data-unverified]").count() == 0, "4. an unverified rule is hidden by default")
    ok("1" not in ids() and "2" not in ids() and "13" not in ids(), "4. only rules in force (not past, not undone)")
    pro = pg.locator("[data-tx-rate='3']").inner_text()
    ok("(old 194J(b))" in pro and "10%" in pro and "₹50,000 a year" in pro and "1 Apr 2026" in pro and "Income-tax Act 2025" in pro, "4. a row: item, code with the old section, rate, limit, from, source")
    ok("₹30,000 a payment, ₹1,00,000 a year" in pg.locator("[data-tx-rate='5']").inner_text(), "4. limits in Indian format")
    pg.locator("[data-tx-rate='3'] .tx-exp").click(); pg.wait_for_timeout(250)
    hq = [c[0] for c in allc() if c[0].startswith("tax_rates?") and "code=eq." in c[0]]
    ok(len(hq) == 1 and "status=neq.undone" in hq[0], "load: one code's history fetched when its row opens")
    h = pg.locator("[data-tx-hist='3']")
    ok(h.count() == 1 and h.locator(".tx-h").count() == 3 and "until 31 Mar 2025" in h.inner_text() and "in force" in h.locator(".tx-h.now").inner_text(), "4. the row opens its history (3, the one in force marked)")
    shot(pg, "3-rates")
    pg.locator("[data-tx-unc]").check(); pg.wait_for_timeout(250)
    ok("6" in ids() and "Unconfirmed" in pg.locator("[data-tx-rate='6']").inner_text(), "4. Show unconfirmed (not used): the unverified rule is listed, marked")
    pg.locator("[data-tx-unc]").uncheck(); pg.wait_for_timeout(150)
    pg.fill("[data-tx-search]", "194C"); pg.wait_for_timeout(500)
    ok(any("ilike" in c[0] and "194C" in c[0] for c in allc() if c[0].startswith("tax_rates?")), "load: the search is asked of the server")
    ok(ids() == ["5"], "4. search by the old section finds it: " + str(ids()))
    pg.fill("[data-tx-search]", ""); pg.click("[data-tx-chip=payroll]"); pg.wait_for_timeout(500)
    ok(sorted(ids()) == ["10", "11"], "4. the PF/ESI chip: " + str(ids()))

    tab(pg, "sites")
    rows = pg.locator("[data-tx-site]")
    ok(rows.count() == 10, "5. the ten sites")
    r1 = rows.nth(0).inner_text()
    ok("CBIC GST — Central Tax notifications" in r1 and "taxinformation.cbic.gov.in" in r1 and "Read ✓" in r1 and "today" in r1 and r1.strip().endswith("6"), "5. a site: name, host, last checked, Read, found this month")
    ok("Site did not answer — tried 3 times" in pg.locator("[data-tx-site='8']").inner_text(), "5. a site that did not answer, in plain words")
    shot(pg, "4-sites")
    ctx.close()

    # 6. anyone else: read-only
    ctx, pg = start(br, owner=False)
    ok(pg.locator("[data-tx-undo]").count() == 0, "6. not the owner: no Undo")
    tab(pg, "review")
    ok(pg.locator("[data-tx-choose]").count() == 0 and pg.locator("[data-tx-ignore]").count() == 0, "6. not the owner: no Use this reading, no Not relevant")
    ok(pg.locator("[data-tx-review] a", has_text="Open notice").count() >= 1, "6. not the owner: Open notice still there")
    ok(pg.locator("[data-tx-who=read]").count() == 1, "6. the page says it is read-only")
    ctx.close()

    # 2. the new look's menu
    ctx, pg = start(br, newlook=True)
    ok(pg.locator("[data-side='Tax law']").count() >= 1, "2. the new look's menu has Tax law")
    ctx.close()

    # 7. a phone
    ctx, pg = start(br, w=390, h=844)
    for k in ["updates", "review", "rates", "sites"]:
        tab(pg, k)
        ok(pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), "7. phone, " + k + ": no sideways scroll")
    tab(pg, "updates"); pg.evaluate("() => window.scrollTo(0, 0)")
    ok(pg.evaluate("() => document.querySelector('[data-tx-tab=sites]').getBoundingClientRect().right <= innerWidth"), "7. phone: the four tabs fit")
    shot(pg, "5-phone", full=False)
    ctx.close()
    br.close()

ok(not errors, "no page errors " + str(errors[:3]))
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails)))
sys.exit(1 if fails else 0)
