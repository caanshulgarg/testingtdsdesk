// The Final ITC Excel (the owner, 18-Dec-2026: "we have downloaded Excel for 2B and redo and purchase also .. I need that
// Excel with download and upload button for GST credit to be taken in 3B"): Purchase › Final ITC, Download Excel and Upload
// Excel at the top of the tab. Loaded when one is pressed (ExcelJS, the site's assets/exceljs.min.js).
//
//   Final ITC   one row a line of the month's 2B reconciliation (ITCF.month: a bill, a 2B line, or both matched): the
//               supplier's GSTIN and name, invoice and date, taxable value, IGST, CGST, SGST, cess (locked); the status in
//               2B; what FinCom proposes (Claim now · Defer · Reverse · Ineligible, with the reason: 17(5), reverse charge,
//               16(4), not in 2B …); what is in force now; and to fill: Decision (the four, or blank: left as it is), Defer
//               to month, Remarks. A hidden Key ties the row to its line; a hidden Check holds its 2B status and amounts
//               at the download (a file older than 2B or the books now is refused row by row: download again).
//   Table 4     GSTR-3B table 4 of the month as FinCom has it at the download: 4(A)(1)-(5), 4(A), 4(B)(1), 4(B)(2), 4(C),
//               4(D)(1), 4(D)(2)
//   About       the client, GSTIN and month (a file of another month or GSTIN is refused)
//
// Brought back (plan): the About sheet's month, registration, client and GSTIN must be this one's (blank: refused); each
// row is matched to its line by the Key, and the line's GSTIN, invoice number and date must be the file's (a row without
// a Key is found by those three, when only one line has them); a decision must be one of the four (and one the line may
// take); a blank Decision is FinCom's proposal; amounts changed in the file are flagged and never used; every row refused
// says why (the review of 2ba5ac184: a note never Ineligible or Reversed; 2B's "not available" never claimed; Defer needs
// its month, and a month needs Defer; the same line twice with different decisions; 2B changed since the download);
// nothing changed, nothing written (a second upload of the same file changes nothing). The plan is the 2B reconciliation's own Excel import (ITCF.preview, ITCF.applyImport:
// the decisions are the lines' decisions, books.itcDec, kept per client and line, so GSTR-3B table 4 reads them), with
// table 4 now and after the changes, worked out before anything is kept.
//   make(reg, M) -> {buffer, name, data}   download(reg, M)   read(file|buffer) -> {meta, rows}   plan(reg, M, x)   apply(reg, M, plan)
const G = globalThis;
const H = ["igst", "cgst", "sgst", "cess"];
export const VERSION = "fincom-final-itc-2";
// (the first format, fincom-final-itc-1, was never released and is not read: its untouched rows were FinCom's proposal)
const READS = [VERSION];
export const SH = { lines: "Final ITC", t4: "Table 4", about: "About", lists: "Lists" };
export const CHOICES = ["Claim now", "Defer", "Reverse", "Ineligible"];
const STATUS = { matched: "Matched", diff: "Mismatched", "2b": "Only in 2B", books: "Only in books", ims: "Rejected/pending in IMS", cf: "Carried forward" };
const T4 = [["4A1", "4(A)(1) Import of goods"], ["4A2", "4(A)(2) Import of services"], ["4A3", "4(A)(3) Inward supplies on reverse charge"], ["4A4", "4(A)(4) Inward supplies from ISD"],
  ["4A5", "4(A)(5) All other ITC"], ["4A", "4(A) Total ITC available"], ["4B1", "4(B)(1) Reversed: rules 38, 42, 43 and section 17(5)"], ["4B2", "4(B)(2) Reversed: others"],
  ["4C", "4(C) Net ITC available, (A) less (B)"], ["4D1", "4(D)(1) ITC reclaimed"], ["4D2", "4(D)(2) Ineligible ITC: section 16(4) and place of supply"]];
export const T4_LABEL = Object.fromEntries(T4);
// the columns of the Final ITC sheet
const C = {}; ["key", "gstin", "party", "no", "date", "taxable", "igst", "cgst", "sgst", "cess", "tax", "status", "propose", "why", "now", "dec", "defer", "remarks", "fp", "was"].forEach((k, i) => { C[k] = i + 1; });
const NF = "#,##0.00;[Red]-#,##0.00";
const n2 = (v) => Math.round((+v || 0) * 100) / 100;
const tot = (o) => n2(H.reduce((a, k) => a + (+((o || {})[k]) || 0), 0));
// the line as 2B and the books have it (Check): its status and its tax in each
const fpOf = (r) => (STATUS[r.chip] || "") + "|" + tot(r.bTax) + "|" + tot(r.pTax);
const lab = (ym) => (ym ? GSTR.label(ym) : "");
const day = (d) => (/^\d{8}$/.test(String(d || "")) ? d.slice(6, 8) + "-" + d.slice(4, 6) + "-" + d.slice(0, 4) : String(d || ""));
const normNo = (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, "").replace(/^0+/, "");
const normDay = (s) => { const t = String(s || "").trim(); let m = t.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/); if (m) return m[3] + m[2].padStart(2, "0") + m[1].padStart(2, "0");
  m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return m[1] + m[2] + m[3]; return t.replace(/\D/g, "").slice(0, 8); };

async function excelJs() {
  if (G.ExcelJS) return G.ExcelJS;
  if (typeof G.loadScriptOnce !== "function") throw new Error("exceljs.min.js could not be loaded");
  await G.loadScriptOnce("exceljs.min.js");
  if (!G.ExcelJS) throw new Error("exceljs.min.js could not be loaded");
  return G.ExcelJS;
}

// ---------- a line's figures and words
export function lineAmt(r) {
  const two = r.kind === "2b" || r.kind === "rej", a = (two ? r.pTax : r.bTax) || r.pTax || r.bTax || {};
  const docs = r.docs && r.docs.length && !two ? r.docs : null, p = r.p || {};
  const taxable = docs ? docs.reduce((s, d) => s + (+d.taxable || 0) * (d.dir || 1), 0) : (+p.taxable || 0) * (p.dir || 1);
  const o = { taxable: n2(taxable) }; H.forEach((k) => { o[k] = n2(a[k]); }); return o;
}
// what a credit (ITCF.credit's: {code, C, el}) means in the four words, with the reason
export function wordsOf(r, e, M) {
  if (r.fixed) {
    const f = String(r.fixed);
    if (/reverse charge/.test(f)) return ["Claim now", "reverse charge: through the books, 4(A)(3)"];
    if (/import/.test(f)) return ["Claim now", "import: through the bill of entry, 4(A)(1)"];
    if (/not available|ineligible/.test(f)) return ["Ineligible", f];
    return ["As booked", f];
  }
  if (r.na) return ["Ineligible", "2B: credit not available (section 16(4) or place of supply), 4(D)(2)"];
  if (e.el === "ineligible") return ["Ineligible", "section 17(5)" + (r.defE === "ineligible" ? " (as the books have it)" : "")];
  if (e.el === "notours") return ["Reverse", "not our purchase"];
  if (r.noItc && !e.C) return ["Ineligible", r.noItc];
  if (e.hold) return ["Defer", e.hold];
  if (e.C === M) return ["Claim now", r.kind === "books" ? "taken though not in 2B" : r.status === "diff" ? "the lower of the books and 2B (section 16(2)(aa))" : "in 2B"];
  if (e.C && e.C > M) return ["Defer", "credit in " + lab(e.C) + (r.tm && r.tm > M ? ": in " + lab(r.tm) + "'s 2B" : "")];
  if (e.C && e.C < M) return ["Claim now", "taken in " + lab(e.C)];
  if (e.code === "reverse") return ["Reverse", "reversed / not taken"];
  if (r.kind === "books") return ["Defer", "not in 2B yet: carried forward until the supplier reports it (section 16(2)(aa))"];
  if (r.kind === "2b") return ["Defer", "only in 2B: book it in Tally to take it"];
  if (r.kind === "rej") return ["Reverse", "rejected in IMS"];
  return ["Defer", e.code === "follow" || e.code === "correct" ? "following up with the supplier" : "carried forward"];
}
// the person's decision on the line in the four words ("" none: FinCom's rule); and its month for Defer
export function decOf(r) {
  if (r.fixed) return { dec: "", ym: "" };
  const s = r.s || {}, d = s.d && (r.allow || []).includes(s.d) && !(r.e && r.e.drop) ? s.d : "";
  if (s.el === "ineligible" && !r.cn && (!d || d === "now" || d === "booksnow")) return { dec: "Ineligible", ym: "" };
  if (!d) return { dec: "", ym: "" };
  if (d === "now" || d === "booksnow") return { dec: "Claim now", ym: "" };
  if (d === "reverse") return { dec: "Reverse", ym: "" };
  return { dec: "Defer", ym: d === "later" ? s.ym || "" : "" };
}

// ---------- the workbook
export function data(reg, M) {
  const mo = ITCF.month(reg, M), T = ITCF.table4(reg, M);
  const rows = mo.rows.slice().sort((a, c) => String(a.party || "").localeCompare(String(c.party || "")) || String(a.date || "").localeCompare(String(c.date || ""))).map((r) => {
    const [propose, why] = wordsOf(r, ITCF.credit(r, null), M), [now] = wordsOf(r, r.e, M), d = decOf(r);
    return { key: r.key, gstin: r.gstin || "", party: r.party || "", no: r.no || r.bookNo || "", date: r.date || "", amt: lineAmt(r), status: STATUS[r.chip] || "", propose, why, now, dec: d.dec, defer: lab(d.ym), remarks: (r.s && r.s.note) || "", fixed: !!r.fixed, fp: fpOf(r), was: d.dec + "|" + lab(d.ym) };
  });
  const co = (typeof CO === "function" && CO()) || {};
  return { reg, M, label: lab(M), gstin: (GSTR.gstins(S.books) || []).find((x) => x.slice(0, 2) === reg) || "", client: co.name || "", cid: S.coId || "", rows, table4: T.lines,
    months: ITCF.months(M).filter((m) => m > M).map(lab) };
}

export async function build(ExcelJS, d) {
  const wb = new ExcelJS.Workbook(); wb.creator = "FinCom"; wb.created = new Date();
  const prot = { selectLockedCells: true, selectUnlockedCells: true, formatColumns: true, formatRows: true, autoFilter: true, sort: false };
  const head = (ws, names, widths) => {
    ws.addRow(names); const r = ws.getRow(1); r.font = { bold: true }; r.alignment = { vertical: "middle", wrapText: true }; r.height = 30;
    r.eachCell((c) => { c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFEFF3F8" } }; });
    widths.forEach((w, i) => { ws.getColumn(i + 1).width = w; }); ws.views = [{ state: "frozen", ySplit: 1 }];
  };
  const open = (c) => { c.protection = { locked: false }; c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFFFBE6" } }; };
  const wl = wb.addWorksheet(SH.lines);
  head(wl, ["Key (do not change)", "Supplier GSTIN", "Supplier", "Invoice no.", "Invoice date", "Taxable value", "IGST", "CGST", "SGST", "Cess", "Total tax", "2B status", "FinCom proposes", "Reason", "In force now",
    "Decision (Claim now, Defer, Reverse, Ineligible; blank: FinCom's proposal)", "Defer to month", "Remarks", "Check (do not change)", "As downloaded (do not change)"], [6, 17, 30, 16, 12, 14, 12, 12, 12, 10, 13, 20, 15, 44, 13, 24, 14, 30, 6, 6]);
  wl.getColumn(C.key).hidden = true; wl.getColumn(C.fp).hidden = true; wl.getColumn(C.was).hidden = true;
  ["taxable", "igst", "cgst", "sgst", "cess", "tax"].forEach((k) => { wl.getColumn(C[k]).numFmt = NF; });
  const nm = Math.max(1, d.months.length);
  d.rows.forEach((x, j) => {
    const r = j + 2, v = [];
    v[C.key] = x.key; v[C.gstin] = x.gstin; v[C.party] = x.party; v[C.no] = x.no; v[C.date] = day(x.date);
    ["taxable", "igst", "cgst", "sgst", "cess"].forEach((k) => { v[C[k]] = x.amt[k]; });
    v[C.tax] = { formula: "SUM(G" + r + ":J" + r + ")", result: tot(x.amt) };
    v[C.status] = x.status; v[C.propose] = x.propose; v[C.why] = x.why; v[C.now] = x.now; v[C.dec] = x.dec; v[C.defer] = x.defer; v[C.remarks] = x.remarks; v[C.fp] = x.fp; v[C.was] = x.was;
    const row = wl.addRow(v.slice(1));
    if (x.fixed) return;
    [C.dec, C.defer, C.remarks].forEach((i) => open(row.getCell(i)));
    row.getCell(C.dec).dataValidation = { type: "list", allowBlank: true, formulae: ["'" + SH.lists + "'!$A$1:$A$4"], showErrorMessage: true, errorTitle: "Decision", error: "Claim now, Defer, Reverse or Ineligible (blank: FinCom's proposal)." };
    row.getCell(C.defer).dataValidation = { type: "list", allowBlank: true, formulae: ["'" + SH.lists + "'!$B$1:$B$" + nm], showErrorMessage: true, errorTitle: "Defer to month", error: "Choose a month after " + d.label + "." };
  });
  const last = d.rows.length + 1, tr = wl.getRow(last + 1);
  tr.getCell(C.party).value = "Total: " + d.rows.length + " lines";
  ["taxable", "igst", "cgst", "sgst", "cess", "tax"].forEach((k) => { const L = String.fromCharCode(64 + C[k]); tr.getCell(C[k]).value = { formula: "SUM(" + L + "2:" + L + Math.max(2, last) + ")", result: n2(d.rows.reduce((a, x) => a + (k === "tax" ? tot(x.amt) : x.amt[k]), 0)) }; });
  tr.font = { bold: true };
  wl.autoFilter = { from: "A1", to: "R1" };
  await wl.protect("", prot);
  const wt = wb.addWorksheet(SH.t4);
  head(wt, ["GSTR-3B table 4 · " + d.label + " (as in FinCom when downloaded)", "IGST", "CGST", "SGST", "Cess", "Total", "Code"], [60, 15, 15, 15, 15, 16, 6]);
  wt.getColumn(7).hidden = true;
  const L4 = Object.fromEntries(d.table4);
  T4.forEach(([k, l]) => { const o = L4[k] || {}; const row = wt.addRow([l].concat(H.map((h) => n2(o[h])), [tot(o), k])); if (k === "4A" || k === "4C") row.font = { bold: true }; });
  for (let i = 2; i <= 6; i++) wt.getColumn(i).numFmt = NF;
  wt.addRow([]); wt.addRow(["Change a Decision on “Final ITC” and upload this file in FinCom (Purchase › Final ITC › Upload Excel): a preview shows table 4 now and after, before anything is kept."]);
  await wt.protect("", prot);
  const wa = wb.addWorksheet(SH.about);
  wa.getColumn(1).width = 22; wa.getColumn(2).width = 60;
  [["Client", d.client], ["GSTIN", d.gstin], ["Month", d.label], ["Month code", d.M], ["Registration", d.reg], ["Client id", d.cid], ["Made", new Date().toISOString()], ["Format", VERSION]].forEach((x) => wa.addRow(x));
  await wa.protect("", prot);
  const ls = wb.addWorksheet(SH.lists, { state: "hidden" });
  for (let i = 0; i < Math.max(4, nm); i++) ls.addRow([CHOICES[i] || null, d.months[i] || null]);
  return wb;
}

export async function make(reg, M) {
  const ExcelJS = await excelJs(), d = data(reg, M), wb = await build(ExcelJS, d), buffer = await wb.xlsx.writeBuffer();
  return { buffer, data: d, name: String(d.client || "client").replace(/[^A-Za-z0-9]+/g, "-") + "-Final-ITC-" + (d.gstin || reg) + "-" + d.label.replace(/[^A-Za-z0-9]+/g, "-") + ".xlsx" };
}
export async function download(reg, M) {
  const x = await make(reg, M);
  await saveFile(x.name, new Blob([x.buffer], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }));
  return x;
}

// ---------- reading one back
const val = (c) => {
  let v = c && c.value;
  if (v == null) return null;
  if (typeof v === "object" && !(v instanceof Date)) {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join("");
    if ("result" in v) return v.result == null ? null : v.result;
    if ("formula" in v || "sharedFormula" in v || "error" in v) return null;
    if ("text" in v) return v.text;
  }
  return v;
};
const txt = (c) => { const v = val(c); return v == null ? "" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v).trim(); };
export async function read(src) {
  const ExcelJS = await excelJs(), wb = new ExcelJS.Workbook();
  await wb.xlsx.load(src && typeof src.arrayBuffer === "function" ? await src.arrayBuffer() : src);
  const ab = wb.getWorksheet(SH.about), wl = wb.getWorksheet(SH.lines);
  if (!ab || !wl) throw new Error("this is not FinCom's Final ITC Excel (its “Final ITC” or “About” sheet is missing)");
  const meta = {}; ab.eachRow((r) => { const k = txt(r.getCell(1)), v = txt(r.getCell(2)); if (k === "Month code") meta.month = v; if (k === "Registration") meta.reg = v; if (k === "GSTIN") meta.gstin = v; if (k === "Client id") meta.cid = v; if (k === "Format") meta.format = v; });
  if (!READS.includes(meta.format)) throw new Error("this is not FinCom's Final ITC Excel, or one made by another version (" + (meta.format || "no format") + "): download it again");
  const rows = [];
  wl.eachRow((r, i) => {
    if (i === 1) return;
    const g = (k) => txt(r.getCell(C[k])), key = g("key"), gstin = g("gstin"), no = g("no");
    if (!key && !gstin && !no) return;
    const amt = {}; ["taxable"].concat(H).forEach((k) => { const v = val(r.getCell(C[k])); amt[k] = v == null || v === "" ? null : n2(v); });
    rows.push({ row: i, key, gstin, party: g("party"), no, date: normDay(g("date")), amt, status: g("status"), fp: meta.format === VERSION ? g("fp") : "", was: meta.format === VERSION ? g("was") : null, dec: g("dec"), defer: g("defer"), remarks: g("remarks") });
  });
  return { meta, rows };
}

// ---------- what the file changes
const t4Of = (reg, M) => Object.fromEntries(ITCF.table4(reg, M).lines.map(([k, v]) => [k, H.reduce((o, h) => { o[h] = n2(v[h]); return o; }, {})]));
// the words of a row refused (each says why), and of a row kept with a warning
export const WHY = {
  stale: "2B has changed since this file was downloaded — download again",
  moved: "the books or 2B have changed since this file was downloaded — download again",
  noMonth: "pick the month to defer to",
  unchanged: "not changed (the books or 2B changed since this file was downloaded)",
  blk: "Tally marks this as blocked credit (17(5)): it stays in 4(A) and is reversed in 4(B)(1), so it cannot be Reversed or Deferred: choose Claim now (to claim it anyway), or leave the Decision blank",
  note: "a credit note always reduces the credit in the month it is taken, so it cannot be Ineligible or Reversed: choose Claim now, or Defer with the month",
  notDefer: "“Defer to month” is filled but the Decision is not Defer: clear the month, or choose Defer",
  blocked: "Tally marks this as blocked credit (17(5)) — claiming it anyway",
};
const gstinOf = (reg) => (GSTR.gstins(S.books) || []).find((x) => x.slice(0, 2) === reg) || "";
// the file is this client's, registration's, GSTIN's and month's ("" yes; else the words): the About sheet's cells needed
export function check(reg, M, meta) {
  const m = meta || {}, miss = [!m.month && "month", !m.reg && "registration", !m.cid && "client"].filter(Boolean), g = gstinOf(reg);
  if (miss.length) return "The About sheet of this file has no " + miss.join(", ") + ": download the file again from FinCom.";
  if (m.cid !== String(S.coId || "")) return "This file is another client's: open that client first.";
  if (m.reg !== reg || m.month !== M) return "This file is for " + (m.gstin || m.reg) + ", " + lab(m.month) + ": open that month and GSTIN first.";
  if (g && String(m.gstin || "").toUpperCase() !== g.toUpperCase()) return "This file is for GSTIN " + (m.gstin || "(none)") + ", not this client's " + g + ": download the file again from FinCom.";
  return "";
}
export function plan(reg, M, x) {
  const stop = check(reg, M, x.meta);
  if (stop) return { stop, n: 0, rows: 0, refused: [], warns: [], amtFlags: [], unknown: [], dup: [], missing: [], before: {}, after: {}, pv: { changes: [], eligs: [], notes: [], refused: [] }, xr: [], wanted: 0 };
  const mo = ITCF.month(reg, M), byKey = new Map(mo.rows.map((r) => [r.key, r])), byOld = new Map(), byId = new Map();
  const idOf = (g, no, dt) => String(g || "").toUpperCase() + "|" + normNo(no) + "|" + String(dt || "");
  const put = (m, k, r) => { const a = m.get(k); if (a) a.push(r); else m.set(k, [r]); };
  mo.rows.forEach((r) => { if (r.oldKey) put(byOld, r.oldKey, r); put(byId, idOf(r.gstin, r.no || r.bookNo, r.date), r); });
  const months = new Map(ITCF.months(M).filter((m) => m > M).map((m) => [lab(m).toLowerCase(), m]));
  const refused = [], warns = [], amtFlags = [], unknown = [], dup = [], groups = new Map();
  const at = (y, r) => "row " + y.row + " (" + [(r && r.party) || y.party, (r && (r.no || r.bookNo)) || y.no].filter(Boolean).join(" ") + ")";
  const no = (y, why, r) => { refused.push({ y, why: at(y, r) + ": " + why }); };
  (x.rows || []).forEach((y) => {
    const same = (z) => String(z.gstin || "").toUpperCase() === String(y.gstin || "").toUpperCase() && normNo(z.no || z.bookNo) === normNo(y.no) && String(z.date || "") === y.date;
    let r = y.key ? byKey.get(y.key) || null : null;
    // a file made before two bills of one supplier with one number were told apart: its key, when the date says which
    if (!r && y.key && byOld.has(y.key)) {
      const c = byOld.get(y.key).filter(same);
      if (c.length !== 1) { no(y, "its Key is shared by two bills (the same invoice number from the same supplier) and its date does not say which: download the file again"); return; }
      r = c[0];
    }
    if (r && !same(r)) { no(y, "its GSTIN, invoice number or date is not the line's (" + (r.gstin || "") + " " + (r.no || r.bookNo || "") + " " + day(r.date) + ")"); return; }
    if (!r && !y.key) {
      const c = byId.get(idOf(y.gstin, y.no, y.date)) || [];
      if (c.length > 1) { no(y, "two lines have this GSTIN, invoice number and date: download the file again (its hidden Key tells them apart)"); return; }
      r = c[0] || null;
    }
    if (!r) { unknown.push(y); no(y, "not a line of " + lab(M) + " here"); return; }
    put(groups, r.key, { r, y });
  });
  // a line on two rows: the same decision, month and remark is one; different ones: every copy refused
  const rows2 = [], sig = (y) => [String(y.dec || "").trim().toLowerCase(), String(y.defer || "").trim().toLowerCase(), String(y.remarks || "").trim()].join("|");
  groups.forEach((list) => {
    if (list.some((z) => sig(z.y) !== sig(list[0].y))) { list.forEach((z) => { dup.push(z.y); no(z.y, "the same line is on rows " + list.map((q) => q.y.row).join(", ") + " with different decisions: keep one", z.r); }); return; }
    rows2.push(list[0]);
  });
  // the decisions, as the 2B reconciliation's Excel would bring them (ITCF.preview: the choices a line may take, the
  // months filed, locked). A row refused brings nothing (not its remark either)
  const xr = [], wantOf = new Map(), E = ITCF.ELIG_LABEL;
  rows2.forEach(({ r, y }) => {
    const dec = String(y.dec || "").trim(), cur = decOf(r), word = CHOICES.find((c) => c.toLowerCase() === dec.toLowerCase());
    const ym = y.defer ? months.get(String(y.defer).toLowerCase()) || (/^\d{6}$/.test(y.defer) && y.defer > M ? y.defer : null) : "";
    // the Decision as downloaded (not touched in the file), and the remark too
    const same = (!dec || word) && ym !== null && y.was === (word || "") + "|" + (ym ? lab(ym) : ""), untouched = same && String(y.remarks || "") === String((r.s && r.s.note) || "");
    const stale = y.status && y.status !== (STATUS[r.chip] || "") ? WHY.stale : y.fp && y.fp !== fpOf(r) ? WHY.moved : "";
    if (stale && untouched) { warns.push(at(y, r) + ": " + WHY.unchanged); return; }
    if (stale) return no(y, stale, r);
    const a = lineAmt(r), moved = ["taxable"].concat(H).filter((k) => y.amt[k] != null && Math.abs(y.amt[k] - a[k]) >= 0.01);
    if (moved.length) amtFlags.push({ r, y, fields: moved.map((k) => (k === "taxable" ? "Taxable" : k === "cess" ? "Cess" : k.toUpperCase()) + " " + y.amt[k] + " (FinCom " + a[k] + ")") });
    if (r.fixed) { if (y.dec && y.dec !== decOf(r).dec) no(y, (r.fixed || "taken as booked") + ": no decision here", r); return; }
    if (dec && !word) return no(y, "“" + dec + "” is not Claim now, Defer, Reverse or Ineligible", r);
    if (ym === null) return no(y, "“" + y.defer + "” is not a month after " + lab(M), r);
    if (ym && word !== "Defer") return no(y, WHY.notDefer, r);
    const row = { key: r.key, dec: DEC_LABEL(r.show.code), takeIn: r.show.ym ? lab(r.show.ym) : "", note: y.remarks, elig: null };
    const want = { dec: word || "", ym: word === "Defer" ? ym : "" };
    // the Decision as downloaded (not touched in the file): nothing to change, whatever was decided since in FinCom (said)
    if (same) {
      if (y.was !== cur.dec + "|" + lab(cur.ym)) warns.push(at(y, r) + ": FinCom now says " + (cur.dec ? cur.dec + (cur.ym ? " to " + lab(cur.ym) : "") : wordsOf(r, r.e, M)[0] + " (its proposal)") + " (changed after this file was downloaded) — kept");
      xr.push(row); return;
    }
    if (want.dec === cur.dec && (want.dec !== "Defer" || (want.ym || "") === (cur.ym || ""))) { xr.push(row); return; }
    if (r.cn && (want.dec === "Ineligible" || want.dec === "Reverse")) return no(y, WHY.note, r);
    if (r.na && (want.dec === "Claim now" || want.dec === "Defer")) return no(y, ITCF.whyNot(r), r);
    if (r.blk && (want.dec === "Reverse" || want.dec === "Defer")) return no(y, WHY.blk, r);
    if (want.dec === "Defer" && !want.ym) return no(y, WHY.noMonth, r);
    const el = r.el || r.defE || "eligible", nowC = r.kind === "books" ? "booksnow" : "now";
    // blank: FinCom's proposal (the person's decision and eligibility taken off)
    if (!want.dec) { row.dec = ""; row.takeIn = ""; if (el !== (r.defE || "eligible")) row.elig = E[r.defE || "eligible"]; }
    else if (want.dec === "Claim now") {
      row.dec = DEC_LABEL(nowC); row.takeIn = "";
      if (el !== "eligible") row.elig = E.eligible;
      if (r.defE === "ineligible") warns.push(at(y, r) + ": " + (Object.keys(r.blkBy || {}).length ? WHY.blocked : (r.noItc || "no credit as booked") + " — claiming it anyway"));
    } else if (want.dec === "Defer") {
      row.dec = DEC_LABEL("later"); row.takeIn = lab(want.ym);
      const c = ITCF.credit(r, Object.assign({}, r.s || {}, { d: "later", ym: want.ym, k: r.kind }));
      if (c.hold) warns.push(at(y, r) + ": deferred to " + lab(want.ym) + ", but " + c.hold);
    }
    // Reverse: the credit is not taken at all (out of 4(A)), as before; not reversed in 4(B)
    else if (want.dec === "Reverse") { row.dec = DEC_LABEL("reverse"); row.takeIn = ""; if (el === "ineligible") row.elig = E[r.defE || "eligible"]; }
    // Ineligible on a line 2B says is not available: FinCom's proposal (4(D)(2))
    else if (r.na) { row.dec = ""; row.takeIn = ""; warns.push(at(y, r) + ": Ineligible: " + ITCF.whyNot(r) + " (FinCom's proposal)"); }
    // Ineligible (section 17(5)): the credit in 4(A) and reversed in 4(B)(1), in the month, whatever was decided before
    else { row.elig = E.ineligible; if (r.e.C !== M) { row.dec = DEC_LABEL(nowC); row.takeIn = ""; } }
    wantOf.set(r.key, want);
    xr.push(row);
  });
  const pv = ITCF.preview(reg, M, { rows: xr, inreg: [], adj: [] });
  pv.adj = { add: [], edit: [], del: [], bad: [] };
  pv.refused.forEach((z) => refused.push({ y: { row: "" }, why: ((z.r && (z.r.party || "")) + " " + ((z.r && (z.r.no || z.r.bookNo)) || "")).trim() + ": " + z.why }));
  const before = t4Of(reg, M);
  let after = before;
  const n = pv.changes.length + pv.notes.length + pv.eligs.length;
  if (n) after = simulate(reg, M, pv);
  return { pv, xr, n, rows: Array.from(groups.values()).reduce((k, l) => k + l.length, 0), refused, warns, amtFlags, unknown, dup, missing: mo.rows.filter((r) => !groups.has(r.key)), before, after, wanted: wantOf.size };
}
const DEC_LABEL = (c) => ITCF.DEC_LABEL[c] || "";
// table 4 after the changes, worked out on a copy: the decisions put in, the table read, the decisions as they were
function simulate(reg, M, pv) {
  const b = S.books, keep = b.itcDec, sv = G.saveBooks;
  G.saveBooks = () => Promise.resolve();
  try { ITCF.applyImport(reg, M, pv); return t4Of(reg, M); } finally { b.itcDec = keep; G.saveBooks = sv; }
}
// Apply: the months filed or locked checked again (one filed since the preview: nothing kept, the words why)
export function apply(reg, M, p) {
  if (!p.n) return { n: 0 };
  const pv = ITCF.preview(reg, M, { rows: p.xr, inreg: [], adj: [] });
  if (pv.refused.length > p.pv.refused.length) return { n: 0, stop: "Nothing was changed: " + pv.refused[pv.refused.length - 1].why.replace(/\.$/, "") + ". Upload the file again." };
  pv.adj = { add: [], edit: [], del: [], bad: [] };
  ITCF.applyImport(reg, M, pv);
  return { n: pv.changes.length + pv.notes.length + pv.eligs.length };
}
if (typeof window !== "undefined") window.FinalItcXl = { make, download, read, plan, apply, check, data, wordsOf, decOf, CHOICES, WHY };
