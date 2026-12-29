# Re-check: 3148fa62d (next-ml-next-1229), fixes for the review of 6d0eaa979

This is a short re-check. Diff reviewed: `git diff 6d0eaa979 3148fa62d` (train.py, migration-300, tests). The re-check
changed no product code. The first review is in the history of this branch (origin/review-ml-next-1229).
Line numbers are `server/ml-nightly/train.py` at 3148fa62d.

## Tests run at 3148fa62d

| Test | Result |
|---|---|
| `python3 tests/run_ml_contra_1230.py` | all passed |
| `python3 tests/run_migration300.py` (PostgreSQL 16 present) | PASS, 0 failed |
| `python3 server/ml-nightly/build_install.py --check` | install.sh matches train.py |
| `python3 tests/run_ml_nightly.py` (the commit edits it) | **FAILED: 2** (below) |

```
FAIL 300: ml_worker reads a client's ledger groups and bank accounts ([{'n': '0'}, {'n': '0'}])
FAIL 300: the nightly run with groups and accounts, no client failed ...
     ('cAll', 'failed', 'ValueError: not enough values to unpack (expected 4, got 3)'),
     ('cT',   'failed', 'ValueError: not enough values to unpack (expected 4, got 3)')
```
(I added the `error` column to the test's message only for this run, then reverted it. Nothing was committed.)

---

## NEW BLOCKER B1: once migration 300 is applied, every client with Tally ledgers fails every night

- `read_groups` (train.py:1405-1410) still runs `select ledger, parent, groups from ml_client_ledger_groups(...)`, so it
  gets 3 columns.
- After the S6 fix, `ledger_kinds` (train.py:246-255) unpacks `for l, _, g, pg in groups`, which needs 4. That raises
  `ValueError: not enough values to unpack (expected 4, got 3)` inside the per-client `try`, so the client's status
  is `failed`.
- With the S3 fix, `GROUPS_ON` is True exactly when 300 is applied and ml_worker can run it, which is the normal
  production state. So every client that has any ledger fails every night, and the bank model stops learning
  everywhere. That is S3's failure mode, now certain instead of only possible. It is also a new crash path (HOLD
  question 3).
- `run_ml_contra_1230.py` and `run_migration300.py` miss it: the first calls `ledger_kinds` with 4-tuples directly, and
  the second only queries the SQL function. The commit's own `run_ml_nightly.py` check does catch it, and that check
  fails.
- **Fix:** `select ledger, parent, groups, primary_group from ml_client_ledger_groups(%s, %s)`, then rebuild
  install.sh and re-run `run_ml_nightly.py`.
- The first failing check (cA reads 0 groups and 0 bank accounts after the `clients.data` update) is in the same block
  of the test. I did not trace it. It has to pass, or be explained, before PASS.

---

## The findings

| # | Status | Notes |
|---|---|---|
| S1 empty / generic narrations, any 6+ digit run pair lines | **fixed** | A pair now needs a 9+ digit reference in common, never a mobile number (`[6-9]\d{9}`). Empty narrations and 8-digit dates no longer pair. It also never pairs the other side of the same Tally voucher (`_vch`), which was reading the answer back. A pair is now rarer, which is the safe direction. |
| S2 the rule is served whatever its record | **fixed** | `evaluate` turns a rule off when it answered 5+ holdout lines and was right no more often than the pre-rule answer (`ok_pre`, a better baseline than `ok_plain`). On those lines `ok1` reads as the model's, `_learn` sets `mdl.allow` without it, and `rules_off` is stored. Tested: contra test §6, `m6`. Small note: the on/off choice is made on the same holdout that `all_top1` is reported on, so `all_top1` is slightly optimistic. It can only be ≥ the model alone, so it cannot cause a rollback. |
| S3 300 present but not runnable fails every client | **fixed as asked, but see B1** | The probe now needs `has_function_privilege(... 'execute')` on both functions, wrapped in `coalesce(..., false)`. I checked it on a throwaway PG16: absent → f, one function only → f, both + ml_worker → t, a role with no grant → f. No crash when 300 is absent. But B1 makes the "applied and runnable" case fail. |
| S4 a rule answer gets the replaced answer's certainty | **fixed** | `Model.proba` sets rule lines to `min(rule_p, TASK_CAP)`, where `rule_p = (right+1)/(answered+2)` (0.5 with no record). The calibrated certainty of the replaced answer is no longer used. |
| S5 the trees' shadow bucket can change | **fixed** | `Model.top3(before=True)` restores each rule line's pre-rule row (`self.before`), and `trees_eval` gets `twins`. On 3 synthetic clients (ml_realistic, a third of the lines tagged `_pair`), the trees' candidates and shares were identical to origin/staging-next's top 3, window for window. |
| S6 kinds=False with a cleared chain removes the name fallback | **fixed in logic; broke read_groups (B1)** | `False` only where `primary_group` is set, and `book_ledgers` now always applies the bank-name block too. Small gap: `own_accounts` still has no name fallback, so a bank under a user group with a cleared chain is not an own account unless it is in `ml_client_bank_accounts`. That is the safe direction. |
| N1 md5 guard also accepted a comment | **fixed** | md5 only. The test confirms a rerun with the comments removed, and that a foreign function with this migration's comment is refused. Note: if the old 300 (3-column `ml_client_ledger_groups`, md5 9c7346…) was applied anywhere, the guard now stops cleanly. The function must be dropped by hand first, and `create or replace` could not change the return type anyway. |
| N2 `mdl.rules` hid the method | **fixed** | Renamed to `rule_hits`. `top3` (attribute) was renamed to `top3s` / `top3_before`, and no stale reader is left (grep). |
| N3 `_own` in `skept` | **fixed** | `tag_own` returns copies that go only into `run_child(learn, ...)`. `skept` and the shared model get untagged lines. |
| N4 years in ledger names | **fixed** | A 4-digit run from 1900 to 2099 is skipped. Longer runs still give their last 4. |
| N5 one day ahead / optimistic rule record | **partly** | The same-voucher exclusion removes the biggest source of read-back (Tally contra to itself). The record is still not split by Tally vs app rows. An app line can still pair with the other bank's row of the Tally voucher it was posted to, which also reads its answer back. That makes `rules` and `rule_p` optimistic, but `rule_p` is capped at 97.9%. Not blocking. |

---

## HOLD-level questions

1. **≥ 98% bucket: PASS.**
   - A rule line is always `free` (not `Calibrator.sure`), so its calibrated `pc < 0.98`. In `proba` its served
     certainty is `min(rule_p, 0.979)`.
   - With no calibrator: `min(top, 0.979)`, then replaced by `rule_p ≤ 0.979`.
   - `rules_off` only rewrites `ok1` on rule lines, and all of those have `pc < 0.98`. So `threshold98`, `coverage98`
     and at98's `n` / `coverage` / `accuracy` don't move. On the 3 synthetic clients they were identical to
     origin/staging-next's (code checked out from that branch into a scratch folder), as was the `pc >= 0.98` mask.
   - The trees: see S5.
   - **NIT (pre-existing since 6d0eaa979, not a gate):** at98's `raw_coverage` / `raw_accuracy` can differ from staging.
     On client 3 they went from 0.6271 / 0.9886 to 0.6243 / 0.9908. A line whose raw top share is ≥ 0.98 but that
     `sure()` does not vouch for can be rewritten by the rule, so it leaves the raw bucket (and stays out even when the
     rule is turned off, because `p` is post-rule). So the first review's "never enters at98's raw bucket" holds, but
     the raw fields are not line-for-line equal. `rollback_why`, `hold_why` and the served gate read only `accuracy`
     and `n`. Use the pre-rule top for `p` if the raw numbers should match. The contra test's `e0["at98"] ==
     e1["at98"]` passes only because its data never hits this case.
2. **Cross-client leakage: PASS.**
   - `allow` / `rule_p` are set per instance in `_learn`, inside the per-client child. The class defaults are only
     replaced, never mutated.
   - `_vch` is `<book>:<guid>` from the client's own item_ref.
   - The tags reach only the linear model's copies.
   - The probe SQL is read-only and has no client argument.
3. **No new crash path: FAIL (B1).**
   - Otherwise these are fine: `Model.proba` with a stale or misaligned `self.rule` (length guard; every caller passes
     the `(P, Z)` of the same `score`, or lets `proba` call `score`); `evaluate`'s `rules_off` path (`ok_pre` is
     aligned with `ok1`, and an empty holdout gives `zeros(0)`); `top3(before=True)` with fewer than 3 classes; empty
     F (`self.pre` is set before the early return); and the GROUPS_ON probe without 300.
4. **No rollback churn: PASS.**
   - The gate makes the rule unable to pull `all_top1` below the model's own on 5+ lines.
   - `same_holdout` re-evaluates with the same gate.
   - A client near the threshold can flip `rules_off` night to night. Either way its `all_top1` is ≥ the model alone,
     so that does not drive a rollback.

## What blocks

B1 (the `read_groups` column list), and `run_ml_nightly.py` has to pass, both of its 300 checks included. Every other
finding is fixed, or partly fixed in a way that doesn't block. Once B1 is fixed and the test is green, I expect PASS.

VERDICT: HOLD
