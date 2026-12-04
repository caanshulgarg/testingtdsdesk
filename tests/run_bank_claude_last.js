// node tests/run_bank_claude_last.js — Claude as the last reader of a bank statement, by itself (readStatement, src/js/21;
// bankClaudeLast, src/js/96-bank-overlap.js). Stubs only: no real reading service is called. Made-up lines only. The app's
// own functions are read by name from the built one-file site (site-test/index.html), as run_bank_filtered_sheet.js does.
//   1. a PDF no other reader could read: Claude reads it by itself, last, each page paid once it is read; said plainly
//   2. a PDF another reader read: Claude is never asked
//   3. Claude not set up: today's message (bank_unreadable), nothing charged
//   4. (C3, M1, M2) credit: checked before reading without charging; credit running out keeps the pages read (cut,
//      "credit ran out after page N"), is not a failed reading (Try again tries again), never a page paid and not read
//   5. (C4, M3) Claude's lines must add up; the opening of the first page and the closing of the last page are used
//   6. (C1, M1) a page Claude fails on: the pages not read are said (cut); that page is not paid; "With Claude" too
//   7. (C2, M2, M4) one automatic try per file, marked only after a reading that did not read; a cover page first is
//      passed over (page 2 as the gate); an account number alone is not a statement; no upload asks Claude by itself
//      (uploadStatements no longer passes claudeLast: a hand upload shows Read it, review of 04-Dec-2026)
//   8. an Excel/CSV file, or another caller (no claudeLast): Claude is not asked
//   9. a PDF over 60 pages: 60 read and paid, the cut said
// In every case the pages charged are exactly the pages Claude read and FinCom kept.
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const SHARED = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "toDateObj", "fmtDate", "INR"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const NAMES = ["MONTHS", "toIsoDate", "cellText", "bankDate", "bankAmount", "BANK_NAMES", "statementMeta", "checkBalances", "scoreParse", "claudeStatement", "readStatement",
  "bankClaudeOk", "bankClaudeLooks", "BankClaudeTried", "bankClaudeLast", "bankClaudeCovers", "bankChargeWhy", "bankClaudeWords", "bankErr"];
// opening 1,000.00; each line agrees with its balance; 2 lines a page
const GOOD = [{date: "2026-04-02", narration: "NEFT PARTY ONE", withdrawal: 100, deposit: 0, balance: 900},
  {date: "2026-04-05", narration: "UPI PARTY TWO", withdrawal: 0, deposit: 600, balance: 1500},
  {date: "2026-04-09", narration: "CHQ PARTY THREE", withdrawal: 250, deposit: 0, balance: 1250},
  {date: "2026-04-12", narration: "NEFT PARTY FOUR", withdrawal: 0, deposit: 50, balance: 1300},
  {date: "2026-04-15", narration: "NEFT PARTY FIVE", withdrawal: 300, deposit: 0, balance: 1000},
  {date: "2026-04-18", narration: "UPI PARTY SIX", withdrawal: 0, deposit: 200, balance: 1200}];
const page = (rows, k) => rows.slice(k * 2, k * 2 + 2);
function run(o){
  const calls = {claude: 0, charge: [], paid: 0};
  const rowsOf = o.rows || GOOD, n = o.pages || 3;
  const stubs = {
    isPdf: f => /\.pdf$/i.test(f.name), isImage: f => /\.(png|jpe?g)$/i.test(f.name),
    parsePdfStatement: async () => { if (o.pdfReads) return {rows: GOOD.map(r => ({date: r.date, narr: r.narration, debit: r.withdrawal, credit: r.deposit, balance: r.balance})), meta: {opening: 1000}}; throw {code: "bank_no_header"}; },
    pdfTextPages: async () => [{items: []}], parseByLines: () => null, parseByHeadings: () => null, joinOcrWords: x => x,
    parseScannedStatement: async () => [{items: []}], googleAvailable: () => false,
    gridsFromSheet: async () => [[["x"]]], parseSheetStatement: async () => { throw {code: "bank_no_header"}; }, sheetAsPages: g => [{items: []}],
    registersLoad: async () => {}, AiCols: {bank: async () => { throw {code: "bank_no_header"}; }},
    claudeReady: () => o.ready !== false, bankOv: async () => ({}),
    // the firm's account as the app holds it (Plan and credit): a page of Claude at 2.00, the credit left
    Cloud: {on: () => o.balance != null}, S: {account: o.balance != null ? {firm: {balance: o.balance, plan: {includes: {}}}, modules: [{code: "bills", price: 2, billing: "usage", enabled: true}]} : null},
    charge: async function charge(code, qty){ charge.why = ""; calls.charge.push(qty); const okc = o.creditPages == null || calls.paid + qty <= o.creditPages; if (okc) calls.paid += qty; else charge.why = o.why || "low_balance"; return okc; },
    statementImages: async f => { if (n > 60) (f.cut = f.cut || {}).img = [60, n]; return Array.from({length: Math.min(n, 60)}, () => ({})); },
    imgBlob: async () => ({}),
    claudeRead: async () => { const k = calls.claude++; if (o.failAt === k) throw {code: "overloaded"};
      if (o.pageAns) return o.pageAns(k);
      const rs = page(rowsOf, k), last = rs[rs.length - 1];
      return Object.assign({rows: rs}, k === 0 ? {opening: 1000} : {}, o.closingEach && last ? {opening: k ? null : 1000, closing: last.balance} : {}, k === n - 1 && o.closing != null ? {closing: o.closing} : {}); }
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
const paidIs = (calls, k, w) => ok(calls.paid === k, w + ": " + k + " page" + (k === 1 ? "" : "s") + " paid (" + calls.paid + ", asked " + JSON.stringify(calls.charge) + ")");
(async () => {
  console.log("1. a PDF no other reader could read");
  { const {p, e, calls} = await run({});
    ok(p && p.rows.length === 6, "Claude read its 6 lines (" + (p ? p.rows.length : e && e.code) + ")");
    ok(p && p.claudeLast === true && /Claude/.test(p.method), "it is said that Claude read it (" + (p && p.method) + ")");
    paidIs(calls, 3, "3 pages read"); ok(calls.charge.every(q => q === 1), "each page paid on its own, once read");
    ok(p && !p.cut, "nothing left unread"); }
  console.log("2. a PDF another reader read");
  { const {p, calls} = await run({pdfReads: true});
    ok(p && p.rows.length === 6 && !p.claudeLast && calls.claude === 0 && !calls.charge.length, "Claude not asked, nothing charged"); }
  console.log("3. Claude not set up");
  { const {e, calls} = await run({ready: false});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0 && !calls.charge.length, "today's message, nothing charged (" + (e && e.code) + ")"); }
  console.log("4. credit");
  { const {e, x, calls} = await run({balance: 5});
    ok(e && e.code === "no_credit" && calls.claude === 0 && !calls.charge.length, "the credit left (5.00) does not cover 3 pages at 2.00: Claude not asked, nothing charged (" + (e && e.code) + ")");
    ok(e && /3 pages/.test(x.bankErr(e)), "said with the pages needed: " + (e && x.bankErr(e))); }
  { const {p, calls} = await run({balance: 6}); ok(p && p.rows.length === 6, "credit for exactly 3 pages: read"); paidIs(calls, 3, "covered"); }
  { const {p, e, x, calls} = await run({creditPages: 2});
    ok(p && p.rows.length === 4 && p.cut && p.cut[0] === 2 && p.cut[1] === 3 && p.cut[2] === "credit", "credit ran out at page 3: pages 1-2 kept, page 3 marked not read (" + JSON.stringify(p && p.cut) + (e ? e.code : "") + ")");
    paidIs(calls, 2, "pages kept");
    ok(!x.BankClaudeTried.has("h1"), "a credit stop is not a failed reading: Try again may ask Claude again"); }
  { const {e, x, calls} = await run({creditPages: 0});
    ok(e && e.code === "no_credit" && /credit/.test(x.bankErr(e)), "no credit for page 1: the no-credit words (" + (e && x.bankErr(e)) + ")");
    paidIs(calls, 0, "nothing kept"); ok(!x.BankClaudeTried.has("h1"), "and not marked as tried"); }
  console.log("5. (C4, M3) Claude's lines must add up");
  { const {e, calls} = await run({rows: GOOD.map(r => Object.assign({}, r, {balance: null}))});
    ok(e && e.code === "bank_unreadable", "lines without balances: not taken (" + (e && e.code) + ")"); paidIs(calls, 1, "page 1, not a statement's: no more read"); }
  { const {e, calls} = await run({force: "claude", rows: GOOD.map(r => Object.assign({}, r, {balance: null}))});
    ok(e && e.code === "bank_unreadable", "the same with “With Claude”: not taken (" + (e && e.code) + ")"); paidIs(calls, 3, "With Claude reads what is asked"); }
  { const {e} = await run({rows: GOOD.map((r, i) => Object.assign({}, r, {balance: 5000 + i * 7}))});
    ok(e && e.code === "bank_unreadable", "balances that do not chain: not taken (" + (e && e.code) + ")"); }
  { const {e} = await run({closing: 9999});
    ok(e && e.code === "bank_unreadable", "a printed closing that does not agree: not taken (" + (e && e.code) + ")"); }
  { const {p} = await run({closing: 1200}); ok(p && p.rows.length === 6, "a printed closing that agrees: taken"); }
  { const {p, e} = await run({closingEach: true}); ok(p && p.rows.length === 6 && p.meta.closing === 1200 && p.meta.opening === 1000, "a closing on every page (carried forward): the first page's opening, the last page's closing (" + JSON.stringify(p ? p.meta : e) + ")"); }
  { const {p, x} = await run({rows: GOOD.map((r, i) => i === 3 ? Object.assign({}, r, {balance: null}) : r)});
    const chk = p && x.checkBalances(p.rows, p.meta);
    ok(p && p.rows[3].balOk === false && chk.bad === 1, "one line without its balance among good ones: taken, that line held (balOk " + (p && p.rows[3].balOk) + ")");
    p.rows[3].amtOk = {by: "a person"}; x.checkBalances(p.rows, p.meta);
    ok(p.rows[3].balOk === false, "it stays held: no person's mark releases it (no such way on this branch)"); }
  console.log("5b. (F6) the opening of page 1 only");
  { const {p, e, x} = await run({pageAns: k => k === 0 ? {rows: page(GOOD, 0)} : {opening: 1500, rows: page(GOOD, k)}});
    const chk = p && x.checkBalances(p.rows, p.meta);
    ok(p && p.meta.opening === 1000 && p.rows[0].balOk === true && chk.bad === 0, "page 1 prints no opening, page 2 a brought-forward one: not used, the opening worked out from line 1, which is not held (" + JSON.stringify(p ? [p.meta.opening, p.rows[0].balOk] : e) + ")"); }
  console.log("5c. (F5) pages charged and nothing kept: said with the count");
  { const {e, x, calls} = await run({rows: GOOD.map((r, i) => Object.assign({}, r, {balance: 5000 + i * 7}))});
    ok(e && /Claude read 3 pages \(charged\)/.test(x.bankErr(e)) && /do not add up/.test(x.bankErr(e)), "lines that do not add up: " + (e && x.bankErr(e))); paidIs(calls, 3, "the 3 read"); }
  { const {e, x} = await run({force: "claude", rows: GOOD.map((r, i) => Object.assign({}, r, {balance: 5000 + i * 7}))});
    ok(e && /Claude read 3 pages \(charged\)/.test(x.bankErr(e)) && /do not add up/.test(x.bankErr(e)), "the same with \u201cWith Claude\u201d: " + (e && x.bankErr(e))); }
  { const {e, x} = await run({hash: "h5", pageAns: k => ({rows: []})});
    ok(e && /Claude read 2 pages \(charged\): it does not look like a bank statement/.test(x.bankErr(e)), "a cover page, then not a statement: " + (e && x.bankErr(e))); }
  { const {e, x, calls} = await run({failAt: 1, pageAns: k => ({rows: []})});
    ok(e && /Claude read 1 page \(charged\), then could not read page 2/.test(x.bankErr(e)), "a cover page, then Claude fails on page 2: " + (e && x.bankErr(e))); paidIs(calls, 1, "the cover page"); }
  { const {e, x} = await run({force: "claude", failAt: 1, pageAns: k => ({rows: []})});
    ok(e && /Claude read 1 page \(charged\), then could not read page 2/.test(x.bankErr(e)), "the same with \u201cWith Claude\u201d: " + (e && x.bankErr(e))); }
  { const {e, x, calls} = await run({creditPages: 0, why: "module_off"});
    ok(e && e.code === "charge_off" && /switched off for your firm/.test(x.bankErr(e)) && !/credit/.test(x.bankErr(e)), "the module switched off: said so, never \u201ccredit\u201d: " + (e && x.bankErr(e))); paidIs(calls, 0, "nothing"); }
  { const {e, x} = await run({creditPages: 0, why: "read_only"});
    ok(e && /read-only until the monthly fee is paid/.test(x.bankErr(e)) && !/credit/.test(x.bankErr(e)), "read-only: " + (e && x.bankErr(e))); }
  { const {p, calls} = await run({creditPages: 1, why: "firm_off"});
    ok(p && p.cut && p.cut[2] === "off:firm_off", "switched off after page 1: page 1 kept, the reason on the cut (" + JSON.stringify(p && p.cut) + ")"); paidIs(calls, 1, "page 1"); }
  console.log("6. (C1, M1) a page Claude fails on");
  { const {p, e, calls} = await run({failAt: 1});
    ok(p && p.rows.length === 2 && p.cut && p.cut[0] === 1 && p.cut[1] === 3 && p.cut[2] === "claude", "page 1's lines kept, pages 2 to 3 marked not read by Claude (" + JSON.stringify(p && p.cut) + (e ? e.code : "") + ")");
    paidIs(calls, 1, "the page that failed is not paid"); }
  { const {e, calls} = await run({force: "claude", pages: 60, failAt: 0, rows: []});
    ok(e && calls.claude === 1, "With Claude, page 1 of 60 fails: stopped (" + (e && e.code) + ")"); paidIs(calls, 0, "nothing paid"); }
  { const {p, calls} = await run({force: "claude", pages: 60, failAt: 1, rows: Array.from({length: 120}, (_, i) => ({date: "2026-05-01", narration: "L" + i, withdrawal: 0, deposit: 10, balance: 1010 + 10 * i}))});
    ok(p && p.cut && p.cut[0] === 1, "With Claude, page 2 of 60 fails: page 1 kept, the rest said not read"); paidIs(calls, 1, "one page read"); }
  console.log("7. (C2, M2, M4) once per file; a statement first");
  { const {e, x, calls} = await run({tried: ["h1"]});
    ok(e && e.code === "bank_unreadable" && calls.claude === 0 && !calls.charge.length, "Claude read this file before and could not: not asked again, nothing charged");
    ok(e && /Claude already tried this file/.test(x.bankErr(e)), "and said: " + (e && x.bankErr(e))); }
  { const r1 = await run({hash: "h2", pageAns: k => ({rows: []})});
    ok(r1.e && r1.e.code === "bank_unreadable" && r1.calls.claude === 2, "pages 1 and 2 have no lines: stopped after 2 pages (" + r1.calls.claude + ")"); paidIs(r1.calls, 2, "the 2 pages read");
    ok(/does not look like a bank statement/.test(r1.x.bankErr(r1.e)), "said: " + r1.x.bankErr(r1.e));
    ok(r1.x.BankClaudeTried.has("h2"), "a reading that did not read: remembered for this file"); }
  { const r = await run({pageAns: k => k === 0 ? {rows: [], account: "000111222333"} : {opening: k === 1 ? 1000 : null, rows: page(GOOD, k - 1)}, pages: 4});
    ok(r.p && r.p.rows.length === 6, "a cover page first: page 2 is the gate, the statement read (" + (r.p ? r.p.rows.length : r.e && r.e.code) + ")"); paidIs(r.calls, 4, "all 4 pages read"); }
  { const r = await run({pageAns: k => ({account: "000111222333", rows: [{date: "2026-04-02", narration: "Invoice 12", withdrawal: 0, deposit: 500, balance: null}]}), pages: 5});
    ok(r.e && r.e.code === "bank_unreadable" && r.calls.claude === 1, "an invoice printing an account number and an amount, no running balance: not a statement, stopped after its first page (" + r.calls.claude + ")"); paidIs(r.calls, 1, "only that page"); }
  { const src = JS;
    const inbox = (src.match(/await uploadStatements\(\[x\.f\]\)/) || [])[0], byHand = (src.match(/uploadStatements\(files, null, \{byHand: true\}\)/g) || []).length;
    ok(!!inbox && byHand >= 1 && /function uploadStatements\(files, force, opts\)/.test(src) && /\{ask: !!\(opts && opts\.byHand\), hash\}/.test(src) && !/readStatement\([^;]*claudeLast:/.test(src.slice(src.indexOf("function uploadStatements("), src.indexOf("function uploadStatements(") + 20000)),
      "no upload asks Claude by itself (the owner's rule, review of 04-Dec-2026: an upload by hand shows Read it; the inbox's call: " + !!inbox + ", by hand: " + byHand + ")"); }
  console.log("8. an Excel/CSV file, another caller");
  { const {e, calls} = await run({name: "statement.xlsx"}); ok(e && e.code === "bank_unreadable" && calls.claude === 0 && !calls.charge.length, "a sheet: not sent to Claude"); }
  { const {e, calls} = await run({noOpts: true}); ok(e && e.code === "bank_unreadable" && calls.claude === 0, "no claudeLast asked: Claude not asked"); }
  console.log("9. a PDF of 75 pages");
  { const {p, calls} = await run({pages: 75, rows: Array.from({length: 120}, (_, i) => ({date: "2026-05-" + String(1 + (i % 28)).padStart(2, "0"), narration: "L" + i, withdrawal: 0, deposit: 10, balance: 1010 + 10 * i}))});
    paidIs(calls, 60, "60 pages read");
    ok(p && p.cut && p.cut[0] === 60 && p.cut[1] === 75, "the pages left unread are said (" + JSON.stringify(p && p.cut) + ")"); }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exit(fails ? 1 : 0);
})();
