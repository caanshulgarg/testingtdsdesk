# FinCom Bridge 2.5.25 – notes (branch next-fix-bridge-emp, from 2.5.24)

The version is 2.5.25 (util.go). **One new request to Tally, approved by the owner on 09-Dec-2026:
FinComEmployeeMaster**, so FinCom's Payroll page can create a payroll employee Tally does not have. It is on the
allow-list with its own id, pinned to its one builder, and **not yet measured** (its row says so until it is timed on
ZZ TEST against the 2 s rule, the test sheet's item 1). Every other row and request shape is 2.5.24's. The same rules
as before: no AI in the bridge, a request at most 2 s, one in flight, postings first, the typing gate, only this user's
own Tally, tally.ini never written. Use a test company with made-up names only.

## What changes

1. **The posting rule (post.go cannotSend) takes one more object: a COSTCENTRE, Create only**, exactly as FinCom's
   builder makes it (app/src/lib/tallyPayroll.js employeeMasterXml): its NAME attribute and ACTION="Create", then
   NAME.LIST with the same one NAME, an optional PARENT (the employee group), CATEGORY (the cost category) and
   FORPAYROLL Yes. Nothing else: no Alter, no Delete, no REMOTEID, no other field (PAN, date of joining, employee
   group flag), no other object type. Anything else is refused in plain words and nothing is sent.
2. **Its own request id, FinComEmployeeMaster** (employees2525.go): an Import Data request of the All Masters report
   carrying a cost centre is never the plain Import; it passes only as ONE such master in one TALLYMESSAGE, the
   company printable text, the whole request at most 8 KB. A voucher's COSTCENTREALLOCATIONS.LIST is not a cost centre
   master (a plain Import as before).
3. **Sent as a master, one request each**, as ledger masters always were (planImports, the posting job's queue): the
   job's postings in order, one Tally request in flight, the typing gate, the 2 s stop, the linked company's GUID.
4. **Reported per master as a ledger's is**: created (Tally's reply), or Tally's own line error (e.g. "Cost Centre
   '...' already exists!", refused by Tally, nothing altered).
5. **caps: ["payrollEmployees"]** in the heartbeat (body.caps; FinCom's cloud keeps it, server/tally-cloud capsOf) and
   in the local /status reply (status.caps), so FinCom switches the Create button on only for this bridge or later.

## Tests

r2525_test.go (the shape FinCom builds passes; Alter, Delete, other fields and other objects refused; one master a
request before the vouchers; the caps; created and "already exists" on the stand Tally, directly and as a job),
r2525version_test.go. Not built for release, not signed, not published.
