"""python3 shots_mobile.py OUTDIR - the phone app's screenshots (next-mobile), also usable in the App Store and Google Play:
iPhone size (390 x 844 at 3x = 1170 x 2532), made-up data only. Writes OUTDIR/mobile-1-sign-in.png, mobile-2-today.png,
mobile-3-bill-upload.png (with Take photo), mobile-4-fix-and-post.png, and fails if a page scrolls sideways or has errors.
The made-up client and the posting run are run_fix_post_ui.py's (read from its source; importing it would run it).
Run on the React build (app/dist-test, or TDSDESK_SITE)."""
import os, re, sys, threading, functools, http.server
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
    ctx.close(); br.close()
srv.shutdown()
ok(not errors, "no page errors %s" % errors[:2])
print("all passed" if not fails else "%d failed" % len(fails)); sys.exit(1 if fails else 0)
