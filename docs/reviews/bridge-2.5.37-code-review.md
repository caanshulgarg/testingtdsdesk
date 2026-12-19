# Code review: FinCom Bridge 2.5.37 (masters read automatically, bounded and precise)

Range: b15d75240..ea6f8e7e4

Reviewed: 19-Dec-2026. One independent review of next-bridge-masters at 52b79dd69, then a targeted re-check of the
fixes at bb7b93536. This note records what the reviewers reported to the coordinating session. Verdict after the
re-check: **all findings fixed, no new blocker**. The author's own notes are in bridge-2.5.37-masters-review.md.

## What 2.5.37 does

- A masters read that ends with 0 ledgers is a failure, never a complete round. It is judged on what Tally gave.
- Automatic masters reads are counted in masters-auto.json: at most 3 a company a day, 30 minutes apart, idle only.
  The count covers the retry after a failure, the 24 h refresh, the "ledgers" wake and the nightly and daily
  catch-ups. When the day's tries are used up, staff see one plain line. A person's Update from Tally always reads.
- Masters are read only when the company check found the company ("not open in this Tally" otherwise).
- FinComLedgerIds is asked on every full read. Only the ledgers the read missed are read again by MasterID: at most 10
  requests and 200 ledgers, within the run's budget.
- An empty answer's reason names the list that was empty. tally-ingest keeps why and Tally's count (migration 255).
- No request added or changed: 2.5.36's table.

## Findings of the review of 52b79dd69 (all fixed in bb7b93536)

- **B1 (blocker, privacy).** The line for staff named the computer from computerName(). It now says "on this
  computer". Test: TestM2537NoComputerNameSent.
- **B2 (blocker).** An empty answer on a company holding a ledger known to hang Tally completed a round. Every other
  ledger was then said gone. The emptiness check now runs before the held ledgers are merged in. Test:
  TestM2537EmptyWithHeldPoisonFails.
- **C.** The cloud's "ledgers" wakes started full reads outside the daily budget. They now count against
  masters-auto.json and are refused once the budget is used up after a failure. Test:
  TestM2537WakesCountAgainstTheDay.
- **Minor.** Tally's own error no longer marks the company up to date in the nightly run. A follow-up request for one
  ledger stopped at 2 s is recorded like any ledger that holds Tally.

## Re-check of bb7b93536

All of the above fixed; no new blocker. Three non-blocking points are listed as follow-ups:

1. Successful automatic reads (wakes, catch-ups) use up the same daily count, so on a busy day a company's 24 h refresh
   or a later retry may not run.
2. One 2 s stop on the follow-up marks a ledger as holding Tally (skipped until a later night's run), even if the
   stop was a one-off.
3. The ledger-chooser wake is refused once the count is used up after a failure, though a person opened the chooser.

The decision to treat these as follow-ups is the coordinating session's, under the owner's standing approval. They
are not the owner's own words.

## Not reviewed independently

The merges after bb7b93536 were not reviewed independently: 2.5.36 from next-bridge-expalloc, the version bump to
2.5.37 with its version tests, fixtures and allow-list lines, and origin/staging-next, the allow-list wording fix (9db4c3097) and the save-timing test's fix (ea6f8e7e4). The build itself and the
docs-only commits were not reviewed independently either.
