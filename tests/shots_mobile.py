"""python3 shots_mobile.py OUTDIR - the phone app's screenshots (next-mobile), also usable in the App Store and Google Play:
iPhone size (390 x 844 at 3x = 1170 x 2532), made-up data only. Writes OUTDIR/mobile-1-sign-in.png, mobile-2-today.png,
mobile-3-bill-upload.png (with Take photo), mobile-4-fix-and-post.png, mobile-5-reports.png (made-up books:
run_reports_pack_ui.py's company), mobile-6-ask.png (Ask FinCom's panel, the firm's assistant taken as switched on), and fails if a page scrolls sideways or has errors.
The made-up client and the posting run are run_fix_post_ui.py's (read from its source; importing it would run it).
Run on the React build (app/dist-test, or TDSDESK_SITE)."""
import os, re, sys, json, subprocess, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
T = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1] if len(sys.argv) > 1 else "/tmp/shots-mobile"; os.makedirs(OUT, exist_ok=True)
src = open(os.path.join(T, "run_fix_post_ui.py")).read()
SETUP = re.search(r'SETUP = r"""(.*?)"""', open(os.path.join(T, "run_not_through_tabs.py")).read(), re.S).group(1)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(T, "..", "app", "dist-test")); PORT = int(os.environ.get("SHOTS_PORT", 8392))
# SHOTS_VIEW: 390x844 (default), 440x956 for App Store's 6.9-inch set, 390x780 for Google Play (2:1 at most)
VW, VH = [int(x) for x in os.environ.get("SHOTS_VIEW", "390x844").split("x")]
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
errors, fails = [], []
# run_fix_post_ui's ANSWER, ML, boot and run, at 3x
exec(src[src.index("# the run's answers"):src.index("POP = ")].replace("device_scale_factor=2", "device_scale_factor=3"))
POP = "#app [data-fp-pop]"
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def shot(pg, name):
    pg.evaluate("() => { if (typeof toastHide === 'function') toastHide(); }"); pg.wait_for_timeout(300)
    ok(pg.evaluate("() => document.scrollingElement.scrollWidth <= window.innerWidth + 1"), name + ": no sideways scroll")
    pg.screenshot(path=os.path.join(OUT, name)); print("  wrote", os.path.join(OUT, name))

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": VW, "height": VH}, device_scale_factor=3, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    # as inside the app (src/native.jsx): a stand-in window.Capacitor, so the sign-in page is the app's (email only)
    pg.add_init_script("window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} };")
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(3000)
    ok(pg.locator("[data-oauth]").count() == 0, "sign-in in the app: email only (no Google button)")
    shot(pg, "mobile-1-sign-in.png"); ctx.close()
    ctx, pg = boot(br, VW, VH)
    pg.evaluate("() => { S.companies[S.coId].name = 'Contour Demo Pvt Ltd'; navHome('today'); }"); pg.wait_for_timeout(1500)
    shot(pg, "mobile-2-today.png")
    pg.evaluate("() => { S.view = 'company'; S.tab = 'invoices'; goStep('collect', 'bills'); }"); pg.wait_for_timeout(1800)
    ok(pg.locator("#app button:has-text('Take photo')").count() == 1, "bill upload: the Take photo button")
    shot(pg, "mobile-3-bill-upload.png")
    pg.evaluate("() => { S.view = 'company'; goClient('bank'); }"); pg.wait_for_timeout(1500)
    run(pg, {"1": ["refused", ML], "3": ["needs_review", ML], "10": ["in_tally", ""]})
    ok(pg.locator(POP).count() == 1, "the Fix and post pop-up is open")
    shot(pg, "mobile-4-fix-and-post.png")
    ctx.close()
    # Reports, on made-up books (run_reports_pack_ui.py's), as inside the app: its bar (Today · Upload · Reports · Ask · More)
    rsrc = open(os.path.join(T, "run_reports_pack_ui.py")).read()
    RSETUP = re.search(r'SETUP = """(.*?)"""', rsrc, re.S).group(1)
    BOOKS = json.loads(subprocess.check_output(["node", os.path.join(T, "fixtures", "fin-statements", "reports_books.js")]))
    ctx = br.new_context(viewport={"width": VW, "height": VH}, device_scale_factor=3, is_mobile=True, has_touch=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script("Object.defineProperty(window, 'Capacitor', {value: { isNativePlatform: () => true, getPlatform: () => 'ios', Plugins: {} }, writable: false});")
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.evaluate(RSETUP, BOOKS); pg.wait_for_timeout(1200)
    # the firm's assistant taken as on (made-up; ASST.on() reads the firm's setting) and the firm signed in
    pg.evaluate("() => { Cloud.on = () => true; ASST.on = () => true; render(); }"); pg.wait_for_timeout(500)
    bar = pg.evaluate("() => Array.from(document.querySelectorAll('[data-bar]')).filter(e => e.offsetParent).map(e => e.textContent.trim())")
    want = ["Today", "Upload", "Reports", "Ask FinCom", "More"]
    ok(len(bar) == 5 and all(b.startswith(w) for b, w in zip(bar, want)), "the app's bar: Today, Upload, Reports, Ask FinCom, More (%s)" % bar)
    pg.click("[data-bar]:has-text('Reports')"); pg.wait_for_timeout(2500)
    ok("Reports" in pg.inner_text("header.top"), "Reports opens the client's reports")
    if pg.locator("#app :text('Show 2025-26')").count(): pg.click("#app :text('Show 2025-26')"); pg.wait_for_timeout(1500)
    shot(pg, "mobile-5-reports.png")
    # one report open: its table scrolls inside its own box, never the page (shot() checks the page)
    pg.click("#app :text('Profit and loss, month by month')"); pg.wait_for_timeout(2500)
    shot(pg, "mobile-5b-report-pl.png")
    pg.click("[data-bar]:has-text('Ask FinCom')"); pg.wait_for_timeout(2500)
    ok(pg.locator("[data-asst-panel]").count() == 1, "Ask FinCom opens the assistant's panel")
    shot(pg, "mobile-6-ask.png")
    pg.evaluate("() => { ASST.on = () => false; render(); }"); pg.wait_for_timeout(500)
    ok(pg.locator("[data-bar]:has-text('Ask FinCom')").count() == 0, "with the assistant switched off for the firm, no Ask FinCom in the bar")
    ctx.close(); br.close()
srv.shutdown()
ok(not errors, "no page errors %s" % errors[:2])
print("all passed" if not fails else "%d failed" % len(fails)); sys.exit(1 if fails else 0)
