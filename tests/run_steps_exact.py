"""python3 run_steps_exact.py - Connect Tally's six steps tell the exact problem (next-fix-steps-exact, 03-Dec-2026; the
owner, on a shared Windows server where the page said "This browser does not let FinCom reach FinCom Bridge" and stayed so
after Allow: "it should go to another step and tell the exact problem").
Made-up computer PC7 with three Windows logins, each with its own FinCom Bridge and its own computer key: asha (this
browser's) and meena, whose Tally ports 9053 are held by ravi's Tally (bridge 2.5.16's tallyOff "clash", shared tally.ini),
and ravi (connected). Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_steps_exact.py
   1. the browser's leave to reach this computer refused (loopback-network denied), nothing answers: step 1 names what
      Chrome shows today (Site settings > Apps on device) and the older label (Local network access); under it, what
      FinCom's cloud last heard from each Windows login of PC7 (a shared computer only: 1b), in plain words, never saying which login is this browser's,
      never another login's company, and no step after 1 done;
   2. the person allows it (the permission's change event, no reload, no Check again): this browser finds asha's bridge
      (2.5.16, older than the newest) and the steps move on: step 1 done, step 3 says the port clash with asha's own port
      9054 (Copy 9054);
   3. the same allowed scene from the start (Check again path): the same step 3;
   4. "FinCom Bridge restarted itself" is not said for a bridge Windows ended with the login (exit code 1073807364 =
      0x40010004, back 11 hours later); it is still said for a real crash that came back in minutes.
SHOTS=<dir> also saves screenshots (deviceScaleFactor 2) of 1 and 2 as <dir>/<SHOT_TAG>-1-blocked.png, -2-allowed.png."""
import os, re, sys, json, threading, functools, http.server, datetime
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_PORT", "9661"))
SHOTS, TAG = os.environ.get("SHOTS", ""), os.environ.get("SHOT_TAG", "after")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
PC = "PC7"
UA, UR, UM = PC + "\\asha", PC + "\\ravi", PC + "\\meena"
RAVI_CO = "MADE-UP RAVI TRADING CO"     # ravi's company: never shown as anyone else's
LATEST = {"setup": {"version": "2.5.18", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.18.exe", "sha256": "cd" * 32}}
SAY = lambda own: ("Your TallyPrime's port 9053 is used by ravi's Tally; every Windows login here shares TallyPrime's settings: ask the computer's "
                   "administrator to give each login its own TallyPrime folder and port (yours: %d)." % own)
# Chrome's Local Network Access (145+: loopback-network and local-network; 142-144: local-network-access). Each query gives
# its own status object (an EventTarget, as in Chrome); window.__permSet(state) changes them all and fires "change"
PERM = """(() => { const all = []; window.__permState = 'denied';
  const q0 = navigator.permissions && navigator.permissions.query ? navigator.permissions.query.bind(navigator.permissions) : null;
  window.__permSet = (v) => { window.__permState = v; all.forEach((s) => { s.state = v; const e = new Event('change'); try { s.dispatchEvent(e); } catch (x) {} if (typeof s.onchange === 'function') s.onchange(e); }); };
  if (navigator.permissions) navigator.permissions.query = (d) => { if (d && /local-network|loopback/.test(d.name)) { const s = new EventTarget(); s.state = window.__permState; s.name = d.name; s.onchange = null; all.push(s); return Promise.resolve(s); }
    return q0 ? q0(d) : Promise.reject(new Error('no')); }; })()"""

def clash_dev(n, user, own, bport):
    off = {"reason": "clash", "heldBy": "otherUser", "heldUser": "ravi", "want": 9053, "ownPort": own, "shared": True, "iniKind": "exeFolder"}
    beat = {"bridgePort": bport, "windowsUser": PC + "\\" + user, "tallyWhy": "connection off", "tallyOff": off, "tallyConnectSay": SAY(own), "tallyPort": 9053}
    return T.dev(n, PC, user, tally="closed", opened=(), version="2.5.16", rec=(), beat=beat,
                 ports=[{"port": 9053, "ok": False, "skipped": True, "n": 0, "error": "Tally of ravi", "reason": "another user"}])
def ravi_dev():
    d = T.dev(8, PC, "ravi", tally="open", opened=(RAVI_CO,), version="2.5.16", rec=(RAVI_CO,), beat={"bridgePort": 9102, "windowsUser": UR, "tallyPort": 9053},
              ports=[{"port": 9053, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open"}])
    d["info"]["bridges"]["go-8"]["tallyPort"] = 9053; return d

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        pg = br.new_page(viewport={"width": 1280, "height": 900}, device_scale_factor=2); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.add_init_script(PERM)
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.on("console", lambda m: errors.append(m.text[:300]) if m.type == "error" and "could not be drawn" in m.text else None)
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.set_default_timeout(8000)
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", pg.inner_text(sel)).strip() if pg.locator(sel).count() else ""
        attr = lambda sel, a: pg.get_attribute(sel, a) if pg.locator(sel).count() else None
        G = "#app [data-tsm-guide]"
        def scene(devs, pings, perm):
            E("(v) => window.__permSet(v)", perm)
            E(T.SETUP, [devs, [], [], "owner", ["Made-up Client One"], True, {}])
            E("() => { window.__linksApi = false; }")
            E(TS.EXTRA, [[], [], [], {}, []])
            E(TS.FORGET)
            E("() => { try { localStorage.removeItem('tdsdesk:bridge'); } catch (e) {} if (window.__bridge0) Object.assign(Bridge, window.__bridge0); Bridge.setCfg({key: '', bridgeId: '', url: 'http://127.0.0.1:9100'}); }")
            E(TS.MINE, ["", "", ""])
            E(TS.PINGS, pings)
            E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; navHome('tally'); }")
            pg.wait_for_timeout(3500)
        def guide(): return {"now": attr(G, "data-tsm-guide"), "hook": attr(G, "data-tsm-hook"), "login": attr(G, "data-tsm-login"), "say": txt("#app [data-tsm-now]"),
                             "states": E("() => [...document.querySelectorAll('#app [data-tsm-guide] [data-tsm-step]')].map(e => e.getAttribute('data-tsm-state'))"), "all": txt(G)}
        def shot(name):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True)
            pg.evaluate("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(300)
            el = pg.locator(G)
            path = os.path.join(SHOTS, "%s-%s.png" % (TAG, name))
            # (the whole page, cut to the card: the top bar stays at the top, never over the card)
            bx = el.bounding_box() if el.count() else None
            (pg.screenshot(path=path, full_page=True, clip=bx) if bx else pg.screenshot(path=path)); print("  shot " + path)
        devs = [clash_dev(7, "asha", 9054, 9101), ravi_dev(), clash_dev(6, "meena", 9056, 9103)]
        ASHA = {"9101": TS.ping(9101, True, UA, version="2.5.16", bridgeId="go-7"), "9102": TS.ping(9102, False, UR, version="2.5.16", bridgeId="go-8"),
                "9103": TS.ping(9103, False, UM, version="2.5.16", bridgeId="go-6")}

        print("== 1. the browser's leave refused, nothing answers: step 1, and what FinCom's cloud hears from PC7")
        scene(devs, {}, "denied")
        g = guide()
        ok(g["now"] == "1" and g["hook"] == "blocked" and g["states"] == ["now"] + ["later"] * 5, "1. step 1 now, blocked, nothing else done (%s %s %s)" % (g["now"], g["hook"], g["states"]))
        ok("Apps on device" in g["say"] and "Local network access" in g["say"] and "Allow" in g["say"], "1. names what Chrome shows (Apps on device; older: Local network access): %s" % g["say"])
        ok(g["say"].startswith("Step 1: Allow"), "1. leads with what to do (%s)" % g["say"][:80])
        # (next-fix-local-allow: the list is folded under More (for support))
        if n(G + " details[data-tsm-more]"): pg.click(G + " details[data-tsm-more] > summary"); pg.wait_for_timeout(200)
        ck = txt(G + " [data-tsm-cloud-knows]")
        ok("PC7" not in g["all"] and "PC7" not in ck, "1. the computer's name is never shown (%s)" % ck)
        # next-fix-no-names: no other person's Windows login: each is "Windows login <code>" (the seventh review: a code from
        # the firm and the login, the same everywhere); the holder said by its own code, the same for both
        L = lambda u: E("(u) => PcName.loginCode(u)", u)
        la, lm, lr = L("PC7\\asha"), L("PC7\\meena"), L("PC7\\ravi")
        ok(len({la, lm, lr}) == 3 and all(re.fullmatch(r"Windows login [A-Z0-9]{3,}", x) for x in (la, lm, lr)), "1. each login its own code (%s, %s, %s)" % (la, lm, lr))
        ok(la + ": Tally’s port 9053 is used by " + lr + "’s Tally (own port 9054)" in ck, "1. asha's exact problem with her own port (%s)" % ck)
        ok(lm + ": Tally’s port 9053 is used by " + lr + "’s Tally (own port 9056)" in ck, "1. meena's, with hers; the same holder (%s)" % ck)
        ok(lr + ": connected" in ck and not any(u in ck for u in ("asha", "meena", "ravi")), "1. ravi: connected; no login named (%s)" % ck)
        ok(RAVI_CO not in g["all"] and "MADE-UP" not in txt("#app [data-tsm-head]"), "1. never ravi's company")
        ok(not g["login"] and "This Windows login: " not in g["all"] and "your" not in ck.lower(), "1. never says which login is this browser's (%s / %s)" % (g["login"], ck))
        shot("1-blocked")

        print("== 1b. a computer of one Windows login: nothing of its Tally told to a browser with no bridge of its own")
        scene([clash_dev(7, "asha", 9054, 9101)], {}, "denied")
        g = guide()
        ok(g["now"] == "1" and g["hook"] == "blocked" and n(G + " [data-tsm-cloud-knows]") == 0 and "PC7" not in g["all"] and "asha" not in g["all"], "1b. no list, no computer or login named (%s)" % g["all"][:200])
        scene(devs, {}, "denied")

        print("== 2. allowed in Chrome: the change is followed, no reload and no Check again")
        E("(p) => { window.__pings = p; }", ASHA)
        E("() => window.__permSet('granted')")
        pg.wait_for_timeout(4000)
        g = guide()
        ok(g["now"] == "3" and g["hook"] == "clash" and g["states"][:2] == ["done", "done"], "2. the steps move on to step 3, the clash (%s %s %s)" % (g["now"], g["hook"], g["states"]))
        ok("another login’s Tally is using port 9053" in g["say"] and "ravi" not in g["say"] and "Port 9054" in g["say"], "2. step 3: the clash with asha's own port (%s)" % g["say"])
        # the owner, 03-Dec-2026: the clear instruction, in order (why, what to do), said once and not the shared TallyPrime's port changed
        ok("Why:" in g["say"] and "What to do: 1. Ask the computer’s administrator to give your Windows login its own TallyPrime folder" in g["say"]
           and "Careful:" not in g["say"] and g["say"].count("own TallyPrime folder") == 1 and "PC7" not in g["say"],
           "2. step 3 says why and what to do, once (%s)" % g["say"][-200:])
        ok(attr(G + " [data-tsm-port-copy]", "data-tsm-port-copy") == "9054", "2. Copy 9054")
        ok(g["login"] == "asha", "2. this browser's login, found by its own bridge (%s)" % g["login"])
        ok("2.5.16" in g["all"] and "2.5.18 is ready" in g["all"], "2. step 1 done with the older bridge said (%s)" % g["all"][:200])
        ok(n(G + " [data-tsm-cloud-knows]") == 0, "2. the cloud's list goes once this login's own bridge is found")
        ok(RAVI_CO not in g["all"], "2. never ravi's company")
        shot("2-allowed")

        print("== 3. allowed from the start (Check again path)")
        scene(devs, ASHA, "granted")
        g = guide()
        ok(g["now"] == "3" and g["hook"] == "clash" and "9054" in g["say"] and attr(G + " [data-tsm-port-copy]", "data-tsm-port-copy") == "9054", "3. step 3, own port 9054 (%s %s)" % (g["now"], g["say"][:200]))

        print("== 4. 'restarted itself' only for a real crash")
        utc = lambda m: (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(minutes=m)).strftime("%Y-%m-%dT%H:%M:%SZ")
        def back(stop):
            ds = [clash_dev(7, "asha", 9054, 9101), ravi_dev()]
            for d in ds: d["info"]["lastStop"] = stop
            scene(ds, ASHA, "granted")
            return txt("#app [data-tsm-top-back]")
        b = back({"at": utc(11 * 60 + 25), "back": utc(25), "why": "exit", "code": 1073807364, "bridge": "go-7"})
        ok(b == "", "4. Windows ended the login (0x40010004, back 11 hours later): no 'restarted itself' (%s)" % b)
        b = back({"at": utc(40), "back": utc(25), "why": "exit", "code": 1073807364, "bridge": "go-7"})
        ok(b == "", "4. 0x40010004 even after a short gap: Windows ended it, not a crash (%s)" % b)
        b = back({"at": utc(9 * 60), "back": utc(25), "why": "exit", "code": 2, "bridge": "go-7"})
        ok(b == "", "4. back 9 hours later: it did not restart itself (%s)" % b)
        b = back({"at": utc(27), "back": utc(25), "why": "exit", "code": 2, "bridge": "go-7"})
        ok(b.startswith("FinCom Bridge restarted itself at ") and "stopped unexpectedly" in b, "4. a real crash back in 2 minutes: still said (%s)" % b)
        b = back({"at": utc(9 * 60), "back": utc(25), "why": "panic", "bridge": "go-7"})
        ok(b.startswith("FinCom Bridge restarted itself at "), "4. an error inside the bridge, back 9 hours later: still said (%s)" % b)
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

if __name__ == "__main__":
    main()
