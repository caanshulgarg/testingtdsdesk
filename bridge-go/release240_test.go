package main

import (
	"crypto/md5"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// --- 2.4.0 (release-240): the version; the allow-list's decision line quoting the owner's approval of the one request
// changed (next-tds, 07-Oct-2026) and keeping 2.3.5's and 2.3.4's as history; the notes and the test sheet naming each
// item with the owner's words where they are recorded; and the cloud's 63 and 67 carrying ONE combined
// tally_recorder_line (whichever runs last leaves the same function)
func TestRelease240VersionAndDecisionLine(t *testing.T) {
	if BridgeVersion != "2.5.48" { // 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.41 (r2541version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go); 2.5.37 (r2537version_test.go); 2.5.36 (r2536version_test.go); 2.5.35 (r2535version_test.go); 2.5.34 (r2534version_test.go); 2.5.33 (r2533version_test.go); 2.5.32 (r2532version_test.go); 2.5.31 (r2531version_test.go); 2.5.30 (r2530version_test.go); 2.5.29 (r2529version_test.go); 2.5.28 (r2528version_test.go); 2.5.27 (r2527version_test.go); 2.5.26 (r2526version_test.go); 2.5.25 (r2525version_test.go); 2.5.24 (r2524version_test.go); 2.5.23 (r2523version_test.go); 2.5.22 (r2522version_test.go); 2.5.21 (r2521version_test.go); 2.5.20 (r2520version_test.go); 2.5.19 (r2519_test.go); 2.5.18 (r2518_test.go); 2.5.17 (r2517_test.go); 2.5.16 (r2516_test.go); 2.5.15 (r2515_test.go); 2.5.14 (r2514_test.go); 2.5.13 (r2513_test.go); 2.5.12 (r2512_test.go); 2.5.11 (r2511_test.go); 2.5.10 (r2510pick_test.go); 2.5.9 (fastmeasure_test.go); 2.5.8 (nocompany258_test.go); 2.5.7 (fastentries_test.go); 2.5.6 (firstread_test.go); 2.5.5 (ledgers255_test.go, loginport255_test.go); 2.5.4 (r254_test.go); 2.5.3 (r253owntally_test.go); 2.5.2 (stock251_test.go); 2.5.1 (r251openings_test.go); 2.5.0 (r250dated_test.go); 2.4.9 (r249batch_test.go); 2.4.8 (r248anyport_test.go); 2.4.7 (r247pair_test.go); 2.4.6 (r246pair_test.go); 2.4.5 (r245_test.go): this release's decisions kept as history
		t.Fatalf("BridgeVersion %s", BridgeVersion)
	}
	al := readText(filepath.Join("..", "docs", "tally-allowlist.md"))
	line := group(`(?m)^(First table: .*)$`, al, 1)
	for _, w := range []string{
		"as for 2.4.0: the owner's decision of 2026-10-07", // 2.4.1: kept as history (release241_test.go)
		`"Ask for all fields of the TDS list and its sub-list on FinComVoucherByMaster, FinComVoucherByNumber and test forms A and C. One entry per request, read only, nothing else added. Work out the rate as tax divided by assessable amount where Tally stores 0, and mark it as worked out."`,
		"FinComVoucherByNumber's fetch adds the two items (its shape 111afcb61eb9 -> 2167477221dc",
		"FinComVoucherObject is unchanged byte for byte (ce0e72f74e72",
		`"renumbering yes"`,
		"as for 2.3.5: the owner's standing decision of 2026-10-06: no request on the list and no request shape changed",
		"as for 2.3.4: the owner's decision of 2026-10-08: the entry request is FinComVoucherObject"} {
		if !strings.Contains(line, w) {
			t.Errorf("the decision line does not say %q", w)
		}
	}
	// release-check accepts one version only
	for _, v := range []string{"2.3.4", "2.3.5"} {
		if strings.Contains(al, "allowed for "+v+" by") {
			t.Errorf("the %s line is still an exception line", v)
		}
	}
	if shapeOf(allowListSamples2535()[vchObjectID]) != "ce0e72f74e72" /* 2.5.36: 2.5.35's request (expalloc2536_test.go) */ || shapeOf(allowListSamples()[vchByNumberID]) != "2167477221dc" {
		t.Errorf("the entry requests' shapes: object %s, by number %s", shapeOf(allowListSamples()[vchObjectID]), shapeOf(allowListSamples()[vchByNumberID]))
	}
	notes := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.4.0-notes.md"))), " ")
	for _, w := range []string{"2.4.0", "next-inflight", "next-reask", "next-userfile", "next-tds", "next-outbox", "next-realtime",
		"next-selfcheck", "next-masterhook", "next-renumber", "next-push", "next-connect",
		"Its merge is reverted", "NOT in it", "One combined release", "from 2.3.3 straight to 2.4.0", "next-bankdate", "next-ledpage", "next-uploadpage", "next-sentry", "next-outbox-app",
		"Ask for all fields of the TDS list and its sub-list on FinComVoucherByMaster, FinComVoucherByNumber and test forms A and C.",
		"renumbering yes", "The 2-second stop itself is unchanged", "Unit and Employee are left out", "Not shipped in 2.4.0: the add-on hooks no master form", "run 37840646524",
		"$$SysInfo:WindowsUser", "10 s for the nightly bank-date list, outside office hours only, by the owner's decision of 2026-10-09", "The night's work starts at 19:00 (the end of office hours), not 02:00, by the owner's decision of 2026-10-09", "migrations 62, 63, 64, 65, 66 and 67", "ONE combined text", "NOT built", "No AI in the bridge"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.4.0 notes do not say %q", w)
		}
	}
	sheet := strings.Join(strings.Fields(readText(filepath.Join("..", "docs", "bridge-2.4.0-test-sheet.txt"))), " ")
	for _, w := range []string{"2.4.0", "FinComBridge-Setup-2.4.0.exe", "HOW TO ROLL BACK (go back to 2.3.3)", "docs/bridge-2.3.4-test-sheet.txt", "docs/bridge-2.3.5-test-sheet.txt", "|w=", "TRIAL 240",
		"migration-63-recorder-repeat.sql", "migration-67-recorder-renumbered.sql", "SEND NOTHING (no master hook in 2.4.0)"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.4.0 test sheet does not say %q", w)
		}
	}
	// 63 and 67: one combined tally_recorder_line, both files the same text, each its own marked lines
	fn := func(f string) string {
		b, err := os.ReadFile(filepath.Join("..", "server", "tally-cloud", f))
		if err != nil {
			t.Fatal(err)
		}
		s := string(b)
		i := strings.Index(s, "create or replace function public.tally_recorder_line(")
		j := strings.Index(s, "$function$;")
		if i < 0 || j < i {
			t.Fatalf("%s: no tally_recorder_line", f)
		}
		return s[i:j]
	}
	m63, m67 := fn("migration-63-recorder-repeat.sql"), fn("migration-67-recorder-renumbered.sql")
	if m63 != m67 {
		t.Errorf("63 and 67 carry different tally_recorder_line texts (md5 %x, %x)", md5.Sum([]byte(m63)), md5.Sum([]byte(m67)))
	}
	for _, w := range []string{"-- 63", "already have this line", "-- 67", "renumbered in Tally"} {
		if !strings.Contains(m63, w) {
			t.Errorf("the combined tally_recorder_line lacks %q", w)
		}
	}
	mo := readText(filepath.Join("..", "docs", "MIGRATION-ORDER.md"))
	if !strings.Contains(mo, "→ 60 → 68 → 70 → 62 → 63 → 64 → 65 → 66 → 67") || !strings.Contains(mo, "→ 60 → 68 → 70 → 62 → 67 → 63 → 64 → 65 → 66") {
		t.Error("docs/MIGRATION-ORDER.md does not give both orders with 63 and 67 swapped")
	}
}
