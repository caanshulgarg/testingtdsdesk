# FinCom Bridge 2.5.47 (30-Dec-2026): the old bridges update themselves again

Owner's approval of 30-Dec-2026: "fix bridge self update".

## Why the old bridges never updated

- The bridge takes an update only when `latest.json` comes with FinCom's signature (`latest.json.sig`, RSA SHA-256,
  the Connector's key, `bridge-go/update.go` checkForUpdate). The key and the check have not changed since 2.0.0.
- 2.5.16 was the last release whose list was signed. 2.5.17 to 2.5.46 were all published with the list unsigned (the
  build sessions had no signing passphrase), so every bridge said "The list of updates has no signature, so nothing was
  changed." (staging tally_devices, 30-Dec-2026: all 17 bridges of NWS144 and DESKTOP-P3JAE2G, 2.5.18 to 2.5.46).
- The cloud's update gate (migration 139, `tally_bridge_update_target`) still named 2.5.16, so even a signed list would
  have been answered "up to date" / not allowed for every bridge at 2.5.16 or later.
- Nothing caught it: `listsigned_test.go` skipped when the signature was missing, and publish-preview.sh only printed a
  line.

## What 2.5.47 changes

- The program is 2.5.46 with a new version number: no request XML, no Tally setting, no update logic changed.
- `listsigned_test.go` fails (never skips) when the shipped list has no signature; `r2547version_test.go` walks the whole
  self-update (signed newer taken, same/older ignored, bad or no signature refused before any download, wrong SHA-256
  never used, a failed put in place keeps the running bridge, no start again while a request is at Tally) and checks
  the shipped list names 2.5.47 with the SHA-256 of the files beside it.
- `app/publish-preview.sh`: with FINCOM_SHIP_BRIDGE=1 an unsigned list stops the publish (FINCOM_BRIDGE_UNSIGNED_OK=1 to
  ship it unsigned on purpose).
- 2.5.46's program and setup stay in assets-test/bridge-go, so both stay downloadable.

## Release steps (in this order)

1. Sign: `FINCOM_SIGNING_PASS_FILE=<file holding the vault's connector_signing_passphrase> python3 tools/bridge_list_sign.py sign assets-test/bridge-go`, commit `assets-test/bridge-go/latest.json.sig`.
2. Gate: `update tally_bridge_update_target set version = '2.5.47', set_at = now(), why = 'bridge 2.5.47: signed list' where id = 1;` (staging).
3. Merge, build and publish with FINCOM_SHIP_BRIDGE=1 (publish-preview.sh verifies the signature with the bridge's key).

## Which old bridges update by themselves

Every bridge from 2.5.6 on (checked against git: update.go from 2.5.6's build to now) checks the same key and reads the same list shape (`{"bridge": {version, url, sha256}}`),
asks the cloud's release first, and starts again only when nothing is going to Tally. So 2.5.6 to 2.5.46
all update themselves once the signed list and the gate are live: no manual install. Each bridge looks 2 minutes after
it starts and then every 6 hours; the gate lets one bridge per computer through each 10 minutes, only while that bridge
is idle with Tally, so a server with 16 logins may take a day or two for all of them (a bridge restarted by its login,
or the tray's "Check for updates" at its time, goes sooner). Bridges before 2.5.15 keep a narrower recovery when both
the rename and the rename back fail (2.5.15 L6); that does not stop them updating.

Not checked: Go bridges before 2.5.6 (none seen on staging on 30-Dec-2026); the PowerShell bridge 1.x does not use
this list and needs the setup.
