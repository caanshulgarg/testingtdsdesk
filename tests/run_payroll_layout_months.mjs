// node tests/run_payroll_layout_months.mjs - a saved salary sheet layout is used for every month (the owner, 17-Dec-2026:
// "same sheet I tried uploading it for October.. it is still asking for saving the layout ... it should be everywhere").
// Made-up sheets only, shaped like the one on staging: an attendance column for each day of the month, whose headings are
// that month's dates, and headings that name the month ("Leave Balance (till Nov)", "Nov salary increment").
//   1. saved for November, the October sheet is read by it: the day columns are no new columns, nothing "Not read"
//   2. a heading with the month in it (mapped as an earning) is the same column next month, read under the saved name
//   3. extra blank columns, a title row with the month, another worksheet name: still the saved layout
//   4. a mapped column missing or renamed: no saved layout reads it (never a wrong pay head); the closest is offered with
//      the missing column named and the rest of its columns filled in
//   5. two columns that could be the one saved (Oct Bonus, Dec Bonus): never guessed
//   6. the firm's copy (another client of the firm, the same sheet, another month): read by it
import * as PS from "../app/src/lib/payrollSheet.js";

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const BASE = ["S. No.", "Emp Code", "Department", "Employee Name", "Designation", "Monthly Salary", "Total Pay Days", "Basic", "Special Allowance", "HRA", "TOTAL",
  "PF Employee Cont", "ESIC Employee Cont", "GMC", "TDS", "Advance /OtherDeduction", "Total Deduction", "Total Payable Amount", "A/C No.", "IFSC Code"];
const tail = (mon) => ["Present", "CL", "Absent", "Total Pay Days", "Leave Balance(till " + mon + ")", mon + " salary increment"];
// the day columns: Excel dates as the reader gives them (Date objects), shown as the browser writes them
const days = (y, m) => Array.from({ length: new Date(y, m + 1, 0).getDate() }, (_, i) => new Date(y, m, i + 1));
const grid = (mon, m, o = {}) => {
  const head = BASE.concat(o.dates === "text" ? days(2026, m).map((d) => String(d.getDate()).padStart(2, "0") + "-" + mon + "-2026") : days(2026, m), tail(mon), o.blank ? ["", ""] : []);
  const row = (code, name, b, s, h, inc) => {
    const r = head.map(() => "");
    const put = (k, v) => { const i = head.indexOf(k); r[i] = v; };
    put("S. No.", code); put("Emp Code", "E" + code); put("Employee Name", name); put("Basic", b); put("Special Allowance", s); put("HRA", h);
    put("TOTAL", b + s + h); put("PF Employee Cont", 1800); put("ESIC Employee Cont", 0); put("GMC", 200); put("TDS", 500); put("Advance /OtherDeduction", 0);
    put("Total Deduction", 2500); put("Total Payable Amount", b + s + h + inc - 2500); put(mon + " salary increment", inc);
    return r;
  };
  const title = o.title ? [["Ritu Made Up Pvt Ltd - Salary for " + mon + " 2026"], []] : [];
  return title.concat([head, row(1, "Asha Verma", 15000, 9000, 6000, 1000), row(2, "Ravi Iyer", 20000, 12000, 8000, 0)]);
};
const headOf = (g) => PS.uniqHead(g[PS.headRow(g)] || []).map((h) => String(h == null ? "" : h));
const N = PS.norm;
// the mapping the owner saved for November (as on staging, with the increment read as an earning)
const mapNov = { map: { code: N("Emp Code"), name: N("Employee Name"), tds: "tds", pfEmp: N("PF Employee Cont"), esiEmp: N("ESIC Employee Cont"), net: N("Total Payable Amount") },
  earn: ["basic", "specialallowance", "hra", N("Nov salary increment")], ded: ["gmc", N("Advance /OtherDeduction")], earnAs: { basic: "Basic", hra: "HRA", specialallowance: "Special allowance" } };
const NOV = grid("Nov", 10), headNov = headOf(NOV);
const rule = Object.assign(PS.makeRule(headNov, "", mapNov, { by: "x", name: "Made-up Nov-2026 Payment Sheet", at: "2026-12-16T06:06:13.815Z" }), { id: "pfnov" });

console.log("0. November itself");
{
  const m = PS.matchRule(headNov, "", [rule], []);
  ok(m && m.how === "rule" && m.rule.id === "pfnov" && !m.added.length, "the very sheet: its saved layout");
}

console.log("1. the October sheet: the day columns are that month's dates");
{
  const OCT = grid("Oct", 9), head = headOf(OCT), hi = PS.headRow(OCT);
  const m = PS.matchRule(head, "", [rule], []);
  ok(m && m.rule.id === "pfnov" && m.rule.name === rule.name && m.from === "client", "read by the layout saved for November" + (m ? "" : " (none found)"));
  ok(m && m.added.length === 0, "no column named as not read (the dates of the month, the month in a heading)" + (m && m.added.length ? ": " + m.added.slice(0, 4).join(", ") : ""));
  const r = m && PS.apply(m.rule, OCT, hi, { month: "202610" });
  const asha = r && r.rows.find((x) => x.name === "Asha Verma");
  ok(asha && asha.earn.Basic === 15000 && asha.earn.HRA === 6000 && asha.earn["Special Allowance"] === 9000, "the pay heads read as saved (Basic, HRA, Special allowance)");
  ok(asha && asha.earn["Nov salary increment"] === 1000 && !asha.earn["Oct salary increment"], "the increment (\"Oct salary increment\" now) read under the saved name, so the pay head stays one");
  ok(asha && asha.net === 28500 && PS.check(r.rows).ok, "the figures add up: net " + (asha && asha.net));
  ok(PS.matchRule(headOf(grid("Sep", 8)), "", [rule], [])?.rule.id === "pfnov" && PS.matchRule(headOf(grid("Dec", 11)), "", [rule], [])?.rule.id === "pfnov", "September (30 days) and December (31): the same layout");
  ok(PS.matchRule(headOf(grid("Oct", 9, { dates: "text" })), "", [rule], [])?.added.length === 0, "the dates written as text (01-Oct-2026): no new columns either");
}

console.log("2. the staging shape: no heading with the month mapped, the day columns only");
{
  // as on staging: every mapped column the same each month; before, October was read "near" with its 31 day columns
  // named as not read, "press Map again", which is the save asked for again
  const plain = Object.assign(PS.makeRule(headNov, "", Object.assign({}, mapNov, { earn: ["basic", "specialallowance", "hra"] }), { name: "Made-up Nov-2026 Payment Sheet", at: "2026-12-16T06:06:13.815Z" }), { id: "pfplain" });
  const m = PS.matchRule(headOf(grid("Oct", 9)), "", [plain], []);
  ok(m && m.rule.id === "pfplain" && m.rule.name === "Made-up Nov-2026 Payment Sheet" && m.rule.at === plain.at, "the saved layout's own name and date shown");
  ok(m && m.added.length === 0, "nothing named as not read (no Map again asked for)" + (m && m.added.length ? ": " + m.added.length + " columns, " + m.added.slice(0, 2).join(", ") : ""));
}

console.log("3. blank columns, a title row, another worksheet's name");
{
  const g = grid("Oct", 9, { blank: true, title: true }), head = headOf(g);
  const m = PS.matchRule(head, "Salary Oct 2026", [rule], []);
  ok(PS.headRow(g) === 2 && m && m.rule.id === "pfnov" && !m.added.length, "read by the saved layout");
  const m2 = PS.matchRule(headOf(grid("Oct", 9)), "Payment Sheet", [rule], []);
  ok(m2 && m2.rule.id === "pfnov", "a worksheet of another name: the saved layout");
}

console.log("4. a mapped column missing or renamed: never read by the saved layout, the missing one named");
{
  const drop = (g, col) => { const i = g[0].indexOf(col); return g.map((r) => r.filter((c, j) => j !== i)); };
  const g = drop(grid("Oct", 9), "TDS"), head = headOf(g);
  ok(PS.matchRule(head, "", [rule], []) === null, "TDS gone: not read by the saved layout (nothing read into a wrong pay head)");
  const c = PS.closestRule(head, [rule], []);
  ok(c && c.rule.id === "pfnov" && c.missing.join() === "TDS", "the saved layout offered, the missing column named: " + (c && c.missing.join()));
  const mp = c && PS.ruleMapping(c.rule, head);
  ok(mp && mp.map.name === "employeename" && mp.map.net === "totalpayableamount" && !mp.map.tds && mp.earn.includes(N("Oct salary increment")) && mp.earn.length === 4, "the rest of its columns filled in (the increment found in October's heading)");
  const ren = grid("Oct", 9).map((r, i) => (i === 0 ? r.map((h) => (h === "Basic" ? "Basic Pay" : h)) : r));
  ok(PS.matchRule(headOf(ren), "", [rule], []) === null, "Basic renamed Basic Pay: not read as Basic without a question");
  ok(PS.closestRule(headOf(ren), [rule], [])?.missing.join() === "Basic", "and Basic named as missing");
  // most of a client's own layout gone: still offered (the rest kept), never silently a new one
  const many = ["TDS", "GMC", "HRA", "Total Deduction", "Present", "CL"].reduce((g2, col) => drop(g2, col), grid("Oct", 9));
  const c2 = PS.closestRule(headOf(many), [rule], []);
  ok(c2 && c2.rule.id === "pfnov" && c2.missing.join() === "TDS,HRA,GMC", "the client's own layout, with several columns gone: offered, the missing named (" + (c2 && c2.missing.join()) + ")");
}

console.log("5. two columns that could be the saved one");
{
  const g = grid("Oct", 9); g[0] = g[0].concat(["Dec salary increment"]); g.slice(1).forEach((r) => r.push(0));
  const m = PS.matchRule(headOf(g), "", [rule], []);
  ok(m === null, "Oct and Dec salary increment both in the sheet: the saved \"Nov salary increment\" is not guessed");
  ok(PS.closestRule(headOf(g), [rule], [])?.missing.join() === "Nov salary increment", "it is named as the column to choose");
}

console.log("6. the firm's copy, for another client of the firm");
{
  const firmCopy = Object.assign(JSON.parse(JSON.stringify(rule)), { id: "pffirm", name: PS.layoutName(headNov) });
  const m = PS.matchRule(headOf(grid("Oct", 9)), "", [], [firmCopy]);
  ok(m && m.from === "firm" && m.rule.id === "pffirm" && !m.added.length, "the October sheet read by the firm's layout learnt from November");
}

console.log("7. columns of the same name but for the month (review of 2b88716ce): never placed by guess");
{
  // a layout of two months' increments: the next month's sheet has a different pair, so neither is read without asking
  const H = ["Emp Code", "Employee Name", "Basic", "Oct increment", "Nov increment", "Net Pay"];
  const r2 = Object.assign(PS.makeRule(H, "", { map: { code: "empcode", name: "employeename", net: "netpay" }, earn: ["basic", "octincrement", "novincrement"], ded: [] }, { at: "2026-12-01" }), { id: "pfpair" });
  const D = ["Emp Code", "Employee Name", "Basic", "Nov increment", "Dec increment", "Net Pay"];
  ok(PS.matchRule(D, "", [r2], []) === null, "Nov layout (Oct and Nov increment) on a Dec sheet (Nov and Dec increment): not read, no swapped pay heads");
  const c = PS.closestRule(D, [r2], []);
  ok(c && c.missing.join() === "Oct increment,Nov increment", "both named as the columns to choose (" + (c && c.missing.join()) + ")");
  ok(PS.matchRule(H, "", [r2], [])?.rule.id === "pfpair", "the very same pair: read");
  // one saved, two in the sheet: "TDS (Nov)" on a sheet with "TDS (Nov)" and "TDS (Dec)"
  const T = ["Employee Name", "Gross", "TDS (Nov)", "Net"], rt = Object.assign(PS.makeRule(T, "", { map: { name: "employeename", gross: "gross", tds: "tdsnov", net: "net" }, earn: [], ded: [] }, { at: "2026-12-01" }), { id: "pftds" });
  ok(PS.matchRule(["Employee Name", "Gross", "TDS (Nov)", "TDS (Dec)", "Net"], "", [rt], []) === null, "TDS (Nov) saved; the sheet has TDS (Nov) and TDS (Dec): not read by guess");
  ok(PS.matchRule(["Employee Name", "Gross", "TDS (Dec)", "Net"], "", [rt], [])?.rule.map.tds === "tdsdec", "only TDS (Dec): that is the column");
}

console.log("8. a heading that lost its month is not the saved one (review of 2b88716ce)");
{
  const H = ["Employee Name", "Salary Nov 2026", "Dec PF", "Net"];
  const r3 = Object.assign(PS.makeRule(H, "", { map: { name: "employeename", gross: "salarynov2026", pfEmp: "decpf", net: "net" }, earn: [], ded: [] }, { at: "2026-12-01" }), { id: "pflost" });
  ok(PS.matchRule(["Employee Name", "Salary", "PF", "Net"], "", [r3], []) === null, "Salary Nov 2026 is not Salary, Dec PF is not PF: not read");
  ok(PS.matchRule(["Employee Name", "Salary Dec 2026", "Jan PF", "Net"], "", [r3], [])?.rule.id === "pflost", "Salary Dec 2026 and Jan PF: the same columns, read");
  ok(PS.matchRule(["Employee Name", "Gross Salary", "Net"], "", [Object.assign(PS.makeRule(["Employee Name", "Gross Salary", "Net"], "", { map: { name: "employeename", gross: "grosssalary", net: "net" }, earn: [], ded: [] }), { id: "x" })], [])?.rule.id === "x", "no month on either side: by its very name, as before");
}

console.log("9. day headings in other forms are no columns (review of 2b88716ce)");
ok(["01/10", "01-10", "Thu 01", "Thu, 1 Oct", "Oct 1st", "1st Oct", "Mon 30 Nov 2026"].every((h) => PS.dateHead(h)) && !["Total", "PF 12%", "HRA", "Nov salary increment", "Days 26"].some((h) => PS.dateHead(h)), "01/10, 01-10, Thu 01, Thu, 1 Oct, Oct 1st: dates; ordinary headings are not");

console.log(fails ? fails + " FAILED" : "all ok");
process.exit(fails ? 1 : 0);
