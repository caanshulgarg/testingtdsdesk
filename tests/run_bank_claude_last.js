// node tests/run_bank_claude_last.js — Claude as the last reader of a bank statement, by itself (readStatement, src/js/21).
// Stubs only: no real reading service is called. Made-up lines only. The app's own functions are read by name from the
// built one-file site (site-test/index.html), as tests/run_bank_filtered_sheet.js does.
//   1. a PDF no other reader could read: Claude reads it by itself, last; charged per page; said in plain words
//   2. a PDF another reader read: Claude is never asked
//   3. Claude not set up: today's message (bank_unreadable), nothing charged
//   4. no credit: today's message, Claude not asked
//   5. Claude's lines that do not fit the running balance: not taken (the same check as every reader)
//   6. an Excel/CSV file: not sent to Claude (its columns are read by FinCom's AI already)
//   7. another caller (no claudeLast asked, e.g. a vendor's ledger): Claude is not asked
//   8. a PDF over 60 pages: only 60 are read and charged, and the cut is said
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const SHARED = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "toDateObj", "fmtDate", "INR"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NAMES = ["MONTHS", "toIsoDate", "cellText", "bankDate", "BANK_NAMES", "statementMeta", "checkBalances", "scoreParse", "claudeStatement", "readStatement"];
// opening 1,000.00; each line agrees with its balance
const GOOD = [{date: "2026-04-02", narration: "NEFT PARTY ONE", withdrawal: 100, deposit: 0, balance: 900},
  {date: "2026-04-05", narration: "UPI PARTY TWO", withdrawal: 0, deposit: 600, balance: 1500},
  {date: "2026-04-09", narration: "CHQ PARTY THREE", withdrawal: 250, deposit: 0, balance: 1250},
  {date: "2026-04-12", narration: "NEFT PARTY FOUR", withdrawal: 0, deposit: 50, balance: 1300}];
const BAD = GOOD.map((r, i) => Object.assign({}, r, {balance: 7777 + i * 13}));
function run(o){
  const calls = {claude: 0, charge: 0};
  const stubs = {
    isPdf: f => /\.pdf$/i.test(f.name), isImage: f => /\.(png|jpe?g)$/i.test(f.name),
    parsePdfStatement: async () => { if (o.pdfReads) return {rows: GOOD.map(r => ({date: r.date, narr: r.narration, debit: r.withdrawal, credit: r.deposit, balance: r.balance})), meta: {opening: 1000}}; throw {code: "bank_no_header"}; },
    pdfTextPages: async () => [{items: []}], parseByLines: () => null, parseByHeadings: () => null, joinOcrWords: x => x,
    parseScannedStatement: async () => [{items: []}], googleAvailable: () => false,
    gridsFromSheet: async () => [[["x"]]], parseSheetStatement: async () => { throw {code: "bank_no_header"}; }, sheetAsPages: g => [{items: []}],
    registersLoad: async () => {}, AiCols: {bank: async () => { throw {code: "bank_no_header"}; }}, bankErr: e => (e && e.code) || "",
    claudeReady: () => o.ready !== false,
    charge: async () => { calls.charge++; return o.credit !== false; },
    statementImages: async f => { const n = o.pages || 1; if (n > 60) (f.cut = f.cut || {}).img = [60, n]; return Array.from({length: Math.min(n, 60)}, () => ({})); },
    imgBlob: async () => ({}),
    claudeRead: async () => { calls.claude++; return {opening: calls.claude === 1 ? 1000 : null, rows: calls.claude === 1 ? (o.bad ? BAD : GOOD) : []}; }
  };
  const all = SHARED.concat(NAMES).filter((n, i, a) => a.indexOf(n) === i), missing = [];
  const parts = all.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
  const ctx = Object.assign({console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout,
    window: {addEventListener(){}}, globalThis: null, toast(){}, render(){}}, stubs);
  ctx.globalThis = ctx; vm.createContext(ctx);
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + all.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  if (missing.length) console.log("  (not in this build: " + missing.join(", ") + ")");
  Object.assign(ctx, stubs);
  const file = {name: o.name || "statement.pdf", size: 1000};
  return ctx.__x.readStatement(file, () => {}, o.force || null, o.noOpts ? undefined : {claudeLast: true}).then(p => ({p, calls}), e => ({e, calls}));
}
(async () => {
  console.log("1. a PDF no other reader could read");
  { const {p, e, calls} = await run({});
    ok(p && p.rows.length === 4, "Claude read its 4 lines (" + (p ? p.rows.length : e && e.code) + ")");
    ok(p && p.claudeLast === true && /Claude/.test(p.method), "it is said that Claude read it (" + (p && p.method) + ")");
    ok(calls.charge === 1 && calls.claude === 1, "one page, charged once (" + calls.charge + ")");
    ok(p && p.diag.tried[p.diag.tried.length - 1].method.indexOf("Claude") === 0, "Claude was the last reader tried"); }
  console.log("2. a PDF another reader read");
  { const {p, calls} = await run({pdfReads: true});
    ok(p && p.rows.length === 4 && !p.claudeLast && calls.claude === 0 && calls.charge === 0, "Claude not asked, nothing charged"); }
  console.log("3. Claude not set up");
  { const {e, calls} = await run({ready: false});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0 && calls.charge === 0, "today's message, nothing charged (" + (e && e.code) + ")"); }
  console.log("4. no credit");
  { const {e, calls} = await run({credit: false});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0, "today's message, Claude not asked (" + (e && e.code) + ")"); }
  console.log("5. Claude's lines that do not fit the running balance");
  { const {e, calls} = await run({bad: true});
    ok(calls.claude === 1 && e && e.code === "bank_unreadable", "not taken: the same balance check as every reader (" + (e && e.code) + ")"); }
  console.log("6. an Excel/CSV file");
  { const {e, calls} = await run({name: "statement.xlsx"});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0 && calls.charge === 0, "not sent to Claude"); }
  console.log("7. another caller, no claudeLast asked");
  { const {e, calls} = await run({noOpts: true});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0, "Claude not asked"); }
  console.log("8. a PDF of 75 pages");
  { const {p, calls} = await run({pages: 75});
    ok(p && calls.charge === 60 && calls.claude === 60, "60 pages read and charged (" + calls.charge + ")");
    ok(p && p.cut && p.cut[0] === 60 && p.cut[1] === 75, "the pages left unread are said (" + JSON.stringify(p && p.cut) + ")"); }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
