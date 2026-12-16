/* @react-lazy: begin 22-bank-salary.js (the React app loads this file when it is first needed: bankSalaryReady, app/src/lib/bankGuards.js, with the Bank screen, a statement read and suggestAll; build.py react_parts) */
/* ================================================================== */
/* Bank lines that pay salary (next-fix-bank-salary, 15-Dec-2026)     */
/* (kept out of legacy.js and the first file: both at their budgets)  */
/* ================================================================== */
// The owner: "while uploading bank statement, if a company has payroll and there is a payment then FinCom is not picking
// payroll ledger name and settle". For a client whose salary sheets are kept with the books (S.books.salary, one row an
// employee a month: the Payroll page, or the 24Q sheet), a payment is matched to that payroll by FinCom's own rules (no AI):
//   - one employee: the narration names the employee, word by word (the bank's name no more words than the employee's,
//     at least two unless the employee's name is one word, each word one of the employee's or its initial; or a name the
//     bank cut short that starts exactly one employee's; or the employee code as a word of its own), and the amount is
//     that employee's net pay for a kept month, to the paisa;
//   - a bulk payment: the narration says salary (SALARY, SAL, PAYROLL, WAGES as words) and the amount is the net of the
//     month's employees not paid yet (the whole month when none is), to the paisa.
// Never a narration that says refund, loan, advance, reimbursement or expenses (REFUND, LOAN, ADV, ADVANCE, REIMB..., EXP).
// The month: one the narration names (NOV, NOV26, NOV 2026, 11/2026) first; then the latest kept month ended before the
// payment, up to two older ones, and the payment's own month last. An employee-month is open when no line holds it (as a
// bill: bankLinks' p, src/js/22-bank-guards.js, this statement's lines and every other statement's) and Tally does not
// show it paid (a salary payment in Tally to that employee of that net, dated from that month's payroll entry on:
// S.books.payroll.pays, each payment for one month). The line gets the salary payable ledger (the Payroll page's table,
// its pick, the bank's own salary ledger, else the one ledger named like salary payable) with the note "Salary for Nov
// 2026: <employee>" (or "<n> employees"), Suggested as the other rule-made suggestions are (never Ready by itself; Ready
// when the person's own automatic rule says that ledger). A saved rule of the person's to another ledger, a written rule
// and a ledger a person set win over it; a person's other ledger frees the employee-month.
// Posting (bankVoucherXml and bankSalaryCc, src/js/22-written-rules.js, in legacy.js so a voucher is never made without
// them): when Tally keeps that month's salary payable by employee (the payroll entry's cost centres on the payable, as
// Payroll.take reads them), the payment's Dr line to the payable carries the same employees' cost centres, each its
// share, adding up to the line as bridge 2.5.26's rule for cost allocations has it (bridge-go costalloc2526.go: a ledger
// line's CATEGORYALLOCATIONS, any voucher; the shape FinCom's payroll journal sends). Employees in two cost categories
// cannot be (Tally needs each category to carry the whole line): posted without, and the line says so.
// tests/run_bank_salary.py holds each case (made-up firm and employees).

// the month of a salary row and its net, by the night's own rules (server/_shared/nightchecks.js sheetMonth, sheetNet)
const BSAL_MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
function bankSalMonth(r){
  const d = String(r.date == null ? "" : r.date).trim();
  let m = d.match(/^(\d{4})-?(\d{2})-?\d{2}/) || (d.match(/^\d{2}[-/.](\d{2})[-/.](\d{4})$/) ? [0, d.slice(-4), d.slice(3, 5)] : null);
  if (m) return m[1] + m[2];
  const s = String(r.month || ""); m = s.match(/^(\d{4})-?(\d{2})$/); if (m) return m[1] + m[2];
  const i = BSAL_MON.findIndex(k => s.toLowerCase().startsWith(k)), y = s.match(/(\d{4})/);
  return i >= 0 && y ? y[1] + String(i + 1).padStart(2, "0") : "";
}
const bankSalNet = r => Math.round((r.net != null && r.net !== "" ? num(r.net) : num(r.gross) - num(r.tds) - num(r.profTax) - num(r.pf) - num(r.esi)) * 100);
const bankSalKey = s => normName(s || "").replace(/ /g, "");
const bankSalMonLabel = ym => BSAL_MON[+ym.slice(4, 6) - 1].replace(/^./, c => c.toUpperCase()) + " " + ym.slice(0, 4);
const bankSalD8 = d => String(d || "").replace(/-/g, "");
// the salary payable ledger, exactly as Tally has it ("" when none is known)
function bankSalPayable(co){
  const pick = [((co.payrollLines || {}).net), co.payrollPayable].map(x => exactLedger(String(x || "").trim())).find(Boolean);
  if (pick) return pick;
  const std = stdLedger(co, "salary");
  if (std && /payable|outstanding|due/i.test(std)) return std;
  const named = Ledgers.list().map(l => l.name).filter(n => /salar(y|ies).*(payable|outstanding)|(payable|outstanding).*salar/i.test(n));
  return named.length === 1 ? named[0] : "";
}
// the client's kept salary, by month: [{ym, emps: [{key, name, code, net (paise), paid: shown paid in Tally}]}], oldest
// first; null when none
const BSAL_IX = {of: null, n: -1, cid: "", pay: null, x: null};
function bankSalIndex(cid){
  const bk = S.books && S.books.cid === cid ? S.books : null, rows = (bk && bk.salary) || [], pay = (bk && bk.payroll) || null;
  if (!rows.length) return null;
  if (BSAL_IX.of === rows && BSAL_IX.n === rows.length && BSAL_IX.cid === cid && BSAL_IX.pay === pay) return BSAL_IX.x;
  const by = new Map();
  rows.forEach(r => {
    const ym = bankSalMonth(r), k = bankSalKey(r.name), net = bankSalNet(r);
    if (!ym || !k || net <= 0) return;
    const m = by.get(ym) || by.set(ym, new Map()).get(ym), was = m.get(k);
    // one employee twice in a month (two sheets, or a row split): their nets together
    if (was) was.net += net; else m.set(k, {key: ym + "|" + k, name: String(r.name).replace(/\s+/g, " ").trim(), code: String(r.code || "").trim().toUpperCase(), net});
  });
  const x = Array.from(by.keys()).sort().map(ym => ({ym, emps: Array.from(by.get(ym).values())}));
  // paid in Tally: the employee's salary payments (Tally's own, read with the books: Payroll.take's pays), each, oldest
  // first, for the latest month of that net not paid yet whose payroll entry in Tally is dated on or before it
  const day = new Map(), emp = new Map();
  ((pay && pay.allocs) || []).forEach(a => { const d = bankSalD8(a.day), k = d.slice(0, 6) + "|" + bankSalKey(a.employee); if (!day.has(k) || d < day.get(k)) day.set(k, d); });
  x.forEach(m => m.emps.forEach(e => { const k = e.key.split("|")[1]; (emp.get(k) || emp.set(k, []).get(k)).push(e); }));
  ((pay && pay.pays) || []).map(p => ({k: bankSalKey(p.employee), d: bankSalD8(p.paidOn || p.day), a: Math.round(num(p.amt) * 100)})).sort((p, q) => p.d.localeCompare(q.d)).forEach(p => {
    const e = (emp.get(p.k) || []).filter(e => !e.paid && day.get(e.key) && day.get(e.key) <= p.d && Math.abs(p.a - e.net) <= 1).pop();
    if (e) e.paid = true;
  });
  Object.assign(BSAL_IX, {of: rows, n: rows.length, cid, pay, x});
  return x;
}
// (next-fix-banksal) every employee the client has: of the kept months, latest first, then Tally's own (the payroll read
// with the books: one the sheets hold by the same name is the sheets'; each name once; a one-word name of 4 letters at
// least), with the dates Tally keeps (joined, left). Made once for the index and Tally's employees (its own: X.r)
function bankSalRoster(X){
  const pay = (S.books && S.books.payroll) || {}, te = pay.employees || [];
  if (X.r && X.r.te === te && X.r.n === te.length) return X.r.a;
  const out = new Map();
  X.slice().reverse().forEach(m => m.emps.forEach(e => { const k = e.key.split("|")[1]; if (!out.has(k)) out.set(k, e); }));
  te.forEach(t => {
    const k = t && !t.group && !t.gone && bankSalKey(t.name);
    if (!k || out.has(k)) return;
    const e = bankSalPrep({key: "|" + k, name: String(t.name).replace(/\s+/g, " ").trim(), code: "", net: 0, joined: bankSalD8(t.joined), left: bankSalD8(t.left)});
    if (e.w.length > 1 || k.length >= 4) out.set(k, e);
  });
  const a = Array.from(out.values()).map(bankSalPrep);
  X.r = {te, n: te.length, a};
  return a;
}
// an employee's name as matched, worked out once: its words, run together, the code's own pattern
function bankSalPrep(e){
  if (!e.w){ e.w = normName(e.name).split(" ").filter(Boolean); e.c = e.w.join(""); e.re = e.code.length >= 3 && /\d/.test(e.code) ? new RegExp("(^|[^A-Z0-9])" + e.code.replace(/[^A-Z0-9]/g, m => "\\" + m) + "([^A-Z0-9]|$)") : null; }
  return e;
}
// a Tally employee not yet joined on the day, or left more than three months before it: not this payment's
function bankSalOn(e, d8){
  if (e.joined && e.joined.length === 8 && e.joined > d8) return false;
  if (!e.left || e.left.length !== 8) return true;
  const y = +e.left.slice(0, 4), m = +e.left.slice(4, 6) + 3;
  return String(y + (m > 12 ? 1 : 0)) + String(m > 12 ? m - 12 : m).padStart(2, "0") + e.left.slice(6) >= d8;
}
// the narration's own word for what the payment is not: a refund, a loan, an advance, a reimbursement, expenses; rent,
// an EMI, cash or a withdrawal, a transfer to self, travel, imprest or petty cash, a gift, an invoice or bill, a deposit
// (next-fix-bank-salary2)
const BSAL_NOT = /\b(REFUNDS?|LOANS?|ADV|ADVANCES?|REIMB\w*|EXP|EXPENSES?|RENT|EMI|CASH|ATM|WDL|SELF|TRAVEL|CONVEYANCE|IMPREST|PETTY|GIFTS?|INV|INVOICES?|BILLS?|DEPOSITS?)\b/i;
// a payee that is a business (a bulk salary payment of no month's total names none)
const BSAL_BIZ = /\b(PVT|PRIVATE|LTD|LIMITED|LLP|CO|COMPANY|CORP|TRADERS?|TRADING|ENTERPRISES?|INDUSTRIES|AGENC(Y|IES)|SERVICES?|SOLUTIONS?|STORES?|MART|METALS?|MOTORS?|ELECTRICALS?|HARDWARE|TEXTILES?|SUPPLIES|SUPPLIERS?|ASSOCIATES|INFRA|TECH|SYSTEMS|HOSPITAL|CLINIC|PHARMA|FOODS?|HOTELS?|BROTHERS|BROS|SONS|AND|CONTRACTORS?|LABOU?R|CONSULTANTS?)\b|&/i;
// a transfer to one of the firm's own bank accounts (its number, or its ledger as the payee): never salary
function bankSalOwn(row, co){
  const runs = String(row.narr || "").match(/\d{4,}/g) || [], nm = bankSalKey((row.dec && row.dec.name) || "");
  return (co.bankAccounts || []).some(a => { const n = String(a.acct || "").replace(/\D/g, ""); return n.length >= 4 && runs.some(r => r === n || n.length >= 6 && (r.endsWith(n) || n.endsWith(r) && r.length >= 6)) || !!nm && nm === bankSalKey(a.ledger); });
}
// salary said as a word: SALARY / SALARIES / SAL / PAYROLL / WAGE(S) (never SALARPURIA)
const BSAL_WORD = /\bSALAR(Y|IES)\b|\bSAL\b|\bPAYROLL\b|\bWAGES?\b/i;
// the bank's name for the party is the employee's, word by word: no more words than the employee's name, at least two
// unless that name is one word, each word one of the employee's (each used once) or its initial ("M PILLAI")
// (next-fix-banksal) or the bank's last word cut short ("PAWAN KUMAR MISH", three letters at least), or the whole name
// run together ("PAWANKUMARMISHRA", a UPI name)
function bankSalNameIs(n, emp){ return bankSalWordsIs(normName(n).split(" ").filter(Boolean), normName(emp).split(" ").filter(Boolean)); }
function bankSalWordsIs(a, e){
  if (e.length > 1 && a.length === 1 && a[0].length >= 8 && a[0] === e.join("")) return true;
  if (!a.length || a.length > e.length || (a.length < 2 && e.length > 1)) return false;
  const left = e.slice();
  return a.every((w, j) => { const i = left.findIndex(x => x === w || (w.length === 1 && x[0] === w) || (j && j === a.length - 1 && w.length >= 3 && x.startsWith(w))); if (i < 0) return false; left.splice(i, 1); return true; }) && a.some(w => w.length > 1);
}
// the names the bank gives the payee: the one read from the narration, and the beneficiary a bank writes after REF
// ("NEFT 2026OP… <NAME> <BANK> <IFSC> REF <NAME> INR 50000": read whole, bank and IFSC with it)
function bankSalNames(row){
  const r = String(row.narr || "").replace(/\s+/g, " ").match(/\bREF ([A-Z][A-Z .]{2,}?) INR\b/i);
  return [String((row.dec && row.dec.name) || "").trim()].concat(r ? [r[1].trim()] : []).filter(Boolean);
}
// the line's names worked out once (bankSalRow): the narration in capitals, each name's words and run together
function bankSalRow(row){ return {U: String(row.narr || "").toUpperCase(), ns: bankSalNames(row).map(n => { const w = normName(n).split(" ").filter(Boolean); return {w, c: w.join("")}; })}; }
function bankSalNamed(rn, e){
  bankSalPrep(e);
  if (e.re && e.re.test(rn.U)) return true;
  return rn.ns.some(n => bankSalWordsIs(n.w, e.w));
}
// a name the bank cut short ("KAVITA RA") that starts exactly one employee's of the month. wide: of every employee the
// client has (no amount to go by): two words at least, or past the employee's first word ("ABHISHEK" is no one's)
function bankSalShort(rn, emps, wide){
  const c = emps.filter(e => { bankSalPrep(e); return rn.ns.some(n => n.c.length >= 8 && e.c.startsWith(n.c) && e.c !== n.c && (!wide || n.w.length > 1 || n.c.length > e.w[0].length)); });
  return c.length === 1 ? c[0] : null;
}
// the month the narration names (NOV, NOV26, NOV-2026, 11/2026, 2026-11), as "yyyymm" or "mm" (no year); "" when none
// (a date in it, "01-DEC-2026" or "01/12/2026", is the bank's own date: left out; a word only, "MAYUR" is no month)
const BSAL_MW = "(JAN(?:UARY)?|FEB(?:RUARY)?|MAR(?:CH)?|APR(?:IL)?|MAY|JUNE?|JULY?|AUG(?:UST)?|SEPT?(?:EMBER)?|OCT(?:OBER)?|NOV(?:EMBER)?|DEC(?:EMBER)?)(?![A-Z])";
function bankSalNamedMonth(narr){
  const U = String(narr || "").toUpperCase().replace(new RegExp("\\b\\d{1,2}[\\s\\-/.]?" + BSAL_MW + "[\\s\\-/.]?\\d{2,4}(?!\\d)", "g"), " ").replace(/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, " ");
  let m = U.match(new RegExp("\\b" + BSAL_MW + "[\\s\\-/'.]*((?:20)?\\d\\d)?(?!\\d)"));
  if (m){ const mm = String(BSAL_MON.indexOf(m[1].slice(0, 3).toLowerCase()) + 1).padStart(2, "0"); return m[2] ? (m[2].length === 2 ? "20" + m[2] : m[2]) + mm : mm; }
  m = U.match(/(?:^|[^\d])(0?[1-9]|1[0-2])[/-](20\d\d)(?!\d)/) || U.match(/(?:^|[^\d])(20\d\d)[/-](0[1-9]|1[0-2])(?!\d)/);
  if (!m) return "";
  return m[1].length === 4 ? m[1] + m[2] : m[2] + m[1].padStart(2, "0");
}
// the kept months a payment of date d8 may pay, in the order tried: the one the narration names, the latest ended before
// the payment, up to two older ones, then the payment's own month
function bankSalMonths(X, d8, narr){
  const cur = d8.slice(0, 6), ended = X.filter(m => m.ym < cur).reverse().slice(0, 3), own = X.filter(m => m.ym === cur);
  const said = bankSalNamedMonth(narr), named = !said ? [] : said.length === 6 ? X.filter(m => m.ym === said && m.ym <= cur) : X.filter(m => m.ym.slice(4) === said && m.ym <= cur).slice(-1);
  // (next-fix-banksal) a month named that is not kept ("SALARY AUG", the sheet of Nov only): no other month's
  if (said && !named.length) return [];
  return named.concat(ended, own).filter((m, i, a) => a.indexOf(m) === i);
}
// -> a suggestion ({ledger, level, why, label, source: "salary", sal}) and the employee-months taken (ctx.takenPay), a
// line with none ({level: "none", why}) when the payable ledger is not known, or null. rule: the person's saved rule for
// the party (findRule): one to another ledger wins, nothing is taken; their automatic one to the payable keeps it Ready.
// (next-fix-bank-salary2) The owner: "It is not necessary to match.. sometimes it matches.. sometimes it does not": a
// payment naming one employee (the same strict rule or the code) goes to the payable whatever its amount. Less than the
// due of the employee's one open month (the month the narration names, else the months ended before the payment): a part
// of it, kept as "<employee-month>~<paise>~<line>" among the taken (bankLinks p), and the payment completing that due is
// its rest and closes the month; otherwise it settles no month and says so. A bulk salary payment of no month's total
// goes to the payable too, unsplit. A month's due: its net less the parts other lines paid
// (next-fix-empick) pick: the employee a person chose in the line's ledger box (bankEmpPick), or the one their rule for
// the party keeps (rule.emp): that employee, as though the narration named them. Only a person's pick is salary whatever
// the narration says (a refund, the firm's own account, no salary word: still theirs); the rule's is the salary match's
// own rules with that name (never a refund or a loan, a part of a month only with a salary word or a month, an employee
// on the payroll that day, and a month's bulk total first)
function bankSalaryMatch(row, ctx, rule, pick){
  if (!row.debit || row.credit) return null;
  const b = B(), X = b && (bankSalIndex(b.cid) || BSAL_NONE), hand = !!pick;
  if (!pick && rule && rule.emp) pick = bankEmpFind(rule.emp);
  if (pick && !hand && !bankSalOn(pick, bankSalD8(row.date))) pick = null;
  if (!X || !hand && (!X.length && !pick || BSAL_NOT.test(row.narr || ""))) return null;
  const co = ctx.co || CO(b.cid);
  if (!hand && bankSalOwn(row, co)) return null;
  const pk0 = pick && pick.key.split("|")[1], nmd = pick ? (rn, e) => e.key.split("|")[1] === pk0 : bankSalNamed;
  const rn = bankSalRow(row), taken = ctx.takenPay || (ctx.takenPay = new Set()), amt = Math.round(num(row.debit) * 100), d8 = bankSalD8(row.date), months = bankSalMonths(X, d8, row.narr);
  const paidOf = k => { let p = 0; taken.forEach(t => { if (t.startsWith(k + "~")) p += +t.split("~")[1] || 0; }); return p; };
  const openOf = m => m.emps.filter(e => !taken.has(e.key) && !e.paid).map(e => Object.assign({}, e, {before: paidOf(e.key)})).map(e => Object.assign(e, {due: e.net - e.before})).filter(e => e.due > 1);
  const rs = p => "₹" + INR.format(p / 100);
  let hit = null, one = null, part = null, dues = 0, sw = false;
  const bulk = () => { if (BSAL_WORD.test(row.narr || "")) for (const m of months){
    const open = openOf(m);
    if (open.length && Math.abs(open.reduce((s, e) => s + e.due, 0) - amt) <= 1) return {ym: m.ym, emps: open};
  } return null; };
  if (pick && !hand) hit = bulk();
  if (!hit) for (const m of months){
    const o = openOf(m).filter(e => Math.abs(e.due - amt) <= 1), named = o.filter(e => nmd(rn, e)), short = named.length || pick ? null : bankSalShort(rn, o);
    if (named.length === 1 || short){ hit = {ym: m.ym, emps: [named[0] || short]}; break; }
  }
  if (!hit && !pick) hit = bulk();
  if (!hit){
    // the one employee the narration names (each employee once, whatever the month): of the months tried, else of any
    // kept month or Tally's employees (next-fix-banksal: a statement of the year, the salary sheet of one month)
    // (a Tally employee not on the payroll that day is none; two named, none)
    const by = new Map(); months.forEach(m => m.emps.forEach(e => { const k = e.key.split("|")[1]; if (!by.has(k) && nmd(rn, e)) by.set(k, e); }));
    const all = by.size ? null : pick ? [pick] : bankSalRoster(X).filter(e => bankSalOn(e, d8));
    if (all) all.forEach(e => { const k = e.key.split("|")[1]; if (!by.has(k) && nmd(rn, e)) by.set(k, e); });
    if (all && !by.size && !pick){ const e = bankSalShort(rn, all, true); if (e) by.set(e.key.split("|")[1], e); }
    // (a bulk payment of no month's total: a salary word, no business named as the payee, no account number or A/C)
    if (by.size > 1 || !by.size && (!BSAL_WORD.test(row.narr || "") || BSAL_BIZ.test((row.dec && row.dec.name) || "") || /\d{9,}|\bA\/?C\b|\bACCOUNT\b/i.test(row.narr || ""))) return null;
    if (by.size){
      // a part only when the narration says salary or names the month (a cheque to an employee is no part of a month)
      const k = by.keys().next().value, said = bankSalNamedMonth(row.narr), m0 = months[0], cur = d8.slice(0, 6);
      sw = hand || !!said || BSAL_WORD.test(row.narr || "");
      const mine = (said && m0 && (m0.ym === said || m0.ym.slice(4) === said) ? [m0] : months.filter(m => m.ym < cur)).map(m => openOf(m).find(e => e.key === m.ym + "|" + k)).filter(Boolean);
      one = by.get(k);
      dues = months.reduce((t, m) => t + ((openOf(m).find(e => e.key === m.ym + "|" + k) || {}).due || 0), 0);
      if (sw && mine.length === 1 && amt < mine[0].due){ part = mine[0]; hit = {ym: part.key.split("|")[0], emps: [part]}; }
    }
  }
  const payable = bankSalPayable(co), mon = hit && bankSalMonLabel(hit.ym), e1 = hit && hit.emps.length === 1 && hit.emps[0];
  const note = part ? "Part of " + mon + " salary: " + part.name + " (" + rs(amt) + " of " + rs(part.net) + ")"
    : hit ? (e1 && e1.before ? "Rest of " + mon + " salary: " + e1.name : "Salary for " + mon + ": " + (e1 ? e1.name : hit.emps.length + " employees"))
    : one ? "Salary: " + one.name + " (" + rs(amt) + "; not the net of a month, so not settled against one)" : "Salary payment (" + rs(amt) + "; not the total of a month)";
  if (!payable) return {ledger: "", level: "none", why: note + ". FinCom does not know the salary payable ledger: pick it on Payroll, or choose it here.", label: "", source: ""};
  const rl = rule && exactLedger(rule.ledger);
  if (rl && rl !== payable) return null;
  // a part, a plain note or a bulk payment of no total is weak (src/js/21 suggestRow: only when nothing stronger
  // matched); its part is taken when it is used (weak())
  const pk = part ? part.key + "~" + amt + "~" + (row.fp || row.id) : "", weak = part || !hit;
  if (hit && !part) hit.emps.forEach(e => taken.add(e.key));
  // the cost centres: the month's payroll entry; a payment of no month's net, the first month tried that Tally keeps by employee
  let cc = {}, cm = hit ? hit.ym : "";
  if (hit) cc = bankSalCentres(b.cid, hit, payable, amt);
  else for (const m of months){ cc = bankSalCentres(b.cid, {ym: m.ym, emps: one ? [one] : []}, payable, amt); cm = m.ym; if (cc.cc || cc.why) break; }
  // (one employee, no month: split only up to what the employee is owed; more: the payable whole, never a capped split)
  // (H2: a name alone, no salary word or month: the payable whole, said)
  if (cc.cc && one && !hit && !sw) cc = {why: "The narration says neither salary nor a month, so it is posted to " + payable + " whole, not split by employee."};
  else if (cc.cc && one && !hit && amt > dues) cc = {why: rs(amt) + " is more than the salary " + one.name + " is owed (" + rs(dues) + "), so it is posted to " + payable + " whole, not split by employee."};
  const ccWhy = cc.why ? " " + cc.why : cc.cc ? " Posted to " + (cc.cc.length === 1 ? "the employee's cost centre" : "each employee's cost centre") + " in Tally" + (cc.cc.length === 1 && (!hit || part) ? ", the whole amount," : ",") + " as " + bankSalMonLabel(cm) + "'s payroll entry keeps " + payable + " by employee." : "";
  const why = part ? note + ": " + mon + "'s net pay on the salary sheet " + rs(part.net) + (part.before ? ", " + rs(part.before) + " paid before" : "") + "; the rest, " + rs(part.due - amt) + ", is still open." :
    hit ? note + " (" + (e1 && e1.before ? rs(amt) + ", the rest of the net pay " + rs(e1.net) + " on the salary sheet: " + rs(e1.before) + " paid before" : "net pay " + rs(hit.emps.reduce((s, e) => s + e.due, 0)).slice(1) + " on the salary sheet, not paid yet") + ")." : note + ".";
  return {ledger: payable, level: rl && rule.auto ? "auto" : "suggest", label: note, source: "salary", why: why + ccWhy,
    sal: {ym: hit ? hit.ym : "", keys: hit && !part ? hit.emps.map(e => e.key) : [], part: pk || undefined, payable, cc: cc.cc || null}, weak: weak ? () => pk && taken.add(pk) : undefined};
}
// the employees' cost centres on the payable, as Tally keeps that month's payroll entry: {cc: [{cat, name, amt}]}, {why}
// (cannot be split: said), or {} (Tally keeps the payable whole that month, or FinCom has not read Tally's payroll). Each
// its due; the line is the amount paid (one employee: the whole amount, whether or not it is a month's net). No employee
// (a bulk payment of no month's total): kept whole, said
function bankSalCentres(cid, hit, payable, amt){
  const bk = S.books && S.books.cid === cid ? S.books : null, pay = (bk && bk.payroll) || {}, pk = ledgerKey(payable);
  const own = (pay.allocs || []).filter(a => ledgerKey(a.head) === pk && bankSalD8(a.day).slice(0, 6) === hit.ym);
  if (!own.length) return {};
  if (!hit.emps.length) return {why: "Tally keeps " + payable + " by employee, but this payment is not the total of a month, so it is posted to " + payable + " whole, not split by employee."};
  const tally = new Map(); own.forEach(a => { const k = bankSalKey(a.employee); if (!tally.has(k)) tally.set(k, a.employee); });
  const emp = new Map((pay.employees || []).filter(e => e && !e.group).map(e => [bankSalKey(e.name), e]));
  const parts = [];
  for (const e of hit.emps){
    const k = bankSalKey(e.name), name = tally.get(k);
    if (!name) return {why: "Tally's payroll entry for " + bankSalMonLabel(hit.ym) + " has no cost centre on " + payable + " for " + e.name + ", so this payment is posted without the split by employee."};
    parts.push({cat: String(((emp.get(k) || {}).category) || "").trim() || "Primary Cost Category", name, p: e.due != null ? e.due : e.net});
  }
  if (new Set(parts.map(x => x.cat)).size > 1) return {why: "The employees are in more than one cost category in Tally (" + Array.from(new Set(parts.map(x => x.cat))).join(", ") + "); Tally needs each category to carry the whole line, so this payment is posted without the split by employee."};
  // the line is the amount paid: a paisa off goes on the largest share (one employee: all of it)
  const big = parts.reduce((a, x) => (x.p > a.p ? x : a), parts[0]);
  big.p += amt - parts.reduce((s, x) => s + x.p, 0);
  if (parts.some(x => x.p <= 0)) return {};
  return {cc: parts.map(x => ({cat: x.cat, name: x.name, amt: x.p / 100}))};
}
// what suggestAll asks first (bankSalaryWant, app/src/lib/bankGuards.js, once this file is in; had: it was in when asked):
// the bank client's books (their salary sheets) opened when they are not; when this file or the books were missing and
// have come, the lines are suggested again and saved (a statement read, uploaded from anywhere, or opened before them).
// wait: the caller awaited this file itself (an async run), so only the books' coming suggests again
const BSAL_ASKED = new Set();
function bankSalWant(wait, had){
  const b = B(), cid = b && b.cid, bk = !!cid && !!S.books && S.books.cid === cid && !S.books.loading;
  if (!cid || (had || wait) && bk) return true;
  const k = cid + (had || wait ? "" : "|f") + (bk ? "" : "|b");
  if (BSAL_ASKED.has(k)) return true;
  BSAL_ASKED.add(k);
  Promise.resolve(bk || S.coId !== cid || typeof openBooks !== "function" ? 0 : openBooks(cid)).then(() => {
    const c = B();
    if (!c || c.cid !== cid || !c.rows || c.loading || !(S.books && S.books.cid === cid && (S.books.salary || []).length)) return;
    bankSuggestAgain(c); render();   // (FINCOM-APP-STAGING-G: in parts, src/js/22-written-rules.js)
  }, () => {});
  return true;
}
// (next-fix-bank-salary) a line's salary month taken meanwhile by another line (here or in another statement): an Undo
// does not give it back to this one (never settled twice)
// (next-fix-bank-salary2) nor a part of a month another line has closed
function bankSalHeld(r){ const b = B(), held = b ? bankClaims(b, [r], new Set([r])).p : new Set(), s = r.sal || {}; return (s.keys || []).concat(s.part ? [s.part.split("~")[0]] : []).some(k => held.has(k)); }
// (next-fix-empick) the owner (16-Dec-2026): "when we start writing the name even then payroll employees name is not
// showing". Employees are no ledgers: the line's ledger box (src/js/23 acOpen, acPick) lists the client's employees whose
// name has what is typed (any part, case, spaces and line breaks in Tally's names aside), after the ledgers, for a
// payment only; one whose own ledger has the name is that ledger's (listed already). Chosen: booked as the salary match
// books a payment naming that employee (the payable, the note, the month it settles, the cost centres), the person's
// choice (Ready, kept as their choice: the party's rule keeps the employee, rule.emp, so the next such line is theirs).
// BSAL_NONE: no salary sheet kept (Tally's employees only)
const BSAL_NONE = [];
function bankEmpFind(name){
  const b = B(), k = bankSalKey(name);
  return b && k ? bankSalRoster(bankSalIndex(b.cid) || BSAL_NONE).find(e => e.key.split("|")[1] === k) || null : null;
}
function bankEmpList(row, q){
  const b = B(), w = normName(q).split(" ").filter(Boolean), c = w.join("");
  if (!b || !row || !row.debit || row.credit || c.length < 2 || !S.books || S.books.cid !== b.cid) return [];
  const pay = bankSalPayable(CO(b.cid));
  return bankSalRoster(bankSalIndex(b.cid) || BSAL_NONE).filter(e => (e.c.includes(c) || w.every(x => e.c.includes(x))) && !exactLedger(e.name)).slice(0, 8)
    .map(e => ({name: e.name, group: "employee (" + (pay || "salary payable not chosen") + ")", emp: e.name}));
}
// -> the ledger the line now has ("" when none: said)
function bankEmpPick(id, name){
  const b = B(), r = b && bankRow(id), e = r && bankEmpFind(name), co = b && CO(b.cid);
  if (!e) return "";
  const s = bankSalaryMatch(r, {co, takenPay: bankClaims(b, [r], new Set([r])).p}, null, e);
  if (!s || !s.ledger){ toast(s ? s.why : "Only a payment can be an employee's salary."); return ""; }
  // the lines ticked with it (payments only), each booked to the employee, under one Undo
  const sel = b.sel.has(r.id) && b.sel.size > 1 ? b.rows.filter(x => b.sel.has(x.id)) : [r], mine = sel.filter(x => x.debit && !x.credit);
  if (mine.length < sel.length) toast((sel.length - mine.length) + " of the lines ticked " + (sel.length - mine.length > 1 ? "are receipts" : "is a receipt") + ": left as " + (sel.length - mine.length > 1 ? "they are" : "it is") + ".");
  // (the lines' notes go back with an Undo too)
  const was = new Map(b.rows.map(x => [x.id, x.srcLabel || ""]));
  mine.forEach(x => { if (x.ruleId && exactLedger(s.ledger) !== x.ledger) noteOverride(x); });
  if (!setLedgerFor(mine, s.ledger)) return "";
  b.sel.clear();
  (b.undo.snaps || []).forEach(x => { x.srcLabel = was.get(x.id); });
  // those lines, and the party's other lines set with them that were no salary payment already (a month's bulk total
  // stays one), each as a salary payment to the employee (no month twice)
  const sn = new Map((b.undo.snaps || []).map(x => [x.id, x])), rows = b.rows.filter(x => (mine.includes(x) || sn.has(x.id) && !sn.get(x.id).sal) && x.ledger === s.ledger && x.debit && !x.credit);
  const taken = bankClaims(b, rows, new Set(rows)).p;
  rows.forEach(x => { const m = bankSalaryMatch(x, {co, takenPay: taken}, null, e); if (!m || m.ledger !== s.ledger) return; if (m.weak) m.weak(); Object.assign(x, {sal: m.sal, srcLabel: m.label, why: m.why}); });
  (b.undo.ruleKeys || []).forEach(k => b.rules.forEach(x => { if (x.key === k) x.emp = e.name; }));
  saveBank({rows: true, rules: true}); render();
  return s.ledger;
}
// every name above on globalThis, for legacy.js in the React app (as 22-bank-guards.js does)
function bankSalaryOn(){ if (typeof globalThis === "object") Object.assign(globalThis, {bankSalaryMatch, bankSalIndex, bankSalPayable, bankSalNamedMonth, bankSalWant, bankSalHeld, bankEmpList, bankEmpPick}); }
bankSalaryOn();
/* @react-lazy: end */
