package main

// Plan item 7: the allow-list of requests to Tally. Every request the bridge can send is driven through a stand-in
// Tally; each one must be on the list, none may ask Tally for a figure it computes, an unknown one is refused before
// anything is sent, and the table must match docs/tally-allowlist.md (the measured table).

import (
	"fmt"
	"net/http"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"testing"
	"time"
)

// every request builder, run against the stand-in Tally: the bodies Tally received
func driveEveryRequest(t *testing.T) *standTally {
	t.Helper()
	td := today()
	f := newStandTally(t)
	for i := 0; i < 4; i++ {
		f.add(td, fgParty, fmt.Sprint("D-", i), fmt.Sprintf("sale | TDSDesk:d%d", i), "-2.00")
	}
	f.addLed("Ledger A", "Sundry Debtors", "0.00")
	standBridge(t, f, "")
	oldDaysOn() // round 19: ReadDays on: every builder is driven, the dated ones too (refused with it off)
	liveFrom(td)
	// 2.5.19: the requests held behind the names to confirm are driven as they will go once confirmed
	r2519Confirm(t, "Confirmed2519VchTypeGst", "Confirmed2519GstRegs", "Confirmed2519LedgerLists", "Confirmed2519GroupClosing")
	// 2.5.36: the stock positions, driven as they will go once FinCom's cloud switches them on (off by default)
	stockPosOn.Store(true)
	t.Cleanup(func() { stockPosOn.Store(false) })
	// 2.5.39: Tally's parked entries, driven as they go for a company FinCom's cloud names (the cloud's call stubbed)
	parkedAskFromBeat([]string{zz})
	ps := parkedSend
	parkedSend = func(M) cloudResp { return cloudResp{code: 200, json: M{"ok": true}} }
	t.Cleanup(func() { parkedAskFromBeat(nil); parkedSend = ps })
	must := func(what string, err error) {
		t.Helper()
		if err != nil {
			t.Fatalf("%s: %v", what, err)
		}
	}
	// companies, company info, company check
	_, err := findCompanyPort(zz, 0)
	must("companies", err)
	_, err = companyCheck(fin, zz, f.port)
	must("company check", err)
	// day book, voucher heads, the copy's check list
	_, err = getDayBookXML(fin, zz, td, td, f.port)
	must("day book", err)
	_, err = voucherHeads(fin, f.port, zz, td, td)
	must("voucher heads", err)
	_, err = keepList(fin, zz, f.port, td, td, 0)
	must("keep list", err)
	// ledger chunk, groups, FinCom's ledger reads, names
	_, _, err = readLedgerChunk(fin, zz, f.port, 0, 2000)
	must("ledger chunk", err)
	_, err = readGroupList(fin, zz, f.port)
	must("groups", err)
	_, err = getLedgers(zz, f.port)
	must("ledgers", err)
	_, err = getLedgerNames(fin, zz, f.port)
	must("names", err)
	_, err = getVouchers(zz, td, td, "", "", f.port)
	must("vouchers", err)
	// a posting (the import alone, round 15); the reads kept for Check Tally and the read test; then a deletion
	if r := postOne(t, "every1", finVoucher("every1", fgParty, "EV-1", td, "3.00")); r["ok"] != true {
		t.Fatalf("posting: %v", r)
	}
	// 2.5.18: the payroll import (one Tally payroll voucher, the owner's approval of 22-Nov-2026)
	if r := postOne(t, "everypr", payrollFixture(t)); r["ok"] != true {
		t.Fatalf("payroll posting: %v", r)
	}
	// 2.5.25: a payroll employee created (one COSTCENTRE master, Create only; employees2525.go)
	if res, err := invokeImport(M{"company": zz, "guid": "co-guid-1", "masters": []any{M{"id": "everyemp", "xml": empJS[2]}}}); err != nil || obj(arr(res["results"])[0])["ok"] != true {
		t.Fatalf("employee master: %v %v", res, err)
	}
	_, err = vouchersOnDate(f.port, zz, td, fgParty)
	must("dup check", err)
	_, err = tagsOnDate(f.port, zz, td)
	must("tag check", err)
	_, err = voucherByMaster(f.port, zz, td, "1")
	must("voucher-id check", err)
	// 2.2.0: the recorder's body fetch (the entries just changed, by MasterID, the line's own date)
	_, err = fetchVouchersByMaster(&TC{copier: true}, zz, f.port, td, []string{"1"})
	must("body fetch", err)
	// 2.2.1: a new entry by its type and number (the line's own date, the starting point's day on or before it)
	_, err = fetchVoucherByNumber(&TC{copier: true}, zz, f.port, td, "Journal", "1", 20)
	must("new entry by number", err)
	// 2.3.1 (masters): the ledgers changed since the master counter moved, and one ledger an entry uses, by its name
	// (ledchanges.go; the paths themselves are driven in ledchanges231_test.go)
	_, err = invokeTally(recorderTC(nil), f.port, ledgerChangesRequest(zz, 0, 200), ledChangesSec())
	must("ledger changes", err)
	_, err = invokeTally(recorderTC(nil), f.port, ledgerByNameRequest(zz, "Ledger A"), ledChangesSec())
	must("ledger by name", err)
	// 2.4.4 (payroll): the employees, a chunk of MasterIDs (payroll.go; the counter path is driven in payroll244_test.go)
	_, err = invokeTally(recorderTC(nil), f.port, employeeChunkRequest(zz, 0, 2000), empSec())
	must("employees", err)
	// 2.4.5: one listed day's heads, F1 and F2 (the day FinCom lists; daypull.go), and the ledger count (ledcount.go); the
	// paths themselves are driven in r245_test.go
	noteCompanyGUID(zz, f.guid)
	applyPeriodDays(M{"periodDays": []any{M{"company": zz, "company_guid": heldGUID(zz), "day": td, "fetch": true}}})
	_, err = invokeTally(recorderTC(nil), f.port, dayHeadsRequest(zz, td), 5)
	must("one day's heads", err)
	// ROUND 103: the by-type form is no longer sent: refused at the gate
	if _, err = invokeTally(recorderTC(nil), f.port, dayHeadsTypeRequest(zz, td, "Sales"), 5); err == nil {
		t.Fatal("the by-type form went to Tally")
	}
	// 2.4.9: the group the older-entries fetch is reading (batch249.go; the path is driven in r249batch_test.go); another
	// group, not the one being asked, is refused at the gate
	bx := voucherBatchRangeRequest(zz, td, 1, 2)
	if _, err = invokeTally(recorderTC(nil), f.port, bx, 5); err == nil {
		t.Fatal("a group not being asked went to Tally")
	}
	pull.mu.Lock()
	pull.batchAsk = bx
	pull.mu.Unlock()
	_, err = invokeTally(recorderTC(nil), f.port, bx, 5)
	pull.mu.Lock()
	pull.batchAsk = ""
	pull.mu.Unlock()
	must("a day's group", err)
	applyPeriodDays(M{"periodDays": []any{}})
	// 2.5.2: the stock, for a person's click in FinCom only (stock.go; the paths are driven in stock251_test.go)
	stockReset()
	noteCompanyGUID(zz, f.guid)
	liveSeedOwnOpen(f.guid, zz)
	f.mu.Lock()
	f.stockGrp = [2]string{"-1000.00", "-2500.50"}
	f.mu.Unlock()
	if a := stockTake(stockClick{Company: zz, From: "20260401", To: "20260430", At: time.Now().UTC().Format(time.RFC3339Nano)}); str(a["status"]) != "ok" {
		t.Fatalf("the stock for a click: %v", a)
	}
	_, err = invokeTally(recorderTC(nil), f.port, ledgerIdsRequest(zz, 0, 0), 5)
	must("the ledger count", err)
	// 2.2.0: the change numbers' report form (form b; the company check sends it when form a gives no numbers)
	_, err = invokeTally(fin, f.port, companyNumbersRequest(zz), 15)
	must("change numbers, form b", err)
	// 2.2.0: source C's month slice, the read test's date-form probe and Edit Log probe
	// (round 3 R3-1: a slice goes only as built, with the form kept and an AlterID from the starting point on)
	saveDateForm(zz, formPlain, td[:6], 1)
	spv, _ := startPointOf(zz)
	_, err = invokeTally(&TC{copier: true}, f.port, sliceRequest(zz, formPlain, td[:6], spv), 20)
	must("month slice", err)
	measuring.Add(1)
	_, err = invokeTally(readTestTC, f.port, datesProbeRequest(zz, collFilterBtw, td, td), 20)
	must("dates probe", err)
	_, err = invokeTally(readTestTC, f.port, editLogProbeRequest(zz, "1"), 20)
	must("edit log probe", err)
	measuring.Add(-1)
	// 2.2.2: "Test fetching an entry" (the tray): its six measure-only forms, C, D and E on the MasterID given
	_, err = runFetchTest(fetchTestOpts{company: zz, typ: "Journal", no: "D-0", date: td, master: "1"}, nil)
	must("fetch test", err)
	_, err = removeTallyVoucher(f.port, zz, "g-1", "1", "Journal", td, "D-0")
	must("delete", err)
	// the measuring tool (before Update now: with no copy here it reads the year's dates) and its snapshot
	_, err = runMeasure(measureOpts{company: zz, ledgers: "1-2"})
	must("measure", err)
	// Update now
	runNow(t, "now")
	// 2.5.19 (C8): the daily idle catch-up's tie-out; (B1) a band of a heavy day being read in bands
	r2519DayRun(t)
	pull.mu.Lock()
	pull.work = &pullWork{it: pullItem{Company: zz, Day: td}, heads: map[string]pullHead{}, bands: true, bandA: 1, bandN: 200, bandSpan: 200, bandOpen: true}
	pull.mu.Unlock()
	_, err = invokeTally(recorderTC(nil), f.port, dayPartRequest(zz, td, 1, 0), 0)
	pull.mu.Lock()
	pull.work = nil
	pull.mu.Unlock()
	must("a band of a day", err)
	_, err = measureSnapshot(measureOpts{company: zz, snapshot: "every"})
	must("snapshot", err)
	// the small checks after a timeout: with a company (FinComCompany) and without (FinComFree)
	start := time.Now()
	setProbeAfterTimeout(f.port)
	nowFn = func() time.Time { return start.Add(2 * time.Minute) }
	_, err = invokeTally(fin, f.port, companiesRequest(), 0)
	must("free probe", err)
	nowFn = time.Now
	// fix in place (fixalter.go): one voucher's number and one ledger's GSTIN, through runFix as FinCom's Save asks
	driveFixes(t, f, td)
	return f
}

// the two fix requests, sent by the fix itself against the stand-in Tally (its Alter answered ALTERED, the entry and the
// ledger changed as Tally would)
func driveFixes(t *testing.T, f *standTally, td string) {
	t.Helper()
	v := f.add(td, fgParty, "FX/0001'", "made up", "5.00")
	old := f.behave
	f.behave = func(w http.ResponseWriter, r *http.Request, id, body string) bool {
		if !strings.Contains(body, `ACTION="Alter"`) || (!strings.Contains(body, "<VOUCHER ") && !strings.Contains(body, "<LEDGER ")) {
			return old != nil && old(w, r, id, body)
		}
		f.mu.Lock()
		f.alter++
		if strings.Contains(body, "<VOUCHER ") {
			v.no, v.alter = group(`<VOUCHERNUMBER>([^<]*)</VOUCHERNUMBER>`, body, 1), f.alter
		} else {
			for _, l := range f.led {
				if l.name == "Ledger A" {
					l.gstin, l.alter = group(`<GSTIN>([^<]*)</GSTIN>`, body, 1), f.alter
				}
			}
		}
		f.mu.Unlock()
		_, _ = w.Write([]byte("<RESPONSE><CREATED>0</CREATED><ALTERED>1</ALTERED><ERRORS>0</ERRORS></RESPONSE>"))
		return true
	}
	defer func() { f.behave = old }()
	r := runFix(M{"company": zz, "companyGuid": f.guid, "target": "voucher", "guid": v.guid, "masterId": v.master, "alterId": fmt.Sprint(v.alter),
		"vchType": v.typ, "vchDate": v.date, "fields": M{"number": "FX/0001"}})
	if r["ok"] != true {
		t.Fatalf("voucher fix: %v", r)
	}
	la := ""
	f.mu.Lock()
	for _, l := range f.led {
		if l.name == "Ledger A" {
			la = fmt.Sprint(l.alter)
		}
	}
	f.mu.Unlock()
	r = runFix(M{"company": zz, "companyGuid": f.guid, "target": "ledger", "ledger": "Ledger A", "alterId": la, "was": M{"gstin": ""}, "fields": M{"gstin": "27AAPFU0939F1ZV"}})
	if r["ok"] != true {
		t.Fatalf("ledger fix: %v", r)
	}
}

func TestEveryRequestOnList(t *testing.T) {
	r2519Confirm(t, "Confirmed2519GstRegs", "Confirmed2519GroupClosing") // 2.5.19: as they will go once confirmed
	// each builder's request, as the table fingerprints it
	samples := allowListSamples()
	for id := range tallyAllowList {
		if _, ok := samples[id]; !ok {
			t.Errorf("%s is on the list but no builder makes it (allowListSamples)", id)
		}
	}
	for id, x := range samples {
		if got := tallyRequestID(x); got != id {
			t.Errorf("the builder for %s makes a request with the id %q", id, got)
		}
		measuring.Add(1)
		err := checkAllowed(x)
		measuring.Add(-1)
		if err != nil {
			t.Errorf("%s: %v", id, err)
		}
	}
	// every request actually sent, driving every path
	f := driveEveryRequest(t)
	if n := logLines("refused: The request"); n != 0 {
		t.Fatalf("%d request(s) refused while driving the bridge's own requests", n)
	}
	seen := map[string]bool{}
	f.mu.Lock()
	for i, b := range f.bodies {
		id := tallyRequestID(b)
		if _, ok := tallyAllowList[id]; !ok {
			t.Errorf("request %d (%s) is not on the allow-list", i, id)
		}
		seen[id] = true
	}
	f.mu.Unlock()
	var missing []string
	for id := range tallyAllowList {
		if !seen[id] {
			missing = append(missing, id)
		}
	}
	sort.Strings(missing)
	if len(missing) > 0 {
		t.Fatalf("driving every request did not send %v: a builder is not driven, or the id is dead", missing)
	}
}

func TestUnknownRequestRefused(t *testing.T) {
	f := newStandTally(t)
	standBridge(t, f, "")
	oldDaysOn() // round 19: ReadDays on: invokeTally refuses every dated request with it off; this test is about the dated logic
	n0, s0 := f.n(""), tallySent.Load()
	bad := map[string]string{
		"unknown id":        collectionRequest("FinComEvil", "Ledger", "NAME", zz, ""),
		"no id":             "<ENVELOPE><HEADER><TALLYREQUEST>Export</TALLYREQUEST></HEADER><BODY></BODY></ENVELOPE>",
		"a computed report": strings.Replace(dayBookRequest(zz, "20260401", "20260430"), "<REPORTNAME>Day Book</REPORTNAME>", "<REPORTNAME>Trial Balance</REPORTNAME>", 1),
		"smuggled":          collectionRequest(tagCheckID, "Voucher", "GUID", zz, `</COLLECTION><COLLECTION NAME="FinComOther" ISMODIFY="No"><TYPE>Ledger</TYPE>`),
		"day book renamed":  strings.Replace(dayBookRequest(zz, "20260401", "20260430"), "<STATICVARIABLES>", "<ID>Day Book</ID><REPORTNAME>Ledger Vouchers</REPORTNAME><STATICVARIABLES>", 1),
		"measure-only":      measureReqD(zz, "20260401", "20260430"),
	}
	for name, x := range bad {
		_, err := invokeTally(fin, f.port, x, 0)
		if err == nil || !strings.Contains(err.Error(), "allow-list") || !strings.Contains(err.Error(), "nothing was sent") {
			t.Errorf("%s: not refused: %v", name, err)
		}
	}
	if f.n("") != n0 || tallySent.Load() != s0 {
		t.Fatalf("a refused request reached Tally: %v", f.ids()[n0:])
	}
	if logLines("refused: The request FinComEvil is not on the bridge's allow-list") != 1 {
		t.Fatal("the refusal is not in the log")
	}
	// an allowed request still goes
	if _, err := invokeTally(fin, f.port, tagCheckRequest(zz, "20260401"), 0); err != nil || f.n(tagCheckID) != 1 {
		t.Fatalf("an allowed request: %v", err)
	}
}

// a figure Tally works out: a balance for a period, a trial balance, profit and loss, the Ledger Vouchers report, a $$
// function (other than $$SysName), a ledger's own list, an on-account value
var reComputed = []*regexp.Regexp{
	regexp.MustCompile(`(?i)trial\s*balance`),
	regexp.MustCompile(`(?i)profit`),
	regexp.MustCompile(`(?i)balance\s*sheet|group\s*summary`),
	regexp.MustCompile(`(?i)ledger\s*vouchers`),
	regexp.MustCompile(`(?i)childof`),
	regexp.MustCompile(`(?i)on\s*account`),
	regexp.MustCompile(`(?i)vouchers\s*:\s*ledger`),
}
var reDollar = regexp.MustCompile(`\$\$(\w+)`)
var reBalField = regexp.MustCompile(`(?i)(closing|opening)\s*balance`)

func computedFigure(x string) string {
	// 2.5.39 (the owner's words of 19-Dec-2026, read Tally's parked entries): FinComParked as built, form 0's CHILDOF Import
	// names the import activity of Tally's ErrorVouchers, not a ledger, and its FETCH holds no figure (parked2539.go)
	if parkedRead(x) {
		return ""
	}
	for _, r := range reComputed {
		if m := r.FindString(x); m != "" {
			return m
		}
	}
	// 2.2.0 (the owner's date forms; round 2 R2-12): inside a request's Formulae only, the exact shapes of a date literal
	// ($$Date:"d-MMM-yyyy") and of the period comparison ($$IsBetween:$Date:<literal>:<literal>) compute no figure; they
	// are taken out before the $$ check, and any other use of $$Date or $$IsBetween is caught
	lit := `\$\$Date:&#34;\d{1,2}-[A-Z][a-z]{2}-\d{4}&#34;`
	shapes := regexp.MustCompile(`\$\$IsBetween:\$Date:` + lit + `:` + lit + `|` + lit)
	y := regexp.MustCompile(`(?s)<SYSTEM TYPE="Formulae"[^>]*>.*?</SYSTEM>`).ReplaceAllStringFunc(x, func(b string) string { return shapes.ReplaceAllString(b, "") })
	for _, m := range reDollar.FindAllStringSubmatch(y, -1) {
		if m[1] != "SysName" {
			return m[0]
		}
	}
	// 2.5.2 (the owner's decision of 30-Oct-2026, a person's click only): the one narrow exception for a balance Tally works
	// out, exactly FinComStockInHand as built (stockClickRead)
	if stockClickRead(x) {
		return ""
	}
	// 2.5.19 (the owner's decision of 23-Nov-2026, C8 option a): the primary groups' closing balances at a day, exactly
	// FinComGroupClosing as built (the daily tie-out; requests2519.go)
	if groupClosingRead(x) {
		return ""
	}
	// 2.5.36 (the owner's decision of 2026-12-19, read stock positions): each stock item's closing quantity and value at a
	// day, exactly FinComStockPositions as built (stockpos2536.go)
	if stockPosRead(x) {
		return ""
	}
	if m := reBalField.FindString(x); m != "" && (strings.Contains(x, "SVFROMDATE") || strings.Contains(x, "SVTODATE")) && !booksYearLedgerRead(x) {
		return m + " with a period"
	}
	if m := regexp.MustCompile(`(?i)closing\s*balance`).FindString(x); m != "" {
		return m
	}
	return ""
}

// 2.5.2 (stock.go): exactly the stock request as built for its company and period (the id FinComStockInHand, the Group
// collection, the reserved group Stock-in-Hand only, NAME, OPENINGBALANCE, CLOSINGBALANCE, the period yyyymmdd TYPE="Date"
// once, inside STATICVARIABLES): Tally's stock summary for that one group; any other id, field, filter or period is not it
func stockClickRead(x string) bool {
	return tallyRequestID(x) == stockID && stockExact(x) && strings.Count(x, "SVFROMDATE") == 2 && strings.Count(x, "SVTODATE") == 2 &&
		strings.Count(x, "<COLLECTION ") == 1 && strings.Count(x, "<SYSTEM ") == 1
}

func parkedRead(x string) bool {
	return tallyRequestID(x) == parkedID && hasStr(parkedRebuild(x), x) && strings.Count(x, "<COLLECTION ") == 1 && !strings.Contains(x, "<SYSTEM ")
}

func stockPosRead(x string) bool {
	return tallyRequestID(x) == stockPosID && x == stockPosRebuild(x) && strings.Count(x, "<COLLECTION ") == 1 && strings.Count(x, "<SYSTEM ") == 1
}

func groupClosingRead(x string) bool {
	return tallyRequestID(x) == groupClosingID && x == groupClosingRebuild(x) && strings.Count(x, "<COLLECTION ") == 1 && strings.Count(x, "<SYSTEM ") == 1
}

// 2.5.0 (the owner's decision of 30-Oct-2026; booksfrom.go): the one narrow exemption from "no opening balance with a
// period": the three ledger requests (FinComLedgers, FinComLedgerChanges, FinComLedgerByName), their stored
// OPENINGBALANCE with exactly the books' first year (SVFROMDATE TYPE="Date" a date, SVTODATE TYPE="Date" a year on
// less a day, once each, inside STATICVARIABLES) and no other balance: Tally gives the opening as at the books' beginning
func booksYearLedgerRead(x string) bool {
	if !ledgerPeriodIDs[tallyRequestID(x)] || regexp.MustCompile(`(?i)closing\s*balance`).MatchString(x) {
		return false
	}
	a := pinLedgerFrom(x)
	return a != "" && strings.Count(x, "SVFROMDATE") == 2 && strings.Count(x, "SVTODATE") == 2 &&
		strings.Contains(x, ledgerPeriodVars(a)+"</STATICVARIABLES>") && !regexp.MustCompile(`\$\$Date|\$Date\b`).MatchString(x)
}

func TestNoComputedFigure(t *testing.T) {
	// the check itself catches each kind
	for _, x := range []string{"<REPORTNAME>Trial Balance</REPORTNAME>", "<FETCH>NAME, CLOSINGBALANCE</FETCH>", "<SVFROMDATE>20260401</SVFROMDATE><FETCH>OPENINGBALANCE</FETCH>",
		"<REPORTNAME>Ledger Vouchers</REPORTNAME>", "$$ClosingBalance:Ledger", "<CHILDOF>X</CHILDOF>", "<FETCH>OnAccountValue</FETCH>", "Profit and Loss"} {
		if computedFigure(x) == "" {
			t.Fatalf("the check misses %q", x)
		}
	}
	if m := computedFigure(measureReqLedO(zz, "Ledger 01")); m != "" {
		t.Fatalf("a master's stored opening, no period, is not computed: %q", m)
	}
	for id, x := range allowListSamples() {
		if m := computedFigure(x); m != "" {
			t.Errorf("%s asks for a computed figure (%q)", id, m)
		}
	}
	f := driveEveryRequest(t)
	f.mu.Lock()
	defer f.mu.Unlock()
	for i, b := range f.bodies {
		if m := computedFigure(b); m != "" {
			t.Errorf("request %d (%s) asks for a computed figure (%q): %s", i, f.reqs[i], m, cut(b, 300))
		}
	}
}

// the table in docs/tally-allowlist.md, between its markers
func docAllowList(t *testing.T) (rows, hash string) {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("..", "docs", "tally-allowlist.md"))
	if err != nil {
		t.Fatalf("docs/tally-allowlist.md: %v", err)
	}
	s := strings.ReplaceAll(string(b), "\r\n", "\n")
	a, z := strings.Index(s, "<!-- allowlist:begin -->\n"), strings.Index(s, "<!-- allowlist:end -->")
	if a < 0 || z < a {
		t.Fatal("docs/tally-allowlist.md has no table between <!-- allowlist:begin --> and <!-- allowlist:end -->")
	}
	rows = s[a+len("<!-- allowlist:begin -->\n") : z]
	hash = group(`Table hash \(SHA-256\): ([0-9a-f]{64})`, s, 1)
	return
}

func TestAllowListUnchanged(t *testing.T) {
	rows, hash := docAllowList(t)
	want := allowListRows()
	if allowListHash(rows) != allowListHash(want) || hash != allowListHash(want) {
		t.Fatalf("the allow-list in allowlist.go (or a request's shape) differs from docs/tally-allowlist.md: a new or changed "+
			"request is measured on ZZ BIG TEST again and the doc updated.\nThe table now:\n%s\nTable hash (SHA-256): %s\n(doc hash %s)", want, allowListHash(want), hash)
	}
}
