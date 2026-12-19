# Security review: FinCom Bridge 2.5.37 (masters read automatically, bounded and precise)

Range: b15d75240..232f27a55

Reviewed: 19-Dec-2026, read only, as part of the one independent review of 52b79dd69 and the targeted re-check of
bb7b93536 (see bridge-2.5.37-code-review.md). This note records what the reviewers reported to the coordinating session.
Verdict after the re-check: **no blocking findings open**.

## What holds

- **Read only.** Nothing is written to Tally. tally.ini is not written. No Tally setting is changed.
- **No new request.** FinComCompany, FinComGroups, FinComLedgers and FinComLedgerIds are already on the allow-list. The
  follow-up re-read uses FinComLedgers over a narrower MasterID range. Every request stays under the 2 s stop, one is
  in flight at a time, postings go first, and the typing gate holds.
- **Privacy (B1, fixed).** No text the bridge sends names the computer. The reason of an empty answer carries only the
  tags of Tally's answer, never its values.
- **Migration 255.** Add-only. tally_ledger_progress_note is SECURITY DEFINER with search_path public, pg_temp, and
  service_role only. It was applied on staging by the coordinating session after the owner's approval; the md5 of
  prosrc matches the file.
- **No AI.**

## Open (follow-ups, not blocking)

- The re-check's three points (see the code review). None of them exposes data.
- The build is unsigned, and the update list is unsigned as before. The build was not part of the review.
