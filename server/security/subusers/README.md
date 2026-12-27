# Sub-users, phase 1: the database

Design: the sub-users design (PLAN.md §1-3, 5, 6) (approved with D1-D7 as recommended). These files are **written, not run**. Nothing here has been applied to any database.

## Apply order (staging first)

| Step | File | What it does | Changes access? |
|---|---|---|---|
| 1 | `migration-286-subusers-foundation.sql` | `member_clients`, `access_asks`, the helpers (`is_firm_admin`, `my_clients`, `my_books`, `my_gstins`, `assert_*`), triggers (a client a sub-user makes is theirs; a firm keeps its last owner; access is audited), `member_clients_set` (service role), `access_ask`. **Backfill (D5):** every existing staff/readonly member gets every current client. | No |
| 2 | `migration-287-subusers-policies.sql` (generated) | 175 policies narrowed: 143 to the caller's clients, 5 call tables to the call's room, 14 firm money/computer tables to Admins, 13 storage. `fb_my_books()` and `call_room_visible()` narrowed (a client's video calls only for the client's people), client trash/restore made Admin-only | Only for non-owners, who were all backfilled in step 1 |
| 3 | `migration-288-subusers-rpc-guards.sql` (generated) | 182 RPCs wrapped: guard line first, body untouched (`<name>__inner`) | Admin-only RPCs now refuse staff (D6, D7) |
| 4 | `migration-289-subusers-tally-hold.sql` | A waiting posting whose maker lost the client (taken away, switched off, made Look only) is held for an Admin (`access_held_at`); so is a taken one that comes back to waiting later. `tally_post_access_send(job)` sends it on, an Admin's Post now (`tally_post_confirm_old`) too, and `tally_post_cancel` cancels it. `tally_post_count_for` does not count held postings (so the bridge's self-update is not held back) | Only when access is taken away |
| 4b | `migration-290-subusers-ask-answers.sql` | Access requests get answered: giving the client marks the person's open requests `given` (a trigger on `member_clients`), and `access_ask_dismiss(p_ask bigint)` lets an Admin of the firm dismiss one (`dismissed`), for every Admin. `access_ask`'s cap of 20 counts unanswered requests only, so it frees up again | No |
| 5 | `tests/catalogue-check.sql` | Read-only. Every row should say PASS | — |
| 6 | `tests/security-test.sql` | Seeds a made-up firm inside one transaction and always rolls back. It prints one PASS/FAIL/SKIP line for each table, RPC and extra check | — |

Run 1 and 2 at the same sitting. If staff were added between them, run 286 again first. It is safe to run twice, and a second run gives clients only to members who have no `member_clients` row at all.

Each file is one transaction with `lock_timeout` 10 s. If it hits a lock timeout, nothing changed: run it again. 289 briefly locks `tally_post_jobs` to add two nullable columns, so run it at a quiet moment.

**Guards:** 287 refuses to run if any of the policies it changes, or `fb_my_books()` / `call_room_visible()`, no longer has the text it was generated from (md5). 288 does the same if a wrapped function changed its arguments or result. 289 does the same for `tally_post_linked_open`, `tally_post_count_for` and `tally_post_confirm_old`. Either one stops with "Run gen_subusers.py --fetch again". Then regenerate:

```sh
python3 server/security/subusers/gen_subusers.py --fetch   # read-only SELECTs on staging; rewrites 287, 288, rollbacks, rpc-scope.json, tests
python3 server/security/subusers/gen_subusers.py           # same, from catalogue-snapshot.json (no network)
```

The generator fails (exit 1) on any policy or function it cannot classify. The current catalogue has none.

**Rollback**, in reverse: `rollback-290` → `rollback-289` → `rollback-288` → `rollback-287` → `rollback-286`.
- `rollback-289` refuses while any posting is held. Send or cancel those postings first, or set `fincom.subusers_rollback = 'send-held'`.
- `rollback-286` refuses while `member_clients` or `access_asks` has rows. Keep a copy first, then set `fincom.subusers_rollback = 'drop-with-rows'`.

## Coverage (staging catalogue read 27-Dec-2026)

- **Policies:** 251 read (231 public, 20 storage). 175 changed:

  | Rule | Policies |
  |---|---|
  | client_id | 82 |
  | book_id | 42 |
  | gstin | 5 |
  | parent row | 10 |
  | clients | 2 |
  | activity | 2 |
  | call room | 5 |
  | Admin-only | 14 |
  | storage | 13 |

  21 `fb_*` policies are narrowed through `fb_my_books()`, and `call_messages` / `call_pieces` through `call_room_visible()`. 53 stay unchanged, each with its reason in `policy-scope.json`.
- **Storage:** `client-docs`, `assistant-files`, `mis-reports` by the client folder; `tally-days` by the book folder; `call-recordings` / `call-files` by the room folder (a class by its batch, as before); `tally-uploads` (`<firm>/<tally job>.xml`) by that job's client, or the uploader; `doc-inbox` (no client in the path, unused on staging) Admins or the uploader. Uploads stay as they were.
- **RPCs:** 243 SECURITY DEFINER functions that `authenticated` may execute. 182 are wrapped:

  | Class | Functions |
  |---|---|
  | client | 53 |
  | book / books | 40 |
  | row / rows | 38 |
  | custom | 4 |
  | jsonrows | 1 |
  | Admin-only | 39 |
  | firm-wide read, filtered | 7 |

  61 are not wrapped: 18 self, 18 helpers, 19 platform, 2 drop-key, 4 trigger functions. Each one's class and reason is in `rpc-scope.json`.

## For the edge-function and app agents

- **Giving and taking clients:** `member_clients_set(p_firm, p_user, p_add text[], p_remove text[], p_by uuid)` is for the service role only. Taking a client marks the row with `taken_at`; no row is deleted. It refuses `p_by = p_user`.
- **Who sees what:** `can_see_client(id)` and `can_work_client(id)` answer for the caller. `assert_client` and `assert_work` give the same checks for `clientGate`.
- **Error codes:** all `42501`, with a hint the app can show.
  - `not_your_client`
  - `admin_only`
  - `look_only`
  - `last_admin` (a members update that would leave no active owner)
- **No-access page:** `access_ask(client)`. Admins read `access_asks` (open ones: `answered_at=is.null`). Give (`set_clients`) answers them; Dismiss is `rpc/access_ask_dismiss {p_ask}` (290).
- **Held postings:** `tally_post_jobs.access_held_at` / `access_held_why`. Show the Admin Send (`tally_post_access_send(job)`) and Cancel (`tally_post_cancel(id)`). Use the column, not `message` (the 6-hour "still waiting" words of `tally_post_requeue` can overwrite it). Post now on a held posting answers `{ok: false, state: 'held'}` for anyone but an Admin.
- **Service-role paths the policies cannot cover:** `fincom-call` (video-calls `handler.ts`) reads rooms with the service role; its `batchOk` says "no batch: every member", so the room list, join and recording/file signing must also check the room's client (`clientReadable` already reads `clients` with the person's token, which 287 narrows). `tally-ingest` `upload_done {job, path}` must check that the job is of a client the person has before it splits a Day Book.
- **Day-1 changes for existing staff:** billing, backups, drop keys, Tally computers and releases, Assistant caps and mail settings, and client trash/restore become Admin-only. Firm-level rows stay visible to everyone, because they have no client: the firm record (`records` kind `firm`), `daily_log` lines with no client, and unlinked Tally companies.

## Files

- `gen_subusers.py` is the generator. Every classification rule is in it. `catalogue-snapshot.json` is its input, read from staging with SELECTs only.
- `rpc-scope.json` and `policy-scope.json` give the class and reason for every function and policy.
- `tests/security-test.template.sql` is the source of `tests/security-test.sql`. Edit the template, not the output.

# Sub-users, phase 2: the edge functions (branch next-subusers-fn)

Written and unit-tested, **not deployed**. Deploy only after 286–289 are on the same database.

**The gate.** `clientGate(read, userId, clientId)` in `server/_shared/firmgate.ts`, beside `firmGate`. It answers `null` or
`{status: 403, reason: "not_your_client", error}`. An Admin (an active owner) passes for every client. A sub-user passes
only with a live `member_clients` row (`taken_at` empty). A switched-off person or a non-member is refused. Without a
person (the service role, the timer, a drop key, the bridge) or a client, it answers `null`. If the access cannot be read,
it answers 503 `access_unread`: the check fails closed. Before 286 there is no `member_clients` table, so the answer is
`null`, as before. `gstinGate` / `myGstins` do the same for GSTINs (`clients.gstin` of the person's clients, as `my_gstins()`).

| Function (deployed name) | Gate | Where |
|---|---|---|
| fincom-assistant | clientGate | `client_id`, before the client is read (the turn's tools run as the person: RLS and 288 already) |
| fincom-transcribe | clientGate | `?client=`, before its ledgers are read with the service role |
| gst-run | clientGate | `month` (person); `warm` / `share_*` (service, timer) untouched |
| gst-2b-match | clientGate + gstinGate | the client and the GSTIN (runs are kept by GSTIN); `queue` (service, timer) untouched |
| gst-taxpro | myGstins | lists narrowed, one GSTIN of another client refused, `einvoices` without a GSTIN narrowed; timer untouched |
| tds-challan-match | clientGate | `suggest` |
| mis-run | clientGate | `now`, `run` (the presser); the timer runs a schedule as its `created_by`, and skips and logs it if they lost the client |
| assistant-night | clientGate | `payroll_now` (person); the night run, reminders and sweeps (timer) untouched |
| assistant-send | DB (288) | `ask_send_prepare`'s guard; its 42501 `not_your_client` is passed back as `reason` |
| zoho-books | clientGate | link, sync_now, disconnect, hook_new, post: the client named, or the connection's; the timer untouched |
| fincom-call | clientGate | every room tied to a client (`room()`), and start/create/schedule/history (`clientReadable`) |
| tally-ingest | clientGate | a person's uploads (`body.client`, or `body.book`'s client: `clientof.ts`); the bridge (device key) untouched; held postings (D3) are 289's |
| admin | — | new `set_clients`; `invite_person` takes `client_ids`; `set_person` says the database's `last_admin` |

Not gated, on purpose: `records-upload` (it forwards with the person's own token; RLS decides), `signin`, `signup`,
`gateway`, `console-admin`, `support-mail`, `tax-watch`, `gst-api` (no client data, or FinCom-only). There is no
`bank-scrub` function in this repository.

**D4 (morning report).** Daily Check's results (`night_findings`, `night_runs`, `night_entries`, `daily_log`, `tally_alerts`)
are read by the app as the person, and 287 narrows each one to the person's clients. The night run itself stays
firm-wide, with no person. No function change is needed.

**Tests.** Each change has a Deno test beside it. Run `deno test --no-check -A <file>`. `subuser_rest_test.ts` is the §6.2
REST test against staging with real tokens. It reads `SUBUSER_*` from the environment and skips when any is missing.
