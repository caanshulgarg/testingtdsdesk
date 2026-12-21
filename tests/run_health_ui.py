"""python3 run_health_ui.py - the client health check (board 3) and Getting started (board 1) (next-health; the owner's plan
"A new CA firm sees value in 10 minutes", steps 3 and 4). Stub cloud as run_tally_suvit.py; made-up firm, client, books
figures only. FinCom's own calculations are stood in for at their edge (DueList.forClient, GST2B.all2b, ITCF.rows,
TDSWatch.missed, Audit.balances): what the page does with them is what is tested; tests/health_test.mjs tests the rules.
  1. #/c/<client>/health: "N things need you", the tiles, the rows most urgent first with their buttons, "All good";
     ttfv_mark('health_opened') told; a row's button opens its screen (Review bank lines -> Bank).
  2. not checked yet: no GST portal and no return on record, no bank statement -> "not checked yet" rows with their buttons,
     the tiles say "Not checked yet", never a 0.
  3. opened by itself on fincom:first-week while on #/link; elsewhere a message with "See the health check"; the client's
     Overview has "See the health check".
  4. Getting started on Today: 2 of 4 done (firm set up, bridge answering) with their times from sign-up (ttfv_mine), step
     3 the current one with Choose company (-> #/link); ttfv_mark('firm_set_up'); a company linked -> 3 of 4, See health
     check -> the health check; once seen -> gone; Hide this (owner only) hides it; a firm with no client: in place of the
     welcome; offline: the welcome as before; Invite staff -> Settings > People.
  5. No sideways scroll at 390. --shots DIR: health-1.png, checklist-1.png (2 of 4), checklist-phone.png; device scale 2.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_health_ui.py [--shots DIR]"""
import json, os, re, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import run_tally_suvit as SV
SITE = SV.SITE
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else ""
PORT = int(os.environ.get("STAB_PORT") or 8392)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
DEMO = "Demo Traders Pvt Ltd"
D1 = SV.D1
def cos(demo=None):
    return [{"company": DEMO, "client_id": demo, "device_id": D1, "gstin": "", "last_seen": "ago:1", "linked_at": "ago:5" if demo else None, "linked_by": "u-1" if demo else None}]
STUB = """(mine) => { const base = TCloud.rpc;
  TCloud.rpc = async (fn, a) => { if (fn === 'ttfv_mine') { window.__calls.push([fn, a]); return mine; } return base(fn, a); }; }"""
# the books' figures, as FinCom's own calculations would give them (made up)
FIGS = """([cid, portal, stmt, week]) => {
  const co = S.companies[cid]; window.__n = {due: 0, tds: 0};
  // the whole year read (1-Apr to 19-Dec), or only the last week (week: the first read after a link)
  S.books = {cid, vouchers: week ? [{id: 'v1', date: '20261214', ent: []}, {id: 'v2', date: '20261219', ent: []}] : [{id: 'v0', date: '20260401', ent: []}, {id: 'v1', date: '20261219', ent: []}], meta: {gstins: [co.gstin]}, portalFiled: portal ? {['07|r1|202610']: {dof: '11-11-2026'}} : {}, twoBs: {}};
  window.GSTAPI = Object.assign(window.GSTAPI || {}, {live: () => null});
  DueList.forClient = () => (window.__n.due++, [{kind: 'gst', what: 'GSTR-3B', per: 'Nov-2026', gstin: co.gstin, due: '2026-12-20', status: 'overdue', late: 1, cid, go: {}}]);
  GST2B.all2b = (reg) => reg === '07' ? [{ym: '202611', rows: []}] : [];
  ITCF.rows = () => Array.from({length: 17}, (_, i) => ({kind: '2b', tm: i < 9 ? '202604' : '202611', pTax: {igst: i === 0 ? 241380 - 16 * 10000 : 10000, cgst: 0, sgst: 0, cess: 0}}));
  TDSWatch.yearSteps = function* () { window.__n.tds++; yield; return [{over: true, due: 15000, uncovered: 150000}, {over: true, due: 10000, uncovered: 100000}, {over: true, due: 4000, uncovered: 40000}, {over: true, due: 2000, uncovered: 20000}]; };
  Audit.balances = () => ({ok: true, at: () => ({'Suspense A/c': -86500, 'HDFC Bank': 120000})});
  const row = (state, i) => ({id: 'r' + i, state, date: '2026-12-1' + (i % 9), amt: 1000 + i});
  S.bank = stmt ? {cid, loading: false, stmts: [{id: 's1', bank: 'HDFC Bank'}], cur: 's1', rowsOf: 's1', rows: [].concat(Array.from({length: 9}, (_, i) => row('attention', i)), Array.from({length: 29}, (_, i) => row('ready', 9 + i)), [row('ignored', 99)]), postedTags: {}, sel: new Set(), sticky: new Set(), hist: {rows: {}}}
    : {cid, loading: false, stmts: [], cur: null, rows: [], postedTags: {}, sel: new Set(), sticky: new Set(), hist: {rows: {}}};
}"""

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(SV.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 1100}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.5.40", "url": "https://x/s.exe", "sha256": "ab" * 32}})))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        E = lambda js, *a: pg.evaluate(js, *a)
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        calls = lambda kind=None: [c for c in E("window.__calls || []") if kind is None or c[0] == kind]
        def narrow(where):
            pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(500)
            sc = E("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ok(sc <= 0, "5. no sideways scroll at 390 (%s): %d" % (where, sc))
            return sc
        wide = lambda: (pg.set_viewport_size({"width": 1440, "height": 1100}), pg.wait_for_timeout(400))
        def shot(name, sel):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True)
            E("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(300)
            pg.screenshot(path=os.path.join(SHOTS, name), full_page=False)
        G1 = "07AABCD1234E1Z"; G1 += E("(g) => gstinCheckChar(g)", G1 + "0")
        mine = {"signed_up": "2026-12-21T05:00:00Z", "firm_set_up": "2026-12-21T05:00:40Z", "tally_answering": "2026-12-21T05:02:15Z", "company_linked": None, "days_read": None, "health_opened": None}

        print("== 4. Getting started (no client yet)")
        E(SV.SETUP, [[SV.dev(opened=(DEMO,))], cos(), {}, {}]); E(STUB, mine)
        E("() => { S.firm.firmName = 'Garg Shekhar & Co'; S.firm.firmAddress = '12 Civil Lines\\nDelhi'; S.firm.startHide = false; try { localStorage.removeItem('fincom:healthSeen:f-1'); } catch (e) {} }")
        E("() => navHome('today')"); pg.wait_for_timeout(1800)
        # (the company is open in this login's own Tally: the Tally page's rule, lib/tallySimple.js ownOpen, said here)
        E("() => { if (window.FCOwn) window.FCOwn.open = () => ({theirs: () => false, elsewhere: () => false}); render(); }"); pg.wait_for_timeout(600)
        ok(pg.locator("[data-getting-started]").count() == 1 and pg.locator("[data-first-home]").count() == 0, "4. a firm with no client: Getting started in place of the welcome")
        ok(txt("[data-gs-n]") == "2 of 4 done", "4. 2 of 4 done (%s)" % txt("[data-gs-n]"))
        st = {s: pg.locator('[data-gs-step="%s"]' % s).get_attribute("data-gs-state") for s in ("firm", "bridge", "linked", "health")}
        ok(st == {"firm": "done", "bridge": "done", "linked": "now", "health": "later"}, "4. the steps tick from real state (%s)" % st)
        ok(txt('[data-gs-step="firm"] [data-gs-when]') == "Done · 0:40" and txt('[data-gs-step="bridge"] [data-gs-when]') == "Done · 2:15", "4. done times from sign-up (%s / %s)" % (txt('[data-gs-step="firm"] [data-gs-when]'), txt('[data-gs-step="bridge"] [data-gs-when]')))
        ok("We found 1 company open in Tally" in txt('[data-gs-step="linked"]') and txt('[data-gs-go="linked"]') == "Choose company" and pg.locator("[data-gs-go]").count() == 1, "4. step 3 current, its one button (%s)" % txt('[data-gs-step="linked"]'))
        ok("After step 3" in txt('[data-gs-step="health"]'), "4. step 4: After step 3")
        ok(any(c[0] == "ttfv_mark" and c[1] == {"p_step": "firm_set_up"} for c in calls()), "4. ttfv_mark('firm_set_up') told")
        ok(pg.locator("[data-gs-hide]").count() == 1 and pg.locator("[data-gs-invite]").count() == 1, "4. the owner: Hide this and Invite staff")
        ok("Garg Shekhar" in txt("[data-getting-started]") and not re.search(r"NWS144|anshul", txt("[data-getting-started]")), "4. plain words, no computer names or logins")
        shot("checklist-1.png", "[data-getting-started]")
        narrow("Getting started"); shot("checklist-phone.png", "[data-getting-started]"); wide()
        pg.click("[data-gs-invite]"); pg.wait_for_timeout(600)
        ok(E("() => S.homeTab === 'rules' && S.settingsTab === 'account'"), "4. Invite staff -> Settings > People")
        E("() => navHome('today')"); pg.wait_for_timeout(800)
        pg.click('[data-gs-go="linked"]'); pg.wait_for_timeout(800)
        ok(E("() => S.homeTab") == "link" and "#/link" in E("() => location.hash"), "4. Choose company -> #/link (%s)" % E("() => location.hash"))

        print("== 1. the health check")
        E("""(g) => { const c = newCompany({name: 'Demo Traders Pvt Ltd', gstin: g}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
            Store.saveCompany(c); window.__ids = {DT: c.id}; }""", G1)
        dt = E("window.__ids.DT")
        E(SV.SETUP, [[SV.dev(opened=(DEMO,))], cos("DT"), {}, {}]); E(STUB, mine)
        E("(c) => openCompany(c)", dt); pg.wait_for_timeout(1500)
        E("() => { S.tab = 'health'; render(); }"); pg.wait_for_timeout(2500)     # (the page's file)

        print("== 0. a large made-up book: FinCom's own TDS check, behind the page in short steps")
        E("""(cid) => { const co = S.companies[cid], V = [], pad = (n) => String(n).padStart(2, '0');
          for (let i = 0; i < 20000; i++) { const m = 4 + (i % 9), d = 1 + (i % 28), sup = 'SUPPLIER ' + (i % 150), led = (i % 3 ? 'MISC EXP ' : 'CONTRACT LABOUR ') + (i % 150), a = 1000 + (i % 97) * 50;
            V.push({id: 'v' + i, date: '2026' + pad(m) + pad(d), type: 'Purchase', no: 'P' + i, party: sup, ent: [{l: sup, a: a}, {l: led, a: -a}]}); }
          S.books = {cid, vouchers: V, meta: {gstins: [co.gstin]}, portalFiled: {}, twoBs: {}};
          window.__byl = 0; const orig = TDSWatch.byLedger; if (!orig.__counted) { TDSWatch.byLedger = function () { window.__byl++; return orig.apply(this, arguments); }; TDSWatch.byLedger.__counted = true; }
          window.__long = []; try { const o = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))); o.observe({type: 'longtask'}); window.__obs = o; } catch (e) {}
          window.__t0 = performance.now(); S.tab = 'dash'; render(); S.tab = 'health'; render(); }""", dt)
        for _ in range(120):
            pg.wait_for_timeout(250)
            if E("() => !!document.querySelector('[data-hc-tile=\"tds\"]') && !document.querySelector('[data-hc-tile=\"tds\"] .fig-wait')"): break
        took = E("() => Math.round(performance.now() - window.__t0)"); longs = E("() => window.__long.slice()"); byl = E("() => window.__byl")
        print("  (20,000 entries, 300 ledgers: worked out in %d ms; long tasks over 50 ms: %s)" % (took, longs))
        ok(byl == 1, "0. TDSWatch's ledger rules (byLedger) built once for the run, not once an entry (%d)" % byl)
        ok(txt('[data-hc-tile="tds"]').startswith("TDS to check") and "Counting" not in txt('[data-hc-tile="tds"]'), "0. the TDS figure came (%s)" % txt('[data-hc-tile="tds"]'))
        ok(not [x for x in longs if x > 120], "0. no task held the page over 120 ms while it was worked out (%s)" % longs)
        E(FIGS, [dt, True, True, False]); E("() => { window.__calls = []; S.tab = 'dash'; render(); }"); pg.wait_for_timeout(300)
        E("() => { S.tab = 'health'; render(); }"); pg.wait_for_timeout(1500)
        ok(pg.locator("[data-health]").count() == 1 and "#/c/" in E("() => location.hash") and E("() => location.hash").endswith("/health"), "1. #/c/<client>/health (%s)" % E("() => location.hash"))
        ok(txt("[data-hc-need]") == "5 things need you", "1. 5 things need you (%s)" % txt("[data-hc-need]"))
        rows = [pg.locator("[data-hc-row]").nth(i).get_attribute("data-hc-row") for i in range(pg.locator("[data-hc-row]").count())]
        ok(rows == ["gst-0", "itc", "bank", "tds", "suspense"], "1. most urgent first (%s)" % rows)
        ok("GSTR-3B for Nov-2026 is not filed" in txt('[data-hc-row="gst-0"]') and "Was due 20-Dec" in txt('[data-hc-row="gst-0"]') and txt('[data-hc-go="gst-0"]') == "Review GSTR-3B", "1. GST row (%s)" % txt('[data-hc-row="gst-0"]'))
        ok("₹2,41,380 of input credit is in 2B but not in the books" in txt('[data-hc-row="itc"]') and "17 supplier bills" in txt('[data-hc-row="itc"]') and txt('[data-hc-go="itc"]') == "See the 17 bills", "1. 2B row (%s)" % txt('[data-hc-row="itc"]'))
        ok("38 bank lines are not in Tally" in txt('[data-hc-row="bank"]') and "29 already have a ledger" in txt('[data-hc-row="bank"]'), "1. bank row (%s)" % txt('[data-hc-row="bank"]'))
        ok("TDS may be missing for 4 parties" in txt('[data-hc-row="tds"]') and "₹3,10,000" in txt('[data-hc-row="tds"]'), "1. TDS row (%s)" % txt('[data-hc-row="tds"]'))
        ok("₹86,500 is sitting in Suspense" in txt('[data-hc-row="suspense"]') and txt('[data-hc-go="suspense"]') == "Clear Suspense", "1. Suspense row")
        tiles = {k: txt('[data-hc-tile="%s"]' % k) for k in ("gst", "itc", "bank", "tds")}
        ok("1 not filed" in tiles["gst"] and "₹2,41,380" in tiles["itc"] and "38" in tiles["bank"] and "4 parties" in tiles["tds"], "1. the tiles (%s)" % tiles)
        ok(pg.locator("[data-hc-good]").count() == 0, "1. nothing all good here")
        ok("Books from 1-Apr-2026 to 19-Dec-2026" in txt("[data-hc-sub]") and "still being read" not in txt("[data-hc-sub]"), "1. the period the books cover (%s)" % txt("[data-hc-sub]"))
        n0 = E("() => Object.assign({}, window.__n)")
        E("() => { for (let i = 0; i < 50; i++) render(); }"); pg.wait_for_timeout(800)
        n1 = E("() => Object.assign({}, window.__n)")
        ok(n0 == n1 == {"due": 1, "tds": 1}, "1. render() 50 times: the calculations not run again (%s -> %s)" % (n0, n1))
        ok(any(c[0] == "ttfv_mark" and c[1] == {"p_step": "health_opened"} for c in calls()) or E("() => !!localStorage.getItem('fincom:healthSeen:f-1')"), "1. health_opened told (and kept for Getting started)")
        ok(not re.search(r"NWS144|anshul", txt("[data-health]")), "1. no computer names or logins")
        shot("health-1.png", "[data-health]")
        narrow("health check"); wide()
        pg.click('[data-hc-go="bank"]'); pg.wait_for_timeout(800)
        ok(E("() => S.tab") == "bank", "1. Review bank lines -> Bank (%s)" % E("() => S.tab"))

        print("== 2. not checked yet")
        E(FIGS, [dt, False, False, False]); E("() => { S.tab = 'health'; render(); }"); pg.wait_for_timeout(1500)
        g = txt('[data-hc-row="gst-unchecked"]'); b = txt('[data-hc-row="bank-unchecked"]')
        ok("GST returns: not checked yet" in g and "Connect the GST portal" in g and txt('[data-hc-go="gst-unchecked"]') == "Connect GST portal", "2. GST: not checked yet, connect the portal (%s)" % g)
        ok("Bank lines not posted: not checked yet" in b and txt('[data-hc-go="bank-unchecked"]') == "Upload statement", "2. bank: not checked yet, upload a statement (%s)" % b)
        ok(txt('[data-hc-tile="gst"]') == "GST returns Not checked yet" and "Not checked yet" in txt('[data-hc-tile="bank"]') and not re.search(r"\b0\b", txt('[data-hc-tile="bank"]')), "2. tiles say Not checked yet, never 0 (%s | %s)" % (txt('[data-hc-tile="gst"]'), txt('[data-hc-tile="bank"]')))
        rows = [pg.locator("[data-hc-row]").nth(i).get_attribute("data-hc-row") for i in range(pg.locator("[data-hc-row]").count())]
        ok(rows[-2:] == ["gst-unchecked", "bank-unchecked"] and txt("[data-hc-need]") == "3 things need you", "2. the not-checked rows after what needs you, not counted (%s, %s)" % (rows, txt("[data-hc-need]")))

        print("== 2b. the first week read only (the auto-open after a link)")
        E(FIGS, [dt, True, True, True]); E("() => { S.tab = 'health'; render(); }"); pg.wait_for_timeout(1500)
        rows = [pg.locator("[data-hc-row]").nth(i).get_attribute("data-hc-row") for i in range(pg.locator("[data-hc-row]").count())]
        ok("Books from 14-Dec-2026 to 19-Dec-2026 (the year is still being read)" in txt("[data-hc-sub]"), "2b. the subtitle says the part read (%s)" % txt("[data-hc-sub]"))
        ok(rows == ["gst-0", "bank", "tds", "itc-rest", "suspense-unchecked"], "2b. GST and bank as ever; TDS on the week; 2B months not held and Suspense not checked (%s)" % rows)
        ok("in the books read so far (14-Dec-2026 to 19-Dec-2026)" in txt('[data-hc-row="tds"]') and "17 bills not checked yet" in txt('[data-hc-row="itc-rest"]'), "2b. the words say so (%s)" % txt('[data-hc-row="itc-rest"]'))
        ok(pg.locator("[data-hc-good]").count() == 0 and txt('[data-hc-tile="itc"]') == "Input credit in 2B, not in books Not checked yet", "2b. no All good, no ₹0 (%s)" % txt('[data-hc-tile="itc"]'))
        E("(c) => { S.bank = {cid: c, loading: true, failed: 'the browser storage did not answer', stmts: [], rows: []}; render(); }", dt); pg.wait_for_timeout(500)
        ok("could not be read" in txt('[data-hc-row="bank-unchecked"]') and txt('[data-hc-go="bank-unchecked"]') == "Try again", "2b. a statement that failed to read: Try again, not Counting forever (%s)" % txt('[data-hc-row="bank-unchecked"]'))

        E("() => { window.__keyOf = DueList.keyOf; DueList.keyOf = () => { throw new Error('made-up failure'); }; render(); }"); pg.wait_for_timeout(600)
        ok("could not be worked out just now" in txt("[data-hc-failed]") and pg.locator("[data-hc-retry]").count() == 1, "2b. the run failed: plain words and Try again, not Checking forever (%s)" % txt("[data-hc-failed]"))
        E("() => { DueList.keyOf = window.__keyOf; }"); pg.click("[data-hc-retry]"); pg.wait_for_timeout(1500)
        ok(pg.locator("[data-hc-failed]").count() == 0 and pg.locator("[data-hc-row]").count() > 0, "2b. Try again: the health check again")

        print("== 3. how it opens")
        E("() => { S.tab = 'dash'; render(); }"); pg.wait_for_timeout(1200)
        ok(pg.locator("[data-dash-health]").count() == 1, "3. the client's Overview: See the health check")
        if pg.locator("[data-dash-health]").count():
            pg.click("[data-dash-health]"); pg.wait_for_timeout(800)
            ok(E("() => S.tab") == "health", "3. ... opens it")
        E("() => navHome('link')"); pg.wait_for_timeout(1500)
        E("(c) => window.dispatchEvent(new CustomEvent('fincom:first-week', {detail: {client: c, book: 'bk-demo', doneAt: '2026-12-21T05:09:00Z'}}))", dt); pg.wait_for_timeout(1500)
        ok(E("() => S.view === 'company' && S.tab === 'health'") and E("() => S.coId") == dt, "3. on #/link: the health check opens by itself on fincom:first-week")
        E("() => navHome('today')"); pg.wait_for_timeout(800)
        E("(c) => window.dispatchEvent(new CustomEvent('fincom:first-week', {detail: {client: c, book: 'bk-demo', doneAt: '2026-12-21T05:09:00Z'}}))", dt); pg.wait_for_timeout(600)
        t = txt("#toast")
        ok("The last 7 days of Demo Traders Pvt Ltd are in." in t and "See the health check" in t and E("() => S.view") == "home", "3. elsewhere: a message with See the health check, the page left as it is (%s)" % t)
        btn = pg.locator("#toast button", has_text="See the health check")
        if btn.count():
            btn.first.click(); pg.wait_for_timeout(1200)
            ok(E("() => S.tab === 'health' && S.coId") == dt, "3. ... which opens it")

        print("== 4. Getting started: linked, then seen")
        E("() => { try { localStorage.removeItem('fincom:healthSeen:f-1'); } catch (e) {} navHome('today'); }"); pg.wait_for_timeout(1500)
        ok(txt("[data-gs-n]") == "3 of 4 done" and pg.locator('[data-gs-step="health"]').get_attribute("data-gs-state") == "now" and txt('[data-gs-go="health"]') == "See health check", "4. a company linked: 3 of 4, See health check (%s)" % txt("[data-gs-n]"))
        ok("Demo Traders Pvt Ltd is linked." in txt('[data-gs-step="linked"]'), "4. the linked step names the client")
        pg.click('[data-gs-go="health"]'); pg.wait_for_timeout(1500)
        ok(E("() => S.tab === 'health' && S.coId") == dt, "4. See health check -> the health check")
        E("() => navHome('today')"); pg.wait_for_timeout(1200)
        ok(pg.locator("[data-getting-started]").count() == 0 and pg.locator("[data-first-home]").count() == 0, "4. all 4 done: gone")
        E("() => { localStorage.removeItem('fincom:healthSeen:f-1'); render(); }"); pg.wait_for_timeout(600)
        ok(pg.locator("[data-getting-started]").count() == 1, "4. (3 of 4 again)")
        E("() => { S.account.me.role = 'staff'; render(); }"); pg.wait_for_timeout(400)
        ok(pg.locator("[data-gs-hide]").count() == 0 and pg.locator("[data-gs-invite]").count() == 0, "4. staff: no Hide this, no Invite staff")
        E("() => { S.account.me.role = 'owner'; render(); }"); pg.wait_for_timeout(400)
        pg.click("[data-gs-hide]"); pg.wait_for_timeout(500)
        ok(pg.locator("[data-getting-started]").count() == 0 and E("() => S.firm.startHide") is True, "4. Hide this: hidden, kept in the firm's record")
        E("() => { S.firm.startHide = false; Cloud.on = () => false; Object.values(S.companies).forEach((c) => { c.deleted = true; }); navHome('today'); }"); pg.wait_for_timeout(1000)
        ok(pg.locator("[data-first-home]").count() == 1 and pg.locator("[data-getting-started]").count() == 0, "4. offline: the welcome as before")
        ok(not errors, "no page errors (%s)" % errors[:3])
        br.close()
    srv.shutdown()
    print("\n%d failed" % len(fails) if fails else "\nall passed")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
