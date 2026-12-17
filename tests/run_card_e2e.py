"""python3 run_card_e2e.py - credit card statements in Purchase › Credit cards (the owner, 17-Dec-2026: "There should be
separate tab in purchase"), on the React build with real PDFs printed from made-up layouts (tests/card_fixtures.js).
Checked:
(1) Purchase shows Bills · Credit cards; Credit cards is empty with its own words; a card statement uploaded there is read
    by the card reader, its account a credit card at once (the person put it there), asked for its Tally ledger (a
    liability); the Bank page never lists it;
(2) a card statement uploaded on the Bank page by mistake is recognised from its own title and asked once ("Is HDFC Bank
    ··1234 a credit card?"), never moved silently; nothing of it is posted until answered; Yes moves it to Purchase ›
    Credit cards; the card's ledger is made under Current Liabilities (the bank page's new ledger);
(3) its lines: charges and credits, no balance column, the statement's figures (total due, due date, minimum); fees, GST
    on fees, finance charges and late fees suggested to the client's ledgers; the payment of the card to the bank;
(4) the savings statement with a linked card box stays a bank statement on the Bank page; its line paying the card is
    suggested to the card's ledger; posted from the bank side first, the card's sheet (uploaded next, overlapping the PDF
    by two lines: only its new lines added) does not post that payment again; the card's vouchers are Journals with the
    card's ledger credited for a charge and debited for a credit, a Payment for the payment from the bank;
(5) the Bank page and Purchase › Bills are as before (the sidebar marks Purchase in Credit cards).
Run: TDSDESK_SITE=../app/dist-test python3 run_card_e2e.py   (CARD_SHOTS=<dir>: screenshots, deviceScaleFactor 2)"""
import os, threading, functools, http.server, json, subprocess, base64, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
SHOTS = os.environ.get("CARD_SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", 0), functools.partial(Q, directory=SITE)); PORT = srv.server_address[1]; threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
fx = lambda *a: subprocess.run(["node", os.path.join(HERE, "card_fixtures.js")] + list(a), capture_output=True, text=True, check=True).stdout

LEDGERS = [["Demo Bank A/c", "Bank Accounts"], ["Credit Card Charges", "Indirect Expenses"], ["Input IGST", "Duties & Taxes"], ["Finance Charges", "Indirect Expenses"], ["Late Payment Fees", "Indirect Expenses"],
           ["Cashback Received", "Indirect Incomes"], ["Computer Expenses", "Indirect Expenses"], ["Office Expenses", "Indirect Expenses"], ["Bank Charges", "Indirect Expenses"], ["Interest Received", "Indirect Incomes"],
           ["Sundry Receipts", "Sundry Debtors"], ["ICICI Card 5678", "Current Liabilities"], ["SBI Card 9012", "Current Liabilities"]]
SETUP = r"""(L) => {
  const G = "Sample Traders Pvt Ltd";
  const c = newCompany({name: G, gstin: ""}); c.id = "zzcard1"; c.tallyName = G;
  c.bankAccounts = [{id: "ba1", bank: "Demo Bank", acct: "50100123454321", ifsc: "DEMO0001234", last4: "4321", ledger: "Demo Bank A/c"}];
  choiceConfirm(c, "bank:ba1", "Demo Bank A/c"); choiceConfirm(c, "postTo", G);
  S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; Store.saveCompany(c);
  window.__L = L; window.__toasts = []; window.__sent = []; window.__charges = [];
  const t0 = window.toast; window.toast = function (m){ window.__toasts.push(String(m)); return t0.apply(this, arguments); };
  Cloud.rpc = async (fn, a) => { if (fn === 'charge_usage') { window.__charges.push(a); return {ok: true, balance: 1e6}; } return null; };
  S.account = {firm: {balance: 1e6}};
  window.ensureTallyCompany = async () => G; window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true;
  window.checkBankBalance = async () => null; window.dupCopy = async () => null; window.postReconcile = () => 0; window.bankSentHeal = async () => ({n: 0, rows: []});
  Object.assign(Bridge.st, {state: "up", version: "2.5.1", tallyUp: true, open: [{name: G, port: 9000}], allowImport: true});
  Bridge.post = async (p) => { const ids = p.vouchers.map(v => v.id); window.__sent.push({ids, xml: p.vouchers.map(v => v.xml), masters: (p.masters || []).map(m => m.xml)});
    return {ok: true, company: G, results: ids.map(id => ({id, ok: true, verified: true, guid: "g-" + id, vchNumber: "V" + id})).concat((p.masters || []).map(m => ({id: m.id, ok: true})))}; };
  return true; }"""
OPEN = """(tab) => { S.coId = "zzcard1"; S.view = "company"; S.tab = tab; S.step = null; S.bank = null; render(); }"""
LEDS = """() => { const b = B(); b.ledgers = {list: window.__L.map(([name, group]) => ({name, group})), importedAt: new Date().toISOString(), live: true}; Ledgers.ver++; render(); }"""
UPLOAD = """([b64, name, type]) => { const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return uploadStatements([new File([u], name, {type})]); }"""
POSTING = """() => new Promise((ok) => { Bridge.on = () => true; Bridge.up = () => true; const p = postBankToTally(); Promise.resolve(p).then(() => setTimeout(ok, 300)); })"""

def wait(pg, js, t=20000):
    try: pg.wait_for_function("() => { try { return !!(" + js + "); } catch (e) { return false; } }", timeout=t); return True
    except Exception: return False

with sync_playwright() as p:
    br = p.chromium.launch()
    # the PDFs, printed from the layouts
    pdfs = {}
    mk = br.new_page()
    for n in ("hdfc", "icici", "sbi", "savings", "billpay"):
        mk.set_content(fx("html", n)); pdfs[n] = base64.b64encode(mk.pdf(format="A4", print_background=True)).decode()
    mk.close()
    csv = base64.b64encode(fx("csv", "hdfccsv").encode()).decode()
    ctx = br.new_context(viewport={"width": 1440, "height": 950}, device_scale_factor=2); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    E(SETUP, LEDGERS)
    shot = lambda n, sel=None: (pg.locator(sel).first.screenshot(path=os.path.join(SHOTS, n)) if sel else pg.screenshot(path=os.path.join(SHOTS, n))) if SHOTS else None
    if SHOTS: os.makedirs(SHOTS, exist_ok=True)
    def up(b64, name, type="application/pdf"):
        n0 = E("B().stmts.length"); E("window.__toasts = []"); E(UPLOAD, [b64, name, type]); wait(pg, "!B().busy && B().stmts.length > %d" % n0); pg.wait_for_timeout(900)
        return E("[...document.querySelectorAll('[data-upsay-card]')].map(e => e.dataset.upsayFile + ': ' + (e.querySelector('.up-d') || {}).innerText).concat(window.__toasts)")

    print("== 1. Purchase › Credit cards")
    E(OPEN, "invoices"); pg.wait_for_timeout(1200)
    ok(E("!!document.querySelector('[data-purchase-tabs]')") and E("document.querySelector('[data-purchase-tab=bills]').getAttribute('aria-current')") == "page", "Purchase shows Bills · Credit cards, Bills open")
    pg.click("[data-purchase-tab=cards]"); wait(pg, "document.querySelector('[data-card-empty]')"); pg.wait_for_timeout(500)
    ok(E("S.cardTab === true && S.tab === 'bank'") and E("!!document.querySelector('[data-card-empty]')") and "No credit card statement yet" in E("document.body.innerText"), "Credit cards opens, empty, with its own words")
    ok(E("document.querySelector('.tbar-title h2').innerText") == "Purchase" and E("(document.querySelector('[data-upload=bank]') || {}).innerText") == "Upload card statement", "titled Purchase, its Upload says Upload card statement")
    ok(E("[...document.querySelectorAll('#side .on, #side [aria-current=page]')].map(e => e.innerText).join(' ')").find("Purchase") >= 0, "the sidebar marks Purchase")
    shot("01-purchase-credit-cards-empty.png")
    E(LEDS)
    say = up(pdfs["sbi"], "sbi-card-oct.pdf")
    acc = E("JSON.parse(JSON.stringify(CO().bankAccounts.find(a => a.last4 === '9012') || null))")
    ok(acc and acc["kind"] == "card", "uploaded here: the SBI Card ··9012 is a credit card at once (%s)" % (acc and acc.get("kind")))
    ok(E("B().rows.length") == 7 and E("curStmt().kind") == "card" and E("B().rows.every(r => r.balance === null)"), "its 7 lines read by the card reader, no balance (%s)" % E("B().rows.length"))
    ok(E("!!document.querySelector('[data-card-ledger]')") and "Which Tally ledger is this credit card?" in E("document.querySelector('[data-card-ledger]').innerText"), "asked for the card's Tally ledger (a liability)")
    ok(not E("[...document.querySelectorAll('.bs-grid thead th')].some(t => /Balance/.test(t.innerText))") and E("[...document.querySelectorAll('.bs-grid thead th')].some(t => /Charge/.test(t.innerText))"), "the lines have Charge and Credit, no Balance column")
    E("() => { bankConfirmAccLedger(CO().bankAccounts.find(a => a.last4 === '9012').id, 'SBI Card 9012'); }"); pg.wait_for_timeout(400)
    # (H1) a bank statement paying a card, uploaded in Credit cards by mistake: read as the bank statement it is, said
    n0 = E("CO().bankAccounts.length")
    up(pdfs["billpay"], "current-oct.pdf")
    accs = E("CO().bankAccounts.map(a => [a.last4, a.kind || ''])")
    ok(not any(a[0] == "1234" for a in accs) and E("B().cardSay && B().cardSay.file") == "current-oct.pdf", "(H1) a current account statement paying a card (CC BILLPAY 4375XXXXXXXX1234), uploaded in Credit cards: not read as a card, no card account made (%s)" % accs)
    E("() => { S.cardTab = false; goClient('bank'); }"); wait(pg, "S.tab === 'bank' && !S.cardTab"); pg.wait_for_timeout(500)
    ok(E("curStmt() && B().rows.length === 3 && B().rows.every(r => r.balance !== null)"), "it is on the Bank page, its 3 lines with their balances")
    E("() => { B().stmts.filter(s => s.fileName === 'current-oct.pdf').forEach(s => { B().stmts = B().stmts.filter(x => x !== s); }); CO().bankAccounts = CO().bankAccounts.filter(a => a.last4 !== '7788'); B().cur = null; B().rows = []; B().cardSay = null; saveBank({stmts: true}); render(); }")
    E("() => { S.cardTab = true; render(); }"); pg.wait_for_timeout(500)

    print("== 2. a card statement uploaded on the Bank page")
    pg.click("#side >> text=Bank"); wait(pg, "S.tab === 'bank' && !S.cardTab && B() && !B().loading"); pg.wait_for_timeout(600)
    ok(not E("B().cur && curStmt() && curStmt().acctId === CO().bankAccounts.find(a => a.last4 === '9012').id") and "No bank statement yet" in E("document.body.innerText"), "the Bank page does not show the card's statement")
    say = up(pdfs["hdfc"], "hdfc-card-oct.pdf")
    acc = E("JSON.parse(JSON.stringify(CO().bankAccounts.find(a => a.last4 === '1234') || null))")
    ok(acc and acc["kind"] == "card?", "recognised from its title: asked, not decided (%s)" % (acc and acc.get("kind")))
    ask = E("(document.querySelector('[data-card-ask]') || {}).innerText || ''")
    ok("Is HDFC Bank ··1234 a credit card?" in ask and "Credit Card Statement" in ask and "Purchase › Credit cards" in ask, "the question says why: %s" % ask.replace("\n", " ")[:220])
    ok(any("look like a credit card" in t or "looks like a credit card" in t for t in say), "the upload's answer says it too (%s)" % say[:2])
    ok(not E("document.querySelector('[data-bank-ledger]')"), "no bank ledger asked for meanwhile")
    shot("02-bank-upload-recognition-question.png")
    E("() => { B().rows.forEach(r => { r.ledger = 'Office Expenses'; r.state = 'ready'; }); window.__sent = []; window.__toasts = []; render(); }")
    E(POSTING)
    ok(E("window.__sent.length") == 0 and any("first say whether HDFC Bank ··1234 is a credit card" in t for t in E("window.__toasts")), "nothing is posted until answered (%s)" % E("window.__toasts")[-1:])
    E("() => { B().rows.forEach(r => { r.ledger = ''; r.state = 'attention'; r.userSet = false; }); suggestAll(B().rows); render(); }")
    pg.click("[data-card-yes]"); wait(pg, "S.cardTab && curStmt() && curStmt().acctId === CO().bankAccounts.find(a => a.last4 === '1234').id"); pg.wait_for_timeout(800)
    ok(E("CO().bankAccounts.find(a => a.last4 === '1234').kind") == "card" and E("S.cardTab") and E("document.querySelector('.tbar-title h2').innerText") == "Purchase", "Yes: a credit card, its statement now in Purchase › Credit cards")
    ok(len(E("[...document.querySelectorAll('.bk-stmtsel option')]")) == 2 and all(("1234" in o or "9012" in o or "SBI" in o or "HDFC" in o) for o in E("[...document.querySelectorAll('.bk-stmtsel option')].map(o => o.textContent)")), "Credit cards lists the cards' statements only (%s)" % E("[...document.querySelectorAll('.bk-stmtsel option')].map(o => o.textContent)"))
    E("window.__sent = []"); pg.fill(".card-led-name", "HDFC Credit Card 1234"); pg.click("[data-card-ledger-new]"); pg.wait_for_timeout(600)
    made = [m for s in E("window.__sent") for m in s["masters"]]
    ok(any("HDFC Credit Card 1234" in m and "<PARENT>Current Liabilities</PARENT>" in m for m in made), "Tally connected: the new ledger is made in Tally at once, under Current Liabilities")
    nl = E("JSON.parse(JSON.stringify(B().newLed))")
    ok(any(l["name"] == "HDFC Credit Card 1234" and l["group"] == "Current Liabilities" for l in nl) and E("choiceGet(CO(), 'bank:' + CO().bankAccounts.find(a => a.last4 === '1234').id).state") == "confirmed", "the card's ledger made under Current Liabilities and confirmed (%s)" % nl)

    print("== 3. the card's lines")
    E("() => { suggestAll(B().rows); B().filter = 'all'; saveBank({rows: true}); render(); }"); pg.wait_for_timeout(600)
    rows = E("B().rows.map(r => [r.narr, r.debit, r.credit, r.ledger, r.state, r.vtype])")
    led = lambda n: next((r for r in rows if r[0].startswith(n)), [None] * 6)
    ok(len(rows) == 10, "10 lines (%d)" % len(rows))
    ok(led("ANNUAL FEE")[3] == "Credit Card Charges" and led("IGST @18% ON ANNUAL FEE")[3] == "Input IGST" and led("FINANCE CHARGES")[3] == "Finance Charges" and led("LATE PAYMENT FEE")[3] == "Late Payment Fees" and led("IGST ON LATE")[3] == "Input IGST",
       "fees, GST on fees, finance charges, late fees: suggested to the client's ledgers (%s)" % [led(n)[3] for n in ("ANNUAL FEE", "IGST @18%", "FINANCE", "LATE PAYMENT", "IGST ON LATE")])
    ok(led("NEFT PAYMENT RECEIVED")[3] == "Demo Bank A/c" and led("NEFT PAYMENT RECEIVED")[5] == "Payment" and led("ANNUAL FEE")[5] == "Journal", "the payment of the card: from Demo Bank A/c (a Payment); a fee: a Journal")
    figs = E("(document.querySelector('[data-card-figs]') || {}).innerText || ''")
    ok("Total due" in figs and "14,570.40" in figs and "04-Nov-2026" in figs and "730" in figs and "✓" in figs, "the statement's figures: total due 14,570.40 (adds up ✓), due 04-Nov, minimum 730 (%s)" % figs.replace("\n", " "))
    shot("03-card-lines-review.png")

    print("== 4. the savings statement, the payment posted once, the card's vouchers")
    pg.click("#side >> text=Bank"); wait(pg, "S.tab === 'bank' && !S.cardTab"); pg.wait_for_timeout(500)
    say = up(pdfs["savings"], "demo-bank-oct.pdf")
    ok(E("curStmt().acctId") == "ba1" and E("B().rows.length") == 5 and E("B().rows.every(r => r.balance !== null)") and not E("document.querySelector('[data-card-ask]')"), "the savings statement with a linked card box: a bank statement of Demo Bank ··4321, 5 lines with balances, nothing asked")
    pay = E("JSON.parse(JSON.stringify(B().rows.find(r => /HDFC CARD 1234/.test(r.narr))))")
    ok(pay["ledger"] == "HDFC Credit Card 1234" and pay["debit"] == 14570.4, "its line paying the card is suggested to the card's ledger (%s)" % pay["ledger"])
    E("() => { const r = B().rows.find(r => /HDFC CARD 1234/.test(r.narr)); r.state = 'ready'; r.userSet = true; B().rows.filter(x => x !== r).forEach(x => { x.state = 'ignored'; }); window.__sent = []; render(); }")
    E(POSTING); wait(pg, "!B().busy"); pg.wait_for_timeout(500)
    sent = E("window.__sent")
    ok(len(sent) == 1 and len(sent[0]["ids"]) == 1 and E("B().rows.find(r => /HDFC CARD 1234/.test(r.narr)).state") == "sent", "the bank side posted first (%s)" % [s["ids"] for s in sent])
    x0 = sent[0]["xml"][0] if sent else ""
    if "<VOUCHERTYPENAME>Payment" not in x0: print(x0)
    ok("<VOUCHERTYPENAME>Payment</VOUCHERTYPENAME>" in x0 and "<LEDGERNAME>HDFC Credit Card 1234</LEDGERNAME>\n<ISDEEMEDPOSITIVE>Yes" in x0 and "<LEDGERNAME>Demo Bank A/c</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No" in x0, "as the bank posts it: a Payment, the card Dr, the bank Cr")
    E("() => { S.cardTab = false; goClient('bills'); }"); wait(pg, "S.tab === 'invoices'"); pg.wait_for_timeout(400)
    pg.click("[data-purchase-tab=cards]"); wait(pg, "S.cardTab && B() && curStmt()"); pg.wait_for_timeout(600)
    say = up(csv, "hdfc-card-nov.csv", "text/csv")
    ok(E("curStmt().kind") == "card" and E("B().rows.length") == 3 and E("curStmt().dupRows") == 2, "the card's next statement (a sheet): read as the card's, the 2 lines already uploaded skipped, 3 added (%s, %s)" % (E("B().rows.length"), E("curStmt().dupRows")))
    ok(any("already uploaded" in t for t in say), "said plainly (%s)" % say[:1])
    E("() => { B().rows.forEach(r => { if (!r.ledger) r.ledger = 'Office Expenses'; r.state = 'ready'; r.userSet = true; r.vtype = vtypeFor(r, r.ledger); }); window.__sent = []; window.__toasts = []; render(); }")
    # (M3) a Tally file first: the same pairing as a posting (the paid line is In Tally, not in the file)
    E("() => { window.__files = []; window.saveFile = async (name, blob) => { window.__files.push(await blob.text()); return true; }; window.__sv = B().rows.map(r => [r.id, r.state, r.sentAt]); }")
    E("() => { Bridge.on = () => false; return exportBankXml(B().rows.filter(r => /PAYMENT RECEIVED/.test(r.narr)).map(r => r.id)); }"); pg.wait_for_timeout(600)
    ok(E("B().rows.find(r => /PAYMENT RECEIVED/.test(r.narr)).state") == "intally" and E("window.__files.length") == 0, "(M3) Create Tally file pairs as posting does: the paid line is In Tally, no file made for it")
    E(POSTING); wait(pg, "!B().busy"); pg.wait_for_timeout(600)
    sent = E("window.__sent"); st = E("B().rows.map(r => [r.narr, r.state, r.tallyHow || ''])")
    pp = next((r for r in st if r[0].startswith("NEFT PAYMENT RECEIVED")), None)
    ok(pp and pp[1] == "intally" and "Demo Bank ··4321" in pp[2], "the card's payment line is In Tally already, from the bank statement: not posted again (%s)" % pp)
    ok(len(sent) == 1 and len(sent[0]["ids"]) == 2 and E("B().rows.filter(r => r.state === 'sent').length") == 2, "the other 2 lines posted (%s)" % [s["ids"] for s in sent])
    xs = sent[0]["xml"] if sent else []
    ok(all("<VOUCHERTYPENAME>Journal</VOUCHERTYPENAME>" in x and "<LEDGERNAME>HDFC Credit Card 1234</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No" in x and "BANKALLOCATIONS" not in x for x in xs) and len(xs) == 2, "each charge a Journal: the expense Dr, the card's ledger Cr, no bank allocation")
    ok(any("already in Tally from the other statement" in t for t in E("window.__toasts")), "and it is said (%s)" % E("window.__toasts")[:2])
    E("() => { B().filter = 'all'; render(); }"); pg.wait_for_timeout(400)
    shot("04-card-posting-result.png")
    # (re-review #1) two lines that could be one payment posted from the bank: asked; "Post anyway" sends both
    E("""() => { const b = B(), r0 = b.rows.find(r => /PAYMENT RECEIVED/.test(r.narr)); const c = CO(); c.cardPaidUsed = {};
      const mk = (i, d) => Object.assign(JSON.parse(JSON.stringify(r0)), {id: b.cur + '-x' + i, fp: 'fp-x' + i, date: d, state: 'ready', userSet: true, tallyHow: '', cardPair: undefined, goneSent: undefined});
      b.rows.push(mk(1, '2026-10-18'), mk(2, '2026-10-19')); window.__sent = []; render(); }""")
    E("() => { setTimeout(() => postBankToTally(B().rows.filter(r => /-x\\d$/.test(r.id)).map(r => r.id)), 0); }")
    asked = wait(pg, "document.querySelector('#confirmBox [data-cbx=yes]')", 8000)
    txt = E("(document.querySelector('#confirmBox') || {}).innerText || ''")
    ok(asked and "may be in Tally already" in txt and "Post anyway" in txt, "(#1) the press asks: %s" % txt.replace("\n", " ")[:160])
    if asked: pg.click("#confirmBox [data-cbx=yes]")
    wait(pg, "!B().busy && window.__sent.length"); pg.wait_for_timeout(600)
    ids = [i for s in E("window.__sent") for i in s["ids"]]
    ok(len([i for i in ids if "-x" in i]) == 2, "(#1) Post anyway: both lines sent (%s)" % ids)

    print("== 5. as before")
    pg.click("#side >> text=Bank"); wait(pg, "S.tab === 'bank' && !S.cardTab"); pg.wait_for_timeout(500)
    ok(E("curStmt() && curStmt().acctId") == "ba1" and E("[...document.querySelectorAll('.bs-grid thead th')].some(t => /Balance/.test(t.innerText))") and not E("document.querySelector('[data-purchase-tabs]')"), "the Bank page: Demo Bank's statement, its Balance column, no Purchase row")
    ok(E("!!document.querySelector('[data-card-mark]')") and "This account is a credit card" in E("document.querySelector('[data-card-mark]').textContent"), "More offers 'This account is a credit card' for an account read as a bank's (asked before it moves)")
    ok(E("document.querySelector('.tbar-title h2').innerText") == "Bank" and E("(document.querySelector('[data-upload=bank]') || {}).innerText") == "Upload statement", "titled Bank, Upload statement, as before")
    E("() => { S.cardTab = false; goClient('bills'); }"); wait(pg, "S.tab === 'invoices'"); pg.wait_for_timeout(500)
    ok(E("!S.cardTab") and E("(document.querySelector('[data-upload=bills]') || {}).innerText") == "Upload bills", "Purchase opens on Bills, as before")
    shot("05-purchase-bills-tabs.png")
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
print("\n" + ("all passed" if not fails else "%d FAILED" % len(fails)))
raise SystemExit(1 if fails else 0)
