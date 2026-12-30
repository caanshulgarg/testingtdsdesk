"""python3 run_pop_match.py - next-fix-pop-match (06-Dec-2026; the owner: on a laptop with no FinCom Bridge of its own,
the browser's leave to reach this computer "denied", the Tally page said "Step 1: Allow this site to reach apps on this
computer" while the top Tally sign's pop-up said "No Tally on this computer / Download FinCom for Tally": the two
disagreed). The pop-up says what the Tally page's step 1 says there: the same cause, said once, and the same one next
step (Check again, Show me how for the steps by hand, Open Tally page). Made-up data (tests/run_local_allow.py fixtures:
SRV9, zara, lina: the office's bridges, other logins' never this browser's).
  M1 "denied", no bridge of its own, the office's bridge answering / Tally with no company / silent 45 min: the Tally page
     is at step 1 with "Allow this site to reach apps on this computer"; the pop-up says that sentence too, once; never
     "No Tally on this computer", never a Download as its action; Check again, Show me how (the steps by hand, which Hide
     hides), Open Tally page; no computer's name and no other person's login; the sign's tooltip says it too
  M2 the one blocked decision is not widened: Bridge.leaveOff() stays false there (run_local_allow_r5 L1: the Post sign,
     the client's sign and the panel keep what FinCom's cloud knows)
  M3 "prompt" and "granted" with no bridge of its own: the pop-up as before ("No Tally on this computer", Download FinCom
     for Tally, Open Tally page; no Allow, no Check again), the office's bridge answering or silent
  M4 "denied" with a bridge of its own (paired): as before, the leave's pop (Check again, Show me how)
  M5 390 wide, "denied", no bridge of its own: the pop-up fits the screen and says the same
PM_LOOKS=new,old (default new). TDSDESK_SITE=../app/dist-test python3 run_pop_match.py"""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
import run_local_allow as LA
import run_local_allow_r5 as R5
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_PORT", "9679"))
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
SENT = "Allow this site to reach apps on this computer"
NAMES = re.compile(r"SRV9|zara|lina|hari", re.I)   # (the client "Made-up Zara Traders" is not on the firm's pages' pop)

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        for look in os.environ.get("PM_LOOKS", "new").split(","):
            run(br, look, 1366)
        run(br, "new", 390)
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

def run(br, look, width):
    print("\n######## %s look, %d wide" % (look, width))
    pg = br.new_page(viewport={"width": width, "height": 768 if width > 500 else 844}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route(re.compile(r".*sentry.*", re.I), lambda r: r.abort())
    pg.add_init_script(LA.PERM)
    pg.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % ("on" if look == "new" else "off"))
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LA.LATEST)))
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), lambda r: r.abort("failed"))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.set_default_timeout(8000)
    E = lambda js, *a: pg.evaluate(js, *a)
    txt = lambda sel: re.sub(r"\s+", " ", " ".join(pg.locator(sel).all_inner_texts())).strip()
    def scene(devs, perm, rec="none", pub=True, wait=4000):
        E("(v) => window.__permSet(v)", perm)
        E(T.SETUP, [devs, LA.comps(devs[0]["id"]) if devs else [], [], "owner", LA.CLIENTS, True, LA.BOOKS])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []]); E(TS.FORGET)
        E("""(rec) => { try { localStorage.removeItem('tdsdesk:bridge'); localStorage.removeItem(LocalOwner.P + 'keptbridge'); localStorage.removeItem(LocalOwner.P + 'ownbridge'); } catch (e) {}
          const c = {paired: {key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}}[rec];
          Bridge.setCfg(c || {key: '', bridgeId: '', url: 'http://127.0.0.1:9100'});
          Bridge.st = {state: 'off', sessions: [], open: [], at: Date.now(), error: ''}; }""", rec)
        E("(pub) => { const L = FCTallySimple.LOCALB; Object.assign(L, {list: null, busy: false, at: 0, ports: '', sig: '', n: 1, perm: undefined, noBox: false, pubPage: pub}); FCTallySimple.rescanLocal(); }", pub)
        E("() => Bridge.on() ? Bridge.refresh(true).catch(() => {}) : null")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; S.tallyTab = 'computers'; S.tallyPanel = 0; navHome('tally'); }")
        pg.wait_for_timeout(wait)
    def openpop():
        E("() => { S.view = 'home'; S.coId = null; S.tallyPanel = 0; navHome('clients'); }"); pg.wait_for_timeout(1300)
        pg.click("[data-tally-icon]"); pg.wait_for_timeout(1500)
    popt = lambda: E("() => { const e = document.querySelector('.tally-pop'); return e ? e.innerText.replace(/\\s+/g, ' ').trim() : ''; }")
    acts = lambda: E("() => [...document.querySelectorAll('.tally-pop button, .tally-pop a')].filter((x) => x.offsetParent !== null).map((x) => x.textContent.trim())")
    OFFICE = (("answering", lambda: R5.zara("ago:0.5", "open")), ("no company open", lambda: R5.zara("ago:0.5", "notopen")), ("silent 45 min", lambda: R5.zara("ago:45", "open")))
    if width < 500:
        print("== M5. 390 wide, 'denied', no bridge of its own")
        scene(R5.zara("ago:0.5", "open"), "denied")
        openpop(); t = popt()
        box = E("() => { const e = document.querySelector('.tally-pop'); if (!e) return null; const r = e.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right), innerWidth, document.documentElement.scrollWidth]; }")
        ok(SENT in t and "No Tally on this computer" not in t, "M5 390: the pop says the Tally page's step 1 (%s)" % t[:240])
        ok(bool(box) and box[0] >= 0 and box[1] <= box[2] and box[3] <= box[2], "M5 390: the pop fits the screen, no sideways scroll (%s)" % box)
        pg.close(); return
    print("== M1. 'denied', no bridge of its own: the pop says the Tally page's step 1")
    for nm, devs in OFFICE:
        scene(devs(), "denied")
        now = txt("#app [data-tsm-now]"); hook = E("() => { const e = document.querySelector('#app [data-tsm-guide]'); return e ? [e.getAttribute('data-tsm-guide'), e.getAttribute('data-tsm-hook')].join('/') : ''; }")
        ok(hook == "1/blocked" and SENT in now, "M1 %s: the Tally page is at step 1, the browser's leave (%s: %s)" % (nm, hook, now[:160]))
        lo = E("() => Bridge.leaveOff()")
        ok(lo is False, "M2 %s: the one blocked decision is not widened (Bridge.leaveOff %s)" % (nm, lo))
        openpop(); t, a = popt(), acts()
        word = txt(".tally-pop [data-tally-pop-word]"); line = txt(".tally-pop [data-tally-pop-line]")
        ok("No Tally on this computer" not in t and not any("Download" in x for x in a), "M1 %s: the pop never says 'No Tally on this computer' with a Download (%s | %s)" % (nm, a, t[:240]))
        ok(SENT in line and t.count("reach apps on this computer") == 1 and t.count("Step 1") == 1, "M1 %s: the pop's line is the page's step 1, said once (word %r, line %r)" % (nm, word, line))
        ok(word == "Not connected", "M1 %s: the pop's word is 'Not connected' (%r)" % (nm, word))
        ok(a == ["Check again", "Show me how", "Open Tally page"], "M1 %s: one next step: Check again, Show me how, Open Tally page (%s)" % (nm, a))
        ok(not NAMES.search(t), "M1 %s: no computer's name, no other person's login (%s)" % (nm, t[:240]))
        tip = E("() => document.querySelector('[data-tally-icon]').getAttribute('aria-label')")
        ok(SENT in tip and "No Tally" not in tip and not NAMES.search(tip), "M1 %s: the sign's tooltip says it too (%s)" % (nm, tip))
        how = ".tally-pop [data-tally-pop-how-allow]"
        if pg.locator(how).count():
            pg.click(how); pg.wait_for_timeout(400)
            st = txt(".tally-pop [data-tsm-allow-steps]")
            ok("Site settings" in st and "choose Allow" in st, "M1 %s: Show me how shows the steps by hand (%s)" % (nm, st[:200]))
            pg.click(how); pg.wait_for_timeout(300)
            ok(not pg.locator(".tally-pop [data-tsm-allow-steps]").count(), "M1 %s: Hide hides them" % nm)
        else: ok(False, "M1 %s: the pop has Show me how" % nm)
        ck = ".tally-pop [data-tally-pop-act=check]"
        if pg.locator(ck).count():
            pg.click(ck); pg.wait_for_timeout(5000); t2 = popt()
            ok(SENT in t2 and "No Tally on this computer" not in t2 and not NAMES.search(t2), "M1 %s: after Check again, still that one cause (%s)" % (nm, t2[:260]))
        pg.click(".tally-pop [data-tally-pop-page]"); pg.wait_for_timeout(1500)
        ok(SENT in txt("#app [data-tsm-now]"), "M1 %s: Open Tally page goes to the page's step 1" % nm)
    print("== M3. 'prompt' and 'granted', no bridge of its own: the pop as before")
    for perm in ("prompt", "granted"):
        for nm, devs in (OFFICE[0], OFFICE[2]):
            scene(devs(), perm)
            openpop(); t, a = popt(), acts()
            # (bridgeup, 30-Dec-2026, the owner's approved design: the Download with its version, how to start one already
            # installed, and Check again)
            ok(t == "No Tally on this computer Download FinCom Bridge " + LA.LATEST["setup"]["version"] + " Installs just for you, no administrator needed. Already installed? Open FinCom Bridge from the Start menu. Check again Open Tally page"
               and a == ["Download FinCom Bridge " + LA.LATEST["setup"]["version"], "Check again", "Open Tally page"],
               "M3 %s, %s: the pop as before (%s | %s)" % (perm, nm, a, t[:240]))
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    print("== M4. 'denied' with a bridge of its own (paired): the leave's pop as before")
    scene(R5.zara("ago:31", "open"), "denied", "paired", None)
    openpop(); t, a = popt(), acts()
    ok(E("() => Bridge.leaveOff()") is True and "Check again" in a and "Show me how" in a and not any("Download" in x for x in a) and "No Tally" not in t, "M4 denied/paired: Check again and Show me how (%s | %s)" % (a, t[:260]))
    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    print("== M6. Check again's answer goes when the permission changes (no second cause left in the pop)")
    for nm, devs, rec in (("no bridge of its own", lambda: R5.zara("ago:0.5", "open"), "none"), ("paired", lambda: R5.zara("ago:31", "open"), "paired")):
        for to in ("granted", "prompt"):
            scene(devs(), "denied", rec, None if rec == "paired" else True)
            openpop(); pg.click(".tally-pop [data-tally-pop-act=check]"); pg.wait_for_timeout(1500); t0 = popt()
            ok("Checked" in t0, "M6 %s: Check again says what it found (%s)" % (nm, t0[:200]))
            E("(v) => window.__permSet(v)", to); pg.wait_for_timeout(2500); t = popt()
            ok("Checked" not in t and "still may not reach" not in t, "M6 %s, denied -> %s: the answer of the earlier check is gone (%s)" % (nm, to, t[:240]))
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    pg.close()

if __name__ == "__main__":
    main()
