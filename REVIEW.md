# Review of 9094342 (next-fix-wincibridge-1229): Bridge on Windows CI fixes

**Verdict: APPROVE WITH NITS**

All three code fixes are correct and stay inside the bridge rules. Nothing new is sent to Tally, no Tally settings
change, no new request XML, no AI, and no test is skipped. The fix for #3 is a sound, low-risk change, but it rests on a
hypothesis the CI has not proven yet. The new diagnostics should confirm or refute it on the next run. One workflow
line can turn a green job red (W1). Fix it before merging, or accept the risk knowingly.

Checks run (Linux, Go from go.mod):
- `go vet ./...`: clean
- `GOOS=windows go vet .`: clean
- `GOOS=windows go test -c .`: builds
- `go test -count=1 -run 'R254|R2516|Snap|Shared' .`: ok (170 s)

The Windows-only tests (`TestWindowsListenerUserIsOwn`) cannot run here. Only the next CI run can verify them.

---

## Fix 1: snapcache, strictly after notBefore (bridge-go/snapcache254.go:42)

**Correct.** `c.at` is stamped before `fill()` starts, so `c.at > notBefore` proves that the read started after the
moment. The old `>=` accepted a read from the same clock tick. On Windows, Go's monotonic clock comes from the interrupt
time and moves in ticks of 0.5 to 15.6 ms. A table read just before `net.Listen` or before an accept can therefore
carry the same timestamp. `platListenerUser` → `tcpTable()` → `tcpTableAfter(time.Now())` (win_peer.go:40) matches the
CI failure exactly. Both values carry monotonic readings, so `After` compares monotonic time and wall-clock jumps cannot
affect it.

The change also fixes a real production bug, not only a test bug. With `>=`, `/ping`'s peer check could get a table
read in the same tick but before the connection was accepted. That is the exact case the file header promises never
to allow.

**Performance:** no meaningful regression.
- `listenCache` and `procCache` pass `time.Time{}`. `After(zero)` is true for any real `c.at`, so their behaviour is
  unchanged.
- `tcpTable()` (tray, listener user) passes `time.Now()`. It could only hit before when the tick was the same, so it
  now always reads afresh. This is the intended meaning of "the table now".
- `/ping` with accept times: only connections accepted in the same tick as the held read lose the shared read. Reads
  are serialised under the lock, so the cost is at most a few extra `GetExtendedTcpTable` calls (about 1 ms each) per
  tick. That is well inside the 2 s per request budget.

- **N1 (nit) snapcache254.go:35-36.** The doc comment says "taken after notBefore". Say also that this means a read
  *started* strictly after notBefore (matching the `at` field comment), so a later reader does not "optimise" it back
  to `!Before`.
- Test (r254_test.go:79-84): good. It pins the equal-time case. The renumbered counts (4, 4, 6) are right.

## Fix 2: platSharedFn hook (bridge-go/iniconnect254.go:56, r254_test.go:205-208)

**Correct.** The test asks "does another login's Tally make the computer shared". Windows Server always answers
"shared", which hid the second assertion. Stubbing only the Windows half keeps the netState half under test. The test
restores the hook with `t.Cleanup`, and no test in the package uses `t.Parallel`, so swapping the global is safe. The
production path is unchanged (`platSharedFn = platSharedComputer`).

- **N2 (nit).** Other tests that reach `sharedCache.get()` or `sharedComputerNow()` and expect "not shared" will hit
  the same Windows Server trap if they are ever added to the `Windows|Shared` CI filter. Nothing to change now. Keep
  this hook in mind for them.

## Fix 3: fresh install noted "nothing to copy" (bridge-go/win_service.go:417, 431-436)

**The hypothesis is sound but not proven.** Following the code:
- `installingUser` sets `o.home = <profile>\AppData\Local\TDS Desk Bridge` (win_service.go:246). That is the same path
  as `platServiceOldHome(sid)` (servicestate_windows.go:35-43).
- Before this fix, `installCmd` ran `MkdirAll(o.home)`, so at the service's start `exists(old)` was true and the marker
  was missing. `needCopy` was therefore true (servicestate_windows.go:244), so `ownerReader()` → `ownerSessionToken()`
  ran.
- `ownerSessionToken` accepts only an Active or Disconnected session other than 0 whose user is the owner, and only if
  `WTSQueryUserToken` succeeds (fvu_windows.go:51-70). If the runner's admin runs in session 0 or has no WTS session,
  this fails.
- The service then waits in `serviceWaitForState`, writes only to the event log, and retries every minute. The setup's
  30 s `waitAnswer` ends with code 4 and no service log. That matches all the symptoms.

After the fix, on a fresh install all three conditions are false. `needSettings` is false because `writeSettings`
writes `cfgPath` in `d`. `earlierFrom` is false because no earlier settings file exists, so `earlierSettingsKey` is not
set. `needCopy` is false because of the marker. The service no longer needs the owner's token. This also helps real
customers: an admin install for a user who is not signed in now starts at once.

**Marker semantics and security:** consistent.
- `copyServiceHome(osTree{}, "", d, …)` takes the `old == ""` branch and writes exactly the "nothing to copy" marker
  that the existing code writes when the old folder is missing (servicestate.go:244-249). `osTree` is never touched.
- A file that appears in `TDS Desk Bridge` after the install cannot come from a pre-2.5.16 bridge, because the service
  replaces it. The install itself writes nothing there: install.log goes to `%LOCALAPPDATA%\FinCom Bridge`, and
  settings and tally-ini go to `d`.
- The fix copies nothing and reads nothing with SYSTEM rights from the owner's folder, so it adds no privilege path.
- The change is fail-safe: if the marker write fails (error ignored), behaviour falls back to the old wait.

Findings:

- **M1 (minor) win_service.go:407-417, the `recordedOwner()` path.** When the service runs the install itself (Switch
  to main bridge), `o.home` is HKLM `Home`, which since 2.5.16 is the service state folder `d`, not the owner's old
  folder. `fresh` then asks whether `d` exists. Normally `d` exists, so `fresh` is false and nothing changes. But if
  `d` was removed, for example by an uninstall that does not keep state followed by a "Switch", while the owner's real
  old folder still holds unmigrated files, `fresh` is true and the marker suppresses the one-time copy for good.
  **Suggestion:** test the path the service checks:
  `fresh := !exists(platServiceOldHome(o.sid))`
  It needs a no-op stub in platform_other.go, or a guard so it only runs when `o.home` equals that path. This is rare,
  but it is the only way this change can lose a customer's files.
- **N3 (nit) win_service.go:432-433.** "the folder made just above is empty" is not always true: `d` may already hold
  an earlier install's state (an uninstall with keep). What *is* true is that "the owner's earlier folder did not
  exist". Reword the comment so nobody later uses `fresh` to mean "`d` is empty".
- **N4 (nit).** The `MkdirAll(o.home)` on line 418 is now the only reason the old folder exists on a fresh service
  install, and the service never uses it in service mode. Consider skipping it when `fresh` and the mode is the
  service. That removes the root cause instead of working around it. Check first that the per-user/sole paths in
  `writeSettings` (`PsHome`, `psCfg`) do not rely on it.
- Test (r2516service_test.go:115-121): good. It covers the `old == ""` marker. It does not cover the `fresh` decision
  in `installCmd` itself, which is Windows/registry only, so this is acceptable. The CI install test is the real check.

## Workflow (.github/workflows/bridge-windows.yml:430-436)

This job runs under `shell: powershell` (5.1). GitHub's PowerShell wrapper adds `$ErrorActionPreference = 'stop'` and
ends with `exit $LASTEXITCODE`.

- **W1 (medium) line 435 `& qwinsta.exe 2>&1 | …`.**
  - In PS 5.1, a native command's stderr merged with `2>&1` becomes an ErrorRecord. Under `stop` it throws
    (NativeCommandError).
  - If `qwinsta` exits non-zero, which can happen in a non-interactive or session-0 context, the step's final
    `exit $LASTEXITCODE` fails the step. None of the cmdlets after it reset `LASTEXITCODE`.
  - The step is `if: always()`, so a green install job would turn red only because of a diagnostic.
  - A missing `qwinsta.exe` also throws.

  **Suggestion:**
  ```powershell
  try { cmd /c "qwinsta 2>&1" | Set-Content "$out\service-state\sessions.txt" } catch { "qwinsta: $_" | Set-Content "$out\service-state\sessions.txt" }
  $global:LASTEXITCODE = 0
  ```
- **W2 (minor) line 434, event message.** The bridge never registers an event source: there is no
  `eventlog.InstallAsEventCreate` and no `EventLog\Application\FinComBridge` key anywhere in the repo. For such events,
  `Get-WinEvent` usually returns an empty `.Message` (the "description cannot be found" case), so `eventlog.txt` would
  hold timestamps only. **Suggestion:** fall back to the insertion strings:
  `ForEach-Object { $m = $_.Message; if (-not $m) { $m = ($_.Properties | ForEach-Object Value) -join ' ' }; "$($_.TimeCreated) $m" }`
  Also use `-FilterHashtable @{LogName='Application'; ProviderName='FinComBridge'}` instead of the last 2000 events
  plus `Where-Object`. It is faster and is not cut off on a busy runner. Its "no events" error is already silenced by
  `SilentlyContinue`.
- **N5 (nit) line 433.** `-Recurse … | Copy-Item -Destination` flattens subfolders. Files with the same name (for
  example `*.txt` under `sync\<company>\`) overwrite each other, and the filter may also pick up unrelated `.txt`
  data files. Limit it to the top of the SID folder (drop `-Recurse`, use `state\*\*`), or keep the relative paths.
- **Info.** The log step comes after "As administrator, uninstall". In the failing case that step is skipped (no
  `if: always()`), so the state folder survives and the new collection works. In the passing case it may already be
  gone, which is fine.

## Summary of suggestions

| ID | Sev | Where | Action |
|----|-----|-------|--------|
| W1 | medium | bridge-windows.yml:435 | Guard qwinsta (try/catch, `cmd /c`, reset `$LASTEXITCODE`) |
| M1 | minor | win_service.go:417 | Compute `fresh` from `platServiceOldHome(o.sid)`, not `o.home` (recordedOwner path) |
| W2 | minor | bridge-windows.yml:434 | FilterHashtable, and fall back to `.Properties` for the message |
| N1 | nit | snapcache254.go:35 | Doc: read *started* strictly after notBefore |
| N2 | nit | tests | Keep platSharedFn in mind for other shared-dependent tests |
| N3 | nit | win_service.go:432 | Comment: "the owner's earlier folder did not exist", not "d is empty" |
| N4 | nit | win_service.go:418 | Consider not creating the old folder at all on a fresh service install |
| N5 | nit | bridge-windows.yml:433 | Avoid flattening and over-collecting with `-Recurse` |
