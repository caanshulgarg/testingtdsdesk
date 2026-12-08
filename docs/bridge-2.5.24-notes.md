# FinCom Bridge 2.5.24 – notes (branch next-fix-bridge4, from 2.5.23)

The version is 2.5.24 (util.go). **No new request to Tally**: the allow-list holds the same requests as 2.5.23, and its
table and hash are unchanged (86bfeef4...; the stock row keeps "unchanged in 2.5.21"); only the decision and dated lines
name 2.5.24, by the owner's standing decision of 2026-10-06. Only the text, its encoding and the bridge's own matching
inside existing requests change. The same rules as before: no AI in the bridge, a request at most 2 s, one in flight,
postings first, the typing gate, only this user's own Tally, tally.ini never written (another user's or a shared one
least of all). Use a test company with made-up entries only.

## What changes (the owner's approval of 08-Dec-2026)

1. **Fewer Tally reads after a posting.** Every voucher FinCom sends carries REMOTEID "FinCom-<id>" (bills and sales
   "FinCom-<alnum>", bank lines "FinCom-<x>-<y>"), and Tally keeps the REMOTEID as the voucher's GUID. The recorder
   skipped reading back a FinCom import only when its GUID was the company's GUID and the MasterID in hex, so each new
   FinCom voucher's body was asked of Tally again. Now the REMOTEID of each voucher is kept on this computer's record
   (posted-ids.json, "remoteId") before the request goes (sendImport, with the record's own note), and an imported
   voucher whose GUID is exactly the REMOTEID this bridge sent with that FinCom id, to that company, is not asked
   (recorder_live.go, accepted.go sentRemoteIs). A GUID "FinCom-..." this bridge did not send (another computer's, or
   typed by someone), or one other than the one sent with that FinCom id, is read from Tally as before. The 2 s stop,
   one request in flight and postings first are untouched: this only removes requests.
2. **Names with special letters reach Tally as spelt.** Tally reads a UTF-8 request body in its Windows code page, so
   "É" (C3 89) arrived as "Ã‰" and a payroll voucher naming such an employee, pay head or ledger was refused. Every
   UTF-8 request now goes with each character above U+007E as an XML numeric character reference &#N; (tally.go
   tallyASCII, in tallyBody), the page's own rule (xesc): plain ASCII on the wire, Tally's exact spelling, never NFC on
   output (NFC is for matching only). A request already ASCII (FinCom's vouchers, every plain name) is sent byte for
   byte as before; the allow-list and its pins check the request's text before this, unchanged. The payroll pin
   (FinComPayrollImport) is unchanged: FinCom's payroll builder keeps its own escaping and the bridge encodes on the
   way out. The UTF-16 setting (TallyRequestUTF16) is unchanged.
3. **Company names with special letters match.** The company FinCom asks for is matched against the companies open in
   Tally by one rule on both sides (names2524.go nameFold, used by companyKey): XML entities and numeric references
   decoded, NFC, case-folded, white space collapsed. "D&#233;cor &amp;  co." is "Décor & Co."; what is sent to Tally is
   still Tally's own spelling (tallyCo), never the key. Two Tally companies that are one name by the rule are still
   ambiguous (nothing chosen). A plain ASCII name without "&" keeps exactly its old key (no key kept on disk changes).
4. **The duplicate check's party.** The duplicate check (dupcheck.go) looks for FinCom's tag first (unchanged); its
   fallback (amount, date, bill number) now always takes the party into account (sameParty): both name a party ledger:
   the same party; one only: that party among the other's ledger lines; neither (a bank line without PARTYLEDGERNAME):
   the same ledgers. Names are compared by the rule of 3 (foldName). Two parties with the same amount and date are no
   longer one entry, and one party's double is not missed for another spelling of its name.

## Not changed

No request added or changed in kind; no new field read or kept; tally.ini never written; the typing gate, Pause and the
2 s stop as before. Not built, not signed, not published.
