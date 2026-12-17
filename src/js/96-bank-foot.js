/* @react-lazy: begin 96-bank-foot.js (loaded with BankOverlap: app/src/lib/bankOverlap.js, which uploadStatements loads first, src/js/22) */
// next-fix-bank-narration (the owner, 17-Dec-2026): a PDF statement read without its headings (parseByLines, src/js/20)
// joined to the last line of each page the text printed below the table (HDFC: "HDFC BANK LIMITED", "Contents of this
// statement will be considered correct...", "State account branch GSTN...", "...GSTIN number details...") and the next
// page's head above its table ("Page No .: 2", "Account Branch :", the address); and put the Chq./Ref.No. printed beside
// the narration's first line inside the narration, between its wrapped lines. For each page, before its lines are joined
// (bankFoot, from parseByLines):
//   - the column headings line, and every line above it, continue no narration (a page's own head);
//   - a footer line (BANK_FOOT, or a bank's name alone below the table) and every line below it continue none; the lines
//     between the table's last line and that footer continue it only while they follow on line by line;
//   - above the page's first line, a footer line (a page number) and every line above it continue none;
//   - where the narration has a column of its own (its first word right of the date), a line starting left of that
//     column (the date column, the page margin) continues no narration;
//   - a reference printed in a column of its own right of the narration (its words at one place on most lines of the
//     page, letters and digits with a digit) is the line's ref, not part of its narration.
// A statement without these reads as before. Lines already kept (bankFootHeal, from the Bank screen): a line not yet
// posted whose narration holds a page's footer or head has it cut off; a line posted, or in Tally, is never changed.
const BANK_FOOT = /contents of this statement|considered correct if|state account branch|registered office|address on this statement|computer generated|require (a )?signature|end of (the )?statement|^\W*page\s*(no)?\s*[.:]*\s*\d+(\s*of\s*\d+)?\b|closing balance includes|abbreviations used/i;
// weak markers (a bank's name alone, "GSTIN no"): a wrapped narration may end so; a footer only after a gap below the
// table's last line, or with another marker below it (review of 61954fea3)
const BANK_NAME_LINE = /^[a-z.& ]{0,40}\bbank\b[a-z.& ]{0,20}\b(limited|ltd)\.?$|gstin? (number|no)\b/i;
const BANK_HEADS = /\b(date|narration|description|particulars|remarks|details|chq|cheque|ref|withdrawal|debit|deposit|credit|balance|value|amount)/gi;
const BANK_REF = /^(?=.*\d)[a-z0-9]{6,}$/i;
function bankFoot(lines, tx, rows){
  const txt = l => l.items.map(i => i.s).join(" "), cut = l => { if (l.contText) l.contText = ""; };
  const top = tx.length ? tx[0].y : -Infinity, bot = tx.length ? tx[tx.length - 1].y : Infinity;
  // the column headings, above the page's first line
  const head = lines.find(l => l.y > top + 2 && !/\d/.test(txt(l)) && new Set((txt(l).match(BANK_HEADS) || []).map(w => w.toLowerCase())).size >= 3);
  if (head) lines.forEach(l => { if (l.y >= head.y - 1) cut(l); });
  // below the table: from its footer down
  const below = lines.filter(l => l.y < bot - 2 && (!head || l.y < head.y - 1)), S = l => l && BANK_FOOT.test(txt(l)), W = l => l && BANK_NAME_LINE.test(txt(l).trim());
  const near = (p, l) => p - l.y <= Math.max(l.h, 8) * 1.9;
  let pv = tx.length ? bot : head ? head.y : below.length ? below[0].y : 0, f = -1;
  for (let i = 0; i < below.length && f < 0; i++){
    const l = below[i];
    const nb = below[i + 1], next = nb && near(l.y, nb) && (S(nb) || W(nb));
    if (S(l) || W(l) && (!near(pv, l) || next)) f = i;
    else if (near(pv, l)) pv = l.y;
  }
  if (f >= 0){
    let gone = false; pv = tx.length ? bot : head ? head.y : below[0].y;
    below.forEach((l, i) => { if (!gone && i < f && near(pv, l)) pv = l.y; else { gone = true; cut(l); } });
  }
  // above the table: a page number and the page's head above it
  if (tx.length){ const up = lines.filter(l => l.y > top + 2 && BANK_FOOT.test(txt(l))).pop(); if (up) lines.forEach(l => { if (l.y >= up.y) cut(l); }); }
  if (!tx.length) return;
  // the narration's own column
  const med = a => a.slice().sort((p, q) => p - q)[a.length >> 1], at = r => lines.find(l => l.y === r.y);
  const nxs = [], dxs = [];
  tx.forEach(r => { const l = at(r), n = r.narr && l && l.items.find(i => r.narr.startsWith(i.s)); if (n){ nxs.push(n.x); dxs.push(l.items[0].x); } });
  const nx = nxs.length ? med(nxs) : 0;
  if (nxs.length && nx - med(dxs) > 25) lines.forEach(l => { if (l.contText && l.items[0].x < nx - 8) cut(l); });
  // a narration carried over from the last line of the page before, printed above this page's first line: that line's,
  // not this page's first line's (where the page's own lines show their wrapped words just below their date, and none just
  // above one: top-aligned)
  const prev = rows && rows[rows.length - 1 - tx.length], carry = lines.filter(l => l.contText && !l.dated && l.y > top + 2);
  if (prev && carry.length){
    let below = 0, above = 0;
    lines.forEach(l => {
      if (!l.contText || l.y >= top - 2) return;
      const i = tx.findIndex(t => t.y < l.y), up = tx[i < 0 ? tx.length - 1 : i - 1], dn = tx[i];
      if (up.y - l.y <= l.h * 1.6) below++;          // a wrapped word just below its date
      if (dn && l.y - dn.y < up.y - l.y && l.y - dn.y < l.h * 1.1) above++;          // one just above a date: centred cells
    });
    if (below && !above) carry.forEach(l => { prev.cont.push({y: l.y, text: l.contText, page: tx[0].pi}); cut(l); });
  }
  if (!nxs.length) return;
  // a reference column right of the narration
  const c = [];
  tx.forEach(r => { const l = at(r), i = l && l.items.filter(t => BANK_REF.test(t.s) && t.x > nx + 40 && r.narr.endsWith(" " + t.s)).pop(); if (i) c.push({r, i}); });
  if (c.length < 2) return;
  const cx = med(c.map(o => o.i.x)), on = c.filter(o => Math.abs(o.i.x - cx) <= 4);
  if (on.length < 2 || on.length < tx.length / 2) return;
  on.forEach(o => { o.r.ref = o.i.s; o.r.narr = o.r.narr.slice(0, -o.i.s.length).trim(); });
}
// The headings reader (parsePdfStatement, src/js/20): a page's words from its footer down (below its last date) left out.
function bankFootCut(items){
  const ys = items.filter(i => bankDate(i.s)).map(i => i.y), last = ys.length ? Math.min(...ys) : Infinity, by = {};
  items.forEach(i => { if (i.y < last - 2){ const k = Math.round(i.y); (by[k] = by[k] || []).push(i); } });
  const t = y => by[y].sort((a, b) => a.x - b.x).map(i => i.s).join(" ").trim(), ks = Object.keys(by).map(Number);
  // (a weak marker only with another marker below it)
  const foot = ks.filter(y => BANK_FOOT.test(t(y)) || BANK_NAME_LINE.test(t(y)) && ks.some(z => z < y && (BANK_FOOT.test(t(z)) || BANK_NAME_LINE.test(t(z)))));
  if (!foot.length) return items;
  const f = Math.max(...foot) + 1.5;
  return items.filter(i => i.y > f);
}
// A page's footer or head inside a narration kept before this fix: cut off, on lines not yet posted. Returns how many.
const BANK_FOOT_IN = /(\s+[a-z]+ bank (limited|ltd)\.?)?\s+(\*?closing balance includes|contents of this statement|page no\s*\.?\s*:?\s*\d+\s+(statement of account\s+)?account branch|state account branch|this is a computer generated)/i;
function bankFootHeal(rows){
  let n = 0;
  (rows || []).forEach(r => {
    // (never a line on its way to Tally or being checked there, nor one posted before from a deleted statement)
    if (!r || r.tally || /^(sent|intally)$/.test(r.state) || typeof r.narr !== "string" || r.postJob || r.checking || r.goneSent || typeof bankJobOf === "function" && bankJobOf(r)) return;
    const m = BANK_FOOT_IN.exec(r.narr);
    if (m && m.index > 0){ r.narr = r.narr.slice(0, m.index).trim(); n++; }
  });
  return n;
}
if (typeof globalThis === "object") Object.assign(globalThis, {bankFoot, bankFootCut, bankFootHeal});
/* @react-lazy: end */
