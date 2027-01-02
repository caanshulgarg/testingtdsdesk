package main

// bridge 2.5.22 (next-bridge-2522): the version. The beat says per linked company why it is not read (skip), why it
// has no change numbers (numbersWhy) and its add-on not heard (addonSilent): tell2522.go, addonsilent2522.go. No request
// is added to Tally and the allow-list's table and hash stay 2.5.21's; the decision and dated lines name 2.5.22 by the
// owner's standing decision of 2026-10-06 (docs/tally-allowlist.md).
import (
	"os"
	"strings"
	"testing"
)

func TestR2522Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go); 2.5.24 (r2524version_test.go); 2.5.23 (r2523version_test.go) */ || !newerVersion("2.5.22", "2.5.21") || newerVersion("2.5.21", "2.5.22") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.22-test-sheet.txt", "../docs/bridge-2.5.22-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	al := readText("../docs/tally-allowlist.md")
	if requestsBefore2525() != r2521Requests { // 2.5.25 adds FinComEmployeeMaster (r2525version_test.go)
		t.Errorf("2.5.22 adds no request: %d on the allow-list, 2.5.21 had %d", requestsBefore2525(), r2521Requests)
	}
	// the table and its hash as 2.5.21's
	if h := allowListHash(allowListRows2524()); h != r2522TableHash { // the doc's table is 2.5.25's since (r2525version_test.go)
		t.Errorf("the allow-list table changed: %s", h)
	}
	if !strings.Contains(al, "(re-measured on 2026-11-24 for 2.5.22: nothing new to measure, no request added or changed") {
		t.Error("no dated line for 2.5.22")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.22 by the owner's standing decision of 2026-10-06 (2.5.22: no request added or changed" /* 2.5.23 names the line (r2523version_test.go) */, "as for 2.5.21 by the owner's standing decision of 2026-10-06"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.22-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.22.exe", "ZZ TEST", "typing", "ownerUnknown", "addonSilent", "no new request"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.22 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.22-notes.md")), " ")
	for _, w := range []string{`"skip":`, `"numbersWhy":`, `"addonSilent":`, "No new request to Tally", "privacy rule", "FinComDayHeadsPart"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.22 notes do not say %q", w)
		}
	}
}

// 2.5.21's table hash (docs/tally-allowlist.md): 2.5.22 keeps it
const r2522TableHash = "86bfeef4aa62999854852cee4177f293b88d8d81d428fb376f2e566472dd63b0"
