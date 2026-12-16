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
back exactly as 2.5.20 does after an error (readBackPart): found by its FinCom tag = in Tally; not found = refused by
Tally, off this computer's record, and may go again once the master is there. Tally's own words stay on the entry.

An exception the named masters do not account for is never judged (needs review, as before). An exception with no words
(2.5.31's parked case, Tally's Import Exceptions) is untouched.

## Rules kept

No request added, no request kind new: the read back is the FinComTag already on the allow-list (one per date, a
posting's read, under the 2 s stop, one request in flight, postings first). The typing gate stays. Only this computer's
own Tally; never tally.ini. No AI. No migration.
