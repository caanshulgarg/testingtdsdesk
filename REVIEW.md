VERDICT: OK

# Review of next-fix-small-1229 (commit 8950924)

Diff: `git diff origin/staging-next...next-fix-small-1229`. 3 source files, 2 test files.

I found no HOLD issues: no data loss, wrong client, double-posting, silent entry or security problem that this commit adds or makes worse. Each of the three changes closes a real hole. One narrow race is still open (M1).

## Tests run (React test build: `python3 build.py --react`, then `npm run build:test` in app/)
- `tests/run_trash_server.py`: all passed, including 4e (both checks) and 4f.
- `tests/run_bank_dup_stmt.py`: all passed, including 8b.

## 1. trashRestore refuses while the placeholder books are up (27-firm-account.js)
- Correct. `booksPlaceholder(bk)` is the same test `saveBooks` uses to refuse a save, and it now runs before `Trash.list`/`Trash.take`. The server copy is no longer taken off when the save is going to be refused. `bk` is a fixed object, so it cannot become a placeholder later.
- **M5 (minor, pre-existing):** after `Trash.take`, `saveBooks(null, bk)` can still not write for other reasons. `Drafts.hold("books:"+cid)` returns `undefined` without saving. The `{ok:false}` result is ignored and the toast still says "Restored". Then the restored data is only in memory and the server copy is already gone. Consider checking `Drafts.hold` before the take too, or keeping the Trash entry until the save returns ok.
- Minor: books that are still loading from a cached copy (`loading && cached`) pass the check. Restoring onto them is the same as before this commit. I did not check whether the end of the load replaces `S.books`.

## 2. restoreStatement after leaving the client (23-column-filters.js)
- Right client: the stored list is read and written by `b.cid`. Rows were written earlier under `stmt:b.cid:…`. `on[0]` is a fresh `{cid, stmts, keys}`, and `saveBank` with `{stmts, keys}` and no `rows` never touches `rowsOf`/`cur`, so no rows are written under the wrong statement.
- Stale list: fixed. The old code wrote the stale `b.stmts` from before the user left, which would drop statements uploaded meanwhile (test 4f covers s2).
- Pushing onto the same client's reloaded page `nb`: keeps that page's next save, and its pending `saveBank.run` (which writes `nb.stmts`), from writing the list without the restored statement. Good.
- **M1 (minor, race still open): a reload still in progress (`nb.loading === true`).** `loadBank` sets `S.bank = {loading:true, stmts:[], keys:{}}`, reads the stores, and then `Object.assign`s the values it read. If `loadBank` issued its `BankDB.get`s before restore's `BankDB.set` (IndexedDB runs them in the order they were issued):
  - the push onto `nb` is overwritten with the old list;
  - that page's next `saveBank({stmts})`, or its `saveBank.run`, writes stmts and keys without the restored statement.

  The `Trash.take` entry is already gone, and the rows stay orphaned in `stmt:cid:sid`. `bankHeal` would not bring it back, because keys are overwritten too. The window is only milliseconds: the reopen has to land between restore's reads and its write. A `bankHeal` network wait inside `loadBank` ends in a `loadBank` re-run that reads again, so it is safe. That is why this is minor, not HOLD.

  Cheap fix: when `nb.loading`, wait for the store write and merge after the load finishes (or re-run `loadBank(b.cid, true)`). Test 4f does not cover this case: it swaps in an already-loaded `S.bank`.
- Same window, also pre-existing: `bankHeal` reads stmts, then writes them back with `BankDB.set`. That can also overwrite restore's write if they interleave.
- M3 (minor): during a posting run, `B()` is `PostRun.cur.b`, so `B() !== b` even when the user never left. The else branch then runs: the store is merged correctly and `b` (still `S.bank`) already holds the statement in memory, but the restored statement is not opened. Harmless.
- M4 (keys, pre-existing, unchanged): `if (!o.keys[k])` keeps a key that now points to a statement uploaded after the delete. The restored statement's lines are then not keyed, and the same lines can show in two statements. This is the same rule as the `B() === b` branch and as before. Posting still goes through the Tally posted marks, so I am not flagging double-posting as HOLD.

## 3. fileStatementFor checks bankCloudFresh.away (96-bank-overlap.js)
- Correct. `away[cid]` is filled by the `bankCloudFresh(cid, …)` call a few lines above in the same function, so it is fresh. The check runs after `held` and before `bankTake` and `charge`, so nothing is charged and nothing is written. Test 8b checks both: no charge and no stmts change.
- The `false` path in `uploadStatements` (22-written-rules.js:549) shows the `bankSayHeldThere` card "Already uploaded under X. Nothing was added again." That is accurate. Together with the toast, the user sees "lines still coming". `continue` moves to the next file, as in the held path.
- Minor (also true in `uploadStatements`): when `Cloud.on()` is false, `bankCloudFresh` returns before it resets `away[cid]`. An `away` list left from an earlier call can then refuse a file that has since been deleted in the firm account, until the cloud is back.
- Nit: the "already in FinCom … still coming" message is now copied in two places (22:520, 96:303). A small shared helper would stop the two copies from drifting apart.

## Not checked
- Behaviour in the real browser beyond these two test files. The `loadBooks` replacement path for cached books (M5 note). Other callers of `Trash.take`.
