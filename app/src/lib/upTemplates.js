// FinCom's own upload formats (the owner, 17-Dec-2026: "give a format in which we can upload payroll, sales and purchase
// sheets, plus the system which is running to match will stay"). One Excel each for the salary sheet, the sales register
// and the purchase register: fixed column names, one made-up example row, a "How to fill" sheet in plain words, and a
// hidden marker sheet. A sheet whose headings are exactly FinCom's format is read by these columns directly (no matching
// step, no AI); every check after that is the one every sheet goes through (totals, GST to the paisa, duplicates, the
// ledgers and employees in Tally) and the same review before anything is posted. Any other sheet, and one of FinCom's
// with a column taken out, renamed or added, goes through the matching as before, and the page says why.
//
// Plain JavaScript with no globals at load, loaded only when used (the payroll page, the register engine registers.js,
// and the Download link), so the page and the tests (Node) run the same file. The workbook is made with ExcelJS, served
// from this site and loaded the first time a format is downloaded (assets/exceljs.min.js, as lib/finExport.js does).
//
//   COLS[kind]                     the columns of "sales" and "purchase" (payroll: payrollCols(heads))
//   payHeadsFor(o)                 -> {earn, ded, from}: the client's pay heads for the salary format (Tally's, else the
//                                     months kept here, else common ones)
//   headsOf(kind, o)               -> the format's headings, in order
//   recognise(kind, head, marker)  -> {ok: true, ...} for FinCom's very format; else {ok: false, near, note}: near when it
//                                     looks like it (its marker, or most of its headings), with the plain words why it is
//                                     read by matching instead
//   payrollRule(head, sheet, PS)   -> a salary layout (payrollSheet.js makeRule) that reads the format, never saved
//   registerFmt(side, head)        -> the register engine's built-in format (SheetFmt.builtin) that reads the format
//   markerOf(sheets)               -> {kind, v, data} from a workbook's hidden marker sheet, or null
//   dropExample(kind, grid, hi)    -> {grid, dropped}: the example row, left as it came, taken out (and said)
//   makeBook(ExcelJS, kind, o)     -> the workbook; download(kind, o) saves it

export const VERSION = 1;
export const MARK = "fincom-format";
export const MARK_SHEET = "FinCom";
const DATA_SHEET = { sales: "Sales", purchase: "Purchases", payroll: "Salaries" };
const NAME = { sales: "sales register", purchase: "purchase register", payroll: "salary sheet" };
export const norm = (h) => String(h == null ? "" : h).toLowerCase().replace(/[^a-z0-9%]+/g, "");

// the GST states, as the Place of supply list offers them ("27-Maharashtra": the register engine reads the code)
export const STATES = [["01", "Jammu and Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"], ["05", "Uttarakhand"], ["06", "Haryana"],
  ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"],
  ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"],
  ["23", "Madhya Pradesh"], ["24", "Gujarat"], ["26", "Dadra and Nagar Haveli and Daman and Diu"], ["27", "Maharashtra"], ["29", "Karnataka"], ["30", "Goa"],
  ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman and Nicobar Islands"], ["36", "Telangana"],
  ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other Territory"], ["96", "Other Country"]].map(([c, n]) => c + "-" + n);
const RATES = [0, 0.25, 3, 5, 12, 18, 28, 40];
// next-tax-use2: the template's GST rate list. A template has no date: today's rates as the live government rules have
// them (Books.slabsOn) added, none taken off, so a row of an earlier date keeps its rate (the upload checks each row's
// rate on its own date: registers.js rateOf)
export const ratesForTemplate = (day) => {
  const on = typeof Books === "object" && Books && typeof Books.slabsOn === "function" ? Books.slabsOn(day || new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10), RATES) : RATES;
  return [...new Set(RATES.concat(on))].sort((a, b) => a - b);
};

// ---------------------------------------------------------------- the registers' columns
// h: the heading; f: the register engine's field (registers.js SHEET_FIELDS); ex: the example row; t: "date" | "amount" |
// "text" | "rate" | "qty"; need: must be filled; list: the values offered; say: the How to fill words
const col = (h, f, ex, t, say, o = {}) => Object.assign({ h, f, ex, t, say }, o);
const D0 = new Date(Date.UTC(2026, 9, 5));
const regCols = (side) => {
  const s = side === "sales", doc = s ? "invoice" : "bill", Doc = s ? "Invoice" : "Bill", who = s ? "Customer" : "Supplier";
  return [
    col(Doc + " date", "date", D0, "date", "The " + doc + "’s date, as a date (05-Oct-2026). Typed as text, write it day first: 05/10/2026.", { need: true }),
    col(Doc + " no.", "no", s ? "INV/26-27/0412" : "MS/1187", "text", "The " + doc + " number as printed on it. An " + doc + " of several lines: one row a line, each with the same " + doc + " number.", { need: true }),
    col("Document type", "doctype", s ? "Invoice" : "Bill", "text", s ? "Invoice, Credit note or Debit note. Left blank: an invoice." : "Bill or Debit note (goods returned to the supplier). Left blank: a bill.",
      { list: s ? ["Invoice", "Credit note", "Debit note"] : ["Bill", "Debit note"] }),
    col("Against " + doc + " no.", "against", "", "text", "Only for a credit or debit note: the " + doc + " it is against."),
    col(who + " name", "party", s ? "Made Up Traders" : "Sample Stationers", "text", "The " + who.toLowerCase() + "’s name. FinCom finds its ledger in Tally by its GSTIN or name; one it cannot find is asked about before anything is posted.", { need: true }),
    col(who + " GSTIN", "gstin", s ? "27AAFCM1234K1ZI" : "29AABCR5678L1ZN", "text", "The " + who.toLowerCase() + "’s GSTIN. Blank for an unregistered " + who.toLowerCase() + "."),
    col("Place of supply", "pos", s ? "27-Maharashtra" : "29-Karnataka", "text", "The state, from the list (27-Maharashtra). Blank: taken from the GSTIN.", { list: "states" }),
    col(who + " ledger in Tally", "ledger", "", "text", "Optional: the " + who.toLowerCase() + "’s ledger name in Tally, when it differs from the name."),
    col(s ? "Sales ledger in Tally" : "Purchase / expense ledger in Tally", "sledger", "", "text", "Optional: the " + (s ? "sales" : "purchase or expense") + " ledger to book this line to. Blank: FinCom’s usual choice, shown on review."),
    col("HSN / SAC", "hsn", s ? "8471" : "4820", "text", "The HSN or SAC code of the line."),
    col("Quantity", "qty", 2, "qty", "Optional: the quantity of the line."),
    col("Taxable value", "taxable", 10000, "amount", "The line’s value before GST, in rupees (10000 or 10,000.50). A credit or debit note: as a positive figure.", { need: true }),
    col("GST rate %", "rate", 18, "rate", "The GST rate of the line, from the list (18 for 18%)."),
    col("IGST", "igst", s ? 0 : 1800, "amount", "Integrated tax of the line (a supply from or to another state). 0 when none."),
    col("CGST", "cgst", s ? 900 : 0, "amount", "Central tax of the line (a supply within the state). 0 when none."),
    col("SGST / UTGST", "sgst", s ? 900 : 0, "amount", "State or Union territory tax of the line. 0 when none."),
    col("Cess", "cess", 0, "amount", "Compensation cess, if any. 0 when none."),
    col(Doc + " total", "total", 11800, "amount", "The " + doc + "’s total as on the " + doc + " (taxable + GST, after rounding). An " + doc + " of several rows: the " + doc + "’s total on each of its rows, or each row’s own total. A difference of up to ₹1 is booked as round-off; more is shown on review.", { need: true }),
  ].concat(s ? [col("Our GSTIN", "owngstin", "", "text", "Optional: the client’s own GSTIN the invoice is issued from, when it has more than one registration.")]
    : [col("Reverse charge (Y/N)", "rcm", "N", "text", "Y when the client pays the GST under reverse charge. Blank: N.", { list: ["Y", "N"] }),
      col("ITC available (Y/N)", "itc", "Y", "text", "N when the client cannot take the input credit (its GST is then part of the cost). Blank: Y.", { list: ["Y", "N"] })]);
};
export const COLS = { sales: regCols("sales"), purchase: regCols("purchase") };

// ---------------------------------------------------------------- the salary sheet's columns
// fixed columns (f: payrollSheet.js FIELDS), and one column a pay head: "Earning: Basic", "Deduction: Advance recovery"
export const EARN = "Earning: ", DED = "Deduction: ";
const PAY_FRONT = [["Employee code", "code", "E001", "text", "The employee’s code, as in Tally (or blank)."],
  ["Employee name", "name", "Asha Verma", "text", "The employee’s name, as in Tally’s payroll (an employee FinCom does not find is asked about before posting).", true],
  ["PAN", "pan", "ABCPV1234F", "text", "The employee’s PAN (for TDS and Form 24Q)."],
  ["Month", "month", "", "text", "The month the salary is for: Oct-2026. Blank: the month chosen on the page."],
  ["Days paid", "days", 31, "qty", "The days the salary is paid for."]];
const PAY_MID = [["Gross pay", "gross", 0, "amount", "The total of the earnings. FinCom checks it is the sum of the Earning columns.", true],
  ["TDS (income tax)", "tds", 1000, "amount", "Income tax deducted this month. 0 when none."],
  ["Professional tax", "pt", 200, "amount", "Professional tax deducted. 0 when none."],
  ["PF (employee)", "pfEmp", 1800, "amount", "The employee’s PF. 0 when none."],
  ["ESI (employee)", "esiEmp", 0, "amount", "The employee’s ESI. 0 when none."]];
const PAY_END = [["Net pay", "net", 0, "amount", "What is paid to the employee. FinCom checks gross = net + every deduction, to the paisa.", true],
  ["PF (employer)", "pfEr", 1800, "amount", "The employer’s PF (not out of the employee’s pay). 0 when none."],
  ["ESI (employer)", "esiEr", 0, "amount", "The employer’s ESI. 0 when none."]];
const asCol = ([h, f, ex, t, say, need]) => col(h, f, ex, t, say, { need: !!need });
export const PAY_FIXED = PAY_FRONT.concat(PAY_MID, PAY_END).map((x) => x[0]);
const COMMON = { earn: ["Basic", "HRA", "Special allowance", "Conveyance"], ded: ["Advance recovery"] };
// the statutory heads (their own columns) and the employer's share are no Earning or Deduction column of their own
const STAT = /\b(tds|income\s*tax|prof(essional)?\.?\s*tax|p\.?\s?tax|e?pf|provident|esic?|employee\s*state)\b/i;
const cleanHead = (h) => String(h == null ? "" : h).replace(/\s+/g, " ").trim().slice(0, 50);
// heads: Tally's pay heads ({name: {type, stat}}: Payroll.data().heads); rows: salary rows kept with the books
export function payHeadsFor(o = {}) {
  const H = o.heads || {}, names = Object.keys(H).filter((n) => cleanHead(n));
  const ty = (n) => String((H[n] || {}).type || "") + " " + String((H[n] || {}).stat || "");
  const earnT = (n) => /earning|reimburse|bonus|gratuity/i.test(ty(n)) && !/employer/i.test(ty(n)), dedT = (n) => /deduction|loan|advance/i.test(ty(n)) && !/employer|earning|statutory/i.test(ty(n));
  const fromTally = { earn: names.filter((n) => earnT(n) && !STAT.test(n)), ded: names.filter((n) => dedT(n) && !STAT.test(n) && !STAT.test(ty(n))) };
  if (fromTally.earn.length) return { earn: fromTally.earn.map(cleanHead), ded: fromTally.ded.map(cleanHead), from: "tally" };
  const e = new Set(), d = new Set();
  (o.rows || []).forEach((r) => { Object.keys((r && r.earn) || {}).forEach((k) => e.add(cleanHead(k))); Object.keys((r && r.ded) || {}).forEach((k) => d.add(cleanHead(k))); });
  if (e.size) return { earn: Array.from(e).filter(Boolean), ded: Array.from(d).filter(Boolean), from: "kept" };
  return { earn: COMMON.earn.slice(), ded: COMMON.ded.slice(), from: "common" };
}
// the salary format's columns for these pay heads (the example row adds up: gross the earnings, net gross less deductions)
const EX_EARN = [20000, 8000, 6000, 2000];
export function payrollCols(heads, month) {
  const earn = (heads && heads.earn && heads.earn.length ? heads.earn : COMMON.earn), ded = heads && heads.ded ? heads.ded : COMMON.ded;
  const ec = earn.map((h, i) => col(EARN + h, "earn", EX_EARN[i] != null ? EX_EARN[i] : 1000, "amount", "Earning: " + h + " for the month. 0 when none. Add a column “Earning: <pay head>” for another earning."));
  const dc = ded.map((h, i) => col(DED + h, "ded", i === 0 ? 500 : 0, "amount", "Deduction: " + h + " out of the employee’s pay. 0 when none. Add a column “Deduction: <pay head>” for another deduction."));
  const front = PAY_FRONT.map(asCol), mid = PAY_MID.map(asCol), end = PAY_END.map(asCol);
  front[3].ex = month || "Oct-2026";
  const gross = ec.reduce((s, c) => s + c.ex, 0), dedSum = mid.slice(1).reduce((s, c) => s + c.ex, 0) + dc.reduce((s, c) => s + c.ex, 0);
  mid[0].ex = gross; end[0].ex = gross - dedSum;
  return front.concat(ec, mid, dc, end);
}
export function headsOf(kind, o = {}) { return (kind === "payroll" ? payrollCols(o.heads, o.month) : COLS[kind]).map((c) => c.h); }

// ---------------------------------------------------------------- is it FinCom's format?
const list = (a) => (a.length > 1 ? a.slice(0, -1).join(", ") + " and " + a[a.length - 1] : a.join(""));
const q = (h) => "“" + h + "”";
export function recognise(kind, head, marker) {
  const h = (head || []).map((x) => String(x == null ? "" : x).trim()), names = h.map(norm).filter(Boolean);
  const fixed = kind === "payroll" ? PAY_FIXED : (COLS[kind] || []).map((c) => c.h), fixedN = fixed.map(norm);
  const extra = kind === "payroll" ? (x) => /^(earning|deduction):/i.test(x) && cleanHead(x.replace(/^[^:]*:/, "")) : () => false;
  const missing = fixed.filter((f, i) => !names.includes(fixedN[i]));
  const twice = fixed.filter((f, i) => names.filter((n) => n === fixedN[i]).length > 1);
  // (review of 43de28ddc) a pay head column twice ("Earning: Basic" and, as uniqHead marks it, "Earning: Basic (2)") is
  // never read as two pay heads; and a statutory head (TDS, PT, PF, ESI) has its own column, never an Earning or Deduction
  // one (income tax out of the TDS column would be missing from 24Q)
  const ph = kind === "payroll" ? h.filter((x) => /^(earning|deduction):/i.test(x)) : [];
  const phKey = (x) => norm(x.replace(/ \(\d+\)$/, ""));
  ph.forEach((x, i) => { const k = phKey(x); if (ph.findIndex((y) => phKey(y) === k) < i && !twice.includes(x.replace(/ \(\d+\)$/, ""))) twice.push(x.replace(/ \(\d+\)$/, "")); });
  const stat = ph.filter((x) => STAT.test(x.replace(/^[^:]*:/, "")));
  const other = h.filter((x) => norm(x) && !fixedN.includes(norm(x)) && !extra(x));
  const earn = kind === "payroll" ? h.filter((x) => /^earning:/i.test(x) && extra(x)) : [];
  if (!missing.length && !twice.length && !other.length && !stat.length && (kind !== "payroll" || earn.length)) return { ok: true, kind };
  const near = !!(marker && marker.kind === kind) || (fixed.length - missing.length) / fixed.length >= 0.6 || stat.length > 0;
  if (!near) return { ok: false, near: false, note: "" };
  const why = [missing.length ? "no column " + list(missing.map(q)) : "", other.length ? "a column FinCom’s format does not have: " + list(other.map(q)) : "",
    twice.length ? list(twice.map(q)) + " twice" : "", kind === "payroll" && !earn.length && !missing.length ? "no “Earning: …” column" : "",
    stat.length ? list(stat.map(q)) + " as a pay head column: TDS, professional tax, PF and ESI each have their own column (“TDS (income tax)”, “Professional tax”, “PF (employee)”, “ESI (employee)”, “PF (employer)”, “ESI (employer)”): use those" : ""].filter(Boolean);
  return { ok: false, near: true, missing, other, note: "This looks like FinCom’s " + NAME[kind] + " format, but it has " + list(why) + ". So it is read by matching its columns, as any other sheet; download FinCom’s format again to have it read directly." };
}

// a salary layout that reads the format (payrollSheet.js apply): each "Earning: X" column the pay head X, each
// "Deduction: X" the deduction X. Made afresh each time, never saved with the client's layouts
export function payrollRule(head, sheet, PS) {
  const h = (head || []).map((x) => String(x == null ? "" : x).trim()), n = h.map(norm), m = { map: {}, earn: [], ded: [], earnAs: {} };
  PAY_FRONT.concat(PAY_MID, PAY_END).forEach(([label, f]) => { const i = n.indexOf(norm(label)); if (i >= 0) m.map[f] = n[i]; });
  h.forEach((x, i) => { const k = x.replace(/^[^:]*:/, "").trim(); if (/^earning:/i.test(x) && k) { m.earn.push(n[i]); m.earnAs[n[i]] = k; } else if (/^deduction:/i.test(x) && k) m.ded.push(n[i]); });
  const rule = PS.makeRule(h, sheet, m, { name: "FinCom’s salary format", at: "fincom" });
  rule.labels = h.map((x) => (/^(earning|deduction):/i.test(x) ? x.replace(/^[^:]*:/, "").trim() : x));
  rule.fincom = VERSION;
  return rule;
}
// the register engine's built-in format for it (registers.js SheetFmt.builtin; read by SheetFmt.apply)
export function registerFmt(side, head) {
  const n = (head || []).map(norm), map = {};
  COLS[side].forEach((c) => { if (n.includes(norm(c.h))) map[c.f] = norm(c.h); });
  return { id: "builtin:fincom-" + side, name: "FinCom’s " + NAME[side] + " format", builtin: "fincom", side, map, transforms: { date: "dmy", groupByNo: true } };
}

// the hidden marker sheet: A1 the mark, B1 the kind, C1 the version, D1 the data sheet's name
export function markerOf(sheets) {
  for (const s of sheets || []) {
    const r = ((s && s.grid) || [])[0] || [];
    if (String(s && s.n) === MARK_SHEET && String(r[0] || "").trim() === MARK && ["sales", "purchase", "payroll"].includes(String(r[1] || "").trim()))
      return { kind: String(r[1]).trim(), v: Number(r[2]) || 1, data: String(r[3] || "").trim() };
  }
  return null;
}
// the hidden marker sheet itself: never a sheet to choose
export const isMarker = (s) => String(s && s.n) === MARK_SHEET && String((((s && s.grid) || [])[0] || [])[0] || "").trim() === MARK;
// the workbook's sheet to read, by its marker (no "Which worksheet?" for FinCom's own workbook): {n, grid} or null
// (review of 43de28ddc) only when no other sheet has rows: a sheet added to the workbook ("October") is asked about as before
const rowsIn = (s) => ((s && s.grid) || []).filter((r) => (r || []).some((c) => String(c == null ? "" : c).trim() !== "")).length;
export function dataSheet(sheets, kind) {
  const m = markerOf(sheets);
  if (!m || (kind && m.kind !== kind)) return null;
  const own = (sheets || []).find((s) => s.n === m.data);
  if (!own || (sheets || []).some((s) => s !== own && s.n !== MARK_SHEET && s.n !== "How to fill" && rowsIn(s) > 1)) return null;
  return own;
}
// the salary format's Month column left blank on every row (the month picked on the page decides, and may be changed)
export function monthBlank(grid, hi) {
  const head = ((grid || [])[hi] || []).map(norm), i = head.indexOf("month");
  return i >= 0 && (grid || []).slice(hi + 1).every((r) => !r || String(r[i] == null ? "" : r[i]).trim() === "");
}
// the example row as it came in the download (every figure and word the same): taken out, and said
// (a figure as a figure, "10,000.00" or 10000 alike; the dates and the month are not compared: they read differently by
// the computer's time zone and the reader)
const cellText = (v) => {
  if (typeof v === "number") return String(Math.round(v * 100) / 100);
  const s = String(v == null ? "" : v).trim(), n = s.replace(/[,\s₹]/g, "");
  return /^-?\d+(\.\d+)?$/.test(n) ? String(Math.round(Number(n) * 100) / 100) : s.toLowerCase();
};
export function dropExample(kind, grid, hi, o = {}) {
  const raw = ((grid || [])[hi] || []).map((x) => String(x == null ? "" : x).trim()), head = raw.map(norm);
  // (the salary format's pay heads: the sheet's own Earning and Deduction columns, in their order, as it was made)
  const ph = (re) => raw.filter((x) => re.test(x)).map((x) => x.replace(/^[^:]*:/, "").trim());
  const cols = kind === "payroll" ? payrollCols(o.heads || { earn: ph(/^earning:/i), ded: ph(/^deduction:/i) }, o.month) : COLS[kind];
  const byN = {}; (cols || []).forEach((c) => { byN[norm(c.h)] = c; });
  const ex = (r) => head.every((n, i) => !n || !byN[n] || (byN[n].f === "month" || byN[n].t === "date" ? true : cellText(r[i]) === cellText(byN[n].ex)))
    && head.some((n, i) => n && byN[n] && byN[n].ex !== "" && byN[n].t !== "date" && cellText(r[i]) !== "");
  const keyCols = kind === "payroll" ? ["employeename", "pan"] : [norm(cols[1].h), norm(cols[4].h)];
  const sure = (r) => keyCols.every((k) => { const i = head.indexOf(k); return i >= 0 && byN[k] && cellText(r[i]) === cellText(byN[k].ex); });
  let dropped = 0;
  const out = (grid || []).filter((r, i) => { if (i <= hi || !r || !sure(r) || !ex(r)) return true; dropped++; return false; });
  return { grid: out, dropped, note: dropped ? "The example row of FinCom’s format (" + (kind === "payroll" ? cols[1].ex : cols[1].ex + ", " + cols[4].ex) + ") was left out." : "" };
}

// ---------------------------------------------------------------- the workbook
const FMT = { date: "dd-mmm-yyyy", amount: "#,##0.00", rate: "0.##", qty: "#,##0.##", text: "@" };
export function makeBook(X, kind, o = {}) {
  const cols = kind === "payroll" ? payrollCols(o.heads, o.month) : COLS[kind], name = DATA_SHEET[kind];
  const wb = new X.Workbook(); wb.creator = "FinCom"; wb.created = o.now || new Date(Date.UTC(2026, 0, 1));
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", ySplit: 1 }] });
  ws.addRow(cols.map((c) => c.h));
  ws.addRow(cols.map((c) => c.ex === "" ? null : c.ex));
  const head = ws.getRow(1); head.font = { bold: true }; head.alignment = { vertical: "middle", wrapText: true }; head.height = 30;
  cols.forEach((c, i) => {
    const k = ws.getColumn(i + 1);
    k.width = Math.max(12, Math.min(34, c.h.length + 4)); k.numFmt = FMT[c.t] || "@";
    if (c.need) head.getCell(i + 1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFDF2C7" } };
    head.getCell(i + 1).note = c.say;
    // the checks Excel can make as it is typed (a figure, a date, one of the list): rows 2 to 2000
    const v = c.t === "amount" ? { type: "decimal", operator: "greaterThanOrEqual", formulae: [-1e12], allowBlank: true, showErrorMessage: true, errorTitle: "A figure", error: "Type an amount in rupees, like 10000 or 10000.50." }
      : c.t === "date" ? { type: "date", operator: "greaterThan", formulae: [new Date(Date.UTC(2017, 5, 30))], allowBlank: true, showErrorMessage: true, errorTitle: "A date", error: "Type a date from 1 July 2017 on, like 05-Oct-2026." }
      : c.t === "rate" ? { type: "list", formulae: ['"' + ratesForTemplate().join(",") + '"'], allowBlank: true, showErrorMessage: true, errorTitle: "GST rate", error: "Choose a GST rate from the list." }
      : c.list === "states" ? { type: "list", formulae: [MARK_SHEET + "!$F$1:$F$" + STATES.length], allowBlank: true, showErrorMessage: true, errorTitle: "Place of supply", error: "Choose the state from the list." }
      : Array.isArray(c.list) ? { type: "list", formulae: ['"' + c.list.join(",") + '"'], allowBlank: true, showErrorMessage: true, error: "Choose from the list: " + c.list.join(", ") + "." } : null;
    if (v) { const L = colLetter(i + 1); ws.dataValidations.add(L + "2:" + L + "2000", v); }
  });
  // How to fill, in plain words
  const how = wb.addWorksheet("How to fill");
  const lines = HOW[kind](o).concat(["", "The columns:"]);
  lines.forEach((t) => how.addRow([t]));
  how.addRow(["Column", "What to put", "Must fill"]).font = { bold: true };
  cols.forEach((c) => how.addRow([c.h, c.say, c.need ? "Yes" : ""]));
  how.getColumn(1).width = 34; how.getColumn(2).width = 110; how.getColumn(3).width = 10;
  how.getRow(1).font = { bold: true, size: 13 };
  // the marker (and the state list the Place of supply column offers): hidden
  const mk = wb.addWorksheet(MARK_SHEET, { state: "hidden" });
  mk.getCell("A1").value = MARK; mk.getCell("B1").value = kind; mk.getCell("C1").value = VERSION; mk.getCell("D1").value = name;
  STATES.forEach((s, i) => { mk.getCell("F" + (i + 1)).value = s; });
  return wb;
}
function colLetter(n) { let s = ""; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
const HOW = {
  sales: () => ["FinCom’s sales register format: how to fill",
    "One row for each line of an invoice. An invoice of several lines takes several rows with the same invoice number.",
    "Replace the example row (Made Up Traders) with your invoices; if it is left as it is, FinCom leaves it out.",
    "Keep the column names as they are: FinCom then reads the sheet directly, with nothing to match. You may change the order of the columns, but do not rename, add or remove one (FinCom would then read it as any other sheet, by matching its columns).",
    "Yellow headings must be filled. Amounts in rupees; dates as dates.",
    "Upload it on Sales (Upload invoices). Every invoice is checked (taxable + GST = total, to the paisa; the same invoice number twice; the customer and ledgers in Tally) and shown for review before anything is posted to Tally.",
    "TCS on sales is not read from this sheet."],
  purchase: () => ["FinCom’s purchase register format: how to fill",
    "One row for each line of a bill. A bill of several lines takes several rows with the same bill number.",
    "Replace the example row (Sample Stationers) with your bills; if it is left as it is, FinCom leaves it out.",
    "Keep the column names as they are: FinCom then reads the sheet directly, with nothing to match. You may change the order of the columns, but do not rename, add or remove one (FinCom would then read it as any other sheet, by matching its columns).",
    "Yellow headings must be filled. Amounts in rupees; dates as dates.",
    "Upload it on Purchase (Upload bills). Every bill is checked (taxable + GST = total, to the paisa; the same bill twice; the supplier and ledgers in Tally) and shown for review before anything is posted to Tally.",
    "TDS is not typed here: FinCom works it out on each bill, as for any bill, and shows it on review."],
  payroll: (o) => ["FinCom’s salary sheet format: how to fill",
    "One row for each employee, for one month.",
    "Replace the example row (Asha Verma) with your employees; if it is left as it is, FinCom leaves it out.",
    o.from === "tally" ? "The Earning and Deduction columns are this client’s pay heads in Tally." : o.from === "kept" ? "The Earning and Deduction columns are the pay heads of the salary months kept in FinCom for this client." : "The Earning and Deduction columns are common pay heads: rename them to this client’s pay heads (keep “Earning: ” or “Deduction: ” in front).",
    "A column “Earning: <pay head>” is an earning, “Deduction: <pay head>” a deduction out of pay: add or take out such columns as the client needs. Keep the other column names as they are: FinCom then reads the sheet directly, with nothing to match.",
    "Yellow headings must be filled. Amounts in rupees.",
    "Upload it on Payroll (Upload salary sheet). Every employee is checked (gross = the earnings, gross = net + deductions, to the paisa; no one twice; one month) and shown before it is kept and posted to Tally."],
};
const FILE = { sales: "FinCom sales register format", purchase: "FinCom purchase register format", payroll: "FinCom salary sheet format" };
export const fileName = (kind, o = {}) => FILE[kind] + (o.client ? " - " + String(o.client).replace(/[^A-Za-z0-9 .&-]+/g, "").trim().slice(0, 40) : "") + ".xlsx";

// in the page: ExcelJS loaded once from this site, the workbook saved
const G = globalThis;
async function ensureExcelJs() {
  if (G.ExcelJS) return G.ExcelJS;
  if (!G.TDS_ASSETS || typeof G.loadScriptOnce !== "function") throw new Error("Excel files cannot be made on this page");
  await G.loadScriptOnce("exceljs.min.js");
  if (!G.ExcelJS) throw new Error("Excel files cannot be made on this page");
  return G.ExcelJS;
}
export async function download(kind, o = {}) {
  try {
    const X = await ensureExcelJs(), wb = makeBook(X, kind, o), buf = await wb.xlsx.writeBuffer(), name = fileName(kind, o);
    await G.saveFile(name, new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
    return name;
  } catch (e) { if (typeof G.toast === "function") G.toast("Could not make FinCom’s format: " + ((e && e.message) || e)); return ""; }
}
