"""python3 run_autolink_ui.py - "We found these companies open in Tally" (next-autolink; the owner's plan "A new CA firm sees
value in 10 minutes", step 2; the approved design Link.dc.html, board 2). Stub cloud as run_tally_suvit.py; made-up firm,
clients and companies only.
  1. #/link and the Tally page of a firm with no client linked: each company open in Tally that no client has, with its
     GSTIN and what the beat says it holds, and "Matches client “Demo Traders” in FinCom" (the same GSTIN) or "New client:
     FinCom creates it for you"; one Use button for the one chosen; nothing linked by drawing it. A firm with a client
     linked: not on the Tally page. A viewer: nothing.
  2. "Company not listed?": the existing words for opening the company in TallyPrime (NO_CO, NO_CO_HELP) and Check again.
  3. Use <company> that matches: tally_company_link once to that client, no second client, the ledgers' first sync asked.
     Use <a new one>: the client made with Tally's name and GSTIN, linked once.
  4. After the press: "Reading <company>" with the cloud's words: the ledger list, then "last 7 days: 3 of 7 days read",
     then "Last 7 days done · year 38%" (tally_first_week, tally_fetch_summary); the moment it is done ONE event
     fincom:first-week {client, book, doneAt} and S.firstWeek[client] (not again on the next read).
  5. No sideways scroll at 390; --shots DIR: autolink-1.png (choose) and autolink-2.png (reading), device scale 2.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_autolink_ui.py [--shots DIR]"""
import json, os, re, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import run_tally_suvit as SV
SITE = SV.SITE
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else ""
PORT = int(os.environ.get("STAB_PORT") or 8387)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
DEMO, SAMPLE = "Demo Traders Pvt Ltd", "Sample Exports LLP"
D1 = SV.D1
def cos(demo=None, sample=None, g1="", g2=""):
    r = lambda c, cl, g: {"company": c, "client_id": cl, "device_id": D1, "gstin": g, "last_seen": "ago:1", "linked_at": "ago:5" if cl else None, "linked_by": "u-1" if cl else None}
    return [r(DEMO, demo, g1), r(SAMPLE, sample, g2)]
def dev():
    d = SV.dev(opened=(DEMO, SAMPLE))
    d["info"]["beat"]["companies"] = [{"name": DEMO, "guid": "g-demo", "altvchid": 4800, "altmstid": 310}, {"name": SAMPLE, "guid": "g-sample", "altvchid": 1200, "altmstid": 95}]
    return d
# the cloud's answers for the read after the link (tally_fetch_summary, tally_first_week), set from the test
STUB = """() => { const base = TCloud.rpc;
  TCloud.rpc = async (fn, a) => {
    if (fn === 'tally_fetch_summary') { window.__calls.push([fn, a]); return {ok: true, books: (window.__sum || []).map((b) => Object.assign({}, b, {client: b.client === '$' ? window.__linked : b.client}))}; }
    if (fn === 'tally_first_week') { window.__calls.push([fn, a]); return window.__week || {ok: true, period: false, done: false}; }
    return base(fn, a); };
  if (!window.__evOn) { window.__evOn = true; window.__ev = []; window.addEventListener('fincom:first-week', (e) => window.__ev.push(e.detail)); } }"""

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(SV.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 980}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.5.40", "url": "https://x/s.exe", "sha256": "ab" * 32}})))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        E = lambda js, *a: pg.evaluate(js, *a)
        G1 = "07AABCD1234E1Z"; G1 += E("(g) => gstinCheckChar(g)", G1 + "0")
        G2 = "27AAKFS5678G1Z"; G2 += E("(g) => gstinCheckChar(g)", G2 + "0")
        E("""(g) => { const c = newCompany({name: 'Demo Traders', gstin: g}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
            Store.saveCompany(c); window.__ids = {DT: c.id}; }""", G1)
        dt = E("window.__ids.DT")
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        calls = lambda kind=None: [c for c in E("window.__calls || []") if kind is None or c[0] == kind]
        live = lambda: E("() => Object.values(S.companies).filter((c) => !c.deleted).map((c) => [c.id, c.name, c.gstin || ''])")
        def scene(cs, where="link", role="owner"):
            E(SV.SETUP, [[dev()], cs, {}, {}]); E(STUB); E("(r) => { S.account.me.role = r; }", role)
            E("(w) => { navHome(w); }", where); pg.wait_for_timeout(1500)
            E("() => render()"); pg.wait_for_timeout(400)   # (the stub's beats come in at once: one drawing after, as TLight's refresh does)
        def narrow(where):
            pg.set_viewport_size({"width": 390, "height": 844}); pg.wait_for_timeout(400)
            sc = E("() => document.documentElement.scrollWidth - document.documentElement.clientWidth")
            ok(sc <= 0, "5. no sideways scroll at 390 (%s): %d" % (where, sc))
            pg.set_viewport_size({"width": 1440, "height": 980}); pg.wait_for_timeout(300)
        def shot(name):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True)
            pg.locator("[data-autolink]").first.scroll_into_view_if_needed(); pg.wait_for_timeout(300)
            pg.screenshot(path=os.path.join(SHOTS, name))

        print("== 1. the companies open in Tally, none linked")
        scene(cos(g1=G1, g2=G2))
        try: pg.wait_for_selector("[data-alk-co]", timeout=8000)
        except Exception: pass
        if os.environ.get("DBG"): print(E("() => [S.homeTab, document.querySelector('main') ? document.querySelector('main').innerText.slice(0, 300) : '', location.hash]"))
        ok(pg.locator("[data-autolink]").count() == 1 and "We found these companies open in Tally" in txt("[data-autolink]"), "1. #/link: the board")
        rows = [pg.locator("[data-alk-co]").nth(i).get_attribute("data-alk-co") for i in range(pg.locator("[data-alk-co]").count())]
        ok(sorted(rows) == sorted([DEMO, SAMPLE]), "1. both companies open in Tally (%s)" % rows)
        demo = txt('[data-alk-co="%s"]' % DEMO); sample = txt('[data-alk-co="%s"]' % SAMPLE)
        ok("GSTIN " + G1 in demo and "4,800 entries" in demo and "Matches client “Demo Traders” in FinCom" in demo, "1. Demo Traders: GSTIN, what it holds, matches the client by GSTIN (%s)" % demo)
        ok("GSTIN " + G2 in sample and "New client: FinCom creates it for you" in sample, "1. Sample Exports: a new client (%s)" % sample)
        ok(pg.locator("[data-alk-use]").count() == 1, "1. one Use button (%s)" % txt("[data-alk-use]"))
        ok(calls("tally_company_link") == [], "1. nothing linked by drawing it")
        narrow("#/link")
        shot("autolink-1.png")
        E("() => { navHome('tally'); }"); pg.wait_for_timeout(1500)
        ok(pg.locator("[data-autolink]").count() == 1, "1. the Tally page of a firm with no client linked: the board at its top")
        scene(cos(demo="DT", g1=G1, g2=G2), where="tally")
        ok(pg.locator("[data-autolink]").count() == 0, "1. a firm with a client linked: not on the Tally page")
        scene(cos(g1=G1, g2=G2), role="viewer")
        ok(pg.locator("[data-autolink]").count() == 0, "1. a viewer: nothing")

        print("== 2. Company not listed?")
        scene(cos(g1=G1, g2=G2))
        pg.click("[data-alk-help]"); pg.wait_for_timeout(300)
        h = txt("[data-alk-help-open]")
        ok("Open your company in TallyPrime" in h and "Alt+F3" in h and pg.locator("[data-alk-check]").count() == 1, "2. the words for opening the company, and Check again (%s)" % h[:120])

        print("== 3. Use <company>")
        E("() => { window.__calls = []; }")
        pg.click('[data-alk-co="%s"] input' % SAMPLE); pg.wait_for_timeout(200)
        ok(txt("[data-alk-use]") == "Use " + SAMPLE, "3. the button names the one chosen (%s)" % txt("[data-alk-use]"))
        n0 = len(live())
        pg.click("[data-alk-use]"); pg.wait_for_timeout(2500)
        new = [c for c in live() if c[1].startswith("Sample Exports")]
        ok(len(live()) == n0 + 1 and len(new) == 1 and new[0][2] == G2, "3. a new client made with Tally's name and GSTIN (%s)" % new)
        ok(len(calls("tally_company_link")) == 1 and calls("tally_company_link")[0][1].get("p_company") == SAMPLE and new and calls("tally_company_link")[0][1].get("p_client") == new[0][0], "3. linked once (%s)" % calls("tally_company_link"))
        ok(len(calls("post")) + len(calls("tally_want_update")) >= 1, "3. the ledgers' first sync asked (%s)" % [c[0] for c in calls()][:8])
        scene(cos(g1=G1, g2=G2)); E("() => { window.__calls = []; S.autoLink = null; }"); pg.wait_for_timeout(300)
        n0 = len(live())
        pg.click('[data-alk-co="%s"] input' % DEMO); pg.click("[data-alk-use]"); pg.wait_for_timeout(2500)
        ok(len(live()) == n0 and calls("tally_company_link")[:1] == [["tally_company_link", {"p_company": DEMO, "p_client": dt}]], "3. the match: linked to Demo Traders, no second client (%s)" % calls("tally_company_link"))

        print("== 3b. a client of a similar name only")
        E("() => { Object.values(S.companies).forEach((c) => { if (c.name === 'Sample Exports LLP') c.deleted = true; }); }")   # (the one made in 3)
        E("() => { const c = newCompany({name: 'Sample Exports Ltd'}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; Store.saveCompany(c); window.__ids.SE = c.id; }")
        scene(cos(demo="DT", g1=G1, g2=G2)); E("() => { S.autoLink = null; }"); E("() => render()"); pg.wait_for_timeout(500)
        s = txt('[data-alk-co="%s"]' % SAMPLE)
        ok("Looks like client “Sample Exports Ltd”: choose it on the Tally page" in s and pg.locator('[data-alk-co="%s"] input' % SAMPLE).is_disabled() and pg.locator("[data-alk-use]").count() == 0,
           "3b. a similar name only: never a new client in one press; chosen on the Tally page, no Use button (%s)" % s)
        E("(id) => { S.companies[id].deleted = true; }", E("window.__ids.SE"))
        scene(cos(g1=G1, g2=G2)); E("() => { window.__calls = []; S.autoLink = null; }"); E("() => render()"); pg.wait_for_timeout(300)
        pg.click('[data-alk-co="%s"] input' % DEMO); pg.click("[data-alk-use]"); pg.wait_for_timeout(2500)

        print("== 4. the read after the press")
        E("(c) => { window.__linked = c; }", dt)
        ok("Reading " + DEMO in txt("[data-alk-read]") and "ledger list" in txt("[data-alk-words]"), "4. first the ledger list (%s)" % txt("[data-alk-read]"))
        E("""() => { window.__sum = [{book: 'bk-demo', client: '$', state: 'going', counting: false, x: 380, y: 1000}];
                     window.__week = {ok: true, period: true, days: 7, read: 3, skipped: 0, done: false, doneAt: null, ledgersAt: new Date().toISOString()}; tfxRefresh(); }""")
        pg.wait_for_timeout(11500)
        ok("last 7 days: 3 of 7 days read" in txt("[data-alk-words]"), "4. the week as it reads (%s)" % txt("[data-alk-words]"))
        ok(any(c[1] == {"p_book": "bk-demo"} for c in calls("tally_first_week")), "4. tally_first_week asked for the book (%s)" % calls("tally_first_week")[-1:])
        ok(E("window.__ev.length") == 0, "4. no event before the week is in")
        E("() => { window.__week = {ok: true, period: true, days: 7, read: 7, skipped: 0, done: true, doneAt: '2026-12-21T05:01:02Z', ledgersAt: '2026-12-21T05:00:10Z'}; }")
        pg.wait_for_timeout(11500)
        # next-health: the 7 days in while on #/link: the client's health check opens by itself; back to the link page
        ok(E("() => S.view === 'company' && S.tab === 'health'") and E("() => S.coId") == dt, "4. the health check opened by itself (%s)" % E("() => [S.view, S.tab]"))
        E("() => navHome('link')"); pg.wait_for_timeout(1500)
        ok(txt("[data-alk-words]") == "Last 7 days done · year 38%", "4. 'Last 7 days done · year 38%%' (%s)" % txt("[data-alk-words]"))
        ok(txt("[data-alk-health]") == "See the health check", "4. and See the health check on the reading line")
        ev = E("window.__ev")
        ok(ev == [{"client": dt, "book": "bk-demo", "doneAt": "2026-12-21T05:01:02Z", "ledgersAt": "2026-12-21T05:00:10Z"}] and E("(c) => S.firstWeek[c]", dt) == "2026-12-21T05:01:02Z", "4. ONE event fincom:first-week, S.firstWeek set (%s)" % ev)
        E("() => { window.__week = {ok: true, period: true, days: 7, read: 6, skipped: 0, done: false}; }"); pg.wait_for_timeout(500)
        E("() => { window.__sum = [{book: 'bk-demo', client: '$', state: 'going', counting: false, x: 380, y: 1000}]; window.__week = {ok: true, period: true, days: 7, read: 7, done: true, doneAt: '2026-12-21T05:09:00Z'}; }")
        pg.wait_for_timeout(11500)
        ok(len(E("window.__ev")) == 1, "4. not said again on a later read (%s)" % E("window.__ev"))
        n1 = len(calls("tally_first_week")); pg.wait_for_timeout(21000)
        ok(len(calls("tally_first_week")) == n1, "4. once the week is in, tally_first_week is not asked again (%d then %d)" % (n1, len(calls("tally_first_week"))))
        E("() => { window.__week = {ok: true, period: true, days: 7, read: 7, skipped: 0, done: true, doneAt: '2026-12-21T05:01:02Z', ledgersAt: '2026-12-21T05:00:10Z'}; }")
        narrow("reading")
        shot("autolink-2.png")
        ok(not errors, "no page errors (%s)" % errors[:3])
        br.close()
    srv.shutdown()
    print("\n%d failed" % len(fails) if fails else "\nall passed")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
