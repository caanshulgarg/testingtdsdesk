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
  2. Purchase, then "Transactions →": the same; the list's first 100 rows drawn (300 before speed part 2), the row standing for the rest as tall as
     they would be; the "more columns" arrow shown exactly when the box scrolls sideways.
  3. (next-fix-open-layout: FINCOM-APP-STAGING-K, staging 08-Dec-2026 11:43 IST, build mxe7uex7-39ce1b = 00a80a23c, 2,043 ms,
     layout_ms 2,037, pos 247092 = React's dispatchDiscreteEvent: the click on the sidebar's client card in a client) the
     card in the client with CLIENTS (default 300) more made-up clients: the switcher's focus() on its box, an effect run
     inside the click's task, laid out the page and the switcher with every client there and then (3,207 objects here).
     Now the focus waits for afterPaint; checked: no layout forced over DIRTY objects in that click, every client listed,
     the focus in the box, Esc closes, letters typed at once after the click still go into the box, F3 the same. Each
     read of a size or focus after a write in the same task is printed with its stack (a MutationObserver trap).
     Then (the same K, the click's frame itself: the switcher drew every client of the firm at once, and the browser laid
     out and painted every line in the click's frame) with CLIENTS + 1 and BIG_CLIENTS + 1 (default 2,001) clients: the
     click's Long Animation Frame, median of TIMES (5) at CPU SLOW, within BUDGET (50 ms: none reported) and BUDGET_BIG
     (120 ms) [a99a9a671: 82 and 380 ms; now none over 50 ms]; fewer than 80 lines drawn while all are announced
     (aria-setsize, aria-posinset); every client reached: the list scrolled to its end shows the last, the mouse wheel,
     Ctrl+End, Ctrl+Home, PageDown/PageUp, ArrowDown/ArrowUp (the line chosen in view), Home and End alone still move the
     cursor in the box, "Client 1999" typed finds it, Enter opens it; Esc, letters typed at once and F3 as before; and
     (review of 93d2f1358, M1) the window made larger while the switcher is open (910x360 to 1600x2400): the rows fill
     the list wherever it is scrolled, PageDown moves a page of the larger list.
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
CLIENTS = int(os.environ.get("CLIENTS") or 300)
BIG = int(os.environ.get("BIG_CLIENTS") or 2000)
TIMES = int(os.environ.get("TIMES") or 5)
BUDGET = int(os.environ.get("BUDGET") or 50)
BUDGET_BIG = int(os.environ.get("BUDGET_BIG") or 120)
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
# more made-up clients for the switcher (step 3)
MORE = """([a, n]) => { for (let i = a; i < n; i++) { const c = newCompany({name: "ZZ Made-up Client " + i, gstin: ""}); S.companies[c.id] = c; c.stats = {drafts: i % 7}; } render(); }"""
# each read that lays the page out (a size, a place, a focus) once the page was written to in the same task, with its stack
# (the MutationObserver's records taken at the read: any record means a write since the task began)
TRAP = """() => { window.__reads = []; window.__trapOff = false; if (window.__trap) return; window.__trap = true;
  const mo = new MutationObserver(() => {}); mo.observe(document, {subtree: true, childList: true, attributes: true, characterData: true});
  let dirty = false;
  const hit = (name) => { if (window.__trapOff) return; if (mo.takeRecords().length && !dirty) { dirty = true; setTimeout(() => { dirty = false; }, 0); }
    if (dirty) window.__reads.push(name + ' < ' + (new Error().stack || '').split('\\n').slice(2, 6).map((s) => s.trim()).join(' < ')); };
  const E = Element.prototype, H = HTMLElement.prototype;
  [[H, 'focus'], [E, 'scrollIntoView'], [E, 'getBoundingClientRect'], [E, 'getClientRects']].forEach(([o, k]) => { const f = o[k]; o[k] = function () { hit(k); return f.apply(this, arguments); }; });
  [[H, 'offsetWidth'], [H, 'offsetHeight'], [H, 'offsetTop'], [H, 'offsetLeft'], [H, 'offsetParent'], [E, 'scrollHeight'], [E, 'scrollWidth'], [E, 'clientWidth'], [E, 'clientHeight'], [H, 'innerText']].forEach(([o, k]) => {
    const d = Object.getOwnPropertyDescriptor(o, k); if (!d || !d.get) return; Object.defineProperty(o, k, Object.assign({}, d, {get() { hit(k); return d.get.call(this); }})); }); }"""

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

# the click's own frame: the Long Animation Frame the click's task is in (0 when under 50 ms, none reported), and the click's
# Event Timing duration (from the click to the next paint)
FRAME_ON = """() => { window.__lo = []; window.__ev = []; if (window.__frameO) return; window.__frameO = true;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lo.push({t: e.startTime, ms: e.duration}))).observe({type: 'long-animation-frame'});
  new PerformanceObserver((l) => l.getEntries().forEach((e) => { if (e.name === 'click') window.__ev.push({t: e.startTime, ms: e.duration}); })).observe({type: 'event', durationThreshold: 16});
  document.addEventListener('click', (e) => { window.__tc = e.timeStamp; }, true); }"""
FRAME = """() => { const t = window.__tc, lo = window.__lo.filter((e) => e.t <= t + 1 && t <= e.t + e.ms), ev = window.__ev.filter((e) => Math.abs(e.t - t) < 2);
  return [Math.round(Math.max(0, ...lo.map((e) => e.ms))), Math.round(Math.max(0, ...ev.map((e) => e.ms)))]; }"""
# the switcher's list as drawn: options drawn, the full count announced, the active one, the first and last drawn
SWL = """() => { const ul = document.querySelector('#modal .sw .swlist'), li = [...document.querySelectorAll('#modal .sw .swlist li[role=option]:not([data-sw-ask])')], nm = (x) => x.querySelector('b').textContent, a = li.find((x) => x.getAttribute('aria-selected') === 'true');
  const r = ul ? ul.getBoundingClientRect() : null, ar = a ? a.getBoundingClientRect() : null, L = S.switcher ? switcherList() : [];
  return {drawn: li.length, setsize: li.length ? +li[0].getAttribute('aria-setsize') : 0, total: L.length, idx: S.switcher ? S.switcher.idx : -1,
    first: li.length ? nm(li[0]) : '', lastPos: li.length ? +li[li.length - 1].getAttribute('aria-posinset') : 0,
    last: li.length ? nm(li[li.length - 1]) : '', active: a ? nm(a) : '', activePos: a ? +a.getAttribute('aria-posinset') : 0,
    inView: !!(r && ar && ar.top >= r.top - 1 && ar.bottom <= r.bottom + 1), listFirst: L.length ? L[0].name : '', listLast: L.length ? L[L.length - 1].name : '',
    scroll: ul ? [Math.round(ul.scrollTop), ul.scrollHeight, ul.clientHeight] : null, focus: document.activeElement === document.querySelector('#modal .sw input')}; }"""
# the switcher's list as seen: px of its height covered by drawn lines, its height, the lines drawn, the lines in view
COVER = """() => { const u = document.querySelector('#modal .sw .swlist'), r = u.getBoundingClientRect(), top = r.top + u.clientTop, bot = top + u.clientHeight;
  let cov = 0, h = 0; const li = [...u.querySelectorAll('li[role=option]')];
  li.forEach((x) => { const q = x.getBoundingClientRect(); h = q.height; cov += Math.max(0, Math.min(bot, q.bottom) - Math.max(top, q.top)); });
  return [Math.round(cov), u.clientHeight, li.length, h ? Math.floor(u.clientHeight / h) : 0]; }"""
SW_READY = "() => !!S.switcher && !!document.querySelector('#modal:not(.hidden) .sw') && document.activeElement === document.querySelector('#modal .sw input')"

def switcher_case(ctx, pg, n, frames):
    """the switcher with n clients: the click's frame (median of TIMES at SLOW), every client reachable, the keys, Esc, F3"""
    pg.evaluate(FRAME_ON)
    cdp = ctx.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": SLOW})
    lo, ev = [], []
    for _ in range(TIMES):
        pg.click("[data-side-client=change]"); pg.wait_for_function(SW_READY, timeout=30000); pg.wait_for_timeout(700)
        a, b = pg.evaluate(FRAME); lo.append(a); ev.append(b)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(700)
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1}); cdp.detach()
    m = sorted(lo)[TIMES // 2]; frames[n] = {"loaf_ms": m, "loaf": lo, "event_ms": sorted(ev)[TIMES // 2], "event": ev}
    budget = BUDGET if n < 1000 else BUDGET_BIG
    ok(m <= budget, "%d clients: the click's long animation frame, median of %d at CPU %gx, %d ms <= %d ms (each: %s; the click's Event Timing: %s)" % (n, TIMES, SLOW, m, budget, lo, ev))
    pg.click("[data-side-client=change]"); pg.wait_for_function(SW_READY, timeout=30000); pg.wait_for_timeout(500)
    s = pg.evaluate(SWL)
    ok(s["total"] == n and s["setsize"] == n and 0 < s["drawn"] < 80 and s["first"] == s["listFirst"] and s["focus"],
       "%d clients: opened with the focus in its box, %d options drawn (< 80), all %d announced (aria-setsize %d), the first as before (%s)" % (n, s["drawn"], n, s["setsize"], s["first"]))
    # the scrollbar dragged to the end: the last client shown (and its place in the list announced)
    pg.evaluate("() => { const ul = document.querySelector('#modal .sw .swlist'); ul.scrollTop = ul.scrollHeight; }"); pg.wait_for_timeout(500)
    s = pg.evaluate(SWL)
    ok(s["last"] == s["listLast"] and s["lastPos"] == n and s["drawn"] < 80, "%d clients: scrolled to the end, the last client shown (%s, %d of %d), %d drawn" % (n, s["last"], s["lastPos"], n, s["drawn"]))
    # the mouse wheel back up a little: other rows drawn
    box = pg.locator("#modal .sw .swlist").bounding_box(); pg.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    pg.mouse.wheel(0, -1500); pg.wait_for_timeout(600)
    s2 = pg.evaluate(SWL)
    ok(s2["scroll"][0] < s["scroll"][0] and s2["lastPos"] < n and s2["drawn"] < 80, "%d clients: the mouse wheel scrolls back up, the rows there drawn (%s .. %s)" % (n, s2["first"], s2["last"]))
    # the keys: Ctrl+End to the last, Ctrl+Home to the first, PageDown, ArrowDown, ArrowUp
    pg.keyboard.press("Control+End"); pg.wait_for_timeout(400); s = pg.evaluate(SWL)
    ok(s["idx"] == n - 1 and s["active"] == s["listLast"] and s["activePos"] == n and s["inView"], "%d clients: Ctrl+End goes to the last client, in view (%s)" % (n, s["active"]))
    pg.keyboard.press("Control+Home"); pg.wait_for_timeout(400); s = pg.evaluate(SWL)
    ok(s["idx"] == 0 and s["active"] == s["listFirst"] and s["inView"], "%d clients: Ctrl+Home back to the first (%s)" % (n, s["active"]))
    # Home and End alone move the cursor in the box, as before (the choice stays)
    pg.keyboard.type("Made"); pg.wait_for_timeout(300); pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(200)
    pg.keyboard.press("Home"); pg.wait_for_timeout(200)
    c1 = pg.evaluate("() => { const i = document.querySelector('#modal .sw input'); return [i.selectionStart, i.selectionEnd, S.switcher.idx]; }")
    pg.keyboard.press("End"); pg.wait_for_timeout(200)
    c2 = pg.evaluate("() => { const i = document.querySelector('#modal .sw input'); return [i.selectionStart, i.selectionEnd, S.switcher.idx]; }")
    ok(c1 == [0, 0, 1] and c2 == [4, 4, 1], "%d clients: Home and End move the cursor in the box, the choice stays (Home %s, End %s)" % (n, c1, c2))
    for _ in range(4): pg.keyboard.press("Backspace")
    pg.wait_for_timeout(400)
    pg.keyboard.press("PageDown"); pg.wait_for_timeout(300); pg.keyboard.press("PageDown"); pg.wait_for_timeout(400); s = pg.evaluate(SWL)
    ok(s["idx"] > 4 and s["inView"] and s["activePos"] == s["idx"] + 1, "%d clients: PageDown twice moves down a page each (now %d, in view)" % (n, s["idx"]))
    k = s["idx"]; pg.keyboard.press("PageUp"); pg.wait_for_timeout(300); pg.keyboard.press("ArrowDown"); pg.wait_for_timeout(300); pg.keyboard.press("ArrowUp"); pg.wait_for_timeout(400); s = pg.evaluate(SWL)
    ok(0 < s["idx"] < k and s["inView"], "%d clients: PageUp, ArrowDown, ArrowUp (now %d, in view)" % (n, s["idx"]))
    # typed: the filter runs on all the clients
    want = "ZZ Made-up Client %d" % (n - 2)
    pg.keyboard.type("Client %d" % (n - 2)); pg.wait_for_timeout(600); s = pg.evaluate(SWL)
    ok(s["drawn"] == 1 and s["active"] == want, "%d clients: typing \"Client %d\" finds it (%d shown: %s)" % (n, n - 2, s["drawn"], s["active"]))
    cid = pg.evaluate("(w) => Object.values(S.companies).find((c) => c.name === w).id", want)
    pg.keyboard.press("Enter"); pg.wait_for_timeout(2500)
    ok(pg.evaluate("(cid) => !S.switcher && S.view === 'company' && S.coId === cid", cid), "%d clients: Enter opens that client" % n)
    pg.wait_for_function("() => !!document.querySelector('[data-side-client=change]')", timeout=30000); pg.wait_for_timeout(800)
    # Esc closes; letters typed at once after the click go into the box; F3 opens it with the focus in its box
    pg.click("[data-side-client=change]"); pg.wait_for_function(SW_READY, timeout=30000); pg.keyboard.press("Escape"); pg.wait_for_timeout(600)
    ok(pg.evaluate("() => !S.switcher && document.getElementById('modal').classList.contains('hidden')"), "%d clients: Esc closes it" % n)
    pg.click("[data-side-client=change]"); pg.keyboard.type("Client 12", delay=0); pg.wait_for_timeout(800)
    r = pg.evaluate("() => [S.switcher && S.switcher.q, (document.querySelector('#modal .sw input') || {}).value, document.querySelectorAll('#modal .sw .swlist li[role=option]:not([data-sw-ask])').length, S.switcher ? switcherList().length : -1]")
    ok(r[0] == "Client 12" and r[1] == "Client 12" and (r[2] == r[3] if r[3] < 20 else 20 <= r[2] < 80), "%d clients: typed right after the click, the box has it, the list found by it (%s)" % (n, r))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    pg.keyboard.press("F3"); pg.wait_for_timeout(800)
    ok(pg.evaluate("() => !!S.switcher && document.activeElement === document.querySelector('#modal .sw input')"), "%d clients: F3 opens it with the focus in its box" % n)
    pg.keyboard.press("Escape"); pg.wait_for_timeout(500)
    if n >= 1000: grown(pg, n)

def grown(pg, n):
    """the window made larger while the switcher is open (910x360, then 1600x2400): the rows fill the list wherever it is
    scrolled, and PageDown moves a page of the larger list"""
    pg.set_viewport_size({"width": 910, "height": 360}); pg.wait_for_timeout(600)
    pg.keyboard.press("F3"); pg.wait_for_function(SW_READY, timeout=30000); pg.wait_for_timeout(500)
    pg.set_viewport_size({"width": 1600, "height": 2400}); pg.wait_for_timeout(700)
    for f in (0.0, 0.3, 0.6, 0.999):
        pg.evaluate("(f) => { const u = document.querySelector('#modal .sw .swlist'); u.scrollTop = f * (u.scrollHeight - u.clientHeight); }", f); pg.wait_for_timeout(400)
        c = pg.evaluate(COVER)
        ok(c[0] >= c[1] - 2 and c[2] < 140, "%d clients, the window made larger while open, scrolled to %g: the rows fill the list (%d of %d px, %d drawn)" % (n, f, c[0], c[1], c[2]))
    pg.keyboard.press("Control+Home"); pg.wait_for_timeout(300); pg.keyboard.press("PageDown"); pg.wait_for_timeout(400)
    s = pg.evaluate(SWL); c = pg.evaluate(COVER)
    ok(s["idx"] >= c[3] - 2 and s["inView"], "%d clients, the larger window: PageDown moves a page (now %d; %d lines in view)" % (n, s["idx"], c[3]))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pg.set_viewport_size({"width": 1366, "height": 768}); pg.wait_for_timeout(600)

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
        # (speed part 2: the first part of a long list is 100 rows, parts/ListTable.jsx FIRST; it was 300)
        ok(r["rows"] >= 100 and r["left"] == ROWS - 100 and r["spacer"] > r["left"] * r["rowH"] * 0.5, "the first 100 rows drawn, the row standing for the other %d as tall as they would be (%s)" % (ROWS - 100, r))
        ok(r["arrow"] == r["wide"], "the \"more columns\" arrow shown exactly when the box scrolls sideways (wide %s, arrow %s)" % (r["wide"], r["arrow"]))
        pg.evaluate("() => { const w = document.querySelector('.txnwrap'); w.scrollLeft = w.scrollWidth; }"); pg.wait_for_timeout(600)
        r2 = pg.evaluate("() => { const w = document.querySelector('.txnwrap'); return [w.scrollLeft + w.clientWidth < w.scrollWidth - 2, !!document.querySelector('.txnscroll.more .txn-more')]; }")
        ok(r2[0] == r2[1], "scrolled to the right end: the arrow follows (%s)" % r2)

        print("\n3. In the client, the sidebar's client card (change client): the switcher with %d clients" % (CLIENTS + 1))
        pg.evaluate("() => { S.tab = 'dash'; render(); }"); pg.evaluate(MORE, [0, CLIENTS]); pg.wait_for_timeout(2000)
        ok(pg.locator("[data-side-client=change]").count() == 1, "the card says change client")
        pg.evaluate(LOAF); pg.evaluate(TRAP)
        forced = traced(ctx, pg, lambda: pg.click("[data-side-client=change]"),
                        "() => !!S.switcher && !!document.querySelector('#modal:not(.hidden) .sw') && document.activeElement === document.querySelector('#modal .sw input')")
        reads = pg.evaluate("() => { window.__trapOff = true; return window.__reads || []; }")
        for x in reads[:4]: print("       read after a write in the same task: %s" % x[:300])
        report("the switcher opened from the card", forced, pg)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(800)
        frames = {}
        for total in (CLIENTS, BIG):
            if total > CLIENTS:
                print("\n3b. The same with %d clients" % (total + 1))
                pg.evaluate(MORE, [CLIENTS, total]); pg.wait_for_timeout(2500)
            switcher_case(ctx, pg, total + 1, frames)
        print("       the click's frame (median of %d, CPU %gx): %s" % (TIMES, SLOW, json.dumps(frames)))
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page errors %s" % errors[:3])
print("all passed" if not fails else "%d FAILED" % len(fails))
sys.exit(1 if fails else 0)
