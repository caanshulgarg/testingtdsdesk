HOLD

# Review: e8718eca8 (Bridge 2.5.43 "Open Tally (FinCom)") against 458c127ad

Reviewer: independent code + security review. No product code changed.

## Checks run

- `go vet .` (linux): pass
- `GOOS=windows go vet .`: **FAIL**: `opentally1229_test.go:143: undefined: launchLockPath` (see M3). `GOOS=windows go build .` passes.
- `go test -count=1 -run 'TestIniSetPort|TestOpenTally|TestIniSwap|TestTallyFinCom|TestTrayTally|TestR2511|TestR2543' .`: pass (linux)
- Throwaway probe tests (not committed) confirmed H1, M1 and M2 and the ini shapes in L1/L2.

What holds up: only the ServerPort line(s) change. Data= and every other line stay byte-identical across UTF-16LE BOM, UTF-8, UTF-8 BOM and ANSI, with CRLF, LF and mixed endings (round-trip check, NUL refused). No request is sent to Tally, no new XML, no AI, no kill or restart. The mutex is taken and released on one locked OS thread, and WAIT_ABANDONED is treated as acquired. PowerShell values travel in environment variables, not in the command text (no injection). Reading and in-place writes use openNoLink, and the backup is created with O_EXCL (no link following). /ping adds only a port number.

## High

### H1. Cross-login code execution: `launchExe("")` runs a tally.exe that another login started, from any folder
- Where: `bridge-go/opentally1229.go:183-191` (used from `win_tray.go:598-601` menu item 31 and `placeShortcut`, `opentally1229.go:467`).
- When this login has no Tally running, the first running `tally.exe` of **another** login (`mine == false` pass) wins, whatever folder it is in. The only checks are "a regular file named tally.exe". Another login (an insider on a shared server) can copy any binary to `C:\Users\Public\x\tally.exe` and run it. It can also give its own process a DACL that lets everyone query the image path. The victim then clicks "Open Tally (FinCom)" in the tray, and `startTallyExe` runs that binary **as the victim**. `placeShortcut(true)` also bakes the path into the victim's desktop shortcut, so it runs again on every later click. Probe: a session-2 process at `<tmp>/Public/x/tally.exe` was returned by `launchExe("")`.
- This adds a new path to run code as another login. It works even where the TallyPrime folder is not writable by users (only tally.ini is).
- Fix: never take a path from another login's process. Use only `sessionOwner(p) == "mine"` paths, then `tallyIniDirsFn()` folders. For every source, require the exe's folder to be one of `tallyIniDirsFn()` (Program Files) or equal to the folder of the ini being managed. Also apply this check to the `given` path in `openTallyCmd`, because a shortcut can be edited.

## Medium

### M1. Tally is started after tally.ini went missing, which loses Data= and can show empty books
- Where: `opentally1229.go:367-372` with `310-316` and `246-248`.
- ReplaceFileW with no backup name can fail with ERROR_UNABLE_TO_MOVE_REPLACEMENT (1176). In that case the old file is gone and the replacement still has its tmp name. If `os.Rename(tmp, path)` then fails (AV or indexer lock, sharing violation), `iniSwapWrite` returns an error. `iniSetPortFile` cannot read the file, so it skips the put-back and reports "could not be written: not changed". `openTallyFinCom` then runs `start(...)`, and **Tally starts with no tally.ini**. Probe: `ok=true started=1 iniExists=false`. Tally then opens with its default data path (empty or wrong company list for this login). It may also write a fresh default tally.ini that every login reads from then on.
- Fix: if `path` does not exist after a failed write, restore it (rename tmp, else copy `.fincom-bak` or `raw` with O_EXCL). **Do not start Tally.** Return words like "tally.ini could not be put back; nothing started". Generally, `start()` must run only when tally.ini is known to be as it was or as intended. The error text must never say "not changed" unless a read-back proved it.

### M2. When the lock times out (and on the other fallbacks), Tally starts outside the lock on another login's port
- Where: `opentally1229.go:225-235` (`start(err.Error())` after `launchLockFn` fails), and `243-249`.
- Each holder keeps the lock until its Tally listens or 90 s pass (`launchListenWait`), plus peer pings. A Tally that never listens (a startup dialog, a licence prompt, a port clash, or connectivity off) holds it the full 90 s. With 14 logins starting in the morning, the 3rd or later in the queue passes the 2 min `launchLockWait`. It then starts Tally with the port tally.ini currently names, which is the **lock holder's** port. If the holder's Tally has not bound yet, the late Tally can take the port first. Probe: lock error, then `started=1 iniPort=9000` while another login listens on 9000. Wrong books are not expected (claims go by session owner), but this is exactly the clash the feature exists to prevent.
- Fix: on lock timeout, do not start Tally. Tell the person "another login is opening Tally; try again in a minute". Also shorten the hold. Tally reads tally.ini at start, so release the lock about 15-20 s after `startTallyExe` (or when it listens, whichever is first) instead of after 90 s. For the "unwritable" and "no free port" fallbacks, starting is acceptable, because the ini is not this login's to fix. Even so, skip the start (or warn) when the port tally.ini names is in `launchUsed(others)`.

### M3. The requested Windows vet gate fails, so Windows `go test` does not build
- Where: `bridge-go/opentally1229_test.go:143`. `launchLockPath` is defined only in `opentally_other.go` (`//go:build !windows`).
- Fix: guard that line behind a small helper defined for both platforms (a no-op on Windows), or define `launchLockPath` in a file without a build tag.

## Low

- L1 `opentally1229.go:46` (`reIniPortLine`): a port line with trailing text (`ServerPort = 9000 ; note`) does not match, so a second `ServerPort` line is added after it. Which one Tally uses is unknown. Fix: refuse a file whose [Tally] section has a `server port` key line the regex does not fully match ("not changed"), instead of adding a duplicate.
- L2 `opentally1229.go:95`: port lines before any section header change even when a `[Tally]` section exists later (`ServerPort=9000\n[Tally]\nServerPort=9001` changes both). An empty tally.ini gets a bare `ServerPort` line with no section. Fix: when `hasTally`, change only lines inside [Tally]. Refuse an empty file.
- L3 Races outside the mutex. `tallyIniApply` (`tallyini.go:209`, in-place write, add-on and connection lines) is not under `Global\FinComTallyLaunch`, so a lost update can revert the port line between the launcher's write and Tally's start. A Tally opened the normal way, or a running Tally saving its settings, can do the same. Fix: take the same mutex (short wait) around `tallyIniApply`'s read-modify-write. Document the remaining window.
- L4 Squatting or DoS of the mutex (`opentally_windows.go:27-40`). Every signed-in user (AU) may wait on the mutex, so any login can hold it forever. A login that creates `Global\FinComTallyLaunch` first with its own DACL makes everyone's CreateMutexEx fail. Today both cases fall through to M2's unprotected start. With M2 fixed, it becomes a plain "try again" denial of service. That is acceptable, but say so in the docs.
- L5 Peer answers are trusted (`bridgePeerPorts`, `opentally1229.go:394-421`). Any program on 9100-9199 answering `{"impl":"go","tallyPorts":[9000..9999]}` makes `launchPort` find no free port. Only denial of service. Fix: cap the number of ports taken from one peer (for example 4).
- L6 `iniSwapWrite` (`opentally1229.go:353-377`). ReplaceFileW keeps the DACL, but the new tally.ini is **owned** by whichever login wrote last. The owner has implicit WRITE_DAC, so that login can later lock others out. A crash between `CreateTemp` and the swap also leaves `tally.ini.fincom-*.tmp` files. Fix: after the swap, try `SetNamedSecurityInfo` to restore the old owner (ignore failure). Delete stale `tally.ini.fincom-*.tmp` files older than 1 h while holding the lock.
- L7 The feature is offered where it cannot work. `owntally2511.go:481` sets `launch` when tally.ini is writable, but the backup and the swap also need create rights on the TallyPrime folder. A login with Modify on the file only is told to use "Tally (FinCom)", which then always fails at "backup could not be written" (and today starts Tally on the wrong port, see M2). The tray (`mode.go:241`, `notices.go`) also ignores `iniKind == "virtualStore"`, which `connectSteps.js:242` excludes. Fix: test folder create rights (CreateTemp and remove) in the `launch` condition, or keep the backup in the user's config folder. Exclude virtualStore from `tallyLaunch`.
- L8 `ownTallyRunning` (`opentally1229.go:152-156`) returns "not running" when Windows' lists are not available, so a second Tally can start in the same login. Fix: when `netState` is not ok, do not start; say why.
- L9 `platMakeShortcut` (`opentally_windows.go:90`) resolves `powershell.exe` through PATH. Fix: use `%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe`.
- L10 Tray menu 31 (`win_tray.go:599`) calls `placeShortcut(true)`, which deletes the "removed by the person" note, so the shortcut comes back after the person removed it. Fix: place it from menu 31 only when the note is absent, or ask first.
- L11 No undo command. `.fincom-bak` is written once and never restored by the bridge. The change is one line and can be reversed by hand, but the notes should say how (copy `tally.ini.fincom-bak` back, or set ServerPort).
- L12 `mode.go:241`: a duplicated, stale trailing comment ("2.4.6: the install's first-start opening...") was pasted onto the `tallyLaunch` line.

## Not found (checked)
- Lines other than the port line changed, Data= touched, encoding or line endings altered: none (round-trip refusal works; lone surrogate and odd-length UTF-16 refused).
- Killing or restarting Tally: none. Tally requests or polling: none (listener table only; `tallyPortOpen` only when Windows' lists fail, as before).
- Mutex thread affinity and abandonment: correct. The in-process `launchBusy` plus the re-check inside the lock handle a double-click.
- Shortcut or PowerShell injection: none (constant script, values passed in environment variables, Windows paths cannot contain quotes).
- /ping: adds only `savedTallyPort` (a number). It is not shown on any app page. `windowsUser` was already there before this change.
- App pages: the new words name no computer or Windows login.
