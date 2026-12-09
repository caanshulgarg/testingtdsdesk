// node tests/run_payroll_dupe_heads.mjs - a salary sheet laid out as an office's own (the owner, 09-Dec-2026: "when i
// upload it, i can not see to choose basic, da or other allowance..and there is no save button"). Made-up names and
// figures only. The sheet: a row of totals above the headings; Basic, Special Allowance, HRA and Total twice (the monthly
// rate, then what was earned for the days paid); PF / ESIC "Employee Cont", GMC, "Advance /OtherDeduction", "Total
// Payable Amount"; figures with fractions of a paisa; a last row with only the total of the net. Checked:
//   1. uniqHead: a heading that comes again is "Basic (2)", each column its own;
//   2. guess: the earned columns (the last of each), not the rates; PF, ESI, GMC, advance, net by their names;
//   3. named earnings (earnAs): Basic, Other allowance, HRA are those pay heads; two columns named alike add up;
//   4. apply: every employee, gross the earned heads to the paisa (the rounding on the largest head), net + deductions =
//      gross for each; the last row (only the net's total) left out as a total row; a saved layout reads it again
import * as PS from "../app/src/lib/payrollSheet.js";
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const HEAD = ["S. No.", " Emp Code", "Department", "Employee Name", "Monthly Salary", "Total Pay Days", "Basic", "Special Allowance", "HRA", "Total",
  "Basic", "Special Allowance", "HRA", "TOTAL", "PF Employee Cont", "ESIC Employee Cont", "GMC", "TDS", "Advance /OtherDeduction", "Total Deduction",
  "Total Payable Amount", "Employer Cont PF", "Employer Cont ESIC", "Status"];
// [code, name, monthly, days, earned basic, special, hra, pf, esi, gmc, tds, advance]
const E = [["MU01", "Made Up One", 63925, 30, 35158.75, 11186.875, 17579.375, 0, 0, 1054.2849584166665, 0, 0],
           ["MU02", "Made Up Two", 95074, 30, 52290.700000000004, 16637.95, 26145.350000000002, 3000, 0, 1102.7502576666666, 0, 0],
           ["MU03", "Made Up Three", 30000, 28, 15400, 4900, 7700, 1800, 210.5, 0, 0, 500]];
const row = (e, i) => { const [code, name, mon, days, b, s, h, pf, esi, gmc, tds, adv] = e, tot = b + s + h, ded = pf + esi + gmc + tds + adv;
  return [i + 1, code, "Made Up Dept", name, mon, days, mon * 0.55, mon * 0.175, mon * 0.275, mon, b, s, h, tot, pf, esi, gmc, tds, adv, ded, tot - ded, pf ? pf + 250 : 0, 0, "Active"]; };
const body = E.map(row), netTot = body.reduce((t, r) => t + r[20], 0);
const grid = [[new Date(2026, 10, 1), 30, 1, 2, 3], HEAD].concat(body, [[null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, null, netTot]]);
// 1.
const hi = PS.headRow(grid), head = PS.uniqHead(grid[hi]).map((h) => String(h == null ? "" : h));
ok(hi === 1, "the headings found under the row of totals (row " + (hi + 1) + ")");
ok(head[10] === "Basic (2)" && head[11] === "Special Allowance (2)" && head[12] === "HRA (2)" && head[13] === "TOTAL (2)" && head[6] === "Basic", "1. a heading that comes again is told apart (" + head.slice(6, 14).join(" | ") + ")");
// 2.
const g = PS.guess(head), n = (h) => PS.norm(h);
ok(g.earn.join(",") === [n("Basic (2)"), n("Special Allowance (2)"), n("HRA (2)")].join(","), "2. the earned columns guessed, not the rates (" + g.earn + ")");
ok(g.map.name === n("Employee Name") && g.map.code === n(" Emp Code") && g.map.pfEmp === n("PF Employee Cont") && g.map.esiEmp === n("ESIC Employee Cont") && g.map.net === n("Total Payable Amount") && g.map.pfEr === n("Employer Cont PF"),
  "2. name, code, PF and ESI (employee), net, PF (employer) by their names (" + JSON.stringify(g.map) + ")");
ok(g.ded.includes(n("GMC")) && g.ded.includes(n("Advance /OtherDeduction")) && !g.ded.includes(n("Total Deduction")), "2. GMC and the advance are other deductions; Total Deduction is not (" + g.ded + ")");
// 3. + 4.
const m = Object.assign({}, g, { earnAs: { [n("Basic (2)")]: "Basic", [n("Special Allowance (2)")]: "Other allowance", [n("HRA (2)")]: "HRA" } });
ok(PS.mappingProblems(m, { month: "202611" }).length === 0, "the mapping can be saved (nothing missing)");
const rule = PS.makeRule(head, "Sheet-01", m, { month: "202611" }), out = PS.apply(rule, grid, hi, { month: "202611" }), chk = PS.check(out.rows);
ok(out.rows.length === 3 && out.skipped.length === 1 && out.skipped[0].why === "a total row", "4. three employees; the last row (only the net's total) left out as a total row (" + JSON.stringify(out.skipped) + ")");
const r1 = out.rows[0];
ok(JSON.stringify(Object.keys(r1.earn)) === JSON.stringify(["Basic", "Other allowance", "HRA"]) && r1.gross === 63925, "3. the heads named Basic, Other allowance, HRA; gross 63,925.00 to the paisa (" + JSON.stringify(r1.earn) + ", " + r1.gross + ")");
ok(chk.ok, "4. every employee adds up: gross = net + deductions (" + JSON.stringify(chk.bad.slice(0, 2)) + ")");
ok(Math.abs(chk.tot.net - Math.round(netTot * 100) / 100) <= 0.03, "4. the net total is the sheet's own (" + chk.tot.net + " / " + netTot.toFixed(2) + ")");
const m2 = Object.assign({}, m, { earnAs: Object.assign({}, m.earnAs, { [n("Special Allowance (2)")]: "Basic" }) });
const r2 = PS.apply(PS.makeRule(head, "Sheet-01", m2, { month: "202611" }), grid, hi, { month: "202611" }).rows[0];
ok(Object.keys(r2.earn).length === 2 && Math.abs(r2.earn.Basic - (35158.75 + 11186.875)) < 0.02 && r2.gross === 63925, "3. two columns named Basic add up (" + JSON.stringify(r2.earn) + ")");
ok(PS.findRule(head, "Sheet-01", [rule]) === rule, "4. the saved layout is found for the same sheet next month");
// (review) numbered columns are two columns, never one repeated; a repeated Gross / Net takes the last (what was paid)
const g2 = PS.guess(PS.uniqHead(["Employee Name", "Allowance 1", "Allowance 2", "Advance 1", "Advance 2", "Gross", "Net", "Gross", "Net"]));
ok(g2.earn.includes(n("Allowance 1")) && g2.earn.includes(n("Allowance 2")) && g2.ded.includes(n("Advance 1")) && g2.ded.includes(n("Advance 2")), "numbered columns (Allowance 1, 2; Advance 1, 2) each kept (" + g2.earn + " / " + g2.ded + ")");
ok(g2.map.gross === n("Gross (2)") && g2.map.net === n("Net (2)"), "a repeated Gross and Net: the last of each (" + g2.map.gross + ", " + g2.map.net + ")");
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
