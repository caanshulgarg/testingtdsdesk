# FinCom Bridge 2.5.39: FinCom sees Tally's parked entries (branch next-parked-read, 19-Dec-2026)

The owner, 19-Dec-2026, offered a separate test script for his test company: "Rather than this give me something in my own
client or dont give just make it live and will check there only". Recorded in docs/tally-allowlist.md as his approval of
ONE new request, a read, for 2.5.39. Nothing else is approved by those words.

## What it does

- One new request, FinComParked (bridge-go/parked2539.go): Export Collection with inline TDL inside the request (no TDL
  loaded into Tally, no setting changed), Tally's ErrorVouchers collection (the entries TallyPrime 3.0+ keeps in
  Alt+O (Import) › Exceptions), ONE company (SVCURRENTCOMPANY), FETCH GUID, DATE, VOUCHERTYPENAME, VOUCHERNUMBER,
  NARRATION, ERRORTYPE.
- Three documented forms tried in order on a company's first look: CHILDOF Import; TYPE "ErrorVouchers : Import"; TYPE
  ErrorVouchers. The first that gives rows is kept for that company (parked.json). An empty answer proves nothing about a
  form, so the next one is tried. No form answers (an error, no such collection, a Tally before 3.0) or every form is
  empty: "Tally can't list parked entries here", sent to the cloud, and the company is not asked again for 7 days.
- When: only for a company the cloud names in the heartbeat answer (parkedAsk: entries held with an exceptions reply);
  at most once a company a day, in the daily catch-up (and Update now) after the company's other reads; only after Tally
  was left alone a minute; postings first; never while someone types (the typing gate, k.holdNow); one request in flight;
  each stopped at 2 s (a stop or a held window: tried tomorrow, nothing sent).
- Only the FinCom mark (TDSDesk:<id>) is kept of the narration. The list goes to the cloud as kind parked_list
  (tally-ingest, migration 259) with no computer name in its own fields.
- NO delete, NO alter, NO resend. Migration 258's resend rules are unchanged: the list is shown and logged, not acted on.

## Not measured

FinComParked's row says "not yet measured". Whether ErrorVouchers exports over XML at all is unknown: the first real run
on the owner's own client decides (parked.json and the cloud's tally_parked_lists show which form answered, or why none).

No Windows build made on this branch (release-check only).
