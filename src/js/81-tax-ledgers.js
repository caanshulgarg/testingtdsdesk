/* ================================================================== */
/* TDS and GST ledgers, confirmed on the TDS and GST pages (the       */
/* owner's request of 14-Oct-2026): "When we click confirm ledger, if */
/* we want to unconfirm that, we can do that. Ledgers from Tally      */
/* should appear while confirming, a default guess from AI reading    */
/* every ledger should be there. Earlier TDS and GST ledger           */
/* confirmation in TDS and GST pages was good UI; we should do that   */
/* from there only, so remove that from Settings."                    */
/* ================================================================== */
// The screen is app/src/screens/books/TaxLedgers.jsx: a "Ledgers" view of the TDS page (S.tdsView "ledgers") and a
// "Ledgers" section of the GST page (S.gstView "ledgers"), as the Tally ledgers tab sat beside TDS and GST before the
// Arc / ui-tidy rework. The old places lead here: Books › Tally ledgers (…/books/ledgers, …/from-tally/ledgers,
// booksTabGo("ledgers"), lmViewGo) opens the TDS page's Ledgers with every kind shown (TaxLed.go("all")); Client setup
// keeps one line pointing here, in place of its GST / TDS / reverse charge ledger boxes.
//
// One row a ledger of the client's Tally: the ledger master's (b.map, what the returns read), the ledger check's (src/js/57),
// and every ledger of FinCom's cloud copy (tally_ledgers, with its group, opening and Tally's nature of payment) that is
// a TDS or GST ledger by Tally's tax type, nature of payment or name. Each row has ONE answer and where it came from:
//   "confirmed"  a person confirmed it (who and when);
//   "rule"       FinCom's rules (Tally's master, the day book, the name; the ledger master's own guess): what the figures use
//                today, unconfirmed, flagged in To fix as before;
//   "ai"         FinCom's rules could not tell, and AI read the ledger's name, group and a few entries (fincom-assistant,
//                action "ledger_guess", server/assistant/ledgers.ts): shown as "AI guess" with its reason, counted in
//                nothing until a person confirms it;
//   "none"       neither could tell: a person chooses (Change).
// Confirm (a row, or "Confirm all shown") keeps the row's answer as confirmed; Unconfirm puts a confirmed ledger back to
// "to confirm" with its last answer (so no figure moves), with who and when kept on the ledger (m.unok, m.hist). A return
// already marked filed is never changed by it: the row says the filed return used the earlier choice.
//
// The ledgers FinCom posts to (were Client setup's boxes): the TDS ledger of each payment type ("tds:<id>"), the input
// CGST / SGST / IGST ("gst:cgst", …; src/js/60's choices, confirmed or guessed) and the reverse charge ledgers, each
// chosen from the client's Tally ledgers with a search ("TDS payable 194C").
const TaxLed = {
  ext: {},            // cid -> {book, at, by: {lower name -> {open, nature, dtype}}, busy, err}
  // ---------- the old places lead here ----------
  // kind: "tds", "gst" or "all" (the old Tally ledgers tab showed both)
  go(kind){
    kind = kind || "tds";
    S.tab = "books"; S.ledKind = kind; S.ledEdit = ""; S.ledEditPrev = null;
    if (kind === "gst"){ S.booksTab = "gst"; S.gstView = "ledgers"; }
    else { S.booksTab = "tds"; S.tdsView = "ledgers"; }
    // fix-lookup (11-Nov-2026, "← Back"): a step of its own in the history; replacing the page before lost the way back to it
    render(); if (typeof window === "object" && window.scrollTo) window.scrollTo(0, 0);
  },
  // the Tally ledgers tab asked for (an old link, a bookmark, code that sets S.booksTab = "ledgers"): moved, the address
  // replaced; true when it moved
  redirect(){
    if (S.booksTab !== "ledgers") return false;
    S.booksTab = "tds"; S.tdsView = "ledgers"; S.ledKind = "all";
    return true;
  }
};
