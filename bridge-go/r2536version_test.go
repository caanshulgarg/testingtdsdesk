package main

// bridge 2.5.36 (next-bridge-expalloc): the version. The entry request reads expense allocation lines (the owner's
// decision of 19-Dec-2026: "Approved, read expense allocation lines too"; expalloc2536_test.go) and one request is added,
// FinComStockPositions (the owner's decision of 19-Dec-2026: "Approved, read stock positions too"; stockpos2536_test.go).
// Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

func TestR2536Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go) */ || !newerVersion("2.5.36", "2.5.35") || newerVersion("2.5.35", "2.5.36") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.36-test-sheet.txt", "../docs/bridge-2.5.36-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) /* 2.5.39 (r2539version_test.go) */ {
		t.Errorf("2.5.36's requests: %d on the allow-list", len(tallyAllowList))
	}
	// the table is 2.5.35's but for the entry request's FETCHLIST and row words, and 2.5.36's new rows
	if h := allowListHash(allowListRows2535()); h != "0246864b97393598ecd42111b4fbb836b1342741cf0ce1160baa74d6117457ee" {
		t.Errorf("a row other than 2.5.36's changed: %s", h)
	}
	if shapeOf(allowListSamples()[vchObjectID]) != vchObjectShape2536 || !strings.Contains(tallyAllowList[vchObjectID].purpose, "allowed for 2.5.36 by the owner's decision of 2026-12-19 (read EXPENSEALLOCATIONS lines)") {
		t.Error("the entry request's row")
	}
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	words := []string{"as for 2.5.36 by the owner's decision of 2026-12-19 (read EXPENSEALLOCATIONS lines)", `"Approved, read expense allocation lines too"`,
		"as for 2.5.35 by the owner's standing decision of 2026-10-06"}
	if len(added2536) > 0 {
		words = append(words, "as for 2.5.36 by the owner's decision of 2026-12-19 (read stock positions)", `"Approved, read stock positions too"`)
	}
	for _, w := range words {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !strings.Contains(al, "(re-measured on 2026-12-19 for 2.5.36: ") {
		t.Error("no dated line for 2.5.36")
	}
	sheet := readText("../docs/bridge-2.5.36-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.36.exe", "ZZ TEST", "typing", "2 s", "made-up", "for ZZ TEST only", "freight"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.36 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.36-notes.md")), " ")
	for _, w := range []string{"Approved, read expense allocation lines too", "EXPENSEALLOCATIONS", "d9c4ab5f0a83", "typing gate", "No AI", "2 s",
		"one request in flight", "postings first", "No Windows build made"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.36 notes do not say %q", w)
		}
	}
}
