# Code review: FinCom Bridge 2.5.39 (FinCom sees Tally's parked entries)

Range: 13c9b8a5a..0c34cfc4b

## Independent review (of 13c9b8a5a to 9bff1eda0)

One independent review of 13c9b8a5a to 9bff1eda0, reported to the coordinating session on 19-Dec-2026. Verdict: **no
blockers**. Four items to fix before release (the owner's top worry is FinCom slowing Tally), all fixed in 81aee07d9:

1. **Tally's work was not bounded**: the 2 s stop only ends the bridge's wait. Fixed: two stops in a row (any form,
   any days) rest the company 7 days (parked.json stops/restUntil); plain TYPE ErrorVouchers (form 2, every voucher
   error of every activity) dropped: forms 0 (CHILDOF Import) and 1 ("ErrorVouchers : Import") only. Tests:
   TestParked2539TwoSecondStop (second stop: 7 days' rest, nothing asked within them), TestParked2539StopsNotInARow,
   TestParked2539RequestWellFormedAndGate (plain ErrorVouchers neither built nor allowed).
2. **Wording for entries sent after the read**: the bridge now sends read_at (when it read Tally); migration 259 keeps
   it as read_at (clamped: none, 5 minutes ahead or 3 days old: the time received) and received_at beside it (the file
   edited in place: not applied yet; add-only, idempotent; md5 346319e4138e159961fe4c6f1bdfa76d). The app
   (parkedLine with entryMovedAt) says nothing when the latest of sent_at, queued_at and changed_at is after read_at.
   Tests: tests/parked_list_test.mjs, tests/run_migration259.py, tests/run_fix_post_ui.py ("changed after the read").
3. **Cache**: tally-ingest clears only the delivering computer's parkedAsk entry (firm|device), not the whole map.
4. **Entries without a FinCom mark**: sent as a count only (unmarked), no GUID, number, date or type; the cloud keeps a
   row only with a mark. Tests: TestParked2539Rows, TestParked2539FormsOnceADay, run_migration259.py.

The fixes after 9bff1eda0 (that is, 81aee07d9), the beat fixture's table hash (written by round21_test) and the merge of
origin/staging-next 40e816160 (2.5.38 released: assets, release log, review notes and the allow-list's decision line
only; no code) in 0c34cfc4b were checked by the build session, not by the independent reviewer.

## What the review covered (13c9b8a5a to 9bff1eda0)

- One request added, FinComParked: built by fcCollection (company escaped), fixed forms only; checkAllowed pins it;
  tally.go lets it go only while that exact form is being asked, under the 2 s stop.
- When: a company named in the last heartbeat (parkedAsk), once a day, never while posting or typing, Tally idle a
  minute, one in flight; can't list: 7 days' rest.
- Cloud ingest: device-named and company-GUID checks as stock_positions; migration 259 functions service_role only.
- App: the line read per book, at most every 5 minutes, last 9 days; nothing sent, settled or closed by it.
- Migration 258's resend rules unchanged; no delete, alter or resend.

## Open

- Whether ErrorVouchers exports over XML at all, which form answers, and whether NARRATION carries the mark: only the
  first real run tells (docs/bridge-2.5.39-test-sheet.txt).
- tests/run_not_through_tabs.py has one failing check ("suggested: Mark posted (Tally made it) for the line the batch
  reply did not name") that fails the same on 13c9b8a5a without this change.
