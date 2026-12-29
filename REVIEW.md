VERDICT: PASS

Review of 2ee57e4 on next-fix-nobal-1229 (a no-balance carry-forward line in the middle of a statement is held for review).

## 1. Never reaches Tally until a person chooses: holds
- The mark: `src/js/96-bank-overlap.js:137` sets `r.rep = {kind: "cf"}` (no `ok`). `bankRepOpen` (`src/js/22-written-rules.js:1194`) is true for any `r.rep` without `ok` unless the state is ignored/sent/intally, so `kind: "cf"` is gated the same way a weak repeat is.
- Posting through the bridge: `postBankToTally` → `postBankRun` drops open rows (`src/js/24-tally-bridge.js:1173-1176`, again at 1242/1245). Every other bank sender goes through it: autopost (`src/js/90-autopost.js:559,747`; due-list gate at 500), sent-heal (`src/js/96-bank-sent-heal.js:643` gates, 649/684), column filters / bulk post (`src/js/23-column-filters.js:641,811-838`), Didn't go through (`app/src/parts/NotThrough.jsx:209,635`), Send again of a file (`src/js/22-written-rules.js:1228`), Bank screen (`app/src/screens/Bank.jsx:861`).
- Tally file: `exportBankRun` leaves out any row with `bankExportProblems`, which counts `bankRepOpen` (`src/js/22-written-rules.js:1113`, used at 1140).
- Post page: posts bills only (`src/js/59-post-preview.js:877-931`); bank rows are listed, never sent from there.
- Re-marking it ready (rules, Undo, Clear decisions) does not open it: the gate reads `r.rep`, not the state. Nothing else clears `r.rep` on a cf line (`96-bank-overlap.js:148` deletes `rep` only on strong-held lines; the cf pass skips rows that already have `rep`).

## 2. Nothing dropped: holds
- Not a transaction (`repeat`, `96-bank-overlap.js:229-231`): state ignored + `rep.gone` → `bankAside` true (`22-written-rules.js:1195`), so it shows in the list of repeats with Bring back and is left out of totals. Correct for a non-transaction.
- Bring back (`96-bank-overlap.js:239`): `rep = {kind: "cf"}` and the state restored from `prevState`, so it is back among the lines, open and gated. It is not turned into a `strong` mark, which would be ignored and not aside (that would be a limbo state).
- An ordinary Ignore of a cf line: ignored with no `gone`, so it is not aside and is counted and visible as Ignored. Un-ignore → open and gated again. No limbo.

## 3. GLOBAL BFSI / IQBAL BF not marked: holds
`rowsFromCells.CF` (`src/js/20-bank-statements.js:438`) is anchored `^...$` over the whole narration, the same regex as before (only moved). Test part 9 (`tests/run_bank_nobal.js:179-183`) passes for GLOBAL BFSI, IQBAL BF, TRIBAL BROUGHT FORWARD, C/F CHARGES, GLOBAL CFO, bare "BF".

## 4. Statements with balances unchanged: holds
The mark needs `!hasBal(r) && !r.needBal` (`96-bank-overlap.js:137`), and `rowsFromCells` uses CF only when `cols.balance === undefined` (`20-bank-statements.js:411`). The list tag needs `st.noBal` (`app/src/newlook/Bank.jsx:65`).

## Tests run
- `python3 build.py`: OK.
- `node tests/run_bank_nobal.js`: all passed (parts 1-9).
- `tests/run_bank_nobal_ui.py`: NOT run (no Python playwright module in this container).

## Non-blocking notes (wording only, no money or posting risk)
- On a cf line, the posting toasts still say "marked Possible repeat — check … Keep it or It's a repeat": `src/js/24-tally-bridge.js:1176`, `src/js/22-written-rules.js:1114`. The Post page status pill says "Possible repeat — check": `src/js/59-post-preview.js:801`. The Bring back toast says "choose Keep it or It's a repeat": `src/js/96-bank-overlap.js:241`.
