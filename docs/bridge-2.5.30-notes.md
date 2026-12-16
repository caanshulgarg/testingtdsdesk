# FinCom Bridge 2.5.30 – notes (branch next-payroll-xml, from 2.5.29)

The version is 2.5.30 (util.go). **No request added.** One request's shape changed: FinComPayrollImport, the Tally
Payroll voucher. Its allow-list row stays "not yet measured" until it is timed on ZZ TEST against the 2 s rule (the
test sheet, item 1). Every other row and request shape is 2.5.29's. The same rules as before: no AI in the bridge, a
request at most 2 s, one in flight, postings first, the typing gate, only this user's own Tally, tally.ini never
written. Use made-up names only.

## Why

Tally never accepted a FinCom payroll voucher. Every one sent in 2.5.26's shape (no ledger line at all) came back
"created 0 of 1, exceptions 1" with no LINEERROR, although every employee and pay head named existed in Tally.

The one payroll voucher Tally is known to have taken by XML import is the test harness's own: tally-versions
.github/tally-spike/payrollv.ps1, PayslipXml, accepted on TallyPrime 3.0, 5.1 and 7.1 and read back as PR-NOV and PR-DEC
("payroll by XML (PaySlip form)"; bridge-go/testdata/payroll244). It is 2.5.26's voucher plus one ledger line, the
salary payable's, with the header in a slightly different order.

## What changes (bridge-go/payrollimport.go payrollVoucherShape; app/src/lib/tallyPayroll.js)

1. **The salary payable's party line.** One LEDGERENTRIES.LIST before CATEGORYENTRY.LIST: LEDGERNAME exactly as
   PARTYLEDGERNAME, ISDEEMEDPOSITIVE No, ISPARTYLEDGER Yes, AMOUNT the net (minus the sum of the employees' AMOUNTs),
   checked to the paisa. Exactly one: no other ledger line (no ALLLEDGERENTRIES.LIST, no pay head's line), none after
   the employees. Tally makes the pay heads' ledger lines itself, as it did for PR-NOV.
2. **The header in the order Tally took.** DATE, EFFECTIVEDATE, VOUCHERTYPENAME, PARTYLEDGERNAME, PERSISTEDVIEW,
   ASPAYSLIP, VCHENTRYMODE, NARRATION; ISCOSTCENTRE is no longer sent (PR-NOV had none). No VOUCHERNUMBER: PR-NOV
   carried one because the harness numbered its test vouchers by hand; nothing in the capture shows Tally needs it,
   so Tally numbers the voucher as its voucher type says.
3. Exact names (2.5.27, 2.5.29): the party line's LEDGERNAME is rewritten exactly as PARTYLEDGERNAME is, so the two
   always agree.

A 2.5.26 to 2.5.29 bridge refuses the new voucher before it reaches Tally ("the payroll posting is not one payroll
voucher"); FinCom says "Install FinCom Bridge 2.5.30 from the Tally page, then press Post again". FinCom needs 2.5.30
to post a Tally Payroll voucher.

## After installing

Press Post again on the Payroll page (or Approve the month in Daily Check). Nothing else to do.

## Tests

payroll2518_test.go (the shape: the golden voucher tests/fixtures/payroll_voucher.xml taken; no party line, two,
another ledger, a pay head's line, ALLLEDGERENTRIES, a paisa off, rounded, after the category, VOUCHERNUMBER and
2.5.26's header refused), exactnames2527_test.go (the party line rewritten with the party), r2530version_test.go.
