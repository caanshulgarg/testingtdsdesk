package main

// bridge 2.5.35 (next-bridge-datafolder): the version. No request added, none of a new kind; the table and its hash as
// 2.5.34's. Made-up names only.
import (
	"os"
	"strings"
	"testing"
)

func TestR2535Version(t *testing.T) {
	if BridgeVersion != "2.5.35" || !newerVersion("2.5.35", "2.5.34") || newerVersion("2.5.34", "2.5.35") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.35-test-sheet.txt", "../docs/bridge-2.5.35-notes.md"} {
		if _, err := os.Stat(f); err != nil {
			t.Fatal(err)
		}
	}
	if len(tallyAllowList) != r2521Requests+1 {
		t.Errorf("2.5.35 adds no request: %d on the allow-list", len(tallyAllowList))
	}
	if h := allowListHash(allowListRows()); h != "0246864b97393598ecd42111b4fbb836b1342741cf0ce1160baa74d6117457ee" {
		t.Errorf("the table changed: %s", h)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(al, "(2.5.35, 2026-12-18: no new Tally request; 2.5.35 only reads this login's own tally.ini and looks for the install folder (the owner's standing approval of 16-Dec-2026 for necessary bridge changes; no request XML added)") {
		t.Error("no 2.5.35 line")
	}
	if strings.Contains(al, "for 2.5.35 by the owner's decision") {
		t.Error("2.5.35 names no owner's decision")
	}
	sheet := readText("../docs/bridge-2.5.35-test-sheet.txt")
	for _, w := range []string{"FinComBridge-Setup-2.5.35.exe", "ZZ TEST", "typing", "2 s", "made-up", "for ZZ TEST only", "Data:", "Nothing else changes"} {
		if !strings.Contains(sheet, w) {
			t.Errorf("the 2.5.35 test sheet does not say %q", w)
		}
	}
	notes := strings.Join(strings.Fields(readText("../docs/bridge-2.5.35-notes.md")), " ")
	for _, w := range []string{"No request added", "tally.ini", "Data:", "tally_post_place", "tally_folder_norm", "folderKey", "typing gate", "No AI", "2 s",
		"one request in flight", "postings first", "No server change", "No Windows build made"} {
		if !strings.Contains(notes, w) {
			t.Errorf("the 2.5.35 notes do not say %q", w)
		}
	}
}
