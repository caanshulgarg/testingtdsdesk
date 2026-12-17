// node tests/run_upload_templates.mjs - FinCom's own upload formats (app/src/lib/upTemplates.js; the owner, 17-Dec-2026:
// "give a format in which we can upload payroll, sales and purchase sheets, plus the system which is running to match will
// stay"). Made-up data only. The workbook is made by ExcelJS (assets/exceljs.min.js, as the page loads it) and read back by
// the page's own readers (SheetJS, assets/xlsx.js):
//   1. each format downloads with its headings, one example row, a How to fill sheet and the hidden marker
//   2. salary sheet: downloaded, filled, uploaded: read by its columns directly (no saved layout, no AI), pay heads as the
//      client's Tally pay heads, the checks the same (a row that does not add up is said)
//   3. a salary format with a column taken out or renamed: not read directly; the plain note says which, and the saved
//      layouts and matching read it as before
//   4. the example row left as it came is left out, and said
// (sales and purchase: tests/run_upload_templates_reg.js, on the register engine)
import { createRequire } from "module";
import fs from "fs";
import vm from "vm";
import path from "path";
import { fileURLToPath } from "url";
import * as T from "../app/src/lib/upTemplates.js";
import * as PS from "../app/src/lib/payrollSheet.js";

const require = createRequire(import.meta.url), here = path.dirname(fileURLToPath(import.meta.url));
const ExcelJS = require(path.join(here, "..", "assets", "exceljs.min.js"));
const ctx = {}; ctx.window = ctx; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(here, "..", "assets", "xlsx.js"), "utf8"), ctx);
const XLSX = ctx.XLSX;
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// a workbook made, saved and read back as the page reads an upload (every sheet, cells as values)
async function roundTrip(kind, o, fill) {
  const wb = T.makeBook(ExcelJS, kind, o);
  if (fill) fill(wb.getWorksheet(1));
  const buf = await wb.xlsx.writeBuffer();
  const file = { name: "made-up.xlsx", arrayBuffer: async () => buf };
  return { buf, book: await PS.readBook(file, XLSX), all: XLSX.read(buf, { type: "array", cellDates: true }) };
}

// ---- 1. the three formats
for (const kind of ["sales", "purchase", "payroll"]) {
  const { all } = await roundTrip(kind, {});
  const names = all.SheetNames, data = XLSX.utils.sheet_to_json(all.Sheets[names[0]], { header: 1, raw: true, defval: "" });
  const hidden = ((all.Workbook || {}).Sheets || []).find((s) => s.name === "FinCom");
  ok(names.join("|") === [{ sales: "Sales", purchase: "Purchases", payroll: "Salaries" }[kind], "How to fill", "FinCom"].join("|") && hidden && hidden.Hidden, kind + ": a data sheet, How to fill, and the marker sheet hidden (" + names + ")");
  ok(JSON.stringify(data[0]) === JSON.stringify(T.headsOf(kind)) && data.length === 2, kind + ": the headings in order and one example row (" + data[0].length + " columns)");
  ok(T.recognise(kind, data[0]).ok, kind + ": its own headings are recognised as FinCom's format");
  const how = XLSX.utils.sheet_to_json(all.Sheets["How to fill"], { header: 1, defval: "" }).map((r) => r.join(" ")).join("\n");
  ok(/how to fill/i.test(how) && /example row/.test(how) && !/undefined|null/.test(how), kind + ": How to fill in plain words");
  const mk = XLSX.utils.sheet_to_json(all.Sheets.FinCom, { header: 1, defval: "" });
  ok(T.markerOf([{ n: "FinCom", grid: mk }]).kind === kind, kind + ": the marker says which format it is");
  ok(!T.recognise(kind === "sales" ? "purchase" : "sales", data[0]).ok, kind + ": not taken for another format");
}

// ---- 2. the salary format, per client: Tally's pay heads
const heads = { "Basic Salary": { type: "Earnings for Employees" }, "House Rent Allowance": { type: "Earnings for Employees" }, "Conveyance": { type: "Earnings for Employees" },
  "Canteen Recovery": { type: "Deductions from Employees" }, "TDS": { type: "Deductions from Employees", stat: "Income Tax" }, "PF Employer": { type: "Employer's Statutory Contributions" },
  "Professional Tax": { type: "Employees' Statutory Deductions" } };
const ph = T.payHeadsFor({ heads });
ok(ph.from === "tally" && ph.earn.join("|") === "Basic Salary|House Rent Allowance|Conveyance" && ph.ded.join("|") === "Canteen Recovery", "the client's Tally pay heads: earnings and deductions, never TDS, PT or the employer's PF (" + JSON.stringify(ph) + ")");
ok(T.payHeadsFor({ rows: [{ earn: { Basic: 1, DA: 2 }, ded: { Loan: 3 } }] }).from === "kept" && T.payHeadsFor({}).earn.includes("Basic"), "no pay heads in Tally: the months kept here, else common ones");
const o = { heads: ph, month: "Oct-2026", from: "tally" };
const H = T.headsOf("payroll", o);
const at = (k) => H.indexOf(k) + 1;
const { book } = await roundTrip("payroll", o, (ws) => {
  const put = (r, vals) => Object.entries(vals).forEach(([k, v]) => { ws.getRow(r).getCell(at(k)).value = v; });
  // the example row replaced, and a second employee
  put(2, { "Employee code": "E101", "Employee name": "Kiran Rao", "PAN": "ABCPR1234K", "Month": "Oct-2026", "Days paid": 31, "Earning: Basic Salary": 25000, "Earning: House Rent Allowance": 10000, "Earning: Conveyance": 1600,
    "Gross pay": 36600, "TDS (income tax)": 1500, "Professional tax": 200, "PF (employee)": 1800, "ESI (employee)": 0, "Deduction: Canteen Recovery": 400, "Net pay": 32700, "PF (employer)": 1800, "ESI (employer)": 0 });
  put(3, { "Employee code": "E102", "Employee name": "Meena Das", "PAN": "ABCPD5678M", "Month": "Oct-2026", "Days paid": 28, "Earning: Basic Salary": 12000, "Earning: House Rent Allowance": 4800, "Earning: Conveyance": 0,
    "Gross pay": 16800, "TDS (income tax)": 0, "Professional tax": 200, "PF (employee)": 1440, "ESI (employee)": 126, "Deduction: Canteen Recovery": 0, "Net pay": 15034, "PF (employer)": 1440, "ESI (employer)": 546 });
});
ok(book.sheets.length === 1 && book.sheets[0].n === "Salaries", "the upload: only the salary sheet has rows to read (How to fill and the marker are no choice to make)");
const grid = book.sheets[0].grid, hi = PS.headRow(grid), head = PS.uniqHead(grid[hi]).map(String);
ok(T.recognise("payroll", head).ok, "the filled sheet is FinCom's format: read directly, with nothing to match");
const rule = T.payrollRule(head, "Salaries", PS);
ok(!PS.matchRule(head, "Salaries", [], []), "no saved layout was needed (none saved: the matching would have asked)");
const res = PS.apply(rule, grid, hi, { month: "202611" }), chk = PS.check(res.rows);
const k = res.rows.find((r) => r.name === "Kiran Rao") || {};
ok(res.rows.length === 2 && chk.ok && chk.months.join() === "202610", "both employees read, every check passes, the month from the sheet (Oct 2026), not the page's (" + JSON.stringify(chk.bad) + ")");
ok(JSON.stringify(k.earn) === JSON.stringify({ "Basic Salary": 25000, "House Rent Allowance": 10000, "Conveyance": 1600 }) && JSON.stringify(k.ded) === JSON.stringify({ "Canteen Recovery": 400 }),
  "the pay heads are named as in Tally (no “Earning: ” in front): " + JSON.stringify([k.earn, k.ded]));
ok(k.gross === 36600 && k.net === 32700 && k.tds === 1500 && k.profTax === 200 && k.pf === 1800 && k.pfEr === 1800 && k.code === "E101" && k.pan === "ABCPR1234K" && k.days === 31, "every figure in its place");
ok(chk.tot.gross === 53400 && chk.tot.net === 47734, "the totals: gross 53,400, net 47,734");
const builder = PS.builderRows(res.rows);
ok(builder && !builder.why, "the rows go on to the journal and payroll voucher as any salary sheet's");

// the checks are the same: a net that does not add up is said
const g2 = grid.map((r) => r.slice()); g2[2][at("Net pay") - 1] = 15000;
const bad = PS.check(PS.apply(rule, g2, hi, {}).rows);
ok(!bad.ok && bad.bad.length === 1 && /gross ₹16,800 is not net ₹15,000/.test(bad.bad[0].why.join()), "a net that does not add up stops the month, said: " + bad.bad.map((b) => b.why).join());
// an earning that does not add up to the gross
const g3 = grid.map((r) => r.slice()); g3[1][at("Earning: Conveyance") - 1] = 1700;
ok(/earnings ₹36,700 are not the gross ₹36,600/.test(PS.check(PS.apply(rule, g3, hi, {}).rows).bad.map((b) => b.why).join()), "earnings that are not the gross are said");
// an employee twice
const g4 = grid.concat([grid[1].slice()]);
ok(/on the sheet twice/.test(PS.check(PS.apply(rule, g4, hi, {}).rows).bad.map((b) => b.why).join()), "an employee twice is said");
// a pay head column added by the person ("Earning: Bonus"): still FinCom's format
const hb = head.slice(0, at("Gross pay") - 1).concat(["Earning: Bonus"], head.slice(at("Gross pay") - 1));
ok(T.recognise("payroll", hb).ok && T.payrollRule(hb, "", PS).earn.includes("earningbonus"), "a pay head column added in FinCom's way (“Earning: Bonus”) is still read directly");

// ---- 3. a column taken out, or renamed
const out = head.filter((h) => h !== "Days paid");
let r3 = T.recognise("payroll", out);
ok(!r3.ok && r3.near && /no column “Days paid”/.test(r3.note) && /read by matching/.test(r3.note), "a column taken out: read by matching, the note says which: " + r3.note);
const ren = head.map((h) => (h === "Net pay" ? "Take home" : h));
r3 = T.recognise("payroll", ren);
ok(!r3.ok && /no column “Net pay”/.test(r3.note) && /“Take home”/.test(r3.note), "a column renamed: both names said: " + r3.note);
ok(!T.recognise("payroll", ["Name", "Basic", "HRA", "Net"]).near, "any other sheet: no note at all (the matching as before)");
// … and the matching reads it as before: the saved layout of that sheet
const mapRen = PS.guess(ren); mapRen.map.net = PS.norm("Take home");
const saved = PS.makeRule(ren, "Salaries", mapRen, { by: "test" });
ok(PS.matchRule(ren, "Salaries", [saved], []) && !T.recognise("payroll", ren).ok, "the renamed sheet is read by its saved layout, as any sheet");
ok(T.recognise("payroll", head, null).ok && !T.recognise("payroll", out, { kind: "payroll" }).ok && T.recognise("payroll", ["A", "B"], { kind: "payroll" }).near, "the hidden marker only says it is FinCom's (for the note); the headings decide");

// ---- 4. the example row left in
const { book: b4 } = await roundTrip("payroll", o);
const gx = b4.sheets[0].grid, d4 = T.dropExample("payroll", gx, PS.headRow(gx));
ok(d4.dropped === 1 && d4.grid.length === 1 && /example row/.test(d4.note), "the example row as it came is left out, and said: " + d4.note);
ok(T.dropExample("payroll", grid, hi, o).dropped === 0, "filled rows are never taken for the example");
// the example adds up (so it shows the checks)
const ex = PS.check(PS.apply(T.payrollRule(PS.uniqHead(gx[0]).map(String), "", PS), gx, 0, {}).rows);
ok(ex.ok, "the example row itself adds up");

// ---- 5. review of 43de28ddc
// a statutory head as an Earning or Deduction column: never read as an ordinary pay head (24Q would miss the income tax)
for (const bad of ["Deduction: TDS", "Deduction: Income Tax", "Deduction: Professional Tax", "Deduction: PF", "Deduction: ESIC", "Earning: PF (employer)"]) {
  const hs = head.slice(0, at("Net pay") - 1).concat([bad], head.slice(at("Net pay") - 1)), r = T.recognise("payroll", hs);
  ok(!r.ok && r.near && /“TDS \(income tax\)”/.test(r.note) && r.note.includes("“" + bad + "”"), "“" + bad + "” is not read as a pay head of FinCom's format: " + r.note);
}
// the same pay head twice (uniqHead marks the second "(2)"): not FinCom's format, said
const tw = PS.uniqHead(head.slice(0, at("Gross pay") - 1).concat(["Earning: Basic Salary"], head.slice(at("Gross pay") - 1))).map(String);
const rt = T.recognise("payroll", tw);
ok(!rt.ok && rt.near && /“Earning: Basic Salary” twice/.test(rt.note), "a pay head column twice is not FinCom's format: " + rt.note);
// a workbook with another sheet of rows besides the format's: the usual "Which worksheet?"
{ const wb = T.makeBook(ExcelJS, "payroll", o); const ws = wb.addWorksheet("October"); ws.getCell("A1").value = "Name"; ws.getCell("B1").value = "Net"; ws.getCell("A2").value = "X"; ws.getCell("B2").value = 1;
  const buf = await wb.xlsx.writeBuffer(), b = await PS.readBook({ name: "x.xlsx", arrayBuffer: async () => buf }, XLSX);
  ok(!b.fincom && b.sheets.map((x) => x.n).includes("October") && !b.sheets.map((x) => x.n).includes("FinCom") && b.sheets.length >= 2, "another sheet with rows: no sheet picked by the marker, the person is asked (" + b.sheets.map((x) => x.n) + ")"); }
// the Month column left blank: the page's month decides, and a month picked later reads it again
const gm = grid.map((r, i) => (i ? r.map((c, j) => (j === at("Month") - 1 ? "" : c)) : r));
ok(T.monthBlank(gm, hi) && !T.monthBlank(grid, hi), "a Month column left blank is told apart from one filled in");
ok(PS.check(PS.apply(rule, gm, hi, { month: "202611" }).rows).months.join() === "202611", "… and read for the month picked");

console.log(fails ? fails + " FAILED" : "all passed");
process.exit(fails ? 1 : 0);
