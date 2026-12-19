# FinCom Bridge 2.5.38

An entry Tally sets aside for a ledger it "does not have" is posted by itself when the ledger is really there under a
name with a hidden character, and an entry that needs review is looked for in Tally by its FinCom mark once a day,
never every few minutes (the owner, 19-Dec-2026: "I dont want this type of error at all"; "It should not check every
few minutes..checking every few minutes would hang tally"). No request is added or changed: FinComLedgers and
FinComTag, each exactly as built (2.5.36's table). Not released: the full release check comes first.

What changed (heal2538.go, postcheck.go, jobs.go, post.go):

1. In the posting run that hit it, once, never on a timer: Tally's reply pinned on the one entry that names the ledger
   (2.5.32's read back), and this computer's ledger list has a ledger of that name once cleaned: that ledger is read
   again from Tally by its MasterID (one FinComLedgers chunk, under the 2-second stop, in the posting's own turn), its
   exact name is kept (2.5.27), and the entry is sent again with Tally's exact name. At most 2 sends again.
2. Tally gives no ledger of that MasterID (deleted there since the last read): not sent again; the entry says so in
   plain words and FinCom's create-ledger path makes it. Tally's name the very one sent: not sent again, said so.
3. The cloud's check of an entry that needs review: looked for by its FinCom mark on its date (FinComTag, any year the
   company holds, an earlier financial year too). One request a company and date a day for every entry of that date
   (kept for the day), at most 7 new dates a company a day, none while a posting is going on or a person types in
   Tally. Found: In Tally with Tally's id. Not there: "Not in Tally by its FinCom mark: ..." (migration 258 sends it
   again once).
4. The batch-mates Tally made are In Tally with their ids, as 2.5.20 / 2.5.32 read them back (unchanged).

Never twice: the record (posted-ids.json) holds each entry once; the send again replaces the record of the send Tally
set aside, and a later posting of the same entry is refused by the record (heal2538_test.go).

Tally's copy of the first send may stay in Tally's Import Exceptions list (Referenced master is missing). It is not in
the books; it must be deleted there, never accepted (accepting it would book the entry twice).
