"""python3 tests/run_payroll_redesign.py - next-fix-payroll-redesign (the owner's approved design, 10-Dec-2026): one Payroll
page, three steps (1 Salary sheet, 2 Match to Tally, 3 Post), each finished step folded to one line with Change. In the built
app (TDSDESK_SITE, default app/dist-test), on made-up books, a made-up sheet and made-up Tally payroll; FinCom's cloud, the
night's payroll_now, the bridge and Tally faked. Every name and figure is invented.
  0. node (lib/payrollLines.js, lib/payrollPost.js): the table's heads and amounts, each earning its own Dr ledger, the
     prefill from the earlier picks (payHeadPlan, payrollDedLedgers, payrollPayable: nobody picks again), the dropdown's order
     (the right kind first, the rest "Use X anyway (under group)"), the clash rule, Save keeping the row order; the voucher
     XML with the table's pay heads (a ledger that is no pay head asked for, never another pay head instead); the month split
     in two (part 1 of 2 and 2 of 2, their own ids, the totals the month's); Same as last month (kept, else Tally's voucher)
  1. Step 1: upload, the AI's columns saved, Keep with the books; folded: "<file> · read with your saved layout (...)",
     Employees / Gross / Net, See employees, Upload another sheet
  2. Step 2: one table, 8 lines, each earning Dr to its own pay head, Dr = Cr; the clash said and Save off with its reason;
     "Post as" Journal keeps every line; Save matching kept on the client in the table's order, with the method
  3. Step 3, Fix: 3 employees with no PF in Tally's history: "Tally may refuse 3 employees: PF isn’t in their past payroll entries" (ux wave 1: FinCom reads only past
     payroll entries, never Tally's salary details, so the title does not claim certainty);
     a) post all, Tally refuses: back with Tally's words (the month's entry made first by the one button: Make now, then
     post); b) the other 5 now: one voucher of 5 (part 1 of 2), the 3 "waiting for Tally", then "Post these 3": their own
     voucher (part 2 of 2), nobody posted twice, the two nets the month's; c) as a journal: the month's journal made from the
     same lines and posted, one Dr line per earning; Tally's voucher number said
  4. read-only reasons (a viewer, staff); Enter by hand (Tally's employees offered, the net live, add and remove a row,
     Done, Keep) and Same as last month ("Copied from ... Change any figure."), nothing posted without Post
Screenshots (1440x900, scale 2) into SHOTS (default: none) as redesign-*.png. REDESIGN_PORT (8487)."""
import os, sys, json, subprocess, threading, functools, http.server, tempfile, re
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("REDESIGN_PORT") or 8487)
SHOTS = os.environ.get("SHOTS", "")
fails, errors = [], []
def inr2(v):
    a, b = ("%.2f" % abs(v)).split(".")
    s = (re.sub(r"\B(?=(\d{2})+(?!\d))", ",", a[:-3]) + "," + a[-3:]) if len(a) > 3 else a
    return ("−" if v < 0 else "") + s + "." + b
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w, flush=True)
    if not c: fails.append(w)

# ---------------------------------------------------------------- the made-up month (November 2026)
EMP = [("E01", "Rohan Madeup", 30000, 9000, 15000, 1800, 2500, 200, 500), ("E02", "Asha Verma", 24000, 7200, 12000, 1800, 0, 200, 0),
       ("E03", "Neha Singh", 13500, 4050, 6750, 1620, 0, 200, 500), ("E04", "Arjun Mehta", 28000, 8400, 14000, 1800, 1800, 200, 500),
       ("E05", "Priya Nair", 13125, 3940, 6560, 1575, 0, 200, 0), ("E06", "Karan Joshi", 22000, 6600, 11000, 1800, 0, 200, 500),
       ("E07", "Meera Iyer", 26000, 7800, 13000, 1800, 1200, 200, 0), ("E08", "Vikram Das", 18000, 5400, 9000, 1800, 0, 200, 500)]
NOPF = ["Rohan Madeup", "Asha Verma", "Neha Singh"]       # their payroll history in Tally has no PF
def row(e):
    code, name, b, sa, hra, pf, tds, pt, gmc = e; g = b + sa + hra
    return dict(code=code, name=name, basic=b, sa=sa, hra=hra, gross=g, pf=pf, pfEr=pf, tds=tds, pt=pt, gmc=gmc, net=g - pf - tds - pt - gmc)
ROWS = [row(e) for e in EMP]
SUM = lambda k, rs=ROWS: sum(r[k] for r in rs)
CSV = "\n".join(["Emp Code,Employee Name,Basic,Special Allowance,HRA,Gross,PF Employee,PF Employer,TDS,PT,GMC,Net Pay,Month"] +
    ["%(code)s,%(name)s,%(basic)d,%(sa)d,%(hra)d,%(gross)d,%(pf)d,%(pfEr)d,%(tds)d,%(pt)d,%(gmc)d,%(net)d,Nov-2026" % r for r in ROWS])
AI = {"map": {"code": "Emp Code", "name": "Employee Name", "gross": "Gross", "pfEmp": "PF Employee", "pfEr": "PF Employer", "tds": "TDS", "pt": "PT", "net": "Net Pay", "month": "Month"},
      "earn": ["Basic", "Special Allowance", "HRA"], "ded": ["GMC"]}
HEADS = {"Basic Pay": ["Earnings for Employees", ""], "Special Allowance": ["Earnings for Employees", ""], "House Rent Allowance": ["Earnings for Employees", ""],
         "PF Employee 12%": ["Employees' Statutory Deductions", "PF Account (A/c No. 1)"], "Income Tax": ["Deductions from Employees", "Income Tax"],
         "Professional Tax": ["Deductions from Employees", "Professional Tax"], "GMC": ["Deductions from Employees", ""]}
LEDGERS = {"Basic Pay": "Indirect Expenses", "Special Allowance": "Indirect Expenses", "House Rent Allowance": "Indirect Expenses", "Salary": "Indirect Expenses",
           "Employer PF Contribution": "Indirect Expenses", "PF Employee 12%": "Duties & Taxes", "Income Tax": "Duties & Taxes", "Professional Tax": "Duties & Taxes",
           "GMC": "Provisions", "GMC Recovery": "Provisions", "Salary Payable": "Provisions", "TDS on Salary 192": "Duties & Taxes", "PF Payable": "Duties & Taxes"}
MAPPED = {"earn:Basic": "Basic Pay", "earn:Special Allowance": "Special Allowance", "earn:HRA": "House Rent Allowance", "pfEmp": "PF Employee 12%", "tds": "Income Tax",
          "pt": "Professional Tax", "ded:GMC": "GMC", "net": "Salary Payable"}

print("== 0. the table, the voucher and the split (node)")
NODE = r"""
import * as PL from "../app/src/lib/payrollLines.js";
import * as T from "../app/src/lib/payrollPost.js";
import * as TP from "../app/src/lib/tallyPayroll.js";
const [ROWS, HEADS, LEDGERS, MAPPED, NOPF] = JSON.parse(process.argv[1]);
const rows = ROWS.map((r) => ({ name: r.name, code: r.code, month: "202611", date: "2026-11-30", gross: r.gross, tds: r.tds, profTax: r.pt, pf: r.pf, esi: 0, pfEr: r.pfEr, esiEr: 0, net: r.net,
  earn: { Basic: r.basic, "Special Allowance": r.sa, HRA: r.hra }, ded: r.gmc ? { GMC: r.gmc } : {}, otherDed: r.gmc }));
const heads = Object.fromEntries(Object.entries(HEADS).map(([n, [type, stat]]) => [n, { type, stat }]));
const under = LEDGERS, books = { under, groups: { "Indirect Expenses": "", "Duties & Taxes": "Current Liabilities", "Provisions": "Current Liabilities", "Current Liabilities": "" } };
const ctx = { heads, ledgers: Object.keys(LEDGERS), books, rows, method: "tally" };
const H = PL.headsOf(rows, { method: "tally" }), out = {};
out.keys = H.map((h) => h.key + ":" + h.side);
out.amounts = Object.fromEntries(H.map((h) => [h.key, h.amount]));
out.tot = PL.totalsOf(H);
// the prefill: the earlier picks carried over (Basic from payHeadPlan, the payable picked before), the rest matched
const co = { payHeadPlan: { "earn:Basic": "Basic Pay" }, payrollDedLedgers: { GMC: "GMC Recovery" }, payrollPayable: "Salary Payable" };
out.pre = PL.prefill(co, H, ctx);
out.preJ = PL.prefill(co, H, Object.assign({}, ctx, { method: "journal" }));
const o = (k) => PL.optionsFor(H.find((h) => h.key === k), ctx);
out.optHRA = o("earn:HRA"); out.optTds = o("tds"); out.optNet = o("net");
const lines = Object.assign({}, MAPPED);
out.needOk = PL.needsOf(H, lines, ctx);
out.needClash = PL.needsOf(H, Object.assign({}, lines, { pt: "Income Tax" }), ctx);
out.needEarnShare = PL.needsOf(H, Object.assign({}, lines, { "earn:HRA": "Basic Pay" }), ctx);
out.needMiss = PL.needsOf(H, Object.assign({}, lines, { "earn:HRA": "" }), ctx);
out.needNotHead = PL.needsOf(H, Object.assign({}, lines, { "earn:HRA": "Salary" }), ctx);
out.needNotHeadJ = PL.needsOf(H, Object.assign({}, lines, { "earn:HRA": "Salary" }), Object.assign({}, ctx, { method: "journal" }));
const c2 = { payrollLines: { "earn:Bonus": "Bonus Pay", "net": "Old Payable" } };
PL.saveLines(c2, H, lines, { method: "tally", employer: false, outside: (h, l) => PL.outsideOf(h, l, ctx), by: "Made-up Person" });
out.savedKeys = Object.keys(c2.payrollLines); out.savedInfo = c2.payrollLinesInfo; out.savedAs = PL.savedAs(c2, H, lines, "tally", false);
// the voucher: the table's pay heads
const pay = { heads, employees: rows.map((r, i) => ({ guid: "e" + i, name: r.name, group: false, gone: false, category: "" })), allocs: [], vouchers: {} };
const base = { co: { id: "c1", payrollLines: lines, payrollLinesInfo: { method: "tally" } }, ym: "202611", rows, date: "2026-11-30", pay, ledgers: Object.keys(LEDGERS), books: { vouchers: [] } };
const p = T.prepare(base);
out.vMissing = p.missing; out.vProblems = p.problems; out.vPayable = p.payable;
out.xml = p.vouchers.length ? TP.payrollVoucherXml(p.vouchers[0]) : "";
const p2 = T.prepare(Object.assign({}, base, { co: Object.assign({}, base.co, { payrollLines: Object.assign({}, lines, { "earn:HRA": "Salary" }) }) }));
out.v2Missing = p2.missing;
const sp = T.splitMonth(base, p, NOPF);
out.split = sp.why ? { why: sp.why } : { part: sp.part.map((v) => ({ id: v.id, n: v.employees.length, net: v.net, gross: v.gross, narr: v.narration, names: v.employees.map((e) => e.name) })),
  rest: sp.rest.map((v) => ({ id: v.id, n: v.employees.length, net: v.net, gross: v.gross, narr: v.narration, names: v.employees.map((e) => e.name) })), monthNet: p.vouchers.reduce((s, v) => s + v.net, 0) };
out.splitAll = T.splitMonth(base, p, rows.map((r) => r.name)).why || "";
// Same as last month: the last month kept; else the last payroll voucher in FinCom's copy of Tally
const mo = (r) => r.month || String(r.date || "").slice(0, 7).replace("-", "");
out.lastKept = PL.lastMonthOf(rows, "202612", {}, mo);
const tpay = { heads, vouchers: { pv9: { day: "2026-10-31", no: "45" } }, allocs: [
  { guid: "pv9", day: "2026-10-31", head: "Basic Pay", employee: "Rohan Madeup", amt: -30000 }, { guid: "pv9", day: "2026-10-31", head: "House Rent Allowance", employee: "Rohan Madeup", amt: -15000 },
  { guid: "pv9", day: "2026-10-31", head: "PF Employee 12%", employee: "Rohan Madeup", amt: 1800 }, { guid: "pv9", day: "2026-10-31", head: "GMC", employee: "Rohan Madeup", amt: 500 }] };
out.lastTally = PL.lastMonthOf([], "202611", tpay, mo);
out.hand = PL.handHeads({ payrollLines: lines }, { heads }); out.handTally = PL.handHeads({}, { heads });
const c3 = {}; PL.saveLines(c3, H, lines, { method: "tally", employer: true }); out.erTally = c3.payrollLinesInfo.employer;
const c4 = {}; PL.saveLines(c4, H, lines, { method: "journal", employer: true }); out.erJournal = c4.payrollLinesInfo.employer;
const PS = await import("../app/src/lib/payrollSheet.js");
const gd = PL.draftOfRows([{ name: "Kiran Rao", gross: 40000, tds: 1200, profTax: 200, net: 38600, earn: {}, ded: {} }]);
out.grossKeys = PL.headsOf(PS.typedLive(gd.t, "202612", gd.heads), {}).map((h) => h.key);
process.stdout.write(JSON.stringify(out));
"""
r = subprocess.run(["node", "--input-type=module", "-e", NODE, json.dumps([ROWS, HEADS, LEDGERS, MAPPED, NOPF])], cwd=HERE, capture_output=True, text=True)
if r.returncode: print(r.stderr[-3000:])
N = json.loads(r.stdout)
ok(N["keys"] == ["earn:Basic:dr", "earn:Special Allowance:dr", "earn:HRA:dr", "pfEmp:cr", "tds:cr", "pt:cr", "ded:GMC:cr", "net:cr"], "one line per head: each earning Dr, each deduction and the net Cr (%s)" % N["keys"])
ok(N["amounts"]["earn:Basic"] == SUM("basic") and N["amounts"]["net"] == SUM("net") and N["tot"]["ok"] and N["tot"]["dr"] == SUM("gross") == N["tot"]["cr"], "the amounts the month's, Dr = Cr = the gross (%s)" % N["tot"])
pre = N["pre"]
ok(pre["earn:Basic"] == "Basic Pay" and pre["net"] == "Salary Payable" and pre["earn:Special Allowance"] == "Special Allowance" and pre["pfEmp"] == "PF Employee 12%" and pre["tds"] == "Income Tax" and pre["pt"] == "Professional Tax",
   "prefilled: Basic from the earlier pay head pick, the payable picked before, the statutory pay heads matched (%s)" % pre)
ok(pre["earn:HRA"] == "" and len(set(v for k, v in pre.items() if k.startswith("earn:") and v)) == 2, "HRA not matched by name: left to pick, never one salary ledger for every earning")
ok(pre["ded:GMC"] == "GMC" and N["preJ"]["ded:GMC"] == "GMC Recovery", "GMC: the pay head for a payroll voucher, the journal's earlier pick (GMC Recovery) for a journal")
oh, ot, on = N["optHRA"], N["optTds"], N["optNet"]
ok(oh["fit"][:3] == ["Basic Pay", "House Rent Allowance", "Special Allowance"] and "Salary" in oh["fit"] and "Income Tax" not in oh["fit"] and "Salary Payable" not in oh["fit"], "an earning's choices: the earning pay heads first, then expense ledgers; never a deduction or the payable (%s)" % oh["fit"])
ok(any(x["ledger"] == "Salary Payable" and x["under"] == "Provisions" for x in oh["rest"]), "the rest offered with their group (Salary Payable under Provisions)")
ok(ot["fit"][0] == "Income Tax" and "Basic Pay" not in ot["fit"] and on["fit"][0] == "Salary Payable", "TDS: the Income Tax deduction pay head first; the net: Salary Payable first")
ok(N["needOk"] == [], "the mapped table: nothing to fix (%s)" % N["needOk"])
ok(any("“Income Tax” is picked for both TDS and Professional tax" in w for w in N["needClash"]), "one ledger for TDS and PT: said (%s)" % N["needClash"])
ok(N["needEarnShare"] == [], "two earnings the person put on one pay head: allowed")
ok(N["needMiss"] == ["Pick the Tally ledger for HRA"], "a head with no ledger: said by name")
ok(any("not a pay head in Tally" in w for w in N["needNotHead"]) and N["needNotHeadJ"] == [], "a ledger that is no pay head: the payroll voucher asks; a journal takes it")
ok(N["savedKeys"][:8] == list(MAPPED.keys()) and N["savedKeys"][8:] == ["earn:Bonus"] and N["savedInfo"]["method"] == "tally" and N["savedInfo"]["out"] == [] and N["savedAs"], "Save matching: the table's order kept, a head of another month kept after it, the method and who (%s)" % N["savedKeys"])
x = N["xml"]
ok(N["vMissing"] == [] and N["vProblems"] == [] and N["vPayable"] == "Salary Payable", "the voucher from the table: nothing missing, the payable the table's net line (%s %s)" % (N["vMissing"], N["vProblems"][:1]))
ok(x.count("<PAYHEADNAME>Basic Pay</PAYHEADNAME>") == 8 and x.count("<PAYHEADNAME>House Rent Allowance</PAYHEADNAME>") == 8 and x.count("<PAYHEADNAME>GMC</PAYHEADNAME>") == 5 and "<PARTYLEDGERNAME>Salary Payable</PARTYLEDGERNAME>" in x and "<LEDGERNAME>" not in x,
   "the voucher XML uses the table's pay heads (Basic Pay, House Rent Allowance, GMC), the net to Salary Payable")
ok(N["v2Missing"] == ["earn:HRA"], "a head the table puts on a ledger that is no pay head: asked for, never another pay head quietly (%s)" % N["v2Missing"])
sp = N["split"]
ok("part" in sp and len(sp["part"]) == 1 and len(sp["rest"]) == 1 and sp["part"][0]["n"] == 5 and sp["rest"][0]["n"] == 3 and sorted(sp["rest"][0]["names"]) == sorted(NOPF) and not set(sp["part"][0]["names"]) & set(sp["rest"][0]["names"]),
   "the split: 5 now, the 3 later, nobody in both")
ok(sp["part"][0]["id"].endswith("-p1") and sp["rest"][0]["id"].endswith("-p2") and "part 1 of 2" in sp["part"][0]["narr"] and "part 2 of 2" in sp["rest"][0]["narr"], "each its own voucher and part id (p1, p2), part 1 of 2 and 2 of 2 (%s, %s)" % (sp["part"][0]["id"], sp["rest"][0]["id"]))
ok(round(sp["part"][0]["net"] + sp["rest"][0]["net"], 2) == sp["monthNet"] == SUM("net") and round(sp["part"][0]["gross"] + sp["rest"][0]["gross"], 2) == SUM("gross"), "the two nets and grosses add up to the month's")
ok("nobody is left" in N["splitAll"], "every employee held back: refused (%s)" % N["splitAll"])
ok(N["lastKept"]["from"] == "kept" and N["lastKept"]["ym"] == "202611" and len(N["lastKept"]["rows"]) == 8, "Same as last month: the last month kept")
lt = N["lastTally"]
ok(lt and lt["from"] == "tally" and lt["ym"] == "202610" and lt["no"] == "45" and lt["rows"][0]["earn"] == {"Basic Pay": 30000, "House Rent Allowance": 15000} and lt["rows"][0]["pf"] == 1800 and lt["rows"][0]["ded"] == {"GMC": 500} and lt["rows"][0]["net"] == 42700,
   "none kept: the last payroll voucher in FinCom's copy of Tally (voucher 45), by employee and pay head (%s)" % (lt and lt["rows"][0]))
ok(N["erTally"] is False and N["erJournal"] is True, "the employer's lines saved only for a journal (a payroll voucher has none)")
ok(N["grossKeys"] == ["gross", "tds", "pt", "net"], "a gross-only month copied by hand keeps its line as the gross (%s)" % N["grossKeys"])
ok(N["hand"] == {"earn": ["Basic", "Special Allowance", "HRA"], "ded": ["GMC"]} and N["handTally"]["earn"] == ["Basic Pay", "House Rent Allowance", "Special Allowance"], "the by-hand columns: the step 2 table's heads, else Tally's earning pay heads (%s)" % N["hand"])

# ---------------------------------------------------------------- the browser
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const [L] = JSON.parse(process.argv[1]);
process.stdout.write(JSON.stringify({ books: booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: L })) }));
"""
DATA = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS, json.dumps([LEDGERS])], cwd=HERE, capture_output=True, text=True, check=True).stdout)
DATA.update({"heads": HEADS, "nopf": NOPF, "ai": AI, "emps": [e[1] for e in EMP]})
tmp = tempfile.mkdtemp(prefix="payroll-redesign-"); FILE = os.path.join(tmp, "Nov-2026 Payment Sheet.csv"); open(FILE, "w").write(CSV)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); srv.handle_error = lambda *a: None
threading.Thread(target=srv.serve_forever, daemon=True).start()
URL = "http://localhost:%d/" % PORT
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
# the made-up company: Tally's payroll (Ravi's, Asha's and Neha's history without PF), FinCom's cloud keeping the drafts, the
# night's payroll_now making the month's entry, the posting bridge and Tally's answers
SEED = """([data, extra]) => { S.firm.firmName = "Sample & Co"; extra = extra || {};
  const co = newCompany({name: "Sample Tech Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  co.payHeadPlan = {"earn:Basic": "Basic Pay"}; co.payrollDedLedgers = {GMC: "GMC Recovery"}; co.payrollPayable = "Salary Payable";
  S.coId = "c1"; S.account = {me: {role: "owner", name: "Made-up Person"}};
  Object.assign(co, JSON.parse(JSON.stringify(extra.co || {})));
  const b = JSON.parse(JSON.stringify(data.books)); b.cid = "c1"; b.salary = JSON.parse(JSON.stringify(extra.salary || []));
  const al = [], H = Object.keys(data.heads);
  data.emps.forEach((n, i) => H.forEach((h) => { if (data.nopf.includes(n) && /^PF/.test(h)) return; al.push({guid: "pv1", day: "2026-10-31", head: h, employee: n, amt: /Earnings/.test(data.heads[h][0]) ? -1000 : 100}); }));
  b.payroll = {book: "b1", at: "", employees: data.emps.map((name, i) => ({guid: "e" + i, name, parent: "Staff", category: "Primary Cost Category", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
    heads: Object.fromEntries(H.map((h) => [h, {type: data.heads[h][0], stat: data.heads[h][1], it: ""}])), allocs: al, pays: [], vouchers: {pv1: {alter: 1, day: "2026-10-31", type: "Payroll", no: "45"}}};
  S.books = b;
  window.__f = {posts: [], rpc: [], entry: null, toasts: [], fn: [], items: {}, bridge: {version: "2.5.25", caps: ["payrollEmployees"]}, answer: "ok", vno: 100, journal: null, co: null,
    cloudCo: null, cloudDown: false, claimNo: false, failIds: [], forceTp: false, nowKind: null, pushes: 0};
  // the firm account's push of the client's record to FinCom's cloud, and the cloud's copy read back (down: nothing arrives)
  window.cloudPushNow = async () => { const F = window.__f; F.pushes++; if (!F.cloudDown) F.cloudCo = JSON.parse(JSON.stringify(S.companies.c1)); };
  const LED = Object.keys(b.under || {});
  Cloud.on = () => true;
  Cloud.api = async (path, o) => { path = String(path); const F = window.__f;
    if (path.startsWith("night_entries")) return F.entry ? [F.entry] : [];
    // (11-Dec-2026) as the cloud's database gives it back: every object's keys in jsonb's order (shorter first, then by bytes)
    const jsonb = (v) => Array.isArray(v) ? v.map(jsonb) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort((a, b) => a.length - b.length || (a < b ? -1 : a > b ? 1 : 0)).map((k) => [k, jsonb(v[k])])) : v;
    if (path.startsWith("clients?")) return F.cloudCo ? [{data: jsonb(JSON.parse(JSON.stringify(F.cloudCo)))}] : [];
    if (path.startsWith("client_book_items")) return Object.values(F.items).map((d) => ({item: "#" + d.id, data: JSON.parse(JSON.stringify(d)), updated_at: new Date().toISOString(), deleted: false}));
    if (path.startsWith("rpc/")) { const fn = path.slice(4); F.rpc.push(fn);
      if (fn === "save_book_items") { ((o && o.body && o.body.p_items) || []).forEach((it) => { if (it.k === "asstEntries") F.items[it.d.id] = JSON.parse(JSON.stringify(it.d)); }); return {ok: true, items: []}; }
      if (fn === "entry_claim") { if (F.claimNo) return {ok: false, why: "Someone else is posting this entry now."}; F.entry = Object.assign({}, F.entry, {state: "approving", updated_at: new Date().toISOString()}); }
      if (fn === "entry_release") F.entry = Object.assign({}, F.entry, {state: "ready"});
      if (fn === "entry_approved") F.entry = Object.assign({}, F.entry, {state: "approved"});
      return {ok: true}; }
    return []; };
  Cloud.fn = async (name, body) => { const F = window.__f; F.fn.push(JSON.parse(JSON.stringify(body || {})));
    if (name === "assistant-night" && body.action === "payroll_now") {
      const rs = S.books.salary.filter((r) => r.month === body.ym), R = (x) => Math.round(x * 100) / 100, sum = (k) => R(rs.reduce((s, r) => s + R(Number(r[k]) || 0), 0));
      const c = F.cloudCo || {}, jm = !F.forceTp && ((c.payrollMethod || {}).value === "journal" || (c.payrollJournal || {})[body.ym]);   // the cloud reads ITS copy of the client
      F.entry = {id: "00000000-0000-4000-8000-000000000911", client_id: "c1", source: "payroll", dedupe: "payroll:" + body.ym, work_ref: "", state: "ready", updated_at: new Date().toISOString(), why: "Payroll Nov 2026", reason: "Payroll", evidence: [], checks: [],
        voucher: jm ? F.journal : {type: "Payroll", kind: "tallyPayroll", date: "20261130", no: "", party: "Salary Payable", period: body.ym, book: "", lines: [], n: rs.length, gross: sum("gross"), net: sum("net"),
          ded: {tds: sum("tds"), pt: sum("profTax"), pf: sum("pf"), esi: sum("esi"), other: sum("otherDed")}, narration: "Salary for Nov 2026 as per the salary sheet (" + rs.length + " employees)"}};
      return {kind: F.nowKind || "made", id: F.entry.id, state: "ready"}; }
    return {}; };
  window.saveBooks = async () => ({ok: true});
  const sc = Store.saveCompany; Store.saveCompany = (c) => { window.__f.co = JSON.parse(JSON.stringify({payrollLines: c.payrollLines || null, payrollLinesInfo: c.payrollLinesInfo || null, payrollMethod: c.payrollMethod || null, payrollJournal: c.payrollJournal || null})); try { sc.call(Store, c); } catch (e) {} };
  window.loadRegisters = async () => {};
  window.SheetAI = {map: async () => Object.assign({ok: true}, JSON.parse(JSON.stringify(data.ai)))};
  TCloud.on = () => true; TCloud.has = () => true; TCloud.pane.devices = TCloud.pane.devices || [];
  TCloud.postThrough = () => window.__f.bridge ? {version: window.__f.bridge.version, computer: "MADEUP-PC", user: "", id: "go-abc123", caps: window.__f.bridge.caps} : null;
  CloudTally.call = async () => ({ok: true, via: "cloud", ledgers: LED.map((n) => ({name: n, group: (b.under || {})[n] || ""}))});
  window.tallyVia = () => "bridge";
  Bridge.post = async (pl) => { const F = window.__f; F.posts.push(JSON.parse(JSON.stringify(pl))); await new Promise((r) => setTimeout(r, 150));
    const vs = (pl.vouchers || []).map((v) => F.answer === "ok" && !F.failIds.some((x) => v.id.endsWith(x)) ? {id: v.id, ok: true, created: 1, vchId: String(++F.vno), word: "In Tally (verified)"}
      : {id: v.id, ok: false, state: "unknown", created: 0, exceptions: 1, reason: F.answer === "ok" ? "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Vikram Das' does not exist!" : F.answer, message: F.answer === "ok" ? "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Vikram Das' does not exist!" : F.answer});
    return {ok: true, company: pl.company, results: vs}; };
  const t0 = window.toast; window.toast = (m) => { window.__f.toasts.push(String(m)); try { t0 && t0(m); } catch (e) {} };
  window.postToProblem = () => ""; window.tallyPostSign = () => ({on: true}); window.canPostTally = () => true;
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return LED.length; }"""
GATE = "() => { window.postToProblem = () => ''; window.tallyPostSign = () => ({on: true}); window.canPostTally = () => true; return true; }"
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(150)
def shot(pg, name, sel=None):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True)
    if sel and pg.locator(sel).count(): pg.evaluate("(s) => document.querySelector(s).scrollIntoView({block: 'start'})", sel); pg.evaluate("() => window.scrollBy(0, -90)")
    pg.wait_for_timeout(300); pg.screenshot(path=os.path.join(SHOTS, "redesign-%s.png" % name))
def txt(pg, sel): return pg.inner_text(sel) if pg.locator(sel).count() else ""
def step(pg): return pg.get_attribute("[data-pr-steps]", "data-pr-now-step")
def states(pg): return pg.evaluate("() => Array.from(document.querySelectorAll('[data-pr-step]')).map((x) => x.getAttribute('data-state'))")
def prims(pg): return pg.evaluate("() => Array.from(document.querySelectorAll('[data-payroll] .btn.primary')).filter((b) => b.offsetParent).map((b) => b.textContent.trim())")
def F(pg, k): return pg.evaluate("(k) => window.__f[k]", k)
def vals(pg): return pg.evaluate("() => Object.fromEntries(Array.from(document.querySelectorAll('[data-line-pick]')).map((s) => [s.getAttribute('data-line-pick'), s.value]))")
def emps_of(post): return [m for v in post.get("vouchers", []) for m in re.findall(r"<EMPLOYEENAME>([^<]*)</EMPLOYEENAME>", v.get("xml", ""))]
def reset_month(pg, journal=None):
    pg.evaluate("""(j) => { const F = window.__f; F.entry = null; F.items = {}; F.posts = []; F.fn = []; F.rpc = []; F.answer = 'ok'; F.journal = j;
      const c = S.companies.c1; delete c.payrollJournal; return true; }""", journal)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=2)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.25.exe", "version": "2.5.25", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        ok(pg.evaluate(SEED, [DATA, {}]) > 0, "the made-up company, its Tally payroll, the cloud, the night and the bridge faked"); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)

        print("== 1. Step 1: the three ways in, upload, keep, folded")
        ok(step(pg) == "1" and states(pg) == ["now", "later", "later"] and pg.locator("[data-sheet-in]").count() == 1 and pg.locator("[data-manual]").count() == 1 and pg.locator("[data-same-last]").count() == 1,
           "the stepper (1 now) and the three ways in: Upload salary sheet, Enter by hand, Same as last month")
        ok("October 2026 from Tally’s payroll voucher 45" in txt(pg, "[data-same-from]") and not pg.locator("[data-same-last]").is_disabled(), "nothing kept yet: Same as last month copies Tally's last payroll voucher (45) (%s)" % txt(pg, "[data-same-from]"))
        pg.set_input_files("[data-sheet-in]", FILE); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 300)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read] [data-keep]", timeout=10000); settle(pg)
        ok(step(pg) == "1" and "8 employees" in txt(pg, "[data-step=read]"), "read with the layout just saved: 8 employees, Keep with the books")
        pg.click("[data-keep]"); settle(pg, 700)
        fo = txt(pg, "[data-step-done='1']")
        ok(pg.locator("[data-step-done='1']").count() == 1 and "Nov-2026 Payment Sheet.csv" in fo and "read with your saved layout (Basic, Special Allowance, HRA)" in fo, "step 1 folded: the file, read with your saved layout (%s)" % fo[:160])
        ok("Employees" in fo and "Gross" in fo and "Net pay" in fo and pg.locator("[data-see-employees]").count() == 1 and pg.locator("[data-upload-another]").count() == 1 and pg.locator("[data-change='1']").count() == 1,
           "Employees / Gross / Net pay, See employees, Upload another sheet, Change")
        ok(inr2(SUM("gross")) in fo and inr2(SUM("net")) in fo, "the figures: gross %s, net %s" % (inr2(SUM("gross")), inr2(SUM("net"))))
        pg.click("[data-see-employees]"); settle(pg, 200)
        ok(pg.locator("[data-step-done='1'] [data-employees='8']").count() == 1, "See employees: the 8 employees")
        pg.click("[data-see-employees]")
        ok(step(pg) == "2" and states(pg)[0] == "done", "the stepper: 1 done, 2 now (%s)" % states(pg))

        print("== 2. Step 2: one table, each earning its own pay head, Dr = Cr")
        v = vals(pg)
        ok(list(v.keys()) == list(MAPPED.keys()), "8 lines, in order: Basic, Special Allowance, HRA, PF, TDS, PT, GMC, Net pay (%s)" % list(v.keys()))
        ok(v["earn:Basic"] == "Basic Pay" and v["net"] == "Salary Payable" and v["earn:HRA"] == "" and v["ded:GMC"] == "GMC" and v["tds"] == "Income Tax", "prefilled from the earlier picks and Tally's pay heads; HRA to pick (%s)" % v)
        sides = pg.evaluate("() => Array.from(document.querySelectorAll('[data-line]')).map((r) => r.getAttribute('data-side')).join('')")
        ok(sides == "drdrdrcrcrcrcrcr", "earnings Dr, deductions and the net Cr (%s)" % sides)
        tot = txt(pg, "[data-match-totals]")
        ok("Debit equals credit" in tot and tot.count(inr2(SUM("gross"))) == 2, "the totals row: Debit equals credit, Dr and Cr (%s)" % tot)
        ok(pg.locator("[data-save-match]").is_disabled() and "Pick the Tally ledger for HRA" in txt(pg, "[data-match-why]"), "Save matching off, saying why (%s)" % txt(pg, "[data-match-why]"))
        og = pg.evaluate("() => { const s = document.querySelector('[data-line-pick=\"earn:HRA\"]'); return Array.from(s.querySelectorAll('optgroup')).map((g) => [g.label, Array.from(g.querySelectorAll('option')).map((o) => o.textContent)]); }")
        ok(og[0][0] == "Earning pay heads and expense ledgers" and og[0][1][:3] == ["Basic Pay", "House Rent Allowance", "Special Allowance"] and "Income Tax" not in og[0][1] and og[1][0] == "All ledgers" and any(o.startswith("Use “Salary Payable” anyway (under ") for o in og[1][1]),
           "the dropdown: the right kind first (earning pay heads, then expense ledgers), then every ledger as “Use X anyway (under group)” (%s)" % [g[1][:4] for g in og])
        pg.select_option("[data-line-pick='earn:HRA']", "House Rent Allowance"); settle(pg, 200)
        pg.select_option("[data-line-pick='pt']", "Income Tax"); settle(pg, 200)
        ok(pg.locator("[data-save-match]").is_disabled() and "“Income Tax” is picked for both TDS and Professional tax" in txt(pg, "[data-match-why]"), "one ledger for two heads: said, Save off (%s)" % txt(pg, "[data-match-why]"))
        pg.select_option("[data-line-pick='pt']", "Professional Tax"); settle(pg, 200)
        ok(not pg.locator("[data-save-match]").is_disabled() and prims(pg) == ["Save matching"], "fixed: Save matching the one primary (%s)" % prims(pg))
        before = vals(pg)
        pg.click("[data-post-as=journal]"); settle(pg, 300)
        ok(vals(pg) == before and pg.get_attribute("[data-post-as=journal]", "aria-pressed") == "true", "Post as Journal: the same table, every line as it was")
        ok(pg.locator("[data-employer-add]").count() == 1 and "Not in this entry: Employer Cont PF" in txt(pg, "[data-employer-note]"), "Journal: the employer's PF not in this entry, with “Add them to this entry”")
        pg.click("[data-employer-add]"); settle(pg, 300)
        v2 = vals(pg)
        ok(v2.get("er:pf:dr") == "Employer PF Contribution" and v2.get("er:pf:cr") == "PF Employee 12%" and "Debit equals credit" in txt(pg, "[data-match-totals]"), "added: Dr Employer PF Contribution, Cr the PF payable; still Dr = Cr (%s)" % {k: v2.get(k) for k in ("er:pf:dr", "er:pf:cr")})
        shot(pg, "journal", "[data-step=match]")
        pg.click("[data-employer-off]"); settle(pg, 200)
        pg.click("[data-post-as=tally]"); settle(pg, 300)
        ok(vals(pg) == before, "back to Payroll voucher: unchanged")
        pg.click("[data-save-match]"); settle(pg, 600)
        co = F(pg, "co")
        ok(co["payrollLines"] and list(co["payrollLines"].keys())[:8] == list(MAPPED.keys()) and co["payrollLines"] == MAPPED and co["payrollLinesInfo"]["method"] == "tally" and co["payrollMethod"]["value"] == "tally",
           "Save matching: kept on the client, the table's order, the method (%s)" % co["payrollLines"])
        ok(pg.locator("[data-step-done='2']").count() == 1 and "8 lines, Dr = Cr · Payroll voucher" in txt(pg, "[data-step-done='2']") and step(pg) == "3", "step 2 folded: “8 lines, Dr = Cr · Payroll voucher”; step 3 now")

        print("== 3. Step 3: ready to post (every employee's pay heads in Tally's history)")
        pg.evaluate("(n) => { const al = S.books.payroll.allocs; n.forEach((e) => al.push({guid: 'pv1', day: '2026-10-31', head: 'PF Employee 12%', employee: e, amt: 100, tmp: true})); render(); return true; }", NOPF)
        pg.wait_for_selector("[data-checks]", timeout=10000); settle(pg, 400)
        ck = pg.evaluate("() => Array.from(document.querySelectorAll('[data-check]')).map((x) => [x.getAttribute('data-check'), x.getAttribute('data-ok'), x.textContent])")
        ok([c[0] for c in ck] == ["employees", "payheads", "drcr", "posted", "bridge"] and all(c[1] == "yes" for c in ck), "the checklist: employees, pay heads, Dr = Cr, not posted before, the posting bridge, all ✓ (%s)" % [c[2] for c in ck])
        ok(not any("MADEUP" in c[2] for c in ck) and "MADEUP" not in txt(pg, "[data-step=post]"), "no computer names on the page")
        ok(txt(pg, "[data-approve]") == "Post November salary to Tally" and prims(pg) == ["Post November salary to Tally"], "ONE primary button: “Post November salary to Tally” (%s)" % prims(pg))
        un = txt(pg, "[data-post-under]")
        ok("FinCom makes November’s entry, checks it again, then posts." in un and "Daily Check’s own builder" not in un and "One payroll voucher, 8 employees, ₹" + inr2(SUM("net")) + " to Salary Payable" in un and "voucher number" in un, "no entry yet: said it is made first; one voucher, 8 employees, the net to Salary Payable (%s)" % un)
        ok(states(pg) == ["done", "done", "now"] and "Ready" in txt(pg, "[data-pr-step='3']"), "the stepper: 1 and 2 done, 3 Ready")
        shot(pg, "ready", "[data-pr-steps]")
        pg.evaluate("() => { const p = S.books.payroll; p.allocs = p.allocs.filter((a) => !a.tmp); render(); return true; }"); settle(pg, 500)
        print("== 3. Step 3: Tally needs something first")
        pg.wait_for_selector("[data-fix-title]", timeout=10000); settle(pg, 300)
        ok(txt(pg, "[data-fix-title]") == "Tally may refuse 3 employees: PF isn’t in their past payroll entries", "the Fix screen's title: no claim of certainty (%s)" % txt(pg, "[data-fix-title]"))
        ok("past payroll entries" in txt(pg, ".pr-fix-intro .pr-lead") and "salary details have no" not in txt(pg, ".pr-fix-intro .pr-lead"), "the words under it: what FinCom read (past payroll entries), not Tally's salary details (%s)" % txt(pg, ".pr-fix-intro .pr-lead")[:160])
        ok(pg.locator("[data-fix-choice=added] input").is_checked() and txt(pg, "[data-fix-choice=added] b") == "I’ve added PF for them in Tally: post all 8", "the first choice chosen: “I’ve added PF for them in Tally: post all 8” (%s)" % txt(pg, "[data-fix-choice=added] b"))
        fl = txt(pg, "[data-fix-list]")
        ok(all(n in fl for n in NOPF) and "PF ₹1,800.00" in fl and "No PF" in fl and "Arjun" not in fl, "the 3 employees, PF on the sheet, “No PF” in Tally")
        ok(states(pg)[2] == "attention" and "Tally needs something first" in txt(pg, "[data-pr-step='3']"), "the stepper: step 3 needs attention")
        ok(pg.locator("[data-fix-choice]").count() == 3 and "Post all 8 employees to Tally" == txt(pg, "[data-approve]"), "three choices; the first chosen: “Post all 8 employees to Tally”")
        pg.click("[data-fix-choice=part]"); settle(pg, 200)
        partNet = SUM("net", [r for r in ROWS if r["name"] not in NOPF])
        ok(txt(pg, "[data-approve]") == "Post 5 employees now" and "(net ₹" + inr2(partNet) + ")" in txt(pg, "[data-fix-choice=part]"), "b: “Post 5 employees now”, the 5's net said (₹%s)" % inr2(partNet))
        pg.click("[data-fix-choice=journal]"); settle(pg, 200)
        ok(txt(pg, "[data-approve]") == "Post November as a journal", "c: “Post November as a journal”")
        pg.click("[data-fix-choice=added]"); settle(pg, 200)
        shot(pg, "fix", "[data-step=post]")
        pg.evaluate("() => { S.account.me.role = 'staff'; render(); return true; }"); settle(pg, 500)
        ok(pg.locator("[data-fix-choice=journal] input").is_disabled() and "Only the owner can switch a month to a journal." in txt(pg, "[data-fix-off=journal]") and not pg.locator("[data-approve]").is_disabled(), "staff: the journal choice off, saying why; posting open")
        pg.evaluate("() => { S.account.me.role = 'viewer'; render(); return true; }"); settle(pg, 500)
        ok(pg.locator("[data-approve]").is_disabled() and "Only the owner or staff can post." in txt(pg, "[data-approve-why]"), "a viewer: Post off, saying why (%s)" % txt(pg, "[data-approve-why]"))
        pg.evaluate("() => { S.account.me.role = 'owner'; render(); return true; }"); settle(pg, 500)
        print("   a) post all; Tally refuses: back here with Tally's words (the entry made first by the same button)")
        pg.evaluate("() => { window.__f.answer = \"Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Rohan Madeup' does not exist!\"; return true; }")
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=20000); settle(pg, 600)
        fn = F(pg, "fn")
        if not (len(fn) == 1 and "entry_claim" in F(pg, "rpc")): print("   (debug) fn=%s rpc=%s toasts=%s post=%s" % (fn, F(pg, "rpc"), F(pg, "toasts")[-3:], txt(pg, "[data-step=post]")[:900]))
        ok(len(fn) == 1 and fn[0].get("action") == "payroll_now" and fn[0].get("press") is True and "entry_claim" in F(pg, "rpc"), "no entry yet: the one button made it (payroll_now) and then posted (claimed)")
        ok(F(pg, "pushes") >= 1 and F(pg, "cloudCo") and F(pg, "cloudCo").get("payrollLines") == MAPPED, "the matching sent to FinCom's cloud and read back there before the entry was made")
        ok(pg.locator("[data-fix-title]").count() == 1 and "Tally refused" in txt(pg, "[data-fix-tally]") and "Rohan Madeup" in txt(pg, "[data-fix-tally]"), "refused: the Fix screen again, with Tally's words (%s)" % txt(pg, "[data-fix-tally]")[:120])
        ok(F(pg, "entry")["state"] == "ready", "the entry released, ready again")
        print("   b) the other 5 now, these 3 later; first the claim refused (someone else posting)")
        pg.evaluate("() => { window.__f.answer = 'ok'; window.__f.posts = []; window.__f.claimNo = true; return true; }")
        pg.click("[data-fix-choice=part]"); settle(pg, 200)
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=20000); settle(pg, 600)
        held0 = [d for d in F(pg, "items").values() if d.get("heldBack") and not d.get("removed")]
        ok(not F(pg, "posts") and not held0 and pg.locator("[data-waiting]").count() == 0 and pg.locator("[data-fix-title]").count() == 1 and "Someone else is posting" in txt(pg, "[data-step=post]"),
           "claim refused: nothing posted, nobody left “waiting for Tally”, the Fix screen as it was, the reason said (%d held)" % len(held0))
        pg.evaluate("() => { window.__f.claimNo = false; return true; }")
        pg.click("[data-fix-choice=part]"); settle(pg, 200)
        pg.evaluate(GATE); pg.click("[data-approve]")
        try: pg.wait_for_selector("[data-waiting]", timeout=20000)
        except Exception: print("   (debug) %s %s" % (F(pg, "toasts")[-2:], txt(pg, "[data-step=post]")[-900:]))
        settle(pg, 600)
        posts = F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        e1 = emps_of(posts[0]) if posts else []
        ok(len(vp) == 1 and len(e1) == 5 and not set(e1) & set(NOPF) and "part 1 of 2" in vp[0]["xml"] and vp[0]["id"].endswith("-p1"), "one voucher of the 5 (part 1 of 2, p1); none of the 3 in it")
        ok(F(pg, "entry")["state"] == "ready" and "entry_approved" not in F(pg, "rpc"), "the month not done: its entry ready again, not approved")
        held = [d for d in F(pg, "items").values() if d.get("heldBack")]
        ok(len(held) == 1 and held[0]["id"].endswith("-p2") and held[0]["parts"] == 2 and held[0]["state"] == "waiting", "the 3 kept as the month's last part (p2), waiting for Tally, in FinCom's cloud")
        wt = txt(pg, "[data-waiting]")
        ok("5 employees posted to Tally (voucher 101)" in wt and "3 employees waiting for Tally" in wt and all(n in wt for n in NOPF) and txt(pg, "[data-approve]") == "Post these 3 employees", "said: 5 posted (voucher 101), the 3 waiting; one click: “Post these 3 employees” (%s)" % wt[:140])
        ok(states(pg)[2] == "attention" and "3 employees waiting for Tally" in txt(pg, "[data-pr-step='3']"), "the stepper says the 3 waiting")
        shot(pg, "partial", "[data-step=post]")
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_selector("[data-posted]", timeout=20000); settle(pg, 600)
        posts = F(pg, "posts"); e2 = emps_of(posts[-1]) if len(posts) > 1 else []; vp = [v for x in posts for v in x.get("vouchers", [])]
        ok(len(vp) == 2 and sorted(e2) == sorted(NOPF) and vp[1]["id"].endswith("-p2") and "part 2 of 2" in vp[1]["xml"], "the 3 posted later as their own voucher (p2, part 2 of 2)")
        allp = e1 + e2
        ok(len(allp) == 8 and len(set(allp)) == 8, "nobody posted twice: 8 employees in the two vouchers, each once")
        # (next-fix-payroll-xml) the payable is the voucher's party, no ledger line: each voucher's net is minus its employees' sum
        nets = [round(-sum(float(a) for a in re.findall(r"<EMPLOYEESORTORDER>\d+</EMPLOYEESORTORDER>\n<AMOUNT>(-?[\d.]+)</AMOUNT>", v["xml"])), 2) for v in vp if "<PARTYLEDGERNAME>Salary Payable</PARTYLEDGERNAME>" in v["xml"]]
        ok(round(sum(nets), 2) == SUM("net") and nets[0] == partNet, "the two nets add up to the month's (%s = %s)" % (nets, SUM("net")))
        ok(F(pg, "entry")["state"] == "approved" and "voucher 101, 102" in txt(pg, "[data-posted]"), "posted: the month approved; Tally's voucher numbers said (%s)" % txt(pg, "[data-posted]")[:100])
        ok(states(pg) == ["done", "done", "done"], "the stepper: all done (%s)" % states(pg))
        shot(pg, "success", "[data-step=post]")
        # ux wave 1: posted with PF for the 3: the books read after the post have their PF; the Fix box never comes back
        pg.evaluate("(n) => { const al = S.books.payroll.allocs; n.forEach((e) => al.push({guid: 'pv-nov', day: '2026-11-30', head: 'PF Employee 12%', employee: e, amt: 1800})); render(); return true; }", NOPF); settle(pg, 800)
        ok(pg.locator("[data-fix-title]").count() == 0 and pg.locator("[data-posted]").count() == 1, "after the post (the books read again with the 3's PF): no “Tally may refuse” box, still posted")
        print("   c) as a journal instead: the same lines, one Dr line per earning")
        J = [{"ledger": "Basic Pay", "dr": SUM("basic")}, {"ledger": "Special Allowance", "dr": SUM("sa")}, {"ledger": "House Rent Allowance", "dr": SUM("hra")},
             {"ledger": "PF Employee 12%", "cr": SUM("pf")}, {"ledger": "Income Tax", "cr": SUM("tds")}, {"ledger": "Professional Tax", "cr": SUM("pt")}, {"ledger": "GMC", "cr": SUM("gmc")}, {"ledger": "Salary Payable", "cr": SUM("net")}]
        jv = {"type": "Journal", "kind": "payroll", "date": "20261130", "no": "", "party": "Salary Payable", "period": "202611", "book": "", "lines": J, "narration": "Salary for Nov 2026 as per the salary sheet (8 employees)"}
        # a fresh page: November kept and the matching saved (as the cloud has them), nothing of November in Tally yet
        kept = pg.evaluate("() => JSON.parse(JSON.stringify(S.books.salary))"); saved = F(pg, "co")
        pg.close(); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.25.exe", "version": "2.5.25", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        pg.evaluate(SEED, [DATA, {"salary": kept, "co": {"payrollLines": saved["payrollLines"], "payrollLinesInfo": saved["payrollLinesInfo"], "payrollMethod": saved["payrollMethod"], "payrollFormats": []}}]); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        pg.evaluate("(j) => { window.__f.journal = j; return true; }", jv)
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 800)
        ok(pg.locator("[data-step-done='1']").count() == 1 and pg.locator("[data-step-done='2']").count() == 1 and "Kept with the books" in txt(pg, "[data-step-done='1']"), "the month picked: kept with the books, steps 1 and 2 folded (%s)" % txt(pg, "[data-step-done='1']")[:80])
        pg.wait_for_selector("[data-fix-title]", timeout=10000); settle(pg, 300)
        def press():
            pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 800)
        # FinCom's cloud does not take the client's record: nothing made, nothing posted; the month's switch shown with its undo
        pg.evaluate("() => { window.__f.cloudDown = true; return true; }")
        pg.click("[data-fix-choice=journal]"); settle(pg, 200); press()
        ok(not F(pg, "fn") and not F(pg, "posts") and "could not save this client’s payroll settings to its cloud" in txt(pg, "[data-step=post]") and F(pg, "pushes") >= 1,
           "the cloud's copy not updated: no entry made, nothing posted, said plainly")
        ok(pg.locator("[data-once-undo] [data-once-off]").count() == 1 and "as a journal this month only" in txt(pg, "[data-once-undo]"), "the month's journal switch left on, shown with a one-click undo")
        pg.click("[data-once-undo] [data-once-off]"); settle(pg, 500)
        ok(not (F(pg, "co")["payrollJournal"] or {}).get("202611") and pg.locator("[data-fix-title]").count() == 1, "undone: November back to a payroll voucher, the Fix screen again")
        # the cloud's entry comes back as a payroll voucher though a journal was chosen: never sent as a voucher, made again on a press
        pg.evaluate("() => { window.__f.cloudDown = false; window.__f.forceTp = true; return true; }")
        pg.click("[data-fix-choice=journal]"); settle(pg, 200); press()
        ok(not F(pg, "posts") and "still a payroll voucher, not a journal, so nothing was sent" in txt(pg, "[data-step=post]") and pg.locator("[data-remake]").count() == 1 and "entry_claim" not in F(pg, "rpc"),
           "the entry made is still a payroll voucher: refused, nothing claimed or sent, “Make it again as a journal” offered")
        # (11-Dec-2026) pressed, and the cloud gives back "already" with the payroll voucher again: a plain next step, not a loop
        pg.evaluate("() => { window.__f.nowKind = 'already'; window.__f.fn = []; return true; }")
        pg.evaluate(GATE); pg.click("[data-remake]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 800)
        pw = txt(pg, "[data-step=post]"); nf = [x for x in F(pg, "fn") if x.get("action") == "payroll_now"]
        ok(nf and nf[-1].get("press") is True and not F(pg, "posts") and "entry_claim" not in F(pg, "rpc")
           and "FinCom’s cloud still has the payroll voucher for Nov 2026. Press Make it again once more; if it stays, tell support." in pw
           and "still a payroll voucher, not a journal" not in pw and pg.locator("[data-remake]").count() == 1,
           "made again, still the payroll voucher (already): nothing sent, a plain next step said, Make it again still offered (%s)" % pw[:240])
        pg.evaluate("() => { window.__f.forceTp = false; window.__f.nowKind = null; return true; }")
        pg.evaluate(GATE); pg.click("[data-remake]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 800)
        co = F(pg, "co"); posts = F(pg, "posts"); jx = (posts[-1]["vouchers"][0].get("xml", "") if posts and posts[-1].get("vouchers") else "")
        ok(co["payrollJournal"] and "202611" in co["payrollJournal"] and F(pg, "fn") and F(pg, "fn")[-1].get("action") == "payroll_now", "November set as a journal (this month only), its entry made first")
        drl = re.findall(r"<LEDGERNAME>([^<]*)</LEDGERNAME>\s*<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>", jx)
        ok(sorted(drl) == ["Basic Pay", "House Rent Allowance", "Special Allowance"], "the journal posted with one Dr line per earning, each to its own ledger (%s) %s" % (drl, txt(pg, "[data-step=post]")[:200] if not drl else ""))
        ok(pg.locator("[data-posted]").count() == 1 and "voucher" in txt(pg, "[data-posted]") and F(pg, "entry")["state"] == "approved", "posted: Tally's voucher number said (%s)" % txt(pg, "[data-posted]")[:90])
        ok(pg.locator("[data-step-done='2']").count() == 1 and "Journal, Nov 2026 only" in txt(pg, "[data-step-done='2']"), "step 2 says a journal for November only (%s)" % txt(pg, "[data-step-done='2']"))

        print("== 4. read-only reasons; Enter by hand; Same as last month")
        reset_month(pg)
        pg.evaluate("() => { S.account.me.role = 'viewer'; render(); return true; }"); settle(pg, 600)
        if pg.locator("[data-change='2']").count(): pg.click("[data-change='2']"); settle(pg, 300)
        ok(pg.locator("[data-post-as=journal]").is_disabled() and "Only the owner changes this." in txt(pg, "[data-post-as-why]"), "a viewer: Post as off, “Only the owner changes this.”")
        ok(pg.locator("[data-line-pick]").first.is_disabled(), "a viewer: the dropdowns read-only")
        ok(pg.locator("[data-approve]").count() == 0 or pg.locator("[data-approve]").is_disabled(), "a viewer: nothing to post")
        if pg.locator("[data-approve]").count(): ok("Only the owner or staff can post." in txt(pg, "[data-approve-why]"), "a viewer: Post off, saying why (%s)" % txt(pg, "[data-approve-why]"))
        pg.evaluate("() => { S.account.me.role = 'staff'; render(); return true; }"); settle(pg, 600)
        if pg.locator("[data-fix-choice=journal]").count():
            ok(pg.locator("[data-fix-choice=journal] input").is_disabled() and "Only the owner can switch a month to a journal." in txt(pg, "[data-fix-off=journal]"), "staff: the journal choice off, saying why")
        pg.evaluate("() => { S.account.me.role = 'owner'; render(); return true; }"); settle(pg, 500)
        # by hand, for October
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 400)
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]", timeout=8000); settle(pg, 300)
        hd = pg.evaluate("() => Array.from(document.querySelectorAll('[data-step=manual] thead th')).map((t) => t.textContent)")
        ok(hd[2:5] == ["Basic", "Special Allowance", "HRA"] and "GMC" in hd and pg.locator("datalist#pr-emps option").count() == 8, "the by-hand table: a column per head of the step 2 table; Tally's 8 employees offered (%s)" % hd)
        pg.fill("[aria-label='Employee row 1']", "Asha Verma"); pg.fill("[aria-label='Basic row 1']", "20000"); pg.fill("[aria-label='Special Allowance row 1']", "5000"); pg.fill("[aria-label='HRA row 1']", "8000")
        pg.fill("[aria-label='PF row 1']", "1800"); pg.fill("[aria-label='PT row 1']", "200"); settle(pg, 200)
        ok(pg.get_attribute("[aria-label='Net row 1']", "data-net-live") == "31,000.00" and "₹31,000" in txt(pg, "[data-net-total]"), "the net worked out as typed (31,000.00)")
        fits = pg.evaluate("() => { const i = document.querySelector('[aria-label=\"Net row 1\"]'), c = document.createElement('canvas').getContext('2d'), st = getComputedStyle(i); c.font = st.font; return c.measureText(i.placeholder).width + parseFloat(st.paddingLeft) + parseFloat(st.paddingRight) <= i.clientWidth + 1; }")
        ok(fits, "the Net box shows the whole figure (31,000.00 not cut)")
        pg.click("[data-add-row]"); pg.fill("[aria-label='Employee row 2']", "Meera Iyer"); pg.fill("[aria-label='Basic row 2']", "15000"); settle(pg, 200)
        ok(pg.locator("[data-entry-row]").count() == 2 and "₹46,000" in txt(pg, "[data-net-total]"), "a row added, the totals add up")
        shot(pg, "by-hand", "[data-step=manual]")
        pg.click("[data-remove-row='1']"); settle(pg, 200)
        ok(pg.locator("[data-entry-row]").count() == 1 and "₹31,000" in txt(pg, "[data-net-total]"), "a row removed")
        n0 = len(F(pg, "posts"))
        pg.click("[data-manual-done]"); pg.wait_for_selector("[data-step=read] [data-keep]", timeout=8000); settle(pg, 300)
        ok("Typed in" in txt(pg, "[data-step=read]"), "Done: the same month record a sheet makes, to keep (Typed in)")
        pg.click("[data-keep]"); settle(pg, 700)
        ok(pg.locator("[data-step-done='1']").count() == 1 and "Typed in by hand" in txt(pg, "[data-step-done='1']") and step(pg) in ("2", "3"), "kept through Keep with the books; step 1 folded “Typed in by hand”")
        # same as last month, for December: November's kept month copied
        pg.fill("[data-sheet-month] input", "2026-12"); settle(pg, 400)
        ok("copies November 2026, kept with the books" in txt(pg, "[data-same-from]"), "December: Same as last month copies November 2026 (%s)" % txt(pg, "[data-same-from]"))
        # something typed for December first: the copy asks before replacing it
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]", timeout=8000); pg.fill("[aria-label='Employee row 1']", "Karan Joshi"); settle(pg, 200)
        pg.click("[data-manual-cancel]"); settle(pg, 300)
        pg.click("[data-same-last]"); pg.wait_for_selector("#confirmBox [data-cbx=no]", timeout=8000)
        ok("Replace what you typed for December 2026?" in txt(pg, "#confirmBox"), "typed rows for December: asked first (%s)" % txt(pg, "#confirmBox")[:90])
        pg.click("#confirmBox [data-cbx=no]"); settle(pg, 300)
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]", timeout=8000); settle(pg, 200)
        ok(pg.input_value("[aria-label='Employee row 1']") == "Karan Joshi" and pg.locator("[data-copied]").count() == 0, "Cancel: what was typed is kept")
        pg.click("[data-manual-cancel]"); settle(pg, 300)
        pg.click("[data-same-last]"); pg.wait_for_selector("#confirmBox [data-cbx=yes]", timeout=8000); pg.click("#confirmBox [data-cbx=yes]")
        pg.wait_for_selector("[data-step=manual]", timeout=8000); settle(pg, 300)
        ok(txt(pg, "[data-copied]") == "Copied from November 2026 (kept with the books). Change any figure." and pg.locator("[data-entry-row]").count() == 8, "said plainly where it came from; the 8 employees ready to change (%s)" % txt(pg, "[data-copied]"))
        pg.fill("[aria-label='Basic row 1']", "31000"); settle(pg, 200)
        pg.click("[data-manual-done]"); pg.wait_for_selector("[data-step=read] [data-keep]", timeout=8000); settle(pg, 300)
        ok("Copied from November 2026" in txt(pg, "[data-step=read]") and pg.locator("[data-keep]").count() == 1, "the copy goes through Keep with the books and its checks")
        pg.click("[data-keep]"); settle(pg, 700)
        ok(len(F(pg, "posts")) == n0 and not any(f.get("ym") == "202612" for f in F(pg, "fn")), "nothing posted, nothing made, without Post")
        dec = pg.evaluate("() => S.books.salary.filter((r) => r.month === '202612').map((r) => [r.name, r.earn.Basic || 0])")
        ok(len(dec) == 8 and dec[0][1] == 31000, "December kept with the figure changed (%s)" % dec[:1])
        ok(len([x for x in prims(pg) if x]) <= 1, "never two primary buttons (%s)" % prims(pg))

        print("== 5. a client set up before the table; part 1 in two vouchers, the second refused")
        pg.close(); pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.25.exe", "version": "2.5.25", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        old = {"payrollMethod": {"value": "tally", "by": "Made-up Person", "at": "2026-11-01T10:00:00Z", "from": "set"}, "payrollPayable": "Salary Payable",
               "payHeadPlan": {"earn:Basic": "Basic Pay", "earn:Special Allowance": "Special Allowance", "earn:HRA": "House Rent Allowance", "pfEmp": "PF Employee 12%", "tds": "Income Tax", "pt": "Professional Tax", "ded:GMC": "GMC"}, "payrollFormats": []}
        pg.evaluate(SEED, [DATA, {"salary": kept, "co": old}]); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        # Vikram Das is in a cost category of his own in Tally: the 5 posted now go as two vouchers
        pg.evaluate("() => { const e = S.books.payroll.employees.find((x) => x.name === 'Vikram Das'); e.category = 'Branch B'; render(); return true; }")
        pg.wait_for_selector("[data-step-done='2']", timeout=10000); settle(pg, 600)
        co = F(pg, "co")
        ok("Matching taken from your earlier settings" in txt(pg, "[data-step-done='2']") and co and co["payrollLines"] == MAPPED and co["payrollLinesInfo"]["from"] == "earlier" and step(pg) == "3",
           "earlier settings (method and pay head picks, no table saved): the table taken from them and saved, said; straight to Post (%s)" % txt(pg, "[data-step-done='2']")[:120])
        pg.wait_for_selector("[data-fix-title]", timeout=10000); settle(pg, 300)
        pg.evaluate("() => { window.__f.failIds = ['-p2']; return true; }")
        pg.click("[data-fix-choice=part]"); settle(pg, 200)
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 900)
        posts = F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        held = [d for d in F(pg, "items").values() if d.get("heldBack") and not d.get("removed")]
        ok(len(vp) == 2 and vp[0]["id"].endswith("-p1") and vp[1]["id"].endswith("-p2") and "part 1 of 3" in vp[0]["xml"] and emps_of({"vouchers": [vp[1]]}) == ["Vikram Das"], "part 1 went as two vouchers (p1, p2 for Branch B); p2 refused")
        ok(len(held) == 1 and held[0]["id"].endswith("-p3") and sorted(held[0]["heldBack"].get("names") or []) == sorted(NOPF), "a part-1 voucher posted: the 3 held back kept, with their part id (p3)")
        wt = txt(pg, "[data-waiting]")
        ok("3 employees waiting for Tally" in wt and "Not posted yet (Tally refused their voucher): Vikram Das" in wt and txt(pg, "[data-approve]") == "Post these 4 employees", "said: 3 waiting, Vikram's voucher refused; “Post these 4 employees” (%s)" % wt[:200])
        pg.evaluate("() => { window.__f.failIds = []; return true; }")
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 900)
        posts = F(pg, "posts"); okv = [v for x in posts for v in x.get("vouchers", []) if not (v is vp[1])]
        got = [n for v in [x for x in posts] for n in emps_of(v)]
        okn = emps_of({"vouchers": [vp[0]]}) + [n for x in posts[2:] for n in emps_of(x)]
        ok(len(posts) == 4 and sorted(okn) == sorted(e[1] for e in EMP) and len(set(okn)) == 8, "the 4 posted later, only them: every employee in Tally once (%s)" % okn)
        ok(F(pg, "entry")["state"] == "approved" and pg.locator("[data-posted]").count() == 1, "the month approved, posted")
        ok(len([x for x in prims(pg) if x]) <= 1, "never two primary buttons")
        ctx.close(); br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error %s" % errors[:2])
print("\nrun_payroll_redesign: %s (%d failed)" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
