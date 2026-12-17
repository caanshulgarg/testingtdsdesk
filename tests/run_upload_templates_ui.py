"""python3 tests/run_upload_templates_ui.py - FinCom's own upload formats in the built app (app/dist-test; the owner,
17-Dec-2026: "give a format in which we can upload payroll, sales and purchase sheets, plus the system which is running to
match will stay"). Made-up clients and figures; FinCom's AI faked (counting its calls); nothing leaves the page.
  1. Purchase: "Download FinCom's format" on the upload box and the bills list; the Excel downloaded, filled in (openpyxl)
     and uploaded: read directly ("FinCom's own format", no mapping step, no AI), the bills to check as any sheet's;
     with a column taken out: the matching as before (the AI asked, as for any new layout), the note says which column
  2. Sales: the link on the page (and on the empty page); downloaded, filled, uploaded: read directly, a total that does
     not add up said
  3. Payroll: the link on the salary sheet card; the Excel has this client's Tally pay heads; filled and uploaded: "Read
     directly as “FinCom’s salary format” · nothing to match, no AI", adds up; a column taken out: the mapping as before,
     the note says which
  4. the three Excels as downloaded, their first rows and How to fill drawn as HTML tables (screenshots)
Screenshots (deviceScaleFactor 2) into SHOTS. UI_PORT (8398)."""
import os, sys, json, subprocess, threading, functools, http.server, tempfile, datetime, html
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import openpyxl
import upload_pages_books as BK
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("UI_PORT") or 8398)
SHOTS = os.environ.get("SHOTS", "") or tempfile.mkdtemp(prefix="templates-")
os.makedirs(SHOTS, exist_ok=True)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
FAKE_AI = """async () => { await registersLoad(); window.__ai = []; SheetAI.map = async (req) => { window.__ai.push(req.head); return {ok: true, map: {}, transforms: {date: "dmy", groupByNo: true}, why: {}}; }; }"""
tmp = tempfile.mkdtemp(prefix="fincom-formats-")

def heads(ws): return [c.value for c in ws[1]]
def fill(src, dst, rows, drop=None):
    """the downloaded Excel filled in: the example row replaced by rows ({heading: value}); drop: a heading taken out"""
    wb = openpyxl.load_workbook(src); ws = wb.worksheets[0]; H = heads(ws)
    for i, r in enumerate(rows):
        for j, h in enumerate(H): ws.cell(row=i + 2, column=j + 1).value = r.get(h)   # (None clears the example's cell)
    if drop: ws.delete_cols(H.index(drop) + 1)
    wb.save(dst); return dst
def download(pg, sel, name):
    with pg.expect_download() as d: pg.click(sel)
    path = os.path.join(SHOTS, name); d.value.save_as(path); return path, d.value.suggested_filename
def shot(pg, name, sel=None):
    if sel: pg.locator(sel).first.screenshot(path=os.path.join(SHOTS, name + ".png"))
    else: pg.screenshot(path=os.path.join(SHOTS, name + ".png"))

D = datetime.datetime
with sync_playwright() as p:
    br = p.chromium.launch()
    ctx = br.new_context(viewport={"width": 1440, "height": 950}, device_scale_factor=2, accept_downloads=True)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
    E = lambda js, *a: pg.evaluate(js, *a); W = pg.wait_for_timeout
    pg.goto(URL); W(2000); E(READY); W(600)
    cid = E(BK.PURCHASE); W(1500); E(FAKE_AI)
    step = lambda: E("(document.querySelector('#app [data-sheet-step]') || {getAttribute: () => ''}).getAttribute('data-sheet-step')")
    panel = lambda: pg.inner_text("#app [data-sheet-panel]") if pg.locator("#app [data-sheet-panel]").count() else ""

    print("1. Purchase")
    # (the Collect upload box is in the app's first file: the link is on the Purchase page itself, which comes in its own file)
    E("() => goStep('review', 'bills')"); W(900)
    ok(pg.locator("#app button[data-fincom-dl=purchase]").count() >= 1, "the Purchase page: Download FinCom's format")
    shot(pg, "purchase-page")
    path, sug = download(pg, "#app button[data-fincom-dl=purchase]", "FinCom purchase register format.xlsx")
    wb = openpyxl.load_workbook(path)
    ok(sug == "FinCom purchase register format - Testing AAD.xlsx" and wb.sheetnames == ["Purchases", "How to fill", "FinCom"] and wb["FinCom"].sheet_state == "hidden", "downloaded: %s, sheets %s, the marker hidden" % (sug, wb.sheetnames))
    H = heads(wb.worksheets[0])
    ok(H[:5] == ["Bill date", "Bill no.", "Document type", "Against bill no.", "Supplier name"] and "ITC available (Y/N)" in H and wb.worksheets[0].max_row == 2, "its headings, one example row (%d columns)" % len(H))
    bill = lambda no, tx, tax, tot: {"Bill date": D(2026, 10, 3), "Bill no.": no, "Document type": "Bill", "Supplier name": "Kashi IT Solutions", "Supplier GSTIN": "09AAACK1234A1Z5", "Place of supply": "09-Uttar Pradesh",
        "HSN / SAC": "998314", "Quantity": 1, "Taxable value": tx, "GST rate %": 18, "IGST": 0, "CGST": tax / 2, "SGST / UTGST": tax / 2, "Cess": 0, "Bill total": tot, "Reverse charge (Y/N)": "N", "ITC available (Y/N)": "Y"}
    f1 = fill(path, os.path.join(tmp, "purchases-oct.xlsx"), [bill("KIT/501", 20000, 3600, 23600), bill("KIT/502", 5000, 900, 5900)])
    E("() => { pickMode = 'company'; }"); pg.set_input_files("#fileIn", f1); W(2500)
    st = E("({how: SheetImport.st().how, step: SheetImport.st().step, docs: (SheetImport.st().docs || []).map(d => [d.no, d.total, d.check.ok]), ai: window.__ai.length})")
    ok(st["how"] == "fincom" and step() == "check" and st["ai"] == 0 and st["docs"] == [["KIT/501", 23600, True], ["KIT/502", 5900, True]], "uploaded: read directly, no mapping step, no AI; the bills to check (%s)" % st)
    ok("FinCom's own format: read directly by its columns, nothing to match, no AI." in panel(), "the panel says so")
    shot(pg, "purchase-read-directly", "#app [data-sheet-panel]")
    E("SheetImport.close()"); W(400)
    f2 = fill(path, os.path.join(tmp, "purchases-oct-less.xlsx"), [bill("KIT/503", 1000, 180, 1180)], drop="HSN / SAC")
    E("() => { pickMode = 'company'; }"); pg.set_input_files("#fileIn", f2); W(2500)
    note = pg.inner_text("#app [data-fincom-note]") if pg.locator("#app [data-fincom-note]").count() else ""
    ok(step() == "map" and E("window.__ai.length") == 1 and "no column “HSN / SAC”" in note and "read by matching its columns" in note, "a column taken out: the matching as before, and the note says which (%s)" % note)
    shot(pg, "purchase-column-removed", "#app [data-sheet-panel]")
    E("SheetImport.close()"); W(400)

    print("2. Sales")
    E(BK.SALES); W(1200)
    ok(pg.locator("#app button[data-fincom-dl=sales]").count() == 1, "Sales: Download FinCom's format beside Marketplace report")
    shot(pg, "sales-page")
    E(BK.SALES_EMPTY); W(600)
    ok(pg.locator("#app [data-fincom-format=sales] [data-fincom-dl=sales]").count() == 1, "the empty Sales page: the link under the drop box")
    shot(pg, "sales-empty")
    path, sug = download(pg, "#app [data-fincom-format=sales] [data-fincom-dl=sales]", "FinCom sales register format.xlsx")
    wb = openpyxl.load_workbook(path); H = heads(wb.worksheets[0])
    ok(wb.sheetnames == ["Sales", "How to fill", "FinCom"] and H[0] == "Invoice date" and H[-2:] == ["Invoice total", "Our GSTIN"], "downloaded: %s" % sug)
    sale = lambda no, tx, tax, tot: {"Invoice date": D(2026, 10, 9), "Invoice no.": no, "Document type": "Invoice", "Customer name": "Alpha Retail LLP", "Customer GSTIN": "", "Place of supply": "09-Uttar Pradesh",
        "HSN / SAC": "8471", "Quantity": 2, "Taxable value": tx, "GST rate %": 18, "IGST": 0, "CGST": tax / 2, "SGST / UTGST": tax / 2, "Cess": 0, "Invoice total": tot}
    f3 = fill(path, os.path.join(tmp, "sales-oct.xlsx"), [sale("AR/901", 10000, 1800, 11800), sale("AR/902", 2000, 360, 2500)])
    pg.set_input_files("#salesIn", f3); W(2500)
    st = E("({how: SheetImport.st().how, docs: (SheetImport.st().docs || []).map(d => [d.no, d.total, d.check.ok]), ai: window.__ai.length})")
    ok(st["how"] == "fincom" and step() == "check" and st["ai"] == 1 and st["docs"] == [["AR/901", 11800, True], ["AR/902", 2500, False]], "uploaded: read directly, no AI; a total that does not add up is caught (%s)" % st)
    ok("AR/902" in pg.inner_text("#app [data-sheet-bad]") and "not the total 2500.00" in pg.inner_text("#app [data-sheet-bad]"), "… and said, as on any sheet")
    shot(pg, "sales-read-directly", "#app [data-sheet-panel]")
    E("SheetImport.close()"); W(400)

    print("3. Payroll")
    JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
process.stdout.write(JSON.stringify(booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: { "Salary": "Indirect Expenses", "Salary Payable": "Provisions" } }))));
"""
    books = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
    E("""(b) => { const c = newCompany({name: "Sample Traders Pvt Ltd"}); c.id = "cp"; c.stats = {}; S.companies.cp = c; S.data.cp = {parties: {}, entries: {}, loaded: true}; S.coId = "cp";
      b.cid = "cp"; b.salary = [];
      b.payroll = {book: "b1", at: "", employees: [{guid: "e1", name: "Kiran Rao", group: false}, {guid: "e2", name: "Meena Das", group: false}],
        heads: {"Basic Pay": {type: "Earnings for Employees"}, "HRA": {type: "Earnings for Employees"}, "Special Allowance": {type: "Earnings for Employees"}, "Canteen Recovery": {type: "Deductions from Employees"},
          "Income Tax": {type: "Deductions from Employees", stat: "Income Tax"}, "Professional Tax": {type: "Deductions from Employees", stat: "Professional Tax"}, "PF Employee 12%": {type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)"},
          "PF Employer": {type: "Employer's Statutory Contributions"}}, allocs: [], pays: [], vouchers: {}};
      S.books = b; Cloud.on = () => false; window.saveBooks = async () => {}; window.__pai = [];
      window.SheetAI = Object.assign(window.SheetAI || {}, {map: async (req) => { window.__pai.push(req.head); return {ok: true, map: {}}; }});
      S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); }""", books)
    pg.wait_for_selector("[data-payroll]", timeout=15000); W(800)
    ok(pg.locator("[data-fincom-format=payroll] [data-fincom-dl=payroll]").count() == 1 and "this client’s pay heads in Tally" in pg.inner_text("[data-fincom-format=payroll]"), "the salary sheet card: Download FinCom's format, with this client's pay heads")
    shot(pg, "payroll-upload-card", "[data-step-upload]")
    path, sug = download(pg, "[data-fincom-dl=payroll]", "FinCom salary sheet format.xlsx")
    wb = openpyxl.load_workbook(path); H = heads(wb.worksheets[0])
    ok([h for h in H if h.startswith("Earning: ") or h.startswith("Deduction: ")] == ["Earning: Basic Pay", "Earning: HRA", "Earning: Special Allowance", "Deduction: Canteen Recovery"], "the pay head columns are the client's in Tally (%s)" % H)
    emp = lambda code, name, pan, b, h, s, can, tds, pt, pf: {"Employee code": code, "Employee name": name, "PAN": pan, "Month": "Oct-2026", "Days paid": 31, "Earning: Basic Pay": b, "Earning: HRA": h, "Earning: Special Allowance": s,
        "Gross pay": b + h + s, "TDS (income tax)": tds, "Professional tax": pt, "PF (employee)": pf, "ESI (employee)": 0, "Deduction: Canteen Recovery": can, "Net pay": b + h + s - tds - pt - pf - can, "PF (employer)": pf, "ESI (employer)": 0}
    f4 = fill(path, os.path.join(tmp, "salary-oct.xlsx"), [emp("E1", "Kiran Rao", "ABCPR1234K", 25000, 10000, 5000, 400, 1500, 200, 1800), emp("E2", "Meena Das", "ABCPD5678M", 12000, 4800, 2000, 0, 0, 200, 1440)])
    pg.set_input_files("[data-step-upload] [data-sheet-in]", f4); pg.wait_for_selector("[data-step=read]", timeout=10000); W(600)
    rd = pg.inner_text("[data-step=read]")
    ok(pg.locator("[data-step=read][data-how=fincom]").count() == 1 and "Read directly as “FinCom’s salary format”" in rd and "nothing to match, no AI" in (pg.text_content("[data-step=read] [data-read-how]") or "") and E("window.__pai.length") == 0, "uploaded: read directly, no layout to match, no AI (%s)" % rd.split("\n")[0])
    ok("Oct 2026" in rd and "2 employees" in rd and "₹58,800" in rd and "Adds up" in rd, "Oct 2026, 2 employees, gross ₹58,800, adds up")
    shot(pg, "payroll-read-directly")
    # (review of 43de28ddc) the Month column left blank: the month picked on the page reads it, and a month picked later again
    f6 = fill(path, os.path.join(tmp, "salary-nomonth.xlsx"), [dict(emp("E1", "Kiran Rao", "ABCPR1234K", 25000, 10000, 5000, 400, 1500, 200, 1800), Month=None)])
    pg.set_input_files("[data-step-upload] [data-sheet-in]", f6); pg.wait_for_selector("[data-step=read][data-how=fincom]", timeout=10000); W(500)
    m1 = pg.inner_text("[data-step=read]")
    pg.fill("[data-sheet-month] input", "2026-09"); W(600)
    m2 = pg.inner_text("[data-step=read]")
    ok("Sep 2026" not in m1 and "Sep 2026" in m2 and "Adds up" in m2, "the Month column blank: read for the month on the page, and again for the month picked (%s → %s)" % (m1.replace("\n", " | ")[:160], m2.replace("\n", " | ")[:160]))
    f5 = fill(path, os.path.join(tmp, "salary-oct-less.xlsx"), [emp("E1", "Kiran Rao", "ABCPR1234K", 25000, 10000, 5000, 400, 1500, 200, 1800)], drop="Days paid")
    pg.set_input_files("[data-step=read] ~ * [data-sheet-in], [data-step-upload] [data-sheet-in]", f5); pg.wait_for_selector("[data-step=map]", timeout=10000); W(600)
    note = pg.inner_text("[data-fincom-note]") if pg.locator("[data-fincom-note]").count() else ""
    ok("no column “Days paid”" in note and E("window.__pai.length") == 1, "a column taken out: the mapping as before (the AI asked once), the note says which (%s)" % note)
    shot(pg, "payroll-column-removed")

    print("4. the Excels as downloaded")
    def table(rows, cls=""):
        return "<table class='%s'>" % cls + "".join("<tr>" + "".join(("<th>" if i == 0 else "<td>") + html.escape("" if v is None else (v.strftime("%d-%b-%Y") if isinstance(v, D) else str(v))) + ("</th>" if i == 0 else "</td>") for v in r) + "</tr>" for i, r in enumerate(rows)) + "</table>"
    for kind in ["purchase register", "sales register", "salary sheet"]:
        wb = openpyxl.load_workbook(os.path.join(SHOTS, "FinCom %s format.xlsx" % kind))
        data = [[c.value for c in r] for r in wb.worksheets[0].iter_rows(min_row=1, max_row=2)]
        how = [[c.value for c in r] for r in wb["How to fill"].iter_rows()]
        intro = [r[0] for r in how if r[0] and r[0] != "Column"][:8]
        cols = [r for r in how if r[0] and len(r) > 1 and r[1]]
        page = "<html><head><meta charset='utf-8'><style>body{font:13px system-ui,sans-serif;margin:16px;color:#222}h2{font-size:15px;margin:18px 0 6px}table{border-collapse:collapse}th,td{border:1px solid #c9c9c9;padding:4px 6px;text-align:left;vertical-align:top}th{background:#fdf2c7;font-weight:600}.data th,.data td{white-space:nowrap}.how td:first-child{white-space:nowrap;font-weight:600}p{margin:3px 0}</style></head><body>" + \
            "<h2>%s — sheet “%s” (first rows)</h2>" % (html.escape("FinCom %s format.xlsx" % kind), wb.sheetnames[0]) + table(data, "data") + \
            "<h2>Sheet “How to fill”</h2>" + "".join("<p>%s</p>" % html.escape(t) for t in intro) + table(cols, "how") + \
            "<p style='margin-top:10px;color:#666'>Sheets: %s (FinCom: %s)</p></body></html>" % (", ".join(wb.sheetnames), wb["FinCom"].sheet_state)
        hp = os.path.join(tmp, kind.replace(" ", "-") + ".html"); open(hp, "w").write(page)
        p2 = ctx.new_page(); p2.set_viewport_size({"width": 2400 if kind != "salary sheet" else 2200, "height": 900}); p2.goto("file://" + hp); p2.wait_for_timeout(200)
        p2.screenshot(path=os.path.join(SHOTS, "template-" + kind.replace(" ", "-") + ".png"), full_page=True); p2.close()
        ok(len(data) == 2 and len(cols) >= len(data[0]), kind + ": drawn (%d columns)" % len(data[0]))
    br.close()
errs = [e for e in errors if "ResizeObserver" not in e]
ok(not errs, "no page errors (%s)" % errs[:3])
print("screenshots in", SHOTS)
print(("%d FAILED" % len(fails)) if fails else "all passed")
sys.exit(1 if fails else 0)
