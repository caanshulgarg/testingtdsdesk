# FinCom bridge 2.5.48: code review (record)

Range: 07068591d..12a7684d5 (07068591d is 2.5.47's version commit; 12a7684d5 is the latest merge of staging-next into
the 2.5.48 branch, next-bridge-2548).

Reviewer: independent review agent (a separate session per branch), one review and one targeted re-check of the fixes
where the first review asked for changes. Reviews done on 02-Jan-2027.

Bridge code in the range comes from three independently reviewed branches, 2.5.47's own review fixes and the version
commit:

- next-oss-tallysync (bbc49bd14, fixes 919679256; merge 6f4ba42b7): skip re-reading unchanged masters and recent days
  when Tally's change counters have not moved (no new request XML).
- next-fix-tally-stable (39578c499, fixes 5c374f501; merge 6707bac56): Tally stability (G1-G6, G8, A-D, E): steady
  Tally-connected sign, instant reconnect, wake handling, clearer waits, full masters read on connect.
- next-fix-connect-masters-only (fbc759edc; merge 9bc0bdf0a, brought in by c405d6ef3): a connect's masters read is
  masters-only (no whole-year Day Book).
- next-fix-wait-words (e2504205e; merge e3c3d0ffd, brought in by 096212b61): the posting wait line names what Tally
  is busy with in plain words (text only). Independent review: SHIP (no behaviour change; map keys are real request
  ids; nothing parses the text; note: the time now shows in brackets).
- next-fix-company-check (1b14583ae; merge fda6e7385, brought in by 12a7684d5): company names holding control
  characters (e.g. a trailing CR LF) are sent as character references so Tally matches them; clean names byte-identical;
  beat says notOpen when the check does not list the company; state is pushed only when this Tally listed the company
  open, and the cloud keeps only the serving bridge's state. Independent review: SHIP (no site missed, no double
  escaping, allow-list unchanged; note: confirm once on a live Tally that &#13;&#10; is accepted).
- f4310ea7f and 2be6a4271: 2.5.47's independent review fixes and its full go test's two findings; recorded in
  docs/reviews/bridge-2.5.47-review.md (checked by the build session, not re-reviewed independently).
- 4bf9381c5: the version string, version tests, notes, test sheet, allow-list lines pending the owner's decision;
  checked by release-check.sh only (mechanical, as every earlier release's version commit).

## next-oss-tallysync

- Independent review: SHIP, with 3 should-fixes: (1) post-dated entries, (2) same-call counters, (3) GUID on skip.
- Fixes in 919679256.
- Re-check of the fixes: SHIP.

## next-fix-tally-stable

- Independent review of 39578c499: HOLD. Blockers: G5, a wake cleared the owed small checks, so a posting could go to
  a hung Tally; E, the guard file lost other companies' entries. Notes: G3 (clear within the same process) and G8
  (display).
- Fixes in 5c374f501 (G5, E guard file, G3, G8).
- Re-check of the fixes: SHIP. Non-blocking note left open: procGone can go stale in a rare double-event case.

## next-fix-connect-masters-only

- Independent review of fbc759edc: SHIP. A connect reads masters only, through kind "ledgers"; a never-read company's
  first read is unchanged.
- Notes (non-blocking, no change made): the log wording undersells what is read; the short-mode inheritance is
  pre-existing.

No request to Tally added or changed (TestAllowListUnchanged passes); see the security review record beside this file.
