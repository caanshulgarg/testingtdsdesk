//go:build !windows

package main

import (
	"errors"
	"os"
	"path/filepath"
	"syscall"
	"time"
)

// not Windows (the tests): an exclusive flock on a file, tried every 50 ms until wait
var launchLockPath = filepath.Join(os.TempDir(), "fincom-tally-launch.lock")

func platLaunchLock(wait time.Duration) (func(), error) {
	f, err := os.OpenFile(launchLockPath, os.O_RDWR|os.O_CREATE, 0o644)
	if err != nil {
		return nil, err
	}
	for t0 := time.Now(); ; time.Sleep(50 * time.Millisecond) {
		if err := syscall.Flock(int(f.Fd()), syscall.LOCK_EX|syscall.LOCK_NB); err == nil {
			return func() { _ = syscall.Flock(int(f.Fd()), syscall.LOCK_UN); f.Close() }, nil
		}
		if time.Since(t0) >= wait {
			f.Close()
			return nil, errors.New("waited " + wait.String())
		}
	}
}

func platSwapFile(path, tmp string) error {
	if fi, err := os.Stat(path); err == nil {
		_ = os.Chmod(tmp, fi.Mode().Perm())
	}
	return os.Rename(tmp, path)
}

func platDesktopDir() string { return "" }

func platMakeShortcut(lnk, target, args, dir, icon string) error {
	return errors.New("shortcuts are for Windows")
}
