"""python3 run_bank_salary.py - a bank payment of salary is suggested to the salary payable ledger and settles that month's
payroll (next-fix-bank-salary). The owner (15-Dec-2026): "while uploading bank statement, if a company has payroll and there
is a payment then FinCom is not picking payroll ledger name and settle". Made-up firm, employees, sheets and statement only.
The firm runs payroll: salary sheets kept for Nov and Dec 2026 (S.books.salary), the salary payable ledger picked on Payroll
(co.payrollPayable), Tally's payroll read (S.books.payroll: Nov's payroll voucher keeps the payable split by employee, Dec's
does not). Checked:
 (1) a payment naming an employee (by name, or by the employee code when the bank cut the name), of that employee's net
     pay for a kept month not yet paid (or within a paisa): Salary Payable, the note "Salary for Nov 2026: <employee>", at
     the level other rule-made suggestions have (Suggested, never Ready by itself), the line shows the note;
 (2) a bulk SALARY payment of the month's unpaid remainder: Salary Payable, "Salary for Nov 2026: 3 employees";
 (3) a payment to a non-employee with a name like an employee's, of that employee's net: not salary (its own ledger);
 (4) the same payment again, and the bulk payment again: never matched to the same employee-month twice; a payment in
     January of an employee's December net: December;
 (5) a person's own choice wins: another ledger on a salary line frees the employee-month (the repeat then takes it); a
     saved rule to another ledger is kept;
 (6) posting: the payment's Dr Salary Payable line carries the employee's cost centre (Nov: Tally keeps the payable by
     employee), the bulk payment each employee's share, each adding up to the line as the bridge's rule for cost
     allocations has it (bridge-go costalloc2526.go, checked here in Python); December (not split in Tally): no allocation;
     employees in two cost categories: no allocation, and the line says why;
 (7) no salary sheet for the client: nothing of this (the line as before).
 (13) the owner (15-Dec-2026): "It is not necessary to match.. sometimes it matches.. sometimes it does not": a payment
     naming an employee of no month's net still goes to Salary Payable: less than the due of the one open month, "Part of
     Nov 2026 salary" (kept), the payment completing it "Rest of Nov 2026 salary" (closing the month); more than the net,
     "Salary: <employee> (...; not the net of a month ...)", no month taken; two employees named Kavita: the whole name
     only; a bulk salary payment of no month's total: the payable, unsplit, said; posted: one employee's payment, the whole
     amount to their cost centre (only up to what the employee is owed: more, unsplit and said); a cheque saying no salary
     or month is no part of a month; a person's other ledger on a part frees it.
 (14) the review: such a payment is weak (an account-number match, a payee's own ledger, history to another ledger win);
     never rent, EMI, cash, travel, a gift, an invoice; a bulk one never to a business, an account or the firm's own bank.
Run on the React build: TDSDESK_SITE=../app/dist-test python3 run_bank_salary.py"""
import os, threading, functools, http.server, re
os.environ.setdefault("PLAYWRIGHT_BROWSERS_PATH", "/opt/pw-browsers")
from playwright.sync_api import sync_playwright
HERE = os.path.dirname(os.path.abspath(__file__))
SITE = os.environ.get("TDSDESK_SITE", os.path.join(HERE, "..", "app", "dist-test"))
PORT = int(os.environ.get("BSAL_PORT") or 8497)
class Q(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("localhost", PORT), functools.partial(Q, directory=SITE)); threading.Thread(target=srv.serve_forever, daemon=True).start()
fails, errors = [], []
def ok(c, w):
    print(("  ok   " if c else "  FAIL ") + w)
    if not c: fails.append(w)

G = "Lotus Demo Works"
# name, code, Nov net, Dec net
EMPS = [("Kavita Rao", "EMP001", 45500, 46000), ("Arjun Nair", "EMP002", 38250.50, 38250.50), ("Meera Pillai", "EMP003", 52000, 52000),
        ("Rohan Mehta", "EMP004", 41000, 41000), ("Sanjay Das", "EMP005", 30000, 30500), ("Leela Iyer", "EMP006", 27750.25, 27750.25)]
LINES = [
  # id, date, amount, narration
  ("s1", "2026-12-01", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012345-SALARY NOV"),
  ("s2", "2026-12-01", 38250.49, "IMPS-412345678904-ARJUN NAIR-HDFC-XXXXXXXX1234-SAL NOV26"),
  ("s3", "2026-12-01", 52000, "NEFT DR-SBIN0000123-M PILLAI-NETBANK-EMP003 SALARY"),
  ("s4", "2026-12-01", 41000, "NEFT DR-ICIC0000456-ROHAN METALS-NETBANK, MUM-N123456789012399-INV 77"),
  ("s5", "2026-12-02", 98750.25, "BULK SALARY UPLOAD NOV 2026 BATCH 14"),
  ("s6", "2026-12-03", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012346-SALARY NOV"),
  ("s7", "2027-01-01", 46000, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012347-SALARY DEC"),
  ("s8", "2026-12-04", 98750.25, "BULK SALARY UPLOAD NOV 2026 BATCH 15"),
]
SETUP = r"""async ([G, EMPS, LINES]) => {
  const BANK = "Demo Bank Current";
  const c = newCompany({name: G}); c.tallyName = G; c.bankAccounts = [{id: "a1", bank: "Demo Bank", acct: "0001", ledger: BANK}];
  choiceConfirm(c, "bank:a1", BANK); choiceConfirm(c, "postTo", G);
  c.payrollPayable = "Salary Payable";
  S.companies[c.id] = c; S.coId = c.id; S.view = "company"; S.tab = "bank";
  S.data[c.id] = S.data[c.id] || {entries: {}}; S.data[c.id].entries = S.data[c.id].entries || {}; S.data[c.id].loaded = true;
  // the salary sheets kept with the books, Nov and Dec 2026 (as payrollSheet.apply keeps a row)
  const row = (e, ym, net) => ({name: e[0], code: e[1], pan: "", month: ym, date: ym.slice(0, 4) + "-" + ym.slice(4) + "-" + (ym === "202611" ? "30" : "31"), gross: net, tds: 0, profTax: 0, pf: 0, esi: 0, net, earn: {}, ded: {}, src: "sheet:r1"});
  const salary = EMPS.map(e => row(e, "202611", e[2])).concat(EMPS.map(e => row(e, "202612", e[3])));
  // Tally's payroll as read (Payroll.take): Nov's payroll voucher keeps Salary Payable by employee (its cost centres), Dec's not
  const allocs = EMPS.map(e => ({guid: "g-pr-nov", day: "20261130", head: "Salary Payable", employee: e[0], amt: e[2]})).concat(EMPS.map(e => ({guid: "g-pr-nov", day: "20261130", head: "Basic", employee: e[0], amt: -e[2]})))
    .concat(EMPS.map(e => ({guid: "g-pr-dec", day: "20261231", head: "Basic", employee: e[0], amt: -e[3]})));
  const payroll = {book: "bk-1", at: new Date().toISOString(), employees: EMPS.map((e, i) => ({guid: "emp-" + i, name: e[0], parent: "", category: "", group: false, pan: "", joined: "", left: "", designation: "", gone: false})),
    heads: {"Salary Payable": {type: "", stat: "", it: ""}, "Basic": {type: "Earnings for Employees", stat: "", it: "Basic Salary"}}, allocs, pays: [],
    vouchers: {"g-pr-nov": {alter: 1, day: "20261130", type: "Payroll", no: "1", narr: ""}, "g-pr-dec": {alter: 1, day: "20261231", type: "Payroll", no: "2", narr: ""}}};
  S.books = {cid: c.id, salary, payroll, vouchers: []};
  const rows = LINES.map(([id, date, amt, narr]) => ({id, fp: "fp-" + id, date, debit: amt, credit: 0, narr, dec: decodeNarr(narr, G), ledger: "", state: "attention", balOk: true, why: []}));
  const base = [{name: BANK, group: "Bank Accounts"}, {name: "Salary Payable", group: "Current Liabilities"}, {name: "Salary", group: "Indirect Expenses"},
    {name: "Rohan Metals", group: "Sundry Creditors"}, {name: "Staff Advance", group: "Loans & Advances (Asset)"}, {name: "Bank Charges", group: "Indirect Expenses"}];
  S.bank = {cid: c.id, loading: false, stmts: [{id: "s", acctId: "a1", bank: "Demo Bank", acct: "0001", from: "2026-12-01", to: "2027-01-31"}], cur: "s", rows, rules: [], wrules: [],
    ledgers: {list: base.slice(), groups: ["Bank Accounts", "Current Liabilities", "Indirect Expenses", "Sundry Creditors", "Loans & Advances (Asset)"], importedAt: new Date().toISOString(), live: true}, newLed: [], keys: {}, books: {}, filter: "review", grouped: false,
    showSettings: false, q: "", limit: 500, pendingRule: null, busy: "", createFor: null, sel: new Set(), sticky: new Set(), undo: null, hist: {rows: {}}, histVer: 0, postedTags: {}, salesRef: []};
  window.syncLedgersFromTally = async () => true; window.syncBankBookFromTally = async () => true; window.checkBankBalance = async () => null;
  TCloud.on = () => false;
  Ledgers.ver++;
  suggestAll(S.bank.rows);
  render();
  return c.id;
}"""
# the bridge's rule for a voucher's cost allocations (bridge-go costalloc2526.go costAllocShape), in Python: inside a ledger
# line only, each category's centres named, each once, non-zero, signed as the line, adding up to the line to the paisa, the
# category's ISDEEMEDPOSITIVE the line's, nothing after the categories; "" when it holds
def cost_alloc_shape(x):
    if not re.search(r"(?i)<\s*/?\s*(CATEGORYALLOCATIONS|COSTCENTREALLOCATIONS)\.LIST\b", x): return ""
    why = "refused"
    cats = centres = 0
    tag = lambda s, t: (re.search("<" + t + ">([^<]*)</" + t + ">", s) or [None, ""])[1]
    for body in re.findall(r"(?s)<ALLLEDGERENTRIES\.LIST>(.*?)</ALLLEDGERENTRIES\.LIST>", x):
        i = body.find("<CATEGORYALLOCATIONS.LIST>")
        if i < 0:
            if re.search(r"(?i)<\s*/?\s*(CATEGORYALLOCATIONS|COSTCENTREALLOCATIONS)\.LIST\b", body): return why
            continue
        head, rest = body[:i], body[i:]
        line = round(float(tag(head, "AMOUNT")) * 100); dp = tag(head, "ISDEEMEDPOSITIVE")
        if line == 0 or dp not in ("Yes", "No") or (dp == "Yes") != (line < 0): return why
        for cin in re.findall(r"(?s)<CATEGORYALLOCATIONS\.LIST>(.*?)</CATEGORYALLOCATIONS\.LIST>", rest):
            if not tag(cin, "CATEGORY").strip() or tag(cin, "ISDEEMEDPOSITIVE") != dp: return why
            ms = re.findall(r"(?s)<COSTCENTREALLOCATIONS\.LIST>\s*<NAME>([^<]*)</NAME>\s*<AMOUNT>\s*(-?\d+(?:\.\d{1,2})?)\s*</AMOUNT>\s*</COSTCENTREALLOCATIONS\.LIST>", cin)
            if not ms or len(ms) != cin.count("<COSTCENTREALLOCATIONS.LIST>"): return why
            seen, s = set(), 0
            for n, a in ms:
                p = round(float(a) * 100)
                if p == 0 or (p < 0) != (line < 0) or not n.strip() or n.upper() in seen: return why
                seen.add(n.upper()); s += p
            if s != line: return why
            cats += 1; centres += len(ms)
        if re.sub(r"(?s)<CATEGORYALLOCATIONS\.LIST>.*?</CATEGORYALLOCATIONS\.LIST>", "", rest).strip(): return why
    if len(re.findall(r"(?i)<\s*/?\s*(?:CATEGORYALLOCATIONS|COSTCENTREALLOCATIONS)\.LIST\b", x)) != 2 * (cats + centres): return why
    return ""

with sync_playwright() as p:
    br = p.chromium.launch(); pg = br.new_page(viewport={"width": 1440, "height": 950}); pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.goto("http://localhost:%d/" % PORT); pg.wait_for_timeout(2500); pg.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg.wait_for_timeout(800)
    E = pg.evaluate
    # (the salary match is a file of its own, fetched with the Bank screen, a statement read or a suggestion run; lines
    # suggested before it came are suggested again when it comes: bankSalaryWant)
    ok(E("typeof bankSalaryReady === 'function' && typeof bankSalaryWant === 'function' && typeof bankSalaryCc === 'function'"), "the loader is in the first file; the voucher's cost centres are with the voucher (legacy.js)")
    cid = E(SETUP, [G, EMPS, LINES]); pg.wait_for_timeout(1500)
    ok(E("typeof bankSalaryMatch === 'function'"), "the salary match's own file came")
    row = lambda i: E("(i) => { const r = B().rows.find(x => x.id === i); return {st: r.state, led: r.ledger, why: [].concat(r.why || []).join(' '), label: r.srcLabel, src: r.source, sal: r.sal || null}; }", i)
    keys = lambda i: (row(i)["sal"] or {}).get("keys") or []
    part = lambda i: (row(i)["sal"] or {}).get("part") or ""

    # (1) one employee's net, named in the narration
    r1 = row("s1")
    ok(r1["led"] == "Salary Payable" and r1["src"] == "salary", "(1) Kavita Rao's Nov net: Salary Payable (%s)" % r1)
    ok(r1["label"] == "Salary for Nov 2026: Kavita Rao" and r1["why"].startswith("Salary for Nov 2026: Kavita Rao"), "(1) the note 'Salary for Nov 2026: Kavita Rao' (%s / %s)" % (r1["label"], r1["why"]))
    ok(r1["st"] == "suggested", "(1) Suggested, as other rule-made suggestions are: never Ready (posted) by itself (%s)" % r1["st"])
    ok(keys("s1") == ["202611|kavitarao"], "(1) the employee-month it settles (%s)" % keys("s1"))
    r2 = row("s2")
    ok(r2["led"] == "Salary Payable" and r2["label"] == "Salary for Nov 2026: Arjun Nair", "(1) within a paisa of the net (38,250.49 for 38,250.50): Arjun Nair (%s)" % r2)
    r3 = row("s3")
    ok(r3["led"] == "Salary Payable" and r3["label"] == "Salary for Nov 2026: Meera Pillai", "(1) the bank cut the name ('M PILLAI'): the employee code EMP003 in the narration (%s)" % r3)
    # (as a bill's: the line's ledger box says it, "Suggested · <note> · <why>")
    shown = E("() => (document.querySelector('#app [data-bled=s1]') || {}).title || ''")
    ok(shown.startswith("Suggested · Salary for Nov 2026: Kavita Rao"), "(1) the line shows the note (%s)" % shown)

    # (2) the bulk payment: the month's unpaid remainder (Rohan, Sanjay, Leela)
    r5 = row("s5")
    ok(r5["led"] == "Salary Payable" and r5["label"] == "Salary for Nov 2026: 3 employees" and r5["st"] == "suggested", "(2) BULK SALARY of the unpaid remainder: 'Salary for Nov 2026: 3 employees' (%s)" % r5)
    ok(sorted(keys("s5")) == ["202611|leelaiyer", "202611|rohanmehta", "202611|sanjaydas"], "(2) the three employee-months it settles (%s)" % keys("s5"))

    # (3) a non-employee with a name like an employee's, of that employee's net
    r4 = row("s4")
    ok(r4["led"] == "Rohan Metals" and r4["src"] != "salary" and not r4["sal"] and "Salary for" not in r4["why"], "(3) ROHAN METALS, of Rohan Mehta's net: not salary, its own ledger (%s)" % r4)

    # (4) never twice (the owner, 15-Dec-2026: "it is not necessary to match": the payment still goes to the salary payable,
    # with a note, but settles no month)
    r6, r8 = row("s6"), row("s8")
    ok(not keys("s6") and not (r6["sal"] or {}).get("part") and "Salary for Nov 2026" not in r6["why"] + (r6["label"] or ""), "(4) Kavita Rao's Nov salary paid again: not matched to Nov again (%s)" % r6)
    ok(r6["led"] == "Salary Payable" and r6["label"] == "Salary: Kavita Rao (\u20b945,500.00; not the net of a month, so not settled against one)", "(4) ... but the salary payable, with the note it is not a month's net (%s)" % r6["label"])
    ok(not keys("s8") and r8["led"] == "Salary Payable" and r8["label"] == "Salary payment (\u20b998,750.25; not the total of a month)", "(4) the bulk payment again: not matched again; the payable with a note (%s)" % r8)
    r7 = row("s7")
    ok(r7["led"] == "Salary Payable" and r7["label"] == "Salary for Dec 2026: Kavita Rao" and keys("s7") == ["202612|kavitarao"], "(4) January's payment of her December net: Dec 2026 (%s)" % r7)
    all_keys = E("() => B().rows.flatMap(r => (r.sal && r.sal.keys) || [])")
    ok(len(all_keys) == len(set(all_keys)), "(4) no employee-month on two lines (%s)" % all_keys)
    # suggested again (a statement opened again): the same answers
    E("() => { suggestAll(B().rows, true); }")
    ok(row("s1")["label"] == "Salary for Nov 2026: Kavita Rao" and not keys("s6") and not part("s6") and row("s5")["label"] == "Salary for Nov 2026: 3 employees", "(4) suggested again: the same lines, nothing twice")

    # (6) the posted XML
    xml = lambda i: E("(i) => { try { const b = B(), r = b.rows.find(x => x.id === i); return bankVoucherXml(r, CO(b.cid).bankAccounts[0], CO(b.cid)); } catch (e) { return 'ERROR ' + e.message; } }", i)
    x1 = xml("s1")
    ok("<LEDGERNAME>Salary Payable</LEDGERNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<AMOUNT>-45500.00</AMOUNT>\n<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<COSTCENTREALLOCATIONS.LIST>\n<NAME>Kavita Rao</NAME>\n<AMOUNT>-45500.00</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n</CATEGORYALLOCATIONS.LIST>\n</ALLLEDGERENTRIES.LIST>" in x1,
       "(6) Nov (Tally keeps the payable by employee): Dr Salary Payable allocated to Kavita Rao's cost centre (%s)" % x1[:900])
    ok(cost_alloc_shape(x1) == "" and x1.startswith('<VOUCHER VCHTYPE="Payment"') and "<BANKALLOCATIONS.LIST>" in x1, "(6) a Payment voucher; its allocation is a whole break-up of the line (the bridge's rule)")
    x5 = xml("s5")
    cc5 = re.findall(r"<NAME>([^<]*)</NAME>\n<AMOUNT>(-?[\d.]+)</AMOUNT>\n</COSTCENTREALLOCATIONS", x5)
    ok(sorted(cc5) == sorted([("Rohan Mehta", "-41000.00"), ("Sanjay Das", "-30000.00"), ("Leela Iyer", "-27750.25")]) and cost_alloc_shape(x5) == "" and "<AMOUNT>-98750.25</AMOUNT>" in x5,
       "(6) the bulk payment: each employee's share, adding up to the line (%s)" % cc5)
    x7 = xml("s7")
    ok("<LEDGERNAME>Salary Payable</LEDGERNAME>" in x7 and "CATEGORYALLOCATIONS" not in x7 and "COSTCENTRE" not in x7, "(6) Dec (the payable not split by employee in Tally): no allocation")
    x4 = xml("s4")
    ok("CATEGORYALLOCATIONS" not in x4 and "<LEDGERNAME>Rohan Metals</LEDGERNAME>" in x4, "(6) the non-employee's payment: as before")
    ok(all("ERROR" not in x for x in (x1, x5, x7, x4)), "(6) every voucher made")

    # (6) two cost categories among the bulk payment's employees: no allocation, said
    E("() => { S.books.payroll.employees.find(e => e.name === 'Leela Iyer').category = 'Factory Staff'; const r = B().rows.find(x => x.id === 's5'); r.state = 'attention'; r.ledger = ''; r.sal = null; suggestAll(B().rows, true); }")
    r5b = row("s5"); x5b = xml("s5")
    ok(r5b["label"] == "Salary for Nov 2026: 3 employees" and "CATEGORYALLOCATIONS" not in x5b and "cost categor" in r5b["why"], "(6) employees in two cost categories: matched, posted without the split, and the line says why (%s)" % r5b["why"])
    E("() => { S.books.payroll.employees.find(e => e.name === 'Leela Iyer').category = ''; }")

    # (5) a person's own choice: another ledger frees the employee-month; the repeat takes it
    # (the line alone: the person's choice not followed by the party's other lines, as the client's setting allows)
    E("() => { CO(B().cid).bankAutoApply = false; bankSetLedger('s1', 'Staff Advance'); }"); pg.wait_for_timeout(300)
    r1 = row("s1")
    ok(r1["led"] == "Staff Advance" and not r1["sal"] and not (r1["label"] or "").startswith("Salary for"), "(5) the person sets Staff Advance on the salary line: theirs, the salary link gone (%s)" % r1)
    E("() => { const r = B().rows.find(x => x.id === 's6'); r.state = 'attention'; r.userSet = false; r.ledger = ''; suggestAll(B().rows, true); }")
    r6 = row("s6")
    ok(r6["src"] == "salary" and r6["label"] == "Salary for Nov 2026: Kavita Rao", "(5) the employee-month freed: the repeat payment now settles it (%s)" % r6)
    # a saved rule of the person's to another ledger beats the salary match
    E("() => { const b = B(); b.rules.push({key: 'name:arjunnair', dir: 'any', ledger: 'Staff Advance', auto: false, label: 'ARJUN NAIR', at: new Date().toISOString()}); const r = b.rows.find(x => x.id === 's2'); r.state = 'attention'; r.ledger = ''; r.sal = null; suggestAll(b.rows, true); }")
    r2 = row("s2")
    # Undo of the person's change: the employee-month is the repeat's now, so the first line does not take it back
    E("() => { undoBank(); }"); pg.wait_for_timeout(200)
    r1, r6 = row("s1"), row("s6")
    ok(r1["led"] == "Salary Payable" and not r1["sal"] and keys("s6") == ["202611|kavitarao"], "(5) Undo: the line back to Salary Payable, but its Nov month stays with the line that holds it now (%s, %s)" % (r1["sal"], keys("s6")))
    ok(r2["led"] == "Staff Advance" and not r2["sal"], "(5) a saved rule to another ledger: the rule (%s)" % r2)
    # the person's own rule to the salary payable itself (a salary line confirmed by hand): the salary match still settles
    E("() => { const b = B(); b.rules = b.rules.filter(x => x.key !== 'name:arjunnair'); b.rules.push({key: 'name:arjunnair', dir: 'any', ledger: 'Salary Payable', auto: true, label: 'ARJUN NAIR', at: new Date().toISOString()}); const r = b.rows.find(x => x.id === 's2'); r.state = 'attention'; r.ledger = ''; suggestAll(b.rows, true); }")
    r2 = row("s2")
    ok(r2["led"] == "Salary Payable" and r2["src"] == "salary" and r2["label"] == "Salary for Nov 2026: Arjun Nair", "(5) a saved rule to Salary Payable: still matched to the month, so it settles (%s)" % r2)
    ok(r2["st"] == "ready", "(5) the person's own automatic rule to Salary Payable keeps the line Ready (%s)" % r2["st"])

    # (7) a client with no salary sheet: nothing of this
    E("() => { S.books.salary = []; B().rows.forEach(r => { if (!r.userSet){ r.state = 'attention'; r.ledger = ''; r.sal = null; } }); suggestAll(B().rows, true); }")
    ok(not any(E("() => B().rows.map(r => !!r.sal || r.source === 'salary')")), "(7) no salary sheet: no line is matched to salary")

    # (8) the review's cases: lines a person would not call salary, each of an employee's net (or the month's)
    RESET = r"""([EMPS, months, lines, pays]) => {
      const row = (e, ym, net) => ({name: e[0], code: e[1], pan: "", month: ym, date: ym.slice(0, 4) + "-" + ym.slice(4) + "-28", gross: net, tds: 0, profTax: 0, pf: 0, esi: 0, net, earn: {}, ded: {}, src: "sheet:r1"});
      S.books.salary = [].concat(...months.map(ym => EMPS.map(e => row(e, ym, e[2]))));
      S.books.payroll = Object.assign({}, S.books.payroll, {allocs: [].concat(...months.map(ym => EMPS.map(e => ({guid: "g-" + ym, day: ym + "28", head: "Basic", employee: e[0], amt: -e[2]})))), pays: pays || []});
      const b = B(); b.rules = []; CO(b.cid).bankAutoApply = true;
      b.rows = lines.map(([id, date, amt, narr]) => ({id, fp: "fp-" + id, date, debit: amt, credit: 0, narr, dec: decodeNarr(narr, "Lotus Demo Works"), ledger: "", state: "attention", balOk: true, why: []}));
      suggestAll(b.rows); render();
    }"""
    TOT = round(sum(e[2] for e in EMPS), 2)
    FP = [("f1", "2026-12-05", 45500, "UPI/DR/612345678901/KAVITA/YESB/kavita@ybl/refund"),
          ("f2", "2026-12-05", 41000, "NEFT DR-ICIC0000456-MEHTA-NETBANK-RENT DEC"),
          ("f3", "2026-12-05", 52000, "NEFT DR-ICIC0000456-MEERA PILLAI JEWELLERS-NETBANK"),
          ("f4", "2026-12-05", 38250.5, "IMPS-412345678904-NAIR-HDFC-ADVANCE"),
          ("f5", "2026-12-05", TOT, "NEFT-SALARPURIA SATTVA-RENT"),
          ("f6", "2026-12-05", TOT, "VENDOR BATCH PAYMENT 77"),
          ("f7", "2026-12-05", 30000, "UPI/DR/612345678909/SANJAY/YESB/sanjay@ybl/loan"),
          ("f8", "2026-12-05", 27750.25, "NEFT DR-SBIN-LEELA IYER-REIMB"),
          ("f9", "2026-12-05", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK-ADV SALARY")]
    E(RESET, [EMPS, ["202611"], FP, []]); pg.wait_for_timeout(300)
    for i, _, _, narr in FP:
        r = row(i)
        ok(not r["sal"] and r["src"] != "salary", "(8) not salary: %s (%s, %s)" % (narr, r["led"], r["label"]))
    # Sep, Oct and Nov kept with the same nets: SALARY NOV paid on 1-Dec is Nov, and the bulk NOV payment Nov's remainder
    OLD = [("o1", "2026-12-01", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012345-SALARY NOV"),
           ("o2", "2026-12-02", round(TOT - 45500, 2), "BULK SALARY UPLOAD NOV 2026"),
           ("o3", "2026-12-03", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK-SALARY"),
           ("o4", "2026-12-04", 38250.5, "IMPS-412345678904-ARJUN NAIR-HDFC-SAL 10/2026")]
    E(RESET, [EMPS, ["202609", "202610", "202611"], OLD, []]); pg.wait_for_timeout(300)
    ok(keys("o1") == ["202611|kavitarao"], "(8) Sep, Oct, Nov of the same net: 'SALARY NOV' paid on 1-Dec is Nov (%s)" % keys("o1"))
    ok(row("o2")["label"] == "Salary for Nov 2026: 5 employees", "(8) the bulk 'NOV 2026' payment: Nov's remainder (%s)" % row("o2")["label"])
    ok(keys("o3") == ["202610|kavitarao"], "(8) a payment naming no month: the latest month ended before it that is open, Oct (%s)" % keys("o3"))
    ok(keys("o4") == ["202610|arjunnair"], "(8) '10/2026' in the narration: Oct (%s)" % keys("o4"))
    # Tally already shows Kavita's Nov salary paid (a salary payment after Nov's payroll entry): not Nov again
    E(RESET, [EMPS, ["202610", "202611"], OLD[:1], [{"guid": "gp", "day": "20261201", "ledger": "Demo Bank Current", "employee": "Kavita Rao", "amt": 45500, "paidOn": "20261201"}]]); pg.wait_for_timeout(300)
    ok(keys("o1") == ["202610|kavitarao"], "(8) Tally shows Nov paid already: the payment is not Nov; Oct, still open (%s)" % keys("o1"))

    # (9) the client's books not open when the statement is read: opened, and the lines suggested again when they come
    E("""() => { const bk = S.books; window.__bk = bk; S.books = null; const b = B(); b.rows.forEach(r => { r.state = 'attention'; r.ledger = ''; r.sal = null; r.source = ''; });
      window.openBooks = (cid) => new Promise(ok => setTimeout(() => { S.books = window.__bk; ok(); }, 300)); suggestAll(b.rows); }""")
    ok(not row("o1")["sal"], "(9) the books not open yet: no salary match yet")
    pg.wait_for_timeout(900)
    ok(keys("o1") == ["202610|kavitarao"] and row("o1")["led"] == "Salary Payable", "(9) the books opened by themselves: the line suggested again (%s)" % row("o1"))

    # (10) a statement read again: the line's salary month carried with it (aiColumns carry), dropped when turned round
    import subprocess, json as _j
    js = "import {carry} from '%s'; const o = [{date: '2026-12-01', debit: 45500, credit: 0, narr: 'X', ledger: 'Salary Payable', state: 'suggested', sal: {keys: ['202611|kavitarao']}}];" \
         "const a = carry(o, [{date: '2026-12-01', debit: 45500, credit: 0, narr: 'X'}]).rows[0], b = carry(o, [{date: '2026-12-01', debit: 0, credit: 45500, narr: 'Y'}]).rows[0];" \
         "console.log(JSON.stringify([a.sal || null, b.sal || null]));" % os.path.join(HERE, "..", "app", "src", "lib", "aiColumns.js").replace("\\", "/")
    out = subprocess.run(["node", "--input-type=module", "-e", js], capture_output=True, text=True)
    got = _j.loads(out.stdout.strip() or "null") if out.returncode == 0 else out.stderr
    ok(isinstance(got, list) and got[0] == {"keys": ["202611|kavitarao"]} and got[1] is None, "(10) read again: the salary month carried; a line turned round drops it (%s)" % got)

    # (13) the owner, 15-Dec-2026: "It is not necessary to match.. sometimes it matches.. sometimes it does not": a payment
    # naming an employee goes to the salary payable whatever its amount; less than the one open month's net is a part of
    # it, the payment completing it the rest (closing the month); more than a net settles no month; a bulk salary payment
    # of no month's total still goes to the payable; Tally's split of the payable by employee: the whole amount to the
    # employee's cost centre
    EMPS2 = EMPS + [("Kavita Sharma", "EMP007", 33000, 33000)]
    NM = [("p1", "2026-12-05", 20000, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012350-SALARY"),
          ("m1", "2026-12-05", 60000, "NEFT DR-HDFC0001235-ARJUN NAIR-NETBANK, MUM-N123456789012351-SALARY"),
          ("n1", "2026-12-06", 12000, "NEFT DR-HDFC0001236-KAVITA SHARMA-NETBANK, MUM-N123456789012352-SAL"),
          ("n2", "2026-12-06", 15000, "NEFT DR-HDFC0001237-KAVITA-NETBANK, MUM-N123456789012353-TRANSFER"),
          ("b1", "2026-12-07", 100000, "BULK SALARY UPLOAD BATCH 21"),
          ("c1", "2026-12-08", 12345, "CHQ PAID-000123-KAVITA RAO"),
          ("p2", "2026-12-10", 25500, "IMPS-412345678955-KAVITA RAO-HDFC-XXXXXXXX1234-SAL BAL"),
          ("p3", "2026-12-12", 10000, "IMPS-412345678956-KAVITA RAO-HDFC-XXXXXXXX1234-SALARY")]
    E(RESET, [EMPS2, ["202611"], NM, []]); pg.wait_for_timeout(300)
    # Tally keeps Nov's salary payable by employee (the payroll entry's cost centres)
    SPLIT = "(E) => { S.books.payroll.allocs = S.books.payroll.allocs.concat(E.map(e => ({guid: 'g-202611', day: '20261128', head: 'Salary Payable', employee: e[0], amt: e[2]}))); S.books.payroll.employees = E.map((e, i) => ({guid: 'emp-' + i, name: e[0], category: '', group: false})); const b = B(); b.rows.forEach(r => { r.state = 'attention'; r.ledger = ''; r.sal = null; }); suggestAll(b.rows); }"
    E(SPLIT, EMPS2); pg.wait_for_timeout(300)
    def check13(tag):
        p1, p2, p3, m1, n1, n2, b1, c1 = [row(i) for i in ("p1", "p2", "p3", "m1", "n1", "n2", "b1", "c1")]
        ok(p1["led"] == "Salary Payable" and p1["label"] == "Part of Nov 2026 salary: Kavita Rao (\u20b920,000.00 of \u20b945,500.00)" and not keys("p1") and part("p1").startswith("202611|kavitarao~2000000~"),
           "(13%s) less than the net of her one open month: 'Part of Nov 2026 salary', the part kept, the month not closed (%s, %s)" % (tag, p1["label"], part("p1")))
        ok(p2["led"] == "Salary Payable" and p2["label"] == "Rest of Nov 2026 salary: Kavita Rao" and keys("p2") == ["202611|kavitarao"] and not part("p2"),
           "(13%s) the payment completing it: 'Rest of Nov 2026 salary', the month closed (%s, %s)" % (tag, p2["label"], keys("p2")))
        ok(p3["led"] == "Salary Payable" and p3["label"] == "Salary: Kavita Rao (\u20b910,000.00; not the net of a month, so not settled against one)" and not keys("p3") and not part("p3"),
           "(13%s) one more after the month is closed: the plain note, nothing counted twice (%s)" % (tag, p3["label"]))
        ok(m1["led"] == "Salary Payable" and m1["label"] == "Salary: Arjun Nair (\u20b960,000.00; not the net of a month, so not settled against one)" and not keys("m1") and not part("m1"),
           "(13%s) more than the net: the plain note, no month taken (%s)" % (tag, m1["label"]))
        ok(not (m1["sal"] or {}).get("cc") and "more than the salary Arjun Nair is owed" in m1["why"], "(13%s) more than the employee is owed: the payable whole, said (%s)" % (tag, m1["why"]))
        ok(c1["led"] == "Salary Payable" and c1["label"] == "Salary: Kavita Rao (\u20b912,345.00; not the net of a month, so not settled against one)" and not keys("c1") and not part("c1"),
           "(13%s) a cheque to Kavita Rao saying no salary or month: the plain note, no part of her month (%s)" % (tag, c1["label"]))
        ok(n1["label"] == "Part of Nov 2026 salary: Kavita Sharma (\u20b912,000.00 of \u20b933,000.00)" and part("n1").startswith("202611|kavitasharma~"),
           "(13%s) two employees named Kavita: KAVITA SHARMA is Kavita Sharma, by the whole name (%s)" % (tag, n1["label"]))
        ok(n2["src"] != "salary" and not n2["sal"] and "alary" not in (n2["label"] or ""), "(13%s) 'KAVITA' alone (no salary word): no employee, not salary (%s)" % (tag, n2))
        ok(b1["led"] == "Salary Payable" and b1["label"] == "Salary payment (\u20b91,00,000.00; not the total of a month)" and not keys("b1") and "whole" in b1["why"],
           "(13%s) a bulk salary payment of no month's total: the payable, the note, and why it is not split (%s / %s)" % (tag, b1["label"], b1["why"]))
        ok(all(row(i)["st"] == "suggested" for i in ("p1", "p2", "p3", "m1", "n1", "b1")), "(13%s) each Suggested, never Ready by itself" % tag)
    check13("")
    E("() => { suggestAll(B().rows, true); }")
    check13(", suggested again")
    xc = xml("c1")
    ok("<AMOUNT>-12345.00</AMOUNT>" in xc and "CATEGORYALLOCATIONS" not in xc and "neither salary nor a month" in row("c1")["why"], "(13) posted: the cheque naming her but no salary or month: the payable line unsplit, said")
    xm = xml("m1")
    ok("<AMOUNT>-60000.00</AMOUNT>" in xm and "CATEGORYALLOCATIONS" not in xm, "(13) posted: more than Arjun Nair is owed: the payable line unsplit, never a capped split")
    xp = xml("p1")
    ok("<NAME>Kavita Rao</NAME>\n<AMOUNT>-20000.00</AMOUNT>" in xp and cost_alloc_shape(xp) == "", "(13) posted: the part payment, the whole amount to Kavita Rao's cost centre")
    xb = xml("b1")
    ok("<AMOUNT>-100000.00</AMOUNT>" in xb and "CATEGORYALLOCATIONS" not in xb, "(13) posted: the bulk payment of no month's total, the payable line unsplit")
    # the person moves the part payment to another ledger: the part is freed, so the later payment is a part itself
    E("() => { CO(B().cid).bankAutoApply = false; bankSetLedger('p1', 'Staff Advance'); const r = B().rows.find(x => x.id === 'p2'); r.state = 'attention'; r.ledger = ''; r.sal = null; suggestAll(B().rows, true); }"); pg.wait_for_timeout(300)
    ok(row("p1")["led"] == "Staff Advance" and not row("p1")["sal"] and not keys("p2") and not (row("p2")["label"] or "").startswith("Rest of") and not any("~fp-p1" in x for x in E("() => [...bankLinks(B().rows).p]")),
       "(13) the person's other ledger on the part: freed; the later payment no longer closes the month (%s)" % row("p2")["label"])
    all_keys = E("() => B().rows.flatMap(r => (r.sal && r.sal.keys) || [])")
    ok(len(all_keys) == len(set(all_keys)), "(13) no employee-month on two lines (%s)" % all_keys)

    # (13b) two open months (Oct, Nov): a SALARY payment of Arjun's of no month's net within what he is owed: the whole
    # amount to his cost centre; a part confirmed by the person (their saved rule to Salary Payable): the rest still closes
    # the month, the split kept
    TB = [("q1", "2026-12-05", 30000, "NEFT DR-HDFC0001236-MEERA PILLAI-NETBANK-SALARY NOV"),
          ("q2", "2026-12-06", 50000, "NEFT DR-HDFC0001235-ARJUN NAIR-NETBANK-SALARY"),
          ("q3", "2026-12-07", 22000, "NEFT DR-HDFC0001236-MEERA PILLAI-NETBANK-SALARY NOV BAL"),
          ("q4", "2026-12-08", 10000, "NEFT DR-HDFC0001236-MEERA PILLAI-NETBANK-SALARY")]
    E(RESET, [EMPS, ["202610", "202611"], TB, []]); E(SPLIT, EMPS); pg.wait_for_timeout(300)
    q2 = row("q2"); x = xml("q2")
    ok(q2["label"] == "Salary: Arjun Nair (\u20b950,000.00; not the net of a month, so not settled against one)" and "<COSTCENTREALLOCATIONS.LIST>\n<NAME>Arjun Nair</NAME>\n<AMOUNT>-50000.00</AMOUNT>" in x and cost_alloc_shape(x) == "",
       "(13b) a salary payment of no month's net, within what he is owed: the whole amount to Arjun Nair's cost centre (%s)" % q2["label"])
    E("() => { const b = B(); setLedgerFor([b.rows.find(x => x.id === 'q1')], 'Salary Payable'); }"); pg.wait_for_timeout(200)
    E("() => { const b = B(); const r = b.rows.find(x => x.id === 'q3'); r.state = 'attention'; r.ledger = ''; r.sal = null; r.userSet = false; const r4 = b.rows.find(x => x.id === 'q4'); Object.assign(r4, {state: 'attention', ledger: '', sal: null, userSet: false}); suggestAll(b.rows, true); }"); pg.wait_for_timeout(200)
    rl = E("() => B().rules.map(r => [r.key, r.ledger, r.auto])"); q1, q3 = row("q1"), row("q3")
    ok(q1["led"] == "Salary Payable" and part("q1").startswith("202611|meerapillai~3000000~") and q3["label"] == "Rest of Nov 2026 salary: Meera Pillai" and keys("q3") == ["202611|meerapillai"] and (q3["sal"] or {}).get("cc"),
       "(13b) the part confirmed (rule %s): the rest still closes the month, its split kept (%s, %s)" % (rl, q1, q3))
    q4 = row("q4")
    ok(q4["src"] == "salary" and q4["st"] == "ready" and q4["label"] == "Part of Oct 2026 salary: Meera Pillai (\u20b910,000.00 of \u20b952,000.00)" and part("q4").startswith("202610|meerapillai~") and not (q4["sal"] or {}).get("cc"),
       "(13b) a weak one (a part of Oct, her one open month now) under the person's rule to Salary Payable: the salary note and split, Ready by the rule, not 'Saved rule' (Oct not kept by employee in Tally here: no split) (%s)" % q4)
    ok(q3["src"] == "salary" and q3["st"] == "ready", "(13b) the rest: the salary match, Ready by the person's automatic rule (%s)" % q3["st"])

    # (14) the review of the change: a payment of no month's net is weak: a bill, an account number, history, a ledger by
    # name or UPI wins over it; never rent, EMI, cash, travel, a gift, an invoice...; a bulk one never to a business payee,
    # an account (A/C, an account number) or the firm's own bank account (that one never salary, even of a month's total)
    E("""() => { const b = B(); b.ledgers.list.push({name: "Sanjay Das", group: "Sundry Creditors", acNo: "123456789012"}, {name: "Ramesh Contractor", group: "Sundry Creditors"},
      {name: "Zen Payroll Services", group: "Sundry Creditors"}, {name: "Leela Iyer", group: "Sundry Creditors"}, {name: "Demo Bank Salary A/c", group: "Bank Accounts"}); Ledgers.ver++;
      CO(b.cid).bankAccounts.push({id: "a2", bank: "Demo Bank", acct: "50200099887766", ledger: "Demo Bank Salary A/c"}); }""")
    GL = [("g1", "2026-12-05", 99999, "NEFT DR-ICIC-SANJAY DAS-123456789012-SAL"),
          ("g2", "2026-12-05", 64000, "NEFT-RAMESH CONTRACTOR-LABOUR WAGES NOV"),
          ("g3", "2026-12-05", 5900, "NEFT-ZEN PAYROLL SERVICES-INV 77"),
          ("g4", "2026-12-05", 150000, "TRF TO SALARY A/C 50200012345"),
          ("g5", "2026-12-05", 25000, "NEFT DR-ICIC-ROHAN MEHTA-RENT DEC"),
          ("g6", "2026-12-05", 8000, "IMPS-1234-ARJUN NAIR-TRAVEL"),
          ("g7", "2026-12-05", 1000, "UPI/DR/1/MEERA PILLAI/x/gift"),
          ("g8", "2026-12-05", 5000, "NEFT DR-HDFC-LEELA IYER-SALARY"),
          ("g9", "2026-12-05", TOT, "NEFT-OWN TRANSFER-50200099887766-SALARY NOV 2026"),
          ("g10", "2026-12-05", 12345, "CASH WITHDRAWAL KAVITA RAO"),
          ("g11", "2026-12-05", 12345, "ACH DR EMI KAVITA RAO"),
          ("g12", "2026-12-05", 99999, "NEFT DR-ICIC-SANJAY DAS-INV 445")]
    E(RESET, [EMPS, ["202611"], GL, []]); pg.wait_for_timeout(300)
    g1 = row("g1")
    ok(g1["led"] == "Sanjay Das" and g1["src"] == "account" and not g1["sal"], "(14) a creditor of an employee's name with the bank account on its ledger: the account match kept (%s)" % g1)
    g8 = row("g8")
    ok(g8["src"] != "salary" and not g8["sal"], "(14) a ledger of the payee's own name: not the salary match, the line as before (%s)" % g8)
    for i in ("g2", "g3", "g4", "g5", "g6", "g7", "g9", "g10", "g11", "g12"):
        r = row(i)
        ok(not r["sal"] and r["src"] != "salary" and not (r["label"] or "").startswith(("Salary:", "Salary payment (", "Part of", "Rest of", "Salary for")), "(14) not salary: %s (%s, %s)" % ([l[3] for l in GL if l[0] == i][0], r["led"], r["label"]))
    ok(not E("() => [...bankLinks(B().rows).p]"), "(14) nothing taken by them")

    # (15) the owner (16-Dec-2026): "while uploading bank statement, still system is not taking payroll name for salary
    # payment cases": the statement is of the whole year, the salary sheet of Nov only. A payment naming an employee in
    # Jul-Oct goes to Salary Payable all the same (a note, no month settled); the names as banks write them: cut short,
    # run together (UPI), the beneficiary after REF of a "NEFT <ref> <NAME> <BANK> <IFSC> REF <NAME> INR" line; an
    # employee only in Tally's payroll (Tally's name with a line break and spaces); a month named that is not kept settles
    # no other month. Never: a business of an employee's name, a refund, extra words after the name. (The earlier
    # sections' lines booked by hand are forgotten here: history to another ledger wins over a payment of no month's net.)
    FY = [("h1", "2026-09-01", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012361-SALARY AUG"),
          ("h2", "2026-10-03", 52000, "IMPS-612345678901-MEERA PILL-HDFC-XXXXXXXX1234-SAL"),
          ("h3", "2026-08-01", 41000, "UPI-ROHANMEHTA-9876543210@ybl-YESB0YBLUPI-612345678902-SALARY JUL"),
          ("h4", "2026-10-01", 30000, "NEFT 2026OP1234567890 SANJAY DAS STATE BANK OF INDIA SBIN0001234 REF SANJAY DAS INR 30000"),
          ("h5", "2026-09-30", 28000, "NEFT DR-UTIB0001234-TARUN BHATIA-NETBANK, MUM-N123456789012362-SALARY SEP"),
          ("h6", "2026-11-02", 38250.5, "NEFT DR-HDFC0001235-ARJUN NAIR-NETBANK, MUM-N123456789012363-SALARY OCT"),
          ("h7", "2026-09-05", 41000, "NEFT DR-ICIC0000456-ROHAN METALS-NETBANK, MUM-N123456789012364-INV 77"),
          ("h8", "2026-09-06", 45500, "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012365-REFUND"),
          ("h9", "2026-09-07", 52000, "IMPS-612345678909-MEERA PILLAI JEWELLERS-HDFC-XXXXXXXX1234-SAL")]
    E(RESET, [EMPS, ["202611"], FY, []]); pg.wait_for_timeout(200)
    E("""() => { S.books.payroll.employees = S.books.payroll.employees.concat([{guid: "emp-t", name: "Tarun  Bhatia \\r\\n", category: "", group: false}]);
      const b = B(); b.hist = {rows: {}}; b.histVer = (b.histVer || 0) + 1; b.rows.forEach(r => { r.state = 'attention'; r.ledger = ''; r.sal = null; }); suggestAll(b.rows, true); }"""); pg.wait_for_timeout(300)
    for i, who in (("h1", "Kavita Rao"), ("h2", "Meera Pillai"), ("h3", "Rohan Mehta"), ("h4", "Sanjay Das"), ("h5", "Tarun Bhatia"), ("h6", "Arjun Nair")):
        r = row(i); amt = [l[2] for l in FY if l[0] == i][0]
        ok(r["led"] == "Salary Payable" and r["src"] == "salary" and r["label"] == "Salary: %s (\u20b9%s; not the net of a month, so not settled against one)" % (who, E("(a) => INR.format(a)", amt)) and not keys(i) and not part(i) and r["st"] == "suggested",
           "(15) %s: Salary Payable, the note naming %s, no month settled (%s)" % ([l[3] for l in FY if l[0] == i][0], who, r))
    for i in ("h7", "h8", "h9"):
        r = row(i)
        ok(not r["sal"] and r["src"] != "salary", "(15) not salary: %s (%s, %s)" % ([l[3] for l in FY if l[0] == i][0], r["led"], r["label"]))
    x4 = xml("h4")
    ok("<LEDGERNAME>Salary Payable</LEDGERNAME>" in x4 and "<AMOUNT>-30000.00</AMOUNT>" in x4 and "CATEGORYALLOCATIONS" not in x4, "(15) posted: the payable line, whole")
    # the Nov net paid in December is still Nov's, settled (the year's earlier payments took nothing)
    E("""() => { const b = B(); b.rows.push({id: "h10", fp: "fp-h10", date: "2026-12-01", debit: 45500, credit: 0, narr: "NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012366-SAL", dec: decodeNarr("NEFT DR-HDFC0001234-KAVITA RAO-NETBANK, MUM-N123456789012366-SAL", "Lotus Demo Works"), ledger: "", state: "attention", balOk: true, why: []}); suggestAll(b.rows, true); }"""); pg.wait_for_timeout(200)
    ok(keys("h10") == ["202611|kavitarao"] and row("h10")["label"] == "Salary for Nov 2026: Kavita Rao", "(15) Kavita Rao's Nov net paid on 1-Dec: Nov, settled (%s)" % row("h10"))

    # (15b) the review: names Tally keeps but the sheet does not: a one-word first name alone is no one's; an employee not
    # joined yet, or left more than three months before, is none; two employees whose names the bank's fits: none
    T2 = [("Abhishek Verma", "", ""), ("Gopal Krishnan", "", "2026-03-31"), ("Nisha Kapoor", "2026-10-15", ""), ("Farhan Qureshi", "", "2026-08-31"),
          ("Amit Kumar", "", ""), ("Amit Kumar Singh", "", "")]
    RV = [("v1", "2026-09-10", 30000, "NEFT DR-HDFC0001234-ABHISHEK-NETBANK, MUM-N123456789012371-TRANSFER"),
          ("v2", "2026-09-10", 30000, "NEFT DR-HDFC0001234-ABHISHEKVE-NETBANK, MUM-N123456789012372-TRANSFER"),
          ("v3", "2026-09-10", 30000, "NEFT DR-HDFC0001234-GOPAL KRISHNAN-NETBANK, MUM-N123456789012373-TRANSFER"),
          ("v4", "2026-09-10", 30000, "NEFT DR-HDFC0001234-NISHA KAPOOR-NETBANK, MUM-N123456789012374-TRANSFER"),
          ("v5", "2026-09-10", 30000, "NEFT DR-HDFC0001234-FARHAN QURESHI-NETBANK, MUM-N123456789012375-TRANSFER"),
          ("v6", "2026-09-10", 30000, "NEFT DR-HDFC0001234-AMIT KUMAR-NETBANK, MUM-N123456789012376-TRANSFER"),
          ("v7", "2026-09-10", 30000, "NEFT DR-HDFC0001234-AMIT KUMAR SINGH-NETBANK, MUM-N123456789012377-TRANSFER")]
    E(RESET, [EMPS, ["202611"], RV, []]); pg.wait_for_timeout(200)
    E("""(T) => { S.books.payroll.employees = S.books.payroll.employees.concat(T.map((t, i) => ({guid: "t2-" + i, name: t[0], category: "", group: false, joined: t[1], left: t[2]})));
      const b = B(); b.hist = {rows: {}}; b.histVer = (b.histVer || 0) + 1; b.rows.forEach(r => { r.state = 'attention'; r.ledger = ''; r.sal = null; }); suggestAll(b.rows, true); }""", T2); pg.wait_for_timeout(300)
    lab = lambda i: row(i)["label"] or ""
    ok(row("v1")["src"] != "salary" and not row("v1")["sal"], "(15b) 'ABHISHEK' alone: not Abhishek Verma (%s)" % lab("v1"))
    ok(lab("v2") .startswith("Salary: Abhishek Verma"), "(15b) 'ABHISHEKVE' (cut past the first name): Abhishek Verma (%s)" % lab("v2"))
    ok(row("v3")["src"] != "salary", "(15b) Gopal Krishnan left in March: a September payment is not his salary (%s)" % lab("v3"))
    ok(row("v4")["src"] != "salary", "(15b) Nisha Kapoor joins in October: a September payment is not her salary (%s)" % lab("v4"))
    ok(lab("v5").startswith("Salary: Farhan Qureshi"), "(15b) Farhan Qureshi left at the end of August: paid in September, his salary (%s)" % lab("v5"))
    ok(row("v6")["src"] != "salary", "(15b) 'AMIT KUMAR' with Amit Kumar and Amit Kumar Singh in Tally: neither (%s)" % lab("v6"))
    ok(lab("v7").startswith("Salary: Amit Kumar Singh"), "(15b) 'AMIT KUMAR SINGH': Amit Kumar Singh (%s)" % lab("v7"))

    # (15c) the time it takes: 3,000 lines, 600 employees in Tally: the roster adds well under a second
    PERF = r"""(withEmps) => {
      const b = B(), first = ["Ravi", "Suresh", "Anita", "Deepak", "Pooja", "Manoj", "Sunita", "Vikas", "Neha", "Rahul", "Kiran", "Ajay", "Seema", "Vijay", "Rekha", "Sanjeev", "Priya", "Alok", "Geeta", "Nitin"];
      const last = ["Sharma", "Verma", "Gupta", "Yadav", "Joshi", "Patel", "Reddy", "Khanna", "Bose", "Malhotra", "Saxena", "Tiwari", "Pandey", "Chauhan", "Mishra", "Dubey", "Rana", "Bhatt", "Goyal", "Arora", "Kapur", "Menon", "Pillai", "Sethi", "Dutta", "Ghosh", "Naidu", "Rawat", "Thakur", "Bajaj"];
      const names = []; first.forEach(f => last.forEach(l => names.push(f + " " + l)));
      S.books.payroll.employees = withEmps ? names.map((n, i) => ({guid: "pf-" + i, name: n, category: "", group: false, joined: "", left: ""})) : [];
      b.hist = {rows: {}}; b.histVer = (b.histVer || 0) + 1;
      b.rows = Array.from({length: 3000}, (_, i) => { const n = i % 3 ? "VENDOR " + i + " TRADING" : names[i % names.length].toUpperCase(); const narr = "NEFT DR-HDFC0001234-" + n + "-NETBANK, MUM-N12345678" + String(i).padStart(7, "0") + "-PAYMENT";
        return {id: "pf" + i, fp: "fp-pf" + i, date: "2026-09-" + String(1 + i % 28).padStart(2, "0"), debit: 1000 + i, credit: 0, narr, dec: decodeNarr(narr, "Lotus Demo Works"), ledger: "", state: "attention", balOk: true, why: []}; });
      const t = performance.now(); suggestAll(b.rows, true); return [performance.now() - t, b.rows.filter(r => r.source === "salary").length];
    }"""
    E(PERF, False); t0 = E(PERF, False); t1 = E(PERF, True)
    ok(t1[0] - t0[0] < 1000 and t1[1] >= 900, "(15c) 3,000 lines, 600 Tally employees: %d ms against %d ms without them, %d lines salary" % (t1[0], t0[0], t1[1]))

    ok(not errors, "no page errors (%s)" % errors[:3])

    # (11) the salary match's own file cannot be fetched: tried once, again at most once a minute, three times a session;
    # the page goes on without it (a fresh page: nothing kept of the file)
    def fresh(handler):
        ctx = br.new_context(viewport={"width": 1440, "height": 950}); hits = []
        def on_route(route):
            hits.append(route.request.url); handler(route)
        ctx.route(re.compile(r".*/assets/22-bank-salary-[^/]*\.js(\?.*)?$"), on_route)
        pg2 = ctx.new_page(); errs = []; pg2.on("pageerror", lambda e: errs.append(str(e)))
        pg2.goto("http://localhost:%d/" % PORT); pg2.wait_for_timeout(2500)
        pg2.evaluate("() => new Promise((r) => { const go = () => (typeof doAct === 'function' && typeof signInNeeded === 'function' && typeof S === 'object' && S && S.firm) ? (() => { try { if (signInNeeded()) doAct('useOffline'); } finally { r(); } })() : setTimeout(go, 50); go(); })"); pg2.wait_for_timeout(800)
        return ctx, pg2, hits, errs
    ctx, pg2, hits, errs = fresh(lambda route: route.abort())
    pg2.evaluate(SETUP, [G, EMPS, LINES]); pg2.wait_for_timeout(800)
    got = pg2.evaluate("async () => { const a = []; for (let i = 0; i < 5; i++){ a.push(await bankSalaryReady()); suggestAll(B().rows, true); } await suggestAll(B().rows, true, () => true); return a; }")
    pg2.wait_for_timeout(500)
    ok(len(hits) == 1 and got == [False] * 5, "(11) the file blocked: fetched once for every ask within the minute (%d fetches, %s)" % (len(hits), got))
    ok(not pg2.evaluate("B().rows.some(r => r.sal)") and pg2.evaluate("B().rows.find(r => r.id === 's4').ledger") == "Rohan Metals", "(11) the lines suggested without it, as before")
    # a minute on (the page's clock moved): one more try; after the third failure none
    n = []
    for k in range(1, 5):
        pg2.evaluate("(k) => { const real = Date.__real || (Date.__real = Date.now); Date.now = () => real() + k * 61000; }", k)
        pg2.evaluate("async () => { await bankSalaryReady(); await bankSalaryReady(); }"); pg2.wait_for_timeout(300); n.append(len(hits))
    ok(n == [2, 3, 3, 3], "(11) a minute later one more try each time, three in all, then none (%s)" % n)
    ok(not errs, "(11) no page errors (%s)" % errs[:2])
    ctx.close()

    # (12) the file stalled: an upload does not wait for it more than 3 s; its salary line comes when the file does
    held = []
    ctx, pg2, hits, errs = fresh(lambda route: held.append(route))
    pg2.evaluate(SETUP, [G, EMPS, LINES]); pg2.wait_for_timeout(500)
    csv = "Date,Narration,Withdrawal,Deposit,Balance\n02-01-2027,NEFT DR-HDFC0001234-SANJAY DAS-NETBANK-SALARY DEC,30500.00,,454500.00\n02-01-2027,NEFT DR-ICIC0000456-ROHAN METALS-NETBANK-INV 9,1000.00,,453500.00\n"
    up = pg2.evaluate("""async (csv) => { window.charge = async () => true; const t0 = Date.now(); const f = new File([csv], 'jan.csv', {type: 'text/csv'});
      const res = await uploadStatements([f], null, {byHand: true}); const r = B().rows.find(x => /SANJAY/.test(x.narr));
      return {ms: Date.now() - t0, status: res && res[0] && res[0].status, sal: !!(r && r.sal), n: B().rows.length}; }""", csv)
    ok(up["status"] == "added" and up["n"] == 2 and up["ms"] < 3800 and not up["sal"] and len(held) == 1, "(12) the file stalled: the statement added within about 3 s, without the salary match yet (%s, %d held)" % (up, len(held)))
    for r in held: r.continue_()
    pg2.wait_for_timeout(1500)
    late = pg2.evaluate("() => { const r = B().rows.find(x => /SANJAY/.test(x.narr)); return [r.ledger, r.srcLabel, r.sal && r.sal.keys]; }")
    ok(late == ["Salary Payable", "Salary for Dec 2026: Sanjay Das", ["202612|sanjaydas"]], "(12) the file came later: the line suggested again by itself (%s)" % late)
    ok(not errs, "(12) no page errors (%s)" % errs[:2])
    ctx.close()
    br.close()
print("\n%d failed" % len(fails) if fails else "\nall passed")
raise SystemExit(1 if fails else 0)
