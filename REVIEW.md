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

## Re-check of 07a196a34..bacd2ffce

Verdict: SHIP

Ran: `go test -count=1 -run 'TestLate|TestR2519Resent|TestDup' .` ok (38.7 s); `GOOS=windows go vet .` clean.

B1 is fixed. `lateState.fails` counts the failed looks of each date in a row, and a good look sets it back to 0. After 5 failed looks (`lateTries`, waits of 15/15/30/45 s), that date's entries in the part become `resentHeld` results with `lateHeldWords`. They are dropped from the queue, never sent, and FinCom shows them with words. Later parts of that date are held at once, with no new request (latecheck.go:151). Nothing goes silent and nothing is posted blind.

B2 is fixed. FinCom now sends `ageSec`, its own age of the posting (index.ts:6679), and the bridge puts it on this computer's clock (cloud.go:1641-1645). A wrong PC clock no longer changes the age. A posting from the queue with no age still counts as older (latecheck.go:35).

Non-blockers 3 and 4 are fixed: the look now runs on `handoverNextPart(pq)` right before each part, and every date is asked afresh. Non-blocker 6 is now documented as a `shortcut:` (latecheck.go:98).

New double-post paths checked, none found:
- `pq.next()` does not take the part off (postpace.go:346). The `continue` at jobs.go:1118 only loops back to a new look, so a part that changed since its look is never sent without one. If the part shrinks, it is a subset of what was looked at, so it is covered.
- Held entries are taken off by id in `pq.drop` (jobs.go:1077-1081), and a held date is not asked again, so they are never sent later.
- The request still comes from `dupCheckRequest`. The party name is now `html.UnescapeString`'d before `esc`, so there is no double escaping. `lateAsking` compares with `pinQuoted`, which also unescapes, under `limitMs <= 2000`.
- One Tally entry still answers for one entry to send, across looks, because entries are keyed by GUID (`lateKey`).

Findings:
1. Non-blocker, latecheck.go:211 (`lateKey`). A Tally entry with no GUID and no MasterID is keyed by its place in that date's answer. If a later look returns the date in another order, an entry that already answered for one entry could answer for a second, which would be a false "already in Tally". Tally entries always carry a GUID, so this is close to impossible in practice.
2. Non-blocker, jobs.go:1118 with postpace.go:369. For the bank queue, the part size depends on `postQuietFn()` (someone at the computer). If that flips between the look and `pq.next()` and the part grows, the loop looks again. It is not a fast spin, because each turn is a Tally look under the 2 s stop. It cannot loop forever unless the quiet state keeps flipping on every turn.
3. Non-blocker, latecheck.go:107-118. When the whole date does not answer, the look asks party by party, one 2 s request per party, with no cap on the number of parties. A part's dates and parties are small (`dateCut`, part size), so the look is bounded but can take a while.
4. Non-blocker, cloud.go:1644. `queuedAt` is fixed when the bridge takes the posting. If the PC clock is moved back after the take, a posting kept on this computer looks younger. That is rare and only delays the look until the 30 minutes pass on the new clock.
