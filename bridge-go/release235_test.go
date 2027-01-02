package main

import (
	"path/filepath"
	"strings"
	"testing"
)

// --- 2.3.5: the version (release-240: 2.4.0 now, with 2.3.5's decision kept as history, "as for 2.3.5: ..."), the
// allow-list's decision line (the owner's standing decision of 2026-10-06: no request added or
// changed; TestAllowListUnchanged keeps the table and its hash as in 2.3.4), and the notes and test sheet with the owner's
// words for what 2.3.5 carries (the Tally pages, Clear notifications, the three held-line fixes and their conditions)
func TestRelease235VersionAndDecisionLine(t *testing.T) {
	if BridgeVersion != "2.5.48" { // 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.41 (r2541version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go); 2.5.24 (r2524version_test.go); 2.5.23 (r2523version_test.go); 2.5.22 (r2522version_test.go); 2.5.21 (r2521version_test.go); 2.5.20 (r2520version_test.go); 2.5.19 (r2519_test.go); 2.5.18 (r2518_test.go); 2.5.17 (r2517_test.go); 2.5.16 (r2516_test.go); 2.5.15 (r2515_test.go); 2.5.14 (r2514_test.go); 2.5.13 (r2513_test.go); 2.5.12 (r2512_test.go); 2.5.11 (r2511_test.go); 2.5.10 (r2510pick_test.go); 2.5.9 (fastmeasure_test.go); 2.5.8 (nocompany258_test.go); 2.5.7 (fastentries_test.go); 2.5.6 (firstread_test.go); 2.5.5 (ledgers255_test.go, loginport255_test.go); 2.5.4 (r254_test.go); 2.5.3 (r253owntally_test.go); 2.5.2 (stock251_test.go); 2.5.1 (r251openings_test.go); 2.5.0 (r250dated_test.go); 2.4.9 (r249batch_test.go); 2.4.8 (r248anyport_test.go); 2.4.7 (r247pair_test.go); 2.4.6 (r246pair_test.go); 2.4.5 (r245_test.go): this release's decisions kept as history
		t.Fatalf("BridgeVersion %s", BridgeVersion)
	}
	al := readText(filepath.Join("..", "docs", "tally-allowlist.md"))
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{
		"as for 2.3.5: the owner's standing decision of 2026-10-06: no request on the list and no request shape changed",
		"as for 2.3.4: the owner's decision of 2026-10-08: the entry request is FinComVoucherObject"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	for _, v := range []string{"2.3.4", "2.3.5"} {
		if strings.Contains(al, "allowed for "+v+" by") {
			t.Errorf("the %s line is still an exception line (release-check accepts one version only)", v)
		}
	}
	if !strings.Contains(al, "for 2.3.5: the table's rows and request shapes are unchanged since 2.3.4") {
		t.Error("no line saying 2.3.5 changed no row and no request shape")
	}
	notes := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.3.5-notes.md"))), " ")
	for _, w := range []string{"2.3.5", "tally option is so confusing", "if one time any notification is cleared then that notification should not appear",
		"the delete fix must keep the entry id and never create a line without it, and the refused-request change must not hide a real Tally failure from the try count",
		"migration 68", "No request to Tally is added or changed", "Clear notifications", "2.3.4"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.3.5 notes do not say %q", w)
		}
	}
	sheet := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.3.5-test-sheet.txt"))), " ")
	for _, w := range []string{"2.3.5", "FinComBridge-Setup-2.3.5.exe", "Clear notifications", "reading from Tally is stopped from FinCom", "ROLL BACK", "2.3.4"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.3.5 test sheet does not say %q", w)
		}
	}
}
