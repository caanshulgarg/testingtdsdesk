"""python3 run_upload_say2.py - Bank > Upload statement, the review of next-fix-upload-say (04-Dec-2026). Made-up files only
(tests/upload_say_files.py make() and make_more(): never a real document). The client Sample Works Pvt Ltd has one
account (ICICI Bank ..4321) and its September statement; another client of the firm owns Axis Bank ..7777.
 1. a real statement is never refused for a word of its heading or of a narration: a salary account and a stamp vendor's
    account printed without a balance on each line; CSV exports in whole rupees whose narrations say "invoice no",
    "GSTR3B" or "salary ... net pay" (all read and added, as before the branch);
 2. a file called not a bank statement always has a way through: "It is a bank statement: read it" (a sheet: read as
    found; a PDF: one plain card with the best reader, nothing sent before the press);
 3. a 35 MB text statement is read; a file over 100 MB is said too big;
 4. a savings statement whose heading says "Linked Loan Account : None" is not called a loan statement;
 5. a Tally ledger with a running balance, a party ledger (Vch Type) and a fixed deposit advice are asked about once
    before anything is added (Cancel adds nothing, said in a card);
 6. the account question by keyboard (Enter on "Not ...'s" adds nothing; on "It is ICICI ..4321" adds it there); "It is
    ICICI ..4321" is remembered for that account; two files of one new account, "don't add" asked once;
 7. "Add it to <other client>": pressed twice (a slow charge) files and charges once; no "Open <client>" before it is
    added; the card stays when the person leaves Bank and comes back, and when the client is switched while asked;
 8. an upload that ends with a toast only (a question cancelled elsewhere) still gets its card;
 9. two files no reader follows: one card each, at once and one after the other; the card is plain (one sentence,
    "Nothing was added", no greyed-out readers, one Dismiss) and announced;
10. a scanned statement whose table the free reader cannot read: nothing sent to Google OCR or Claude before Read it;
11. ten uploads one after another: the earlier answers folded into one line, Dismiss all at the top;
12. uploadStatements says per file what happened, for the assistant and the inbox (another client's account named).
Screenshots (new look, 1500 x 940) to UPSAY_SHOTS when set.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say2.py [number ...]"""
import os, re, sys, time, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_say_files
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UPSAY2_PORT") or 8699)
SHOTS = os.environ.get("UPSAY_SHOTS", "")
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def shot(pg, name):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

D = tempfile.mkdtemp(prefix="upsay2-")
F = upload_say_files.make(D); F.update(upload_say_files.make_more(D))
OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = r"""async (tab) => {
  const o = newCompany({name: "Made-up Other Traders", gstin: "09ZZZPO1234Z1Z5"}); o.id = "cOther"; o.bankAccounts = [{id: "ox", bank: "Axis Bank", acct: "917020047777", last4: "7777", ifsc: "UTIB0007777", ledger: "Axis Bank"}]; S.companies[o.id] = o;
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain"; c.bankAccounts = [{id: "a1", bank: "ICICI Bank", acct: "000401004321", last4: "4321", ifsc: "ICIC0004321", ledger: "ICICI Bank"}];
  choiceConfirm(c, "bank:a1", "ICICI Bank");
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  const raw = (d, dr, cr, bal, narr) => ({date: d, valueDate: "", narr, ref: "", page: 1, debit: dr, credit: cr, balance: bal});
  const k = bankNewRows([raw("2026-09-02", 500, 0, 9500, "NEFT DR ALPHA SUPPLIES"), raw("2026-09-05", 0, 800, 10300, "UPI/CR/4242/BETA BUYER/b@ok")], c.bankAccounts[0], {}, [], "s1", c.name);
  await BankDB.set("stmt:cMain:s1", k.rows); await BankDB.set("keys:cMain", k.nk);
  await BankDB.set("stmts:cMain", [{id: "s1", acctId: "a1", bank: "ICICI Bank", acct: "000401004321", from: "2026-09-01", to: "2026-09-30", n: 2, fileName: "icici-sep.pdf", uploadedAt: "2026-10-03T10:00:00Z"}]);
  window.__paid = []; window.charge = async (...a) => { window.__paid.push("charge:" + a[0] + ":" + a[1]); return true; };
  S.bank = null; await loadBank(c.id); await openStatement("s1", true); if (tab) S.nlBankTab = tab; render(); return true; }"""
STATE = """async () => { const c = S.companies.cMain, b = B();
  return {accts: (c.bankAccounts || []).map(a => a.acct), stmts: (((b && b.cid === 'cMain') ? b.stmts : await BankDB.get('stmts:cMain')) || []).map(s => s.acctId + ':' + s.fileName), other: ((await BankDB.get('stmts:cOther')) || []).map(s => s.fileName)}; }"""
LINES = """async (file) => { const s = ((await BankDB.get('stmts:cMain')) || []).concat(B().stmts || []).find(x => x.fileName === file); return s ? ((await BankDB.get('stmt:cMain:' + s.id)) || []).length : -1; }"""
WATCH = """() => { const q = s => [...document.querySelectorAll(s)];
  const t = document.getElementById('toast');
  return {prog: q('[data-upsay-prog]').map(e => e.innerText.replace(/\\s+/g, ' ').trim()), cards: q('[data-upsay-card]').map(e => ({kind: e.dataset.upsayCard, file: e.dataset.upsayFile, text: e.innerText.replace(/\\s+/g, ' ').trim()})),
    modal: (document.querySelector('#confirmBox[style*=flex] h2') || {}).innerText || '', busy: !!(B() && B().busy), toast: t && !t.classList.contains('hidden') ? t.innerText : '',
    sum: (document.querySelector('[data-upsay-sum]') || {}).innerText || ''}; }"""
# the paid readers watched (stubbed: no reading service is called): Claude, Google OCR, FinCom's AI for a sheet's columns
SPY = r"""(claude) => { S.engine = S.engine || {}; S.readBlocked = false; window.googleAvailable = () => true; window.googleReady = () => true; window.claudeReady = () => true;
  window.__claude = 0;
  window.claudeStatement = async (file, progress) => { window.__paid.push("claude:" + file.name); window.__claude++;
    for (let p = 1; p <= 2; p++){ if (progress) progress("Claude: page " + p + " of 2…"); await new Promise(r => setTimeout(r, 300)); }
    if (claude !== "ok") throw {code: "timeout"};
    const rows = [["2026-06-02", 400, 0, 9600], ["2026-06-09", 0, 1200, 10800], ["2026-06-16", 300, 0, 10500]].map(([d, dr, cr, bal], i) => ({date: d, valueDate: "", narr: "MADE UP LINE " + i, ref: "", page: 1, debit: dr, credit: cr, balance: bal}));
    return {rows, meta: {acct: "000401004321", bank: "ICICI Bank", ifsc: "ICIC0004321", opening: 10000, closing: 10500}, cut: null, paid: 2}; };
  const ps = window.parseScannedStatement; window.parseScannedStatement = async (file, progress, eng) => { if (eng === "google"){ window.__paid.push("google:" + file.name); return []; } return ps(file, progress, eng); };
  return registersLoad().then(() => { window.AiCols.bank = async () => { window.__paid.push("aicols"); throw new Error("stub"); }; }); }"""

def page(br, look="on", w=1500, h=940):
    ctx = br.new_context(viewport={"width": w, "height": h})
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % look)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app')", timeout=30000); pg.wait_for_timeout(500)
    return ctx, pg

def setup(br, tab="stmts", look="on", w=1500, h=940, spy=None):
    ctx, pg = page(br, look, w, h); pg.evaluate(SEED, tab); pg.wait_for_timeout(600)
    if spy: pg.evaluate(SPY, spy)
    return ctx, pg

def upload(pg, names, answer=None, limit=120):
    """Upload the files; answer(pg, title) answers each question (else Cancel). Returns what the page showed."""
    pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", [F[n] for n in names])
    return watch(pg, names, answer, limit)

def watch(pg, names, answer=None, limit=120):
    t0, asked, quiet = time.time(), [], 0
    while time.time() - t0 < limit:
        w = pg.evaluate(WATCH)
        if w["modal"]:
            asked.append(pg.inner_text("#confirmBox").replace("\n", " "))
            if answer: answer(pg, w["modal"])
            else: pg.click("#confirmBox [data-cbx=no]")
            pg.wait_for_timeout(300); continue
        done = not w["busy"] and not w["prog"] and all(any(c["file"] == n for c in w["cards"]) for n in names)
        quiet = quiet + 1 if done or (not w["busy"] and time.time() - t0 > 15) else 0
        if quiet >= 3: break
        pg.wait_for_timeout(100)
    w = pg.evaluate(WATCH); w["asked"] = asked
    return w

def mine(w, name): return [c for c in w["cards"] if c["file"] == name]
def yes(pg, t): pg.click("#confirmBox [data-cbx=yes]")
def paid(pg): return [x for x in pg.evaluate("window.__paid || []") if not x.startswith("charge:")]
def press(pg, file, i=0):
    pg.click("[data-upsay-file='%s'] [data-upsay-act='%d']" % (file, i))
def idle(pg, t=60):
    pg.wait_for_function("() => !B().busy && !document.querySelector('#confirmBox[style*=flex]')", timeout=t * 1000); pg.wait_for_timeout(500)

PARTS = {}
def part(f): PARTS[f.__name__.split("_")[0][1:]] = f; return f

@part
def p1_real_statements(br):
    print("1. real statements are never refused for a word of their heading or of a narration")
    for name, n in [("sbi-salary-account.pdf", 11), ("canara-stamp-vendor.pdf", 11)]:
        ctx, pg = setup(br)
        w = upload(pg, [name], answer=yes); cs = mine(w, name)
        ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "lines read" in cs[0]["text"] and not re.search(r"salary sheet|registry|deed", cs[0]["text"]), "%s: read and added, nothing said about salary sheets or deeds (%s)" % (name, [c["kind"] + " | " + c["text"][:200] for c in cs]))
        ok(pg.evaluate(LINES, name) >= n, "%s: its %d lines are added (%s)" % (name, n, pg.evaluate(LINES, name)))
        ctx.close()
    for name in ["csv-rupees-invoice.csv", "csv-rupees-gst.csv", "csv-rupees-salary.csv"]:
        ctx, pg = setup(br)
        w = upload(pg, [name], answer=yes); cs = mine(w, name)
        ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "12 lines read" in cs[0]["text"], "%s (whole rupees, a narration with another document's words): 12 lines read (%s)" % (name, [c["kind"] + " | " + c["text"][:200] for c in cs]))
        ok(pg.evaluate(LINES, name) == 12, "%s: 12 lines added to the client's account (%s)" % (name, pg.evaluate(LINES, name)))
        ctx.close()

@part
def p2_way_through(br):
    print("2. a file called not a bank statement always has a way through, at the person's press")
    ctx, pg = setup(br)
    w = upload(pg, ["ledger-export.xlsx"]); cs = mine(w, "ledger-export.xlsx")
    links = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-card=not] [data-upsay-act]')].map(b => b.innerText)")
    ok(cs and cs[0]["kind"] == "not" and any(re.match(r"It is a bank statement: read it", x) for x in links), "a sheet called not a statement offers 'It is a bank statement: read it' (%s)" % links)
    i = next((k for k, x in enumerate(links) if x.startswith("It is a bank statement")), 0)
    press(pg, "ledger-export.xlsx", i); idle(pg); w = pg.evaluate(WATCH); cs = mine(w, "ledger-export.xlsx")
    ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "2 lines read" in cs[0]["text"], "pressed: the sheet is read as FinCom found it (%s)" % [c["kind"] + " | " + c["text"][:160] for c in cs])
    ok(not paid(pg), "nothing sent to a paid reader (%s)" % paid(pg))
    ctx.close()
    ctx, pg = setup(br, spy="ok")
    w = upload(pg, ["sale-deed.pdf"]); cs = mine(w, "sale-deed.pdf")
    links = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-card=not] [data-upsay-act]')].map(b => b.innerText)")
    shot(pg, "6-not-a-statement-way-through")
    ok(cs and cs[0]["kind"] == "not" and any(x.startswith("It is a bank statement: read it") for x in links), "a text PDF called not a statement offers 'It is a bank statement: read it' (%s)" % links)
    ok(not paid(pg), "nothing sent to a paid reader before a press (%s)" % paid(pg))
    i = next((k for k, x in enumerate(links) if x.startswith("It is a bank statement")), 0)
    press(pg, "sale-deed.pdf", i); idle(pg); w = pg.evaluate(WATCH); cs = mine(w, "sale-deed.pdf")
    acts = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"sale-deed.pdf\"] button')].map(b => b.innerText)")
    ok(len(cs) == 1 and cs[0]["kind"] == "unread" and any(re.match(r"Read it with Claude", x) for x in acts), "pressed: no free reader finds lines, one plain card offers 'Read it with Claude' (%s; %s)" % ([c["text"][:200] for c in cs], acts))
    ok(pg.evaluate("window.__claude") == 0, "still nothing sent to Claude before that press")
    j = next((k for k, x in enumerate(pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"sale-deed.pdf\"] [data-upsay-act]')].map(b => b.innerText)")) if x.startswith("Read it with Claude")), 0)
    press(pg, "sale-deed.pdf", j); idle(pg); cs = mine(pg.evaluate(WATCH), "sale-deed.pdf")
    ok(pg.evaluate("window.__claude") == 1 and cs and cs[0]["kind"] == "ok" and "3 lines read" in cs[0]["text"], "'Read it with Claude' reads it and adds it (%s)" % [c["text"][:120] for c in cs])
    ctx.close()

@part
def p3_size(br):
    print("3. sizes")
    ctx, pg = setup(br)
    w = upload(pg, ["icici-35mb.pdf"], limit=240); cs = mine(w, "icici-35mb.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "12 lines read" in cs[0]["text"], "a 35 MB text statement is read (%s)" % [c["kind"] + " | " + c["text"][:160] for c in cs])
    w = upload(pg, ["huge-scan.pdf"]); cs = mine(w, "huge-scan.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "big" and "101 MB" in cs[0]["text"] and "up to 100 MB" in cs[0]["text"], "a 101 MB file is said too big (%s)" % [c["text"][:200] for c in cs])
    ctx.close()

@part
def p4_linked_loan(br):
    print("4. the kind of statement comes from its title, not from any line of the heading")
    ctx, pg = setup(br)
    w = upload(pg, ["icici-linked-loan-none.pdf"]); cs = mine(w, "icici-linked-loan-none.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "loan account statement" not in cs[0]["text"].lower(), "'Linked Loan Account : None': not called a loan statement (%s)" % [c["text"][:200] for c in cs])
    r = pg.evaluate("""() => { const look = lines => { const d = {textChars: 999}; bankLook(d, [{items: lines.map((s, i) => ({s, x: 10, y: 800 - i * 20, h: 9}))}]); return d.look.kind; };
      return [look(['HDFC BANK', 'Product : Invoice Discounting Current Account', 'Account No : 50100012344321', 'Date Narration Withdrawal Deposit Balance', '01/10/2026 NEFT CR ALPHA 1,000.00 11,000.00']),
              look(['SBI', 'Account Type : Salary Account', 'Gross interest : 120.00', 'Date Narration Withdrawal Deposit Balance', '01/10/2026 NEFT CR ALPHA 1,000.00 11,000.00']),
              look(['AXIS BANK', 'LOAN ACCOUNT STATEMENT', 'Loan A/c No : 912345672345', 'Date Particulars EMI Principal Interest Balance', '01/10/2026 EMI 1,000.00 11,000.00'])]; }""")
    ok(r[0] == "" and r[1] == "" and r[2] == "loan", "a heading's 'Product : Invoice Discounting', 'Gross interest' name no kind; a loan account's own columns do (%s)" % r)
    ctx.close()

@part
def p5_ask(br):
    print("5. ledgers, cash books and an FD advice are asked about before anything is added")
    # (a cash book not laid out as Tally prints it, whose lines carry a running balance, is added: fourth review)
    for name, words in [("tally-ledger-running.xlsx", "ledger exported from Tally"), ("party-ledger.pdf", "ledger"), ("fd-advice.pdf", "fixed deposit")]:
        ctx, pg = setup(br)
        b0 = pg.evaluate(STATE)
        w = upload(pg, [name], answer=(lambda pg, t: (shot(pg, "5-ledger-question"), pg.click("#confirmBox [data-cbx=no]"))) if name.startswith("tally") else None); cs = mine(w, name)
        ok(w["asked"] and words in w["asked"][0] and "Add it as a bank statement anyway?" in w["asked"][0], "%s: asked once before adding (%s)" % (name, w["asked"][:1]))
        ok(len(cs) == 1 and cs[0]["kind"] in ("not", "notadded") and "Nothing was added" in cs[0]["text"] and pg.evaluate(STATE) == b0, "%s: Cancel adds nothing, said in a card (%s)" % (name, [c["text"][:160] for c in cs]))
        ctx.close()
    ctx, pg = setup(br)
    w = upload(pg, ["tally-ledger-running.xlsx"], answer=yes); cs = mine(w, "tally-ledger-running.xlsx")
    ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "12 lines read" in cs[0]["text"], "'Add it as a bank statement' adds it (%s)" % [c["text"][:160] for c in cs])
    ctx.close()

@part
def p6_accounts(br):
    print("6. the account question: keyboard, remembered, asked once for two files")
    for which in ["no", "a1"]:
        ctx, pg = setup(br); b0 = pg.evaluate(STATE)
        pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", [F["hdfc-1234-oct.pdf"]])
        pg.wait_for_selector("#confirmBox[style*=flex] [data-up-pick=%s]" % which, timeout=60000)
        pg.focus("#confirmBox [data-up-pick=%s]" % which); pg.keyboard.press("Enter"); idle(pg); a = pg.evaluate(STATE)
        if which == "no": ok(a == b0, "Enter on the focused 'Not Sample Works Pvt Ltd’s - don’t add' adds nothing (%s)" % a)
        else: ok(a["accts"] == b0["accts"] and len(a["stmts"]) == 2 and a["stmts"][-1].startswith("a1:"), "Enter on the focused 'It is ICICI Bank ··4321' adds it there, no new account (%s)" % a)
        ctx.close()
    ctx, pg = setup(br)
    upload(pg, ["hdfc-1234-oct.pdf"], answer=lambda pg, t: pg.click("#confirmBox [data-up-pick=a1]"))
    w = upload(pg, ["hdfc-1234-nov.pdf"], answer=lambda pg, t: pg.click("#confirmBox [data-cbx=no]")); a = pg.evaluate(STATE)
    acc = pg.evaluate("() => S.companies.cMain.bankAccounts[0]")
    ok(not w["asked"] and a["stmts"][-1] == "a1:hdfc-1234-nov.pdf", "'It is ICICI Bank ··4321' is remembered: the next month of HDFC ··1234 goes there unasked (%s; %s)" % (w["asked"][:1], a["stmts"]))
    ok(acc["acct"] == "000401004321" and acc["bank"] == "ICICI Bank", "the account keeps its own number and bank (%s %s)" % (acc["acct"], acc["bank"]))
    ctx.close()
    ctx, pg = setup(br); b0 = pg.evaluate(STATE)
    w = upload(pg, ["hdfc-1234-oct.pdf", "hdfc-1234-nov.pdf"], answer=lambda pg, t: pg.click("#confirmBox [data-up-pick=no]"))
    ok(len(w["asked"]) == 1 and pg.evaluate(STATE) == b0 and all(len(mine(w, n)) == 1 and mine(w, n)[0]["kind"] == "notadded" for n in ["hdfc-1234-oct.pdf", "hdfc-1234-nov.pdf"]),
       "two files of one new account, 'don't add': asked once, a card for each, nothing added (asked %d; %s)" % (len(w["asked"]), [c["file"] + ":" + c["kind"] for c in w["cards"]]))
    ctx.close()

@part
def p7_other_client(br):
    print("7. another client's account")
    ctx, pg = setup(br)
    w = upload(pg, ["axis-7777-other-client.pdf"]); cs = mine(w, "axis-7777-other-client.pdf")
    acts = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-card=other] [data-upsay-act]')].map(b => b.innerText)")
    shot(pg, "7-another-client")
    ok(acts == ["Add it to Made-up Other Traders"], "before it is added, the card's one button adds it there (no 'Open <client>' that drops it): %s" % acts)
    pg.evaluate("() => { goClient('sales'); }"); pg.wait_for_timeout(800); pg.evaluate("() => { goClient('bank'); }"); pg.wait_for_timeout(1500)
    ok(pg.evaluate(WATCH)["cards"][:1] and pg.evaluate(WATCH)["cards"][0]["kind"] == "other", "the card is still there after Sales and back (%s)" % [c["kind"] for c in pg.evaluate(WATCH)["cards"]])
    pg.evaluate("() => { window.__paid = []; window.charge = async (...a) => { window.__paid.push('charge:' + a[0]); await new Promise(r => setTimeout(r, 1500)); return true; }; }")
    press(pg, "axis-7777-other-client.pdf"); pg.wait_for_timeout(150)
    try: press(pg, "axis-7777-other-client.pdf")
    except Exception: pass
    pg.wait_for_timeout(5000); a = pg.evaluate(STATE)
    ok(a["other"] == ["axis-7777-other-client.pdf"] and pg.evaluate("window.__paid.length") == 1, "pressed twice while the charge is slow: filed once, charged once (%s; %s)" % (a["other"], pg.evaluate("window.__paid")))
    ctx.close()
    # the client switched while the account question is open: the answer's card is on the uploading client's page
    ctx, pg = setup(br)
    pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", [F["hdfc-1234-oct.pdf"]])
    pg.wait_for_selector("#confirmBox[style*=flex] h2", timeout=60000)
    pg.evaluate("() => openCompany('cOther').then(() => { S.tab = 'bank'; render(); })"); pg.wait_for_timeout(1500)
    pg.click("#confirmBox [data-cbx=yes]"); pg.wait_for_timeout(4000)
    pg.evaluate("() => openCompany('cMain').then(() => { S.tab = 'bank'; render(); })"); pg.wait_for_timeout(2500)
    cs = mine(pg.evaluate(WATCH), "hdfc-1234-oct.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "ok", "client switched while asked: back on the uploading client, its answer is there (%s)" % [c["kind"] + " | " + c["text"][:120] for c in cs])
    ctx.close()

@part
def p8_safety(br):
    print("8. an upload that ends with a toast only still gets its card")
    ctx, pg = setup(br)
    pg.evaluate("() => { window.bankSayAccount = async (b, co, file) => { toast(file.name + ' was not added: no account was chosen.'); return null; }; }")
    w = upload(pg, ["hdfc-1234-oct.pdf"]); cs = mine(w, "hdfc-1234-oct.pdf")
    ok(len(cs) == 1 and "No account was chosen" in cs[0]["text"] and "Nothing was added" in cs[0]["text"] and cs[0]["text"].count("hdfc-1234-oct.pdf") == 1, "a card with what the toast said, the file named once (%s)" % [c["kind"] + " | " + c["text"][:160] for c in cs])
    ctx.close()

@part
def p9_unread(br):
    print("9. files no reader follows: one plain card each")
    ctx, pg = setup(br)
    w = upload(pg, ["odd-export-1.csv", "odd-export-2.csv"])
    ok(len(mine(w, "odd-export-1.csv")) == 1 and len(mine(w, "odd-export-2.csv")) == 1, "two at once: a card each (%s; %r)" % ([c["file"] + ":" + c["kind"] for c in w["cards"]], w["sum"]))
    ctx.close()
    ctx, pg = setup(br)
    upload(pg, ["odd-export-1.csv"]); w = upload(pg, ["odd-export-2.csv"])
    # (the first, which waits for nothing, folds under "1 earlier answer: show": review 2 of 04-Dec-2026, answers piled up)
    more = pg.evaluate("() => (document.querySelector('[data-upsay-more]') || {}).innerText || ''")
    pg.evaluate("() => { B().sayOld = true; render(); }"); pg.wait_for_timeout(200); w2 = pg.evaluate(WATCH)
    ok(len(mine(w2, "odd-export-1.csv")) == 1 and len(mine(w, "odd-export-2.csv")) == 1 and "1 earlier answer" in more, "one after the other: the first card stays, folded (%s; %r)" % ([c["file"] + ":" + c["kind"] for c in w2["cards"]], more))
    pg.evaluate("() => { B().sayOld = false; render(); }"); pg.wait_for_timeout(200)
    c = mine(w, "odd-export-2.csv")[0] if mine(w, "odd-export-2.csv") else {"text": ""}
    el = "[data-upsay-file='odd-export-2.csv']"
    info = pg.evaluate("(s) => { const e = document.querySelector(s); if (!e) return {}; return {role: e.getAttribute('role'), disabled: e.querySelectorAll('button[disabled]').length, dismiss: [...e.querySelectorAll('button')].filter(b => /dismiss/i.test(b.innerText + ' ' + (b.getAttribute('aria-label') || ''))).length, primary: e.querySelectorAll('.primary').length, why: /Why this file was not read/.test(e.innerText)}; }", el)
    ok(re.search(r"odd-export-2\.csv was not read\. [A-Z]", c["text"]) and "Nothing was added" in c["text"], "plain: a sentence that starts as one, 'Nothing was added' (%s)" % c["text"][:220])
    ok(info.get("role") == "alert" and info.get("disabled") == 0 and info.get("dismiss") == 1 and not info.get("why"), "announced, no greyed-out readers, one Dismiss, no pointer to a report not on the screen (%s)" % info)
    ok("Copy details for support" in c["text"], "the details for support are still there, as a small link")
    shot(pg, "9-not-read")
    ctx.close()

@part
def p10_paid(br):
    print("10. nothing is sent to a paid reader before the press")
    ctx, pg = setup(br, spy="timeout")
    w = upload(pg, ["scan-blurred-table.pdf"]); cs = mine(w, "scan-blurred-table.pdf")
    ok(not paid(pg), "a scanned statement the free reader cannot follow: nothing sent to Google OCR or Claude (%s)" % paid(pg))
    acts = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-file=\"scan-blurred-table.pdf\"] [data-upsay-act]')].map(b => b.innerText)")
    ok(len(cs) == 1 and cs[0]["kind"] == "scanned" and "Read it" in acts and "Nothing was added" in cs[0]["text"], "one card with Read it (%s; %s)" % ([c["text"][:200] for c in cs], acts))
    shot(pg, "10-scanned-table-read-it")
    pg.dblclick("[data-upsay-file='scan-blurred-table.pdf'] [data-upsay-act='0']"); pg.wait_for_timeout(300)
    idle(pg); w = pg.evaluate(WATCH)
    ok(paid(pg).count("claude:scan-blurred-table.pdf") == 1 and not any(c["kind"] == "wait" for c in w["cards"]), "Read it pressed twice: read once, no 'Another file is being read' about itself (%s; %s)" % (paid(pg), [c["kind"] for c in w["cards"]]))
    ctx.close()

@part
def p11_pile(br):
    print("11. ten uploads one after another")
    ctx, pg = setup(br, w=1366, h=768)
    for m in range(1, 11): upload(pg, ["icici-4321-m%02d.pdf" % m])
    w = pg.evaluate(WATCH)
    info = pg.evaluate("() => { const s = document.querySelector('[data-upsay]'), all = document.querySelector('[data-upsay-all]'), first = s && s.querySelector('[data-upsay-card]'); return {h: s ? s.offsetHeight : 0, allTop: all && first ? all.getBoundingClientRect().top < first.getBoundingClientRect().top : false, more: (document.querySelector('[data-upsay-more]') || {}).innerText || ''}; }")
    shot(pg, "11-earlier-folded")
    ok(len(w["cards"]) <= 2 and "9" in info["more"] and info["h"] < 400, "the earlier answers folded into one line (%d cards shown, %d px; %r)" % (len(w["cards"]), info["h"], info["more"]))
    pg.click("[data-upsay-more]"); pg.wait_for_timeout(300)
    ok(len(pg.evaluate(WATCH)["cards"]) == 10, "the line shows them (%d)" % len(pg.evaluate(WATCH)["cards"]))
    info = pg.evaluate("() => { const s = document.querySelector('[data-upsay]'), all = document.querySelector('[data-upsay-all]'), first = s && s.querySelector('[data-upsay-card]'); return {allTop: all && first ? all.getBoundingClientRect().top < first.getBoundingClientRect().top : false}; }")
    ok(info["allTop"], "Dismiss all is above the cards")
    pg.click("[data-upsay-all]"); pg.wait_for_timeout(300)
    ok(not pg.evaluate(WATCH)["cards"] and not pg.evaluate("!!document.querySelector('[data-upsay-more]')"), "Dismiss all takes them all away")
    # focus after Dismiss: the next card's, or the page's Upload statement
    upload(pg, ["notes.docx", "empty.pdf"]); pg.focus("[data-upsay-x]"); pg.keyboard.press("Enter"); pg.wait_for_timeout(300)
    ok(pg.evaluate("document.activeElement && document.activeElement !== document.body"), "after Dismiss the focus stays on the page's controls (%s)" % pg.evaluate("document.activeElement.tagName"))
    ctx.close()

@part
def p12_results(br):
    print("12. uploadStatements says per file what happened (the assistant, the inbox)")
    ctx, pg = setup(br)
    pg.evaluate("() => { const i = document.createElement('input'); i.type = 'file'; i.id = 'pf'; i.multiple = true; document.body.appendChild(i); }")
    pg.set_input_files("#pf", [F["axis-7777-other-client.pdf"], F["icici-4321-oct.pdf"], F["registry-copy.pdf"]])
    r = pg.evaluate("async () => { const fs = [...document.getElementById('pf').files]; const res = await uploadStatements(fs); return {res: (res || []).map(x => x.file + ':' + x.status + (x.owner ? ':' + x.owner : '')), words: typeof bankUploadWords === 'function' ? fs.map((f, i) => bankUploadWords(res[i])) : []}; }")
    ok(r["res"] == ["axis-7777-other-client.pdf:other:Made-up Other Traders", "icici-4321-oct.pdf:added", "registry-copy.pdf:notadded"], "the result per file: %s" % r["res"])
    ok(r["words"] and "Made-up Other Traders" in r["words"][0] and "open Bank to add it there" in r["words"][0] and "uploaded before" not in r["words"][0], "said for another client's account: %r" % (r["words"][:1],))
    src = open(os.path.join(HERE, "..", "app", "src", "parts", "asst-upload.js")).read() + open(os.path.join(HERE, "..", "src", "js", "19-document-inbox.js")).read()
    ok(src.count("bankUploadWords(") >= 2, "the assistant and the inbox word their message from it")
    ctx.close()

with sync_playwright() as p:
    br = p.chromium.launch()
    for k in (sys.argv[1:] or sorted(PARTS, key=int)):
        try: PARTS[k](br)
        except Exception as e: ok(False, "part %s could not run: %s" % (k, str(e).splitlines()[0][:200]))
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
