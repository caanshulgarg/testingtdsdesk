// node tests/run_payroll_every_entry.mjs - every employee of the month is accounted for (the owner, 30-Nov-2026: "it
// should post every time, no entry should be left behind"), on made-up employees only:
//   1. the sheet: no row with pay is ever dropped without a word (a row with pay and no name, an unreadable amount, an
//      amount written "1,200/-", a row with only TDS, a blank-named totals row is a total); what is left out is said
//   2. typed in: a row with pay and no name is not dropped
//   3. the journal (Daily Check's builder) balances to the paisa for odd inputs, 250 employees with odd paise among them
//   4. the Tally Payroll vouchers: every employee in exactly one part, none dropped, none doubled (250 employees, names
//      with special characters, same name twice is stopped and said, zero net and negative amounts said, never dropped);
//      each part's XML passes the bridge's rules and its net is its employees' to the paisa
//   5. after a Post press: one plain sentence, N posted, N already in Tally, N left and why
//   6. a month posted, then the sheet changed: who is not in Tally is said (never "already in the books" silently)
import * as PS from "../app/src/lib/payrollSheet.js";
import * as TP from "../app/src/lib/tallyPayroll.js";
import * as TPost from "../app/src/lib/payrollPost.js";
import * as J from "../server/_shared/dailyjournals.js";
import { booksOf, nightInput } from "../server/assistant-night/nightinput.js";
import { gstRows } from "./daily2_books.mjs";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const P = (x) => Math.round((Number(x) || 0) * 100);
const rule = (map, o = {}) => PS.makeRule(o.head, "", { map, earn: o.earn || [], ded: o.ded || [] }, { at: "2026-11-30T00:00:00Z" });
const read = (csv, map, o = {}) => { const g = PS.parseCsv(csv), hi = PS.headRow(g); return PS.apply(rule(map, Object.assign({ head: g[hi] }, o)), g, hi, { month: "202610" }); };
const MAP = { code: "empcode", name: "employeename", gross: "gross", tds: "tds", pt: "proftax", net: "netpay" };
const HEAD = "Emp Code,Employee Name,Gross,TDS,Prof Tax,Net Pay";

console.log("1. the sheet: no row with pay dropped without a word");
{
  const r = read([HEAD, "E1,Made Up One,30000,1000,200,28800", ",,12000,0,200,11800", "E3,Made Up Three,25000,0,200,24800", ",,67000,1000,600,65400"].join("\n"), MAP);
  ok(r.rows.length === 3 && r.rows.some((x) => !x.name && P(x.gross) === 1200000), "a row with pay and no name is kept (checked, never dropped): " + r.rows.length + " rows");
  ok(r.skipped.length === 1 && /total/.test(r.skipped[0].why), "a blank-named row that is the sum of the rows above is a total row (" + JSON.stringify(r.skipped) + ")");
  const c = PS.check(r.rows);
  ok(!c.ok && c.bad.some((b) => /no employee name/.test(b.why.join()) && /^Row 3$/.test(b.name)), "the nameless row stops the month, said: " + c.bad.map((b) => b.why.join()).join(" | "));
  const t = read([HEAD, "E1,Made Up One,0,500,0,0", "E2,Made Up Two,0,0,0,0", "E3,Made Up Three,20000,0,200,19800"].join("\n"), MAP);
  ok(t.rows.some((x) => x.name === "Made Up One"), "a row with only TDS (gross and net nil) is kept and checked, never skipped as no pay");
  ok(t.skipped.some((s) => s.line === 3 && /no pay/.test(s.why)) && !t.rows.some((x) => x.name === "Made Up Two"), "a row with every amount nil is left out (nothing to post)");
  // (review) a nameless row with a code or PAN is an employee, never a total; a total needs two rows above it
  const cd = read([HEAD, "E1,Made Up One,50000,0,200,49800", "2,,50000,0,200,49800"].join("\n"), MAP);
  ok(cd.rows.length === 2 && !cd.skipped.length && !PS.check(cd.rows).ok, "a nameless row with an employee code equal to the row above: an employee (checked), never a total");
  const one = read([HEAD, "E1,Made Up One,50000,0,200,49800", ",,50000,0,200,49800"].join("\n"), MAP);
  ok(one.rows.length === 2 && !one.skipped.length, "one row above is not enough to call a nameless row its total");
  // (review) unlabelled department subtotals and an unlabelled grand total: all taken as totals, the month not blocked
  const dep = read([HEAD, "E1,Made Up One,100,0,0,100", "E2,Made Up Two,200,0,0,200", ",,300,0,0,300", "E3,Made Up Three,400,0,0,400", ",,400,0,0,400", ",,700,0,0,700"].join("\n"), MAP);
  ok(dep.rows.length === 3 && dep.skipped.filter((x) => /total/.test(x.why)).length === 3 && PS.check(dep.rows).ok, "subtotals 300 and 400 and the grand total 700 are totals; 3 employees, the month adds up (" + JSON.stringify(dep.skipped) + ")");
  const dw = PS.skippedWords(dep.skipped);
  ok(/3 total rows/.test(dw) && /rows 4, 6 and 7/.test(dw), "skipped total rows are said too: " + dw);
  // (review) misreads: a phone-like number and a European decimal comma are not amounts
  const mis = read([HEAD, "E1,Made Up One,98765 43210,0,0,98765 43210", "E2,Made Up Two,\"1.200,00\",0,0,\"1.200,00\""].join("\n"), MAP);
  ok(mis.rows.length === 2 && PS.check(mis.rows).bad.length === 2 && PS.check(mis.rows).bad.every((b) => /not an amount/.test(b.why.join())), "98765 43210 and 1.200,00 are said as not an amount: " + PS.check(mis.rows).bad.map((b) => b.why.join()).join(" | "));
  ok(PS.amount("1,23,456.50") === 123456.5 && PS.amount("(1,234)") === -1234 && PS.amount("Rs. 36,500.00") === 36500, "Indian amounts still read");
  const w = PS.skippedWords(t.skipped);
  ok(/Made Up Two/.test(w) && /nothing to pay/i.test(w), "what is left out is said in one plain line: " + w);
  const d = read([HEAD, "E1,Made Up One,\"30,000/-\",\"1,000/-\",200/-,\"28,800/-\""].join("\n"), MAP);
  ok(P(d.rows[0].tds) === 100000 && PS.check(d.rows).ok, "amounts written 1,000/- are read");
  const u = read([HEAD, "E1,Made Up One,30000,see note,200,"].join("\n"), Object.assign({}, MAP, { net: undefined }));
  const cu = PS.check(u.rows);
  ok(!cu.ok && /TDS/.test(cu.bad[0].why.join()) && /not an amount/.test(cu.bad[0].why.join()), "an unreadable amount is said (never read as nil): " + cu.bad.map((b) => b.why.join()).join(" | "));
  ok(PS.amount("1000.005") === 1000.005 && P(PS.paise("1000.005")) === 100001 && P(PS.paise("1.005")) === 101 && P(PS.paise("2.675")) === 268 && P(PS.paise("-1.005")) === -101, "half a paisa rounds up, the same every time (1.005 -> 1.01)");
  const h = read([HEAD, "E1,Made Up One,1000.005,100.004,0,900.00"].join("\n"), MAP);
  ok(P(h.rows[0].gross) === 100001 && P(h.rows[0].tds) === 10000 && P(h.rows[0].net) === 90000 && !PS.check(h.rows).ok, "sub-paise figures rounded alike; the paisa that no longer adds up is said, not posted");
}

console.log("2. typed in: a row with pay and no name is not dropped");
{
  const heads = { earn: ["Gross"], ded: [] };
  const t = [{ name: "Made Up One", earn: { Gross: "20000" } }, { name: "", earn: { Gross: "15000" } }, {}];
  const live = PS.typedLive(t, "202610", heads);
  ok(live.length === 2 && !PS.check(live).ok, "the nameless typed row with pay stays in, and stops Use these: " + live.length);
  ok(PS.typedLive([{ name: "Made Up One", earn: { Gross: "20000" } }, {}, {}], "202610", heads).length === 1, "blank rows are not employees");
}

// the journal, through the night's own reader and builder
const PL = { "Salary": "Indirect Expenses", "TDS on Salary 192": "Duties & Taxes", "Professional Tax Payable": "Duties & Taxes", "Salary Payable": "Provisions", "PF Payable": "Duties & Taxes", "ESI Payable": "Duties & Taxes" };
const night = (sheet, extra) => { const rw = gstRows({ ym: "202610", filed: "", extraLedgers: PL, items: [{ key: "salary", item: "", ord: 0, data: sheet, deleted: false }].concat(extra || []) }); const b = booksOf(rw);
  const inp = nightInput(rw, b, { today: "20261122", bankRecs: [], inboxRecs: [], entryRecs: [], twob: [], gst: [], prior: [], jobs: {}, draftRecs: [] }); return J.journals(inp); };
const odd = (i) => { const gross = 10000 + i * 37.37 + (i % 7) * 0.01, tds = i % 5 ? 0 : Math.round(gross * 0.1 * 100) / 100, pt = i % 3 ? 200 : 0, pf = i % 4 ? 1800 : 0, esi = i % 6 ? 0 : Math.round(gross * 0.0075 * 100) / 100;
  return { name: "Made Up Person " + i + (i % 9 ? "" : " & Sons <\"'>"), code: "E" + i, date: "2026-10-31", gross: Math.round(gross * 100) / 100, tds, profTax: pt, pf, esi, net: Math.round((gross - tds - pt - pf - esi) * 100) / 100 }; };
console.log("3. the journal balances to the paisa");
{
  const rows = Array.from({ length: 250 }, (_, i) => odd(i));
  const e = night(rows).entries.find((x) => x.source === "payroll");
  const dr = e ? e.voucher.lines.reduce((s, l) => s + P(l.dr), 0) : -1, cr = e ? e.voucher.lines.reduce((s, l) => s + P(l.cr), 0) : -2;
  const want = rows.reduce((s, r) => s + P(r.gross), 0);
  ok(e && e.ready && dr === cr && dr === want, "250 employees, odd paise: Dr " + dr + " = Cr " + cr + " = the sheet's gross " + want + " (paise)");
  ok(e && /\(250 employees\)/.test(e.voucher.narration), "every employee in the one journal (" + (e && e.voucher.narration) + ")");
  const z = night([odd(1), Object.assign(odd(2), { tds: odd(2).gross - 200 - 1800, net: 0 })]).entries.find((x) => x.source === "payroll");
  ok(z && z.ready && z.voucher.lines.reduce((s, l) => s + P(l.dr), 0) === z.voucher.lines.reduce((s, l) => s + P(l.cr), 0), "an employee whose net is nil: the journal still balances");
}

// the Tally Payroll vouchers
const HEADS = { "Gross Pay": { type: "Earnings for Employees" }, "Income Tax": { type: "Deductions from Employees", stat: "Income Tax" }, "Professional Tax": { type: "Deductions from Employees", stat: "Professional Tax" },
  "PF Employee": { type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)" }, "ESI Employee": { type: "Employees' Statutory Deductions", stat: "Employee State Insurance" } };
const PLAN = { gross: "Gross Pay", tds: "Income Tax", pt: "Professional Tax", pfEmp: "PF Employee", esiEmp: "ESI Employee" };
const vouchers = (rows, emps) => TP.payrollVouchers({ id: "dc-tp-202610", idOf: (i) => TPost.voucherIdOf("202610", i, "c1"), date: "2026-10-31", label: "Oct 2026", payable: "Salary Payable", rows, plan: PLAN, employees: emps || rows.map((r) => ({ name: r.name })) });
console.log("4. Tally Payroll: every employee in exactly one part");
{
  const rows = Array.from({ length: 250 }, (_, i) => Object.assign(odd(i), { earn: {} }));
  const out = vouchers(rows);
  const names = out.vouchers.flatMap((v) => v.employees.map((e) => e.name));
  ok(out.vouchers.length === 3 && names.length === 250 && new Set(names).size === 250 && rows.every((r) => names.includes(r.name)), "250 employees in " + out.vouchers.length + " parts, each once, none dropped (" + out.problems.join("; ") + ")");
  ok(out.vouchers.every((v) => !TP.validatePayrollXml(TP.payrollVoucherXml(v)).length), "every part passes the bridge's rules");
  ok(out.vouchers.every((v) => P(v.net) === -v.employees.reduce((s, e) => s + P(e.amount), 0) && v.employees.every((e) => P(e.amount) === e.heads.reduce((s, h) => s + P(h.amount), 0))), "each part's net is its employees' to the paisa, each employee's the sum of the pay heads");
  ok(P(out.vouchers.reduce((s, v) => s + P(v.net), 0) / 100) === rows.reduce((s, r) => s + P(r.net), 0), "the parts' nets add up to the sheet's net");
  const back = out.vouchers.flatMap((v) => TPost.readVoucherXml(TP.payrollVoucherXml(v)).employees.map((e) => e.name));
  ok(back.length === 250 && back.every((nm, i) => nm === names[i]), "names with &, <, > and quotes read back from the XML exactly");
  const twice = vouchers([odd(1), Object.assign({}, odd(1), { code: "E99" }), odd(2)].map((r) => Object.assign(r, { earn: {} })), [{ name: odd(1).name }, { name: odd(2).name }]);
  ok(!twice.vouchers.length && twice.problems.some((p) => /twice/.test(p)), "the same name twice: nothing posted, said (never one of them dropped): " + twice.problems[0]);
  const zero = vouchers([odd(1), Object.assign(odd(2), { tds: odd(2).gross - 200 - 1800, net: 0, earn: {} })]);
  ok(!zero.vouchers.length && zero.problems.some((p) => /net pay/.test(p)), "a nil net: said (post this month as a journal), never dropped: " + zero.problems[0]);
  const neg = vouchers([Object.assign(odd(3), { earn: {}, gross: -500, net: -500, tds: 0, profTax: 0, pf: 0, esi: 0 })]);
  ok(!neg.vouchers.length && neg.problems.some((p) => /negative/.test(p)), "a negative arrear: said, never dropped: " + neg.problems[0]);
  const onlyDed = PS.check([{ name: "Made Up Recovery", month: "202610", gross: 0, tds: 0, profTax: 200, pf: 0, esi: 0, net: -200, earn: {}, ded: {} }]);
  ok(!onlyDed.ok && /no gross pay/.test(onlyDed.bad[0].why.join()), "an employee with only deductions: said on the sheet, never posted half");
  const nt = vouchers([odd(1), odd(2)].map((r) => Object.assign(r, { earn: {} })), [{ name: odd(1).name }]);
  ok(!nt.vouchers.length && nt.problems.some((p) => /Create the employee/.test(p)), "an employee not in Tally: nothing posted, the name said");
}

console.log("5. after a Post press: one plain sentence");
{
  const rows = Array.from({ length: 250 }, (_, i) => Object.assign(odd(i), { earn: {} }));
  const parts = vouchers(rows).vouchers;
  const res = { ok: false, why: "Part 2 of 3: not posted. Tally has no pay head “Gross Pay”.", proof: [
    { id: parts[0].id, part: 1, parts: 3, employees: 100, ok: true, state: "posted", existed: true },
    { id: parts[1].id, part: 2, parts: 3, employees: 100, ok: false, state: "failed", words: "Part 2 of 3: not posted. Tally has no pay head “Gross Pay”." }] };
  const w = TPost.accountWords(250, res);
  ok(w === "250 employees: 100 already in Tally; 150 not posted yet: Part 2 of 3: not posted. Tally has no pay head “Gross Pay”.", w);
  const all = TPost.accountWords(3, { ok: true, proof: [{ part: 1, parts: 1, employees: 3, ok: true, state: "posted", created: 1 }] });
  ok(all === "3 employees: 3 posted to Tally; none left.", all);
  const q = TPost.accountWords(120, { ok: true, proof: [{ part: 1, parts: 2, employees: 100, ok: true, state: "posted" }, { part: 2, parts: 2, employees: 20, ok: false, state: "sent" }] });
  ok(q === "120 employees: 100 posted to Tally, 20 on their way (queued for the Tally computer); none left.", q);
  const stop = TPost.accountWords(12, { ok: false, why: "Not posted: Create the employee “Made Up Person 3” in Tally (Payroll), or correct the name on the sheet." });
  ok(stop === "12 employees: none posted yet: Create the employee “Made Up Person 3” in Tally (Payroll), or correct the name on the sheet.", stop);
}

console.log("6. a month posted, then the sheet changed");
{
  const before = vouchers([odd(1), odd(2)].map((r) => Object.assign(r, { earn: {} }))).vouchers;
  const now = vouchers([odd(1), Object.assign(odd(2), { net: odd(2).net - 100, tds: odd(2).tds + 100 }), odd(3)].map((r) => Object.assign(r, { earn: {} }))).vouchers;
  const past = before.map((v) => ({ ok: true, employeesIn: TPost.readVoucherXml(TP.payrollVoucherXml(v)).employees }));
  const w = TPost.notInTallyWords(past, now, "Oct 2026");
  ok(/Made Up Person 3/.test(w) && /not in Tally/i.test(w) && /Made Up Person 2/.test(w), "who is not in Tally, and whose figures changed, said: " + w);
  ok(TPost.notInTallyWords(past, before, "Oct 2026") === "", "nothing changed: nothing said");
  const fewer = vouchers([odd(1)].map((r) => Object.assign(r, { earn: {} }))).vouchers;
  const g = TPost.goneWords(past, fewer, "Oct 2026");
  ok(/Made Up Person 2/.test(g) && /no longer on the sheet/.test(g) && !/Made Up Person 1/.test(g), "in Tally but no longer on the sheet: said: " + g);
  ok(TPost.goneWords(past, before, "Oct 2026") === "", "the same people: nothing said");
  const jw = TPost.journalAfterWords({ ent: [{ l: "Salary", a: -50000 }, { l: "Salary Payable", a: 50000 }] }, 52500, 3, "Oct 2026");
  ok(/₹2,500/.test(jw) && /not in Tally/.test(jw), "a journal posted for less than the salary kept now: the difference said: " + jw);
  ok(TPost.journalAfterWords({ ent: [{ l: "Salary", a: -50000 }, { l: "Salary Payable", a: 50000 }] }, 50000, 3, "Oct 2026") === "", "the same gross: nothing said");
}

console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
