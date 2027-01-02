package main

// bridge 2.5.26 (next-fix-payroll-xml, 11-Dec-2026; the owner approved changing the payroll voucher's XML): the version.
// No request added. One request's shape changed: FinComPayrollImport, the Tally Payroll voucher, now in the shape of
// Tally's own export of a hand-made Payroll voucher (the salary payable as PARTYLEDGERNAME, VCHENTRYMODE Payslip,
// ASPAYSLIP Yes, ISCOSTCENTRE No, EMPLOYEESORTORDER and PAYHEADSORTORDER, no ledger line); its row stays "not yet
// measured". A plain Import's journal may carry each line's split by employee (cost centres), held to a whole break-up of
// its line (costalloc2526.go). Every other row and request shape is 2.5.25's.
import (
	"os"
	"strings"
	"testing"
)

// the payroll voucher's allow-list sample as 2.5.25 had it (2.5.18's shape: the salary payable as the one ledger line)
func payrollImportSample2525(company string) string {
	v := `<VOUCHER VCHTYPE="Payroll" ACTION="Create" OBJVIEW="` + payrollView + `">` + "\n" +
		"<DATE>20260430</DATE>\n<EFFECTIVEDATE>20260430</EFFECTIVEDATE>\n<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>\n<NARRATION>TDSDesk:sample | Salary for Apr 2026</NARRATION>\n" +
		"<PERSISTEDVIEW>" + payrollView + "</PERSISTEDVIEW>\n<CATEGORYENTRY.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n" +
		"<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>SAMPLE EMPLOYEE</EMPLOYEENAME>\n<AMOUNT>-9800.00</AMOUNT>\n" +
		"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Basic Pay</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<AMOUNT>-10000.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n" +
		"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Professional Tax</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<AMOUNT>200.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n" +
		"</EMPLOYEEENTRIES.LIST>\n</CATEGORYENTRY.LIST>\n<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>Salary Payable</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<AMOUNT>9800.00</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n</VOUCHER>\n"
	return importEnvelope("Vouchers", company, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+v+"</TALLYMESSAGE>")
}

// the allow-list's samples as 2.5.25 had them: the payroll voucher in its 2.5.25 shape
func allowListSamples2525() map[string]string {
	s := allowListSamples2535()                               // 2.5.36 added three fields to the entry request (expalloc2536_test.go)
	s[payrollImportID] = payrollImportSample2525("SAMPLE CO") // allowListSamples' company
	return s
}

func TestR2526Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go) */ || !newerVersion("2.5.26", "2.5.25") || newerVersion("2.5.25", "2.5.26") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.26-test-sheet.txt", "../docs/bridge-2.5.26-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	// no request added; the table is 2.5.25's but for the payroll voucher's shape
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.26 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	was := allowListRowsOf(allowListSamples2525(), allowListNow2535())
	now := allowListRows2535() // 2.5.36 (expalloc2536_test.go)
	if was == now {
		t.Error("the payroll voucher's shape did not change")
	}
	wl, nl := strings.Split(was, "\n"), strings.Split(now, "\n")
	if len(wl) != len(nl) {
		t.Fatalf("rows added or removed: %d, %d", len(wl), len(nl))
	}
	for i := range wl {
		if wl[i] != nl[i] && !strings.HasPrefix(nl[i], "| "+payrollImportID+" | ") {
			t.Errorf("a row other than FinComPayrollImport's changed: %s", nl[i])
		}
	}
	if a := tallyAllowList[payrollImportID]; a.maxSec != 0 || a.measureOnly {
		t.Errorf("the FinComPayrollImport row: %+v", a)
	}
	// the old shape is refused now, the new one taken (one shape, never both)
	if checkAllowed(payrollImportSample2525(zz)) == nil {
		t.Error("the 2.5.25 payroll voucher (a ledger line, no sort orders, no pay slip flags) is still taken")
	}
	if err := checkAllowed(payrollImportSample(zz)); err != nil {
		t.Errorf("the 2.5.26 sample refused: %v", err)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(re-measured on 2026-12-11 for 2.5.26: no request added; one request's shape changed, FinComPayrollImport") {
		t.Error("no dated line for 2.5.26")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.26 by the owner's decision of 2026-12-11 (2.5.26: no request added; FinComPayrollImport's shape changed" /* 2.5.27 names the line (r2527version_test.go) */, "as for 2.5.25 by the owner's decision of 2026-12-09"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.26-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.26.exe", "ZZ TEST", "typing", "FinComPayrollImport", "2 s", "Cost Centre", "PARTYLEDGERNAME", "journal"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.26 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.26-notes.md")), " ")
	for _, w := range []string{"FinComPayrollImport", "PARTYLEDGERNAME", "VCHENTRYMODE", "ASPAYSLIP", "EMPLOYEESORTORDER", "PAYHEADSORTORDER", "CATEGORYALLOCATIONS.LIST", "tally.ini", "not yet measured"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.26 notes do not say %q", w)
		}
	}
}
