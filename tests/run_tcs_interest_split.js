// node run_tcs_interest_split.js - next-tcs-interest-split (the owner, 26-Dec-2026): interest under 206C(7) on TCS
// collected before 1-Apr-2025 and paid on or after it. The owner's decision: the NEW rate for the months from April 2025:
// 1% a month for each month (or part of one) before 1-Apr-2025, 1.5% a month for each month (or part) from 1-Apr-2025 to
// the date paid. Months as the code counts them for 201(1A) / 206C(7) (TDS.monthsBetween, tmMonths): calendar months,
// the first and the last each counted whole. Worked by hand, on the app's own code (site-test/index.html, or TDSDESK_HTML):
//   A  collected 15-Feb-2025, paid 10-Jun-2025 (due 07-Mar-2025): Feb, Mar, Apr, May, Jun = 5 months;
//      Feb + Mar at 1%: 10,000 x 1% x 2 = 200; Apr + May + Jun at 1.5%: 10,000 x 1.5% x 3 = 450; interest 650
//   B  collected 10-Jan-2025, paid 20-Mar-2025 (due 07-Feb-2025): Jan, Feb, Mar = 3 months, all before April 2025:
//      10,000 x 1% x 3 = 300
//   C  collected 10-May-2025, paid 20-Jul-2025 (due 07-Jun-2025): May, Jun, Jul = 3 months, all from April 2025:
//      10,000 x 1.5% x 3 = 450
//   U  A not paid at all, to 10-Jun-2025: the same 650 ("unpaid")
//   T  the Interest screen's table (TDSMatch.interestTable): A's row 2 months at 1% (200) and 3 at 1.5% (450)
//   S  the server's challan matcher (tmLateInterest, server/_shared/tdsmatch.js): the same figures, in paise
"use strict";
process.env.TDSDESK_CACHE = process.env.TDSDESK_CACHE || "/dev/null";
const {load, HTML, TM_NAMES} = require("./harness");
const NAMES = ["num", "r2", "xesc", "esc", "MONTHS", "MONTHS3", "fmtDate", "tallyDate", "INR", "TDS", "TDS_FORMS", "TCS27EQ", "TDSFiled", "TDSInt", "TDSReg", "TDSMatch",
  "istParts", "p2ist", "istDay", "istToday"].concat(TM_NAMES);
const fails = [];
function ok(c, w){ console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails.push(w); }
const J = JSON.stringify;
const have = NAMES.filter(n => { try { load(HTML, [n]); return true; } catch (e){ return false; } });
["TDS", "TDSMatch", "tmLateInterest"].forEach(n => ok(have.includes(n), "the app has " + n));
const {ctx, x} = load(HTML, have);
ctx.S.books = {cid: "t", challans: [], alloc: {}}; ctx.saveBooks = () => {};
const T = x.TDS;
const row = (id, date, challan) => ({id, fy: T.fyOf ? T.fyOf(date) : "", q: "Q4", date, tds: 10000, party: "Buyer " + id, section: "206C1H", challan: challan || ""});
const ch = (id, date) => ({id, date, serial: id, bsr: "0510001", tax: 10000});
// the rows and challans of a 27EQ: TDS.interest reads them through formRows and challans
const run = (rows, chs, asOf) => { T.formRows = () => rows; T.challans = () => chs; return T.interest("", "", "27EQ", asOf).map(i => [i.kind, i.months, i.amount]); };

// A: 15-Feb-2025 to 10-Jun-2025. 2 months (Feb, Mar) x 1% x 10,000 = 200; 3 months (Apr, May, Jun) x 1.5% x 10,000 = 450
ok(T.monthsBetween("20250215", "20250610") === 5, "A. 15-Feb-2025 to 10-Jun-2025: 5 months (Feb, Mar, Apr, May, Jun)");
const a = run([row("a", "20250215", "ca")], [ch("ca", "20250610")]);
ok(J(a) === J([["pay", 5, 650]]), "A. collected 15-Feb-2025, paid 10-Jun-2025: 2 x 1% x 10,000 = 200 + 3 x 1.5% x 10,000 = 450 = 650 (" + J(a) + ")");
// B: 10-Jan-2025 to 20-Mar-2025: 3 months x 1% x 10,000 = 300
const b = run([row("b", "20250110", "cb")], [ch("cb", "20250320")]);
ok(J(b) === J([["pay", 3, 300]]), "B. collected 10-Jan-2025, paid 20-Mar-2025: 3 x 1% x 10,000 = 300 (" + J(b) + ")");
// C: 10-May-2025 to 20-Jul-2025: 3 months x 1.5% x 10,000 = 450
const c = run([row("c", "20250510", "cc")], [ch("cc", "20250720")]);
ok(J(c) === J([["pay", 3, 450]]), "C. collected 10-May-2025, paid 20-Jul-2025: 3 x 1.5% x 10,000 = 450 (" + J(c) + ")");
// the split on the entry: months at 1% before April 2025, the rest at 1.5%
{ T.formRows = () => [row("a", "20250215", "ca")]; T.challans = () => [ch("ca", "20250610")];
  const e = T.interest("", "", "27EQ")[0] || {};
  ok(e.months1 === 2 && e.rate === 1.5, "A. the entry says 2 of the 5 months at 1%, the rest at 1.5% (" + J([e.months1, e.months, e.rate]) + ")"); }
// a collection on 31-Mar-2025 paid 2-May-2025: Mar at 1%, Apr + May at 1.5% = 100 + 300 = 400
const d = run([row("d", "20250331", "cd")], [ch("cd", "20250502")]);
ok(J(d) === J([["pay", 3, 400]]), "A'. collected 31-Mar-2025, paid 02-May-2025: 1 x 1% x 10,000 = 100 + 2 x 1.5% x 10,000 = 300 = 400 (" + J(d) + ")");
// U: A not paid, to 10-Jun-2025
const un = run([row("u", "20250215")], [], "20250610");
ok(J(un) === J([["unpaid", 5, 650]]), "U. collected 15-Feb-2025, not paid, to 10-Jun-2025: 200 + 450 = 650 (" + J(un) + ")");
// TDS (26Q) is not touched: 1.5% on every month, before April 2025 or after
{ T.formRows = () => [Object.assign(row("t", "20250215", "ct"), {section: "194C"})]; T.challans = () => [ch("ct", "20250610")];
  const t = T.interest("", "", "26Q").filter(i => i.kind === "pay").map(i => [i.months, i.amount]);
  ok(J(t) === J([[5, 750]]), "26Q: TDS deducted 15-Feb-2025, paid 10-Jun-2025: 5 x 1.5% x 10,000 = 750, as before (" + J(t) + ")"); }

// T: the Interest screen's table
if (x.TDSMatch && x.TDSReg){
  T.formRows = () => [row("a", "20250215", "ca")]; T.challans = () => [ch("ca", "20250610")];
  let t = null; try { t = x.TDSMatch.interestTable("27EQ", "2024-25", "Q4"); } catch (e){ console.log("  (interestTable: " + e.message + ")"); }
  const r = t && t.rows[0];
  ok(r && r.months1 === 2 && r.int1 === 200 && r.months2 === 3 && r.int2 === 450 && r.interest === 650 && t.totals.interest === 650,
    "T. the Interest screen: 2 months at 1% = 200, 3 months at 1.5% = 450, interest 650 (" + J(r && [r.months1, r.int1, r.months2, r.int2, r.interest]) + ")");
}

// F: the reviewer's follow-up: a FILED 27EQ quarter with the split gets the calm note (TDSMatch.FILED_SPLIT) in place of
// the red "short" / "not allocated"; an unfiled one, or one with no split, none
if (x.TDSMatch && x.TDSReg && x.TDSMatch.FILED_SPLIT){
  const note = (rows, filed) => { T.formRows = () => rows; T.challans = () => [ch("ca", "20250610"), ch("cb", "20250320")];
    ctx.S.books.tdsFiled = filed ? {"2024-25|Q4|27EQ": {on: "20250715"}} : {};
    try { return x.TDSMatch.interestTable("27EQ", "2024-25", "Q4").filedNote; } catch (e){ return "ERR " + e.message; } };
  ok(/^Filed\. Interest now worked at 1% to March 2025 and 1\.5% after/.test(note([row("a", "20250215", "ca")], true)), "F. filed 27EQ, A split: the calm note");
  ok(note([row("a", "20250215", "ca")], false) === "", "F. unfiled 27EQ, A split: no note (the red short stays)");
  ok(note([row("b", "20250110", "cb")], true) === "", "F. filed 27EQ, B all before April 2025: no note");
  ctx.S.books.tdsFiled = {};
}

// W: tmCodeOf's words from the earliest and the latest month: Feb + Apr 2025 on one challan paid 10-Jun-2025
if (x.tmCodeOf){
  const rowBy = {f: {id: "f", date: "20250215", sec: "206C1H", tds: 10000}, p: {id: "p", date: "20250410", sec: "206C1H", tds: 10000}};
  const w = x.tmCodeOf({rule: "c", ids: ["f", "p"]}, {id: "c1", date: "20250610", sec: "206C1H"}, rowBy, []).warn;
  ok(/interest at 1% a month to March 2025 and 1\.5% a month/.test(w), "W. Feb + Apr 2025 paid 10-Jun-2025: \"1% a month to March 2025 and 1.5%\" (" + w + ")");
  const w2 = x.tmCodeOf({rule: "c", ids: ["p"]}, {id: "c1", date: "20250610", sec: "206C1H"}, rowBy, []).warn;
  ok(/interest at 1\.5% a month/.test(w2) && !/March 2025/.test(w2), "W. Apr 2025 alone: 1.5% (" + w2 + ")");
}

// S: the server's challan matcher (paise, whole rupees)
if (x.tmLateInterest){
  const s = (d, today) => x.tmLateInterest({date: d, tds: 10000}, today, 1) / 100;
  ok(s("20250215", "20250610") === 650 && s("20250110", "20250320") === 300 && s("20250510", "20250720") === 450,
    "S. tmLateInterest (TCS): A 650, B 300, C 450 (" + [s("20250215", "20250610"), s("20250110", "20250320"), s("20250510", "20250720")] + ")");
  ok(x.tmLateInterest({date: "20250215", tds: 10000}, "20250610", 1.5) === 75000, "S. TDS (1.5): 5 x 1.5% x 10,000 = 750, as before");
  ok(x.tmTcsRate("202502", "20250610") === "1% a month to March 2025 and 1.5%" && x.tmTcsRate("202501", "20250320") === "1%" && x.tmTcsRate("202505", "20250720") === "1.5%",
    "S. the words: \"interest at 1% a month to March 2025 and 1.5% a month\" for A, 1% for B, 1.5% for C");
}

console.log(fails.length ? "\nFAILED: " + fails.length : "\nall passed");
process.exit(fails.length ? 1 : 0);
