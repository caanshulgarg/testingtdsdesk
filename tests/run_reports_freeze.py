"""python3 tests/run_reports_freeze.py - the owner, 12-Dec-2026 evening: "Page got freeze", a 7-second video of a client's
Books > Reports ("S G Traders": "No books in FinCom yet.", "Reports needs the books ... Bring in from Tally"), nothing on the
page changing, on a cloud desktop (a weak CPU, FinCom Bridge running on the same computer); no "Page blocked" from Sentry.

What it was: a loop with no long task in it. Reports (and Look up, and Letters) ask LK.autoFresh after EVERY drawing when
the bridge is live. For a company the bridge keeps no nightly copy of (the bridge's /synced: {ok: true, none: true}, a
client with no books, or the bridge not answering), autoFresh put its "last looked" time back to 0 and drew the page
again: that drawing asked autoFresh again at once, which asked the bridge three times (/synced, /keep, /schedule) and drew
the page again, and so on: on this stand-in about 37 full drawings and 110 bridge requests a second while the person did
nothing, the main thread busy most of the time (about 60% at 6x slower), the bridge on the same computer asked without
end. Each turn is a task of its own, under 50 ms, so the hang watch (no frame over 2 s, the heartbeat on time) heard
nothing. Now autoFresh looks again only a minute later; and the hang watch (app/src/hangWatch.js) reports a page that
draws itself again and again with no one touching it ("Page blocked", where "loop").

A made-up client "S G Traders" (offline, no cloud), its company open in a made-up live FinCom Bridge (Bridge.call answered
in the page as FinCom Bridge 2.5 answers a company without a nightly copy). Checks, the computer SPEED_CPU (4) times slower:
  1. Reports, no books, IDLE_MS (7,000) still: the bridge asked at most MAX_CALLS (6) times, the page drawn at most
     MAX_DRAWS (6) times, the main thread busy under BUSY (35%) of the time; nothing covers the page (elementFromPoint at
     the search box, a report, Bring in from Tally), no pointer-events none on body or #app, no backdrop open;
  2. the same with the bridge not answering (every request fails), on Look up, and on Reports of made-up books;
  3. clicks answered (real mouse presses): the search box takes the focus and finds "ratio"; a report opens From Tally
     (no books); Bring in from Tally; the sidebar's MIS, Look up and Reports;
  4. the hang watch (Sentry forced on, its envelopes caught at the test address): a page drawn again and again for 7 s
     with no one touching it sends one warning "Page blocked", where "loop", with the drawings a second, grouped by its
     page (fingerprint hang, loop, route); so does a page drawn slowly again and again (each drawing 120 ms: fewer than
     10 a second, most of the time drawing; next-fix-loopwatch); a quiet page, one a person is typing in and one text is
     pasted, dropped or changed in (no key pressed) send nothing.
SHOT=<file.png> saves Reports (no books) at deviceScaleFactor 2. Made-up data only.
REPORTS_FREEZE_PORT (9693), SPEED_CPU (4), IDLE_MS (7000), MAX_CALLS (6), MAX_DRAWS (6), BUSY (0.35).
Run on the React build: cd tests && TDSDESK_SITE=../app/dist-test python3 run_reports_freeze.py"""
import os, sys, json, subprocess, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from sentry_guard import NO_SENTRY_DNS, TEST_INGEST   # never the real Sentry
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("REPORTS_FREEZE_PORT") or 9693)
CPU = float(os.environ.get("SPEED_CPU") or 4)
IDLE_MS = int(os.environ.get("IDLE_MS") or 7000)
MAX_CALLS = int(os.environ.get("MAX_CALLS") or 6)
MAX_DRAWS = int(os.environ.get("MAX_DRAWS") or 6)
BUSY = float(os.environ.get("BUSY") or 0.35)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

OFFLINE = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the made-up client, its company open in a made-up live bridge; every drawing and every bridge request counted.
# mode "none": the bridge answers as FinCom Bridge 2.5 does for a company it keeps no nightly copy of; "down": it fails
SETUP = """(mode) => {
  S.storeKind = "db";
  const c = newCompany({name: "S G Traders", gstin: "09AAKCS1234L1Z4"}); c.id = "c_sgt"; c.tallyName = "S G Traders"; S.companies[c.id] = c;
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  window.__calls = []; window.__draws = 0; window.__bridgeMode = mode;
  if (!window.__drawWrapped) { window.__drawWrapped = true; const r0 = window.render; window.render = function () { window.__draws++; return r0.apply(this, arguments); }; }
  Bridge.on = () => true; Bridge.up = () => true;
  Bridge.st = Object.assign({}, Bridge.st, {state: 'ok', tallyUp: true, tallyState: 'open', open: [{name: 'S G Traders', port: 9000, from: '20250401', gstin: '', pan: ''}]});
  Bridge.call = async (path) => { const p = String(path).split('?')[0]; window.__calls.push(p); await new Promise((r) => setTimeout(r, 3));
    if (window.__bridgeMode === 'down') throw {code: 'bridge_down', message: 'FinCom Bridge did not answer (made up).'};
    if (p === '/synced') return {ok: true, none: true};
    if (p === '/keep') return {ok: true, on: false};
    return {ok: true}; };
  openCompany(c.id);
}"""
# the made-up books (build/landing/demo) put in as the client's books
BOOKS = """(bk) => { S.books = Object.assign({loading: false, challans: [], alloc: {}}, bk, {cid: S.coId}); S.books.map = Books.mapLedgers(bk.vouchers, {}); render(); }"""
# what is under each point the test clicks, and what could eat a click
COVER = """(sels) => { const out = {pe: getComputedStyle(document.body).pointerEvents + '/' + getComputedStyle(document.getElementById('app')).pointerEvents, miss: []};
  sels.forEach((sel) => { const el = document.querySelector(sel); if (!el) { out.miss.push(sel + ': not on the page'); return; }
    el.scrollIntoView({block: 'center'}); const r = el.getBoundingClientRect(), at = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    if (!(at === el || el.contains(at))) out.miss.push(sel + ': covered by ' + (at ? at.tagName + '.' + String(at.className).slice(0, 40) : 'nothing')); });
  out.backdrop = Array.from(document.querySelectorAll('body *')).filter((e) => { const s = getComputedStyle(e); if (s.position !== 'fixed' || s.pointerEvents === 'none' || s.display === 'none' || s.visibility === 'hidden') return false;
    const r = e.getBoundingClientRect(); return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9; }).map((e) => e.tagName + '.' + String(e.className).slice(0, 40) + '#' + e.id);
  return out; }"""
# a hang report among the envelopes caught
def hangs(bodies):
    out = []
    for body in bodies:
        for line in body.split("\n"):
            try: j = json.loads(line)
            except Exception: continue
            if isinstance(j, dict) and isinstance(j.get("tags"), dict) and j["tags"].get("kind") == "hang": out.append(dict(j["tags"], _fp=j.get("fingerprint")))
    return out


def main():
    tmp = tempfile.mkdtemp(prefix="rptfreeze-"); bk_path = os.path.join(tmp, "books.json")
    subprocess.run([sys.executable, os.path.join(HERE, "..", "build", "landing", "demo", "make_demo_books.py"), bk_path], check=True, capture_output=True)
    books = json.load(open(bk_path))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(args=[NO_SENTRY_DNS])
            ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if os.environ.get("SHOT") else 1, service_workers="block")
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
            pg.add_init_script("(() => { window.__fincomSentryForce = true; })()")
            sent = []
            def onsentry(route):
                try: sent.append(route.request.post_data or "")
                except Exception: sent.append("")
                route.fulfill(status=200, body="{}", headers={"Access-Control-Allow-Origin": "*"})
            ctx.route(TEST_INGEST + "/**", onsentry)
            ctx.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
            pg.goto("http://localhost:%d/" % PORT, wait_until="domcontentloaded", timeout=120000); pg.wait_for_timeout(2500)
            pg.evaluate(OFFLINE); pg.wait_for_timeout(1500)
            pg.wait_for_function("() => !!window.__fincomHangWatch", timeout=30000)
            pg.evaluate(SETUP, "none"); pg.wait_for_function("() => S.view === 'company' && S.coId === 'c_sgt' && !S.loadingCo", timeout=30000); pg.wait_for_timeout(1500)
            cdp = ctx.new_cdp_session(pg); cdp.send("Performance.enable")
            slow = lambda on: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU if on else 1})
            task = lambda: {m["name"]: m["value"] for m in cdp.send("Performance.getMetrics")["metrics"]}.get("TaskDuration", 0)
            again = lambda: pg.evaluate("() => { try { sessionStorage.removeItem('fincom.hang.at'); } catch (e) {} }")
            sep = lambda: (pg.evaluate("() => window.__fincomReport(new Error('made-up separator'), 'test')"), pg.wait_for_timeout(300))
            def still(label, where_ok):
                """IDLE_MS of no one touching the page, the CPU slowed: the bridge's requests, the drawings, the busy time"""
                pg.wait_for_timeout(600)
                pg.evaluate("() => { window.__calls.length = 0; window.__draws = 0; }")
                slow(True); t0 = task()
                try: pg.wait_for_timeout(IDLE_MS)
                finally: busy = task() - t0; slow(False)
                r = pg.evaluate("() => ({calls: window.__calls.length, draws: window.__draws, which: Array.from(new Set(window.__calls)).join(' '), at: location.hash, live: LK.live()})")
                share = busy / (IDLE_MS / 1000.0)
                ok(where_ok(r["at"]) and r["live"], "%s: on %s, the bridge live" % (label, r["at"]))
                ok(r["calls"] <= MAX_CALLS and r["draws"] <= MAX_DRAWS and share < BUSY,
                   "%s, %d s still at %gx: the bridge asked %d times (at most %d; %s), the page drawn %d times (at most %d), the main thread busy %d%% (under %d%%)"
                   % (label, IDLE_MS // 1000, CPU, r["calls"], MAX_CALLS, r["which"] or "-", r["draws"], MAX_DRAWS, round(share * 100), round(BUSY * 100)))
                return r

            print("== 1. Reports of a client with no books, the bridge live and keeping no nightly copy of it")
            again(); n_sent = len(sent)
            pg.evaluate("() => goClient('books:reports')"); pg.wait_for_selector("text=Reports needs the books", timeout=20000)
            t = pg.inner_text("#app")
            ok("No books in FinCom yet." in t and "Bring in from Tally" in t and "How the business is doing" in t, "the owner's page: No books in FinCom yet, Reports needs the books, Bring in from Tally, the list")
            still("Reports, no books", lambda h: h.endswith("/books/reports"))
            cov = pg.evaluate(COVER, ["#rptQ", ".rpt-link", "button[data-tone='primary']", "#side [data-side='MIS']"])
            ok(cov["pe"] == "auto/auto" and not cov["miss"] and not cov["backdrop"], "nothing covers the page: pointer-events %s, %s, full-page fixed layers %s" % (cov["pe"], cov["miss"] or "every click point hits its control", cov["backdrop"] or "none"))
            if os.environ.get("SHOT"):
                pg.evaluate("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(400); pg.screenshot(path=os.environ["SHOT"]); print("    saved", os.environ["SHOT"])

            print("== 3. clicks answered at %gx (real mouse presses)" % CPU)
            slow(True)
            try:
                def waitf(js, ms):
                    try: pg.wait_for_function(js, timeout=ms); return True
                    except Exception: return False
                def press(sel, wait):
                    b = pg.locator(sel).first.bounding_box(); x, y = b["x"] + b["width"] / 2, b["y"] + b["height"] / 2
                    pg.mouse.move(x, y); pg.mouse.down(); pg.wait_for_timeout(90); pg.mouse.up()
                    return waitf(wait, 3000)
                ok(press("#rptQ", "() => (document.activeElement || {}).id === 'rptQ'"), "the search box takes the focus")
                pg.keyboard.type("ratio", delay=40)
                found = waitf("() => /\\d+ reports? found/.test(document.getElementById('app').innerText) && !!Array.from(document.querySelectorAll('.rpt-link b')).find((b) => b.textContent === 'Ratios')", 4000)
                ok(found, "typing finds the report: Ratios found (the box says %s, the search %s, the page %s)" % tuple(pg.evaluate("() => [JSON.stringify((document.getElementById('rptQ') || {}).value), JSON.stringify(S.rptQ), JSON.stringify(((document.querySelector('[data-phone-scroll] section h3') || {}).textContent) || '')]")))
                pg.keyboard.press("Control+a"); pg.keyboard.press("Backspace")
                waitf("() => !!document.querySelector('[data-rpt-index]')", 4000)
                ok(press(".rpt-link", "() => /\\/import$/.test(location.hash)"), "a report (MIS summary) opens From Tally while there are no books (%s)" % pg.evaluate("location.hash"))
                pg.evaluate("() => goClient('books:reports')"); pg.wait_for_selector("text=Reports needs the books", timeout=10000)
                ok(press("button[data-tone='primary']:has-text('Bring in from Tally')", "() => !/\\/books\\/reports$/.test(location.hash)"), "Bring in from Tally opens (%s)" % pg.evaluate("location.hash"))
                for side, want in (("MIS", "/mis"), ("Look up", "/lookup"), ("Reports", "/reports")):
                    ok(press("#side [data-side='%s']" % side, "() => location.hash.endsWith('%s')" % want),
                       "the sidebar's %s opens (%s)" % (side, pg.evaluate("location.hash")))
            finally: slow(False)

            print("== 2. the same with the bridge not answering, on Look up, on made-up books")
            pg.evaluate("() => { window.__bridgeMode = 'down'; LK.fr().at = 0; goClient('books:reports'); }"); pg.wait_for_selector("text=Reports needs the books", timeout=10000)
            still("Reports, no books, the bridge failing", lambda h: h.endswith("/books/reports"))
            pg.evaluate("() => { window.__bridgeMode = 'none'; LK.fr().at = 0; goClient('books:lookup'); }"); pg.wait_for_timeout(800)
            still("Look up, no books", lambda h: h.endswith("/books/lookup"))
            pg.evaluate(BOOKS, books); pg.evaluate("() => { LK.fr().at = 0; goClient('books:reports'); }")
            pg.wait_for_selector("[data-rpt-index]", timeout=20000); pg.wait_for_timeout(4000)   # the figures worked out behind the page first
            still("Reports, made-up books (%d entries)" % len(books.get("vouchers") or []), lambda h: h.endswith("/books/reports"))
            ok(not hangs(sent[n_sent:]), "no hang report from these pages (%s)" % hangs(sent[n_sent:])[:2])

            print("== 4. the hang watch: a page drawn again and again with no one touching it")
            again(); n_sent = len(sent)
            pg.evaluate("() => { const end = performance.now() + 7500; const go = () => { render(); if (performance.now() < end) setTimeout(go, 0); }; go(); }")
            pg.wait_for_timeout(9000)
            hs = hangs(sent[n_sent:])
            ok(len(hs) == 1 and hs[0].get("where") == "loop" and int(hs[0].get("draws_s") or 0) >= 10,
               "one warning \"Page blocked\", where loop, with the drawings a second (%s)" % (hs[:2] or "none sent"))
            ok(len(hs) == 1 and hs[0].get("_fp") == ["hang", "loop", hs[0].get("route")], "grouped by its page: fingerprint %s" % (hs[0].get("_fp") if hs else None))
            # each drawing slow (a busy wait of 120 ms inside render(), as on a slow computer): under 10 a second, still a loop.
            # (sep: the same report right after the first would be dropped by Sentry's Dedupe, src/sentry.js: same message,
            # no stack, same fingerprint; a made-up error sent between keeps each check its own)
            again(); sep(); n_sent = len(sent)
            pg.evaluate("""() => { const G = typeof GridF === 'object' && GridF ? GridF : Help, a0 = G.after; window.__slowAfter = [G, a0];
              G.after = function () { const t = performance.now(); while (performance.now() - t < 120) {} return a0.apply(this, arguments); };
              const d0 = Object.assign({}, window.__fcDraws); window.__slowRun = () => ({n: window.__fcDraws.n - d0.n, ms: Math.round(window.__fcDraws.ms - d0.ms), G: G === Help ? 'Help' : 'GridF'});
              const end = performance.now() + 7500; const go = () => { render(); if (performance.now() < end) setTimeout(go, 0); else { G.after = a0; } }; go(); }""")
            pg.wait_for_timeout(9000)
            pg.evaluate("() => { const [G, a0] = window.__slowAfter; G.after = a0; }")
            print("    the slow drawings: %s" % pg.evaluate("() => window.__slowRun()"))
            hs = hangs(sent[n_sent:])
            ok(len(hs) == 1 and hs[0].get("where") == "loop" and hs[0].get("_fp") == ["hang", "loop", hs[0].get("route")] and 2 <= int(hs[0].get("draws_s") or 0) < 10 and int(hs[0].get("draw_ms") or 0) >= 2500,
               "slow drawings, again and again: one warning, where loop, %s drawings a second, %s ms drawing (%s)" % (hs[0].get("draws_s") if hs else "-", hs[0].get("draw_ms") if hs else "-", hs[:2] or "none sent"))
            # the same drawings while a person types: their own doing, not a loop
            again(); sep(); n_sent = len(sent)
            pg.evaluate("() => { S.rptQ = ''; goClient('books:reports'); }"); pg.wait_for_selector("#rptQ", timeout=10000); pg.click("#rptQ")
            pg.evaluate("() => { const end = performance.now() + 7500; const go = () => { render(); if (performance.now() < end) setTimeout(go, 0); }; go(); }")
            for k in range(14): pg.keyboard.press("Shift"); pg.wait_for_timeout(500)
            pg.wait_for_timeout(1500)
            ok(not hangs(sent[n_sent:]), "a page drawn as a person types sends nothing (%s)" % (hangs(sent[n_sent:])[:2] or "none"))
            # the same drawings while text comes in with no key pressed (pasted, dropped, a box changed): not a loop either
            again(); sep(); n_sent = len(sent)
            pg.evaluate("""() => { const box = document.getElementById('rptQ'), end = performance.now() + 7500; let k = 0;
              const go = () => { render(); if (performance.now() < end) setTimeout(go, 0); }; go();
              const poke = () => { const t = ['paste', 'input', 'change', 'drop'][k++ % 4]; box.dispatchEvent(new Event(t, {bubbles: true})); if (performance.now() < end) setTimeout(poke, 500); }; poke(); }""")
            pg.wait_for_timeout(9000)
            ok(not hangs(sent[n_sent:]), "a page drawn as text is pasted, dropped or changed sends nothing (%s)" % (hangs(sent[n_sent:])[:2] or "none"))
            again(); sep(); n_sent = len(sent); pg.wait_for_timeout(7000)
            ok(not hangs(sent[n_sent:]), "a quiet page sends nothing (%s)" % (hangs(sent[n_sent:])[:2] or "none"))
            br.close()
    finally:
        srv.shutdown()
        try: os.unlink(bk_path); os.rmdir(tmp)
        except OSError: pass
    ok(not errors, "no page errors %s" % errors[:3])
    print("all passed" if not fails else "%d FAILED" % len(fails))
    sys.exit(1 if fails else 0)
main()
