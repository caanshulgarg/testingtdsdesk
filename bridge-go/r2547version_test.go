package main

// bridge 2.5.47 (next-bridge-selfupdate-1230, the owner's approval of 30-Dec-2026): the old bridges update themselves.
// The cause was never the bridge's code: 2.5.17-2.5.46 shipped latest.json without FinCom's signature, so every bridge
// said "The list of updates has no signature, so nothing was changed." 2.5.47 is 2.5.46 with a new version and its list
// signed. These tests walk the whole self-update through checkForUpdate with a made-up key and made-up versions, and
// check that the list shipped with this version names it, matches its program byte for byte and is signed.
import (
	"crypto"
	"crypto/rand"
	"crypto/rsa"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"
)

func TestR2547Version(t *testing.T) {
	if BridgeVersion != "2.5.48" /* 2.5.48 (r2548version_test.go) */ || !newerVersion("2.5.47", "2.5.46") || newerVersion("2.5.46", "2.5.47") || !newerVersion("2.5.47", "2.5.6") {
		t.Fatalf("version %s", BridgeVersion)
	}
	al := readText("../docs/tally-allowlist.md")
	if !strings.Contains(group(`(?m)^(First table: .*)$`, al, 1), "as for 2.5.47 by the owner's decision of 2026-12-30") /* 2.5.48 names the line (r2548version_test.go) */ ||
		!strings.Contains(al, "(re-measured on 2026-12-30 for 2.5.47: nothing new to measure, no request added, no request shape changed") {
		t.Error("the allow-list does not carry 2.5.47's decision and dated line")
	}
	for _, f := range []string{"../docs/bridge-2.5.47-notes.md", "../docs/bridge-2.5.47-test-sheet.txt"} {
		if b, err := os.ReadFile(f); err != nil || !strings.Contains(string(b), "2.5.47") {
			t.Fatalf("%s: %v", f, err)
		}
	}
}

// the list shipped with this version: names 2.5.47, its program and setup are beside it with the SHA-256 it lists, and
// 2.5.46's files stay downloadable (a computer that still needs a manual install of 2.5.46 is not stranded)
func TestR2547ShippedList(t *testing.T) {
	dir := filepath.Join("..", "assets-test", "bridge-go")
	if !exists(filepath.Join(dir, "latest.json")) {
		t.Fatal("no " + filepath.Join(dir, "latest.json"))
	}
	man := parseObj(readText(filepath.Join(dir, "latest.json")))
	b, s := obj(man["bridge"]), obj(man["setup"])
	if str(b["version"]) != BridgeVersion || str(s["version"]) != BridgeVersion || bridgeManifestRefuses(man, b) != "" {
		t.Fatalf("the shipped list is not this version's: %v", man)
	}
	for _, p := range []M{b, s} {
		u := str(p["url"])
		if !strings.HasPrefix(u, "https://staging.fincom.live/review/assets/bridge-go/") {
			t.Fatalf("not the review site's address: %s", u)
		}
		if got := fileSHA256(filepath.Join(dir, u[strings.LastIndex(u, "/")+1:])); got == "" || got != str(p["sha256"]) {
			t.Fatalf("%s: the file beside the list has SHA-256 %q, the list says %q", u, got, str(p["sha256"]))
		}
	}
	for _, f := range []string{"FinComBridge-2.5.46.exe", "FinComBridge-Setup-2.5.46.exe"} {
		if !exists(filepath.Join(dir, f)) {
			t.Errorf("%s no longer shipped", f)
		}
	}
	// the signature itself: TestShippedListSignedWithBuiltInKey (listsigned_test.go), never skipped since 2.5.47
}

// a signed list newer than this bridge, FinCom's release allowing it: downloaded, checked and put in place once; the
// start again is left to updateRestartWhenQuiet
func TestR2547SignedNewerIsTaken(t *testing.T) {
	u := newUpdServer(t, "9.9.9", "")
	c := releaseBridge(t, u)
	beatWith(c, M{"release": M{"newest": true, "allowed": true}})
	r := checkForUpdate(false)
	if u.nApplied() != 1 || r["applying"] != true || string(u.applied[0]) != "MZ new bridge 9.9.9" {
		t.Fatalf("a signed newer version was not put in place: %v", r)
	}
	n := 0
	for i := 0; i < 100 && n == 0; i++ { // the start again runs on its own goroutine
		time.Sleep(10 * time.Millisecond)
		u.mu.Lock()
		n = u.restarted
		u.mu.Unlock()
	}
	if n != 1 {
		t.Fatalf("the start again was asked %d times", n)
	}
	updMu.Lock()
	updLast["applying"] = false
	updMu.Unlock()
}

// the same version and an older one: nothing is downloaded, nothing changes
func TestR2547SameOrOlderIgnored(t *testing.T) {
	for _, v := range []string{BridgeVersion, "2.5.6", "1.15.0"} {
		u := newUpdServer(t, v, "")
		c := releaseBridge(t, u)
		beatWith(c, M{"release": M{"newest": true, "allowed": true}})
		r := checkForUpdate(false)
		if u.nApplied() != 0 || u.exeGets.Load() != 0 || r["applying"] == true || !strings.Contains(str(r["message"]), "newest") {
			t.Fatalf("%s: %v (downloads %d)", v, r, u.exeGets.Load())
		}
	}
}

// a list whose signature is not FinCom's, or that has none: refused before any download
func TestR2547BadOrNoSignatureRefused(t *testing.T) {
	other, _ := rsa.GenerateKey(rand.Reader, 2048)
	for _, sig := range []string{"bad", "none"} {
		u := newUpdServer(t, "9.9.9", "")
		var otherSig string
		var gets atomic.Int32
		srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
			switch {
			case strings.HasSuffix(r.URL.Path, "/latest.json"):
				w.Write([]byte(`{"bridge":{"version":"9.9.9","url":"` + "http://" + r.Host + `/u/FinComBridge-9.9.9.exe","sha256":"` + strings.Repeat("0", 64) + `"}}`)) // the bytes otherSig signs
			case strings.HasSuffix(r.URL.Path, "/latest.json.sig") && sig == "bad":
				w.Write([]byte(otherSig)) // the right length and shape, made by another key
			case strings.HasSuffix(r.URL.Path, ".exe"):
				gets.Add(1)
				w.Write([]byte("MZ"))
			default:
				http.NotFound(w, r)
			}
		}))
		t.Cleanup(srv.Close)
		list := []byte(`{"bridge":{"version":"9.9.9","url":"` + srv.URL + `/u/FinComBridge-9.9.9.exe","sha256":"` + strings.Repeat("0", 64) + `"}}`)
		h := sha256.Sum256(list)
		raw, _ := rsa.SignPKCS1v15(rand.Reader, other, crypto.SHA256, h[:])
		otherSig = base64.StdEncoding.EncodeToString(raw)
		c := releaseBridge(t, u)
		setCfg("UpdateUrl", srv.URL+"/u/")
		beatWith(c, M{"release": M{"newest": true, "allowed": true}})
		r := checkForUpdate(false)
		if u.nApplied() != 0 || gets.Load() != 0 || !strings.Contains(str(r["message"]), "nothing was changed") || !strings.Contains(str(r["message"]), "sign") {
			t.Fatalf("%s signature: %v", sig, r)
		}
	}
}

// a download that does not match the SHA-256 on the signed list: never put in place, the running bridge keeps running
func TestR2547BadHashNeverUsed(t *testing.T) {
	u := newUpdServer(t, "9.9.9", strings.Repeat("ab", 32))
	c := releaseBridge(t, u)
	beatWith(c, M{"release": M{"newest": true, "allowed": true}})
	oldP := updAltPauseFn
	updAltPauseFn = func() {}
	t.Cleanup(func() { updAltPauseFn = oldP; updFailClear() })
	r := checkForUpdate(false)
	if u.nApplied() != 0 || r["applying"] == true || !strings.Contains(str(r["message"]), "SHA-256") {
		t.Fatalf("%v", r)
	}
}

// putting the new program in place fails: the bridge running now keeps running (no start again), and says so
func TestR2547ApplyFailureKeepsOldRunning(t *testing.T) {
	u := newUpdServer(t, "9.9.9", "")
	c := releaseBridge(t, u)
	beatWith(c, M{"release": M{"newest": true, "allowed": true}})
	old := applyUpdateFn
	applyUpdateFn = func(string, []byte) error { return errors.New("the file is held (made up)") }
	t.Cleanup(func() { applyUpdateFn = old; updFailClear() })
	r := checkForUpdate(false)
	u.mu.Lock()
	n := u.restarted
	u.mu.Unlock()
	if r["applying"] == true || n != 0 || !strings.Contains(str(r["message"]), "this version keeps running") {
		t.Fatalf("%v (restarts %d)", r, n)
	}
	// the real replace with a refused rename keeps the running program byte for byte: TestR2515ReplaceProgram
}

// never in the middle of a posting or a request at Tally: the start again waits for the request in flight to finish
func TestR2547NoRestartWhileRequestInFlight(t *testing.T) {
	r254Bridge(t) // its own folder for the log
	resetEarlier()
	setInflight(4242, true)
	var restarted atomic.Bool
	done := make(chan struct{})
	go func() { updateRestartWhenQuiet(10*time.Millisecond, func() { restarted.Store(true) }); close(done) }()
	time.Sleep(120 * time.Millisecond)
	if restarted.Load() {
		setInflight(4242, false)
		t.Fatal("started again while a request was at Tally")
	}
	setInflight(4242, false)
	select {
	case <-done:
	case <-time.After(2 * time.Second):
		t.Fatal("not started again once the request finished")
	}
}
