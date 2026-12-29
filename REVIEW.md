# Review of 81596529e (migration 302: post always)

**Verdict: HOLD.** The reason is finding 1, and finding 2 needs the owner to decide before anything is run. The race, the grants, the md5 guard and running it twice are all fine. `python3 tests/run_migration302.py` passes on the throwaway PostgreSQL (PASS, 0 failed). I touched no database.

---

1. **HOLD: `migration-302-post-always.sql:87` accepts any bridge whose folder is unknown, not only one that says "Data:"**
   - **What goes wrong:** the new branch runs when `tally_link_loc(...) ->> 'loc' is null`. 127's `tally_link_loc` gives a null location in all of these cases:
     - `dataFolder` is `""`: no tally.ini was found (`bridge-go/datafolder2535.go:60`), or Tally is on another computer through `TallyHost`.
     - `dataFolder` is `%VAR%`, `D:` or `\Data`.
     - The bridge sends no folder at all.

     So a bridge that tells FinCom nothing about where its data is now gets 'ok', as long as its computer name and GUID match. The owner approved the "Data:" case only. A bridge whose Tally reads another computer's data (`TallyHost`) reports *its own* computer name, so the "same computer" check proves nothing about that data.
   - **Fix:** in the new branch, also require that the bridge's raw text is exactly "Data:". The 'folder' key of `tally_link_loc` only holds real folders, so read the raw text straight from the bridge's entry: `lower(btrim(coalesce((select d.info -> 'bridges' -> p_bridge ->> 'dataFolder' from tally_devices d where d.id = p_device), ''))) = 'data:'`. Add tests for `""` and `%APPDATA%\Tally` (both should be refused).

2. **HOLD until the owner confirms: "Data:" from bridge 2.5.35+ also stands for folders the bridge chose not to trust, which can be a separate copy**
   - **Where:** `migration-302-post-always.sql:84-94`, against `bridge-go/datafolder2535.go:66-90`.
   - **What goes wrong:** the bridge deliberately reports "Data:" in three cases besides a plain relative folder:
     - (a) `stale`: tally.ini was saved after Tally started. Even an *absolute* `Data=D:\Copy` is then sent as "Data:" (`resolveDataFolderWith`, line 90).
     - (b) The ini is this login's **VirtualStore** copy, i.e. per-login redirected files.
     - (c) Tally is under Program Files and Windows may redirect its files.

     The bridge's own comment says "'Data:' stays 'Data:': unconfirmed, which is safe". On a shared Windows server, (b) and (c) are exactly how each login ends up with its own data folder. A restored backup keeps the company GUID and name. So login B's copy passes every check in 302 (same firm, same computer, same GUID, one GUID under the name). Entries then land in the copy, the page shows them as posted, and the real books never get them. That is the "wrong company / silent entry" case, and it breaks the stated rule that a bridge with a *different real folder* must still be refused (case (a) is such a bridge).
   - **Fix:** best is a bridge-side reason field, e.g. `dataFolderWhy: relative|stale|virtualStore|redirect|noLoad`, with the cloud accepting only the reasons the owner approves. The staging bridge on NWS144 should be checked to see which reason applies to it. If the owner accepts this risk knowing all of the above, write it down in the migration header and in MIGRATION-ORDER.md, and downgrade this finding to FIX.

3. **FIX: lifting 228 sends every old never-taken posting the moment a bridge polls, with no read-back**
   - **Where:** `migration-302-post-always.sql:171-187`.
   - **What goes wrong:** this is the owner's decision, but the leftover money risk is real. The bridge never asks Tally before importing ("round 15", `bridge-go/post.go:83-87`). Its only duplicate record is `sync\posted-ids.json` under the bridge's own Home (`bridge-go/accepted.go:31`, `keep.go:21`), which is per Windows login and knows nothing about entries keyed by hand. Suppose a posting waited days or weeks and someone keyed the same voucher into Tally by hand meanwhile: it now goes in twice. The first poll after the migration drains the whole backlog of such postings at once, and no person is asked. The cloud's own duplicate guard (184's `tally_post_ids`) only stops the same entry being *queued* twice. It does not cover hand entries.
   - **Fix:**
     - Before running 302, list what will flow at once: `select firm_id, client_id, company, count(*), min(created_at) from tally_post_jobs where status='waiting' and taken_by is null and taken_at is null and first_taken_at is null and coalesce(attempts,0)=0 and confirmed_at is null and created_at < now() - interval '12 hours' group by 1,2,3;`
     - Have the owner clear or confirm that list.
     - Optionally lift the hold only for postings made after the migration (`j.created_at > '<run time>'` in place of `true`), so the existing backlog still goes through `tally_post_confirm_old`.

4. **FIX: routing can pick an unproven "Data:" bridge over a live bridge whose place is proven**
   - **Where:** `migration-302-post-always.sql:131-132`.
   - **What goes wrong:** `tally_post_serving_bridge` now sorts every 'ok' bridge only by the link's device and then the newest beat. If the link's `device_id` is null, or the proven bridge is on another key, a "Data:" bridge that beat more recently wins over the bridge that reads the exact `data_loc`. That is needless exposure to finding 2.
   - **Fix:** add `(tally_link_loc(d.id, k.key, p_company) ->> 'loc') is not distinct from <link data_loc> desc` as the first sort key.

5. **FIX: the "same computer" check compares only the self-reported Windows name**
   - **Where:** `migration-302-post-always.sql:59-60, 89-90`.
   - **What goes wrong:** firms with two offices often name machines alike (`SERVER`, `TALLY`). A "Data:" bridge at the other office, holding a copied company (same GUID), passes. `data_loc` already hashes only the name, so the collision exists today, but 302 drops the folder from the match, which makes it far easier to hit.
   - **Fix:** follow-up on the bridge side. Send Windows' MachineGuid in the beat and compare it as well. Until then, record this in the residual-risk note.

6. **FIX: undo is not runnable as written**
   - **Where:** `migration-302-post-always.sql:26-27`.
   - **What goes wrong:** "the live count_for with the 228 line put back" is not a file. The take/count bodies are changed by text replacement, so turning `true` back into the clause by hand is error-prone. `true` may appear elsewhere in those bodies.
   - **Fix:** before running, save `pg_get_functiondef` of all seven functions from staging, or ship a `rollback-302-*.sql` that holds those seven bodies.

7. **NIT: the test does not check staging's real take_for/count_for hashes**
   - **Where:** `tests/run_migration302.py:82-87`.
   - **What goes wrong:** the test swaps in the stand's own md5s for the three replaced functions. So the pairs `f36f…→35de…`, `0bd6…→16d9…` and `5951…→f570…` were never shown to match each other. If they are wrong, the migration fails safely ("Nothing was changed"), but it would block the deploy.
   - **Fix:** run this read-only check on staging first: `select md5(prosrc), md5(replace(prosrc, 'j.created_at > now() - interval ''12 hours''', 'true')) from pg_proc where oid = to_regprocedure(...)`.

8. **NIT: stale comments left in the live bodies**
   - **Where:** `migration-302-post-always.sql:183`.
   - **What goes wrong:** after the replace, each look reads `(j.confirmed_at is not null or true or …) -- 228: an old posting never handed out waits for a person`. The comment now says the opposite of what the code does.
   - **Fix:** also replace `-- 228: an old posting never handed out waits for a person` with `-- 302: never held for its age`. Update the expected md5s to match.

9. **NIT: dead check, and the computer lookup ignores the book**
   - **Where:** `migration-302-post-always.sql:91` and `:59`.
   - **What goes wrong:**
     - `(select company_name from l) is null` can never be true, because `tally_links.company_name` is `not null`.
     - The `tally_link_places` lookup for the computer does not filter on `book_id`. This is harmless because `data_loc` hashes the computer, but filtering would be clearer.
     - `l.computer` is preferred over the place row's computer. After `tally_link_place_choose` with a place whose computer is null, `l.computer` can be stale (110: `coalesce(p.computer, computer)`).
   - **Fix:** drop the null arm. Add `p.book_id = l.book_id`.

10. **NIT, existing before 302 and not added by it: the own-bridge path never checks the data place**
    - **What goes wrong:** `tally_post_mine_ok` (142) and the first loop of `tally_post_take_for` check the place only for entries that need a newer bridge (248's `needs_ok`). So "a bridge with a different real folder is refused" holds for pick-up, routing and the no-computer queue, but not for a posting routed to the poster's own bridge.
    - **Fix:** worth its own migration. Out of scope here.

## Checked and fine
- **Double-posting by two bridges:** taking is `for update skip locked`, and the update re-checks `status='waiting' and taken_by is null`. The test's two-bridge race takes the posting exactly once. A posting once taken still goes only to the bridge that took it.
- **More than one link row:** cannot happen. `tally_companies` has primary key `(firm_id, company)` with `book_id` unique, and `tally_links` has primary key `(firm_id, book_id)`. So none of the scalar subqueries in `tally_post_place` can raise "more than one row".
- **'ok' for "no link":**
  - In `pickable_ok` and `serving_bridge` it behaves as before (142 already let a posting through when `l.data_loc` was null).
  - In `unrouted_ok` it cannot happen: the `exists` there requires a link with `data_loc` not null on the same `tc` row, so `tally_post_place` finds that same link.
- **NULLs in the new branch:**
  - An empty GUID means refused.
  - No computer on either side means refused (`'' <> ''` fails).
  - A blank GUID in another open company under the same name means refused, which is the safe side.
  - Company names are normalised the same way as `tally_post_beat_cos`.
- **Pick-up, routing, no-computer queue and the edge function's words now agree:** all of them, plus `needs_ok` and index.ts `placeOf`/`booksHere`, now go through `tally_post_place`.
- **Security:** all four new bodies are SECURITY DEFINER with `search_path = public, pg_temp`. `create or replace` keeps the owner and ACL, and grants are re-stated as service_role only (the test checks this). The dynamic `execute` uses only catalog text. Nothing is callable by anon or authenticated.
- **md5 guard and running twice:**
  - All seven functions are guarded before anything changes, and every check that fails raises an error and rolls everything back.
  - The lift runs the replacement only when there are exactly 3 clauses and checks the md5 afterwards.
  - A second run is skipped by the `continue` line.
  - The test runs the file twice.
- **Tally hang:** nothing changes on the bridge or Tally side. On the cloud side, `tally_post_place` is now evaluated for each waiting posting the take loops look at. That costs a little more per poll, not a lock.

## Re-check

**PASS.** I re-checked commit d7e22f29c (branch next-fix-post-always-1229) against 81596529e. `python3 tests/run_migration302.py` passes on the throwaway PostgreSQL (PASS, 0 failed, run twice inside the test). I changed no code and touched no database.

| # | Fixed? | How |
|---|---|---|
| 1 | Yes | The new branch also needs `lower(btrim(info->'bridges'->p_bridge->>'dataFolder')) = 'data:'`. New tests: a blank folder and `%APPDATA%\Tally` are both refused, for pick-up and for routing. |
| 2 | Accepted by owner | Stated plainly in the migration header and in MIGRATION-ORDER.md: the stale ini, VirtualStore and Program Files cases, and that a same-GUID copy on the same computer would be taken. |
| 3 | Accepted by owner | Stated in both places. The pre-run backlog query is in the header (staging 29-Dec: none). The optional "only postings made after the migration" limit was not taken. |
| 4 | Yes | The first sort key is now "reads the link's very location". New test: A with the proven folder beats B "Data:" even when B's beat is newer. |
| 5 | Accepted by owner | Stated in both places (Windows name only, no machine id). |
| 6 | Yes | `rollback-302-post-always.sql` holds all seven bodies, is guarded on 302's seven md5s, re-states the grants and runs in one transaction. I took each body out of the file: all seven md5s match the "old" md5s in 302's guard, so they really are the texts 302 replaces. |
| 7 | Yes, offline | Running 302's double replace on the rollback file's take_for/count_for bodies gives exactly 302's new md5s (`3150c753…`, `2ae75076…`, `79f71f94…`). Staging's texts and 302's expected results now agree. |
| 8 | Yes | 228's comment is replaced and the md5s are updated. The test checks that no "228: an old posting…" text is left. |
| 9 | Yes | The null arm is gone. `loc_computer` now prefers the place row that read `data_loc` over `l.computer`. No `book_id` filter was added, which is harmless because `data_loc` hashes the computer name. |
| 10 | Out of scope | Unchanged, as agreed. |

**New code checked and fine**
- **ORDER BY in `tally_post_serving_bridge`:** `is not distinct from` never gives null, so the sort is a plain true-before-false. The scalar subquery can return at most one row (primary keys, as before).
- **"Data:" check:** it reads the same `bridges[p_bridge]` entry that `tally_link_loc` uses whenever that entry is an object. When there is no such entry (p_bridge null, or an old bridge that sends only `info.beat`), the check sees `''` and refuses. That errs on the safe side.
- **Double replace in `$lift$`:** the 3-clause count check is still there and the md5 is checked after the change. A different comment text fails safely ("Nothing was changed"). The `228''s` quote ends up inside a `--` comment, which is fine.
- **Rollback:** guarded and runs in one transaction. Grants are service_role only.

**New findings (all NIT, none blocking)**
1. **Routing sort when the link has no `data_loc` (or no link):** the first sort key turns into "loc is null". That puts "Data:" or no-folder bridges *ahead of* bridges with a real folder, the opposite of the intent. It is harmless for posting, because every candidate already passed `tally_post_place = 'ok'`. But a real-folder bridge would be the one that records the link's location via `tally_link_place_check`. Fix: `coalesce(loc = data_loc, false) desc`.
2. **"Data:" match is exact:** the bridge treats `Data:\` as the same word (`bridge-go/datafolder2535.go:136`), and older bridges send the tally.ini value as written. A bridge that sends `Data:\` is refused, which is safe but would bring back the original "sits waiting" symptom. Staging NWS144 sends `Data:`, so this does not block. Consider `rtrim(..., '\') = 'data:'`.
3. **Two bare `-- 228` tags left in count_for:** count_for has 3 age clauses but only one full 228 comment. The other two lines keep a bare `-- 228` after `true`. Cosmetic.
4. **Rollback is not exercised by the test:** its bodies are proven by md5 as above. A run of it in `run_migration302.py` (302, then rollback, then check the old md5s) would close the loop.
