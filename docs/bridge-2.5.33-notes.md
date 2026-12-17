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

- its own Tally (this Windows user's, never another user's, never tally.ini) has the SAME company open: the GUID the
  client is linked to and the posting was stamped with, under the same name, once;
- it is the same set of books, not a separate copy. FinCom names the entries the first computer posted with what Tally
  gave them (the voucher GUID FinCom's book read from the first computer's Tally, or Tally's master id from the posting
  register or the reply), and the entries deleted in that Tally since. This bridge looks for them by FinCom's mark
  (FinComTag, one date at a time, at most 7 dates): every posted one must be there with that GUID or master id, and no
  deleted one may be there (an older copy still has it). FinCom also refuses a company whose Tally counter (AltVchId) is
  behind the one the first computer last said. Nothing to compare: not proven, never taken over.

FinCom judges what was found again and moves the posting in one step (still waiting, on the computer and bridge it read,
the version it read). The new computer sends only the entries FinCom names (never sent by the first computer: no result,
not accepted, not in the register as sent, in Tally or needing review), each looked for in Tally first by its FinComTag
(2.5.19's look, every date of them, not only 7); found there: not sent, reported "already in Tally". The first
computer's results stay as they were: an entry it posted, had accepted, parked or that needs review is never sent.
Before every part after the first the entries still to send are looked for again (a cloud with no lease), so an entry
the first computer posted meanwhile is not sent twice.

The first computer, back: FinCom answers its check before each part, and its report, "This posting moved to another
computer of the firm; nothing more is sent from this one." It sends nothing more, and is never handed the posting again.

The Post page says the posting moved to another computer of the firm; no computer and no Windows user is named.

## Rules kept

No request added, no request kind new: the looks are the FinComTag already on the allow-list (a posting's read, under the
2 s stop, one request in flight, postings first); only more of them for a posting taken over. The typing gate stays.
Only this computer's own Tally; never tally.ini. No AI. No migration.
