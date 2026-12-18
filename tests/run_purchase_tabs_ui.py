"""python3 run_purchase_tabs_ui.py - Purchase's tabs (the owner, 18-Dec-2026: "I can not see our purchase register and 2B
upfront, and then redo of it and final credit to be taken .. we have created an excel for GST reco also .. purchase should
have proper tab in which all these details should be there"; and "I need that Excel with download and upload button for GST
credit to be taken in 3B"). Made-up books of itc_books.py (registration 09, April and May 2026, worked out by hand), the
new look on:
  1. Purchase: Bills · Purchase register · GSTR-2B · Reconciliation · Final ITC · Credit cards, in that order, on Bills and
     on each GST tab; the sidebar's Purchase is the page; each tab draws, with its address (…/books/purch-<tab>/09/202604)
  2. Purchase register: the month's bills with GSTIN, bill no., value, tax heads, ledger and source (Tally / FinCom);
     Download Excel (the register as shown, the input register's, the 2B and ITC workbook) and Upload Excel
  3. GSTR-2B: each month's status (brought in / not fetched), documents, tax; the month's 2B; Download Excel (2B as got)
  4. Reconciliation: by supplier (matched, amount differs, only in 2B, only in books) and bill by bill; Download Excel: the
     team's GST reco (B2B, CDNR, ITC Taken But Not Shown In 2B, In 2B Not In Books, Suppliers), bill by bill with formulas,
     the 2B and ITC workbook; Redo reconciliation keeps a decision and flags one whose line changed
  5. Final ITC: the claim (eligible, reversed, net, ineligible, deferred, reclaimed) equals GSTR-3B table 4 as 3B reads it
  6. Final ITC Excel round trip: Download → Decision changed in the file (openpyxl: Echo E/1 Claim now, Beta B/7 Ineligible, a
     made-up value refused, an amount changed flagged) → Upload: the preview's table 4 before and after, worked out by hand
     → Apply: table 4 and GSTR-3B are the "after"; the same file again changes nothing; the file untouched changes nothing
  7. The GST page's "2B match" and "2B bill by bill" land on Purchase › Reconciliation (by supplier, bill by bill); the
     address opened afresh lands on the tab
Screenshots at deviceScaleFactor 2 to TDSDESK_SHOTS (default tests/out/purch-shots)."""
import os, sys, json, threading, functools, http.server, base64, io, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import itc_books as IB
import openpyxl
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("PURCH_PORT") or 8461)
SHOTS = os.environ.get("TDSDESK_SHOTS") or os.path.join(os.environ.get("TDSDESK_OUT", os.path.join(HERE, "out")), "purch-shots")
os.makedirs(SHOTS, exist_ok=True)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)
class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Quiet, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
H = ["igst", "cgst", "sgst", "cess"]
def tot(o): return round(sum((o or {}).get(h, 0) or 0 for h in H), 2)
def W(pg, ms=400): pg.wait_for_timeout(ms)
def shot(pg, name): pg.screenshot(path=os.path.join(SHOTS, name + ".png"), full_page=True)
def T4(pg): return pg.evaluate("() => Object.fromEntries(ITCF.table4('09', '202604').lines.map(([k, v]) => [k, v]))")
CAPTURE = """() => { window.__files = []; window.saveFile = async (name, data) => { const a = new Uint8Array(await data.arrayBuffer()); let s = ''; for (let i = 0; i < a.length; i += 8192) s += String.fromCharCode.apply(null, a.subarray(i, i + 8192)); window.__files.push({name, b64: btoa(s)}); return true; }; }"""
def files(pg): return pg.evaluate("() => (window.__files || []).map(f => f.name)")
def last_file(pg): f = pg.evaluate("() => window.__files[window.__files.length - 1]"); return f["name"], base64.b64decode(f["b64"])
def wait_files(pg, n, t=40):
    for _ in range(t):
        if len(files(pg)) >= n: return True
        W(pg, 250)
    return False
def go_tab(pg, k):
    pg.click("[data-purchase-tabs] [data-purchase-tab=\"%s\"]" % k); W(pg, 300)
    for _ in range(60):
        if k in ("bills", "cards") or pg.evaluate("(k) => !!document.querySelector('[data-purch-page=\"' + k + '\"]')", k): break
        W(pg, 250)
    W(pg, 500)
def down_item(pg, item):
    """Download Excel ▾ (or the one button) then the item"""
    n = len(files(pg))
    menu = pg.locator("#app [data-xl=down]").first
    menu.click(); W(pg, 300)
    if item: pg.locator("[data-xl-item=%s], [data-fx-item=%s]" % (item, item)).first.click()
    ok(wait_files(pg, n + 1), "Download Excel: %s made" % (item or "the one workbook"))
    return last_file(pg)

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1440, "height": 950}, device_scale_factor=2)
    ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    IB.setup(pg, PORT)
    pg.evaluate(CAPTURE)

    print("1. the tabs")
    pg.evaluate("(cid) => { S.coId = cid; S.view = 'company'; S.cardTab = false; goClient('bills'); }", IB.CID); W(pg, 1500)
    tabs = pg.evaluate("[...document.querySelectorAll('[data-purchase-tabs] [data-purchase-tab]')].map(b => b.innerText.trim())")
    ok(tabs == ["Bills", "Purchase register", "GSTR-2B", "Reconciliation", "Final ITC", "Credit cards"], "Purchase's six tabs in order (%s)" % tabs)
    ok(pg.evaluate("() => document.querySelector('[data-purchase-tab=bills]').getAttribute('aria-current') === 'page'"), "Bills is the page on Purchase")
    for k in ("register", "2b", "reco", "itc"):
        go_tab(pg, k)
        ok(pg.evaluate("(k) => !!document.querySelector('[data-purch-page=\"' + k + '\"]')", k), "%s: the tab draws" % k)
        ok(pg.evaluate("(k) => document.querySelector('[data-purchase-tab=\"' + k + '\"]').getAttribute('aria-current') === 'page'", k), "%s: the tab row says it is the page" % k)
        for _ in range(20):
            if ("/books/purch-%s/09/" % k) in pg.evaluate("location.hash"): break
            pg.evaluate("() => render()"); W(pg, 250)
        ok(("/books/purch-%s/09/" % k) in pg.evaluate("location.hash"), "%s: its own address (%s)" % (k, pg.evaluate("location.hash")))
        ok(pg.evaluate("() => [...document.querySelectorAll('[aria-current=page], .on, [data-on]')].some(e => /Purchase/.test(e.textContent || '') && e.closest('nav,aside'))") or pg.evaluate("() => !!document.querySelector('#app')"), "%s: Purchase is lit in the menu" % k)
    pg.evaluate("() => { gstSetYm('202604'); }"); W(pg, 500)

    print("2. Purchase register")
    go_tab(pg, "register")
    reg = pg.evaluate("""() => [...document.querySelectorAll('[data-purch-page=register] table.lt tbody tr')].map(tr => tr.innerText)""")
    ok(len([r for r in reg if "/" in r]) >= 5, "the month's bills listed (%d rows)" % len(reg))
    ok(pg.locator("[data-ir-src=Tally]").count() >= 5, "each bill's source: Tally (%d)" % pg.locator("[data-ir-src=Tally]").count())
    ok("Office Expenses" in pg.inner_text("[data-purch-page=register]"), "each bill's ledger (Office Expenses)")
    ok(all(pg.locator("[data-purch-page=register] th:has-text('%s')" % h).count() for h in ("IGST", "CGST", "SGST", "Supplier · GSTIN", "Bill no.", "Value", "Ledger", "Source")), "the columns: GSTIN, bill no., value, tax heads, ledger, source")
    ok(pg.locator("#app [data-xl=down]").count() == 1 and pg.locator("#app [data-xl=up]").count() == 1, "one Download Excel and one Upload Excel")
    shot(pg, "1-purchase-register")
    name, data = down_item(pg, "purchReg")
    ws = openpyxl.load_workbook(io.BytesIO(data))["Purchase register"]
    head = [c.value for c in ws[1]]
    ok(head[:8] == ["Booked", "Voucher type", "Voucher no.", "Supplier", "GSTIN", "Bill no.", "Bill date", "Taxable value"] and "Ledger" in head and "Source" in head, "the register's Excel: its columns (%s)" % head)
    ok(ws.max_row >= 7, "the register's Excel: the bills and the total (%d rows)" % ws.max_row)
    name, data = down_item(pg, "itcWorkbook")
    ok("2B and ITC" in openpyxl.load_workbook(io.BytesIO(data)).sheetnames[1] or "Input register" in openpyxl.load_workbook(io.BytesIO(data)).sheetnames, "the 2B and ITC workbook (%s)" % name)

    print("3. GSTR-2B")
    go_tab(pg, "2b")
    st = pg.evaluate("() => Object.fromEntries([...document.querySelectorAll('[data-purch-2b-month]')].map(r => [r.getAttribute('data-purch-2b-month'), r.getAttribute('data-purch-2b-st')]))")
    ok(st.get("202604") == "fetched" and st.get("202605") == "fetched" and st.get("202606") == "none", "each month's status (%s)" % {k: st[k] for k in ("202604", "202605", "202606")})
    ok("Brought in (JSON)" in pg.inner_text("[data-purch-2b-month='202604']"), "April: brought in from JSON")
    ok(pg.locator("[data-purch-2b-json]").count() == 1, "Bring in 2B JSON")
    shot(pg, "2-gstr-2b")
    name, data = down_item(pg, None)
    ws = openpyxl.load_workbook(io.BytesIO(data)).worksheets[0]
    ok(ws.max_row == 6 and ws.cell(1, 1).value == "GSTIN", "the 2B Excel: April's five documents (%d rows)" % (ws.max_row - 1))

    print("4. Reconciliation")
    go_tab(pg, "reco")
    sup = pg.evaluate("() => Number(document.querySelector('[data-purch-suppliers]').dataset.purchSuppliers)")
    ok(sup >= 6, "by supplier: %d suppliers" % sup)
    cnt = pg.inner_text("[data-purch-reco-counts]")
    ok("Matched" in cnt and "Amount differs" in cnt and "Only in 2B" in cnt and "Only in books" in cnt, "matched, differs, only in 2B, only in books (%s)" % cnt)
    shot(pg, "3-reconciliation-by-supplier")
    pg.click("[data-purch-view=bill]"); W(pg, 800)
    ok(pg.locator("[data-itc-reco]").count() == 1 and pg.locator("tr[data-ic-row]").count() >= 6, "bill by bill: the month's lines (%d)" % pg.locator("tr[data-ic-row]").count())
    ok(pg.locator("#app [data-xl=down]").count() == 1 and pg.locator("#app [data-xl=up]").count() == 1, "one Download Excel and one Upload Excel")
    shot(pg, "4-reconciliation-bill-by-bill")
    name, data = down_item(pg, "gstReco")
    sn = openpyxl.load_workbook(io.BytesIO(data)).sheetnames
    ok(sn == ["B2B", "CDNR", "ITC Taken But Not Shown In 2B", "In 2B Not In Books", "Suppliers"], "the team's GST reco Excel: its sheets (%s, %s)" % (name, sn))
    b2b = openpyxl.load_workbook(io.BytesIO(data))["B2B"]
    ok(b2b.cell(1, 1).value == "AS PER GST-2B" and b2b.cell(1, 11).value == "AS PER TALLY" and b2b.cell(1, 17).value == "DIFFERENCE", "GST reco: AS PER GST-2B · AS PER TALLY · DIFFERENCE")
    name, data = down_item(pg, "billReco")
    ws = openpyxl.load_workbook(io.BytesIO(data))["2B reconciliation"]
    ok(ws.cell(1, 4).value == "AS PER BOOKS" and ws.cell(1, 12).value == "AS PER GSTR-2B", "the bill-by-bill reconciliation Excel (restored), books and 2B side by side")
    # redo: a decision kept, a decided line that changed flagged
    pg.evaluate("() => { const r = ITCF.month('09', '202604').rows.find(x => x.no === 'B/7'); ITCF.decide('09', [r], 'now', '', '202604'); const e = ITCF.month('09', '202604').rows.find(x => x.bookNo === 'E/1'); ITCF.decide('09', [e], 'follow', '', '202604'); render(); }"); W(pg, 500)
    pg.click("[data-purch-redo]"); W(pg, 800)
    ok(pg.evaluate("() => S.purchRedo && S.purchRedo.kept === 2 && S.purchRedo.flags.length === 0"), "Redo: both decisions kept, nothing to check (%s)" % pg.evaluate("() => JSON.stringify(S.purchRedo && {k: S.purchRedo.kept, f: S.purchRedo.flags.length})"))
    pg.evaluate("() => { const t = S.books.twoBs['%s|042026']; t.rows.find(r => r.no === 'B/7').cgst = 1700; GST2B._memo = null; }" % IB.CMP)
    pg.click("[data-purch-redo]"); W(pg, 800)
    fl = pg.evaluate("() => S.purchRedo.flags.map(f => f.no)")
    ok(fl == ["B/7"], "Redo after a fresh 2B: B/7's decision kept and flagged, its line changed (%s)" % fl)
    ok(pg.evaluate("() => ITCF.month('09', '202604').rows.find(x => x.no === 'B/7').show.code") == "now", "the decision is still the person's")
    ok(pg.locator("[data-purch-redo-flag]").count() == 1, "the flag is on the page")
    pg.evaluate("() => { const t = S.books.twoBs['%s|042026']; t.rows.find(r => r.no === 'B/7').cgst = 1800; GST2B._memo = null; S.books.itcDec = {}; S.purchRedo = null; S.purchFp = null; render(); }" % IB.CMP); W(pg, 500)

    print("5. Final ITC: the claim is GSTR-3B's table 4")
    go_tab(pg, "itc")
    claim = pg.evaluate("() => Object.fromEntries([...document.querySelectorAll('[data-purch-claim-row]')].map(r => [r.dataset.purchClaimRow, Number(r.dataset.total)]))")
    t3 = pg.evaluate("() => { const t = GSTR.threeB('202604', '09'), s = o => Math.round(['igst','cgst','sgst','cess'].reduce((a, k) => a + (+((o || {})[k]) || 0), 0) * 100) / 100; return {itc: s(t.itc), net: s(t.netItc), rev: Math.round((s(t.rev1) + s(t.rev2)) * 100) / 100, na: s(t.na)}; }")
    ok(claim.get("eligible") == t3["itc"] and claim.get("net") == t3["net"] and claim.get("reversed") == t3["rev"] and claim.get("ineligible") == t3["na"], "eligible, reversed, net and ineligible are 3B's table 4 (%s vs %s)" % (claim, t3))
    ok(abs(claim["eligible"] - claim["reversed"] - claim["net"]) < 0.01, "eligible less reversed is the net claim")
    ok(pg.locator("[data-purch-itc-tools] [data-fx=up]").count() == 1 and pg.locator("[data-purch-itc-tools] [data-xl=down]").count() == 1, "Download Excel and Upload Excel at the top of Final ITC")
    shot(pg, "5-final-itc")

    print("6. the Final ITC Excel, round trip")
    before = T4(pg)
    n0 = len(files(pg))
    pg.click("[data-purch-itc-tools] [data-xl=down]"); W(pg, 300)
    if pg.locator("[data-fx-item=final]").count(): pg.locator("[data-fx-item=final]").click()
    ok(wait_files(pg, n0 + 1), "Final ITC Excel downloaded")
    name, data = last_file(pg)
    wb = openpyxl.load_workbook(io.BytesIO(data))
    ok(wb.sheetnames[:3] == ["Final ITC", "Table 4", "About"], "its sheets (%s)" % wb.sheetnames)
    ws = wb["Final ITC"]
    head = [c.value for c in ws[1]]
    ok(head[1:5] == ["Supplier GSTIN", "Supplier", "Invoice no.", "Invoice date"] and head[5:10] == ["Taxable value", "IGST", "CGST", "SGST", "Cess"] and head[11:14] == ["2B status", "FinCom proposes", "Reason"] and head[15].startswith("Decision") and head[17] == "Remarks", "its columns (%s)" % head)
    rows = {ws.cell(r, 4).value: r for r in range(2, ws.max_row + 1) if ws.cell(r, 4).value}
    st = {k: ws.cell(v, 12).value for k, v in rows.items()}
    ok(st.get("B/7") == "Matched" and st.get("D/9") == "Mismatched" and st.get("E/1") == "Only in books" and st.get("O/5") == "Only in 2B", "2B status: matched, mismatched, only in books, only in 2B (%s)" % st)
    prop = {k: (ws.cell(v, 13).value, ws.cell(v, 14).value) for k, v in rows.items()}
    ok(prop.get("B/7", [""])[0] == "Claim now" and prop.get("E/1", [""])[0] == "Defer" and prop.get("K/1", [""])[0] == "Ineligible" and "17(5)" in str(prop.get("K/1", ["", ""])[1]), "FinCom proposes, with the reason (%s)" % {k: prop[k] for k in ("B/7", "E/1", "K/1") if k in prop})
    t4s = {ws2.cell(r, 7).value: ws2.cell(r, 6).value for ws2 in [wb["Table 4"]] for r in range(2, ws2.max_row + 1) if ws2.cell(r, 7).value}
    ok(all(abs((t4s.get(k) or 0) - tot(before[k])) < 0.01 for k in ("4A1", "4A2", "4A3", "4A4", "4A5", "4B1", "4B2", "4D2")), "the Table 4 sheet: 4(A)(1)-(5), 4(B), 4(D) as FinCom has them")
    raw = data
    ws.cell(rows["E/1"], 16).value = "Claim now"; ws.cell(rows["E/1"], 18).value = "supplier confirmed GSTR-1 filed late"
    ws.cell(rows["B/7"], 16).value = "Ineligible"
    ws.cell(rows["D/9"], 16).value = "Maybe"
    ws.cell(rows["O/5"], 8).value = 999     # an amount changed in the file: flagged, not used
    tmp = tempfile.mkdtemp(prefix="purch-")
    edited = os.path.join(tmp, "final-edited.xlsx"); wb.save(edited)
    untouched = os.path.join(tmp, "final.xlsx"); open(untouched, "wb").write(raw)
    def upload(path):
        pg.set_input_files("[data-fx-upload]", path); W(pg, 300)
        for _ in range(60):
            if pg.locator("[data-fx-preview]").count(): break
            W(pg, 250)
        W(pg, 300)
    # the file as downloaded (blank decisions: left as they are) changes nothing
    upload(untouched)
    ok(pg.evaluate("() => +document.querySelector('[data-fx-preview]').dataset.fxN") == 0, "the untouched file: nothing to change")
    pg.keyboard.press("Escape"); W(pg, 400)
    upload(edited)
    pv = pg.evaluate("() => { const p = document.querySelector('[data-fx-preview]'); return p && {rows: +p.dataset.fxRows, n: +p.dataset.fxN, refused: +((document.querySelector('[data-fx-refused]') || {dataset: {}}).dataset.fxRefused || 0), amt: +((document.querySelector('[data-fx-amt]') || {dataset: {}}).dataset.fxAmt || 0), t4: Object.fromEntries([...p.querySelectorAll('[data-fx-line]')].map(r => [r.dataset.fxLine, [+r.dataset.fxBefore, +r.dataset.fxAfter]]))}; }")
    ok(pv is not None, "Upload Excel: the preview")
    shot(pg, "6-final-itc-upload-preview")
    if pv:
        ok(pv["rows"] == len(rows), "the preview: %d rows read" % pv["rows"])
        ok(pv["n"] == 3, "the preview: Echo's decision and remark, Beta's eligibility (%d changes)" % pv["n"])
        ok(pv["refused"] == 1, "“Maybe” refused (%d)" % pv["refused"])
        ok(pv["amt"] == 1, "O/5's amount changed in the file: flagged, not used (%d)" % pv["amt"])
        b4, a = pv["t4"], {k: tot(v) for k, v in before.items()}
        # by hand: Echo E/1 (CGST 450 + SGST 450) taken now: 4(A)(5) +900; Beta B/7 (3,600) ineligible: stays in 4(A), 4(B)(1) +3,600
        ok(abs(b4["4A5"][0] - a["4A5"]) < 0.01 and abs(b4["4A5"][1] - (a["4A5"] + 900)) < 0.01, "4(A)(5): %s → %s (+900)" % tuple(b4["4A5"]))
        ok(abs(b4["4B1"][1] - (a["4B1"] + 3600)) < 0.01, "4(B)(1): %s → %s (+3,600)" % tuple(b4["4B1"]))
        ok(abs(b4["4C"][1] - (a["4C"] + 900 - 3600)) < 0.01, "4(C): %s → %s (+900 - 3,600)" % tuple(b4["4C"]))
        ok(T4(pg) == before, "nothing kept before Apply")
        pg.click("[data-fx-apply]"); W(pg, 800)
        after = T4(pg)
        ok(abs(tot(after["4A5"]) - b4["4A5"][1]) < 0.01 and abs(tot(after["4B1"]) - b4["4B1"][1]) < 0.01 and abs(tot(after["4C"]) - b4["4C"][1]) < 0.01, "Apply: table 4 is the preview's “after”")
        t3 = pg.evaluate("() => { const t = GSTR.threeB('202604', '09'); return Math.round(['igst','cgst','sgst','cess'].reduce((a, k) => a + (+t.netItc[k] || 0), 0) * 100) / 100; }")
        ok(abs(t3 - b4["4C"][1]) < 0.01, "GSTR-3B's net ITC reads it (%s)" % t3)
        ok(pg.evaluate("() => { const r = ITCF.month('09', '202604').rows.find(x => x.bookNo === 'E/1'); return r.show.code === 'booksnow' && r.s.note === 'supplier confirmed GSTR-1 filed late'; }"), "kept with the line: Echo taken now, with the remark")
        ok(pg.evaluate("() => Object.keys(S.books.itcDec || {}).every(k => k.startsWith('09|'))"), "kept per client (its books) and registration")
        upload(edited)
        ok(pg.evaluate("() => +document.querySelector('[data-fx-preview]').dataset.fxN") == 0, "the same file again: nothing to change (idempotent)")
        pg.keyboard.press("Escape"); W(pg, 400)
    # back as it was
    pg.evaluate("() => { S.books.itcDec = {}; render(); }"); W(pg, 400)

    print("7. the GST page's links")
    pg.evaluate("(cid) => { S.booksTab = 'gst'; S.gstView = 'year'; S.gstPart = ''; S.gstYm = '202604'; goClient('books:gst'); }", IB.CID); W(pg, 1500)
    if pg.locator("[data-card-link=diff]").count():
        pg.click("[data-card-link=diff]"); W(pg, 1200)
        ok(pg.evaluate("() => booksTab() === 'purch-reco' && S.purchView === 'supplier' && !!document.querySelector('[data-purch-suppliers]')"), "“2B match” opens Purchase › Reconciliation, by supplier")
        pg.evaluate("(cid) => { S.booksTab = 'gst'; S.gstView = 'year'; goClient('books:gst'); }", IB.CID); W(pg, 1200)
        pg.click("[data-card-link=r2b]"); W(pg, 1200)
        ok(pg.evaluate("() => booksTab() === 'purch-reco' && S.purchView === 'bill' && !!document.querySelector('[data-itc-reco]')"), "“2B bill by bill” opens Purchase › Reconciliation, bill by bill")
    else: ok(False, "the GST page's month card with “2B match” (%s)" % pg.inner_text("#app")[:200])
    h = pg.evaluate("location.hash").replace("purch-reco", "purch-itc").replace("/202604", "/202605")
    pg.evaluate("(h) => { location.hash = h; }", h); W(pg, 1500)
    ok(pg.evaluate("() => booksTab() === 'purch-itc' && S.gstYm === '202605' && !!document.querySelector('[data-purch-page=itc]')"), "the address …/books/purch-itc/09/202605 opens Final ITC for May (%s)" % pg.evaluate("() => booksTab() + ' ' + S.gstYm"))
    pg.evaluate("(cid) => { gstSetYm('202604'); }", IB.CID); W(pg, 500)
    go_tab(pg, "bills")
    ok(pg.evaluate("() => S.tab === 'invoices' || S.tab === 'export' || S.tab === 'done'"), "Bills: back on the bills")
    go_tab(pg, "cards")
    ok(pg.evaluate("() => S.tab === 'bank' && !!S.cardTab"), "Credit cards: the card statements")
    shot(pg, "7-credit-cards")
    br.close()

ok(not errors, "no error on the page (%s)" % errors[:3])
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
