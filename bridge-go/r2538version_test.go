package main

// bridge 2.5.38 (next-post-autoheal): the version. A ledger Tally says "does not exist" while the held list has it: read
// again by its MasterID and the entry sent again with Tally's exact name, in the posting run that hit it (heal2538.go);
// the cloud's daily recheck looks for an entry by its FinCom mark, one look a company and date a day. No request added
// or changed (FinComLedgers and FinComTag, each exactly as built). Made-up names only.
import (
	"os"
	"testing"
)

func TestR2538Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go) */ || !newerVersion("2.5.38", "2.5.37") || newerVersion("2.5.37", "2.5.38") {
		t.Fatalf("version %s", BridgeVersion)
	}
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) /* 2.5.39 (r2539version_test.go) */ {
		t.Errorf("a request added or removed after 2.5.36: %d on the allow-list", len(tallyAllowList))
	}
	if _, err := os.Stat("../docs/bridge-2.5.38-notes.md"); err != nil {
		t.Fatal(err)
	}
}
