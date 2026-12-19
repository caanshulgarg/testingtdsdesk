# FinCom Bridge 2.5.37: masters read automatically (next-bridge-masters)

Branch `next-bridge-masters`, based on `origin/next-bridge-datafolder` (bridge 2.5.35, being released; not yet on
`staging-next` when this branch was made), then `origin/staging-next` merged in (2.5.35 and post-to-books). Written by the author of the change: this is the author's own review and
record, **not** an independent review.

Goal: Tally's masters (groups and ledgers) read 100% automatically whenever the company is open in this user's own
Tally. Covered by the owner's standing approval of 16-Dec-2026 for necessary bridge changes.

## What was wrong (all at origin/staging-next)

"Tally gave no masters for this company" (`errNoMasters`) means Tally answered but listed nothing.

| Bug | Where | What happened |
|---|---|---|
| A | `ledgers.go` round end | Groups came back, ledgers came back empty, nothing held: the bridge sent a **complete round of 0 ledgers**. The cloud refuses an empty list, but the bridge deleted `mastersFail` and set `ledAt`, so `mastersHeld()` was true and the retry never ran again. |
| B | `mastersretry.go` | The retry gave up after 3 failures with the same reason, and after 6 retries a day. |
| C | `safety.go` / `keep.go` | When Tally did not list the company, the company check returned "" with no error, the GUID guard let "" through, and masters were read anyway (and came back empty). |
| D | `ledcount.go` | Tally's own ledger count (FinComLedgerIds) was asked only on the ledgers-only read and overwritten with the read count at the round's end, so nothing compared Tally's count with FinCom's live ledgers. |
| E | `index.ts` `ledgerProgress` | The cloud dropped the `why` of a failed round. |

## What changed

Bridge (Go, `bridge-go/`; most of it in the new `masters2537.go` so it merges cleanly with 2.5.36):

1. **A.** A round that ends with 0 ledgers is always a failure (`mastersFailed`), never a complete round: `ledAt` is
   not set, nothing goes to FinCom as the company's list. `mastersHeld()` no longer counts an empty list file (an
   install a bridge before 2.5.37 left with `ledAt` over an empty list recovers: its next full read fails properly and
   the retry runs).
2. **B.** (Changed on the owner's words of 19-Dec-2026: "retries ... should not result in hanging the system .. it
   should be precise .. done in one go".) The automatic masters reads (the retry after a failed read and F's refresh)
   are at most 3 a company a day (`MastersAutoDayMax`), at least 30 minutes apart and after the last failure
   (`MastersAutoMin`), and only while Tally is idle: nobody typing, no read or posting going (postings first), no lease
   held for a posting, Tally not backed off, no person's request waiting on Tally, within the background's share of
   Tally's time. The count is kept on disk (`masters-auto.json`, by the bridge's day), so a restart does not reset it.
   When the day's tries are used up after a failure, one plain line for staff goes on FinCom's masters line (the
   company's trouble), e.g. `Tally gave no ledgers for ZZ CO on this computer (groups came, ledgers empty). Open the
   company in Tally and press Update from Tally; FinCom tries again by itself tomorrow.` It tries again the next day.
   The old in-memory limits (`MastersRetryMax`, `MastersRetryDayMax`, `MastersRetryMin`) are replaced by these.
   Within one run, a masters read that came back empty is not asked again (one go): it is kept on the company
   (`mastersFail`, its reason sent with the round's end) and the run reads the company's entries all the same; Tally's
   own error to the masters is said once and ends the company for that run (Tally is not left alone for it: it
   answered). Before, such a run asked again every minute until the run's end.
3. **C.** The company check notes whether Tally's answer named the company (`noteCoListed`, one deferred line in
   `companyCheckAllRead`). The keep step reads masters (and anything else of the company) only when it did. Otherwise
   the company's trouble says "not open in this Tally: ..." and the step ends; this is not a masters failure, nothing is
   counted, and the check goes again at the next turn.
4. **E.** The reason of an empty answer says which list was empty and the head of Tally's answer (its tags only, no
   values, at most 160 characters), e.g. `Tally gave no masters for this company: the ledger list came back empty
   (Tally's answer: <ENVELOPE><BODY><DATA><COLLECTION></COLLECTION></DATA></BODY></ENVELOPE>)`. It goes to FinCom as
   the round end's `why` and stays in the company's trouble.
5. **D.** One go: FinComLedgerIds is asked on every full read (Update now, the nightly and daily catch-ups, the
   retry), in the same pass as the list (it was the ledgers-only read's alone); the same request as before, under the
   2 s stop, chunked by 2,000 MasterIDs when stopped, skipped for a company with a ledger known to hang Tally. At the
   round's end Tally's MasterIDs are compared with those read; only the missing ones are read again, by MasterID (never a ledger known to hang Tally: its own weekly retry
   does that)
   (FinComLedgers over a narrower MasterID range, the request the list already uses), in the same run: consecutive
   MasterIDs in one request, at most 10 requests, only when 200 or fewer are missing, and never past the run's own
   budget or while someone types. What is left waits for the next full read; nothing re-reads the whole list. The
   round's end keeps Tally's count as `of` (raised to `read` if a ledger was made during the read) and says it as
   `tallyOf`; a round not counted sends no `tallyOf` and `of = read` as before.
6. **F.** By day (outside the night's window), a linked company open in this user's own Tally whose last full read
   (`ledAt`) is over 24 h old gets a full read through the same gate as B (idle only, 3 a day, 30 minutes apart). The existing daily catch-up (`daycatch.go`) already reads each open company in full once per calendar
   day; this covers the 24 h rule when the catch-up's 4 tries a day are used up.

Cloud (`server/tally-cloud/`):

7. `index.ts` `ledgerProgress`: on a round's end, `tally_ledger_progress_note(book, round, why, tally_of)` keeps the
   reason and Tally's count (migration 255). Without 255: said once, the progress as before.
8. `migration-255-ledger-progress-why.sql` (written, **not applied**): adds `why` and `tally_of` to
   `tally_ledger_progress`; one function, SECURITY DEFINER with `search_path = public, pg_temp`, service_role only.
   Add-only, idempotent, one transaction with `lock_timeout 10s`, a guard that stops on a database without 98.
   md5 `a4009ca441b805ec65bed9229d1aceb2`.
   (A first version also had the cloud ask a whole-list re-read when Tally's count differed from FinCom's live
   ledgers; it was dropped for the owner's "precise, in one go": the bridge now re-reads only the missing ledgers.)

## The independent review of 52b79dd69 (fixed)

- **B1 (privacy).** The line for staff named the computer from `computerName()`, which the page showed unscrubbed. It
  now says "on this computer"; nothing the bridge sends in this change names the computer
  (`TestM2537NoComputerNameSent`).
- **B2.** The emptiness check ran after the held ledgers known to hang Tally were merged into the round, so an empty
  answer on such a company completed a round and said every other ledger gone. It now judges what Tally gave, before
  the merge (`TestM2537EmptyWithHeldPoisonFails`: fails, no `ledAt`, nothing gone, the saved list unchanged).
- **C.** The cloud's "ledgers" wakes (entries naming unknown ledgers) started full masters reads outside the daily
  budget. Now every masters read a run nobody pressed makes (the retry, the wake, the nightly and daily catch-ups)
  counts once a run in `masters-auto.json`; after a failure with the day's 3 used up, `wakeLedgers` refuses (its why is
  the line for staff) and an automatic run reads the entries only. A person's Update from Tally always reads them
  (`TestM2537WakesCountAgainstTheDay`). A company read well all day by wakes uses the same count, so its 24 h refresh
  is not made that day either.
- Minor: Tally's own error to the masters no longer marks the company up to date in the nightly run (the entries go
  on, the masters are not asked again in that run). A follow-up request for one ledger stopped at 2 s is recorded like
  any ledger that holds Tally (skipped, asked again at a later night's run).

## Rules kept

- No new kind of Tally request XML. Only FinComCompany, FinComGroups, FinComLedgers, FinComLedgerIds and
  TDSDeskCompanies, all on `docs/tally-allowlist.md` already; the allow-list file is unchanged.
- At most 2 s per request, one in flight, postings first, the typing gate kept (the retry and refresh go through
  `startKeepRun` as a short run nobody pressed, as before).
- No tally.ini is written; no Tally setting is changed; no AI.

## Not changed: the FinComLedgers from-date (owner's decision)

The ledger list carries the books' first year as its period; when Tally has not said when the books begin, the
stand-in day is the current financial year's start (1-Apr-2026, `ledgerStandInDay`). Left as it is.

Does it look like the cause? **Not of the reports investigated so far, but possibly of some.** The group list carries
no period, so a round where the **groups** came back empty cannot be the date. A round where the groups came back and
the **ledgers** came back empty could be the date (a Tally whose loaded data does not cover the period asked). The new
reason now says which list was empty, so the next failure on staging will tell. If it says "the ledger list came back
empty" while groups were given, the from-date is the first suspect and needs the owner's decision.

## Tests

For A to F: `bridge-go/masters2537_test.go` (among them `TestM2537RetryBoundedAndKeptOnDisk`: 3 a day, 30 minutes
apart, the count surviving a restart, the line for staff, the next day's try; `TestM2537FollowUpPreciseAndBounded`:
only the missing MasterIDs, at most 10 requests, nothing past the run's budget, no mass re-read);
`tests/run_migration255.py` (throwaway PostgreSQL); `tests/run_masters_why_ingest.py` (tally-ingest under Deno against
`fake_supabase.py`; also that the beat asks no whole-list re-read).
Existing tests changed because their rule changed: `mastersread_test.go` (retries 30 minutes apart; the old
in-memory day-limit test removed; an empty answer is kept on the company, the step goes on); `r245_test.go`,
`r2514_test.go`, `r2531press_test.go`, `rebuilt_test.go` (Update now counts too; the reason names the list);
`events_test.go` (its stand-in Tally now names the company in the company check, as a real one does: C reads nothing of
a company the check does not find).

Run on the merged tree (with origin/staging-next): go vet (Linux, Windows); the whole Go suite `go test -timeout 65m .`: ok (2,492 s); tests/run_migration255.py, run_masters_why_ingest.py, run_masters_progress_ingest.py, run_ledger_fetch_server.py: all passed. The new Go tests were written before the bridge code (not run red on the base); the
cloud code came before its two Python tests (not run red against the old cloud), and `run_migration255.py` fails as
expected without the file (`RED_WITHOUT_255=1`).

## For the release

- origin/next-bridge-expalloc (2.5.36, not yet on staging-next) is merged in; `BridgeVersion` is 2.5.37, the version
  tests name it (`r2537version_test.go`), and docs/tally-allowlist.md says 2.5.37 adds or changes no request (the owner's
  standing decision of 16-Dec-2026). The two JSON fixtures carry the new version.
- `release-check.sh` was not run: it needs the version bump, the code and security reviews and the test sheet for
  2.5.37, and runs the whole suite.
- Deploy order: migration 255, then tally-ingest; then the bridge.
- An independent review is still needed.
