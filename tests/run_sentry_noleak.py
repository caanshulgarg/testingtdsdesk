"""python3 run_sentry_noleak.py - 04-Dec-2026: our own Playwright runs (run_self_heal.py) sent 17 "FinCom healed itself"
reports to the REAL staging Sentry project (FINCOM-APP-STAGING-B "not drawn", -19/-1A/-1B "file not loaded:
index-XXXXXXXX.js", a new issue for every build). A test build (npm run build:test) never carries Sentry's real address:
it reports to a made-up one the tests answer (https://sentry-test.fincom.invalid; .invalid never resolves, so a report
that slips past a test's route, a keepalive beacon after a reload say, goes nowhere). Only publish-preview.sh's build
(FINCOM_SENTRY=staging) reports to Sentry, as before.
  1. the build (app/dist-test, or TDSDESK_SITE): no file of the page names Sentry's real address (FinCom Bridge's own
     program, assets/bridge-go, is not the page's and is left out), the healer's beacon, the "did not open" note's and
     the page's allowed addresses name the made-up one; publish-preview.sh builds with FINCOM_SENTRY=staging and stops
     a build made for the tests;
  2. the healer's report: one issue per kind of heal ("FinCom healed itself: file not loaded", the file in extra.file,
     fingerprint ["fincom-heal", <kind>]), the sender's address never kept, "local" as its environment on this computer;
  3. the page with Sentry forced on (src/sentry.js) and the healer's reporting on (fincom.report): every report goes to
     the made-up address, nothing to any *.sentry.io address.
  4. NOLEAK_PUBLISH=1: the publish build itself (vite build --mode test with FINCOM_SENTRY=staging, into a folder of its
     own, removed after) reports to the real address everywhere, and names no made-up one.
  cd tests && python3 run_sentry_noleak.py   (NOLEAK_PORT, default 8597)"""
import os, re, sys, json, shutil, tempfile, threading, functools, subprocess, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
APP = os.path.join(HERE, "..", "app")
SITE = os.path.abspath(os.environ.get("TDSDESK_SITE", os.path.join(APP, "dist-test")))
PORT = int(os.environ.get("NOLEAK_PORT") or 8597)
REAL = "o4512221111320576.ingest.us.sentry.io"
REAL_ORG = "o4512221111320576"
sys.path.insert(0, HERE)
from sentry_guard import TEST_INGEST as MADE_UP, NO_SENTRY_DNS, guard
fails = []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

def page_files(root):
    for d, _dirs, fs in os.walk(root):
        if os.path.relpath(d, root).replace(os.sep, "/").startswith("assets/bridge-go"): continue
        for f in fs: yield os.path.join(d, f)
def naming(root, what):
    b = what.encode()
    return sorted(os.path.relpath(f, root) for f in page_files(root) if b in open(f, "rb").read())
def heal_beacon(html):
    m = re.search(r'<script id="fincom-heal">\(function\(\)\{var [^;]*?R="([^"]*)"', html); return m.group(1) if m else None
def note_beacon(html):
    m = re.search(r'<script src="\./oldcheck\.js" data-report="([^"]*)"', html); return m.group(1).replace("&amp;", "&") if m else None
def connect_src(html):
    m = re.search(r"connect-src ([^;]*);", html); return m.group(1) if m else ""

print("1. the test build names no real Sentry address")
html = open(os.path.join(SITE, "index.html"), encoding="utf-8").read()
ok(not naming(SITE, REAL_ORG), "no file of the page names Sentry's real address (%s)" % naming(SITE, REAL_ORG))
hb, nb = heal_beacon(html), note_beacon(html)
ok(bool(hb) and hb.startswith(MADE_UP + "/api/"), "the healer's beacon goes to the made-up address (%s)" % hb)
ok(bool(nb) and nb.startswith(MADE_UP + "/api/"), "the \"did not open\" note's beacon too (%s)" % nb)
cs = connect_src(html)
ok(MADE_UP in cs and "sentry.io" not in cs, "the page may reach the made-up address and no Sentry one (connect-src %s)" % cs)
sh = open(os.path.join(APP, "publish-preview.sh"), encoding="utf-8").read()
ok(bool(re.search(r'else sentry=staging; fi\n *FINCOM_BANNER="\$banner" FINCOM_SENTRY="\$sentry" npm run build:test', sh)), "publish-preview.sh builds with Sentry's real address (FINCOM_SENTRY=staging; off only when asked)")
ok("sentry-test.fincom.invalid" in sh and "nothing published" in sh[sh.find("sentry-test.fincom.invalid"):sh.find("sentry-test.fincom.invalid") + 400],
   "publish-preview.sh stops a build made for the tests (FINCOM_SKIP_BUILD=1 after npm run build:test)")

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
INIT = """try{localStorage.setItem('fincom.report','on');if(!localStorage.getItem('tdsdesk-test:cloud'))localStorage.setItem('tdsdesk-test:cloud',JSON.stringify({gate:false}))}catch(e){}
window.__fincomSentryForce = true;"""
leaks, caught = [], []
with sync_playwright() as p:
    # and a third guard: this browser cannot even look up a Sentry address (a beacon past every route goes nowhere)
    br = p.chromium.launch(args=[NO_SENTRY_DNS])
    def ctx_new():
        c = br.new_context(viewport={"width": 1280, "height": 760}); c.add_init_script(INIT)
        guard(c, leaks)   # any Sentry address: a leak, refused here
        c.route(re.compile(r"^https://[^/]*supabase\.co/.*"), lambda r: r.fulfill(status=401, body="{}"))
        c.route(MADE_UP + "/**", lambda r: (caught.append((r.request.url, r.request.post_data or "")), r.fulfill(status=200, body="{}", headers={"Access-Control-Allow-Origin": "*"})))
        return c
    def ev(pg, js, dflt=None):
        try: return pg.evaluate(js)
        except Exception: return dflt
    def heal_report(reason):
        c = ctx_new(); pg = c.new_page(); pg.goto(URL)
        pg.wait_for_function("typeof window.__fincomHeal === 'function' && document.readyState === 'complete'", timeout=30000)
        pg.wait_for_timeout(500)
        body = pg.evaluate("(r) => { window.__fincomHealReport = ''; window.__fincomHeal(r); return window.__fincomHealReport || ''; }", reason)
        pg.wait_for_timeout(1500); c.close()
        try: return json.loads(body)
        except Exception: return {"raw": body}
    try:
        print("2. the healer's report: one issue per kind of heal")
        r = heal_report("file not loaded: index-AbCd1234.js")
        ok(r.get("message") == "FinCom healed itself: file not loaded", "the words name the kind, not the file (%r)" % r.get("message"))
        ok((r.get("extra") or {}).get("file") == "index-AbCd1234.js", "the file kept in extra.file (%r)" % (r.get("extra") or {}).get("file"))
        ok(r.get("fingerprint") == ["fincom-heal", "file not loaded"], "grouped by its kind (fingerprint %r)" % r.get("fingerprint"))
        ok((r.get("tags") or {}).get("heal") == "file not loaded" and ((r.get("sdk") or {}).get("settings") or {}).get("infer_ip") == "never",
           "its tag and infer_ip never as before (%r, %r)" % (r.get("tags"), r.get("sdk")))
        ok(r.get("environment") == "local", "sent from this computer (localhost): environment \"local\" (%r)" % r.get("environment"))
        r2 = heal_report("not drawn")
        ok(r2.get("message") == "FinCom healed itself: not drawn" and r2.get("fingerprint") == ["fincom-heal", "not drawn"] and "file" not in (r2.get("extra") or {}),
           "\"not drawn\": its own issue, no file (%r, %r, %r)" % (r2.get("message"), r2.get("fingerprint"), r2.get("extra")))
        ok(any("healed itself: file not loaded" in b for _u, b in caught), "the healer's beacon caught at the made-up address (%d caught)" % len(caught))

        print("3. Sentry forced on (src/sentry.js): its reports go to the made-up address only")
        c = ctx_new(); pg = c.new_page(); n0 = len(caught); pg.goto(URL)
        started = False
        for _i in range(80):
            started = ev(pg, "typeof window.__fincomReport === 'function'", False)
            if started: break
            pg.wait_for_timeout(500)
        ok(started, "Sentry started when forced (%s)" % ev(pg, "location.href + ' ' + String(window.__fincomStage || '')", "?"))
        ev(pg, "() => setTimeout(() => { throw new Error('zz made-up fault for the no-leak test'); }, 0)")
        for _i in range(40):
            if any("/envelope/" in u and '"exception"' in b for u, b in caught[n0:]): break
            pg.wait_for_timeout(250)
        ok(any("/envelope/" in u and '"exception"' in b for u, b in caught[n0:]), "the error's report caught at the made-up address (%s)" % [u[:60] for u, _b in caught[n0:]])
        pg.wait_for_timeout(1500); c.close()
        ok(not leaks, "nothing sent to any Sentry address (%s)" % leaks[:4])
    finally:
        br.close()

if os.environ.get("NOLEAK_PUBLISH") == "1":
    print("4. the publish build (FINCOM_SENTRY=staging) reports to Sentry's real address, as before")
    out = tempfile.mkdtemp(prefix="noleak-publish-", dir=os.environ.get("NOLEAK_TMP") or None)
    try:
        env = dict(os.environ, FINCOM_SENTRY="staging"); env.pop("FINCOM_SHIP_BRIDGE", None)
        b = subprocess.run(["flock", "/tmp/fincom-app.lock", "npx", "vite", "build", "--mode", "test", "--outDir", out, "--emptyOutDir"], cwd=APP, env=env, capture_output=True, text=True, timeout=600)
        ok(b.returncode == 0, "built (%s)" % (b.stderr or b.stdout)[-300:].strip().replace("\n", " | "))
        if b.returncode == 0:
            ph = open(os.path.join(out, "index.html"), encoding="utf-8").read()
            store = "https://" + REAL + "/api/4512221234724864/store/?sentry_version=7&sentry_key=7f2432ad2a6406244d931f4856c30933"
            ok(heal_beacon(ph) == store, "the healer's beacon: Sentry's real address (%s)" % heal_beacon(ph))
            ok(note_beacon(ph) == store, "the \"did not open\" note's: the same (%s)" % note_beacon(ph))
            ok(("https://" + REAL) in connect_src(ph), "the page may reach it (connect-src)")
            dsn = "https://7f2432ad2a6406244d931f4856c30933@" + REAL + "/4512221234724864"
            ok([f for f in naming(out, dsn) if re.match(r"assets/sentry-[\w-]+\.js$", f.replace(os.sep, "/"))], "src/sentry.js's chunk keeps the real DSN (%s)" % naming(out, dsn))
            ok(not naming(out, "fincom.invalid"), "and names no made-up address (%s)" % naming(out, "fincom.invalid"))
    finally:
        shutil.rmtree(out, ignore_errors=True)

print("\n%s" % ("ALL OK" if not fails else "%d FAILED:\n  " % len(fails) + "\n  ".join(fails)))
sys.exit(1 if fails else 0)
