# Cloud migrations: the order they run in

The cloud copy's SQL lives in `server/tally-cloud/migration-*.sql`. Each file is add-only (nothing dropped, deleted or
revoked; `begin; ... commit;`; safe to run twice) and is shown to the owner before it runs on staging
(project `qbocskaiewaxqcvaunzc`). From migration 32 on, the files depend on one another, and one pair is order-sensitive.

## Every new table carries its own grants (from 30-Oct-2026; ROUND 101)

From 30-Oct-2026 Supabase no longer gives `anon`, `authenticated` and `service_role` automatic privileges on new tables,
views and sequences in `public` (existing ones keep theirs). A table made without grants cannot be reached through the
Data API or by the edge functions, service_role included ("permission denied"). The rule, for every migration:

- every `create table` (and view, and the sequence of a `bigserial` / identity column) in `public` comes with its GRANTs
  **in the same file**;
- **service_role always** (`grant select, insert, update, delete on public.x to service_role;` and `usage, select` on its
  sequence, or what the edge functions need);
- **authenticated only** if the app reads or writes the table through PostgREST, under its RLS policies, and only the
  privileges it uses (most tables: `select`);
- **anon never**, except the sign-in and public tables that need it today;
- the default privileges are not changed to make up for it.

`server/security/migration-97-explicit-grants.sql` writes out what staging held on 20-Oct-2026 for every existing table,
view and sequence (`tests/fixtures/staging-grants-20261020.json`; `_bankscrub_baseline_20261013` left out until the owner
decides), so a database built from these files (live's go-live, a branch, a rehearsal copy) gets staging's access.
`tests/run_migration_grants.py` (CI) builds such a database on pg_stand with Supabase's new behaviour, runs the migrations
and then 97, compares every privilege with the snapshot, and fails if any table, view or sequence in `public` is left without
service_role privileges; a migration file it does not know yet runs after 97 there, so a new table without grants in its
own file fails CI.

## What staging really has (read on 03-Oct-2026, evening; project `qbocskaiewaxqcvaunzc`, read-only)

- 32, 33, 35 as in the tree; **34 as FIRST written (commit `2105b2d`)**, not the reviewed one (`0aaaf23`): a 7-argument
  `tally_ledger_round_batch`, `tally_ledgers_mark_gone(book, round, gone)` from the bridge's list, the guard's rule inline,
  no `tally_ledger_hold_reason`, no `tally_ledger_round_seen`, `tally_ledger_rename` without the cascade; `tally_ledgers`
  without `renamed_at` / `seen_round` / `seen_at` / `before_clean`, `tally_ledger_rounds` without `seen_n`,
  `tally_ledger_day` without `raw_ledger` / `merged_into` / `before_clean`. The text as run is kept in
  `tests/fixtures/migration-34-as-run-on-staging.sql` (not a file to run).
- **36b and 37 run on 03-Oct** (in that order). **36 was held** because it did not fit the first 34; it is rewritten
  (round 9) against that state and runs next, then **38**.

## The two valid orders (both end with the same function texts: `tests/run_migration_order.py` asserts it)

- staging: 32 → 33 → 35 → 34 (first) → 36b → 37 → 36 → 38 → 39 (applied 03-Oct, **except 39's tally_ingest_day part**: both forms are still 38's) → 40 → 41 (run 03-Oct, evening; its 8-argument `tally_ingest_day` superseded 39's) → 42 → 43 (run 04-Oct) → 44 (run 04-Oct) → 45 (run 04-Oct) → **46** → **47** → **48** (run by the owner) → **49** → **50** (run by the owner) → 51 → 52 → 53 → 54 → 55 → 56 (live on staging) → 57 → 58 → 59 → 60 → 68 → 70 → 62 → 63 → 64 → 65 → 66 → 67 (2.4.0, not run)
- a fresh database: 32 → 33 → 35 → 34 (reviewed) → 36 → 36b → 37 → 38 → 39 → 40 → 41 → 42 → 43 → 44 → 45 → 46 → 47 → 48 → 49 → 50 → 51 → 52 → 53 → 54 → 55 → 56 → 57 → 58 → 59 → 60 → 68 → 70 → 62 → 67 → 63 → 64 → 65 → 66

| # | File | What it adds |
|---|---|---|
| 32 | `migration-32-sync-safety.sql` | the posting ids (`tally_post_ids`), the company lease, the sync cursor and rewind guard, `deleted_at` / `origin` / `tally_guid` / `alter_id` on entries and ledgers, voucher versions, the `tally_balances` view |
| 33 | `migration-33-ledger-lists.sql` | ledger lists and marks (`tally_ledger_lists`, `tally_ledger_marks`, the mark log trigger), `tally_balances` without deleted ledgers, the year's openings in any capitals, `tally_ingest_ledgers_list` / `_g` with the list's source |
| 35 | `migration-35-bridge-control.sql` | Stop reading / Resume (`tally_read_stops`, `tally_read_stop`, `tally_read_resume`) and the staged-release table `tally_bridge_releases`. It no longer defines the release functions (see the rule below) |
| 34 | `migration-34-ledger-safety.sql` (reviewed; staging has the first text) | the guard, rounds (`tally_ledger_rounds`), renames by GUID, full lists marking only when declared complete, and in **part E** the release functions `tally_release_pilot` / `tally_release_approve` with the allow-list check (`pilot_allowlist_measured`) |
| 36 | `migration-36-ledger-rename.sql` (rewritten round 9) | brings the first 34 to the reviewed design and adds the rename cascade: the columns above if missing; `tally_ledger_hold_reason` (nil twin day rows are not entries) and `tally_ledgers_a_guard` calling it; the 8-argument `tally_ledger_round_batch` (counts only, `seen_n`) with the 7-argument one as a wrapper; `tally_ledger_round_seen`; the 2-argument seen-based `tally_ledgers_mark_gone` beside the live 3-argument one; `tally_ledger_rename` + `tally_ledger_carry` (lines, bills, party, twins, day totals follow the name; TB before/after must tie; a merge succeeds, the old row empty); the six readers that list names from `tally_ledger_day` (`tally_tb`, `tally_period`, `tally_mis`, `tally_gst_summary`, `tally_ledger`, `tally_balances_on`) copied from 37 with `d.merged_into is null`, so the twins are hidden there. Its header says what staging had on 03-Oct |
| 36b | `migration-36b-post-acceptance.sql` (run on staging 03-Oct) | an id Tally accepted is never freed by `tally_post_ids_sync` (`accepted_at`, stamped through `tally_post_id_accept` by tally-ingest); the owner's `tally_post_job_mark_posted` and `tally_post_id_release_owner` (append-only `tally_post_marks`); `released_at` / `released_by` / `released_why`; never sent again: `tally_post_job_accepted`, the trigger `tally_post_jobs_resend_guard`, `tally_post_requeue` holding a stale accepted posting; `tally_post_id_match`; `tally_post_take` clearing `seq`; `tally_post_jobs.seq`; `tally_post_enqueue`'s Retry refusing a live id elsewhere; the backfill of `accepted_at` / live |
| 37 | `migration-37-follow-ups.sql` (run on staging 03-Oct) | the migration-32 follow-ups (id release, versions with lines, baseline clear, soft delete in `tally_ingest_day`, lease release, balances as on a date, the FinCom tag column, withdrawn releases); its readers carry the same `d.merged_into is null` filter as 36's copies, so either order ends identical |
| 38 | `migration-38-post-followups.sql` | `tally_post_ids_sync` keeps an id live when the posting's results / items carry an acceptance for it (`tally_post_job_accepted`), stamped or not; `tally_post_marks`' two foreign keys re-made ON DELETE RESTRICT (a job with a mark cannot be deleted); `tally_ingest_day` marks nothing on a short read (no entries, or fewer than `p_n`), answering `refused: 'short read: n of p_n'` (tally-ingest logs it) |
| 39 | `migration-39-rename-map-empty-day.sql` | (1) `tally_ledger_rename` also carries the saved choices keyed by the ledger's name in the same transaction (`tally_ledger_carry_choices`: client_book_items `map` / `ledInfo` / `gstins` / `pans` items `'.' || name` — new-name item added, old kept and marked `carriedTo`, a clash noted; `clients.data->'choices'`: `flow:<new>` added, choice values that were the old name take the new one with `prev`), flags `tally_ledgers.needs_confirm` and `before_clean.renamed[].confirm: true`; the owner clears it with `tally_ledger_rename_confirm(book, name)`; (2) `tally_ingest_day(…, p_empty boolean)` (8 args; the 7-arg one passes null): `p_n = 0` with `p_empty = true` marks the day's entries deleted (`empty: true`), without the flag a short read as 38; (3) `tally_post_ids_sync` keeps an id live when its result or item is confirmed or ok, stamped or not. Ledger names FinCom keeps elsewhere and NOT carried (the browser's BankDB rules, a bill's snapshot lines, posting payloads, snapshots): listed in the file's header |
| 40 | `migration-40-states-carried.sql` | `client_book_items.carried jsonb`: `tally_ledger_carry_choices` carries `states` too and marks every old item in `carried` = {to, at} instead of writing into `data` (the app's value stays byte-identical); `tally_ledgers.state` (Tally's LEDSTATENAME, the bridge's 10th column, upserted by tally-ingest's ledger_list when sent); `tally_post_result_taken` with `tally_post_result_confirmed` kept as its wrapper, `tally_post_job_accepted` and `tally_post_ids_sync` re-created calling it (behaviour unchanged). Does not touch `tally_ingest_day` |
| 41 | `migration-41-day-counts.sql` | the security review of rounds 9-11: `tally_post_result_accepted` / `tally_post_job_accepted` never read a `postOnly: true` refusal as an acceptance (a company may be named "Created 1 Pvt Ltd"); `tally_days.empty_at` / `note`: the 8-argument `tally_ingest_day` (39's text, superseded here; the 7-argument wrapper kept) records an empty read when it marks, and a day that held more than 25 entries is emptied only on the second consecutive empty read (the first is refused `'empty day with N entries before: confirm by a second empty read'`, `emptyPending: true`); `tally_ledger_carry_choices` treats a soft-deleted new-name item as a clash (never revived). tally-ingest sends the bridge's own day count as `p_n` (M3), so the short-read guard can fire |
| 42 | `migration-42-empty-day-second-read.sql` | the owner's decision after 41 ran on staging: the 8-argument `tally_ingest_day` (41's text, superseded here; the 7-argument wrapper untouched) empties a day on an empty read the bridge vouches for only on the SECOND consecutive empty read, for ANY day that still has live entries (41: only more than 25); the first is refused `'empty day with N live entries: confirm by a second empty read'` (`emptyPending: true`) and recorded in `tally_days.empty_at` / `note`; decided by `empty_at` and the live count in `tally_vouchers`, never by `tally_days.n`, which an empty file that marked nothing (a refused first read, a short read) no longer zeroes; a short read in between neither sets nor clears `empty_at`; only a file with entries clears it. The 24-hour cap: an empty read is refused (`emptyCapped`, nothing recorded) while the book has 10 or more days with an empty read recorded in the last 24 hours that had something to mark, so a round that lists no entries for a book with entries records at most 10 days as pending and never marks; a genuine emptying of up to 9 days still marks on the second read. Never run 38's, 39's or 41's `tally_ingest_day` texts after 42 |
| 43 | `migration-43-posting-reply.sql` | build 2.1.8 (round 15, posting by Tally's reply). (1) The cap gap: the 8-argument `tally_ingest_day` (42's text, superseded here, byte for byte but the count; the 7-argument wrapper untouched): pend counts every PENDING day of the book however old (`empty_at` set, the note starting `empty day with`) plus the days an empty read MARKED in the last 24 hours; a read fault repeating every 25 hours records at most 10 days once and then refuses every day of the book, the live count unchanged; a genuine emptying of up to 9 days still marks on the second read. (2) Per-computer posting settings (owner item F3): `tally_devices.post_only` jsonb (null = no restriction, `[]` = any company, else the names) / `post_batch_bills` / `post_batch_bank` (1..500) / `post_settings_at` / `post_settings_by`, set by the owner's `tally_device_post_settings(device, post_only, bills, bank)` (null leaves a value; `'null'::jsonb` clears post_only; refusals in words; the four values answered; granted to authenticated, the columns readable by the firm); tally-ingest's beat answers them as `settings`. (3) Tally's reply ids: `tally_post_ids.reply_vch` (NOT `vch`: 36b's `tally_post_id_accept` and `tally_post_job_mark_posted` declare a local `vch`, and a column of that name would make them ambiguous in PL/pgSQL) / `batch_end` / `batch_n` / `matched_at` / `matched_vch` (the last two for the later comparison; nothing writes them yet); `tally_post_id_accept_reply(job, id, vch, batch_end, batch_n)` (service role; calls 36b's `tally_post_id_accept`, unchanged) stamps `accepted_at` if null, `accepted_vch` / `reply_vch` when batch_n = 1, `batch_end` / `batch_n` always. (4) The reply states: `tally_post_result_taken` also true for `byReply` + `ok` and for `needsReview` + `accepted`; `tally_post_job_settle` (same arguments) counts a `byReply` ok result as posted and `needsReview` results as needing review (done without checking; everything failed stays failed; the answer carries `review` and `message` 'Posted N of M; K need review'); `tally_post_job_accepted` (41's text) reads `needsReview` + `accepted` as accepted-not-confirmed (the resend guard holds); `tally_post_ids_sync` unchanged (40's text), a `needsReview` + `accepted` id and a `byReply` ok id stay live. (5) `tally_post_jobs.timing` jsonb (the bridge's request timings, written by posts_update). Never run 42's `tally_ingest_day` text after 43 |
| 44 | `migration-44-recorder.sql` | phase 2, the Tally change recorder. The key of an entry stays Tally's voucher GUID per book (a FinCom posting matched by its FinCom id on top). (1) One entry path (owner item 95): `tally_ingest_entries(book, vouchers, lines)` (service role; each voucher with its own `day`; versions with lines first, upsert, a version per AlterID, lines and bills replaced, the cache of every day touched rebuilt through `tally_ledger_day_rebuild`); the 8-argument `tally_ingest_day` (43's text, superseded here; the 7-argument wrapper untouched) keeps every day rule of 43 and calls it (it marks before handing the entries over); `tally_voucher_version_lines` re-created with the owner's-release setting beside the service role. (2) `tally_ingest_delete(book, guid, alter, cancel, source)`: deleted (soft) or cancelled (not deleted), versions kept, the day's cache rebuilt; older AlterID stale; unknown GUID held. (3) `tally_recorder_lines` (RLS; one row per arrival; a partial unique index on the applied rows keeps the same change applied once; a second arrival, or the copy already at that AlterID, is `duplicate`). (4) `tally_recorder_apply(firm, book, device, lines)` (service role): created/altered/imported through the entry path, deleted/cancelled through the delete, `ledger_renamed` through `tally_ledger_rename`, `ledger_created`/`ledger_altered` held for the next ledger list, `ledger_deleted` soft through the guard; no GUID held, never a new row; a FinCom posting stamps `tally_post_ids.matched_at`; answers per line {line_id, state, why}; keeps `tally_sync_cursor.recorder_max_alter`. (5) `tally_month_locks` + the owner's `tally_month_lock` / `tally_month_unlock` / `tally_recorder_release_held`; the rule `tally_month_locked` is read by the entry path, the delete and `tally_ingest_day` (a day of a locked month stores nothing: refused `month locked: YYYY-MM`). (6) `tally_tieouts` + `tally_tieout_save` (members save, the owner ticks). (7) The starting point: `tally_start_point` on `tally_sync_cursor` (once per book and company GUID; a new GUID resets it, needs_baseline as today; **this rule is replaced by 46**: another GUID never moves the point, only the owner's baseline clear starts it again). (8) ALTER FUNCTION ... SET search_path on the ten functions of the audit; `tally_device_post_settings` says `(% given)`. (9) A PC without the add-on: `tally_recorder_gap_check(book, device, altvchid, at)` (the beat) stores `tally_sync_cursor.gap` (`missing` / `missingMax`: UP TO N changes not received since the last match, an upper bound since each change raises ALTVCHID by at least one) / `gap_at` / `last_match_at`; `tally_recorder_silent(firm)` (the app) lists computers with Tally open today and no line for a working day. Never run 43's `tally_ingest_day` text after 44; a later CREATE OR REPLACE of the ten functions must carry the SET |
| 45 | `migration-45-bulk-posting.sql` | bulk posting with the recorder loaded (docs/recorder-bulk-posting.md 3 and 4); runs after 44. (3) `tally_post_windows` (RLS, the firm reads; one row per job: firm, book, job, device, `a0` / `a1` = ALTVCHID before / after the job, `created_vch` / `created_mst`), filled by `tally_post_window_save(firm, job, device, a0, a1, vch, mst, guid)` (service role; 0..10^15, a1 not below a0, the job of this firm and computer, no more created than its payload held, none for a cancelled job, a finished job's window kept as first saved; the company GUID kept; refusals answered `{ok: false, error}`); `tally_recorder_gap_check` (44's, same arguments) subtracts FinCom's own postings: windows of the book's own company GUID above the baseline count their part between the baseline and Tally's number now, at most the vouchers created and only what must be FinCom's (K = a1 - a0 - vouchers created left out, named 'up to K changes not received during the posting of <time IST>'); another GUID's window is named, not counted; without a window, the fallback subtracts the vouchers accepted after the server's time of the newest thing that set the baseline (`match_at`, the last recorder line that raised it, the day read with the highest AlterID; else the start) not matched and not in the copy (even marked deleted), naming 'of which up to k may be FinCom's own new ledgers' when the postings created masters; a recorder-matched entry is counted once (it is in `recorder_max_alter`); the number of the last matching check under the same starting point (`tally_sync_cursor.match_alter` / `match_start`) joins the baseline, so the next beat after a match is quiet; a number below it read after that match is needs_baseline (a restore); everything else of 44 kept. (4) `tally_post_ids.matched_guid` / `matched_mid` / `matched_alter`; `tally_recorder_line` (44's text plus the SHORT line: FinCom id as `fid` or in the narration, no body of its own) matches the live, accepted posting of the firm for this book (`tally_post_live_for`, internal), stamps `matched_*`, builds the entry once by GUID from the body tally-ingest made from the posted XML (`tally_post_xml_for(firm, book, fids)`, service role), holds 'FinCom id <id> matches no posting of this firm' (never a new entry), holds a matched line without a body (stamped) and a FinCom id already matched to another GUID; builds from the posting only a short `created` / `imported` line of an entry the copy does not hold (a short `altered` one, or one for an entry held, is held 'changed in Tally after posting'); the spelling match through three indexes on `tally_post_ids`; a short line held before its posting's acceptance is re-run by `tally_recorder_short_held` / `tally_recorder_short_retry` (service role) from `posts_update`; a full line also stamps the GUID / MasterID / AlterID, on the live row of this book's company only. (R) `tally_recorder_lines` added to the `supabase_realtime` publication once. (D) nothing is deleted: the foreign keys of `tally_recorder_lines`, `tally_month_locks` (CASCADE) and `tally_tieouts` (SET NULL) to `tally_books` become ON DELETE RESTRICT (38's pattern: found in pg_constraint, dropped and added again; a second run changes nothing); `tally_post_windows` references `tally_books` and `tally_post_jobs` ON DELETE RESTRICT. Run on staging 04-Oct (see below) |
| 46 | `migration-46-trial-tools.sql` | round 19, the trial tools for any company (the owner's decision of 04-Oct): `tally_devices.trial_tools` boolean not null default false (every computer off) / `trial_tools_at` / `trial_tools_by` (readable by the firm, as 43's settings); the owner's `tally_device_trial_tools(device, on)` (the owner check of `tally_device_post_settings`: an active owner of the firm, the firm's computer not revoked; null refused; stamps at / by; answers `{ok, device, trialTools, at, by}`; revoked from public and anon, granted to authenticated). tally-ingest's beat answers `trialTools` from the column (false on a cloud without 46, no error); the bridge shows its five trial items only while it is on. (3) Review 46 H1: `tally_start_point` replaced (44's 7 arguments, SET and grants: the service role's alone). **44's rule "a new company GUID resets the starting point" is replaced**: a GUID other than the book's company GUID marks the book needs_baseline (`tally_sync_guard`, as today) and never moves the point (answers `otherCompany: true`, `set: false`, `bookGuid`); a point recorded without a GUID (the gap check's) gets the GUID stamped, its numbers and open gap kept; a point another GUID moved before 46 is kept and the book marked needs_baseline with words. The only way to a new starting point is the owner's `tally_baseline_clear` (37; it does not reset `start_at` / `start_guid`): a cursor cleared after its start (`cleared_at > start_at`) is recorded afresh by the next call, once, and the GUID it brings becomes the book's company GUID (gap, gap_at, last_match_at cleared). tally-ingest's beat skips the gap check for an `otherCompany` answer. Add-only, `set local lock_timeout = '10s'`, no `delete from` in the text. md5 of the function bodies (prosrc): `tally_device_trial_tools` 86245cc136112d0a014503871ea7ab24, `tally_start_point` 0e712617bafa07c99f4629bfb7074a83 |
| 47 | `migration-47-recorder-queue-alerts.sql` | round 20 part c, the cloud side of the live recorder (docs/cloud-recorder-plan.md); no "delete from" anywhere; `begin; set local lock_timeout = '10s'; ... commit;`. (1) The recorder queue: pgmq `tally_recorder` (made if missing); `tally_recorder_enqueue(firm, book, device, lines)` (service role; one message of 1..1000 lines); `tally_recorder_drain(budget_ms)` (service role and pg_cron; one message at a time through `tally_recorder_apply`, archived; a failing message read again after 120 s, its 5th failure archived and kept in `tally_recorder_failures` (RLS, the firm reads) with words); cron `tally-recorder-drain` every 30 seconds, plain SQL. (2) Alerts: `tally_alerts` (RLS, the firm reads, nobody writes; one per firm, kind gap / silent / summary, book, computer and India's day: the unique index `tally_alerts_once` on expressions); `tally_alert_scan_gaps()` (each book's `tally_sync_cursor.gap`), `tally_alert_scan_silent()` (`tally_recorder_silent` per firm; inside Mon-Sat 09:00-19:00 IST only, `tally_alert_working_now`), `tally_alert_daily_summary()` (per firm: lines applied / held / failed today, queue failures, open gaps, postings done / failed, entries needing review) - they read and write alert rows only (granted to nobody; pg_cron runs them); `tally_alert_read(id)` (members of the firm); cron `tally-alert-gaps` `*/10 * * * *`, `tally-alert-silent` `*/30 3-13 * * 1-6` (UTC: 08:30-19:00 IST; the 08:30 run is skipped by the working-hours check), `tally-alert-summary` `30 13 * * *` (19:00 IST). (3) `tally_devices.recorder_source` text not null default 'addon' check in ('addon', 'alterid', 'both') (+ `_at`, `_by`), the owner's `tally_device_recorder_source(device, source)`; the beat answers `recorderSource`. (4) `tally_recorder_line` = 45's text + a `ledger_altered` line whose GUID the copy holds under another name -> `tally_ledger_rename`. (5) Storage bucket `tally-uploads` (private, 2 GB), policies `tally_uploads_add` / `tally_uploads_read` (members, under `<firm id>/` only; no update / delete); `tally_jobs.upload` jsonb (added) and kind 'upload' (the one CHECK on `tally_jobs.kind` swapped in ONE `alter table` for the same name with 'upload' added - a CHECK cannot be widened by adding another; widening only, nothing can be refused; only while it lacks 'upload') |
| 48 | `migration-48-day-cache-once.sql` | round 20 part c, "the database fix" (docs/cloud-recorder-plan.md 1); **contains "delete from"** (44's `tally_ingest_entries` text, which replaces a re-sent entry's lines and bills): posted whole for the owner to run in the SQL Editor. `tally_ingest_entries(book, vouchers, lines, p_rebuild boolean)` (44's text; false: the days touched are answered, not rebuilt); the 3-argument form stays and calls it with true; `tally_recorder_line` = 47's text, inside `tally_recorder_apply` (the transaction-local `fincom.day_rebuild_once`) it calls the 4-argument form with false and returns the days; `tally_recorder_apply` rebuilds the collected days ONCE after the loop (before a ledger line, which reads the balances, the days so far first). The owner's condition (identical trial balance and md5 of the whole `tally_ledger_day`, old against new, for a single entry, 500 lines on one day and a send over 30 days) is `tests/run_migration48.py` |
| 68 | `migration-68-alert-dismissals.sql` (08-Oct-2026, "clear notifications"; branch `next-alerts-clear`; **run on staging by the owner**, md5 184e7959…; never edited) | the notifications a person cleared: `app_alert_dismissals` (firm_id, user_id, alert_key, fingerprint, words, batch, cleared_at, undone_at; row security: a person reads and adds only their own rows in their own firm; no update or delete for authenticated); `alert_dismiss(p_items jsonb)` (one batch a Clear; the same key + fingerprint not added twice; at most 500), `alert_dismiss_undo(p_batch uuid)` (stamps undone_at on that Clear's own rows: kept, never removed), `alert_dismissals_list()` (own, not undone, newest first). Needs only members and my_firm(): independent of 61-67 and 69 (other branches), runs after 60 in either order. Add-only, one transaction, `lock_timeout` 10 s, no "delete from", safe twice. Tested by `run_migration68.py` and `run_migration_order.py`. Until it runs, the app keeps the cleared notifications in each browser (no error shown). |
| 70 | `migration-70-alert-dismissals-tighten.sql` (08-Oct-2026, the review of next-alerts-clear: M2, L(a); NOT yet run on staging) | after 68: INSERT on `app_alert_dismissals` revoked from authenticated (the only way in is `alert_dismiss`, security definer, with its caps; SELECT and the policies kept); CHECK constraints `app_alert_dismissals_key_len` / `_fp_len` (<= 2000) and `_words_len` (<= 500), added NOT VALID then VALIDATEd; `alert_dismissals_list()` lists up to 20000 rows (68: 5000). Add-only (a revoke, three constraints, one function's text), one transaction, `lock_timeout` 10 s, no "delete from", safe twice. Tested by `run_migration70.py` and `run_migration_order.py`. |
| 62 | `migration-62-tds-rate-worked-out.sql` (FinCom 2.4.0, branch `next-tds`; NOT run) | `tally_tds_lines.rate_worked_out` and `tally_ingest_details` (57's text, lines marked "62"): the TDS rate worked out where Tally stores 0, marked so (the owner's decision of 07-Oct-2026, option A) |
| 63 | `migration-63-recorder-repeat.sql` (FinCom 2.4.0, branch `next-outbox`; NOT run) | `tally_recorder_line`: the ONE combined text with 67 (lines marked "63": a repeat of a line FinCom has answered 'duplicate', already: true; lines marked "67"); index `tally_recorder_lines_line` (book_id, line_id), not unique |
| 64 | `migration-64-pages-live.sql` (FinCom 2.4.0, branch `next-realtime`; NOT run) | `tally_book_changes` (RLS) written by statement triggers (`tally_book_changed`) on the copy's five tables; the Realtime publication gets it and three small tables |
| 65 | `migration-65-selfchecks.sql` (FinCom 2.4.0, branch `next-selfcheck`; NOT run) | `tally_selfchecks` (RLS) and `tally_selfcheck_compare` / `_copy` / `_record` / `_words`: the nightly self-check's records |
| 66 | `migration-66-recorder-masters.sql` (FinCom 2.4.0, branch `next-masterhook`; NOT run) | `tally_recorder_masters` and `tally_recorder_masters_save`: the add-on's Pay Head, Stock Item and Godown lines (heads only) |
| 67 | `migration-67-recorder-renumbered.sql` (FinCom 2.4.0, branch `next-renumber`; NOT run) | `tally_recorder_line`: the SAME combined text as 63 (lines marked "67": a renumbered entry applied with Tally's number); 63's index if missing |
| 72 | `migration-72-gst-type.sql` (11-Oct-2026, FinCom Bridge 2.4.2, branch `next-gsttype`; file md5 885fc1ee46b8facb17173dfa560d9c4f; **run on staging 11-Oct-2026 04:5x UTC** under the standing approval after the review (rounds 1-4), read back: prosrc md5 tally_ingest_gsttype 76abfb7453783f94710d5d1d5699225b, tally_ingest_details f3c8317013af2dc272cbd6202df666dd, the nine columns there, both functions security definer with search_path public, pg_temp, no execute for anon or authenticated) | after 62 (staging has 62's tally_ingest_details, prosrc md5 641618d1a6af1baf42a2ed5b1470df7e): nine columns on `tally_vouchers` (gst_reg_type, gst_country, gst_rcm, gst_nature, gst_taxability, gst_supply, gst_ineligible, gst_mixed, gst_alter_id; null: not read yet), `tally_ingest_gsttype(book, vouchers)` (new; security definer, search_path public, pg_temp, granted to nobody: writes a voucher's "gst" object onto the entry stored at exactly that AlterID, with gst_alter_id; a voucher without "gst" leaves it as it is, gst_alter_id then below the entry's alter_id) and `tally_ingest_details` (62's text with ONE line added, marked "72", calling it). Add-only, one transaction, lock_timeout 10 s, no "delete from", safe twice. Tested by `run_migration72.py` (the real TallyPrime 7.1 entries through the Day Book path and the bridge 2.4.2 bodies through the recorder path) and `run_migration_order.py`. Deploy order: run 72 BEFORE the tally-ingest of 2.4.2 (that tally-ingest sends "gst"; without 72 it is ignored). |
| 73 | `migration-73-tds-fields.sql` (11-Oct-2026, FinCom Bridge 2.4.3, branch `next-tdsfields`; file md5 c05257c2f0b80444ad4325db1bfd42a8; **run on staging 12-Oct-2026 03:53 UTC** under the standing approval after the review (rounds 1-6), read back: prosrc md5 tally_ingest_tdstally 8d3e0a932742f9d8a6f4850d81c8c336, tally_ingest_natures 67e69a0279812c184226746c369fed30, tally_ingest_details eceb3fa86406d2c15311f328f0d19dd4 (each the file's own), the five columns there, tally_tds_natures with RLS on and its read policy, select for authenticated only, all three functions security definer with search_path public, pg_temp, execute: tally_ingest_natures service_role only, the other two nobody) | after 72 (72's tally_ingest_details in force): `tally_vouchers.tds_tally` / `tds_tally_alter_id` (a TDS payment's challan and the TDS references, parse.js's "tdsx", with the AlterID read at), `tally_ledgers.tds_nature` / `tds_special_rate` / `tds_ldc` (a ledger's nature of payment, special rate, lower-deduction certificates), the table `tally_tds_natures` (RLS: a member of the firm reads; the natures of payment with section, rates and thresholds), `tally_ingest_tdstally(book, vouchers)` (new; granted to nobody), `tally_ingest_natures(book, natures)` (new; service_role only) and `tally_ingest_details` (72's text with ONE line added, marked "73"). Add-only, one transaction, lock_timeout 10 s, no "delete from", safe twice. Tested by `run_migration73.py` and `run_migration_order.py`. Deploy order: run 73 BEFORE the tally-ingest of 2.4.3. |
| 74 | `migration-74-payroll.sql` (12-Oct-2026, FinCom Bridge 2.4.4, branch `next-payroll`; file md5 76dfd80eb3da740add5b30332511d046; **run on staging 12-Oct-2026 18:34 UTC** under the standing approval after the review (rounds 1-5), read back: prosrc md5 tally_ingest_salpay 4ab1226dfe368e67617cd306034b7507, tally_ingest_employees a8ce7532cce007059ebe592641573bbf, tally_ingest_details 0ad31c86ed09eb9668a07e557cc828ab (each the file's own), the four columns on tally_ledgers, tally_employees (15 columns) and tally_salary_pays (12) with RLS on and their read policy (firm_id = my_firm()), select for authenticated only, all three functions security definer with search_path public, pg_temp, execute: tally_ingest_employees service_role only, the other two nobody) | after 73 (73's tally_ingest_details in force): `tally_ledgers.pay_type` / `pay_stat_type` / `it_component` / `for_payroll` (a pay head's type, statutory type, income-tax component, for payroll), the table `tally_employees` (by book and Tally GUID; RLS: a member of the firm reads; payroll cost centres only, no personal field beyond PAN), the table `tally_salary_pays` (each employee's salary paid: employee, amount, date; never the account), `tally_ingest_employees(book, rows, complete)` (new; service_role only), `tally_ingest_salpay(book, vouchers)` (new; granted to nobody) and `tally_ingest_details` (73's text with ONE line added, marked "74"). Add-only, one transaction, lock_timeout 10 s, no "delete from", safe twice. Tested by `run_migration74.py`, `run_payroll_ingest.py`, `run_e2e_payroll.py` and `run_migration_order.py`. Deploy order: run 74 BEFORE the tally-ingest of 2.4.4. |
| 77 | `server/assistant/migration-77-assistant.sql` (13-Oct-2026, FinCom Assistant step 1, branch `ask-fincom`; file md5 f0a933e2493bc43e99f1d097564aee45; **run on staging 13-Oct-2026** under the standing approval, after two runs on pg_stand (`tests/run_assistant_sql.py`); applied from the file at commit 8eea36dcd fetched by pg_net with its md5 checked before running; read back: 59 `asst_*` functions, prosrc md5 of `asst_tds_vs_26as` 8ec030519bcdc318ee515ff39e4087fd and `asst_cap_take` 61d0aa3b50c07a97888086a4ba0940d2 (the stand's own), 13 tables with RLS on, the private bucket `assistant-files` and its two policies, no `asst_*` executable by anon) | the Assistant's read-only book tools (`asst_*`, SECURITY INVOKER, STABLE), the rupee cost guard (`assistant_caps`, `assistant_usage`, `assistant_usage_feature`, `asst_cap_take`, `asst_cost_add`, `asst_log_add`, `asst_usage`, `asst_set_cap`), the log, the answer cache (`assistant_answers`, `asst_data_version`), mismatches (add-only), the switch (`assistant_settings`, off by default), chats, files (30 days), due-list tasks, notices (`assistant_notices`, `assistant_notice_events`, `asst_notice_tick`, `asst_notice_status`) and the bucket. Independent of 75 and 76. Deploy order: 77, then the `fincom-assistant` function (pinned import) |
| 78 | `server/assistant/migration-78-audit.sql` (13-Oct-2026, FinCom Assistant step 2, branch `assistant-audit`; file md5 5529b3af73415f20754dbdeac16371aa; **run on staging 13-Oct-2026** under the standing approval after `tests/run_assistant_sql.py`-style runs on pg_stand (`tests/run_audit_wp_tool.py`, twice); applied without its own begin/commit lines; read back: `asst_audit_wp` prosrc md5 9e1aa067eb160045e300719d64674357 (the stand's own), STABLE, SECURITY INVOKER, not executable by anon) | one read-only function, `asst_audit_wp(p_client, p_period)`, for the Assistant's audit tools: reads back the audit runs and working papers kept with the client's books. After 77 |
| 79 | `server/assistant/migration-79-reports.sql` (13-Oct-2026, FinCom Assistant step 3, branch `assistant-reports`; file md5 2c8aaa9f0b8a3a6d2afa7ec18fc76a4f; **run on staging 13-Oct-2026** under the standing approval after two runs on pg_stand with the fixture books (trial balance 2025-26: 67 ledgers, openings and closings each sum to 0; 48 cash/bank entries; another firm's member gets nothing); applied from the file at commit ad0aafafe fetched by pg_net with its md5 checked; read back: `rpt_book` 6650d7a6…, `rpt_cash_entries` 6332b935…, `rpt_saved` ea5ef6a4…, `rpt_tb` 9289efb2… (prosrc md5, the stand's own), all STABLE, SECURITY INVOKER, not executable by anon) | four read-only functions for the Assistant's report tools (Schedule III, cash-basis MIS, DCF, 3CD draft). After 77 |
| 80 | `migration-80-challan-register.sql` (14-Oct-2026, branch `tds-layout`, the owner's one challan register per TAN; file md5 defa81a2b49dbd19b6ef43f5d42567d5; **run on staging 14-Oct-2026** under the standing approval, after two more runs on pg_stand (`tests/run_migration80.py`) that day; applied from the file at commit ada94b33f fetched by pg_net with its md5 checked before running, without its own begin/commit lines; read back: the table with 19 columns, row security on, the two policies (read: select; add: insert), two indexes (the primary key and the unique tds_challan_allocations_ref), the eight constraints, grants to authenticated select and insert only, none to anon, no rows) | after 74; independent of 75/75b (zoho-books), 76 (db-speed), 77 (assistant), 78 (audit) and 79 (reports, reserved): it needs only members, my_firm() and can_write(). One new table, `tds_challan_allocations`: the register's audit trail, one row per change (who, when, the challan, the return, the deduction, the tax / interest / fee, locked, the note), never changed or removed (no update or delete grant or policy). Row security: the firm's members read their firm's rows; owner and staff add rows for their own firm as themselves. One index: the unique (firm_id, client_ref), so a line sent twice is kept once. One transaction, lock_timeout 10 s, no "delete from", nothing dropped, safe twice. Tested by `run_migration80.py` (run three times; RLS for owner, staff, viewer and another firm; the checks). Not yet in `run_migration_order.py`. |
| 81 | `server/assistant/migration-81-depreciation.sql` (14-Oct-2026, fixed assets and depreciation, branch `depreciation`; the owner's approval of 14-Oct-2026; file md5 241e2857ca40568cc6b4f4028c1e1b76; **run on staging 14-Oct-2026** under the standing approval, after two runs on pg_stand (`tests/run_dep_tool.py`); one piece in fincom_migration_text (file `81-241e2857`), md5 checked before running, applied without its own begin/commit lines; read back: `asst_dep_register` prosrc md5 c094811daf1d2ffffca8ec8feb260b5f (the stand's own), STABLE, SECURITY INVOKER, search_path public, pg_temp, executable by authenticated, not by anon) | one read-only function, `asst_dep_register(p_client, p_fy)` (SECURITY INVOKER, STABLE, as the other `asst_*` readers; not executable by anon): the fixed asset register the app keeps with the client's books (`client_book_items` key `fixedAssets`, item `.<year>`; else the `client_books` blob) for the year and the year before, for the Assistant's `depreciation_schedule` and the reports' `fs_build` / `tax_audit_draft` (clause 18). Add-only, one transaction, `lock_timeout` 10 s, no table touched, safe twice. Number 81: 80 is the tds-layout branch's. After 77 (independent of 78-80). Without it the tools say no register is kept and the reports use the typed details as before |
| 82 | `server/assistant/migration-82-assistant-default-on.sql` (14-Oct-2026, the owner's decision: FinCom Assistant on by default; branch `assistant-default`; 80 is tds-layout's, 81 depreciation's, 83 certificates'; file md5 559a8ef3c9ca5a3155c4f00ad1bcd4fd; **run on staging 14-Oct-2026** under the standing approval, after two runs on pg_stand (`tests/run_assistant_sql.py`); one piece in fincom_migration_text (file `82-559a8ef3`), md5 checked before running, applied without its own begin/commit lines; read back: `asst_settings` prosrc md5 dc5ac943e7b025dc529c7dc20a72dbf6 (the file's own), STABLE, SECURITY DEFINER, executable by authenticated, not by anon; `enabled` and `consent` default true; no stored row changed (staging had none)) | `assistant_settings` new rows default to on (enabled and consent); `asst_settings()` answers on for a firm with no row, consent no longer asked; no stored value changed (a firm switched off stays off). After 77 |
| 83 | `server/assistant/migration-83-certificates.sql` (14-Oct-2026, FinCom Assistant certificates, branch `certificates`; file md5 e24ea7e2589e67c052efb33b2baf6218; **run on staging 14-Oct-2026 04:04 UTC** under the standing rule, after two runs on pg_stand (`tests/run_migration83.py`); applied from public.fincom_migration_text (file '83-e24ea7e2', md5 checked before running, begin/commit lines dropped); read back: the three tables with RLS on and one read policy each (8 + 8 + 13 columns, as on the stand), anon no select, authenticated select only, the storage policy 'assistant files: add upload to own firm'. Seeded the same day: the firm's certificate details (signatory and M. No. as the owner confirmed), confirmed = false so the first run asks; the letterhead is not seeded (see the certificates' notes). 80 (tds-layout) and 81 (depreciation) are taken and 82 was held for another branch, so this is 83) | the CA certificates' store: `assistant_cert_settings` (the firm's details for certificates, asked once: name, FRN, signing partner, M. No., place, letterhead, default format), `assistant_cert_formats` (formats kept by name), `assistant_cert_figures` (confirmed figures per client and year, added never changed); RLS read by the firm's members, written by the function with the service role; the bucket policy letting the browser add a chat upload under `<firm>/<client or _firm>/uploads/`. Add-only, safe twice. After 77; independent of 78-82. Deploy order: 83, then the `fincom-assistant` function |
| 84 | `server/assistant/migration-84-assistant-uploads.sql` (14-Oct-2026, FinCom Assistant's one Upload, the owner's request of 14-Oct-2026; branch `assistant-upload`; 83 is certificates'; file md5 4a9e81187ba929cf9e47a0b6bea3369b; **run on staging 14-Oct-2026** under the standing approval, after two runs on pg_stand (`tests/run_assistant_sql.py`); one piece in fincom_migration_text (file `84-4a9e8118`), md5 checked before running, applied without its own begin/commit lines; read back: `assistant_uploads` with RLS on and its three policies, select/insert/update for authenticated, nothing for anon; the bucket's three `assistant files:` policies (83's upload policy was already there, so 84 left it); no rows) | the bucket `assistant-files` takes a firm's uploads under `<firm>/<client>/uploads/` (the same policy as 83's, created only if missing: either order works); `assistant_uploads`, one row a file (name, size, the kind FinCom found by its rules or the AI, the one-line summary, the step the user picked), read by the firm, added and changed by members who can write. Add-only, safe to run twice. After 77 |
| 85 | `server/assistant/migration-85-asst-span.sql` (14-Oct-2026, branch `next-fix-asst-turn`, Sentry FINCOM-CLOUD-STAGING-1; file md5 92ee1ce9a531156096118b9c602a68e6; **run on staging 14-Oct-2026** (by the coordinator; read back: `asst_span` SECURITY INVOKER, STABLE, no tally_pick(), executable by authenticated, not by anon; later replaced by 86): the owner runs it) | replaces ONE function, `asst_span` (same arguments, result and rules; SECURITY INVOKER, STABLE, grants unchanged): it picks the client's book with tally_pick's own query inline (`firm_id = my_firm()`, under tally_books' RLS) instead of calling `tally_pick`, which security migration-3-phase2 revoked from signed-in users, so every Assistant book tool failed on staging with "permission denied for function tally_pick" (42501). tally_pick's privileges stay as the review set them. One transaction, `lock_timeout` 10 s, safe twice. After 77; independent of 78-84. Tested: `tests/run_assistant_sql.py`, `tests/run_assistant_agent.py` (the stand now revokes tally_pick as staging does). Deploy order: 85 first (it alone fixes the book tools; no function redeploy needed for that), then the `fincom-assistant` function for the clearer failure messages |
| 86 | `server/assistant/migration-86-asst-span-books.sql` (14-Oct-2026, branch `next-fix-asst-turn`, FINCOM-CLOUD-STAGING-1 follow-up; file md5 2dd7ae32c764811624c1a994d51fa818; **run on staging 14-Oct-2026** (by the coordinator; read back that evening: `asst_span` prosrc md5 4e92a33ca8816f471c474520adf15928)) | replaces `asst_span` again (same arguments and result; SECURITY INVOKER, STABLE; firm filter kept): a book with entries or ledgers but no start date (from_date null, GB TEXCOAT) is found when no dated book is; a book with no entries and no ledgers (Master Cad) is no book, so the tools answer "none"; the dates default to the last entry's financial year, never before the start date or, without one, the first entry. Safe twice. After 85 |
| 87 | `server/assistant/migration-87-rls-initplan.sql` (14-Oct-2026, branch `next-fix-asst-turn`, FINCOM-CLOUD-STAGING-2; file md5 991893ac65634ee4bc1c6dfabd5c0ad6; **run on staging 14-Oct-2026** (by the coordinator; the read policies of 10 book tables rewritten to `(SELECT my_firm())`, the same rows; read back: 11 public policies with `( SELECT my_firm()`)) | (1) the SELECT policies `<table>_read` of tally_books, tally_ledgers, tally_vouchers, tally_lines, tally_ledger_day, tally_salary_pays, client_book_items, client_due_tasks, gst_returns and clients rewritten from their own text with `my_firm()` / `is_superadmin()` as `(select ...)`: the same rows, worked out once per query instead of once per row (the due list's 57014 timeout: 16.6 s as the user on GARG SHEKHAR). (2) `asst_tds_missed` replaced (same result; joins instead of two correlated subqueries; 13 s on staging). ALTER POLICY takes a short lock per table (lock_timeout 10 s). Safe twice. After 86 |
| 88 | `server/assistant/migration-88-ledger-names.sql` (14-Oct-2026, branch `next-fix-asst-turn`; file md5 5699d4f5aaa37bee6e4cd32258ba490f; **run on staging 14-Oct-2026** (by the coordinator; read back: one `asst_ledger_pick`, prosrc md5 69dab777ee51284043b41c94b1c33372)) | adds `asst_name_key`, `asst_name_sim` (IMMUTABLE), `asst_ledger_pick_book`, `asst_ledger_pick` (SECURITY INVOKER, STABLE; the book through asst_span, the caller's firm only; granted to authenticated and service_role, not anon), and replaces `asst_match_ledger` with the same rule: a typed ledger or party name matched with case, punctuation, & / and and the company suffix ignored; the same key, then a name it starts, then every word; one: used; several: Which one? (5); none: the 5 closest names. Safe twice. After 87 |
| 89 | `migration-89-ledger-fetch.sql` (15-Oct-2026, branch `next-ledger-fetch`; the owner's decision of 15-Oct-2026; file md5 1e5d9651425d79cade4469908921beed; **run on staging 15-Oct-2026 by the coordinator**, function prosrc md5s matched; its tally_ledger_fetch_plan measured there at 5,251 ms (GARG SHEKHAR, 10,326 lines, 1,112 ledgers) and 580 ms (GB TEXCOAT): replaced by 90 before tally-ingest is deployed) | after 88 in both orders; needs 32, 36/39/41 (`tally_ledger_rename` as it stands) and 59 (`tally_ledger_aliases`); independent of 60-88. Two tables: `tally_ledger_fetch` (one row a book: the missing names, the rounds by name, when the full list was last asked) and `tally_ledger_rename_holds` (a rename from Tally that was refused, with words; one open row a book, GUID and new name; settled by a later rename); RLS on, the firm's members read, the service role writes. Three functions (new names; none replaced): `tally_ledger_loose(name)` (the app's unkLoose: no capitals, no spaces; NOT 9's `tally_ledger_key`, which stays as it is), `tally_ledger_fetch_plan(book, company, paused, room, now)` (service role only: the names the book's live entries use that FinCom's list lacks, matched as Rec.unkGroups matches - the same name, else the loose name when one live ledger has it, else an alias not ended; at most `room` (20); more than 20, or the same names after 3 rounds of 10 minutes: `full` once in 30 minutes; paused: nothing recorded) and `tally_ledger_rename_from_tally(book, guid, from, to)` (service role only: FinCom's live ledger with that Tally GUID renamed through `tally_ledger_rename` (cascade, trial balance unchanged), the old name kept as an alias, aliases of the old name follow, the 2.3.1 alias of the new name ended; all in one subtransaction; refused: nothing changed, held with words). **Changed by the owner's decision of 15-Oct-2026: bridge 2.3.2's rule "a ledger change renames nothing" no longer holds** (tally-ingest's ledger_changes renames by Tally GUID). Add-only, one transaction, `lock_timeout` 10 s, no "delete from", nothing dropped, safe twice. Tested by `run_migration89.py`, `run_ledger_fetch_server.py` (through tally-ingest) and `run_migration_order.py`. Deploy order: run 89 BEFORE the tally-ingest of next-ledger-fetch (without it that tally-ingest adds nothing to the beat and keeps 2.3.1's alias for a renamed ledger) |
| 90 | `migration-90-ledger-fetch-speed.sql` (15-Oct-2026, branch `next-ledger-fetch`; file md5 2d04572cf02b50916a0395ac609cb691; **NOT run on staging**) | after 89. Replaces ONE function, `tally_ledger_fetch_plan` (same arguments, result, rules and grants: service role only): 89's text compared every used name with every live ledger (cleaned name and loose key computed per pair) and walked `tally_lines_ledger` one name at a time (that index is not assumed: without it each step scanned the lines) - quadratic. 90 does one set-based pass: the book's lines hash-joined with its live entries and made distinct once; the live ledgers' names, cleaned names and loose keys worked out once; held / loose-key / alias matches by hash joins. pg_stand (`run_migration90.py`, no `tally_lines_ledger` index): 1,100 ledgers / 10,000 lines 21.7 ms (89: 2,606 ms); 4,006 ledgers / 100,000 lines 118.8 ms (89: did not finish in 15 minutes). Add-only, one transaction, `lock_timeout` 10 s, no "delete from", nothing dropped, safe twice. Tested by `run_migration90.py` (also re-runs `run_migration89.py`'s checks with 90 in force), `run_ledger_fetch_server.py` and `run_migration_order.py`. Deploy order: 90, then the tally-ingest of next-ledger-fetch |
| 92 | `migration-92-settle-unnamed-deletes.sql` (16-Oct-2026, branch `next-tally-one`; file md5 48247898a2bb16c889a0ebcdf7ec2b90; **run on staging 16-Oct-2026**, prosrc md5 tally_recorder_settle_unnamed d3d9db5c…, tally_days_recorder_settle 580f5c39…; settled 62 held lines of GB TEXCOAT, 29 days) | after 50/60. Adds `tally_recorder_settle_unnamed(uuid, date)` and two statement triggers on `tally_days` (after 50's release triggers): a held GUID-less delete / cancel whose day has a complete Day Book stored after it arrived becomes applied with words; once over the lines already held. Add-only, no existing function replaced. Tested by `run_migration92.py` |
| 93 | `server/gst-browser/migration-93-gst-portal-login.sql` (17-Oct-2026, the GST browser helper, branch `next-gst-browser`; file md5 7700714e59a4d8a58264d6e475bfd909; **NOT run on staging**) | independent of 80-92 (needs members, my_firm() and Vault as server/gst-taxpro/migration-16 does). Three tables: `gst_portal_logins` (a client's GST portal user id per GSTIN; the password in Vault, `secret_id` only, not readable by signed-in users; `staff_allowed`; marked deleted, never removed), `gst_portal_login_events` (every save, change, delete, read and refused read: who, when, GSTIN; never the password), `gst_helper_runs` (every helper run: who, when, client, GSTIN, period, return, steps, differences, ARN); RLS: the firm's members read, nobody writes directly. Functions (security definer, search_path '', authenticated only): `gst_portal_role`, `gst_portal_login_save` (owner only), `gst_portal_login_list`, `gst_portal_login_read` (owner or allowed staff; logged), `gst_portal_login_delete` (owner only; **the one removal: the deleted login's Vault secret, `delete from vault.secrets` by its id**), `gst_helper_run_add` (owner or staff). Add-only otherwise, one transaction, lock_timeout 10 s, safe twice. Tested by `run_migration93.py` (twice) and `run_gst_helper_app_ui.py`. Deploy order: 93 before the app build that carries the helper's card (without it the card works but logs only with the books and "Log in to GST portal" says no login is saved) |
| 96 | `server/assistant/migration-96-assistant-monthly-cap.sql` (17-Oct-2026, the owner's decision of 17-Oct-2026: the firm's AI cost limit is MONTHLY; branch `next-ai-monthly`; file md5 9c08b441e7a5518e0b29f9e4ba9dc625; **NOT run on staging**) | after 77 (and 95). Adds `assistant_caps.monthly_inr` (numeric(12,2), default 3000, 0 to 10,000,000; a firm's row from before gets 3000, its daily_inr kept and no longer read) and replaces 77's `asst_cap_take`, `asst_cost_add`, `asst_usage`, `asst_set_cap` (same arguments, results, SECURITY DEFINER, search_path public, pg_temp and grants): the rupee check sums the current calendar month's days (India's date) against monthly_inr; `daily_calls` stays a day's count; the setter sets monthly_inr; the JSON keeps its keys plus 'period': 'month'. Shared by Ask FinCom and the 2B matching. Add-only, one transaction, lock_timeout 10 s, no "delete from", nothing dropped, safe twice. Tested by `run_migration96.py` (twice) and `run_assistant_sql.py`. Deploy order: 96, then the fincom-assistant and gst-2b-match functions (their messages say "this month"); the functions deployed first would call a month's cap a day's in their words only; without 96 the cap stays Rs 150 a day |
| 97 | `server/security/migration-97-explicit-grants.sql` (20-Oct-2026, ROUND 101, branch `next-grants`; file md5 336ff02ddf0a0330b50398a922acb09b; **NOT run on staging**: the owner runs it) | GRANTs only: for each of the 166 tables, views and sequences staging had on 20-Oct-2026 (`_bankscrub_baseline_20261013` left out), exactly the privileges anon / authenticated / service_role hold there (`tests/fixtures/staging-grants-20261020.json`); MAINTAIN only on PostgreSQL 17+; a relation not on the database is skipped with a notice. Changes nothing on staging. Runs LAST, after every other migration (on live too); default privileges untouched. `tests/run_migration_grants.py` |
| 98 | `server/tally-cloud/migration-98-period-pull.sql` (21-Oct-2026, FinCom Bridge 2.4.5, ROUND 102, branch `next-245`; file md5 105ee6905da7a94e1d062fdde95e5343; **run on staging 22-Oct-2026 05:55 UTC** under the standing approval, after two runs on pg_stand (`tests/run_migration98.py`); four pieces in fincom_migration_text (file `migration-98-period-pull.sql`), md5 checked before running, applied without its own begin/commit lines as one transaction; read back: the 18 functions' prosrc md5 equal to pg_stand's, security definer, search_path public, pg_temp; the three tables with RLS on and service_role's grants (staging's default privileges also gave anon and authenticated theirs before 30-Oct; no policy, so no rows reach them); tally_devices.period_fetch boolean not null default false, every row false) | add-only: three new tables (`tally_period_pulls`, `tally_period_days`, `tally_ledger_progress`; RLS on, service_role only, explicit GRANTs per ROUND 101) and eighteen new functions (five helpers nobody may call; `tally_period_choose`, `tally_period_pause`, `tally_period_status` for signed-in members of the book's firm; `tally_device_period_fetch` and `tally_device_period_night` for an owner; `tally_period_next`, `tally_period_heads`, `tally_period_upload`, `tally_period_entries`, `tally_period_stop`, `tally_ledger_progress_save` service role only); ROUND 103: three columns added to `tally_devices` (`period_fetch` default false, `period_fetch_at`, `period_fetch_by`; select granted to authenticated); ROUND 103 (evening, the night pace): five more (`period_night_from` 20, `period_night_to` 8, `period_night_sunday` true, `period_night_at`, `period_night_by`; select granted to authenticated) and two on `tally_period_pulls` (`pace`, `pace_at`); `tally_period_next` hands out up to 30 days (tally-ingest asks 30 outside office hours, 3 by day); the status carries `pace`, `rate`, `etaMin`. Review 245 R15: `tally_period_next_paced(book, max, night)` (the pace apart from how many days are wanted, so only days handed out are stamped; `tally_period_next` now calls it), `tally_period_days.first_asked_at` (the time left's speed, never overwritten), `tally_period_gate(device, ms)` with `tally_devices.period_listed_at` (at most one list of days every 5 s a computer); both new functions service role only. Needs the tally book tables and `tally_ingest_entries` (44 to 57). Runs after 97 (its own grants, so 97's order is kept). Deploy order: 98, then tally-ingest of next-245, then the app build. `tests/run_migration98.py` (RED_WITHOUT_98=1 fails), `tests/run_period_ingest.py` |
| 99 | `server/zoho-books/migration-99-zoho-rolling-minute.sql` (21-Oct-2026, branch `next-fix-zoho-take`; file md5 4a5191cd62fff7900876c4577a37bc22; **run on staging 22-Oct-2026**; read back: zoho_api_take prosrc md5 a853b443fe95631225bc9a89e97a9b8e, the file's own) | zoho_api_take counts Zoho calls over any 60 seconds instead of the wall-clock minute (75 let 90 at :59 and 90 more at :00 through; CI run 39637004551). Add-only: one new column `zoho_api_usage.recent` (jsonb, default `[]`), zoho_api_take replaced with the same arguments, result, SECURITY DEFINER, search_path and grants (service role only); one transaction, `lock_timeout` 10 s, safe twice. Runs any time after 75 (before 97 on a fresh database; no new table, so 97 is unaffected). No function deploy needed (zoho-books already waits the `wait` it is given). `tests/run_migration99.py` |
| 100 | `server/mis-run/migration-100-mis-schedules.sql` (22-Oct-2026, branch `next-mis-schedule`, ROUND 105 B6; file md5 b5ba9a5f6ee7f76f4ffdadf8e51616b3; **NOT run on staging**) | My MIS on a schedule: two tables, `mis_schedules` (the client, the saved report, the rule: daily / weekly on a weekday / monthly on a day at an IST time; the period: last month, month / quarter / year to date; the recipients; next run; on or off; RLS: the firm reads, owners and staff add and change, nothing deleted) and `mis_runs` (each run: period, files, sent to, email, ok or failed and why, attempt; written by the service role only); functions `mis_rule_ok`, `mis_recipients_ok`, `mis_next_run` (IST), `mis_take` (service role: the due schedules, each moved on at once), `mis_cloud_gst` (service role: the server's GST working read as a member of the schedule's firm); explicit GRANTs; the private bucket `mis-reports` with a read policy by the firm's folder, and the timer `mis-run-due` (every 15 minutes, only when a schedule is due and app_settings `mis_run` holds the function's address; Vault `gst_cron_key`), each only where Storage / pg_cron are. Add-only, one transaction, `lock_timeout` 10 s, safe twice. Runs any time after 97. Then deploy `mis-run` and add the app_settings row. `tests/run_migration100.py` |
| 102 | `server/video-calls/migration-102-video-calls.sql` (23-Oct-2026, calls inside FinCom stage 1, Work together, the remote-help log; the owner's approval of 23-Oct-2026; branch `next-video-calls`; file md5 578b11f5e822af1b392b64be274f8daf; **NOT run on staging**: the coordinator runs it) | twelve new tables (`call_batches`, `call_batch_members`, `call_rooms`, `call_participants`, `call_invites`, `call_messages`, `call_recordings`, `call_pieces`, `call_transcripts`, `call_consents`, `call_client_settings`, `call_remote_sessions`; RLS on, members read their firm's rows, a class's room, chat, recordings and transcript only the batch's members (by sign-in email) and the owner; a room's channel key, a guest's code hash and a Cloudflare session never readable by a member (column grants); every write through the fincom-call function, service role); four functions (`call_batch_visible`, `call_room_visible`, `call_client_setting_set` and `call_recording_delete` for the owner, `call_retention_sweep` service role only); the private buckets `call-recordings` (50 MB a piece) and `call-files` (20 MB) with a read policy by the firm's folder (a class's folder only for its batch); the timer `call-retention` (daily, soft delete only), each only where Storage / pg_cron are. Explicit GRANTs per ROUND 101. Add-only, one transaction, `lock_timeout` 10 s, safe twice. Runs any time after 97 (independent of 101, the auto-posting one). Then deploy `fincom-call` (verify_jwt off). `tests/run_migration102.py` (RED_WITHOUT_102=1 fails) |
| 103 | `server/video-calls/migration-103-call-codes.sql` (23-Oct-2026, calls like Meet and live translated subtitles; branch `next-calls-meet`; file md5 d45517beebe4fd486cacc4d93f17703e; **NOT run on staging**: the owner runs it in the SQL editor) | add-only: `call_rooms.code` (abc-defg-hij, ten letters without i, l, o; a check of its form and a unique index; every room already there given one, safe twice; select granted to authenticated as one more column); `call_pieces.lang`; two tables, RLS on: `call_code_tries` (wrong meeting codes per address hash and asks to join per room, a time window each; service role only) and `call_captions` (live subtitles kept only while a call is recorded and the speaker stayed after the notice; members read their firm's, a class's only the batch and the owner; writes service role only); functions `call_new_code()` and `call_code_hit(key, secs, max, add)`, service role only. Explicit GRANTs per ROUND 101. One transaction, `lock_timeout` 10 s. Runs after 102. Then deploy `fincom-call` and `fincom-transcribe` of next-calls-meet. `tests/run_migration103.py` (RED_WITHOUT_103=1 fails) |
| 104 | `server/tally-cloud/migration-104-tally-connect-steps.sql` (24-Oct-2026, the first-time Tally connection; the owner's OK of 24-Oct-2026; branch `next-tally-firstlink`; file md5 55810ae17deb15c3479fd02cccaf418e; **RUN ON STAGING 24-Oct-2026** by the coordinator) | add-only: one table `tally_connect_steps` (firm, member, time, the step the "Connect this computer" panel reached: waiting / found / other_user / old_bridge / wrong_code / code_ran_out / paired / link_failed / linked, the bridge's version, a short detail; never a code or key; RLS on, members read their firm's rows, no direct writes) and `tally_connect_step(p_step, p_version, p_detail)` (security definer, the caller's own firm, at most 60 rows a member an hour). Explicit GRANTs: anon nothing, authenticated select and execute. Safe twice. Runs any time after 97 (needs my_firm(), members). Then the app build (until 104 runs, the app's calls are refused and ignored). |
| 108 | `server/security/migration-108-client-timings.sql` (26-Oct-2026, branch `next-timings`; the owner: measure the real round trip from the office to the cloud; file md5 in tests/run_migration108.py's first line; **NOT run on staging**) | add-only: one table `client_timings` (firm and user from the defaults my_firm() / auth.uid(), time, the browser and system in a few words, the connection's type / rtt / downlink, `summary` jsonb: per kind of request (rest/<table> read|save, rpc/<fn>, fn/<function>, storage/<op>, auth/<step>, realtime/<what>, site/<file type>, open/<step>, books/<step> of a client's books opening) the count, p50, p95, max, average, a histogram on fixed bounds, bytes; never an address, id or value; at most 32 KB; RLS on: a member inserts rows for themself and their firm only, dated now; the firm's owner and a platform administrator read), `client_timings_report(hours)` (security invoker: per kind p50 / p95 from the summed histograms) and the view `client_timings_summary` (security_invoker; 24 h and 7 days), `client_timings_sweep()` (service role; rows over 30 days) with the pg_cron job `client-timings-retention` where pg_cron is. Explicit GRANTs: anon nothing; authenticated select + insert on the table (under RLS), the report and the view; service_role all. One transaction, `lock_timeout` 10 s, safe twice. Runs any time after 97 (needs my_firm(), is_superadmin(), members). Then the app build (until 108 runs, the app's rows are refused and it stops trying after three a page). `tests/run_migration108.py` (RED_WITHOUT_108=1 fails) |
| 110 | `server/tally-cloud/migration-110-tally-link-record.sql` (26-Oct-2026, stages 1 and 2 of "Stable Tally linking", the owner's approval of 26-Oct-2026: ONE cloud link record per client and Tally company; branch `next-link-record`; file md5 6cc769d520fe5a021382c22bb24b4145; **NOT run on staging**: the owner reads it and runs it; 107, 108, 109 are other branches') | add-only: tables `tally_links` (firm, book; client, the company's Tally GUID, its name for display, computer, posting allowed, linked / unlinked, who and when, version, and the DATA LOCATION read: computer + Tally's data folder, else computer + port, from bridge 2.4.7's beat; RLS on, members read their firm's rows, no direct writes; one live link per GUID), `tally_link_places` (each data location a linked company's data came from: chosen / waiting / not_used; the same company in two places waits for an owner's choice, nothing from it applied; a copied data folder keeps the GUID, docs/tally-72-proof.md) and `tally_links_backfill` (the backfill's counts, service role only); `tally_link_set(p_company, p_client)` (link / unlink: tally_company_link's checks, a GUID linked to another client refused "already linked to <client>", the same GUID under a new name from the same data location follows the rename with its books, from another data location refused; linking allows posting), `tally_link_posting(p_book, p_allowed, p_version)` (an out-of-date version refused) for members who may write, `tally_link_place_choose(p_book, p_loc)` for owners; `tally_company_link` replaced to go through `tally_link_set`; triggers `tally_link_guard` / `tally_link_mirror` on tally_companies (tally-ingest's auto-link and a client's upload go into the record; another client's GUID not linked); for tally-ingest (service role): `tally_link_follow(p_firm, p_company, p_guid, p_device, p_bridge)` (a renamed company takes over its link once the old name is not reported for 15 minutes, only from the place read) and `tally_link_place_check(p_firm, p_book, p_device, p_bridge)` (each data call: the first place after a link is chosen, another is refused and kept waiting); helpers for the service role only; the posting guard (`tally_post_enqueue_core`, `tally_post_enqueue_to`, 54's text) reads the record, not clients.data postTo. Backfill: one record per company linked today (client not deleted), posting allowed (the owner's decision), data location filled by the first data after the run; counts in a NOTICE and in tally_links_backfill (staging, read 26-Oct-2026: 8 links -> 8 records, all with a GUID, none shared; 5 clients' postTo not confirmed, now allowed; 1 postTo with no link). Explicit GRANTs: service_role always; authenticated select on tally_links / tally_link_places and execute on the member functions; anon nothing. One transaction, `lock_timeout` 10 s, safe twice. Runs after 54 (and after 104-109). Then tally-ingest of next-link-record (the rename follow and the data-location gate), then the app build. `tests/run_migration110.py` (RED_WITHOUT_110=1 fails) |
| 112 | `server/security/migration-112-auth-rate-limits.sql` (26-Oct-2026, branch `next-sec-pkce`, the owner: "Security of sign in and sign up page should be better"; file md5 7fac6463f597be233ae71705d2b5f0f1; **NOT run on staging**; 107-111 are taken by or assigned to other branches, so this is 112; tested twice on pg_stand: `tests/run_migration112.py`) | rate limits that hold across the signin and signup functions' running copies: `auth_rate_hits` (bucket, SHA-256 of the address or email, time; RLS on, service role only) and `auth_rate_hit` / `auth_rate_count` / `auth_rate_add` / `auth_rate_sweep` (service role only, grants explicit); the pg_cron job `auth-rate-sweep` (hourly, rows older than 2 days) made once where pg_cron is present. Add-only, one transaction, `lock_timeout` 10 s, safe twice. Deploy order: 112, then the `signin` and `signup` functions (each works without 112: the shared count is then skipped) |

Run on staging (corrected 04-Oct-2026, evening):
- 43 by the owner on 04-Oct-2026 (the seven function bodies checked against this file by md5 of prosrc: identical).
- 44 by the owner on 04-Oct-2026, verified by md5 of prosrc against this file: identical.
- 45 by Claude on 04-Oct-2026, verified by md5 of prosrc against this file: identical. The owner's instruction of 04-Oct named the three tables of its RESTRICT swap
  (tally_recorder_lines, tally_month_locks, tally_tieouts).
- tally-ingest **v33** deployed on 04-Oct-2026 from commit `2aa42bd` (v31 was the deploy after 43).
- 46: written 04-Oct-2026 (round 19), not yet run on staging. It runs after 45; tally-ingest does not depend on it (without
- **50: run on staging by the owner on 05-Oct-2026 (~10:00 IST; Claude's tool timed out on the whole file, so the owner ran it in the SQL Editor; Claude had applied part 50b and the state CHECK, both identical text). All five function md5s checked by Claude: tally_recorder_line 8ac8ea2d, tally_ingest_delete 09ec611a, tally_recorder_apply 25f02b91, tally_recorder_release_day b44bd07e, tally_days_recorder_release 4248dcfb; two statement triggers on tally_days, two held indexes, state CHECK with 'replaced'; the four held lines carry the new words; 4,016 live entries, ledger-day total 0.00.** migration-50-parts/ holds the same text in four pasteable parts.
- **49: run on staging by Claude on 05-Oct-2026 (~00:55 IST) from 80ec84c (no "delete from"); its five function md5s matched the file
  (tally_post_row_keys 2f42d410, _hide f0a7ea24, _remove a194932e, _restore 92460317, _flags_now ef30d9c5).** Runs after 48.
- **47: run on staging by Claude on 04-Oct-2026 (~19:45 IST) from d41237f; all 19 function md5s matched the file; cron jobs listed;
  the drain and the gap scan ran under pg_cron and succeeded. 48: run by the owner on 04-Oct-2026; its five md5s matched; figures
  unchanged (2,754 live entries, 7,040 lines, ledger-day total 0.00). tally-ingest v35 deployed from d41237f, four files
  byte-identical (index.ts 16bb6760...).** History below.
- 47: written 04-Oct-2026 (round 20 part c). It runs after 46; Claude runs it after its review and checks
  md5(prosrc) of its nine functions against the file (the numbers are printed by `tests/run_migration47.py`, and listed in the
  round's report), then lists `cron.job` (four jobs: tally-recorder-drain `30 seconds`, tally-alert-gaps `*/10 * * * *`,
  tally-alert-silent `*/30 3-13 * * 1-6`, tally-alert-summary `30 13 * * *`) and runs one gap scan. tally-ingest (round 20) works
  without it: more than 50 full lines are applied directly (no queue), upload_new answers 'unknown kind' (the app hands the file
  over the old way), the beat leaves out recorderSource.
- 48: written 04-Oct-2026 (round 20 part c); it holds "delete from", so it is posted whole for the owner to run in the SQL
  Editor, after 47. tally-ingest does not depend on it (the same calls; 48 only makes tally_recorder_apply faster: 500 lines on
  one day 19.0 s -> 3.7 s on the stand).
  the column the beat answers `trialTools: false`; without 46's `tally_start_point` the answer carries no `otherCompany` and
  44's rule applies: another GUID moves the point). Run 46 before deploying the round-19 tally-ingest. After it runs, check
  md5(prosrc) of `tally_device_trial_tools` and `tally_start_point` against the numbers in the table above.

## tally-ingest (server/tally-cloud/index.ts): which kind calls which function, with which arguments

| Function | Arguments | Called by (kind) |
|---|---|---|
| `tally_ledger_round_batch` | `p_book uuid, p_round text, p_rows int, p_rows_read int, p_complete bool, p_device uuid, p_bridge text, p_seen jsonb` (8; the 7-argument one is a wrapper) | `ledger_list`, every batch |
| `tally_ledger_rename` | `p_book uuid, p_guid text, p_from text, p_to text` | `ledger_list` (renames, and a GUID met under another name) |
| `tally_ledger_round_seen` | `p_book uuid, p_round text, p_seen jsonb` | `ledger_list`, after the upsert of the batch's rows |
| `tally_ledgers_mark_gone` | `p_book uuid, p_round text` (2; the 3-argument one is the first 34's, untouched) | `ledger_list`, the last batch of a round |
| `tally_ingest_ledgers_g` | `p_book, p_from, p_open_as_on, p_ledgers, p_groups, p_list, p_complete, p_count` (8; 6 and 5 as fallbacks) | `ledgers` (a full list) |
| `tally_year_openings` | `p_book uuid` | `ledger_list` (rows added or openings changed), `ledgers` |
| `tally_ingest_day` | `p_book uuid, p_day date, p_vouchers jsonb, p_lines jsonb, p_n int, p_alter bigint, p_bytes int` (+ `p_empty bool` when the bridge sends `empty: true`; 39) | `days` (and the re-read of kept files) |
| `tally_recorder_apply` | `p_firm uuid, p_book uuid, p_device uuid, p_lines jsonb` (44) | `recorder_lines` (each line cleaned; the add-on's `xml` read with parse.js into `vouchers` / `lines`) |
| `tally_start_point` | `p_firm uuid, p_book uuid, p_guid text, p_altvch bigint, p_altmst bigint, p_device uuid, p_bridge text` (44; replaced by 46, same arguments) | `start_point`; and (round 19) `beat`, once per company with a GUID and an ALTVCHID per 5 minutes, before the gap check (the bridge's `startPoint` numbers when of that GUID, else the numbers now); an `otherCompany` answer (46): no gap check for that company, logged once |
| `tally_recorder_gap_check` | `p_book uuid, p_device uuid, p_altvchid bigint, p_at timestamptz` (44; 45 replaces it, same arguments) | `beat`, once per company carrying `altvchid` (at most 20), read from `companies[]` first, else the top-level `changeNumbers` of bridge 2.1.9 (round 19); a zoneless time from the bridge is IST; a failure logged with the company (a missing function once per cold start) |
| `tally_post_window_save` | `p_firm uuid, p_job uuid, p_device uuid, p_a0 bigint, p_a1 bigint, p_vch bigint, p_mst bigint, p_guid text` (45; 8 arguments since the review, the 7-argument form never ran) | `posts_update` carrying `window` {a0, a1, vouchersCreated, mastersCreated, guid}, after the update's own checks and its row stored (bounds checked first; a bad one logged and ignored) |
| `tally_recorder_short_held` / `tally_recorder_short_retry` | `p_firm uuid, p_job uuid` / `p_firm uuid, p_book uuid, p_lines jsonb` (45) | `posts_update` with an acceptance: the job's short lines held "matches no posting" are read, built from the posted XML, re-run on the same rows |
| `tally_recorder_enqueue` | `p_firm uuid, p_book uuid, p_device uuid, p_lines jsonb` (47) | `recorder_lines` carrying more than 50 full lines (an entry body read from the xml): the cleaned lines as ONE message, answered `{queued: n}`; a cloud without 47: `tally_recorder_apply` as before |
| `tally_work_send` (kind upload) | `p_msg jsonb`: `{job, firm, book, upload: {path, size, from, range, ...}}` (13; 47's `tally_jobs.upload` and kind 'upload') | `upload_done` (the split's first piece) and each split piece (the next piece; the day files as the existing `{days: [{day, gz}]}` pieces) |
| `tally_post_xml_for` | `p_firm uuid, p_book uuid, p_fids text[]` (45) | `recorder_lines`, once per call carrying short lines (their FinCom ids); the XML read with parse.js into the lines' bodies |
| `tally_post_take` | `p_device uuid` | `posts_take` (the answer carries the owner's releases in force) |
| `tally_post_id_accept` | `p_job uuid, p_id text, p_vch text` (`p_at` unused, kept in the signature) | `posts_update`, once per accepted id not yet stamped or released (a `needsReview` + `accepted` result among them; and the fallback for a `byReply` ok result when 43 is missing) |
| `tally_post_id_accept_reply` | `p_job uuid, p_id text, p_vch text, p_batch_end text, p_batch_n integer` (43) | `posts_update`, once per `byReply` + `ok` result not yet stamped |
| `tally_post_id_release` | `p_job uuid, p_id text, p_why text` | `posts_update`, once per refused / not-found id not yet released |
| `tally_lease_take` / `tally_lease_release` | as migration 32 / 37; with 55 the 7-argument `tally_lease_take(..., p_purpose)` when the bridge says `purpose` (else the 6-argument one) | `lease_take` / `lease_release` |
| `tally_post_checks_for` / `tally_post_check_report` | `p_device uuid, p_bridge text, p_main boolean` / `p_check bigint, p_device uuid, p_bridge text, p_main boolean, p_company text, p_result text, p_vch text, p_master text, p_words text` (55) | `beat` (counted with the postings), `posts_take` (`checks`), `post_check` |
| `tally_read_stop` / `tally_read_resume`, `tally_release_*`, `tally_baseline_clear`, the owner's `tally_post_job_mark_posted` / `tally_post_id_release_owner` / `tally_ledger_rename_confirm` / `tally_device_post_settings` (43), `tally_month_lock` / `tally_month_unlock` / `tally_recorder_release_held` / `tally_tieout_save` / `tally_recorder_silent` (44), `tally_device_trial_tools` (46), `tally_device_recorder_source` / `tally_alert_read` (47, the app), the readers | members (the app), not tally-ingest | — |

## The rule: never re-run 35 after 34

Migration 34 was written after 35 and replaces the two release functions with the allow-list check. Running the old
migration 35 after 34 put back the older functions without that check (staging, 02-Oct: 32, 33, 35, 34, a revised 35,
then 34 part E again by hand). So:

- the two functions were **taken out of migration 35** (round 4); they live in migration 34 part E only, and the top of
  the 35 file says so;
- on a fresh database 35 still runs **before** 34 (34 needs `tally_bridge_releases` and `tally_devices`);
- **never run 35 after 34.** If it happens anyway, run 34 again at once;
- `tests/fixtures/migration-35-as-run-on-staging.sql` is the text as it ran on staging, kept as history (run_migration34
  loads it to start from staging's state); it is not a file to run.

## How to test the order

`python3 tests/run_migration_order.py` (pg_stand: a throwaway PostgreSQL, never staging; the pgmq, pg_cron and Storage pieces 47 needs
made plain by run_migration47.py's SCHEMA47) applies BOTH orders above, each
twice on its own database, over made-up rows and asserts (round 9: the function texts the two orders end with are identical;
38's sync and `tally_ingest_day` in force; the marks' keys restrict; round 5: an id Tally accepted stays live through a failed
or cancelled posting under the sync in force): every file runs twice and deletes nothing; `tally_release_approve` is
migration-34's (`pg_get_functiondef` contains `pilot_allowlist_measured`) and `tally_release_pilot` clears it; the 35
file no longer contains `create or replace function public.tally_release_`; migration-36's functions are there; every
function of 35, 34 and 36 is security definer with `search_path = public, pg_temp`. It runs in CI (`tests/ci/tests.txt`).

Each file also has its own test: `run_migration32.py`, `run_migration33.py`, `run_migration34.py` (starts from staging's
state: the 35 as run there, then 34), `run_migration35.py` (35, then 34 after it for the release checks),
`run_migration36.py` (staging's order with the first 34, then the made-up books through the real ingest path, the renames, the
readers without a zero line for an old name, the first round), `run_migration38.py` (staging's order then 38: ids live by
the words, marks never cascade, short reads mark nothing), `run_migration39.py` (the made-up books: a GST ledger's rename keeps
the GST summary, the owner's confirm, the empty-day flag, ids live by a confirmation), `run_migration40.py` (string- and object-valued
items carried with `carried` set and data untouched, the clash, the taken/confirmed names, a version row without lines filled on the next read),
`run_migration41.py` (PostOnly never accepted, the empty-read record and its cap, a deleted item never revived),
`run_migration42.py` (the second empty read for any day with live entries, n never zeroed by a read that marked nothing, a short read in between, the record cleared by a file with entries),
`run_migration44.py` (run_migration43.py's own checks again with 44 applied after 43; the entry path, the delete, the recorder lines and duplicates, owner item 8 (an uploaded day then a recorder line, and the reverse: one row, versions kept, the trial balance unchanged), the same day book uploaded twice (nothing new) and again with one entry changed (updated in place, the old version kept), month locks on both paths, tie-outs, the starting point, the gap and the silent PC, the ten search_paths, RLS on every table of 32-44 and a search_path on every function), `run_migration45.py` (run_migration44.py's own checks again with 45 applied after 44; the posting window and the gap check: 100 posted with no recorder line gives no gap, with or without a window, the next beat too, a window not fully accounted named, never subtracted twice; 500 short lines matched and built once, again duplicate, the day book after them changing nothing; held when no posting matches; the realtime publication; the RESTRICT foreign keys; the review's scenarios G1-G7, G10, G12 and L4, L10, M6 by name, 500 unknown ids over 200,000 under 2 s, the lock timeout, the privileges under Supabase's defaults), `run_migration46.py` (46 twice and a third time: the column off for every computer, the owner on / off, staff, another firm, a revoked computer refused, the grants under Supabase's default privileges, no `delete from`, the md5 of each body; review 46 H1: two PCs' GUIDs alternating never move the starting point, a GUID-less start stamped with its gap kept, a point moved before 46 flagged, afresh once after the owner's baseline clear), `run_recorder_server.py` (tally-ingest's recorder_lines, start_point and the beat's change numbers under Deno, the database answering; round 19: both beat shapes, 2.1.9's top-level and 2.1.10's companies[], the start recorded once and 'up to 2 changes not received since', FinCom's postings still subtracted; review 46: two PCs of a same-named company never move the starting point and the other company gets no gap check, a GUID-less start stamped, tally_book_for once per company per 5 minutes, a check time ahead of now taken as now, the check's time from changeNumbers only and only the bridge's exact zone-less form read as IST; 45: posts_update's window with the company GUID, saved only after the update's checks, 500 short lines through parse.js, the day book after, a short 'altered' line never built from the posting, a held short line applied by the acceptance), `run_migration43.py` (a read fault every 25 hours for five nights marks nothing, a genuine 3-day emptying marks on the second read, the owner's posting settings, the reply stamp, the reply states in taken / settle / job_accepted / the sync, no new column named like a function's local),
`run_migration36b.py` (acceptance, the owner's mark and release, the four routes a posting Tally accepted can never be sent
again by: Retry, Post again, the requeue, a new posting for the same id), `run_migration37.py` (36b applied before 37).
Round 20: `run_migration47.py` (the queue in order, retries and failures with words, the drain as pg_cron runs it; the alert
jobs on a populated database leave every other table's md5 unchanged, one alert per kind, book or computer and day, read
marking by members only; recorder_source the owner's only; the bucket's policies; the rename by GUID; the upload job kind; run
twice and a third time; no "delete from"), `run_migration48.py` (the owner's condition, two databases old / new; the numbers
printed), `run_upload_split.py` (tally-ingest's upload kinds and byte-range split against the browser's split), and
`run_migration_order.py` with 47 and 48 in both orders.
Round 21 (docs/reviews/migration-47-48-review.md, all of H1 and M1-M8 fixed): `run_migration47.py` runs on the REAL pgmq
1.5.1 when it can be installed (its plain-SQL text from GitHub, made an extension of pg_stand; else the stand-in, said in
the first line; `PGMQ_STUB=1` forces it) and checks the book's order through `tally_recorder_send`, a failed send's lines,
alert and gap, the pg_cron procedure `tally_recorder_drain_run` under a statement timeout and a lock wait, the queue's
tables closed, the exact kind CHECK swap (and its refusal), the ledger rename's AlterID, `tally_upload_advance`, and L5-L8;
`run_migration48.py` also the 90-day archive retention (48 holds it: 47 removes no row), L6, L9, L10 and the rename rule
on both databases; `run_recorder_server.py` H1 through tally-ingest; `run_upload_split.py` M2-M5 and L2-L5. pg_cron's
'tally-recorder-drain' now runs `call public.tally_recorder_drain_run(15000)`; 48 adds 'tally-recorder-archive-trim'
(`17 21 * * *` UTC, 02:47 IST). Order unchanged: 47 after 46, 48 after 47.
FinCom Bridge 2.3.0 (05-Oct-2026): `migration-54-post-target-bridge.sql` runs after 53 in both orders (add-only, one
transaction, safe twice): `tally_post_jobs.target_bridge`, `tally_bridge_prefs` (changes only, per bridge),
`tally_member_bridges` (the member's bridge), `tally_post_enqueue_to` and `tally_post_take_for`. Tested by
`run_migration54.py` and `run_migration_order.py` (54 in both orders). tally-ingest works without it (the old hand-out).
Decisions B and D (05-Oct-2026): `migration-55-settle-and-lease.sql` runs after 54 in both orders (add-only, one
transaction, `lock_timeout` 10 s, no "delete from", safe twice). B: any member who may write (owner or staff) settles an
uncertain posting, a reason required, the name and time kept: `tally_post_job_mark_posted` (any member; `tally_post_mark_core`),
`tally_post_settle_ask` ("Not in Tally - post again": a row in `tally_post_checks` for the posting's own bridge; nothing
released, nothing sent), `tally_post_checks_for` / `tally_post_check_report` (the service role: tally-ingest's `posts_take`
carries the checks, `post_check` the answer): found -> marked posted with the voucher found; not found in that exact company
by the posting's bridge -> released (`tally_post_release_core`) and sent again once; Tally not asked -> keeps waiting.
`tally_post_id_release_owner` is refused without that "not found". D: `tally_company_lease.purpose` ('post' / 'read') and
`want_post_*`; the 7-argument `tally_lease_take(..., p_purpose)`: a posting finding a read records its want, the reader's
renewal hands the lease over, a posting never yields, a lease given up is kept for the waiting posting; the 6-argument
call (an older bridge) has no purpose and is never asked to yield. Tested by `run_migration55.py` and
`run_migration_order.py` (55 in both orders). tally-ingest works without it (the 6-argument lease; no checks).
FinCom Bridge 2.3.0 fix (06-Oct-2026): `migration-56-keep-fields.sql` runs after 55 in both orders (add-only, one
transaction, `lock_timeout` 10 s, no "delete from", safe twice; live on staging). A recorder line applied to an entry
loaded from a Day Book blanked what the live request does not fetch (GSTIN, place of supply, ref no. / date, company GSTIN,
a line's HSN / rate). `tally_ingest_entries(book, vouchers, lines, p_rebuild, p_keep)` (5 arguments, granted to nobody):
with `p_keep` true a blank sent value is filled from the stored entry (`tally_recorder_keep_vouchers`: GSTIN, pos, ref and
ref date only when the party is the same; the company GSTIN always; a malformed ref date passed as sent) and a line's blank
HSN / rate from the entry's current lines, ledger by ledger (`tally_recorder_pair_lines`, the same in the repair): one HSN
and rate on all the stored lines of the ledger -> carried to every line; else the same amounts as stored -> each line the
values of its amount; else blank), then 48's 4-argument form runs unchanged; a sent non-blank value always wins; an entry
marked `"full": true` (2.3.1 part A) is passed as sent: blanks included, as Tally has them (the owner, 06-Oct-2026: "let
blanks through for every field the 2.3.1 request fetches in full; keep the guard only for lines from a bridge older than
2.3.1 that did not ask for the field"). tally-ingest marks an entry so only when bridge 2.3.1 marks its line `"full": true`,
which it does only for a body that answers its own entry request (FinComVoucherByMaster / ByNumber, which asks for the party
GSTIN, place of supply, ref, ref date, company GSTIN and the lines' HSN and rate); never guessed from the body. A 2.3.0
bridge's line (no mark) is kept as before, and the repair skips a marked entry. A Day Book is never marked and stays
authoritative as before. 56 itself is unchanged (live on staging). No line order is used (`tally_lines` has no order column). `tally_recorder_line` = 53's text with that one
call passing `true`. 48's 4-argument and 44's 3-argument forms and `tally_ingest_day` are untouched: a Day Book stays
authoritative. The repair, not run by the migration: `tally_recorder_restore_fields(book, p_dry_run)` (service role /
owner; the 1-argument form restores): the dry run answers the count and the list (type, number, date, fields); the run
writes only blank fields from the latest earlier version (same party for GSTIN / pos / ref / ref date) when every later
version is a recorder one and the day was not read from a Day Book since, one row a restored field in
`tally_recorder_restore_log` (add-only, RLS, kept; run, entry, field, value, old blank, version AlterID, time), and answers
the live entry count and ledger-day total before and after. `tally_recorder_blanked(book)` lists the same read-only;
`tests/check_recorder_blanked.sql` is the plain read-only query (`psql -v book=<uuid>`, runs before 56 too).
`tally_unknown_ledger_entries(book)` (members; null: the firm's books): live entries naming a ledger FinCom does not have,
listed in plain words on Sync activity and the client's Books page. Tested by `run_migration56.py`,
`run_migration_order.py` (56 in both orders) and `run_unknown_ledgers_ui.py`.
FinCom Bridge 2.3.1 part A (06-Oct-2026): `migration-57-entry-details.sql` runs after 56 in both orders (add-only, one
transaction, `lock_timeout` 10 s, no "delete from", safe twice; NOT yet run on staging). It stores the whole entry the
2.3.1 request fetches and parse.js reads (one reader for the Day Book and the entry body): `tally_vouchers` + `irn`,
`irn_ack_no`, `irn_ack_date`, `eway_no`, `check_notes` (the accuracy checks' plain words, `[]` when none); the tables
`tally_ledgers.tds_deductee_type` (the party ledger master's TDSDEDUCTEETYPE, written by the ledger list once part B
fetches it); `tally_tds_lines.section_from` (the section is Tally's own from the entry's bill-wise detail
TDSDEDUCTEESECTIONNUMBER, else written in the nature of payment's name, else blank); `tally_tds_details(book)` (members of
the firm, as 56's unknown-ledger list: the TDS details with the deductee type the ledger has now); `tally_item_lines` (item, qty, unit, rate, taxable, HSN / SAC and GST rate Tally applied to the line, CGST / SGST / IGST /
cess worked out from the line's rate and taxable value: Tally 7.1 writes no tax amount per item line, `tax_basis` says
so), `tally_cost_allocs`, `tally_bank_allocs`, `tally_tds_lines` (RLS: the firm's members read; rows of an earlier version
marked `gone_at`, never removed); `tally_bills.due` (a due date given as a date). `tally_ingest_details(book, vouchers,
p_keep)` (granted to nobody) writes them, called by 56's 5-argument `tally_ingest_entries` after 48's 4-argument form; a
Day Book (`tally_ingest_day`, now through the 5-argument form with `p_keep` false) is authoritative, a recorder line
(`p_keep` true) never blanks a stored value. tally-ingest does not mark entries `"full": true`, so 56's keep stays in force
for the recorder path: a value removed in Tally reaches the copy by a Day Book upload. `tally_ingest_delete` = 50's text
but a delete or cancel of an entry never in the copy settles at once ("nothing to remove: the entry is not in FinCom's
copy and no longer counts in Tally", kept visible); a later body bringing that GUID is deleted (cancelled) again. The
owner's review and re-review M-B (06-Oct-2026) for one settled so WITHOUT an AlterID (recorded in `tally_nothing_removed`,
57, add-only, RLS on, the service role's only): a DELETE is applied again to any later body of its GUID (Tally never brings
a deleted voucher's GUID back); a CANCEL only to a body at or below Tally's voucher counter (ALTVCHID) at the time of the
cancel, which bridge 2.3.1 reads with FinComCompany and sends on the line (payload `vchCounter`): a body above it is a
later change in Tally, applied normally; with no counter, at most once. A delete or cancel with an AlterID is bounded by
it as before. 50's day
release re-applies only a delete (cancel) applied above the day's AlterID (never one without an AlterID), so it needs no
change; 60's R3-L2 (a create late below a cancel, then cancelled again) acts only when the cancel has an AlterID and the
create's is below it, so it is bounded the same way.
The accuracy checks themselves run in tally-ingest. The owner's rule after review (06-Oct-2026): a recorder body is held
(nothing of it applied) only when its ledger lines do not total zero; any other check failing (item taxable plus tax
against the ledger lines, bill-wise, cost centres) applies the entry with the words in `check_notes` (and the line's
payload `checkNotes`, shown in Sync activity); a Day Book entry likewise comes in with its words in `check_notes`. No
migration holds on the checks: 57 only stores the words. tally-ingest works without 57 (the details
are then not stored). Tested by `run_migration57.py`, `run_migration_order.py` (57 in both orders), `run_parta_server.py`
(through tally-ingest) and `run_parse_parta.mjs`.

Bridge 2.3.1 (06-Oct-2026, the 2.3.0 review's deferred cloud Low): `migration-58-lows.sql` runs after 57 in both orders
(it needs only 54 and 55; ... -> 56 -> 57 -> 58 -> 59 -> 60) (add-only, one transaction, `lock_timeout` 10 s, safe twice): on the seven tables 54 and 55 made
(`tally_bridge_prefs`, `tally_member_bridges`, `tally_bridge_ids`, `tally_bridge_alerts`, `tally_bridge_rollbacks`,
`tally_bridge_release_log`, `tally_post_checks`) all privileges revoked from anon and authenticated (54/55 revoked only
insert and update; Supabase's defaults left delete and the rest) and select granted back to authenticated; their id
sequences closed to both. Functions unchanged. Tested by `run_migration58.py`. Nothing in tally-ingest or the app needs it.

Bridge 2.3.1 (06-Oct-2026, the owner's decision on a ledger renamed in Tally): `migration-59-ledger-aliases.sql` runs
after 58 and before 60 in both orders (add-only, one transaction, `lock_timeout` 10 s, no "delete from", safe twice; no
function; NOT yet run on staging). One table, `tally_ledger_aliases` (book_id, tally_name -> fincom_name, tally_guid,
seen_at; key (book_id, tally_name); RLS: the firm's members read; written by tally-ingest only). When the ledger the bridge
fetched by name for an entry (FinComLedgerByName) has the Tally GUID of a ledger FinCom holds under another name, the new
name is recorded here (the note for 2.3.2's rename; 2.3.1 does not rename), and an entry using the new name is applied
under FinCom's ledger (its lines' ledger names mapped, the amounts untouched; the balance guard still first). Re-review
M-A (06-Oct-2026): an alias never maps by itself: every entry naming it is held and the ledger fetched by its name; only
a fetch made after that hold (`confirmed_at` above the hold) that gives the alias's GUID maps the entry when it comes
again (its ":resolved"); another GUID ends the alias and the new ledger is added and used. Review H2 (06-Oct-2026): `confirmed_at` and `ended_at` (add-only); an alias is used only once a
fetch by its name confirmed the GUID and while it is not ended; it ends (kept) when its GUID is seen under another name
or its name with another GUID (ledger_changes, ledger_list), so a new ledger reusing an old name is held and fetched,
never put on the old ledger. A cloud without 59 records nothing and such an entry keeps waiting, as before. Tested by
`run_migration59.py`, `run_migration_order.py` (59 in both orders) and `run_recorder_server.py` (through tally-ingest).
Changed by the owner's decision of 15-Oct-2026 (migration 89, branch `next-ledger-fetch`): "2.3.1 does not rename" and
2.3.2's "a ledger change renames nothing" no longer hold. A ledger change from Tally carrying the GUID of a ledger FinCom
holds under another name renames it (`tally_ledger_rename_from_tally`, through `tally_ledger_rename`), the old name kept in
`tally_ledger_aliases` (old -> new); refused when the trial balance would change (nothing changed, held with words in
`tally_ledger_rename_holds`), and then the 2.3.1 alias above is kept as before.

Bridge 2.3.1 (06-Oct-2026, the migration-50 review's round-3 Lows): `migration-60-recorder-lows.sql` runs after 56 and 57
in both orders (fresh and staging: ... -> 55 -> 56 -> 57 -> 58 -> 59 -> 60; independent of 58 and 59; add-only, one transaction,
`lock_timeout` 10 s, no "delete from", safe twice; NOT yet run on staging). One function replaced, `tally_recorder_line`
(56's text, which 57 does not replace; the lines marked "60" changed; granted to nobody): a delete or cancel under the
add-on's placeholder GUID is held as a GUID-less one (R3-L1: twice it broke the line's call); a create late below a cancel
applied for its GUID is applied and cancelled again, below a delete 'stale' as before (R3-L2); a GUID-less delete with no
date promises no Day Book (R3-L3). The owner's "nothing to remove" (08:05) is 57's (`tally_ingest_delete`), not repeated.
Tested by `run_migration60.py` (on 56 -> 57 -> 58) and `run_migration_order.py` (56 -> 57 -> 58 -> 59 -> 60 in both orders).

Next bridge release after 2.3.1 (07-Oct-2026, the owner's decision, option A: "Work out the rate as tax divided by
assessable amount where Tally stores 0, and mark it as worked out"): `migration-62-tds-rate-worked-out.sql` runs after 57
(staging, where 58, 59, 60 and 61 have run: ... -> 57 -> 58 -> 59 -> 60 -> 61 -> 62; a fresh database the same; it needs
only 57 and touches nothing of 58 .. 61; add-only, one transaction, `lock_timeout` 10 s, no "delete from", safe twice; NOT
yet run on staging). One column, `tally_tds_lines.rate_worked_out` (boolean, default false: the rate is Tally's own), and
one function replaced, `tally_ingest_details` (57's text with the lines marked "62" changed; granted to nobody): a TDS row
keeps parse.js's `rateWorkedOut` (Tally 7.1 stores TAXRATE 0 on an entry keyed on its screen; the reader works the rate
out from the Income Tax sub-category's tax and assessable amount). `tally_tds_details(book)` is not replaced (its columns
would change); the mark is read from `tally_tds_lines`, which the firm's members read. tally-ingest needs no change (it
passes each TDS detail's fields on as they are); a cloud without 62 stores the worked-out rate without the mark. Tested by
`run_migration62.py` (on the real S5 capture of run 37492981527) and `run_migration_order.py` (62 in both orders, after 61,
privileges, when that file is in the tree). Numbers taken on other branches: 61 privileges (perms-61), 63 outbox, 64
realtime, 65 selfcheck, 66 masterhook.

Next release (07-Oct-2026, branch next-outbox; NOT run anywhere): `migration-63-recorder-repeat.sql` runs after 60 (and 61, 62 of other branches; independent of them) in both
orders (... -> 59 -> 60 -> 63; add-only, one transaction, `lock_timeout` 10 s, no "delete from", safe twice). FinCom ignores
a repeat of a recorder line: `tally_recorder_line` (60's text, the lines marked "63" added; granted to nobody) answers a NEW
arrival whose book, computer and line id (and "again" marker, when the bridge sends one) match a row already there
'duplicate' with already: true and the first row's state, never storing or applying it again; a 'failed' row and an
unmarked ":resolved" line whose last row is held (2.3.1's deliberate resend) are not repeats. One index (book_id, line_id),
not unique (the rows since 44 hold repeats, and a ":resolved" line is resent on purpose). Tested on pg_stand only:
tests/run_migration63.py, tests/run_recorder_repeat_server.py, tests/run_migration_order.py.

Next release (07-Oct-2026, branch next-realtime; NOT run anywhere): `migration-64-pages-live.sql` runs after 60 in both
orders (... -> 59 -> 60 -> 64; independent of 61, 62 and 63 of other branches; add-only, one transaction, `lock_timeout`
10 s, no "delete from", safe twice). Look up, the ledgers and Sync activity refresh by themselves: tally_book_changes (one
row per book; RLS, the firm reads; never deleted), written once per transaction by statement triggers on the copy's five
tables (tally_book_changed, never failing the write), and the supabase_realtime publication gets tally_book_changes,
tally_sync_cursor, tally_month_locks and tally_tieouts. The copy's own tables are NOT published: tally_lines has no replica
identity (its deletes would fail), Realtime sends DELETE events' keys to every firm, and a day read is thousands of rows.
Tested on pg_stand only: tests/run_migration64.py, tests/run_migration_order.py; the pages: tests/run_pages_live.py.

Next release (07-Oct-2026, item e: the nightly self-check; `docs/selfcheck-requests-for-approval.md`):
`migration-65-selfchecks.sql` runs after 60 in both orders (fresh and staging: ... -> 58 -> 59 -> 60 -> 65), and after 61
(privileges, run on staging), 62 (TDS), 63 (outbox) and 64 (realtime) where they ran: it touches none of their objects. It
needs 32's `tally_vouchers.deleted_at`, 33's `tally_ledgers.merged_into`, 44's `tally_ledger_day_rebuild` counting and 47's
`tally_service_or_owner()`; add-only, one transaction, `lock_timeout` 10 s, no "delete from", nothing dropped, safe twice;
NOT yet run on staging; md5 eabe7dda1e8a12a11e0d9fa71ab46b7f. One new table, `tally_selfchecks` (one row per nightly check,
never updated; RLS: the firm's members read; written by tally-ingest only; anon nothing, authenticated select only, its
sequence closed to both), and four new functions, none replacing another: `tally_selfcheck_compare` (which of Tally's
listed entries the copy lacks), `tally_selfcheck_copy` (the copy's own trial balance against openings and entries),
`tally_selfcheck_words` and `tally_selfcheck_record`; security definer, search_path public, pg_temp, the service role only.
Without it tally-ingest's kind `selfcheck` answers 503 notReady and the bridge does not ask again that night; the Tally
page shows no line. Tested by `run_migration65.py` (on 32 -> ... -> 60) and `run_migration_order.py` (65 in both orders).

Branch next-masterhook (07-Oct-2026, the add-on's master forms): `migration-66-recorder-masters.sql` (number assigned by the
coordinator; 61-65 belong to other branches) runs after 44 in any order relative to 61-65 (add-only, one transaction,
`lock_timeout` 10 s, no "delete from", safe twice; NOT run anywhere: written only). One new table `tally_recorder_masters`
(heads only: master_type, name, parent, object_guid, master_id, alter_id, saved_at, pc, tally_user, bridge; unique
(book_id, line_id); RLS: the firm reads its own rows; nobody writes directly) and one new function
`tally_recorder_masters_save(p_firm, p_book, p_device, p_lines)` (service role only) that keeps master_created /
master_altered lines ('kept' / 'duplicate'). tally-ingest's recorder_lines sends those lines there; a cloud without 66
answers them 'failed' with words and handles the rest of the call as before. Tested by `run_migration66.py` and
`run_recorder_masters_server.py` (through tally-ingest under Deno).

next-renumber (08-Oct-2026, the owner's "renumbering yes"; a later release than 2.3.4): `migration-67-recorder-renumbered.sql`
runs after 60 in both orders (... -> 58 -> 59 -> 60 -> 67; add-only, one transaction, `lock_timeout` 10 s, no "delete from",
safe twice; NOT run on staging or production). One function replaced, `tally_recorder_line` (60's text, the lines marked "67"
changed; granted to nobody): an altered line WITH Tally's entry at exactly the AlterID the copy holds, numbered otherwise than
the copy, is applied (Tally renumbered the entry after an insert or delete: its AlterID does not move, tally-versions P9r),
instead of 'duplicate'; its words "renumbered in Tally: <type> <old> is <type> <new> now (the same AlterID n)". The numbers 61
to 66 and 69 are taken on other branches (61 perms-61, 62 next-tds, 63 next-outbox, 64 next-realtime, 65 next-selfcheck, 66
next-masterhook, 69 next-push); 63 and 69 replace `tally_recorder_line` too, so whichever of 63, 67, 69 lands later carries the
others' marked lines. Tested by `run_migration67.py` (on ... -> 58 -> 60) and `run_migration_order.py` (60 -> 67 in both orders).

FinCom Bridge 2.4.0 (release-240, 08-Oct-2026; NOT run anywhere): the next release's migrations run after 2.3.5's 68 and 70 (independent
of them): staging ... -> 60 -> 68 -> 70 -> 62 -> 63 -> 64 -> 65 -> 66 -> 67, a fresh database ... -> 60 -> 68 -> 70 -> 62 -> 67 -> 63 -> 64 ->
65 -> 66 (61, privileges, before 62 wherever its file is in the tree). **63 and 67 each replace `tally_recorder_line`: both files
carry ONE combined, add-only text** (60's text with the lines marked "63", a repeat of a line FinCom has answered 'duplicate'
with already: true, AND the lines marked "67", a renumbered entry applied), and each makes 63's index
`tally_recorder_lines_line` if it is not there; so whichever of the two runs last leaves the same function, in either order,
and neither one's behaviour is lost. `run_migration_order.py` runs them 63 -> 67 (staging) and 67 -> 63 (fresh) and requires
identical function texts; `run_migration63.py` and `run_migration67.py` check their own marked lines and that the other file
carries the same text. 69 (next-push, not in 2.4.0 yet) is to carry the same combined text with its lines marked "69" when it
is merged.

2.4.0 part 2 review (08-Oct-2026), next-outbox (63 still NOT run anywhere, so changed in place; add-only, safe twice):
- **M2, order with 67 and 69.** 63 (this branch), 67 (next-renumber) and 69 (next-push) each replace `tally_recorder_line`
  on 60's text. 63 now STOPS where the installed line carries "-- 67" or "-- 69" (raises "migration 63 is written on 60's
  tally_recorder_line, and migration 67 / 69 has run here ... (nothing changed)", the transaction rolled back, the index not
  made); 69 stops likewise where 63 has run. The release runs ONE combined definition (made by release-240's integrator),
  never two of these files over each other. Tested: run_migration63.py section 8.
- **M1 (the bridge).** A group FinCom answers 200 is no longer marked sent whole: a line answered 'failed' (a lock
  timeout, a deadlock, a line tally-ingest could not read) or left without a result stays on the PC (its offsets held) and
  goes again after RecorderRetrySec x 2^n (30 minutes at most). It is NEVER given up (the coordinator, 08-Oct-2026, the
  owner's "nothing lost"): after RecorderFailedTries failed answers (default 12, about 3.5 hours) it stays on the PC (its
  offset held, failed.txt kept), is sent every 30 minutes and no more often, and the beat carries it per company
  (recorderState: stuck, stuckSince, stuckDay); tally-ingest keeps that as tally_devices.info.beat.recorderStuck
  [{company, n, since, day}] and FinCom shows it under Needs you ("N saves from <PC> could not be stored in FinCom since
  HH:MM; FinCom keeps trying - if it continues, upload the Day Book for <day>"; the app part sits on the shared classifier
  of next-tallypage, branch next-outbox-app). Its tries, first failure, next try and words are kept with the held offset
  (sync\recorder-offsets.json "fails", written whole and atomically), so after a restart it keeps its count, its
  30-minute cap and its Needs you entry; the record goes when the line is taken. The other lines of the group are marked sent. A resend is stored once (63's repeat check: a failed
  row is no repeat, so the resend is applied; an applied one is answered "already have"). A cloud answer {queued: n}
  with no results at all (before round 20) is taken as before. Tests: outbox_failed_test.go.
- **L2.** failed.txt (no day in its name) read past a line not yet confirmed no longer keeps every sent id for ever
  (keepFrom "00000000"): the day that first happened is kept with the file's offset (`keep` in recorder-offsets.json)
  and the sent ids are kept from that day on. Test: TestOutboxFailedTxtKeepsFromItsDay.
- **L5.** run_migration63.py and run_recorder_repeat_server.py are in tests/ci/tests.txt (the latter on its own
  PostgreSQL port, 55463; run_enqueue_held_id.py has 55461).
- **Notes (L1, L3, L4).** Deploy order: run 63 BEFORE the tally-ingest of this branch (it reads `already` / `was` from 63's
  answers; on a cloud without 63 a repeat is stored again, as before) and before the 2.4.0 bridge goes out (the bridge
  resends every line not confirmed; without 63 such a resend is a second row). A line resent after a 'failed' answer
  reaches FinCom AFTER the lines that followed it in its group (the order of one book's lines is kept only among the
  lines that went together); FinCom's per-entry AlterID rules decide a late alter as for any line. The repeat check's
  index is not unique, and the look-up runs under the book's lock (tally_recorder_apply and the drain); its cost on
  staging's tally_recorder_lines is to be measured in the 2.4.0 gate (not measured here).

2.4.0 part 2 review (08-Oct-2026), next-masterhook (66 still NOT run anywhere, so changed in place; add-only, safe twice):
- **M1.** A Pay Head is a ledger in FinCom: its delete goes as `ledger_deleted` again (the ledger path: tally_recorder_line
  applies it to the ledger holding the line's GUID, as before the hook), never `master_deleted`; a Stock Item's or a
  Godown's delete goes as `master_deleted` with its type. Test: TestMasterHookDeleteKnownType (a Pay Head's delete).
- **L1.** `revoke all on public.tally_recorder_masters from anon` and on its id sequence from anon and authenticated
  (Supabase's default privileges grant every new table in public to anon). Test: run_migration66.py section 5.
- **L2 (the bridge, the rule of next-outbox's M1).** A line FinCom answers 'failed' (a master line on a cloud without 66,
  a lock timeout, a deadlock) or leaves without a result is not marked sent: it goes again after RecorderRetrySec x 2^n
  (30 minutes at most), never given up: from RecorderFailedTries (12) on it is sent every 30 minutes and the beat carries
  it per company (recorderState stuck / stuckSince / stuckDay; tally-ingest's part and FinCom's Needs you are on
  next-outbox and next-outbox-app); the other lines of the group are marked sent. Its tries, first failure and next try are kept with the offsets
  (sync\recorder-offsets.json "fails"), so a restart keeps its count, its 30-minute cap and its Needs you entry. The code
  is next-outbox's, the same text (without next-outbox's keepFrom). Test: TestMasterHookFailedNotMarkedSent.
- **L3.** tally-ingest keeps only the types the add-on hooks (Pay Head, Stock Item, Godown); a Unit or Employee line is
  'failed', "unknown master type", not kept. Stale comments put right. Test: run_recorder_masters_server.py.
- **L4.** 66 is in run_migration_order.py (after 60, both orders, twice) and in tests/ci/tests.txt with
  run_recorder_masters_server.py and run_ledger_delete_guid.py; run_migration66.py has its own port (30666; 62's test
  has 30620).
- Deploy order: run 66 before the tally-ingest of this branch and before the 2.4.0 bridge goes out (without 66 every
  master line is answered 'failed' and, with L2, kept on the PC and sent again every 30 minutes, shown under Needs you).

2.4.0 part 2 review (08-Oct-2026), on 62 (still NOT run on staging, so changed in place; add-only and safe twice as
before): **M1** the TDS details as the firm's members read them now carry the mark: `tally_tds_details_marked(book)`, a new
function (57's `tally_tds_details` with two columns more, `rate_worked_out` and `exempt`; security definer, `search_path =
public, pg_temp`; members and the service role, not anon); 57's `tally_tds_details` is left as it is. The TDS tab lists
the lines under "TDS on Tally's entries" with the rate in words: "2% · rate worked out: Tally stored 0 (TDS ÷ assessable
amount)", "0% · exempt in Tally: no rate worked out", or Tally's own rate alone (`TDS.tallyRateWords`;
`tests/run_tds_rate_words.py`). **L2** Tally's EXEMPTED Yes on a TDS line is kept: a second column,
`tally_tds_lines.exempt` (default false), and parse.js never works a rate out on such a line (it keeps Tally's stored rate
and marks `exempt: true`). The real S5 capture of run 37492981527 is such a line (EXEMPTED Yes, TAXRATE 0, tax 2,000 on
1,00,000): it now reads rate 0, exempt, not worked out; the working out is tested on the same capture with EXEMPTED set to
No. **L1, deploy order:** run 62 on staging BEFORE deploying the tally-ingest that carries this parse.js (a tally-ingest
deployed first would store each line through 57's text, without either mark, until 62 runs; the lines it stored keep
rate_worked_out and exempt false until their entry is read again). **L3, timing:** the cost of the wildcard TDS fetch
(ALLLEDGERENTRIES.TAXOBJECTALLOCATIONS.*, .SUBCATEGORYALLOCATION.*) on FinComVoucherByNumber and the time 62's
`tally_ingest_details` adds per entry are NOT measured here; both are to be measured in the 2.4.0 gate (real Tally, and
staging after 62), the allow-list rows staying "not yet measured" until then.

zoho-books (13-Oct-2026, the owner's "Zoho first, then Busy"; FinCom reads and posts): `server/zoho-books/migration-75-zoho-books.sql`
runs after 74 (staging ... -> 72 -> 73 -> 74 -> 75; a fresh database the same). Add-only, one transaction, `lock_timeout` 10 s, no
"delete from", nothing dropped, safe twice; every function new (zoho_*), none replacing another; the three `source` columns
(tally_books, tally_vouchers, tally_ledgers) default 'tally'. It calls 48/56/57's `tally_ingest_entries` (5 arguments) and 44's
`tally_ledger_day_rebuild`, and needs Vault (`vault.create_secret`) and pgcrypto in `extensions`. Then
`migration-75b-zoho-cron-staging.sql` (staging only: the pg_cron job `zoho-books-sync`, every 5 minutes, posting only when an
organisation is due; live needs its own URL). Deploy order: 75, then the zoho-books function, then 75b. Tested on pg_stand:
`tests/run_migration75.py`, `tests/run_zoho_server.py`.

2B matched by itself (17-Oct-2026, round 72b, branch next-2b-automatch; NOT run on staging): `server/gst-2b-match/migration-95-gst-2b-match.sql`
runs after 94 (staging ... -> 93 -> 94 -> 95; a fresh database the same; it also needs 77's asst_cap_take / asst_cost_add /
asst_log_add / assistant_settings and gst-taxpro's schema.sql gst_cron_ok, called by the function). Add-only, one transaction,
`lock_timeout` 10 s, nothing dropped or changed, safe twice: three new tables (gst_2b_inputs, gst_2b_runs, gst_2b_decisions; members
read their firm's rows, only the service role writes) and two new functions (gst2b_enqueue, gst2b_take; service role only). Then
`migration-95b-gst-2b-match-cron-staging.sql` (staging only: the pg_cron job `gst-2b-match-queue`, every 15 minutes, only when a run
waits). Deploy order: 95, then the gst-2b-match function (verify_jwt off), then gst-taxpro (it queues a run after each 2B it fetches;
without 95 the queueing fails quietly and the fetch is unchanged), then 95b. Tested on pg_stand: `tests/run_migration95.py`; the
function and the trigger: `tests/run_2b_automatch_server.py`.

AI cost limit by the month (17-Oct-2026, branch next-ai-monthly; NOT run on staging): `server/assistant/migration-96-assistant-monthly-cap.sql`
runs after 95 (staging ... -> 94 -> 95 -> 96; a fresh database the same; it needs 77's tables and functions). Rs 3,000 a firm a calendar month by
India's date (Asia/Kolkata) instead of Rs 150 a day; the 80% warning stays; the owner sets it in Settings › AI help. Add-only (one new column,
four functions replaced with the same signatures and grants), one transaction, `lock_timeout` 10 s, safe twice. Deploy order: 96, then
fincom-assistant and gst-2b-match (their cap messages), then the app build (Settings shows "This month" and "Monthly limit"). Tested on pg_stand:
`tests/run_migration96.py`; the assistant's chain (tests/assistant_stand.py) now runs 96 after 88.

Post automatically (23-Oct-2026, branch next-autopost; NOT run on staging): `server/security/migration-101-autopost.sql` runs after 100
(staging ... -> 99 -> 100 -> 101; a fresh database the same; it needs 19's sync_refused and clients.deleted, my_firm(), members). Add-only,
one transaction, `lock_timeout` 10 s, safe twice: two new tables (autopost_claims: each entry posted by itself claimed once per client,
with its IST day, amount, run and where it went; autopost_log: every change of a client's setting with who, role, old and new value,
refused or not), functions autopost_claim / autopost_mark (members, not anon; the setting, the limit per entry and the daily total read
on the server under a lock per client) and the trigger sync_guard_autopost on clients (after clients_keep_keys and sync_guard: only the
owner switches it on or loosens it; anyone else's attempt keeps the old setting and is logged and written to sync_refused). Grants
explicit. Deploy order: 101, then the app build (until 101 runs, a signed-in browser posts nothing by itself: the claim is refused and
the setting says why). Tested on pg_stand: `tests/run_migration101.py` (two browsers claiming at once included).

The posting register (26-Oct-2026, branch next-post-register, build stabilisation step 3; NOT run on staging):
`server/tally-cloud/migration-111-post-register.sql` runs after 55 (staging ... -> 108 -> 111; a fresh database the same; it needs
32/36b/37/43's tally_post_ids and the acceptance helpers, 44's tally_recorder_lines, 54's resend_only and 55's checks and marks).
Add-only, one transaction, `lock_timeout` 10 s, no "delete from", nothing dropped, safe twice: two new tables (tally_post_register:
one record per FinCom id per firm with one state; tally_post_register_history: add-only), one index on tally_recorder_lines
(book, payload fid), new functions and four new triggers (tally_post_ids after insert: the queue and the duplicate guard;
tally_post_jobs after update: the judge; before update of status: a person's Retry of an entry needing review; tally_post_marks
after insert: Mark posted / release); a backfill of every posting already there, and pg_cron `tally-post-register-settle` every 10
minutes. Grants explicit: members read, nobody writes directly; apply / settle / confirm are the service role's. Deploy order: 111,
then tally-ingest (it calls tally_post_register_apply after posts_update and tally_post_register_settle_book after recorder lines
and day files; without 111 it skips them), then the app build (it reads the register; without it, as before). Tested on pg_stand:
`tests/run_migration111.py` (its `--staging-sql` prints the read-only SELECT that counts the backfill on staging);
`tests/run_post_register_server.py`, `tests/run_post_register_ui.py`.

The bridge follows the login (27-Oct-2026, branch next-bridge-follows-login; NOT run on staging):
`server/tally-cloud/migration-115-bridge-follows-login.sql` runs after 54/55 (it needs 54's tally_bridge_ids, tally_bridge_device,
tally_bridge_user and tally_post_jobs.target_bridge / taken_by). Add-only, one transaction, `lock_timeout` 10 s, no drop, no
"delete from", safe twice: one new table (tally_bridge_switches, add-only by trigger: who, when, from and to which firm),
functions tally_bridge_whose / tally_bridge_follow_ask (members who may write) and tally_bridge_follow_move (service role:
tally-ingest's own_key with an old key of another firm; the old firm's binding released and its key revoked when no other
bridge uses it; data kept). Grants explicit. Deploy order: 115, then tally-ingest, then the app build. No bridge change
(2.4.7). Tested on pg_stand: `tests/run_migration115.py`; the page: `tests/run_bridge_follows_login.py`.

Write checks after the security review of 27-Oct-2026, run 2 (branch next-sec-fix-sql; NOT run on staging; file md5
07df3c5aae9a0427953cb2d936cc8515): `server/security/migration-116-write-checks.sql` runs after 110 and 115 (and security migration-3-phase2).
create or replace only, one transaction, `lock_timeout` 10 s, safe twice, grants restated. A look-only member is refused
(42501) by tally_post_enqueue_to / tally_post_enqueue_core (Retry, queue again) and tally_post_cancel, and by
tally_post_row_remove / tally_post_row_restore; lockout_access_token_hook refuses a locked account for a password sign-in
only (refresh, OAuth, two-step code pass); members no longer read tally_bridge_switches.from_firm / from_device. No app or
function change needed. Tested on pg_stand: `tests/run_migration116.py` (RED_WITHOUT_116=1 shows the checks fail without
it) and `tests/run_migration_order.py`.

## The console (console.fincom.live): 118 to 123, and 125

Console phase 1 "Foundation" (27-Oct-2026, branch `next-console-p1`; file md5 72c550c8aab0338fd2f67497c2b36a7f; **NOT run on staging**: the
owner runs it; docs/CONSOLE-SETUP.md step A): `server/console/migration-118-console-foundation.sql` runs after 112
(the console-admin function calls 112's `auth_rate_hit`). Add-only, one transaction, `lock_timeout` 10 s, safe twice.
Tables `console_admins` (role owner / billing / support / viewer; a trigger keeps one active owner) and `console_audit`
(append-only: update, delete and truncate refused by trigger); RLS on, no policy, service role only (console_audit:
select and insert). Functions `console_*` (service role only). The switch-off columns `firms.status` / `status_reason` /
`status_by` / `status_at`, `clients.status` / ..., `members.console_off_at`; `firm_is_writable()` and `my_firm_status()`
(signed-in people); `can_write()` wrapped once with `and public.firm_is_writable()` (its own text kept); trigger
`console_post_guard` on tally_post_jobs (no posting queued or taken for a paused firm or a switched-off company). 117 is
left for the plan's fix-first work. Tested on pg_stand: `tests/run_migration118.py` (RED_WITHOUT_118=1 fails).

**The final numbers** (integrated on branch `integ-console`, 27-Oct-2026). Run them in this order, each once, after 112;
each is add-only, one transaction, safe twice, and has its own `tests/run_migration1NN.py`; `tests/run_migration_order.py`
applies the whole chain twice. None is run on staging: the owner runs them.

| # | File | Module |
|---|---|---|
| 118 | `server/console/migration-118-console-foundation.sql` | Foundation (see above) |
| 119 | `server/console/migration-119-console-billing.sql` | Billing core: settings, plans, price list, subscriptions, the ledger (`console_credit_post`), the monthly run (see below) |
| 120 | `server/console/migration-120-coupons.sql` | Coupons (see below; docs/CONSOLE-COUPONS.md) |
| 121 | `server/console/migration-121-ai-control.sql` | AI control centre: `ai_features` (the registry, seeded ON as today; a new row starts off), `ai_settings` (kill switch), `ai_plan_allowance` (by plan id), `ai_firm_settings`, `ai_allowed` (asked by every AI function through `server/_shared/ai_policy.ts`), `console_ai_*`. After 118 and the assistant's 77/96. Tested by `tests/run_migration121.py` (RED_WITHOUT_121=1 fails). docs/CONSOLE-AI.md |
| 122 | `server/console/migration-122-console-ops.sql` | Operations: keys meta, see-as-firm log, health, support desk, exports (docs/CONSOLE-SETUP.md) |
| 123 | `server/console/migration-123-notices-flags.sql` | Announcements, feature flags, `announcements_active` / `flags_for_me` |
| 124 | (branch `next-mobile`, not in `integ-console`) | Mobile device tokens |
| 125 | `server/console/migration-125-console-guards.sql` | The guards between the console and the app: a switched-off company's records and client documents refused for a firm's login; the status columns (clients, firms) the console's only; a free-credit coupon retries the month's fee; `firm_signals` (Realtime) |
| 126 | `server/video-calls/migration-126-call-media-diag.sql` | `call_participants.media_diag` (jsonb, service role only): what each person's call connection did (ICE state, candidate types, bytes received, pull errors) from fincom-call's "diag" step; add-only, after 102/106. Branch `next-fix-meet-media`, NOT run on staging (the owner runs it); fincom-call works without it (the log line alone) |
| 134 | `server/tally-cloud/migration-134-stock-from-tally.sql` (30-Oct-2026, branch `bridge-stock-2411`, with FinCom Bridge 2.5.2; the owner's decision of 30-Oct-2026, "1": the stock from Tally only when a person clicks; **run on staging 02-Nov-2026** (md5 checked, functions read back equal to pg_stand's, grants as written); 127-133 are other files and branches') | add-only: table `tally_stock_reads` (one row per book and period: the last click, its status and plain words, Tally's last answer: opening and closing stock as positive figures, read_at, the time and Tally's window hold; RLS on, members read their firm's rows, no direct writes); `tally_stock_ask(p_firm, p_book, p_from, p_to, p_again, p_user)` (at most one request per book and period: a kept answer given back unless again; a click on its way (30 s) not doubled) and `tally_stock_answer(...)` (the bridge's answer, only to the click FinCom sent), service role only. Explicit GRANTs: service_role select / insert / update on the table and execute on both; authenticated select only; anon nothing. One transaction, `lock_timeout` 10 s, safe twice. Then tally-ingest of bridge-stock-2411 (the stock click and answer), then the app build. `tests/run_migration134.py` (RED_WITHOUT_134=1 fails), `tests/run_stock_ingest.py` |

Numbers after 125 are taken in order when those phases start.

What the integration (branch `integ-console`) changed in the files the branches made: 119's monthly run takes coupon
discounts (`coupon_discounts`, `coupon_discount_apply`) and coupon trial days when 120 is in; 119 allows the ledger kind
`ai_usage`; 119's `my_firm_status()` also answers `stage`, `read_only` and `can_read` (billing's paused hides the firm's
work in the app); 120 posts free credit with the ledger kind `coupon_credit` (119 refused `coupon`); 121 adds
`ai_usage_charges` and `ai_usage_charge_run(day)` with the pg_cron job `console-ai-usage-daily` (18:40 UTC). Tested
together by `tests/run_console_contracts.py`. The md5 of each file is in the deploy list of the
integration report (the files changed while the branches were joined; check `md5sum` before running).

## 119: console billing core (phase 2)

Branch `next-console-billing` (27-Oct-2026; **NOT run on staging**: the owner runs it, after 118).
`server/console/migration-119-console-billing.sql`. Add-only, one transaction, `lock_timeout` 10 s, safe twice; nothing
about money changes by running it (no balance, ledger line or test-firm mark is written; the clean-up is a console
button). Adds: `console_settings` (billing defaults: start credit ₹10,000, low-credit warning ₹500, grace 7 days, paused
after 30, trial 0; amounts in paise), `firms.is_test`, plan fields (`per_client_fee_paise` kept in step with
`includes.clients_price`, which an edit can no longer drop), `price_items` / `price_list` (versioned by date; `price_of`
reads it), `subscriptions` (one per firm, all active; read_only / paused / cancelled make the firm read-only through
`firm_is_writable()`), `wallet_entries` columns + new kinds + unique `idem_key`, **`console_credit_post(p_firm uuid,
p_amount_paise bigint, p_kind text, p_ref text, p_reason text, p_by uuid)`** (the one way a balance changes; idempotent
on (kind, ref)), `charge_for` charging a (item, ref, period) once, `refund_charge` / `admin_credit` / `run_monthly_core`
through the ledger, `billing_runs` + `console_billing_run` (once per firm per month), pg_cron jobs
`console-billing-monthly` (18:35 UTC on the 28th-31st, runs only when it is the 1st in India) and
`console-billing-daily` (18:50 UTC), and the console's `console_*` functions (service role only). The signup function
(v14) reads the start credit through `console_billing_settings()`. Tested on pg_stand: `tests/run_migration119.py`
(RED_WITHOUT_119=1 fails).

## 120: coupons

**120, coupons** (27-Oct-2026, branch `next-console-coupons`; **NOT run on staging**: the owner runs it;
docs/CONSOLE-COUPONS.md): `server/console/migration-120-coupons.sql` runs after 118 (console_admins, console_audit_add,
console_role_check, firms.status). Free-credit codes call `console_credit_post(uuid, bigint, text, text, text, uuid)`,
which 119 (billing) makes; 120 does not make it, and until 119 is in, a free-credit code answers "This code cannot be
used just now" and uses nothing up. Add-only, one transaction, `lock_timeout` 10 s, safe twice. Tables `coupons`,
`coupon_redemptions`, `coupon_discounts` (billing's contract), `coupon_discount_months`, `coupon_attempts`, all with RLS
(a firm reads its own redemptions and discounts; the rest service role only); `coupon_redeem(text, text)` for signed-in
people; `coupon_discount_apply` and `console_coupon*` for the service role only. Tested on pg_stand:
`tests/run_migration120.py` (RED_WITHOUT_120=1 fails).

## 133: books from Tally with a time left, and an upload checked against Tally

**133, fetch check** (30-Oct-2026, branch `next-fetch-eta-check`; **NOT run on staging**: the owner runs it):
`server/tally-cloud/migration-133-fetch-check.sql` runs after 98 (tally_period_*, tally_devices.period_fetch) and 57
(tally_ingest_entries with five arguments, tally_ingest_delete). The owner's decision of 30-Oct-2026 (supersedes the
26-Oct "upload only"): older entries brought from Tally with a progress bar and its timing, and a Day Book upload checked
day by day against Tally's own day lists and corrected to Tally (added, updated, or soft-deleted with history; never a row
deleted, nothing sent to Tally). No new Tally request: the days go through the existing older-entries path. Add-only, one
transaction, `lock_timeout` 10 s, safe twice. Tables `tally_check_runs`, `tally_check_days`, `tally_fetch_log` (RLS on,
service_role only, explicit grants and the log's sequence); `tally_check_queue / next / heads / entries / stop` and
`tally_period_entries_logged` for the service role only; `tally_check_status`, `tally_check_resume`,
`tally_period_cancel`, `tally_today_from_tally`, `tally_fetch_summary` for signed-in people (the firm's own books); helpers
for nobody. Deploy order: 133, then the tally-ingest of the same branch (without 133 it goes on as before). Tested on
pg_stand: `tests/run_migration133.py` (RED_WITHOUT_133=1 fails); tally-ingest: `tests/run_fetch_check_ingest.py`.

## 135: Check for changes in Tally (one button)

**135, check changes** (30-Oct-2026, branch `next-check-changes`; **NOT run on staging**: the owner runs it; 134 is taken by
the stock-from-Tally branch): `server/tally-cloud/migration-135-check-changes.sql` runs after 133 (tally_check_runs,
tally_check_days, tally_fetch_log) and 98 (tally_period_*). The owner, 30-Oct-2026: "there should be a button 'check any
change'.. if there is any change then it should do it". The press queues the chosen period's days (cut to the days the
books hold, never after today, at most 400) for 133's day check; FinCom's copy is corrected to Tally by 133's own functions
(added, updated, soft-deleted with history after two whole-day lists a minute apart). No new Tally request. Add-only, one
transaction, `lock_timeout` 10 s, safe twice. The owner again, 16:30 ("why don't we automatically bring only those days
instead of all"): the From Tally tab's missing days are queued by themselves for the same check
(`tally_fill_request(text, date[])`, owner or staff; never a day done in the last 6 hours), and "Bring books from Tally"
Start sets aside the days FinCom already holds (`tally_period_choose_lean(uuid, date, text)`; days written to 98's
`tally_period_days` as counted and done, noted in `tally_period_skips`). Tables `tally_check_asks`, `tally_period_skips`
(RLS on, service_role only, explicit grants); `tally_check_request(text, date, date)`, `tally_fill_request`,
`tally_period_choose_lean` (owner or staff of the firm) and `tally_check_ask_status(text)` (the firm's members: also each
book's missing days, the year in days and the Tally computer's office hours) for signed-in people; `tally_check_next_open(uuid, integer)` for the service role only (133's next, except a
"Bring books from Tally" stopped before the press no longer holds the check); `tally_check_ask_of`, `tally_book_fetch_of`, `tally_period_skip_held` for nobody. Deploy order:
135, then the tally-ingest of the same branch (without 135 it asks 133's tally_check_next as before). Tested on pg_stand:
`tests/run_migration135.py` (RED_WITHOUT_135=1 fails); tally-ingest: `tests/run_fetch_check_ingest.py`; the page:
`tests/run_check_changes_ui.py`.

## 138: opening balances on the simple Tally page (one function)

**138, openings decide** (first numbered 137; held lines' 137 is `migration-137-held-status-online.sql`) (02-Nov-2026, branch `next-tally-simple`; **RUN on staging** 02-Nov-2026 (apply_migration
`migration_137_openings_decide`, recorded again as `migration_138_openings_decide`), file md5 `5c3d6239270df12ffde540e965565a2b` (as first applied, numbered 137: `d9656601b1010cacd78c5941c27887d3`; only the header comment differs), read back: `md5(prosrc)` of
`tally_openings_decide` `46a7348b5fb22fe2e00566c5f61f292f`, equal to pg_stand's; SECURITY DEFINER, `search_path=public, pg_temp`;
execute for authenticated and service_role, none for anon; 136 and 137 are held lines'): `server/tally-cloud/migration-138-openings-decide.sql`
runs after 130 (tally_openings_held, tally_inr) and needs `tally_opening_repairs` (on staging since 30-Oct-2026). ONE new
function, `tally_openings_decide(uuid, text)`: 'status' (any member; every book of the firm), 'list' (one book's
differences: ledger, FinCom amount, Tally amount, difference), 'use' (owner or staff: Tally's held openings applied only when
dated the books' first day, every ledger in FinCom, no income or expense ledger, and they still tie within Rs 1; each change
written to tally_opening_repairs; tally_books.ledgers_at moved on) and 'keep' (owner or staff: the held rows marked
"Dismissed by <user> at <time> IST (Keep FinCom's)", stage kept). No table made or altered, no row deleted; one transaction,
lock_timeout 10 s, safe twice; the change takes 130's per-book advisory lock. Tested on pg_stand: `tests/run_migration138.py`
(RED_WITHOUT_138=1 fails); the page: `tests/run_tally_simple.py`. No tally-ingest change.

## 139: the gated rollout of FinCom Bridge updates

**139, bridge update gate** (04-Nov-2026, branch `next-bridge-signed-list`; the owner's requirement: an automatic update never
hangs a computer or anyone's Tally): `server/tally-cloud/migration-139-bridge-update-gate.sql`. Tables
`tally_bridge_update_target` (one row: the version the gate lets through, 2.5.3), `tally_bridge_update_grants` (each
10-minute slot given: firm, computer, name, from and to version, when; kept, never deleted) and `tally_bridge_update_asks`
(each computer's last ask while ready); RLS on, service_role only, explicit grants. ONE function,
`tally_bridge_update_gate(uuid, uuid, text, text, boolean, text)` (service_role only): a bridge older than the target is
let through only when tally-ingest says it is ready (idle with Tally, at its time to look) and no posting of its computer
waits or is taken, at most one bridge per computer each 10 minutes (under a transaction lock of firm and computer name);
a bridge whose slot ended yields to another of its computer that waits. Add-only, one transaction, lock_timeout 10 s,
safe twice. Deploy order: 139, then the tally-ingest of the same branch (updategate.js); a tally-ingest without it never
calls the function, and a cloud without 139 answers the release as before. Tested on pg_stand: `tests/run_migration139.py`
(RED_WITHOUT_139=1 fails); tally-ingest: `tests/run_update_gate_ingest.py`, `server/tally-cloud/updategate_test.ts`.
When a newer bridge list is signed, set the target first: `update tally_bridge_update_target set version = '<v>', set_at = now()`.

## 141: an index for the unknown-ledger line (speed round)

**141, unknown ledgers index** (05-Nov-2026, branch `next-speed`; file md5 bc82a76bc2fa9e5373f15cbe784a6a30; **run on staging
05-Nov-2026** under the standing approval, the file's two statements without its begin/commit lines as one transaction;
read back: pg_indexes has `tally_ledgers_live_nm` = `CREATE INDEX tally_ledgers_live_nm ON public.tally_ledgers USING btree
(book_id, tally_nm(name)) WHERE (deleted_at IS NULL)`, and EXPLAIN of `tally_unknown_ledger_entries`' query uses it):
`server/tally-cloud/migration-141-unknown-ledgers-index.sql`. One index on `tally_ledgers (book_id, tally_nm(name)) where
deleted_at is null`, the test the function's `not exists` makes (migration 56), so the ledgers' cleaned names come from the
index in order instead of a regular expression and a sort over every live ledger of the firm at each call (once a minute
per open page). Staging, the firm's books together: 76 ms before, 47-66 ms after (the rest is the join of the lines).
Add-only: nothing else changed, no grant (an index has none). Independent of every other migration after 56.

## 142: a posting goes to whichever bridge has the company open (not run yet; the owner said yes, 06-Nov-2026)

**142, post any bridge** (06-Nov-2026, branch `next-tally-post-any`; the owner's decision: postings go to whichever login
has the company open; **written, not run yet**; file md5 45b871fe6635fb6fcfe5e91d31d10cb0):
`server/tally-cloud/migration-142-post-any-bridge.sql`. New, service_role only: `tally_bridge_serves` (heard within 3
minutes, the company open in its own beat; a known GUID that differs: no), `tally_post_serving_bridge` (also reads the
link's data location), `tally_post_pickable_ok`, `tally_post_pickable`, `tally_post_mine_ok`, `tally_post_count_for` (the
beat's posts count); for members (authenticated): `tally_post_any_bridge()`, true, the page's check that 142 is here.
Replaced (same signatures, grants restated): `tally_post_take_for` (a "go-" bridge is handed its own posting only while
its beat has the company open, else it waits in the cloud; then a waiting posting of the firm NEVER taken, whose bridge
does not have the company open while this one does and reads the link's data location, moved to this bridge in the same
locked update; a posting once taken stays with its bridge) and `tally_post_enqueue_to` (116's text; no own bridge with
the company open: any bridge serving it, the link's key first; none: the own linked bridge as before, else "Open
<company> in Tally ..."; the note of a posting waiting for a bridge not heard from: "Queued: waits for the Tally that has
<company> open ..."). Create or replace only; no table, column or row. Runs after 54, 55, 110, 116, 127.
Deploy order: 142, then the tally-ingest of the same branch (postsFor asks `tally_post_count_for`; without 142 it counts
as before), then the app build (it asks `tally_post_any_bridge()` once; without 142, no such function: the posting's old
rule). Read-back md5(prosrc) after 142 (pg_stand): tally_post_take_for 023453bdcacc89eb2002956be8415bfd,
tally_post_enqueue_to 7f2d015ee2a8bcb5c02fecb01dda7bd0, tally_bridge_serves 718ff4cbd56a52a5124c0b68963df714,
tally_post_serving_bridge 6ebd57ca83845004ccdea456e0a71f7a, tally_post_pickable_ok 060edde087ef41fdd47c9193b7d17e83,
tally_post_pickable e4f100600b65d4b906430b7be8cc8735, tally_post_mine_ok 34bf058847d009c406f653bc3c00b1fa,
tally_post_count_for dfacb63ec76bcec7de9a5ce7f7060a95, tally_post_any_bridge 12121c1c821d63ac9833861df2e81850. Before 142
(staging, read 06-Nov-2026): tally_post_take_for e81f469cca85bd2edbf745745040d671, tally_post_enqueue_to
0097e6cac5ee123775cf37e18a3cd601. Rollback: `server/tally-cloud/rollback-142-post-any-bridge.sql` (not a migration) puts those two texts back (54's and 116's) and makes
`tally_post_any_bridge()` answer false (tested: `ROLLBACK_142=<file> tests/run_migration142.py`). Tested on pg_stand:
`tests/run_migration142.py` (RED_WITHOUT_142=1 fails).

## 143: Corporate phase 1, the company profile (not run yet; branch next-corporate, 07-Nov-2026)

**143** `server/corporate/migration-143-corp-profiles.sql`: `corp_profiles` (one row a client: profile, directors,
shareholders, charges, letterhead; read for the firm's members, add / change for owner and staff (can_write()), no delete;
anon nothing, service_role all), trigger `corp_profiles_touch` (who and when; firm and client never change). Add-only, one
transaction, safe to run twice; independent of every other migration (needs only firms, members, my_firm(), can_write()).
Rollback `server/corporate/rollback-143-corp-profiles.sql` (not a migration): refuses while the table has rows unless
`set fincom.corp_rollback = 'drop-with-rows'` after a copy is kept. Tested on pg_stand: `tests/run_migration_corp.py`
(`CORP_ONLY=143`). Without it Corporate says it is not set up on FinCom's server yet and offers nothing to change
(the firm's server is the record; this computer keeps a read copy only).

## 144: Corporate phase 1, the e-Forms tracked (not run yet; branch next-corporate)

**144** `server/corporate/migration-144-corp-filings.sql`: `corp_filings` (one row a form tracked: an annual form of a year,
ref `annual:<form>:<FY>[:<DIN or half>]`, or one started for an event, ref `event:<form>:<uuid>`; status, steps 0-4, due
date, SRN and filing date (both needed when filed), the reason when not needed, the builder's data; unique firm, client,
ref; read for members, add / change / remove for owner and staff; anon nothing, service_role all), trigger
`corp_filings_touch`. Add-only, one transaction, safe to run twice; independent of every other migration, 143 included.
Rollback `server/corporate/rollback-144-corp-filings.sql` (refuses while rows exist unless `fincom.corp_rollback`).
Tested: `tests/run_migration_corp.py` (`CORP_ONLY=144`). Without it the profile works and e-Forms says the server is
not updated yet.

## 145: Corporate phase 1, the resolutions, notices and minutes (not run yet; branch next-corporate)

**145** `server/corporate/migration-145-corp-documents.sql`: `corp_documents` (one row a document made on Corporate ›
Resolutions & minutes: id made by the app, template, title, kind resolution / notice / minutes, status draft / final, the
values typed, the meeting's date, letterhead or plain paper; the words are made from the template on the page, never on
the server; read for members, add / change for owner and staff, remove a draft only; anon nothing, service_role all),
trigger `corp_documents_touch` (it also locks a FINAL document: only its status back to draft, by the firm's owner). Add-only, one transaction, safe to run twice; independent of every other migration, 143
and 144 included. Rollback `server/corporate/rollback-145-corp-documents.sql` (refuses while rows exist unless
`fincom.corp_rollback`). Tested: `tests/run_migration_corp.py` (`CORP_ONLY=145`). Without it the profile and e-Forms work
and the documents page says it is not set up on the server.

## 146: every bridge with the company open serves it (not run yet; branch next-link-follow)

**146** `server/tally-cloud/migration-146-reads-follow-company.sql` (08-Nov-2026; the owner: "it should automatically bring
all the data"; "nothing should remain with only the connected person"; "it should connect to both Tally rather than
switching… like Tally can be opened by n persons and used simultaneously"). No single reader and no moving links: every
bridge of the firm serving a linked book reads it at the same time and the work is shared by claims. New table
`tally_work_claims` (book, kind period | check | held | masters, unit; the bridge holding it and until when; RLS on, members
read their own firm's rows, no direct writes). Functions (service role unless said): `tally_read_serving(firm, book)` /
`_many` (a bound "go-" bridge of the SAME firm, not in test mode, heard within 3 minutes, 5 for the link's own key, whose
OWN record `info.bridges[id].cos`, kept by this branch's tally-ingest, lists the company open with the link's GUID, reading
the link's data location, reading not stopped); `tally_read_serves`; `tally_work_claim` (one holder a unit, renewed by
it, free again after expiry); `tally_days_claim` (98's `tally_period_next_paced` / 135's `tally_check_next_open` as they
are, the days another bridge holds left out, the rest held 5 minutes; a day listed but given to nobody gets its asked
stamps back); `tally_fetch_on(device)` ("read older entries": its own switch; a key no person ever switched, off, also
takes the CURRENT switch of a key of the firm on the same computer by `info.computer`, never the key's name; a key a person
turned off stays off); `tally_read_heard`; `tally_read_view()` (members; the page; the held lines re-asked only those a
bridge accepts: the link's company GUID, a MasterID or type and number, the company still this book, not waiting for a
ledger). Nothing is deleted: an expired claim's row stays and is claimed again in
place. No existing table, column, function or row changed; the lease and postings (142) unchanged.
Add-only, one transaction, `lock_timeout` 10 s, safe twice; after 54, 98, 110, 127, 133, 135, 142 (147 before or after). Tested on pg_stand:
`tests/run_migration146.py` (two bridges claiming at the same time; `RED_WITHOUT_146=1` fails). Deploy order: 146, then
tally-ingest of next-link-follow (until it runs no bridge record has `cos`: nobody serves by these rules and the days go
out as before; without 146 it answers as before), then the app build (without `tally_read_view` the page is as before).

## 148: the fast-read measurement kept per run (not run yet; branch next-fast-measure, 08-Nov-2026)

**148, fast measure** (08-Nov-2026, branch `next-fast-measure`; numbered 148 because 143 (Corporate `corp_profiles`,
applied on staging), 146 (link-follow) and 147 (period_fetch default) are taken; **written, not run yet**; file md5
c72c908c7148f58c47fab31216497e97): `server/tally-cloud/migration-148-fast-measure.sql`. New table `tally_fast_measures`, one row a run of the
bridge tray's "Measure the fast read on the company open in Tally" (a company linked to a client: the owner's decision
of 08-Nov-2026; ZZ TEST too), its book's: times, counts and field NAMES only, no entry data. Grants:
service_role reads and inserts (tally-ingest kind `fast_measure`); authenticated reads its own firm's rows only (row
security, `my_firm()`); anon nothing. Add-only, one transaction (lock_timeout 10 s), safe to run twice; no table
altered, no function. Deploy: this file first, then tally-ingest (it answers "not set up yet" (503) until this has run),
then the app (the Tally page shows nothing under Advanced without it). Tested: `tests/run_migration148.py`.

## 149: one bell line when a firm's FinCom Bridges all stop answering (not run yet; branch next-bridge-2510, 08-Nov-2026)

**149, bridge stopped** (08-Nov-2026, branch `next-bridge-2510`, bridge 2.5.10; the owner: "Bridge should work every time
except when Tally itself is unavailable"; **written, not run yet**; file md5 6e4a0f5a7818036097f838dbbf14cc33, after the
independent review of 2.5.10 (item 5; the first file, md5 80a5cd6b..., was never run)):
`server/tally-cloud/migration-149-bridge-stopped-alert.sql`. One function, `tally_alert_scan_stopped(p_now)`: a firm
whose computers' newest heartbeat (`tally_devices.info.beat.at`) is more than 10 minutes and less than 24 hours old gets
one `tally_alerts` line (kind `summary`, the computer's id, India's day of the stop): "FinCom Bridge on the office Tally
computer stopped answering at HH:MM IST. ...", no computer's name; once per stop (a later stop the same day makes it
unread again with the new time; another summary line of that computer and day is never overwritten); only a stop inside
the office day, 09:30-18:30 India time, Monday to Saturday, of a computer that had been beating at least 30 minutes
earlier that day (tally-ingest of 2.5.10 keeps `info.dayFirst`, the first heartbeat of India's day; without it: no
line), scanned within migration 47's working hours. Not executable by anon or authenticated; pg_cron job
`tally-alert-stopped` every 5 minutes where pg_cron is there. Add-only (no table created, altered or emptied), one
transaction (lock_timeout 10 s), safe to run twice. Needs migration 47. Deploy: this file any time; tally-ingest and the
app do not depend on it (without it the bell has no such line; the Tally page's top line says it all the same).
Tested: `tests/run_migration149.py`.

## 150: a gap closes when Tally was asked about every day of it (not run yet; branch next-gap-close, 09-Nov-2026)

**150, gap closed by days** (09-Nov-2026, branch `next-gap-close`; **written, not run yet**; file md5 1e3c646b012b7a0752a6fc77f59ac1ce):
`server/tally-cloud/migration-150-gap-closed-by-days.sql`. "Bring missing days" kept coming back after the bridge read
every missing day and found FinCom held everything: `tally_recorder_gap_check` closed a gap only by the start point, the
recorder's lines or `tally_days.alter_max` (Day Book uploads). Now also closed (recorded as the match it is) when every
day from India's day of the gap's `since` through India's day of the check has a `tally_check_days` row of the book
done at or after `gap_at` (any source; none open, none left to upload / refused), AND the copy's highest voucher
AlterID reaches Tally's number now and the gap's, AND no queued send failed for good (47's `lost`). One new read-only
function `tally_recorder_gap_asked`; `tally_recorder_gap_check` is 47's (staging's live) text with one line changed.
Both service_role only. No table created, altered or emptied; one transaction (lock_timeout 10 s); safe to run twice.
Needs 47 and 133. Deploy: this file any time; nothing else depends on it. Tested: `tests/run_migration150.py`.

## 156, 157: the reliability audit's cloud fixes (not run yet; branch next-rel-cloud, 11-Nov-2026)

**156, the Tally page's summary counts instead of building rows** (11-Nov-2026, branch `next-rel-cloud`; **written, not
run yet**; file md5 fdd87cecba7a586f1a9793c716a74584): `server/tally-cloud/migration-156-reliability.sql`. Replaces ONE
function, `tally_fetch_summary` (same arguments, result and grants; the same JSON byte for byte): today's counts come
straight from `tally_recorder_lines` and `tally_fetch_log` (it no longer calls `tally_today_rows`, which built one JSON
row per entry fetched today with a sum over `tally_lines` each). One index, `tally_recorder_lines_applied_at` (if not
exists). No table created, altered or emptied; one transaction (lock_timeout 10 s); safe to run twice. Needs 133.
Deploy: this file any time (no app or function change needed). Tested: `tests/run_migration156.py`.

**157, the job log trimmed and the jobs' minutes spread** (11-Nov-2026, branch `next-rel-cloud`; the owner's decision
of 11-Nov-2026; **written, not run yet**; file md5 11b58645a067e610bbe0f5c1e823ab6e):
`server/tally-cloud/migration-157-cron-housekeeping.sql`. One procedure, `cron_run_details_trim` (deletes ONLY rows of
`cron.job_run_details` that ended more than 14 days ago, in batches, each its own commit; nobody but its owner may
call it), one daily job `cron-run-details-trim` (21:53 UTC) whose first night is the one-time trim, and eight jobs'
schedules moved off minute 0 by `cron.alter_job` (same jobs, commands and frequency; only where the schedule is still
the old one; the list old -> new is in the file's head). Independent of every other migration. Tested:
`tests/run_migration157.py`.

## 158: a held delete applied on the first day list; a gap closed by days listed after Tally's number (not run yet; branch next-fast-delete, 11-Nov-2026)

**158, held delete fast** (11-Nov-2026, branch `next-fast-delete`; **written, not run yet**; file md5
2fdfd7b7ed18a8038971bec0f848e8e3): `server/tally-cloud/migration-158-held-delete-fast.sql`. A delete line without the
entry's GUID waited for 133's SECOND whole-day list (3.5 minutes on staging), and the recorder's gap never closed after a
delete (150 needs the copy's highest AlterID at Tally's number; a deleted entry leaves none). Adds `tally_held_delete_by_heads`
(the delete applied on the first whole-day list when the line's MasterID, number and type name one live entry whose GUID
Tally makes from that MasterID and the list has neither; the line from that computer and bridge, in the last 10 minutes,
the entry's version held before it), `tally_held_front` (that day first in the beat, once per 3
minutes, the sending bridge only), the table `tally_gap_numbers` (service_role only) with a trigger on `tally_sync_cursor`
(the gap's days, at most 7, queued for the check, source 'gap'), and replaces 150's `tally_recorder_gap_asked` (same
arguments and grants; OR: every day listed whole after Tally's number was first seen, matched, every missing number
explained by a settled delete, nothing held since; a re-queued day keeps its history). Add-only, one transaction, lock_timeout 10 s, safe twice. Needs 133, 135, 136 and 150. Deploy:
158 first, then tally-ingest (without 158 the function says nothing new). No bridge release. Tested:
`tests/run_migration158.py`, `tests/run_held_delete_fast_ingest.py`.

## 160: the recorder's gap read from Tally by FinCom itself, and closed by that read (not run yet; branch next-gap-autoread, 11-Nov-2026)

**160, gap read close** (11-Nov-2026, branch `next-gap-autoread`; **written, not run yet**; file md5 2ee9a51270ae415b5d5d450277ab6bb8):
`server/tally-cloud/migration-160-gap-read-close.sql`. The gap (Tally's ALTVCHID ahead of FinCom's) stayed until a hand
upload when the numbers were taken by an entry's alterations and its delete (staging: Payment 481 created, altered with no
line, deleted; 3 missing, 1 settled delete: 158 kept it open). Adds `tally_gap_read_explains` (the gap explained by Tally's
whole Day Book of the gap's days, read after Tally's number was seen, matching FinCom, nothing held, FinCom's highest known
number an entry of those days deleted by a settled line and read after it), `tally_gap_front` (the beat asks the bridge
for those days itself: gap open 2 minutes, nothing held, no posting waiting, each day at most once per 15 minutes, newest
first, for 6 hours), the table `tally_gap_closes` (service_role only; "checked against Tally at <time>: ..." with the
arithmetic) and two triggers on `tally_sync_cursor` (the close recorded; the gap's `checking` flag for the page's "Checking
with Tally... (no action needed)"); replaces 158's `tally_recorder_gap_asked` (158's text, OR the read explains it; same
arguments and grants). A read showing an entry FinCom lacks never closes the gap: 133 wants it and the read brings it in.
Add-only, one transaction, lock_timeout 10 s, safe twice. Needs 133, 135, 136, 150 and 158. Deploy: 160, then tally-ingest
and the app (without 160 the function says nothing new). No bridge release (the check day's FinComDayHeads read, as 158).
Tested: `tests/run_migration160.py`, `tests/run_gap_autoread_ingest.py`.

## 182: the gap after FinCom's own posting, read back and read on the right days (not run yet; branch next-fix-gap-after-post, 13-Nov-2026)

**182, gap after post** (13-Nov-2026, branch `next-fix-gap-after-post`; **written, not run yet**; file md5 a5085efa1122322b9795429deedfe50e):
`server/tally-cloud/migration-182-gap-after-post.sql`. Staging, Client CL: a posting window's credit closed the gap as a
match though none of FinCom's 42 posted entries was matched or read back; 110 later changes on older dates; the page asked
for the Day Book of the gap's own (empty) days; 98's count never counted October again; 160's gap read held by an old
over2s stop and given up after 6 hours; a stale "checking". The owner's rules of 13-Nov-2026: nothing waits for the night;
reads may go while people work as long as nobody feels them. The extra ("light") reads (a posting's read back, a gap's
older days asked by From Tally, the recount, the retry after a 2 s stop, a gap open over 6 hours) go only when tally-ingest
says the computer is idle (p_idle: no typing for 5 s, 60 s when the bridge's last request took over 0.3 s; nothing
posting), one day at a time a book (the next only once the bridge picked the last one up, or 10 minutes on), one every 25 s,
120 an hour, 600 a day. Adds the tables `tally_gap_retries`,
`tally_light_days`, `tally_light_pace` (service_role only), the trigger `tally_post_job_read_back` (no check started for a
book without one), `tally_light_may` / `tally_light_took`, `tally_day_read_for`, `tally_gap_own_read` (day or split
lists), `tally_gap_state` (checking with `checkUntil`, posted days for 24 hours and only with a computer reading older
entries; `older` {from, say, fix} from the book's own year) and `tally_gap_front(uuid, integer, boolean)`. Replaces, same
arguments and grants: 150's `tally_recorder_gap_check` (a window credits only entries matched or read back above its
floor), 98's `tally_period_next_paced` (the recount, once a book and Tally number), 133's `tally_check_stop` (a retry's
stop stops the retry only; a retry day given in time resumes the check by itself), 135's `tally_check_next_open` (a check so
resumed reads the days queued before the resume on the idle pace, later days at its own pace, until the person
presses Read now / Resume; stopped over 2 s again it stops as 133 does), 133's `tally_check_status_of` (run.paced: the page's
Read now); idle is kept for every book at every beat, never while a posting waits, 135's `tally_fill_request` (each day to the client's book whose year has it; never again once
read for Tally's number; older days light), 160's `tally_gap_front(uuid, integer)` and `tally_sync_cursor_gap_checking`.
Add-only, one transaction, lock_timeout 10 s, safe twice. Needs 98, 133, 135, 150, 158 and 160. Deploy: 182, then
tally-ingest (p_idle; without 182 it falls back to 160's call), then the app (checking only until checkUntil). No bridge
release needed; for bridge 2.5.17 (not in this branch): its own typing gate for these reads is DayPullIdleSec (60 s by
default), so today a light read waits 60 s after typing on the bridge whatever the cloud says; 2.5.17 could take 5 s for
a company whose requests were measured at 0.3 s or less (60 s otherwise), and say the last keystroke's time in the beat
(the cloud now sees typing only while a read waits for it); and pickRefused (pickack.go) should refresh
the refusal's time (a.at) when a day is refused for `typing` again, so the cloud sees the typing go on. Tested: `tests/run_migration182.py`,
`tests/run_gap_post_ingest.py`, `tests/run_gap_older_page.py`.

## 184: a posting partly held by an earlier one queues the rest (not run yet; branch next-post-queue-anyway, 13-Nov-2026)

**184, post dupes** (13-Nov-2026, branch `next-post-queue-anyway`, item C of the posting reliability plan; **written, not
run yet**; file md5 ea08232917c915d08c4470d25a0cefed): `server/tally-cloud/migration-184-post-dupes.sql`. One entry of a new
posting found in an earlier posting refused them all. Replaces only 161's `tally_post_enqueue_core` (the same arguments,
service_role only): an advisory lock for the firm and client to the end of the transaction (two pages posting overlapping
entries at the same moment: the second waits, then sees the first); the entries an earlier posting holds (a posting of the
client waiting, taken or running with the entry id; or the FinCom id live in another posting, `tally_post_ids`) are left
out and answered as `dupes: [{id, job, status}]`, the others queued; every entry held: nothing inserted,
`{ok: false, none: true, dupes, error}`. Nothing is queued twice (the id's unique index stays the last guard). Add-only,
one transaction, lock_timeout 10 s, safe twice. Needs 161 and 174. Deploy: 184, then the app (src/js/51 follows the earlier
posting when every entry is held; an older page shows the words). No bridge or tally-ingest change. Tested:
`tests/run_migration184.py` (RED_WITHOUT_184=1 fails), `tests/run_cloud_post_ui.py`, `tests/run_post_byreply.py` (h).
The page of this branch (src/js/51, 24, 59; with plan item A): each held entry is followed in the posting that holds it
and answered `held` (never failed: a bill is not sent back to review, a bank line keeps its release, auto-posting reads
it as queued); a posting still waiting for Tally after 30 minutes is never called failed in the browser: its entries stay
held ("Waiting for <company> to be opened in Tally on <computer>") and its result is marked when it comes.
Sales invoices and Ask FinCom's entries treat a held entry the same way (queued, not failed); auto-posting's Undo cancels
the posting that really holds the entry; the page stops waiting after 30 minutes whatever the posting's state.

## 185: a posting is queued even when no computer has the company open (not run yet; branch next-post-queue-anyway, 13-Nov-2026)

**185, post unrouted** (13-Nov-2026, branch `next-post-queue-anyway`, item D of the posting reliability plan; **written,
not run yet**; file md5 711aa0481b05c823394e9caae20f4595): `server/tally-cloud/migration-185-post-unrouted.sql`. With no FinCom
Bridge having the company open, a bridge named that cannot post, or the company's computer key removed, a posting was
refused; a waiting posting never taken whose bridge could no longer post was failed. Now it is queued for no computer
(`device_id` null, no bridge named; "Queued: posts by itself when <company> is opened in Tally on <computer> (<data
folder>) with FinCom Bridge": the link record's place), only when the link record has the company's GUID and data
location and a FinCom Bridge 2.x was seen reading that location (`tally_link_places`) or reports it now (else refused as
before). One partial index (`tally_post_jobs_unrouted`). New
(service_role): `tally_post_unrouted_words`, `tally_post_unrouted_can`, `tally_post_unrouted_ok` (a "go-" bridge
bound to its key that may post, heard within 3 minutes with the company open, the link's GUID named in the bridge's own list (cos; else its key's beat), its data
location the link's: 174's check, all required). Replaced from their latest text: 174's `tally_post_take_for` (a third
loop: row locked skip locked, taken in one update that holds only while waiting, for no computer and never taken; then
that bridge's own, 174's rule from there), 142's `tally_post_count_for` (counts them for a "go-" bridge; a 1.15.0 bridge
never sees one), 174's `tally_post_reroute` / `tally_post_rescue` (never taken and stranded: queued for no computer,
not failed; once taken: as 174; one already so queued whose link can no longer prove the company: stranded in words;
both now granted to service_role explicitly), 184's `tally_post_enqueue_core` and 142's `tally_post_enqueue_to` (a bridge named that was not used: the answer and the
posting say why, `targetWhy`). Add-only, one
transaction, lock_timeout 10 s, safe twice. Needs 174 and 184. Deploy: 184, 185, then the app (src/js/51 shows the words
while it waits). No bridge or tally-ingest change. Tested: `tests/run_migration185.py` (RED_WITHOUT_185=1 fails; two
takes at the same moment: exactly one), `tests/run_cloud_post_ui.py`.

## 199, 200, 201, 202: a big posting is stored in time, a held posting settles by itself, the register follows in steps, an entry that needs review is rechecked by itself (not run yet; branch next-fix-posttimeout, 18/19-Nov-2026)

**One release, applied together.** 199, 200, 201 and 202 are applied in that order, back to back, in ONE session (for
example `psql -v ON_ERROR_STOP=1 -f migration-199-post-match-fast.sql -f migration-200-post-settle-itself.sql -f
migration-201-post-register-async.sql -f migration-202-post-recheck.sql`), then the tally-ingest of this branch. Alone, 199
or 199 + 200 leave a posting of 20,000 entries at 4-6 s a change of status (the register's whole pass in the trigger);
only with 201 is every statement under 1.5 s. One transaction for all four is not possible as written (each file is its
own BEGIN/COMMIT, so that a rerun of one is safe); each file refuses to run without the ones before it (199 without
111 and 174, 200 without 199, 201 without 199/200, 202 without 201). Tested as deployed: `tests/run_migration199_202.py` (the four in one session,
then every statement timed at 20,000 and 50,000: run it alone).

**Applied on staging (qbocskaiewaxqcvaunzc, tds-desk-staging) on 19-Nov-2026**, at a quiet moment (no posting waiting, taken or
running; no linked link without its company GUID), from commit 7af48909e of `next-fix-posttimeout`, through the Management
API, each file inside a DO block that refused to run unless the text's md5 was the committed file's, then ran it as one
transaction (the same result as `psql -f`, checked on a throwaway PostgreSQL first). Order and times (UTC):

| file | md5 | applied |
|---|---|---|
| migration-199-post-match-fast.sql | f583e97af71b159fd0cf923d26842ba7 | 10:25:15-17 |
| migration-200-post-settle-itself.sql | 10e2e3d1f27933d73926560d707c7b0a | 10:25:25-28 |
| migration-201-post-register-async.sql | 3ac41835a46908e21d9093cda9fbda3f | 10:26:03-06 |
| migration-201a-post-grants.sql | d256d069c17974b66f55be6b242c819c | 10:29:13-15 |
| migration-202-post-recheck.sql | 9b780f343da333d5b29832d5d9e5f41f | 10:29:26-29 |
| migration-201a-post-grants.sql (again, for 202's tables) | d256d069c17974b66f55be6b242c819c | 10:29:38 |

After each file, every function, table and index it makes read back against the same files applied on a throwaway
PostgreSQL (the definitions' md5, grants, security definer; the tables' columns, row security and grants; the indexes):
the same, but for PostgreSQL 17's MAINTAIN (staging is 17) and tally_post_register_pending's table-level SELECT for
authenticated, which Supabase's default privileges gave and 201 did not revoke (a member read every column of the firm's
rows): fixed by **201a** (below) before 202. Then tally-ingest deployed from the same commit (`deploy-ingest.sh`,
function version 100, 10:30 UTC). Seen after: posting c66d0e82 (held, 662 entries) settled by itself at 10:26:00 UTC (posted
661 of 661, 211 confirmed from FinCom's read-back of Tally); the cron `tally-post-settle-itself` (`call
tally_post_work_run()`) succeeding every minute, `tally_post_work_errors` empty; the four bridges' beats answered 200
(p50 0.78 s against 1.26 s before; one 503 in 473 calls: the computer key's lookup timed out once, answered busy as
designed and asked again).

**201a, post grants** (19-Nov-2026, found applying 199-202 on staging): `server/tally-cloud/migration-201a-post-grants.sql`
(md5 d256d069c17974b66f55be6b242c819c). tally_post_register_pending: SELECT revoked from authenticated, then 201's 11 columns
granted again (job_id, firm_id, since, cursor, total, dirty, passes, last_at, done_at, words, failed_at); PostgreSQL 17's
MAINTAIN revoked from anon and authenticated on the new tables of 199-202 that exist (a no-op before 17). Grants only, one
transaction, lock_timeout 10 s, safe twice; refuses to run without 201. **After 201, and again after 202.** Tested:
`tests/run_migration201a.py` (Supabase's default privileges on the stand; RED_WITHOUT_201A=1 fails).


**199, post match fast** (18-Nov-2026, branch `next-fix-posttimeout`; **written, not run yet**; file md5
04f5cd99f5cb71aff42671600610b303): `server/tally-cloud/migration-199-post-match-fast.sql`. On staging, 17-Nov-2026
12:19-13:52 UTC, the bridge's report of a 661-entry posting was cancelled by the 8 s statement timeout about 470 times: the
report changed the posting's status, and the sync trigger (`tally_post_ids_sync`, 40) and `tally_post_job_accepted` (43)
compared every id of the posting with every id of its results and items through `tally_post_id_match` (four
regexp_replace per pair). Now each id is spelt in letters and digits once and the ids are matched by equality (hashed):
the same rule and the same answers. The owner's aim (a posting of 20,000 entries never stuck) makes every step of the
posting path linear: replaced from their latest text (staging's, md5 of prosrc checked by the test), the same arguments
and answers: 43's `tally_post_job_accepted`, `tally_post_job_settle` and `tally_post_id_accept_reply`, 40's
`tally_post_ids_sync`, 36b's `tally_post_id_accept`, 174's `tally_post_register_judged`, 111's
`tally_post_register_apply_row` (one pass, no per-entry put) and `tally_post_register_queued` (the duplicate guard the
same; its voucher fields read without a regular expression where the tag is plain, its lookups by key). In
`tally_post_job_accepted` and the sync, 44's helpers (`tally_post_result_accepted` / `_taken`, `tally_post_accept_text`,
`tally_post_bool`, never inlined since 44 gave them a search_path) are written out word for word. New (service_role):
`tally_post_id_accept_many(job, list)` (a report's acceptances in one call: only the ids the report names read, by
the four indexes) and `tally_post_id_stamp_fids` (its stamp, one id at a time by the primary key). Three indexes of `tally_post_ids` (job, entry id; job, either id
in letters and digits). `tally_post_id_match` stays for its other callers. Add-only, one transaction, lock_timeout 10 s, safe twice; service_role only, granted explicitly. After 40, 43,
111 and 174; independent of 184 / 185 / 196 / 197 / 198 and of the reserved 189-191. tally-ingest (same branch): a
report keeps up to 25,000 entries (was 5,000: later entries of a bigger posting were dropped), stamps them with
`tally_post_id_accept_many` in parts of 2,000 (one by one on a cloud without 199), reads the posting's ids in pages of
1,000, matches entries by maps instead of a search per entry, and when a status change still hits the statement timeout
stores the entries without it and answers 503 (the bridge reports again). No bridge or app change. Tested:
`tests/run_migration199.py` (RED_WITHOUT_199=1 fails: the report of a 1500-entry posting is cancelled at 8 s; 300 made-up
postings give the old answers, the same register rows and history, the same stamps one by one or in one call, the same
ids live; 20,000 entries from the queue to the register: every statement under 6 s, the slowest the queueing at about
5 s), `tests/run_post_settle_server.py`.

**200, post settle itself** (18-Nov-2026, branch `next-fix-posttimeout`; **written, not run yet**; file md5
c211b47e3ccdf3b13808be4dcbfbee17): `server/tally-cloud/migration-200-post-settle-itself.sql`. The owner (18-Nov-2026): a posting never stays
"Held"; every posting settles by itself; never a double post; a person only for contradictory evidence, named. Staging's
c66d0e82 (661 entries, all in Tally once) is held because its last reports were lost, though FinCom's read-back of Tally
matched all 661 (`tally_post_ids.matched_at`). New (service_role): `tally_post_settle_itself(job)` settles a posting held
for checking (done, checking) entry by entry, set-based: read back in Tally (matched_at) -> stamped in Tally; not seen by
its own bridge (55's check) AND FinCom has read every change in Tally since the posting (the book's match at or above the
window's a1, 45/150/182) -> released (released_by 'owner', as a member's confirm) and handed back to the same bridge alone
(resend_only) by `tally_post_settle_resend(job)` in its own statement, the posting held until then; contradictory (read back but later not seen; proven absent though Tally replied it created that one entry)
-> named for a person in the posting's words and `tally_post_self_settle.conflicts`, nothing marked or released; anything
else -> a check asked by itself (55's path, `tally_post_checks.auto`), asked again after a give-up: never left "nobody has
confirmed it". `tally_post_settle_itself_all(max)`: every held posting, pg_cron every minute (`tally-post-settle-itself`,
only where pg_cron is). One table (`tally_post_self_settle`, row security on, members read), one column
(`tally_post_checks.auto`), one partial index (`tally_post_jobs_held`), 55's `tally_member_name` replaced with one case
(the made-up asker `...0200` named "FinCom (by itself)"), `tally_post_self_stamp`, `tally_post_settle_resend`. Add-only, one transaction, lock_timeout
10 s, safe twice; service_role only, granted explicitly. **After 199.** tally-ingest calls `tally_post_settle_itself` after
a report that leaves a posting held and after each check report (resent: the bridge takes it again at once); a cloud
without 200: nothing changes. No bridge change, no new Tally request. Tested: `tests/run_migration200.py`
(RED_WITHOUT_200=1 fails; c66d0e82 replayed with made-up ids settles on the cron's next run, nothing sent again; 20,000
entries: settle about 2 s, the hand-back's change of status about 5 s). Review of 18-Nov-2026 (same branch, before any run): an
entry is never released by itself when anything of Tally's says it took it (stamped accepted, a reply of its own or of its
request that created or altered vouchers, created in another company: both proofs of absence go by the narration in the
posting's company); such an entry is flagged on itself for a person (needs review, conflict, why; the register holds it as
needs_review) and no longer holds the posting, which settles; entries proven not in Tally beside an accepted one wait,
released, and `tally_post_settle_resend_due` (the cron, a partial index `tally_post_checks_resend_due`) hands them back once
a person has settled it (36b's guard asked first). `tally_post_settle_itself` works the evidence out unlocked, then locks the
posting only if unchanged (xmin, skip locked), takes the checks it writes NOWAIT, and re-checks every stamp as it releases.
Tested: run_migration200.py G (each case). Re-review of 19-Nov-2026 (NO-SHIP, fixed before any run): (1) never twice: an
entry released by itself waits for its hand-back (a moment, or days while an entry beside it waits for a person), and posted
again meanwhile in another posting it went to Tally there and then a second time from the hand-back (the bridge honours the
release): `tally_post_settle_resend` now never hands back an entry another posting has since (its FinCom id in another
posting's ids, live or put there after the release, or its register record on another posting; a new index
`tally_post_ids_firm_fid`), closes its check (superseded, naming that posting) and settles the posting when nothing is left
(201 keeps such an entry to its posting at the queue, below); (2) `tally_post_settle_resend_due` hands each back on its own:
one that fails is kept in `tally_post_self_settle.words` (tried last next time) and the others go on; (4) the cron job is
scheduled by 200 only while 201's `tally_post_work_run` is absent, so 200 run again after 201 keeps 201's command. Tested:
run_migration200.py H, I. Both are on the posting path: the owner's OK before they run on staging, 199 first.

**201, post register async** (18-Nov-2026, branch `next-fix-posttimeout`; **written, not run yet**; file md5
54449e2bae256c221f0e77314732e059): `server/tally-cloud/migration-201-post-register-async.sql`. The owner: every request and trigger on the
posting path under about 1.5 s at 20,000 entries, linear to 50,000. With 199/200 each change of a big posting's status
still ran the posting register's whole pass inside the trigger (about 4 s at 20,000). Now the register pass of a posting
of more than 2,000 entries leaves the triggers: 111's status trigger (`tally_post_register_job_changed`) and the queue
trigger (`tally_post_register_queued`, its duplicate guard kept in the trigger) only mark the posting in the new
`tally_post_register_pending` (row security on; the firm reads its progress words), and `tally_post_register_step(job,
n)` does the pass in steps of 2,000: the queue phase (the records of the posting's ids, by key), one preparing step
(each voucher and the posting's results, items and marks as maps: `tally_post_register_maps`), then 199's judge and
apply on each chunk (`tally_post_register_judged_part`, `tally_post_register_apply_part`, `tally_post_register_queue_part`:
the same text on a chunk). Resumable (a cursor), idempotent, one worker a posting (an advisory lock); a change while a
pass runs marks it dirty (it finishes, then runs again). A posting of 2,000 entries or fewer is done in the trigger as
before. `tally_post_register_apply(job)` (tally-ingest after each report) does one step of a big posting. 199's sync:
the ids Tally took worked out only when the posting fails or is cancelled (they decide nothing else), as maps, and
only ids whose live changes written; each voucher's FinCom id worked out once. 182's read-back reads the date as 199's
judge does. 185's enqueue finds other live postings' entries by a hashed lookup (staging runs 185's text: md5 checked
read-only 18-Nov-2026). One cron entry, `tally_post_work()`: one indexed look when idle; else 200's settling and
register steps within 25 s; the jobs `tally-post-settle-itself` and `tally-post-requeue` carry `set statement_timeout`
(40 s / 30 s; pg_cron 1.6.4 over libpq on staging). Add-only, one transaction, lock_timeout 10 s, safe twice;
service_role only, granted explicitly. **After 184, 185, 199, 200.** No bridge or edge-function change (tally-ingest's
register call becomes a step by itself). Tested: `tests/run_migration201.py` (150 made-up postings: the records, history
and ids after the steps exactly as the synchronous triggers leave them, 59 with a change mid-pass; two workers at once:
one does the step; 20,000 entries: every statement at most 1.4 s; 50,000: at most 2.8 s; RED_WITHOUT_201=1 fails).
Review of 18-Nov-2026 (same branch, before any run): the cron's run was one transaction of 25-40 s holding the rows a bridge's
report writes, so reports hit the 8 s timeout. Now the cron's command is `call public.tally_post_work_run()` alone (a plain
procedure, COMMIT after each held posting settled, its hand-back, each register step; a SET in the same command would make it
one transaction block and refuse the COMMITs; the role's statement_timeout, if any, covers the whole CALL); `tally_post_work()`
does the same within about a second in one transaction. A mark is only appended (`tally_post_register_wants`, no reference
to the posting), folded into the pass's row by the step under its lock (`tally_post_register_fold`); a step takes records
NOWAIT (lock_timeout 300 ms) and leaves them for the next step. Every chunk of a pass is judged by the posting's status,
resend_only, taken_at, message as prepared (`jsnap`). While a big posting's records are still to be written, the queue
trigger refuses its entries, by key, for another posting when that one's bridge had it (taken_at; failed or cancelled with
nothing stamped). Tested: run_migration201.py 2b, 3b, 5 (the worker mid-pass at 20,000 while a status report, a register
step and check reports run on the same postings: each under 1.5 s; the worker's longest transaction about 1.5 s).
Re-review of 19-Nov-2026 (NO-SHIP, fixed before any run): (1) never twice: `tally_post_resend_reserved(firm)` (new; the
firm's entries 200 released by itself whose posting, done, has not handed them back: its checks confirmed by itself and not
resent, by 200's partial index; and, once handed back, those its posting is sending again, waiting, taken or running with them in
`resend_only`, whose register follows only in steps for a big posting) keeps such an entry to its posting: `tally_post_enqueue_core` answers it as a duplicate of
that posting (`dupes` with `resend: true`; all of them: "These entries are already waiting to be posted in an earlier
posting, which goes on by itself. Nothing was queued again."), read in the same statement as the postings waiting, so the
hand-back is seen either way; a Retry of another posting holding it is refused ("Not queued again: the entry ... is being
posted in another posting"); the queue trigger refuses it for any other way in ("Not queued: ... already waiting to be
posted in an earlier posting (posting ...), which sends it again by itself"). (2) One bad item never stops the cron: the
fold drops the wants of a posting no longer there (a firm deleted: the pass's row refers to the posting, and that insert
failed the whole CALL every minute); every piece of `tally_post_work_run` (and `tally_post_work`) is in a block of its own
(each COMMIT outside it), `tally_post_register_step(job, n, skip)` (a third argument, default none) undoes a step that
fails, keeps it and sends that posting to the back of the line, and the run leaves it out for the rest of that run; the
errors are kept in `tally_post_work_errors` (new; one row a kind and posting with a count; at most 500 rows, none older
than 7 days; service_role only) and in the server log. (3) The fold removes only the wants it folded (one committed late
with a lower number waits for the next step). Tested: run_migration201.py 6 (the double post of the review, in the waiting
for a person and in the brief window, the hand-back finding the posting locked), 7 (a deleted firm's posting, a failing
hand-back and a failing register pass: the others' work done), 8, 9 (200 run again after 201: the cron's command stays 201's).

**Third review of 19-Nov-2026 (NO-SHIP, fixed before any run).** (1) Never twice. A member's "I looked in Tally: not there"
(55/174's `tally_post_check_confirm`) on a held posting releases the entry and names it in `resend_only` while the posting
stays held; nothing reserved it, so it could be posted in another posting and then handed back too (by 200's hand-back, or
by a member's confirm of another entry). **This double post exists on staging today** (174 alone: confirm X on a held
posting, queue X again, confirm W: the posting is handed back with X and W; `tests/run_post_never_twice.py`
RED_WITHOUT_199_201=1 shows it). Now one rule for every path, in 200: `tally_post_resend_owed(firm, job)` (what a posting
still owes to send again, whoever released it: its id released, its latest confirmed check not handed back and confirmed
after the posting was last taken; never of a cancelled posting), `tally_post_resend_elsewhere(job, entries)` (those another
posting has since), `tally_post_resend_list(job)` (the whole list a hand-back sends, those elsewhere closed; never a list
kept from an earlier hand-back), `tally_post_resend_ok(job)` (tally-ingest's post_ok: a held posting's list not handed back
yet, or one with an entry posted elsewhere, is not sent). 201's `tally_post_resend_reserved` keeps every owed entry and the
re-send list of a posting sending it (or held with one) to that posting at the queue (enqueue, the queue trigger, a Retry);
200's `tally_post_settle_resend` and 174's `tally_post_check_confirm` (replaced in 200 from 174's text) hand back that list;
the cron hands back a settled posting that still owes entries (one a Mark posted settled: before, its released entry
waited for ever). The cron's requeue keeps a hand-back's list (reserved). (2) 199-202 are one release (above); 200's
section F hand-back is 6 s at 20,000 without 201 (re-baselined there to under 7.5 s, "199 and 200 alone are never the
release"; `WITH_201=1` and run_migration199_202.py: under 1.5 s). (3) A register pass that fails 5 steps in a row is given
up (`tally_post_register_give_up`): its entries need review in the register (with their history), the posting says so in
plain words, the queue refuses them as waiting for review (never "still being recorded" for ever; held by the pass's row
when even the review could not be written); a later pass that works clears it (run_migration201.py 10). (4) A stopped
posting (stop_reason) whose entries are proven not in Tally is never handed back, though 174 clears the stop once it
settles: their checks are closed, the entries free for a person once posting is allowed; a posting blocked by 174's rule at
the hand-back likewise. Tested: run_post_never_twice.py (R the review's reproduction, T, E, K, M, O, W, Q, S),
run_migration200.py (0), run_migration201.py (10), run_post_ok_ingest.py.

**202, post recheck** (19-Nov-2026, the owner's decision; **written, not run yet**): `server/tally-cloud/migration-202-post-recheck.sql`.
An entry that needs review (the posting register's needs_review, changed within the last day; its posting settled) is
rechecked by itself on a back-off (2, 10, 30 minutes, then hourly) for a day, then left to a person in words
(`tally_post_rechecks`, row security on, the firm reads): (a) the FinCom Bridge's existing check by narration (55's
checks, asked by itself; no new request to Tally); (b) FinCom's own read of the linked company's Day Book (`tally_vouchers`
/ `tally_lines`: the same day, voucher type, amount, party and number when known, so an edited narration still matches),
and the recorder's read-back. Found (read back, the bridge's "found", or exactly one voucher like it): marked posted by
itself; more than one like it: a person picks; a voucher of the same day and amount not like it in every field, or
anything of Tally's saying it took it: kept for a person with the reason; Tally created it in another company
(wrongCompany): needs review, said plainly; never sent again in any of these. Sent again only when every proof holds (the
bridge's "not seen" since it needed review, no voucher of that day and amount, FinCom's read complete since the posting,
nothing of Tally's saying it took it): released by itself and handed back through 200's guarded hand-back (reserved; never
one posted elsewhere). The other-company recheck was dropped (the owner, 19-Nov-2026): an entry is only ever posted into
the company its client is linked to; 202's `tally_post_take_for` (185's text) hands a posting to a bridge only when that
bridge reports the linked company's GUID open (`tally_post_linked_open`), and (the fourth review) the beat's count, 185's
`tally_post_count_for` (replaced), asks the same gate: a posting of that bridge it refuses says why on the posting
(`tally_post_linked_why_for`: "the linked company has no company ID yet", or "the Tally company open on the computer is
not the linked one (different company ID)"), never the name alone. The gate (`tally_post_linked_ok`) is asked once per
client and company, the words only for companies it refused, so the count is as fast as 185's (1,000 waiting postings:
about 180-240 ms, as 185); the words go only over an empty message or the gate's own, only for a bridge that may post,
at most 20 a beat, never moving updated_at. An entry whose date or amount cannot be read from the posting is never sent
again by itself (a person looks). tally-ingest's post_ok answers within 1.8 s of the request (the bridge waits 3 s, then
posts): the computer's key, its bridge, the posting and `tally_post_resend_ok` not had in time, or not had at all: post
false, never allowed; such a refusal before any part was sent puts the posting back for the same bridge at once
(posts_update, on the bridge's report), only when 36b's resend guard takes it (`tally_post_job_accepted` asked on the
row as merged; a P0001 at the write falls back to the report stored as before); FinCom's own settlement by itself
(byItself) is kept over the bridge's kept result when merging; `tally_post_take_for` hands such a posting out again after
30 s. The cron's recheck runs in two transactions (`tally_post_recheck_step` judge, then `tally_post_work_then`
'recheck' applies the plan kept in `tally_post_recheck_plans`; about 1.3-1.5 s each at 50,000 entries). The cron: 201's `tally_post_work_due`,
`tally_post_work` and `tally_post_work_run` (replaced from 201's text) gain the recheck (one posting a piece, its hand-back
or the register in its own transaction). Add-only (one table, two partial indexes), one transaction, lock_timeout 10 s,
safe twice; service_role only, granted explicitly. **After 201.** No bridge change, no new Tally request. Tested:
`tests/run_migration202.py` (RED_WITHOUT_202=1 fails), run_migration199_202.py (20,000 / 50,000 timed).


## 203: a posting goes only into the linked Tally company, by its GUID (not run yet; branch next-fix-linkedguid, 19-Nov-2026)

**203, post linked guid** (19-Nov-2026, branch `next-fix-linkedguid`, the owner's hard rule: FinCom Bridge posts only into
the Tally company the client is linked to, identified by the company's GUID; **written, not run yet**; file md5
e45c70ed4a68f4b10cefe16d5fecee0d): `server/tally-cloud/migration-203-post-linked-guid.sql`. **After the applied 202**
(`migration-202-post-recheck.sql`); it refuses to run without it (no `tally_post_linked_ok` / `tally_post_recheck_job`).
This branch's own first draft of a 202 (`migration-202-post-linked-guid.sql`, never run) is withdrawn: what the applied 202
covers (the hand-out and the beat's count gated on the linked GUID open, the words on the posting) is dropped; the rest is
203. New columns: `tally_post_jobs.company_guid` (stamped as a posting is queued, from `tally_links.company_guid`, by a
BEFORE INSERT trigger `tally_post_jobs_guid`; one queued before 203 is stamped at its hand-out; posts_take sends it as
`guid`), `tally_links.guid_pick` ("pick which company") and `tally_links.guid_changed_at` (when the link's GUID last
changed from one it had, to another or none, or the client was relinked; kept by a BEFORE INSERT OR UPDATE trigger
`tally_links_guid_changed`; a first GUID on a link that had none does not move it; a link not touched since before 203
keeps its last `updated_at` there on its first touch). New (service_role): `tally_post_link_guid`,
`tally_post_beat_cos`, `tally_link_guid_pick_mark`, `tally_post_elsewhere_why(device, bridge, company)` (the beat's
`openElsewhere`: the company open only in another Windows user's Tally or one whose owner Windows cannot tell, said as the
bridge says it, and only from the beat of the bridge the posting is for: the computer's latest beat names its bridge,
`beat.bridge`, this branch's tally-ingest; a beat of another bridge, or one naming none, gives the plain words; the gate
stays shut); for owners (authenticated): `tally_link_guid_pick(book, guid)`.
Replaced with the same arguments: 202's `tally_post_linked_ok` (the single linked GUID open, and no other open company of
that name in the bridge's list), 202's `tally_post_linked_why_for` (two more plain reasons; "an owner picks"), 202's
`tally_post_take_for` (stamps a posting with none; the third look asks the gate too; each stamping UPDATE asks
`tally_post_job_blocked` again in its own WHERE, with the stamp's snapshot, so a link change committed after the check
before it holds the posting instead of stamping the new GUID), 202's `tally_post_count_for` (the
postings queued for no computer counted only when the gate is open, once per client and company; timed against 202's text
at 1,000 + 1,000 waiting postings: never slower), 174's `tally_post_job_blocked` (two cases: the client linked to another
Tally company after the posting was made, or a posting with no stamp whose link's GUID changed, or whose client was
relinked, after it was made (`guid_changed_at`, or `updated_at` for a link not touched since before 203, or `linked_at`,
later than the posting): held for a person, "The client was linked to another Tally company
after this posting was made: check the entries and post again"; never stamped with or handed to the new company; a first
GUID picked or filled, posting allowed again, a rename or a data location chosen holds nothing: the posting goes by itself,
stamped with the GUID the link has then), 155's `tally_link_guid_fill` (one
line: the marks), 110's `tally_link_guid` (a GUID from the beats only when every beat naming the company gives the same
one). No table, nothing dropped, no row changed (two triggers, if not there). One transaction, lock_timeout 3 s, safe twice; the jobs column's check is added
NOT VALID there and validated in a second short transaction of its own. **Deploy: 203, then
tally-ingest of this branch** (posts_take sends `guid`; the beat's `cos` keeps two open companies of one name apart;
posts_update keeps the port and the company; the beat's companies keep `openElsewhere` {port, why}; the beat names the
bridge that sent it, `bridge`), **then the bridge**: a posting from FinCom's queue that names no GUID waits
("Waiting for FinCom to name the linked company") and nothing is sent; nothing is guessed by name. tally-ingest's post_ok
also stops a posting whose stamp is no longer the link's GUID. The web app sends the link's GUID with a posting straight to
the bridge (`guid` on /jobs and /import, `companyGuid` on /unpost) and only to a bridge whose /status says `linkGuid`
(an older one gets nothing: "update FinCom Bridge on this computer"); a link with no GUID, two links with different
companies, or a link not read sends nothing and says which, before any confirm; the bridge refuses a browser posting that
names no GUID ("Update FinCom: ...", a job ends failed with each entry not sent). tally-ingest's post_ok, the link's GUID
gone since the stamp: "The client's Tally link changed or was removed after this posting was made". Tested:
`tests/run_migration203.py` (RED_WITHOUT_203=1 fails), `tests/run_migration202.py`; bridge: `go test ./...`
(linkguid_test.go, linkguid_closed_test.go).

## 204: the heaviest statements made lighter, the same answers (not run yet; branch next-fix-dbspeed, 21-Nov-2026)

**204, db speed** (21-Nov-2026, branch `next-fix-dbspeed`, the owner: "make the database fast ... the effect should remain
the same"; **written, not run yet**; file md5 2f2fc45ee6e392b62ab2714f51b2eab1; its indexes
`server/tally-cloud/migration-204-indexes.sql`, md5 8259bf1c4fb80dab5c5d0a19244a03a9):
`server/tally-cloud/migration-204-db-speed.sql`. Needs nothing of 199-203; runs before or after them. From staging's
pg_stat_statements (21-Nov-2026), heaviest by total time:

| statement | cause | 204 | staging, read-only EXPLAIN | stand (tests) |
| --- | --- | --- | --- | --- |
| gst-share-sweep job, every minute: `gst_share_books_due(3)` | one calc_seen probe per entry of every book (31,736) | the books with an unseen entry found by one anti-join | 288 -> 64 ms | 38 -> 8 ms |
| tally-post-register-settle job, every 10 min: `tally_post_register_settle_book`'s look-up by remote GUID | every recorder line of the book read per open register row | index `tally_recorder_lines_remote_guid` (CONCURRENTLY) and statistics `tally_recorder_lines_remote_guid_stats`; the function not touched | 332 ms of a 512-row book's lines -> index (not made on staging) | 887 -> 3 ms |
| `tally_unknown_ledger_entries(p_book)` | one ledger look-up per line (39,704) | each distinct name looked up once | 280 -> 70 ms | 116 -> 31 ms (a firm) |
| `gst_calc_rows(p_book)`, `gst_share_rows(p_book, p_guids)` | jsonb taken apart and built again at every step | built as json, made jsonb once | 858 -> 714, 528 -> 468 ms | 333 -> 218, 213 -> 183 ms |

Replaced with the same arguments and grants (restated): `gst_share_books_due` (170's text), `tally_unknown_ledger_entries`
(56's), `gst_calc_rows` (153's), `gst_share_rows` (166's); each was staging's text (md5 of the body checked by the test).
No table, nothing dropped, no row changed (ANALYZE of tally_recorder_lines only). **Apply, in this order:**
1. `sbq.sh server/tally-cloud/migration-204-db-speed.sql` (one transaction, lock_timeout 3 s; safe twice);
2. `python3 tools/apply_concurrent_indexes.py --run "sbq.sh" server/tally-cloud/migration-204-indexes.sql`: the index
   built CONCURRENTLY in a call of its own, checked valid (one left invalid by a build cut off is dropped and built again, up
   to 3 tries; exit 1 if it stays invalid), then the ANALYZE (the file's last line) only once it is valid. A CONCURRENTLY
   build cannot share a call with `set lock_timeout` (several statements in one query are a transaction block), so it runs
   under the session's own timeouts (staging, 21-Nov-2026: lock_timeout 0, statement_timeout 2 min); it blocks no reads or
   writes while it builds. Re-running step 1 alone never mends an invalid index (IF NOT EXISTS skips it): use step 2.

Tested: `tests/run_migration204.py` (RED_WITHOUT_204=1 fails): 27 cases, the same answer before and after each; applied as
above through a stand-in for the API (`tests/api_standin.py`), the index valid. `tests/run_apply_indexes.py`: the script
on a build cut off by a lock wait (left INVALID, skipped by IF NOT EXISTS), on an invalid index from before, and on a table
held longer than every try (exit 1).

## 205: the advisor's findings and the GSTIN reads, the same effect (not run yet; branch next-fix-dbspeed, 21-Nov-2026)

**205, db speed 2** (21-Nov-2026, branch `next-fix-dbspeed`; **written, not run yet**; file md5
3f5f550acf8e277c1be4120ee9650f18; its indexes `server/tally-cloud/migration-205-indexes.sql`, md5
d4d05e08f4bf0bb1b934daba82eb8be0): `server/tally-cloud/migration-205-db-speed-2.sql`. Needs nothing of 199-204.

- Staging's performance advisor: the five policies that asked `auth.uid()` once per row
  (`assistant_mismatch_status_owner_read`, `assistant_mismatches_owner_read`, `client_timings_insert_own`,
  `client_timings_read_owner`, `assistant_uploads_add`) ask it once per statement, `(select auth.uid())`; each is altered
  in place (ALTER POLICY) and only if its words are staging's (else the file stops and names it). The same rows seen and the
  same writes allowed or refused for an owner, a staff member, an inactive owner, another firm's owner and anon (the test).
  The 21 foreign keys it names get an index each (`<table>_<column>_fkey_idx`, CONCURRENTLY, if not there).
  `tally_sync_reads` (no primary key) is left: no column or set of columns is a key without a new column.
- `gst_calc_gstins` (153's text; 38 ms, 1,234 calls): the book's company GSTINs by a loose index scan on the new
  `tally_vouchers_cmp_gstin` (book_id, cmp_gstin): one look-up per distinct GSTIN instead of every entry (stand: 11.4 -> 0.4 ms).
- `gst_itc_inputs` (171's text; 106 ms): its GSTINs the same way; the rest as it was (stand: 5-10% faster). Finding its first
  and last dated month from each end of the book was tried and was slower on staging, so it was not done.

Replaced with the same arguments, grants restated (service_role). No table, column or policy added, nothing dropped, no row
changed. **Apply, in this order:** 1. `sbq.sh server/tally-cloud/migration-205-db-speed-2.sql` (one transaction,
lock_timeout 3 s; safe twice); 2. `python3 tools/apply_concurrent_indexes.py --run "sbq.sh"
server/tally-cloud/migration-205-indexes.sql` (the 22 indexes, each in a call of its own, checked valid, as for 204). The 21
foreign-key columns checked on staging (read-only, 21-Nov-2026): all there, uuid. Tested: `tests/run_migration205.py`
(RED_WITHOUT_205=1 fails), applied as for 204, every index valid.

## 206: Daily Check (not run yet; branch next-assistant, 22-Nov-2026)

**206, Daily Check** (22-Nov-2026, branch `next-assistant`; **written, not run yet**). docs/ASSISTANT-PHASE1.md, section 0.
**Apply, in this order:** 1. `sbq.sh server/assistant-night/migration-206-assistant-night.sql` (md5 a6f49678373b22300b4da588f897617f; one
transaction, lock_timeout 10 s; safe twice; add-only: new tables client_contacts, assistant_prefs, assistant_mail,
night_runs, night_findings, client_asks, ask_sends, night_entries, daily_log, their RLS, explicit grants and new
functions); 2. deploy the functions assistant-night and assistant-send; 3. `sbq.sh server/assistant-night/migration-206-cron.sql`
(md5 7995829e6e2cf4670876564103543a9f; the night timer, 02:00 to 05:20 IST, and the 05:35 list of clients not reached). Needs nothing of 199-205. Its log table is `daily_log` (staging's `assistant_log` is the Ask FinCom chat's and is not touched); it stops, naming them, if any of its table or function names is already used by something else. Tested: `tests/run_migration206.py` (pg_stand, with the chat's assistant_log in place).

## 207: Daily Check, a Draft closes when its finding stops being a question (not run yet; branch next-assistant, 23-Nov-2026)

**207** (`server/assistant-night/migration-207-night-close-drafts.sql`, md5 0bdc8c941b1cfc375da3ee0a6e1c0f6c; **written, not run yet**). Needs 206.
night_apply replaced (same arguments, grants and mark restated): a finding that goes to "you" (or dismissed) closes its
Draft question (closed_by 'fincom', "the firm looks at it first"); an Asked or Answered one stays as it is; cleared Drafts
close with 'fincom'; a question FinCom closed reopens as a Draft when its finding is a question again (one a person closed
stays closed). client_asks.closed_by may be 'fincom' (its check widened, by name). No row changed. Safe twice; one
transaction. **Apply:** `sbq.sh server/assistant-night/migration-207-night-close-drafts.sql`. If 206 is ever run again,
run 207 after it (206 would put its own night_apply back). Tested: `tests/run_migration206.py` section 8. Existing Drafts
of findings already "you" close at the next night run.

## 208: Daily Check phase 2 (a draft, not run yet; branch next-daily-p2, 22-Nov-2026)

**208** (`server/assistant-night/migration-208-daily-phase2.sql`, md5 5faf81f99c69c37327087eae72cd70c2; and
`server/assistant-night/migration-208-cron.sql`, md5 f1a2d0d8d49d70cf9faf8b30e834830b; **written, not run yet**). Needs 206
and 207 (it stops, saying so, without them). docs/DAILY-CHECK-PHASE2.md section 5. Add-only: new table `daily_trust` (RLS,
read by the firm, written only through `trust_set` / `trust_dismiss`, the owner only, logged), `trust_stats`, `trust_kind_of`,
`remind_due` / `remind_logged` (service role only), `entry_claim` / `entry_release` / `entry_approved` (Approve's claim), `entry_settle` / `asst_draft_state` (claims left by a
closed tab; the night);
`night_findings.kind` (incl. `setoff_exclude`), `night_entries.source` and `night_entries.state` checks widened by name (only if 206's). No row changed; nothing of 206 or 207 replaced. One transaction, lock_timeout 10 s, safe twice; it stops,
naming them, on any of its names already used by something else. **Apply:** 1. `sbq.sh server/assistant-night/migration-208-daily-phase2.sql`;
2. deploy assistant-night again; 3. `sbq.sh server/assistant-night/migration-208-cron.sql`. Tested: `tests/run_migration208.py`.

## 258: an entry that needs review is settled by its FinCom mark, Tally asked once a day at most (not run yet; branch next-post-autoheal, 19-Dec-2026)

**258** (`server/tally-cloud/migration-258-post-autoheal.sql`, md5 in the branch's report; **written, not run yet**). Runs
after 251 (its guard checks that `tally_post_recheck_step` is 251's text, md5 of prosrc e186dead248edec7962a5c4c74d2ec24,
as staging runs it on 19-Dec-2026). 257 is next-ml-shared's. One function replaced (251's text, each change marked "258"),
one added; add-only, one transaction, lock_timeout 10 s, safe twice; service_role only. With FinCom Bridge 2.5.38 (its
check looks for an entry by its FinCom mark on its date, any financial year):
- found by its mark: In Tally. Not found since it needed review: released and sent again once by its posting (the bridge
  looks once more before it goes) ONLY when nothing of Tally's says it made, kept or may have taken the entry (a send
  Tally did not answer counts as taken: a person checks the Day Book) and FinCom's read is complete since the posting; Tally kept it in Import
  Exceptions: a person accepts it there (plain words), never sent; Tally said it made it: never sent, a person once
  FinCom's read of that date is complete with no voucher like it; seen in Tally once and deleted since: a person;
- Tally is asked at most once a day for an entry (was: 2, 10, 30 minutes, then hourly), the cloud reads the answers every
  2 hours; left to a person after 30 days of daily looks, in words (was: a day);
- `tally_post_recheck_reopen(false)` gives the counts by reason (read only); `tally_post_recheck_reopen(true)`, run once
  after the bridge is out, opens the rechecks a day's limit left to a person and enrolls the rest, each with 30 days from now.
**Apply, in this order:** 1. review; 2. release FinCom Bridge 2.5.38 (full release check); 3. `sbq.sh
server/tally-cloud/migration-258-post-autoheal.sql`; 4. `select tally_post_recheck_reopen(true)` (service role). Tested:
`tests/run_migration258.py` (RED_WITHOUT_258=1 fails).

## 259: Tally's parked entries, shown beside each held entry (not run yet; branch next-parked-read, 19-Dec-2026)

**259** (`server/tally-cloud/migration-259-parked-list.sql`, md5 in the branch's report; **written, not run yet**). Needs
nothing of 258 (runs after it by number). One new table `tally_parked_lists` (a book and day: Tally's parked entries as
FinCom Bridge 2.5.39 read them, entries with a FinCom mark only (others a count, `unmarked`), Tally's error types, the
bridge's own `read_at` (and `received_at`), or "can't list here"; held_n / seen_n log the
match by FinCom mark; 90 days kept a book), two new functions: `tally_parked_put` (tally-ingest's kind parked_list) and
`tally_parked_wanted` (the books whose held entries carry Tally's exception words and have no list today nor a "can't
list" within 7 days: the heartbeat's parkedAsk). Add-only, one transaction, lock_timeout 10 s, safe twice, SECURITY
DEFINER search_path public, pg_temp; grants explicit (the table: authenticated reads its firm's rows, service_role
writes; the functions: service_role only). Shown and logged only: nothing is sent, resent or settled by it; 258's
rules unchanged. **Apply, in this order:** 1. review; 2. `sbq.sh server/tally-cloud/migration-259-parked-list.sql`;
3. deploy tally-ingest; 4. release FinCom Bridge 2.5.39 (after 2.5.38). Tested: `tests/run_migration259.py`.

## 260: an index for the firm-wide notice of entries not in Tally yet (branch next-fix-popup, 20-Dec-2026)

**260** (`server/tally-cloud/migration-260-notin-index.sql`, md5 `4d87e6b7d26bf37519f307c7c5df16ba`; **written, not run
yet**). Needs nothing of 259. One partial index, `tally_post_register_open_firm` on `tally_post_register (firm_id)` where
`closed_at is null and state in ('queued','sent','refused','needs_review')`: the bell's and Home's read of the firm's open
register rows (app/src/lib/notInTally.js) walks only those. Add-only, one transaction, lock_timeout 10 s, safe twice; no
function, policy or grant changes. The app works without it (the read is the same, slower on a large register).
**Apply:** `sbq.sh server/tally-cloud/migration-260-notin-index.sql`. Tested: `tests/run_migration260.py` (the plan uses it).

## 257: the shared generic model and automatic rollback of the nightly learning job (branch next-ml-shared, 19/20-Dec-2026)

**257** (`server/tally-cloud/migration-257-ml-shared-model.sql`, md5 `2c45a3215c1997276ca9b274311e4200`; **written, not run
yet**). Needs 249, 252 and 256 (ml_runs, ml_client_metrics, ml_task_metrics; runs after them). New: `ml_canonical_head`,
`ml_client_heads` (ml_worker, service_role), the tables `ml_shared_patterns` (a token, direction and canonical head seen
in 3+ different clients, tokens only from the job's allow-list shared_words.txt; no firm, client, amount, ledger or
party; read by ml_worker and service_role only), `ml_shared_predictions` (per client, capped at 0.979)
and `ml_shared_metrics` (the shared model's nightly measure; ml_worker and service_role only). The status checks of
`ml_client_metrics` and `ml_task_metrics` are widened to allow `rolled_back` (the same values plus it). Also `ml_bank_line_links` (a client's bank lines linked
to a bill / invoice / TDS payment or confirmed by Tally's read-back; ml_worker, service_role) and `ml_client_heads`'s
`parking` column (ledgers under Suspense A/c). One transaction,
lock_timeout 5 s, safe twice, SECURITY DEFINER search_path public, pg_temp; grants explicit. **Apply:** `sbq.sh
server/tally-cloud/migration-257-ml-shared-model.sql`, then paste the new `server/ml-nightly/install.sh` on the fincom-ml
server. The job runs as before without 257 (no shared model, no rollback). Tested: `tests/run_ml_nightly.py`,
`tests/run_ml_clean_shared_rollback.py`.

## 262: entries FinCom posted, later changed or deleted in Tally (branch next-accuracy-checks, 20-Dec-2026)

**262** (`server/tally-cloud/migration-262-post-corrections.sql`, md5 `cdc1da157cafa05c627beffe60bcccc1`; **written, not run yet**). 261 left for a
bridge branch. Needs 246 (ml_examples) and 249 (ml_worker); nothing of 252-260. One new table `tally_post_corrections`
(a posted entry's later change by its AlterID, or its deletion: kinds deleted / date / party / type / amount / ledger /
gst / tds, when, the lines before and after, who suggested what was posted: model / rule / history / staff / unknown),
three new functions: `tally_corrections_scan(days)` (the nightly job runs it before training: the register's in_tally
entries of the last 30 days against FinCom's copy of Tally, tally_vouchers by fincom_id and tally_voucher_versions; a single
ledger swapped on an entry with a labelled example becomes an ml_examples row 'correct_after_post'),
`tally_corrections_report(days)` (server/ml-nightly/morning-report.sql: per client, posted, corrected, the rate, by kind
and by who) and its helper `tally_corr_lines`. ml_examples' event check, ml_training_rows and the policy
ml_examples_worker take the one more event (246's / 249's lists, nothing else). The label fed: a bank voucher's counter (party) ledger; a bill's or invoice's purchase / sales / expense ledger only (never the party, a bank, cash, tax or round-off ledger); an entry FinCom itself sent again (the register's history) is no correction. ml_training_rows is replaced only when it is exactly 246's text (checked against temporary views; 257 does not touch it): otherwise 262 stops with nothing changed. Add-only, one transaction, lock_timeout
10 s, safe twice, SECURITY DEFINER search_path public, pg_temp; grants explicit (the table: members read their firm's rows;
the functions: ml_worker and service_role). No Tally request. **Apply:** 1. review; 2. `sbq.sh
server/tally-cloud/migration-262-post-corrections.sql`; 3. paste server/ml-nightly/install.sh again on the fincom-ml server
(train.py calls the scan). Tested: `tests/run_migration262.py`.

## 263: 262's corrections without the false ones (branch next-corrections-fix, 21-Dec-2026)

**263** (`server/tally-cloud/migration-263-corrections-fix.sql`, md5 `03be06f0aded02f4abda8e5e9fdd9f10`; **written, not run yet**). After 262 (needs
its table and scan, and 251's `tally_vouchers.source`). 262's first nightly scan on staging (21-Dec) recorded 1,634
changes against 5,612 entries posted (29%); 1,043 were none: 519 "deleted" were FinCom's own provisional rows (251's
`fincom:<id>`, retired by design when Tally's read brings the entry), 524 "deleted" were bulk removals (14 to 359
FinCom entries of a book out of Tally within an hour). The 560 changes and 31 single deletions are real (591, 10.5%).
New `tally_corr_not_a_change(book, guid, fincom_id, deleted)` (why a recorded change is none: fincom_own_row,
back_in_tally, fincom_entry_live, bulk_removal = 10 or more FinCom-posted entries of the book out within an hour);
`tally_corrections_scan` replaced (262's text, three changes marked 263: Tally's rows only, such deletions skipped, a Day
Book / recorder re-read step in the register's history no longer counts as FinCom's sending); one-time
`tally_corrections_cleanup(apply default false)`: counts 262's rows by reason; **with true it deletes the rows that are no
change** (only those; one that fed ml_examples is kept) - the owner's approval first; executable by the database owner only.
Running 263 changes no row. Add-only otherwise, one transaction, lock_timeout 10 s, safe twice, SECURITY DEFINER
search_path public, pg_temp, grants explicit (the scan: ml_worker and service_role as 262). **Apply:** 1. review; 2.
`sbq.sh server/tally-cloud/migration-263-corrections-fix.sql`; 3. `select * from tally_corrections_cleanup();` (dry run:
expect about fincom_own_row 519, bulk_removal 524, a change (kept) 591); 4. after the owner's yes,
`select * from tally_corrections_cleanup(true);`. Tested: `tests/run_migration263.py`; `WITH263=1 tests/run_migration262.py`.

## 264: time to first value (branch next-ttfv, 21-Dec-2026)

**264** (`server/console/migration-264-ttfv.sql`, md5 `6a565fe858388b5fc05adf4e55b2fb73`; **written, not run yet**). Needs 104
(`tally_connect_steps`), 110 (`tally_links`), 118 (the console); reads 119's `firms.is_test` when it is there. The owner's
plan "A new CA firm sees value in 10 minutes", step 1: new `ttfv_marks` (firm, step) -> the first time each milestone was
reached, kept once found (RLS on, no policy; service role only). `ttfv_capture(firm)` works out what FinCom already keeps:
Tally answering = first `tally_companies.first_seen`; company linked = least of `tally_companies.linked_at`,
`tally_links.linked_at`, `tally_connect_steps` 'linked'; 7 days read = a linked book holding all 7 days before its link
day (`tally_days`, clamped to `tally_books.from_date`). Firm set up and health opened come only from the app
(`ttfv_mark(step)`, a signed-in member for their own firm; health counts only after the 7 days). `ttfv_firms(days)` (service
role only) gives the console's Owner-only "Time to first value" its rows (`console-admin` action `ttfv.report`, roles owner).
Running 264 keeps the milestones that can be worked out of every firm that signed up in the last 366 days (older firms are never looked at) (source 'backfill'; the rest: no row = unknown)
and schedules `ttfv-capture` every 10 minutes when pg_cron is there. Add-only, one transaction, lock_timeout 10 s, safe
twice, SECURITY DEFINER search_path public, pg_temp, grants explicit. **Apply:** 1. review; 2. `sbq.sh
server/console/migration-264-ttfv.sql`; 3. deploy `console-admin` (server/console/index.ts) and the console; 4. the app
build (its Overview calls `ttfv_mark`; before 264 the call is refused and ignored). Tested: `tests/run_migration264.py`,
`deno test server/console/ttfv_test.ts`, `tests/run_console_ttfv_ui.py`.
## 265: the last 7 days first after a link (branch next-autolink, 21-Dec-2026)

**265** (`server/tally-cloud/migration-265-first-week.sql`, md5 `f96a6addf1ada009469aa172df2c6ad0`; **written, not run yet**). After 251 (its guard
checks that `tally_period_next_paced` is 251's text, md5 of prosrc f9b6624e5602655be92859671e30fc55, as staging runs it);
264 is reserved for next-ttfv. The owner's plan "A new CA firm sees value in 10 minutes", step 2: the ledger list, then the
last 7 days, then the year. `tally_period_next_paced` replaced (251's text, each change marked "265"): a book with no
ledger list yet (`tally_books.ledgers_at` null) whose period is under 2 minutes old gets no days (the ledger list asked at
the link goes first; never longer than 2 minutes); the last 7 days of the period not read whole go first in every answer
as days to fetch, counted or not, newest first, but only within an hour of a day's first hand-out (then 238's
rules), and by day one place is always left for the rest; the rest as before in the room left. `tally_autoday_queue_of`
replaced (222's text, md5 of prosrc 19154f8c7597675e85bda2d2d162bed2 as the stand runs it: read it back on staging
before applying; one line marked "265"): the period it starts by itself is this financial year (unless a later linked book of the client exists: a split's earlier years keep 222's year), not the year of the
book's first day. The pace (3 a beat by day, 30 at
night or while Tally is left alone), the bridge's gates and its requests are unchanged (FinComDayHeads / FinComDayHeadsPart,
then FinComVoucherObject / FinComVoucherBatch: already on docs/tally-allowlist.md; no bridge change). New
`tally_first_week(p_book)` (a member of the book's firm, or the service role; reads only): {period, from, to, days, read,
skipped, done, doneAt, ledgersAt}; doneAt is the time the last of the 7 days was read: the signal the health check opens on
(the app's window event `fincom:first-week`, lib/firstWeek.js) and time-to-first-value can record. Add-only (one function
replaced, same signature; one added; no table, column or row), one transaction, lock_timeout 10 s, safe twice, SECURITY
DEFINER search_path public, pg_temp, grants explicit. **Apply:** 1. review; 2. `sbq.sh server/tally-cloud/migration-265-first-week.sql`;
3. the app build of next-autolink (without 265 the page's line stays at "Reading the ledger list…" and nothing is said).
Tested: `tests/run_migration265.py`.
## 266: the caller's own time-to-first-value milestones (branch next-health, 21-Dec-2026)

**266** (`server/console/migration-266-ttfv-mine.sql`, md5 `004748605fb700b189680fa77335968c`; **written, not run yet**). After
264 (its guard checks `ttfv_marks` and `ttfv_capture`). The owner's plan "A new CA firm sees value in 10 minutes", step 4:
the app's Getting started (Today) shows when each step was done, from sign-up ("Done · 2:15"). New `ttfv_mine()`: a
signed-in member, their OWN firm only (`my_firm()`): runs `ttfv_capture(firm)` then returns {signed_up, firm_set_up,
tally_answering, company_linked, days_read, health_opened} (null: not yet). `ttfv_marks` stays service-role only. Add-only
(one function), one transaction, lock_timeout 10 s, safe twice, SECURITY DEFINER search_path public, pg_temp, execute for
authenticated and service_role. **Apply:** 1. review; 2. `sbq.sh server/console/migration-266-ttfv-mine.sql` (after 264);
3. the app build of next-health (without 266 the steps still tick from the page's own state and just say "Done").
Tested: `tests/run_migration266.py`.
## 267: the console's authenticator code can be switched off (branch next-console-nototp, 21-Dec-2026)

**267** (`server/console/migration-267-console-signin-code.sql`, md5 `64e7fca5426b846d5a10b7a620e6d233`; **written, not run yet**). After 118 and
119 (its guard checks `console_settings`, `console_audit_add`, `console_admin_owner_check`). The owner, 21-Dec-2026:
"Dont use totp as of now, just by passord it ahould open". A row in `console_settings` (key `signin`, {"require_code":
false}), inserted only when missing, with one change-history row quoting the owner; `console_require_code()` (no row:
true) and `console_signin_code_on(p_by, p_reason, p_ip, p_ua)` (owner only, audited; already on: same_value). Add-only,
one transaction, lock_timeout 10 s, safe twice (never undoes a "back on"), SECURITY DEFINER search_path public, pg_temp,
the service role only. **Apply:** 1. review; 2. `sbq.sh server/console/migration-267-console-signin-code.sql`; 3. deploy
console-admin and the console of next-console-nototp (without 267 the code stays required, as before).
Tested: `tests/run_migration267.py`.

## 291: corrections after posting linked to the learning (branch next-ml-fix-1227, 27-Dec-2026)

**291** (`server/tally-cloud/migration-291-corrections-link.sql`, md5 `014eee8be54e095d6081ecfaf0db40c7`; **written, not run yet**). After 262 and 263.
Numbered 291: 286-290 are the sub-users branches'. KRATOS had 129 of 135 corrections with no task or example (a bank entry's
id is its statement row's id while its examples are keyed by the line's fingerprint, and bulk Suspense postings have no
example), and a Suspense line moved to a tax ledger or split over two ledgers recorded no new ledger. New column
`tally_post_corrections.labels_new`; new `tally_corrections_relink(days)` (bank and card corrections with no example: the
ledger swapped from the lines already held, a Suspense ledger's answer may be a tax ledger, a split recorded as one with
the larger ledger learnt; the item by entry id, statement row fingerprint, date and amount, else the statement row itself;
one 'correct_after_post' example, eid as the scan's); `tally_corrections_scan` replaced (263's text plus one line: it runs
the relink), so the nightly job links them without a code change on the server. Running 291 changes no row; the scan then
fills only empty link columns (and adds 'split'). Add-only, one transaction, lock_timeout 10 s, safe twice, SECURITY DEFINER
search_path public, pg_temp; the relink executable by nobody but through the scan. **Apply:** 1. review; 2.
`sbq.sh server/tally-cloud/migration-291-corrections-link.sql`; 3. the next nightly scan links them (about 600 bank
corrections on staging in the last 30 days, KRATOS 129). Tested: `tests/run_migration291.py`.

## 292: the night's parity runs in small batches, and the server's failures reported (branch next-fix-srv-1228, 28-Dec-2026)

**292** (`server/tally-cloud/migration-292-night-batches.sql`, md5 `65be84463cceeb0b18b652e759afd5b7`; **written, not run yet**). After 164, 206 and
209. Staging, 21-27 Dec 2026: gst-run answered 546 WORKER_LIMIT 27-116 times a night (job gst-share-parity posted all 27
books at once every 5 minutes; requests side by side in a worker take each other down), and nothing in the database
showed it (pg_cron's job succeeds whatever pg_net gets back). New `gst_parity_tries` and `gst_share_books_parity(n)` (the
books in turn by when last tried; none tried in the last 4 minutes); job gst-share-parity every minute 20:00-24:00 UTC with
2 books a call. New `net_call_log` (gst_run_post, replaced: 209's text plus one insert a call) and `fn_http_errors` (pg_net's
5xx / timeouts / errors, copied every 5 minutes by the new job fn-http-errors-capture; the body's error code only), and
`fn_health_report(hours, min)`, printed by `server/ml-nightly/morning-report.sql` (section "server health"). Guards:
gst_run_post's body and the job's command must be 209's (md5) or 292's; a same-named object not 292's stops it. Add-only,
one transaction, lock_timeout 3 s, safe twice, SECURITY DEFINER search_path public, pg_temp; the report for service_role and
ml_worker only. Review additions: `tally_calc_version` replaced (152's text, md5-guarded, plus order-free hashes of each voucher's GST fields and gst_alter_id and each line's ledger, amount, HSN and rate; CALC_V 292.1, so every kept result moves to a new version once and is worked out again on its next ask; 7R about 50 ms -> 157 ms); gst_run_post waits 120 s; assistant-night-a/b claim night_due(1) every 2 minutes (command md5-guarded). Deploy gst-run from the same branch with it (the handler keeps the entries made once, so a cut-off run
resumes). **Apply:** 1. review; 2. `sbq.sh server/tally-cloud/migration-292-night-batches.sql`; 3. the next morning:
`select * from public.fn_health_report(24, 5);`. Tested: `tests/run_migration292.py`.

## 293: assistant-night's calls logged (branch next-fix-night-mem-1229, 29-Dec-2026)

**293** (`server/assistant-night/migration-293-night-post-log.sql`, md5 `0d89f58a8012096d7c49e73ee51b81d8`). After 206 and
292. assistant-night's jobs called net.http_post straight from the job, so its 546s (Leads Brand Connect, 28-Dec) showed in
fn_http_errors with no function name. New `night_post(n)` (SECURITY DEFINER, executable by nobody but the job's owner):
the same request per client night_due(n) claims, each logged in net_call_log as fn 'assistant-night'. Jobs
assistant-night-a/b keep their schedules and now run `select public.night_post(1)` (guarded: 292's command by md5, or
293's). assistant-night-remind unchanged. Add-only, one transaction, lock_timeout 3 s, safe twice. Deploy assistant-night
from the same branch (nightchecks reads the books once a run). **Apply:** `sbq.sh server/assistant-night/migration-293-night-post-log.sql`;
next morning `select fn, what, status, code from public.fn_http_errors where fn = 'assistant-night';`.

## 294: the GST 3B queue's timer, gst-run-warm (branch next-gst-warm-1229, 29-Dec-2026)

**294** (`server/gst-run/migration-294-gst-warm-job.sql`, md5 `2198fb3e18ad73cd77ef6d50ee942fd9`; **run on staging 29-Dec-2026 03:29 UTC**). After 153 and 292.
153 made job gst-run-warm only where the Vault secrets were already there; staging never had it, so gst_calc_queue moved only on a
member's miss (31 clients waiting since 11-Nov). New `gst_calc_warm_n(max)` (gst_calc_take's own conditions; only what is
spare of 3 gst-run runs at once: 3B runs going plus gst-run's other calls in flight in net_call_log); job gst-run-warm every
minute 00:00-19:59 UTC (not beside the night's parity runs), 20 s into the minute, at most 2 calls, through gst_run_post (each
logged as 'warm', 546s in fn_http_errors). Attempts cap unchanged (3 unfinished runs: too big, left to the app). Known limit:
gst-share-sweep (209) does not count warm's calls. Guards: the job's command 153's (md5) or 294's; gst_run_post must be 292's.
Add-only, one transaction, lock_timeout 3 s, safe twice. Staging, first 16 minutes: queue 31 -> 27, GST 3B months kept 3 ->
72, 34 calls all 200, no errors. **Undo:** `select cron.unschedule('gst-run-warm');`. Tested: `tests/run_migration294.py`.

## 295: job alerts (branch next-job-alerts-1229, 29-Dec-2026)

**295** (`server/tally-cloud/migration-295-job-alerts.sql`, md5 `739434022eaa32f39136203aa3cc1505`). After 292 (fn_http_errors).
The owner's rule: a job still failing after 3 tries is raised for Claude to fix. New table `job_alerts` (source, key, first/last
failure, tries, short error with secrets hidden, status open -> handled -> resolved; one live row per source and key) and
`job_alerts_scan()` (job `job-alerts-scan`, every 15 minutes, about 0.2 s): pg_cron jobs with 3+ failed runs in a row, night_runs
failed after 3 tries (or running over 3 h), gst_calc_queue attempts >= 3, fn_http_errors 3+ per function and action in 24 h,
ml_runs latest failed / stuck / none in 30 h, ml_client 3 nights failed or rolled back, tax_sources not ok for 3 days,
tax_documents new/failed after 3 attempts, tally_post_jobs not done after 3 attempts (read only). Healthy again: resolved;
handled and still failing 24 h later: open again; a source it cannot read raises its own alert. `job_alerts_open()` for
service_role only. Add-only, reads the jobs' records only, one transaction, lock_timeout 3 s, safe twice. Applied on staging
29-Dec-2026. **Read:** `select * from public.job_alerts_open();` **Handled:** `update public.job_alerts set status = 'handled',
handled_at = now(), note = '...' where id = N and status = 'open';`. Tested: `tests/run_migration295.py`.

## 296: job alerts fixes (branch next-job-alerts-1229, 29-Dec-2026)

**296** (`server/tally-cloud/migration-296-job-alerts-fixes.sql`, md5 `58581271bd72266279ab3131c9cd080b`; **run on staging 29-Dec-2026**). After 295.
Review of 295; replaces `job_alerts_scan()` only: a pg_cron job with no name no longer stops the scan ('jobid N'); each job's last
runs (not a 3-day window); fn_http_errors needs 3+ in 24 h and one in the last 2 h; ml_client needs a failed night among the 3
(rollbacks alone are the guard working); tally_post_jobs skips dismissed, taken/running unless stuck over 2 h, 14 days; more
secrets hidden (user:pw@ URLs, authorization / x-cron-key / *_key / apikey values, Basic, bare sb_secret_ / sk- keys); reopen on
least(handled_at, now()). Job job-alerts-scan now `7-59/15 * * * *`, command `set statement_timeout = '60s'; select ...` (a
function's own SET statement_timeout does not cap the calling statement). Guards: the scan 295's or 296's (md5), the job's
command 295's or 296's. Add-only, one transaction, lock_timeout 3 s, safe twice. Staging after: 1 open alert (ml_client,
Posterity), fn_http_errors '(call not logged)' resolved. Tested: `tests/run_migration296.py`.

## 297: GST bulk fix examples, task gst_fix (branch next-bulkfix-1229, 29-Dec-2026)

**297** (`server/tally-cloud/migration-297-ml-gst-fix.sql`, md5 `ac180b5a5486f99136b4bc39da0be0cd`; **written, not run**). After 246 and 253 (with or without 288).
ml_examples.task may also be 'gst_fix' (the check made again with one more value); the examples' function (288's
ml_examples_add__inner when 288 is run, else ml_examples_add) gets 253's text with 'gst_fix' added, nothing else. Guard: the
function's source md5 b29e5b29d765a211a1d821b5376eb799 (253's) or this migration's comment '(migration 297)'. Add-only, one
transaction, lock_timeout 5 s, safe twice. Until run, gst_fix examples are skipped; the page's own learning works without it.
Tested: `tests/run_migration297.py`.

## 298: Daily Check never asks the client the same thing twice (branch next-asks-norepeat-1229, 29-Dec-2026)

**298** (`server/assistant-night/migration-298-asks-norepeat.sql`, md5 `86ba859898019925760ba93ed62da1da`; **not run anywhere**; 294-296 are on staging, 297 is the bulk-fix branch's). After 206 and 207
(night_apply must be 207's, md5 `e07a52ab57cae62b36f5f6357a22e1e9`, as live on staging 29-Dec). Leads Brand Connect got 700
Draft questions in one night: 247 were the same bank lines again (one statement uploaded twice), most of the rest lines to
the same few counterparties. New `client_asks.group_key` / `group_of` (a line put under its group's question, never sent by
itself, follows it: Asked, Answered with its reply, Closed, Opened again; trigger client_asks_group_follow). night_apply
(same arguments, grants, comment): a new line of a key with an open question goes under it; a key answered: under the
answer ("answered before"); answered and closed: a new question already Answered with that reply, never sent; else one
question in the group's words. A head settled by itself hands its question on (ask_group_handover). Counts gain joined,
earlier. ask_send_prepare (ask_send_prepare__inner after 288; 206's body by md5 `40fb725a8075837dbf3d823dd5838e83`, plus `a.group_of is null`): a send carries a group's first question only. One-time `ask_regroup(firm, client, batch)` / `ask_regroup_undo(batch)` (service role only): open DRAFTS never in
any send, one question per key (a group with words a person edited is left alone), every change kept in client_asks_regroup. Add-only, one transaction, lock_timeout 3 s, safe
twice, SECURITY DEFINER search_path public, pg_temp. **Deploy assistant-night from the same branch with it** (the night
gives facts.gk / gtext / gn, drops the second copy of a line in two statements, and sends lines FinCom's learning can
answer to Needs you; a guess or earlier choice a person picks there becomes the line's entry the next night). **Apply:** 1. review; 2. `sbq.sh server/assistant-night/migration-298-asks-norepeat.sql`; 3. deploy
assistant-night; 4. after its first night: `select public.ask_regroup('<firm>', '<client>', 'regroup-<date>');` (undo:
`select public.ask_regroup_undo('regroup-<date>');`). Tested: `tests/run_migration298.py`, `tests/run_asks_norepeat.mjs`,
`tests/run_asks_group_ui.py`.

## 299: removals kept on the server, client_trash scoped to the client (branch next-fix-trash-1229, 29-Dec-2026)

**299** (`server/books-sync/migration-299-client-trash.sql`, md5 `3e631523b353bd70bf3002dd0a750fdd`; **run on staging 29-Dec-2026 08:01 UTC**,
without its begin/commit lines, as migration `299_client_trash`). **Replaces 17** (`books-sync/migration-17-trash.sql`), which
was written "staging, not applied yet" on 01-Oct-2026 and never run: staging had no client_trash, trash_put or trash_restore,
so "Delete statement", "Remove the books" and "Remove Tally data and all GST work" were kept in the deleting browser only (the
app falls back quietly on PGRST202). 17 is firm-wide; since the sub-users (286-289) that would let any member read and restore
every client's removals. 299 = 17's table and functions with the records rule: read by the firm's members who may see the
client (owner, or a member the client is given to) or a superadmin; `trash_put` only by a member who may work on the client
(can_work_client) and only for a client of the caller's firm; `trash_restore` the same on the row's own client (another
firm's or an unseen client's row reads as not there). Guards: trash_put / trash_restore must be 17's or 299's (md5), a
client_trash already there must have 17's columns. Add-only, one transaction, lock_timeout 3 s, safe twice (17 run after it
is undone by running 299 again). SECURITY DEFINER, search_path public, pg_temp; table: select for authenticated, select /
insert / update for service_role, nothing for anon, no delete for anyone; functions: execute for authenticated only. Read
back on staging: prosrc md5 trash_put `873d899be92a5bcb5b6c31958b9cdc6b`, trash_restore `6636b2c098f51ba361d24deaa6f0d5c3`,
RLS on with the one read policy. Do not run 17 anywhere (GO-LIVE step 14: run 299 instead, after 286). Tested:
`tests/run_migration299.py`, `tests/run_trash_server.py` (the app now restores the removal shown, by id).
One-off after it (29-Dec-2026 08:0x UTC, migration `299b_leads_dup_statement_trash`): one client_trash row for Leads Brand
Connect's duplicate statement stmw0bkq0by02qk (soft-deleted 07:39 UTC before the table existed), built from the records as
they were (616 rows, no keys), so More → Restore a deleted statement can put it back; the records unchanged.

## 300: the nightly bank model reads its client's Tally ledger groups and bank accounts (branch next-ml-next-1229, 29-Dec-2026)

**300** (`server/tally-cloud/migration-300-ml-ledger-groups.sql`, md5 `37a12b20c1f2f5a5a018994b9736211b`; **run on staging
29-Dec-2026**, without its begin/commit lines, as migration `300_ml_ledger_groups`). Add-only, after 257: two read-only
SECURITY DEFINER functions (search_path public, pg_temp), execute for ml_worker (and service_role) only:
`ml_client_ledger_groups(firm, client)` (each live ledger's parent, group chain and primary group, the same joins as
ml_client_heads) and `ml_client_bank_accounts(firm, client)` (clients.data->bankAccounts: id, ledger, last4). Guarded:
stops before 257, and stops if either function exists with a body other than this migration's (md5). Re-runnable. The
nightly job (train.py) uses them only when both exist and ml_worker may run them; without them it works by ledger name as
before. Tested: `tests/run_migration300.py`, `tests/run_ml_nightly.py` (300 block), `tests/run_ml_contra_1230.py`.

## 301: a posting is never pinned to a FinCom Bridge that has gone quiet (branch next-fix-stale-bridge-1229, 29-Dec-2026)

**301** (`server/tally-cloud/migration-301-post-not-stale-bridge.sql`, md5 `8546ad9d713c7c68e7945aaeec52c037`; **run on staging 29-Dec-2026 11:26 UTC**, without its begin/commit lines, as migration `301_post_not_stale_bridge`; 300 is the ML branch's). After 185
and 288: replaces only the body `tally_post_enqueue_to__inner` (guard: md5 of prosrc `7094a7cc62d4d48783e9f27dc28a3b8d`, 185's text
renamed by 288, or 301's `56c73f98b0d2b7ad4591369e675520a6`); 288's wrapper untouched. New `tally_bridge_heard(device, bridge, within)`
(service_role only). Staging 29-Dec 15:25 IST: 100 bank lines were pinned (the `elsif lk` branch) to the poster's saved own
bridge, last heard 17-Dec, and sat 'waiting' with 0 attempts. Now, when a posting names no bridge, the poster's linked bridge
with the company open, or their newest own "go-" bridge with it open, comes first only when heard within 10 minutes; else, as
before, the bridge serving the company now (142, data location checked); else the linked bridge (142's pick-up rule hands it to
any bridge that may take it; when it comes back it takes it itself); else queued for no computer (185); else the poster's
silent own bridge, as before (never a refusal where it was queued before). Kept pinned rather than
unrouted on purpose (review FIX 6): an unrouted posting is taken only by a bridge that proves the link's data location, so a
poster's own bridge whose Tally shows "Data:" would no longer take its own postings when back. Who may post, the data-location
check and the pick-up rules are unchanged; no row is changed. Add-only, one transaction, lock_timeout 3 s, safe twice,
SECURITY DEFINER search_path public, pg_temp; grants explicit. Tested: `tests/run_migration301.py` (RED before 301). The
pages (lib/postStuck.js, lib/notThrough.js): no computer label; "off since" is the bridge's last beat; a posting never taken
for 15 minutes while a live 2.x bridge with the company open does not take it (not its own bridge, none of the company's
postings being sent), or whose bridge has been silent 12 hours with no other, is stuck under Didn't go through with Send again.

## 302: a posting goes whenever a bridge has the linked company open, however many days later (branch next-fix-post-always-1229, 29-Dec-2026)

**302** (`server/tally-cloud/migration-302-post-always.sql`, md5 `f7eda056ecad196ba9bafa98c0dc0831`; **run on staging 29-Dec-2026 13:15 UTC**, without its begin/commit lines, as migration `302_post_always`; undo:
`rollback-302-post-always.sql`, staging's seven bodies before 302). After 301 (and 142, 185, 228, 248, 289, whose texts it changes).
The owner, 29-Dec-2026: "It should post whenever we try to post irrespective of days of opening of bridge..it should work smoothly".
Staging 29-Dec: job 904939ad (100 bank lines) sat 'waiting', 0 attempts: the one live bridge with the company open (same firm, same
server NWS144, the link's GUID open) sends Tally's folder as "Data:", so the link's data location was never proved there. Now
`tally_post_place` (248's rule) also says 'ok' when the bridge sends exactly "Data:" (never a blank, %VAR%, D:, \Data or no folder)
(or "Data:\\") AND it is a bridge of the same firm, on the computer the link's location was read on (a `tally_link_places` row with that location,
else `tally_links.computer`), with the link's company name open under the link's GUID and no other GUID under that name. A bridge
with a different real folder stays refused ('copy'/'unconfirmed'). `tally_post_pickable_ok`, `tally_post_serving_bridge` (routing,
301; a bridge that reads the link's very location first) and `tally_post_unrouted_ok` ask `tally_post_place(...) = 'ok'`, so
pick-up, routing and the queue for no computer agree. 228's 12-hour hold is lifted: `tally_post_take_for` (both) and
`tally_post_count_for` no longer skip a never-taken posting for its age (the clause becomes `true`, 228's words beside it say so;
nothing else of theirs changes); the Post page's "Waiting since … — post it now?" line (OldPostAsk) is gone. Known and accepted
(owner's decision; review findings 2, 3, 5): bridge 2.5.35+ also sends "Data:" for a folder it could not trust (tally.ini saved
after Tally started, VirtualStore, Program Files), so a same-GUID copy in such a login on the same computer would be taken for the
linked one; the computer is the Windows name the bridge reports; a posting is not re-read against Tally before it is sent (round 15),
so an entry keyed by hand while its posting waited goes in twice (staging had no such held posting when 302 was written). No row
changed; one transaction, lock_timeout 3 s, safe twice; md5 guards on all seven texts; SECURITY DEFINER search_path public, pg_temp;
grants service_role only, as before. Tested: `tests/run_migration302.py` (RED before 302).

## 306: the night's share_parity job takes 1 book a minute (branch mlfix-1230, 30-Dec-2026)

**306** (`server/tally-cloud/migration-306-parity-one-a-minute.sql`, md5 `1e526b4fb4bc1fa47f9f5b699daf07df`; **run on staging 30-Dec-2026 04:03 UTC**, without its begin/commit lines, as migration `306_parity_one_a_minute`; read back: the job's command md5 56107ce683ee3abbd0d0b2e89d9e47ef, schedule `* 20-23 * * *`). After 292. Staging 29-Dec: gst-run's share_parity still
answered 546 WORKER_RESOURCE_LIMIT 5 times (20:04-21:22 UTC), two of them the two books of one minute together, as 292 found for
27 books at once. The job `gst-share-parity` now calls `gst_share_books_parity(1)` instead of `(2)`; schedule and functions as 292
left them (that night's checks were all done by 23:14 UTC at 2 a minute; 320 runs found nothing left). md5 guard on the job's
command (292's or 306's own: safe twice); no table, function or grant changed. Undo: in the file's header. Tested:
`tests/run_migration306.py`.

## 307: ml_bank_filled, the lines auto-fill really filled (branch mlfix-1230, 30-Dec-2026)

**307** (`server/tally-cloud/migration-307-ml-bank-filled.sql`, md5 `15c09f88c178ac08d418c62c611788a3`; **run on staging 30-Dec-2026 04:03 UTC**, without its begin/commit lines, as migration `307_ml_bank_filled`; read back: prosrc md5 a18765ef67c1c521107dc70777f77d63, security definer, search_path public, pg_temp, execute ml_worker yes, anon / authenticated no). After 249. The job reads it only after install.sh is pasted again. One new function `ml_bank_filled(firm, client) ->
(waiting)`: the client's bank lines (records bank_rows, once per fp/id) with source 'model', state 'suggested', no person's
decision. The nightly job (train.py read_filled, run only once 307 is there) writes `model->'filled'` {filled_by_model,
filled_waiting, filled_kept, filled_changed} per client (kept / changed from the examples a press on a filled line sent:
features ml 'filled'); used_autofill / used_autofill_right stay as they were (>= 98% suggestions a person decided, filled or
not). SECURITY DEFINER search_path public, pg_temp; execute ml_worker and service_role only; md5 guard (another function of
the name stops it); add-only, safe twice. Tested: `tests/run_migration307.py`, `tests/run_ml_nightly.py`.

## 313: sub-users on for every firm (branch next-quick-subusers-on, 01-Jan-2027)

**313** (`server/security/subusers/migration-313-subusers-on.sql`; **written, not run**). After 123 and 286-290 (it refuses,
nothing changed, unless `member_clients`, `my_clients()`, `access_ask_dismiss(bigint)` and the narrowed `clients_read` are
there; all were on staging 01-Jan-2027). The owner approved sub-users for every firm: the console flag `subusers` goes
`default_on = true` (inserted if missing), new description. A firm rule false on the console's Flags page still turns one firm
off. The database walls (286-290) were already on for every firm; the flag only shows the app's screens. No function, grant or
table changed; one transaction, lock_timeout 3 s; safe twice. Undo: `update public.feature_flags set default_on = false,
updated_at = now() where key = 'subusers';`. Tested: `tests/run_migration313.py` (RED before 313). Applied on staging 01-Jan-2027.

## 311: voice typing, Mumbai first or Groq only (branch next-oss-tinyasr, 1-Jan-2027)

**311** (`server/console/migration-311-voice-mumbai.sql`, md5 `8930f642d138da1d4ddacf84eece5f02`; **not run anywhere yet**). After 121. Data only:
the registry row `voice` (ai_features) gets `model_settable` true, `models_allowed` {tinyasr-mumbai, whisper-groq} and the
words for the screen; `model` stays null (the function's own choice: FinCom's Mumbai server first, Groq's Whisper when it
fails). The console's existing model picker then offers "whisper-groq" (Groq only), which fincom-transcribe reads through
ai_allowed. No table, column or function added or changed (no SECURITY DEFINER function); ai_features' grants restated as
121 made them (service_role only). Guards: needs ai_features and the voice row; safe twice. Not needed for Mumbai-first to
work (that needs only the function secrets FINCOM_ASR_URL and FINCOM_ASR_KEY). Undo: in the file's header. Tested:
`tests/run_migration311.py`.

## 315: refund_charge refunds only a real charge (branch next-fix-charge-ref, 1-Jan-2027)

**315** (`server/console/migration-315-refund-only-real.sql`, md5 `94a0139cc06a980e541e6152c151ad63`; **written, not run**). After 119. `refund_charge`
posted a refund under a random idempotency key when it found no unreversed charge with that code and ref (staging firm
f06d2543: 53 unbacked ₹1 refunds, reverses_id null, from failed Vision calls). Now it posts nothing and answers
`{ok: true, amount: 0, refunded: false, reason: 'no_charge'}`; a real charge is refunded as before (linked by reverses_id,
once per charge). Same signature; SECURITY DEFINER search_path public, pg_temp; execute service_role only (as on staging
1-Jan-2027); md5 guard (refuses, nothing changed, unless the body is 119's `931f9b2b8d27a5a5ce6379dfa620c885` or 315's own
`a63ecf3114e8d83ac0b3541c657110a6`); one transaction, lock_timeout 5 s; safe twice. The existing unbacked refunds are not
touched. Deploy with the gateway change of the same branch (it gives each request its own charge ref, so charge_for's
per-period dedupe no longer makes repeat Vision/Claude calls free, and the refund finds this request's charge); With the old gateway
alone, 315 still stops refunds that have no charge behind them. Undo: run 119's refund_charge definition again. Tested: `tests/run_migration315.py` (RED_WITHOUT_315=1).
