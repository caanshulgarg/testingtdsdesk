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
import * as TW from "../app/src/lib/payrollTwins.js";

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
  ok(/Total Deduction/.test(words) && /never a pay head/.test(words) && /looks like a total/.test(words) && !/left out of this reading/.test(words), "the words: " + words);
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

console.log("8. (review) a sheet whose only deduction column is its total: a deduction like any other");
{
  const SH = ["Employee Name", "Gross Salary", "Total Deduction", "Net Pay"], SN = SH.map(PS.norm);
  const g = [SH, ["Test One", 50000, 2500, 47500], ["Test Two", 40000, 1200, 38800]];
  const m = { map: { name: "employeename", gross: "grosssalary", net: "netpay" }, earn: [], ded: ["totaldeduction"], earnAs: {} };
  ok(!PS.mappingProblems(m, { month: "202610", labels: SH }).length, "can be saved: " + PS.mappingProblems(m, { month: "202610", labels: SH }).join(" "));
  const c = PS.cleanMapping({ map: { name: "Employee Name", gross: "Gross Salary", net: "Net Pay" }, ded: ["Total Deduction"] }, SH);
  ok(c.ded.includes("totaldeduction"), "the AI's proposal keeps it (" + JSON.stringify(c) + ")");
  const r = Object.assign({ id: "pfs", name: "Sole", headers: SN, labels: SH }, m), read = PS.apply(r, g, 0, { month: "202610" });
  ok(PS.check(read.rows).ok && read.rows[0].ded["Total Deduction"] === 2500, "read as a deduction, adds up");
  ok(!read.totalCols.length && !PS.ruleTotals(r).length, "nothing said of it (" + JSON.stringify(read.totalCols) + ")");
  const E = { map: { name: "employeename", net: "netpay" }, earn: ["grosssalary"], ded: ["totaldeduction"], earnAs: {} };
  ok(!PS.mappingProblems(E, { month: "202610", labels: SH }).length, "Gross Salary as the only earning: can be saved");
  ok(PS.check(PS.apply(Object.assign({ id: "pfe", headers: SN, labels: SH }, E), g, 0, { month: "202610" }).rows).ok, "and read");
  ok(PS.mappingProblems({ map: { name: "employeename", tds: "tds" }, earn: ["basic"], ded: ["totaldeduction"], earnAs: {} }, { month: "202610", labels: H }).length === 1, "beside TDS (a deduction field): refused");
  const c2 = PS.cleanMapping({ map: { name: "Employee Name", tds: "TDS" }, earn: ["Basic"], ded: ["GMC", "Total Deduction"] }, H);
  ok(!c2.ded.includes("totaldeduction") && c2.ded.includes("gmc"), "the AI's: left out beside GMC");
}

console.log("9. (review) the fix offered only for a proven total, and only when the layout without it reads the sheet");
{
  const p1 = PS.dropTotalsPlan(rule(), H, grid(), 0, { month: "202610" });
  ok(p1.ok && p1.cols.map((t) => t.n).join() === "totaldeduction" && !p1.mapping.ded.includes("totaldeduction"), "proven: offered (" + p1.why + ")");
  const p2 = PS.dropTotalsPlan(rule(), H, grid({ wrongTotal: true }), 0, { month: "202610" });
  ok(!p2.ok && !p2.cols.length && /not/.test(p2.why), "not proven: not offered (" + p2.why + ")");
  // the layout without it would not read the sheet (no name column read): refused
  const bad = rule({ map: { net: "totalpayableamount", tds: "tds", pfEmp: "pfemployeecont" }, earn: ["basic", "specialallowance", "hra"] });
  const p3 = PS.dropTotalsPlan(bad, H, grid(), 0, { month: "202610" });
  ok(!p3.ok && p3.why, "a layout that would not read the sheet: refused (" + p3.why + ")");
}

console.log("10. (review) one employee: never proven by one coincidence, unless the net read adds up");
{
  const one = grid().slice(0, 2);
  const noNet = rule({ map: { tds: "tds", code: "empcode", name: "employeename", pfEmp: "pfemployeecont", esiEmp: "esicemployeecont" } });
  const r = PS.apply(noNet, one, 0, { month: "202610" });
  ok(r.totalCols.length === 1 && r.totalCols[0].proven === false, "net not read, one row: not proven (" + JSON.stringify(r.totalCols) + ")");
  const r2 = PS.apply(rule(), one, 0, { month: "202610" });
  ok(r2.totalCols[0].proven === true && PS.check(r2.rows).ok, "net read and adding up without it: proven");
}

console.log("11. (review) a column also read as a field: said, not dropped silently");
{
  const r = PS.apply(rule({ ded: ["gmc", "advanceotherdeduction", "tds"] }), grid(), 0, { month: "202610" });
  ok(r.readOnce && r.readOnce.length === 1 && r.readOnce[0].label === "TDS" && /TDS/.test(PS.totalColWords(r.totalCols, r.readOnce)), "said: " + PS.totalColWords(r.totalCols, r.readOnce));
  ok(Array.isArray(PS.apply(rule({ ded: ["gmc"] }), grid(), 0, { month: "202610" }).readOnce), "always given (none: [])");
}

console.log("12. (review) the twins' fix never saves a proven total back");
{
  const TH = ["Employee Name", "Basic", "HRA", "Basic (2)", "HRA (2)", "GMC", "TDS", "Total Deduction", "Net Pay"], TN = TH.map(PS.norm);
  const g = [TH, ["Test One", 30000, 10000, 30000, 10000, 500, 1000, 1500, 38500], ["Test Two", 30000, 10000, 15000, 5000, 500, 0, 500, 19500]];
  const r = { id: "pftw", name: "Tw", headers: TN, labels: TH, map: { name: "employeename", tds: "tds", net: "netpay" }, earn: ["basic", "hra"], earnAs: {}, ded: ["gmc", "totaldeduction"] };
  const t = TW.twinFix(r, g, 0, { month: "202610" });
  ok(t && !t.mapping.ded.includes("totaldeduction") && t.mapping.ded.includes("gmc"), "the twins' mapping without Total Deduction (" + JSON.stringify(t && t.mapping) + ")");
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
