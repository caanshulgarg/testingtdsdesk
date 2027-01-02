package main

// bridge 2.5.32 (next-fix-postfails; the owner's decision of 16-Dec-2026: "don't ask to build it.. whatever is
// necessary.. should be done automatically...there should be minimum to nil that should be done in tally"): the version.
// No request added, none of a new kind; the table and its hash as 2.5.31's. Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

func TestR2532Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go) */ || !newerVersion("2.5.32", "2.5.31") || newerVersion("2.5.31", "2.5.32") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.32-test-sheet.txt", "../docs/bridge-2.5.32-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.32 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	if h := allowListHash(allowListRows2535()); h != "0246864b97393598ecd42111b4fbb836b1342741cf0ce1160baa74d6117457ee" {
		t.Errorf("the table changed: %s", h)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(re-measured on 2026-12-17 for 2.5.32: nothing new to measure, no request added") {
		t.Error("no dated line for 2.5.32")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.32 by the owner's decision of 2026-12-16 (2.5.32: no request added" /* 2.5.33 names the line (r2533version_test.go) */, "don't ask to build it",
		"minimum to nil that should be done in tally", "FinComTag already here", "the table and its hash as 2.5.31's",
		"as for 2.5.31 by the owner's decision of 2026-12-16"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	sheet := readText("../docs/bridge-2.5.32-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.32.exe", "ZZ TEST", "typing", "2 s", "made-up", "for ZZ TEST only", "Ledger '...' does not exist!", "Day Book shows exactly one voucher per line", "not sent again", "Nothing else changes"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.32 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.32-notes.md")), " ")
	for _, w := range []string{"No request added", "FinComTag", "readBackPart", "never judged", "parked case", "typing gate", "No migration", "tally.ini", "No AI",
		"minimum to nil that should be done in tally"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.32 notes do not say %q", w)
		}
	}
}
