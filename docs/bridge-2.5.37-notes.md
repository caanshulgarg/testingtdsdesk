# FinCom Bridge 2.5.37

Tally's masters (groups and ledgers) are read automatically while the company is open in this user's own Tally. The
reads are bounded and precise, and never hang Tally: the owner's "precise .. in one go". This release is covered by
the owner's standing approval of 16-Dec-2026 for necessary bridge changes. No request is added or changed (2.5.36's
table).

What changed (the full record: docs/reviews/bridge-2.5.37-masters-review.md and bridge-2.5.37-code-review.md):

1. A read that ends with 0 ledgers is a failure, never a complete round. It is judged on what Tally gave.
2. Automatic masters reads: at most 3 a company a day, 30 minutes apart, idle only, counted in masters-auto.json.
   After that, staff see one plain line, and the bridge tries again the next day. A person's Update from Tally always
   reads.
3. Masters are read only when the company check found the company.
4. FinComLedgerIds is asked on every full read. Only the ledgers the read missed are read again by MasterID.
5. The reason of an empty answer names the list that was empty. tally-ingest keeps why and Tally's count (migration
   255, applied on staging).
6. By day, a full read when the last one is over 24 h old, within the same limit.
