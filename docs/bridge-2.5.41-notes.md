# FinCom Bridge 2.5.41 (tally-connect-w2)

The owner approved the Tally-connect design (F1 to F10) on 22-Dec-2026 ("Ok build"); standing approval of 19-Dec-2026:
"Approve migration and bridge also..dont ask it for approval". No request to Tally added or changed, no Tally setting
changed, no tally.ini read or written. This bridge needs tally-ingest's new kind `claim_install` (work item W1,
migration 269); with an older tally-ingest the setup's link is refused and the 6-digit code works as before.

## The setup links this computer by itself (F2)

- FinCom's Tally page names the download `FinComBridge-Setup-<version>-<32 hex>.exe`: a one-time token, 10 minutes, one
  use. A browser's " (1)" or "(1)" before `.exe` is fine.
- The setup (installer/FinComBridge.nsi, .onInit) hands its own file name to the install as `--pairtoken="<name>"`, also
  with /S. The install log never shows it (the "Running:" line is written before it is added).
- The install (installCmd, installUserCmd) takes the token from the name (pairtoken.go pairTokenOf) and keeps it in the
  install's own record, beside the first-start ask (HKLM\SOFTWARE\FinCom\Bridge for the service, HKCU for an install just
  for one user), before the bridge starts. A setup without a token removes an earlier one.
- The bridge, in its first two minutes, finds it and asks FinCom's cloud once: `{kind: "claim_install", token, computer,
  user, bridgeId}`, with no computer key. `{ok: true, key, url}`: the token is removed, the computer is linked as with a
  key from FinCom's page (setCloudLink: only FinCom's own cloud address and a `fcd_` key are taken) and FinCom is told
  this computer's companies at once (updateCloudLinks), so the firm's clients link by themselves.
- Not reached, or FinCom busy (no answer, 429, 5xx): asked again after 5 s, doubling to a minute, for 10 minutes.
- `{ok: false, reason: "used" | "expired"}` or any other refusal: the token is removed, the reason logged in plain words.
- Already connected to FinCom in any form (an upgrade): a usable key, a key the service cannot open yet, any cloud
  address or key in the settings, or a carried-over link still waiting: the token is removed and not used; the log says
  so. Looked at again right before the link is made (review S1).
- A token noted over 10 minutes ago is removed unasked (also at a stop); a redirect from FinCom's address is a final
  answer, never followed.
- The token and the key are never written to the bridge's log or the install log.

## The 6-digit code when the computer will not link by itself (F9)

The install's first-start ask (2.4.6, pairopen.go) waits while the token is held; after a refusal, 10 minutes without
FinCom, or a link that could not be made, it is ready as before and the owner's tray opens FinCom with the code. A
computer that did link is connected, so the ask opens no code. "Connect FinCom on this computer..." is unchanged.

## Get help on WhatsApp (F7)

The tray has "Get help on WhatsApp", opening `https://wa.me/<number>` (tray_text.go supportWhatsAppNumber), a fixed
address apart from FinCom's own sites. No support WhatsApp number is in the repository yet: the constant is an empty
placeholder and the item is not shown until it is filled in and the bridge is built again.

## Reading older entries and the daily catch-up faster

The owner, 22-Dec-2026: "Increase more efficiency, more speed and visibility also...". The same requests to Tally, the
same rules (each under the 2 s stop, one in flight, postings first, the typing gate); only when they go and how many
days one range carries:

- Early beat by day (daypull.go pullAfterTurn): the days FinCom listed done, FinCom is asked for the next ones at once,
  at most every 10 s (DayPullNightBeatSec), by day too while FinCom's last list named a day this bridge still has to
  read (not one finished here in the last 2 minutes: review C1), and not while someone types in Tally or a posting
  goes; at night as before. FinCom's list empty (the period read, paused): the beat's own 30 s again. Expected: by day a first read no longer
  waits up to 30 s between FinCom's lists (about 3 days a list): up to ~3x more days an hour on a quiet book, where the
  wait, not Tally, was the limit. FinCom's cloud gets a beat every 10 s from such a computer while it reads.
- Ranges of day lists (range2512.go): a book is shown sparse after 2 single days (3 before) and a range starts at 7 days
  (3 before), still cut so its predicted time stays under 0.8 s and halved after an answer over 0.8 s. The first range
  of a company is still checked against the same days read one by one, but a passed check is now kept in
  sync\range-off.json ("ok|<company>|<Tally version>": checked again after a Tally upgrade) and not repeated after every restart; a later difference still turns ranges off
  for good. Expected: on a sparse book about 7 days a request in place of 3 (fewer requests for the same days), and one
  check per company instead of one per run. The allow-list row's words say so; the request's XML is unchanged.
- Daily catch-up (daycatch.go): starts at the first idle moment (Tally not left alone, nobody typing, no read or posting
  going) without also waiting for FinCom to be unused 2 minutes (DayCatchQuietMin now 0 unless set). A company never read
  in full (or while FinCom still lists older days) may be tried up to DayCatchMaxFirst (12) times a day, still 30
  minutes apart; once read in full, 4 a day as before ("everOk" kept in day-check.json). Expected: a computer where
  FinCom is open all day gets its daily catch-up instead of none; a first read that keeps failing is tried all day.

## Read 30 days at once, switched on from FinCom (FastEntries)

The owner, 22-Dec-2026, answering "switch on the 'read 30 days at once' request?": "Ok". The prototype's two requests,
FinComWindowHeads and FinComVoucherWindow (fastentries.go, as built since 2.5.7; still NOT measured on real Tally), now
also run when FinCom's beat answer says so for this computer:

- Beat answer field `fastEntries` (boolean). `true`: the window read is on; absent, `false` or anything else: off. Read
  on every 200 beat answer (applyFastEntries); the change is logged once. The FastEntries setting by hand still turns it
  on as before. While on, the beat's `periodPull.fast` says so (as before), and FinCom may hand out up to 30 days by day.
- Every rule as built: one request in flight, postings first, idle only, the typing gate, each request under the 2 s
  stop, windows from 7 days growing to 31 while answered fast, halved when slow; a stop at 2 s or Tally's window held
  stops the company's period exactly as the day-by-day path does (the owner's freeze rule).
- New: any window or group not read or not used (an error, a Tally error reply, an inexact answer, a day over
  DayPullHeadsMax, a 2 s stop) turns the window read off for that book for the rest of the day (the bridge's clock);
  its days are read one by one, and the window read is tried again the next day. Before, a window was tried once more.
- Results are the day-by-day path's: fast2541_test.go reads the same fixtures both ways (a 12-day period with empty
  days, an empty window, a window over a day with more entries than DayPullHeadsMax) and compares every entry sent (each
  once, kept identically), each day's count and each day's mark. Logs name counts and times only, never an entry.
- FinCom turning the flag off between a window being planned and its request: the dated guard refuses it and the days
  are read one by one; the choice is not marked off for good (it is when the flag is on and the guard still refuses).

## Left out

- The setup's own page does not show "Linked to <firm>" (F2's second line): the bridge links itself after the setup ends.
- Silent updates of the bridge (need a code-signing certificate).

## Tests

pairtoken2541_test.go: the token from the file name (" (1)", "(12)", .EXE, wrong lengths and case), the install noting
and clearing it, the claim with a stand-in cloud (the request's five fields and no device key; linked; token removed;
the code not offered meanwhile and not after), used and expired (token removed, the code offered), busy twice then
linked, never reached (given up), already connected (no request), nothing to Tally, nothing secret in the log; the
WhatsApp item. readspeed2541_test.go: the early beat by day (at once, not within 10 s, again after 10 s, none while
reading or with an empty list), ranges of 7 days after 2 sparse days with the check kept over a restart and still turned
off by a difference, the daily catch-up at the first idle moment and 12 tries a day only during a first read. The
2.4.5, 2.5.12 and daily catch-up tests follow the new numbers. fast2541_test.go: FinCom's flag (absent, false, "true" or 1: off) and both paths' results
compared; fastentries_test.go's error-reply test now expects one window, then days one by one. r2541version_test.go: the version and the allow-list's
requests as 2.5.40's.
