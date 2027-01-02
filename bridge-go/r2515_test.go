package main

// bridge 2.5.15 (13-Nov-2026, the owner's approval of five items): nothing new is asked of Tally. The items' own tests:
//  1. FinCom asked before each part of a queued posting (r2515postok_test.go; tests/run_post_ok_ingest.py)
//  2. an unreadable day is never sent as empty (r2515day_test.go)
//  3. safe file writes: fsync, rename, one .bak (r2515safe_test.go)
//  4. posting paused while posted-ids.json cannot be read (r2515record_test.go)
//  5. the self-update tried a second way, retried, and told to FinCom (r2515update_test.go; tests/run_beat2515_ingest.py)
// The allow-list (docs/tally-allowlist.md): wording only (the decision and dated lines, the stock row), no request changed.
import (
	"os"
	"regexp"
	"strings"
	"testing"
)

func TestR2515Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go) */ || !newerVersion("2.5.15", "2.5.14") || newerVersion("2.5.14", "2.5.15") { // 2.5.18 (r2518_test.go); 2.5.17 (r2517_test.go); 2.5.16 (r2516_test.go)
		t.Fatalf("version %s", BridgeVersion)
	}
	if _, err := os.Stat("../docs/bridge-2.5.15-test-sheet.txt"); err != nil {
		t.Fatal(err)
	}
	// the allow-list: wording only (the decision line, the dated line, the stock row's version word), no request changed
	al := readText("../docs/tally-allowlist.md")
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{"as for 2.5.15 by the owner's standing decision of 2026-10-06", "the requests are 2.5.14's" /* 2.5.16 names the line (r2516_test.go) */, "as for 2.5.14 by the owner's standing decision of 2026-10-06"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	if !regexp.MustCompile(`re-measured on 2026-11-13 for 2\.5\.15: no request was measured again[^\n]*2\.5\.15 allowed by the owner's standing decision of 2026-10-06`).MatchString(al) {
		t.Error("no dated line for 2.5.15")
	}
	if strings.Contains(line, "allowed for 2.5.14 by") {
		t.Error("2.5.14's line is still worded as the current one")
	}
	if strings.Contains(al, "allowed for 2.5.14 by") {
		t.Error("2.5.14's dated line is still worded as the current one (the release check's step 4 names one version only)")
	}
}
