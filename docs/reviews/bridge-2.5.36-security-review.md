# Security review: FinCom Bridge 2.5.36 (expense allocation lines; stock positions behind a switch, off)

Range: 9304928ce..33698468e

Reviewed: 19-Dec-2026, read only, as part of the one independent review of next-bridge-expalloc at 33698468e against
origin/staging-next (see bridge-2.5.36-code-review.md). This note records what the reviewer reported to the coordinating
session. Verdict: **no blocking findings**.

## What holds

- **Read only.** Neither change writes to Tally; tally.ini is not written.
- **Only approved fields leave the computer.** The three EXPENSEALLOCATIONS fields are read only to write ledger lines
  (ledger name, amount, the item's own GST rate); nothing else of the allocation is kept, logged or sent.
- **The new request is narrow and off.** FinComStockPositions is pinned to its one builder; the gate passes only the
  slice being asked, as built, under the 2 s stop, and only while the cloud's switch is on. The switch is per computer,
  in tally_stock_positions_on (migration 254): service_role only, row security on, no policy for anyone signed in;
  empty on staging (verified by the coordinating session after applying 254).
- **The cloud side.** stock_positions is taken only from a computer that named the company in its own heartbeat, with
  the book's GUID (as "stock"); each part is bounded (2,000 rows, a real day, names cut to their columns);
  tally_stock_positions_put is service_role only; tally_stock_positions is readable by the firm's members only.
- **No AI.**

## Open (follow-ups, not blocking; see the code review)

- The beat's stockPosOnFor query has no timeout of its own.
- A partial day can be left in tally_stock_positions after a later part fails.
- The build (unsigned; the update list unsigned, as before) was not part of the review.
