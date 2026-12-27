// UX wave 2 (the first-time audit: GST and TDS asked for about 19 ledger confirmations, even for obvious matches): the
// ledgers whose answer is near-certain are accepted by FinCom itself, and only the rest are asked.
// Near-certain is the ledger check's own confidence (src/js/57-ledger-check.js: conf "high", settled by Tally's masters or
// the day book, the same test that ticks a row by default there, LedCheck.ticked), agreeing with what the ledger master
// already uses (same kind, and the same section, head and side where both say one); never an AI guess, never a ledger a
// person unconfirmed (m.unok) and never one a person changed by hand. They are confirmed as a person's Confirm would
// (TaxLed.confirm: no figure moves, who and when kept), marked okHow "auto" and shown on the Ledgers page as "Matched by
// FinCom (N) — review", folded, each with Unconfirm. In the new look (the default); the classic look is as before.
/* global TaxLed, S */
import { newLook } from "../newlook/flag.js";
// next-shrink-legacy: the methods this file calls that only screens use come with src/js/99-screen-parts.js, out of legacy.js
import "../../../src/js/99-screen-parts.js";

const same = (a, b) => !a || !b || String(a).toUpperCase() === String(b).toUpperCase();
export function sureNames(b, kind) {
  try {
    if (!b || typeof TaxLed !== "object" || !b.ledCheck) return [];
    const items = b.ledCheck.items || {};
    return TaxLed.pending(b, kind || "all").filter(([n, m]) => {
      const it = items[n], s = it && it.s;
      if (!m || !m.what || m.unok || m.byHand || !s || s.conf !== "high" || s.fromAi || s.what !== m.what) return false;
      return same(s.section, m.section) && same(s.tax, m.tax) && same(s.side, m.side);
    }).map(([n]) => n);
  } catch (e) { return []; }
}
const DONE = new WeakMap();   // books -> the names already accepted from here (never asked twice in a drawing)
export function autoAccept(b, kind) {
  if (!newLook() || !b) return 0;
  const was = DONE.get(b) || new Set(), ns = sureNames(b, kind).filter((n) => !was.has(n));
  if (!ns.length) return 0;
  ns.forEach((n) => was.add(n)); DONE.set(b, was);
  const undo = S.ledUndo;
  // (review) recorded as FinCom's, never as the person's: who confirmed it is "FinCom", in the ledger's history too
  const who = TaxLed.who;
  let n = 0; try { TaxLed.who = () => "FinCom"; n = TaxLed.confirm(b, ns, "auto"); } catch (e) { n = 0; } finally { TaxLed.who = who; }
  S.ledUndo = undo;     // (not a person's click: no "N ledgers confirmed" line with Undo)
  return n;
}
export const isAuto = (r) => !!(r && r.ok && r.m && r.m.okHow === "auto");
