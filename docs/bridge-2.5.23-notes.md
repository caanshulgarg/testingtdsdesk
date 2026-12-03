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
4. Why the brake gives way: the posting a moment ago showed Tally answering for the company, the cost is one read
   bounded by the 2 s stop, and a Tally that does not answer at all is still held by the conditions that are about that
   (retryWait, tallyBusy, notAnswering, the holds after Tally opens).

It cannot loop: one read per mark; FinCom hands a posted day once per post (it stamps handed_at) and counts no try for
the posted one-off's refusal or stop (migration 227), so a refused or stopped posted read never pushes the day's next
try later than it already was.

## The cloud (migration 227 and tally-ingest)

- tally_gap_front: the item of a 'post' light day carries `posted`; a posted day held back by FinCom (its check day's
  next_at ahead) is handed once when the post came after the day's last hand-out (227's first part).
- tally_autoday_pickup and tally_period_day_stop: a refusal (`dayRetry`, `slow`, `stopped`, `over2s`, `window`) or a
  2 s stop of that posted one-off (the day's last hand-out was the posted light day while its check day was held back)
  counts no try: tries, next_at, 197's fails and retry_at stay as they were. Any other hand-out counts as before.
- tally-ingest passes `posted` through, and never drops a posted item for 197's hold (the function never hands one
  under it).

## Order

Cloud first (227, then tally-ingest), then this bridge. With the cloud before the bridge, an older bridge refuses the
posted one-off (`dayRetry`) and nothing is counted: the day comes back when the bridge's hold is over, as before.

## Test sheet

docs/bridge-2.5.23-test-sheet.txt.
