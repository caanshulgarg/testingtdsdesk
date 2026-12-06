// node tests/run_bank_base_guard.js — the owner's rule for the bank reader (review of 05-Dec-2026): a statement the reader
// before next-fix-bank-plus (origin/staging-next 94e7e49ca) read right is read the same way now. A line it read and did not
// hold is never left out, turned round or held by this build; a line it held is never read wrong in silence. Where this
// build's reading cannot prove better (BankBase.keeps, src/js/97-bank-base-reader.js), the statement is read entirely as the
// base read it. MADE-UP statements only (tests/fixtures/bank_base_guard.json, drawn as a text PDF; their truth is the
// generator's, never either reader's): the cases the reviewers found, each read through the app's own entry
// (readStatement) by THIS build and by the BASE, every line compared with the truth.
//   A, A2: Debit/Credit headings, a balance once a day, an unsigned balance crossing zero (two lines the base read were left out)
//   B, B2: a page with minus withdrawals, an unsigned balance crossing zero (a plain deposit turned round in silence)
//   C, C2: a first line the base read right, held needlessly
//   D: "+" deposits, a Charges column, the bank's summary printed under the last line (the last line run into it and left
//      out, while a stray line the base held made up the count: review 7); and BankBase.keeps on that rule by itself
//   E1-E11 (review 8): '+X' in narrations and wrapped 'date +X' lines, a Type column the balance's Dr was split into, a page
//      footer's figure run into an amount, an overdraft printed without its sign on a page with no headings, '52,197.20 -',
//      two 0.00 lines under an unsigned overdraft, held lines made up beside a reading the base read exactly (E12), a footer read as a line (E13). Every case also holds this build's earlier reader (BankBase) to the base
//      itself: the same lines as the base reads (it took today's money rules, '+X' read as money, and was not the base),
//      and no line this build adds that the base's reading lacks, unheld, beyond the base's own
//   F1, F2 (review 9): an Amount and a Type column, a deposit's Type printed as the one letter 'C' among 'Cr' and 'Dr': read as
//      the base reads it, a deposit (a Cr on other lines made the page a "+" page, the plain line a withdrawal, not held)
//   G1, G2 (review 9): no headings, an overdraft printed without its sign, a statement the base could not read: every line
//      asked, never read as its mirror in silence
//   H1, H2 (check round 1 of 06-Dec-2026): the same family, one empty cell's dash printed touching a balance or an amount: still
//      every line asked (one stray mark is not the page stating its sides), also read as a scan's words
//   I1-I3: a statement the base could not read, a minus, a Type or columns on its lines under an overdraft printed without
//      its sign: never a line on the wrong side with no hold (not read, as the base did not read it)
// The base: BASE_HTML=<a built site-test/index.html of the base>, else assembled from git (BASE_REV, default 94e7e49ca).
const fs = require("fs"), vm = require("vm"), path = require("path"), cp = require("child_process");
const ROOT = path.join(__dirname, "..");
const NEW_HTML = process.env.TDSDESK_HTML || path.join(ROOT, "site-test", "index.html"), BASE_REV = process.env.BASE_REV || "94e7e49ca";
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "BANK_SHORT", "bankNameOf", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader", "assignColumn", "overlapOf", "NUMERIC_COLS",
  "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "turnedOf", "readsBetter", "bankAmtOkValid", "BankBase", "joinOcrWords", "sheetAsPages"];
function baseJs(){
  if (process.env.BASE_HTML){ const s = fs.readFileSync(process.env.BASE_HTML, "utf8"), i0 = s.indexOf('<script id="app-main">') + 22; return s.slice(i0, s.indexOf("</script>", i0)); }
  const show = f => cp.execFileSync("git", ["show", BASE_REV + ":" + f], {cwd: ROOT, encoding: "utf8", maxBuffer: 64 << 20});
  const order = JSON.parse(show("src/js/ORDER.json"));
  // the shared files build.py puts first (SHARED_JS), without their export line, then src/js in ORDER.json's order
  const sharedList = JSON.parse("[" + (/SHARED_JS = \[([^\]]*)\]/.exec(show("build.py").replace(/NAMES_JS/g, '"server/_shared/names.js"')) || [0, '"server/_shared/names.js"'])[1] + "]");
  const shared = sharedList.map(f => show(f).replace(/^export \{[^}]*\};\s*$/m, ""));
  return "\n" + shared.concat(order.map(f => show("src/js/" + f))).join("\n");
}
function load(JS){
  const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
  const box = {pdf: null};
  const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout, Float64Array, Uint8Array, ArrayBuffer,
    window: {addEventListener(){}, pdfjsLib: {}}, globalThis: null, toast(){}, render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
    parseScannedStatement: async () => { throw {code: "ocr_off"}; },
    openPdfDoc: async () => ({numPages: box.pdf.length, getPage: async n => ({getTextContent: async () => ({items: box.pdf[n - 1].items.map(it => ({str: it.s, transform: [it.h || 8, 0, 0, it.h || 8, it.x, it.y], width: it.w}))})})})};
  ctx.globalThis = ctx; vm.createContext(ctx);
  const missing = [], parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  const X = ctx.__x;
  return Object.assign(async pages => {
    box.pdf = JSON.parse(JSON.stringify(pages));
    try {
      const p = await X.readStatement({name: "demo.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)});
      const rows = p.rows.map(r => Object.assign({}, r)); X.checkBalances(rows, Object.assign({}, p.meta));
      return {rows};
    } catch (e){ return {error: String(e && (e.code || e.message) || e)}; }
  }, {X});
}
let readNew, readBase, baseNote = "";
try { const s = fs.readFileSync(NEW_HTML, "utf8"), i0 = s.indexOf('<script id="app-main">') + 22; readNew = load(s.slice(i0, s.indexOf("</script>", i0))); }
catch (e){ console.log("  FAIL this build could not be loaded (" + NEW_HTML + "): " + e.message); process.exit(1); }
try { readBase = load(baseJs()); } catch (e){ baseNote = String(e.message || e).split("\n")[0]; }


const CASES = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "bank_base_guard.json"), "utf8"));
const held = r => r.balOk === false || !!r.repaired || !!r.gap, r2 = v => Math.round(v * 100) / 100;
// each truth line: right, wrong (the other side, not held), held, or missing (matched by date and amount, in order)
function status(T, res){
  if (res.error) return T.map(() => "refused");
  const Rw = res.rows, n = T.length, m = Rw.length, eq = (t, r) => t.date === r.date && Math.abs(t.a - ((+r.debit || 0) + (+r.credit || 0))) < 0.005;
  const dp = Array.from({length: n + 1}, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = eq(T[i], Rw[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const st = T.map(() => "missing"); let i = 0, j = 0;
  while (i < n && j < m){
    if (eq(T[i], Rw[j]) && dp[i][j] === dp[i + 1][j + 1] + 1){ const r = Rw[j]; st[i] = held(r) ? "held" : (T[i].cr ? r.credit > 0 && !(r.debit > 0) : r.debit > 0 && !(r.credit > 0)) ? "right" : "wrong"; i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  return st;
}
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
(async () => {
  if (!readBase){ console.log("  FAIL the base could not be loaded: " + baseNote); process.exit(1); }
  for (const c of CASES){
    const b = status(c.truth, await readBase(c.pages)), w = status(c.truth, await readNew(c.pages));
    const lost = b.map((x, i) => x === "right" && w[i] !== "right" ? i + ": " + x + " -> " + w[i] : null).filter(Boolean);
    const silent = b.map((x, i) => x === "held" && /wrong|missing|refused/.test(w[i]) ? i + ": " + x + " -> " + w[i] : null).filter(Boolean);
    ok(!lost.length, c.id + " " + c.name + ": every line the base read right is read right, none left out or held (" + (lost.join("; ") || b.filter(x => x === "right").length + " of " + b.length + " right") + ")");
    ok(!silent.length, c.id + " every line the base held is held or read right, never read wrong in silence (" + (silent.join("; ") || "none") + ")");
    // (review 9) a statement the base could not read at all, nothing on its pages stating a side or a sign: this build's
    // reading is kept with every line asked (Paid out or received), never a line read wrong in silence
    if (c.refused){ const res = await readNew(c.pages), asked = res.rows ? res.rows.filter(r => (+r.debit || 0) + (+r.credit || 0) > 0 && !(r.sideAsk && r.balOk === false)).length : -1;
      ok(b.every(x => x === "refused") && !w.includes("wrong") && asked <= 0, c.id + " the base could not read it, nothing states a side: no line read wrong in silence, every line asked (base " + b[0] + "; this build " + w.join(",") + "; not asked " + asked + ")"); }
    // (check round 1 of 06-Dec-2026) one stray dash touching an amount or a balance does not switch the question off: every
    // line is asked; the same through the scan reader's path (its words joined, read without headings)
    if (c.askedAll){ const res = await readNew(c.pages); ok(!!res.rows && res.rows.length === c.truth.length && res.rows.every(r => r.sideAsk && r.balOk === false), c.id + " read with every line asked, none in silence (" + (res.error || res.rows.filter(r => r.sideAsk && r.balOk === false).length + " of " + res.rows.length + " asked") + ")"); }
    if (c.ocrToo){ const X = readNew.X, p = X.parseByLines(JSON.parse(JSON.stringify(c.pages)).map(pg => ({items: X.joinOcrWords(pg.items.map(it => Object.assign({h: 8}, it)))})));
      X.BankBase.askAll(p); const rows = p.rows.map(r => Object.assign({}, r)); X.checkBalances(rows, Object.assign({}, p.meta));
      ok(rows.length > 0 && rows.every(r => !((+r.debit || 0) + (+r.credit || 0)) || (r.sideAsk && r.balOk === false)), c.id + " as a scan's words (read without headings after the base refused): every line asked (" + rows.filter(r => r.sideAsk && r.balOk === false).length + " of " + rows.length + ")"); }
    // a statement the base could not read, marks on its lines (a minus, a Type, columns) under an overdraft printed without
    // its sign: never a line read on the wrong side with no hold (refused as the base refused it, or every such line held)
    if (c.noWrong) ok(b.every(x => x === "refused") && !w.includes("wrong"), c.id + " the base could not read it: no line read wrong in silence (base " + b[0] + "; this build: " + (w.every(x => x === "refused") ? "not read either" : w.filter(x => x === "wrong").length + " wrong, " + w.filter(x => x === "held").length + " held, " + w.filter(x => x === "right").length + " right") + ")");
    if (c.allRight) ok(w.every(x => x === "right"), c.id + " read whole by this build: every line right, none held (" + w.join(",") + ")");
    // (review 8) lines this build reads that are no line of the statement, not held: never more than the base's own
    // (and, where the base read every line right, none made up even held; and no amount read past the paisa)
    const xs = async (rd) => { const res = await rd(c.pages); if (res.error) return 0; const used = new Set(); c.truth.forEach(t => { const k = res.rows.findIndex((r, j) => !used.has(j) && r.date === t.date && Math.abs(t.a - ((+r.debit || 0) + (+r.credit || 0))) < 0.005); if (k >= 0) used.add(k); }); return res.rows.filter((r, j) => !used.has(j) && ((+r.debit || 0) + (+r.credit || 0)) > 0 && (c.allRight || !held(r))).length; };
    const xb = await xs(readBase), xw = await xs(readNew);
    ok(xw <= xb, c.id + " no line made up" + (c.allRight ? "" : " and not held") + " beyond the base's own (" + xw + " against " + xb + ")");
    const sub = async (rd) => { const res = await rd(c.pages); return res.error ? 0 : res.rows.filter(r => [+r.debit || 0, +r.credit || 0].some(v => Math.abs(v * 100 - Math.round(v * 100)) > 1e-6)).length; };
    const sb = await sub(readBase), sw = await sub(readNew);
    ok(sw <= sb, c.id + " no amount read past the paisa beyond the base's own (" + sw + " against " + sb + ")");
    if (/^E/.test(c.id)){
      // (review 8) the earlier reader inside this build reads as the base: the same lines, amounts, sides and balances
      const sig = rows => rows.map(r => [r.date, r2(+r.debit || 0), r2(+r.credit || 0), r.balance == null ? "" : r2(+r.balance)].join("|")).join(";");
      const q = await readNew.X.BankBase.read({pages: JSON.parse(JSON.stringify(c.pages)), ocr: []}, {name: "demo.pdf"});
      const qr = q ? q.rows.map(r => Object.assign({}, r)) : []; if (q) readNew.X.BankBase.checkBalances(qr, Object.assign({}, q.meta));
      const br = await readBase(c.pages);
      ok(!br.error && sig(qr) === sig(br.rows), c.id + " this build's earlier reader reads as the base itself (" + qr.length + " lines against " + (br.rows ? br.rows.length : br.error) + ")");
    }
  }
  // BankBase.keeps itself (review 7): a line the base held is never left out while a stray line makes up the count; it may
  // be read otherwise (the same day and the balance after it)
  { const L = (date, debit, credit, balance) => ({date, debit, credit, balance, narr: "DEMO " + date, dirSure: true});
    const q = {meta: {opening: 1000}, rows: [L("2026-06-01", 100, 0, 900), L("2026-06-03", 0, 50, 950), L("2026-06-05", 0, 20, 975)]};
    const p = last => ({meta: {opening: 1000}, rows: [L("2026-06-01", 100, 0, 900), L("2026-06-03", 0, 50, 950), last]});
    const K = readNew.X.BankBase.keeps, a = K(p(L("2026-06-04", 10, 0, 940)), q), b = K(p(L("2026-06-05", 0, 25, 975)), q);
    ok(/left out 2026-06-05/.test(a), "keeps: a line the base held, left out by today's reading of the same count, keeps the base's reading (" + (a || "kept") + ")");
    ok(b === "", "keeps: the same line read otherwise (its day and balance), today's reading is kept (" + (b || "kept") + ")"); }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed"); process.exit(fails ? 1 : 0);
})();
