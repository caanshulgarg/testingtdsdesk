package main

import (
	"crypto/sha256"
	"encoding/hex"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// --- 2.4.1 (release-241, the owner's decision of 09-Oct-2026: 2.4.1 ships WITHOUT the two data locations, moved to 2.4.2):
// the version; the allow-list's decision line (the owner's standing decision of 2026-10-06: no request on the list and no
// request shape changed) with 2.4.0's decision kept as history; the table and its hash unchanged (TestAllowListUnchanged);
// the add-on unchanged from 2.4.0 (no dp= line); the notes and the test sheet
func TestRelease241VersionAndDecisionLine(t *testing.T) {
	if BridgeVersion != "2.5.48" { // 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.41 (r2541version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go); 2.5.24 (r2524version_test.go); 2.5.23 (r2523version_test.go); 2.5.22 (r2522version_test.go); 2.5.21 (r2521version_test.go); 2.5.20 (r2520version_test.go); 2.5.19 (r2519_test.go); 2.5.18 (r2518_test.go); 2.5.17 (r2517_test.go); 2.5.16 (r2516_test.go); 2.5.15 (r2515_test.go); 2.5.14 (r2514_test.go); 2.5.13 (r2513_test.go); 2.5.12 (r2512_test.go); 2.5.11 (r2511_test.go); 2.5.10 (r2510pick_test.go); 2.5.9 (fastmeasure_test.go); 2.5.8 (nocompany258_test.go); 2.5.7 (fastentries_test.go); 2.5.6 (firstread_test.go); 2.5.5 (ledgers255_test.go, loginport255_test.go); 2.5.4 (r254_test.go); 2.5.3 (r253owntally_test.go); 2.5.2 (stock251_test.go); 2.5.1 (r251openings_test.go); 2.5.0 (r250dated_test.go); 2.4.9 (r249batch_test.go); 2.4.8 (r248anyport_test.go); 2.4.7 (r247pair_test.go); 2.4.6 (r246pair_test.go); 2.4.5 (r245_test.go): 2.4.1's decision kept as history

		t.Fatalf("BridgeVersion %s", BridgeVersion)
	}
	al := readText(filepath.Join("..", "docs", "tally-allowlist.md"))
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{
		"as for 2.4.1: the owner's standing decision of 2026-10-06: no request on the list and no request shape changed",
		"as for 2.4.0: the owner's decision of 2026-10-07"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	for _, v := range []string{"2.3.4", "2.3.5", "2.4.0", "2.4.1", "2.4.2", "2.4.3"} {
		if strings.Contains(al, "allowed for "+v+" by") {
			t.Errorf("the %s line is still an exception line (release-check accepts one version only)", v)
		}
	}
	// (2.4.3 changed the table: release243_test.go checks its hash)
	if shapeOf(allowListSamples2535()[vchObjectID]) != "ce0e72f74e72" /* 2.5.36: 2.5.35's request (expalloc2536_test.go) */ || shapeOf(allowListSamples()[vchByNumberID]) != "2167477221dc" {
		t.Errorf("the entry requests' shapes: object %s, by number %s", shapeOf(allowListSamples()[vchObjectID]), shapeOf(allowListSamples()[vchByNumberID]))
	}
	notes := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.4.1-notes.md"))), " ")
	for _, w := range []string{"2.4.1", "FinComVoucherByNumber", "reverses 2.3.4's L5", "or no voucher at all", "another type, date or number", "starting day",
		"older than 3 days and not just asked", "bankdate.json", "received_at", "moved to 2.4.2", "No migration", "arc-ui", "No AI in the bridge", "add-on unchanged from 2.4.0"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.4.1 notes do not say %q", w)
		}
	}
	// the add-on is 2.4.0's: no data-folder line (the two data locations moved to 2.4.2)
	tdl := readText(filepath.Join("addon", "FinComRecorder.tdl"))
	if strings.Contains(tdl, "|dp=") || strings.Contains(tdl, "vDP") {
		t.Error("the add-on writes the data folder (2.4.2's feature)")
	}
	if strings.Contains(notes, "|dp=") || strings.Contains(notes, "tally_company_source") {
		t.Error("the notes describe the data locations as in 2.4.1")
	}
	sheet := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.4.1-test-sheet.txt"))), " ")
	for _, w := range []string{"2.4.1", "FinComBridge-Setup-2.4.1.exe", "HOW TO ROLL BACK (go back to 2.4.0)", "TRIAL 241", "no migration", "moved to 2.4.2"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.4.1 test sheet does not say %q", w)
		}
	}
}

// review L9 of next-241: release-check's step 4 passes: docs/tally-allowlist.md changed since the last release row, so its
// newest "re-measured on" date is not before that row's date (as 2.3.5 did, rows, shapes and the table hash unchanged)
func TestRelease241AllowListStep4(t *testing.T) {
	al := readText(filepath.Join("..", "docs", "tally-allowlist.md"))
	cl := readText(filepath.Join("..", "docs", "RELEASE-CHECKLIST.md"))
	var last []string
	on := false
	for _, l := range strings.Split(cl, "\n") {
		switch {
		case strings.HasPrefix(l, "## Release log"):
			on = true
		case strings.HasPrefix(l, "## "):
			on = false
		case on && regexp.MustCompile(`^\|\s*[0-9]`).MatchString(l):
			last = strings.Split(l, "|")
		}
	}
	if len(last) < 4 {
		t.Fatal("no release log row")
	}
	lastDate, lastHash := strings.Trim(strings.TrimSpace(last[2]), "`"), strings.Trim(strings.TrimSpace(last[3]), "`")
	sum := sha256.Sum256([]byte(al))
	if strings.HasPrefix(hex.EncodeToString(sum[:]), lastHash) {
		return // unchanged since the last release
	}
	newest := ""
	for _, m := range regexp.MustCompile(`(?i)re-measured on (\d{4}-\d{2}-\d{2})`).FindAllStringSubmatch(al, -1) {
		if m[1] > newest {
			newest = m[1]
		}
	}
	if newest < lastDate {
		t.Fatalf("the allow-list changed since %s (%s) but its newest 're-measured on' is %q", lastDate, lastHash, newest)
	}
	if !strings.Contains(al, "re-measured on "+newest) || !regexp.MustCompile(`re-measured on `+newest+`[^\n]*allowed for `+regexp.QuoteMeta(BridgeVersion)).MatchString(al) {
		t.Errorf("the dated line does not name %s", BridgeVersion)
	}
}
