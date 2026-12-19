// Why an entry did not go into Tally: {main, sub, words, fix, action} (server/_shared/postreasons.js, shared with
// tally-ingest and the register's sub_code). The tabs of entries that did not go through (Refused, Held in Import
// Exceptions, Stuck waiting) read each entry's reason from here.
export { postReason, postSub, reasonText, addPostReasons, SUB_CODES } from "../../../server/_shared/postreasons.js";
// the three tabs' names, by the main reason
export const REASON_TABS = { refused: "Refused", exception: "Held in Import Exceptions", stuck: "Stuck waiting" };
import { postReason as pr } from "../../../server/_shared/postreasons.js";
/* global Ledgers, exactLedger */
// an entry's reason with what FinCom's copy of the client's Tally masters says (a ledger Tally called missing that the
// copy has: another copy of the company took the posting). x: a result, a register row or the words; names: the entry's ledgers
export function entryReason(x, cid, names) {
  const ctx = { entry: true };   // (next-post-autoheal) one entry: a batch's words are never pinned on it
  try { if (cid && typeof Ledgers === "object" && Ledgers.list(cid).length) { const have = new Set(Ledgers.list(cid).map((l) => String(l.name).toLowerCase())); ctx.inCopy = (n) => have.has(String(n).toLowerCase()); } } catch (e) { /* no copy: Tally's words */ }
  if (Array.isArray(names) && names.length) ctx.names = names;
  return pr(x, ctx);
}
