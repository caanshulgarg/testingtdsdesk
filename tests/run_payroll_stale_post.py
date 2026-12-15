"""python3 tests/run_payroll_stale_post.py - next-fix-pay-stale (14-Dec-2026, the owner posting November): the night made
November's entry from the salary sheet kept then (sheet A); the owner uploaded the sheet again (sheet B, other figures) and
pressed "Post all 8 employees to Tally" on the Fix screen ("I've added PF for them in Tally"). It said "Not posted: Changed
since last night. Run again." and stopped. Now the same press makes FinCom's copy of the month again from the sheet kept now
(the matching saved to the cloud, payroll_now with press, the entry read again), checks it is the sheet shown, and posts,
with the choice made carried through, once; never "Run again". In the built app (TDSDESK_SITE, default app/dist-test), on the
made-up books, sheet and Tally payroll of run_payroll_redesign.py; FinCom's cloud, payroll_now, the bridge and Tally faked.
Every name and figure is invented.
  1. Post all (I've added PF): the entry made from sheet A, sheet B kept (gross +1,000): remade and posted in one press, the
     XML posted is sheet B's, the progress words said, no "Run again"
  2. "Post 5 now, 3 later": the same, the 5 posted (part 1 of 2), the 3 waiting
  3. the cloud's copy still sheet A after the remake (its books not sent): what differs said plainly (gross both ways),
     nothing claimed or posted, no "Run again"
  3b. the cloud keeps two rows typed by hand for November besides the sheet (staging, 14-Dec-2026): named with their amounts
     and "typed in by hand", nothing sent or removed by itself; two buttons: remove them from FinCom's copy, or keep them
  3c. Remove: only the rows still as shown are removed (by id; one edited in the cloud since is left and said), then the
     month is remade and posted in the same press; the one left is offered again and goes the same way
  3d. Keep them in November: asked first (the new count, gross and net against the sheet's); added to this copy's month and
     the page's sheet; the month posts with them
  3e. (N1) an employee typed again under another name (same code): named as looking like the sheet's, never kept; Remove
     suggested; Keep keeps the other and removes the look-alike, said in the confirm; posted with that employee once
  3f. (N1) the month held as one list in the cloud, its extra row a look-alike: said, nothing offered that posts it
  3g. (N2) Remove and Keep change nothing while the entry is being posted, or part of the month is in Tally
  4. part of the month already in Tally (the 5) and the sheet changed since: refused, nothing made again, nothing posted
STALE_PORT (8491)."""
import os, sys, json, subprocess, threading, functools, http.server, tempfile, re
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("STALE_PORT") or 8491)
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
# ---------------------------------------------------------------- the browser
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const [L] = JSON.parse(process.argv[1]);
process.stdout.write(JSON.stringify({ books: booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: L })) }));
"""
DATA = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS, json.dumps([LEDGERS])], cwd=HERE, capture_output=True, text=True, check=True).stdout)
DATA.update({"heads": HEADS, "nopf": NOPF, "ai": AI, "emps": [e[1] for e in EMP]})
tmp = tempfile.mkdtemp(prefix="payroll-stale-"); FILE = os.path.join(tmp, "Nov-2026 Payment Sheet.csv"); open(FILE, "w").write(CSV)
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
    // (next-payroll-easy) F.refuse: the employees Tally refuses by name (the one press then posts the others)
    const bad = (v) => (F.refuse || []).filter((n) => v.xml.includes("<EMPLOYEENAME>" + n + "</EMPLOYEENAME>")), rf = (v) => "Tally's reply: created 0 of 1, exceptions " + bad(v).length + ": " + bad(v).map((n) => "Cost Centre '" + n + "' does not exist!").join(" | ");
    const vs = (pl.vouchers || []).map((v) => bad(v).length ? {id: v.id, ok: false, state: "unknown", created: 0, exceptions: bad(v).length, refusedByTally: true, reason: rf(v), message: rf(v)} : F.answer === "ok" && !F.failIds.some((x) => v.id.endsWith(x)) ? {id: v.id, ok: true, created: 1, vchId: String(++F.vno), word: "In Tally (verified)"}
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

# FinCom's cloud: its own salary items (F.cloudItems: {item, seq, updated_at, data, deleted}), else F.cloudSal, else the books
# here; payroll_now makes the entry from the cloud's rows; save_book_items removes a salary item (soft: deleted, seq moves on)
PATCH = """() => { const F = window.__f, fn0 = Cloud.fn; F.salDels = [];
  const live = () => F.cloudList || (F.cloudItems ? F.cloudItems.filter((x) => !x.deleted).map((x) => x.data) : F.cloudSal);
  Cloud.fn = async (name, body) => { const bz = document.querySelector('[data-busy]'); (F.fnBusy = F.fnBusy || []).push(bz ? bz.textContent : null);
    await new Promise((r) => setTimeout(r, 250));   // the cloud takes a moment
    if (name === "assistant-night" && body.action === "payroll_now" && live()) {
      const keep = S.books.salary; S.books.salary = JSON.parse(JSON.stringify(live())); try { return await fn0(name, body); } finally { S.books.salary = keep; } }
    return fn0(name, body); };
  const items = () => F.cloudItems || (F.cloudSal || S.books.salary).map((r, i) => ({item: "#s" + i, seq: 1, updated_at: "2026-12-14T01:00:00Z", data: Object.assign({id: "s" + i}, r), deleted: false}));
  const api0 = Cloud.api; Cloud.api = async (path, o) => { path = String(path);
    if (path.startsWith("client_book_items") && /key=eq\.salary/.test(path)) {
      const p = decodeURIComponent(path), m = /item=in\.\((.*)\)/.exec(p);
      if (F.cloudList) return m ? [] : [{item: "", ord: null, data: F.cloudList, deleted: false, seq: 1, updated_at: ""}];
      if (m) { const want = m[1].split(",").map((x) => x.replace(/^"|"$/g, "")); return items().filter((x) => want.includes(x.item)).map((x) => ({item: x.item, seq: x.seq, updated_at: x.updated_at, deleted: x.deleted})); }
      return [{item: "", ord: null, data: {$t: "arr"}, deleted: false, seq: 1, updated_at: ""}].concat(items().filter((x) => !x.deleted).map((x, i) => ({item: x.item, ord: i, data: x.data, deleted: false, seq: x.seq, updated_at: x.updated_at}))); }
    if (path === "rpc/save_book_items" && o && o.body && (o.body.p_items || []).some((x) => x.k === "salary")) {
      (o.body.p_items || []).forEach((x) => { if (x.k !== "salary") return; F.salDels.push(x.i); const it = (F.cloudItems || []).find((y) => y.item === x.i); if (it && x.del) { it.deleted = true; it.seq += 100; } });
      return {ok: true, items: []}; }
    return api0(path, o); };
  return true; }"""
# two rows typed by hand for November in FinCom's cloud only (made-up employees Tally has, with their Basic pay history)
HAND = """(mode) => { const F = window.__f, rs = JSON.parse(JSON.stringify(S.books.salary)), p = S.books.payroll;
  [['Kavya Madeup', 'e90'], ['Dev Example', 'e91']].forEach(([n, g]) => { if (!p.employees.some((e) => e.name === n)) { p.employees.push({guid: g, name: n, parent: 'Staff', category: 'Primary Cost Category', group: false, pan: '', joined: '', left: '', designation: '', gone: false});
    p.allocs.push({guid: 'pv1', day: '2026-10-31', head: 'Basic Pay', employee: n, amt: -1000}); } });
  const hand = (n, net, id) => Object.assign({}, rs.find((r) => r.month === '202611'), {id, name: n, code: '', gross: net, net, tds: 0, profTax: 0, pf: 0, esi: 0, pfEr: 0, esiEr: 0, earn: {Basic: net}, ded: {}, otherDed: 0, src: 'manual'});
  F.cloudItems = rs.map((r, i) => ({item: '#s' + i, seq: 10 + i, updated_at: '2026-12-14T01:00:00Z', data: Object.assign({id: 's' + i}, r), deleted: false}))
    .concat([{item: '#hand-k', seq: 90, updated_at: '2026-12-01T09:00:00Z', data: hand('Kavya Madeup', 39000, 'hand-k'), deleted: false}, {item: '#hand-d', seq: 91, updated_at: '2026-12-01T09:05:00Z', data: hand('Dev Example', 39869, 'hand-d'), deleted: false}]);
  // (re-review N1) "renamed": Arjun Mehta (E04) typed by hand again as "Arjun M", same code, instead of Dev Example
  if (mode === 'renamed' || mode === 'list') { const d = F.cloudItems.find((x) => x.item === '#hand-d'); d.item = '#hand-a'; d.data = Object.assign(hand('Arjun M', 39000, 'hand-a'), {code: 'E04'}); }
  if (mode === 'list') { F.cloudList = F.cloudItems.filter((x) => x.item !== '#hand-k').map((x) => x.data); F.cloudItems = null; }
  render(); return true; }"""
# sheet B: Arjun Mehta's basic, gross and net each 1,000 more (the sheet uploaded again)
BUMP = """(d) => { const rs = S.books.salary.filter((r) => r.month === '202611'), r = rs.find((x) => /Arjun/.test(x.name));
  const bump = (o) => { for (const k of Object.keys(o || {})) if (/Basic/.test(k)) { o[k] = (Number(o[k]) || 0) + d; return true; } return false; };
  const did = bump(r.earn) || bump(r.earnings) || bump(r.heads);
  r.gross = (Number(r.gross) || 0) + d; r.net = (Number(r.net) || 0) + d; if (r.basic != null) r.basic = (Number(r.basic) || 0) + d; render(); return did ? Object.keys(r) : ['no earn', Object.keys(r), r]; }"""
def night(pg):
    "the night's entry, made from the sheet kept now (sheet A), as payroll_now makes it"
    pg.evaluate("() => Cloud.fn('assistant-night', {action: 'payroll_now', client_id: 'c1', ym: '202611'}).then(() => { window.__f.fn = []; window.__f.rpc = []; window.__f.night = JSON.parse(JSON.stringify(window.__f.entry.voucher)); return true; })")
def press(pg, choice):
    # (next-payroll-easy) one press: "part" is Tally refusing the 3 by name (the press posts the other 5 by itself); "journal"
    # the small link "Post as a journal instead"
    pg.evaluate("(r) => { window.__f.refuse = r; return true; }", NOPF if choice == "part" else [])
    pg.evaluate("""() => { window.__busy = []; if (window.__mo) window.__mo.disconnect();
      const look = () => { const x = document.querySelector('[data-busy]'); const t = x && x.textContent; if (t && window.__busy[window.__busy.length - 1] !== t) window.__busy.push(t); };
      window.__mo = new MutationObserver(look); window.__mo.observe(document.body, {subtree: true, childList: true, characterData: true});
      clearInterval(window.__bt); window.__bt = setInterval(look, 5); return true; }""")
    pg.evaluate(GATE); pg.click("[data-post-journal]" if choice == "journal" else "[data-approve]")
    pg.wait_for_timeout(300)
    pg.wait_for_function("() => { const r = document.querySelector('[data-run]'); return !document.querySelector('[data-busy]') && (!r || r.getAttribute('data-run') !== 'going'); }", timeout=60000); settle(pg, 700)
    pg.evaluate("() => { window.__f.refuse = []; return true; }")
    return pg.evaluate("() => window.__busy")
def remount(pg):
    "the Payroll page opened again (another tab and back): what the last press said is gone"
    pg.evaluate("() => { S.booksTab = 'sales'; render(); return true; }"); settle(pg, 300)
    pg.evaluate("() => { S.booksTab = 'payroll'; render(); return true; }"); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg, 500)
def reopen(pg):
    "the month kept, opened again from the list (the sheet shown is the one kept now)"
    pg.click("[data-kept-open='202611']"); settle(pg, 600)
def post_text(pg): return txt(pg, "[data-step=post]")
def gross_of(xml): return round(sum(float(a) for a in re.findall(r"<EMPLOYEESORTORDER>\d+</EMPLOYEESORTORDER>\n<AMOUNT>(-?[\d.]+)</AMOUNT>", xml)), 2)
def to_fix(pg, first):
    if first:
        pg.set_input_files("[data-sheet-in]", FILE); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 300)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read] [data-keep]", timeout=10000); settle(pg)
        pg.click("[data-keep]"); settle(pg, 700)
        pg.click("[data-see-employees]"); settle(pg, 200); pg.click("[data-see-employees]")
        pg.select_option("[data-line-pick='earn:HRA']", "House Rent Allowance"); settle(pg, 200)
        pg.click("[data-save-match]"); settle(pg, 600)
    pg.wait_for_selector("[data-step=post] [data-approve]", timeout=10000); settle(pg, 300)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        ctx = br.new_context(viewport={"width": 1440, "height": 900}, device_scale_factor=1)
        pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"url": "FinComBridge-Setup-2.5.25.exe", "version": "2.5.25", "sha256": "ab" * 32}})))
        pg.goto(URL); pg.wait_for_timeout(1000); pg.evaluate(READY); pg.wait_for_timeout(300)
        ok(pg.evaluate(SEED, [DATA, {}]) > 0 and pg.evaluate(PATCH), "the made-up company, its Tally payroll, the cloud, the night and the bridge faked"); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg)
        to_fix(pg, True)
        sal0 = pg.evaluate("() => JSON.parse(JSON.stringify(S.books.salary))")
        def fresh(bump=1000):
            pg.evaluate("(s) => { S.books.salary = JSON.parse(JSON.stringify(s)); const F = window.__f; F.entry = null; F.items = {}; F.posts = []; F.fn = []; F.rpc = []; F.answer = 'ok'; F.cloudSal = null; F.cloudItems = null; F.cloudList = null; F.salDels = []; if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; } render(); return true; }", sal0)
            settle(pg, 400); night(pg)
            keys = pg.evaluate(BUMP, bump); settle(pg, 300); remount(pg); reopen(pg)
            pg.evaluate("() => { window.__f.items = {}; return true; }")   # (the night's entry only: no drafts)
            return keys
        G_A, G_B = SUM("gross"), SUM("gross") + 1000

        print("== 1. Post all (I've added PF): made from sheet A, sheet B kept: remade and posted in one press")
        keys = fresh(); to_fix(pg, False)
        ok(isinstance(keys, list) and keys[0] != "no earn", "sheet B: Arjun Mehta 1,000 more (%s)" % str(keys)[:160])
        nv = F(pg, "night")
        ok(nv and round(nv["gross"], 2) == G_A, "the night's entry made from sheet A (gross %s)" % (nv and nv["gross"]))
        ok("Post November to Tally" == txt(pg, "[data-approve]"), "one button: “Post November to Tally” (%s)" % txt(pg, "[data-approve]"))
        busy = press(pg, "added")
        fn, posts = F(pg, "fn"), F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        pt = post_text(pg)
        if not vp: print("   (debug) busy=%s toasts=%s rpc=%s" % (busy, F(pg, "toasts")[-3:], F(pg, "rpc")))
        ok([x.get("action") for x in fn] == ["payroll_now"] and fn[0].get("press") is True and F(pg, "pushes") >= 1, "one press: the matching saved to the cloud, then payroll_now (press) once (%s)" % fn)
        ok(any("Updating FinCom’s copy of Nov 2026 to the sheet kept now" in b for b in busy), "the progress said: “Updating FinCom’s copy of Nov 2026 to the sheet kept now…” (%s)" % busy)
        ok(round(F(pg, "entry")["voucher"]["gross"], 2) == G_B and F(pg, "entry")["state"] == "approved", "the entry now sheet B's (gross %s) and approved" % F(pg, "entry")["voucher"]["gross"])
        ok(len(vp) == 1 and len(emps_of(posts[0])) == 8 and "entry_claim" in F(pg, "rpc"), "posted in the same press: one voucher, 8 employees")
        ok(vp and gross_of(vp[0]["xml"]) == -(SUM("net") + 1000), "the XML posted is sheet B's: the employees' amounts add up to sheet B's net (%s)" % (vp and -gross_of(vp[0]["xml"])))
        ok(vp and "<EMPLOYEENAME>Arjun Mehta</EMPLOYEENAME>" in vp[0]["xml"] and ">%d.00<" % (ROWS[3]["basic"] + 1000) in vp[0]["xml"].replace("-", ""), "Arjun Mehta's basic as on sheet B (%d)" % (ROWS[3]["basic"] + 1000))
        ok("Run again" not in pt and "Changed since last night" not in pt and pg.locator("[data-posted]").count() == 1, "said: posted; never “Run again” (%s)" % pt[:160].replace("\n", " "))

        print("== 2. Post 5 now, 3 later: remade and the 5 posted in one press")
        fresh(); to_fix(pg, False)
        busy = press(pg, "part")
        fn, posts = F(pg, "fn"), F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        if not vp: print("   (debug) busy=%s fn=%s rpc=%s toasts=%s" % (busy, fn, F(pg, "rpc"), F(pg, "toasts")[-2:]))
        e1 = emps_of(posts[0]) if posts else []
        ok([x.get("action") for x in fn] == ["payroll_now"] and fn[0].get("press") is True and round(F(pg, "entry")["voucher"]["gross"], 2) == G_B, "remade from sheet B (payroll_now, press) in the same press")
        e1 = emps_of(posts[-1]) if posts else []
        ok(len(vp) == 2 and len(emps_of(posts[0])) == 8 and len(e1) == 5 and not set(e1) & set(NOPF) and "part 1 of 4" in vp[-1]["xml"] and "Arjun Mehta" in e1, "Tally refused the 3: the 5 posted in the same press (part 1 of 4), the 3 left out")
        held = [d for d in F(pg, "items").values() if d.get("heldBack") and not d.get("removed")]
        ok(len(held) == 3 and pg.locator("[data-waiting]").count() == 1 and "Run again" not in post_text(pg), "the 3 waiting for Tally (%d held)" % len(held))
        # the XML posted is the sheet shown: the voucher's employee amounts carry Arjun's new basic
        sh = pg.evaluate("() => S.books.salary.filter((r) => /Arjun/.test(r.name)).map((r) => r.gross)")
        ok(sh == [ROWS[3]["gross"] + 1000], "sheet B shown (Arjun's gross %s)" % sh)

        print("== 3. the cloud's copy still sheet A after the remake: said plainly, nothing sent")
        fresh(); to_fix(pg, False)
        pg.evaluate("(s) => { window.__f.cloudSal = s; return true; }", sal0)
        busy = press(pg, "added")
        fn, posts, pt = F(pg, "fn"), F(pg, "posts"), post_text(pg)
        ok([x.get("action") for x in fn] == ["payroll_now"], "made again once, no loop (%s)" % [x.get("action") for x in fn])
        ok(not posts and not [x for x in F(pg, "rpc") if x in ("entry_claim", "entry_approved")], "nothing claimed, nothing posted (%s)" % F(pg, "rpc"))
        ok("Run again" not in pt and "Changed since last night" not in pt, "never “Run again” (%s)" % pt[:300].replace("\n", " "))
        ok(("gross ₹" + inr2(G_A).replace(".00", "") + " in FinCom’s copy, ₹" + inr2(G_B).replace(".00", "") + " on the sheet kept now") in pt and "Nothing was sent to Tally" in pt,
           "what differs said, gross both ways (%s)" % pt[:400].replace("\n", " "))

        print("== 3b. the cloud keeps two rows typed by hand for November besides the sheet: named, nothing removed by itself")
        fresh(); pg.evaluate(HAND); to_fix(pg, False)
        press(pg, "added")
        pt = post_text(pg)
        ok(not F(pg, "posts") and "entry_claim" not in F(pg, "rpc") and not F(pg, "salDels"), "nothing claimed, posted or removed (%s)" % F(pg, "salDels"))
        ok("FinCom’s cloud also has Kavya Madeup (gross ₹39,000, net ₹39,000, typed in by hand), Dev Example (gross ₹39,869, net ₹39,869, typed in by hand) for Nov 2026, not on the sheet kept here." in pt and "Run again" not in pt,
           "the two employees named with their amounts and where they came from (%s)" % pt[pt.find("Not posted"):][:500].replace("\n", " "))
        ok(txt(pg, "[data-cloud-remove]") == "Remove these 2 from FinCom’s copy of Nov 2026" and txt(pg, "[data-cloud-keep]") == "Keep them in November", "two plain buttons: remove them, or keep them (%s | %s)" % (txt(pg, "[data-cloud-remove]"), txt(pg, "[data-cloud-keep]")))

        print("== 3c. Remove: only the rows as shown go (one edited in the cloud since is left), then the month remade and posted")
        # Dev Example's row changed in FinCom's cloud after it was shown (another computer)
        pg.evaluate("() => { const it = window.__f.cloudItems.find((x) => x.item === '#hand-d'); it.seq = 95; it.updated_at = '2026-12-14T07:20:00Z'; it.data = Object.assign({}, it.data, {days: 20}); return true; }")
        pg.evaluate("() => { window.__f.fn = []; window.__f.rpc = []; return true; }")
        pg.click("[data-cloud-remove]"); pg.wait_for_timeout(300); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 700)
        pt = post_text(pg)
        ok(F(pg, "salDels") == ["#hand-k"], "only the row as shown removed, by its id (%s)" % F(pg, "salDels"))
        ok("Removed from FinCom’s copy: Kavya Madeup." in pt and "Not removed (changed in FinCom’s copy since it was shown): Dev Example." in pt, "said: removed Kavya, Dev left as changed (%s)" % pt[pt.find("Removed"):][:300].replace("\n", " "))
        ok(not F(pg, "posts") and [x.get("action") for x in F(pg, "fn")] == ["payroll_now"] and txt(pg, "[data-cloud-remove]") == "Remove it from FinCom’s copy of Nov 2026", "remade once, still Dev's row: nothing posted, offered again for it alone")
        pg.click("[data-cloud-remove]"); pg.wait_for_timeout(300); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 700)
        posts = F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]
        ok(F(pg, "salDels") == ["#hand-k", "#hand-d"] and len(vp) == 1 and len(emps_of(posts[0])) == 8 and gross_of(vp[0]["xml"]) == -(SUM("net") + 1000) and F(pg, "entry")["state"] == "approved",
           "Dev's row (as shown now) removed, the month remade and posted in the same press: 8 employees, sheet B (%s)" % F(pg, "salDels"))

        print("== 3d. Keep them in November: added to the sheet here, the month posts with them")
        fresh(); pg.evaluate(HAND); to_fix(pg, False)
        press(pg, "added")
        pg.evaluate("() => { window.__f.fn = []; window.__f.rpc = []; return true; }")
        pg.click("[data-cloud-keep]"); settle(pg, 200)
        ks = txt(pg, "[data-keep-sum]")
        ok("Keep Kavya Madeup, Dev Example in November: 10 employees, gross ₹" in ks and "(the sheet: 8 employees, gross ₹" in ks and not F(pg, "posts"), "Keep asks first: the new count, gross and net against the sheet's (%s)" % ks)
        pg.click("[data-keep-yes]"); pg.wait_for_timeout(300); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 900)
        posts = F(pg, "posts"); vp = [v for x in posts for v in x.get("vouchers", [])]; ee = emps_of(posts[0]) if posts else []
        if not vp: print("   (debug) toasts=%s" % F(pg, "toasts")[-2:])
        ok(not F(pg, "salDels") and len(vp) == 1 and len(ee) == 10 and "Kavya Madeup" in ee and "Dev Example" in ee and F(pg, "entry")["state"] == "approved", "posted with them: 10 employees, nothing removed (%s)" % ee)
        ok(gross_of(vp[0]["xml"]) == -(SUM("net") + 1000 + 39000 + 39869) if vp else False, "the voucher's net is sheet B's plus the two rows")
        ok(pg.evaluate("() => S.books.salary.filter((r) => r.month === '202611').length") == 10, "kept in this copy's November (10 rows)")

        print("== 3e. (N1) an employee typed again under another name (same code E04): never kept, Remove suggested; Keep keeps the other")
        fresh(); pg.evaluate(HAND, "renamed"); to_fix(pg, False)
        press(pg, "added")
        li = txt(pg, "[data-cloud-row='Arjun M']")
        ok("Looks like Arjun Mehta on the sheet (same code E04)." in li and not F(pg, "posts"), "the look-alike said beside it (%s)" % li)
        ok("primary" in (pg.get_attribute("[data-cloud-remove]", "class") or "") and txt(pg, "[data-cloud-keep]") == "Keep Kavya Madeup in November", "Remove suggested; Keep offered for Kavya only (%s)" % txt(pg, "[data-cloud-keep]"))
        pg.click("[data-cloud-keep]"); settle(pg, 200)
        ks = txt(pg, "[data-keep-sum]")
        ok("Keep Kavya Madeup in November and remove Arjun M from FinCom’s copy: 9 employees" in ks and "(the sheet: 8 employees" in ks, "the confirm: Kavya kept, Arjun M removed, 9 against 8 (%s)" % ks)
        pg.evaluate("() => { window.__f.fn = []; window.__f.rpc = []; return true; }")
        pg.click("[data-keep-yes]"); pg.wait_for_timeout(300); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 900)
        posts = F(pg, "posts"); ee = emps_of(posts[0]) if posts else []
        if not posts: print("   (debug) toasts=%s" % F(pg, "toasts")[-2:])
        ok(F(pg, "salDels") == ["#hand-a"] and len(ee) == 9 and ee.count("Arjun Mehta") == 1 and "Arjun M" not in ee and "Kavya Madeup" in ee, "posted: 9 employees, Arjun Mehta once, never twice (%s; removed %s)" % (ee, F(pg, "salDels")))

        print("== 3f. (N1) the cloud keeps November as one list, its only extra row a look-alike: said, nothing offered that posts it")
        fresh(); pg.evaluate(HAND, "list"); to_fix(pg, False)
        press(pg, "added")
        pt = post_text(pg)
        ok(not F(pg, "posts") and pg.locator("[data-cloud-keep]").count() == 0 and pg.locator("[data-cloud-remove]").count() == 0, "no Keep, no Remove, nothing posted")
        ok("looks like an employee already on the sheet kept here, so FinCom does not post them twice" in pt and "cannot be removed from here" in pt, "said plainly (%s)" % pt[pt.find("Not posted"):][:400].replace("\n", " "))

        print("== 3g. (N2) Remove and Keep change nothing once the entry is not ready, or part of the month is in Tally")
        fresh(); pg.evaluate(HAND); to_fix(pg, False)
        press(pg, "added")
        pg.evaluate("() => { window.__f.entry = Object.assign({}, window.__f.entry, {state: 'approving'}); return true; }")
        pg.click("[data-cloud-remove]"); pg.wait_for_timeout(300); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 600)
        pt = post_text(pg)
        ok(not F(pg, "salDels") and not F(pg, "posts") and "Nothing changed: Nov 2026’s entry is being posted now" in pt, "Remove while it is being posted: nothing removed, said (%s)" % pt[pt.find("Nothing"):][:160])
        fresh(); pg.evaluate(HAND); to_fix(pg, False)
        press(pg, "added")
        pg.evaluate("() => { const F = window.__f; F.items['dc-tp-202611-c1-p1'] = {id: 'dc-tp-202611-c1-p1', dedupe: 'payroll:202611', part: 1, parts: 1, results: {'dc-tp-202611-c1-p1': {ok: true, state: 'posted'}}}; if (window.asstDrafts) { asstDrafts.at = {}; } return true; }")
        n0 = pg.evaluate("() => S.books.salary.length")
        pg.click("[data-cloud-keep]"); settle(pg, 200); pg.click("[data-keep-yes]"); pg.wait_for_timeout(300); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 600)
        pt = post_text(pg)
        ok(pg.evaluate("() => S.books.salary.length") == n0 and not F(pg, "posts") and not F(pg, "salDels") and "already in Tally, on its way, or waiting for Tally" in pt, "Keep with part of the month in Tally: nothing kept or sent, said (%s)" % pt[pt.find("Nothing"):][:160])

        print("== 4. part of the month already in Tally, the sheet changed since: refused as before")
        pg.evaluate("(s) => { S.books.salary = JSON.parse(JSON.stringify(s)); const F = window.__f; F.entry = null; F.items = {}; F.posts = []; F.fn = []; F.rpc = []; F.cloudSal = null; F.cloudItems = null; F.cloudList = null; F.salDels = []; if (window.asstDrafts) { asstDrafts.by = {}; asstDrafts.at = {}; } render(); return true; }", sal0); settle(pg, 400)
        night(pg); remount(pg); reopen(pg); to_fix(pg, False)
        press(pg, "part")
        ok(len(F(pg, "posts")) == 2 and pg.locator("[data-waiting]").count() == 1, "the 5 posted from sheet A (after Tally refused the 3), the 3 waiting")
        pg.evaluate(BUMP, 1000); settle(pg, 300); remount(pg); reopen(pg)
        pg.evaluate("() => { const F = window.__f; F.fn = []; F.rpc = []; F.posts = []; return true; }")
        pg.evaluate(GATE); pg.click("[data-approve]"); pg.wait_for_function("() => !document.querySelector('[data-busy]')", timeout=30000); settle(pg, 700)
        pt = post_text(pg)
        ok(not F(pg, "posts") and not [x for x in F(pg, "fn") if x.get("action") == "payroll_now"] and "entry_claim" not in F(pg, "rpc"), "nothing made again, claimed or posted (fn %s, rpc %s)" % (F(pg, "fn"), F(pg, "rpc")))
        ok("Run again" not in pt and "Not posted" in pt and ("already in Tally" in pt or "in Tally already" in pt), "said plainly (%s)" % pt[:400].replace("\n", " "))
        ctx.close(); br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error %s" % errors[:2])
print("\nrun_payroll_stale_post: %s (%d failed)" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
