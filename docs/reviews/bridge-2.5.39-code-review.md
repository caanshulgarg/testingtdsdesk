# Code review: FinCom Bridge 2.5.39 (FinCom sees Tally's parked entries)

Range: 13c9b8a5a..ed30e70d3

**Self-review by the building session, NOT an independent review.** An independent review of this range is still to
be done before the build (docs/RELEASE-CHECKLIST.md); this note lets release-check.sh run and says what was looked at.

## What was checked

- **One request added, FinComParked** (bridge-go/parked2539.go): built by fcCollection (company escaped), three fixed
  forms only; checkAllowed pins it to parkedRebuild; tally.go's gate lets it go only while that exact form is being asked
  and only under the 2 s stop (parkedAsking). Tests: the XML of each form parses and names SVCURRENTCOMPANY; a changed
  request (another field) is refused; over 2 s, no stop, or another form: refused.
- **When**: only for a company named in the last heartbeat (parkedAsk), once a company a day (parked.json day), never
  while a posting goes or someone types (k.holdNow, re-checked before each form), Tally idle a minute first (pullQuietSec),
  one in flight (invokeTally), 2 s stop (ledgerTC); a stop or a held window: tried tomorrow, nothing sent. Tests:
  TestParked2539FormsOnceADay, TwoSecondStop, NotWhileTypingOrPosting.
- **Can't list**: an error (LINEERROR / ERRORMSG), an answer that is not a whole envelope, no rows with Tally's
  could-not-find words, or every form empty on a first look: "Tally can't list parked entries here", 7 days' rest
  (parkedClock). An entry's own words never make a list a refusal (review commit 876363173). Test: CantListSevenDays.
- **Data kept**: only the FinCom mark of the narration; error type, date, type, number, GUID. The cloud body carries no
  field of its own naming the computer (invokeCloud's standard bridge identity, on every call, is unchanged).
- **Cloud**: tally-ingest parked_list checks the device named the company in its heartbeat and the company GUID, as
  stock_positions does; parkedPart validates; migration 259's functions are service_role only; parkedAsk is memoised
  30 minutes a computer and never fails the beat. deno check: the same 25 errors as before the change, none in new code.
- **App**: the line is read per book (tally_parked_lists, the firm's rows by row security), at most every 5 minutes a
  book, last 9 days; nothing is sent, settled or closed by it (run_fix_post_ui.py checks no such call follows).
- **Allow-list tests**: FinComParked is driven with every request (TestEveryRequestOnList) and its CHILDOF Import is
  exempt from the computed-figure check only exactly as built (TestNoComputedFigure; commit ed30e70d3).
- **Not changed**: migration 258's resend rules; no delete, alter or resend of a parked entry.

## Open

- Whether ErrorVouchers exports over XML at all, which form answers, and whether NARRATION carries the mark: only the
  first real run tells (docs/bridge-2.5.39-test-sheet.txt).
- tests/run_not_through_tabs.py has one failing check ("suggested: Mark posted (Tally made it) for the line the batch
  reply did not name") that fails the same on 13c9b8a5a without this change.
