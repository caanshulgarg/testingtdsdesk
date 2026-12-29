# FinCom bridge 2.5.45: security review (record)

Range: 458c127ad..6ffc72669 (next-bridge-late-recheck-1229; 458c127ad is staging-next where the branch starts).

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
  2.5.45 (version tests, allow-list decision and dated lines, notes, test sheet, fixtures).

No request to Tally added or changed (docs/tally-allowlist.md: the table and its hash as 2.5.42's; TDSDeskDupCheck as
built, asked again by an older posting under the 2 s stop).
