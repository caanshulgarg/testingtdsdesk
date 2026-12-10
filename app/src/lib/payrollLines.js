// The Payroll page's step 2, "How <month> goes to Tally" (next-fix-payroll-redesign; the owner, 10-Dec-2026: "basic dr,
// allowance dr and so on"): ONE table, a line per head of the month's sheet (each earning Dr, each deduction and the net Cr),
// each to its own Tally pay head or ledger. In Tally a pay head is a ledger, so the one table serves the payroll voucher
// (its pay heads and the payable) and the journal (its lines) alike: "Post as" changes nothing else. Saved per client
// (co.payrollLines: {head key: ledger}, in the table's order; co.payrollLinesInfo: {method, employer, out, by, at}); the night
// reads the same lines (server/_shared/dailyjournals.js payrollSettings, payrollHeads, linesJournal).
// Plain JavaScript with no globals: the page and the tests read the same functions.
import * as TP from "./tallyPayroll.js";
import { payrollHeads, lineClash, lineGroups, linesOf, pickLedger, withPayrollPins, ROLES, lineWords } from "../../../server/_shared/dailyjournals.js";
import { groupsOf, earningHead } from "../../../server/_shared/nightchecks.js";

export { payrollHeads, linesOf, lineWords };
const P = (x) => Math.round((Number(x) || 0) * 100);
const nk = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export const linesSaved = (co) => Object.keys(linesOf(co)).length > 0;
export const employerOn = (co) => !!(((co && co.payrollLinesInfo) || {}).employer);
// ctx: {heads: Tally's pay heads ({name: {type, stat}}: Payroll.data().heads), ledgers: the client's Tally ledgers (names),
// books (S.books: the ledgers' groups), inp (Daily Check's input, for the ledgers FinCom is certain of), rows, method}
// every ledger to offer: Tally's ledgers and its pay heads (a pay head is a ledger; FinCom's copy may list it apart)
export function allLedgers(ctx) {
  return Array.from(new Set([].concat(ctx.ledgers || [], Object.keys(ctx.heads || {})).filter((l) => String(l || "").trim())));
}
// the month's lines: the heads with their amounts (the employer's contributions only in a journal, when added)
export function headsOf(rows, o = {}) { return payrollHeads(rows, { employer: !!o.employer && o.method !== "tally" }); }
export function totalsOf(heads) {
  const dr = (heads || []).filter((h) => h.side === "dr").reduce((s, h) => s + P(h.amount), 0), cr = (heads || []).filter((h) => h.side === "cr").reduce((s, h) => s + P(h.amount), 0);
  return { dr: dr / 100, cr: cr / 100, ok: dr === cr && dr > 0 };
}

const ROLE_OF = { tds: "tds", pt: "profTax", pfEmp: "pf", esiEmp: "esi", net: "salaryPayable" };
// the table filled in before anyone picks: the lines saved for the client; else, so nobody picks again, the client's earlier
// picks (co.payHeadPlan for pay heads, co.payrollLedgers / co.payrollDedLedgers / co.payrollPayable for the journal), the
// pay heads FinCom matches (tallyPayroll payHeadPlan), the ledgers FinCom is certain of (pickLedger), a ledger named as the
// head; never one salary-expense ledger for several earnings (only for a month whose only earning is the gross or one head)
export function prefill(co, heads, ctx) {
  const saved = linesOf(co), all = allLedgers(ctx), has = (l) => !!l && all.includes(l), out = {};
  const plan = TP.payHeadPlan(ctx.rows || [], ctx.heads || {}, Object.assign({}, co.payHeadPlan || {})).plan;
  let inp = null; try { inp = ctx.inp ? withPayrollPins(ctx.inp) : null; } catch (e) { inp = null; }
  const sure = (role) => { if (!inp || !ROLES[role]) return ""; try { return pickLedger(role, inp).ledger || ""; } catch (e) { return ""; } };
  const jl = co.payrollLedgers || {}, dl = co.payrollDedLedgers || {}, tally = ctx.method === "tally", earnN = heads.filter((h) => h.kind === "earn").length;
  heads.forEach((h) => {
    const k = h.key, c = [];
    if (has(saved[k])) { out[k] = saved[k]; return; }
    if (h.kind === "earn") { c.push(plan[k], all.find((l) => nk(l) === nk(h.label))); if (earnN === 1) c.push(jl.salaryExpense, sure("salaryExpense")); }
    else if (h.kind === "ded") { const j = k.startsWith("ded:") ? dl[k.slice(4)] : jl[ROLE_OF[k]] || sure(ROLE_OF[k]); if (tally) c.push(plan[k], j); else c.push(j, plan[k]); }
    else if (h.kind === "net") c.push(co.payrollPayable, jl.salaryPayable, sure("salaryPayable"), all.find((l) => /salar(y|ies).*payable|payable.*salar/i.test(l)));
    else if (h.kind === "er") {
      const pf = k.startsWith("er:pf");
      if (h.side === "dr") c.push(all.find((l) => (pf ? /\b(e?pf|provident)\b/i : /\besic?\b/i).test(l) && /employer|contribution/i.test(l) && !/payable/i.test(l)));
      else c.push(out[pf ? "pfEmp" : "esiEmp"], (ctx.cur || {})[pf ? "pfEmp" : "esiEmp"], saved[pf ? "pfEmp" : "esiEmp"], jl[pf ? "pf" : "esi"]);
    }
    out[k] = c.find(has) || "";
  });
  return out;
}
const KIND_WORDS = { earn: "Earning pay heads and expense ledgers", ded: "Deduction pay heads and liability ledgers", net: "Salary payable and current liabilities", "er:dr": "Expense ledgers", "er:cr": "Liability ledgers" };
export const kindWords = (h) => KIND_WORDS[h.kind === "er" ? "er:" + h.side : h.kind];
// a head's choices: the right kind first (an earning: Tally's earning pay heads, then expense ledgers; a deduction: its
// deduction pay heads, then Duties & Taxes and current liabilities; the net: a ledger named like salary payable, then current
// liabilities), then every other ledger, offered as "Use X anyway (under its group)". -> {fit: [ledger], rest: [{ledger, under}]}
export function optionsFor(h, ctx) {
  const all = allLedgers(ctx), A = groupsOf(ctx.books || {}), gs = lineGroups(h), ph = ctx.heads || {};
  const inG = (l) => { try { return gs.some((g) => A.under(l, g)); } catch (e) { return false; } };
  let first = [];
  if (h.kind === "earn" || h.kind === "ded") first = TP.headsFor(h.key, ph, {}).fit.filter((l) => !(h.kind === "ded" && /payable\s*$/i.test(l) && !(ph[l] || {}).type));
  else if (h.kind === "net") first = all.filter((l) => ROLES.salaryPayable.name.test(l)).sort((a, b) => a.localeCompare(b));
  // a pay head of the other kind is never offered as the right kind, even when its group would say so
  const other = (l) => !!ph[l] && !first.includes(l) && (h.kind === "earn" || h.kind === "ded");
  const grp = all.filter((l) => !first.includes(l) && inG(l) && !other(l)).sort((a, b) => a.localeCompare(b));
  const fit = first.concat(grp);
  const under = (l) => { let p = []; try { p = A.path(l) || []; } catch (e) { p = []; } return p[0] || (ph[l] ? (ph[l].type || "Tally's pay heads") : "another group"); };
  return { fit, rest: all.filter((l) => !fit.includes(l)).sort((a, b) => a.localeCompare(b)).map((l) => ({ ledger: l, under: under(l) })) };
}
export const outsideOf = (h, ledger, ctx) => !!ledger && !optionsFor(h, ctx).fit.includes(ledger);
// what stops the table being saved or posted, in plain words ([] when nothing)
export function needsOf(heads, lines, ctx) {
  const w = [], all = allLedgers(ctx), L = lines || {};
  heads.filter((h) => !L[h.key]).forEach((h) => w.push("Pick the Tally ledger for " + h.label));
  heads.filter((h) => L[h.key] && all.length && !all.includes(L[h.key])).forEach((h) => w.push("“" + L[h.key] + "” (for " + h.label + ") is no longer in Tally: pick it again"));
  const c = lineClash(heads, L); if (c) w.push(c);
  const t = totalsOf(heads); if (!t.ok && heads.length) w.push("Debit " + inr2(t.dr) + " does not equal credit " + inr2(t.cr) + ": the sheet does not add up");
  heads.filter((h) => h.amount < 0).forEach((h) => w.push(h.label + " comes to less than nil for the month"));
  if (ctx.method === "tally" && Object.keys(ctx.heads || {}).length) heads.filter((h) => (h.kind === "earn" || h.kind === "ded") && L[h.key] && !(L[h.key] in ctx.heads))
    .forEach((h) => w.push("“" + L[h.key] + "” is not a pay head in Tally, and the payroll voucher needs one for " + h.label + " (or post as a journal)"));
  return w;
}
// the table as saved for this month: every head's ledger, the method and the employer's lines as saved
export function savedAs(co, heads, lines, method, employer) {
  const s = linesOf(co), info = co.payrollLinesInfo || {};
  return heads.length > 0 && heads.every((h) => s[h.key] && s[h.key] === (lines || {})[h.key]) && info.method === method && !!info.employer === !!employer;
}
// Save matching: the month's heads in the table's order, then the client's lines of heads not in this month (a bonus month's
// head kept for the next bonus month); out: the heads put on a ledger outside their kind ("Use X anyway")
export function saveLines(co, heads, lines, o = {}) {
  const old = linesOf(co), next = {}, info0 = co.payrollLinesInfo || {};
  heads.forEach((h) => { if (lines[h.key]) next[h.key] = lines[h.key]; });
  Object.keys(old).forEach((k) => { if (!(k in next) && !(k.startsWith("er:") && !o.employer)) next[k] = old[k]; });
  const out = heads.filter((h) => next[h.key] && o.outside && o.outside(h, next[h.key])).map((h) => h.key).concat([].concat(info0.out || []).filter((k) => next[k] && !heads.some((h) => h.key === k)));
  co.payrollLines = next;
  // (review of 1eca3c7b2) the employer's lines only for a journal: a payroll voucher has none
  co.payrollLinesInfo = { method: o.method || "", employer: !!o.employer && (o.method === "journal" || !!o.journalNow), out, by: o.by || "", at: o.at || new Date().toISOString() };
  return co;
}
export function inr2(v) {
  const n = Math.round((Number(v) || 0) * 100) / 100, neg = n < 0, [a, b] = Math.abs(n).toFixed(2).split(".");
  const s = a.length > 3 ? a.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + a.slice(-3) : a;
  return (neg ? "−" : "") + s + "." + b;
}

// ---------------------------------------------------------------- Step 1 without a sheet (the owner, 10-Dec-2026: "clients with
// very few employees have no salary sheet"): the by-hand table's columns, and "Same as last month"
const r2 = (x) => Math.round((Number(x) || 0) * 100) / 100;
// the pay heads this client uses, as the by-hand table's columns: the earnings and other deductions of the step 2 table, else
// Tally's earning pay heads (FinCom's copy), else Basic and HRA (TDS, PT, PF and ESI are columns of their own)
export function handHeads(co, pay) {
  const l = Object.keys(linesOf(co)), lab = (k) => k.replace(/^(earn|ded):/, "");
  let earn = l.filter((k) => k.startsWith("earn:")).map(lab), ded = l.filter((k) => k.startsWith("ded:")).map(lab);
  if (!earn.length) { const H = (pay && pay.heads) || {}; earn = Object.keys(H).filter((n) => earningHead(n, (H[n] || {}).type) && /earning/i.test(String((H[n] || {}).type || ""))).sort((a, b) => a.localeCompare(b)).slice(0, 8); }
  return { earn: earn.length ? earn : ["Basic", "HRA"], ded };
}
// the month to copy for ym: the last month kept with the books before it; else the client's last payroll voucher in FinCom's
// copy of Tally (Payroll.data(): its allocations by employee and pay head). -> {from: "kept" | "tally", ym, no, rows} | null
export function lastMonthOf(salary, ym, pay, monthOf) {
  const by = new Map();
  (salary || []).forEach((r) => { const m = monthOf(r); if (/^\d{6}$/.test(m) && m < ym) { if (!by.has(m)) by.set(m, []); by.get(m).push(r); } });
  const ms = Array.from(by.keys()).sort();
  if (ms.length) { const m = ms[ms.length - 1]; return { from: "kept", ym: m, no: "", rows: by.get(m) }; }
  const al = (pay && pay.allocs) || [], H = (pay && pay.heads) || {}, V = (pay && pay.vouchers) || {}, byV = new Map();
  al.forEach((a) => { if (a && a.guid && a.employee && a.head) { if (!byV.has(a.guid)) byV.set(a.guid, []); byV.get(a.guid).push(a); } });
  let best = null;
  byV.forEach((list, g) => {
    const day = String((V[g] || {}).day || list[0].day || "").replace(/-/g, "");
    if (!/^\d{8}$/.test(day) || day.slice(0, 6) >= ym || !list.some((a) => earningHead(a.head, (H[a.head] || {}).type))) return;
    if (!best || day > best.day) best = { g, day, list };
  });
  if (!best) return null;
  const emps = new Map();
  best.list.forEach((a) => {
    const n = String(a.employee).trim(), h = H[a.head] || {}, t = String(h.type || ""), st = String(h.stat || "") + " " + a.head, amt = Math.abs(Number(a.amt) || 0);
    if (!n || !amt || /employer|gratuity/i.test(t)) return;
    if (!emps.has(n)) emps.set(n, { name: n, earn: {}, ded: {}, tds: 0, profTax: 0, pf: 0, esi: 0 });
    const r = emps.get(n), add = (o, k) => { o[k] = r2((o[k] || 0) + amt); };
    if (earningHead(a.head, t)) add(r.earn, a.head);
    else if (/income\s*tax|\btds\b/i.test(st)) add(r, "tds"); else if (/professional/i.test(st)) add(r, "profTax");
    else if (/provident|\be?pf\b|pf account/i.test(st)) add(r, "pf"); else if (/state insurance|\besic?\b/i.test(st)) add(r, "esi"); else add(r.ded, a.head);
  });
  const rows = Array.from(emps.values()).map((r) => { const gross = r2(Object.values(r.earn).reduce((s, v) => s + v, 0)), other = r2(Object.values(r.ded).reduce((s, v) => s + v, 0));
    return Object.assign(r, { gross, otherDed: other, net: r2(gross - r.tds - r.profTax - r.pf - r.esi - other) }); }).filter((r) => r.gross > 0);
  return rows.length ? { from: "tally", ym: best.day.slice(0, 6), no: String((V[best.g] || {}).no || ""), rows } : null;
}

// the by-hand table's draft from month rows (a month kept, or copied): a column per earning and other deduction; a month with
// only a gross keeps it as the gross (never an earning called "Gross"), so its step 2 line stays the "gross" line
export function draftOfRows(rows) {
  const earn = Array.from(new Set((rows || []).flatMap((r) => Object.keys(r.earn || {})))), ded = Array.from(new Set((rows || []).flatMap((r) => Object.keys(r.ded || {}))));
  const s = (v) => (v == null || v === 0 || v === "" ? "" : String(v)), heads = { earn, ded };
  return { heads, t: (rows || []).length ? rows.map((r) => ({ name: r.name || "", code: r.code || "", days: s(r.days), earn: Object.fromEntries(earn.map((h) => [h, s((r.earn || {})[h])])), gross: earn.length ? "" : s(r.gross),
    ded: Object.fromEntries(ded.map((h) => [h, s((r.ded || {})[h])])), tds: s(r.tds), pt: s(r.profTax), pf: s(r.pf), esi: s(r.esi), net: s(r.net), pfEr: s(r.pfEr), esiEr: s(r.esiEr) })) : [{}] };
}
