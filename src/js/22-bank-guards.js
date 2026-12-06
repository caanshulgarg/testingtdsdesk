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
  if (rows.length > 1 && rows[0].date > rows[rows.length - 1].date) rows.reverse();    // newest-first statements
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
    r.balOk = false; bad++;
  };
  for (let i = 0; i < rows.length; i++){
    const r = rows[i];
    if (seen && i) seen.add(same(rows[i - 1]));
    // the balance after the line before: its own; for a line Claude read without one, the balance before it moved by its
    // amount (never "nothing before, so it fits": the next line is checked all the same); a sheet's empty cell, as before
    if (i){ const q = rows[i - 1]; carry = has(q.balance) ? q.balance : q.needBal && has(carry) ? r2(carry - q.debit + q.credit) : null; }
    r.balOk = null; if (r.gap) delete r.gap;
    // a line Claude read without its balance is held, never left unchecked (next-bank-none-left)
    if (!has(r.balance)){ if (r.needBal) hold(r); continue; }
    // after a line Claude read without its balance: never "nothing known, so it fits", never turned round to fit that
    // line's unchecked amount; nor a line a person checked: as read, or held
    const prev = carry, after = i && rows[i - 1].needBal && !has(rows[i - 1].balance);
    if (!has(prev)){ if (after) hold(r); else { r.balOk = true; known++; } continue; }
    known++;
    if (fits(prev, r, r.balance)){ r.balOk = true; delete r.amtOk; continue; }
    if (after || r.amtOk){ hold(r); continue; }
    if (!r.dirSure && fits(prev, {debit: r.credit, credit: r.debit}, r.balance)){ const d = r.debit; r.debit = r.credit; r.credit = d; r.balOk = true; r.fixedDir = true; fixed++; delete r.amtOk; continue; }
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
  if (meta.opening === undefined && rows.length && rows[0].balance !== null) meta.opening = r2(rows[0].balance + rows[0].debit - rows[0].credit);
  if (meta.closing === undefined && rows.length && rows[rows.length - 1].balance !== null) meta.closing = rows[rows.length - 1].balance;
  const totDr = r2(rows.reduce((a, r) => a + r.debit, 0)), totCr = r2(rows.reduce((a, r) => a + r.credit, 0));
  const summaryOk = meta.opening !== undefined && meta.closing !== undefined ? Math.abs(r2(meta.opening - totDr + totCr) - meta.closing) <= 0.011 : null;
  return {bad, fixed, known, totDr, totCr, summaryOk, od: !!od, odMaybe, gaps, okRows};
}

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
// why (optional, filled): {otherBank} both banks sure and different, {otherNumber} both full numbers and different,
// {otherIfsc} both IFSCs and different, {weak} only the last four digits to go on: the question's words (bankSayAccount, src/js/96: "of another bank" only when it is)
function bankAccIs(a, meta, last4, noAlias, why){
  // an account a person said a statement of another number is (acc.aliases: "It is <account>", src/js/96-bank-upload-say.js):
  // only a statement of the same bank, and of the same IFSC when the statement has one (review 2 of 04-Dec-2026: a masked
  // SBI ··9999 said to be ICICI ··4321 took a real HDFC ··9999 there unasked). Never for another client's account (noAlias)
  if (!noAlias && (a.aliases || []).some(x => bankAliasIs(x, meta, last4))) return true;
  // a masked number (its last four digits) only of the same bank: review 6, another bank's account ending in the same four
  // digits (another client's, or the client's own) overruled the person's own "It is <account>" answer. The banks are
  // compared only when BOTH are sure (fix round 3): the account's by its IFSC or the name it was made with from a heading
  // or an IFSC (acc.bankBy, src/js/22-written-rules.js); the statement's by its IFSC or its heading (statementMeta
  // bankBy). An account saved before (base's list-order name) or named from a sheet's narration is never sure: matched by
  // its last four as before the branch. The same bank in any common form (SBI, State Bank of India, SBIN) is one bank; a
  // bank FinCom does not know is never another bank. A statement whose bank is a guess (bankBy "guess": also an IFSC read
  // from a row under the headings, a party's in a narration) is never of another bank: the last four, and the IFSCs when
  // both sides have one, as before the branch (check round 1 of fix round 2 of 06-Dec)
  const bk = v => String(v || "").toLowerCase().replace(/\b(bank|ltd|limited|of|the)\b|[^a-z]/g, "");
  const SHORT = {SBIN: "sbi statebank state", HDFC: "hdfc", ICIC: "icici", UTIB: "axis", KKBK: "kotak kotakmahindra", PUNB: "pnb punjabnational",
    BARB: "bob baroda", YESB: "yes", IDFB: "idfc idfcfirst", INDB: "indusind", CNRB: "canara", UBIN: "ubi union unionindia", BKID: "boi india",
    CBIN: "cbi central centralindia", IDIB: "indian", UCBA: "uco", FDRL: "federal", RATN: "rbl ratnakar", AUBL: "au ausmallfinance ausmallfinancebank",
    IOBA: "iob indianoverseas", MAHB: "bom mahabank maharashtra", PSIB: "psb punjabsind punjabandsind", SIBL: "sib southindian", IBKL: "idbi"};
  const names = typeof BANK_NAMES === "object" ? BANK_NAMES : [];
  const byName = v => { const k = bk(v); if (!k) return ""; const c = Object.keys(SHORT).find(c => c.toLowerCase() === k || SHORT[c].split(" ").includes(k) || names.some(z => z[0] === c && bk(z[1]) === k)); return c || ""; };
  const byIfsc = v => { const c = /^[A-Z]{4}0/i.test(v || "") ? String(v).slice(0, 4).toUpperCase() : ""; return SHORT[c] ? c : ""; };
  // (an account made before the branch has no bankBy: its IFSC may be a narration's, base read any labelled one, so its
  // bank is never sure: check round 2 of fix round 3, the next month's masked statement was refused as "of another bank")
  const sureOf = (bank, ifsc, by) => ifsc ? byIfsc(ifsc) : (by === "head" || by === "ifsc") ? byName(bank) : "";
  const p = a.bankBy === "head" || a.bankBy === "ifsc" ? sureOf(a.bank, a.ifsc, a.bankBy) : "", q = meta.bankBy === "head" || meta.bankBy === "ifsc" ? sureOf(meta.bank, meta.ifsc, meta.bankBy) : "";
  const other = !!(p && q && p !== q && bk(a.bank) !== bk(meta.bank));
  const full = v => /^\d{9,}$/.test(String(v || "").replace(/^0+/, "")) ? String(v).replace(/^0+/, "") : "", x = full(a.acct), y = full(meta.acct);
  // (why.weak: matched, if at all, by the last four digits alone, with no IFSC, full number or sure bank on both sides)
  if (why && typeof why === "object") Object.assign(why, {otherBank: other, otherNumber: !!(x && y && x !== y), otherIfsc: !!(meta.ifsc && a.ifsc && a.ifsc !== meta.ifsc),
    weak: !(x && y) && !(meta.ifsc && a.ifsc) && !(p && q)});
  if (x && y) return x === y;
  return !!last4 && a.last4 === last4 && (!meta.ifsc || !a.ifsc || a.ifsc === meta.ifsc) && !other;
}
function bankAliasIs(x, meta, last4){
  const bk = v => String(v || "").toLowerCase().replace(/\b(bank|ltd|limited|of|the)\b|[^a-z]/g, "");
  if (!bk(x.bank) || bk(x.bank) !== bk(meta.bank)) return false;
  const full = v => /^\d{9,}$/.test(String(v || "").replace(/^0+/, "")) ? String(v).replace(/^0+/, "") : "", a = full(x.acct), b = full(meta.acct);
  if (a && b) return a === b;
  // (a masked alias never for a statement that carries its full number: review 5, that number was another client's)
  if (b) return false;
  return !!last4 && x.last4 === last4 && (!meta.ifsc || x.ifsc === meta.ifsc);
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
// every name above on globalThis, for legacy.js in the React app (its own declaration: a test reading one name by
// name, tests/harness.js, does not take this line with it)
function bankGuardsOn(){ if (typeof globalThis === "object") Object.assign(globalThis, {checkBalances, bankAmtOkValid, bankLinks, bankClaims, bankUnlink, bankSalesOf, bankSalesAlloc, bankAccIs, bankLineProblem, markSalesReceived}); }
bankGuardsOn();
/* @react-lazy: end */
