// node tests/run_bank_recovery.js — Read again and a second upload on statements an older reader read wrongly (next-fix-bank-
// plus, review 4). MADE-UP statements only: a "+" deposit statement printed newest first (Date | Transaction Details | Ref |
// Amount | Balance), its stored lines carrying the old reader's mistakes as the reviews found them, then the app's own
// fixBreaks (More > Read this statement again; the banner's Read page again) and BankOverlap.take (an upload).
//   6. a line corrected by Read again keeps its new side (never turned back by the balance check after it), its type and
//      note agree with it, and the first line left out before is put in;
//   7. an overdraft printed without its sign, read in credit before and as an overdraft now: Read page again corrects the
//      lines, never adds them a second time; uploaded again, the lines read the other way round are held aside, never
//      added as unmarked copies;
//   8. a statement starting mid-day, the earlier one ending mid-day, a day's balance back at the same figure: no real line
//      held aside as a repeat of another;
//   9. the first line of a statement with no opening printed: corrected when the page states its side; when nothing does,
//      left as it is and said, never "Every line now fits".
// Runs on the built one-file site (site-test/index.html; TDSDESK_HTML=<another build> to compare).
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s0 = fs.readFileSync(HTML, "utf8"), i0 = s0.indexOf('<script id="app-main">') + 22, JS = "\n" + s0.slice(i0, s0.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "BANK_SHORT", "bankNameOf", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader", "assignColumn", "overlapOf", "NUMERIC_COLS",
  "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "turnedOf", "readsBetter", "parseByHeadings", "joinOcrWords",
  "BankOverlap", "bankSideAnswer", "bankAmbAnswer", "bankAmbWorth", "ambRows", "ambResolve", "has0", "bankSideSet", "bankSideDone", "fixBreaks", "breakRows", "pagesToFix", "readPagesAgain", "bankReconcile", "bankFixApply", "tallyLeft", "stmtStill", "bankInTally", "bankUnlink", "countStates", "bankAmtOkValid", "stmtMissing",
  "stmtRefigure", "IFSC_RE", "decodeNarr", "NARR_STRIP", "bankNewRows", "bankAside", "bankRepOpen", "entries", "bankHidKey", "bankHidden", "BankBase", "sheetAsPages", "doubtWords", "askOf"];
function load(env){
  const box = {pdf: null}, toasts = [];
  const ctx = Object.assign({console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout, Float64Array, Uint8Array, ArrayBuffer,
    window: {addEventListener(){}, pdfjsLib: {}}, globalThis: null, render(){}, toast: m => toasts.push(m), ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
    parseScannedStatement: async () => { throw {code: "ocr_off"}; }, errCopy: c => String(c), __errs: [], saveBank(){}, CO: () => ({name: "Demo Co", bankAccounts: []}), vtypeFor: r => r.debit ? "Payment" : "Receipt",
    FileStore: {}, document: {getElementById: () => null}, bankChargeWhy: () => "", odWords: () => "", cutWords: () => "",
    // (the Bank screen's other names, put on globalThis at the end of its file: not used here)
    bankFileAway(){}, fileStatementFor(){}, bankClaudeOk(){}, bankClaudeLooks(){}, bankClaudeCovers(){}, BankClaudeTried: new Map(), bankClaudeLast(){}, bankClaudeWords(){ return ""; }, bankAmtCheck(){}, bankAskAccount(){},
    claudeStatement(){}, stmtMissingWords(){ return ""; }, bankTallyDiffAck(){},
    openPdfDoc: async () => ({numPages: box.pdf.length, getPage: async n => ({getTextContent: async () => ({items: box.pdf[n - 1].items.map(it => ({str: it.s, transform: [8, 0, 0, 8, it.x, it.y], width: it.w}))})})})}, env || {});
  ctx.globalThis = ctx; vm.createContext(ctx);
  const missing = [], parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  Object.assign(ctx, env || {});
  return {X: ctx.__x, toasts, set: p => { box.pdf = JSON.parse(JSON.stringify(p)); }, missing};
}
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const r2 = x => Math.round(x * 100) / 100;
function inr(v){ let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); let h = w.slice(0, -3); const p = []; while (h.length > 2){ p.unshift(h.slice(-2)); h = h.slice(0, -2); } if (h) p.unshift(h); w = p.join(",") + "," + t; } return w + "." + d; }
const it = (s, x, y, right) => { const w = s.length * 4.9; return {s, x: right ? x - w : x, y, w, h: 8}; };
// truth oldest first: {date, s (signed amount), narr, bal}; drawn newest first, "+" on deposits (plus false: plain), no opening
function ledger(start, list){ let b = start; return list.map(([date, s, narr]) => { b = r2(b + s); return {date, s, narr, bal: b}; }); }
function pagesOf(T, plus){
  const L = T.slice().reverse(), pages = [];
  for (let p = 0; p * 28 < L.length; p++){
    const items = []; let y = 800;
    if (!p) ["DEMO BANK", "Account No : 000000001234"].forEach(m => { items.push(it(m, 30, y)); y -= 12; });
    [["Date", 30], ["Transaction Details", 95], ["Chq/Ref No", 330]].forEach(([h, x]) => items.push(it(h, x, y))); items.push(it("Amount", 470, y, 1)); items.push(it("Balance", 568, y, 1)); y -= 14;
    L.slice(p * 28, p * 28 + 28).forEach((t, k) => { const [yy, mm, dd] = t.date.split("-"); items.push(it(dd + "-" + mm + "-" + yy, 30, y)); items.push(it(t.narr, 95, y)); items.push(it("REF" + (900000 + p * 28 + k), 330, y));
      items.push(it((t.s > 0 && plus !== false ? "+" : "") + inr(t.s), 470, y, 1)); items.push(it(inr(t.bal), 568, y, 1)); y -= 12; });
    items.push(it("Page " + (p + 1), 280, 30)); pages.push({items, page: p + 1});
  }
  return pages;
}
const FILE = {name: "demo.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)};
// a stored line as an older reader left it: decided (Ready with its type and ledger) unless said
const stored = (t, i, o) => Object.assign({id: "s1-" + i, date: t.date, narr: t.narr, debit: t.s < 0 ? -t.s : 0, credit: t.s > 0 ? t.s : 0, balance: t.bal, page: 1, fp: "acc|" + i,
  ledger: "Demo Ledger " + i, userSet: true, state: "ready", vtype: t.s < 0 ? "Payment" : "Receipt", dec: {}}, o || {});
async function readAgain(rows, pages, all, st0){
  const st = Object.assign({id: "s1", acctId: "acc", fileName: "demo.pdf"}, st0 || {}), b = {cid: "c1", rows, stmts: [st]};
  const A = load({B: () => b, curStmt: () => st, S: {files: {"st:s1": FILE}}, BankDB: {get: async () => ({}), set: async () => {}}});
  A.set(pages);
  await A.X.fixBreaks(undefined, all);
  return {rows: b.rows, said: A.toasts.join(" // "), st, A};
}
// (review 6) the reviewer's family of statements read only two ways: one plain Amount column, the balance without a sign
function ambGen(seed){ let z = seed * 7919 + 13; const R = () => { z = (z * 1103515245 + 12345) % 2147483648; return z / 2147483648; };
  let bal = -r2(1000 + Math.floor(R() * 5000000) / 100); const T = [], n = 4 + Math.floor(R() * 14), cross = R() < 0.6;
  for (let i = 0; i < n; i++){ let s = (R() < (cross ? 0.55 : 0.4) ? 1 : -1) * r2(100 + Math.floor(R() * 3000000) / 100); if (bal + s === 0) s += 1; bal = r2(bal + s); T.push({date: "2026-09-" + String(1 + Math.floor(i * 27 / n)).padStart(2, "0"), s, narr: ["NEFT DEMO", "UPI DEMO", "IMPS DEMO", "CHG DEMO"][i % 4] + " " + (300 + i), bal}); }
  return {T, nw: R() < 0.5}; }
const indian = inr;
function ambPages(T, nw){ const L = nw ? T.slice().reverse() : T, items = []; let y = 800;
  ["DEMO BANK", "Account No : 000000005678"].forEach(m => { items.push(it(m, 30, y)); y -= 12; });
  [["Date", 30], ["Transaction Details", 95]].forEach(([h, x]) => items.push(it(h, x, y))); items.push(it("Amount", 470, y, 1)); items.push(it("Balance", 568, y, 1)); y -= 14;
  L.forEach(t => { const [yy, mm, dd] = t.date.split("-"); items.push(it(dd + "/" + mm + "/" + yy, 30, y)); items.push(it(t.narr, 95, y)); items.push(it(indian(t.s), 470, y, 1)); items.push(it(indian(t.bal), 568, y, 1)); y -= 12; });
  return [{items, page: 1}]; }
const sideOk = (r, t) => r && r.date === t.date && Math.abs((r.credit - r.debit) - t.s) < 0.005;

(async () => {
console.log("6. a line corrected by Read again keeps its side; the first line left out is put in");
{
  const T = ledger(2000000, [["2026-08-01", 3672.21, "CASH DEP DEMO 100"], ["2026-08-01", -19926.92, "NEFT DEMO SUPPLIER 101"], ["2026-08-02", -6581.06, "ATM WDL DEMO 102"], ["2026-08-02", -3695.78, "IMPS DEMO PARTY 103"],
    ["2026-08-03", -9034.13, "UPI DEMO SHOP 104"], ["2026-08-04", 14430.69, "UPI DEMO CUSTOMER 105"], ["2026-08-05", -1031.92, "CHG DEMO 106"]]);
  // the old reading: the first line ("+3,672.21") left out; the second read as a deposit and set Ready as a Receipt
  // (a later line held by the old reading's check, as it held some: the banner's Read page again reads its page)
  const rows = [stored(Object.assign({}, T[1], {s: 19926.92}), 0, {vtype: "Receipt"})].concat(T.slice(2).map((t, i) => stored(t, i + 1, i === 2 ? {balOk: false} : {})));
  for (const all of [true, false]){
    const R = await readAgain(JSON.parse(JSON.stringify(rows)), pagesOf(T), all, {opening: 1963818.37});
    const r0 = R.rows.find(r => r.id === "s1-0");
    ok(r0 && r0.debit === 19926.92 && !r0.fixedDir && r0.vtype === "Payment" && r0.amtFix && r0.amtFix.side && r0.state !== "ready", (all ? "Read this statement again" : "Read page again") + ": the deposit read wrongly is a withdrawal, a Payment, back to review (" + (r0 && (r0.debit ? "W" : "D") + (r0.debit || r0.credit) + " " + r0.vtype + " " + r0.state) + ")");
    ok(R.rows.length === T.length && T.every((t, i) => sideOk(R.rows[i], t)), "every line as the statement prints it, the first one put in (" + R.rows.length + " lines)");
    ok(!R.rows.some(r => r.balOk === false), "none held after (" + R.said.slice(0, 90) + ")");
  }
}

console.log("7. an overdraft printed without its sign: corrected, never added twice");
{
  // in credit for two lines, then below zero: printed without "-" or "Dr"; the old reading had the lines below zero as
  // deposits with the balances in credit (turned round to fit) and left out one line
  const T = ledger(15000, [["2026-08-01", -4000, "NEFT DEMO SUPPLIER 1"], ["2026-08-02", 2500, "UPI DEMO CUSTOMER 2"], ["2026-08-03", -20000, "RTGS DEMO PARTY 3"], ["2026-08-04", -1200, "ATM WDL DEMO 4"],
    ["2026-08-05", 700, "CASH DEP DEMO 5"], ["2026-08-06", -3300, "IMPS DEMO PARTY 6"], ["2026-08-07", -450, "CHG DEMO 7"], ["2026-08-08", 900, "UPI DEMO CUSTOMER 8"]]);
  const mirror = T.map(t => t.bal < 0 ? Object.assign({}, t, {s: -t.s, bal: -t.bal}) : t);
  // (the line crossing zero held by the old reading's check)
  const rows = mirror.filter((t, i) => i !== 5).map((t, i) => stored(t, i, i === 2 ? {balOk: false} : t.bal !== T.find(x => x.date === t.date).bal ? {fixedDir: true} : {}));
  for (const all of [false, true]){
    const R = await readAgain(JSON.parse(JSON.stringify(rows)), pagesOf(T), all, {opening: 15000});
    const twice = T.filter(t => R.rows.filter(r => r.date === t.date).length > 1).length;
    ok(R.rows.length === T.length && !twice && T.every((t, i) => sideOk(R.rows[i], t) && Math.abs(R.rows[i].balance - t.bal) < 0.005), (all ? "Read this statement again" : "Read page again") + ": " + R.rows.length + " lines for " + T.length + ", none twice, every side and balance as the statement (" + R.said.slice(0, 80) + ")");
  }
  // the same file uploaded again: the lines read the other way round are held aside (said), never added as copies
  const A = load({B: () => null, BankDB: {get: async k => store[k]}}), store = {};
  A.set(pagesOf(T));
  const q = await A.X.readStatement(FILE), nrows = q.rows.map(r => Object.assign({}, r)), nmeta = Object.assign({}, q.meta); A.X.checkBalances(nrows, nmeta);
  const acc = {id: "acc1", bank: "Demo Bank", acct: "000000001234"}, ctx = {cid: "c1", keys: {}, stmts: []}, chk = {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null};
  const old = rows.map(r => ({date: r.date, narr: r.narr, debit: r.debit, credit: r.credit, balance: r.balance, balOk: true}));
  const a = await A.X.BankOverlap.take({rows: old, meta: {}}, acc, ctx, "s1", "Demo Co", chk, {name: "demo.pdf"}, "h1");
  store["stmt:c1:s1"] = a.rows; Object.assign(ctx.keys, a.nk); ctx.stmts.push(a.st);
  const c = await A.X.BankOverlap.take({rows: nrows, meta: nmeta}, acc, ctx, "s2", "Demo Co", chk, {name: "demo.pdf"}, "h2");
  const copies = c.rows.filter(r => !A.X.bankAside(r) && !r.rep && a.rows.some(e => e.date === r.date && Math.abs(Math.abs(e.balance) - Math.abs(r.balance)) < 0.006));
  ok(!copies.length && c.rows.filter(r => A.X.bankAside(r)).length >= 4, "uploaded again: no unmarked copy, the lines read the other way round held aside (" + c.say.slice(0, 120) + ")");
}

console.log("8. a statement starting mid-day: no real line held aside as a repeat");
{
  const D = "2026-07-15", truth = [{t: "L0", date: "2026-07-14", narr: "NEFT DEMO ONE", debit: 0, credit: 1000, balance: 1000}, {t: "L1", date: D, narr: "UPI DEMO TWO", debit: 0, credit: 100, balance: 1100},
    {t: "L2", date: D, narr: "UPI DEMO THREE", debit: 100, credit: 0, balance: 1000}, {t: "L3", date: D, narr: "UPI DEMO FOUR", debit: 0, credit: 100, balance: 1100}, {t: "L4", date: "2026-07-16", narr: "NEFT DEMO FIVE", debit: 300, credit: 0, balance: 800}];
  const variants = {"L1 read 10.00 and held": r => r.t === "L1" ? {credit: 10, balOk: false} : {}, "L1 turned round": r => r.t === "L1" ? {fixedDir: true, credit: 0, debit: 100} : {},
    "L1 with '+100.00' in its narration": r => r.t === "L1" ? {narr: "UPI DEMO TWO +100.00", credit: 0, debit: 100} : {}};
  for (const [vn, vf] of Object.entries(variants)){
    const store = {}, A = load({B: () => null, BankDB: {get: async k => store[k]}}), acc = {id: "acc1", bank: "Demo Bank", acct: "001234567890"}, ctx = {cid: "c1", keys: {}, stmts: []};
    const e = truth.filter(r => ["L0", "L1", "L2"].includes(r.t)).map(r => Object.assign({}, r, {balOk: true}, vf(r)));
    const a = await A.X.BankOverlap.take({rows: e, meta: {}}, acc, ctx, "s1", "Demo Co", {bad: 1, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: false}, {name: "a.pdf"}, "h1");
    store["stmt:c1:s1"] = a.rows; Object.assign(ctx.keys, a.nk); ctx.stmts.push(a.st);
    const c = await A.X.BankOverlap.take({rows: truth.filter(r => ["L3", "L4"].includes(r.t)).map(r => Object.assign({}, r, {balOk: true})), meta: {}}, acc, ctx, "s2", "Demo Co", {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: true}, {name: "b.pdf"}, "h2");
    const books = a.rows.concat(c.rows).filter(r => !A.X.bankAside(r)), n = t => books.filter(r => r.t === t).length;
    ok(truth.every(r => n(r.t) === 1), vn + ": every line in the books once (" + truth.map(r => r.t + "x" + n(r.t)).join(" ") + ")");
  }
}

console.log("9. the first line of a statement with no opening printed");
{
  // "+" page: the first line's side stated (a plain amount is a withdrawal): corrected, back to review
  const T = ledger(500000, [["2026-09-01", -15883.6, "NEFT DEMO SUPPLIER 1"], ["2026-09-02", 2400, "UPI DEMO CUSTOMER 2"], ["2026-09-03", -700, "ATM WDL DEMO 3"], ["2026-09-04", 1250, "CASH DEP DEMO 4"], ["2026-09-05", -90, "CHG DEMO 5"]]);
  const old = (tl, plus) => tl.map((t, i) => stored(i ? t : Object.assign({}, t, {s: -t.s}), i, i ? {} : {vtype: "Receipt"}));
  const opening = r2(T[0].bal - 15883.6);      // the old reading's opening, from its wrong first line
  let R = await readAgain(old(T), pagesOf(T), true, {opening});
  ok(R.rows[0].debit === 15883.6 && R.rows[0].vtype === "Payment" && R.rows[0].amtFix && R.rows[0].state !== "ready" && !R.rows.some(r => r.balOk === false), "a '+' page: the first line corrected to a withdrawal, back to review (" + R.said.slice(0, 90) + ")");
  // the first line in Tally: never changed, said with the statement's amount
  const inT = old(T); inT[0].state = "sent";
  R = await readAgain(inT, pagesOf(T), true, {opening});
  ok(R.rows[0].credit === 15883.6 && R.rows[0].tallyDiff && R.rows[0].tallyDiff.debit === 15883.6 && /already in Tally/.test(R.said), "in Tally: left as it is, the statement's amount noted on it and said");
  // one amount column without a sign: nothing states the first line's side: left as it is and said
  R = await readAgain(old(T), pagesOf(T, false), true, {opening});
  ok(R.rows[0].credit === 15883.6 && !/Every line now fits/.test(R.said) && /could be either way round/.test(R.said), "no sign anywhere: left as it is, said, never 'Every line now fits' (" + R.said.slice(0, 140) + ")");
}
console.log("10. review 5: a fresh download of a statement read before, one of its lines then read on the other side");
{
  // the earlier reading had the first line as a deposit (silently); the same period downloaded again reads it right:
  // never added beside it unmarked (a withdrawal and a deposit of one line, both in the books)
  const T = ledger(150000, [["2026-08-01", -6085.29, "NEFT DEMO SUPPLIER 100"], ["2026-08-02", 2500, "UPI DEMO CUSTOMER 101"], ["2026-08-03", -700, "ATM WDL DEMO 102"], ["2026-08-04", 1250, "CASH DEP DEMO 103"]]);
  const store = {}, A = load({B: () => null, BankDB: {get: async k => store[k]}}), acc = {id: "acc1", bank: "Demo Bank", acct: "000000001234"}, ctx = {cid: "c1", keys: {}, stmts: []}, chk = {bad: 0, okRows: 0, gaps: 0, fixed: 0, totDr: 0, totCr: 0, summaryOk: null};
  const old = T.map((t, i) => ({date: t.date, narr: t.narr + " OLD", debit: i ? (t.s < 0 ? -t.s : 0) : 0, credit: i ? (t.s > 0 ? t.s : 0) : 6085.29, balance: t.bal, balOk: true}));
  const a = await A.X.BankOverlap.take({rows: old, meta: {}}, acc, ctx, "s1", "Demo Co", chk, {name: "a.pdf"}, "h1");
  store["stmt:c1:s1"] = a.rows; Object.assign(ctx.keys, a.nk); ctx.stmts.push(a.st);
  const nw = T.map(t => ({date: t.date, narr: t.narr, debit: t.s < 0 ? -t.s : 0, credit: t.s > 0 ? t.s : 0, balance: t.bal, balOk: true}));
  const c = await A.X.BankOverlap.take({rows: nw, meta: {}}, acc, ctx, "s2", "Demo Co", chk, {name: "b.pdf"}, "h2");
  const w = c.rows.find(r => r.date === "2026-08-01");
  ok(w && (A.X.bankAside(w) || (w.rep && w.rep.kind === "weak")) && /read on the other side/.test(w.rep.why), "the line read on the other side before is held aside or marked a possible repeat, never added unmarked (" + (w && w.rep ? w.rep.kind + ": " + w.rep.why : "unmarked") + ")");
  // an account crossing zero within a day, balances printed with their sign: two real lines, never one set aside as the
  // other's mirror (uploads ending and starting mid-day)
  const store2 = {}, B2 = load({B: () => null, BankDB: {get: async k => store2[k]}}), ctx2 = {cid: "c1", keys: {}, stmts: []};
  const L = [{t: "L0", date: "2026-07-01", narr: "NEFT DEMO ALPHA 11", debit: 0, credit: 300, balance: -500}, {t: "L1", date: "2026-07-02", narr: "NEFT DEMO BETA 12", debit: 0, credit: 1000, balance: 500},
    {t: "L2", date: "2026-07-02", narr: "UPI DEMO GAMMA 13", debit: 1000, credit: 0, balance: -500}, {t: "L3", date: "2026-07-03", narr: "UPI DEMO DELTA 14", debit: 0, credit: 700, balance: 200}];
  const a2 = await B2.X.BankOverlap.take({rows: L.slice(0, 2).map(r => Object.assign({}, r, {balOk: true})), meta: {}}, acc, ctx2, "s1", "Demo Co", chk, {name: "a.pdf"}, "h1");
  store2["stmt:c1:s1"] = a2.rows; Object.assign(ctx2.keys, a2.nk); ctx2.stmts.push(a2.st);
  const c2 = await B2.X.BankOverlap.take({rows: L.slice(2).map(r => Object.assign({}, r, {balOk: true})), meta: {}}, acc, ctx2, "s2", "Demo Co", chk, {name: "b.pdf"}, "h2");
  const books = a2.rows.concat(c2.rows).filter(r => !B2.X.bankAside(r));
  ok(L.every(l => books.filter(r => r.t === l.t).length === 1) && !c2.rows.some(r => r.rep), "an account crossing zero within a day: every line in the books once, none marked (" + L.map(l => l.t + "x" + books.filter(r => r.t === l.t).length).join(" ") + ")");
}

console.log("11. review 5: Read again puts back a missing line beside its mirror (a day crossing zero, Dr/Cr balances)");
{
  const T = ledger(-800, [["2026-06-01", 300, "NEFT DEMO 1"], ["2026-06-02", 1000, "CASH DEP DEMO 2"], ["2026-06-02", -1000, "UPI DEMO 3"], ["2026-06-03", 700, "IMPS DEMO 4"], ["2026-06-04", -150, "CHG DEMO 5"]]);
  const fm = v => inr(v) + (v < 0 ? " Dr" : " Cr");
  const items = []; let y = 800;
  ["DEMO BANK", "Account No : 000000001234", "Opening Balance : " + fm(-800)].forEach(m => { items.push(it(m, 30, y)); y -= 12; }); y -= 4;
  [["Date", 30], ["Narration", 95]].forEach(([h, x]) => items.push(it(h, x, y))); items.push(it("Withdrawal", 400, y, 1)); items.push(it("Deposit", 480, y, 1)); items.push(it("Balance", 568, y, 1)); y -= 14;
  T.forEach(t => { const [yy, mm, dd] = t.date.split("-"); items.push(it(dd + "/" + mm + "/" + yy, 30, y)); items.push(it(t.narr, 95, y)); items.push(it(inr(t.s), t.s < 0 ? 400 : 480, y, 1)); items.push(it(fm(t.bal), 568, y, 1)); y -= 12; });
  const pages = [{items, page: 1}];
  for (const lose of [1, 2]){
    const A0 = load({}); const rows = T.filter((t, i) => i !== lose).map((t, i) => stored(t, i)); A0.X.checkBalances(rows, {opening: -800});
    for (const all of [true, false]){
      const R = await readAgain(JSON.parse(JSON.stringify(rows)), pages, all, {opening: -800});
      ok(R.rows.length === T.length && T.every((t, i) => sideOk(R.rows[i], t)) && !/read the other way round/.test(R.said), "line " + lose + " lost, " + (all ? "Read this statement again" : "Read page again") + ": put back beside its mirror (" + R.said.slice(0, 80) + ")");
      const kept = R.rows.find(r => r.date === "2026-06-02" && r.id && /^s1-\d+$/.test(r.id));
      ok(kept && kept.ledger && !kept.amtFix && (kept.debit ? -kept.debit : kept.credit) === T[3 - lose].s, "   the stored line of that day keeps its own amount, side and decisions (" + (kept ? kept.ledger + ", " + kept.state : "none") + ")");
    }
  }
}

console.log("12. review 5: an unsigned overdraft read in credit before, a line in Tally: Read this statement again is not refused");
{
  const T = ledger(15000, [["2026-08-01", -4000, "NEFT DEMO SUPPLIER 1"], ["2026-08-02", 2500, "UPI DEMO CUSTOMER 2"], ["2026-08-03", -20000, "RTGS DEMO PARTY 3"], ["2026-08-04", -1200, "ATM WDL DEMO 4"],
    ["2026-08-05", 700, "CASH DEP DEMO 5"], ["2026-08-06", -3300, "IMPS DEMO PARTY 6"], ["2026-08-07", -450, "CHG DEMO 7"], ["2026-08-08", 900, "UPI DEMO CUSTOMER 8"]]);
  const mirror = T.map(t => t.bal < 0 ? Object.assign({}, t, {s: -t.s, bal: -t.bal}) : t);
  // the stored lines as the old reading left them (the lines below zero read the other way round, balances in credit);
  // a line below zero whose amount and side were read right, its balance in credit, is in Tally
  const rows = mirror.map((t, i) => stored(i === 3 ? Object.assign({}, t, {s: T[3].s}) : t, i, i === 3 ? {state: "sent"} : i === 2 ? {balOk: false} : {}));
  const R = await readAgain(JSON.parse(JSON.stringify(rows)), pagesOf(T), true, {opening: 15000});
  const t3 = R.rows.find(r => r.id === "s1-3");
  ok(!/Nothing was changed/.test(R.said) && T.every((t, i) => i === 3 || sideOk(R.rows[i], t)), "Read this statement again corrects the lines (" + R.said.slice(0, 120) + ")");
  ok(t3 && t3.state === "sent" && t3.debit === 1200 && Math.abs(t3.balance - T[3].bal) < 0.005, "the line in Tally keeps its amount and side, its balance put right (" + (t3 ? (t3.debit ? "W" : "D") + (t3.debit || t3.credit) + "/" + t3.balance : "none") + ")");
}

console.log("13. review 5: Read this statement again with the first line right: never refused by the old reading's opening");
{
  const T = ledger(2031654.49, [["2026-08-01", 17320.53, "CASH DEP DEMO 1"], ["2026-08-02", -6581.06, "ATM WDL DEMO 2"], ["2026-08-03", -3695.78, "IMPS DEMO PARTY 3"], ["2026-08-04", 14430.69, "UPI DEMO CUSTOMER 4"], ["2026-08-05", -1031.92, "CHG DEMO 5"]]);
  // the stored first line right and in Tally; the third read as a deposit; the old reading's opening worked out from a
  // wrong reading of the first line
  const rows = T.map((t, i) => stored(i === 2 ? Object.assign({}, t, {s: -t.s}) : t, i, i === 0 ? {state: "sent"} : {}));
  const R = await readAgain(JSON.parse(JSON.stringify(rows)), pagesOf(T), true, {opening: r2(T[0].bal + 17320.53)});
  ok(!/Nothing was changed/.test(R.said) && T.every((t, i) => sideOk(R.rows[i], t)), "Read this statement again corrects the third line (" + R.said.slice(0, 110) + ")");
}
console.log("14. review 6: the overdrawn-at-the-start answer; lines that could be either way said; a part that did not load");
{
  // made-up: one plain Amount column, the balance printed without a sign, no opening, overdrawn at the start, crossing zero
  // (the reviewer's family): every line asked once ("Was the account overdrawn at the start?"), answered truly. A line is set
  // only where one way from the start fits every balance; never the wrong side in silence (the first line's guessed side
  // gave every line the wrong side)
  for (const seed of [5, 16]){
    const {T, nw} = ambGen(seed), pages = ambPages(T, nw);
    let b = null, st = null; const A = load({B: () => b, curStmt: () => st, whoAmI: () => "demo"}); A.set(pages);
    const p = await A.X.readStatement(FILE), rows = p.rows.map((r, i) => Object.assign({}, r, {id: "s-" + i, state: "attention"})); A.X.checkBalances(rows, Object.assign({}, p.meta));
    b = {cid: "c1", rows}; st = {id: "s", opening: p.meta.opening, closing: p.meta.closing}; A.X.stmtRefigure(st, rows);
    const asked = rows.filter(r => r.ambAsk && r.sideAsk && r.unsure).length;
    // (review 7: here no answer alone sets the lines, so the question is not put: the lines are asked straight away)
    const snap = JSON.stringify([b.rows, st]), worth = !!(A.X.bankAmbWorth && A.X.bankAmbWorth(b, st)), same = JSON.stringify([b.rows, st]) === snap;
    ok(A.X.bankAmbWorth && !worth && same, "seed " + seed + ": 'overdrawn at the start?' would set no line by itself: not asked (" + (A.X.bankAmbWorth ? worth : "no check") + "), nothing changed by the check");
    A.X.bankAmbAnswer(true);
    const tOf = r => T.find(t => t.date === r.date && Math.abs(Math.abs(t.bal) - Math.abs(r.balance)) < 0.006 && Math.abs(Math.abs(t.s) - (r.debit || r.credit)) < 0.006);
    const wrongOf = () => b.rows.filter(r => { const t = tOf(r); return r.balOk !== false && (!t || r2(r.credit - r.debit) !== t.s); }), w1 = wrongOf().length, said1 = A.toasts.slice(-1)[0];
    // then the first line still asked answered truly, until none is: the rest set from the answers once only one way fits
    let answers = 0;
    for (let k = 0; k < asked; k++){
      const L = rows.length > 1 && rows[0].date > rows[rows.length - 1].date ? b.rows.slice().reverse() : b.rows, f = L.find(r => r.sideAsk && r.unsure); if (!f) break;
      const t = T.find(x => x.date === f.date && Math.abs(Math.abs(x.s) - (f.debit || f.credit)) < 0.006); A.X.bankSideAnswer(f.id, t.s < 0 ? "dr" : "cr"); answers++;
    }
    const w2 = wrongOf().length, still = b.rows.filter(r => r.balOk === false).length;
    ok(asked > 2 && !w1 && !w2 && still === 0 && answers <= 2, "seed " + seed + ": " + asked + " lines asked whether overdrawn at the start, answered 'Yes', then " + answers + " lines answered: every line set right, none held, none wrong in silence (" + w1 + "/" + w2 + " wrong, " + still + " held; " + said1 + " // " + A.toasts.slice(-1)[0] + ")");
  }
  // the same family read by the earlier reader (its sides as guessed, none held), then Read this statement again: the lines
  // the statement does not show the side of are named, never "nothing new was found" beside them
  { const {T, nw} = ambGen(1), pages = ambPages(T, nw), L0 = load(); L0.set(pages);
    const q = await L0.X.BankBase.read({pages: JSON.parse(JSON.stringify(pages))}), rows = q.rows.map(r => Object.assign({}, r)); L0.X.BankBase.checkBalances(rows, Object.assign({}, q.meta));
    const R = await readAgain(rows.map((r, i) => Object.assign(r, {id: "s1-" + i, fp: "acc|" + i, ledger: "Demo Ledger", userSet: true, state: "ready", vtype: r.debit ? "Payment" : "Receipt"})), pages, true, {opening: q.meta.opening, closing: q.meta.closing});
    ok(/could be either way round/.test(R.said) && /\d{2}-[A-Z][a-z]{2}-\d{4}/.test(R.said) && !/nothing new was found/.test(R.said), "read again, lines whose side the statement does not show: named with their dates, never 'nothing new was found' (" + R.said.slice(0, 160) + ")"); }
  // the Bank screen's own file did not load (the connection dropped): said in plain words, never the file's address
  { const toasts = [], L = load({window: {addEventListener(){}}, loadBankOverlap: async () => { throw new Error("Failed to fetch dynamically imported module: http://localhost:1/assets/bankOverlap-x.js"); }});
    const names = ["bankOv", "bankErr", "bankGuardsReady"], decl2 = n => { const k = decl.findIndex(d => d.name === n); return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); };
    const c2 = {window: {addEventListener(){}}, toast: m => toasts.push(m), bankClaudeWords: () => "", loadBankOverlap: async () => { throw new Error("Failed to fetch dynamically imported module: http://localhost:1/assets/bankOverlap-x.js"); },
      Date: Object.assign(function(){}, {now: (() => { let t = 0; return () => (t += 15000); })()}), setTimeout, Promise, Error, String, Object, JSON, Array};
    c2.globalThis = c2; vm.createContext(c2); vm.runInContext(names.map(decl2).join("\n") + "\n;globalThis.__y = {" + names.join(",") + "};", c2);
    let e1 = null; try { await c2.__y.bankOv(); } catch (e){ e1 = e; }
    ok(e1 && e1.code === "bank_load" && /did not load/.test(e1.message) && !/http|\.js|import/.test(e1.message), "the Bank screen's file did not load: said plainly, no address (" + (e1 && e1.message) + ")");
    // the bank lines' checks never arrived: after the wait, the statement is not opened, and that is said
    const r = await c2.__y.bankGuardsReady();
    ok(r === false && toasts.length === 1 && /did not load/.test(toasts[0]), "the bank lines' checks never arrived: not opened, said (" + r + ", " + toasts[0] + ")"); }
}
console.log("15. review 7: a line whose side the page states is never said to be 'either way round' after Read again");
{
  // made-up (tests/fixtures/bank_recovery_r7.json): withdrawals printed with a minus, a plain amount a deposit, newest first,
  // the opening and a B/F row printed without their sign (overdrawn): uploaded (the app's own reading, its guard), each line
  // decided, then More > Read this statement again
  const {pages, truth: T} = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "bank_recovery_r7.json"), "utf8")).minusPage;
  const U = load(); U.set(pages);
  const p = await U.X.readStatement(FILE), rows = p.rows.map(r => Object.assign({}, r)); U.X.checkBalances(rows, Object.assign({}, p.meta));
  const first = rows.find(r => r.date === T[0].date && Math.abs((r.debit || r.credit) - Math.abs(T[0].s)) < 0.006);
  const R = await readAgain(rows.map((r, i) => Object.assign(r, {id: "s1-" + i, fp: "acc|" + i, ledger: "Demo Ledger", userSet: true, state: "ready", vtype: r.debit ? "Payment" : "Receipt"})), pages, true, {opening: p.meta.opening, closing: p.meta.closing});
  ok(first && first.credit === Math.abs(T[0].s) && first.balOk !== false && !/either way round/.test(R.said), "the first line (a plain amount on a minus page, a deposit), read right and not held: Read again never says it could be either way round (" + (first ? (first.debit ? "W" : "D") + (first.debit || first.credit) : "missing") + "; " + R.said.slice(0, 200) + ")");
}
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
})().catch(e => { console.log("  FAIL stopped: " + (e && (e.stack || e.code) || JSON.stringify(e))); process.exit(1); });
