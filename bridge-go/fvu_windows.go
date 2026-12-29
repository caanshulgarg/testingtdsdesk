//go:build windows

// FinCom Bridge 2.5.16 (fvu.go): on Windows a drive letter that is a network drive is a network location, and under the
// service the FVU runs in the owner's signed-in session with the owner's rights, never as SYSTEM.
package main

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"syscall"
	"time"

	"golang.org/x/sys/windows"
)

// a path on a network drive (a mapped letter)
func platRemotePath(p string) bool {
	v := filepath.VolumeName(p)
	if len(v) != 2 || v[1] != ':' {
		return false
	}
	root, err := windows.UTF16PtrFromString(v + `\`)
	if err != nil {
		return true
	}
	return windows.GetDriveType(root) == windows.DRIVE_REMOTE
}

// a program under Program Files (where only administrators install)
func platProgramPath(p string) bool {
	for _, b := range []string{os.Getenv("ProgramFiles"), os.Getenv("ProgramFiles(x86)"), os.Getenv("ProgramW6432"), `C:\Program Files`, `C:\Program Files (x86)`} {
		if b != "" && pathInside(p, b) {
			return true
		}
	}
	return false
}

// the owner's token from a session the owner is signed in to (active first), checked to be the owner's own SID
func ownerSessionToken() (windows.Token, error) {
	name, want := platServiceOwner()
	if want == "" {
		return 0, errors.New("the Windows user this bridge works for is not recorded")
	}
	// the owner as the install recorded it: at the service's start no settings are loaded yet, so ownerName() would
	// be SYSTEM itself and no session would ever be the owner's (servicestate_windows.go serviceStateAtStart)
	if name == "" {
		name = ownerName()
	}
	var tries []sessInfo
	for _, s := range sessions() {
		if s.id != 0 && s.state == windows.WTSActive && sameUser(s.user, name) {
			tries = append(tries, s)
		}
	}
	for _, s := range sessions() {
		if s.id != 0 && s.state == windows.WTSDisconnected && sameUser(s.user, name) {
			tries = append(tries, s)
		}
	}
	why := "no session of " + name // what was found, for the service's event-log line
	for _, s := range tries {
		var tok windows.Token
		if err := windows.WTSQueryUserToken(uint32(s.id), &tok); err != nil {
			why = fmt.Sprintf("session %d: %v", s.id, err)
			continue
		}
		u, err := tok.GetTokenUser()
		if err == nil && u.User.Sid.String() == want {
			return tok, nil
		}
		why = fmt.Sprintf("session %d is not %s", s.id, want)
		tok.Close()
	}
	return 0, errors.New("not signed in (" + why + ")")
}

// the run handed to FinComBridge.exe fvu-run in the owner's session, with the owner's rights and environment
func platFvuRunAsOwner(q fvuReq) M {
	tok, err := ownerSessionToken()
	if err != nil {
		return M{"ok": false, "needSignIn": true, "error": "Check with FVU runs only while " + ownerName() + " is signed in to this computer (it runs as that Windows user). Sign in to Windows as " + ownerName() + ", then try again."}
	}
	defer tok.Close()
	env, _ := tok.Environ(false)
	exe, err := os.Executable()
	if err != nil {
		return M{"ok": false, "error": "The FVU could not be started: " + err.Error()}
	}
	b, _ := json.Marshal(q)
	ctx, cancel := context.WithTimeout(context.Background(), 200*time.Second)
	defer cancel()
	c := exec.CommandContext(ctx, exe, "fvu-run")
	c.Env = env
	c.Dir = filepath.Dir(q.Out)
	c.Stdin = bytes.NewReader(b)
	var out bytes.Buffer
	c.Stdout = &out
	c.SysProcAttr = &syscall.SysProcAttr{HideWindow: true, CreationFlags: 0x08000000, Token: syscall.Token(tok)}
	if err := c.Run(); err != nil && out.Len() == 0 {
		return M{"ok": false, "error": "The FVU could not be started for " + ownerName() + ": " + err.Error()}
	}
	if r := parseObj(out.String()); r != nil {
		return r
	}
	return M{"ok": false, "error": "The FVU run gave no answer."}
}

// 2.5.16 (the security review's L2): the look at the FVU as the owner: the service impersonates the owner's signed-in
// session (not signed in: an error, nothing read); a bridge run by the owner reads as itself
func platFvuAsOwner(fn func()) error {
	if !asService {
		fn()
		return nil
	}
	rd, done, err := ownerReader()
	if err != nil {
		return err
	}
	defer done()
	return rd.as(fn)
}
