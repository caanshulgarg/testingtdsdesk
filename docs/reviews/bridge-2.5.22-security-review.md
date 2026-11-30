# Security review: FinCom Bridge 2.5.22 (the beat says why per linked company; a heavy day's bands; no upload asked; a payroll entry keeps each employee's net)

Status: independently reviewed 30 Nov 2026 at 5956a01b9. READY; no blocking finding. Notes below.

Range: e5a689f58..5956a01b9

The repository is public: findings, if any, are described in general terms only, and no specifics are written here.

## What was checked

- **The local HTTP server.** No route added, changed or removed: server.go, jobs.go and accepted.go are unchanged in
  the range.
- **Requests to Tally.** No new or changed request XML and no new read. No request builder, allowlist.go or requests
  file changed; the allow-list has 2.5.21's 54 requests and the table hash stays 86bfeef4... (the pinning tests
  passed). The beat's new fields and the payroll nets are built from what the bridge already holds or already
  receives; TestTell2522BeatMakesNoTallyRequest counts the requests while the beat is built. The 2 s stop, payroll's
  3 s, one request in flight, postings first and the typing gate are untouched.
- **Other users' Tally and tally.ini.** No write path changed. addonSilent reads the tally.ini step's results the bridge
  already holds (tallyIniBeat, under its lock, read only). skip and numbersWhy name only companies FinCom's cloud itself
  linked to this bridge, as codes; that a linked company is open only in another login's Tally was already sent as the
  pick-up code otherLogin. Inputs from the cloud (booksFrom) are bounded: 200 read per answer, 1,000 held, names cut to
  200 characters, 50 per field sent.
- **Data leaving the computer.** The payroll body now also carries, per employee, the name and the net (and the cost
  category). Employee names were already sent: since 2.4.4 each pay-head line carries each employee as a cost centre
  with that employee's amount (2.5.21's body of the 7.1 salary capture already held 17 such names). The net is the sum
  of those amounts, so no new kind of data leaves; nothing else of an employee (PAN, bank, address, attendance) is
  kept, and the never-kept bank fields stay never kept. Size: 250 employees, 136,230 bytes kept (well under the 2 MB
  entry limit).
- **Logs.** One new line per payroll entry kept: a MasterID, tag names, counts and "lines total zero: yes/no". Checked
  with a made-up employee name holding digits, a comma, an ampersand and angle brackets, and a party name with digits:
  none of it appears in the line. The beat's new fields are not logged.
- **Input handling.** fastStrip writes the employee name, net and category as the escaped text Tally gave (no
  unescaping and re-writing), so no markup can be injected into the body; the synthesised party line uses the
  PARTYLEDGERNAME text the same way and an amount the bridge formats. An unreadable net keeps nothing new.
- **Updates.** The update list and signature handling are unchanged (no file of them in the range).
- **AI.** None in the bridge.
- **Builds and tests.** go vet passed for Linux and Windows; gofmt clean; go build passed for Linux and Windows; the full
  test binary at 5956a01b9: 1,392 passed, 2 skipped, 0 failed.

## Notes (not blockers)

- The synthesised party line is not marked as the bridge's in the body: FinCom's copy cannot tell it from a line Tally
  sent. It is the same line FinCom's Day Book readers already derive, and it is written only when the employees' nets
  explain the shortfall to the paisa.
- The heartbeat now tells FinCom, per linked company, whether it is open on another Windows login's Tally or on one
  whose owner Windows cannot tell. Codes only, linked companies only; worth keeping in mind for computers shared by
  several logins.
