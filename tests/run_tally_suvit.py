"""python3 run_tally_suvit.py - Tally connects like Suvit, with no extra step (23-Oct-2026, next-tally-suvit; the owner:
"make sure it should connect like Suvit.. every step.. thoroughly.. don't need extra steps in connection").
Suvit (help.suvit.io): open the company in Tally; the connector's Add Companies lists it; Subscribe makes it a company
on the website (the company IS the client); the first sync starts by itself and says the ledgers are synced; My
Companies says Connected / Disconnected; Sync master re-syncs. FinCom, website only (the bridge is not touched):
  1. The Tally page's Companies in Tally: every company the firm's computers have seen, open now first, then the latest
     seen; each with its computer, the pill (Connected / "Disconnected — not open in Tally on NWS144 (last seen 20-Oct)" /
     "Disconnected — computer offline since …") and ONE action. A search box once there are more than 10.
  2. + New client with this name (inside Link to client…; Task D: no Add as client button): the client made with the company's name (the period off) and GSTIN, linked
     (tally_company_link once), the first sync's wake sent once (TCloudUp kind wake, what ledgers), the progress, then
     "1,240 ledgers imported ✓ at 16:20 IST · Entries Apr–Oct 2026 ✓". The page stays.
  3. A client of the same name already there: "Link to client…" has it chosen, no second client.
  4. Linked: the client's name, Sync now (the existing Update from Tally: tally_want_update), ⋯ Not this client (link another
     client / unlink), Upload older entries (Day Book) only while days are missing.
  5. Connect Tally: three steps (Install FinCom Bridge, Open your company in TallyPrime, Add as client) that tick from
     the beats and the links; no six-step strip, no Link / Ledgers / Day Book steps; all done: one green line.
  6. The same pill on the client's Tally card (with Sync now), the Clients list's chip and the top bar's sign; a client
     not linked: its card lists the companies with Link. Add client's Pick from Tally is the same rows; a new name
     without Tally is still added.
  7. No sideways scroll at 1440 and 390, light and dark; --shots DIR saves the pictures.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_tally_suvit.py [--shots DIR]"""
import json, os, re, sys, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from own_seed import OWN_DEV

HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
SHOTS = sys.argv[sys.argv.index("--shots") + 1] if "--shots" in sys.argv else ""
PORT = 8653
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
VMS, SAL, GSC, OLD = "VMS EVENTS PRIVATE LIMITED (2024-25)", "SALESIFY MARKETING LLP - (from 1-Apr-25)", "GARG SHEKHAR & COMPANY (2025-26)", "MASTER CAD INFRA"
VMS_GST = "07AAHCV1111A1Z" + "7"   # its check character (gstinValid) is checked in the page below
D1, D2 = "58d73e82-0000-4000-8000-000000000001", "58d73e82-0000-4000-8000-000000000002"
def dev(i=D1, pc="NWS144", at="ago:0.5", opened=(VMS, GSC), tally="open"):
    bt = {"at": at, "every": 30, "tally": tally == "open", "tallyState": tally, "open": list(opened), "paused": False}
    b = {"at": at, "version": "2.4.5", "computer": pc, "user": "anshul", "mode": "main", "runMode": "user", "tally": tally == "open", "tallyState": tally, "open": list(opened)}
    return {"id": i, "name": pc, "revoked": False, "last_seen": at, "version": "2.4.5", "main_bridge": "go-" + pc, "created_at": "2026-09-01T00:00:00Z",
            "info": {"computer": pc, "user": "anshul", "beat": bt, "bridges": {"go-" + pc: b}}}
SAL_SEEN = "2026-10-20T17:21:36Z"   # 20-Oct 22:51 IST
GST = [""]
def cos(vms=None, sal=None, gsc=None, old=None, extra=()):
    r = lambda c, cl, d, seen, g="": {"company": c, "client_id": cl, "device_id": d, "gstin": g, "last_seen": seen, "linked_at": "ago:5" if cl else None, "linked_by": "u-1" if cl else None}
    return [r(VMS, vms, D1, "ago:1", GST[0]), r(SAL, sal, D1, SAL_SEEN), r(GSC, gsc, D1, "ago:1"), r(OLD, old, D2, "ago:40")] + list(extra)
SETUP = """([devs, companies, books, ledn]) => {
  const now = Date.now(), ago = m => new Date(now - m * 60000).toISOString();
  const fix = (o) => JSON.parse(JSON.stringify(o), (k, v) => typeof v === "string" && v.startsWith("ago:") ? ago(Number(v.slice(4))) : v);
  window.__devs = fix(devs); window.__calls = window.__calls || [];
  const ids = window.__ids || {};
  window.__companies = fix(companies).map(x => Object.assign(x, {client_id: x.client_id ? (ids[x.client_id] || x.client_id) : null}));
  window.__books = {}; Object.entries(books || {}).forEach(([k, v]) => { window.__books[ids[k] || k] = v; });
  window.__ledn = ledn || {};
  Cloud.on = () => true; Cloud.st.firm = "f-1"; Cloud.st.members = [];
  TCloud.on = () => true;
  const copy = (o) => JSON.parse(JSON.stringify(o));
  Cloud.api = async (path, opt) => {
    if (/^tally_devices/.test(path)) return copy(window.__devs);
    if (/^tally_companies/.test(path)) return copy(window.__companies);
    if (/^tally_ledgers/.test(path) && opt && opt.count) { const m = /book_id=eq\\.([^&]+)/.exec(path); return Number(window.__ledn[decodeURIComponent(m ? m[1] : "")] || 0); }
    return [];
  };
  TCloud.restAll = async (u) => Cloud.api(u);
  TCloud.rpc = async (fn, a) => { window.__calls.push([fn, JSON.parse(JSON.stringify(a || {}))]);
    if (fn === "tally_company_link") window.__companies.forEach(r => { if (r.company === a.p_company) { r.client_id = a.p_client || null; r.linked_at = new Date().toISOString(); r.linked_by = "u-1"; } });
    if (fn === "tally_status") return copy(window.__books[a.p_client] || []);
    if (fn === "tally_period_status") return {};
    return {ok: true}; };
  Cloud.rpc = async (fn, a) => { window.__calls.push([fn, JSON.parse(JSON.stringify(a || {}))]); return {ok: true}; };
  TCloudUp.post = async (body, who) => { window.__calls.push(["post", JSON.parse(JSON.stringify(body)), JSON.parse(JSON.stringify(who || {}))]); return {ok: true, woken: 1, asked: 1}; };
  window.cloudPushNow = async () => {};
  S.account = Object.assign(S.account || {}, {me: Object.assign((S.account || {}).me || {}, {role: "owner"})});
  TCloud.pane.devices = window.__devs; TCloud.pane.companies = window.__companies; TCloud.pane.at = Date.now(); TCloud.pane.err = ""; TCloud.pane.stops = [];
  TLight.st.at = Date.now(); TLight.st.devs = window.__devs; TLight.st.cos = window.__companies; TLight.st.stops = [];
  TCloud.refreshPane = async () => { TCloud.pane.devices = window.__devs; TCloud.pane.companies = window.__companies; TCloud.pane.at = Date.now(); };
  TLight.refresh = function () { this.st.devs = window.__devs; this.st.cos = window.__companies; this.st.at = Date.now(); return Promise.resolve(); };
  Object.keys(TCloud.st || {}).forEach(k => { delete TCloud.st[k]; }); S.tcoSync = {};
  document.body.classList.add("is-test"); S.firm.firmName = S.firm.firmName || "Test Firm";
  return true;
}"""
BOOK = lambda name: [{"book": "bk-" + name, "company": name, "from": "2026-04-01", "to": "2026-10-22", "days": 205, "openAsOn": "2026-03-31", "ledgersAt": "ago:1", "entries": 3400}]

def main():
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        def open_page(w, h, scheme="light"):
            pg = br.new_page(viewport={"width": w, "height": h}, color_scheme=scheme); pg.on("pageerror", lambda e: errors.append(str(e)))
            pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.4.5", "url": "https://x/s.exe", "sha256": "ab" * 32}})))
            pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
            pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
            pg.evaluate("""() => { const g = newCompany({name: 'Garg Shekhar & Company', gstin: '09AANFG3202D1ZR'}); S.companies[g.id] = g; S.data[g.id] = {parties: {}, entries: {}, loaded: true}; g.stats = {};
                Store.saveCompany(g); window.__ids = {GS: g.id}; }""")
            return pg
        pg = open_page(1440, 900)
        E = lambda js, *a: pg.evaluate(js, *a)
        global VMS_GST
        VMS_GST = VMS_GST[:14] + E("(g) => gstinCheckChar(g)", VMS_GST[:14] + "0"); GST[0] = VMS_GST
        txt = lambda sel: pg.inner_text(sel).strip() if pg.locator(sel).count() else ""
        calls = lambda kind=None: [c for c in E("window.__calls || []") if kind is None or c[0] == kind]
        # the first sync's wake (Ledgers.askTally); "active" (FinCom in use) and "open" (a client opened) are TWake's own
        wakes = lambda: [c for c in calls("post") if c[1].get("kind") == "wake" and c[1].get("what") == "ledgers"]
        def scene(companies, devs=None, books=None, ledn=None):
            E(OWN_DEV, dev() if devs is None else (devs[0] if devs else None))   # next-tally-own-status (13-Nov-2026): the made-up Tally computer here is this person's own (own_seed.py)
            E(SETUP, [[dev(), dev(D2, "LAPTOP", at="ago:42", opened=())] if devs is None else devs, companies, books or {}, ledn or {}]); pg.wait_for_timeout(300)
        def tally_page():
            E("() => { S.tallyGuide = {}; S.tallyTab = 'computers'; (S.tallyMore = Object.assign({}, S.tallyMore, {support: true}), navHome('tally')); }"); pg.wait_for_timeout(1200)
        def rows():
            return E("""() => [...document.querySelectorAll('#app [data-tco-list=firm] [data-tco-row]')].map(r => ({co: r.getAttribute('data-tco-row'), st: r.getAttribute('data-tco-state'),
                pill: r.querySelector('[data-tco-pill]').innerText.replace(/\\s+/g, ' ').trim(), text: r.innerText.replace(/\\s+/g, ' '), act: (r.querySelector('[data-tco-act]') || {}).innerText || '', pre: (r.querySelector('[data-tco-pre]') || {getAttribute: () => ''}).getAttribute('data-tco-pre') || '',
                linked: r.getAttribute('data-tco-linked')}))""")
        def row(co): return next((r for r in rows() if r["co"] == co), None)
        def shot(name, page=None, full=True):
            if SHOTS: os.makedirs(SHOTS, exist_ok=True); (page or pg).screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=full)
        by_name = lambda n: E("(n) => Object.values(S.companies).filter(x => !x.deleted && x.name === n).map(x => x.id)", n)
        def confirm(yes=True):
            sel = '#confirmBox [data-cbx="%s"]' % ("yes" if yes else "no")
            pg.wait_for_selector(sel, state="visible", timeout=10000); pg.click(sel)
            pg.wait_for_selector(sel, state="hidden", timeout=10000); pg.wait_for_timeout(500)

        # ---- 1. the list: open now first, then the latest seen; the pills
        scene(cos())
        tally_page()
        rs = rows()
        ok([r["co"] for r in rs][:2] == sorted([VMS, GSC], key=lambda c: c) or set(r["co"] for r in rs[:2]) == {VMS, GSC}, "1. the companies open in Tally now come first (%s)" % [r["co"] for r in rs])
        # next-tally-smart (28-Oct-2026; the owner: "show only currently opened Tally"): the ones seen before, not open and not
        # linked, are not on the page; they are under Help & support › Every company seen
        ok([r["co"] for r in rs][2:] == [] and "Salesify" not in txt("#app") and OLD not in txt("#app"), "1. the ones seen before (not open, not linked): not on the page (%s)" % [r["co"] for r in rs])
        ok(row(VMS)["st"] == "connected" and row(VMS)["pill"] == "Not linked · open in Tally", "1. VMS EVENTS open, not linked: Not linked · open in Tally (Task D: neutral words; no computer's name) (%s)" % row(VMS)["pill"])
        E("() => { S.tallyMore = {support: true, page: true}; render(); }"); pg.wait_for_timeout(600)
        allrows = lambda: E("""() => Object.fromEntries([...document.querySelectorAll('#app [data-tco-list=all] [data-tco-row]')].map(r => [r.getAttribute('data-tco-row'), {pill: r.querySelector('[data-tco-pill]').innerText.replace(/\\s+/g, ' ').trim(), text: r.innerText.replace(/\\s+/g, ' '), act: (r.querySelector('select[data-tco-act=pick]') || {}).tagName || ''}]))""")
        ok(allrows().get(SAL, {}).get("pill") == "Not linked · not open in Tally now" and allrows()[SAL]["act"] == "SELECT", "1. Help & support › Every company seen: Salesify, not linked, not open, the picker (%s)" % allrows().get(SAL))
        E("() => { S.tallyMore = {support: true}; render(); }")
        scene(cos(sal="GS", old="GS")); tally_page()
        # next-tally-smart: a linked company not open now is one quiet line under Your linked clients (no false alarm)
        lrow = lambda co: txt('#app [data-tco-list=firm] [data-linked-row="%s"]' % co).replace("\n", " ")
        ok(row(SAL)["pill"] == "Waiting for Tally" and "not open in Tally now" in lrow(SAL), "1. linked, not open: under Your linked clients, 'Waiting for Tally', 'not open in Tally now' (%s)" % lrow(SAL))
        ok(row(OLD)["pill"] == "Waiting for Tally" and row(OLD)["st"] == "offline" and "LAPTOP" not in lrow(OLD), "1. its computer off: the same quiet line, no computer's name (%s)" % lrow(OLD))
        scene(cos()); tally_page()
        ok("NWS144" not in row(VMS)["text"] and "LAPTOP" not in txt("#app [data-tco-list=firm]"), "1. no computer's name on a row (the owner's rule)")
        ok(row(VMS)["pre"] == "" and "Choose client" in row(VMS)["text"] and "Add as client" not in row(VMS)["text"], "1. not linked: the client picker, no Add as client suggestion (Task D) (%s)" % row(VMS)["act"][:40])
        ok(row(GSC)["act"] != "" and row(GSC)["pre"] == E("window.__ids.GS"), "3. GARG SHEKHAR & COMPANY (2025-26) with Garg Shekhar & Company already a client: the picker with it chosen (%s)" % row(GSC)["pre"])
        ok(pg.locator("#app [data-tco-q]").count() == 0, "1. no search box with 4 companies")
        ok(E("() => { const a = document.querySelector('#app [data-tco-list=firm]'), g = document.querySelector('#app [data-connect-guide]'); return !!a && (!g || !!(g.compareDocumentPosition(a) & 4)); }"), "1. Companies in Tally right under the steps")
        shot("tally-page-list-desktop-light")

        # ---- 5. the three steps
        g = E("() => [...document.querySelectorAll('#app [data-connect-step]')].map(e => [e.getAttribute('data-connect-step'), e.hasAttribute('data-done')])")
        ok(g == [] and "NWS144 ● online" in txt("#app [data-pc-lines]").replace("\n", " "), "5. a computer connected: no steps (next-tally-smart); the status card, NWS144 ● online (%s)" % txt("#app [data-status-card]")[:100])
        ok(pg.locator("#app [data-strip-step], #app [data-connect-step=link], #app [data-connect-step=ledgers], #app [data-connect-step=daybook], #app [data-guide-picker]").count() == 0, "5. no six-step strip, no Link / Ledgers / Day Book steps")
        shot("guide-3-steps-desktop-light")

        # ---- 2. Add as client: one click
        E("() => { window.__calls = []; }")
        n0 = len(by_name("VMS EVENTS PRIVATE LIMITED"))
        pg.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-act=pick]' % VMS); pg.wait_for_timeout(250)
        pg.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-add-new]' % VMS); pg.wait_for_timeout(900)
        vm = by_name("VMS EVENTS PRIVATE LIMITED")
        ok(n0 == 0 and len(vm) == 1, "2. one click: the client VMS EVENTS PRIVATE LIMITED is made (the period off its name) (%s)" % vm)
        cid = vm[0] if vm else ""
        ok(E("(c) => [S.companies[c].gstin, S.companies[c].tallyName]", cid) == [VMS_GST, VMS] if cid else False, "2. with the company's GSTIN, and its Tally name")
        ok(calls("tally_company_link") == [["tally_company_link", {"p_company": VMS, "p_client": cid}]], "2. linked: tally_company_link once (%s)" % calls("tally_company_link"))
        pg.wait_for_timeout(600)
        ok(len(wakes()) == 1 and wakes()[0][1] == {"kind": "wake", "what": "ledgers", "client": cid}, "2. the first sync starts by itself: the wake sent once (%s)" % wakes())
        ok(E("() => S.view") == "home" and pg.locator("#app [data-tco-list=firm]").count() == 1, "2. the page stays on the list (Suvit's list)")
        r = row(VMS)
        ok(r and r["linked"] == cid and "VMS EVENTS PRIVATE LIMITED" in r["text"] and pg.locator('#app [data-tco-row="%s"] [data-tco-sync=running]' % VMS).count() == 1,
           "2. the row: the client, and the first sync's progress (%s)" % (r and r["text"]))
        pr = txt('#app [data-tco-row="%s"] [data-tco-sync]' % VMS)
        ok(pr.startswith("Reading ledgers from Tally"), "2. progress: 'Reading ledgers from Tally…' (%s)" % pr)
        shot("after-add-progress-desktop-light")
        # the cloud gets the books: the confirmation
        E("(c) => { window.__books[c] = %s.map(b => Object.assign(b, {ledgersAt: new Date().toISOString()})); window.__ledn['bk-VMS'] = 1240; }" % json.dumps(BOOK("VMS")), cid)   # (the read just ended: the book's ledger time now)
        pg.wait_for_selector('#app [data-tco-row="%s"] [data-tco-sync=done]' % VMS, timeout=25000)
        dn = txt('#app [data-tco-row="%s"] [data-tco-sync=done]' % VMS)
        ok(re.match(r"^1,240 ledgers from Tally ✓ · \d\d:\d\d$", dn) is not None, "2. then the confirmation: '1,240 ledgers from Tally ✓ · 16:20' (26-Oct-2026: the ledgers' one bar) (%s)" % dn)
        ok(len(wakes()) == 1, "2. still one wake (%d)" % len(wakes()))
        shot("after-add-confirmed-desktop-light")

        # ---- 3. Link to the client already there: no second client
        E("() => { window.__calls = []; }")
        n_before = len(E("() => Object.values(S.companies).filter(c => !c.deleted)"))
        pg.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-act=pick]' % GSC); pg.wait_for_timeout(250)
        pg.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-relink]' % GSC); pg.wait_for_timeout(1200)
        gs = E("window.__ids.GS")
        ok(calls("tally_company_link") == [["tally_company_link", {"p_company": GSC, "p_client": gs}]] and len(E("() => Object.values(S.companies).filter(c => !c.deleted)")) == n_before,
           "3. Link to Garg Shekhar & Company: linked to it, no second client (%s)" % calls("tally_company_link"))
        ok(len(wakes()) == 1 and wakes()[0][1]["client"] == gs, "3. and its first sync starts (one wake)")

        # ---- 4. linked: Sync now = Update from Tally; ⋯
        E("() => { window.__calls = []; S.coId = null; }")
        pg.click('#app [data-tco-row="%s"] [data-tco-sync-now]' % VMS); pg.wait_for_timeout(700)
        ok(calls("tally_want_update") == [["tally_want_update", {"p_client": cid, "press": True}]], "4. Sync now: the existing Update from Tally (tally_want_update) (%s)" % calls())
        pg.click('#app [data-tco-row="%s"] [data-tco-more] summary' % VMS); pg.wait_for_timeout(300)
        items = E("(co) => [...document.querySelectorAll('#app [data-tco-row=\"' + co + '\"] .bk-menu-list button')].map(b => b.innerText.split('\\n')[0])", VMS)
        # VMS was added as a client from its row (a person's link): that allowed posting into it too (the owner, 26-Oct-2026:
        # linking also allows posting, src/js/97-postto-link.js), so ⋯ offers Stop posting here (Post entries here once stopped)
        ok(items == ["Sync master", "Sync vouchers", "Stop posting here", "Change Tally company…", "Link to another client", "Unlink", "What is in the cloud?", "Read the kept day books again", "Open client"], "4. ⋯: Sync master, Sync vouchers, Stop posting here (linked by a person: posting allowed), Link to another client, Unlink, …; no Day Book while this year's days are in (%s)" % items)
        pg.click('#app [data-tco-row="%s"] [data-tco-not-this]' % VMS); pg.wait_for_timeout(300)
        pg.select_option('#app [data-tco-row="%s"] [data-tco-relink-pick]' % VMS, gs)
        E("() => { window.__calls = []; }")
        pg.click('#app [data-tco-row="%s"] [data-tco-relink]' % VMS); confirm()
        ok(calls("tally_company_link")[:1] == [["tally_company_link", {"p_company": VMS, "p_client": gs}]], "4. Not this client: the company moves to the client chosen (%s)" % calls("tally_company_link"))
        # a linked client with no entries of this year: the Day Book under ⋯
        scene(cos(sal="GS"), books={"GS": [{"book": "bk-S", "company": SAL, "from": "2025-04-01", "to": "2026-03-31", "days": 300, "ledgersAt": "ago:9"}]}, ledn={"bk-S": 88})
        E("() => { S.ledgerHist = S.ledgerHist; }"); tally_page(); pg.wait_for_timeout(1200)
        pg.click('#app [data-tco-row="%s"] [data-tco-more] summary' % SAL); pg.wait_for_timeout(300)
        ok(pg.locator('#app [data-tco-row="%s"] [data-tco-daybook]' % SAL).count() == 1 and "Upload a Day Book file" in txt('#app [data-tco-row="%s"] [data-tco-daybook]' % SAL),
           "4. days of this year missing: ⋯ Upload a Day Book file (optional: Tally tell, 24-Nov-2026, never asked for)")
        # the Disconnected rows, for the pictures
        r = row(SAL)
        ok(r and r["pill"] == "Waiting for Tally" and "not open in Tally now" in r["text"] and "Garg Shekhar & Company" in r["text"], "4. a linked company not open: Waiting for Tally, quietly, with its client (%s)" % (r and r["text"][:160]))
        E("() => { document.querySelectorAll('#app details[open]').forEach(d => d.open = false); }")
        shot("disconnected-rows-desktop-light")

        # ---- 5b. the steps tick from real data
        scene(cos(), devs=[])
        tally_page()
        # next-tally-connect-steps: the one list of steps is Connect Tally's six at the top (the second list is gone)
        g = E("() => [...document.querySelectorAll('#app [data-tsm-guide] [data-tsm-step]')].map(e => [e.getAttribute('data-tsm-step-key'), e.hasAttribute('data-done')])")
        ok(g == [["bridge", False], ["tally", False], ["connect", False], ["company", False], ["link", False], ["reading", False]] and pg.locator("#app [data-connect-step]").count() == 0 and pg.locator('#app [data-tsm-guide="1"] [data-tsm-download]').count() == 1 and pg.locator('#app [data-tsm-guide="1"] [data-firstlink]').count() == 1, "5. no bridge: nothing ticked, the Download in step 1 (Connect this computer, next-tally-firstlink) (%s)" % g)
        scene(cos(), devs=[dev(opened=(), tally="closed")]); tally_page()
        ok(pg.locator("#app [data-connect-step=open]").count() == 0 and "Tally not open" in txt("#app [data-pc-lines]"), "5. bridge on, Tally closed: the card says Tally not open (%s)" % txt("#app [data-pc-lines]").replace("\n", " "))
        scene(cos(vms="GS"), devs=[dev()]); tally_page()
        ok(pg.locator("#app [data-connect-step]").count() == 0 and "NWS144" in txt("#app [data-pc-lines]") and "Connected" in txt("#app [data-tsc-word]"),
           "5. a company linked: no steps, the card 'NWS144 · Connected' (%s)" % txt("#app [data-status-card]").replace("\n", " ")[:100])
        shot("tally-page-all-done-desktop-light")

        # ---- 1b. more than 10 companies: a search box
        many = [{"company": "CO %02d TRADERS" % i, "client_id": None, "device_id": D1, "gstin": "", "last_seen": "ago:%d" % (100 + i), "linked_at": None, "linked_by": None} for i in range(12)]
        scene(cos(extra=many)); tally_page()
        # next-tally-smart: the 12 seen earlier (not open, not linked) are under Help & support › Every company seen, with the search box
        ok(pg.locator("#app [data-tco-list=firm] [data-tco-q]").count() == 0 and E("() => document.querySelectorAll('#app [data-tco-list=firm] [data-tco-row]').length") == 2, "1. the page: the two open companies only, no search box")
        E("() => { S.tallyMore = {support: true, page: true}; render(); }"); pg.wait_for_timeout(700)
        ok(pg.locator("#app [data-tco-list=all] [data-tco-q]").count() == 1, "1. 16 companies seen: a search box in Every company seen")
        pg.fill("#app [data-tco-list=all] [data-tco-q]", "co 07"); pg.wait_for_timeout(300)
        found = E("() => [...document.querySelectorAll('#app [data-tco-list=all] [data-tco-row]')].map(r => r.getAttribute('data-tco-row'))")
        ok(found == ["CO 07 TRADERS"], "1. the search finds one (%s)" % found)
        E("() => { S.tallyMore = {support: true}; render(); }")

        # ---- 6. the same pill everywhere
        scene(cos(sal="GS"))
        gs = E("window.__ids.GS")
        E("(c) => { openCompany(c); S.view = 'company'; S.tab = 'cotally'; render(); }", gs); pg.wait_for_timeout(1200)
        # next-tally-one-page: Client setup has ONE line (no card); Sync now is on the Tally page's row
        line = re.sub(r"\s+", " ", txt("#app [data-tally-one]"))
        ok(line.startswith("Tally: " + SAL + " ◐ Waiting for Tally") and "Open " + SAL + " in TallyPrime on NWS144" in line and line.endswith("Open in Tally page · Change Tally company… · Unlink"),
           "6. the client's one line: the same pill words, Open in Tally page (%s)" % line)
        # next-tally-icon (27-Oct-2026): the header's one Tally icon says the same word, in plain words (no computer)
        sign = E("() => { const b = document.querySelector('header.top [data-tally-icon]'); return b ? b.getAttribute('aria-label') : ''; }")
        ok(sign.startswith("Tally: Waiting for Tally — Open " + SAL + " in Tally") and "NWS144" not in sign, "6. the header's Tally icon says the same word, plainly (%s)" % sign)
        shot("client-card-linked-desktop-light", full=False)
        # Clients list chip
        E("() => { S.view = 'home'; navHome('clients'); }"); pg.wait_for_timeout(900)
        chip = E("(c) => { const r = [...document.querySelectorAll('#app [data-tally-chip-at=clients]')]; return r.map(b => [b.getAttribute('data-tally-pill'), b.innerText.trim(), b.getAttribute('title')]); }", gs)
        ok(any(c[0] == "notopen" and c[1].endswith("Waiting for Tally") and "Waiting for Tally — Open " + SAL + " in TallyPrime on NWS144" in (c[2] or "") for c in chip), "6. Clients list: the chip says Waiting for Tally, its tip the same words (%s)" % chip)
        # a client not linked: its line points to the Tally page's list, every company with "Link to <client>"
        E("() => { const c = newCompany({name: 'Salesify Marketing LLP'}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; window.__ids.S1 = c.id; }")
        scene(cos())
        s1 = E("window.__ids.S1")
        E("(c) => { openCompany(c); S.view = 'company'; S.tab = 'cotally'; render(); }", s1); pg.wait_for_timeout(1500)
        t6 = re.sub(r"\s+", " ", txt("#app [data-tally-one]"))
        ok(t6 == "Tally: ◐ Not linked · Choose Tally company…", "6. not linked: 'Choose Tally company…' (%s)" % t6)
        E("() => { S.tallyPanel = false; openConnectTally(4, CO().id); }"); pg.wait_for_timeout(1400)  # (ux wave 1: not linked, the line's one way is Choose Tally company…; the Tally page's list for it as goTallyRow opens it)
        cr = [[r["co"], r["act"]] for r in rows()]
        ok([SAL, "Link to Salesify Marketing LLP"] in cr and all(a.startswith("Link to Salesify") or l == GSC for l, a in cr), "6. the Tally page's list for it: each company 'Link to Salesify Marketing LLP' (%s)" % cr)
        shot("client-card-not-linked-desktop-light", full=False)
        E("() => { window.__calls = []; }")
        pg.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-act=link]' % SAL); pg.wait_for_timeout(1200)
        ok(calls("tally_company_link") == [["tally_company_link", {"p_company": SAL, "p_client": s1}]] and len(wakes()) == 1, "6. Link: linked once, the first sync started (%s)" % calls())
        # Add client: no Pick from Tally (one button to the Tally page); a new name without Tally still works
        scene(cos(vms="GS"))
        E("() => { S.view = 'home'; navHome('clients'); doAct('addCo'); }"); pg.wait_for_timeout(1200)
        ok(pg.locator("#app [data-tco-list=add]").count() == 0 and pg.locator("#app [data-add-tally-go]").count() == 1, "6. Add client: no Pick from Tally; 'Add it from the Tally page'")
        shot("add-client-desktop-light")
        pg.fill("#ncName", "Kumar Medicos"); pg.wait_for_timeout(300)
        E("() => { window.__calls = []; }")
        pg.click('#app button:has-text("Add and open")'); pg.wait_for_timeout(1200)
        ok(len(by_name("Kumar Medicos")) == 1 and calls("tally_company_link") == [], "6. a new name without Tally: added, nothing linked")

        # ---- 7. phone 390, light and dark: no sideways scroll; pictures
        for scheme in ("light", "dark"):
            for w, h, tag in ((1440, 900, "desktop"), (390, 844, "phone")):
                q = open_page(w, h, scheme)
                q.evaluate("() => { const c = newCompany({name: 'Salesify Marketing LLP'}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {}; window.__ids.S1 = c.id; }")
                for nm, comp, act in (("tally-page-list", cos(sal="S1"), "page"), ("guide-3-steps", cos(), "page"), ("client-card", cos(sal="S1"), "card")):
                    q.evaluate(SETUP, [[dev(), dev(D2, "LAPTOP", at="ago:42", opened=())], comp, {}, {}]); q.wait_for_timeout(300)
                    if act == "page": q.evaluate("() => { S.tallyGuide = {}; (S.tallyMore = Object.assign({}, S.tallyMore, {support: true}), navHome('tally')); }"); q.wait_for_timeout(1300)
                    elif act == "add": q.evaluate("() => { navHome('clients'); doAct('addCo'); }"); q.wait_for_timeout(1300)
                    else: q.evaluate("() => { openCompany(window.__ids.S1); S.view = 'company'; S.tab = 'cotally'; render(); }"); q.wait_for_timeout(1300)
                    x = q.evaluate("() => document.documentElement.scrollWidth - window.innerWidth")
                    ok(x <= 1, "7. %s %s %s: no sideways scroll (%d px)" % (tag, scheme, nm, x))
                    if SHOTS and not (nm == "guide-3-steps" and tag == "desktop" and scheme == "light"):
                        q.screenshot(path=os.path.join(SHOTS, "%s-%s-%s.png" % (nm, tag, scheme)), full_page=act != "card")
                if SHOTS:
                    # after Add as client: the progress, on this size and theme
                    q.evaluate(SETUP, [[dev()], cos(), {}, {}]); q.evaluate("() => { S.tallyGuide = {}; (S.tallyMore = Object.assign({}, S.tallyMore, {support: true}), navHome('tally')); }"); q.wait_for_timeout(1200)
                    q.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-act=pick]' % VMS); q.wait_for_timeout(250)
                    q.click('#app [data-tco-list=firm] [data-tco-row="%s"] [data-tco-add-new]' % VMS); q.wait_for_timeout(1500)
                    q.screenshot(path=os.path.join(SHOTS, "after-add-progress-%s-%s.png" % (tag, scheme)), full_page=True)
                q.close()
        br.close()
    srv.shutdown()
    print("page errors:", errors[:3]) if errors else None
    ok(not errors, "no page errors (%d)" % len(errors))
    print("\n%d failed" % len(fails) if fails else "\nall passed")
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
