# Code review: FinCom Bridge 2.5.35 (the beat's data folder is Tally's real data folder)

Range: eedb794f7..5e518e008

Reviewed: 18-Dec-2026, two independent review rounds of next-bridge-datafolder against origin/staging-next eedb794f7,
then the fixes. This note records the reviews' findings as the reviewers reported them to the coordinating session; the
reviewers' own probe files are in that session's scratchpad (probe/, chk2535/), not in the repo.

## What 2.5.35 does

- The beat's dataFolder is worked out from the tally.ini the bridge already locates for this login's Tally (ownIniOf)
  and the path of the running tally.exe (datafolder2535.go, ports.go myTallyFor), so migration 248's tally_post_place
  can confirm the linked data place. An absolute Data path is sent cleaned; "Data:" or a relative path only when every
  company of the same tally.ini's Load line is a folder there; anything not certain stays "Data:" (or "" when the text
  would read as a folder to the cloud).
- BridgeVersion 2.5.35; the notes, the test sheet, the allow-list lines, the release log row.

## Round 1: the independent review of e4e2e67a2 — FIX FIRST

Rules all held: nothing written, no new request to Tally, beat-only filesystem work. Items, all fixed in d033cc112:

1. recorder_live_test.go:1230 and release-check check 4 failed: the "First table" line named 2.5.34. Fixed: "allowed for
   2.5.35 by the owner's standing decision of 2026-10-06", the usual "(re-measured on 2026-12-18 for 2.5.35: ...)" line,
   no "16-Dec-2026" citation; r2534/r2535 version tests to match.
2. A stale folder for up to 5 minutes (myTallyFor's cache keyed by port only). Fixed: no cache of its own, worked out at
   every beat; a switched Tally on the same port reports its own folder at the next beat (test).
3. Weak evidence: a leftover digits-only folder beside tally.exe passed. Fixed: "Data:" or a relative value only when
   every company number of the same tally.ini's Load line is a folder in the resolved folder; no Load line: "Data:" (the
   name of Tally's company data file is not known for certain, so no file check is relied on).
4. VirtualStore: fixed, nothing relative is resolved from a VirtualStore ini, or for a tally.exe under Program Files
   that Windows may redirect (vsRule not triNo).
5. The ini edited after Tally started: fixed, "Data:" (an absolute path included).
6. A \\?\ exe path in the relative branch: unwrapped to the plain form.
7. Docs: migration 127's one-time adoption, 142 serving only that place and the two-places card explained in the notes;
   the ".. past the root" test comment corrected (the code returns "").
8. Tests: the beat end to end with "Data:" from made-up folders and a Load company; cases for 2 to 6.

## Round 2: the targeted check of d033cc112 — one gap

Everything else passed; the cost check was fine (the beat's cache lock gone, posting in its own goroutine). Fixed in
9f9eb69c7:

1. A \\?\C:\Program Files\... exe skipped the Program Files look. Fixed: plainLongPath (\\?\C:\... and
   \\?\UNC\server\share\...) in underProgramFiles, ownIniOf (the VirtualStore copy still found) and dataFolderFor; the
   probe's cases are tests (TestR2535LongPathAndTimes, TestR2535LongPathVirtualStore).
2. The safe choice: Tally's start time or the ini's save time not known: "Data:", an absolute path included.
3. release-check check 4 failed on staging-next too (its grep took every historical "allowed for X" clause). Fixed: it
   reads the exception from the current "First table:" line only; what it enforces for the current version is unchanged.
   release_check_test.sh's green 5 / red 14 (they named 2.5.2 and failed on staging-next) use the version that line
   names now; the self-test: all cases as expected.

## Checked

- **Requests.** None added, none of a new shape: the allow-list table and its hash as 2.5.34's (TestR2535Version).
- **Writes.** None: tally.ini is only read; the install folder is only looked at (one stat per Load company).
- **Own Tally only.** The folder comes from this login's own Tally program (isMine) and the ini ownIniOf finds for it.
- **The 2-second rule, one request in flight, postings first, the typing gate.** Untouched: no request is made.
- **No AI.**
- **Not reviewed independently:** the build itself (bridge-go/build.sh at 9f9eb69c7) and the docs-only commits after
  9f9eb69c7 (this note, the notes' build line, the test sheet's hash, the release log row).

## Targeted check of the commits after 9f9eb69c7 (19-Dec-2026, by the releasing session, not independent)

The range was extended from 9f9eb69c7 to 5e518e008 by the coordinating session's decision under the owner's standing
"when the fix is ready, make it live" (not the owner's own words). What the extension holds, checked here:

- **4c722d976** (the reviews' notes): outside docs/ only file moves. `git show -M --stat --summary 4c722d976` gives three
  100% renames, assets-test/bridge-go/FinComBridge-2.5.34.exe, FinComBridge-Setup-2.5.34.exe and its .sha256 to
  assets-test/bridge-go-old/, no content change. Their sha256 still equal 2.5.34's published list (f3981f38..., def7300d...).
- **0c0f05e2c** (merge of origin/staging-next b847bf479): server/ml-nightly/*, migration-249-ml-nightly.sql,
  tests/run_ml_nightly.py, tests/ci/manual.txt, docs/ml/ml-plan.md. No bridge file; not part of this review.
- **5e518e008**: release-check.sh reads GO_TEST_TIMEOUT from the environment, 40m when not set (this machine runs the
  full suite in about 44 minutes); the suite still runs in full and must pass. release_check_test.sh's pin accepts the
  line; the self-test: all cases as expected.
- `git diff 9f9eb69c7 5e518e008 -- bridge-go ':!bridge-go/*.sh'` is empty: the program built from 9f9eb69c7 is the
  program of this range.
- **The build commit** (after this note): only build output and file moves. Checked hash by hash against the build of
  9f9eb69c7 (bridge-go/dist): FinComBridge-2.5.35.exe 96b72b47173af199b0a729626ab461ce4e2598e35992a5176de209c16fdfc3a0,
  FinComBridge-Setup-2.5.35.exe 85a87d686f080e9930a7f96bbd7368cdeaed591f53074bc06e3efc8144c60739, latest.json byte-equal
  to dist/latest.json; assets-test/bridge-go-old/latest-2.5.34.json is 2.5.34's list as published.
