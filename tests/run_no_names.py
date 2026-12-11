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
  const RE0 = new RegExp('""" + NAME_RE + r"""', 'i'), RE2 = new RegExp('""" + NAME_RE2 + r"""'), RE = {test: (t) => RE0.test(t) || RE2.test(t), source: RE0.source + '|' + RE2.source}, ATTRS = ['title', 'aria-label', 'placeholder', 'value', 'alt', 'data-tip'], ATT = (a) => /^(data-|aria-)/.test(a) || /^(title|alt|placeholder|value|href|id|src|name|for)$/.test(a);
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
    if (n.attributes) for (const a of n.attributes) if (ATT(a.name)) put(n, a.value, a.name);
    if ((n.tagName === 'INPUT' || n.tagName === 'TEXTAREA') && n.value) put(n, n.value, 'value');
    if (n.tagName === 'OPTION') put(n, n.textContent, 'option');
    const w = document.createTreeWalker(n, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
    let x; while ((x = w.nextNode())) { if (x.nodeType === 3) put(x, x.nodeValue, 'text'); else { for (const a of x.attributes) if (ATT(a.name)) put(x, a.value, a.name); if ((x.tagName === 'INPUT' || x.tagName === 'TEXTAREA') && x.value) put(x, x.value, 'value'); } }
  };
  const mo = new MutationObserver((ms) => ms.forEach((m) => {
    if (m.type === 'childList') m.addedNodes.forEach(scan);
    else if (m.type === 'characterData') put(m.target, m.target.nodeValue, 'text');
    else if (m.type === 'attributes' && ATT(m.attributeName)) put(m.target, m.target.getAttribute(m.attributeName), m.attributeName);
  }));
  const go = () => { if (!document.documentElement) return setTimeout(go, 5); mo.observe(document.documentElement, {childList: true, subtree: true, characterData: true, attributes: true}); };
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
  ("Ask accounts@corp.local to open Tally.", "another login"), ("/Users/ravi/Library/x could not be read.", "/Users/\u2026/Library"), ("Share \\\\TS-01\\data is offline.", "\\\\\u2026\\data")]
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
    # (the seventh review, design B: a bridge's words that still name someone are said as one fixed sentence, never edited)
    GN = "FinCom Bridge reported a problem that names another computer or Windows login."
    badn = [(a[0], b) for a, b in zip(NAMING, gotn) if re.search(NAMES_M, b) or (a[1] not in b and b != GN)]
    ok(not badn, "%d full forms in the cloud's words (HOST\\user, user@domain, a profile path, a share): no name left, said in fixed words%s" % (len(NAMING), "" if not badn else ": " + json.dumps(badn)))
    print("    e.g. " + " | ".join(gotn[:5]))
    br.close()

# ======================= round 4 of the review (fix round 1): the scrub only on the bridge's and the cloud's own words
# ordinary text the scrub must leave byte for byte (the reviewer's corruption battery, adv10/adv11, and 60 more)
R4_ORD = ["Paid to ACCOUNTS ledger for March", "Bill from Zeeshan Traders", "used by Sharma's Tally Solutions Pvt Ltd",
  "Tally of the client was checked", "Tally of India Pvt Ltd", "Raj's Tally Expenses", "paid to Mohan's Tally support",
  "the FinCom Bridge of version 2.5 on this computer", "TDS\\TCS payable", "Dr\\Cr balance", "N\\A", "AC\\DC repairs", "24\\7 support",
  "GSTIN\\09AAACG1234F1Z5", "Ledger 'TDS\\TCS Payable' does not exist", "Voucher 12\\2026 entered", "INV\\001 from Raj",
  "Load C:\\ProgramData\\FinCom\\addon\\FinComRecorder.tdl in Tally (F1 > TDLs & Add-ons)", "C:\\Users\\Public\\TallyPrime\\tally.ini",
  "C:\\Users\\Default\\AppData", "C:\\Users\\All Users\\TallyPrime", "C:\\Tally\\data", "D:\\Rohit's data\\Tally\\1000", "https://example.com/Users/123/profile",
  "mail zeeshan@gmail.com for the invoice", "Bill no. PC1/2026/44", "a tally of 45 vouchers is ready", "TALLY OF 12 ENTRIES",
  "Contact Vikas' Tally partner", "Narration: cash by Ravi's Tally counter", "Rent by Sharma's Tally House", "R&D\\QA dept",
  "ACCOUNTS\\Payable reconciled", "Sales\\Export ledger", "Kotak\\HDFC transfer", "Paid by Rohit Sharma's Tally renewal",
  "Could not post: Ledger 'TDS\\TCS Payable' does not exist", "Could not save the ledger Dr\\Cr Suspense.", "Failed to read bill INV\\001 from Raj Traders.",
  "Could not post: the ledger 'Sales\\Export' is not in Tally.", "Could not post the bill of Sharma's Tally Solutions Pvt Ltd: used by Sharma's Tally Solutions Pvt Ltd.",
  "Could not open https://example.com/Users/123/profile", "Error in voucher 12\\2026: Tally of the client did not answer.", "Tally refused: Ledger 'R&D\\QA' does not exist.",
  "Paid OFFICE\\ravi. Then left.", "Tally refused: Voucher type 'Sales\\Export' is not in the company.",
  # 60 more: backslashes, 'tally of', a possessive and Tally, web addresses, e-mails, paths
  "A\\B testing of the bill format", "Shares 50\\50 between partners", "The ratio 3\\4 is applied", "Rate 18\\% applied", "Stock Item 'Pipe 2\\3 inch' missing",
  "Godown 'Main\\Store' not found", "Cost centre 'Delhi\\North' is closed", "Group 'Assets\\Current' missing", "Ledger 'Rent\\Office' created", "Unit 'Nos\\Box' not defined",
  "Folder D:\\Accounts\\2026\\Bills read", "Saved to E:\\Backup\\Tally\\Data", "Read C:\\TallyPrime\\Data\\10000", "Copy at \\\\ fileshare later", "Path C:\\Program Files\\TallyPrime\\tally.exe",
  "Export to C:\\Users\\Public\\Documents\\x.xml", "Open C:\\Users\\Default User\\AppData", "A tally of the stock shows 40 units", "The tally of receipts is 12", "Keep a tally of the cheques",
  "Tally of accounts done by the clerk", "Tally of March closed", "tally of bills matched", "Ravi's Tally Prime licence renewed", "Sharma's Tally training on Monday",
  "Paid for Anil's Tally course", "Mehta's Tally Services invoice", "Bill of Gupta's Tally Point", "Taken by Kumar's Tally team", "Used by Arora's Tally desk for sales",
  "Visit https://tallysolutions.com/Users/guide", "See http://example.org/Users/ravi/x for help", "Docs at https://example.com/path/Users/Admin/", "https://a.b/Users/x/y?z=1", "Link: www.example.com/Users/z/",
  "Mail ravi@example.com about it", "Write to accounts@firm.in", "Send to zeeshan.k@company.co.in today", "CC sharma@gst.gov.in", "Reply to r_sharma@mail.com",
  "Invoice 2026\\27\\001 posted", "Ref TDS\\194C\\2026", "PAN AAAPZ1234C\\01", "Cheque 000123\\A cleared", "Batch B\\12 received",
  "Narration: being amount paid to Ravi\\Kumar", "Narration: transfer HDFC\\SBI", "Narration: R\\O charges", "Narration: tally of petty cash", "Narration: per Mohan's Tally sheet",
  "Port 9000 is used by Tally Solutions' licence server note", "The FinCom Bridge of the firm on this computer is new", "used by the clients' Tally users", "Tally of the day: 45 entries", "Rohit Sharma paid Rs 500."]
# the bridge's and the cloud's real sentences (bridge-go: owntally2511.go:54/62/507, ports.go:339/381/383, owntally253.go:50,
# anyport.go:269/306, ports.go:639, userfile.go:108, server.go:224, the start line; migration 196's raw error held_why)
R4_TPL = ["Your TallyPrime's port 9000 is used by {u}'s Tally: set your own port 9039 in F1 \u2192 Settings \u2192 Connectivity, press Ctrl+A to save, then reopen TallyPrime.",
  "Your TallyPrime's port 9000 is used by {u}'s Tally", "Your TallyPrime is running but cannot accept connections: port 9000 is already taken by {u}'s Tally.",
  "Your TallyPrime is running but cannot accept connections: port 9000 is already taken by the TallyPrime of {u}. Only one program can use a port, so each user needs a different one.",
  "Port 9000 is taken by another program (notepad.exe, {u}), so your TallyPrime cannot use it.", "No answer on 9000. TallyPrime is running for: {u} (port 9000); session 2 (port 9001).",
  "Tally of {u}", "Port 9005 is the TallyPrime of {u}, another Windows user on this computer. FinCom Bridge uses only your own TallyPrime (qxme): open TallyPrime in your own login and use its port.",
  "Windows did not say whose TallyPrime listens on port 9005, and the FinCom Bridge of {u} on this computer already uses it; nothing was asked there.",
  "owner unknown; the FinCom Bridge of {u} on this computer uses this Tally", "FinCom Bridge cannot reach Tally on port 9005 ({u}'s Tally is on it)",
  "Tally\u2019s port 9000 is used by {u}\u2019s Tally", "Could not be brought in (error): open C:\\Users\\{u}\\TallyPrime\\data: access denied",
  "Could not be brought in (error): open \\\\{h}\\TallyData\\x.900", "Could not be brought in (error): C:\\ProgramData\\FinCom\\state\\{u}\\keys missing",
  "Could not be brought in (error): {h}\\{u} has no rights", "Could not be brought in (error): {h}\\{u}.", "Recorder: FinComRec-{u}.log is named for {u} but another Windows user owns it: not read",
  "Recorder: TEST TRADERS: lines of another Windows user ({u}) are not read by this bridge", "Refused a request from a program of another Windows user (/post): {u}",
  "FinCom Bridge 2.5.22 (Go) started on 127.0.0.1:9005: main; working for {u}, Windows session 2; runs just for this user"]
R4_LOGINS = ["Rohit Sharma", "rohit.sharma", "ROHIT-S", "r_sharma", "\u0930\u094b\u0939\u093f\u0924"]
def round4(p):
    print("\n==== round 4: the scrub only on the bridge's and the cloud's words; every display path leaves ordinary text byte for byte")
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000)
    E = lambda js, *a: pg.evaluate(js, *a)
    E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(600)
    ks = []
    me = T.dev(1, "QX-PC1", "QX-PC1\\qxme"); me["created_at"] = "2026-01-01T00:00:00Z"; ks.append(me)
    for i, L in enumerate(R4_LOGINS):
        u = ("QXDOM\\" if L == "r_sharma" else "QX-PC1\\") + L
        d = T.dev(2 + i, "QX-PC1", u); d["created_at"] = "2026-02-0%dT00:00:00Z" % (1 + i); ks.append(d)
    z = T.dev(7, "ACCOUNTS", "ACCOUNTS\\zeeshan"); z["created_at"] = "2026-03-01T00:00:00Z"; ks.append(z)
    z2 = T.dev(8, "ACCOUNTS", "ACCOUNTS\\meena"); z2["created_at"] = "2026-03-02T00:00:00Z"; ks.append(z2)
    q9 = T.dev(9, "PC9", "PC9\\qxnine"); q9["created_at"] = "2026-04-01T00:00:00Z"; ks.append(q9)
    E(T.SETUP, [ks, [], [], "owner", ["ZZ Co"], False, {}])
    E("() => { TCloud.pane.devices = window.__devs; TLight.st.all = window.__devs; TLight.st.devs = window.__devs; Bridge.st.user = 'QX-PC1\\\\qxme'; TCloud.localRow = () => ({device: {id: window.__devs[0].id}}); PcName.memo = {k: null}; }")
    E("() => { window.loadPcs && loadPcs(); navHome('tally'); }")
    try: pg.wait_for_function("typeof FCTell === 'object' && typeof FCPcs === 'object'", timeout=20000)
    except Exception: pass
    E("() => { PcName.memo = {k: null}; }")
    # (1) every display path: the source's scrub (held lines, job messages, tell rows, the bell), a toast, a <Msg>
    got = E("(xs) => xs.map(x => pcScrub(x))", R4_ORD)
    bad = [(a, b) for a, b in zip(R4_ORD, got) if a != b]
    ok(not bad, "%d ordinary sentences through the source scrub (held line, job message, bell) byte for byte%s" % (len(R4_ORD), "" if not bad else ": " + json.dumps(bad[:8], ensure_ascii=False)))
    held = E("(xs) => xs.map(x => AlertHub.oneWhy([{held_why: x}]))", R4_ORD)
    bad = [(a, b) for a, b in zip(R4_ORD, held) if a.strip() != b]
    ok(not bad, "the same as a held line's reason (AlertHub.oneWhy) byte for byte%s" % ("" if not bad else ": " + json.dumps(bad[:6], ensure_ascii=False)))
    tell = E("(xs) => xs.map(x => FCTell.pcTell({code: 'zz_new', words: x}))", R4_ORD)
    bad = [(a, b) for a, b in zip(R4_ORD, tell) if a != b]
    ok(not bad, "the same as a tell line (pcTell, a code not known) byte for byte%s" % ("" if not bad else ": " + json.dumps(bad[:6], ensure_ascii=False)))
    shown = []
    for t in R4_ORD:
        E("(t) => toast(t)", t); shown.append(E("() => { const t = document.getElementById('toast'); return t && t.firstChild ? t.firstChild.textContent : ''; }"))
    bad = [(a, b) for a, b in zip(R4_ORD, shown) if a not in b and E("(t) => { const p = plainMessage(t); return p ? p.text : t; }", a) not in b]
    ok(not bad, "the same in a toast, byte for byte%s" % ("" if not bad else ": " + json.dumps(bad[:6], ensure_ascii=False)))
    E("() => { S.view = 'home'; S.coId = null; S.tallyTab = 'activity'; navHome('tally'); }"); pg.wait_for_timeout(1500)
    msgs = []
    for t in R4_ORD:
        E("(t) => { Rec.act = Object.assign({}, Rec.act || {}, {err: t, rows: (Rec.act && Rec.act.rows) || [], at: Date.now()}); render(); }", t); pg.wait_for_timeout(60)
        msgs.append(E("""() => { const e = document.querySelector('[data-sync-activity] > p.bk-warn'); if (!e) return null; let s = ''; e.childNodes.forEach(n => { if (!(n.nodeType === 1 && n.tagName === 'DETAILS')) s += n.textContent; }); return s.trim(); }"""))
    exp = E("(xs) => xs.map(t => { const p = plainMessage(t); return (p ? p.text : t).trim(); })", R4_ORD)
    bad = [(a, b, c) for a, b, c in zip(R4_ORD, msgs, exp) if b is not None and b != c]
    ok(msgs.count(None) < len(msgs) and not bad, "the same in a <Msg> (Sync activity's error line), byte for byte%s" % ("" if not bad else ": " + json.dumps(bad[:5], ensure_ascii=False)))
    E("() => { Rec.act = Object.assign({}, Rec.act || {}, {err: ''}); render(); }")
    # (2) every real sentence with a login that has a space, a dot, a hyphen, an underscore, Devanagari: neither the login nor the computer left
    leaks = []
    for L in R4_LOGINS:
        for tpl in R4_TPL:
            src = tpl.replace("{u}", L).replace("{h}", "QX-PC1")
            out = E("(t) => pcScrub(t)", src)
            if L.lower() in out.lower() or "qx-pc1" in out.lower(): leaks.append((src, out))
    ok(not leaks, "%d real sentences x %d logins: neither the login nor the computer's name left%s" % (len(R4_TPL), len(R4_LOGINS), "" if not leaks else " (%d): " % len(leaks) + json.dumps(leaks[:5], ensure_ascii=False)))
    ex = E("(t) => pcScrub(t)", "Could not be brought in (error): open C:\\Users\\Rohit Sharma\\TallyPrime\\data: access denied")
    ok(ex == "Could not be brought in (error): open a file in another Windows login\u2019s folder: access denied", "a profile path with a space: said in fixed words, Windows' own words kept: %s" % ex)
    ex = E("(t) => pcScrub(t)", "Could not be brought in (error): QX-PC1\\Rohit Sharma has no rights.")
    ok(ex == "Could not be brought in (error): an error that names another computer or Windows login.", "a full login with a space in a raw error: the error said in fixed words: %s" % ex)
    ex = E("(t) => pcScrub(t)", "Your TallyPrime is running but cannot accept connections: port 9000 is already taken by Rohit Sharma's Tally.")
    ok(ex.endswith("taken by another login's Tally."), "the bridge's port sentence: the whole holder, its apostrophe kept: %s" % ex)
    # (server.go:224's tail is ownuser.go's words, said in fixed words: the table, fix round 3)
    ex = E("(t) => pcScrub(t)", "Refused a request from a program of another Windows user (/post): Rohit Sharma")
    ok(ex == "Refused a request from a program of another Windows user (/post)", "server.go's refusal: the path kept, the login gone (%s)" % ex)
    ex = E("(t) => pcScrub(t)", "port 9000 is already taken by ROHIT-S\u2019S TALLY.")
    ok(ex == "port 9000 is already taken by another login\u2019s TALLY.", "the port sentence in capitals (%s)" % ex)
    ex = E("(t) => pcScrub(t)", "Paid QX-PC1\\qxme for the bill")
    ok(ex == "FinCom Bridge reported a problem that names another computer or Windows login.", "a bridge's words with this person's own full login (it names the computer): the one fixed sentence (%s)" % ex)
    # (3) the bridge's words where they enter the page: an error thrown by Bridge.call, its answers' sentences
    E("""() => { window.__f0 = window.fetch; Bridge.ensureProven = async () => true; window.fetch = async (u, o) => /\\/ports\\/use|\\/diagnose/.test(String(u))
        ? new Response(JSON.stringify(/diagnose/.test(String(u)) ? {ok: true, findings: [{level: 'bad', say: 'Your TallyPrime is running but cannot accept connections: port 9000 is already taken by the TallyPrime of Rohit Sharma. Only one program can use a port, so each user needs a different one.', fix: 'Port 9001 is taken by another program (notepad.exe, ROHIT-S), so your TallyPrime cannot use it.'}], tallies: [{user: 'QX-PC1\\\\Rohit Sharma', ports: [9000]}]} : {ok: false, error: 'Port 9001 is the TallyPrime of rohit.sharma, another Windows user on this computer. FinCom Bridge uses only your own TallyPrime (qxme): open TallyPrime in your own login and use its port.'}), {status: 200, headers: {'Content-Type': 'application/json'}})
        : window.__f0(u, o); }""")
    bw = E("""async () => { const o = {}; try { await Bridge.call('/ports/use', {port: 9001}); } catch (e) { o.err = e.message; } try { const d = await Bridge.call('/diagnose', null); o.say = d.findings[0].say; o.fix = d.findings[0].fix; o.user = d.tallies[0].user; } catch (e) { o.derr = String(e && e.message); } window.fetch = window.__f0; return o; }""")
    ok(bool(bw.get("err")) and not re.search("rohit|qx-pc1", (bw.get("err") or "") + (bw.get("say") or "") + (bw.get("fix") or ""), re.I) and bw.get("user") == "QX-PC1\\Rohit Sharma",
       "the bridge's error and its finding's words lose the login where they enter (Bridge.call); its support table keeps it: %s" % json.dumps(bw, ensure_ascii=False)[:400])
    # (4) the computers' beats as read: their sentences lose the logins (the cloud's reader)
    bt = E("""() => { const d = JSON.parse(JSON.stringify(window.__devs[1])); d.info.beat.tallyWhy = 'Tally of rohit.sharma'; d.info.beat.ports = [{port: 9000, error: 'Tally of Rohit Sharma'}]; d.info.beat.tallyRetry = {words: 'Port 9000 is the TallyPrime of ROHIT-S, another Windows user on this computer.'};
        const r = [].concat(TCloud.seeDevs ? TCloud.seeDevs([d]) : [d])[0] || d; return JSON.stringify([r.info.beat.tallyWhy, r.info.beat.ports[0].error, r.info.beat.tallyRetry.words, r.info.user]); }""")
    ok(not re.search("rohit", json.loads(bt)[0] + json.loads(bt)[1] + json.loads(bt)[2], re.I) and "Rohit" in json.loads(bt)[3], "a beat's sentences as read (TCloud.seeDevs): no login, its own fields kept: %s" % bt)
    # (5) the labels: a computer of the same name as this one, not proven here, is never 'This computer'
    E("""() => { const d = JSON.parse(JSON.stringify(window.__devs[8])); d.id = 'd0000000-0000-4000-8000-0000000000c1'; d.name = 'QX-PC1'; d.info.computer = 'QX-PC1'; d.info.beat.computer = 'QX-PC1'; d.info.user = 'QX-PC1\\\\qxdelta';
        d.info.bridges = {'go-c1': Object.assign({}, Object.values(d.info.bridges)[0], {computer: 'QX-PC1', user: 'QX-PC1\\\\qxdelta'})}; d.main_bridge = 'go-c1'; d.created_at = '2026-11-01T00:00:00Z';
        window.__devs = window.__devs.concat([d]); TCloud.pane.devices = window.__devs; TLight.st.all = window.__devs; TLight.st.devs = window.__devs; PcName.memo = {k: null}; }""")
    lb = E("() => window.__devs.map(d => tallyPcLabel(d))")
    # (check round 1 of this run, finding 5: a key of this computer's Windows name whose bridge does not answer here may be
    # another machine, a clone: never "this computer" without proof; with its bridge answering here it is)
    lb2 = E("() => { const L = FCOwn.LOCALB.list; FCOwn.LOCALB.list = [{bridgeId: 'go-c1'}]; PcName.memo = {k: null}; const r = tallyPcLabel(window.__devs[window.__devs.length - 1]); FCOwn.LOCALB.list = L; PcName.memo = {k: null}; return r; }")
    ok(lb[0] == "this computer" and lb[-1] != "this computer" and lb2 == "this computer", "the key this browser is paired with is 'this computer'; a key of the same name is only with proof (%s / %s / proven: %s)" % (lb[0], lb[-1], lb2))
    # (6) a number never moves: a computer renamed in Windows keeps its keys together on its number; a key before its first beat takes no number
    L0 = E("() => { PcName.memo = {k: null}; return window.__devs.map(d => tallyPcLabel(d)); }")
    E("() => { const d = window.__devs[7]; d.info.computer = 'FRONTDESK'; d.info.beat.computer = 'FRONTDESK'; Object.values(d.info.bridges).forEach(b => b.computer = 'FRONTDESK'); window.__devs = window.__devs.slice(); TCloud.pane.devices = window.__devs; TLight.st.all = window.__devs; TLight.st.devs = window.__devs; }")
    L1 = E("() => { PcName.memo = {k: null}; return window.__devs.map(d => tallyPcLabel(d)); }")
    ok(L0 == L1, "a computer renamed in Windows (one of its keys' beats says the new name): every label as before (%s -> %s)" % (L0, L1))
    E("() => { const d = JSON.parse(JSON.stringify(window.__devs[9])); d.id = 'd0000000-0000-4000-8000-0000000000c2'; d.created_at = '2026-01-15T00:00:00Z'; d.name = 'New computer'; d.info = {}; d.main_bridge = null; window.__devs = window.__devs.concat([d]); TCloud.pane.devices = window.__devs; TLight.st.all = window.__devs; TLight.st.devs = window.__devs; }")
    # (and one made before its first beat that carries a bridge id of a computer already numbered: it joins it, moving no one)
    E("() => { const d = JSON.parse(JSON.stringify(window.__devs[8])); d.id = 'd0000000-0000-4000-8000-0000000000c3'; d.created_at = '2026-01-16T00:00:00Z'; d.name = 'New computer'; d.info = {}; window.__devs = window.__devs.concat([d]); TCloud.pane.devices = window.__devs; TLight.st.all = window.__devs; TLight.st.devs = window.__devs; }")
    L2 = E("() => { PcName.memo = {k: null}; return window.__devs.slice(0, -1).map(d => tallyPcLabel(d)); }")
    ok(L2[:-1] == L1, "a key made before its first beat: the others keep their numbers (%s -> %s; it: %s)" % (L1, L2[:-1], L2[-1]))
    # (7) a refused bridge id whose owning key is another login of this computer: said so, never 'another computer'
    # (check round 1 of this run, finding 5: that login's bridge answers on this machine, the proof it is this computer)
    rf = E("() => { if (window.FCOwn && FCOwn.LOCALB) FCOwn.LOCALB.list = [{bridgeId: 'go-1'}, {bridgeId: 'go-3'}]; PcName.memo = {k: null}; return pcRefused('go-3', window.__devs[2].id); }")
    ok("on this computer" in rf and "Windows login" in rf and "another computer" not in rf, "a refused bridge id owned by another login of this computer: %s" % rf)
    E("""() => { S.account = Object.assign(S.account || {}, {me: Object.assign((S.account || {}).me || {}, {role: 'owner'})}); const tp = TCloud.pane; tp.bridgeAlertsAt = Date.now();
        tp.bridgeAlerts = [{id: 'al-9', bridge_id: 'go-3', device_id: window.__devs[0].id, owner_device_id: window.__devs[2].id, tried_computer: 'QX-PC1', tried_user: 'QX-PC1\\\\qxme', words: 'x', at: new Date().toISOString(), last_at: new Date().toISOString(), read_at: null}]; }""")
    hd = E("() => (AlertHub.all().find(x => x.key === 'bridgeid:al-9') || {}).text || ''")
    ok(bool(hd) and "another computer" not in hd and not re.search("qx-pc1|qxme", hd, re.I), "the bell's line for it agrees (another login on this computer): %s" % hd)
    # (8) an older cloud without owner_device_id: the refused-bridge alerts are still read
    al = E("""async () => { const a0 = Cloud.api; Cloud.api = async (p) => { if (/^tally_bridge_alerts/.test(p)) { if (/owner_device_id/.test(p)) throw {message: 'column tally_bridge_alerts.owner_device_id does not exist', code: '42703'}; return [{id: 'al-1', bridge_id: 'go-2', device_id: 'x', tried_user: '', words: 'w', at: '2026-12-01T00:00:00Z', read_at: null}]; } return a0(p); };
        try { await TCloud.loadBridgeAlerts(); } finally { Cloud.api = a0; } return (TCloud.pane.bridgeAlerts || []).length; }""")
    ok(al == 1, "an older cloud without owner_device_id: the refused-bridge alerts are read without it (%s)" % al)
    # (9) a label a sentence-maker put in a sentence is a link too (a tell line's "Computer K7R"); a company's words that only
    # look like a label never are (the seventh review, finding 16)
    E("() => { S.view = 'home'; S.coId = null; S.tallyTab = 'computers'; S.tallyMore = {}; navHome('tally'); }"); pg.wait_for_timeout(1200)
    wr = E("""() => { const P = window.FCPcText; if (!P || !window.FCTell) return null; const t = FCTell.pcTell({device: window.__devs[8].id, computer: 'PC9', code: 'tally_closed', words: 'Open Tally on PC9.'}), lb = tallyPcLabel(window.__devs[8]);
      const one = (x) => { const div = document.createElement('div'); document.body.appendChild(div); P.into(div, x); const r = [div.querySelectorAll('[data-pc-label]').length, div.textContent]; div.remove(); return r; };
      return [one(t), t, one(lb + ' Traders: books read'), lb + ' Traders: books read']; }""")
    ok(wr is not None and wr[0] == [1, wr[1]] and wr[1].startswith("Open Tally on Computer ") and wr[2] == [0, wr[3]], "a label a sentence-maker put in is a link, the words unchanged; a company named like a label is not: %s" % wr)
    br.close()

# ======================= check round 1 of the fixed branch (fix round 2): the scrub never changes Tally's words or a ledger
# whose name only starts with a login; the bridge's lease sentence and its bounded holders never keep a name; one label for
# one computer in the map and the box
R5_KEEP = ["Could not post: Ledger 'ACCOUNTS\\Rajkumar Traders' does not exist", "Tally refused: Ledger 'Tally\\Rental Income' does not exist",
  "Could not post: party 'Accounts\\Rajesh & Sons' does not exist", "party 'Accounts\\Rajesh & Sons' not found", "OFFICE\\Ravindra Kumar", "Tally\\Rental income",
  "TS-01\\Rohit.Sharma.HUF", "TS-01\\rohit.sharma-HUF ledger", "Tally's reply: created 0 of 1, errors 1: Ledger 'ACCOUNTS\\raj' does not exist!",
  "Tally refused: Ledger ACCOUNTS\\raj does not exist", "Tally of Raj Enterprises did not answer", "Tally of Ravi Traders", "Tally of Rent payments",
  "Tally of Rohit Sharma HUF", "Tally of India", "Tally refused: the voucher is named for Raj but dated April", "Tally refused: the ledger is named for Ravi but the party differs",
  "FinComRec-2026-12-04.log", "see /users/guide for help (Tally)", "path /Users/123/profile", "(/users/list)", "open /Users/ravi/Documents/bank.xlsx"]
R5_WHYS = ["Could not post: Ledger 'ACCOUNTS\\Rajkumar Traders' does not exist", "Tally refused: Ledger 'Tally\\Rental Income' does not exist",
  "party 'Accounts\\Rajesh & Sons' not found", "Tally of Raj Enterprises did not answer", "Tally refused: the voucher is named for Raj but dated April", "see /users/guide for help (Tally)"]
R5_LEASE = ["Waiting: another FinCom Bridge (QX-PC1 go-7f3a2b, until 2026-12-04T10:00:00Z) is posting to TEST TRADERS now — this one follows after it, by itself",
  "Waiting: another FinCom Bridge (ACCOUNTS go-4) is reading TEST TRADERS; it gives way to this posting at its next request — this one follows by itself",
  "Waiting: another FinCom Bridge (qxpc2 go-3, until 2026-12-04T10:00:00Z) is posting to or reading TEST TRADERS now — this one follows by itself"]
R5_HOLD = ["owner unknown; the FinCom Bridge of QX-PC1\\Rohit Kumar on this computer uses this Tally", "owner unknown; the FinCom Bridge of Rohit Kumar on this computer uses this Tally",
  "Windows did not say whose TallyPrime listens on port 9000, and the FinCom Bridge of Rohit Kumar on this computer already uses it; nothing was asked there.",
  "owner unknown; the FinCom Bridge of रोहित कुमार on this computer uses this Tally"]
def round5(p):
    print("\n==== check round 1: Tally's words and ledgers kept; the lease's and the bounded holders' names gone; one label a computer")
    SA = open(os.path.join(HERE, "run_sync_activity.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    D = ["d0000000-0000-4000-8000-00000000005%d" % i for i in (1, 2, 3, 4)]
    def dv(i, comp, user, created):
        b = {"at": "ago:0.3", "version": "2.5.22", "computer": comp, "user": user, "mode": "main", "runMode": "user", "tally": True, "tallyState": "open", "open": ["ZZ TEST"]}
        bt = {"at": "ago:0.3", "every": 30, "tally": True, "tallyState": "open", "open": ["ZZ TEST"], "paused": False, "computer": comp, "windowsUser": user}
        return {"id": i, "name": comp + " · " + user.split("\\")[-1], "revoked": False, "last_seen": "ago:0.3", "version": "2.5.22", "main_bridge": "go-" + i[-1],
                "info": {"computer": comp, "user": user, "beat": bt, "bridges": {"go-" + i[-1]: b}}, "created_at": created}
    devs = [dv(D[0], "ACCOUNTS", "ACCOUNTS\\anshul", "2026-01-01T00:00:00Z"), dv(D[1], "ACCOUNTS", "ACCOUNTS\\raj", "2026-02-01T00:00:00Z"),
            dv(D[2], "Tally", "Tally\\Rent", "2026-03-01T00:00:00Z"), dv(D[3], "TS-01", "TS-01\\rohit.sharma", "2026-04-01T00:00:00Z")]
    lines = [{"id": 500 + k, "client_id": "CID", "book_id": "b1", "device_id": D[1], "pc": "ACCOUNTS", "company": "ZZ TEST", "line_id": "L%d" % k, "event": "created", "object_guid": "g-5%d" % k,
              "alter_id": 900 + k, "vch_type": "Sales", "vch_no": str(k), "vch_date": "2026-11-03", "saved_at": "ago:10", "received_at": "ago:10", "applied_at": None, "state": "held", "held_why": w, "ledgers": []}
             for k, w in enumerate(R5_WHYS)]
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1500, "height": 1000}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000)
    E = lambda js, *a: pg.evaluate(js, *a)
    E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(600)
    E(SA, ["owner", devs, lines, ""]); pg.wait_for_timeout(300)
    E("(id) => { Bridge.st.user = 'ACCOUNTS\\\\anshul'; TCloud.localRow = () => ({device: {id}}); PcName.memo = {k: null}; }", D[0])
    E("() => navHome('tally')"); pg.wait_for_timeout(1500)
    try: pg.wait_for_function("typeof FCTell === 'object' && typeof FCPcs === 'object'", timeout=20000)
    except Exception: pass
    E("() => { PcName.memo = {k: null}; }")
    # (1)-(4) every path a held line, a job's message, a tell row, a bridge's answer or a box takes: byte for byte
    paths = {"pcScrub": "(xs) => xs.map(x => pcScrub(x))", "a held line (AlertHub.oneWhy)": "(xs) => xs.map(x => AlertHub.oneWhy([{held_why: x}]))",
             "a tell row (pcTell)": "(xs) => xs.map(x => FCTell.pcTell({code: 'zz_new', words: x}))", "a bridge's answer (PcName.deep)": "(xs) => xs.map(x => PcName.deep({message: x, error: x, note: x}).note)",
             "the connect steps (FCPcs.scrubAll)": "(xs) => xs.map(x => FCPcs.scrubAll(x))"}
    for nm, js in paths.items():
        got = E(js, R5_KEEP)
        bad = [(a, b) for a, b in zip(R5_KEEP, got) if (a.strip() if "held" in nm else a) != b]
        ok(not bad, "%d ledgers, Tally's words and ordinary text with the firm's computers and logins in them, through %s: byte for byte%s" % (len(R5_KEEP), nm, "" if not bad else ": " + json.dumps(bad[:6], ensure_ascii=False)))
    E("() => { S.tallyTab = 'activity'; render(); }"); pg.wait_for_timeout(2000)
    body = E("() => document.querySelector('#app').textContent")
    miss = [w for w in R5_WHYS if w not in body]
    ok(not miss and "another login" not in body, "Sync activity (Needs you and the table) shows every held reason as written%s" % ("" if not miss else ": missing " + json.dumps(miss, ensure_ascii=False)))
    # (1) the bridge's answers to a posting: Tally's words kept whole (a login inside them too); the lease's holder out
    E("""() => { window.__f0 = window.fetch; Bridge.ensureProven = async () => true; Bridge.st.url = Bridge.st.url || 'http://127.0.0.1:9101';
      window.fetch = async (u, o) => /\\/jobs|\\/post/.test(String(u)) ? new Response(JSON.stringify(/\\/jobs/.test(String(u)) ? {ok: true, jobs: [
          {id: 'j1', status: 'failed', company: 'ZZ TEST', message: "Tally's reply: created 0 of 1, errors 1: Ledger ACCOUNTS\\\\raj does not exist!", items: [{message: "Could not post: Ledger ACCOUNTS\\\\raj Traders does not exist"}]},
          {id: 'j2', status: 'waiting', company: 'ZZ TEST', message: 'Waiting: another FinCom Bridge (TS-01 go-4) is posting to ZZ TEST now'}]}
        : {ok: false, error: "Tally refused: Ledger 'Tally\\\\Rent' does not exist"}), {status: 200, headers: {'Content-Type': 'application/json'}}) : window.__f0(u, o); }""")
    bj = E("""async () => { const o = {}; try { const j = await Bridge.call('/jobs?id=j1', null, 5000); o.m1 = j.jobs[0].message; o.i1 = j.jobs[0].items[0].message; o.m2 = j.jobs[1].message; } catch (e) { o.err = String(e && e.message); }
      try { await Bridge.call('/post', {x: 1}, 5000); } catch (e) { o.perr = e.message; } window.fetch = window.__f0; return o; }""")
    ok(bj.get("m1") == "Tally's reply: created 0 of 1, errors 1: Ledger ACCOUNTS\\raj does not exist!" and bj.get("i1") == "Could not post: Ledger ACCOUNTS\\raj Traders does not exist"
       and bj.get("perr") == "Tally refused: Ledger 'Tally\\Rent' does not exist" and not re.search("TS-01|go-4", bj.get("m2") or "x go-4"),
       "Bridge.call: a posting's answer and error keep Tally's words; the lease's holder is gone: %s" % json.dumps(bj, ensure_ascii=False))
    # (5)(6) the lease sentence and the bounded holders (a login with a space and no key, non-Latin): no name
    lo = E("(xs) => xs.map(x => pcScrub(x))", R5_LEASE + R5_HOLD)
    bad = [x for x in lo if re.search("QX-PC1|ACCOUNTS|qxpc2|go-7f|go-4|go-3|Rohit|रोहित", x)]
    ok(not bad and all("another FinCom Bridge" in x for x in lo[:3]) and all("the FinCom Bridge of another login on this computer" in x for x in lo[3:]), "the bridge's lease sentences (jobs.go) and its bounded holders (ports.go:639, anyport.go:306): no name%s" % ("" if not bad else ": " + json.dumps(bad, ensure_ascii=False)))
    # (10) one computer, two labels (this browser's key proven here; another login's key on the same server not): the map and the box agree
    # (check round 1 of this run, finding 5: "this computer" only with proof; here raj's bridge answers on this machine too)
    E("""async (id) => { if (window.FCOwn && FCOwn.LOCALB) FCOwn.LOCALB.list = [{bridgeId: 'go-1'}, {bridgeId: 'go-2'}]; PcName.memo = {k: null}; const P = await loadPcs(); window.__P = P; }""", D[0])
    mp = E("() => __P.pcMap().map(x => x.word + ' = ' + x.pcs[0] + ' [' + x.users.map(u => u.as).join(', ') + ']' + (x.note ? ' *' : ''))")
    who = E("""(ids) => ids.map((id) => { const b = document.createElement('button'); b.setAttribute('data-pc-label', id); document.body.appendChild(b); __P.pcWho(b); const x = document.getElementById('pcWho'); const t = x ? x.innerText.replace(/\\s+/g, ' ') : ''; if (x) x.remove(); b.remove(); return [tallyPcLabel({id}), t]; })""", D[:2])
    # (fix round 3: one machine one label: the other login's key on this server is "this computer" too, one row, one box)
    acc = [x for x in mp if x.split(" = ")[1].startswith("ACCOUNTS")]
    ok(len(acc) == 1 and acc[0].startswith("This computer = ACCOUNTS") and "Windows login" in acc[0] and "your login" in acc[0] and not acc[0].endswith("*")
       and who[0][0] == "this computer" and who[1][0] == "this computer" and who[0][1].startswith("This computer is ACCOUNTS") and who[1][1].replace(" (this key)", "") == who[0][1].replace(" (this key)", "")
       and "ACCOUNTS\\anshul (this key)" in who[0][1] and "ACCOUNTS\\raj (this key)" in who[1][1],
       "one server, this browser's key and another login's: one label, one row in the map, the same box (%s | %s)" % (mp, who))
    br.close()

# ======================= check round 1 of this run (fix round 2): the cloud's ledger templates in held reasons kept whole in
# the real page; a posting's and /import's words kept; the person's own profile folder kept; whose key each row of a shared
# server is (the Computers table, the Remove box, its "Which computer is this?"); a clone is not "this computer"
R6_HELD = ["Tally\\Accounts receivable: that name is another ledger's in FinCom; the name stays", "no live ledger Tally\\Accounts with that Tally GUID",
  "TDS\\TCS Payable: that name is another ledger's in FinCom; the name stays", "Could not be brought in (error): OFFICE\\ravi has no rights"]
def round6(p):
    print("\n==== check round 1 (this run): held reasons and postings keep ledgers; own folder kept; whose key; clones")
    SA = open(os.path.join(HERE, "run_sync_activity.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    D = ["d0000000-0000-4000-8000-0000000006%02d" % i for i in range(1, 9)]
    def dv(i, comp, user, created, bid):
        b = {"at": "ago:0.3", "version": "2.5.22", "computer": comp, "user": user, "mode": "main", "runMode": "user", "tally": True, "tallyState": "open", "open": ["ZZ TEST"]}
        bt = {"at": "ago:0.3", "every": 30, "tally": True, "tallyState": "open", "open": ["ZZ TEST"], "paused": False, "computer": comp, "windowsUser": user}
        return {"id": i, "name": comp + " \u00b7 " + user.split("\\")[-1], "revoked": False, "last_seen": "ago:0.3", "version": "2.5.22", "main_bridge": bid,
                "info": {"computer": comp, "user": user, "beat": bt, "bridges": {bid: b}}, "created_at": created}
    def page(devs, lines, here, me, loc):
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1500, "height": 1000}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000)
        E = lambda js, *a: pg.evaluate(js, *a)
        E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(600)
        E(SA, ["owner", devs, lines, ""]); pg.wait_for_timeout(300)
        E("([id, me]) => { Bridge.st.user = me; TCloud.localRow = () => ({device: {id}}); PcName.memo = {k: null}; if (window.FCNewLook) FCNewLook.set(true); S.account.me.role = 'owner'; }", [here, me])
        E("() => navHome('tally')"); pg.wait_for_timeout(1500)
        try: pg.wait_for_function("typeof FCTell === 'object' && typeof FCPcs === 'object'", timeout=20000)
        except Exception: pass
        E("(loc) => { if (window.FCOwn && FCOwn.LOCALB) FCOwn.LOCALB.list = loc.map(b => ({bridgeId: b})); PcName.memo = {k: null}; }", loc)
        return br, pg, E
    # (A) finding 1: the cloud's ledger templates (migration-89:185/188) with a firm login as the ledger's name, in Sync activity
    devs = [dv(D[0], "OFFICE", "OFFICE\\anshul", "2026-01-01T00:00:00Z", "go-61"), dv(D[1], "OFFICE", "OFFICE\\ravi", "2026-02-01T00:00:00Z", "go-62"),
            dv(D[2], "Tally", "Tally\\Accounts", "2026-03-01T00:00:00Z", "go-63")]
    lines = [{"id": 600 + k, "client_id": "CID", "book_id": "b1", "device_id": D[2], "pc": "Tally", "company": "ZZ TEST", "line_id": "L6%d" % k, "event": "ledger_renamed", "object_guid": "g-6%d" % k,
              "alter_id": 900 + k, "vch_type": "", "vch_no": "", "vch_date": "2026-11-0%d" % (3 + k), "saved_at": "ago:10", "received_at": "ago:10", "applied_at": None, "state": "held", "held_why": w, "ledgers": []}
             for k, w in enumerate(R6_HELD)]
    br, pg, E = page(devs, lines, D[0], "OFFICE\\anshul", ["go-61"])
    E("() => { S.tallyTab = 'activity'; render(); }"); pg.wait_for_timeout(2000)
    body = E("() => document.querySelector('#app').textContent")
    miss = [w for w in R6_HELD[:3] if w not in body]
    ok(not miss and "no live ledger another login" not in body and "another login receivable" not in body and "OFFICE\\ravi" not in body,
       "finding 1: Sync activity shows the cloud's ledger templates with a firm login as the ledger's name as written; a raw error loses the login%s" % ("" if not miss else ": missing " + json.dumps(miss, ensure_ascii=False)))
    one = E("(xs) => xs.map(x => AlertHub.oneWhy([{held_why: x}]))", R6_HELD[:3])
    ok(one == R6_HELD[:3], "finding 1: the bell's held reason (AlertHub.oneWhy) as written: %s" % json.dumps(one, ensure_ascii=False))
    jm = E("(xs) => xs.map(x => pcScrub(x, '/jobs'))", ["OFFICE\\ravi expenses", "Could not post: Ledger Tally\\Accounts dept does not exist"])
    ok(jm == ["OFFICE\\ravi expenses", "Could not post: Ledger Tally\\Accounts dept does not exist"], "finding 1: a posting's message (the Post page's pcScrub(job.message, '/jobs')) as written: %s" % jm)
    E("""() => { window.__f0 = window.fetch; Bridge.ensureProven = async () => true; Bridge.st.url = Bridge.st.url || 'http://127.0.0.1:9101';
      window.fetch = async (u, o) => /\\/import|\\/keep/.test(String(u)) ? new Response(JSON.stringify(/import/.test(String(u)) ? {ok: true, results: [{ok: false, message: 'Could not post: Ledger OFFICE\\\\ravi expenses does not exist'}, {ok: false, message: 'OFFICE\\\\ravi expenses'}]}
        : {ok: false, error: 'open C:\\\\Users\\\\anshul.OFFICE\\\\Downloads\\\\bank.xlsx: The process cannot access the file'}), {status: 200, headers: {'Content-Type': 'application/json'}}) : window.__f0(u, o); }""")
    bj = E("""async () => { const o = {}; try { const j = await Bridge.call('/import', {x: 1}, 5000); o.r = j.results.map(r => r.message); } catch (e) { o.err = String(e && e.message); }
      try { await Bridge.call('/keep', {x: 1}, 5000); } catch (e) { o.keep = e.message; } window.fetch = window.__f0; return o; }""")
    ok(bj.get("r") == ["Could not post: Ledger OFFICE\\ravi expenses does not exist", "OFFICE\\ravi expenses"], "finding 1: a pre-1.12 bridge's /import answer (Bridge.call): Tally's per-voucher words kept: %s" % json.dumps(bj, ensure_ascii=False))
    ok(bj.get("keep") == "open C:\\Users\\anshul.OFFICE\\Downloads\\bank.xlsx: The process cannot access the file", "finding 2: a bridge's file error in the person's own profile folder (anshul.OFFICE): the path kept: %s" % bj.get("keep"))
    br.close()
    # (B) finding 6: a shared server SRV with three logins' keys (ravi = this browser, priya, meena; their bridges answer
    # here) and PC7: each row and each Remove box says whose key it is; the box marks the key's own login
    devs = [dv(D[3], "SRV", "SRV\\ravi", "2026-01-01T00:00:00Z", "go-64"), dv(D[4], "SRV", "SRV\\priya", "2026-02-01T00:00:00Z", "go-65"),
            dv(D[5], "SRV", "SRV\\meena", "2026-03-01T00:00:00Z", "go-66"), dv(D[6], "PC7", "PC7\\anil", "2026-04-01T00:00:00Z", "go-67")]
    br, pg, E = page(devs, [], D[3], "SRV\\ravi", ["go-64", "go-65", "go-66"])
    E("() => { S.tallyTab = 'settings'; render(); }"); pg.wait_for_timeout(2500)
    E("() => { PcName.memo = {k: null}; render(); }"); pg.wait_for_timeout(1200)
    rows = E("() => [...document.querySelectorAll('[data-cloud-pc]')].map(r => [r.getAttribute('data-cloud-pc'), (r.querySelector('[data-pc-label]') || r).parentElement.innerText.replace(/\\s+/g, ' ').trim()])")
    srv = [t for i, t in rows if i in D[3:6]]
    ok(len(srv) == 3 and len(set(srv)) == 3 and any("your login" in t for t in srv) and sum("Windows login" in t for t in srv) == 2 and not re.search("SRV|ravi|priya|meena", " ".join(srv)),
       "finding 6: Computers that send: each login's key of one server says whose it is (%s)" % srv)
    boxes = []
    for rid in D[3:6]:
        E("(id) => { const b = document.querySelector('[data-pc-remove=\"' + id + '\"]'); b && b.click(); }", rid); pg.wait_for_timeout(700)
        t = E("() => { const b = document.getElementById('confirmBox'); return b ? b.innerText.replace(/\\s+/g, ' ') : ''; }")
        E("() => { const b = document.querySelector('#confirmBox [data-pc-label]'); b && b.click(); }"); pg.wait_for_timeout(700)
        w = E("() => { const x = document.getElementById('pcWho'); return x ? x.innerText.replace(/\\s+/g, ' ') : ''; }")
        E("() => { const x = document.getElementById('pcWho'); x && x.remove(); const n = document.querySelector('#confirmBox [data-cbx=no]'); n && n.click(); }"); pg.wait_for_timeout(400)
        boxes.append([t.split("?")[0], w])
    tit = [b[0] for b in boxes]
    mark = [re.findall(r"= SRV\\(\w+) \(this key\)", b[1]) for b in boxes]
    ok(len(set(tit)) == 3 and all(t.startswith("Remove this computer (") for t in tit) and mark == [["ravi"], ["priya"], ["meena"]],
       "finding 6: each Remove box says whose key, and its 'Which computer is this?' marks that login (%s | %s)" % (tit, mark))
    br.close()
    # (C) finding 5: another machine with this computer's Windows name (a clone; its bridge does not answer here): not
    # "This computer", its own option
    devs = [dv(D[0], "OFFICE", "OFFICE\\ravi", "2026-01-01T00:00:00Z", "go-61"), dv(D[1], "OFFICE", "OFFICE\\meena", "2026-02-01T00:00:00Z", "go-62"),
            dv(D[2], "PC9", "PC9\\anil", "2026-03-01T00:00:00Z", "go-63")]
    br, pg, E = page(devs, [], D[0], "OFFICE\\ravi", ["go-61"])
    lb = E("(ids) => ids.map(id => [PcName.label(id), PcName.rep(id)])", D[:3])
    E("() => { S.tallyTab = 'settings'; render(); }"); pg.wait_for_timeout(2500)
    rows = E("() => [...document.querySelectorAll('[data-cloud-pc]')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())")
    ok(lb[0][0] == "this computer" and lb[1][0] != "this computer" and lb[1][1] != lb[0][1] and sum("This computer" in r for r in rows) == 1,
       "finding 5: a clone of this computer's name is not 'This computer', its own option (%s; rows %s)" % (lb, rows))
    br.close()

# ======================= the seventh review (fix round 1 of this run): the simple design. (A) labels without memory: a
# key's label is a code from its own id, the same in every browser, phone and staff login, before and after a key is
# removed and a computer renamed; one key, one label; "your login" only by the own key. (B) nothing rewritten inside free
# text: the cloud's alert sentences (the bell's ledger_drop and filed-month words) show Tally's names exactly; a held
# reason's raw error is said in fixed words without another login's folder (ravi -> ravi.sharma)
def round7(p):
    print("\n==== the seventh review: labels the same everywhere; one key one label; alert words and Tally's names as written")
    SA = open(os.path.join(HERE, "run_sync_activity.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    AL = open(os.path.join(HERE, "run_alerts.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    D = ["d0000000-0000-4000-8000-0000000007%02d" % i for i in range(1, 10)]
    def dv(i, comp, user, created, bid, revoked=False):
        b = {"at": "ago:0.3", "version": "2.5.22", "computer": comp, "user": user, "mode": "main", "runMode": "user", "tally": True, "tallyState": "open", "open": ["ZZ TEST"]}
        bt = {"at": "ago:0.3", "every": 30, "tally": True, "tallyState": "open", "open": ["ZZ TEST"], "paused": False, "computer": comp, "windowsUser": user}
        return {"id": i, "name": comp + " \u00b7 " + user.split("\\")[-1], "revoked": revoked, "last_seen": "ago:0.3", "version": "2.5.22", "main_bridge": bid,
                "info": {"computer": comp, "user": user, "beat": bt, "bridges": {bid: b}}, "created_at": created}
    def page(devs, lines, here, me, loc, role="owner", setup=None, ctx=None):
        br = p.chromium.launch(); c = br.new_context(viewport={"width": 1500, "height": 1000}); pg = c.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000)
        E = lambda js, *a: pg.evaluate(js, *a)
        E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(600)
        if setup: E(setup[0], setup[1]); pg.wait_for_timeout(1200)
        else: E(SA, [role, devs, lines, ""]); pg.wait_for_timeout(300)
        E("([id, me, role]) => { Bridge.st.user = me; TCloud.localRow = () => (id ? {device: {id}} : null); PcName.memo = {k: null}; if (window.FCNewLook) FCNewLook.set(true); S.account.me.role = role; }", [here, me, role])
        E("() => navHome('tally')"); pg.wait_for_timeout(1500)
        try: pg.wait_for_function("typeof FCTell === 'object' && typeof FCPcs === 'object'", timeout=20000)
        except Exception: pass
        E("(loc) => { if (window.FCOwn && FCOwn.LOCALB) FCOwn.LOCALB.list = loc.map(b => ({bridgeId: b, sameSession: true})); PcName.memo = {k: null}; }", loc)
        return br, pg, E
    rows_js = "() => [...document.querySelectorAll('[data-cloud-pc]')].map(r => [r.getAttribute('data-cloud-pc'), r.innerText.replace(/\\s+/g, ' ').trim()])"
    # (A) finding 5: the bell shows the cloud's ledger_drop and filed-month words exactly (Tally's ledger names untouched)
    W = {101: ("ZZ TEST: 3 ledgers marked deleted, as confirmed (ACCOUNTS\\Rent, PC\\Rent deposit, Tally\\Accounts).", {"what": "ledger_drop", "state": "confirmed", "names": ["ACCOUNTS\\Rent", "PC\\Rent deposit", "Tally\\Accounts"]}),
         102: ("ABC LTD: 2 ledgers kept (TS-01\\rohit.sharma, PC\\Rent 2026); nothing changed.", {"what": "ledger_drop", "state": "kept", "names": ["TS-01\\rohit.sharma", "PC\\Rent 2026"]})}
    ad = [dv(D[0], "OFFICE", "OFFICE\\anshul", "2026-09-01T00:00:00Z", "go-71"), dv(D[1], "PC", "PC\\Rent", "2026-09-02T00:00:00Z", "go-72"), dv(D[2], "ACCOUNTS", "ACCOUNTS\\Rent", "2026-09-03T00:00:00Z", "go-73"),
          dv(D[3], "Tally", "Tally\\Accounts", "2026-09-04T00:00:00Z", "go-74"), dv(D[4], "TS-01", "TS-01\\rohit.sharma", "2026-09-05T00:00:00Z", "go-75")]
    als = [{"id": k, "firm_id": "f-1", "client_id": "ZZ" if k == 101 else "ABC", "book_id": "b1", "device_id": None, "kind": "summary", "day": "TODAY", "words": w, "data": d, "at": "ago:%d" % (k - 100), "read_at": None, "read_by": None} for k, (w, d) in W.items()]
    br, pg, E = page(ad, [], D[0], "OFFICE\\anshul", ["go-71"], setup=(AL, ["owner", ad, als, "", ""]))
    E("(d) => { TCloud.pane.devices = d; PcName.memo = {k: null}; render(); }", ad); pg.wait_for_timeout(1200)
    hub = E("() => AlertHub.all().filter(a => /^ledgers:/.test(a.key)).map(a => a.text)")
    E("() => { const b = document.querySelector('#cobar [data-bell]'); if (b && !document.querySelector('[data-alerts-panel]')) b.click(); }"); pg.wait_for_timeout(800)
    bell = E("() => [...document.querySelectorAll('[data-alerts-panel] [data-alert-key]')].map(e => e.innerText)")
    ok(sorted(hub) == sorted(w for w, _ in W.values()) and all(any(w in b for b in bell) for w, _ in W.values()),
       "finding 5: the bell shows the cloud's ledger_drop words with Tally's ledger names exactly (%s | %s)" % (json.dumps(hub, ensure_ascii=False), json.dumps([b[:90] for b in bell], ensure_ascii=False)))
    br.close()
    # (B) finding 1: a held reason whose raw error opens another login's folder that starts with this person's login
    sd = [dv(D[0], "ACCOUNTS", "ACCOUNTS\\ravi", "2026-01-01T00:00:00Z", "go-71"), dv(D[1], "ACCOUNTS", "ACCOUNTS\\zeeshan", "2026-02-01T00:00:00Z", "go-72")]
    HW = ["Could not be brought in (error): open C:\\Users\\ravi.sharma\\TallyPrime\\data\\10000\\Company.900: Access is denied.",
          "Could not be brought in (error): open C:\\Users\\Ravi.Kumar\\TallyPrime\\data\\10000\\Company.900: Access is denied."]
    lines = [{"id": 700 + k, "client_id": "CID", "book_id": "b1", "device_id": D[1], "pc": "ACCOUNTS", "company": "ZZ TEST", "line_id": "L7%d" % k, "event": "voucher", "object_guid": "g-7%d" % k,
              "alter_id": 900 + k, "vch_type": "Sales", "vch_no": "7%d" % k, "vch_date": "2026-11-0%d" % (3 + k), "saved_at": "ago:10", "received_at": "ago:10", "applied_at": None, "state": "held", "held_why": w, "ledgers": []}
             for k, w in enumerate(HW)]
    br, pg, E = page(sd, lines, D[0], "ACCOUNTS\\ravi", ["go-71"])
    E("() => { S.tallyTab = 'activity'; render(); }"); pg.wait_for_timeout(2000)
    body = E("() => document.querySelector('#app').textContent")
    ok("ravi.sharma" not in body.lower() and "ravi.kumar" not in body.lower() and "another Windows login\u2019s folder: Access is denied" in body,
       "finding 1: Sync activity says another login's folder (ravi.sharma, Ravi.Kumar) without its name")
    br.close()
    # (C) findings 10, 12: three keys OFFICE · admin twice (two cloned machines) and PC9 · admin (this browser): no other
    # 'admin' is 'your login', the two clones read differently in the rows and their Remove boxes
    cd = [dv(D[4], "OFFICE", "OFFICE\\admin", "2026-01-01T00:00:00Z", "go-75"), dv(D[5], "OFFICE", "OFFICE\\admin", "2026-02-01T00:00:00Z", "go-76"),
          dv(D[6], "PC9", "PC9\\admin", "2026-03-01T00:00:00Z", "go-77")]
    br, pg, E = page(cd, [], D[6], "PC9\\admin", ["go-77"])
    E("() => { S.tallyTab = 'settings'; render(); }"); pg.wait_for_timeout(2500)
    E("() => { PcName.memo = {k: null}; render(); }"); pg.wait_for_timeout(1200)
    rows = dict(E(rows_js))
    tit = []
    for rid in D[4:6]:
        E("(id) => { const b = document.querySelector('[data-pc-remove=\"' + id + '\"]'); b && b.click(); }", rid); pg.wait_for_timeout(700)
        tit.append(E("() => { const b = document.getElementById('confirmBox'); return b ? b.innerText.replace(/\\s+/g, ' ').split('?')[0] : ''; }"))
        E("() => { const n = document.querySelector('#confirmBox [data-cbx=no]'); n && n.click(); }"); pg.wait_for_timeout(400)
    oa = [rows.get(D[4], ""), rows.get(D[5], "")]
    ok(all(oa) and oa[0] != oa[1] and not any("your login" in r for r in oa) and len(set(tit)) == 2 and all(tit) and not re.search("OFFICE|PC9|admin", " ".join(oa + tit)),
       "findings 10, 12: two cloned OFFICE · admin keys read differently, neither is 'your login' (%s | %s)" % (oa, tit))
    br.close()
    # (D) finding 13 and the cross-browser rule: two fresh browsers (owner) and a member of staff, none of them on these
    # computers, see the same labels; again after a key is removed and a computer renamed in Windows
    xd = [dv(D[0], "SRV", "SRV\\ravi", "2026-01-01T00:00:00Z", "go-81"), dv(D[1], "OTHER", "OTHER\\meena", "2026-02-01T00:00:00Z", "go-82"),
          dv(D[2], "SRV2", "SRV2\\priya", "2026-03-01T00:00:00Z", "go-83"), dv(D[3], "PC4", "PC4\\anil", "2026-04-01T00:00:00Z", "go-84")]
    xd2 = json.loads(json.dumps(xd)); xd2[1]["revoked"] = True; xd2[0]["info"]["computer"] = "SRV2"; xd2[0]["info"]["beat"]["computer"] = "SRV2"; xd2[0]["info"]["bridges"]["go-81"]["computer"] = "SRV2"
    ids = D[:4]; seen = {}
    for who, role, own in (("owner-1", "owner", D[7]), ("owner-2", "owner", D[8]), ("staff", "staff", D[8])):
        mine = dv(own, "ZPC" + who[-1], "ZPC\\me" + who[-1], "2026-06-01T00:00:00Z", "go-9" + who[-1])
        for k, devs in (("before", xd + [mine]), ("after", xd2 + [mine])):
            br, pg, E = page(devs, [], own, "ZPC\\me" + who[-1], ["go-9" + who[-1]], role=role)
            lb = E("(ids) => ids.map(id => PcName.label(id) + ' | ' + PcName.users(PcName.all().find(d => d.id === id)).map(u => PcName.login(id, u)).join(','))", ids)
            seen[(who, k)] = lb
            br.close()
    base = seen[("owner-1", "before")]
    same = all(v == base for v in seen.values())
    ok(same and all(re.match(r"^Computer [A-Z0-9]{3,} \| Windows login [A-Z0-9]{3,}", x) for x in base) and len(set(x.split(" | ")[0] for x in base)) == 4,
       "finding 13: two fresh browsers and a member of staff, before and after a key removed and a computer renamed: the same labels (%s)" % json.dumps({"%s/%s" % k: v for k, v in seen.items()} if not same else base, ensure_ascii=False))

# ======================= check round 1 of the re-check (fix round 2): a company named like one of the firm's full logins
# ("PC\\Rent 2026", a key "PC · Rent") is never a reason to change words: the bell's "changes waiting" notice keeps the
# bridge's words, and so does the beat as read; the cloud's tell sentences for that company as written (Tally page,
# bell). Two keys proven on this computer that hold one login read differently (a re-paired login's old and new key)
def round8(p):
    print("\n==== the re-check: a company named like a firm login keeps its words; two keys of one login on this computer apart")
    SA = open(os.path.join(HERE, "run_sync_activity.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    AL = open(os.path.join(HERE, "run_alerts.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    D = ["d0000000-0000-4000-8000-0000000008%02d" % i for i in range(1, 10)]
    def dv(i, comp, user, created, bid):
        b = {"at": "ago:0.3", "version": "2.5.22", "computer": comp, "user": user, "mode": "main", "runMode": "user", "tally": True, "tallyState": "open", "open": ["ZZ TEST"]}
        bt = {"at": "ago:0.3", "every": 30, "tally": True, "tallyState": "open", "open": ["ZZ TEST"], "paused": False, "computer": comp, "windowsUser": user}
        return {"id": i, "name": comp + " \u00b7 " + user.split("\\")[-1], "revoked": False, "last_seen": "ago:0.3", "version": "2.5.22", "main_bridge": bid,
                "info": {"computer": comp, "user": user, "beat": bt, "bridges": {bid: b}}, "created_at": created}
    def page(here, me, loc, setup):
        br = p.chromium.launch(); c = br.new_context(viewport={"width": 1500, "height": 1000}); pg = c.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2000)
        E = lambda js, *a: pg.evaluate(js, *a)
        E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(600)
        E(setup[0], setup[1]); pg.wait_for_timeout(1200)
        E("([id, me]) => { Bridge.st.user = me; TCloud.localRow = () => (id ? {device: {id}} : null); FCOwn.bridge = () => ({user: me, dev: {id}}); PcName.memo = {k: null}; if (window.FCNewLook) FCNewLook.set(true); S.account.me.role = 'owner'; }", [here, me])
        E("() => navHome('tally')"); pg.wait_for_timeout(1500)
        try: pg.wait_for_function("typeof FCTell === 'object' && typeof FCPcs === 'object'", timeout=20000)
        except Exception: pass
        E("(loc) => { if (window.FCOwn && FCOwn.LOCALB) FCOwn.LOCALB.list = loc.map(b => ({bridgeId: b, sameSession: true})); PcName.memo = {k: null}; }", loc)
        return br, pg, E
    # (A) finding 2: the own computer's "changes waiting" notice in the bell, its company named like a firm login
    for co in ("PC\\Rent 2026", "Tally\\Accounts receivable"):
        wait = "3 changes of " + co + " waiting to go to FinCom (oldest since 10:00)"
        ad = [dv(D[0], "OFFICE", "OFFICE\\anshul", "2026-09-01T00:00:00Z", "go-81"), dv(D[1], "PC", "PC\\Rent", "2026-09-02T00:00:00Z", "go-82"),
              dv(D[2], "ACCOUNTS", "ACCOUNTS\\Rent", "2026-09-03T00:00:00Z", "go-83"), dv(D[3], "Tally", "Tally\\Accounts", "2026-09-04T00:00:00Z", "go-84")]
        ad[0]["info"]["beat"]["recorderWaitWords"] = wait; ad[0]["info"]["beat"]["recorderWaitSince"] = "ago:5"
        br, pg, E = page(D[0], "OFFICE\\anshul", ["go-81"], (AL, ["owner", ad, [], "", ""]))
        E("() => { TCloud.seeDevs(window.__devs); TLight.st.devs = window.__devs; TLight.st.all = window.__devs; TCloud.pane.devices = window.__devs; PcName.memo = {k: null}; if (typeof AlertHub === 'object') AlertHub.reset(); render(); }"); pg.wait_for_timeout(1500)
        hub = E("() => AlertHub.all().filter(a => /^ownwait:/.test(a.key)).map(a => a.text)")
        kept = E("() => window.__devs[0].info.beat.recorderWaitWords")
        ok(hub == [wait + "."] and kept == wait, "finding 2: the bell's 'changes waiting' notice with %s as written, and the beat as read (%s | %s)" % (co, json.dumps(hub, ensure_ascii=False), json.dumps(kept, ensure_ascii=False)))
        br.close()
    # (B) finding 1: the cloud's tell sentences for a company named like a firm login: the Tally page's book and the bell
    co = "PC\\Rent 2026"; t = "Tally is closed. Open %s in Tally." % co
    ad = [dv(D[0], "OFFICE", "OFFICE\\anshul", "2026-09-01T00:00:00Z", "go-81"), dv(D[1], "PC", "PC\\Rent", "2026-09-02T00:00:00Z", "go-82")]
    br, pg, E = page(D[0], "OFFICE\\anshul", ["go-81"], (AL, ["owner", ad, [], "", ""]))
    E("() => { TLight.st.devs = window.__devs; TLight.st.all = window.__devs; TCloud.pane.devices = window.__devs; PcName.memo = {k: null}; }")
    got = E("""async ([co, t]) => { const cid = Object.values(S.companies).find(x => x.tallyName === 'ZZ TEST').id;
      const rpc = TCloud.rpc, api = Cloud.api;
      TCloud.rpc = async (fn, a) => fn === 'tally_tell_view' ? {ok: true, at: new Date().toISOString(), computers: [], books: [{book: 'b1', client: cid, company: co, cause: {code: 'tally_closed', words: t, fix: null}, read: {code: 'tally_closed', words: t, fix: null}, post: {code: 'tally_closed', words: 'Entries go to Tally when ' + co + ' is open in Tally.', fix: null}, changes: {code: null, words: null, fix: null}, days: {n: 1, oldest: '2026-12-01'}, since: null, affected: true}]} : rpc(fn, a);
      Cloud.api = async (p, o) => /^tally_alerts\?/.test(p) && /kind=eq\.tell/.test(p) ? [{id: 881, client_id: cid, book_id: 'b1', kind: 'tell', words: t, data: {code: 'tally_closed'}, at: new Date().toISOString(), read_at: null, cleared_at: null}] : api(p, o);
      FCTell.forget(); FCTell.load(true); await new Promise(r => setTimeout(r, 400));
      const b = FCTell.book(cid, co) || {};
      return [b.cause && b.cause.words, b.post && b.post.words, (FCTell.bell([])[0] || {}).text, FCTell.chip({id: cid, tallyName: co})]; }""", [co, t])
    ok(got == [t, "Entries go to Tally when %s is open in Tally." % co, t, t], "finding 1: the cloud's tell sentences with %s as written (the book, the bell, the chip) %s" % (co, json.dumps(got, ensure_ascii=False)))
    br.close()
    # (C) finding 7: a shared server SRV1: ravi (this browser) with an old key, priya re-paired (her old and new key both list her
    # bridge, which answers here): each row and each Remove box reads differently
    sd = [dv(D[4], "SRV1", "SRV1\\ravi", "2026-01-01T00:00:00Z", "go-85"), dv(D[5], "SRV1", "SRV1\\ravi", "2026-02-01T00:00:00Z", "go-85"),
          dv(D[6], "SRV1", "SRV1\\priya", "2026-03-01T00:00:00Z", "go-86"), dv(D[7], "SRV1", "SRV1\\priya", "2026-04-01T00:00:00Z", "go-86")]
    br, pg, E = page(D[5], "SRV1\\ravi", ["go-85", "go-86"], (SA, ["owner", sd, [], ""]))
    E("(loc) => { if (window.FCOwn && FCOwn.LOCALB) FCOwn.LOCALB.list = loc.map(b => ({bridgeId: b, sameSession: true})); PcName.memo = {k: null}; S.tallyTab = 'settings'; render(); }", ["go-85", "go-86"]); pg.wait_for_timeout(2500)
    E("() => { PcName.memo = {k: null}; render(); }"); pg.wait_for_timeout(1200)
    rows = dict(E("() => [...document.querySelectorAll('[data-cloud-pc]')].map(r => [r.getAttribute('data-cloud-pc'), r.innerText.replace(/\\s+/g, ' ').trim()])"))
    tit = []
    for rid in D[4:8]:
        E("(id) => { const b = document.querySelector('[data-pc-remove=\"' + id + '\"]'); b && b.click(); }", rid); pg.wait_for_timeout(700)
        tit.append(E("() => { const b = document.getElementById('confirmBox'); return b ? b.innerText.replace(/\\s+/g, ' ').split('?')[0] : ''; }"))
        E("() => { const n = document.querySelector('#confirmBox [data-cbx=no]'); n && n.click(); }"); pg.wait_for_timeout(400)
    cells = [re.sub(r"\s*(Remove|Which computer is this\?).*$", "", rows.get(i, "")) for i in D[4:8]]
    ok(all(tit) and len(set(tit)) == 4 and not re.search("SRV1|ravi|priya", " ".join(tit + list(rows.values()))), "finding 7: four keys of one server, two per login: four different Remove boxes, no name (%s)" % tit)
    br.close()

def round9(p):
    print("\n==== fix round 2 of check round 2: a member linked to another person's bridge (no bridge of their own here)")
    SA = open(os.path.join(HERE, "run_sync_activity.py")).read().split('SETUP = """', 1)[1].split('"""', 1)[0]
    D1, D2 = "d0000000-0000-4000-8000-000000000901", "d0000000-0000-4000-8000-000000000902"
    def dv(i, comp, user, created, bid):
        b = {"at": "ago:0.3", "version": "2.5.22", "computer": comp, "user": user, "mode": "main", "runMode": "user", "tally": True, "tallyState": "open", "open": ["ZZ TEST"]}
        bt = {"at": "ago:0.3", "every": 30, "tally": True, "tallyState": "open", "open": ["ZZ TEST"], "paused": False, "computer": comp, "windowsUser": user}
        return {"id": i, "name": comp + " \u00b7 " + user.split("\\")[-1], "revoked": False, "last_seen": "ago:0.3", "version": "2.5.22", "main_bridge": bid, "created_by": "u-qxowner",
                "info": {"computer": comp, "user": user, "beat": bt, "bridges": {bid: b}}, "created_at": created}
    devs = [dv(D1, "QXOFFICE", "QXOFFICE\\qxanshul", "2026-01-01T00:00:00Z", "go-91"), dv(D2, "QXPC7", "QXPC7\\qxmeena", "2026-02-01T00:00:00Z", "go-92")]
    why = "Could not be brought in (error): open C:\\Users\\qxanshul\\TallyPrime\\data\\10000\\Company.900: Access is denied."
    line = {"id": 391, "client_id": "CID", "book_id": "b1", "device_id": D1, "pc": "QXOFFICE", "company": "ZZ TEST", "line_id": "L391", "event": "created", "object_guid": "g-391", "alter_id": 591,
            "vch_type": "Sales", "vch_no": "391", "vch_date": "2026-11-03", "saved_at": "ago:10", "received_at": "ago:10", "applied_at": None, "state": "held", "held_why": why, "ledgers": []}
    for role in ("staff", "owner"):
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1500, "height": 1000}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("http://127.0.0.1:*/**", lambda r: r.abort("connectionrefused"))
        pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
        E = lambda js, *a: pg.evaluate(js, *a)
        E("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
        E(SA, [role, devs, [line], ""]); pg.wait_for_timeout(300)
        # a laptop: no bridge answers here, nothing paired; the owner linked this member to qxanshul's bridge go-91
        link = "TCloud.pane.links = [{user_id: 'u-qxpriya', bridge_id: 'go-91', device_id: '%s'}];" % D1
        E("(role) => { Bridge.st.user = ''; Bridge.st.computer = ''; TCloud.localRow = () => null; TCloud.me = () => 'u-qxpriya'; " + link + """
              if (window.FCOwn && FCOwn.LOCALB) { FCOwn.LOCALB.list = []; FCOwn.LOCALB.cut = false; FCOwn.LOCALB.blocked = false; }
              S.account.me.role = role; PcName.memo = {k: null}; }""", role)
        E("() => { FCNewLook.set(true); navHome('tally'); }"); pg.wait_for_timeout(1500)
        if not pg.locator("#app [data-support-body]").count(): pg.click("#app [data-support-toggle]"); pg.wait_for_timeout(1500)   # (ux wave 1: the computers under Advanced)
        E("() => { " + link + " TCloud.pane.devices = JSON.parse(JSON.stringify(window.__devs)); PcName.memo = {k: null}; S.tallyTab = 'computers'; render(); }"); pg.wait_for_timeout(2500)
        rows = E("() => [...document.querySelectorAll('[data-nl-pc]')].map(r => r.innerText.replace(/\\s+/g, ' ').trim())")
        # (the page takes the linked bridge as this person's: its row is "Your Tally computer", marked "you")
        how = "linked" if rows and "Your Tally computer" in rows[0] and " you " in rows[0] + " " else "not linked"
        lg = E("(d) => PcName.login(d, 'QXOFFICE\\\\qxanshul')", D1)
        sc = E("() => pcScrub('open C:\\\\Users\\\\qxanshul\\\\TallyPrime\\\\tally.ini: Access is denied.')")
        bw = E("() => { try { " + link + " TCloud.pane.devices = JSON.parse(JSON.stringify(window.__devs)); PcName.memo = {k: null}; return TCloud.bridgesHeard().map(r => TCloud.bridgeWords(r, 'ZZ TEST', true)); } catch (e) { return [String(e)]; } }")
        allw = " ".join(rows + [lg, sc] + list(bw))
        ok(how == "linked" and rows and not re.search("qxanshul|qxoffice", allw, re.I) and lg != "your login" and not any("your login" in w for w in bw),
           "%s linked to qxanshul's bridge: the new look's computers, the login, a profile path and the bridge's words name no one and never say 'your login' (how %s; %s)" % (role, how, json.dumps([rows, lg, sc, bw], ensure_ascii=False)[:700]))
        br.close()

def main():
    books = json.load(open(CACHE))
    srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(T.Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
    found = []
    with sync_playwright() as p:
      if os.environ.get("NO_NAMES_PART") == "round4": round4(p)
      elif os.environ.get("NO_NAMES_PART") == "round5": round5(p)
      elif os.environ.get("NO_NAMES_PART") == "round6": round6(p)
      elif os.environ.get("NO_NAMES_PART") == "round7": round7(p)
      elif os.environ.get("NO_NAMES_PART") == "round8": round8(p)
      elif os.environ.get("NO_NAMES_PART") == "round9": round9(p)
      else:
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

        print("\n==== a member of staff: every attribute and word, both looks (the Tally page, the firm's screens, the client's)")
        E("() => { S.account.me.role = 'staff'; render(); }")
        for look in ("classic", "new look"):
            E("(on) => { FCNewLook.set(on); S.tallyMore = {}; render(); }", look == "new look"); settle(1200)
            for tab in TALLY_TABS:
                E("(t) => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyTab = t; navHome('tally'); }", tab); settle(1500)
                leaks("staff, %s: Tally page > %s" % (look, tab))
            for label, js in HOME:
                E("() => { S.view = 'home'; " + js + "; }"); settle(700)
                leaks("staff, %s: %s" % (look, label))
            for label, js in CLIENT:
                if label not in SHORT: continue
                E("(cid) => { S.coId = cid; S.view = 'company'; S.books = window.__bk; }", tt); E("() => { " + js + "; }"); settle(700)
                leaks("staff, %s: %s" % (look, label))
        E("() => { S.account.me.role = 'owner'; FCNewLook.set(false); render(); }"); settle(800)
        print("\n==== the Tally companies filter: one option a computer")
        E("() => { S.view = 'home'; S.coId = null; S.tallyMore = {}; S.tallyTab = 'computers'; navHome('tally'); }"); settle(1800)
        if n("#app [data-tpf-toggle]") and not n("#app [data-tpf-group=fpc]"):
            try: pg.locator("#app [data-tpf-toggle]").first.click(timeout=2000)
            except Exception: pass
            settle(600)
        fo = E("() => [...document.querySelectorAll('#app [data-tpf-group=fpc] .tpf-w')].map(e => e.textContent)")
        ok(len(fo) > 0 and len(fo) == len(set(fo)), "the 'Tally computer' filter: one option a computer, none twice (%s)" % fo)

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
            # (the bridge's error, as it enters the page: Bridge.call; a toast itself shows its words as they are)
            E("""async (t) => { const f0 = window.fetch, p0 = Bridge.ensureProven; Bridge.ensureProven = async () => true; window.fetch = async () => new Response(JSON.stringify({ok: false, error: t}), {status: 200, headers: {'Content-Type': 'application/json'}});
                try { await Bridge.call('/keep', {}); } catch (e) { toast(e.message); } finally { window.fetch = f0; Bridge.ensureProven = p0; } }""", t); pg.wait_for_timeout(250)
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
        ok(bool(re.search(r"Computer [A-Z0-9]{3,} = %s" % H2, mp)) and bool(re.search(r"(This computer|Your Tally computer|Computer [A-Z0-9]{3,}) = %s" % H1, mp)) and "qxbeta" in mp,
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
        # (fix round 3: anyport.go's "(<this bridge's own login>)" is left out by the table: it says "your own TallyPrime")
        # (the seventh review, design B: a raw error naming even this person's own HOST\login names the computer: fixed words)
        ok("FinCom Bridge uses only your own TallyPrime: open TallyPrime in your own login" in out[4] and "QX-PC1" not in out[-1], "this person's own login: the table's fixed words, the computer never named (%s | %s)" % (out[4][-80:], out[-1]))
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
        ok(not any(re.search(NAME_RE, w, re.I) or re.search(NAME_RE2, w) for w in rf) and re.search(r"belongs to (Windows login [A-Z0-9]{3,}|a Windows login) on Computer [A-Z0-9]{3,}", rf[0]) and "another computer" in rf[2], "a refused bridge id (migration 54/140), made again with the owning key's label: %s" % rf)

        print("\n==== labels by key (the seventh review): two logins' keys proven here are 'this computer'; a re-pair is a new key, nobody moves")
        lab = lambda i: E("(i) => tallyPcLabel({id: window.__devs[i].id})", i)
        num_ = lambda i: E("(i) => (PcName.get().pc.get(window.__devs[i].id) || {}).n", i)
        ok(lab(0) == lab(1) == "this computer" and num_(0) and num_(1) and num_(0) != num_(1), "two logins' keys of this computer (both proven here): 'this computer', each key its own code (%s, %s: %s, %s)" % (num_(0), num_(1), lab(0), lab(1)))
        l2 = lab(2)
        E("""() => { const d = JSON.parse(JSON.stringify(window.__devs[2])); d.id = 'd0000000-0000-4000-8000-000000000009'; d.created_at = '2026-11-01T05:00:00Z';
          window.__devs[2].revoked = true; window.__devs.push(d); TCloud.pane.devices = window.__devs.slice(); TLight.st.all = window.__devs.slice(); TLight.st.devs = window.__devs.filter((x) => !x.revoked); PcName.memo.k = null; }""")
        ok(lab(2) == l2 and lab(2).startswith("Computer") and lab(len(E("() => window.__devs")) - 1) not in (l2, "this computer") and lab(len(E("() => window.__devs")) - 1).startswith("Computer"),
           "a re-paired computer (its old key removed, a new one made): the old key keeps its label, the new key has its own (%s, %s)" % (l2, lab(len(E("() => window.__devs")) - 1)))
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
        ok(re.search(r"Windows login [A-Z0-9]{3,} = qxbeta@qxdom\.local", mo) and "(removed)" in mo, "owner: the map with each login's number and the removed key marked: %s" % mo[:300])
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
        ok(H1 in hp and re.search(r"Computer [A-Z0-9]{3,} = " + H2, hp), "the Help page has the map too: %s" % hp[:200])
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

        print("\n==== check round 1: the lease's holder (See postings), staff in Help & support, the refused bridge's headline, the owner's boxes")
        CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Private-Network": "true"}
        jobs = {"ok": True, "jobs": [{"id": "job-1", "status": "waiting", "company": TTC, "message": R5_LEASE[0]}, {"id": "job-2", "status": "waiting", "company": BETAC, "message": R5_LEASE[1]}]}
        pg.route("http://127.0.0.1:9103/jobs*", lambda r: r.fulfill(status=200, headers=CORS, content_type="application/json", body=json.dumps(jobs)))
        diag = {"ok": True, "version": "2.5.22", "user": UA, "mySession": 2, "seeProcesses": True, "findings": [],
                "tallies": [{"pid": 1, "program": "tally.exe", "session": 2, "user": UA, "mine": True, "ports": [9000]}, {"pid": 2, "program": "tally.exe", "session": 3, "user": "QX-PC1\\Rohit Kumar", "mine": False, "ports": [9001]},
                            {"pid": 3, "program": "tally.exe", "session": 4, "user": UB, "mine": False, "ports": [9010]}], "listeners": [], "freePort": 9002}
        pg.route("http://127.0.0.1:9103/diagnose*", lambda r: r.fulfill(status=200, headers=CORS, content_type="application/json", body=json.dumps(diag)))
        logt = {"ok": True, "file": "tds-bridge.log", "lines": ["Recorder: TEST TRADERS: lines of another Windows user (QX-PC1\\Rohit Kumar) are not read by this bridge",
                 "Keeping ZQ BETA PAPER: another FinCom Bridge (QX-PC1 go-2) is reading or posting this company now; this one gives way",
                 "Posting job job-1: Waiting: another FinCom Bridge (qxpc2 go-3) is posting to TEST TRADERS now"]}
        pg.route("http://127.0.0.1:9103/logtail*", lambda r: r.fulfill(status=200, headers=CORS, content_type="application/json", body=json.dumps(logt)))
        E("() => { Bridge.ensureProven = async () => true; }")
        RX5 = NAME_RE + "|" + NAME_RE2 + "|Rohit|go-7f3a2b"
        SCAN5 = """(rx) => { const R0 = new RegExp(rx, 'i'), OK = '[data-for-support], #diagBox, [data-pc-map], [data-pc-who]', out = [];
          document.querySelectorAll('#app *, body > *').forEach((e) => { if (e.tagName === 'SCRIPT' || e.tagName === 'STYLE') return; const sup = !!e.closest(OK);
            for (const c of e.childNodes) if (c.nodeType === 3 && R0.test(c.nodeValue)) out.push((sup ? 'SUPPORT ' : '') + e.tagName + ': ' + c.nodeValue.slice(0, 160));
            for (const a of e.attributes) if (R0.test(a.value)) out.push((sup ? 'SUPPORT ' : '') + e.tagName + '[' + a.name + '=' + a.value.slice(0, 120) + ']'); });
          return [...new Set(out)].slice(0, 12); }"""
        for role in ("owner", "staff"):
            E("(r) => { S.account.me.role = r; render(); }", role)
            for look in ("classic", "new look"):
                E("(on) => { FCNewLook.set(on); S.tallyMore = {}; render(); }", look == "new look"); settle(700)
                E("() => { if (window.FCStuckJobs) { FCStuckJobs.at = 0; FCStuckJobs.list = null; } S.view = 'home'; S.coId = null; S.tallyTab = 'computers'; navHome('tally'); }"); settle(2500)
                E("() => { const b = document.querySelector('[data-stuck-see]'); if (b) b.click(); }"); settle(600)
                li = E("() => [...document.querySelectorAll('[data-stuck-job]')].map(e => e.innerText.replace(/\\s+/g, ' '))")
                ok(len(li) == 2 and not any(re.search("QX-PC1|ACCOUNTS|go-7f3a2b|go-4", x) for x in li) and all("another FinCom Bridge" in x for x in li),
                   "%s, %s: See postings says the lease's holder without its computer's name or bridge id (%s)" % (role, look, li))
                out5 = [x for x in E(SCAN5, RX5) if not x.startswith("SUPPORT")]
                ok(not out5, "%s, %s: no name on the Tally page outside the support fold%s" % (role, look, "" if not out5 else ": " + json.dumps(out5)[:400]))
                if role == "staff":
                    E("() => { S.tallyMore = Object.assign({}, S.tallyMore, {support: true, page: true}); render(); }"); settle(1500)
                    E("async () => { try { await Bridge.diagnose(); } catch (e) { Bridge.diag = {error: String(e && e.message)}; } render(); }"); settle(800)
                    E("() => { const b = document.querySelector('[data-act=bridgeLog]'); if (b) b.click(); }"); settle(1200)
                    sup5 = [x for x in E(SCAN5, "qxbeta|qxgamma|Rohit|qxpc2|go-2\\)|go-3\\)") if x.startswith("SUPPORT")]
                    ok(not sup5, "staff, %s: Help & support shows only their own computer and login (Connection history, Check my Tally, the bridge log)%s" % (look, "" if not sup5 else ": " + json.dumps(sup5)[:500]))
                    # (fix round 3: inside the fold staff see labels, the owner names: the history's computers by label, the
                    # other logins of Check my Tally by their numbers)
                    hs = E("() => [...document.querySelectorAll('[data-pane=tally-history] td')].map(e => e.textContent)")
                    dg = E("() => { const t = [...document.querySelectorAll('table')].find(x => /^TallyPrime of/.test((x.querySelector('th') || {}).textContent || '')); return t ? [...t.querySelectorAll('tbody tr td:first-child')].map(e => e.textContent) : []; }")
                    ok(not [x for x in hs if re.search("qx-?pc|qxdom|qxalpha", x, re.I)] and len(dg) == 3 and "qxalpha" in dg[0] and all(re.match("(Windows login [A-Z0-9]{3,}|another login)$", x) for x in dg[1:]),
                       "staff, %s: the history says computers by their labels, Check my Tally another login by its label (%s | %s)" % (look, sorted(set(hs))[:8], dg))
                    E("() => { S.tallyMore = {}; render(); }"); settle(400)
        E("() => { S.account.me.role = 'owner'; FCNewLook.set(true); render(); }"); settle(600)
        # (11) the refused bridge: the bell's headline says what its details say
        E("() => { TCloud.pane.bridgeAlertsAt = 0; render(); }"); settle(1200)
        al = E("() => { const x = AlertHub.all().find(a => /^bridgeid:/.test(a.key)); return x ? [x.text, x.details] : null; }")
        # (check round 1 of this run, finding 7: in the very words of the details)
        ow = re.search(r"it belongs to (.*?)\. Ask", al[1]) if al else None
        okh = bool(al) and bool(ow) and (", which belongs to " + ow.group(1) + "; FinCom refused it.") in al[0] and "the same computer" not in al[0] + al[1]
        ok(okh and not re.search(NAME_RE, al[0] + al[1], re.I), "the refused bridge: the headline and its details name the same owner (%s)" % al)
        # (12) the owner's boxes: 'Which computer is this?' says the computer (never the staff's 'ask the firm's owner')
        r12 = E("""async () => { const r = TCloud.bridgesHeard().find(x => x.device && x.device.id === window.__devs[1].id) || TCloud.bridgesHeard()[0]; const out = {};
          for (const [k, f] of [['Changes only', () => TCloud.changesOnly(r, true)], ['Release', () => TCloud.releaseIdentity(r)], ['Make main', () => TCloud.makeMain(r)]]) {
            f(); await new Promise(z => setTimeout(z, 500)); const b = [...document.querySelectorAll('button[data-pc-label]')].find(x => /Which computer is this/.test(x.textContent) && x.offsetParent);
            if (!b) { out[k] = 'no link'; } else { b.click(); await new Promise(z => setTimeout(z, 600)); const w = document.getElementById('pcWho'); out[k] = w ? w.innerText.replace(/\\s+/g, ' ') : 'no box';
              out[k + ' focus'] = !!w && w.contains(document.activeElement);
              document.dispatchEvent(new KeyboardEvent('keydown', {key: 'Escape', bubbles: true}));
              await new Promise(z => setTimeout(z, 200)); out[k + ' esc'] = [!document.getElementById('pcWho'), !!document.querySelector('#confirmBox [data-cbx="yes"]')]; }
            const no = document.querySelector('#confirmBox [data-cbx="no"]'); if (no) no.click(); await new Promise(z => setTimeout(z, 300)); }
          const d = document.createElement('div'); d.innerHTML = PC_MAP_LINK; document.body.appendChild(d); d.querySelector('button').click(); await new Promise(z => setTimeout(z, 600));
          const w = document.getElementById('pcWho'); out.raw = w ? w.innerText.replace(/\\s+/g, ' ') : 'no box'; if (w) w.remove(); d.remove(); return out; }""")
        ok(all(" is QX-PC1" in str(r12.get(k, "")) and "ask the firm" not in str(r12.get(k, "")) for k in ("Changes only", "Release", "Make main")) and "ask the firm" not in r12.get("raw", "ask the firm"),
           "the owner's boxes (Changes only, Release, Make main) and a link with no key: the box names the computer, never 'ask the firm's owner' (%s)" % json.dumps(r12)[:700])
        ok(all(r12.get(k + " focus") and r12.get(k + " esc") == [True, True] for k in ("Changes only", "Release", "Make main")),
           "the label's box takes the focus; Escape closes it and leaves the box under it open (%s)" % json.dumps({k: [r12.get(k + " focus"), r12.get(k + " esc")] for k in ("Changes only", "Release", "Make main")}))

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
        round4(p)
        round5(p)
        round6(p)
        round7(p)
        round8(p)
        round9(p)
    srv.shutdown()
    print("\nleaks: %d" % len(found))
    for w, x in found[:60]: print("  - %s | %s | %s | %s" % (w[:60], x["how"], x["at"][:50], x["text"][:200]))
    print("page errors: %s" % errors[:5])
    ok(not errors, "no page errors")
    print("\n%s: %d" % ("FAILED" if fails else "PASSED", len(fails)) + ("" if fails else " failures"))
    sys.exit(1 if fails else 0)

if __name__ == "__main__":
    main()
