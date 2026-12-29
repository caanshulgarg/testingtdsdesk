SHIP

# Re-check: fd17c7cf4 against the review of e8718eca8 (REVIEW.md, branch review-open-tally-1229)

Reviewer: independent re-check. No product code changed.

## Checks run (at fd17c7cf4)

- `go vet .` (linux): pass
- `GOOS=windows go vet .`: pass (was FAIL)
- `GOOS=windows go test -c .`: builds
- `go test -count=1 -run 'TestIniSetPort|TestOpenTally|TestIniSwap|TestTallyFinCom|TestTrayTally|TestR2511|TestR2543' .`: pass

## Per finding

- **H1 fixed.** `launchExe` (opentally1229.go:193-215) takes only the path given, this login's own running Tally
  (`sessionOwner == "mine"`), or the `tallyIniDirsFn()` folders. Another login's process is never used. The shortcut
  is now built from that result, so it can no longer hold another login's path. The `given` path in `openTallyCmd`
  comes from this login's own desktop shortcut, which only this login (or an admin) can edit: acceptable. The extra
  "exe folder must be a known TallyPrime folder" check was not added; with the remaining sources it is not needed.
  The new test covers the planted `Public\x\tally.exe` case.
- **M1 fixed.** On a failed write, `iniPutBack` (opentally1229.go:378-403) restores the file: in place if it exists,
  otherwise created new with O_EXCL. It is then read back. If that fails, `iniLostError` means Tally is **not**
  started ("TallyPrime was not opened..."). The words "not changed" are gone; the code now says "put back as it was"
  only after a read-back proved it. Tests cover a missing file (recreated, then started) and a folder in its place
  (not started).
- **M2 fixed.** A lock timeout or lock error returns "Another Windows login is opening Tally right now. Try again in a
  minute." and starts nothing. The lock is released after `launchHold` (20 s) or when Tally listens, whichever comes
  first. The "no free port" and "not writable" fallbacks still start Tally without first checking whether the
  ini's port is in `launchUsed(others)`. The review called that acceptable; see N2.
- **M3 fixed.** `launchLockPath` was moved to the untagged file. Windows vet and the Windows test build pass.
- **L1 fixed.** A `server port =` line in [Tally] that is not a plain number is refused ("not changed"). Tested.
- **L2 fixed.** In a file with sections, lines before [Tally] are skipped. An empty or whitespace-only file is
  refused. Tested.
- **L3 acceptable as documented.** `tallyIniApply` still does not take the mutex. Checked: when the file is shared
  (`iniFileSharedFn`, tallyini.go:250-266) it neither adds the add-on line nor changes the connection lines, so on the
  computers this feature serves it writes nothing. A Tally that saves its own settings remains an unfixable window.
- **L4 acceptable as documented** (now only a "try again" denial of service, because M2 is fixed).
- **L5 fixed.** At most 4 `tallyPorts` are taken from one peer.
- **L6 partly fixed, rest documented.** Leftover `tally.ini.fincom-*.tmp` files older than 1 h are removed under the
  lock. The owner change from ReplaceFileW is documented as known, not fixed. Acceptable (Low).
- **L7 mostly fixed.** The backup is now best-effort, and `iniSwapWrite` falls back to an in-place write when the
  folder does not allow creating files. A login with Modify rights on the file alone now gets its port.
  **virtualStore is not excluded** (owntally2511.go:481). The real Program Files tally.ini is then not writable, so
  `iniSetPortFile` fails and the "started without setting its port" fallback runs: Tally starts with a warning, and
  no file is changed. Still Low.
- **L8 fixed.** If Windows does not list the running programs, nothing is started and the person is told why. Tested.
- **L9 fixed.** PowerShell is run by its full path under `%SystemRoot%`.
- **L10 fixed.** Tray menu 31 calls `placeShortcut(false)`.
- **L11 fixed (docs).** The notes say how to undo: set the line back, or copy `tally.ini.fincom-bak` over tally.ini.
- **L12 fixed.** The stale comment was removed.

## New findings

- **N1 Low** `bridge-go/opentally1229.go:62,297`: the lock is now released after 20 s even if Tally has not yet read
  tally.ini. On a heavily loaded shared server where tally.exe takes more than 20 s to read tally.ini, the next login
  could rewrite the port first, and both Tallys would read the same port. The result is a port clash (one Tally
  fails to bind and the person gets the "has not taken FinCom's connection" words). It cannot give wrong books (claims
  go by session owner) and nothing is corrupted. The review itself proposed 15-20 s. Suggestion: also keep the lock
  until the started process shows a window, or raise the hold to about 30 s.
- **N2 Low** (carried over from M2): the "no free port" and "not writable" fallbacks still start Tally on whatever
  port tally.ini names, even when another login uses it. The review called this acceptable.

No new issue against the HOLD criteria: only the port line changes; restore paths are read back; nothing is
started on an unproven tally.ini; Tally is never killed; there is no start outside the lock; no path is taken from
another login.
