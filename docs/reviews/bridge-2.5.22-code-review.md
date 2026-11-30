# Code review: FinCom Bridge 2.5.22 (the beat says why per linked company; a heavy day's bands; no upload asked; a payroll entry keeps each employee's net)

Status: independently reviewed 30 Nov 2026 at 5956a01b9. READY, with one condition of the release paper (below,
C1) and Lows recorded; no blocker found in the code.

Range: e5a689f58..5956a01b9

2.5.21's bridge sources are e5a689f58 (the reviewed head of 2.5.21; its build commit a3b92296d changes no file under
bridge-go). The range holds two bridge commits, 46296d09b (skip, numbersWhy, addonSilent; bands with the day's list;
no "upload the Day Book" words) and 5956a01b9 (the payroll net), plus merges of staging-next that change no file under
bridge-go.

## What changed

- tell2522.go (new): the beat's skip and numbersWhy per company FinCom linked, codes only, from what the bridge holds
  (the company list, the light check's last result, the pick-ups, the slow marks). Only companies the cloud named
  (booksFrom with a day, kept 7 days; and the first days held in fincom-books-from.json); at most 50 each.
- addonsilent2522.go (new): addonSilent per linked company open in this user's own Tally, when the light check's
  voucher counter rose after the add-on's last line and no line came for 15 minutes. Its reason is read from the
  tally.ini step's results already held (tallyIniBeat, read only). recorder_live.go liveEmitFrom notes each add-on line.
- cloud.go: noteTellNamed on the beat answer; skip, numbersWhy, addonSilent in the beat body. startpoint.go: the light
  check's result noted (not when it gave way to a posting).
- daybands2519.go, daypull.go: the bands read and kept go with a banded day's list as "bands": [[from, to], ...], the
  last to null; reset at each band start, appended only after a band's rows are all inside it and of the day.
- Words only (bankdate, daypull, daystop2516, keep, keepauto, ledchanges, notices, pickack, reads, recorder_guids,
  recorder_resolve, renumber, slowco, recorder_live heldWhy): no "upload the Day Book"; no logic change.
- fastvch.go fastStrip (5956a01b9): in an entry whose pay heads the strip writes as ledger lines (wrote > 0), with
  every employee's AMOUNT readable, it keeps one CATEGORYENTRY.LIST per category with, per named employee,
  EMPLOYEENAME and AMOUNT exactly as Tally gives them (verbatim text). fastPayParty then synthesises ONE
  ALLLEDGERENTRIES line for PARTYLEDGERNAME, amount minus the nets' total, ISDEEMEDPOSITIVE by its sign, only when: the
  party is named and is not already a line (case-insensitive), no item entry, every own line's amount parses, the kept
  lines do not total zero, and the nets' total equals the shortfall to the paisa. Everything else strips as in 2.5.21.
- fastPayrollShape and one log line per payroll entry kept (fetchVouchersByMasterAsk): tag counts and "lines total
  zero: yes/no" only.
- The version is 2.5.22 (util.go); test version words changed.

## The bridge's rules, checked

- No AI in the bridge: none added.
- At most 2 s per request (payroll's 3 s unchanged: TestPayNet2522NoRequestChange checks recorderLimitMs <= 2000 and
  payrollLimitMs 3000), one in flight, postings first, the typing gate: invokeTally, the gates and the pace are
  untouched. Building the beat asks nothing of Tally (TestTell2522BeatMakesNoTallyRequest).
- Only the user's own Tally; no tally.ini written: no change to port finding, tallyini.go or any write path; addonSilent
  reads the tally.ini results already held. skip/numbersWhy name only companies the cloud linked; "otherLogin" was
  already a pick-up code the cloud received.
- No new or changed Tally request XML: no request builder, allowlist.go or requests file changed. The allow-list holds
  2.5.21's 54 requests; the table hash is 86bfeef4aa62... (r2522TableHash, TestAllowListUnchanged,
  TestPayNet2522NoRequestChange, TestEveryRequestOnList, TestUnknownRequestRefused, TestNoComputedFigure all passed).
  The three payroll fields are already in FinComVoucherBatch's FETCH; FinComVoucherObject's shape is unchanged.
  docs/tally-allowlist.md changed in its dated/decision lines only (sha256 now 85ff66d25fe86e7c...).
- No secrets or client data in logs: the new line carries a MasterID, tag names and counts only (checked with a made-up
  name holding digits, commas and XML's special characters: none of it in the line).
- The update list and signature handling: unchanged (no file of it in the range).

## The payroll change, in detail

Kept verbatim from Tally: CATEGORY, each EMPLOYEENAME and each EMPLOYEEENTRIES AMOUNT (text as given). Synthesised by
the bridge: the party's ALLLEDGERENTRIES line (name from PARTYLEDGERNAME, amount and sign computed); as before 2.5.22,
the pay-head lines and their cost centres are also the bridge's totals, not Tally's own lines. The synthesised line is
not marked as such in the body; the owner approved it, and it is the same line FinCom's Day Book readers (parse.js and
the browser's takeVoucher) already add for a payroll voucher.

Probed with made-up entries (a temporary test, not committed): two categories; one employee in two categories; the
payable already a line in other letter case; balanced through another ledger; no party; nets off by a paisa; paisa
rounding; a nameless employee; an all-zero (cancelled-like) slip. In every case either no line was added or exactly
one line made the entry total zero; never a second party line, never a line on an entry that already balanced.

Why a wrong line is unlikely: it is added only when the employees' nets explain the shortfall to the paisa. Tally's
EMPLOYEEENTRIES AMOUNT is the sum of that employee's pay heads in the voucher (the 7.1 captures, salary and PF), so on
a party-only slip the line is exactly what Tally posts to the party. On a PF/ESI-type slip the "net" is the employer's
contribution and the derived line is the contribution payable, which is again what Tally posts. Altered entries are
read whole as before; a cancelled slip has no amounts (nothing added); Optional slips are kept as Tally marks them.
Attendance vouchers carry no pay heads (wrote = 0): unchanged.

The cloud and the browser: parse.js reads the new body's party line as any line and ignores the nets (they are read
only inside its PAYHEADALLOCATIONS branch, which a stripped body never has). Both readers add a party line only when
the party is not already a line (namesKey), so no doubling even if a Day Book body (PAYHEADALLOCATIONS) is read.
tests/run_parse_payroll_net.mjs, run_parse_payroll.mjs, run_payroll_flex.mjs, run_parse_fast234.mjs and
run_parse_fast234_kinds.mjs all passed.

## The real failing shape (staging, structure only)

On staging the book f08dd3f3... has 7 month-end days marked by FinCom as not readable by itself; Tally counted 99
entries more than FinCom holds on them, and none of those days holds a payroll entry except one. The failed bodies are
not stored (tally_period_days keeps counts and GUIDs only; the recorder's held payroll lines keep an empty body), so
the exact XML could not be inspected. What is there agrees with the author's inference: for the one payroll entry the
add-on recorded (altered, held "its lines do not add up"), the add-on's ledger list (18 ledgers) does not include the
entry's party, while the Day Book copy of the same entry balances only with the party line its reader derives (one
category, no employee in two categories, cost centres equal to the pay-head lines). So the new strip should make that
entry balance; that the 99 are all this shape is not proven from the data.

## Tests

- go version go1.24.7 linux/amd64. go vet passed for Linux and Windows; gofmt -l shows nothing; go build passed for
  Linux and GOOS=windows GOARCH=amd64; go mod tidy -diff shows nothing.
- The full test binary was run in file-order thirds in parallel (-test.timeout 40m) at 5956a01b9: 1,394 tests, 1,392 passed, 2 skipped (TestShippedListSignedWithBuiltInKey, TestPostBench, as
  before), 0 failed.
- TestLedger255* and TestPay244EmployeesOnCounter with -count=5: all 55 runs passed (1,293 s).
- 250 employees: 271,710 bytes in, 136,230 kept, under 5 ms.

## Condition and notes for the owner

- C1 (condition, not a code defect): the party-only shape is inferred, not captured; every real TallyPrime capture in
  testdata (3.0, 5.1, 7.1) keeps the payable as its own line. Do the test sheet's payroll step (2.5.22 sheet, step 6)
  on a real Tally before handing the build out; if Tally's slip there keeps the payable line, the change only adds the
  nets.
- L1: a named employee's nets are kept, a nameless employee's are not, but the nameless net is in the party line: the
  kept nets then do not add up to the party line (the entry still totals zero, and correctly).
- L2: every payroll entry's body grows by its nets, also where Tally keeps the payable line (no line added there); a
  re-read of an unchanged entry after the upgrade gives a different body for the same AlterID.
- L3: the held words now promise that FinCom brings the day by itself; an entry held for its shape (lines the strip
  cannot keep) will be held again on each read, so the cloud's own end words ("could not read ... by itself") are what
  the person finally sees.
- L4: fastPayrollShape counts PARTYLEDGERNAME when the tag is present but empty.
