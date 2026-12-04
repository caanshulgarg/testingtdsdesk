"""python3 run_no_names.py - no computer's name and no other person's Windows login anywhere but Help & support
(next-fix-no-names, 04-Dec-2026; the owner, approved as "remove all names"): no page, toast, popup, tooltip, title,
aria-label, placeholder, downloaded file or message names a computer ("NWS144") or a Windows login ("NWS144\\someone").
The computers are "This computer", "Your Tally computer", "Computer 2" (app/src/lib/pcLabels.js: one numbering, by when
each computer key was made), a login not this person's own is "another login". Only Help & support (the Tally page's
"Advanced (for support)", and the diagnostic report) shows the real names, with which label each is ("Computer 2 = ...").

A made-up firm (the stand-in cloud of run_tally_page_clean.py) with three made-up computer keys:
  QX-PC1.corp.local / QX-PC1\\qxalpha     this person's own bridge (its Tally open with ZQ GAMMA TILES)
  QX-PC1.corp.local / qxbeta@qxdom.local  another Windows login on the same computer (its Tally open with ZQ BETA PAPER)
  qxpc2 / QXDOM\\QxGamma                  another computer, offline (keeps TEST TRADERS, the client with the made-up books)
  QXOLD / QXOLD\\qxold                    a removed computer; and a refused bridge from QXROGUE, a computer the firm never had
Watched the whole time (a MutationObserver from the page's first line, the toasts, every file the page hands over to
save): every text and title / aria-label / placeholder / value the page ever shows, in both looks (classic and new), on
every screen of tests/run_every_screen.py's list, and with the Tally popups opened: the top bar's Tally icon and its
popover, the classic Tally panel, the Tally page's tabs, the owner's boxes (Make main, Changes only, posting settings,
Stop reading), the post preview's "how", the link picker's line, the client's Tally line and the firm's sign
(tallySignNow, tallyLine, postLineFor, Rec.flow/stuck, the bell's lines), the pairing toast (the payroll post's "where":
tests/run_payroll_post.mjs).
None of the computers' names nor another login (qxbeta, qxgamma) may appear (in any case) outside Help & support; inside it they must, with the labels' map.
Then (the review of fcce57623): ~40 ordinary sentences whose client, ledger and person names equal the computers' names
and logins (OFFICE, PC, PC10, TALLY, Sharma, ravi, Anshul, NWS144) come through the scrub, a note and a box unchanged, and
the cloud's sentences that name them lose the names; one numbering on every page, never moving when a computer is
removed; three logins' bridges of one server told apart in the owner's picker; the scrub costs at most 10% on 5,000 held
lines; the labels are there from the page's first line.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_no_names.py   (SHOTS=<dir>: screenshots)"""
import os, re, sys, json, time, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from books_data import CACHE
import run_tally_page_clean as T
import run_tally_simple as TS
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("NO_NAMES_PORT", "9611"))
SHOTS = os.environ.get("SHOTS", "")
ONLY = os.environ.get("NO_NAMES_ONLY", "")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# awkward made-up names (the review of fcce57623): a dotted name, a name in small letters, a login as user@domain, a login of
# another domain in mixed case, a removed computer, a refused bridge from a computer the firm never had
H1, H2 = "QX-PC1.corp.local", "qxpc2"
UA, UB, UC = "QX-PC1\\qxalpha", "qxbeta@qxdom.local", "QXDOM\\QxGamma"
# (this person's OWN Windows login, zqalpha, may be said: the rule is about computers and other people's logins; its full
# form "ZQHOST1\zqalpha" names the computer, so it may not)
NAMES = [H1, H2, "qxbeta", "qxgamma"]
NAME_RE = "qx-?pc[12]|qxbeta|qxgamma|qxold|qxrogue|rohitsharma"
# (as written: a computer named like an ordinary word, ACCOUNTS, and its login zeeshan / ZEESHAN)
NAME_RE2 = "\\bACCOUNTS\\b|zeeshan|ZEESHAN|Zeeshan"
TT, BETA, GAMMA = "Test Traders Private Limited", "ZQ Beta Paper", "ZQ Gamma Tiles"
TTC, BETAC, GAMMAC = "TEST TRADERS", "ZQ BETA PAPER", "ZQ GAMMA TILES"
LATEST = {"setup": {"version": "2.5.22", "url": "https://x/assets/bridge-go/FinComBridge-Setup-2.5.22.exe", "sha256": "ef" * 32}}

# the page's watcher, from its first line: every text, attribute and toast that names one of the computers or logins,
# with where it was (inside Help & support or not) and the page's address then; and every file handed over to save
WATCH = r"""(() => {
  const RE0 = new RegExp('""" + NAME_RE + r"""', 'i'), RE2 = new RegExp('""" + NAME_RE2 + r"""'), RE = {test: (t) => RE0.test(t) || RE2.test(t), source: RE0.source + '|' + RE2.source}, ATTRS = ['title', 'aria-label', 'placeholder', 'value', 'alt', 'data-tip'];
  const OK = '[data-for-support], #diagBox, [data-pc-map], [data-pc-who]';
  window.__names = []; window.__namesOn = true;
  const where = () => { try { return location.hash + ' | ' + (typeof S === 'object' && S ? [S.view, S.tab, S.booksTab, S.homeTab, S.tallyTab].join('/') : ''); } catch (e) { return location.hash; } };
  const put = (el, text, how) => { if (!window.__namesOn || !text || !RE.test(text)) return; const e = el && el.nodeType === 1 ? el : el && el.parentElement;
    const allowed = !!(e && e.closest && e.closest(OK));
    window.__names.push({text: String(text).replace(/\s+/g, ' ').slice(0, 300), how, allowed, at: where(), tag: e ? e.tagName + (e.id ? '#' + e.id : '') + (e.className && typeof e.className === 'string' ? '.' + e.className.split(' ')[0] : '') : ''}); };
  const scan = (n) => {
    if (!n) return;
    if (n.nodeType === 3) { put(n, n.nodeValue, 'text'); return; }
    if (n.nodeType !== 1) return;
    if (n.tagName === 'SCRIPT' || n.tagName === 'STYLE') return;
    ATTRS.forEach((a) => { if (n.hasAttribute && n.hasAttribute(a)) put(n, n.getAttribute(a), a); });
    if ((n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') && n.value) put(n, n.value, 'value');
    if (n.tagName === 'OPTION') put(n, n.textContent, 'option');
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let x; while ((x = w.nextNode())) { if (x.nodeType === 3) put(x, x.nodeValue, 'text'); else { ATTRS.forEach((a) => { if (x.hasAttribute(a)) put(x, x.getAttribute(a), a); }); if ((x.tagName === 'INPUT' || x.tagName === 'TEXTAREA') && x.value) put(x, x.value, 'value'); } }
  };
  const mo = new MutationObserver((ms) => ms.forEach((m) => {
    if (m.type === 'childList') m.addedNodes.forEach(scan);
    else if (m.type === 'characterData') put(m.target, m.target.nodeValue, 'text');
    else if (m.type === 'attributes') put(m.target, m.target.getAttribute(m.attributeName), m.attributeName);
  }));
  const go = () => { if (!document.documentElement) return setTimeout(go, 5); mo.observe(document.documentElement, {childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS}); };
  go();
  // a value typed into a box by the page itself (a textarea's value is not an attribute)
  const vset = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
  Object.defineProperty(HTMLTextAreaElement.prototype, 'value', {configurable: true, get() { return vset.get.call(this); }, set(v) { put(this, v, 'value'); return vset.set.call(this, v); }});
  // every file the page hands over to save (CSV, text, JSON...)
  const cou = URL.createObjectURL;
  URL.createObjectURL = function (b) { try { if (b && b.text && b.size < 5e6 && !/^(image|video|audio)\//.test(b.type || '')) b.text().then((t) => { if (RE.test(t)) window.__names.push({text: (t.match(new RegExp('.{0,60}(' + RE.source + ').{0,60}', 'i')) || [''])[0], how: 'file ' + (b.type || ''), allowed: false, at: where(), tag: 'download'}); }); } catch (e) {} return cou.apply(this, arguments); };
})()"""
LEAKS = "() => { const l = window.__names.filter((x) => !x.allowed); window.__names = window.__names.filter((x) => x.allowed); return l; }"

SEED = """([books]) => { S.firm.firmName = "Test Firm of Accountants";
  const c = newCompany({name: "Test Traders Private Limited", gstin: "07AAGCL4827M1Z3"}); c.tan = "DELT12345A"; S.companies[c.id] = c; c.stats = {};
  S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.coId = c.id; S.view = "company"; S.tab = "dash"; S.loadingCo = false;
  const b = Object.assign({loading: false, challans: [], alloc: {}}, books, {cid: c.id}); S.books = b; S.books.map = Books.mapLedgers(b.vouchers, {}); LedMaster.refresh(S.books);
  window.__bk = S.books; refreshStats(c.id); Store.saveFirm(); Store.saveCompany(c); render(); return c.id; }"""

CLIENT = [["Overview", "goClient('dash')"], ["Inbox", "goClient('inbox')"], ["Transactions", "goClient('txn')"],
  ["Purchase", "goClient('bills')"], ["Bank", "goClient('bank')"], ["Sales", "goClient('sales')"],
  ["Post to Tally", "goClient('post')"]] + [["Books " + t, "goClient('books:%s')" % t] for t in
  ["import", "tds", "gst", "recon", "reports", "mis", "mymis", "fs", "audit", "tieout", "lookup", "letters", "ledgers", "corp", "corp-forms", "corp-docs", "corp-aoc4", "itr", "itr-sch", "itr-comp", "itr-checks", "itr-json"]] + \
  [["Client setup " + t, "S.step = null; S.tab = '%s'; render()" % t] for t in
  ["settings", "cotally", "cotds", "deductees", "gstset", "bankset", "bankrules", "coclosed", "cosheets", "coremove"]]
SHORT = ["Overview", "Post to Tally", "Bank", "Purchase", "Client setup cotally"]
HOME = [["Today", "navHome('today')"], ["Compliance", "navHome('compliance')"], ["Daily Check", "navHome('daily')"], ["Clients", "navHome('clients')"], ["Tally", "navHome('tally')"],
  ["Integrations", "navHome('integrations')"], ["Help", "navHome('help')"], ["Inbox (all clients)", "navHome('inbox')"], ["Settings", "goSettings(null)"],
  ["Settings account", "goSettings('account')"], ["Settings plan", "goSettings('plan')"], ["Settings closed", "goSettings('closed')"]]
TALLY_TABS = ["computers", "sent", "activity", "settings"]

# ordinary sentences that must come through the scrub, a note and a box unchanged, though the firm's computers and logins
# are named like them (a computer OFFICE, a client "OFFICE Supplies Pvt Ltd", a login ravi, a client "Ravi Traders" ...)
ORDINARY = ["Posted 3 entries to OFFICE Rent.", "Posted 3 entries to Office Rent.", "OFFICE Supplies Pvt Ltd: 12 bills posted.", "Ledger ADMIN Charges created.",
  "Admin charges booked for the PC purchase.", "Bought a new PC for the office.", "Voucher PC10/2026-27 posted.", "Sales PC-10 posted.", "Ledger Tally Solutions Pvt Ltd linked.",
  "Rent paid to Sharma Traders.", "Rent for December posted.", "Assigned to Ravi Kumar.", "Assigned to ravi kumar.", "Welcome, Anshul.", "Saved by anshul@firm.in.",
  "See https://example.com/office/help and http://pc.example.com/x", "File OFFICE.xlsx and pc-list.csv uploaded.", "Bill from Ravi Traders posted to Tally.",
  "Ravi Traders: 3 bills to Tally.", "Ledger RAVI created.", "Sent to ravi@firm.in.", "Assigned to Anshul Garg.", "Accounts ledger mapped.", "Sharma & Sons paid in full.",
  "Nws144 Traders paid.", "NWS144 Traders Pvt Ltd: 4 bills.", "Office expenses for April.", "TALLY ERP 9 data imported.", "Open Tally and press Check again.",
  "Could not post Ravi Traders' bill: the amount is 0.", "Could not save the ledger OFFICE Rent.", "Failed to read the PC purchase bill.", "Error in voucher PC10/2026-27.",
  "Reading Tally on this computer.", "Admin, please confirm.", "Payment to ACCOUNTS Dept posted.", "The PC10 invoice is due.", "Sharma paid Rs 500.", "Party Anshul & Co created.",
  "Rent paid to Sharma-PC Traders.", "Transfer to RAVI KUMAR HUF done."]
# the reviewer's corruption cases (round 3): computers named ACCOUNT, HOLD, Tally, TS-01; every one must come through byte for byte
ORDINARY += ["Payment on account.", "TDS on Account is deducted", "Put on Hold for review.", "Open the company on Tally.", "Bill TS-01 dated 04-Dec-2026", "Narration: paid TS-01 vendor",
  "Payment on ACCOUNT of rent.", "HOLD the cheque.", "Posted to Tally.", "TS-01 is due."]
# full forms in the cloud's and the bridge's words: always said without the name
NAMING = [("Open Tally on OFFICE for OFFICE\\ravi.", "another login"), ("Bridge of CORP\\Admin refused.", "another login"), ("Could not read C:\\Users\\ravi\\Documents\\TallyPrime.", "C:\\Users\\\u2026\\Documents"),
  ("Ask accounts@corp.local to open Tally.", "another login"), ("Read /Users/ravi/Library/x failed.", "/Users/\u2026/Library"), ("Share \\\\TS-01\\data is offline.", "\\\\\u2026\\data")]
NAMES_M = r"OFFICE\\ravi|CORP\\Admin|Users\\ravi|accounts@corp|/Users/ravi|\\\\TS-01"
def matrix(p):
    print("\n==== awkward names: ordinary sentences come through unchanged; the cloud's sentences lose the names")
    br = p.chromium.launch(); pg = br.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg.goto("http://localhost:%d/" % PORT)
    # (at once, before anything Tally: the labels and the scrub are there from the first line)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm", timeout=20000)
    E = lambda js, *a: pg.evaluate(js, *a)
    first = E("() => ({core: typeof PcName === 'object' && typeof pcScrub === 'function', labels: !!globalThis.FCPcs})")
    ok(first["core"], "the labels and the scrub are there from the page's first line, before any file is fetched (%s)" % first)
    E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function') ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(500)
    E("""() => { const dev = (n, host, user, x) => Object.assign({id: 'm' + n, name: host + ' \u00b7 ' + user, created_at: '2026-01-' + String(n).padStart(2, '0'), last_seen: new Date().toISOString(),
        info: {computer: host, user, beat: {computer: host, windowsUser: user}}}, x || {});
      const ds = [dev(1, 'OFFICE', 'OFFICE\\\\Anshul'), dev(2, 'OFFICE', 'OFFICE\\\\ravi'), dev(3, 'PC', 'CORP\\\\Admin'), dev(4, 'ACC-PC.corp.local', 'accounts@corp.local'), dev(5, 'PC10', 'PC10\\\\Tally', {revoked: true}),
        dev(6, 'TALLY', 'TALLY\\\\Accounts'), dev(7, 'Sharma', 'SHARMA-PC\\\\Rent'), dev(8, 'NWS144', 'NWS144\\\\anshul'),
        dev(9, 'ACCOUNT', 'ACCOUNT\\\\clerk'), dev(10, 'HOLD', 'HOLD\\\\hold1'), dev(11, 'Tally', 'Tally\\\\t1'), dev(12, 'TS-01', 'TS-01\\\\ts')];
      TCloud.pane.devices = ds; TLight.st.all = ds; TLight.st.devs = ds.filter(d => !d.revoked);
      ['OFFICE Supplies Pvt Ltd', 'Ravi Traders', 'Sharma Traders'].forEach((n, i) => { const c = newCompany({name: n, gstin: ''}); S.companies[c.id] = c; });
      Cloud.st.members = [{name: 'Anshul Garg', email: 'anshul@firm.in'}]; Bridge.st = Object.assign({}, Bridge.st, {computer: 'OFFICE', user: 'OFFICE\\\\Anshul'}); (typeof PcName === 'object' && (PcName.memo.k = null)); }""")
    got = E("(cs) => cs.map(c => pcScrub(c))", ORDINARY)
    bad = [(a, b) for a, b in zip(ORDINARY, got) if a != b]
    ok(not bad, "%d ordinary sentences through the scrub unchanged%s" % (len(ORDINARY), "" if not bad else ": " + json.dumps(bad[:6])))
    shown = []
    for t in ORDINARY:
        E("(t) => toast(t)", t); shown.append(E("() => document.getElementById('toast').firstChild ? document.getElementById('toast').firstChild.textContent : ''"))
    badt = [(a, b) for a, b in zip(ORDINARY, shown) if not b.startswith(a.split(":")[0])]
    ok(not badt, "the same sentences in a note unchanged%s" % ("" if not badt else ": " + json.dumps(badt[:6])))
    E("() => { askConfirm({title: 'Delete ledger ADMIN Charges?', body: '<p>The PC purchase entry of <b>OFFICE Supplies Pvt Ltd</b> and Ravi Traders goes too.</p>'}); }"); pg.wait_for_timeout(200)
    cb = E("() => document.getElementById('confirmBox').innerText.replace(/\\s+/g, ' ')")
    ok("Delete ledger ADMIN Charges?" in cb and "PC purchase" in cb and "OFFICE Supplies Pvt Ltd" in cb and "Ravi Traders" in cb, "a box's own words unchanged: %s" % cb[:160])
    E("() => { const b = document.querySelector('#confirmBox [data-cbx=no]'); if (b) b.click(); }")
    gotn = E("(cs) => cs.map(c => pcScrub(c[0]))", NAMING)
    badn = [(a[0], b) for a, b in zip(NAMING, gotn) if re.search(NAMES_M, b) or a[1] not in b]
    ok(not badn, "%d full forms in the cloud's words (HOST\\user, user@domain, a profile path, a share): the names gone, the sentence kept%s" % (len(NAMING), "" if not badn else ": " + json.dumps(badn)))
    print("    e.g. " + " | ".join(gotn[:5]))
    br.close()

def main():
    books = json.load(open(CACHE))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2 if SHOTS else 1, accept_downloads=True)
        ctx.add_init_script(WATCH)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps(LATEST)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        pg.set_default_timeout(8000)
        E = lambda js, *a: pg.evaluate(js, *a)
        n = lambda sel: pg.locator(sel).count()
        txt = lambda sel: re.sub(r"\s+", " ", E("(s) => { const e = document.querySelector(s); return e ? e.innerText : ''; }", sel)).strip()
        def settle(ms=900):
            pg.wait_for_timeout(ms)
            try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=6000)
            except Exception: pass
            pg.wait_for_timeout(200)
        def until(js, t=10000):
            try: pg.wait_for_function("() => { try { return !!(" + js + "); } catch (e) { return false; } }", timeout=t); return True
            except Exception: return False
        def shot(name, sel=None):
            if not SHOTS: return
            os.makedirs(SHOTS, exist_ok=True); pg.wait_for_timeout(300); path = os.path.join(SHOTS, name + ".png")
            try:
                if sel and n(sel): pg.locator(sel).first.screenshot(path=path)
                else: pg.screenshot(path=path)
                print("  shot " + path)
            except Exception as e: print("  (no shot %s: %s)" % (name, str(e)[:80]))
        found = []   # every leak, for the summary
        def leaks(where):
            pg.wait_for_timeout(150)
            l = E(LEAKS)
            seen = []
            for x in l:
                k = (x["how"], x["text"][:120])
                if k not in seen: seen.append(k)
            ok(not l, "%s: no computer's name or login shown%s" % (where, "" if not l else " -- " + " || ".join("[%s %s] %s" % (x["how"], x["tag"], x["text"][:140]) for x in l[:4]) + (" (+%d)" % (len(l) - 4) if len(l) > 4 else "")))
            found.extend((where, x) for x in l)
        def words(where, js, *a):
            # strings the page shows, from the functions that make them
            try: v = E(js, *a)
            except Exception as e: v = {"(error)": str(e)[:200]}
            bad = {k: s for k, s in (v or {}).items() if isinstance(s, str) and re.search(NAME_RE, s, re.I)}
            ok(not bad, "%s: no name in its words%s" % (where, "" if not bad else " -- " + json.dumps(bad)[:600]))
            return v

        print("== the made-up firm: three computer keys, three clients")
        tt = E(SEED, [books]); settle(1500)
        up = {"port": 9000, "ok": True, "skipped": False, "n": 1, "error": "", "reason": "open"}
        dA = T.dev(1, H1, UA, tally="open", opened=(GAMMAC,), version="2.5.22", rec=(GAMMAC,), beat={"bridgePort": 9101, "windowsUser": UA, "computer": H1}, ports=[up])
        dB = T.dev(2, H1, UB, tally="open", opened=(BETAC,), version="2.5.22", rec=(BETAC,), beat={"bridgePort": 9150, "windowsUser": UB, "computer": H1}, ports=[dict(up, port=9010)])
        dC = T.dev(3, H2, UC, at="ago:300", tally="closed", opened=(), version="2.5.20", rec=(TTC,), beat={"bridgePort": 9101, "windowsUser": UC, "computer": H2,
                   "recorderStuck": [{"company": TTC, "n": 2, "since": "ago:200", "day": "2026-11-30"}]}, ports=[])
        for d, nm, made in ((dA, UA, "2026-02-01T05:00:00Z"), (dB, UB, "2026-03-01T05:00:00Z"), (dC, UC, "2026-04-01T05:00:00Z")):
            d["name"] = d["info"]["computer"] + " · " + nm; d["created_at"] = made
        cos = [{"company": TTC, "client_id": "NAME:" + TT, "device_id": dC["id"], "gstin": "", "last_seen": "ago:300"},
               {"company": BETAC, "client_id": "NAME:" + BETA, "device_id": dB["id"], "gstin": "", "last_seen": "ago:0.5"},
               {"company": GAMMAC, "client_id": "NAME:" + GAMMA, "device_id": dA["id"], "gstin": "", "last_seen": "ago:0.5"}]
        # the recorder's lines from each computer, two held for minutes (the cloud's pc is the computer's name)
        lines = [{"id": 1, "client_id": "NAME:" + TT, "company": TTC, "device_id": dC["id"], "pc": H2, "state": "held", "received_at": "ago:30", "vch_date": "2026-11-30", "held_why": "Could not be brought in (error): open \\\\qxpc2\\TallyData\\x.900: access denied", "object_guid": "g-1", "kind": "voucher"},
                 {"id": 3, "client_id": "NAME:" + TT, "company": TTC, "device_id": dC["id"], "pc": "QXPC2", "state": "held", "received_at": "ago:25", "vch_date": "2026-11-29", "held_why": "Could not be brought in (error): open C:\\Users\\qxgamma\\TallyPrime\\data: access denied", "object_guid": "g-3", "kind": "voucher"},
                 {"id": 4, "client_id": "NAME:" + TT, "company": TTC, "device_id": "d0000000-0000-4000-8000-000000000008", "pc": "QXOLD", "state": "held", "received_at": "ago:22", "vch_date": "2026-11-28", "held_why": "Could not be brought in (error): QXDOM\\QxGamma has no rights on C:\\ProgramData\\FinCom\\state\\qxgamma\\keys", "object_guid": "g-4", "kind": "voucher"},
                 {"id": 2, "client_id": "NAME:" + BETA, "company": BETAC, "device_id": dB["id"], "pc": H1, "state": "received", "received_at": "ago:20", "vch_date": "2026-12-01", "object_guid": "g-2", "kind": "voucher"}]
        bks = {k: T.book(k) for k in (TT, BETA, GAMMA)}
        dOld = T.dev(8, "QXOLD", "QXOLD\\qxold", at="ago:9000", tally="closed", opened=(), rec=()); dOld["revoked"] = True; dOld["created_at"] = "2026-01-01T05:00:00Z"
        # a computer named like an ordinary word (ACCOUNTS), its login zeeshan; a bridge id of its refused on this person's key
        dD = T.dev(4, "ACCOUNTS", "ACCOUNTS\\zeeshan", tally="open", opened=(), version="2.5.22", rec=(), beat={"windowsUser": "ACCOUNTS\\zeeshan", "computer": "ACCOUNTS"}); dD["name"] = "ACCOUNTS · ACCOUNTS\\zeeshan"; dD["created_at"] = "2026-05-01T05:00:00Z"
        dA["info"]["idRefused"] = {"bridge": "go-4", "words": "This computer key cannot use bridge go-4: it belongs to ACCOUNTS · ACCOUNTS\\zeeshan. Ask the firm's owner.", "at": "2026-12-04T05:00:00Z"}
        ids = E(T.SETUP, [[dA, dB, dC, dOld, dD], cos, lines, "owner", [TT, BETA, GAMMA], True, bks])
        # (the light's own read: every key, the removed one too, with created_at: as TLight now reads them)
        E("() => { TLight.st.all = window.__devs; }")
        E("""() => { const a0 = Cloud.api; Cloud.api = async (p, o) => /^tally_bridge_alerts/.test(p) ? [{id: 'al-1', bridge_id: 'go-2', device_id: window.__devs[2].id, owner_device_id: window.__devs[1].id, tried_computer: 'QXROGUE', tried_user: 'QXROGUE\\\\qxrogue', words: "This computer key cannot use bridge go-2: it belongs to QX-PC1.corp.local · qxbeta@qxdom.local. Ask the firm's owner.", at: new Date().toISOString(), last_at: new Date().toISOString(), read_at: null}] : a0(p, o); TCloud.pane.bridgeAlertsAt = 0; }""")
        E("() => { const r0 = Cloud.rpc; Cloud.rpc = async (fn, a) => /_list$/.test(fn) ? [] : r0(fn, a); }")
        E("() => { window.__linksApi = false; S.account = Object.assign(S.account || {}, {me: Object.assign((S.account || {}).me || {}, {role: 'owner', email: 'zz-owner@example.com', name: 'ZZ Owner'})}); }")
        E(TS.EXTRA, [[], [], [], {}, []])
        # this person's own bridge: ZQHOST1\\zqalpha, answering here (the page's look on 127.0.0.1 finds it)
        E(TS.PINGS, {"9101": TS.ping(9101, True, UA, version="2.5.22", bridgeId="go-1"), "9150": TS.ping(9150, False, UB, version="2.5.22", bridgeId="go-2")})
        E(TS.FORGET); E(TS.MINE, ["linked", "go-1", dA["id"]])
        E(TS.LOCAL, [[GAMMAC], UA, "go-1"])
        E("([pc]) => { Bridge.st.computer = pc; Bridge.st.beat = {computer: pc, windowsUser: Bridge.st.user}; Bridge.st.sessions = [{port: 9000, ok: true, skipped: false, mine: true, companies: [{name: 'ZQ GAMMA TILES'}]}]; render(); }", [H1])
        # the cloud's computers' lines (migration 221 writes the computer's name and its login in them)
        TELL = {"ok": True, "at": "2026-12-04T05:00:00Z", "books": [], "computers": [
            {"device": dA["id"], "computer": "QX-PC1", "code": "paused", "words": "Reading is paused on QX-PC1. Click Resume in the tray icon.", "fix": None, "mine": True},
            {"device": dB["id"], "computer": "QX-PC1", "code": "tally_closed", "words": "Open Tally on QX-PC1.", "fix": None, "mine": False},
            {"device": dC["id"], "computer": H2, "code": "bridge_off", "words": "Start FinCom Bridge on %s." % H2, "fix": None, "mine": False},
            {"device": dD["id"], "computer": "ACCOUNTS", "code": "run_as_admin", "words": "Tally on ACCOUNTS runs as administrator. Open it normally.", "fix": None, "mine": False}]}
        E("""(v) => { window.__tellV = v; const rpc = TCloud.rpc;
          TCloud.rpc = async (fn, a) => fn === 'tally_tell_view' ? JSON.parse(JSON.stringify(window.__tellV)) : rpc(fn, a);
          if (typeof FCTell === 'object') { FCTell.forget(); FCTell.load(true); } }""", TELL)
        settle(2500)
        cids = {TT: tt, BETA: ids[BETA], GAMMA: ids[GAMMA]}
        E(LEAKS)   # (what the seeding itself drew, before anything was opened: the next screen draws it again)

        for look in ("classic", "new look"):
            print("\n==== %s" % look)
            E("(on) => { FCNewLook.set(on); S.tallyMore = {}; render(); }", look == "new look"); settle(1500)
            E("(cid) => { S.coId = cid; S.view = 'company'; S.books = window.__bk; goClient('dash'); }", tt); settle(1200)
            leaks("%s: %s's Overview" % (look, TT))
            print("== every screen of the client with books")
            for label, js in CLIENT:
                if ONLY and ONLY not in label: continue
                E("(cid) => { S.coId = cid; S.books = window.__bk; }", tt)
                E("() => { " + js + "; }"); settle(700)
                leaks("%s: %s" % (look, label))
            for nm in (BETA, GAMMA):
                print("== %s" % nm)
                for label, js in CLIENT:
                    if label not in SHORT: continue
                    E("(cid) => { S.coId = cid; S.view = 'company'; }", cids[nm]); E("() => { " + js + "; }"); settle(700)
                    leaks("%s: %s > %s" % (look, nm, label))
            print("== the firm's screens")
            for label, js in HOME:
                if ONLY and ONLY not in label: continue
                E("() => { S.view = 'home'; " + js + "; }"); settle(800)
                leaks("%s: %s" % (look, label))
            print("== the Tally page's tabs (the support fold closed)")
            for tab in TALLY_TABS:
                E("(t) => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyTab = t; navHome('tally'); }", tab); settle(1500)
                leaks("%s: Tally page > %s" % (look, tab))
                if tab == "computers": shot("%s-tally-page" % look.replace(" ", ""), "#app main")
            print("== the Tally icon's popover and the classic panel, on each client and the firm's pages")
            for nm in (TT, BETA, GAMMA, None):
                if nm: E("(cid) => { S.coId = cid; S.view = 'company'; S.books = cid === window.__bk.cid ? window.__bk : S.books; goClient('dash'); }", cids[nm])
                else: E("() => { S.view = 'home'; navHome('today'); }")
                settle(900)
                if n("[data-tally-icon]"):
                    try: pg.locator("[data-tally-icon]").first.click(timeout=3000)
                    except Exception: pass
                    until("document.querySelector('.tally-pop:not([data-tally-pop-wait])')", 5000); settle(500)
                    if nm == BETA: shot("%s-tally-popover-beta" % look.replace(" ", ""), ".tally-pop")
                    leaks("%s: the Tally popover (%s)" % (look, nm or "firm"))
                    pg.keyboard.press("Escape"); pg.wait_for_timeout(300)
                E("() => { S.tallyPanel = true; render(); }"); settle(700)
                leaks("%s: the Tally panel (%s)" % (look, nm or "firm"))
                E("() => { S.tallyPanel = false; render(); }"); pg.wait_for_timeout(200)
            print("== the bell, every line's details open")
            E("() => { S.view = 'home'; navHome('today'); }"); settle(900)
            if n("button[data-bell]"):
                try: pg.locator("button[data-bell]").first.click(timeout=3000)
                except Exception: pass
                settle(700)
                for b in pg.locator("button.al-more").all()[:20]:
                    try: b.click(timeout=1000)
                    except Exception: pass
                settle(300); leaks("%s: the bell" % look)
                if look == "new look": shot("newlook-bell", "#app")
                pg.keyboard.press("Escape"); pg.wait_for_timeout(300)

        print("\n==== the words the Tally parts make")
        E("() => { FCNewLook.set(false); }")
        for nm in (TT, BETA, GAMMA):
            words("tallySignNow / tallySign / tallyLine / postLineFor / tallyStatus (%s)" % nm, """(cid) => { const co = S.companies[cid], o = {};
              const put = (k, v) => { if (v == null) return; if (typeof v === 'string') o[k] = v; else if (Array.isArray(v)) v.forEach((x, i) => put(k + '.' + i, x)); else if (typeof v === 'object') Object.keys(v).forEach((j) => { if (!/^(win|user|through|device|stop|line|raw|p|dev|devs|deviceId|id|sig)$/.test(j)) put(k + '.' + j, v[j]); }); };
              const s = tallySignNow(co); put('sign', s); put('signWords', tallySignWords(s)); put('steady', tallySign(co));
              const l = tallyLine(co); if (l) { put('line.text', l.text); put('line.say', l.say); put('line.computer', l.computer); }
              if (typeof postLineFor === 'function') put('postLine', postLineFor(co));
              if (typeof postToProblem === 'function') put('postProblem', postToProblem(co));
              if (typeof tallyStatus === 'function') { const t = tallyStatus(co); put('status.word', t.word); put('status.computer', t.computer); put('status.text', t.line && t.line.text); }
              if (typeof tallyHere === 'function') { const h = tallyHere(co); put('here', tallyHereWords(h)); put('here.label', h.label); put('here.hint', h.hint); }
              return o; }""", cids[nm])
        words("the recorder's waiting lines and stuck saves (Rec.flow, Rec.stuck)", """() => { const o = {}; try { (Rec.flow().needs || Rec.flow() || []).forEach((g, i) => { o['need' + i] = g.text || ''; o['needpc' + i] = g.pc || ''; }); } catch (e) { o.flowErr = String(e); }
            try { Rec.waiting().forEach((w, i) => { o['why' + i] = w.why; }); } catch (e) {} try { Rec.stuck().forEach((x, i) => { o['stuck' + i] = x.pc; }); } catch (e) {} return o; }""")
        words("the bell's lines (AlertHub.all: text, fix, details)", """() => { const o = {}; try { AlertHub.all().forEach((x, i) => { o['a' + i] = String(x.text || ''); o['f' + i] = String(x.fix || ''); o['d' + i] = typeof x.details === 'string' ? x.details : ''; }); o.n = String(AlertHub.all().length); } catch (e) { o.err = String(e); }
            try { if (typeof postThroughWords === 'function') o.through = postThroughWords(S.companies[Object.keys(S.companies)[0]]); } catch (e) {} return o; }""")
        words("the bridges' words (TCloud.bridgeWords: Post's target, the owner's boxes)", "() => { const o = {}; TCloud.bridgesHeard().forEach((r, i) => { o['b' + i] = TCloud.bridgeWords(r, 'ZQ CO'); }); return o; }")

        # a failure's raw words in a note (the bridge's, the cloud's): the names said as labels
        for t in ["Could not save: ENOENT C:\\Users\\qxgamma\\AppData\\x.json", "Failed: \\\\qxpc2\\TallyData not found.", "Could not read C:\\ProgramData\\FinCom\\state\\qxgamma\\x",
                  "Could not post: QXBETA@QXDOM.LOCAL has no Tally open.", "Could not post: QXDOM\\QxGamma signed out."]:
            E("(t) => toast(t)", t); pg.wait_for_timeout(250)
            try: pg.locator("#toast .toast-details").first.click(timeout=500)
            except Exception: pass
            pg.wait_for_timeout(150); leaks("an error note: " + t)
        print("\n==== the owner's boxes and toasts (Tally page)")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyTab = 'computers'; navHome('tally'); }"); settle(2500)
        until("typeof TCloud.makeMain === 'function'", 8000)
        def box(where, js):
            E("() => { const b = document.getElementById('confirmBox'); if (b) b.style.display = 'none'; }")
            try: E("() => { " + js + " }")
            except Exception as e: print("  (%s: %s)" % (where, str(e)[:100]))
            pg.wait_for_timeout(500)
            if n("#confirmBox [data-cbx=no]") and E("() => document.getElementById('confirmBox').style.display === 'flex'"):
                if where.startswith("Make main"): shot("owner-box-make-main", "#confirmBox .cbx")
                pg.click("#confirmBox [data-cbx=no]"); pg.wait_for_timeout(300)
            leaks("the owner's box: " + where)
        R = "TCloud.bridgesHeard().find(x => x.device.id === '%s')"
        box("Make main (another login's bridge)", "const r = %s; if (r) TCloud.makeMain(r);" % (R % dB["id"]))
        box("Changes only", "const r = %s; if (r && TCloud.changesOnly) TCloud.changesOnly(r, true);" % (R % dB["id"]))
        box("Release the identity", "const r = %s; if (r && TCloud.releaseIdentity) TCloud.releaseIdentity(r);" % (R % dC["id"]))
        box("Posting settings emptied", "const d = TCloud.pane.devices.find(x => x.id === '%s'); if (d && TCloud.postSettings) TCloud.postSettings(d, {only: '', only0: 'ZQ CO', bills: 10, bank: 50});" % dB["id"])
        box("Stop reading", "const r = %s; if (r) TCloud.readStop(r);" % (R % dB["id"]))
        E("() => { window.__ctl0 = TCloud.control; TCloud.control = async (fn, a, said) => { toast(said); }; }")
        box("trial tools' toast", "const d = TCloud.pane.devices.find(x => x.id === '%s'); if (d && TCloud.trialTools) TCloud.trialTools(d, true);" % dB["id"])
        box("changes' source toast", "const d = TCloud.pane.devices.find(x => x.id === '%s'); if (d && TCloud.recorderSource) TCloud.recorderSource(d, 'both');" % dB["id"])
        box("link a member toast", "const r = %s; if (r && TCloud.linkMember) TCloud.linkMember('zz-member', r);" % (R % dB["id"]))
        box("resume reading toast", "const r = %s; if (r) TCloud.readResume({device: r.device, computer: r.computer});" % (R % dB["id"]))
        E("() => { TCloud.control = window.__ctl0; }")

        print("\n==== Help & support: the names are there, with each one's label")
        E("() => { S.view = 'home'; S.coId = null; S.tallyTab = 'computers'; S.tallyMore = {support: true, page: true, pcmap: true}; navHome('tally'); }"); settle(2500)
        until("document.querySelector('[data-for-support] [data-staged-wait]') === null", 15000); settle(1000)
        sup = txt("[data-for-support]")
        ok(H1 in sup and H2 in sup, "Help & support shows the computers' names (%s)" % ("both" if H1 in sup and H2 in sup else sup[:200]))
        mp = txt("[data-pc-map]")
        ok(bool(re.search(r"Computer \d+ = %s" % H2, mp)) and bool(re.search(r"(This computer|Your Tally computer|Computer \d+) = %s" % H1, mp)) and "qxbeta" in mp,
           "Help & support maps each label to its computer and logins: %s" % mp[:300])
        shot("help-support-map", "[data-pc-map]")
        leaks("Help & support (outside its fold)")

        print("\n==== every sentence the cloud and the bridge write with a computer or a login (the template table), as shown")
        T_SCRUB = [  # bridge-go and the cloud's raw words, through pcScrub (where a page shows them)
            "Your TallyPrime's port 9000 is used by Rohitsharma's Tally: set your own port 9039 in F1 → Settings → Connectivity, press Ctrl+A to save, then reopen TallyPrime.",  # owntally2511.go:54 offWordsClash (a login with no FinCom key)
            "Your TallyPrime's port 9000 is used by ZEESHAN's Tally",  # owntally2511.go:62 offAdminClash
            "Your TallyPrime is running but cannot accept connections: port 9000 is already taken by Zeeshan's Tally.",  # owntally2511.go:507
            "Tally of qxgamma",  # owntally253.go:50 a port's error
            "Port 9005 is the TallyPrime of qxgamma, another Windows user on this computer. FinCom Bridge uses only your own TallyPrime (qxalpha): open TallyPrime in your own login and use its port.",  # anyport.go:269
            "Windows did not say whose TallyPrime listens on port 9005, and the FinCom Bridge of qxbeta on this computer already uses it; nothing was asked there.",  # anyport.go:306
            "FinCom Bridge cannot reach Tally on port 9005 (rohitsharma's Tally is on it)",  # the old app words, as kept
            "Could not be brought in (error): open C:\\Users\\qxgamma\\TallyPrime\\data: access denied",  # migration-196:1463 held_why with a raw error
            "Could not be brought in (error): open \\\\qxpc2\\TallyData\\x.900",
            "Could not be brought in (error): C:\\ProgramData\\FinCom\\state\\qxgamma\\keys missing",
            "Could not be brought in (error): QXDOM\\QxGamma has no rights", "Could not be brought in (error): qxbeta@qxdom.local signed out",
            "Could not be brought in (error): QX-PC1\\qxalpha: busy"]
        out = E("(ts) => ts.map((t) => pcScrub(t))", T_SCRUB)
        bad = [(a, b) for a, b in zip(T_SCRUB, out) if re.search(NAME_RE, b, re.I) or re.search(NAME_RE2, b)]
        ok(not bad, "%d bridge and cloud sentences through the scrub: no other login, no computer's name%s" % (len(T_SCRUB), "" if not bad else ": " + json.dumps(bad)[:700]))
        ok("your own TallyPrime (qxalpha)" in out[4] and "your login" in out[-1], "this person's own login stays theirs (%s | %s)" % (out[4][-80:], out[-1]))
        print("    e.g. " + " | ".join(out[:3]))
        # migration 221's computer lines (tally_tell_device), made again from the code with the label; a code not known: its computer field
        rows = [[dD["id"], "ACCOUNTS", c, w.replace("#", "ACCOUNTS")] for c, w in [("bridge_off", "Start FinCom Bridge on #."), ("old_bridge", "Update FinCom Bridge on #."), ("tally_closed", "Open Tally on #."),
                ("run_as_admin", "Tally on # runs as administrator. Open it normally."), ("addon", "Load the FinCom add-on in Tally on # (F1 › TDLs & Add-ons)."), ("paused", "Reading is paused on #. Click Resume in the tray icon."),
                ("newcode", "Something new on # today.")]] + [[dC["id"], H2, "tally_closed", "Open Tally on qxpc2."], [dB["id"], "QX-PC1", "newcode", "Tally on qx-pc1 asks for you."]]
        E("() => { S.view = 'home'; S.tallyTab = 'computers'; navHome('tally'); }"); settle(1500)
        until("typeof FCTell === 'object'", 10000)
        tw = E("(v) => v.map(([device, computer, code, words]) => FCTell.pcTell({device, computer, code, words}))", rows)
        ok(len(tw) == len(rows) and not any(re.search(NAME_RE, w, re.I) or re.search(NAME_RE2, w) for w in tw) and any("runs as administrator" in w for w in tw), "the computers' lines, every code: %s" % tw)
        rf = E("([a, b]) => [pcRefused('go-4'), pcRefused('go-2', b), pcRefused('go-zzz')]", [dA["id"], dB["id"]])
        ok(not any(re.search(NAME_RE, w, re.I) or re.search(NAME_RE2, w) for w in rf) and "belongs to Computer" in rf[0] and "another computer" in rf[2], "a refused bridge id (migration 54/140), made again with the owning key's label: %s" % rf)

        print("\n==== numbering by computer: a re-paired computer and each login's key share the label; a login's number never moves")
        lab = lambda i: E("(i) => tallyPcLabel({id: window.__devs[i].id})", i)
        ok(lab(0) == lab(1), "two logins' keys on one computer: one label (%s, %s)" % (lab(0), lab(1)))
        E("""() => { const d = JSON.parse(JSON.stringify(window.__devs[2])); d.id = 'd0000000-0000-4000-8000-000000000009'; d.created_at = '2026-11-01T05:00:00Z';
          window.__devs[2].revoked = true; window.__devs.push(d); TCloud.pane.devices = window.__devs.slice(); TLight.st.all = window.__devs.slice(); TLight.st.devs = window.__devs.filter((x) => !x.revoked); PcName.memo.k = null; }""")
        ok(lab(len(E("() => window.__devs")) - 1) == lab(2) and lab(2).startswith("Computer"), "a re-paired computer (its old key removed, a new one made): the same label (%s)" % lab(2))
        lg = lambda: E("() => [PcName.login(window.__devs[1].id, window.__devs[1].info.user), PcName.login(window.__devs[0].id, 'QX-PC1\\\\zzlater')]")
        before = lg()
        E("""() => { const d = JSON.parse(JSON.stringify(window.__devs[1])); d.id = 'd0000000-0000-4000-8000-00000000000a'; d.created_at = '2026-12-01T05:00:00Z'; d.name = 'QX-PC1 · QX-PC1\\\\aaafirst';
          d.info.user = 'QX-PC1\\\\aaafirst'; d.info.beat.windowsUser = 'QX-PC1\\\\aaafirst'; Object.values(d.info.bridges).forEach((b) => { b.user = 'QX-PC1\\\\aaafirst'; });
          window.__devs.push(d); TCloud.pane.devices = window.__devs.slice(); TLight.st.all = window.__devs.slice(); PcName.memo.k = null; }""")
        after = lg()
        ok(before[0] == after[0] and before[0].startswith("Windows login"), "a login added later (named first in the alphabet): the others keep their numbers (%s -> %s)" % (before, after))

        print("\n==== the map, as the owner and as staff; a label is a link that says which computer")
        E("() => { S.view = 'home'; S.tallyTab = 'computers'; S.tallyMore = {support: true, pcmap: true}; navHome('tally'); }"); settle(2500)
        until("document.querySelector('[data-pc-map] li')", 10000)
        mo = txt("[data-pc-map]")
        ok(re.search(r"Windows login \d+ = qxbeta@qxdom\.local", mo) and "(removed)" in mo, "owner: the map with each login's number and the removed key marked: %s" % mo[:300])
        E("() => { S.account.me.role = 'staff'; render(); }"); settle(800)
        ms = txt("[data-pc-map]")
        ok("qxbeta" not in ms and "qxgamma" not in ms.lower() and "ACCOUNTS" not in ms, "staff: only their own computer and their own login: %s" % ms[:200])
        E("() => { S.tallyMore = {}; render(); }"); settle(800)
        if n("[data-pc-label]"):
            pg.locator("[data-pc-label]").first.click(); pg.wait_for_timeout(800)
            st = txt("[data-pc-who]")
            ok("ask the firm" in st and not re.search(NAME_RE, st, re.I), "staff: a label clicked says who to ask, no name: %s" % st[:160])
            E("() => { const b = document.getElementById('pcWho'); if (b) b.remove(); }")
        E("() => { S.account.me.role = 'owner'; render(); }"); settle(800)
        if n("[data-pc-label]"):
            pg.locator("[data-pc-label]").first.click(); pg.wait_for_timeout(800)
            ow = txt("[data-pc-who]")
            ok(re.search(r" is (QX-PC1|qxpc2|ACCOUNTS)", ow, re.I), "owner: a label clicked says the computer's name and logins: %s" % ow[:200])
            shot("label-who-owner", "[data-pc-who]")
            E("() => { const b = document.getElementById('pcWho'); if (b) b.remove(); }")
        else: ok(False, "a computer's label is a link on the Tally page")
        leaks("the map and the label's box (allowed there only)")

        print("\n==== an old saved Tally-table view holding a computer's name: every key of that computer")
        fp = E("""(h) => { S.tsm = Object.assign({}, S.tsm || {}, {fpc: [h]}); return null; }""", "QX-PC1")
        until("window.FCTsmViews", 8000)
        ids_now = E("(h) => window.FCTsmViews ? window.FCTsmViews.fpcIds(h) : null", "QX-PC1")
        if True:
            ok(isinstance(ids_now, list) and dA["id"] in ids_now and dB["id"] in ids_now, "an old view's computer name: both logins' keys (%s)" % ids_now)
        E("() => { S.tsm = Object.assign({}, S.tsm || {}, {fpc: []}); }")

        print("\n==== Help page: the same map, closed until opened")
        E("() => { S.view = 'home'; S.tallyMore = {pcmap: true}; navHome('help'); }"); settle(1500)
        hp = txt("[data-pc-map=help]")
        ok(H1 in hp and re.search(r"Computer \d+ = " + H2, hp), "the Help page has the map too: %s" % hp[:200])
        E("() => { S.tallyMore = {}; render(); }"); settle(500)
        ok(not re.search(NAME_RE, txt("#app"), re.I), "closed: no name on the Help page")
        leaks("Help page (outside the map)")

        print("\n==== one numbering everywhere, never moving")
        num = lambda: E("() => window.__devs.filter(d => !d.revoked).map(d => d.info.computer + '|' + d.info.user + '=' + tallyPcLabel(d))")
        on_tally = num()
        E("() => { window.__pane0 = TCloud.pane.devices; TCloud.pane.devices = null; (typeof PcName === 'object' && (PcName.memo.k = null)); }")
        on_client = num()
        ok(on_client == on_tally, "a client's page (the light's read only) numbers as the Tally page does (%s | %s)" % (on_client, on_tally))
        E("() => { TCloud.pane.devices = window.__pane0; window.__keep = window.__devs.map((d) => d.revoked); window.__devs.forEach((d) => { if (d.info.computer === 'qxpc2') d.revoked = true; }); TLight.st.all = window.__devs.slice(); (typeof PcName === 'object' && (PcName.memo.k = null)); }")
        after = E("() => window.__devs.filter(d => !d.revoked).map(d => d.info.computer + '|' + d.info.user + '=' + tallyPcLabel(d))")
        ok(after == [x for x in on_tally if not x.startswith(H2)], "a computer removed: the others keep their numbers (%s -> %s)" % (on_tally, after))
        E("() => { window.__devs.forEach((d, i) => { d.revoked = window.__keep[i]; }); TLight.st.all = window.__devs.slice(); (typeof PcName === 'object' && (PcName.memo.k = null)); }")

        print("\n==== the owner's picker: three logins' bridges on one server can be told apart")
        q = E("""() => { const now = new Date().toISOString(); const d = {id: 'e001', name: 'QXSRV9', revoked: false, created_at: '2026-01-01', last_seen: now, main_bridge: 'ba',
             info: {computer: 'QXSRV9', user: 'QXSRV9\\\\asha', beat: {at: now, computer: 'QXSRV9', windowsUser: 'QXSRV9\\\\asha'}, bridges: {
               ba: {at: now, computer: 'QXSRV9', user: 'QXSRV9\\\\asha', version: '2.5.22', mode: 'main', open: ['ZZ CO']},
               bm: {at: now, computer: 'QXSRV9', user: 'QXSRV9\\\\meena', version: '2.5.21', mode: 'main', open: ['ZZ CO']},
               br: {at: now, computer: 'QXSRV9', user: 'QXSRV9\\\\ravi', version: '2.5.22', mode: 'main', open: ['ZZ CO']}}}};
           const keep = [TCloud.pane.devices, TLight.st.devs, TLight.st.all, TCloud.me]; TCloud.pane.devices = [d]; TLight.st.devs = [d]; TLight.st.all = [d]; TCloud.me = () => 'nobody'; (typeof PcName === 'object' && (PcName.memo.k = null));
           const out = TCloud.bridgesHeard().map(r => TCloud.bridgeWords(r, 'ZZ CO', true));
           [TCloud.pane.devices, TLight.st.devs, TLight.st.all, TCloud.me] = keep; (typeof PcName === 'object' && (PcName.memo.k = null)); return out; }""")
        ok(len(set(x.split(" · heard")[0] for x in q)) == 3 and not any(re.search("asha|meena|ravi|QXSRV9", x) for x in q), "each bridge its own words, no name: %s" % q)

        print("\n==== speed: the recorder's lines with 5,000 held lines, the scrub costs at most 10%")
        sp = E("""() => { const now = Date.now(), ago = (m) => new Date(now - m * 60000).toISOString(), ds = TCloud.pane.devices;
          const rows = []; for (let i = 0; i < 5000; i++) rows.push({id: 10000 + i, device_id: ds[i % 3].id, pc: 'qxpc2', state: 'held', received_at: ago(30 + i % 100), vch_date: '2026-11-30', company: 'CO' + (i % 5),
            held_why: 'Tally did not give this entry on QX-PC1.corp.local when asked again (' + (i % 7) + ')', object_guid: 'g' + i, kind: 'voucher', line_id: 'L' + i});
          const keep = Rec.act; Rec.act = {rows, at: now};
          const run = () => { const a = performance.now(); for (let k = 0; k < 3; k++) { Rec.waiting(); Rec.flow(); } return performance.now() - a; };
          run(); const real = Math.min(run(), run(), run());
          const s0 = window.pcScrub, l0 = window.tallyPcLabel, P = typeof PcName === 'object' ? PcName : null, o0 = P && P.ofHost;
          window.pcScrub = (t) => t == null ? '' : String(t); window.tallyPcLabel = () => 'Computer 1'; if (P) P.ofHost = () => 'Computer 1';
          run(); const bare = Math.min(run(), run(), run());
          window.pcScrub = s0; window.tallyPcLabel = l0; if (P) P.ofHost = o0; Rec.act = keep;
          return {real: Math.round(real), bare: Math.round(bare)}; }""")
        ok(sp["real"] <= sp["bare"] * 1.10 + 5, "Rec.waiting + Rec.flow x3: %d ms with the labels and the scrub, %d ms without (<= +10%%)" % (sp["real"], sp["bare"]))

        br.close()
        matrix(p)
    srv.shutdown()
    print("\nleaks: %d" % len(found))
    for w, x in found[:60]: print("  - %s | %s | %s | %s" % (w[:60], x["how"], x["at"][:50], x["text"][:200]))
    print("page errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
