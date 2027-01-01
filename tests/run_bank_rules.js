// node tests/run_bank_rules.js — text bank-statement PDFs read exactly by each bank's own layout (BANK_RULES,
// app/src/lib/bankLayout.js), no line left out unsaid (unreadLines), the statement's figures checked (opening + credits
// - debits = closing), and the IFSC check (app/src/lib/ifsc.js, razorpay/ifsc's public list in assets/ifsc/IFSC.json).
// Made-up statements only (tests/bankrules_files.py, reportlab): real PDFs, read by the app's own pdf.js
// (assets/pdf.min.mjs) exactly as pdfTextPages reads them in the browser, then by readStatement, built from
// site-test/index.html (python3 build.py first). Checked:
//   1. each bank's statement (HDFC, SBI, ICICI, Axis, Kotak, PNB, Bank of Baroda, Yes, IDFC First): its rule reads every
//      line exactly (date, narration with its wrapped second line, withdrawal, deposit, balance), the account, IFSC,
//      opening and closing; every balance ties and the figures add up
//   2. readStatement on the upload path (the layout step loaded) reads every line of each exactly, whichever reader wins,
//      and says no line unread
//   3. first() takes the bank's rule reading when it ties and reads no fewer lines (over a reading that does not tie);
//      never one that does not tie, nor over a reading with more lines; headings no rule knows: no rule reading
//   4. a dated line whose amount is misprinted (no reader can take it) is said by unreadLines with its page and text,
//      never dropped unseen, and the line after it is held; a line left out of a reading is found the same way
//   5. a closing balance that does not agree with the lines: summaryOk false (flagged); one misprinted running balance:
//      that line held (balOk false)
//   7. an IFSC not in the list: typed, refused only by its shape (else saved, said, marked unverified); in a narration beside
//      an account number, kept unverified when its bank code is a bank's, left out when it is no bank's (a reference
//      number); SBI's "Balance as on" / "Available Balance as of" lines never said as unread
//   6. the IFSC check: real codes pass (numbered and lettered branches), a made-up branch, an unknown bank, a bad shape fail;
//      before the list is loaded only the shape is judged (null)
const fs = require("fs"), vm = require("vm"), path = require("path"), cp = require("child_process"), os = require("os");
const ROOT = path.join(__dirname, "..");
const HTML = process.env.TDSDESK_HTML || path.join(ROOT, "site-test", "index.html");
const s = fs.readFileSync(HTML, "utf8");
const i0 = s.indexOf('<script id="app-main">') + '<script id="app-main">'.length, JS = s.slice(i0, s.indexOf("</script>", i0));
const NAMES = ["NORM_CACHE", "normName", "normNameRaw", "gramsOf", "nameSim", "num", "r2", "MONTHS3", "MONTHS", "toDateObj", "fmtDate", "INR", "toIsoDate", "cellText", "bankAmount", "bankDate",
  "BANK_NAMES", "statementMeta", "rowsFromCells", "MONEY_TOKEN", "DATE_TOKEN", "splitPiece", "joinWrappedDateItems", "mergeWrapped", "TIME_TOKEN", "fixOcrNumber",
  "PLUS_TOKEN", "plusAmounts", "linesOut", "parseByLines", "checkBalances", "readStatement", "parsePdfStatement", "pdfTextPages", "isPdf", "isImage", "headerBand", "BANK_HDR", "classifyHeader",
  "assignColumn", "overlapOf", "NUMERIC_COLS", "joinCell", "joinDateYear", "joinWrappedDates", "scoreParse", "bankAmtOkValid", "sheetAsPages", "joinOcrWords", "findHeader",
  "BANK_FOOT", "BANK_NAME_LINE", "BANK_HEADS", "BANK_REF", "bankFoot", "bankFootCut", "BANK_FOOT_IN", "bankJobOf",
  "IFSC_RE", "ifscTyped", "NewLed"];
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const near = (a, b) => Math.abs((+a || 0) - (+b || 0)) <= 0.005;

(async () => {
  const pdfjs = await import(path.join(ROOT, "assets", "pdf.min.mjs"));
  pdfjs.GlobalWorkerOptions.workerSrc = path.join(ROOT, "assets", "pdf.worker.min.mjs");
  const BL = (await import(path.join(ROOT, "app", "src", "lib", "bankLayout.js"))).default;
  const Ifsc = (await import(path.join(ROOT, "app", "src", "lib", "ifsc.js"))).default;
  // the app's functions, by name, in a context of their own; pdf.js the real one
  const decl = []; { const re = /\n(?:async function|function|const|let|var|class) ([A-Za-z_$][\w$]*)/g; let m; while ((m = re.exec(JS))) decl.push({name: m[1], at: m.index}); }
  const ctx = {console, Intl, Math, JSON, Date, Set, Map, WeakMap, WeakSet, Array, Object, String, Number, RegExp, Promise, Error, isFinite, parseFloat, parseInt, setTimeout, clearTimeout, Uint8Array, ArrayBuffer, Infinity,
    window: {addEventListener(){}, pdfjsLib: pdfjs, loadBankLayout: async () => BL}, loadBankLayout: async () => BL, toast(){}, render(){}, ensurePdfJs: async () => {}, googleAvailable: () => false, claudeReady: () => false,
    bankErr: e => String(e && e.code || e), bankOv: async () => {}, parseScannedStatement: async () => { throw {code: "ocr_off"}; },
    openPdfDoc: async data => pdfjs.getDocument({data, isEvalSupported: false}).promise};
  ctx.globalThis = ctx; vm.createContext(ctx);
  const missing = [];
  const parts = NAMES.map(n => { const k = decl.findIndex(d => d.name === n); if (k < 0){ missing.push(n); return ""; } return JS.slice(decl[k].at, k + 1 < decl.length ? decl[k + 1].at : JS.length).replace(/\nif \(typeof globalThis[\s\S]*$/, "\n"); });
  vm.runInContext(parts.join("\n") + "\n;globalThis.__x = {" + NAMES.filter(n => !missing.includes(n)).join(",") + "};", ctx);
  const X = ctx.__x;
  // the layout step's free names (splitPiece, bankDate, ...) are the app's
  Object.assign(globalThis, X);
  if (missing.length) console.log("  (not in this build: " + missing.join(", ") + ")");

  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "bankrules-"));
  cp.execFileSync("python3", [path.join(__dirname, "bankrules_files.py"), dir]);
  const file = tag => { const b = fs.readFileSync(path.join(dir, tag + ".pdf")); return {name: tag + ".pdf", size: b.length, type: "application/pdf", arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.length)}; };
  const truth = tag => JSON.parse(fs.readFileSync(path.join(dir, tag + ".json"), "utf8"));
  const same = (rows, T, narr) => rows.length === T.lines.length && T.lines.every((t, i) => { const r = rows[i]; return r && r.date === t.date && near(r.debit, t.debit) && near(r.credit, t.credit) && near(r.balance, t.balance) && (!narr || r.narr === t.narr); });
  const firstMiss = (rows, T) => { const i = T.lines.findIndex((t, k) => { const r = rows[k]; return !(r && r.date === t.date && near(r.debit, t.debit) && near(r.credit, t.credit) && near(r.balance, t.balance) && r.narr === t.narr); }); return i < 0 ? "" : " (line " + (i + 1) + ": read " + JSON.stringify(rows[i] && {d: rows[i].date, n: rows[i].narr, dr: rows[i].debit, cr: rows[i].credit, b: rows[i].balance}) + ", printed " + JSON.stringify(T.lines[i]) + ")"; };
  const BANKS = ["hdfc", "sbi", "icici", "axis", "kotak", "pnb", "bob", "yes", "idfc"];

  console.log("1. each bank's rule reads its statement exactly");
  for (const b of BANKS){
    const T = truth(b), pages = await X.pdfTextPages(file(b)), p = BL.ruleRead(pages);
    if (!p){ ok(false, b + ": no rule took it"); continue; }
    const rows = p.rows.map(r => Object.assign({}, r)), meta = Object.assign({}, p.meta), chk = X.checkBalances(rows, meta);
    ok(same(rows, T, true), b + ": " + rows.length + " of " + T.lines.length + " lines exact, narrations whole" + firstMiss(rows, T));
    ok(p.how.includes(T.bank) && meta.ifsc === T.ifsc && near(meta.opening, T.opening) && near(meta.closing, T.closing) && /^9900/.test(meta.acct || ""), b + ": " + p.how + "; IFSC " + meta.ifsc + ", account " + meta.acct + ", opening " + meta.opening + ", closing " + meta.closing);
    ok(chk.bad === 0 && chk.summaryOk === true, b + ": every balance ties, opening + credits - debits = closing");
  }

  console.log("2. readStatement on the upload path reads each exactly and says no line unread");
  for (const b of BANKS){
    const T = truth(b);
    let p; try { p = await X.readStatement(file(b), null, null, {ask: 1}); } catch (e){ ok(false, b + ": " + (e && e.code)); continue; }
    ok(same(p.rows, T, true), b + ": " + p.rows.length + " lines by \u201c" + p.method + "\u201d" + firstMiss(p.rows, T));
    ok(Array.isArray(p.unreadLines) && p.unreadLines.length === 0 && !p.rows.unread, b + ": no line unread");
    ok(p.rule === T.bank, b + ": read by the bank's rule (narrations whole)");
  }

  console.log("3. first(): the bank's rule reading, when it ties and reads no fewer lines");
  { const pages = await X.pdfTextPages(file("hdfc")), T = truth("hdfc");
    const poor = {rows: T.lines.map(t => ({date: t.date, debit: t.debit, credit: t.credit, balance: t.balance + 7, narr: ""})), meta: {}};
    const l = BL.first(poor, pages, {ask: 1}, {});
    ok(l && same(l.rows, T, true) && /HDFC Bank/.test(l.how), "a reading that does not tie -> " + (l ? l.how : "none"));
    const good = BL.ruleRead(pages), last = good.rows[good.rows.length - 1];
    const more = {rows: good.rows.concat([{date: last.date, debit: 1, credit: 0, balance: last.balance - 1, narr: "X"}]), meta: good.meta};
    ok(BL.first(more, pages, {ask: 1}, {}) === null, "a reading that ties with more lines than the rule's is never replaced");
    const off = await X.pdfTextPages(file("bal_off"));
    ok(BL.first(poor, off, {ask: 1}, {}) === null, "a rule reading whose balance does not tie is not taken");
    const other = await X.pdfTextPages(file("unknown"));
    ok(BL.ruleRead(other) === null, "headings no rule knows: no rule reading (the readers and the marking step, as before)"); }

  console.log("4. no line left out unsaid");
  { const T = truth("unread"), p = await X.readStatement(file("unread"), null, null, {ask: 1}), u = p.unreadLines || [];
    ok(u.length === 1 && u[0].page === 1 && u[0].text.includes(T.lines[12].narr.slice(0, 12)), "an amount misprinted (its last digit a letter): the line said as unread (" + JSON.stringify(u) + ")");
    ok(p.rows.length >= T.lines.length - 1, "the other " + (T.lines.length - 1) + " lines read (" + p.rows.length + " by " + p.method + ")");
    const rows = p.rows.map(r => Object.assign({}, r)), c = X.checkBalances(rows, Object.assign({}, p.meta));
    ok(c.bad >= 1, "and it is held, never passed: the balances do not follow (" + c.bad + " held)");
    const pages = await X.pdfTextPages(file("icici")), r = BL.ruleRead(pages);
    const cut = {rows: r.rows.filter((x, i) => i !== 4 && i !== 25), meta: r.meta}, v = BL.unreadLines(cut, pages);
    ok(v.length === 2 && v[0].page === 1 && v[1].page === 2, "two lines left out of a reading: both found (" + v.map(x => "p" + x.page + " " + x.text.slice(0, 40)).join(" | ") + ")");
    ok(BL.unreadLines(r, pages).length === 0, "the whole reading: none (the opening, closing and period lines are no lines)"); }

  console.log("5. the statement's figures checked");
  { const p = await X.readStatement(file("closing_off"), null, null, {ask: 1}), rows = p.rows.map(r => Object.assign({}, r)), c = X.checkBalances(rows, Object.assign({}, p.meta));
    ok(c.summaryOk === false && c.bad === 0, "closing printed 500.00 off: summaryOk false, the statement flagged");
    const q = await X.readStatement(file("bal_off"), null, null, {ask: 1}), r2 = q.rows.map(r => Object.assign({}, r)), d = X.checkBalances(r2, Object.assign({}, q.meta));
    ok(d.bad >= 1 && r2[9].balOk === false, "one running balance misprinted: held (" + d.bad + " held, line 10 balOk " + r2[9].balOk + ")"); }

  console.log("6. the IFSC check");
  ok(Ifsc.check("HDFC0000001") === null && Ifsc.check("hdfc0000001") === null && Ifsc.check("HDFC000001") === false && Ifsc.check("ABCD1234567") === false, "before the list: the shape only (null), a bad shape false");
  Ifsc.use(JSON.parse(fs.readFileSync(path.join(ROOT, "assets", "ifsc", "IFSC.json"), "utf8")));
  ok(Ifsc.check("HDFC0000001") === true && Ifsc.check(" barb0aambur ") === true && Ifsc.check("IDFB0010201") === true && Ifsc.check("PUNB0001000") === true, "real codes pass (numbered and lettered branches, any case)");
  ok(Ifsc.check("HDFC0000066") === false && Ifsc.check("ZZZZ0000001") === false && Ifsc.check("BARB0NOSUCH") === false && Ifsc.check("") === false, "a made-up branch, an unknown bank, no code: false");
  for (const b of BANKS) { const T = truth(b); if (Ifsc.check(T.ifsc) !== true) ok(false, "the made-up statement's IFSC is a real branch's: " + T.ifsc); }

  console.log("7. an IFSC the list does not have: kept and marked unverified, never dropped unseen; refused only by its shape");
  ok(Ifsc.verdict("HDFC0000001") === "ok" && Ifsc.verdict("HDFC0000066") === "branch" && Ifsc.verdict("ZZZZ0000001") === "bank" && Ifsc.verdict("HDFC000001") === "bad", "verdict: ok / branch (a new branch) / bank (no bank of that code) / bad (shape)");
  ctx.window.Ifsc = Ifsc;
  const ty = c => X.ifscTyped(c);
  ok(ty("HDFC0000066").err === undefined && ty("HDFC0000066").unverified === true && /saved/.test(ty("HDFC0000066").warn || ""), "typed, a branch the list lacks: saved, said, marked unverified (" + (ty("HDFC0000066").warn || "") + ")");
  ok(ty("NEWB0000001").err === undefined && ty("NEWB0000001").unverified === true, "typed, a bank the list lacks (a new bank): saved, marked unverified");
  ok(!!ty("HDFC000001").err && !!ty("HDF00000001").err, "typed, a wrong shape: refused (" + ty("HDFC000001").err + ")");
  ok(!ty("hdfc0000001").err && !ty("hdfc0000001").warn && !ty("").err, "typed, a real one (any case) or none: nothing said");
  const bo = narr => X.NewLed.bankOf({narr, dec: {utr: ""}});
  const a = bo("NEFT CR-HDFC0000066-NIMBUS MADEUP AGENCIES-50100012345678");
  ok(a.acNo === "50100012345678" && a.ifsc === "HDFC0000066" && a.ifscUnverified === true, "narration: a known bank's new branch beside an account number: both kept, unverified (" + JSON.stringify(a) + ")");
  const r = bo("NEFT CR-NEFT0012345X-NIMBUS MADEUP AGENCIES-50100012345678");
  ok(r.acNo === "" && r.ifsc === "", "narration: an IFSC-shaped word of no bank's code (a reference number): left out as before (" + JSON.stringify(r) + ")");
  const g = bo("NEFT CR-HDFC0000001-NIMBUS MADEUP AGENCIES-50100012345678");
  ok(g.acNo === "50100012345678" && g.ifsc === "HDFC0000001" && !g.ifscUnverified, "narration: a real IFSC: kept, not marked");
  { const sb = await X.readStatement(file("sbi"), null, null, {ask: 1});
    ok((sb.unreadLines || []).length === 0, "SBI's \u201cBalance as on\u201d and \u201cAvailable Balance as of\u201d lines (a date and an amount each) are not said as unread (" + JSON.stringify(sb.unreadLines) + ")");
    const sp = await X.pdfTextPages(file("sbi")), t = sp.map(p => p.items.map(i => i.s).join(" ")).join(" ");
    ok(/Balance as on/.test(t) && /Available Balance as of/.test(t), "(the SBI statement prints both)"); }

  console.log(fails ? "\nrun_bank_rules: " + fails + " FAILED" : "\nrun_bank_rules: all passed");
  process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
