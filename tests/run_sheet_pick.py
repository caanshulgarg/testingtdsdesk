"""python3 run_sheet_pick.py - a workbook with more than one worksheet asks which one to use (the owner, 09-Dec-2026:
Tally's own import template, a sales sheet and its "Read Me" of instructions, was read as the Read Me, the sheet with
the most rows). Made-up workbooks written here (openpyxl), FinCom offline. Checked:
  1. two sheets with rows: "Which worksheet?" names each with its rows; the register sheet chosen to start with (not the
     Read Me, though it has more rows); Use this sheet reads that sheet;
  2. the other sheet chosen: that one is read; the choice is kept for a workbook with the same sheets (chosen to start
     with next time);
  3. Cancel: nothing read, the upload closed;
  4. a workbook of one sheet with rows (and empty ones): not asked; a GSTR-2B workbook: not asked (its sheets by rule).
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_sheet_pick.py"""
import os, sys, datetime, tempfile, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
import openpyxl
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import upload_pages_books as BK
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("SHEET_PICK_PORT") or 8381)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)
TMP = tempfile.mkdtemp(prefix="sheetpick-")
def book(name, sheets):
    wb = openpyxl.Workbook(); wb.remove(wb.active)
    for title, rows in sheets:
        ws = wb.create_sheet(title)
        for r in rows: ws.append(r)
    p = os.path.join(TMP, name); wb.save(p); return p
HEAD = ["Voucher Date", "Voucher Type Name", "Voucher Number", "Sales Ledger", "Party Name", "Ledger Amount", "Item Name", "HSN Code", "Item Amount", "IGST Amount", "CGST Amount", "SGST Amount", "Place of Supply"]
D = datetime.datetime(2026, 11, 30)
REG = [HEAD] + [[D, "Made Up Sale", "MU/%03d" % i, "Sales 18%", "Made Up Buyer %d" % i, 1180 + i, "Made Up Item", 9403, 1000 + i, 180, 0, 0, "Assam"] for i in range(5)]
README = [["List of Fields", "Applicable Countries", "Applicable Values"]] + [["Field %d" % i, "All", "Read the notes before you start"] for i in range(40)]
two = book("two_sheets.xlsx", [("Accounting Voucher", REG), ("Accounting Voucher (Read Me)", README)])
one = book("one_sheet.xlsx", [("Sales", REG), ("Empty", [])])
with sync_playwright() as p:
    b = p.chromium.launch(); pg = b.new_page(viewport={"width": 1400, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500)
    pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate; W = pg.wait_for_timeout
    cid = E(BK.PURCHASE); W(1500)
    E("(id) => openCompany(id).then(() => { S.tab = 'sales'; S.step = null; return loadSales(id); }).then(() => render())", cid); W(1500)
    E("() => { if (typeof SheetAI === 'object') SheetAI.map = async () => { throw new Error('offline'); }; }")
    def up(path):
        E("() => { if (typeof SheetImport === 'object' && S.sheetImp) SheetImport.close(); pickMode = 'company'; }"); W(300)
        pg.set_input_files("#salesIn", path); W(2500)
    dlg = lambda: pg.inner_text("#confirmBox .cbx") if pg.locator("#confirmBox .cbx").count() else ""
    checked = lambda: E("(() => { const r = document.querySelector('#confirmBox input[name=sheetPick]:checked'); return r ? r.closest('label').innerText.replace(/\\s+/g, ' ') : ''; })()")
    sheet = lambda: E("(() => { const s = typeof SheetImport === 'object' && SheetImport.st(); return s && s.read ? s.read.sheet : null; })()")
    # 1.
    up(two)
    t = dlg()
    ok("Which worksheet?" in t and "Accounting Voucher · 5 rows" in t.replace("\n", " ").replace("  ", " ") and "Accounting Voucher (Read Me) · 40 rows" in t.replace("\n", " ").replace("  ", " "), "1. asked which worksheet, each with its rows (%s)" % t.replace("\n", " | "))
    ok(checked().strip().startswith("Accounting Voucher ·"), "1. the register sheet chosen to start with, not the Read Me (%s)" % checked())
    pg.click("#confirmBox [data-cbx=yes]"); W(2500)
    ok(sheet() == "Accounting Voucher" and E("SheetImport.st().head[2]") == "Voucher Number", "1. Use this sheet: that sheet read (%s)" % sheet())
    # 2.
    up(two)
    pg.check("#confirmBox input[name=sheetPick][value='1']"); pg.click("#confirmBox [data-cbx=yes]"); W(2500)
    ok(sheet() == "Accounting Voucher (Read Me)", "2. the other sheet chosen: it is read (%s)" % sheet())
    up(two)
    ok(checked().strip().startswith("Accounting Voucher (Read Me)"), "2. the choice kept for a workbook with the same sheets (%s)" % checked())
    # 3.
    pg.click("#confirmBox [data-cbx=no]"); W(800)
    ok(E("!S.sheetImp") and not dlg(), "3. Cancel: nothing read, the upload closed")
    # 4.
    up(one)
    ok(not dlg() and sheet() == "Sales", "4. one sheet with rows: not asked (%s)" % sheet())
    up(os.path.join(HERE, "fixtures", "sheets", "gstr2b_b2b.xlsx"))
    ok(not dlg(), "4. a GSTR-2B workbook: not asked")
    b.close()
ok(not errors, "no page errors %s" % errors[:2])
print("\nall passed" if not fails else "\nFAILED: %d" % len(fails))
