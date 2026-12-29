// node tests/run_bank_nobal.js — bank statements printed with NO running balance on their lines (some banks' PDFs and
// downloads have only the date, the narration and Debit / Credit, or one Amount with Dr / Cr). Made-up statements only:
// every name, narration, account number and amount below is invented (no client data).
// The app's own functions, read by name from the built one-file site (site-test/index.html), run in a Node context; the
// PDF is a list of placed words handed to readStatement through a stub of pdf.js (as tests/run_bank_kotak_signed.js).
//   1. Tran Date | Particulars | Debit | Credit (the layout of tests/upload_say_files.py's sbi-salary-account.pdf): every
//      line read by its headings, on its side, with its own amount, and no balance made up (before: no heading reader took
//      it, and the heading-free reader took each line's one amount for its balance and worked the amounts out from them)
//   2. the same over two pages, the heading printed again on page 2: every line of both pages
//   3. Date | Narration | Amount | Dr/Cr: each line on the side its Dr / Cr says
//   4. the opening balance printed above the table and the closing balance below it: both taken, and the lines checked
//      against them (opening + deposits - withdrawals = closing); a closing that does not agree is said (summaryOk false)
//   5. not taken as a statement without balances: a table with a Balance column (read as before, every balance tied); a
//      table whose last column of figures has no heading (no reading by headings that leaves that column out)
//   6. the fingerprints: two equal lines of one file stay two; the same file again adds nothing; a later download that
//      overlaps adds only its new lines; nothing in a fingerprint depends on a balance that is not printed
//   7. a sheet with no Balance column: read by its headings, no balance made up
//   8. (review) a dated "BY OPENING BALANCE" / "Balance B/F" / "TO CLOSING BALANCE" line in a table with no balance column is
//      no transaction (before: read as a deposit of the whole balance): it is the statement's opening or closing
//   9. a carry-forward line in the middle (Balance C/F, Balance B/F, Carried Forward, b/f ...: the whole narration only) is
//      named by rowsFromCells.CF, the rule BankOverlap.take holds such a line by (run_bank_nobal_ui.py: held, never posted)
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS0 = s.slice(i0, s.indexOf("</script>", i0));
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "PLUS_TOKEN", "plusAmounts", "linesOut", "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader",
  "assignColumn", "overlapOf", "NUMERIC_COLS", "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "bankAmtOkValid", "sheetAsPages", "joinOcrWords", "findHeader", "bankNewRows"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS0))) decl.push({name: m[1], at: m.index}); }
const box = {pdf: null}, missing = [];
const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, parseInt, setTimeout, clearTimeout, Uint8Array, ArrayBuffer,
  window: {addEventListener(){}, pdfjsLib: {}}, toast(){}, render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
  bankOv: async () => {}, parseScannedStatement: async () => { throw {code: "ocr_off"}; }, decodeNarr: () => ({}),
  openPdfDoc: async () => ({numPages: box.pdf.length, getPage: async n => ({view: [0, 0, 842, 1190], getTextContent: async () => ({items: box.pdf[n - 1].items.map(it => ({str: it.s, transform: [it.h || 8, 0, 0, it.h || 8, it.x, it.y], width: it.w}))})})})};
ctx.globalThis = ctx; vm.createContext(ctx);
const parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS0.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS0.length); });
vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
const X = ctx.__x;
const read = async pages => {
  box.pdf = JSON.parse(JSON.stringify(pages));
  try {
    const p = await X.readStatement({name: "made-up.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)});
    const rows = p.rows.map(r => Object.assign({}, r)), meta = Object.assign({}, p.meta), chk = X.checkBalances(rows, meta);
    return {rows, meta, method: p.method, chk};
  } catch (e){ return {error: String(e && (e.code || e.message) || e)}; }
};

/* ---------- made-up statements ---------- */
const r2 = v => Math.round(v * 100) / 100;
function indian(v){ let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); w = w.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + t; } return w + "." + d; }
const at = (str, x, y, h, right) => { const w = str.length * h * 0.52; return {s: str, x: right ? x - w : x, y, w, h}; };
function lines(n, seed, start){
  let x = seed * 7919, bal = 100000; const L = [];
  for (let i = 0; i < n; i++){
    x = (x * 48271) % 2147483647;
    const cr = i % 4 === 1, a = 500 + (x % 8500) + (i % 3 === 0 ? 0.5 : 0), d = new Date(Date.UTC(2026, 9, (start || 1) + i * 2));
    bal = r2(bal + (cr ? a : -a));
    L.push({date: d.toISOString().slice(0, 10), shown: d.toISOString().slice(8, 10) + "-" + d.toISOString().slice(5, 7) + "-2026", narr: cr ? "NEFT CR MADEUP BUYER " + i : "UPI/DR/" + (400000 + i) + "/MADEUP SHOP " + i, a, cr, bal});
  }
  return L;
}
// o: {kind: "dc" (Debit | Credit) | "amt" (Amount | Dr/Cr) | "bal" (with Balance) | "nohead" (a balance column with no
//     heading), opening, closing (printed above / below the table), perPage}
function pdf(L, o){
  const pages = [], per = o.perPage || 40;
  for (let k = 0, p = 0; k < L.length; p++, k += per){
    const items = []; let y = 1140;
    if (!p){ ["MADEUP BANK OF NOWHERE", "Account Type : SALARY ACCOUNT", "Customer Name : Invented Works", "Account No : 00000031236666"].forEach(t => { items.push(at(t, 40, y, 11)); y -= 18; });
      if (o.opening != null){ items.push(at("Opening Balance : " + indian(o.opening), 40, y, 11)); y -= 18; } }
    y -= 10;
    const H = o.kind === "amt" ? [["Date", 40], ["Narration", 120], ["Amount", 640, 1], ["Dr/Cr", 700]]
      : o.kind === "bal" ? [["Txn Date", 40], ["Particulars", 120], ["Withdrawals", 560, 1], ["Deposits", 670, 1], ["Balance", 800, 1]]
      : [["Tran Date", 40], ["Particulars", 120], ["Debit", 600, 1], ["Credit", 760, 1]];
    H.forEach(([t, x, r]) => items.push(at(t, x, y, 10, r)));
    y -= 20;
    const extra = t => { items.push(at(t[0], 40, y, 9), at(t[1], 120, y, 9), at(indian(t[2]), 760, y, 9, true)); y -= 16; };
    if (!p && o.rowOpen) extra(o.rowOpen);
    L.slice(k, k + per).forEach(t => {
      items.push(at(t.shown, 40, y, 9), at(t.narr, 120, y, 9));
      if (o.kind === "amt"){ items.push(at(indian(t.a), 640, y, 9, true), at(t.cr ? "Cr" : "Dr", 700, y, 9)); }
      else if (o.kind === "bal"){ items.push(at(indian(t.a), t.cr ? 670 : 560, y, 9, true), at(indian(t.bal), 800, y, 9, true)); }
      else { items.push(at(indian(t.a), t.cr ? 760 : 600, y, 9, true)); if (o.kind === "nohead") items.push(at(indian(t.bal), 830, y, 9, true)); }
      y -= 16;
    });
    if (k + per >= L.length && o.rowClose) extra(o.rowClose);
    if (k + per >= L.length && o.closing != null){ y -= 10; items.push(at("Closing Balance : " + indian(o.closing), 40, y, 11)); }
    items.push(at("Page " + (p + 1), 400, 30, 8));
    pages.push({items, page: p + 1});
  }
  return pages;
}
const grade = (L, w) => w.error ? {n: 0, right: 0} : {n: w.rows.length, right: w.rows.filter((r, i) => L[i] && r.date === L[i].date && Math.abs((r.debit || r.credit) - L[i].a) < 0.005 && (r.credit > 0) === L[i].cr && !r.debit !== !r.credit).length,
  bal: w.rows.filter(r => r.balance !== null && r.balance !== undefined).length, worked: w.rows.filter(r => r.repaired || r.noAmt).length, held: w.rows.filter(r => r.balOk === false).length};
const sumOf = (L, cr) => r2(L.filter(t => t.cr === cr).reduce((a, t) => a + t.a, 0));

(async () => {
  ok(!missing.length, "the build has the reader's functions" + (missing.length ? " (missing: " + missing.join(", ") + ")" : ""));

  console.log("1. Tran Date | Particulars | Debit | Credit, no balance printed");
  for (const seed of [3, 5, 9]){
    const L = lines(12, seed), w = await read(pdf(L, {kind: "dc"})), q = grade(L, w);
    ok(!w.error && /with headings/.test(w.method) && q.n === 12 && q.right === 12, "seed " + seed + ": every line read by its headings, on its side, with its amount (" + (w.error || w.method + ": " + q.right + " of " + q.n) + ")");
    ok(!w.error && !q.bal && !q.worked && !q.held, "no balance made up, no amount worked out, none held (balances " + q.bal + ", worked out " + q.worked + ", held " + q.held + ")");
    ok(!w.error && w.meta.opening === undefined && w.meta.closing === undefined && w.chk.summaryOk === null, "no opening or closing printed: not balance-checked (summaryOk " + (w.chk && w.chk.summaryOk) + ")");
    ok(!w.error && w.meta.acct === "00000031236666", "the account number from the heading (" + (w.meta && w.meta.acct) + ")");
  }

  console.log("2. two pages, the heading printed again on page 2");
  { const L = lines(14, 4), w = await read(pdf(L, {kind: "dc", perPage: 8})), q = grade(L, w);
    ok(!w.error && q.n === 14 && q.right === 14 && !q.bal, "all 14 lines of both pages, none with a balance (" + (w.error || q.right + " of " + q.n) + ")"); }

  console.log("3. Date | Narration | Amount | Dr/Cr");
  { const L = lines(12, 6), w = await read(pdf(L, {kind: "amt"})), q = grade(L, w);
    ok(!w.error && q.n === 12 && q.right === 12 && !q.bal && !q.worked, "every line on the side its Dr / Cr says (" + (w.error || q.right + " of " + q.n) + ")");
    ok(!w.error && w.rows.every(r => r.dirSure), "the side is the file's, never turned round"); }

  console.log("4. the opening printed above the table, the closing below it");
  { const L = lines(12, 7), open = 100000, close = r2(open + sumOf(L, true) - sumOf(L, false));
    let w = await read(pdf(L, {kind: "dc", opening: open, closing: close})), q = grade(L, w);
    ok(!w.error && q.right === 12 && w.meta.opening === open && w.meta.closing === close, "both taken (" + (w.error || w.meta.opening + " / " + w.meta.closing) + ")");
    ok(!w.error && w.chk.summaryOk === true, "opening + deposits - withdrawals = closing: checked (summaryOk " + (w.chk && w.chk.summaryOk) + ")");
    ok(!w.error && !/closing|opening/i.test(w.rows.map(r => r.narr).join(" ")), "the opening and closing lines are no line's narration (" + w.rows.map(r => r.narr).filter(n => /closing|opening/i.test(n)) + ")");
    w = await read(pdf(L, {kind: "dc", opening: open, closing: r2(close + 500)}));
    ok(!w.error && w.chk.summaryOk === false, "a closing 500 off: said not to agree (summaryOk " + (w.chk && w.chk.summaryOk) + ")");
    w = await read(pdf(L.slice(0, 11), {kind: "dc", opening: open, closing: close}));
    ok(!w.error && w.chk.summaryOk === false, "a line missing from the file: the totals do not agree (summaryOk " + (w.chk && w.chk.summaryOk) + ")"); }

  console.log("5. not taken as a statement without balances");
  { const L = lines(12, 8), w = await read(pdf(L, {kind: "bal"})), q = grade(L, w);
    ok(!w.error && q.right === 12 && q.bal === 12 && !w.chk.bad && w.rows.every(r => r.balOk === true), "a Balance column: read as before, every balance tied (" + (w.error || w.method + ", " + q.right + " right, " + q.bal + " balances, " + w.chk.bad + " held") + ")"); }
  { const L = lines(12, 2), w = await read(pdf(L, {kind: "nohead"}));
    ok(w.error || !/with headings/.test(w.method), "a last column of figures with no heading: never read by headings that leave it out (" + (w.error || w.method) + ")"); }

  console.log("6. fingerprints without a balance");
  { const L = lines(12, 3); L[5] = Object.assign({}, L[4]); L[5].bal = 0;          // two equal lines on one day
    const w = await read(pdf(L, {kind: "dc"})), acc = {id: "acc1"};
    ok(!w.error && w.rows.length === 12, "two equal lines of one file are both read (" + (w.error || w.rows.length) + ")");
    const a = X.bankNewRows(w.rows.map(r => Object.assign({}, r)), acc, {}, [], "s1", "x");
    ok(a.rows.length === 12 && new Set(a.rows.map(r => r.fp)).size === 12, "both kept, each with its own fingerprint (" + a.rows.length + " rows, " + new Set(a.rows.map(r => r.fp)).size + " fingerprints)");
    ok(a.rows.every(r => r.fp.split("|")[4] === ""), "no balance in any fingerprint");
    const again = X.bankNewRows((await read(pdf(L, {kind: "dc"}))).rows, acc, a.nk, [{id: "s1"}], "s2", "x");
    ok(!again.rows.length && again.dupRows === 12, "the same file again: nothing added (" + again.rows.length + " added, " + again.dupRows + " already here)");
    const L2 = L.slice(3).concat(lines(16, 3).slice(12)), later = X.bankNewRows((await read(pdf(L2, {kind: "dc"}))).rows, acc, a.nk, [{id: "s1"}], "s3", "x");
    ok(later.rows.length === 4 && later.dupRows === 9, "a later download overlapping 9 lines (both equal lines among them): only its 4 new lines added (" + later.rows.length + " added, " + later.dupRows + " already here)");
    const half = X.bankNewRows((await read(pdf(L.slice(0, 5), {kind: "dc"}))).rows, acc, {}, [], "s4", "x");
    const rest = X.bankNewRows((await read(pdf(L.slice(4), {kind: "dc"}))).rows, acc, half.nk, [{id: "s4"}], "s5", "x");
    ok(rest.dupRows === 1 && rest.rows.length === 7, "a download ending between the two equal lines, then one from the first of them: the second is still added (" + rest.rows.length + " added, " + rest.dupRows + " already here)"); }

  console.log("7. a sheet with no Balance column");
  { const L = lines(10, 11), grid = [["Made-up Bank"], ["Account No", "000401009999"], ["Date", "Narration", "Withdrawal Amt.", "Deposit Amt."]].concat(L.map(t => [t.shown.replace(/-/g, "/"), t.narr, t.cr ? "" : t.a.toFixed(2), t.cr ? t.a.toFixed(2) : ""]));
    const h = X.findHeader(grid), rows = h ? X.rowsFromCells(grid.slice(h.at + 1), h.cols, (r, c) => r[c], r => r.join(" ")) : [];
    const q = grade(L, {rows});
    ok(h && q.n === 10 && q.right === 10 && !q.bal, "read by its headings, no balance made up (" + q.right + " of " + q.n + ")"); }

  console.log("8. dated opening and closing lines in a table with no balance column");
  for (const [ow, cw] of [["BY OPENING BALANCE", "TO CLOSING BALANCE"], ["Balance B/F", "Balance C/F"]]){
    const L = lines(12, 5), open = 100000, close = r2(open + sumOf(L, true) - sumOf(L, false));
    const w = await read(pdf(L, {kind: "dc", rowOpen: ["01-10-2026", ow, open], rowClose: ["31-10-2026", cw, close]})), q = grade(L, w);
    ok(!w.error && q.n === 12 && q.right === 12, ow + ": not read as a line; the 12 lines as printed (" + (w.error || q.right + " of " + q.n) + ")");
    ok(!w.error && w.meta.opening === open && w.meta.closing === close && w.chk.summaryOk === true, "taken as the opening and closing, and the lines checked by them (" + (w.error || w.meta.opening + " / " + w.meta.closing + ", " + w.chk.summaryOk) + ")");
  }
  { const L = lines(6, 12), grid = [["Date", "Narration", "Debit", "Credit"], ["01/10/2026", "BY OPENING BALANCE", "", "50000.00"]].concat(L.map(t => [t.shown.replace(/-/g, "/"), t.narr, t.cr ? "" : t.a.toFixed(2), t.cr ? t.a.toFixed(2) : ""]));
    const h = X.findHeader(grid), rows = X.rowsFromCells(grid.slice(h.at + 1), h.cols, (r, c) => r[c], r => r.join(" ")), m = X.rowsFromCells.bal(rows, {});
    ok(rows.length === 6 && m.opening === 50000, "a sheet's dated opening line: not a line, its opening (" + rows.length + " lines, opening " + m.opening + ")"); }
  { const g = [["Date", "Narration", "Debit", "Credit"], ["01/10/2026", "NEFT-GLOBAL BFSI SOLUTIONS PVT LTD", "", "75000.00"], ["02/10/2026", "UPI/1/SHOP", "500.00", ""], ["03/10/2026", "UPI/412345/IQBAL BF/PAYTM", "300.00", ""],
      ["04/10/2026", "OPENING BALANCE TRANSFER", "", "900.00"], ["05/10/2026", "UPI/1/TRIBAL BROUGHT FORWARD", "40.00", ""], ["06/10/2026", "TO CLOSING BALANCE", "10.00", ""], ["07/10/2026", "IMPS GLOBAL CFO ADVISORS", "20000.00", ""]];
    const h = X.findHeader(g), rows = X.rowsFromCells(g.slice(h.at + 1), h.cols, (r, c) => r[c], r => r.join(" "));
    ok(rows.length === 7 && rows.opening === undefined && rows.closing === undefined, "narrations that only contain such words (GLOBAL BFSI, IQBAL BF, OPENING BALANCE TRANSFER, BROUGHT FORWARD in a UPI line), and a closing line with lines after it: all kept as lines (" + rows.length + " lines, opening " + rows.opening + ", closing " + rows.closing + ")"); }
  { const g = [["Date", "Narration", "Debit", "Credit"], ["02/10/2026", "UPI/1/SHOP", "500.00", ""], ["03/10/2026", "BY OPENING BALANCE", "", "9000.00"], ["04/10/2026", "UPI/2/SHOP", "100.00", ""]];
    const h = X.findHeader(g), rows = X.rowsFromCells(g.slice(h.at + 1), h.cols, (r, c) => r[c], r => r.join(" "));
    ok(rows.length === 3 && rows.opening === undefined, "an opening line after a transaction stays a line (" + rows.length + ")"); }
  { const L = lines(6, 13), grid = [["Date", "Narration", "Debit", "Credit", "Balance"], ["01/10/2026", "BY OPENING BALANCE", "", "", "100000.00"]].concat(L.map(t => [t.shown.replace(/-/g, "/"), t.narr, t.cr ? "" : t.a.toFixed(2), t.cr ? t.a.toFixed(2) : "", t.bal.toFixed(2)]));
    const h = X.findHeader(grid), rows = X.rowsFromCells(grid.slice(h.at + 1), h.cols, (r, c) => r[c], r => r.join(" "));
    ok(rows.length === 6 && rows.opening === undefined, "with a Balance column: read exactly as before (" + rows.length + " lines)"); }

  console.log("9. the carry-forward rule");
  { const CF = X.rowsFromCells.CF, yes = ["Balance C/F", "Balance B/F", "BALANCE CARRIED FORWARD", "Carried Forward", "Brought Forward", "c/f", "B/F", "brought fwd balance", "TO BALANCE C/F", "By Opening Balance", "Closing Balance."],
      no = ["NEFT-GLOBAL BFSI SOLUTIONS PVT LTD", "UPI/412345/IQBAL BF/PAYTM", "UPI/1/TRIBAL BROUGHT FORWARD", "OPENING BALANCE TRANSFER", "C/F CHARGES", "IMPS GLOBAL CFO ADVISORS", "BF"];
    ok(CF && yes.every(t => CF.test(t)), "whole carry-forward narrations named (" + (CF ? yes.filter(t => !CF.test(t)) : "no rule") + " missed)");
    ok(CF && !no.some(t => CF.test(t)), "narrations that only hold such words are not (" + (CF ? no.filter(t => CF.test(t)) : "no rule") + " named)"); }

  console.log(fails ? "\nrun_bank_nobal: " + fails + " FAILED" : "\nrun_bank_nobal: all passed");
  process.exit(fails ? 1 : 0);
})();
