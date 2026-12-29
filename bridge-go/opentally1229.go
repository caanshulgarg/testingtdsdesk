// FinCom Bridge 2.5.43: "Open Tally (FinCom)", the owner's approval of 29-Dec-2026 ("Ok" to: "Should FinCom Bridge
// change only the port line in the shared Tally settings file, and open Tally for each person through a 'Tally
// (FinCom)' shortcut?"). On a server where every Windows login runs TallyPrime from ONE program folder with ONE
// tally.ini, Tally reads its port from tally.ini when it starts, so whoever saved last decides everyone's port and the
// next login's Tally finds it taken (no connection: red in FinCom). TallyPrime documents no per-user tally.ini and no
// switch for another one, so the launcher sets the port right before this login's Tally starts:
//
//  1. one lock for every login of the computer (the named mutex Global\FinComTallyLaunch; flock off Windows), waited
//     for at most 2 minutes: two logins never start Tally at the same moment;
//  2. this login's port: the port this login's own bridge saved (the last one its Tally answered on, owntally2511.go)
//     when it is free, else FinCom's own per-login port (loginport255.go, the number the Tally page shows). Never a port
//     any program listens on, FinCom Bridge's own 9100-9199, or a port another login's bridge saved or uses (their
//     /ping: savedTallyPort, tallyPorts);
//  3. ONLY the ServerPort line(s) of tally.ini's [Tally] section set to it (one added at the section's end when there
//     is none); every other byte, the line endings and the encoding (UTF-16 LE, UTF-8 with or without its BOM, ANSI)
//     kept; the backup tally.ini.fincom-bak (never overwritten) first; written to a new file and swapped in (the file
//     keeps its permissions; in place when it cannot be swapped), read back, put back on a mismatch;
//  4. tally.exe started normally, its own folder as the working folder; Windows' listener table looked at once a
//     second (nothing is sent to Tally) until that Tally listens on the port, at most 90 s; then the lock is let go.
//
// Never: a running Tally closed or restarted (this login's Tally already open: nothing is started), Data= or any other
// line changed, a request sent to Tally. tally.ini not writable: Tally starts all the same and the words say why.
// The desktop shortcut "Tally (FinCom)" runs FinComBridge.exe open-tally "<tally.exe>" (opentally_windows.go).
package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync/atomic"
	"time"
)

const (
	launchLockWait = 2 * time.Minute
	shortcutName   = "Tally (FinCom)"

	// the person's words (tray, the shortcut's message, the beat's tallyOff via owntally2511.go, FinCom's step 3)
	launchWordsReopen = "Close Tally and open it again with 'Tally (FinCom)' — it will connect on its own."
)

var (
	reIniPortLine = regexp.MustCompile(`(?i)^(\s*server\s*port\s*=\s*)(\d*)(\s*)$`)
	reIniPortKey  = regexp.MustCompile(`(?i)^\s*server\s*port\s*=`)
)

// hooks for the tests
var (
	launchNetFn      = netState
	launchLockFn     = takeLaunchLock
	launchUserFn     = ownerName
	launchPeersFn    = bridgePeerPorts
	launchStartFn    = startTallyExe
	launchWriteFn    = iniSwapWrite
	launchListenPoll = time.Second
	launchListenWait = 90 * time.Second
	// review M2: Tally reads tally.ini when it starts, so the lock is let go once it listens or after this long
	launchHold = 20 * time.Second
	// off Windows (the tests): the lock's file (opentally_other.go)
	launchLockPath = filepath.Join(os.TempDir(), "fincom-tally-launch.lock")
	launchBusy     atomic.Bool
)

// tally.ini's text with only its [Tally] section's ServerPort line(s) set to port (a "ServerPort = <port>" line added
// at the section's end when it has none): the new bytes and the port it named before (0: none). Every other byte is
// kept: the lines, their endings, the encoding (the file must decode and encode back to the very same bytes, else it is
// refused). A file whose sections do not include [Tally] is refused
func iniSetPort(raw []byte, port int) ([]byte, int, error) {
	if port <= 0 || port > 65535 {
		return nil, 0, fmt.Errorf("port %d is not a port", port)
	}
	text, enc, ok := iniDecode(raw)
	if !ok || string(iniEncode(text, enc)) != string(raw) {
		return nil, 0, errors.New("tally.ini could not be read as text: not changed")
	}
	nl := "\n"
	if strings.Contains(text, "\r\n") {
		nl = "\r\n"
	}
	pieces := strings.SplitAfter(text, "\n") // each line with its own ending
	if pieces[len(pieces)-1] == "" {
		pieces = pieces[:len(pieces)-1]
	}
	if strings.TrimSpace(text) == "" {
		return nil, 0, errors.New("tally.ini is empty: not changed")
	}
	// (review L2: lines before the first section count only in a file with no section at all)
	sections := false
	for _, pc := range pieces {
		sections = sections || reIniSection.MatchString(strings.TrimRight(pc, "\r\n"))
	}
	old, found, inTally, anySection, hasTally, secEnd := 0, false, false, false, false, -1
	val := fmt.Sprint(port)
	for i, pc := range pieces {
		body := strings.TrimRight(pc, "\r\n")
		end := pc[len(body):]
		if m := reIniSection.FindStringSubmatch(body); m != nil {
			if inTally {
				secEnd = i
			}
			anySection = true
			inTally = strings.EqualFold(strings.TrimSpace(m[1]), "Tally")
			hasTally = hasTally || inTally
			continue
		}
		if (sections || anySection) && !inTally {
			continue // another section's line, or one before [Tally]
		}
		if reIniPortKey.MatchString(body) && !reIniPortLine.MatchString(body) {
			// (review L1: a port line with more on it: which one Tally takes is not known, so nothing is changed)
			return nil, 0, errors.New("tally.ini's port line is not a plain number: not changed")
		}
		if m := reIniPortLine.FindStringSubmatch(body); m != nil {
			if !found {
				old = toInt(m[2])
			}
			found = true
			pieces[i] = m[1] + val + m[3] + end
		}
	}
	if anySection && !hasTally {
		return nil, 0, errors.New("tally.ini has no [Tally] section: not changed")
	}
	if !found {
		if secEnd < 0 {
			secEnd = len(pieces)
		}
		// (the line before keeps its own ending; a last line without one gets the file's)
		if secEnd > 0 && !strings.HasSuffix(pieces[secEnd-1], "\n") {
			pieces[secEnd-1] += nl
		}
		line := "ServerPort = " + val + nl // TallyPrime's own spelling (proof72 p4)
		pieces = append(pieces[:secEnd], append([]string{line}, pieces[secEnd:]...)...)
	}
	return iniEncode(strings.Join(pieces, ""), enc), old, nil
}

// the ports this login may not take: any program listens on it, FinCom Bridge's own, another login's bridge saved or
// uses it (others); Windows not listing programs: a port that takes a connection (Tally is asked nothing)
func launchUsed(others map[int]bool) func(int) bool {
	ok, _, lis := launchNetFn()
	listen := map[int]bool{}
	for _, l := range lis {
		listen[l.Port] = true
	}
	return func(p int) bool {
		switch {
		case p >= bridgePortFirst && p <= bridgePortLast, others[p], listen[p]:
			return true
		case !ok:
			return tallyPortOpen(p)
		}
		return false
	}
}

// this login's port: its bridge's saved port when free (and not TallyPrime's own 9000 or another port FinCom never
// proposes: every other login's Tally may take those), else FinCom's per-login port; 0 when none is free
func launchPort(user string, saved int, used func(int) bool) int {
	if saved > 0 && saved < 65536 && !loginPortAvoid[saved] && !used(saved) {
		return saved
	}
	return loginOwnPortFree(user, used)
}

// this login's Tally running now: whether Windows listed the programs, whether it runs, whether it listens on a port
// (Windows' lists; Tally is asked nothing)
func ownTallyRunning() (known, running, listening bool) {
	ok, procs, lis := launchNetFn()
	if !ok {
		return false, false, false
	}
	pids := map[int]bool{}
	for _, l := range lis {
		pids[l.Pid] = true
	}
	for _, p := range procs {
		if reTally.MatchString(p.Name) && sessionOwner(p) == "mine" {
			running = true
			listening = listening || pids[p.ID]
		}
	}
	return true, running, listening
}

// the tally.exe to start: the one given (this login's own desktop shortcut's), else this login's own running Tally, else
// the usual TallyPrime folders under Program Files; "" when none is found. Review H1: never a path another login's
// program gives (that login could run any program named tally.exe as this one)
func launchExe(given string) string {
	ok := func(p string) bool {
		fi, err := os.Stat(p)
		return err == nil && fi.Mode().IsRegular() && reTallyExe.MatchString(filepath.Base(p))
	}
	if given != "" {
		if ok(given) {
			return given
		}
		return ""
	}
	if has, procs, _ := launchNetFn(); has {
		for _, p := range procs {
			if reTally.MatchString(p.Name) && sessionOwner(p) == "mine" && p.Path != "" && ok(p.Path) {
				return p.Path
			}
		}
	}
	for _, d := range tallyIniDirsFn() {
		if p := filepath.Join(d, "tally.exe"); ok(p) {
			return p
		}
	}
	return ""
}

// "Open Tally (FinCom)": started, and the person's words ("" when Tally opened and listens on this login's port).
// exe: the shortcut's tally.exe ("" from the tray: found)
func openTallyFinCom(exe string) (bool, string) {
	if !launchBusy.CompareAndSwap(false, true) {
		return false, "FinCom is already opening your Tally; it takes up to a minute."
	}
	defer launchBusy.Store(false)
	known, running, listening := ownTallyRunning()
	if !known {
		return false, "Windows did not list the programs running now, so FinCom cannot tell whether your Tally is already open: open TallyPrime the usual way."
	}
	if running {
		if listening {
			return false, "Your Tally is already open."
		}
		return false, "Your Tally is already open but not connected. " + launchWordsReopen
	}
	path := launchExe(exe)
	if path == "" {
		return false, "FinCom could not find TallyPrime on this computer (tally.exe). Open TallyPrime the usual way once, then try again."
	}
	if !iniSharedFn() {
		// (a computer one person uses: its tally.ini is that login's alone, nothing to set; Tally started as it is)
		if _, _, err := launchStartFn(path); err != nil {
			return false, "TallyPrime could not be started (" + err.Error() + ")."
		}
		return true, ""
	}
	ini := filepath.Join(filepath.Dir(path), "tally.ini")
	start := func(why string) (bool, string) {
		if _, _, err := launchStartFn(path); err != nil {
			return false, "TallyPrime could not be started (" + err.Error() + ")."
		}
		writeLog("Open Tally (FinCom): Tally started without setting its port: " + why)
		return true, "Tally was opened, but FinCom could not set your own port for it: " + why + ". If it does not connect, ask the computer's administrator to give each Windows login its own TallyPrime folder."
	}
	release, err := launchLockFn(launchLockWait)
	if err != nil {
		// review M2: never started outside the lock (it would take the port another login's Tally is about to take)
		writeLog("Open Tally (FinCom): not started: " + err.Error())
		return false, "Another Windows login is opening Tally right now. Try again in a minute."
	}
	held := true
	letGo := func() {
		if held {
			held = false
			release()
		}
	}
	defer letGo()
	// (looked at again inside the lock: another start of this login may have opened it meanwhile)
	if _, running, _ := ownTallyRunning(); running {
		return false, "Your Tally is already open."
	}
	cleanSwapLeftovers(filepath.Dir(ini))
	ownSaved, others := launchPeersFn()
	port := launchPort(launchUserFn(), ownSaved, launchUsed(others))
	if port <= 0 {
		return start("no free port was found")
	}
	old, err := iniSetPortFile(ini, port)
	var lost *iniLostError
	if errors.As(err, &lost) {
		// review M1: tally.ini is not known to be as it was: Tally is not started on it
		writeLog("Open Tally (FinCom): not started: " + err.Error())
		return false, "TallyPrime was not opened: " + err.Error() + ". Ask the computer's administrator to put tally.ini back from tally.ini.fincom-bak."
	}
	if err != nil {
		return start(err.Error())
	}
	if old != port {
		writeLog(fmt.Sprintf("Open Tally (FinCom): %s ServerPort %d -> %d (only that line)", ini, old, port))
	}
	pid, exited, err := launchStartFn(path)
	if err != nil {
		return false, "TallyPrime could not be started (" + err.Error() + ")."
	}
	for t0 := time.Now(); time.Since(t0) < launchListenWait; time.Sleep(launchListenPoll) {
		if time.Since(t0) >= launchHold {
			letGo()
		}
		if _, _, lis := launchNetFn(); listensOn(lis, pid, port) {
			writeLog(fmt.Sprintf("Open Tally (FinCom): Tally (process %d) listens on port %d", pid, port))
			return true, ""
		}
		select {
		case <-exited:
			return false, "TallyPrime closed before it took FinCom's connection."
		default:
		}
	}
	return true, fmt.Sprintf("Tally is open, but it has not taken FinCom's connection on port %d after 90 seconds. Check that TallyPrime's connection is on (F1 Help > Settings > Connectivity > TallyPrime acts as: Both).", port)
}

func listensOn(lis []listener, pid, port int) bool {
	for _, l := range lis {
		if l.Pid == pid && l.Port == port {
			return true
		}
	}
	return false
}

// tally.ini's port line(s) set: the checks and the backup as the add-on's write (tallyini.go tallyIniApply), then the
// new bytes swapped in, read back, put back on a mismatch. The port it named before
func iniSetPortFile(path string, port int) (int, error) {
	fi, err := os.Lstat(path)
	switch {
	case err != nil:
		return 0, fmt.Errorf("TallyPrime's settings file (tally.ini) is not next to tally.exe")
	case !iniDirPlain(filepath.Dir(path)) || !fi.Mode().IsRegular():
		return 0, errors.New("tally.ini or its folder is a link: not changed")
	}
	raw, err := iniReadSame(path, fi)
	if err != nil {
		return 0, fmt.Errorf("tally.ini could not be read (%v)", err)
	}
	nb, old, err := iniSetPort(raw, port)
	if err != nil {
		return 0, err
	}
	if string(nb) == string(raw) {
		return old, nil // already this login's port: nothing written
	}
	if err := iniWritableFn(path); err != nil {
		if isNoWrite(err) {
			return 0, errors.New("this Windows login may not change TallyPrime's settings (tally.ini)")
		}
		return 0, fmt.Errorf("tally.ini could not be opened for writing (%v)", err)
	}
	// (review L7: the backup is a help, not a condition: a login that may change tally.ini but not make files in its
	// folder still gets its port; the file as it was is in memory and put back below on any failure)
	if err := iniBackupOnce(path, raw); err != nil {
		writeLog("Open Tally (FinCom): " + err.Error() + " (going on: tally.ini is put back from memory on any failure)")
	}
	if err := launchWriteFn(path, nb); err != nil {
		if perr := iniPutBack(path, raw); perr != nil {
			return 0, &iniLostError{fmt.Sprintf("tally.ini could not be written (%v) nor put back (%v)", err, perr)}
		}
		return 0, fmt.Errorf("tally.ini could not be written (%v): put back as it was", err)
	}
	if back, err := os.ReadFile(path); err != nil || string(back) != string(nb) {
		if perr := iniPutBack(path, raw); perr != nil {
			return 0, &iniLostError{fmt.Sprintf("tally.ini did not read back as written, nor could it be put back (%v)", perr)}
		}
		return 0, errors.New("tally.ini did not read back as written: put back as it was")
	}
	return old, nil
}

// tally.ini not known to be as it was nor as intended (Tally is then not started on it)
type iniLostError struct{ s string }

func (e *iniLostError) Error() string { return e.s }

// the file as it was (raw), checked by reading it back: in place when it is there, else made new (never over a file
// or a link that appeared meanwhile)
func iniPutBack(path string, raw []byte) error {
	if cur, err := os.ReadFile(path); err == nil && string(cur) == string(raw) {
		return nil
	}
	var err error
	if _, serr := os.Lstat(path); errors.Is(serr, os.ErrNotExist) {
		var f *os.File
		if f, err = os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644); err == nil {
			_, err = f.Write(raw)
			if cerr := f.Close(); err == nil {
				err = cerr
			}
		}
	} else {
		err = iniWriteFn(path, raw)
	}
	if err != nil {
		return err
	}
	if cur, rerr := os.ReadFile(path); rerr != nil || string(cur) != string(raw) {
		return errors.New("it did not read back as it was")
	}
	return nil
}

// review L6: a swap's new file left by a run that ended half way (an hour old or more), removed under the lock
func cleanSwapLeftovers(dir string) {
	ms, _ := filepath.Glob(filepath.Join(dir, "tally.ini.fincom-*.tmp"))
	for _, m := range ms {
		if fi, err := os.Lstat(m); err == nil && fi.Mode().IsRegular() && time.Since(fi.ModTime()) > time.Hour {
			_ = os.Remove(m)
		}
	}
}

// tally.ini.fincom-bak, the file as it was before FinCom's first change: made new only, never over a file or a link
func iniBackupOnce(path string, raw []byte) error {
	bak := path + ".fincom-bak"
	if bi, err := os.Lstat(bak); err == nil {
		if !bi.Mode().IsRegular() {
			return fmt.Errorf("the backup %s is not a plain file (a link?): tally.ini not changed", bak)
		}
		return nil
	} else if !errors.Is(err, os.ErrNotExist) {
		return fmt.Errorf("the backup %s could not be looked at (%v): tally.ini not changed", bak, err)
	}
	bf, err := os.OpenFile(bak, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
	if err != nil {
		return fmt.Errorf("the backup %s could not be written (%v): tally.ini not changed", bak, err)
	}
	_, err = bf.Write(raw)
	if cerr := bf.Close(); err == nil {
		err = cerr
	}
	if err != nil {
		_ = os.Remove(bak)
		return fmt.Errorf("the backup %s could not be written (%v): tally.ini not changed", bak, err)
	}
	return nil
}

// the new bytes in a new file beside tally.ini, swapped in (platSwapFile: the old file's permissions kept); when that
// cannot be done, written in place (iniWriteFn)
func iniSwapWrite(path string, b []byte) error {
	f, err := os.CreateTemp(filepath.Dir(path), "tally.ini.fincom-*.tmp")
	if err == nil {
		tmp := f.Name()
		_, err = f.Write(b)
		if cerr := f.Close(); err == nil {
			err = cerr
		}
		if err == nil {
			err = platSwapFile(path, tmp)
		}
		if err == nil {
			return nil
		}
		if _, serr := os.Lstat(path); errors.Is(serr, os.ErrNotExist) {
			// (Windows' swap can fail after the old file was moved away: the new file takes its place, never neither)
			if rerr := os.Rename(tmp, path); rerr != nil {
				return fmt.Errorf("tally.ini went missing while it was swapped (%v); the new copy is %s, the old one %s.fincom-bak", err, tmp, path)
			}
			return nil
		}
		_ = os.Remove(tmp)
	}
	return iniWriteFn(path, b)
}

// tally.exe started as a person starts it (its own folder as the working folder, its window shown): its process id and
// a channel closed when it ends
func startTallyExe(path string) (int, <-chan struct{}, error) {
	c := exec.Command(path)
	c.Dir = filepath.Dir(path)
	if err := c.Start(); err != nil {
		return 0, nil, err
	}
	done := make(chan struct{})
	go func() { _ = c.Wait(); close(done) }()
	return c.Process.Pid, done, nil
}

// this computer's bridges (Windows' listener table, 9100-9199) asked /ping, each at most 400 ms: this login's own
// bridge's saved Tally port, and every port another login's bridge saved or uses. Nothing is sent to Tally
func bridgePeerPorts() (int, map[int]bool) {
	own, others := 0, map[int]bool{}
	ok, _, lis := launchNetFn()
	if !ok {
		return 0, others
	}
	seen := map[int]bool{}
	for _, l := range lis {
		if l.Port < bridgePortFirst || l.Port > bridgePortLast || seen[l.Port] {
			continue
		}
		seen[l.Port] = true
		p := pingLocal(l.Port, 400*time.Millisecond)
		if p == nil {
			continue
		}
		if truthy(p["yours"]) {
			own = toInt(p["savedTallyPort"])
			continue
		}
		if s := toInt(p["savedTallyPort"]); s > 0 {
			others[s] = true
		}
		for i, x := range arr(p["tallyPorts"]) {
			if i >= 4 {
				break // review L5: a login's bridge uses a port or two; more is not taken from one answer
			}
			others[toInt(x)] = true
		}
	}
	return own, others
}

// --- the lock every login's launcher shares: release lets go (the process ending lets go too)
func takeLaunchLock(wait time.Duration) (func(), error) {
	rel, err := platLaunchLock(wait)
	if err != nil {
		return nil, fmt.Errorf("another Windows login is opening Tally right now, or the lock could not be taken (%v)", err)
	}
	return rel, nil
}

// --- the desktop shortcut "Tally (FinCom)": FinComBridge.exe open-tally "<tally.exe>", in that folder, with Tally's
// icon. Placed by the tray while the bridge says this login's Tally lost its port to the shared tally.ini, unless the
// person removed it (the tray's "Remove the Tally (FinCom) shortcut": a note in this login's own settings folder)
var (
	desktopDirFn   = platDesktopDir
	makeShortcutFn = platMakeShortcut
	noteDirFn      = func() string { d, _ := os.UserConfigDir(); return filepath.Join(d, "FinCom Bridge") }
)

func shortcutPath() string {
	d := desktopDirFn()
	if d == "" {
		return ""
	}
	return filepath.Join(d, shortcutName+".lnk")
}

func shortcutRemovedNote() string {
	return filepath.Join(noteDirFn(), "tally-fincom-shortcut-removed.txt")
}

// the shortcut put on this login's desktop (asked: the person chose it; else only when not removed before): "" when
// there, else why not
func placeShortcut(asked bool) string {
	lnk := shortcutPath()
	if lnk == "" {
		return "this login's desktop folder is not known"
	}
	if exists(lnk) {
		return ""
	}
	if !asked && exists(shortcutRemovedNote()) {
		return "removed by the person"
	}
	tally := launchExe("")
	if tally == "" {
		return "TallyPrime (tally.exe) not found"
	}
	self, err := os.Executable()
	if err != nil {
		return err.Error()
	}
	if err := makeShortcutFn(lnk, self, `open-tally "`+tally+`"`, filepath.Dir(tally), tally); err != nil {
		return err.Error()
	}
	_ = os.Remove(shortcutRemovedNote())
	writeLog("Open Tally (FinCom): the shortcut " + lnk + " placed (opens " + tally + ")")
	return ""
}

// the tray's undo: the shortcut removed from the desktop and not placed again by itself ("" when done)
func removeShortcut() string {
	lnk := shortcutPath()
	if lnk == "" {
		return "this login's desktop folder is not known"
	}
	if err := os.Remove(lnk); err != nil && !errors.Is(err, os.ErrNotExist) {
		return err.Error()
	}
	if err := os.MkdirAll(noteDirFn(), 0o755); err == nil {
		_ = os.WriteFile(shortcutRemovedNote(), []byte("The person removed the Tally (FinCom) shortcut; FinCom Bridge does not place it again by itself.\n"), 0o644)
	}
	writeLog("Open Tally (FinCom): the shortcut " + lnk + " removed by the person")
	return ""
}

// FinComBridge.exe open-tally "<tally.exe>": the shortcut's start; a message only when something is for the person
func openTallyCmd(args []string) int {
	exe := ""
	for _, a := range args {
		if a != "" && !strings.HasPrefix(a, "-") {
			exe = a
			break
		}
	}
	ok, words := openTallyFinCom(exe)
	if words != "" {
		showMessage("Tally (FinCom)", words, !ok)
	}
	if ok {
		return 0
	}
	return 1
}
