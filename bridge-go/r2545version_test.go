package main

// bridge 2.5.45 (next-bridge-late-recheck-1229): the version. A posting queued more than 30 minutes ago looks in Tally
// for the part about to go (latecheck.go) with TDSDeskDupCheck, already on the allow-list and pinned; no request added
// and no request's XML changed.
import (
	"os"
	"strings"
	"testing"
)

func TestR2545Version(t *testing.T) {
	if BridgeVersion != "2.5.45" || !newerVersion("2.5.45", "2.5.42") || newerVersion("2.5.42", "2.5.45") || !newerVersion("2.5.45", "2.5.43") || !newerVersion("2.5.45", "2.5.44") {
		t.Fatalf("version %s", BridgeVersion)
	}
	// the allow-list's requests as 2.5.42's, none added or removed
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) {
		t.Errorf("a request added or removed in 2.5.45: %d on the allow-list", len(tallyAllowList))
	}
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"allowed for 2.5.45 by the owner's decision of 2026-12-29", "the table and its hash as 2.5.42's", "TDSDeskDupCheck"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !strings.Contains(al, "(re-measured on 2026-12-29 for 2.5.45: nothing new to measure, no request added, no request shape changed") {
		t.Error("no dated line for 2.5.45")
	}
	for _, f := range []string{"../docs/bridge-2.5.45-notes.md", "../docs/bridge-2.5.45-test-sheet.txt"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.45") || !strings.Contains(string(b), "30 minutes") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}
