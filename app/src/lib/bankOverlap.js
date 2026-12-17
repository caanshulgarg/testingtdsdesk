// next-bank-overlap (08-Nov-2026): a bank statement that overlaps one already here (BankOverlap, src/js/96, marked
// @react-lazy): kept out of legacy.js (its size budget, tests/run_stability.py), loaded with the Bank screen and, for an
// upload from anywhere else (the inbox, the assistant, a drop), by uploadStatements through window.loadBankOverlap (main.jsx)
import "../../../src/js/96-bank-overlap.js";
// the upload's answers (src/js/96-bank-upload-say.js): every file uploaded ends with one plain answer that stays
import "../../../src/js/96-bank-upload-say.js";
// credit cards (src/js/96-bank-card.js): a card statement uploaded from anywhere is read and filed as a card's
import "./bankCard.js";
// a page's head and footer never joined to a narration (src/js/96-bank-foot.js: bankFoot, bankFootHeal)
import "../../../src/js/96-bank-foot.js";
export const BankOverlap = globalThis.BankOverlap;
