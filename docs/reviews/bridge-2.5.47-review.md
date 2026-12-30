Range: d7d1b7e59..6af9f1950
VERDICT: SHIP

Independent review of FinCom Bridge 2.5.47 (branch next-bridge-selfupdate-1230). The diff changes no update code: version
bump, test edits, the new r2547version_test.go, the publish-preview.sh guard, and the built files.
Ship once latest.json.sig is committed beside the list and verifies. Do it in this order: sign, publish, then raise the gate target.

Checked:
- The 2.5.47 program and setup in assets-test match the SHA-256 in latest.json (81a3aaea…02ea, 7a721f4a…a5c1). The
  setup's .sha256 file agrees. The bridge URL passes bridgeManifestRefuses. 2.5.46's files are still shipped.
- Tests: the requested -run set fails only TestR2547ShippedList. In this sparse checkout assets-test/ is missing, so it
  fails with "map[]". It is expected to fail until the list is signed. TestShippedListSignedWithBuiltInKey SKIPPED here
  (see finding 1). go vet is clean.
- Claim (6) holds for staging bridges. updatePublicKeyXML is byte-identical at 2.5.6 (a219bdee), 2.5.17 (0e5b80ff),
  2.5.30 (00118690) and HEAD. Every one of them fetches base+latest.json and latest.json.sig, reads obj(man["bridge"])
  {version,url,sha256}, needs https and runs releaseRefuses (newest/allowed/held). From 2.5.30 on, bridgeManifestRefuses
  also runs, and FinComBridge-2.5.47.exe passes it. Limits: this covers only bridges whose fincomURL() is
  staging.fincom.live/review/ (staging CloudUrl). Live app.fincom.live bridges read another list. Each bridge also needs the
  heartbeat's release {newest:true, allowed:true}, and the migration 139 gate target must be 2.5.47 or higher.

Findings:
1. LOW, in diff, bridge-go/listsigned_test.go:20. The comment says the test is "never skipped", but it still calls
   t.Skip when latest.json is missing (this sandbox: sparse checkout). A CI or checkout without assets-test/ passes
   quietly. Fix: t.Fatal there too, or skip only on an explicit env such as FINCOM_NO_ASSETS=1.
2. NIT, in diff, bridge-go/r2547version_test.go:43. A missing latest.json fails with "the shipped list is not this
   version's: map[]". Fix: check that the file exists first and name the path.
3. NIT, in diff, bridge-go/r2547version_test.go:110. The "bad" signature is 257 bytes, not the key's length (the comment
   says it is). rsa.VerifyPKCS1v15 rejects it on length before any maths. Fix: send a full-length signature made by
   another key, so a forged list of the right shape is refused too.
4. OK, in diff, app/publish-preview.sh:48-50. The shell logic is correct. SIGN=1 signs; an existing .sig must verify;
   with SHIP=1, no .sig and no UNSIGNED_OK=1 it exits 1 (set -e; quoted ${VAR:-}). The old "shipped unsigned" echo is
   now reachable only with UNSIGNED_OK=1. Gap: promote-next.sh:28 still promotes an unsigned next/ list to review/
   without a word. Only next/ publishes made before this guard could carry one. Fix: give promote-next.sh the same refusal.
5. MEDIUM, pre-existing, app/release-lib.sh:59 with app/vite.config.js:133. The bridge files are put into the build only
   with FINCOM_SHIP_BRIDGE=1, and replace_folder deletes the whole folder first. So a later publish (or promote) to review/
   without SHIP=1 removes review/assets/bridge-go, signed list included. The bridges then get HTTP 404 and stop updating
   again. I did not check every caller. Fix: keep <folder>/assets/bridge-go when the build has no bridge files, or refuse
   the publish.
6. LOW, pre-existing, bridge-go/win_service.go:116-117 (undoFailedUpdate). If Rename(exe, failed.exe) succeeds and
   Rename(old, exe) fails, no FinComBridge.exe is left: the computer is bricked until the setup runs again. Also, the undo
   runs inside the NEW program, so it cannot run if that program fails to start at all. Fix: if the second rename fails,
   rename failed.exe back. (The SHA-256 check keeps a corrupt download from landing, so the risk is low.)
7. LOW, pre-existing, shipped and cannot be changed now: applyUpdate in 2.5.6 to 2.5.14 (win_platform.go:611 at
   a219bdee). It uses os.WriteFile with no fsync and renames with no retry. A power cut right after the swap can leave a
   truncated FinComBridge.exe on those computers, and the undo above cannot run from a broken program. 2.5.15 and later
   use replaceProgram (update.go:553: fsync, retry, put back). Mitigation: support should know to re-run the setup.
8. INFO, pre-existing, update.go:288 (updateRestartWhenQuiet) and tallyQuietFn. The restart waits for two quiet looks in
   a row: no posting going, nothing inflight or earlier. After 30 minutes one quiet look is enough, never a busy one. The
   new test at r2547version_test.go:162 checks this against the real tallyQuietFn. A request could still start between the last quiet look
   and requestStop(3). That window is small and requestStop drains. No change needed for 2.5.47.
9. INFO, pre-existing, update.go security. The list is checked with RSA PKCS#1 v1.5 over SHA-256 of its exact bytes. The
   program must match that SHA-256 (also for the second-way and FinCom-copy downloads). The address must be https, and the
   list must be for this product. A man-in-the-middle cannot downgrade, because newerVersion only goes up. It can only
   hold updates back: the list has no expiry and "at" is not checked. Authenticode is off (requireSignature:false), so
   all trust rests on one key, which also signs the Connector's list. bridgeManifestRefuses stops cross-use.
   Hardening (optional): update.go:37 and :218 accept FINCOM_TEST=1 from the environment to swap the key or allow http.
   Gate this behind a build tag rather than an env var. Only an admin of the machine can set it.
10. INFO. The tests do not check Windows' service recovery actions. undoFailedUpdate needs at least 4 restarts by the
   service manager. I did not check the "subsequent failures: restart" setting.

Fixes after this review (next-bridge-selfupdate-1230, checked by the build session, not re-reviewed independently):
1 listsigned_test.go fails (no skip) without latest.json; 2 r2547version_test.go names the missing list; 3 the bad
signature is a full-length one made by another key over the same list bytes; 4 promote-next.sh refuses an unsigned
next/ list (FINCOM_BRIDGE_UNSIGNED_OK=1 to allow) and a next/ without bridge files when review/ has them; 5
publish-preview.sh keeps the folder's assets/bridge-go when the build does not ship the bridge. 6, 7, 10 are
pre-existing in shipped bridges and are left as follow-ups; 8, 9 need no change.
