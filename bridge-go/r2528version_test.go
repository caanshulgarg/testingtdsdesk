package main

// bridge 2.5.28 (next-fix-bridge-rekey, 14-Dec-2026; the owner: "when the fix is ready.. make it live"): the version.
// No request added or changed and nothing asked of Tally: the bridge's own settings are never written over when it
// cannot read them, and a FinCom computer key is taken only when it can be kept (config.go, cloud.go); the allow-list's
// table and its hash are 2.5.27's.
import (
	"os"
	"strings"
	"testing"
)

func TestR2528Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go) */ || !newerVersion("2.5.28", "2.5.27") || newerVersion("2.5.27", "2.5.28") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.28-test-sheet.txt", "../docs/bridge-2.5.28-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.28 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	if h := allowListHash(allowListRowsOf(allowListSamples2529(), allowListNow2535())); h != "bf2b82ca3c0af1f960513ec5b4a8ffe2793013871aa13ba8453b6db9f097bf6f" { // 2.5.30 changes FinComPayrollImport's shape (r2530version_test.go)
		t.Errorf("the table changed: %s", h)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(re-measured on 2026-12-14 for 2.5.28: nothing new to measure, no request added or changed, the table and its hash as 2.5.27's") {
		t.Error("no dated line for 2.5.28")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.28 by the owner's decision of 2026-12-14 (2.5.28: no request added or changed" /* 2.5.29 names the line (r2529version_test.go) */, "when the fix is ready.. make it live",
		"as for 2.5.27 by the owner's decision of 2026-12-12"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.28-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.28.exe", "ZZ TEST", "typing", "2 s", "made-up", "same id", "not written over", "cannot save its settings", "Moved to the new computer key"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.28 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.28-notes.md")), " ")
	for _, w := range []string{"never written over", ".bak", "can be saved", "notTaken", "409", "moved", "tally.ini", "No request added or changed", "rekey2528_test.go"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.28 notes do not say %q", w)
		}
	}
}
