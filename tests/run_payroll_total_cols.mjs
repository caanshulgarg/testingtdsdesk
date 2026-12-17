// node tests/run_payroll_total_cols.mjs - a sheet's total column is never a pay head, and one column is never read twice
// (staging, 17-Dec-2026: a salary sheet's layout, mapped again, read "Total Deduction" as an "Other deduction" beside PF,
// GMC and TDS, so every employee's deductions were twice what they are and none added up).
// Made-up sheets only, shaped like that one.
//   1. a saved layout that reads "Total Deduction" as a deduction: provably the total of the others, so left out of the
//      reading and said (what was left out, and the layout that reads it); every employee adds up
//   2. the same heading, but its figures are not the others' total: read as saved (never silently changed), said plainly
//   3. "TOTAL" saved as an earning beside Basic/HRA: left out when it is their total, said
//   4. one sheet column in two places of a layout (a field and a deduction; an earning and a deduction): read once
//   5. mapping a total as a pay head cannot be saved: the mapping step says which column and what to choose
//   6. a proposal (the AI's) never puts a total among the earnings or deductions
//   7. a heading that only looks near ("Deduction", "Advance /OtherDeduction", "Total Pay Days") is never taken for a total
import * as PS from "../app/src/lib/payrollSheet.js";

let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const H = ["S. No.", "Emp Code", "Employee Name", "Total Pay Days", "Basic", "Special Allowance", "HRA", "TOTAL", "PF Employee Cont", "ESIC Employee Cont",
  "GMC", "TDS", "Advance /OtherDeduction", "Total Deduction", "Total Payable Amount", "Employer Cont PF"];
const people = [["E1", "Test One", 50000, 30000, 15074, 3000, 0, 1102.75, 0, 0], ["E2", "Test Two", 35158.75, 11186.875, 17579.375, 0, 0, 1054.28, 0, 0],
  ["E3", "Test Three", 30000, 15153, 10000, 1800, 0, 1105.82, 1100, 0]];
const grid = (o = {}) => [H].concat(people.map(([code, name, b, s, h, pf, esi, gmc, tds, adv], i) => {
  const tot = b + s + h, ded = pf + esi + gmc + tds + adv;
  return [i + 1, code, name, 30, b, s, h, tot, pf, esi, gmc, tds, adv, o.wrongTotal ? ded + 1 : ded, Math.round((tot - ded) * 100) / 100, pf];
}));
const N = H.map(PS.norm);
const rule = (x = {}) => Object.assign({ id: "pft", kind: "payroll", name: "Test layout", headers: N, labels: H,
  map: { net: "totalpayableamount", tds: "tds", code: "empcode", name: "employeename", pfEmp: "pfemployeecont", esiEmp: "esicemployeecont" },
  earn: ["basic", "specialallowance", "hra"], earnAs: { basic: "Basic", hra: "HRA" }, ded: ["gmc", "advanceotherdeduction", "totaldeduction"] }, x);

console.log("1. Total Deduction saved as a deduction, provably the total");
{
  const r = PS.apply(rule(), grid(), 0, { month: "202610" }), c = PS.check(r.rows);
  ok(c.ok, "every employee adds up (" + c.bad.map((b) => b.name + ": " + b.why.join("; ")).join(" | ") + ")");
  ok(!r.rows.some((x) => "Total Deduction" in (x.ded || {})), "Total Deduction is no deduction of its own");
  ok(r.rows[0].ded.GMC === 1102.75 && c.per[0].ded === 4102.75, "the deductions are PF + GMC (4,102.75), not twice that");
  ok(Array.isArray(r.totalCols) && r.totalCols.length === 1 && r.totalCols[0].label === "Total Deduction" && r.totalCols[0].as === "ded" && r.totalCols[0].proven === true && r.totalCols[0].n === "totaldeduction",
    "said: Total Deduction, read as a deduction by the layout, left out (" + JSON.stringify(r.totalCols) + ")");
  const words = PS.totalColWords(r.totalCols);
  ok(/Total Deduction/.test(words) && /left out/i.test(words) && /twice/.test(words), "the words: " + words);
  const m = PS.withoutCols(rule(), H, ["totaldeduction"]);
  ok(!m.ded.includes("totaldeduction") && m.ded.includes("gmc") && m.map.net === "totalpayableamount" && m.earn.length === 3 && m.earnAs.basic === "Basic", "the fix: the layout's own mapping without it");
  ok(!PS.mappingProblems(m, { month: "202610", labels: H }).length, "and it can be saved");
  ok(PS.ruleTotals(rule(), H).length === 1, "the saved layout itself names the total it reads");
}

console.log("2. the same heading, figures not the total of the others: read as saved, said plainly");
{
  const r = PS.apply(rule(), grid({ wrongTotal: true }), 0, { month: "202610" }), c = PS.check(r.rows);
  ok(!c.ok, "does not add up (never silently changed)");
  ok(r.rows.every((x) => "Total Deduction" in (x.ded || {})), "read as the layout says");
  ok(r.totalCols && r.totalCols.length === 1 && r.totalCols[0].proven === false, "said, not proven: " + JSON.stringify(r.totalCols));
  const words = PS.totalColWords(r.totalCols);
  ok(/Total Deduction/.test(words) && /never a pay head/.test(words) && !/left out of this reading/.test(words), "the words: " + words);
}

console.log("3. TOTAL saved as an earning beside Basic, Special Allowance and HRA");
{
  const r = PS.apply(rule({ earn: ["basic", "specialallowance", "hra", "total"], ded: ["gmc", "advanceotherdeduction"] }), grid(), 0, { month: "202610" }), c = PS.check(r.rows);
  ok(c.ok, "adds up (" + c.bad.map((b) => b.why.join("; ")).join(" | ") + ")");
  ok(r.rows[0].gross === 95074 && !("TOTAL" in r.rows[0].earn), "gross 95,074, TOTAL no earning");
  ok(r.totalCols && r.totalCols[0].label === "TOTAL" && r.totalCols[0].as === "earn" && r.totalCols[0].proven, "said");
}

console.log("4. one column in two places: read once");
{
  const r = PS.apply(rule({ ded: ["gmc", "advanceotherdeduction", "tds"] }), grid(), 0, { month: "202610" }), c = PS.check(r.rows);
  ok(c.ok && !("TDS" in r.rows[2].ded) && r.rows[2].tds === 1100, "TDS as the TDS field and a deduction: once, as TDS");
  const r2 = PS.apply(rule({ earn: ["basic", "specialallowance", "hra", "hra"] }), grid(), 0, { month: "202610" });
  ok(PS.check(r2.rows).ok && r2.rows[0].earn.HRA === 15074, "an earning listed twice: once");
  const r3 = PS.apply(rule({ earn: ["basic", "specialallowance", "hra", "gmc"] }), grid(), 0, { month: "202610" });
  ok(!("GMC" in r3.rows[0].earn) || !("GMC" in r3.rows[0].ded), "an earning and a deduction: never both");
  const r4 = PS.apply(rule({ map: Object.assign({}, rule().map, { gross: "total" }), earn: ["basic", "specialallowance", "hra", "total"] }), grid(), 0, { month: "202610" });
  ok(PS.check(r4.rows).ok && !("TOTAL" in r4.rows[0].earn), "gross and an earning: once, as the gross");
}

console.log("5. the mapping step: a total as a pay head cannot be saved");
{
  const m = { map: { name: "employeename", net: "totalpayableamount" }, earn: ["basic"], ded: ["gmc", "totaldeduction"], earnAs: {} };
  const p = PS.mappingProblems(m, { month: "202610", labels: H });
  ok(p.some((x) => /“Total Deduction”/.test(x) && /Not used/.test(x)), "named, with what to choose: " + p.join(" "));
  const p2 = PS.mappingProblems({ map: { name: "employeename" }, earn: ["basic", "total"], ded: [], earnAs: {} }, { month: "202610", labels: H });
  ok(p2.some((x) => /“TOTAL”/.test(x) && /Gross pay/.test(x)), "an earning: " + p2.join(" "));
  ok(!PS.mappingProblems({ map: { name: "employeename", gross: "total", net: "totalpayableamount" }, earn: ["basic"], ded: ["gmc"], earnAs: {} }, { month: "202610", labels: H }).length, "as Gross pay / Net pay: fine");
}

console.log("6. a proposal never reads a total as a pay head");
{
  const m = PS.cleanMapping({ map: { name: "Employee Name", net: "Total Payable Amount" }, earn: ["Basic", "TOTAL"], ded: ["GMC", "Total Deduction"] }, H);
  ok(!m.ded.includes("totaldeduction") && !m.earn.includes("total") && m.ded.includes("gmc") && m.earn.includes("basic"), JSON.stringify(m));
}

console.log("7. headings that only look near are no totals");
{
  ["Deduction", "Advance /OtherDeduction", "Total Pay Days", "Other Deductions", "GMC", "Net Arrears"].forEach((h) => ok(!PS.totalHead(h), h + " is no total"));
  ["Total Deduction", "Total Deductions", "TOTAL", "TOTAL (2)", "Gross Salary", "Net Pay", "Total Earnings", "Grand Total", "Deductions Total", "Total Payable Amount", "Net Payable"].forEach((h) => ok(PS.totalHead(h), h + " is a total"));
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
