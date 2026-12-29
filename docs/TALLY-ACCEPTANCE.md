# Tally connection: the owner's acceptance checklist

The owner's words (29-Dec-2026): "connect it instantly... remain connected until close or internet issue.. if internet
issues then after resolving it should connect automatically... then it should not stop posting at all."

Each line below is one promise, in plain words, and the automatic test that proves it. Run them all with:

    cd bridge-go && go test -count=1 -run 'TestAcc|TestR258|TestR2510|TestLinkedClosedMidJob|TestRestartMidRequestNeverResends|TestPostResume|TestR2515|TestR2540|TestOutbox' .
    node tests/run_conn_guarantee.mjs

The page and cloud parts are live with staging-next; the bridge parts come with the next bridge release after 2.5.42. A computer gets that bridge only when its setup
is run there: the update list is not signed, so bridges do not update themselves.

## R1 - Connect instantly

| Promise | Test |
|---|---|
| Tally just started, company still loading: green within about 10 s of the company appearing (asked again at 3, 6, 10, 15, 20 s; was the 30 s turn) | `TestAccR1TallyJustStartedSeenFast` (Go) |
| Those extra looks are bounded: at most 5 per Tally start, none once a company is named, none for a closed Tally | `TestAccR1QuickAsksBounded` (Go) |
| A company opened or closed in a Tally that stays open reaches the person's screen at once (broadcast), not at the page's next read (up to 30 s) | `R1:` lines of `tests/run_conn_guarantee.mjs` |
| Tally answered with no company: asked again every 30 s for 3 minutes, then less often | `TestR258EmptyListAskedAgainWithin30s`, `TestR258EmptyListEases` (Go) |

Not yet instant (needs the owner's decision): a second company opened in a Tally that was already showing one is seen
at the next light look (up to 10 minutes) or at once with Check again on the Tally page, because the bridge does not
ask Tally every few minutes (the owner's rule).

## R2 - Stays connected until Tally or the computer is closed

| Promise | Test |
|---|---|
| A busy or hung Tally (big report, message box) never delays the heartbeat; it shows "busy", which counts as open | `TestAccR2BeatNotHeldByHungTally` (Go) |
| A FinCom tab left in the background, or a sleeping laptop with FinCom open, never flashes red when shown again | `R2:` lines of `tests/run_conn_guarantee.mjs` |
| Red only after 2 minutes without a heartbeat (about four missed beats); a slow beat or one missed beat stays green | `devState` in `src/js/49-tally-cloud.js` (online up to 105 s, reconnecting up to 120 s) |
| The heartbeat's own watchdog restarts a stalled bridge by itself | `TestR2510WatchdogStallRestarts` (Go) |

## R3 - Reconnects by itself after the internet comes back

| Promise | Test |
|---|---|
| Internet gone 1 minute, 30 minutes or a night: the heartbeat is tried at most every 30 s for as long as it takes, comes back with the first answer, and a posting queued meanwhile is taken at that first beat | `TestAccR3BackByItselfAfterInternetLoss` (Go) |
| After sleep or a network change the heartbeat goes at once | `TestR2510*` (Go: `beatWait` "sleep" / "network") |
| The FinCom page recovers without a reload: a failed read is tried again every 10 s and shows "as of" meanwhile | `TStale` in `src/js/49-tally-cloud.js` |

## R4 - Never stops posting

| Promise | Test |
|---|---|
| While a posting goes, the tray and FinCom say: keep Tally and the company open until it finishes | `TestAccR4PostingSaysKeepOpen` (Go), `R4:` lines of `tests/run_conn_guarantee.mjs` |
| The company closed mid-posting: the posting waits ("Open <company> in Tally to post") and goes on by itself when it is open again; the part at Tally when it closed is never sent again | `TestLinkedClosedMidJob` (Go) |
| A posting that stopped part-way (e.g. 96 of 100): FinCom says how many are left and that they go by themselves once the company is open; an entry sent without Tally's answer is looked for in Tally by its FinCom mark first, never sent twice (migration 258's recheck) | `R4:` lines of `tests/run_conn_guarantee.mjs`; the recheck: `tests/run_post_autoheal*` |
| A person's posting goes to their own Tally (this browser's bridge, live with the company open) before a link to another login's Tally on a shared server | `4b.` lines of `tests/run_bridge_rekey_app.js` |
| One take at a time: two beats close together never take the same postings twice | `TestAccR4OneTakeAtATime` (Go) |
| The bridge restarted mid-request: what was at Tally is recorded as sent, never sent again; the rest goes | `TestRestartMidRequestNeverResends` (Go) |
| FinCom's cloud unreachable mid-posting: what was sent is kept and reconciled, nothing twice | `TestPostResume*`, `TestR2515NoAnswerGoesAhead`, `TestOutbox*` (Go) |
| One bad entry never holds its batch-mates | `TestR2540*` (Go) |

## Only the office can fix

- A bridge that runs "just for this Windows user" stops when that user signs out of Windows (exit code 0x40010004 in
  FinCom's record) and starts again at the next sign-in: red meanwhile is real.
- A computer that sleeps stops its bridge: red meanwhile is real.
- Bridges update only when the setup is run on that computer (the update list is not signed).
