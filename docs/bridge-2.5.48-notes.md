# FinCom Bridge 2.5.48: Tally faster and steadier

## What is new

- **Faster reading from Tally.** When nothing has changed in a company's masters since the last full read, the ledger
  and group lists are not read again. When no entry was saved, changed or deleted since the last read, "Update now"
  does not read the recent days again. A full read still happens at least once a week.
- **A steady connected sign.** The tray icon no longer flickers between red and green while Tally is busy with a
  request. It turns red only when Tally is really gone (two failed checks 5 seconds apart, or Tally closed).
- **Instant reconnect after a Tally restart.** When Tally is closed and opened again, the bridge connects at once; an
  old "not answering" mark is cleared.
- **No false red after sleep.** A request cut off because the computer slept is not taken as "Tally not answering".
- **Clearer waits.** A posting that waits now says what it waits for and since when: "Waiting for Tally to finish …
  since hh:mm; this posting follows by itself".
- **Tally not responding.** When Tally stops answering, the tray and Status window say "Tally not responding — check
  the Tally window for an open message box".
- **Full ledgers and masters when Tally connects to a company.** Opening a company in Tally (or a Tally start with it)
  reads that company's ledgers and masters in full once, so new and changed ledgers show in FinCom without waiting.
  At most once an hour per company, and never while a posting is going.
- **Safety limit on Tally's reply.** One reply from Tally is read up to 256 MB; anything larger is refused with a clear
  message instead of slowing the computer.

## What does not change

- No new request to Tally and no request changed; no Tally setting touched. Posting, duplicate checks and the update
  list's signature work as in 2.5.47.
- 2.5.47's program and setup stay downloadable beside 2.5.48.
