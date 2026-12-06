"""python3 tests/run_payroll_clear.py - Payroll made obvious (next-fix-payroll-clear; the owner, 04-Dec-2026: "payroll is so
confusing that I can not understand what to do"). The built app (app/dist-test), the new look, 1440x900, made-up data
(a made-up client, made-up employees "Test Person One" ...; no real names or PANs; the cloud, the bridge and the AI faked):
  1. the first time: the path of a month (1 Salaries, 2 Check, 3 Save, 4 Post to Tally) with step 1 now, one plain line,
     "No salaries saved for this client yet.", ONE primary button (Upload salary sheet); no "0 saved layouts", no
     bookkeeping shorthand in sight
  2. typing in: step 1, "Use these salaries" the one primary; greyed, it says why in words; a row that does not add up
     says why under the table (not only in a hover)
  3. read and adding up: step 3, "Save <month> salaries" the one primary, nothing else filled
  4. saved: step 4, "Saved" said once ("Kept with the books" nowhere), the save button gone; the posting asked in plain
     words ("How should salary go into Tally?", "Use Tally Payroll" when FinCom sees it in the books)
  5. signed out: the line says sign in, with the Sign in button (never "Tonight's Daily Check" while signed out); signed in:
     "Tonight's Daily Check makes this journal" said once, "Make the journal now" the one primary
  6. a new sheet layout with FinCom's AI not there: step 2, no red line, "Matched by the column names.", no empty "What
     the AI saw"; "Save and read the sheet" the one primary
  7. Tally Payroll: a pay head still to pick: one line to pick it, the per-employee list folded; an old bridge on the
     posting computer: one version said, no computer name or Windows login anywhere on the page
  8. Employees, Form 16 and 24Q reachable from Payroll; a phone (390 px): the path without sideways scroll; no page error
Run under flock /tmp/fincom-app.lock with the other screen tests. CLEAR_PORT (8617)."""
import os, re, sys, json, subprocess, threading, functools, http.server, tempfile
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
from playwright.sync_api import sync_playwright
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("CLEAR_PORT") or 8617)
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
JS = """
import { booksOf } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions", "PF Payable": "Duties & Taxes", "ESI Payable": "Duties & Taxes" };
process.stdout.write(JSON.stringify(booksOf(gstRows({ ym: "202610", filed: "", extraLedgers: PL }))));
"""
BOOKS = json.loads(subprocess.run(["node", "--input-type=module", "-e", JS], cwd=HERE, capture_output=True, text=True, check=True).stdout)
# FinCom's id of Nov 2026's payroll journal, as Tally's narration carries it once posted
VID = subprocess.run(["node", "--input-type=module", "-e", 'import { voucherId } from "../server/_shared/dailytrust.js"; process.stdout.write(voucherId("payroll:202611"));'], cwd=HERE, capture_output=True, text=True, check=True).stdout
# a made-up sheet of a layout never seen (Oct 2026)
SHEET = "\n".join([
    "Emp Code,Employee Name,Days Paid,Basic,HRA,Gross Salary,PF (Employee),Prof Tax,TDS,Net Pay,Month",
    "T01,Test Person One,31,20000,8000,28000,1800,200,1000,25000,Oct-2026",
    "T02,Test Person Two,31,15000,6000,21000,1800,200,0,19000,Oct-2026",
    "T03,Test Person Three,31,12000,4800,16800,1440,200,0,15160,Oct-2026",
])
tmp = tempfile.mkdtemp(prefix="payroll-clear-"); SF = os.path.join(tmp, "salary-oct.csv"); open(SF, "w").write(SHEET)
NL_ON = "try { localStorage.setItem('fincom:newlook:local', 'on'); } catch (e) {}"
READY = "() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"
SEED = """([books, o]) => { S.firm.firmName = "Sample & Co";
  const co = newCompany({name: "Sample Traders Pvt Ltd"}); co.id = "c1"; co.stats = {}; S.companies.c1 = co; S.data.c1 = {parties: {}, entries: {}, loaded: true};
  S.coId = "c1"; S.account = {me: {role: o.role || "owner", name: "Made-up Person"}};
  const b = books; b.cid = "c1"; b.salary = o.salary || [];
  if (o.method) co.payrollMethod = {value: o.method, by: "Made-up Person", at: "2026-11-01T10:00:00Z"};
  if (o.tally) { co.payrollMethod = {value: "tally", by: "Made-up Person", at: "2026-11-01T10:00:00Z"};
    b.payroll = {book: "b1", at: "", employees: ["Test Person One", "Test Person Two", "Test Person Three"].map((name, i) => ({guid: "e" + i, name, parent: "Staff", category: "Primary Cost Category", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
      heads: {"Basic Pay": {type: "Earnings for Employees", stat: "", it: ""}, "HRA": {type: "Earnings for Employees", stat: "", it: ""}, "Income Tax": {type: "Deductions from Employees", stat: "Income Tax", it: ""},
        "Professional Tax": {type: "Deductions from Employees", stat: "Professional Tax", it: ""}, "PF Employee 12%": {type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)", it: ""}},
      allocs: [{guid: "pv1", day: "2026-09-30", head: "Basic Pay", employee: "Test Person One", amt: -20000}], pays: [], vouchers: {pv1: {alter: 1, day: "2026-09-30", type: "Payroll", no: "1"}}};
    // the posting computer's bridge, as the cloud names it: too old; its name and login are made up and must never show
    TCloud.has = () => true; TCloud.on = () => true; TCloud.postThrough = () => ({version: "2.5.17", computer: "MADEUP-PC-07", user: "madeup.login", id: "x1"}); }
  if (o.c2) { const c2 = newCompany({name: "Other Sample LLP"}); c2.id = "c2"; c2.stats = {}; S.companies.c2 = c2; S.data.c2 = {parties: {}, entries: {}, loaded: true};
    window.__b1 = b; window.__b2 = {cid: "c2", vouchers: [], salary: [], map: {}, under: {}, groups: {}, meta: {}};
    window.openBooks = async (cid) => { S.books = cid === "c2" ? window.__b2 : window.__b1; }; }
  S.books = b; Cloud.on = () => false; window.__realSave = window.__realSave || window.saveBooks; window.saveBooks = async () => {}; window.loadRegisters = async () => {}; if (!o.c2) window.openBooks = async () => {};
  window.SheetAI = undefined;
  S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; S.step = null; S.loadingCo = false; render(); return true; }"""
CLOUD = """() => { window.__now = []; Cloud.on = () => true; window.__reads = 0; Cloud.api = async (p) => { if (String(p).startsWith('night_entries')) { window.__reads++; return window.__ent ? [window.__ent] : []; } return []; };
  Cloud.fn = async (fn, body) => { window.__now.push(body); return {kind: 'made', id: 'n1', state: 'ready', words: ''}; }; render(); return true; }"""
# the filled (primary) buttons a person sees on the page
PRIMARY = """() => [...document.querySelectorAll('[data-payroll] .btn.primary')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; }).map((e) => e.innerText.trim())"""
def settle(pg, ms=400):
    pg.wait_for_timeout(ms)
    try: pg.wait_for_function("() => !document.querySelector('[data-loading-page], .react-loading')", timeout=8000)
    except Exception: pass
    pg.wait_for_timeout(120)
def page(br, o, w=1440, h=900, clock=None):
    ctx = br.new_context(viewport={"width": w, "height": h}); ctx.add_init_script(NL_ON)
    pg = ctx.new_page(); pg.on("pageerror", lambda e: errors.append(str(e)[:200]))
    if clock: pg.clock.set_fixed_time(clock)
    pg.route("**/assets/bridge-go/latest.json", lambda r: r.fulfill(status=200, content_type="application/json", body=json.dumps({"setup": {"version": "2.5.22", "url": "assets/bridge-go/FinComBridge-Setup-2.5.22.exe", "file": "FinComBridge-Setup-2.5.22.exe"}})))
    pg.goto(URL); pg.wait_for_timeout(800); pg.evaluate(READY); pg.wait_for_timeout(300)
    pg.evaluate(SEED, [BOOKS, o]); pg.wait_for_selector("[data-payroll]", timeout=15000); settle(pg, 600)
    return ctx, pg
SHOTS = os.environ.get("CLEAR_SHOTS", "")
def shot(pg, name):
    if not SHOTS: return
    os.makedirs(SHOTS, exist_ok=True); vp = pg.viewport_size
    h = pg.evaluate("() => document.scrollingElement.scrollHeight"); pg.set_viewport_size({"width": vp["width"], "height": max(vp["height"], min(int(h), 3000))})
    pg.evaluate("() => window.scrollTo(0, 0)"); pg.wait_for_timeout(200); pg.screenshot(path=os.path.join(SHOTS, name + ".png")); pg.set_viewport_size(vp)
def steps(pg): return pg.evaluate("() => [...document.querySelectorAll('[data-pr-step]')].filter((e) => e.tagName === 'LI').map((e) => e.dataset.prStep + ' ' + e.innerText.trim().replace(/\\s+/g, ' ').replace(/^\\d+ /, '') + ':' + e.dataset.state)")
def now(pg): return pg.inner_text("[data-pr-now]") if pg.locator("[data-pr-now]").count() else ""
def txt(pg): return pg.inner_text("[data-payroll]")
def f(pg, i, k, v): pg.fill("[data-entry-row='%d'] input[aria-label='%s row %d']" % (i, k, i + 1), v)
try:
    with sync_playwright() as p:
        br = p.chromium.launch()
        print("== 1. the first time")
        ctx, pg = page(br, {})
        ok(pg.evaluate("() => document.documentElement.classList.contains('nl')"), "1. the new look is on")
        s = steps(pg)
        ok(s == ["1 Salaries:now", "2 Check:later", "3 Save:later", "4 Post to Tally:later"], "1. the path of a month, step 1 now (%s)" % s)
        ok("Upload the month’s salary sheet, or type the salaries in." in now(pg), "1. one plain line: " + now(pg))
        ok("does not work out PF, ESI, PT or TDS, make payslips or pay salaries" in (pg.inner_text("[data-pr-what]") if pg.locator("[data-pr-what]").count() else ""), "1. (review M7) what Payroll does, and does not, said in one line")
        ok(pg.locator("[data-pr-empty]").count() == 1 and "No salaries saved for this client yet." in txt(pg), "1. the empty state says no salaries are saved yet")
        pr = pg.evaluate(PRIMARY)
        ok(pr == ["Upload salary sheet"], "1. one primary button, Upload salary sheet (%s)" % pr)
        ok(pg.locator("[data-manual]").inner_text().strip() == "Type in salaries", "1. the other way in: Type in salaries")
        t = txt(pg)
        ok("saved layout" not in t and "Dr Salary" not in t and "Kept with the books" not in t and "Not set." not in t, "1. no '0 saved layouts', no 'Dr Salary; Cr ...', no 'Not set.'")
        ok("How should salary go into Tally?" in t and pg.locator("[data-pr-steps]").evaluate("(e) => e.compareDocumentPosition(document.querySelector('[data-method]')) & 4") > 0, "1. the posting question asked in plain words, below the way in")
        print("== 2. typing in")
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); settle(pg, 200)
        ok(steps(pg)[0] == "1 Salaries:now" and "Type each employee’s pay" in now(pg), "2. typing: step 1, " + now(pg))
        ok(pg.locator("[data-manual-done]").is_disabled() and "Type at least one employee first." in pg.inner_text("[data-step=manual]"), "2. Use these salaries greyed, and says why")
        ok(pg.evaluate(PRIMARY) == ["Use these salaries"], "2. one primary: Use these salaries (%s)" % pg.evaluate(PRIMARY))
        # typed in: the month before India's month now, as the page starts
        MON = pg.evaluate("() => { const d = new Date(Date.now() + 5.5 * 3600e3); d.setUTCDate(1); d.setUTCMonth(d.getUTCMonth() - 1); return ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }")
        f(pg, 0, "Employee", "Test Person One"); f(pg, 0, "Days", "31"); f(pg, 0, "Basic", "20000"); f(pg, 0, "HRA", "8000"); f(pg, 0, "TDS", "1000"); f(pg, 0, "PT", "200"); f(pg, 0, "PF", "1800")
        pg.click("[data-add-row]"); f(pg, 1, "Employee", "Test Person Two"); f(pg, 1, "Basic", "15000"); f(pg, 1, "HRA", "6000"); f(pg, 1, "PF", "1800"); pg.fill("input[aria-label='Net row 2']", "20000"); settle(pg, 200)
        why = pg.locator("[data-row-why]").all_inner_texts()
        ok(len(why) == 1 and why[0].startswith("Test Person Two: gross") and "Fix the rows above first." in pg.inner_text("[data-step=manual]"), "2. the row that does not add up says why, in words (%s)" % why)
        pg.fill("input[aria-label='Net row 2']", ""); settle(pg, 200)
        ok(pg.locator("[data-row-why]").count() == 0 and not pg.locator("[data-manual-done]").is_disabled(), "2. corrected: nothing said, Use these salaries ready")
        pg.click("[data-manual-done]"); settle(pg, 300)
        print("== 3. read and adding up")
        s = steps(pg)
        ok(s[:3] == ["1 Salaries:done", "2 Check:done", "3 Save:now"], "3. step 3 now (%s)" % s)
        ok("Check the totals, then save %s’s salaries." % MON in now(pg), "3. " + now(pg))
        pr = pg.evaluate(PRIMARY)
        ok(pr == ["Save %s salaries" % MON], "3. one primary: Save %s salaries (%s)" % (MON, pr))
        ok("Not kept yet" not in txt(pg) and (MON + " salaries") in pg.inner_text("[data-step=read]") and "typed in" in pg.inner_text("[data-step=read]"), "3. the month's salaries titled plainly, where they came from said")
        pg.click("[data-keep]"); settle(pg, 400)
        print("== 4. saved")
        s = steps(pg)
        ok(s == ["1 Salaries:done", "2 Check:done", "3 Save:done", "4 Post to Tally:now"], "4. step 4 now (%s)" % s)
        ok(pg.locator("[data-saved]").count() == 1 and pg.locator("[data-keep]").count() == 0 and "Kept with the books" not in txt(pg), "4. 'Saved' said once; the save button gone; 'Kept with the books' nowhere")
        ok("Choose how salary goes into Tally." in now(pg) and pg.locator("[data-method=unset]").count() == 1, "4. posting not chosen: " + now(pg))
        ok(pg.evaluate("() => (S.books.salary || []).length") == 2, "4. the salaries are saved with the books (2 rows)")
        pg.click("[data-pick=journal]"); settle(pg, 300)
        print("== 5. signed out, then signed in")
        ok("Sign in to the firm account" in now(pg) and pg.locator("[data-pr-now] [data-pr-signin]").count() == 1, "5. signed out: the line says sign in, with the button: " + now(pg))
        ok("Tonight" not in txt(pg) and pg.locator("[data-next]").count() == 0, "5. signed out: no promise of tonight's Daily Check")
        ok(pg.evaluate(PRIMARY) == ["Sign in"], "5. signed out: one primary, Sign in (%s)" % pg.evaluate(PRIMARY))
        ok(pg.locator("[data-preview=journal]").count() == 1 and "Keep the sheet with the books" not in txt(pg) and "checks passed" in pg.inner_text("[data-preview=journal]"), "5. the journal shown, the doubled line gone")
        pg.evaluate(CLOUD); settle(pg, 700)
        nx = pg.locator("[data-next]").all_inner_texts()
        ok(len(nx) == 1 and "Tonight’s Daily Check makes this journal" in nx[0], "5. signed in: what happens next said once (%s)" % nx)
        pr = pg.evaluate(PRIMARY)
        ok(pr == ["Make the journal now"], "5. signed in: one primary, Make the journal now (%s)" % pr)
        pg.click("[data-make-now]"); settle(pg, 600)
        ok("Made." in pg.inner_text("[data-make-now-card]") and pg.locator("[data-next]").count() == 0, "5. made: said on its card; the line does not say it again")
        ctx.close()
        print("== 6. a new sheet layout, the AI not here")
        ctx, pg = page(br, {})
        pg.click("[data-pick=journal]"); settle(pg, 200)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 300)
        ok(steps(pg)[1] == "2 Check:now" and "Check what each column of the sheet is" in now(pg), "6. step 2: " + now(pg))
        mp = pg.inner_text("[data-step=map]")
        ok(pg.locator("[data-step=map] .pr-line.bad").count() == 0 and "Matched by the column names." in mp and pg.locator("[data-more=ai-saw]").count() == 0 and "not available" not in mp, "6. no red line, matched by the column names, no empty 'What the AI saw'")
        ok(pg.evaluate(PRIMARY) == ["Save and read the sheet"], "6. one primary: Save and read the sheet (%s)" % pg.evaluate(PRIMARY))
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok(steps(pg)[2] == "3 Save:now" and pg.evaluate(PRIMARY) == ["Save Oct 2026 salaries"], "6. read: step 3, one primary (%s)" % pg.evaluate(PRIMARY))
        pg.click("[data-keep]"); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-how=rule]", timeout=10000); settle(pg, 300)
        ok("FinCom remembers 1 sheet layout" in txt(pg) and "read the way FinCom remembers this sheet" in pg.inner_text("[data-how=rule]"), "6. the next sheet like it: read the way FinCom remembers it")
        pg.click("[data-keep]"); settle(pg, 300)
        ok(pg.locator("[data-replace-warn]").count() == 1 and "Oct 2026 salaries are already saved (3 employees)" in pg.inner_text("[data-replace-warn]") and pg.evaluate(PRIMARY) == ["Replace them"], "6. saving the month again: asked plainly, Replace them the one primary (%s)" % pg.evaluate(PRIMARY))
        ctx.close()
        print("== 7. Tally Payroll")
        ctx, pg = page(br, {"tally": True})
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-preview=tally]", timeout=10000); settle(pg, 400)
        tp = pg.inner_text("[data-preview=tally]")
        ok(pg.locator("[data-pick-first]").count() == 1 and "Pick the Tally pay head for Basic" in tp and not pg.locator("[data-need]").is_visible() if pg.locator("[data-need]").count() else pg.locator("[data-pick-first]").count() == 1, "7. a pay head to pick: one line; the per-employee list folded")
        ok(pg.locator("[data-pick-payable]").count() == 0 or not pg.locator("[data-pick-payable]").is_visible(), "7. the payable ledger FinCom found: its picker folded")
        pg.click("[data-keep]"); settle(pg, 400)
        ok(steps(pg)[3] == "4 Post to Tally:now" and "Pick the Tally pay head for Basic below." in now(pg) and "Bridge" not in now(pg), "7. (review M2) saved, a pay head to pick: that is said first, not the bridge: " + now(pg))
        pg.select_option("[data-preview=tally] select[aria-label^='Tally pay head']", "Basic Pay"); settle(pg, 300)
        ok("Sign in to the firm account" in now(pg) and pg.evaluate(PRIMARY) == ["Sign in"], "7. signed out: sign in first, the one primary (%s): %s" % (pg.evaluate(PRIMARY), now(pg)))
        ins = pg.inner_text("[data-install]") if pg.locator("[data-install]").count() else ""
        ok("2.5.18 or newer" in ins and "2.5.17" in ins and "Download FinCom Bridge 2.5.22" in ins and "Install FinCom Bridge 2.5.18" not in ins, "7. one version said, the download beside it: " + ins)
        t = pg.inner_text("body")
        ok("MADEUP-PC-07" not in t and "madeup.login" not in t, "7. no computer name or Windows login on the page")
        pg.evaluate(CLOUD); settle(pg, 700)
        ok("needs the newer FinCom Bridge" in now(pg), "7. signed in, the bridge too old: " + now(pg))
        ok(pg.evaluate(PRIMARY) == ["Download FinCom Bridge 2.5.22"], "7. (review M1) one primary: the download (%s)" % pg.evaluate(PRIMARY))
        shot(pg, "31-tally-signed-in-old-bridge-held")
        ok(pg.locator("[data-make-now][data-held]").count() == 1 and "First update FinCom Bridge" in pg.inner_text("[data-make-now-card]"), "7. (review M1) Make the entry now not primary, with what to do first")
        ok(pg.locator("[data-method]").evaluate("(e) => e.compareDocumentPosition(document.querySelector('[data-make-now-card]')) & 4") > 0, "7. the posting question above the action that depends on it")
        print("== 9. (review M3) posted, and made but not approved")
        SAL = [{"name": "Test Person One", "code": "", "month": "202611", "days": 30, "earn": {"Basic": 20000, "HRA": 8000}, "gross": 28000, "tds": 0, "profTax": 0, "pf": 0, "esi": 0, "net": 28000, "src": "manual"},
               {"name": "Test Person Two", "code": "", "month": "202610", "days": 31, "earn": {"Basic": 15000, "HRA": 6000}, "gross": 21000, "tds": 0, "profTax": 0, "pf": 0, "esi": 0, "net": 21000, "src": "manual"}]
        ctx, pg = page(br, {"method": "journal", "salary": SAL})
        pg.evaluate("() => { window.__ent = {id: 'n1', state: 'approved', updated_at: '2026-12-03T10:00:00Z', decided_at: '2026-12-03T09:00:00Z'}; }"); pg.evaluate(CLOUD); settle(pg, 300)
        pg.evaluate("() => { window.__reads = 0; }"); pg.click("[data-kept-open='202611']"); settle(pg, 700)
        ok(pg.evaluate("window.__reads") == 1, "9. (review low 4) opening a month: one read of its entry (%s)" % pg.evaluate("window.__reads"))
        s = steps(pg)
        ok(s[3] == "4 Post to Tally:now" and "Approved on 03-Dec-2026. It goes to Tally when the Tally computer is on; FinCom shows it as posted once Tally’s books are read again." in now(pg) and "Posted" not in now(pg), "9. (review M-B) approved, not yet in Tally: approved on its decided date, step 4 in progress (%s): %s" % (s, now(pg)))
        shot(pg, "37-approved-not-yet-in-tally")
        pg.evaluate("(v) => { S.books.vouchers.push({id: 'vx1', date: '20261202', type: 'Journal', narr: 'Salary Nov 2026 | TDSDesk:' + v, ent: [{l: 'Salary', a: -28000}, {l: 'Salary Payable', a: 28000}]}); }", VID)
        pg.click("[data-kept-open='202610']"); settle(pg, 500); pg.click("[data-kept-open='202611']"); settle(pg, 700)
        s = steps(pg)
        ok(all(x.endswith(":done") for x in s) and "Posted to Tally (journal dated 02-Dec-2026)." in now(pg), "9. in Tally (FinCom's id in the books): all four steps ticked, 'Posted to Tally (journal dated 02-Dec-2026)' (review 6 low 10c: the journal's date, not said as the posting day) (%s): %s" % (s, now(pg)))
        shot(pg, "32-posted-all-done")
        pg.evaluate("() => { window.__ent = null; }"); pg.click("[data-kept-open='202610']"); settle(pg, 500); pg.click("[data-kept-open='202611']"); settle(pg, 700)
        ok("Posted to Tally (journal dated 02-Dec-2026)." in now(pg) and pg.locator("[data-make-now]").count() == 0, "9. (review 3 M3) posted, no night entry: no Make the journal now")
        pg.evaluate("() => { S.books.cid = 'zz'; }"); pg.click("[data-kept-open='202610']"); settle(pg, 500); pg.click("[data-kept-open='202611']"); settle(pg, 700)
        ok("Checking where Nov 2026 stands" in now(pg) and "Posted" not in now(pg), "9. (review 3) the books open are not this client's: never 'Posted' from them: " + now(pg))
        pg.evaluate("() => { S.books.cid = 'c1'; window.__ent = {id: 'n1', state: 'approved', updated_at: '2026-12-03T10:00:00Z', decided_at: '2026-12-03T09:00:00Z'}; }")
        rd = pg.inner_text("[data-step=read] .pr-title")
        ok(rd.lower().count("saved") == 1, "9. (low) the title says saved once: " + rd)
        pg.evaluate("() => { S.books.vouchers.find((v) => v.id === 'vx1').ent = [{l: 'Salary', a: -25000}, {l: 'Salary Payable', a: 25000}]; }")
        pg.click("[data-kept-open='202610']"); settle(pg, 500); pg.click("[data-kept-open='202611']"); settle(pg, 700)
        ok(steps(pg)[3] == "4 Post to Tally:now" and "has gross ₹25,000" in now(pg) and "done" not in now(pg) and "Correct it in Tally" in now(pg), "9. (review M-B) the salary changed after posting: what differs and the next step, not done: " + now(pg))
        pg.evaluate("() => { window.__ent = {id: 'n1', state: 'ready', updated_at: '2026-12-02T10:00:00Z'}; }")
        pg.click("[data-kept-open='202610']"); settle(pg, 700)
        ok(steps(pg)[3] == "4 Post to Tally:now" and "The journal for Oct 2026 is made. Approve it on Daily Check › Entries." in now(pg), "9. made, not approved: where to approve it: " + now(pg))
        shot(pg, "33-made-approve-on-daily-check")
        pg.evaluate("() => { window.__ent = {id: 'n1', state: 'held', updated_at: '2026-12-02T10:00:00Z'}; }")
        pg.click("[data-kept-open='202611']"); settle(pg, 500); pg.click("[data-kept-open='202610']"); settle(pg, 700)
        ok("Daily Check has a question about Oct 2026’s journal. Answer it on Daily Check › Needs you." in now(pg) and "Approve" not in now(pg), "9. (review low 1, review 6 #7) held: answer Daily Check's question on Needs you: " + now(pg))
        pg.evaluate("() => { window.__ent = {id: 'n1', state: 'approving', updated_at: new Date(Date.now() - 2 * 3600e3).toISOString()}; }")
        pg.click("[data-kept-open='202611']"); settle(pg, 500); pg.click("[data-kept-open='202610']"); settle(pg, 700)
        ok("stopped part-way" in now(pg) and "being" not in now(pg), "9. (review low 2) an approval claimed 2 hours ago: stuck, not 'being posted now': " + now(pg))
        pg.evaluate("() => { window.__ent = null; }")
        print("== 10. (review M5) the month picker while a saved month is open")
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 500)
        ok(pg.locator("[data-step=read]").count() == 0 and pg.locator("[data-keep]").count() == 0 and steps(pg)[0] == "1 Salaries:now" and pg.input_value("[data-sheet-month] input") == "2026-09", "10. a month with nothing saved: step 1 for Sep, nothing offered to save")
        shot(pg, "34-picker-month-with-nothing-saved")
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 500)
        ok(pg.locator("[data-how=kept]").count() == 1 and "Nov 2026 salaries" in pg.inner_text("[data-step=read]") and pg.input_value("[data-sheet-month] input") == "2026-11", "10. a month saved: its salaries opened")
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 500)
        ok("Oct 2026 salaries" in pg.inner_text("[data-step=read]") and pg.locator("[data-keep]").count() == 0, "10. another saved month: opened, never 'Save' under the picker")
        ctx.close()
        print("== 11. (review M4) staff, the posting not chosen")
        ctx, pg = page(br, {"role": "staff", "salary": SAL})
        pg.click("[data-kept-open='202611']"); settle(pg, 500)
        shot(pg, "35-staff-ask-the-owner")
        ok("Ask the owner to choose how salary goes into Tally." in now(pg) and pg.locator("[data-method] [data-pick]").first.is_disabled(), "11. staff: ask the owner: " + now(pg))
        ctx.close()
        print("== 12. (review M6) a read-only viewer")
        ctx, pg = page(br, {"role": "viewer", "method": "journal", "salary": SAL})
        pg.evaluate("() => { window.__ent = {id: 'n1', state: 'ready', updated_at: '2026-12-02T10:00:00Z'}; }"); pg.evaluate(CLOUD); settle(pg, 300)
        pg.click("[data-kept-open='202611']"); settle(pg, 700)
        shot(pg, "36-viewer-waits-for-approval")
        ok("waits for the owner or staff to approve it" in now(pg) and "approve it here" not in now(pg).lower() and pg.locator("[data-make-now]").count() == 0, "12. viewer, entry made: waits for the owner or staff: " + now(pg))
        pg.evaluate("() => { window.__ent = null; }"); pg.click("[data-kept-open='202610']"); settle(pg, 700)
        ok("the owner or staff approve it" in now(pg) and "approve it tomorrow" not in now(pg), "12. viewer, nothing made yet: words that match: " + now(pg))
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok(pg.locator("[data-keep]").count() == 0, "12. (review low 5) a viewer is offered no Save")
        ctx.close()
        print("== 13. (review M-A) unsaved salaries are never thrown away")
        ctx, pg = page(br, {"method": "journal", "salary": SAL})
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 300)
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]")
        f(pg, 0, "Employee", "Test Person Three"); f(pg, 0, "Basic", "12000"); f(pg, 0, "HRA", "4800"); settle(pg, 200)
        pg.click("[data-manual-done]"); settle(pg, 300)
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
        lv = pg.inner_text("[data-pr-leave]") if pg.locator("[data-pr-leave]").count() else ""
        ok("Sep 2026’s salaries are not saved yet." in lv and pg.evaluate(PRIMARY) == ["Save them"] and "Leave without saving" in lv and "Stay" in lv, "13. leaving unsaved salaries asks first; Save them the one primary (%s): %s" % (pg.evaluate(PRIMARY), lv))
        shot(pg, "39-unsaved-leave-question")
        pg.click("[data-leave-stay]"); settle(pg, 300)
        ok(pg.locator("[data-pr-leave]").count() == 0 and "Sep 2026 salaries" in pg.inner_text("[data-step=read]") and pg.input_value("[data-sheet-month] input") == "2026-09", "13. Stay: Sep's salaries still there")
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400); pg.click("[data-leave-go]"); settle(pg, 400)
        ok(pg.locator("[data-how=kept]").count() == 1 and "Nov 2026 salaries" in pg.inner_text("[data-step=read]"), "13. Leave without saving: Nov's saved salaries opened")
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 400)
        ok(pg.locator("[data-how=manual]").count() == 1 and "Sep 2026 salaries" in pg.inner_text("[data-step=read]") and pg.locator("[data-keep]").count() == 1, "13. back to Sep: the unsaved salaries shown again, to save")
        pg.fill("[data-sheet-month] input", "2026-12"); settle(pg, 400); pg.click("[data-leave-go]"); settle(pg, 400)
        ok(steps(pg)[0] == "1 Salaries:now" and "You uploaded salaries for" not in now(pg), "13. a month with nothing: step 1")
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400); pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 400)
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400); pg.click("[data-leave-save]"); settle(pg, 600)
        ok(any(r.get("month") == "202609" for r in pg.evaluate("() => S.books.salary")) and "Nov 2026 salaries" in pg.inner_text("[data-step=read]"), "13. Save them: Sep saved, then Nov opened")
        # a sheet read and not saved, left, and back
        pg.fill("[data-sheet-month] input", "2026-08"); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.fill("[data-sheet-month] input", "2026-07"); settle(pg, 400); pg.click("[data-leave-go]"); settle(pg, 400)
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 400)
        ok("Oct 2026 salaries" in pg.inner_text("[data-step=read]") and pg.locator("[data-how=kept]").count() == 0 and pg.locator("[data-keep]").count() == 1, "13. the sheet left unsaved: shown again for its month, to save")
        # typed and not saved: said on the month's step 1, with Continue
        pg.click("[data-leave-stay]") if pg.locator("[data-pr-leave]").count() else None
        ctx.close()
        ctx, pg = page(br, {"method": "journal"})
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); f(pg, 0, "Employee", "Test Person Four"); f(pg, 0, "Basic", "10000"); settle(pg, 200)
        pg.click("[data-manual-cancel]"); settle(pg, 300)
        ok(("You typed salaries for %s and did not save them." % MON) in now(pg) and pg.evaluate(PRIMARY) == ["Continue"], "13. typed, not saved: said on step 1, Continue the one primary (%s): %s" % (pg.evaluate(PRIMARY), now(pg)))
        pg.click("[data-pr-continue]"); settle(pg, 300)
        ok(pg.locator("[data-step=manual]").count() == 1 and pg.input_value("input[aria-label='Employee row 1']") == "Test Person Four", "13. Continue: the typed salaries back")
        ctx.close()
        print("== 14. (review low 3) Tally Payroll signed in, a pay head missing, no entry")
        ctx, pg = page(br, {"tally": True}); pg.evaluate(CLOUD); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-preview=tally]", timeout=10000); settle(pg, 300)
        pg.evaluate("() => { window.__reads = 0; }"); pg.click("[data-keep]"); settle(pg, 900)
        ok("Pick the Tally pay head for Basic below." in now(pg) and "Make the Tally Payroll entry now" not in pg.evaluate(PRIMARY) and pg.locator("[data-make-now][data-held]").count() == 1, "14. the pay head first; Make the entry now held (%s)" % pg.evaluate(PRIMARY))
        ok(pg.evaluate("window.__reads") <= 2, "14. (review low 4) saving the month: at most one read of the entry and one of the voucher's (%s)" % pg.evaluate("window.__reads"))
        ctx.close()
        print("== 15. (review low 6) the month the page starts on, at the month's end and start")
        for at, want in (("2026-12-31T12:00:00+05:30", "2026-11"), ("2027-03-30T12:00:00+05:30", "2027-02"), ("2027-03-01T12:00:00+05:30", "2027-02"), ("2027-01-01T12:00:00+05:30", "2026-12")):
            ctx, pg = page(br, {}, clock=at)
            ok(pg.input_value("[data-sheet-month] input") == want, "15. on %s the page starts on %s (%s)" % (at[:10], want, pg.input_value("[data-sheet-month] input")))
            ctx.close()
        print("== 16. (review 3 H1) another client's unsaved salaries")
        ctx, pg = page(br, {"method": "journal", "c2": True})
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok(pg.evaluate("() => Drafts.anyDirty()"), "16. (review 3 low e) salaries not saved: the app knows (its leave question, the browser's on reload)")
        pg.evaluate("() => Route.apply('#/c/c2/books/payroll')"); settle(pg, 1200)
        ask = pg.inner_text("[data-leave-ask]") if pg.locator("[data-leave-ask]").count() else ""
        shot(pg, "40-leave-page-question")
        ok("Sample Traders Pvt Ltd" in ask and "Oct 2026" in ask, "16. (review 3/4 low e) leaving for another client asks first, naming the client and month: " + ask.replace("\n", " ")[:120])
        if pg.locator("[data-leave-ask] [data-leave=drop]").count(): pg.click("[data-leave-ask] [data-leave=drop]"); settle(pg, 900)
        t = txt(pg)
        ok(pg.evaluate("() => CO().id") == "c2" and pg.locator("[data-step=read]").count() == 0 and pg.locator("[data-keep]").count() == 0 and "Test Person" not in t and steps(pg)[0] == "1 Salaries:now", "16. c2's Payroll: its own state, nothing of c1's")
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 500)
        ok(pg.locator("[data-step=read]").count() == 0 and "Test Person" not in txt(pg) and "You uploaded" not in now(pg), "16. c2, picker on Oct: still nothing of c1's")
        pg.evaluate("() => Route.apply('#/c/c1/books/payroll')"); settle(pg, 1200)
        ok(pg.evaluate("() => CO().id") == "c1" and "Oct 2026 salaries" in (pg.inner_text("[data-step=read]") if pg.locator("[data-step=read]").count() else "") and pg.locator("[data-keep]").count() == 1, "16. back to c1: its unsaved salaries there again, to save")
        pg.evaluate("() => { S.books = window.__b2; }"); pg.click("[data-keep]"); settle(pg, 400)
        ok(pg.evaluate("() => (window.__b2.salary || []).length") == 0, "16. a save never writes rows into another client's books (%s rows)" % pg.evaluate("() => (window.__b2.salary || []).length"))
        pg.evaluate("() => { S.books = window.__b1; render(); }"); settle(pg, 300)
        pg.click("#side .side-link[data-side='Bank'], nav button:has-text('Bank')") if pg.locator("#side .side-link[data-side='Bank'], nav button:has-text('Bank')").count() else pg.evaluate("() => goClient('bank')")
        settle(pg, 900)
        ok(pg.locator("[data-leave-ask]").count() == 1, "16. (review 3 low e) leaving by the menu asks too")
        if pg.locator("[data-leave-ask] [data-leave=stay]").count(): pg.click("[data-leave-ask] [data-leave=stay]"); settle(pg, 1200)
        ok(pg.locator("[data-payroll]").count() == 1 and pg.locator("[data-keep]").count() == 1, "16. Stay: back on Payroll with the salaries")
        pg.evaluate("async () => { window.saveBooks = window.__realSave; await saveBooks(); }")
        pg.evaluate("() => Route.apply('#/c/c2/books/payroll')"); settle(pg, 1200)
        if pg.locator("[data-leave-ask] [data-leave=save]").count(): pg.click("[data-leave-ask] [data-leave=save]"); settle(pg, 900)
        c1sal = pg.evaluate("async () => ((await Books.load('c1')) || {}).salary || []")
        held16 = "c1" in pg.evaluate("() => window.FinComPayrollHeld()"); got16 = any(r.get("month") == "202610" for r in c1sal)
        ok(pg.evaluate("() => (window.__b2.salary || []).length") == 0 and got16 != held16, "16. (review 4, review 6 #1/#2) the leave question while switching client: saved into the client the rows belong to, or kept for it, never into the other (saved %s, kept %s)" % (got16, held16))
        ctx.close()
        print("== 17. (review 3 M1/M3) Tally Payroll part in Tally's books")
        ctx, pg = page(br, {"tally": True})
        pg.evaluate("() => { window.__ent = {id: 'n2', state: 'approved', updated_at: '2026-12-03T10:00:00Z', decided_at: '2026-12-03T09:00:00Z'}; }"); pg.evaluate(CLOUD); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-preview=tally]", timeout=10000); settle(pg, 300)
        pg.select_option("[data-preview=tally] select[aria-label^='Tally pay head']", "Basic Pay"); settle(pg, 200)
        pg.click("[data-keep]"); settle(pg, 900)
        ok("Approved on 03-Dec-2026" in now(pg), "17. approved, the part not in Tally's books: approved: " + now(pg))
        # the part as Tally keeps it: the voucher, and its employees' pay heads (the allocations), as FinCom built them
        if pg.locator("[data-preview=tally] [data-more^=xml-] .pr-more-btn").count(): pg.click("[data-preview=tally] [data-more^=xml-] .pr-more-btn"); settle(pg, 200)
        xml = pg.inner_text("[data-xml]") if pg.locator("[data-xml]").count() else ""
        allocs = []
        for emp in xml.split("<EMPLOYEEENTRIES.LIST>")[1:]:
            nm = emp.split("<EMPLOYEENAME>")[1].split("</EMPLOYEENAME>")[0]
            for ph in emp.split("<PAYHEADALLOCATIONS.LIST>")[1:]:
                allocs.append({"guid": "tp1", "employee": nm, "head": ph.split("<PAYHEADNAME>")[1].split("</PAYHEADNAME>")[0], "amt": float(ph.split("<AMOUNT>")[1].split("</AMOUNT>")[0])})
        def part(narr, with_allocs):
            pg.evaluate("([n, al]) => { S.books.vouchers = S.books.vouchers.filter((v) => v.id !== 'tp1'); S.books.vouchers.push({id: 'tp1', date: '20261031', type: 'Payroll', no: '9', narr: n, ent: []}); S.books.payroll.allocs = (S.books.payroll.allocs || []).filter((a) => a.guid !== 'tp1').concat(al); }", [narr, allocs if with_allocs else []])
            pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 400); pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 900)
        part("Salary for Oct 2026 as per the salary sheet (3 employees, part 1 of 2) TDSDesk:dc-tp-202610-c1-p1", True)
        ok(len(allocs) >= 3 and "Posted" not in now(pg) and "Part 1 of 2 is in Tally" in now(pg), "17. (review 4) only part 1 of 2 in Tally's books: not posted, said: " + now(pg))
        part("Salary for Oct 2026 as per the salary sheet (3 employees) TDSDesk:dc-tp-202610-c1-p1", False)
        ok("Posted" not in now(pg), "17. (review 4) a part with no employees' figures: not posted: " + now(pg))
        part("Salary for Oct 2026 as per the salary sheet (3 employees) TDSDesk:dc-tp-202610-c1-p1", True)
        ok("Posted to Tally" in now(pg) and all(x.endswith(":done") for x in steps(pg)) and pg.locator("[data-make-now]").count() == 0, "17. every part in Tally's books with FinCom's figures: posted, no Make now: " + now(pg))
        ctx.close()
        print("== 18. (review 3 M2, low b, c, d)")
        ctx, pg = page(br, {"method": "journal", "salary": SAL})
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.click("[data-manual]"); settle(pg, 300)
        ok(pg.locator("[data-step=manual]").count() == 1 and pg.input_value("[data-step=manual] input[type=month]") == "2026-10", "18. M2: Type in salaries with Oct's sheet open: typing for Oct, not Nov (%s)" % (pg.input_value("[data-step=manual] input[type=month]") if pg.locator("[data-step=manual]").count() else ""))
        pg.click("[data-manual-cancel]"); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400)
        ok(pg.locator("[data-pr-leave]").count() == 1, "18. leaving Oct's unsaved sheet asks")
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 400)
        ok(pg.locator("[data-pr-leave]").count() == 0, "18. low b: picking the rows' own month closes the question")
        pg.fill("[data-sheet-month] input", "2026-11"); settle(pg, 400); pg.click("[data-leave-save]"); settle(pg, 500)
        ok(pg.locator("[data-replace-warn]").count() == 1, "18. low c: Save them on a month already saved: Replace asked")
        pg.click("[data-keep-sure]"); settle(pg, 900)
        ok("Nov 2026 salaries" in pg.inner_text("[data-step=read]") and pg.locator("[data-how=kept]").count() == 1 and sum(1 for r in pg.evaluate("() => S.books.salary") if r.get("month") == "202610") == 3, "18. low c: replaced, then on to the month picked (Nov)")
        ctx.close()
        ctx, pg = page(br, {"tally": True}); pg.evaluate(CLOUD); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-preview=tally]", timeout=10000); settle(pg, 300)
        pg.click("[data-keep]"); settle(pg, 900)
        if pg.locator("[data-make-now]").count(): pg.click("[data-make-now]"); settle(pg, 800)
        sd = pg.inner_text("[data-now-said]") if pg.locator("[data-now-said]").count() else ""
        ok("Pick the Tally pay head below, then approve it here." in now(pg) and "Approve it on this page" not in sd and "approve" not in sd.replace("only when you approve it", ""), "18. low d (review 6 #6-#8): made with a pay head to pick: the line says pick it, then approve; the card does not say it again (line %r, card %r)" % (now(pg), sd[:140]))
        ctx.close()
        print("== 19. (review 4 HIGH) Save while the books are still opening")
        ctx, pg = page(br, {"method": "journal", "salary": [SAL[0]]})
        pg.evaluate("""async () => { window.saveBooks = window.__realSave; S.books.vouchers = [{id: 'v1', date: '20261005', type: 'Journal', narr: 'made-up one', ent: [{l: 'Rent', a: -1000}, {l: 'Bank', a: 1000}]}, {id: 'v2', date: '20261006', type: 'Journal', narr: 'made-up two', ent: [{l: 'Rent', a: -500}, {l: 'Bank', a: 500}]}];
          S.books.map = Object.assign({}, S.books.map, {Rent: {kind: 'expense'}}); await saveBooks(); }""")
        STORE = """async () => { Books.mem.delete('c1'); const d = await Books.load('c1'); const o = {}; Object.keys(d || {}).sort().forEach((k) => { if (k !== 'salary') o[k] = d[k]; }); return {rest: JSON.stringify(o), salary: (d && d.salary || []).map((r) => r.month + ':' + r.name)}; }"""
        st0 = pg.evaluate(STORE)
        ok('"v1"' in st0["rest"] and '"Rent"' in st0["rest"], "19. the store holds the client's books (2 entries, the map)")
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.evaluate("() => { window.__full = S.books; S.books = {cid: 'c1', loading: true}; render(); }"); settle(pg, 300)
        shot(pg, "41-books-opening-no-save")
        ok(pg.locator("[data-keep]").count() == 0 and pg.locator("[data-opening]").count() == 1 and pg.locator("[data-opening]").is_disabled() and "Opening Sample Traders Pvt Ltd’s books…" in now(pg), "19. books opening: Save greyed, 'Opening <client>'s books…' on the line: " + now(pg))
        r = pg.evaluate("async () => await saveBooks()")
        ok(r and r.get("ok") is False and "still opening" in r.get("why", ""), "19. saveBooks refuses the placeholder: %s" % r)
        st1 = pg.evaluate(STORE)
        ok(st1 == st0, "19. the store is unchanged (nothing written while the books open)")
        pg.evaluate("() => { S.books = window.__full; render(); }"); settle(pg, 400)
        pg.click("[data-keep]"); settle(pg, 600)
        st2 = pg.evaluate(STORE)
        ok(st2["rest"] == st0["rest"] and any(x.startswith("202610:") for x in st2["salary"]) and "202611:Test Person One" in st2["salary"], "19. books open: Save works, every other part of the books identical, salary added (%s)" % st2["salary"])
        # the leave question's Save while the books open: into this client's books in memory, else kept
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 300)
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); f(pg, 0, "Employee", "Test Person Five"); f(pg, 0, "Basic", "9000"); settle(pg, 200)
        pg.click("[data-manual-done]"); settle(pg, 300)
        st3 = pg.evaluate(STORE)
        pg.evaluate("() => { window.__full = S.books; S.books = {cid: 'c1', loading: true}; Books.mem.delete('c1'); }")
        ok(pg.evaluate("() => Drafts.save('payroll:c1')") is False and pg.evaluate(STORE) == st3, "19. leave-question Save, books opening and not in memory: nothing written, kept")
        pg.evaluate("async () => { await Books.load('c1'); }")
        # (review 5) the books in memory, while this same client's books are still opening: never written (the opening copies
        # them; a write there was lost from the books opened), kept
        ok(pg.evaluate("() => Drafts.save('payroll:c1')") is False and pg.evaluate(STORE) == st3, "19. leave-question Save, this client's books opening (in memory too): nothing written, kept")
        # (review 6 #1/#2) another client open: nothing written anywhere (no read-merge-write of this client's store), kept
        pg.evaluate("() => { S.books = {cid: 'zz', loading: false, vouchers: [], salary: []}; }")
        ok(pg.evaluate("() => Drafts.save('payroll:c1')") is False and pg.evaluate(STORE) == st3 and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "19. leave-question Save, another client open: nothing written into this client's store, kept for it")
        # the client opened again: its Sep salaries there, saved on its own Payroll, every other part of the books identical
        pg.evaluate("async () => { Books.mem.delete('c1'); S.books = Object.assign({}, await Books.load('c1')); render(); }"); settle(pg, 300)
        if pg.locator("[data-keep]").count(): pg.click("[data-keep]"); settle(pg, 700)
        st4 = pg.evaluate(STORE)
        ok(st4["rest"] == st0["rest"] and "202609:Test Person Five" in st4["salary"], "19. Sep saved on the client's own Payroll: every other part identical (%s)" % st4["salary"])
        # a sheet read again that is the month as saved: not unsaved
        pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok(not pg.evaluate("() => Drafts.anyDirty()") and "c1" not in pg.evaluate("() => window.FinComPayrollHeld()"), "19. (low) the same sheet as the month saved: not counted as unsaved")
        ctx.close()
        print("== 20. (review 4) signed out: unsaved salaries forgotten")
        ctx, pg = page(br, {"method": "journal"})
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok("c1" in pg.evaluate("() => window.FinComPayrollHeld()") and pg.evaluate("() => Drafts.anyDirty()"), "20. unsaved salaries held before signing out")
        pg.evaluate("() => { try { signOutHere('Signed out.', false, '', true); } catch (e) {} }"); settle(pg, 600)
        ok(pg.evaluate("() => window.FinComPayrollHeld()") == [] and not pg.evaluate("() => Drafts.anyDirty()") and not pg.evaluate("() => Object.keys(Drafts.secs).some((k) => /^payroll:/.test(k))"), "20. signed out: nothing held, no leave question, no 'Leave site?'")
        ctx.close()
        ctx.close()
        print("== 21. (review 5 #1) a sheet read again with another Basic/HRA split (the same totals) is not the month as saved")
        ctx, pg = page(br, {"method": "journal"})
        pg.evaluate("async () => { window.saveBooks = window.__realSave; await saveBooks(); }")
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.click("[data-keep]"); settle(pg, 600)
        SF2 = os.path.join(tmp, "salary-oct-split.csv"); open(SF2, "w").write(SHEET.replace("31,20000,8000,28000", "31,22000,6000,28000"))
        pg.set_input_files("[data-sheet-in]", SF2); pg.wait_for_selector("[data-how=rule]", timeout=10000); settle(pg, 400)
        ok(pg.evaluate("() => Drafts.anyDirty()") and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "21. another split of the same totals: counted as not saved")
        pg.evaluate("() => goClient('bank')"); settle(pg, 900)
        ok(pg.locator("[data-leave-ask]").count() == 1, "21. leaving the page asks first")
        if pg.locator("[data-leave-ask] [data-leave=stay]").count(): pg.click("[data-leave-ask] [data-leave=stay]"); settle(pg, 900)
        ctx.close()
        print("== 22. (review 5 #2, review 6 #1) the leave question's Save while this client's books open from this browser's copy")
        ctx, pg = page(br, {"method": "journal"})
        pg.evaluate("async () => { window.saveBooks = window.__realSave; await saveBooks(); }")
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        # openBooksNow's copy of the books kept in memory (Books.mem), still loading
        pg.evaluate("async () => { Books.mem.delete('c1'); const m = await Books.load('c1'); window.__full = S.books; S.books = Object.assign({loading: true, cached: true}, m); }")
        r = pg.evaluate("() => Drafts.save('payroll:c1')"); settle(pg, 500)
        sal = pg.evaluate("async () => { S.books.loading = false; delete S.books.cached; await saveBooks(); Books.mem.delete('c1'); const d = await Books.load('c1'); return (d.salary || []).map((x) => x.month + ':' + x.name); }")
        ok(r is False and not any(x.startswith("202610:") for x in sal) and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "22. (review 6 #1) still loading: nothing written (never 'saved' into a copy the opening replaces), the rows kept for c1 (%s, %s)" % (r, sal))
        ctx.close()
        print("== 22b. (review 6 #1/#2) the leave question's Save for a client not open: nothing written, kept and said")
        ctx, pg = page(br, {"method": "journal"})
        pg.evaluate("async () => { window.saveBooks = window.__realSave; await saveBooks(); }")
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.evaluate("() => { window.__toasts = []; const t = window.toast; window.toast = function(m) { window.__toasts.push(String(m)); return t.apply(this, arguments); }; }")
        st0 = pg.evaluate("async () => { window.__full = S.books; S.books = {cid: 'zz', loading: false, vouchers: [], salary: []}; const d = await Books.read('c1', 0); return JSON.stringify(d); }")
        r = pg.evaluate("() => Drafts.save('payroll:c1')"); settle(pg, 800)
        st1 = pg.evaluate("async () => JSON.stringify(await Books.read('c1', 0))")
        ts = pg.evaluate("() => window.__toasts")
        ok(r is False and st1 == st0 and "Kept for Sample Traders Pvt Ltd, Oct 2026. Open Payroll for Sample Traders Pvt Ltd to save them." in ts and not any(" saved" in t for t in ts) and "c1" in pg.evaluate("() => window.FinComPayrollHeld()"), "22b. another client open: nothing written into c1's store, kept and said (%s, %s)" % (r, ts))
        ctx.close()
        print("== 23. (review 5 #3) another person signed in: Payroll holds nothing and the browser asks nothing")
        ctx, pg = page(br, {"method": "journal"})
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.evaluate("() => { forgetUnsaved(); render(); }"); settle(pg, 400)
        ok(pg.evaluate("() => window.FinComPayrollHeld()") == [] and not pg.evaluate("() => Drafts.anyDirty()"), "23. forgotten, then the page drawn again: nothing held, nothing asked (%s)" % pg.evaluate("() => window.FinComPayrollHeld()"))
        ctx.close()
        ctx, pg = page(br, {"method": "journal"})
        dlg = []; pg.on("dialog", lambda d: (dlg.append(d.type), d.accept()))
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        pg.click("[data-step=read] .pr-title")  # a person's press on the page (the browser asks on leaving only after one)
        pg.evaluate("() => { LocalOwner.leave(); render(); }"); pg.wait_for_timeout(2500)
        ok(dlg == [], "23. another tab signed in as someone else (LocalOwner.leave): the page reloads without 'Leave site?' (%s)" % dlg)
        ctx.close()
        print("== 24. (review 5 #4/#11) the books could not be opened; the books still opening")
        ctx, pg = page(br, {"method": "journal", "salary": SAL})
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 300)
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); f(pg, 0, "Employee", "Test Person Three"); f(pg, 0, "Basic", "12000"); settle(pg, 200)
        pg.click("[data-manual-done]"); settle(pg, 300)
        pg.evaluate("() => { window.__full = S.books; S.books = {cid: 'c1', loading: true}; render(); }"); settle(pg, 300)
        ok("Opening Sample Traders Pvt Ltd’s books" in now(pg) and "then save" not in now(pg), "24. still opening: the line says so, not 'then save': " + now(pg))
        pg.evaluate("() => { S.books.openFailed = 'made-up reason'; render(); }"); settle(pg, 600)
        shot(pg, "42-books-could-not-open")
        ok(pg.locator("[data-opening]").count() == 0 and "could not open Sample Traders Pvt Ltd’s books" in now(pg) and "made-up reason" in now(pg) and "Checking" not in now(pg), "24. failed: said on the line, with the reason, no spinner: " + now(pg))
        ok(pg.evaluate(PRIMARY) == ["Try again"] and pg.locator("[data-keep]").count() == 0, "24. failed: one primary, Try again (%s)" % pg.evaluate(PRIMARY))
        pg.evaluate("() => { window.openBooks = async (cid) => { S.books = window.__full; }; }")
        if pg.locator("[data-pr-retry]").count(): pg.click("[data-pr-retry]"); settle(pg, 600)
        ok(pg.locator("[data-keep]").count() == 1 and "Sep 2026 salaries" in pg.inner_text("[data-step=read]"), "24. Try again: the books open, the salaries still on the page, Save offered")
        ctx.close()
        TP_CLOUD = """(o) => { TCloud.postThrough = () => ({version: '2.5.22', computer: 'MADEUP-PC-07', user: 'madeup.login', id: 'x1'});
          window.__drafts = o.drafts || []; window.__now = []; Cloud.on = () => true; window.__reads = 0;
          Cloud.api = async (p) => { p = String(p); if (p.startsWith('night_entries')) { window.__reads++; return window.__ent ? [window.__ent] : []; }
            if (p.startsWith('client_book_items')) return window.__drafts.map((d) => ({item: d.id, data: JSON.parse(JSON.stringify(d)), updated_at: '2026-12-03T10:00:00Z', updated_by: 'x', deleted: false})); return []; };
          Cloud.fn = async (fn, body) => { window.__now.push(body); return {kind: 'made', id: 'n1', state: 'ready', words: ''}; }; render(); return true; }"""
        APPROVED = "() => { window.__ent = {id: 'n2', state: 'approved', updated_at: '2026-12-03T10:00:00Z', decided_at: '2026-12-03T09:00:00Z'}; }"
        def tally_oct(pg):
            pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
            pg.click("[data-save-rule]"); pg.wait_for_selector("[data-preview=tally]", timeout=10000); settle(pg, 300)
            pg.select_option("[data-preview=tally] select[aria-label^='Tally pay head']", "Basic Pay"); settle(pg, 200)
            pg.click("[data-keep]"); settle(pg, 1200)
        def reopen(pg):
            pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 400)
            if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 300)
            pg.fill("[data-sheet-month] input", "2026-10"); settle(pg, 900)
        print("== 25. (review 5 #5) Tally Payroll: the card says 'Posted to Tally' only when Tally has every part")
        D = [{"id": "dc-tp-202610-c1-p1", "dedupe": "payroll:202610", "part": 1, "parts": 2, "vouchers": [{"employees": 2}], "results": {"dc-tp-202610-c1-p1": {"ok": True, "created": 1, "tallyId": "T1"}}},
             {"id": "dc-tp-202610-c1-p2", "dedupe": "payroll:202610", "part": 2, "parts": 2, "vouchers": [{"employees": 1}], "results": {"dc-tp-202610-c1-p2": {"ok": False, "state": "sent", "msg": "Queued."}}}]
        ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": D}); settle(pg, 300); tally_oct(pg)
        pf = pg.inner_text("[data-proof]") if pg.locator("[data-proof]").count() else ""
        acc = pg.inner_text("[data-preview=tally] [data-account]") if pg.locator("[data-preview=tally] [data-account]").count() else ""
        shot(pg, "43-tp-part-queued")
        ok("Posted to Tally" not in pf and "Not all in Tally yet" in pf and "Part 2 of 2" in pf and "none left" not in acc, "25. part 2 queued: 'Not all in Tally yet', the parts said, never 'none left' (%r / %r)" % (pf[:160], acc))
        ctx.close()
        D2 = [dict(D[0], results={"dc-tp-202610-c1-p1": {"ok": False, "state": "failed", "msg": "Tally said: pay head not found."}}), dict(D[1], results={"dc-tp-202610-c1-p2": {"ok": False, "state": "failed", "msg": "Tally said: pay head not found."}})]
        ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": D2}); settle(pg, 300); tally_oct(pg)
        pf = pg.inner_text("[data-proof]") if pg.locator("[data-proof]").count() else ""
        ok("Posted to Tally" not in pf and pf.startswith("Not in Tally"), "25. both parts failed: never 'Posted to Tally'; (check 1 low 3) titled Not in Tally, as no part is (%r)" % pf[:160])
        ctx.close()
        print("== 26. (review 5 #6) Tally Payroll in Tally with other figures: what differs is said")
        ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": []}); settle(pg, 300); tally_oct(pg)
        if pg.locator("[data-preview=tally] [data-more^=xml-] .pr-more-btn").count(): pg.click("[data-preview=tally] [data-more^=xml-] .pr-more-btn"); settle(pg, 200)
        xml = pg.inner_text("[data-xml]") if pg.locator("[data-xml]").count() else ""
        al = []
        for emp in xml.split("<EMPLOYEEENTRIES.LIST>")[1:]:
            nm = emp.split("<EMPLOYEENAME>")[1].split("</EMPLOYEENAME>")[0]
            for ph in emp.split("<PAYHEADALLOCATIONS.LIST>")[1:]:
                al.append({"guid": "tp1", "employee": nm, "head": ph.split("<PAYHEADNAME>")[1].split("</PAYHEADNAME>")[0], "amt": float(ph.split("<AMOUNT>")[1].split("</AMOUNT>")[0])})
        extra = [{"guid": "tp1", "employee": "Test Person Extra", "head": "Basic Pay", "amt": al[0]["amt"]}]
        pg.evaluate("([n, al]) => { S.books.vouchers.push({id: 'tp1', date: '20261031', type: 'Payroll', no: '9', narr: n, ent: []}); S.books.payroll.allocs = (S.books.payroll.allocs || []).concat(al); }", ["Salary for Oct 2026 as per the salary sheet (4 employees) TDSDesk:dc-tp-202610-c1-p1", al + extra])
        reopen(pg)
        shot(pg, "44-tp-other-figures-in-tally")
        ok("Test Person Extra" in now(pg) and "differ" in now(pg) and "goes to Tally when" not in now(pg) and "Posted" not in now(pg), "26. one more employee in Tally: named, not 'goes to Tally when': " + now(pg))
        al2 = [dict(a) for a in al]; al2[0]["amt"] = al2[0]["amt"] + 0.5
        pg.evaluate("(al) => { S.books.payroll.allocs = S.books.payroll.allocs.filter((a) => a.guid !== 'tp1').concat(al); }", al2)
        reopen(pg)
        ok(al2[0]["employee"] in now(pg) and "differ" in now(pg) and "goes to Tally when" not in now(pg), "26. one amount 0.50 off: the employee named: " + now(pg))
        ctx.close()
        print("== 27. (review 5 #7) the journal card never says posted from another client's books")
        ctx, pg = page(br, {"method": "journal", "salary": SAL})
        pg.evaluate("() => { window.__ent = null; }"); pg.evaluate(CLOUD); settle(pg, 300)
        pg.evaluate("(v) => { S.books.vouchers.push({id: 'vx1', date: '20261202', type: 'Journal', narr: 'Salary Nov 2026 | TDSDesk:' + v, ent: [{l: 'Salary', a: -28000}, {l: 'Salary Payable', a: 28000}]}); S.books.cid = 'zz'; }", VID)
        pg.click("[data-kept-open='202610']"); settle(pg, 500); pg.click("[data-kept-open='202611']"); settle(pg, 900)
        jp = pg.inner_text("[data-preview=journal]") if pg.locator("[data-preview=journal]").count() else ""
        ok("Posted to Tally" not in jp and "Checking where Nov 2026 stands" in now(pg) and pg.locator("[data-make-now]").count() == 0, "27. another client's books open: no 'Posted' card, no Make now beside 'Checking…' (%r)" % jp[:120])
        ctx.close()
        print("== 28. (review 5 #8) salary already booked by hand in Tally")
        ctx, pg = page(br, {"method": "journal", "salary": SAL})
        pg.evaluate("() => { S.books.vouchers.push({id: 'vh1', date: '20261130', type: 'Journal', no: '77', narr: 'Salary for November (made-up)', ent: [{l: 'Salary', a: -28000}, {l: 'Salary Payable', a: 28000}]}); window.__ent = null; }")
        pg.evaluate(CLOUD); settle(pg, 300)
        pg.click("[data-kept-open='202611']"); settle(pg, 900)
        shot(pg, "45-booked-by-hand")
        ok("Tally already has salary for Nov 2026 (journal no. 77, 30-Nov-2026). FinCom makes nothing more for this month." in now(pg) and pg.locator("[data-make-now]").count() == 0 and "Tonight" not in txt(pg), "28. booked by hand: said, no Make now, no promise of tonight: " + now(pg))
        ctx.close()
        print("== 29. (review 5 #9) Tally Payroll made with an old bridge: update it first, then approve")
        ctx, pg = page(br, {"tally": True}); pg.evaluate(CLOUD); settle(pg, 300); tally_oct(pg)
        if pg.locator("[data-make-now]").count(): pg.click("[data-make-now]"); settle(pg, 900)
        card = pg.inner_text("[data-make-now-card]") if pg.locator("[data-make-now-card]").count() else ""
        ok("Update FinCom Bridge (below), then approve it here." in now(pg) + " " + card and "Approve it on this page" not in card and "Approve it below" not in now(pg), "29. made: update the bridge first, said once (line %r, card %r)" % (now(pg), card[:160]))
        ctx.close()
        print("== 30. (review 5 #10) a server change arriving while the books open is kept, never sent back as a delete")
        ctx, pg = page(br, {})
        r = pg.evaluate("""async () => { window.saveBooks = window.__realSave;
          S.books = {cid: "c1", loading: false, vouchers: [{id: "v1", date: "20261005", type: "Journal", narr: "made-up", ent: [{l: "Rent Paid", a: -1000}, {l: "Bank", a: 1000}]}], map: {"Rent Paid": {kind: "expense"}}, challans: [], alloc: {}, pans: {}};
          await saveBooks();
          Cloud.on = () => true; Cloud.st.firm = Cloud.st.firm || "f1"; Cloud.st.mfa = false;
          const calls = []; Cloud.api = async (p, o) => { if (String(p).startsWith("rpc/save_book_items")) { calls.push(JSON.stringify(o && o.body)); return {ok: true, items: []}; } return []; };
          Books.mem.delete("c1"); S.books = {cid: "c1", loading: true};
          const row = {key: "map", item: ".Salary Paid", ord: 1, data: {kind: "expense", by: "server"}, seq: 7, updated_at: new Date().toISOString(), updated_by: "someone-else", deleted: false};
          await BookItems.queue("c1", () => BookItems.take("c1", [row], {first: true, cursor: true}));
          await new Promise((r) => setTimeout(r, 400));
          const saved = await Books.load("c1"); S.books = Object.assign({}, saved, {loading: false});
          await new Promise((r) => setTimeout(r, 900));
          BookItems.st.c1 && (BookItems.st.c1.clean = null); await BookItems.queue("c1", () => BookItems.pushNow("c1"));
          Books.mem.delete("c1"); const st = await Books.load("c1");
          return {open: Object.keys(S.books.map || {}), store: Object.keys((st && st.map) || {}), dels: calls.filter((c) => c.indexOf('"del":true') >= 0)}; }""")
        # (merged with next-fix-books-opening, released on staging-next: an item arriving while the books open is not taken; the
        # opening's own pull fetches it, tests/run_books_opening.py iv and viii): nothing removed, nothing sent as a delete
        ok(any("Rent Paid" in k for k in r["open"]) and any("Rent Paid" in k for k in r["store"]) and not r["dels"], "30. nothing of the books lost and no delete sent (%s)" % r)
        ctx.close()
        print("== 31. (review 5 #12) another sheet uploaded over an unsaved one: the unsaved one kept for its month")
        SEP = os.path.join(tmp, "salary-sep.csv"); open(SEP, "w").write(SHEET.replace("Oct-2026", "Sep-2026"))
        ctx, pg = page(br, {"method": "journal"})
        pg.set_input_files("[data-sheet-in]", SEP); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok("Sep 2026 salaries" in pg.inner_text("[data-step=read]"), "31. Sep's sheet read, not saved")
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-how=rule]", timeout=10000); settle(pg, 400)
        ok("Oct 2026 salaries" in pg.inner_text("[data-step=read]"), "31. Oct's sheet read over it")
        pg.fill("[data-sheet-month] input", "2026-09"); settle(pg, 400)
        if pg.locator("[data-leave-go]").count(): pg.click("[data-leave-go]"); settle(pg, 400)
        ok(pg.locator("[data-step=read]").count() == 1 and "Sep 2026 salaries" in pg.inner_text("[data-step=read]") and pg.locator("[data-keep]").count() == 1, "31. back on Sep: its unsaved salaries there, to save")
        ctx.close()
        print("== 32. (review 5 low 3) a sheet that does not add up: corrected here, starting from its rows")
        BAD = os.path.join(tmp, "salary-bad.csv"); open(BAD, "w").write(SHEET.replace("25000,Oct-2026", "24000,Oct-2026"))
        ctx, pg = page(br, {"method": "journal"})
        pg.set_input_files("[data-sheet-in]", BAD); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-step=read]", timeout=10000); settle(pg, 300)
        ok("or correct them here" in now(pg) and pg.locator("[data-manual]").inner_text().strip() == "Correct them here", "32. the line and the button: correct them here: " + now(pg))
        pg.click("[data-manual]"); pg.wait_for_selector("[data-step=manual]"); settle(pg, 200)
        ok(pg.input_value("input[aria-label='Employee row 1']") == "Test Person One" and pg.locator("[data-entry-row]").count() == 3, "32. the table starts with the sheet's rows")
        ctx.close()
        print("== 33. (review 6 #4) Tally Payroll: Approve's proof says posted; Tally's books (this client's) say otherwise")
        def xml_of(pg):
            if pg.locator("[data-preview=tally] [data-more^=xml-] .pr-more-btn").count(): pg.click("[data-preview=tally] [data-more^=xml-] .pr-more-btn"); settle(pg, 200)
            return pg.inner_text("[data-xml]") if pg.locator("[data-xml]").count() else ""
        def allocs_of(xml, guid):
            out = []
            for emp in xml.split("<EMPLOYEEENTRIES.LIST>")[1:]:
                nm = emp.split("<EMPLOYEENAME>")[1].split("</EMPLOYEENAME>")[0]
                for ph in emp.split("<PAYHEADALLOCATIONS.LIST>")[1:]:
                    out.append({"guid": guid, "employee": nm, "head": ph.split("<PAYHEADNAME>")[1].split("</PAYHEADNAME>")[0], "amt": float(ph.split("<AMOUNT>")[1].split("</AMOUNT>")[0])})
            return out
        def card(pg, sel): return pg.inner_text(sel).replace("\n", " | ") if pg.locator(sel).count() else ""
        ctx, pg = page(br, {"tally": True}); pg.evaluate(TP_CLOUD, {"drafts": []}); settle(pg, 300); tally_oct(pg)
        X = xml_of(pg); ctx.close()
        ok("<EMPLOYEEENTRIES.LIST>" in X, "33. the built Tally Payroll voucher read (%d chars)" % len(X))
        DP = [{"id": "dc-tp-202610-c1-p1", "dedupe": "payroll:202610", "part": 1, "parts": 1, "kind": "tallyPayroll", "vouchers": [{"id": "dc-tp-202610-c1-p1", "xml": X, "employees": 3}],
               "results": {"dc-tp-202610-c1-p1": {"ok": True, "created": 1, "tallyId": "T1"}}}]
        AL = allocs_of(X, "tp1") if X else []
        NAR = "Salary for Oct 2026 as per the salary sheet (3 employees) TDSDesk:dc-tp-202610-c1-p1"
        for name, how in (("proof only, the books not read since", ""), ("one more employee in Tally", "extra"), ("one amount 0.50 off in Tally", "paise"), ("cancelled in Tally", "cancel"), ("cancelled in Tally, no read time of the day (check 1 #5)", "cancel0"), ("the same figures in Tally", "right")):
            ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": DP}); settle(pg, 300); tally_oct(pg); settle(pg, 900)
            if not how: reopen(pg)
            if how:
                al = [dict(a) for a in AL]
                if how == "extra": al.append({"guid": "tp1", "employee": "Test Person Extra", "head": "Basic Pay", "amt": AL[0]["amt"]})
                if how == "paise": al[0]["amt"] += 0.5
                pg.evaluate("([n, al, c]) => { S.books.vouchers.push({id: 'tp1', date: '20261031', type: 'Payroll', no: '9', narr: n, ent: [], cancel: c}); S.books.payroll.allocs = (S.books.payroll.allocs || []).concat(al); if (c === 1) S.books.meta = Object.assign({}, S.books.meta, {cloud: {book: 'b1', days: {'20261031': '2026-12-03T10:00:00Z'}}}); }", [NAR, al, 1 if how == "cancel" else how == "cancel0"])
                reopen(pg)
            n, s, pf = now(pg), steps(pg), card(pg, "[data-proof]")
            if how in ("", "right"):
                ok(n.startswith("Posted to Tally") and all(x.endswith(":done") for x in s), "33. %s: Posted to Tally, every step done: %s" % (name, n))
            else:
                ok(not n.startswith("Posted") and "done" not in n and not all(x.endswith(":done") for x in s) and "Posted to Tally" not in pf, "33. %s: never 'Posted to Tally' (line %r, proof card %r)" % (name, n, pf[:120]))
                if how == "extra": ok("Test Person Extra" in n, "33. the extra employee named: " + n)
                if how == "paise": ok(AL[0]["employee"] in n and re.search(r"₹[\d,]+\.50(?!\d)", n) and not re.search(r"₹[\d,]+\.\d(?!\d)", n), "33. (review 7 low 2) the employee named, the 50 paise shown, in two figures: " + n)
                if how == "cancel": ok("cancelled" in n, "33. said cancelled in Tally (its day read from Tally after the approval): " + n)
                if how == "cancel0": ok("cancelled" in n and "Posted to Tally" not in pf, "33. (check 1 #5) the books hold it cancelled, no read time of the day: said cancelled, the card not 'Posted to Tally' (line %r, card %r)" % (n, pf[:80]))
            ctx.close()
        print("== 34. (review 6 #5) Tally Payroll posted, then a changed sheet saved over it (Replace): what differs said at once")
        ctx, pg = page(br, {"tally": True}); pg.evaluate(TP_CLOUD, {"drafts": DP}); settle(pg, 300); tally_oct(pg); settle(pg, 300)
        pg.evaluate(APPROVED); reopen(pg)
        ok(now(pg).startswith("Posted to Tally"), "34. posted (proof): " + now(pg))
        CH = os.path.join(tmp, "salary-oct-changed.csv"); open(CH, "w").write(SHEET.replace("T03,Test Person Three,31,12000,4800,16800,1440,200,0,15160", "T03,Test Person Three,31,13000,4800,17800,1440,200,0,16160"))
        pg.set_input_files("[data-sheet-in]", CH); settle(pg, 900)
        pg.click("[data-keep]"); settle(pg, 600)
        if pg.locator("[data-keep-sure]").count(): pg.click("[data-keep-sure]"); settle(pg, 1500)
        n = now(pg)
        ok("Test Person Three" in n and "goes to Tally when" not in n and "Posted" not in n.split(".")[0], "34. right after Replace: what differs in Tally, never 'it goes to Tally when the Tally computer is on': " + n)
        ok(txt(pg).count("Test Person Three’s net is") == 1 and pg.locator("[data-proof]").count() == 0, "34. what differs said once (on the line), no green 'Posted to Tally' card beside it (%d times, proof cards %d)" % (txt(pg).count("Test Person Three’s net is"), pg.locator("[data-proof]").count()))
        shot(pg, "46-tp-replaced-after-posting")
        ctx.close()
        print("== 35. (review 6 #6/#7, low 10a/d) the entry's state: the line and the card never disagree, one primary")
        for role, k, e in (("owner", "approving-old", {"id": "n1", "state": "approving", "updated_at": "2026-12-01T10:00:00Z"}),
                           ("staff", "approving-old", {"id": "n1", "state": "approving", "updated_at": "2026-12-01T10:00:00Z"}),
                           ("owner", "held", {"id": "n1", "state": "held", "updated_at": "2026-12-02T10:00:00Z"}),
                           ("owner", "ready", {"id": "n1", "state": "ready", "updated_at": "2026-12-02T10:00:00Z"}),
                           ("owner", "rejected", {"id": "n1", "state": "rejected", "updated_at": "2026-12-02T10:00:00Z", "decided_at": "2026-12-02T09:00:00Z"})):
            ctx, pg = page(br, {"method": "journal", "salary": SAL, "role": role}); pg.evaluate("(e) => { window.__ent = e; }", e); pg.evaluate(CLOUD); settle(pg, 300)
            pg.click("[data-kept-open='202611']"); settle(pg, 900)
            n, mk, pr = now(pg), card(pg, "[data-make-now-card]"), pg.evaluate(PRIMARY)
            ok(len(pr) <= 1, "35. %s %s: at most one primary (%s)" % (role, k, pr))
            if k == "approving-old": ok("stopped part-way" in n and "being approved" not in mk and "being approved" not in n, "35. %s approving 2+ days ago: stopped part-way, said once, the card not 'being approved' (line %r, card %r)" % (role, n, mk))
            if k == "held":
                ok("Needs you" in n and "Entries" not in n and "Approve" not in mk and "Entries" not in mk and pr == ["Open Needs you"], "35. held: the line points to Needs you, one button there, the card says nothing else (line %r, card %r, %s)" % (n, mk, pr))
                shot(pg, "38-held-question")
            if k == "ready": ok("Approve it on Daily Check › Entries" in n and "Approve it on Daily Check" not in mk and pr == ["Open Daily Check › Entries"], "35. made, not approved: said once, on the line, with its one button (line %r, card %r, %s)" % (n, mk, pr))
            if k == "rejected": ok("rejected" in n and "book it in Tally yourself" in n, "35. rejected: what follows said: " + n)
            ctx.close()
        TE = {"id": "n2", "client_id": "c1", "state": "approving", "updated_at": "2026-12-01T10:00:00Z", "voucher": {"period": "202610", "kind": "tallyPayroll"}, "dedupe": "payroll:202610"}
        ctx, pg = page(br, {"tally": True}); pg.evaluate("(e) => { window.__ent = e; }", TE); pg.evaluate(TP_CLOUD, {"drafts": []}); settle(pg, 300); tally_oct(pg); reopen(pg)
        n, mk = now(pg), card(pg, "[data-make-now-card]")
        ok("stopped part-way" in n and "being approved" not in mk and len(pg.evaluate(PRIMARY)) <= 1, "35. Tally Payroll approving 2+ days ago: line and card agree (line %r, card %r, %s)" % (n, mk, pg.evaluate(PRIMARY)))
        ctx.close()
        print("== 36. (review 6 #8) a changed sheet not saved over a month whose Tally Payroll entry is made: one primary, no Approve")
        TR = dict(TE, state="ready", updated_at="2026-12-03T10:00:00Z")
        ctx, pg = page(br, {"tally": True}); pg.evaluate("(e) => { window.__ent = e; }", TR); pg.evaluate(TP_CLOUD, {"drafts": []}); settle(pg, 300); tally_oct(pg); reopen(pg)
        ok(pg.locator("[data-approve]").count() == 1, "36. saved and made: Approve offered (%d)" % pg.locator("[data-approve]").count())
        pg.set_input_files("[data-sheet-in]", CH); settle(pg, 1200)
        pr = pg.evaluate(PRIMARY)
        ok(pr == ["Save Oct 2026 salaries"] and pg.locator("[data-approve]").count() == 0 and pg.locator("[data-approve-wait]").count() == 1, "36. not saved: one primary (Save), no Approve, why said (%s)" % pr)
        ctx.close()
        print("== 37. (review 7 #3/#5) Tally Payroll approved, the proof says posted, these books not holding it yet")
        # the approval at 09:00 (Approve's proof: created, T1); this page's books do not have the part. Only a read of the
        # month's last day held in these books (meta.cloud.days), after the approval, says it is not in Tally
        for nm, js, posted in (("X0 no read time", "() => {}", True),
                               ("X1 the bridge read the company at 10:00, these books older", "() => { const o = TCloud.book; TCloud.book = (cid) => Object.assign({}, (() => { try { return o.call(TCloud, cid) || {}; } catch (e) { return {}; } })(), {state: {readAt: '2026-12-03T10:00:00Z'}}); }", True),
                               ("X2 these books brought into this browser now", "() => { S.books.meta = Object.assign({}, S.books.meta, {at: new Date().toISOString(), file: \"last night's copy from Tally\"}); }", True),
                               ("X3 the day held here read at 09:02 (within the read margin)", "() => { S.books.meta = Object.assign({}, S.books.meta, {cloud: {book: 'b1', days: {'20261031': '2026-12-03T09:02:00Z'}}}); }", True),
                               ("X4 the day held here read from Tally at 10:00, the part not in it", "() => { S.books.meta = Object.assign({}, S.books.meta, {cloud: {book: 'b1', days: {'20261031': '2026-12-03T10:00:00Z'}}}); }", False)):
            ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": DP}); settle(pg, 300); tally_oct(pg); settle(pg, 600)
            pg.evaluate(js); reopen(pg)
            n, pf = now(pg), card(pg, "[data-proof]")
            if posted: ok(n.startswith("Posted to Tally") and "book it" not in n and "Posted to Tally" in pf, "37. %s: 'Posted to Tally' as the proof says, never 'book it there again' (line %r, card %r)" % (nm, n, pf[:80]))
            else: ok(not n.startswith("Posted") and "do not have it" in n and "03-Dec-2026" in n, "37. %s: not in Tally, said from that read: %r" % (nm, n))
            ctx.close()
        print("== 38. (review 7 #4) Tally Payroll, an old bridge: one primary in every state")
        ctx, pg = page(br, {"tally": True}, 1366, 768); pg.evaluate(CLOUD); settle(pg, 300)
        pg.set_input_files("[data-sheet-in]", SF); pg.wait_for_selector("[data-step=map] [data-save-rule]", timeout=10000); settle(pg, 200)
        pg.click("[data-save-rule]"); pg.wait_for_selector("[data-preview=tally]", timeout=10000); settle(pg, 300)
        pg.select_option("[data-preview=tally] select[aria-label^='Tally pay head']", "Basic Pay"); settle(pg, 400)
        ok(pg.evaluate(PRIMARY) == ["Save Oct 2026 salaries"] and pg.locator("[data-bridge-download]").count() == 1, "38. F: the month's first sheet, not saved: one primary, Save; the download offered plain (%s)" % pg.evaluate(PRIMARY))
        pg.click("[data-keep]"); settle(pg, 1200)
        ok(pg.evaluate(PRIMARY) == ["Download FinCom Bridge 2.5.22"], "38. B1: saved, no entry: one primary, the download (%s)" % pg.evaluate(PRIMARY))
        ctx.close()
        ctx, pg = page(br, {"tally": True}, 1366, 768); pg.evaluate("(e) => { window.__ent = e; }", TR); pg.evaluate(CLOUD); settle(pg, 300); tally_oct(pg); reopen(pg)
        pg.set_input_files("[data-sheet-in]", CH); settle(pg, 1200)
        ok(pg.evaluate(PRIMARY) == ["Save Oct 2026 salaries"], "38. B2: the entry made, a changed sheet not saved: one primary, Save (%s)" % pg.evaluate(PRIMARY))
        ctx.close()
        print("== 39. (review 7 low 1) a part held cancelled: a newer Approve wins; part k of n said")
        ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": DP}); settle(pg, 300); tally_oct(pg); settle(pg, 600)
        pg.evaluate("([n]) => { S.books.vouchers.push({id: 'tp1', date: '20261031', type: 'Payroll', no: '9', narr: n, ent: [], cancel: true}); S.books.meta = Object.assign({}, S.books.meta, {cloud: {book: 'b1', days: {'20261031': '2026-12-03T08:00:00Z'}}}); }", [NAR]); reopen(pg)
        ok(now(pg).startswith("Posted to Tally") and "cancelled" not in now(pg), "39. cancelled in the books read at 08:00, Approve at 09:00 posted it again: Posted to Tally: " + now(pg))
        ctx.close()
        ctx, pg = page(br, {"tally": True}); pg.evaluate(TP_CLOUD, {"drafts": []}); settle(pg, 300); tally_oct(pg); settle(pg, 600)
        pg.evaluate("([n]) => { S.books.vouchers.push({id: 'tp1', date: '20261031', type: 'Payroll', no: '9', narr: n, ent: [], cancel: true}); }", [NAR.replace("(3 employees)", "(3 employees, part 1 of 2)")]); reopen(pg)
        ok(now(pg).startswith("Part 1 of 2 is cancelled in Tally") and "payroll voucher cancelled" not in now(pg), "39. part 1 of 2 cancelled: said of that part, not of the whole month: " + now(pg))
        ctx.close()
        print("== 40. (review 8 #6) Tally Payroll approved, a part not in Tally's books: said as what is known of it")
        P1 = NAR.replace("(3 employees)", "(3 employees, part 1 of 2)")
        def dp2(res2):
            return [{"id": "dc-tp-202610-c1-p%d" % k, "dedupe": "payroll:202610", "part": k, "parts": 2, "kind": "tallyPayroll", "vouchers": [{"id": "dc-tp-202610-c1-p%d" % k, "xml": X, "employees": 3}],
                     "results": {"dc-tp-202610-c1-p%d" % k: res2 if k == 2 else {"ok": True, "created": 1, "tallyId": "T1"}}} for k in (1, 2)]
        REFUSED = {"ok": False, "state": "failed", "msg": "Tally said: pay head not found."}
        for nm, drafts, books_part in (("MB part 2 in the proof, not in the books read since", dp2({"ok": True, "created": 1, "tallyId": "T2"}), True),
                                       ("MG Tally refused part 2", dp2(REFUSED), True),
                                       ("MF part 2 queued", dp2({"ok": False, "state": "sent", "msg": "Queued."}), True),
                                       ("F1 one part, Tally refused it", [dict(DP[0], results={"dc-tp-202610-c1-p1": REFUSED})], False),
                                       ("F2 one part, sent before, Tally has not confirmed it", [dict(DP[0], results={"dc-tp-202610-c1-p1": {"ok": True, "state": "posted", "unconfirmed": True, "tallyId": "", "created": None, "msg": ""}})], False)):
            ctx, pg = page(br, {"tally": True}); pg.evaluate(APPROVED); pg.evaluate(TP_CLOUD, {"drafts": drafts}); settle(pg, 300); tally_oct(pg); settle(pg, 600)
            if books_part: pg.evaluate("([n, al]) => { S.books.vouchers.push({id: 'tp1', date: '20261031', type: 'Payroll', no: '9', narr: n, ent: []}); S.books.payroll.allocs = (S.books.payroll.allocs || []).concat(al); S.books.meta = Object.assign({}, S.books.meta, {cloud: {book: 'b1', days: {'20261031': '2026-12-03T10:00:00Z'}}}); }", [P1, AL])
            reopen(pg); n = now(pg)
            if nm.startswith("MB"): ok("Part 1 of 2 is in Tally" in n and "part 2 of 2" in n and "do not have it" in n and "follow" not in n, "40. %s: Tally does not have it, book it again; never 'follows': %r" % (nm, n))
            if nm.startswith("MG"): ok("Part 1 of 2 is in Tally" in n and "pay head not found" in n and "follow" not in n, "40. %s: Tally's reason; never 'follows': %r" % (nm, n))
            if nm.startswith("MF"): ok("Part 1 of 2 is in Tally" in n and "follows when the Tally computer is on" in n, "40. %s: only a part still to go follows: %r" % (nm, n))
            if nm.startswith("F1"): ok("pay head not found" in n and "goes to Tally when" not in n and not n.startswith("Posted"), "40. %s: Tally's reason, never 'it goes to Tally when the Tally computer is on': %r" % (nm, n))
            if nm.startswith("F2"): pf = card(pg, "[data-proof]"); ok(pf.startswith("Not confirmed in Tally yet") and "Not in Tally" not in pf, "40. (check 2 low 10) %s: the card titled Not confirmed in Tally yet, never Not in Tally: %r" % (nm, pf[:120]))
            if nm.startswith("F1"): pf = card(pg, "[data-proof]"); ok("Not all in Tally" not in pf and "Not in Tally" in pf, "40. (check 1 low 3) %s: the card titled Not in Tally, as the line says: %r" % (nm, pf[:80]))
            ctx.close()
        print("== 8. Employees, Form 16 and 24Q; a phone")
        ctx, pg = page(br, {})
        pg.click("[data-more=salary-tds] .pr-more-btn"); settle(pg, 150); pg.click("[data-open-24q]"); settle(pg, 1500)
        ok(pg.evaluate("() => [S.tab, booksTab(), S.tdsView, S.tdsForm, S.tdsTab]") == ["books", "tds", "return", "24Q", "people"], "8. Open them: the TDS page at Form 138 (24Q) › Employees & declarations")
        ctx.close()
        ctx, pg = page(br, {}, 390, 844)
        ok(pg.locator("[data-pr-steps]").is_visible() and pg.evaluate("() => document.scrollingElement.scrollWidth <= window.innerWidth + 1"), "8. phone: the path shown, no sideways scroll")
        ctx.close()
        br.close()
finally:
    srv.shutdown()
ok(not errors, "no page error (%s)" % errors[:3])
print("\n%s: %d failed" % ("PASS" if not fails else "FAIL", len(fails)))
sys.exit(1 if fails else 0)
