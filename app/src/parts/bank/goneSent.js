// Lines posted to Tally from a statement since deleted (owner, 01-Nov-2026: "If I delete any statement then it should not
// show it duplicate if it is not posted.. if posted then warning and we should be able to upload and post it to tally..").
// Deleting a statement drops its fingerprints (src/js/23 deleteStatement), so its lines come in again on a new upload; the
// fingerprints of its lines that were in Tally are kept in the client's learnt history as hist.gone {fp: when posted}
// (kept here and in the cloud's bank_meta with the history, and kept when the history is forgotten). A line of the open
// statement with such a fingerprint, not posted from this statement, is marked goneSent: a warning on the line and in the
// statement's header, and posting it asks once (bankGoneAsk, called by postBankToTally, src/js/24); automatic posting
// leaves it (src/js/90). A line that is a duplicate of a statement still in the list is skipped at upload, as before.
const whenOf = (at) => (at && at !== "?" ? fmtDate(String(at).slice(0, 10)) : "");

// marks the lines of the open statement; returns {n: newly marked, at: the earliest date among them}
export function markGone(b) {
  const g = (b && b.hist && b.hist.gone) || {};
  let n = 0, at = "";
  // (next-fix-bank-narration) or a line FinCom posted known only by its date, amounts and balance: another reading of it
  // (bankBalSeen, src/js/96-bank-decide.js, once that file is here: never two lines of one day alike, nor the line itself)
  const seen = typeof bankBalSeen === "function" && b && b.postedTags && Object.keys(b.postedTags).some((k) => k.startsWith("b:")) ? bankBalSeen : null;
  if (!b || !b.rows || (!Object.keys(g).length && !seen && !b.rows.some((r) => r && r.goneSent && r.goneSent.bal))) return { n, at };
  // (next-fix-bank-narration) a line read again by a newer reader may have a new fingerprint (its narration read better):
  // known too by its date, amounts and the balance after it (bankFpBal, src/js/96-bank-decide.js; the same rule here when
  // that file has not loaded yet)
  const fb = typeof bankFpBal === "function" ? bankFpBal : (fp) => { const p = String(fp || "").split("|"); return p.length > 5 && p[4] !== "" && (+p[2] || +p[3]) ? p.slice(0, 5).join("|") : ""; };
  const byBal = {};
  Object.keys(g).forEach((f) => { const k = fb(f); if (k && !(k in byBal)) byBal[k] = g[f]; });
  // (the statement's tags and keys worked out once for all its lines: bankBalIdx; a line held aside is never marked)
  const ix = typeof bankBalIdx === "function" && typeof bankBalSeen === "function" ? bankBalIdx(b) : null;
  b.rows.forEach((r) => {
    // (a mark by date, amounts and balance whose tag has been taken off since: Not in Tally, Undo, gone from Tally)
    if (r && r.goneSent && r.goneSent.bal && !r.goneSent.ok && ix && !bankBalSeen(b, r, ix)) delete r.goneSent;
    if (!r || !r.fp || r.goneSent || r.copyGone || r.state === "sent" || r.state === "intally" || r.state === "ignored") return;
    const k = fb(r.fp), w = r.fp in g ? g[r.fp] : k && k in byBal ? byBal[k] : undefined, v = w === undefined && seen ? seen(b, r, ix) : "";
    if (w === undefined && !v) return;
    r.goneSent = v ? { at: v, bal: 1 } : { at: w }; n++;
    const a = v || w;
    if (a !== "?" && (!at || a < at)) at = a;
  });
  return { n, at };
}
export const goneOpen = (r) => !!(r && r.goneSent && r.state !== "sent" && r.state !== "intally");
// (credit cards, src/js/96-bank-card.js: the payment of a card posted from the other statement, or a card line posted
// under another reading: asked, the same way)
const cardLine = (g) => (g.card === "pair" ? "Maybe already in Tally: a payment of this amount was " + (g.w === "file" ? "put in a Tally file" : g.w === "optional" ? "posted as an Optional voucher" : "posted") + " from " + (g.from || "the other account") : "Maybe posted to Tally already: a line of this card, date and amount") + (whenOf(g.at) ? " on " + whenOf(g.at) : "");
export const goneLine = (r) => r.goneSent.card ? cardLine(r.goneSent) : "Already posted to Tally" + (whenOf(r.goneSent.at) ? " on " + whenOf(r.goneSent.at) : "") + (r.goneSent.bal ? " (a line of the same date, amount and balance)" : " from a deleted statement");
export const goneCount = (b) => (b && b.rows ? b.rows.filter(goneOpen).length : 0);
export function goneToast(m) {
  return m.n + (m.n === 1 ? " line was" : " lines were") + " already posted to Tally" + (whenOf(m.at) ? " (on " + whenOf(m.at) + ")" : "") +
    " from a deleted statement. " + (m.n === 1 ? "It is" : "They are") + " marked; posting asks you first.";
}

// asked by postBankToTally before anything is sent: the ids to post (unchanged when no such line is among them), or false
async function bankGoneAsk(b, ids) {
  markGone(b);          // (the tags as they are now: a line posted since the page was drawn)
  const want = (r) => r.state === "ready" && (!ids || ids.includes(r.id));
  const pick = b.rows.filter((r) => want(r) && r.goneSent && !r.goneSent.ok);
  if (!pick.length) return ids;
  const dates = [...new Set(pick.map((r) => whenOf(r.goneSent.at)).filter(Boolean))].slice(0, 3).join(", ");
  const yes = await askConfirm({ title: pick.length + (pick.length === 1 ? " entry" : " entries") + (pick.every((r) => r.goneSent.card) ? " may be in Tally already; post anyway?" : (pick.length === 1 ? " was" : " were") + " posted before; post again?"), ok: pick.every((r) => r.goneSent.card) ? "Post anyway" : "Post again",
    body: pick.every((r) => r.goneSent.card) ? pick.map((r) => fmtDate(r.date) + " " + money(r.debit || r.credit) + ": " + cardLine(r.goneSent) + ".").join(" ") +
      " It may be the same entry seen from the other side, or a line read again. Posting again makes a second voucher. Choose Cancel to post the other lines only." :
      (pick.length === 1 ? "This entry was" : "These " + pick.length + " entries were") + " posted to Tally" + (dates ? " on " + dates : "") +
      (pick.every((r) => r.goneSent.bal) ? " (FinCom's record of a line with the same date, amount and balance: an earlier upload of this statement)"
        : pick.some((r) => r.goneSent.bal) ? " from a statement that has since been deleted, or (" + pick.filter((r) => r.goneSent.bal).length + " of them) as a line with the same date, amount and balance in an earlier upload of this statement"
        : " from a statement that has since been deleted") +
      ". Tally still has them unless they were removed there: posting again makes a second voucher for each." +
      " Choose Cancel to post the other lines only." });
  if (yes) { pick.forEach((r) => { r.goneSent.ok = true; }); saveBank({ rows: true }, b); return ids; }
  const rest = b.rows.filter((r) => want(r) && !pick.includes(r)).map((r) => r.id);
  if (!rest.length) { toast("Nothing posted."); return false; }
  return rest;
}
if (typeof globalThis === "object") Object.assign(globalThis, { bankGoneAsk, markGone });
