# Security review: FinCom Bridge 2.5.39 (FinCom sees Tally's parked entries)

Range: 13c9b8a5a..ed30e70d3

**Self-review by the building session, NOT an independent review.** An independent security review is still to be
done before the build.

## What holds

- **Read only.** FinComParked is an Export Collection; the inline TDL lives inside the request (nothing loaded into
  Tally, no Tally setting changed). No delete, alter or resend anywhere in this release.
- **Owner's approval.** The owner's words of 19-Dec-2026 are recorded in docs/tally-allowlist.md as the approval of this
  ONE request for 2.5.39 and nothing else; the row says "not yet measured".
- **Pinned and gated.** Only the three forms the bridge builds pass checkAllowed; tally.go refuses FinComParked unless that
  exact form is being asked now under the 2 s stop.
- **Privacy.** Of the narration only the FinCom mark (TDSDesk:<id>, letters, digits, . _ -) is kept; the rest is dropped
  before anything is logged, stored or sent. The list's own fields name no computer.
- **Migration 259.** Add-only, one transaction, lock_timeout 10 s, safe twice. Both functions SECURITY DEFINER with
  search_path public, pg_temp, EXECUTE for service_role only. The table: row security, authenticated SELECT of its own
  firm's rows only, anon nothing. Written, NOT applied.
- **Ingest.** parked_list is taken only from a computer that named the company in its own heartbeat, with the book's
  company GUID; rate-limited like the other bridge calls; input validated (day, form 0..2, at most 2,000 rows, each field
  cut to length).
- **No AI.**

## Open

- Independent review of the range.
- The build is not made on this branch (release-check only); unsigned build and update list as before.
