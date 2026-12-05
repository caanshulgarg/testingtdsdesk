// node tests/run_bank_differential.js — the bank statement reader of this build against the base it was made from
// (next-fix-bank-plus, review 4): MADE-UP statements, drawn as positioned text (a text PDF), each read through the app's
// own entry (readStatement: the headings reader and the line reader, the better reading kept) by THIS build and by the
// BASE build, and every line compared with the truth the statement was drawn from (never with either reader).
// Families: Withdrawal | Deposit | Balance (and Deposit first), an Amount with a Dr/Cr column or Dr/Cr joined, "+"
// deposits, withdrawals with a minus, one unsigned amount column; balances with Dr/Cr, with a minus, or WITHOUT ANY SIGN
// (in credit, overdrawn, crossing zero either way); a dated "BALANCE B/F" before the first line; an opening printed or not;
// printed oldest or newest first; headings or not; a statement starting mid-day; one line to 30 lines over pages.
// The rules:
//   1. a line the base read right (not held) is never read wrong, left out or refused by this build;
//   2. no side read wrong in silence: every line right, or held for a person, or (review 6) read exactly as the base read
//      it: where this build's reading cannot prove better, the statement is read as the base read it (BankBase, src/js/97);
//   3. a file the base could read, this build reads;
//   4. (review 6) no line the base read right is held now.
// One kind of statement cannot be read by either: an overdraft whose balances are printed without any sign and that is
// below zero from its first figure, with nothing on the page to say so (no Dr/Cr, no sign, no headings over the amounts,
// no "+"): it reads exactly as the same figures in credit, every side the other way round. Those are counted apart and
// held to rule 1 only where the base read more than its first line right.
// The base: BASE_HTML=<a built site-test/index.html of the base>, else assembled from git (BASE_REV, default
// origin/staging-next's 94e7e49ca) out of the base's own src/js files.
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
  return async pages => {
    box.pdf = JSON.parse(JSON.stringify(pages));
    try {
      const p = await X.readStatement({name: "demo.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)});
      const rows = p.rows.map(r => Object.assign({}, r)); X.checkBalances(rows, Object.assign({}, p.meta));
      return {rows};
    } catch (e){ return {error: String(e && (e.code || e.message) || e)}; }
  };
}
let readNew, readBase, baseNote = "";
try { const s = fs.readFileSync(NEW_HTML, "utf8"), i0 = s.indexOf('<script id="app-main">') + 22; readNew = load(s.slice(i0, s.indexOf("</script>", i0))); }
catch (e){ console.log("  FAIL this build could not be loaded (" + NEW_HTML + "): " + e.message); process.exit(1); }
try { readBase = load(baseJs()); } catch (e){ baseNote = String(e.message || e).split("\n")[0]; }

/* ---------- made-up statements (a generator of its own, not the layouts test's) ---------- */
const rng = seed => { let x = (seed * 2654435761) >>> 0 || 1; return () => { x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return x / 4294967296; }; };
const r2 = v => Math.round(v * 100) / 100;
function inr(v){ let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); let h = w.slice(0, -3); const p = []; while (h.length > 2){ p.unshift(h.slice(-2)); h = h.slice(0, -2); } if (h) p.unshift(h); w = p.join(",") + "," + t; } return w + "." + d; }
const PARTIES = ["DEMO TRADERS", "SAMPLE STEEL", "TEST FOODS", "MADEUP TILES", "PLACEHOLDER AUDIO", "DUMMY SEEDS", "EXAMPLE INKS", "FICTIVE TRAVELS"];
const MODES = ["UPI", "NEFT", "IMPS", "RTGS", "CHQ", "POS", "ACH", "CASH DEP"];
const LAYOUTS = ["wd", "dw", "drcr", "join", "plus", "minus", "plain"];
function make(seed){
  const R = rng(seed), P = a => a[Math.floor(R() * a.length)];
  const o = {layout: LAYOUTS[seed % LAYOUTS.length], newest: R() < 0.5, head: R() < 0.5, balSigned: R() < 0.4, openPrinted: R() < 0.45, bf1: R() < 0.3, n: R() < 0.1 ? 1 : 2 + Math.floor(R() * 29)};
  o.start = P(["credit", "credit", "credit", "overdrawn", "down", "up"]);
  // (review 5: a B/F row without its date, the headings "Withdrawal (Dr)" / "Deposit (Cr)", a balance printed once a day)
  o.bfUndated = R() < 0.4; o.drHead = R() < 0.4; o.daily = R() < 0.2 && !(o.layout === "plain" && o.head);
  // the balance before the first line: in credit, overdrawn, or set to cross zero (down: in credit going below; up: the reverse)
  let bal = o.start === "credit" ? r2(5000 + R() * 400000) : o.start === "overdrawn" ? -r2(5000 + R() * 300000) : o.start === "down" ? r2(1000 + R() * 20000) : -r2(1000 + R() * 20000);
  if (R() < 0.3) bal = r2(bal + 0.37);                    // a statement starting mid-day: the opening any figure
  const open = bal, lines = [], t0 = Date.UTC(2026, 6, 1 + Math.floor(R() * 20));
  const cross = Math.floor(R() * o.n);
  for (let i = 0; i < o.n; i++){
    let amt = r2(50 + R() * 40000), cr = R() < 0.45;
    if (i === cross && o.start === "down"){ cr = false; amt = r2(Math.abs(bal) + 1000 + R() * 30000); }
    if (i === cross && o.start === "up"){ cr = true; amt = r2(Math.abs(bal) + 1000 + R() * 30000); }
    bal = r2(bal + (cr ? amt : -amt));
    lines.push({date: new Date(t0 + Math.floor(i * 0.7) * 864e5).toISOString().slice(0, 10), narr: P(MODES) + "/" + (100000 + seed * 31 + i) + "/" + P(PARTIES), dr: cr ? 0 : amt, cr: cr ? amt : 0, bal});
  }
  lines.forEach((l, i) => { l.show = !o.daily || i === lines.length - 1 || lines[i + 1].date !== l.date; });
  return {o, open, lines, pages: draw(o, open, lines, R)};
}
const D = iso => iso.slice(8, 10) + "-" + iso.slice(5, 7) + "-" + iso.slice(0, 4);
function draw(o, open, lines, R){
  const cw = 4.5, per = 12, L = o.newest ? lines.slice().reverse() : lines, pages = [];
  const T = (s, x, y, right) => ({s, x: right ? x - s.length * cw : x, y, w: s.length * cw, h: 8});
  const balTxt = v => !o.balSigned ? inr(v) : (o.layout === "minus" ? (v < 0 ? "-" : "") + inr(v) : inr(v) + (v < 0 ? " Dr" : " Cr"));
  const X = {date: 24, narr: 88, a: 372, b: 452, bal: 560};
  for (let p = 0; p * per < Math.max(1, L.length); p++){
    const items = []; let y = 790;
    if (!p){ items.push(T("SAMPLE CO-OPERATIVE BANK", 200, y)); y -= 13; items.push(T("Account No : 00" + (4000000 + L.length * 7), 24, y)); y -= 13;
      if (o.openPrinted){ items.push(T("Opening Balance : " + (o.balSigned ? balTxt(open) : inr(open)), 24, y)); y -= 13; } }
    if (o.head){
      y -= 6;
      const W = o.drHead ? "Withdrawal (Dr)" : "Withdrawal", Dp = o.drHead ? "Deposit (Cr)" : "Deposit";
      const H = o.layout === "wd" ? [["Date", X.date], ["Particulars", X.narr], [W, X.a, 1], [Dp, X.b, 1], ["Balance", X.bal, 1]]
        : o.layout === "dw" ? [["Date", X.date], ["Particulars", X.narr], [Dp, X.a, 1], [W, X.b, 1], ["Balance", X.bal, 1]]
        : o.layout === "drcr" ? [["Date", X.date], ["Particulars", X.narr], ["Amount", X.b - 30, 1], ["Dr/Cr", X.b - 10], ["Balance", X.bal, 1]]
        : [["Date", X.date], ["Particulars", X.narr], ["Amount", X.b, 1], ["Balance", X.bal, 1]];
      H.forEach(([s, x, r]) => items.push(T(s, x, y, !!r))); y -= 15;
    }
    if (!p && o.bf1 && !o.newest){ if (!o.bfUndated) items.push(T(D(L[0].date), X.date, y)); items.push(T("BALANCE B/F", X.narr, y)); items.push(T(balTxt(open), X.bal, y, true)); y -= 12; }
    L.slice(p * per, (p + 1) * per).forEach(l => {
      items.push(T(D(l.date), X.date, y)); items.push(T(l.narr, X.narr, y));
      const a = l.dr || l.cr, cr = !!l.cr;
      if (o.layout === "wd" || o.layout === "dw") items.push(T(inr(a), (o.layout === "wd") === cr ? X.b : X.a, y, true));
      else if (o.layout === "drcr"){ items.push(T(inr(a), X.b - 30, y, true)); items.push(T(cr ? "Cr" : "Dr", X.b - 10, y)); }
      else if (o.layout === "join") items.push(T(inr(a) + (cr ? "Cr" : "Dr"), X.b, y, true));
      else if (o.layout === "plus") items.push(T((cr ? "+" : "") + inr(a), X.b, y, true));
      else if (o.layout === "minus") items.push(T((cr ? "" : "-") + inr(a), X.b, y, true));
      else items.push(T(inr(a), X.b, y, true));
      if (l.show) items.push(T(balTxt(l.bal), X.bal, y, true)); y -= 12;
    });
    if (o.bf1 && o.newest && (p + 1) * per >= L.length){ if (!o.bfUndated) items.push(T(D(lines[0].date), X.date, y)); items.push(T("BALANCE B/F", X.narr, y)); items.push(T(balTxt(open), X.bal, y, true)); y -= 12; }
    items.push(T("Page " + (p + 1), 280, 30));
    pages.push({items, page: p + 1});
  }
  return pages;
}

/* ---------- line by line against the truth ---------- */
const held = r => r.balOk === false || !!r.repaired || !!r.gap;
const same = (t, r) => t.date === r.date && Math.abs(t.dr - r.debit) < 0.005 && Math.abs(t.cr - r.credit) < 0.005;
function status(T, res){
  if (res.error) return T.map(() => "refused");
  const R = res.rows, n = T.length, m = R.length, dp = Array.from({length: n + 1}, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = T[i].date === R[j].date ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out = T.map(() => "missing"); let i = 0, j = 0;
  while (i < n && j < m){ if (T[i].date === R[j].date && dp[i][j] === dp[i + 1][j + 1] + 1){ out[i] = held(R[j]) ? "held" : same(T[i], R[j]) ? "right" : "wrong"; i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
  return out;
}
(async () => {
  console.log("made-up statements read by this build and by the base " + (process.env.BASE_HTML ? "(" + process.env.BASE_HTML + ")" : "(" + BASE_REV + ", from git)") + ", through readStatement");
  if (!readBase) console.log("  (the base could not be put together: " + baseNote + "; rules 1 and 3 not checked)");
  const N = +(process.env.N || 240), fams = {}, r1 = [], r2_ = [], r3 = [], r4 = [], apartR1 = []; let apart = 0, lines = 0, tally = {}, btally = {};
  for (let seed = 1; seed <= N; seed++){
    const s = make(seed), o = s.o, T = s.lines;
    // (a "+" page with no deposit, a minus page with no withdrawal, prints no sign at all)
    const evidence = ["drcr", "join"].includes(o.layout) || (o.layout === "plus" && T.some(t => t.cr)) || (o.layout === "minus" && T.some(t => t.dr)) || (["wd", "dw"].includes(o.layout) && o.head) || o.balSigned;
    const first = o.openPrinted || o.bf1 ? s.open : T[0].bal;
    const undecidable = !evidence && first < 0;
    const fam = o.layout + (o.balSigned ? " signed" : " unsigned") + " " + o.start + (o.newest ? " newest" : " oldest") + (o.head ? " headings" : "") + (o.bf1 ? (o.bfUndated ? " bf-undated" : " bf") : "") + (o.openPrinted ? " opening" : "") + (o.drHead && o.head && ["wd", "dw"].includes(o.layout) ? " (Dr)(Cr)" : "") + (o.daily ? " daily" : "");
    fams[fam] = 1; lines += T.length;
    const nw = await readNew(s.pages), sn = status(T, nw), bs = readBase ? await readBase(s.pages) : null, sb = bs ? status(T, bs) : null;
    if (!undecidable){ sn.forEach(x => tally[x] = (tally[x] || 0) + 1); if (sb) sb.forEach(x => btally[x] = (btally[x] || 0) + 1); }
    if (process.env.SHOW && +process.env.SHOW === seed){ console.log(JSON.stringify(o), "open", s.open, "\n T", T.map(t => (t.dr ? "W" + t.dr : "D" + t.cr) + "/" + t.bal).join(" "), "\n N", nw.error || nw.rows.map(r => (r.debit ? "W" + r.debit : "D" + r.credit) + "/" + r.balance + (held(r) ? "H" : "")).join(" "), "\n B", !bs ? "-" : bs.error || bs.rows.map(r => (r.debit ? "W" + r.debit : "D" + r.credit) + "/" + r.balance + (held(r) ? "H" : "")).join(" ")); }
    if (undecidable){ apart++; if (sb && sb.filter(x => x === "right").length > 1 && sb.some((x, i) => x === "right" && /wrong|missing|refused/.test(sn[i]))) apartR1.push(seed + " " + fam); continue; }
    if (sb){ const bad = sb.map((x, i) => x === "right" && /wrong|missing|refused/.test(sn[i]) ? i : -1).filter(i => i >= 0); if (bad.length) r1.push(seed + " " + fam + ": line " + bad[0] + " base right, now " + sn[bad[0]]); }
    const silent = sn.map((x, i) => (x === "wrong" || x === "missing") && !(sb && sb[i] === x) ? i : -1).filter(i => i >= 0);
    if (silent.length) r2_.push(seed + " " + fam + ": line " + silent[0] + " " + sn[silent[0]]);
    if (sb){ const h = sb.map((x, i) => x === "right" && sn[i] === "held" ? i : -1).filter(i => i >= 0); if (h.length) r4.push(seed + " " + fam + ": line " + h[0]); }
    if (bs && !bs.error && nw.error) r3.push(seed + " " + fam + ": " + nw.error);
  }
  let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
  console.log("  " + N + " statements, " + lines + " lines, " + Object.keys(fams).length + " families; this build: " + Object.entries(tally).map(([k, v]) => v + " " + k).join(", ") + "; the base: " + Object.entries(btally).map(([k, v]) => v + " " + k).join(", ") + " (" + apart + " that no reader can tell from credit counted apart)");
  if (readBase){
    ok(!r1.length, "1. no line the base read right is now wrong, left out or refused" + (r1.length ? " — " + r1.length + ": " + r1.slice(0, 3).join("; ") : ""));
    ok(!r3.length, "3. every file the base could read is read" + (r3.length ? " — " + r3.length + ": " + r3.slice(0, 3).join("; ") : ""));
    ok(!r4.length, "4. no line the base read right is held now" + (r4.length ? " — " + r4.length + ": " + r4.slice(0, 3).join("; ") : ""));
    ok(!apartR1.length, "   (counted apart: none where the base read more than its first line right and a line is now wrong" + (apartR1.length ? " — " + apartR1.join("; ") : "") + ")");
  }
  ok(!r2_.length, "2. no side read wrong in silence: every line right, or held, or as the base read it" + (r2_.length ? " — " + r2_.length + ": " + r2_.slice(0, 3).join("; ") : ""));
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.log("  FAIL stopped: " + (e && (e.stack || e.code) || JSON.stringify(e))); process.exit(1); });
