"""python3 run_auto_masters.py - a client's Tally ledger list asked of the bridge again by itself (next-fix-auto-masters,
the owner of 08-Dec-2026: "every 24 hours or if we update in tally, masters and books should come instantly";
app/src/lib/autoMasters.js). Made-up clients and companies only; the bridge and FinCom's cloud are stubbed in the page.
  1. a client opened whose list is older than 24 h, its company open in the bridge here: POST /ledgers/refresh {company}
     once (the request the bill's chooser already sends; never /keep), and "Ledgers from Tally: updating…" where the list
     is said (Post to Tally); the cloud's count while it reads ("updating… 12 of 40"); then, the book's ledger time moved,
     the list read from the cloud (Ledgers.load, cloud only) and "Ledgers from Tally: updated HH:MM"; never asked again;
  2. asked once per client: drawn again, the page opened again (kept in this browser), nothing asked again;
  3. the bridge does not start it: its reason and when FinCom asks again, in plain words; not asked again for 30 minutes;
  4. a list younger than 24 h, or the company not open in the bridge here: nothing asked;
  5. postings first: while a posting runs, or someone types, nothing is asked; asked once it ends;
  6. a posting refused for a ledger missing ("Ledger 'X' does not exist"): asked at once although the list is only hours
     old, once for that ledger;
  7. the Tally page: each client open in the bridge, one at a time (one ask in flight); an answer "asked a moment ago" is
     waited for as this one's (the cloud's read done), or taken at once when the cloud has a read done in the last 5 min;
  8. no page errors.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_auto_masters.py"""
import os, re, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("AUTO_MASTERS_PORT") or 8468)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# made-up clients: A..G, each its own Tally company (SAMPLE CO A ...) and book in FinCom's cloud
SETUP = """async () => {
  const ago = (h) => new Date(Date.now() - h * 3600000).toISOString();
  window.__ago = ago; window.__ids = {}; window.__books = {}; window.__lp = {}; window.__log = []; window.__ans = {}; window.__loads = [];
  for (const k of ["A", "B", "C", "D", "E", "F", "G", "H"]) {
    const c = newCompany({name: "Sample Client " + k + " Pvt Ltd"}); c.tallyName = "SAMPLE CO " + k;
    S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
    window.__ids[k] = c.id; window.__books[c.id] = [{from: "2026-04-01", to: "2027-03-31", book: "bk" + k, company: "SAMPLE CO " + k, ledgers: 2, ledgersAt: ago(72)}];
  }
  window.__live = new Set();
  Cloud.on = () => true; Cloud.st.firm = {id: "f-test"}; Cloud.st.members = [];
  TCloud.rpc = async (fn, a) => {
    if (fn === "tally_status") return JSON.parse(JSON.stringify(window.__books[a.p_client] || []));
    if (fn === "tally_period_status") return {ledger: window.__lp[a.p_book] || null};
    return null; };
  TCloud.rpcAll = async (fn, a) => (await TCloud.rpc(fn, a)) || [];
  TCloud.restAll = TCloud.restPages = async (u) => /^tally_ledgers/.test(u) ? [{name: "Office Rent", parent: "Indirect Expenses"}, {name: "Sample Bank", parent: "Bank Accounts"}] : [];
  Cloud.api = async () => [];
  for (const id of Object.values(window.__ids)) TCloud.st[id] = {at: Date.now(), books: JSON.parse(JSON.stringify(window.__books[id]))};
  Bridge.on = () => true; Bridge.up = () => true; Bridge.posting = null;
  Bridge.openFor = (co) => co && window.__live.has(co.id) ? {name: co.tallyName} : null;
  Bridge.openClients = () => [...window.__live].map((id) => S.companies[id]);
  window.bridgeLive = (co) => !!co && window.__live.has(co.id);
  Bridge.call = async (p, body, ms) => { window.__log.push([String(p), body || null, ms || 0]);
    if (p === "/ledgers/refresh") { const co = Object.values(S.companies).find((c) => c.tallyName === (body || {}).company); return Object.assign({ok: true}, window.__ans[co && co.id] || {started: true}); }
    throw new Error("not served in this test: " + p); };
  const L0 = Ledgers.load.bind(Ledgers); Ledgers.load = (cid, o) => { window.__loads.push([cid, o || {}]); return L0(cid, o); };
  const go = () => { if (window.FCAutoMasters) { FCAutoMasters.reset(); Object.assign(FCAutoMasters.T, {TICK: 0, POLL: 200, WAIT: 2500}); return true; } return false; };
  for (let i = 0; i < 100 && !go(); i++) await new Promise((r) => setTimeout(r, 100));
  return !!window.FCAutoMasters;
}"""
OPEN = """(k) => { const id = window.__ids[k]; S.coId = id; S.view = 'company'; S.tab = 'export'; S.loadingCo = false; render(); return id; }"""
asks = lambda E, k=None: [x for x in E("window.__log") if x[0] == "/ledgers/refresh" and (k is None or x[1].get("company") == "SAMPLE CO " + k)]
HM = r"\d\d:\d\d"

with sync_playwright() as p:
    br = p.chromium.launch()
    pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(1000)
    E = lambda js, *a: pg.evaluate(js, *a)
    ok(E(SETUP), "the quiet refresh is loaded with the page (FCAutoMasters)")
    words = lambda k: (E("(k) => { const w = FCAutoMasters.words(window.__ids[k]); return w ? w.text : ''; }", k))
    dom = lambda: E("() => [...document.querySelectorAll('#app [data-auto-masters]')].map((x) => x.getAttribute('data-auto-masters') + '|' + x.textContent)")

    # 1. client A: its list 3 days old, its company open here
    E("() => { window.__live = new Set([window.__ids.A]); }")
    E(OPEN, "A"); pg.wait_for_timeout(700)
    a = asks(E, "A")
    ok(len(a) == 1 and a[0][1] == {"company": "SAMPLE CO A"} and a[0][2] <= 2000, "1. list 3 days old, company open here: POST /ledgers/refresh {company} once, answer within 2 s (%s)" % a)
    ok(words("A") == "Ledgers from Tally: updating…", "1. the words: \"%s\"" % words("A"))
    d = dom()
    ok(any(x.startswith("reading|") and "Ledgers from Tally: updating…" in x for x in d), "1. said on the Post to Tally page where the list is said (%s)" % d)
    E("() => { window.__lp.bkA = {round: 7, at: new Date().toISOString(), read: 12, of: 40, done: false}; }"); pg.wait_for_timeout(700)
    ok(words("A") == "Ledgers from Tally: updating… 12 of 40", "1. while Tally is read: \"%s\"" % words("A"))
    E("() => { window.__books[window.__ids.A][0].ledgersAt = new Date().toISOString(); window.__lp.bkA = {round: 7, at: new Date().toISOString(), read: 40, of: 40, done: true}; }"); pg.wait_for_timeout(900)
    w = words("A")
    ok(re.fullmatch("Ledgers from Tally: updated " + HM, w) is not None, "1. the new list in: \"%s\"" % w)
    lo = [x for x in E("window.__loads") if x[0] == E("window.__ids.A")]
    ok(any(x[1].get("cloudOnly") for x in lo), "1. the list read from FinCom's cloud only (Ledgers.load cloudOnly) (%s)" % lo)
    d = dom()
    ok(any(x.startswith("done|") and w in x for x in d), "1. the page says it (%s)" % d)
    for _ in range(3): E("render()"); pg.wait_for_timeout(150)
    ok(len(asks(E, "A")) == 1, "1. drawn again: not asked again")

    # 2. the page opened again (this browser keeps when it asked): the age alone asks nothing for a day
    E("() => { delete FCAutoMasters.st[window.__ids.A]; delete Ledgers.st[window.__ids.A]; window.__books[window.__ids.A][0].ledgersAt = window.__ago(72); TCloud.st[window.__ids.A].at = 0; }")
    E(OPEN, "A"); pg.wait_for_timeout(500); E("render()"); pg.wait_for_timeout(300)
    ok(len(asks(E, "A")) == 1, "2. opened again in this browser: not asked again (once a day after a list came)")

    # 3. client B: the bridge does not start it
    E("() => { window.__live = new Set([window.__ids.B]); window.__ans[window.__ids.B] = {started: false, why: 'Tally is not open'}; }")
    E(OPEN, "B"); pg.wait_for_timeout(700)
    w = words("B")
    ok(len(asks(E, "B")) == 1 and re.fullmatch(r"Ledgers from Tally: not updated just now \(Tally is not open\)\. FinCom asks again after " + HM + r"\.", w) is not None, "3. not started: \"%s\"" % w)
    ok(any(x.startswith("failed|") for x in dom()), "3. said on the page, plainly (%s)" % dom())
    for _ in range(3): E("render()"); pg.wait_for_timeout(150)
    ok(len(asks(E, "B")) == 1, "3. not asked again within 30 minutes")

    # 4. client C: a list 2 hours old; client D: its company not open here
    E("() => { window.__live = new Set([window.__ids.C]); window.__books[window.__ids.C][0].ledgersAt = window.__ago(2); TCloud.st[window.__ids.C].books[0].ledgersAt = window.__ago(2); }")
    E(OPEN, "C"); pg.wait_for_timeout(500); E("render()"); pg.wait_for_timeout(300)
    ok(not asks(E, "C") and words("C") == "", "4. a list 2 hours old: nothing asked, nothing said")
    E("() => { window.__live = new Set(); }")
    E(OPEN, "D"); pg.wait_for_timeout(500); E("render()"); pg.wait_for_timeout(300)
    ok(not asks(E, "D"), "4. the company not open in the bridge here: nothing asked")

    # 5. client E: a posting runs, then someone types: nothing asked; asked once both end
    E("() => { window.__live = new Set([window.__ids.E]); PostRun.active = 1; }")
    E(OPEN, "E"); pg.wait_for_timeout(500); E("render()"); pg.wait_for_timeout(300)
    ok(not asks(E, "E"), "5. while a posting runs: nothing asked")
    E("() => { PostRun.active = 0; const i = document.createElement('input'); i.id = '__type'; document.body.appendChild(i); i.focus(); render(); }"); pg.wait_for_timeout(500)
    ok(not asks(E, "E"), "5. while someone types: nothing asked")
    E("() => { document.getElementById('__type').blur(); }"); pg.wait_for_timeout(5600)
    ok(len(asks(E, "E")) == 1, "5. both ended: asked by itself within 5 s, once (%d)" % len(asks(E, "E")))
    E("() => { window.__books[window.__ids.E][0].ledgersAt = new Date().toISOString(); }"); pg.wait_for_timeout(900)

    # 6. client C again: a bill refused for a ledger Tally does not have (Tally's words); the list only 2 hours old
    E("""() => { window.__live = new Set([window.__ids.C]); const e = newEntry("Manual entry"); e.status = "approved";
      e.postError = "Failed: Ledger 'Courier Charges' does not exist!"; S.data[window.__ids.C].entries[e.id] = e; }""")
    E(OPEN, "C"); pg.wait_for_timeout(600)
    ok(len(asks(E, "C")) == 1 and words("C") == "Ledgers from Tally: updating…", "6. refused for a missing ledger: asked at once although the list is 2 hours old (\"%s\")" % words("C"))
    E("() => { window.__books[window.__ids.C][0].ledgersAt = new Date().toISOString(); }"); pg.wait_for_timeout(900)
    ok(re.fullmatch("Ledgers from Tally: updated " + HM, words("C")) is not None, "6. then: \"%s\"" % words("C"))
    E("() => { window.__books[window.__ids.C][0].ledgersAt = window.__ago(1); TCloud.st[window.__ids.C].books[0].ledgersAt = window.__ago(1); }")
    for _ in range(3): E("render()"); pg.wait_for_timeout(200)
    ok(len(asks(E, "C")) == 1, "6. the same refused ledger: not asked again")

    # 7. the Tally page: F and G open in the bridge, both lists old; one ask at a time; G's answer "asked a moment ago"
    E("""() => { window.__live = new Set([window.__ids.F, window.__ids.G]); window.__ans[window.__ids.G] = {started: false, debounced: true, why: 'the ledger list was read or asked for a moment ago'};
      S.view = 'home'; S.homeTab = 'tally'; render(); }""")
    pg.wait_for_timeout(600)
    n1 = len(asks(E, "F")) + len(asks(E, "G"))
    ok(n1 == 1, "7. the Tally page: one client asked, one ask at a time (%d)" % n1)
    first = "F" if asks(E, "F") else "G"; second = "G" if first == "F" else "F"
    E("(k) => { window.__books[window.__ids[k]][0].ledgersAt = new Date().toISOString(); }", first); pg.wait_for_timeout(900)
    E("render()"); pg.wait_for_timeout(700)
    ok(len(asks(E, second)) == 1, "7. the first done: the other asked next (%s then %s)" % (first, second))
    E("(k) => { window.__lp['bk' + k] = {round: 3, at: new Date().toISOString(), read: 5, of: 5, done: true}; }", second); pg.wait_for_timeout(900)
    ok(re.fullmatch("Ledgers from Tally: updated " + HM, words("G")) is not None, "7. \"asked a moment ago\": that read's end taken as this one's (\"%s\")" % words("G"))

    # 7b. client H: "asked a moment ago" and FinCom's cloud already has that read, done a minute ago: said at once
    E("""() => { window.__live = new Set([window.__ids.H]); window.__ans[window.__ids.H] = {started: false, debounced: true};
      window.__lp.bkH = {round: 2, at: new Date(Date.now() - 60000).toISOString(), read: 9, of: 9, done: true}; }""")
    E(OPEN, "H"); pg.wait_for_timeout(700)
    ok(len(asks(E, "H")) == 1 and re.fullmatch("Ledgers from Tally: updated " + HM, words("H")) is not None, "7b. read a moment ago, the cloud has it: \"%s\" at once" % words("H"))

    log = E("window.__log")
    # (the page's own bridge looks, /status and /jobs, go on as before; nothing else of the ledgers or the books)
    other = [x[0] for x in log if x[0] != "/ledgers/refresh" and re.match(r"/(keep|ledgers|vouchers|daybook|masters)", x[0])]
    ok(not other, "nothing else of the ledgers asked of the bridge: no /keep (an Update from Tally), no new request (%s)" % other)
    ok(not errors, "8. no page errors (%s)" % errors[:3])
    br.close()
print("\n%d checks failed" % len(fails) if fails else "\nall checks passed")
raise SystemExit(1 if fails else 0)
