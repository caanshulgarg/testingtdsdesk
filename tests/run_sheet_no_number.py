"""python3 run_sheet_no_number.py - a register with no invoice-number column (next-fix-sheet-autono).
The owner's report: a sales register of one row a day a party (DATE, PARTY NAME, TOTAL AMOUNT, taxable value, IGST,
CGST, SGST; the parties "<Aggregator> Debtors-<State>", one a state), ~900 rows, NO invoice-number column. FinCom asked
"Choose the column for: Invoice no." and "Save the format and read the sheet" stayed disabled: the sheet could never
come in. Now FinCom numbers each row itself: "FC/<yymmdd>/<TTTT>" for a party's first row of the day, "-2", "-3" … for its
later rows, TTTT the party's own tag (its GSTIN, else its name, and the kind of document), so a number depends only on
that party's rows of that day (review of 26dfb7738).
The workbooks are made up here (3 dates x 3 state-wise parties of a made-up aggregator, IGST rows and one CGST / SGST
row, the rows out of order, a Total row; small grids of made-up traders for the corrected-sheet cases):
  1. the mapping: no number column chosen, no column that looks like one: nothing asked; the plain note; "Rows with the
     same invoice no. are one invoice" not offered; Save enabled (a screenshot taken when AUTONO_SHOT names a file);
  2. the documents: one a row (9), the Total row left out and said; each number at most 16 characters of letters,
     digits, "/" and "-", unique, the party's tag, "by FinCom" on the list; another row order gives the same numbers;
  3. added to To review: 9 invoices; the invoice says its number was made by FinCom (not once it is changed);
  4. the same sheet again: the saved format (transforms.noNumber), no question, no AI, nothing added twice;
  5. next month's sheet: read by the saved format, its own dates' numbers;
  6. Purchase: bills of made numbers, said on the bill; the same sheet again is held as duplicates; a corrected sheet
     (P1b: a party added, an amount changed): the new party's bill added, the changed one held naming both amounts;
  7. a party's statement still needs its own columns; a register a date and an amount;
  8. corrected sales sheets (S1 before posting, S2 after): a party added keeps every other number (added, the others
     already here); a changed amount is held, said, never added as new; uploaded again, nothing more;
     S3b: a second register (another registration of the client) with the same party and amount that day: held;
  9. a number column under a header FinCom did not know: "Inv No." is read by its name; "Inv Ref" is asked about, Save
     disabled until it is chosen or "This sheet has no invoice number" ticked;
 10. a date that does not read in the order chosen: the row kept, held, and Add disabled, said;
 11. GSTR-1: a FinCom number is a B2C summary (b2cSumWhy "made"), left out of table 13; a row with a customer's GSTIN is
     held (a registered customer needs its own invoice number).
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
def make_other(name, head, rows):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Sales Register"; ws.append(head)
    for r in rows: ws.append(r)
    path = os.path.join(TMP, name); wb.save(path); return path
H7 = ["DATE", "PARTY NAME", "TOTAL AMOUNT", "taxable value", "IGST", "CGST", "SGST"]
def r7(day, party, tx): return [datetime.datetime(2026, 10, day), party, round(tx * 1.18, 2), tx, round(tx * 0.18, 2), 0, 0]
# a number column under a header FinCom knows only now ("Inv No."), and one it does not ("Inv Ref")
INVNO = make_other("zestro_invno.xlsx", ["DATE", "Inv No.", "PARTY NAME", "TOTAL AMOUNT", "taxable value", "IGST", "CGST", "SGST"],
                   [[r[0], "ZR-%d" % (101 + i)] + r[1:] for i, r in enumerate([r7(5, PARTIES[0], 1000), r7(6, PARTIES[1], 2000), r7(7, PARTIES[0], 3000)])])
INVREF = make_other("zestro_invref.xlsx", ["DATE", "PARTY NAME", "Inv Ref", "TOTAL AMOUNT", "taxable value", "IGST", "CGST", "SGST"],
                    [[r[0], r[1], "ZR-%d" % (201 + i)] + r[2:] for i, r in enumerate([r7(5, PARTIES[0], 1000), r7(6, PARTIES[1], 2000), r7(7, PARTIES[0], 3000)])])
# October's sheet with one date typed as text that does not read as day-month-year
BAD = make_other("zestro_sales_oct_baddate.xlsx", H7, [r7(5, PARTIES[0], 1000), ["31/13/2026", PARTIES[1], 2360, 2000, 360, 0, 0], r7(6, PARTIES[2], 3000)])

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
    TAG = {p0: E("(p) => SheetFmt.madeTag(normName(p) + '|I')", p0) for p0 in PARTIES}
    ok(all(re.match(r"^FC/2610(05|06|07)/[0-9A-Z]{4}$", n) and n[3:9] == "26" + d["date"][5:7] + d["date"][8:10] and n[10:] == TAG[d["party"]] for n, d in zip(nos, d1)),
       "FC/<yymmdd of its date>/<the party's own tag> (%s; %s)" % (nos, TAG))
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
    E("(id) => { const v = SL().list.find(x => x.id === id); v._was = v.x.number; v.x.number = 'ZR/OWN/1'; render(); }", inv[0]["id"] if inv else ""); W(300)
    ok(pg.locator("[data-sv-made-no]").count() == 0, "its number changed by a person: the note goes")
    E("(id) => { const v = SL().list.find(x => x.id === id); v.x.number = v._was; delete v._was; SL().openId = null; render(); }", inv[0]["id"] if inv else ""); W(300)

    print("4. the same sheet again: the saved format, no question, nothing added twice")
    upload(OCT)
    ok(step() == "check" and E("SheetImport.st().how") == "known" and len(E("window.__ai")) == 1, "read by the saved format, no AI, no mapping asked (%s, %s)" % (step(), E("SheetImport.st() && SheetImport.st().how")))
    ok(sorted(d["no"] for d in docs()) == sorted(nos), "the same numbers")
    answer_all()
    if pg.locator("#app [data-sheet-add]:not([disabled])").count(): pg.click("#app [data-sheet-add]"); W(900)
    res = pg.inner_text("#app [data-sheet-result]") if pg.locator("#app [data-sheet-result]").count() else ""
    ok("0 added" in res and "9 already here, not added again" in res and E("SL().list.length") == 9, "caught: 9 already here, not added again (%s)" % res)
    E("() => SheetImport.close()"); W(300)
    fm = E("SheetImport.allFmts().filter(f => !f.deleted).map(f => [f.side, !!f.map.no, f.map.date, !!f.transforms.noNumber])")
    ok(fm == [["sales", False, "date", True]], "the saved format has no number column, and says so (transforms.noNumber) (%s)" % fm)

    print("5. next month's sheet: read by the saved format, its own numbers")
    upload(NOV)
    d2 = docs()
    ok(step() == "check" and E("SheetImport.st().how") == "known" and len(E("window.__ai")) == 1, "no mapping asked, no AI (%s)" % step())
    ok(len(d2) == 9 and all(re.match(r"^FC/2611(05|06|07)/[0-9A-Z]{4}$", d["no"]) for d in d2) and len(set(d["no"] for d in d2)) == 9, "9 documents of November's numbers (%s)" % [d["no"] for d in d2])
    E("() => SheetImport.close()"); W(300)

    print("6. Purchase: the same path, the bill says its number was FinCom's")
    E("""() => { window.__pfmt = {map: {date: "date", party: "partyname", total: "totalamount", taxable: "taxablevalue", igst: "igst", cgst: "cgst", sgst: "sgst"}, transforms: {date: "dmy", groupByNo: true, noNumber: true}}; }""")
    upload(OCT)   # (Sales: only to have the sheet's grid read; closed again)
    E("() => { window.__grid = SheetImport.st().read.grid; window.__hi = SheetImport.st().hi; SheetImport.close(); }"); W(200)
    pdocs = E("() => SheetFmt.apply(window.__pfmt, window.__grid, window.__hi, CO(), 'purchase').map(d => ({no: d.no, made: !!d.madeNo, party: d.party}))")
    ok(len(pdocs) == 9 and all(d["made"] and VALID.match(d["no"]) for d in pdocs) and len(set(d["no"] for d in pdocs)) == 9, "9 bills, one a row, numbered by FinCom (%s)" % [d["no"] for d in pdocs])
    r1 = E("(cid) => { const ds = SheetFmt.apply(window.__pfmt, window.__grid, window.__hi, CO(), 'purchase'); return SheetPost.toBills(ds, cid, 'zestro_purchases.xlsx'); }", cid)
    bills = E("(cid) => Object.values(D(cid).entries || {}).filter(e => e.readMode === 'sheet').map(e => ({no: e.x.invoiceNo, made: !!(e.sheet && e.sheet.madeNo), st: e.status, id: e.id}))", cid)
    ok(r1 and r1.get("added") == 9 and len(bills) == 9 and all(b["made"] for b in bills), "9 bills added, each marked as numbered by FinCom (%s)" % (r1.get("added") if r1 else r1))
    E("(id) => { S.tab = 'invoices'; S.filter = 'draft'; S.reviewTable = false; S.selected = id; S.step = null; render(); }", bills[0]["id"] if bills else ""); W(700)
    bn = pg.locator("[data-bill-made-no]")
    ok(bn.count() >= 1 and "made by FinCom" in bn.first.inner_text() and "GSTR-2B" in bn.first.inner_text(), "the bill says so, and why it matters (GSTR-2B) (%s)" % (bn.first.inner_text() if bn.count() else "not shown"))
    E("(id) => { S.tab = 'sales'; S.selected = null; S.step = null; render(); }", ""); W(400)
    r2 = E("(cid) => { const ds = SheetFmt.apply(window.__pfmt, window.__grid, window.__hi, CO(), 'purchase'); return SheetPost.toBills(ds, cid, 'zestro_purchases.xlsx'); }", cid)
    ok(r2 and r2.get("held") == 9 and r2.get("added") == 0, "the same sheet again: all 9 held as duplicates (%s)" % r2)
    # P1b: a corrected purchase sheet: Alpha added, Beta's amount changed, Gamma as before
    E("(cid) => { Object.keys(D(cid).entries || {}).forEach(k => delete D(cid).entries[k]); }", cid)
    G = lambda rows: [["DATE", "PARTY NAME", "TOTAL AMOUNT", "taxable value", "IGST", "CGST", "SGST"]] + [["05/10/2026", p0, round(t * 1.18, 2), t, round(t * 0.18, 2), 0, 0] for p0, t in rows]
    PB = lambda g: E("([g, cid]) => { const r = SheetPost.toBills(SheetFmt.apply(window.__pfmt, g, 0, CO(), 'purchase'), cid, 'p.xlsx'); return {added: r.added, held: r.held}; }", [g, cid])
    PL = lambda: E("(cid) => Object.values(D(cid).entries || {}).filter(e => e.readMode === 'sheet').map(e => [e.x.invoiceNo, e.x.vendorName, e.x.total, e.status, (e.dupOf && e.dupOf.msg) || ''])", cid)
    PB(G([("Beta Traders", 1000), ("Gamma Traders", 2000)]))
    pr = PB(G([("Alpha Traders", 500), ("Beta Traders", 1200), ("Gamma Traders", 2000)]))
    pl = PL(); beta = [x for x in pl if x[1] == "Beta Traders" and x[2] == 1416]
    ok(pr == {"added": 1, "held": 2} and any(x[1] == "Alpha Traders" and x[3] == "draft" for x in pl), "P1b: the new party's bill added; the other two held (%s)" % pr)
    ok(beta and beta[0][3] == "duplicate" and "FinCom numbered" in beta[0][4] and "1,416.00" in beta[0][4] and "1,180.00" in beta[0][4], "P1b: the changed amount held as a possible duplicate, both amounts said (%s)" % (beta[0][4] if beta else pl))
    E("(cid) => { Object.keys(D(cid).entries || {}).forEach(k => delete D(cid).entries[k]); }", cid)

    print("7. a party's statement still needs its own columns")
    pr = E("() => { const s0 = S.sheetImp; S.sheetImp = {side: 'vendor', map: {}}; const p = SheetImport.mapProblems(); const n = SheetImport.noNumber(); S.sheetImp = s0; return [p, n]; }")
    ok(pr[0] == ["Date", "Debit and Credit (or one Amount)"] and pr[1] is False, "Vendors: Date and the amounts asked, as before; no numbering (%s)" % pr)
    pr = E("() => { const s0 = S.sheetImp; S.sheetImp = {side: 'sales', map: {party: 'x'}}; const p = SheetImport.mapProblems(); S.sheetImp = s0; return p; }")
    ok(pr == ["Invoice total or Taxable value", "Invoice date"], "a register still needs a date and an amount (%s)" % pr)

    print("8. corrected sales sheets: S1 before posting, S2 after, S3b a second register")
    SG = lambda rows, own=None: [["DATE", "PARTY NAME", "TOTAL AMOUNT", "taxable value", "IGST", "CGST", "SGST"] + (["Our GSTIN"] if own else [])] + [["05/10/2026", p0, round(t * 1.18, 2), t, round(t * 0.18, 2), 0, 0] + ([own] if own else []) for p0, t in rows]
    SF = lambda own=False: {"map": dict({"date": "date", "party": "partyname", "total": "totalamount", "taxable": "taxablevalue", "igst": "igst", "cgst": "cgst", "sgst": "sgst"}, **({"owngstin": "ourgstin"} if own else {})), "transforms": {"date": "dmy", "groupByNo": True, "noNumber": True}}
    SA = lambda g, own=False: E("([f, g, cid]) => { const r = SheetPost.toSales(SheetFmt.apply(f, g, 0, CO(), 'sales'), cid, 'x.xlsx'); return {added: r.added, again: r.again}; }", [SF(own), g, cid])
    SLs = lambda: E("() => SL().list.map(v => [v.x.number, v.x.customerName, v.x.total, v.status, (v.madeHold && (v.problems || []).includes(v.madeHold.text) ? v.madeHold.text : '') || v.hold || '', v.id])")
    first = [("Beta Traders", 1000), ("Gamma Traders", 2000)]; fixed = [("Alpha Traders", 500), ("Beta Traders", 1200), ("Gamma Traders", 2000)]
    for label, posted in (("S1 (before posting)", False), ("S2 (after posting)", True)):
        E("() => { SL().list = []; }")
        SA(SG(first))
        before = {x[1]: x[0] for x in SLs()}
        if posted: E("() => { SL().list.forEach(v => { v.status = 'posted'; }); }")
        r = SA(SG(fixed)); L = SLs()
        held = [x for x in L if x[1] == "Beta Traders" and x[2] == 1416]
        ok(r == {"added": 2, "again": 1} and len(L) == 4, "%s: Alpha added, Gamma already here, the changed Beta row not added as new (%s; %s)" % (label, r, L))
        ok({x[1]: x[0] for x in L if x[2] != 1416}.get("Gamma Traders") == before.get("Gamma Traders") and {x[1]: x[0] for x in L if x[2] != 1416}.get("Beta Traders") == before.get("Beta Traders"), "%s: the other numbers kept" % label)
        ok(held and held[0][3] == "review" and "is already here with Beta Traders" in held[0][4] and "1,180.00" in held[0][4] and "1,416.00" in held[0][4] and "Check before posting" in held[0][4], "%s: the changed row held, both amounts said (%s)" % (label, held[0][4] if held else L))
        ok(len([x for x in L if x[3] == "posted"]) == (2 if posted else 0), "%s: the posted ones untouched" % label)
        r = SA(SG(fixed))
        ok(r == {"added": 0, "again": 3} and len(SLs()) == 4, "%s: the corrected sheet again: nothing more (%s)" % (label, r))
    E("() => { SL().list = []; }")
    SA(SG(first))
    r = SA(SG([("Beta Traders", 1000)], own="09AANFG3202D1ZR"), True); L = SLs()
    ok(r == {"added": 1, "again": 0} and any(x[1] == "Beta Traders" and "is already here" in x[4] for x in L), "S3b: a second register (another registration) with the same party and amount that day: held, said (%s; %s)" % (r, [x[4][:60] for x in L if x[4]]))
    E("() => { SL().list = []; saveSales(); render(); }")

    print("9. a number column under a header FinCom did not know")
    upload(INVNO)
    ok(step() == "map" and E("SheetImport.st().map.no") == "invno", "a sheet like the saved one, with an “Inv No.” column: not numbered by FinCom; shown, “Inv No.” taken as the invoice number by its name (%s)" % E("SheetImport.st() && SheetImport.st().map"))
    E("() => SheetImport.cancelMap()"); W(300)
    upload(INVREF)
    ask = pg.locator("#app [data-sheet-number-ask]")
    sv = pg.locator("#app [data-sheet-save]")
    ok(step() == "map" and ask.count() == 1 and "Inv Ref" in ask.inner_text() and sv.count() and not sv.is_enabled(), "“Inv Ref” looks like a number: asked, Save disabled (%s)" % (ask.inner_text() if ask.count() else panel()[:200]))
    ok(pg.locator("#app [data-sheet-no-number]").count() == 0, "not yet said that FinCom numbers the rows")
    pg.click('#app [data-sheet-number-use="invref"]'); W(300)
    ok(E("SheetImport.st().map.no") == "invref" and sv.is_enabled(), "chosen: it is the invoice number, Save enabled")
    E("() => SheetImport.setMap('no', '')"); W(300)
    ok(not sv.is_enabled(), "taken off again: disabled")
    pg.click("#app [data-sheet-number-none]"); W(300)
    ok(sv.is_enabled() and pg.locator("#app [data-sheet-no-number]").count() == 1, "“This sheet has no invoice number” ticked: Save enabled, the note shown")
    E("() => SheetImport.cancelMap()"); W(300)

    print("10. a date that does not read as day-month-year")
    upload(BAD)
    db = pg.locator("#app [data-sheet-date-bad]")
    dd = docs()
    ok(step() == "check" and len(dd) == 3, "read by the saved format; the row with the unreadable date is kept (%d documents)" % len(dd))
    ok(db.count() == 1 and "do not read as day-month-year" in db.inner_text() and "check the date order" in db.inner_text(), "said: the dates do not read as day-month-year (%s)" % (db.inner_text() if db.count() else ""))
    ok(pg.locator("#app [data-sheet-add][disabled]").count() == 1, "Add disabled")
    ok("left out" not in panel(), "not left out")
    E("() => SheetImport.close()"); W(300)

    print("11. GSTR-1: a FinCom number is a B2C summary, out of table 13; a registered customer held")
    w = E("() => [GSTR.b2cSumWhy('v1', 'Zestro Retail Debtors-Karnataka', 'FC/261005/AB12'), GSTR.b2cSumWhy('v2', 'X', 'FC/261005/AB12-2'), GSTR.b2cSumWhy('v3', 'X', 'INV/1')]")
    ok(w == ["made", "made", ""], "b2cSumWhy: “made” for FinCom's numbers only (%s)" % w)
    t13 = E("""() => { const o = GSTR.outward; GSTR.outward = () => [{id: 'a', no: 'FC/261005/AB12', kind: 'B2C', b2cSum: 'made', cls: 'taxable', parts: [], taxable: 100, igst: 18, cgst: 0, sgst: 0, cess: 0, total: 118},
        {id: 'b', no: 'ZR/1', kind: 'B2B', gstin: '29AAAAA0000A1Z5', cls: 'taxable', parts: [], taxable: 100, igst: 18, cgst: 0, sgst: 0, cess: 0, total: 118}];
      try { return GSTR.one('2026-10', '').series.map(x => x.from); } catch (e){ return 'error: ' + e.message; } finally { GSTR.outward = o; } }""")
    ok(t13 == ["ZR/1"], "table 13 counts the client's own series only (%s)" % t13)
    hg = E("""() => { const gst = Array.from("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ").map(c => "29AABCK1234L1Z" + c).find(g => typeof gstinValid !== "function" || gstinValid(g));
      const g = [["DATE", "PARTY NAME", "GSTIN", "TOTAL AMOUNT", "taxable value", "IGST"], ["05/10/2026", "Kappa Stores", gst, 1180, 1000, 180], ["05/10/2026", "Retail sale", "", 590, 500, 90]];
      return SheetFmt.apply({map: {date: "date", party: "partyname", gstin: "gstin", total: "totalamount", taxable: "taxablevalue", igst: "igst"}, transforms: {date: "dmy", noNumber: true}}, g, 0, CO(), 'sales').map(d => [d.party, (d.madeHold && d.madeHold.text) || d.hold || '']); }""")
    ok(len(hg) == 2 and "registered customer" in hg[0][1] and "own invoice number" in hg[0][1] and hg[1][1] == "", "a row with the customer's GSTIN held; one without is not (%s)" % hg)

    print("12. re-review of 0f1bb4f3b: N1-N6")
    E("() => { SL().list = []; }")
    SA(SG([("Beta Traders", 1000)]))
    r = SA(SG([("Bheta Traders", 1000)])); L = SLs()
    tw = [x for x in L if x[1] == "Bheta Traders"]
    ok(r == {"added": 1, "again": 0} and tw and "A row of the same day and amount is already here as" in tw[0][4] and "(Beta Traders)" in tw[0][4] and tw[0][3] == "review", "S4 (N1): the party's name put right in the sheet: the row held as perhaps the same sale (%s)" % (tw[0][4] if tw else L))
    if tw:
        E("(id) => { S.tab = 'sales'; SL().openId = id; render(); }", tw[0][5]); W(600)
        btn = pg.locator("[data-sv-made-another]")
        want = tw[0][0][:14] + "-2"
        ok(btn.count() == 1 and want in btn.inner_text(), "N5: “Another invoice: keep it as %s” offered (%s)" % (want, btn.inner_text() if btn.count() else "none"))
        if btn.count(): btn.click(); W(400)
        a = E("(id) => { const v = SL().list.find(x => x.id === id); return [v.x.number, !!v.madeHold, v.problems || []]; }", tw[0][5])
        ok(a[0] == want and not a[1] and not any("already here" in q for q in a[2]), "N5: renumbered %s, no longer held (%s)" % (want, a))
        E("() => { SL().openId = null; render(); }"); W(300)
        r = SA(SG([("Bheta Traders", 1000)]))
        ok(r == {"added": 0, "again": 1} and len(SLs()) == 2, "N5: the corrected sheet again: that invoice is already here under its new number (%s)" % r)
    # N5: a held number put in by a person ends the hold
    E("() => { SL().list = []; }")
    SA(SG([("Beta Traders", 1000)])); SA(SG([("Beta Traders", 1200)]))
    hid = [x for x in SLs() if x[2] == 1416]
    ok(hid and "already here" in hid[0][4], "N5: a changed amount held (%s)" % (hid[0][4] if hid else SLs()))
    if hid:
        a = E("(id) => { SL().openId = id; salesSetField('number', 'BT/2026/77'); const v = SL().list.find(x => x.id === id); SL().openId = null; render(); return [v.x.number, (v.problems || []).filter(q => /already here|registered/.test(q))]; }", hid[0][5])
        ok(a == ["BT/2026/77", []], "N5: its own number put in: the hold goes, the checks run on the new number (%s)" % a)
    # N2: a GSTIN from the customer's Tally ledger
    E("() => { SL().list = []; }")
    gst = E("""() => { const g = Array.from("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ").map(c => "27AAECO1234M1Z" + c).find(x => gstinValid(x));
      S.bank = S.bank || {}; S.bank.cid = S.coId; S.bank.ledgers = {list: [{name: "Omega Traders", group: "Sundry Debtors", gstin: g, state: "Maharashtra"}], parents: {}, importedAt: new Date().toISOString(), live: true};
      S.bank.newLed = S.bank.newLed || []; if (typeof Ledgers === "object") { Ledgers.st[S.coId] = null; delete Ledgers.busy[S.coId]; } return g; }""")
    SA(SG([("Omega Traders", 1000)]))
    om = E("() => SL().list.filter(v => v.x.customerName === 'Omega Traders').map(v => [v.x.customerGstin, v.madeHold && v.madeHold.kind, v.status, v.problems || [], v.customerLedger, v.id])")
    ok(om and om[0][0] == gst and om[0][1] == "reg" and om[0][2] == "review" and any("from its Tally ledger" in q and "Consolidated B2C" in q for q in om[0][3]), "N2: the GSTIN from the Tally ledger: held as a registered customer's (%s)" % om)
    ok(E("(g) => [GSTR.b2cSumWhy('v9', 'Omega Traders', 'FC/261005/AB12', g), GSTR.b2cSumWhy('v9', 'Omega Traders', 'FC/261005/AB12', '')]", gst) == ["", "made"], "N2: GSTR-1 takes a FinCom number with a GSTIN as no summary (B2B); without one, a summary")
    if om:
        a = E("""(id) => { S.books = S.books || {}; S.books.map = S.books.map || {}; window.saveBooks = window.saveBooks || (() => {}); GSTR.b2cSumLedger(SL().list.find(v => v.id === id).customerLedger || 'Omega Traders', true, true);
          const v = SL().list.find(x => x.id === id); return [(v.problems || []).filter(q => /registered/.test(q)), GSTR.b2cSumWhy('v9', v.customerLedger, v.x.number, v.x.customerGstin)]; }""", om[0][5])
        ok(a[0] == [] and a[1] == "ledger", "N2: the ledger marked Consolidated B2C: the hold goes at once; GSTR-1 a summary by the ledger (%s)" % a)
    E("() => { SL().list = []; saveSales(); render(); }")
    # N3
    nc = E("""() => { const s0 = S.sheetImp, head = ["DATE", "Sr No", "Mobile", "Vehicle No", "PO No", "LR No", "E-Way Bill No", "Pin Code", "Inv Ref", "TOTAL AMOUNT"];
      const rows = [1, 2, 3].map(i => ["05/10/2026", i, "98765432" + (10 + i), "UP32AB" + (1000 + i), "PO-" + (50 + i), "LR" + (70 + i), "3412" + (600000 + i), "22600" + i, "ZR-" + (300 + i), 100 * i]);
      S.sheetImp = {side: "sales", map: {date: "date", total: "totalamount"}, transforms: {}, head, read: {grid: [head].concat(rows)}, hi: 0};
      const c = SheetImport.numberCols().map(x => x.label); S.sheetImp = s0; return c; }""")
    ok(nc == ["Inv Ref"], "N3: a serial, mobile, vehicle, PO, LR, e-way bill or PIN code column is not asked about; “Inv Ref” is (%s)" % nc)
    # N4
    mn = E("() => ['FC/261005/AB12', 'FC/261005/AB12-2', 'FC/261005/AB1210', 'FC/261005/001', 'FC/261005/AB12-23', 'FC/261005/ab12', 'FC/2610/AB12', 'XFC/261005/AB12'].map(n => GSTR.madeNo(n))")
    ok(mn == [True, True, True, False, False, False, False, False], "N4: one rule for FinCom's numbers (%s)" % mn)
    # N6 (P3): two rows alike in one purchase sheet
    E("(cid) => { Object.keys(D(cid).entries || {}).forEach(k => delete D(cid).entries[k]); }", cid)
    pr = PB(G([("Delta Supplies", 800), ("Delta Supplies", 800)]))
    nos = [x[0] for x in PL()]
    ok(pr == {"added": 2, "held": 0} and len(set(nos)) == 2 and any(n.endswith("-2") for n in nos), "P3 (N6): two rows alike of one upload: two bills, not held against each other (%s; %s)" % (pr, nos))
    pr = PB(G([("Delta Supplies", 800), ("Delta Supplies", 800)]))
    ok(pr == {"added": 0, "held": 2}, "P3: the same sheet again: both held as duplicates (%s)" % pr)

    ok(not errors, "no page errors (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("\n%d failed" % len(fails) if fails else "\nall passed")
sys.exit(1 if fails else 0)
