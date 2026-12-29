# Re-check of next-fix-stale-bridge-1229 after REVIEW.md (29c4dc218 → c71c150: 5177d59 + c71c150)

Read: `git diff 29c4dc218 origin/next-fix-stale-bridge-1229` (postStuck.js, notThrough.js, NotThrough.jsx, StuckPostAsk.jsx,
migration-301, MIGRATION-ORDER.md, tests).

Ran (local PostgreSQL 16, node): `tests/run_migration301.py` **PASS, 0 failed**; `tests/post_stuck_test.mjs` 40/40;
`tests/not_through_test.mjs` 45/45; `tests/not_in_tally_test.mjs` all ok. Not run: browser tab tests.

md5: file `195e2643…` = MIGRATION-ORDER.md; `__inner` body text in the file hashes to `85f29aa3…` = the guard's new value =
the doc = what the test reads back from `pg_proc` after two runs. 185/288's `7094a7cc…` still accepted. Guard still refuses another body (test 6).

## Findings from REVIEW.md

| # | Status | Note |
|---|--------|------|
| HOLD 1 cannot_take while own bridge busy | **fixed** | `stuckOf` now skips cannot_take when `own` (the posting's own bridge online with the company open) or `busy` (another posting of the same company `taken`/`running`, updated within `SILENT_MS`). `waitingOn` passes the jobs list. Tests added for both. The 15-min rule also needs `!access_held_at && !checking`, and notThrough applies it only to `not_sent_yet` with no Tally words (5177d59), so held/paused postings keep their own reason. An own bridge that never takes it (e.g. Changes only) shows a wait, and after 24 h it falls back to the existing `not_sent_long` stuck, so it is never hidden forever. |
| FIX 2 cause stated as fact | **fixed** | `liveWith` counts only `^go-[0-9a-f]{6,32}$` ids (a 1.x-only case tested → `gone`). The words now say "most often …; or that FinCom Bridge only reads Tally". Changes only is not named, but the hedge makes the text not false. |
| FIX 3 "nothing will post by itself" | **fixed** | The new words "nothing is sending … It goes when a FinCom Bridge of the firm has Tally and <co> open; if it is still not taken then, press Send again" are true for both cases (its own bridge back, or another that passes 142). |
| FIX 4 card says "press Send again" with no button | **fixed** | StuckPostAsk filters out `cannot_take` and `gone`. They appear only under Didn't go through, which has the button. |
| FIX 5 computer label in details | **fixed** | `pcOf` removed. "Sent" shows the date only. No other `PcName.label` use on these pages in the diff. The not_in_tally test now asserts no label. |
| FIX 6 silent linked bridge → unrouted | **answered (accepted)** | The order was reverted. Branch order is now 185's again, and the only changes are the 10-min heard check on the first (linked + open) branch and on `pick`. With nobody serving, the silent linked bridge is pinned as before, and the test shows it takes the posting itself when back. Documented in MIGRATION-ORDER.md. The staging case (stale beat with the company open, B serving) now goes to B (tested). |
| NIT 7 regex | **fixed** | Month 01-12, day 01-31, hour 00-23, minute 00-59. Something like `02-31T…` still passes the regex, and the cast would then throw. The bridge writes ISO times, so the risk is negligible. Accept. |
| NIT 8 comments | **fixed** | The comment now says a 1.x bridge is chosen as before, and `label` is documented as ignored (the param is kept, harmless). |

## New findings

- **NIT 9 (behaviour, not HOLD):** a poster with **no linked bridge** whose only own bridge (`pick`) is silent, where `unrouted_can` is
  false (no data location on the link) and nobody serves the company, now gets the existing refusal "Open <co> in Tally … then post
  again. Nothing was queued." Before, it was queued to the silent bridge. The refusal is explicit, not silent. Also, an owner's silent pick
  now goes unrouted (tested), so if that owner's Tally shows "Data:" their own bridge will not take it when back: the same trade-off
  as FIX 6, on the pick path. Worth one line in MIGRATION-ORDER, not a blocker.
- `busy` matches company by name across the firm's jobs. A same-named company of another client can only *suppress* cannot_take
  (it shows a wait). That is the safe direction, and the 24 h fallback still applies.

No new HOLD: no double posting (routing at insert only, take rules and `sendAgainQueued` unchanged); no wrong company or firm (the
`my_firm`/`can_write`/link-company checks are untouched); no silent entry (every path queues or refuses with words); page text
checked above; security unchanged (both functions SECURITY DEFINER with `search_path = public, pg_temp`; `tally_bridge_heard` and
`__inner` revoked from public/anon/authenticated and granted to service_role only, verified by the test).

## Verdict
**SHIP**. HOLD 1 and FIX 2-5 are fixed, FIX 6 is answered by keeping the old fallback, all tests are green and the md5 guard is consistent.
