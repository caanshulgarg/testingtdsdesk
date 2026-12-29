# Review of 29c4dc218 (next-fix-stale-bridge-1229), diff against 879d21cc1 (origin/staging-next)

Read: migration-301 against migration-185's `tally_post_enqueue_to` and 288's wrapper; 54 (`tally_post_own_bridge`,
`tally_bridge_has_open`, `tally_bridge_is_own`, `tally_bridge_changes_only_on`), 142 (`tally_post_pickable_ok`, `tally_post_mine_ok`),
185 (`tally_post_unrouted_can/_ok`, `tally_post_take_for`); postStuck.js, notThrough.js, NotThrough.jsx (`ntAgain`, `pcOf`),
StuckPostAsk.jsx, `sendAgainQueued`.

Ran: `tests/run_migration301.py` on local PostgreSQL 16: **PASS, 0 failed**. `tests/post_stuck_test.mjs` 37/37,
`tests/not_through_test.mjs` 45/45. Not run: `tests/run_not_through_tabs.py` (browser).

Checked and clean:
- Body diff vs 185 is only the `hd` freshness test, the `pick` drop and the new `elsif lk` fallback after `unrouted`. Who may post
  (my_firm, can_write, link company), the named-bridge path, and the core are untouched.
- md5 guard: `7094a7cc…` equals the md5 of migration-185's `$function$` body; `6ff445f6…` equals 301's body; the file md5
  `f72ef07d…` matches MIGRATION-ORDER.md. Wrapper existence is also checked. One transaction, lock_timeout 3 s.
- Security: both functions SECURITY DEFINER with `search_path = public, pg_temp`; `__inner` revoked from public/anon/authenticated
  exactly as 288 does (288's wrapper is SECURITY DEFINER, so posting keeps working); `tally_bridge_heard` service_role only, so its
  lack of a firm check is unreachable from clients.
- Double posting: 301 only decides routing at insert; no existing row is changed and no take rule changes. `pickable_ok`
  (needs `taken_by/taken_at null, attempts 0` and the target not serving) and `unrouted_ok` (`for update skip locked` in take_for)
  are as before. Send again is `sendAgainQueued`: register re-read, `tally_post_cancel` first (refuses a taken posting), then one send.
- Data location: not loosened. More postings now go `unrouted`, whose take (`unrouted_ok`) needs the GUID in the beat **and**
  the link's data_loc, which is stricter than `mine_ok`.
- No new Tally XML, no settings change, no polling, nothing about request timing.

Legacy (non-"go-") bridges: **unchanged**. `tally_post_own_bridge` returns `bridge: null` for a 1.15.0 bridge, and the drop at
migration-301:72 is gated on `pick ->> 'bridge' is not null`, so a legacy pick is kept exactly as before (still not freshness-checked).
`lk` needs `tally_bridge_device(f, own.bridge_id)`, which only binds "go-" ids, so the new branch order only affects a "go-" linked bridge.

## Findings

### HOLD 1: "cannot_take" fires for the posting's own live bridge while it is busy, and the page text is false
`app/src/lib/postStuck.js:85-112` (and `notThrough.js:63`, which moves it to Stuck).
`liveWith` counts **any** live bridge with the company open, including the posting's own target bridge. A bridge works through its
postings one at a time (`take_for` in created_at order, one Tally request in flight). So a second or third 100-line posting can wait
more than 15 min behind the first one. Reproduced: a job pinned to `go-aaaaaa01`, created 20 min ago, with that bridge heard 30 s ago
and the company open, gives `why: cannot_take`, `main: stuck`. The page then says "FinCom cannot confirm the company open there is
the one linked to this client … so nothing is sent there … link the company again", but `mine_ok` will hand it over in a few minutes.
That is false, and the advice is harmful: Send again cancels the posting and re-queues it **at the back**, and "link the company
again" is needless re-linking. No double post (the cancel is guarded), but the rule "page text is never false" is broken.
Fix: do not say cannot_take when the posting's own bridge is serving it (`b && b.online && b.open` includes the company: queue
order, not inability). Better still, also skip it while any posting of the firm is `taken`/`running` (CloudJobs). Add a test for
"own bridge live with the company open, queued 20 min → still a wait".

### FIX 2: the cannot_take cause is stated as fact but can be other things
`postStuck.js:85-90, 108-112`. `liveWith` does not tell apart a bridge set to Changes only (`tally_bridge_prefs`), one that only reads
(not `may_post`), or a 1.15.0 legacy bridge (non-"go-" id: never takes another's or an unrouted posting). The text names
only the GUID / data folder. Fix: count only `^go-[0-9a-f]{6,32}$` ids in `liveWith`, and word the cause as possible ("most often …")
or add "or it is set to Changes only".

### FIX 3: "gone" says "nothing will post … by itself", which is not true if that bridge comes back
`postStuck.js:115-116`. The posting is still pinned to that bridge, and `mine_ok` posts it as soon as the bridge returns with the company
open. Suggest: "…so it waits until FinCom Bridge is back on that computer with <co> open, or press Send again to let another
computer of the firm take it."

### FIX 4: the StuckPostAsk card tells the user to "press Send again", but the card has no such button
`app/src/parts/StuckPostAsk.jsx:48-55` shows `x.line` for every why. The cannot_take/gone lines end with "press Send again", but the
card's buttons appear only for `x.ask` (postings taken at least once). The button exists only under Didn't go through. Either filter
`cannot_take`/`gone` out of the card, or say where the button is ("in Didn't go through").

### FIX 5: a computer label is still shown on the page, against the commit's claim
`app/src/parts/NotThrough.jsx:426-432` (`pcOf`, used in details at :555 "Sent … from Computer K7R") still calls `PcName.label`. The
commit says "no computer labels on pages". Make `pcOf` return "" (or drop the "from …" part), or narrow the claim.

### FIX 6 (behaviour note): a silent "go-" linked bridge now gets an unrouted posting, which has a stricter take rule
`migration-301:85-95`. Before, the posting was pinned to the linked bridge, and when that bridge came back `mine_ok` posted it
(company open only). Now, when `unrouted_can` is true, the posting is unrouted. The same bridge then has to pass `unrouted_ok`: the GUID
in `cos` and `tally_link_loc` equal to the link's data_loc. A poster whose own Tally reports its folder as "Data:" (the staging B case)
would no longer get its own postings once back. This is not a loosening, and the page does show it (cannot_take), but it is a real
change for that case. Write it down in MIGRATION-ORDER, or keep `t/tdev` pointing at the linked bridge when it has proven the data
location before.

### NIT 7: the timestamp cast can throw
`migration-301:34-35`. `'^\d{4}-\d\d-\d\dT\d\d:\d\d'` accepts invalid times (e.g. `T25:61`), and `::timestamptz` then raises, so the
whole post fails with an SQL error. The beat is written by the bridge. The same pattern already exists at line 120 (from 185). Wrap it in a
safe cast, or accept it as is.

### NIT 8: comments say more than the code does
`migration-301:69-70` "a bridge not heard within 10 minutes is never chosen" is not true for a legacy pick (see above). `postStuck.js:92`
keeps a `label` parameter it no longer uses. Say so in the comment, or remove the parameter.

## Verdict
HOLD: the migration on its own is SHIP (correct, guarded, no change to posting rights, data-location rule or take rules, tests green),
but the page change can falsely mark a posting that is only queued as "cannot take", with harmful advice (HOLD 1). That is a one-line fix plus a test.
