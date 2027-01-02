package main

// bridge 2.5.42 (next-fvu12): the version. FVU 1.2 for the forms of the Income-tax Act, 2025 (fvu.go fvu12Run); no
// request to Tally added or changed (the FVU runs as a process of its own and sends nothing to Tally).
import (
	"os"
	"strings"
	"testing"
)

func TestR2542Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go) */ || !newerVersion("2.5.42", "2.5.41") || newerVersion("2.5.41", "2.5.42") {
		t.Fatalf("version %s", BridgeVersion)
	}
	// the allow-list's requests as 2.5.41's, none added or removed
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) {
		t.Errorf("a request added or removed in 2.5.42: %d on the allow-list", len(tallyAllowList))
	}
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.42 by the owner's decision of 2026-12-19" /* 2.5.46 names the line (r2546version_test.go) */, `"Approve migration and bridge also..dont ask it for approval"`,
		"the table and its hash as 2.5.41's", "FVU 1.2"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !strings.Contains(al, "(re-measured on 2026-12-26 for 2.5.42: nothing new to measure, no request added, no request shape changed") {
		t.Error("no dated line for 2.5.42")
	}
	for _, f := range []string{"../docs/bridge-2.5.42-notes.md", "../docs/bridge-2.5.42-test-sheet.txt"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.42") || !strings.Contains(string(b), "FVU 1.2") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}
