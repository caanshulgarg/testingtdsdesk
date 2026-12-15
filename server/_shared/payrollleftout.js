// next-payroll-easy (the owner, 15-Dec-2026: "make more arrangement that payroll entries be posted easily"; a test voucher
// typed in Tally for November would have doubled one employee's salary): the employees of a month that Tally already has a
// payroll entry for (a payroll voucher, or a journal to the salary payable, that FinCom did not post), left out of the
// month's payroll voucher so their salary is not booked twice, and the entries the person said to post the month beside
// ("Include anyway"). Kept on the client (co.payrollLeftOut, by month), read the same way by the Payroll page, its Approve
// (app/src/lib/payrollPost.js prepare) and the night's builder (dailyjournals.js tallyOne), so all three make the same
// voucher:
//   co.payrollLeftOut = {"202611": {out: [{name, vid, no, day, amount, kind}], include: [vid], by, at}}
// out: an employee on the sheet left out (name as on the sheet), because of Tally's entry vid; include: Tally's entries the
// person said are no reason to leave anyone out. Plain JavaScript (the server's Deno and the app's Vite both import it).
export const keyOf = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
// -> {names: Set of keyOf(name) left out, vouchers: Set of Tally entry ids to pass over when "salary already booked" is
// asked (those of the employees left out, and those included anyway), out: [...], include: [...]}
export function leftOutOf(c, ym) {
  const all = (c && (c.payrollLeftOut || c.leftOut)) || {}, m = (all && typeof all === "object" && all[ym]) || {};
  const out = (Array.isArray(m.out) ? m.out : []).filter((x) => x && String(x.name || "").trim());
  const include = (Array.isArray(m.include) ? m.include : []).map((x) => String(x || "")).filter(Boolean);
  return { names: new Set(out.map((x) => keyOf(x.name))), vouchers: new Set(out.map((x) => String(x.vid || "")).filter(Boolean).concat(include)), out, include };
}
// the same month's choice as text, its keys in one order (the cloud's database keeps an object's keys in its own order)
export function leftOutSig(c, ym) {
  const l = leftOutOf(c, ym);
  return JSON.stringify([l.out.map((x) => keyOf(x.name) + "|" + String(x.vid || "")).sort(), l.include.slice().sort()]);
}
