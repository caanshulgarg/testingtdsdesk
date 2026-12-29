Verdict: HOLD

Review of origin/staging-next..next-bridge-late-recheck-1229 (fd086785a, 07a196a34).
Ran: `go test -count=1 -run 'TestLate|TestDup|TestR2519' .` -> ok (97.8 s); `GOOS=windows go vet .` -> clean.
Checked and fine: the request is byte-identical to `dupCheckRequest` (gate rebuilds it, `&` in party/company names
round-trips, checked with a scratch test); 2 s stop applies via `tc.lateLook`; the look runs in the posting's own turn;
a failed look never falls through to a post; cancel and stop inside the wait return the same way `waitLease` does; the
lease is renewed at the top of the loop and `post_ok` is still asked after the look; `tally_post_take_for` returns the
whole `tally_post_jobs` row, so `created_at` reaches `queuedAt`; a missing or unreadable `queuedAt` counts as late.

1. BLOCKER: a look that fails every time keeps the posting waiting forever and asks Tally again every ≤60 s.
   `bridge-go/latecheck.go:89-106` with `bridge-go/jobs.go:1063-1071`. The whole-day request goes back to asking
   party by party only when every pending entry of that date has a party. An entry without PARTYLEDGERNAME (a bank
   line or journal, which FinCom sends without one, as the comment in `sameParty` says) or with a `"` in its party name
   makes `lateReadDay` return the error. Scenario: a posting queued 2 days ago holds a bank entry dated 31-03-2026, and
   that day has about 3,000 vouchers, so the whole-day TDSDeskDupCheck with ALLLEDGERENTRIES never finishes in 2 s.
   Each turn then sends one 2 s request, fails, and waits `waitPause` (15/15/30/45/60 s), and this repeats with no end.
   The entry and every later part of the job (all pending dates are looked at first, so fresh dates are blocked too)
   never get a result. Tally gets a stopped 2 s request every minute until someone cancels. That breaks "no entry
   silent / every entry ends with a result" and "no polling Tally every few minutes". The precedent for the same
   situation, 2.5.19's `resentLookFirstN` (`resent2519.go:181-225`), holds the date for a person after the second
   failure. Do the same here: after N failures, give the date's entries a visible result ("held: Tally could not be
   looked at for dd-mm-yyyy"), stop asking, and do not post them.

2. BLOCKER: when the PC's clock is wrong, a late posting is taken as fresh and posted without the look.
   `bridge-go/latecheck.go:30-40`. `queuedAt` is the server's `created_at`, but `time.Since` uses the Windows clock,
   and `startedAt` (also the local clock) pulls t0 earlier still. Scenario: the office PC runs 1 h slow. A posting
   queued 80 min ago in real time gives `time.Since(queuedAt)` = 20 min and `startedAt` ≈ now, so `lateJob` is false.
   No look happens, and an entry typed by hand meanwhile goes in twice. That is case (1) of the brief. Fix: the cloud
   computes the age on its own clock (`ageSec = (Date.now() - created_at)/1000` in `posts_take`), and the bridge
   compares `ageSec` + (local monotonic time since the take) against 30 min. Keep "missing → late".

3. non-blocker: the look is cached per date for 30 min, not made before each part. `bridge-go/latecheck.go:124` and
   `:142`. Scenario: a late posting looks at 10-12-2026 at 10:00, posts part 1, then waits for Tally or the lease, and
   posts part 3 (also dated 10-12) at 10:25. An entry typed for that date at 10:10 is not seen. The window shrinks from
   days to ≤30 min, but the commit text ("looks in Tally before each part") claims more than it does. Either say so, or
   drop the cache entry for a date when one of its parts is about to go.

4. non-blocker: the first turn looks at every pending date, not only the next part's. `bridge-go/jobs.go:1063`
   (`pq.pending()`). A 400-entry posting spread over a year costs up to ~365 × 2 s (plus party-by-party retries) of
   Tally time before the first part, and after 30 min of posting it costs that again. Each request is still ≤2 s and
   one at a time, but the cost is large. `handoverNextPart(pq)` (2.5.33) already limits the look to the next part's
   dates. Using it would also keep finding 1 from blocking fresh dates.

5. non-blocker: false "Already in Tally" stays possible for bank lines (inherited from the 2.1.4 rule).
   `bridge-go/dupcheck.go:163-171`. An entry with no bill number matches any hand-typed entry in Tally for the same
   party, date and amount that has no tag. Scenario: a customer really pays ₹10,000 twice on one day. The accountant
   types one receipt by hand, and FinCom's second bank line (also ₹10,000) is reported "Already in Tally" and is not
   posted. The one-for-one `used` map and the new "another FinCom tag is never this one" rule (`dupcheck.go:150-154`,
   correct) limit the damage, and the result is visible with the voucher number, so this does not block. Make sure the
   "Already in Tally" result can be released and resent from FinCom. Optional vouchers are skipped unless the entry is
   itself optional, and cancelled ones always are: correct.

6. non-blocker: the party-by-party fallback misses a hand-typed voucher whose party ledger differs from or is missing
   on the FinCom entry. `latecheck.go:95-104`. The `$PartyLedgerName = "X"` filter drops a hand-typed journal with no
   party ledger that has X only among its ledger lines, which `sameParty` would match on a whole-day read. This only
   happens after the whole-day read has failed. Same limit as 2.1.4's `vouchersOnDate`. Note it in the code.

7. non-blocker: the handover reply carries no `queuedAt`. `server/tally-cloud/index.ts` (`if (got && got.job) return
   reply(...)` just above the changed line), so a handed-over posting always looks (safe, but extra reads on a fresh
   handover that already looks for itself). Add `queuedAt` there too if fresh handovers should stay fast.

8. non-blocker (tests): the six tests are real end-to-end checks against the stand Tally and cloud (found, skipped,
   others posted; fresh asks nothing; no queue time looks; Tally busy waits and posts nothing; one-for-one; the gate,
   including the 2 s stop). Not covered: the party-by-party fallback, a party-less entry on a day that fails to answer
   (finding 1), optional or cancelled rows, a second date answering for the wrong date, the 30-min re-read seeing the
   run's own posted entries (the tag rule), and the clock-skew case (finding 2).
