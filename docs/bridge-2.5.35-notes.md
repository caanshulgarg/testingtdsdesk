# FinCom Bridge 2.5.35

The beat's data folder is Tally's real data folder, so FinCom can confirm a bridge reads the linked data place.

## What happened

Migration 248 (live on staging) hands a posting whose voucher types Tally numbers by hand (its entries carry "needs"
2.5.31 or newer) only to a bridge new enough that reads the linked company's data place (tally_post_place). The only
bridges at 2.5.31 or newer on staging (2.5.34 and 2.5.33) report their data folder as "Data:": the Data line of tally.ini
as it is written. "Data:" is TallyPrime's word for the Data folder beside this TallyPrime (migration 127), not a path, so
127's tally_folder_norm takes it as no folder, tally_post_place says 'unconfirmed' and such postings would wait.

## What changes (datafolder2535.go, ports.go myTallyFor)

1. The tally.ini read is the one the bridge already locates for this login's Tally (ownIniOf: the file next to tally.exe,
   or this login's VirtualStore copy when Windows redirects that program's files). Before, the beat read only the file
   next to tally.exe.
2. Its Data value becomes an absolute Windows path, its letters as written (the cloud and the page compare folders
   normalised: tally_folder_norm, LinkRec.folderKey; a link made earlier with the real folder matches):
   - an absolute path (C:\..., \\server\share\..., a mapped drive Z:\...): that path, cleaned (one \ between names, no
     trailing \, "." and ".." worked out). A mapped drive stays a drive, never turned into its share. \\?\C:\... and
     \\?\UNC\server\share\... are those paths.
   - "Data:" or a relative path (Data, .\Data, ..\TallyData): taken from the folder of the tally.exe that is running
     (a \\?\ path unwrapped to its plain C:\ or \\server\share form), and only when the same tally.ini's Load line
     names company numbers and every one of them is a folder there. A digits-only folder alone is no proof (a leftover
     copy could be there), and FinCom is not certain of the name of Tally's company data file, so with no Load line
     nothing is worked out.
   - Never worked out from "Data:" or a relative path: when the ini read is this login's VirtualStore copy, when
     tally.exe is under Program Files and Windows may redirect its files (a 32-bit or not-known program), or when
     Tally's start time is not known.
   - tally.ini changed after this Tally started: Tally works from what it read at its start, so the beat says "Data:",
     an absolute path included.
   - anything else (blank, %VARIABLE%, "D:" with no path, "\Data" from the root of no named drive, \\.\..., an
     absolute path that climbs past its root as E:\..\Data): not worked out.
3. Not worked out: the value as tally.ini writes it ("Data:" stays "Data:", unconfirmed, which is safe), or "" when that
   text would read as a real folder to the cloud ("\Data", \\.\..., E:\..\Data). Never a guess.
4. Worked out at every beat, no cache of its own: a switched or reinstalled Tally reports its own folder at the next
   beat (before, the folder was kept up to 5 minutes by port). Windows' program and port lists are the platform's own
   cached ones; the install folder is looked at only for "Data:" or a relative path, one look per Load company.

## What the owner sees

On the Tally page, the bridge's line shows its Tally's data folder (for example C:\Program Files\TallyPrime\Data) in place
of "Data:". A posting that needs 2.5.31+ goes to this bridge when the folder is the linked one (tally_post_place 'ok').
What happens to existing links, once. A link that knows no place yet (migration 127 made every link whose place came
from "Data:" forget it) takes the first real folder a 2.5.35 bridge reports for that company as its place. From then on,
migration 142's pick-up hands a posting that needs 2.5.31+ only to a bridge that reads that place (tally_post_place 'ok'):
the same folder on the same computer, or the same \\server\share folder from any computer. If the first folder
reported is not the books the owner means, the two-places card on the Tally page (shown once two real folders have sent
entries) lets the owner choose the other place (tally_link_place_choose). A link that already knows a real folder
matches only when it is the same folder.

## Rules kept

No request added, no request kind new: nothing is asked of Tally for this; the table and its hash as 2.5.34's. tally.ini
is only read (never written; another user's or a shared tally.ini never), the user's own Tally only. Each request stopped
at 2 s, one request in flight, postings first, the typing gate kept. No AI. No server change: tally-ingest keeps
dataFolder as sent (cut to 260). No customer setting of Tally changed. Tests: datafolder2535_test.go (absolute, relative,
"Data:", missing, UNC, a mapped drive, \\?\ values and exe paths, %VARIABLE%, "\Data", the Load line, VirtualStore,
Program Files with a possible redirect, the ini changed after Tally started, a switched Tally at the next beat, and the
beat end to end from made-up folders), r2535version_test.go.
No Windows build made from the branch while it was reviewed; built afterwards, 18-Dec-2026, with bridge-go/build.sh from
9f9eb69c7 (staging download; the update list not signed, as before).
