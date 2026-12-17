// node tests/run_bank_footer_narr.js — a statement's page footer and page head never join a line's narration, and a
// reference printed in its own column stays out of it (next-fix-bank-narration; src/js/96-bank-foot.js bankFoot, from
// parseByLines in src/js/20-bank-statements.js). Made-up statements only (no client data): an HDFC-like layout (Date |
// Narration | Chq./Ref.No. | Value Dt | Withdrawal | Deposit | Closing Balance), its head repeated on each page and its
// standard footer below each page's table. The app's functions are read by name from the built one-file site
// (site-test/index.html) and run in a Node context; the PDF is a list of placed words handed to readStatement through a
// stub of pdf.js. Checked:
//   1. no line's narration holds the footer ("HDFC BANK LIMITED", "Contents of this statement...", "State account branch
//      GSTN", "...GSTIN number details...", the registered office) or the next page's head ("Page No", "Account Branch",
//      the address), by the heading-free reader, the headings reader and readStatement
//   2. a narration wrapped over two lines reads in order, its reference in ref and not inside the narration; a narration
//      carried over to the next page's top still continues it
//   3. with bankFoot switched off (the reader as it was): the footer was joined, the reference inside (the bug shown)
//   4. statements with no footer, head or reference column (a made-up corpus of other layouts) read exactly as before
//   5. lines kept before the fix (bankFootHeal): a line not yet posted has the footer or head cut off; a line sent or in
//      Tally is never changed; a narration naming a bank ("ACH/HDFC BANK LIMITED/...") is left as it is
const fs = require("fs"), vm = require("vm"), path = require("path");
const HTML = process.env.TDSDESK_HTML || path.join(__dirname, "..", "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS0 = s.slice(i0, s.indexOf("</script>", i0));
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "PLUS_TOKEN", "plusAmounts", "linesOut", "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader",
  "assignColumn", "overlapOf", "NUMERIC_COLS", "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "bankAmtOkValid", "sheetAsPages", "joinOcrWords", "findHeader",
  "BANK_FOOT", "BANK_NAME_LINE", "BANK_HEADS", "BANK_REF", "bankFoot", "bankFootCut", "BANK_FOOT_IN", "bankFootHeal", "bankJobOf"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
function load(JS){
  const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
  const box = {pdf: null}, missing = [];
  const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, WeakSet, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, parseInt, setTimeout, clearTimeout, Uint8Array, ArrayBuffer, Infinity,
    window: {addEventListener(){}, pdfjsLib: {}}, toast(){}, render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false, bankErr: e => String(e && e.code || e),
    bankOv: async () => {}, parseScannedStatement: async () => { throw {code: "ocr_off"}; },
    openPdfDoc: async () => ({numPages: box.pdf.length, getPage: async n => ({getTextContent: async () => ({items: box.pdf[n - 1].items.map(it => ({str: it.s, transform: [it.h || 8, 0, 0, it.h || 8, it.x, it.y], width: it.w}))})})})};
  ctx.globalThis = ctx; vm.createContext(ctx);
  // (the block's end marker and its globalThis line are not part of the last function)
  const parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length).replace(/\nif \(typeof globalThis[\s\S]*$/, "\n"); });
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  const X = ctx.__x;
  const file = () => ({name: "made-up.pdf", size: 1000, type: "application/pdf", arrayBuffer: async () => new ArrayBuffer(8)});
  const read = async pages => {
    box.pdf = JSON.parse(JSON.stringify(pages));
    try { const p = await X.readStatement(file()); return {rows: p.rows.map(r => Object.assign({}, r)), meta: p.meta, method: p.method}; }
    catch (e){ return {error: String(e && (e.code || e.message) || e)}; }
  };
  const lines = pages => { box.pdf = JSON.parse(JSON.stringify(pages)); return X.parseByLines(JSON.parse(JSON.stringify(pages)).map(p => ({items: p.items}))); };
  const heads = async pages => { box.pdf = JSON.parse(JSON.stringify(pages)); try { return await X.parsePdfStatement(file()); } catch (e){ return {error: String(e && e.code || e)}; } };
  return {X, read, lines, heads, missing};
}
const NEW = load(JS0);
// the reader as it was: bankFoot does nothing
const OFF_JS = JS0.replace(/\nfunction bankFoot\(lines, tx, rows\)\{/, "\nfunction bankFoot(){}\nfunction bankFootWas(lines, tx, rows){").replace(/\nfunction bankFootCut\(items\)\{/, "\nfunction bankFootCut(i){ return i; }\nfunction bankFootCutWas(items){");
const OFF = load(OFF_JS);

/* ---------- a made-up HDFC-like statement ---------- */
const W = 4.4;
const it = (str, x, y, right) => { const w = str.length * W; return {s: str, x: right ? x - w : x, y, w, h: 8}; };
function indian(v){ let [w, d] = Math.abs(v).toFixed(2).split("."); if (w.length > 3){ const t = w.slice(-3); w = w.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + t; } return w + "." + d; }
const FOOT = ["HDFC BANK LIMITED", "*Closing balance includes funds earmarked for hold and uncleared funds",
  "Contents of this statement will be considered correct if no error is reported within 30 days of receipt of statement.The address on this statement",
  "is that on record with the Bank as at the day of requesting this statement.", "State account branch GSTN:09ZZZZZ0000Z1Z9",
  "HDFC Bank GSTIN number details are available at https://www.example.invalid/gst.", "Registered Office Address: Made-up House, Nowhere Marg, Fake City 000000"];
// lines: [{d: "02/11/26", n: ["CASH DEPOSIT BY -NIMBUS", "MADEUP - ORBIT GAR", "DEN FAKE NAGAR"], ref, a, cr}], per: lines a page;
// carry: the last line of a page has its last narration line printed at the top of the next page
function make(lines, o){
  o = o || {};
  let bal = 250000; const per = o.per || 6, pages = [], truth = [];
  const L = lines.map(t => { bal = Math.round((bal + (t.cr ? t.a : -t.a)) * 100) / 100; truth.push(Object.assign({bal}, t)); return Object.assign({bal}, t); });
  for (let p = 0; p * per < L.length; p++){
    const items = []; let y = 800;
    if (!o.noHead){
      items.push(it("Page No .: " + (p + 1), 450, y)); y -= 12;
      if (!p) items.push(it("HDFC BANK Ltd.", 30, y));
      items.push(it("Account Branch : MADEUP NAGAR", 330, y)); y -= 12;
      items.push(it("M/S. NIMBUS MADEUP TRADERS PRIVATE LIMITED", 30, y)); items.push(it("Address : 12, FAKE ROAD, NOWHERE", 330, y)); y -= 12;
      items.push(it("City : NOWHERE 000000", 330, y)); y -= 12;
      if (!p){ items.push(it("Account No : 00000000000001 OD", 330, y)); y -= 12; items.push(it("Statement of account", 30, y)); y -= 12; }
      y -= 6;
    }
    items.push(it("Date", 30, y), it("Narration", 75, y), it("Chq./Ref.No.", 250, y), it("Value Dt", 330, y), it("Withdrawal Amt.", 425, y, 1), it("Deposit Amt.", 495, y, 1), it("Closing Balance", 565, y, 1));
    y -= 16;
    if (p && o.carry && L[p * per - 1].n.length > 1){ items.push(it(L[p * per - 1].n[L[p * per - 1].n.length - 1], 75, y)); y -= 10; }
    L.slice(p * per, p * per + per).forEach((t, k, arr) => {
      const last = k === arr.length - 1 && o.carry && (p + 1) * per < L.length && t.n.length > 1;
      items.push(it(t.d, 30, y), it(t.n[0], 75, y));
      if (t.ref) items.push(it(t.ref, 250, y));
      items.push(it(t.d, 330, y), it(indian(t.a), t.cr ? 495 : 425, y, 1), it(indian(t.bal), 565, y, 1));
      (last ? t.n.slice(1, -1) : t.n.slice(1)).forEach(n => { y -= 10; items.push(it(n, 75, y)); });
      y -= 12;
    });
    if (!o.noFoot){ y = Math.min(y - 30, 120); FOOT.forEach(f => { items.push(it(f, 30, y)); y -= 10; }); }
    pages.push({items, page: p + 1});
  }
  return {pages, truth};
}
const WHO = ["NIMBUS MADEUP AGENCIES", "ORBIT FAKE HARDWARE", "PEBBLE INVENTED DAIRY", "QUARTZ DUMMY MOTORS", "RIVULET MOCK PRINTS", "SAFFRON PRETEND FOODS"];
function corpus(n, seed){
  let x = seed; const R = () => { x = (x * 1103515245 + 12345) % 2147483648; return x / 2147483648; };
  const out = [];
  for (let i = 0; i < n; i++){
    const who = WHO[Math.floor(R() * WHO.length)], d = String(1 + Math.floor(i / 3)).padStart(2, "0") + "/11/26", kind = Math.floor(R() * 4);
    const ref = String(Math.floor(R() * 1e15)).padStart(16, "0");
    const n1 = kind === 0 ? ["UPI-" + who.slice(0, 18) + "-MADEUP@OK", "AXIS-UTIB0000000-" + ref.slice(-12) + "-PAY"] :
      kind === 1 ? ["NEFT CR-FAKE0000001-" + who.slice(0, 16), "-INVENTED BANK"] : kind === 2 ? ["CHQ PAID-CTS S1-" + who.slice(0, 20)] : ["IMPS-" + ref.slice(-12) + "-" + who.slice(0, 12), "-FAKE-XXXXXXXX0001-INVOICE", "PAYMENT"];
    out.push({d, n: n1, ref, a: Math.round(R() * 90000 * 100) / 100 + 1, cr: R() < 0.5});
  }
  return out;
}
const BAD = /HDFC BANK LIMITED|Contents of this|considered correct|State account branch|GSTIN number|Registered Office|Closing balance includes|Page No|Account Branch|Address :|City :|NIMBUS MADEUP TRADERS PRIVATE|Statement of account|Narration|Withdrawal Amt/i;
const want = t => t.n.join(" ").replace(/\s+/g, " ").trim();

(async () => {
  ok(!NEW.missing.length, "the build has the reader's functions" + (NEW.missing.length ? " (missing: " + NEW.missing.join(", ") + ")" : ""));
  ok(OFF_JS !== JS0, "bankFoot can be switched off for the comparison");

  const cash = {d: "02/11/26", n: ["CASH DEPOSIT BY -NIMBUS MADEUP - ORBIT GAR", "DEN FAKE NAGAR"], ref: "0000011120260001", a: 175000, cr: true};
  const L = corpus(17, 7); L.splice(5, 0, cash);
  for (const o of [{}, {carry: true}, {per: 4}, {per: 4, carry: true}]){
    const tag = JSON.stringify(o);
    console.log("1-2. " + tag);
    const g = make(L, o), w = await NEW.read(g.pages), byL = NEW.lines(g.pages), byH = await NEW.heads(g.pages);
    ok(!w.error && w.rows.length === g.truth.length, "readStatement: every line read (" + (w.rows ? w.rows.length : w.error) + " of " + g.truth.length + ", " + w.method + ")");
    for (const [name, p] of [["readStatement", w], ["heading-free reader", byL], ["headings reader", byH]]){
      if (p.error){ ok(name === "headings reader", name + ": " + p.error); continue; }
      const bad = p.rows.filter(r => BAD.test(r.narr));
      ok(!bad.length, name + ": no narration holds the footer or the page head (" + bad.length + " do" + (bad[0] ? ": \"" + bad[0].narr.slice(0, 140) + "\"" : "") + ")");
      // (the headings reader does not take this layout's first page: only its footer is checked; readStatement keeps the other)
      if (name === "headings reader") continue;
      const wrong = p.rows.filter((r, i) => g.truth[i] && r.narr !== want(g.truth[i]));
      ok(!wrong.length && p.rows.length === g.truth.length, name + ": every narration in order, as printed (" + wrong.length + " not" + (wrong[0] ? ": \"" + wrong[0].narr + "\"" : "") + ")");
      const refs = p.rows.filter((r, i) => g.truth[i] && r.ref === g.truth[i].ref).length;
      ok(refs === g.truth.length, name + ": every reference in its own field (" + refs + " of " + g.truth.length + ")");
    }
    const c = !w.error && w.rows.find(r => r.credit === 175000);
    ok(c && c.narr === "CASH DEPOSIT BY -NIMBUS MADEUP - ORBIT GAR DEN FAKE NAGAR" && c.ref === "0000011120260001", "the wrapped cash deposit: \"" + (c && c.narr) + "\", ref " + (c && c.ref));
    const b = await OFF.read(g.pages);
    ok(!b.error && b.rows.some(r => BAD.test(r.narr)) && b.rows.some(r => /\b\d{16}\b/.test(r.narr)), "3. with bankFoot off (as before): the footer joined and the reference inside the narration (" + (b.error || b.method) + ")");
  }

  console.log("4. other layouts read as before");
  {
    let same = 0, n = 0;
    for (const o of [{noHead: true, noFoot: true}, {noHead: true, noFoot: true, per: 5}, {noHead: true, noFoot: true, per: 30}]){
      for (const seed of [3, 5, 11]){
        const L2 = corpus(14, seed).map(t => Object.assign({}, t, {ref: ""}));
        const g = make(L2, o), w = await NEW.read(g.pages), b = await OFF.read(g.pages); n++;
        if (JSON.stringify(w) === JSON.stringify(b)) same++; else console.log("    differs: " + JSON.stringify(o) + " seed " + seed);
      }
    }
    ok(same === n, "no footer, no reference column: read exactly as before (" + same + " of " + n + ")");
    // a narration whose last word is a number at no one place (no column of references): never taken out
    const g = make(corpus(12, 9).map((t, i) => Object.assign({}, t, {ref: "", n: [t.n[0] + " " + (100000 + i * 7919) + "X".repeat(i % 5)].concat(t.n.slice(1))})), {noFoot: true, noHead: true}), w = await NEW.read(g.pages), b = await OFF.read(g.pages);
    ok(JSON.stringify(w) === JSON.stringify(b) && !w.error && w.rows.every(r => !r.ref), "numbers ending a narration, at no one place: left in the narration");
  }

  console.log("4b. a bank's name or a GSTIN no. ending a narration at a page's foot (review of 61954fea3)");
  {
    const ends = [{d: "05/11/26", n: ["NEFT CR-FAKE0000001-ORBIT FAKE HARDW", "ICICI BANK LIMITED"], ref: "0000011120260101", a: 1000, cr: true},
      {d: "05/11/26", n: ["IB GST PAYMENT CPIN 26110900000001", "GSTIN NO 09ZZZZZ0000Z1Z9", "ORBIT FAKE"], ref: "0000011120260102", a: 2000, cr: false}];
    for (const k of [0, 1]) for (const foot of [false, true]){
      const L3 = corpus(5, 13 + k); L3.push(ends[k]);
      const g = make(L3, {per: 6, noFoot: !foot}), p = NEW.lines(g.pages), last = p.rows[p.rows.length - 1];
      ok(last && last.narr === want(ends[k]) && last.ref === ends[k].ref, "the page's last line ends \"" + ends[k].n.slice(1).join(" / ") + "\"" + (foot ? ", the footer below" : ", no footer") + ": kept (\"" + (last && last.narr) + "\")");
    }
  }

  console.log("5. lines kept before the fix");
  {
    const foot = " HDFC BANK LIMITED Contents of this statement will be considered correct if no error is reported within 30 days of receipt of statement.";
    const head = " HDFC BANK LIMITED Page No .: 4 Account Branch : MADEUP NAGAR Address : 12, FAKE ROAD";
    const rows = [
      {id: 1, state: "ready", narr: "CASH DEPOSIT BY -NIMBUS MADEUP - ORBIT GAR 0000011120260001 DEN FAKE NAGAR" + foot},
      {id: 2, state: "attention", narr: "NEFT DR-FAKE0000001-ORBIT FAKE HARDWARE" + head},
      {id: 3, state: "sent", tally: {at: "x"}, narr: "UPI-PEBBLE INVENTED DAIRY" + foot},
      {id: 4, state: "intally", narr: "IMPS-123456789012-QUARTZ" + foot},
      {id: 5, state: "ready", narr: "ACH/HDFC BANK LIMITED/FAKE0000000000000001/0000000000001"},
      {id: 6, state: "suggested", narr: "INTEREST DEBITED TILL 30-NOV-2026 Page No .: 23 Statement of account Account Branch : MADEUP NAGAR"},
      {id: 7, state: "ready", narr: "UPI-PEBBLE 0000123456789012 HDFC BANK LIMITED"},
      {id: 8, state: "ready", narr: "NEFT CR-FAKE0000001-ORBIT-INVENTED BANK LIMITED"},
      {id: 9, state: "ready", postJob: "job-1", narr: "UPI-ORBIT" + foot}, {id: 10, state: "ready", checking: true, narr: "UPI-ORBIT" + foot},
      {id: 11, state: "ready", goneSent: {at: "?"}, narr: "UPI-ORBIT" + foot}, {id: 12, state: "ready", postError: "already sent from this computer on 01-Dec-2026, job abcdef12-0000", narr: "UPI-ORBIT" + foot}];
    const keep = JSON.parse(JSON.stringify(rows)), n = NEW.X.bankFootHeal(rows);
    ok(n === 3, "three lines not yet posted cut (" + n + ")");
    ok(rows[6].narr === keep[6].narr && rows[7].narr === keep[7].narr, "a narration ending with a bank's name, with or without a reference before it: left as it is (review of 61954fea3)");
    ok([8, 9, 10, 11].every(i => rows[i].narr === keep[i].narr), "a line on its way to Tally (its job, or a job named in its error), being checked there, or posted before from a deleted statement: never changed");
    ok(rows[0].narr === "CASH DEPOSIT BY -NIMBUS MADEUP - ORBIT GAR 0000011120260001 DEN FAKE NAGAR", "a Ready line: the footer and the bank's name before it cut off: \"" + rows[0].narr + "\"");
    ok(rows[1].narr === "NEFT DR-FAKE0000001-ORBIT FAKE HARDWARE", "a line to review: the next page's head cut off: \"" + rows[1].narr + "\"");
    ok(rows[5].narr === "INTEREST DEBITED TILL 30-NOV-2026", "\"Page No .: 23 Statement of account Account Branch\" cut off: \"" + rows[5].narr + "\"");
    ok(JSON.stringify(rows[2]) === JSON.stringify(keep[2]) && JSON.stringify(rows[3]) === JSON.stringify(keep[3]), "lines sent to Tally or in Tally never changed");
    ok(rows[4].narr === keep[4].narr, "a narration naming a bank left as it is");
    ok(NEW.X.bankFootHeal(rows) === 0, "a second time: nothing more to cut");
  }

  console.log(fails ? "\n" + fails + " FAILED" : "\nrun_bank_footer_narr: all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
