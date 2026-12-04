"""python3 run_local_allow.py - FinCom Bridge and Tally are fine, only the browser may not reach 127.0.0.1 (next-fix-local-allow,
04-Dec-2026; the owner, on a shared Windows server: "<login>'s computer is not connecting with Tally.. still the same problem",
while FinCom's cloud heard that login's FinCom Bridge every 30 s with its Tally open and a company in it).
Made-up shared computer SRV9 with three Windows logins, each with its own FinCom Bridge 2.5.23 and computer key: zara (this
browser's: Tally open on port 2512 with MADE-UP ZARA TRADERS), hari (his Tally's port 2512 is used by zara's Tally, own port
9086) and lina (connected). Loopback requests fail the way Chrome fails them when the site may not reach this computer (the
request never answers: net::ERR_FAILED, a TypeError in fetch), and the permission says so (loopback-network /
local-network-access: denied). Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_local_allow.py
   1. this browser was paired with zara's bridge before, and FinCom's cloud heard it a moment ago: the page says connected
      with the company (no "step 1 of 6", no Download), the browser's permission at most once, as one optional line with
      "Show me how" (3 numbered steps), never a blocker; the client's Tally sign is not "Bridge stopped" and posting goes
      through FinCom's cloud;
   2. never paired here, permission denied: one step-1 card, its sentence once, numbered sub-steps, no Download while the
      cloud hears the firm's bridges; the other logins' list folded under "More (for support)";
   2b. never paired here, permission not asked yet ("prompt"): step 1's Allow asks the browser (a request to 127.0.0.1);
   3. permission granted and zara's bridge answers: step 1 done, as before;
   4. FinCom Bridge truly not running / not installed (permission granted, nothing answers, no bridge heard): today's step
      1 with Download FinCom Bridge.
Both looks, 1366 and 1500 wide. SHOTS=<dir> saves screenshots as <dir>/<SHOT_TAG>-<look>-<width>-<scene>.png."""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_PORT", "9673"))
SHOTS, TAG = os.environ.get("SHOTS", ""), os.environ.get("SHOT_TAG", "after")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
PC = "SRV9"
ZCO = "MADE-UP ZARA TRADERS"
LCO = "MADE-UP LINA EXPORTS"
LATEST = {"setup": {"version": "2.5.23", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.23.exe", "sha256": "ab" * 32}}
# Chrome's Local Network Access permission (145+: loopback-network; 142-144: local-network-access); window.__permSet(v)
PERM = """(() => { const all = []; window.__permState = 'denied';
  const q0 = navigator.permissions && navigator.permissions.query ? navigator.permissions.query.bind(navigator.permissions) : null;
  window.__permSet = (v) => { window.__permState = v; all.forEach((s) => { s.state = v; const e = new Event('change'); try { s.dispatchEvent(e); } catch (x) {} }); };
  if (navigator.permissions) navigator.permissions.query = (d) => { if (d && /local-network|loopback/.test(d.name)) { const s = new EventTarget(); s.state = window.__permState; s.name = d.name; all.push(s); return Promise.resolve(s); }
    return q0 ? q0(d) : Promise.reject(new Error('no')); }; })()"""

def zara_dev():
    beat = {"bridgePort": 9101, "windowsUser": PC + "\\zara", "tallyPort": 2512, "version": "2.5.23"}
    d = T.dev(7, PC, "zara", tally="open", opened=(ZCO,), version="2.5.23", rec=(ZCO,), beat=beat,
              ports=[{"port": 2512, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open", "ms": 300}])
    d["info"]["bridges"]["go-7"].update({"tallyPort": 2512, "bridgePort": 9101}); return d
def hari_dev():
    off = {"reason": "clash", "heldBy": "otherUser", "heldUser": "zara", "want": 2512, "ownPort": 9086, "shared": True, "iniKind": "exeFolder"}
    beat = {"bridgePort": 9102, "windowsUser": PC + "\\hari", "tallyWhy": "connection off", "tallyOff": off, "tallyPort": 2512, "version": "2.5.23",
            "tallyConnectSay": "Your TallyPrime's port 2512 is used by zara's Tally."}
    return T.dev(8, PC, "hari", tally="closed", opened=(), version="2.5.23", rec=(), beat=beat,
                 ports=[{"port": 2512, "ok": False, "skipped": True, "n": 0, "error": "Tally of zara", "reason": "another user"}])
def lina_dev():
    d = T.dev(6, PC, "lina", tally="open", opened=(LCO,), version="2.5.23", rec=(LCO,), beat={"bridgePort": 9103, "windowsUser": PC + "\\lina", "tallyPort": 9050},
              ports=[{"port": 9050, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open"}])
    d["info"]["bridges"]["go-6"]["tallyPort"] = 9050; return d
def comps(dev_id):
    return [{"company": ZCO, "client_id": "NAME:Made-up Zara Traders", "device_id": dev_id, "gstin": "", "last_seen": "ago:1"}]
CLIENTS = ["Made-up Zara Traders", "Made-up Client Two"]
BOOKS = {"Made-up Zara Traders": [{"book": "bk-zara", "company": ZCO, "from": "2026-04-01", "to": "2026-12-03", "entries": 120, "days": 247}]}
PING = lambda port, user, bid: {"ok": True, "bridge": "FinCom Tally Bridge", "version": "2.5.23", "impl": "go", "runMode": "user", "pid": 4321, "loopSec": 3, "yours": True,
                                "windowsUser": user, "bridgePort": port, "port": port, "tallyPorts": [2512], "tallyPortsUnknown": [], "sameSession": True, "bridgeId": bid}
SENT = re.compile(r"reach apps on this computer", re.I)

def run(br, look, width):
    print("\n######## %s look, %d wide" % (look, width))
    pg = br.new_page(viewport={"width": width, "height": 900}, device_scale_factor=1); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" and "could not be drawn" in m.text else None)
    pg.add_init_script(PERM)
    pg.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % ("on" if look == "new" else "off"))
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
    # 127.0.0.1: what answers (window-independent: the scene's dict), else the request fails as a blocked one does
    LOOP = {"pings": {}, "asked": []}
    def loop(route):
        u = route.request.url; LOOP["asked"].append(u)
        m = re.match(r"http://127\.0\.0\.1:(\d+)/ping", u)
        j = LOOP["pings"].get(m.group(1)) if m else None
        if j: route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps(j))
        elif LOOP.get("hold"): LOOP.setdefault("held", []).append(route)   # Chrome holds it while it asks the person ("prompt")
        else: route.abort("failed")
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), loop)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.set_default_timeout(8000)
    E = lambda js, *a: pg.evaluate(js, *a)
    n = lambda sel: pg.locator(sel).count()
    txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
    attr = lambda sel, a: pg.get_attribute(sel, a) if pg.locator(sel).count() else None
    G = "#app [data-tsm-guide]"
    ok(E("() => !!(window.FCNewLook && window.FCNewLook.on())") == (look == "new"), "the %s look is on" % look)
    def scene(devs, perm, paired, pings=None):
        E("(v) => window.__permSet(v)", perm)
        E(T.SETUP, [devs, comps(devs[0]["id"]) if devs else [], [], "owner", CLIENTS, True, BOOKS])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []])
        E(TS.FORGET)
        LOOP["pings"] = pings or {}; LOOP["asked"].clear()
        # paired: this browser's key for zara's bridge; remembered: zara's bridge found here before (no key); signedout: the
        # key forgotten at sign-out (bridge 2.5.16), its bridge id and address kept
        E("""(paired) => { try { localStorage.removeItem('tdsdesk:bridge'); } catch (e) {}
          const c = {paired: {key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}, signedout: {key: '', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}}[paired];
          Bridge.setCfg(c || {key: '', bridgeId: '', url: 'http://127.0.0.1:9100'});
          if (paired === 'remembered') localStorage.setItem(LocalOwner.P + 'ownbridge', JSON.stringify({id: 'go-7', port: 9101, user: 'SRV9\\zara'}));
          Bridge.st = {state: 'off', sessions: [], open: [], at: Date.now(), error: ''}; }""", paired)
        E("() => { const L = FCTallySimple.LOCALB; Object.assign(L, {list: null, busy: false, at: 0, ports: '', sig: '', n: 1, perm: undefined}); FCTallySimple.rescanLocal(); }")
        E("() => Bridge.on() ? Bridge.refresh(true).catch(() => {}) : null")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; S.tallyTab = 'computers'; navHome('tally'); }")
        pg.wait_for_timeout(4500)
    def body(): return re.sub(r"\s+", " ", pg.inner_text("#app")).strip()
    def dl_shown(): return E("() => [...document.querySelectorAll('#app a, #app button')].filter((e) => /Download FinCom Bridge/.test(e.textContent) && e.offsetParent !== null).length")
    def shot(name):
        if not SHOTS: return
        os.makedirs(SHOTS, exist_ok=True)
        E("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(300)
        path = os.path.join(SHOTS, "%s-%s-%d-%s.png" % (TAG, look, width, name))
        pg.screenshot(path=path, full_page=False); print("  shot " + path)
    devs = [zara_dev(), hari_dev(), lina_dev()]
    def one(how):
        b = body()
        ok(attr("#app [data-tally-simple]", "data-tsm-own") == "ok", "1 " + how + ". its own Tally is known from FinCom's cloud (%s)" % attr("#app [data-tally-simple]", "data-tsm-own"))
        ok(txt("#app [data-tsm-top-title]") == "Connected to Tally", "1 " + how + ". the top says connected (%s)" % txt("#app [data-tsm-top-title]"))
        ok("1 company open" in txt("#app [data-tsm-top-sub]") or ZCO in b, "1 " + how + ". with the company (%s)" % txt("#app [data-tsm-top-sub]"))
        ok("step 1 of 6" not in b and "Not connected yet" not in b, "1 " + how + ". no 'Not connected yet: step 1 of 6'")
        ok(dl_shown() == 0, "1 " + how + ". no Download FinCom Bridge (%d)" % dl_shown())
        ok(len(SENT.findall(b)) <= 1, "1 " + how + ". the permission sentence at most once (%d)" % len(SENT.findall(b)))
        q = "#app [data-tsm-allow-opt]"
        ok(n(q) == 1 and "For faster updates" in txt(q) and n(q + " [data-tsm-allow-how]") == 1, "1 " + how + ". one optional line with Show me how (%s)" % txt(q))
        ok(n(q + " [data-tsm-allow-steps] li") == 0, "1 " + how + ". the how is folded until asked")
        if n(q + " [data-tsm-allow-how]"):
            pg.click(q + " [data-tsm-allow-how]"); pg.wait_for_timeout(300)
            lis = E("(s) => [...document.querySelectorAll(s)].map((e) => e.textContent)", q + " [data-tsm-allow-steps] li")
            ok(len(lis) == 3 and any("Site settings" in x for x in lis) and any(re.search("Apps on device|Local network access", x) for x in lis), "1 " + how + ". Show me how: 3 numbered steps with Chrome's words (%s)" % lis)
        ok(n("#app [data-nl-tally-status]") == 0 or attr("#app [data-nl-tally-status]", "data-nl-tally-status") == "ok", "1 " + how + ". the new look's status line: connected")
        h = E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); const r = tallyHereNow(co); return [r.code, r.level, r.label]; }")
        ok(h[0] == "ready" and h[1] == "ok", "1 " + how + ". the client's Tally sign: ready, never 'Bridge stopped' (%s)" % h)
        v = E("async () => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); await TCloud.status(co.id, true); return TCloud.has(co.id); }")
        ok(v is True, "1 " + how + ". posting this client goes through FinCom's cloud (TCloud.has)")
        shot("1-" + how + "-blocked")


    for how in ("paired", "remembered", "signedout"):
      print("== 1. %s before, local reach blocked, the cloud heard this browser's bridge with Tally open" % how)
      scene(devs, "denied", how)
      one(how)

    print("== 2. never paired here, permission denied, the cloud hears the firm's bridges")
    scene(devs, "denied", "")
    b = body()
    ok(attr(G, "data-tsm-guide") == "1" and attr(G, "data-tsm-hook") == "blocked", "2. step 1, blocked (%s %s)" % (attr(G, "data-tsm-guide"), attr(G, "data-tsm-hook")))
    ok(len(SENT.findall(b)) == 1, "2. the sentence once on the page (%d): %s" % (len(SENT.findall(b)), b[:600]))
    subs = E("() => [...document.querySelectorAll('#app [data-tsm-guide] [data-tsm-allow-steps] li')].map((e) => e.textContent)")
    ok(len(subs) >= 4 and "Site settings" in " ".join(subs) and "Check again" in subs[-1], "2. numbered sub-steps (%s)" % subs)
    ok(dl_shown() == 0, "2. no Download while FinCom's cloud hears the firm's bridges (%d)" % dl_shown())
    ok(b.count("Not connected yet") <= 1, "2. 'Not connected yet' at most once (%d)" % b.count("Not connected yet"))
    ok(n(G + " details[data-tsm-more] [data-tsm-cloud-knows]") == 1 and attr(G + " details[data-tsm-more]", "open") is None, "2. the logins' list folded under More (for support)")
    ok("Tally’s port 2512 is used by" not in b, "2. nothing of another login said while folded")
    pg.click("#app [data-tsm-top-check]"); pg.wait_for_timeout(3500)
    b = body()
    ok(len(SENT.findall(b)) == 1 and n("#app [data-tsm-top-checked]") == 1, "2. after Check again: still once (%d): %s" % (len(SENT.findall(b)), txt("#app [data-tsm-top-checked]")))
    shot("2-unpaired-denied")

    print("== 2b. never paired, permission not asked yet: Allow asks the browser")
    LOOP["hold"] = True
    scene(devs, "prompt", ""); pg.wait_for_timeout(1500)
    ok(attr(G, "data-tsm-hook") == "ask" and n(G + " [data-tsm-go=allow]") == 1, "2b. step 1 asks to allow, with Allow (%s)" % attr(G, "data-tsm-hook"))
    ok(dl_shown() == 0, "2b. no Download while the cloud hears the firm's bridges")
    LOOP["asked"].clear()
    if n(G + " [data-tsm-go=allow]"): pg.click(G + " [data-tsm-go=allow]"); pg.wait_for_timeout(1500)
    ok(any("/ping" in u for u in LOOP["asked"]), "2b. Allow sent a request to 127.0.0.1, which brings up the browser's own question (%d)" % len(LOOP["asked"]))
    shot("2b-unpaired-prompt")
    LOOP["hold"] = False
    for r in LOOP.pop("held", []):
        try: r.abort("failed")
        except Exception: pass

    print("== 3. permission granted, zara's bridge answers: as before")
    scene(devs, "granted", "", {"9101": PING(9101, PC + "\\zara", "go-7")})
    ok(attr(G, "data-tsm-guide") != "1" and (n("#app [data-tsm-step='1'][data-tsm-state=done]") >= 1 or txt("#app [data-tsm-top-title]") == "Connected to Tally"), "3. step 1 done (%s %s)" % (attr(G, "data-tsm-guide"), txt("#app [data-tsm-top-title]")))
    ok(n("#app [data-tsm-allow-opt]") == 0, "3. no permission line")
    shot("3-granted")

    print("== 4. FinCom Bridge not installed: today's step 1 with Download")
    scene([], "granted", "")
    ok(attr(G, "data-tsm-guide") == "1" and attr(G, "data-tsm-hook") in ("first", "nothing", "none"), "4. step 1 (%s %s)" % (attr(G, "data-tsm-guide"), attr(G, "data-tsm-hook")))
    ok(dl_shown() >= 1, "4. Download FinCom Bridge shown (%d)" % dl_shown())
    shot("4-not-installed")
    pg.close()

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        for look in ("new", "legacy"):
            for w in (1366, 1500): run(br, look, w)
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

if __name__ == "__main__":
    main()
