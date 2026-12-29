VERDICT: PASS

Review of d24ecb036 (next-fix-tally-mine-1229) against 458c127ad. Nothing blocks. Postings, reads, Open and Link are not touched: `tallyServe`, `postTargetFor`, `linkStatus.js` and `connectSteps.js` are not in the diff, and the change only alters the `{icon, word, line, cause}` that the sign and popover display. Green comes from `localOpen(company, mineState())`, the same own-bridge names `FCOwn.has` already used. `mineState` still drops the member-linked (`how: "linked"`) bridge. The sign's words carry no computer name or Windows login (the page test checks this).

Tests run here:
- `node tests/run_tally_mine.mjs`: all passed on d24ecb036. With the parent's `ownBridge.js`: 6 failures. Check 6, the stale saved bridge, passes on both; it guards against a regression and does not prove this fix.
- `run_tally_mine_page.py` (React test build): all passed on d24ecb036. With the parent's `app/src`: 4 failures. These include the reported bug, red "Needs you — Tally is not answering." while the own beat says Tally is open.
- `run_tally_own_status.py` (updated expectations): all passed.

Findings

1. medium (existing behaviour, now also on client signs): `app/src/lib/ownBridge.js:574`, `app/src/parts/TallyIcon.jsx:56`.
   `forCo` turns a client green on name-match alone. Two consequences:
   (a) It skips the link-record device check in `linkStatus.js:53`. Before, that check made the client grey (`far: true`) when the record was not on this person's bridge.
   (b) It accepts `own.how === "unsure"`: `localPick` takes the only bridge answering here when it says `sameSession: "unknown"`, which the bridge-go tests describe as session 0 or a service account, "nobody's". On the shared server that bridge may not be this login's. The firm-page `icon()` was already green in this case; the client sign is now too.
   Fix: in `forCo`, return amber rather than green when `o.unsure`: `if (o.state === "ok" && localOpen(company, o) === "yes") return o.unsure ? {icon:"waiting", ...} : {icon:"linked", ...}`. Add a node test case with one bridge on `sameSession: "unknown"`.

2. low: `app/src/lib/ownBridge.js:565`. When Tally is running but unusable (`o.why` = "Tally is open but FinCom can’t use it: …"), the sign's word is "Tally not open" and its line says the opposite.
   Fix: `word: !o.why || o.why === NOT_OPEN ? "Tally not open" : "Needs you"`.

3. low: `app/src/parts/TallyIcon.jsx:56`. The client branch has no `Bridge.leaveOff()` guard. The firm pages have one (line 81). With no step (`cs` null), the browser's permission refused and the own Tally red, the sign is red. `TallyPop` `Actions` shows `LeaveAct` (Allow) only for icon `none` or `waiting`, so the Allow action disappears. In practice the step-1 `blocked`/`ask` exception covers most cases.
   Fix: also set `mine = null` when `!cs && m0.icon === "needs" && Bridge.leaveOff && Bridge.leaveOff()`.

4. low (test quality): `tests/run_tally_mine_page.py:71`. "its popover offers Check again" matches any `.tally-pop button`, and nothing checks for duplicates.
   Fix: assert exactly one `[data-tally-pop-act=check]` and zero `[data-tally-pop-recheck]` in the popover, on both the firm page and the client page. I read the code: there is no duplicate today. The steps row hides its recheck for `cause === "own"` and for `!co && icon needs`.

5. nit: `app/src/lib/ownBridge.js:565`. `o.why` (whyOf: the bridge's per-port reason or error text) now reaches the sign's tooltip and aria-label. The header rule says "never a port". If a bridge error names 127.0.0.1:NNNN, it shows up there.
   Fix: strip `/\b(?:127\.0\.0\.1|localhost)?:?\d{4,5}\b/` from the line, or show only `NOT_OPEN` or a fixed "Tally is open but FinCom can’t use it." on the sign.

6. nit (outside this diff, for awareness): `src/js/49-tally-cloud.js:901`. `postTargetFor` still prefers the member-linked bridge (`tally_member_bridges`) whenever it has the company open. The handover in `liveFor` only covers the same login on the same computer. So the sign can be green from the person's own Tally while a posting goes through a saved link to another login's bridge that also has the company open. Display and posting can disagree. Not introduced here; worth a separate check.
