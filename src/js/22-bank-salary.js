/* @react-lazy: begin 22-bank-salary.js (the React app loads this file with its first file: app/src/lib/bankGuards.js, imported by app/src/main.jsx; build.py react_parts) */
/* ================================================================== */
/* Bank lines that pay salary (next-fix-bank-salary, 15-Dec-2026)     */
/* (kept out of legacy.js, which is at its size budget)               */
/* ================================================================== */
// The owner: "while uploading bank statement, if a company has payroll and there is a payment then FinCom is not picking
// payroll ledger name and settle". For a client whose salary sheets are kept with the books (S.books.salary, one row an
// employee a month: the Payroll page, or the 24Q sheet), a payment is matched to that payroll by FinCom's own rules (no AI):
//   - one employee: the narration names the employee (the party's name as the bank wrote it, the same name rule as a
//     ledger's: normName / nameSim at 0.85, or a name the bank cut short that starts exactly one employee's; or the
//     employee code as a word of its own) and the amount is that employee's net pay for a kept month, to the paisa;
//   - a bulk payment: the narration says salary (or a bulk / batch upload) and the amount is the net of the month's
//     employees not paid yet (the whole month when none is), to the paisa.
// The month: the oldest kept month, begun by the payment's date (within a year), whose employee is not paid yet. An
// employee-month is held by one line only (as a bill is: bankLinks' p, src/js/22-bank-guards.js): this statement's lines
// and every other statement's. The line gets the salary payable ledger (the Payroll page's table, its pick, the bank's own
// salary ledger, else the one ledger named like salary payable) with the note "Salary for Nov 2026: <employee>" (or "<n>
// employees"), Suggested as the other rule-made suggestions are (never Ready by itself). A saved rule of the person's to
// another ledger, a written rule and a ledger a person set win over it; a person's other ledger frees the employee-month.
// Posting (bankVoucherXml, src/js/22-written-rules.js): when Tally keeps that month's salary payable by employee (the
// payroll entry's cost centres on the payable, as Payroll.take reads them), the payment's Dr line to the payable carries the
// same employees' cost centres (bankSalaryCc), each its share, adding up to the line as bridge 2.5.26's rule for cost
// allocations has it (bridge-go costalloc2526.go: a ledger line's CATEGORYALLOCATIONS, any voucher; the shape FinCom's
// payroll journal sends). Employees in two cost categories cannot be (Tally needs each category to carry the whole line):
// posted without, and the line says so. tests/run_bank_salary.py holds each case (made-up firm and employees).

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
// the salary payable ledger, exactly as Tally has it ("" when none is known)
function bankSalPayable(co){
  const pick = [((co.payrollLines || {}).net), co.payrollPayable].map(x => exactLedger(String(x || "").trim())).find(Boolean);
  if (pick) return pick;
  const std = stdLedger(co, "salary");
  if (std && /payable|outstanding|due/i.test(std)) return std;
  const named = Ledgers.list().map(l => l.name).filter(n => /salar(y|ies).*(payable|outstanding)|(payable|outstanding).*salar/i.test(n));
  return named.length === 1 ? named[0] : "";
}
// the client's kept salary, by month: [{ym, emps: [{key, name, code, net (paise)}]}], oldest first; null when none
const BSAL_IX = {of: null, n: -1, cid: "", x: null};
function bankSalIndex(cid){
  const bk = S.books && S.books.cid === cid ? S.books : null, rows = (bk && bk.salary) || [];
  if (!rows.length) return null;
  if (BSAL_IX.of === rows && BSAL_IX.n === rows.length && BSAL_IX.cid === cid) return BSAL_IX.x;
  const by = new Map();
  rows.forEach(r => {
    const ym = bankSalMonth(r), k = bankSalKey(r.name), net = bankSalNet(r);
    if (!ym || !k || net <= 0) return;
    const m = by.get(ym) || by.set(ym, new Map()).get(ym), was = m.get(k);
    // one employee twice in a month (two sheets, or a row split): their nets together
    if (was) was.net += net; else m.set(k, {key: ym + "|" + k, name: String(r.name).replace(/\s+/g, " ").trim(), code: String(r.code || "").trim().toUpperCase(), net});
  });
  const x = Array.from(by.keys()).sort().map(ym => ({ym, emps: Array.from(by.get(ym).values())}));
  Object.assign(BSAL_IX, {of: rows, n: rows.length, cid, x});
  return x;
}
// a name that is a business's, not a person's ("Rohan Mehta Traders"): never an employee by name
const BSAL_BIZ = /\b(PVT|PRIVATE|LTD|LIMITED|LLP|CO|COMPANY|CORP|TRADERS?|TRADING|ENTERPRISES?|INDUSTRIES|AGENC(Y|IES)|SERVICES?|SOLUTIONS?|STORES?|MART|METALS?|MOTORS?|ELECTRICALS?|HARDWARE|TEXTILES?|SUPPLIES|SUPPLIERS?|ASSOCIATES|INFRA|TECH|SYSTEMS|HOSPITAL|CLINIC|PHARMA|FOODS?|HOTELS?|BROTHERS|BROS|SONS|AND)\b|&/i;
function bankSalNamed(row, e){
  const U = String(row.narr || "").toUpperCase();
  if (e.code.length >= 3 && /\d/.test(e.code) && new RegExp("(^|[^A-Z0-9])" + e.code.replace(/[^A-Z0-9]/g, m => "\\" + m) + "([^A-Z0-9]|$)").test(U)) return true;
  const n = String((row.dec && row.dec.name) || "").trim();
  if (!n || BSAL_BIZ.test(n)) return false;
  const cn = bankSalKey(n), ce = bankSalKey(e.name);
  return cn === ce || nameSim(n, e.name) >= 0.85;
}
// a name the bank cut short ("KAVITA RA") that starts exactly one employee's of the month
function bankSalShort(row, emps){
  const n = String((row.dec && row.dec.name) || "").trim(), cn = bankSalKey(n);
  if (cn.length < 8 || BSAL_BIZ.test(n)) return null;
  const c = emps.filter(e => bankSalKey(e.name).startsWith(cn));
  return c.length === 1 ? c[0] : null;
}
const BSAL_BULK = /SALAR|\bSAL\b|PAYROLL|WAGES|\bBULK\b|\bBATCH\b/i;
// -> a suggestion ({ledger, level, why, label, source: "salary", sal}) and the employee-months taken (ctx.takenPay), a
// line with none ({level: "none", why}) when the payable ledger is not known, or null. rule: the person's saved rule for
// the party (findRule): one to another ledger wins, nothing is taken
function bankSalaryMatch(row, ctx, rule){
  if (!row.debit || row.credit) return null;
  const b = B(), X = b && bankSalIndex(b.cid);
  if (!X || !X.length) return null;
  const taken = ctx.takenPay || (ctx.takenPay = new Set()), amt = Math.round(num(row.debit) * 100), d8 = String(row.date || "").replace(/-/g, "");
  const ymN = ym => +ym.slice(0, 4) * 12 + +ym.slice(4, 6);
  const months = X.filter(m => m.ym + "01" <= d8 && ymN(d8.slice(0, 6)) - ymN(m.ym) <= 12);
  let hit = null;
  for (const m of months){
    const open = m.emps.filter(e => !taken.has(e.key));
    const one = open.filter(e => Math.abs(e.net - amt) <= 1), named = one.filter(e => bankSalNamed(row, e)), short = named.length ? null : bankSalShort(row, one);
    if (named.length === 1 || short){ hit = {ym: m.ym, emps: [named[0] || short], m}; break; }
  }
  if (!hit && BSAL_BULK.test(row.narr || "")) for (const m of months){
    const open = m.emps.filter(e => !taken.has(e.key));
    if (open.length && Math.abs(open.reduce((s, e) => s + e.net, 0) - amt) <= 1){ hit = {ym: m.ym, emps: open, m}; break; }
  }
  if (!hit) return null;
  const co = ctx.co || CO(b.cid), payable = bankSalPayable(co), mon = bankSalMonLabel(hit.ym);
  const note = "Salary for " + mon + ": " + (hit.emps.length === 1 ? hit.emps[0].name : hit.emps.length + " employees");
  if (!payable) return {ledger: "", level: "none", why: note + ". FinCom does not know the salary payable ledger: pick it on Payroll, or choose it here.", label: "", source: ""};
  if (rule && exactLedger(rule.ledger) && exactLedger(rule.ledger) !== payable) return null;
  hit.emps.forEach(e => taken.add(e.key));
  const cc = bankSalCentres(b.cid, hit, payable, amt);
  return {ledger: payable, level: "suggest", label: note, source: "salary",
    why: note + " (net pay " + INR.format(hit.emps.reduce((s, e) => s + e.net, 0) / 100) + " on the salary sheet, not paid yet)." + (cc.why ? " " + cc.why : cc.cc ? " Posted to " + (hit.emps.length === 1 ? "the employee's cost centre" : "each employee's cost centre") + " in Tally, as " + mon + "'s payroll entry keeps " + payable + " by employee." : ""),
    sal: {ym: hit.ym, keys: hit.emps.map(e => e.key), payable, cc: cc.cc || null}};
}
// the employees' cost centres on the payable, as Tally keeps that month's payroll entry: {cc: [{cat, name, amt}]}, {why}
// (cannot be split: said), or {} (Tally keeps the payable whole that month, or FinCom has not read Tally's payroll)
function bankSalCentres(cid, hit, payable, amt){
  const bk = S.books && S.books.cid === cid ? S.books : null, pay = (bk && bk.payroll) || {}, pk = ledgerKey(payable);
  const own = (pay.allocs || []).filter(a => ledgerKey(a.head) === pk && String(a.day || "").replace(/-/g, "").slice(0, 6) === hit.ym);
  if (!own.length) return {};
  const tally = new Map(); own.forEach(a => { const k = bankSalKey(a.employee); if (!tally.has(k)) tally.set(k, a.employee); });
  const emp = new Map((pay.employees || []).filter(e => e && !e.group).map(e => [bankSalKey(e.name), e]));
  const parts = [];
  for (const e of hit.emps){
    const k = bankSalKey(e.name), name = tally.get(k);
    if (!name) return {why: "Tally's payroll entry for " + bankSalMonLabel(hit.ym) + " has no cost centre on " + payable + " for " + e.name + ", so this payment is posted without the split by employee."};
    parts.push({cat: String(((emp.get(k) || {}).category) || "").trim() || "Primary Cost Category", name, p: e.net});
  }
  if (new Set(parts.map(x => x.cat)).size > 1) return {why: "The employees are in more than one cost category in Tally (" + Array.from(new Set(parts.map(x => x.cat))).join(", ") + "); Tally needs each category to carry the whole line, so this payment is posted without the split by employee."};
  // the line is the amount paid: a paisa off the net goes on the largest share
  const big = parts.reduce((a, x) => (x.p > a.p ? x : a), parts[0]);
  big.p += amt - parts.reduce((s, x) => s + x.p, 0);
  if (parts.some(x => x.p <= 0)) return {};
  return {cc: parts.map(x => ({cat: x.cat, name: x.name, amt: x.p / 100}))};
}
// the Dr line to the payable's cost allocations in the voucher (bankVoucherXml): only for the line's own match, to the
// payable it was matched to, adding up to the line; "" otherwise. Self-contained (tests/gen_post_shapes.js runs it alone)
function bankSalaryCc(row, party, value){
  const s = row && row.sal, cc = s && s.cc;
  if (!Array.isArray(cc) || !cc.length || (row.splits || []).length || String(party || "").trim().toLowerCase() !== String(s.payable || "").trim().toLowerCase()) return "";
  const p = x => Math.round(Number(x) * 100);
  if (cc.reduce((t, c) => t + p(c.amt), 0) !== p(value) || cc.some(c => !(p(c.amt) > 0) || !String(c.name || "").trim())) return "";
  const cats = [];
  cc.forEach(c => { let k = cats.find(x => x.cat === c.cat); if (!k) cats.push(k = {cat: c.cat, cc: []}); k.cc.push(c); });
  if (cats.length !== 1) return "";
  return cats.map(k => "<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>" + xesc(k.cat) + "</CATEGORY>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n" +
    k.cc.map(c => "<COSTCENTREALLOCATIONS.LIST>\n<NAME>" + xesc(c.name) + "</NAME>\n<AMOUNT>-" + (p(c.amt) / 100).toFixed(2) + "</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n").join("") +
    "</CATEGORYALLOCATIONS.LIST>\n").join("");
}
// every name above on globalThis, for legacy.js in the React app (as 22-bank-guards.js does)
function bankSalaryOn(){ if (typeof globalThis === "object") Object.assign(globalThis, {bankSalaryMatch, bankSalaryCc, bankSalIndex, bankSalPayable}); }
bankSalaryOn();
/* @react-lazy: end */
