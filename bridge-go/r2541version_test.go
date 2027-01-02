package main

// bridge 2.5.41 (tally-connect-w2): the version. No request to Tally added or changed (the owner, 22-Dec-2026: "Ok build"
// for the Tally-connect design): the setup's one-time link goes to FinCom's cloud only (pairtoken2541_test.go).
import (
	"os"
	"strings"
	"testing"
)

func TestR2541Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go) */ || !newerVersion("2.5.41", "2.5.40") || newerVersion("2.5.40", "2.5.41") {
		t.Fatalf("version %s", BridgeVersion)
	}
	// the allow-list's requests as 2.5.40's, none added or removed (one row's words changed: readspeed2541_test.go)
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) {
		t.Errorf("a request added or removed in 2.5.41: %d on the allow-list", len(tallyAllowList))
	}
	line := group(`(?m)^(First table: .*)$`, readText("../docs/tally-allowlist.md"), 1)
	for _, w := range []string{"as for 2.5.41 by the owner's decision of 2026-12-19" /* 2.5.46 names the line (r2546version_test.go) */, `"Approve migration and bridge also..dont ask it for approval"`,
		`"Ok build"`, "no request added and no request's XML changed", "the table's hash is new"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	for _, f := range []string{"../docs/bridge-2.5.41-notes.md", "../docs/bridge-2.5.41-test-sheet.txt"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.41") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}
