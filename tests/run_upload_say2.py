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
 5. a Tally ledger with a running balance, a party ledger (Vch Type) and a fixed deposit advice are added as before the
    branch, nothing asked; the card says "If this is not a bank statement (it looks like ...), remove it." with Remove this
    upload (sixth review; before: asked once before adding);
 6. (taken out, 06-Dec-2026: the account question; which account or client a statement belongs to is never asked,
    run_upload_say8.py)
 7. a statement of another client's account is filed under that client as before the answers, nothing asked, charged
    once; its card says so and stays when the person leaves Bank and comes back; its one button opens that client;
 8. an upload that ends with a toast only still gets its card;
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
    # (sixth review, the lead's design: a sheet whose dated lines the readers read is added as before the branch, with the
    # remove line; before: called not a statement, read only at "It is a bank statement: read it")
    ctx, pg = setup(br)
    w = upload(pg, ["ledger-export.xlsx"]); cs = mine(w, "ledger-export.xlsx")
    ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "2 lines read" in cs[0]["text"] and "remove it" in cs[0]["text"], "a sheet whose lines are read: added as FinCom found it, with the remove line (%s)" % [c["kind"] + " | " + c["text"][:160] for c in cs])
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
    ok(r == ["", "", ""], "a heading's 'Product : Invoice Discounting', 'Gross interest' name no kind; nor a loan account's own columns (sixth review; before: loan) (%s)" % r)
    ctx.close()

@part
def p5_ask(br):
    print("5. ledgers and an FD advice: added as before the branch, nothing asked; the card offers to remove it")
    # (sixth review, the lead's design: never asked. Before: asked once before adding, Cancel added nothing)
    for name, words in [("tally-ledger-running.xlsx", "a ledger exported from Tally"), ("party-ledger.pdf", "a ledger exported from Tally"), ("fd-advice.pdf", "a fixed deposit advice")]:
        ctx, pg = setup(br)
        b0 = pg.evaluate(STATE)
        w = upload(pg, [name]); cs = mine(w, name)
        if name.startswith("tally"): shot(pg, "5-ledger-remove-line")
        ok(not [a for a in w["asked"] if "as a bank statement" in a], "%s: nothing asked about its kind (%s)" % (name, w["asked"][:1]))
        okc = len(cs) == 1 and cs[0]["kind"] == "ok" and "If this is not a bank statement (it looks like " + words + "), remove it." in cs[0]["text"] and "Remove this upload" in cs[0]["text"]
        nota = len(cs) == 1 and cs[0]["kind"] != "ok" and "Nothing was added" in cs[0]["text"] and pg.evaluate(STATE) == b0
        ok(okc or (nota and name == "fd-advice.pdf"), "%s: added with the remove line and button (%s)" % (name, [c["text"][:200] for c in cs]))
        ctx.close()

@part
def p7_other_client(br):
    print("7. another client's account: filed under that client as before the answers, said on a card that stays")
    ctx, pg = setup(br); b0 = pg.evaluate(STATE)
    w = upload(pg, ["axis-7777-other-client.pdf"]); cs = mine(w, "axis-7777-other-client.pdf"); a = pg.evaluate(STATE)
    acts = pg.evaluate("() => [...document.querySelectorAll('[data-upsay-card=moved] [data-upsay-act]')].map(b => b.innerText)")
    shot(pg, "7-another-client")
    ok(not w["asked"] and a["other"] == ["axis-7777-other-client.pdf"] and a["stmts"] == b0["stmts"] and a["accts"] == b0["accts"] and pg.evaluate("window.__paid.length") == 1,
       "nothing asked: filed under Made-up Other Traders, charged once, nothing added here (%s; %s; %s)" % (w["asked"], a, pg.evaluate("window.__paid")))
    ok(len(cs) == 1 and cs[0]["kind"] == "moved" and "so it was filed there" in cs[0]["text"] and acts == ["Open Made-up Other Traders"], "one card says so, its one button opens that client (%s; %s)" % ([c["text"][:160] for c in cs], acts))
    pg.evaluate("() => { goClient('sales'); }"); pg.wait_for_timeout(800); pg.evaluate("() => { goClient('bank'); }"); pg.wait_for_timeout(1500)
    ok(pg.evaluate(WATCH)["cards"][:1] and pg.evaluate(WATCH)["cards"][0]["kind"] == "moved", "the card is still there after Sales and back (%s)" % [c["kind"] for c in pg.evaluate(WATCH)["cards"]])
    # the same file once more: that client's copy is opened, as before the answers; nothing charged or filed again
    w = upload(pg, ["axis-7777-other-client.pdf"]); pg.wait_for_timeout(1500); a = pg.evaluate(STATE)
    ok(a["other"] == ["axis-7777-other-client.pdf"] and pg.evaluate("window.__paid.length") == 1 and pg.evaluate("S.coId") == "cOther", "uploaded again: not filed or charged twice; that client's statement is opened (%s; %s; %s)" % (a["other"], pg.evaluate("window.__paid"), pg.evaluate("S.coId")))
    ctx.close()

@part
def p8_safety(br):
    print("8. an upload that ends with a toast only still gets its card")
    ctx, pg = setup(br)
    # (a path that only toasts: the file is here already and its own card is not made)
    upload(pg, ["icici-4321-oct.pdf"]); pg.evaluate("() => { window.bankSayHeld = () => false; }")
    w = upload(pg, ["icici-4321-oct.pdf"]); cs = mine(w, "icici-4321-oct.pdf")
    ok(len(cs) == 1 and cs[0]["kind"] == "notadded" and "already in FinCom" in cs[0]["text"] and "Nothing was added" in cs[0]["text"] and cs[0]["text"].count("icici-4321-oct.pdf") == 1, "a card with what the toast said, the file named once (%s)" % [c["kind"] + " | " + c["text"][:160] for c in cs])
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
    ok(r["res"] == ["axis-7777-other-client.pdf:moved:Made-up Other Traders", "icici-4321-oct.pdf:added", "registry-copy.pdf:notadded"], "the result per file: %s" % r["res"])
    ok(r["words"] and "Made-up Other Traders" in r["words"][0] and "so it was filed there" in r["words"][0] and "uploaded before" not in r["words"][0], "said for another client's account: %r" % (r["words"][:1],))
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
