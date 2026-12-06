// node tests/run_bank_layouts.js — the bank statement reader over a matrix of MADE-UP layouts (next-fix-bank-plus, the
// review of 04-Dec-2026): each layout is drawn as positioned text (the shape pdfTextPages gives parseByLines), read as an
// upload reads it (parseByLines, then checkBalances) and its lines compared with the truth, line by line.
// The rule: a layout read right must be read exactly right (same lines, sides, amounts, none held); a layout that cannot be
// read for sure is held for a person, never read wrongly in silence. Two layouts give no sign of an overdraft anywhere
// (d3, d4: a cash-credit account whose balances and opening are printed without "Dr") and are read as the base read them.
// Also: a "-" in an empty column, a balance printed with "Dr" and an opening without, amounts never invented from the
// balances, "BALANCE B/F" lines, a page missing, a statement's own bank and IFSC, and Read again on a statement the old
// reader read wrongly (decisions go back to review where the amount or side changes; a line in Tally is never changed).
// Runs on the built one-file site (site-test/index.html; TDSDESK_HTML=<another build> to compare).
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "BANK_SHORT", "bankNameOf", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "parseByLines", "sheetAsPages", "checkBalances", "stmtRefigure", "stmtMissing", "stmtMissingWords", "bankReconcile", "bankFixApply", "bankInTally", "bankAside", "bankUnlink",
  // the app's entry for a statement file (readStatement): the headings reader of a text PDF, the line reader, the choice
  "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader", "assignColumn", "overlapOf", "NUMERIC_COLS", "joinCell", "joinDateYear",
  "joinWrappedDates", "scoreParse", "turnedOf", "readsBetter", "BankBase", "joinOcrWords"];
// a text PDF made of the drawn pages (pdf.js's text items: str, transform [h, 0, 0, h, x, y], width); OCR and Claude off
let PDF = null;
const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout, Float64Array, Uint8Array, ArrayBuffer,
  window: {addEventListener(){}, pdfjsLib: {}}, globalThis: null, toast(){}, render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
  parseScannedStatement: async () => { throw {code: "ocr_off"}; },
  openPdfDoc: async () => ({numPages: PDF.length, getPage: async n => ({getTextContent: async () => ({items: PDF[n - 1].items.map(it => ({str: it.s, transform: [it.h || 8, 0, 0, it.h || 8, it.x, it.y], width: it.w}))})})})};
ctx.globalThis = ctx; vm.createContext(ctx);
const missing = [], parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
const X = ctx.__x;
if (missing.length) console.log("  (not in this build: " + missing.join(", ") + ")");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const clone = o => JSON.parse(JSON.stringify(o));
const tryIt = f => { try { return f(); } catch (e){ return {error: String(e && e.message || e)}; } };

/* ---------- made-up layouts ---------- */
function inr(v){ const neg = v < 0; let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); let h = w.slice(0, -3); const p = []; while (h.length > 2){ p.unshift(h.slice(-2)); h = h.slice(0, -2); } if (h) p.unshift(h); w = p.join(",") + "," + t; } return (neg ? "-" : "") + w + "." + d; }
const CW = 4.6, MONEY_RE = /^[\d,]+\.\d{2}$/, DATE_RE = /^\d{2}\/\d{2}\/\d{4}$/;
// JIT: when set, a right-aligned figure's right edge moves a little each line (a statement whose columns are not one fixed x)
let JIT = null;
const T = (str, x, y, right) => { const w = String(str).length * CW, j = right && JIT ? (JIT() - 0.5) * 6 : 0; return {s: String(str), x: right ? x - w + j : x, y, w, h: 8}; };
const D = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
const DM = iso => iso.slice(8, 10) + "-" + ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+iso.slice(5, 7) - 1] + "-" + iso.slice(0, 4);
const ledger = (open, list) => { let b = open; return list.map(l => { b = Math.round((b - (l.dr || 0) + (l.cr || 0)) * 100) / 100; return Object.assign({}, l, {bal: b}); }); };
const rng = seed => { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };
const NARRS = ["UPI/123456789012/DEMO TRADERS/YESB0000123", "NEFT-N123456789-SAMPLE STEEL", "IMPS/P2A/612345678901/TEST PERSON", "CHQ PAID 000123 MADEUP CO", "CASH DEPOSIT BRANCH",
  "ACH D- DEMO INSURANCE", "INT PD 01-10-2026 TO 31-10-2026", "POS 4321XXXX1234 DEMO STORE", "BY TRANSFER RENT OCT", "RTGS UTIBR52026100100012 SAMPLE AND CO"];
function genList(n, seed, startIso, days){
  const R = rng(seed), out = [], t0 = Date.parse(startIso + "T00:00:00Z");
  for (let i = 0; i < n; i++){
    const iso = new Date(t0 + Math.floor(i * days / n) * 864e5).toISOString().slice(0, 10), amt = Math.round((100 + R() * 49000) * 100) / 100, cr = R() < 0.4;
    out.push({date: iso, narr: NARRS[Math.floor(R() * NARRS.length)], dr: cr ? 0 : amt, cr: cr ? amt : 0});
  }
  return out;
}
function render(lines, opt){
  const o = Object.assign({perPage: 25, style: "wdb", newest: false, dateFmt: D}, opt), L = o.newest ? lines.slice().reverse() : lines.slice();
  const pages = [], nPages = Math.max(1, Math.ceil(L.length / o.perPage));
  for (let p = 0; p < nPages; p++){
    const items = []; let y = 800;
    if (!p || o.repeatTop) (o.meta || []).forEach(m => { items.push(T(m, 30, y)); y -= 12; });
    // the column headings (the headings reader's way in), on every page
    if (o.head){
      const H = o.style === "wdb" ? [["Date", 30], ["Narration", 100], [(o.hnames || [])[0] || "Withdrawal", 400, 1], [(o.hnames || [])[1] || "Deposit", 480, 1], ["Balance", 570, 1]] : o.style === "vd" ? [["Txn Date", 30], ["Value Date", 90], ["Particulars", 150], ["Withdrawals", 420, 1], ["Deposits", 495, 1], ["Balance", 570, 1]]
        : o.style === "amt" ? [["Date", 30], ["Description", 100], ["Amount", 440, 1]].concat(o.suffix ? [] : [["Dr/Cr", 455]], [["Balance", 570, 1]]) : [["Date", 30], ["Remarks", 100], ["Ref No", 330], ["Amount", 470, 1], ["Balance", 570, 1]];
      y -= 4; H.forEach(([t, x, r]) => items.push(T(t, x, y, !!r))); y -= 14;
    }
    // a dated "BALANCE B/F" with the opening before the first line (printed newest first: after the last; review 4)
    if (!p && o.bf1 && !o.newest){ if (!o.bf1u) items.push(T(o.dateFmt(L[0].date), 30, y)); items.push(T("BALANCE B/F", 100, y)); items.push(T(o.balFmt ? o.balFmt(o.open) : inr(o.open), 570, y, true)); y -= 12; }
    if (p && o.bf){ const l = L[p * o.perPage - 1]; items.push(T(o.dateFmt(l.date), 30, y)); items.push(T("BALANCE B/F", 100, y)); items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true)); y -= 12; }
    L.slice(p * o.perPage, (p + 1) * o.perPage).forEach((l, k) => {
      if (o.style === "wdb" || o.style === "vd"){
        const off = o.style === "vd" ? 1 : 0;
        items.push(T(o.dateFmt(l.date), 30, y)); if (off) items.push(T(o.dateFmt(l.vdate || l.date), 90, y));
        items.push(T(l.narr, off ? 150 : 100, y));
        const dx = off ? 420 : 400, cx = off ? 495 : 480;
        if (l.dr) items.push(T(inr(l.dr), dx, y, true)); else if (o.dash) items.push(T("-", dx, y, true));
        if (l.cr) items.push(T(inr(l.cr), cx, y, true)); else if (o.dash) items.push(T("-", cx, y, true));
        if (!l.noBal) items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true));
      } else if (o.style === "amt"){
        items.push(T(o.dateFmt(l.date), 30, y)); items.push(T(l.narr, 100, y));
        const a = l.dr || l.cr;
        if (o.suffix === "join") items.push(T(inr(a) + (l.dr ? "Dr" : "Cr"), 440, y, true));
        else if (o.suffix === "joinsp") items.push(T(inr(a) + (l.dr ? " Dr" : " Cr"), 440, y, true));
        else if (o.suffix === "trail") items.push(T(inr(a) + (l.dr ? "-" : ""), 440, y, true));
        else if (o.suffix === "lead") items.push(T((l.dr ? "-" : "") + inr(a), 440, y, true));
        else { items.push(T(inr(a), 440, y, true)); items.push(T(l.dr ? "Dr" : "Cr", 455, y)); }
        if (!l.noBal) items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true));
      } else {
        items.push(T(o.dateFmt(l.date), 30, y)); items.push(T(l.narr, 100, y)); items.push(T("REF" + (100000 + k + p * 100), 330, y));
        items.push(T((l.cr && o.plus !== false ? "+" : "") + inr(l.dr || l.cr), 470, y, true));
        if (!l.noBal) items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true));
      }
      y -= 10; (l.wrap || []).forEach(w => { items.push(T(w, o.style === "vd" ? 150 : 100, y)); y -= 10; }); y -= 2;
    });
    if (o.bf1 && o.newest && p === nPages - 1){ if (!o.bf1u) items.push(T(o.dateFmt(L[L.length - 1].date), 30, y)); items.push(T("BALANCE B/F", 100, y)); items.push(T(o.balFmt ? o.balFmt(o.open) : inr(o.open), 570, y, true)); y -= 12; }
    if (o.bf && p < nPages - 1){ const l = L[Math.min(L.length, (p + 1) * o.perPage) - 1]; items.push(T("BALANCE C/F", 100, y)); items.push(T(inr(l.bal), 570, y, true)); }
    items.push(T("Page " + (p + 1) + " of " + nPages, 280, 30));
    pages.push({items, page: p + 1});
  }
  return pages;
}
function read(pages){ const p = X.parseByLines(clone(pages)), rows = p.rows.map(r => Object.assign({}, r)), meta = Object.assign({}, p.meta), chk = X.checkBalances(rows, meta); return {rows, meta, chk}; }
// as an upload of a text PDF reads it: readStatement, both readers, the better reading kept (review 3: the fuzz read the line
// reader alone, and a "+" statement went through the headings reader with its sides wrong)
async function readApp(pages){
  PDF = clone(pages);
  const p = await X.readStatement({name: "demo.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)});
  const rows = p.rows.map(r => Object.assign({}, r)), meta = Object.assign({}, p.meta), chk = X.checkBalances(rows, meta);
  // (review 7: a statement read as the earlier reader read it is that reader's own reading, line for line: BankBase.read
  // on the same pages, checked by its own check; asBase passes only then)
  let baseSame = false;
  if (p.meta && p.meta.baseRead){ PDF = clone(pages); const q = await X.BankBase.read({pages: clone(pages), ocr: []}), Q = q ? q.rows.map(r => Object.assign({}, r)) : []; if (q) X.BankBase.checkBalances(Q, Object.assign({}, q.meta));
    const k = l => l.map(r => [r.date, +r.debit || 0, +r.credit || 0, r.balance, r.balOk === false].join("|")).join(";"); baseSame = !!q && k(Q) === k(rows); }
  return {rows, meta, chk, method: p.method, base: !!(p.meta && p.meta.baseRead), baseSame, why: (p.diag && p.diag.baseWhy) || ""};
}
// (review 6, the owner's rule: a statement the reader before this branch read right is read the same way. Where this build's
// reading cannot prove better (BankBase.keeps, src/js/97), the statement is read entirely as that reader read it: a case
// below whose own reading is not proved is right so, and says so; tests/run_bank_base_guard.js holds it to the base's lines)
const asBase = r => !r.error && r.base && r.baseSame, baseSaid = r => r.base ? " — read as the base reads it" + (r.baseSame ? "" : " (NOT line for line)") + ": " + String(r.why).split(" ")[0] : "";
const sideOf = r => (r.debit ? "W" + r.debit : "D" + r.credit);
function diff(truth, rows){
  const bad = [];
  for (let i = 0; i < Math.max(truth.length, rows.length); i++){
    const t = truth[i], r = rows[i];
    if (!t || !r){ bad.push(i + (t ? " missing" : " extra")); continue; }
    if (!(t.date === r.date && Math.abs((t.dr || 0) - r.debit) < 0.01 && Math.abs((t.cr || 0) - r.credit) < 0.01 && (t.noBal || Math.abs(t.bal - r.balance) < 0.01))) bad.push(i + ": want " + (t.dr ? "W" + t.dr : "D" + t.cr) + "/" + t.bal + " got " + sideOf(r) + "/" + r.balance + (r.repaired ? "≈" : ""));
  }
  return bad;
}

console.log("1. the layout matrix: every line read right, none held, nothing worked out from the balances");
const OPEN = 100000, base = ledger(OPEN, genList(40, 7, "2026-10-01", 20));
const meta = ["DEMO BANK LTD", "Account No : 123456789012", "Statement from 01/10/2026 to 21/10/2026", "Opening Balance : " + inr(OPEN)];
const od = ledger(20000, [{date: "2026-10-01", narr: "CHQ 000101 SUPPLIES", dr: 15000}, {date: "2026-10-02", narr: "RTGS SAMPLE", dr: 12000}, {date: "2026-10-03", narr: "CASH DEPOSIT", cr: 3000},
  {date: "2026-10-04", narr: "NEFT DEMO", dr: 9000}, {date: "2026-10-06", narr: "BY TRANSFER", cr: 30000}, {date: "2026-10-07", narr: "UPI TEA", dr: 50}]);
const g = base.map((l, i) => i % 3 ? l : Object.assign({}, l, {wrap: i % 2 ? ["Mob +91 98765 43210", "UPI/123456789012/+500.00 cashback"] : ["Ref +1234.56 paid 250.75", "ADJ 1,000.00"]}));
const g3 = base.map((l, i) => i % 4 ? l : Object.assign({}, l, {narr: l.narr + " Ref +1234.56"}));
const big = ledger(OPEN, genList(120, 11, "2026-07-01", 80));
const sd = ledger(50000, [{date: "2026-10-05", narr: "UPI A", dr: 500}, {date: "2026-10-05", narr: "UPI REV A", cr: 500}, {date: "2026-10-05", narr: "UPI B", dr: 500}, {date: "2026-10-05", narr: "UPI REV B", cr: 500},
  {date: "2026-10-06", narr: "NEFT C", cr: 2000}, {date: "2026-10-07", narr: "CHQ D", dr: 2000}]);
const sdMeta = ["Account No : 123456789012", "Opening Balance : 50,000.00"];
const nb = base.map((l, i) => i === 10 ? Object.assign({}, l, {noBal: true}) : l);
const vd = base.map((l, i) => Object.assign({}, l, {vdate: i % 5 ? l.date : "2026-09-30"}));
const two = ledger(OPEN, genList(60, 5, "2026-09-01", 55));
const day = ledger(OPEN, genList(12, 9, "2026-10-09", 1));
const back = base.concat(ledger(base[base.length - 1].bal, [{date: "2026-09-30", narr: "INT PD BACK VALUED", cr: 123.45}]));
const crdr = v => inr(Math.abs(v)) + (v < 0 ? " Dr" : " Cr");
// each layout drawn when read (a thunk), so that it can be drawn again with its figures jittered
const RM = (t, o) => () => render(t, o);
const M = [
  ["a", "withdrawal / deposit / balance, oldest first", base, RM(base, {meta})],
  ["a2", "the same, '-' in the empty column", base, RM(base, {meta, dash: true})],
  ["a3", "the same, no opening printed", base, RM(base, {meta: meta.slice(0, 3)})],
  ["b", "amount and a Dr/Cr column", base, RM(base, {meta, style: "amt"})],
  ["b2", "amount with Dr/Cr joined", base, RM(base, {meta, style: "amt", suffix: "join"})],
  ["c", "withdrawals with a trailing '-'", base, RM(base, {meta, style: "amt", suffix: "trail"})],
  ["c2", "withdrawals with a leading '-'", base, RM(base, {meta, style: "amt", suffix: "lead"})],
  ["d", "balances with Cr/Dr, going overdrawn", od, RM(od, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00 Cr"], balFmt: crdr})],
  ["d2", "balances with Cr/Dr joined, overdrawn", od, RM(od, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00Cr"], balFmt: v => inr(Math.abs(v)) + (v < 0 ? "Dr" : "Cr")})],
  ["e", "newest first, withdrawal / deposit / balance", base, RM(base, {meta, newest: true})],
  ["e2", "newest first, amount and Dr/Cr", base, RM(base, {meta, newest: true, style: "amt"})],
  ["e3", "newest first, one amount column, no sign", base, RM(base, {meta, newest: true, style: "plus", plus: false})],
  ["f", "newest first, deposits with '+'", base, RM(base, {meta, newest: true, style: "plus"})],
  ["f2", "oldest first, deposits with '+'", base, RM(base, {meta, style: "plus"})],
  ["f3", "newest first '+', no opening printed", base, RM(base, {meta: meta.slice(0, 3), newest: true, style: "plus"})],
  ["g", "wrapped narrations with numbers", g, RM(g, {meta})],
  ["g2", "wrapped narrations with numbers, '+' newest first", g, RM(g, {meta, newest: true, style: "plus"})],
  ["g3", "a narration ending 'Ref +1234.56'", g3, RM(g3, {meta})],
  ["g4", "the same, '+' newest first", g3, RM(g3, {meta, style: "plus", newest: true})],
  ["h", "pages with 'BALANCE B/F' and 'C/F'", big, RM(big, {meta, bf: true, perPage: 30})],
  ["h2", "the same, newest first", big, RM(big, {meta, bf: true, perPage: 30, newest: true})],
  ["h3", "the same, newest first '+'", big, RM(big, {meta, bf: true, perPage: 30, newest: true, style: "plus"})],
  ["i", "a day returning to the same balance", sd, RM(sd, {meta: sdMeta})],
  ["i2", "the same, newest first", sd, RM(sd, {meta: sdMeta, newest: true})],
  ["i3", "the same, newest first '+'", sd, RM(sd, {meta: sdMeta, newest: true, style: "plus"})],
  // (review 8: with its columns' headings; with none, and no sign anywhere, which column is which only the balances give,
  // as for an overdraft printed without its sign: the lines the base held stay as the base read them, run_bank_base_guard E6)
  ["j", "one line printed without its balance", nb, RM(nb, {meta, head: true})],
  ["k", "transaction and value date columns", vd, RM(vd, {meta, style: "vd"})],
  ["k2", "the same, DD-Mon-YYYY", vd, RM(vd, {meta, style: "vd", dateFmt: DM})],
  ["m1", "pages last page first, each page oldest first", two, () => render(two, {meta, perPage: 20}).reverse().map((p, i) => ({items: p.items, page: i + 1}))],
  ["m2", "a statement of one day, oldest first", day, RM(day, {meta})],
  ["m3", "a statement of one day, newest first", day, RM(day, {meta, newest: true})],
  ["m4", "a statement of one day, newest first '+'", day, RM(day, {meta, newest: true, style: "plus"})],
  ["m5", "oldest first, the last line dated back", back, RM(back, {meta})],
];
// (read as an upload reads it, both readers: review 4, the matrix read the line reader alone)
const matrixRuns = [];
const matrix = (tag) => M.forEach(([k, name, truth, draw]) => { const pages = draw(); matrixRuns.push(async () => {
  let r; try { r = await readApp(pages); } catch (e){ r = {error: String(e && (e.code || e.message) || e)}; }
  if (r.error){ ok(false, k + " " + name + tag + ": " + r.error); return; }
  const bad = diff(truth, r.rows), held = r.rows.filter(x => x.balOk === false).length, approx = r.rows.filter(x => x.repaired).length;
  ok(!bad.length && !held && !approx, k.padEnd(3) + " " + name + tag + ": " + truth.length + " lines" + (bad.length ? " — " + bad.slice(0, 3).join("; ") : "") + (held ? ", " + held + " held" : "") + (approx ? ", " + approx + " ≈" : ""));
}); });
matrix("");
// the same matrix drawn again with each figure's right edge jittered (review 3: this loop read the unjittered pages again)
JIT = rng(99); matrix(", jittered");
JIT = null;
// no opening printed, a deposit first: Dr/Cr joined, in a column, a trailing or leading minus, oldest and newest first
{
  const T0 = ledger(100000, [{date: "2026-10-01", narr: "NEFT CR DEMO", cr: 25000}, {date: "2026-10-02", narr: "CHQ 12", dr: 4000}, {date: "2026-10-03", narr: "UPI DEMO", cr: 700}, {date: "2026-10-04", narr: "IMPS", dr: 300},
    {date: "2026-10-05", narr: "CASH", cr: 5000}, {date: "2026-10-06", narr: "CHQ 13", dr: 1200}, {date: "2026-10-07", narr: "UPI TEA", dr: 60}]);
  const T1 = ledger(100000, [{date: "2026-10-01", narr: "CHQ 11", dr: 25000}].concat(T0.slice(1).map(t => ({date: t.date, narr: t.narr, dr: t.dr, cr: t.cr}))));
  [["a deposit first", T0], ["a withdrawal first", T1]].forEach(([tn, t]) => [["join", "Dr/Cr joined"], [undefined, "a Dr/Cr column"], ["trail", "a trailing minus"], ["lead", "a leading minus"]].forEach(([sf, sn]) => [false, true].forEach(nw => {
    const r = read(render(t, {style: "amt", suffix: sf, newest: nw, meta: ["DEMO BANK", "Account No : 123456789012"]})), d = diff(t, r.rows);
    ok(!d.length && !r.chk.bad, "no opening, " + tn + ", " + sn + ", " + (nw ? "newest" : "oldest") + " first: every line right" + (d.length ? " — " + d[0] : "")); })));
}
// no sign of an overdraft anywhere: read as the base read it (the balances as printed), none held, the totals agreeing
const odAll = ledger(-20000, [{date: "2026-10-01", narr: "CHQ 000101", dr: 1000}, {date: "2026-10-02", narr: "CASH DEP", cr: 500}, {date: "2026-10-03", narr: "RTGS X", dr: 4000}]);
[["d3", render(odAll, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00"], balFmt: v => inr(Math.abs(v))})]].forEach(([k, pages]) => {
  const r = read(pages), got = r.rows.map(x => sideOf(x) + "/" + x.balance).join(" ");
  ok(got === "D1000/21000 W500/20500 D4000/24500" && r.chk.bad === 0, k + "  a cash-credit account printed without any 'Dr': read as printed, as the base read it (" + got + ")");
});
// the same with every line's side printed (a Dr/Cr column): the balances as printed do not follow the sides, as minus they
// do: an overdraft, read as the headings reader reads such a page (review 3: the line reader turned printed sides round)
{ const r = read(render(odAll, {style: "amt", meta: ["Account No : 123456789012", "Opening Balance : 20,000.00"], balFmt: v => inr(Math.abs(v))})), got = r.rows.map(x => sideOf(x) + "/" + x.balance).join(" ");
  ok(got === "W1000/-21000 D500/-20500 W4000/-24500" && r.chk.bad === 0 && !r.rows.some(x => x.fixedDir), "d4  the same with a Dr/Cr column: every printed side kept, the balances an overdraft (" + got + ")"); }
// two lines, the second dated before the first: the order cannot be told: held, never read wrongly in silence
{ const t = ledger(OPEN, [{date: "2026-10-05", narr: "CHQ DEP 1", cr: 5000}, {date: "2026-10-03", narr: "CHQ RETURN", dr: 5000}]), r = read(render(t, {meta}));
  ok(r.rows.length === 2 && (r.chk.bad > 0 || !diff(t, r.rows).length), "m6  two lines, the second dated earlier: right, or held (" + r.chk.bad + " held)"); }

console.log("2. signs and balances");
{
  // a deposit right after a "-" printed in the empty withdrawal column, with and without an opening
  const t = ledger(100000, [{date: "2026-10-01", narr: "NEFT CR DEMO TRADERS", cr: 25000}, {date: "2026-10-02", narr: "CHQ 000123", dr: 4000}, {date: "2026-10-03", narr: "UPI/DEMO", cr: 700},
    {date: "2026-10-04", narr: "IMPS TEST", dr: 300}, {date: "2026-10-05", narr: "CASH DEPOSIT", cr: 5000, noBal: true}, {date: "2026-10-05", narr: "UPI TEA", dr: 50}]);
  [["no opening printed", ["Account No : 123456789012"]], ["opening printed", ["Account No : 123456789012", "Opening Balance : 1,00,000.00"]]].forEach(([nm, mt]) => {
    const r = read(render(t, {meta: mt, dash: true})), got = r.rows.map(sideOf).join(" ");
    ok(got === "D25000 W4000 D700 W300 D5000 W50" && r.chk.bad === 0 && !r.rows.some(x => x.fixedDir), "a '-' in the empty column is no sign (" + nm + "): " + got);
  });
  // an overdraft with "Dr" on its balances and an opening printed without it: never turned round; the opening is the
  // overdraft the first balance follows from (from 20,000.00 in credit no line of 1,000 reaches 21,000 Dr: review 4)
  const o2 = ledger(-20000, [{date: "2026-10-01", narr: "CHQ 000101", dr: 1000}, {date: "2026-10-02", narr: "CASH DEPOSIT", cr: 500}, {date: "2026-10-03", narr: "RTGS DEMO", dr: 4000}, {date: "2026-10-04", narr: "BY TRANSFER", cr: 30000}]);
  const r = read(render(o2, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00"], balFmt: crdr})), got = r.rows.map(x => sideOf(x) + "/" + x.balance).join(" ");
  ok(got === "W1000/-21000 D500/-20500 W4000/-24500 D30000/5500" && r.chk.bad === 0 && r.meta.opening === -20000 && !r.rows.some(x => x.fixedDir), "balances printed with Dr keep their sign; the opening without it is the overdraft they follow from (" + got + ", opening " + r.meta.opening + ")");
  // a balance printed once a day: every amount read as printed, never one taken for a balance or worked out
  const pd = base.map((l, i) => (base[i + 1] && base[i + 1].date === l.date) ? Object.assign({}, l, {noBal: true}) : l), q = read(render(pd, {meta}));
  const wrong = q.rows.filter((x, i) => !(pd[i] && Math.abs((pd[i].dr || 0) - x.debit) < 0.01 && Math.abs((pd[i].cr || 0) - x.credit) < 0.01));
  ok(q.rows.length === 40 && !wrong.filter(x => x.balOk !== false).length && !q.rows.some(x => x.repaired), "a balance printed once a day: 40 lines, none wrong unless held (" + wrong.length + " wrong, " + q.chk.bad + " held)");
  // a first line whose amount cannot be read, the opening printed wrong: held, never worked out
  const okL = ledger(50000, [{date: "2026-10-01", narr: "NEFT DEMO", cr: 7000}, {date: "2026-10-02", narr: "UPI TEA", dr: 120}, {date: "2026-10-03", narr: "CHQ 12", dr: 9000}]);
  const pg = render(okL, {meta: ["Account No : 123456789012", "Opening Balance : 52,000.00"]}); pg[0].items.forEach(it => { if (it.s === "7,000.00") it.s = "7,0#0.00"; });
  const u = read(pg);
  ok(u.rows[0].balOk === false && !u.rows[0].debit && !u.rows[0].credit && !u.rows.some(x => x.repaired), "an unreadable first amount is held, never worked out from a printed opening");
  // a middle line whose amount cannot be read: worked out only when the balances on both sides confirm it (≈, not held)
  const pg2 = render(base, {meta}); pg2[0].items.forEach(it => { if (it.s === inr(base[5].dr || base[5].cr)) it.s = "#"; });
  const v = read(pg2), x5 = v.rows[5];
  ok(x5 && x5.repaired && Math.abs((x5.debit || x5.credit) - (base[5].dr || base[5].cr)) < 0.01 && v.chk.bad === 0, "a middle amount worked out only when both balances confirm it (≈ " + (x5 && (x5.debit || x5.credit)) + ")");
}

console.log("3. a page missing from the file");
{
  const t = ledger(100000, genList(60, 21, "2026-10-01", 30)), mt = ["DEMO BANK", "Account No : 123456789012", "Opening Balance : " + inr(100000), "Closing Balance : " + inr(t[t.length - 1].bal)];
  const pages = render(t, {meta: mt, perPage: 20, repeatTop: true}), r = read(pages.slice(0, 2));
  const st = {opening: r.meta.opening, closing: r.meta.closing, printedOpening: r.meta.printedOpening, printedClosing: r.meta.printedClosing, badRows: r.chk.bad, summaryOk: r.chk.summaryOk};
  const miss = X.stmtMissing(st, r.rows);
  ok(r.chk.bad === 0 && r.chk.summaryOk === false && st.closing === t[t.length - 1].bal && miss && miss.kind === "last", "the last page missing: the printed closing kept, the totals not agreeing, said as a page missing (" + JSON.stringify(miss) + ")");
  ok(/closing balance is .* but the last line read ends at .* the last page may be missing/.test(X.stmtMissingWords(miss)), "in plain words: " + X.stmtMissingWords(miss).slice(0, 110));
  const all = read(pages), s2 = {opening: all.meta.opening, closing: all.meta.closing, printedOpening: all.meta.printedOpening, printedClosing: all.meta.printedClosing, badRows: all.chk.bad};
  ok(all.chk.summaryOk === true && !X.stmtMissing(s2, all.rows), "every page there: the totals agree, nothing said");
}

{
  // a figure kept on a statement from before (never read as printed) is not taken for a printed one (review 2)
  const rows = [{date: "2026-10-01", debit: 0, credit: 5000, balance: 55000, balOk: true}, {date: "2026-10-02", debit: 1000, credit: 0, balance: 54000, balOk: true}, {date: "2026-10-03", debit: 200, credit: 0, balance: 53800, balOk: true}];
  const st = {opening: 54000, closing: 54500, totDr: 200, totCr: 700, summaryOk: true};
  X.stmtRefigure(st, rows);
  ok(st.printedOpening === undefined && st.opening === 50000 && st.closing === 53800 && st.summaryOk === true && !X.stmtMissing(st, rows), "a stored opening and closing from before are not taken as printed: the lines' own, no page said missing");
  // the header's closing is the available balance, the ledger balance the running one; a "Previous Closing Balance"
  const t = ledger(100000, genList(30, 33, "2026-10-01", 20)), last = t[t.length - 1].bal;
  [["the closing printed is the available balance; the ledger balance is the running one", ["Closing Balance : " + inr(last - 2500), "Ledger Balance : " + inr(last)]],
   ["a 'Previous Closing Balance' (the opening) in the header", ["Previous Closing Balance : " + inr(100000)]],
   ["a clear balance first, then the closing", ["Clear Balance : " + inr(last - 900), "Closing Balance : " + inr(last)]]].forEach(([nm, extra]) => {
    const r = read(render(t, {meta: ["DEMO BANK", "Account No : 123456789012", "Opening Balance : " + inr(100000)].concat(extra)}));
    const st2 = {opening: r.meta.opening, closing: r.meta.closing, printedOpening: r.meta.printedOpening, printedClosing: r.meta.printedClosing, badRows: r.chk.bad};
    ok(r.chk.bad === 0 && r.chk.summaryOk === true && !X.stmtMissing(st2, r.rows), nm + ": no page said missing");
  });
  // a busy account with its balance printed once a day, 10 to 15 lines a day, in Withdrawal / Deposit columns
  const R = rng(77), list = []; let day = 0;
  while (list.length < 400){ const n = 10 + Math.floor(R() * 6); for (let i = 0; i < n && list.length < 400; i++){ const amt = Math.round((100 + R() * 20000) * 100) / 100, cr = R() < 0.45; list.push({date: new Date(Date.UTC(2026, 3, 1) + day * 864e5).toISOString().slice(0, 10), narr: "UPI/P" + (list.length % 13), dr: cr ? 0 : amt, cr: cr ? amt : 0, noBal: i < n - 1}); } day++; }
  const tl = ledger(500000, list), q = read(render(tl, {meta: ["DEMO BANK", "Account No : 123456789012", "Opening Balance : " + inr(500000)], perPage: 40})), d = diff(tl, q.rows);
  ok(!d.length && q.chk.bad === 0, "400 lines, a balance once a day, up to 15 between balances: every line right, none held (" + d.length + " wrong, " + q.chk.bad + " held)");
}

console.log("4. the statement's own bank and IFSC");
{
  const m = l => { const x = X.statementMeta(l); return [x.bank || "-", x.ifsc || "-"].join(" "); };
  ok(m(["HDFC BANK LTD", "RTGS/NEFT IFSC : HDFC0001234  MICR : 400240015", "Account No : 50100123456789"]) === "HDFC Bank HDFC0001234", "an 'RTGS/NEFT IFSC' line is the statement's own");
  ok(m(["Branch: FORT", "IFSC/MICR : SBIN0001234/400002001", "Account Number : 00000012345678901"]) === "State Bank of India SBIN0001234", "'IFSC/MICR' names it");
  ok(m(["Account No : 123456789012", "NEFT-SBIN0001234-STATE BANK OF INDIA PAYMENT"]) === "- -", "a party's bank and IFSC in a narration name nothing");
  ok(m(["ICICI BANK LIMITED", "IFSC Code : ICIC0000123", "NEFT/SBIN0001234/STATE BANK OF INDIA/DEMO"]) === "ICICI Bank ICIC0000123", "the heading's bank wins over a narration's");
  ok(X.bankNameOf("sbi_to_icici_transfer", true) === "" && X.bankNameOf("ICICI 14921", true) === "ICICI Bank" && X.bankNameOf("axis-in-pnb", true) === "", "a file name gives the bank only when it names one");
}

console.log("5. Read again on a statement read wrongly before");
{
  // the stored lines (made-up): a withdrawal shown as a deposit and set Ready with a Receipt; a deposit with the amount of
  // the line above, Ready, a split; a line in Tally with a wrong amount
  const rows = [
    {id: "a", date: "2026-10-05", narr: "UPI/DEMO/L1", debit: 1000, credit: 0, balance: 49000, state: "ready", ledger: "Demo Party", vtype: "Payment", fp: "f1", dec: {}},
    {id: "b", date: "2026-10-05", narr: "IMPS/DEMO/L2", debit: 0, credit: 2500, balance: 46500, state: "ready", ledger: "Demo Customer", vtype: "Receipt", userSet: true, billId: "bill1", salesIds: ["inv1"], fp: "f2", dec: {}},
    {id: "c", date: "2026-10-06", narr: "NEFT/L3 +3,500.00", debit: 0, credit: 1000, balance: 50000, state: "ready", ledger: "Rent", vtype: "Receipt", repaired: true, splits: [{ledger: "Rent", amt: 1000}], fp: "f3", dec: {}},
    {id: "d", date: "2026-10-07", narr: "CHQ/L4", debit: 0, credit: 900, balance: 49000, state: "sent", ledger: "Supplier", vtype: "Receipt", fp: "f4", dec: {}}];
  const found = [{date: "2026-10-05", narr: "UPI/DEMO/L1", debit: 1000, credit: 0, balance: 49000}, {date: "2026-10-05", narr: "IMPS/DEMO/L2", debit: 2500, credit: 0, balance: 46500},
    {date: "2026-10-06", narr: "NEFT/L3", debit: 0, credit: 3500, balance: 50000}, {date: "2026-10-07", narr: "CHQ/L4", debit: 1000, credit: 0, balance: 49000}];
  const keys = {f1: "s", f2: "s", f3: "s", f4: "s"}, m = X.bankReconcile(rows, found, "acc", keys, 50000);
  m.fix.forEach(f => X.bankFixApply(f, "acc", keys, "s"));
  const b = rows[1], c = rows[2], d = rows[3];
  ok(b.debit === 2500 && b.state !== "ready" && b.vtype === "Payment" && !b.userSet && !b.billId && !b.salesIds && b.amtFix && b.amtFix.side, "a side changed: back to review, type worked out again, bill and invoice links cleared, ledger only a suggestion (" + JSON.stringify({state: b.state, vtype: b.vtype, ledger: b.ledger}) + ")");
  ok(c.credit === 3500 && c.state !== "ready" && c.ledger === "Rent" && c.vtype === "Receipt" && !(c.splits || []).length && c.amtFix && c.amtFix.from === 1000 && c.amtFix.to === 3500 && !/\+3,500/.test(c.narr), "an amount changed: back to review, ledger and type kept, split cleared, 'corrected from 1,000 to 3,500' kept on the line");
  ok(d.credit === 900 && d.state === "sent" && m.tally.length === 1 && m.tally[0].debit === 1000, "a line in Tally is never changed: listed with the statement's amount");
  ok(rows[0].state === "ready" && !rows[0].amtFix, "a line the statement reads the same keeps everything");
}

(async () => {
console.log("1a. the layout matrix, read as an upload reads it (both readers)");
for (const f of matrixRuns) await f();
console.log("1b. a seeded fuzz of made-up layouts read as an upload reads them (both readers): every line right, or held with a plain question");
{
  // (review 4: also an overdraft printed without any sign, starting below zero or crossing it; a dated "BALANCE B/F" before
  // the first line, with and without headings; statements of one line. A line held only to ask its side, the first line
  // with nothing before it to check it by (sideAsk), and the lines an unsigned balance reads either way, are right to hold.
  // An overdraft printed without any sign that starts below zero, with nothing on the page to say so (no Dr/Cr, no sign,
  // no headings over the amounts, no "+"), reads exactly like a statement in credit: as the base, it is counted apart)
  const R = rng(4242), fam = {}, bad = []; let apart = 0, asB = 0;
  for (let k = 0; k < 520; k++){
    const style = ["wdb", "amt", "plus", "vd"][k % 4], newest = R() < 0.5, n = R() < 0.08 ? 1 : 3 + Math.floor(R() * 60), days = 1 + Math.floor(R() * 40);
    let list = genList(n, 1000 + k, "2026-10-01", days);
    if (R() < 0.2) list = list.map(l => Object.assign({}, l, {dr: l.dr ? Math.round(l.dr) : 0, cr: l.cr ? Math.round(l.cr) : 0}));
    if (R() < 0.15) list = list.map((l, i) => i % 3 ? l : Object.assign({}, l, {dr: l.dr ? 1000 : 0, cr: l.cr ? 1000 : 0}));
    const od = R() < 0.25;
    const open = od ? (R() < 0.5 ? -Math.round(R() * 60000) : Math.round(R() * 30000)) : R() < 0.15 ? 500 : Math.round(R() * 300000), t = ledger(open, list), withOpen = R() < 0.6;
    const head = R() < 0.5, unsigned = R() < 0.5;
    const opt = {style, newest, head, open, perPage: 10 + Math.floor(R() * 30), meta: ["DEMO BANK", "Account No : 123456789012"].concat(withOpen ? ["Opening Balance : " + (unsigned ? inr(Math.abs(open)) : open < 0 ? inr(-open) + " Dr" : inr(open))] : []), bf: R() < 0.3, dash: R() < 0.3, bf1: R() < 0.25};
    // (review 5: a B/F row without its date, the headings "Withdrawal (Dr)" / "Deposit (Cr)" and their kin, and a balance
    // printed once a day, with headings and without)
    opt.bf1u = R() < 0.4;
    if (style === "wdb" && R() < 0.5) opt.hnames = [["Withdrawal (Dr)", "Deposit (Cr)"], ["Debit (Dr)", "Credit (Cr)"], ["Withdrawal Amt (Dr)", "Deposit Amt (Cr)"], ["Withdrawals (Dr)", "Deposits (Cr)"]][Math.floor(R() * 4)];
    // (not one amount column without a sign under headings, whose plain amounts the headings reader can check only against a
    // balance on the line before, as the base; nor a statement of a day or two, a balance or two in all)
    if (R() < 0.2 && days > 3 && !(style === "plus" && head)){ const d = t.map((x, i) => t[i + 1] && t[i + 1].date === x.date ? Object.assign({}, x, {noBal: true}) : x); t.splice(0, t.length, ...d); }
    // (a "BALANCE C/F" row under headings runs into the line above it in the headings reader, as in the base: drawn only without)
    if (head) opt.bf = false;
    if (style === "amt") opt.suffix = [undefined, "join", "trail", "lead"][Math.floor(R() * 4)];
    if (style === "plus") opt.plus = R() < 0.7;
    const neg = t.some(x => x.bal < 0) || open < 0;
    if (neg) opt.balFmt = unsigned ? v => inr(Math.abs(v)) : v => inr(Math.abs(v)) + (v < 0 ? " Dr" : " Cr");
    JIT = R() < 0.5 ? rng(k) : null;
    const pages = render(t, opt); JIT = null;
    // what states a side or a sign on the page: a Dr/Cr or a minus on the amounts, "+" deposits, the Withdrawal and Deposit
    // headings, the balances' own Dr/Cr
    const evidence = style === "amt" || (style === "plus" && opt.plus) || ((style === "wdb" || style === "vd") && head) || (neg && !unsigned);
    if (neg && unsigned && !evidence && (open < 0 || (!withOpen && !opt.bf1 && t[0].bal < 0))){ apart++; continue; }
    let r; try { r = await readApp(pages); } catch (e){ r = {error: String(e && (e.code || e.message) || e)}; }
    const asked = x => x.balOk === false && x.sideAsk;
    // (a balance printed without its sign: its sign is worked out, the side is what is checked; review 5)
    const d = r.error ? ["error " + r.error] : diff(neg && unsigned ? t.map(x => Object.assign({}, x, {bal: Math.abs(x.bal)})) : t, neg && unsigned ? r.rows.map(x => Object.assign({}, x, {balance: x.balance == null ? x.balance : Math.abs(x.balance)})) : r.rows).filter(x => { const i = +x.split(/[: ]/)[0]; return !(r.rows[i] && r.rows[i].balOk === false); });
    // held: a line held other than to ask its side; for an overdraft printed without a sign, holds are right too
    // (unless the headings state the sides: review 5)
    const held = r.error ? 0 : r.rows.filter(x => x.balOk === false && !asked(x) && !(neg && unsigned && !evidence)).length;
    const f = style + (style === "amt" ? ":" + (opt.suffix || "col") : style === "plus" ? (opt.plus ? ":+" : ":nosign") : "") + (newest ? " newest" : " oldest") + (withOpen ? "" : " no-opening") + (head ? " headings" : "") + (neg ? (unsigned ? " od-unsigned" : " od") : "") + (opt.bf1 ? (opt.bf1u ? " bf1-undated" : " bf1") : "") + (opt.hnames ? " drcr-headings" : "") + (t.some(x => x.noBal) ? " daily" : "") + (n === 1 ? " one-line" : "");
    fam[f] = (fam[f] || 0) + 1;
    if ((d.length || held) && asBase(r)){ asB++; continue; }
    if (d.length || held) bad.push(k + " " + f + ": " + (d[0] || held + " held"));
  }
  ok(!bad.length, "520 layouts over " + Object.keys(fam).length + " families: every line right, or held, or read as the base read it (" + asB + "; " + apart + " with no sign of an overdraft anywhere counted apart)" + (bad.length ? " — " + bad.length + " not: " + bad.slice(0, 4).join("; ") : ""));
}

console.log("1c. review 3: the cases found");
{
  const mt = ["DEMO BANK", "Account No : 123456789012"], sides = rows => rows.map(x => sideOf(x) + (x.balOk === false ? "H" : "") + (x.fixedDir ? "T" : "")).join(" ");
  // an overdraft printed without its sign in Withdrawal / Deposit columns, no opening: the first line a deposit, then the
  // balance below zero for most lines. The columns were learnt the wrong way round and the first line read as a withdrawal
  const od1 = ledger(3000, [{date: "2026-10-01", narr: "CASH DEPOSIT", cr: 0.11}, {date: "2026-10-01", narr: "RTGS DEMO", dr: 9000}].concat(genList(16, 31, "2026-10-02", 10).map((l, i) => Object.assign({}, l, i % 2 ? {dr: 0, cr: 150 + i * 7} : {dr: 210 + i * 5, cr: 0}))));
  // (printed newest first, nothing on the page tells the two ways apart once the balance crosses zero: the lines read
  // differently are held with that question, never read either way in silence: review 4)
  for (const nw of [false, true]){
    const r = await readApp(render(od1, {meta: mt, balFmt: v => inr(Math.abs(v)), newest: nw})), d = diff(od1, r.rows);
    ok((r.rows[0] && (r.rows[0].credit === 0.11 || (nw && r.rows[0].balOk === false && r.rows[0].sideAsk)) && r.rows.every((x, i) => !d.some(b => b.startsWith(i + ":")) || x.balOk === false)) || asBase(r), "an overdraft printed without its sign, no opening, " + (nw ? "newest" : "oldest") + " first: " + (nw ? "the first line a deposit of 0.11 or held with the question" : "the first line a deposit of 0.11") + ", every line right or held (" + sides(r.rows.slice(0, 4)) + (d.length ? " — " + d[0] : "") + ")" + baseSaid(r));
  }
  // "+" deposits in Date | Remarks | Ref | Amount | Balance with its headings, no opening, a withdrawal first: the headings
  // reader took the plain amounts for deposits (the first line a deposit, lines turned round)
  const pl = ledger(50000, [{date: "2026-10-01", narr: "CHQ 000101 DEMO", dr: 15000}, {date: "2026-10-02", narr: "NEFT SAMPLE", cr: 12000}, {date: "2026-10-03", narr: "UPI TEA", dr: 300},
    {date: "2026-10-04", narr: "IMPS DEMO", cr: 2500}, {date: "2026-10-05", narr: "ACH DEMO", dr: 800}, {date: "2026-10-06", narr: "CASH", cr: 700}, {date: "2026-10-07", narr: "POS DEMO", dr: 1999}]);
  for (const nw of [false, true]){
    const r = await readApp(render(pl, {meta: mt, style: "plus", head: true, newest: nw})), d = diff(pl, r.rows);
    ok(!d.length && !r.chk.bad && !r.rows.some(x => x.fixedDir), "'+' deposits with headings, no opening, " + (nw ? "newest" : "oldest") + " first: every line right, none turned round (" + sides(r.rows) + ", " + r.method + ")");
  }
  // one amount column without a sign and an empty cell's "-" printed tight against long amounts: no sign (the line reader
  // took it for a withdrawal's minus and turned deposits round to fit)
  const lg = ledger(5e8, [{date: "2026-10-01", narr: "RTGS DEMO", dr: 123456789}, {date: "2026-10-02", narr: "RTGS SAMPLE", cr: 234567891}, {date: "2026-10-03", narr: "UPI TEA", dr: 120},
    {date: "2026-10-04", narr: "RTGS TEST", cr: 345678912}, {date: "2026-10-05", narr: "NEFT DEMO", dr: 45678912}, {date: "2026-10-06", narr: "CASH", cr: 800}]);
  for (const op of [true, false]){
    const pages = render(lg, {meta: op ? mt.concat(["Opening Balance : " + inr(5e8)]) : mt, style: "plus", plus: false});
    pages.forEach(pg => pg.items.slice().forEach(it => { if (MONEY_RE.test(it.s) && it.x > 300 && it.x < 470 && it.s.length >= 12) pg.items.push(T("-", it.x + 3, it.y, true)); }));
    // (no opening: the first line's side nothing states, held with that question: sideAsk, review 4)
    const r = await readApp(pages), d = diff(lg, r.rows).filter(x => op || !/^0:/.test(x)), ask = !op && r.rows[0] && r.rows[0].balOk === false && r.rows[0].sideAsk ? 1 : 0;
    ok(!d.length && r.chk.bad === ask && !r.rows.some(x => x.fixedDir), "an empty cell's '-' against long amounts is no sign (" + (op ? "opening printed" : "no opening: the first line asked") + "): every line right, none turned round (" + sides(r.rows) + ")");
  }
  // a charges (GST) column printed near the balances, and pages that start with a dated "BALANCE B/F" whose figure sits a
  // little left of the balances: the B/F line's figure is its balance, never taken for an amount (a stray line: review 3)
  {
    const tx = ledger(OPEN, genList(44, 61, "2026-04-10", 22)), pages = render(tx, {meta, style: "vd", bf: true, perPage: 15});
    pages.forEach(pg => pg.items.slice().forEach((it, k) => { if (DATE_RE.test(it.s) && it.x < 60 && k % 9 === 0 && !pg.items.some(x => /BALANCE/.test(x.s) && Math.abs(x.y - it.y) < 1)) pg.items.push(T("18.00", 535, it.y, true)); }));
    pages.forEach(pg => pg.items.forEach(it => { if (it.s === "BALANCE B/F"){ const f = pg.items.find(x => Math.abs(x.y - it.y) < 1 && x.x > 450); if (f) f.x = 540 - f.w; } }));
    const r = await readApp(pages), wrong = r.rows.filter((x, i) => x.balOk !== false && !(tx[i] && x.date === tx[i].date && Math.abs(x.debit - (tx[i].dr || 0)) < 0.01 && Math.abs(x.credit - (tx[i].cr || 0)) < 0.01));
    ok(r.rows.length === tx.length && !wrong.length, "a charges column near the balances, dated 'BALANCE B/F' lines: " + tx.length + " lines, no stray line, none wrong unless held (" + r.rows.length + " read, " + wrong.length + " wrong, " + r.chk.bad + " held)");
  }
  // a "+500.00" printed as its own word in a long narration, right of 40% of the page: the narration's, never cut there
  {
    const t5 = ledger(OPEN, [{date: "2026-10-01", narr: "BY TRANSFER", cr: 2500}, {date: "2026-10-02", narr: "CHQ 12", dr: 400}, {date: "2026-10-03", narr: "UPI DEMO", cr: 75}]), pages = render(t5, {meta});
    pages.forEach(pg => pg.items.slice().forEach(it => { if (it.s === "BY TRANSFER"){ it.s = "BY TRANSFER DEMO TRADERS PVT"; it.w = it.s.length * CW; pg.items.push(T("+500.00", 290, it.y), T("CASHBACK", 330, it.y)); } }));
    const r = await readApp(pages);
    ok(r.rows.length === 3 && /\+500\.00 CASHBACK/.test(r.rows[0].narr) && !diff(t5, r.rows).length && !r.chk.bad, "'+500.00 CASHBACK' in a narration: kept in it, the line read right (" + (r.rows[0] && r.rows[0].narr) + ")");
  }
  // lines printed without a balance whose sides their columns state, when no way of reading them reaches the next printed
  // balance (a misprint): all held, never taken
  const nb2 = base.map((l, i) => i === 10 || i === 11 ? Object.assign({}, l, {noBal: true}) : l), pg2 = render(nb2, {meta});
  pg2.forEach(pg => pg.items.forEach(it => { if (it.s === inr(nb2[12].bal) && it.x > 500) it.s = inr(nb2[12].bal + 1000); }));
  const q = await readApp(pg2);
  ok(q.rows[10] && q.rows[10].balOk === false && q.rows[11].balOk === false, "two lines without a balance that no way of reading reaches the next balance: both held (" + sides(q.rows.slice(9, 14)) + ")");
}
console.log("1d. review 4: a dated 'BALANCE B/F', an overdraft printed without its sign, a side nothing states");
{
  const mt = ["DEMO BANK", "Account No : 123456789012"], sides = rows => rows.map(x => sideOf(x) + (x.balOk === false ? "H" : "") + (x.sideAsk ? "?" : "") + (x.fixedDir ? "T" : "")).join(" ");
  const rd = async pages => { try { return await readApp(pages); } catch (e){ return {error: String(e && (e.code || e.message) || e), rows: [], chk: {}}; } };
  // a statement of one line after a dated "BALANCE B/F" (no opening printed): its figure is the balance before the line
  const one = ledger(2020277.28, [{date: "2026-03-13", narr: "RTGS/102130/DEMO MART", cr: 34072.17}]);
  for (const hd of [true, false]){
    const r = await rd(render(one, {meta: mt, head: hd, bf1: true, open: 2020277.28}));
    ok(!r.error && sides(r.rows) === "D34072.17" && !r.chk.bad, "one deposit after a dated 'BALANCE B/F', " + (hd ? "with" : "without") + " headings: a deposit, not held (" + (r.error || sides(r.rows)) + ")");
  }
  // one amount column without a sign after a dated "BALANCE B/F": the first line's side from it (the base read it so)
  const a3 = ledger(5000, [{date: "2026-04-02", narr: "CASH DEP/1/DEMO TILES", cr: 1200}, {date: "2026-04-03", narr: "UPI/2/DEMO MART", dr: 700}, {date: "2026-04-04", narr: "NEFT/3/DEMO SEEDS", cr: 300}]);
  for (const nw of [false, true]){
    const r = await rd(render(a3, {meta: mt, style: "plus", plus: false, bf1: true, open: 5000, newest: nw})), d = diff(a3, r.rows);
    ok((!r.error && !d.length && !r.chk.bad) || asBase(r), "one amount column, a dated 'BALANCE B/F', " + (nw ? "newest" : "oldest") + " first: every line right, none held (" + (r.error || sides(r.rows)) + ")" + baseSaid(r));
  }
  // printed newest first, Withdrawal / Deposit / Balance, the balance below zero for three lines and then above it,
  // printed without a sign, no opening (review 4's B3): the headings state each side; every line right
  const b3 = ledger(-1000, [{date: "2026-04-01", narr: "TO TRF/1/DEMO TILES", dr: 2000}, {date: "2026-04-02", narr: "UPI/2/DEMO MART", dr: 700}, {date: "2026-04-03", narr: "NEFT/3/DEMO SEEDS", cr: 300},
    {date: "2026-04-04", narr: "RTGS/4/DEMO SEEDS", cr: 9000}, {date: "2026-04-05", narr: "POS/5/DEMO TRAVELS", dr: 1100}, {date: "2026-04-06", narr: "IMPS/6/DEMO WELDING", cr: 2000}, {date: "2026-04-07", narr: "UPI/7/DEMO AUDIO", dr: 450}]);
  for (const nw of [true, false]){
    const r = await rd(render(b3, {meta: mt, head: true, newest: nw, balFmt: v => inr(Math.abs(v))})), d = diff(b3, r.rows);
    ok(!r.error && !d.length && !r.chk.bad, "an unsigned overdraft crossing zero, with its headings, " + (nw ? "newest" : "oldest") + " first: every line right, none held (" + (r.error || sides(r.rows)) + ")");
  }
  // without headings, from 3,000 in credit to below zero: nothing tells the reading as printed from every
  // side the other way round; printed oldest first read as the base read it, newest first the lines the two ways read
  // differently held with that question; no line read wrongly in silence. (Starting below zero with nothing on the page
  // to say so, a statement reads exactly like its mirror in credit, as for the base: not a case that can be read)
  const b3p = ledger(3000, b3.map((l, i) => ({date: l.date, narr: l.narr, dr: i === 3 ? 9000 : l.dr, cr: i === 3 ? 0 : l.cr})));
  for (const nw of [true, false]){
    const r = await rd(render(b3p, {meta: mt, newest: nw, balFmt: v => inr(Math.abs(v))})), wrong = r.rows.filter((x, i) => x.balOk !== false && !(b3p[i] && Math.abs(x.debit - (b3p[i].dr || 0)) < 0.01 && Math.abs(x.credit - (b3p[i].cr || 0)) < 0.01));
    ok((!r.error && r.rows.length === 7 && !wrong.length) || asBase(r), "the same in credit first, without headings, " + (nw ? "newest" : "oldest") + " first: every line right or held (" + (r.error || sides(r.rows)) + ")" + baseSaid(r));
  }
  // Amount | Dr/Cr | Balance, every side printed, an opening printed, the balance below zero and then above, printed
  // without a sign (review 4's seed 1823): read, never refused; every line right
  const dc = ledger(1537246.86, [{date: "2025-01-13", narr: "INT CR/1/DEMO AUDIO", dr: 1733513.94}, {date: "2025-01-13", narr: "BY CLG/2/DEMO SEEDS", cr: 44795.73}, {date: "2025-01-13", narr: "IMPS/3/DEMO WELDING", cr: 30815.67},
    {date: "2025-01-13", narr: "UPI/4/DEMO MART", dr: 28811.93}, {date: "2025-01-14", narr: "NEFT/5/DEMO INKS", cr: 53481.94}, {date: "2025-01-14", narr: "CHQ/6", dr: 13211.26}, {date: "2025-01-14", narr: "RTGS/7/DEMO FOODS", cr: 2195593.83}, {date: "2025-01-14", narr: "POS/8", dr: 37343.66}]);
  for (const bf of [true, false]) for (const hd of [false, true]){
    const r = await rd(render(dc, {meta: mt.concat(["Opening Balance : 15,37,246.86"]), style: "amt", head: hd, bf1: bf, open: 1537246.86, balFmt: v => inr(Math.abs(v))})), d = diff(dc, r.rows);
    ok(!r.error && !d.length && !r.chk.bad, "a Dr/Cr column, an unsigned balance crossing zero" + (bf ? ", a dated 'BALANCE B/F'" : "") + (hd ? ", headings" : "") + ": read, every line right (" + (r.error || sides(r.rows)) + ")");
  }
  // one amount column without a sign, no opening: the first line's side nothing states: held with that question (the
  // rest by the balance), never a fixed guess left silent (review 4's seed 1004); a line asked never refuses the file
  const f4 = ledger(300000, [{date: "2026-07-01", narr: "RTGS/1/DEMO TRADERS", cr: 2109691.18}, {date: "2026-07-02", narr: "UPI/2", dr: 58999.11}, {date: "2026-07-03", narr: "NEFT/3", cr: 4700}, {date: "2026-07-04", narr: "CHQ/4", dr: 12000}]);
  for (const nw of [true, false]){
    const r = await rd(render(f4, {meta: mt, style: "plus", plus: false, newest: nw})), d = diff(f4, r.rows).filter(x => !/^0:/.test(x));
    ok((!r.error && r.rows[0] && r.rows[0].balOk === false && r.rows[0].sideAsk && !d.length && r.chk.bad === 1) || asBase(r), "one amount column, no sign, no opening, " + (nw ? "newest" : "oldest") + " first: the first line held with the question, the rest right (" + (r.error || sides(r.rows)) + ")" + baseSaid(r));
  }
  { const r = await rd(render(f4.slice(0, 1), {meta: mt, style: "plus", plus: false}));
    ok((!r.error && r.rows.length === 1 && r.rows[0].sideAsk) || asBase(r), "a statement of that one line is read, its line asked (" + (r.error || sides(r.rows)) + ")" + baseSaid(r)); }
}
console.log("1e. review 5: once-a-day balances crossing zero, '(Dr)/(Cr)' headings, B/F rows under headings, needless holds");
{
  const mt = ["DEMO BANK", "Account No : 123456789012"], sides = rows => rows.map(x => sideOf(x) + (x.balOk === false ? "H" : "") + (x.sideAsk ? "?" : "") + (x.fixedDir ? "T" : "")).join(" ");
  const rd = async pages => { try { return await readApp(pages); } catch (e){ return {error: String(e && (e.code || e.message) || e), rows: [], chk: {}}; } };
  const right = (t, r) => !r.error && !diff(t, r.rows).length;
  // the balance printed once a day (on the day's last line), a negative one with a minus, crossing zero, in Withdrawal and
  // Deposit columns without headings: lines without a balance read on their side, never the wrong side unheld
  const dl = ledger(50000, [{date: "2026-06-01", narr: "TO TRF ALPHA DEMO", dr: 10000}, {date: "2026-06-01", narr: "CHQ 101 BETA SAMPLE", dr: 45000}, {date: "2026-06-02", narr: "BY CLG GAMMA TEST", cr: 20000},
    {date: "2026-06-02", narr: "NEFT DELTA FICT", cr: 30000}, {date: "2026-06-02", narr: "ATM WDL 22", dr: 7000}, {date: "2026-06-03", narr: "UPI OMEGA MOCK", dr: 2500}, {date: "2026-06-03", narr: "IMPS ZETA DUMMY", cr: 1200},
    {date: "2026-06-04", narr: "BY CLG KAPPA NULL", cr: 9000}, {date: "2026-06-05", narr: "TO TRF SIGMA PLACE", dr: 60000}, {date: "2026-06-05", narr: "UPI ALPHA DEMO", cr: 4000}]).map((l, i, a) => a[i + 1] && a[i + 1].date === l.date ? Object.assign({}, l, {noBal: true}) : l);
  for (const op of [true, false]) for (const hd of [false, true]){
    const r = await rd(render(dl, {meta: op ? mt.concat(["Opening Balance : 50,000.00"]) : mt, head: hd}));
    ok(right(dl, r) && !r.chk.bad, "a balance printed once a day, crossing zero with a minus" + (op ? ", opening printed" : "") + (hd ? ", headings" : "") + ": every line right, none held (" + (r.error || sides(r.rows)) + ")");
  }
  // the column headings with their "(Dr)" / "(Cr)" and kin, the balance printed without a sign going below zero and back:
  // the headings state the sides, every line right
  const dh = ledger(20000, [{date: "2026-03-01", narr: "CHQ 1", dr: 15000}, {date: "2026-03-02", narr: "RTGS 2", dr: 12000}, {date: "2026-03-03", narr: "CASH DEP", cr: 4000},
    {date: "2026-03-04", narr: "UPI 4", dr: 9000}, {date: "2026-03-05", narr: "NEFT 5", cr: 30000}, {date: "2026-03-06", narr: "POS 6", dr: 2500}]);
  for (const hn of [["Withdrawal (Dr)", "Deposit (Cr)"], ["Debit (Dr)", "Credit (Cr)"], ["Withdrawal Amt (Dr)", "Deposit Amt (Cr)"], ["Withdrawals (Dr)", "Deposits (Cr)"]]) for (const op of [false, true]){
    const r = await rd(render(dh, {meta: op ? mt.concat(["Opening Balance : 20,000.00"]) : mt, head: true, hnames: hn, balFmt: v => inr(Math.abs(v))}));
    ok(right(dh, r) && !r.chk.bad, "headings '" + hn.join(" | ") + "', an unsigned balance crossing zero" + (op ? ", opening printed" : "") + ": every line right, none held (" + (r.error || sides(r.rows)) + ")");
  }
  // Date | Remarks | Ref No | Amount | Balance with a "BALANCE B/F" row before the first line, dated or not: the first
  // line's side from it, never asked; printed newest first with the B/F below the oldest line, the same
  const bf = ledger(171277.80, [{date: "2026-11-18", narr: "NEFT/1/DEMO", cr: 58599.42}, {date: "2026-11-20", narr: "IMPS/2", cr: 31781.02}, {date: "2026-11-21", narr: "UPI/3", dr: 28424.58}, {date: "2026-11-22", narr: "CHQ/4", dr: 2507.51}]);
  for (const hd of [true, false]) for (const und of [false, true]) for (const nw of [false, true]){
    const r = await rd(render(bf, {meta: mt, style: "plus", plus: false, head: hd, bf1: true, bf1u: und, open: 171277.80, newest: nw}));
    ok((right(bf, r) && !r.chk.bad) || asBase(r), "one amount column, a" + (und ? "n undated" : " dated") + " 'BALANCE B/F'" + (hd ? ", headings" : "") + (nw ? ", newest first" : "") + ": every line right, none held (" + (r.error || sides(r.rows)) + ", " + r.method + ")" + baseSaid(r));
  }
  // an opening printed without paise: read, the first line not asked
  { const t = ledger(222163, [{date: "2026-03-08", narr: "NEFT/1", cr: 54493}, {date: "2026-03-10", narr: "CHQ/2", dr: 50923}, {date: "2026-03-11", narr: "UPI/3", cr: 1200}]);
    const r = await rd(render(t, {meta: mt.concat(["Opening Balance : 2,22,163"]), style: "plus", plus: false, head: true}));
    ok(right(t, r) && !r.chk.bad && r.meta.opening === 222163, "an opening printed without paise is read; the first line not asked (" + (r.error || sides(r.rows)) + ", opening " + r.meta.opening + ")"); }
  // a line printed with an amount of 0.00 first: moves nothing, never kept as a line to ask about
  { const t = ledger(5000, [{date: "2026-04-02", narr: "NEFT/1", cr: 1500}, {date: "2026-04-03", narr: "UPI/2", dr: 700}, {date: "2026-04-04", narr: "CHQ/3", dr: 300}]), pages = render(t, {meta: mt.concat(["Opening Balance : 5,000.00"]), style: "amt", suffix: "trail"});
    pages[0].items.push(T("01/04/2026", 30, 790), T("SMS CHGS", 100, 790), T("0.00", 440, 790, true), T("5,000.00", 570, 790, true));
    const r = await rd(pages);
    ok(right(t, r) && !r.chk.bad, "a first line of 0.00 is left out, as the base left it (" + (r.error || sides(r.rows)) + ")"); }
  // a trailing minus on one withdrawal of four, the rest plain: the plain first line a deposit, not asked
  { const t = ledger(211025.43, [{date: "2026-10-09", narr: "NEFT/1", cr: 21748.88}, {date: "2026-10-09", narr: "IMPS/2", cr: 2301.62}, {date: "2026-10-09", narr: "RTGS/3", cr: 58304.53}, {date: "2026-10-11", narr: "CHQ/4", dr: 5620.64}]);
    for (const hd of [true, false]){ const r = await rd(render(t, {meta: mt, style: "amt", suffix: "trail", head: hd}));
      ok((right(t, r) && !r.chk.bad) || asBase(r), "a trailing minus on one withdrawal of four" + (hd ? ", headings" : "") + ": the plain first line a deposit, not asked (" + (r.error || sides(r.rows)) + ")" + baseSaid(r)); } }
  // Dr/Cr joined with a space, a minus balance printed once a day, opening printed (review 5's seed 475 shape): read, never refused
  { const t = ledger(-12475.04, [{date: "2026-05-17", narr: "UPI/1", dr: 1294.38}, {date: "2026-05-19", narr: "NEFT/2", cr: 59453.23}, {date: "2026-05-19", narr: "CHQ/3", dr: 4709.77}, {date: "2026-05-20", narr: "RTGS/4", cr: 43145.68},
      {date: "2026-05-20", narr: "IMPS/5", cr: 20685.4}, {date: "2026-05-20", narr: "POS/6", dr: 44272.17}, {date: "2026-05-22", narr: "UPI/7", dr: 1111.99}, {date: "2026-05-22", narr: "UPI/8", cr: 1111.99}]).map((l, i, a) => a[i + 1] && a[i + 1].date === l.date ? Object.assign({}, l, {noBal: true}) : l);
    const r = await rd(render(t, {meta: mt.concat(["Opening Balance : -12,475.04"]), style: "amt", suffix: "joinsp"}));
    ok(right(t, r) && !r.chk.bad, "Dr/Cr joined with a space, a minus balance printed once a day: read, every line right (" + (r.error || sides(r.rows)) + ")"); }
  // an overdraft printed without any sign throughout, newest first, Withdrawal / Deposit columns without headings, no opening
  // (review 5's seed 4237): the first line read as the base read it, or held; never turned to the other side in silence
  { const t = ledger(-80.56, [{date: "2026-09-03", narr: "UPI/1", dr: 15.15}, {date: "2026-09-04", narr: "NEFT/2", cr: 8.86}, {date: "2026-09-04", narr: "IMPS/3", cr: 14.35}, {date: "2026-09-04", narr: "POS/4", dr: 1.15}, {date: "2026-09-05", narr: "CASH/5", cr: 10.94}]);
    const r = await rd(render(t, {meta: mt, newest: true, balFmt: v => inr(Math.abs(v))})), f = r.rows[0];
    ok(f && (f.balOk === false || f.debit === 15.15), "an unsigned overdraft throughout, newest first, no headings: the first line a withdrawal or held (" + (r.error || sides(r.rows)) + ")"); }
  // one line, its "Cr" joined to the amount, an unsigned overdraft, an opening printed, headings: never a withdrawal unheld
  { const t = ledger(-167.66, [{date: "2026-09-12", narr: "INT.PD:716666", cr: 12.35}]);
    const r = await rd(render(t, {meta: mt.concat(["Opening Balance : 167.66"]), style: "amt", suffix: "join", head: true, balFmt: v => inr(Math.abs(v))})), f = r.rows[0];
    ok(f && (f.balOk === false || f.credit === 12.35), "one line, 'Cr' joined to it, an unsigned overdraft: a deposit or held, never a withdrawal unheld (" + (r.error || sides(r.rows)) + ")"); }
}
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
})().catch(e => { console.log("  FAIL stopped: " + (e && (e.stack || e.code) || JSON.stringify(e))); process.exit(1); });
