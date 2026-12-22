# FinCom bridge 2.5.41: security review
Reviewed range: `origin/staging-next...c7480308f`.

**Verdict: HOLD**

**Blocking**
- **S1. A bridge that is already paired can be paired again by a setup that carries a token** (`pairtoken.go:114`). The guard is `cloudOn()`, which returns true only if `cloudKey()` can decrypt the key.
  - The code itself says a service install can hold a key it cannot decrypt yet: `pairopen.go` `pairOpenConnected` describes a key "still protected for the Windows user" until the tray hands it over. A key protected by another login is in the same position.
  - Scenario: the owner upgrades by downloading the setup from the Tally page, which always names the file with a token. The service starts, `cloudOn()` is false, the bridge claims, and `setCloudLink` (line 149) overwrites `CloudUrl`/`CloudKeyGo`. Because `oldPlain == ""`, no `own_key` move happens.
  - Result: a duplicate device, or a link to whatever firm minted that token.
  - Fix: also refuse when `pairOpenConnected()` is true (it reads the settings only, nothing decrypted), and check again right before `setCloudLink`. The retry loop can run up to 10 min while a code-pairing completes meanwhile.

**Non-blocking**
- **Token on the command line** (`.nsi:205/438`):
  - It goes to an elevated child process. Non-admins cannot read the command line of an elevated process, and the token is one-use with a 10-min life.
  - It is not logged: NSIS logs `$R0` without it, and `installLog` doesn't print args.
  - It will appear in Windows command-line process-creation audit (4688) where that audit is enabled. Acceptable.
- **NSIS quoting:** `$EXEFILE` is a bare file name, and Windows file names cannot contain `"`. Combined with `ExecWait`, which goes through CreateProcess with no shell, a crafted file name cannot inject arguments. `flagValue` and the anchored regexes `^[0-9a-f]{32}$` and `-([0-9a-f]{32})(?: ?\(\d+\))?\.exe$` are safe, with no backtracking risk.
- **Registry:** the token is kept in the HKLM pair-store value, which local users can typically read. Until it is claimed (seconds, or up to 10 min if the cloud is down), a local user could race the claim and obtain a firm device key. It is also kept when the bridge stops ("for next start"). Consider a restrictive ACL, or deleting it once it is older than 10 min.
- **Social engineering:** a genuine signed setup, renamed with an attacker's fresh token, links the victim's books to the attacker's firm without any prompt. The 10-min life and single use limit this. Show "Connected to <firm>" in the tray, not only in the log.
- **TLS:** the claim goes to hard-coded `*.supabase.co` hosts with system CA checks, with no pinning (same as the existing cloud calls). The returned `url` and `key` are validated by `setCloudLink`'s regexes. Go resends a POST body on a 307/308 redirect, so consider `CheckRedirect` to refuse redirects.
- **Secrets in logs:** neither the token nor the key reaches a log or crash report (`crashReport` gets only the panic value).
- **WhatsApp item** (`tray_text.go`): the number is a constant checked against `^[1-9][0-9]{7,14}$`, the item stays hidden while it is empty, and it opens through ShellExecute with no shell string. No injection. Tray id 30 is unused elsewhere.
- **Owner's rules:** no AI was added, no Tally setting is changed, and no `tally.ini` is touched.

Not done: `go test` (skipped as asked), and the server side (`claim_install`, `fastEntries`). I also did not prove that the FastEntries results match the day path; I only reviewed the code changes around it.

## Fixes after review (commit 7cfd081df, not yet reviewed itself)
- S1 (blocking): `claimLinkedAlready()` refuses the setup's link when `cloudOn()`, `pairOpenConnected()`, any
  `CloudUrl`/`CloudKeyGo`/`CloudKey`, or a pending carried link (`PendingCloudUrl`/`PendingCloudKey`) is set; looked at
  again right before `setCloudLink`. Test `TestR2541ClaimNotOverAnUpgrade` (key not opened yet, old key, address only,
  carried link, linked while the claim was answered).
- Token kept in the registry: now noted as `<token>|<unix time>` and dropped unasked once 10 minutes old, also at a stop.
  No ACL change (the pair store's key is shared with the first-start ask). Test `TestR2541ClaimStaleTokenAndRedirect`.
- Redirects: the claim's client refuses them (`CheckRedirect` → `http.ErrUseLastResponse`), a 3xx is a final answer.
- "Connected to <firm>" in the tray: not done (the tray shows connected/not connected in its tooltip already; the firm
  name would need a new status field); the log names the firm.
- Unused claimed key release: left for later (needs a server kind).

## Re-check of the fixes
Range: 2a3cbb1bab16909b28e752cda24ca81d0235aaf3..7cfd081df86f324150293ff43c0ee63ee91f270f (the original review of
c7480308f and the independent re-check of the fixes in 7cfd081df).

Verdict: SHIP. C1 and S1 are closed, and nothing new is blocking. The owner's rules hold: no new request XML or Tally
request, the 2 s limit, one request in flight, postings first, the typing gate untouched.

Harmless side effects noted:
- Old `ok|` range entries do not match the new key (with the Tally version), so each company's range check runs once
  more (safe).
- A computer with leftover cloud settings never uses the one-time link and falls back to the 6-digit code (safe).

Not checked by the re-check: the server side of the claim (reviewed separately with migration 269 and tally-ingest,
now live).

## Merge of staging-next
Merge of staging-next (374f554e2) checked by the build session: no changes under bridge-go; the server and app changes
it brings were reviewed separately (as above): W1 (migration 269, tally-ingest, tallyname.js) reviewed independently,
HOLD then fixed and re-checked to SHIP, live on staging since 22-Dec-2026; W3 (the app's Tally page) reviewed
independently, SHIP at 43341c0b8; its small follow-up review fixes in 374f554e2 were not separately re-reviewed.

Range: 2a3cbb1bab16909b28e752cda24ca81d0235aaf3..008d246d2d42b2be055d3dd683c5d5741b57f623
