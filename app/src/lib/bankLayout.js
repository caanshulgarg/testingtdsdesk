// "Show FinCom the columns": a bank statement PDF whose columns no reader can follow is read once by the columns a person
// marks on its first page, and the layout is remembered for the whole firm (the owner, 12-Dec-2026: "FinCom should read
// any bank's statement without training anyone; when no reading ties, ask ONCE and then remember").
//   first(pages, opts, diag)   readStatement (src/js/21), before the heading-free reader: the columns just marked
//                              (opts.layout), else a layout the firm learned whose headings and page width match this
//                              file, used only when its running balance ties (else diag.layoutStale and the readers go on)
//   judge(p, pages, file, d)   readStatement, at the end, for an upload: the best reading does not tie (or many amounts
//                              were worked out): the person is asked (b.layoutAsk, parts/bank/LayoutAsk.jsx) and
//                              {code: "bank_layout_ask"} is thrown, so nothing is imported
//   readWith(pages, L)         the lines read by the column x-ranges of layout L
//   verdict(p)                 {n, withBal, tied, worked, bad}: how well a reading ties
//   learn(pages, marks, firstY, meta) -> the layout to keep: bank, page width, heading words and their x, column x-ranges
//                              (never an amount, a name or a narration)
//   keepLayout(L) / listLayouts() / removeLayout(fp): kept on the firm's record (S.firm.bankLayouts, saved with
//                              Store.saveFirm, which syncs it to the firm's cloud), so every client of the firm with this
//                              bank's layout is read by it; with no firm record, in this browser only
/* global S, B, Store, render, splitPiece, joinCell, bankDate, bankAmount, rowsFromCells, statementMeta, checkBalances, MONEY_TOKEN, DATE_TOKEN, toast */

export const FIELDS = [["date", "Date"], ["narr", "Narration"], ["debit", "Debit (money out)"], ["credit", "Credit (money in)"], ["amount", "Amount"], ["drcr", "Dr / Cr"], ["balance", "Balance"]];
const MONEY = new Set(["debit", "credit", "amount", "balance"]);
const LS = "fincom:bankLayouts";
const KEEP_MAX = 100;
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
const isMoney = (s) => MONEY_TOKEN.test(String(s).replace(/\s/g, ""));
const isDateTok = (s) => DATE_TOKEN.test(String(s)) || !!bankDate(String(s));
const pageW = (pg) => pg.w || Math.max(200, ...pg.items.map((it) => it.x + it.w));

// a page's text in lines, top first; each line's pieces split where they hold several figures ("0.00 59,400.00")
export function linesOf(items) {
  const ls = [];
  items.flatMap((it) => (typeof splitPiece === "function" ? splitPiece(it) : [it])).sort((a, b) => b.y - a.y).forEach((it) => {
    const l = ls.find((x) => Math.abs(x.y - it.y) <= Math.max(x.h, it.h, 6) * 0.55);
    if (l) l.items.push(it); else ls.push({ y: it.y, h: it.h, items: [it] });
  });
  ls.forEach((l) => l.items.sort((a, b) => a.x - b.x));
  return ls.sort((a, b) => b.y - a.y);
}
// which marked column a piece is in: an amount or a date by where it ends or its middle, text by the most overlap
function colOf(it, cols, sx) {
  let best = "", bo = 0;
  Object.entries(cols).forEach(([k, r]) => {
    if (!r) return;
    const x0 = r[0] * sx - 2, x1 = r[1] * sx + 2, ov = Math.min(it.x + it.w, x1) - Math.max(it.x, x0);
    if (ov > bo) { bo = ov; best = k; }
  });
  if (isMoney(it.s) && best && !MONEY.has(best)) {
    const end = it.x + it.w, m = Object.entries(cols).find(([k, r]) => r && MONEY.has(k) && end >= r[0] * sx - 2 && end <= r[1] * sx + 4);
    if (m) return m[0];
  }
  return best;
}
// the line holding the layout's heading words on a page (the lowest such line), or null
function headLine(lines, L, sx) {
  if (!L.head || !L.head.length) return null;
  const want = L.head.map((h) => ({ n: norm(h.s), x: h.x * sx }));
  let at = null;
  lines.forEach((l) => { const hits = l.items.filter((it) => want.some((w) => w.n === norm(it.s) && Math.abs(w.x - it.x) <= 6)).length;
    if (hits >= Math.min(2, want.length)) at = l; });
  return at;
}

// the lines of the pages read by the marked columns: {rows, meta, source}
export function readWith(pages, L) {
  const list = [], metaText = [], cols = L.cols || {};
  pages.forEach((pg, pi) => {
    const sx = L.pageW ? pageW(pg) / L.pageW : 1, lines = linesOf(pg.items || []), hl = headLine(lines, L, sx);
    // above the heading (or, on the page the person marked, above its first transaction row): the statement's own words
    const top = pi === 0 && L.firstY != null ? L.firstY + 2 : hl ? hl.y - 1 : Infinity;
    // (a break between pages: a page's heading is never joined to the last line of the page before)
    list.push({ cells: {}, text: "", page: pi + 1 });
    lines.forEach((l) => {
      const words = l.items.map((it) => it.s).join(" ");
      if (l.y >= top) { metaText.push(words); return; }
      const parts = {};
      l.items.forEach((it) => { const k = colOf(it, cols, sx); if (k) (parts[k] = parts[k] || []).push(it); });
      const cells = {};
      Object.keys(parts).forEach((k) => { const ps = parts[k];
        cells[k] = k === "date" ? (ps.find((t) => isDateTok(t.s)) || ps[0]).s : typeof joinCell === "function" ? joinCell(k, ps, 1e9) : ps.map((t) => t.s).join(" "); });
      if (!cells.date || !bankDate(cells.date)) { if (/opening|closing|balance|a\/?c|account|period|ifs/i.test(words)) metaText.push(words); }
      list.push({ cells, text: words, page: pi + 1 });
    });
  });
  const idx = {}; Object.keys(cols).forEach((k) => { if (cols[k]) idx[k] = k; });
  const rows = rowsFromCells(list, idx, (r, k) => r.cells[k] || "", (r) => r.text, { guess: !(cols.debit && cols.credit) && !cols.drcr });
  return { rows, meta: statementMeta(metaText), source: "pdf" };
}

// how well a reading ties: lines whose running balance agrees, lines with an amount worked out or not agreeing
export function verdict(p) {
  if (!p || !p.rows || !p.rows.length) return { n: 0, withBal: 0, tied: 0, worked: 0, bad: true };
  const rows = p.rows.map((r) => Object.assign({}, r)), meta = Object.assign({}, p.meta || {});
  try { checkBalances(rows, meta); } catch (e) { /* as read */ }
  const n = rows.length, withBal = rows.filter((r) => r.balance !== null && r.balance !== undefined).length, tied = rows.filter((r) => r.balOk === true).length;
  const worked = p.rows.filter((r) => r.repaired || r.noAmt || r.balWarn).length;
  // no balances printed at all: nothing to judge by, never asked for
  const bad = n < 2 ? n === 0 : withBal >= 2 && (tied < withBal * 0.6 || worked > n * 0.3);
  return { n, withBal, tied, worked, bad };
}

// ---------------------------------------------------------------- kept for the firm
const firm = () => (typeof S === "object" && S && S.firm) || null;
function localAll() { try { return JSON.parse(localStorage.getItem(LS) || "{}") || {}; } catch (e) { return {}; } }
export function allLayouts() { const f = firm(); return f ? (f.bankLayouts || {}) : localAll(); }
export function listLayouts() { return Object.values(allLayouts()).filter((L) => L && L.cols && !L.deleted).sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))); }
export const storedWhere = () => (firm() ? "firm" : "browser");
function saveAll(all) {
  const ks = Object.keys(all);
  if (ks.length > KEEP_MAX) ks.sort((a, b) => String((all[a] || {}).at || "").localeCompare(String((all[b] || {}).at || ""))).slice(0, ks.length - KEEP_MAX).forEach((k) => { delete all[k]; });
  const f = firm();
  if (f) { f.bankLayouts = all; try { Store.saveFirm(); } catch (e) { /* kept in memory */ } return; }
  try { localStorage.setItem(LS, JSON.stringify(all)); } catch (e) { /* storage full */ }
}
export function keepLayout(L) { const all = Object.assign({}, allLayouts()); all[L.fp] = L; saveAll(all); return L; }
export function removeLayout(fp) { const all = Object.assign({}, allLayouts()); delete all[fp]; saveAll(all); }
function used(L) { const all = Object.assign({}, allLayouts()), v = all[L.fp]; if (!v) return; all[L.fp] = Object.assign({}, v, { used: (v.used || 0) + 1, last: new Date().toISOString().slice(0, 10) }); saveAll(all); }

// the layout to keep from the columns marked: the heading words are the words just above the first transaction row
export function learn(pages, cols, firstY, meta, who) {
  const pg = pages[0] || { items: [] }, w = Math.round(pageW(pg)), lines = linesOf(pg.items || []);
  let fy = firstY;
  if (fy == null) {
    const probe = readWith([pg], { cols, pageW: w });
    const d = probe.rows[0];
    if (d) { const l = lines.find((x) => x.items.some((it) => colOf(it, cols, 1) === "date" && bankDate(it.s) === d.date)); if (l) fy = l.y; }
  }
  const head = [];
  if (fy != null) {
    // up to three lines of words (no figure, no date) within 40 points above the first row
    lines.filter((l) => l.y > fy + 2 && l.y - fy <= 40).slice(-3).forEach((l) => {
      if (l.items.some((it) => isMoney(it.s) || isDateTok(it.s))) return;
      l.items.forEach((it) => { if (/[a-z]/i.test(it.s) && it.s.length <= 30) head.push({ s: it.s, x: Math.round(it.x * 10) / 10 }); });
    });
  }
  const c = {}; FIELDS.forEach(([k]) => { if (cols[k]) c[k] = [Math.round(cols[k][0] * 10) / 10, Math.round(cols[k][1] * 10) / 10]; });
  const bank = (meta && meta.bank) || "";
  const fp = "bl" + fnv([norm(bank), w, head.map((h) => norm(h.s) + "@" + Math.round(h.x)).join(","), Object.keys(c).sort().map((k) => k + ":" + Math.round(c[k][0]) + "-" + Math.round(c[k][1])).join(",")].join("|"));
  return { fp, bank, pageW: w, head, cols: c, at: new Date().toISOString(), by: who || "", used: 0 };
}
// a kept layout this file has: the same page width, and every heading word where it was (or, with no heading words kept,
// the same bank named)
function matches(L, pages, bank) {
  const pg = pages[0];
  if (!pg || !L.pageW || Math.abs(pageW(pg) - L.pageW) > L.pageW * 0.02) return false;
  if (L.bank && bank && norm(L.bank) !== norm(bank)) return false;
  if (!L.head || !L.head.length) return !!(L.bank && bank);
  const sx = pageW(pg) / L.pageW, its = pages.slice(0, 2).flatMap((p) => p.items || []);
  return L.head.every((h) => its.some((it) => norm(it.s) === norm(h.s) && Math.abs(it.x - h.x * sx) <= 6));
}

// ---------------------------------------------------------------- readStatement's hooks
export function first(pages, opts, diag) {
  try {
    if (opts && opts.layout) {
      const p = readWith(pages, opts.layout);
      if (!p.rows.length) return null;
      p.how = "PDF read by the columns you marked"; p.layout = opts.layout.fp;
      return p;
    }
    const ls = listLayouts();
    if (!ls.length) return null;
    const bank = statementMeta(pages[0] ? pages[0].items.map((it) => it.s) : []).bank || "";
    for (const L of ls) {
      if (!matches(L, pages, bank)) continue;
      const p = readWith(pages, L);
      if (!verdict(p).bad && p.rows.length) { used(L); p.how = "PDF read by a layout FinCom learned"; p.layout = L.fp; return p; }
      // the bank changed its layout: read as before, and asked again if no reader ties
      if (diag) diag.layoutStale = L.fp;
    }
  } catch (e) { if (diag) diag.layoutErr = String((e && e.message) || e); }
  return null;
}
export function judge(p, pages, file, diag) {
  if (!verdict(p).bad) return;
  const b = typeof B === "function" ? B() : null;
  if (!b) return;
  b.layoutAsk = { file, pages, stale: !!(diag && diag.layoutStale), seq: (b.layoutAsk ? b.layoutAsk.seq : 0) + 1 };
  throw { code: "bank_layout_ask", diag };
}
// the step opened again from the file's card (Show FinCom the columns)
export async function open(b, file) {
  if (!b || !file) return;
  try {
    const pages = await textPages(file);
    b.layoutAsk = { file, pages, seq: (b.layoutAsk ? b.layoutAsk.seq : 0) + 1 };
  } catch (e) { if (typeof toast === "function") toast("FinCom could not open " + file.name + " again. Upload it again."); }
  if (typeof render === "function") render();
}
// the text of every page with positions, as readStatement reads them, without the upload's progress
export async function textPages(file) {
  await window.ensurePdfJs();
  const pdf = await window.openPdfDoc(new Uint8Array(await file.arrayBuffer())), out = [];
  for (let p = 1; p <= Math.min(pdf.numPages, 400); p++) {
    const pg = await pdf.getPage(p), tc = await pg.getTextContent();
    out.push({ w: pg.view[2] - pg.view[0], items: (tc.items || []).filter((it) => it.str && it.str.trim()).map((it) => ({ s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8 })) });
  }
  return out;
}

export const BankLayout = { FIELDS, linesOf, readWith, verdict, learn, keepLayout, removeLayout, listLayouts, allLayouts, storedWhere, first, judge, open, textPages };
if (typeof window !== "undefined") window.BankLayout = BankLayout;
export default BankLayout;
