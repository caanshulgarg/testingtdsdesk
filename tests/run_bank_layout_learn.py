"""python3 run_bank_layout_learn.py - "Show FinCom the columns" (the owner, 12-Dec-2026: FinCom should read any bank's
statement without training anyone; when no reading ties, it asks ONCE and then remembers).

MADE-UP statements only (tests/banklayout_files.py, reportlab): a layout no reader of FinCom's can tie: Posted |
Particulars | Running Total | Paid Out | Paid In, the balance printed BEFORE the amounts, no heading named Date or
Balance, narrations over two lines, two pages. Through the Bank page, as a person does it:
  1. the first statement uploaded: nothing is imported; "Show FinCom the columns" opens (and the file's card says so)
  2. the columns marked on the first page (a click on a date; drags across the others; the first transaction line):
     the preview shows the first 10 lines and that the balance adds up on every line
  3. Import: every line with its date, printed amount, side and balance; the running balance ties on every line
  4. the layout is kept on the firm's record (S.firm.bankLayouts, synced with the firm): bank, page width, heading words
     and column x positions only, never an amount, a name, a narration or the account number
  5. the second statement of the same layout is read by itself, without asking, every line right
  6. Settings › Bank lists "Statement layouts FinCom learned"; Remove takes the layout away
  7. a kept layout that no longer adds up (the bank changed its layout): the readers go on as before, and FinCom asks again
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
FILES = BF.make()
PATHS = []
for name, data, _, _ in FILES:
    p = os.path.join(TMP, name); open(p, "wb").write(data); PATHS.append(p)

OPEN = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = r"""async () => {
  const c = newCompany({name: "Sample Works Pvt Ltd", gstin: "09ZZZPX1234Z1Z5"}); c.id = "cMain";
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank"; S.data[c.id] = {parties: {}, entries: {}, loaded: true};
  S.firm.bankLayouts = {}; S.bank = null; await loadBank(c.id); render(); return true; }"""
# the statement open now: its lines as checked by the page's own checks
NOW = r"""() => { const b = B(); if (!b) return null; const st = curStmt(); const rows = b.rows.map((x) => Object.assign({}, x)), meta = Object.assign({}, st || {});
  const chk = checkBalances(rows.slice(), {opening: null});
  return {n: b.rows.length, stmts: b.stmts.length, file: st ? st.fileName : "", ask: !!b.layoutAsk, bad: chk.bad, busy: b.busy,
    rows: b.rows.map((x) => ({date: x.date, debit: x.debit, credit: x.credit, balance: x.balance, narr: x.narr}))}; }"""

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

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1280, "height": 900}, device_scale_factor=2); pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(OPEN); pg.wait_for_timeout(500)
    pg.evaluate(SEED); pg.wait_for_timeout(1200)

    print("1. a statement no reader can tie: FinCom asks for the columns, nothing is imported")
    pg.set_input_files("#bankIn", PATHS[0])
    asked = wait(pg, "() => !!document.querySelector('[data-bl-ask] canvas[data-bl-canvas]') && document.querySelector('[data-bl-page]').dataset.pw !== ''", 150000)
    if not asked: wait(pg, "() => { const b = B(); return b && !b.busy; }", 60000); pg.wait_for_timeout(800); shot(pg, "upload")
    ok(asked, "the step 'Show FinCom the columns' opens on its own")
    if not asked:
        br.close(); srv.shutdown(); tidy(); print("\nFAILED: %d" % len(fails)); raise SystemExit(1)
    wait(pg, "() => { const b = B(); return b && !b.busy; }", 60000); pg.wait_for_timeout(600)
    now = pg.evaluate(NOW)
    ok(now["n"] == 0 and now["stmts"] == 0, "nothing imported while asking (%d lines, %d statements)" % (now["n"], now["stmts"]))
    ok(pg.locator("h2#blTitle").inner_text().strip() == "Show FinCom the columns", "the step's heading in plain words")
    card = pg.evaluate("() => (document.querySelector('[data-upsay-id]') || {}).innerText || ''")
    ok("Show FinCom the columns" in card, "the file's card offers 'Show FinCom the columns' (%r)" % card[:120])
    shot(pg, "ask")

    print("2. the columns marked on the first page; the preview adds up")
    box = pg.locator("[data-bl-canvas]").bounding_box()
    PW, PH = float(pg.get_attribute("[data-bl-page]", "data-pw")), float(pg.get_attribute("[data-bl-page]", "data-ph"))
    pg.locator("[data-bl-ask]").evaluate("(e) => e.scrollTop = 0")
    def sx(x): return box["x"] + x / PW * box["width"]
    def sy(y): return box["y"] + (PH - y) / PH * box["height"]
    def drag(field, x0, x1, y=600):
        pg.click("[data-bl-field=%s]" % field)
        box2 = pg.locator("[data-bl-canvas]").bounding_box(); box.update(box2)
        pg.mouse.move(sx(x0), sy(y)); pg.mouse.down(); pg.mouse.move(sx((x0 + x1) / 2), sy(y), steps=4); pg.mouse.move(sx(x1), sy(y), steps=4); pg.mouse.up()
        pg.wait_for_timeout(150)
    def click(field, x, y):
        pg.click("[data-bl-field=%s]" % field)
        box2 = pg.locator("[data-bl-canvas]").bounding_box(); box.update(box2)
        pg.mouse.click(sx(x), sy(y)); pg.wait_for_timeout(150)
    click("date", BF.X_DATE + 10, 692 + 3)                 # a click on the first line's date: the column is found from it
    drag("narr", BF.X_NARR - 4, 300)
    drag("balance", 312, BF.R_BAL + 4)
    drag("debit", 402, BF.R_OUT + 4)
    drag("credit", 492, BF.R_IN + 4)
    click("first", 200, 692 + 3)
    bands = pg.evaluate("() => [...document.querySelectorAll('[data-bl-band]')].map((e) => e.dataset.blBand).sort()")
    ok(bands == ["balance", "credit", "date", "debit", "narr"], "each column marked shows on the page (%s)" % bands)
    prev = wait(pg, "() => !!document.querySelector('[data-bl-preview]')", 10000)
    ok(prev, "the preview shows")
    pv = pg.evaluate("() => { const e = document.querySelector('[data-bl-preview]'); return e ? {n: +e.dataset.blN, ties: e.dataset.blTies, rows: document.querySelectorAll('[data-bl-row]').length, tie: e.querySelector('[data-bl-tie]').innerText, first: [...document.querySelectorAll('[data-bl-row=\"0\"] td')].map((t) => t.innerText)} : null; }") or {}
    R1 = FILES[0][2]
    ok(pv.get("ties") == "1" and pv.get("n") == len(R1), "the preview reads all %d lines and the balance adds up (%s: %r)" % (len(R1), pv.get("n"), pv.get("tie")))
    ok(pv.get("rows") == 10, "the first 10 lines are shown (%s)" % pv.get("rows"))
    f0 = pv.get("first") or []
    ok(len(f0) == 5 and BF.inr(R1[0]["bal"]) in f0[4] and BF.inr(R1[0]["amt"]) in (f0[2] if R1[0]["cd"] == "DR" else f0[3]), "the first line's amount and balance as printed (%s)" % f0)
    pg.locator("[data-bl-preview]").scroll_into_view_if_needed(); shot(pg, "marked")

    print("3. Import: the statement as printed, the balance tying on every line")
    pg.click("[data-bl-import]")
    wait(pg, "() => { const b = B(); return b && b.rows.length > 0 && !b.busy; }", 120000); pg.wait_for_timeout(1200)
    now = pg.evaluate(NOW)
    ok(not now["ask"] and now["stmts"] == 1, "imported as one statement, the step closed (%d statements)" % now["stmts"])
    same_rows("September", now["rows"], R1)
    ok(now["bad"] == 0, "the running balance ties on every line (%d do not)" % now["bad"])
    shot(pg, "imported")

    print("4. the layout kept on the firm's record, with no amount, name or narration in it")
    kept = pg.evaluate("() => JSON.stringify(S.firm.bankLayouts || {})")
    L = list(json.loads(kept).values())
    ok(len(L) == 1, "one layout kept for the firm (%d)" % len(L))
    leaks = [s for s in [BF.inr(r["amt"]) for r in R1] + [BF.inr(r["bal"]) for r in R1] + ["Sample Traders", "Shop", "Bill ref", "UPI/", "NEFT/", "300123456789", "Sample Works"] if s in kept]
    ok(not leaks, "no amount, name, narration or account number in it (%s)" % leaks[:3])
    if L:
        l0 = L[0]
        ok(abs(l0.get("pageW", 0) - BF.W) < 1 and {"Posted", "Particulars", "Paid Out", "Paid In"} <= {h["s"] for h in l0.get("head", [])} and set(l0.get("cols", {})) == {"date", "narr", "balance", "debit", "credit"},
           "kept by page width, heading words and column x positions (%s, %s)" % (l0.get("pageW"), [h["s"] for h in l0.get("head", [])]))
    saved = pg.evaluate("async () => { const f = await IDBStore.get('config/firm').catch(() => null); return !!(f && f.bankLayouts && Object.keys(f.bankLayouts).length); }")
    ok(saved, "saved with the firm's record (config/firm), which syncs to the firm's cloud")

    print("5. the second statement of this layout is read by itself, without asking")
    pg.set_input_files("#bankIn", PATHS[1])
    wait(pg, "() => { const b = B(); return b && b.stmts.length === 2 && !b.busy || !!(b && b.layoutAsk); }", 150000); pg.wait_for_timeout(1200)
    now = pg.evaluate(NOW)
    ok(not now["ask"] and pg.locator("[data-bl-ask]").count() == 0, "not asked again")
    ok(now["stmts"] == 2 and now["file"] == "lotus-oct-2026.pdf", "imported (%d statements, %s open)" % (now["stmts"], now["file"]))
    same_rows("October", now["rows"], FILES[1][2])
    ok(now["bad"] == 0, "the running balance ties on every line (%d do not)" % now["bad"])
    used = pg.evaluate("() => Object.values(S.firm.bankLayouts || {}).map((l) => l.used || 0)")
    ok(used == [1], "the kept layout is counted as used (%s)" % used)

    print("6. Settings › Bank: the layouts FinCom learned, and Remove")
    pg.evaluate("() => { bankAct('bankSettings'); render(); }"); pg.wait_for_timeout(800)
    sec = pg.locator("[data-bl-layouts]")
    ok(sec.count() == 1 and "Statement layouts FinCom learned" in sec.inner_text() and pg.locator("[data-bl-layout]").count() == 1, "the list shows the one layout")
    if sec.count(): sec.scroll_into_view_if_needed(); shot(pg, "settings")
    pg.locator("[data-bl-remove]").first.click(); pg.wait_for_timeout(500)
    left = pg.evaluate("() => Object.keys(S.firm.bankLayouts || {}).length")
    ok(left == 0 and pg.locator("[data-bl-layout]").count() == 0, "Remove takes it away (%d left)" % left)
    pg.evaluate("() => { bankSettingsShow(false); render(); }"); pg.wait_for_timeout(400)

    print("7. a kept layout that no longer adds up: FinCom asks again")
    pg.evaluate("(l) => { const x = JSON.parse(l); const c = x.cols; [c.balance, c.credit] = [c.credit, c.balance]; S.firm.bankLayouts = {[x.fp]: x}; }", json.dumps(L[0]) if L else "{}")
    pg.set_input_files("#bankIn", PATHS[2])
    again = wait(pg, "() => !!document.querySelector('[data-bl-ask]')", 150000)
    ok(again, "asked again")
    lead = pg.evaluate("() => (document.querySelector('.bl-lead') || {}).innerText || ''")
    ok("layout looks different" in lead, "said plainly that the bank's layout looks different (%r)" % lead[:90])
    wait(pg, "() => { const b = B(); return b && !b.busy; }", 60000)
    ok(pg.evaluate("() => B().stmts.length") == 2, "nothing imported meanwhile")
    ok(not errors, "no page errors %s" % errors[:2])
    br.close()
srv.shutdown()
tidy()
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails)); raise SystemExit(1 if fails else 0)
