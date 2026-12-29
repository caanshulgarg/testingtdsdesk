"""python3 tests/run_payroll_flow.py - next-fix-payroll-flow (the owner, 09-Dec-2026: "make this very simple... every step should
have clear submit button.. and also check the problem area"), in the built app (app/dist-test), on made-up books and the
made-up sheet A (tests/payroll_sheets.mjs); FinCom's cloud, the bridge and Tally faked:
  0. the words (node, app/src/lib/payrollPost.js): Tally's "created 0 of 1, exceptions 1: Cost Centre 'X' does not exist!"
     is "Tally refused it", never "reply incomplete": an employee Tally's payroll lacks -> "Employee “X” is not in Tally's
     payroll. In Tally create the employee (…)"; one it has, with a pay head never set up for them -> the pay-head words
     (PF); other exception text: Tally's own words; no exception text: no refusal (the "incomplete" case stays)
  1. one path, a primary button a step: 1 Upload sheet (Salary sheet), 2 Check (Keep with the books), 3 Settings (Save
     settings: off with its reason until the pay head is picked, then "Saved", kept on the client), 4 Post (Approve and
     post to Tally); the step bar's step marked; never two primary buttons on screen
  2. the pre-check: an employee on the sheet Tally's payroll lacks: listed with the fix, Approve off with its reason;
     "Create this employee in Tally" off with its reason when the bridge does not take it; with a bridge that does: the
     COSTCENTRE master sent (name, parent, category, FORPAYROLL only), "Created 1 employee in Tally", Approve back;
     refused by Tally: the name and Tally's reason
  3. a pay head never set up for an employee Tally has (PF): a warning, Approve NOT held back
  4. Tally's employees not read: "Employees not checked yet", Approve not held back
  5. the bridge: not heard yet -> "Checking which computer will post…", no update asked; known 2.5.17 -> the install line
     naming 2.5.17 and 2.5.18; known 2.5.24 -> nothing said, Approve offered
  6. Approve, Tally refusing a cost centre of an employee it has: "Tally refused it", Tally's own words (no pay head it did not name), not "incomplete"
Screenshots (1440x900, deviceScaleFactor 2) into SHOTS (default: none) as payflow-*.png. FLOW_PORT (8481)."""
import os, sys, json, subprocess, threading, functools, http.server, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("FLOW_PORT") or 8481)
SHOTS = os.environ.get("SHOTS", "")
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

print("== 0. Tally's refusal in plain words (payrollPost.js)")
WORDS = r"""
import * as T from "../app/src/lib/payrollPost.js";
const R = (n) => "Tally's reply: created 0 of 1, exceptions 1: Cost Centre '" + n + "' does not exist!";
const pay = { employees: [{ name: "Rohan Madeup" }, { name: "Asha Verma" }], heads: { "PF Employee 12%": { type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)" } },
  allocs: [{ employee: "Rohan Madeup", head: "Basic Pay" }, { employee: "Asha Verma", head: "Basic Pay" }, { employee: "Asha Verma", head: "PF Employee 12%" }] };
const emps = [{ name: "Rohan Madeup", heads: [{ head: "Basic Pay", amount: -25000 }, { head: "PF Employee 12%", amount: 3000 }] }];
const out = {
  missing: T.refusalWords(R("Zed Madeup"), null, { pay, employees: emps.concat([{ name: "Zed Madeup", heads: [{ head: "Basic Pay", amount: -20000 }] }]) }),
  // 04202ce2c: a name Tally gave that was not in the voucher sent is about how Tally has it set up, never "create it"
  outside: T.refusalWords(R("Zed Madeup"), null, { pay, employees: emps }),
  noctx: T.refusalWords(R("Zed Madeup")),
  gap: T.refusalWords(R("Rohan Madeup"), null, { pay, employees: emps }),
  other: T.refusalWords("Tally's reply: created 0 of 1, exceptions 1: Voucher Type 'Pay Slip' does not exist!"),
  none: T.refusalWords("Tally's reply: created 0 of 1"),
  created: T.refusalWords("Tally's reply: created 1 of 1"),
  noreason: T.refusalWords("Tally's reply: created 0 of 1, exceptions 1"),
  why: T.plainPayrollWhy(R("Zed Madeup"), () => "INCOMPLETE", { pay }),
  part: T.partWords({ ok: false, state: "failed", msg: "Tally's reply was incomplete: it said it took the entry, but FinCom could not find it in Tally", said: R("Zed Madeup"), part: 1, parts: 1 }, { pay }),
  check: T.employeesCheck([{ name: "rohan  MADEUP." }, { name: "Zed Madeup" }], pay),
  unknown: T.employeesCheck([{ name: "Zed Madeup" }], { employees: [] }),
  xml: (await import("../app/src/lib/tallyPayroll.js")).employeeMasterXml("Zed & Co Madeup", { parent: "Staff", category: "Primary Cost Category" }),
  // (review 1) a straight apostrophe inside the name
  dsouza: T.refusedCentres(R("Ravi D'Souza Madeup")),
  dsouzaWords: T.refusalWords(R("Ravi D'Souza Madeup"), null, { pay }),
  // (review 3) errors as well as exceptions; never with altered or created above nought
  errors: T.refusalWords("Tally's reply: created 0 of 1, errors 1: Ledger 'Rent Madeup' does not exist!"),
  altered: T.refusalWords("Tally's reply: created 0 of 2, altered 1, exceptions 1: Cost Centre 'Zed Madeup' does not exist!"),
  createdSome: T.refusalWords("Tally's reply: created 1 of 2, exceptions 1: Cost Centre 'Zed Madeup' does not exist!"),
  alteredX: T.refusalWords("Tally's reply", { created: 0, altered: 1, exceptions: 1 }),
};
// (review 4, 5, 7) the create path with the bridge, the books and Tally faked
const posts = [], A = { postGate: () => ({ ok: true }), postCompany: () => "Made-up Co" };
let answer = "exists", reread = ["Rohan Madeup"];
const g = { Bridge: { st: { version: "2.5.30", state: "ok", caps: ["payrollEmployees"] }, cfg: () => ({}),
    post: async (pl) => { posts.push(pl); return { ok: true, results: pl.masters.map((m) => answer === "held" ? { id: m.id, ok: false, held: true, message: "Waiting for the Tally computer" }
      : { id: m.id, ok: false, created: 0, exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Cost Centre '" + (m.xml.match(/NAME="([^"]*)"/) || [])[1] + "' already exists!" }) }; } },
  S: { books: { payroll: { book: "b1", employees: [{ name: "Rohan Madeup" }] } } },
  Payroll: { into: async (x) => { x.payroll = { book: "b1", employees: reread.map((name) => ({ name })) }; } } };
const co = { id: "c1" };
out.dedupe = await T.createEmployees(co, ["Zed Madeup", "zed  MADEUP.", "Rohan Madeup"], { g, A, home: { parent: "", category: "Primary Cost Category" } });
out.dedupePosts = posts.length ? posts[0].masters.length : 0;
reread = ["Rohan Madeup", "Zed Madeup"]; out.existsEmp = await T.createEmployees(co, ["Zed Madeup"], { g, A, home: {} });
answer = "held"; reread = ["Rohan Madeup"]; const n0 = posts.length;
out.held1 = await T.createEmployees(co, ["Held Madeup"], { g, A, home: {} });
out.held2 = await T.createEmployees(co, ["Held Madeup"], { g, A, home: {} });
out.heldPosts = posts.length - n0;
T.flight.what = "create"; out.approveBusy = await T.approveTallyPayroll({}, {}); T.flight.what = "approve";
out.createBusy = await T.createEmployees(co, ["Zed Madeup"], { g, A, home: {} }); T.flight.what = "";
out.noVersion = T.bridgeState({ id: "c1" }, { TCloud: { on: () => true, has: () => true, postThrough: () => ({ version: "", id: "go-abc", computer: "MADEUP-PC" }), pane: { devices: [] } } });
out.noVersionLocal = T.bridgeState({ id: "c1" }, { Bridge: { st: { version: "", state: "ok" }, cfg: () => ({}) } });
out.notHeard = T.bridgeState({ id: "c1" }, { Bridge: { st: { version: "", state: "off" }, cfg: () => ({}) } });
process.stdout.write(JSON.stringify(out));
"""
W = json.loads(subprocess.run(["node", "--input-type=module", "-e", WORDS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
ok(W["missing"].startswith("Tally refused it. Employee “Zed Madeup” is not in Tally's payroll. In Tally create the employee (Gateway of Tally › Create › Payroll Masters: Employee), then press Post again.") and "incomplete" not in W["missing"],
   "a cost centre Tally's payroll lacks: “Employee … is not in Tally's payroll”, never “reply incomplete” (%s)" % W["missing"][:90])
ok(W["outside"].startswith("Tally refused it. Tally said: Cost Centre 'Zed Madeup' does not exist. “Zed Madeup” was not in the voucher FinCom sent") and "leaving them out again does not help" in W["outside"] and "create the employee" not in W["outside"] and "incomplete" not in W["outside"],
   "a name Tally gave that was not in the voucher sent: said so, never “create the employee” (04202ce2c) (%s)" % W["outside"][:90])
ok(W["noctx"].startswith("Tally refused it.") and "incomplete" not in W["noctx"], "without FinCom's read of the employees: still Tally refused (%s)" % W["noctx"][:80])
# (next-fix-payroll-xml) Tally's "Cost Centre 'X' does not exist!" for an employee Tally HAS names no pay head: Tally's words, never "PF"
ok(W["gap"].startswith("Tally refused it. Tally said: Cost Centre 'Rohan Madeup' does not exist.") and "PF" not in W["gap"] and "not in Tally's payroll" not in W["gap"] and "as an employee in Tally’s payroll" in W["gap"], "an employee Tally HAS: Tally's own words, no pay head claimed (%s)" % W["gap"][:160])
ok(W["noreason"] == "Tally refused it: it created nothing (exceptions 1) and gave no reason.", "created 0 of 1, exceptions 1 with no reason: a refusal, said so (%s)" % W["noreason"])
ok(W["other"] == "Tally refused it: Voucher Type 'Pay Slip' does not exist!", "other exception text: Tally's own words (%s)" % W["other"])
ok(W["none"] == "" and W["created"] == "", "no exception text: not called a refusal (the genuinely unknown case keeps its words)")
ok(W["why"].startswith("Tally refused it.") and W["part"].startswith("Tally refused it.") and "incomplete" not in W["part"], "the part's words (proof) from what Tally said, also for a part saved with the old words")
ok(W["check"] == {"known": True, "missing": ["Zed Madeup"]} and W["unknown"] == {"known": False, "missing": []}, "the pre-check: names compared without case, spaces or punctuation; unknown list: nothing held")
ok(W["dsouza"] == ["Ravi D'Souza Madeup"] and "“Ravi D'Souza Madeup”" in W["dsouzaWords"] and "“Souza" not in W["dsouzaWords"], "a name with an apostrophe (D'Souza) caught whole (%s)" % W["dsouza"])
ok(W["errors"] == "Tally refused it: Ledger 'Rent Madeup' does not exist!", "“errors 1:” is a refusal too (%s)" % W["errors"])
ok(W["altered"] == "" and W["createdSome"] == "" and W["alteredX"] == "", "altered or created above nought: never called a refusal")
ok(W["dedupePosts"] == 2 and "Zed Madeup" in json.dumps(W["dedupe"]), "the same employee twice (case, spaces, punctuation): one master (%d sent)" % W["dedupePosts"])
ok(W["dedupe"]["created"] == [] and "not as a payroll employee" in W["dedupe"]["words"] and "Already in Tally’s payroll: Rohan Madeup" in W["dedupe"]["words"], "“already exists” is not counted created: decided by Tally's employees read again (%s)" % W["dedupe"]["words"])
ok(W["existsEmp"]["created"] == [] and W["existsEmp"]["there"] == ["Zed Madeup"] and "Already in Tally’s payroll: Zed Madeup" in W["existsEmp"]["words"] and "Created" not in W["existsEmp"]["words"], "already exists and is an employee now: said so, not “Created”")
ok("Sent to Tally, waiting for the posting computer: Held Madeup" in W["held1"]["words"] and "waiting for the posting computer" in W["held2"]["words"] and W["heldPosts"] == 1, "held by the queue: “Sent to Tally, waiting for the posting computer”; a second press sends nothing (%d sent)" % W["heldPosts"])
ok(W["approveBusy"].get("busy") and "Creating employees" in W["approveBusy"]["why"] and "Posting to Tally now" in W["createBusy"]["words"], "one in flight: Approve waits while employees are created, Create while posting")
ok(W["noVersion"]["state"] == "old" and "an older bridge" in W["noVersion"]["words"] and W["noVersionLocal"]["state"] == "old" and W["notHeard"]["state"] == "unknown", "a bridge that is there with no version: old (“an older bridge”), never left on Checking; none answering: unknown")
x = W["xml"].get("xml", "")
ok(x.startswith('<COSTCENTRE NAME="Zed &amp; Co Madeup" ACTION="Create">') and "<PARENT>Staff</PARENT>" in x and "<CATEGORY>Primary Cost Category</CATEGORY>" in x and "<FORPAYROLL>Yes</FORPAYROLL>" in x and "PAN" not in x and "BANK" not in x and x.count("<") == 12,
   "the employee master: a COSTCENTRE with its name, parent, category and FORPAYROLL only")

JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
import * as SH from "./payroll_sheets.mjs";
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions", "PF Payable": "Duties & Taxes", "ESI Payable": "Duties & Taxes" };
const b = booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: PL }));
process.stdout.write(JSON.stringify({ books: b, sheets: { A: SH.A }, ai: SH.AI_ANSWERS }));
"""
DATA = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
tmp = tempfile.mkdtemp(prefix="payroll-flow-"); FILE = os.path.join(tmp, "salary-oct.csv"); open(FILE, "w").write(DATA["sheets"]["A"])
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the made-up company, its Tally payroll (Ravi's history has no PF; Asha's and Sunil's have every head), FinCom's cloud,
# the posting bridge (version and what it takes set by the test) and Tally's answers faked
SEED = """([data]) => { S.firm.firmName = "Sample & Co";
  const co = newCompany({name: "Sample Traders Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  const b = data.books; b.cid = "c1"; b.salary = [];
  const H = ["Basic Pay", "HRA", "Special Allowance", "Income Tax", "Professional Tax", "PF Employee 12%", "ESI Employee"], al = [];
  const hist = (n, hs) => hs.forEach((h, i) => al.push({guid: "pv1", day: "2026-09-30", head: h, employee: n, amt: i < 3 ? -1000 : 100}));
  hist("Rohan Madeup", ["Basic Pay", "HRA", "Special Allowance", "Income Tax", "Professional Tax"]); hist("Asha Verma", H); hist("Mehta, Sunil", H);
  b.payroll = {book: "b1", at: "", employees: ["Rohan Madeup", "Asha Verma", "Mehta, Sunil"].map((name, i) => ({guid: "e" + i, name, parent: "Staff", category: "Primary Cost Category", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
    heads: {"Basic Pay": {type: "Earnings for Employees", stat: "", it: ""}, "HRA": {type: "Earnings for Employees", stat: "", it: ""}, "Special Allowance": {type: "Earnings for Employees", stat: "", it: ""},
      "Income Tax": {type: "Deductions from Employees", stat: "Income Tax", it: ""}, "Professional Tax": {type: "Deductions from Employees", stat: "Professional Tax", it: ""},
      "PF Employee 12%": {type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)", it: ""}, "ESI Employee": {type: "Employees' Statutory Deductions", stat: "Employee State Insurance", it: ""}},
    allocs: al, pays: [], vouchers: {pv1: {alter: 1, day: "2026-09-30", type: "Payroll", no: "1"}}};
  S.books = b;
  window.__f = {posts: [], rpc: [], entry: null, toasts: [], co: null, bridge: {version: "2.5.30", caps: []}, masterAnswer: "ok", voucherAnswer: "ok"};
  const LED = Object.keys(b.under || {});
  Cloud.on = () => true;
  Cloud.api = async (path) => { path = String(path); const F = window.__f;
    if (path.startsWith("night_entries")) return F.entry ? [F.entry] : [];
    if (path.startsWith("rpc/")) { const fn = path.slice(4); F.rpc.push(fn);
      if (fn === "entry_claim") F.entry = Object.assign({}, F.entry, {state: "approving", updated_at: new Date().toISOString()});
      if (fn === "entry_release") F.entry = Object.assign({}, F.entry, {state: "ready"});
      if (fn === "entry_approved") F.entry = Object.assign({}, F.entry, {state: "approved"});
      return fn === "save_book_items" ? {ok: true, items: []} : {ok: true}; }
    return []; };
  window.saveBooks = async () => ({ok: true});
  const sc = Store.saveCompany; Store.saveCompany = (c) => { window.__f.co = JSON.parse(JSON.stringify({payrollLines: c.payrollLines || null, payrollMethod: c.payrollMethod || null, payHeadPlan: c.payHeadPlan || {}, payrollPayable: c.payrollPayable || ""})); try { sc.call(Store, c); } catch (e) {} };
  window.loadRegisters = async () => {};
  const ans = data.ai;
  window.SheetAI = {map: async (req) => { const k = Object.keys(ans).find((x) => (ans[x].map.name && req.head.includes(ans[x].map.name)) && Object.values(ans[x].map).every((c) => req.head.includes(c)) && (ans[x].earn || []).every((c) => req.head.includes(c)) && req.head.length === new Set(req.head).size);
    return Object.assign({ok: true}, ans[k] || {map: {}}); }};
  TCloud.on = () => true; TCloud.has = () => true; TCloud.pane.devices = TCloud.pane.devices || [];
  TCloud.postThrough = () => window.__f.bridge ? {version: window.__f.bridge.version, computer: "MADEUP-PC", user: "", id: "go-abc123", caps: window.__f.bridge.caps} : null;
  CloudTally.call = async () => ({ok: true, via: "cloud", ledgers: LED.map((n) => ({name: n, group: ""}))});
  window.tallyVia = () => "bridge";
  Bridge.post = async (pl) => { const F = window.__f; F.posts.push(JSON.parse(JSON.stringify(pl))); await new Promise((r) => setTimeout(r, 200));
    const ms = (pl.masters || []).map((m) => F.masterAnswer === "ok" ? {id: m.id, ok: true, created: 1, word: "Created in Tally"} : F.masterAnswer === "held" ? {id: m.id, ok: false, held: true, message: "Waiting for the Tally computer"} : {id: m.id, ok: false, created: 0, exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Category 'Made-up Branch' does not exist!"});
    const vs = (pl.vouchers || []).map((v) => F.voucherAnswer === "ok" ? {id: v.id, ok: true, created: 1, vchId: "101", word: "In Tally (verified)"}
      : {id: v.id, ok: false, state: "unknown", created: 0, exceptions: 1, reason: F.voucherAnswer, message: F.voucherAnswer});
    return {ok: true, company: pl.company, results: ms.concat(vs)}; };
  const t0 = window.toast; window.toast = (m) => { window.__f.toasts.push(String(m)); try { t0 && t0(m); } catch (e) {} };
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return LED.length; }"""
GATE = "() => { window.postToProblem = () => ''; window.tallyPostSign = () => ({on: true}); window.canPostTally = () => true; return true; }"
ENTRY = """() => { const rs = S.books.salary.filter((r) => r.month === '202610'), R = (x) => Math.round(x * 100) / 100, sum = (k) => R(rs.reduce((s, r) => s + R(Number(r[k]) || 0), 0));
  window.__f.entry = {id: '00000000-0000-4000-8000-000000000901', client_id: 'c1', source: 'payroll', dedupe: 'payroll:202610', work_ref: '', state: 'ready', updated_at: new Date().toISOString(), why: 'Tally Payroll Oct 2026', reason: 'Tally Payroll', evidence: [], checks: [],
    voucher: {type: 'Payroll', kind: 'tallyPayroll', date: '20261031', no: '', party: 'Salary Payable', period: '202610', book: '', lines: [], n: rs.length, gross: sum('gross'), net: sum('net'),
      ded: {tds: sum('tds'), pt: sum('profTax'), pf: sum('pf'), esi: sum('esi'), other: sum('otherDed')}, narration: 'Salary for Oct 2026 as per the salary sheet (' + rs.length + ' employees)'}}; return true; }"""
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.locator(sel).count(): pg.evaluate("(s) => document.querySelector(s).scrollIntoView({block: 'start'})", sel); pg.evaluate("() => window.scrollBy(0, -120)")
    pg.wait_for_timeout(250); pg.screenshot(path=os.path.join(SHOTS, "payflow-%s.png" % name))
def step(pg): return pg.get_attribute("[data-pr-steps]", "data-pr-now-step")
def prims(pg): return pg.evaluate("() => Array.from(document.querySelectorAll('[data-payroll] .btn.primary')).filter((b) => b.offsetParent).map((b) => (b.getAttribute('data-save-match') != null ? 'save-match' : b.getAttribute('data-keep') != null ? 'keep' : b.getAttribute('data-approve') != null ? 'approve' : b.getAttribute('data-make-now') != null ? 'make-now' : b.getAttribute('data-save-rule') != null ? 'save-rule' : b.textContent.trim()))")
def remount(pg):
    # the month opened again (another month, then this one): the post step read afresh
    pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 250); pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 900)
def txt(pg, sel): return pg.inner_text(sel) if pg.locator(sel).count() else ""
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.30.exe", "version": "2.5.30", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        ok(pg.evaluate(SEED, [DATA]) > 0, "the made-up company, its Tally payroll, the cloud and the bridge faked"); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        print("== 1. one path (1 Salary sheet, 2 Match to Tally, 3 Post), one primary button a step")
        ok(step(pg) == "1" and prims(pg) == [] and "1 · Salary sheet" in pg.locator("[data-pr-step='1']").inner_text() and pg.locator("[data-sheet-in]").count() == 1, "step 1 Salary sheet: three equal ways in, none primary (%s)" % prims(pg))
        shot(pg, "1-upload")
        pg.set_input_files("[data-sheet-in]", FILE); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 300)
        ok(step(pg) == "1" and prims(pg) == ["save-rule"], "the columns: Save this layout the one primary (%s)" % prims(pg))
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg)
        ok(step(pg) == "1" and prims(pg) == ["keep"], "still step 1: Keep with the books the one primary (%s)" % prims(pg))
        shot(pg, "2-check", "[data-step=read]")
        pg.click("[data-keep]"); settle(pg, 500)
        ok(step(pg) == "2" and pg.locator("[data-step-done='1']").count() == 1, "kept: step 1 folded, step 2 Match to Tally (%s)" % step(pg))
        ok(pg.locator("[data-save-match]").is_disabled() and "Pick the Tally ledger for Basic" in txt(pg, "[data-match-why]") and prims(pg) == [], "Save matching off until Basic's pay head is picked, saying so (%s)" % txt(pg, "[data-match-why]"))
        # (review 2) a journal takes the same table: Post as Journal changes no line
        before = pg.evaluate("() => Array.from(document.querySelectorAll('[data-line-pick]')).map((s) => s.value)")
        pg.click("[data-post-as=journal]"); settle(pg, 300)
        ok(pg.evaluate("() => Array.from(document.querySelectorAll('[data-line-pick]')).map((s) => s.value)") == before, "Post as Journal: the same lines")
        pg.click("[data-post-as=tally]"); settle(pg, 300)
        # (review 6) a member who may not save: the reason shown
        pg.evaluate("() => { S.account.me.role = 'viewer'; render(); return true; }"); settle(pg, 500)
        ok(pg.locator("[data-save-match]").is_disabled() and "Only the owner or staff can save the matching" in txt(pg, "[data-match-why]"), "may not save: Save matching off, saying why")
        pg.evaluate("() => { S.account.me.role = 'owner'; render(); return true; }"); settle(pg, 500)
        pg.select_option("[data-line-pick='earn:Basic']", "Basic Pay"); settle(pg, 300)
        ok(pg.input_value("[data-line-pick=net]") == "Salary Payable" and not pg.locator("[data-save-match]").is_disabled() and pg.locator("[data-match-unsaved]").count() == 1 and prims(pg) == ["save-match"], "picked: Save matching on, “Not saved yet”, the one primary")
        shot(pg, "3-settings", "[data-step=match]")
        pg.click("[data-save-match]"); settle(pg, 400)
        co = pg.evaluate("() => window.__f.co")
        ok(co["payrollLines"] and co["payrollLines"].get("earn:Basic") == "Basic Pay" and co["payrollLines"].get("net") == "Salary Payable" and co["payrollMethod"]["value"] == "tally", "Save matching: kept on the client with the picks and the method")
        ok(step(pg) == "3" and pg.locator("[data-step-done='2']").count() == 1, "saved: step 2 folded, the path moves to step 3 Post (%s)" % step(pg))
        pg.evaluate(ENTRY); remount(pg); pg.evaluate(GATE)
        try: pg.wait_for_selector("[data-approve]", timeout=10000)
        except Exception: print("   (post card: %s)" % txt(pg, "[data-post=tally]")[:600])
        ok(step(pg) == "3" and prims(pg) == ["approve"], "step 3 Post: the one button the one primary (%s)" % prims(pg))
        print("== 3. a pay head never set up for an employee Tally has: no question before sending (next-payroll-easy)")
        ok(pg.locator("[data-fix-title]").count() == 0 and pg.locator("[data-create-emps]").count() == 0 and not pg.locator("[data-approve]").is_disabled(),
           "Ravi's PF never set up in Tally: no pre-send question, nothing offered to create, posting not held back")
        shot(pg, "4-post", "[data-post=tally]")
        print("== 6. Post; Tally refuses a cost centre of an employee it has")
        # (next-payroll-easy) Tally refuses the voucher for Rohan: the others posted in the same press, Rohan listed with
        # Tally's own words, the fix and his own Post now
        pg.evaluate("""() => { const b0 = Bridge.post; window.__b0 = b0; Bridge.post = async (pl) => { const F = window.__f; F.voucherAnswer = (pl.vouchers || []).some((v) => v.xml.includes('<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>')) ? "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Rohan Madeup' does not exist!" : 'ok';
          const r = await b0(pl); (r.results || []).forEach((x) => { if (!x.ok) x.refusedByTally = true; }); return r; }; return true; }""")
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_timeout(300)
        pg.wait_for_function("() => { const r = document.querySelector('[data-run]'); return !document.querySelector('[data-busy]') && (!r || r.getAttribute('data-run') !== 'going'); }", timeout=40000); settle(pg, 600)
        pr = txt(pg, "[data-wait-emp='Rohan Madeup'] [data-wait-said]")
        ok("Cost Centre 'Rohan Madeup' does not exist!" == pr and "PF" not in pr and "incomplete" not in pr and pg.locator("[data-create-emps]").count() == 0 and pg.locator("[data-post-one='Rohan Madeup']").count() == 1,
           "Tally's refusal: Rohan listed with Tally's own words, never “reply incomplete” or a pay head Tally did not name, his own Post now (%s)" % pr[:200])
        ok("Alter › Payroll Masters › Employee › Rohan Madeup" in txt(pg, "[data-wait-emp='Rohan Madeup'] [data-wait-fix]"), "the one-line fix for an employee Tally has")
        pg.evaluate("() => { Bridge.post = window.__b0; const F = window.__f; F.items = {}; if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; } return true; }")
        print("== 2. an employee Tally's payroll lacks")
        # (review 6) the reason for one employee: "Create this employee in Tally"
        pg.evaluate("() => { window.__f.voucherAnswer = 'ok'; window.__f.entry = Object.assign({}, window.__f.entry, {state: 'ready'}); S.books.payroll.employees = S.books.payroll.employees.filter((e) => e.name !== 'Mehta, Sunil'); return true; }")
        remount(pg)
        em = txt(pg, "[data-emp-missing]")
        ok("Employee “Mehta, Sunil” is not in Tally's payroll. In Tally create the employee (Gateway of Tally › Create › Payroll Masters: Employee)" in em, "listed with the plain fix (%s)" % em[:120])
        ok(pg.locator("[data-approve]").is_disabled() and "not in Tally’s payroll" in txt(pg, "[data-approve-why]"), "Approve off, saying why (%s)" % txt(pg, "[data-approve-why]"))
        ok(pg.locator("[data-create-emps]").is_disabled() and "cannot create employees" in txt(pg, "[data-create-off]"), "a bridge that does not take it: Create off, said why")
        pg.evaluate("() => { window.__f.bridge = {version: '2.5.30', caps: ['payrollEmployees']}; window.__f.masterAnswer = 'no'; return true; }"); remount(pg)
        ok(not pg.locator("[data-create-emps]").is_disabled() and "Create this employee in Tally" in txt(pg, "[data-create-emps]"), "a bridge that takes it: “Create this employee in Tally”")
        shot(pg, "create-employees", "[data-post=tally]")
        n0 = len(pg.evaluate("() => window.__f.posts"))
        # (ux wave 2: a bridge that takes it: ONE button, "Create it in Tally and post", under "Tally doesn’t have: …")
        ok(txt(pg, "[data-approve]") == "Post October to Tally" and not pg.locator("[data-approve]").is_disabled() and "Tally doesn’t have: Mehta, Sunil" in txt(pg, "[data-tally-lacks]") and "creates them in Tally first" in txt(pg, "[data-tally-lacks]") and pg.locator("[data-reread-emps]").count() == 1,
           "one employee: “Tally doesn’t have: Mehta, Sunil”, the press creates them first; “Read Tally’s employees again” offered (%s)" % txt(pg, "[data-approve]"))
        pg.click("[data-reread-emps]"); settle(pg, 500)
        ok("Could not read Tally’s employees again" in txt(pg, "[data-emp-created]") or "Read Tally’s employees again:" in txt(pg, "[data-emp-created]"), "Read again: said what came of it (%s)" % txt(pg, "[data-emp-created]"))
        pg.click("[data-create-emps]"); pg.wait_for_function("() => /Not created/.test((document.querySelector('[data-emp-created]') || {}).textContent || '')", timeout=10000); settle(pg, 300)
        ec = txt(pg, "[data-emp-created]")
        ok(pg.get_attribute("[data-emp-created]", "data-emp-created") == "bad" and "Not created: Mehta, Sunil (Tally's reply" not in ec and "Mehta, Sunil" in ec and "Made-up Branch" in ec and pg.locator("[data-emp-missing]").count() == 1, "refused by Tally: the name and Tally's reason, still listed (%s)" % ec)
        pg.evaluate("() => { window.__f.masterAnswer = 'ok'; return true; }")
        pg.click("[data-create-emps]"); settle(pg, 900)
        posts = pg.evaluate("() => window.__f.posts")[n0:]
        m = posts[-1]["masters"] if posts else []
        ok(len(posts) == 2 and len(m) == 1 and not posts[-1]["vouchers"] and m[0]["xml"].startswith('<COSTCENTRE NAME="Mehta, Sunil" ACTION="Create">') and "<PARENT>Staff</PARENT>" in m[0]["xml"] and "<FORPAYROLL>Yes</FORPAYROLL>" in m[0]["xml"] and "PAN" not in m[0]["xml"],
           "one master a request through Bridge.post: Mehta, Sunil under the others' group Staff, FORPAYROLL, nothing else")
        ec = txt(pg, "[data-emp-created]")
        ok("Created 1 employee in Tally (Mehta, Sunil)." in ec and pg.locator("[data-emp-missing]").count() == 0 and pg.locator("[data-approve]").count() == 1, "created: said, the list gone, Approve back (%s)" % ec)
        shot(pg, "create-employees-done", "[data-post=tally]")
        print("== 4. Tally's employees not read")
        pg.evaluate("() => { S.books.payroll.employees = []; return true; }"); remount(pg)
        ok("Employees not checked yet" in txt(pg, "[data-emp-unknown]") and pg.locator("[data-approve]").count() == 1 and not pg.locator("[data-approve]").is_disabled(), "“Employees not checked yet”, Approve not held back")
        pg.evaluate("() => { S.books.payroll.employees = ['Rohan Madeup', 'Asha Verma', 'Mehta, Sunil'].map((name, i) => ({guid: 'e' + i, name, parent: 'Staff', category: 'Primary Cost Category', group: false, gone: false})); return true; }")
        print("== 5. the bridge message")
        pg.evaluate("() => { window.__f.bridge = null; TCloud.pane.devices = null; TCloud.refreshPane = async () => {}; return true; }"); remount(pg)
        bc = txt(pg, "[data-bridge-checking]")
        ok(pg.locator("[data-install]").count() == 0 and (bc.startswith("Checking which computer will post") or (bc.startswith("FinCom has not been able to read the firm’s computers yet") and "Check again" in bc)) and "Install" not in txt(pg, "[data-post=tally]") and "update" not in txt(pg, "[data-post=tally]").lower() and not pg.locator("[data-approve]").is_disabled(), "the computers not heard yet: “Checking which computer will post…”, or once settled the plain reason with Check again (04202ce2c), never update; the press waits for it (next-payroll-easy) (%s)" % bc)
        pg.evaluate("() => { TCloud.pane.devices = []; return true; }"); remount(pg)
        bc = txt(pg, "[data-bridge-checking]")
        ok(pg.locator("[data-install]").count() == 0 and pg.get_attribute("[data-bridge-checking]", "data-bridge-checking") == "none" and bc.startswith("Nobody can post into") and "update" not in bc.lower() and "2.5.18" not in bc, "heard, but no bridge to post: the cloud's own no-target words, never update (%s)" % bc[:90])
        pg.evaluate("() => { window.__f.bridge = {version: '2.5.17', caps: []}; return true; }"); remount(pg)
        ins = txt(pg, "[data-install]")
        ok("Install FinCom Bridge 2.5.30 from the Tally page, then press Post again" in ins and "has 2.5.17, 2.5.30 is needed" in ins and "MADEUP" not in ins and pg.locator("[data-approve]").is_disabled(), "known 2.5.17: the install line naming the version found and the one needed (%s)" % ins[:120])
        pg.evaluate("() => { window.__f.bridge = {version: '2.5.30', caps: []}; return true; }"); remount(pg)
        ok(pg.locator("[data-install]").count() == 0 and pg.locator("[data-bridge-checking]").count() == 0 and not pg.locator("[data-approve]").is_disabled(), "known 2.5.30: nothing asked, Approve offered")
        pg.evaluate("() => { window.__f.bridge = {version: '', caps: []}; return true; }"); remount(pg)
        ok("an older bridge, 2.5.30 is needed" in txt(pg, "[data-install]") and pg.locator("[data-bridge-checking]").count() == 0, "a posting bridge with no version: the install line (“an older bridge”), never Checking forever")
        pg.evaluate("() => { window.__f.bridge = {version: '2.5.30', caps: []}; return true; }")
        print("== 7. the shared reasons (Post to Tally page, bills and bank)")
        rr = pg.evaluate("""() => { const R = (m) => (postReasonFor(m) || {}).id; return {exc: R("Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Zed Madeup' does not exist!"), err: R("Tally's reply: created 0 of 1, errors 1: Cost Centre 'Zed Madeup' does not exist!"),
          alt: R("Tally's reply: created 0 of 2, altered 1, exceptions 1: Cost Centre 'Zed Madeup' does not exist!"), cr: R("Tally's reply: created 1 of 2, exceptions 1: Cost Centre 'Zed Madeup' does not exist!"), led: R("Tally's reply: created 0 of 1, exceptions 1: Ledger 'Rent Madeup' does not exist!"), none: R("Tally's reply: created 0 of 1"),
          words: (postReasonFor("Tally's reply: created 0 of 1, errors 1: Cost Centre 'Zed Madeup' does not exist!") || {}).reason,
          bare: postReasonFor("Tally's reply: created 0 of 1, exceptions 1") || {}}; }""")
        ok(rr["bare"].get("id") == "tallyrefused" and rr["bare"].get("reason") == "Tally refused it: it created nothing and gave no reason" and "incomplete" not in json.dumps(rr["bare"]), "created 0 of 1, exceptions 1 with no reason: Tally refused it, never “reply was incomplete” (%s)" % rr["bare"])
        ok(rr["exc"] == "tallyrefused" and rr["err"] == "tallyrefused" and rr["words"] == "Tally refused it: Cost Centre 'Zed Madeup' does not exist!" and rr["led"] == "ledger", "exceptions or errors, nothing created: “Tally refused it” in Tally's words (%s)" % rr)
        ok(rr["alt"] == "incomplete" and rr["cr"] == "incomplete" and rr["none"] == "incomplete", "altered, created, or no exception text: as before; a missing ledger keeps its own reason (%s)" % rr)
        ok(len([x for x in prims(pg) if x]) <= 1, "never two primary buttons (%s)" % prims(pg))
        print("== 3b. ux wave 2: Create it in Tally and post, one press")
        pg.evaluate("() => { window.__f.bridge = {version: '2.5.30', caps: ['payrollEmployees']}; window.__f.voucherAnswer = 'ok'; window.__f.masterAnswer = 'ok'; window.__f.entry = Object.assign({}, window.__f.entry, {state: 'ready'}); S.books.payroll.employees = S.books.payroll.employees.filter((e) => e.name !== 'Mehta, Sunil'); return true; }")
        remount(pg)
        n1 = len(pg.evaluate("() => window.__f.posts"))
        ok(txt(pg, "[data-approve]") == "Post October to Tally", "the one button (%s)" % txt(pg, "[data-approve]"))
        pg.evaluate(GATE); pg.click("[data-approve]")
        try: pg.wait_for_function("(n) => window.__f.posts.length >= n + 2", arg=n1, timeout=20000)
        except Exception: pass
        settle(pg, 1200)
        ps = pg.evaluate("() => window.__f.posts")[n1:]
        ok(len(ps) >= 2 and ps[0]["masters"] and not ps[0]["vouchers"] and ps[0]["masters"][0]["xml"].startswith('<COSTCENTRE NAME="Mehta, Sunil"') and any(x["vouchers"] for x in ps[1:]),
           "one press: the employee created (its master request), then the salary posted (%s)" % [(len(x["masters"]), len(x["vouchers"])) for x in ps])
        ctx.close(); br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error %s" % errors[:2])
print("\nrun_payroll_flow: %s (%d failed)" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
