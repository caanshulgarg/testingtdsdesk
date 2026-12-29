# FinCom bridge 2.5.46: security review (record)

Range: 1fa01c065..fbd9f98d8 (1fa01c065 is 2.5.42's build commit on staging-next; fbd9f98d8 is 2.5.46's version commit).

Bridge code in the range comes from three independently reviewed branches and one small earlier fix:

- next-fix-conn-guarantee-1229 (merge a4a8e538f): docs/reviews/conn-guarantee-1229-review.md, HOLD on f5c8fa98e,
  fixes 02fd047b2, re-check SHIP; 6e183762e (postTargetFor, page only) after that, in the same merge's review.
- next-fix-wincibridge-1229 (merge 7535013a6, to 3a9425ea1): independent review on branch
  next-fix-wincibridge-1229-review, its fixes in 156bf1b4f; verified by the Windows CI install test.
- next-bridge-late-recheck-1229 (merge 038292f60, to 35e81704b): the record below.
- next-fix-tally-1228 (merge 0c4540918): bank parts capped at 50 (postpace.go, 10 lines), checked by its test
  bank50cap1228_test.go and the full test run only, not independently reviewed.
- fbd9f98d8: the version string, version tests, allow-list decision and dated lines, notes, test sheet, fixtures; checked
  by release-check.sh only (mechanical, as every earlier release's version commit).

## next-bridge-late-recheck-1229 (from 458c127ad to 35e81704b; drafted there as 2.5.45)

One independent reviewer (a separate cloud session), covering correctness and safety together (double posting, a
silent entry, a Tally hang or a request outside the 2 s stop / not as pinned, false "already in Tally" matches). Its
own text is on branch next-bridge-late-recheck-1229-review, REVIEW.md.

- Independent review of 07a196a34: HOLD. B1: a date Tally never answers in 2 s kept the posting waiting and asking
  forever. B2: a wrong Windows clock could make an older posting look fresh (posted without the look). Non-blockers:
  the 30-minute cache per date, every pending date looked at first, the party filter's limit, and others.
- Fixes in 4bac5e929 and bacd2ffce: a date held for a person after 5 failed looks and never asked again in the run;
  FinCom's age of the posting (ageSec) put on this computer's clock; the look right before each part for that part's
  dates, afresh, and a part sent only when every entry of it was in that look; the party filter's limit noted.
- Targeted re-check of the fixes (07a196a34 to bacd2ffce): SHIP (four non-blockers: lateKey without GUID or MasterID; a part that grows
  between the look and the send is looked at again; the party-by-party look has no cap on parties; a clock moved back
  after the take).
- After the re-check, checked by the build session only (not independently reviewed): 35e81704b
  (after bacd2ffce): the "another FinCom id is never this one" rule applies only to an entry with no bill number (the full run's
  TestR2524DupCheckParty: the same bill under two FinCom ids is the same entry, as 2.1.4); and f66d3d296 with 6ffc72669, the version
  (numbered 2.5.45 there; this release's version commit is the one named above).

No request to Tally added or changed (docs/tally-allowlist.md: the table and its hash as 2.5.42's; TDSDeskDupCheck as
built, asked again by an older posting under the 2 s stop).
