"""python3 run_tally_mine_page.py - next-fix-tally-mine-1229 on the page (the owner: "if monu has opened fincom and tally
and connected it then it should show green over it..but if zeeshan has opened fincom but he has not opened tally then it
should show red"; staging: "even after connecting it shows red"). The top bar's Tally sign is THIS person's own bridge's:
  1. their own bridge heard now with a company open in their Tally, while this browser's own request to the bridge
     fails (its /status not answered: "Bridge stopped" below): green Connected, never red "Tally is not answering"
     (the code before the fix: red); the client of that company: green
  2. their Tally open, the client's company not (open only in another login's Tally): the top bar's green (the owner,
     30-Dec-2026: "why orange if it is connected"), the company to open in its line
  3. their own Tally closed: red, with the plain reason, on the firm's pages and for a client open in another login's
     Tally (never green from that login's)
Two made-up bridges of one firm (run_tally_own_status.py's): staff A's and the owner's (this browser's, found here before).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_tally_mine_page.py"""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import run_tally_own_status as O
from run_link_record import SETUP, ALPHA, ITS, CA, CE, CLIENTS, ME, Q
SITE = os.environ.get("TDSDESK_SITE", os.path.join(O.HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MINE_PORT") or 8531)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
# this browser holds its bridge's key, and its own request to it fails (not answered): Bridge.st "down"
DOWN = """() => { const c = Object.assign({}, Bridge.cfg(), {key: 'made-up-key', bridgeId: 'go-o', url: 'http://127.0.0.1:9102'});
  Bridge.cfg = () => c; Bridge.on = () => true; Bridge.up = () => false; Bridge.refresh = async () => Bridge.st; Bridge.call = async () => { throw {code: 'bridge_down', message: 'not answered'}; };
  Bridge.st = {state: 'down', sessions: [], open: [], at: Date.now(), error: 'not answered'}; }"""

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}); pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json",
            body=json.dumps({"setup": {"version": "2.5.11", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.11.exe", "sha256": "ab" * 32}})))
        pg.route("http://127.0.0.1:9*/**", lambda r: r.abort())
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.wait_for_function("() => typeof LinkRec === 'object' && typeof LinkWord === 'function'", timeout=30000)
        pg.evaluate(O.PREP, [{"id": "go-o", "port": 9102, "user": O.PCO + "\\" + O.UO}])
        E = lambda js, *a: pg.evaluate(js, *a)
        def scene(s):
            E(SETUP, [s, "owner", ME, CLIENTS]); E(DOWN)
            E("() => { S.view = 'home'; S.homeTab = 'dashboard'; if (typeof TallySteady === 'object') { TallySteady.reset(); TallySteady.now(); } render(); }"); pg.wait_for_timeout(900)
            pg.wait_for_function("() => window.FCOwn && FCOwn.state().state !== 'checking'", timeout=20000); pg.wait_for_timeout(300)
        def icon():
            return E("(s) => { const e = document.querySelector(s), d = e && e.querySelector('.tsign-dot'); return e ? {state: e.getAttribute('data-tally-icon'), cls: e.className, label: e.getAttribute('aria-label') || '', dot: getComputedStyle(d).backgroundColor} : null; }", O.ICON)
        client = lambda cid: (E("(c) => { openCompany(c); S.view = 'company'; S.tab = 'dash'; render(); }", cid), pg.wait_for_timeout(1300))
        red = lambda i: bool(i) and " off" in " " + i["cls"] and i["state"] == "needs"

        print("== 1. own bridge heard, Alpha open in their Tally, this browser's request to the bridge not answered")
        scene(O.store(own_open=[ALPHA], own_tally="open"))
        h = E("() => tallyHere(null).code")
        ok(h == "stopped", "1. (this browser's own request fails: tallyHere says %s)" % h)
        i = icon()
        ok(i and i["state"] == "linked" and "Connected" in i["label"] and not red(i), "1. the firm's pages: green Connected, not red (%s)" % i)
        client(CA); i = icon()
        ok(i and i["state"] == "linked" and "Connected to Tally" in i["label"], "1. Alpha's client: green, Connected to Tally (%s)" % i)
        print("== 2. their Tally open, the client's company not (open only in A's Tally)")
        client(CE); i = icon()
        ok(i and i["state"] == "linked" and re.search(r"Connected — Your Tally is connected\. Open .+ in your Tally to read or post", i["label"]) and not re.search(r"another company|not connected", i["label"].lower()), "2. green as the top bar, the company to open in its line (%s)" % i)
        print("== 3. their own Tally closed")
        scene(O.store(own_open=[], own_tally="closed"))
        i = icon()
        ok(red(i) and re.search(r"Tally not open|not open", i["label"]), "3. the firm's pages: red, the plain reason (%s)" % i)
        ok(not re.search(r"PC-STAFF|staffa|PC-OWN|ownero", i["label"]), "3. no computer name or Windows login in its words")
        client(CA); i = icon()
        ok(red(i) and "Connected" not in i["label"], "3. a client open only in A's Tally: red for this person, never green from A's (%s)" % i)
        E("() => document.querySelector('header.top [data-tally-icon]').click()"); pg.wait_for_timeout(900)
        n = E("() => [document.querySelectorAll('.tally-pop [data-tally-pop-act=check]').length, document.querySelectorAll('.tally-pop [data-tally-pop-recheck]').length]")
        ok(n == [1, 0], "3. its popover offers one Check again, no second one (%s)" % n)
        E("() => { const b = document.querySelector('header.top [data-tally-icon]'); if (document.querySelector('.tally-pop')) b.click(); }"); pg.wait_for_timeout(400)
        E("() => { S.view = 'home'; S.homeTab = 'dashboard'; render(); }"); pg.wait_for_timeout(900)
        E("() => document.querySelector('header.top [data-tally-icon]').click()"); pg.wait_for_timeout(900)
        n = E("() => [document.querySelectorAll('.tally-pop [data-tally-pop-act=check]').length, document.querySelectorAll('.tally-pop [data-tally-pop-recheck]').length]")
        ok(n[0] == 1 and n[1] == 0, "3. the firm's pages: the popover offers one Check again (%s)" % n)
        ok(not errors, "no page errors (%s)" % errors[:3])
        br.close()
    print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)

if __name__ == "__main__":
    main()
