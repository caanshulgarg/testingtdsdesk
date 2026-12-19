# Code review: FinCom Bridge 2.5.36 (expense allocation lines; stock positions behind a switch, off)

Range: 9304928ce..33698468e

Reviewed: 19-Dec-2026, one independent review of next-bridge-expalloc at 33698468e against origin/staging-next
(9304928ce, 2.5.35). This note records the review's findings as the reviewer reported them to the coordinating session.
Verdict: **no blocking findings**.

## What 2.5.36 does

- The entry request (FinComVoucherObject) names ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.LEDGERNAME, .AMOUNT and
  .ISDEEMEDPOSITIVE at the end of its FETCHLIST (shape ce0e72f74e72 to d9c4ab5f0a83). The strip (fastvch.go
  fastExpLines) writes an item invoice's expense allocations as ledger lines (per ledger and item GST rate, the total,
  with the item's IGST rate), only when the entry then totals zero (or already did: nothing written); otherwise it stays
  held as in 2.5.35. An entry without allocations strips byte for byte as before. On for everyone: the request's answer
  is unchanged (Tally sends the whole voucher).
- One request added, FinComStockPositions (stockpos2536.go): each stock item's closing quantity and value at a day, in
  slices of 500 MasterIDs, at most once a day per company and on Update now, idle only, ReadDays on, postings first, one
  in flight, each slice stopped at 2 s. Switched OFF: nothing is built or sent unless the heartbeat answer says
  stockPos: true for the computer (tally_stock_positions_on, migration 254, empty). The rows go to tally-ingest
  ({kind:"stock_positions"}) into tally_stock_positions (migration 254).
- BridgeVersion 2.5.36; the notes, the test sheet, the allow-list lines and table, the release log row.

## Checked

- **Requests.** One shape changed (FinComVoucherObject, three FETCH fields), one added (FinComStockPositions, not yet
  measured, switched off); FinComVoucherBatch's and FinComVoucherByNumber's FETCH unchanged; the earlier versions' tests
  read 2.5.35's table and entry request.
- **The 2-second rule, one request in flight, postings first, the typing gate, own Tally only, nothing written to
  Tally, no tally.ini written, no AI.** Held.
- **Switch off.** TestStockPos2536SwitchOffNothingBuiltOrSent: no request built, the gate refuses, the daily read and
  Update now ask nothing.

## Follow-ups (minor, not blocking)

1. `keep.go:1571`: the stock read's "asked" flag is `r.kind == "now"`, and "now" also covers automatic runs, so the
   once-a-day limit can be skipped (more reads than once a day while the switch is on).
2. A partial day can be left in tally_stock_positions after a later part fails (part 0 replaced the day's rows; a
   failed later part leaves the day short until the next read).
3. When companyAlterM is 0 (not known), a single open slice reads every item; on a large company it stops at 2 s and
   fails every day.
4. The beat's stockPosOnFor query (index.ts) has no timeout of its own.

These are follow-ups decided by the coordinating session under the owner's standing approval (its decisions, not the
owner's words). Items 1 and 3 matter only once the switch is on for a computer; it is off for every computer.

## Not reviewed independently

The build itself (bridge-go/build.sh) and the docs-only commit after 33698468e (this note, the security note, the
release log row).
