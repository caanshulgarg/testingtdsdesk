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
   - "Data:" or a relative path (Data, .\Data, ..\TallyData): taken from the folder of the tally.exe that is running, and
     only when that folder is there and holds at least one Tally company folder (a folder named by digits only, as
     10000). Otherwise not worked out.
   - anything else (blank, %VARIABLE%, "D:" with no path, "\Data" from the root of no named drive, \\.\...): not worked
     out.
3. Not worked out: the value as tally.ini writes it ("Data:" stays "Data:", unconfirmed, which is safe), or "" when that
   text would read as a real folder to the cloud ("\Data": which drive is not certain). Never a guess.
4. The look at the install folder happens only for "Data:" or a relative path, at most once in 5 minutes per Tally (the
   beat's cache), and lists that one folder.

## What the owner sees

On the Tally page, the bridge's line shows its Tally's data folder (for example C:\Program Files\TallyPrime\Data) in place
of "Data:". A posting that needs 2.5.31+ goes to this bridge when the folder is the linked one (tally_post_place 'ok').
The first real folder a link sees is taken as the link's place (127, as before); a link that already knows a real folder
matches when it is the same folder.

## Rules kept

No request added, no request kind new: nothing is asked of Tally for this; the table and its hash as 2.5.34's. tally.ini
is only read (never written; another user's or a shared tally.ini never), the user's own Tally only. Each request stopped
at 2 s, one request in flight, postings first, the typing gate kept. No AI. No server change: tally-ingest keeps
dataFolder as sent (cut to 260). No customer setting of Tally changed. Tests: datafolder2535_test.go (absolute, relative,
"Data:", missing, UNC, a mapped drive, \\?\, %VARIABLE%, "\Data", the beat from a made-up tally.ini), r2535version_test.go.
No Windows build made, nothing published.
