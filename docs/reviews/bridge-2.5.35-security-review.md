# Security review: FinCom Bridge 2.5.35 (the beat's data folder)

Range: eedb794f7..5e518e008

Reviewed: 18-Dec-2026, read only, as part of the two independent review rounds of next-bridge-datafolder (see
bridge-2.5.35-code-review.md for the findings and fixes). This note records what the reviewers reported to the
coordinating session.

## What 2.5.35 does

- The beat's dataFolder: Tally's real data folder, worked out from this login's own tally.ini (already read by the
  bridge) and the path of the running tally.exe; "Data:" when not certain.
- BridgeVersion 2.5.35; the notes, the test sheet, the allow-list lines, the release log row; release-check.sh check 4
  reads the current "First table:" line only.

## What holds

- **Nothing written.** tally.ini is read, never written (another user's or a shared tally.ini never); no Tally setting
  of the customer is changed. Reported held in both rounds.
- **No new request to Tally.** No request XML added, none of a new shape; the allow-list table and its hash unchanged.
- **Own Tally only.** Only a Tally program in this login's own session; the ini is the one ownIniOf finds for it (the
  file next to tally.exe, or this login's VirtualStore copy when Windows redirects that program).
- **Filesystem work only in the beat.** One stat per Load company in the folder beside the running tally.exe, and only
  for "Data:" or a relative value; paths are built from the ini's value and the exe's folder, never from the cloud.
- **Nothing made up.** A value that cannot be resolved for certain (no Load line, a missing Load company, VirtualStore,
  a possible redirect, the ini saved after Tally started, either time not known, %VARIABLE%, "\Data", \\.\ paths) is
  sent as "Data:" or as it is written, and the cloud (127's tally_folder_norm) takes it as no folder; "" only where the
  text would read as a folder to the cloud.
- **What the cloud does with it.** tally-ingest keeps dataFolder as sent (cut to 260); no server change. Migration 127
  makes the first real folder a link sees its place; 248's tally_post_place then posts by-hand-numbered entries only to
  a bridge reading that place. The owner can re-choose on the two-places card.
- **No AI.**

## Open

- Round 2 (the targeted check of d033cc112) found one gap (\\?\ before the Program Files look) and asked for the safe
  choice on unknown times; both fixed in 9f9eb69c7. Nothing open.
- The build (unsigned; the update list unsigned, as before) was not part of the reviews.
