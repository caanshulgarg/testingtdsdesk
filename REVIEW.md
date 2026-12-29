# Review: next-fix-posttests-1229 (6e919201e), five posting tests updated as stale

Independent review. No app code or test changed by this review.

## Summary

| Test | Verdict |
|---|---|
| tests/run_payroll_checking_stuck.mjs | **OK** (stronger than before) |
| tests/run_payroll_flow.py | **OK**, with one assertion that checks nothing (line 96) |
| tests/run_payroll_one_press.py | **OK** for the lines this commit changed. Section 10's first case rests on an **unrealistic fixture** from before this commit (worry b). It does not hide an app bug for data written since 9 Dec. |
| tests/run_bank_audit_fixes2.js | **OK** (the stub is fine; the "register not read" path has no test anywhere) |
| tests/run_freeze_speed.py | **OK / fair**, with a small caveat about how much the warm-up warms |

**No app bug is hidden.** None of the five changes lets a voucher go twice, go under a reused or retired id, or stay unsent with nothing said. Every cited commit exists and does what the test comment says it does.

### What I ran (staging-next + this commit, built with `python3 build.py && python3 build.py --react && (cd app && FINCOM_SHIP_BRIDGE=1 npm run build:test)`)

| Test | Result |
|---|---|
| run_payroll_checking_stuck.mjs | all passed |
| run_bank_audit_fixes2.js | all passed |
| run_payroll_flow.py | exit 0 (56 ok) |
| run_payroll_one_press.py | exit 0 (108 ok) |
| run_freeze_speed.py | exit 0 ("3. Purchase from the sidebar: the page drawn 2 times") |
| **Experiment:** run_payroll_one_press.py with only `said: "Tally's reply: created 0 of 1, exceptions 1"` added to part 2's result in STALE2 (scratch copy, deleted afterwards) | Section 10 case 1 **FAILS on purpose**: the app sends nothing and says "Tally set part 1 aside in its Import Exceptions … FinCom cannot tell what Tally said about it and does not send it again". That is the safe behaviour. See worry b. |

(Python Playwright 1.63.0 had to be pip-installed to match the browsers already in /opt/pw-browsers.)

---

## 1. tests/run_payroll_checking_stuck.mjs: OK

**Cited cause.** 4aaba78a6 ("no Update now, then Post holds"), 62e410ddf ("one fresh send of a set-aside part, only when numberable") and 745b24a48 ("a missing master … stays held") are the intended changes. In `payrollPost.js` `postOne` (~line 887-899), a reply where `madeNothing(x)` is true is settled as gone at once, with no day read. A reply with exceptions gets `excepted`, and with a missing master gets `missingMaster` through `sendMarksOf`. `parkedResendOk` (~line 535) then refuses to send a missing-master set-aside again ("FinCom does not send it again").

**Worry (a): is it right that the original flow now uses a plain refusal, and 5a adds the set-aside case? Yes.**
- The old fixture (`exceptions: 1, needsReview, accepted`) is now, by design, a copy **set aside** in Tally's Import Exceptions. Under 62e410ddf/745b24a48 the app must never send that month again in another shape. If it did and someone accepted the copy in Tally, the salary would be paid twice. So the old assertion ("the others go under a fresh id once the day is read") now describes forbidden behaviour, and it was correct to drop it.
- 5a (lines 148-157) checks that forbidden case at bridge 2.5.30 and 2.5.34: exactly one send, the second press sends nothing, the reason names Import Exceptions and "does not send it again", and part 1 is not retired. That is the owner rule, stated as an assertion.
- The rewritten main flow (line 149: `errors: 1`, no exceptions) is a refusal Tally kept no copy of. `parkedOf` and `exceptedOf` are both false, `madeNothing` is true, so the id is released at once. Sending the others straight away under a fresh id is the intended 4aaba78a6 behaviour.

**Weakened? No. It got stronger.**
- The removed "held id before day read" assertion described a route that no longer applies to a made-nothing reply. The held route for a reply that is unclear or unanswered is still covered by run_payroll_review (see the commit before this one).
- Line 164: "X kept waiting under its own part id" used `(employees || 0) >= 0`, which is always true. It now requires `heldBack.names` to include X.
- New line 171: three sends, three different ids, part 1's id never sent again, X never sent after being left out. That is the no-double-payment and no-reused-id rule as an assertion.
- Nothing is left silent: every refusal asserts on `r.why`, and the third press asserts `r.waiting` includes X.

## 2. tests/run_payroll_flow.py: OK (one assertion checks nothing)

**Cited cause.** 04202ce2c added the `outside` branch to `centreWords` (payrollPost.js ~line 399-404): a name Tally gives that was not in the voucher sent is described as a Tally setup problem, never "create the employee". The old `missing` fixture had Zed not in the voucher, so it now gets the new words by design. Adding Zed to `employees` (line 48) keeps the "create the employee" check honest. The new `outside` case (lines 49, 96-97) checks the new branch. This is a real gain, not a weakening.

**Bridge-checking line (285).** It now accepts either "Checking which computer will post…" or the settled reason with "Check again". 04202ce2c ("never stuck on Checking…") deliberately settles to that reason. Both are intended states, and both still require no Install link, no "update" wording and the press enabled. Fair. The settled words themselves are asserted in checking_stuck F6/F5.

**Nit, should be fixed separately.** Line 96: `… and "leaving them out again does not help" and "create the employee" not in …`. The middle term is a bare string, which is always true. It never checks `in W["outside"]`. As written, that phrase is not checked.

## 3. tests/run_payroll_one_press.py: OK for the change; fixture concern in section 10

**Cited cause.** 34126ae08 added the strict guard in `approveTallyPayroll` (payrollPost.js ~line 1435-1449): a retired part settled before `asideFrom` existed, with the cloud holding no answer from Tally, stops with "FinCom cannot tell what Tally said about it … never booked twice". Adding `asideFrom: 'none'` to part 1 (line 496) is exactly what `settleParts` now writes (line ~1207). The new `legacy: True` case (lines 511-516) checks the guard: nothing sent, said plainly. **This change adds coverage and weakens nothing.**

**Worry (b): part 2 has an exceptions message but no `said`. Does the month get remade under p3, and is that a double-booking risk?**
- What happens in the test: part 2's result (line 498) carries "created 0 of 1, exceptions 1" only in `msg`, plus `outcomeUnknown`. `madeNothing` returns false because of `outcomeUnknown`, so the part takes the day-read route. `settleParts` computes `exc0` from `r.said` only (line 1205), and `said` is undefined, so it writes `asideFrom: 'none'` and no `excepted`. The guard loop then skips it (line 1448), so part 2 counts as **not set aside** and the month is remade and posted under p3. That is what case 1 asserts.
- **For real data this cannot happen.** Every failed result path writes `said`: `resultOf` (line 780), `draftAnswer` in asstEntries.js (line 231), and the special cases at lines 848/864/867. No cloud migration writes payroll draft results. With a realistic `said`, `exc0` is true, part 2 is `excepted`, and `parkedResendOk` stops the month. **My scratch run confirmed this:** with `said` added, the app sent nothing and gave the set-aside words. So the app is safe. Only the fixture is unrealistic.
- **Remaining edge (app side, low likelihood, outside this commit).** `said` exists in `resultOf` only since b8c2f6f8c (2026-12-09). A part sent **before** 9 Dec, answered with exceptions, settled only now, and with no answer in the cloud for `partJob` to find would get the same treatment as the fixture: `asideFrom: 'none'`, then remade. Closing that would take an app change, so I did not make it: `settleParts`/the guard could fall back to `r.msg` (or treat a missing `said` as unknown) before writing `asideFrom: 'none'`. It is worth a check of production drafts from before 9 Dec, if any tallyPayroll parts were sent then.
- **Fixture.** It predates this commit (297de481f, 16 Dec). This commit did not introduce it, but it touched section 10 and kept the fixture as it was. Case 1's header says "no clean refusal", yet "exceptions 1" is exactly what the app now treats as set aside. Suggested follow-up (test only): give part 2 a realistic `said`. For case 1, use a reply that really is unclear and has no exceptions count (for example `said: "Tally did not answer for this voucher."`) so the remake is legitimate. Then add a case with an exceptions `said` and assert nothing is sent.

## 4. tests/run_bank_audit_fixes2.js: OK

**Cited cause.** 5528af5e1 moved `postBankToTally` into `PostRun.run(… postBankRun)`. It needs the lazy bank-decide part (`needPart("bankdecide", …)`) and the statement's account number, checked against the account's (`bankStmtCheck` and related). So the test now loads those functions by name, fixes the declaration regex to include `function*` generators, and gives the statement and account a matching account number (lines 37, 39). That is setup only. The assertions, "the line that adds up is posted, the two that do not are not sent" (one bad line never holds the batch) and the later suggestion and file-away checks, are **unchanged**.

**Worry (c): is stubbing `bankRegHold` as "read OK" acceptable? Yes.** The real `bankRegHold` (src/js/24-tally-bridge.js:1151) already returns true when `postRegReady` is not loaded, which is the case in this vm harness. The stub only avoids `render`/`toast` side effects. This test was never about the posting register. **Gap (pre-existing, not this commit):** nothing in tests/ checks the `bankRegHold` → false path ("register not read, nothing posted"). Only run_posted_marks.py touches `postRegReady`. Worth adding one assertion somewhere, because it is the BANK-02 guard against double posting.

## 5. tests/run_freeze_speed.py: OK / fair

**Cited cause.**
- 4a153c21a put "Didn't go through" in lazy chunks (parts/NotThrough.jsx and related). The first time a posting page is drawn, the chunk loads and the page draws again. That is a one-time cost per session, not a regression in Purchase's own drawing.
- 5528af5e1 requires a person to confirm the Tally company and the bank ledger before the press posts. `choiceConfirm(co, 'postTo', …)` and `choiceConfirm(co, 'bank:'+acctId, …)` (line 228) do what the owner would do once. Fair.

**Worry (d): weakening, or fair?** Fair. The limit stays at 2 (line 214), and the warm-up reproduces "after any earlier visit". **Caveat:** the warm-up is a full Purchase visit (lines 202-206), not just loading the NotThrough chunk. Whatever Purchase memoises in its own module state is also warm when the count runs. `S.bank = null` resets the bank data, but not necessarily other per-page caches. A narrower warm-up (load the NotThrough chunk directly, for example by importing that part, then go to Purchase) would measure only Purchase's drawings on a cold Purchase. The first-visit cost (4 drawings) is no longer measured anywhere. Acceptable for a performance test, and it has no bearing on posting safety.

## 6. tests/run_payroll_flex_ui.py (left unchanged): agree, rewrite or retire separately

It drives the payroll UI that 1eca3c7b2 replaced: 16 uses of `[data-pick=journal|tally]` and `[data-pick-payable]`, which no longer exist in the payroll screen (`data-step="map"` still exists but means something else now). It is not listed in tests/ci/tests.txt. run_payroll_redesign.py covers the new page. Checks in flex_ui that redesign does **not** obviously cover, and which are worth porting in the rewrite:
- the AI asked once, at most 3 rows, names masked, and not asked again for a saved layout;
- no sideways scroll on a 390 px phone;
- a bridge that is too old shows the install line and posts nothing (no `Bridge.post`);
- an employee Tally lacks is listed and nothing is posted;
- "Make the journal now".

Rewriting it separately is right. Folding it into this "stale tests" commit would have mixed a test rewrite with test refreshes.

---

**Not checked:** I did not run the full CI list. I ran each of the five changed tests once, plus one scratch experiment. I did not check production data for payroll drafts sent before 2026-12-09.
