"""python3 tests/run_tally_style_hang.py - Sentry FINCOM-APP-STAGING-Z (12-Dec-2026, release fincom-app-9b2d8e625): "Page
blocked" on the Tally page after a sidebar click (ui_el button[data-side]): a frame of 2,168 ms, 2,100 of it the browser
working out the page's style (style_ms, render_ms), 62 ms of script, no forced layout. Its earlier event (client/books,
data-keep-sure) was the same shape: 2,089 ms of style.

What it was: two rules whose last part is "any element after another" (`.bk-actionbar .ab-why-pop > * + *`,
`#confirmBox .cbx > h2 + *`). Chromium cannot tie such a rule to a class, an id or an attribute, so it keeps it in its
"universal sibling" set and, whenever ANY element is put into or taken out of ANY parent on the page, it marks that
parent's whole subtree for a new style (the trace: "Invalidation set invalidates subtree", allDescendantsMightBeInvalid,
on div.tsupport-body, those two selectors named). Tally's Advanced (for support) draws its parts one task each (Staged,
screens/Tally.jsx): each part put in restyled every part already there (5,000-15,000 elements, a large firm's
companies, clients and computers), a frame of little script and seconds of style; a page drawn a part at a time anywhere
(Books) did the same.

Signed in to a stand-in of FinCom's cloud (tally_shapes.py's made-up firm, N more made-up linked clients and M made-up
companies no client has), the new look on. Checks:
  1. the Tally page with Advanced (for support) opened by its button: thousands of elements (a large firm's page);
  2. an element put into a part of the page and taken out again (as Staged and React do) has the browser work out the style
     of at most PROBE_MAX elements (the browser's own count, UpdateLayoutTree elementCount in a trace): the support body,
     #app, on the Tally page and on a client's Books page (before: the whole part, thousands);
  3. with the computer slowed SPEED_CPU times: the sidebar's Clients, then Tally (Advanced kept open), and a client's
     Books, Tally, Books: no frame whose style and layout (the frame's end less styleAndLayoutStart, Long Animation Frames,
     what the hang report's style_ms is) is over STYLE_MS;
  4. the look kept: the confirm box's first line after its title 20 px below it, the action bar's "why" lines 6 px apart
     (the first not), Settings' card lines under their titles (-8 px), as the old rules gave.
SHOT=<file.png> saves the Tally page (Advanced open) at deviceScaleFactor 2. Made-up data only.
TALLY_STYLE_PORT (9678), N (200), M (200), SPEED_CPU (4), STYLE_MS (200), PROBE_MAX (500), TRIES (2).
Run on the React build: cd tests && TDSDESK_SITE=../app/dist-test python3 run_tally_style_hang.py"""
import os, sys, json, copy, hashlib, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import tally_shapes as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_STYLE_PORT") or 9678)
N = int(os.environ.get("N") or 200)
M = int(os.environ.get("M") or 200)
CPU = float(os.environ.get("SPEED_CPU") or 4)
STYLE_MS = int(os.environ.get("STYLE_MS") or 200)
PROBE_MAX = int(os.environ.get("PROBE_MAX") or 500)
TRIES = int(os.environ.get("TRIES") or 2)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
LATEST = {"setup": {"version": "2.5.3", "url": "https://x.example/assets/bridge-go/FinComBridge-Setup-2.5.3.exe", "sha256": "ab" * 32}}
READY = "() => typeof S === 'object' && S && S.firm && typeof Cloud === 'object' && Cloud.st && !!Cloud.st.lastSync && typeof render === 'function'"
GUID = lambda s: hashlib.md5(s.strip().lower().encode()).hexdigest()
DOG = "c%09d" % (100000 + 3 * 7919)   # tally_shapes' Dogwood (2,455 ledgers, linked)

# tally_shapes' firm and n more made-up clients, each linked to its own made-up company on one of the computers, and m
# made-up companies the computers report that no client has (as tests/run_hang_link_names.py)
def firm(n, m):
    fx = TS.make()
    devs = [d for d in fx["tally_devices"] if d.get("info")]
    base = fx["clients"][0]
    for i in range(n):
        cid = "cz%08d" % i; nm = "MADE UP CLIENT %03d PRIVATE LIMITED" % i; co = nm + " 2026-27"; d = devs[i % len(devs)]; at = d["info"]["beat"]["at"]; bk = "bk-z-%d" % i
        c = copy.deepcopy(base); c.update({"id": cid, "name": nm, "tally_name": co, "deleted": False}); c["data"] = dict(c["data"], id=cid, name=nm, tallyName=co, bankAccounts=[]); fx["clients"].append(c)
        fx["tally_companies"].append({"book_id": bk, "company": co, "client_id": cid, "device_id": d["id"], "firm_id": fx["firm"], "gstin": "", "first_seen": at, "last_seen": at, "linked_at": at, "linked_by": fx["uid"]})
        fx["tally_links"].append({"book_id": bk, "client_id": cid, "firm_id": fx["firm"], "company_name": co, "state": "linked", "device_id": d["id"], "computer": TS.PC,
                                  "linked_at": at, "linked_by": fx["uid"], "how": "picked", "posting_allowed": True, "updated_at": at, "version": 1})
        d["info"]["beat"]["companies"].append({"name": co, "open": i % 4 == 0, "phase": "live", "waiting": 0, "at": at})
        if i % 4 == 0: d["info"]["beat"]["open"].append(co)
    for i in range(m):
        d = devs[i % len(devs)]; nm = "MADE UP OTHER COMPANY %03d" % i; bk = "bk-o-%d" % i
        fx["tally_companies"].append({"book_id": bk, "company": nm, "client_id": None, "device_id": d["id"], "firm_id": fx["firm"], "gstin": "", "first_seen": None, "last_seen": None, "linked_at": None, "linked_by": None})
        fx["tally_links"].append({"book_id": bk, "client_id": None, "firm_id": fx["firm"], "company_name": nm, "state": "unlinked", "device_id": d["id"], "computer": TS.PC,
                                  "linked_at": None, "linked_by": None, "how": "picked", "posting_allowed": False, "updated_at": None, "version": 1})
        d["info"]["beat"]["companies"].append({"name": nm, "open": False, "phase": "live", "waiting": 0, "at": d["info"]["beat"]["at"]})
    for d in devs:
        for c in d["info"]["beat"]["companies"]: c["guid"] = GUID(c["name"])
    for l in fx["tally_links"]: l["company_guid"] = GUID(l["company_name"])
    return fx

# every long frame: its time, its style and layout (the frame's end less styleAndLayoutStart: the hang report's style_ms)
# and its scripts' time
WATCH = """(() => { window.__lf = [];
  try { new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__lf.push({d: Math.round(e.duration),
    sl: e.styleAndLayoutStart ? Math.round(e.startTime + e.duration - e.styleAndLayoutStart) : 0,
    sc: Math.round(e.scripts.reduce((s, x) => s + x.duration, 0))}))).observe({type: 'long-animation-frame', buffered: true}); } catch (e) { window.__lfNo = String(e); } })();"""
# an element put first and last into the part, then taken out, the style asked after each (forced): what the browser
# restyles is in the trace (UpdateLayoutTree's elementCount)
PROBE = """(sel) => { const host = document.querySelector(sel); if (!host) return -1; getComputedStyle(host).color; document.body.offsetTop;
  const a = document.createElement('div'), b = document.createElement('div');
  host.insertBefore(a, host.firstChild); getComputedStyle(a).color; host.appendChild(b); getComputedStyle(b).color;
  a.remove(); getComputedStyle(host).color; b.remove(); getComputedStyle(host).color; return host.getElementsByTagName('*').length; }"""
# the look of the two rules rewritten: made-up boxes in their shapes
LOOK = """() => { const pad = (el) => parseFloat(getComputedStyle(el).marginTop);
  const w = document.createElement('div'); w.className = 'bk-actionbar'; w.innerHTML = '<details class="ab-why" open><summary>Why</summary><div class="ab-why-pop" role="note"><div class="none-ready">Made-up line one</div><div class="note">Made-up line two</div></div></details>';
  document.body.appendChild(w); const pop = w.querySelector('.ab-why-pop'), why = [pad(pop.children[0]), pad(pop.children[1])]; w.remove();
  const box = document.createElement('div'); box.id = 'confirmBox'; box.innerHTML = '<div class="cbx" role="dialog"><h2 id="cbxT">Made-up title</h2><div class="note">Made-up body</div><div class="row"><button class="btn">OK</button></div></div>';
  document.body.appendChild(box); const cbx = [pad(box.querySelector('.note')), pad(box.querySelector('.row'))]; box.remove();
  return {why, cbx}; }"""
WAIT_STAGED = "() => !document.querySelector('[data-staged-wait]') && !!document.querySelector('[data-ux2-adv-body]')"

def main():
    fx = firm(N, M); cloud = TS.FakeCloud(fx)
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    tmp = tempfile.mkdtemp(prefix="tallystyle-")
    try:
        with sync_playwright() as p:
            br = p.chromium.launch(args=["--disable-features=LocalNetworkAccessChecks,BlockInsecurePrivateNetworkRequests,PrivateNetworkAccessSendPreflights"])
            ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if os.environ.get("SHOT") else 1, service_workers="block")
            pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:300]))
            pg.add_init_script(TS.signin_script(fx, "localStorage.setItem('fincom:newlook:support@example.com', 'on');")); pg.add_init_script(WATCH)
            ctx.route("https://*.supabase.co/**", cloud.route)
            ctx.route("https://*.sentry.io/**", lambda r: r.fulfill(status=200, body="{}"))
            ctx.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
            ctx.route("http://127.0.0.1:*/**", TS.bridges("own253"))
            pg.goto("http://localhost:%d/#/today" % PORT, wait_until="domcontentloaded", timeout=120000)
            pg.wait_for_function(READY, timeout=90000)
            pg.wait_for_function("() => typeof LinkRec === 'object' && LinkRec.ready() && typeof TLight === 'object' && (TLight.st.devs || []).length > 0", timeout=60000)
            pg.wait_for_timeout(6000)
            cdp = ctx.new_cdp_session(pg)
            slow = lambda on: cdp.send("Emulation.setCPUThrottlingRate", {"rate": CPU if on else 1})
            side = lambda w: pg.click('#side [data-side="%s"]' % ("Clients' books" if w == "Tally" else w))   # (the sidebar's Tally item: Clients' books, 30-Dec-2026)
            def restyled(sel):
                path = os.path.join(tmp, "probe.json")
                br.start_tracing(page=pg, path=path, categories=["devtools.timeline"])
                try: n = pg.evaluate(PROBE, sel)
                finally: br.stop_tracing()
                ev = json.load(open(path)); ev = ev["traceEvents"] if isinstance(ev, dict) else ev
                counts = [int((e.get("args") or {}).get("elementCount") or 0) for e in ev if e.get("name") == "UpdateLayoutTree"]
                return n, max(counts + [0])
            def frames(go, settle=4500):
                pg.evaluate("() => { window.__lf.splice(0); }")
                slow(True)
                try: go(); pg.wait_for_timeout(settle)
                finally: slow(False)
                lf = pg.evaluate("() => window.__lf.splice(0)")
                return max([x["sl"] for x in lf] + [0]), sorted(lf, key=lambda x: -x["sl"])[:3]
            print("== FINCOM-APP-STAGING-Z: the Tally page of a large firm, Advanced (for support) open")
            ok(pg.evaluate("() => !!(window.FCNewLook && FCNewLook.on())") and not pg.evaluate("() => window.__lfNo || ''"), "the new look on; the browser gives long-animation-frame entries")
            side("Tally"); pg.wait_for_selector("[data-support-toggle]", timeout=30000); pg.wait_for_timeout(1500)
            pg.click("[data-support-toggle]"); pg.wait_for_function(WAIT_STAGED, timeout=60000); pg.wait_for_timeout(2500)
            els = pg.evaluate("() => document.getElementById('app').getElementsByTagName('*').length")
            ok(els >= 8000, "1. the Tally page with Advanced open: %d elements (at least 8,000)" % els)
            if os.environ.get("SHOT"):
                pg.evaluate("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(500); pg.screenshot(path=os.environ["SHOT"]); print("    saved", os.environ["SHOT"])
            for sel in (".tsupport-body", "#app"):
                n, c = restyled(sel)
                ok(n > 1000 and c <= PROBE_MAX, "2. Tally: an element put into %s (%d elements) and taken out: the browser restyles at most %d elements at a time (%d)" % (sel, n, PROBE_MAX, c))
            print("== sidebar: Clients, then Tally (Advanced kept open), at %gx" % CPU)
            got = []
            for k in range(TRIES):
                side("Clients"); pg.wait_for_timeout(3000)
                st, top = frames(lambda: side("Tally"), 6000); got.append(st)
                print("    try %d: the frames' style and layout at most %d ms; the longest %s" % (k + 1, st, json.dumps(top)))
                if st <= STYLE_MS: break
            ok(pg.evaluate("() => S.view + '/' + S.homeTab") == "home/tally" and pg.evaluate(WAIT_STAGED) and min(got) <= STYLE_MS,
               "3. Clients -> Tally: no frame's style and layout over %d ms at %gx (best %d ms; every try %s)" % (STYLE_MS, CPU, min(got), got))
            print("== a client's Books, Tally, Books, at %gx" % CPU)
            pg.evaluate("(c) => openCompany(c)", DOG); pg.wait_for_function("(c) => S.view === 'company' && S.coId === c && !S.loadingCo", arg=DOG, timeout=30000); pg.wait_for_timeout(2500)
            got = []
            for k in range(TRIES):
                a, ta = frames(lambda: side("Books")); where = pg.evaluate("() => S.view + '/' + S.tab")
                b, tb = frames(lambda: side("Tally"), 6000); where += " " + pg.evaluate("() => S.view + '/' + S.homeTab")
                c, tc = frames(lambda: side("Books")); where += " " + pg.evaluate("() => S.view + '/' + S.tab")
                got.append(max(a, b, c))
                print("    try %d (%s): Books %d ms, Tally %d ms, Books %d ms; the longest %s" % (k + 1, where, a, b, c, json.dumps(sorted(ta + tb + tc, key=lambda x: -x["sl"])[:3])))
                if got[-1] <= STYLE_MS: break
            ok(where == "company/books home/tally company/books" and min(got) <= STYLE_MS,
               "3. Books -> Tally -> Books: no frame's style and layout over %d ms at %gx (best %d ms; every try %s)" % (STYLE_MS, CPU, min(got), got))
            n, c = restyled("#app")
            ok(n > 100 and c <= PROBE_MAX, "2. Books: an element put into #app (%d elements) and taken out: the browser restyles at most %d elements at a time (%d)" % (n, PROBE_MAX, c))
            lk = pg.evaluate(LOOK)
            ok(lk["why"] == [0, 6] and lk["cbx"][0] == 20, "4. the look kept: the action bar's why lines %s px apart (0, 6), the confirm box's text %s px under its title (20)" % (lk["why"], lk["cbx"][0]))
            # Settings' cards: the line under a card's title pulled up to it (-8 px), as before
            pg.evaluate("() => goSettings('firm')"); pg.wait_for_selector(".setcard h3 + .note", timeout=20000); pg.wait_for_timeout(500)
            st = pg.evaluate("() => Array.from(document.querySelectorAll('.setcard h3 + .note')).map((n) => [n.previousElementSibling.textContent.slice(0, 30), getComputedStyle(n).marginTop, getComputedStyle(n).marginBottom])")
            ok(st and all(x[1] == "-8px" and x[2] == "12px" for x in st), "4. Settings: each card's line under its title 8 px up, 12 px under it (%s)" % st[:4])
            br.close()
    finally:
        srv.shutdown()
        try:
            for f in os.listdir(tmp): os.unlink(os.path.join(tmp, f))
            os.rmdir(tmp)
        except OSError: pass
    errs = [e for e in errors if "supabase" not in e.lower()]
    ok(not errs, "no page errors %s" % errs[:3])
    print("all passed" if not fails else "%d FAILED" % len(fails))
    sys.exit(1 if fails else 0)
main()
