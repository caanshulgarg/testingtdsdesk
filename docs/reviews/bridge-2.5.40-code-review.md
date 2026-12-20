# Code review: FinCom Bridge 2.5.40 (one bad entry never holds its batch-mates; a company check a run)

Range: c5277c5ea..cff12bd23

## Independent review (of c5277c5ea to cb84f4a83)

This records what the independent reviewer reported to the coordinating session. Verdict: **no blockers**.

- The carried counter (post.go runCounter: the counter before the last part plus Tally's CREATED + ALTERED) cannot
  exceed Tally's real counter: other users, a ledger created mid-run and AlterID gaps only push the real one higher;
  deletions do not lower it; bridges are serialised by the lease; one company per run. Even a higher one would not
  resend (older entries are skipped, and fewer found than made disables judging); a lower one is safe.
- vnOwnTop / vnNeedsCounter: no voucher-number collision found.
- The carried rest (importOutcome.rest), acceptedForgetMany and onHold: correct; a crash before the flush leaves the
  entries for review, never a second send.
- The late read back (readBackLater): the same rules as the first, sends nothing again, under postGate.
- No new request kind; the 2 s stop, one request in flight and the typing gate kept; no change to money.

Non-blocking follow-ups the reviewer named:

1. A wider window for a contrived copied-mark case (an older entry carrying the same FinCom mark altered during a run).
   Open (follow-up).
2. The late read back does not re-run vnSettle: a number the bridge gave an entry proven refused later stays held (a
   possible gap in numbering only). Open (follow-up).
3. jobs.go: an early return at the run's end (bridge stopping) before `if heldDirty { save() }`. Fixed in 3da50e297
   (runEndStopFn; the results are saved before returning); TestR2540StopAtRunEndSaves (fails without the fix).
4. N single requests that Tally takes and never answers when there is no counter. Fixed in 3da50e297: after singlesLost
   (3) in a row the job waits on Tally as for a Tally not reached; the existing busy hold already stops sending after
   the first lost request (TestR2540LostSinglesNotSentOneAfterAnother).
5. The assumption that every entry Tally creates or alters takes a new AlterID: a live check on the test sheet (item 6).

## Checked by the build session

3da50e297 (items 3 and 4) and the merge of origin/staging-next cc9b9191e (cff12bd23, no file under bridge-go/ changed by it)
were checked by the build session, not by the independent reviewer: the 2.5.40 tests and the full release check.
