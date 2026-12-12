"""python3 run_bank_upload_hang.py - Sentry FINCOM-APP-STAGING-1J (12-Dec-2026): "Page blocked" for 4.1 s on the Bank page
when a statement upload card's button was pressed (button[data-upsay-act], app/src/parts/bank/UploadSay.jsx): the card's
button reads the statement again (upSayRetry -> uploadStatements -> readStatement): the heading-free reader's three line
groupings over every page in one go, then the statement's first drawing (100 lines) with the end of the upload's work.
Before the fix: tasks of 340-370 ms (the reading) and 510-980 ms (the drawing).

A MADE-UP 42-page statement (reportlab; the ICICI-style DETAILED STATEMENT of run_bank_icici_detailed2.py, 900 rows: the
heading-free reader reads it). Its first upload ends with a card whose button reads it again ("Try again": the reading
broke once, made so here), while the client's earlier statement (another account, 60 lines) is open on the page. With
the computer slowed 4 times (as a slow office computer) and a long-task observer, the card's button is pressed:
 - no task longer than 300 ms from the press until the statement is added and its card says so;
 - the lines read are exactly those the page's readers give for the file (the same rows, the same order), and add up
   to the file's: 900 lines, every DR/CR and balance as printed.
Also (review of bf9ca77e7): a made-up statement with stray lines before its first transaction and that transaction split
over lines wide apart is read exactly as with the three line groupings always tried, its first transaction too.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_upload_hang.py
(UPHANG_PROFILE=1 prints the functions that took the most time while the button's work ran)"""
import os, io, re, sys, json, base64, datetime, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
from reportlab.pdfgen import canvas
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UPHANG_PORT") or 8593)
SLOW = float(os.environ.get("UPHANG_SLOW") or 4)
BUDGET = 300
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
def inr(v):
    s = "%.2f" % v; whole, dec = s.split("."); neg = whole.startswith("-"); whole = whole.lstrip("-")
    if len(whole) > 3:
        head, tail = whole[:-3], whole[-3:]; parts = []
        while len(head) > 2: parts.insert(0, head[-2:]); head = head[:-2]
        if head: parts.insert(0, head)
        whole = ",".join(parts) + "," + tail
    return ("-" if neg else "") + whole + "." + dec

# the made-up statement (as tests/run_bank_icici_detailed2.py's statement A, longer)
COMPANY, ACCT = "HERON FIELD SERVICES PRIVATE LIMITED", "445506078812"
PEOPLE = ["/AnilVermaKu", "/RituSharma", "/DeepakNairP", "/KavyaMenonS", "/RohanDasGu", "/IshaKapoorT"]
IFSCS = ["UCBA0000123", "HDFC0004567", "KKBK0007890", "PUNB0011100", "SBIN0022200"]
def rows_a(n):
    rows, bal, d = [], 1386000.55, datetime.date(2026, 4, 1)
    for i in range(n):
        credit = i % 7 == 5 or i % 13 == 9
        amt = float([600000, 245000.5, 1200000][i % 3]) if credit else float(2000 + (i * 7919) % 61000) + (0.25 if i % 4 == 1 else 0)
        if not credit and amt >= bal: amt = round(bal / 4, 2)
        bal = round(bal + amt if credit else bal - amt, 2)
        if credit: desc = (["NEFT-HDFC%09d-HERON FIELD" % (i * 7331), "SERVICES PRIVATE LIMITE-", "ATTN PAYMENT -%011d-" % (i * 104729)], "top")
        elif i % 4 == 2: desc = (["INF/INFT/%012d/90012345" % (46250000000 + i), PEOPLE[i % 6] + "/Field Sep 2026 Payroll"], "split")
        else: desc = (["INF/NEFT/IN4262%010d/%s/759" % (i * 104729, IFSCS[i % 5]), "19756 /HFS Salary Sep 2026"] + (["/EXTRA%d" % i] if i % 3 == 0 else []), "name")
        rows.append({"no": i + 1, "id": "S%08d" % (47900000 + i * 977), "date": d, "cd": "CR" if credit else "DR", "amt": amt, "bal": bal,
                     "desc": desc[0], "kind": desc[1], "postedLow": i % 5 == 3})
        if i % 4 == 3: d += datetime.timedelta(days=1)
    return rows
def pdf_a(rows, acct=ACCT):
    buf = io.BytesIO(); W, H = 920, 1320
    c = canvas.Canvas(buf, pagesize=(W, H)); c.setTitle("Detailed statement")
    def txt(x, y, s, size=12): c.setFont("Helvetica", size); c.drawString(x, y, s)
    def rtxt(xr, y, s, size=12): c.setFont("Helvetica", size); c.drawRightString(xr, y, s)
    c.setFont("Helvetica-Bold", 15); c.drawString(366, 1199.4, "DETAILED STATEMENT")
    txt(204.9, 1093.5, "Transactions List -"); txt(313, 1093.5, "-%s (INR) - %s" % (COMPANY, acct))
    for x, s in [(8, "No."), (37.6, "Transactio"), (105.8, "Value Date"), (199.1, "Txn Posted Date"), (337.2, "ChequeNo."), (518.2, "Description"), (695.3, "Cr/Dr"), (745.3, "Transaction"), (841.9, "Available")]: txt(x, 1072.6, s, 11)
    for x, s in [(58.2, "n ID"), (738.9, "Amount(INR)"), (822.4, "Balance(INR")]: txt(x, 1057.5, s, 11)
    txt(894.7, 1042.4, ")", 11)
    Y, pages = 995.1, 1
    for r in rows:
        tall = len(r["desc"]) > 2 or r["kind"] == "top"
        if Y - (21 if tall else 14) < 40: c.showPage(); Y = 1275.1; pages += 1
        b = inr(r["bal"]); up = 7 if len(b) >= 12 else 0
        dt = r["date"].strftime("%d/%m/%Y"); posted = dt + " 05:%02d:%02d PM" % (r["no"] % 60, (r["no"] * 7) % 60)
        rtxt(899, Y + up, b)
        rtxt(28.5, Y, str(r["no"])); txt(39.8, Y + 7, r["id"]); txt(109, Y + 7, dt); txt(184.3, Y if r["postedLow"] else Y + 7, posted); txt(369.5, Y, "-")
        ds = r["desc"]
        if r["kind"] == "top": [txt(417, Y + 14 - 14 * k, s) for k, s in enumerate(ds)]
        elif r["kind"] == "split": txt(417, Y + 7, ds[0]); txt(417, Y - 7, ds[1])
        else:
            txt(417, Y + 14, ds[0]); txt(417, Y, ds[1]); txt(610.4, Y, PEOPLE[r["no"] % 6])
            if len(ds) > 2: txt(417, Y - 14, ds[2])
        txt(704.3, Y + 0.7, r["cd"], 10); rtxt(819, Y + 0.7, inr(r["amt"]), 10)
        Y -= 62 if tall else 55
    c.save(); return buf.getvalue(), pages

# part 2 (review of bf9ca77e7): stray lines before the first transaction (a dated line with no amounts, an amounts-only
# line), and the first transaction itself split over lines wide apart (its date, its narration, then its amounts and
# balance well below): the reader that stops early reads it exactly as the three groupings always tried read it
def pdf_split(n=30):
    buf = io.BytesIO(); c = canvas.Canvas(buf, pagesize=(600, 842))
    def txt(x, y, s, size=10): c.setFont("Helvetica", size); c.drawString(x, y, s)
    def rtxt(xr, y, s, size=10): c.setFont("Helvetica", size); c.drawRightString(xr, y, s)
    txt(40, 800, "Statement of account", 13); txt(40, 784, "Statement date 01/05/2026"); rtxt(580, 768, "1,25,000.00"); txt(40, 768, "Opening balance")
    txt(40, 744, "Date"); txt(110, 744, "Particulars"); rtxt(440, 744, "Debit"); rtxt(510, 744, "Credit"); rtxt(580, 744, "Balance")
    bal, Y, rows, d = 125000.0, 722, [], datetime.date(2026, 4, 1)
    for i in range(n):
        amt = float(1000 + (i * 733) % 9000) + 0.5 * (i % 2); cr = i % 4 == 2
        bal = round(bal + amt if cr else bal - amt, 2); rows.append((d.isoformat(), 0 if cr else amt, amt if cr else 0, bal))
        if i == 0:      # the first transaction: date, narration, then amounts and balance, each on its own line
            txt(40, Y, d.strftime("%d/%m/%Y")); txt(110, Y - 7, "NEFT/OPENING/MADEUP TRADERS"); rtxt(510 if cr else 440, Y - 14, inr(amt)); rtxt(580, Y - 14, inr(bal)); Y -= 30
        else:
            txt(40, Y, d.strftime("%d/%m/%Y")); txt(110, Y, "UPI/%09d/made up shop %d" % (700000 + i * 31, i)); rtxt(510 if cr else 440, Y, inr(amt)); rtxt(580, Y, inr(bal)); Y -= 18
        if i % 3 == 2: d += datetime.timedelta(days=1)
    c.save(); return buf.getvalue(), rows
SPLIT, SPLIT_ROWS = pdf_split()
SAME = """async ([b64]) => { await ensurePdfJs(); const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)), pages = await pdfTextPages(new File([bin], 'split.pdf'));
  const cp = () => pages.map(g => Object.assign({}, g, {items: g.items.map(i => Object.assign({}, i))}));
  let b; for (const t of [.5, 1.2, -1.2]){ const p = parseByLines(cp(), t), s = p.rows.filter(r => !r.repaired && !r.balWarn).length - p.rows.filter(r => r.repaired).length / 1e5; if (!b || s > b.s) b = {p, s, t}; }
  const n = parseByLines(cp()), a = await parseByLines.async(cp());
  return {same: JSON.stringify(b.p) === JSON.stringify(n) && JSON.stringify(n) === JSON.stringify(a), t: b.t, rows: n.rows.map(r => [r.date, r.debit, r.credit, r.balance])}; }"""
ROWS = rows_a(900)
PDF, NPAGES = pdf_a(ROWS)
EARLIER, _ = pdf_a(rows_a(60), "445506079934")          # an earlier statement of another account of the client, open on the page

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = r"""async () => {
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain"; c.bankAccounts = [{id: "a1", bank: "ICICI Bank", acct: ACCT, last4: ACCT.slice(-4), ifsc: "ICIC0004321", ledger: "ICICI Bank"}];
  choiceConfirm(c, "bank:a1", "ICICI Bank");
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.bank = null; await loadBank(c.id); render(); return true; }""".replace("ACCT", json.dumps(ACCT))
# the file as the page has it, and the reading the page's readers give for it (no throttling, no upload)
FILE = """([b64, name, key]) => { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0)); window[key || '__f'] = new File([bin], name, {type: 'application/pdf', lastModified: 1765500000000}); return true; }"""
EARLY = "async () => { await uploadStatements([window.__e], null, {byHand: true}); bankSayDismiss(B(), ''); return [B().stmts.length, (B().rows || []).length]; }"
DIRECT = """async () => { const keep = window.upStep; window.upStep = undefined;
  try { const p = await readStatement(window.__f, () => {}); return {method: p.method, rows: p.rows.map((r) => [r.date, +r.debit || 0, +r.credit || 0, r.balance, r.narr])}; } finally { window.upStep = keep; } }"""
# the first upload: its reading breaks once (a program error), so its card offers to read it again (Try again)
FIRST = """async () => { const real = readStatement; let once = true;
  window.readStatement = async function(){ if (once){ once = false; throw new Error("made-up break for the test"); } return real.apply(this, arguments); };
  try { await uploadStatements([window.__f], null, {byHand: true}); } finally { window.readStatement = real; }
  return (bankSayCards(B()) || []).map((c) => [c.kind, (c.acts || []).map((a) => a.label)]); }"""
WATCH = """() => { const w = window.__w = {long: [], t0: performance.now()};
  new PerformanceObserver((l) => l.getEntries().forEach((e) => w.long.push([Math.round(e.startTime - w.t0), Math.round(e.duration)]))).observe({type: "longtask"});
  return true; }"""
DONE = "() => !!(B() && !B().busy && !(uploadStatements.on && uploadStatements.on.has(B().cid)) && document.querySelector('[data-upsay-card=\"added\"], [data-upsay-card=\"ok\"]'))"
GOT = "() => ({rows: (B().rows || []).map((r) => [r.date, +r.debit || 0, +r.credit || 0, r.balance, r.narr]), cards: (bankSayCards(B()) || []).map((c) => [c.kind, c.title])})"

def profile_top(prof, n=int(os.environ.get("UPHANG_TOP") or 12)):
    # the samples split into tasks at the idle ones; for each long task, the functions it spent its time in
    nodes = {x["id"]: x for x in prof["nodes"]}; parent = {}
    for x in prof["nodes"]:
        for c in x.get("children") or []: parent[c] = x["id"]
    name = lambda f: "%s %s:%d:%d" % (f["functionName"] or "(anon)", f["url"].rsplit("/", 1)[-1].split("?")[0], f["lineNumber"], f["columnNumber"])
    dt = prof.get("timeDeltas") or []; smp = prof.get("samples") or []
    tasks, cur = [], None
    for i, sid in enumerate(smp):
        d = dt[i + 1] if i + 1 < len(dt) else 0
        if nodes[sid]["callFrame"]["functionName"] == "(idle)":
            if cur: tasks.append(cur); cur = None
            continue
        cur = cur or {"ms": 0, "incl": {}}; cur["ms"] += d / 1000
        seen, x = set(), sid
        while x is not None:
            k = name(nodes[x]["callFrame"])
            if k not in seen and not k.startswith("("): seen.add(k); cur["incl"][k] = cur["incl"].get(k, 0) + d / 1000
            x = parent.get(x)
    if cur: tasks.append(cur)
    return [(t["ms"], sorted(t["incl"].items(), key=lambda kv: -kv[1])[:n]) for t in sorted(tasks, key=lambda t: -t["ms"])[:4] if t["ms"] > 100]

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1440, "height": 900})
    ctx.route(re.compile(r"^https?://(?!localhost[:/])"), lambda r: r.abort("connectionrefused"))
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    pg.goto("http://localhost:%d/" % PORT); pg.evaluate(OPEN)
    pg.wait_for_function("() => typeof S === 'object' && S && S.firm && document.querySelector('#app')", timeout=30000); pg.wait_for_timeout(400)
    pg.evaluate(SEED); pg.wait_for_timeout(800)
    pg.evaluate("() => Promise.all([typeof bankOv === 'function' ? bankOv() : 0, typeof ensurePdfJs === 'function' ? ensurePdfJs() : 0, window.loadBankLayout ? loadBankLayout() : 0]).catch(() => 0)")
    pg.evaluate(FILE, [base64.b64encode(PDF).decode(), "detailed-statement-45-pages.pdf"])
    print("A made-up %d-page statement, %d lines; its reading by the page's readers, as the file's own" % (NPAGES, len(ROWS)))
    direct = pg.evaluate(DIRECT)
    want = [[r["date"].isoformat(), r["amt"] if r["cd"] == "DR" else 0, r["amt"] if r["cd"] == "CR" else 0, r["bal"]] for r in ROWS]
    same = [g[:4] == w for g, w in zip([[x[0], x[1], x[2], x[3]] for x in direct["rows"]], want)]
    ok(len(direct["rows"]) == len(ROWS) and all(same), "the readers read every line as printed: %d of %d (%s)" % (sum(same), len(ROWS), direct["method"]))
    pg.evaluate(FILE, [base64.b64encode(EARLIER).decode(), "earlier-statement.pdf", "__e"])
    early = pg.evaluate(EARLY); pg.wait_for_timeout(1500)
    ok(early == [1, 60], "the client's earlier statement (another account, 60 lines) is open on the page (%s)" % early)
    sp = pg.evaluate(SAME, [base64.b64encode(SPLIT).decode()])
    ok(sp["same"], "stray lines before the first transaction, and the first split over lines wide apart: read as the three groupings always tried read it (kept: %s; %d lines)" % (sp["t"], len(sp["rows"])))
    ok(len(sp["rows"]) == len(SPLIT_ROWS) and sp["rows"][0] == list(SPLIT_ROWS[0]), "  its first transaction read too (%s; %d of %d lines)" % (sp["rows"][:1], len(sp["rows"]), len(SPLIT_ROWS)))
    cards = pg.evaluate(FIRST); pg.wait_for_timeout(500)
    btn = pg.locator('[data-upsay-card="broke"] button[data-upsay-act="0"]')
    ok(btn.count() == 1 and "Try again" in btn.inner_text(), "the first upload's card offers to read it again (%s)" % cards)
    print("Its card's button pressed, the computer %gx slower" % SLOW)
    cdp = ctx.new_cdp_session(pg); cdp.send("Emulation.setCPUThrottlingRate", {"rate": SLOW})
    prof = os.environ.get("UPHANG_PROFILE")
    if prof: cdp.send("Profiler.enable"); cdp.send("Profiler.setSamplingInterval", {"interval": 500}); cdp.send("Profiler.start")
    pg.evaluate(WATCH); pg.wait_for_timeout(100)
    if btn.count(): btn.click()
    try: pg.wait_for_function(DONE, timeout=240000, polling=250)
    except Exception as e: ok(False, "the reading did not end: " + str(e).splitlines()[0][:100])
    pg.wait_for_timeout(800)
    w = pg.evaluate("() => window.__w.long")
    if prof:
        for ms, top in profile_top(cdp.send("Profiler.stop")["profile"]):
            print("    a task of %d ms (profiled):" % ms); [print("      %7.0f ms  %s" % (v, k)) for k, v in top]
    cdp.send("Emulation.setCPUThrottlingRate", {"rate": 1})
    longest = max([t[1] for t in w] or [0])
    print("    long tasks (start ms, ms): %s" % sorted(w, key=lambda t: -t[1])[:10])
    ok(longest <= BUDGET, "no task over %d ms from the press until the statement is added (longest %d ms, %d long tasks, %d ms in all)" % (BUDGET, longest, len(w), sum(t[1] for t in w)))
    got = pg.evaluate(GOT)
    ok(got["rows"] == direct["rows"], "the lines added are exactly those the readers give for the file (%d lines added, %d read)" % (len(got["rows"]), len(direct["rows"])))
    ok(len(got["rows"]) == len(ROWS) and abs(sum(r[1] for r in got["rows"]) - sum(w_[1] for w_ in want)) < 0.01 and abs(sum(r[2] for r in got["rows"]) - sum(w_[2] for w_ in want)) < 0.01,
       "they add up to the file's: %d lines, debits %s, credits %s" % (len(ROWS), inr(sum(w_[1] for w_ in want)), inr(sum(w_[2] for w_ in want))))
    ok(any(c[0] in ("added", "ok") for c in got["cards"]), "the card says it was added (%s)" % got["cards"][:2])
    ok(not errors, "no page errors" + ("" if not errors else ": " + errors[0]))
    br.close()
srv.shutdown()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
