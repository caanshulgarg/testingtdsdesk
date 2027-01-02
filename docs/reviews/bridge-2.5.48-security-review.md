# FinCom bridge 2.5.48: security review (record)

Range: 07068591d..096212b61 (07068591d is 2.5.47's version commit; 096212b61 is the latest merge of staging-next into
the 2.5.48 branch, next-bridge-2548).

Reviewer: independent review agent (the same per-branch reviews as docs/reviews/bridge-2.5.48-code-review.md, which
covered correctness and safety together). Reviews done on 02-Jan-2027.

Branches in the range and their verdicts (details in the code review record):

- next-oss-tallysync: SHIP with 3 should-fixes (post-dated entries, same-call counters, GUID on skip), fixed in
  919679256, re-check SHIP.
- next-fix-tally-stable: HOLD on 39578c499 (G5: a wake cleared owed small checks, so a posting could go to a hung
  Tally; E: the guard file lost other companies), with notes G3 and G8; fixed in 5c374f501, re-check SHIP. Non-blocking:
  procGone can go stale in a rare double-event case.
- next-fix-connect-masters-only: SHIP on fbc759edc (masters only via kind "ledgers"; never-read company's first read
  unchanged); notes on log wording and pre-existing short-mode inheritance.
- f4310ea7f, 2be6a4271 (2.5.47's review fixes) and 4bf9381c5 (the version commit): as in the code review record.

Security-relevant facts of this release:

- No new Tally request XML: the requests sent to Tally are the same as 2.5.47's (TestAllowListUnchanged passes).
- No Tally settings are changed by this release.
- Tally's reply is read up to a cap of 256 MB (tallyReplyMax); a larger answer is refused and nothing of it is used.
- Logs carry port numbers only: no computer names or Windows login names.
- One request in flight to a Tally is kept (no parallel requests added).
