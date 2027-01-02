package main

// bridge 2.5.48: Tally speed and steadiness (the unchanged-number skips, next-oss-tallysync; the steady connected sign,
// quick reconnect, wake handling, clearer waits, full masters read on a company connect and the 256 MB reply cap,
// next-fix-tally-stable). Their own tests are ledsame_test.go and tallystable_test.go; this one pins the version and
// its notes.
import (
	"os"
	"strings"
	"testing"
)

func TestR2548Version(t *testing.T) {
	if BridgeVersion != "2.5.48" || !newerVersion("2.5.48", "2.5.47") || newerVersion("2.5.47", "2.5.48") || !newerVersion("2.5.48", "2.5.6") {
		t.Fatalf("version %s", BridgeVersion)
	}
	for _, f := range []string{"../docs/bridge-2.5.48-notes.md", "../docs/bridge-2.5.48-test-sheet.txt"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.48") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}
