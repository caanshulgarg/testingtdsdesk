// node tests/run_payroll_post.mjs - Tally Payroll posting (next-payroll, docs/PAYROLL.md 4.3; bridge 2.5.18's
// FinComPayrollImport), on made-up employees only:
//   1. the builder (app/src/lib/tallyPayroll.js) against the bridge's rules as JavaScript has them: the fixture byte for
//      byte, never a REMOTEID, the text cleaned, a master's name the bridge cannot take refused in plain words, the split
//      (100 employees, the request's byte cap), each pay head once an employee, the amounts' limits
//   2. the same vouchers through the bridge's OWN Go checks (bridge-go payrollimport.go: stamped as the bridge stamps,
//      in the envelope it sends, routed, pinned): every builder output accepted, every tampered copy refused, and the
//      JavaScript rules giving the same answer each time (skipped, said so, when Go is not on this computer)
//   3. Approve (app/src/lib/payrollPost.js) with the bridge, the cloud and the drafts faked: the bridge's version, the
//      second check, the claim before any posting, one voucher a Bridge.post, the proof (Tally's created count and voucher
//      id, or its refusal in plain words), release on a refusal, a split month posted part by part, nothing twice
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import * as TP from "../app/src/lib/tallyPayroll.js";
import * as TPost from "../app/src/lib/payrollPost.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const HERE = path.dirname(fileURLToPath(import.meta.url));
const NBSP = String.fromCharCode(0xa0);

// the fixture's three made-up employees (tests/fixtures/payroll_voucher.xml)
const row = (name, earn, tds, pt, pf, esi) => { const gross = Object.values(earn).reduce((s, x) => s + x, 0); return { name, month: "202610", date: "2026-10-31", earn, ded: {}, gross: Math.round(gross * 100) / 100, tds, profTax: pt, pf, esi, net: Math.round((gross - tds - pt - pf - esi) * 100) / 100 }; };
const ROWS = [row("Rohan Madeup", { Basic: 25000, HRA: 10000, "Special Allowance": 15000 }, 2500, 200, 1800, 0), row("Asha Verma", { Basic: 15000, HRA: 6000, "Special Allowance": 4000 }, 0, 200, 1800, 188),
  row("Mehta, Sunil", { Basic: 6774.19, HRA: 2709.68, "Special Allowance": 1354.84 }, 0, 0, 813, 82)];
const HEADS = { "Basic Pay": { type: "Earnings for Employees" }, "HRA": { type: "Earnings for Employees" }, "Special Allowance": { type: "Earnings for Employees" }, "Income Tax": { type: "Deductions from Employees", stat: "Income Tax" },
  "Professional Tax": { type: "Deductions from Employees", stat: "Professional Tax" }, "PF Employee 12%": { type: "Employees' Statutory Deductions", stat: "PF Account (A/c No. 1)" },
  "ESI Employee": { type: "Employees' Statutory Deductions", stat: "Employee State Insurance" }, "PF Employer": { type: "Employer's Statutory Contributions" } };
const PLAN = TP.payHeadPlan(ROWS, HEADS, { "earn:Basic": "Basic Pay" }).plan;
const EMPS = ROWS.map((r) => ({ name: r.name }));
const base = (o) => Object.assign({ id: "dc-pay-202610", date: "2026-10-31", label: "Oct 2026", payable: "Salary Payable", rows: ROWS, plan: PLAN, employees: EMPS }, o || {});
// n made-up employees with k pay heads each (an earning per head, one deduction)
function many(nEmp, k, headName = (j) => "Pay Head " + j) {
  const heads = {}, plan = {}, rows = [];
  for (let j = 0; j < k - 1; j++) { heads[headName(j)] = { type: "Earnings for Employees" }; plan["earn:E" + j] = headName(j); }
  heads["Professional Tax"] = { type: "Deductions from Employees", stat: "Professional Tax" }; plan.pt = "Professional Tax";
  for (let i = 0; i < nEmp; i++) { const earn = {}; for (let j = 0; j < k - 1; j++) earn["E" + j] = 1000 + j; rows.push(row("Made Up Person " + i, earn, 0, 200, 0, 0)); }
  return { rows, plan, heads, employees: rows.map((r) => ({ name: r.name })) };
}

console.log("1. the builder, against the bridge's rules");
const cases = [];          // for the bridge's own checks: {id, xml, want: true (accepted) | false, js: the JavaScript verdict}
const keep = (id, xml, want) => { cases.push({ id, xml, want, js: TP.validatePayrollXml(xml).length === 0 }); return xml; };
{
  const out = TP.payrollVouchers(base());
  const x = keep("dc-pay-202610", TP.payrollVoucherXml(out.vouchers[0]), true);
  ok(!out.problems.length && out.vouchers.length === 1 && x === fs.readFileSync(path.join(HERE, "fixtures", "payroll_voucher.xml"), "utf8"), "the fixture's input: byte for byte tests/fixtures/payroll_voucher.xml");
  ok(TP.validatePayrollXml(x).length === 0 && !/REMOTEID/.test(x), "accepted by the JavaScript rules; no REMOTEID");
  ok(!/REMOTEID/.test(TP.payrollVoucherXml(Object.assign({}, out.vouchers[0]), "some-remote-id")), "never a REMOTEID, even when one is handed in");
  ok(TP.validatePayrollXml(x.replace('OBJVIEW="PaySlip Voucher View">', 'OBJVIEW="PaySlip Voucher View" REMOTEID="abc">')).length === 1, "a REMOTEID refused by the rules (Create only)");
  const ids = TP.payrollVouchers(base({ idOf: (i) => TPost.voucherIdOf("202610", i, "c1") })).vouchers.map((v) => v.id);
  ok(ids.join() === "dc-tp-202610-c1-p1", "the draft id dc-tp-<yyyymm>-<n>");
  ok(/TDSDesk:dc-tp-202610-c1-p1<\/NARRATION>/.test(TP.payrollVoucherXml(TP.payrollVouchers(base({ idOf: (i) => TPost.voucherIdOf("202610", i, "c1") })).vouchers[0])), "FinCom's id in the narration");
}
// (next-payroll-xml, bridge 2.5.30) the salary payable's party line, as Tally took the voucher by XML import: one
// LEDGERENTRIES.LIST before the category, the payable named as the party, ISDEEMEDPOSITIVE No, ISPARTYLEDGER Yes, the net;
// with the ledger side Tally makes from the pay heads (earnings Dr, negative; deductions Cr, positive) it is nil to the paisa
const paise = (a) => { const m = String(a).match(/^(-?)(\d+)\.(\d{2})$/); return m ? (m[1] ? -1 : 1) * (Number(m[2]) * 100 + Number(m[3])) : NaN; };
function ledgerSide(x) {
  const party = x.match(/<LEDGERENTRIES\.LIST>\n<LEDGERNAME>([^<]*)<\/LEDGERNAME>\n<ISDEEMEDPOSITIVE>(Yes|No)<\/ISDEEMEDPOSITIVE>\n<ISPARTYLEDGER>(Yes|No)<\/ISPARTYLEDGER>\n<AMOUNT>([^<]*)<\/AMOUNT>\n<\/LEDGERENTRIES\.LIST>\n<CATEGORYENTRY\.LIST>/);
  const heads = new Map(), emps = []; let m; const he = /<PAYHEADNAME>([^<]*)<\/PAYHEADNAME>\n<ISDEEMEDPOSITIVE>(Yes|No)<\/ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>\d+<\/PAYHEADSORTORDER>\n<AMOUNT>([^<]*)<\/AMOUNT>/g;
  while ((m = he.exec(x))) { const h = heads.get(m[1]) || { dp: m[2], p: 0, signOk: true }; h.p += paise(m[3]); h.signOk = h.signOk && (m[2] === "Yes") === (paise(m[3]) < 0) && h.dp === m[2]; heads.set(m[1], h); }
  const ee = /<EMPLOYEEENTRIES\.LIST>\n<EMPLOYEENAME>[^<]*<\/EMPLOYEENAME>\n<EMPLOYEESORTORDER>\d+<\/EMPLOYEESORTORDER>\n<AMOUNT>([^<]*)<\/AMOUNT>/g;
  while ((m = ee.exec(x))) emps.push(paise(m[1]));
  return { party: party && { name: party[1], dp: party[2], isParty: party[3], p: paise(party[4]) }, heads, emps, count: (x.match(/LEDGERENTRIES\.LIST>/g) || []).length };
}
{
  const out = TP.payrollVouchers(base()), x = TP.payrollVoucherXml(out.vouchers[0]), L = ledgerSide(x);
  ok(L.party && L.count === 2 && !/ALLLEDGERENTRIES|ISCOSTCENTRE|VOUCHERNUMBER/.test(x), "one ledger line, the party's (LEDGERENTRIES.LIST), before the category; no pay head line, no ISCOSTCENTRE, no VOUCHERNUMBER");
  ok(L.party.name === "Salary Payable" && x.includes("<PARTYLEDGERNAME>Salary Payable</PARTYLEDGERNAME>") && L.party.dp === "No" && L.party.isParty === "Yes" && L.party.p === 7825571, "the party line: Salary Payable as the party names it, ISDEEMEDPOSITIVE No, ISPARTYLEDGER Yes, the net 78255.71 (Cr)");
  ok(/<PARTYLEDGERNAME>[^<]*<\/PARTYLEDGERNAME>\n<PERSISTEDVIEW>PaySlip Voucher View<\/PERSISTEDVIEW>\n<ASPAYSLIP>Yes<\/ASPAYSLIP>\n<VCHENTRYMODE>Payslip<\/VCHENTRYMODE>\n<NARRATION>/.test(x), "the header in the order Tally took (PERSISTEDVIEW, ASPAYSLIP, VCHENTRYMODE, NARRATION)");
  const hp = (h) => (L.heads.get(h) || {}).p;
  ok([...L.heads.values()].every((h) => h.signOk) && hp("Basic Pay") === -4677419 && hp("HRA") === -1870968 && hp("Special Allowance") === -2035484 && hp("Income Tax") === 250000 && hp("Professional Tax") === 40000 && hp("PF Employee 12%") === 441300 && hp("ESI Employee") === 27000,
    "the pay heads Tally makes ledger lines of: earnings negative (Dr, Yes), deductions positive (Cr, No), as the hand-typed vouchers read back");
  const dr = [...L.heads.values()].filter((h) => h.p < 0).reduce((s, h) => s - h.p, 0), cr = [...L.heads.values()].filter((h) => h.p > 0).reduce((s, h) => s + h.p, 0) + L.party.p;
  ok(dr === cr && dr === 8583871 && [...L.heads.values()].reduce((s, h) => s + h.p, 0) + L.party.p === 0 && L.party.p === -L.emps.reduce((s, e) => s + e, 0), "Dr = Cr exactly: earnings 85838.71 = deductions 7583.00 + Salary Payable 78255.71; the party line is minus the employees' sum");
  // paisa amounts that do not round evenly: still exact (every line is whole paise; nothing to round, no residue)
  let all = true;
  for (let k = 0; k < 40; k++) {
    const rows = [0, 1, 2, 3, 4].map((i) => { const b = (k * 7919 + i * 104729) % 9000000 / 100 + 1000, h = (k * 31 + i * 17) % 1000000 / 100 + 1; return row("Made Up Payee " + i, { Basic: b, HRA: h }, ((k + i) % 3) * 0.01 + ((k * i) % 500), 200, ((b * 0.12) * 100 | 0) / 100, 0); });
    const o = TP.payrollVouchers(base({ rows, employees: rows.map((r) => ({ name: r.name })), plan: TP.payHeadPlan(rows, HEADS, { "earn:Basic": "Basic Pay" }).plan }));
    if (o.problems.length) { all = false; break; }
    const y = TP.payrollVoucherXml(o.vouchers[0]), Y = ledgerSide(y);
    all = all && TP.validatePayrollXml(y).length === 0 && Y.party.p === Math.round(o.vouchers[0].net * 100) && [...Y.heads.values()].reduce((s, h) => s + h.p, 0) + Y.party.p === 0;
    if (all) keep("dc-pay-r" + k, y, true);
  }
  ok(all, "40 made-up months with odd paise: the party line the net to the paisa, Dr = Cr exactly, the bridge's rules take each");
  // the JavaScript rules refuse what the bridge refuses: the party line off by a paisa, missing, twice, another ledger
  const pl = x.slice(x.indexOf("<LEDGERENTRIES.LIST>"), x.indexOf("<CATEGORYENTRY.LIST>"));
  const bad = { "a paisa off": x.replace("<AMOUNT>78255.71</AMOUNT>", "<AMOUNT>78255.72</AMOUNT>"), "no party line": x.replace(pl, ""), "twice": x.replace(pl, pl + pl),
    "another ledger": x.replace("<LEDGERNAME>Salary Payable</LEDGERNAME>", "<LEDGERNAME>Salary Payable 2</LEDGERNAME>"), "not the party": x.replace("<ISPARTYLEDGER>Yes</ISPARTYLEDGER>", "<ISPARTYLEDGER>No</ISPARTYLEDGER>"),
    "Dr": x.replace("<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<ISPARTYLEDGER>", "<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<ISPARTYLEDGER>"), "after the employees": x.replace(pl, "").replace("</CATEGORYENTRY.LIST>\n", "</CATEGORYENTRY.LIST>\n" + pl),
    "a pay head's ledger line": x.replace(pl, pl + "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>Basic Pay</LEDGERNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<AMOUNT>-46774.19</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n"),
    "2.5.26's shape": x.replace(pl, "").replace("<PERSISTEDVIEW>PaySlip Voucher View</PERSISTEDVIEW>\n<ASPAYSLIP>Yes</ASPAYSLIP>\n<VCHENTRYMODE>Payslip</VCHENTRYMODE>\n", "").replace(/(<\/NARRATION>\n)/, "$1<PERSISTEDVIEW>PaySlip Voucher View</PERSISTEDVIEW>\n<VCHENTRYMODE>Payslip</VCHENTRYMODE>\n<ASPAYSLIP>Yes</ASPAYSLIP>\n<ISCOSTCENTRE>No</ISCOSTCENTRE>\n") };
  for (const [w, y] of Object.entries(bad)) { ok(y !== x && TP.validatePayrollXml(y).length === 1, "the party line: " + w + ": refused"); keep("bad-party-" + w, y, false); }
}
{
  // free text cleaned: no-break and other odd spaces, control characters, line breaks; capped
  ok(TP.cleanText("  Salary" + NBSP + "for Oct\t2026\u0007‎  ", 200) === "Salary for Oct 2026", "free text: odd spaces to spaces, control and format characters dropped, trimmed");
  ok(TP.cleanText("a".repeat(2500), TP.MAX_NARRATION).length === TP.MAX_NARRATION, "free text capped at the bridge's length");
  const v = TP.payrollVouchers(base({ label: "Oct" + NBSP + "2026\u0001", category: "Primary" + NBSP + "Cost Category" })).vouchers[0];
  const x = keep("nbsp-label", TP.payrollVoucherXml(v), true);
  ok(!x.includes(NBSP) && /<CATEGORY>Primary Cost Category<\/CATEGORY>/.test(x) && /Salary for Oct 2026 as per/.test(x), "a no-break space in the month's words and the category: sent as a plain space");
  const long = TP.payrollVouchers(base({ label: "x".repeat(3000) })).vouchers[0], lx = keep("long-narration", TP.payrollVoucherXml(long), true);
  ok(Array.from(lx.match(/<NARRATION>([^<]*)</)[1]).length <= TP.MAX_NARRATION && /TDSDesk:dc-pay-202610<\/NARRATION>/.test(lx), "a narration too long: cut to " + TP.MAX_NARRATION + " characters, FinCom's id kept");
}
{
  // a master's name is never changed (Tally finds it by name): one the bridge cannot take is refused, plainly
  const bad = (name, emps) => TP.payrollVouchers(base({ rows: [Object.assign({}, ROWS[0], { name })], employees: emps || [{ name }] }));
  let r = bad("Rohan" + NBSP + "Madeup");
  ok(!r.vouchers.length && /The employee “Rohan Madeup” in Tally has a character FinCom can’t send \(a no-break space\)\. Rename it in Tally/.test(r.problems[0]), "an employee named in Tally with a no-break space: refused, said plainly (rename it in Tally)");
  r = bad("Rohan\u0007Madeup");
  ok(!r.vouchers.length && /a control character/.test(r.problems[0]), "a control character in an employee's name: refused");
  r = bad("R".repeat(201));
  ok(!r.vouchers.length && /longer than 200 characters\. Shorten it in Tally/.test(r.problems[0]), "a name of 201 characters: refused (shorten it in Tally)");
  r = TP.payrollVouchers(base({ payable: "Salary" + NBSP + "Payable" }));
  ok(!r.vouchers.length && /The salary payable ledger “Salary Payable” in Tally has a character/.test(r.problems[0]), "the payable ledger with a no-break space: refused");
  r = TP.payrollVouchers(base({ type: "Pay\troll" }));
  ok(!r.vouchers.length && /voucher type/.test(r.problems[0]), "a voucher type with a tab: refused");
  ok(TP.companyProblem("ZZ Made Up" + NBSP + "Co") !== "" && TP.companyProblem("ZZ Made Up & Co") === "", "the Tally company's name checked as the pin checks the envelope");
  const u = TP.payrollVouchers(base({ rows: [Object.assign({}, ROWS[0], { name: "रवि कुमार" }), Object.assign({}, ROWS[1], { name: "Asha & Sons' “Verma”" })], employees: [{ name: "रवि कुमार" }, { name: "Asha & Sons' “Verma”" }] }));
  ok(u.vouchers.length === 1 && /<EMPLOYEENAME>Asha &amp; Sons&apos; “Verma”<\/EMPLOYEENAME>/.test(keep("unicode", TP.payrollVoucherXml(u.vouchers[0]), true)), "names in Devanagari and with & ' “ ”: matched and escaped, accepted");
}
{
  // the amounts and the pay heads, as the pin has them
  const r0 = Object.assign({}, ROWS[0]);
  let r = TP.payrollVouchers(base({ rows: [Object.assign({}, r0, { net: 0, tds: r0.gross - 2000, profTax: 200, pf: 1800 })] }));
  ok(!r.vouchers.length && /net pay is 0\.00; Tally Payroll needs it above zero/.test(r.problems.join(" ")), "an employee's net of zero: refused (the bridge takes only a net above zero)");
  r = TP.payrollVouchers(base({ rows: [Object.assign({}, r0, { earn: { Basic: 25000, HRA: 10000, "Special Allowance": -100 } })] }));
  ok(!r.vouchers.length && /Special Allowance is negative/.test(r.problems.join(" ")), "a negative earning: refused (book a recovery as a deduction)");
  r = TP.payrollVouchers(base({ plan: Object.assign({}, PLAN, { pt: "HRA" }) }));
  ok(!r.vouchers.length && /the pay head “HRA” is picked for an earning and a deduction/.test(r.problems.join(" ")), "one pay head for an earning and a deduction: refused (a pay head once an employee)");
  const m2 = TP.payrollVouchers(base({ plan: Object.assign({}, PLAN, { "earn:HRA": "Basic Pay" }) }));
  ok(m2.vouchers.length === 1 && m2.vouchers[0].employees[0].heads.filter((h) => h.head === "Basic Pay").length === 1 && m2.vouchers[0].employees[0].heads[0].amount === -35000, "two sheet heads to one pay head: added together, the pay head once");
  r = TP.payrollVouchers(base({ rows: [ROWS[0], Object.assign({}, ROWS[1], { name: "ROHAN  MADEUP" })], employees: [{ name: "Rohan Madeup" }, { name: "ROHAN  MADEUP" }] }));
  ok(!r.vouchers.length && /on the sheet twice/.test(r.problems.join(" ")), "the same employee twice (case and spacing aside): refused");
  const big = many(1, 52);
  r = TP.payrollVouchers(base(Object.assign({}, big)));
  ok(!r.vouchers.length && /has 52 pay heads; one voucher takes at most 50/.test(r.problems.join(" ")), "52 pay heads on an employee: refused (at most 50)");
  r = TP.payrollVouchers(base({ rows: [Object.assign({}, r0, { earn: { Basic: 2e10 }, gross: 2e10, net: 2e10 - 4500 })] }));
  ok(!r.vouchers.length && /too large/.test(r.problems.join(" ")), "an amount past 10 digits of rupees: refused");
  r = TP.payrollVouchers(base({ employees: [{ name: "Rohan Madeup" }, { name: "Asha Verma" }, { name: "Mehta, Sunil", gone: true }] }));
  ok(!r.vouchers.length && r.problems.some((p) => /Create the employee “Mehta, Sunil” in Tally/.test(p)), "an employee deleted in Tally counts as missing");
}
{
  // the split: one voucher a request, at most 100 employees and the byte cap
  const m = many(230, 3);
  let r = TP.payrollVouchers(base(Object.assign({ idOf: (i) => TPost.voucherIdOf("202610", i, "c1") }, m)));
  ok(r.vouchers.length === 3 && r.vouchers.map((v) => v.employees.length).join() === "100,100,30" && r.vouchers[2].id === "dc-tp-202610-c1-p3" && /part 3 of 3/.test(r.vouchers[2].narration), "230 employees: 3 vouchers of 100, 100 and 30, each its own id and part");
  r.vouchers.forEach((v) => keep(v.id + "-of-230", TP.payrollVoucherXml(v), true));
  const full = many(100, 50);
  r = TP.payrollVouchers(base(full));
  ok(r.vouchers.length === 1 && TP.byteLen(keep("100x50", TP.payrollVoucherXml(r.vouchers[0]), true)) < TP.MAX_VOUCHER_BYTES, "100 employees of 50 pay heads: one voucher, within the cap");
  const fat = many(100, 50, (j) => "p".repeat(150) + j);
  r = TP.payrollVouchers(base(Object.assign({ idOf: (i) => "dc-tp-202610-" + (i + 1) }, fat)));
  ok(r.vouchers.length === 2 && r.vouchers.every((v) => TP.byteLen(TP.payrollVoucherXml(v)) <= TP.MAX_VOUCHER_BYTES), "100 employees with long pay-head names (over 1 MiB in one): split into 2 vouchers under the cap");
  r.vouchers.forEach((v) => keep(v.id + "-fat", TP.payrollVoucherXml(v), true));
  // past the rules (made by hand, never by the builder): refused by the JavaScript rules, and by the bridge in section 2
  const one = TP.payrollVouchers(base(many(101, 2))).vouchers;
  const v101 = Object.assign({}, one[0], { employees: one[0].employees.concat(one[1].employees), net: one[0].net + one[1].net });
  const x = TP.payrollVoucherXml(TP.payrollVouchers(base()).vouchers[0]);
  const emp = x.slice(x.indexOf("<EMPLOYEEENTRIES.LIST>"), x.indexOf("</EMPLOYEEENTRIES.LIST>") + 24);
  const t = [["101 employees", TP.payrollVoucherXml(v101)], ["a REMOTEID", x.replace('View">', 'View" REMOTEID="r1">')], ["a no-break space in a name", x.replace("Rohan Madeup", "Rohan" + NBSP + "Madeup")],
    ["a control character", x.replace("Asha Verma", "Asha\u0001Verma")], ["a tab in the narration", x.replace("Salary for", "Salary\tfor")], ["an 11-digit amount", x.replace("<AMOUNT>-45500.00</AMOUNT>", "<AMOUNT>-10000000000.00</AMOUNT>")],
    ["one decimal", x.replace("<AMOUNT>200.00</AMOUNT>", "<AMOUNT>200.0</AMOUNT>")], ["the same pay head twice (case)", x.replace("<PAYHEADNAME>HRA</PAYHEADNAME>", "<PAYHEADNAME>basic pay</PAYHEADNAME>")],
    ["the same employee twice (case)", x.replace(emp, emp + emp.replace("Rohan Madeup", "ROHAN MADEUP"))], ["a narration of 2,001 characters", x.replace(/<NARRATION>[^<]*</, "<NARRATION>" + "n".repeat(2001) + "<")],
    ["a name of 201 characters", x.replace("Asha Verma", "A".repeat(201))], ["an Alter", x.replace('ACTION="Create"', 'ACTION="Alter"')], ["two vouchers", x + x]];
  t.forEach(([w, y]) => { keep("bad: " + w, y, false); ok(TP.validatePayrollXml(y).length === 1, "refused by the JavaScript rules: " + w); });
  const k51 = many(1, 51);
  const v51 = TP.payrollVouchers(base(Object.assign({}, k51, { rows: k51.rows.map((r) => Object.assign({}, r)) })));
  ok(!v51.vouchers.length, "51 pay heads: the builder refuses it");
  const raw51 = TP.payrollVoucherXml({ id: "k51", type: "Payroll", date: "2026-10-31", payable: "Salary Payable", narration: "x",
    employees: [{ name: "Made Up", amount: -(51 * 100), heads: Array.from({ length: 51 }, (_, j) => ({ head: "H" + j, earn: true, amount: -100 })) }], net: 51 * 100 });
  keep("bad: 51 pay heads", raw51, false);
  ok(TP.validatePayrollXml(raw51).length === 1, "refused by the JavaScript rules: 51 pay heads on one employee");
}

console.log("2. the same vouchers through the bridge's own Go checks (bridge-go payrollimport.go)");
{
  const go = spawnSync("go", ["version"], { encoding: "utf8" });
  if (go.status !== 0) console.log("  (skipped: Go is not on this computer; the JavaScript rules above stand in)");
  else {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "payroll-go-"));
    try {
      fs.writeFileSync(path.join(dir, "cases.json"), JSON.stringify(cases.map((c) => ({ id: c.id, xml: c.xml }))));
      const src = `package main

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"testing"
)

// written by tests/run_payroll_post.mjs (an overlay; never in the tree): the app's payroll vouchers as the bridge takes
// them: stamped (stampFinComID), in the one-voucher envelope of the posting job (importReq.envelope), routed and pinned
func TestAppPayrollCases(t *testing.T) {
	dir := os.Getenv("FINCOM_PAYROLL_CASES")
	b, err := os.ReadFile(filepath.Join(dir, "cases.json"))
	if err != nil {
		t.Fatal(err)
	}
	var cs []struct{ ID, XML string }
	if err := json.Unmarshal(b, &cs); err != nil {
		t.Fatal(err)
	}
	var out []M
	for _, c := range cs {
		x, _ := stampFinComID(c.XML, c.ID)
		env := importReq{kind: "voucher", report: "Vouchers", items: []M{{"id": c.ID, "xml": x}}}.envelope("ZZ Made Up Traders")
		err := checkAllowed(env)
		var pin *pinRefusedError
		why := ""
		if err != nil {
			why = err.Error()
		}
		out = append(out, M{"id": c.ID, "routed": tallyRequestID(env), "shape": payrollVoucherShape(x), "allowed": err == nil, "pin": errors.As(err, &pin), "why": why, "bytes": len(env), "payroll": isPayrollItem(M{"xml": x}), "bank": isBankItem(M{"xml": x})})
	}
	j, _ := json.Marshal(out)
	if err := os.WriteFile(filepath.Join(dir, "results.json"), j, 0o644); err != nil {
		t.Fatal(err)
	}
}
`;
      const goFile = path.join(dir, "zz_app_payroll_test.go"), bridge = path.join(HERE, "..", "bridge-go");
      fs.writeFileSync(goFile, src);
      fs.writeFileSync(path.join(dir, "overlay.json"), JSON.stringify({ Replace: { [path.join(path.resolve(bridge), "zz_app_payroll_test.go")]: goFile } }));
      const r = spawnSync("go", ["test", "-count=1", "-run", "^TestAppPayrollCases$", "-overlay", path.join(dir, "overlay.json"), "."], { cwd: bridge, encoding: "utf8", env: Object.assign({}, process.env, { FINCOM_PAYROLL_CASES: dir }), timeout: 600000 });
      ok(r.status === 0, "go test ran (bridge-go, the overlay only)" + (r.status === 0 ? "" : ": " + (r.stdout + r.stderr).slice(-600)));
      const res = r.status === 0 ? JSON.parse(fs.readFileSync(path.join(dir, "results.json"), "utf8")) : [];
      const by = new Map(res.map((x) => [x.id, x]));
      cases.forEach((c) => {
        const g = by.get(c.id) || {};
        if (c.want) ok(g.allowed === true && g.routed === "FinComPayrollImport" && g.shape === "" && g.payroll && !g.bank && c.js, "the bridge accepts " + c.id + " (routed FinComPayrollImport, posted alone; " + g.bytes + " bytes); the JavaScript rules agree");
        else ok(g.allowed === false && g.routed === "FinComPayrollImport" && !c.js, "the bridge refuses " + c.id.replace(/^bad: /, "") + (g.pin ? " (its payroll pin)" : "") + "; the JavaScript rules agree");
      });
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  }
}

console.log("3. Approve: the second check, the claim, one voucher a posting, the proof");
const E = (o) => Object.assign({ id: "n1", client_id: "c1", source: "payroll", dedupe: "payroll:202610", state: "ready",
  voucher: { type: "Journal", kind: "payroll", period: "202610", date: "20261031", party: "Salary Payable", lines: [{ ledger: "Salary", dr: 85838.71 }, { ledger: "TDS on Salary 192", cr: 2500 }, { ledger: "Professional Tax Payable", cr: 400 }, { ledger: "PF Payable", cr: 4413 }, { ledger: "ESI Payable", cr: 270 }, { ledger: "Salary Payable", cr: 78255.71 }] } }, o || {});
function world(o = {}) {
  const log = [], drafts = {}, posts = [];
  const A = {
    postGate: () => (o.gate || { ok: true }), postCompany: () => "ZZ Made Up Traders", me: () => "Made-up Person", plainWhy: (m) => String(m || "").replace(/^Failed:\s*/, ""),
    tallyIdOf: (x) => String(x.vchId || ""), clientLedgers: async () => [{ name: "Salary Payable" }, { name: "Salary" }],
    Drafts: { get: (cid, id) => drafts[id] || null, load: async () => Object.values(drafts), save: async (cid, d, what) => { drafts[d.id] = JSON.parse(JSON.stringify(d)); log.push("save " + d.id + ": " + what); return true; } },
  };
  const answer = o.answer || ((v) => ({ id: v.id, ok: true, created: 1, vchId: String(100 + posts.length), word: "In Tally" }));
  const g = { tallyVia: () => o.via || "bridge", Bridge: { st: { version: o.version == null ? "2.5.30" : o.version }, post: async (pl) => { posts.push(pl); log.push("post " + pl.vouchers.map((v) => v.id).join(",")); return { ok: true, results: [answer(pl.vouchers[0], posts.length)] }; } },
    TCloud: { on: () => true, has: () => o.via === "cloud", postThrough: () => (o.through === undefined ? { version: "2.5.30", computer: "MADEUP-PC" } : o.through) }, Cloud: { api: async (path) => (/^night_entries/.test(String(path)) ? [JSON.parse(JSON.stringify(o.entry || E()))] : o.jobs || []) } };
  const rpc = async (fn, a) => { log.push(fn); if (fn === "entry_claim" && o.claim) return o.claim; return { ok: true, a }; };
  const env = { g, A, rpc, co: Object.assign({ id: "c1", payrollMethod: { value: "tally" }, payHeadPlan: { "earn:Basic": "Basic Pay" } }, o.co || {}),
    recheck: async () => o.recheck || "", books: { salary: o.rows || ROWS }, pay: { employees: o.emps || EMPS, heads: o.heads || HEADS }, seen: o.seen };
  return { log, drafts, posts, env, A, g };
}
const xmlOk = (pl) => pl.vouchers.length === 1 && TP.validatePayrollXml(pl.vouchers[0].xml).length === 0 && !/REMOTEID/.test(pl.vouchers[0].xml);
{
  let w = world(), r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.log.filter((l) => !/^save/.test(l)).join(" > ") === "entry_claim > post dc-tp-202610-c1-p1 > entry_approved", "claimed first, then one posting of one voucher, then approved: " + w.log.filter((l) => !/^save/.test(l)).join(" > "));
  ok(w.posts.length === 1 && xmlOk(w.posts[0]) && w.posts[0].masters.length === 0 && w.posts[0].company === "ZZ Made Up Traders", "the posting: one payroll voucher of the bridge's shape, no master, the client's posting company");
  ok(r.words === "Tally created 1 payroll voucher (voucher id 101).", "the proof: Tally's answer, in plain words: " + r.words);
  const d = w.drafts["dc-tp-202610-c1-p1"];
  ok(d && d.dedupe === "payroll:202610" && d.night_entry === "n1" && d.results["dc-tp-202610-c1-p1"].ok && d.results["dc-tp-202610-c1-p1"].created === 1 && d.state === "posted", "the draft kept with the books: dc-tp-202610-c1-p1, the night's dedupe, Tally's created count");
  const again = await TPost.approveTallyPayroll(E(), w.env);
  ok(w.posts.length === 1, "Approve again (the claim refused by the cloud, or not): a voucher in Tally is never sent twice");
  ok(again.ok && /Tally created 1/.test(again.words), "  and the proof still says what Tally answered");
}
{
  let w = world({ version: "2.5.17" }), r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && r.install && r.why === "Install FinCom Bridge 2.5.30 from the Tally page, then press Post again." && !w.log.length, "a bridge older than 2.5.18: “Install FinCom Bridge 2.5.30 from the Tally page, then press Post again”; nothing claimed or sent");
  // (next-payroll-xml) 2.5.18 to 2.5.29 refuse the voucher with the salary payable's party line: never sent to one
  for (const old of ["2.5.18", "2.5.27", "2.5.29"]) {
    w = world({ version: old }); r = await TPost.approveTallyPayroll(E(), w.env);
    ok(!r.ok && r.install && r.why === "Install FinCom Bridge 2.5.30 from the Tally page, then press Post again." && !w.log.length && !w.posts.length, "a " + old + " bridge (it would refuse the party line): “Install FinCom Bridge 2.5.30 from the Tally page, then press Post again”; nothing claimed or sent");
  }
  ok(/refused this payroll voucher; nothing was sent to Tally\. If that bridge is older than 2\.5\.30: Install FinCom Bridge 2\.5\.30 from the Tally page, then press Post again\./.test(TPost.plainPayrollWhy("Failed: FinCom Bridge refused FinComPayrollImport: the payroll posting is not one payroll voucher")), "a bridge's refusal of the shape, the bridge not known: nothing sent; install 2.5.30 if it is older");
  w = world({ version: "" }); r = await TPost.approveTallyPayroll(E(), w.env);
  // next-fix-payroll-flow: a bridge FinCom has not heard from is never called old (no "install"); nothing is sent until known
  ok(!r.ok && !r.install && r.unknown && /^Checking which computer will post/.test(r.why) && !w.posts.length, "a bridge whose version FinCom can't tell: not called old, “Checking which computer will post…”, nothing sent");
  w = world({ via: "cloud", through: { version: "2.5.16", computer: "MADEUP-PC" } }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && r.install && r.where === "MADEUP-PC" && !w.posts.length, "through the cloud's queue: the bridge it goes to is asked (2.5.16 there: install)");
  w = world({ via: "cloud" }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.posts.length === 1, "through the cloud's queue to a 2.5.30 bridge: posted");
  ok(TPost.bridgeOk("2.5.30") && TPost.bridgeOk("2.6.0") && TPost.bridgeOk("2.10.1") && !TPost.bridgeOk("2.5.9") && !TPost.bridgeOk("2.5.17") && !TPost.bridgeOk("2.5.29") && !TPost.bridgeOk("2.5.3"), "versions compared by number (2.10 after 2.5)");
  w = world({ gate: { ok: false, why: "Tally is not connected for ZZ Made Up Traders." } }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /not connected/.test(r.why) && !w.log.length, "Tally not connected: said, nothing claimed");
}
{
  let w = world({ recheck: TPost.CHANGED }), r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && r.why === TPost.CHANGED && !w.log.length, "the second check (the night's entry not what the books make now): nothing claimed or sent");
  w = world({ emps: [{ name: "Rohan Madeup" }, { name: "Asha Verma" }] }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /Create the employee “Mehta, Sunil” in Tally/.test(r.why) && !w.log.length, "an employee Tally does not have: named in plain words, nothing sent: " + r.why);
  const h = Object.assign({}, HEADS); delete h["ESI Employee"];
  w = world({ heads: h }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /Pick the Tally pay head for ESI \(employee\)/.test(r.why) && !w.log.length, "a pay head Tally does not have: asked for, nothing sent: " + r.why);
  const p = TPost.prepare({ co: { id: "c1", payHeadPlan: {} }, ym: "202610", rows: ROWS, pay: { employees: [{ name: "Rohan Madeup" }], heads: h }, ledgers: ["Salary"] });
  ok(p.problems.some((x) => /Create the employee “Asha Verma”/.test(x)) && p.problems.some((x) => /Create the employee “Mehta, Sunil”/.test(x)) && p.problems.some((x) => /no salary payable ledger/.test(x)) && p.missing.includes("esiEmp"),
    "the page's list: every missing employee, the payable ledger, the pay heads to pick");
  const p0 = TPost.prepare({ co: { id: "c1" }, ym: "202610", rows: ROWS, pay: {}, ledgers: [] });
  ok(p0.problems.length === 1 && /has not read this company’s payroll from Tally yet/.test(p0.problems[0]), "no payroll read from Tally yet: said once, not every employee as missing");
  w = world({ seen: ["something else"] }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /not the sheet shown here/.test(r.why) && !w.log.length, "the vouchers shown on the page differ from the books': nothing sent");
  const e2 = E(); e2.voucher = Object.assign({}, e2.voucher, { lines: e2.voucher.lines.map((l) => (l.ledger === "Salary Payable" ? { ledger: l.ledger, cr: 78000 } : l)) });
  w = world(); r = await TPost.approveTallyPayroll(e2, w.env);
  ok(!r.ok && r.changed === true && /^Not posted: FinCom’s copy of Oct 2026 was made from an earlier salary sheet \(net ₹78,000 in FinCom’s copy, ₹78,255.71 on the sheet kept now\)\. Nothing was sent to Tally\.$/.test(r.why) && !w.log.length, "a net that is not the night's entry's: changed, what differs said, nothing sent: " + r.why);
  w = world({ claim: { ok: false, why: "On its way to Tally: wait for it to finish." } }); r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /On its way/.test(r.why) && !w.posts.length, "the claim refused (someone else is posting it): nothing sent");
  // (review 4) the race: made again between the second check and the claim (the running month's update after a save):
  // the entry read again after the claim, not what was checked: released, nothing posted, said
  w = world(); w.env.entryOf = async (id) => ({ id, voucher: Object.assign({}, E().voucher, { lines: E().voucher.lines.map((l) => (l.ledger === "Salary" ? { ledger: "Salary", dr: 86838.71 } : l)) }) });
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && r.why === "Updated to the salary kept now; check and approve." && w.log.join(" > ") === "entry_claim > entry_release" && !w.posts.length, "made again after the second check: claimed, read again, released, nothing posted: " + w.log.join(" > ") + " (" + r.why + ")");
  w = world(); w.env.entryOf = async (id) => ({ id, voucher: JSON.parse(JSON.stringify(E().voucher)) });
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.posts.length === 1 && !w.log.includes("entry_release"), "read again after the claim, as checked: posted");
  // (review 5) claimed, then the read again gives back no row (an empty list, null, an empty body): not read, so released,
  // nothing posted, said
  for (const [what, rows] of [["an empty list", []], ["null", null], ["an empty body", [{}]]]) {
    w = world(); w.g.Cloud.api = async (path) => (/^night_entries/.test(String(path)) ? rows : []);
    r = await TPost.approveTallyPayroll(E(), w.env);
    ok(!r.ok && r.why === "FinCom could not read this entry again. Try Approve again in a moment." && w.log.join(" > ") === "entry_claim > entry_release" && !w.posts.length, "claimed, then the read again gave back " + what + ": released, nothing posted: " + w.log.join(" > ") + " (" + r.why + ")");
  }
  w = world(); w.env.entryOf = async () => null; r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /could not read this entry again/.test(r.why) && w.log.join(" > ") === "entry_claim > entry_release" && !w.posts.length, "claimed, then the entry read as nothing: released, nothing posted");
}
{
  let w = world({ answer: (v) => ({ id: v.id, ok: false, message: "Failed: Employee 'Mehta, Sunil' does not exist!" }) }), r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && r.why === "Tally has no employee “Mehta, Sunil”. Create it in Tally (Payroll › Employee), then Approve again." && w.log.includes("entry_release") && !w.log.includes("entry_approved"), "Tally's refusal in plain words; the entry released to try again: " + r.why);
  ok(w.drafts["dc-tp-202610-c1-p1"].state === "failed" && /does not exist/.test(w.drafts["dc-tp-202610-c1-p1"].results["dc-tp-202610-c1-p1"].said), "  the draft keeps Tally's own words too");
  w = world({ answer: (v) => ({ id: v.id, ok: false, message: "The request FinComPayrollImport is not on the bridge's allow-list of requests to Tally (the payroll posting is not one payroll voucher exactly as FinCom builds it); nothing was sent to Tally" }) });
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /built in FinCom’s older shape; nothing was sent to Tally\. FinCom builds it again in the shape Tally takes: press Post again\./.test(r.why) && !/Install/.test(r.why), "the bridge's pin refusing it, the posting bridge 2.5.30 (an older-shape voucher): FinCom builds it again, Post again: " + r.why);
  // (next-payroll-xml, review) the bridge's own shape refusal never reached Tally: the id is freed (no retire route), and
  // the next press sends the part again under the same id; an older bridge that picked the job from the cloud the same
  {
    const PIN = "FinCom Bridge refused to send this (it is not a request FinCom builds): the payroll posting is not one payroll voucher exactly as FinCom builds it; nothing was sent to Tally";
    let ans = (v) => ({ id: v.id, ok: false, refused: true, state: "failed", message: PIN });
    const wc = world({ via: "cloud", through: { version: "2.5.30", computer: "MADEUP-PC", id: "b-made-up" }, answer: (v) => ans(v) });
    let rc = await TPost.approveTallyPayroll(E(), wc.env);
    const dc = wc.drafts["dc-tp-202610-c1-p1"], rr = dc.results["dc-tp-202610-c1-p1"];
    ok(!rc.ok && dc.sent.answered === "refused" && dc.sent.free === true && !rr.idHeld && rr.bridgeRefused === true && wc.posts.length === 1, "an older bridge took the job from the cloud and refused it at its shape check: the id freed, never held for the retire route");
    ok(!/Update now|retire/i.test(String(rc.why || "") + String(rc.words || "")), "  no “Update now” and no retire: " + (rc.why || rc.words));
    ans = (v) => ({ id: v.id, ok: true, created: 1, vchId: "777", word: "In Tally" });
    rc = await TPost.approveTallyPayroll(E(), wc.env);
    ok(rc.ok && wc.posts.length === 2 && wc.posts[1].vouchers[0].id === "dc-tp-202610-c1-p1" && /<ISPARTYLEDGER>Yes<\/ISPARTYLEDGER>/.test(wc.posts[1].vouchers[0].xml), "  after 2.5.30 is installed, Post again: the same part, same id, the new shape, posted (no retire)");
    // the words by what FinCom knows of the posting bridge
    ok(TPost.shapeRefusalWords({ version: "2.5.29" }).startsWith("Install FinCom Bridge 2.5.30 from the Tally page, then press Post again. The posting computer’s FinCom Bridge (2.5.29) is older"), "an older bridge known: install 2.5.30");
    ok(/older shape.*press Post again/.test(TPost.shapeRefusalWords({ version: "2.5.30" })) && !/Install/.test(TPost.shapeRefusalWords({ version: "2.5.30" })), "a 2.5.30 bridge refused an older-shape voucher: FinCom builds it again, Post again");
    ok(/If that bridge is older than 2\.5\.30: Install FinCom Bridge 2\.5\.30/.test(TPost.shapeRefusalWords({})), "the bridge not known: both said");
    // never freed when Tally may have seen it
    const B = { id: "x", ok: false, refused: true, message: PIN };
    ok(TPost.bridgeShapeRefusal(B) && TPost.bridgeShapeRefusal({ id: "x", ok: false, notSent: true, message: "Tally did not answer: " + PIN }), "the bridge's own refusal (cloud job or this computer): free");
    const notFree = { "Tally's reply in it": Object.assign({}, B, { message: "Tally's reply: created 0 of 1, exceptions 1: " + PIN }), "a created count": Object.assign({}, B, { created: 1 }), "exceptions counted": Object.assign({}, B, { exceptions: 1 }),
      "Tally's voucher id": Object.assign({}, B, { vchId: "12" }), "held": Object.assign({}, B, { held: true }), "sent before": Object.assign({}, B, { alreadySent: true }), "unanswered": Object.assign({}, B, { notAnswered: true }),
      "refusedByTally": Object.assign({}, B, { refusedByTally: true }), "accepted": Object.assign({}, B, { accepted: true }), "needs review": Object.assign({}, B, { needsReview: true }), "ok": Object.assign({}, B, { ok: true }),
      "another refusal": Object.assign({}, B, { message: "FinCom Bridge refused to send this (it is not a request FinCom builds): the posting holds something other than vouchers; nothing was sent to Tally" }),
      "not said nothing was sent": Object.assign({}, B, { message: PIN.replace("; nothing was sent to Tally", "") }), "Tally's plain refusal": { id: "x", ok: false, message: "Tally's reply: created 0 of 1, exceptions 1" } };
    for (const [w0, y] of Object.entries(notFree)) ok(!TPost.bridgeShapeRefusal(y), "  not the bridge's own shape refusal (" + w0 + "): never freed");
  }
  w = world({ answer: (v) => ({ id: v.id, ok: false, held: true, message: "Waiting for ZZ Made Up Traders to be opened in Tally on MADEUP-PC: it stays queued and posts by itself.", job: "j1" }) });
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && /queued for the Tally computer/.test(r.words) && w.log.includes("entry_approved"), "queued in the cloud for the Tally computer: approved as a journal is (it posts by itself)");
  w.env.jobs = undefined; w.g.Cloud.api = async () => [{ id: "j1", status: "waiting" }];
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && /On its way to Tally/.test(r.why) && w.posts.length === 1, "Approve again while it is queued: on its way, not sent again");
}
{
  // a month of 150 employees: 2 vouchers, each its own posting; the second refused, then approved again: only it is sent
  const m = many(150, 2);
  const gross = m.rows.reduce((s, x) => s + x.gross, 0), net = m.rows.reduce((s, x) => s + x.net, 0);
  const e = E({ voucher: { type: "Journal", period: "202610", date: "20261031", party: "Salary Payable", lines: [{ ledger: "Salary", dr: gross }, { ledger: "Professional Tax Payable", cr: 150 * 200 }, { ledger: "Salary Payable", cr: net }] } });
  let first = true;
  const w = world({ entry: e, rows: m.rows, emps: m.employees, heads: m.heads, co: { payHeadPlan: m.plan }, answer: (v, k) => (v.id.endsWith("-p2") && first ? { id: v.id, ok: false, message: "Voucher type 'Payroll' does not exist" } : { id: v.id, ok: true, created: 1, vchId: "2" + k }) });
  let r = await TPost.approveTallyPayroll(e, w.env);
  ok(!r.ok && w.posts.length === 2 && w.posts.every(xmlOk) && w.posts.map((p) => p.vouchers[0].id).join() === "dc-tp-202610-c1-p1,dc-tp-202610-c1-p2", "150 employees: two postings of one voucher each (dc-tp-202610-c1-p1, -2)");
  ok(r.proof.length === 2 && /^Part 1 of 2: Tally created 1/.test(r.proof[0].words) && /^Part 2 of 2: not posted\. Tally has no voucher type “Payroll”/.test(r.proof[1].words) && w.log.includes("entry_release"), "the proof part by part; part 2's refusal in plain words; released");
  first = false;
  {
    // a plain refusal (the bridge's refusedByTally: Tally made nothing, said errors) frees the id: the part goes again under it
    let once = true;
    const w0 = world({ entry: e, rows: m.rows, emps: m.employees, heads: m.heads, co: { payHeadPlan: m.plan }, answer: (v, k) => (v.id.endsWith("-p2") && once ? { id: v.id, ok: false, refusedByTally: true, accepted: false, message: "Voucher type 'Payroll' does not exist" } : { id: v.id, ok: true, created: 1, vchId: "3" + k }) });
    await TPost.approveTallyPayroll(e, w0.env); once = false;
    const r0 = await TPost.approveTallyPayroll(e, w0.env);
    ok(r0.ok && w0.posts.length === 3 && w0.posts[2].vouchers[0].id === "dc-tp-202610-c1-p2" && w0.drafts["dc-tp-202610-c1-p2"].sent.free === undefined, "a plain refusal (refusedByTally): approved again, part 2 goes again under its own id: " + (r0.words || r0.why));
  }
  {
    // bridge 2.5.34 (re-review F2): the bridge held part 2 back (a number no read of Tally gives): never sent, so its id is
    // free; said plainly ("not sent ... set the next number in Tally, then Approve again"), never the retire or day-read route
    let once = true;
    const NW = "Tally numbers Payroll by hand; FinCom could not work out the next number: Tally's Payroll numbers this year go 1–11 and then 132313; FinCom does not guess the next number: set the next number in Tally";
    const w1 = world({ entry: e, rows: m.rows, emps: m.employees, heads: m.heads, co: { payHeadPlan: m.plan }, answer: (v, k) => (v.id.endsWith("-p2") && once
      ? { id: v.id, ok: false, notSent: true, numberWhy: NW, numberMethod: "Manual", message: NW + " FinCom did not send it to Tally, so Tally holds no copy of it." } : { id: v.id, ok: true, created: 1, vchId: "4" + k }) });
    const r1 = await TPost.approveTallyPayroll(e, w1.env); once = false;
    const p2 = w1.drafts["dc-tp-202610-c1-p2"], words = r1.proof && r1.proof[1] ? r1.proof[1].words : "";
    ok(!r1.ok && p2.sent.free === true && /Part 2 of 2: not posted\. Not sent to Tally: /.test(words) && /Set the next number in Tally, then Approve again\./.test(words) && (words.match(/set the next number in Tally/gi) || []).length === 1
       && !/retire|day_again|day read/i.test(JSON.stringify(w1.log)), "held back by the bridge: not sent, the id free (released), plain words, no retire or day read: " + words + " " + JSON.stringify(w1.log));
    const r2 = await TPost.approveTallyPayroll(e, w1.env);
    ok(r2.ok && w1.posts[w1.posts.length - 1].vouchers[0].id === "dc-tp-202610-c1-p2", "Approve again: part 2 goes under its own id: " + (r2.words || r2.why));
  }
  // next-fix-exact-rewrite (review 2): Tally refused part 2 with no word that the id is free (as an exception: the bridge's
  // needs review), so its FinCom id may stay held (the bridge's record, the cloud's list): never sent under that id again; settled from Tally's copy of its day read 5 minutes after that send, then its
  // people go under a fresh part id
  r = await TPost.approveTallyPayroll(e, w.env);
  ok(!r.ok && w.posts.length === 2 && /could not read Tally’s copy/.test(r.why), "approved again with Tally's copy not readable: part 2 not sent again under its held id: " + r.why);
  const sentAt = w.drafts["dc-tp-202610-c1-p2"].sent.at, later = (m) => new Date(Date.parse(sentAt) + m * 60000).toISOString();
  w.env.readMonth = async () => ({ dayAt: { "2026-10-31": later(2) }, parts: {} });
  r = await TPost.approveTallyPayroll(e, w.env);
  ok(!r.ok && w.posts.length === 2 && /^Part 2: FinCom is checking Tally’s 31-Oct and will send it again by itself \(about \d+ minutes\)\.$/.test(r.why) && r.checking === true && r.retryAt > 0 && !/Update now|press/i.test(r.why), "the day not read since the send: " + r.why);
  w.env.readMonth = async () => ({ dayAt: { "2026-10-31": later(6) }, parts: {} });
  r = await TPost.approveTallyPayroll(e, w.env);
  const old2 = w.drafts["dc-tp-202610-c1-p2"];
  ok(r.ok && w.posts.length === 3 && w.posts[2].vouchers[0].id === "dc-tp-202610-c1-p3" && /Part 1 of 2: Tally created 1/.test(r.words) && /Part 2 of 2: Tally created 1/.test(r.words) && old2.retiredBy && (old2.replacedBy || []).join() === "dc-tp-202610-c1-p3",
    "its day read 6 minutes after the send, the id not there: part 2 retired and its people posted as a new entry (dc-tp-202610-c1-p3): " + r.words);
  ok(/^FinCom checked Tally’s 31-Oct: the earlier send is not there\. It goes again as a new entry\.$/.test(old2.results["dc-tp-202610-c1-p2"].msg), "  the retired part's words: " + old2.results["dc-tp-202610-c1-p2"].msg);
}
{
  // (next-fix-pay-stale) the night's entry made from an earlier sheet (its gross and net 1,000 less than the sheet kept now):
  // never "Changed since last night. Run again.": what differs, both ways, flagged changed (the Payroll page makes the entry
  // again from the sheet kept now and posts in the same press); nothing claimed or sent
  const p = TPost.prepare({ co: { id: "c1", payrollMethod: { value: "tally" }, payHeadPlan: { "earn:Basic": "Basic Pay" } }, ym: "202610", rows: ROWS, pay: { employees: EMPS, heads: HEADS }, ledgers: ["Salary Payable", "Salary"], payable: "Salary Payable" });
  const g = p.vouchers.reduce((s, v) => s + v.gross, 0), nt = p.vouchers.reduce((s, v) => s + v.net, 0);
  const old = { type: "Payroll", kind: "tallyPayroll", period: "202610", date: "20261031", party: "Salary Payable", lines: [], n: 3, gross: g - 1000, net: nt - 1000 };
  const w = world(), r = await TPost.approveTallyPayroll(E({ voucher: old }), w.env);
  ok(!r.ok && r.changed === true && !/Run again|Changed since last night/.test(r.why) && r.why.includes("gross " + TPost.entryDiff(old, p.vouchers).split("gross ")[1].split(";")[0]) && !w.log.length && !w.posts.length,
    "an entry made from an earlier sheet: what differs said (" + r.why + "), flagged changed, nothing claimed or sent");
  const d = TPost.entryDiff(old, p.vouchers, 4);
  ok(/^gross ₹[\d,.]+ in FinCom’s copy, ₹[\d,.]+ on the sheet kept now; net ₹[\d,.]+ in FinCom’s copy, ₹[\d,.]+ on the sheet kept now; 3 employees in FinCom’s copy, 4 on the sheet kept now$/.test(d), "entryDiff: gross, net and the count, both ways: " + d);
  ok(TPost.entryDiff(Object.assign({}, old, { gross: g, net: nt }), p.vouchers, 3) === "", "entryDiff: the same figures: nothing");
  const A = (ds) => ({ Drafts: { load: async () => ds } }), dd = (x) => Object.assign({ id: "dc-tp-202610-c1-p1", dedupe: "payroll:202610" }, x);
  ok(!(await TPost.monthOut("c1", "202610", A([]))) && !(await TPost.monthOut("c1", "202610", A([dd({ results: { "dc-tp-202610-c1-p1": { ok: false, state: "failed" } } })]))),
    "monthOut: no part, or only a part Tally refused: the entry may be made again");
  ok(await TPost.monthOut("c1", "202610", A([dd({ results: { "dc-tp-202610-c1-p1": { ok: true } } })])) && await TPost.monthOut("c1", "202610", A([dd({ results: { "dc-tp-202610-c1-p1": { state: "sent" } } })]))
    && await TPost.monthOut("c1", "202610", A([dd({ sent: { at: "x" } })])) && await TPost.monthOut("c1", "202610", A([dd({ heldBack: { names: ["x"] } })])) && !(await TPost.monthOut("c1", "202610", A([dd({ removed: true, results: { "dc-tp-202610-c1-p1": { ok: true } } })]))),
    "monthOut: a part in Tally, on its way, sent unanswered or held back: never made again (a removed draft does not count)");
  // (16-Dec-2026) a held-back part later sent and found not in Tally ("gone"), or retired, no longer locks the month
  ok(!(await TPost.monthOut("c1", "202610", A([dd({ heldBack: { names: ["x"] }, sent: { at: "x", answered: "gone", dayGone: "2026-10-31" }, results: { "dc-tp-202610-c1-p1": { ok: false, state: "failed" } } })])))
    && !(await TPost.monthOut("c1", "202610", A([dd({ heldBack: { names: ["x"] }, retiredBy: { at: "x" } })])))
    && await TPost.monthOut("c1", "202610", A([dd({ heldBack: { names: ["x"] }, sent: { at: "x", answered: "gone", dayGone: "2026-10-31" }, results: { "dc-tp-202610-c1-p1": { ok: true } } })])),
    "monthOut: a held-back part settled as not in Tally or retired does not lock the month; one in Tally still does");
}
{
  ok(TPost.plainPayrollWhy("Pay Head 'Basic Pay' does not exist", (m) => m) === "Tally has no pay head “Basic Pay”. Create it in Tally (Payroll › Pay Head), then Approve again.", "Tally's words for a missing pay head, plainly");
  ok(TPost.plainPayrollWhy("Some other error from Tally", (m) => "Tally said: " + m) === "Tally said: Some other error from Tally", "anything else: the Post page's own plain words (plainWhy)");
}

{
  // next-fix-exact-rewrite (15-Dec-2026): part 1 built again without an employee (made-up "Mehta, Sunil" left out); the
  // cloud still held part 1's id in an EARLIER posting (built with him) and did not queue the new one: its refusal of
  // him is that posting's answer, never the new part's; and its waiting is not this part queued
  const W = (answer, entry) => world({ via: "cloud", answer, entry });
  const two = { rows: ROWS.slice(0, 2), emps: EMPS.slice(0, 2) };
  const e2 = (() => { const p = TPost.prepare({ co: { id: "c1", payHeadPlan: { "earn:Basic": "Basic Pay" } }, ym: "202610", rows: two.rows, pay: { employees: two.emps, heads: HEADS }, ledgers: ["Salary Payable", "Salary"], payable: "Salary Payable" });
    return E({ voucher: { type: "Payroll", kind: "tallyPayroll", period: "202610", date: "20261031", party: "Salary Payable", lines: [], n: 2, gross: p.vouchers.reduce((s, v) => s + v.gross, 0), net: p.vouchers.reduce((s, v) => s + v.net, 0) } }); })();
  const mk = (answer) => { const w = W(answer, e2); w.env.books = { salary: two.rows }; w.env.pay = { employees: two.emps, heads: HEADS }; return w; };
  let w = mk((v) => ({ id: v.id, ok: false, message: "Failed: Cost Centre 'Mehta, Sunil' does not exist!", fromJob: "j-earlier-0001" }));
  let r = await TPost.approveTallyPayroll(e2, w.env);
  const d = w.drafts["dc-tp-202610-c1-p1"];
  ok(!r.ok && !/Mehta, Sunil/.test(r.why) && /was not sent: FinCom’s cloud still holds an earlier posting of part 1 \(posting j-earlie\)/.test(r.why) && !w.log.includes("entry_approved"),
    "an earlier posting's refusal of an employee left out since: never the new part's answer; said what happened: " + r.why);
  ok(d && d.state === "failed" && !d.sent && d.results["dc-tp-202610-c1-p1"].heldBy === "j-earlier-0001" && !(d.results["dc-tp-202610-c1-p1"].refused || []).length, "  the draft: not sent (no send kept for the part built now), held by the earlier posting, no employee offered to leave out");
  w = mk((v) => ({ id: v.id, ok: false, held: true, job: "j-earlier-0002", fromJob: "j-earlier-0002", message: "Being posted in an earlier posting: it stays queued and posts by itself." }));
  r = await TPost.approveTallyPayroll(e2, w.env);
  ok(!r.ok && /still waiting to go to Tally with what it held then\. Cancel it on Post to Tally/.test(r.why) && !w.log.includes("entry_approved"), "an earlier posting still waiting: not approved as this part queued: " + r.why);
  w = mk((v) => ({ id: v.id, ok: true, created: 1, vchId: "77", earlier: "j-earlier-0003", fromJob: "j-earlier-0003" }));
  r = await TPost.approveTallyPayroll(e2, w.env);
  ok(!r.ok && /Tally has part 1 from that earlier posting/.test(r.why) && !w.log.includes("entry_approved"), "an earlier posting in Tally: not counted as the part built now: " + r.why);
  // (review 1) the draft already there (Drafts.get hands the live object, which the send changes before the answer is read):
  // (a) the part saved "waiting" before, no send of its own; (b) an earlier send of other contents through this computer,
  // settled "not in Tally's copy" (gone, its day not marked): the earlier posting's answer is never this part's
  const OLDX = TP.payrollVoucherXml(TP.payrollVouchers(base({ idOf: (i) => TPost.voucherIdOf("202610", i, "c1") })).vouchers[0]);
  for (const [what, seed] of [["a waiting draft", { state: "waiting" }], ["an earlier send of other contents", { state: "failed", sent: { xml: OLDX, at: "2026-11-30T10:00:00.000Z", via: "bridge:b-made-up", answered: "gone" } }]]) {
    w = world({ via: "cloud", entry: e2, through: { version: "2.5.30", computer: "MADEUP-PC", id: "b-made-up" }, answer: (v) => ({ id: v.id, ok: false, message: "Failed: Cost Centre 'Mehta, Sunil' does not exist!", fromJob: "j-earlier-0004" }) });
    w.env.books = { salary: two.rows }; w.env.pay = { employees: two.emps, heads: HEADS };
    w.drafts["dc-tp-202610-c1-p1"] = Object.assign({ id: "dc-tp-202610-c1-p1", dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: "dc-tp-202610-c1-p1", date: "2026-10-31" }], results: {} }, JSON.parse(JSON.stringify(seed)));
    r = await TPost.approveTallyPayroll(e2, w.env);
    const dd = w.drafts["dc-tp-202610-c1-p1"];
    ok(w.posts.length === 1 && !r.ok && !/Mehta, Sunil/.test(r.why) && /still holds an earlier posting of part 1/.test(r.why) && (seed.sent ? dd.sent.xml === OLDX && dd.sent.at === seed.sent.at : !dd.sent),
      what + " there before: the earlier posting's refusal not taken as the part's; the draft keeps its own earlier send: " + r.why);
  }
  // (review 2) the incident's shape: part 1 sent before with all three (Tally refused one of them; that posting's id stays
  // live: its job done, the bridge counted it), now built with two, a new press: never sent under the held id; its day
  // read since, the id not there: the earlier posting withdrawn (212) and the two posted as a new entry under a fresh id
  {
    const old1 = { id: "dc-tp-202610-c1-p1", dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: "dc-tp-202610-c1-p1", date: "2026-10-31" }], state: "failed", job: "j-old-0005",
      sent: { xml: OLDX, at: "2026-11-30T10:00:00.000Z", answered: "refused" }, results: { "dc-tp-202610-c1-p1": { ok: false, state: "failed", msg: "", said: "Cost Centre 'Mehta, Sunil' does not exist!", job: "j-old-0005", at: "2026-11-30T10:00:05.000Z" } } };
    const wd = [];
    w = world({ via: "cloud", entry: e2, jobs: [{ id: "j-old-0005", status: "done", company: "ZZ Made Up Traders", results: [{ id: "dc-tp-202610-c1-p1", ok: false, accepted: true, needsReview: true }], created_at: "2026-11-30T10:00:00Z" }] });
    w.g.TCloud.rpc = async (fn, a) => { wd.push(fn === "tally_post_day_again" ? fn + " " + a.p_client + " " + a.p_days.join(",") : fn + " " + a.p_job + " " + a.p_id); return { ok: true }; };
    w.env.books = { salary: two.rows }; w.env.pay = { employees: two.emps, heads: HEADS };
    w.drafts[old1.id] = JSON.parse(JSON.stringify(old1));
    w.env.readMonth = async () => ({ dayAt: { "2026-10-31": "2026-11-30T10:03:00.000Z" }, parts: {} });
    r = await TPost.approveTallyPayroll(e2, w.env);
    ok(!r.ok && !w.posts.length && /^Part 1: FinCom is checking Tally’s 31-Oct and will send it again by itself \(about \d+ minutes\)\.$/.test(r.why) && wd.join() === "tally_post_day_again c1 2026-10-31", "the incident: the held id not sent again; its day not read since the send: " + r.why);
    w.env.readMonth = async () => ({ dayAt: { "2026-10-31": "2026-11-30T10:06:00.000Z" }, parts: {} });
    wd.length = 0;
    r = await TPost.approveTallyPayroll(e2, w.env);
    const d1 = w.drafts[old1.id];
    ok(r.ok && w.posts.length === 1 && w.posts[0].vouchers[0].id === "dc-tp-202610-c1-p2" && (TP.validatePayrollXml(w.posts[0].vouchers[0].xml).length === 0) && !/Mehta, Sunil/.test(w.posts[0].vouchers[0].xml)
      && wd.join() === "tally_post_withdraw j-old-0005 dc-tp-202610-c1-p1" && d1.retiredBy && (d1.replacedBy || []).join() === "dc-tp-202610-c1-p2",
      "  its day read 6 minutes after the send, the id not there: the earlier posting withdrawn, the two posted as a new entry (dc-tp-202610-c1-p2): " + (r.words || r.why) + " / " + wd.join());
    ok(/^FinCom checked Tally’s 31-Oct: the earlier send is not there\. It goes again as a new entry\.$/.test(d1.results[old1.id].msg), "  said: " + d1.results[old1.id].msg);
  }
  // the part's own posting (no fromJob): its answer is the part's, as before
  w = mk((v) => ({ id: v.id, ok: false, message: "Failed: Employee 'Asha Verma' does not exist!" }));
  r = await TPost.approveTallyPayroll(e2, w.env);
  ok(!r.ok && /Tally has no employee “Asha Verma”/.test(r.why), "its own posting's refusal: Tally's words for the part, as before");
}

{
  // next-auto-finish (the owner, 16-Dec-2026: "payroll entry should not wait for tally update.. it should go at any cost"):
  // Tally's reply for the part's own request says it made nothing (created 0, altered 0; exceptions: set aside in its Import
  // Exceptions, not in the books): the id is released at once (no day read, no 5-minute wait) and, set aside, the part goes
  // again under a fresh part id in the same press (2.5.31 gives it a voucher number); once only
  const PARK = (v) => ({ id: v.id, ok: false, needsReview: true, accepted: true, parked: true, created: 0, altered: 0, errors: 0, exceptions: 1, ignored: 0, batchN: 1, message: "Tally's reply: created 0 of 1, exceptions 1" });
  ok(TPost.madeNothing(PARK({ id: "x" })) && TPost.madeNothing({ id: "x", ok: false, message: "Tally's reply: created 0 of 1, exceptions 1" })
    && TPost.madeNothing({ id: "x", ok: false, refusedByTally: true, created: 0, altered: 0, errors: 1, message: "Tally's reply: created 0 of 1, errors 1: Voucher type 'Payroll' does not exist" }),
    "madeNothing: Tally's counts (or its reply line) say created 0, altered 0, with exceptions or errors");
  const not = { "no counts at all": { id: "x", ok: false, message: "Voucher type 'Payroll' does not exist" }, "created 1": Object.assign(PARK({ id: "x" }), { created: 1 }), "altered 1": Object.assign(PARK({ id: "x" }), { altered: 1 }),
    "ignored 1 (Tally may have it)": Object.assign(PARK({ id: "x" }), { ignored: 1 }), "no error nor exception": Object.assign(PARK({ id: "x" }), { exceptions: 0 }), "two in the request": Object.assign(PARK({ id: "x" }), { batchN: 2 }),
    "the reply line for two": { id: "x", ok: false, message: "Tally's reply: created 0 of 2, exceptions 2" }, "held (queued)": Object.assign(PARK({ id: "x" }), { held: true }), "sent before (alreadySent)": Object.assign(PARK({ id: "x" }), { alreadySent: true }),
    "no answer": Object.assign(PARK({ id: "x" }), { notAnswered: true }), "outcome unknown": Object.assign(PARK({ id: "x" }), { outcomeUnknown: true }), "a voucher id": Object.assign(PARK({ id: "x" }), { vchId: "55" }), "ok": Object.assign(PARK({ id: "x" }), { ok: true }) };
  Object.entries(not).forEach(([w, x]) => ok(!TPost.madeNothing(x), "  not madeNothing: " + w));
  // (review of 4aaba78a6) at most ONE fresh send, and only when it can be numbered now
  const T31 = { version: "2.5.31", computer: "MADEUP-PC" }, T30 = { version: "2.5.30", computer: "MADEUP-PC" };
  const SOLV = "Tally numbers Payroll by hand; FinCom could not work out the next number: Tally has changes the copy on this computer has not read yet (change number 912, the copy 905); the next Update now reads them.";
  const PERM = "Tally numbers Payroll by hand; FinCom could not work out the next number: the copy holds entries of this type in this financial year but none with a number.";
  const tail = (v, w) => Object.assign(PARK(v), { parked: undefined, message: "Tally's reply: created 0 of 1, exceptions 1 " + w });
  ok(TPost.madeNothing(tail({ id: "x" }, SOLV)) && TPost.numberWhyOf(tail({ id: "x" }, SOLV)) === SOLV, "the bridge's appended no-number words: still made nothing, its reason read apart");
  // (second review of next-auto-finish, F5/F2/F4) the "could not place the number" tail read apart; a master "not found" or
  // "could not find", numberGiven as the text "true", words as an object: never the kind sent again
  const PLACE = "Tally numbers Payroll by hand; FinCom could not place the number in the entry.";
  ok(TPost.numberWhyOf(tail({ id: "x" }, PLACE)) === PLACE, "the bridge's 'could not place the number' tail: read apart as its reason");
  ok(TPost.heldKindOf({ message: "Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'Q' not found" }) && TPost.heldKindOf({ lineError: ["Could not find Ledger 'A'"] })
    && TPost.heldKindOf({ numberGiven: "true" }) && TPost.heldKindOf({ tally_words: { line: "Ledger 'Zed' does not exist!" } }) && !TPost.heldKindOf({ message: "Tally's reply: created 0 of 1, exceptions 1" }),
    "a master not found or could not find, numberGiven 'true', words as an object: held; the counts alone: not");
  // (third review of next-auto-finish, M1 / M2 / LOW 3 / LOW 4) payroll reads Tally's words as the bank page and migration 234 do:
  // it goes again only when every word is "Voucher No. is missing" (or none); older than 2.5.31 by the posting bridge's version
  // when kept, else sent before 2.5.31's commit (16-Dec-2026 12:38:26 UTC; a full ISO time with a zone only); the number tail read apart before the master
  // pattern; numberGiven 1 as given
  {
    const ok1 = (d, o) => TPost.parkedResendOk(d, T31, Object.assign({ booksRead: true }, o || {}));
    const D = (sent) => ({ id: "dc-tp-202610-c1-p1", part: 1, sent: Object.assign({ answered: "gone", madeNothing: true, parked: true, excepted: true }, sent) });
    ok(typeof TPost.resendWordsOk === "function" && TPost.resendWordsOk({ exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1" }) && TPost.resendWordsOk({ exceptions: 1, lineError: ["  Voucher No. is missing "] })
      && !TPost.resendWordsOk({ exceptions: 1, lineError: ["Cost Centre 'Q' is not allowed"] }) && !TPost.resendWordsOk({ exceptions: 1, message: "Tally's reply: created 0 of 1, exceptions 1: Voucher No. is missing | Cost Centre 'Q' is not allowed" })
      && !TPost.resendWordsOk({ exceptions: 1, lineError: 42 }), "M1: every word the voucher-number kind, or none: goes again; any other word: never");
    ok(ok1(D({ numberWhy: SOLV, otherWords: true })).ok === false && /Cost Centre|Tally said|words/i.test(ok1(D({ numberWhy: SOLV, otherWords: true, words: "Cost Centre 'Q' is not allowed" })).why || ""),
      "M1: a part set aside with other words and a numberWhy: never sent again by itself (" + JSON.stringify(ok1(D({ numberWhy: SOLV, otherWords: true }))) + ")");
    ok(ok1(D({ numberWhy: SOLV })).ok === true, "M1: with a numberWhy and no other words: still once");
    ok(ok1(D({ sentAt: "2026-12-15T10:00:00+05:30" })).ok === true && ok1(D({ sentAt: "2026-12-16T12:38:25Z" })).ok === true && ok1(D({ sentAt: "2026-12-16T13:00:00Z" })).ok === false && ok1(D({ sentAt: "2026-12-16T14:00:00Z" })).ok === false
      && [ "2026-02-30T10:00:00Z", "2026-12-15T25:00:00Z", "2026-12-15T10:00:00+99:00", "2026-12-15T10:00:00", "2026-12-15", "2026-12-15T10:00Z" ].every((t) => ok1(D({ sentAt: t })).ok === false) && ok1(D({})).ok === false
      && ok1(D({ bridgeVer: "2.5.30", sentAt: "2026-12-17T10:00:00Z" })).ok === true && ok1(D({ bridgeVer: "2.5.31", sentAt: "2026-12-15T10:00:00Z" })).ok === false,
      "M2: older than 2.5.31 by the bridge's version when kept, else by the send time against 2.5.31's first build; neither known: not older");
    ok(!TPost.heldKindOf({ message: "Tally's reply: created 0 of 1, exceptions 1 Tally numbers Payroll by hand; FinCom could not work out the next number: the type's masters were not found in the copy." }) && TPost.heldKindOf({ numberGiven: 1 }),
      "LOW 3: the number tail read apart before the master pattern; LOW 4: numberGiven 1 is given");
    const mk = typeof TPost.madeNothingMarks === "function" ? TPost.madeNothingMarks({ exceptions: 1, lineError: ["Cost Centre 'Q' is not allowed"], numberGiven: 1, sentAt: "2026-12-15T10:00:00Z", bridgeVer: "2.5.30" }, { version: "2.5.31" }) : {};
    ok(mk.otherWords === true && mk.numberGiven === true && mk.sentAt === "2026-12-15T10:00:00Z" && mk.bridgeVer === "2.5.30" && /Cost Centre/.test(mk.words || ""),
      "M1 (the answer's marks, payrollPost.js postPart): other words, numberGiven 1, the send time and the posting bridge's version kept (" + JSON.stringify(mk) + ")");
  }
  // (a) the first send went through 2.5.30, the bridge is 2.5.31 now: one fresh send, numbered
  let k = 0;
  const w = world({ via: "cloud", through: T30, jobs: [{ id: "j-park-0001", status: "done", company: "ZZ Made Up Traders", results: [{ id: "dc-tp-202610-c1-p1", ok: false, accepted: true, needsReview: true, parked: true }], created_at: "2026-11-30T10:00:00Z" }],
    answer: (v) => (k++ === 0 ? Object.assign(PARK(v), { job: "j-park-0001" }) : { id: v.id, ok: true, created: 1, vchId: "901", vchNumber: "PR-12" }) });
  const wd = []; w.g.TCloud.rpc = async (fn, a) => { wd.push(fn + " " + a.p_job + " " + a.p_id); return { ok: true }; };
  w.env.readMonth = async () => ({ dayAt: {}, parts: {} });       // Tally's day never read after the send: not needed
  let r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && w.posts.length === 1 && r.parkedStop && /older than 2\.5\.31/.test(r.why) && /do not accept it there by hand/.test(r.why), "(a) set aside, the bridge 2.5.30: not sent again (no number can be given), said plainly: " + r.why);
  w.g.TCloud.postThrough = () => T31;
  r = await TPost.approveTallyPayroll(E(), w.env);
  const d1 = w.drafts["dc-tp-202610-c1-p1"], d2 = w.drafts["dc-tp-202610-c1-p2"];
  ok(r.ok && w.posts.length === 2 && w.posts[1].vouchers[0].id === "dc-tp-202610-c1-p2" && xmlOk(w.posts[1]), "  the bridge now 2.5.31: sent once more under a fresh part id, no day read: " + (r.words || r.why));
  ok(d1.sent.answered === "gone" && d1.sent.parked && d1.sent.bridgeVer === "2.5.30" && d1.retiredBy && (d1.replacedBy || []).join() === "dc-tp-202610-c1-p2" && wd.join() === "tally_post_withdraw j-park-0001 dc-tp-202610-c1-p1",
    "  the first id released as not in Tally, retired, its posting withdrawn: " + wd.join());
  ok(d2 && d2.results["dc-tp-202610-c1-p2"].ok && /do not accept it there by hand/.test(r.words) && w.log.filter((l) => l === "entry_approved").length === 1 && !(await TPost.monthOut("c1", "202610", { Drafts: { load: async () => [d1] } })),
    "  approved once, the warning said; the set-aside part never locks the month");
  // (b) 2.5.31 sent it and needed no number: never sent again by itself
  let w2 = world({ via: "cloud", through: T31, answer: (v) => PARK(v) }); w2.g.TCloud.rpc = async () => ({ ok: true });
  r = await TPost.approveTallyPayroll(E(), w2.env);
  ok(!r.ok && w2.posts.length === 1 && r.parkedStop && /no voucher number was needed/.test(r.why), "(b) 2.5.31 needed no number: one send only: " + r.why);
  // (c) a reason no read settles: one send only
  w2 = world({ via: "cloud", through: T31, answer: (v) => tail(v, PERM) }); w2.g.TCloud.rpc = async () => ({ ok: true });
  r = await TPost.approveTallyPayroll(E(), w2.env);
  ok(!r.ok && w2.posts.length === 1 && /no voucher number can be given/.test(r.why) && /none with a number/.test(r.why) && !/Alter|Automatic/.test(r.why), "(c) a lasting no-number reason: one send only, said: " + r.why);
  // (d) a reason a read settles: the page reads the books, then ONE more send; set aside again: never a third
  w2 = world({ via: "cloud", through: T31, answer: (v) => tail(v, SOLV) }); w2.g.TCloud.rpc = async () => ({ ok: true });
  r = await TPost.approveTallyPayroll(E(), w2.env);
  ok(!r.ok && w2.posts.length === 1 && r.needRead === true && /has Tally’s books read, then sends it again by itself, once/.test(r.why), "(d) the copy behind Tally: no send until the books are read (needRead): " + r.why);
  w2.env.booksRead = true;
  const r2 = await TPost.approveTallyPayroll(E(), w2.env);
  ok(!r2.ok && w2.posts.length === 2 && w2.posts.map((p) => p.vouchers[0].id).join() === "dc-tp-202610-c1-p1,dc-tp-202610-c1-p2" && /does not send it a third time/.test(r2.why) && !/sent it again/.test(r2.why),
    "  books read: one more send; set aside again: stopped, never a third: " + r2.why);
  const r2b = await TPost.approveTallyPayroll(E(), w2.env);
  ok(!r2b.ok && w2.posts.length === 2 && /does not send it a third time/.test(r2b.why) && /2 set-aside copies/.test(r2b.why), "  pressed again: still two sends, the copies counted: " + r2b.why);
  // (e) errors and exceptions together: the warning said too
  const w4 = world({ via: "cloud", through: T31, answer: (v) => ({ id: v.id, ok: false, needsReview: true, accepted: true, created: 0, altered: 0, errors: 1, exceptions: 1, batchN: 1, message: "Tally's reply: created 0 of 1, errors 1, exceptions 1: Voucher Number '7' already exists!" }) });
  w4.g.TCloud.rpc = async () => ({ ok: true });
  const r4 = await TPost.approveTallyPayroll(E(), w4.env);
  ok(!r4.ok && w4.posts.length === 1 && /do not accept it there by hand/.test(r4.why), "(e) errors and exceptions: not sent again blindly, the warning said: " + r4.why);
  for (let i = 0; i < 4; i++) await TPost.approveTallyPayroll(E(), w4.env);
  const d4 = w4.drafts["dc-tp-202610-c1-p1"], r4b = await TPost.approveTallyPayroll(E(), w4.env);
  ok(w4.posts.length === 1 && d4.sent.excepted && d4.sent.numberTaken === "7" && /voucher number 7 already exists/.test(r4b.why), "  pressed 5 more times: still the one send (the number taken said, never solvable by a read): " + w4.posts.length + " " + r4b.why);
  // (the re-check's probe) errors and exceptions with no number word, first through 2.5.30, then 2.5.31: at most one fresh send
  let k5 = 0;
  const w5 = world({ via: "cloud", through: T30, answer: (v) => (k5++, { id: v.id, ok: false, needsReview: true, accepted: true, created: 0, altered: 0, errors: 1, exceptions: 1, batchN: 1, message: "Tally's reply: created 0 of 1, errors 1, exceptions 1: Cost Centre 'X' does not exist!" }) });
  w5.g.TCloud.rpc = async () => ({ ok: true });
  await TPost.approveTallyPayroll(E(), w5.env); w5.g.TCloud.postThrough = () => T31;
  for (let i = 0; i < 5; i++) await TPost.approveTallyPayroll(E(), w5.env);
  // review F4: a missing master named ("does not exist"): Tally holds that copy; never sent again by itself (was one fresh send)
  ok(w5.posts.length === 1 && w5.posts.map((p) => p.vouchers[0].id).join() === "dc-tp-202610-c1-p1", "  errors and exceptions with a missing master named, six presses: the first send only (" + w5.posts.map((p) => p.vouchers[0].id).join() + ")");
  // review F4: set aside with a missing master named, or with a number the bridge gave (numberGiven): never sent again,
  // even with Tally's books read; the "Voucher No. is missing" kind with no number still goes once (d above)
  for (const [what, extra] of [["Referenced master (register words)", { tally_words: "Referenced master 'Zed Allowance' is missing" }], ["a missing ledger in the reply", { message: "Tally's reply: created 0 of 1, exceptions 1: Ledger 'Made Up Pay' does not exist! " + SOLV }],
    ["a number given", { numberGiven: true }]]) {
    const w6 = world({ via: "cloud", through: T31, answer: (v) => Object.assign(tail(v, SOLV), extra) }); w6.g.TCloud.rpc = async () => ({ ok: true });
    w6.env.booksRead = true;
    let r6; for (let i = 0; i < 4; i++) r6 = await TPost.approveTallyPayroll(E(), w6.env);
    ok(w6.posts.length === 1 && !r6.ok && /do not accept it there by hand|not send it again/.test(r6.why), "  F4 " + what + ": four presses, books read: the first send only, said: " + w6.posts.length + " " + r6.why);
  }
  ok(!TPost.parkedOf(Object.assign(PARK({ id: "x" }), { numberGiven: true })) && !TPost.parkedOf(Object.assign(PARK({ id: "x" }), { tally_words: "Referenced master is missing" })) && TPost.parkedOf(PARK({ id: "x" }))
    && TPost.parkedOf(Object.assign(PARK({ id: "x" }), { tally_words: "Voucher No. is missing" })), "  F4 parkedOf: a number given or a missing master named is not the resendable kind; Voucher No. is missing is");
  // a refusal Tally said in its own words (errors) with no clean refusal flag: released at once too, never the retire wait
  let k3 = 0;
  const w3 = world({ via: "cloud", answer: (v) => (k3++ === 0 ? { id: v.id, ok: false, needsReview: true, accepted: true, created: 0, altered: 0, errors: 1, exceptions: 0, ignored: 0, batchN: 1, message: "Tally's reply: created 0 of 1, errors 1: Voucher type 'Payroll' does not exist" } : { id: v.id, ok: true, created: 1, vchId: "902" }) });
  w3.g.TCloud.rpc = async () => ({ ok: true });
  const r3 = await TPost.approveTallyPayroll(E(), w3.env);
  const p3 = (r3.proof || [])[0] || {};
  ok(!r3.ok && w3.posts.length === 1 && !p3.idHeld && p3.madeNothing && w3.drafts["dc-tp-202610-c1-p1"].sent.answered === "gone", "Tally refused it in its own words (made nothing): the id released at once (no retire wait), not sent again blindly: " + r3.why);
  const r3b = await TPost.approveTallyPayroll(E(), w3.env);
  ok(r3b.ok && w3.posts.length === 2 && w3.posts[1].vouchers[0].id === "dc-tp-202610-c1-p2", "  the next press posts it under a fresh part id at once, no day read: " + (r3b.words || r3b.why));
}

{
  // next-auto-finish: the one day asked of the Tally computer (migration 233's tally_post_day_again), once in 5 minutes a day;
  // a cloud without 233: Update now once, asked by FinCom (never the person)
  const calls = [], g = { TCloud: { rpc: async (fn, a) => { calls.push(fn + ":" + a.p_client + ":" + a.p_days.join(",")); return { ok: true }; } }, tallyUpdateNow: (c) => calls.push("update:" + c) };
  const t = Date.parse("2026-12-16T10:00:00Z");
  const a1 = await TPost.askDay(g, "cz1", ["2026-11-30"], t), a2 = await TPost.askDay(g, "cz1", ["2026-11-30"], t + 60000), a3 = await TPost.askDay(g, "cz1", ["2026-11-30"], t + 6 * 60000);
  ok(a1.via === "day" && a2.skipped && a3.via === "day" && calls.join() === "tally_post_day_again:cz1:2026-11-30,tally_post_day_again:cz1:2026-11-30", "askDay: the day asked, not again within 5 minutes, again after: " + calls.join());
  const c2 = [], g2 = { TCloud: { rpc: async () => { throw new Error("PGRST202 Could not find the function public.tally_post_day_again"); } }, tallyUpdateNow: (c) => c2.push("update:" + c) };
  const b1 = await TPost.askDay(g2, "cz2", ["2026-11-30"], t);
  ok(b1.via === "update" && c2.join() === "update:cz2", "askDay: a cloud without migration 233: Update now once, by FinCom");
}

{
  // next-fix-payroll-stuck (staging 17-Dec-2026, a client's November): parts 1, 2 and 3 each went to Tally's Import
  // Exceptions ("created 0 of 1, exceptions 1"), all three sent before the set-aside marks existed (no sent.parked or
  // sent.excepted on their drafts). Once Tally's day is read after part 3's send, part 3 is not in Tally: it must NOT go a
  // fourth time; the cloud's own answers for the earlier parts count them as set-aside copies. Made-up ids only
  const id = (n) => "dc-tp-202610-c1-p" + n, at3 = "2026-12-16T11:59:39.000Z";
  const said = "Tally's reply: created 0 of 1, exceptions 1";
  const leg = {
    [id(1)]: { id: id(1), dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id(1), date: "2026-10-31" }], state: "failed", replacedBy: [id(2)],
      retiredBy: { at: "2026-12-16T06:09:29.000Z", why: "not in Tally’s copy of 2026-10-31 read after the send", withdrawn: "j-leg-0001" },
      sent: { at: "2026-12-15T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31" }, results: { [id(1)]: { ok: false, state: "failed", msg: "FinCom checked Tally’s 31-Oct: the earlier send is not there.", said: "not in Tally" } } },
    [id(2)]: { id: id(2), dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id(2), date: "2026-10-31" }], state: "failed", replacedBy: [id(3)],
      retiredBy: { at: "2026-12-16T11:59:38.000Z", why: "not in Tally’s copy of 2026-10-31 read after the send", withdrawn: "j-leg-0002" },
      sent: { at: "2026-12-16T06:09:30.000Z", answered: "gone", dayGone: "2026-10-31" }, results: { [id(2)]: { ok: false, state: "failed", msg: "FinCom checked Tally’s 31-Oct: the earlier send is not there.", said: "not in Tally" } } },
    [id(3)]: { id: id(3), dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id(3), date: "2026-10-31" }], state: "failed", job: "j-leg-0003",
      sent: { at: at3, answered: "refused" }, results: { [id(3)]: { ok: false, state: "failed", msg: "Tally refused it: it created nothing (exceptions 1) and gave no reason.", said, idHeld: true, at: "2026-12-16T11:59:51.000Z" } } },
  };
  const exc = (n) => ({ id: id(n), ok: false, accepted: true, needsReview: true, outcomeUnknown: true, created: 0, altered: 0, errors: 0, exceptions: 1, batchN: 1, message: said });
  const jobs = [{ id: "j-leg-0003", status: "done", company: "ZZ Made Up Traders", results: [exc(1), exc(2), exc(3)], created_at: "2026-12-16T11:59:39Z" }];
  const w = world({ via: "cloud", through: { version: "2.5.32", computer: "MADEUP-PC" }, jobs });
  const wd = []; w.g.TCloud.rpc = async (fn, a) => { wd.push(fn); return { ok: true }; };
  Object.values(leg).forEach((d) => { w.drafts[d.id] = JSON.parse(JSON.stringify(d)); });
  w.env.readMonth = async () => ({ dayAt: { "2026-10-31": "2026-12-17T08:27:44.000Z" }, parts: {} });
  const r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && /does not send it a third time/.test(r.why) && /do not accept it there by hand/.test(r.why) && /3 set-aside copies/.test(r.why),
    "three earlier sends set aside in Tally (no marks on their drafts), part 3's day read since: nothing sent a fourth time, said plainly: " + r.why);
  ok(w.drafts[id(3)].sent.excepted === true, "  part 3's draft now carries the set-aside mark (from Tally's own answer), so it is never counted again as a clean refusal");
}

{
  // next-fix-payroll-stuck, review A: a part settled "not in Tally" BEFORE the set-aside marks existed (its result's words
  // already "not in Tally", no sent.parked/excepted) is known set aside or not only from the cloud's own answer for it.
  // A cloud that cannot be read just now, or no answer there (posted straight through the Tally computer), is never taken
  // as "not set aside": FinCom stops with plain words and sends nothing. Made-up ids only
  const id1 = "dc-tp-202610-c1-p1";
  const old = (extra) => Object.assign({ id: id1, dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id1, date: "2026-10-31" }], state: "failed", job: "j-a-0001",
    sent: { at: "2026-12-15T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31" }, results: { [id1]: { ok: false, state: "failed", msg: "Not in Tally (read from Tally)", said: "not in Tally" } } }, extra || {});
  const T = { version: "2.5.32", computer: "MADEUP-PC" };
  const mk = (jobs, draft) => {
    const w = world({ via: "cloud", through: T, jobs }); const wd = [];
    w.g.TCloud.rpc = async (fn, a) => { wd.push(fn); return { ok: true }; };
    w.drafts[id1] = JSON.parse(JSON.stringify(draft || old()));
    w.env.readMonth = async () => ({ dayAt: { "2026-10-31": "2026-12-17T08:27:44.000Z" }, parts: {} });
    return { w, wd };
  };
  // A1: the cloud cannot be read just now (a brief network error)
  let { w, wd } = mk([]);
  w.g.Cloud.api = async (p) => { if (/^night_entries/.test(String(p))) return [JSON.parse(JSON.stringify(E()))]; throw new Error("Failed to fetch"); };
  let r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && !wd.includes("tally_post_withdraw") && !w.drafts[id1].retiredBy && /could not read/.test(r.why) && /Nothing was sent/.test(r.why) && /Import Exceptions/.test(r.why),
    "A: an old part settled not in Tally, the cloud not readable just now: nothing sent, said plainly: " + r.why);
  // A2: no posting of it in the cloud (sent straight through the Tally computer's bridge)
  ({ w, wd } = mk([]));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && !w.drafts[id1].retiredBy && /cannot tell/.test(r.why) && /Import Exceptions/.test(r.why) && /Nothing was sent/.test(r.why),
    "A: an old part settled not in Tally, no answer for it in the cloud: nothing sent, said plainly: " + r.why);
  // A3: a posting in the cloud but no answer from Tally for the part in it: the same
  ({ w, wd } = mk([{ id: "j-a-0001", status: "failed", company: "ZZ Made Up Traders", results: [], created_at: "2026-12-15T11:28:42Z" }]));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && /cannot tell/.test(r.why), "A: its posting in the cloud holds no answer from Tally for it: nothing sent: " + r.why);
  // A4: the cloud's answer for it is a plain refusal (no exception): not set aside, posted again under a fresh id as before
  ({ w, wd } = mk([{ id: "j-a-0001", status: "done", company: "ZZ Made Up Traders", results: [{ id: id1, ok: false, refusedByTally: true, created: 0, altered: 0, errors: 1, exceptions: 0, batchN: 1, message: "Tally's reply: created 0 of 1, errors 1: Cost Centre 'Zed' does not exist!" }], created_at: "2026-12-15T11:28:42Z" }]));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.posts.length === 1 && w.posts[0].vouchers[0].id === "dc-tp-202610-c1-p2" && w.drafts[id1].retiredBy, "A: the cloud's answer a plain refusal (nothing set aside): posted under a fresh id as before: " + (r.words || r.why));
  // A5: a part settled since this fix (its words read when settled: asideFrom) with no posting in the cloud: as before
  ({ w, wd } = mk([], old({ sent: { at: "2026-12-15T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31", asideFrom: "said" } })));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.posts.length === 1 && w.posts[0].vouchers[0].id === "dc-tp-202610-c1-p2", "A: a part settled since (its own words read then), no posting in the cloud: posted under a fresh id as before: " + (r.words || r.why));
  // A6 (next-fix-payroll-aside-1229): a part SENT before 10-Dec-2026 (its draft then kept only part of Tally's reply, so an
  // "exceptions" answer could leave no words), settled only now ("none" or "said" alike), no answer in the cloud: Tally may
  // hold it in Import Exceptions, so nothing is sent again; the page says why and where to look (the post-again step)
  for (const af of ["none", "said"]) {
    ({ w, wd } = mk([], old({ sent: { at: "2026-12-05T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31", goneAt: "2026-12-29T08:00:00.000Z", asideFrom: af } })));
    r = await TPost.approveTallyPayroll(E(), w.env);
    ok(!r.ok && !w.posts.length && r.parkedStop && r.unknownAside && !wd.includes("tally_post_withdraw") && !w.drafts[id1].retiredBy && /cannot tell/.test(r.why) && /Import Exceptions/.test(r.why) && /Nothing was sent/.test(r.why) && /Deleted in Tally – post again/.test(r.why),
      "A6: sent 05-Dec, settled now (asideFrom " + af + "), no answer in the cloud: nothing sent, said plainly: " + r.why);
  }
  // A7: the same old send with no send time on record: unknown, so the same stop
  ({ w, wd } = mk([], old({ sent: { answered: "gone", dayGone: "2026-10-31", asideFrom: "none" } })));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && r.unknownAside, "A7: no send time on record, settled with no words, no answer in the cloud: nothing sent: " + r.why);
  // A7b: sent again under the same id on 15-Dec (sent.at replaced), the draft made on 05-Dec: the first send may be set aside
  ({ w, wd } = mk([], old({ log: [{ at: "2026-12-05T09:00:00.000Z", by: "x", what: "made" }], sent: { at: "2026-12-15T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31", asideFrom: "none" } })));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && r.unknownAside, "A7b: made 05-Dec, sent again 15-Dec, settled with no words, no answer in the cloud: nothing sent: " + r.why);
  // A8: an old send whose cloud answer is a plain refusal (no exception): posted under a fresh id as before
  ({ w, wd } = mk([{ id: "j-a-0001", status: "done", company: "ZZ Made Up Traders", results: [{ id: id1, ok: false, refusedByTally: true, created: 0, altered: 0, errors: 1, exceptions: 0, batchN: 1, message: "Tally's reply: created 0 of 1, errors 1: Cost Centre 'Zed' does not exist!" }], created_at: "2026-12-05T11:28:42Z" }],
    old({ sent: { at: "2026-12-05T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31", asideFrom: "none" } })));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.posts.length === 1 && w.posts[0].vouchers[0].id === "dc-tp-202610-c1-p2", "A8: sent 05-Dec, the cloud's answer a plain refusal: posted under a fresh id as before: " + (r.words || r.why));
  // A8b (review 1): the same id posted twice, the first posting set aside (exceptions 1), the later one a plain refusal: any
  // posting that says exceptions counts, so nothing is sent again
  const refusal = { id: id1, ok: false, refusedByTally: true, created: 0, altered: 0, errors: 1, exceptions: 0, batchN: 1, message: "Tally's reply: created 0 of 1, errors 1: Cost Centre 'Zed' does not exist!" };
  ({ w, wd } = mk([{ id: "j-a-0000", status: "done", company: "ZZ Made Up Traders", results: [{ id: id1, ok: false, created: 0, altered: 0, errors: 0, exceptions: 1, batchN: 1, message: "Tally's reply: created 0 of 1, exceptions 1" }], created_at: "2026-12-05T11:28:42Z" },
    { id: "j-a-0001", status: "done", company: "ZZ Made Up Traders", results: [refusal], created_at: "2026-12-06T11:28:42Z" }],
    old({ log: [{ at: "2026-12-05T09:00:00.000Z", by: "x", what: "made" }], sent: { at: "2026-12-06T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31", asideFrom: "none" } })));
  w.ids = [{ fincom_id: id1, job_id: "j-a-0000", created_at: "2026-12-05T11:28:42Z" }, { fincom_id: id1, job_id: "j-a-0001", created_at: "2026-12-06T11:28:42Z" }];
  const api0 = w.g.Cloud.api; w.g.Cloud.api = async (p, ...x) => (/^tally_post_ids/.test(String(p)) ? JSON.parse(JSON.stringify(w.ids)) : api0(p, ...x));
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop, "A8b: an earlier posting of the same id set aside, the later one a plain refusal: nothing sent: " + (r.why || r.words));
  // A9 (review 3): an old retired part with no answer in the cloud whose copy a member's release already covered (the fresh
  // copy p2 sent for it): never asked about again on a later press
  ({ w, wd } = mk([], old({ retiredBy: { at: "2026-12-20T10:00:00.000Z", why: "not in Tally" }, replacedBy: ["dc-tp-202610-c1-p2"], sent: { at: "2026-12-05T11:28:42.000Z", answered: "gone", dayGone: "2026-10-31", asideFrom: "none" } })));
  w.drafts["dc-tp-202610-c1-p2"] = { id: "dc-tp-202610-c1-p2", dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: "dc-tp-202610-c1-p2", date: "2026-10-31" }], state: "failed",
    releasedBy: { at: "2026-12-20T09:00:00.000Z", by: "x", replaces: [id1] }, log: [{ at: "2026-12-20T09:00:00.000Z", by: "x", what: "made" }], sent: { at: "2026-12-20T10:00:00.000Z", answered: "gone", dayGone: "2026-10-31", asideFrom: "said" },
    results: { "dc-tp-202610-c1-p2": { ok: false, state: "failed", msg: "Not in Tally (read from Tally)", said: "not in Tally", at: "2026-12-20T10:20:05.000Z" } } };
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.unknownAside && w.posts.length === 1, "A9: the old part's copy covered by a release: not stopped for it again: " + (r.why || r.words));
  // settleParts now keeps that mark: words read ("said"), or none known ("none")
  const dS = { id: id1, dedupe: "payroll:202610", part: 1, parts: 1, vouchers: [{ id: id1, date: "2026-10-31" }], state: "failed",
    sent: { at: "2026-12-15T11:28:42.000Z", answered: "refused" }, results: { [id1]: { ok: false, state: "failed", said: "Tally's reply: created 0 of 1, errors 1: Cost Centre 'Zed' does not exist!", at: "2026-12-15T11:28:50.000Z" } } };
  const A0 = { Drafts: { save: async () => true } };
  const st = await TPost.settleParts({ id: "c1" }, E(), [dS], {}, A0, { Cloud: { api: async () => [] } }, { readMonth: async () => ({ dayAt: { "2026-10-31": "2026-12-17T08:27:44.000Z" }, parts: {} }), now: Date.parse("2026-12-17T08:30:00Z") });
  ok(dS.sent.answered === "gone" && dS.sent.asideFrom === "said" && !dS.sent.excepted, "A: settled now, Tally's words read: the draft says so (asideFrom said): " + JSON.stringify(dS.sent) + " " + st.waits.join(" "));
}

{
  // next-fix-payroll-stuck, review C: a part set aside before its send's marks were kept (no sentAt, bridgeVer, numberWhy,
  // otherWords, numberGiven, missingMaster): the marks come from the cloud's own answer for it when there is one; else
  // FinCom says it cannot tell what Tally said and does not send it again (never "no voucher number was needed", never
  // "goes again once that computer has 2.5.31")
  const T31 = { version: "2.5.31" }, T30 = { version: "2.5.30" };
  const D0 = { id: "dc-tp-202610-c1-p1", part: 1, sent: { answered: "gone", dayGone: "2026-10-31", parked: true, excepted: true } };
  for (const br of [T31, T30]) {
    const k = TPost.parkedResendOk(D0, br, { booksRead: true });
    ok(k.ok === false && /cannot tell what Tally said/.test(k.why) && !/no voucher number was needed|goes again once/.test(k.why) && /do not accept it there by hand/.test(k.why),
      "C: no marks, no answer in the cloud (bridge " + br.version + "): not sent again, said plainly: " + k.why);
  }
  const ans = (x) => Object.assign({ id: D0.id, ok: false, accepted: true, needsReview: true, created: 0, altered: 0, errors: 0, exceptions: 1, batchN: 1, message: "Tally's reply: created 0 of 1, exceptions 1" }, x);
  ok(TPost.parkedResendOk(D0, T31, { booksRead: true, said: ans({ bridgeVer: "2.5.30", sentAt: "2026-12-15T10:00:00Z" }) }).ok === true,
    "C: the cloud's answer: an older bridge, no number given, nothing but the missing number: sent once more (the existing rule)");
  const kW = TPost.parkedResendOk(D0, T31, { booksRead: true, said: ans({ bridgeVer: "2.5.30", lineError: ["Cost Centre 'Q' is not allowed"] }) });
  ok(!kW.ok && /Cost Centre 'Q' is not allowed/.test(kW.why), "C: the cloud's answer names other words: never again, Tally's words said: " + kW.why);
  const kG = TPost.parkedResendOk(D0, T31, { booksRead: true, said: ans({ bridgeVer: "2.5.31", numberGiven: true }) });
  ok(!kG.ok && /gave it a voucher number/.test(kG.why), "C: the cloud's answer says a number was given: never again: " + kG.why);
  const kN = TPost.parkedResendOk(D0, T31, { booksRead: true, said: ans({}) });
  ok(!kN.ok && /cannot tell/.test(kN.why) && !/no voucher number was needed/.test(kN.why), "C: the cloud's answer, but neither the bridge's version nor the send time in it: cannot tell, not sent: " + kN.why);
  const kO = TPost.parkedResendOk(D0, T30, { booksRead: true, said: ans({ bridgeVer: "2.5.30", sentAt: "2026-12-15T10:00:00Z" }) });
  ok(!kO.ok && /older than 2\.5\.31/.test(kO.why), "C: marks from the cloud, the bridge now still 2.5.30: waits for 2.5.31 (true then): " + kO.why);
  // through Approve: the old set-aside part's answer read from the cloud, sent once more when that answer proves it
  const id1 = D0.id, PARKX = ans({ bridgeVer: "2.5.30", sentAt: "2026-12-15T10:00:00Z" });
  const mk = (jobs) => {
    const w = world({ via: "cloud", through: { version: "2.5.32", computer: "MADEUP-PC" }, jobs, answer: (v) => ({ id: v.id, ok: true, created: 1, vchId: "901", vchNumber: "PR-12" }) });
    w.g.TCloud.rpc = async () => ({ ok: true });
    w.drafts[id1] = { id: id1, dedupe: "payroll:202610", night_entry: "n1", part: 1, parts: 1, vouchers: [{ id: id1, date: "2026-10-31" }], state: "failed", job: "j-c-0001",
      sent: { at: "2026-12-15T10:00:00.000Z", answered: "gone", dayGone: "2026-10-31", madeNothing: true, parked: true, excepted: true }, results: { [id1]: { ok: false, state: "failed", said: "Tally's reply: created 0 of 1, exceptions 1" } } };
    w.env.readMonth = async () => ({ dayAt: {}, parts: {} }); w.env.booksRead = true;
    return w;
  };
  let w = mk([{ id: "j-c-0001", status: "done", company: "ZZ Made Up Traders", results: [PARKX], created_at: "2026-12-15T10:00:00Z" }]);
  let r = await TPost.approveTallyPayroll(E(), w.env);
  ok(r.ok && w.posts.length === 1 && w.posts[0].vouchers[0].id === "dc-tp-202610-c1-p2", "C: Approve reads the old part's answer from the cloud; it proves only the number missing: sent once more: " + (r.words || r.why));
  w = mk([]);
  r = await TPost.approveTallyPayroll(E(), w.env);
  ok(!r.ok && !w.posts.length && r.parkedStop && /cannot tell what Tally said/.test(r.why), "C: no answer in the cloud for it: not sent again, said plainly: " + r.why);
}

console.log((fails ? fails + " FAILED" : "all " + n + " passed"));
process.exit(fails ? 1 : 0);
