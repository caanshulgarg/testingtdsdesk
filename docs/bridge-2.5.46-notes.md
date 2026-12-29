# FinCom Bridge 2.5.46 (one combined release after 2.5.42)

Three reviewed changes, merged in staging-next, released together:
next-fix-conn-guarantee-1229 (the Tally connection guarantee), next-bridge-late-recheck-1229 (an older posting looks in
Tally first) and next-fix-wincibridge-1229 (the Windows service start). No request to Tally added and no request's XML
changed; tally.ini is never written. Version numbers 2.5.43, 2.5.44 and 2.5.45 were drafted on other branch commits and
never built (2.5.43 is next-bridge-open-tally-1229's, unmerged); the code's "2.5.43" comments (quickask2543.go,
owntally253.go, jobs.go, tray_text.go) name the connection guarantee, shipped here as 2.5.46.

## The Tally connection guarantee (next-fix-conn-guarantee-1229)

The owner's four requirements (29-Dec-2026): connect instantly, stay connected until closed, reconnect by itself after
the internet comes back, never stop posting. Checklist and tests: docs/TALLY-ACCEPTANCE.md.

- A Tally that has just started (quickask2543.go): it often answers the company list before its company is loaded.
  The same light list (TDSDeskCompanies) is asked again at 3, 6, 10, 15 and 20 s while this login's Tally names no
  company, and the beat goes at once when it does (before: the next 30 s turn). At most five extra light requests per
  Tally start, 2 s each at most, one in flight, giving way to a posting and to typing in Tally.
- The tray's posting line while a posting is sent: "Keep Tally and <company> open until it finishes - Sending 12 of
  100 to Tally" (127 characters at most; the keep-open words first).
- FinCom's cloud (tally-ingest, beatwrite.js beatSaid): a change in the open companies is broadcast at once, so the
  page turns green/red for that person without waiting.
- The page (not the bridge): a person's posting goes to their own live Tally before another login's (postTargetFor);
  the posting notice says what is left and to keep Tally open; no false red on a shown tab.
- Review: docs/reviews/conn-guarantee-1229-review.md (HOLD on f5c8fa98e, fixes 02fd047b2, re-check SHIP).

## The Windows service start (next-fix-wincibridge-1229)

- Since 2.5.16 a fresh install as a service could wait "until that user signs in" though the owner was signed in: at
  the service's first start no settings were loaded, so the owner fell back to SYSTEM. The owner now comes from the
  install's record (HKLM, with the SID); the token's SID is still checked. The event-log line says why it waits.
- A Windows port table read in the same clock step as a new listener is no longer reused (snapcache254): /ping could
  refuse its own user.
- Windows CI (bridge-windows.yml) installs the real setup and keeps the service's logs; reviewed (branch
  next-fix-wincibridge-1229-review).

## The late look (next-bridge-late-recheck-1229)

Since migration 302 a posting goes whenever a bridge has the linked company open, however many days later. The bridge
did not read Tally before posting (round 15: only its own record, posted-ids.json), so an entry typed into Tally by
hand while its posting waited would have gone in twice. The owner's rules of 29-Dec-2026: never post twice, "make every
post to tally done", no entry silent. Standing approval of 19-Dec-2026: "Approve migration and bridge also..dont ask it
for approval".

### An older posting looks in Tally before each part (latecheck.go)

- Older: queued more than 30 minutes ago. FinCom's queue now sends the posting's age (posts_take `ageSec`, on the
  cloud's clock), put on this computer's clock at the take, so a wrong Windows clock never makes an older posting look
  fresh; a posting of FinCom's queue without an age counts as older; one that waited on this computer counts by when it
  was taken. A fresh posting asks Tally nothing (round 15 unchanged).
- The look: TDSDeskDupCheck as built (2.1.4's duplicate check; on the allow-list and pinned, no request added or
  changed), right before each part for that part's dates, one request a date; a date Tally does not answer whole in
  2 s is asked party by party (the same request with its party filter). Under the 2 s stop, in the posting's own turn,
  one request in flight; allowed with ReadDays off for exactly that look.
- The match (2.1.4's): FinCom's id in the narration, or the same party, date, amount (to the paisa) and bill number.
  An Optional voucher (unless the entry is itself Optional) or a cancelled one is not in the books. One entry in Tally
  answers for one entry to send only. An entry with no bill number (a bank line) is never one in Tally carrying
  another FinCom id.
- Found: not sent, its result "Already in Tally (voucher no. X, dd-mm-yyyy)" with Tally's GUID, as the app and FinCom's
  cloud already read it. The rest of the part goes.
- Tally not answering the look: nothing is sent; the posting waits ("Waiting: this posting is older than 30 minutes, so
  FinCom first looks in Tally ...") and asks again (15, 15, 30, 45 s). After 5 failed looks of one date its entries are
  held for a person with words (look in Tally; "It is in Tally: mark posted (Tally id)" or "Not in Tally – post again")
  and that date is not asked again in the run; the other dates go.

Known limits: the party filter (only after a date did not answer whole) does not return an entry keyed in with the
party only among its ledger lines; a bank line with no bill number matches a hand-typed entry of the same party, date
and amount (reported with its voucher number, never silent). Fresh postings (under 30 minutes) are not looked at.

Review records of the whole release: docs/reviews/bridge-2.5.46-code-review.md and -security-review.md.

## Also in this build

- next-fix-tally-1228 (merged after 2.5.42 was built): a bank statement's parts are never over 50 lines with pacing on
  (postpace.go; test bank50cap1228_test.go; test sheet line 8).
