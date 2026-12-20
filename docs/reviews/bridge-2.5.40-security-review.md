# Security review: FinCom Bridge 2.5.40 (one bad entry never holds its batch-mates; a company check a run)

Range: c5277c5ea..cff12bd23

## Independent review (of c5277c5ea to cb84f4a83)

Part of the one independent review of c5277c5ea to cb84f4a83 (see bridge-2.5.40-code-review.md); this records what the
independent reviewer reported to the coordinating session. Verdict: **no blockers**.

- No new request kind: FinComTag and FinComCompany are asked as built; the allow-list and its table are unchanged.
- Every request under the 2 s stop, one in flight, postings first, the typing gate kept.
- Never a second send: entries not sent (the carried rest) leave this computer's record and the job's in-flight ids
  before the request; a crash before the flush leaves them for review; the late read back sends nothing again and runs
  under postGate. The carried counter cannot exceed Tally's own, and even a higher one would not cause a resend.
- No change to money or to what is posted.

Follow-ups and fixes as in the code review: items 3 and 4 fixed in 3da50e297; 1, 2 open (non-blocking); 5 a live check.
3da50e297 and the merge of origin/staging-next cc9b9191e (cff12bd23; nothing under bridge-go/ changed by it) were checked by
the build session, not by the independent reviewer.
