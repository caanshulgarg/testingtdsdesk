// node tests/run_bank_filtered_sheet.js — an Excel or CSV statement with some of the bank's lines left out (a copy the
// user filtered, e.g. only one card's lines) is read, and its lines can be posted. Made-up lines only (no client data):
// the app's own functions, read by name from the built one-file site (site-test/index.html), as
// tests/run_bank_audit_fixes.js does.
//   1. a sheet with headings, whose own Withdrawal and Deposit columns state each line's direction, with lines left out:
//      the file is taken (scoreParse above 0); no line is "misread" (balOk false); the places are counted (gaps)
//   2. the same sheet complete: every line agrees, no gap
//   3. a line not read from a sheet's cell (a PDF's words) that does not fit its balance is still held as misread
//   4. a sheet whose one Amount column states no direction: a line that does not fit is still held
//   5. a statement of an overdraft printed without Dr, complete, is still read as an overdraft
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const SHARED = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "toDateObj", "fmtDate", "INR"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
function load(names, stubs){
  const all = SHARED.concat(names).filter((n, i, a) => a.indexOf(n) === i), missing = [];
  const parts = all.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
  const ctx = Object.assign({console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout,
    window: {addEventListener(){}}, globalThis: null, toast(){}, render(){}}, stubs || {});
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + all.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  if (missing.length) console.log("  (not in this build: " + missing.join(", ") + ")");
  Object.assign(ctx, stubs || {});
  return {ctx, x: ctx.__x};
}
const NAMES = ["MONTHS", "toIsoDate", "cellText", "bankAmount", "bankDate", "BANK_HDR", "classifyHeader", "findHeader", "BANK_NAMES", "BANK_SHORT", "bankNameOf", "statementMeta", "rowsFromCells", "parseSheetStatement", "checkBalances", "scoreParse"];
const HEAD = [["NORTH TEST BANK Ltd."], ["Account No :000111222333"], ["Statement From : 01/04/26 To : 30/06/26"], [],
  ["Date", "Narration", "Chq./Ref.No.", "Value Dt", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance"]];
// a full statement: opening 1,000.00
const FULL = [
  ["02/04/26", "CARD 1111 SHOP ONE", "R1", "02/04/26", 100, "", 900],
  ["03/04/26", "NEFT PARTY A", "R2", "03/04/26", "", 500, 1400],
  ["05/04/26", "CARD 1111 SHOP TWO", "R3", "05/04/26", 250.5, "", 1149.5],
  ["09/04/26", "UPI PARTY B", "R4", "09/04/26", 49.5, "", 1100],
  ["11/04/26", "CARD 1111 REFUND", "R5", "11/04/26", "", 20, 1120],
  ["15/04/26", "NEFT PARTY C", "R6", "15/04/26", "", 880, 2000],
  ["20/04/26", "CARD 1111 SHOP THREE", "R7", "20/04/26", 300, "", 1700]];
const sheet = async rows => { const {x} = load(NAMES, {gridsFromSheet: async () => [HEAD.concat(rows)]}); return {x, p: await x.parseSheetStatement({name: "t.xls"})}; };

(async () => {
  console.log("1. a sheet with some of the bank's lines left out (only the card's lines kept)");
  {
    const {x, p} = await sheet(FULL.filter(r => /CARD/.test(r[1])));
    ok(p.rows.length === 4, "the 4 lines kept are read (" + p.rows.length + ")");
    ok(x.scoreParse(p) > 0, "the file is taken: its score is above 0 (" + x.scoreParse(p) + ")");
    const chk = x.checkBalances(p.rows, p.meta);
    ok(chk.bad === 0 && !p.rows.some(r => r.balOk === false), "no line is held as misread (bad " + chk.bad + ")");
    ok(chk.gaps === 3 && p.rows.filter(r => r.gap).length === 3, "the 3 places where lines are left out are counted (" + chk.gaps + ")");
    ok(p.rows[0].debit === 100 && p.rows[2].credit === 20 && p.rows[3].debit === 300, "each line keeps the side its column states");
  }
  console.log("2. the same sheet, complete");
  {
    const {x, p} = await sheet(FULL);
    const chk = x.checkBalances(p.rows, p.meta);
    ok(p.rows.length === 7 && chk.bad === 0 && !chk.gaps && p.rows.every(r => r.balOk === true && !r.gap), "every line agrees with its balance; no gap (" + JSON.stringify({bad: chk.bad, gaps: chk.gaps}) + ")");
    ok(x.scoreParse(p) === 7, "scored by its lines (" + x.scoreParse(p) + ")");
  }
  console.log("3. a line not read from a sheet's cell");
  {
    const {x} = load(NAMES);
    const rows = [{date: "2026-04-02", narr: "A", debit: 100, credit: 0, balance: 900, dirSure: true}, {date: "2026-04-03", narr: "B", debit: 0, credit: 500, balance: 1450, dirSure: true}, {date: "2026-04-04", narr: "C", debit: 50, credit: 0, balance: 1400, dirSure: true}];
    const chk = x.checkBalances(rows, {opening: 1000});
    ok(chk.bad === 1 && rows[1].balOk === false && !chk.gaps, "a PDF's line that does not fit its balance is still held as misread (" + JSON.stringify({bad: chk.bad, gaps: chk.gaps}) + ")");
    ok(x.scoreParse({rows: rows.map(r => Object.assign({}, r)).slice(0, 2), meta: {opening: 1000}}) <= 0, "and a reading that is mostly such lines is still not taken");
  }
  console.log("4. a sheet whose one Amount column states no direction");
  {
    const {x} = load(NAMES);
    const rows = [{date: "2026-04-02", narr: "A", debit: 0, credit: 100, balance: 1100, dirSure: false, cell: true}, {date: "2026-04-03", narr: "B", debit: 0, credit: 500, balance: 1700, dirSure: false, cell: true}];
    const chk = x.checkBalances(rows, {opening: 1000});
    ok(chk.bad === 1 && rows[1].balOk === false && !rows[1].gap, "a line whose direction the file does not state is still held (" + JSON.stringify({bad: chk.bad, gaps: chk.gaps}) + ")");
  }
  console.log("5. an overdraft printed without Dr, complete");
  {
    const od = [["02/04/26", "PAID X", "R1", "02/04/26", 100, "", 1100], ["03/04/26", "RECD Y", "R2", "03/04/26", "", 400, 700], ["05/04/26", "PAID Z", "R3", "05/04/26", 50, "", 750]];
    const {x, p} = await sheet(od);
    const chk = x.checkBalances(p.rows, p.meta);
    ok(chk.od === true && chk.bad === 0 && !chk.gaps && p.rows[0].balance === -1100, "read as an overdraft, every line agreeing, no gap (" + JSON.stringify({od: chk.od, bad: chk.bad, gaps: chk.gaps}) + ")");
  }
  console.log("6. the statement's summary under the lines is not a transaction");
  {
    const SUM = [[], ["STATEMENT SUMMARY :-"], ["Opening Balance", "", "", "", "Debits", "Credits", "Closing Bal"], [38737.7, "", "", "", 700, 1400, 1700], [], ["", "", "", "", "Dr Count", "Cr Count"], ["", "", "", "", 4, 3]];
    const {x, p} = await sheet(FULL.concat(SUM));
    const chk = x.checkBalances(p.rows, p.meta);
    ok(p.rows.length === 7 && !p.rows.unread && chk.bad === 0 && !chk.gaps, "7 lines, none from the summary (" + p.rows.length + ", " + JSON.stringify({bad: chk.bad, gaps: chk.gaps}) + ")");
    ok(p.rows.every(r => r.date >= "2026-04-02" && r.date <= "2026-04-20"), "no line dated from the opening balance");
    const {p: q} = await sheet(FULL.concat([["21/04/26", "TOTAL", "", "", 700, 1400, 1700]]));
    ok(q.rows.length === 7 && q.rows.unread === 1, "a dated row with money on both sides is left out and said (" + q.rows.length + ", " + q.rows.unread + ")");
  }
  console.log("7. review: what is still held in a sheet");
  {
    const grid = (head, rows) => load(NAMES, {gridsFromSheet: async () => [[["NORTH TEST BANK"], head].concat(rows)]});
    const run = async (head, rows) => { const {x} = grid(head, rows); const p = await x.parseSheetStatement({name: "t.xls"}); return {x, p, chk: x.checkBalances(p.rows, p.meta), score: x.scoreParse({rows: p.rows.map(r => Object.assign({}, r)), meta: Object.assign({}, p.meta)})}; };
    let o = await run(["Date", "Description", "Type", "Amount", "Balance"], [["01/04/26", "CASH DEPOSIT", "CASH", 1000, 10000], ["02/04/26", "CHQ 123 TO VENDOR", "CHQ", 5000, 5000], ["03/04/26", "CASH DEPOSIT", "CASH", 200, 5200], ["04/04/26", "CHQ 124 TO VENDOR", "CHQ", 100, 5100]]);
    ok(o.chk.bad >= 1 && !o.chk.gaps && o.score <= 0, "a Type column naming the instrument: lines that do not fit are held, the file not taken (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps, score: o.score}) + ")");
    o = await run(["Date", "Narration", "Amount", "Balance", "Dr/Cr"], [["01/04/26", "RECEIVED", 1000, 11000, "Cr"], ["02/04/26", "PAYMENT TO VENDOR", 400, 10600, "Cr"], ["03/04/26", "RECEIVED B", 500, 11100, "Cr"], ["04/04/26", "PAYMENT TO VENDOR B", 600, 10500, "Cr"]]);
    ok(o.chk.bad === 2 && !o.chk.gaps, "a Dr/Cr column that is the balance's: held (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
    const H = HEAD[4];
    o = await run(H, [["01/04/26", "RECEIVED", "R1", "", "", 1000, 11000], ["02/04/26", "PAY VENDOR", "R2", "", 400, "", 10600], ["02/04/26", "PAY VENDOR", "R2", "", 400, "", 10600], ["03/04/26", "PAY OTHER", "R3", "", 100, "", 10500]]);
    ok(o.chk.bad === 1 && !o.chk.gaps && o.p.rows[2].balOk === false, "the same line twice: the second is held, not posted twice (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
    o = await run(H, [["01/04/26", "RECEIVED", "R1", "", "", 1000, 11000], ["02/04/26", "PAY VENDOR", "R2", "", "", 400, 10600], ["03/04/26", "PAY OTHER", "R3", "", 100, "", 10500]]);
    ok(o.chk.bad === 1 && !o.chk.gaps && o.p.rows[1].balOk === false, "a withdrawal shifted into the Deposit column: held (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
    const {x, p} = await sheet(FULL.concat([["Opening Balance", "", "", "", "Debits", "Credits", "Closing Bal"], ["21/04/26", "-", "R8", "", 100, "", 1600]]));
    ok(p.rows.length === 8, "a dated line right under a summary heading is kept (" + p.rows.length + ")");
  }
  console.log("8. second review: a sheet whose cells cannot be trusted keeps the check");
  {
    const H = HEAD[4], card = FULL.filter(r => /CARD/.test(r[1]));
    const run = async rows => { const {x, p} = await sheet(rows); return {p, chk: x.checkBalances(p.rows, p.meta), score: x.scoreParse({rows: p.rows.map(r => Object.assign({}, r)), meta: Object.assign({}, p.meta)})}; };
    let o = await run([FULL[0], ["03/04/26", "NEFT", "PARTY", "PVT LTD", 400512, "03/04/26", 500, "", 400], FULL[2]]);
    ok(o.chk.bad >= 1 && !o.chk.gaps && o.score <= 0, "a row whose cells are shifted (a comma in the narration): held, the reading not taken (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps, score: o.score}) + ")");
    o = await run(FULL.concat(FULL.slice(3)));
    ok(o.chk.bad === 1 && !o.chk.gaps, "two exports pasted one under the other: the first repeated line is held (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
    o = await run(FULL.concat([[], ["Account No :000999888777"], H, ["02/04/26", "OTHER ACCOUNT LINE", "Z1", "02/04/26", 10, "", 50000], ["03/04/26", "OTHER ACCOUNT LINE 2", "Z2", "03/04/26", 10, "", 49990]]));
    ok(o.chk.bad === 1 && !o.chk.gaps, "another account's lines under a second heading row: held (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
    o = await run(card);
    ok(o.chk.gaps === 3 && o.chk.bad === 0, "and the filtered sheet of case 1 is still read (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
  }
  console.log("9. third review: cells shifted inside the headings' width; a dated row not taken");
  {
    const loadG = g => load(NAMES, {gridsFromSheet: async () => [g]});
    const run = async g => { const {x} = loadG(g); const p = await x.parseSheetStatement({name: "t.csv"}); return {p, chk: x.checkBalances(p.rows, p.meta), score: x.scoreParse({rows: p.rows.map(r => Object.assign({}, r)), meta: Object.assign({}, p.meta)})}; };
    let o = await run([["Date", "Narration", "Chq./Ref.No.", "Withdrawal Amt.", "Deposit Amt.", "Closing Balance", "Remarks"],
      ["02/04/26", "PAID ONE", 111, 100, "", 900, ""], ["03/04/26", "NEFT PARTY", "PVT LTD", 123456, "", 500, 1400], ["04/04/26", "PAID TWO", 113, 50, "", 1350, ""], ["05/04/26", "PAID THREE", 114, 50, "", 1300, ""]]);
    ok(!o.chk.gaps && o.chk.bad >= 1 && o.score <= 0, "a reference read as a withdrawal (row one cell longer than the rest): held, the reading not taken (" + JSON.stringify({bad: o.chk.bad, gaps: o.chk.gaps, score: o.score}) + ")");
    o = await run([["Date", "Narration", "Withdrawal", "Deposit", "Balance"],
      ["02/04/26", "PAID ONE", 100, "", 900], ["03/04/26", "NEFT PARTY", "PVT LTD", "", 500, 1400], ["04/04/26", "PAID TWO", 50, "", 1350], ["05/04/26", "PAID THREE", 50, "", 1300]]);
    ok(!o.chk.gaps && o.chk.bad === 1, "the line after a dated row that was not taken is held, not a gap (" + JSON.stringify({rows: o.p.rows.length, bad: o.chk.bad, gaps: o.chk.gaps}) + ")");
    const {x} = load(NAMES), big = [];
    let bal = 0; for (let i = 0; i < 20000; i++){ bal += 7 + (i % 3 ? 0 : 1000); big.push({date: "2026-04-" + String(1 + (i * 28 / 20000 | 0)).padStart(2, "0"), narr: "L" + i, debit: 0, credit: 7, balance: bal, dirSure: true, cell: true}); }
    const t0 = Date.now(), chk = x.checkBalances(big, {});
    ok(chk.gaps > 6000 && chk.bad === 0 && Date.now() - t0 < 1500, "20,000 lines with gaps are checked quickly (" + (Date.now() - t0) + " ms, gaps " + chk.gaps + ")");
  }
  console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
  process.exitCode = fails ? 1 : 0;
})();
