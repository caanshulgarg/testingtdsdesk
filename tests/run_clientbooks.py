"""python3 run_clientbooks.py - Clients' books (the owner's approved v4 design, 30-Dec-2026), the new look's Tally page,
on the built site (app/dist-test). Made-up names, logins and GUIDs only.
  1. the list is always there: every client, Books in (T / Z marks, "— Not linked"), one of 5 status words, Last read, one
     button; the compact top line (Your Tally: connected, Check again, Download FinCom Bridge <latest>); the office folded;
     For support closed; no computer name and no Windows login on the page
  2. the 4 chips and their counts (Needs you counts red and amber); a chip filters; search
  3. a row opens in place: What to do, the figures, the More links (Read again now, Bring another year, Upload a Day Book
     file, Read history, Change company, Unlink, For support); the rest of the list stays
  4. Link ▾ opens "Where are X's books?" under its row: Tally, Zoho Books and QuickBooks (Coming soon, disabled)
  5. nothing linked yet: every client "Not linked" with Link ▾, A–Z, the red top line, the list still there
  6. an old bridge: the amber line in the top card, and counted in the office line
  7. a phone (390): cards, no sideways scroll, the two buttons in one row
SHOTS=<dir>: the 5 views of the design (desktop 1280 and iPhone, deviceScaleFactor 2)
"""
import os, re, sys, json, copy, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import run_tally_page_clean as T
import run_tally_simple as TS
import run_local_allow as LA
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("CLIENTBOOKS_PORT", "9693"))
SHOTS = os.environ.get("SHOTS", "")
LATEST = {"setup": {"version": "2.5.46", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.46.exe", "sha256": "cd" * 32}}
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

ZCO, VCO, BCO = LA.ZCO, "MADE-UP VERMA SONS 2025-26", "MADE-UP BANSAL TRADERS"
ZARA, VERMA, BANSAL, KAPOOR, GUPTA = "Made-up Zara Traders", "Made-up Verma Sons", "Made-up Bansal Traders", "Made-up Kapoor Foods", "Made-up Gupta Exports"
FREE = ["Made-up Arora Pharma", "Made-up Jain Hardware"]
CLIENTS = [ZARA, VERMA, BANSAL, KAPOOR, GUPTA] + FREE
OTHERS = [("lina", "2.5.46", 2), ("ravi", "2.5.31", 3), ("meena", "2.5.46", 5)]
G1, G2 = "aaaaaaaa-0000-4000-8000-000000000001", "aaaaaaaa-0000-4000-8000-000000000002"

def devs(own_ver):
    d = LA.zara_dev(); d["version"] = own_ver
    b7 = d["info"]["bridges"]["go-7"]; b7["version"] = own_ver; d["info"]["beat"]["version"] = own_ver
    for i, (u, v, ago) in enumerate(OTHERS):
        b = copy.deepcopy(b7); b.update({"user": LA.PC + "\\" + u, "version": v, "at": "ago:%s" % ago, "bridgePort": 9110 + i, "open": []})
        d["info"]["bridges"]["go-%d" % (20 + i)] = b
    d["info"]["user"] = LA.PC + "\\zara"
    return [d]

def comps(dev_id, linked=True):
    if not linked: return [{"company": ZCO, "client_id": None, "device_id": dev_id, "gstin": "", "last_seen": "ago:1"}]
    return [{"company": ZCO, "client_id": "NAME:" + ZARA, "device_id": dev_id, "gstin": "", "last_seen": "ago:1"},
            {"company": VCO, "client_id": "NAME:" + VERMA, "device_id": dev_id, "gstin": "", "last_seen": "ago:300"},
            {"company": BCO, "client_id": "NAME:" + BANSAL, "device_id": dev_id, "gstin": "", "last_seen": "ago:300"}]

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        run(br, "desktop", {"width": 1280, "height": 900})
        run(br, "phone", {"width": 390, "height": 844})
    ok(not errors, "no page errors (%s)" % errors[:3])
    print("%d failed" % len(fails) if fails else "all passed")
    sys.exit(1 if fails else 0)

def run(br, name, vp):
    phone = name == "phone"
    ctx = br.new_context(viewport=vp, device_scale_factor=2, is_mobile=phone, has_touch=phone)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.add_init_script(LA.PERM)
    pg.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); localStorage.setItem('fincom:sideFolded', '0'); } catch (e) {}")
    pg.route(re.compile(r".*sentry.*", re.I), lambda r: r.abort())
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
    LOOP = {"pings": {}}
    def loop(route):
        m = re.match(r"http://127\.0\.0\.1:(\d+)/ping", route.request.url); j = LOOP["pings"].get(m.group(1)) if m else None
        if j: route.fulfill(status=200, content_type="application/json", headers={"Access-Control-Allow-Origin": "*"}, body=json.dumps(j))
        else: route.abort("failed")
    pg.route(re.compile(r"^http://(127\.0\.0\.1|localhost):9[01]\d\d/"), loop)
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = lambda js, *a: pg.evaluate(js, *a)
    n = lambda sel: pg.locator(sel).count()
    def scene(own_ver="2.5.46", linked=True, mine=True):
        ping = dict(LA.PING(9101, LA.PC + "\\zara", "go-7"), version=own_ver)
        LOOP["pings"] = {"9101": ping} if mine else {}
        E("(v) => window.__permSet(v)", "granted")
        dv = devs(own_ver)
        books = {ZARA: LA.BOOKS[LA.CLIENTS[0]]} if linked else {}
        E(T.SETUP, [dv, comps(dv[0]["id"], linked), [], "owner", CLIENTS, True, books])
        E("() => { window.__linksApi = false; }"); E(TS.EXTRA, [[], [], [], {}, []]); E(TS.FORGET)
        # Zoho Books: two clients' organisations (one connected, one whose sign-in ended); made-up
        E("""([linked, k, g]) => { const id = (n) => (Object.values(S.companies).find((c) => c.name === n) || {}).id;
          const cs = linked ? [{ id: 'zc-1', client: String(id(k)), status: 'connected', orgName: 'Made-up Kapoor Foods', lastSync: new Date(Date.now() - 3600e3).toISOString() },
            { id: 'zc-2', client: String(id(g)), status: 'needs_sign_in', orgName: 'Made-up Gupta Exports', lastSync: new Date(Date.now() - 9 * 864e5).toISOString() }] : [];
          ZohoB.st.data = { grants: [], connections: cs }; ZohoB.st.at = Date.now(); ZohoB.load = () => Promise.resolve(ZohoB.st.data); }""", [linked, KAPOOR, GUPTA])
        # two Tally companies named like Bansal's: nothing is read until an owner picks (migration 283)
        E("""([on, b, co, g1, g2]) => { const id = (Object.values(S.companies).find((c) => c.name === b) || {}).id;
          if (!window.__lr0) window.__lr0 = { f: LinkRec.forClient, n: LinkRec.isName };
          LinkRec.st.pick = on ? { 'bk-bansal': { guids: [g1, g2] } } : {};
          LinkRec.forClient = (cid) => on && cid === id ? [{ book_id: 'bk-bansal', company: co, company_guid: null }] : window.__lr0.f.call(LinkRec, cid);
          LinkRec.isName = (x, c) => (x && x.book_id === 'bk-bansal') ? true : window.__lr0.n.call(LinkRec, x, c); }""", [linked, BANSAL, BCO, G1, G2])
        E("""(mine) => { try { localStorage.removeItem('tdsdesk:bridge'); localStorage.removeItem(LocalOwner.P + 'keptbridge'); localStorage.removeItem(LocalOwner.P + 'ownbridge'); } catch (e) {}
          Bridge.setCfg(mine ? {key: 'made-up-browser-key', bridgeId: 'go-7', url: 'http://127.0.0.1:9101'} : {key: '', bridgeId: '', url: 'http://127.0.0.1:9100'});
          Bridge.st = {state: 'off', sessions: [], open: [], at: Date.now(), error: ''}; }""", mine)
        E("() => { const L = FCTallySimple.LOCALB; Object.assign(L, {list: null, busy: false, at: 0, ports: '', sig: '', n: 1, perm: undefined, noBox: false}); FCTallySimple.rescanLocal(); }")
        E("() => Bridge.on() ? Bridge.refresh(true).catch(() => {}) : null")
        if not mine: E("() => window.FCFirstLink && FCFirstLink.reset()")   # (no bridge on this computer: nothing found to pair)
        E("() => { S.firm.firmName = 'Made-up Mehra & Co'; S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyGuide = {}; S.tsm = null; S.cbUi = null; S.tallyTab = 'computers'; S.tallyFocus = ''; navHome('tally'); }")
        pg.wait_for_timeout(4500)
    rows = lambda: E("() => [...document.querySelectorAll('#app [data-cb-row]')].map((r) => [r.querySelector('[data-cb-name]').textContent, r.getAttribute('data-cb-status'), r.getAttribute('data-cb-books'), (r.querySelector('[data-cb-act]') || {}).textContent || ''])")
    chips = lambda: E("() => Object.fromEntries([...document.querySelectorAll('#app [data-cb-chip]')].map((c) => [c.getAttribute('data-cb-chip'), Number(c.querySelector('[data-cb-n]').getAttribute('data-cb-n'))]))")
    def shot(fn):
        if not SHOTS: return
        os.makedirs(SHOTS, exist_ok=True)
        E("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(300)
        h = E("() => Math.ceil(document.documentElement.scrollHeight)"); pg.set_viewport_size({"width": vp["width"], "height": h}); pg.wait_for_timeout(500)
        path = os.path.join(SHOTS, fn + ".png"); pg.screenshot(path=path); print("  shot", path)
        pg.set_viewport_size(vp); pg.wait_for_timeout(300)
    print("== %s" % name)

    # ---- 1. the list, always
    scene()
    r = rows(); print("  rows:", r)
    names = [x[0] for x in r]
    ok(sorted(names) == sorted(CLIENTS), "every client is in the list (%d of %d)" % (len(names), len(CLIENTS)))
    st = {x[0]: x[1] for x in r}
    ok(all(x[1] in ("ok", "reading", "open", "need", "none", "wait") for x in r), "each row says one of the status words")
    ok(st.get(BANSAL) == "need" and dict((x[0], x[3]) for x in r).get(BANSAL) == "Pick", "two Tally companies match: Needs you, Pick")
    ok(st.get(KAPOOR) == "ok" and dict((x[0], x[2]) for x in r).get(KAPOOR) == "zoho", "a Zoho Books client: the Z mark, Up to date")
    ok(st.get(GUPTA) == "need" and dict((x[0], x[3]) for x in r).get(GUPTA) == "Sign in again", "a Zoho sign-in ended: Needs you, Sign in again")
    ok(st.get(VERMA) == "open", "a linked company not open in any Tally: Open in Tally (%s)" % st.get(VERMA))
    ok(all(st.get(f) == "none" for f in FREE) and all(dict((x[0], x[3]) for x in r).get(f) == "Link ▾" for f in FREE), "not linked: Not linked, Link ▾")
    ok(st.get(ZARA) in ("ok", "reading", "wait"), "open in this login's Tally: Up to date, Reading or Waiting (%s)" % st.get(ZARA))
    # (review FIX: "Reading" only when something comes in; waiting its turn: grey "● Waiting", no button)
    acts = E("() => [...document.querySelectorAll('#app [data-cb-row][data-cb-status=wait] .cb-act-in')].map((a) => a.innerText.trim())")
    ok(all(a not in ("Check again", "Reading…") for a in acts), "Waiting rows: no Check again, no Reading… (a row's own action, e.g. Read ledgers, stays: %s)" % acts)
    order = [x[1] for x in r]; rank = {"need": 0, "open": 0, "reading": 1, "wait": 1, "ok": 1, "none": 2}
    ok([rank[o] for o in order] == sorted(rank[o] for o in order), "Needs you first, Not linked last (%s)" % order)
    words = E("() => [...document.querySelectorAll('#app [data-cb-word]')].map((w) => w.textContent)")
    ok(set(words) <= {"✓ Up to date", "↻ Reading", "● Open in Tally", "! Needs you", "✕ Not linked", "● Waiting"}, "the status words as the design (%s)" % sorted(set(words)))
    you = E("() => { const y = document.querySelector('#app [data-cb-you]'); return y ? [y.getAttribute('data-cb-you'), y.querySelector('[data-cb-you-word]').textContent, !!y.querySelector('[data-tpg-download]'), (y.querySelector('[data-tpg-download]') || {}).textContent || ''] : null; }")
    ok(you and you[0] == "ok" and you[1] == "Your Tally: connected", "top line: Your Tally: connected, green (%s)" % you)
    ok(you and you[2] and "Bridge 2.5.46" in you[3], "Download FinCom Bridge 2.5.46 always in the top line (%s)" % (you and you[3]))
    ok(n("#app [data-cb-check]") == 1, "Check again in the top line")
    # (review FIX: the top line's colour is the top bar's Tally sign's: linked green, waiting amber, else red)
    sg = E("() => { const y = document.querySelector('#app [data-cb-you]'), t = document.querySelector('[data-tally-icon]'); return [y.getAttribute('data-cb-you-icon'), y.getAttribute('data-cb-you'), t ? t.getAttribute('data-tally-icon') : null]; }")
    ok({"linked": "ok", "waiting": "warn"}.get(sg[0], "bad") == sg[1] and (sg[2] is None or sg[2] == sg[0]), "the top line and the top bar's sign agree (%s)" % sg)
    ok(n("#app [data-bup-office]") == 1 and n("#app [data-bup-table]") == 0, "the office's bridges: folded")
    ok(n("#app [data-for-support]") == 1 and n("#app [data-ux2-adv-body]") == 0, "For support: closed")
    tabs = E("() => [...document.querySelectorAll('#app [data-nl-tallytab]')].map((t) => t.textContent)")
    ok(tabs == ["Clients", "Sent to Tally", "Sync activity", "Settings"], "tabs: Clients · Sent to Tally · Sync activity · Settings (%s)" % tabs)
    side = E("() => [...document.querySelectorAll('#side *, .side-sheet *, nav *')].some((e) => !e.children.length && e.textContent.trim() === \"Clients' books\")")
    title = E("() => (document.querySelector('header.top .tbar-title h2') || {}).textContent || ''")
    ok(side or phone, "the sidebar item says Clients' books")
    ok(title == "Clients' books", "the page title says Clients' books (%s)" % title)
    body = E("() => document.querySelector('#app').innerText")
    ok(not re.search(r"SRV9|\\\\|zara\b|ravi\b|lina\b|meena\b|Windows login|Computer [A-Z0-9]{3}", body), "no computer name or Windows login on the page")
    if not phone: shot("1-desktop-main")
    else: shot("3-phone-main-latest")

    # ---- 2. chips
    c = chips(); want = {"all": len(r), "need": sum(1 for x in r if x[1] in ("need", "open")), "ok": sum(1 for x in r if x[1] == "ok"), "none": sum(1 for x in r if x[1] == "none")}
    ok(c == want, "chips: All · Needs you (red and amber) · Up to date · Not linked, with counts (%s / %s)" % (c, want))
    pg.click("#app [data-cb-chip='none']"); pg.wait_for_timeout(400)
    ok(sorted(x[0] for x in rows()) == sorted(FREE), "Not linked chip: only those")
    pg.click("#app [data-cb-chip='need']"); pg.wait_for_timeout(400)
    ok(all(x[1] in ("need", "open") for x in rows()) and len(rows()) == want["need"], "Needs you chip: red and amber rows")
    pg.click("#app [data-cb-chip='all']"); pg.wait_for_timeout(300)
    pg.fill("#app [data-cb-q]", "kapoor"); pg.wait_for_timeout(400)
    ok([x[0] for x in rows()] == [KAPOOR], "search by name")
    pg.fill("#app [data-cb-q]", ""); pg.wait_for_timeout(400)
    # (review FIX: a client asked for from elsewhere, hidden by a chip or search: the filter is cleared and its row opens)
    pg.click("#app [data-cb-chip='none']"); pg.fill("#app [data-cb-q]", "jain"); pg.wait_for_timeout(300)
    vid = E("(n) => (Object.values(S.companies).find((c) => c.name === n) || {}).id", VERMA)
    E("(id) => { S.tallyFocus = id; render(); }", vid); pg.wait_for_timeout(800)
    ok(n("#app [data-cb-details-of='%s']" % vid) == 1 and len(rows()) == len(CLIENTS), "focus on a hidden client: filter cleared, its row open")
    E("() => { S.tallyFocus = ''; S.cbUi.open = ''; render(); }"); pg.wait_for_timeout(400)

    # ---- 3. a row opens in place
    cid = E("(n) => (Object.values(S.companies).find((c) => c.name === n) || {}).id", VERMA)
    opener = "#app [data-cb-row='%s'] [data-cb-name]" if phone else "#app [data-cb-open='%s']"   # (a phone: the card itself)
    pg.click(opener % cid); pg.wait_for_timeout(700)
    ok(n("#app [data-cb-details-of='%s']" % cid) == 1 and len(rows()) == len(CLIENTS), "a row opens in place; the whole list stays")
    det = E("(id) => document.querySelector('#app [data-cb-details-of=\"' + id + '\"]').innerText", cid)
    ok("What to do" in det, "opened: What to do")
    links = ["Read again now", "Bring another year", "Upload a Day Book file", "Read history", "Change company", "Unlink", "For support"]
    ok(all(w in det for w in links), "opened: the More links (%s)" % [w for w in links if w not in det])
    ok("Ledgers" in det and "Entries" in det, "opened: the figures")
    if not phone: shot("2-desktop-details")
    else: shot("4-phone-details")
    pg.click(opener % cid); pg.wait_for_timeout(400)
    ok(n("#app [data-cb-details-of]") == 0, "pressed again: closed")

    # ---- 4. the Link picker
    fid = E("(n) => (Object.values(S.companies).find((c) => c.name === n) || {}).id", FREE[0])
    pg.click("#app [data-cb-row='%s'] [data-cb-act='link']" % fid); pg.wait_for_timeout(500)
    pk = E("(id) => { const p = document.querySelector('#app [data-cb-pick=\"' + id + '\"]'); return p ? [p.innerText, ...['tally', 'zoho', 'qb'].map((k) => p.querySelector('[data-cb-pick-sw=\"' + k + '\"]').disabled)] : null; }", fid)
    ok(pk and "Where are %s’s books?" % FREE[0] in pk[0], "Link ▾: Where are X's books? under the row")
    ok(pk and pk[1] is False and pk[2] is True and pk[3] is True and pk[0].count("Coming soon") == 2, "Tally to pick; Zoho Books and QuickBooks: Coming soon, disabled")
    pg.click("#app [data-cb-pick='%s'] [data-cb-pick-sw='tally']" % fid); pg.wait_for_timeout(500)
    ok(n("#app [data-cb-pick-tally]") == 1, "Tally: the company picker opens under it")
    pg.click("#app [data-cb-row='%s'] [data-cb-act='link']" % fid); pg.wait_for_timeout(300)
    ok(n("#app [data-cb-pick]") == 0, "Link ▾ again: closed")
    if phone:
        w = E("() => [document.documentElement.scrollWidth, innerWidth]")
        ok(w[0] <= w[1] + 1, "phone: no sideways scroll (%s)" % w)
        disp = E("() => getComputedStyle(document.querySelector('#app .cb-tr')).display")
        ok(disp == "grid", "phone: rows are cards (%s)" % disp)

    # ---- 6. an old bridge
    scene(own_ver="2.5.31")
    old = E("() => { const o = document.querySelector('#app [data-cb-you] [data-bup-old]'); return o ? o.textContent : ''; }")
    ok("2.5.31" in old and "Download 2.5.46" in old, "old bridge: the amber line in the top card (%s)" % old)
    office = E("() => (document.querySelector('#app [data-bup-office]') || {}).innerText || ''")
    ok(re.search(r"\b2 old\b", office) is not None, "old bridges counted in the office line (%s)" % office.replace("\n", " "))
    if phone: shot("3-phone-main")

    # ---- 5. nothing linked yet (and no bridge of this login): every client Not linked + Link ▾, A–Z, red line
    scene(linked=False, mine=False)
    r = rows()
    ok(len(r) == len(CLIENTS) and all(x[1] == "none" and x[3] == "Link ▾" for x in r), "nothing linked: every client Not linked with Link ▾ (%s)" % r)
    ok([x[0] for x in r] == sorted(CLIENTS, key=str.lower), "nothing linked: A–Z")
    you = E("() => document.querySelector('#app [data-cb-you]').getAttribute('data-cb-you')")
    ok(you == "bad" and n("#app [data-cb-you] [data-tpg-download]") == 1 and n("#app [data-cb-check]") == 1, "no Tally of this login: red line, Download, Check again (it looks at once)")
    c = chips(); ok(c == {"all": len(CLIENTS), "need": 0, "ok": 0, "none": len(CLIENTS)}, "chips (%s)" % c)
    ok(n("#app [data-t1-co]") == 0, "a Tally company a client row offers to link (Found in Tally): not offered again as a new client")
    first = E("() => document.querySelector('#app [data-cb-row]').getAttribute('data-cb-row')")
    pg.click("#app [data-cb-row='%s'] [data-cb-act='link']" % first); pg.wait_for_timeout(500)
    if not phone: shot("5-desktop-first-time")
    ctx.close()

main()
