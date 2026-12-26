// node tests/run_tds_audit_fixes.js - the TDS area audit of 26-Dec-2026 (scratchpad audit/tds/FINDINGS.md). Made-up figures.
//   TDS-01  no PAN: remark C where the higher rate was taken, by the section's own higher rate:
//           TCS (27EQ / Form 143, old 206CC, 397(2)(b)(ii) of the 2025 Act): the higher of twice the rate and 5%, at most 20%;
//           TDS (26Q / Form 140, old 206AA, 397(2)(b)(i)): the higher of the section's rate, the rate in force and 20% (5%
//           for 194Q and 194-O). TCS27EQ.checks takes the no-PAN rate as right, and says a no-PAN row at the usual rate
//   TDS-05  TDS24Q.checks adds up only the 24Q (salary) challans of the quarter
//   TDS-10  194M 5% before 1-Oct-2024 (Finance (No. 2) Act 2024), 2% from that day
"use strict";
process.env.TDSDESK_CACHE = process.env.TDSDESK_CACHE || "/dev/null";
const {load, HTML} = require("./harness");
const NAMES = ["num", "r2", "xesc", "esc", "money", "MONTHS", "MONTHS3", "fmtDate", "tallyDate", "STATE_CODES", "RULE_DEFAULTS", "RULE_OLD", "ruleOn", "Books", "LedMaster", "TDS", "Certs",
  "INR", "NORM_CACHE", "normName", "normNameRaw", "nameSim", "gramsOf", "gfN", "Parties", "D", "TDSRate", "TDSSep", "TDSFiled", "ClosedP", "BOOKS_KEYS", "TDSTally", "noPanRate", "NO_PAN_RATE",
  "istParts", "p2ist", "istDay", "istToday", "TDSReg", "TDSCH", "Payroll", "TDS24Q", "TDS26Q", "TDS_FORMS", "TCS27EQ", "PAY_CODES", "TDS_SEC_CODES", "Market", "uid", "TDSPanFix", "PANCheck", "PostRun"];
const avail = NAMES.filter(n => { try { load(HTML, [n]); return true; } catch (e){ return false; } });
const {ctx, x} = load(HTML, avail);
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
Object.assign(ctx, {saveBooks: () => {}, whoAmI: () => "t", render: () => {}, toast: () => {}, istToday: () => "20261226"});
ctx.S.data = {}; ctx.S.firm = {rules: {}};
const co = {id: "af", name: "TDS Audit Fixture", pan: "AABFT1234T", tan: "DELT12345A"};
ctx.S.coId = "af"; ctx.S.companies = {af: co}; ctx.CO = () => co;
ctx.S.books = {cid: "af", vouchers: [], meta: {from: "20240401", to: "20270331"}, under: {}, groups: {}, pans: {}, challans: [], alloc: {}, certs: [], salary: []};
const R = (o) => x.TDS26Q.remark(Object.assign({party: "X", paid: 10000, date: "20260501"}, o), o.form || "26Q").remark;

// ---------------------------------------------------------------- TDS-01: 27EQ
{
  // [code, date, usual %, no-PAN %]
  const cases = [["6CE", "20260501", 2, 5], ["6CE", "20250501", 1, 5], ["6CA", "20250501", 1, 5], ["6CI", "20250501", 5, 10], ["6CC", "20250501", 2, 5],
    ["6CC", "20250301", 2.5, 5], ["6CF", "20250501", 2, 5], ["6CG", "20250501", 2, 5], ["6CH", "20250501", 2, 5], ["6CJ", "20250501", 1, 5], ["6CL", "20250501", 1, 5],
    ["6CO", "20250501", 5, 10], ["6CO", "20260501", 2, 5]];
  cases.forEach(([code, date, usual, high]) => {
    ok(R({section: "206C", code, pan: "", rate: high, date, form: "27EQ"}) === "C", "TDS-01 27EQ " + code + " " + date + ": no PAN at " + high + "% (206CC): remark C");
    ok(R({section: "206C", code, pan: "", rate: usual, date, form: "27EQ"}) === "", "TDS-01 27EQ " + code + " " + date + ": no PAN at the usual " + usual + "%: no remark C");
    ok(R({section: "206C", code, pan: "AAAPA1234A", rate: high, date, form: "27EQ"}) === "", "TDS-01 27EQ " + code + ": a valid PAN: no remark C");
  });
  ok(R({section: "206C", code: "6CO", pan: "", rate: 20, date: "20250501", form: "27EQ"}) === "C", "TDS-01 27EQ 6CO before 2026-27 above Rs 10 lakh: no PAN at 20% (at most 20%): remark C");
  ok(x.TCS27EQ.noPanRate && x.TCS27EQ.noPanRate("6CO", "20250501") === 10 && x.TCS27EQ.noPanRate("6CE", "20260501") === 5, "TDS-01 TCS27EQ.noPanRate: twice the rate or 5%, the higher, at most 20%");

  const rows = [
    {id: "a", fy: "2026-27", q: "Q1", party: "No PAN Scrap", pan: "", code: "6CE", date: "20260501", rate: 5},
    {id: "b", fy: "2026-27", q: "Q1", party: "PAN Scrap", pan: "AAAPA1234A", code: "6CE", date: "20260501", rate: 2},
    {id: "c", fy: "2026-27", q: "Q1", party: "No PAN Short", pan: "", code: "6CE", date: "20260501", rate: 2},
    {id: "d", fy: "2026-27", q: "Q1", party: "PAN Wrong", pan: "AAAPA1234A", code: "6CE", date: "20260501", rate: 5}];
  const keep = x.TDS.tcsRows; x.TDS.tcsRows = () => rows;
  const ch = x.TCS27EQ.checks("2026-27", "Q1"), of = (p) => ch.filter(c => c.row.party === p);
  x.TDS.tcsRows = keep;
  ok(!of("No PAN Scrap").length, "TDS-01 27EQ checks: no PAN at 5% on scrap is right, not flagged (" + JSON.stringify(of("No PAN Scrap").map(c => c.why)) + ")");
  ok(!of("PAN Scrap").length, "TDS-01 27EQ checks: a PAN at 2% is right");
  ok(of("No PAN Short").length === 1 && /5%/.test(of("No PAN Short")[0].why), "TDS-01 27EQ checks: no PAN at 2% is said (5% applies)");
  ok(of("PAN Wrong").length === 1 && /2%/.test(of("PAN Wrong")[0].why), "TDS-01 27EQ checks: a PAN at 5% is said (2% applies)");
}

// ---------------------------------------------------------------- TDS-01: 26Q / 27Q under 206AA
{
  // [section, date, usual %, no-PAN %]
  const cases = [["194C", "20260501", 1, 20], ["194J", "20260501", 10, 20], ["194H", "20260501", 2, 20], ["194I", "20260501", 10, 20], ["194A", "20260501", 10, 20],
    ["194D", "20260501", 2, 20], ["194IA", "20260501", 1, 20], ["194T", "20260501", 10, 20], ["194B", "20260501", 30, 30], ["194BB", "20260501", 30, 30],
    ["194Q", "20260501", 0.1, 5], ["194-O", "20260501", 0.1, 5], ["194O", "20240901", 1, 5], ["194M", "20240901", 5, 20]];
  cases.forEach(([section, date, usual, high]) => {
    ok(R({section, pan: "", rate: high, date}) === "C", "TDS-01 26Q " + section + ": no PAN at " + high + "% (206AA): remark C");
    if (usual < high) ok(R({section, pan: "PANNOTAVBL", rate: usual, date}) === "", "TDS-01 26Q " + section + ": no PAN at the usual " + usual + "%: no remark C (a short deduction)");
  });
  ok(R({section: "194B", pan: "", rate: 20, date: "20260501"}) === "", "TDS-01 26Q 194B: no PAN at 20% is below the 30% the section takes: no remark C");
  ok(R({section: "195", pan: "", rate: 20.8, date: "20260501", form: "27Q"}) === "C", "TDS-01 27Q: no PAN: remark C (as before)");
}

// ---------------------------------------------------------------- TDS-05: 24Q checks, salary challans only
{
  const b = ctx.S.books;
  b.salary = [{name: "Asha R", pan: "AAAPR1234A", date: "2026-04-30", gross: 100000, tds: 5000}, {name: "Ravi K", pan: "AAAPK1234K", date: "2026-05-31", gross: 100000, tds: 5000}];
  b.challans = [{id: "c192", date: "20260507", section: "192", tax: 5000, bsr: "0510001", serial: "1"},
    {id: "c94c", date: "20260507", section: "194C", tax: 7000, bsr: "0510001", serial: "2"},
    {id: "c6ce", date: "20260607", section: "206C", tax: 900, bsr: "0510001", serial: "3"},
    {id: "cun", date: "20260607", section: "", tax: 5000, bsr: "0510001", serial: "4"}];
  const ids = x.TDS24Q.dedRows().map(r => r.id);
  b.alloc = {[ids[1]]: "cun"};   // Ravi's May TDS is on a challan with no section
  const c = x.TDS24Q.checks("2026-27", "Q1").filter(z => /challans do not agree/.test(z.what));
  ok(!c.length, "TDS-05 24Q: the 192 challan and the one the salary rows are on (10,000) agree with the TDS; the 194C and 206C challans are not counted (" + JSON.stringify(c.map(z => z.how)) + ")");
  b.alloc = {};
  const c2 = x.TDS24Q.checks("2026-27", "Q1").filter(z => /challans do not agree/.test(z.what));
  ok(c2.length === 1 && /5,000/.test(c2[0].how) && /10,000/.test(c2[0].how), "TDS-05 24Q: an untagged challan with no section is not counted: deducted 10,000, challans 5,000 (" + JSON.stringify(c2.map(z => z.how)) + ")");
  // March salary TDS paid in April: counted in Q4 by its tag
  b.salary = [{name: "Asha R", pan: "AAAPR1234A", date: "2026-03-31", gross: 100000, tds: 5000}];
  b.challans = [{id: "apr", date: "20260407", section: "192", tax: 5000, bsr: "0510001", serial: "9"}];
  b.alloc = {[x.TDS24Q.dedRows()[0].id]: "apr"};
  const c3 = x.TDS24Q.checks("2025-26", "Q4").filter(z => /challans do not agree/.test(z.what));
  ok(!c3.length, "TDS-05 24Q: March salary TDS deposited on 7-Apr on a challan it is tagged to agrees in Q4 (" + JSON.stringify(c3.map(z => z.how)) + ")");
  b.salary = []; b.challans = []; b.alloc = {};
}

// ---------------------------------------------------------------- TDS-10: 194M
{
  ok(JSON.stringify(x.TDS.stdOn("194M", "20240901")) === "[5]", "TDS-10 TDS.stdOn 194M on 1-Sep-2024: 5% (" + JSON.stringify(x.TDS.stdOn("194M", "20240901")) + ")");
  ok(JSON.stringify(x.TDS.stdOn("194M", "20241001")) === "[2]", "TDS-10 TDS.stdOn 194M on 1-Oct-2024: 2%");
  const r = x.RULE_DEFAULTS.find(z => z.id === "contract_individual");
  ok(x.ruleOn(r, "2024-09-01").rateInd === 5 && x.ruleOn(r, "2024-10-01").rateInd === 2, "TDS-10 ruleOn 194M (contract_individual): 5% on 1-Sep-2024, 2% on 1-Oct-2024");
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
