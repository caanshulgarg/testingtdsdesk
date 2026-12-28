/* @react-lazy: begin 96-bank-card.js (the React app loads this file with the Bank screen, Purchase › Credit cards, an upload and every posting of bank lines: app/src/lib/bankCard.js; build.py react_parts) */
/* ================================================================== */
/* Credit card statements (the owner, 17-Dec-2026: "a separate tab in */
/* Purchase"): read, reviewed and posted by the bank statements' own  */
/* engine, with the card's liability ledger                           */
/* ================================================================== */
// A card is a bank account of the client (co.bankAccounts) with kind "card": its statements, lines, fingerprints, repeats,
// rules, suggestions, guards and posting are the Bank page's. What differs is put on the names the bank code calls, from
// here, so legacy.js does not grow (its size budget): readStatement (a card statement is read by the card reader),
// BankOverlap.take (the account is marked a card, or asked), bankAccIs (a card is never a bank account's statement nor
// the other way round), vtypeFor and bankVoucherXml (the card's ledger is a liability: Journal unless the other side is
// cash or bank), patternFor (fees, GST on fees, finance charges, late fees, EMI, cashback, the payment of the card) and
// postBankToTally / learnRows (a payment of the card posted from one side is never posted again from the other).
// acc.kind: "card" (a credit card: said by a person, or uploaded in Purchase › Credit cards), "card?" (its statement's
// own title says credit card: asked once), "bank" (a person said it is a bank account: never asked again); none: a bank
// account as before. Recognition only ever suggests, from strong title marks (the review history of
// src/js/96-bank-upload-say.js: guessing "credit card" from a savings statement's linked card box failed six times).

// the statement's title: a short line that IS the heading ("HDFC Bank Credit Card Statement"), never a sentence about one
const CARD_TITLE = /^[\W_]*(?:[A-Za-z&.]+\s+){0,5}credit\s*card\s+statement(?:\s+of\s+account)?[\W_]*$/i;
const CARD_MARKS = {
  number: /(?:^|[^\dXx*•])(?:[Xx*•]{4}|\d{4})[ -]?(?:[Xx*•]{4}|\d{2}[Xx*•]{2})[ -]?[Xx*•]{4}[ -]?\d{4}(?![\d])/,
  total: /\btotal\s+(?:amount\s+)?dues?\b|\btotal\s+payment\s+due\b/i,
  minimum: /\bmin(?:imum)?\.?\s+(?:amount\s+|amt\.?\s+)?(?:payment\s+)?due\b/i,
  dueDate: /\bpayment\s+due\s+date\b|\bdue\s+date\b/i,
  limit: /\bcredit\s+limit\b/i
};
// a bank statement's own table heading: never a card statement. Withdrawals and deposits and a balance; or a Date heading
// with an amount (Amount, Dr/Cr, Debit, Credit, Withdrawal, Deposit) and a running Balance column (not a card's summary:
// "Previous Balance", "Opening Balance", "Available Balance"); a heading split over two lines is read joined
const CARD_VETO = /\b(?:withdrawals?|debits?|paid\s*out)\b.*\b(?:deposits?|credits?|paid\s*in)\b.*\bbalance\b/i;
const CARD_VETO_DATE = /\b(?:txn\s*|tran\s*|transaction\s*|value\s*)?date\b/i, CARD_VETO_AMT = /\b(?:amount|amt|dr\s*\/\s*cr|cr\s*\/\s*dr|debit|credit|withdrawals?|deposits?|dr|cr)\b/i;
const cardVetoLine = l => { const t = String(l || ""), u = t.replace(/\b(?:previous|opening|available|outstanding|total|minimum|reward)\s+(?:points\s+)?balance\b/gi, " "); return CARD_VETO.test(u) || (CARD_VETO_DATE.test(u) && /\bbal(?:ance)?\b\.?/i.test(u) && CARD_VETO_AMT.test(u.replace(CARD_VETO_DATE, " "))); };
// summary lines, never a transaction
const CARD_SUMMARY = /total\s+(?:amount\s+)?dues?|minimum\s+(?:amount\s+)?due|min\.?\s+amt|credit\s+limit|cash\s+limit|available\s+(?:credit|cash)|payment\s+due\s+date|statement\s+date|statement\s+period|billing\s+period|previous\s+(?:balance|statement)|opening\s+balance|closing\s+balance|purchases?\s*\/\s*debits|payments?\s*\/\s*credits|reward\s+points?\s+(?:summary|earned|balance|opening)|^\W*total\b|page\s+\d+\s+of/i;
const CARD_FX = /\b(USD|EUR|GBP|AED|SGD|AUD|CAD|JPY|CHF|HKD|THB|MYR|SAR|QAR|NZD|CNY)\b/;
const CARD_MONEY = /(^|[\s(])([-+]?\s?(?:₹|Rs\.?|INR)?\s?\(?\d[\d,]*\.\d{2}\)?)(?:\s*(Cr|CR|cr|Dr|DR|dr|C|D)\b)?(?=\s|$)/g;
const CARD_ISSUERS = [["SBI Card", /\bSBI\s*Card\b/i], ["American Express", /\bamerican\s+express\b|\bamex\b/i], ["HDFC Bank", /\bHDFC\b/i], ["ICICI Bank", /\bICICI\b/i], ["Axis Bank", /\bAxis\s+Bank\b/i],
  ["Kotak Mahindra Bank", /\bKotak\b/i], ["IDFC First Bank", /\bIDFC\b/i], ["IndusInd Bank", /\bIndusInd\b/i], ["Yes Bank", /\bYes\s+Bank\b/i], ["RBL Bank", /\bRBL\b/i], ["AU Small Finance Bank", /\bAU\s+Small\b/i], ["Standard Chartered", /\bStandard\s+Chartered\b/i], ["HSBC", /\bHSBC\b/i], ["Citibank", /\bCiti\s*bank\b/i]];

// what makes a text a card statement: {title, marks: [...], veto, last4}
function cardMarksOf(lines){
  const top = lines.slice(0, 40), all = lines.join("\n"), marks = Object.keys(CARD_MARKS).filter(k => CARD_MARKS[k].test(all));
  const num = (all.match(CARD_MARKS.number) || [""])[0].replace(/^[^\dXx*•]/, ""), last4 = (num.match(/(\d{4})$/) || ["", ""])[1];
  return {title: top.some(l => CARD_TITLE.test(l.trim())), marks, veto: lines.some((l, i) => cardVetoLine(l) || (i + 1 < lines.length && cardVetoLine(l + " " + lines[i + 1]))), last4, number: num};
}
// read as a card statement: the title and two more marks, no bank table heading; or (cards: the client's confirmed card
// accounts) its masked number is one of them; or it was uploaded in Purchase › Credit cards (tab)
function cardDecide(lines, cards, tab){
  const m = cardMarksOf(lines);
  // (never without the card's number: which card it is decides the account; a bank account is never guessed)
  if (m.veto || !m.last4) return null;
  const known = m.last4 && (cards || []).find(a => a.last4 === m.last4);
  if (known && known.kind === "bank") return null;
  // (the marks besides the number: total due, minimum due, due date, credit limit)
  const more = m.marks.filter(k => k !== "number").length;
  if (m.title && more >= 2) return Object.assign(m, {how: "title"});
  // a card the client confirmed, or Purchase › Credit cards: still two of its figures, never the number alone (a savings
  // statement names a card it pays: "CC BILLPAY 4375XXXXXXXX1234")
  if (known && known.kind === "card" && more >= 2) return Object.assign(m, {how: "known"});
  if (tab && (m.title || more >= 2)) return Object.assign(m, {how: "tab"});
  return null;
}

// a page's words as lines, top to bottom, each its words left to right (pdfTextPages' items)
function cardLinesOf(pages){
  const out = [];
  (pages || []).forEach((p, pi) => {
    const items = (p.items || []).slice().sort((a, b) => b.y - a.y || a.x - b.x), rows = [];
    items.forEach(it => { const r = rows.find(x => Math.abs(x.y - it.y) <= Math.max(2.5, (it.h || 8) * 0.35)); if (r) r.items.push(it); else rows.push({y: it.y, items: [it]}); });
    rows.sort((a, b) => b.y - a.y).forEach(r => out.push({t: r.items.sort((a, b) => a.x - b.x).map(it => it.s).join("  "), page: pi + 1}));
  });
  return out;
}
function cardAmt(s){
  const t = String(s || "").trim(), neg = /^-|^\(.*\)$/.test(t), v = parseFloat(t.replace(/[^\d.]/g, ""));
  return isFinite(v) ? {v: Math.round(v * 100) / 100, neg} : null;
}
// (a date written month first, "September 20, 2026", as some issuers print the period: read as 20 September 2026)
const cardDate = s => { const t = String(s || "").trim().replace(/^([A-Za-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{2,4})$/, "$2 $1 $3"), d = typeof bankDate === "function" ? bankDate(t) : ""; return d && d > "1990" && d < "2100" ? d : ""; };
const CARD_LEAD = /^\s*(\d{1,2}[\/\-.]\d{1,2}[\/\-.]\d{2,4}|\d{1,2}[\s\-]?(?:jan|feb|mar|apr|may|jun|jul|aug|sept?|oct|nov|dec)[a-z]*[\s\-,]*\d{2,4})\b\s*(?:\d{1,2}:\d{2}(?::\d{2})?\s*(?:[AP]M\s*)?)?(.*)$/i;
// one line of text: {date, narr, debit, credit, sure, fx} or null
function cardLine(text){
  const m = String(text || "").match(CARD_LEAD);
  if (!m || CARD_SUMMARY.test(text)) return null;
  const date = cardDate(m[1]); if (!date) return null;
  let rest = m[2] || "";
  // a second date at the start (the posting date beside the transaction date): not part of the description
  const d2 = rest.match(CARD_LEAD); if (d2 && cardDate(d2[1])) rest = d2[2] || "";
  const ms = [...rest.matchAll(CARD_MONEY)];
  if (!ms.length) return {date, unread: /\d/.test(rest)};
  const last = ms[ms.length - 1], a = cardAmt(last[2]), mark = (last[3] || "").toUpperCase();
  if (!a || !a.v) return null;
  let narr = rest.slice(0, ms[0].index + ms[0][1].length).trim(), fx = "";
  // a foreign amount printed before the rupee amount: kept in words, the rupee amount is the line's
  // (its currency code before it, "USD 120.00", or after it, "120.00 USD")
  if (ms.length > 1){
    const before = rest.slice(0, last.index), f = before.match(new RegExp(CARD_FX.source + "\\s*([\\d,]+\\.\\d{2})(?:\\s+\\d{1,6})*\\s*$")), g = before.match(new RegExp("([\\d,]+\\.\\d{2})\\s*" + CARD_FX.source + "(?:\\s+\\d{1,6})*\\s*$"));
    if (f) fx = f[1] + " " + f[2]; else if (g) fx = g[2] + " " + g[1];
  }
  narr = narr.replace(new RegExp("\\s*" + CARD_FX.source + "\\s*$"), "").replace(/^\d{6,}\s+/, "").replace(/(\s+-?\d{1,6})+\s*$/, "").replace(/\s{2,}/g, " ").trim();
  if ((narr.match(/[A-Za-z]/g) || []).length < 3) return null;
  const credit = /^C/.test(mark) || (!mark && a.neg) || /^\s*\+/.test(last[2]), sure = !!mark || a.neg || /^\s*\+/.test(last[2]);
  // (a bank's layout is told by arithmetic, never by a count of amounts: a card prints a foreign amount, reward points
  // with decimals or an EMI's loan amount beside the line's. A 0.00 among three or more amounts, before the last, is
  // the empty Withdrawal or Deposit column of a bank's table; the amount and the last one are checked as a running
  // balance across the lines: cardRows)
  const money = ms.map(m => cardAmt(m[2])).filter(Boolean), nz = money.filter(m => m.v);
  const bankish = money.length >= 3 && money.slice(0, -1).some(m => !m.v);
  const pa = !fx && nz.length > 1 ? nz[nz.length - 2] : null;
  return {date, narr, debit: credit ? 0 : a.v, credit: credit ? a.v : 0, sure, fx, mark: /^C/.test(mark) || (!mark && a.neg) || /^\s*\+/.test(last[2]) ? "C" : mark ? "D" : "", two: pa && pa.v ? [pa.v, a.v] : null, bankish};
}
// words that say money came to the card, for a statement that marks no line Cr (direction read from the words then)
const CARD_IN_WORDS = /payment\s+received|thank\s+you|\brefund|revers|cash\s*back|\bcredit\s+adj|\bwaive|\bpayment\s*-?\s*(?:neft|imps|upi|bbps|net\s*banking|auto\s*debit)|\bautopay\b/i;
// the statement's lines from its lines of text
function cardRows(lines){
  const rows = [], chain = [], marks = [];
  let unread = 0, prev = null, bankish = 0;
  lines.forEach(l => {
    const t = typeof l === "string" ? l : l.t, x = cardLine(t);
    if (x && x.unread){ unread++; prev = null; return; }
    if (x){ prev = {date: x.date, valueDate: "", narr: x.narr, ref: "", page: l.page || null, debit: x.debit, credit: x.credit, balance: null, dirSure: x.sure, fx: x.fx || undefined}; marks.push(x.mark); if (x.bankish) bankish++; if (x.two) chain.push([rows.length, x.two]); rows.push(prev); return; }
    // a description wrapped onto the next line (no date, no amount)
    // (never across a page: the next page's heading is not the description's)
    if (prev && t && (l.page || 0) === (prev.page || 0) && !CARD_SUMMARY.test(t) && !/\d[\d,]*\.\d{2}/.test(t) && /[A-Za-z]{3}/.test(t) && t.length < 60 && !CARD_TITLE.test(t)) { prev.narr += " " + t.replace(/\s{2,}/g, " ").trim(); return; }
    prev = null;
  });
  // two amounts at the end of the lines that run as a balance (the one before plus or minus this line's amount is this
  // line's last): a bank statement's amount and running balance, never a card's lines
  let runs = 0;
  for (let i = 1; i < chain.length; i++){ const [p, q] = [chain[i - 1][1], chain[i][1]]; if (chain[i][0] === chain[i - 1][0] + 1 && (Math.abs(r2(p[1] - q[0]) - q[1]) <= 0.011 || Math.abs(r2(p[1] + q[0]) - q[1]) <= 0.011)) runs++; }
  // (a 0.00 alone is no proof: a card's no-cost EMI, an empty foreign column or a GST split prints one; only when most
  // of the lines carry it)
  if (runs >= 2 || (chain.length === 2 && runs === 1) || bankish * 2 > rows.length) rows.balanceChain = Math.max(runs, bankish);
  // the side of a line printed with no mark: where the statement marks only its charges (Dr), an unmarked line is a
  // credit; anywhere, an unmarked line whose words say money came to the card (payment received, refund, reversal,
  // cashback) is a credit
  // (a real share of the lines marked Dr, none Cr: one Dr line, a reversal, does not turn the charges round)
  const nD = marks.filter(m => m === "D").length, dOnly = nD >= 2 && nD * 3 >= marks.length && !marks.includes("C");
  rows.forEach((r, i) => { if (!marks[i] && r.debit && (dOnly || CARD_IN_WORDS.test(r.narr))){ r.credit = r.debit; r.debit = 0; if (dOnly) r.dirSure = true; } });
  if (unread) rows.unread = unread;
  return rows;
}
// a sheet's rows with headings (Date, Description, Amount with Dr/Cr, or Debit and Credit): read by its columns
function cardSheetRows(grid){
  const T = v => (typeof cellText === "function" ? cellText(v) : String(v == null ? "" : v)).trim();
  for (let i = 0; i < Math.min(grid.length, 40); i++){
    const h = (grid[i] || []).map(c => T(c).toLowerCase()), col = {};
    h.forEach((c, k) => {
      if (col.date === undefined && /^(transaction\s*|txn\s*|tran\s*)?date$/.test(c)) col.date = k;
      else if (col.narr === undefined && /description|details|particulars|merchant|narration/.test(c)) col.narr = k;
      else if (col.drcr === undefined && /^(dr\s*\/\s*cr|cr\s*\/\s*dr|type|debit\s*\/\s*credit)$/.test(c)) col.drcr = k;
      else if (col.debit === undefined && /^(debit|dr\.?)(\s*amount|\s*\(.*\))?$/.test(c)) col.debit = k;
      else if (col.credit === undefined && /^(credit|cr\.?)(\s*amount|\s*\(.*\))?$/.test(c)) col.credit = k;
      else if (col.amount === undefined && /^amount\b|amount\s*\((?:in\s*)?(?:rs|inr|₹)|^(?:inr|₹)\s*amount/.test(c) && !/intl|foreign|usd/.test(c)) col.amount = k;
    });
    if (col.date === undefined || col.narr === undefined || (col.amount === undefined && col.debit === undefined)) continue;
    const rows = [];
    grid.slice(i + 1).forEach(r => {
      const date = cardDate(T(r[col.date])), narr = T(r[col.narr]);
      if (!date || !narr || CARD_SUMMARY.test(narr)) return;
      let debit = 0, credit = 0, sure = true;
      if (col.amount !== undefined){
        const raw = T(r[col.amount]), a = cardAmt(raw), t = (col.drcr !== undefined ? T(r[col.drcr]) : (raw.match(/(Cr|Dr|C|D)\s*$/i) || ["", ""])[1]).toUpperCase();
        if (!a || !a.v) return;
        const cr = /^C/.test(t) || (!t && a.neg);
        sure = !!t || a.neg;
        if (cr) credit = a.v; else debit = a.v;
      } else {
        const d = cardAmt(T(r[col.debit])), c = col.credit !== undefined ? cardAmt(T(r[col.credit])) : null;
        debit = d ? d.v : 0; credit = c ? c.v : 0;
        if (!!debit === !!credit) return;
      }
      rows.push({date, valueDate: "", narr, ref: "", page: null, debit, credit, balance: null, dirSure: sure});
    });
    return {rows, head: i};
  }
  return null;
}
// the statement's figures, not lines: period, statement date, due date, total due, minimum due, credit limit, previous
// balance; a label's value on its own line or under it (a row of labels with a row of values below)
function cardMeta(lines){
  const L = lines.map(l => (typeof l === "string" ? l : l.t) || ""), all = L.join("\n"), out = {};
  const D = "(\\d{1,2}[\\/\\-.]\\d{1,2}[\\/\\-.]\\d{2,4}|\\d{1,2}[\\s\\-]?[A-Za-z]{3,9}[\\s\\-,]*\\d{2,4}|[A-Za-z]{3,9}\\.?\\s+\\d{1,2},?\\s+\\d{4})";
  const per = all.match(new RegExp("(?:statement|billing)\\s+period\\s*:?\\s*(?:from\\s+)?" + D + "\\s*(?:to|-|–)\\s*" + D, "i"));
  if (per){ out.from = cardDate(per[1]); out.to = cardDate(per[2]); }
  const LAB = [["due", /total\s+(?:amount\s+)?dues?|total\s+payment\s+due/i, "amt"], ["min", /min(?:imum)?\.?\s+(?:amount\s+|amt\.?\s+)?(?:payment\s+)?due/i, "amt"], ["limit", {[Symbol.match]: t => { for (const m of t.matchAll(/credit\s+limit/gi)) if (!/avail(?:able|\.)\s$/i.test(t.slice(Math.max(0, m.index - 10), m.index))) return m; return null; }}, "amt"],   // (not after "available ": no look-behind, Safari before 16.4)
    ["prev", /previous\s+(?:statement\s+)?(?:balance|dues)|opening\s+balance|balance\s+b\/?f\b|balance\s+brought\s+forward/i, "amt"], ["dueDate", /payment\s+due\s+date|^\W*due\s+date/i, "date"], ["stDate", /statement\s+date/i, "date"]];
  const val = (s, kind) => { if (kind === "date"){ const m = s.match(new RegExp(D)); return m ? cardDate(m[1]) : ""; } const m = s.match(/(\d[\d,]*\.\d{2})\s*(Cr|Dr)?/i); return m ? (/cr/i.test(m[2] || "") ? -1 : 1) * parseFloat(m[1].replace(/,/g, "")) : null; };
  L.forEach((t, i) => {
    // (a reward points table's "Opening Balance" is points, never the card's previous balance)
    const hits = LAB.map(([k, re, kind]) => { const m = t.match(re); return m && !(k === "prev" && /reward|points?\b/i.test(t)) ? {k, kind, at: m.index, after: t.slice(m.index + m[0].length)} : null; }).filter(Boolean).sort((a, b) => a.at - b.at);
    if (!hits.length) return;
    // each label's value after it, before the next label on the line
    let left = 0;
    hits.forEach((h, j) => { const v = val(h.after.slice(0, j + 1 < hits.length ? hits[j + 1].at - (t.length - h.after.length) : undefined), h.kind); if (v !== null && v !== "") { if (out[h.k] === undefined) out[h.k] = v; h.got = true; } else left++; });
    if (!left) return;
    hits.splice(0, hits.length, ...hits.filter(h => !h.got));
    // a row of labels: the values in the same order on the next line
    const nx = L[i + 1] || "", ds = [...nx.matchAll(new RegExp(D, "g"))].map(m => cardDate(m[1])).filter(Boolean), as = [...nx.replace(new RegExp(D, "g"), " ").matchAll(/(\d[\d,]*\.\d{2})\s*(Cr|Dr)?/gi)].map(m => (/cr/i.test(m[2] || "") ? -1 : 1) * parseFloat(m[1].replace(/,/g, "")));
    if (hits.length < 2 && !ds.length && !as.length) return;
    hits.forEach(h => { const v = h.kind === "date" ? ds.shift() : as.shift(); if (v !== undefined && out[h.k] === undefined) out[h.k] = v; });
  });
  if (out.stDate && !out.to) out.to = out.stDate;
  return out;
}
function cardIssuer(lines){
  const top = lines.slice(0, 30).map(l => (typeof l === "string" ? l : l.t)).join("\n"), all = lines.map(l => (typeof l === "string" ? l : l.t)).join("\n");
  const hit = CARD_ISSUERS.find(([, re]) => re.test(top)) || CARD_ISSUERS.find(([, re]) => re.test(all));
  return hit ? hit[0] : "Credit card";
}
// the reading: {rows, meta} as readStatement gives a bank statement's, with meta.card (the figures, how it was told)
function cardParse(lines, grids, look){
  let rows = null;
  (grids || []).some(g => { const x = cardSheetRows(g); if (x && x.rows.length){ rows = x.rows; return true; } return false; });
  if (!rows) rows = cardRows(lines);
  // (a running balance: a bank statement's; read by the bank readers)
  if (rows.balanceChain) return {rows: [], meta: {}, method: "", balanceChain: rows.balanceChain};
  rows.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const f = cardMeta(lines), last4 = look.last4 || "";
  const card = {how: look.how, issuer: cardIssuer(lines), number: look.number || "", due: f.due, min: f.min, dueDate: f.dueDate || "", limit: f.limit, prev: f.prev, stDate: f.stDate || "",
    charges: Math.round(rows.reduce((a, r) => a + r.debit, 0) * 100) / 100, credits: Math.round(rows.reduce((a, r) => a + r.credit, 0) * 100) / 100};
  // the statement's own sum: previous balance + charges - payments and credits = total due (when all three are printed)
  // (within a rupee: a total due printed rounded; a total due of 0.00 is a card in credit: the sum is then at most 0)
  const net = typeof card.prev === "number" ? r2(card.prev + card.charges - card.credits) : null;
  if (net !== null && typeof card.due === "number") card.sumOk = card.due === 0 ? net <= 1 : Math.abs(net - card.due) <= 1;
  // the statement's own sum disowns the reading only when it is far off, as a reading of balances is: off by more than
  // all the charges (a charge only in the summary, finance charges, keep the lines, with the sum's warning); with no
  // previous balance printed, the one it would need is a credit larger than the total due and half the charges
  const implied = typeof card.due === "number" && card.due > 0 && typeof card.prev !== "number" ? r2(card.due - card.charges + card.credits) : null;
  if ((card.sumOk === false && card.due !== 0 && Math.abs(net - card.due) > Math.max(card.charges, 1)) || (implied !== null && implied < 0 && -implied > Math.max(card.due, card.charges / 2))) return {rows: [], meta: {}, method: "", sumBad: true};
  const meta = {acct: last4 ? "XXXXXXXXXXXX" + last4 : "", bank: card.issuer, ifsc: "", from: f.from || "", to: f.to || "", card};
  return {rows, meta, method: "Card statement reader", source: "card"};
}

// a PDF's first page, as lines: enough to tell a card statement (its title, number and figures are on it), so a bank
// statement is not read twice
async function cardPdfFirst(file){
  await ensurePdfJs();
  const pdf = await openPdfDoc(new Uint8Array(await file.arrayBuffer()));
  if (!pdf || !pdf.numPages) return [];
  const pg = await pdf.getPage(1), tc = await pg.getTextContent();
  return cardLinesOf([{items: (tc.items || []).filter(it => it.str && it.str.trim()).map(it => ({s: it.str.replace(/\s+/g, " ").trim(), x: it.transform[4], y: it.transform[5], w: it.width || 0, h: Math.abs(it.transform[3]) || 8}))}]);
}

/* ---------- the account ---------- */
const cardKind = a => (a && a.kind) || "";
const cardIs = a => cardKind(a) === "card";
const cardCo = () => { try { const b = typeof B === "function" ? B() : null; return CO(b ? b.cid : S.coId); } catch (e){ return null; } };
const cardAccs = co => ((co && co.bankAccounts) || []).filter(a => /^card/.test(cardKind(a)));
// the account of a line (its statement is the first part of its id) or of the statement open
function cardAccOf(r){
  const b = typeof B === "function" ? B() : null; if (!b) return null;
  const sid = r && r.id ? String(r.id).split("-")[0] : b.cur, st = (b.stmts || []).find(s => s.id === sid) || (typeof curStmt === "function" ? curStmt() : null);
  const co = CO(b.cid);
  return st ? ((co && co.bankAccounts) || []).find(a => a.id === st.acctId) || null : null;
}
// (a statement is a card's once its account is: a statement whose account is asked about stays where it was uploaded)
const cardStmtIs = (co, st) => !!st && cardIs(((co && co.bankAccounts) || []).find(a => a.id === st.acctId));
// the card ledger's group decides the vouchers: a card kept in Tally under Bank OD A/c (or Bank Accounts) is posted as a
// bank is; under Current Liabilities, Loans (Liability) or any other group as the liability it is (the group is the
// company's: never suggested to move)
const cardBankLike = acc => { const i = acc && typeof ledgerInfo === "function" ? ledgerInfo(((choiceGet(cardCo(), "bank:" + acc.id) || {}).value) || acc.ledger || "") : null; return !!(i && BANK_GROUPS.test(i.group || "")); };
// a ledger of the client's bank or cash (a Tally bank group, or a bank account's confirmed ledger)
function cardCashBank(name){
  const i = name && typeof ledgerInfo === "function" ? ledgerInfo(name) : null;
  if (i && BANK_GROUPS.test(i.group || "")) return true;
  const co = cardCo();
  return ((co && co.bankAccounts) || []).some(a => !/^card/.test(cardKind(a)) && ledNm(((choiceGet(co, "bank:" + a.id) || {}).value) || a.ledger || "").toLowerCase() === ledNm(name || "").toLowerCase() && !!name);
}
// the voucher type of a card line: Journal, unless the other side is cash or a bank (Payment: the bank pays the card;
// Receipt: cash drawn on the card), or the person chose Journal
function cardVtype(r, ledger, acc){
  if (!ledger) return "Journal";
  if (!cardCashBank(ledger)) return "Journal";
  return r.debit ? "Receipt" : "Payment";
}

// a card line as a Tally voucher: a charge is the expense (or party) Dr and the card Cr; a payment, refund, reversal or
// cashback is the card Dr and the bank (or party, or income) Cr. The card ledger carries no bank allocation (it is not a
// bank ledger in Tally); a bank on the other side does
function cardVoucherXml(row, acc, co){
  if (acc && acc.ledger && ledNm(row.ledger).toLowerCase() === ledNm(acc.ledger).toLowerCase()) throw new Error(fmtDate(row.date) + ": This is the credit card itself \u2014 choose the expense or party ledger");
  const vt0 = row.vtype === "Journal" ? "Journal" : cardVtype(row, row.ledger, acc), vt = xesc(vt0);
  const d = toTallyDate(row.date), amt2 = n => r2(n).toFixed(2), amount = row.debit || row.credit, out = !!row.debit, party = tallyLedgerName(row.ledger);
  const narr = ((row.ruleNarr ? row.ruleNarr + " | " : "") + String(row.narr || "").slice(0, 400) + (row.fx ? " | " + row.fx : "") + (row.billRef ? " | against " + row.billRef : "") + " | TDSDesk:" + fpHash(row.fp || row.id));
  const bankAlloc = sign => "<BANKALLOCATIONS.LIST>\n<DATE>" + d + "</DATE>\n<INSTRUMENTDATE>" + d + "</INSTRUMENTDATE>\n<TRANSACTIONTYPE>Others</TRANSACTIONTYPE>\n<PAYMENTFAVOURING>" + xesc(tallyLedgerName(acc.ledger)) + "</PAYMENTFAVOURING>\n<BANKERSDATE>" + d + "</BANKERSDATE>\n<AMOUNT>" + sign + amt2(amount) + "</AMOUNT>\n</BANKALLOCATIONS.LIST>\n";
  let dr = 0, cr = 0;
  const line = (ledger, d1, value, extra) => { if (d1) dr += value; else cr += value; return "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>" + xesc(tallyLedgerName(ledger)) + "</LEDGERNAME>\n<ISDEEMEDPOSITIVE>" + (d1 ? "Yes" : "No") + "</ISDEEMEDPOSITIVE>\n<AMOUNT>" + (d1 ? "-" : "") + amt2(value) + "</AMOUNT>\n" + (extra || "") + "</ALLLEDGERENTRIES.LIST>\n"; };
  const sundry = co.billwise && /sundry/i.test(((typeof knownLedgers === "function" && knownLedgers().get(party.toLowerCase())) || {group: ""}).group || "");
  const billAlloc = (d1, value) => sundry && row.billRef ? "<BILLALLOCATIONS.LIST>\n<NAME>" + xesc(row.billRef) + "</NAME>\n<BILLTYPE>Agst Ref</BILLTYPE>\n<AMOUNT>" + (d1 ? "-" : "") + amt2(value) + "</AMOUNT>\n</BILLALLOCATIONS.LIST>\n" : "";
  // (the bank's allocation only on a bank's ledger: Bank Accounts, Bank OD A/c, or a bank account's; never on cash)
  const gi = ledgerInfo(row.ledger), other = vt0 !== "Journal" && (gi && gi.group ? /bank accounts|bank od|bank occ/i.test(gi.group) : cardCashBank(row.ledger));
  const rid = typeof remoteIdFor === "function" ? remoteIdFor({id: fpHash(row.fp || row.id)}, null, row.fp || row.id) : "";
  let x = '<VOUCHER VCHTYPE="' + vt + '" ACTION="Create" OBJVIEW="Accounting Voucher View"' + (rid ? ' REMOTEID="' + xesc(rid) + '"' : "") + '>\n<DATE>' + d + "</DATE>\n<EFFECTIVEDATE>" + d + "</EFFECTIVEDATE>\n<VOUCHERTYPENAME>" + vt + "</VOUCHERTYPENAME>\n" +
    "<NARRATION>" + xesc(narr) + "</NARRATION>\n<PARTYLEDGERNAME>" + xesc(party) + "</PARTYLEDGERNAME>\n<PERSISTEDVIEW>Accounting Voucher View</PERSISTEDVIEW>\n<ISOPTIONAL>" + (co.bankOptional ? "Yes" : "No") + "</ISOPTIONAL>\n<ISCANCELLED>No</ISCANCELLED>\n";
  const splits = (row.splits || []).filter(sp => sp.ledger && exactLedger(sp.ledger) && num(sp.amt) > 0);
  if (out){
    if (splits.length) splits.forEach(sp => { x += line(sp.ledger, true, num(sp.amt)); });
    else x += line(party, true, amount, billAlloc(true, amount) + (other ? bankAlloc("-") : ""));
    x += line(acc.ledger, false, amount);
  } else {
    x += line(acc.ledger, true, amount);
    if (splits.length) splits.forEach(sp => { x += line(sp.ledger, false, num(sp.amt)); });
    else x += line(party, false, amount, billAlloc(false, amount) + (other ? bankAlloc("") : ""));
  }
  if (Math.abs(r2(dr - cr)) > 0.005) throw new Error(fmtDate(row.date) + ": the entry does not add up (Dr " + amt2(dr) + ", Cr " + amt2(cr) + ") \u2014 set its split again");
  return x + "</VOUCHER>\n";
}

/* ---------- suggestions: the card's own lines (rules, no AI) ---------- */
// the client's ledger for a kind of card line: the one a person chose before (co.bankLedgerNames), else one whose name says it
const CARD_LED = {
  cardFee: [/credit\s*card\s*(charges?|fees?)|card\s*(charges?|fees?)/i, /^bank\s*(charges?|chgs?|commission)/i],
  cardGst: [/input\s*igst|igst\s*input|igst\s*(credit|receivable|itc)|itc\s*igst/i, /^input\s*gst|gst\s*input|gst\s*receivable/i],
  cardInt: [/finance\s*charges?|interest\s*(on\s*)?(credit\s*card|cc)|credit\s*card\s*interest/i, /^interest\s*(paid|expenses?|on\s*loans?)|bank\s*interest\s*(paid|expense)/i],
  cardLate: [/late\s*(payment\s*)?(fees?|charges?)/i, /^bank\s*(charges?|chgs?)/i],
  cardCashback: [/cash\s*back|reward/i, /discount\s*(received|earned)/i],
  cardEmi: [/\bemi\b|card\s*loan|loan\s*on\s*(credit\s*)?card/i]
};
function cardStd(co, key){
  const chosen = co && co.bankLedgerNames && co.bankLedgerNames[key], ex = chosen && exactLedger(chosen);
  if (ex) return ex;
  const list = Array.from(knownLedgers().values()).filter(l => !l.pending);
  for (const re of CARD_LED[key] || []){ const hit = list.filter(l => re.test(l.name.trim()) && !BANK_GROUPS.test(l.group || "")); if (hit.length === 1) return hit[0].name; if (hit.length > 1) return hit.sort((a, b) => a.name.length - b.name.length)[0].name; }
  return key === "cardFee" || key === "cardLate" ? (typeof stdLedger === "function" ? stdLedger(co, "charges") : null) : null;
}
const CARD_KINDS = [
  ["cardGst", /\b(IGST|CGST|SGST|GST|SERVICE\s*TAX)\b/i, "GST on card fees and interest (IGST 18%)"],
  ["cardLate", /\blate\s*(payment\s*)?(fee|charge)|\bLPF\b|over\s*limit/i, "Late payment or over-limit fee"],
  ["cardInt", /\bfinance\s*charges?|\binterest\b|\bEMI\s*INT/i, "Finance charges or interest"],
  ["cardEmi", /\bEMI\b|\bloan\s*on\s*card|\bconverted\s*to\s*emi|\bEPP\b|\bflexipay|\bsmart\s*emi/i, "EMI: the purchase moved to an EMI on the card"],
  ["cardFee", /\b(annual|joining|renewal|membership|processing|cash\s*advance|forex\s*markup|markup|cross\s*currency|surcharge|fuel\s*surcharge|reward\s*redemption)\b.*\b(fees?|charges?)\b|\b(fees?|charges?)\b.*\b(annual|joining|renewal|membership)\b|\bmarkup\s*fee|\bcard\s*fees?\b|\bfee\b|\bsurcharge\b/i, "Card fee"],
  ["cardCashback", /\bcash\s*back|\breward(s)?\s*(credit|redemption|redeemed)/i, "Cashback or reward credit"]
];
// a card line's kind: the payment of the card (from a bank), or one of CARD_KINDS
function cardKindOf(r){
  const u = String(r.narr || "");
  if (r.credit && /payment\s+received|thank\s+you|\bpayment\s*-?\s*(?:neft|imps|upi|bbps|net\s*banking|auto\s*debit|ach|nach)|\bautopay\b|\bauto\s*debit\b/i.test(u)) return ["cardPay", "Payment of the card"];
  if (r.credit && /\bGST\b/i.test(u) && /\brevers|\brefund|\bwaive/i.test(u)) return ["cardGst", "GST on card fees reversed"];
  // (an EMI's own fee or charge, processing, pre-closure, foreclosure, is a card fee, never the loan; its GST is GST; an
  // instalment of principal and interest together is the EMI)
  const K = n => CARD_KINDS.find(k => k[0] === n);
  if (/\bEMI\b/i.test(u) && !K("cardGst")[1].test(u)){
    if (/\b(fees?|charges?)\b/i.test(u)) return K("cardFee");
    if (/principal/i.test(u)) return K("cardEmi");
  }
  for (const k of CARD_KINDS) if (k[1].test(u) && (k[0] !== "cardCashback" || r.credit)) return k;
  return null;
}
// the one bank account of the client that pays the card: its confirmed ledger, when exactly one bank account has one
function cardPayer(co){
  const l = ((co && co.bankAccounts) || []).filter(a => !/^card/.test(cardKind(a))).map(a => { const c = choiceGet(co, "bank:" + a.id); return c && c.state === "confirmed" ? exactLedger(c.value) : ""; }).filter(Boolean);
  return [...new Set(l)].length === 1 ? l[0] : "";
}
// a bank line that pays a card of the client: the card's confirmed ledger (its last 4 digits in the narration, or the
// client's one card and the words credit card)
function cardPaidFrom(r, co){
  if (!r.debit) return "";
  const u = String(r.narr || ""), cards = cardAccs(co).filter(a => cardIs(a)), led = a => { const c = choiceGet(co, "bank:" + a.id); return c && c.state === "confirmed" ? exactLedger(c.value) : ""; };
  const by4 = cards.filter(a => a.last4 && new RegExp("(?:^|\\D)" + a.last4 + "(?:\\D|$)").test(u) && /card|\bcc\b|billdesk|bbps|cred\b/i.test(u));
  if (by4.length === 1) return led(by4[0]) ? {ledger: led(by4[0]), acc: by4[0], how: "its last 4 digits " + by4[0].last4} : "";
  if (cards.length === 1 && /credit\s*card|\bcc\s*(payment|pymt|bill)|card\s*(payment|bill)/i.test(u)) return led(cards[0]) ? {ledger: led(cards[0]), acc: cards[0], how: "the words credit card"} : "";
  return "";
}
function cardPattern(row, co){
  const acc = cardAccOf(row);
  if (acc && cardIs(acc)){
    const k = cardKindOf(row);
    if (!k) return null;
    if (k[0] === "cardPay"){ const l = cardPayer(co); return l ? {ledger: l, level: "suggest", why: k[1] + ": paid from " + l + " (the client\u2019s one bank account with a ledger)", label: k[1], source: "pattern"} : null; }
    // (the owner, 17-Dec-2026) an EMI's conversion and its instalments: the card's own EMI loan ledger, as the default
    if (k[0] === "cardEmi"){ const e = cardEmiLedger(co, acc); return e ? {ledger: e.name, level: e.sure ? "auto" : "suggest", why: k[2] + ": the card\u2019s EMI loan ledger \u201c" + e.name + "\u201d" + (e.made ? " (to be made under " + e.group + " when it is posted)" : ""), label: "Card EMI loan", source: "pattern"} : null; }
    const l = cardStd(co, k[0]);
    return l ? {ledger: l, level: "suggest", why: k[2] + ": standard ledger \u201c" + l + "\u201d", label: k[2], source: "pattern"} : null;
  }
  const p = cardPaidFrom(row, co);
  return p ? {ledger: p.ledger, level: "suggest", why: "Pays the credit card " + (p.acc.bank || "") + " \u00b7\u00b7" + p.acc.last4 + " (" + p.how + ")", label: "Credit card payment", source: "pattern"} : null;
}

/* ---------- a payment of a card, posted once ---------- */
// co.cardPaid: what this client POSTED to Tally (a voucher Tally took, not an Optional one, not a Tally file) between its
// own accounts and cards, one record a line: {a: the account posted from, o: its ledger, l: the other side's ledger,
// amt, d: "out"/"in" (from a's side), dt, h: the line's tag, id, at}. A record counts only while the line it came from is
// still posted (its tag in b.postedTags, not "optional:": an Undo, Not in Tally or a posting taken back takes it off).
// A ready line of the other account (its ledger is a's ledger, the same amount, the other way, within 7 days):
//   - exactly one live record fits it and it fits no other ready line (the nearest date): In Tally, said (sure);
//   - else (two records, two lines, a record already taken by another line): ASKED at the press (r.goneSent.card, the
//     Bank page's "posted before; post again?": app/src/parts/bank/goneSent.js), never left out silently.
// (FinCom's copy of Tally, guard 2 of the posting, also sees the payment once the copy has it.)
const cardLed = (co, a) => ((choiceGet(co, "bank:" + a.id) || {}).value) || a.ledger || "";
const cardLk = n => ledNm(n || "").toLowerCase();
function cardPairRec(rows){
  const b = B(), co = b && CO(b.cid); if (!co) return 0;
  const t = b.postedTags || {};
  let n = 0;
  (rows || []).forEach(r => {
    const acc = cardAccOf(r); if (!acc || !r.ledger) return;
    const h = fpHash(r.fp || r.id), tag = t[h];
    // what Tally took (its posting's tag) is a sure record; a Tally file, or an Optional voucher, a weak one: never a
    // reason to call the other side In Tally, always one to ask before it is posted (w: "file" / "optional")
    const w = !tag ? "file" : /^optional:/.test(tag) ? "optional" : "";
    // a card line posted: kept by its date, amounts and side too, for another reading of it with a new fingerprint (L3)
    if (!w && cardIs(acc)){ const k = cardTwinKey(acc, r); if (k && !t[k]) t[k] = tag + "\n" + h; }
    const own = cardLed(co, acc);
    const other = (co.bankAccounts || []).find(a => a.id !== acc.id && cardLk(cardLed(co, a)) === cardLk(r.ledger));
    if (!own || !other || !(cardIs(acc) || cardIs(other))) return;
    co.cardPaid = (co.cardPaid || []).filter(x => x.h !== h).slice(-499);
    co.cardPaid.push(Object.assign({a: acc.id, o: own, l: r.ledger, amt: r2(r.debit || r.credit), d: r.debit ? "out" : "in", dt: r.date, h, id: r.id, at: new Date().toISOString()}, w ? {w} : {})); n++;
  });
  if (n) try { Store.saveCompany(co); } catch (e){}
  return n;
}
const cardDays = (a, b) => Math.abs((new Date(a) - new Date(b)) / 864e5);
// the records a line's other side could be (posted from another account, to this account's ledger, the same amount, the
// other way, within 7 days), nearest first: a posting still tagged (an Optional one now weak), or a weak record (a Tally
// file, an Optional voucher); a posting whose tag was taken off (Undo, Not in Tally, gone) is none
function cardPairCands(r, co, b){
  const acc = cardAccOf(r); if (!acc || !r.ledger) return [];
  // (no: a pair a person took back on this line, "Not this Tally entry": never paired with that record again)
  const own = cardLk(cardLed(co, acc)), h = fpHash(r.fp || r.id), t = (b && b.postedTags) || {}, used = co.cardPaidUsed || {}, no = r.cardPairNo || (r.cardPair && r.state !== "intally" ? r.cardPair : "");
  return (co.cardPaid || []).filter(x => x.a !== acc.id && x.h !== h && cardLk(x.l) === own && cardLk(x.o) === cardLk(r.ledger) &&
    Math.abs(x.amt - r2(r.debit || r.credit)) <= 0.005 && x.d === (r.debit ? "in" : "out") && cardDays(x.dt, r.date) <= 7 &&
    !(used[x.h] && used[x.h] !== h) && x.h !== no).map(x => !x.w && /^optional:/.test(t[x.h] || "") ? Object.assign({}, x, {w: "optional"}) : !x.w && x.chk && !t[x.h] ? Object.assign({}, x, {w: "recheck"}) : x)
    .sort((p, q) => cardDays(p.dt, r.date) - cardDays(q.dt, r.date));
}
// every ready line of the statement against the records (whatever a press picks: a select-and-post of one of two lines
// that fit is never sure): Map line id -> {sure, x}. Sure: one sure record fits the line and fits no other ready line.
// A line a person said to post anyway (r.goneSent.ok) is left out
const cardPairOpen = r => r.state === "ready" && r.ledger && !(r.goneSent && r.goneSent.ok);
function cardPairs(b){
  const co = b && CO(b.cid), out = new Map();
  if (!co || !(co.cardPaid || []).length || !b.rows) return out;
  const by = new Map(), back = new Map();
  b.rows.filter(cardPairOpen).forEach(r => { const c = cardPairCands(r, co, b); if (c.length){ by.set(r, c); c.forEach(x => back.set(x.h, (back.get(x.h) || 0) + 1)); } });
  by.forEach((c, r) => out.set(r.id, {sure: c.length === 1 && !c[0].w && back.get(c[0].h) === 1, x: c[0]}));
  return out;
}
// one line's answer, as cardPairs would give it, without working out every line: most lines have no record at all
// (the Post button asks it of each line; no cache to go stale)
function cardPairOne(b, r){
  const co = b && CO(b.cid);
  if (!co || !(co.cardPaid || []).length || !b.rows || !cardPairOpen(r)) return null;
  const c = cardPairCands(r, co, b);
  if (!c.length) return null;
  const sure = c.length === 1 && !c[0].w && !b.rows.some(o => o !== r && cardPairOpen(o) && cardPairCands(o, co, b).some(x => x.h === c[0].h));
  return {sure, x: c[0]};
}
// the key a card line is known by besides its fingerprint: its account, date, amounts and side (no balance on a card)
function cardTwinKey(acc, r){ return acc && r && r.date && (+r.debit || +r.credit) ? "c:" + fpHash([acc.id, r.date, r2(+r.debit || 0), r2(+r.credit || 0)].join("|")) : ""; }
// before a press posts (or makes a Tally file): a sure pair is In Tally, said; a doubtful one, and a card line that looks
// like one posted before under another reading (the same account, date, amount and side, not a line of this statement,
// and only one such line here), is marked to be asked (bankGoneAsk); never left out silently
function cardPairMark(b, ids){
  const co = b && CO(b.cid); if (!co) return 0;
  let n = 0, ask = 0;
  // (the marks of an earlier press are worked out again: a record taken off since no longer asks)
  b.rows.forEach(r => { if (r.goneSent && r.goneSent.card && !r.goneSent.ok) delete r.goneSent; });
  new Map(cardPairs(b)).forEach((p, id) => {
    const r = b.rows.find(x => x.id === id), acc = (co.bankAccounts || []).find(a => a.id === p.x.a) || {}, from = (acc.bank || "the other account") + (acc.last4 ? " \u00b7\u00b7" + acc.last4 : "");
    if (!r || (ids && !ids.includes(id))) return;
    if (!p.sure){ r.goneSent = {at: p.x.at, card: "pair", from, w: p.x.w || ""}; ask++; return; }
    (co.cardPaidUsed = co.cardPaidUsed || {})[p.x.h] = fpHash(r.fp || r.id);
    r.cardPair = p.x.h;
    r.prevState = r.state; r.state = "intally"; r.matchedAt = new Date().toISOString();
    r.tallyHow = "posted by FinCom from the statement of " + from + " on " + fmtDate(String(p.x.at).slice(0, 10)) + " (the same payment, seen from both sides)";
    n++;
  });
  // (L3) a card line known by its date, amounts and side as one posted before
  const acc0 = curStmt() && accountFor(curStmt()), t = b.postedTags || {};
  if (acc0 && cardIs(acc0)){
    const hs = new Set(b.rows.map(x => fpHash(x.fp || x.id))), cnt = {};
    b.rows.forEach(x => { const k = cardTwinKey(acc0, x); if (k) cnt[k] = (cnt[k] || 0) + 1; });
    b.rows.forEach(r => {
      if (r.state !== "ready" || (ids && !ids.includes(r.id)) || r.goneSent || t[fpHash(r.fp || r.id)]) return;
      const k = cardTwinKey(acc0, r), v = k && t[k]; if (!v || cnt[k] > 1) return;
      const [at, src] = String(v).split("\n");
      // (only while the line it came from is still posted)
      if (/^optional:/.test(at) || hs.has(src) || !t[src] || /^optional:/.test(t[src])) return;
      r.goneSent = {at: at.replace(/^(tally|unconfirmed):/, ""), card: "twin"}; ask++;
    });
  }
  if (n){ try { Store.saveCompany(co); } catch (e){} toast(n === 1 ? "1 card payment is already in Tally from the other statement: not posted again." : n + " card payments are already in Tally from the other statements: not posted again."); }
  if (n || ask) saveBank({rows: true});
  return n;
}

// (#8) a line marked In Tally by a sure pair goes back to ready only when its record is gone: taken off by the untag of
// a posting cleared on the other line (bankClearPosting and the other ways a posting is taken back: cardUntag), the
// record being kept on the client, synced. Never for a tag this browser does not hold, nor for this computer's copy of
// the other statement saying "ready" (it may be behind): the pair is kept then. Said once
async function cardPairHeal(b){
  const co = b && CO(b.cid); if (!co || !b.rows) return 0;
  const used = co.cardPaidUsed || {}, recs = new Set((co.cardPaid || []).map(x => x.h));
  let n = 0;
  b.rows.forEach(r => {
    if (!r.cardPair || r.state !== "intally" || recs.has(r.cardPair)) return;
    if (used[r.cardPair] === fpHash(r.fp || r.id)) delete used[r.cardPair];
    r.state = r.prevState && r.prevState !== "intally" ? r.prevState : "ready"; delete r.cardPair; delete r.tallyHow; delete r.matchedAt; n++;
  });
  if (n){ try { Store.saveCompany(co); } catch (e){} saveBank({rows: true}); toast(n === 1 ? "1 card payment is no longer posted from the other statement: it is back under Ready to post." : n + " card payments are no longer posted from the other statements: back under Ready to post."); render(); }
  return n;
}
// an untag of a line (src/js/22 bankUntag) with its posting cleared (Undo, Not in Tally, gone from Tally: the line no
// longer sent nor in Tally) takes its pairing record off; an untag of a line still in Tally ("Check in Tally again")
// keeps it, marked (chk): until it is posted again or found in Tally the other side is asked about, never let through
function cardUntag(b, r){
  const co = b && CO(b.cid), h = r && fpHash(r.fp || r.id);
  if (!co || !h || !(co.cardPaid || []).some(x => x.h === h)) return;
  if (r.state === "sent" || r.state === "intally") co.cardPaid.forEach(x => { if (x.h === h) x.chk = new Date().toISOString(); });
  else co.cardPaid = co.cardPaid.filter(x => x.h !== h);
  try { Store.saveCompany(co); } catch (e){}
}

/* ---------- the question, once per account ---------- */
// "card?" -> "card" (Yes) or "bank" (No: a bank account; never asked again)
function cardAnswer(accId, yes){
  const b = B(), co = CO(b ? b.cid : S.coId), a = ((co && co.bankAccounts) || []).find(x => x.id === accId);
  if (!a) return false;
  a.kind = yes ? "card" : "bank"; a.kindBy = (typeof choiceWho === "function" && choiceWho()) || ""; a.kindAt = new Date().toISOString();
  (b.stmts || []).forEach(s => { if (s.acctId === a.id){ if (yes) s.kind = "card"; else delete s.kind; } });
  // a card's ledger is not a bank's: a guess FinCom kept from the bank ledgers goes (a confirmed one stays)
  if (yes){ const c = choiceGet(co, "bank:" + a.id); if (c && c.state !== "confirmed") choiceGuess(co, "bank:" + a.id, cardLedGuess(co, a) || "", "its name says it is this card"); }
  Store.saveCompany(co);
  if (b && b.cid === co.id){ suggestAll(b.rows, true); saveBank({rows: true, stmts: true}); }
  if (yes && typeof S === "object"){ S.cardTab = true; }
  toast(yes ? "Kept as a credit card: its statements are under Purchase \u203a Credit cards." : "Kept as a bank account: it stays on the Bank page, and FinCom will not ask again.");
  render();
  return true;
}
// the ledger a card's name fits: one ledger, not a bank's, named credit card and carrying its last 4 digits or its issuer
function cardLedGuess(co, a){
  const list = Array.from(knownLedgers().values()).filter(l => !l.pending && /card|\bcc\b/i.test(l.name));
  const w = String(a.bank || "").split(" ")[0].toLowerCase();
  const by4 = list.filter(l => a.last4 && l.name.includes(a.last4)), byW = list.filter(l => w && l.name.toLowerCase().includes(w));
  return by4.length === 1 ? by4[0].name : byW.length === 1 ? byW[0].name : list.length === 1 ? list[0].name : "";
}
// the card ledger made (the Bank page's new ledger: src/js/22 createLedger, sent to Tally when the bridge is on, else with
// the next posting) in the group the company keeps its cards in (Current Liabilities, Loans (Liability), Bank OD A/c:
// the owner, 17-Dec-2026, "depends on the company"), and confirmed for the card
const CARD_LED_GROUPS = ["Current Liabilities", "Loans (Liability)", "Bank OD A/c"];
function cardNewLedger(accId, name, group){
  name = String(name || "").trim();
  if (!name){ toast("Enter the ledger name."); return false; }
  if (exactLedger(name)) return bankConfirmAccLedger(accId, exactLedger(name));
  if (!createLedger(name, CARD_LED_GROUPS.includes(group) ? group : CARD_LED_GROUPS[0])) return false;
  return bankConfirmAccLedger(accId, name);
}
// (the owner, 17-Dec-2026) a card's EMI loan: one ledger a card, "<issuer> Card <last 4> EMI Loan". One the client's Tally
// has (named EMI and carrying the card's last 4 digits, or its issuer when one only) is used; else it is made with the
// Bank page's new ledger (createLedger: created in Tally at once when Tally is connected, else with the posting that uses
// it), in the card ledger's own group, or under Loans (Liability) when the card is kept in a bank group. Never before
// the card's own ledger is confirmed (its group decides). {name, group, made} or null
const cardEmiName = a => (a.bank && a.bank !== "Credit card" ? a.bank.replace(/\s+Bank$/i, "").replace(/\s+Card$/i, "") + " " : "") + "Card" + (a.last4 ? " " + a.last4 : "") + " EMI Loan";
function cardEmiLedger(co, acc){
  const c = choiceGet(co, "bank:" + acc.id), own = c && c.state === "confirmed" ? exactLedger(c.value) : "";
  if (!own) return null;
  const name = cardEmiName(acc), gi = ledgerInfo(own), group = gi && gi.group && !BANK_GROUPS.test(gi.group) ? gi.group : "Loans (Liability)";
  // (a) the per-card name FinCom gives it, in Tally or made already (pending)
  if (exactLedger(name)) return {name: exactLedger(name), group, made: false, sure: true};
  // (b) one ledger of the client's Tally named for this card: "card", its last 4 digits, and EMI or loan; never the card's
  // own ledger, a bank's, one matched by the issuer alone, or the client's only EMI ledger
  const hits = acc.last4 ? Array.from(knownLedgers().values()).filter(l => /card/i.test(l.name) && new RegExp("(?:^|\\D)" + acc.last4 + "(?:\\D|$)").test(l.name) && /\bemi\b|loan/i.test(l.name) && cardLk(l.name) !== cardLk(own) && !BANK_GROUPS.test(l.group || "")) : [];
  if (hits.length === 1) return {name: hits[0].name, group: hits[0].group || "", made: false, sure: true};
  // else the per-card name proposed: made only at the press that posts it (cardEmiMake), never while suggesting
  return {name, group, made: true, sure: hits.length === 0};
}
// at a press (Post, Create Tally file): a card EMI loan ledger proposed for a ready line and not yet in Tally is made now,
// with the Bank page's new ledger (createLedger: sent to Tally with this posting, or at once when Tally is connected)
function cardEmiMake(b, ids){
  const co = b && CO(b.cid); if (!co || typeof createLedger !== "function") return 0;
  let n = 0;
  b.rows.forEach(r => {
    if (r.state !== "ready" || (ids && !ids.includes(r.id)) || !r.ledger || exactLedger(r.ledger)) return;
    const acc = cardAccOf(r); if (!acc || !cardIs(acc)) return;
    const e = cardEmiLedger(co, acc);
    if (e && e.made && cardLk(e.name) === cardLk(r.ledger) && createLedger(e.name, e.group)) n++;
  });
  return n;
}
// the name a new card ledger is offered with
const cardLedName = a => (a.bank && a.bank !== "Credit card" ? a.bank.replace(/\s+Bank$/i, "") + " " : "") + "Credit Card" + (a.last4 ? " " + a.last4 : "");

/* ---------- the statements a page shows ---------- */
// Purchase › Credit cards (S.cardTab) shows card statements; the Bank page the others. Leaving one for the other opens
// the newest statement of its kind (b.cur stays a statement of the page shown)
function cardScope(b){
  if (!b || !b.stmts || b.loading) return;
  // (a pair whose other side was taken back: put back after the drawing, not in it)
  if (b.rows && b.rows.some(r => r.cardPair && r.state === "intally") && !b.cardHealing){ b.cardHealing = 1; setTimeout(() => { Promise.resolve(cardPairHeal(b)).catch(() => 0).finally(() => { b.cardHealing = 0; }); }, 0); }
  const co = CO(b.cid), want = !!(typeof S === "object" && S.cardTab), st = b.stmts.find(s => s.id === b.cur);
  if (st && cardStmtIs(co, st) === want) return;
  const mine = b.stmts.filter(s => cardStmtIs(co, s) === want);
  if (!st && !mine.length) return;
  const to = mine.slice().sort((x, y) => String(x.uploadedAt || "").localeCompare(String(y.uploadedAt || ""))).pop();
  if (b.scopeTo === (to ? to.id : "")) return;
  b.scopeTo = to ? to.id : "";
  if (to) setTimeout(() => { Promise.resolve(openStatement(to.id, true)).then(() => { b.scopeTo = null; render(); }); }, 0);
  else { bankFlush(); b.cur = null; b.rows = []; b.rowsOf = null; b.scopeTo = null; setTimeout(render, 0); }
}
const cardStmts = (b, card) => { const co = CO(b.cid); return (b.stmts || []).filter(s => cardStmtIs(co, s) === !!card); };

/* ---------- on the bank code's names (installed once) ---------- */
function cardInstall(){
  const G = globalThis;
  if (G.cardOn) return;
  G.cardOn = true;
  const rs0 = G.readStatement;
  // (a statement re-read with Claude or Google: as before; a card reading is never sent to Claude)
  if (typeof rs0 === "function") G.readStatement = async function (file, progress, force, opts){
    if (force || !file) return rs0.apply(this, arguments);
    let lines = null, grids = null;
    const sheet = /\.(xlsx|xls|xlsm|csv|txt)$/i.test(file.name || "");
    try {
      if (sheet){ grids = await gridsFromSheet(file); lines = [].concat(...grids.map(g => g.map(r => ({t: r.map(c => (typeof cellText === "function" ? cellText(c) : String(c == null ? "" : c))).filter(Boolean).join("  ")})))); }
      else if (typeof isPdf === "function" && isPdf(file)) lines = await cardPdfFirst(file);
    } catch (e){ lines = null; }
    const co = cardCo(), tab = !!(typeof S === "object" && S.cardTab), look = lines && lines.length ? cardDecide(lines.map(l => l.t), cardAccs(co).concat(((co && co.bankAccounts) || []).filter(a => cardKind(a) === "bank")), tab) : null;
    if (look){
      // (a PDF: only its first page was looked at; read whole now)
      if (!sheet) try { lines = cardLinesOf(await pdfTextPages(file)); } catch (e){ lines = null; }
      // (page 1 was judged above; a later page's words are never a veto, its lines are: a running balance, or a 0.00 in a
      // bank table's empty column, cardRows; terms, a reward points or EMI table of a card statement are not)
      const p = lines ? cardParse(lines, grids, look) : {rows: []};
      if (p.rows.length){ p.meta.card.tab = tab; p.diag = {file: file.name, size: file.size, tried: [{method: p.method, rows: p.rows.length, score: p.rows.length}]}; return p; }
    }
    // read as a bank statement (as before); in Purchase › Credit cards, said so (Bank.jsx CardBar). A file whose first
    // page is a card's (look) but whose card reading did not hold: the bank reading only when it agrees with its own
    // running balance; else nothing is kept, said plainly (never wrong lines)
    const p = await rs0.apply(this, arguments);
    if (look && p && Array.isArray(p.rows)){
      // (every line its own amount and its balance: an amount the bank reader made up from two balances is no reading)
      const rows = p.rows.map(r => Object.assign({}, r)), hasBal = r => r.balance !== null && r.balance !== undefined && r.balance !== "";
      // (a bank printing the balance once a day: the lines that carry one agree, the others have their own amount)
      let bad = !rows.length || !rows.some(hasBal) || rows.some(r => r.repaired || r.noAmt);
      if (!bad && typeof checkBalances === "function") try { bad = checkBalances(rows, Object.assign({}, p.meta || {})).bad > 0; } catch (e){ bad = true; }
      if (bad) throw {code: "card_unsure", message: "its first page is a credit card's (card \u00b7\u00b7" + look.last4 + "), but its lines do not add up as a card statement (to its total due) nor as a bank statement (to a running balance), so nothing was kept. Upload the card's own statement PDF or its Excel/CSV download", diag: Object.assign({file: file.name, size: file.size}, p.diag || {})};
    }
    if (tab) try { const b = B(); if (b) b.cardSay = {kind: "bank", file: file.name, at: Date.now()}; } catch (e){}
    return p;
  };
  // a card is never a bank account's statement, nor a bank statement a card's
  const ai0 = G.bankAccIs;
  if (typeof ai0 === "function") G.bankAccIs = function (a, meta, last4){
    const card = !!(meta && meta.card), isCard = /^card/.test(cardKind(a));
    if (meta && (card !== isCard)) return false;
    return ai0.apply(this, arguments);
  };
  const BO = G.BankOverlap;
  if (BO && typeof BO.take === "function" && !BO.take.card){
    const take0 = BO.take;
    BO.take = async function (parsed, acc){
      const x = await take0.apply(this, arguments), c = parsed && parsed.meta && parsed.meta.card;
      if (c && x && x.st){
        const co = cardCo();
        x.st.kind = "card"; x.st.card = c;
        // in Purchase › Credit cards the person said it is a card; else its title suggested it: asked once
        if (!cardIs(acc)){ acc.kind = c.tab ? "card" : "card?"; acc.kindBy = c.tab ? "uploaded in Purchase \u203a Credit cards" : "FinCom"; acc.kindAt = new Date().toISOString(); }
        const g = choiceGet(co, "bank:" + acc.id);
        if (!(g && g.state === "confirmed")) choiceGuess(co, "bank:" + acc.id, cardLedGuess(co, acc) || "", "its name says it is this card");
        try { Store.saveCompany(co); } catch (e){}
        x.say = x.say.replace(/(\d+) transactions/, "$1 card lines");
        if (acc.kind === "card?") x.say += " It looks like a credit card statement: say whether this account is a credit card.";
      }
      return x;
    };
    BO.take.card = true;
  }
  const vt0 = G.vtypeFor;
  if (typeof vt0 === "function") G.vtypeFor = function (row, ledger){
    const acc = cardAccOf(row);
    if (acc && cardIs(acc) && !cardBankLike(acc)) return cardVtype(row, ledger, acc);
    // a bank's line to a card's ledger: the bank code counts any account's ledger as a bank's (a Contra), but a card kept
    // as a liability is not: a Payment (or a Receipt), as Tally takes it
    // (only a confirmed card; its ledger's group known and not a bank's: a group not known keeps the bank code's Contra)
    const v = vt0.apply(this, arguments), co = cardCo(), card = v === "Contra" && ledger && cardAccs(co).find(a => cardIs(a) && cardLk(cardLed(co, a)) === cardLk(ledger)), gi = card && ledgerInfo(ledger);
    if (card && gi && gi.group && !BANK_GROUPS.test(gi.group)) return row.debit ? "Payment" : "Receipt";
    return v;
  };
  const vx0 = G.bankVoucherXml;
  if (typeof vx0 === "function") G.bankVoucherXml = function (row, acc, co){
    if (acc && cardIs(acc) && !cardBankLike(acc)) return cardVoucherXml(row, acc, co);
    return vx0.apply(this, arguments);
  };
  const pf0 = G.patternFor;
  if (typeof pf0 === "function") G.patternFor = function (row, co){
    let p = null;
    try { p = cardPattern(row, co); } catch (e){ p = null; }
    return p || pf0.apply(this, arguments);
  };
  const ut0 = G.bankUntag;
  if (typeof ut0 === "function") G.bankUntag = function (b, r){ try { cardUntag(b, r); } catch (e){} return ut0.apply(this, arguments); };
  const lr0 = G.learnRows;
  if (typeof lr0 === "function") G.learnRows = function (rows, src){
    if (src === "sent") try { cardPairRec(rows); } catch (e){}
    return lr0.apply(this, arguments);
  };
  // the payment of a card posted once (cardPairMark), and nothing of an account asked about: before either press
  const before = (ids) => {
    const b = B(), st = b && curStmt(), acc = st && accountFor(st);
    if (acc && cardKind(acc) === "card?"){ toast("Nothing was posted: first say whether " + (acc.bank || "this account") + (acc.last4 ? " \u00b7\u00b7" + acc.last4 : "") + " is a credit card (the question above its lines)."); return false; }
    if (!b) return true;
    cardEmiMake(b, Array.isArray(ids) ? ids : null);
    cardPairMark(b, Array.isArray(ids) ? ids : null);
    // (#4) an automatic run never asks: a card line that would be asked about is left out of it, marked on its line
    // ("Maybe already in Tally …: posting asks you first"), for a person's press
    // (an automatic run: its own lines, of its run, not a person's press while another client's run goes on)
    const run = typeof AutoPost === "object" && AutoPost.posting && AutoPost.posting.run;
    if (run && Array.isArray(ids) && ids.length && ids.every(id => { const r = b.rows.find(x => x.id === id); return r && r.auto && r.auto.run === run; })){
      const ask = b.rows.filter(r => ids.includes(r.id) && r.state === "ready" && r.goneSent && r.goneSent.card && !r.goneSent.ok);
      if (ask.length){ toast(ask.length + (ask.length === 1 ? " card line was" : " card lines were") + " not posted automatically: " + (ask.length === 1 ? "it" : "they") + " may be in Tally already from the other statement. Posting asks you first."); return ids.filter(id => !ask.some(r => r.id === id)); }
    }
    return true;
  };
  const pb0 = G.postBankToTally;
  if (typeof pb0 === "function") G.postBankToTally = async function (ids){
    let go = true;
    try { const b = B(); if (b) await cardPairHeal(b); } catch (e){}
    try { go = before(ids); } catch (e){}
    if (!go) return Promise.resolve();
    if (Array.isArray(go)){ if (!go.length) return Promise.resolve(); return pb0.call(this, go); }
    return pb0.apply(this, arguments);
  };
  // (a Tally file asks as a posting does: bankGoneAsk is the posting's, not the file's)
  const xb0 = G.exportBankXml;
  if (typeof xb0 === "function") G.exportBankXml = async function (ids){
    try {
      { const b0 = B(); if (b0) await cardPairHeal(b0); }
      const go = before(ids);
      if (!go) return;
      if (Array.isArray(go)) ids = go;
      const b = B();
      if (b && typeof bankGoneAsk === "function" && b.rows.some(r => r.state === "ready" && r.goneSent && r.goneSent.card && !r.goneSent.ok && (!ids || ids.includes(r.id)))){
        const keep = await bankGoneAsk(b, Array.isArray(ids) ? ids : null);
        if (keep === false) return;
        // (Cancel: the asked lines are left out of the file, the others go)
        const left = b.rows.filter(r => r.state === "ready" && r.goneSent && r.goneSent.card && !r.goneSent.ok).map(r => r.id);
        if (left.length) ids = (keep || b.rows.filter(r => r.state === "ready").map(r => r.id)).filter(id => !left.includes(id));
      }
    } catch (e){}
    return xb0.call(this, ids);
  };
  // a card statement whose account is not yet said to be a card ("card?"): never posted until answered
  const sw0 = G.bankSendWhy;
  if (typeof sw0 === "function") G.bankSendWhy = function (r, b){
    let w = sw0.apply(this, arguments);
    // (a card EMI loan ledger proposed and made at the press: counted as the press will send it)
    if (w === "ledger") try { const acc = cardAccOf(r), co = cardCo(), e = acc && cardIs(acc) && cardEmiLedger(co, acc); if (e && e.made && cardLk(e.name) === cardLk(r.ledger) && !(r.splits || []).length && !r.tdsAtPay) w = ""; } catch (e){}
    if (w) return w;
    const acc = cardAccOf(r);
    if (acc && cardKind(acc) === "card?") return "card?";
    // (the number on the button: a payment of a card already posted from the other side, surely, is not counted; never
    // one a person said to post anyway; sure-ness over every ready line of the statement, as the press works it out)
    try { const bb = b || B(), p = bb ? cardPairOne(bb, r) : null; if (p && p.sure) return "posted"; } catch (e){}
    return w;
  };
}
cardInstall();
// Purchase › Credit cards is left by any other way to a page of the client (its tabs set S.cardTab after this)
(function (){
  const G = globalThis, g0 = G.goClient;
  if (typeof g0 === "function" && !g0.card){ G.goClient = function (){ if (typeof S === "object") S.cardTab = false; return g0.apply(this, arguments); }; G.goClient.card = true; }
})();
if (typeof globalThis === "object") Object.assign(globalThis, {cardMarksOf, cardDecide, cardLinesOf, cardLine, cardRows, cardSheetRows, cardMeta, cardParse, cardVoucherXml, cardVtype, cardKindOf, cardPattern, cardPaidFrom,
  cardPairRec, cardPairCands, cardPairs, cardPairOne, cardTwinKey, cardPairMark, cardPairHeal, cardUntag, cardAnswer, cardLedGuess, cardNewLedger, cardLedName, cardEmiLedger, cardEmiMake, cardEmiName, CARD_LED_GROUPS, cardScope, cardStmts, cardStmtIs, cardAccOf, cardIs, cardKind, cardInstall});
/* @react-lazy: end */
