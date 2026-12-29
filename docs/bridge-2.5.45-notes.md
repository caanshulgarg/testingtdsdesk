# FinCom Bridge 2.5.45 (next-bridge-late-recheck-1229)

Since migration 302 a posting goes whenever a bridge has the linked company open, however many days later. The bridge
did not read Tally before posting (round 15: only its own record, posted-ids.json), so an entry typed into Tally by
hand while its posting waited would have gone in twice. The owner's rules of 29-Dec-2026: never post twice, "make every
post to tally done", no entry silent. Standing approval of 19-Dec-2026: "Approve migration and bridge also..dont ask it
for approval". (2.5.43 and 2.5.44 are other branches' numbers: Open Tally (FinCom), the Tally connection guarantee.)

## An older posting looks in Tally before each part (latecheck.go)

- Older: queued more than 30 minutes ago. FinCom's queue now sends the posting's age (posts_take `ageSec`, on the
  cloud's clock), put on this computer's clock at the take, so a wrong Windows clock never makes an older posting look
  fresh; a posting of FinCom's queue without an age counts as older; one that waited on this computer counts by when it
  was taken. A fresh posting asks Tally nothing (round 15 unchanged).
- The look: TDSDeskDupCheck as built (2.1.4's duplicate check; on the allow-list and pinned, no request added or
  changed), right before each part for that part's dates, one request a date; a date Tally does not answer whole in
  2 s is asked party by party (the same request with its party filter). Under the 2 s stop, in the posting's own turn,
  one request in flight; allowed with ReadDays off for exactly that look.
- The match (2.1.4's): FinCom's id in the narration, or the same party, date, amount (to the paisa) and bill number.
  An Optional voucher (unless the entry is itself Optional) or a cancelled one is not in the books. One entry in Tally
  answers for one entry to send only. An entry with no bill number (a bank line) is never one in Tally carrying
  another FinCom id.
- Found: not sent, its result "Already in Tally (voucher no. X, dd-mm-yyyy)" with Tally's GUID, as the app and FinCom's
  cloud already read it. The rest of the part goes.
- Tally not answering the look: nothing is sent; the posting waits ("Waiting: this posting is older than 30 minutes, so
  FinCom first looks in Tally ...") and asks again (15, 15, 30, 45 s). After 5 failed looks of one date its entries are
  held for a person with words (look in Tally; "It is in Tally: mark posted (Tally id)" or "Not in Tally – post again")
  and that date is not asked again in the run; the other dates go.

Known limits: the party filter (only after a date did not answer whole) does not return an entry keyed in with the
party only among its ledger lines; a bank line with no bill number matches a hand-typed entry of the same party, date
and amount (reported with its voucher number, never silent). Fresh postings (under 30 minutes) are not looked at.

Reviews: docs/reviews/bridge-2.5.45-code-review.md and -security-review.md.
