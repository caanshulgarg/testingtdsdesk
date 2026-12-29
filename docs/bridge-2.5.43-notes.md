# FinCom Bridge 2.5.43 (next-bridge-open-tally-1229): Open Tally (FinCom)

The owner's approval of 29-Dec-2026 ("Ok" to: "Should FinCom Bridge change only the port line in the shared Tally
settings file, and open Tally for each person through a 'Tally (FinCom)' shortcut?"). A scoped exception to "never
change a customer's Tally settings": only the ServerPort line(s) of a tally.ini every login shares, and a shortcut on
each person's own desktop. No request to Tally added or changed; nothing is sent to Tally by any of it.

## Why

On NWS144 every Windows login runs FinCom Bridge and TallyPrime from one program folder with one tally.ini. Tally reads
its port from tally.ini when it starts, so whoever saved last decides everyone's port: the next login that starts Tally
finds that port taken, its Tally takes no connection, and FinCom shows red. TallyPrime documents no per-user tally.ini
and no switch for another one.

## What staff do and see

- When the bridge sees its own login's Tally lose its port this way, the tray says "Tally not connected: Close Tally and
  open it again with 'Tally (FinCom)' — it will connect on its own.", FinCom's Tally page (step 3) says the same, with no
  port to type, and a shortcut "Tally (FinCom)" appears on that person's desktop (with Tally's icon).
- The tray menu has "Open Tally (FinCom)" on a computer several logins share, and "Remove the Tally (FinCom) shortcut
  from the desktop" while it is there (it is then not put back by itself).

## What Open Tally (FinCom) does (opentally1229.go)

1. Takes one lock every login of the computer shares (the named mutex Global\FinComTallyLaunch), waiting at most
   2 minutes, so two logins never start Tally at the same moment.
2. Picks this login's port: the port its own bridge saved (the last one its Tally answered on) when free, else
   FinCom's per-login port (the one the Tally page shows). Never a port any program listens on, FinCom Bridge's own
   9100-9199, or a port another login's bridge saved or uses (their /ping, which now also says savedTallyPort).
3. Sets ONLY the ServerPort line(s) of tally.ini's [Tally] section to it (one is added at the section's end when there
   is none). Every other byte, the line endings and the encoding are kept; tally.ini.fincom-bak (the file as it was
   before FinCom's first change, never overwritten) is written first; the new file is swapped in (ReplaceFileW keeps the
   old file's permissions; written in place when it cannot be swapped), read back, and put back on a mismatch.
4. Starts tally.exe normally (its own folder as the working folder) and watches Windows' listener table once a second,
   at most 90 s, until that Tally listens on the port; then lets the lock go.

Never: a running Tally closed or restarted (this login's Tally already open: nothing is started), Data= or any other
line changed. tally.ini not writable, or the lock not taken: Tally is started all the same and the words say why. On a
computer one person uses, Open Tally (FinCom) just starts Tally.

## How to undo

- The port: tally.ini's ServerPort line is the only thing changed (each change is logged with the port before and
  after, "Open Tally (FinCom): ... ServerPort 9000 -> 9029"). To undo, set that line back to the old number in
  Notepad, or copy tally.ini.fincom-bak (the file as it was before FinCom's first change, kept when the folder lets
  the login make it) over tally.ini. The bridge itself never restores it.
- The shortcut: the tray's "Remove the Tally (FinCom) shortcut from the desktop" (or delete it); it is not put back by
  itself.

## The independent review (HOLD, fixed)

H1 the program is never taken from another login's running Tally (only this login's own, the Program Files TallyPrime
folders, or this login's own shortcut); M1 a tally.ini that cannot be shown to be as it was is never started on (put
back from memory, read back; else "TallyPrime was not opened"); M2 nothing is started when the lock is not had, and the
lock is let go once Tally listens or after 20 s (Tally reads tally.ini when it starts); M3 the Windows test build; Lows:
a port line with more on it refused, lines before [Tally] untouched, an empty file refused, at most 4 ports from one
peer, PowerShell by its full path, the shortcut not put back after the person removed it, leftovers of a half-done swap
removed, Windows not listing programs: nothing started, the backup best-effort (the file is put back from memory).
Known: whoever swaps tally.ini in becomes its owner (ReplaceFileW keeps the permissions, not the owner); another
login can hold or pre-create the lock (then "try again in a minute"); the bridge's other tally.ini writes do not take
the lock, but on a computer several logins share they write nothing (2.5.4, 2.5.16).

## Not done

- The person's existing Tally desktop shortcut is not re-pointed (optional in the ask): the new shortcut sits beside it.
- A Tally started from the old shortcut still takes whatever port tally.ini names (the last login's).
