# FinCom Bridge 2.5.26 – notes (branch next-fix-payroll-xml, from 2.5.25)

The version is 2.5.26 (util.go). **No request added. One request's shape changed: FinComPayrollImport**, the Tally
Payroll voucher, which Tally had refused every time ("created 0 of 1, exceptions 1: Cost Centre '<employee>' does not
exist!", for an employee Tally has). The owner approved changing the voucher's XML on 11-Dec-2026. Its row on the
allow-list stays **not yet measured** until it is timed on ZZ TEST against the 2 s rule (the test sheet's item 1).
Every other row and request shape is 2.5.25's. The same rules as before: no AI in the bridge, a request at most 2 s,
one in flight, postings first, the typing gate, only this user's own Tally, tally.ini never written. Use a test
company with made-up names only.

## What changes

1. **The payroll voucher (payrollimport.go payrollVoucherShape; FinCom's builder app/src/lib/tallyPayroll.js
   payrollVoucherXml and its JavaScript twin validatePayrollXml)** now has the shape of Tally's own export of a
   hand-made Payroll voucher (Pay Slip view):
   - the salary payable ledger is the voucher's party, **PARTYLEDGERNAME** (the pay slip's "Account");
   - the pay slip flags **VCHENTRYMODE** Payslip, **ASPAYSLIP** Yes and ISCOSTCENTRE No after PERSISTEDVIEW;
   - each employee carries **EMPLOYEESORTORDER** (1, 2, 3 ... in the voucher's order) and each pay head
     **PAYHEADSORTORDER** (1, 2, 3 ... in the employee's order: earnings, then TDS, PT, PF, ESI and other deductions),
     numbered as Tally's export numbers them;
   - **no ledger line**: the earlier ALLLEDGERENTRIES.LIST with the net to the salary payable is gone (Tally's export
     has an empty LEDGERENTRIES.LIST; Tally makes the ledger side from the pay heads).
   Held as strictly as before: one VOUCHER, Create only, no REMOTEID, exactly these elements in this order, each sort
   order its place, every amount two decimals, an employee's AMOUNT the sum of their pay heads and below zero, the
   month's net at most 10 digits of rupees. The 2.5.25 shape is refused now (never both).
2. **A journal's lines split by employee (costalloc2526.go, in post.go cannotSend)**: FinCom's payroll journal now
   carries, on each line to a ledger of Tally's payroll, a **CATEGORYALLOCATIONS.LIST** (the cost category) with one
   COSTCENTREALLOCATIONS.LIST per employee, as Tally keeps such lines. The bridge sends such a voucher only when each
   category's centres are named, non-zero, signed as the line and add up to the line to the paisa (Tally's own rule:
   "Cost Break-up Total does not match for ledger"); else it is refused in plain words and nothing is sent. A voucher
   with no split is untouched. This is the plain Import, no request or shape added.

## Tests

payroll2518_test.go (the new shape passes; a ledger line, no party, other flags, wrong or missing sort orders refused;
100 employees of 50 pay heads still fit), costalloc2526_test.go (FinCom's journal fixture passes; a split a paisa
short, of the other sign, nought, unnamed, outside its line or category refused), r2526version_test.go. Not built for
release, not signed, not published.
