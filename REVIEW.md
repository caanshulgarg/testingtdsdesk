# Re-check 2: 8cc596391 (next-ml-next-1229), fixes for the HOLD in review-ml-next-1229-b

Short re-check. Diff reviewed: `git diff 3148fa62d 8cc596391` (train.py, install.sh, tests/run_ml_nightly.py,
docs/MIGRATION-ORDER.md). No product code changed by this review. Previous re-check: REVIEW.md on review-ml-next-1229-b.

## Tests run at 8cc596391 (local throwaway PostgreSQL only; no real database or network service)

| Test | Result |
|---|---|
| `python3 tests/run_ml_nightly.py` | **all passed**, both `300:` checks ok |
| `python3 tests/run_ml_contra_1230.py` | all passed |
| `python3 server/ml-nightly/build_install.py --check` | install.sh matches train.py |

```
ok 300: ml_worker reads a client's ledger groups and bank accounts ([{'n': '8'}, {'n': '2'}])
ok 300: the nightly run with groups and accounts, no client failed, model->'rules' written
   (cA ok, cAll skipped 'one ledger only', cDup ok, cKill ok, cMem ok, cOne ok, cSlow ok, cT ok, cTiny skipped)
```
(The container lacked psycopg / scipy / scikit-learn / threadpoolctl; I pip-installed them to run the tests. Nothing in
the repo changed for that.)

## B1 (read_groups 3 columns vs ledger_kinds 4): FIXED

- `read_groups` now selects `ledger, parent, groups, primary_group`, matching `ledger_kinds`' 4-way unpack. install.sh
  rebuilt (check passes). The nightly run with 300 applied has no failed client; cAll / cTiny are skipped for their
  usual reasons, not a ValueError.
- The first `300:` check's 0/0 is explained: the test seeded `bankAccounts` on `cA`, which has `records` but no
  `clients` / `tally_books` row, so 0 was the correct answer. It now seeds `cT`, which exists in both firms, and the
  update is scoped `firm_id = FA`, so firm B's `cT` is untouched. It reads 8 ledgers and 2 accounts (the 2 valid
  entries; the null-ledger and non-object entries are not counted as ledgers by the function's own filtering, as before).

## NIT (at98 raw numbers read the post-rule top share): FIXED, gate unchanged

- `scored` now takes `p` from `top3(P, before=True)[1][:, 0]`, the top share before the transfer rule (`self.before`
  restores each rule line's pre-rule row; other lines are identical to `P.max`). So at98's `raw_coverage` /
  `raw_accuracy` are the model's own.
- The >= 98% gate does not move:
  - Calibrated: `pc = cal.predict(Z)`; `Z` is unchanged, so `pc`, `cover98` (threshold98 / coverage98) and at98's
    `n` / `coverage` / `accuracy` are unchanged.
  - Uncalibrated: `pc = min(p, 0.979)` before and after, always < TARGET, so `cover98` returns `(None, 0.0)` and at98
    `n = 0` either way. Only the (unused) sub-98 pc values differ.
  - `ok1` (and the `rules_off` rewrite) is untouched.
- `top3` with fewer than 3 classes still yields column 0, so `v[:, 0]` is safe; an empty chunk list was already
  guarded upstream (`range(b, c, CHUNK)` with b < c in every caller).

## New crash path / cross-client leak

- None found. The diff adds one column to a read-only SQL select and changes which array a local is built from. The SQL
  function and grants are unchanged; reads stay keyed by `(firm, client)`. The test change narrows its update to one
  firm.
- docs/MIGRATION-ORDER.md: entry for 300 only. Its md5 `37a12b20c1f2f5a5a018994b9736211b` matches the migration file at 8cc596391.

VERDICT: PASS
