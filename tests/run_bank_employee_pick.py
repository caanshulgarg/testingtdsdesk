"""python3 run_bank_employee_pick.py - a payroll employee can be typed and chosen in a bank line's ledger box
(next-fix-empick). The owner (16-Dec-2026): "Main problem is that when we start writing the name even then payroll employees
name is not showing.. leave alone putting automatic name over entries". Employees (Tally's cost centres under the payroll,
and the salary sheets' names) are no ledgers, so the ledger list never had them. Made-up firm, employees and statement only.
Checked:
 (1) typing any part of an employee's name (case, extra spaces and a line break in Tally's name aside) in a payment's
     ledger box lists the employee after the ledgers: "<employee> employee (Salary Payable)";
 (2) choosing one books the line as the salary match does: Salary Payable, the note "Salary: <employee> (...)" (no month's
     net) or "Salary for Nov 2026: <employee>" (that month's net, the employee-month settled), the person's choice (Ready);
 (3) a receipt's box lists no employee;
 (4) an employee whose own ledger has the name: the ledger once, no employee line;
 (5) the choice is remembered: the party's rule keeps the employee, and the next such payment is suggested to the
     employee's salary with the note;
 (6) Undo puts the line back.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_employee_pick.py
SHOT=<png> takes a picture of the list (deviceScaleFactor 2)."""
import os, threading, functools, http.server
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BEMP_PORT") or 8496)
SHOT = os.environ.get("SHOT", "")
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

G = "Lotus Demo Works"
# Tally's employees as read (one name with a line break and extra spaces, as Tally names come)
TALLY = ["Rakesh  Saur\r\n", "Neha Kapoor", "Pooja Verma", "Vikram Sethi", "Rakhi Sawant"]
LINES = [
  ("d1", "2026-12-05", 25000, 0, "UPI/DR/634512345678/RKS/YESB/rks1988@ybl/PAY"),
  ("d2", "2026-12-06", 32000, 0, "IMPS-634512345690-NK TRANSFER"),
  ("c1", "2026-12-07", 0, 5000, "NEFT CR-HDFC0001234-RAKESH SAUR-RETURN"),
]
SETUP = r"""async ([G, TALLY, LINES]) => {
  const BANK = "Demo Bank Current";
  const c = newCompany({name: G}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  c.payrollPayable = "Salary Payable";
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = S.data[c.id] || {entries: {}}; S.data[c.id].entries = S.data[c.id].entries || {}; S.data[c.id].loaded = true;
  // one salary sheet row: Neha Kapoor's Nov 2026 net
  const salary = [{name: "Neha Kapoor", code: "E7", pan: "", month: "202611", date: "2026-11-30", gross: 32000, tds: 0, profTax: 0, pf: 0, esi: 0, net: 32000, earn: {}, ded: {}, src: "sheet:r1"}];
  const payroll = {book: "bk-1", at: new Date().toISOString(), employees: TALLY.map((n, i) => ({guid: "emp-" + i, name: n, parent: "", category: "", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
    heads: {}, allocs: [], pays: [], vouchers: {}};
  S.books = {cid: c.id, salary, payroll, vouchers: []};
  const rows = LINES.map(([id, date, dr, cr, narr]) => ({id, fp: "fp-" + id, date, debit: dr, credit: cr, narr, dec: decodeNarr(narr, G), ledger: "", state: "attention", balOk: true, why: []}));
  const base = [{name: BANK, group: "Bank Accounts"}, {name: "Salary Payable", group: "Current Liabilities"}, {name: "Salary", group: "Indirect Expenses"},
    {name: "Pooja Verma", group: "Loans & Advances (Asset)"}, {name: "Rakesh Traders", group: "Sundry Creditors"}, {name: "Bank Charges", group: "Indirect Expenses"}];
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s", acctId: "a1", bank: "Demo Bank", acct: "0001", from: "2026-12-01", to: "2027-01-31"}], cur: "s", rows, rules: [], wrules: [],
    ledgers: {list: base.slice(), groups: ["Bank Accounts", "Current Liabilities", "Indirect Expenses", "Sundry Creditors", "Loans & Advances (Asset)"], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "all", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true; window.checkBankBalance = async () => null;
  TCloud.on = () => false;
  Ledgers.ver++;
  suggestAll(S.bank.rows);
  render();
  return c.id;
}"""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}, device_scale_factor=2); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    E(SETUP, [G, TALLY, LINES]); pg.wait_for_timeout(1500)
    ok(E("typeof bankEmpList === 'function' && typeof bankEmpPick === 'function'"), "the employee list is in the salary match's own file, and it came")
    row = lambda i: E("(i) => { const r = B().rows.find(x => x.id === i); return {st: r.state, led: r.ledger, why: [].concat(r.why || []).join(' '), label: r.srcLabel, src: r.source, sal: r.sal || null, user: !!r.userSet}; }", i)
    ok(row("d1")["led"] == "" and row("d2")["led"] == "", "the lines name no employee the salary match knows: no ledger (%s, %s)" % (row("d1"), row("d2")))

    def typed(i, text):
        box = "#app [data-bled=%s]" % i
        pg.click(box); pg.fill(box, ""); pg.type(box, text, delay=15); pg.wait_for_timeout(250)
        return E("() => Array.from(document.querySelectorAll('#acBox .aci')).map(x => x.textContent.replace(/\\s+/g, ' ').trim())")
    def leave():
        pg.keyboard.press("Escape"); E("() => { if (document.activeElement) document.activeElement.blur(); acClose(); }"); pg.wait_for_timeout(150)

    # (1) part of the name, in other case, with the name's line break in Tally
    items = typed("d1", "saur")
    ok(any(x.startswith("Rakesh Saur") and "employee (Salary Payable)" in x for x in items), "(1) 'saur': Rakesh Saur listed as an employee (Salary Payable) (%s)" % items)
    items = typed("d1", "RAKESH   s")
    emp = [x for x in items if "employee" in x]
    ok(emp == ["Rakesh Saur employee (Salary Payable)"], "(1) 'RAKESH   s': only Rakesh Saur of the employees (%s)" % items)
    led = [x for x in items if "employee" not in x and "Create" not in x]
    ok(items.index(emp[0]) > max([items.index(x) for x in led] or [-1]), "(1) the employees after the ledgers (%s)" % items)
    items = typed("d1", "rak")
    ok(any(x.startswith("Rakesh Traders") for x in items) and any(x.startswith("Rakesh Saur") for x in items) and any(x.startswith("Rakhi Sawant") for x in items), "(1) 'rak': the ledger Rakesh Traders, then Rakesh Saur and Rakhi Sawant (%s)" % items)
    if SHOT:
        typed("d1", "ra"); pg.wait_for_timeout(200)
        bx = E("() => { const a = document.querySelector('#acBox').getBoundingClientRect(), b = document.querySelector('#app [data-bled=d1]').closest('tr, .bs-row, [data-rid]') || document.querySelector('#app [data-bled=d1]'); const c = b.getBoundingClientRect(); return [Math.min(a.left, c.left) - 20, Math.min(a.top, c.top) - 20, Math.max(a.right, c.right) + 20, Math.max(a.bottom, c.bottom) + 20]; }")
        pg.screenshot(path=SHOT, clip={"x": max(0, bx[0]), "y": max(0, bx[1]), "width": min(1440, bx[2]) - max(0, bx[0]), "height": bx[3] - max(0, bx[1])})
    leave()

    # (3) a receipt: no employee
    items = typed("c1", "rakesh")
    ok(not any("employee" in x for x in items), "(3) a receipt's box lists no employee (%s)" % items)
    leave()

    # (4) an employee with their own ledger: the ledger, once
    items = typed("d1", "pooja")
    ok([x for x in items if "Pooja" in x] == ["Pooja Verma Loans & Advances (Asset)"], "(4) Pooja Verma has her own ledger: listed once, as the ledger (%s)" % items)
    leave()

    # (2) choosing Rakesh Saur (no month's net: the payable, with the note)
    typed("d1", "saur")
    pg.locator("#acBox .aci", has_text="employee").first.dispatch_event("mousedown"); pg.wait_for_timeout(500)
    r1 = row("d1")
    ok(r1["led"] == "Salary Payable" and r1["st"] == "ready" and r1["user"], "(2) chosen: Salary Payable, Ready, the person's choice (%s)" % r1)
    ok(r1["label"] == "Salary: Rakesh Saur (₹25,000.00; not the net of a month, so not settled against one)" and r1["why"].startswith("Salary: Rakesh Saur"), "(2) the salary note, as the salary match writes it (%s / %s)" % (r1["label"], r1["why"]))
    ok((r1["sal"] or {}).get("payable") == "Salary Payable", "(2) kept as a salary payment (%s)" % r1["sal"])
    ok(E("() => document.querySelector('#app [data-bled=d1]').value") == "Salary Payable", "(2) the box shows Salary Payable")
    pg.wait_for_timeout(300); E("() => { if (document.activeElement) document.activeElement.blur(); }"); pg.wait_for_timeout(300)
    ok(row("d1")["led"] == "Salary Payable" and row("d1")["label"].startswith("Salary: Rakesh Saur"), "(2) leaving the box changes nothing (%s)" % row("d1"))
    # Neha Kapoor, her Nov net: that month settled
    typed("d2", "neha kap")
    pg.locator("#acBox .aci", has_text="Neha Kapoor").first.dispatch_event("mousedown"); pg.wait_for_timeout(500)
    r2 = row("d2")
    ok(r2["led"] == "Salary Payable" and r2["label"] == "Salary for Nov 2026: Neha Kapoor" and (r2["sal"] or {}).get("keys") == ["202611|nehakapoor"], "(2) Neha Kapoor, of her Nov net: 'Salary for Nov 2026: Neha Kapoor', the month settled (%s)" % r2)
    x2 = E("() => { try { const b = B(), r = b.rows.find(x => x.id === 'd2'); return bankVoucherXml(r, CO(b.cid).bankAccounts[0], CO(b.cid)); } catch (e) { return 'ERROR ' + e.message; } }")
    ok("<LEDGERNAME>Salary Payable</LEDGERNAME>" in x2 and "ERROR" not in x2, "(2) its voucher: Dr Salary Payable")

    # (6) Undo
    E("() => undoBank()"); pg.wait_for_timeout(200)
    ok(row("d2")["led"] == "" and not row("d2")["sal"] and not row("d2")["label"], "(6) Undo: the line as it was (%s)" % row("d2"))

    # (5) remembered: the party's rule keeps the employee; the next payment to the same party is suggested to them
    rule = E("() => (B().rules.find(x => x.emp) || null)")
    ok(rule and rule["emp"] == "Rakesh Saur" and rule["ledger"] == "Salary Payable", "(5) the party's rule keeps the employee (%s)" % rule)
    E("""(G) => { const narr = 'UPI/DR/634599999999/RKS/YESB/rks1988@ybl/PAY'; const r = {id: 'd3', fp: 'fp-d3', date: '2026-12-20', debit: 26000, credit: 0, narr, dec: decodeNarr(narr, G), ledger: '', state: 'attention', balOk: true, why: []};
      B().rows.push(r); suggestAll([r]); render(); }""", G); pg.wait_for_timeout(300)
    r3 = row("d3")
    ok(r3["led"] == "Salary Payable" and r3["src"] == "salary" and r3["label"].startswith("Salary: Rakesh Saur"), "(5) the next payment to RKS: Rakesh Saur's salary (%s)" % r3)
    ok(not errors, "no page errors (%s)" % errors[:3])
    br.close()
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
