// The allow-list of requests to Tally (plan item 7). Every request the bridge may send to Tally has an id (the
// collection's ID, the report's name, or "Import" for every posting and deletion) and is on this fixed table with its
// purpose and the worst-case seconds measured on ZZ BIG TEST (0: not yet measured) with the date measured. invokeTally
// refuses any request whose id is not here before anything is sent. A measure-only id is sent only while the measuring
// tool runs.
//
// The table, with each request's shape (a fingerprint of the request as its builder makes it), is kept in
// docs/tally-allowlist.md; TestAllowListUnchanged fails when the two differ, so a new or changed request needs a new
// measurement (and a new row in the doc) before it can be built.
package main

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"sort"
	"strings"
	"sync/atomic"
)

type allowedReq struct {
	purpose     string
	maxSec      float64 // worst case measured on ZZ BIG TEST; 0 = not yet measured
	measuredOn  string  // yyyy-mm-dd of that measurement; "" = not yet
	measureOnly bool    // sent only by the measuring tool (Measure Tally, for FinCom support)
	aux         []string
}

// the ids allowed, and why
var tallyAllowList = map[string]allowedReq{
	"TDSDeskCompanies": {purpose: "the companies loaded in Tally (name, books' period, GUID; 2.5.0: BOOKSFROM, the books' beginning, the ledger reads' period)", maxSec: 0.024,
		measuredOn: "2026-10-30 (2.5.0, real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode g250, run 41016133667: 24 ms worst (6.2, 7.1))"},
	"TDSDeskCompanyInfo": {purpose: "one company's GSTIN and PAN, once when it is first seen", aux: []string{"TDSDeskUnused"}},
	"FinComCompany":      {purpose: "the company check: one company's name, GUID and highest AlterIDs (also the small check after a timeout)"},
	cnReportID:           {purpose: "the company's change numbers (2.2.0, form b): a report over the one company, its name, GUID, AltVchId and AltMstId", aux: []string{"FinComCNCos"}},
	"FinComFree":         {purpose: "the small check after a timeout when no company is named: the companies' names and GUIDs"},
	"Day Book":           {purpose: "the day book of one company for one month at most (Update now, the nightly run, a FinCom read)"},
	"TDSDeskVchHeads":    {purpose: "voucher heads (Optional ones too) of one company for one month at most, no ledger lines"},
	"TDSDeskKeepList":    {purpose: "one month's entries as GUID, AlterID and date only (the copy's check)"},
	ledListID: {purpose: "the ledger list, 2,000 MasterIDs a request at most, stored master fields only (2.3.1: the party's deductee type too; 2.4.3: a TDS ledger's nature of payment, a party's special rate and lower-deduction certificates; 2.4.4: a pay head's PAYTYPE, PAYSTATTYPE, ITCOMPONENT, FORPAYROLL) (2.5.0, the owner's decision of 30-Oct-2026: the books' first year as the period, SVFROMDATE = the company's BOOKSFROM and SVTODATE a year on less a day, TYPE=\"Date\", so the stored OPENINGBALANCE comes as at the books' beginning; never sent undated; 2.5.13, the owner's decision of 10-Nov-2026: FinCom's first day of the book when Tally gives no BOOKSFROM, and with no first day known anywhere the first day of the current financial year, that round's openings not sent)", maxSec: 0.28,
		measuredOn: "2026-10-12 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode paym, run 38263695475, at 20,000 ledgers and 2,000 employees: a chunk of 2,000 MasterIDs 278 ms worst (3.0), the same chunk with 2.4.3's fields 218 ms; 2.4.3's tdsm runs 38164963591 and 38187902681: 316 ms worst with 2.4.3's fields); 2026-10-30 (2.5.0, the request with the books' first year, real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode g250, run 41016133667, the Gateway's period and date in a later year: 94-96 chunks of 5 MasterIDs as the bridge read them 32 ms worst (7.1), the 2,000-MasterID chunk 9.3 ms, every opening as at the books' beginning; the undated 20,000-ledger worst above kept as the worst case)"},
	// 2.3.1 (the owner's decision of 06-Oct-2026, masters): the ledgers changed since the master counter last moved, and
	// one ledger an entry names that FinCom does not have (ledchanges.go)
	ledChangesID: {purpose: "the ledgers created or altered since Tally's master counter last moved (2.3.1): AlterID above the last number, 200 AlterIDs a request at most, the ledger list's stored master fields only (2.5.0, the owner's decision of 30-Oct-2026: the books' first year as the period, SVFROMDATE = the company's BOOKSFROM and SVTODATE a year on less a day, TYPE=\"Date\", so the stored OPENINGBALANCE comes as at the books' beginning; never sent undated)", maxSec: 0.24,
		measuredOn: "2026-10-12 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode paym, run 38263695475, at 20,000 ledgers and 2,000 employees: every window of 200 AlterIDs, 237 ms worst (3.0)); 2026-10-30 (2.5.0, the request with the books' first year, real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode g250, run 41016133667, the Gateway's period and date in a later year: one window of AlterIDs 7.1 ms worst (7.1); the undated 20,000-ledger worst above kept as the worst case)"},
	ledByNameID: {purpose: "one ledger an entry uses that FinCom does not have, by its name (2.3.1), fetched before the entry is applied: the ledger list's stored master fields only (2.5.0, the owner's decision of 30-Oct-2026: the books' first year as the period, SVFROMDATE = the company's BOOKSFROM and SVTODATE a year on less a day, TYPE=\"Date\", so the stored OPENINGBALANCE comes as at the books' beginning; never sent undated)", maxSec: 0.038,
		measuredOn: "2026-10-12 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode paym, run 38263695475, at 20,000 ledgers and 2,000 employees: 38 ms worst (3.0)); 2026-10-30 (2.5.0, the request with the books' first year, real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode g250, run 41016133667, the Gateway's period and date in a later year: one ledger by its name 7.0 ms worst (7.1); the undated 20,000-ledger worst above kept as the worst case)"},
	grpListID: {purpose: "the group list, stored master fields only"},
	// 2.4.3 (the owner's approval of 11-Oct-2026, (b)): the natures of payment (tdsnatures.go)
	natListID: {purpose: "the TDS natures of payment (2.4.3): Tally's TDSRate masters, each one's section, rates and thresholds by the date they apply from, 5,000 MasterIDs a request at most, stored master fields only", maxSec: 0.006,
		measuredOn: "2026-10-12 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode tdsm, runs 38164963591 and 38187902681: 5.6 ms worst (4.1))"},
	// 2.4.4 (the owner's decision of 12-Oct-2026, item 1): the payroll's employees (payroll.go)
	empListID: {purpose: "the payroll's employees (2.4.4): Tally's Cost Centre masters, 2,000 MasterIDs a request at most, exactly GUID, MASTERID, ALTERID, NAME, PARENT, CATEGORY, FORPAYROLL, ISEMPLOYEEGROUP, PANNUMBER, DATEOFJOIN, DEACTIVATIONDATE, DESIGNATION (stored master fields only, no period); only payroll rows kept, every other cost centre dropped before anything is logged, stored or sent; read again when Tally's master counter moves", maxSec: 0.17,
		measuredOn: "2026-10-12 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode paym, run 38263695475, at 20,000 ledgers and 2,000 employees: every chunk of 2,000 MasterIDs and the open end, 163 ms worst (3.0), the chunk with all 2,000 employees 1.55 MB)"},
	// 2.4.5 (the owner's approval of 21-Oct-2026, ROUND 102): one day's entry heads for a period the person chose (F1, and
	// F2 one voucher type at a time when F1 is stopped at 2 s), and the ledger count for the step-5 bar (F3); daypull.go, ledcount.go
	dayHeadsID: {purpose: "older entries for a period the person chose in FinCom (2.4.5), on a computer whose owner switched it on: the entry heads (GUID, MasterID, AlterID, date) of ONE day FinCom listed (SVFROMDATE = SVTODATE), each then asked by FinComVoucherObject; a day's list stopped at 2 s, or Tally's window held 2 s, stops the period for that company (ROUND 103; the by-type form is no longer sent); also the tray's read-only old-days test (a person's: three days of a past month); idle only, postings first, never the Day Book" + dayHeadsRangeWords + dayHeadsRangeWords2541, maxSec: 1.08,
		measuredOn: "2026-10-21 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode dbbig, run 39542962661, at 30,009 entries: one day of 2,216 entries 376 ms worst (7.1); one voucher type of that day, 503 Purchase entries, 1,080 ms worst (4.1); window blocked 0.79 s at most)"},
	// 2.4.9 (the owner's approval of 29-Oct-2026, docs/bridge-2.4.9-forms-for-owner.md): up to 100 older entries of ONE day
	// in one request (batch249.go)
	vchBatchID: {purpose: "older entries for a period the person chose in FinCom (2.4.9), on a computer whose owner switched it on, idle only: up to 100 entries of ONE day FinCom listed (SVFROMDATE = SVTODATE) in one request, by a run of that day's MasterIDs (a..b) or a list of them, after that day's FinComDayHeads; FETCH exactly FinComVoucherObject's approved fields, the ledger lines also under LEDGERENTRIES (an entry with items keeps those, any other its ALLLEDGERENTRIES), then FinComVoucherObject's strip (only approved fields kept, before anything is logged, stored or sent); payroll entries one by one; a group stopped at 2 s asked again in halves, then the day one by one; Tally's window held 2 s stops the period for that company", maxSec: 1.41,
		measuredOn: "2026-10-28 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode batch, run 40750991113, at 30,021 and 100,021 entries: 100 entries of a day of up to 2,216 entries 945 ms worst (4.1), of a day of 7,601 entries 1,405 ms worst (6.2), window held 1.35 s at most; exactly the entries asked in 6,280 requests; every kept field identical to FinComVoucherObject's on 150 of 150 entries a release)"},
	ledIdsID: {purpose: "the ledger count for Connect Tally's step-5 bar (2.4.5): the ledgers' MasterIDs only, the rows counted (no computed figure); in chunks of 2,000 MasterIDs when the one request is stopped at 2 s", maxSec: 0.41,
		measuredOn: "2026-10-21 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode dbbig, run 39542962661: 50,000 ledgers in one request 405 ms worst (3.0), each chunk of 2,000 MasterIDs 107 ms worst; exact on every release)"},
	// 2.5.2 (the owner's decision of 30-Oct-2026, "1"): the stock for the period a person chose, only on that person's click
	// of "Bring stock from Tally" / "Ask Tally again" in FinCom (stock.go)
	stockID: {purpose: "the stock for the period a person chose (2.5.2): Tally's Group collection, the reserved group Stock-in-Hand only (FILTERS $ReservedName), NAME, OPENINGBALANCE and CLOSINGBALANCE with SVFROMDATE / SVTODATE (yyyymmdd TYPE=\"Date\") the period; sent ONLY on a person's click in FinCom (no background read, no schedule, no retry), at most once per company and period (the answer kept; Ask Tally again asks once more), one request in flight, postings first, stopped at 2 s; over 2 s or Tally's window held 2 s: that company is not asked again until the next click, and FinCom says so; 2.5.2 allowed by the owner's decision of 2026-10-30 (person's click only; unchanged in 2.5.21)", maxSec: 2.37,
		measuredOn: "2026-10-30 (real TallyPrime 3.0 and 7.1; tally-versions mode stockp, run 41009967960 (tally-versions 51fe89998, results 960d5b047), 4,000 items with godowns and batches, 32,000 entries over two years: a period's first ask 1.37 s worst, window held 0.97 s; the first request after Tally started 2.37 s, window held 2.05 s (the bridge stops it at 2 s and says so); asked again 2 ms; the opening and closing equal Tally's per-item total for every period)"},
	"TDSDeskLedgers":    {purpose: "ledger masters for FinCom's /ledgers, 2,000 MasterIDs a request at most, stored fields only"},
	"TDSDeskGroups":     {purpose: "groups for FinCom's /ledgers (name, parent, GUID)"},
	"TDSDeskNames":      {purpose: "ledger names and groups, 2,000 MasterIDs a request at most"},
	"TDSDeskGroupNames": {purpose: "group names and parents"},
	dupCheckID:          {purpose: "the duplicate check before a posting: one date's entries (for one party)", aux: nil},
	tagCheckID:          {purpose: "the FinCom id check: one date's entries, heads and narration only"},
	masterCheckID:       {purpose: "the posting read-back by Tally's voucher id (LASTVCHID): one month's entries filtered to that one MasterID, heads and narration only"},
	"Import":            {purpose: "a posting or a deletion (Import Data)"},
	payrollImportID:     {purpose: "a month's salary as one Tally payroll voucher (Import Data; owner approved 22-Nov-2026)"},
	employeeImportID:    {purpose: "a payroll employee created: ONE Cost Centre master, Create only, with only its name, employee group, cost category and For payroll Yes (Import Data, All Masters; owner approved 09-Dec-2026)"},
	// fix in place (the owner's approval of 23-Nov-2026, findings/fix-in-place-plan.md section 2.3; fixalter.go)
	fixVoucherID:   {purpose: "fix in place: ONE existing voucher altered by its GUID, its date and type as read, only its number, place of supply or party GSTIN (Import Data; owner approved 23-Nov-2026)"},
	fixLedgerID:    {purpose: "fix in place: ONE existing ledger altered by its name, only its GST registration (GSTIN and its state) or its PAN (Import Data; owner approved 23-Nov-2026)"},
	sliceID:        {purpose: "the recorder's source C (2.2.0, off by default): one month's entries above an AlterID as GUID, MasterID, AlterID and date, in the date form the read test kept"},
	datesProbeID:   {purpose: "measure (the read test): one past-year month's entries as GUID, MasterID, AlterID and date, in each date form", measureOnly: true},
	editLogProbeID: {purpose: "measure (the read test): one entry by MasterID with its edit-log sub-collection (candidate names)", measureOnly: true},
	// next-fastfetch (the owner's approval of 07-Oct-2026 and decision of 08-Oct-2026): replaces FinComVoucherByMaster
	vchObjectID: {purpose: "the entry request (next-fastfetch, replacing FinComVoucherByMaster): ONE voucher by its MasterID, Tally's object export ID:<MasterID> (keyed: it does not read every voucher of the company), its FETCHLIST the approved fields of FinComVoucherByMaster; Tally sends the whole voucher and the bridge keeps exactly those fields (ledger lines as ALLLEDGERENTRIES), dropping the rest before anything is logged, stored or sent; read only, no period; stopped at 2 s, a payroll voucher's at 3 s (2.4.4, the owner's decision of 12-Oct-2026)" + vchObjectWords2536, maxSec: 2.2,
		measuredOn: "2026-10-12 (real TallyPrime 3.0, 4.1, 5.1, 6.2, 7.1; tally-versions mode paym, run 38263695475: a payroll entry of 500 employees, 2,189 ms worst (6.2), under its 3 s; push-design runs 37718386662 and 37747408916 (2026-10-08): 9-23 ms median, 61 ms worst for an ordinary entry at 4,000-100,000 vouchers, 1.7 s worst for a 500-item invoice)"},
	vchByNumberID:        {purpose: "the recorder's new entry (2.2.1): one entry by its voucher type and number, the line's own date as the period, the body fetch's fields (2.3.1: the whole entry, as the body fetch)"},
	"FinComMeasureB":     {purpose: "measure: entries above an AlterID over the year", measureOnly: true},
	"FinComMeasureC":     {purpose: "measure: entries above an AlterID, one month", measureOnly: true},
	"FinComMeasureYear":  {purpose: "measure: the year's entries, dates only", measureOnly: true},
	"FinComMeasureD":     {purpose: "measure: one month's GUIDs only", measureOnly: true},
	"FinComMeasureE":     {purpose: "measure: one entry by its AlterID", measureOnly: true},
	"FinComMeasureNames": {purpose: "measure: every ledger's name", measureOnly: true},
	"FinComMeasureLedF":  {purpose: "measure: one ledger's master fields", measureOnly: true},
	"FinComMeasureLedO":  {purpose: "measure: one ledger's stored opening (the field, no period)", measureOnly: true},
	"FinComSnapshot":     {purpose: "measure: one month's entries as GUID, AlterID, date, type and number", measureOnly: true},
	// 2.2.3 (the owner's request, 05-Oct-2026): "Test fetching an entry" (fetchtest.go), the forms of
	// docs/diagnostics/2.2.2-fetch-check.ps1 for one voucher, a person's tray item only
	// 2.3.4 (the owner, 08-Oct-2026): forms A and C removed; B, D, E and F as before (their purposes name the 2.2.2 requests they vary)
	fetchTestB: {purpose: "measure (Test fetching an entry): form B, the 2.2.2 by-number entry request with plain quote marks in the filter", measureOnly: true},
	fetchTestD: {purpose: "measure (Test fetching an entry): form D, the 2.2.2 by-MasterID entry request with no dates", measureOnly: true},
	fetchTestE: {purpose: "measure (Test fetching an entry): form E, the 2.2.2 by-MasterID entry request with the dates as d-MMM-yyyy TYPE=Date", measureOnly: true},
	fetchTestF: {purpose: "measure (Test fetching an entry): form F, form B with no dates", measureOnly: true},
}

// 2.5.36: the entry request's row says what its FETCHLIST gained (fastvch.go liveKeepExp2536)
const vchObjectWords2536 = "; 2.5.36: three fields at the FETCHLIST's end, ALLINVENTORYENTRIES.EXPENSEALLOCATIONS.LEDGERNAME, .AMOUNT and .ISDEEMEDPOSITIVE, " +
	"read only as the entry's ledger lines, allowed for 2.5.36 by the owner's decision of 2026-12-19 (read EXPENSEALLOCATIONS lines); its worst case is " +
	"2.5.35's (not timed again: Tally sends the whole voucher whatever the FETCHLIST names)"

// next-fast-entries (PROTOTYPE, not released; docs/fast-entries-design.md): the two window requests are on the list only
// while FastEntries is switched on (off by default). With it off the table, its hash and "measured" are exactly
// staging-next's, and checkAllowed refuses both ids as not on the list; with it on they are on it, not yet measured (the
// table then reads unmeasured until the ZZ TEST measurement gives them their times)
var fastAllowList = map[string]allowedReq{
	fastHeadsID: {purpose: "older entries for a period the person chose (next-fast-entries, FastEntries on only, off by default): the entry heads (GUID, MasterID, AlterID, date) of a WINDOW of 2 to 31 consecutive days FinCom listed (SVFROMDATE < SVTODATE, yyyymmdd TYPE=\"Date\"), split by day and told to FinCom as each day's FinComDayHeads is; idle only, postings first, one in flight, stopped at 2 s (the window halved; at two days the fast read stops for the choice); a row of another date: no window asked of that Tally until restart; Tally's window held 2 s stops the period for that company"},
	fastBatchID: {purpose: "older entries for a period the person chose (next-fast-entries, FastEntries on only, off by default): up to 100 entries of a window FinCom listed in one request, the dates the group spans (SVFROMDATE..SVTODATE, 31 days at most) and a run of MasterIDs (a..b) whose every head in those dates is wanted; FETCH exactly FinComVoucherBatch's (frozen), then its converter and FinComVoucherObject's strip; the group grown while fast, halved when slow or stopped at 2 s, then one by one; any error or inexact answer: those days one by one as before; Tally's window held 2 s stops the period for that company"},
}

// the list in force: tallyAllowList, and the two window requests while FastEntries is on
func allowListNow() map[string]allowedReq {
	if !fastOn() {
		return tallyAllowList
	}
	m := make(map[string]allowedReq, len(tallyAllowList)+len(fastAllowList))
	for k, v := range tallyAllowList {
		m[k] = v
	}
	for k, v := range fastAllowList {
		m[k] = v
	}
	return m
}

// Simulated cost of one row Tally sends back (the size test, size_test.go): a conservative guess until phase 1's
// measurement on ZZ BIG TEST replaces it
const tallyPerRowMs = 0.5

// 2.4.5: FinComLedgerIds answers a MasterID a row (no other field): measured 405 ms for 50,000 ledgers on real TallyPrime 3.0
// (tally-versions dbbig run 39542962661), 0.0081 ms a row; the size test rounds it up
const tallyIdsPerRowMs = 0.01

// the measuring tool is running (measure-only ids may go)
var measuring atomic.Int32

// an Import Data request as importEnvelope makes it: its fixed header at the start (anchored)
func isImportRequest(x string) bool { return strings.HasPrefix(x, importHead) }

// a request's id: "Import" for every Import Data request; the object export of a voucher vchObjectID (next-fastfetch); else
// the collection's ID; else the report's name
func tallyRequestID(x string) string {
	if isImportRequest(x) {
		if isPayrollImport(x) { // 2.5.18: a payroll voucher's Import is held to its own exact shape
			return payrollImportID
		}
		if isEmployeeImport(x) { // 2.5.25: a cost centre master is held to the one employee shape (employees2525.go)
			return employeeImportID
		}
		if id := fixImportID(x); id != "" { // fix in place: an Alter is never the plain Import's (fixalter.go)
			return id
		}
		return "Import"
	}
	if id, ok := objectRequestID(x); ok {
		return id
	}
	if id := strings.TrimSpace(group(`<ID>([^<]+)</ID>`, x, 1)); id != "" {
		return id
	}
	return strings.TrimSpace(group(`<REPORTNAME>([^<]+)</REPORTNAME>`, x, 1))
}

type notAllowedError struct{ id, why string }

func (e *notAllowedError) Error() string {
	id := e.id
	if id == "" {
		id = "(no id)"
	}
	return "The request " + id + " is not on the bridge's allow-list of requests to Tally (" + e.why + "); nothing was sent to Tally"
}

// nil when the request may go to Tally
func checkAllowed(x string) error {
	id := tallyRequestID(x)
	a, ok := allowedEntry(id) // next-fast-measure: the two window requests also while the measurement runs
	if !ok {
		return &notAllowedError{id, "not on the list"}
	}
	if a.measureOnly && measuring.Load() == 0 {
		return &notAllowedError{id, "measure-only, and the measuring tool is not running"}
	}

	if isImportID(id) {
		if !pinnedToBuilder(id, x) {
			return &pinRefusedError{id}
		}
		return nil
	}
	// a collection request carries only its own collection (and its listed helpers): the id is what goes
	for _, m := range re(`<COLLECTION NAME="([^"]*)"`).FindAllStringSubmatch(x, -1) {
		if m[1] != id && !contains(a.aux, m[1]) {
			return &notAllowedError{id, "it carries another collection, " + m[1]}
		}
	}
	for _, m := range re(`<REPORTNAME>([^<]*)</REPORTNAME>`).FindAllStringSubmatch(x, -1) {
		if rn := strings.TrimSpace(m[1]); rn != id {
			return &notAllowedError{id, "it asks for the report " + rn}
		}
	}
	for _, m := range re(`<ID>([^<]*)</ID>`).FindAllStringSubmatch(x, -1) {
		if strings.TrimSpace(m[1]) != id {
			return &notAllowedError{id, "it carries another id, " + m[1]}
		}
	}
	// round 5 of the 2.2.0 reviews: the request must be exactly what the bridge's builder makes for this id (pinned.go);
	// round 6 R6-2: the words name the bridge
	if !pinnedToBuilder(id, x) {
		return &pinRefusedError{id}
	}
	return nil
}

type pinRefusedError struct{ id string }

func (e *pinRefusedError) Error() string {
	why := "the " + or(e.id, "request") + " request differs from what the bridge builds"
	if e.id == fixVoucherID || e.id == fixLedgerID {
		why = "the change of an existing entry or ledger is not one of the two forms the owner approved"
	} else if e.id == employeeImportID {
		why = "the employee master is not one new payroll employee (Create only; its name, group, category and For payroll) as FinCom builds it"
	} else if e.id == payrollImportID {
		why = "the payroll posting is not one payroll voucher exactly as FinCom builds it"
	} else if e.id == "Import" {
		why = "the posting holds something other than vouchers, ledgers, groups or a voucher type's numbering, as FinCom sends them"
	}
	return "FinCom Bridge refused to send this (it is not a request FinCom builds): " + why + "; nothing was sent to Tally"
}

// each id's request as its builder makes it, with fixed inputs: its shape is fingerprinted in the table
func allowListSamples() map[string]string {
	const c, a, z = "SAMPLE CO", "20260401", "20260430"
	m := map[string]string{
		"TDSDeskCompanies":   companiesRequest(),
		"TDSDeskCompanyInfo": coInfoRequest(c),
		"FinComCompany":      companyCheckRequest(c),
		"FinComFree":         companyCheckRequest(""),
		cnReportID:           companyNumbersRequest(c),
		"Day Book":           dayBookRequest(c, a, z),
		"TDSDeskVchHeads":    vchHeadsRequest(c, a, z),
		"TDSDeskKeepList":    keepListRequest(c, a, z, 0),
		ledListID:            ledgerChunkRequestAt(c, "20250401", 0, 2000), // 2.5.0: books from 1-Apr-2025 (booksfrom.go)
		ledChangesID:         ledgerChangesRequestAt(c, "20250401", 0, 200),
		ledByNameID:          ledgerByNameRequestAt(c, "20250401", "SAMPLE LEDGER"),
		grpListID:            groupListRequest(c),
		natListID:            natureChunkRequest(c, 0, 5000),
		empListID:            employeeChunkRequest(c, 0, 2000),
		dayHeadsID:           dayHeadsRequest(c, a),
		ledIdsID:             ledgerIdsRequest(c, 0, 0),
		stockID:              stockRequest(c, a, z),                        // 2.5.2 (stock.go)
		stockPosID:           stockPosRequestBuilt(c, z, 0, stockPosChunk), // 2.5.36 (stockpos2536.go)
		parkedID:             parkedRequest(c, 0),                          // 2.5.39 (parked2539.go)
		vchBatchID:           voucherBatchRangeRequest(c, a, 1, 100),
		"TDSDeskLedgers":     ledgersFullRequest(c, 0, 2000),
		"TDSDeskGroups":      groupsFullRequest(c),
		"TDSDeskNames":       namesRequest(c, 0, 2000),
		"TDSDeskGroupNames":  groupNamesRequest(c),
		dupCheckID:           dupCheckRequest(c, a, "SAMPLE PARTY"),
		tagCheckID:           tagCheckRequest(c, a),
		masterCheckID:        masterCheckRequest(c, a, z, "1"),
		vchObjectID:          voucherObjectRequest(c, "1"),
		vchByNumberID:        voucherByNumberRequest(c, a, "Receipt", "1"),
		sliceID:              sliceRequest(c, formPlain, "202604", 1),
		datesProbeID:         datesProbeRequest(c, collFilterGE, a, z),
		editLogProbeID:       editLogProbeRequest(c, "1"),
		"Import":             importEnvelope("Vouchers", c, ""),
		payrollImportID:      payrollImportSample(c),
		employeeImportID:     employeeImportSample(c),
		fixVoucherID:         fixVoucherSample(c),
		fixLedgerID:          fixLedgerSample(c),
		"FinComMeasureB":     measureReqB(c, a, z, 1),
		"FinComMeasureC":     measureReqC(c, a, z, 1),
		"FinComMeasureYear":  measureReqYear(c, a, z),
		"FinComMeasureD":     measureReqD(c, a, z),
		"FinComMeasureE":     measureReqE(c, a, z, 1),
		"FinComMeasureNames": measureReqNames(c),
		"FinComMeasureLedF":  measureReqLedF(c, "SAMPLE LEDGER"),
		"FinComMeasureLedO":  measureReqLedO(c, "SAMPLE LEDGER"),
		"FinComSnapshot":     snapshotRequest(c, a, z),
		fetchTestB:           fetchTestRequest("B", c, a, "Receipt", "1", ""),
		fetchTestD:           fetchTestRequest("D", c, "", "", "", "1"),
		fetchTestE:           fetchTestRequest("E", c, a, "", "", "1"),
		fetchTestF:           fetchTestRequest("F", c, "", "Receipt", "1", ""),
	}
	for id, x := range samples2519(c, a) { // 2.5.19 (requests2519.go)
		m[id] = x
	}
	// next-fast-entries: the two window requests, in the table only with FastEntries on (fastAllowList)
	if fastOn() {
		m[fastHeadsID], m[fastBatchID] = fastHeadsRequest(c, a, z), fastBatchRequest(c, a, z, 1, 100)
	}
	return m
}

func shapeOf(x string) string {
	h := sha256.Sum256([]byte(x))
	return hex.EncodeToString(h[:])[:12]
}

// the table as docs/tally-allowlist.md holds it: one row per id, sorted
func allowListRows() string { return allowListRowsOf(allowListSamples(), allowListNow()) }

// the table for these samples and rows (2.5.19: the history tests rebuild an earlier version's table with it)
func allowListRowsOf(samples map[string]string, list map[string]allowedReq) string {
	var ids []string
	for id := range list {
		ids = append(ids, id)
	}
	sort.Strings(ids)
	var b strings.Builder
	b.WriteString("| id | purpose | shape | worst case (s) | measured on | used by |\n")
	b.WriteString("|---|---|---|---|---|---|\n")
	for _, id := range ids {
		a := list[id]
		sec, on, by := "not yet measured", "-", "bridge"
		if a.maxSec > 0 {
			sec = fmt.Sprintf("%.1f", a.maxSec)
		}
		if a.measuredOn != "" {
			on = a.measuredOn
		}
		if a.measureOnly {
			by = "measure-only"
		}
		fmt.Fprintf(&b, "| %s | %s | %s | %s | %s | %s |\n", id, a.purpose, shapeOf(samples[id]), sec, on, by)
	}
	return b.String()
}

func allowListHash(rows string) string {
	h := sha256.Sum256([]byte(rows))
	return hex.EncodeToString(h[:])
}

// the table is measured when every row the bridge sends (measure-only rows aside) has a worst case and its date
func allowListMeasured() bool {
	for _, a := range allowListNow() {
		if !a.measureOnly && (a.maxSec <= 0 || a.measuredOn == "") {
			return false
		}
	}
	return true
}

// in every beat (cloud.go): FinCom's cloud keeps it in the pilot's evidence and refuses to approve a version whose
// bridge reports an unmeasured table (round 2, 02-Oct-2026: 2.1.5 is allowed on the pilot unmeasured, nowhere else)
func allowListBeat() M {
	return M{"measured": allowListMeasured(), "hash": allowListHash(allowListRows())}
}
