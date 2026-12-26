# FinCom bridge 2.5.42: security review (record)

Range: de5169c37..9b3fb7403 (next-fvu12; de5169c37 is the parent of 3af099aca, the first FVU 1.2 commit).

Recorded by the release session from the coordinating session's account; the reviewers' own text was not handed to
this session, so only the verdicts are recorded here.

- Independent review of 3af099aca: HOLD. Its fixes are in af0390b87 (a _DRAFT run leaves nothing to upload; the .csi
  size checked before it is opened; java in a Windows job object; Bridge 2.5.42), described in that commit.
- Targeted re-check of the fixes, at 7e23e4ba7 (af0390b87 and the merge of staging-next): SHIP.
- 9b3fb7403, after the re-check, asked for by the coordinating session and checked by the release session only (not
  independently reviewed): fvu12Run defers the draft clean-up (fvu12Unupload) as soon as the draft is known, so a
  draft's .fvu and Form 27A are removed on every return, a timeout's too (before, the timeout returned before the
  clean-up). Test TestFvu12DraftTimeoutLeavesNoUpload (a stand-in FVU that writes a .fvu and never logs END TIME, run
  as a draft) fails before the change and passes after; the FVU, version and allow-list tests and
  GOOS=windows go vet ./... pass.

No request to Tally added or changed (docs/tally-allowlist.md: the table and its hash as 2.5.41's).
