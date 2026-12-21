"""python3 run_native_noop.py - the phone app's native part (app/src/native.jsx, app/src/native/app.js; next-mobile) does
nothing in a browser: its file (the Capacitor plugins) is never fetched, no class or cover is put on the page, window.open
and a click on the camera's input are as before, and Settings > Firm account has no app-lock box. Then the same page with
a stand-in window.Capacitor (isNativePlatform: true) does fetch it and marks the page. Made-up data only.
Run on the React build (app/dist-test, or TDSDESK_SITE)."""
import os, sys, glob, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test")); PORT = int(os.environ.get("NATIVE_PORT") or 8391)
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=SITE); H.log_message = lambda *a: None
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
# the native file: the chunk that carries Capacitor's own banner
native = [os.path.basename(f) for f in glob.glob(os.path.join(SITE, "assets", "*.js")) if b"Capacitor: https://capacitorjs.com/" in open(f, "rb").read()[:600]]
ok(len(native) == 1, "the native part is one file of its own (%s)" % native)
first = [f for f in glob.glob(os.path.join(SITE, "assets", "index-*.js")) if b"ShareIn" in open(f, "rb").read()]
ok(not first, "none of it in the first file")
WAIT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
with sync_playwright() as p:
    br = p.chromium.launch()
    for fake in [False, True]:
        pg = br.new_page(viewport={"width": 390, "height": 844}); got, errs = [], []
        pg.on("request", lambda q: got.append(q.url)); pg.on("pageerror", lambda e: errs.append(str(e)))
        if fake: pg.add_init_script("window.Capacitor = { isNativePlatform: () => true, getPlatform: () => 'android', Plugins: {} };")
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(WAIT); pg.wait_for_timeout(1500)
        fetched = any(native and native[0] in u for u in got)
        if not fake:
            ok(not fetched, "browser: the native file is not fetched")
            st = pg.evaluate("""() => { const ev = new MouseEvent('click', {cancelable: true, bubbles: true}); const c = document.getElementById('camIn');
              c.addEventListener('click', (e) => e.preventDefault(), {once: true});   // no file picker in the test
              const before = []; document.addEventListener('click', (e) => before.push(e.defaultPrevented), {capture: true, once: true}); c.dispatchEvent(ev);
              return {native: document.documentElement.classList.contains('is-native'), covers: document.querySelectorAll('[data-native-cover]').length,
                open: /\\[native code\\]/.test(String(window.open)), camFirst: before[0] }; }""")
            ok(not st["native"] and st["covers"] == 0, "browser: no is-native class, no cover")
            ok(st["open"], "browser: window.open is the browser's own")
            ok(st["camFirst"] is False, "browser: a click on the camera's input is not taken by the app's part")
            pg.evaluate("() => { goSettings(null); }"); pg.wait_for_timeout(1500)
            ok(pg.locator("[data-app-lock]").count() == 0, "browser: no app-lock box in Settings")
            ok(not errs, "browser: no page errors %s" % errs[:2])
        else:
            ok(fetched, "inside the app (stand-in Capacitor): the native file is fetched")
            ok(pg.evaluate("() => document.documentElement.classList.contains('is-native')"), "inside the app: the page is marked is-native")
        pg.close()
    br.close()
srv.shutdown()
print("all passed" if not fails else "%d failed" % len(fails)); sys.exit(1 if fails else 0)
