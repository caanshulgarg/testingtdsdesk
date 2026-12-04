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
      p = has(v) ? v : r.noBal && has(p) ? r2(p - r.debit + r.credit) : null;
    }
    return {o, n};
  };
  // the lines that do not fit with the balances times sg, none turned round
  const misfit = sg => { let p = has(meta.opening) && sg < 0 ? -Math.abs(meta.opening) : meta.opening, n = 0; rows.forEach(r => { const v = has(r.balance) ? sg * r.balance : null; if (has(v) && has(p) && !fits(p, r, v)) n++; if (has(v)) p = v; }); return n; };
  // an opening or closing printed with Cr is in credit (statementMeta: crPrinted): a reader that took Deposit for
  // Withdrawal fits as an overdraft as well, so it is never read as one (re-review of the bank audit)
  const sure = rows.some(r => has(r.balance)) && rows.every(r => !has(r.balance) || r.dirSure) && !meta.crPrinted;
  // (or every side its Withdrawal or Deposit column gives, under the columns' headings, and no balance printed with a sign:
  // the balances fit as an overdraft and not as printed, every line of it: review 5)
  const colSure = !sure && rows.some(r => has(r.balance)) && rows.every(r => !has(r.balance) || ((r.dirSure || r.colSide) && r.balance >= 0)) && !meta.crPrinted && !(meta.opening < 0);
  let odMaybe = 0;
  if ((sure || colSure) && !chain(1) && (od = chain(-1)) && od.n >= (sure ? (has(meta.opening) ? 1 : 2) : Math.max(2, Math.ceil(rows.filter(r => has(r.balance)).length * 0.8)))){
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
    // the first line after an opening printed without a sign (no Dr, Cr or minus) that its balance as printed follows from
    // only as overdrawn: whether the opening or every balance after it is the overdraft nothing tells: held with that
    // question (sideAsk), never turned round nor taken either way (review 5: an opening read now refused the file)
    if (!i && has(meta.opening) && prev === meta.opening && meta.opening > 0 && !meta.crPrinted && !od && !r.dirSure && (fits(-prev, r, r.balance) || fits(prev, r, -r.balance))){ r.sideAsk = r.unsure = true; hold(r); continue; }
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
  // lines printed without their balance (noBal) before a line held or turned round: their sides were worked out to reach that
  // line's balance, so they are no surer than it: held with it (review 5: only the line carrying the day's balance was held)
  for (let i = rows.length - 1; i > 0; i--){
    if (rows[i].balOk !== false && !rows[i].fixedDir) continue;
    for (let j = i - 1; j >= 0 && rows[j].noBal && !has(rows[j].balance); j--) if (rows[j].balOk !== false && (rows[j].debit || rows[j].credit)) hold(rows[j]);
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
/* stmtMissingWords, bankTallyDiffAck, stmtStill, readPagesAgain, bankReconcile, bankFixApply, tallyLeft, fixBreaks, bankAskAccount:
   src/js/96-bank-overlap.js (needed only on the Bank page or an upload: loaded with the Bank screen and before an upload,
   out of the app's first file; review 3) */
// every name above on globalThis, for legacy.js in the React app (its own declaration: a test reading one name by
// name, tests/harness.js, does not take this line with it)
function bankGuardsOn(){ if (typeof globalThis === "object") Object.assign(globalThis, {checkBalances, stmtRefigure, stmtTotals, bankHidKey, bankHidden, stmtMissing, bankAmtOkValid, bankLinks, bankClaims, bankUnlink, bankSalesOf, bankSalesAlloc, bankAccIs, bankLineProblem, markSalesReceived}); }
bankGuardsOn();
/* @react-lazy: end */
