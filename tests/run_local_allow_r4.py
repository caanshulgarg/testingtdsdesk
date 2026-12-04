"""python3 run_local_allow_r4.py - next-fix-local-allow, review of round 4 (verify:causes:r2 1-4, verify:states:r2 5-9 and
11): ONE decision of "only the browser's leave is missing" (FCOwn.blocked, app/src/lib/ownBridge.js; Bridge.leaveOff
asks it) and every surface worded from it. Made-up data (tests/run_local_allow.py fixtures: SRV9, zara, hari, lina).
  T1 the table, for each permission (granted / "prompt" on a public site / denied) x this browser's record of a bridge
     (paired: a key / remembered: found here before / kept: from before sign-out / none) x FinCom's cloud (heard now /
     every bridge silent 30 min / no record): Bridge.leaveOff() is the expected decision, and the Tally page's step, the
     client's Tally sign (tallySignNow, tallyHereNow), the top Tally sign (tallyStatus) and its panel, the Post to Tally
     line (postLineFor) and the bridge presses (ensureTallyCompany, TallyRead.raw) give the same single cause and action:
     blocked: the browser's leave (or a fact of the cloud that holds anyway), never "not running", Install, Download,
     Start, Connect, "not set up", "Offline since" or a second cause in the panel; not blocked: never the leave's words.
  T2 the support page's This computer (3, 7, 8): a remembered, kept or unpaired browser, denied: the leave with Show me
     how, no Connect, no 6-digit code; paired and denied: the cause said once.
  T3 (9) the permission turned to denied while the page is open: the page's Allow line within 3 s.
  T4 (11) "prompt", the cloud hears the bridge: Allow is the one action (no top Check again beside it).
  Review of round 5: T1 "prompt" on a public site is the leave whatever this browser knows (states 2), step 1's Download
     only on its own line (causes low 1, states low 4), no "did not prove itself" without a key; T2 the This computer card
     from Bridge.leaveOff alone, denied and "prompt", remembered x heard/silent30/no record (causes 1); T5 connectNow says
     Bridge.BLOCKED (causes low 2); T6 the review bar's reason (causes low 3).
LA4_LOOKS=new (default; T2-T4 in the first look); the legacy look runs apart, tests/run_local_allow_r4_legacy.py (each run under 10 minutes). LA4_SCENES=<regex> narrows T1.
TDSDESK_SITE=../app/dist-test python3 run_local_allow_r4.py"""
import os, re, sys, json, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import run_local_allow as L
T, TS = L.T, L.TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TALLY_PORT", "9676"))
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
LEAVE = re.compile(r"may not reach FinCom Bridge yet|reach apps on this computer|press Allow", re.I)
BAD = re.compile(r"not running|not answering|Start it|Start menu|Start FinCom|Bridge stopped|Download FinCom|Install FinCom|install it|FinCom cannot reach|"
                 r"Tally is not connected|Connect FinCom Bridge|Connect this computer|not connected to FinCom Bridge|Bridge not connected|did not prove|6-digit|"
                 r"not set up|Offline since|is offline|No word from|Waiting for Tally", re.I)
# facts of FinCom's cloud that hold whatever the browser may reach (a client not linked, its company not open anywhere)
FACT = re.compile(r"not open on any computer|different company is open|not linked|Link to Tally|Choose the Tally company|Confirm the Tally company|Allow posting", re.I)
OKW = re.compile(r"^(Tally ready|Connected|Tally in sync|Nothing waits)", re.I)
ZC = "Object.values(S.companies).find((c) => c.name === 'Made-up Zara Traders')"
TC = "Object.values(S.companies).find((c) => c.name === 'Made-up Client Two')"
SURF = """async () => {
  const ZC = %s, TC = %s, j = (r) => [r.reason, r.fix].filter(Boolean).join(' ');
  const o = {leave: Bridge.leaveOff()};
  const s2 = tallySignNow(TC), sz = tallySignNow(ZC); o.sign = [[s2.on, j(s2)], [sz.on, j(sz)]];
  o.here = [tallyHereNow(ZC), tallyHereNow(null)].map((h) => [h.level, h.label, h.hint]);
  o.status = [tallyStatus(ZC), tallyStatus(null)].map((t) => [t.level, t.label, t.say]);
  const co = Object.assign({}, TC, {postTo: TC.name}), cs = window.choiceState; window.choiceState = () => 'confirmed';
  try { o.post = typeof postLineFor === 'function' ? postLineFor(co).action : '(no postLineFor)'; } finally { window.choiceState = cs; }
  const t0 = []; const tt = window.toast; window.toast = function (m) { t0.push(String(m)); };
  try { await ensureTallyCompany(TC); } catch (e) { t0.push('THROW ' + (e.message || e)); } finally { window.toast = tt; }
  o.ensure = t0.join(' | ');
  try { await TallyRead.raw('/daybook?x=1', 3000); o.raw = '(read)'; } catch (e) { o.raw = String(e.message || e); }
  return o; }""" % (ZC, TC)

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    looks = os.environ.get("LA4_LOOKS", "new").split(",")
    with sync_playwright() as p:
        br = p.chromium.launch()
        for look in looks: run(br, look, extra=(look == looks[0]))
    print("\npage errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    raise SystemExit(1 if fails else 0)

def run(br, look, extra):
    print("\n######## %s look, 1366 wide" % look)
    pg = br.new_page(viewport={"width": 1366, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script(L.PERM)
    pg.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % ("on" if look == "new" else "off"))
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(L.LATEST)))
    LOOP = {"pings": {}}
    def loop(route):
        m = re.match(r"http://127\.0\.0\.1:(\d+)/ping", route.request.url)
        j = LOOP["pings"].get(m.group(1)) if m else None
        if j: route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps(j))
        else: route.abort("failed")
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), loop)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    pg.set_default_timeout(8000)
    E = lambda js, *a: pg.evaluate(js, *a)
    n = lambda sel: pg.locator(sel).count()
    txt = lambda sel: re.sub(r"\s+", " ", " ".join(pg.locator(sel).all_inner_texts())).strip()
    G = "#app [data-tsm-guide]"
    def scene(devs, perm, rec, pub, pings=None, wait=3200):
        E("(v) => window.__permSet(v)", perm)
        E(T.SETUP, [devs, L.comps(devs[0]["id"]) if devs else [], [], "owner", L.CLIENTS, True, L.BOOKS])
        E("() => { window.__linksApi = false; }")
        E(TS.EXTRA, [[], [], [], {}, []]); E(TS.FORGET)
        LOOP["pings"] = pings or {}
        E("(p) => { FCTallySimple.LOCALB.pubPage = p ? true : null; }", pub)
        E("""(rec) => { try { localStorage.removeItem('tdsdesk:bridge'); localStorage.removeItem(LocalOwner.P + 'keptbridge'); localStorage.removeItem(LocalOwner.P + 'ownbridge'); } catch (e) {}
          const so = {key: '', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'};
          const c = {paired: {key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'}, kept: so}[rec];
          Bridge.setCfg(c || {key: '', bridgeId: '', url: 'http://127.0.0.1:9100'});
          const uid = LocalOwner.sessUid() || LocalOwner.cur().uid || '';
          if (rec === 'kept') localStorage.setItem(LocalOwner.P + 'keptbridge', JSON.stringify({id: 'go-7', url: 'http://127.0.0.1:9101', at: '2026-12-03T10:15:00.000Z', uid}));
          if (rec === 'remembered') localStorage.setItem(LocalOwner.P + 'ownbridge', JSON.stringify({id: 'go-7', port: 9101, user: 'SRV9\\\\zara'}));
          Bridge.st = {state: 'off', sessions: [], open: [], at: Date.now(), error: ''}; }""", rec)
        E("() => { const L = FCTallySimple.LOCALB; Object.assign(L, {list: null, busy: false, at: 0, ports: '', sig: '', n: 1, perm: undefined, noBox: false}); FCTallySimple.rescanLocal(); }")
        E("() => Bridge.on() ? Bridge.refresh(true).catch(() => {}) : null")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; S.tallyTab = 'computers'; S.tallyPanel = 0; navHome('tally'); }")
        pg.wait_for_timeout(wait)
    def silent(devs):
        for d in devs:
            d["last_seen"] = "ago:30"; d["info"]["beat"]["at"] = "ago:30"
            for bb in d["info"]["bridges"].values(): bb["at"] = "ago:30"
        return devs
    heard = lambda: [L.zara_dev(), L.hari_dev(), L.lina_dev()]
    CLOUD = (("heard", heard), ("silent30", lambda: silent(heard())), ("nocloud", lambda: []))
    PERMS = (("granted", False), ("prompt", True), ("denied", False))
    sel = os.environ.get("LA4_SCENES", "")
    def page():
        acts = E("(g) => [...document.querySelectorAll(g + ' .tsm-now-act button, ' + g + ' .tsm-now-act a')].filter((e) => e.offsetParent !== null).map((e) => e.textContent.trim())", G)
        dl = E("() => [...document.querySelectorAll('#app a, #app button')].filter((e) => /Download FinCom Bridge/.test(e.textContent) && e.offsetParent !== null).length")
        return {"hook": pg.get_attribute(G, "data-tsm-hook") if n(G) else None, "acts": acts, "dl": dl, "opt": n("#app [data-tsm-allow-opt]"),
                "alt": E("() => [...document.querySelectorAll('#app [data-tsm-dl-alt] a, #app [data-tsm-dl-alt] button')].filter((e) => /Download FinCom Bridge/.test(e.textContent) && e.offsetParent !== null).length"),
                "text": txt("#app [data-tsm-guide]") + " " + txt("#app [data-tsm-top]")}
    def panel():
        E("() => { const co = %s; S.coId = co.id; S.view = 'company'; S.tallyPanel = 1; render(); }" % ZC); pg.wait_for_timeout(900)
        t = E("() => { const e = document.querySelector('[data-overlay=tallypanel]'); return e ? e.innerText.replace(/\\s+/g, ' ') : ''; }")
        E("() => { S.tallyPanel = 0; S.coId = null; S.view = 'home'; navHome('tally'); }"); pg.wait_for_timeout(300)
        return t
    print("== T1. the table: one decision, every surface from it")
    for perm, pub in PERMS:
        for rec in ("paired", "remembered", "kept", "none"):
            for cv, devs in CLOUD:
                name = "%s/%s/%s" % (perm, rec, cv)
                if sel and not re.search(sel, name): continue
                scene(devs(), perm, rec, pub)
                # review of round 5 (states 2): "prompt" on a public site is the browser's leave whatever this browser
                # knows (nothing can be known until Allow is pressed): the page leads with Allow, so does every surface
                want = perm != "granted"
                pgw = page(); o = E(SURF); pt = panel()
                bad = []
                ok(o["leave"] == want, "T1 %s: Bridge.leaveOff() is %s (%s)" % (name, want, o["leave"]))
                if want:
                    # each surface: no other cause; a cause it gives is the leave (or a fact of the cloud)
                    for i, (on, w) in enumerate(o["sign"]):
                        if BAD.search(w) or (not on and w and not (LEAVE.search(w) or FACT.search(w))): bad.append(("sign", i, w))
                    for lv, lab, hint in o["here"]:
                        s = lab + " / " + hint
                        if BAD.search(s) or (lv != "ok" and not (LEAVE.search(hint) or FACT.search(hint) or lv == "warn")): bad.append(("here", s))
                    for lv, lab, say in o["status"]:
                        if BAD.search(lab + " / " + say): bad.append(("status", lab + " / " + say))
                    if BAD.search(o["post"]) or (o["post"] and not (LEAVE.search(o["post"]) or FACT.search(o["post"]))): bad.append(("post", o["post"]))
                    for k in ("ensure", "raw"):
                        if BAD.search(o[k]) or (o[k] and o[k] != "(read)" and not LEAVE.search(o[k])): bad.append((k, o[k]))
                    if BAD.search(pt) or len(re.findall("may not reach FinCom Bridge yet", pt)) > 1: bad.append(("panel", sorted(set(x.lower() for x in BAD.findall(pt))), pt[:300]))
                    if pgw["hook"] in ("blocked", "ask"):
                        # (review of round 5, causes low 1, states low 4: one primary action, Allow or Check again; a Download
                        # only on its own line under "If FinCom Bridge is not installed", and never when this browser knows it is)
                        if len(pgw["acts"]) != 1 or any(re.search("Download", a) for a in pgw["acts"]) or (rec != "none" and pgw["dl"]) or pgw["dl"] != pgw["alt"]:
                            bad.append(("page step", pgw["acts"], pgw["dl"], pgw["alt"]))
                    elif not pgw["opt"]: bad.append(("page: no Allow line", pgw["hook"], pgw["text"][:200]))
                    if re.search(r"not running|not answering|Start FinCom|Bridge stopped|Install FinCom|Connect this computer|6-digit|Offline since|Chrome does not let FinCom reach", pgw["text"], re.I): bad.append(("page words", pgw["text"][:300]))
                else:
                    said = [k for k, v in (("sign", json.dumps(o["sign"])), ("here", json.dumps(o["here"])), ("status", json.dumps(o["status"])), ("post", o["post"]), ("ensure", o["ensure"]), ("raw", o["raw"]), ("panel", pt)) if "may not reach FinCom Bridge yet" in v]
                    if said: bad.append(("the leave's words while not blocked", said))
                    if perm == "granted" and pgw["opt"]: bad.append(("page: Allow line while granted",))
                # (review of round 5, states 2: a browser that never held a key: nothing "did not prove itself")
                if rec != "paired" and re.search("did not prove", o["raw"]): bad.append(("raw: a false cause for a browser with no key", o["raw"]))
                ok(not bad, "T1 %s: every surface gives one cause, one action (%s)" % (name, bad))
    if not extra:
        pg.close(); return
    print("== T2. the support page's This computer")
    sec = "#app [data-connect-section]"
    def support():
        E("() => { S.tallyMore = {support: true, page: true}; render(); }"); pg.wait_for_timeout(2000)
        return txt(sec), n(sec + " [data-bridge-allow-how]"), E("(s) => [...document.querySelectorAll(s + ' [data-act=bridgeConnect]')].filter((e) => e.offsetParent !== null).length", sec)
    # (review of round 5, causes 1: the This computer card decides from Bridge.leaveOff alone, whatever FinCom's cloud lists
    # for a remembered bridge: never "Offline", "Turn it on" or "Connected" above the leave; "prompt" on a public site too)
    for perm, pub in (("denied", False), ("prompt", True)):
        for rec in ("remembered", "kept", "none"):
            for cv, devs in (("heard", heard), ("silent30", lambda: silent(heard())), ("nocloud", lambda: [])):
                scene(devs(), perm, rec, pub)
                t, how, conn = support()
                card = txt("#app [data-status-card]")
                okc = not re.search(r"Offline|Turn it on|Connected|Tally open|Tally not open|Chrome does not let FinCom reach", card)
                ok("may not reach FinCom Bridge yet" in t and how == 1 and conn == 0 and okc and not re.search("6-digit|Start menu|FinCom cannot reach|Chrome does not let FinCom reach", t),
                   "T2 %s, %s, %s: This computer says the leave with Show me how, no Connect, no 6-digit code, no other state on the card (how %d, connect %d, card %s: %s)" % (rec, perm, cv, how, conn, card[:200], t[-260:]))
    for cv, devs in (("heard", heard), ("silent30", lambda: silent(heard())), ("nocloud", lambda: [])):
        scene(devs(), "denied", "paired", False)
        support()
        both = txt("#app [data-status-card]") + " " + txt(sec)
        k = len(re.findall("reach apps on this computer", both))
        ok(k == 1, "T2 paired, denied, %s: the support page says the cause once (%d: %s)" % (cv, k, both[:300]))
    print("== T5. the support page's connect look words the leave as every other surface (Bridge.BLOCKED)")
    for perm, pub in (("denied", False), ("prompt", True)):
        for rec in ("remembered", "none"):
            scene(heard(), perm, rec, pub)
            r = E("async () => { const r = await FCTallyConnect.connectNow(); return [r.st, r.say, Bridge.BLOCKED]; }")
            ok(r[1] == r[2], "T5 %s/%s: connectNow says Bridge.BLOCKED (%s)" % (perm, rec, r[:2]))
    print("== T6. Check year in Tally's 'Why the check waits': the leave, not 'FinCom Bridge running'")
    scene(heard(), "denied", "remembered", False)
    E("""() => { const c = newCompany({name: "Made-up Review Co"}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; S.coId = c.id;
      const e = newEntry("Manual entry"); Object.assign(e.x, {vendorName: "Made-up Vendor", invoiceNo: "MU/1", invoiceDate: "2026-09-02", taxable: 1000, total: 1000});
      e.natureId = rules()[1].id; e.partyLedger = "Made-up Vendor"; e.expenseLedger = "Professional Charges"; S.data[c.id].entries[e.id] = e; window.__rvc = c.id; }""")
    E("() => openCompany(window.__rvc).then(() => goStep('review', 'bills'))"); pg.wait_for_timeout(1500)
    why = E("() => [...document.querySelectorAll('#app .actionbar [data-ab-why] > summary, #app .actionbar button[title]')].map((e) => e.title).join(' | ')")
    ok("may not reach FinCom Bridge yet" in why and "FinCom Bridge running" not in why, "T6 the review bar says the browser's leave as the reason (%s)" % why[:300])
    E("() => { delete S.companies[window.__rvc]; delete S.data[window.__rvc]; S.coId = null; S.view = 'home'; navHome('tally'); }")
    E("() => { S.tallyMore = {}; render(); }")
    print("== T3. the permission turned to denied while the page is open")
    scene(heard(), "granted", "remembered", False, pings={"9101": L.PING(9101, L.PC + "\\zara", "go-7")}, wait=4500)
    before = (n("#app [data-tsm-allow-opt]"), pg.get_attribute(G, "data-tsm-hook") if n(G) else None)
    LOOP["pings"] = {}; E("() => window.__permSet('denied')"); pg.wait_for_timeout(3000)
    after = (n("#app [data-tsm-allow-opt]"), pg.get_attribute(G, "data-tsm-hook") if n(G) else None)
    ok(before[0] == 0 and (after[0] >= 1 or after[1] == "blocked"), "T3 the Allow line within 3 s of the permission turned to denied (before %s, after %s)" % (before, after))
    print("== T4. 'prompt', the cloud hears the bridge: Allow is the one action")
    for rec in ("paired", "remembered"):
        scene(heard(), "prompt", rec, True)
        ok(n("#app [data-tsm-allow-go]") == 1 and n("#app [data-tsm-top-check]") == 0, "T4 %s: Allow with no top Check again (allow %d, check %d)" % (rec, n("#app [data-tsm-allow-go]"), n("#app [data-tsm-top-check]")))
    pg.close()

if __name__ == "__main__":
    main()
