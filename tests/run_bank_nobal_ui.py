"""python3 run_bank_nobal_ui.py - Bank > Upload statement, a statement printed with NO running balance on its lines
(next-fix-nobal-1229). Made-up files only (tests/upload_say_files.py table_pdf: never a real document). The client Sample
Works Pvt Ltd (ICICI Bank ..4321), as tests/run_upload_say2.py seeds it.
 1. a no-balance PDF with no opening or closing printed: every line read and added (12), none with a balance made up; the
    card says "Not balance-checked"; the list of statements says it; the statement asks once for the opening and closing;
 2. an opening and closing entered that do not agree: the gap is said, with "Change the opening and closing";
 3. entered again right: "its lines agree with the opening ... you entered"; kept with the statement (st.balBy "you");
    the list no longer says not balance-checked; how the lines reach Tally is untouched (their states as read);
 4. a no-balance PDF that prints its opening above the table and its closing below it: checked by itself, nothing asked;
 5. a later download of the same account overlapping it: only its new lines added, the lines already here kept;
 6. a phone (iPhone 13): the ask fits, no sideways scroll;
 7. a carry-forward line in the middle (Balance C/F, Balance B/F: the whole narration) is held for review with its reason,
    never postable until a person chooses (Keep it: a transaction; Not a transaction: set aside); a narration that only
    holds such words (NEFT-GLOBAL BFSI ...) is an ordinary line.
SHOTS=<dir>: screenshots (desktop 1440x900 at deviceScaleFactor 2, iPhone 13). NOBAL_PORT (8711).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_nobal_ui.py"""
import os, re, sys, time, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_say_files
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

PORT = int(os.environ.get("NOBAL_PORT") or 8711)
SHOTS = os.environ.get("SHOTS", "")
if SHOTS: os.makedirs(SHOTS, exist_ok=True)
def shot(pg, name, full=False):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=full)
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
import datetime
D = tempfile.mkdtemp(prefix="nobal-ui-")
R = upload_say_files.stmt_rows(12, seed=3)
DC = [(40, "Tran Date", "l"), (120, "Particulars", "l"), (600, "Debit", "r"), (760, "Credit", "r")]
dc = lambda r: [r["date"].strftime("%d-%m-%Y"), r["narr"], upload_say_files.inr(r["dr"]) if r["dr"] else "", upload_say_files.inr(r["cr"]) if r["cr"] else ""]
HEAD = ["ICICI BANK LTD", "Customer Name : " + upload_say_files.CLIENT, "Account No : 000401004321"]
OPENBAL, CLOSE = 100000.0, R[-1]["bal"]
F = {}
def put(name, data):
    p = os.path.join(D, name); open(p, "wb").write(data); F[name] = p
put("icici-nobal-oct.pdf", upload_say_files.table_pdf(HEAD, DC, R, dc))
# the opening printed above the table, the closing below it (table_pdf draws heading lines first: the closing is drawn as a row)
import io
from reportlab.pdfgen import canvas as _cv
def with_close(head, rows, closing):
    buf = io.BytesIO(); W, H = 842, 1190; c = _cv.Canvas(buf, pagesize=(W, H)); y = H - 50
    for s in head: c.setFont("Helvetica", 11); c.drawString(40, y, s); y -= 18
    y -= 10; c.setFont("Helvetica-Bold", 10)
    for x, s, al in DC: (c.drawRightString if al == "r" else c.drawString)(x, y, s)
    y -= 20; c.setFont("Helvetica", 9)
    for r in rows:
        for (x, s, al), v in zip(DC, dc(r)):
            if v: (c.drawRightString if al == "r" else c.drawString)(x, y, v)
        y -= 16
    y -= 10; c.setFont("Helvetica", 11); c.drawString(40, y, "Closing Balance : " + upload_say_files.inr(closing))
    c.save(); return buf.getvalue()
R2 = upload_say_files.stmt_rows(10, start=datetime.date(2026, 11, 1), seed=21)
put("icici-nobal-nov-printed.pdf", with_close(HEAD + ["Opening Balance : " + upload_say_files.inr(100000)], R2, R2[-1]["bal"]))
# a carry-forward line in the middle, twice, and a narration with such words in it
RC = upload_say_files.stmt_rows(12, start=datetime.date(2026, 12, 1), seed=31)
mk = lambda d, narr, cr: {"date": d, "narr": narr, "dr": 0 if cr else cr_amt, "cr": cr_amt if cr else 0, "bal": 0}
cr_amt = 54321.0
RC = RC[:5] + [mk(RC[4]["date"], "Balance C/F", False), mk(RC[5]["date"], "Balance B/F", True)] + RC[5:8] + [{"date": RC[8]["date"], "narr": "NEFT-GLOBAL BFSI SOLUTIONS PVT LTD", "dr": 0, "cr": 777.0, "bal": 0}] + RC[8:]
put("icici-nobal-dec-cf.pdf", upload_say_files.table_pdf(HEAD, DC, RC, dc))
# a later download: the last 6 lines of October and 3 more
R3 = upload_say_files.stmt_rows(15, seed=3)
put("icici-nobal-oct-later.pdf", upload_say_files.table_pdf(HEAD, DC, R3[6:], dc))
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

def page(br, look="on", w=1440, h=900, phone=False):
    o = dict(br._pw.devices["iPhone 13"]) if phone else dict(viewport={"width": w, "height": h}, device_scale_factor=2)
    ctx = br.new_context(**o)
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', '%s'); } catch (e) {}" % look)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app')", timeout=30000); pg.wait_for_timeout(500)
    return ctx, pg
def setup(br, phone=False):
    ctx, pg = page(br, phone=phone); pg.evaluate(SEED, "stmts"); pg.wait_for_timeout(600)
    return ctx, pg
ST = """(file) => { const s = (B().stmts || []).find(x => x.fileName === file); return s ? {id: s.id, n: s.n, noBal: !!s.noBal, opening: s.opening, closing: s.closing, summaryOk: s.summaryOk, balBy: s.balBy || ''} : null; }"""
ROWS = """async (file) => { const s = (B().stmts || []).find(x => x.fileName === file); const rows = s ? ((B().cur === s.id ? B().rows : await BankDB.get('stmt:cMain:' + s.id)) || []) : [];
  return {n: rows.length, bal: rows.filter(r => r.balance !== null && r.balance !== undefined).length, states: [...new Set(rows.map(r => r.state))], fps: new Set(rows.map(r => r.fp)).size}; }"""
LIST = """(file) => { const tr = [...document.querySelectorAll('tr')].find(t => t.innerText.includes(file)); return tr ? tr.innerText.replace(/\\s+/g, ' ') : ''; }"""
# the list of statements in view: the upload's answers dismissed (their x), the toast gone, the statement's row (a table
# row on a desktop, a card on a phone) scrolled to
LISTVIEW = """async (sid) => { [...document.querySelectorAll('[data-upsay-card] button')].filter(b => /^\\s*×\\s*$/.test(b.innerText) || /dismiss/i.test(b.getAttribute('aria-label') || '')).forEach(b => b.click());
  await new Promise(r => setTimeout(r, 300)); const t = document.getElementById('toast'); if (t) t.classList.add('hidden');
  const el = document.querySelector('[data-nl-stmt="' + sid + '"]'); if (el) el.scrollIntoView({block: 'center'}); return el ? el.innerText.replace(/\\s+/g, ' ') : ''; }"""
def tab(pg, t, sid=None):
    pg.evaluate("async ([t, sid]) => { if (sid && B().cur !== sid) await openStatement(sid, true); S.nlBankTab = t; render(); }", [t, sid]); pg.wait_for_timeout(500)
def banner(pg):
    return pg.evaluate("() => { const e = document.querySelector('[data-bank-nobal], [data-bank-sum]'); return e ? {kind: e.dataset.bankNobal || (e.dataset.bankSum !== undefined ? 'sum' : ''), text: e.innerText.replace(/\\s+/g, ' ')} : null; }")
def enter(pg, o, c):
    pg.fill("[data-bank-nobal-open]", o); pg.fill("[data-bank-nobal-close]", c); pg.click("[data-bank-nobal-check]"); pg.wait_for_timeout(500)

with sync_playwright() as p:
    br = p.chromium.launch(); br._pw = p
    print("1. a no-balance PDF, no opening or closing printed")
    ctx, pg = setup(br)
    name = "icici-nobal-oct.pdf"
    w = upload(pg, [name]); cs = mine(w, name)
    ok(len(cs) == 1 and cs[0]["kind"] == "ok" and "12 lines read" in cs[0]["text"] and "Not balance-checked" in cs[0]["text"], "read and added; the card says Not balance-checked (%s)" % [c["text"][:300] for c in cs])
    shot(pg, "1-card-desktop")
    st = pg.evaluate(ST, name); rs = pg.evaluate(ROWS, name)
    ok(st and st["noBal"] and st["summaryOk"] is None and rs["n"] == 12 and rs["bal"] == 0 and rs["fps"] == 12, "12 lines, none with a balance made up, each its own fingerprint; the statement marked (%s; %s)" % (st, rs))
    tab(pg, "stmts")
    ok("not balance-checked" in pg.evaluate(LIST, name).lower(), "the list of statements says not balance-checked (%s)" % pg.evaluate(LIST, name))
    pg.evaluate(LISTVIEW, st["id"]); pg.wait_for_timeout(300)
    shot(pg, "2-list-desktop")
    tab(pg, "lines", st["id"])
    bn = banner(pg)
    ok(bn and bn["kind"] == "ask" and "Not balance-checked" in bn["text"], "the statement asks for its opening and closing (%s)" % bn)
    shot(pg, "3-ask-desktop")
    states0 = pg.evaluate(ROWS, name)["states"]
    print("2. entered, not agreeing")
    enter(pg, "1,00,000.00", upload_say_files.inr(CLOSE + 500))
    bn = banner(pg); st = pg.evaluate(ST, name)
    ok(bn and bn["kind"] == "sum" and "500" in bn["text"] and "Change the opening and closing" in bn["text"] and st["summaryOk"] is False, "the gap of 500 is said, with Change (%s; %s)" % (bn, st))
    shot(pg, "4-mismatch-desktop")
    print("3. entered again, right")
    pg.click("[data-bank-nobal-change]"); pg.wait_for_timeout(300)
    ok(pg.input_value("[data-bank-nobal-open]") == "100000", "Change shows the figures entered (%s)" % pg.input_value("[data-bank-nobal-open]"))
    enter(pg, "100000", "%.2f" % CLOSE)
    bn = banner(pg); st = pg.evaluate(ST, name)
    ok(bn and bn["kind"] == "checked" and "you entered" in bn["text"] and st["summaryOk"] is True and st["balBy"] == "you" and st["opening"] == OPENBAL, "checked: its lines agree with the opening and closing you entered (%s; %s)" % (bn, st))
    shot(pg, "5-checked-desktop")
    ok(pg.evaluate(ROWS, name)["states"] == states0, "the lines' states untouched (%s)" % pg.evaluate(ROWS, name)["states"])
    kept = pg.evaluate("async (file) => { const s = ((await BankDB.get('stmts:cMain')) || []).find(x => x.fileName === file); return s ? [s.opening, s.closing, s.balBy, s.summaryOk] : null; }", name)
    pg.wait_for_timeout(1200); kept = pg.evaluate("async (file) => { const s = ((await BankDB.get('stmts:cMain')) || []).find(x => x.fileName === file); return s ? [s.opening, s.closing, s.balBy, s.summaryOk] : null; }", name)
    ok(kept and kept[0] == OPENBAL and kept[2] == "you" and kept[3] is True, "kept with the statement (%s)" % kept)
    tab(pg, "stmts")
    ok("not balance-checked" not in pg.evaluate(LIST, name).lower(), "the list no longer says not balance-checked (%s)" % pg.evaluate(LIST, name))
    print("5. a later download overlapping it")
    w = upload(pg, ["icici-nobal-oct-later.pdf"]); cs = mine(w, "icici-nobal-oct-later.pdf")
    rs2 = pg.evaluate(ROWS, "icici-nobal-oct-later.pdf")
    ok(rs2["n"] == 3 and pg.evaluate(ROWS, name)["n"] == 12, "only its 3 new lines added, October's 12 kept (%s; %s)" % (rs2, [c["text"][:200] for c in cs]))
    ctx.close()

    print("4. the opening and closing printed")
    ctx, pg = setup(br)
    name = "icici-nobal-nov-printed.pdf"
    w = upload(pg, [name]); cs = mine(w, name); st = pg.evaluate(ST, name)
    ok(len(cs) == 1 and "10 lines read" in cs[0]["text"] and "agree with its opening and closing" in cs[0]["text"] and st["summaryOk"] is True and st["noBal"], "checked by itself (%s; %s)" % ([c["text"][:300] for c in cs], st))
    tab(pg, "lines", st["id"]); bn = banner(pg)
    ok(bn and bn["kind"] == "checked" and "it prints" in bn["text"], "nothing asked; the statement says its lines agree (%s)" % bn)
    shot(pg, "6-printed-desktop")
    ctx.close()

    print("7. a carry-forward line in the middle")
    ctx, pg = setup(br)
    name = "icici-nobal-dec-cf.pdf"
    w = upload(pg, [name]); cs = mine(w, name); st = pg.evaluate(ST, name)
    CF = """(file) => { const s = (B().stmts || []).find(x => x.fileName === file); const rows = B().cur === s.id ? B().rows : [];
      return rows.map(r => ({id: r.id, narr: r.narr, kind: r.rep ? r.rep.kind : '', why: r.rep ? r.rep.why : '', open: bankRepOpen(r), state: r.state})); }"""
    tab(pg, "lines", st["id"]); rows = pg.evaluate(CF, name)
    held = [r for r in rows if r["kind"] == "cf"]; glob = [r for r in rows if "GLOBAL" in r["narr"]]
    ok(len(rows) == 15 and sorted(r["narr"] for r in held) == ["Balance B/F", "Balance C/F"] and all(r["open"] and "carry-forward" in r["why"] for r in held), "both carry-forward lines held for review with their reason, not postable (%s)" % [(r["narr"], r["kind"], r["open"]) for r in rows if r["kind"] or "Bal" in r["narr"]])
    ok(glob and not glob[0]["kind"] and not glob[0]["open"], "NEFT-GLOBAL BFSI ...: an ordinary line (%s)" % glob)
    ok(cs and "carry-forward" in cs[0]["text"], "the card says so (%s)" % [c["text"][:400] for c in cs])
    mark = pg.evaluate("(id) => { const e = document.querySelector('[data-cf=\"' + id + '\"]'); return e ? e.innerText.replace(/\\s+/g, ' ') : ''; }", held[0]["id"])
    ok("Looks like a page carry-forward line, not a transaction" in mark and "Keep it" in mark and "Not a transaction" in mark, "the line says why, with Keep it and Not a transaction (%s)" % mark)
    pg.evaluate("(id) => document.querySelector('[data-cf=\"' + id + '\"]').scrollIntoView({block: 'center'})", held[0]["id"]); pg.wait_for_timeout(300)
    shot(pg, "10-carry-forward-desktop")
    pg.evaluate("(ids) => { B().rows.filter(r => ids.includes(r.id)).forEach(r => { r.state = 'ready'; r.ledger = 'Suspense'; }); }", [r["id"] for r in held])
    ok(pg.evaluate("() => B().rows.filter(r => r.state === 'ready' && !bankRepOpen(r)).length") == 0, "made ready, still held back from Tally (the gate the Tally file, Post and automatic posting use)")
    pg.evaluate("(ids) => { B().rows.filter(r => ids.includes(r.id)).forEach(r => { r.state = 'attention'; r.ledger = ''; }); render(); }", [r["id"] for r in held]); pg.wait_for_timeout(400)
    pg.click("[data-cf='%s'] [data-rep-keep]" % held[0]["id"]); pg.wait_for_timeout(300)
    pg.click("[data-cf='%s'] [data-rep-repeat]" % held[1]["id"]); pg.wait_for_timeout(300)
    rows = {r["id"]: r for r in pg.evaluate(CF, name)}
    ok(not rows[held[0]["id"]]["open"] and rows[held[1]["id"]]["state"] == "ignored", "Keep it: postable; Not a transaction: set aside, kept (%s)" % [rows[h["id"]] for h in held])
    ctx.close()

    print("6. a phone (iPhone 13)")
    ctx, pg = setup(br, phone=True)
    name = "icici-nobal-oct.pdf"
    w = upload(pg, [name]); cs = mine(w, name)
    shot(pg, "7-card-iphone")
    st = pg.evaluate(ST, name); tab(pg, "lines", st["id"])
    pg.evaluate("() => { const e = document.querySelector('[data-bank-nobal]'); if (e) e.scrollIntoView({block: 'start'}); window.scrollBy(0, -120); }"); pg.wait_for_timeout(300)
    bn = banner(pg)
    ok(bn and bn["kind"] == "ask", "the ask is there (%s)" % bn)
    shot(pg, "8-ask-iphone")
    ok(pg.evaluate("() => document.documentElement.scrollWidth <= window.innerWidth + 1"), "no sideways scroll")
    tab(pg, "stmts"); seen = pg.evaluate(LISTVIEW, st["id"]); pg.wait_for_timeout(300)
    ok("not balance-checked" in seen.lower() and pg.evaluate("(sid) => { const t = document.querySelector('[data-nl-stmt=\"' + sid + '\"] [data-nl-nobal]'); return !!t && t.getBoundingClientRect().height > 0; }", st["id"]), "iPhone 13: the list says not balance-checked (%s)" % seen[:200])
    shot(pg, "9-list-iphone")
    ctx.close()
    ok(not errors, "no page errors %s" % errors[:3])
    br.close()
srv.shutdown()
print("\n" + (str(len(fails)) + " FAILED" if fails else "all passed"))
sys.exit(1 if fails else 0)
