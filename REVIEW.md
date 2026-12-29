# Review: next-fix-oldtests-1229 (16 commits on origin/staging-next)

Reviewed: `git log -p origin/staging-next..HEAD` (15 test files + `tests/ci/tests.txt`; no app code changed).
Each cited commit was read (message + diff stat, all are ancestors of origin/staging-next).

**Verdict: no test was weakened, disabled, deleted or quarantined. Every cited commit exists and made the change on
purpose. I found no app bug hidden behind an update.** Four low findings below are hardening suggestions only.

## What was run

- Build: `npm ci`, `python3 build.py`, `python3 build.py --react`, `npm run build:test`: all OK.
- New versions, all pass: run_bank_audit_fixes.js (52 ok), run_audit_auto_ist.js (17), run_audit_tally_pages.mjs (19),
  run_audit_sync_tally.js (42), run_map_flipflop.js (7), run_bank_no_table.js (446), run_books_split.py (all parts;
  part 8 took the "3 not sent: keeps every record" branch), run_books_audit_fix.py (BOOKS-07 both checks ok).
- The **old** versions (origin/staging-next) of the 5 node tests against the same build all fail, and only on a missing
  helper or stub (`bankPostLocked is not defined`, `Engine is not defined`, `refreshStatsRest is not defined`,
  `BookSync.opening is not a function`, 95 decision FAILs in bank_no_table because `bankLedsOf` catches the missing
  `S`/`Ledgers.st` and returns `[]`). That fits "stale", not "regressed".
- Not run: run_bank_none_left.py, run_check_again.py, run_corp_nav.py, run_daybook_kind.py, run_entry_wait_lock.py,
  run_gst_portal.py. For these I checked the source instead (the new wording/order exists in the app, see below).

## Commit by commit

| Commit | Test | Cited change (verified) | Weakened? |
|---|---|---|---|
| 66edada | run_bank_audit_fixes.js | ed5bbc156 (bankPostLocked/bankInTally/bankHasReceipt), dd38da0c8 (decisions moved to the 96-bank-decide lazy part), 243aa4af4 (`b.rowsOf`) | No. More real helpers loaded. Part 7's new stubs (`bankSameBank`, `bankUpFresh`, `upTurn`, `unsentMark`, …) are collaborators of `uploadStatements`, not the code under test. Part 8 still asserts A's waiting save is written before B's. |
| 2a9f70f | run_audit_auto_ist.js | 1f434cfa3 (`Engine.can` sends the run to a Worker) | No, see 3d |
| ac90614 | run_audit_tally_pages.mjs | 569d20732 (99-screen-parts.js puts methods on legacy objects) | No. Only adds empty host objects that the import needs; no assertion touched |
| 51daefd | run_audit_sync_tally.js | refreshStatsRest split; ec5a9375e (`BookSync.opening/ready`) | No. Stubs say "books open", which is the state the test already assumed |
| 6f95049 | run_bank_no_table.js | d977cadb9 (`bankLedsOf` cache keyed on `S.books`, `Ledgers.st`) | No, see 3c |
| 859bf25 | run_bank_none_left.py | 321d9bdff ("N need(s) a ledger", src/js/22:1142) | No. Stricter: it now asserts both "1 needs a ledger" and "1 not posted" rather than one combined "2 not posted". The total of 8 lines is still checked. |
| ebcd629 | run_check_again.py | 11c274f43 (step-1 card, app/src/lib/tallySimple.js:232) | No. Exact new sentence asserted |
| 2320e68 / 5fb6af6 | run_books_split.py | 39db839b7 (clearLocalCopy refuses while work is unsent) | No, see 3a / 3e |
| 411e2cd | run_corp_nav.py | eea72c4a3 (Side.jsx:133 "Income tax return") | No. Stricter: the item between the two must be exactly ["Income tax return"] |
| 2eff666 | run_daybook_kind.py | dc0ecb0ee (src/js/18:185 new wording) | No. Exact string still compared |
| 1b2872e | run_books_audit_fix.py | b43ad15d6 / 9e0445865 (phone rows are compact cards) | No, see 3b (one low note) |
| 4ec49e4 | run_entry_wait_lock.py | 243aa4af4 (`rowsOf`) | No. Fixture now matches what openStatement sets |
| 20804b5 | run_map_flipflop.js | ec5a9375e, 1344020c5 (`opening/ready/goneOf/keepGone`) | No. `goneOf` returns empty, so "no salary month taken out"; the flip-flop assertions are unchanged |
| 3f6aad1 | run_gst_portal.py | 7562b327b (owner decision: `GSTR.ECO_NOT = ["shopify"]`, server/_shared/gst3b.js:2117) | No. The assertion is flipped to `"Shopify" not in miss`, a positive check of the new rule. "no TCS" was dropped because it was the Shopify line's own note (R1Portal.jsx:44) |
| a92946d | tests/ci/tests.txt | — | Only adds 11 tests; nothing removed |

## Specific points (3)

### 3a. run_books_split.py: Audit.maybeRun / MIS.maybeRun turned off on every page load: is it hiding a save race?

No finding: I don't think it hides an app bug. `Audit.writeIn` (src/js/06-audit.js:650) writes into the same books
object it checked (`autoRun` requires `S.books === b`) and then saves. So memory and the saved copy can differ only for
the moment between the audit's write and its own save. The failures quoted in the commits ("audit in the saved books
only") come from the test reading memory (`MEM`) and the saved copy (`SAVED`) in **two separate** `evaluate` calls: an
audit that wrote and saved in between makes the saved copy newer than the memory snapshot. That is a race in the test,
not lost or duplicated data.

- **low**: tests/run_books_split.py:205. QUIET is applied to **all** parts, not only parts 4/5 where the race was
  seen. Parts 1-3 and 6-8 lose the incidental check that a background audit write does not disturb the split save.
  Also `Audit.auto = null` drops a running job without `autoStop` (harmless today because the job checks
  `this.auto === job`). *Suggested fix*: either read MEM and SAVED in one `evaluate` (`async () => [MEM, await
  Books.read()]`), which removes the race without muting the audit, or keep QUIET but leave one comparison with the
  audit running (e.g. wait for `!Audit.auto` and then compare).

### 3b. run_books_audit_fix.py: phone cards opened before measuring the 40 px buttons

Correct, given b43ad15d6/9e0445865: on a phone, Letter/Email/WhatsApp sit in the card's hidden "more" cells, so the old
query measured hidden 0×0 buttons. The new guard (`a tap opens a letter's card`, count > 0) stops the test from passing
on zero rows. Both checks passed here.

- **low**: tests/run_books_audit_fix.py:190. Now only controls inside **opened** rows (`[data-open]`) are measured.
  Controls that are visible on a **closed** card (the card's own tick, `td[data-k=chk]`, phone.css:88) and rows with
  `data-card=""` (nothing folded) are no longer measured. Before this change they were. *Suggested fix*: measure every
  visible control (`b.offsetParent && …`) in all rows **plus** the opened ones, e.g.
  `.ltr-t tbody tr[data-key] :is(.ac button, input[type=checkbox])` filtered to `getClientRects().length`.

### 3c. run_bank_no_table.js: stubs `S` and `Ledgers.st`

No finding. `bankLedsOf` (src/js/96-bank-decide.js:18-22) builds its cache key from `S.books`, `S.bank` and
`Ledgers.st[cid]` inside a `try … catch → []`. Without the stubs it silently returned no bank ledgers, which is what
produced the 95 FAILs. With `S = {}` and `st = {}` the **real** filtering (`bankLedIs`) runs on the test's ledgers.
That is the code under test, not a replacement for it. Each case passes a new `leds` array, so the cache key changes
and stale answers cannot leak between cases.
(Side note, app, informational: that silent `catch → []` hides a missing global as "no bank ledgers"; a
`console.warn` there would have made this staleness obvious.)

### 3d. run_audit_auto_ist.js: `Engine` stubbed with `can() → false`

No finding. The real `Engine.can` (src/js/06-audit.js:984) needs `typeof Worker === "function"`; the vm has no
Worker, so the real one would also return false. With `j.eng = false` the run goes through the page's step path
(autoSlice), which is what this test covers. `WAIT`/`sleep`/`say` are not reached on that path. The worker path
is covered by tests/run_speed_worker.py (added in 1f434cfa3).

- **low**: tests/run_audit_auto_ist.js:46. A hand-written stub can drift from the real Engine. *Suggested fix*: add
  `"Engine"` to `NAMES` so the real object loads; its `can()` will be false for the same reason (no Worker).

### 3e. run_books_split.py part 8: `clearLocalCopy(true)` after checking that the plain call keeps unsent work

The commit's behaviour is right (39db839b7: never delete what is not proven sent). The test checks the plain call first
and only then forces the clear, so the forced path does not skip the safety check. In my run, `unsentWork` reported 3,
the plain call returned false, and every record was kept.

- **low**: tests/run_books_split.py:287. The assertion accepts **either** branch (`first is (un == 0)`). If
  `unsentWork()` wrongly returned 0 here (a regression in the very guard 39db839b7 added), the plain call would delete
  everything and the test would still pass. *Suggested fix*: this fixture always has unsent work (no firm sync of the
  made-up books), so pin it: `ok(un > 0 and first is False and all(r1.get(k) for k in KEYS(cid)[:3]), …)`.
  (tests/run_shell_audit.py, from 39db839b7, covers the guard itself, so the risk is low.)

## Point 2: hidden app bugs (money, double posting, data loss, filed returns, security)

None found. The changes that touch those areas are all deliberate, explained in their commits and owned by them:

- 321d9bdff: a line whose ledger is not in Tally is skipped and reported as "needs a ledger", not posted.
- ed5bbc156: lines sent to Tally are never re-suggested or sent again.
- 243aa4af4: lines are saved only for their own statement.
- 39db839b7: unsent work is never deleted.
- 7562b327b: the owner decided that Shopify is not in GSTR-1 table 14.

## Other

- tests/ci/tests.txt: run_books_audit_fix.py, run_entry_wait_lock.py and run_gst_portal.py were updated but not added
  to CI (presumably over the 2-minute bar). They stay outside CI, so they can go stale again. Informational.
