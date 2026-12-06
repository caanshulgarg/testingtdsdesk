"""python3 run_upload_say8.py - Upload statement's answers never decide WHICH bank, account or client a statement belongs to
(owner, 06-Dec-2026: the rule that compared banks, asked "Add <bank> ..NNNN to <client>?", refused a statement as "of
another bank", offered "Add it to <other client>" and remembered "It is <account>" failed review after review, each time
on a new edge of real statements, and was taken out). What is left only SAYS what Upload statement did, in a card that
stays; the bank, the account and the client come from the same code as before the answers (statementMeta, bankAccIs,
uploadStatements' account lines, fileStatementFor).
Made-up files only. A client, Sample Works Pvt Ltd, with ICICI Bank ..4321 and State Bank of India ..2468; another client
of the firm, Made-up Other Traders, owns Axis Bank ..7777.
  1. the removed surfaces are gone: their functions, their words in the built app, the extra arguments of statementMeta and
     bankAccIs, the "also go here" line in Bank settings;
  2. where each made-up statement is filed, which account is made and how many lines are read, pinned to what the app did
     before the answers (WANT below, recorded on the build of origin/staging-next 296845a8b): nothing is ever asked;
       - the client's own masked statements (XXXXXXXX2468), with and without an IFSC;
       - two accounts of the client with the same last four digits (told apart by the IFSC only, else the first);
       - a customer address wrapped over lines that names another bank, a landmark ("Near <bank>"), with a party's
         bank and IFSC in a wrapped narration, also when another client has that bank's ..2468;
       - an IFSC in a narration, labelled or not;
       - another bank's statement (a new account, unasked), another holder's name (added, unasked), a statement of
         another client's account (filed under that client, the page told so);
  3. with UPSAY_BASE_SITE set to a build of the app before the answers, the same files are uploaded there too and must
     end exactly the same.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say8.py"""
import os, re, sys, time, glob, datetime, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_say_files as U
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
BASE = os.environ.get("UPSAY_BASE_SITE", "")
PORT = int(os.environ.get("UPSAY8_PORT") or 8691)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
def serve(d, port):
    srv = http.server.ThreadingHTTPServer(("localhost", port), functools.partial(Q, directory=d)); threading.Thread(target=srv.serve_forever, daemon=True).start()
serve(SITE, PORT)
if BASE: serve(BASE, PORT + 1)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

D = tempfile.mkdtemp(prefix="upsay8-")
F = U.make(D)
def put(n, data): q = os.path.join(D, n); open(q, "wb").write(data); F[n] = q
def sheet(name, head, acct, narr=(), foot=(), seed=1):
    """A made-up statement as a sheet: its heading lines, the account number line, the columns, 8 dated lines; narr: an
    undated row under the third line (a wrapped narration); foot: rows under the table."""
    rows = []
    for j, x in enumerate(U.stmt_rows(8, start=datetime.date(2026, 10, 1), seed=seed)):
        rows.append([x["date"].strftime("%d/%m/%Y"), x["narr"], x["dr"] or None, x["cr"] or None, x["bal"]])
        if j == 2: rows += [["", t, None, None, None] for t in narr]
    put(name, U.xlsx([[x] for x in head] + [["Account No", acct], ["Date", "Particulars", "Withdrawals", "Deposits", "Balance"]] + rows + [[x] for x in foot]))

SA, SW, MASK = "Statement of Account", "Sample Works Pvt Ltd", "XXXXXXXX2468"
SB = "{id: 'sb', bank: 'State Bank of India', acct: '30012342468', last4: '2468', ifsc: 'SBIN0001234', ledger: 'SBI CA 2468'}"
HD = "{id: 'hd', bank: 'HDFC Bank', acct: '50100012342468', last4: '2468', ifsc: 'HDFC0001111', ledger: 'HDFC CA 2468'}"
OC = "{id: 'oc', bank: 'Canara Bank', acct: 'XXXXXXXX2468', last4: '2468', ifsc: 'CNRB0004321', ledger: ''}"
sheet("own-masked.xlsx", ["State Bank of India", SA, SW], MASK, seed=801)
sheet("own-masked-ifsc.xlsx", ["State Bank of India", SA, SW, "IFSC : SBIN0001234"], MASK, seed=802)
sheet("own-masked-no-bank.xlsx", [SA, SW, "Pune 411001"], MASK, seed=803)
sheet("two-same-ifsc.xlsx", ["State Bank of India", SA, SW, "IFSC : SBIN0001234"], MASK, seed=804)
sheet("two-same-no-ifsc.xlsx", ["State Bank of India", SA, SW], MASK, seed=805)
sheet("wrapped-address.xlsx", [SA, SW, "Flat 4, Sai Kripa,", "Bank of Baroda", "Pune 411001"], MASK, seed=806)
sheet("wrapped-address-foot-ifsc.xlsx", [SA, SW, "Flat 4, Sai Kripa,", "Bank of Baroda", "Pune 411001"], MASK, narr=["NEFT BARB0004321 MADE-UP SUPPLIER"], foot=["IFSC : SBIN0001234"], seed=807)
sheet("landmark-narration.xlsx", [SA, SW, "Shop 4, Station Road, Near Bank of Baroda", "Pune 411001"], MASK, narr=["NEFT/CNRB0004321/CANARA BANK/MADE-UP SUPPLIER"], seed=808)
sheet("landmark-narration-other-client.xlsx", [SA, SW, "Shop 4, Station Road, Near Bank of Baroda", "Pune 411001"], MASK, narr=["NEFT/CNRB0004321/CANARA BANK/MADE-UP SUPPLIER"], seed=809)
sheet("behind-narration.xlsx", [SA, SW, "Behind Bank of Baroda, Camp", "Pune 411001"], MASK, narr=["NEFT UNION BANK OF INDIA UBIN0531234 MADE-UP VENDOR"], seed=810)
sheet("narration-ifsc-unlabelled.xlsx", ["State Bank of India", SA, SW], MASK, narr=["NEFT UTIB0004321 MADE-UP SUPPLIER"], seed=811)
sheet("narration-ifsc-labelled.xlsx", ["State Bank of India", SA, SW], MASK, narr=["NEFT TO HDFC BANK LTD IFSC: HDFC0004321 MADE-UP SUPPLIER"], seed=812)
sheet("full-number-address-bank.xlsx", [SW, "Flat 4, Building 2,", "Bank of Baroda", "Pune 411001"], "30012342468", foot=["IFSC Code : SBIN0001234"], seed=813)

# (file, the client's accounts added to the seed, the other client's accounts added)
CASES = [("own-masked.xlsx", [SB], []), ("own-masked-ifsc.xlsx", [SB], []), ("own-masked-no-bank.xlsx", [SB], []),
         ("two-same-ifsc.xlsx", [HD, SB], []), ("two-same-no-ifsc.xlsx", [HD, SB], []),
         ("wrapped-address.xlsx", [SB], []), ("wrapped-address-foot-ifsc.xlsx", [SB], []),
         ("landmark-narration.xlsx", [SB], []), ("landmark-narration-other-client.xlsx", [SB], [OC]), ("behind-narration.xlsx", [SB], []),
         ("narration-ifsc-unlabelled.xlsx", [SB], []), ("narration-ifsc-labelled.xlsx", [SB], []), ("full-number-address-bank.xlsx", [SB], []),
         ("hdfc-1234-oct.pdf", [SB], []), ("icici-4321-other-holder.pdf", [SB], []), ("axis-7777-other-client.pdf", [SB], [])]
# (UPSAY8_ONLY: only the files whose name holds one of these words, comma-separated)
ONLY = [x for x in (os.environ.get("UPSAY8_ONLY") or "").split(",") if x]
if ONLY: CASES = [c for c in CASES if any(x in c[0] for x in ONLY)]
# what the app did before the answers (recorded on the build of origin/staging-next 296845a8b; "new" is an account made
# by the upload): "<questions asked> | <the client's accounts> | <its statements: account, file, lines> | <the other
# client's statements> | <the client open at the end>"
WANT = {
    'own-masked.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:own-masked.xlsx:8 |  | cMain',
    'own-masked-ifsc.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:own-masked-ifsc.xlsx:8 |  | cMain',
    'own-masked-no-bank.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:own-masked-no-bank.xlsx:8 |  | cMain',
    'two-same-ifsc.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, hd:HDFC Bank:50100012342468:HDFC0001111, sb:State Bank of India:30012342468:SBIN0001234 | sb:two-same-ifsc.xlsx:8 |  | cMain',
    'two-same-no-ifsc.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, hd:HDFC Bank:50100012342468:HDFC0001111, sb:State Bank of India:30012342468:SBIN0001234 | hd:two-same-no-ifsc.xlsx:8 |  | cMain',
    'wrapped-address.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:wrapped-address.xlsx:8 |  | cMain',
    'wrapped-address-foot-ifsc.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:wrapped-address-foot-ifsc.xlsx:8 |  | cMain',
    'landmark-narration.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:landmark-narration.xlsx:8 |  | cMain',
    'landmark-narration-other-client.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:landmark-narration-other-client.xlsx:8 |  | cMain',
    'behind-narration.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:behind-narration.xlsx:8 |  | cMain',
    'narration-ifsc-unlabelled.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:narration-ifsc-unlabelled.xlsx:8 |  | cMain',
    'narration-ifsc-labelled.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234, new:HDFC Bank:XXXXXXXX2468:HDFC0004321 | new:narration-ifsc-labelled.xlsx:8 |  | cMain',
    'full-number-address-bank.xlsx':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | sb:full-number-address-bank.xlsx:8 |  | cMain',
    'hdfc-1234-oct.pdf':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234, new:HDFC Bank:50100012341234:HDFC0001234 | new:hdfc-1234-oct.pdf:12 |  | cMain',
    'icici-4321-other-holder.pdf':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 | a1:icici-4321-other-holder.pdf:7 |  | cMain',
    'axis-7777-other-client.pdf':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, sb:State Bank of India:30012342468:SBIN0001234 |  | ox:axis-7777-other-client.pdf:9 | cMain',
}

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = r"""async ([mine, theirs]) => {
  const o = newCompany({name: "Made-up Other Traders", gstin: "09ZZZPO1234Z1Z5"}); o.id = "cOther"; o.bankAccounts = [{id: "ox", bank: "Axis Bank", acct: "917020047777", last4: "7777", ifsc: "UTIB0007777", ledger: "Axis Bank"}].concat(theirs); S.companies[o.id] = o;
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain"; c.bankAccounts = [{id: "a1", bank: "ICICI Bank", acct: "000401004321", last4: "4321", ifsc: "ICIC0004321", ledger: "ICICI Bank"}].concat(mine);
  choiceConfirm(c, "bank:a1", "ICICI Bank");
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const raw = (d, dr, cr, bal, narr) => ({date: d, valueDate: "", narr, ref: "", page: 1, debit: dr, credit: cr, balance: bal});
  const k = bankNewRows([raw("2026-09-02", 500, 0, 9500, "NEFT DR ALPHA SUPPLIES"), raw("2026-09-05", 0, 800, 10300, "UPI/CR/4242/BETA BUYER/b@ok")], c.bankAccounts[0], {}, [], "s1", c.name);
  await BankDB.set("stmt:cMain:s1", k.rows); await BankDB.set("keys:cMain", k.nk);
  await BankDB.set("stmts:cMain", [{id: "s1", acctId: "a1", bank: "ICICI Bank", acct: "000401004321", from: "2026-09-01", to: "2026-09-30", n: 2, fileName: "icici-sep.pdf", uploadedAt: "2026-10-03T10:00:00Z"}]);
  window.charge = async () => true;
  S.bank = null; await loadBank(c.id); await openStatement("s1", true); S.nlBankTab = "stmts"; render(); return true; }"""
# the outcome in words that do not depend on the build: an account's id only when it was seeded, else "new"
STATE = r"""async () => { const seeded = ["a1", "sb", "hd", "ox", "oc"], id = x => seeded.includes(x) ? x : "new";
  const of = async cid => { const b = B(), list = ((b && b.cid === cid) ? b.stmts : await BankDB.get("stmts:" + cid)) || [], out = [];
    for (const s of list){ if (s.id === "s1") continue; const rows = (b && b.cid === cid && b.cur === s.id ? b.rows : await BankDB.get("stmt:" + cid + ":" + s.id)) || []; out.push(id(s.acctId) + ":" + s.fileName + ":" + rows.length); }
    return out.join(", "); };
  const accs = S.companies.cMain.bankAccounts.map(a => id(a.id) + ":" + a.bank + ":" + a.acct + ":" + (a.ifsc || "-")).join(", ");
  return accs + " | " + (await of("cMain")) + " | " + (await of("cOther")) + " | " + S.coId; }"""
WAIT = "() => ({modal: (document.querySelector('#confirmBox[style*=flex] h2') || {}).innerText || '', busy: !!(B() && B().busy)})"
CARDS = "() => [...document.querySelectorAll('[data-upsay-card]')].map(e => ({kind: e.dataset.upsayCard, file: e.dataset.upsayFile, text: e.innerText.replace(/\\s+/g, ' ').trim()}))"

# a stand-in for the readers of scanned pages (no reading service is called): the free reader's words, Google OCR's words,
# whether Google OCR is there; each call is noted
ROWS = U.stmt_rows(6, start=datetime.date(2026, 7, 1), seed=31)
def ocr_pages(rows):
    items, y = [], [1600]
    def w(t, x): items.append({"s": t, "x": x, "y": y[0], "w": 9 * len(t), "h": 14})
    for t, x in [("ICICI", 60), ("BANK", 130), ("PASSBOOK", 200), ("Account", 400), ("No", 480), ("000401004321", 520)]: w(t, x)
    y[0] -= 40
    for t, x in [("Date", 60), ("Particulars", 200), ("Withdrawal", 620), ("Deposit", 780), ("Balance", 940)]: w(t, x)
    for r in rows:
        y[0] -= 30; w(r["date"].strftime("%d/%m/%Y"), 60)
        for i, t in enumerate(r["narr"][:22].split()): w(t, 200 + i * 90)
        if r["dr"]: w(U.inr(r["dr"]), 630)
        if r["cr"]: w(U.inr(r["cr"]), 790)
        w(U.inr(r["bal"]), 950)
    return [{"items": items, "ocr": True}]
GARBLE = [{"items": [{"s": t, "x": 60 + (i % 8) * 120, "y": 1600 - (i // 8) * 30, "w": 50, "h": 14} for i, t in enumerate("Iorem ipsvm dolar slt amet canse ctetur adipi scing elit sed doe ius mod tempar incid idunt ut labore et dolore magna aliqua".split())], "ocr": True}]
STUB = r"""([tess, goog, gAvail]) => { window.__calls = [];
  window.parseScannedStatement = async (file, progress, engine) => { window.__calls.push(engine || 'free'); return engine === 'google' ? goog : tess; };
  window.googleAvailable = () => gAvail; window.googleReady = () => gAvail; }"""
# not from the Bank page's own box (as the inbox and the assistant call it): uploadStatements(files), no "by hand"
DIRECT = "() => { const inp = document.getElementById('bankIn'); inp.addEventListener('change', e => { e.stopImmediatePropagation(); const fs = Array.from(inp.files); inp.value = ''; uploadStatements(fs); }, {capture: true, once: true}); }"
REFUSE1 = "() => { window.__calls = []; window.charge = async (k, n, f) => { window.__calls.push('charge:' + f); return false; }; }"
SLOWCHARGE = "() => { window.__calls = []; window.charge = async (k, n, f) => { window.__calls.push('charge:' + f); await new Promise(r => setTimeout(r, 4000)); return true; }; }"
# (file(s), stub or None, a script run before the upload or None, file(s) dropped 1.5 s later, while the first is charged, or None)
CASES2 = [("scan-weak-free-reader-google-there", ["passbook-photo.jpg"], [ocr_pages(ROWS[:2]), ocr_pages(ROWS), True], None, None),
          ("scan-garbled-free-reader-google-there", ["passbook-photo.jpg"], [GARBLE, ocr_pages(ROWS), True], None, None),
          ("scan-garbled-not-by-hand-google-there", ["passbook-photo.jpg"], [GARBLE, ocr_pages(ROWS), True], DIRECT, None),
          ("charge-refused-for-the-first", ["hdfc-1234-oct.pdf", "icici-4321-oct.pdf"], None, REFUSE1, None),
          ("charge-refused-another-clients", ["axis-7777-other-client.pdf", "icici-4321-oct.pdf"], None, REFUSE1, None),
          ("dropped-while-another-is-read", ["hdfc-1234-oct.pdf"], None, SLOWCHARGE, ["icici-4321-oct.pdf"]),
          ("locked-pdf", ["locked-statement.pdf"], None, "() => {}", None),
          ("already-under-another-client", ["axis-7777-other-client.pdf"], None, "async () => { window.__pre = 1; }", "again")]
# as WANT, with the readers and charges asked at the end
WANT2 = {
    'scan-weak-free-reader-google-there':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 | a1:passbook-photo.jpg:6 |  | cMain | free,google | password box: 0',
    'scan-garbled-free-reader-google-there':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 | a1:passbook-photo.jpg:6 |  | cMain | free,google | password box: 0',
    'scan-garbled-not-by-hand-google-there':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 | a1:passbook-photo.jpg:6 |  | cMain | free,google | password box: 0',
    'charge-refused-for-the-first':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 |  |  | cMain | charge:hdfc-1234-oct.pdf | password box: 0',
    'charge-refused-another-clients':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 |  |  | cMain | charge:axis-7777-other-client.pdf | password box: 0',
    'dropped-while-another-is-read':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321, new:HDFC Bank:50100012341234:HDFC0001234 | new:hdfc-1234-oct.pdf:12 |  | cMain | charge:hdfc-1234-oct.pdf | password box: 0',
    'locked-pdf':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 |  |  | cMain |  | password box: 0',
    'already-under-another-client':
        '0 | a1:ICICI Bank:000401004321:ICIC0004321 |  | ox:axis-7777-other-client.pdf:9 | cOther |  | password box: 0',
}

def run(br, port, name, mine, theirs, stub=None, pre=None, later=None):
    ctx = br.new_context(viewport={"width": 1500, "height": 940})
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % port); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app')", timeout=30000); pg.wait_for_timeout(400)
    pg.evaluate("([m, t]) => (0, eval)('(' + %r + ')')([m.map(x => (0, eval)('(' + x + ')')), t.map(x => (0, eval)('(' + x + ')'))])" % SEED, [mine, theirs]); pg.wait_for_timeout(500)
    if stub: pg.evaluate(STUB, stub)
    pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }")
    if pre: pg.evaluate(pre)
    names = name if isinstance(name, list) else [name]
    pg.set_input_files("#bankIn", [F[n] for n in names])
    if later == "again":
        # the same file once more, when the first upload is over
        pg.wait_for_function("() => !(B() && B().busy)", timeout=60000); pg.wait_for_timeout(2500)
        pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", [F[n] for n in names])
    elif later:
        pg.wait_for_timeout(1500); pg.set_input_files("#bankIn", [F[n] for n in later])
    t0, asked, quiet = time.time(), 0, 0
    while time.time() - t0 < 90:
        w = pg.evaluate(WAIT)
        # (a question, on a build that asks one, is answered Cancel: the outcome then differs and the case fails)
        if w["modal"]: asked += 1; pg.click("#confirmBox [data-cbx=no]"); pg.wait_for_timeout(300); quiet = 0; continue
        quiet = quiet + 1 if (not w["busy"] and time.time() - t0 > 2) else 0
        if quiet >= 15: break
        pg.wait_for_timeout(100)
    out = "%d | %s" % (asked, pg.evaluate(STATE)); cards = pg.evaluate(CARDS)
    if stub or pre or later: out += " | " + ",".join(pg.evaluate("() => window.__calls || []")) + " | password box: %d" % pg.evaluate("() => document.querySelectorAll('input[type=password]').length")
    ctx.close()
    return out, cards

with sync_playwright() as p:
    br = p.chromium.launch()
    print("1. the removed surfaces are gone")
    ctx = br.new_context(); pg = ctx.new_page(); pg.goto("http://localhost:%d/" % PORT); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm", timeout=30000)
    pg.evaluate("() => typeof bankOv === 'function' ? bankOv() : null"); pg.wait_for_timeout(500)
    r = pg.evaluate("() => ['bankSayAccount', 'bankSayOther', 'bankSayHolder', 'bankAliasIs', 'bankNameOf0', 'upSayHolder'].filter(n => typeof window[n] !== 'undefined')")
    ok(r == [], "no function of the account question, the other-client card, the holder question or the remembered alias (%s)" % r)
    r = pg.evaluate("() => ['bankSayBusy', 'bankSayNext'].filter(n => typeof window[n] !== 'undefined').concat([/\\.ask\\b|look\\.not/.test(String(readStatement)), /claudeLast:\\s*!!\\(\\w+\\s*&&\\s*\\w+\\.byHand\\)/.test(String(uploadStatements)), /bankSayNext|\\.pw\\b|\\.cont\\b/.test(String(uploadStatements))])")
    ok(r == [False, True, False], "no queue of waiting files; readStatement has no 'ask' or 'not a statement' gate; uploadStatements asks Claude last for an upload by hand, as before (%s)" % r)
    r = pg.evaluate("() => [typeof bankSayCards, typeof bankSayOk, typeof bankSayErr, statementMeta.length, bankAccIs.length, fileStatementFor.length]")
    ok(r == ["function", "function", "function", 1, 3, 7], "the answers are still there; statementMeta(lines), bankAccIs(a, meta, last4) and fileStatementFor take what they took before (%s)" % r)
    r = pg.evaluate("""() => { const a = {bank: 'State Bank of India', acct: '30012342468', last4: '2468', ifsc: 'SBIN0001234', bankBy: 'ifsc', aliases: [{bank: 'HDFC Bank', acct: 'XXXX9999', last4: '9999', ifsc: ''}]};
      const m = statementMeta(['HDFC BANK LTD', 'Statement of Account', 'Account No: XXXXXXXX2468']);
      return [m.bank, 'bankBy' in m, bankAccIs(a, m, '2468'), bankAccIs(a, {bank: 'HDFC Bank', acct: 'XXXX9999'}, '9999')]; }""")
    ok(r == ["HDFC Bank", False, True, False], "a masked number is matched by its last four digits whatever the heading's bank (no 'sure' bank), and a saved alias decides nothing (%s)" % r)
    # words: a paid reader's charge is said on the button that asks it again; an iPhone photo's card claims no cause
    r = pg.evaluate("""() => { const b = {cid: 'zzwords'}, was = window.claudeReady; window.claudeReady = () => true;
      bankSayErr(b, {name: 's.pdf', size: 10}, {code: 'bank_unreadable', diag: {claudeNo: 'error'}}); bankSayErr(b, {name: 'p.heic', size: 10}, {code: 'bank_unreadable', diag: {}});
      window.claudeReady = was; return bankSayCards(b).map(c => c.kind + ' | ' + c.title + ' | ' + c.acts.map(a => a.label).join(',')); }""")
    ok(r == ["heic | p.heic is an iPhone photo (HEIC), and FinCom could not read it. | ", "reader | s.pdf was not read: the reader stopped before it finished. | Try again with Claude (charged per page)"], "Claude stopped: its Try again says Claude and its charge; a HEIC card names no cause (%s)" % r)
    r = pg.evaluate("() => { const t = String(bankChange), i = t.indexOf('uploadStatements.left'), j = t.indexOf('fixBreaks'), k = t.indexOf('uploadStatements(', i + 5); return [i > j && j > 0 && k > i && !/fixBreaks|\\bif\\b/.test(t.slice(i, k)), t.slice(i, k + 30)]; }")
    ok(r[0], "the files left out are named only just before uploadStatements is called, after the fix-a-statement path has returned")
    ctx.close()
    js = "\n".join(open(f, encoding="utf8", errors="replace").read() for f in glob.glob(os.path.join(SITE, "**", "*.js"), recursive=True))
    gone = ["Open with this password", "waits its turn", "of another bank", ", an account of ", "also go here (you said so", "don’t add", "has no such account in FinCom", "Add this account", "Whose account is it?", "FinCom will not ask again for this name", "up-picks"]
    left = [g for g in gone if g in js]
    ok(len(js) > 500000 and not left, "none of their words is in the built app (%d characters of JS read; left: %s)" % (len(js), left))

    print("2. where each statement is filed, which account is made, how many lines are read: as before the answers")
    got = {}
    for name, mine, theirs in CASES:
        out, cards = run(br, PORT, name, mine, theirs); got[name] = out
        cs = [c for c in cards if c["file"] == name]
        ok(out == WANT.get(name), "[%s] %s%s" % (name, out, "" if out == WANT.get(name) else "  (before the answers: %s)" % WANT.get(name)))
        ok(len(cs) == 1 and not any(c["kind"] == "other" for c in cards), "[%s] one answer card, none offering another client (%s)" % (name, [c["kind"] + " | " + c["text"][:150] for c in cs]))
        if name == "axis-7777-other-client.pdf":
            ok(cs and cs[0]["kind"] == "moved" and "is a statement of Made-up Other Traders (account ··7777), so it was filed there" in cs[0]["text"] and "Open Made-up Other Traders" in cs[0]["text"],
               "[%s] the card says it was filed under the client that owns the account, with the way there (%s)" % (name, [c["text"][:200] for c in cs]))
    print("2b. which readers are asked, what is charged, what a refused charge, a drop meanwhile and a locked PDF do: as before the answers")
    got2 = {}
    for name, files, stub, pre, later in CASES2:
        if ONLY and not any(x in name for x in ONLY): continue
        out, cards = run(br, PORT, files, [], [], stub, pre, later); got2[name] = out
        ok(out == WANT2.get(name), "[%s] %s%s" % (name, out, "" if out == WANT2.get(name) else "  (before the answers: %s)" % WANT2.get(name)))
        if name == "locked-pdf":
            ok([c["text"] for c in cards] == ["! locked-statement.pdf is locked with a password. Open it once, save a copy without the password (Print > Save as PDF), and upload that. Nothing was added. ×"], "[%s] said once (%s)" % (name, [c["text"] for c in cards]))
        if name == "charge-refused-for-the-first":
            ok(sorted(c["kind"] for c in cards) == ["nocharge", "stopped"], "[%s] the first says read but not added, the one after it 'was not read', neither read on (%s)" % (name, [c["kind"] + " | " + c["text"][:120] for c in cards]))
    if BASE:
        for name, files, stub, pre, later in CASES2:
            if name not in got2: continue
            out, _ = run(br, PORT + 1, files, [], [], stub, pre, later)
            ok(out == got2[name], "[%s] the same on both builds%s" % (name, "" if out == got2[name] else ": before %s; now %s" % (out, got2[name])))
            if out != WANT2.get(name): print("        WANT2[%r] = %r" % (name, out))
    if BASE:
        print("3. the same files on the build before the answers (%s)" % BASE)
        for name, mine, theirs in CASES:
            out, _ = run(br, PORT + 1, name, mine, theirs)
            ok(out == got[name], "[%s] the same on both builds%s" % (name, "" if out == got[name] else ": before %s; now %s" % (out, got[name])))
            if out != WANT.get(name): print("        WANT[%r] = %r" % (name, out))
    else: print("3. (UPSAY_BASE_SITE not set: the pinned outcomes of part 2 stand for the build before the answers)")
    br.close()
if errors: print("page errors:", errors[:5]); fails.append("page errors")
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
sys.exit(1 if fails else 0)
