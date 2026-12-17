# FinCom Bridge 2.5.34

The owner's standing approval of necessary bridge changes. The aim: an entry FinCom posts to a voucher type Tally numbers
by hand always carries a safe voucher number, or the result says plainly why not.

## What happened

Staging, client Leads Nextech, November 2026 payroll, part 4 (job a7c4061e, sent by bridge 2.5.33): the payroll voucher
went to Tally with no VOUCHERNUMBER. Tally set it aside in its Import Exceptions ("Voucher No. is missing"; the reply
"created 0 of 1, exceptions 1", no line error). The result said nothing: no number given, no vchNumber, no numberWhy.
2.5.31 gave a number only to a voucher type read (FinComVoucherTypes, kept in vchtypes.json) as exactly "Manual"; any
other word, "Automatic (Manual Override)" among them, or a type read before its numbering was changed in Tally, was
passed over without a word. Tally's earlier Payroll vouchers that year were numbered 1 to 11 by hand; the owner then
accepted part 4 in Tally by typing 132313.

## What changes (vchno2534.go)

1. The method rule. A number is given for Manual, whatever the letter case. None for Automatic, Automatic (Manual
   Override) and Multi-user Auto (Tally numbers it: a number FinCom gave such a type could meet Tally's own counter, the
   review of 3287e9cbf) and None (Tally keeps no number). Anything else, or a type not read
   yet: not known. A type not known is read again once, before the request goes: the FinComVoucherTypes already on the
   allow-list, exactly as built (that type alone by its MasterID when this computer knows it, else the 2,000-MasterID
   requests up to the company's highest master, at most 4), in the posting's own turn (postings first), one request in
   flight, each stopped at 2 s, none while someone works in Tally (the typing gate). Still not known: numberWhy says so
   ("Tally did not list a voucher type of that name ...", "Tally gives its numbering as "..." which FinCom does not know",
   or "not known on this computer yet ... the next Update now"), never silent. The same type is not asked again for 10
   minutes; a read that did not finish (the 2 s stop, someone typing) is not remembered, so the next posting asks again. A
   type Tally lists with no numbering method is said so. A computer that keeps no copy of the company's entries (no
   number could be given anyway) does not ask.
2. The method seen goes with every result that wanted a number (numberMethod: the word Tally gave, or "not known"), and
   numberWhy now goes to FinCom with the result too (cloud.go; tally-ingest keeps numberMethod, cut to 60, only when
   sent, as it keeps numberWhy).
3. Tally set aside an entry sent with no number (exceptions, no line error, the entry not made, FinCom did not leave
   numbering to Tally): that type's numbering is forgotten (its MasterID kept) and read again at once, in the posting's
   turn, under the same rules. The result keeps the method the bridge used (numberMethod), and numberWhy says what Tally
   gives now: by hand ("read again just now it is Manual, so posting it again gives it a number"); not listed or a word
   FinCom does not know (said); the read not finished (said, read again at the next Update now). Read again and Tally
   numbers it itself: no numberWhy (a number is not what it lacked), the method said.
4. The number itself: 2.5.31's rule stays (the next serial after the latest number of that type in the financial year
   from this computer's live copy, only when Tally's counter is not ahead of the copy; never a number seen or given; the
   same FinCom entry keeps its number; held after exceptions). Added: when the year's numbers jump, the highest more than
   1,000 above the next one down (1 to 11, then 132313), FinCom does not count on from the outlier, nor guess: no number,
   and numberWhy asks the owner: "Tally numbers Payroll by hand; FinCom could not work out the next number: Tally's
   Payroll numbers this year go 1–11 and then 132313; FinCom does not guess the next number:
   set the next number in Tally. FinCom did not send it to Tally, so Tally holds no copy of it." A jump of 1,000 or less is counted on as before.
5. Not sent when no read of Tally helps (the review of 3287e9cbf). A type Tally numbers by hand (Manual) whose number
   cannot be worked out for a reason no read of Tally's books settles (the outlier; 2.5.31's unsure patterns; a copy that
   does not cover the year; the number not placed or not kept on this computer) is NOT sent: Tally would only set a copy
   aside, and a later send a second copy. Its result: ok false, notSent, numberWhy and numberMethod, "FinCom did not send
   it to Tally, so Tally holds no copy of it"; it is off this computer's record; the rest of the part goes. Reasons a
   read settles (the copy behind Tally, not read yet: the words payrollPost.js SOLVABLE reads) and a method not known
   still go as before. Migration 237 (written, NOT run) and the bank page (src/js/96-bank-sent-heal.js, a lazy file, not
   in legacy.js) send a set-aside entry again only for those settling words (or a bridge older than 2.5.31), as the
   payroll page already did.

## What the owner sees

The part is not sent (nothing in Tally's Import Exceptions). Its result keeps notSent (tally-ingest now keeps it, only when
true) with numberWhy, and the payroll page (payrollPost.js) frees its id and says: "Part 4 of 4: not posted. Not sent to
Tally: Tally numbers Payroll by hand; FinCom could not work out the next number: Tally's Payroll numbers this year go 1–11
and then 132313; FinCom does not guess the next number. Set the next number in Tally, then Approve again." (never the
retire or day-read route). The words avoid the ones the pages take as settled by a books read, so nothing sends it again
by itself; once the owner has numbered the next Payroll entry in Tally (so the series is one again), Approve again gives
the number. In a posting job the held entry leaves the queue at once (said once, even while Tally is not reached) and
leaves the job's in-flight ids on the disk before the request goes. A part set aside for a
stale method carries "not known on this computer yet", which the page settles by a books read and one fresh send, now
with a number. No page code changed.

## Rules kept

No request added, no request kind new: more of the FinComVoucherTypes already on the allow-list, only while posting; the
table and its hash as 2.5.33's. Each request stopped at 2 s, one request in flight, postings first, the typing gate kept.
Only this computer's own Tally; never tally.ini. No AI. Migration 237 written, NOT run (server/tally-cloud/migration-237-parked-resend-solvable.sql, tests/run_migration237.py). Tests written first: r2534_test.go (Manual,
Automatic (Manual Override), Automatic, Multi-user Auto, None; not known read again then said; the outlier; set aside
then read again and the next posting numbered; numberWhy and numberMethod sent), tests/run_post_ok_ingest.py section 8c.
