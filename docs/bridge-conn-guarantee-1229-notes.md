# FinCom Bridge: the connection guarantee (next-fix-conn-guarantee-1229), for the combined release after 2.5.42

The owner's four Tally connection requirements (29-Dec-2026): connect instantly, stay connected until closed, reconnect
by itself after the internet comes back, never stop posting. The checklist and its tests: `docs/TALLY-ACCEPTANCE.md`.
Pre-approved by the owner after one independent review. No request to Tally added and no request's XML changed; no
Tally setting changed (tally.ini is never written).

- **A Tally that has just started** (`quickask2543.go`): it often answers the company list before its company is
  loaded. The same light list (TDSDeskCompanies) is asked again at 3, 6, 10, 15 and 20 s while this login's Tally names
  no company, and the beat goes at once when it does. Before: the next look was the 30 s turn. At most five extra light
  requests per Tally start, each 2 s at most, one in flight, giving way to a posting and to typing in Tally.
- **The tray's posting line**: while a posting is being sent, "Keep Tally and <company> open until it finishes - Sending 12 of 100 to Tally"
  (the tooltip drops the mode words when the line is long; 127 characters at most).
- No version set here: the coordinating session releases this with next-bridge-late-recheck-1229 and
  next-fix-wincibridge-1229 as one bridge (released as 2.5.46; planned 2.5.43). Independent review: docs/reviews/conn-guarantee-1229-review.md
  (HOLD on f5c8fa98e, fixes 02fd047b2, re-check SHIP).
- Not in the bridge: the page prefers the person's own live bridge for a posting (postTargetFor, src/js/49).
