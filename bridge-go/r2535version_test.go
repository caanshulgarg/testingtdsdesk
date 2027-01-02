package main

// bridge 2.5.35 (next-bridge-datafolder): the version. No request added, none of a new kind; the table and its hash as
// 2.5.34's. Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

func TestR2535Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go) */ || !newerVersion("2.5.35", "2.5.34") || newerVersion("2.5.34", "2.5.35") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.35-test-sheet.txt", "../docs/bridge-2.5.35-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if requestsBefore2536() != r2521Requests+1 { // 2.5.36 (expalloc2536_test.go)
		t.Errorf("2.5.35 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	if h := allowListHash(allowListRows2535()); h != "0246864b97393598ecd42111b4fbb836b1342741cf0ce1160baa74d6117457ee" {
		t.Errorf("the table changed: %s", h)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(re-measured on 2026-12-18 for 2.5.35: nothing new to measure, no request added, no request shape changed") {
		t.Error("no dated line for 2.5.35")
	}
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.35 by the owner's standing decision of 2026-10-06 (2.5.35: no request added, no request shape changed" /* 2.5.36 names the line (r2536version_test.go) */, "the table and its hash as 2.5.34's",
		"as for 2.5.34 by the owner's decision of 2026-12-17"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	own := strings.SplitN(line, "; as for 2.5.34", 2)[0] + group(`(?m)^(\(re-measured on 2026-12-18 for 2\.5\.35.*)$`, al, 1)
	if strings.Contains(own, "16-Dec-2026") || strings.Contains(own, "for 2.5.35 by the owner's decision") {
		t.Error("2.5.35 cites only the owner's standing decision of 2026-10-06")
	}
	sheet := readText("../docs/bridge-2.5.35-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.35.exe", "ZZ TEST", "typing", "2 s", "made-up", "for ZZ TEST only", "Data:", "Nothing else changes"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.35 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.35-notes.md")), " ")
	for _, w := range []string{"No request added", "tally.ini", "Data:", "tally_post_place", "tally_folder_norm", "folderKey", "typing gate", "No AI", "2 s",
		"one request in flight", "postings first", "No server change", "No Windows build made"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.35 notes do not say %q", w)
		}
	}
}
