# FinCom Bridge 2.5.31 – notes (branch next-bridge-2531, from 2.5.30)

The version is 2.5.31 (util.go). **No request added**, and no new kind of request (no migration applied; migration 232 written for the owner's OK): Update now sends fewer of the
requests the bridge already sends, and a posting's Import carries one more element (VOUCHERNUMBER) inside the voucher.
The allow-list's table and its hash are 2.5.30's. The same rules as before: no AI in the bridge, a request at most 2 s,
one in flight, postings first, the typing gate (still giving way while someone types), only this user's own Tally,
tally.ini never written. Use made-up names only.

The owner's decision of 16-Dec-2026: "Ok" to (a), (b) and (c) below; then, after FinCom's postings were found parked in
Tally's Import Exceptions on the owner's Tally (154 "Voucher No. is missing", a few "Referenced master is missing"):
"make adjustment in our system to allow any kind of entry" (d).

## (a) Update now reads only the company it was pressed for

- FinCom's page asks FinCom's cloud through tally-ingest's `{kind:"wake", what:"now", client, press}` (src/js/49-tally-cloud.js
  `TCloud.wantUpdate`; every caller of `tally_want_update` goes this way). The cloud asks the same computers
  `tally_want_update` wakes (server/tally-cloud/index.ts `wakeFor`, the rule `cosOf`) and merges the client's company
  into `tally_devices.info.nowFor` (a person's press into `nowPress` too) with migration 232's `tally_now_for_add`
  (written, not applied; without it: `want_update_at` alone, every company read, as before).
- The heartbeat's answer says `updateNow: {companies: [...], press: [...]}` (server/tally-cloud/updatenow.js). A press from an older
  FinCom (the RPC alone), or one still to be told when a new press comes: plain `true`, every company, as before. An
  older bridge reads the object as true: every company, as before. A cloud before this answers 400 and FinCom asks the RPC.
- The bridge (cloud.go, quick2531.go `wakeUpdateFor`) reads only those companies. The local `/keep {now}` reads the
  company FinCom puts in its address (an older FinCom sends it there too).
- A press for one company while another run is held (the nightly, a ledger read) no longer takes over every company:
  the held run is started again after the Update now (keep.go `kwNowQueued`, `runReq.then`).

## (b) A press ends the back-off; the heartbeat says why a run waits

- A person's press ends the "leave Tally alone" back-off of the Tally its company is open in (every Tally when not
  known), once in 5 minutes a company, the count of failures kept (quick2531.go `pressClearBackoff`; see below). The typing gate is never touched: someone typing in Tally is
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

## (d) Any kind of entry: a voucher number when FinCom sends none (reworked after the independent review)

- A voucher the bridge posts (post.go `sendImport`: bills, bank lines, journals, payroll; Create only, the ACTION read
  loosely; never an Alter, Delete or Cancel) with no VOUCHERNUMBER, or an empty one (`<VOUCHERNUMBER/>`), is given the
  next number of its type (vchno2531.go) only when ALL of these hold; otherwise it goes as FinCom sent it, the reason is
  logged and the result carries it (`numberWhy`; added to the words of an entry Tally sets aside):
  - the type's numbering method, as the bridge last read it (FinComVoucherTypes in the masters read, kept in the
    company's `vchtypes.json`; no request added), is **Manual**. Automatic, Automatic (Manual Override) and Multi-user
    Auto: Tally numbers it, nothing said. Not known yet: not numbered;
  - FinCom did not leave numbering to Tally for the company ("Leave voucher numbers to Tally", `co.vchNumbering ===
    "tally"`): FinCom marks each voucher `noNumber` (src/js/24-tally-bridge.js `vchNoMark`, the bridge here and the
    cloud's queue alike; the cloud keeps each voucher whole);
  - this computer keeps the company's copy (its day files) and the copy is not older than its last read (its last day
    book pass within 10 minutes of the last read; with ReadDays off the day book is never read, so nothing is numbered).
    So a second computer posting into the same company, which keeps no copy, never numbers; and Tally's voucher counter
    read right before the request is not above what the copy accounts for (its last completed read's change number,
    readAlter, and this computer's own postings since; never a round still going, never the highest entry in the copy,
    which holds FinCom's own postings; a copy with no completed read's number numbers nothing until its next full read): a change made in Tally meanwhile could hold a number the copy does not know;
  - the number is certain. Only the numbers of the voucher's financial year count (numbering restarts each year): the
    latest number's pattern is kept, its serial the one run of digits that changes between that year's numbers, never a
    year-looking run of the voucher's own year (26-27, 26/27, 2627, 2026, 2027, 26 or 27 beside another run in FY
    2026-27; 1212 or 0505 is a serial, never a year); when only a year-looking run changes, not numbered. "11" -> "12", "PAY/0099" -> "PAY/0100",
    "IX2500637" -> "IX2500638", "A-7/26" -> "A-8/26", "001/26-27" -> "002/26-27". Unsure, not numbered: two runs that
    could be the serial, a letter serial (12A, 12B), no digits, more than 18 digits. "1" only when the copy covers the
    whole year and holds no entry of that type in it; entries of the type with no number: not numbered.
- One more for each voucher of a request; never a number seen for that type in that year (the copy's, the numbers out
  with a request now, the bridge's own numbers kept). The same FinCom entry sent again gets its own number again.
- A number is written down (`vchno-filled.json`, held) before the request goes, so a restart never gives it again. It
  goes back only when Tally made nothing of the request, refused the entry, or the part's read back ran and did not find
  it; otherwise it stays (Tally may have made the entry). (Changed in 2.5.32: with exceptions, a number is never given
  back; only a gap in numbering can result.) Found by the read back: Tally's own number is kept. Tally's
  "already exists" for a number: that number is marked taken. A voucher type altered by a posting: its numbering method
  is forgotten until the masters are read again. The record unreadable or not written: nothing is numbered.
- The copy's day files are read once while they do not change (cached by size and time).
- Where it goes: payroll right after PARTYLEDGERNAME (Tally's own export, payroll244 PR-NOV); any other voucher right
  after VOUCHERTYPENAME (FinCom's own builder); an empty one in its own place. The payroll shape (payrollimport.go, and
  the app's validatePayrollXml) takes an optional VOUCHERNUMBER there: plain text, escaped, 1 to 50 letters, no line
  break; anywhere else refused.
- One log line per number given or not given; the post result carries it (`vchNumber`, `numberGiven` when kept).
- Tally's reply to an import that Tally set aside carries only the count (EXCEPTIONS, no LINEERROR): the bridge cannot
  tell "Voucher No. is missing" from "Referenced master is missing". An entry still not confirmed after the part's read
  back, in such a request, is marked `parked: true` and its words say Tally keeps it in its Import Exceptions list. A
  parked entry is NOT in the books: the settle and retire rules are unchanged.

## The review's other changes

- (a) The press merges only `nowFor` (and `nowPress`) into the computer's record, in one UPDATE with the row locked:
  **migration 232 (`tally_now_for_add`), written, NOT applied** (add-only, idempotent, lock_timeout, SECURITY DEFINER,
  search_path public, pg_temp, service role only). Without it tally-ingest sets `want_update_at` alone and the bridge
  reads every company, as before 2.5.31; the press never writes the record whole. Two presses keep both companies. A
  heartbeat that read the record before the press and writes it after can still drop `nowFor`: that press is then
  answered as plain true (every company), never as the wrong company.
- (b) Only a person's press ends the back-off (`press` from the Update now button, Refresh books, Books' Update from
  Tally, payroll's press through tallyUpdateNow; never FinCom's own read before a posting, the 45-second fallback or
  Send ledgers), at most once every 5 minutes a company (`PressClearMin`), and the count of failures is kept.
- (c) The 7-day window: an entry deleted, or moved to another date, more than 7 days back is put right by the nightly
  or daily whole-year read, not by Update now. TDSDeskKeepList (undated, above the last read's change number) is timed
  on the biggest test company on the test sheet (item 2).

## Not changed

No migration applied (232 is for the owner's OK; without it everything works, Update now reading every company). No request added; the allow-list's table and hash as 2.5.30's. Every other request shape as 2.5.30's.
