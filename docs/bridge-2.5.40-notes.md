# FinCom Bridge 2.5.40 (next-batch-isolate)

The owner, 20-Dec-2026: "1 bad entry should not hold complete batch"; "Speed of posting must improve..it should not
hamper at all"; "Try to improve the timing". The owner's standing approval of 19-Dec-2026: "Approve migration and bridge
also..dont ask it for approval". No request added or changed (FinComTag and FinComCompany as built), no migration.

## One bad entry never holds its batch-mates

Tally answers an import with counts only. Since 2.5.20 the bridge reads a part Tally made only partly back by FinCom
mark and pins which entries Tally made. Until 2.5.39 every entry of such a part was left "needs review" when:

- the part spanned more than 10 dates (readBackMaxDays): now no part ever does. Parts are cut by date as well as by
  count (post.go dateCut, used by planImports and postQueue.next); a part of 10 dates or fewer keeps its size.
- Tally's voucher counter before the part was not known: now the part's first entry goes alone (its own reply names
  it) and the rest go in the next part (post.go sendImport, importOutcome.rest; never sent, taken off this computer's
  record and the job's in-flight ids before the request). Entries go alone until the counter is known again; the
  company check is asked again after 10 such entries (runSingles).
- the read back was not answered (Tally busy past the 2 s stop): now asked once more at the end of the same posting run,
  after its other parts, in the posting's own turn (post.go readBackLater; jobs.go after the last part's company look,
  only when no part of the run is unconfirmed). At most one more read back a part (one FinComTag a date of it, at most
  10). Still not answered: the entries stay for review as before (FinCom's daily look by FinCom mark).

Not done: a second retry "at the next idle minute the same day". After a posting ends FinCom's cloud refuses any
further report of it (posts_update on a done posting answers "settled"); a later report would need a cloud change.

Never resent: a read back that cannot prove an entry absent leaves it on this computer's record (needs review); the
2.5.38 rules are unchanged. The later read back only ever turns an entry In Tally (found) or refused (proven absent
with Tally's error, all made entries accounted for), exactly as the first one would have.

After the independent review (items 3 and 4): the bridge stopping at a run's end writes the last part's settled
results before it returns (jobs.go, runEndStopFn); entries sent alone without a counter that Tally takes and never
answers: after 3 in a row the job waits on Tally as for a Tally not reached (jobs.go, singlesLost), on top of the busy
hold that already stops sending after the first lost request.

## Speed

- The company check (FinComCompany) is no longer asked before every part. Through a run the counter is the one before
  the last part plus what Tally made of it (post.go runCounter); this is never above Tally's own, so a read back can only
  count more entries found and judge fewer refused. The check is still asked before the run's first part, after a part
  Tally did not make whole, before a part with an entry the bridge numbers from its copy (a type Tally does not number
  itself: vchno2531.go vnNeedsCounter), and while a person types in Tally.
- A part cut short (by its dates, a payroll voucher, an entry sent alone) no longer halves the growth of the next part
  (postpace.go done).

Measured with the stand-in Tally (speed2540_test.go, SPEED2540=1; Import 150 ms + 25 ms a voucher, other requests 60
ms; 500 entries over a month's dates; the company's pace learned by a first run): see the test sheet.
