VERDICT: PASS

Re-check of 9a0a292 (next-fix-nobal-1229), src/js/20-bank-statements.js rowsFromCells.
Ran: `python3 build.py` (ok) and `node tests/run_bank_nobal.js` (all passed, part 8 included).

## Previous HOLD: fixed
- src/js/20-bank-statements.js:411 — the regex is now anchored `^...[\s.:-]*$`: the whole narration must be the phrase.
  "NEFT-GLOBAL BFSI SOLUTIONS", "UPI/412345/IQBAL BF/PAYTM", "UPI/1/TRIBAL BROUGHT FORWARD", "OPENING BALANCE TRANSFER"
  no longer match and stay lines (test part 8 checks these).

## No silent drop
- :412 — a line is skipped only when (no Balance column) AND dated AND has an amount AND its whole narration is an
  opening phrase AND no line came before it AND no opening was taken yet. Its amount becomes `opening`, which the
  summary check (src/js/22-bank-guards.js:93) uses, so a wrongly taken amount would show as a mismatch, not vanish.
- :427, :432-433 — a closing line is first pushed as a normal line; it is popped (becomes `closing`) only if it is
  the very last line. Any other closing-phrase line stays a line.

## Balance column: unchanged
- `ob` needs `cols.balance === undefined` (:411), so nothing in this path runs when a Balance column exists
  (test "with a Balance column: read exactly as before").

## `cl` field
- :432 deletes `cl` from every row but the last; :433 pops the last row if it has `cl`. So no returned row carries
  `cl`; all three callers (:483, :688, :1035) get the array after this. No leak.

## Non-blocking notes (pre-existing, not from this commit)
- A multi-page statement with no Balance column that prints "Balance C/F" / "Balance B/F" lines mid-statement keeps
  them as lines (as before the feature). When an opening and closing are known, the summary check flags the
  mismatch; when not, they post as lines. Worth a follow-up, not a regression.
- A dated opening line with zero amount is not taken (needs `debit || credit`) and is read as before.
