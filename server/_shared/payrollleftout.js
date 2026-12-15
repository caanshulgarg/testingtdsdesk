// next-payroll-easy (the owner, 15-Dec-2026: "make more arrangement that payroll entries be posted easily"; a test voucher
// typed in Tally for November would have doubled one employee's salary): the employees of a month that Tally already has a
// PAYROLL VOUCHER for (one FinCom did not post), left out of the month's payroll voucher so their salary is not booked
// twice, and the people the person said to post beside it ("Include anyway"); and a salary JOURNAL the person said is not
// this month's salary (journals are never left out by FinCom itself: a journal naming one employee may carry everyone's
// salary). Kept on the client (co.payrollLeftOut, by month), read the same way by the Payroll page, its Approve
// (app/src/lib/payrollPost.js prepare) and the night's builder (dailyjournals.js tallyOne), so all three make the same
// voucher:
//   co.payrollLeftOut = {"202611": {out: [{name, vid, emps}], include: [{vid, name, emps} | {vid, journal: true}], by, at}}
// out: an employee on the sheet left out (name as on the sheet) because of Tally's payroll voucher vid; emps: every
// employee that voucher carries in Tally (its pay-head allocations), as read when the choice was made.
// (review of d43c2619a) Safe by construction:
//   - an out entry counts only while its vid is a live (not cancelled, not optional) payroll voucher of that month in the
//     books given (ctx.vouchers); a stale one (deleted in Tally, read again) is ignored
//   - a payroll voucher is passed over (no "salary already booked") only when EVERY employee it carries is out or
//     included by name; one carrying anyone else still stops the month, as before
//   - a journal is passed over only when the person answered it is not this month's salary (include {vid, journal})
// Plain JavaScript (the server's Deno and the app's Vite both import it).
export const keyOf = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
const inMonth = (d, ym) => String(d || "").replace(/-/g, "").slice(0, 6) === ym;
// ctx: {vouchers: the books' vouchers ({id, date, type, cancel, opt})}; without it no entry counts (nothing is passed over
// and nobody left out)
export function leftOutOf(c, ym, ctx) {
  const all = (c && (c.payrollLeftOut || c.leftOut)) || {}, m = (all && typeof all === "object" && all[ym]) || {};
  const V = new Map(((ctx && ctx.vouchers) || []).filter((v) => v && v.id != null && !v.cancel && !v.opt && inMonth(v.date, ym)).map((v) => [String(v.id), v]));
  const pv = (id) => { const v = V.get(String(id || "")); return !!v && /payroll/i.test(String(v.type || "")); };
  const list = (k) => (Array.isArray(m[k]) ? m[k] : []).filter((x) => x && typeof x === "object");
  // (each by name, and only someone that voucher carries)
  const carried = (x) => String(x.name || "").trim() && Array.isArray(x.emps) && x.emps.some((n) => keyOf(n) === keyOf(x.name));
  const out = list("out").filter((x) => carried(x) && pv(x.vid));
  const incP = list("include").filter((x) => !x.journal && carried(x) && pv(x.vid));
  const incJ = list("include").filter((x) => x.journal && V.has(String(x.vid || "")) && !pv(x.vid));
  const vouchers = new Set(), byV = new Map();
  out.concat(incP).forEach((x) => { const k = String(x.vid), e = byV.get(k) || { covered: new Set(), emps: new Set() };
    e.covered.add(keyOf(x.name)); (Array.isArray(x.emps) ? x.emps : []).forEach((n) => e.emps.add(keyOf(n))); byV.set(k, e); });
  byV.forEach((e, k) => { if (e.emps.size && Array.from(e.emps).every((n) => e.covered.has(n))) vouchers.add(k); });
  incJ.forEach((x) => vouchers.add(String(x.vid)));
  return { names: new Set(out.map((x) => keyOf(x.name))), vouchers, out, include: incP, journals: incJ };
}
// the month's choice as text, its keys in one order (the cloud's database keeps an object's keys in its own order)
export function leftOutSig(c, ym) {
  const all = (c && (c.payrollLeftOut || c.leftOut)) || {}, m = (all && all[ym]) || {};
  const one = (x) => [String(x.vid || ""), keyOf(x.name), x.journal ? "j" : "", (Array.isArray(x.emps) ? x.emps.map(keyOf).sort() : []).join(",")].join("|");
  const list = (k) => (Array.isArray(m[k]) ? m[k] : []).filter((x) => x && typeof x === "object");
  return JSON.stringify([list("out").map(one).sort(), list("include").map(one).sort()]);
}
