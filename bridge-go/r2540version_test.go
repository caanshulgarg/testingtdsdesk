package main

// bridge 2.5.40 (next-batch-isolate): the version. No request added or changed (the owner, 20-Dec-2026: "1 bad entry should
// not hold complete batch"; "Speed of posting must improve..it should not hamper at all"): FinComTag and FinComCompany are
// asked as built (batchiso2540_test.go, speed2540_test.go).
import (
	"os"
	"strings"
	"testing"
)

func TestR2540Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.41 (r2541version_test.go) */ || !newerVersion("2.5.40", "2.5.39") || newerVersion("2.5.39", "2.5.40") {
		t.Fatalf("version %s", BridgeVersion)
	}
	// the allow-list unchanged: 2.5.39's requests, none added or removed
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) {
		t.Errorf("a request added or removed in 2.5.40: %d on the allow-list", len(tallyAllowList))
	}
	for _, id := range []string{"FinComTag", "FinComCompany"} {
		if _, ok := tallyAllowList[id]; !ok {
			t.Errorf("%s not on the allow-list", id)
		}
	}
	line := group(`(?m)^(First table: .*)$`, readText("../docs/tally-allowlist.md"), 1)
	for _, w := range []string{"as for 2.5.40 by the owner's decision of 2026-12-19" /* 2.5.41 names the line (r2541version_test.go) */, `"Approve migration and bridge also..dont ask it for approval"`,
		`"1 bad entry should not hold complete batch"`, "no request added or changed, the table and its hash as 2.5.39's"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	for _, f := range []string{"../docs/bridge-2.5.40-notes.md", "../docs/bridge-2.5.40-test-sheet.txt"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.40") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}
