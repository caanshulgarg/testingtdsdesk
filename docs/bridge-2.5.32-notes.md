# FinCom Bridge 2.5.32

The owner's decision of 16-Dec-2026: "don't ask to build it.. whatever is necessary.. should be done automatically...there
should be minimum to nil that should be done in tally... check the bypass of this and get it done".

## What changes

Tally answers an import with exceptions and names a master it does not have, for example
`Ledger 'X' does not exist!` (staging, 60 days to 16-Dec-2026: 166 bank lines of one client after a ledger was renamed in
Tally, 83 of another held for two ledgers, 9 of a third). Tally made the other entries of the request; the excepted ones
are not in its books. Until 2.5.31 every entry of such a request was held "needs review" and never went again by itself.

From 2.5.32 (missing2532.go): when the entries naming a master Tally said does not exist account for every exception of
the reply (their count equals EXCEPTIONS, CREATED + ALTERED is the rest, no ERRORS, nothing ignored), the part is read
back exactly as 2.5.20 does (readBackPart). Found by its FinCom tag = in Tally, so the rest of the request is no longer
held for review.

Not found: parked, exactly as 2.5.31's parked case (an exception with no words). Tally holds that entry in its Import
Exceptions list ("Referenced master is missing"), and a person can create the master and accept the held copy there. So
the entry is never "refused, may go again": it stays on this computer's record (never sent again by itself), the voucher
number the bridge gave it stays held (never given to another entry), and it is reported parked (parked, numberGiven,
numberWhy as 2.5.31) with Tally's own words naming the missing master, for example
`Tally's reply: created 2 of 3, exceptions 1: Ledger 'X' does not exist! Tally holds it in its Import Exceptions list
(Referenced master is missing), ...`. This is judged only when the read back was answered and found exactly as many
entries as Tally made, and exactly the named entries were not found; a read back not answered is never "not found".

An exception the named masters do not account for is never judged (needs review, as before), and neither is a reply
whose words cannot be read whole (a name that cannot be parsed, a name no entry carries, a line that is not a missing
master); a name with an apostrophe in it (O'Brien) is read whole. An exception with no words (2.5.31's parked case) is
otherwise untouched (its number is held, below).

Voucher numbers: with exceptions, a number is never given back; only a gap in numbering can result. An entry not in
Tally, in a reply with exceptions, may be held in Tally's Import Exceptions with the number the bridge gave it, whatever
Tally's words (or none), and a person may accept it there; so that number stays held. This changes 2.5.31, which gave
the number back when Tally made nothing of the request or the read back did not find the entry.

## Rules kept

No request added, no request kind new: the read back is the FinComTag already on the allow-list (one per date, a
posting's read, under the 2 s stop, one request in flight, postings first). The typing gate stays. Only this computer's
own Tally; never tally.ini. No AI. No migration.
