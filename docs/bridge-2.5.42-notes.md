# FinCom Bridge 2.5.42 (next-fvu12)

Protean's FVU 1.2 for the forms of the Income-tax Act, 2025 (Forms 138, 140, 143, 144; tax year 2026-27 on). Standing
approval of 19-Dec-2026: "Approve migration and bridge also..dont ask it for approval". No request to Tally added or
changed, no Tally setting changed: the FVU runs as java in a process of its own, with a time limit, never inside a
Tally request. Details: `docs/tds-forms-2025/GAPS.md` section 5a.

## Two FVUs, each confirmed on its own

- `FvuJar12` (standard: `%USERPROFILE%\TDS-Desk\TDS_STANDALONE_FVU_1.2\TDS_STANDALONE_FVU_1.2.jar`, Protean's zip
  unpacked whole) for tax year 2026-27 on; `FvuJar` (FVU 9.5 or 8.7) for FY up to 2025-26, run as before. Picked by the
  statement's year (BH field 17). Each has its own fingerprint (`FvuJar12Sha256`, `FvuJarSha256`), confirmed in the
  tray's Confirm the FVU...; `e-mudhra.cer` is part of FVU 1.2's fingerprint.

## FVU 1.2 run as Protean ships it

- Its main takes 7 arguments: statement, error file, upload file, `0`, `1.2`, `0`, the .csi or `""`. Short plain file
  names (`140Q1.txt`); a .csi over 20 MB is refused before it is read, and copied under a name FVU 1.2 takes.
- Explicit class path of the jars that are there (`pdfbox-app-1.8.8.jar` is named in its manifest but not shipped and
  never used); run from a copy of the fingerprinted files, in that folder.
- Its online version check: offline it checks the file all the same, and FinCom says so; a newer version on Protean's
  site is said in words; a run held by its "This FVU version is old" message ends at the time limit with what to do.
- It leaves its window thread running after its answer: the run ends when its log says END TIME. On Windows java is in
  a job object that ends it if the bridge ends mid-run.

## A draft leaves nothing to upload

A statement named `_DRAFT` (a form FinCom has not marked validated) is checked and its errors kept, but its .fvu and
Form 27A (PDF, statistics pages, pictures) are removed and no upload file is named.

## Bank lines 50 at a time (next-fix-tally-1228)

The owner's rule "bank posts go 50 at a time": with pacing on (the default) a fast company's bank parts doubled past
50 (up to 500) when `PostBatchBank` was not in the file. A bank part is now never over `PostBatchBank` (50 unless set);
bills are as before. No request to Tally added or changed (the same Import, fewer lines a part at most); no setting of
the customer's changed. Test: `TestBankPartsNeverOver50PacingOn`.
