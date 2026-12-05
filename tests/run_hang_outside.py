"""python3 tests/run_hang_outside.py - FINCOM-APP-STAGING-K "Page blocked" (next-fix-block2s, 04-Dec-2026).

The reports: 42 since 05-Nov, 16 people, all Chrome 156-158 on the shared Windows server, every one a frame of 2,036 ms
or more and most of them 2,036-2,110 ms (none at all between 2,000, the reporter's threshold, and 2,036), whatever was
clicked (the sidebar's client card, its links, Purchase's buttons, typing in Bank), on every build. Work of the page
does not take the same 2.04 s on every page: a constant 2 s wait plus the click's own 36-110 ms does. The app's own
code has no synchronous wait at all (no synchronous request, no Atomics.wait, no busy loop on the clock: grepped). Of the
built files, only third-party ones contain a synchronous xhr.open(..., false): tess-core.js (Tesseract, the OCR engine,
run in its worker) and mediapipe's vision_wasm_internal.js (the call's background effects); neither runs on a sidebar
click; the rest use XMLHttpRequest asynchronously (the Assistant's upload, pdf.js, Sentry). Two shapes in the
reports, both made here by a made-up browser extension (a content script, the page's DOM, its own world) that makes
a synchronous request answered after 2 s:
  - on a change of the page (a MutationObserver): its 2 s runs in the microtasks of the app's own task, so the long
    frame names the app's script (index:TimerHandler:setTimeout, FinComNav.go's timer, or React's click handler) with
    2,04x ms of script: 33 of the 42 reports;
  - on a click (its own listener): the browser names no script (extension scripts are not listed by Long Animation
    Frames), so the 2 s is "other": the report of 03-Dec 18:09 (script_ms 74, other_ms 2,044).
Which software it is cannot be seen from the page. The reporter now says enough to settle it the next time: the
scripts' pauseDuration (pause_ms: a synchronous wait inside a script, a synchronous request or a dialog), the forced
style and layout (layout_ms), the longest script's own time and place (top_ms, pos), how many scripts the frame
listed (scripts), the app's own time in FinComNav.go's callback (own_ms), a verdict (cause: pause, unlisted, script,
render) and what is on the page's <html> and <body> that the app did not put there: only the marks of well-known
extensions, by their fixed entry (foreign: FOREIGN_MARKS in server/_shared/sentry-scrub.js), everything else only a count
(foreign_other: a name can carry a computer's or a Windows login's name; review M1).

Checks (made-up firm, cloud and bridges; a made-up extension):
  A. a 2 s synchronous request by the extension when the page changes, after a click on the sidebar: one "Page blocked"
     with ms >= 1,500, pause_ms >= 1,500, cause pause, own_ms within OWN_MS (default 200: the app's own part), the
     script the app's timer; the extension's made-up attribute (data-zz-helper-on) only as foreign_other 1, its
     well-known-shaped mark (data-lt-installed) as foreign data-lt-;
  B. the same request in the extension's own click listener: cause unlisted, other_ms >= 1,500, scripts 0;
  C. no extension's wait: the same sidebar clicks, every frame within CLICK_MS (default 600, loose on a shared machine;
     30-80 ms here), and no "Page blocked".
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_hang_outside.py"""
import os, sys, json, time, shutil, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import tally_shapes as TS
from sentry_guard import NO_SENTRY_DNS   # never the real Sentry (04-Dec-2026)
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("OUTSIDE_PORT") or 8437)
OWN_MS = int(os.environ.get("OWN_MS") or 200)
CLICK_MS = int(os.environ.get("CLICK_MS") or 600)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def do_GET(self):
        # the extension's local helper: answers after 2 s (a request "at most 2 s")
        if self.path.startswith("/__zz-helper"):
            time.sleep(2.0); self.send_response(200); self.send_header("Access-Control-Allow-Origin", "*"); self.send_header("Content-Length", "2"); self.end_headers(); self.wfile.write(b"no"); return
        return super().do_GET()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
BASE = "http://localhost:%d/" % PORT
LATEST = {"setup": {"version": "2.5.3", "url": "https://x.example/assets/bridge-go/FinComBridge-Setup-2.5.3.exe", "sha256": "ab" * 32}}
READY = "() => typeof S === 'object' && S && S.firm && typeof render === 'function' && !!window.__fincomHangWatch && !!document.querySelector('#side button[data-side]')"
# a made-up extension: marks the page as some do (an attribute on <html>), and in mode "mut" (a change of the page after a
# click) or "click" (its own click listener) makes a synchronous request to its local helper, answered after 2 s
EXT = {"manifest.json": json.dumps({"manifest_version": 3, "name": "zz made-up page helper", "version": "1.0",
                                    "content_scripts": [{"matches": ["<all_urls>"], "js": ["cs.js"], "run_at": "document_start"}]}),
       "cs.js": """document.documentElement.setAttribute('data-zz-helper-on', ''); document.documentElement.setAttribute('data-lt-installed', 'true');
let armed = 0; const mode = () => { try { return sessionStorage.getItem('zz-mode') || ''; } catch (e) { return ''; } };
const ask = () => { try { const x = new XMLHttpRequest(); x.open('GET', location.origin + '/__zz-helper?' + Date.now(), false); x.send(); } catch (e) {} };
document.addEventListener('click', (ev) => { if (!ev.isTrusted) return; if (mode() === 'click') ask(); else if (mode() === 'mut') setTimeout(() => { armed = 1; }, 0); }, true);
new MutationObserver(() => { if (armed && mode() === 'mut') { armed = 0; ask(); } }).observe(document, {subtree: true, childList: true, attributes: true});"""}
LOAF = """() => { window.__lf = []; if (window.__lfo) return; window.__lfo = new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push({d: Math.round(e.duration), s: (e.scripts || []).map((x) => [Math.round(x.duration), x.invoker || '', x.sourceFunctionName || '']).slice(0, 3)})));
  window.__lfo.observe({type: 'long-animation-frame'}); }"""
tmp = tempfile.mkdtemp(prefix="hang-outside-"); ext = os.path.join(tmp, "ext"); os.makedirs(ext)
for k, v in EXT.items():
    with open(os.path.join(ext, k), "w") as f: f.write(v)
def tags(body):
    for line in body.split("\n"):
        try: o = json.loads(line)
        except Exception: continue
        if isinstance(o, dict) and isinstance(o.get("tags"), dict) and o["tags"].get("kind") == "hang": return o["tags"]
    return None
try:
    with sync_playwright() as p:
        ctx = p.chromium.launch_persistent_context(os.path.join(tmp, "profile"), channel="chromium", headless=True, viewport={"width": 1440, "height": 900}, service_workers="block",
                                                   args=["--disable-extensions-except=" + ext, "--load-extension=" + ext, NO_SENTRY_DNS])
        fx = TS.make(); cloud = TS.FakeCloud(fx); loop = []; sent = []
        ctx.add_init_script("(() => { window.__fincomSentryForce = true; })()"); ctx.add_init_script(TS.signin_script(fx))
        ctx.route("https://*.supabase.co/**", cloud.route)
        ctx.route("https://sentry-test.fincom.invalid/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}", headers={"Access-Control-Allow-Origin": "*"})))
        ctx.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        ctx.route("http://127.0.0.1:*/**", TS.bridges("own253", loop))
        def page(mode):
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
            pg.goto(BASE + "#/today", wait_until="domcontentloaded", timeout=120000)
            try: pg.wait_for_function(READY, timeout=90000)
            except Exception: print("      not ready:", pg.evaluate("() => [typeof S === \"object\" && !!S && !!S.firm, typeof Cloud === \"object\" && !!Cloud.st && !!Cloud.st.lastSync, !!window.__fincomHangWatch, !!document.querySelector(\"#side button[data-side]\"), location.href, navigator.webdriver]")); raise
            pg.wait_for_timeout(4000)
            pg.evaluate("(m) => sessionStorage.setItem('zz-mode', m)", mode); pg.evaluate(LOAF)
            return pg
        def clicks(pg, n=2):
            got = []
            for k in range(n):
                for side in ("Tally", "Today"):
                    pg.evaluate("() => { window.__lf = []; }"); n0 = len(sent)
                    pg.click('#side button[data-side="%s"]' % side, timeout=15000); pg.wait_for_timeout(4500)
                    got.append((side, max([x["d"] for x in pg.evaluate("window.__lf")] or [0]), [t for t in (tags(b) for b in sent[n0:]) if t]))
            return got
        print("A. the extension's 2 s synchronous request when the page changes after a sidebar click")
        pg = page("mut"); got = clicks(pg, 1)
        ev = [t for g in got for t in g[2]]; print("      clicks:", [(g[0], g[1]) for g in got]); print("      report:", ev[:1])
        t = ev[0] if ev else {}
        ok(len(ev) == 1 and int(t.get("ms") or 0) >= 1500, "A. one Page blocked of ms >= 1,500 (%s)" % [x.get("ms") for x in ev])
        ok(int(t.get("pause_ms") or 0) >= 1500 and t.get("cause") == "pause", "A. the time named as a synchronous wait inside a script: pause_ms %s, cause %s" % (t.get("pause_ms"), t.get("cause")))
        ok(t.get("own_ms") is not None and int(t.get("own_ms")) <= OWN_MS, "A. the app's own part of that frame (FinComNav.go's callback): own_ms %s (at most %d)" % (t.get("own_ms"), OWN_MS))
        ok(t.get("invoker") == "TimerHandler:setTimeout" and int(t.get("top_ms") or 0) >= 1500 and t.get("scripts", "") not in ("", "0") and (t.get("pos") or "").isdigit(), "A. the frame's script: the app's timer, top_ms %s, scripts %s, pos %s" % (t.get("top_ms"), t.get("scripts"), t.get("pos")))
        ok(t.get("foreign") == "data-lt-" and t.get("foreign_other") == "1" and "zz-helper" not in json.dumps(t), "A. what the app did not put on <html>/<body>: the known mark by its entry (foreign %r), the made-up attribute only counted (foreign_other %r)" % (t.get("foreign"), t.get("foreign_other")))
        pg.close()
        print("B. the same request in the extension's own click listener")
        pg = page("click"); got = clicks(pg, 1)
        ev = [t for g in got for t in g[2]]; print("      clicks:", [(g[0], g[1]) for g in got]); print("      report:", ev[:1])
        t = ev[0] if ev else {}
        ok(len(ev) == 1 and int(t.get("ms") or 0) >= 1500 and t.get("cause") == "unlisted" and int(t.get("other_ms") or 0) >= 1500 and t.get("scripts") == "0",
           "B. one Page blocked, the time in no script the browser names: cause %s, other_ms %s, scripts %s" % (t.get("cause"), t.get("other_ms"), t.get("scripts")))
        pg.close()
        print("C. no extension's wait: the same clicks")
        pg = page("none"); got = clicks(pg, 2)
        ev = [t for g in got for t in g[2]]; print("      clicks:", [(g[0], g[1]) for g in got])
        ok(not ev and max(g[1] for g in got) <= CLICK_MS, "C. every click's longest frame within %d ms (%s), no Page blocked (%d)" % (CLICK_MS, [g[1] for g in got], len(ev)))
        pg.close()
        ctx.close()
finally:
    srv.shutdown(); shutil.rmtree(tmp, ignore_errors=True)
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
