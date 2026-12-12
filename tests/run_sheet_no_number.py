"""python3 run_sheet_no_number.py - a register with no invoice-number column (next-fix-sheet-autono).
The owner's report: a sales register of one row a day a party (DATE, PARTY NAME, TOTAL AMOUNT, taxable value, IGST,
CGST, SGST; the parties "<Aggregator> Debtors-<State>", one a state), ~900 rows, NO invoice-number column. FinCom asked
"Choose the column for: Invoice no." and "Save the format and read the sheet" stayed disabled: the sheet could never
come in. Now FinCom numbers each row itself, "FC/<yymmdd>/<serial>", the serial over the date's rows sorted by party
then figures, so the same sheet gets the same numbers.
The workbook is made up here (3 dates x 3 state-wise parties of a made-up aggregator, IGST rows and one CGST / SGST row,
the rows out of order, a Total row):
  1. the mapping: no number column chosen, nothing asked for it; the plain note shown; "Rows with the same invoice no.
     are one invoice" not offered; Save enabled (a screenshot taken when AUTONO_SHOT names a file);
  2. the documents: one a row (9), the Total row left out and said; each number at most 16 characters of letters,
     digits, "/" and "-", unique, "by FinCom" on the list; the same rows in another order give the same numbers;
  3. added to To review: 9 invoices, their numbers the same; the invoice says its number was made by FinCom;
  4. the same sheet again: read by the saved format with no question and no AI, the same numbers, nothing added twice;
  5. next month's sheet of the same layout: read by the saved format, no mapping asked, its own dates' numbers;
  6. Purchase (the same path): bills of made numbers, said on the bill (GSTR-2B pairs by the supplier's number); the
     same sheet again is held as duplicates;
  7. a party's statement (Vendors / Customers) still needs its own columns (unchanged).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_sheet_no_number.py"""
import os, sys, re, threading, functools, http.server, tempfile, datetime
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
import openpyxl
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_pages_books as BK
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("AUTONO_PORT") or 8483)
SHOT = os.environ.get("AUTONO_SHOT", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

# the made-up workbook: a made-up aggregator's state-wise debtors, a row a day a party, no number column
TMP = tempfile.mkdtemp(prefix="autono-")
AGG = "Zestro Retail"
PARTIES = [AGG + " Debtors-Andhra Pradesh", AGG + " Debtors-Karnataka", AGG + " Debtors-Uttar Pradesh"]
def make(name, month, order):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Sales Register"
    ws.append(["DATE", "PARTY NAME", "TOTAL AMOUNT", "taxable value", "IGST", "CGST", "SGST"])
    rows = []
    for di, day in enumerate([5, 6, 7]):
        for pi, p in enumerate(PARTIES):
            tx = 1000 * (pi + 1) + 100 * di
            if pi == 2:   # the client's own state (Uttar Pradesh, 09): CGST + SGST
                rows.append([datetime.datetime(2026, month, day), p, round(tx * 1.18, 2), tx, 0, round(tx * 0.09, 2), round(tx * 0.09, 2)])
            else:
                rows.append([datetime.datetime(2026, month, day), p, round(tx * 1.18, 2), tx, round(tx * 0.18, 2), 0, 0])
    for i in order: ws.append(rows[i])
    ws.append(["Total", "", round(sum(r[2] for r in rows), 2), sum(r[3] for r in rows), round(sum(r[4] for r in rows), 2), round(sum(r[5] for r in rows), 2), round(sum(r[6] for r in rows), 2)])
    path = os.path.join(TMP, name); wb.save(path); return path
ORDER = [4, 0, 8, 2, 6, 1, 5, 3, 7]   # out of order, as a register sorted by something else
OCT = make("zestro_sales_oct.xlsx", 10, ORDER)
NOV = make("zestro_sales_nov.xlsx", 11, list(range(9)))

# FinCom's AI, faked: it answers that the sheet has no number column (no "no" in its map)
FAKE_AI = """async () => { await registersLoad(); window.__ai = []; SheetAI.map = async (req) => { window.__ai.push(JSON.parse(JSON.stringify(req)));
  const pick = (re) => req.head.find(h => re.test(h)) || undefined;
  const map = {date: pick(/^date/i), party: pick(/party name/i), total: pick(/total amount/i), taxable: pick(/taxable/i), igst: pick(/^igst/i), cgst: pick(/^cgst/i), sgst: pick(/^sgst/i)};
  Object.keys(map).forEach(k => map[k] === undefined && delete map[k]);
  return {ok: true, map, transforms: {date: "dmy", groupByNo: true}, why: {}, cost: {usd: 0.0003, inr: 0.02}}; }; }"""
VALID = re.compile(r"^[A-Za-z0-9/-]{1,16}$")

with sync_playwright() as p:
    br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1440, "height": 950}, device_scale_factor=2); pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = lambda js, *a: pg.evaluate(js, *a)
    W = pg.wait_for_timeout
    cid = E(BK.PURCHASE); W(1500)
    E(FAKE_AI)
    E("(id) => { S.tab = 'sales'; S.step = null; return loadSales(id).then(() => render()); }", cid); W(1200)
    E("() => { ensureFileInputs(); SL().list = []; render(); }"); W(300)
    step = lambda: E("(document.querySelector('#app [data-sheet-step]') || {getAttribute: () => ''}).getAttribute('data-sheet-step')")
    panel = lambda: pg.inner_text("#app [data-sheet-panel]") if pg.locator("#app [data-sheet-panel]").count() else ""
    def upload(path, sel="#salesIn"):
        E("() => { pickMode = 'company'; }")
        pg.set_input_files(sel, path); W(1800)
    def answer_all():
        for q in E("(SheetImport.st().questions || []).map(q => [q.id, q.kind])") or []:
            E("([id, k]) => SheetImport.answer(id, k === 'party' || k === 'sledger' ? 'create' : (SheetImport.st().questions.find(q => q.id === id).options[0][0]))", q)
        W(300)
    docs = lambda: E("(SheetImport.st().docs || []).map(d => ({no: d.no, date: d.date, party: d.party, total: d.total, igst: d.igst, cgst: d.cgst, made: !!d.madeNo, ok: !!(d.check && d.check.ok)}))") or []

    print("1. the mapping: no number column, nothing asked for it, the note, Save enabled")
    upload(OCT)
    ok(step() == "map" and len(E("window.__ai") or []) == 1, "a new layout: the mapping shown, FinCom's AI asked once (%s)" % step())
    ok(E("!SheetImport.st().map.no"), "no column is the invoice number (%s)" % E("SheetImport.st().map"))
    ok(pg.locator("#app [data-sheet-missing]").count() == 0, "nothing asked for: no “Choose the column for: Invoice no.” (%s)" % (pg.inner_text("#app [data-sheet-missing]") if pg.locator("#app [data-sheet-missing]").count() else ""))
    note = pg.inner_text("#app [data-sheet-no-number]") if pg.locator("#app [data-sheet-no-number]").count() else ""
    ok("no invoice number" in note and "FinCom numbers each row itself" in note and "date-wise" in note, "the plain note says so (%s)" % note)
    ok("same invoice no." not in panel(), "“Rows with the same invoice no. are one invoice” is not offered: each row is its own invoice")
    sv = pg.locator("#app [data-sheet-save]")
    ok(sv.count() == 1 and sv.is_enabled(), "“Save the format and read the sheet” is enabled")
    if SHOT:
        el = pg.locator("#app [data-sheet-panel]").first
        try: el.evaluate("e => e.scrollIntoView()")
        except Exception: pass
        dr = pg.locator("#app [data-sheet-panel]").first
        dr.screenshot(path=SHOT); print("  (screenshot: %s)" % SHOT)
    if sv.count() and sv.is_enabled(): sv.click(); W(900)

    print("2. the documents: one a row, numbered by FinCom, the Total row left out")
    d1 = docs()
    nos = [d["no"] for d in d1]
    ok(step() == "check" and len(d1) == 9, "9 documents, one a row (%s, %d)" % (step(), len(d1)))
    ok(all(d["made"] for d in d1) and all(VALID.match(n or "") for n in nos), "every number made by FinCom, at most 16 of letters, digits, / and - (%s)" % nos)
    ok(len(set(nos)) == 9, "no two alike")
    ok(all(re.match(r"^FC/2610(05|06|07)/00[1-3]$", n) and n[3:9] == "26" + d["date"][5:7] + d["date"][8:10] for n, d in zip(nos, d1)), "FC/<yymmdd of its date>/<serial> (%s)" % nos)
    bydp = {(d["date"], d["party"]): d["no"] for d in d1}
    ok(bydp.get(("2026-10-05", PARTIES[0])) == "FC/261005/001" and bydp.get(("2026-10-05", PARTIES[2])) == "FC/261005/003" and bydp.get(("2026-10-07", PARTIES[1])) == "FC/261007/002",
       "the serial by party name within the date, not by the row's place (%s)" % sorted(bydp.items()))
    ok(all(d["ok"] for d in d1), "each adds up to the paisa")
    ok(any(d["cgst"] > 0 for d in d1) and any(d["igst"] > 0 for d in d1), "IGST rows and CGST / SGST rows both read")
    ok("1 row left out: a total row" in panel(), "the Total row left out, and said (%s)" % [l for l in panel().split("\n") if "left out" in l])
    ok(pg.locator("#app [data-sheet-made-no]").count() == 1 and pg.locator("#app [data-sheet-made]").count() == 9, "the check step says the numbers are FinCom's, “by FinCom” beside each")
    again = E("""() => { const st = SheetImport.st(), g = st.read.grid.slice(), head = g.slice(0, st.hi + 1), body = g.slice(st.hi + 1).reverse();
      return SheetFmt.apply(st.fmt, head.concat(body), st.hi, CO(), 'sales').map(d => [d.date, d.party, d.no]); }""")
    ok(sorted(again) == sorted([[d["date"], d["party"], d["no"]] for d in d1]), "the same rows in another order: the same numbers")
    answer_all()
    add = pg.locator("#app [data-sheet-add]:not([disabled])")
    ok(add.count() == 1 and "Add 9" in add.inner_text(), "“Add 9 to To review” (%s)" % (add.inner_text() if add.count() else E("SheetImport.open().map(q => q.id)")))
    if add.count(): add.click(); W(900)

    print("3. in To review: 9 invoices, their numbers FinCom's, said on the invoice")
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    inv = E("SL().list.map(v => ({no: v.x.number, date: v.x.date, made: !!(v.sheet && v.sheet.madeNo), id: v.id}))")
    ok("9 added" in res and len(inv) == 9, "9 added (%s)" % res)
    ok(sorted(v["no"] for v in inv) == sorted(nos) and all(v["made"] for v in inv), "the invoices carry the same numbers, marked as FinCom's")
    E("() => SheetImport.close()"); W(300)
    E("(id) => { salesOpen(id); }", inv[0]["id"] if inv else ""); W(700)
    mn = pg.locator("[data-sv-made-no]")
    ok(mn.count() >= 1 and "made by FinCom" in mn.first.inner_text(), "the invoice says its number was made by FinCom")
    xml = E("(id) => { const v = SL().list.find(x => x.id === id); return v ? salesVoucherXml(v, CO()) : ''; }", inv[0]["id"] if inv else "")
    ok(inv and ("<VOUCHERNUMBER>" + inv[0]["no"] + "</VOUCHERNUMBER>") in xml and "Sales" in xml, "the voucher for Tally carries the made number (%s)" % (re.findall(r"<VOUCHERNUMBER>[^<]*", xml)[:1]))
    E("() => { SL().openId = null; render(); }"); W(300)

    print("4. the same sheet again: the saved format, no question, nothing added twice")
    upload(OCT)
    ok(step() == "check" and E("SheetImport.st().how") == "known" and len(E("window.__ai")) == 1, "read by the saved format, no AI, no mapping asked (%s, %s)" % (step(), E("SheetImport.st() && SheetImport.st().how")))
    ok(sorted(d["no"] for d in docs()) == sorted(nos), "the same numbers")
    answer_all()
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    ok("0 added" in res and "9 already here, not added again" in res and E("SL().list.length") == 9, "caught: 9 already here, not added again (%s)" % res)
    E("() => SheetImport.close()"); W(300)
    fm = E("SheetImport.allFmts().filter(f => !f.deleted).map(f => [f.side, !!f.map.no, f.map.date])")
    ok(fm == [["sales", False, "date"]], "the saved format has no number column (%s)" % fm)

    print("5. next month's sheet: read by the saved format, its own numbers")
    upload(NOV)
    d2 = docs()
    ok(step() == "check" and E("SheetImport.st().how") == "known" and len(E("window.__ai")) == 1, "no mapping asked, no AI (%s)" % step())
    ok(len(d2) == 9 and all(re.match(r"^FC/2611(05|06|07)/00[1-3]$", d["no"]) for d in d2) and len(set(d["no"] for d in d2)) == 9, "9 documents of November's numbers (%s)" % [d["no"] for d in d2])
    E("() => SheetImport.close()"); W(300)

    print("6. Purchase: the same path, the bill says its number was FinCom's")
    E("""() => { window.__pfmt = {map: {date: "date", party: "partyname", total: "totalamount", taxable: "taxablevalue", igst: "igst", cgst: "cgst", sgst: "sgst"}, transforms: {date: "dmy", groupByNo: true}}; }""")
    upload(OCT)   # (Sales: only to have the sheet's grid read; closed again)
    E("() => { window.__grid = SheetImport.st().read.grid; window.__hi = SheetImport.st().hi; SheetImport.close(); }"); W(200)
    pdocs = E("() => SheetFmt.apply(window.__pfmt, window.__grid, window.__hi, CO(), 'purchase').map(d => ({no: d.no, made: !!d.madeNo, party: d.party}))")
    ok(len(pdocs) == 9 and all(d["made"] and VALID.match(d["no"]) for d in pdocs) and len(set(d["no"] for d in pdocs)) == 9, "9 bills, one a row, numbered by FinCom (%s)" % [d["no"] for d in pdocs])
    r1 = E("(cid) => { const ds = SheetFmt.apply(window.__pfmt, window.__grid, window.__hi, CO(), 'purchase'); return SheetPost.toBills(ds, cid, 'zestro_purchases.xlsx'); }", cid)
    bills = E("(cid) => Object.values(D(cid).entries || {}).filter(e => e.readMode === 'sheet').map(e => ({no: e.x.invoiceNo, note: e.readNote || '', made: !!(e.sheet && e.sheet.madeNo), st: e.status}))", cid)
    ok(r1 and r1.get("added") == 9 and len(bills) == 9 and all(b["made"] and "made by FinCom" in b["note"] and "GSTR-2B" in b["note"] for b in bills), "9 bills added, each saying its number was made by FinCom (%s; %s)" % (r1, bills[:1]))
    r2 = E("(cid) => { const ds = SheetFmt.apply(window.__pfmt, window.__grid, window.__hi, CO(), 'purchase'); return SheetPost.toBills(ds, cid, 'zestro_purchases.xlsx'); }", cid)
    ok(r2 and r2.get("held") == 9 and r2.get("added") == 0, "the same sheet again: all 9 held as duplicates (%s)" % r2)

    print("7. a party's statement still needs its own columns")
    pr = E("() => { const s0 = S.sheetImp; S.sheetImp = {side: 'vendor', map: {}}; const p = SheetImport.mapProblems(); const n = SheetImport.noNumber(); S.sheetImp = s0; return [p, n]; }")
    ok(pr[0] == ["Date", "Debit and Credit (or one Amount)"] and pr[1] is False, "Vendors: Date and the amounts asked, as before; no numbering (%s)" % pr)
    pr = E("() => { const s0 = S.sheetImp; S.sheetImp = {side: 'sales', map: {party: 'x'}}; const p = SheetImport.mapProblems(); S.sheetImp = s0; return p; }")
    ok(pr == ["Invoice total or Taxable value", "Invoice date"], "a register still needs a date and an amount (%s)" % pr)

    ok(not errors, "no page errors (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
