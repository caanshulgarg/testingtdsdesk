"""python3 run_upload_say.py - Bank > Upload statement always answers (owner, 04-Dec-2026, staging, new look, Safari: "When I
uploaded the registry copy in bank statement, it did not reply anything.. it remains blank. When I uploaded the different
bank statement, it did not answer. It should answer clearly.").
Made-up files only (tests/upload_say_files.py makes them: never a real document). A client, Sample Works Pvt Ltd, with
one account (ICICI Bank ..4321) and its September statement; another client of the firm owns Axis Bank ..7777. For each
file the page shows the reading's progress, then exactly one answer for that file that stays (a card, not a toast that
goes), with the expected words, and nothing half-saved where it says nothing was added (the client's accounts and
statements, and the other client's statements, unchanged); its buttons do what they say:
 a. not a statement: a scanned registry copy (1 page, 12 pages with "page n of 12" shown), a photo of it, a sale deed with
    dates and amounts, a letter with none, an invoice (-> Purchase), a GST return, a Form 26AS and a salary sheet (-> Payroll),
    never added; a Tally ledger export, whose lines are read, added with the remove line (sixth review); a locked PDF (wrong password said, the right one reads it); empty, damaged,
    101 MB, .docx, .zip and .heic files;
 b. a statement of another bank (asked: "Not this client's" adds nothing, "It is ICICI ..4321" adds it there, "Add this
    account" adds the account), of another client's account (named, nothing added; "Add it to <client>" files it there),
    the same file twice ("Already uploaded on"), an overlapping period, another holder's name (asked once), a credit card
    and a loan statement (asked about as another account, nothing said about their kind: sixth review), a passbook photo;
 c. a scanned file the free reader cannot read: signed out, no reader (said why, nothing added); with Claude, "Read it"
    shows each page and adds it; Claude failing (network, no credit, timeout): said, nothing added, Try again works;
    a program error: the plain answer, and the error sent to Sentry's reporter;
 d. several files at once: one card each and the line "1 added, 2 not a bank statement, 1 not read"; the new look's top
    bar Upload statement; the classic look; the Open button by keyboard; Dismiss.
Screenshots (new look, 1500 x 940) to UPSAY_SHOTS when set.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_upload_say.py"""
import os, re, sys, time, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_say_files
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UPSAY_PORT") or 8697)
SHOTS = os.environ.get("UPSAY_SHOTS", "")
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

F = upload_say_files.make(tempfile.mkdtemp(prefix="upsay-"))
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
  window.__reports = []; window.__fincomReport = (e, g) => window.__reports.push(String(g) + ": " + String(e && e.message || e));
  S.bank = null; await loadBank(c.id); await openStatement("s1", true); if (tab) S.nlBankTab = tab; render(); return true; }"""
STATE = """async () => { const c = S.companies.cMain, b = B();
  return {accts: (c.bankAccounts || []).map(a => a.acct), stmts: (b.stmts || []).map(s => s.acctId + ':' + s.fileName), other: ((await BankDB.get('stmts:cOther')) || []).map(s => s.fileName)}; }"""
WATCH = """(f) => { const q = s => [...document.querySelectorAll(s)];
  const t = document.getElementById('toast');
  return {prog: q('[data-upsay-prog]').map(e => e.innerText.replace(/\\s+/g, ' ').trim()), cards: q('[data-upsay-card]').map(e => ({kind: e.dataset.upsayCard, file: e.dataset.upsayFile, text: e.innerText.replace(/\\s+/g, ' ').trim()})),
    modal: (document.querySelector('#confirmBox[style*=flex] h2') || {}).innerText || '', busy: !!(B() && B().busy), toast: t && !t.classList.contains('hidden') ? t.innerText : '',
    sum: (document.querySelector('[data-upsay-sum]') || {}).innerText || ''}; }"""
# a reader of scanned pages that is there (Claude, stubbed: no reading service is called) and its reading of a made-up page
CLAUDE = r"""(how) => { S.engine = S.engine || {}; S.readBlocked = false; window.charge = async () => true;
  window.__claudeCalls = 0;
  window.claudeStatement = async (file, progress) => { window.__claudeCalls++;
    for (let p = 1; p <= 2; p++){ if (progress) progress("Claude: page " + p + " of 2…"); await new Promise(r => setTimeout(r, 700)); }
    if (how === "network") throw new TypeError("Failed to fetch");
    if (how === "credit") throw {code: "no_credit", pages: 2};
    if (how === "timeout") throw {code: "timeout"};
    const rows = [["2026-06-02", 400, 0, 9600], ["2026-06-09", 0, 1200, 10800], ["2026-06-16", 300, 0, 10500]].map(([d, dr, cr, bal], i) => ({date: d, valueDate: "", narr: "MADE UP LINE " + i, ref: "", page: 1, debit: dr, credit: cr, balance: bal}));
    return {rows, meta: {acct: "000401004321", bank: "ICICI Bank", ifsc: "ICIC0004321", opening: 10000, closing: 10500}, cut: null, paid: 2}; }; }"""

def page(br, look="on", w=1500, h=940):
    ctx = br.new_context(viewport={"width": w, "height": h})
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % look)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app')", timeout=30000); pg.wait_for_timeout(500)
    return ctx, pg

def upload(pg, names, answer=None, limit=90, chooser=False):
    """Upload the files on the page; watch what it shows until the reading is over and every file has its answer (or the
    limit). answer(pg, modal_title) answers a question once. Returns what was seen."""
    paths = [F[n] for n in names]
    if chooser:
        # a page that opened on the Statements tab and never drew the lines: no file box made by them
        pg.evaluate("() => { const el = document.getElementById('bankIn'); if (el) el.remove(); render(); }"); pg.wait_for_timeout(300)
        with pg.expect_file_chooser(timeout=10000) as fc: pg.get_by_role("button", name="Upload statement").first.click()
        fc.value.set_files(paths)
    else:
        pg.evaluate("() => { if (!document.getElementById('bankIn')) ensureFileInputs(); }"); pg.set_input_files("#bankIn", paths)
    t0, prog, asked, last, quiet = time.time(), [], [], None, 0
    while time.time() - t0 < limit:
        w = pg.evaluate(WATCH)
        for p in w["prog"]:
            if p not in prog: prog.append(p)
        if w["modal"]:
            asked.append(w["modal"])
            if answer: answer(pg, w["modal"])
            else: pg.click("#confirmBox [data-cbx=no]")
            pg.wait_for_timeout(300); continue
        done = not w["busy"] and not w["prog"] and all(any(c["file"] == n for c in w["cards"]) for n in names)
        quiet = quiet + 1 if done or (not w["busy"] and time.time() - t0 > 15) else 0
        if quiet >= 3: break
        pg.wait_for_timeout(100)
    w = pg.evaluate(WATCH); w["prog_seen"] = prog; w["asked"] = asked; w["secs"] = round(time.time() - t0, 1)
    return w

def mine(w, name): return [c for c in w["cards"] if c["file"] == name]

def case(br, label, names, words, kind=None, added=False, look="on", answer=None, prep=None, check=None, tab="", progress=True, shot=None, chooser=False):
    ctx, pg = page(br, look)
    pg.evaluate(SEED, tab); pg.wait_for_timeout(600)
    if prep: pg.evaluate(prep[0], prep[1] if len(prep) > 1 else None)
    before = pg.evaluate(STATE)
    try: w = upload(pg, names, answer, chooser=chooser)
    except Exception as e:
        ok(False, "%s: the upload could not even start: %s" % (label, str(e).splitlines()[0][:120])); ctx.close(); return None
    after = pg.evaluate(STATE)
    name = names[0]; cs = mine(w, name)
    tag = "%s [%s look]" % (label, "new" if look == "on" else "classic")
    ok(len(cs) == 1, tag + ": exactly one answer for %s (%d: %s; the page showed: %s)" % (name, len(cs), [c["kind"] for c in cs], (w["toast"] or "nothing")[:140]))
    c = cs[0] if cs else {"text": "", "kind": ""}
    if progress: ok(any(name in p for p in w["prog_seen"]), tag + ": progress shown while reading (%s)" % (w["prog_seen"][:2],))
    ok(all(x.lower() in c["text"].lower() for x in words), tag + ": says %s (%s)" % (words, c["text"][:240]))
    if kind: ok(c["kind"] == kind, tag + ": it is a %r answer (%r)" % (kind, c["kind"]))
    if added is False: ok(after == before, tag + ": nothing was added (accounts, statements, the other client's: %s)" % ("unchanged" if after == before else "%s -> %s" % (before, after)))
    if shot and SHOTS: pg.screenshot(path=os.path.join(SHOTS, shot + ".png"))
    if check:
        try: check(pg, w, before, after, tag)
        except Exception as e: ok(False, tag + ": its buttons could not be used: " + str(e).splitlines()[0][:120])
    ctx.close()
    return w

NOT = ["does not look like a bank statement", "could not find a bank statement’s lines", "Nothing was added"]
def stays(pg, w, b, a, tag):
    pg.wait_for_timeout(9000)
    ok(len(pg.evaluate(WATCH)["cards"]) >= 1, tag + ": the answer is still there 9 s later (a toast would have gone)")
def dismiss(pg, w, b, a, tag):
    pg.click("[data-upsay-x]"); pg.wait_for_timeout(300)
    ok(not pg.evaluate(WATCH)["cards"], tag + ": Dismiss takes it away")

with sync_playwright() as p:
    br = p.chromium.launch()
    print("a. files that are not bank statements (new look, on the Statements tab as the owner was, and on the lines)")
    def shot_stays(pg, w, b, a, tag): stays(pg, w, b, a, tag); dismiss(pg, w, b, a, tag)
    case(br, "scanned registry copy, 1 page", ["registry-copy.pdf"], NOT + ["registry copy"], "not", tab="stmts", check=shot_stays, shot="1-not-a-statement")
    def twelve(pg, w, b, a, tag): ok(any("of 12" in x for x in w["prog_seen"]) and any("page 12 of 12" in x for x in w["prog_seen"]), tag + ": each page's progress is shown (%s)" % [x for x in w["prog_seen"] if "of 12" in x][:3])
    case(br, "scanned registry copy, 12 pages", ["registry-copy-12-pages.pdf"], NOT, "not", tab="stmts", check=twelve)
    case(br, "photo of the registry copy", ["registry-photo.jpg"], NOT, "not")
    case(br, "sale deed with dates and amounts", ["sale-deed.pdf"], NOT + ["registry copy or deed"], "not", tab="stmts")
    case(br, "a letter with no dates or amounts", ["office-letter.pdf"], NOT, "not")
    def purchase(pg, w, b, a, tag):
        pg.click("[data-upsay-card] [data-upsay-act='0']"); pg.wait_for_timeout(800)
        ok(pg.evaluate("S.tab") in ("invoices", "review", "collect") and pg.evaluate("docType()") == "bills", tag + ": Go to Purchase opens Purchase (%s)" % pg.evaluate("S.tab + '/' + docType()"))
    case(br, "an invoice", ["invoice-118.pdf"], NOT + ["looks like an invoice", "Bills go to Purchase"], "not", check=purchase)
    case(br, "a GST return", ["gstr3b-oct.pdf"], NOT + ["GST return"], "not")
    case(br, "Form 26AS", ["form-26as.pdf"], NOT + ["Form 26AS"], "not")
    # (sixth review, the lead's design: its dated lines are read, so it is added as before the branch, with the remove line
    # and button; before: "does not look like a bank statement", nothing added)
    case(br, "a Tally ledger export (Excel)", ["ledger-export.xlsx"], ["2 lines read", "If this is not a bank statement (it looks like a ledger exported from Tally), remove it.", "Remove this upload"], "ok", added=True, progress=False)
    case(br, "a salary sheet (Excel)", ["salary-sheet.xlsx"], NOT + ["salary sheet", "Payroll"], "not", progress=False)
    def password(pg, w, b, a, tag):
        pg.fill("[data-upsay-pw]", "wrong"); pg.click("[data-upsay-card] [data-upsay-act='0']"); pg.wait_for_function("() => /did not open/.test((document.querySelector('[data-upsay-card]') || {}).innerText || '')", timeout=20000)
        ok(len(pg.evaluate(WATCH)["cards"]) == 1, tag + ": a wrong password says so, in the same one answer: " + pg.evaluate(WATCH)["cards"][0]["text"][:90])
        pg.fill("[data-upsay-pw]", "4321"); pg.click("[data-upsay-card] [data-upsay-act='0']")
        pg.wait_for_function("() => (document.querySelector('[data-upsay-card]') || {}).dataset && document.querySelector('[data-upsay-card]').dataset.upsayCard === 'ok'", timeout=20000)
        st = pg.evaluate(STATE)
        ok(len(st["stmts"]) == 2 and st["accts"] == b["accts"], tag + ": the right password reads it, added to ICICI ..4321 (%s)" % st["stmts"])
        ok("lines read" in pg.evaluate(WATCH)["cards"][0]["text"], tag + ": " + pg.evaluate(WATCH)["cards"][0]["text"][:100])
    case(br, "a password-protected PDF", ["locked-statement.pdf"], ["locked with a password", "Type its password"], "password", check=password, progress=False)
    case(br, "an empty file", ["empty.pdf"], ["is empty", "Nothing was added"], "empty", progress=False)
    case(br, "a damaged PDF", ["broken.pdf"], ["could not be opened", "damaged", "Nothing was added"], "broken", progress=False)
    case(br, "a 101 MB file", ["big-scan.pdf"], ["too big", "101 MB", "up to 100 MB"], "big", progress=False)
    for n in ["notes.docx", "statements.zip"]:
        case(br, "an unsupported file (%s)" % n, [n], ["not a kind of file FinCom reads", "Excel", "CSV", "PDF", "photo"], "type", progress=False, tab="stmts")
    case(br, "an iPhone photo (.heic)", ["photo.heic"], ["HEIC", "JPG"], "heic", progress=False)

    print("b. bank statements of other accounts, banks, clients, holders")
    def pick(which):
        def ans(pg, title):
            if which == "no": pg.click("#confirmBox [data-up-pick=no]")
            elif which == "a1": pg.click("#confirmBox [data-up-pick=a1]")
            else: pg.click("#confirmBox [data-cbx=yes]")
        return ans
    def asked_hdfc(pg, w, b, a, tag):
        ok(w["asked"] and "HDFC Bank ··1234" in w["asked"][0], tag + ": asked, naming the account: %s" % (w["asked"][:1],))
    def shot_q(pg, title):
        if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "2-another-account-question.png"))
        body = pg.inner_text("#confirmBox")
        ok("has no such account in FinCom" in body and "You were on ICICI Bank ··4321; this file is HDFC Bank ··1234." in body and "Not Sample Works Pvt Ltd’s" in body and "It is ICICI Bank ··4321" in body,
           "another bank's statement: the question says whose and offers Add / It is ..4321 / Not this client's (%s)" % body.replace("\n", " ")[:260])
        pick("no")(pg, title)
    case(br, "another bank's statement, not this client's", ["hdfc-1234-oct.pdf"], ["was not added", "not Sample Works Pvt Ltd’s", "Nothing was added"], "notadded", answer=shot_q, tab="stmts", check=asked_hdfc, shot="2-another-account-not-added")
    def to_a1(pg, w, b, a, tag): ok(a["accts"] == b["accts"] and a["stmts"][-1].startswith("a1:hdfc"), tag + ": added to ICICI ..4321 as chosen, no account made (%s)" % a["stmts"])
    case(br, "another bank's statement, 'It is ICICI ..4321'", ["hdfc-1234-oct.pdf"], ["lines read"], "ok", added=True, answer=pick("a1"), check=to_a1)
    def new_acc(pg, w, b, a, tag): ok(len(a["accts"]) == 2 and "50100012341234" in a["accts"] and len(a["stmts"]) == 2, tag + ": the account is added and the statement with it (%s)" % a)
    case(br, "another bank's statement, 'Add this account'", ["hdfc-1234-oct.pdf"], ["HDFC Bank ··1234", "lines read", "A new account of Sample Works Pvt Ltd"], "ok", added=True, answer=pick("new"), check=new_acc)
    def other(pg, w, b, a, tag):
        pg.click("[data-upsay-card] [data-upsay-act='0']"); pg.wait_for_timeout(2500)
        st = pg.evaluate(STATE)
        ok(st["other"] == ["axis-7777-other-client.pdf"] and st["stmts"] == b["stmts"], tag + ": 'Add it to Made-up Other Traders' files it there only (%s)" % st)
    case(br, "another client's account", ["axis-7777-other-client.pdf"], ["Axis Bank ··7777", "an account of Made-up Other Traders", "Nothing was added to Sample Works Pvt Ltd"], "other", tab="stmts", check=other)
    def twice(pg, w, b, a, tag):
        n0 = len(pg.evaluate(STATE)["stmts"])
        w2 = upload(pg, ["icici-4321-oct.pdf"])
        cs = mine(w2, "icici-4321-oct.pdf")
        ok(len(cs) == 1 and cs[0]["kind"] == "held" and "Already uploaded on" in cs[0]["text"] and "(10 lines)" in cs[0]["text"], tag + ": the same file again: one answer, 'Already uploaded on <date> (10 lines)' (%s)" % [c["text"][:90] for c in cs])
        ok(len(pg.evaluate(STATE)["stmts"]) == n0, tag + ": nothing added the second time")
        pg.click("[data-upsay-card] [data-upsay-act='0']"); pg.wait_for_timeout(800)
        ok(pg.evaluate("S.nlBankTab") == "lines" and pg.evaluate("curStmt().fileName") == "icici-4321-oct.pdf", tag + ": Open it opens that statement")
    case(br, "a statement of the account", ["icici-4321-oct.pdf"], ["ICICI Bank ··4321", "01-Oct-2026 to 19-Oct-2026", "10 lines read"], "ok", added=True, tab="stmts", check=twice, shot="4-success")
    def overlap(pg, w, b, a, tag):
        w2 = upload(pg, ["icici-4321-overlap.pdf"]); cs = mine(w2, "icici-4321-overlap.pdf")
        ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "already uploaded" in cs[0]["text"] and "6 lines read" in cs[0]["text"], tag + ": an overlapping period: the lines already here are said, only the new ones added (%s)" % [c["text"][:200] for c in cs])
    case(br, "then an overlapping period", ["icici-4321-oct.pdf"], ["lines read"], "ok", added=True, check=overlap)
    def holder_q(pg, w, b, a, tag): ok(w["asked"] and "Made-up Person Nine" in w["asked"][0], tag + ": asked once about the name: %s" % w["asked"][:1])
    case(br, "a known account in another holder's name", ["icici-4321-other-holder.pdf"], ["was not added", "Made-up Person Nine", "Nothing was added"], "notadded", check=holder_q)
    def holder_yes(pg, w, b, a, tag):
        ok(len(a["stmts"]) == 2, tag + ": yes adds it")
        pg.evaluate("() => { B().say = []; render(); }")
        w2 = upload(pg, ["icici-4321-other-holder.pdf"])
        ok(not w2["asked"], tag + ": the name is not asked about again (%s)" % w2["asked"])
    case(br, "another holder's name, yes", ["icici-4321-other-holder.pdf"], ["lines read"], "ok", added=True, answer=lambda pg, t: pg.click("#confirmBox [data-cbx=yes]"), check=holder_yes)
    def sbi_q(pg, w, b, a, tag): ok(w["asked"] and "State Bank of India ··5555" in w["asked"][0], tag + ": " + str(w["asked"][:1]))
    case(br, "another bank, another holder", ["sbi-5555-other-holder.pdf"], ["was not added"], "notadded", check=sbi_q,
         answer=lambda pg, t: (ok("in the name of Made-up Person Nine, not Sample Works Pvt Ltd" in pg.inner_text("#confirmBox"), "another bank, another holder: the question says the name"), pg.click("#confirmBox [data-cbx=no]")))
    def kind_q(word):
        def ans(pg, t): ok(all(x in pg.inner_text("#confirmBox") for x in word), "the question says %s (%s)" % (word, pg.inner_text("#confirmBox").replace("\n", " ")[:160])); pg.click("#confirmBox [data-cbx=no]")
        return ans
    # (sixth review, the lead's design: the kind of statement is no longer said, in the question or on the card; before:
    # "It looks like a credit card / loan account statement")
    case(br, "a credit card statement", ["credit-card-oct.pdf"], ["was not added"], "notadded", answer=kind_q(["HDFC Bank ··9012"]))
    def no_kind(pg, w, b, a, tag): ok("looks like" not in " ".join(c["text"] for c in w["cards"]), tag + ": nothing said about its kind (%s)" % [c["text"][:160] for c in w["cards"]])
    case(br, "a credit card statement, added", ["credit-card-oct.pdf"], ["lines read"], "ok", added=True, answer=pick("new"), check=no_kind)
    case(br, "a loan account statement", ["loan-account.pdf"], ["was not added"], "notadded", answer=kind_q(["Axis Bank ··2345"]))
    case(br, "a passbook photo", ["passbook-photo.jpg"], ["ICICI Bank ··4321", "6 lines read"], "ok", added=True)

    print("c. scanned files the free reader cannot read; readers failing; signed out; a program error")
    case(br, "a faint scan, signed out (no reader)", ["faint-scan.pdf"], ["scanned document", "could not read its words", "sign in", "Nothing was added"], "scanned", tab="stmts")
    def read_it(pg, w, b, a, tag):
        ok(pg.evaluate("window.__claudeCalls") == 0, tag + ": nothing was sent to Claude before Read it")
        if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "3-scanned-read-it.png"))
        pg.click("[data-upsay-card] [data-upsay-act='0']")
        prog = []
        for _ in range(60):
            for x in pg.evaluate(WATCH)["prog"]:
                if x not in prog: prog.append(x)
            if pg.evaluate("!B().busy && !!document.querySelector('[data-upsay-card=ok]')"): break
            pg.wait_for_timeout(100)
        ok(any("page 1 of 2" in x for x in prog) and any("page 2 of 2" in x for x in prog), tag + ": Read it shows each page (%s)" % prog[:3])
        cs = pg.evaluate(WATCH)["cards"]
        ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "3 lines read" in cs[0]["text"], tag + ": then one answer in the same place: %s" % [c["text"][:100] for c in cs])
        ok(len(pg.evaluate(STATE)["stmts"]) == 2, tag + ": added")
    case(br, "a faint scan, Claude there", ["faint-scan.pdf"], ["scanned document", "Read it"], "scanned", prep=(CLAUDE, "ok"), check=read_it, tab="stmts")
    def fail_then(how):
        def chk(pg, w, b, a, tag):
            pg.click("[data-upsay-card] [data-upsay-act='0']")
            pg.wait_for_function("() => !B().busy && document.querySelector('[data-upsay-card]') && document.querySelector('[data-upsay-card]').dataset.upsayCard === 'reader'", timeout=30000)
            c = pg.evaluate(WATCH)["cards"]
            ok(len(c) == 1 and "was not read" in c[0]["text"] and "Nothing was added" in c[0]["text"] and "Try again" in c[0]["text"], tag + ": Claude failing (%s) is said, nothing added, Try again offered: %s" % (how, c[0]["text"][:180] if c else ""))
            ok(pg.evaluate(STATE) == b, tag + ": nothing was added")
            pg.evaluate(CLAUDE, "ok"); pg.click("[data-upsay-card] [data-upsay-act='0']")
            pg.wait_for_function("() => !B().busy && !!document.querySelector('[data-upsay-card=ok]')", timeout=30000)
            ok(len(pg.evaluate(STATE)["stmts"]) == 2, tag + ": Try again reads it")
        return chk
    for how in ["network", "credit", "timeout"]:
        case(br, "a faint scan, Claude failing (%s)" % how, ["faint-scan.pdf"], ["Read it"], "scanned", prep=(CLAUDE, how), check=fail_then(how))
    def reported(pg, w, b, a, tag): ok(any("bank-upload" in r and "made-up failure" in r for r in pg.evaluate("window.__reports")), tag + ": the error went to Sentry's reporter (%s)" % pg.evaluate("window.__reports"))
    case(br, "a program error while adding", ["icici-4321-oct.pdf"], ["could not be read", "something went wrong", "Nothing was added"], "broke",
         prep=("() => { window.bankTake = async () => { throw new TypeError('made-up failure'); }; }",), check=reported)

    print("d. several files; the top bar's button; the classic look; keyboard")
    def several(pg, w, b, a, tag):
        names = ["icici-4321-oct.pdf", "registry-copy.pdf", "invoice-118.pdf", "notes.docx"]
        ok(all(len(mine(w, n)) == 1 for n in names), tag + ": one answer per file (%s)" % [c["file"] + ":" + c["kind"] for c in w["cards"]])
        ok(w["sum"] == "1 added, 2 not a bank statement, 1 not read.", tag + ": the line over them: %r" % w["sum"])
        pg.click("[data-upsay-all]"); pg.wait_for_timeout(300); ok(not pg.evaluate(WATCH)["cards"], tag + ": Dismiss all")
    case(br, "four files at once", ["icici-4321-oct.pdf", "registry-copy.pdf", "invoice-118.pdf", "notes.docx"], ["lines read"], "ok", added=True, tab="stmts", check=several)
    case(br, "the top bar's Upload statement", ["registry-copy.pdf"], NOT, "not", tab="stmts", chooser=True)
    def keys(pg, w, b, a, tag):
        pg.focus("[data-upsay-card] [data-upsay-act='0']"); pg.keyboard.press("Enter"); pg.wait_for_timeout(900)
        ok(pg.evaluate("S.nlBankTab") == "lines" and pg.evaluate("curStmt().fileName") == "icici-4321-oct.pdf", tag + ": Open, reached and pressed by keyboard, opens the statement's lines")
        ok(pg.evaluate("document.querySelector('[data-upsay-x]').tabIndex") == 0, tag + ": Dismiss is reachable by keyboard")
    case(br, "keyboard", ["icici-4321-oct.pdf"], ["lines read"], "ok", added=True, tab="stmts", check=keys)
    case(br, "scanned registry copy", ["registry-copy.pdf"], NOT, "not", look="off", check=stays)
    case(br, "another bank's statement", ["hdfc-1234-oct.pdf"], ["was not added"], "notadded", look="off", answer=pick("no"))
    case(br, "a statement of the account", ["icici-4321-oct.pdf"], ["10 lines read"], "ok", added=True, look="off")
    case(br, "an unsupported file", ["notes.docx"], ["not a kind of file"], "type", look="off", progress=False)
    case(br, "a faint scan", ["faint-scan.pdf"], ["scanned document"], "scanned", look="off")
    br.close()
ok(not errors, "no page errors" + ("" if not errors else ": " + " | ".join(errors[:3])))
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
raise SystemExit(1 if fails else 0)
