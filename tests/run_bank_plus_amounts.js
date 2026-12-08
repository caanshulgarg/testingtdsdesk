// node tests/run_bank_plus_amounts.js — a statement that prints its deposits with a leading plus ("+1,250.00"), read by the
// heading-free reader (parseByLines, src/js/20-bank-statements.js: plusAmounts). Made-up statements only (no client data).
// The app's own functions, read by name from the built one-file site (site-test/index.html), run in a Node context; the
// PDF is a list of placed words handed to readStatement through a stub of pdf.js.
//   1. a statement newest first, deposits with "+", withdrawals with "-": every line read, each on its side, none held
//      (with the plus reading switched off, as the reader was before: deposits lost)
//   2. oldest first, deposits with "+", withdrawals plain: the same
//   3. a "+" amount is a deposit or nothing: never read as a withdrawal, never turned round to fit a balance
//   4. a "+500.00" in a narration, on a line with or without an amount, changes nothing
//   5. a made-up corpus of statements with no "+" amount (and ones with "+" figures in narrations only): read exactly as
//      the reader with the plus reading switched off reads them — same lines, dates, amounts, sides, balances, marks
//   6. a made-up corpus of "+" statements: never fewer lines right than with the plus reading off, no "+" line on the
//      wrong side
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
  // the statement as the app reads it: readStatement (every reader, the best kept), then checkBalances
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
// the same build with the plus reading switched off: no token is a "+" amount, so the reader is the one of before
const OFF_JS = JS0.replace(/\nconst PLUS_TOKEN = [^\n]*\n/, "\nconst PLUS_TOKEN = /^(?!)/;\n");
const OFF = load(OFF_JS);

/* ---------- made-up statements ---------- */
function rng(seed){ let x = (seed * 2654435761) >>> 0 || 7; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; }
const r2 = v => Math.round(v * 100) / 100;
function indian(v){ let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); w = w.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + t; } return w + "." + d; }
const WHO = ["NIMBUS MADEUP AGENCIES", "ORBIT FAKE HARDWARE", "PEBBLE INVENTED DAIRY", "QUARTZ DUMMY MOTORS", "RIVULET MOCK PRINTS"], HOW = ["UPI", "NEFT", "RTGS", "IMPS", "CLG", "CASH", "POS", "TRF"];
const it = (str, x, y, right) => { const w = str.length * 4.9; return {s: str, x: right ? x - w : x, y, w, h: 8}; };
// o: {n, newest, lay: "sign" (one Amount column: + deposits, - withdrawals) | "plusPlain" (+ deposits, plain withdrawals) | "wd" (Withdrawal and Deposit
//     columns) | "drcr" (Amount and Dr/Cr) | "plain" (one unsigned Amount column), od: an overdraft printed without its sign, head, open (opening printed),
//     stray: share of lines with a "+" figure in the narration, strayRight: that figure set on the right of the page, zero: share of lines with no amount,
//     garble: the balances printed are no running balance (a statement the reader refuses)}
function make(seed, o){
  const R = rng(seed), P = p => R() < p, I = (a, b) => a + Math.floor(R() * (b - a + 1)), pick = a => a[Math.floor(R() * a.length)];
  let bal = o.od ? -r2(50000 + R() * 400000) : r2(20000 + R() * 300000); const open = bal, L = []; let d = I(1, 4), m = I(1, 9);
  for (let i = 0; i < o.n; i++){
    if (P(0.5)){ d += I(1, 3); if (d > 28){ d = I(1, 3); m++; } }
    let a = P(0.2) ? I(1, 300) * 500 : r2(5 + R() * R() * 90000), cr = P(0.45);
    if (!o.od && bal - a < 0) cr = true; if (o.od && bal + a >= 0) cr = false;
    if (o.zero && P(o.zero)) a = 0;
    bal = r2(bal + (cr ? a : -a));
    if (o.garble && i) bal = r2(bal + (P(0.5) ? 1 : -1) * (7 + R() * 5000));
    L.push({date: "2026-" + String(m).padStart(2, "0") + "-" + String(d).padStart(2, "0"), a, cr: a ? cr : false, bal, narr: pick(HOW) + "/" + I(10000, 99999) + "/" + pick(WHO), stray: o.stray && P(o.stray) ? "+" + indian(r2(1 + R() * 9000)) : ""});
  }
  const show = o.newest ? L.slice().reverse() : L, pages = [], per = o.per || 30, balTxt = v => indian(v) + (o.balSign && v < 0 ? " Dr" : "");
  for (let p = 0; p * per < show.length; p++){
    const items = []; let y = 800;
    if (!p){ ["INVENTED BANK OF NOWHERE", "Account No : 000011112222"].concat(o.open ? ["Opening Balance : " + balTxt(open)] : []).forEach(t => { items.push(it(t, 30, y)); y -= 12; }); }
    if (o.head){ items.push(it("Date", 30, y)); items.push(it("Description", 95, y));
      if (o.lay === "wd"){ items.push(it("Withdrawal", 400, y, 1)); items.push(it("Deposit", 480, y, 1)); } else { items.push(it("Amount", 470, y, 1)); if (o.lay === "drcr") items.push(it("Dr/Cr", 478, y)); }
      items.push(it("Balance", 568, y, 1)); y -= 14; }
    show.slice(p * per, p * per + per).forEach(t => { const [yy, mm, dd] = t.date.split("-");
      items.push(it(dd + "-" + mm + "-" + yy, 30, y)); items.push(it(t.narr, 95, y));
      if (t.stray) items.push(it(t.stray, o.strayRight ? 300 : 250, y));
      if (t.a){
        if (o.lay === "wd") items.push(it(indian(t.a), t.cr ? 480 : 400, y, 1));
        else if (o.lay === "drcr"){ items.push(it(indian(t.a), 470, y, 1)); items.push(it(t.cr ? "Cr" : "Dr", 478, y)); }
        else items.push(it((o.lay === "plain" ? "" : t.cr ? "+" : o.lay === "sign" ? "-" : "") + indian(t.a), 470, y, 1));
      }
      items.push(it(balTxt(t.bal), 568, y, 1)); y -= 12; });
    pages.push({items, page: p + 1});
  }
  return {pages, lines: L.filter(t => t.a), open, close: bal};
}
// lines right: by position against the truth, oldest first (checkBalances turns a newest-first statement round)
const sideOf = r => r.credit > 0 ? "c" : "d", amtOf = r => (+r.debit || 0) + (+r.credit || 0);
function grade(T, res){
  if (res.error) return {right: 0, wrongSide: 0, held: 0, n: 0};
  const pool = new Map(); T.forEach(t => { const k = t.date + "|" + Math.round(t.a * 100) + (t.cr ? "c" : "d"); pool.set(k, (pool.get(k) || 0) + 1); });
  let right = 0, wrongSide = 0, held = 0;
  res.rows.forEach(r => { const k = r.date + "|" + Math.round(amtOf(r) * 100) + sideOf(r); if (r.balOk === false) held++; if (pool.get(k) > 0){ pool.set(k, pool.get(k) - 1); if (r.balOk !== false) right++; } else if (r.balOk !== false) wrongSide++; });
  return {right, wrongSide, held, n: res.rows.length};
}
const ser = res => res.error ? "ERR:" + res.error : JSON.stringify([res.rows, res.meta, res.method, res.chk]);

(async () => {
  ok(!NEW.missing.length, "the build has the reader's functions" + (NEW.missing.length ? " (missing: " + NEW.missing.join(", ") + ")" : ""));
  ok(OFF_JS !== JS0, "the plus reading can be switched off for the comparison");

  console.log("1. newest first, deposits with a plus, withdrawals with a minus");
  for (const head of [true, false]){
    const g = make(11, {n: 75, newest: true, lay: "sign", head, open: true}), w = await NEW.read(g.pages), b = await OFF.read(g.pages), gw = grade(g.lines, w), gb = grade(g.lines, b);
    ok(!w.error && w.rows.length === g.lines.length, (head ? "with headings" : "no headings") + ": every line read (" + (w.rows ? w.rows.length : w.error) + " of " + g.lines.length + ")");
    ok(gw.right === g.lines.length && !gw.held && !gw.wrongSide, "each on its side, none held (right " + gw.right + ", held " + gw.held + ", wrong " + gw.wrongSide + ")");
    ok(!w.error && !w.rows.some(r => r.repaired), "no amount worked out from the balances");
    ok(!w.error && w.rows.filter(r => r.credit > 0).every(r => r.dirSure === true), "a line printed with a plus is marked as stated by the file");
    ok(!w.error && Math.abs(w.rows[w.rows.length - 1].balance - g.close) < 0.006 && w.rows[0].date <= w.rows[w.rows.length - 1].date, "oldest first after the check, the last balance the closing");
    ok(gb.right < gw.right, "with the plus reading off (as before): fewer lines right (" + gb.right + " of " + g.lines.length + (b.rows ? ", " + b.rows.length + " lines" : ", " + b.error) + ")");
  }

  {
    // no opening balance printed and the reader of before refuses the statement: its oldest line has no balance before
    // it to check it, so the statement stays refused, exactly as before
    const g = make(11, {n: 75, newest: true, lay: "sign", head: false, open: false}), w = await NEW.read(g.pages), b = await OFF.read(g.pages);
    ok(!!b.error && ser(w) === ser(b), "no opening printed, refused before: refused still (" + (w.error || w.rows.length + " lines") + ")");
  }

  console.log("2. oldest first, deposits with a plus, withdrawals plain");
  {
    const g = make(23, {n: 60, lay: "plusPlain", head: true, open: true}), w = await NEW.read(g.pages), gw = grade(g.lines, w);
    ok(!w.error && w.rows.length === g.lines.length && gw.right === g.lines.length && !gw.held, "every line read on its side, none held (" + (w.rows ? w.rows.length : w.error) + " of " + g.lines.length + ", right " + gw.right + ")");
    ok(!w.error && w.rows[0].credit === g.lines[0].a * (g.lines[0].cr ? 1 : 0) && w.rows[0].debit === g.lines[0].a * (g.lines[0].cr ? 0 : 1), "the first line too");
    const one = "+1,250.00", p = NEW.X.parseByLines([{items: [it("01-04-2026", 30, 700), it("UPI/1/MADEUP", 95, 700), it("5,000.00", 470, 700, 1), it("15,000.00", 568, 700, 1), it("02-04-2026", 30, 688), it("NEFT/2/MADEUP", 95, 688), it(one, 470, 688, 1), it("16,250.00", 568, 688, 1),
      it("03-04-2026", 30, 676), it("NEFT/3/MADEUP", 95, 676), it("+750.00", 470, 676, 1), it("17,000.00", 568, 676, 1)]}]);
    ok(p.rows.length === 3 && p.rows[1].credit === 1250 && p.rows[1].debit === 0 && p.rows[2].credit === 750, "'+1,250.00' is a deposit of 1,250.00");
    // the same three lines newest first: the balances of the lines as printed no longer give the amounts
    const q = NEW.X.parseByLines([{items: [it("03-04-2026", 30, 700), it("NEFT/3/MADEUP", 95, 700), it("+750.00", 470, 700, 1), it("17,000.00", 568, 700, 1), it("02-04-2026", 30, 688), it("NEFT/2/MADEUP", 95, 688), it(one, 470, 688, 1), it("16,250.00", 568, 688, 1),
      it("01-04-2026", 30, 676), it("UPI/1/MADEUP", 95, 676), it("5,000.00", 470, 676, 1), it("15,000.00", 568, 676, 1)]}]);
    ok(q.rows.length === 3 && q.rows[0].credit === 750 && q.rows[1].credit === 1250 && q.rows[1].debit === 0 && q.rows[1].narr === "NEFT/2/MADEUP" && q.rows[1].dirSure === true && !q.rows[1].repaired, "newest first: '+1,250.00' is read as a deposit of 1,250.00, the figure kept out of the narration");
  }

  console.log("3. a plus is a deposit or nothing");
  {
    // an overdraft printed without its sign: the balances run the other way, so a "+" amount would fit only as a withdrawal
    let anyDebit = 0, changed = 0, same = 0;
    for (let seed = 1; seed <= 40; seed++){
      const g = make(300 + seed, {n: 12 + seed % 30, newest: seed % 2 === 0, lay: seed % 3 ? "sign" : "plusPlain", od: true, head: seed % 4 > 1, open: seed % 5 === 0}), w = await NEW.read(g.pages), b = await OFF.read(g.pages);
      if (ser(w) === ser(b)) same++; else { changed++; if (w.rows) anyDebit += w.rows.filter(r => r.dirSure && r.debit > 0).length; }
      if (w.rows) anyDebit += w.rows.filter(r => r.fixedDir && r.dirSure).length;
    }
    // one balance misprinted: the reading with the plus amounts would hold a line, so the statement is read as before
    const g = make(77, {n: 40, newest: true, lay: "sign", head: true, open: true}); { const p0 = g.pages[0].items, bi = p0.findIndex((t, i) => i > 20 && /^\d\d-\d\d-\d{4}$/.test(t.s)), cell = p0.slice(bi).find(t => t.x + t.w > 560); cell.s = "9" + cell.s.slice(1) === cell.s ? "8" + cell.s.slice(1) : "9" + cell.s.slice(1); }
    const w1 = await NEW.read(g.pages), b1 = await OFF.read(g.pages);
    ok(ser(w1) === ser(b1), "a '+' statement with one balance misprinted is read as before, not with a line held (" + (w1.error || w1.rows.length + " lines") + ")");
    // a dated row with a balance and no amount (a brought-forward balance): the reading with the plus amounts would work
    // an amount out for it from the balances, so the statement is read as before
    const g2 = make(78, {n: 40, newest: true, lay: "sign", head: true}); { const pg = g2.pages[g2.pages.length - 1].items, y = Math.min(...pg.map(t => t.y)) - 12; pg.push(it("01-01-2026", 30, y), it("BALANCE B/F", 95, y), it(indian(g2.open), 568, y, 1)); }
    const w2 = await NEW.read(g2.pages), b2 = await OFF.read(g2.pages);
    ok(ser(w2) === ser(b2), "a '+' statement with a dated brought-forward row is read as before, no amount worked out for that row");
    ok(anyDebit === 0, "40 overdrafts printed without a sign: no '+' amount read as a withdrawal or turned round (" + same + " read as before, " + changed + " changed)");
  }

  console.log("4. a plus figure in a narration");
  {
    let diff = 0, n = 0;
    for (let seed = 1; seed <= 120; seed++){
      const lay = ["wd", "drcr", "plain", "wd"][seed % 4];
      const g = make(500 + seed, {n: 5 + seed % 50, newest: seed % 3 === 0, lay, head: seed % 5 > 0, open: seed % 2 === 0, od: seed % 11 === 0, balSign: seed % 22 === 0, stray: 0.3, strayRight: seed % 2 === 0, zero: seed % 4 === 1 ? 0.15 : 0}), w = await NEW.read(g.pages), b = await OFF.read(g.pages);
      n++; if (ser(w) !== ser(b)) diff++;
    }
    ok(diff === 0, n + " statements with '+' figures in narrations (lines with and without an amount): " + (n - diff) + " read exactly as before");
  }

  console.log("5. statements with no plus amount: read exactly as before");
  {
    let diff = 0, n = 0, read = 0; const first = [];
    for (let seed = 1; seed <= 400; seed++){
      const lay = ["wd", "drcr", "plain"][seed % 3];
      const g = make(1000 + seed, {n: seed % 17 === 0 ? 1 : 2 + (seed * 7) % 90, newest: seed % 4 === 0, lay, head: seed % 5 > 1, open: seed % 3 === 0, od: seed % 7 === 0, balSign: seed % 14 === 0, zero: seed % 9 === 0 ? 0.1 : 0, garble: seed % 8 === 3, per: 12 + seed % 30}), w = await NEW.read(g.pages), b = await OFF.read(g.pages);
      n++; if (!b.error) read++; if (ser(w) !== ser(b)){ diff++; if (first.length < 5) first.push(1000 + seed); }
    }
    ok(diff === 0, n + " statements (" + read + " read, " + (n - read) + " refused as unreadable): " + (n - diff) + " identical — lines, dates, amounts, sides, balances, marks, the reader chosen" + (diff ? " (first seeds: " + first.join(", ") + ")" : ""));
    ok(read > n / 2 && n - read >= 20, "the corpus holds statements read (" + read + ") and statements refused (" + (n - read) + ")");
  }

  console.log("6. plus statements: never worse than before");
  {
    let n = 0, better = 0, same = 0, worse = 0, wrong = 0, all = 0, heldNew = 0, refNoOpen = 0, refSame = 0, withOpen = 0, allOpen = 0; const first = [];
    for (let seed = 1; seed <= 200; seed++){
      const o6 = {n: seed % 13 === 0 ? 2 : 3 + (seed * 5) % 80, newest: seed % 2 === 0, lay: seed % 3 ? "sign" : "plusPlain", head: seed % 4 > 0, open: seed % 3 > 0, stray: seed % 5 === 0 ? 0.2 : 0, strayRight: true, per: 15 + seed % 25};
      const g = make(2000 + seed, o6), w = await NEW.read(g.pages), b = await OFF.read(g.pages);
      const gw = grade(g.lines, w), gb = grade(g.lines, b);
      n++; if (gw.right > gb.right) better++; else if (gw.right === gb.right) same++; else { worse++; if (first.length < 5) first.push(2000 + seed); }
      // (a signed column's "-" lines are withdrawals as printed, dirSure too: run_bank_kotak_signed.js; a "+" line never one)
      const wd = new Set(g.lines.filter(t => !t.cr).map(t => t.date + "|" + Math.round(t.a * 100)));
      if (w.rows && ser(w) !== ser(b)) wrong += w.rows.filter(r => r.dirSure && r.debit > 0 && !wd.has(r.date + "|" + Math.round(r.debit * 100))).length;
      if (b.error && !o6.open){ refNoOpen++; if (ser(w) === ser(b)) refSame++; }
      if (o6.open){ withOpen++; if (gw.right === g.lines.length && !gw.held) allOpen++; }
      if (ser(w) !== ser(b) && (gw.held || gw.wrongSide)) heldNew++;
      if (gw.right === g.lines.length && !gw.held) all++;
    }
    ok(worse === 0, n + " statements: more lines right on " + better + ", the same on " + same + ", fewer on " + worse + (worse ? " (first seeds: " + first.join(", ") + ")" : ""));
    ok(wrong === 0, "no '+' amount read as a withdrawal");
    ok(heldNew === 0, "a statement read with its '+' amounts has no line held and none on the wrong side");
    ok(allOpen >= withOpen * 0.95 && withOpen > 100, "with the opening balance printed: every line right and none held on " + allOpen + " of " + withOpen);
    ok(refSame === refNoOpen && refNoOpen > 5, "no opening printed and refused before: refused still, " + refSame + " of " + refNoOpen + " (every line right on " + all + " of all " + n + ")");
  }

  console.log("7. a plus the balance before it does not bear out; all lines with a plus (review of 06-Dec-2026)");
  {
    const stmt = (lines, o) => { o = o || {}; const items = [it("MADEUP BANK OF NOWHERE", 30, 800), it("Account No : 000012345678", 30, 788)]; let y = 760;
      if (o.open) items.push(it("Opening Balance : " + o.open, 30, 776));
      if (o.head){ items.push(it("Date", 30, y), it("Particulars", 95, y), it("Amount", 470, y, 1), it("Balance", 568, y, 1)); y -= 14; }
      (o.newest ? lines.slice().reverse() : lines).forEach(([d, n, a, b]) => { items.push(it(d, 30, y), it(n, 95, y)); if (a) items.push(it(a, 470, y, 1)); items.push(it(b, 568, y, 1)); y -= 12; });
      return [{items, page: 1}]; };
    const rest = [["02-04-2026", "NEFT/100201/ALPHA MADEUP TRADERS", "+1,250.00", "11,250.00"], ["03-04-2026", "UPI/100202/BETA FAKE STORES", "400.00", "10,850.00"], ["04-04-2026", "IMPS/100203/GAMMA INVENTED CO", "+2,000.00", "12,850.00"]];
    const firsts = {"a note line 'REWARD POINTS EARNED +50.00', the balance unchanged": ["01-04-2026", "REWARD POINTS EARNED", "+50.00", "10,000.00"],
      "a dated 'BALANCE B/F +10,000.00 10,000.00'": ["01-04-2026", "BALANCE B/F", "+10,000.00", "10,000.00"], "a deposit '+500.00' with no balance before it": ["01-04-2026", "CASH DEP/ALPHA", "+500.00", "10,000.00"]};
    for (const k of Object.keys(firsts)){ let same = 0, n = 0, dep = 0;
      for (const o of [{}, {newest: true}, {head: true}, {open: "10,000.00"}, {newest: true, open: "10,000.00"}]){ const pg = stmt([firsts[k]].concat(rest), o), w = await NEW.read(pg), b = await OFF.read(pg); n++; if (ser(w) === ser(b)) same++; if (w.rows) dep += w.rows.filter(r => r.date === "2026-04-01").length; }
      ok(same === n && dep === 0, "the oldest line " + k + ": read as before in " + same + " of " + n + " layouts, never made a line"); }
    // the oldest line a deposit the printed opening bears out: read
    { const pg = stmt([["01-04-2026", "CASH DEP/ALPHA", "+500.00", "10,500.00"], ["02-04-2026", "NEFT/1/ALPHA", "+1,250.00", "11,750.00"], ["03-04-2026", "UPI/2/BETA", "400.00", "11,350.00"]], {newest: true, open: "10,000.00"}), w = await NEW.read(pg);
      ok(!w.error && w.rows.length === 3 && w.rows[0].credit === 500 && w.rows[0].dirSure === true && w.rows[1].credit === 1250 && w.rows[2].debit === 400 && !w.chk.bad, "newest first, the oldest line '+500.00' borne out by the opening printed: read as a deposit"); }
    const flips = {"every line a plus, the balance falling": [["01-04-2026", "EMI", "+5,000.00", "95,000.00"], ["02-05-2026", "EMI", "+5,000.00", "90,000.00"], ["02-06-2026", "EMI", "+5,000.00", "85,000.00"]],
      "a card: plus raises what is owed": [["01-04-2026", "POS/ALPHA", "+1,200.00", "1,200.00"], ["03-04-2026", "POS/BETA", "+800.00", "2,000.00"], ["05-04-2026", "PAYMENT RECEIVED", "-1,500.00", "500.00"], ["07-04-2026", "POS/GAMMA", "+300.00", "800.00"]],
      "an overdraft without its sign crossing zero": [["01-04-2026", "TRF", "1,000.00", "1,000.00"], ["02-04-2026", "DEP", "+1,500.00", "500.00"], ["03-04-2026", "DEP", "+700.00", "1,200.00"]],
      "two lines": [["01-04-2026", "DEP", "+300.00", "1,300.00"], ["02-04-2026", "DEP", "+300.00", "1,600.00"]], "one line": [["01-04-2026", "DEP", "+300.00", "1,300.00"]]};
    for (const k of Object.keys(flips)){ let same = 0, n = 0, neg = 0;
      for (const o of [{}, {open: "100,000.00"}, {newest: true}, {newest: true, open: "100,000.00"}]){ const pg = stmt(flips[k], o), w = await NEW.read(pg), b = await OFF.read(pg); n++; if (ser(w) === ser(b)) same++; if (w.rows && ser(w) !== ser(b) && (w.chk.od || w.rows.some(r => r.balance < 0) || w.meta.opening < 0)) neg++; }
      ok(neg === 0, k + ": no balance or opening turned negative, not taken for an overdraft (read as before in " + same + " of " + n + ")"); }
  }

  console.log(fails ? "\n" + fails + " FAILED" : "\nrun_bank_plus_amounts: all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
