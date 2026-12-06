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
   2b. never paired here, permission not asked yet ("prompt"): the laptop page as on base (fix round 1 of the check run); a
       bridge kept here from before sign-out: step 1's Allow asks the browser (a request to 127.0.0.1);
   3. permission granted and zara's bridge answers: step 1 done, as before;
   4. FinCom Bridge truly not running / not installed (permission granted, nothing answers, no bridge heard): today's step
      1 with Download FinCom Bridge.
 Review of round 0 (each written before its fix):
   K1 (H1, L1) a bridge kept from before sign-out (Bridge.forget, for this FinCom user): words only, honest ("last connected
      from this browser on <date>. FinCom's cloud hears it: Tally open · <company> ... to confirm it is yours"); never
      Connected, Open, "Tally ready", a port, or the "own" rank that chooses where postings go;
   K2 (H2) kept, the browser may look and finds nothing: the record means nothing, one state on the screen;
   K3 (L2) kept, every bridge silent 30 minutes: one cause, one action (no Download, no "stopped answering" beside it);
   K4 (M3) a kept record of another FinCom user, or the device's old record alone: nothing; bridgeOff clears it;
   H3  Bridge.call /fvu /unpost /ledgers /readtest /cloudlink and the reading test: the browser's leave in plain words,
      with Show me how; M1 Allow with no box from the browser: the steps by hand, one look at a time; M2 the optional
      line says what will not work; L3 no browser-specific click path.
 Review of round 1 (each written before its fix):
   P   (1, 2, 6, 7) paired, or found here before, with the permission "prompt" on a public site (a pairing made before
      Chrome 142): one test for "cannot reach" (FCOwn.cannotLook): the optional line with Show me how and Allow, never
      "Bridge stopped" or the generic far line; the toast's Show me how opens the steps; L2 one action while Allow shows;
      L3 the reading test runs when the bridge answers; L4 the Allow words say it is only for the Tally computer;
   F3  first pairing with the browser not let in (#pair= link, Bridge.pair, the code box, a bridge whose /pair2 fails):
      the browser's leave, never "FinCom Bridge is not running";
   F4  Read ledgers from Tally, Read the year from Tally, the ledger names from Tally: the browser's leave;
   F5  posting a client not linked through the cloud (ensureTallyCompany), paired or not: the browser's leave;
   L1  a kept bridge: the top bar's icon says "Not connected on this computer", never "No Tally on this computer".
 Review of round 2 (each written before its fix):
   R2-1 (1) every press that goes straight to this computer's bridge, paired and the browser not let in (denied, or
      "prompt" on a public site): Remove from Tally, the undo of an automatic posting, LinkRec.sendTo, the bank
      reconciliation's Delete, Remove the extra copies, Update from Tally (keepNow), the setup's copy mode, Bring the days
      since the copy, the new-ledger why, a fresh look at one bill, the client's Tally sign, the Post to Tally line: the one
      cause (Bridge.BLOCKED: Bridge.call or Bridge.say), never "not answering. Start it" (tests/run_bridge_sweep.js: every
      Bridge.call site reviewed, no caller words it itself);
   R2-2 (2) paired, denied, every bridge silent 30 minutes: one cause and one action (no Download, no "stopped answering");
   R2-3 (3) the optional line: Hide hides the steps the browser's silence opened; L5 one Allow press asks one address;
      L6 one Check again on a step-1 screen; L8 no bridge heard anywhere: posting keeps the cloud's fact, Read ledgers the
      masters XML.
 Review of round 3 (each written before its fix):
   R3-1 (1) Advanced (for support) > Every support tool > This computer, paired and the browser not let in (denied with the
      cloud hearing it, silent, or absent; "prompt" on a public site): the one cause with Show me how; never "FinCom cannot
      reach FinCom Bridge ... Start menu" nor "Press Connect ... 6-digit code", also after Retry and Check my Tally; a bridge
      truly down (permission granted) keeps its checklist;
   R3-2 (2, 3) paired, remembered or kept, not let in, FinCom's cloud knows no bridge: step 1 has no Download (installed);
   R3-4 (4, L1, L2) paired, denied, cloud silent or absent: the client's Tally sign and the Tally panel say the browser's
      leave, never "Bridge stopped", "Start FinCom Bridge", "Not answering", "not set up ... Install"; a bridge truly down
      (permission granted) is still "Bridge stopped";
   R3-L3 an Allow the browser answers without a change event: the full look follows; R3-L4 one Check again on a step-3
      screen with the Allow line; R3-L5 an unpaired browser that may look keeps base's sign; R3-L6 the logins' list folded
      only on the browser's-leave step 1; R3-L8 a bridge id with no key is still this browser's for posting when it may look.
      (R3 runs as tests/run_local_allow_r3.py: both looks at 1366.)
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
# LA_ONLY=r3: only the review of round 3 (tests/run_local_allow_r3.py; kept apart so each run stays under 10 minutes)
ONLY = os.environ.get("LA_ONLY", "")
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
        # (check round 1, regression low 6: the bridges' answers set before the permission changes: a change to "granted"
        # starts a look at once (onPerm), which must find what this scene says; and no look left busy from the last scene)
        LOOP["pings"] = pings or {}; LOOP["asked"].clear()
        try: pg.wait_for_function("() => typeof FCTallySimple !== 'object' || !FCTallySimple.LOCALB.busy", timeout=8000)
        except Exception: pass
        E("(v) => window.__permSet(v)", perm)
        E(T.SETUP, [devs, comps(devs[0]["id"]) if devs else [], [], "owner", CLIENTS, True, BOOKS])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []])
        E(TS.FORGET)
        LOOP["pings"] = pings or {}; LOOP["asked"].clear()
        # paired: this browser's key for zara's bridge; remembered: zara's bridge found here before (no key); signedout: the
        # key forgotten at sign-out (bridge 2.5.16), its bridge id and address kept
        # kept: signed out of FinCom here (bridge 2.5.16 forgot the key), Bridge.forget kept which bridge it was for this
        # FinCom user; keptother: kept for another FinCom user; signedout: only the device's old record (no kept record)
        E("""(paired) => { try { localStorage.removeItem('tdsdesk:bridge'); localStorage.removeItem(LocalOwner.P + 'keptbridge'); } catch (e) {}
          const so = {key: '', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'};
          const c = {paired: {key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}, signedout: so, kept: so, keptother: so}[paired];
          Bridge.setCfg(c || {key: '', bridgeId: '', url: 'http://127.0.0.1:9100'});
          const uid = LocalOwner.sessUid() || LocalOwner.cur().uid || '';
          if (paired === 'kept' || paired === 'keptother') localStorage.setItem(LocalOwner.P + 'keptbridge', JSON.stringify({id: 'go-7', url: 'http://127.0.0.1:9101', at: '2026-12-03T10:15:00.000Z', uid: paired === 'kept' ? uid : 'made-up-other-user'}));
          if (paired === 'remembered') localStorage.setItem(LocalOwner.P + 'ownbridge', JSON.stringify({id: 'go-7', port: 9101, user: 'SRV9\\zara'}));
          Bridge.st = {state: 'off', sessions: [], open: [], at: Date.now(), error: ''}; }""", paired)
        E("() => { const L = FCTallySimple.LOCALB; Object.assign(L, {list: null, busy: false, at: 0, ports: '', sig: '', n: 1, perm: undefined, noBox: false}); FCTallySimple.rescanLocal(); }")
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
        ok(n(q) == 1 and n(q + " [data-tsm-allow-how]") == 1, "1 " + how + ". one optional line with Show me how (%s)" % txt(q))
        # M2: what does not work until then, plainly
        ok(all(w in txt(q) for w in ("a few Tally actions from this browser will not work", "removing an entry from Tally", "the FVU check", "reading ledgers straight from Tally")), "M2 " + how + ". the line says what will not work (%s)" % txt(q))
        ok(n(q + " [data-tsm-allow-steps] li") == 0, "1 " + how + ". the how is folded until asked")
        if n(q + " [data-tsm-allow-how]"):
            pg.click(q + " [data-tsm-allow-how]"); pg.wait_for_timeout(300)
            lis = E("(s) => [...document.querySelectorAll(s)].map((e) => e.textContent)", q + " [data-tsm-allow-steps] li")
            ok(len(lis) == 3 and any("Site settings" in x for x in lis) and any(re.search("Apps on device|Local network access", x) for x in lis), "1 " + how + ". Show me how: 3 numbered steps with Chrome's words (%s)" % lis)
            # L3: no browser-specific click path without a source; the name differs by version
            ok(not any("Permissions for this site" in x or "Edge" in x for x in lis) and any("the name differs by browser version" in x for x in lis), "L3 " + how + ". generic words (%s)" % lis)
        ok(n("#app [data-nl-tally-status]") == 0 or attr("#app [data-nl-tally-status]", "data-nl-tally-status") == "ok", "1 " + how + ". the new look's status line: connected")
        h = E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); const r = tallyHereNow(co); return [r.code, r.level, r.label]; }")
        ok(h[0] == "ready" and h[1] == "ok", "1 " + how + ". the client's Tally sign: ready, never 'Bridge stopped' (%s)" % h)
        v = E("async () => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); await TCloud.status(co.id, true); return TCloud.has(co.id); }")
        ok(v is True, "1 " + how + ". posting this client goes through FinCom's cloud (TCloud.has)")
        shot("1-" + how + "-blocked")


    def kept_words(devs):
        b = body()
        nowt = txt(G + " [data-tsm-now]")
        ok(attr("#app [data-tally-simple]", "data-tsm-own") != "ok" and txt("#app [data-tsm-top-title]") != "Connected to Tally", "H1. a kept bridge is never shown as connected (%s, %s)" % (attr("#app [data-tally-simple]", "data-tsm-own"), txt("#app [data-tsm-top-title]")))
        ok("TallyPrime on port" not in txt("#app [data-tsm-top-sub]"), "H1. no port of a bridge not proven this login's (%s)" % txt("#app [data-tsm-top-sub]"))
        ok(attr(G, "data-tsm-hook") == "blocked" and "FinCom Bridge on this computer was last connected from this browser on 03-Dec-2026" in nowt
           and "FinCom’s cloud hears it: Tally open · " + ZCO in nowt and "to confirm it is yours" in nowt, "H1. step 1 says honestly what it is (%s)" % nowt[:400])
        ok(len(SENT.findall(b)) == 1, "H1. the permission sentence once (%d)" % len(SENT.findall(b)))
        ok(dl_shown() == 0, "H1. no Download (%d)" % dl_shown())
        ok(E("() => FCOwn.has('" + ZCO + "')") is False, "H1. the company is not 'Open' in this login's Tally")
        rows = E("() => [...document.querySelectorAll('#app [data-tpt-intally]')].map((e) => e.getAttribute('data-tpt-intally'))")
        ok("open" not in rows, "H1. no row says Open (%s)" % rows)
        h = E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); const r = tallyHereNow(co); return [r.code, r.level, r.label]; }")
        ok(h[0] != "ready" and h[1] != "ok" and h[2] == "Tally not confirmed", "H1. the client's Tally sign is never 'Tally ready' (%s)" % h)
        ic = E("() => FCOwn.icon()")
        ok(ic["word"] != "Connected", "H1. the top bar's icon is not Connected (%s)" % ic)
        ok(ic["word"] == "Not connected on this computer", "L1 (round 1). the icon never says 'No Tally on this computer' beside step 1's words (%s)" % ic)
        ck = n("#app [data-tsm-top-check]") + n("#app [data-tsm-go=check]")
        ok(ck == 1, "R2-L6 kept. one Check again on the screen (%d)" % ck)
        # L1: no "own" rank for posting, nothing changes which bridge is chosen
        own = E("() => { const b = globalThis.tallyOwnBridge(); return b ? b.how + ':' + b.id : ''; }")
        sv = E("() => { const r = tallyServe('" + ZCO + "'); return r ? [r.how, r.id, r.dev.id] : null; }")
        sv0 = E("() => { const c = Bridge.cfg(), k = localStorage.getItem(LocalOwner.P + 'keptbridge'); Bridge.setCfg({bridgeId: ''}); localStorage.removeItem(LocalOwner.P + 'keptbridge');"
                " const r = tallyServe('" + ZCO + "'); Bridge.setCfg(c); localStorage.setItem(LocalOwner.P + 'keptbridge', k); return r ? [r.how, r.id, r.dev.id] : null; }")
        ok(own == "" and sv and sv[0] != "own" and sv == sv0, "L1. a kept bridge is never this browser's own for posting (own=%r serve=%s without=%s)" % (own, sv, sv0))
        shot("k1-kept-blocked")
    def h3():
        print("== H3. features that need 127.0.0.1, the browser not let in")
        for path in ("/fvu", "/unpost", "/ledgers", "/readtest", "/cloudlink"):
            m = E("(p) => Bridge.call(p, p === '/readtest' || p === '/ledgers' ? null : {}, 4000).then(() => ['answered', ''], (e) => [e && e.code, e && e.message])", path)
            ok(m[0] == "bridge_blocked" and m[1].startswith("This browser may not reach FinCom Bridge yet.") and "127.0.0.1" not in m[1] and "not running" not in m[1] and PC not in m[1], "H3. Bridge.call %s: the browser's leave, plainly (%s)" % (path, m))
        E("() => { window.__toasts = []; const t0 = window.toast; window.__t0 = t0; window.toast = (m, o) => { window.__toasts.push(String(m)); try { return t0(m, o); } catch (e) {} }; }")
        E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); S.coId = co.id; doAct('bridgeReadTest'); }")
        pg.wait_for_timeout(1200)
        t = E("() => [window.__toasts.slice(-1)[0] || '', (S.readTest || {}).error || '']")
        ok(t[0].startswith("This browser may not reach FinCom Bridge yet.") and "Open a company in Tally first" not in t[0], "H3. the reading test says why (%s)" % t)
        E("() => { window.toast('Could not run the FVU: ' + Bridge.BLOCKED); }"); pg.wait_for_timeout(300)
        acts = E("() => [...document.querySelectorAll('#toast [data-toast-act]')].map((e) => e.textContent)")
        ok("Show me how" in acts and "127.0.0.1" not in txt("#toast"), "H3. the message has Show me how (%s | %s)" % (acts, txt("#toast")[:200]))
        if "Show me how" in acts:
            pg.click("#toast [data-toast-act='Show me how']"); pg.wait_for_timeout(1500)
            ok(n("#app [data-tsm-allow-opt] [data-tsm-allow-steps] li") == 3 or n("#app [data-tsm-allow=card]") == 1, "H3. Show me how opens the same steps (%d)" % n("#app [data-tsm-allow-steps] li"))
        E("() => { window.toast = window.__t0; S.coId = null; S.view = 'home'; }")
    for how in (() if ONLY else ("paired", "remembered")):
      print("== 1. %s before, local reach blocked, the cloud heard this browser's bridge with Tally open" % how)
      scene(devs, "denied", how)
      one(how)
      if how == "paired" and look == "new" and width == 1366: h3()

    # ---- review of round 1
    HOOK = "() => { window.__toasts = []; if (!window.__t1) { window.__t1 = window.toast; window.toast = function (m, o) { window.__toasts.push(String(m)); try { return window.__t1.apply(this, arguments); } catch (e) {} }; } }"
    UNHOOK = "() => { if (window.__t1) { window.toast = window.__t1; window.__t1 = null; } }"
    TOASTS = "() => (window.__toasts || []).slice()"
    BAD = re.compile(r"not running|127\.0\.0\.1|Install FinCom Bridge|Tally is not connected|Connect FinCom Bridge|Open a company in Tally first|Could not connect to the bridge", re.I)
    def leave(name, m):
        m = m if isinstance(m, str) else " | ".join(m)
        ok(bool(re.search(r"may not reach FinCom Bridge yet", m)) and not BAD.search(m), "%s: the browser's leave, plainly (got: %s)" % (name, m[:260]))
    def prompt_scene(how):
        b = body()
        o = E("() => { const o = FCOwn.state(); return [o.state, o.from || '', o.own ? o.own.how : '', String(o.far)]; }")
        ok(o[0] == "ok" and o[3] == "blocked", "P %s. one test for 'cannot reach': far is 'blocked' for 'prompt' on a public site (%s)" % (how, o))
        q = "#app [data-tsm-allow-opt]"
        ok(n(q) == 1 and n(q + " [data-tsm-allow-how]") == 1, "P %s. the optional line with Show me how (%s)" % (how, txt(q)[:200]))
        ok(n(q + " [data-tsm-allow-go]") == 1, "P %s. and Allow, which asks the browser (%d)" % (how, n(q + " [data-tsm-allow-go]")))
        ok(n("#app [data-tsm-bridge-say=far]") == 0, "P %s. not the generic 'does not reach' line (%s)" % (how, txt("#app [data-tsm-bridge-say=far]")))
        ok(len(SENT.findall(b)) <= 1, "P %s. the permission sentence at most once (%d)" % (how, len(SENT.findall(b))))
        h = E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); const r = tallyHereNow(co); return [r.code, r.level, r.label]; }")
        ok(h[0] == "ready" and "stopped" not in h[2].lower(), "P %s. the client's sign agrees with the page, never 'Bridge stopped' (%s)" % (how, h))
        ok(dl_shown() == 0, "P %s. no Download (%d)" % (how, dl_shown()))
        shot("p-" + how + "-prompt")
        if n(q + " [data-tsm-allow-go]"):
            LOOP["asked"].clear(); pg.click(q + " [data-tsm-allow-go]"); pg.wait_for_timeout(1200)
            ok(any("/ping" in u for u in LOOP["asked"]), "P %s. Allow sent a request to 127.0.0.1 (the browser's own question) (%d)" % (how, len(LOOP["asked"])))
        if how == "paired":
            m = E("() => Bridge.call('/fvu', {}, 4000).then(() => ['answered', ''], (e) => [e && e.code, e && e.message])")
            ok(m[0] == "bridge_blocked", "P paired. Bridge.call says the browser's leave (%s)" % m)
        # the toast's Show me how opens steps (round 1: it opened none)
        E("() => { S.view = 'home'; navHome('home'); }"); pg.wait_for_timeout(600)
        E("() => { window.toast('Could not run the FVU: ' + Bridge.BLOCKED); }"); pg.wait_for_timeout(300)
        acts = E("() => [...document.querySelectorAll('#toast [data-toast-act]')].map((e) => e.textContent)")
        ok("Show me how" in acts, "P %s. the message has Show me how (%s)" % (how, acts))
        if "Show me how" in acts:
            pg.click("#toast [data-toast-act='Show me how']"); pg.wait_for_timeout(1500)
            k = n("#app [data-tsm-allow-steps] li")
            ok(k >= 3, "P %s. Show me how opens the steps, never a page with none (%d, hook=%s)" % (how, k, attr(G, "data-tsm-hook")))
        if how == "paired" and look == "new" and width == 1366:
            # L3: the bridge answers (Bridge.st ok) while the permission reads 'prompt': the reading test runs
            r = E("""async () => { const st0 = Bridge.st, c0 = Bridge.call, seen = []; const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders');
              Bridge.st = Object.assign({}, st0, {state: 'ok', tallyUp: true, error: '', open: [{name: '%s', port: 2512}], sessions: []});
              Bridge.call = (p) => { seen.push(p); return Promise.resolve({tests: []}); };
              S.coId = co.id; try { doAct('bridgeReadTest'); } catch (e) {} await new Promise((r) => setTimeout(r, 300));
              Bridge.call = c0; Bridge.st = st0; S.coId = null; S.readTest = null; return seen; }""" % ZCO)
            ok(any(p.startswith("/readtest") for p in r), "L3. the reading test is not refused while the bridge answers (%s)" % r)

    # ---- review of round 2 (1): every press that goes straight to this computer's bridge, the browser not let in: the one
    # cause (Bridge.BLOCKED, from Bridge.call or Bridge.say), never "not answering. Start it", "not running", "Connect
    # FinCom Bridge", "Tally is not connected" or "the bridge could not do it"
    SBAD = re.compile(r"not running|not answering|Start it|127\.0\.0\.1|Install FinCom Bridge|Tally is not connected|FinCom Bridge is not connected|Connect FinCom Bridge|"
                      r"could not do it|did not answer|FinCom Bridge said|Open a company in Tally first|Could not connect to the bridge", re.I)
    def says(name, m):
        m = m if isinstance(m, str) else " | ".join(m)
        ok(bool(re.search(r"may not reach FinCom Bridge yet", m)) and not SBAD.search(m), "R2-1 %s: the browser's leave, the one cause (got: %s)" % (name, m[:300]))
    ZC = "Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders')"
    TC = "Object.values(S.companies).find((c) => c.name === 'Made-up Client Two')"
    # the client's link record as FinCom's cloud keeps it (a made-up company GUID: LinkRec.guidTo answers it), the confirm
    # answered yes; everything after that is the app's own code
    STUB = """window.__r2 = {g0: LinkRec.guidTo, a0: window.askConfirm, b0: window.B, rc: S.recon, df: S.dupFind, bk: S.books};
      LinkRec.guidTo = async () => ({guid: 'made-up-guid-0001', why: ''}); window.askConfirm = async () => true;"""
    UNSTUB = """() => { const r = window.__r2; if (!r) return; LinkRec.guidTo = r.g0; window.askConfirm = r.a0; window.B = r.b0; S.recon = r.rc; S.dupFind = r.df; S.books = r.bk; window.__r2 = null; }"""
    def lazy(name):
        for _ in range(40):
            if E("(n) => { try { return (0, eval)('typeof ' + n) !== 'undefined'; } catch (e) { return false; } }", name): return True
            pg.wait_for_timeout(250)
        return False
    def sweep():
        print("== R2-1. the sweep: paired, permission denied, the cloud heard zara's bridge with Tally open; each press straight to the bridge")
        scene(devs, "denied", "paired")
        # (Post automatically is loaded only when needed: app/src/lib/autopostBoot.js loadAutoPost, as its pages do)
        E("async () => { try { if (window.loadAutoPost) await window.loadAutoPost(); } catch (e) {} return 1; }")
        for fn in ("unpostFromTally", "LinkRec", "AutoPost", "reconDelete", "removeTallyDuplicates", "NewLed", "PostCheck", "LK"):
            ok(lazy(fn), "R2-1. %s is loaded on the Tally page" % fn)
        BILL = "{id: 'made-up-bill-1', tally: {guid: 'made-up-vch-guid', vchType: 'Purchase', vchDate: '20261201', company: '%s'}}" % ZCO
        # 1. Remove from Tally (a bill or an entry: unpostFromTally), the undo of an auto-post, LinkRec.sendTo itself
        E(HOOK)
        r = E("async () => { const co = %s; S.coId = co.id; %s const obj = %s; let a = '', q = '', s = ''; const out = {};"
              " try { await unpostFromTally('bill', obj, co.id, {}); } catch (e) { a = 'THROW ' + e; }"
              " try { await AutoPost.unpostQuiet('bill', obj, co.id, out); } catch (e) { q = 'THROW ' + e; }"
              " try { s = (await LinkRec.sendTo(co, '%s')).why || '(sent)'; } catch (e) { s = 'THROW ' + e; } return [a, out.why || '(nothing said)', s]; }" % (ZC, STUB, BILL, ZCO))
        E(UNSTUB)
        says("Remove from Tally (unpostFromTally)", E(TOASTS) + ([r[0]] if r[0] else []))
        says("the undo of an automatic posting (AutoPost.unpostQuiet)", r[1])
        says("LinkRec.sendTo (every posting or removal straight to the bridge)", r[2])
        # 2. the bank reconciliation's Delete / Replace in Tally, and Remove the wrong-date entries / extra copies
        E(HOOK)
        r = E("""async () => { const co = %s; S.coId = co.id; %s window.B = () => ({cid: co.id, rows: [], busy: ''});
          S.recon = {company: '%s', pick: new Set([0]), differ: [], T: [{i: 0, guid: 'made-up-vch-2', masterId: '1', type: 'Payment', number: '7', vdate: '20261201', date: '2026-12-01', party: 'Made-up Party', eff: -100}]};
          let x = ''; try { await reconDelete('delete'); } catch (e) { x = 'THROW ' + e; } return x; }""" % (ZC, STUB, ZCO))
        E(UNSTUB); says("the bank reconciliation's Delete in Tally (reconDelete)", E(TOASTS) + ([r] if r else [])); E(HOOK)
        r = E("""async () => { const co = %s; S.coId = co.id; %s window.B = () => ({cid: co.id, rows: [], busy: ''});
          S.dupFind = {company: '%s', extra: [{guid: 'made-up-vch-3', type: 'Payment', date: '20261201', number: '8', party: 'Made-up Party'}], wrongDate: [], badOnly: []};
          let x = ''; try { await removeTallyDuplicates('extra'); } catch (e) { x = 'THROW ' + e; } return x; }""" % (ZC, STUB, ZCO))
        E(UNSTUB); says("the bank's Remove the extra copies (removeTallyDuplicates)", E(TOASTS) + ([r] if r else [])); E(HOOK)
        # 3. Update from Tally for a client this browser's bridge keeps (keepNow -> LK.keepSet), and the setup's mode
        E("() => { const co = %s; S.coId = co.id; try { doAct('keepNow'); } catch (e) { window.__toasts.push('THROW ' + e); } }" % TC); pg.wait_for_timeout(1200)
        says("Update from Tally, a client not linked through the cloud (keepNow)", E(TOASTS)); E(HOOK)
        E("() => { const co = %s; S.coId = co.id; try { doAct('setupModeBridge'); } catch (e) { window.__toasts.push('THROW ' + e); } }" % TC); pg.wait_for_timeout(1200)
        says("the setup's copy mode (setupModeBridge)", E(TOASTS)); E(HOOK)
        E("async () => { const co = %s; S.coId = co.id; const b0 = S.books; S.books = Object.assign({meta: {to: '20261201'}, vouchers: [{}]}, b0 || {}); try { await LK.bringToday(); } catch (e) { window.__toasts.push('THROW ' + e); } S.books = b0; return 1; }" % TC)
        says("Bring the days since the copy (LK.bringToday)", E(TOASTS)); E(HOOK)
        # 4. words a page shows from the state: the bank's new-ledger why, a fresh look at Tally for one bill
        r = E("() => { const co = %s; try { return NewLed.whyNot(co); } catch (e) { return 'THROW ' + e; } }" % TC)
        says("the bank's new ledgers: why nothing can be sent (NewLed.whyNot)", r)
        r = E("async () => { const co = %s; try { const r = await PostCheck.live(co, {id: 'made-up-bill-2', x: {invoiceDate: '2026-12-01', invoiceNo: 'MU-1', vendorName: 'Made-up Vendor', total: 100}, tally: {}}, true); return r.ok ? '(read)' : r.why; } catch (e) { return 'THROW ' + e; } }" % TC)
        says("a fresh look at Tally for one bill (PostCheck.live)", r)
        print("== R2-1. paired, permission denied, no bridge of the firm heard: the posting line and the client's Tally sign")
        scene([], "denied", "paired")
        r = E("() => { const co = %s; try { const r = tallySignNow(co); return [r.reason, r.fix].join(' '); } catch (e) { return 'THROW ' + e; } }" % TC)
        says("the client's Tally sign (tallySignNow), no bridge heard", r)
        if lazy("postLineFor"):
            # (the client's Tally company chosen and confirmed, so the line's words are the bridge's, not the setup's)
            r = E("() => { const co = Object.assign({}, %s); co.postTo = co.name; const cs = window.choiceState; window.choiceState = () => 'confirmed';"
                  " try { return postLineFor(co).action; } catch (e) { return 'THROW ' + e; } finally { window.choiceState = cs; } }" % TC)
            says("the Post to Tally line (postLineFor), no bridge heard", r)
        else: ok(False, "R2-1. postLineFor is loaded")
        print("== R2-1. paired, permission denied, every bridge silent 30 minutes: the client's Tally sign")
        st = [zara_dev(), hari_dev(), lina_dev()]
        for d in st:
            d["last_seen"] = "ago:30"; d["info"]["beat"]["at"] = "ago:30"
            for bb in d["info"]["bridges"].values(): bb["at"] = "ago:30"
        scene(st, "denied", "paired")
        r = E("() => { const co = %s; try { const r = tallySignNow(co); return [r.reason, r.fix].join(' '); } catch (e) { return 'THROW ' + e; } }" % TC)
        says("the client's Tally sign (tallySignNow), every bridge silent", r)
        print("== R2-1. permission 'prompt' on a public site, paired: Remove from Tally")
        E("() => { FCTallySimple.LOCALB.pubPage = true; }")
        scene(devs, "prompt", "paired"); E(HOOK)
        r = E("async () => { const co = %s; S.coId = co.id; %s let a = ''; try { await unpostFromTally('bill', %s, co.id, {}); } catch (e) { a = 'THROW ' + e; } return a; }" % (ZC, STUB, BILL))
        E(UNSTUB); says("Remove from Tally, 'prompt' on a public site", E(TOASTS) + ([r] if r else []))
        E("() => { FCTallySimple.LOCALB.pubPage = null; }")
        print("== R2-L8. never paired, permission denied, no bridge heard anywhere: the cloud's fact and the other way stay")
        scene([], "denied", ""); E(HOOK)
        E("async () => { const co = %s; S.coId = co.id; try { await ensureTallyCompany(co); } catch (e) { window.__toasts.push('THROW ' + e); } }" % TC)
        # (fix round 1 of the check run, causes 1: no fact of this browser's own of a bridge here: not the leave; base's words)
        m = " | ".join(E(TOASTS)); ok("may not reach FinCom Bridge yet" not in m, "R2-L8. posting, nothing of its own: base's words, not the leave (%s)" % m[:300])
        ok("Made-up Client Two is not open on any computer" in m, "R2-L8. posting keeps the cloud's fact (%s)" % m[:300]); E(HOOK)
        E("() => { const co = %s; S.coId = co.id; S.books = S.books || {}; try { doAct('ledRead'); } catch (e) { window.__toasts.push('THROW ' + e); } }" % TC); pg.wait_for_timeout(600)
        m = " | ".join(E(TOASTS)); ok("may not reach FinCom Bridge yet" not in m, "R2-L8. Read ledgers, nothing of its own: base's words, not the leave (%s)" % m[:300])
        ok("ledger masters XML" in m, "R2-L8. Read ledgers keeps the other way, the masters XML (%s)" % m[:300])
        E(UNHOOK); E("() => { S.coId = null; S.view = 'home'; navHome('tally'); }"); pg.wait_for_timeout(600)

    # ---- review of round 2 (3, and low 5): the optional Allow line: Hide hides the steps the browser's silence opened;
    # one press asks one address (the browser's box needs one request)
    def allow_line():
        print("== R2-3. paired, 'prompt' on a public site: Allow, no box from the browser, then Hide")
        E("() => { FCTallySimple.LOCALB.pubPage = true; }")
        scene(devs, "prompt", "paired")
        q = "#app [data-tsm-allow-opt]"
        if not n(q + " [data-tsm-allow-go]"):
            ok(False, "R2-3. the Allow button shows (%s)" % txt(q)); E("() => { FCTallySimple.LOCALB.pubPage = null; }"); return
        LOOP["asked"].clear(); pg.click(q + " [data-tsm-allow-go]"); pg.wait_for_timeout(2600)
        pings = [u for u in LOOP["asked"] if "/ping" in u]
        ok(1 <= len(pings) <= 2, "R2-L5. one Allow press asks one address, not the whole range (%d: %s)" % (len(pings), sorted(set(re.sub(r"\?.*", "", u) for u in pings))[:12]))
        k = n(q + " [data-tsm-allow-steps] li")
        ok(k >= 3, "R2-3. no box from the browser: the steps under the line (%d)" % k)
        lab = txt(q + " [data-tsm-allow-how]")
        if n(q + " [data-tsm-allow-how]"): pg.click(q + " [data-tsm-allow-how]"); pg.wait_for_timeout(400)
        k2, lab2 = n(q + " [data-tsm-allow-steps] li"), txt(q + " [data-tsm-allow-how]")
        ok(lab == "Hide" and k2 == 0 and lab2 == "Show me how", "R2-3. Hide hides them (label %r, steps after %d, label now %r)" % (lab, k2, lab2))
        if n(q + " [data-tsm-allow-how]"): pg.click(q + " [data-tsm-allow-how]"); pg.wait_for_timeout(400)
        ok(n(q + " [data-tsm-allow-steps] li") >= 3 and txt(q + " [data-tsm-allow-how]") == "Hide", "R2-3. Show me how opens them again (%d)" % n(q + " [data-tsm-allow-steps] li"))
        E("() => { FCTallySimple.LOCALB.pubPage = null; }")

    for how in (() if ONLY else ("paired", "remembered")):
        print("== P. %s before, permission 'prompt' on a public site (a pairing made before Chrome 142), the cloud heard it with Tally open" % how)
        E("() => { FCTallySimple.LOCALB.pubPage = true; }")
        scene(devs, "prompt", how)
        prompt_scene(how)
        E("() => { FCTallySimple.LOCALB.pubPage = null; }")

    if not ONLY and look == "new" and width == 1366:
        print("== F4, F5. paired, permission denied, the cloud heard it with Tally open: every press says the browser's leave")
        scene(devs, "denied", "paired")
        E(HOOK)
        E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); S.coId = co.id; S.books = S.books || {}; try { doAct('ledRead'); } catch (e) { window.__toasts.push('THROW ' + e); } }")
        pg.wait_for_timeout(800); leave("F4. Read ledgers from Tally (ledRead)", E(TOASTS)); E(HOOK)
        E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Client Two'); S.coId = co.id; LK.names = null; LK._namesBusy = false; LK.loadNames(true); }")
        pg.wait_for_timeout(800); leave("F4. the ledger names from Tally (LK.loadNames)", E(TOASTS)); E(HOOK)
        # Read the year from Tally (fetchPartyYtd, the bill screens' file): loaded with them
        E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); S.coId = co.id; S.view = 'bill'; render(); }")
        for _ in range(20):
            if E("() => typeof fetchPartyYtd === 'function'"): break
            pg.wait_for_timeout(250)
        m = E("() => typeof fetchPartyYtd !== 'function' ? 'not loaded' : fetchPartyYtd('Made-up Party', '2026-27', 'Made-up Party Ledger').then((r) => 'returned ' + JSON.stringify(r), (e) => (e && e.message) || String(e))")
        leave("F4. Read the year from Tally (fetchPartyYtd)", m)
        # (review of round 2, L7: Review's Check in Tally, should it run blocked: the browser's leave, never "Nothing to check")
        E(HOOK)
        E("""async () => { const real = window.partyLedgerName; window.partyLedgerName = () => 'Made-up Party Ledger';
           try { await reviewCheckTally([{c: {party: {name: 'Made-up Party'}}, e: {id: 'made-up-e1', partyLedger: 'Made-up Party Ledger', x: {invoiceDate: '2026-06-01'}}}]); } catch (e) { window.__toasts.push('THROW ' + e); }
           window.partyLedgerName = real; S.revBusy = false; return 1; }""")
        leave("R2-L7. Review's Check in Tally (reviewCheckTally)", E(TOASTS))
        E("() => { S.view = 'home'; navHome('tally'); }"); pg.wait_for_timeout(600); E(HOOK)
        r = E("async () => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Client Two'); S.coId = co.id; try { return 'name=' + await ensureTallyCompany(co); } catch (e) { return 'THROW ' + (e && e.message || e); } }")
        leave("F5. paired: posting a client not linked through the cloud (ensureTallyCompany -> %s)" % r, E(TOASTS))
        print("== F3, F5. never paired, permission denied, the cloud heard this login's bridge a moment ago")
        scene(devs, "denied", "")
        E(HOOK)
        r = E("async () => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Client Two'); S.coId = co.id; try { return 'name=' + await ensureTallyCompany(co); } catch (e) { return 'THROW ' + (e && e.message || e); } }")
        # (fix round 1 of the check run: never paired, nothing of its own here: FinCom's cloud's fact, as on base)
        m = " | ".join(E(TOASTS)); ok("may not reach FinCom Bridge yet" not in m and "not open on any computer" in m, "F5. unpaired: posting keeps the cloud's fact, as on base (ensureTallyCompany -> %s: %s)" % (r, m[:260])); E(HOOK)
        m = E("() => Bridge.pair('123456').then(() => 'paired?', (e) => (e && ((e.code || '') + ': ' + e.message)) || String(e))")
        leave("F3. Bridge.pair (a typed code)", m)
        ok(m.startswith("bridge_blocked"), "F3. Bridge.pair: code bridge_blocked (%s)" % m[:80])
        E("() => { S.coId = null; try { doAct('bridgeConnect'); } catch (e) {} }"); pg.wait_for_timeout(500)
        if n("#bridgeCode"):
            pg.fill("#bridgeCode", "123456"); pg.keyboard.press("Enter"); pg.wait_for_timeout(5000)
            leave("F3. the Connect to FinCom Bridge code box (bridgeConnect)", [t for t in E(TOASTS) if "Connecting" not in t])
        else: ok(False, "F3. the code box opened")
        E(HOOK)
        # a 2.4.7 bridge in its window answers /ping, its /pair2 never answers (the browser cut it)
        LOOP["pings"] = {"9100": dict(PING(9100, PC + "\\zara", "go-7"), pairV=2, pairWindow=True, pairSalt="cd" * 16)}
        m = E("() => Bridge.pair('123456').then(() => 'paired?', (e) => (e && ((e.code || '') + ': ' + e.message)) || String(e))")
        leave("F3. Bridge.pair, its /pair2 cut", m)
        LOOP["pings"] = {}
        E(UNHOOK); E("() => { S.coId = null; S.view = 'home'; navHome('tally'); }"); pg.wait_for_timeout(600)

    # ---- review of round 3
    SUPBAD = re.compile(r"Start menu|FinCom cannot reach|6-digit code", re.I)
    SIGNBAD = re.compile(r"Bridge stopped|Start FinCom Bridge|Not answering|not set up|Install FinCom Bridge|is not open in Tally|Open TallyPrime", re.I)
    def silent(devs):
        for d in devs:
            d["last_seen"] = "ago:30"; d["info"]["beat"]["at"] = "ago:30"
            for bb in d["info"]["bridges"].values(): bb["at"] = "ago:30"
        return devs
    def support(name, blocked=True):
        E("() => { S.tallyMore = {support: true, page: true}; render(); }"); pg.wait_for_timeout(2000)
        sec = "#app [data-connect-section]"
        for when in ("open", "after Retry", "after Check my Tally"):
            if when == "after Retry": E("() => doAct('bridgeTest')"); pg.wait_for_timeout(3000)
            if when == "after Check my Tally": E("() => doAct('bridgeDiag')"); pg.wait_for_timeout(3000)
            b, t = body(), txt(sec)
            if blocked:
                ok(n(sec) >= 1 and not SUPBAD.search(b), "R3-1 %s, %s: the support page offers no start, no checklist, no 6-digit code (%s)" % (name, when, SUPBAD.findall(b)))
                ok("may not reach FinCom Bridge yet" in t and n(sec + " [data-bridge-allow-how]") == 1, "R3-1 %s, %s: This computer says the browser's leave with Show me how (%s)" % (name, when, t[-300:]))
            else:
                ok("FinCom cannot reach FinCom Bridge on this computer" in t and "may not reach FinCom Bridge yet" not in t, "R3-1 %s, %s: a bridge truly down keeps its checklist (%s)" % (name, when, t[-300:]))
        if blocked and n(sec + " [data-bridge-allow-how]"):
            pg.click(sec + " [data-bridge-allow-how]"); pg.wait_for_timeout(300)
            ok(n(sec + " [data-tsm-allow-steps] li") == 3, "R3-1 %s: Show me how opens the steps (%d)" % (name, n(sec + " [data-tsm-allow-steps] li")))
        E("() => { S.tallyMore = {}; render(); }"); pg.wait_for_timeout(300)
    def sign_panel(name, blocked=True):
        r = E("() => { const co = %s; return [tallyHereNow(co), tallyHereNow(null)].map((h) => [h.code, h.label, h.hint].join(' | ')); }" % ZC)
        if blocked:
            ok(all("may not reach FinCom Bridge yet" in x and not SIGNBAD.search(x) for x in r), "R3-4 %s: the client's Tally sign says the browser's leave (%s)" % (name, r))
        else:
            ok(all(x.startswith("stopped | Bridge stopped") for x in r), "R3-4 %s: a bridge truly down is still 'Bridge stopped' (%s)" % (name, r))
            return
        E("() => { const co = %s; S.coId = co.id; S.view = 'company'; render(); }" % ZC); pg.wait_for_timeout(1500)
        E("() => { S.tallyPanel = 1; render(); }"); pg.wait_for_timeout(1500)
        pt = E("() => { const e = document.querySelector('[data-overlay=tallypanel]'); return e ? e.innerText.replace(/\\s+/g, ' ') : ''; }")
        ok(bool(pt) and not SIGNBAD.search(pt) and len(re.findall("may not reach FinCom Bridge yet", pt)) == 1, "R3-4 %s: the Tally panel says the browser's leave once, no other cause (%s | %s)" % (name, SIGNBAD.findall(pt), pt[:400]))
        E("() => { S.tallyPanel = 0; S.coId = null; S.view = 'home'; navHome('tally'); }"); pg.wait_for_timeout(600)
    def nocloud_step(name):
        ok(attr(G, "data-tsm-hook") in ("blocked", "ask") and dl_shown() == 0, "R3-2 %s: step 1 is the browser's leave with no Download (hook %s, %d)" % (name, attr(G, "data-tsm-hook"), dl_shown()))
        acts = E("(g) => [...document.querySelectorAll(g + ' .tsm-now-act button, ' + g + ' .tsm-now-act a')].filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim())", G)
        ok(len(acts) == 1, "R3-2 %s: one action in step 1 (%s)" % (name, acts))
    def r3():
        print("== R3-1. Every support tool > This computer, paired and the browser not let in")
        scene([zara_dev(), hari_dev(), lina_dev()], "denied", "paired"); support("paired, denied, cloud heard")
        scene(silent([zara_dev(), hari_dev(), lina_dev()]), "denied", "paired"); support("paired, denied, cloud silent 30 min")
        scene([], "denied", "paired"); support("paired, denied, no cloud")
        E("() => { FCTallySimple.LOCALB.pubPage = true; }")
        scene([zara_dev(), hari_dev(), lina_dev()], "prompt", "paired"); support("paired, 'prompt' on a public site")
        E("() => { FCTallySimple.LOCALB.pubPage = null; }")
        scene([], "granted", "paired"); support("paired, permission granted, nothing answers", blocked=False)
        print("== R3-2. paired, remembered or kept, not let in, FinCom's cloud knows no bridge: no Download")
        for how in ("paired", "remembered", "kept"):
            scene([], "denied", how); nocloud_step(how + ", denied, no cloud")
        E("() => { FCTallySimple.LOCALB.pubPage = true; }")
        for how in ("paired", "remembered"):
            scene([], "prompt", how); nocloud_step(how + ", 'prompt' on a public site, no cloud")
        E("() => { FCTallySimple.LOCALB.pubPage = null; }")
        print("== R3-4. paired, denied, the cloud silent or absent: the client's Tally sign and the Tally panel")
        scene([], "denied", "paired"); sign_panel("no cloud")
        scene(silent([zara_dev(), hari_dev(), lina_dev()]), "denied", "paired"); sign_panel("cloud silent 30 min")
        scene([], "granted", "paired"); sign_panel("permission granted, nothing answers", blocked=False)
        print("== R3-L4. paired, denied, the cloud heard Tally closed: one Check again")
        beat = {"bridgePort": 9101, "windowsUser": PC + "\\zara", "tallyPort": 2512, "version": "2.5.23"}
        zc = T.dev(7, PC, "zara", tally="closed", opened=(), version="2.5.23", rec=(ZCO,), beat=beat,
                   ports=[{"port": 2512, "ok": False, "skipped": False, "n": 0, "error": "", "reason": "closed", "ms": 300}])
        zc["info"]["bridges"]["go-7"].update({"tallyPort": 2512, "bridgePort": 9101})
        for how in ("paired", "remembered"):
            scene([zc, hari_dev(), lina_dev()], "denied", how)
            ck = n("#app [data-tsm-top-check]") + n("#app [data-tsm-go=check]")
            ok(ck == 1, "R3-L4 %s. one Check again with the Allow line (step %s, %d)" % (how, attr(G, "data-tsm-guide"), ck))
        print("== R3-L3. an Allow the browser answers with no change event: the full look follows")
        E("() => { FCTallySimple.LOCALB.pubPage = true; }")
        scene([], "prompt", "kept")   # (fix round 1 of the check run: step 1's Allow needs this browser's own fact, here a kept record)
        if n(G + " [data-tsm-go=allow]"):
            LOOP["asked"].clear(); pg.click(G + " [data-tsm-go=allow]")
            E("() => { window.__permState = 'granted'; }")   # (no change event: a new query reads it)
            pg.wait_for_timeout(4500)
            ports = sorted(set(int(m) for m in re.findall(r"127\.0\.0\.1:(\d+)/ping", " ".join(LOOP["asked"]))))
            ok(len(ports) > 2, "R3-L3. granted with no event: the whole range looked at (%s)" % ports)
        else: ok(False, "R3-L3. the Allow button shows")
        E("() => { FCTallySimple.LOCALB.pubPage = null; }")
        print("== R3-L5, L6, L8. nothing blocked: base's words")
        scene(devs, "granted", "", {"9101": PING(9101, PC + "\\zara", "go-7")})
        h = E("() => { const r = tallyHereNow(%s); return [r.code, r.label]; }" % ZC)
        ok(h == ["none", "Tally not on this computer"], "R3-L5. an unpaired browser that may look: base's sign (%s)" % h)
        scene([hari_dev(), lina_dev()], "granted", "paired")
        if n(G + " [data-tsm-cloud-heard]"):
            ok(n(G + " details[data-tsm-more]") == 0, "R3-L6. not the browser's leave (hook %s): the logins' list as before, not folded" % attr(G, "data-tsm-hook"))
        else: ok(False, "R3-L6. the logins' list shows (hook %s)" % attr(G, "data-tsm-hook"))
        scene(devs, "granted", "signedout")
        sv = E("() => { const r = tallyServe('%s'); return r ? [r.how, r.id] : null; }" % ZCO)
        ok(sv and sv[0] == "own" and sv[1] == "go-7", "R3-L8. a bridge id with no key, the browser may look: this browser's own for posting, as before (%s)" % sv)

    if ONLY:
        if width == 1366: r3()
        pg.close(); return
    if look == "new" and width == 1366:
        sweep()
        allow_line()

    print("== K1. kept from before sign-out (this FinCom user), local reach blocked, the cloud heard it with Tally open (H1, L1)")
    scene(devs, "denied", "kept")
    kept_words(devs)
    print("== K2. kept, permission granted, nothing answers on 127.0.0.1, the cloud heard it 30 s ago (H2)")
    scene(devs, "granted", "kept")
    b = body()
    ok(not E("() => !!FCOwn.state().kept") and "last connected from this browser" not in b, "K2. the kept record means nothing when the browser can look (%s)" % E("() => JSON.stringify(FCOwn.state().kept || null)"))
    h = E("() => { const co = Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders'); const r = tallyHereNow(co); return [r.code, r.level, r.label]; }")
    ok(h[0] != "ready" and h[2] == "Tally not on this computer", "K2. the client's sign agrees with the page: not on this computer (%s)" % h)
    ok("Done · connected" not in b and "Connected to Tally" not in b, "K2. never two contradicting states on one screen (%s)" % b[:300])
    ok(dl_shown() >= 1, "K2. no bridge of this login found: Download, as before the branch (%s, %d)" % (attr(G, "data-tsm-guide"), dl_shown()))
    print("== K3. kept, local reach blocked, every bridge of the firm silent 30 minutes (L2)")
    stale = [zara_dev(), hari_dev(), lina_dev()]
    for d in stale:
        d["last_seen"] = "ago:30"; d["info"]["beat"]["at"] = "ago:30"
        for bb in d["info"]["bridges"].values(): bb["at"] = "ago:30"
    scene(stale, "denied", "kept")
    b = body()
    ok(dl_shown() == 0, "K3. no Download (%d)" % dl_shown())
    ok(n("#app [data-tsm-top-stopped]") == 0 and "stopped answering" not in b, "K3. one cause: no 'stopped answering' beside step 1 (%s)" % txt("#app [data-tsm-top-title]"))
    ok("has not heard from it since" in txt(G + " [data-tsm-now]") and n(G + " [data-tsm-allow=card]") == 1, "K3. step 1 says it, with the one action (%s)" % txt(G + " [data-tsm-now]")[:300])
    shot("k3-kept-stale")
    print("== R2-2. paired, permission denied, every bridge of the firm silent 30 minutes: one cause, one action")
    scene(stale, "denied", "paired")
    b = body()
    ok(dl_shown() == 0, "R2-2. paired: installed, so no Download (%d)" % dl_shown())
    ok(n("#app [data-tsm-top-stopped]") == 0 and "stopped answering" not in b, "R2-2. one cause: no 'stopped answering' while the browser cannot look (%s)" % txt("#app [data-tsm-top-title]"))
    ok(attr(G, "data-tsm-hook") == "blocked" and n(G + " [data-tsm-allow=card]") == 1, "R2-2. step 1 says the browser's leave, with its steps (%s)" % attr(G, "data-tsm-hook"))
    ck = n("#app [data-tsm-top-check]") + n("#app [data-tsm-go=check]")
    ok(ck == 1, "R2-L6. one Check again on the screen (%d)" % ck)
    ok(len(SENT.findall(b)) == 1, "R2-2. the permission sentence once (%d)" % len(SENT.findall(b)))
    shot("r2-paired-denied-silent30")
    print("== K4. a kept record of another FinCom user, and the device's old record alone: nothing kept (M3)")
    for how in ("keptother", "signedout"):
        scene(devs, "denied", how)
        ok(not E("() => !!FCOwn.state().kept") and "last connected from this browser" not in body() and attr(G, "data-tsm-hook") == "blocked", "M3 %s. not this user's kept bridge (%s)" % (how, txt(G + " [data-tsm-now]")[:200]))
    if look == "new" and width == 1366:
        r = E("""async () => { localStorage.removeItem(LocalOwner.P + 'keptbridge');
          const c0 = Bridge.call; Bridge.call = () => Promise.resolve({ok: true});
          Bridge.setCfg({key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}); Bridge.forget();
          await new Promise((r) => setTimeout(r, 300)); Bridge.call = c0;
          const k = JSON.parse(localStorage.getItem(LocalOwner.P + 'keptbridge') || 'null'), key = Bridge.cfg().key;
          doAct('bridgeOff'); await new Promise((r) => setTimeout(r, 100));
          return [k, key, localStorage.getItem(LocalOwner.P + 'keptbridge'), LocalOwner.sessUid() || LocalOwner.cur().uid || '', LocalOwner.firmKey(LocalOwner.P + 'keptbridge')]; }""")
        ok(r[0] and r[0].get("id") == "go-7" and r[0].get("uid", None) == r[3] and r[1] == "", "M3. sign-out keeps which bridge it was for this FinCom user, the key goes (%s)" % r)
        ok(r[2] is None, "M3. Settings › Turn off the bridge clears it (%s)" % r[2])
        ok(r[4] is True, "M3. a firm key: put aside with this person's copy when another person signs in here")

    print("== 2. never paired here, permission denied, the cloud hears the firm's bridges")
    scene(devs, "denied", "")
    b = body()
    ok(attr(G, "data-tsm-guide") == "1" and attr(G, "data-tsm-hook") == "blocked", "2. step 1, blocked (%s %s)" % (attr(G, "data-tsm-guide"), attr(G, "data-tsm-hook")))
    ok(len(SENT.findall(b)) == 1, "2. the sentence once on the page (%d): %s" % (len(SENT.findall(b)), b[:600]))
    subs = E("() => [...document.querySelectorAll('#app [data-tsm-guide] [data-tsm-allow-steps] li')].map((e) => e.textContent)")
    ok(len(subs) >= 4 and "Site settings" in " ".join(subs) and "Check again" in subs[-1], "2. numbered sub-steps (%s)" % subs)
    # (check round 1, causes low 1 / regression low 7: a browser with no fact of its own of a bridge here keeps base's
    # Download on "denied", whatever FinCom's cloud hears; only on its own line, never a second action beside Check again)
    alt = E("() => [...document.querySelectorAll('#app [data-tsm-dl-alt] a, #app [data-tsm-dl-alt] button')].filter((e) => /Download FinCom Bridge/.test(e.textContent) && e.offsetParent !== null).length")
    ok(dl_shown() >= 1 and dl_shown() == alt, "2. never paired here: base's Download, on its own line only (%d, alt %d)" % (dl_shown(), alt))
    ok(b.count("Not connected yet") <= 1, "2. 'Not connected yet' at most once (%d)" % b.count("Not connected yet"))
    ok(n(G + " details[data-tsm-more] [data-tsm-cloud-knows]") == 1 and attr(G + " details[data-tsm-more]", "open") is None, "2. the logins' list folded under More (for support)")
    ok("Tally’s port 2512 is used by" not in b, "2. nothing of another login said while folded")
    ck = n("#app [data-tsm-top-check]") + n("#app [data-tsm-go=check]")
    ok(ck == 1, "R2-L6 unpaired. one Check again on the screen (%d)" % ck)
    pg.locator("#app [data-tsm-top-check], #app [data-tsm-go=check]").first.click(); pg.wait_for_timeout(3500)
    b = body()
    ok(len(SENT.findall(b)) == 1 and n("#app [data-tsm-top-checked]") == 1, "2. after Check again: still once (%d): %s" % (len(SENT.findall(b)), txt("#app [data-tsm-top-checked]")))
    shot("2-unpaired-denied")

    print("== 2b. never paired, permission not asked yet: Allow asks the browser")
    # (the app is served from localhost here, which Chrome never asks about: the page is told it is a public site, as FinCom is)
    E("() => { FCTallySimple.LOCALB.pubPage = true; }")
    # (fix round 1 of the check run, states 3 / regression 1: "prompt" with no fact of this browser's own of a bridge here is a
    # laptop as on base: its page and its Download, never "press Allow. Nothing else is needed")
    scene(devs, "prompt", "")
    b = body()
    ok(attr(G, "data-tsm-hook") != "ask" and n(G + " [data-tsm-go=allow]") == 0 and "Nothing else is needed" not in b and dl_shown() >= 1,
       "2b. never paired, nothing of its own: the laptop page as on base, with the Download (hook %s, dl %d)" % (attr(G, "data-tsm-hook"), dl_shown()))
    # (the Allow step: a bridge kept here from before sign-out, which FinCom's cloud does not list: this browser's own fact)
    scene([], "prompt", "kept")
    ok(attr(G, "data-tsm-hook") == "ask" and n(G + " [data-tsm-go=allow]") == 1, "2b. step 1 asks to allow, with Allow (%s)" % attr(G, "data-tsm-hook"))
    ok(dl_shown() == 0, "2b. no Download while this browser knows its bridge")
    ok(n("#app [data-tsm-top-check]") == 0 and "Allow" in txt("#app [data-tsm-top-sub]") and "Check again" not in txt("#app [data-tsm-top-sub]"),
       "L2 (round 1). one action: the top points at Allow, no Check again beside it (%d, %s)" % (n("#app [data-tsm-top-check]"), txt("#app [data-tsm-top-sub]")))
    ok("only on the computer where TallyPrime runs" in txt(G + " [data-tsm-now]"), "L4 (round 1). the Allow words say it is only for the Tally computer (%s)" % txt(G + " [data-tsm-now]")[:300])
    LOOP["asked"].clear()
    if n(G + " [data-tsm-go=allow]"): pg.click(G + " [data-tsm-go=allow]"); pg.wait_for_timeout(1500)
    ok(any("/ping" in u for u in LOOP["asked"]), "2b. Allow sent a request to 127.0.0.1, which brings up the browser's own question (%d)" % len(LOOP["asked"]))
    # M1: the browser showed no box (still "prompt" 1.5 s later): the steps by hand; the button waits while it looks
    pg.wait_for_timeout(1500)
    lis = E("() => [...document.querySelectorAll('#app [data-tsm-guide] [data-tsm-allow=card] [data-tsm-allow-steps] li')].map((e) => e.textContent)")
    ok(len(lis) >= 4 and "Site settings" in " ".join(lis), "M1. no box shown: the steps to allow it by hand (%s)" % lis)
    E("() => { FCTallySimple.LOCALB.busy = true; render(); }"); pg.wait_for_timeout(400)
    ok(attr(G + " [data-tsm-go=allow]", "disabled") is not None, "M1. Allow waits while a look is busy")
    LOOP["asked"].clear(); E("() => { const b = document.querySelector('#app [data-tsm-guide] [data-tsm-go=allow]'); if (b) b.click(); }"); pg.wait_for_timeout(500)
    ok(len(LOOP["asked"]) == 0, "M1. no new look while one is busy (%d)" % len(LOOP["asked"]))
    E("() => { FCTallySimple.LOCALB.busy = false; render(); }")
    shot("2b-unpaired-prompt")
    E("() => { FCTallySimple.LOCALB.pubPage = null; }")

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

def run_pairlink(br):
    # F3 (round 1): FinCom opened by FinCom Bridge itself ("Connect FinCom on this computer…": #pair=<code>-<secret>), the
    # browser not let in to 127.0.0.1: the bridge that opened the page is running, so never "not running"
    print("\n######## F3. the #pair= link FinCom Bridge opens, permission denied")
    pg = br.new_page(viewport={"width": 1366, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script(PERM)
    pg.add_init_script("window.__toasts = []; (function w(){ if (typeof window.toast === 'function' && !window.__hooked) { window.__hooked = 1; const t0 = window.toast; window.toast = function (m) { window.__toasts.push(String(m)); try { return t0.apply(this, arguments); } catch (e) {} }; } else if (!window.__hooked) setTimeout(w, 5); })();")
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), lambda r: r.abort("failed"))
    pg.goto("http://localhost:%d/#pair=123456-%s" % (PORT, "ab" * 16)); pg.wait_for_timeout(9000)
    ts = [t for t in pg.evaluate("() => window.__toasts") if re.search("connect|bridge", t, re.I)]
    m = " | ".join(ts)
    ok(bool(ts) and m.startswith("This browser may not reach FinCom Bridge yet.") and not re.search(r"not running|Install FinCom Bridge|Could not connect|choose “Connect FinCom", m),
       "F3. the #pair= link says the browser's leave, alone (got: %s)" % m[:300])
    acts = pg.evaluate("() => [...document.querySelectorAll('#toast [data-toast-act]')].map((e) => e.textContent)")
    ok("Show me how" in acts, "F3. with Show me how (%s)" % acts)
    pg.close()

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        if not ONLY: run_pairlink(br)
        for look in ("new", "legacy"):
            for w in (1366, 1500): run(br, look, w)
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

if __name__ == "__main__":
    main()
