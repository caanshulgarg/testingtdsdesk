// node tests/run_bank_claude_last.js — Claude as the last reader of a bank statement, by itself (readStatement, src/js/21;
// bankClaudeLast, src/js/96-bank-overlap.js). Stubs only: no real reading service is called. Made-up lines only. The app's
// own functions are read by name from the built one-file site (site-test/index.html), as run_bank_filtered_sheet.js does.
//   1. a PDF no other reader could read: Claude reads it by itself, last; page 1 paid first, the rest at once; said plainly
//   2. a PDF another reader read: Claude is never asked
//   3. Claude not set up: today's message (bank_unreadable), nothing charged
//   4. (C3) credit: none for page 1, or none for the rest: Claude stops before reading on, the no-credit words with the pages
//   5. (C4) Claude's lines without balances, or whose chain or printed opening/closing do not agree: not taken (also "With
//      Claude"); a line without its balance among good ones is held (balOk false), never unchecked
//   6. (C1) a page Claude fails on: never a quiet part; the pages not read are said (cut)
//   7. (C2) one automatic try per file: "Try again" does not ask Claude again, and says so; page 1 that is not a
//      statement stops after 1 page; only an upload by hand on the Bank page asks Claude (never the inbox or the assistant)
//   8. an Excel/CSV file, or another caller (no claudeLast): Claude is not asked
//   9. a PDF over 60 pages: 60 read and paid (1 + 59), the cut said
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const SHARED = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "toDateObj", "fmtDate", "INR"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NAMES = ["MONTHS", "toIsoDate", "cellText", "bankDate", "bankAmount", "BANK_NAMES", "statementMeta", "checkBalances", "scoreParse", "claudeStatement", "readStatement",
  "bankClaudeOk", "bankClaudeLooks", "BankClaudeTried", "bankClaudeLast", "bankErr"];
// opening 1,000.00; each line agrees with its balance; 2 lines a page
const GOOD = [{date: "2026-04-02", narration: "NEFT PARTY ONE", withdrawal: 100, deposit: 0, balance: 900},
  {date: "2026-04-05", narration: "UPI PARTY TWO", withdrawal: 0, deposit: 600, balance: 1500},
  {date: "2026-04-09", narration: "CHQ PARTY THREE", withdrawal: 250, deposit: 0, balance: 1250},
  {date: "2026-04-12", narration: "NEFT PARTY FOUR", withdrawal: 0, deposit: 50, balance: 1300},
  {date: "2026-04-15", narration: "NEFT PARTY FIVE", withdrawal: 300, deposit: 0, balance: 1000},
  {date: "2026-04-18", narration: "UPI PARTY SIX", withdrawal: 0, deposit: 200, balance: 1200}];
const page = (rows, k) => rows.slice(k * 2, k * 2 + 2);
function run(o){
  const calls = {claude: 0, charge: [], cut: null};
  const rowsOf = o.rows || GOOD;
  const stubs = {
    isPdf: f => /\.pdf$/i.test(f.name), isImage: f => /\.(png|jpe?g)$/i.test(f.name),
    parsePdfStatement: async () => { if (o.pdfReads) return {rows: GOOD.map(r => ({date: r.date, narr: r.narration, debit: r.withdrawal, credit: r.deposit, balance: r.balance})), meta: {opening: 1000}}; throw {code: "bank_no_header"}; },
    pdfTextPages: async () => [{items: []}], parseByLines: () => null, parseByHeadings: () => null, joinOcrWords: x => x,
    parseScannedStatement: async () => [{items: []}], googleAvailable: () => false,
    gridsFromSheet: async () => [[["x"]]], parseSheetStatement: async () => { throw {code: "bank_no_header"}; }, sheetAsPages: g => [{items: []}],
    registersLoad: async () => {}, AiCols: {bank: async () => { throw {code: "bank_no_header"}; }},
    claudeReady: () => o.ready !== false, bankOv: async () => ({}),
    charge: async (code, qty) => { calls.charge.push(qty); return o.credit === false ? false : o.credit === "first" ? calls.charge.length === 1 : true; },
    statementImages: async f => { const n = o.pages || 3; if (n > 60) (f.cut = f.cut || {}).img = [60, n]; return Array.from({length: Math.min(n, 60)}, () => ({})); },
    imgBlob: async () => ({}),
    claudeRead: async () => { const k = calls.claude++; if (o.failAt === k) throw {code: "overloaded"};
      if (o.notStatement) return {rows: []};
      return Object.assign({rows: page(rowsOf, k)}, k === 0 ? {opening: 1000} : {}, k === (o.pages || 3) - 1 && o.closing != null ? {closing: o.closing} : {}); }
  };
  const all = SHARED.concat(NAMES).filter((n, i, a) => a.indexOf(n) === i), missing = [];
  const parts = all.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length).replace(/\nif \(typeof globalThis[^\n]*/g, "").replace(/\n\/\* @react-lazy[^\n]*/g, ""); });
  const ctx = Object.assign({console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout,
    window: {addEventListener(){}}, globalThis: null, toast(){}, render(){}}, stubs);
  ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + all.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  if (missing.length) console.log("  (not in this build: " + missing.join(", ") + ")");
  Object.assign(ctx, stubs);
  if (o.tried) o.tried.forEach(h => ctx.__x.BankClaudeTried && ctx.__x.BankClaudeTried.set(h, 1));
  const file = {name: o.name || "statement.pdf", size: 1000};
  return ctx.__x.readStatement(file, () => {}, o.force || null, o.noOpts ? undefined : {claudeLast: true, hash: o.hash || "h1"})
    .then(p => ({p, calls, x: ctx.__x, ctx}), e => ({e, calls, x: ctx.__x, ctx}));
}
(async () => {
  console.log("1. a PDF no other reader could read");
  { const {p, e, calls} = await run({});
    ok(p && p.rows.length === 6, "Claude read its 6 lines (" + (p ? p.rows.length : e && e.code) + ")");
    ok(p && p.claudeLast === true && /Claude/.test(p.method), "it is said that Claude read it (" + (p && p.method) + ")");
    ok(JSON.stringify(calls.charge) === "[1,2]" && calls.claude === 3, "page 1 paid first, the other 2 at once before reading them (" + JSON.stringify(calls.charge) + ")");
    ok(p && !p.cut, "nothing left unread"); }
  console.log("2. a PDF another reader read");
  { const {p, calls} = await run({pdfReads: true});
    ok(p && p.rows.length === 6 && !p.claudeLast && calls.claude === 0 && !calls.charge.length, "Claude not asked, nothing charged"); }
  console.log("3. Claude not set up");
  { const {e, calls} = await run({ready: false});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0 && !calls.charge.length, "today's message, nothing charged (" + (e && e.code) + ")"); }
  console.log("4. (C3) credit");
  { const {e, x, calls} = await run({credit: false});
    ok(e && e.code === "no_credit" && calls.claude === 0, "no credit for page 1: Claude not asked, the no-credit words (" + (e && e.code) + ")");
    ok(e && /credit/.test(x.bankErr(e)) && /1 page/.test(x.bankErr(e)), "said with the pages needed: " + (e && x.bankErr(e))); }
  { const {e, x, calls} = await run({credit: "first", pages: 5});
    ok(e && e.code === "no_credit" && calls.claude === 1 && JSON.stringify(calls.charge) === "[1,4]", "page 1 read, no credit for the other 4: stopped before reading them (" + JSON.stringify(calls.charge) + ", " + calls.claude + ")");
    ok(e && /4 pages/.test(x.bankErr(e)), "said: " + (e && x.bankErr(e))); }
  console.log("5. (C4) Claude's lines must add up");
  { const {e} = await run({rows: GOOD.map(r => Object.assign({}, r, {balance: null}))});
    ok(e && e.code === "bank_unreadable", "lines without balances: not taken (" + (e && e.code) + ")"); }
  { const {e} = await run({force: "claude", rows: GOOD.map(r => Object.assign({}, r, {balance: null}))});
    ok(e && e.code === "bank_unreadable", "the same with “With Claude”: not taken (" + (e && e.code) + ")"); }
  { const {e} = await run({rows: GOOD.map((r, i) => Object.assign({}, r, {balance: 5000 + i * 7}))});
    ok(e && e.code === "bank_unreadable", "balances that do not chain: not taken (" + (e && e.code) + ")"); }
  { const {e} = await run({closing: 9999});
    ok(e && e.code === "bank_unreadable", "a printed closing that does not agree: not taken (" + (e && e.code) + ")"); }
  { const {p, x} = await run({closing: 1200}); ok(p && p.rows.length === 6, "a printed closing that agrees: taken"); }
  { const {p, x} = await run({rows: GOOD.map((r, i) => i === 3 ? Object.assign({}, r, {balance: null}) : r)});
    const chk = p && x.checkBalances(p.rows, p.meta);
    ok(p && p.rows[3].balOk === false && chk.bad === 1, "one line without its balance among good ones: taken, that line held (balOk " + (p && p.rows[3].balOk) + ")"); }
  console.log("6. (C1) a page Claude fails on");
  { const {p, e, x} = await run({failAt: 1});
    ok(p && p.rows.length === 2 && p.cut && p.cut[0] === 1 && p.cut[1] === 3, "page 1's lines kept, pages 2 to 3 marked not read (" + JSON.stringify(p && p.cut) + (e ? e.code : "") + ")");
    const w = p && x.BankOverlap ? "" : "";
    ok(p && p.cut[2] === "claude", "the cut says it was Claude that could not read them"); }
  console.log("7. (C2) once per file; a statement first");
  { const {e, x, calls} = await run({tried: ["h1"]});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0 && !calls.charge.length, "Claude tried this file before: not asked again, nothing charged");
    ok(e && /Claude already tried this file/.test(x.bankErr(e)), "and said: " + (e && x.bankErr(e))); }
  { const r1 = await run({hash: "h2", notStatement: true});
    ok(r1.e && r1.e.code === "bank_unreadable" && r1.calls.claude === 1 && JSON.stringify(r1.calls.charge) === "[1]", "page 1 is not a statement: stopped after 1 page paid (" + JSON.stringify(r1.calls.charge) + ")");
    ok(/does not look like a bank statement/.test(r1.x.bankErr(r1.e)), "said: " + r1.x.bankErr(r1.e));
    ok(r1.x.BankClaudeTried.has("h2"), "remembered for this file"); }
  { const src = JS;
    const inbox = (src.match(/await uploadStatements\(\[x\.f\]\)/) || [])[0], byHand = (src.match(/uploadStatements\(files, null, \{byHand: true\}\)/g) || []).length;
    ok(!!inbox && byHand >= 1 && /function uploadStatements\(files, force, opts\)/.test(src) && /claudeLast: !!\(opts && opts\.byHand\)/.test(src), "only an upload by hand on the Bank page asks Claude (the inbox's call does not: " + !!inbox + ", by hand: " + byHand + ")"); }
  console.log("8. an Excel/CSV file, another caller");
  { const {e, calls} = await run({name: "statement.xlsx"}); ok(e && e.code === "bank_unreadable" && calls.claude === 0 && !calls.charge.length, "a sheet: not sent to Claude"); }
  { const {e, calls} = await run({noOpts: true}); ok(e && e.code === "bank_unreadable" && calls.claude === 0, "no claudeLast asked: Claude not asked"); }
  console.log("9. a PDF of 75 pages");
  { const {p, calls} = await run({pages: 75, rows: Array.from({length: 120}, (_, i) => ({date: "2026-05-" + String(1 + (i % 28)).padStart(2, "0"), narration: "L" + i, withdrawal: 0, deposit: 10, balance: 1010 + 10 * i}))});
    ok(p && JSON.stringify(calls.charge) === "[1,59]" && calls.claude === 60, "60 pages read, paid 1 + 59 (" + JSON.stringify(calls.charge) + ")");
    ok(p && p.cut && p.cut[0] === 60 && p.cut[1] === 75, "the pages left unread are said (" + JSON.stringify(p && p.cut) + ")"); }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
