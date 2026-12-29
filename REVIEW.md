# Review: 6d0eaa979 (next-ml-next-1229), ML nightly ledger groups (migration 300) and transfers between own accounts

Diff reviewed: `git diff 6d0eaa979~1 6d0eaa979` (parent = origin/staging-next). The review changed no product code.
Line numbers refer to `server/ml-nightly/train.py` and `server/tally-cloud/migration-300-ml-ledger-groups.sql` at 6d0eaa979.

Tests run at 6d0eaa979, all passing:
- `python3 tests/run_ml_contra_1230.py`: all passed
- `python3 tests/run_ml_better_1229.py`: all passed
- `python3 tests/run_migration300.py`: PASS, 0 failed (PostgreSQL 16 was present)
- `python3 server/ml-nightly/build_install.py --check`: install.sh matches train.py

Extra checks I ran with made-up data (listed under the findings): empty-narration pairing, a shared phone number pairing,
a year in a ledger name matching a narration, and a string amount.

---

## The five HOLD-level questions

### 1. The >= 98% bucket and auto-fill: PASS

- **No line the rule touches can reach >= 0.98.** `Model.rules` (train.py:449) applies the rule only where
  `~Calibrator.sure(Z)`. `Calibrator.predict` (train.py:501-504) returns `max(p, TARGET)` only where `sure(Z) & s >= t`.
  Everywhere else it returns `min(p, TARGET - 0.001)`. With no calibrator, `Model.proba` uses `min(top, TARGET - 0.001)`
  (train.py:471). The raw top share of a rule line is at most 0.7 + 0.3·0.5 = 0.85, because `alt != best` means alt's
  share was at most 0.5 before the rule. So it never enters at98's `raw` bucket either.
- **`sure` sees the right Z.** `free` is computed on the finished Z, which describes the model's (plus books) answer `best`.
  The rule then sets only `Z[i, -1]`. That column is not read by `sure` (the pk/cp/h/ct share and count columns), and the
  calibrator drops it (`Z[:, :-1]`). The same Z object goes back to `proba` / `evaluate`.
- **The linear model's bucket is identical to the parent's.** `plain` is taken before the books blend and the rule
  (train.py:419), so `ok_plain` and the calibrator's fit (`Zs`, `oks`, `okp`) are unchanged. So is `cp_threshold`'s gate.
  `pc = cal.predict(Z)` is unchanged because Z's feature columns are unchanged. `cover98(pc, ok1)` only cuts at
  `ps >= TARGET`, and every line whose `ok1` changed has `pc < 0.98`, so `threshold98` and `coverage98` are unchanged.
  `at98` is unchanged too (`n`, `coverage`, `accuracy` and the raw ones; see above). The contra test checks this line for
  line (`e0["at98"] == e1["at98"]`, the same `cal_h.t`, the same `pc >= TARGET` mask).
- **book_ledgers by group can't move the bucket.** A books match fires only when none of the line's keys is in `mem`. Its Z
  key columns are then 0 whichever ledger `best` is, so `sure` is False and Z is the same.
- **The blend** (`blend_eval`, `learn_meaning`) keeps the lines where `pc >= TARGET` as the linear model's. Rule lines have
  `pc < TARGET`, so they are blended and capped at TASK_CAP as before.
- **Trees:** see S5. Their candidates and shares change, so the trees' own (shadow) bucket can change. A served challenger
  is still capped at TASK_CAP in `finish`, so auto-fill can't come from it.

### 2. Cross-client leakage: PASS

- `kinds` and `accs` are read per (firm, client) on each pass of the loop (train.py:1910), and `({}, [])` is used without
  300. Nothing carries over from the last client: a failed `read_groups` raises into that client's `except`.
- `OWN` (and `BOOKS`/`BORN`) are set at the top of `learn` from its own arguments (`own=None` resets it to `{}`). `learn`
  runs in the `run_child` fork, so the parent's globals never change. `Model.fit` takes a snapshot (`self.own`). `_pair`
  is written inside the child, so the parent's copy never has it.
- `tag_own` runs in the parent and adds `_own` (the client's own ledger name) to rows and lines, and those lines go into
  `skept`. The shared model (`shared_client` / `shared_run`) reads only `narr`, `name`, `vtype` and `dir`, so `_own`
  reaches no other client. The resume branch ("already learnt tonight") stores untagged lines, which makes no difference
  for the same reason. (NIT N3: drop `_own` before `skept` anyway, as a guard.)
- **SQL:** `ml_client_ledger_groups` filters `b.firm_id = p_firm and b.client_id = p_client`, `g.firm_id = p_firm`, joins
  `g.book_id = b.book_id`, and skips deleted clients. `ml_client_bank_accounts` filters `c.firm_id = p_firm and c.id =
  p_client`. Both are `revoke all ... from public, anon, authenticated` and granted only to ml_worker (and service_role if
  it exists). Like the other `ml_*` definer functions, ml_worker can read any firm's data by design.

### 3. Crash paths: PASS (one SHOULD: S3)

- None or empty features: `tag_own` turns None into `{}`. Every later reader already does `r[0] or {}` or `if r[0]`.
  Empty narrations, missing or odd dates (`day()` returns None, and the line is skipped by tag_pairs), and `amt` 0 or
  missing are all handled.
- Non-numeric `amt` ("1,000") raises ValueError in `tag_pairs` (I confirmed this). `meta()` already raised the same way
  in the parent, so the change adds no crash. It runs in the child, so it fails that client only.
- `accs` rows with a null id, ledger or last4 are skipped (`if i and l`, `if l`, last4 must be 4 digits). `ledger_kinds`
  skips a null ledger or empty groups.
- item_ref: `tally:<book>:<guid>:<bank>` → `split(":", 3)[3]`, so a bank name containing ":" is kept whole. The app's line
  fp is `[acc.id, date, debit, credit, balance, narr].join("|")` (src/js/21-repairing-a-statement.js:35 and
  22-written-rules.js:637), so `split("|", 1)[0]` is the account id. When there is no fp, the item_ref is the row id:
  no account, no tag, no crash.
- Chunked scoring: `self.rule` is set per `score` call, and `scored` concatenates it per chunk. Empty F returns early.
  `scored`'s `ru` stays aligned with `ps` and `Zs`.
- Migration 300 absent: `GROUPS_ON` is False, so behaviour is name-based as before. **Present but failing at runtime:**
  every client fails (S3).

### 4. Rollback churn: PASS (one SHOULD: S2)

- `same_holdout` scores the last good data on tonight's holdout with tonight's code and tags (one `tag_pairs` per `learn`
  over every row and line). The rule is on both sides, so the comparison is fair.
- `_pair` depends on all of tonight's lines. A line moving from open to decided stays in the union. A newly imported line
  can only add a candidate (pair on) or make a pair ambiguous (pair off) for that amount and day, which is a real change
  in the data. I found no flip-flop mechanism.
- Two step changes remain. The first night with the rule, and a night without new lines (no `same_holdout`), compare with
  the stored all_top1 from before the rule. Separately, the rule is served whatever its record (S2), so a client where it
  hurts will be rolled back nightly until ROLLBACK_MAX and then kept, flagged as drift. That is a persistent state, not a
  flip-flop, but it is avoidable.

### 5. Migration 300: PASS

- Add-only: two `create or replace function` statements, comments, revoke and grant. No table changes, and
  ml_client_heads is untouched. One transaction with `set local lock_timeout = '3s'`. Re-running it is safe: the test
  runs it twice, and once more after the comments are removed.
- `security definer set search_path = public, pg_temp`, explicit `revoke ... from public, anon, authenticated`, and
  explicit grants. These cover Supabase's default EXECUTE for anon and authenticated.
- md5 guard: the test confirms both md5s match the sources and that a foreign `ml_client_bank_accounts` stops the
  migration with nothing changed. NIT N1 covers the comment fallback.
- `language sql` bodies are checked when created, so a column of a different type (for example `merged_into`, `chain`,
  `clients.data`) fails the migration loudly. It can't fail later in the job.

---

## Findings

### S1 (SHOULD): tag_pairs pairs unrelated lines when both narrations are empty, or generic and equal
`train.py:293`: `(n == n2 or refs & r2)`.
- **What:** `n == n2` is True when both narrations are `""`. Tally history rows often have an empty narration
  (`coalesce(v.narration, '')`, migration 252). Bank narrations are often equal generic text ("TRF", "CASH", "NEFT"). A
  50,000 vendor payment out of HDFC and an unrelated 50,000 customer receipt into ICICI on the same day, both with empty
  narrations, are tagged as a pair. I confirmed this: `[_pair] == ['ICICI', 'HDFC']`. The rule then replaces the model's
  answer with the other bank on both lines. That is exactly the case the docstring says it excludes ("a round sum paid out
  of one account and another received into the other is no transfer").
- **Also:** `refs` is any 6+ digit run. A phone number, GSTIN digits, the client's own account number or a date like
  20261230 found in both narrations makes a pair (confirmed with a shared 10-digit mobile number).
- **Why it matters:** wrong top-1 on the very lines that have least to go on. Certainty stays under 98%, so this is not an
  auto-fill risk. It does cost top-1, and through rollback it can cost the whole night.
- **Fix:** require a non-empty narration that isn't a bank boilerplate token for the equality test, for example
  `n and n == n2 and parse(n)[1]` or a minimum length. For refs, drop 8-digit dates and numbers equal to an own account
  number, and perhaps require 9+ digits (UTR or IMPS reference). Add both cases to the contra test.

### S2 (SHOULD): the rule is served whatever its measured record
`train.py:449-456`, `evaluate`'s `rules` (train.py:582).
- **What:** `model->'rules'` records `[answered, right, the model's right]` on the holdout, but nothing reads it. The
  rule changes top-1 on every free line, for every client with own accounts. In the contra test's evaluate case, the rule
  answered 22 lines and got 0 right, where the model had 16 right. The data there is deliberately adversarial, but it
  shows nothing stops a harmful rule.
- **Why:** where the rule hurts more than 3 points, the client is rolled back nightly, then kept as drift after
  ROLLBACK_MAX. Every other challenger in this file (blend_ok, on_top1, choose) has to prove itself on the same holdout
  first.
- **Fix:** gate each rule per client on its holdout record, for example serve rule j only where
  `rules[n][0] >= 5 and rules[n][1] > rules[n][2]`, stored like `blend_ok`. Because the change applies only to free lines,
  the >= 98% bucket stays unchanged.

### S3 (SHOULD): a migration 300 that exists but fails at runtime fails every client
`train.py:1369-1374`, `1860`, `1910`.
- **What:** `GROUPS_ON` only checks that the functions exist (`to_regprocedure`). If ml_worker cannot execute them (a
  grant missed, or a role renamed), or they error, `read_groups` raises inside the per-client `try`. That client fails,
  and so does every other client, every night. The error is caught, so the run itself keeps going.
- **Why:** this optional input (the code falls back to names without 300) can take down the whole bank model. The same
  is true of `read_heads` and `read_links`, so this follows existing practice, but 300 is new and is applied separately.
- **Fix:** add `and has_function_privilege('public.ml_client_ledger_groups(uuid,text)', 'execute') and
  has_function_privilege('public.ml_client_bank_accounts(uuid,text)', 'execute')` to the GROUPS_ON probe. Or wrap
  `read_groups` in try/except, then `conn.rollback()`, log it and use `({}, [])`.

### S4 (SHOULD): a rule answer's certainty is the model's answer's certainty
`train.py:455` and `Model.proba` (train.py:468-474).
- **What:** Z, and so `cal.predict(Z)`, describes `best`, the answer the rule replaced. That number is then written as
  the certainty of the rule's ledger. In the contra test, `o2` is served "HDFC Bank 7032" at 0.00105. Elsewhere it could
  be shown at up to 0.979 for an answer nobody measured.
- **Why:** it is always under 98%, so nothing auto-fills. But the sub-98% certainties the app shows, and next night's
  `used_*` checks, are miscalibrated on these lines.
- **Fix:** fit a small calibration of the rule's own (its holdout right-rate per rule, capped at TASK_CAP), or cap it at
  `min(cal, rule_rate)`. At the least, record in `model->'rules'` that rule certainties are not calibrated.

### S5 (SHOULD): the trees' (shadow) >= 98% bucket can change
`trees_eval` / `Trees.predict` (train.py:934-998), fed by `mdl.top3` from `scored`.
- **What:** the trees re-rank the linear model's top 3 and use its shares. Both change on rule lines, so the trees' fit,
  `t` and at98 can differ from the parent's. `choose()` can serve trees on that at98. Its predictions are capped at
  TASK_CAP, so there is still no auto-fill, but which model is served can change, and with it whether the linear >= 98%
  suggestions are written for that client.
- **Fix:** feed the trees the pre-rule top 3 (keep `P` before `rules` for `top3`), or accept it and say so in the module
  docstring, which now says the bucket is "the model's, line for line".

### S6 (SHOULD): kinds=False for a bank ledger whose group chain is incomplete turns off the name fallback
`train.py:244-247`, `book_ledgers` (train.py:250-254).
- **What:** `ledger_kinds` includes any ledger with a non-empty groups string. Migration 131's full-list upsert resets
  `chain = '{}'` and `primary_group = ''` (migration-131-ledger-drop-guard.sql:283). A bank under a user group (for
  example parent "HDFC Banks", itself under Bank Accounts) then reads `groups = "HDFC Banks"`, so `kinds = False`.
  `book_ledgers` then lets "HDFC Bank 7032" be a books-match answer, which the name rule used to block, and
  `own_accounts` misses it.
- **Fix:** trust `False` only when the chain reaches a primary group (primary_group non-empty), and leave other ledgers
  out of `kinds` so the name decides. Add a test case with a parent-only group.

### N1 (NIT): the md5 guard also accepts any function whose comment ends in "(migration 300)"
`migration-300-ml-ledger-groups.sql:33`. This is the same weak fallback as earlier migrations and harmless: a different
signature or return type still makes `create or replace` fail and roll back. Consider requiring the md5 only.

### N2 (NIT): `scored` sets `mdl.rules`, which hides the method `Model.rules`
`train.py:562`. After `scored`, calling `mdl.score()` again raises `TypeError: 'numpy.ndarray' object is not callable`.
No caller does this today: `evaluate` deletes the model and `same_holdout` discards it. Rename the attribute (for example
`mdl.rule_hits`).

### N3 (NIT): `_own` ends up in `skept` lines
`train.py:1923` then 1940. It is not used by the shared model today. Strip it, or tag only the copy passed to `learn` /
`learn_meaning`, so a future shared feature can't pick up a client's ledger name.

### N4 (NIT): acct_named matches years and other 4-digit runs in ledger names
`own_accounts` (train.py:263) adds the last 4 digits of every 4+ digit run in a ledger name. So "SBI 2023-24" contributes
"2023", and any narration number ending in 2023 (a date "01122023", a UTR) names it. I confirmed this, behind `selfish`.
`selfish` makes it rarer, but `\bself\b` is common (for example "CHQ PAID SELF"). Use only `accs.last4` and runs of 6+
digits from the name, or skip 19xx/20xx.

### N5 (NIT): pairs look one day ahead in the holdout
`tag_pairs` pairs a holdout line with a counterpart dated the next day, which may not exist yet when the line is served.
Historic Tally contras appear on both bank sides with the same narration (migration 252 picks per bank ledger), so they
always pair, while two banks' statement lines rarely share a narration. That makes `rules['pair']` and all_top1
optimistic compared with app lines. Report the rule's record split by Tally rows and app rows.

### N6 (NIT): `ml_client_bank_accounts` ignores `acct`
The app keeps the full account number (`a.acct`, src/js/22-bank-salary.js:123), which would give better endings than
`last4` alone. Optional.

---

## Summary

| Question | Result |
|---|---|
| 1. >= 98% / auto-fill safety | PASS (the linear bucket is the same line for line; rule lines are always under 0.98) |
| 2. Cross-client leakage | PASS |
| 3. Crash paths | PASS (S3: a runtime failure of 300 fails all clients) |
| 4. Rollback churn | PASS (S2: an ungated rule can cause a nightly rollback where it hurts) |
| 5. Migration 300 | PASS |

S1 (empty or generic narration pairing) is a real correctness bug that I recommend fixing before merge. It is not
HOLD-level: certainty stays under 98% and rollback limits the damage.

VERDICT: PASS
