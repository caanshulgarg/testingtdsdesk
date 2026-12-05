"""python3 tests/run_hang_layout_open.py - "Page blocked" after a client's page is drawn, nearly all of it layout forced by
a script (next-fix-freezes-7: FINCOM-APP-STAGING-K, staging 05-Dec-2026 07:13 UTC, and FINCOM-APP-STAGING-1C, 06:41 UTC,
both build mxa0mtxd-533e4b = 66238fa38).
  K:  2,091 ms, layout_ms 2,062, invoker MessagePort.onmessage, pos 11748 (React's scheduler: performWorkUntilDeadline),
      route client/txn, the click on "Posted entries older than 24 hours are in Transactions →" (parts/OldPosted.jsx);
  1C: 2,093 ms, layout_ms 2,046, own_ms 2,060, invoker TimerHandler:setTimeout, pos 243635 (FinComNav.go's timer,
      app/src/nav.js: the page change's own drawing), route client/dash, the sidebar's client card (Side.jsx).
Neither position is where the time went: both are where the task began. In that task the client's page was drawn at once
(render() is flushSync) and then something read a size or moved the focus over the page just drawn, so the browser laid
the whole new page out there and then, inside the script. Traced here (Chrome's own Layout events, which name the script
that forced one): opening the client from the card, Side.jsx's focus() on the client's menu (the card pressed is gone
with the firm's menu); then the Ask FinCom launcher's placement (parts/AssistantLauncher.jsx: at every drawing, inside
it); on Transactions, the box's "more columns" arrow measured in the drawing (screens/Txn.jsx SideScroll), and the long
list's rows measured in the drawing's effects (parts/ListTable.jsx useGrow); and the thin bar's restart (nav.js
start: offsetWidth, from a Loading part's effect). Each now waits for the browser's own layout and paint (afterPaint,
nav.js), or a ResizeObserver's call, which comes once the browser has laid the page out.

Made-up firm (signed in, stood in: no network), the assistant on, and one made-up client with ROWS purchase bills (default
1,200), all posted to Tally more than 24 hours ago (so Purchase lists none of them and Transactions lists them all).
Checks, each traced with Chrome's timeline:
  1. the client opened from the sidebar's card on the firm's page: no layout forced by a script over more than DIRTY
     (default 150) objects of the page, from the click until the page settles; the focus on the client's menu as before;
     the launcher placed (its place and --ask-fab-space set);
  2. Purchase, then "Transactions →": the same; the list's first 300 rows drawn, the row standing for the rest as tall as
     they would be; the "more columns" arrow shown exactly when the box scrolls sideways.
The long frames (Long Animation Frames, as the reporter reads them) are printed for each step, with CPU slowed SLOW
times (default 4).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_hang_layout_open.py"""
import os, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
from sentry_guard import NO_SENTRY_DNS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("HANG_LAYOUT_PORT") or 8774)
ROWS = int(os.environ.get("ROWS") or 1200)
DIRTY = int(os.environ.get("DIRTY") or 150)
SLOW = float(os.environ.get("SLOW") or 4)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# signed in to a made-up firm account (stood in, no network), the assistant on (as run_ask_fab_overlap.py)
CLOUD = """() => {
  Cloud.sess = () => ({access_token: "tok-x", refresh_token: "", user_id: "u1", email: "me@firm.test", at: Date.now(), expires_in: 3600});
  Cloud.fresh = async () => {}; Cloud.refreshToken = async () => {};
  Cloud.st.firm = "f1"; Cloud.st.role = "owner"; Cloud.st.state = "ok";
  S.account = Object.assign(S.account || {}, {me: {role: "owner", email: "me@firm.test"}, firm: {name: "Test firm"}}); S.firm.firmName = "Test firm";
  Cloud.rpc = async (fn) => fn === "asst_settings" ? {enabled: true, owner: true, default_on: true, consent: true} : {};
  Cloud.api = async () => []; try { Live.stop(); } catch (e) {}
  try { lsSet("tdsdesk:asst-notice", "1"); } catch (e) {}
  render(); }"""
# one made-up client, ROWS bills posted to Tally 50 hours ago; it was open before (the sidebar's "Back to" card)
SETUP = """(N) => {
  const h = (n) => new Date(Date.now() - n * 3600e3).toISOString();
  const c = newCompany({name: "ZZ Made-up Big Traders", gstin: "09AAKFS1234C1Z5"}); c.tallyName = c.name; S.companies[c.id] = c; c.stats = {};
  const entries = {};
  for (let i = 0; i < N; i++) { const id = "b" + i; entries[id] = {id, status: "approved", createdAt: h(400), fileName: id + ".pdf", natureId: "contract", uncertain: [],
    exportedAt: h(50), postedVia: "bridge", postVerified: true, tally: {at: h(50), company: c.name},
    x: {vendorName: "Made-up Vendor " + (i % 97), invoiceNo: "INV-" + i, invoiceDate: "2026-10-" + String(1 + i % 28).padStart(2, "0"), taxable: 1000 + i, cgst: 90, sgst: 90, total: 1180 + i}}; }
  S.data[c.id] = {parties: {}, entries, loaded: true};
  S.coId = c.id; S.view = "company"; S.tab = "dash"; render(); goHome(); return c.id; }"""
LOAF = """() => { window.__loaf = []; if (window.__loafO) return; window.__loafO = new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.duration > 100) window.__loaf.push({ms: Math.round(e.duration),
  scripts: e.scripts.map((s) => ({inv: s.invoker, file: (s.sourceURL || '').split('/').pop().split('?')[0], pos: s.sourceCharPosition, ms: Math.round(s.duration), layout_ms: Math.round(s.forcedStyleAndLayoutDuration)}))}); }));
  window.__loafO.observe({type: 'long-animation-frame'}); }"""

def traced(ctx, pg, act, settle, arg=None):
    """Chrome's Layout events from act() until settle() holds and 1.5 s more: [(ms, dirty objects, the script's frames)]
    for each layout a script forced (the browser's own layouts, in its rendering step, name no script)"""
    cdp = ctx.new_cdp_session(pg)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": SLOW})
    done = {}
    cdp.on("Tracing.tracingComplete", lambda e: done.update(e))
    cdp.send("Tracing.start", {"categories": "devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.stack", "transferMode": "ReturnAsStream"})
    act()
    pg.wait_for_function(settle, arg=arg, timeout=60000); pg.wait_for_timeout(1500)
    cdp.send("Tracing.end")
    while not done: pg.wait_for_timeout(100)
    data = ""
    while True:
        r = cdp.send("IO.read", {"handle": done["stream"]}); data += r["data"]
        if r.get("eof"): break
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1}); cdp.detach()
    ev = json.loads(data); ev = ev["traceEvents"] if isinstance(ev, dict) else ev
    out = []
    for e in ev:
        if e.get("name") != "Layout" or e.get("ph") not in ("X", "B"): continue
        b = (e.get("args") or {}).get("beginData") or {}
        st = b.get("stackTrace") or []
        if st: out.append((round(e.get("dur", 0) / 1000), int(b.get("dirtyObjects") or 0), " < ".join("%s %s:%s:%s" % (f.get("functionName") or "?", (f.get("url") or "").split("/")[-1].split("?")[0], f.get("lineNumber"), f.get("columnNumber")) for f in st[:4])))
    return sorted(out, key=lambda x: -x[1])

def report(name, forced, pg):
    worst = forced[0] if forced else (0, 0, "")
    for f in forced[:4]: print("       forced layout %d ms, %d objects: %s" % f)
    for f in pg.evaluate("window.__loaf"): print("       long frame %s" % json.dumps(f)[:400])
    ok(worst[1] <= DIRTY, "%s: no layout forced by a script over more than %d objects of the page (the most: %d objects, %d ms)" % (name, DIRTY, worst[1], worst[0]))

try:
    with sync_playwright() as p:
        br = p.chromium.launch(args=[NO_SENTRY_DNS]); ctx = br.new_context(viewport={"width": 1366, "height": 768})
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(1200)
        pg.evaluate(CLOUD); pg.wait_for_timeout(800)
        cid = pg.evaluate(SETUP, ROWS); pg.wait_for_timeout(1500)
        st = pg.evaluate("() => [S.view, !!document.querySelector('[data-side-client=back]'), !!document.querySelector('[data-asst-launch]')]")
        ok(st == ["home", True, True], "made-up firm signed in, the assistant on; on the firm's page with the client's card %s" % st)

        print("\n1. The client opened from the sidebar's card")
        pg.evaluate(LOAF)
        forced = traced(ctx, pg, lambda: pg.click("[data-side-client=back]"),
                        "(cid) => S.view === 'company' && S.tab === 'dash' && S.coId === cid && !document.querySelector('[data-side-client][data-opening]')", cid)
        report("opening the client", forced, pg)
        r = pg.evaluate("""() => { const a = document.activeElement, L = document.querySelector('[data-asst-launch]');
          return [!!(a && a.closest && a.closest('#side') && a.classList.contains('side-link')), L ? L.getAttribute('data-asst-place') : null, getComputedStyle(document.documentElement).getPropertyValue('--ask-fab-space').trim()]; }""")
        ok(r[0], "the focus on the client's menu (a link of the sidebar), as before")
        ok(r[1] in ("full", "tab", "away") and r[2] not in ("", "0px"), "the launcher placed: %s, --ask-fab-space %s" % (r[1], r[2]))

        print("\n2. Purchase, then \"Transactions →\"")
        pg.evaluate("() => { S.tab = 'bills'; render(); }"); pg.wait_for_timeout(2500)
        ok(pg.locator("[data-old-posted-go]").count() >= 1, "Purchase says the posted bills are in Transactions")
        pg.evaluate(LOAF)
        forced = traced(ctx, pg, lambda: pg.locator("[data-old-posted-go]").first.click(),
                        "() => S.tab === 'txn' && document.querySelectorAll('#app table.txntbl tbody tr').length > 100")
        report("Transactions", forced, pg)
        r = pg.evaluate("""() => { const w = document.querySelector('.txnwrap'), rows = document.querySelectorAll('#app table.txntbl tbody tr:not([data-lt-grow])').length,
            g = document.querySelector('#app table.txntbl [data-lt-grow]'), first = document.querySelector('#app table.txntbl tbody tr');
          return {rows, spacer: g ? parseFloat(g.firstChild.style.height) || 0 : -1, rowH: first ? first.getBoundingClientRect().height : 0, left: g ? +g.dataset.ltGrow : -1,
            wide: w.scrollLeft + w.clientWidth < w.scrollWidth - 2, arrow: !!document.querySelector('.txnscroll.more .txn-more')}; }""")
        ok(r["rows"] >= 300 and r["left"] == ROWS - 300 and r["spacer"] > r["left"] * r["rowH"] * 0.5, "the first 300 rows drawn, the row standing for the other %d as tall as they would be (%s)" % (ROWS - 300, r))
        ok(r["arrow"] == r["wide"], "the \"more columns\" arrow shown exactly when the box scrolls sideways (wide %s, arrow %s)" % (r["wide"], r["arrow"]))
        pg.evaluate("() => { const w = document.querySelector('.txnwrap'); w.scrollLeft = w.scrollWidth; }"); pg.wait_for_timeout(600)
        r2 = pg.evaluate("() => { const w = document.querySelector('.txnwrap'); return [w.scrollLeft + w.clientWidth < w.scrollWidth - 2, !!document.querySelector('.txnscroll.more .txn-more')]; }")
        ok(r2[0] == r2[1], "scrolled to the right end: the arrow follows (%s)" % r2)
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
