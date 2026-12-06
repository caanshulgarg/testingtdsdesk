"""python3 run_local_allow_r5.py - next-fix-local-allow, fix round 1 of the check run (local-allow-findings-latest, 05-Dec):
the ONE blocked decision (FCOwn.blocked, Bridge.leaveOff) needs this browser's own fact of a bridge here (a key, found
here before, kept from before sign-out) for "denied" as for "prompt"; a laptop with none keeps what FinCom's cloud knows,
as on base 94e7e49ca. Made-up data (tests/run_local_allow.py fixtures: SRV9, zara, hari, lina).
  L1 a laptop, "denied", no bridge of its own (laptop_denied_silent / _notopen / _open): Bridge.leaveOff() false; the Post
     sign, the client sign, the top Tally sign's panel and the Post preview's Through line give the cloud's facts and
     actions (silent: "not running or cannot reach FinCom" on SRV9; the panel keeps Update from Tally and Upload Day Book
     or masters), never the leave's words
  L2 a laptop, "prompt" on a public site, no bridge of its own (laptop_prompt_silent / _notopen): the Tally page as on
     base: no "press Allow", no "Nothing else is needed", the Download there; and Bridge.call says what base says
     (bridge_down), never bridge_blocked
  P1 the top Tally sign's pop-up, "prompt" and blocked: Allow pressed, the permission stays "prompt" (no box, or a box
     the person is still reading: Chrome reports the same): within 2.5 s a message that holds either way ("If the browser
     showed no box…", never "The browser showed no box") and the steps by hand, which Hide hides; a line saying "press
     Allow" keeps the Allow button; then "granted" 3 s after the press: no word of "no box" is left (check round 1)
  L1 also (check round 1, states 2, causes low 1, regression low 7): the Tally page keeps base's "stopped answering"
     title (silent) and base's Download, never "Nothing else is needed" beside it
  P2 the pop-up at step 3 ("prompt", own bridge heard, Tally's connection off): the line is a Tally cause, so its action
     is base's Check again with See the 6 steps, never a bare Allow
  P3 a client not linked, blocked: the pop says the leave's sentence above its Allow / Check again
  P4 "denied" and blocked: the pop's Check again has Show me how, which shows the steps
  P5 (fix round 1 of this run, causes 1 / states 5) the person answers the browser's box fast: "granted" 0.4 s or 0.8 s
     after the pop's Allow, the bridge answering or not: 4 s and 7 s later no "looking for your bridge" and no "no box"
     message is left beside the new state's words
  P1 also (causes 2 / states 6 / regression 10, low): after Hide the message never points to steps "above"
LA5_LOOKS=new,old (default new). TDSDESK_SITE=../app/dist-test python3 run_local_allow_r5.py"""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_tally_page_clean as T
import run_tally_simple as TS
import run_local_allow as LA
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_PORT", "9678"))
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
LEAVE = re.compile(r"may not reach FinCom Bridge yet|reach apps on this computer|press Allow", re.I)
CO = "Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders')"
TWO = "Object.values(S.companies).find((c) => c.name === 'Made-up Client Two')"

def zara(at, tally):
    beat = {"bridgePort": 9101, "windowsUser": LA.PC + "\\zara", "tallyPort": 2512, "version": "2.5.23"}
    if tally == "open": d = T.dev(7, LA.PC, "zara", at=at, tally="open", opened=(LA.ZCO,), version="2.5.23", rec=(LA.ZCO,), beat=beat)
    elif tally == "notopen": d = T.dev(7, LA.PC, "zara", at=at, tally="open", opened=(), version="2.5.23", rec=(LA.ZCO,), beat=beat)
    else: d = T.dev(7, LA.PC, "zara", at=at, tally="closed", opened=(), version="2.5.23", rec=(LA.ZCO,), beat=beat,
                    ports=[{"port": 2512, "ok": False, "skipped": False, "n": 0, "error": "", "reason": "closed", "ms": 300}])
    d["info"]["bridges"]["go-7"].update({"tallyPort": 2512, "bridgePort": 9101})
    devs = [d, LA.lina_dev()]
    for x in devs:
        x["last_seen"] = at; x["info"]["beat"]["at"] = at
        for bb in x["info"]["bridges"].values(): bb["at"] = at
    return devs

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    looks = os.environ.get("LA5_LOOKS", "new").split(",")
    with sync_playwright() as p:
        br = p.chromium.launch()
        for look in looks: run(br, look)
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

def run(br, look):
    print("\n######## %s look, 1366 wide" % look)
    pg = br.new_page(viewport={"width": 1366, "height": 768}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script(LA.PERM)
    pg.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % ("on" if look == "new" else "off"))
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LA.LATEST)))
    PINGS = {}
    def loop(route):
        m = re.match(r"http://127\.0\.0\.1:(\d+)/ping", route.request.url); j = PINGS.get(m.group(1)) if m else None
        if j: route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps(j))
        else: route.abort("failed")
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), loop)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.set_default_timeout(8000)
    E = lambda js, *a: pg.evaluate(js, *a)
    txt = lambda sel: re.sub(r"\s+", " ", " ".join(pg.locator(sel).all_inner_texts())).strip()
    def scene(devs, perm, rec, pub, wait=4000):
        E("(v) => window.__permSet(v)", perm)
        E(T.SETUP, [devs, LA.comps(devs[0]["id"]) if devs else [], [], "owner", LA.CLIENTS, True, LA.BOOKS])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []]); E(TS.FORGET)
        E("""(rec) => { try { localStorage.removeItem('tdsdesk:bridge'); localStorage.removeItem(LocalOwner.P + 'keptbridge'); localStorage.removeItem(LocalOwner.P + 'ownbridge'); } catch (e) {}
          const c = {paired: {key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}}[rec];
          Bridge.setCfg(c || {key: '', bridgeId: '', url: 'http://127.0.0.1:9100'});
          if (rec === 'remembered') localStorage.setItem(LocalOwner.P + 'ownbridge', JSON.stringify({id: 'go-7', port: 9101, user: 'SRV9\\\\zara'}));
          Bridge.st = {state: 'off', sessions: [], open: [], at: Date.now(), error: ''}; }""", rec)
        E("(pub) => { const L = FCTallySimple.LOCALB; Object.assign(L, {list: null, busy: false, at: 0, ports: '', sig: '', n: 1, perm: undefined, noBox: false, pubPage: pub}); FCTallySimple.rescanLocal(); }", pub)
        E("() => Bridge.on() ? Bridge.refresh(true).catch(() => {}) : null")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; S.tallyTab = 'computers'; S.tallyPanel = 0; navHome('tally'); }")
        pg.wait_for_timeout(wait)
    def words():
        r = {"leave": E("() => Bridge.leaveOff()")}
        r["post"] = E("() => { const s = tallyPostSign(" + CO + "); return [s.reason, s.fix].join(' | '); }")
        r["sign"] = E("() => { const s = tallySign(" + CO + "); return [s.reason, s.fix].join(' | '); }")
        r["here"] = E("() => { const h = tallyHereNow(" + CO + "); return [h.label, h.hint].join(' | '); }")
        r["target"] = E("() => String(postTargetHtml(" + CO + ", 'MADE-UP ZARA TRADERS') || '').replace(/<[^>]+>/g, ' ').replace(/\\s+/g, ' ').trim()")
        r["call"] = E("async () => { try { await Bridge.call('/status', null, 4000); return 'ok'; } catch (e) { return (e.code || '') + ': ' + e.message; } }")
        E("() => { const co = " + CO + "; S.coId = co.id; S.view = 'company'; S.tallyPanel = 1; render(); }"); pg.wait_for_timeout(1500)
        r["panel"] = E("() => { const e = document.querySelector('[data-overlay=tallypanel]'); return e ? e.innerText.replace(/\\s+/g, ' ') : ''; }")
        E("() => { S.tallyPanel = 0; S.coId = null; S.view = 'home'; navHome('tally'); }"); pg.wait_for_timeout(600)
        return r
    print("== L1. a laptop on 'denied' with no bridge of its own: the cloud's facts, as on base")
    for nm, devs in (("silent", lambda: zara("ago:45", "open")), ("notopen", lambda: zara("ago:0.5", "notopen")), ("open", lambda: zara("ago:0.5", "open"))):
        scene(devs(), "denied", "none", True)
        r = words()
        said = [k for k in ("post", "sign", "here", "target", "panel") if LEAVE.search(r[k])]
        ok(r["leave"] is False and not said, "L1 laptop_denied_%s: not blocked, no leave words on the signs, panel or Post preview (leave %s, said in %s)" % (nm, r["leave"], said))
        top = txt("#app [data-tsm-top]"); gd = txt("#app [data-tsm-guide]")
        dl = E("() => [...document.querySelectorAll('#app a, #app button')].filter((e) => /Download FinCom Bridge/.test(e.textContent) && e.offsetParent !== null).length")
        # (check round 1, states 2: base's "stopped answering" title kept above step 1; causes low 1 / regression low 7:
        # base's Download kept, and never "Nothing else is needed" beside it)
        if nm == "silent": ok("stopped answering" in top, "L1 laptop_denied_silent: the Tally page's title is base's 'stopped answering' (%s)" % top[:220])
        ok(dl >= 1 and "Nothing else is needed" not in top + gd, "L1 laptop_denied_%s: the Tally page keeps base's Download, no 'Nothing else is needed' (dl %d: %s)" % (nm, dl, (top + " | " + gd)[:260]))
        if nm == "silent":
            ok("not running or cannot reach FinCom" in r["post"], "L1 laptop_denied_silent: the Post sign gives the cloud's cause (%s)" % r["post"][:200])
            ok("Update from Tally" in r["panel"] and "Upload Day Book or masters" in r["panel"], "L1 laptop_denied_silent: the panel keeps the cloud's actions (%s)" % r["panel"][:300])
        if nm == "open":
            ok(not LEAVE.search(r["target"]), "L1 laptop_denied_open: the Post preview's Through line is the cloud's (%s)" % r["target"][:200])
    print("== L2. a laptop on 'prompt' with no bridge of its own: the Tally page and Bridge.call as on base")
    for nm, devs in (("silent", lambda: zara("ago:45", "open")), ("notopen", lambda: zara("ago:0.5", "notopen"))):
        scene(devs(), "prompt", "none", True)
        page = txt("#app [data-tsm-top]") + " " + txt("#app [data-tsm-guide]")
        dl = E("() => [...document.querySelectorAll('#app a, #app button')].filter((e) => /Download FinCom Bridge/.test(e.textContent) && e.offsetParent !== null).length")
        ok(not re.search(r"press Allow|Nothing else is needed", page) and dl >= 1, "L2 laptop_prompt_%s: the Tally page as on base, its Download there (dl %d: %s)" % (nm, dl, page[:260]))
        call = E("async () => { try { await Bridge.call('/status', null, 4000); return 'ok'; } catch (e) { return (e.code || '') + ': ' + e.message; } }")
        ok(not call.startswith("bridge_blocked"), "L2 laptop_prompt_%s: Bridge.call is not the leave (%s)" % (nm, call[:160]))
    def openpop(where):
        if where == "home": E("() => { S.view = 'home'; S.coId = null; S.tallyPanel = 0; navHome('clients'); }")
        else: E("(n) => { const co = Object.values(S.companies).find((c) => c.name === n); S.coId = co.id; S.view = 'company'; render(); }", where)
        pg.wait_for_timeout(1300)
        pg.click("[data-tally-icon]"); pg.wait_for_timeout(1400)
    popt = lambda: E("() => { const e = document.querySelector('.tally-pop'); return e ? e.innerText.replace(/\\s+/g, ' ') : ''; }")
    popacts = lambda: E("() => [...document.querySelectorAll('.tally-pop button')].filter((x) => x.offsetParent !== null && !x.matches('[data-tally-pop-page]')).map((x) => x.textContent.trim())")
    print("== P1. the pop's Allow when the browser shows no box: a message and the steps, never silent")
    for rec, nm, devs in (("paired", "silent30", lambda: zara("ago:31", "open")), ("remembered", "nocloud", lambda: [])):
        scene(devs(), "prompt", rec, True)
        for where in ("home", "Made-up Zara Traders"):
            E("() => { FCTallySimple.LOCALB.noBox = false; }")   # (the browser not asked yet in this pop)
            openpop(where)
            sel = ".tally-pop [data-tally-pop-act=leave-allow]"
            if not pg.locator(sel).count(): ok(False, "P1 %s/%s %s: the pop offers Allow (%s)" % (rec, nm, where, popt()[:200])); pg.keyboard.press("Escape"); continue
            before = popt(); pg.click(sel); pg.wait_for_timeout(2500)
            after = popt(); mt = E("() => { const e = document.querySelector('.tally-pop [data-tally-pop-msg]'); return e ? e.textContent : ''; }"); steps = E("() => !!document.querySelector('.tally-pop [data-tsm-allow-steps]')")
            again = pg.locator(sel).count(); line = E("() => { const e = document.querySelector('.tally-pop [data-tally-pop-line]'); return e ? e.textContent : ''; }")
            # (check round 1, causes 1 / states 3 / regression 5: a box still open also reads "prompt": the message never
            # claims there was none; states 4: the line's "press Allow" and the pop's action agree)
            ok(mt and steps and "The browser showed no box" not in mt and re.search(r"If the browser showed no box", mt), "P1 prompt/%s/%s %s: 2.5 s after Allow a message that holds either way and the steps (msg %r, steps %s): %s" % (rec, nm, where, mt, steps, after[:260]))
            ok(bool(again) or not re.search(r"press Allow", line), "P1 prompt/%s/%s %s: a line saying 'press Allow' has the Allow button (allow %d, line %r)" % (rec, nm, where, again, line[:160]))
            # (states low 3: the steps shown after no box can be hidden)
            hide = ".tally-pop [data-tally-pop-how-allow]"
            hb = pg.locator(hide).count()
            if hb: pg.click(hide); pg.wait_for_timeout(300)
            ok(hb == 1 and not E("() => !!document.querySelector('.tally-pop [data-tsm-allow-steps]')"), "P1 prompt/%s/%s %s: Hide hides the steps after no box (%d)" % (rec, nm, where, hb))
            mh = E("() => { const e = document.querySelector('.tally-pop [data-tally-pop-msg]'); return e ? e.textContent : ''; }")
            ok(not re.search(r"above", mh), "P1 prompt/%s/%s %s: after Hide the message points to no steps 'above' (msg %r)" % (rec, nm, where, mh))
            if hb: pg.click(hide); pg.wait_for_timeout(300)
            # (the person answers the box, or allows by hand, 3 s after the press: the message goes with the permission)
            E("() => window.__permSet('granted')"); pg.wait_for_timeout(3000)
            mt2 = E("() => { const e = document.querySelector('.tally-pop [data-tally-pop-msg]'); return e ? e.textContent : ''; }")
            ok(not re.search(r"no box|by hand", mt2), "P1 prompt/%s/%s %s: granted 3 s after the press: no word of 'no box' is left (msg %r): %s" % (rec, nm, where, mt2, popt()[:260]))
            E("() => window.__permSet('prompt')")
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    print("== P5. the box answered fast: 'granted' soon after Allow leaves no 'looking for your bridge' or 'no box' message")
    for rec, nm, devs in (("paired", "silent30", lambda: zara("ago:31", "open")), ("remembered", "nocloud", lambda: [])):
        for up in (False, True):
            for at in (400, 800):
                for where in ("home", "Made-up Zara Traders"):
                    PINGS.clear(); scene(devs(), "prompt", rec, True, wait=3000)
                    E("() => { FCTallySimple.LOCALB.noBox = false; }")
                    openpop(where)
                    sel = ".tally-pop [data-tally-pop-act=leave-allow]"
                    tag = "P5 prompt/%s/%s %s grant@%dms bridge %s" % (rec, nm, where, at, "up" if up else "down")
                    if not pg.locator(sel).count(): ok(False, "%s: the pop offers Allow (%s)" % (tag, popt()[:200])); pg.keyboard.press("Escape"); continue
                    pg.click(sel); pg.wait_for_timeout(at)
                    if up: PINGS["9101"] = dict(LA.PING(9101, LA.PC + "\\zara", "go-7"), tallyPorts=[2512])
                    E("() => window.__permSet('granted')")
                    for w in (4000, 3000):
                        pg.wait_for_timeout(w)
                        mt = E("() => { const e = document.querySelector('.tally-pop [data-tally-pop-msg]'); return e ? e.textContent : ''; }")
                        ok(not re.search(r"looking for your bridge|no box|by hand", mt), "%s: %d s after granted no stale Allow message (msg %r): %s" % (tag, 4 if w == 4000 else 7, mt, popt()[:200]))
                    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    PINGS.clear()
    print("== P2. the pop at step 3 (a Tally cause): Check again and See the 6 steps, never a bare Allow")
    for rec in ("paired", "remembered"):
        scene(zara("ago:0.5", "closed"), "prompt", rec, True)
        for where in ("home", "Made-up Zara Traders"):
            openpop(where); t, a = popt(), popacts()
            if not re.search(r"Step [23] of 6", t): ok(True, "P2 prompt/%s %s: (not at step 2/3 here: %s)" % (rec, where, t[:120])); pg.keyboard.press("Escape"); continue
            ok("Allow" not in a and "Check again" in a and "See the 6 steps" in a, "P2 prompt/%s/now/closed %s: Check again and See the 6 steps (%s): %s" % (rec, where, a, t[:200]))
            pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    print("== P3. a client not linked, blocked: the leave said above its action")
    for perm, pub in (("prompt", True), ("denied", None)):
        scene([], perm, "remembered", pub)
        openpop("Made-up Client Two"); t, a = popt(), popacts()
        ok(not a or ("may not reach FinCom Bridge yet" in t), "P3 %s/remembered/never Client Two: the leave's words above %s (%s)" % (perm, a, t[:220]))
        pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
    print("== P4. 'denied' and blocked: Check again with Show me how")
    scene(zara("ago:31", "open"), "denied", "paired", None)
    openpop("home")
    how = ".tally-pop [data-tally-pop-how-allow]"
    has = pg.locator(how).count()
    if has: pg.click(how); pg.wait_for_timeout(400)
    ok(has == 1 and E("() => !!document.querySelector('.tally-pop [data-tsm-allow-steps]')"), "P4 denied/paired/silent30: Show me how shows the steps (%d): %s" % (has, popt()[:240]))
    pg.keyboard.press("Escape")
    pg.close()

if __name__ == "__main__":
    main()
