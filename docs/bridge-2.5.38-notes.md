# FinCom Bridge 2.5.38

An entry Tally sets aside for a ledger it "does not have" is posted by itself when the ledger is really there under a
name with a hidden character, and an entry that needs review is looked for in Tally by its FinCom mark once a day,
never every few minutes (the owner, 19-Dec-2026: "I dont want this type of error at all"; "It should not check every
few minutes..checking every few minutes would hang tally"). No request is added or changed: FinComLedgers and
FinComTag, each exactly as built (2.5.36's table). Not released: the full release check comes first.

What changed (heal2538.go, postcheck.go, jobs.go, post.go; the independent review's B2 and minor items applied):

1. In the posting run that hit it, once, never on a timer: the one entry Tally's reply is pinned on names a ledger
   Tally said "does not exist", and this computer's ledger list has a ledger of that name once cleaned: that ledger is
   read again from Tally by its MasterID (one FinComLedgers chunk, under the 2-second stop, its wait 1 s past it as every
   ledger chunk; one read of a ledger a posting run), and its exact name is kept (2.5.27) for every later posting.
2. Tally's reply tells what happens to the entry. "errors" (Tally REJECTED it, nothing kept): sent again with Tally's
   exact name, at most 2 sends again. "exceptions" (Tally KEPT it in its Import Exceptions): never sent again; the entry
   says "Tally kept this entry in Import Exceptions: open Import Exceptions in Tally, check the ledger, then accept it
   there. FinCom will not send it again." A later look by its FinCom mark that finds it marks it In Tally.
3. Tally gives no ledger of that MasterID (deleted there since the last read): not sent again; the words say so and
   FinCom's create-ledger path makes it.
4. The cloud's check of an entry that needs review: what the one-voucher reads cannot settle is looked for by its FinCom
   mark on its date (FinComTag, any year the company holds, an earlier financial year too). One request a company and
   date a day for every entry of that date (kept for the day), at most 7 new dates a company a day, none while a posting
   is going on or a person types in Tally. Found: In Tally with Tally's id. Not there: "Not in Tally by its FinCom mark:
   ..." (migration 258 sends it again once only when nothing of Tally's says it made or kept the entry).
   The day's answers and the 7-a-day count live in memory: a restart of the bridge resets them, so after a restart a
   date may be asked once more that day. Accepted: the cloud asks for an entry at most once in 23 hours whatever the
   bridge remembers, and each request is under the 2 s stop.
5. The batch-mates Tally made are In Tally with their ids, as 2.5.20 / 2.5.32 read them back (unchanged).

Pending the owner's decision: the check now asks FinComTag (a day's list) where it read one voucher only until now.

Never twice: the record (posted-ids.json) holds each entry once; only a rejected entry is sent again, and a later posting
of the same entry is refused by the record (heal2538_test.go).

Not known yet, not depended on: whether FinComTag lists an entry Tally keeps in its Import Exceptions
(docs/bridge-2.5.38-test-sheet.txt, item 3).
