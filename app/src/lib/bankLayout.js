// "Show FinCom the columns": a bank statement PDF whose columns no reader can follow is read once by the columns a person
// marks on its first page, and the layout is remembered for the whole firm (the owner, 12-Dec-2026: "FinCom should read
// any bank's statement without training anyone; when no reading ties, ask ONCE and then remember"). Loaded when first
// needed (window.loadBankLayout, app/src/main.jsx), never with the first file.
//   first(best, pages, opts, diag) readStatement (src/js/21), after the readers: the columns just marked (opts.layout); else,
//                              only when the readers' best reading does not tie, a layout the firm learned whose heading
//                              words and page width match this file, taken only when its running balance ties on nearly
//                              every line (else diag.layoutStale, and the readers' reading stands)
//   judge(p, pages, file, d, o) readStatement, last, for an upload of a text PDF that looks like a statement: the best reading
//                              does not tie (or many amounts were worked out): the person is asked (b.layoutAsks, a queue:
//                              parts/bank/LayoutAsk.jsx) and {code: "bank_layout_ask"} is thrown, so nothing is imported.
//                              Never for a scanned file, a file that looks like another kind of document, or one nothing
//                              was read from while Claude can read it (as before this step)
//   readWith(pages, L)         the lines read by the column x-ranges of layout L
//   verdict(p)                 {n, withBal, tied, worked, bad}: how well a reading ties
//   learn(pages, cols, firstY, meta) -> the layout to keep: bank, page width, heading words (only words a column heading
//                              uses, none with a digit) and their x, column x-ranges. Never an amount, a name or a number.
//   keepLayout(L) / listLayouts() / removeLayout(id): S.firm.bankLayouts, a list of {id, at, ...} merged by id with the other
//                              computers' (merge3.LISTS, src/js/27; recordMerge.js on the server); a removal is a tombstone
//                              (deleted: {at, by}), never a deletion. Kept only by someone who may change the firm's data.
//                              With no firm record, in this browser only.
//   ruleRead(pages)            a bank's own PDF layout (BANK_RULES: its column headings, left to right, as it prints them):
//                              the columns placed by those headings on page 1, read as readWith reads marked ones. No AI.
//                              first() takes it (after columns just marked, before the readers' reading and a learned
//                              layout) only when its running balance ties on nearly every line and it reads no fewer lines
//   unreadLines(p, pages)      the printed lines with a date and an amount that no line of reading p stands for: said on the
//                              upload as lines FinCom could not read (readStatement, uploadStatements), never dropped unseen
/* global S, B, Store, render, splitPiece, joinCell, bankDate, bankAmount, rowsFromCells, statementMeta, checkBalances, MONEY_TOKEN, DATE_TOKEN, toast, claudeReady, uploadStatements, ensurePdfJs, openPdfDoc */

export const FIELDS = [["date", "Date"], ["narr", "Narration"], ["debit", "Debit (money out)"], ["credit", "Credit (money in)"], ["amount", "Amount"], ["drcr", "Dr / Cr"], ["balance", "Balance"]];
const MONEY = new Set(["debit", "credit", "amount", "balance"]);
const LS = "fincom:bankLayouts";
const KEEP_MAX = 100;
// the only words a kept heading may hold: words of column headings (never a name, a place or a number)
export const HEAD_WORDS = new Set(("date dt dated txn tran trans transaction transactions value val post posted posting book booked narration narrations particulars " +
  "description desc details detail remarks remark info information cheque cheques chq ref reference refno no number instrument utr mode type debit debits " +
  "withdrawal withdrawals withdrawn paid out credit credits deposit deposits received in amount amounts amt balance bal running total closing opening " +
  "dr cr sl sr serial s inr rs").split(" "));
const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const rnd = (v) => Math.round(v * 10) / 10;
const isMoney = (s) => MONEY_TOKEN.test(String(s).replace(/\s/g, ""));
const isDateTok = (s) => DATE_TOKEN.test(String(s)) || !!bankDate(String(s));
const pageW = (pg) => pg.w || Math.max(200, ...pg.items.map((it) => it.x + it.w));
const has = (v) => v !== null && v !== undefined;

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
// the words of a piece with their x (a heading piece "Running Total" is two words)
export function wordsOf(it) {
  const s = String(it.s || ""), out = [];
  let pos = 0;
  s.split(/\s+/).filter(Boolean).forEach((w) => { const at = s.indexOf(w, pos); pos = at + w.length; out.push({ s: w, x: it.x + (s.length ? it.w * at / s.length : 0) }); });
  return out;
}
const headWord = (w) => !/\d/.test(w) && HEAD_WORDS.has(norm(w));
// which marked column a piece is in: an amount by its right edge (amounts are right-aligned), else by the most overlap
function colOf(it, cols, sx, dx) {
  const R = (r) => [r[0] * sx + dx, r[1] * sx + dx];
  if (isMoney(it.s)) {
    const end = it.x + it.w;
    let mk = "", md = 1e9;
    Object.entries(cols).forEach(([k, r]) => { if (!r || !MONEY.has(k)) return; const [x0, x1] = R(r); if (end >= x0 - 2 && end <= x1 + 6 && Math.abs(x1 - end) < md) { md = Math.abs(x1 - end); mk = k; } });
    if (mk) return mk;
  }
  let best = "", bo = 0;
  Object.entries(cols).forEach(([k, r]) => {
    if (!r) return;
    const [x0, x1] = R(r), ov = Math.min(it.x + it.w, x1 + 2) - Math.max(it.x, x0 - 2);
    if (ov > bo) { bo = ov; best = k; }
  });
  return best;
}
// the line holding the layout's heading words on a page, and how far the page's columns sit from where they were kept
// (dx: the middle of the words' shifts); tol: how far a word may have moved
function headLine(lines, L, sx, tol) {
  if (!L.head || !L.head.length) return null;
  const want = L.head.map((h) => ({ n: norm(h.s), x: h.x * sx }));
  let at = null;
  lines.forEach((l) => {
    const shifts = [];
    l.items.forEach((it) => wordsOf(it).forEach((w) => { const m = want.find((h) => h.n === norm(w.s) && Math.abs(h.x - w.x) <= tol); if (m) shifts.push(w.x - m.x); }));
    if (shifts.length >= Math.min(2, want.length)) { shifts.sort((a, b) => a - b); at = { y: l.y, dx: shifts[Math.floor(shifts.length / 2)], n: shifts.length }; }
  });
  return at;
}

// the lines of the pages read by the marked columns: {rows, meta, source}
export function readWith(pages, L) {
  const list = [], metaText = [], cols = L.cols || {};
  let dated = false;
  pages.forEach((pg, pi) => {
    const sx = L.pageW ? pageW(pg) / L.pageW : 1, lines = linesOf(pg.items || []), hl = headLine(lines, L, sx, pi === 0 ? 6 : 40);
    const dx = hl && pi > 0 ? hl.dx : 0;
    // above the heading (or, on the page the person marked, above its first transaction line): the statement's own words
    const top = pi === 0 && has(L.firstY) ? L.firstY + 2 : hl ? hl.y - 1 : Infinity;
    // (a break between pages: a page's heading is never joined to the last line of the page before)
    list.push({ cells: {}, text: "", page: pi + 1 });
    lines.forEach((l) => {
      const words = l.items.map((it) => it.s).join(" ");
      if (l.y >= top) { metaText.push(words); return; }
      const parts = {};
      l.items.forEach((it) => { const k = colOf(it, cols, sx, dx); if (k) (parts[k] = parts[k] || []).push(it); });
      const cells = {};
      Object.keys(parts).forEach((k) => { const ps = parts[k];
        cells[k] = k === "date" ? (ps.find((t) => isDateTok(t.s)) || ps[0]).s : typeof joinCell === "function" ? joinCell(k, ps, 1e9) : ps.map((t) => t.s).join(" "); });
      const isRow = !!(cells.date && bankDate(cells.date));
      // page 1 above its first dated line (the bank, the account, the period), and any line naming a balance or account
      if (!isRow && ((pi === 0 && !dated) || /opening|closing|balance|a\/?c|account|period|ifs/i.test(words))) metaText.push(words);
      if (isRow) dated = true;
      list.push({ cells, text: words, page: pi + 1 });
    });
  });
  const idx = {}; Object.keys(cols).forEach((k) => { if (cols[k]) idx[k] = k; });
  const rows = rowsFromCells(list, idx, (r, k) => r.cells[k] || "", (r) => r.text, { guess: !(cols.debit && cols.credit) && !cols.drcr });
  return { rows, meta: statementMeta(metaText), source: "pdf" };
}

// how well a reading ties: lines whose running balance agrees; lines with an amount worked out, or not agreeing with a
// balance printed on the line before (a line after one with no balance printed, as statements that print the balance at
// the end of each day only, is never counted)
export function verdict(p) {
  if (!p || !p.rows || !p.rows.length) return { n: 0, withBal: 0, tied: 0, worked: 0, bad: true };
  const rows = p.rows.map((r) => Object.assign({}, r)), meta = Object.assign({}, p.meta || {});
  try { checkBalances(rows, meta); } catch (e) { /* as read */ }
  const n = rows.length, withBal = rows.filter((r) => has(r.balance)).length, tied = rows.filter((r) => has(r.balance) && r.balOk === true).length;
  const worked = p.rows.filter((r, i) => r.repaired || r.noAmt || (r.balWarn && i > 0 && has(p.rows[i - 1].balance))).length;
  // no balances printed at all: nothing to judge by, never asked for
  const bad = n < 2 ? n === 0 : withBal >= 2 && (tied < withBal * 0.6 || worked > n * 0.3);
  return { n, withBal, tied, worked, bad };
}

// ---------------------------------------------------------------- kept for the firm
const firm = () => (typeof S === "object" && S && S.firm) || null;
const me = () => { try { return (S.account && S.account.me && S.account.me.user_id) || ""; } catch (e) { return ""; } };
// only someone who may change the firm's data keeps a layout (a viewer's marking reads the statement, nothing more)
export const canWrite = () => { try { const r = S.account && S.account.me && S.account.me.role; return !r || r === "owner" || r === "staff"; } catch (e) { return false; } };
function localAll() { try { const v = JSON.parse(localStorage.getItem(LS) || "[]"); return Array.isArray(v) ? v : []; } catch (e) { return []; } }
export function allLayouts() { const f = firm(); return f ? (Array.isArray(f.bankLayouts) ? f.bankLayouts : []) : localAll(); }
export function listLayouts() { return allLayouts().filter((L) => L && L.id && L.cols && !L.deleted).sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))); }
export const storedWhere = () => (firm() ? "firm" : "browser");
function saveAll(all) {
  // the 100 used last; tombstones kept (a removal must reach the other computers), the oldest dropped first
  const live = all.filter((x) => !x.deleted), dead = all.filter((x) => x.deleted);
  const keep = live.sort((a, b) => String(b.at || "").localeCompare(String(a.at || ""))).slice(0, KEEP_MAX)
    .concat(dead.sort((a, b) => String(b.deleted.at || "").localeCompare(String(a.deleted.at || ""))).slice(0, KEEP_MAX));
  const f = firm();
  if (f) { f.bankLayouts = keep; try { Store.saveFirm(); } catch (e) { /* kept in memory */ } return true; }
  try { localStorage.setItem(LS, JSON.stringify(keep)); } catch (e) { /* storage full */ }
  return true;
}
export function keepLayout(L) {
  if (!canWrite()) return false;
  // (re-review) an older layout of the same statement is tombstoned, never just dropped (a dropped one would come back
  // from another computer in the firm merge)
  const at = new Date().toISOString(), by = me();
  const all = allLayouts().filter((x) => x.id !== L.id).map((x) => (x.fp === L.fp && !x.deleted ? Object.assign({}, x, { at, deleted: { at, by } }) : x));
  return saveAll(all.concat([L]));
}
export function removeLayout(id) {
  if (!canWrite()) return false;
  const at = new Date().toISOString();
  return saveAll(allLayouts().map((x) => (x.id === id ? Object.assign({}, x, { at, deleted: { at, by: me() } }) : x)));
}

// the layout to keep from the columns marked: the column-heading words just above the first transaction line
export function learn(pages, cols, firstY, meta) {
  const pg = pages[0] || { items: [] }, w = Math.round(pageW(pg)), lines = linesOf(pg.items || []);
  let fy = firstY;
  if (!has(fy)) {
    const d = readWith([pg], { cols, pageW: w }).rows[0];
    if (d) { const l = lines.find((x) => x.items.some((it) => colOf(it, cols, 1, 0) === "date" && bankDate(it.s) === d.date)); if (l) fy = l.y; }
  }
  const head = [];
  if (has(fy)) {
    // up to three lines (no figure, no date) within 40 points above the first transaction line
    lines.filter((l) => l.y > fy + 2 && l.y - fy <= 40).slice(-3).forEach((l) => {
      if (l.items.some((it) => isMoney(it.s) || isDateTok(it.s))) return;
      l.items.forEach((it) => wordsOf(it).forEach((x) => { if (headWord(x.s)) head.push({ s: x.s.replace(/[^A-Za-z]/g, ""), x: rnd(x.x) }); }));
    });
  }
  const c = {}; FIELDS.forEach(([k]) => { if (cols[k]) c[k] = [rnd(cols[k][0]), rnd(cols[k][1])]; });
  const bank = (meta && meta.bank) || "";
  const fnv = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36); };
  const fp = "bl" + fnv([norm(bank), w, head.map((h) => norm(h.s) + "@" + Math.round(h.x)).join(","), Object.keys(c).sort().map((k) => k + ":" + Math.round(c[k][0]) + "-" + Math.round(c[k][1])).join(",")].join("|"));
  return { id: "bl" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7), fp, bank, pageW: w, head, cols: c, at: new Date().toISOString() };
}
// a kept layout this file has: the same page width and bank (where both are named), and every heading word kept where it
// was (a layout kept with no heading words is never taken by itself)
function matches(L, pages, bank) {
  const pg = pages[0];
  if (!pg || !L.pageW || !(L.head || []).length || Math.abs(pageW(pg) - L.pageW) > L.pageW * 0.02) return false;
  if (L.bank && bank && norm(L.bank) !== norm(bank)) return false;
  const sx = pageW(pg) / L.pageW, ws = (pg.items || []).flatMap(wordsOf);
  return L.head.every((h) => norm(h.s) && ws.some((w) => norm(w.s) === norm(h.s) && Math.abs(w.x - h.x * sx) <= 6));
}

// ---------------------------------------------------------------- readStatement's hooks
export function first(best, pages, opts, diag) {
  try {
    if (opts && opts.layout) {
      const p = readWith(pages, opts.layout);
      if (!p.rows.length) return null;
      p.how = "PDF read by the columns you marked"; p.layout = opts.layout.id;
      return p;
    }
    // the bank's own layout, when its running balance ties on nearly every line and it reads no fewer lines: it reads each
    // column where the bank prints it (the narration whole, the closing balance printed under the table never joined to it)
    const r = ruleRead(pages), v = r && verdict(r);
    if (r && !v.bad && v.withBal >= Math.max(3, 0.8 * v.n) && v.tied === v.withBal && r.rows.length >= ((best && best.rows) || []).length) return r;
    // a reading that ties is never replaced
    if (best && !verdict(best).bad) return null;
    const ls = listLayouts();
    const bank = statementMeta(pages[0] ? pages[0].items.map((it) => it.s) : []).bank || "";
    for (const L of ls) {
      if (!matches(L, pages, bank)) continue;
      const p = readWith(pages, L), v = verdict(p);
      if (p.rows.length && !v.bad && v.withBal >= Math.max(3, 0.8 * v.n) && v.tied === v.withBal) { p.how = "PDF read by a layout FinCom learned"; p.layout = L.id; return p; }
      // the bank changed its layout: the readers' reading stands, and the person is asked again if it does not tie
      if (diag) diag.layoutStale = L.id;
    }
  } catch (e) { if (diag) diag.layoutErr = String((e && e.message) || e); }
  return null;
}

// ---------------------------------------------------------------- banks' own layouts
// shortcut: headings as each bank's PDF statement prints them (its public sample layouts), tried on made-up statements only
// (tests/run_bank_rules.js); a bank that renames a heading is read by the readers and the marking step, as before
const rule = (bank, ...cols) => ({ bank, cols });
export const BANK_RULES = [
  rule("HDFC Bank", ["date", /^date$/], ["narr", /^narration/], ["ref", /^chq/], ["valueDate", /^value\s*dt/], ["debit", /^withdrawal/], ["credit", /^deposit/], ["balance", /^closing\s*bal/]),
  rule("State Bank of India", ["date", /^txn\s*date/], ["valueDate", /^value\s*date/], ["narr", /^description/], ["ref", /^ref/], ["debit", /^debit/], ["credit", /^credit/], ["balance", /^balance/]),
  rule("ICICI Bank", ["", /^s\.?\s*no/], ["valueDate", /^value\s*date/], ["date", /^transaction\s*date/], ["ref", /^cheque/], ["narr", /^transaction\s*remarks/], ["debit", /^withdrawal/], ["credit", /^deposit/], ["balance", /^balance/]),
  rule("Axis Bank", ["date", /^tran\s*date/], ["ref", /^chq/], ["narr", /^particulars/], ["debit", /^debit/], ["credit", /^credit/], ["balance", /^balance/], ["", /^init/]),
  rule("Kotak Mahindra Bank", ["date", /^date$/], ["narr", /^narration/], ["ref", /^chq/], ["debit", /^withdrawal/], ["credit", /^deposit/], ["balance", /^balance/]),
  rule("Punjab National Bank", ["", /^txn\s*no/], ["date", /^txn\s*date/], ["narr", /^description/], ["", /^branch/], ["ref", /^cheque/], ["debit", /^dr\.?\s*amount/], ["credit", /^cr\.?\s*amount/], ["balance", /^balance/], ["valueDate", /^value\s*date/]),
  rule("Bank of Baroda", ["date", /^date$/], ["narr", /^narration/], ["ref", /^chq/], ["debit", /^debit/], ["credit", /^credit/], ["balance", /^balance/]),
  rule("Yes Bank", ["date", /^transaction\s*date/], ["valueDate", /^value\s*date/], ["ref", /^cheque/], ["narr", /^description/], ["debit", /^withdrawals?$/], ["credit", /^deposits?$/], ["balance", /^running\s*balance/]),
  rule("IDFC First Bank", ["date", /^transaction\s*date/], ["valueDate", /^value\s*date/], ["narr", /^particulars/], ["ref", /^cheque/], ["debit", /^debit/], ["credit", /^credit/], ["balance", /^balance/]),
];
const headText = (s) => String(s || "").toLowerCase().replace(/\s+/g, " ").trim();
// the layout of rule R on a page's lines: each heading in order on one line (a heading over two lines: the line below, if
// it holds no date or amount, joined to it); the columns run from each heading to the next (an amount column from the
// heading before's right edge to halfway to the next heading, amounts being right-aligned)
function ruleLayout(lines, R, w) {
  for (let li = 0; li < lines.length; li++) {
    const l = lines[li], below = lines[li + 1];
    const under = below && l.y - below.y <= 12 && !below.items.some((it) => isMoney(it.s) || isDateTok(it.s)) ? below.items : [];
    const its = l.items.map((it) => ({ it, t: headText([it.s].concat(under.filter((u) => u.x < it.x + it.w && u.x + u.w > it.x).map((u) => u.s)).join(" ")) }));
    const m = [];
    for (let j = 0, k = 0; j < its.length && k < R.cols.length; j++) if (R.cols[k][1].test(its[j].t)) m.push({ k: R.cols[k++][0] || "skip" + k, it: its[j].it });
    if (m.length < R.cols.length) continue;
    const cols = {};
    m.forEach(({ k, it }, i) => {
      const prev = m[i - 1], next = m[i + 1];
      cols[k] = MONEY.has(k) ? [prev ? prev.it.x + prev.it.w + 1 : it.x - 2, next ? (it.x + it.w + next.it.x) / 2 : w] : [it.x - 1, next ? next.it.x - 1 : w];
    });
    return { cols, pageW: w, head: m.flatMap(({ it }) => wordsOf(it)).map((x) => ({ s: x.s, x: rnd(x.x) })) };
  }
  return null;
}
export function ruleRead(pages) {
  const pg = pages && pages[0];
  if (!pg) return null;
  const lines = linesOf(pg.items || []), bank = statementMeta(pg.items.map((it) => it.s)).bank || "";
  for (const R of BANK_RULES) {
    // a statement that names its bank is read only by that bank's rule
    if (bank && R.bank !== bank) continue;
    const L = ruleLayout(lines, R, pageW(pg));
    if (!L) continue;
    const p = readWith(pages, L);
    if (!p.rows.length) continue;
    p.how = "PDF read by FinCom's layout for " + R.bank; p.rule = R.bank;
    return p;
  }
  return null;
}

// ---------------------------------------------------------------- no line left out unsaid
// a summary line (the opening, the closing, the period, a total) has a date and an amount and is no transaction
// (SBI prints "Balance as on <date>" above its table; banks print "Available Balance as of <date>" under it)
const SUMMARY = /opening|closing|brought|carried|b\/f|c\/f|total|summary|period|statement\s+(from|of)|balance\s+as\s+(on|of)|available/i;
export function unreadLines(p, pages) {
  const pool = {}, out = [];
  ((p && p.rows) || []).forEach((r) => (pool[r.date] = pool[r.date] || []).push(r));
  // stood for: a line read on that date with its withdrawal or deposit as printed (a balance alone is not: an amount misread)
  const hit = (r, money) => [r.debit, r.credit].some((v) => has(v) && v !== 0 && money.some((m) => Math.abs(Math.abs(v) - m) < 0.005));
  (pages || []).forEach((pg, pi) => linesOf(pg.items || []).forEach((l) => {
    const text = l.items.map((it) => it.s).join(" ");
    // the dates at the start of the line (a serial number or a value date may come first)
    const dates = l.items.slice(0, 4).filter((it) => isDateTok(it.s)).map((it) => bankDate(it.s)).filter(Boolean);
    const money = l.items.filter((it) => isMoney(it.s)).map((it) => Math.abs(bankAmount(it.s.replace(/\s/g, "")) || 0)).filter(Boolean);
    if (!dates.length || !money.length || SUMMARY.test(text)) return;
    for (const d of dates) { const list = pool[d] || [], k = list.findIndex((r) => hit(r, money)); if (k >= 0) { list.splice(k, 1); return; } }
    if (out.length < 200) out.push({ page: pi + 1, text: text.slice(0, 200) });
  }));
  return out;
}
export function judge(p, pages, file, diag, opts) {
  const d = diag || {}, L = d.look || {};
  if (!(d.textChars >= 50) || L.scanned) return;
  // (re-review) another kind of document (an invoice, a GST report): never asked, read or not (said as before)
  if (L.kind || L.hard) return;
  if (!verdict(p).bad) return;
  if (!p) {
    // nothing read: asked only for a file that looks like a statement (dated lines with amounts), and never while
    // Claude can read it by itself (readStatement's last reader, as before)
    if (!(L.dl2 >= 3)) return;
    if (opts && opts.claudeLast && typeof claudeReady === "function" && claudeReady()) return;
  }
  const b = typeof B === "function" ? B() : null;
  if (!b) return;
  ask(b, { file, pages, stale: !!d.layoutStale });
  throw { code: "bank_layout_ask", diag };
}
// the asks waiting, one per file, shown one at a time (parts/bank/LayoutAsk.jsx)
let seq = 0;
export function ask(b, a) {
  // (re-review) the same file asked once: by the file itself, or its name, size and date together (two files of one name stay two)
  const same = (f, g) => f === g || (!!f && !!g && f.name === g.name && f.size === g.size && f.lastModified === g.lastModified);
  b.layoutAsks = (b.layoutAsks || []).filter((x) => !same(x.file, a.file)).concat([Object.assign({ seq: ++seq }, a)]);
}
export function done(b, a) { b.layoutAsks = (b.layoutAsks || []).filter((x) => x !== a); }
// the statement read with the columns marked: now, or once the read under way has ended (never dropped)
export function importWith(b, file, layout) {
  const go = () => {
    const busy = b.busy || (uploadStatements.on && uploadStatements.on.has(b.cid));
    if (busy) { setTimeout(go, 400); return; }
    uploadStatements([file], null, { byHand: true, layout });
  };
  go();
}
// the step opened again from the file's card (Show FinCom the columns)
export async function open(b, file) {
  if (!b || !file) return;
  try { ask(b, { file, pages: await textPages(file) }); }
  catch (e) { if (typeof toast === "function") toast("FinCom could not open " + file.name + " again. Upload it again."); }
  if (typeof render === "function") render();
}
// the text of every page with positions, as readStatement reads them, without the upload's progress
export async function textPages(file) {
  await ensurePdfJs();
  const pdf = await openPdfDoc(new Uint8Array(await file.arrayBuffer())), out = [];
  try {
    for (let p = 1; p <= Math.min(pdf.numPages, 400); p++) {
      const pg = await pdf.getPage(p), tc = await pg.getTextContent();
      out.push({ w: pg.view[2] - pg.view[0], items: (tc.items || []).filter((it) => it.str && it.str.trim()).map((it) => ({ s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8 })) });
    }
  } finally { try { pdf.destroy(); } catch (e) { /* gone */ } }
  return out;
}

export const BankLayout = { FIELDS, HEAD_WORDS, BANK_RULES, linesOf, wordsOf, readWith, ruleRead, unreadLines, verdict, learn, keepLayout, removeLayout, listLayouts, allLayouts, storedWhere, canWrite, first, judge, ask, done, importWith, open, textPages };
if (typeof window !== "undefined") window.BankLayout = BankLayout;
export default BankLayout;
