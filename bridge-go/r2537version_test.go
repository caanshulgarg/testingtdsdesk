package main

// bridge 2.5.37 (next-bridge-masters): the version. Masters read automatically, bounded and precise (masters2537.go);
// no request added or changed (2.5.36's table), by the owner's standing approval of 16-Dec-2026. Made-up names only.
import "testing"

func TestR2537Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go); 2.5.47 (r2547version_test.go); 2.5.46 (r2546version_test.go); 2.5.42 (r2542version_test.go); 2.5.40 (r2540version_test.go); 2.5.39 (r2539version_test.go); 2.5.38 (r2538version_test.go) */ || !newerVersion("2.5.37", "2.5.36") || newerVersion("2.5.36", "2.5.37") {
		t.Fatalf("version %s", BridgeVersion)
	}
	if requestsBefore2536() != r2521Requests+1 || len(tallyAllowList) != r2521Requests+1+len(added2536)+len(added2539) /* 2.5.39 (r2539version_test.go) */ {
		t.Errorf("a request added or removed after 2.5.36: %d on the allow-list", len(tallyAllowList))
	}
}
