package main

// bridge 2.5.16 (the security review's findings, test first): nothing new is asked of Tally. The items' own tests:
//  1. the FVU from this computer's settings, its fingerprint confirmed (r2516fvu_test.go)
//  2. the service's settings in its own folder, its fixed settings (r2516service_test.go)
//  3. the recorder files each user's own; the add-on line only in a tally.ini one person uses (r2516recorder_test.go;
//     tests/run_beat254_ingest.py)
//  4. a new bridge key at every pairing; FinCom's sites by build; refusals logged with a cap (r2516key_test.go)
//  5. the 2.5.15 review's two lows (r2516low_test.go; tests/run_post_ok_ingest.py)
// The allow-list (docs/tally-allowlist.md): wording only (TestAllowListUnchanged).
import (
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestR2516Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go) */ || !newerVersion("2.5.16", "2.5.15") || newerVersion("2.5.15", "2.5.16") { // 2.5.18 (r2518_test.go); 2.5.17 (r2517_test.go)
		t.Fatalf("version %s", BridgeVersion)
	}
	if _, err := os.Stat("../docs/bridge-2.5.16-test-sheet.txt"); err != nil {
		t.Fatal(err)
	}
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.16 by the owner's standing decision of 2026-10-06", "the requests are 2.5.15's" /* 2.5.17 names the line (r2517_test.go) */, "as for 2.5.15 by the owner's standing decision of 2026-10-06"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !regexp.MustCompile(`re-measured on 2026-11-13 for 2\.5\.16: no request was measured again[^\n]*2\.5\.16 allowed by the owner's standing decision of 2026-10-06`).MatchString(al) {
		t.Error("no dated line for 2.5.16")
	}
	if strings.Contains(line, "allowed for 2.5.15 by") || strings.Contains(al, "allowed for 2.5.15 by") {
		t.Error("2.5.15's line is still worded as the current one")
	}
}
