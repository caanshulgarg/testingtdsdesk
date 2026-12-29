// FinCom Bridge 2.5.43: "Open Tally (FinCom)" (opentally1229.go). Made-up Windows users and folders only.
package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"testing"
	"time"
)

// a TallyPrime tally.ini as TallyPrime 7.1 writes it (many lines, other sections, a Data= path with spaces)
const tallyIni71 = `;; TallyPrime Configuration File
[Tally]
User TDL = Yes
Client Server = Both
ServerPort = 9000
Data = C:\Users\Public\TallyPrime\data
Export Path = C:\Program Files\TallyPrime
Default Companies = 10000
Load = 10000
Language = English
Print Banner = No
Allow ODBC = Yes
TDL = C:\ProgramData\FinCom\addon\FinComRecorder.tdl
Data Synchronisation = No

[Tally Prime 7]
ServerPort = 9999
Product Version = 7.1
`

// UTF-16 LE with its BOM (TallyPrime's own file), UTF-8 with and without its BOM, an ANSI byte (0xA0 after "Data =")
func iniBytes(text, enc string) []byte {
	if enc == "ansi" {
		return []byte(strings.Replace(text, "Data = ", "Data =\xa0", 1))
	}
	return iniEncode(text, enc)
}

// every line but the [Tally] section's port lines the same, byte for byte
func onlyPortChanged(t *testing.T, before, after []byte, port int) {
	t.Helper()
	b, _, _ := iniDecode(before)
	a, _, _ := iniDecode(after)
	bl, al := strings.SplitAfter(b, "\n"), strings.SplitAfter(a, "\n")
	if len(bl) != len(al) {
		t.Fatalf("lines %d -> %d:\n%q", len(bl), len(al), a)
	}
	for i := range bl {
		if bl[i] != al[i] && al[i] != regexp.MustCompile(`\d+`).ReplaceAllString(bl[i], fmt.Sprint(port)) {
			t.Fatalf("line %d changed: %q -> %q", i, bl[i], al[i])
		}
	}
}

func TestIniSetPortEncodingsAndEndings(t *testing.T) {
	for _, enc := range []string{"utf16", "utf8bom", "plain", "ansi"} {
		for _, nl := range []string{"\r\n", "\n"} {
			raw := iniBytes(strings.ReplaceAll(tallyIni71, "\n", nl), enc)
			nb, old, err := iniSetPort(raw, 9042+1)
			if err != nil || old != 9000 {
				t.Fatalf("%s %q: %v old %d", enc, nl, err, old)
			}
			onlyPortChanged(t, raw, nb, 9043)
			text, e2, _ := iniDecode(nb)
			if (enc != "ansi" && e2 != enc) || !strings.Contains(text, "[Tally]"+nl+"User TDL = Yes"+nl+"Client Server = Both"+nl+"ServerPort = 9043"+nl+"Data =") ||
				!strings.Contains(text, "[Tally Prime 7]"+nl+"ServerPort = 9999") || (nl == "\n" && strings.Contains(text, "\r")) {
				t.Fatalf("%s %q:\n%q", enc, nl, text)
			}
			if enc == "ansi" && !strings.Contains(string(nb), "Data =\xa0C:") {
				t.Fatal("the ANSI byte was not kept")
			}
			// idempotent: the same port again changes nothing
			if again, old2, err := iniSetPort(nb, 9043); err != nil || old2 != 9043 || string(again) != string(nb) {
				t.Fatalf("%s %q: not idempotent", enc, nl)
			}
		}
	}
}

func TestIniSetPortShapes(t *testing.T) {
	cases := []struct{ in, want string }{
		// mixed line endings kept as they are; the spelling and spacing of the line kept
		{"[Tally]\r\nServer Port   =  9000 \nData = D:\\x\r\n", "[Tally]\r\nServer Port   =  9123 \nData = D:\\x\r\n"},
		// no port line: added at the end of [Tally], before the next section, with the file's line ending
		{"[Tally]\r\nClient Server = Both\r\n\r\n[Other]\r\nServerPort = 1\r\n", "[Tally]\r\nClient Server = Both\r\n\r\nServerPort = 9123\r\n[Other]\r\nServerPort = 1\r\n"},
		// no port line, the last line without an ending
		{"[Tally]\nClient Server = Both", "[Tally]\nClient Server = Both\nServerPort = 9123\n"},
		// lines before [Tally] are not its settings when the file has sections (review L2)
		{"ServerPort = 9000\n[Tally]\nServerPort = 9001\n", "ServerPort = 9000\n[Tally]\nServerPort = 9123\n"},
		// two port lines in [Tally]: both
		{"[Tally]\nServerPort = 9000\nServerPort = 9001\n", "[Tally]\nServerPort = 9123\nServerPort = 9123\n"},
		// no section at all: the file is Tally's settings
		{"ServerPort = 9000\r\n", "ServerPort = 9123\r\n"},
	}
	for i, c := range cases {
		got, _, err := iniSetPort([]byte(c.in), 9123)
		if err != nil || string(got) != c.want {
			t.Fatalf("%d: %v\n%q\nwant %q", i, err, got, c.want)
		}
	}
	// no [Tally]; not text; empty; a port line with more on it (review L1: which value Tally takes is not known)
	for _, bad := range []string{"[Other]\nServerPort = 1\n", "\xff\xfe\x41", "", "\r\n", "[Tally]\nServerPort = 9000 ; mine\n"} {
		if _, _, err := iniSetPort([]byte(bad), 9123); err == nil {
			t.Fatalf("%q: not refused", bad)
		}
	}
	// UTF-16 with a lone surrogate would not encode back to the same bytes: refused, never rewritten
	if _, _, err := iniSetPort([]byte{0xFF, 0xFE, 0x00, 0xD8, 0x41, 0x00}, 9123); err == nil {
		t.Fatal("a file that does not encode back was not refused")
	}
}

// a TallyPrime folder with tally.exe and tally.ini, and the launcher's hooks over made-up Windows lists
type launchFake struct {
	mu      sync.Mutex
	procs   []proc
	lis     []listener
	pid     int
	started []string
	peers   map[int]bool
	saved   int
	user    string
	listen  bool // the started Tally takes the port tally.ini names when it starts
}

func newLaunchFake(t *testing.T) (*launchFake, string) {
	t.Helper()
	r254Bridge(t)
	dir := filepath.Join(t.TempDir(), "Program Files", "TallyPrime")
	_ = os.MkdirAll(dir, 0o755)
	exe := filepath.Join(dir, "tally.exe")
	_ = os.WriteFile(exe, []byte("MZ"), 0o755)
	_ = os.WriteFile(filepath.Join(dir, "tally.ini"), iniBytes(strings.ReplaceAll(tallyIni71, "\n", "\r\n"), "utf16"), 0o644)
	f := &launchFake{pid: 100, user: `NWS\made-up-a`, listen: true}
	t.Setenv("TDSBRIDGE_FAKE", "") // sessionOwner by mySessions: this login is session 0 off Windows
	oldNet, oldLock, oldUser, oldPeers, oldStart, oldWrite, oldPoll, oldShared, oldW := launchNetFn, launchLockFn, launchUserFn, launchPeersFn, launchStartFn, launchWriteFn, launchListenPoll, iniSharedFn, iniWritableFn
	t.Cleanup(func() {
		launchNetFn, launchLockFn, launchUserFn, launchPeersFn, launchStartFn, launchWriteFn, launchListenPoll, iniSharedFn, iniWritableFn = oldNet, oldLock, oldUser, oldPeers, oldStart, oldWrite, oldPoll, oldShared, oldW
	})
	launchLockPath = filepath.Join(t.TempDir(), "launch.lock")
	launchListenPoll = time.Millisecond
	iniSharedFn = func() bool { return true }
	iniWritableFn = func(string) error { return nil }
	launchNetFn = func() (bool, []proc, []listener) {
		f.mu.Lock()
		defer f.mu.Unlock()
		return true, append([]proc(nil), f.procs...), append([]listener(nil), f.lis...)
	}
	launchUserFn = func() string { return f.user }
	launchPeersFn = func() (int, map[int]bool) { return f.saved, f.peers }
	launchStartFn = func(path string) (int, <-chan struct{}, error) {
		f.mu.Lock()
		defer f.mu.Unlock()
		f.pid++
		f.started = append(f.started, path)
		raw, _ := os.ReadFile(filepath.Join(filepath.Dir(path), "tally.ini"))
		text, _, _ := iniDecode(raw)
		port := toInt(group(`(?m)^ServerPort = (\d+)`, text, 1))
		f.procs = append(f.procs, proc{ID: f.pid, Name: "tally", Session: 0, Path: path})
		if f.listen {
			taken := false
			for _, l := range f.lis {
				taken = taken || l.Port == port
			}
			if !taken {
				f.lis = append(f.lis, listener{port, f.pid})
			}
		}
		return f.pid, make(chan struct{}), nil
	}
	return f, exe
}

// another login's Tally (session 2) listening on port
func (f *launchFake) other(pid, port int) {
	f.mu.Lock()
	defer f.mu.Unlock()
	f.procs = append(f.procs, proc{ID: pid, Name: "tally", Session: 2, Sid: "S-1-5-21-1-2-3-1002"})
	f.lis = append(f.lis, listener{port, pid})
}

func iniPortOf(t *testing.T, exe string) int {
	raw, _ := os.ReadFile(filepath.Join(filepath.Dir(exe), "tally.ini"))
	text, _, _ := iniDecode(raw)
	return toInt(group(`(?m)^ServerPort = (\d+)`, text, 1))
}

// the owner's case: another login's Tally holds the shared port 9000; this login's Tally opens on its own port, the
// one FinCom's Tally page shows, and only that line of tally.ini changed
func TestOpenTallyOwnPort(t *testing.T) {
	f, exe := newLaunchFake(t)
	f.other(50, 9000)
	before, _ := os.ReadFile(filepath.Join(filepath.Dir(exe), "tally.ini"))
	ok, words := openTallyFinCom(exe)
	want := loginOwnPortFree(f.user, func(p int) bool { return p == 9000 })
	if !ok || words != "" || iniPortOf(t, exe) != want || len(f.started) != 1 {
		t.Fatalf("ok %v %q port %d want %d started %v", ok, words, iniPortOf(t, exe), want, f.started)
	}
	after, _ := os.ReadFile(filepath.Join(filepath.Dir(exe), "tally.ini"))
	onlyPortChanged(t, before, after, want)
	if b, err := os.ReadFile(filepath.Join(filepath.Dir(exe), "tally.ini.fincom-bak")); err != nil || string(b) != string(before) {
		t.Fatal("no backup of the file as it was")
	}
	// the other login's Tally was left alone (nothing closed, nothing started for it)
	if _, _, lis := launchNetFn(); !listensOn(lis, 50, 9000) {
		t.Fatal("the other login's Tally lost its port")
	}
	// opened again while this login's Tally runs: nothing started, nothing written
	mt := modTime(t, exe)
	if ok, words := openTallyFinCom(exe); ok || words != "Your Tally is already open." || len(f.started) != 1 || modTime(t, exe) != mt {
		t.Fatalf("second open: %v %q %v", ok, words, f.started)
	}
}

func modTime(t *testing.T, exe string) time.Time {
	fi, err := os.Stat(filepath.Join(filepath.Dir(exe), "tally.ini"))
	if err != nil {
		t.Fatal(err)
	}
	return fi.ModTime()
}

// the saved port is kept when free; a port another login's bridge saved or any program listens on is never taken
func TestOpenTallyPortChoice(t *testing.T) {
	user := `NWS\made-up-a`
	own := loginOwnPortFree(user, nil)
	none := func(int) bool { return false }
	if p := launchPort(user, 9033, none); p != 9033 {
		t.Fatalf("saved port not kept: %d", p)
	}
	if p := launchPort(user, 9000, none); p != own {
		t.Fatalf("TallyPrime's own 9000 kept as a login's port: %d", p)
	}
	taken := func(p int) bool { return p == 9033 || p == own }
	if p := launchPort(user, 9033, taken); p == 9033 || p == own || p == 0 {
		t.Fatalf("a taken port given: %d", p)
	}
	for p := bridgePortFirst; p <= bridgePortLast; p++ {
		if !launchUsed(nil)(p) {
			t.Fatalf("FinCom Bridge's port %d free for Tally", p)
		}
	}
	// through the launcher: another login's bridge saved this login's own port
	f, exe := newLaunchFake(t)
	f.peers = map[int]bool{own: true}
	f.saved = 9000
	if ok, _ := openTallyFinCom(exe); !ok || iniPortOf(t, exe) == own || iniPortOf(t, exe) == 9000 {
		t.Fatalf("port %d (own %d taken by another login's bridge)", iniPortOf(t, exe), own)
	}
}

// two logins at the same moment: one after the other through the lock, each on its own port, each Tally on the port
// tally.ini named when it started
func TestOpenTallyTwoLoginsLock(t *testing.T) {
	f, exe := newLaunchFake(t)
	rel, err := takeLaunchLock(time.Second)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := takeLaunchLock(150 * time.Millisecond); err == nil {
		t.Fatal("the lock was taken twice")
	}
	// held by another login: this one waits, then (the lock never let go) nothing is started (review M2)
	ok, words := openTallyFinComWait(t, 150*time.Millisecond, exe)
	if ok || words != "Another Windows login is opening Tally right now. Try again in a minute." || iniPortOf(t, exe) != 9000 || len(f.started) != 0 {
		t.Fatalf("lock held: %v %q port %d", ok, words, iniPortOf(t, exe))
	}
	rel()
	f.mu.Lock()
	f.procs, f.lis, f.started = nil, nil, nil
	f.mu.Unlock()
	// login A and login B one after the other (the lock let go between): distinct ports, both listening
	var ports []int
	for i, u := range []string{`NWS\made-up-a`, `NWS\made-up-b`} {
		f.user = u
		f.mu.Lock()
		for j := range f.procs {
			f.procs[j].Session = 2 // the previous login's Tally is another login's now
		}
		f.mu.Unlock()
		if ok, words := openTallyFinCom(exe); !ok || words != "" {
			t.Fatalf("login %d: %v %q", i, ok, words)
		}
		ports = append(ports, iniPortOf(t, exe))
	}
	if ports[0] == ports[1] {
		t.Fatalf("both logins on port %d", ports[0])
	}
	_, _, lis := launchNetFn()
	if len(lis) != 2 || lis[0].Port != ports[0] || lis[1].Port != ports[1] {
		t.Fatalf("listeners %v, ports %v", lis, ports)
	}
}

func openTallyFinComWait(t *testing.T, wait time.Duration, exe string) (bool, string) {
	old := launchLockFn
	launchLockFn = func(time.Duration) (func(), error) { return takeLaunchLock(wait) }
	defer func() { launchLockFn = old }()
	return openTallyFinCom(exe)
}

// tally.ini not writable, a write that fails half way, a Tally that never listens: plain words, the file as it was
func TestOpenTallyFailures(t *testing.T) {
	f, exe := newLaunchFake(t)
	ini := filepath.Join(filepath.Dir(exe), "tally.ini")
	before, _ := os.ReadFile(ini)
	iniWritableFn = func(string) error { return os.ErrPermission }
	ok, words := openTallyFinCom(exe)
	if !ok || !strings.Contains(words, "may not change TallyPrime's settings") || len(f.started) != 1 {
		t.Fatalf("not writable: %v %q", ok, words)
	}
	if b, _ := os.ReadFile(ini); string(b) != string(before) {
		t.Fatal("tally.ini changed")
	}
	iniWritableFn = func(string) error { return nil }
	f.mu.Lock()
	f.procs, f.lis = nil, nil
	f.mu.Unlock()
	launchWriteFn = func(path string, b []byte) error {
		_ = os.WriteFile(path, b[:len(b)/3], 0o644) // cut short
		return errors.New("disk full")
	}
	ok, words = openTallyFinCom(exe)
	if b, _ := os.ReadFile(ini); string(b) != string(before) || !ok || !strings.Contains(words, "disk full") {
		t.Fatalf("a failed write: %v %q; file as it was: %v", ok, words, string(b) == string(before))
	}
	// review M1: tally.ini gone and not put back (a folder in its place): Tally is not started on it
	f.mu.Lock()
	f.procs, f.lis = nil, nil
	f.mu.Unlock()
	n := len(f.started)
	launchWriteFn = func(path string, b []byte) error {
		_ = os.Remove(path)
		_ = os.Mkdir(path, 0o755)
		return errors.New("swap failed half way")
	}
	if ok, words := openTallyFinCom(exe); ok || !strings.Contains(words, "TallyPrime was not opened") || len(f.started) != n {
		t.Fatalf("tally.ini lost: %v %q started %d", ok, words, len(f.started)-n)
	}
	_ = os.Remove(ini)
	_ = os.WriteFile(ini, before, 0o644)
	// the file gone after a failed swap: made again as it was, and only then Tally started
	launchWriteFn = func(path string, b []byte) error { _ = os.Remove(path); return errors.New("swap failed") }
	if ok, words := openTallyFinCom(exe); !ok || !strings.Contains(words, "put back as it was") {
		t.Fatalf("put back: %v %q", ok, words)
	}
	if b, _ := os.ReadFile(ini); string(b) != string(before) {
		t.Fatal("tally.ini not put back as it was")
	}
	launchWriteFn = iniSwapWrite
	f.mu.Lock()
	f.procs, f.lis, f.listen = nil, nil, false
	f.mu.Unlock()
	old, oldH := launchListenWait, launchHold
	launchListenWait, launchHold = 400*time.Millisecond, 20*time.Millisecond
	defer func() { launchListenWait, launchHold = old, oldH }()
	// review M2: the lock is let go after launchHold even while this Tally has not listened yet
	freed := make(chan bool)
	go func() {
		time.Sleep(150 * time.Millisecond)
		rel, err := takeLaunchLock(100 * time.Millisecond)
		if err == nil {
			rel()
		}
		freed <- err == nil
	}()
	if ok, words := openTallyFinCom(exe); !ok || !strings.Contains(words, "has not taken FinCom's connection") {
		t.Fatalf("never listens: %v %q", ok, words)
	}
	if !<-freed {
		t.Fatal("the lock was held past launchHold")
	}
	// review L8: Windows did not list the programs: nothing started
	launchNetFn = func() (bool, []proc, []listener) { return false, nil, nil }
	n = len(f.started)
	if ok, words := openTallyFinCom(exe); ok || !strings.Contains(words, "cannot tell whether your Tally is already open") || len(f.started) != n {
		t.Fatalf("no lists: %v %q", ok, words)
	}
	launchNetFn = func() (bool, []proc, []listener) { return true, nil, nil }
	// a computer one person uses: Tally started, tally.ini not touched
	iniSharedFn = func() bool { return false }
	f.mu.Lock()
	f.procs, f.lis = nil, nil
	f.mu.Unlock()
	mt := modTime(t, exe)
	if ok, words := openTallyFinCom(exe); !ok || words != "" || modTime(t, exe) != mt {
		t.Fatalf("one person's computer: %v %q", ok, words)
	}
}

// the swap: the new file in place, nothing left beside it
func TestIniSwapWrite(t *testing.T) {
	dir := t.TempDir()
	p := filepath.Join(dir, "tally.ini")
	_ = os.WriteFile(p, []byte("[Tally]\r\nServerPort = 9000\r\n"), 0o640)
	if err := iniSwapWrite(p, []byte("[Tally]\r\nServerPort = 9001\r\n")); err != nil {
		t.Fatal(err)
	}
	b, _ := os.ReadFile(p)
	fi, _ := os.Stat(p)
	ents, _ := os.ReadDir(dir)
	if string(b) != "[Tally]\r\nServerPort = 9001\r\n" || fi.Mode().Perm() != 0o640 || len(ents) != 1 {
		t.Fatalf("%q %v %d files", b, fi.Mode(), len(ents))
	}
}

// the desktop shortcut: placed, removed by the person (not placed again by itself), placed again when asked
func TestTallyFinComShortcut(t *testing.T) {
	f, exe := newLaunchFake(t)
	// review H1: another login's running Tally never gives the program (it could be any program named tally.exe)
	evil := filepath.Join(t.TempDir(), "Public", "x", "tally.exe")
	_ = os.MkdirAll(filepath.Dir(evil), 0o755)
	_ = os.WriteFile(evil, []byte("MZ"), 0o755)
	oldDirs := tallyIniDirsFn
	t.Cleanup(func() { tallyIniDirsFn = oldDirs })
	tallyIniDirsFn = func() []string { return nil }
	f.procs = []proc{{ID: 8, Name: "tally", Session: 2, Path: evil}}
	if p := launchExe(""); p != "" {
		t.Fatalf("another login's program taken: %s", p)
	}
	f.procs = []proc{{ID: 8, Name: "tally", Session: 2, Path: evil}, {ID: 7, Name: "tally", Session: 0, Path: exe}} // this login's own Tally gives it
	desk, notes := t.TempDir(), t.TempDir()
	oldD, oldM, oldN := desktopDirFn, makeShortcutFn, noteDirFn
	t.Cleanup(func() { desktopDirFn, makeShortcutFn, noteDirFn = oldD, oldM, oldN })
	desktopDirFn, noteDirFn = func() string { return desk }, func() string { return notes }
	var made []string
	makeShortcutFn = func(lnk, target, args, dir, icon string) error {
		made = append(made, args+"|"+dir+"|"+icon)
		return os.WriteFile(lnk, []byte("lnk"), 0o644)
	}
	lnk := filepath.Join(desk, "Tally (FinCom).lnk")
	if why := placeShortcut(false); why != "" || !exists(lnk) || len(made) != 1 || made[0] != `open-tally "`+exe+`"|`+filepath.Dir(exe)+"|"+exe {
		t.Fatalf("%q %v", why, made)
	}
	if placeShortcut(false) != "" || len(made) != 1 {
		t.Fatal("made twice")
	}
	if why := removeShortcut(); why != "" || exists(lnk) {
		t.Fatalf("undo: %q", why)
	}
	if removeShortcut() != "" {
		t.Fatal("undo twice failed")
	}
	if placeShortcut(false) == "" || exists(lnk) {
		t.Fatal("placed again by itself after the person removed it")
	}
	if placeShortcut(true) != "" || !exists(lnk) || exists(shortcutRemovedNote()) {
		t.Fatal("not placed when the person asked")
	}
}

// the tray's words while the bridge says this login's Tally lost its port to the shared tally.ini
func TestTrayTallyLaunchWords(t *testing.T) {
	p := tallyProblem(M{"tallyLaunch": true}, true)
	if p.Title != "Tally not connected" || p.Text != launchWordsReopen || !p.Cond {
		t.Fatalf("%+v", p)
	}
	if p := tallyProblem(M{}, true); p.Title != "Tally not open" {
		t.Fatalf("%+v", p)
	}
}
