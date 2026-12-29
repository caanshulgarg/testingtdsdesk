package main

// bridge 2.5.44 (next-fix-conn-guarantee-1229): the version. The light company list asked again sooner after a Tally
// start (quickask2543.go), the tray's posting line says to keep Tally and the company open; no request to Tally added
// or changed (the acceptance tests: connaccept_test.go, docs/TALLY-ACCEPTANCE.md).
import (
	"os"
	"strings"
	"testing"
)

func TestR2544Version(t *testing.T) {
	if BridgeVersion != "2.5.44" || !newerVersion("2.5.44", "2.5.42") || newerVersion("2.5.42", "2.5.44") {
		t.Fatalf("version %s", BridgeVersion)
	}
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) {
		t.Errorf("a request added or removed in 2.5.44: %d on the allow-list", len(tallyAllowList))
	}
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"allowed for 2.5.44 by the owner's decision of 2026-12-29", "no request added and no request's XML changed"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !strings.Contains(al, "(re-measured on 2026-12-29 for 2.5.44: nothing new to measure") {
		t.Error("no dated line for 2.5.44")
	}
	for _, f := range []string{"../docs/bridge-2.5.44-notes.md", "../docs/bridge-2.5.44-test-sheet.txt", "../docs/TALLY-ACCEPTANCE.md"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.44") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}
