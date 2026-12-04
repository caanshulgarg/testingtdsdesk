# Security review: FinCom Bridge 2.5.23 (a day FinCom marks "posted" is read once despite the bridge's own 24-hour hold)

Status: independently reviewed 4 Dec 2026 at cca941670. READY; no blocking finding. One condition for the owner (S1,
the same as the code review's C1) and notes below.

Range: bc3c7365230f26511a48feab0b24b2d4b29264a7..cca941670f563c428521705c01d04e85c30048f0

The repository is public: findings are described in general terms only.

bc3c73652 is the 2.5.22 build commit. The bridge sources changed in ffd0e8171, 7a9f6a710, 2ed561025, 2949ffec3 and
b25bab366. Commits after 665c7a6fa changed no file under bridge-go/: only built assets (assets-test/, latest.json naming
2.5.23, not signed) and docs. The web-app files merged in the range (app/, src/, tests/) are outside this bridge review
and were reviewed separately. The built .exe files were not rebuilt or compared with the sources here.

## What was checked

- **The local HTTP server.** No route added, changed or removed (server.go, jobs.go, accepted.go not in the range).
- **Requests to Tally.** No new or changed request XML: no request builder and not allowlist.go changed; the allow-list
  holds 2.5.21's requests and its table hash stays 86bfeef4aa62... (TestR2523Version, TestAllowListUnchanged,
  TestEveryRequestOnList, TestUnknownRequestRefused pass). The posted read is the existing day read, through the same
  dated guard (dayHeadsExact: only a day FinCom listed, held in pull.items; kept items are in pull.items, so the guard
  allows exactly the days the keep list holds). The 2 s stop, one request in flight, postings first and the typing gate
  are untouched and asked before every request of a posted or kept day (daypull.go:446-505).
- **Other users' Tally and tally.ini.** No write path changed; tally.ini is not touched in the range. pullPortWhy
  ("otherLogin", daypull.go:522-541) is asked for every request; a kept item is dropped if the company GUID held here
  changes (posted2523.go:209-210).
- **What the cloud can now steer.** One new field, `"posted"`. Parsing (posted2523.go:69-75): taken only as a JSON
  string, trimmed, cut to 60 runes; boolean, number, null, object, empty or whitespace is no mark. It is compared for
  equality only and never parsed as a time, so a malformed, huge or future-dated value has no effect beyond "a different
  mark". The day still passes the existing checks (8 digits, a Tally date, 1990 to today) and the company and GUID must
  match a company held here. Repeated marks are spent once (period-upload.json, across restarts). Flooding: at most one
  pass of a day's hold or the brake per 10 minutes per day (postedFreshLocked, :94-105); kept items expire after 10
  minutes and are dropped on an empty list, Pause, another link or GUID, a stopped company.
- **State growth.** pull.posted: one entry per posted read actually begun (never per hand-out), trimmed to a week and 500
  at every save (:143-160); in period-upload.json bounded the same way. pull.postedList: memory only, 10 minutes, see
  S2. liveSayOnce keys that carry the mark are bounded by its own 5,000-entry cap.
- **Logs and data leaving the computer.** Two new log lines: company name and day only, as the existing older-entries
  lines; the mark is never logged. Nothing new is sent to FinCom (the refusal and stop reports are the existing ones).
  postedLink hashes the configured cloud address and key with FNV-64 to notice a changed link; the hash stays in memory,
  is never logged, saved or sent (a non-cryptographic hash of a secret, used only for equality within the process).
- **Updates.** The update list and signature handling are unchanged (no file of them in the range).
- **AI.** None in the bridge.

## Findings

- **S1 (Medium, condition for the owner; not blocking): a cloud that marks every hand-out can take away the company's
  brake.** The brake (3 day stops of a company within an hour: its older days wait an hour) gives way to any day with a
  fresh mark, and each marked held day may be read once per 10 minutes. The per-day limit the notes state holds, but the
  per-company ceiling the brake gave against a misbehaving or compromised cloud does not: a test in a copy of bridge-go
  (not committed) had 3 held slow days of a braked company read 18 times in an hour (each stopped at 2 s) where 2.5.22
  read none. Every request keeps its 2 s stop, one in flight, the heavy tier's minute of quiet, the typing gate and
  postings first, and the shared retry schedule spaces stops further, so the effect is bounded Tally pauses while the
  person is not using it, not a hang. The bridge could bind the brake's give-way to a posting it made itself to that
  company a moment ago (the notes' own reason). Owner: accept the bound in writing for 2.5.23, or ask for that change.
- **S2 (Low): the keep list is bounded by time, not by count.** A cloud listing 30 new posted days at every beat while
  the person types holds up to about 600 kept days after 10 minutes (beats times the answer limit), all of companies held
  here; read one at a time under every gate afterwards. A count cap (the answer limit) would restore the old bound.
- **S3 (Low): a clock put back over an hour forgets spent marks** (postedTrimLocked drops entries dated ahead): a spent
  mark handed again is read once more, once per such clock change; never a loop.
- Note: period-upload.json's `posted` entries are loaded without a count limit and trimmed at the next save; the file is
  this user's own, as before.

## Builds and tests

- go vet passed for Linux and GOOS=windows GOARCH=amd64 (go1.24.7, in a copy of bridge-go; nothing built or run in the
  shared worktree); gofmt clean. The R2523, allow-list, R2516 and R2522 tests and the R2523 tests under the race
  detector: see the code review's Tests section. The full suite was not rerun here; the author's run at this head
  reported 1,404 passed, 0 failed.
- Not verified: anything on a real TallyPrime (no Tally here).
