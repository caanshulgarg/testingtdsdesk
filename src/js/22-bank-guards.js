/* @react-lazy: begin 22-bank-guards.js (the React app loads this file with its first file: app/src/lib/bankGuards.js, imported by app/src/main.jsx; build.py react_parts) */
/* ================================================================== */
/* Bank lines: the checks that keep a voucher true to the statement    */
/* (next-fix-audit-bank, 22-Nov-2026; kept out of legacy.js, which is  */
/* at its size budget: tests/run_stability.py)                         */
/* ================================================================== */
// tests/run_bank_audit_fixes.js holds each of these to its case (made-up lines only).

/* ---------- checks: running balance, order, direction ---------- */
// Each line must take the balance before it to the balance printed on it. A line whose direction the file states (its own
// Withdrawal and Deposit columns, a Dr/Cr column or a minus sign: rowsFromCells marks it dirSure) is never turned round
// to fit: it is flagged (balOk false) for a person to look at. Only a line whose direction was worked out may be turned.
// An overdraft or cash-credit account whose balances are printed without their "Dr" (Kotak: the balance's own Dr/Cr
// column, which findHeader leaves out) fits only with every balance taken as minus. Taking the balances as minus and
// turning every line round fit alike, so the balances are taken as minus (a debit balance, with the opening and closing
// printed with them) only when the file states every line's direction, at least two lines are checked that way and the
// balances as printed do not fit (audit of 22-Nov-2026: the payments of a cash-credit account were turned into receipts)
// a person's "Amount checked" on a line (bankAmtCheck, src/js/96-bank-overlap.js) holds only for the date, withdrawal and
// deposit confirmed: any change (read again, turned round, repaired) and the line is held again
function bankAmtOkValid(r){ const a = r && r.amtOk; return !!a && a.date === r.date && num(a.debit) === num(r.debit) && num(a.credit) === num(r.credit); }
function checkBalances(rows, meta){
  // newest-first statements: known by the running balance (the lines follow it read upwards, not downwards), the dates
  // only when the balance says nothing (a line dated back, a statement of one day: review of 04-Dec-2026)
  if (rows.length > 1){
    let fwd = 0, rev = 0;
    const ok = (a, b, r) => { const m = r.debit || r.credit; return m && Math.abs(Math.abs(r2(b.balance - a.balance)) - m) <= 0.011; }, hb = r => r.balance !== null && r.balance !== undefined;
    for (let i = 1; i < rows.length; i++){ const a = rows[i - 1], b = rows[i]; if (!hb(a) || !hb(b)) continue; if (ok(a, b, b)) fwd++; if (ok(a, b, a)) rev++; }
    if (rev > fwd || (rev === fwd && rows[0].date > rows[rows.length - 1].date)) rows.reverse();
  }
  let bad = 0, fixed = 0, known = 0, od = null, gaps = 0;
  const has = v => v !== null && v !== undefined, fits = (p, r, v) => Math.abs(r2(p - r.debit + r.credit) - v) <= 0.011;
  // every line fits with the balances times sg, none turned round: {o: the opening that fits, n: lines checked}
  const chain = sg => {
    let p = meta.opening, o = p, n = 0;
    for (let i = 0; i < rows.length; i++){
      const r = rows[i], v = has(r.balance) ? sg * r.balance : null;
      if (has(v) && has(p)){ if (!fits(p, r, v)){ if (i || !fits(-p, r, v)) return null; o = -p; } n++; }
      p = v;
    }
    return {o, n};
  };
  // the lines that do not fit with the balances times sg, none turned round
  const misfit = sg => { let p = has(meta.opening) && sg < 0 ? -Math.abs(meta.opening) : meta.opening, n = 0; rows.forEach(r => { const v = has(r.balance) ? sg * r.balance : null; if (has(v) && has(p) && !fits(p, r, v)) n++; if (has(v)) p = v; }); return n; };
  // an opening or closing printed with Cr is in credit (statementMeta: crPrinted): a reader that took Deposit for
  // Withdrawal fits as an overdraft as well, so it is never read as one (re-review of the bank audit)
  const sure = rows.some(r => has(r.balance)) && rows.every(r => !has(r.balance) || r.dirSure) && !meta.crPrinted;
  let odMaybe = 0;
  if (sure && !chain(1) && (od = chain(-1)) && od.n >= 2){
    rows.forEach(r => { if (has(r.balance)) r.balance = -r.balance; });
    if (has(meta.opening)) meta.opening = od.o;
    const lb = rows.filter(r => has(r.balance)).pop();
    if (has(meta.closing) && Math.abs(meta.closing + lb.balance) <= 0.011) meta.closing = lb.balance;
  } else {
    od = null;
    // not every line fits as an overdraft, but far more do than as printed: said (BankOverlap.odWords), never guessed
    if (sure && rows.filter(r => has(r.balance)).length >= 3){ const a = misfit(1), z = misfit(-1); if (z && z * 2 < a) odMaybe = z; }
  }
  let seen = null; const same = q => [q.date, q.debit, q.credit, q.balance, q.narr].join("|");
  // a line that does not follow the running balance is held, unless a person checked exactly this amount against the
  // bank's copy (r.amtOk, next-bank-amount-checked: its date, withdrawal and deposit as confirmed; any change drops it):
  // then it is let through and counted apart (okRows), and never makes another line pass (carry, below)
  let okRows = 0, carry = meta.opening;
  const hold = r => {
    const a = r.amtOk;
    if (a && a.date === r.date && +a.debit === +r.debit && +a.credit === +r.credit){ r.balOk = null; okRows++; return; }   // (bankAmtOkValid)
    if (a) delete r.amtOk;
    // a line in Tally with another amount, noted by a person (TallyDiffs): its amount is Tally's to correct, it holds nothing
    if (r.tallyDiff && r.tallyDiff.ack){ r.balOk = null; return; }
    r.balOk = false; bad++;
  };
  for (let i = 0; i < rows.length; i++){
    const r = rows[i];
    if (seen && i) seen.add(same(rows[i - 1]));
    // the balance after the line before: its own; for a line Claude read without one, the balance before it moved by its
    // amount (never "nothing before, so it fits": the next line is checked all the same); a sheet's empty cell, as before
    if (i){ const q = rows[i - 1]; carry = has(q.balance) ? q.balance : (q.needBal || q.noBal) && has(carry) ? r2(carry - q.debit + q.credit) : null; }
    // (noBal: a line printed without its balance, parseByLines: the next line is checked against the balance it leaves)
    r.balOk = null; if (r.gap) delete r.gap;
    // a line read with its date and balance but no amount that could be worked out (parseByLines): held for a person
    if (r.noAmt && !r.debit && !r.credit){ hold(r); continue; }
    // lines printed without their balance whose sides could not be worked out (parseByLines: unsure): held, never guessed
    if (r.unsure){ hold(r); continue; }
    // a line Claude read without its balance is held, never left unchecked (next-bank-none-left)
    if (!has(r.balance)){ if (r.needBal) hold(r); continue; }
    // after a line Claude read without its balance: never "nothing known, so it fits", never turned round to fit that
    // line's unchecked amount; nor a line a person checked: as read, or held
    const prev = carry, after = i && rows[i - 1].needBal && !has(rows[i - 1].balance);
    if (!has(prev)){ if (after) hold(r); else { r.balOk = true; known++; } continue; }
    known++;
    if (fits(prev, r, r.balance)){ r.balOk = true; delete r.amtOk; continue; }
    if (after || r.amtOk){ hold(r); continue; }
    // (never a line already in Tally: it is held, never changed silently)
    if (!r.dirSure && r.state !== "sent" && r.state !== "intally" && fits(prev, {debit: r.credit, credit: r.debit}, r.balance)){ const d = r.debit; r.debit = r.credit; r.credit = d; r.balOk = true; r.fixedDir = true; fixed++; delete r.amtOk; continue; }
    // a line read from a sheet's own cell (parseSheetStatement: r.cell) whose direction its columns state cannot have been
    // misread: lines of the bank's statement were left out of this file before it (a copy the user filtered). It is not
    // held: its balance is simply not checked (30-Nov-2026: a filtered HDFC sheet was refused whole)
    // (review: never a gap when the line fits turned round, a cell shifted into the other column, or when its balance is
    // the one before it, the same line twice: those are held as before)
    // nor when the same line is in the file already (two exports pasted one under the other), its date is before the
    // line above it, or the line above it is itself held or not a sheet's own cells (its balance is not to be trusted)
    if (r.cell && r.dirSure && !fits(prev, {debit: r.credit, credit: r.debit}, r.balance) && Math.abs(r.balance - prev) > 0.011 && !(i && (r.date < rows[i - 1].date || rows[i - 1].balOk === false || rows[i - 1].amtOk || !rows[i - 1].cell))
      && !(seen = seen || new Set(rows.slice(0, i).map(same))).has(same(r))){ r.balOk = null; r.gap = true; gaps++; seen.add(same(r)); continue; }
    hold(r);
  }
  // the opening and closing the statement prints, kept as printed (printedOpening/Closing: the statement keeps them).
  // Every line follows its balance (none held, let through or a gap): the opening and closing are the lines' own (the
  // first balance before its line, the last balance), unless a printed one differs: then the printed one stays and the
  // totals do not agree with it (a first or last page missing from the file: said, never hidden; review of 04-Dec-2026)
  if (has(meta.opening)) meta.printedOpening = meta.opening;
  if (has(meta.closing)) meta.printedClosing = meta.closing;
  if (!bad && !okRows && !gaps && rows.length && rows.every(r => has(r.balance))){
    const o = r2(rows[0].balance + rows[0].debit - rows[0].credit), c = rows[rows.length - 1].balance;
    if (!has(meta.opening) || Math.abs(meta.opening - o) <= 0.011) meta.opening = o;
    // (a closing-like figure the statement prints that the last balance equals: the closing agrees; review 2)
    const alt = (meta.closings || []).find(x => Math.abs(x.v - c) <= 0.011);
    if (!has(meta.closing) || Math.abs(meta.closing - c) <= 0.011 || alt){ meta.closing = c; if (has(meta.printedClosing)) meta.printedClosing = c; }
    else meta.printedClosingLabel = ((meta.closings || []).find(x => Math.abs(x.v - meta.closing) <= 0.011) || {label: "closing balance"}).label;
  }
  if (meta.opening === undefined && rows.length && rows[0].balance !== null) meta.opening = r2(rows[0].balance + rows[0].debit - rows[0].credit);
  if (meta.closing === undefined && rows.length && rows[rows.length - 1].balance !== null) meta.closing = rows[rows.length - 1].balance;
  const totDr = r2(rows.reduce((a, r) => a + r.debit, 0)), totCr = r2(rows.reduce((a, r) => a + r.credit, 0));
  const summaryOk = meta.opening !== undefined && meta.closing !== undefined ? Math.abs(r2(meta.opening - totDr + totCr) - meta.closing) <= 0.011 : null;
  return {bad, fixed, known, totDr, totCr, summaryOk, od: !!od, odMaybe, gaps, okRows};
}

// A statement's figures again from its lines (after a repair adds or corrects lines, and once on opening a statement
// whose lines all follow their balance: its totals were kept from before the repair, 04-Dec-2026). The figures are those
// of its own lines: from its first to its last line not set aside (a repeat of an earlier statement at either end is
// left out), a set-aside line between them still counted, as the running balance counts it. When every line follows its
// balance, the opening and closing are the lines' own (a printed figure that differs kept as printedOpening/Closing).
// Returns true when a figure changed.
function stmtRefigure(st, rows){
  if (!st || !rows || !rows.length) return false;
  const has = v => v !== null && v !== undefined && v !== "", R = rows.length > 1 && rows[0].date > rows[rows.length - 1].date ? rows.slice().reverse() : rows;
  const own = r => !(typeof bankAside === "function" && bankAside(r));
  let a = R.findIndex(own), z = R.length - 1; while (z > 0 && !own(R[z])) z--;
  if (a < 0){ a = 0; z = R.length - 1; }
  const span = R.slice(a, z + 1), was = JSON.stringify([st.opening, st.closing, st.totDr, st.totCr, st.summaryOk, st.printedOpening, st.printedClosing]);
  st.totDr = r2(span.reduce((t, r) => t + num(r.debit), 0)); st.totCr = r2(span.reduce((t, r) => t + num(r.credit), 0));
  // the balance the lines start from and end at (stmtMissing, for the list and dashboard, which have no lines)
  const fb = span.find(r => has(r.balance)), lb = span.slice().reverse().find(r => has(r.balance));
  // its period: the first and last dates of its own lines (after a reading again added lines too)
  const ds = span.map(r => r.date).filter(Boolean).sort(); if (ds.length){ st.from = ds[0]; st.to = ds[ds.length - 1]; }
  if (fb) st.firstOpen = r2(num(fb.balance) + num(fb.debit) - num(fb.credit)); if (lb) st.lastBal = num(lb.balance);
  if (R.every(r => r.balOk !== false && !r.gap && !r.amtOk) && span.every(r => has(r.balance))){
    // (only a figure read from the file counts as printed: printedOpening/Closing, set at an upload or a reading again;
    // a figure kept before is never taken for one: review 2)
    const f = span[0], o = r2(num(f.balance) + num(f.debit) - num(f.credit)), c = num(span[span.length - 1].balance);
    st.opening = has(st.printedOpening) && Math.abs(num(st.printedOpening) - o) > 0.011 ? num(st.printedOpening) : o;
    st.closing = has(st.printedClosing) && Math.abs(num(st.printedClosing) - c) > 0.011 ? num(st.printedClosing) : c;
  }
  st.summaryOk = has(st.opening) && has(st.closing) ? Math.abs(r2(num(st.opening) - st.totDr + st.totCr) - num(st.closing)) <= 0.011 : null;
  return JSON.stringify([st.opening, st.closing, st.totDr, st.totCr, st.summaryOk, st.printedOpening, st.printedClosing]) !== was;
}
// the live Withdrawals and Deposits of a statement (the header's figures): from its lines as they are now, never a stored total
function stmtTotals(st, rows){ const x = Object.assign({}, st); stmtRefigure(x, rows || []); return {totDr: x.totDr || 0, totCr: x.totCr || 0}; }
// The Bank banner closed by a person ("OK, hide"): for the statement as it was then. A new problem (other words, another
// count of held lines) shows it again. Hiding never releases a held line.
// (the kind of each problem with its count: held, checked by a person, totals, a page missing, gaps, pages not read,
// lines in Tally with another amount)
function bankHidKey(st){ return st ? ["held" + (st.badRows || 0), "ok" + (st.okRows || 0), st.summaryOk === false ? "sum" : "", stmtMissing(st) ? "page:" + stmtMissing(st).kind : "", st.gapRows ? "gap" : "", st.cut ? "cut" : "", st.tallyDiff ? "tally" + st.tallyDiff : ""].join("|") : ""; }
// a page missing from the file: the statement prints an opening or closing its lines do not reach although every line
// follows its balance. {kind: "last" | "first", printed, read} or null; the words for it (stmtMissingWords)
function stmtMissing(st, rows){
  if (!st || st.badRows) return null;
  const has = v => v !== null && v !== undefined && v !== "", R = rows && rows.length ? (rows.length > 1 && rows[0].date > rows[rows.length - 1].date ? rows.slice().reverse() : rows) : null;
  const lastBal = R ? (R.slice().reverse().find(r => has(r.balance)) || {}).balance : st.lastBal, first = R && R.find(r => has(r.balance));
  const firstOpen = first ? r2(num(first.balance) + num(first.debit) - num(first.credit)) : st.firstOpen;
  if (has(st.printedClosing) && has(lastBal) && Math.abs(num(st.printedClosing) - num(lastBal)) > 0.011) return {kind: "last", printed: num(st.printedClosing), read: num(lastBal), label: st.printedClosingLabel || ""};
  if (has(st.printedOpening) && has(firstOpen) && Math.abs(num(st.printedOpening) - num(firstOpen)) > 0.011) return {kind: "first", printed: num(st.printedOpening), read: num(firstOpen)};
  return null;
}
function stmtMissingWords(m){
  const f = v => (typeof money === "function" ? money(v) : "\u20b9" + INR.format(v));
  return !m ? "" : m.kind === "last" ? "The statement\u2019s " + (m.label || "closing balance") + " is " + f(m.printed) + " but the last line read ends at " + f(m.read) + " \u2014 the last page may be missing. Read the statement again or upload the missing page."
    : "The statement\u2019s opening balance is " + f(m.printed) + " but the first line read starts from " + f(m.read) + " \u2014 the first page may be missing. Read the statement again or upload the missing page.";
}
function bankHidden(st){ return !!(st && st.hid && st.hid.key === bankHidKey(st)); }

/* ---------- a line's links to a bill or a sales invoice ---------- */
// One purchase bill or sales invoice is matched to one line only (audit of 22-Nov-2026: a second payment of the same
// amount to the same party was matched to the bill already matched, so the bill was settled twice and its TDS at
// payment credited twice). The bills and invoices a line not being suggested again holds: the current statement's lines
// (bankClaims), and every other statement's, kept on its record when its lines are saved (st.links, saveBank).
function bankLinks(rows){
  const o = {b: [], s: []};
  (rows || []).forEach(r => { if (!r || r.state === "ignored") return; if (r.billId) o.b.push(r.billId); (r.salesIds || []).forEach(id => o.s.push(id)); });
  return o;
}
// rows: the lines being looked at (redo: those of them suggested again); a line of the page's statement counts by its
// id, so a copy of the lines suggested is not held back by the lines it copies
function bankClaims(b, rows, redo){
  const t = new Set(), s = new Set(), add = l => { (l.b || []).forEach(x => t.add(x)); (l.s || []).forEach(x => s.add(x)); }, ids = new Set(rows.map(r => r.id));
  (b.stmts || []).forEach(st => { if (st.id !== b.cur && st.links) add(st.links); });
  add(bankLinks(rows.filter(r => !redo.has(r)).concat((b.rows || []).filter(r => !ids.has(r.id)))));
  return {t, s};
}
// a line given another ledger by a person (or a rule) leaves the bill, the invoice, the TDS at payment and the split it had
// (audit of 22-Nov-2026: a receipt moved to another customer still settled the first customer's invoice; a split line
// given another ledger still posted the old split's ledgers)
function bankUnlink(r){ Object.assign(r, {billId: null, billRef: "", tdsAtPay: 0, tdsLedger: "", salesIds: null, splits: []}); }
// the sales invoices a receipt settles: only those of the customer whose ledger the line is posted to
function bankSalesOf(row){
  const l = String(exactLedger(row.ledger) || row.ledger || "").toLowerCase();
  return (row.salesIds || []).map(id => (B().salesRef || []).find(v => v.id === id)).filter(v => v && String(exactLedger(v.customerLedger) || v.customerLedger || "").toLowerCase() === l);
}
// the receipt's bill allocations: each invoice its total, the last what is left of the amount received, so the
// allocations add up to the party's line exactly (a receipt within a rupee of the invoices: the rest stays open on
// the last invoice in Tally); none when that would leave the last at nothing or less
function bankSalesAlloc(invs, amount){
  let left = r2(amount);
  const out = invs.map((v, i) => { const a = i < invs.length - 1 ? r2(num(v.x.total)) : left; left = r2(left - a); return {ref: v.x.number, amt: a}; });
  return out.every(a => a.amt > 0) ? out : [];
}

// a receipt posted: the invoices it settles marked received (only the customer's it is posted to: bankSalesOf)
function markSalesReceived(r){
  if (!r.salesIds || !r.salesIds.length) return;
  const b = B(), list = b.salesRef || [];
  let changed = false;
  const mine = new Set(bankSalesOf(r));
  list.forEach(v => { if (mine.has(v)){ v.receivedBy = r.id; v.receivedAt = r.date; changed = true; } });
  if (changed){ if (S.sales && S.sales.cid === b.cid) saveSales(); else BankDB.set("sales:" + b.cid, list); }
}

/* ---------- which bank account a statement is ---------- */
// The same account: the full account numbers agree when both are known (no X or * in them); otherwise the last four
// digits and the IFSC, when both have one (audit of 22-Nov-2026: an IFSC read from a narration made a new account)
function bankAccIs(a, meta, last4){
  const full = v => /^\d{9,}$/.test(String(v || "").replace(/^0+/, "")) ? String(v).replace(/^0+/, "") : "", x = full(a.acct), y = full(meta.acct);
  if (x && y) return x === y;
  return !!last4 && a.last4 === last4 && (!meta.ifsc || !a.ifsc || a.ifsc === meta.ifsc);
}

/* ---------- before a voucher goes to Tally ---------- */
// what stops a ready line from going in a Tally file (bankExportProblems) besides its ledger: a line that does not fit the
// running balance may have been misread (the bridge's posting moves it back to review: postBankToTally guard 3), and a
// split with TDS at payment does not add up
function bankLineProblem(r){
  if (r.balOk === false) return fmtDate(r.date) + ": does not agree with the statement’s running balance, so it may have been misread — check the amount";
  if ((r.splits || []).length && num(r.tdsAtPay) > 0 && r.debit) return fmtDate(r.date) + ": a split with TDS at payment — remove the split or the TDS";
  // the split's parts (as bankVoucherXml takes them) must add up to the line (re-review: a rule's fixed split of 10,000 on
  // a payment of 5,000 made a voucher of Dr 10,000 against Cr 5,000)
  const sp = (r.splits || []).filter(x => x.ledger && exactLedger(x.ledger) && num(x.amt) > 0), tot = r2(sp.reduce((a, x) => a + num(x.amt), 0));
  if (sp.length && Math.abs(r2(tot - (r.debit || r.credit))) > 0.005) return fmtDate(r.date) + ": its split adds up to " + INR.format(tot) + ", not the " + INR.format(r.debit || r.credit) + " on the statement — set the split again";
  return "";
}
/* ---------- repairing a statement: read it again, match, correct (moved from src/js/21-repairing-a-statement.js) ---------- */
async function readPagesAgain(file, pages, force, progress){
  if (force === "claude") return (await claudeStatement(file, progress, pages)).rows;
  // a PDF with its text inside (free): read again from its text, every page, by the readers an upload uses (04-Dec-2026:
  // the running balance of the lines on one page needs the pages before and after it)
  if (!force && isPdf(file)) try {
    const tp = await pdfTextPages(file, progress);
    if (tp.reduce((a, p) => a + p.items.reduce((c, it) => c + it.s.length, 0), 0) >= 50){
      const ps = [parseByLines(tp)]; try { ps.push(await parsePdfStatement(file)); } catch (e){}
      const best = ps.filter(p => p && p.rows && p.rows.length).sort((a, c) => scoreParse(c) - scoreParse(a) || (readsBetter(c, a) ? 1 : readsBetter(a, c) ? -1 : 0))[0];
      if (best){ best.rows.meta = best.meta; best.rows.whole = true; return best.rows; }
    }
  } catch (e){}
  const all = await statementImages(file);
  const picked = pages ? pages.map(n => ({canvas: all[n - 1], page: n})).filter(x => x.canvas) : all.map((c, i) => ({canvas: c, page: i + 1}));
  const out = [];
  for (let i = 0; i < picked.length; i++){
    if (progress) progress((force === "google" ? "Google OCR: page " : "Reading page ") + picked[i].page);
    const src = cropCanvas(picked[i].canvas, 0, 0, picked[i].canvas.width, picked[i].canvas.height);
    if (force !== "google") enhanceCanvas(src);
    const words = (force === "google" ? await googleWords(src) : await ocrWords(src))
      .filter(w => (w.conf == null || w.conf > 20) && String(w.s).trim())
      .map(w => ({s: fixOcrNumber(String(w.s).trim()), x: w.x, y: src.height - w.y - w.h, w: w.w, h: w.h}));
    out.push({items: words, page: picked[i].page});
  }
  const byHead = parseByHeadings(out), byLine = parseByLines(out.map(p => ({items: joinOcrWords(p.items), page: p.page})));
  const pick = [byHead, byLine].filter(Boolean).sort((a, c) => (c.rows || []).length - (a.rows || []).length)[0];
  return (pick && pick.rows) || [];
}
// The statement read again (04-Dec-2026, a statement read wrongly before "+" deposits were read): each line read again is
// matched to the statement's line of the same date and printed balance, in date order. A line not in the statement is put
// in its place; a line whose amount or side differs is corrected when the line read again fits the running balance. The
// statement's lines keep everything a person decided (ledger, type, state, splits, notes): only the amount changes. A
// line already in Tally is never changed: counted (inTally) for the words. Nothing is changed here: the caller applies fix.
function bankReconcile(rows, found, accId, keys, opening){
  const near = (a, b2) => a != null && b2 != null && Math.abs(num(a) - num(b2)) <= 0.011, fpOf = r => [accId, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|");
  const F = found.filter(c => c && c.date && c.balance != null && (c.debit || c.credit)).map(c => Object.assign({}, c));
  if (F.length > 1 && F[0].date > F[F.length - 1].date) F.reverse();
  checkBalances(F, {});
  // matched day by day, in order (the longest run of lines alike: a day's lines can return to the same balance, so a
  // line is never matched to a later one of that balance past the lines between), a line of the same amount too first
  const at = new Array(F.length).fill(-1), byDay = (list) => { const o = {}; list.forEach((x, i) => (o[x.date] = o[x.date] || []).push(i)); return o; };
  const fd = byDay(F), sd = byDay(rows);
  Object.keys(fd).forEach(d => {
    const A = fd[d], Z = sd[d] || [], n = A.length, m = Z.length, W = m + 1, dp = new Float64Array((n + 1) * W);
    const sc = (i, j) => { const c = F[A[i]], r = rows[Z[j]]; return !near(r.balance, c.balance) ? 0 : near(r.debit, c.debit) && near(r.credit, c.credit) ? 2 : 1; };
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--){ const q = sc(i, j); dp[i * W + j] = Math.max(dp[(i + 1) * W + j], dp[i * W + j + 1], q ? q + dp[(i + 1) * W + j + 1] : 0); }
    for (let i = 0, j = 0; i < n && j < m;){ const q = sc(i, j); if (q && dp[i * W + j] === q + dp[(i + 1) * W + j + 1]){ at[A[i]] = Z[j]; i++; j++; } else if (dp[(i + 1) * W + j] >= dp[i * W + j + 1]) i++; else j++; }
  });
  // the line read again fits: after the one read before it (for the first, the statement's line before its match)
  const fits = k => k ? F[k].balOk === true : at[0] >= 0 && near(r2(num(at[0] ? rows[at[0] - 1].balance : opening) - F[0].debit + F[0].credit), F[0].balance);
  const fix = [], ins = {}, have = new Set(rows.map(r => r.fp || fpOf(r)));
  let inTally = 0; const tally = [];
  F.forEach((c, k) => {
    const j = at[k];
    if (j >= 0){
      const r = rows[j];
      // (an amount the reading again only worked out from the balances never replaces one read from the page)
      if (near(r.debit, c.debit) && near(r.credit, c.credit) || !fits(k) || (c.repaired && !r.repaired)) return;
      if (bankInTally(r)){ inTally++; tally.push({r, debit: c.debit, credit: c.credit}); return; }
      fix.push({r, debit: c.debit, credit: c.credit});
      return;
    }
    // missing: put before the next matched line (at the end when none), when it fits; never a second copy of a line the
    // statement holds unmatched in that place (its balance read otherwise)
    if (!fits(k)) return;
    let next = rows.length; for (let q = k + 1; q < F.length; q++) if (at[q] >= 0){ next = at[q]; break; }
    let prevJ = -1; for (let q = k - 1; q >= 0; q--) if (at[q] >= 0){ prevJ = at[q]; break; }
    if (rows.slice(prevJ + 1, next).some(r => r.date === c.date && near(r.debit, c.debit) && near(r.credit, c.credit))) return;
    const fp = fpOf(c);
    if (have.has(fp) || (keys && keys[fp])) return;
    have.add(fp); c.fp = fp; delete c.balOk; delete c.fixedDir;
    (ins[next] = ins[next] || []).push(c);
  });
  const out = [], added = [];
  for (let j = 0; j <= rows.length; j++){ (ins[j] || []).forEach(c => { out.push(c); added.push(c); }); if (j < rows.length) out.push(rows[j]); }
  return {rows: out, added, fix, inTally, tally};
}
// a correction put on its line: the amount and side, its narration without the amount the old reading put in it, its
// fingerprint (and the statement's record of it) moved with it
function bankFixApply(f, accId, keys, sid){
  const r = f.r, old = r.fp, from = num(r.debit) || num(r.credit), side = !!num(r.debit) !== !!num(f.debit), was = {ledger: r.ledger, vtype: r.vtype};
  r.narr = String(r.narr || "").replace(/(^|\s)\+\s?[\d,]+\.\d{2}(?=\s|$)/, " ").replace(/\s+/g, " ").trim();
  Object.assign(r, {debit: f.debit, credit: f.credit}); delete r.repaired; delete r.fixedDir; delete r.noAmt;
  r.fp = [accId, r.date, r.debit, r.credit, r.balance === null ? "" : r.balance, normName(r.narr).slice(0, 30)].join("|");
  if (old && keys[old] === sid) delete keys[old];
  keys[r.fp] = sid;
  // (review of 04-Dec-2026) what was decided for the old amount does not hold for the new one: the line goes back to review,
  // its split, bill and invoice links cleared (bankUnlink). Its side changed: its type worked out again and its ledger only
  // a suggestion to confirm. Its amount only: ledger and type kept. Said on the line (amtFix)
  if (typeof bankUnlink === "function") bankUnlink(r);
  r.ledger = was.ledger || "";
  r.vtype = side ? (r.ledger && typeof vtypeFor === "function" ? vtypeFor(r, r.ledger) : r.debit ? "Payment" : "Receipt") : was.vtype;
  if (side) r.userSet = false;
  r.state = r.ledger ? "suggested" : "attention";
  r.amtFix = {from, to: num(r.debit) || num(r.credit), side, at: new Date().toISOString()};
  return true;
}
// a line in Tally whose amount the statement gives otherwise, noted by a person: no longer holds the statement
function bankTallyDiffAck(id){
  const b = B(), st = curStmt(), r = b && b.rows.find(x => x.id === id);
  if (!r || !r.tallyDiff) return;
  r.tallyDiff.ack = {at: new Date().toISOString(), by: (S.account && S.account.me && S.account.me.email) || "this computer"};
  const chk = checkBalances(b.rows, {opening: st.opening, closing: st.closing});
  st.badRows = chk.bad; st.tallyDiff = b.rows.filter(x => x.tallyDiff && !x.tallyDiff.ack).length;
  saveBank({rows: true, stmts: true}); render();
}
// (next-dash-words-tests) what is still not right with a statement whose lines all fit: never "Every line fits" beside it
function stmtStill(sumOk, cut){ return (sumOk === false ? " The statement\u2019s opening and closing do not agree with its lines." : "") + (cut ? " Some pages were not read." : ""); }
// lines already in Tally whose amount reads otherwise now: left as they are, said
function tallyLeft(k){ return k ? " " + k + (k === 1 ? " line is" : " lines are") + " already in Tally, so " + (k === 1 ? "it was" : "they were") + " left as " + (k === 1 ? "it is" : "they are") + ": the statement now reads " + (k === 1 ? "its amount" : "their amounts") + " differently, so check " + (k === 1 ? "it" : "them") + " in Tally." : ""; }
// all: the whole statement read again (More › Read this statement again; the banner of a page missing), lines held or not:
// nothing changed unless every line then follows its balance
async function fixBreaks(force, all){
  const b = B(), st = curStmt();
  if (!b || !st) return;
  const bad = breakRows();
  const okN = b.rows.filter(r => r.amtOk && r.balOk !== false).length;
  if (!bad.length && !all){ toast(okN ? "No line is held now: " + okN + (okN === 1 ? " line was" : " lines were") + " checked by a person and still do" + (okN === 1 ? "es" : "") + " not follow the running balance." + stmtStill(st.summaryOk, st.cut) : stmtStill(st.summaryOk, st.cut) ? "No line is held now." + stmtStill(st.summaryOk, st.cut) : "Every line already fits the running balance."); return; }
  // the file: as chosen on this computer, else this browser's copy or the firm's documents; else asked for again
  let file = S.files["st:" + st.id];
  if (!file && (st.docPath || (S.fileIndex && S.fileIndex.has("st:" + st.id)))) try { file = await FileStore.get(b.cid, "st:" + st.id, st.docPath, st.fileName); } catch (e){ file = null; }
  if (!file){ b.fixWant = force || "free"; b.fixAll = !!all; toast("The statement file is not on this computer. Choose " + st.fileName + " again so it can be read again; nothing is changed until then."); const el = document.getElementById("bankIn"); if (el) el.click(); return; }
  const pages = all ? null : pagesToFix(bad);
  if (pages && !pages.length){ toast("These lines do not say which page they came from. Upload the statement again to repair it."); return; }
  const was = bad.length;
  b.busy = (all ? "Reading the statement again" : "Reading " + pages.length + " page" + (pages.length === 1 ? "" : "s") + " again") + " (" + (force === "claude" ? "Claude" : force === "google" ? "Google OCR" : "free") + ")\u2026"; render();
  try {
    const found = await readPagesAgain(file, pages, force, m => { b.busy = m + "\u2026"; render(); });
    const keys = (await BankDB.get("keys:" + b.cid)) || {};
    const merged = bankReconcile(b.rows, found, st.acctId, keys, st.opening);
    // lines in Tally the statement gives another amount: said on each line until a person notes it (TallyDiffs)
    merged.tally.forEach(t => { if (!t.r.tallyDiff || t.r.tallyDiff.debit !== t.debit || t.r.tallyDiff.credit !== t.credit) t.r.tallyDiff = {debit: t.debit, credit: t.credit, at: new Date().toISOString()}; });
    st.tallyDiff = b.rows.filter(x => x.tallyDiff && !x.tallyDiff.ack).length;
    if (!merged.added.length && !merged.fix.length){ b.busy = ""; if (merged.tally.length) saveBank({rows: true, stmts: true}); toast((all ? "The statement was read again: nothing new was found." : "Nothing new was found on " + (pages.length === 1 ? "that page" : "those pages") + ". The missing entries may not be printed there.") + tallyLeft(merged.inTally)); render(); return; }
    // checked on copies first: nothing is changed unless fewer lines are held (the whole statement: unless none is)
    const fixed = new Map(merged.fix.map(f => [f.r, f]));
    const chkNew = checkBalances(merged.rows.map(r => fixed.has(r) ? Object.assign({}, r, {debit: fixed.get(r).debit, credit: fixed.get(r).credit, noAmt: false}) : Object.assign({}, r)), {opening: st.opening, closing: st.closing});
    if (all ? chkNew.bad > 0 : chkNew.bad >= was){
      b.busy = ""; render();
      toast((all ? "The statement was read again but its lines would not all follow the running balance (" : "Those pages were read again but the balances did not improve (") + chkNew.bad + " would not fit). Nothing was changed.");
      return;
    }
    merged.added.forEach((r, i) => Object.assign(r, {id: st.id + "-fix" + Date.now() + "-" + i, dec: decodeNarr(r.narr, CO(b.cid).name), state: "attention", ledger: "", userSet: false}));
    const decided = f => f.r.state !== "attention" || !!f.r.ledger;
    const back = merged.fix.filter(decided).length, sides = merged.fix.filter(f => decided(f) && !!num(f.r.debit) !== !!num(f.debit)).length;
    const unlinked = merged.fix.filter(f => (f.r.splits || []).length || f.r.billId || (f.r.salesIds || []).length || num(f.r.tdsAtPay) > 0).length;
    merged.fix.forEach(f => { bankFixApply(f, st.acctId, keys, st.id); f.r.dec = decodeNarr(f.r.narr, CO(b.cid).name); });
    b.rows = merged.rows;
    merged.added.forEach(r => { keys[r.fp] = st.id; });
    const chk = checkBalances(b.rows, {opening: st.opening, closing: st.closing});
    st.n = b.rows.length; st.badRows = chk.bad; st.okRows = chk.okRows || 0; st.gapRows = chk.gaps || 0; st.fixedRows = chk.fixed;
    // the opening and closing printed, as read again from the whole file (only figures read from the file count as printed)
    const fm = found.whole || all ? found.meta || {} : {}, lb = b.rows.slice().reverse().find(r => r.balance !== null && r.balance !== undefined);
    if (fm.opening !== undefined && fm.opening !== null) st.printedOpening = fm.opening;
    if (fm.closing !== undefined && fm.closing !== null){ const alt = lb && (fm.closings || []).find(x => Math.abs(x.v - num(lb.balance)) <= 0.011); st.printedClosing = alt ? num(lb.balance) : fm.closing; st.printedClosingLabel = alt ? "" : ((fm.closings || []).find(x => Math.abs(x.v - fm.closing) <= 0.011) || {}).label || ""; }
    stmtRefigure(st, b.rows);          // its totals, opening, closing and their check from the lines as they are now
    st.counts = countStates(b.rows);
    await BankDB.set("stmt:" + b.cid + ":" + st.id, b.rows);
    await BankDB.set("keys:" + b.cid, keys);
    saveBank({rows: true, stmts: true});
    b.busy = ""; render();
    const n = (k, w) => k + " " + w + (k === 1 ? "" : "s");
    toast([merged.added.length ? n(merged.added.length, "line") + " added" : "", merged.fix.length ? n(merged.fix.length, "amount") + " corrected" : ""].filter(Boolean).join(" and ") + " from the statement. " +
      (chk.bad ? n(chk.bad, "line") + " still do" + (chk.bad === 1 ? "es" : "") + " not fit." : chk.okRows ? "No line is held now; " + chk.okRows + " checked by a person still do" + (chk.okRows === 1 ? "es" : "") + " not follow the running balance." : stmtStill(st.summaryOk, st.cut) ? "No line is held now." : "Every line now fits the running balance.") + stmtStill(st.summaryOk, st.cut) +
      (back ? " " + n(back, "line") + " went back to review because the statement now reads " + (back === 1 ? "its" : "their") + " amount" + (sides ? " or side" : "") + " differently: " + (sides ? "check the ledger and type, then" : "check and") + " mark " + (back === 1 ? "it" : "them") + " Ready again." : "") +
      (unlinked ? " The split, bill or invoice link and TDS at payment were cleared on " + n(unlinked, "line") + ": set them again for the new amount." : "") + tallyLeft(merged.inTally));
  } catch (e){
    b.busy = ""; render();
    toast("Could not read those pages: " + errCopy(e && e.code));
  }
}

// A statement with no account number whose bank is another bank's, or one of a client's several accounts: the person
// chooses its account, or a new one (never made silently); in an upload of several files, once for each bank if they
// say so. The account, null for a new one, false when none was chosen
async function bankAskAccount(co, meta, file, files){
  const bk = String(meta.bank || "").toLowerCase(), u = bankAskAccount;
  if (u.sameFor && u.sameFor.files === files && bk in u.sameFor.by) return co.bankAccounts.find(a => a.id === u.sameFor.by[bk]) || null;
  const more = files.length - files.indexOf(file) - 1;
  const ans = await askConfirm({check: more > 0 ? "Use this account for the other " + (more === 1 ? "file" : more + " files") + " from " + (meta.bank || "this bank") + " in this upload" : "", title: "Which bank account is " + file.name + "?", ok: "Use this account",
    body: esc("No account number could be read" + (meta.bank ? "; the statement names " + meta.bank : "") + ". Choose the account it belongs to:") +
      '<p><select id="bankAccPick" style="width:100%">' + co.bankAccounts.map(a => '<option value="' + esc(a.id) + '">' + esc((bankNameOf(a.ledger || "") || a.bank || "Bank") + (a.last4 ? " \u00b7\u00b7" + a.last4 : "") + (a.ledger ? " (" + a.ledger + ")" : "")) + "</option>").join("") +
      '<option value="new">A new ' + esc(meta.bank || "bank") + " account</option></select></p>",
    read: () => (document.getElementById("bankAccPick") || {}).value});
  if (!ans) return false;
  const acc = ans.data === "new" ? null : co.bankAccounts.find(a => a.id === ans.data) || null;
  if (ans.check && acc){ if (!u.sameFor || u.sameFor.files !== files) u.sameFor = {files, by: {}}; u.sameFor.by[bk] = acc.id; }
  return acc;
}
// every name above on globalThis, for legacy.js in the React app (its own declaration: a test reading one name by
// name, tests/harness.js, does not take this line with it)
function bankGuardsOn(){ if (typeof globalThis === "object") Object.assign(globalThis, {bankAskAccount, readPagesAgain, bankReconcile, bankFixApply, bankTallyDiffAck, stmtStill, tallyLeft, fixBreaks, checkBalances, stmtRefigure, stmtTotals, bankHidKey, bankHidden, stmtMissing, stmtMissingWords, bankAmtOkValid, bankLinks, bankClaims, bankUnlink, bankSalesOf, bankSalesAlloc, bankAccIs, bankLineProblem, markSalesReceived}); }
bankGuardsOn();
/* @react-lazy: end */
