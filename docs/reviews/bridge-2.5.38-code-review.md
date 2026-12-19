# Code review: FinCom Bridge 2.5.38 (posting heals itself; held entries checked by FinCom mark once a day)

Range: 49e0fcee5..09c368b2b

Reviewed: 19-Dec-2026. One independent review of next-post-autoheal at c7dbae80d, a targeted re-check of the fixes at
ab2640c83, and the coordinating session's own check of the last fix (ab2640c83..09c368b2b, migration 258 only). This
note records what the reviewers reported to the coordinating session. Verdict: **all blockers fixed, none open**.

## What 2.5.38 does

- A ledger Tally says does not exist while the held list has it is read again by its MasterID in the same posting run,
  and the entry is sent again with Tally's exact name, at most twice. A ledger gone from Tally is said, never guessed.
- The check of an entry that needs review is settled by its FinCom mark on its date (FinComTag, any year): one look a
  company and date a day, at most 7 a company a day, never while a person types. No request added or changed.
- Per-entry reasons; no batch's words pinned on one entry; "another copy" only when a second data folder was seen.
- Migration 258 (applied on staging 19-Dec-2026 after the owner's approval; md5 of prosrc matches the file).

## Findings

- B1 (first review): a tag miss could resend an entry Tally said it made. Fixed: resend only when nothing of Tally's
  says it made or kept the entry (took false, no accepted_at/reply_vch/batch_end). Re-check: fixed.
- B2: an entry Tally kept in Import Exceptions could be resent and booked twice. Fixed: only refusedByTally (Tally kept
  nothing) is resent by the bridge; any exceptions count or parked flag goes to a person with "accept it there; FinCom
  will not send it again". Re-check: fixed.
- B3: reopen kept the old 30-day clock. Fixed: since = now(). Re-check: fixed.
- Re-check, new: a send with no answer from Tally (outcomeUnknown) had took false and could be resent after a person
  changed its date or tag. Fixed at 09c368b2b: a no-answer send counts as taken, the 'out' branch also requires a
  complete read; staff see "Tally did not answer when this entry was sent...". Checked by the coordinating session.

## Open (follow-ups, not blocking)

- "An errors reply means Tally kept nothing" is assumed, not yet seen on a live Tally; watch the first real resends.
- recorder_live_test only loosened wording; the owner's decision line is checked by release-check check 4.
