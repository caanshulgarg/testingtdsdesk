"""python3 run_sales_map_hsn.py - a sales register of an insurance broker uploaded on Sales (next-fix-sales-map-hsn; the
owner, 08-Dec-2026: "while uploading sales ... system is asking for some ledger mapping but when I try to map it.. the
sheet disappears and 2 or more HSN is not there"). Made-up firm, client, insurers and figures, of the shape of that
client's sheet (Insurer Name, Bill No, Bill Date, Basic, IGST, CGST, SGST, Total Tax, Bill Amt, GSTIN of Insurer, State,
Location/Centre, Bill For), with a "SAC Code" column and invoices of two and three SAC lines.
  1. a new layout: the AI (faked, leaving the SAC column out) proposes the columns; "SAC Code" is taken as HSN / SAC by
     its name; saved;
  2. the panel lists every invoice with all its HSN / SAC codes;
  3. "Map to a ledger…" answered as a person does: the ledger typed and picked from the list under the box with the mouse
     (the party), and with Enter (the sales ledger): the panel stays open, each answer is kept, nothing is left open;
  4. added to To review: each invoice keeps one item line a SAC code (two and three lines), its HSN shown on the invoice;
     the Sales voucher sent to Tally is byte for byte the voucher of the same invoice without those lines;
  4b. (review of ae13365c2) a ledger picked from the list under a box is committed once: Undo on the invoice puts the old
     ledger back; an HSN in Excel's E-notation is written out only when every digit is there; a row with no HSN keeps
     none; an invoice put right takes the sheet's codes;
  4c. the bank drawer's ledger box commits once;
  5. no page error, the panel never closed by itself.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_sales_map_hsn.py
MAPHSN_SHOTS=<dir>: screenshots (new look, 1366 wide, scale 2) of the question and of the invoices after mapping."""
import os, sys, threading, functools, http.server, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("MAPHSN_PORT") or 8317)
SHOTS = os.environ.get("MAPHSN_SHOTS", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

HEAD = ["Insurer Name", "Bill No", "Bill Date", "Basic", "IGST", "CGST", "SGST", "Total Tax", "Bill Amt", "GSTIN of Insurer", "State", "Location/Centre", "Bill For", "SAC Code"]
# (GSTINs made up, their check character worked out in the page: {G27}, {G29})
ROWS = [
    ["Zeta General Insurance Co Ltd", "ZB/26-27/101", "2026-11-03", "10000", "1800", "0", "0", "1800", "11800", "{G29}", "Karnataka", "Bengaluru", "Commission Income", "997161"],
    ["Zeta General Insurance Co Ltd", "ZB/26-27/101", "2026-11-03", "5000", "900", "0", "0", "900", "5900", "{G29}", "Karnataka", "Bengaluru", "Commission Income", "997159"],
    ["Zeta General Insurance Co Ltd", "ZB/26-27/102", "2026-11-05", "2000", "0", "180", "180", "360", "2360", "{G27}", "Maharashtra", "Pune", "Commission Income", "997161"],
    ["Zeta General Insurance Co Ltd", "ZB/26-27/102", "2026-11-05", "3000", "0", "270", "270", "540", "3540", "{G27}", "Maharashtra", "Pune", "Commission Income", "997162"],
    ["Zeta General Insurance Co Ltd", "ZB/26-27/102", "2026-11-05", "1000", "0", "90", "90", "180", "1180", "{G27}", "Maharashtra", "Pune", "Commission Income", "998599"],
    ["Omega Assure Ltd", "ZB/26-27/103", "2026-11-07", "4000", "0", "360", "360", "720", "4720", "", "Maharashtra", "Pune", "Referral Fees", "997161"],
]
SALES = {"ZB/26-27/101": ["997161", "997159"], "ZB/26-27/102": ["997161", "997162", "998599"], "ZB/26-27/103": ["997161"]}
BOOT = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
GST = """() => { const mk = (b) => { for (const c of '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ') if (gstinValid(b + c)) return b + c; };
  return {own: mk('27AAACZ9876K1Z'), G27: mk('27AAACZ1111E1Z'), G29: mk('29AAACZ1111E1Z')}; }"""
LEDGERS = [["Zeta General Insurance Co Ltd", "Sundry Debtors"], ["Commission Income", "Sales Accounts"], ["Service Charges Income", "Sales Accounts"],
           ["Output CGST", "Duties & Taxes"], ["Output SGST", "Duties & Taxes"], ["Output IGST", "Duties & Taxes"], ["Round Off", "Indirect Expenses"], ["HDFC Bank", "Bank Accounts"]]
CLIENT = """([g, leds]) => { const c = newCompany({name: "ZZ Made-up Insurance Brokers Pvt Ltd", gstin: g.own}); S.companies[c.id] = c; S.data[c.id] = {parties: {}, entries: {}, loaded: true}; c.stats = {};
  return openCompany(c.id).then(() => loadBank(c.id)).then(() => { const list = leds.map(([name, group]) => ({name, group}));
    S.bank.ledgers = {list, importedAt: new Date().toISOString(), live: true}; S.bank.newLed = [];
    Ledgers.st[c.id] = {list, parents: {}, at: new Date().toISOString(), srcAt: new Date().toISOString(), src: "cloud", file: "", book: "", cloudAt: ""}; Ledgers.ver++;
    S.tab = "sales"; S.step = null; return loadSales(c.id); }).then(() => { ensureFileInputs(); render(); return c.id; }); }"""
# FinCom's AI, faked: the columns of the client's own layout, the SAC column left out (FinCom takes it by its name)
FAKE_AI = """async () => { await registersLoad(); window.__ai = 0; SheetAI.map = async (req) => { window.__ai++;
  const pick = (re) => req.head.find(h => re.test(h));
  const map = {party: pick(/^insurer name/i), no: pick(/^bill no/i), date: pick(/^bill date/i), taxable: pick(/^basic/i), igst: pick(/^igst/i), cgst: pick(/^cgst/i), sgst: pick(/^sgst/i),
    total: pick(/^bill amt/i), gstin: pick(/gstin of insurer/i), pos: pick(/^state$/i), branch: pick(/location/i), sledger: pick(/^bill for/i)};
  Object.keys(map).forEach(k => map[k] === undefined && delete map[k]);
  return {ok: true, map, transforms: {date: "ymd", groupByNo: true}, why: {}, cost: null}; };
  window.__closed = 0; const c0 = SheetImport.close.bind(SheetImport); SheetImport.close = () => { window.__closed++; return c0(); }; }"""
PANEL = "() => !!(S.sheetImp && detailOpen('sheet') != null && document.querySelector('#app [data-sheet-panel]'))"

with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1366, "height": 900}, device_scale_factor=2 if SHOTS else 1)
    if SHOTS: ctx.add_init_script("try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}")
    ctx.route("**/*sentry*/**", lambda r: r.abort()); ctx.route("**/*.ingest.*/**", lambda r: r.abort())
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate(BOOT); pg.wait_for_timeout(800)
    E = lambda js, *a: pg.evaluate(js, *a)
    W = pg.wait_for_timeout
    g = E(GST)
    cid = E(CLIENT, [g, LEDGERS]); W(800)
    E(FAKE_AI)
    tmp = tempfile.mkdtemp(prefix="maphsn-"); csv = os.path.join(tmp, "insurer-bills-nov.csv")
    with open(csv, "w") as f:
        f.write(",".join(HEAD) + "\n")
        for r in ROWS: f.write(",".join(c.replace("{G27}", g["G27"]).replace("{G29}", g["G29"]) for c in r) + "\n")
    step = lambda: E("(document.querySelector('#app [data-sheet-step]') || {getAttribute: () => ''}).getAttribute('data-sheet-step')")
    field = lambda col: pg.locator('#app select[data-sheet-field="%s"]' % col).input_value() if pg.locator('#app select[data-sheet-field="%s"]' % col).count() else None

    print("1. a new layout: the SAC column read as HSN / SAC; saved")
    E("() => { pickMode = 'company'; }")
    pg.set_input_files("#salesIn", csv); W(2000)
    ok(step() == "map" and E("window.__ai") == 1, "the mapping is shown, the AI asked once (%s)" % step())
    ok(field("saccode") == "hsn", "“SAC Code” is taken as HSN / SAC by its name (%s)" % field("saccode"))
    if step() == "map": pg.click("#app [data-sheet-save]"); W(900)

    print("2. the panel lists every HSN / SAC of every invoice")
    docs = E("(SheetImport.st() && SheetImport.st().docs || []).map(d => [d.no, (d.hsns || [d.hsn]).filter(Boolean)])") or []
    ok(dict((d[0], d[1]) for d in docs) == SALES, "every SAC code of each invoice kept (%s)" % docs)
    shown = E("[...document.querySelectorAll('#app [data-sheet-hsn]')].map(x => [x.getAttribute('data-sheet-hsn'), x.innerText])") or []
    ok(sorted(shown) == sorted([[k, ", ".join(v)] for k, v in SALES.items()]), "and shown in the panel's list (%s)" % shown)
    qs = E("[...document.querySelectorAll('#app [data-sheet-q]')].map(q => q.getAttribute('data-sheet-q'))") or []
    ok(sorted(qs) == ["party:omega assure", "sled:referralfees"], "asked: the insurer not in Tally and the sales ledger “Referral Fees” (%s)" % qs)

    print("3. Map to a ledger…, answered as a person does: the panel stays, each answer kept")
    q1 = '#app [data-sheet-q="party:omega assure"]'
    if pg.locator(q1).count():
        pg.click(q1 + ' [data-sheet-a="map"]'); W(300)
        box = pg.locator(q1 + " [data-sheet-ledger]")
        ok(box.count() == 1, "“Map to a ledger…” shows the ledger box")
        if box.count():
            box.click(); box.type("Zeta", delay=40); W(400)
            ok(pg.locator("#acBox [data-aci]").count() > 0, "the ledgers drop down under the box")
            if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "1-map-question.png"))
            item = pg.locator("#acBox [data-aci]", has_text="Zeta General Insurance Co Ltd")
            if item.count(): item.first.click(); W(700)
    ok(E(PANEL), "the ledger picked with the mouse: the panel is still open (the sheet does not disappear)")
    a1 = E("(SheetImport.st() && SheetImport.st().answers || {})['party:omega assure'] || null")
    ok(a1 == {"v": "map", "ledger": "Zeta General Insurance Co Ltd"}, "the answer is kept: Omega Assure mapped to Zeta General Insurance Co Ltd (%s)" % a1)
    q2 = '#app [data-sheet-q="sled:referralfees"]'
    if pg.locator(q2).count():
        pg.click(q2 + ' [data-sheet-a="map"]'); W(300)
        box = pg.locator(q2 + " [data-sheet-ledger]")
        if box.count():
            box.click(); box.type("Commission", delay=40); W(400); pg.keyboard.press("Enter"); W(500)
    ok(E(PANEL), "the ledger picked with Enter: the panel is still open")
    a2 = E("(SheetImport.st() && SheetImport.st().answers || {})['sled:referralfees'] || null")
    ok(a2 == {"v": "map", "ledger": "Commission Income"}, "the answer is kept: Referral Fees mapped to Commission Income (%s)" % a2)
    ok(E("SheetImport.st() ? SheetImport.open().length : -1") == 0, "nothing left to answer")
    ok(E("window.__closed") == 0, "the panel was never closed by itself")
    add = pg.locator("#app [data-sheet-add]:not([disabled])")
    ok(add.count() == 1 and "Add 3" in add.inner_text(), "“Add 3 to To review” can be pressed (%s)" % (add.inner_text() if add.count() else "disabled or gone"))
    if SHOTS and add.count(): pg.screenshot(path=os.path.join(SHOTS, "2-sheet-after-mapping.png"))
    if add.count(): add.click(); W(1200)

    print("4. the invoices: one item line a SAC code, shown; the Sales voucher as before")
    inv = E("""() => SL().list.map(v => ({no: v.x.number, hsn: (v.x.items || []).map(it => it.hsn), st: v.status, cust: v.customerLedger,
      sl: Object.values(v.salesLedgers || {}), probs: (v.problems || []).concat(v.ledgerIssues || []),
      same: (() => { const c = JSON.parse(JSON.stringify(v)); c.x.items = []; return salesVoucherXml(v, CO()) === salesVoucherXml(c, CO()); })(),
      lines: salesLines(v).map(l => l.side + " " + l.ledger + " " + l.amt)}))""") or []
    by = {v["no"]: v for v in inv}
    ok(sorted(by) == sorted(SALES), "three invoices added (%s)" % sorted(by))
    ok(all(by.get(k, {}).get("hsn") == v for k, v in SALES.items() if len(v) > 1), "each invoice of several SAC codes keeps one item line a code (%s)" % [(k, by.get(k, {}).get("hsn")) for k in SALES])
    ok(by.get("ZB/26-27/103", {}).get("cust") == "Zeta General Insurance Co Ltd" and by.get("ZB/26-27/103", {}).get("sl") == ["Commission Income"], "the answers are applied: the mapped customer and sales ledger (%s)" % by.get("ZB/26-27/103"))
    ok(inv and all(v["same"] for v in inv), "the Sales voucher sent to Tally is the same with the item lines as without (%s)" % [v["no"] for v in inv if not v["same"]])
    ok(by.get("ZB/26-27/101", {}).get("lines") == ["Dr Zeta General Insurance Co Ltd 17700", "Cr Commission Income 15000", "Cr Output IGST 2700"], "ZB/26-27/101's voucher (%s)" % by.get("ZB/26-27/101", {}).get("lines"))
    ok(by.get("ZB/26-27/102", {}).get("lines") == ["Dr Zeta General Insurance Co Ltd 7080", "Cr Commission Income 6000", "Cr Output CGST 540", "Cr Output SGST 540"], "ZB/26-27/102's voucher (%s)" % by.get("ZB/26-27/102", {}).get("lines"))
    ok(inv and all(not v["probs"] for v in inv), "no problem on any invoice (%s)" % [(v["no"], v["probs"]) for v in inv if v["probs"]])
    ok(E("document.querySelector('#app [data-sheet-result]') ? document.querySelector('#app [data-sheet-result]').innerText : ''").startswith("3 added"), "the panel says “3 added to To review”")
    E("() => SheetImport.close()"); W(600)
    E("() => { const v = SL().list.find(v => v.x.number === 'ZB/26-27/102'); if (v) salesOpen(v.id); }"); W(700)
    cells = E("[...document.querySelectorAll('.bk-panel table[data-statement] tbody tr td:nth-child(2)')].map(t => t.innerText)") or []
    ok(all(h in cells for h in SALES["ZB/26-27/102"]), "the invoice shows its three SAC codes (%s)" % cells)
    if SHOTS: pg.screenshot(path=os.path.join(SHOTS, "3-invoice-sac-lines.png"))

    print("4b. a ledger picked from the list is taken once: Undo puts the old one back")
    E("() => { window.__lp = 0; const f = window.salesLinePick; window.salesLinePick = (...a) => { window.__lp++; return f(...a); }; window.__mlr = []; window.mlRecord = (l) => { window.__mlr.push(...l); }; }")
    led = lambda: E("() => { const v = SL().list.find(v => v.x.number === 'ZB/26-27/102'); return v ? JSON.stringify(v.salesLedgers || {}) : ''; }")
    sb = pg.locator('.bk-panel [data-svline-box="sales:18"]')
    if sb.count():
        sb.click(); sb.fill(""); sb.type("Service", delay=40); W(400)
        it = pg.locator("#acBox [data-aci]", has_text="Service Charges Income")
        if it.count(): it.first.click(); W(500)
        pg.click(".bk-panel h3 >> nth=0"); W(500)
    ok(E("window.__lp") == 1 and "Service Charges Income" in led(), "the sales line's ledger picked from the list: set once (%s calls, %s)" % (E("window.__lp"), led()))
    mr = E("() => { const v = SL().list.find(v => v.x.number === 'ZB/26-27/102'); return {id: v && v.id, cid: SL().cid, ml: window.__mlr}; }")
    sl = [x for x in mr["ml"] if x.get("task") == "sales_ledger"]
    ok(len(sl) == 1 and sl[0]["label"] == "Service Charges Income" and sl[0]["event"] == "correct" and sl[0]["suggested"] == "Commission Income" and sl[0]["item_ref"] == "sales:" + mr["id"]
       and sl[0]["client_id"] == mr["cid"] and sl[0]["features"]["party"] and sl[0]["features"]["vtype"] == "Sales",
       "   the person's pick is one labelled example (ml_examples 'sales_ledger', keyed as the nightly job's open invoices) (%s)" % sl)
    E("() => salesAct('salesUndo')"); W(500)
    ok("Commission Income" in led() and "Service" not in led(), "Undo puts Commission Income back (%s)" % led())
    un = [x for x in E("window.__mlr") if x.get("event") == "undo"]
    ok(len(un) == 1 and un[0]["task"] == "sales_ledger" and un[0]["undoes"] == sl[0]["eid"] and un[0]["item_ref"] == sl[0]["item_ref"] and un[0]["label"] == "Service Charges Income",
       "   and sends an undo naming the example it takes back (%s)" % un)
    ok(E("SheetFmt.hsnOf('9.97E+05')") == "9.97E+05" and E("SheetFmt.hsnOf('9.97132E+5')") == "997132" and E("SheetFmt.hsnOf('0402')") == "0402",
       "an HSN in Excel's E-notation is written out only when every digit is there (9.97E+05 kept as given)")
    l4 = E("""() => { const g = [["Invoice No", "Invoice Date", "Taxable Value", "IGST", "Invoice Value", "HSN/SAC"], ["Q-1", "01/11/2026", "100", "18", "118", "997161"],
        ["Q-1", "01/11/2026", "200", "36", "236", ""], ["Q-1", "01/11/2026", "300", "54", "354", "997162"]];
      const d = SheetFmt.apply({map: SheetFmt.byName(g[0], "sales"), transforms: {date: "dmy", groupByNo: true}}, g, 0, CO(), "sales")[0];
      const x = {hsn: "old", hsns: ["a", "b"]}; SheetPost.hsnTo(x, {hsn: "997161"});
      return {its: SheetPost.items(d, Math.abs).map(i => i.hsn), x}; }""")
    ok(l4["its"] == ["997161", "", "997162"], "a row with no HSN keeps none, never the invoice's first code (%s)" % l4["its"])
    ok(l4["x"] == {"hsn": "997161"}, "an invoice put right takes the sheet's codes, the old ones gone (%s)" % l4["x"])

    print("4c. the bank drawer's ledger box commits once")
    E("""() => { const c = CO(); c.bankAccounts = [{id: "a1", bank: "DEMO BANK", acct: "0001", ledger: "HDFC Bank"}];
      const rows = [0, 1].map(i => ({id: "r" + i, fp: "fp" + i, date: "2026-11-0" + (i + 1), debit: 1000 + i, credit: 0, balance: 5000 - i, narr: "NEFT DR-MADE UP VENDOR " + i, dec: {name: "MADE UP VENDOR", mode: "NEFT", utr: "REF" + i},
        ledger: "", state: "attention", balOk: true, why: [], srcLabel: ""}));
      Object.assign(S.bank, {cid: c.id, loading: false, stmts: [{id: "s1", acctId: "a1", bank: "DEMO BANK", acct: "0001", from: "2026-11-01", to: "2026-11-30", opening: 6000, closing: 4999, totDr: 0, totCr: 0}], cur: "s1", rows,
        filter: "all", q: "", limit: 300, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: [], drawer: "r0"});
      window.__bs = 0; const f = window.bankSetLedger; window.bankSetLedger = (...a) => { window.__bs++; return f(...a); };
      if (SL()) SL().openId = null; goClient('bank'); render(); }"""); W(1200)
    db = pg.locator('[data-drawer-led="r0"]')
    if not db.count():
        if pg.locator('#app tr[data-rid="r0"] td.pt .pn').count(): pg.click('#app tr[data-rid="r0"] td.pt .pn'); W(500)
    if db.count():
        db.click(); db.type("HDFC", delay=40); W(400)
        it = pg.locator("#acBox [data-aci]", has_text="HDFC Bank")
        if it.count(): it.first.click(); W(500)
        pg.keyboard.press("Tab"); W(500)
    ok(db.count() == 1 and E("window.__bs") == 1, "the drawer's ledger picked from the list: set once (%s calls)" % E("window.__bs"))

    print("5. nothing in silence")
    ok(not errors, "no page error (%s)" % errors[:3])
    br.close()
srv.shutdown()
print("run_sales_map_hsn: %s" % ("PASS" if not fails else "FAIL (%d): %s" % (len(fails), "; ".join(fails[:6]))))
sys.exit(1 if fails else 0)
