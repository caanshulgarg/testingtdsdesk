# FinCom Bridge 2.5.29 – notes (branch next-fix-exact-rewrite, from 2.5.28)

The version is 2.5.29 (util.go). **No request added or changed**; nothing new is asked of Tally. The allow-list's
table and its hash are 2.5.28's. The owner's decision of 15-Dec-2026: "Ok.. make it live". The same rules as before:
no AI in the bridge, a request at most 2 s, one in flight, postings first, the typing gate, only this user's own Tally,
tally.ini never written. Use made-up names only.

## Why

A payroll voucher was refused by Tally with "Cost Centre 'E6' does not exist" after an employee's name had been
retyped in Tally. The bridge still held the old spelling of that name (with or without a hidden character) from its
kept payroll list, so it kept sending a name Tally no longer had, and nothing in the log showed which names the
bridge had adjusted.

## What changes (bridge-go/exactnames2527.go, post.go, jobs.go; commits 9a2342770, 32f773fa7)

1. **One name per master, one to one.** Each master (employee, pay head, ledger and the rest) has one name in the
   bridge's list, the payroll list winning. A name in a posting is only ever rewritten to Tally's exact form of
   itself (the same name with its hidden line break, tab, extra space or reserved-name marker), never to another
   name, so no rewrite can put an absent employee into a voucher.
2. **Only the named employee refreshed after a refusal.** When Tally answers "'X' does not exist" for a name the
   bridge kept, that one name is dropped and the payroll list is read again at the next check; the entry can then
   post with the name as FinCom has it. This also happens when nothing was rewritten.
3. **The log lists every name adjusted.** Each entry whose names were rewritten gets a line "names sent as Tally has
   them: "from" → "to"", with hidden characters shown (\r\n, \t, \x04,  ), and each posting gets one line
   "exact names (company): ..." saying whether any name was rewritten.
4. **The same master named two ways.** When one entry names the same master two ways (say with and without a
   hidden space), both are sent as Tally's one name and the log says so; the entry is not refused (Tally takes both
   as one master).

## After installing

Nothing to do. A voucher Tally refused before because of a retyped employee can be posted again.

## Tests

exactfix_test.go (no name becomes an absent employee; a stale kept name after a retype; a plain kept name hidden in
Tally; one name per master; one to one; a whole posting end to end), exactreview2527_test.go, r2529version_test.go.
Not built for release, not signed, not published.
