package main

// bridge 2.5.25 (the owner's approval of 09-Dec-2026): the version. One request added, FinComEmployeeMaster (a payroll
// employee FinCom's Payroll page found missing, created as ONE COSTCENTRE master, Create only; employees2525.go), pinned
// to its one builder and NOT yet measured: its row says "not yet measured" until it is timed on ZZ TEST against the 2 s
// rule (the 2.5.25 test sheet). Every other row and request shape is 2.5.24's (allowListRows2524 holds them to 2.5.21's
// hash). The bridge says "payrollEmployees" in its caps (the heartbeat and /status), so FinCom switches Create on.
import (
	"os"
	"strings"
	"testing"
)

// the requests 2.5.25 added to the allow-list
var added2525 = []string{employeeImportID}

// the number of requests on the allow-list before 2.5.25
func requestsBefore2525() int { return requestsBefore2536() - len(added2525) } // 2.5.36 (expalloc2536_test.go)

// the allow-list's table as 2.5.24 had it: 2.5.25's rows left out (2.5.26: the payroll voucher's shape as 2.5.25's,
// r2526version_test.go allowListSamples2525)
func allowListRows2524() string {
	list := map[string]allowedReq{}
	for k, v := range allowListNow2535() {
		list[k] = v
	}
	for _, id := range added2525 {
		delete(list, id)
	}
	return allowListRowsOf(allowListSamples2525(), list)
}

func TestR2525Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go) */ || !newerVersion("2.5.25", "2.5.24") || newerVersion("2.5.24", "2.5.25") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.25-test-sheet.txt", "../docs/bridge-2.5.25-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	al := readText("../docs/tally-allowlist.md")
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.25 adds one request: %d on the allow-list, 2.5.24 had %d", len(tallyAllowList), r2521Requests)
	}
	if h := allowListHash(allowListRows2524()); h != r2522TableHash {
		t.Errorf("a row other than 2.5.25's changed: %s", h)
	}
	a, ok := tallyAllowList[employeeImportID]
	if !ok || a.maxSec != 0 || a.measureOnly || !strings.Contains(a.purpose, "owner approved 09-Dec-2026") || !strings.Contains(a.purpose, "Create only") {
		t.Errorf("the FinComEmployeeMaster row: %+v", a)
	}
	if !strings.Contains(al, "| "+employeeImportID+" | ") {
		t.Error("the doc's table has no FinComEmployeeMaster row")
	}
	if !strings.Contains(al, "(re-measured on 2026-12-09 for 2.5.25: one request added, FinComEmployeeMaster") {
		t.Error("no dated line for 2.5.25")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.25 by the owner's decision of 2026-12-09 (2.5.25: one request added, FinComEmployeeMaster" /* 2.5.26 names the line (r2526version_test.go) */, "as for 2.5.24 by the owner's standing decision of 2026-10-06"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.25-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.25.exe", "ZZ TEST", "typing", "FinComEmployeeMaster", "2 s", "already exists", "Alter"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.25 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.25-notes.md")), " ")
	for _, w := range []string{"FinComEmployeeMaster", "COSTCENTRE", "Create only", "payrollEmployees", "tally.ini", "not yet measured"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.25 notes do not say %q", w)
		}
	}
}
