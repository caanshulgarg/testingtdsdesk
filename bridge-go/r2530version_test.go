package main

// bridge 2.5.30 (next-payroll-xml, 16-Dec-2026): the version. No request added. One request's shape changed:
// FinComPayrollImport, the Tally Payroll voucher, now exactly as TallyPrime 3.0, 5.1 and 7.1 took it by XML import
// (tally-versions .github/tally-spike/payrollv.ps1 PayslipXml, read back as testdata/payroll244 PR-NOV): the header in
// that order (PERSISTEDVIEW, ASPAYSLIP, VCHENTRYMODE, NARRATION; no ISCOSTCENTRE) and ONE ledger line, the salary
// payable's (LEDGERENTRIES.LIST, ISDEEMEDPOSITIVE No, ISPARTYLEDGER Yes, the net of the employees to the paisa), before
// the category. 2.5.26's voucher with no ledger line was refused by Tally ("created 0 of 1, exceptions 1"). Its row stays
// "not yet measured". Every other row and request shape is 2.5.29's. Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

// the payroll voucher's allow-list sample as 2.5.26 to 2.5.29 had it (no ledger line, ISCOSTCENTRE No)
func payrollImportSample2529(company string) string {
	v := `<VOUCHER VCHTYPE="Payroll" ACTION="Create" OBJVIEW="` + payrollView + `">` + "\n" +
		"<DATE>20260430</DATE>\n<EFFECTIVEDATE>20260430</EFFECTIVEDATE>\n<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>Salary Payable</PARTYLEDGERNAME>\n<NARRATION>TDSDesk:sample | Salary for Apr 2026</NARRATION>\n" +
		"<PERSISTEDVIEW>" + payrollView + "</PERSISTEDVIEW>\n<VCHENTRYMODE>" + payrollMode + "</VCHENTRYMODE>\n<ASPAYSLIP>Yes</ASPAYSLIP>\n<ISCOSTCENTRE>No</ISCOSTCENTRE>\n<CATEGORYENTRY.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n" +
		"<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>SAMPLE EMPLOYEE</EMPLOYEENAME>\n<EMPLOYEESORTORDER>1</EMPLOYEESORTORDER>\n<AMOUNT>-9800.00</AMOUNT>\n" +
		"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Basic Pay</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>Yes</ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>1</PAYHEADSORTORDER>\n<AMOUNT>-10000.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n" +
		"<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Professional Tax</PAYHEADNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<PAYHEADSORTORDER>2</PAYHEADSORTORDER>\n<AMOUNT>200.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n" +
		"</EMPLOYEEENTRIES.LIST>\n</CATEGORYENTRY.LIST>\n</VOUCHER>\n"
	return importEnvelope("Vouchers", company, `<TALLYMESSAGE xmlns:UDF="TallyUDF">`+v+"</TALLYMESSAGE>")
}

// the allow-list's samples as 2.5.29 had them
func allowListSamples2529() map[string]string {
	s := allowListSamples2535()                               // 2.5.36 (expalloc2536_test.go)
	s[payrollImportID] = payrollImportSample2529("SAMPLE CO") // allowListSamples' company
	return s
}

func TestR2530Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go) */ || !newerVersion("2.5.30", "2.5.29") || newerVersion("2.5.29", "2.5.30") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.30-test-sheet.txt", "../docs/bridge-2.5.30-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.30 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	// the table is 2.5.29's but for the payroll voucher's row
	was := allowListRowsOf(allowListSamples2529(), allowListNow2535())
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
	if h := allowListHash(now); h != "0246864b97393598ecd42111b4fbb836b1342741cf0ce1160baa74d6117457ee" {
		t.Errorf("the table: %s", h)
	}
	if a := tallyAllowList[payrollImportID]; a.maxSec != 0 || a.measureOnly {
		t.Errorf("the FinComPayrollImport row: %+v", a)
	}
	// one shape: 2.5.29's voucher (no ledger line) is refused now, 2.5.30's taken
	if checkAllowed(payrollImportSample2529(zz)) == nil {
		t.Error("the 2.5.29 payroll voucher (no ledger line) is still taken")
	}
	if err := checkAllowed(payrollImportSample(zz)); err != nil {
		t.Errorf("the 2.5.30 sample refused: %v", err)
	}
	// the sample and the golden fixture: the header in the order Tally took, the party line before the category
	for _, x := range []string{payrollImportSample(zz), payrollFixture(t)} {
		order := []string{"<DATE>", "<EFFECTIVEDATE>", "<VOUCHERTYPENAME>", "<PARTYLEDGERNAME>", "<PERSISTEDVIEW>", "<ASPAYSLIP>Yes", "<VCHENTRYMODE>Payslip", "<NARRATION>",
			"<LEDGERENTRIES.LIST>", "<ISDEEMEDPOSITIVE>No", "<ISPARTYLEDGER>Yes", "</LEDGERENTRIES.LIST>", "<CATEGORYENTRY.LIST>", "<EMPLOYEEENTRIES.LIST>"}
		at := -1
		for _, w := range order {
			i := strings.Index(x, w)
			if i <= at {
				t.Errorf("%q is not in its place", w)
			}
			at = i
		}
		if strings.Contains(x, "ISCOSTCENTRE") || strings.Contains(x, "VOUCHERNUMBER") || strings.Contains(x, "ALLLEDGERENTRIES") || strings.Count(x, "<LEDGERENTRIES.LIST>") != 1 {
			t.Error("ISCOSTCENTRE, VOUCHERNUMBER, a pay head's ledger line or a second ledger line in the voucher")
		}
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(re-measured on 2026-12-16 for 2.5.30: no request added; one request's shape changed, FinComPayrollImport") {
		t.Error("no dated line for 2.5.30")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.30 by the owner's decision of 2026-12-16 (2.5.30: no request added; FinComPayrollImport's shape changed" /* 2.5.31 names the line (r2531version_test.go) */, "ISPARTYLEDGER Yes",
		"as for 2.5.29 by the owner's decision of 2026-12-15"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.30-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.30.exe", "ZZ TEST", "typing", "FinComPayrollImport", "2 s", "made-up", "LEDGERENTRIES.LIST", "Salary Payable", "Nothing else changes"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.30 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.30-notes.md")), " ")
	for _, w := range []string{"FinComPayrollImport", "LEDGERENTRIES.LIST", "ISPARTYLEDGER", "exceptions 1", "payrollv.ps1", "PR-NOV", "tally.ini", "not yet measured", "No request added"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.30 notes do not say %q", w)
		}
	}
}
