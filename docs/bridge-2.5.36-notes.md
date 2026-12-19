# FinCom Bridge 2.5.36

Two changes, each by the owner's decision of 19-Dec-2026: an item invoice whose lines Tally keeps under its items'
expense allocations is read (it was held), and each stock item's closing quantity and value are read once a day.

## 1. Expense allocation lines (the owner: "Approved, read expense allocation lines too")

What happened: an item invoice whose ledger lines Tally keeps under an item's expense allocations
(ALLINVENTORYENTRIES.LIST > EXPENSEALLOCATIONS.LIST: freight, packing and the like apportioned to the items) was held
whole by the entry request's strip (fastvch.go fastStrip: a ledger name at a place the strip does not keep), with the
words "Tally keeps this entry with its lines in ALLINVENTORYENTRIES.EXPENSEALLOCATIONS, which FinCom's entry request
does not read; FinCom brings that day from Tally by itself to settle it".

What changes (fastvch.go liveKeepExp2536, fastExpLines):

1. FinComVoucherObject's FETCHLIST names three more fields at its end: ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.LEDGERNAME,
   .AMOUNT and .ISDEEMEDPOSITIVE. The one request change (194 bytes more: 3,433 to 3,627; shape ce0e72f74e72 to
   d9c4ab5f0a83). Tally sends the whole voucher whatever the FETCHLIST names, so the answer is the same bytes and the
   time Tally takes is not changed by it; not timed again on real Tally (its worst case stays 2.5.35's).
2. The strip reads the allocations as the entry's ledger lines: per ledger and the item's GST rate, the allocations'
   total as one ALLLEDGERENTRIES line (with the item's IGST rate, so FinCom's GST check counts it as Tally does). Only
   when the entry is whole with them: its lines already total zero (the allocations repeat lines the entry has: nothing
   written), or total zero with them added. Otherwise (an amount that cannot be read, lines that total zero neither way)
   the entry is held exactly as in 2.5.35.
3. Nothing of the allocations is kept under the items. An entry without allocations strips byte for byte as in 2.5.35.
   FinComVoucherBatch's and FinComVoucherByNumber's FETCH are unchanged.

The strip of a 500-item invoice: 1.85 ms (2.5.35) and 2.04 ms (2.5.36) with no allocations, 2.39 ms with one allocation
an item (2.5.35 held it), far under the 2 s stop. FinCom's reader (server/tally-cloud/parse.js) is unchanged: it reads
the kept entry's lines whole, totalling zero, the GST worked out on the items and the expense lines matching the GST
lines (tests/run_parse_expalloc.mjs).

## 2. Stock positions (the owner: "Approved, read stock positions too")

One new request, FinComStockPositions (stockpos2536.go): Tally's StockItem collection, GUID, MASTERID, NAME, BASEUNITS,
CLOSINGBALANCE and CLOSINGVALUE at a day D (SVFROMDATE the first day of D's financial year, SVTODATE D), in slices of 500
MasterIDs up to the company's highest master AlterID and one last open slice. Figures Tally works out: the narrow
exception is this request as built only. Per item, all godowns together: no request that gives a godown's closing is
proven on real Tally.

When: at most once a day per company in the daily idle catch-up (after the company's other reads and the tie-out), and
on Update now; only once Tally was left alone a minute, never while a posting goes or someone types in Tally, one
request in flight, each slice stopped at 2 s. A slice stopped at 2 s (or Tally's window held 2 s) ends that company's
read for the day with nothing sent. The rows go to FinCom's cloud in parts of 2,000 ({kind:"stock_positions"}),
kept in tally_stock_positions (migration 254, NOT run).

Why not tally_stock_reads (migration 134): it keeps one pair of figures per book and period (the Stock-in-Hand group,
on a person's click of "Bring stock from Tally"); it has no rows on staging because nobody has clicked it.

Switched OFF by default: allowed but switched off until timed on ZZ BIG TEST. Nothing of it is built or sent unless the
heartbeat answer says stockPos: true for this computer, which tally-ingest says only while that computer has a row in
tally_stock_positions_on (migration 254; service_role only; empty for every computer). The expense allocation lines (part
1) are not behind it. NOT yet measured on real Tally: its row says so until it is timed on ZZ BIG TEST (the test sheet,
item 3).

## Rules kept

Each request under the 2 s stop; one request in flight; postings first; the typing gate; only this Windows user's own
Tally; nothing written to Tally and no tally.ini written; No AI. No Windows build made.

## Server

tally-ingest: the new kind stock_positions (stockpos.js; index.ts), after migration 254. parse.js unchanged. Deploy:
migration 254, then tally-ingest, then the bridge.

## Tests

expalloc2536_test.go, stockpos2536_test.go, tests/run_parse_expalloc.mjs, server/tally-cloud/stockpos_test.mjs,
tests/run_migration254.py; the earlier versions' tests read 2.5.35's table and entry request (expalloc2536_test.go
allowListRows2535, voucherObject2535).
