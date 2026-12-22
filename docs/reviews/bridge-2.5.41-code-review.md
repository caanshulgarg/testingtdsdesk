# FinCom bridge 2.5.41: code review
Reviewed range: `origin/staging-next...c7480308f` (tally-connect-w2). I read only the diff (bridge-go non-test `.go`, `installer/FinComBridge.nsi`, `docs/tally-allowlist.md`) plus the callees it touches. I changed nothing and ran no tests.

**Verdict: HOLD** (one blocking finding, with a one-line fix)

**Blocking**
- **C1. The 10 s early beat counts days that were just finished.** At `daypull.go:355` the code sets `pull.listed = len(fresh) > 0`, but `fresh` still includes days in `pull.done` (finished in the last 2 min). The night flag a few lines below leaves those out on purpose (review 245 R15 L1). `pullAfterTurn` (`daypull.go:615`) now beats every 10 s by day whenever `listed` is true.
  - Scenario: FinCom keeps listing a day the bridge has already read (ingest lag, or a day it never clears). The bridge then sends a beat to the cloud every 10 s, all day. The same happens while the typing gate or postings keep `sent == 0`. That is about 6× the normal server load per bridge.
  - Tally is still protected: re-reads stay behind the 2-min `done` rule, and the light checks inside the beat stay ≤ every 10 min.
  - Fix: compute `listed` with the same not-done filter as `night`.

**Non-blocking**
- `range2512.go:132/419`: the `ok|<company>|<guid>` key survives a TallyPrime upgrade, so the range/day equivalence is never re-checked after Tally changes version. Add the Tally version to the key. A data restore of the same company is harmless: the check is about the request form, not the data.
- `range2512.go`: the `ok` snapshot is saved outside `rng.mu`. If it is ever written from a second goroutine, it could overwrite a newer "off" entry. Today it is safe only because one loop does the writes.
- `daycatch.go:194`: `pull.listed` is global, so while any period is listed, every company gets 12 tries. The 30-min spacing (`every`) still holds, and there is no lock-order problem (`dayCatchCheck` doesn't hold `pull.mu`).
- `daycatch.go:129`: `DayCatchQuietMin` now defaults to 0, so a catch-up can start while someone is actively using FinCom. The typing gate and the "no read or posting going" check are kept. Worth confirming a posting that arrives mid-run still goes ahead of the run.
- `fastentries.go`:
  - `fastBookOff` only uses `e.days[0]`'s book. That is fine if an engine is always one book.
  - Days the window already made ready before a failure are re-read day by day. That costs extra Tally requests, but nothing is double counted: the bridge doesn't use what the window got, and ingest is keyed by GUID.
  - Gating `fastOff` on `fastOn()` is correct.
- `pairtoken.go:149`: if `setCloudLink` fails finally, or the bridge stops after a 200, FinCom keeps a claimed device key nobody uses. Send a `notTaken`-style release.
- Allow-list: only the FinComDayHeads purpose text and its hash changed. No new request XML. FastEntries uses the already-approved ids.

Not done: `go test` (skipped as asked), and the server side (`claim_install`, `fastEntries`). I also did not prove that the FastEntries results match the day path; I only reviewed the code changes around it.

## Fixes after review (commit 7cfd081df, not yet reviewed itself)
- C1 (blocking): `pull.listed` is now set only for a listed day that is not in `pull.done`, the same filter as the
  night flag. By day the 10 s beat is also skipped while someone types in Tally or a posting goes. Tests:
  `TestR2541EarlyBeatNotForDoneDaysOrPerson`, `TestR245NightContinuousAndEarlyBeat` (now expects no beat for a day
  finished a moment ago), `TestR2541EarlyBeatByDayWhileListed`.
- Tally version in the `ok|` key: done (`ok|<company>|<guid>|<Tally version>`, looked up at most every 5 min; "" when
  Windows does not say, in which case an upgrade is not noticed).
- `ok` snapshot written outside `rng.mu`: not changed (one loop writes it, as noted).
- `pull.listed` global for the 12 tries: not changed (30-min spacing kept).
- `DayCatchQuietMin` 0: not changed; postings still go first (`postingGoing` in `dayCatchWhyNot`, and the run's own
  posting yield as for the nightly run). Not re-verified here beyond the existing tests.
- Unused claimed key release: left for later (needs a server kind).
- Also from the security review: stale token dropped after 10 min, redirects refused, S1 guard (see that file).

## Re-check of the fixes
Range: 2a3cbb1bab16909b28e752cda24ca81d0235aaf3..7cfd081df86f324150293ff43c0ee63ee91f270f (the original review of
c7480308f and the independent re-check of the fixes in 7cfd081df).

Verdict: SHIP. C1 and S1 are closed, and nothing new is blocking. The owner's rules hold: no new request XML or Tally
request, the 2 s limit, one request in flight, postings first, the typing gate untouched.

Harmless side effects noted:
- Old `ok|` range entries do not match the new key (with the Tally version), so each company's range check runs once
  more (safe).
- A computer with leftover cloud settings never uses the one-time link and falls back to the 6-digit code (safe).

Not checked by the re-check: the server side of the claim (reviewed separately with migration 269 and tally-ingest,
now live).

## Merge of staging-next
Merge of staging-next (374f554e2) checked by the build session: no changes under bridge-go; the server and app changes
it brings were reviewed separately (as above): W1 (migration 269, tally-ingest, tallyname.js) reviewed independently,
HOLD then fixed and re-checked to SHIP, live on staging since 22-Dec-2026; W3 (the app's Tally page) reviewed
independently, SHIP at 43341c0b8; its small follow-up review fixes in 374f554e2 were not separately re-reviewed.

Range: 2a3cbb1bab16909b28e752cda24ca81d0235aaf3..008d246d2d42b2be055d3dd683c5d5741b57f623
