"""python3 tests/run_payroll_lnt_shape.py - next-fix-payroll-tds (the owner, 10-Dec-2026: the Payroll page "not working at all": a
November salary sheet uploaded, then "choose TDS ledger" with no way to go ahead). In the built app (app/dist-test), on a
MADE-UP Excel salary sheet of the owner's shape and made-up Tally pay heads named and typed as the client's (no real name or
figure anywhere); FinCom's cloud, the bridge and Tally faked:
  0. node: Tally's deduction pay head "TDS Payable U/S 192B" (no Income Tax statutory type) is the sheet's TDS pay head by
     itself; the pay heads offered for a deduction are the deduction pay heads (never Salary Payable); Daily Check's journal
     picks "TDS Payable U/S 192B" as the TDS on salary ledger among 194J/194C ledgers, "EPFO Payable" as PF payable; a
     journal ledger picked on the Payroll page (co.payrollLedgers) is used by the night's builder too
  1. the sheet: "Sheet-01" (a totals row above the headings, Basic / Special Allowance / HRA twice: the monthly rate, then
     what was earned, the deductions, Total Payable Amount, the employer's PF and ESI, daily attendance) and a "Sheet1"
     pivot: the worksheet asked, the layout saved as the owner saved it (the first group as the earnings); one employee
     paid for fewer days does not add up: the page says why and offers to read "Basic (2) ..." instead; pressed, every
     employee adds up and Keep with the books is open
  2. Settings (Tally Payroll): TDS, PF, ESI and GMC are on their pay heads without a pick; "Advance /OtherDeduction" with
     no pay head of its name: a real dropdown, deductions first (Other Deduction among them, Salary Payable not), Save
     settings off with the reason until it is picked, then Saved. Nothing asks for a journal ledger
  3. Approve and post to Tally reached (no dead end): the voucher's XML has every employee and pay head, the net to Salary
     Payable equal to the sheet's Total Payable, TDS on TDS Payable U/S 192B, PF on PF Employee Contribution, GMC, ESIC,
     no employer's PF or ESI; two employees whose PF Tally never allocated: a warning, posting not held back
  4. "Post as a journal this month": the journal's ledgers FinCom is not sure of (the salary expense: two ledgers of that
     name) and the deduction's ledger asked with dropdowns of ledgers; picked, a balanced journal with TDS to
     TDS Payable U/S 192B
Screenshots (1440x900, scale 2) into SHOTS (default: none) as lnt-*.png. LNT_PORT (8493)."""
import os, sys, json, re, subprocess, threading, functools, http.server, tempfile, datetime
from decimal import Decimal, ROUND_HALF_UP
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
import openpyxl
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("LNT_PORT") or 8493)
SHOTS = os.environ.get("SHOTS", "")
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# ---------------------------------------------------------------- the made-up pay heads (named and typed as the client's)
HEADS = {"Basic Salary": ["Earnings for Employees", "Fixed"], "Special Allowance": ["Earnings for Employees", "Fixed"], "House Rent Allowance": ["Earnings for Employees", "Fixed"], "Dearness Allowance": ["Earnings", "Fixed"],
  "Arrear": ["Earnings", "Variable"], "Varriable": ["Earnings", "Variable"], "PF Employee Contribution": ["Employees' Statutory Deductions", "PF Account (A/c No. 1)"], "ESIC Employee Contribution": ["Employees' Statutory Deductions", "Employee State Insurance"],
  "GMC": ["Deductions From Employees", ""], "TDS Payable U/S 192B": ["Deductions From Employees", ""], "Other Deduction": ["Deductions From Employees", ""], "Advance Salary": ["Loans and Advances", ""],
  "Employer EPF @3.67%": ["Employer's Statutory Contributions", ""], "Employer EPS @8.33%": ["Employer's Statutory Contributions", ""], "ADMIN Charges @.50%": ["Employer's Other Charges", ""], "EDIL @.50%": ["Employer's Other Charges", ""],
  "Reimburesement Pay Head": ["Reimbursements", ""], "Salary Payable": ["", ""], "EPFO Payable": ["", ""]}
LEDGERS = {"Salary Payable": "Provisions", "EPFO Payable": "Duties & Taxes", "TDS 194J": "Duties & Taxes", "TDS 194C": "Duties & Taxes", "Tds 194-I(A)": "Duties & Taxes", "194J TDS 2023-24": "Duties & Taxes",
  "Basic Salary": "Indirect Expenses", "Special Allowance": "Indirect Expenses", "House Rent Allowance": "Indirect Expenses", "Dearness Allowance": "Indirect Expenses", "Arrear": "Indirect Expenses", "Varriable": "Indirect Expenses",
  "Reimburesement Pay Head": "Indirect Expenses", "Employer EPF @3.67%": "Indirect Expenses", "Employer EPS @8.33%": "Indirect Expenses", "ADMIN Charges @.50%": "Indirect Expenses", "EDIL @.50%": "Indirect Expenses",
  "PF Employee Contribution": "Duties & Taxes", "ESIC Employee Contribution": "Duties & Taxes", "GMC": "Current Liabilities", "TDS Payable U/S 192B": "Duties & Taxes", "Other Deduction": "Current Liabilities", "Advance Salary": "Current Assets",
  "Staff Salary": "Indirect Expenses"}   # with Salary: two plain salary expense ledgers, so the journal's is truly asked

# ---------------------------------------------------------------- the made-up sheet of the owner's shape
# name, code, monthly salary, days paid (of 30), PF, ESIC, GMC (fractions of a paisa, as the owner's sheet keeps them), TDS, advance
EMPS = [("Asha Madeup", "MU001", 63925, 30, 0, 0, 1054.2849584166665, 0, 0), ("Ravi Madeup", "MU002", 95074, 30, 3000, 0, 1102.7502576666666, 15160, 0),
        ("Kiran Madeup", "MU003", 39000, 23, 1973.4, 0, 1004.922153625, 0, 0), ("Zoya Madeup", "MU004", 18000, 30, 1800, 135, 600.5, 0, 500),
        ("Dev Madeup", "MU005", 52000, 30, 2254.23, 0, 980.25, 7032, 0), ("Meera Madeup", "MU006", 41000, 30, 2227.5, 0, 0, 0, 0)]
NO_PF = ["Zoya Madeup", "Meera Madeup"]                 # PF never allocated to them in Tally (a warning only)
q = lambda v: Decimal(str(v)).quantize(Decimal("0.01"), ROUND_HALF_UP)
def make_sheet(path):
    wb = openpyxl.Workbook(); ws = wb.active; ws.title = "Sheet-01"
    nov = [datetime.datetime(2026, 11, d) for d in range(1, 31)]
    head = ["S. No.", " Emp Code", "Segment", "Branch", "Department", "D.O.J", "Employee Name", "Designation", "Monthly Salary", "Total Pay Days", "Basic", "Special Allowance", "HRA", "Total",
            "Basic", "Special Allowance", "HRA", "TOTAL", "PF Employee Cont", "ESIC Employee Cont", "GMC", "TDS", "Advance /OtherDeduction", "Total Deduction", "Total Payable Amount",
            "Employer Cont PF", "Employer Cont ESIC", "Status", "Last Date of working", "A/C No. ", "IFSC Code"] + nov
    rows, exp = [], []
    for i, (n, c, m, d, pf, esi, gmc, tds, adv) in enumerate(EMPS):
        b, sa, h = m * 0.55, m * 0.175, m * 0.275
        e = [x * d / 30 for x in (b, sa, h)]
        ded = pf + esi + gmc + tds + adv; net = sum(e) - ded
        rows.append([i + 1, c, "Office", "Madeup Town", "Ops", datetime.datetime(2023, 7, 1), n, "Made-up Role", m, d, b, sa, h, m, e[0], e[1], e[2], sum(e), pf or 0, esi or 0, gmc or None, tds or None, adv or None, ded, net,
                     (3250 if pf else 0), (round(esi * 3.25 / 0.75, 2) if esi else 0), "Active", None, "000000000000", "MADE0000000"] + ["P"] * 30)
        er = [q(x) for x in e]; d = q(sum(e)) - sum(er); big = max(range(3), key=lambda k: er[k]); er[big] += d   # the page's own paisa of rounding on the largest head
        exp.append({"name": n, "earn": er, "pf": q(pf), "esi": q(esi), "gmc": q(gmc), "tds": q(tds), "adv": q(adv), "net": q(net)})
    tot = lambda k: sum(r[k] or 0 for r in rows)
    ws.append([datetime.datetime(2026, 11, 1), None, None, None, None, 30, None, None, tot(8), None, tot(10), tot(11), tot(12), tot(13), tot(14), tot(15), tot(16), tot(17), tot(18), tot(19), tot(20), tot(21), tot(22), tot(23), tot(24), tot(25), tot(26)])
    ws.append(head)
    for r in rows: ws.append(r)
    ws.append([None] * 24 + [tot(24)])
    p2 = wb.create_sheet("Sheet1")
    for r in [["Row Labels", "Oct-2026 Salary", "Nov-2026 Salary", None, "Sheets", "Payable Amount", "No. of employees"], ["Ops", 300000, tot(8), None, "Sheet-01", round(tot(24)), len(rows)], ["Grand Total", 300000, tot(8)]]: p2.append(r)
    wb.save(path)
    return exp
tmp = tempfile.mkdtemp(prefix="payroll-lnt-"); FILE = os.path.join(tmp, "Salary Nov-2026 madeup.xlsx"); EXP = make_sheet(FILE)
# every row's rounded figures add up (so the test is about the page, not the made-up sheet)
for e in EXP: assert sum(e["earn"]) == e["net"] + e["pf"] + e["esi"] + e["gmc"] + e["tds"] + e["adv"], e["name"]

class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT

print("== 0. the TDS pay head and ledger, by name (node)")
NODE = r"""
import * as TP from "../app/src/lib/tallyPayroll.js";
import { pickLedger, payrollOne, payrollSettings } from "../server/_shared/dailyjournals.js";
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const [HEADS, LEDGERS] = JSON.parse(process.argv[1]);
const heads = Object.fromEntries(Object.entries(HEADS).map(([n, [t, s]]) => [n, { type: t, stat: s, it: "" }]));
const rows = [{ name: "A", earn: { Basic: 1000, "Special Allowance": 1, HRA: 1 }, tds: 100, pf: 50, esi: 10, ded: { GMC: 5, "Advance /OtherDeduction": 20 }, net: 815 }];
const plan = TP.payHeadPlan(rows, heads, { "earn:HRA": "House Rent Allowance", "earn:Basic": "Basic Salary" });
const b = booksOf(gstRows({ ym: "202611", filed: "", extraLedgers: LEDGERS, drop: ["Salary"] }));
const inp = { books: b, ledgers: Object.keys(b.under || {}), picks: {}, picksOut: {} };
const sheet = [{ name: "A", date: "2026-11-30", gross: 1000, tds: 100, profTax: 0, pf: 50, esi: 0, net: 850, otherDed: 0, ded: {}, surcharge: 0, cess: 0 }];
const b2 = booksOf(gstRows({ ym: "202611", filed: "", extraLedgers: Object.assign({}, LEDGERS, { "Staff Welfare Salary": "Indirect Expenses" }), drop: ["Salary"] }));
const inp2 = { books: b2, ledgers: Object.keys(b2.under || {}), picks: {}, picksOut: {}, today: "20261210" };
const co = { payrollMethod: { value: "journal" } }, waits = payrollOne("202611", sheet, Object.assign({}, inp2, { payroll: payrollSettings(co, []) }));
const pinned = payrollOne("202611", sheet, Object.assign({}, inp2, { payroll: payrollSettings(Object.assign({}, co, { payrollLedgers: { salaryExpense: "Basic Salary", junk: "x" } }), []) }));
process.stdout.write(JSON.stringify({ plan: plan.plan, missing: plan.missing, fitDed: TP.headsFor("ded:Advance /OtherDeduction", heads), fitTds: TP.headsFor("tds", heads).fit[0],
  old: TP.headsFor("ded:Advance /OtherDeduction", Object.fromEntries(Object.keys(heads).map((n) => [n, { type: "", stat: "", it: "" }])), { payable: "Salary Payable" }),
  oldTds: TP.headsFor("tds", Object.fromEntries(Object.keys(heads).map((n) => [n, { type: "", stat: "", it: "" }]))).fit,
  tds: pickLedger("tds", inp), pf: pickLedger("pf", inp), waits: waits && waits.finding.facts.title, waitsPicks: ((waits && waits.picks) || []).map((p) => p.facts.role),
  pinned: pinned && pinned.entry ? pinned.entry.voucher.lines : null }));
"""
N = json.loads(subprocess.run(["node", "--input-type=module", "-e", NODE, json.dumps([HEADS, LEDGERS])], cwd=HERE, capture_output=True, text=True, check=True).stdout)
ok(N["plan"].get("tds") == "TDS Payable U/S 192B" and N["plan"].get("pfEmp") == "PF Employee Contribution" and N["plan"].get("esiEmp") == "ESIC Employee Contribution" and N["plan"].get("ded:GMC") == "GMC",
   "TDS, PF, ESI and GMC on their pay heads by themselves (TDS Payable U/S 192B: no Income Tax type) (%s)" % N["plan"])
ok(N["missing"] == ["ded:Advance /OtherDeduction"], "only the deduction with no pay head of its name is asked (%s)" % N["missing"])
ok("Other Deduction" in N["fitDed"]["fit"] and "Salary Payable" not in N["fitDed"]["fit"] + N["fitDed"]["rest"] and "Basic Salary" not in N["fitDed"]["fit"] and N["fitTds"] == "TDS Payable U/S 192B",
   "a deduction's choices: Tally's deduction pay heads first, never a ledger with no pay type (%s)" % N["fitDed"]["fit"])
ok(len(N["old"]["fit"]) + len(N["old"]["rest"]) >= 15 and "Other Deduction" in N["old"]["fit"] + N["old"]["rest"] and "Salary Payable" not in N["old"]["fit"] + N["old"]["rest"] and "EPFO Payable" not in N["old"]["rest"] and N["oldTds"] == ["TDS Payable U/S 192B"],
   "pay heads read before bridge 2.4.4 (no types): still offered, TDS's first; never the payable ledgers (%d)" % (len(N["old"]["fit"]) + len(N["old"]["rest"])))
ok(N["tds"].get("ledger") == "TDS Payable U/S 192B" and N["pf"].get("ledger") == "EPFO Payable", "the journal's TDS on salary ledger: TDS Payable U/S 192B among the 194J/194C ledgers; PF payable: EPFO Payable (%s, %s)" % (N["tds"], N["pf"]))
ok("pick the salary expense ledger" in (N["waits"] or "") and N["waitsPicks"] == ["salaryExpense"] and N["pinned"] and any(l["ledger"] == "Basic Salary" and l.get("dr") for l in N["pinned"]),
   "two salary expense ledgers: asked; picked on the Payroll page (co.payrollLedgers): the night's builder uses it (%s)" % N["waits"])

READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
process.stdout.write(JSON.stringify(booksOf(gstRows({ ym: "202611", filed: "", extraLedgers: JSON.parse(process.argv[1]) }))));
"""
BOOKS = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS, json.dumps(LEDGERS)], cwd=HERE, capture_output=True, text=True, check=True).stdout)
# the client as the cloud has it: Tally Payroll set, Salary Payable, Basic and HRA picked, GMC's journal ledger, no settings saved
SEED = """async ([b, names, nopf, HEADS]) => { S.firm.firmName = "Sample & Co";
  const co = newCompany({name: "Sample Survey Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  co.payrollMethod = {value: "tally", by: "Made-up Person", at: "2026-12-09T10:00:00Z", from: "set"}; co.payrollPayable = "Salary Payable";
  co.payHeadPlan = {"earn:HRA": "House Rent Allowance", "earn:Basic": "Basic Salary"}; co.payrollDedLedgers = {"GMC": "GMC"}; co.payrollJournal = {}; co.payrollSettings = null;
  S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  b.cid = "c1"; b.salary = [];
  const heads = {}; Object.entries(HEADS).forEach(([n, [t, s]]) => heads[n] = {type: t, stat: s, it: ""});
  const al = [], vs = {};
  ["2026-09-30", "2026-10-31"].forEach((d, k) => { vs["pv" + k] = {alter: 1, day: d, type: "Payroll", no: String(k + 1)};
    names.forEach((n) => ["Basic Salary", "Special Allowance", "House Rent Allowance", "GMC", "TDS Payable U/S 192B", "ESIC Employee Contribution", "Other Deduction"].concat(nopf.includes(n) ? [] : ["PF Employee Contribution"]).forEach((h, i) => al.push({guid: "pv" + k, day: d, head: h, employee: n, amt: i < 3 ? -1000 : 100}))); });
  b.payroll = {book: "b1", at: "", employees: names.map((name, i) => ({guid: "e" + i, name, parent: "Primary", category: "Primary Cost Category", group: false, pan: "", joined: "", left: "", designation: "", gone: false})), heads, allocs: al, pays: [], vouchers: vs};
  S.books = b;
  window.__f = {posts: [], entry: null, toasts: []};
  const LED = Object.keys(b.under || {});
  Cloud.on = () => true;
  Cloud.api = async (path) => { path = String(path); const F = window.__f;
    if (path.startsWith("night_entries")) return F.entry ? [F.entry] : [];
    if (path.startsWith("rpc/")) { const fn = path.slice(4);
      if (fn === "entry_claim") F.entry = Object.assign({}, F.entry, {state: "approving", updated_at: new Date().toISOString()});
      if (fn === "entry_release") F.entry = Object.assign({}, F.entry, {state: "ready"});
      if (fn === "entry_approved") F.entry = Object.assign({}, F.entry, {state: "approved"});
      return fn === "save_book_items" ? {ok: true, items: []} : {ok: true}; }
    return []; };
  Cloud.fn = async () => ({ok: true, kind: "none", words: "Made-up cloud"});
  window.saveBooks = async () => ({ok: true});
  await window.loadRegisters();
  window.SheetAI.map = async () => ({ok: true, map: {}, earn: [], ded: []});
  TCloud.on = () => true; TCloud.has = () => true; TCloud.pane.devices = TCloud.pane.devices || [];
  TCloud.postThrough = () => ({version: "2.5.24", computer: "MADEUP-PC", user: "", id: "go-abc123", caps: ["payrollEmployees"]});
  CloudTally.call = async () => ({ok: true, via: "cloud", ledgers: LED.map((n) => ({name: n, group: ""}))});
  window.tallyVia = () => "bridge";
  Bridge.post = async (pl) => { const F = window.__f; F.posts.push(JSON.parse(JSON.stringify(pl))); await new Promise((r) => setTimeout(r, 150));
    return {ok: true, company: pl.company, results: (pl.vouchers || []).map((v, i) => ({id: v.id, ok: true, created: 1, vchId: String(101 + i), word: "In Tally (verified)"}))}; };
  const t0 = window.toast; window.toast = (m) => { window.__f.toasts.push(String(m)); try { t0 && t0(m); } catch (e) {} };
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return LED.length; }"""
GATE = "() => { window.postToProblem = () => ''; window.tallyPostSign = () => ({on: true}); window.canPostTally = () => true; return true; }"
ENTRY = """() => { const rs = S.books.salary.filter((r) => r.month === '202611'), R = (x) => Math.round(x * 100) / 100, sum = (k) => R(rs.reduce((s, r) => s + R(Number(r[k]) || 0), 0));
  window.__f.entry = {id: '00000000-0000-4000-8000-000000000911', client_id: 'c1', source: 'payroll', dedupe: 'payroll:202611', work_ref: '', state: 'ready', updated_at: new Date().toISOString(), why: 'Tally Payroll Nov 2026', reason: 'Tally Payroll', evidence: [], checks: [],
    voucher: {type: 'Payroll', kind: 'tallyPayroll', date: '20261130', no: '', party: 'Salary Payable', period: '202611', book: '', lines: [], n: rs.length, gross: sum('gross'), net: sum('net'),
      ded: {tds: sum('tds'), pt: sum('profTax'), pf: sum('pf'), esi: sum('esi'), other: sum('otherDed')}, narration: 'Salary for Nov 2026 as per the salary sheet (' + rs.length + ' employees)'}}; return rs.length; }"""
# the layout as the owner saved it on 09-Dec-2026 (the first group as the earnings)
MAP = {" Emp Code": "code", "Employee Name": "name", "Total Pay Days": "days", "Total Payable Amount": "net", "TDS": "tds", "PF Employee Cont": "pfEmp", "ESIC Employee Cont": "esiEmp", "Employer Cont PF": "pfEr", "Employer Cont ESIC": "esiEr",
  "Basic": "earn:Basic", "Special Allowance": "earn:Special allowance", "HRA": "earn:HRA", "GMC": "ded", "Advance /OtherDeduction": "ded"}
norm = lambda h: re.sub(r"[^a-z0-9%]+", "", str(h).lower())
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.locator(sel).count(): pg.evaluate("(s) => document.querySelector(s).scrollIntoView({block: 'start'})", sel); pg.evaluate("() => window.scrollBy(0, -100)")
    pg.wait_for_timeout(250); pg.screenshot(path=os.path.join(SHOTS, "lnt-%s.png" % name))
def txt(pg, sel="[data-payroll]"): return pg.inner_text(sel) if pg.locator(sel).count() else ""
def remount(pg): pg.click("[data-pick=journal]"); settle(pg, 250); pg.click("[data-pick=tally]"); settle(pg, 800)
DEAD = re.compile(r"TDS on salary|pick the ledger|Pick the ledger|choose the ledger|Daily Check picks", re.I)
try:
    with sync_playwright() as p:
        br = p.chromium.launch(); ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.24.exe", "version": "2.5.24", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        ok(pg.evaluate(SEED, [BOOKS, [e[0] for e in EMPS], NO_PF, HEADS]) > 0, "the made-up client as the cloud has it, its Tally payroll, the cloud and the bridge faked")
        pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        print("== 1. the sheet: worksheet, layout, the earned columns")
        pg.set_input_files("[data-sheet-in]", FILE); pg.wait_for_selector("#confirmBox [data-sheet-pick]", timeout=10000)
        ok("Sheet-01" in txt(pg, "#confirmBox") and "Sheet1" in txt(pg, "#confirmBox"), "a workbook of two sheets: which one is asked")
        pg.evaluate("() => { const r = Array.from(document.querySelectorAll('#confirmBox input[name=sheetPick]')).find((x) => x.parentElement.textContent.includes('Sheet-01')); r.checked = true; }")
        pg.click("#confirmBox button:has-text('Use this sheet')"); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg)
        for c in pg.evaluate("() => Array.from(document.querySelectorAll('[data-step=map] [data-col]')).map((e) => e.getAttribute('data-col'))"): pg.select_option("[data-step=map] [data-col='%s'] select" % c, "")
        for h, f in MAP.items(): pg.select_option("[data-step=map] [data-col='%s'] select" % norm(h), f)
        settle(pg, 200); shot(pg, "1-map", "[data-step=map]")
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg)
        ok(pg.locator("[data-keep][disabled]").count() == 1 and "Kiran Madeup" in txt(pg, "[data-step=read]"), "the first group read: the employee paid for 23 days does not add up, Keep is off")
        tw = txt(pg, "[data-twin]")
        ok("Basic (2), Special Allowance (2), HRA (2)" in tw and "Kiran Madeup does not add up" in tw and pg.locator("[data-twin-use]").count() == 1, "the page says why and offers the earned columns (%s)" % tw[:160])
        shot(pg, "2-twin", "[data-step=read]")
        ok("for every client that uses it" in tw, "the button says the layout is saved again for every client that uses it")
        pg.evaluate("() => { S.account.me.role = 'viewer'; render(); return true; }"); settle(pg, 300)
        ok(pg.locator("[data-twin-use]").count() == 0 and "Only the owner or staff" in txt(pg, "[data-twin-off]"), "a read-only member: told why, not a dead button")
        pg.evaluate("() => { S.account.me.role = 'owner'; render(); return true; }"); settle(pg, 300)
        pg.click("[data-twin-use]"); settle(pg, 500)
        ok("Adds up" in txt(pg, "[data-step=read]") and pg.locator("[data-keep]:not([disabled])").count() == 1, "the earned columns read: every employee adds up, Keep with the books open")
        pg.click("[data-keep]"); settle(pg, 900)
        print("== 2. settings (Tally Payroll): the one pick, a real dropdown")
        pg.evaluate(GATE); remount(pg)
        need = txt(pg, "[data-settings-need]")
        ok("Pick the Tally pay head for Advance /OtherDeduction" in need and pg.locator("[data-save-settings][disabled]").count() == 1, "Save settings off with its reason (%s)" % need)
        sel = "[data-pick-head='ded:Advance /OtherDeduction']"
        grp = pg.evaluate("(s) => Array.from(document.querySelectorAll(s + ' optgroup')).map((g) => [g.label, Array.from(g.children).map((o) => o.value)])", sel)
        ok(grp and grp[0][0] == "Deductions" and "Other Deduction" in grp[0][1] and "TDS Payable U/S 192B" in grp[0][1] and not any("Salary Payable" in g[1] for g in grp) and not any("Employer EPF @3.67%" in g[1] for g in [grp[0]]),
           "the dropdown: Tally's deduction pay heads first, no Salary Payable (%s)" % [g[0] for g in grp])
        ok(not DEAD.search(txt(pg, "[data-step=settings]")) and pg.locator("[data-journal-ledgers], [data-ded-ledgers]").count() == 0, "nothing asks for a journal ledger in Tally Payroll mode")
        shot(pg, "3-settings-pick", "[data-step=settings]")
        pg.select_option(sel, "Other Deduction"); settle(pg, 300)
        ok(pg.locator("[data-save-settings]:not([disabled])").count() == 1, "picked: Save settings open")
        pg.click("[data-save-settings]"); settle(pg, 300)
        ok(pg.locator("[data-settings-saved]").count() == 1, "Saved")
        used = txt(pg, "[data-more=heads-picked]")
        ok("TDS → TDS Payable U/S 192B" in used and "PF (employee) → PF Employee Contribution" in used and "GMC → GMC" in used, "the pay heads used, TDS among them, said (%s)" % used[:200])
        print("== 3. Approve and post to Tally")
        pg.evaluate(ENTRY); remount(pg)
        if pg.locator("[data-save-settings]:not([disabled])").count(): pg.click("[data-save-settings]"); settle(pg, 300)
        post = txt(pg, "[data-post=tally]")
        ok(pg.locator("[data-approve]:not([disabled])").count() == 1 and pg.locator("[data-need]").count() == 0, "Approve and post to Tally offered, nothing “Before posting” (%s)" % post[:200])
        gaps = pg.evaluate("() => Array.from(document.querySelectorAll('[data-emp-gap]')).map((e) => e.getAttribute('data-emp-gap'))")
        ok(sorted(gaps) == sorted(NO_PF), "PF never allocated in Tally: a warning for those two only, posting not held back (%s)" % gaps)
        shot(pg, "4-approve", "[data-post]")
        pg.click("[data-approve]"); pg.wait_for_function("() => window.__f.posts.length > 0", timeout=15000); settle(pg, 1500)
        ok("Posted to Tally" in txt(pg, "[data-post=tally]"), "posted (the bridge faked): Tally's answer shown")
        shot(pg, "5-posted", "[data-post]")
        vx = [v["xml"] for pl in pg.evaluate("() => window.__f.posts") for v in (pl.get("vouchers") or [])]
        ok(len(vx) == 1, "one voucher (%d)" % len(vx))
        x = vx[0] if vx else ""
        emps = dict(re.findall(r"<EMPLOYEENAME>(.*?)</EMPLOYEENAME>\n<AMOUNT>(.*?)</AMOUNT>", x))
        ok(sorted(emps) == sorted(e[0] for e in EMPS) and all(Decimal(emps[e["name"]]) == -e["net"] for e in EXP), "every employee, each at minus the sheet's Total Payable")
        per = {}
        for blk in re.findall(r"<EMPLOYEEENTRIES.LIST>.*?</EMPLOYEEENTRIES.LIST>", x, re.S):
            n = re.search(r"<EMPLOYEENAME>(.*?)</EMPLOYEENAME>", blk).group(1)
            per[n] = {h: (s, Decimal(a)) for h, s, a in re.findall(r"<PAYHEADNAME>(.*?)</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>(Yes|No)</ISDEEMEDPOSITIVE>\n<AMOUNT>(.*?)</AMOUNT>", blk)}
        good = True
        for e in EXP:
            h = per.get(e["name"], {}); want = {"Basic Salary": -e["earn"][0], "Special Allowance": -e["earn"][1], "House Rent Allowance": -e["earn"][2], "PF Employee Contribution": e["pf"], "ESIC Employee Contribution": e["esi"],
              "GMC": e["gmc"], "TDS Payable U/S 192B": e["tds"], "Other Deduction": e["adv"]}
            want = {k: v for k, v in want.items() if v}
            if {k: v[1] for k, v in h.items()} != want: good = False; print("    ", e["name"], {k: str(v[1]) for k, v in h.items()}, {k: str(v) for k, v in want.items()})
        ok(good, "each employee's pay heads as the sheet: earnings (Basic (2)...), TDS on TDS Payable U/S 192B, PF on PF Employee Contribution, ESIC, GMC, the advance on Other Deduction")
        led = re.findall(r"<LEDGERNAME>(.*?)</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<AMOUNT>(.*?)</AMOUNT>", x)
        ok(led == [("Salary Payable", str(sum(e["net"] for e in EXP)))], "the net to Salary Payable, the sheet's Total Payable (%s)" % led)
        ok("Employer" not in x and "ADMIN" not in x and "EDIL" not in x, "no employer's PF or ESI in the voucher")
        print("== 4. Post as a journal this month: ledgers asked with dropdowns, a balanced journal")
        # a second plain ledger named like salary expense (with Salary), so the journal's salary expense is truly asked
        pg.evaluate("() => { window.__f.entry = null; window.__f.posts = []; return true; }"); remount(pg)
        pg.click("[data-journal-once]"); settle(pg, 900)
        js = txt(pg, "[data-step=settings]")
        has = pg.evaluate("() => Array.from(document.querySelectorAll('[data-pick-ledger], [data-ded-ledger]')).map((s) => [s.getAttribute('data-pick-ledger') || s.getAttribute('data-ded-ledger'), s.options.length])")
        names = [h[0] for h in has]
        ok("salaryExpense" in names and pg.locator("[data-journal-ledgers] [data-pick-ledger=salaryExpense]").count() == 1, "the salary expense is a real pick (Basic Salary is a Tally pay head, Salary not certain alone): asked in step 3 (%s)" % names)
        outs = pg.evaluate("() => Array.from(document.querySelectorAll('[data-pick-ledger=salaryExpense] option[data-outside]')).map((o) => o.textContent)")
        ok(any(o.startswith("Use “Salary Payable” anyway (under ") for o in outs), "a ledger outside the expense groups offered as “Use … anyway (under …)” (%s)" % outs[:2])
        pg.select_option("[data-pick-ledger=salaryExpense]", "Salary Payable"); settle(pg, 300)
        cl = txt(pg, "[data-journal-clash]")
        ok("is picked for both salary expense and salary payable" in cl and pg.evaluate("() => !(CO().payrollLedgers || {}).salaryExpense"), "the salary payable ledger picked as the salary expense too: refused, said plainly (%s)" % cl)
        pg.select_option("[data-ded-ledger='Advance /OtherDeduction']", "Salary Payable"); settle(pg, 300)
        cl = txt(pg, "[data-journal-clash]")
        ok("can’t go to “Salary Payable”" in cl and pg.evaluate("() => !(CO().payrollDedLedgers || {})['Advance /OtherDeduction']"), "a deduction to the salary payable ledger: refused (%s)" % cl)
        ok("Advance /OtherDeduction" in names and all(n >= 10 for _, n in has), "the deduction's ledger asked with a dropdown of ledgers (%s)" % has)
        ok("TDS on salary" not in js or "Ledgers used" in js, "TDS on salary not asked: TDS Payable U/S 192B found by its section")
        shot(pg, "6-journal-pick", "[data-step=settings]")
        for s, v in [("[data-ded-ledger='Advance /OtherDeduction']", "Other Deduction")] + [("[data-pick-ledger='%s']" % r, {"salaryExpense": "Salary", "pf": "EPFO Payable", "tds": "TDS Payable U/S 192B", "salaryPayable": "Salary Payable", "esi": "ESIC Employee Contribution"}[r]) for r in names if r in ("salaryExpense", "pf", "tds", "salaryPayable", "esi") and pg.locator("[data-journal-ledgers] [data-pick-ledger='%s']" % r).count()]:
            pg.select_option(s, v); settle(pg, 300)
        if pg.locator("[data-save-settings]:not([disabled])").count(): pg.click("[data-save-settings]"); settle(pg, 300)
        jl = pg.evaluate("() => Array.from(document.querySelectorAll('[data-post=journal] .pr-drcr tbody tr')).map((r) => Array.from(r.children).map((c) => c.textContent))")
        rup = lambda s: Decimal(re.sub(r"[^\d.]", "", s) or "0")
        dr, cr = sum(rup(r[1]) for r in jl), sum(rup(r[2]) for r in jl)
        ok(jl and dr == cr and dr == sum(sum(e["earn"]) for e in EXP), "a balanced journal for the gross (Dr %s, Cr %s)" % (dr, cr))
        ok(any(r[0] == "TDS Payable U/S 192B" and rup(r[2]) == sum(e["tds"] for e in EXP) for r in jl) and any(r[0] == "Other Deduction" for r in jl) and any(r[0] == "Salary Payable" for r in jl), "TDS to TDS Payable U/S 192B, the advance to its ledger, the net to Salary Payable (%s)" % [r[0] for r in jl])
        ok(pg.locator("[data-settings-saved]").count() == 1, "the journal's settings saved")
        shot(pg, "7-journal", "[data-post]")
        br.close()
except Exception as e:
    import traceback; traceback.print_exc(); fails.append("crash: %s" % e)
ok(not errors, "no page errors (%s)" % errors[:2])
srv.shutdown()
print("\n%s: %d failure(s)" % ("FAIL" if fails else "PASS", len(fails)))
sys.exit(1 if fails else 0)
