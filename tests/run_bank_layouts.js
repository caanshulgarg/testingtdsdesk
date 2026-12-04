// node tests/run_bank_layouts.js — the bank statement reader over a matrix of MADE-UP layouts (next-fix-bank-plus, the
// review of 04-Dec-2026): each layout is drawn as positioned text (the shape pdfTextPages gives parseByLines), read as an
// upload reads it (parseByLines, then checkBalances) and its lines compared with the truth, line by line.
// The rule: a layout read right must be read exactly right (same lines, sides, amounts, none held); a layout that cannot be
// read for sure is held for a person, never read wrongly in silence. Two layouts give no sign of an overdraft anywhere
// (d3, d4: a cash-credit account whose balances and opening are printed without "Dr") and are read as the base read them.
// Also: a "-" in an empty column, a balance printed with "Dr" and an opening without, amounts never invented from the
// balances, "BALANCE B/F" lines, a page missing, a statement's own bank and IFSC, and Read again on a statement the old
// reader read wrongly (decisions go back to review where the amount or side changes; a line in Tally is never changed).
// Runs on the built one-file site (site-test/index.html; TDSDESK_HTML=<another build> to compare).
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "BANK_SHORT", "bankNameOf", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "parseByLines", "sheetAsPages", "checkBalances", "stmtRefigure", "stmtMissing", "stmtMissingWords", "bankReconcile", "bankFixApply", "bankInTally", "bankAside", "bankUnlink"];
const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, setTimeout, clearTimeout, Float64Array,
  window: {addEventListener(){}}, globalThis: null, toast(){}, render(){}};
ctx.globalThis = ctx; vm.createContext(ctx);
const missing = [], parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length); });
vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
const X = ctx.__x;
if (missing.length) console.log("  (not in this build: " + missing.join(", ") + ")");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const clone = o => JSON.parse(JSON.stringify(o));
const tryIt = f => { try { return f(); } catch (e){ return {error: String(e && e.message || e)}; } };

/* ---------- made-up layouts ---------- */
function inr(v){ const neg = v < 0; let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); let h = w.slice(0, -3); const p = []; while (h.length > 2){ p.unshift(h.slice(-2)); h = h.slice(0, -2); } if (h) p.unshift(h); w = p.join(",") + "," + t; } return (neg ? "-" : "") + w + "." + d; }
const CW = 4.6;
const T = (str, x, y, right) => { const w = String(str).length * CW; return {s: String(str), x: right ? x - w : x, y, w, h: 8}; };
const D = iso => iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4);
const DM = iso => iso.slice(8, 10) + "-" + ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+iso.slice(5, 7) - 1] + "-" + iso.slice(0, 4);
const ledger = (open, list) => { let b = open; return list.map(l => { b = Math.round((b - (l.dr || 0) + (l.cr || 0)) * 100) / 100; return Object.assign({}, l, {bal: b}); }); };
const rng = seed => { let x = seed >>> 0; return () => { x = (x * 1664525 + 1013904223) >>> 0; return x / 4294967296; }; };
const NARRS = ["UPI/123456789012/DEMO TRADERS/YESB0000123", "NEFT-N123456789-SAMPLE STEEL", "IMPS/P2A/612345678901/TEST PERSON", "CHQ PAID 000123 MADEUP CO", "CASH DEPOSIT BRANCH",
  "ACH D- DEMO INSURANCE", "INT PD 01-10-2026 TO 31-10-2026", "POS 4321XXXX1234 DEMO STORE", "BY TRANSFER RENT OCT", "RTGS UTIBR52026100100012 SAMPLE AND CO"];
function genList(n, seed, startIso, days){
  const R = rng(seed), out = [], t0 = Date.parse(startIso + "T00:00:00Z");
  for (let i = 0; i < n; i++){
    const iso = new Date(t0 + Math.floor(i * days / n) * 864e5).toISOString().slice(0, 10), amt = Math.round((100 + R() * 49000) * 100) / 100, cr = R() < 0.4;
    out.push({date: iso, narr: NARRS[Math.floor(R() * NARRS.length)], dr: cr ? 0 : amt, cr: cr ? amt : 0});
  }
  return out;
}
function render(lines, opt){
  const o = Object.assign({perPage: 25, style: "wdb", newest: false, dateFmt: D}, opt), L = o.newest ? lines.slice().reverse() : lines.slice();
  const pages = [], nPages = Math.max(1, Math.ceil(L.length / o.perPage));
  for (let p = 0; p < nPages; p++){
    const items = []; let y = 800;
    if (!p || o.repeatTop) (o.meta || []).forEach(m => { items.push(T(m, 30, y)); y -= 12; });
    if (p && o.bf){ const l = L[p * o.perPage - 1]; items.push(T(o.dateFmt(l.date), 30, y)); items.push(T("BALANCE B/F", 100, y)); items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true)); y -= 12; }
    L.slice(p * o.perPage, (p + 1) * o.perPage).forEach((l, k) => {
      if (o.style === "wdb" || o.style === "vd"){
        const off = o.style === "vd" ? 1 : 0;
        items.push(T(o.dateFmt(l.date), 30, y)); if (off) items.push(T(o.dateFmt(l.vdate || l.date), 90, y));
        items.push(T(l.narr, off ? 150 : 100, y));
        const dx = off ? 420 : 400, cx = off ? 495 : 480;
        if (l.dr) items.push(T(inr(l.dr), dx, y, true)); else if (o.dash) items.push(T("-", dx, y, true));
        if (l.cr) items.push(T(inr(l.cr), cx, y, true)); else if (o.dash) items.push(T("-", cx, y, true));
        if (!l.noBal) items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true));
      } else if (o.style === "amt"){
        items.push(T(o.dateFmt(l.date), 30, y)); items.push(T(l.narr, 100, y));
        const a = l.dr || l.cr;
        if (o.suffix === "join") items.push(T(inr(a) + (l.dr ? "Dr" : "Cr"), 440, y, true));
        else if (o.suffix === "trail") items.push(T(inr(a) + (l.dr ? "-" : ""), 440, y, true));
        else if (o.suffix === "lead") items.push(T((l.dr ? "-" : "") + inr(a), 440, y, true));
        else { items.push(T(inr(a), 440, y, true)); items.push(T(l.dr ? "Dr" : "Cr", 455, y)); }
        if (!l.noBal) items.push(T(o.balFmt ? o.balFmt(l.bal) : inr(l.bal), 570, y, true));
      } else {
        items.push(T(o.dateFmt(l.date), 30, y)); items.push(T(l.narr, 100, y)); items.push(T("REF" + (100000 + k + p * 100), 330, y));
        items.push(T((l.cr && o.plus !== false ? "+" : "") + inr(l.dr || l.cr), 470, y, true));
        if (!l.noBal) items.push(T(inr(l.bal), 570, y, true));
      }
      y -= 10; (l.wrap || []).forEach(w => { items.push(T(w, o.style === "vd" ? 150 : 100, y)); y -= 10; }); y -= 2;
    });
    if (o.bf && p < nPages - 1){ const l = L[Math.min(L.length, (p + 1) * o.perPage) - 1]; items.push(T("BALANCE C/F", 100, y)); items.push(T(inr(l.bal), 570, y, true)); }
    items.push(T("Page " + (p + 1) + " of " + nPages, 280, 30));
    pages.push({items, page: p + 1});
  }
  return pages;
}
function read(pages){ const p = X.parseByLines(clone(pages)), rows = p.rows.map(r => Object.assign({}, r)), meta = Object.assign({}, p.meta), chk = X.checkBalances(rows, meta); return {rows, meta, chk}; }
const sideOf = r => (r.debit ? "W" + r.debit : "D" + r.credit);
function diff(truth, rows){
  const bad = [];
  for (let i = 0; i < Math.max(truth.length, rows.length); i++){
    const t = truth[i], r = rows[i];
    if (!t || !r){ bad.push(i + (t ? " missing" : " extra")); continue; }
    if (!(t.date === r.date && Math.abs((t.dr || 0) - r.debit) < 0.01 && Math.abs((t.cr || 0) - r.credit) < 0.01 && (t.noBal || Math.abs(t.bal - r.balance) < 0.01))) bad.push(i + ": want " + (t.dr ? "W" + t.dr : "D" + t.cr) + "/" + t.bal + " got " + sideOf(r) + "/" + r.balance + (r.repaired ? "≈" : ""));
  }
  return bad;
}

console.log("1. the layout matrix: every line read right, none held, nothing worked out from the balances");
const OPEN = 100000, base = ledger(OPEN, genList(40, 7, "2026-10-01", 20));
const meta = ["DEMO BANK LTD", "Account No : 123456789012", "Statement from 01/10/2026 to 21/10/2026", "Opening Balance : " + inr(OPEN)];
const od = ledger(20000, [{date: "2026-10-01", narr: "CHQ 000101 SUPPLIES", dr: 15000}, {date: "2026-10-02", narr: "RTGS SAMPLE", dr: 12000}, {date: "2026-10-03", narr: "CASH DEPOSIT", cr: 3000},
  {date: "2026-10-04", narr: "NEFT DEMO", dr: 9000}, {date: "2026-10-06", narr: "BY TRANSFER", cr: 30000}, {date: "2026-10-07", narr: "UPI TEA", dr: 50}]);
const g = base.map((l, i) => i % 3 ? l : Object.assign({}, l, {wrap: i % 2 ? ["Mob +91 98765 43210", "UPI/123456789012/+500.00 cashback"] : ["Ref +1234.56 paid 250.75", "ADJ 1,000.00"]}));
const g3 = base.map((l, i) => i % 4 ? l : Object.assign({}, l, {narr: l.narr + " Ref +1234.56"}));
const big = ledger(OPEN, genList(120, 11, "2026-07-01", 80));
const sd = ledger(50000, [{date: "2026-10-05", narr: "UPI A", dr: 500}, {date: "2026-10-05", narr: "UPI REV A", cr: 500}, {date: "2026-10-05", narr: "UPI B", dr: 500}, {date: "2026-10-05", narr: "UPI REV B", cr: 500},
  {date: "2026-10-06", narr: "NEFT C", cr: 2000}, {date: "2026-10-07", narr: "CHQ D", dr: 2000}]);
const sdMeta = ["Account No : 123456789012", "Opening Balance : 50,000.00"];
const nb = base.map((l, i) => i === 10 ? Object.assign({}, l, {noBal: true}) : l);
const vd = base.map((l, i) => Object.assign({}, l, {vdate: i % 5 ? l.date : "2026-09-30"}));
const two = ledger(OPEN, genList(60, 5, "2026-09-01", 55)), desc = render(two, {meta, perPage: 20}).reverse().map((p, i) => ({items: p.items, page: i + 1}));
const day = ledger(OPEN, genList(12, 9, "2026-10-09", 1));
const back = base.concat(ledger(base[base.length - 1].bal, [{date: "2026-09-30", narr: "INT PD BACK VALUED", cr: 123.45}]));
const crdr = v => inr(Math.abs(v)) + (v < 0 ? " Dr" : " Cr");
const M = [
  ["a", "withdrawal / deposit / balance, oldest first", base, render(base, {meta})],
  ["a2", "the same, '-' in the empty column", base, render(base, {meta, dash: true})],
  ["a3", "the same, no opening printed", base, render(base, {meta: meta.slice(0, 3)})],
  ["b", "amount and a Dr/Cr column", base, render(base, {meta, style: "amt"})],
  ["b2", "amount with Dr/Cr joined", base, render(base, {meta, style: "amt", suffix: "join"})],
  ["c", "withdrawals with a trailing '-'", base, render(base, {meta, style: "amt", suffix: "trail"})],
  ["c2", "withdrawals with a leading '-'", base, render(base, {meta, style: "amt", suffix: "lead"})],
  ["d", "balances with Cr/Dr, going overdrawn", od, render(od, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00 Cr"], balFmt: crdr})],
  ["d2", "balances with Cr/Dr joined, overdrawn", od, render(od, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00Cr"], balFmt: v => inr(Math.abs(v)) + (v < 0 ? "Dr" : "Cr")})],
  ["e", "newest first, withdrawal / deposit / balance", base, render(base, {meta, newest: true})],
  ["e2", "newest first, amount and Dr/Cr", base, render(base, {meta, newest: true, style: "amt"})],
  ["e3", "newest first, one amount column, no sign", base, render(base, {meta, newest: true, style: "plus", plus: false})],
  ["f", "newest first, deposits with '+'", base, render(base, {meta, newest: true, style: "plus"})],
  ["f2", "oldest first, deposits with '+'", base, render(base, {meta, style: "plus"})],
  ["f3", "newest first '+', no opening printed", base, render(base, {meta: meta.slice(0, 3), newest: true, style: "plus"})],
  ["g", "wrapped narrations with numbers", g, render(g, {meta})],
  ["g2", "wrapped narrations with numbers, '+' newest first", g, render(g, {meta, newest: true, style: "plus"})],
  ["g3", "a narration ending 'Ref +1234.56'", g3, render(g3, {meta})],
  ["g4", "the same, '+' newest first", g3, render(g3, {meta, style: "plus", newest: true})],
  ["h", "pages with 'BALANCE B/F' and 'C/F'", big, render(big, {meta, bf: true, perPage: 30})],
  ["h2", "the same, newest first", big, render(big, {meta, bf: true, perPage: 30, newest: true})],
  ["h3", "the same, newest first '+'", big, render(big, {meta, bf: true, perPage: 30, newest: true, style: "plus"})],
  ["i", "a day returning to the same balance", sd, render(sd, {meta: sdMeta})],
  ["i2", "the same, newest first", sd, render(sd, {meta: sdMeta, newest: true})],
  ["i3", "the same, newest first '+'", sd, render(sd, {meta: sdMeta, newest: true, style: "plus"})],
  ["j", "one line printed without its balance", nb, render(nb, {meta})],
  ["k", "transaction and value date columns", vd, render(vd, {meta, style: "vd"})],
  ["k2", "the same, DD-Mon-YYYY", vd, render(vd, {meta, style: "vd", dateFmt: DM})],
  ["m1", "pages last page first, each page oldest first", two, desc],
  ["m2", "a statement of one day, oldest first", day, render(day, {meta})],
  ["m3", "a statement of one day, newest first", day, render(day, {meta, newest: true})],
  ["m4", "a statement of one day, newest first '+'", day, render(day, {meta, newest: true, style: "plus"})],
  ["m5", "oldest first, the last line dated back", back, render(back, {meta})],
];
M.forEach(([k, name, truth, pages]) => {
  const r = tryIt(() => read(pages));
  if (r.error){ ok(false, k + " " + name + ": " + r.error); return; }
  const bad = diff(truth, r.rows), held = r.rows.filter(x => x.balOk === false).length, approx = r.rows.filter(x => x.repaired).length;
  ok(!bad.length && !held && !approx, k.padEnd(3) + " " + name + ": " + truth.length + " lines" + (bad.length ? " — " + bad.slice(0, 3).join("; ") : "") + (held ? ", " + held + " held" : "") + (approx ? ", " + approx + " ≈" : ""));
});
// no sign of an overdraft anywhere: read as the base read it (the balances as printed), none held, the totals agreeing
const odAll = ledger(-20000, [{date: "2026-10-01", narr: "CHQ 000101", dr: 1000}, {date: "2026-10-02", narr: "CASH DEP", cr: 500}, {date: "2026-10-03", narr: "RTGS X", dr: 4000}]);
[["d3", render(odAll, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00"], balFmt: v => inr(Math.abs(v))})], ["d4", render(odAll, {style: "amt", meta: ["Account No : 123456789012", "Opening Balance : 20,000.00"], balFmt: v => inr(Math.abs(v))})]].forEach(([k, pages]) => {
  const r = read(pages), got = r.rows.map(x => sideOf(x) + "/" + x.balance).join(" ");
  ok(got === "D1000/21000 W500/20500 D4000/24500" && r.chk.bad === 0, k + "  a cash-credit account printed without any 'Dr': read as printed, as the base read it (" + got + ")");
});
// two lines, the second dated before the first: the order cannot be told: held, never read wrongly in silence
{ const t = ledger(OPEN, [{date: "2026-10-05", narr: "CHQ DEP 1", cr: 5000}, {date: "2026-10-03", narr: "CHQ RETURN", dr: 5000}]), r = read(render(t, {meta}));
  ok(r.rows.length === 2 && (r.chk.bad > 0 || !diff(t, r.rows).length), "m6  two lines, the second dated earlier: right, or held (" + r.chk.bad + " held)"); }

console.log("2. signs and balances");
{
  // a deposit right after a "-" printed in the empty withdrawal column, with and without an opening
  const t = ledger(100000, [{date: "2026-10-01", narr: "NEFT CR DEMO TRADERS", cr: 25000}, {date: "2026-10-02", narr: "CHQ 000123", dr: 4000}, {date: "2026-10-03", narr: "UPI/DEMO", cr: 700},
    {date: "2026-10-04", narr: "IMPS TEST", dr: 300}, {date: "2026-10-05", narr: "CASH DEPOSIT", cr: 5000, noBal: true}, {date: "2026-10-05", narr: "UPI TEA", dr: 50}]);
  [["no opening printed", ["Account No : 123456789012"]], ["opening printed", ["Account No : 123456789012", "Opening Balance : 1,00,000.00"]]].forEach(([nm, mt]) => {
    const r = read(render(t, {meta: mt, dash: true})), got = r.rows.map(sideOf).join(" ");
    ok(got === "D25000 W4000 D700 W300 D5000 W50" && r.chk.bad === 0 && !r.rows.some(x => x.fixedDir), "a '-' in the empty column is no sign (" + nm + "): " + got);
  });
  // an overdraft with "Dr" on its balances and an opening printed without it: never turned round; the first line held
  const o2 = ledger(-20000, [{date: "2026-10-01", narr: "CHQ 000101", dr: 1000}, {date: "2026-10-02", narr: "CASH DEPOSIT", cr: 500}, {date: "2026-10-03", narr: "RTGS DEMO", dr: 4000}, {date: "2026-10-04", narr: "BY TRANSFER", cr: 30000}]);
  const r = read(render(o2, {meta: ["Account No : 123456789012", "Opening Balance : 20,000.00"], balFmt: crdr})), got = r.rows.map(x => sideOf(x) + "/" + x.balance).join(" ");
  ok(got === "W1000/-21000 D500/-20500 W4000/-24500 D30000/5500" && r.rows[0].balOk === false && r.chk.bad === 1, "balances printed with Dr keep their sign; the opening without it holds the first line (" + got + ")");
  // a balance printed once a day: every amount read as printed, never one taken for a balance or worked out
  const pd = base.map((l, i) => (base[i + 1] && base[i + 1].date === l.date) ? Object.assign({}, l, {noBal: true}) : l), q = read(render(pd, {meta}));
  const wrong = q.rows.filter((x, i) => !(pd[i] && Math.abs((pd[i].dr || 0) - x.debit) < 0.01 && Math.abs((pd[i].cr || 0) - x.credit) < 0.01));
  ok(q.rows.length === 40 && !wrong.filter(x => x.balOk !== false).length && !q.rows.some(x => x.repaired), "a balance printed once a day: 40 lines, none wrong unless held (" + wrong.length + " wrong, " + q.chk.bad + " held)");
  // a first line whose amount cannot be read, the opening printed wrong: held, never worked out
  const okL = ledger(50000, [{date: "2026-10-01", narr: "NEFT DEMO", cr: 7000}, {date: "2026-10-02", narr: "UPI TEA", dr: 120}, {date: "2026-10-03", narr: "CHQ 12", dr: 9000}]);
  const pg = render(okL, {meta: ["Account No : 123456789012", "Opening Balance : 52,000.00"]}); pg[0].items.forEach(it => { if (it.s === "7,000.00") it.s = "7,0#0.00"; });
  const u = read(pg);
  ok(u.rows[0].balOk === false && !u.rows[0].debit && !u.rows[0].credit && !u.rows.some(x => x.repaired), "an unreadable first amount is held, never worked out from a printed opening");
  // a middle line whose amount cannot be read: worked out only when the balances on both sides confirm it (≈, not held)
  const pg2 = render(base, {meta}); pg2[0].items.forEach(it => { if (it.s === inr(base[5].dr || base[5].cr)) it.s = "#"; });
  const v = read(pg2), x5 = v.rows[5];
  ok(x5 && x5.repaired && Math.abs((x5.debit || x5.credit) - (base[5].dr || base[5].cr)) < 0.01 && v.chk.bad === 0, "a middle amount worked out only when both balances confirm it (≈ " + (x5 && (x5.debit || x5.credit)) + ")");
}

console.log("3. a page missing from the file");
{
  const t = ledger(100000, genList(60, 21, "2026-10-01", 30)), mt = ["DEMO BANK", "Account No : 123456789012", "Opening Balance : " + inr(100000), "Closing Balance : " + inr(t[t.length - 1].bal)];
  const pages = render(t, {meta: mt, perPage: 20, repeatTop: true}), r = read(pages.slice(0, 2));
  const st = {opening: r.meta.opening, closing: r.meta.closing, printedOpening: r.meta.printedOpening, printedClosing: r.meta.printedClosing, badRows: r.chk.bad, summaryOk: r.chk.summaryOk};
  const miss = X.stmtMissing(st, r.rows);
  ok(r.chk.bad === 0 && r.chk.summaryOk === false && st.closing === t[t.length - 1].bal && miss && miss.kind === "last", "the last page missing: the printed closing kept, the totals not agreeing, said as a page missing (" + JSON.stringify(miss) + ")");
  ok(/closing balance is .* but the last line read ends at .* the last page may be missing/.test(X.stmtMissingWords(miss)), "in plain words: " + X.stmtMissingWords(miss).slice(0, 110));
  const all = read(pages), s2 = {opening: all.meta.opening, closing: all.meta.closing, printedOpening: all.meta.printedOpening, printedClosing: all.meta.printedClosing, badRows: all.chk.bad};
  ok(all.chk.summaryOk === true && !X.stmtMissing(s2, all.rows), "every page there: the totals agree, nothing said");
}

console.log("4. the statement's own bank and IFSC");
{
  const m = l => { const x = X.statementMeta(l); return [x.bank || "-", x.ifsc || "-"].join(" "); };
  ok(m(["HDFC BANK LTD", "RTGS/NEFT IFSC : HDFC0001234  MICR : 400240015", "Account No : 50100123456789"]) === "HDFC Bank HDFC0001234", "an 'RTGS/NEFT IFSC' line is the statement's own");
  ok(m(["Branch: FORT", "IFSC/MICR : SBIN0001234/400002001", "Account Number : 00000012345678901"]) === "State Bank of India SBIN0001234", "'IFSC/MICR' names it");
  ok(m(["Account No : 123456789012", "NEFT-SBIN0001234-STATE BANK OF INDIA PAYMENT"]) === "- -", "a party's bank and IFSC in a narration name nothing");
  ok(m(["ICICI BANK LIMITED", "IFSC Code : ICIC0000123", "NEFT/SBIN0001234/STATE BANK OF INDIA/DEMO"]) === "ICICI Bank ICIC0000123", "the heading's bank wins over a narration's");
  ok(X.bankNameOf("sbi_to_icici_transfer", true) === "" && X.bankNameOf("ICICI 14921", true) === "ICICI Bank" && X.bankNameOf("axis-in-pnb", true) === "", "a file name gives the bank only when it names one");
}

console.log("5. Read again on a statement read wrongly before");
{
  // the stored lines (made-up): a withdrawal shown as a deposit and set Ready with a Receipt; a deposit with the amount of
  // the line above, Ready, a split; a line in Tally with a wrong amount
  const rows = [
    {id: "a", date: "2026-10-05", narr: "UPI/DEMO/L1", debit: 1000, credit: 0, balance: 49000, state: "ready", ledger: "Demo Party", vtype: "Payment", fp: "f1", dec: {}},
    {id: "b", date: "2026-10-05", narr: "IMPS/DEMO/L2", debit: 0, credit: 2500, balance: 46500, state: "ready", ledger: "Demo Customer", vtype: "Receipt", userSet: true, billId: "bill1", salesIds: ["inv1"], fp: "f2", dec: {}},
    {id: "c", date: "2026-10-06", narr: "NEFT/L3 +3,500.00", debit: 0, credit: 1000, balance: 50000, state: "ready", ledger: "Rent", vtype: "Receipt", repaired: true, splits: [{ledger: "Rent", amt: 1000}], fp: "f3", dec: {}},
    {id: "d", date: "2026-10-07", narr: "CHQ/L4", debit: 0, credit: 900, balance: 49000, state: "sent", ledger: "Supplier", vtype: "Receipt", fp: "f4", dec: {}}];
  const found = [{date: "2026-10-05", narr: "UPI/DEMO/L1", debit: 1000, credit: 0, balance: 49000}, {date: "2026-10-05", narr: "IMPS/DEMO/L2", debit: 2500, credit: 0, balance: 46500},
    {date: "2026-10-06", narr: "NEFT/L3", debit: 0, credit: 3500, balance: 50000}, {date: "2026-10-07", narr: "CHQ/L4", debit: 1000, credit: 0, balance: 49000}];
  const keys = {f1: "s", f2: "s", f3: "s", f4: "s"}, m = X.bankReconcile(rows, found, "acc", keys, 50000);
  m.fix.forEach(f => X.bankFixApply(f, "acc", keys, "s"));
  const b = rows[1], c = rows[2], d = rows[3];
  ok(b.debit === 2500 && b.state !== "ready" && b.vtype === "Payment" && !b.userSet && !b.billId && !b.salesIds && b.amtFix && b.amtFix.side, "a side changed: back to review, type worked out again, bill and invoice links cleared, ledger only a suggestion (" + JSON.stringify({state: b.state, vtype: b.vtype, ledger: b.ledger}) + ")");
  ok(c.credit === 3500 && c.state !== "ready" && c.ledger === "Rent" && c.vtype === "Receipt" && !(c.splits || []).length && c.amtFix && c.amtFix.from === 1000 && c.amtFix.to === 3500 && !/\+3,500/.test(c.narr), "an amount changed: back to review, ledger and type kept, split cleared, 'corrected from 1,000 to 3,500' kept on the line");
  ok(d.credit === 900 && d.state === "sent" && m.tally.length === 1 && m.tally[0].debit === 1000, "a line in Tally is never changed: listed with the statement's amount");
  ok(rows[0].state === "ready" && !rows[0].amtFix, "a line the statement reads the same keeps everything");
}

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
