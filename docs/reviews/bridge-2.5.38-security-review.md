# Security review: FinCom Bridge 2.5.38 (posting heals itself)

Range: 49e0fcee5..09c368b2b

Reviewed: 19-Dec-2026, read only, as part of the one independent review of c7dbae80d, the targeted re-check of
ab2640c83 and the coordinating session's check of 09c368b2b (see bridge-2.5.38-code-review.md). This note records what
the reviewers reported to the coordinating session. Verdict: **no blocking findings open**.

## What holds

- **No new request.** FinComTag, the ledger read by MasterID and the voucher import are already on the allow-list. Every
  request stops at 2 s, one is in flight at a time, postings go first, and the typing gate holds. The owner allowed
  2.5.38's use of FinComTag for the daily check on 19-Dec-2026 ("Ok for new bridge").
- **Tally settings and tally.ini** are not changed or written.
- **No double posting.** An entry Tally made, kept in Import Exceptions, or never answered is never sent again by
  itself; the bridge looks for its FinCom mark once more before any resend.
- **Privacy.** No computer name or Windows login in the words shown or sent.
- **Migration 258.** Add-only; both functions SECURITY DEFINER with search_path public, pg_temp; service_role only.
- **No AI.**

## Open (follow-ups, not blocking)

- The build is unsigned, and the update list is unsigned as before. The build was not part of the review.
