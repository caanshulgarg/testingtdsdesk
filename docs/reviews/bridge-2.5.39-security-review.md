# Security review: FinCom Bridge 2.5.39 (FinCom sees Tally's parked entries)

Range: 13c9b8a5a..0c34cfc4b

## Independent review (of 13c9b8a5a to 9bff1eda0)

Part of the one independent review of 13c9b8a5a to 9bff1eda0 (see bridge-2.5.39-code-review.md). Verdict: **no
blockers**; the four items there fixed in 81aee07d9 (Tally's work bounded: two stops in a row rest 7 days, plain ErrorVouchers
dropped; the bridge's read_at; the delivering computer's cache entry only; unmarked entries a count only). The fixes
after 9bff1eda0, the beat fixture's table hash and the merge of origin/staging-next 40e816160 (2.5.38 released; no code)
in 0c34cfc4b were checked by the build session, not by the independent reviewer.

## What holds

- **Read only.** FinComParked is an Export Collection; the inline TDL lives inside the request (nothing loaded into
  Tally, no Tally setting changed). No delete, alter or resend anywhere in this release.
- **Bounded on Tally.** Forms 0 and 1 only (the import activity's error vouchers); each stopped at 2 s; two stops in a
  row rest the company 7 days; once a company a day at most.
- **Owner's approval.** The owner's words of 19-Dec-2026 are recorded in docs/tally-allowlist.md as the approval of this
  ONE request for 2.5.39 and nothing else; the row says "not yet measured".
- **Pinned and gated.** Only the forms the bridge builds pass checkAllowed; tally.go refuses FinComParked unless that
  exact form is being asked now under the 2 s stop.
- **Privacy.** Of the narration only the FinCom mark is kept; an entry without one (a person's own) is a count only,
  nothing of it sent or stored. The list's own fields name no computer.
- **Migration 259.** Add-only, one transaction, lock_timeout 10 s, safe twice. Both functions SECURITY DEFINER with
  search_path public, pg_temp, EXECUTE for service_role only. The table: row security, authenticated SELECT of its own
  firm's rows only, anon nothing. Written, NOT applied (md5 346319e4138e159961fe4c6f1bdfa76d).
- **Ingest.** parked_list only from a computer that named the company in its own heartbeat, with the book's company
  GUID; rate-limited; input validated (day, form 0..1, at most 2,000 rows, read_at clamped, each field cut to length).
- **No AI.**

## Open

- The build is not made on this branch (release-check only); unsigned build and update list as before.
