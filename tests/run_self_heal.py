"""python3 run_self_heal.py - 27-Oct-2026 (the owner's BLANK page on Safari 26 right after the speed build; nothing in
Sentry: the page died before any script ran). FinCom never stays blank (index.html, fincom-heal; app/sw/sw.js):
  1. the upgrade path: a browser with the previous build's worker in charge (OLD, the published integ-link build,
     or TDSDESK_OLD) opens the new build, reloads, reloads again: FinCom drawn every time, and the new worker takes over
     only once a page of its build has drawn FinCom (never while the page is still loading; the browser is told to look
     for a new worker at once, as Safari does at every open);
  2. rolling back: the new build's worker meets the older build's files: drawn every time, the older build in the end;
  3. a broken build (its program empty, its first app file gone: the server answers with a page, as Pages does): the
     page clears FinCom's worker and caches, opens the last good build (last-good.json -> ../review-prev/, docs/NEVER-BLANK.md), says "FinCom
     updated; opened the last working version", and reports it by its own beacon;
  4. a page held up in its head (the styles never come through the worker): the same, within about 10 s;
  5. a broken build with no last-good.json: one clean reload from the network, then the "did not open" note, no loop;
  6. a slow opening (FINCOM-APP-STAGING-B, 12-Nov-2026: "not drawn" 15 s into an opening, then the previous build held up
     too, -F): the program still reading this browser's saved work 12 s after the page's files came is not healed; FinCom
     is drawn on its own build when the work is read, its worker kept;
  7. (review of e67e50f9e) an opening that throws after its first step (start's stage set): healed to the last good build
     as before, within about 10 s;
  8. (review of e67e50f9e) a healthy opening drawn after the "did not open" note's 20 s (the program 9 s late on the line,
     no worker, then this browser's saved work 13 s late): no note on screen, none reported, no healing.
  9. (next-fix-block2s, review M2; FINCOM-APP-STAGING-C 04-Dec-2026) a fresh publish on a slow line: the previous build's
     worker in charge, the new build's styles 6 s on the line: no healing, FinCom drawn on the new build at review/;
 10. a fresh publish and a dead line (the new styles never come): healed to the last good build as before (12 s for a
     build new here, then the line quiet);
 11. a tab sent to review-prev/ finds its way back: "A new version of FinCom is ready · Reload" (a real button) once
     review/'s page, styles, program and first app file come, not before the tab has been back a minute when it is the
     build it healed away from; Reload saves first ("Saving your work first…") and opens review/, and it stays there;
 12. (review of 07f485ee4, finding 1) the new build still broken on return: no line for a build whose program or first
     app file does not come, and a plain reload stays on review-prev/; a line offered for a good build that is broken by
     the time it is pressed: one more heal back to review-prev/, drawn, no "did not open" note, no line for it again;
  9b. (finding 2) a fresh publish whose styles come slowly but steadily (40 pieces over 18 s): no healing.
 15-18. (review of 942e79edb) site storage blocked: a good build offered and broken again before the press heals once more
     back to review-prev/ (finding 6), "FinCom updated; opened the last working version" said, nothing of FinCom's left in
     the tab's name; storage as usual: a name set by another site is never read, going back leaves the name alone; a tab
     named by something else: the build that failed is not offered again, its name kept.
 20. (review of 9cdb9ce10, low 4) Reload pressed and the leave cancelled: the button and words come back, nothing
     written, and a second press opens review/.
 19. (review of 9cdb9ce10) site storage blocked, the person reloads review-prev/ after a heal: the build review/ holds at
     the first look is kept as one that may have failed, not offered; a different build published later is.
HEAL_ONLY=15,16 runs only those steps (10 runs 10 and 11 together).
Served as Cloudflare serves main (tests/cf_pages.py rules: /review/legacy.js immutable as on main since 2d196fd33; an
ETag from the content and no Last-Modified, as Workers static assets answer). Chromium only here.
  flock /tmp/fincom-app.lock python3 tests/run_self_heal.py   (TDSDESK_SITE defaults to ../app/dist-test)
HEAL_SKIP_UPGRADE=1 leaves out 1 and 2 (04-Dec-2026: a reload there can stay pending for good while the new worker takes
over, on the build before as well: the page's evaluate then never returns)"""
import os, re, sys, json, time, shutil, tempfile, hashlib, threading, http.server, urllib.parse
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import cf_pages
from sentry_guard import TEST_INGEST, NO_SENTRY_DNS, guard
SITE = os.path.abspath(os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test")))
OLD = os.environ.get("TDSDESK_OLD")          # a published older build (main's review/ of an earlier commit)
PORT = int(os.environ.get("HEAL_PORT") or 8394)
fails = []
# HEAL_ONLY=12,14 runs only those steps (10 runs 10 and 11 together); steps 1-2 follow HEAL_SKIP_UPGRADE
ONLY = set(x.strip() for x in os.environ.get("HEAL_ONLY", "").split(",")) - {""}
def want(n): return not ONLY or n in ONLY
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# main's headers for review/ (the tests' made-up Sentry address added to connect-src: a test build reports there only)
RULES = cf_pages.parse("""
/*
  X-Content-Type-Options: nosniff
/review/*
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self' data: blob: https://*.supabase.co wss://*.supabase.co http://127.0.0.1:* http://localhost:* https://o4512221111320576.ingest.us.sentry.io https://sentry-test.fincom.invalid; worker-src 'self' blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'self'; form-action 'self'
/review/assets/*
  Cache-Control: public, max-age=31536000, immutable
/review/
  Cache-Control: no-cache
/review/sw.js
  Cache-Control: no-cache
/review/build.json
  Cache-Control: no-cache
/review/legacy.js
  Cache-Control: public, max-age=31536000, immutable
/review/guard.js
  Cache-Control: no-cache
/review/oldcheck.js
  Cache-Control: no-cache
""")

TMP = tempfile.mkdtemp(prefix="fincom-heal-")
ROOT = os.path.join(TMP, "root"); os.makedirs(ROOT)
open(os.path.join(ROOT, "index.html"), "w").write("<!doctype html><title>staging</title><p>staging.fincom.live")
skip = shutil.ignore_patterns("*.map", "bridge-go", "connector", "mediapipe", "call-bg", "tess-*", "sample-*")
NEW = os.path.join(TMP, "new"); shutil.copytree(SITE, NEW, ignore=skip)
IDN = json.load(open(os.path.join(NEW, "build.json")))["build"]
def variant(name, tag, idv=None):
    """the new build as another build: another id, other file names, another program address"""
    d = os.path.join(TMP, name); shutil.copytree(NEW, d)
    idv = idv or IDN[:-3] + tag
    hn = re.search(r"legacy\.js\?v=([0-9a-f]{12})", open(os.path.join(NEW, "index.html")).read()).group(1)
    hv = hashlib.md5((hn + tag).encode()).hexdigest()[:12]
    ren = {f: re.sub(r"\.(js|css)$", tag[0].upper() + r".\1", f) for f in os.listdir(os.path.join(d, "assets")) if re.search(r"-[\w-]{8}\.(js|css)$", f)}
    for f, g in ren.items(): os.rename(os.path.join(d, "assets", f), os.path.join(d, "assets", g))
    for r, _x, fs in os.walk(d):
        for f in fs:
            if not re.search(r"\.(html|js|json)$", f): continue
            pth = os.path.join(r, f); t = open(pth, encoding="utf-8", errors="surrogateescape").read()
            u = t.replace(IDN, idv).replace("legacy.js?v=" + hn, "legacy.js?v=" + hv)
            for a in sorted(ren, key=len, reverse=True):
                if a in u: u = u.replace(a, ren[a])
            if u != t: open(pth, "w", encoding="utf-8", errors="surrogateescape").write(u)
    return d, idv
if OLD:
    OLDD = os.path.join(TMP, "old"); shutil.copytree(OLD, OLDD, ignore=skip); IDO = json.load(open(os.path.join(OLDD, "build.json")))["build"]
else:
    OLDD, IDO = variant("old", "ooo")
# as app/release-lib.sh writes it at a promote or a publish to review/ (docs/RELEASE-FLOW.md): the healer reads build and path
POINTER = json.dumps({"build": IDO, "path": "../review-prev/", "stamp": "React · old", "commit": "0" * 40, "replacedBy": "new",
                      "how": "promote", "at": "2026-10-27T12:00:00Z", "note": "the build review/ held before"}, indent=1)
open(os.path.join(NEW, "last-good.json"), "w").write(POINTER)
def broken(name, tag, pointer):
    """the new build broken as a release can be: its program empty, its app's first file missing"""
    d, _i = variant(name, tag)
    open(os.path.join(d, "legacy.js"), "w").write("")
    for f in os.listdir(os.path.join(d, "assets")):
        if re.match(r"index-[\w-]+\.js$", f): os.remove(os.path.join(d, "assets", f))
    if pointer: open(os.path.join(d, "last-good.json"), "w").write(POINTER)
    elif os.path.exists(os.path.join(d, "last-good.json")): os.remove(os.path.join(d, "last-good.json"))
    return d
BROKEN, BROKEN_NOPTR = broken("broken", "bbb", True), broken("broken-noptr", "nnn", False)
def rt_broken(name, tag):
    """(review of 2c14ce5cf) a build with all its files, of the right types and not empty, that fails as it starts"""
    d, i = variant(name, tag)
    q = os.path.join(d, "legacy.js"); open(q, "w").write("throw new Error('zz made-up start failure');\n" + open(q).read())
    for f in os.listdir(os.path.join(d, "assets")):
        if re.match(r"index-[\w-]+\.js$", f):
            q = os.path.join(d, "assets", f); open(q, "w").write("throw new Error('zz made-up');\n" + open(q).read())
    open(os.path.join(d, "last-good.json"), "w").write(POINTER)
    return d, i
(RTB, IDR), (RTB2, IDR2) = rt_broken("rtbroken", "rrr"), rt_broken("rtbroken2", "sss")
# a good build older than review-prev/'s (its id's time part, base 36, before the old build's)
_t, _r = IDO.split("-", 1)
def b36(n):
    a = ""
    while n: n, k = divmod(n, 36); a = "0123456789abcdefghijklmnopqrstuvwxyz"[k] + a
    return a or "0"
OLDER, IDOLDER = variant("older", "eee", "%s-%s" % (b36(int(_t, 36) - 86400000), _r[:-3] + "eee"))

class Folders(dict):
    """review/ and review-prev/ of the site: links to the builds, switched as a publish switches them"""
    def __setitem__(self, k, v):
        super().__setitem__(k, v); link = os.path.join(ROOT, k); tmp = link + ".new"
        if os.path.lexists(tmp): os.remove(tmp)
        os.symlink(v, tmp); os.replace(tmp, link)
MAP = Folders(); MAP["review"] = NEW; MAP["review-prev"] = OLDD
HOLD = {"css": False, "legacy": 0, "css_ms": 0, "trickle": 0}
seen = []
class H(cf_pages.PagesHandler):
    rules = RULES
    def send_head(self):
        seen.append(self.path)
        # Workers static assets: an ETag, no Last-Modified (git archive's file times would make an older build's file
        # look "not modified" to a browser holding a newer one)
        if "If-Modified-Since" in self.headers: del self.headers["If-Modified-Since"]
        if HOLD["css"] and re.search(r"/review/assets/index-[\w-]+\.css", self.path): time.sleep(40); return None
        if HOLD["css_ms"] and re.search(r"/review/assets/index-[\w-]+\.css", self.path): time.sleep(HOLD["css_ms"])
        if HOLD["legacy"] and re.search(r"^/review/legacy\.js", self.path): time.sleep(HOLD["legacy"])
        f = self.translate_path(urllib.parse.urlsplit(self.path).path)
        if os.path.isfile(f):
            tag = '"' + hashlib.md5(open(f, "rb").read()).hexdigest()[:16] + '"'
            if self.headers.get("If-None-Match") == tag:
                self.send_response(304); self.send_header("ETag", tag); self._cf_path = urllib.parse.urlsplit(self.path).path; self.end_headers(); return None
            self._etag = tag
        return super().send_head()
    def send_header(self, k, v):
        if k.lower() == "last-modified": return
        return super().send_header(k, v)
    def end_headers(self):
        if getattr(self, "_etag", None): super().send_header("ETag", self._etag); self._etag = None
        super().end_headers()
    def copyfile(self, src, dst):
        # (finding 2) the new styles on a slow line that keeps delivering: 40 pieces over HOLD["trickle"] seconds
        if HOLD["trickle"] and re.search(r"/review/assets/index-[\w-]+\.css", self.path):
            data = src.read(); n = 40; step = max(1, len(data) // n)
            for i in range(0, len(data), step):
                dst.write(data[i:i + step]); dst.flush(); time.sleep(HOLD["trickle"] / n)
            return
        return super().copyfile(src, dst)
    def __init__(self, *a, **k): super().__init__(*a, directory=ROOT, **k)
srv = http.server.ThreadingHTTPServer(("localhost", PORT), H); srv.daemon_threads = True; srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/review/" % PORT

INIT = """try{localStorage.setItem('fincom.sw','on');localStorage.setItem('fincom.report','on');if(!localStorage.getItem('tdsdesk-test:cloud'))localStorage.setItem('tdsdesk-test:cloud',JSON.stringify({gate:false}))}catch(e){}
// Safari looks for a new worker at every open, at once (Chromium waits until the page is idle)
try{navigator.serviceWorker.getRegistration().then(function(r){if(r)r.update().catch(function(){})})}catch(e){}
window.__zz={};try{navigator.serviceWorker.addEventListener('controllerchange',function(){__zz.cc=Math.round(performance.now())})}catch(e){}
try{new MutationObserver(function(){if(!__zz.drawn&&document.querySelector('#app .react-host'))__zz.drawn=Math.round(performance.now());var d=document.querySelector('[data-heal-line]');if(d&&d.textContent){var o=sessionStorage.getItem('zz-said')||'';if(o.indexOf(d.textContent)<0)sessionStorage.setItem('zz-said',o+'|'+d.textContent)}}).observe(document,{childList:true,subtree:true,characterData:true})}catch(e){}
document.addEventListener('DOMContentLoaded',function(){try{var t=(document.getElementById('fincom-boot')||{}).textContent||'';sessionStorage.setItem('zz-docs',(sessionStorage.getItem('zz-docs')||'')+' '+location.pathname.split('/')[1]+':'+(t.indexOf(%r)>=0?'new':t.indexOf(%r)>=0?'old':'?'))}catch(e){}})""" % (IDN, IDO)
SLOW_IDB = """(() => { let ms = 0; try { ms = +sessionStorage.getItem('zz-slow-idb') || 0; sessionStorage.removeItem('zz-slow-idb'); } catch (e) {}
  if (!ms || !window.indexedDB) return; const real = indexedDB.open.bind(indexedDB);
  indexedDB.open = function (name, v) { if (String(name).indexOf('tdsdesk') < 0) return real(name, v);
    let r = null; const f = { get result() { return r && r.result; }, get error() { return r && r.error; }, get readyState() { return r ? r.readyState : 'pending'; } };
    setTimeout(() => { r = real(name, v); ['onupgradeneeded', 'onsuccess', 'onerror', 'onblocked'].forEach((k) => { r[k] = (e) => { if (typeof f[k] === 'function') f[k](e); }; }); }, ms);
    return f; }; })()"""
def drawn(pg, ms):
    try: pg.wait_for_function("() => !!document.querySelector('#app .react-host')", timeout=ms); return True
    except Exception: return False
def build_of(pg):
    try: t = pg.evaluate("() => (document.getElementById('fincom-boot') || {}).textContent || ''")
    except Exception: return "?"
    return "new" if IDN in t else "old" if IDO in t else "?"
def ev(pg, js, dflt=None):
    try: return pg.evaluate(js)
    except Exception: return dflt
def shells(pg): return ev(pg, "caches.keys().then((k) => k.filter((x) => x.startsWith('fincom-shell:/review/')).map((x) => x.split(':').pop()))", [])
def regs(pg): return ev(pg, "navigator.serviceWorker.getRegistrations().then((r) => r.map((x) => new URL(x.scope).pathname))", [])

BLOCK = """(() => { const no = { get() { throw new DOMException('The operation is insecure.', 'SecurityError'); } };
  try { Object.defineProperty(window, 'sessionStorage', no); Object.defineProperty(window, 'localStorage', no); } catch (e) {} })()"""
# (review of 942e79edb) a page of another site (127.0.0.1 is another origin than localhost) that sets the tab's name and sends it on
open(os.path.join(ROOT, "forge.html"), "w").write("<!doctype html><title>other site</title><script>var h = decodeURIComponent(location.hash.slice(1)).split('|');"
  "window.name = h[0].replace('NOW', String(Date.now())); if (h[1]) location.href = h[1];</script><p>other site")
OTHER = "http://127.0.0.1:%d/forge.html" % PORT
def browser_on(ctx, which):
    """a browser that has opened `which` before: its worker in charge, its files kept"""
    MAP["review"] = which
    pg = ctx.new_page(); pg.goto(URL); drawn(pg, 30000)
    pg.evaluate("() => Promise.race([navigator.serviceWorker.ready, new Promise((r) => setTimeout(r, 15000))])")
    pg.wait_for_timeout(1500); pg.reload(); drawn(pg, 30000); pg.wait_for_timeout(5000)
    return pg

with sync_playwright() as p:
    # next-fix-sentry-tests (04-Dec-2026: 17 heal reports from these runs reached the real staging project): this build
    # reports to the made-up TEST_INGEST only; this browser cannot look up any Sentry address, and every context refuses one
    br = p.chromium.launch(args=[NO_SENTRY_DNS]); LEAKS = []
    def ctx_new():
        c = br.new_context(viewport={"width": 1280, "height": 760}); c.add_init_script(INIT); guard(c, LEAKS)
        c.route("**/*.supabase.co/**", lambda r: r.fulfill(status=401, body="{}"))
        return c
    try:
        if not os.environ.get("HEAL_SKIP_UPGRADE") and not ONLY:
            print("1. upgrade: the previous build's worker in charge, the new build published; open, reload, reload")
            ctx = ctx_new(); pg = browser_on(ctx, OLDD)
            ok(build_of(pg) == "old" and shells(pg) == [IDO], "the previous build open, its worker in charge (%s, %s)" % (build_of(pg), shells(pg)))
            MAP["review"] = NEW
            for i in range(3):
                pg.evaluate("window.__zz = {}") if False else None
                try: pg.reload(wait_until="commit")
                except Exception: pass
                good = drawn(pg, 20000); pg.wait_for_timeout(3000)
                z = ev(pg, "window.__zz", {}) or {}
                ok(good and build_of(pg) == "new", "open %d: FinCom drawn on the new build (%s)" % (i + 1, build_of(pg)))
                if z.get("cc") is not None:
                    ok(z.get("drawn") is not None and z["cc"] >= z["drawn"], "open %d: the new worker took over after FinCom was drawn (drawn %s ms, worker %s ms)" % (i + 1, z.get("drawn"), z.get("cc")))
            ok(shells(pg) == [IDN], "the new build's worker in charge in the end (%s)" % shells(pg))
            ok(not ev(pg, "!!document.querySelector('[data-heal-line], [data-boot-stuck]')"), "no healing and no note on the way")
            print("2. rolling back: the new build's worker meets the older build's files; open, reload, reload")
            MAP["review"] = OLDD
            for i in range(3):
                try: pg.reload(wait_until="commit")
                except Exception: pass
                good = drawn(pg, 20000); pg.wait_for_timeout(3000)
                ok(good, "open %d: FinCom drawn (%s)" % (i + 1, build_of(pg)))
            ok(build_of(pg) == "old", "the older build in the end (%s; documents %s)" % (build_of(pg), ev(pg, "sessionStorage.getItem('zz-docs')")))
            ctx.close()

        def healed(label, broken_dir, hold_css=False, expect_prev=True):
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            pg = browser_on(ctx, NEW)
            MAP["review"] = broken_dir; HOLD["css"] = hold_css
            if hold_css:   # the kept styles gone too (the worker's and the browser's): the page's request goes to the line through the worker
                cdp = ctx.new_cdp_session(pg); cdp.send("Network.clearBrowserCache")
                pg.evaluate("caches.keys().then((ks) => Promise.all(ks.map((k) => caches.open(k).then((c) => c.keys().then((rs) => Promise.all(rs.filter((r) => /index-[\\w-]+\\.css/.test(r.url)).map((r) => c.delete(r))))))))")
            loads = []
            pg.on("request", lambda r: loads.append(r.url) if r.is_navigation_request() and r.frame == pg.main_frame else None)
            t0 = time.time()
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 25 and not good:
                good = "/review-prev/" in pg.url and drawn(pg, 500)
                if not expect_prev and ev(pg, "!!document.querySelector('[data-boot-stuck]')"): break
                pg.wait_for_timeout(250)
            secs = round(time.time() - t0, 1)
            return ctx, pg, good, secs, sent, loads

        def back_line(pg): return ev(pg, "(document.getElementById('fincom-back-line') || {}).textContent || ''", "") or ""
        def wait_line(pg, secs):
            t0 = time.time(); l = ""
            while time.time() - t0 < secs and not l: l = back_line(pg); pg.wait_for_timeout(500)
            return l, round(time.time() - t0, 1)
        if want("3"):
            print("3. a broken build (empty program, first app file gone): the last good build opens")
            ctx, pg, good, secs, sent, loads = healed("broken", BROKEN)
            ok(good and build_of(pg) == "old", "the last good build (review-prev/) drawn in %s s (%s, %s)" % (secs, pg.url, build_of(pg)))
            said = ev(pg, "(sessionStorage.getItem('zz-said') || '') + '|' + ((document.querySelector('[data-heal-line]') || {}).textContent || '')", "")
            if 'id="fincom-heal"' in open(os.path.join(OLDD, "index.html")).read():
                ok("FinCom updated; opened the last working version" in said, "it says \"FinCom updated; opened the last working version\" (%s)" % said)
            else:   # a last good build from before 27-Oct-2026 has no line of its own: the note waits for the next build
                ok("FinCom is refreshing its files" in said, "it said \"FinCom is refreshing its files…\" on the way (%s; the older build shows no line of its own)" % said)
            ok("/review/" not in regs(pg), "the broken build's worker unregistered (%s)" % regs(pg))
            ok(not shells(pg), "its caches cleared (%s)" % shells(pg))
            ok(any("healed itself" in s for s in sent), "reported by the page's own beacon (%d sent: %s)" % (len(sent), [s[:80] for s in sent]))
            ok(sent and all('"infer_ip":"never"' in s for s in sent if "healed itself" in s), "the beacon asks Sentry not to keep the sender's address (sdk.settings.infer_ip never: review L1)")
            ctx.close()

        if want("4"):
            print("4. a page held up in its head (the styles never come through the worker): the last good build")
            ctx, pg, good, secs, sent, loads = healed("held", NEW, hold_css=True)
            ok(good and secs <= 15, "the last good build drawn in %s s (%s)" % (secs, pg.url))
            ok(any("page held up" in s for s in sent), "reported as \"page held up\" (%s)" % [s[:70] for s in sent])
            HOLD["css"] = False; ctx.close()

        if want("5"):
            print("5. a broken build and no last-good.json: one clean reload, then the note; no loop")
            ctx, pg, good, secs, sent, loads = healed("noptr", BROKEN_NOPTR, expect_prev=False)
            pg.wait_for_timeout(6000)
            stuck = ev(pg, "(document.querySelector('[data-boot-stuck]') || {}).innerText || ''", "")
            ok("FinCom did not open" in stuck, "the note comes (%r)" % stuck[:40])
            ok(len(loads) == 2, "one clean reload by itself (%d loads)" % len(loads))
            ok("/review/" not in regs(pg), "the worker unregistered (%s)" % regs(pg))
            ctx.close()

        if want("6"):
            print("6. a slow opening (next-fix-hang-home, FINCOM-APP-STAGING-B/-F, 12-Nov-2026 06:52 UTC): the program still opening")
            print("   this browser's saved work 12 s after the page's files came: no healing; FinCom drawn when it is ready")
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            pg = browser_on(ctx, NEW)
            # this browser's database answers 12 s late (a large firm's work read on a slow office PC), on the next opening only
            ctx.add_init_script(SLOW_IDB)
            pg.evaluate("sessionStorage.setItem('zz-slow-idb', '12000')")
            t0 = time.time(); stages = set()
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 30 and not good:
                st = ev(pg, "window.__fincomStage || ''", "")
                if st: stages.add(st)
                good = "/review/" in pg.url and drawn(pg, 500)
                pg.wait_for_timeout(250)
            secs = round(time.time() - t0, 1)
            ok(good and build_of(pg) == "new" and "/review-prev/" not in pg.url, "FinCom drawn on the new build in %s s, still at review/ (%s; stages seen %s)" % (secs, pg.url, sorted(stages)))
            ok(secs >= 11, "the opening waited for this browser's saved work (%s s)" % secs)
            ok(not any("healed itself" in s for s in sent), "no healing reported (%s)" % [s[:70] for s in sent])
            ok(not ev(pg, "!!document.querySelector('[data-heal-line], [data-boot-stuck]')"), "no healing line and no note")
            ok("/review/" in regs(pg), "its worker kept (%s)" % regs(pg))
            ctx.close()

        if want("7"):
            print("7. an opening that throws after its first step: the last good build, as before")
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            pg = browser_on(ctx, NEW)
            # on review/ only, once: start() throws as it leaves its first step, "owner" (as a fault in LocalOwner.boot would: the firm never loaded)
            ctx.add_init_script("""(() => { let on = false; try { on = /^\\/review\\//.test(location.pathname) && sessionStorage.getItem('zz-throw') === '1'; if (on) sessionStorage.removeItem('zz-throw'); } catch (e) {}
              if (!on) return; let v; Object.defineProperty(window, '__fincomStage', { configurable: true, get() { return v; }, set(x) { v = x; if (x === 'store-init') throw new Error('zz made-up fault in the opening'); } }); })()""")
            pg.evaluate("sessionStorage.setItem('zz-throw', '1')")
            t0 = time.time(); stage = ""
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 25 and not good:
                stage = ev(pg, "window.__fincomStage || ''", "") or stage
                good = "/review-prev/" in pg.url and drawn(pg, 500)
                pg.wait_for_timeout(250)
            secs = round(time.time() - t0, 1)
            ok(good and build_of(pg) == "old" and secs <= 12, "the last good build (review-prev/) drawn in %s s (%s; stage %r, %s)" % (secs, pg.url, stage, ev(pg, "[window.__fincomStage, !!document.querySelector('[data-boot-part]'), !!document.querySelector('#app .react-host'), !!document.querySelector('[data-boot-stuck]')]")))
            ok(any("healed itself: not drawn" in s and '"stage":"failed"' in s for s in sent), "reported as \"not drawn\", its stage the failure (%s)" % [s[:200] for s in sent])
            ok(not any("zz made-up fault" in s for s in sent if "healed itself" in s), "the opening's own error words are not in the heal report (review low 2: the stage's code word only)")
            ctx.close()

        if want("8"):
            print("8. a healthy opening drawn after the note's 20 s: no note, no healing")
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            ctx.add_init_script("try{if(!sessionStorage.getItem('zz-slow-once')){sessionStorage.setItem('zz-slow-once','1');sessionStorage.setItem('zz-slow-idb','13000')}}catch(e){}")
            ctx.add_init_script(SLOW_IDB)
            MAP["review"] = NEW; HOLD["legacy"] = 9
            pg = ctx.new_page(); t0 = time.time(); notes = []
            try: pg.goto(URL, wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 45 and not good:
                if ev(pg, "!!document.querySelector('[data-boot-stuck]')"): notes.append(round(time.time() - t0, 1))
                good = drawn(pg, 500)
                pg.wait_for_timeout(250)
            HOLD["legacy"] = 0; secs = round(time.time() - t0, 1); pg.wait_for_timeout(1500)
            ok(good and secs >= 20 and "/review/" in pg.url and "/review-prev/" not in pg.url, "FinCom drawn on its own build in %s s (after the note's 20 s), at %s" % (secs, pg.url))
            ok(not notes and not ev(pg, "!!document.querySelector('[data-boot-stuck], [data-heal-line]')"), "no \"did not open\" note on the way or at the end (%s)" % notes[:3])
            ok(not sent, "nothing reported (%s)" % [s[:70] for s in sent])
            ctx.close()
        if want("9"):
            print("9. a fresh publish on a slow line (review M2): the new build's styles 6 s on the line, the previous build's worker in charge")
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            pg = browser_on(ctx, OLDD)
            MAP["review"] = NEW; HOLD["css_ms"] = 6; t0 = time.time()
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 40 and not good:
                good = "/review/" in pg.url and drawn(pg, 500) and build_of(pg) == "new"
                pg.wait_for_timeout(250)
            HOLD["css_ms"] = 0; secs = round(time.time() - t0, 1); pg.wait_for_timeout(1500)
            ok(good and "/review-prev/" not in pg.url, "FinCom drawn on the new build at review/ in %s s (%s, %s)" % (secs, pg.url, build_of(pg)))
            ok(not any("healed itself" in s for s in sent) and not ev(pg, "!!document.querySelector('[data-heal-line], [data-boot-stuck]')"), "no healing for a slow line (%s)" % [s[:70] for s in sent])
            ctx.close()

        if want("9b"):
            print("9b. a fresh publish whose styles come slowly but steadily (40 pieces over 18 s; review of 07f485ee4, finding 2)")
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            pg = browser_on(ctx, OLDD)
            MAP["review"] = NEW; HOLD["trickle"] = 18; t0 = time.time(); prev = None
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 50 and not good:
                if prev is None and "/review-prev/" in pg.url: prev = round(time.time() - t0, 1)
                good = "/review/" in pg.url and drawn(pg, 500) and build_of(pg) == "new"
                pg.wait_for_timeout(250)
            HOLD["trickle"] = 0; secs = round(time.time() - t0, 1); pg.wait_for_timeout(1500)
            ok(good and prev is None, "FinCom drawn on the new build at review/ in %s s, never sent to review-prev/ (%s; at review-prev/ %s s)" % (secs, pg.url, prev))
            ok(not any("healed itself" in s for s in sent), "no healing while the styles are still coming (%s)" % [s[:70] for s in sent if "healed itself" in s])
            ctx.close()

        if want("10"):
            print("10. a fresh publish and a dead line (the new styles never come): the last good build, as before")
            ctx = ctx_new(); sent = []
            ctx.route(TEST_INGEST + "/**", lambda r: (sent.append(r.request.post_data or ""), r.fulfill(status=200, body="{}")))
            pg = browser_on(ctx, OLDD)
            MAP["review"] = NEW; HOLD["css"] = True; t0 = time.time()
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = False
            while time.time() - t0 < 30 and not good:
                good = "/review-prev/" in pg.url and drawn(pg, 500)
                pg.wait_for_timeout(250)
            secs = round(time.time() - t0, 1)
            ok(good and build_of(pg) == "old" and secs <= 22, "the last good build (review-prev/) drawn in %s s (%s)" % (secs, pg.url))
            ok(any("page held up" in s for s in sent), "reported as \"page held up\" (%s)" % [s[:70] for s in sent])

            print("11. that tab finds its way back to review/ once the new build's files come")
            HOLD["css"] = False; t0 = time.time(); said = ""
            while time.time() - t0 < 100 and not said:
                said = ev(pg, "(document.getElementById('fincom-back-line') || {}).textContent || ''", "") or ""
                pg.wait_for_timeout(500)
            waited = round(time.time() - t0, 1)
            ok("A new version of FinCom is ready" in said and ev(pg, "!!document.querySelector('#fincom-back-line button')"), "the line comes in %s s on review-prev/, with a real button (%r)" % (waited, said))
            said_all = ev(pg, "sessionStorage.getItem('zz-said') || ''", "")
            ok(waited >= 30, "not straight after \"FinCom updated; opened the last working version\": the build it healed away from is offered only after a minute back (%s s; said %s)" % (waited, said_all))
            # something on its way to being saved: Reload waits and says so
            ev(pg, "Live.sv = {state: 'saving', at: 0, pending: 1}")
            try: pg.click("#fincom-back-line button", timeout=5000)
            except Exception as e: print("   (no button: %s)" % str(e)[:60])
            pg.wait_for_timeout(1500)
            txt = ev(pg, "(document.getElementById('fincom-back-line') || {}).textContent || ''", "") or ""
            ok("/review-prev/" in pg.url and "Saving your work first" in txt, "Reload saves first: still on review-prev/ and \"Saving your work first…\" (%s, %r)" % (pg.url, txt))
            ev(pg, "Live.sv = {state: 'saved', at: Date.now()}")
            t0 = time.time(); good = False
            while time.time() - t0 < 30 and not good:
                good = "/review/" in pg.url and "/review-prev/" not in pg.url and drawn(pg, 500) and build_of(pg) == "new"
                pg.wait_for_timeout(250)
            ok(good, "then review/, the new build drawn (%s, %s)" % (pg.url, build_of(pg)))
            try: pg.reload(wait_until="commit")
            except Exception: pass
            good = drawn(pg, 30000); pg.wait_for_timeout(2000)
            ok(good and "/review-prev/" not in pg.url and build_of(pg) == "new", "and it stays there (%s, %s)" % (pg.url, build_of(pg)))
            ctx.close()

        if want("12"):
            print("12. the new build still broken when the tab would go back (review of 07f485ee4, finding 1)")
            ctx, pg, good, secs, sent, loads = healed("broken-again", BROKEN)
            ok(good, "healed to review-prev/, drawn (%s s, %s)" % (secs, pg.url))
            t0 = time.time(); line = ""
            while time.time() - t0 < 25 and not line:
                line = ev(pg, "(document.getElementById('fincom-back-line') || {}).textContent || ''", "") or ""
                pg.wait_for_timeout(500)
            ok(not line, "no line offering the broken build (its program and first app file do not come) (%r)" % line)
            try: pg.reload(wait_until="commit")
            except Exception: pass
            pg.wait_for_timeout(8000)
            ok("/review-prev/" in pg.url and drawn(pg, 5000) and not ev(pg, "!!document.querySelector('[data-boot-stuck]')"), "a plain reload stays on review-prev/, drawn, no \"did not open\" note (%s)" % pg.url)
            MAP["review"] = NEW   # a good build published: offered
            t0 = time.time(); line = ""
            while time.time() - t0 < 90 and not line:
                line = ev(pg, "(document.getElementById('fincom-back-line') || {}).textContent || ''", "") or ""
                pg.wait_for_timeout(500)
            ok("A new version of FinCom is ready" in line, "a good build published: the line comes (%s s, %r)" % (round(time.time() - t0, 1), line))
            MAP["review"] = BROKEN   # and broken again before it is pressed
            try: pg.click("#fincom-back-line button" if ev(pg, "!!document.querySelector('#fincom-back-line button')") else "#fincom-back-line", timeout=5000)
            except Exception as e: print("   (could not press: %s)" % str(e)[:60])
            t0 = time.time(); good = False; stuck = False
            while time.time() - t0 < 40 and not good:
                stuck = stuck or bool(ev(pg, "!!document.querySelector('[data-boot-stuck]')"))
                good = "/review-prev/" in pg.url and drawn(pg, 500) and build_of(pg) == "old"
                pg.wait_for_timeout(250)
            heals = [s for s in sent if "healed itself" in s]
            ok(good and not ev(pg, "!!document.querySelector('[data-boot-stuck]')"), "one more heal: back on review-prev/, drawn, no \"did not open\" note (%s, %s; storage %s)" % (pg.url, build_of(pg), ev(pg, "JSON.stringify({h: sessionStorage.getItem('fincom:healed'), f: sessionStorage.getItem('fincom:file-heal')})")))
            ok(len(heals) == 2, "two heals reported in all (%d)" % len(heals))
            t0 = time.time(); line = ""
            while time.time() - t0 < 25 and not line:
                line = ev(pg, "(document.getElementById('fincom-back-line') || {}).textContent || ''", "") or ""
                pg.wait_for_timeout(500)
            ok(not line and "/review-prev/" in pg.url, "and no line again for the broken build (%r, %s)" % (line, pg.url))
            ctx.close()

        if want("13"):
            print("13. a tab on review-prev/ and an OLDER good build at review/ (review of 2c14ce5cf, low 3): not offered as new")
            ctx = ctx_new(); MAP["review"] = OLDER
            pg = ctx.new_page(); pg.goto(URL.replace("/review/", "/review-prev/")); drawn(pg, 30000)
            line, waited = wait_line(pg, 19)
            ok(not line and "/review-prev/" in pg.url and build_of(pg) == "old", "no line for a build older than this page's (%r after %s s, %s)" % (line, waited, pg.url))
            ctx.close()

        if want("13b"):
            print("13b. a build that fails as it starts, storage as usual (review of 2c14ce5cf, low 2): healed, and not offered again a minute later")
            ctx, pg, good, secs, sent, loads = healed("rt-broken", RTB)
            why = [re.sub(r'^.*"heal":"([^"]*)".*$', r"\1", s_) for s_ in sent if "healed itself" in s_]
            ok(good, "healed to review-prev/, drawn (%s s, %s; %s)" % (secs, pg.url, why))
            line, waited = wait_line(pg, 85)
            ok(not line, "the build that just failed here is not offered again (%r after %s s)" % (line, waited))
            ctx.close()

        if want("14"):
            print("14. site storage blocked (Chrome, all site data blocked; review of 2c14ce5cf, finding 1), a build that fails as it starts")
            ctx = br.new_context(viewport={"width": 1280, "height": 760}); ctx.add_init_script(BLOCK); guard(ctx, LEAKS)
            ctx.route("**/*.supabase.co/**", lambda r: r.fulfill(status=401, body="{}"))
            navs = []; MAP["review"] = NEW
            pg = ctx.new_page()
            pg.on("request", lambda r: navs.append(urllib.parse.urlsplit(r.url).path) if r.is_navigation_request() and r.frame == pg.main_frame else None)
            pg.goto(URL); ok(drawn(pg, 30000) and build_of(pg) == "new", "a good build with storage blocked opens (%s)" % pg.url)
            def to_prev(secs):
                t0 = time.time(); g = False
                while time.time() - t0 < secs and not g: g = "/review-prev/" in pg.url and drawn(pg, 500); pg.wait_for_timeout(250)
                return g, round(time.time() - t0, 1)
            MAP["review"] = RTB; navs.clear()
            try: pg.goto(URL, wait_until="commit")
            except Exception: pass
            good, secs = to_prev(40)
            ok(good, "the failing build: healed to review-prev/, drawn (%s s, %s)" % (secs, pg.url))
            line, waited = wait_line(pg, 20)
            ok(not line, "the build that just failed here is not offered again (%r after %s s; a minute later: 13b)" % (line, waited))
            # the tab reloaded: with storage blocked it remembers nothing, so the build at review/ at its first look is kept
            # as one that may have failed (review of 9cdb9ce10, finding 1; step 19); another build published then is offered
            try: pg.reload(wait_until="commit")
            except Exception: pass
            drawn(pg, 15000)
            line, waited = wait_line(pg, 20)
            ok(not line, "reloaded, review/ still the failing build: not offered (%r after %s s)" % (line, waited))
            MAP["review"] = RTB2   # another build published (it fails too)
            line, waited = wait_line(pg, 75)
            ok("A new version of FinCom is ready" in line, "another build published: the line comes (%s s, %r)" % (waited, line))
            n0 = len(navs)
            try: pg.click("#fincom-back-line button", timeout=5000)
            except Exception as e: print("   (could not press: %s)" % str(e)[:60])
            t0 = time.time()
            while time.time() - t0 < 15 and not [x for x in navs[n0:] if x.startswith("/review/")]: pg.wait_for_timeout(250)
            good, secs = to_prev(40)
            ok(good and [x for x in navs[n0:] if x.startswith("/review/")], "pressed: review/, then one more heal back to review-prev/, drawn (%s s, %s; pages %s)" % (secs, pg.url, navs[n0:]))
            line, waited = wait_line(pg, 25)
            n1 = len([x for x in navs if x.startswith("/review/")])
            ok(not line and "/review-prev/" in pg.url, "and no line again: no loop (%r after %s s, %s)" % (line, waited, pg.url))
            ok(n1 == 2 and "/review-prev/" in pg.url, "review/ opened twice in all (the failing build, the one pressed): %d (%s)" % (n1, navs))
            ctx.close()
        def blocked_ctx(more=None):
            c = br.new_context(viewport={"width": 1280, "height": 760}); c.add_init_script(BLOCK); guard(c, LEAKS)
            if more: c.add_init_script(more)
            c.route("**/*.supabase.co/**", lambda r: r.fulfill(status=401, body="{}"))
            pg = c.new_page(); navs = []
            pg.on("request", lambda r: navs.append(urllib.parse.urlsplit(r.url).path) if r.is_navigation_request() and r.frame == pg.main_frame else None)
            return c, pg, navs
        def at_prev(pg, secs):
            t0 = time.time(); g = False; said = ""
            while time.time() - t0 < secs and not g:
                g = "/review-prev/" in pg.url and drawn(pg, 500)
                x = ev(pg, "(document.querySelector('[data-heal-line]') || {}).textContent || ''", "") or ""
                if x and x not in said: said += "|" + x
                pg.wait_for_timeout(250)
            for _i in range(8):   # the line on arrival (it stays 12 s)
                x = ev(pg, "(document.querySelector('[data-heal-line]') || {}).textContent || ''", "") or ""
                if x and x not in said: said += "|" + x
                if "updated" in said: break
                pg.wait_for_timeout(250)
            return g, round(time.time() - t0, 1), said
        def name_of(pg): return ev(pg, "window.name", "?")

        if want("15"):
            print("15. site storage blocked, a build that fails as it starts; a good build offered, broken again before the press (review of 942e79edb, finding 6; lows 1 and 8)")
            ctx, pg, navs = blocked_ctx(); MAP["review"] = NEW
            pg.goto(URL); drawn(pg, 30000)
            MAP["review"] = RTB
            try: pg.goto(URL, wait_until="commit")
            except Exception: pass
            good, secs, said = at_prev(pg, 40)
            ok(good, "healed to review-prev/, drawn (%s s, %s)" % (secs, pg.url))
            ok("FinCom updated; opened the last working version" in said, "it says \"FinCom updated; opened the last working version\" with storage blocked too (low 8: %r)" % said)
            ok(not name_of(pg).startswith("fincom:"), "nothing of FinCom's left in the tab's name once there (low 1: %r)" % name_of(pg)[:80])
            MAP["review"] = NEW
            line, waited = wait_line(pg, 40)
            ok("A new version of FinCom is ready" in line, "a good build published: the line comes (%s s, %r)" % (waited, line))
            MAP["review"] = BROKEN; n0 = len(navs)
            try: pg.click("#fincom-back-line button", timeout=5000)
            except Exception as e: print("   (could not press: %s)" % str(e)[:60])
            t0 = time.time()
            while time.time() - t0 < 15 and not [x for x in navs[n0:] if x.startswith("/review/")]: pg.wait_for_timeout(250)
            good, secs, said = at_prev(pg, 40); pg.wait_for_timeout(2000)
            ups = [x for x in navs[n0:] if x.startswith("/review/")]
            ok(good and not ev(pg, "!!document.querySelector('[data-boot-stuck]')"), "one more heal: back on review-prev/, drawn, no \"did not open\" note (%s s, %s; pages %s)" % (secs, pg.url, navs[n0:]))
            ok(len(ups) == 1, "review/ opened once after the press: exactly one more heal (%s)" % navs[n0:])
            line, waited = wait_line(pg, 20)
            ok(not line and "/review-prev/" in pg.url, "and no line for the broken build (%r after %s s)" % (line, waited))
            try: pg.goto(OTHER, wait_until="load")
            except Exception: pass
            ok(name_of(pg) == "", "a page of another site opened next in that tab reads nothing in its name (low 1: %r)" % name_of(pg)[:80])
            ctx.close()

        if want("16"):
            print("16. storage as usual, another site puts FinCom's marks in the tab's name and sends it to a failing build (review of 942e79edb, low 2)")
            ctx = ctx_new(); MAP["review"] = RTB; pg = ctx.new_page()
            forged = 'fincom:{"@":"zzforged","t":NOW,"fincom:healed":"%s","fincom:healed-why":"other"}' % IDR
            try: pg.goto(OTHER + "#" + urllib.parse.quote(forged + "|" + URL), wait_until="commit")
            except Exception: pass
            good, secs, said = at_prev(pg, 45)
            ok(good and not ev(pg, "!!document.querySelector('[data-boot-stuck]')"), "the name is not read: healed to review-prev/, drawn (%s s, %s)" % (secs, pg.url))
            ctx.close()

        if want("17"):
            print("17. storage as usual: going back to review/ leaves nothing of FinCom's in the tab's name (review of 942e79edb, low 1)")
            ctx = ctx_new(); MAP["review"] = NEW; pg = ctx.new_page()
            pg.goto(URL.replace("/review/", "/review-prev/")); drawn(pg, 30000)
            line, waited = wait_line(pg, 30)
            try: pg.click("#fincom-back-line button", timeout=5000)
            except Exception as e: print("   (could not press: %s)" % str(e)[:60])
            t0 = time.time(); good = False
            while time.time() - t0 < 30 and not good: good = "/review-prev/" not in pg.url and drawn(pg, 500); pg.wait_for_timeout(250)
            ok(good and "A new version of FinCom is ready" in line, "offered and opened review/ (%s, %r)" % (pg.url, line))
            ok(name_of(pg) == "", "the tab's name untouched (%r)" % name_of(pg)[:80])
            ctx.close()

        if want("18"):
            print("18. site storage blocked and the tab named by something else (review of 942e79edb, low 7): the build that failed is not offered again")
            ctx, pg, navs = blocked_ctx("if (!window.name) window.name = 'other-window';"); MAP["review"] = NEW
            pg.goto(URL); drawn(pg, 30000)
            MAP["review"] = RTB
            try: pg.goto(URL, wait_until="commit")
            except Exception: pass
            good, secs, said = at_prev(pg, 40)
            ok(good, "healed to review-prev/, drawn (%s s, %s)" % (secs, pg.url))
            line, waited = wait_line(pg, 25)
            ok(not line, "the build that just failed is not offered (%r after %s s)" % (line, waited))
            ok(name_of(pg) == "other-window", "the tab's own name left as it was (%r)" % name_of(pg)[:80])
            ctx.close()

        if want("19"):
            print("19. site storage blocked: the person reloads review-prev/ after a heal; the build that just failed is not offered (review of 9cdb9ce10, findings 1 and 2)")
            ctx, pg, navs = blocked_ctx(); MAP["review"] = NEW
            pg.goto(URL); drawn(pg, 30000)
            MAP["review"] = RTB
            try: pg.goto(URL, wait_until="commit")
            except Exception: pass
            good, secs, said = at_prev(pg, 40)
            ok(good, "healed to review-prev/, drawn (%s s, %s)" % (secs, pg.url))
            for rnd in range(2):
                try: pg.reload(wait_until="commit")
                except Exception: pass
                drawn(pg, 20000)
                line, waited = wait_line(pg, 30)
                ok(not line and "/review-prev/" in pg.url, "reload %d: review/ still the failing build: not offered (%r after %s s, %s)" % (rnd + 1, line, waited, pg.url))
                if line: break
            MAP["review"] = NEW   # a different, good build published: offered
            line, waited = wait_line(pg, 75)
            ok("A new version of FinCom is ready" in line, "a different build published: the line comes (%s s, %r)" % (waited, line))
            ok(len([x for x in navs if x.startswith("/review/")]) == 2, "review/ opened twice in all (the good one, the failing one): %s" % navs)
            ctx.close()

        if want("20"):
            print("20. Reload pressed on the line and the leave cancelled (a page's own \"leave this page?\"): the button comes back, the build still offered (review of 9cdb9ce10, low 4)")
            ctx = ctx_new(); MAP["review"] = NEW; pg = ctx.new_page()
            dlg = []
            def on_dialog(d):
                dlg.append(d.type)
                try: d.dismiss()
                except Exception: pass
            pg.on("dialog", on_dialog)
            pg.goto(URL.replace("/review/", "/review-prev/")); drawn(pg, 30000)
            line, waited = wait_line(pg, 30)
            ok("A new version of FinCom is ready" in line, "offered (%s s, %r)" % (waited, line))
            ev(pg, "(window.__zzStay = (e) => { e.preventDefault(); e.returnValue = ''; }, addEventListener('beforeunload', window.__zzStay), 1)")
            try: pg.click("#fincom-back-line button", timeout=5000)
            except Exception as e: print("   (could not press: %s)" % str(e)[:60])
            pg.wait_for_timeout(6000)
            st = ev(pg, "JSON.stringify({b: !!document.querySelector('#fincom-back-line button:not([disabled])'), t: (document.getElementById('fincom-back-line') || {}).textContent || '', d: sessionStorage.getItem('fincom:back-done')})", "{}")
            o = json.loads(st or "{}")
            ok("/review-prev/" in pg.url and dlg and o.get("b") and "A new version of FinCom is ready" in o.get("t", "") and not o.get("d"), "the leave cancelled: still on review-prev/, the button back and nothing written (%s, dialogs %s, %s)" % (pg.url, dlg, st))
            ev(pg, "(removeEventListener('beforeunload', window.__zzStay), 1)")
            try: pg.click("#fincom-back-line button", timeout=5000)
            except Exception as e: print("   (could not press again: %s)" % str(e)[:60])
            t0 = time.time(); good = False
            while time.time() - t0 < 30 and not good: good = "/review-prev/" not in pg.url and drawn(pg, 500); pg.wait_for_timeout(250)
            ok(good and build_of(pg) == "new", "pressed again: review/ opens (%s, %s)" % (pg.url, build_of(pg)))
            ctx.close()
    finally:
        br.close(); srv.shutdown(); shutil.rmtree(TMP, ignore_errors=True)
ok(not LEAKS, "nothing sent to any Sentry address, only to the tests' made-up one (%s)" % LEAKS[:4])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); sys.exit(1 if fails else 0)
