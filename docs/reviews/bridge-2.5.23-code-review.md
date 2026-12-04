# Code review: FinCom Bridge 2.5.23 (a day FinCom marks "posted" is read once despite the bridge's own 24-hour hold)

Status: independently reviewed 4 Dec 2026 at cca941670 (a third pair of eyes, after the two review rounds on
next-fix-post-readback). READY, with one condition for the owner (C1, below: a decision, not a code defect) and Lows
recorded. No blocking defect found: no sequence of cloud answers, Tally states, restarts or pauses tried here makes the
bridge ask Tally beyond the limits the notes state, ask while someone types or while a posting waits, lose a posted
day's read forever, grow state without bound, or crash.

Range: bc3c7365230f26511a48feab0b24b2d4b29264a7..cca941670f563c428521705c01d04e85c30048f0

bc3c73652 is the 2.5.22 build commit (no file under bridge-go changed between 2.5.22's reviewed head 5956a01b9 and
it). The bridge commits in the range are ffd0e8171 and 7a9f6a710 (the change and its tests), 2ed561025, 2949ffec3 and
b25bab366 (the two review rounds' bridge fixes: F1, F5, second review finding 2); a4c132609 and 665c7a6fa change the
cloud side only (migration 227, tally-ingest). Commits after 665c7a6fa changed no file under bridge-go/: only built
assets (assets-test/bridge-go, assets-test/bridge-go-old: 2.5.23's setup and program, latest.json naming 2.5.23, not
signed; 2.5.22's files moved aside) and docs. The web-app files merged in the range (app/, src/, tests/, from the
next-fix-* branches merged into rel-all-04dec) are outside this bridge review and were reviewed separately; they are not
covered by these notes. The built .exe files were not rebuilt or compared with the sources here (no build was run in
the worktree, by instruction).

## What changed

- posted2523.go (new): `postedMarkOf` (the hand-out's `"posted"`: a string, trimmed, cut to 60 runes; anything else is
  no mark; the value is compared for equality only, never parsed as a time); `pull.posted` (spent marks, key ->
  {mark, atN}, kept in period-upload.json, a week, at most 500); `postedFresh[Locked]` (a mark not spent, and 10 minutes
  since the last mark spent for the day: F5); `postedKeepableLocked` (second review, finding 2); `postedGoing` (the
  brake gives way to a fresh mark or to the read its mark was spent on); `postedSpendLocked` (at pullBegin);
  `postedTrimLocked`; `postedKeepListed` (F1: an unspent, not-begun posted item kept up to 10 minutes from first listing
  when a later non-empty answer leaves it out; memory only).
- daypull.go: `pullItem.Posted` (:126); the mark read (:287); a held or braked day passes on a fresh mark (:297); the
  keep list after pickTake (:317); the brake gives way to `postedGoing` (:469); the mark spent in pullBegin under pull.mu
  (:726); `posted` saved (:1534-1539) and loaded (:1592-1596).
- daystop2516.go: `pullBrakedLocked` (:108) and the comment of pullRetryHeld; no logic change.
- util.go: the version is 2.5.23. Tests: r2523posted_test.go, r2523kept_test.go, r2523version_test.go; version words in
  the older version tests; r245_test.go resets the two new maps.

## The bridge's rules, checked against the diff

- No AI in the bridge: none added.
- Every request to Tally stops at 2 s; one in flight: no request builder, invokeTally, the recorder's limit or the
  in-flight gate changed. The posted read is the existing day read (pullStep / pullHeadsStep, daypull.go:740-860); its
  stop goes through pullStopDay as before (daystop2516.go:36).
- Postings first and the typing gate: pullMayAskWhy (daypull.go:446-505) is unchanged except the brake line (:469). The
  posting check (:454), the save-in-Tally check, the typing tier (:460, pullBusyPerson / pullTierOK: a day ever held
  goes in the heavy tier, a minute of quiet, daypace2516.go:189-225), retryWait (:463), Tally busy, not answering and
  keepHoldWhy are all still asked before every request, for kept items too (they enter pull.items and are read only by
  pullStep). pullHeadsStep's sendYield (the person looked at again right before the send) is unchanged.
- Only this Windows user's own Tally: pullPortWhy (daypull.go:522-541, "otherLogin") unchanged and asked for every item.
  postedKeepListed drops a kept item whose company GUID no longer matches the GUID held here (posted2523.go:209-210).
- tally.ini of another user or a shared one is never written: no file of the tally.ini step or any write path is in the
  range.
- No new Tally request XML, no request shape changed: allowlist.go and every request builder are unchanged; the
  allow-list holds 2.5.21's requests and its table hash stays 86bfeef4aa62... (TestR2523Version, TestAllowListUnchanged
  pass). docs/tally-allowlist.md changed in its decision and dated lines only.
- A cloud-sent value can never make the bridge ask more often than the notes say: one read per mark (spent at
  pullBegin, kept across restarts), at most one pass of a day's hold or of the brake per 10 minutes per day (from the
  last mark spent for that day), kept at most 10 minutes. Verified by reading and by the tests; see C1 for what the
  per-day bound means for a whole company.
- No secrets or personal data in logs: the two new lines carry the company name and the day, as the existing
  older-entries lines do; the mark is never logged; postedLink's hash of the link (address and key) stays in memory and
  is never logged or saved.
- Update and signature paths: no file of them in the range.

## Locking

Every `*Locked` function is called with pull.mu held: postedFreshLocked from postedFresh (:89), postedKeepableLocked
(:108) and postedGoing (:123); postedKeepableLocked only inside postedKeepListed's locked sections (:179, :197, :221);
postedSpendLocked from pullBegin (daypull.go:719-727); postedTrimLocked from pullSaveLocked (always under pull.mu, as
before); pullBrakedLocked / pullRetryHeldLocked from pullBraked / pullRetryHeld and postedKeepableLocked. No new lock
order: postedKeepListed reads paused(), postedLink() (the config lock) before taking pull.mu, and heldGUID (guidMu) and
pullStoppedFor (which takes pull.mu itself) only after letting it go (:208-216). The disk write stays outside the lock
(pullSaveNow in its goroutine). The R2523 tests also passed under the race detector (below). The small windows between
separate lock sections in applyPeriodDays (held? then fresh?; the keep list built, then the list replaced) were walked
through: a day begun in between goes on by 2.5.14's rule and its mark is spent once; none lets a mark be spent twice or
a hold be passed twice within 10 minutes (the gap is keyed on the day's last spend, which only pullBegin of that day
changes).

## Sequences tried

- Same mark again, at every beat, before and after a restart: refused (`dayRetry`), nothing asked (spent mark loaded
  from period-upload.json).
- A new mark at every beat for a held day: one read, then refused for 10 minutes, then one more 
  (TestR2523PostedBypassAtMostEveryTenMinutes). Also checked through the keep list: a second mark listed while the first, unspent, is
  kept replaces it without a second read (pull.work keeps the first item; the key ignores the mark; after the read the
  second is not fresh and is dropped from the keep list and refused when listed).
- Malformed marks (boolean, number, null, empty, whitespace, 80 characters): no mark or cut to 60
  (TestR2523MarkShape). A "future-dated" mark has no effect: the value is never read as a time.
- Clock put back: under an hour, no pass until the clock catches up (conservative); over an hour, see L5. Clock put
  forward: spent marks over a week old are dropped, as is the 24-hour hold itself, so nothing is passed that was not
  already free.
- Pause from the tray, an empty list, periodFetch off, another link, another company GUID, FinCom stopping the
  company, 10 minutes passing: the kept item is dropped (TestR2523PostedKeptDroppedOnEmptyPauseLink,
  TestR2523PostedKeptTenMinutesAtMost); Pause also holds any listed item at pullMayAskWhy.
- Many companies or days flooding: see C1 and L1.
- Crash: no nil map (pull.posted is created in the struct literal, postedList lazily before first use); no index or
  type assertion on cloud data without a check (`.(string)` with ok).

## Findings

- **C1 (Medium, condition for the owner; not blocking): the posted mark switches off the company's brake for every
  day it marks, so the brake no longer bounds what a cloud can cause per company.** The brake (3 day stops of a
  company within an hour: the company's older days wait an hour) was the per-company ceiling.
  Now a held day with a fresh mark passes both its own hold and the brake (daypull.go:297, :469), bounded only per day
  (one pass per 10 minutes; daystop2516.go:79-115 is the brake). A cloud that marks every hand-out of N held days of one company with a new mark at every
  beat makes the bridge read each of them every 10 minutes. Probe (a temporary test in a copy of bridge-go, not
  committed): 3 held, slow days of a braked company, a new mark for each at every 30-s beat for an hour: 18 day-list
  requests, each stopped at 2 s and told as a day stop; 2.5.22 asks none. (The probe reset the shared retry schedule at
  each beat; in real use that schedule, 15 s growing to 5 minutes after each stop and reset by any answer in time, and
  the heavy tier's minute of quiet space the stops further.) This stays inside the notes' stated limits (they are per
  day, and they say the brake gives way) and every request keeps its 2 s stop, one in flight, the typing gate and
  postings first; so it is not a breach. But the notes' reason ("the posting a moment ago showed Tally answering for the
  company") is not checked by the bridge: it trusts the cloud's mark for it, and the bridge knows its own postings.
  Suggested for 2.5.24: let a mark pass the brake (and perhaps the hold) only when this bridge posted to that company in
  the last few minutes, or cap the posted passes per company per hour. The owner should accept the current bound in
  writing or ask for that change.
- **L1 (Low): the keep list has no size cap.** postedKeepListed appends every kept item to the answer's items without
  the answer's own limit (3, or up to 30 at night / with FastEntries). A cloud that lists 30 new posted days at every
  beat while the person types builds a list of 600 days in 10 minutes (probe: pull.items 600, postedList 600). It is
  bounded (beats in 10 minutes times the answer limit, only days of companies held here) and adds no request rate
  (one day at a time, every gate), but a backlog is then read back to back once Tally is left alone. A cap (e.g. the
  answer limit) would keep the old shape.
- **L2 (Low): a second post within 10 minutes of a first posted read that stopped is not kept, and may wait for the
  hold.** The first posted read spends m1 and its stop holds the day 24 hours afresh; a second post's mark m2 within 10
  minutes is refused (`dayRetry`) and, the day being held and m2 not fresh, not kept (posted2523.go:108-116). FinCom
  hands a posted day once per post (except the 30-minute repeats under a 197-only hold, a known limit), so m2's entry
  may come back only when the bridge's 24-hour hold ends: 2.5.22's behaviour, not lost for good. The notes' item 5 says
  the refusal but not this consequence. Remembering a refused mark until its gap is over would close it without
  breaking F5.
- **L3 (Low): a mark is spent before anything reaches Tally.** postedSpendLocked runs in pullBegin, before the first
  send. If the begun day is then left without a request reaching Tally (an empty FinCom list, a minute of the
  company's own refusal through pullGiveWay, a restart or crash between pullBegin and the send), the read is not made
  and the day waits for the bridge's hold (24 hours at most), as in 2.5.22. This errs on the side of fewer reads, as
  the notes intend; a typing give-way at the send itself does not drop the begun day (it waits). Likewise a person who
  keeps working in Tally (no full minute of quiet) for more than the 10 minutes of the keep list: documented.
- **L4 (Low, words): the spend line always says "though Tally was slow for it lately"** (posted2523.go:138), also for a
  posted day never held (FinCom marks every 'post' hand-out, notes "The cloud"). Such a read also starts the 10-minute
  gap for the day and writes period-upload.json once; both harmless.
- **L5 (Low): a clock put back more than an hour forgets spent marks.** postedTrimLocked (posted2523.go:146) drops
  entries dated more than an hour ahead, so a spent mark FinCom hands again (the 197-only repeats) is read once more:
  one extra read per such clock change, never a loop (spent again at once).
- N1 (note): pullLoad takes every `posted` entry of period-upload.json without a count limit; the next save trims to a
  week and 500 (the trim's oldest-first loop is quadratic only above 500, i.e. for a hand-edited file). The file is
  this user's own.
- N2 (note): postedKeepListed asks pullStoppedFor with the kept item's earlier chosenAt, and pullStoppedFor lifts a
  company stop when chosenAt differs. Company stops are made only for a cloud without migration 197 (pullStopCompany),
  which sends no mark, so this is not reachable in practice.

## Tests

- go version go1.24.7 linux/amd64, in a copy of bridge-go (no build or test run in the shared worktree): go vet passed
  for Linux and GOOS=windows GOARCH=amd64; gofmt -l shows nothing.
- go test -run 'R2523|AllowList|EveryRequestOnList|UnknownRequestRefused|R2516|R2522': passed (TestEveryRequestOnList
  first failed in the copy only because the copy lacked ../tests/fixtures; with the fixtures copied it passed).
- go test -race -run R2523: passed, no data race reported.
- The full suite was not rerun here (it takes about 40 minutes); the author's run at this head reported 1,404 passed,
  0 failed.
- Not verified: anything on a real TallyPrime (no Tally here): the heavy-tier quiet, the 2 s stop and the read's cost
  on a real slow day are from the stand only. Do the 2.5.23 test sheet on ZZ TEST before handing the build out.
