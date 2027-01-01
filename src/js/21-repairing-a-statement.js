/* ================================================================== */
/* Repairing a statement: read again only the pages whose lines do    */
/* not fit the running balance, and merge without making duplicates.  */
/* ================================================================== */
function breakRows(){ const b = B(); return b ? b.rows.filter(r => r.balOk === false) : []; }
function pagesToFix(rows){
  const b = B(), out = new Set();
  rows.forEach(r => {
    const i = b.rows.indexOf(r);
    [r, b.rows[i - 1], b.rows[i + 1]].forEach(x => { if (x && x.page) out.add(x.page); });
  });
  return Array.from(out).sort((a, c) => a - c);
}
async function readPagesAgain(file, pages, force, progress){
  if (force === "claude") return (await claudeStatement(file, progress, pages)).rows;
  const all = await statementImages(file);
  const picked = pages.map(n => ({canvas: all[n - 1], page: n})).filter(x => x.canvas);
  const out = [];
  for (let i = 0; i < picked.length; i++){
    if (progress) progress((force === "google" ? "Google OCR: page " : "Reading page ") + picked[i].page);
    const src = cropCanvas(picked[i].canvas, 0, 0, picked[i].canvas.width, picked[i].canvas.height);
    if (force !== "google") enhanceCanvas(src);
    const words = (force === "google" ? await googleWords(src, true) : await ocrWords(src))
      .filter(w => (w.conf == null || w.conf > 20) && String(w.s).trim())
      .map(w => ({s: fixOcrNumber(String(w.s).trim()), x: w.x, y: src.height - w.y - w.h, w: w.w, h: w.h}));
    out.push({items: words, page: picked[i].page});
  }
  const byHead = parseByHeadings(out), byLine = parseByLines(out.map(p => ({items: joinOcrWords(p.items), page: p.page})));
  const pick = [byHead, byLine].filter(Boolean).sort((a, c) => (c.rows || []).length - (a.rows || []).length)[0];
  return (pick && pick.rows) || [];
}
// Put back only what belongs in each gap: the re-read lines between the last balance that was right
// and the next one, in the order they are printed. Nothing else is touched.
function spliceMissing(rows, found, accId, keys, opening){
  const fpOf = r => [accId, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|");
  const near = (a, b2) => a != null && b2 != null && Math.abs(num(a) - num(b2)) <= 0.011;
  const have = new Set(rows.map(r => r.fp || fpOf(r)));
  const out = rows.slice();
  const added = [];
  for (let i = out.length - 1; i >= 0; i--){
    if (out[i].balOk !== false) continue;
    const prevBal = i > 0 ? out[i - 1].balance : (opening == null ? null : opening);
    const curBal = out[i].balance;
    if (prevBal == null || curBal == null) continue;
    const a = found.findIndex(c => near(c.balance, prevBal));
    const bIdx = found.findIndex((c, k) => k > a && near(c.balance, curBal));
    if (a < 0 || bIdx <= a) continue;
    const middle = found.slice(a + 1, bIdx).filter(c => {
      if (!c.date || (!c.debit && !c.credit)) return false;
      const fp = fpOf(c);
      if (have.has(fp) || (keys && keys[fp])) return false;
      have.add(fp); c.fp = fp; return true;
    });
    if (!middle.length) continue;
    out.splice(i, 0, ...middle);
    added.push(...middle);
  }
  return {rows: out, added};
}
// (next-dash-words-tests) what is still not right with a statement whose lines all fit: never "Every line fits" beside it
function stmtStill(sumOk, cut){ return (sumOk === false ? " The statement\u2019s opening and closing do not agree with its lines." : "") + (cut ? " Some pages were not read." : ""); }
async function fixBreaks(force){
  const b = B(), st = curStmt();
  if (!b || !st) return;
  const bad = breakRows();
  const okN = b.rows.filter(r => r.amtOk && r.balOk !== false).length;
  if (!bad.length){ toast(okN ? "No line is held now: " + okN + (okN === 1 ? " line was" : " lines were") + " checked by a person and still do" + (okN === 1 ? "es" : "") + " not follow the running balance." + stmtStill(st.summaryOk, st.cut) : stmtStill(st.summaryOk, st.cut) ? "No line is held now." + stmtStill(st.summaryOk, st.cut) : "Every line already fits the running balance."); return; }
  const file = S.files["st:" + st.id];
  if (!file){ b.fixWant = force || "claude"; toast("Choose " + st.fileName + " again so those pages can be read."); const el = document.getElementById("bankIn"); if (el) el.click(); return; }
  const pages = pagesToFix(bad);
  if (!pages.length){ toast("These lines do not say which page they came from. Upload the statement again to repair it."); return; }
  const was = bad.length;
  b.busy = "Reading " + pages.length + " page" + (pages.length === 1 ? "" : "s") + " again (" + (force === "claude" ? "Claude" : force === "google" ? "Google OCR" : "free") + ")\u2026"; render();
  try {
    const found = await readPagesAgain(file, pages, force, m => { b.busy = m + "\u2026"; render(); });
    const keys = (await BankDB.get("keys:" + b.cid)) || {};
    const before = b.rows.slice();
    const merged = spliceMissing(before, found, st.acctId, keys, st.opening);
    if (!merged.added.length){ b.busy = ""; toast("Nothing new was found on " + (pages.length === 1 ? "that page" : "those pages") + ". The missing entries may not be printed there."); render(); return; }
    merged.added.forEach((r, i) => Object.assign(r, {id: st.id + "-fix" + Date.now() + "-" + i, dec: decodeNarr(r.narr, CO(b.cid).name), state: "attention", ledger: "", userSet: false}));
    const chkNew = checkBalances(merged.rows.map(r => r), {opening: st.opening, closing: st.closing});
    if (chkNew.bad >= was){
      b.busy = ""; render();
      toast("Those pages were read again but the balances did not improve (" + chkNew.bad + " still do not fit). Nothing was changed.");
      return;
    }
    b.rows = merged.rows; b.rowsOf = st.id;
    merged.added.forEach(r => { keys[r.fp] = st.id; });
    checkBalances(b.rows, {opening: st.opening, closing: st.closing});
    st.n = b.rows.length; st.totDr = chkNew.totDr; st.totCr = chkNew.totCr; st.summaryOk = chkNew.summaryOk; st.badRows = chkNew.bad; st.okRows = chkNew.okRows || 0; st.gapRows = chkNew.gaps || 0; st.fixedRows = chkNew.fixed;
    st.counts = {attention: b.rows.filter(r => r.state === "attention").length};
    await BankDB.set("stmt:" + b.cid + ":" + st.id, b.rows);
    await BankDB.set("keys:" + b.cid, keys);
    saveBank({rows: true, stmts: true});
    b.busy = ""; render();
    toast(merged.added.length + " line" + (merged.added.length === 1 ? "" : "s") + " added from " + pages.length + " page" + (pages.length === 1 ? "" : "s") + ". " +
      (chkNew.bad ? chkNew.bad + " line" + (chkNew.bad === 1 ? "" : "s") + " still do not fit." : chkNew.okRows ? "No line is held now; " + chkNew.okRows + " checked by a person still do" + (chkNew.okRows === 1 ? "es" : "") + " not follow the running balance." : stmtStill(chkNew.summaryOk, st.cut) ? "No line is held now." : "Every line now fits the running balance.") + stmtStill(chkNew.summaryOk, st.cut));
  } catch (e){
    b.busy = ""; render();
    toast("Could not read those pages: " + errCopy(e && e.code));
  }
}

// Claude reads the pages as images and lists the transactions. Used when asked, or when nothing else could read the file.
// The owner's credit: checked before reading without charging (bankClaudeCovers); each page paid only once Claude has read
// it and its lines are kept; a page Claude fails on, or credit running out, ends the reading with the pages not read said
// (file.cut.img, as for the 60-page limit), keeping what was read. o.gate: the first page with lines (page 1, else page 2,
// a cover page first) must be a statement's, or nothing more is read. Each line must carry its balance (needBal).
async function claudeStatement(file, progress, onlyPages, o){
  o = o || {};
  if (!claudeReady()) throw {code: "no_engine"};
  await bankOv();
  const all = await statementImages(file);
  const canvases = onlyPages && onlyPages.length ? onlyPages.map(n => all[n - 1]).filter(Boolean) : all, n = canvases.length;
  if (bankClaudeCovers(n) === false) throw {code: "no_credit", pages: n};
  const rows = [], meta = {}, total = file.cut && file.cut.img ? file.cut.img[1] : n;
  const stop = (i, why) => { if (!onlyPages){ (file.cut = file.cut || {}).img = [i, total, why]; } };
  // (the pages paid so far go with every way out, so a reading that kept nothing says what was charged)
  let gateOk = !o.gate, paid = 0;
  const out = (e, k) => Object.assign(e && typeof e === "object" ? e : {code: "error", message: String(e)}, {paid, page: k});
  for (let i = 0; i < n; i++){
    const pageNo = onlyPages && onlyPages.length ? onlyPages[i] : i + 1;
    if (progress) progress("Claude is reading page " + (i + 1) + " of " + n + " (page " + pageNo + " of the statement)\u2026");
    const img = await imgBlob(canvases[i], "page");
    const prompt = "This is page " + (i + 1) + " of a bank statement. List every transaction row in the table, in the order printed.\n" +
      "Reply with only JSON: {\"account\":\"\",\"opening\":null,\"closing\":null,\"rows\":[{\"date\":\"YYYY-MM-DD\",\"narration\":\"\",\"withdrawal\":0,\"deposit\":0,\"balance\":0}]}\n" +
      "Rules: one entry per printed transaction; keep the narration on one line, joining text that wraps; withdrawal and deposit are numbers without commas, 0 when empty; balance is the running balance printed on that row; dates as YYYY-MM-DD; do not invent rows; opening and closing only if printed on this page.";
    let j = {};
    try { j = await claudeRead(prompt, [img], false) || {}; }
    catch (e){ if (!rows.length) throw out(e, i + 1); stop(i, "claude"); break; }
    // paid now that it is read; no credit: this page is not kept (nor paid), the reading ends with what was read
    // (charge.why: the account's reason; only "low_balance" is credit running out)
    if (!(await charge("bills", 1, file.name, "Statement page read by Claude"))){
      const low = (charge.why || "low_balance") === "low_balance";
      if (!rows.length) throw out(low ? {code: "no_credit", pages: n - i, after: i} : {code: "charge_off", why: charge.why}, i + 1);
      stop(i, low ? "credit" : "off:" + charge.why); break;
    }
    paid++;
    const got = [];
    [].concat(j.rows || []).forEach(r => {
      const d = bankDate(String(r.date || ""));
      if (!d) return;
      const deb = num(r.withdrawal), cre = num(r.deposit);
      if (!deb && !cre) return;
      got.push({date: d, page: pageNo, narr: String(r.narration || "").replace(/\s+/g, " ").trim(), debit: deb, credit: cre, balance: r.balance == null || r.balance === "" ? null : num(r.balance), needBal: true});
    });
    // the first page's opening (only when that page prints one: a later page's is a brought-forward balance), the last
    // page's closing (a closing printed on every page is carried forward)
    if (j.account && !meta.acct) meta.acct = String(j.account);
    if (i === 0 && j.opening != null && j.opening !== "") meta.opening = num(j.opening);
    if (j.closing != null && j.closing !== "") meta.closing = num(j.closing);
    if (!gateOk){ if (o.gate(got)) gateOk = true; else if (i >= 1 || got.length) throw out({code: "not_statement"}, i + 1); }
    rows.push(...got);
  }
  const m = statementMeta([meta.acct ? "Account number " + meta.acct : ""].concat(meta.opening != null ? ["Opening balance " + meta.opening.toFixed(2)] : [], meta.closing != null ? ["Closing balance " + meta.closing.toFixed(2)] : []));
  return {rows, meta: m, cut: (file.cut || {}).img || null, paid};
}
async function readStatement(file, progress, force, opts){
  const diag = {file: file.name, size: file.size, tried: []};
  // the pages left unread (statementImages: over 60 pages; pdfTextPages: over 400), for the reader chosen
  file.cut = null;
  // (a text PDF read on the upload path: the printed lines with a date and an amount that no line read stands for, said as
  // lines FinCom could not read, never dropped unseen: BankLayout.unreadLines, app/src/lib/bankLayout.js)
  const done = () => { best.p.method = best.method; best.p.diag = diag; best.p.cut = (file.cut || {})[/OCR|Claude/.test(best.method) ? "img" : "txt"] || null;
    if (BL && pages && /^PDF/.test(best.method)) try { best.p.unreadLines = diag.unreadLines = BL.unreadLines(best.p, pages); } catch (e){ diag.unreadErr = String((e && e.message) || e); }
    return best.p; };
  const note = (method, p, err) => diag.tried.push({method, rows: p && p.rows ? p.rows.length : 0, score: scoreParse(p), error: err ? bankErr(err) : ""});
  let best = null, pages = null, BL = null;
  // the heading-free reader with the page given its turn as it goes (FINCOM-APP-STAGING-1J): the same lines
  const byLines = pages => typeof parseByLines.async === "function" ? parseByLines.async(pages) : parseByLines(pages);
  const consider = (method, p) => { const sc = scoreParse(p); note(method, p); if (sc > 0 && (!best || sc > best.score)) best = {p, score: sc, method}; };
  if (force === "claude"){
    // (every reading of Claude's adds up, or is not taken: bankClaudeOk, src/js/96-bank-overlap.js)
    // (pages charged and nothing kept: said with the count, bankClaudeWords)
    try { await bankOv(); const p = await claudeStatement(file, progress); if (bankClaudeOk(p)) consider("Claude read the pages", p); else { note("Claude read the pages: they do not add up", p); Object.assign(diag, {claudeNo: "sum", claudePaid: p.paid}); } }
    catch (e){ note("Claude", null, e); if (!(e && e.paid) || /^(no_credit|charge_off)$/.test(e.code)) throw Object.assign({diag}, e); Object.assign(diag, {claudeNo: e.code === "not_statement" ? e.code : "error", claudePaid: e.paid, claudePage: e.page}); }
    if (best) return done();
  }
  const isSheet = /\.(xlsx|xls|xlsm|csv|txt)$/i.test(file.name);
  const isImg = isImage(file);
  if (isSheet){
    let grids = [];
    try { grids = await gridsFromSheet(file); } catch (e){ note("Excel/CSV", null, e); }
    // what the file looks like, for the words of its answer only (bankLook, src/js/96-bank-upload-say.js): never for what is read
    if (typeof bankLook === "function") bankLook(diag, [].concat(...grids.map(sheetAsPages)), true);
    try { consider("Excel/CSV with headings", await parseSheetStatement(file)); } catch (e){ note("Excel/CSV with headings", null, e); }
    // headings not known by name: FinCom's AI reads the columns, once for this client and layout (app/src/lib/aiColumns.js)
    if (!best && grids.length) try { consider("Excel/CSV, columns read once by FinCom's AI", await registersLoad().then(() => AiCols.bank(grids))); } catch (e){ note("Excel/CSV, columns by AI", null, e); if (e && e.head) diag.head = e.head; }
    for (let i = 0; i < grids.length; i++){ try { consider("Excel/CSV without headings (sheet " + (i + 1) + ")", await byLines(sheetAsPages(grids[i]))); } catch (e){ note("Excel/CSV without headings", null, e); } }
    diag.sample = grids[0] ? grids[0].slice(0, 12).map(r => r.map(cellText).filter(Boolean).join(" | ")) : [];
  } else if (isPdf(file) || isImg){
    if (!isImg){
      try { consider("PDF with headings", await parsePdfStatement(file)); }
      catch (e){ note("PDF with headings", null, e); if (e && (e.code === "pdf_password" || e.code === "pdf_broken")) { diag.fatal = e.code; throw Object.assign({diag}, e); } }
      try {
        pages = await pdfTextPages(file);
        diag.pages = pages.length; diag.textChars = pages.reduce((a, p) => a + p.items.reduce((b, it) => b + it.s.length, 0), 0);
        diag.sample = pages[0] ? pages[0].items.slice(0, 40).map(it => it.s) : [];
        if (typeof bankLook === "function" && diag.textChars >= 50) bankLook(diag, pages);
        if (diag.textChars >= 50) consider("PDF without headings", await byLines(pages));
        // columns marked, or a layout learned for a reading that does not tie (app/src/lib/bankLayout.js)
        if (diag.textChars >= 50 && opts && (opts.ask || opts.layout) && typeof window === "object" && window.loadBankLayout) BL = await loadBankLayout().catch(() => null);
        const l = BL && BL.first(best && best.p, pages, opts, diag); if (l){ best = {p: l, method: l.how}; return done(); }
      } catch (e){ note("PDF without headings", null, e); }
    }
    if (!best || best.score < 3){                 // no text, or text whose layout the readers could not follow
      try {
        const ocrPages = await parseScannedStatement(file, progress);
        diag.ocrWords = ocrPages.reduce((a, p) => a + p.items.length, 0);
        if (typeof bankLook === "function") bankLook(diag, ocrPages);
        diag.sample = diag.sample && diag.sample.length ? diag.sample : (ocrPages[0] ? ocrPages[0].items.slice(0, 40).map(it => it.s) : []);
        try { consider("OCR with headings", parseByHeadings(ocrPages)); } catch (e){ note("OCR with headings", null, e); }
        try { consider("OCR without headings", await byLines(ocrPages.map(p => ({items: joinOcrWords(p.items)})))); } catch (e){ note("OCR without headings", null, e); }
      } catch (e){ note("OCR", null, e); }
    }
    if (force === "google" || ((!best || best.score < 3) && googleAvailable())){
      // asked for Google: Google itself; else the gateway may read it on FinCom's Mumbai server first, and a Mumbai reading
      // that gives no usable statement is asked again of Google itself, once
      try {
        await googleThenForced(async forced => {
          const gPages = await parseScannedStatement(file, progress, "google", forced || force === "google");
          const who = gPages.via === "mumbai" ? "Mumbai OCR" : "Google OCR";
          diag.googleWords = gPages.reduce((a, p) => a + p.items.length, 0);
          try { consider(who + " with headings", parseByHeadings(gPages)); } catch (e){ note(who + " with headings", null, e); }
          try { consider(who + " without headings", await byLines(gPages.map(p => ({items: joinOcrWords(p.items)})))); } catch (e){ note(who + " without headings", null, e); }
          return {via: gPages.via, ok: !!best && best.score >= 3};
        });
      } catch (e){ note("Google OCR", null, e); }
    }
    // none ties: ask for the columns once
    if (BL && !force) BL.judge(best && best.p, pages, file, diag, opts);
  } else throw {code: "bank_type", diag};
  // no other reader gave a reading: Claude reads the pages by itself, last, for a statement uploaded by hand on the Bank
  // page, once a file (bankClaudeLast, src/js/96-bank-overlap.js); a sheet is not sent: FinCom's AI read its columns above
  if (!best && opts && opts.claudeLast && force !== "claude" && !isSheet && claudeReady()){ await bankOv(); await bankClaudeLast(file, progress, opts.hash, consider, note, diag); if (best) best.p.claudeLast = true; }
  if (!best) throw {code: "bank_unreadable", diag};
  return done();
}
async function pdfTextPages(file){
  await ensurePdfJs();
  const pdf = await openPdfDoc(new Uint8Array(await file.arrayBuffer()));
  const pages = [];
  if (pdf.numPages > 400) (file.cut = file.cut || {}).txt = [400, pdf.numPages];
  for (let p = 1; p <= Math.min(pdf.numPages, 400); p++){
    if (typeof upStep == "function") await upStep("check", p, Math.min(pdf.numPages, 400));
    const pg = await pdf.getPage(p), tc = await pg.getTextContent();
    pages.push({w: (pg.view || [])[2], items: (tc.items || []).filter(it => it.str && it.str.trim()).map(it => ({s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8}))});
  }
  return pages;
}
function bankReport(err){
  const d = (err && err.diag) || {};
  return ["FinCom bank statement report", "Version: " + APP_VERSION, "Browser: " + navigator.userAgent, "Storage: " + BankDB.mode,
    "File: " + (d.file || "") + " (" + Math.round((d.size || 0) / 1024) + " KB)", "Problem: " + bankErr(err),
    "PDF pages: " + (d.pages == null ? "—" : d.pages) + " · text characters: " + (d.textChars == null ? "—" : d.textChars) + (d.ocrWords != null ? " · OCR words: " + d.ocrWords : ""),
    "Readers tried:", ...(d.tried || []).map(t => "  " + t.method + ": " + t.rows + " rows, score " + t.score + (t.error ? " — " + t.error : "")),
    ...(d.unreadLines && d.unreadLines.length ? ["Lines not read: " + d.unreadLines.length, ...d.unreadLines.slice(0, 20).map(u => "  page " + u.page + ": " + String(u.text).slice(0, 120))] : []),
    "Start of the file:", ...((d.sample || []).slice(0, 40).map(s => "  " + String(s).slice(0, 120)))].join("\n");
}

/* ---------- checks: running balance, order, direction: checkBalances, src/js/22-bank-guards.js ---------- */
/* ---------- narrations ---------- */
// NORM_CACHE, normName, gramsOf, normNameRaw, nameSim: server/_shared/gst3b.js (shared with the gst-run function)
const NARR_STRIP = /\b(UPI|NEFT|RTGS|IMPS|MMT|P2A|P2M|DR|CR|TRF|TRANSFER|TO|BY|FROM|INB|IB|CHQ|CHEQUE|PAID|DEP|DEPOSIT|CLG|CLEARING|ACH|NACH|ECS|PAYMENT|PAY|SENT|RECEIVED|REF|UTR|NA|NO|OTHERS|OTHER|INR|RS|MICR|CTS|INWARD|OUTWARD|RETURN|REV|REVERSAL|FUND|FT|BIL|ONL|MB|NET|BANKING|MOBILE|SI|INFT|INF|POS|BRN)\b/gi;
const IFSC_RE = /^[A-Z]{4}0[A-Z0-9]{6}$/;
// a typed IFSC (the new-ledger dialog): refused only when its shape is wrong; a right-shaped one the list does not have (a
// new branch or a new bank: the list lags the RBI's) is saved, said and marked unverified (app/src/lib/ifsc.js: verdict)
function ifscTyped(code){
  const c = String(code || "").trim().toUpperCase();
  if (!c) return {};
  if (!IFSC_RE.test(c)) return {err: "The IFSC does not look right: 4 letters, a 0, then 6 letters or digits."};
  const v = window.Ifsc && window.Ifsc.verdict ? window.Ifsc.verdict(c) : "";
  return v === "branch" || v === "bank" ? {unverified: true, warn: "IFSC " + c + " is not in the RBI\u2019s list FinCom has" + (v === "bank" ? " (no bank with the code " + c.slice(0, 4) + ")" : "") + ": saved as unverified. Check it against a cheque or the bank\u2019s letter."} : {};
}
function decodeNarr(n, clientName){
  const t = String(n || "").replace(/\s+/g, " ").replace(/\bUP[1l|I][1l|]?\//g, "UPI/").replace(/\bUP[1l|]-/g, "UPI-").trim(), u = t.toUpperCase();
  let mode = "OTHER";
  if (/\bUPI\b/.test(u)) mode = "UPI";
  else if (/\bNEFT\b/.test(u)) mode = "NEFT";
  else if (/\bRTGS\b/.test(u)) mode = "RTGS";
  else if (/\bIMPS\b|\bMMT\b/.test(u)) mode = "IMPS";
  else if (/\b(NACH|ACH|ECS)\b/.test(u)) mode = "NACH";
  else if (/\b(ATM|ATW|NWD|CASH\s*WDL|CASH\s*WITHDRAWAL|SELF)\b/.test(u)) mode = "ATM";
  else if (/\b(CASH\s*DEP|BY\s*CASH|CDM|CASH\s*DEPOSIT)\b/.test(u)) mode = "CASH";
  else if (/\b(CHQ|CHEQUE|CLG|CLEARING|CTS)\b/.test(u)) mode = "CHQ";
  else if (/(CHRG|CHARGE|\bSMS\b|\bAMC\b|\bFEES?\b|COMMISSION|\bGST\b\s*(ON|@)|MIN\s*BAL|NON\s*MAINT|CONSOLIDATED\s*CHARGES)/.test(u)) mode = "CHARGES";
  else if (/\b(POS|ECOM|VPS|DEBIT\s*CARD|DC\s*INTL)\b/.test(u)) mode = "CARD";
  else if (/\b(INT\.?\s*(PD|CR|PAID|CREDIT|COLL)|INTEREST)\b/.test(u)) mode = "INTEREST";
  else if (/\b(TRF|TRANSFER|FT|INB|INFT|NET\s*BANKING)\b/.test(u)) mode = "TRANSFER";
  const upiTok = t.split(/[\/\s*|:]+/).find(x => /@[a-z]{2,}/i.test(x)) || "";
  const upi = ((upiTok.split("-").find(x => /@[a-z]{2,}/i.test(x)) || "").match(/[a-z0-9._]{2,}@[a-z]{2,}/i) || [""])[0].toLowerCase();
  const chq = (u.match(/(?:CHQ|CHEQUE|CLG)\s*(?:NO\.?|PAID|DEP|DEPOSIT)?\s*[:\-]?\s*(\d{6})\b/) || [])[1] || "";
  const utr = (u.match(/\b([A-Z]{4}[RNH0-9][0-9A-Z]{9,17}|\d{12})\b/) || [])[1] || "";
  const clientKey = normName(clientName).replace(/ /g, "");
  // a dash right after a letter splits too (written as "|" first, unless a space follows, which the "- " rule takes: Safari before 16.4 cannot read a look-behind; the parts are trimmed)
  const parts = t.replace(/([A-Za-z])-(?!\s)/g, "$1|").split(/[\/*:|]+|\s*-\s+|\s+-\s*|-(?=[A-Za-z])|\s{2,}/).map(s => s.trim()).filter(Boolean);
  const bankWords = /^(?:(?:[a-z]+\s+)?bank(?:\s+(?:ltd|limited|of\s+\w+))?|hdfc|icici|sbi|axis|kotak|yes|idfc(?:\s+first)?|indusind|paytm(?:\s+payments)?|state\s+bank\s+of\s+india|punjab\s+national|canara|federal|rbl)(?:\s+bank)?$/i;
  // HDFC names the party by its place (25-Oct-2026: "NETBANK, MUM", the channel and city, was read as the party):
  // NEFT/RTGS DR|CR-<IFSC>-<party>-, IMPS-<ref>-<party>-, UPI-<party>-<vpa>
  const hd = ((t.match(/^(?:(?:NEFT|RTGS) ?[DC]R-[A-Z]{4}0[A-Z0-9]{6}|IMPS-\d{6,}|UPI)-([^-@\/]+?)-/i) || [])[1] || "").trim();
  let name = /[a-z]{2}/i.test(hd) && !/^NET ?BANK|\d{4}/i.test(hd) && !(clientKey && nameSim(hd, clientName) > 0.8) ? hd : "", best = 0, bestIsRemark = false;
  for (let p of name ? [] : parts){
    if (/@/.test(p) || IFSC_RE.test(p.toUpperCase()) || bankWords.test(p.trim()) || /^NET ?BANK|^(SBIN|HDFC|UTIB|ICIC|KKBK|PUNB|YESB|BARB|CNRB|UBIN|IDIB|IOBA|BKID|MAHB|INDB|IDFB|FDRL|RATN|PYTM|CBIN|UCBA|KARB|SIBL|AUBL|SCBL|CITI|HSBC)$/i.test(p.trim())) continue;
    p = p.replace(NARR_STRIP, " ").replace(/\b\d*X{2,}\d+\b|\b\d+X{2,}\d*\b/gi, " ").replace(/^\s*\d{4,}\s+|\s+\d{4,}\s*$/g, " ").replace(/\s+/g, " ").trim();
    const letters = (p.match(/[A-Za-z]/g) || []).length, digits = (p.match(/\d/g) || []).length;
    if (letters < 3 || digits > letters / 2) continue;
    if (clientKey && nameSim(p, clientName) > 0.8) continue;          // the client's own name in NEFT narrations
    let score = letters - digits * 2 + (/\s/.test(p) ? 3 : 0);
    if (upi) score += nameSim(p, upi.split("@")[0]) * 12;              // merchant name matching the UPI handle
    if (/(incorrect|invalid|account\s*(number|closed|does\s*not)|beneficiary|reason|returned?|rejected|insufficient|frozen|dormant|mismatch)/i.test(p)) continue;
    const remark = /^(rent|salary|fees?|payment|paid|sent|received|office\s*supplies|supplies|bill|invoice|advance|refund|transfer|misc|others?|expenses?|tea|snacks?|food|purchase|sale|loan|emi)(\s|$)/i.test(p);
    if (remark) score -= 8;
    if (score > best){ best = score; name = p; bestIsRemark = remark; }
  }
  // no readable name: use the UPI handle ("ramesh.gupta@okhdfc" -> "ramesh gupta")
  if (upi && bestIsRemark) name = "";
  if (!name && upi){ const h = upi.split("@")[0].replace(/[._\-]+/g, " ").replace(/\d+/g, " ").replace(/\s+/g, " ").trim(); if (h.length >= 3) name = h.replace(/\b\w/g, c => c.toUpperCase()); }
  if (mode === "OTHER" && /\b(CMS|RTGS|FT)\b/.test(u)) mode = "TRANSFER";
  const key = upi ? "upi:" + upi : name ? "name:" + normName(name).replace(/ /g, "") : "narr:" + normName(t.replace(/\d+/g, " ")).slice(0, 40);
  return {mode, name, upi, utr, chq, key};
}
/* ---------- suggestions ---------- */
let knownLedgersCache = {key: "", map: null};
// Only real Tally ledgers (the client's one list, Ledgers in src/js/58) and ledgers created here that are waiting for Tally
function knownLedgers(){ return Ledgers.memo("K", () => {
  const b = B(), cid = Ledgers.cid(), list = Ledgers.list(cid), nl = b && b.cid === cid ? b.newLed || [] : [];
  const ck = [cid, Ledgers.ver, list.length, list[0] ? list[0].name : "", b && b.ledgers ? b.ledgers.importedAt : "", nl.length, nl.map(l => l.name).join("|").length].join("#");
  if (knownLedgersCache.key === ck && knownLedgersCache.map) return knownLedgersCache.map;
  const set = new Map();
  list.forEach(l => set.set(l.name.toLowerCase(), l));
  nl.forEach(l => { if (!set.has(l.name.toLowerCase())) set.set(l.name.toLowerCase(), Object.assign({pending: true}, l)); });
  const norm = new Map();
  set.forEach(l => { const k = ledgerKey(l.name); if (k && !norm.has(k)) norm.set(k, l); });
  set.norm = norm;
  // (next-fix-tally-accents) each name in NFC, any case: a typed NFD name finds Tally's own spelling
  set.nfc = new Map(); set.forEach(l => { const k = ledCmp(l.name); if (!set.nfc.has(k)) set.nfc.set(k, l); });
  // (next-fix-postfails) renamed or merged in Tally: the old name finds the ledger now; one Tally still has wins, two claims: none
  set.was = new Map(); set.forEach(l => (l.was || []).forEach(o => { const k = o.toLowerCase(); if (!set.has(k)) set.was.set(k, set.was.has(k) && set.was.get(k) !== l ? null : l); }));
  knownLedgersCache = {key: ck, map: set};
  return set; });
}
// next-fix-bank-open (a statement of 1,500 lines opened on a client of 4,188 ledgers: 6-10 s in one task at a 4x slower
// CPU, nameSim of each open line's party with every ledger): the ledgers of a list (an array, or knownLedgers' Map) that
// may be as like this name as min, in the list's order: the same compact name or ledgerKey, those that hold it or it
// holds (nameSim's 0.9), and those sharing enough of its letter pairs (nameSim's pair-likeness, counted by pair). More
// than the alike, never fewer: the caller scores them as before. Indexed once per list (its length, Ledgers.ver)
const NEAR = new WeakMap();
function nearLedgers(src, name, min){
  const n = src.size === undefined ? src.length : src.size, a = normName(name).replace(/ /g, "");
  let x = NEAR.get(src);
  if (!x || x.n !== n || x.v !== Ledgers.ver){
    const L = Array.from(src.values()), cs = L.map(l => normName(l.name).replace(/ /g, "")), at = new Map(), post = new Map(), st = [];
    const put = (m, k, i) => (m.get(k) || m.set(k, []).get(k)).push(i);
    let p = 0;
    cs.forEach((c, i) => { put(at, c, i); put(at, " " + ledgerKey(L[i].name), i); st.push(p); p += c.length + 1; nearToks(c).forEach(t => put(post, t, i)); });
    const g = cs.map(c => Math.max(0, c.length - 1));
    post.forEach((l, t) => post.set(t, Int32Array.from(l.sort((u, w) => g[u] - g[w] || u - w))));
    NEAR.set(src, x = {n, v: Ledgers.ver, L, at, post, st, g, all: cs.join("\n"), c: new Uint16Array(L.length)});
  }
  const hit = new Set((x.at.get(a) || []).concat(x.at.get(" " + ledgerKey(name)) || [])), ta = nearToks(a);
  if (a.length > 4){
    for (let p = x.all.indexOf(a); p >= 0; p = x.all.indexOf(a, p + 1)){ let lo = 0, hi = x.st.length - 1; while (lo < hi){ const m = (lo + hi + 1) >> 1; if (x.st[m] <= p) lo = m; else hi = m - 1; } hit.add(lo); }
    for (let i = 0; i < a.length; i++) for (let j = i + 5; j <= a.length; j++) (x.at.get(a.slice(i, j)) || []).forEach(k => hit.add(k));
  }
  // the pairs each ledger shares with it, counted: those whose pair-likeness (2 x shared / both's pairs) may reach min,
  // of a length that may (its pairs from n x min / (2 - min) to n x (2 - min) / min: each pair list is by length)
  const cnt = x.c, g = x.g, seen = [], na = ta.length, lo = na * min / (2 - min) - 1e-6, hi = na * (2 - min) / min + 1e-6;
  for (const t of ta){
    const l = x.post.get(t); if (!l) continue;
    let i = 0, j = l.length; while (i < j){ const m = (i + j) >> 1; if (g[l[m]] < lo) i = m + 1; else j = m; }
    for (; i < l.length && g[l[i]] <= hi; i++) if (!cnt[l[i]]++) seen.push(l[i]);
  }
  for (const k of seen){ if (2 * cnt[k] >= (min - 1e-9) * (na + g[k])) hit.add(k); cnt[k] = 0; }
  return Array.from(hit).sort((u, w) => u - w).map(k => x.L[k]);
}
// a name's letter pairs, each numbered by its repeat ("ab1", "ab2"): nameSim's shared pairs are those shared here
function nearToks(c){ const m = new Map(), out = []; for (let i = 0; i < c.length - 1; i++){ const g = c.slice(i, i + 2), k = (m.get(g) || 0) + 1; m.set(g, k); out.push(g + k); } return out; }
// (next-fix-tally-accents) NFC first: a name typed with "E" + a combining accent meets Tally's "É"
function ledgerKey(s){ return String(s || "").normalize("NFC").toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, ""); }
function hasLedgerList(){ return Ledgers.list().length > 0; }
// The exact Tally spelling of a ledger, or null when Tally has no such ledger
function exactLedger(name){
  if (!name) return null;
  const k = knownLedgers();
  const t = String(name).trim(), hit = k.get(t.toLowerCase()) || (k.nfc && k.nfc.get(ledCmp(t))) || k.norm.get(ledgerKey(name)) || (k.was && k.was.get(t.toLowerCase()));
  return hit ? hit.name : null;
}
function ledgerInfo(name){ const n = exactLedger(name); return n ? knownLedgers().get(n.toLowerCase()) : null; }
const STD_FIND = {
  charges: /^bank\s*(charges?|chgs?|commission)/i,
  interest: /^(bank\s*)?interest\s*(received|income|earned|on\s*(fd|fixed|savings?|deposits?|bank))|^interest\s*income/i,
  gstCash: /electronic\s*cash|gst\s*(cash|deposit)/i,
  tds: /^tds\s*payable/i,
  advanceTax: /advance\s*(income\s*)?tax|self\s*assessment/i,
  pf: /(^|\b)(pf|epf|provident\s*fund)\b.*payable|^provident\s*fund/i,
  esi: /\besic?\b.*payable|^esic?\s*(contribution|a\/c)?$/i,
  salary: /^salar(y|ies)(\s*(payable|a\/c|account|&\s*wages))?$/i,
  cash: /^cash(\s*(in\s*hand|a\/c|account))?$|cash-in-hand/i
};
// The client's own Tally ledger for a standard bank line (bank charges, interest, ...), or null
function stdLedger(co, key){
  const chosen = co.bankLedgerNames && co.bankLedgerNames[key];
  const ex = chosen ? exactLedger(chosen) : null;
  if (ex) return ex;
  const def = exactLedger(BANK_LEDGER_DEFAULTS[key]);
  if (def) return def;
  const re = STD_FIND[key], b = B();
  if (!re || !b) return null;
  const hit = (b.ledgers.list || []).find(l => re.test(l.name.trim()));
  return hit ? hit.name : null;
}
function bankLedgers(co){ const o = {}; Object.keys(BANK_LEDGER_DEFAULTS).forEach(k => { o[k] = stdLedger(co, k) || ""; }); return o; }
function vtypeFor(row, ledger){
  const co = CO(B().cid), k = ledgerInfo(ledger);
  const g = k ? String(k.group || "") : "";
  if (/cash-in-hand|bank accounts|bank od/i.test(g) || (co.bankAccounts || []).some(a => a.ledger && a.ledger === ledger)) return "Contra";
  return row.debit ? "Payment" : "Receipt";
}
function patternFor(row, co){
  const u = row.narr.toUpperCase(), d = row.dec, out = !!row.debit;
  const mk = (key, level, label) => { const l = stdLedger(co, key); return l ? {ledger: l, level, why: label + ": standard ledger \u201c" + l + "\u201d", label, source: "pattern"} : null; };
  if (/\b(EPFO|EPF|PROVIDENT\s*FUND)\b/.test(u)) return mk("pf", "auto", "PF payment");
  if (/\b(ESIC|ESI\s*CONTRIBUTION)\b/.test(u)) return mk("esi", "auto", "ESI payment");
  if (/\b(GST\s*(PMT|PAYMENT|CHALLAN)|CPIN|GSTN|CBIC)\b/.test(u)) return mk("gstCash", "auto", "GST payment");
  if (/\b(ITNS\s*281|TDS\s*PAYMENT|281\b.*TDS)\b/.test(u)) return mk("tds", "suggest", "TDS payment");
  if (/\b(CBDT|OLTAS|ITNS\s*280|ADVANCE\s*TAX|SELF\s*ASSESSMENT|INCOME\s*TAX)\b/.test(u)) return mk("advanceTax", "suggest", "Income tax payment");
  if (d.mode === "INTEREST" && !out) return mk("interest", "auto", "Bank interest");
  if (d.mode === "CHARGES") return mk("charges", "auto", "Bank charges");
  if (d.mode === "ATM" && out) return mk("cash", "auto", "Cash withdrawal");
  if (d.mode === "CASH" && !out) return mk("cash", "auto", "Cash deposit");
  if (/\bSALARY|SAL\s*FOR|PAYROLL\b/.test(u) && out) return mk("salary", "suggest", "Salary payment");
  return null;
}
function openBills(cid){
  return Object.values(D(cid).entries || {}).filter(e => e.status === "approved" && e.snapshot && !e.paidBy).map(e => {
    const s = e.snapshot, total = num(s.total);
    const amounts = [{v: r2(total - num(s.tds)), how: s.tds ? "bill total less TDS booked" : "bill total"}];
    if (s.skip && s.skip.reason === "pay" && num(s.tdsWould) > 0) amounts.push({v: r2(total - num(s.tdsWould)), how: "bill total less TDS at payment", tdsAtPay: num(s.tdsWould), tdsLedger: CO(cid).tdsLedgers[e.natureId] || ""});
    return {e, amounts, name: e.x.vendorName, ledger: e.partyLedger, date: e.x.invoiceDate, ref: e.x.invoiceNo};
  });
}
// A receipt equal to one open sales invoice (or two of the same customer) of an earlier date: an invoice (or a debit
// note) in Tally or ready for it, never a credit note (it is owed to the customer, not paid by it) nor one still in
// review (audit of 22-Nov-2026: a receipt was posted against a credit note, which showed as paid)
function openSalesInvoices(){
  const b = B();
  return (b.salesRef || []).filter(v => ["posted", "intally", "ready"].includes(v.status) && v.x.noteKind !== "credit" && !v.receivedBy && num(v.x.total) > 0 && v.customerLedger);
}
// (the React app puts a lighter search in its place, with the same results: app/src/lib/salesMatch.js, next-fix-bankswitch;
// a change to the rules here is made there too, and tests/run_page_speed.py part I holds the two to one answer)
function matchSalesInvoice(row, invs, taken){
  const amt = row.credit;
  const cands = invs.filter(v => !taken.has(v.id) && (!v.x.date || v.x.date <= row.date));
  const score = v => Math.max(nameSim(row.dec.name, v.x.customerName), nameSim(row.dec.name, v.customerLedger));
  let hits = cands.filter(v => Math.abs(num(v.x.total) - amt) <= 1).map(v => ({inv: [v], sim: score(v)}));
  if (!hits.length){
    // two invoices of one customer paid together
    const byCust = new Map();
    cands.forEach(v => { const k = v.customerLedger; (byCust.get(k) || byCust.set(k, []).get(k)).push(v); });
    byCust.forEach(list => { for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) if (Math.abs(num(list[i].x.total) + num(list[j].x.total) - amt) <= 1) hits.push({inv: [list[i], list[j]], sim: score(list[i])}); });
  }
  if (!hits.length) return null;
  hits.sort((a, b2) => b2.sim - a.sim);
  const h = hits[0];
  if (h.sim < 0.45 && hits.length > 1) return null;
  if (h.sim < 0.3 && row.dec.name) return null;
  return {inv: h.inv, strong: h.sim >= 0.6};
}
function matchBill(row, bills, taken){
  const amt = row.debit;
  const hits = [];
  bills.forEach(b => {
    if (taken.has(b.e.id)) return;
    if (b.date && row.date < b.date) return;
    b.amounts.forEach(a => {
      if (Math.abs(a.v - amt) > 1) return;
      const sim = Math.max(nameSim(row.dec.name, b.name), nameSim(row.dec.name, b.ledger));
      hits.push({b, a, sim});
    });
  });
  if (!hits.length) return null;
  hits.sort((x, y) => y.sim - x.sim);
  const h = hits[0];
  if (h.sim < 0.45 && hits.length > 1) return null;
  if (h.sim < 0.45 && !row.dec.name) return null;
  if (h.sim < 0.3) return null;
  return {bill: h.b, how: h.a.how, strong: h.sim >= 0.6, tdsAtPay: h.a.tdsAtPay || 0, tdsLedger: h.a.tdsLedger || ""};
}
function partyKey(d){ const n = normName(d.name || "").replace(/ /g, "").replace(/pvtltd|privatelimited|pvt|ltd$/g, ""); return n.length >= 4 ? "name:" + n : ""; }
function findRule(ctx, d, dir){
  const keys = [d.key, partyKey(d)].filter(Boolean);
  for (const k of keys){
    const r = ctx.ruleMap.get(k + "|" + dir) || ctx.ruleMap.get(k + "|any");
    if (r) return r;
  }
  return null;
}
/* ---------- history: every decision is remembered and used for suggestions ---------- */
const HIST_STOP = new Set("UPI NEFT RTGS IMPS MMT ACH NACH ECS CHQ CHEQUE CLG CTS MICR TRF TRANSFER FROM PAYMENT PAYMENTS PAY PAID SENT RECEIVED REF UTR THE AND FOR WITH PVT LTD PRIVATE LIMITED LLP BANK BANKING NET MOBILE INB INFT RETURN REV REVERSAL OTHERS OTHER INR DEBIT CREDIT JAN FEB MAR APR MAY JUN JUL AUG SEP SEPT OCT NOV DEC PHONE NETBANK".split(" "));
function narrTokens(r){
  const u = String(r.narr || "").toUpperCase().replace(/[^A-Z]+/g, " ");
  const out = new Set();
  u.split(" ").forEach(w => { if (w.length >= 3 && !HIST_STOP.has(w)) out.add(w); });
  return Array.from(out).sort().slice(0, 10);
}
function histEntry(r, ledger, src){
  return {k: r.dec.key, p: partyKey(r.dec), t: narrTokens(r).join(" "), l: ledger, d: r.debit ? "out" : "in", dt: r.date, s: src, n: r.dec.name || r.dec.upi || ""};
}
// record decided rows; returns what was there before, for undo
function learnRows(rows, src){
  const b = B(), prev = {};
  try { learnAcrossClients(rows); } catch (e){}
  rows.forEach(r => {
    if (!r || !r.fp) return;
    if (!(r.fp in prev)) prev[r.fp] = b.hist.rows[r.fp] || null;
    if (r.ledger && (r.state === "ready" || r.state === "sent" || r.state === "intally") && !(typeof isOwnBank === "function" && isOwnBank(r, r.ledger))) b.hist.rows[r.fp] = histEntry(r, r.ledger, src);
  });
  b.histVer++;
  saveBank({hist: true});
  return prev;
}
function unlearnRows(rows){
  const b = B(), prev = {};
  rows.forEach(r => { if (r && r.fp && b.hist.rows[r.fp]){ prev[r.fp] = b.hist.rows[r.fp]; delete b.hist.rows[r.fp]; } });
  b.histVer++;
  saveBank({hist: true});
  return prev;
}
function restoreHist(prev){
  const b = B();
  if (!prev) return;
  Object.keys(prev).forEach(fp => { if (prev[fp]) b.hist.rows[fp] = prev[fp]; else delete b.hist.rows[fp]; });
  b.histVer++;
  saveBank({hist: true});
}
let histIndexCache = {ver: -1, cid: null, idx: null};
function histIndex(){
  const b = B();
  if (histIndexCache.ver === b.histVer && histIndexCache.cid === b.cid) return histIndexCache.idx;
  const byKey = new Map(), bySig = new Map(), tokIdx = new Map(), byFp = new Map();
  const add = (map, key, e) => {
    if (!key) return;
    let m = map.get(key); if (!m){ m = new Map(); map.set(key, m); }
    let v = m.get(e.l); if (!v){ v = {n: 0, out: 0, inn: 0, last: ""}; m.set(e.l, v); }
    v.n++; if (e.d === "out") v.out++; else v.inn++;
    if (e.dt > v.last) v.last = e.dt;
  };
  Object.entries(b.hist.rows).forEach(([fp, e]) => {
    byFp.set(fp, e);
    add(byKey, e.k, e);
    if (e.p && e.p !== e.k) add(byKey, e.p, e);
    if (e.t){ add(bySig, e.t, e); e.t.split(" ").forEach(w => { let set = tokIdx.get(w); if (!set){ set = new Set(); tokIdx.set(w, set); } set.add(e.t); }); }
  });
  const idx = {byKey, bySig, tokIdx, byFp, size: byFp.size};
  histIndexCache = {ver: b.histVer, cid: b.cid, idx};
  return idx;
}
function rankLedgers(m, dir){
  return Array.from(m.entries()).map(([l, v]) => ({l, n: v.n, w: (dir === "out" ? v.out : v.inn) + (dir === "out" ? v.inn : v.out) * 0.5, last: v.last}))
    .sort((a, b) => b.w - a.w || b.last.localeCompare(a.last));
}
// What the history says about one row
function historyFor(r){
  const H = histIndex();
  if (!H.size) return null;
  const dir = r.debit ? "out" : "in";
  const own = r.fp && H.byFp.get(r.fp);
  const merged = new Map();
  Array.from(new Set([r.dec.key, partyKey(r.dec)].filter(Boolean))).forEach(k => {
    const m = H.byKey.get(k);
    if (m) m.forEach((v, l) => { const x = merged.get(l); if (!x || v.n > x.n) merged.set(l, {n: v.n, out: v.out, inn: v.inn, last: v.last > (x ? x.last : "") ? v.last : x.last}); });
  });
  if (merged.size) return {kind: own ? "same" : "party", ranked: rankLedgers(merged, dir), own};
  if (own) return {kind: "same", ranked: [{l: own.l, n: 1, w: 1, last: own.dt}], own};
  // similar narration: words in common
  const toks = narrTokens(r);
  if (toks.length < 2) return null;
  const cands = new Set();
  toks.forEach(w => { const set = H.tokIdx.get(w); if (set && set.size < 400) set.forEach(sig => cands.add(sig)); });
  let best = null;
  cands.forEach(sig => {
    const st = sig.split(" ");
    const inter = st.filter(w => toks.includes(w)).length;
    const jac = inter / (st.length + toks.length - inter);
    if (jac >= 0.6 && (!best || jac > best.jac)) best = {sig, jac};
  });
  if (!best) return null;
  return {kind: "similar", ranked: rankLedgers(H.bySig.get(best.sig), dir), jac: best.jac};
}
function historyWhy(h){
  const top = h.ranked[0];
  const others = h.ranked.slice(1, 3).map(x => x.l + " " + x.n + "\u00d7").join(", ");
  const when = top.last ? " (last " + fmtDate(top.last) + ")" : "";
  const base = h.kind === "same" && h.own && h.ranked.length === 1 ? "you booked this same transaction to " + h.own.l + " before"
    : h.kind === "similar" ? "narration like one you booked to " + top.l + when
    : "booked to " + top.l + " " + top.n + " time" + (top.n > 1 ? "s" : "") + " before for this party" + when;
  return base + (others ? "; also used: " + others : "");
}
/* ---------- what the firm has learnt across all clients ---------- */
// one shared book of "this payee is usually booked to this kind of ledger"
function crossBook(){ S.firm.crossBook = S.firm.crossBook || {}; return S.firm.crossBook; }
function crossKey(text, dir){ return (text || "").toUpperCase() + "|" + (dir || "any"); }
// remember a decision for the whole firm, not just this client
function learnAcrossClients(rows){
  const cid = S.bank && S.bank.cid;
  if (!cid) return;
  const book = crossBook();
  let touched = 0;
  (rows || []).forEach(r => {
    if (!r || !r.ledger || !["ready", "sent", "intally"].includes(r.state)) return;
    const text = steadyPart(r.narr) || normName(r.dec.name || "").toUpperCase();
    if (!text || text.length < 4) return;
    const k = crossKey(text, r.debit ? "out" : "in");
    const e = book[k] || {text, dir: r.debit ? "out" : "in", leds: {}, clients: {}, n: 0};
    e.leds[r.ledger] = (e.leds[r.ledger] || 0) + 1;
    e.clients[cid] = true;
    e.n++;
    e.at = new Date().toISOString();
    book[k] = e;
    touched++;
  });
  if (touched){
    // keep the book small: the 4,000 most used patterns
    const keys = Object.keys(book);
    if (keys.length > 4000){
      keys.sort((a, b) => (book[b].n || 0) - (book[a].n || 0)).slice(4000).forEach(k => { delete book[k]; });
    }
    Store.saveFirm();
  }
}
// (the ML plan's phase 0, the owner's rule: the firm's shared book gives only this client's own ledgers, by name or by a
// generic kind, never another client's ledger or that other clients use it) put by app/src/lib/learnLoop.js with the bank
// engine: {ledger, why, label} or null
function crossSuggest(){ return null; }

function suggestRow(row, ctx){
  const d = row.dec;
  const dir = row.debit ? "out" : "in";
  const none = why => ({ledger: "", level: "none", why, label: "", source: ""});
  if (!ctx.hasList) return none("Bring in the Tally ledger list to get suggestions.");
  const rule = findRule(ctx, d, dir);
  // a payment of the client's payroll (src/js/22-bank-salary.js): before a saved rule unless the rule names another ledger
  const sal = dir === "out" && typeof bankSalaryMatch === "function" ? bankSalaryMatch(row, ctx, rule) : null;
  // (a weak one too when the person's saved rule is to the payable)
  if (sal && sal.ledger && (!sal.weak || rule && exactLedger(rule.ledger) === sal.ledger)){ if (sal.weak) sal.weak(); return sal; }
  if (rule){
    const l = exactLedger(rule.ledger);
    if (l) return {ledger: l, level: rule.auto ? "auto" : "suggest", why: "Saved rule: " + (d.name || d.upi || "this narration") + " \u2192 " + l, label: "Saved rule", source: "rule"};
  }
  if (dir === "out"){
    const m = matchBill(row, ctx.bills, ctx.taken);
    if (m){
      const l = exactLedger(m.bill.ledger) || exactLedger(m.bill.name);
      if (l){
        ctx.taken.add(m.bill.e.id);
        return {ledger: l, level: m.strong ? "auto" : "suggest", why: "Pays bill " + m.bill.ref + " dated " + fmtDate(m.bill.date) + " (" + m.how + ")", label: "Bill " + m.bill.ref, source: "bill",
          billId: m.bill.e.id, billRef: m.bill.ref, tdsAtPay: m.tdsAtPay, tdsLedger: exactLedger(m.tdsLedger) || stdLedger(ctx.co, "tds") || ""};
      }
    }
  }
  // the party's bank account number is on its Tally ledger
  if (ctx.acIndex.size){
    const nums = row.narr.match(/\d{9,18}/g) || [];
    for (const nm of nums){
      const l = ctx.acIndex.get(nm.replace(/^0+/, ""));
      if (l) return {ledger: l.name, level: "auto", why: "Account " + nm + " in the narration is the bank account on the Tally ledger " + l.name, label: "Bank account match", source: "account"};
    }
  }
  if (dir === "in" && ctx.salesInvs.length){
    // ctx.salesInvs and its invoices' totals must not change after the first call: the lighter search keeps its index by the list
    const m = matchSalesInvoice(row, ctx.salesInvs, ctx.takenSales);
    if (m){
      const l = exactLedger(m.inv[0].customerLedger);
      if (l){
        m.inv.forEach(v => ctx.takenSales.add(v.id));
        const refs = m.inv.map(v => v.x.number).join(" + ");
        return {ledger: l, level: m.strong ? "auto" : "suggest", why: "Receipt against sales invoice " + refs + " (" + m.inv.map(v => fmtDate(v.x.date)).join(", ") + ")", label: "Sales invoice " + refs, source: "sales", salesIds: m.inv.map(v => v.id), billRef: m.inv.map(v => v.x.number).join(", ")};
      }
    }
  }
  const p = patternFor(row, ctx.co);
  const h = historyFor(row);
  if (h && h.ranked.length){
    const top = h.ranked.map(x => ({x, l: exactLedger(x.l)})).find(y => y.l);
    // (a salary payment of no month's net booked before to the payable: the salary note, which keeps the month's parts)
    if (top && !(sal && sal.weak && top.l === sal.ledger)){
      // booked the same way at least twice and never differently: sure
      const consistent = h.kind !== "similar" && h.ranked.length === 1 && top.x.n >= 2;
      const sure = (p && p.ledger === top.l) || consistent;
      return {ledger: top.l, level: sure ? "auto" : "suggest", why: historyWhy(h),
        label: h.kind === "similar" ? "Similar past entry" : h.kind === "same" && h.own ? "Booked before" : "Past entries (" + top.x.n + ")", source: "history"};
    }
  }
  // (next-fix-bank-salary2) a salary payment of no month's net: only when nothing above matched, and the name match below
  // is none, the payable or a near one (a bulk narration's "SALARY" is near the Salary ledger), and no UPI match
  const nm = () => {
  if (d.name){
    const pk = partyKey(d) || d.key;
    let best = ctx.simCache.get(pk);
    if (best === undefined){
      const exact = ctx.ledgerExact.get(normName(d.name).replace(/ /g, ""));
      best = exact ? {l: exact, s: 1} : null;
      if (!best) nearLedgers(ctx.known, d.name, 0.85).forEach(l => { const s = !l.pending && nameSim(d.name, l.name); if (s >= 0.85 && (!best || s > best.s)) best = {l, s}; });
      // names the bank cut short ("SATYENDRAS") that start exactly one Tally ledger
      if (!best){
        const cn = normName(d.name).replace(/ /g, "");
        if (cn.length >= 8){
          const c = ctx.partyCompact.filter(x => x.c.startsWith(cn) || (x.c.length >= 8 && cn.startsWith(x.c)));
          if (c.length === 1) best = {l: c[0].l, s: 0.86, prefix: true};
        }
      }
      ctx.simCache.set(pk, best);
    }
    if (best && best.s >= 0.85){
      const sure = best.s >= 0.99 && /sundry/i.test(best.l.group || "");
      return {ledger: best.l.name, level: sure ? "auto" : "suggest", why: best.prefix ? "The shortened bank name \u201c" + d.name + "\u201d starts the Tally ledger \u201c" + best.l.name + "\u201d" : "Party name matches the Tally ledger \u201c" + best.l.name + "\u201d (" + Math.round(best.s * 100) + "%)", label: "Name match", source: "ledger", s: best.s};
    }
  }
  // UPI handle that spells a ledger name ("sharmastationery@okaxis")
  if (d.upi){
    const hc = d.upi.split("@")[0].toLowerCase().replace(/[^a-z]/g, "");
    if (hc.length >= 6){
      const c = ctx.partyCompact.filter(x => x.c.length >= 6 && (x.c.startsWith(hc) || hc.startsWith(x.c)));
      if (c.length === 1) return {ledger: c[0].l.name, level: "suggest", why: "The UPI handle " + d.upi + " matches the Tally ledger " + c[0].l.name, label: "UPI match", source: "ledger"};
    }
  }
  }, n = nm();
  if (sal && sal.weak && (!n || n.ledger === sal.ledger || n.s < 0.99)) return sal.weak(), sal;
  if (p) return p;
  if (n) return n;
  const cross = crossSuggest(row, ctx);
  if (cross && cross.ledger) return {ledger: cross.ledger, level: "suggest", why: cross.why, label: cross.label, source: "firm"};
  return none(sal ? sal.why : d.name ? "No Tally ledger found for \u201c" + d.name + "\u201d" : "The other party could not be identified from the narration.");
}
