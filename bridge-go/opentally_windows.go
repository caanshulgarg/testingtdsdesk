//go:build windows

package main

import (
	"errors"
	"fmt"
	"os"
	"os/exec"
	"path/filepath"
	"runtime"
	"time"
	"unsafe"

	"golang.org/x/sys/windows"
)

// the named mutex every login's launcher shares (opentally1229.go): in Windows' Global namespace, so every session of
// the computer sees the same one; signed-in users may wait on it and release it (nothing else); Windows lets go of it
// when the process holding it ends (abandoned: taken by the next). A mutex belongs to the thread that took it, so one
// locked thread takes it, holds it and lets it go
func platLaunchLock(wait time.Duration) (func(), error) {
	type res struct{ err error }
	got, rel := make(chan res, 1), make(chan struct{})
	go func() {
		runtime.LockOSThread()
		defer runtime.UnlockOSThread()
		sd, err := windows.SecurityDescriptorFromString("D:(A;;0x00100001;;;AU)(A;;GA;;;SY)(A;;GA;;;BA)") // SYNCHRONIZE | MUTEX_MODIFY_STATE
		if err != nil {
			got <- res{err}
			return
		}
		sa := &windows.SecurityAttributes{Length: uint32(unsafe.Sizeof(windows.SecurityAttributes{})), SecurityDescriptor: sd}
		name, _ := windows.UTF16PtrFromString(`Global\FinComTallyLaunch`)
		h, err := windows.CreateMutexEx(sa, name, 0, windows.SYNCHRONIZE|0x0001)
		if h == 0 {
			got <- res{err}
			return
		}
		defer windows.CloseHandle(h)
		ev, err := windows.WaitForSingleObject(h, uint32(wait/time.Millisecond))
		if ev != windows.WAIT_OBJECT_0 && ev != windows.WAIT_ABANDONED {
			if err == nil {
				err = errors.New("waited " + wait.String())
			}
			got <- res{err}
			return
		}
		got <- res{nil}
		<-rel
		_ = windows.ReleaseMutex(h)
	}()
	r := <-got
	if r.err != nil {
		return nil, r.err
	}
	var once bool
	return func() {
		if !once {
			once = true
			close(rel)
		}
	}, nil
}

var pReplaceFile = windows.NewLazySystemDLL("kernel32.dll").NewProc("ReplaceFileW")

// the new file put in the old one's place in one step (ReplaceFileW keeps the old file's permissions, owner aside)
func platSwapFile(path, tmp string) error {
	p, _ := windows.UTF16PtrFromString(path)
	t, _ := windows.UTF16PtrFromString(tmp)
	if r, _, err := pReplaceFile.Call(uintptr(unsafe.Pointer(p)), uintptr(unsafe.Pointer(t)), 0, 0x2 /* IGNORE_MERGE_ERRORS */, 0, 0); r == 0 {
		return err
	}
	return nil
}

func platDesktopDir() string {
	d, err := windows.KnownFolderPath(windows.FOLDERID_Desktop, 0)
	if err != nil {
		return ""
	}
	return d
}

// a .lnk made by Windows' own shell object (WScript.Shell); every value goes in an environment variable, never in the
// command's text
func platMakeShortcut(lnk, target, args, dir, icon string) error {
	ps := `$s=(New-Object -ComObject WScript.Shell).CreateShortcut($env:FC_LNK);$s.TargetPath=$env:FC_TARGET;$s.Arguments=$env:FC_ARGS;` +
		`$s.WorkingDirectory=$env:FC_DIR;$s.IconLocation=$env:FC_ICON+',0';$s.Description='TallyPrime on your own port, for FinCom';$s.Save()`
	ps1 := filepath.Join(os.Getenv("SystemRoot"), `System32\WindowsPowerShell\v1.0\powershell.exe`) // review L9: never through PATH
	c := exec.Command(ps1, "-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-Command", ps)
	c.Env = append(os.Environ(), "FC_LNK="+lnk, "FC_TARGET="+target, "FC_ARGS="+args, "FC_DIR="+dir, "FC_ICON="+icon)
	hideWindow(c)
	if out, err := c.CombinedOutput(); err != nil {
		return fmt.Errorf("the shortcut could not be made (%v: %s)", err, cutRunes(string(out), 200))
	}
	if !exists(lnk) {
		return errors.New("the shortcut could not be made")
	}
	return nil
}
