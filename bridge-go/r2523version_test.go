package main

// bridge 2.5.23 (next-fix-post-readback; the owner's "fix bridge hold" of 03-Dec-2026): the version. A day FinCom marks
// "posted" is read once despite this bridge's own 24-hour hold (posted2523.go). No request is added or changed: the
// allow-list's table and hash stay 2.5.21's (as 2.5.22 kept them); the decision and dated lines name 2.5.23 by the owner's
// standing decision of 2026-10-06 (docs/tally-allowlist.md).
import (
	"os"
	"strings"
	"testing"
)

func TestR2523Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go); 2.5.24 (r2524version_test.go) */ || !newerVersion("2.5.23", "2.5.22") || newerVersion("2.5.22", "2.5.23") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.23-test-sheet.txt", "../docs/bridge-2.5.23-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	al := readText("../docs/tally-allowlist.md")
	if requestsBefore2525() != r2521Requests { // 2.5.25 adds FinComEmployeeMaster (r2525version_test.go)
		t.Errorf("2.5.23 adds no request: %d on the allow-list, 2.5.21 had %d", requestsBefore2525(), r2521Requests)
	}
	if h := allowListHash(allowListRows2524()); h != r2522TableHash { // the doc's table is 2.5.25's since (r2525version_test.go)
		t.Errorf("the allow-list table changed: %s", h)
	}
	if !strings.Contains(al, "(re-measured on 2026-12-03 for 2.5.23: nothing new to measure, no request added or changed") {
		t.Error("no dated line for 2.5.23")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.23 by the owner's standing decision of 2026-10-06 (2.5.23: no request added or changed" /* 2.5.24 names the line (r2524version_test.go) */, "as for 2.5.22 by the owner's standing decision of 2026-10-06"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.23-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.23.exe", "ZZ TEST", "typing", "posted", "no new request", "2 s"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.23 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.23-notes.md")), " ")
	for _, w := range []string{`"posted":`, "No new request to Tally", "once", "24 hours", "migration 227", "dayRetry"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.23 notes do not say %q", w)
		}
	}
}
