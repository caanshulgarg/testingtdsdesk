"""python3 tests/run_payroll_total_cols_ui.py - a saved salary sheet layout that reads the sheet's "Total Deduction" as a
deduction of its own (staging, 17-Dec-2026: every employee's deductions twice what they are, "26 to check"). In the built app
(app/dist-test), on a MADE-UP salary sheet (CSV) and a made-up client; the cloud faked:
  1. the sheet read by the saved layout: every employee adds up (the total left out of the reading), the page says which
     column was left out and why, and offers to save the layout without it
  2. pressed: the layout saved again without "Total Deduction" (the old one put aside), still every employee adds up, the
     note gone
  3. Map again on a layout that reads a total as a deduction: the mapping step names it and Save is off until it is
     "Not used"
TOTUI_PORT (8496)."""
import os, sys, json, threading, functools, http.server, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("TOTUI_PORT") or 8496)
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

H = ["S. No.", "Emp Code", "Employee Name", "Total Pay Days", "Basic", "Special Allowance", "HRA", "TOTAL", "PF Employee Cont", "ESIC Employee Cont", "GMC", "TDS",
     "Advance /OtherDeduction", "Total Deduction", "Total Payable Amount"]
EMPS = [("MU001", "Asha Madeup", 35000, 11000, 17925, 0, 0, 1054.28, 0, 0), ("MU002", "Ravi Madeup", 52000, 16000, 27074, 3000, 0, 1102.75, 0, 0),
        ("MU003", "Kiran Madeup", 30000, 15153, 10000, 1800, 0, 1105.82, 1100, 0)]
def csvline(r): return ",".join('"%s"' % x if isinstance(x, str) else ("%.2f" % x if isinstance(x, float) else str(x)) for x in r)
lines = [csvline(H)]
for i, (c, n, b, s, h, pf, esi, gmc, tds, adv) in enumerate(EMPS):
    tot = b + s + h; ded = round(pf + esi + gmc + tds + adv, 2)
    lines.append(csvline([i + 1, c, n, 31, float(b), float(s), float(h), float(tot), float(pf), float(esi), float(gmc), float(tds), float(adv), float(ded), round(tot - ded, 2)]))
tmp = tempfile.mkdtemp(prefix="payroll-tot-"); FILE = os.path.join(tmp, "Salary Oct-2026 madeup.csv")
open(FILE, "w").write("\n".join(lines) + "\n")
import re
norm = lambda x: re.sub(r"[^a-z0-9%]+", "", str(x).lower())
RULE = {"v": 1, "ai": False, "at": "2026-12-17T10:35:52.056Z", "by": "made-up@example.com", "fp": "pzzzzzz", "id": "pftest1", "kind": "payroll", "name": "Made-up payment sheet", "month": "",
        "cols": len(H), "headers": [norm(h) for h in H], "labels": H,
        "map": {"net": "totalpayableamount", "tds": "tds", "code": "empcode", "name": "employeename", "pfEmp": "pfemployeecont", "esiEmp": "esicemployeecont"},
        "earn": ["basic", "specialallowance", "hra"], "earnAs": {"basic": "Basic", "hra": "HRA", "specialallowance": "Special allowance"},
        "ded": ["gmc", "advanceotherdeduction", "totaldeduction"]}

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = """async (rule) => { S.firm.firmName = "Sample & Co"; S.firm.payrollFormats = [];
  const co = newCompany({name: "Sample Survey Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  co.payrollMethod = {value: "journal", by: "Made-up Person", at: "2026-12-09T10:00:00Z", from: "set"}; co.payrollFormats = [rule];
  S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  S.books = {cid: "c1", loading: false, vouchers: [], meta: {from: "20260401", to: "20270331"}, salary: [], under: {}};
  Cloud.on = () => true; Cloud.api = async (p) => (String(p).startsWith("rpc/") ? {ok: true} : []); Cloud.fn = async () => ({ok: true});
  window.saveBooks = async () => ({ok: true});
  await window.loadRegisters(); window.SheetAI.map = async () => { window.__ai = (window.__ai || 0) + 1; return {ok: true, map: {}, earn: [], ded: []}; };
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return 1; }"""
def settle(pg, ms=500):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
try:
    with sync_playwright() as p:
        br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 900}); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        pg.evaluate(SEED, RULE); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        print("== 1. read by the saved layout: the total left out, said")
        pg.set_input_files("[data-sheet-in]", FILE); pg.wait_for_selector('[data-step="read"]', timeout=15000); settle(pg)
        t = pg.inner_text('[data-step="read"]')
        ok("Read by your saved layout" in t and "Adds up" in t and "to check" not in t, "read by the saved layout, every employee adds up (%s)" % t[:300].replace("\n", " | "))
        box = pg.locator('[data-total-cols="left-out"]')
        ok(box.count() == 1 and "“Total Deduction” is the sheet's total of the deductions" in box.inner_text() and "counted twice" in box.inner_text(), "the page says Total Deduction was left out, and why")
        ok(pg.locator("[data-total-cols-drop]").count() == 1, "and offers to save the layout without it")
        ok(not pg.evaluate("window.__ai || 0"), "no AI asked")
        print("== 2. Save the layout without it")
        # (review) a double press saves one layout, not two
        pg.evaluate("() => { const b = document.querySelector('[data-total-cols-drop]'); b.click(); b.click(); }"); settle(pg)
        fm = pg.evaluate("() => S.companies.c1.payrollFormats.map((r) => ({id: r.id, ded: r.ded, gone: !!r.deleted}))")
        live = [r for r in fm if not r["gone"]]
        ok(len(live) == 1 and live[0]["ded"] == ["gmc", "advanceotherdeduction"] and any(r["gone"] and r["id"] == "pftest1" for r in fm), "the layout saved again without it, the old one put aside (%s)" % fm)
        t = pg.inner_text('[data-step="read"]')
        ok("Adds up" in t and pg.locator("[data-total-cols]").count() == 0, "every employee adds up, the note gone")
        print("== 3. Map again on a layout reading a total: named, Save off")
        pg.evaluate("(rule) => { const co = S.companies.c1; co.payrollFormats = [Object.assign({}, rule, {id: 'pftest2'})]; render(); }", RULE); settle(pg)
        if pg.locator('[data-rule-remap="pftest2"]').count() == 0: pg.click("[data-rules-open]"); settle(pg, 300)
        ok(pg.locator('[data-rule-total-cols="pftest2"]').count() == 1, "the saved layouts list says the layout reads a total as a pay head")
        pg.click('[data-rule-remap="pftest2"]'); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", FILE); pg.wait_for_selector('[data-step="map"]', timeout=15000); settle(pg)
        m = pg.inner_text('[data-step="map"]')
        ok("“Total Deduction” is a total, never a deduction of its own" in m and pg.locator("[data-save-rule]").is_disabled(), "the mapping step names it, Save is off")
        pg.select_option('[data-col="totaldeduction"] select', ""); settle(pg, 300)
        ok(not pg.locator("[data-save-rule]").is_disabled(), "Not used: Save is on")
        print("== 4. (review) a sheet whose only deduction column is its total: read as the deduction, nothing said or offered")
        pg.click('[data-step="map"] button:has-text("Cancel")'); settle(pg, 300)
        SH = ["Employee Name", "Gross Salary", "Total Deduction", "Net Pay"]
        f2 = os.path.join(tmp, "Salary Oct-2026 simple madeup.csv")
        open(f2, "w").write("\n".join([csvline(SH), csvline(["Asha Madeup", 50000.0, 2500.0, 47500.0]), csvline(["Ravi Madeup", 40000.0, 1200.0, 38800.0])]) + "\n")
        R2 = {"v": 1, "ai": False, "at": "2026-12-17T11:00:00Z", "by": "made-up@example.com", "fp": "pyyyyyy", "id": "pfsole", "kind": "payroll", "name": "Simple made-up sheet", "month": "",
              "cols": len(SH), "headers": [norm(h) for h in SH], "labels": SH, "map": {"name": "employeename", "gross": "grosssalary", "net": "netpay"}, "earn": [], "earnAs": {}, "ded": ["totaldeduction"]}
        pg.evaluate("(rule) => { const co = S.companies.c1; co.payrollFormats = [rule]; S.firm.payrollFormats = []; render(); }", R2); settle(pg)
        pg.set_input_files("[data-sheet-in]", f2); pg.wait_for_selector('[data-step="read"]', timeout=15000); settle(pg)
        t = pg.inner_text('[data-step="read"]')
        ok("Read by your saved layout" in t and "Adds up" in t and pg.locator("[data-total-cols]").count() == 0 and pg.locator("[data-total-cols-drop]").count() == 0,
           "adds up, no note, no button (%s)" % t[:200].replace("\n", " | "))
        ok(pg.evaluate("() => S.companies.c1.payrollFormats.filter((r) => !r.deleted).map((r) => r.id)") == ["pfsole"], "the layout left as it is")
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error %s" % errors[:3])
print("\n%s: %d failure(s)" % ("FAILED" if fails else "PASS", len(fails)))
if fails: raise SystemExit(1)
