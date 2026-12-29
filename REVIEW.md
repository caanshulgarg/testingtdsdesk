VERDICT: HOLD

Re-check of next-fix-nobal-1229 (2d63a55 + review fix 3d18e47). `python3 build.py` OK; `node tests/run_bank_nobal.js`: all passed.

## Original HOLD (dated opening / B/F / closing read as a transaction)
Fixed for the cases tested: `BY OPENING BALANCE`, `TO CLOSING BALANCE`, `Balance B/F`, `Balance C/F` in PDF, sheet and
OCR heading readers are now kept as meta.opening / meta.closing (src/js/20-bank-statements.js:410-411, :432, :478,
:683, :1029-1030). A printed opening/closing above/below the table still wins (rowsFromCells.bal fills only undefined).
With a Balance column nothing changes (`cols.balance === undefined` guard, test part 8 last case).

## New HOLD: the regex drops real transactions silently
src/js/20-bank-statements.js:410 — only alternatives 1 and 3 are anchored to the start of the narration.
`bal(ance)? (b\/?f|c\/?f|brought|carried)` and `(brought|carried) f(or)?w(ar)?d` match anywhere, and `bal` matches the
end of ordinary words (GLOBAL, IQBAL, TRIBAL, TOTAL BAL ...). Confirmed with rowsFromCells on a Date|Narration|Debit|Credit sheet:

    01/10/2026  NEFT-GLOBAL BFSI SOLUTIONS PVT LTD        Cr 75,000.00
    02/10/2026  UPI/1/SHOP                       Dr 500.00
    03/10/2026  IMPS GLOBAL CFO ADVISORS         Dr 20,000.00
    -> rows: 1 (UPI/1/SHOP only); meta {opening: 75000, closing: -20000}; rows.unread: undefined

Two real transactions vanish with no unread count and no message, and become the statement's opening/closing.
Also matched: "UPI/412345/IQBAL BF/PAYTM", "UPI/1/TRIBAL BROUGHT FORWARD". The anchored `^(by |to )?(opening|closing) bal`
also eats a real "OPENING BALANCE TRANSFER" line (debatable, but same silent path).
Why it is not caught: if no closing is printed, the statement just shows the usual "Not balance-checked" (normal for every
no-balance file), so the missing line is invisible; only when both an opening and a closing are known does the gap check
show a difference. Result: a missing entry in the books (data loss).
Fix suggestion: anchor every alternative to the start of the narration and require word boundaries, e.g.
`^(by |to )?((opening|closing) bal|bal(ance)? (b\/?f|c\/?f|brought fwd|carried fwd|brought forward|carried forward)\b|[bc]\/f\b|(brought|carried) f(or)?w(ar)?d\b)`,
and count a dropped line that is not first/last of the table (or a second opening) in `out.unread` so it is said.
Add the GLOBAL BFSI / GLOBAL CFO / IQBAL BF narrations to test part 8.

## readStatement "flat" rule (src/js/21-repairing-a-statement.js:169-171)
No change for statements with balances: `flat` is set only after a considered reading with score > 0 has no balance on
any row, and then only subtracts the repaired count from a reading where over half the rows were repaired. A statement
with a Balance column gets a flat reading only if its heading reader missed the column, which headerBand's second pass
refuses when a figure stands right of the last amount column. The penalty only applies to readings considered after
the flat one (order-dependent), but it lowers a score, never forces a choice; no silent entry or double posting found.

## Not found
No double posting (fingerprints unchanged, test part 6), no wrong client, no change to readings with a balance column.
Not re-reviewed: BankOverlap.take noBal / BankChecks.jsx UI (unchanged by the fix commit).
