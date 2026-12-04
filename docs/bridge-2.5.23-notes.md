# FinCom Bridge 2.5.23 – notes (branch next-fix-post-readback, from 2.5.22)

The version is 2.5.23 (util.go). **No new request to Tally, and no request sent more often than once per post**: the
allow-list holds the same requests as 2.5.22, and its table and hash are unchanged (86bfeef4...; the stock row keeps
"unchanged in 2.5.21"); only the decision and dated lines name 2.5.23, by the owner's standing decision of 2026-10-06.
The same rules as before: no AI in the bridge, a request at most 2 s, one in flight, postings first, the typing gate,
only this user's own Tally, tally.ini never written. Use a test company with made-up entries only.

## What changes

The owner's approval of 03-Dec-2026, in their words "fix bridge hold". An entry posted to Tally comes back to FinCom by
a read of its day (the posting's read back, migrations 182 / 201). When the bridge had stopped that day at 2 s, it held
the day for 24 hours on the computer (daystop2516.go, `pull.retry`, kept across restarts) and refused every hand-out of
it as `dayRetry`, without asking Tally. FinCom's own hold is shorter (1 hour, then 3 hours, then 24 hours: migration
222), so the posted entry did not come back until the bridge's 24 hours were over, and each refusal counted one more
slow try in FinCom.

Now FinCom marks the hand-out of a posted day (migration 227; an older cloud sends no mark, and an older bridge ignores
the key):

```
{ "company": "...", "company_guid": "...", "day": "20261203", "fetch": true, "kind": "check", "check": true,
  "posted": "2026-12-03T09:41:07.123456Z" }
```

`"posted":` is the post's own time (FinCom's tally_light_days.queued_at, UTC). posted2523.go:

1. A day so marked is read **once** despite the bridge's own 24-hour hold, and despite the company's hour brake (3 days
   stopped within an hour). Once per mark: the mark is spent when the day's first request goes (not when it is listed),
   and kept in period-upload.json ("posted") across restarts, for a week. The same mark again, or a hand-out with no
   mark, is refused as before (`dayRetry`). A new post brings a new mark, and one more read.
2. The read is the existing day read: FinComDayHeads for the day, then the entries FinCom lacks (FinComVoucherObject /
   FinComVoucherBatch), each under its 2 s stop. A day once slow goes in the heavy tier as before (Tally left alone a
   minute). Postings first, one request in flight, Pause, the typing gate, Tally busy or not answering, the shared retry
   wait: every condition of the older-entries loop holds it as before.
3. A 2 s stop of that read holds the day 24 hours afresh (as any stop); a read whole drops the hold (as before).
4. Kept when FinCom's next list leaves it out (the independent review's F1). FinCom names a posted day **once**, and it
   counts the computer idle after about 5 s of quiet, while the bridge reads a held day only after a minute of quiet
   (and also waits after a save in Tally). So if the person touched Tally a few seconds before that one hand-out, the
   bridge waited ("someone is working in Tally"), FinCom's next beat no longer named the day, and the bridge let it go
   before it began: the posted entry came back only when FinCom's hold was over. Now a posted day not begun, its mark not
   spent, is **kept for up to 10 minutes** from when FinCom first listed it when a later non-empty list leaves it out, and
   read once Tally is left alone, under every gate above. It is dropped on an empty list (paused in FinCom, the period
   done, the computer's reading switched off), on Pause from the tray, when the company's GUID or the link to FinCom
   changes, when FinCom stopped the company, once its mark is spent, and after the 10 minutes. It is kept in memory only:
   after a restart it is gone and the day comes back when FinCom lists it again (as in 2.5.22). A day handed without a
   mark is let go as before.
5. At most one pass of a day's hold per 10 minutes (the review's F5): a new mark within 10 minutes of the last mark
   spent for that day is refused (`dayRetry`) as an unmarked hand-out, so a cloud sending a new mark at every beat could
   never make the bridge ask Tally at every beat.
6. Why the brake gives way: the posting a moment ago showed Tally answering for the company, the cost is one read
   bounded by the 2 s stop, and a Tally that does not answer at all is still held by the conditions that are about that
   (retryWait, tallyBusy, notAnswering, the holds after Tally opens).

It cannot loop: one read per mark; FinCom hands a posted day once per post (it stamps handed_at) and counts no try for
the posted one-off's refusal or stop (migration 227), so a refused or stopped posted read never pushes the day's next
try later than it already was.

## The cloud (migration 227 and tally-ingest)

- tally_gap_front: the item of **every** 'post' light day it hands carries `posted` (the one-off, and an ordinary
  hand-out of a posted day); a posted day held back by FinCom (its check day's next_at ahead) is handed once when the
  post came after the day's last hand-out (227's first part). When it hands a posted day while the day is held (222's
  next_at or 197's retry_at ahead) it records the hand-out in `tally_check_days.posted_try_at` (the one nullable column
  227 adds; the review's F2), equal to asked_at until the day's next hand-out.
- tally_autoday_pickup and tally_period_day_stop: a refusal (`dayRetry`, `slow`, `stopped`, `over2s`, `window`) or a
  2 s stop of that posted one-off (posted_try_at = asked_at) counts no try: tries, next_at, 197's fails and retry_at
  stay as they were. Any other hand-out counts as before (an ordinary hand-out of a posted day included); a second post
  between the one-off and the refusal does not change that it was the one-off's.
- tally-ingest (the review's F3, F4; tellday.js gapItemTake): passes `posted` only to a bridge of 2.5.23 or later, and
  only for that bridge lets a posted item through 197's hold (an ordinary hand-out of a posted day can come while 197
  holds the day: the owner's intent is that it is read once; its stop then counts no try, posted_try_at, but see
  Known limits). An older
  bridge gets the item exactly as before 227: no mark, and 197's hold leaves it out (asked_at put back by
  tally_period_unstamp), so it is never charged a try for a day it would refuse. A day already in the answer from an
  earlier source without the mark gets the mark (tally_gap_front stamped its one-off already).

## Known limits (the second independent review)

None of these asks Tally for anything more; the bridge's own 24-hour hold protects Tally in each.

- **A posted read of a day held only by 197's hold may count one stop.** In the same beat, after tally_gap_front hands
  the marked day, tally-ingest goes on to the check's days (tally_days_claim / tally_check_next_open, a transaction of
  its own). That day is not held by 222 (no next_at ahead), so the call may list it again and stamp asked_at afresh;
  posted_try_at then no longer equals asked_at, and a 2 s stop of the posted read is counted as any stop (197's
  retry_at and the check day's next_at set afresh; 197's fails as they were while its hold still runs). tally-ingest
  drops the repeat from its answer and no longer unstamps that day in the beat (tellday.js laterTake, gapItemTake), but
  no call takes days to leave out, and 227 replaces no more functions. One stop per post at most
  (tests/run_migration227.py, "P4 limit").
- While posted_try_at = asked_at stands, a 2 s stop of a "Bring books from Tally" **period** hand-out of the same day
  counts no 197 fail either (tally_period_day_stop cannot tell the two apart), until the day's next check hand-out.
- Under a hold of 197 only, tally_gap_front may hand the posted day again (every 30 minutes, the same mark) after the
  bridge has spent that mark: the bridge refuses it (`dayRetry`) without asking Tally, and the refusal counts no try.
  Noise only: FinCom cannot know that the mark is spent.
- Bridge (the second review's finding 2, fixed): a posted day the bridge is **not** holding is kept while the person
  types whenever its mark is not spent; the 10-minute gap applies only where a hold or the brake is being passed.

## On staging (04-Dec-2026)

The owner's approvals of 04-Dec-2026 ("Do it all": apply cloud fix, release Bridge 2.5.23).

- **Migration 227** run on staging 04-Dec-2026 about 01:52 UTC. File md5 `0657c5749a0ed7e6502e37eca23fd819`, checked on the
  text stored in `fincom_migration_text` (file `227-0657c574`) before running. Before: `tally_gap_front(p_book, p_max, p_idle)`
  5c1e687c..., `tally_autoday_pickup` 93ce06d5..., `tally_period_day_stop` ba525d40... (the guard's own), no `posted_try_at`.
  Read back after: 3fd525b6dc19ff0b116d490cb073a564, 36fccaf347f8df711c36707d46b8d71a, 9f6e138e9a3caa1cad4dc97b1b6f96a5; each
  SECURITY DEFINER, search_path public, pg_temp, execute for service_role only; `tally_check_days.posted_try_at`
  timestamptz, nullable.
- **tally-ingest version 109** (verify_jwt off), 04-Dec-2026 about 01:57 UTC: the files of `server/tally-cloud` and
  `server/_shared` at 15f80485b uploaded as they are (entry `tally-cloud/index.ts`). The repository is private since
  04-Dec-2026, so the earlier one-line import from raw.githubusercontent.com no longer works. A call without a key
  answered its own 401. Rollback: version 108 (pinned to db522fbe4).
- Not seen with a live bridge at the time: no bridge had been heard since 00:13 UTC.
- The independent review of 2.5.23 (docs/reviews/bridge-2.5.23-code-review.md, C1): a fresh posted mark passes the
  company's hour brake for its day (at most one pass of a day's hold per 10 minutes). Told to the owner at release; a cap
  per company is proposed for 2.5.24.

## Order

Cloud first (227, then tally-ingest), then this bridge. With the cloud before the bridge, an older bridge refuses the
posted one-off (`dayRetry`) and nothing is counted: the day comes back when the bridge's hold is over, as before.

## Test sheet

docs/bridge-2.5.23-test-sheet.txt.
