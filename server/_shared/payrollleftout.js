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
// (re-review of 1a7bf5a40, S1) a voucher's fingerprint as the books have it: its entries' count and the sum of their
// amounts (paise). A voucher altered in Tally since the choice (another employee added: the payable and pay heads move)
// no longer matches, and every choice about it is ignored until the person sees it again
export const fpOf = (v) => { const e = (v && Array.isArray(v.ent) ? v.ent : []); return e.length + ":" + e.reduce((t, x) => t + Math.abs(Math.round((Number(x && x.a) || 0) * 100)), 0); };
// (S3) a payroll voucher as dupGuard and payrollInTally take it: one paying an earning by employee in Tally's payroll read
// (ctx.allocs, the page), else (the night, which has no allocations) a voucher type naming payroll, salary or pay slip
const PAYTYPE = /payroll|salary|salaries|pay\s*slip/i;
// ctx: {vouchers: the books' vouchers ({id, date, type, cancel, opt, ent}), allocs: Tally's payroll allocations
// ({guid, employee, head}) when known, earn(head): an earning pay head}; without vouchers no entry counts (nothing is
// passed over and nobody left out). Who a voucher carries: its allocations now when known (the page, Approve), else the
// people saved with the choice, the voucher's fingerprint unchanged (the night)
export function leftOutOf(c, ym, ctx) {
  const all = (c && (c.payrollLeftOut || c.leftOut)) || {}, m = (all && typeof all === "object" && all[ym]) || {};
  const V = new Map(((ctx && ctx.vouchers) || []).filter((v) => v && v.id != null && !v.cancel && !v.opt && inMonth(v.date, ym)).map((v) => [String(v.id), v]));
  const al = (ctx && Array.isArray(ctx.allocs)) ? ctx.allocs : null, earn = (ctx && ctx.earn) || (() => true);
  const now = new Map();
  if (al) al.forEach((a) => { if (!a || !V.has(String(a.guid))) return; const k = String(a.guid), e = now.get(k) || { names: new Map(), earn: false };
    const n = keyOf(a.employee); if (n && !e.names.has(n)) e.names.set(n, String(a.employee).trim()); if (earn(a.head)) e.earn = true; now.set(k, e); });
  const pv = (id) => { const k = String(id || ""), v = V.get(k); if (!v) return false; const n = now.get(k); return n ? n.earn : PAYTYPE.test(String(v.type || "")); };
  const same = (x) => { const v = V.get(String(x.vid || "")); return !!v && String(x.fp || "") === fpOf(v); };
  const carriesNow = (x) => { const n = now.get(String(x.vid)); return n ? new Map(n.names) : new Map((Array.isArray(x.emps) ? x.emps : []).map((y) => [keyOf(y), String(y)])); };
  const list = (k) => (Array.isArray(m[k]) ? m[k] : []).filter((x) => x && typeof x === "object");
  // each by name, only someone that voucher carries now, the voucher as it was when chosen
  const ok = (x) => String(x.name || "").trim() && pv(x.vid) && same(x) && carriesNow(x).has(keyOf(x.name));
  const out = list("out").filter(ok);
  const incP = list("include").filter((x) => !x.journal && ok(x));
  const incJ = list("include").filter((x) => x.journal && V.has(String(x.vid || "")) && !pv(x.vid) && same(x));
  const vouchers = new Set(), byV = new Map(), partial = [];
  out.concat(incP).forEach((x) => { const k = String(x.vid), e = byV.get(k) || { covered: new Set(), carries: carriesNow(x) }; e.covered.add(keyOf(x.name)); byV.set(k, e); });
  byV.forEach((e, k) => { const left = Array.from(e.carries.entries()).filter(([n]) => !e.covered.has(n)).map(([, nm]) => nm);
    if (e.carries.size && !left.length) vouchers.add(k); else partial.push({ vid: k, no: String((V.get(k) || {}).no || ""), uncovered: left }); });
  incJ.forEach((x) => vouchers.add(String(x.vid)));
  return { names: new Set(out.map((x) => keyOf(x.name))), vouchers, out, include: incP, journals: incJ, partial };
}
// the month's choice as text, its keys in one order (the cloud's database keeps an object's keys in its own order)
export function leftOutSig(c, ym) {
  const all = (c && (c.payrollLeftOut || c.leftOut)) || {}, m = (all && all[ym]) || {};
  const one = (x) => [String(x.vid || ""), keyOf(x.name), x.journal ? "j" : "", String(x.fp || ""), (Array.isArray(x.emps) ? x.emps.map(keyOf).sort() : []).join(",")].join("|");
  const list = (k) => (Array.isArray(m[k]) ? m[k] : []).filter((x) => x && typeof x === "object");
  return JSON.stringify([list("out").map(one).sort(), list("include").map(one).sort()]);
}
