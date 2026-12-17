# FinCom Bridge 2.5.33

The owner's decision of 17-Dec-2026. The question: "Should another computer of the firm be allowed to post those 879
entries when it has the same Tally company open?" The answer: "Yes".

## What changes

A posting in FinCom's queue belongs to the one computer that took it first (taken_by). When that computer is off, Tally
is closed there, or the company is not open there, the posting waits for it, however long. On staging, 17-Dec-2026, 879
entries waited so for two computers (bridges 2.5.18 and 2.5.21), 89 of them entries deleted in Tally and released to be
posted again.

From 2.5.33 (handover2533.go; FinCom's side server/tally-cloud/handover.js) another computer of the SAME firm may take
such a posting over, only when:

- the first computer is known to be away, not merely silent (review of 8880c3ee6, B1). A computer FinCom does not hear
  from may still be posting: a bridge that cannot reach FinCom posts what it holds ("go ahead"). So the posting moves by
  itself only when the first computer's FinCom Bridge (2.5.15 or later, so it hears "moved" before its next part) is heard
  from now (its last beat at most 2 minutes old, and within 1.5 of its beats) and has, in every beat for 30 minutes on end,
  either nothing listening on Tally's port or a company list that answered without the company, matched by the company's
  GUID, not its name (a gap in its beats starts the 30 minutes again; Tally busy, Tally not answering, or a beat without
  its ports counts as open: a bridge says "closed" whenever no Tally answers clearly). A computer not heard from: only
  with the owner's word on the Post page (below). The first computer never sends on from what it holds a posting that
  waited in FinCom's queue for it, unchanged, for 30 minutes or more (the time after which a take-over may start):
  FinCom's check before each part says stop, the bridge ends that job and takes the posting from the queue again, which
  moves the posting's version on, so a take-over read before that is never written (bridges 2.5.15 and later, 2.5.18
  and 2.5.21 among them, stop on any such answer and take a posting FinCom stopped again the same way);
- FinCom reads the company from that place (B2). A recent copy or a restored backup holds every entry posted before it
  was made, so the check in Tally below proves only "a copy at least as new as the last posting", not the same books.
  The place is checked by the rules FinCom already reads a company by (migrations 110 and 127), read only (the places
  and the link are never written by it): a place the owner said is not the books (not used): never. Anything else is
  only with the owner's word on the Post page: a second computer on the same network folder is "another place" to
  migration 127 (its location names the computer), and Tally's data folder (tally.ini) is not the company's own folder
  (a copy under a new company number in the same share has the same one), and neither Tally's company list nor the beat
  says the company's own folder or number. So today every take-over asks the owner's word that it is the same books;

- its own Tally (this Windows user's, never another user's, never tally.ini) has the SAME company open: the GUID the
  client is linked to and the posting was stamped with, under the same name, once;
- the books hold what the first computer posted (the same set of books as far as Tally can show it: a copy at least
  as new as its last posting). FinCom names the entries the first computer posted with what Tally
  gave them (the voucher GUID FinCom's book read from the first computer's Tally, or Tally's master id from the posting
  register or the reply), and the entries deleted in that Tally since. This bridge looks for them by FinCom's mark
  (FinComTag, one date at a time, at most 7 dates): every posted one must be there with that GUID or master id, and no
  deleted one may be there (an older copy still has it). FinCom also refuses a company whose Tally counter (AltVchId) is
  behind the one the first computer's own FinCom Bridge last said (its own beats, never another bridge's on that
  computer). Nothing to compare: not proven, never taken over.

FinCom judges what was found again and moves the posting in one step (still waiting, on the computer and bridge it read,
the version it read). The new computer sends only the entries FinCom names (never sent by the first computer: no result,
not accepted, not in the register as sent, in Tally or needing review), each looked for in Tally first by its FinComTag
(2.5.19's look, every date of them, not only 7); found there: not sent, reported "already in Tally". The first
computer's results stay as they were: an entry it posted, had accepted, parked or that needs review is never sent.
Before every part the entries of that part are looked for again (with the company's lease held or not; only that
part's dates, one FinComTag a date), so an entry the first computer posted meanwhile is not sent twice. A posting handed
back to send some entries again sends none the first computer's result says it sent, accepted or parked.

The first computer, back: FinCom answers its check before each part, and its report, "This posting moved to another
computer of the firm; nothing more is sent from this one." It sends nothing more, and is never handed the posting again.

The Post page says the posting moved to another computer of the firm; no computer and no Windows user is named.

## The owner's word (Post page)

When only the owner may let it go, the Post page shows the posting with one plain line and one button (owners only):

- "That computer is no longer used: let another computer of the firm finish this posting" (the first computer not heard
  from);
- "That computer's Tally has the same books: let it finish this posting" (another folder, or a folder FinCom cannot
  compare);
- both together when both are asked.

The click is kept on the posting with who and when (tally_post_jobs.timing.handoverOk, for that one bridge, what was
asked and the time of the ask; tally-ingest "handover_ok", owners only), and with the move once it happens. The page
sends the time of the ask it showed; only the ask made now is answered. The word holds for 2 hours, and never across a
take of the posting: when the first computer reports on the posting, or takes it again, the ask and the word are
dropped, and a later stall asks again. The books are still checked in Tally first; nothing is sent without it.

A refusal (FinCom's, or the new computer's own before or while it looks) is kept on the posting
(timing.handoverMiss), so the same posting is not offered to that computer again for 30 minutes (10 minutes when Tally
did not answer for every date).

## Rules kept

No request added, no request kind new: the looks are the FinComTag already on the allow-list (a posting's read, under the
2 s stop, one request in flight, postings first); only more of them for a posting taken over. The typing gate stays:
someone typing or clicking in Tally before the look, or between its dates, ends it ("unable", asked again later; nothing
decided). The proof runs without the lock of the postings already on this computer (their reports go on meanwhile).
Only this computer's own Tally; never tally.ini. No AI. No migration (the watch is kept with the bridge's entry in
tally_devices.info, the owner's word and the refusals in tally_post_jobs.timing).
