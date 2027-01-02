package main

// bridge 2.5.34 (next-bridge-2534-vchno; the owner's standing approval of necessary bridge changes): the version. No request
// added, none of a new kind; the table and its hash as 2.5.33's. Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

func TestR2534Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go) */ || !newerVersion("2.5.34", "2.5.33") || newerVersion("2.5.33", "2.5.34") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.34-test-sheet.txt", "../docs/bridge-2.5.34-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.34 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	if h := allowListHash(allowListRows2535()); h != "0246864b97393598ecd42111b4fbb836b1342741cf0ce1160baa74d6117457ee" {
		t.Errorf("the table changed: %s", h)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(re-measured on 2026-12-17 for 2.5.34: nothing new to measure, no request added") {
		t.Error("no dated line for 2.5.34")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.34 by the owner's decision of 2026-12-17 (2.5.34: no request added" /* 2.5.35 names the line (r2535version_test.go) */, "the FinComVoucherTypes already here",
		"the table and its hash as 2.5.33's", "as for 2.5.33 by the owner's decision of 2026-12-17"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.34-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.34.exe", "ZZ TEST", "typing", "2 s", "made-up", "for ZZ TEST only", "Automatic (Manual Override)",
		"does not guess the next number", "exactly one voucher per line", "Nothing else changes"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.34 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.34-notes.md")), " ")
	for _, w := range []string{"No request added", "FinComVoucherTypes", "Automatic (Manual Override)", "numberWhy", "numberMethod", "typing gate", "Migration 237 written, NOT run", "notSent",
		"tally.ini", "No AI", "2 s", "one request in flight", "postings first"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.34 notes do not say %q", w)
		}
	}
}
