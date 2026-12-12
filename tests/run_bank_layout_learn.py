"""python3 run_bank_layout_learn.py - "Show FinCom the columns" (the owner, 12-Dec-2026: FinCom should read any bank's
statement without training anyone; when no reading ties, it asks ONCE and then remembers).

MADE-UP statements only (tests/banklayout_files.py, reportlab): a layout no reader of FinCom's can tie: Posted |
Particulars | Running Total | Paid Out | Paid In, the balance printed BEFORE the amounts, no heading named Date or
Balance, narrations over two lines, two pages. Through the Bank page, as a person does it:
  1. two such statements uploaded together: nothing is imported; "Show FinCom the columns" opens for the first, the second
     waits its turn (a queue, never one slot); the file's card says so too
  2. the columns marked on the first page (a click on a date; drags across the others; the first transaction line):
     the preview shows the first 10 lines and that the balance adds up on every line
  3. Import, while the second file may still be being read (the import waits for it, never dropped): every line with its
     date, printed amount, side and balance; the account number read from the page above the table
  4. the layout is kept on the firm's record (S.firm.bankLayouts, a list merged by id): an id, the time, page width, heading
     words (column words only) and column x positions; never an amount, a name, a narration or a number
  5. the second statement of the same layout is read by itself, without asking, without saving the firm record again
  6. Settings › Bank lists "Statement layouts FinCom learned"; Remove leaves a tombstone (deleted: {at, by}), never deletes
  7. a kept layout that no longer adds up (the bank changed its layout): the readers go on as before, and FinCom asks again
  8. not asked, as before this step: a statement printing the balance only on the last line of each day (read exactly as
     the readers read it without this step); a made-up invoice (a text PDF that is not a statement); a scanned statement
  9. learn() never keeps a name or an account number printed just above the column headings (only column words)
 10. two people each learn a layout: both kept by the firm pull's merge (firmMerge, merge3); a removal stays removed after
     a pull of an older copy
On the code before this change the step never opens (the statement is simply not read), so the test fails there.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_layout_learn.py
(BANKLAYOUT_SHOTS=<dir> saves screenshots; BANKLAYOUT_TAG names them: before / after.)"""
import os, sys, json, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import banklayout_files as BF
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BANKLAYOUT_PORT") or 8662)
SHOTS, TAG = os.environ.get("BANKLAYOUT_SHOTS", ""), os.environ.get("BANKLAYOUT_TAG", "after")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

TMP = tempfile.mkdtemp(prefix="banklayout-")
def tidy():
    for f in os.listdir(TMP): os.remove(os.path.join(TMP, f))
    os.rmdir(TMP)
def put(name, data):
    p = os.path.join(TMP, name); open(p, "wb").write(data); return p
FILES = BF.make()
PATHS = [put(name, data) for name, data, _, _ in FILES]
DAY_PDF, DAY_ROWS = BF.day_end()
DAY = put("dayend-dec-2026.pdf", DAY_PDF)
INVOICE = put("zz-invoice-118.pdf", BF.invoice())
SCAN = put("lotus-scanned.pdf", BF.scanned())

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = r"""async () => {
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain";
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.firm.bankLayouts = []; S.bank = null; await loadBank(c.id); render();
  window.__firmSaves = 0; const sf = Store.saveFirm; Store.saveFirm = function(){ window.__firmSaves++; return sf.apply(this, arguments); };
  return true; }"""
# the statement open now: its lines as checked by the page's own checks
NOW = r"""() => { const b = B(); if (!b) return null; const st = curStmt(); const rows = b.rows.map((x) => Object.assign({}, x));
  const chk = checkBalances(rows.slice(), {opening: null});
  return {n: b.rows.length, stmts: b.stmts.length, file: st ? st.fileName : "", acct: st ? (st.acct || "") : "", asks: (b.layoutAsks || []).map((a) => a.file.name), bad: chk.bad, busy: b.busy,
    rows: b.rows.map((x) => ({date: x.date, debit: x.debit, credit: x.credit, balance: x.balance, narr: x.narr}))}; }"""
IDLE = "() => { const b = B(); return b && !b.busy && !(uploadStatements.on && uploadStatements.on.has(b.cid)); }"

def same_rows(label, got, rows):
    good = [i for i, (g, r) in enumerate(zip(got, rows)) if g["date"] == r["date"].isoformat() and abs((g["balance"] or 0) - r["bal"]) < 0.01
            and abs((g["credit"] if r["cd"] == "CR" else g["debit"]) - r["amt"]) < 0.01 and not (g["debit"] if r["cd"] == "CR" else g["credit"])]
    ok(len(got) == len(rows) and len(good) == len(rows), "%s: every line with its date, printed amount, side and balance (%d of %d right, %d read)" % (label, len(good), len(rows), len(got)))
    nar = [i for i, (g, r) in enumerate(zip(got, rows)) if g["narr"].replace(" ", "") != " ".join(r["narr"]).replace(" ", "")]
    ok(not nar, "%s: each narration whole, a second line joined (wrong: %s %r)" % (label, nar[:4], got[nar[0]]["narr"] if nar else ""))

def wait(pg, js, ms=120000):
    try: pg.wait_for_function(js, timeout=ms); return True
    except Exception: return False

def shot(pg, what):
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "banklayout-%s-%s.png" % (TAG, what)), full_page=False)

def upload(pg, paths):
    pg.set_input_files("#bankIn", paths)

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2); pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(500)
    pg.evaluate(SEED); pg.wait_for_timeout(1200)

    print("1. two statements no reader can tie, uploaded together: FinCom asks for the columns, nothing is imported")
    upload(pg, [PATHS[0], PATHS[2]])
    asked = wait(pg, "() => !!document.querySelector('[data-bl-ask] canvas[data-bl-canvas]') && document.querySelector('[data-bl-page]').dataset.pw !== ''", 150000)
    if not asked: wait(pg, IDLE, 90000); pg.wait_for_timeout(800); shot(pg, "upload")
    ok(asked, "the step 'Show FinCom the columns' opens on its own")
    if not asked:
        br.close(); srv.shutdown(); tidy(); print("\nFAILED: %d" % len(fails)); raise SystemExit(1)
    ok(pg.locator("h2#blTitle").inner_text().strip() == "Show FinCom the columns", "the step's heading in plain words")
    shot(pg, "ask")

    print("2. the columns marked on the first page; the preview adds up")
    box = pg.locator("[data-bl-canvas]").bounding_box()
    PW, PH = float(pg.get_attribute("[data-bl-page]", "data-pw")), float(pg.get_attribute("[data-bl-page]", "data-ph"))
    def sx(x): return box["x"] + x / PW * box["width"]
    def sy(y): return box["y"] + (PH - y) / PH * box["height"]
    def drag(field, x0, x1, y=600):
        pg.click("[data-bl-field=%s]" % field); box.update(pg.locator("[data-bl-canvas]").bounding_box())
        pg.mouse.move(sx(x0), sy(y)); pg.mouse.down(); pg.mouse.move(sx((x0 + x1) / 2), sy(y), steps=4); pg.mouse.move(sx(x1), sy(y), steps=4); pg.mouse.up()
        pg.wait_for_timeout(150)
    def click(field, x, y):
        pg.click("[data-bl-field=%s]" % field); box.update(pg.locator("[data-bl-canvas]").bounding_box())
        pg.mouse.click(sx(x), sy(y)); pg.wait_for_timeout(150)
    click("date", BF.X_DATE + 10, 692 + 3)                 # a click on the first line's date: the column is found from it
    drag("narr", BF.X_NARR - 4, 300)
    drag("balance", 330, BF.R_BAL - 10)                   # drags that stop short of the amounts' right edges: widened to them
    drag("debit", 420, BF.R_OUT - 10)
    drag("credit", 505, BF.R_IN - 10)
    click("first", 200, 692 + 3)
    bands = pg.evaluate("() => [...document.querySelectorAll('[data-bl-band]')].map((e) => e.dataset.blBand).sort()")
    ok(bands == ["balance", "credit", "date", "debit", "narr"], "each column marked shows on the page (%s)" % bands)
    ok(wait(pg, "() => !!document.querySelector('[data-bl-preview]')", 10000), "the preview shows")
    pv = pg.evaluate("() => { const e = document.querySelector('[data-bl-preview]'); return e ? {n: +e.dataset.blN, ties: e.dataset.blTies, rows: document.querySelectorAll('[data-bl-row]').length, tie: e.querySelector('[data-bl-tie]').innerText, first: [...document.querySelectorAll('[data-bl-row=\"0\"] td')].map((t) => t.innerText)} : null; }") or {}
    R1 = FILES[0][2]
    ok(pv.get("ties") == "1" and pv.get("n") == len(R1), "the preview reads all %d lines and the balance adds up (%s: %r)" % (len(R1), pv.get("n"), pv.get("tie")))
    ok(pv.get("rows") == 10, "the first 10 lines are shown (%s)" % pv.get("rows"))
    f0 = pv.get("first") or []
    ok(len(f0) == 5 and BF.inr(R1[0]["bal"]) in f0[4] and BF.inr(R1[0]["amt"]) in (f0[2] if R1[0]["cd"] == "DR" else f0[3]), "the first line's amount and balance as printed (%s)" % f0)
    wait(pg, "() => (B().layoutAsks || []).length === 2", 150000)
    more = pg.evaluate("() => (document.querySelector('[data-bl-more]') || {dataset: {}}).dataset.blMore || ''")
    ok(more == "1", "the second file waits its turn, said on the step (%r)" % more)
    pg.locator("[data-bl-preview]").scroll_into_view_if_needed(); shot(pg, "marked")

    print("3. Import: the statement as printed, the balance tying on every line")
    pg.click("[data-bl-import]")
    wait(pg, "() => { const b = B(); return b && b.stmts.length >= 1; }", 150000); wait(pg, IDLE, 60000); pg.wait_for_timeout(1200)
    now = pg.evaluate(NOW)
    ok(now["stmts"] == 1 and now["file"] == "lotus-sep-2026.pdf", "imported as one statement (%d statements, %s)" % (now["stmts"], now["file"]))
    same_rows("September", now["rows"], R1)
    ok(now["bad"] == 0, "the running balance ties on every line (%d do not)" % now["bad"])
    ok(now["acct"].endswith("6789"), "the account number read from above the table (%r)" % now["acct"])
    ok(now["asks"] == ["lotus-nov-2026.pdf"] and pg.locator("[data-bl-ask]").count() == 1, "then the second file's step (%s)" % now["asks"])
    card = pg.evaluate("() => bankSayCards(B()).filter((c) => c.file === 'lotus-nov-2026.pdf').map((c) => (c.acts || []).map((a) => a.label).join(',')).join(' | ')")
    ok("Show FinCom the columns" in card, "the waiting file's card offers 'Show FinCom the columns' (%r)" % card)
    pg.click("[data-bl-ask] .bl-foot button:not([data-bl-import])"); pg.wait_for_timeout(400)
    ok(pg.locator("[data-bl-ask]").count() == 0, "Cancel closes it")
    shot(pg, "imported")

    print("4. the layout kept on the firm's record, with no amount, name, narration or number in it")
    kept = pg.evaluate("() => JSON.stringify(S.firm.bankLayouts || [])")
    L = json.loads(kept)
    ok(isinstance(L, list) and len(L) == 1 and L[0].get("id") and L[0].get("at"), "one layout kept for the firm, with its id and time (%d)" % len(L))
    leaks = [s for s in [BF.inr(r["amt"]) for r in R1] + [BF.inr(r["bal"]) for r in R1] + ["Sample", "Lotus", "Shop", "Bill", "UPI", "NEFT", "300123456789", "Customer", "by"] if s in kept]
    ok(not leaks, "no amount, name, narration, number or person in it (%s)" % leaks[:3])
    l0 = L[0] if L else {}
    ok(abs(l0.get("pageW", 0) - BF.W) < 1 and [h["s"] for h in l0.get("head", [])] == ["Posted", "Particulars", "Running", "Total", "Paid", "Out", "Paid", "In"] and set(l0.get("cols", {})) == {"date", "narr", "balance", "debit", "credit"},
       "kept by page width, column words and column x positions (%s, %s)" % (l0.get("pageW"), [h["s"] for h in l0.get("head", [])]))
    ok(l0.get("cols", {}).get("debit", [0, 0])[1] >= BF.R_OUT - 0.5 and l0.get("cols", {}).get("credit", [0, 0])[1] >= BF.R_IN - 0.5 and l0.get("cols", {}).get("narr", [0])[0] > BF.X_DATE + 50, "a drag short of the amounts is widened to their right edges (%s)" % l0.get("cols"))
    saved = pg.evaluate("async () => { const f = await IDBStore.get('config/firm').catch(() => null); return !!(f && Array.isArray(f.bankLayouts) && f.bankLayouts.length); }")
    ok(saved, "saved with the firm's record (config/firm), which syncs to the firm's cloud")

    print("5. the second statement of this layout is read by itself, without asking")
    saves0 = pg.evaluate("() => window.__firmSaves")
    upload(pg, [PATHS[1]])
    wait(pg, "() => { const b = B(); return b && (b.stmts.length === 2 || (b.layoutAsks || []).length > 0); }", 150000); wait(pg, IDLE, 60000); pg.wait_for_timeout(1200)
    now = pg.evaluate(NOW)
    ok(not now["asks"] and pg.locator("[data-bl-ask]").count() == 0, "not asked again")
    ok(now["stmts"] == 2 and now["file"] == "lotus-oct-2026.pdf", "imported (%d statements, %s open)" % (now["stmts"], now["file"]))
    same_rows("October", now["rows"], FILES[1][2])
    ok(now["bad"] == 0, "the running balance ties on every line (%d do not)" % now["bad"])
    lay = pg.evaluate("() => (B().layoutsRead = null, JSON.stringify(S.firm.bankLayouts))")
    ok(lay == kept, "the kept layout is not changed by reading with it")
    # (a save of the firm record for other reasons may happen; none from reading with the layout: no 'used' counter)
    ok('"used"' not in lay, "no counter written on each read (firm record saves during the read: %d)" % (pg.evaluate("() => window.__firmSaves") - saves0))

    print("6. Settings › Bank: the layouts FinCom learned, and Remove (a tombstone)")
    pg.evaluate("() => { bankAct('bankSettings'); render(); }"); pg.wait_for_timeout(800)
    sec = pg.locator("[data-bl-layouts]")
    ok(sec.count() == 1 and "Statement layouts FinCom learned" in sec.inner_text() and pg.locator("[data-bl-layout]").count() == 1, "the list shows the one layout")
    if sec.count(): sec.scroll_into_view_if_needed(); shot(pg, "settings")
    pg.locator("[data-bl-remove]").first.click(); pg.wait_for_timeout(500)
    st = pg.evaluate("() => S.firm.bankLayouts.map((x) => ({id: x.id, deleted: x.deleted || null, at: x.at}))")
    ok(len(st) == 1 and st[0]["deleted"] and st[0]["deleted"].get("at") and st[0]["at"] == st[0]["deleted"]["at"] and pg.locator("[data-bl-layout]").count() == 0,
       "Remove leaves a tombstone (deleted: {at, by}), gone from the list (%s)" % st)
    pg.evaluate("() => { bankSettingsShow(false); render(); }"); pg.wait_for_timeout(400)

    print("7. a kept layout that no longer adds up: FinCom asks again")
    pg.evaluate("(l) => { const x = JSON.parse(l); x.id = 'blStale'; const c = x.cols; [c.balance, c.credit] = [c.credit, c.balance]; S.firm.bankLayouts = [x]; }", json.dumps(l0))
    upload(pg, [PATHS[2]])
    ok(wait(pg, "() => !!document.querySelector('[data-bl-ask]')", 150000), "asked again")
    lead = pg.evaluate("() => (document.querySelector('.bl-lead') || {}).innerText || ''")
    ok("layout looks different" in lead, "said plainly that the bank's layout looks different (%r)" % lead[:90])
    wait(pg, IDLE, 60000)
    ok(pg.evaluate("() => B().stmts.length") == 2, "nothing imported meanwhile")
    pg.click("[data-bl-ask] .bl-foot button:not([data-bl-import])"); pg.wait_for_timeout(300)

    print("8. not asked, as before: balance only at the end of each day, an invoice, a scanned statement")
    upload(pg, [DAY]); wait(pg, "() => { const b = B(); return b && (b.stmts.length === 3 || (b.layoutAsks || []).length > 0); }", 150000); wait(pg, IDLE, 60000); pg.wait_for_timeout(800)
    now = pg.evaluate(NOW)
    ok(not now["asks"] and now["stmts"] == 3 and now["file"] == "dayend-dec-2026.pdf", "the end-of-day-balance statement is read without asking (%s, %s)" % (now["asks"], now["file"]))
    import base64
    plain = pg.evaluate("""async (b64) => { const bin = Uint8Array.from(atob(b64), c => c.charCodeAt(0));
      const r = await readStatement(new File([bin], 'dayend-dec-2026.pdf', {type: 'application/pdf'}));
      const L = await loadBankLayout(); return {v: L.verdict(r), rows: r.rows.map((x) => ({date: x.date, debit: x.debit, credit: x.credit, balance: x.balance, narr: x.narr}))}; }""", base64.b64encode(DAY_PDF).decode())
    ok(not plain["v"]["bad"], "its reading is not judged bad (%s)" % plain["v"])
    ok(plain["rows"] == now["rows"] and len(now["rows"]) == len(DAY_ROWS), "read exactly as the readers read it without this step (%d lines)" % len(now["rows"]))
    for path, what in [(INVOICE, "a made-up invoice"), (SCAN, "a scanned statement")]:
        n0 = pg.evaluate("() => B().stmts.length")
        upload(pg, [path]); pg.wait_for_timeout(1500); wait(pg, IDLE, 240000); pg.wait_for_timeout(800)
        asks = pg.evaluate("() => (B().layoutAsks || []).map((a) => a.file.name)")
        card = pg.evaluate("(n) => [...document.querySelectorAll('[data-upsay-id]')].map((e) => e.innerText).filter((t) => t.includes(n)).join(' | ')", os.path.basename(path))
        ok(not asks and "Show FinCom the columns" not in card, "%s: not asked (%s; %r)" % (what, asks, card[:120].replace("\n", " ")))

    print("9. learn() keeps only column words: never a name or an account number above the headings")
    lr = pg.evaluate("""async (pages) => { const L = await loadBankLayout();
      return L.learn(pages, {date: [40, 86], narr: [112, 300], balance: [312, 372], debit: [410, 462], credit: [500, 552]}, null, {}); }""", BF.private_page())
    words = [h["s"] for h in lr.get("head", [])]
    ok(words and all(w.lower() in ("posted", "particulars", "running", "total", "paid", "out", "in") for w in words) and not any(c.isdigit() for w in words for c in w),
       "only column words kept (%s)" % words)
    ok("Kumar" not in json.dumps(lr) and "300123456789" not in json.dumps(lr) and "6789" not in json.dumps(lr), "no name, no account number")

    print("10. the firm pull's merge: two people's layouts both kept; a removal stays removed")
    mg = pg.evaluate("""() => { const L = (id, at, more) => Object.assign({id, fp: 'fp' + id, bank: '', pageW: 595, head: [{s: 'Posted', x: 40}], cols: {date: [40, 86]}, at}, more || {});
      const A = L('blA', '2026-12-12T01:00:00Z'), B2 = L('blB', '2026-12-12T02:00:00Z');
      const Ad = Object.assign({}, A, {at: '2026-12-12T04:00:00Z', deleted: {at: '2026-12-12T04:00:00Z', by: 'u-zz-1'}});
      const keep = S.firm;
      try {
        const both = firmMerge({bankLayouts: [A]}, {bankLayouts: [B2]}).bankLayouts.map((x) => x.id).sort();
        const gone = firmMerge({bankLayouts: [Ad]}, {bankLayouts: [A, B2]}).bankLayouts.map((x) => x.id + (x.deleted ? '-' : '')).sort();
        const m3 = merge3({bankLayouts: []}, {bankLayouts: [A]}, {bankLayouts: [B2]}).bankLayouts.map((x) => x.id).sort();
        const m3gone = merge3({bankLayouts: [A]}, {bankLayouts: [Ad]}, {bankLayouts: [A, B2]}).bankLayouts.map((x) => x.id + (x.deleted ? '-' : '')).sort();
        return {both, gone, m3, m3gone};
      } finally { S.firm = keep; } }""")
    ok(mg["both"] == ["blA", "blB"] and mg["m3"] == ["blA", "blB"], "two people each learn a layout: both kept (%s, %s)" % (mg["both"], mg["m3"]))
    ok(mg["gone"] == ["blA-", "blB"] and mg["m3gone"] == ["blA-", "blB"], "a layout removed here stays removed after a pull of an older copy (%s, %s)" % (mg["gone"], mg["m3gone"]))

    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
tidy()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
