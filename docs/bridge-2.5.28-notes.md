# FinCom Bridge 2.5.28 – notes (branch next-fix-bridge-rekey, from 2.5.27)

The version is 2.5.28 (util.go). **No request added or changed**; nothing here asks anything of Tally. The allow-list's
table and its hash are 2.5.27's. The owner's decision of 14-Dec-2026: "Prepare the FinCom Bridge 2.5.28 release". The
same rules as before: no AI in the bridge, a request at most 2 s, one in flight, postings first, the typing gate, only
this user's own Tally, tally.ini never written. Use made-up names and keys only.

## Why

On staging (14-Dec-2026, NWS144, a shared Windows server, one Windows login) the bridge's worker was restarted about
every 30 minutes, and each time it came back as a **new** bridge: a new id, another port and no link to FinCom. FinCom's
page then made it a new computer key each time, so one login ended up with several computer keys, most of them silent.

The cause: the bridge keeps its id, its FinCom key, its link and its port in its settings file. When that file was held
by another program for a moment (or could not be read), the bridge started with the standard settings and **saved them
over the real file**, so its identity was lost for good. And when FinCom gave it a new key it bound the key first and
only then tried to save it, so a key could be bound to a bridge that would forget it at its next start.

## What changes (bridge-go/config.go, bridge-go/cloud.go)

1. **Settings never lost.** The settings file is read with the short retries used for a file another program holds
   for a moment. A file that is there but still cannot be read is **never written over**: the bridge runs on its backup
   (`.bak`), else on the standard settings for this run only, and refuses to save until it can read the file again. The
   log says so in plain words. When the file can be read again (the settings are read again, syncConfig), the bridge
   takes its values and saves its changes as usual again.
2. **A key is taken only when it can be kept.** Before FinCom hears that the bridge took a new computer key, the bridge
   checks that its settings can be saved. If not, the key is refused in plain words ("FinCom Bridge cannot save its
   settings ..., so it would lose this computer key when it next starts. Check that this Windows login may change the
   file, then connect again.") and nothing is bound to it. The final save is checked too: failing, the old key is put
   back and the new one refused.
3. **A moved key is kept.** When FinCom answers that it moved this bridge to the new key, the new key is kept and saved
   even if the hello that follows fails for a moment (FinCom no longer has the bridge on the old key); the answer says
   "Moved to the new computer key; FinCom confirms it at the next heartbeat."
4. **FinCom told plainly when a key is not taken.** The answer to `/cloudlink` is HTTP 409 with `notTaken: true` only
   when nothing is bound to the key: the settings cannot be saved, or FinCom's cloud refused the bridge (401, 403, or
   409 with idRefused). FinCom's page then removes the key it just made. No answer or a busy cloud is a plain error
   without notTaken, so a key that may be in use is never removed.

FinCom's page and cloud (already on staging: src/js/24-tally-bridge.js, src/js/49-tally-cloud.js, tally-ingest own_key)
read `notTaken` and keep one bridge per Windows login on the same computer.

## After installing

Nothing to do. A bridge whose settings were already replaced by an earlier version keeps the id it has now; connect it
once from FinCom's Tally page if it shows as not linked.

## Tests

rekey2528_test.go (an unreadable settings file never written over, its backup used; no file is a first start; a key
refused when the settings cannot be saved; a moved key kept on a failed hello; notTaken only on a refusal; the final
save failing; syncConfig clearing the no-save state), r2528version_test.go. tests/run_bridge_rekey_app.js and
tests/run_bridge_rekey_ingest.py for the page and the cloud. Not built for release, not signed, not published.
