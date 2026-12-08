// node tests/run_bank_kotak_signed.js — a statement in the layout of Kotak's "Account Statement" PDF: one DEBIT/CREDIT
// column in which every amount carries its sign ("+1.00" a deposit, "-4,335.00" a withdrawal), newest first, numbered
// rows (a three-digit number wrapped over two lines), the time printed under the date, details and reference wrapped over
// two lines, the balance a little below the line, the page heading again on every page, "Page N of" + "N" at the foot,
// no opening or closing balance printed anywhere, and the oldest row alone on the last page. Made-up statements only:
// every name, narration, reference, account number and amount below is invented (no client data).
// The app's own functions, read by name from the built one-file site (site-test/index.html), run in a Node context; the
// PDF is a list of placed words handed to readStatement through a stub of pdf.js (as tests/run_bank_plus_amounts.js).
//   1. the replica, the oldest row a withdrawal: every row read, each on its side with its amount, none held, none turned
//      round, the opening worked out right (before: the oldest row read as a deposit, the opening and totals wrong)
//   2. the same with the oldest row a deposit
//   3. the signed column is read so only when every row carries a sign and the balances chain: one row printed without
//      its sign, or one balance misprinted, and the statement is read exactly as with this reading switched off
//   4. withdrawals with a minus and deposits plain (no plus anywhere): read exactly as with this reading switched off
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS0 = s.slice(i0, s.indexOf("</script>", i0));
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "PLUS_TOKEN", "plusAmounts", "linesOut", "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader",
  "assignColumn", "overlapOf", "NUMERIC_COLS", "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "bankAmtOkValid", "sheetAsPages", "joinOcrWords", "findHeader"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
function load(JS){
  const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
  const box = {pdf: null}, missing = [];
  const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, parseInt, setTimeout, clearTimeout, Uint8Array, ArrayBuffer,
    window: {addEventListener(){}, pdfjsLib: {}}, toast(){}, render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
    bankOv: async () => {}, parseScannedStatement: async () => { throw {code: "ocr_off"}; },
    openPdfDoc: async () => ({numPages: box.pdf.length, getPage: async n => ({getTextContent: async () => ({items: box.pdf[n - 1].items.map(it => ({str: it.s, transform: [it.h || 8, 0, 0, it.h || 8, it.x, it.y], width: it.w}))})})})};
  ctx.globalThis = ctx; vm.createContext(ctx);
  const parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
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
  return {X, read, missing};
}
const NEW = load(JS0);
// the same build with the signed-column reading switched off (plusAmounts: signedCol), as the reader was before it
const OFF_JS = JS0.replace(/const signedCol = [^\n]*\n/, "const signedCol = false;\n");
const OFF = load(OFF_JS);

/* ---------- a made-up statement in the Kotak layout ---------- */
function rng(seed){ let x = (seed * 2654435761) >>> 0 || 7; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const r2 = v => Math.round(v * 100) / 100;
function indian(v){ let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); w = w.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + t; } return w + "." + d; }
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WHO = ["NIMBUS MADEUP AGENCIES", "ORBIT FAKE HARDWARE", "PEBBLE INVENTED DAIRY", "QUARTZ DUMMY MOTORS", "RIVULET MOCK PRINTS", "TOPAZ PRETEND FOODS"];
// a piece of text as pdf.js gives it: width from the font size; right-aligned cells end at x
const at = (str, x, y, h, right) => { const w = str.length * h * 0.52; return {s: str, x: right ? x - w : x, y, w, h}; };
// o: {seed, oldest: "dr" | "cr" (the oldest row's side), unsigned: a row number printed without its sign, misprint: a row
//     number whose balance is misprinted, noPlus: deposits printed plain (no plus anywhere)}
function kotak(o){
  const R = rng(o.seed || 1), P = p => R() < p, I = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[Math.floor(R() * a.length)];
  const N = 16 + 24 * 19 + 1;                         // 16 rows on page 1, 24 on pages 2 to 20, the oldest alone on page 21
  // oldest first: the dates run 01 Jan to 01 Apr 2026, the balance never below nothing
  const open = r2(800000 + R() * 700000), L = []; let bal = open;
  for (let i = 0; i < N; i++){
    const day = Math.min(91, Math.floor(i * 92 / N)), dt = new Date(Date.UTC(2026, 0, 1 + day));
    // the two oldest rows: the same amount on the same side (two transfers of 3,75,000.00 on the first day)
    let cr = i < 2 ? o.oldest === "cr" : P(0.12);
    const a = i < 2 ? 375000 : P(0.25) ? [1, 2, 6.49, 12.98, 31.2, 9.44][I(0, 5)] : r2(10 + R() * R() * 60000);
    if (!cr && bal - a < 1000) cr = true;
    bal = r2(bal + (cr ? a : -a));
    const kind = pick(["UPI", "IMPS", "FEE", "SWEEP", "RTN"]), who = pick(WHO), n12 = String(600000000000 + I(0, 99999999999));
    const det = kind === "UPI" ? ["UPI/" + who.split(" ")[0], "MADEPAY/" + n12 + "/Invented note"] : kind === "IMPS" ? ["IMPSOUT" + n12 + who.split(" ")[0], "/DUMMY" + I(1000, 9999) + "/TO ACCT"] : kind === "FEE" ? ["SERVICE FEE FOR TRANSFER OF", String(I(1, 28)).padStart(2, "0") + "-MAR-2026"] : kind === "SWEEP" ? ["SWEEP MADEUP TRANSFER", "SWP" + I(100000, 999999)] : [who.replace(/ /g, "").slice(0, 16)];
    const ref = kind === "UPI" ? ["UPI-" + n12] : kind === "IMPS" ? ["IMPS-", n12] : kind === "RTN" ? ["RTN-", "MADE" + I(10000000, 99999999) + "XQ", "7"] : kind === "SWEEP" ? ["SWP" + I(10, 99) + "INVENTED"] : [];
    L.push({n: N - i, date: dt.toISOString().slice(0, 10), shown: String(dt.getUTCDate()).padStart(2, "0") + " " + MON[dt.getUTCMonth()] + " 2026", time: String(I(1, 12)).padStart(2, "0") + ":" + String(I(0, 59)).padStart(2, "0") + (P(0.5) ? " AM" : " PM"),
      a, cr, bal, det, ref});
  }
  const show = L.slice().reverse(), pages = [];
  for (let p = 0, k = 0; k < show.length; p++){
    const items = [], per = p === 0 ? 16 : 24; let y;
    if (p === 0){
      items.push(at("Account #", 334.2, 721.5, 10), at("0000123456", 382.3, 721.5, 10), at("CURRENT", 441.1, 721.5, 8), at("Account Statement", 56, 708.5, 28), at("Branch", 334.2, 706.5, 10), at("Madeup Nagar Road", 367.9, 706.5, 10),
        at("01 Jan 2026 - 01 Apr 2026", 56, 690.5, 8), at("Invented Trading Company", 56, 647.5, 10), at("CRN XXXXXX123", 56, 635.5, 8), at("12 Imaginary Lane Second Floor", 56, 619.5, 8), at("IFSC", 281.9, 619.5, 8),
        at("MADE0000001", 302.4, 619.5, 8), at("Nowhere Head Post Office", 56, 607.5, 8), at("MICR", 281.9, 607.5, 8), at("000000000", 305.2, 607.5, 8), at("Sector 0 Nowhere", 56, 595.5, 8), at("Nowhere - 000000", 56, 583.5, 8));
      y = 537.5;
    } else { items.push(at("INVENTED TRADING COMPANY", 142.1, 771, 10), at("Account Statement", 142.1, 756, 10), at("01 Jan 2026 - 01 Apr 2026", 231, 756, 8)); y = 719; }
    [["#", 62], ["TRANSACTION DATE", 75.5], ["VALUE DATE", 153.3], ["TRANSACTION DETAILS", 202], ["CHQ / REF NO.", 328.6], ["DEBIT/CREDIT(₹)", 406.7], ["BALANCE(₹)", 483.4]].forEach(([t, x]) => items.push(at(t, x, y, 7)));
    y -= 26.5;
    show.slice(k, k + per).forEach(t => {
      const num = String(t.n);
      items.push(at(num.slice(0, 2), 62, y, 7)); if (num.length > 2) items.push(at(num.slice(2), 62, y - 10.5, 7));
      items.push(at(t.shown, 75.5, y, 7), at(t.shown, 153.3, y, 7), at(t.time, 75.5, y - 9, 6));
      t.det.forEach((d, j) => items.push(at(d, 202, y - 10.5 * j, 7)));
      t.ref.forEach((d, j) => items.push(at(d, 328.6, y - 10.5 * j, 7)));
      const sign = t.n === o.unsigned || (o.noPlus && t.cr) ? "" : t.cr ? "+" : "-";
      items.push(at(sign + indian(t.a), 460.9, y, 7, true));
      items.push(at(indian(t.n === o.misprint ? r2(t.bal + 90) : t.bal), 523, y - 1.5, 8, true));
      y -= t.det.length > 1 || t.ref.length > 1 ? 29.5 : 25;
    });
    k += per;
    items.push(at("Statement generated on 05 Apr 2026, 10:17 AM", 56, 50, 8), at("Page " + (p + 1) + " of", 437.6, 50, 8), at("21", 480, 50, 8));
    pages.push({items, page: p + 1});
  }
  return {pages, L, open, close: bal};
}
// each line against the statement's own rows, oldest first (checkBalances turns a newest-first statement round)
function grade(g, w){
  if (w.error) return {n: 0, right: 0, wrongSide: 0, wrongAmt: 0, held: 0, turned: 0, sure: 0};
  let right = 0, wrongSide = 0, wrongAmt = 0;
  w.rows.forEach((r, i) => { const t = g.L[i]; if (!t || t.date !== r.date || Math.abs((r.debit || r.credit) - t.a) > 0.005 || Math.abs(r.balance - t.bal) > 0.005) wrongAmt++; else if ((r.credit > 0) !== t.cr) wrongSide++; else right++; });
  return {n: w.rows.length, right, wrongSide, wrongAmt, held: w.rows.filter(r => r.balOk === false).length, turned: w.rows.filter(r => r.fixedDir).length, sure: w.rows.filter(r => r.dirSure).length};
}
const ser = res => res.error ? "ERR:" + res.error : JSON.stringify([res.rows, res.meta, res.method, res.chk]);
const sum = (L, cr) => r2(L.filter(t => t.cr === cr).reduce((a, t) => a + t.a, 0));

(async () => {
  ok(!NEW.missing.length, "the build has the reader's functions" + (NEW.missing.length ? " (missing: " + NEW.missing.join(", ") + ")" : ""));
  ok(OFF_JS !== JS0, "the signed-column reading can be switched off for the comparison");

  for (const [no, oldest] of [[1, "dr"], [2, "cr"]]){
    console.log(no + ". the Kotak layout, 21 pages, newest first, no opening printed, the oldest row a " + (oldest === "dr" ? "withdrawal" : "deposit"));
    for (const seed of [1, 2, 3]){
      const g = kotak({seed, oldest}), w = await NEW.read(g.pages), q = grade(g, w), N = g.L.length;
      ok(!w.error && w.method === "PDF without headings" && q.n === N, "seed " + seed + ": every row read (" + (w.error || q.n + " of " + N) + ")");
      ok(q.right === N && !q.wrongSide && !q.wrongAmt, "each on its side with its amount and balance (right " + q.right + ", wrong side " + q.wrongSide + ", wrong amount " + q.wrongAmt + ")");
      ok(!w.error && !q.held && !q.turned && q.sure === N && !w.chk.bad, "none held, none turned round to fit, every side as printed (held " + q.held + ", turned " + q.turned + ", as printed " + q.sure + ")");
      ok(!w.error && w.rows[0].date === g.L[0].date && (w.rows[0].credit > 0) === (oldest === "cr"), "the oldest row, alone on the last page: a " + (oldest === "dr" ? "withdrawal" : "deposit") + " as its sign says");
      ok(!w.error && Math.abs(w.meta.opening - g.open) < 0.006 && Math.abs(w.meta.closing - g.close) < 0.006 && w.chk.summaryOk === true, "the opening worked out right, the closing the newest balance");
      ok(!w.error && Math.abs(w.chk.totCr - sum(g.L, true)) < 0.006 && Math.abs(w.chk.totDr - sum(g.L, false)) < 0.006, "deposits and withdrawals add up to the statement's");
      ok(!w.error && !w.rows.some(r => r.repaired || r.noAmt), "no amount worked out from the balances");
      ok(!w.error && !w.rows.some(r => /[+-][\d,]+\.\d\d/.test(r.narr)), "the signed amounts are kept out of the narrations");
    }
  }

  console.log("3. read so only when every row carries its sign and the balances chain");
  {
    let same = 0, n = 0;
    for (const o of [{seed: 4, oldest: "dr", unsigned: 200}, {seed: 5, oldest: "dr", unsigned: 1}, {seed: 6, oldest: "cr", unsigned: 473}, {seed: 7, oldest: "dr", misprint: 120}, {seed: 8, oldest: "dr", misprint: 2}]){
      const g = kotak(o), w = await NEW.read(g.pages), b = await OFF.read(g.pages); n++; if (ser(w) === ser(b)) same++;
    }
    ok(same === n, "one row printed without its sign, or one balance misprinted: read exactly as with the signed reading off (" + same + " of " + n + ")");
  }

  console.log("4. withdrawals with a minus, deposits plain (no plus anywhere): exactly as before");
  {
    let same = 0, n = 0;
    for (const seed of [9, 10, 11]){ const g = kotak({seed, oldest: seed % 2 ? "dr" : "cr", noPlus: true}), w = await NEW.read(g.pages), b = await OFF.read(g.pages); n++; if (ser(w) === ser(b)) same++; }
    ok(same === n, same + " of " + n + " identical to the reader with the signed reading off");
  }

  console.log("5. three lines, newest first, both signs, no opening printed: the oldest a withdrawal");
  {
    const L = [["03 Apr 2026", "NEFT/3/ALPHA MADEUP", "+750.00", "15,750.00"], ["02 Apr 2026", "UPI/2/BETA FAKE", "-4,250.00", "15,000.00"], ["01 Apr 2026", "IMPS/1/GAMMA INVENTED", "-1,000.00", "19,250.00"]];
    const items = [at("#", 62, 720, 7), at("TRANSACTION DATE", 75.5, 720, 7), at("TRANSACTION DETAILS", 202, 720, 7), at("DEBIT/CREDIT(₹)", 406.7, 720, 7), at("BALANCE(₹)", 483.4, 720, 7)];
    L.forEach(([d, n, a, b], i) => { const y = 690 - i * 25; items.push(at(String(i + 1), 62, y, 7), at(d, 75.5, y, 7), at(n, 202, y, 7), at(a, 460.9, y, 7, true), at(b, 523, y - 1.5, 8, true)); });
    const w = await NEW.read([{items, page: 1}]);
    ok(!w.error && w.rows.length === 3 && w.rows[0].debit === 1000 && w.rows[1].debit === 4250 && w.rows[2].credit === 750 && w.rows.every(r => r.dirSure && r.balOk) && w.meta.opening === 20250,
      "every line on its side, the oldest '-1,000.00' a withdrawal, the opening 20,250.00 (" + (w.error || w.rows.map(r => (r.debit ? "W" + r.debit : "D" + r.credit)).join(" ") + ", opening " + (w.meta && w.meta.opening) + ")"));
  }

  console.log(fails ? "\n" + fails + " FAILED" : "\nrun_bank_kotak_signed: all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
