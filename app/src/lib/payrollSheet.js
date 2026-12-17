// Flexible payroll (next-payroll, docs/PAYROLL.md): any salary sheet layout, read by a saved rule after the AI has studied
// it ONCE and the owner confirmed the mapping; an employee-by-employee entry form; the checks every row must pass; and
// which way the company books salary (a journal, or Tally's Payroll). Plain JavaScript with no globals, so the page and
// the tests (Node) run the same file. A new module, not 17-24q.js (the imports fix track owns TDS24Q's reader).
//
//   readGrid(file | text)        -> {grid, sheet}: CSV (quoted cells, commas inside quotes) or the first sheet of an Excel
//   headRow(grid)                -> the header row's index (it may sit a few rows down, under a title)
//   fingerprint(head, sheet)     -> "p…": the layout's key (the normalised header names, their count, the sheet's name)
//   findRule(head, sheet, rules) -> the client's saved rule for this exact layout, or null (a new or changed layout)
//   matchRule(head, sheet, mine, firm) -> {rule, how, from, added}: the client's rule first, then the firm's; the very
//                                   layout ("rule"), or one whose every mapped column is still there by name ("near",
//                                   the new columns named in added); null when none fits
//   readBook(file)               -> {sheets: [{n, grid}], sheet}: every worksheet with rows (the chooser picks one)
//   samples(head, rows)          -> what the AI is shown: the header and AT MOST 3 rows, names, PANs, codes, e-mails,
//                                   phones and account numbers masked (figures and dates kept, to tell days from amounts)
//   propose(head, rows, ai)      -> the AI's mapping (ai = SheetAI.map, the firm's assistant "sheet_map", side "payroll"),
//                                   checked: only the sheet's own columns, one field a column
//   guess(head)                  -> a mapping by column names only, for the owner to finish when the AI is not available
//   makeRule(head, sheet, m, by) -> the rule to save (per client: co.payrollFormats)
//   apply(rule, grid, hi, o)     -> {rows, skipped, months}: the RULE alone reads every row (no AI)
//   check(rows)                  -> per employee: gross = earnings (when the heads are mapped) and gross = net + deductions,
//                                   to the paisa; the totals
//   builderRows(rows)            -> the rows as Daily Check's payroll builder (server/_shared/dailyjournals.js payrollOne)
//                                   reads them, or why the journal cannot be made from them
//   detectMethod(b)              -> "tally" | "journal" | "" from the books (payroll entries, employees, salary journals),
//                                   for the owner to confirm
// The AI never decides a figure: it says which column is which; FinCom's own rules read the figures.

import { tabKey, tabKeyWas, headSet, overlap, FIRM_NEAR, CLOSEST } from "./layoutKeys.js";
import { sheetMonth } from "../../../server/_shared/nightchecks.js";
// FinCom's own salary format's workbook: its salary sheet found by the hidden marker
import { dataSheet, isMarker } from "./upTemplates.js";

export const FIELDS = [
  ["name", "Employee name"], ["code", "Employee code"], ["pan", "PAN"], ["days", "Days paid"], ["month", "Month"], ["date", "Pay date"],
  ["gross", "Gross pay"], ["tds", "TDS (income tax)"], ["pt", "Professional tax"], ["pfEmp", "PF (employee)"], ["pfEr", "PF (employer)"],
  ["esiEmp", "ESI (employee)"], ["esiEr", "ESI (employer)"], ["net", "Net pay"],
];
export const SINGLE = FIELDS.map((f) => f[0]);
export const FIELD_WORDS = Object.fromEntries(FIELDS);
// the deductions out of the employee's pay (the employer's PF and ESI are not)
export const DED_FIELDS = ["tds", "pt", "pfEmp", "esiEmp"];
export const MAX_SAMPLE_ROWS = 3;

const P = (x) => Math.round((Number(x) || 0) * 100);
const R = (p) => p / 100;
// (30-Nov-2026) half a paisa rounds away from nought the same every time (1.005 -> 1.01; plain Math.round of 1.005 * 100
// gives 100): every figure read from a sheet or typed in is to the paisa from here on
const half = (x) => { const n = Number(x) || 0; return Math.sign(n) * Math.round(Number((Math.abs(n) * 100).toFixed(6))); };
const r2 = (x) => R(half(x));
export const paise = (v) => r2(amount(v));
export const norm = (h) => String(h == null ? "" : h).toLowerCase().replace(/[^a-z0-9%]+/g, "");
const MON = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const lastDay = (ym) => ym.slice(0, 4) + "-" + ym.slice(4, 6) + "-" + String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(4, 6), 0)).getUTCDate()).padStart(2, "0");
export const monLabel = (ym) => (ym ? MON[+ym.slice(4, 6) - 1].replace(/^./, (c) => c.toUpperCase()) + " " + ym.slice(0, 4) : "");
const hash = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };

// ---------------------------------------------------------------- reading the file
// a CSV line by line, with quoted cells ("1,23,456.00", "Kumar, Ravi") and doubled quotes; tab-separated too
export function parseCsv(text) {
  const t = String(text || "").replace(/^﻿/, ""), first = t.split(/\r?\n/)[0] || "";
  const sep = first.includes("\t") && !first.includes(",") ? "\t" : first.split(";").length > first.split(",").length ? ";" : ",";
  const out = []; let row = [], cell = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; continue; }
    if (c === '"' && cell === "") { q = true; continue; }
    if (c === sep) { row.push(cell); cell = ""; continue; }
    if (c === "\n" || c === "\r") { if (c === "\r" && t[i + 1] === "\n") i++; row.push(cell); out.push(row); row = []; cell = ""; continue; }
    cell += c;
  }
  if (cell !== "" || row.length) { row.push(cell); out.push(row); }
  return out.filter((r) => r.some((c) => String(c).trim() !== ""));
}
// a file (the page) or a text (tests): CSV / TSV as text, Excel by the page's own XLSX (ensureXlsx, loaded on demand)
export async function readGrid(file, xlsx) {
  if (typeof file === "string") return { grid: parseCsv(file), sheet: "" };
  if (/\.(xlsx|xls)$/i.test(file.name || "")) {
    const X = xlsx || (typeof globalThis.ensureXlsx === "function" ? (await globalThis.ensureXlsx(), globalThis.XLSX) : globalThis.XLSX);
    if (!X) throw new Error("Excel files cannot be read here. Save the sheet as CSV.");
    const wb = X.read(await file.arrayBuffer(), { type: "array", cellDates: true }), name = wb.SheetNames[0];
    return { grid: X.utils.sheet_to_json(wb.Sheets[name], { header: 1, raw: true, defval: "" }), sheet: name };
  }
  return { grid: parseCsv(await file.text()), sheet: "" };
}
// an amount as the office writes it: 1,23,456.50 (Indian commas), ₹ / Rs., (1,234) or 1,234- negative, "-" or "nil" none
export function amount(v) {
  if (typeof v === "number") return isFinite(v) ? v : 0;
  let s = String(v == null ? "" : v).trim();
  if (!s || /^(-+|nil|na|n\/a)$/i.test(s)) return 0;
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (/\/-$/.test(s)) s = s.slice(0, -2).trim();          // 1,200/- (rupees, as written on Indian sheets)
  else if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); }
  s = s.replace(/^(rs\.?|inr|₹)\s*/i, "");
  // (review) not amounts: digits split by a space ("98765 43210", a phone number) and a decimal comma ("1.200,00")
  if (/\d\s+\d/.test(s) || (s.includes(".") && s.lastIndexOf(",") > s.lastIndexOf("."))) return 0;
  s = s.replace(/[,\s₹]/g, "");
  if (/^-/.test(s)) { neg = !neg; s = s.slice(1); }
  if (!/^\d*\.?\d+$/.test(s)) return 0;
  const n = Number(s);
  return neg ? -n : n;
}
// a cell that holds an amount FinCom can read (or nothing): "see note" is not, and is never read as nil
export function amountOk(v) {
  if (v == null || typeof v === "number") return v == null || isFinite(v);
  const s = String(v).trim();
  return !s || /^(-+|nil|na|n\/a)$/i.test(s) || amount(s) !== 0 || /^[(]?\s*(rs\.?|inr|₹)?\s*[0.,\s]+[)]?(\/-|-)?$/i.test(s);
}
// (the owner, 09-Dec-2026: a sheet with Basic, Special Allowance, HRA and Total twice, the monthly rate and then what was
// earned for the days paid) a heading that comes again is told apart: "Basic", then "Basic (2)", so each column is its
// own, for the person, the AI and the saved layout alike (one name for two columns had them read and chosen as one)
export function uniqHead(row) {
  const seen = {};
  return (row || []).map((h) => {
    const t = String(h == null ? "" : h).trim(), k = norm(t);
    if (!k) return h == null ? "" : h;
    seen[k] = (seen[k] || 0) + 1;
    return seen[k] > 1 ? t + " (" + seen[k] + ")" : h;
  });
}
// the header row: the first of the first 15 rows with three or more words, most of its cells not figures
export function headRow(grid) {
  for (let i = 0; i < Math.min(15, grid.length); i++) {
    const r = (grid[i] || []).map((c) => String(c == null ? "" : c).trim()), words = r.filter((c) => /[a-z]/i.test(c) && !/^[\d,.\-()₹\s]+$/.test(c));
    if (words.length >= 3 && words.length >= r.filter(Boolean).length * 0.6) return i;
  }
  return 0;
}
// (review 8) the tab's name without its month ("Oct 2026", "Salary_October", "NOV-26", any case): a monthly tab is the
// same layout every month, so its saved rule is used again
// (tabKey: layoutKeys.js, shared with the registers' and the bank's layout memory)
export { tabKey };
export function fingerprint(head, sheet) {
  const names = (head || []).map(norm);
  return "p" + hash(names.join("|") + "#" + names.length + "#" + tabKey(sheet));
}
// the key rules were saved under before (the tab's name with its month)
const fingerprintWas = (head, sheet) => { const names = (head || []).map(norm), sh = String(sheet || "").toLowerCase().replace(/\d+/g, "#").replace(/[^a-z#]+/g, ""); return "p" + hash(names.join("|") + "#" + names.length + "#" + sh); };
// a known layout: the very same fingerprint, nothing less. A moved, added, renamed or removed column is a new layout,
// and the AI studies it again (the owner's rule)
// (and the key of 24-Nov-2026 to 09-Dec-2026: a month taken out of the tab's name wherever its letters stood)
const fingerprintMid = (head, sheet) => { const names = (head || []).map(norm); return "p" + hash(names.join("|") + "#" + names.length + "#" + tabKeyWas(sheet)); };
export function findRule(head, sheet, rules) {
  const live = (rules || []).filter((r) => r && !r.deleted);
  for (const fp of [fingerprint(head, sheet), fingerprintMid(head, sheet), fingerprintWas(head, sheet)]) { const r = live.find((x) => x.fp === fp); if (r) return r; }
  return null;
}

// (the owner, 17-Dec-2026: the November sheet's layout, saved, asked to be saved again for October) what a heading is month
// to month: a date (an attendance column a day: "Thu Oct 01 2026...", 01-Oct-2026) is no column of the layout, and a month
// named in a heading ("Leave Balance (till Nov)", "Nov salary increment") is left out, so next month's is the same column
const MONS = "jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?";
const DATE_HEADS = [new RegExp("^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*,?\\s*(?:" + MONS + ")\\s*\\d{1,2}\\s*\\d{4}"), /^\d{4}-\d{2}-\d{2}(?:t[\d:.]+z?)?$/,
  /^\d{1,2}[-/.]\d{1,2}(?:[-/.]\d{2,4})?$/, new RegExp("^(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s*\\d{1,2}(?:st|nd|rd|th)?(?:[-\\s./']*(?:" + MONS + ")(?:[-\\s./',]*\\d{2,4})?)?$"), new RegExp("^\\d{1,2}(?:st|nd|rd|th)?[-\\s./']*(?:" + MONS + ")(?:[-\\s./',]*\\d{2,4})?$"), new RegExp("^(?:" + MONS + ")[-\\s./']*\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s*\\d{4})?$")];
export function dateHead(h) {
  if (h instanceof Date) return true;
  if (typeof h === "number") return h > 20000 && h < 80000;   // an Excel date as a number
  const s = String(h == null ? "" : h).trim().toLowerCase();
  return !!s && DATE_HEADS.some((re) => re.test(s));
}
const MONTH_WORD = new RegExp("(^|[^a-z])(?:" + MONS + ")(?:[-\\s./']*(?:\\d{4}|\\d{2})(?!\\d))?(?=[^a-z]|$)", "g");
// a heading as the layout knows it, any month: "" for a date or a blank
export function headKey(h) {
  if (dateHead(h)) return "";
  let s = String(h == null ? "" : h).toLowerCase(), t;
  while ((t = s.replace(MONTH_WORD, "$1")) !== s) s = t;
  return norm(s.replace(/(^|\D)(?:19|20)\d{2}(?!\d)/g, "$1"));
}
// a saved rule's own keys (from its headings as written; a rule saved with no labels, from its names)
const keyOfRule = (r, n) => { const i = ((r && r.headers) || []).indexOf(n), l = i >= 0 ? ((r.labels || [])[i]) : null; return l != null ? headKey(l) : dateHead(n) ? "" : n; };
const keysOfRule = (r) => headSet(((r && r.headers) || []).map((n) => keyOfRule(r, n)));
const labelOf = (r, n) => { const i = ((r && r.headers) || []).indexOf(n); return String(((r && r.labels) || [])[i] || n).replace(/ \(\d+\)$/, ""); };
// where each column a rule reads is in this sheet: by its very name, else by its name with the month left out, and only
// when one column of the sheet is that (two that could be it: neither, the person chooses) -> {to: {saved: sheet's}, missing}
// (never a column read into a wrong pay head: a mapped column not found is missing, and no saved layout reads the sheet)
function placeOn(r, head) {
  const names = (head || []).map(norm), keys = (head || []).map(headKey), saved = new Set((r && r.headers) || []), to = {}, missing = [], taken = new Set();
  // (review of 2b88716ce) a heading found by its name without the month only when both it and the saved one carry a month
  // or year ("Salary Nov 2026" is never "Salary"); and where the sheet, or the saved sheet, has two or more columns of that
  // name but for the month ("Oct increment", "Nov increment"; "TDS (Nov)", "TDS (Dec)"), only the very same columns by
  // name: else none is placed, as one could take the other's pay head with the totals still adding up
  const dated = (l) => l != null && !dateHead(l) && headKey(l) !== norm(l);
  const savedLabel = (n) => { const i = ((r && r.headers) || []).indexOf(n); return i >= 0 ? (r.labels || [])[i] : null; };
  Array.from(new Set(ruleCols(r))).forEach((n) => {
    const k = keyOfRule(r, n);
    const sibSaved = k ? ((r && r.headers) || []).filter((x) => keyOfRule(r, x) === k) : [], sibSheet = k ? names.filter((x, i) => x && keys[i] === k) : [];
    if (sibSaved.length >= 2 || sibSheet.length >= 2) {
      const same = sibSaved.length === sibSheet.length && sibSaved.every((x) => sibSheet.includes(x));
      if (same && names.includes(n)) { to[n] = n; taken.add(n); } else missing.push(n);
      return;
    }
    if (names.includes(n)) { to[n] = n; taken.add(n); return; }
    const at = sibSheet.filter((x) => !saved.has(x) && dated((head || [])[names.indexOf(x)]));
    if (dated(savedLabel(n)) && at.length === 1 && !taken.has(at[0])) { to[n] = at[0]; taken.add(at[0]); } else missing.push(n);
  });
  return { to, missing };
}
// the rule as it reads this sheet: its columns by this sheet's names, each read under the name it was saved with (so the
// pay head stays the one saved, "Nov salary increment" in October too); the rule itself when nothing moved
function ruleOn(r, head, to) {
  if (Object.keys(to).every((n) => to[n] === n)) return r;
  const t = (n) => to[n] || n, names = (head || []).map(norm), from = {};
  Object.keys(to).forEach((n) => { from[to[n]] = n; });
  const labels = (head || []).map((h, i) => (from[names[i]] ? labelOf(r, from[names[i]]) : saved(r, names[i]) || String(h == null ? "" : h).trim()));
  const earnAs = {}; Object.entries(r.earnAs || {}).forEach(([k, v]) => { earnAs[t(k)] = v; });
  return Object.assign({}, r, { map: Object.fromEntries(Object.entries(r.map || {}).map(([f, n]) => [f, t(n)])), earn: (r.earn || []).map(t), ded: (r.ded || []).map(t), earnAs, headers: names, labels });
}
const saved = (r, n) => { const i = ((r && r.headers) || []).indexOf(n); return i >= 0 ? (r.labels || [])[i] : null; };

// (the owner, 09-Dec-2026: "if one salary sheet has been uploaded, next time FinCom should take the same fields") a column
// added or one not used moved is no new layout: a rule whose every mapped column (its fields, earnings and deductions) is
// still in the sheet by name reads it, and the columns it does not read are named. The client's own rules first, then the
// firm's (what a column means is learnt once for the firm; the pay heads in Tally stay the client's: co.payHeadPlan)
// (17-Dec-2026) "by name": the month in a heading left out; the day-of-the-month columns are no columns (nor named as new)
export const ruleCols = (r) => Object.values((r && r.map) || {}).concat((r && r.earn) || [], (r && r.ded) || []).filter(Boolean);
// a rule that can read a sheet: the employee's name and a pay column (gross, net or an earning), every one still here
const payable = (r) => !!(r && r.map && r.map.name && (r.map.gross || r.map.net || (r.earn || []).length));
export function matchRule(head, sheet, mine, firm) {
  const live = (l) => (l || []).filter((r) => r && !r.deleted);
  const keys = (head || []).map(headKey), has = headSet(keys);
  const labels = (head || []).map((h) => String(h == null ? "" : h).trim()), names = (head || []).map(norm);
  const added = (r, to) => { const ks = keysOfRule(r), used = new Set(Object.values(to)); return keys.map((k, i) => (k && !ks.has(k) && !used.has(names[i]) ? labels[i] : "")).filter(Boolean); };
  const like = (r) => overlap(has, keysOfRule(r)).pct;
  // (review of d2663d70e) the client's own first, then the firm's: the very layout, then a near one. A near rule needs the
  // name and a pay column, every mapped column still here by name; the firm's (saved from other clients) also 90% of the
  // heading names the same, so two layouts with like headings are never taken for each other
  const near = (l, firmWide) => live(l).map((r) => ({ r, p: placeOn(r, head) })).filter(({ r, p }) => payable(r) && !p.missing.length && (!firmWide || like(r) >= FIRM_NEAR))
    .sort((a, b) => like(b.r) - like(a.r) || String(b.r.at || "").localeCompare(String(a.r.at || "")))[0];
  for (const [from, l, firmWide] of [["client", mine, false], ["firm", firm, true]]) {
    const r = findRule(head, sheet, live(l));
    if (r) return { rule: r, how: "rule", from, added: [] };
    const n = near(l, firmWide);
    if (n) return { rule: ruleOn(n.r, head, n.p.to), how: "near", from, added: added(n.r, n.p.to) };
  }
  return null;
}
// no saved rule reads this sheet: the closest one (85% of the heading names the same, the client's or the firm's; the
// client's own also when its name column and half its columns are here), to start the mapping from instead of asking the
// AI, with the columns it reads that this sheet does not have named -> {rule, same, of, missing: [headings]} or null
export function closestRule(head, mine, firm) {
  const has = headSet((head || []).map(headKey)), own = new Set(mine || []);
  return (mine || []).concat(firm || []).filter((r) => r && !r.deleted && Array.isArray(r.headers))
    .map((r) => { const p = placeOn(r, head), cols = Array.from(new Set(ruleCols(r))); return Object.assign({ rule: r, p, cols }, overlap(has, keysOfRule(r))); })
    .filter((x) => x.pct >= CLOSEST || (own.has(x.rule) && x.rule.map && x.p.to[x.rule.map.name] && x.cols.length - x.p.missing.length >= x.cols.length / 2))
    .sort((a, b) => b.pct - a.pct || a.p.missing.length - b.p.missing.length)
    .map((x) => ({ rule: x.rule, same: x.same, of: x.of, pct: x.pct, missing: x.p.missing.map((n) => labelOf(x.rule, n)) }))[0] || null;
}
// the firm's name for a layout: its first headings and how many columns, never the uploaded file's or the tab's name (either
// may carry a client's name)
export function layoutName(head) {
  const l = (head || []).map((h) => String(h == null ? "" : h).trim()).filter((h) => norm(h));
  return "Salary sheet: " + l.slice(0, 3).join(", ") + (l.length > 3 ? "…" : "") + " (" + l.length + " columns)";
}
// a rule's mapping, as the mapping step shows it, on this sheet's columns (those it still has; a heading with another
// month in it found as the one saved)
export function ruleMapping(rule, head) {
  const { to } = placeOn(rule, head), keep = (n) => n && to[n];
  const map = {}; Object.entries(rule.map || {}).forEach(([f, n]) => { if (keep(n)) map[f] = to[n]; });
  const earn = (rule.earn || []).filter(keep).map((n) => to[n]), earnAs = {};
  (rule.earn || []).filter(keep).forEach((n) => { if ((rule.earnAs || {})[n]) earnAs[to[n]] = rule.earnAs[n]; });
  return { map, earn, ded: (rule.ded || []).filter(keep).map((n) => to[n]), earnAs, why: {}, ai: false };
}
// every worksheet of an Excel with rows (a CSV: its one grid); the likeliest first is chosen by the page (SheetImport.pickSheet)
export async function readBook(file, xlsx) {
  if (typeof file !== "string" && /\.(xlsx|xls)$/i.test(file.name || "")) {
    const X = xlsx || (typeof globalThis.ensureXlsx === "function" ? (await globalThis.ensureXlsx(), globalThis.XLSX) : globalThis.XLSX);
    if (!X) throw new Error("Excel files cannot be read here. Save the sheet as CSV.");
    const wb = X.read(await file.arrayBuffer(), { type: "array", cellDates: true });
    const every = wb.SheetNames.map((n) => ({ n, grid: X.utils.sheet_to_json(wb.Sheets[n], { header: 1, raw: true, defval: "" }) }));
    // FinCom's own salary format (upTemplates.js): its salary sheet, by its hidden marker (How to fill is no sheet to choose)
    const own = dataSheet(every, "payroll");
    if (own) return { sheets: [own], fincom: true };
    const sheets = every.filter((x) => !isMarker(x) && x.grid.filter((r) => (r || []).some((c) => String(c == null ? "" : c).trim() !== "")).length > 1);
    return { sheets: sheets.length ? sheets : [{ n: wb.SheetNames[0], grid: X.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]], { header: 1, raw: true, defval: "" }) }] };
  }
  const g = await readGrid(file, xlsx);
  return { sheets: [{ n: g.sheet, grid: g.grid }] };
}

// ---------------------------------------------------------------- what the AI is shown, and its answer checked
// (review 8, re-review 8) every date masked to DATE_n (a birth, joining or pay date: "01-01-1990" too); a month kept only
// in the pay month / period column ("Oct-2026", "10/2026", a date of the 1st there as 2026-10). An account, phone or UAN of
// 9 digits or more (spaces, dashes and dots aside) masked; the figures rounded to two significant digits (a salary is
// never sent as it is; a day count up to 31 kept, to tell days from amounts)
export function roundFigure(s) {
  const n = amount(s);
  if (!n) return String(s).trim();
  const a = Math.abs(n);
  if (a <= 31) return String(Math.round(n * 2) / 2);
  const k = Math.pow(10, Math.max(0, Math.floor(Math.log10(a)) - 1));
  return String((n < 0 ? -1 : 1) * Math.round(a / k) * k);
}
export const isMonthColumn = (h) => /^(pay|salary|wage)?(month|period|monthyear|forthemonth|salarymonth|paymonth|payperiod)$/.test(norm(h)) || /^(month|period)of/.test(norm(h));
export function samples(head, rows) {
  const toks = new Map(), tok = (kind, v) => { const k = kind + "|" + v; if (!toks.has(k)) toks.set(k, kind + "_" + (Array.from(toks.keys()).filter((x) => x.startsWith(kind + "|")).length + 1)); return toks.get(k); };
  const monthCol = (head || []).map(isMonthColumn);
  const MONTH_ONLY = new RegExp("^(" + MON.join("|") + ")[a-z]*[-\\s'/]*\\d{2,4}$|^\\d{1,2}[-/]\\d{4}$|^\\d{4}[-/]\\d{1,2}$", "i");
  const cell = (v, i) => {
    const mc = monthCol[i];
    if (v instanceof Date) { const t = isNaN(v) ? "" : v.getFullYear() + "-" + String(v.getMonth() + 1).padStart(2, "0") + "-" + String(v.getDate()).padStart(2, "0"); return mc ? t.slice(0, 7) : tok("DATE", t); }
    let s = String(v == null ? "" : v).trim();
    if (!s) return "";
    if (/^[A-Z]{5}\d{4}[A-Z]$/i.test(s)) return tok("PAN", s.toUpperCase());
    if (/@/.test(s)) return tok("EMAIL", s);
    if (/^\+?\d{9,}$/.test(s.replace(/[\s\-./]/g, "")) && !/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(s) && !/\.\d{1,2}$/.test(s)) return tok("NUMBER", s);   // a phone, an account, a UAN
    const full = /^\d{1,4}[-\/.]\d{1,2}[-\/.]\d{1,4}$/.test(s) || /^\d{1,2}[-\s]?[a-z]{3,9}[-\s']*\d{2,4}$/i.test(s);
    if (full || MONTH_ONLY.test(s)) {
      if (!mc) return tok("DATE", s);                                                                    // any date outside the pay month column
      if (!full) return s;                                                                                // the pay month
      const m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.]\d{1,2}$/) || s.match(/^\d{1,2}[-\/.](\d{1,2})[-\/.](\d{4})$/);
      return m ? (m[1].length === 4 ? m[1] + "-" + m[2].padStart(2, "0") : m[2] + "-" + m[1].padStart(2, "0")) : tok("DATE", s);
    }
    if (/^[A-Z]{1,5}[-\/]?\d{1,6}$/i.test(s)) return tok("CODE", s.toUpperCase());                     // an employee code
    if (/^[\d,.\-()₹\s]+$/.test(s) || /^(rs\.?|inr|₹)/i.test(s)) return roundFigure(s);                 // a figure, rounded
    return tok("TEXT", s);                                                                               // a name, a department, a bank
  };
  return { head: head.map((h) => String(h == null ? "" : h)), rows: (rows || []).filter((r) => (r || []).some((c) => String(c == null ? "" : c).trim())).slice(0, MAX_SAMPLE_ROWS).map((r) => (r || []).map((c, i) => cell(c, i))) };
}
// the answer: {map: {field: header}, earn: [header], ded: [header], why}; only the sheet's own headers, one field a column,
// a column in at most one place
export function cleanMapping(r, head) {
  const names = head.map(norm), byName = (c) => { const i = typeof c === "number" ? c : names.indexOf(norm(c)); return i >= 0 && names[i] ? names[i] : ""; };
  const map = {}, used = new Set();
  Object.entries((r && r.map) || {}).forEach(([f, c]) => { const n = byName(c); if (!SINGLE.includes(f) || !n || used.has(n)) return; map[f] = n; used.add(n); });
  // (17-Dec-2026) a total of the sheet's is never proposed as an earning or a deduction
  const list = (a) => (Array.isArray(a) ? a : []).map(byName).filter((n) => n && !used.has(n) && (used.add(n), true));
  let earn = list(r && r.earn), ded = list(r && r.ded);
  // (17-Dec-2026) a total of the sheet's is never proposed as an earning or a deduction beside others of its kind
  const tot = totalsIn({ map, earn, ded }, (n) => head[names.indexOf(n)]), off = (n) => !tot.some((t) => t.n === n);
  earn = earn.filter(off); ded = ded.filter(off);
  const why = {}; Object.entries((r && r.why) || {}).forEach(([f, w]) => { if (map[f] || f === "earn" || f === "ded") why[f] = String(w || "").slice(0, 80); });
  return { map, earn, ded, why };
}
// (24-Nov-2026, as next-fix-zoho-sales-sheet found for registers: the assistant reads at most 80 columns) a wide sheet
// sends the columns with a value in the sample rows or a name FinCom knows first, at most AI_COLS, in their order
export const AI_COLS = 80;
export function forAi(head, rows) {
  const all = (head || []).map((_, i) => i);
  if (all.length <= AI_COLS) return all;
  const body = (rows || []).filter((r) => (r || []).some((c) => String(c == null ? "" : c).trim())).slice(0, MAX_SAMPLE_ROWS);
  const named = (i) => Object.values(NAMES).some((ps) => ps.some((p) => p.test(norm(head[i])))) || EARN.test(norm(head[i])) || DED.test(norm(head[i]));
  const valued = (i) => body.some((r) => String((r || [])[i] == null ? "" : r[i]).trim() !== "");
  const score = (i) => (named(i) ? 0 : 2) + (valued(i) ? 0 : 1) + (String(head[i] == null ? "" : head[i]).trim() ? 0 : 4);
  return all.slice().sort((a, b) => score(a) - score(b) || a - b).slice(0, AI_COLS).sort((a, b) => a - b);
}
export async function propose(head, rows, ai) {
  if (typeof ai !== "function") throw new Error("FinCom's AI help is not available here: map the columns yourself.");
  const pick = forAi(head, rows), s = samples(pick.map((i) => head[i]), (rows || []).map((r) => pick.map((i) => (r || [])[i])));
  const r = await ai({ head: s.head, rows: s.rows, side: "payroll", fields: SINGLE.concat(["earn", "ded"]) });
  const m = cleanMapping(r, head);
  // an answer that names no column (cut short, or not read) is said, never shown as the AI's mapping
  if (!Object.keys(m.map).length && !m.earn.length && !m.ded.length) throw new Error("FinCom's AI gave no columns for this layout: the columns found by their names are shown.");
  return Object.assign(m, { cost: (r && r.cost) || null, ai: true });
}
// by names only (no AI): what the office usually calls each column. "Date of birth / joining / leaving" is never the pay
// date, and a total or "net" column never an earning
const NAMES = {
  name: [/^(employee|emp|staff)?name$/, /^nameofemployee$/, /^employee$/, /^staffname$/],
  code: [/^(emp|employee|staff)?(code|id|no)$/, /^ecode$/], pan: [/^pan/, /pan$/],
  days: [/^(days|paiddays|dayspaid|daysworked|workingdays|presentdays|attendance)$/],
  month: [/^(month|salarymonth|period|payperiod|monthyear)$/],
  date: [/^(paydate|paymentdate|dateofpayment|creditdate|paidon)$/],
  gross: [/^(gross|grosssalary|grosspay|grossearnings|totalearnings|grosstotal|totalgross)$/],
  tds: [/^(tds|incometax|it|tdsdeducted|tax|taxdeducted|tds192)$/], pt: [/^(pt|ptax|proftax|professionaltax)$/],
  pfEmp: [/^(pf|epf|pfemployee|employeepf|epfemployee|pfee|providentfund)$/, /^pf.*(employee|ee|12%)$/, /^(e?pf)employee(cont|contribution|share)?$/],
  pfEr: [/^(pfemployer|employerpf|epfemployer|pfer)$/, /employer.*pf|pf.*employer/],
  esiEmp: [/^(esi|esic|esiemployee|employeeesi|esiee)$/, /^esic?employee(cont|contribution|share)?$/], esiEr: [/^(esiemployer|employeresi|esier)$/, /employer.*esi|esi.*employer/],
  net: [/^(net|netpay|netsalary|netpayable|takehome|nettransfer|amountpaid|netamount|totalpayable|totalpayableamount|netpayableamount)$/],
};
const EARN = /^(basic|da|hra|conveyance|special|medical|lta|bonus|overtime|ot|incentive|arrears?|allowance|.*allowance|.*allow)$/;
const DED = /^(advance|loan|canteen|lwf|labourwelfare|recovery|.*recovery|otherdeductions?|deduction|insurance|mediclaim|gmc|groupmedical.*|medicalinsurance|advance.*deductions?|advance.*|otherdeduction.*)$/;
const NEVER = /birth|dob|joining|doj|leaving|dol|bank|account|ifsc|uan|esino|pfno|aadhaar|designation|department|location|remarks/;
// an earning whose heading already says which pay head it is starts as that one (the person can change it)
const AS_HEAD = [[/^basic(salary|pay)?$/, "Basic"], [/^(da|dearnessallowance)$/, "DA"], [/^(hra|houserentallowance)$/, "HRA"], [/^conveyance(allowance)?$/, "Conveyance"],
  [/^special(allowance)?$/, "Special allowance"], [/^(otherallowances?|allowances?)$/, "Other allowance"], [/^bonus$/, "Bonus"], [/^(overtime|ot)$/, "Overtime"]];
export function guess(head) {
  const m = { map: {}, earn: [], ded: [], earnAs: {}, why: {} }, used = new Set();
  const names = head.map(norm);
  // (review) a repeat is only what uniqHead marked "(n)": its base is the heading's own name ("Allowance 1", "Allowance 2"
  // are two columns, never one repeated); of a repeated heading the last is taken, what was paid, not the rate
  const baseOf = head.map((h) => { const t = String(h == null ? "" : h).trim(); return / \(\d+\)$/.test(t) ? norm(t.replace(/ \(\d+\)$/, "")) : norm(t); });
  const lastIx = {}; baseOf.forEach((b, i) => { if (b) lastIx[b] = i; });
  const isLast = (i) => lastIx[baseOf[i]] === i;
  Object.entries(NAMES).forEach(([f, pats]) => {
    const i = baseOf.findIndex((b, k) => b && !used.has(names[k]) && !NEVER.test(b) && pats.some((p) => p.test(b)));
    if (i < 0) return; const n = names[lastIx[baseOf[i]]]; if (n && !used.has(n)) { m.map[f] = n; used.add(n); }
  });
  names.forEach((x, i) => { if (!x || used.has(x) || NEVER.test(x) || /total|gross|net/.test(x)) return; const b = baseOf[i].replace(/\d+$/, "");   // "Allowance 1" reads as an allowance
    if (EARN.test(b)) { if (isLast(i)) { m.earn.push(x); used.add(x); const as = AS_HEAD.find(([re]) => re.test(b)); if (as) m.earnAs[x] = as[1]; } } else if (DED.test(b)) { if (isLast(i)) { m.ded.push(x); used.add(x); } } });
  return m;
}
export function makeRule(head, sheet, m, o = {}) {
  return { id: "pf" + hash(fingerprint(head, sheet) + (o.at || "")), kind: "payroll", name: String(o.name || "Salary sheet").slice(0, 60), fp: fingerprint(head, sheet), cols: head.length,
    headers: head.map(norm), labels: head.map((h) => String(h == null ? "" : h).trim()), map: Object.assign({}, m.map), earn: (m.earn || []).slice(), ded: (m.ded || []).slice(), earnAs: Object.assign({}, m.earnAs || {}),
    month: o.month || "", by: o.by || "", at: o.at || new Date().toISOString(), ai: !!m.ai, v: 1 };
}
// a mapping that can read a month: an employee, and either gross or the earnings heads, and a month from somewhere
export function mappingProblems(m, o = {}) {
  const p = [];
  if (!m.map.name) p.push("Which column is the employee's name?");
  if (!m.map.gross && !(m.earn || []).length) p.push("Which column is the gross pay (or which are the earnings)?");
  if (!m.map.month && !m.map.date && !o.month) p.push("Which month is this sheet for?");
  // (17-Dec-2026) a total chosen as a pay head: counted twice (o.labels: the sheet's headings, to name it as written)
  const labs = (o.labels || []).map((h) => String(h == null ? "" : h).trim()), named = (n) => labs[labs.map(norm).indexOf(n)] || n;
  // (review) only beside other heads of its kind: a sheet whose one deduction column is "Total Deduction" reads it as one
  totalsIn(m, named).forEach((t) => p.push("“" + t.label + "” is a total, never " + (t.as === "earn" ? "an earning of its own: choose “Gross pay” for it (or “Not used”)." : "a deduction of its own: choose “Not used” for it (FinCom adds up the deductions itself).")));
  return p;
}

// ---------------------------------------------------------------- the rule reads the sheet (no AI)
// the month a cell names: "Oct-2026", "October 2026", "10/2026", "2026-10", a date, an Excel date number
export function monthOf(v) {
  if (v == null || v === "") return "";
  if (v instanceof Date) return v.getFullYear() + String(v.getMonth() + 1).padStart(2, "0");
  if (typeof v === "number" && v > 20000 && v < 80000) { const d = new Date(Date.UTC(1899, 11, 30) + v * 86400000); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0"); }
  const s = String(v).trim().toLowerCase();
  let x = s.match(/^([a-z]{3,})[^a-z0-9]*(\d{2}|\d{4})$/);
  if (x && MON.includes(x[1].slice(0, 3))) return (x[2].length === 2 ? "20" + x[2] : x[2]) + String(MON.indexOf(x[1].slice(0, 3)) + 1).padStart(2, "0");
  x = s.match(/^(\d{4})[-\/.](\d{1,2})$/); if (x && +x[2] >= 1 && +x[2] <= 12) return x[1] + x[2].padStart(2, "0");
  x = s.match(/^(\d{1,2})[-\/.](\d{4})$/); if (x && +x[1] >= 1 && +x[1] <= 12) return x[2] + x[1].padStart(2, "0");
  x = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (x) return x[1] + x[2];
  x = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/); if (x) return (x[3].length === 2 ? "20" + x[3] : x[3]) + x[2].padStart(2, "0");   // Indian d/m/y
  x = s.match(/^(\d{1,2})[-\s]([a-z]{3})[a-z]*[-\s](\d{2,4})$/); if (x && MON.includes(x[2])) return (x[3].length === 2 ? "20" + x[3] : x[3]) + String(MON.indexOf(x[2]) + 1).padStart(2, "0");
  return "";
}
const TOTAL = /^(grand\s*)?total\b|^sub\s*total|^net\s*total|^totals?$|^total\s+(for|of)\b/i;
// (staging, 17-Dec-2026: a layout mapped again read "Total Deduction" as an "Other deduction" beside PF, GMC and TDS, and
// every employee's deductions were twice what they are) a total of the sheet's ("Total Deduction", "TOTAL", "Gross Salary",
// "Net Pay") is never a pay head: by its heading ("Deduction", "Advance /OtherDeduction", "Total Pay Days" are no totals)
const TOTAL_HEAD = new RegExp("^(?:grand)?(?:total|tot)(?:of)?(?:deductions?|dedn?|earnings?|salary|pay|wages?|amount|amt|gross|net|payable(?:amount|amt)?)?$"
  + "|^(?:deductions?|earnings?|salary|grand)(?:total|tot)$|^(?:gross|net)(?:total|salary|pay|wages?|earnings?|payable|amount|amt|payableamount)?$|^lessdeductions?$");
export function totalHead(h) {
  const s = norm(String(h == null ? "" : h).replace(/\s*\(\d+\)\s*$/, "")).replace(/\d+$/, "");
  return !!s && TOTAL_HEAD.test(s);
}
// the earnings and deductions of a mapping that are totals by their headings, beside other heads of their kind (another
// earning; another deduction or TDS, PT, PF or ESI): a sheet whose only deduction column is its total reads it as the one
// deduction -> [{n, label, as}]
function totalsIn(m, labelOf) {
  const lab = (n) => String(labelOf(n) || n).replace(/ \(\d+\)$/, ""), isT = (n) => totalHead(lab(n)), earn = (m && m.earn) || [], ded = (m && m.ded) || [], map = (m && m.map) || {};
  const e = earn.filter((n) => isT(n) && earn.some((x) => x !== n && !isT(x)));
  const d = ded.filter((n) => isT(n) && (ded.some((x) => x !== n && !isT(x)) || DED_FIELDS.some((f) => map[f])));
  return e.map((n) => ({ n, label: lab(n), as: "earn" })).concat(d.map((n) => ({ n, label: lab(n), as: "ded" })));
}
const uniq = (a) => Array.from(new Set((a || []).filter(Boolean)));
const labOf = (r, n) => String(((r && r.labels) || [])[((r && r.headers) || []).indexOf(n)] || n).replace(/ \(\d+\)$/, "");
// one sheet column in one place: a field first, then an earning, then a deduction (a layout saved with a column twice is read once)
function onePlace(rule) {
  const inMap = new Set(Object.values(rule.map || {}).filter(Boolean)), earn = uniq(rule.earn).filter((n) => !inMap.has(n));
  const ded = uniq(rule.ded).filter((n) => !inMap.has(n) && !earn.includes(n));
  const same = earn.length === (rule.earn || []).length && ded.length === (rule.ded || []).length;
  return same ? rule : Object.assign({}, rule, { earn, ded });
}
// the earnings and deductions a layout reads that are the sheet's totals by their headings -> [{n, label, as: "earn"|"ded"}]
export function ruleTotals(rule, head) {
  const r = onePlace(rule || {}), names = head ? new Set(head.map(norm)) : null;
  return totalsIn(r, (n) => labOf(r, n)).filter((t) => !names || names.has(t.n));
}
// what a layout reads twice, read once (onePlace) -> [{n, label, as, field}]
function readTwice(rule) {
  const map = rule.map || {}, f = (n) => Object.keys(map).find((k) => map[k] === n), seen = new Set(), out = [];
  [["earn", rule.earn], ["ded", rule.ded]].forEach(([as, l]) => (l || []).forEach((n) => {
    if (!n || seen.has(as + n)) return; seen.add(as + n); const k = f(n);
    if (k || (as === "ded" && (rule.earn || []).includes(n))) out.push({ n, label: labOf(rule, n), as, field: k ? (FIELD_WORDS[k] || k) : "an earning" });
  }));
  return out;
}
// the fix offered on the page: the layout without the columns proven the sheet's totals, only when it reads the sheet and
// every employee adds up -> {ok, cols, mapping, why}
export function dropTotalsPlan(rule, head, grid, hi, o = {}) {
  const r = apply(rule, grid, hi, o), cols = (r.totalCols || []).filter((t) => t.proven);
  if (!cols.length) return { ok: false, cols: [], why: "The figures of " + ((r.totalCols || []).map((t) => "“" + t.label + "”").join(", ") || "no column") + " are not the total of the others on every row, so FinCom does not leave it out by itself: press Map again." };
  const mapping = withoutCols(rule, head, cols.map((t) => t.n)), probs = mappingProblems(mapping, { month: o.month, labels: head });
  if (probs.length) return { ok: false, cols, mapping, why: "The layout without it could not read this sheet (" + probs[0] + "): press Map again." };
  const again = apply(Object.assign({}, rule, mapping, { headers: (head || []).map(norm), labels: (head || []).map((h) => String(h == null ? "" : h).trim()) }), grid, hi, o);
  if (!again.rows.length || !check(again.rows).ok) return { ok: false, cols, mapping, why: "Without it the sheet still does not add up: press Map again." };
  return { ok: true, cols, mapping, why: "" };
}
// a layout's mapping on this sheet, without the columns named (the fix offered for a total read as a pay head)
export function withoutCols(rule, head, ns) {
  const out = new Set(ns || []), m = ruleMapping(rule, head), keep = (n) => !out.has(n);
  Object.keys(m.map).forEach((f) => { if (!keep(m.map[f])) delete m.map[f]; });
  m.earn = m.earn.filter(keep); m.ded = m.ded.filter(keep); Object.keys(m.earnAs).forEach((n) => { if (!keep(n)) delete m.earnAs[n]; });
  m.ai = !!(rule && rule.ai); return m;
}
// what the page says of them, in one line ("" when none)
export function totalColWords(list, once) {
  const q = (xs) => xs.map((t) => "“" + t.label + "”").join(", "), of = (t) => (t.as === "earn" ? "the earnings" : "the deductions"), one = (t) => (t.as === "earn" ? "an earning" : "a deduction");
  const done = (list || []).filter((t) => t.proven), asked = (list || []).filter((t) => !t.proven), w = [];
  if (done.length) w.push(q(done) + (done.length === 1 ? " is the sheet's total of " + of(done[0]) + ", not " + one(done[0]) + " of its own, though the saved layout reads it as one: it was left out of this reading, so nothing is counted twice."
    : " are the sheet's totals, though the saved layout reads them as pay heads: they were left out of this reading, so nothing is counted twice."));
  if (asked.length) w.push("The saved layout reads " + q(asked) + " as " + (asked.length === 1 ? one(asked[0]) + " of its own, though its heading looks like a total" : "pay heads of their own, though their headings look like totals")
    + " beside the other " + (asked[0].as === "earn" ? "earnings" : "deductions") + ": a total is never a pay head (read as one, " + of(asked[0]) + " would be counted twice). Its figures are not the total of the others on every row, so it was read as saved. If it is the total, press Map again and choose “Not used” for it.");
  (once || []).forEach((t) => w.push("“" + t.label + "” is in the saved layout twice (as " + t.field + " and as " + (t.as === "earn" ? "an earning" : "a deduction") + "): it was read once, as " + t.field + "."));
  return w.join(" ");
}
// the rule reads the sheet; a total it reads as an earning or a deduction is left out when the figures prove it the total
// of the others on every row (said: totalCols, proven), else read as saved and said (proven: false), never silently changed
export function apply(rule, grid, hi, o = {}) {
  const r1 = onePlace(rule || {}), tot = ruleTotals(r1), head = uniqHead(grid[hi] || []).map(norm), readOnce = readTwice(rule || {}).filter((t) => head.includes(t.n));
  const cands = tot.filter((t) => head.includes(t.n)), isC = (n) => cands.some((t) => t.n === n);
  if (!cands.length) return Object.assign(applyAs(r1, grid, hi, o), { totalCols: [], readOnce });
  const bare = applyAs(Object.assign({}, r1, { earn: r1.earn.filter((n) => !isC(n)), ded: r1.ded.filter((n) => !isC(n)) }), grid, hi, o);
  const list = cands.map((t) => {
    const ci = head.indexOf(t.n);
    let some = 0;
    const all = bare.rows.length > 0 && bare.rows.every((x) => {
      const v = P(r2(amount((grid[x.line - 1] || [])[ci]))); if (v) some++;
      const parts = t.as === "earn" ? Object.values(x.earn || {}).map(P) : [P(x.tds), P(x.profTax), P(x.pf), P(x.esi)].concat(Object.values(x.ded || {}).map(P));
      return Math.abs(v - parts.reduce((s, p) => s + p, 0)) <= Math.max(1, parts.filter(Boolean).length);
    });
    // (review) never by one row's coincidence: two rows or more, or the sheet's net read and adding up without it
    const netRead = !!((r1.map || {}).net && head.includes(r1.map.net));
    return Object.assign({}, t, { proven: all && (some >= 2 || (some === 1 && netRead && check(bare.rows).ok)) });
  });
  const out = list.filter((t) => t.proven).map((t) => t.n);
  const read = out.length === cands.length ? bare : applyAs(Object.assign({}, r1, { earn: r1.earn.filter((n) => !out.includes(n)), ded: r1.ded.filter((n) => !out.includes(n)) }), grid, hi, o);
  return Object.assign(read, { totalCols: list, readOnce });
}
function applyAs(rule, grid, hi, o = {}) {
  const head = uniqHead(grid[hi] || []).map(norm), map = rule.map || {}, at = (n) => (n ? head.indexOf(n) : -1);
  const ix = Object.fromEntries(SINGLE.map((f) => [f, at(map[f])]));
  const lab = (n) => String((rule.labels || [])[(rule.headers || []).indexOf(n)] || n).replace(/ \(\d+\)$/, "");   // "Basic (2)" is Basic
  // (09-Dec-2026) an earning the person named (Basic, DA, HRA...: earnAs) is that pay head; two columns named alike add up
  // (a name that is the sheet's own heading but for capitals and spaces keeps the sheet's spelling, as before: the pay head
  // in Tally is named as the sheet has it)
  const asName = (n) => { const a = (rule.earnAs || {})[n], l = lab(n); return a && norm(a) !== norm(l) ? a : l; };
  const earnIx = (rule.earn || []).map((n) => [asName(n), at(n)]).filter((x) => x[1] >= 0), dedIx = (rule.ded || []).map((n) => [lab(n), at(n)]).filter((x) => x[1] >= 0);
  const get = (r, f) => (ix[f] >= 0 ? r[ix[f]] : ""), a = (r, f) => r2(amount(get(r, f)));
  const rows = [], skipped = [], months = new Set();
  // the totals a sheet carries with no word "Total" on them: paise of gross of the employees since the last total, of all
  // the employees, and of the subtotals taken; and how many rows were read above
  let since = 0, sinceN = 0, all = 0, subs = 0, subsN = 0, above = 0; const colSum = {};
  const AMT = ["gross", "tds", "pt", "pfEmp", "esiEmp", "net", "pfEr", "esiEr"];
  grid.slice(hi + 1).forEach((r, k) => {
    const line = hi + 2 + k;
    if (!r || !r.some((c) => String(c == null ? "" : c).trim())) return;
    const name = String(get(r, "name") == null ? "" : get(r, "name")).replace(/\s+/g, " ").trim(), first = String(r.find((c) => String(c == null ? "" : c).trim()) || "").trim();
    if (TOTAL.test(name) || TOTAL.test(first)) { skipped.push({ line, why: "a total row" }); since = 0; sinceN = 0; above++; return; }
    const ym = monthOf(get(r, "month")) || monthOf(get(r, "date")) || o.month || rule.month || "";
    const earn = {}, ded = {};
    // (09-Dec-2026) a sheet that keeps fractions of a paisa (11,186.875): the heads rounded add up to the rounded total of
    // what the sheet has, the paisa or two of rounding on the largest head (Basic 35,158.75 + 11,186.875 + 17,579.375 is
    // 63,925.00, not 63,925.01)
    let rawEarn = 0;
    earnIx.forEach(([l, i]) => { const x = amount(r[i]); rawEarn += Number(x) || 0; const v = r2(x); if (v) earn[l] = R(P(earn[l] || 0) + P(v)); });
    { const ks = Object.keys(earn), d = P(r2(rawEarn)) - ks.reduce((t, k) => t + P(earn[k]), 0);
      if (ks.length && d && Math.abs(d) <= ks.length) { const big = ks.reduce((b, k) => (Math.abs(earn[k]) > Math.abs(earn[b]) ? k : b), ks[0]); earn[big] = R(P(earn[big]) + d); } }
    dedIx.forEach(([l, i]) => { const v = r2(amount(r[i])); if (v) ded[l] = v; });
    const earnSum = R(Object.values(earn).reduce((s, v) => s + P(v), 0)), otherDed = R(Object.values(ded).reduce((s, v) => s + P(v), 0));
    const gross = ix.gross >= 0 ? a(r, "gross") : earnSum;
    const tds = a(r, "tds"), pt = a(r, "pt"), pf = a(r, "pfEmp"), esi = a(r, "esiEmp");
    const net = ix.net >= 0 ? a(r, "net") : R(P(gross) - P(tds) - P(pt) - P(pf) - P(esi) - P(otherDed));
    // (30-Nov-2026) every row with any amount is an employee to account for: never dropped without a word. A row with no
    // name: the sheet's own total (its gross the sum of the rows above it) is left out as one; any other is kept, and the
    // check stops the month on it (FinCom cannot tell whose pay it is). A row with every amount nil has nothing to post
    const unread = AMT.filter((f) => ix[f] >= 0 && !amountOk(get(r, f))).map((f) => [FIELD_WORDS[f] || f, String(get(r, f)).trim()])
      .concat(earnIx.concat(dedIx).filter(([, i]) => !amountOk(r[i])).map(([l, i]) => [l, String(r[i]).trim()]));
    const any = [gross, net, tds, pt, pf, esi, a(r, "pfEr"), a(r, "esiEr")].some((x) => P(x)) || Object.keys(earn).length || Object.keys(ded).length || unread.length;
    if (!any) { skipped.push({ line, why: name ? "no pay on this row" : "no employee name", name }); return; }
    // (review) a nameless row is the sheet's own total only with no employee code or PAN, at least two rows above it, and
    // its gross the employees' since the last total (a subtotal), all the employees' (the grand total), or the subtotals'
    const code = String(get(r, "code") == null ? "" : get(r, "code")).trim(), pan0 = String(get(r, "pan") || "").trim(), g0 = P(gross);
    // (the owner's sheet, 09-Dec-2026: a last row with only the total of "Total Payable Amount") a nameless row with no code
    // or PAN whose every figure is the employees' total of its column above is the sheet's own total, whatever it carries
    const figs = AMT.filter((f) => ix[f] >= 0).map((f) => [f, P(a(r, f))]).filter((x) => x[1]);
    if (!name && !code && !pan0 && g0 === 0 && above >= 2 && figs.length && !Object.keys(earn).length && !Object.keys(ded).length && figs.every(([f, v]) => Math.abs(v - (colSum[f] || 0)) <= above)) {
      skipped.push({ line, why: "a total row" }); above++; return;
    }
    if (!name && !code && !pan0 && g0 > 0 && above >= 2 && ((sinceN && g0 === since) || g0 === all || (subsN >= 2 && g0 === subs))) {
      skipped.push({ line, why: "a total row" }); above++;
      if (sinceN && g0 === since) { subs += g0; subsN++; }
      since = 0; sinceN = 0; return;
    }
    since += g0; sinceN++; all += g0; above++;
    AMT.forEach((f) => { if (ix[f] >= 0) colSum[f] = (colSum[f] || 0) + P(a(r, f)); });
    if (ym) months.add(ym);
    rows.push(Object.assign({ name, code: String(get(r, "code") == null ? "" : get(r, "code")).trim(), pan: String(get(r, "pan") || "").toUpperCase().replace(/[^A-Z0-9]/g, ""),
      days: ix.days >= 0 ? amount(get(r, "days")) : null, month: ym, date: ym ? lastDay(ym) : "", gross, tds, profTax: pt, pf, esi, net, pfEr: a(r, "pfEr"), esiEr: a(r, "esiEr"),
      earn, ded, otherDed, earnMapped: earnIx.length > 0, grossMapped: ix.gross >= 0, line, surcharge: 0, cess: 0, src: "sheet:" + rule.id }, unread.length ? { unread } : {}));
  });
  return { rows, skipped, months: Array.from(months).sort() };
}

// ---------------------------------------------------------------- the checks (the sheet and manual entry alike)
// each employee: gross = the earnings heads (when the sheet has both) and gross = net + TDS + PT + PF + ESI + other
// deductions, to the paisa; no negative net; no employee twice; one month. The totals in paise
export function check(rows) {
  const per = [], seen = new Map(), T = { gross: 0, tds: 0, pt: 0, pf: 0, esi: 0, other: 0, net: 0, pfEr: 0, esiEr: 0 };
  (rows || []).forEach((r, i) => {
    const earnP = Object.values(r.earn || {}).reduce((s, v) => s + P(v), 0), otherP = Object.values(r.ded || {}).reduce((s, v) => s + P(v), 0);
    const dedP = P(r.tds) + P(r.profTax) + P(r.pf) + P(r.esi) + otherP, why = [];
    if (!String(r.name || "").trim()) why.push("pay but no employee name on the sheet");
    (r.unread || []).forEach(([w, v]) => why.push(w + " “" + String(v).slice(0, 30) + "” is not an amount"));
    if (P(r.gross) <= 0) why.push("no gross pay");
    if (r.grossMapped !== false && Object.keys(r.earn || {}).length && earnP !== P(r.gross)) why.push("earnings " + inr(R(earnP)) + " are not the gross " + inr(r.gross));
    if (P(r.gross) !== P(r.net) + dedP) why.push("gross " + inr(r.gross) + " is not net " + inr(r.net) + " + deductions " + inr(R(dedP)));
    if (P(r.net) < 0) why.push("net pay below zero");
    if (r.days != null && (r.days < 0 || r.days > 31)) why.push(r.days + " days");
    const k = String(r.name || "").toLowerCase().replace(/[^a-z0-9]/g, "") + "|" + String(r.code || r.pan || "");
    if (seen.has(k)) why.push("on the sheet twice (row " + seen.get(k) + ")"); else seen.set(k, r.line || i + 1);
    per.push({ i, name: String(r.name || "").trim() || "Row " + (r.line || i + 1), ok: !why.length, why, ded: R(dedP) });
    T.gross += P(r.gross); T.tds += P(r.tds); T.pt += P(r.profTax); T.pf += P(r.pf); T.esi += P(r.esi); T.other += otherP; T.net += P(r.net); T.pfEr += P(r.pfEr); T.esiEr += P(r.esiEr);
  });
  const months = Array.from(new Set((rows || []).map((r) => r.month).filter(Boolean)));
  const tot = Object.fromEntries(Object.entries(T).map(([k, v]) => [k, R(v)]));
  const adds = T.gross === T.net + T.tds + T.pt + T.pf + T.esi + T.other;
  return { per, ok: per.length > 0 && per.every((p) => p.ok) && adds && months.length === 1, adds, months, tot, bad: per.filter((p) => !p.ok) };
}
// what the sheet's reading left out, in one plain line ("" when nothing): never an employee with pay
export function skippedWords(skipped) {
  const xs = (skipped || []).filter((s) => s && s.why !== "a total row"), ts = (skipped || []).filter((s) => s && s.why === "a total row");
  if (!xs.length && !ts.length) return "";
  const one = (s) => (s.name ? s.name + " (row " + s.line + ")" : "row " + s.line);
  const list = (ls) => (ls.length > 1 ? ls.slice(0, -1).join(", ") + " and " + ls[ls.length - 1] : ls.join(""));
  const a = xs.length ? "with nothing to pay on " + (xs.length === 1 ? "it" : "them") + ": " + xs.slice(0, 6).map(one).join(", ") + (xs.length > 6 ? " and " + (xs.length - 6) + " more" : "") : "";
  const b = ts.length ? (ts.length === 1 ? "1 total row (row " : ts.length + " total rows (rows ") + list(ts.slice(0, 8).map((t) => String(t.line))) + (ts.length > 8 ? " and " + (ts.length - 8) + " more" : "") + ", the sheet’s own totals)" : "";
  return "Left out, " + [a, b].filter(Boolean).join("; ") + ".";
}
export function inr(v) {
  const n = Math.round((Number(v) || 0) * 100) / 100, neg = n < 0, [a, b] = Math.abs(n).toFixed(2).split(".");
  const s = a.length > 3 ? a.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + a.slice(-3) : a;
  return (neg ? "−" : "") + "₹" + s + (b === "00" ? "" : "." + b);
}

// ---------------------------------------------------------------- to Daily Check's payroll journal builder
// The journal (Dr salary; Cr TDS, PT, PF, ESI and salary payable) is the existing builder's (payrollOne). Its rows are
// {name, code, pan, date, gross, tds, profTax, pf, esi, net}. Other deductions (an advance recovered, canteen) have no
// ledger role there: such a month is not made into a journal (exact or nothing): the person books it by hand, or posts
// it through Tally Payroll, where each deduction is a pay head. The employer's PF and ESI are not in the employee's pay
// and are not in this journal (as before).
export function builderRows(rows) {
  const c = check(rows);
  if (!c.ok) return { why: c.bad.length ? c.bad[0].name + ": " + c.bad[0].why.join("; ") : c.months.length !== 1 ? "The sheet must be one month" : "The sheet does not add up" };
  // (09-Dec-2026) other deductions go with their heads: the journal credits each to the ledger chosen for it (dedLedgers)
  return { rows: rows.map((r) => ({ name: r.name, code: r.code || "", pan: r.pan || "", date: r.date, gross: r.gross, tds: r.tds, profTax: r.profTax, pf: r.pf, esi: r.esi, net: r.net,
    otherDed: r.otherDed || 0, ded: Object.assign({}, r.ded || {}), surcharge: 0, cess: 0,
    // (next-fix-payroll-redesign) each earning head, and the employer's contributions, for the journal head by head
    earn: Object.assign({}, r.earn || {}), pfEr: r.pfEr || 0, esiEr: r.esiEr || 0 })) };
}
// the salary sheet kept with the books (b.salary, as TDS24Q keeps it for 24Q): this month's rows replace the same month's.
// (review 7) what 24Q read for an employee that a pay sheet does not carry (the exemptions, the standard deduction,
// Chapter VI-A, the taxable salary, the regime, the PAN) is carried over from that employee's row (by code, PAN, then
// name); replacing() says beforehand what would be replaced
// (next-fix-pay-stale) the month of a row by the night's own rule (nightchecks sheetMonth: the date first), else as kept
const rowMonth = (r) => sheetMonth(r) || String(r.month || String(r.date || "").slice(0, 7).replace("-", ""));
export const CARRY = ["exempt", "standard", "chapter6", "taxable", "regime", "pan"];
const nameKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
// (re-review 9) the old row of the same employee: by code; else (codes missing or not matching) by PAN; else by name
const up = (x) => String(x || "").trim().toUpperCase();
function oldRowOf(was, r, taken) {
  const free = was.filter((w) => !taken.has(w) && rowMonth(w) === rowMonth(r));
  return (up(r.code) && free.find((w) => up(w.code) === up(r.code))) || (up(r.pan) && free.find((w) => up(w.pan) === up(r.pan))) || (nameKey(r.name) && free.find((w) => nameKey(w.name) === nameKey(r.name))) || null;
}
const has = (v) => v != null && v !== "" && v !== 0;
const taxOf = (r) => CARRY.some((k) => k !== "pan" && has(r[k]));
// the pairs: each new row with its old row (or none)
function pairs(old, rows) {
  const months = new Set(rows.map(rowMonth)), was = (old || []).filter((r) => months.has(rowMonth(r))), taken = new Set();
  return { was, list: rows.map((r) => { const o = oldRowOf(was, r, taken); if (o) taken.add(o); return [r, o]; }), taken };
}
// what keeping these rows replaces: n employees kept for the month(s), tax (of them with 24Q's figures), carried (the
// employees whose figures carry over), missed (those with 24Q's figures found on this sheet by none of code, PAN or name)
export function replacing(old, rows) {
  const { was, list, taken } = pairs(old, rows);
  return { n: was.length, months: Array.from(new Set(was.map(rowMonth))).sort(), tax: was.filter(taxOf).length,
    carried: list.filter(([, o]) => o && taxOf(o)).map(([r]) => r.name), missed: was.filter((w) => taxOf(w) && !taken.has(w)).map((w) => w.name) };
}
export function mergeSalary(old, rows) {
  const months = new Set(rows.map(rowMonth)), keep = (old || []).filter((r) => !months.has(rowMonth(r)));
  return keep.concat(pairs(old, rows).list.map(([r, o]) => {
    const carry = {};
    if (o) CARRY.forEach((k) => { if (!has(r[k]) && has(o[k])) carry[k] = o[k]; });
    return Object.assign({ exempt: 0, standard: 0, chapter6: 0, taxable: 0, regime: "" }, r, carry);
  }));
}

// ---------------------------------------------------------------- manual entry (the same rows, typed)
export function blankRow(ym) { return { name: "", code: "", pan: "", days: null, month: ym || "", date: ym ? lastDay(ym) : "", gross: 0, tds: 0, profTax: 0, pf: 0, esi: 0, net: 0, pfEr: 0, esiEr: 0, earn: {}, ded: {}, otherDed: 0, earnMapped: true, grossMapped: false, src: "manual" }; }
// a typed row: gross is the earnings heads (or as typed when there are none); net as typed (checked), else worked out
export function typedRow(t, ym, heads) {
  const earn = {}, ded = {};
  (heads.earn || []).forEach((h) => { const v = r2(amount((t.earn || {})[h])); if (v) earn[h] = v; });
  (heads.ded || []).forEach((h) => { const v = r2(amount((t.ded || {})[h])); if (v) ded[h] = v; });
  const earnSum = R(Object.values(earn).reduce((s, v) => s + P(v), 0)), otherDed = R(Object.values(ded).reduce((s, v) => s + P(v), 0));
  const gross = (heads.earn || []).length ? earnSum : r2(amount(t.gross));
  const tds = r2(amount(t.tds)), pt = r2(amount(t.pt)), pf = r2(amount(t.pf)), esi = r2(amount(t.esi));
  const net = String(t.net == null ? "" : t.net).trim() !== "" ? r2(amount(t.net)) : R(P(gross) - P(tds) - P(pt) - P(pf) - P(esi) - P(otherDed));
  // (review) the employer's PF and ESI of a month kept, changed by hand: carried (not typed here; not in the employee's pay)
  return Object.assign(blankRow(ym), { name: String(t.name || "").trim(), code: String(t.code || "").trim(), days: String(t.days == null ? "" : t.days).trim() === "" ? null : amount(t.days),
    gross, tds, profTax: pt, pf, esi, net, pfEr: r2(amount(t.pfEr)), esiEr: r2(amount(t.esiEr)), earn, ded, otherDed, grossMapped: !(heads.earn || []).length });
}

// the typed rows that are employees: a name, or any amount (a row with pay and no name is kept, and checked)
export function typedLive(t, ym, heads) {
  return (t || []).map((x) => typedRow(x, ym, heads)).filter((r) => r.name || [r.gross, r.tds, r.profTax, r.pf, r.esi, r.net, r.otherDed, r.pfEr, r.esiEr].some((v) => P(v)));
}

// ---------------------------------------------------------------- how the company books salary
// From the books FinCom holds (b.payroll, bridge 2.4.4: Tally's employees and the pay heads in payroll entries; the
// vouchers' types; salary journals). FinCom only proposes: the owner confirms, and the setting is kept on the client
// (co.payrollMethod = {value: "journal" | "tally", by, at, from}).
export function detectMethod(b) {
  const p = (b && b.payroll) || {}, emps = (p.employees || []).filter((e) => !e.group && !e.gone), allocs = p.allocs || [];
  const pv = new Set(allocs.map((a) => a.guid));
  const vs = (b && b.vouchers) || [];
  const payrollVch = vs.filter((v) => /^payroll$/i.test(String(v.type || v.vtype || "")));
  if (pv.size || payrollVch.length) return { value: "tally", why: (pv.size || payrollVch.length) + " payroll entr" + ((pv.size || payrollVch.length) === 1 ? "y" : "ies") + " in Tally" + (emps.length ? ", " + emps.length + " employees" : ""), sure: false };
  if (emps.length) return { value: "tally", why: emps.length + " employees in Tally's payroll, no payroll entry yet", sure: false };
  const salJ = vs.filter((v) => /journal/i.test(String(v.type || v.vtype || "")) && (v.ent || v.lines || []).some((e) => /SALAR|WAGES/i.test(String(e.l || e.ledger || "")) && Number(e.a != null ? e.a : -(e.dr || 0)) < 0));
  if (salJ.length) return { value: "journal", why: salJ.length + " salary journal" + (salJ.length === 1 ? "" : "s") + " in the books, no payroll entries", sure: false };
  return { value: "", why: "Nothing in the books says yet", sure: false };
}
export const METHOD_WORDS = { journal: "Journal", tally: "Tally Payroll" };
export function methodOf(co) { const m = (co && co.payrollMethod) || {}; return m.value === "journal" || m.value === "tally" ? m.value : ""; }
