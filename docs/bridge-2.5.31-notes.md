# FinCom Bridge 2.5.31 – notes (branch next-bridge-2531, from 2.5.30)

The version is 2.5.31 (util.go). **No request added**, and no new kind of request: Update now sends fewer of the
requests the bridge already sends, and a posting's Import carries one more element (VOUCHERNUMBER) inside the voucher.
The allow-list's table and its hash are 2.5.30's. The same rules as before: no AI in the bridge, a request at most 2 s,
one in flight, postings first, the typing gate (still giving way while someone types), only this user's own Tally,
tally.ini never written. Use made-up names only.

The owner's decision of 16-Dec-2026: "Ok" to (a), (b) and (c) below; then, after FinCom's postings were found parked in
Tally's Import Exceptions on the owner's Tally (154 "Voucher No. is missing", a few "Referenced master is missing"):
"make adjustment in our system to allow any kind of entry" (d).

## (a) Update now reads only the company it was pressed for

- FinCom's page asks FinCom's cloud through tally-ingest's `{kind:"wake", what:"now", client}` (src/js/49-tally-cloud.js
  `TCloud.wantUpdate`; every caller of `tally_want_update` goes this way). The cloud asks the same computers
  `tally_want_update` wakes (server/tally-cloud/index.ts `wakeFor`, the rule `cosOf`) and, in the same write, keeps the
  client's company in `tally_devices.info.nowFor` (no new table, column or migration).
- The heartbeat's answer says `updateNow: {companies: [...]}` (server/tally-cloud/updatenow.js). A press from an older
  FinCom (the RPC alone), or one still to be told when a new press comes: plain `true`, every company, as before. An
  older bridge reads the object as true: every company, as before. A cloud before this answers 400 and FinCom asks the RPC.
- The bridge (cloud.go, quick2531.go `wakeUpdateFor`) reads only those companies. The local `/keep {now}` reads the
  company FinCom puts in its address (an older FinCom sends it there too).
- A press for one company while another run is held (the nightly, a ledger read) no longer takes over every company:
  the held run is started again after the Update now (keep.go `kwNowQueued`, `runReq.then`).

## (b) A press ends the back-off; the heartbeat says why a run waits

- A press clears the "leave Tally alone" back-off of the Tally its company is open in (every Tally when not known) and
  its count of failures (quick2531.go `pressClearBackoff`). The typing gate is never touched: someone typing in Tally is
  still given way to. The bridge's own small check of a Tally still busy on an earlier request still holds a request back.
- A run sleeping out a back-off wakes at the press (`sleepBackoff`); after a run, the upload of what was read looks for
  a queued press at each pass and lets it start at once (`keepUploadAfter`).
- The beat's `keepWait` gains two reasons: `backoff` (with `until`, an ISO time; also said when no run is going) and
  `upload`. The words say a press of Update now tries again at once. FinCom keeps them (index.ts `KEEP_WAITS`, `until`)
  and the Tally page shows the words beside Update now as before.

## (c) Update now's day-book pass: changed and recent days only

- A pressed Update now reads the days changed since the last read and the last 7 days (quick2531.go `quickPlan`). The
  days changed come from ONE TDSDeskKeepList above the change number the last read saw (`readAlter`, kept in keep.json),
  undated, exactly as `keepListAboveRequest` builds it, under the 2 s stop. Nothing changed: no list at all.
- 7 days: a week covers entries keyed a few days late, a weekend, and an entry deleted in that week (Tally's change list
  cannot show a deletion); 7 days fit one Day Book slice (two when a month ends among them). `KeepQuickDays` sets it.
- The whole year instead when: no whole-year read noted with its change number yet (the first press after installing),
  the whole year was last read more than 7 days ago (`KeepQuickFullDays`), Tally's change number went back, more than
  500 changes since (`KeepQuickMaxSpan`), or the change list did not come or was cut short.
- The nightly and daily catch-ups, an Update now nobody pressed (a first read, the masters read again) and one asked
  before the bridge restarted still read the whole year; a nightly merged with a press makes it a whole-year read.
- A quick pass is never "the whole year read" (`roundAt` unchanged), never a read-fault check, and its read guard goes
  without a count (the cloud keeps the year's).

## (d) Any kind of entry: a voucher number when FinCom sends none

- Every voucher the bridge posts (post.go `sendImport`: bills, bank lines, journals, payroll; Create only, never an
  Alter or Delete) with no VOUCHERNUMBER goes with the next number of its type in that company (vchno2531.go): worked
  out from the bridge's own copy of the company's entries (its day files) and the numbers it gave before
  (vchno-filled.json), nothing asked of Tally. The latest number's pattern is kept ("11" -> "12", "PAY/0099" ->
  "PAY/0100", "IX2500637" -> "IX2500638", "A-8/26" -> "A-9/26": the run of digits that changes is the serial); "1" for
  a type with no number seen; one more for each voucher of a request; never a number already seen for that type.
- A number FinCom sent is kept as it is. FinCom's own XML is not changed (the record keys are the entries' FinCom ids).
- Where it goes: payroll right after PARTYLEDGERNAME (Tally's own export, payroll244 PR-NOV); any other voucher right
  after VOUCHERTYPENAME (FinCom's own builder). The payroll shape (payrollimport.go, and the app's validatePayrollXml)
  takes an optional VOUCHERNUMBER there: plain text, escaped, 1 to 50 letters, no line break; anywhere else refused.
- One log line per number given; the post result carries it (`vchNumber`, `numberGiven`).
- Tally's reply to an import that Tally set aside carries only the count (EXCEPTIONS, no LINEERROR): the bridge cannot
  tell "Voucher No. is missing" from "Referenced master is missing". Such a result is marked `parked: true` and its
  words say Tally keeps it in its Import Exceptions list. A parked entry is NOT in the books: the settle and retire
  rules are unchanged.

## Not changed

No migration. No request added; the allow-list's table and hash as 2.5.30's. Every other request shape as 2.5.30's.
