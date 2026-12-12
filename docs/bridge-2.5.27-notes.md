# FinCom Bridge 2.5.27 – notes (branch next-fix-exact-names, from 2.5.26)

The version is 2.5.27 (util.go). **No request added or changed**; the allow-list's table and its hash are 2.5.26's.
The owner's decision of 12-Dec-2026: "go ahead with the bridge fix for hidden names". The same rules as before: no AI
in the bridge, a request at most 2 s, one in flight, postings first, the typing gate, only this user's own Tally,
tally.ini never written. Use a test company with made-up names only.

## Why

Tally matches a master's name exactly. A name pasted into Tally from a spreadsheet can carry characters nobody sees:
Tally's own export of a hand-made Payroll voucher showed an employee as `Made Up Name&#13;&#10;` (a line break at the
end). The bridge read masters cleaned (control characters out, trimmed), so FinCom posted `Made Up Name` and Tally
answered "Cost Centre 'Made Up Name' does not exist!". A ledger, party, pay head, cost category or voucher type with a
hidden line break, tab, extra space, no-break space or the reserved-name marker failed the same way.

## What changes (bridge-go/exactnames2527.go)

1. **Kept.** From the answers the bridge already reads (no request added), each master's name exactly as Tally gave it
   is kept on this computer in `sync\<company>\exact-names.json`, by GUID: the payroll employees (FinComEmployees,
   whole), the other cost centres, cost categories and voucher types (the 2.5.19 books reads), the groups, and the
   ledgers and pay heads whose name differs from the cleaned one (the held ledger-list.json has the rest). FinCom's
   cloud copies, matching and display stay on the cleaned name. A payroll list read before 2.5.27 is read once more.
2. **Used at post time.** Before a posting is checked and sent (post.go invokeImport), each name in EMPLOYEENAME,
   PAYHEADNAME, LEDGERNAME, PARTYLEDGERNAME, CATEGORY, COSTCENTREALLOCATIONS.LIST NAME, VOUCHERTYPENAME / VCHTYPE and a
   new master's PARENT is written as Tally's exact name when the cleaned names match (case, white space and control
   characters folded) and **only one** master matches. Two that match once cleaned: the entry is refused in plain
   words, nothing guessed, nothing sent. A name with nothing hidden in Tally goes byte for byte as before. Control
   characters go as Tally exports them: `&#13;&#10;`, `&#9;`, `&#4;` (a no-break space as `&#160;`, as every character
   above U+007E since 2.5.24).
3. **The checks.** payrollVoucherShape (FinComPayrollImport) and the employee master's group and category take
   `&#4;`, `&#9;`, `&#10;`, `&#13;` (and a no-break space) inside a master's name and nowhere else: the narration, the
   amounts and every other element are held as before. The cost allocation check (costalloc2526.go) is unchanged.
4. **The warning.** The heartbeat and the local status reply carry `hiddenNames` (at most 100: company, kind, the name
   as shown, the name as in Tally; Tally's own reserved-name marker alone is not one), for FinCom's Payroll page: "In
   Tally, "Made Up Name" has a hidden line break at the end of its name. FinCom posts it exactly as Tally has it; to tidy
   it, retype the name in Tally (Alter › Employee)." Never blocking.

## After installing

The payroll list is read again at the bridge's next check after the update (no 30-minute wait), the other masters with
the next ledger round. Before posting again a month Tally refused, press **Read Tally's employees again** on FinCom's
Payroll page (or **Update now**), so the bridge holds Tally's exact names first.

## Review of 82b041be4 (F1-F7)

- F1: the first check after the update reads the payroll list at once, without the gap.
- F2: a name retyped in Tally is not kept stale: the counter moved while a kept employee name is hidden reads the list
  without the gap; voucher types and other cost centres are replaced whole at the end of a completed round only (a
  master deleted in Tally is dropped); Tally answering "does not exist" for a posting whose names were rewritten drops
  the kept payroll list and reads it again.
- F3: exact-names.json is read with its copy; one there but unreadable is never written over; written with its copy.
- F4: Tally's reserved-name marker alone does not change a name: sent byte for byte as before.
- F5: when one of the masters that match is exactly the name posted, the name is sent as posted (not refused).
- F6: the file carries the company's Tally GUID and is ignored for another company of the same name.
- F7: a cost centre allocation's NAME is found anywhere inside it; CATEGORY is rewritten only in a category entry or
  allocation (and in a new employee master).

## Tests

exactnames2527_test.go (a trailing CR LF, a tab, two spaces, a leading reserved-name marker and a no-break space all
posted as Tally's exact name, in the payroll voucher and the payroll journal's cost centres; a name two masters share
once cleaned refused; a ledger renamed clean in Tally no longer rewritten; the checks take escaped CR/LF in names and
nowhere else), exactreview2527_test.go (F1-F7), r2527version_test.go. Not built for release, not signed, not published.
