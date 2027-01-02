package main

// bridge 2.5.39 (next-parked-read): the version. One request added, FinComParked: Tally's parked entries (ErrorVouchers),
// read only, by the owner's words of 19-Dec-2026 (parked2539.go). Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

// the requests 2.5.39 adds
var added2539 = []string{parkedID}

func TestR2539Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go) */ || !newerVersion("2.5.39", "2.5.38") || newerVersion("2.5.38", "2.5.39") {
		t.Fatalf("version %s", BridgeVersion)
	}
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) {
		t.Errorf("a request other than FinComParked added or removed: %d on the allow-list", len(tallyAllowList))
	}
	a := tallyAllowList[parkedID]
	if a.maxSec != 0 || a.measuredOn != "" || a.measureOnly || !strings.Contains(a.purpose, "NOT yet measured") ||
		!strings.Contains(a.purpose, "allowed for 2.5.39 by the owner's decision of 2026-12-19 (read Tally's parked entries)") {
		t.Errorf("the row: %+v", a)
	}
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.39 by the owner's decision of 2026-12-19 (read Tally's parked entries)", /* 2.5.40 names the line (r2540version_test.go) */
		`"Rather than this give me something in my own client or dont give just make it live and will check there only"`,
		"ONE new request only", "no other request or change is approved by these words"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !strings.Contains(al, "(re-measured on 2026-12-19 for 2.5.39: ") {
		t.Error("no dated line for 2.5.39")
	}
	if _, err := os.Stat("../docs/bridge-2.5.39-notes.md"); err != nil {
		t.Fatal(err)
	}
}
