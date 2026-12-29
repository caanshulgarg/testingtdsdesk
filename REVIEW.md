# Review of f5c8fa98e (next-fix-conn-guarantee-1229, bridge 2.5.44)

**HOLD**: one false claim on the new posting notice (finding 1). The fix is one condition. Everything else can ship.

Checks run: `go vet ./...` clean. `go test -count=1 -run 'TestAcc|TestR258|TestTrayTip|TestR2544|TestR2542' .` ok. `node tests/run_conn_guarantee.mjs`: all 11 pass.

## Findings

1. **High (false claim): app/src/lib/postingNotice.js:27-30.** The "stopped" line is shown for any `done`/`taken` posting that has waiting entries. It says "(Tally or X was closed…) The N entries left go to Tally by themselves once X is open again". That is false for a posting FinCom itself stopped (`stop_reason`: unlinked, disconnected (269), earlier years). Those are stored `done, checking` with "Stopped: … held for checking, not posted again" (server/tally-cloud/index.ts:7267, migration-239 l.45). Migration 200 never hands them back while `stop_reason` is set (migration-200 l.417: `n_out = 0 or … j.stop_reason is not null`). It is also false for the cron's "Held: … can no longer post" postings (migration-239 l.53), whose bridge is no longer allowed to post. The notice cannot tell these cases apart: `CloudJobs.load` (src/js/51-tally-queue.js:188) selects neither `stop_reason` nor `checking`. Fix: skip the stopped line when `j.stop_reason` is set (add the column to `cols`/`more[0]` and to the fallback regex), or when `j.message` matches `/^(Stopped|Held):/` and does not say "accepted".
2. **Low: postingNotice.js:27.** `j.checking` is never in the list (not selected), so that test is dead code. Plain `done` also covers settled postings. I did not check whether a settled `done` posting can still hold `waiting` items. If it can, it gets the same false "go by themselves" line.
3. **Low: postingNotice.js:30.** "Unknown" entries that migration 200/268 leave to a person (conflict, or "kept" with a different voucher of that day and amount) still read "looked for in Tally first, never sent twice". That is true but suggests they will go by themselves. Wording only.
4. **Low: bridge-go/quickask2543.go / owntally253.go:283.** At most 5 extra TDSDeskCompanies asks per askAfreshBg. They use bgListTC (2 s, one in flight, gives way to posting and typing), the request is already on the allow-list, and askBgRunning keeps it to one run at a time. askAfresh only fires on a changed or reopened port, so a Tally left open with no company is not polled by this change. Within the rules.
5. **Low: src/js/49-tally-cloud.js:1607.** Freezing the clock at okAt when the last read is more than 45 s old is fine. A read that comes on time is always under 45 s, a failed read still goes through `live(x)`, and the next good read unfreezes it. If reads ever stop for good while the tab is visible, a gone bridge stays green until the next read. That is acceptable, because the reads are what drive the page anyway.
6. **Low: bridge-go/tray_text.go:39.** When the company name is long, the line is still cut at 127 characters, so the "keep … open" words at its end can be lost. Cosmetic.
7. **OK:** beatSaid (server/tally-cloud/beatwrite.js) adds only the open set (sorted) and the open flags, and the broadcast payload is unchanged. The notice is plain React text, so no XSS risk. It shows only postings taken by this person's own bridge or created by them, from the firm-scoped list the page already reads. No secrets. No new Tally XML, and tally.ini is not touched. I found no double-posting path: "unknown" entries are never re-sent by this change.

## Re-check of 02fd047b2: SHIP

- **1 fixed.** `CloudJobs.load` now tries `stop_reason,checking` first. The fallback order keeps the old lists, one step down, and the regex now names both columns. `dismissOk = i <= 3` still covers exactly the lists that hold `dis` (indices 0-3). The "stopped" line needs `checking === true` (that is how index.ts stores a held posting) or `taken`. It is skipped for `stop_reason` and for "Stopped:"/"Held:" messages. The "Held: Tally accepted…" case is skipped too: it shows no line, which is safe because it makes no claim.
- **2 fixed.** A plain `done` no longer shows the line. The new test j7 covers it.
- **3 fixed.** The unknown entries now read "(found: marked posted; not found: you are asked)".
- **6 fixed.** `keepOpenWords` puts "Keep Tally and <company> open…" first, so a cut tooltip keeps those words. The test and the notes are updated. `keepOpenWords` is the only producer of that line.
- One trade-off: on a bridge without the `checking` column (fallback lists 1-5), a stopped posting shows no line until the column exists. It goes quiet, and never says anything false.
- Checks: `node tests/run_conn_guarantee.mjs` all passed (13, including the new j6 and j7). `go test -count=1 -run 'TestAcc|TestTrayTip' .` ok.

## Re-check of 6e183762e (postTargetFor): SHIP

- Only the order changes: the same `locOk` test (in the list that may post, company open, not linked to another member, `mayLinkSelf`) that was the last fallback now goes first when the local bridge is online. An owner's pick still returns before it. No new bridge can be reached that could not be reached before.
- Wrong company: `hasOpen` matches by name, but the bridge posts only into the link's company GUID (bridge-go/linkguid.go `linkedIn`) and waits otherwise. Another person's Tally: blocked by `mayLinkSelf` (key made by this member, or owner) and the "not linked to another member" check. Double posting: this change only picks the route for a posting. The job is still claimed once on the server.
- `node tests/run_bridge_rekey_app.js`: all passed. With `AUDIT_SRC` set to origin/staging-next src/js: 1 FAILED (4b "this browser's own bridge, live with the company open"), as expected.
- Low: when the person's own bridge is live but silent for under 3 minutes and the link is live, the local one still wins (`loc.online`). That is intended.
