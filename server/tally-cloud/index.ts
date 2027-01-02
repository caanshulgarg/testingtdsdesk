// tally-ingest: where the bridge on a computer with Tally sends its copy of the books.
//
// Who may call: a computer with a key made in FinCom (Settings, Tally connection). The key comes in the header
// x-fincom-device; only its SHA-256 is kept (tally_devices). A key that is revoked, or unknown, gets nothing.
// What it may send: only for its own firm, and only for a Tally company linked to one of that firm's clients
// (tally_companies). A company not linked yet is recorded (so FinCom can offer it for linking) and its data refused.
//
// Requests (POST, JSON):
//   {kind:"hello", version, info}                    -> {firm, device}
//   (a revoked or unknown key gets 401 on every kind, beats included: a bridge moved to another firm, migration 115,
//    is heard by the old firm no more)
//   {kind:"companies", companies:[{name, gstin}]}    -> {links: {name: true|false}}; a company named exactly as one
//                                                       client's Tally name, with no GSTIN clash, is linked by itself;
//                                                       a company the firm disconnected (migration 269) is false
//   {kind:"claim_install", token, name, version}     -> (no key yet; migration 269) the download's one-time code for a
//                                                       computer key: {ok, key, url} | {ok:false, reason: used|expired|
//                                                       not_allowed}; at most 20 tries an hour from one address
//   {kind:"days", company, days:[{day, gz}]}         -> each day's day book (gzip, base64): kept in the bucket
//                                                       tally-days, read into entries and lines, totals made ready
//   {kind:"ledgers", company, from, openAsOn, ledgers:[[name, parent, open]], groups?:[[name, parent]]}
//                                                       (groups from bridge 1.14.7: each ledger's chain of groups up to
//                                                       the primary group is worked out from them and kept; migration-33:
//                                                       add-only, a ledger missing from the list marked deleted, never
//                                                       removed, with the list it was missing from; upload_ledgers the same)
//   {kind:"groups", company, ledgers:[[name, parent]], groups:[[name, parent]]} -> (bridge 1.14.9) every ledger's group
//                                                       and Tally's groups, without openings: openings and entries stay
//   {kind:"state", company, state}
//   {kind:"beat", tally, open, ports?, companies:[{name, open, at, phase, waiting, lastRead}], updating, dailyAt, lastRun,
//    paused, notAnsweringSince, nightlyAt, lastRead, events} -> {updateNow, posts, wake, opened, activityAt}
//                                                       (FinCom Bridge 2.1.3 reads Tally only after an event: opened =
//                                                       {company: when} clients opened in FinCom lately, the fallback
//                                                       for the wake-up channel; activityAt = when FinCom was last used
//                                                       for this computer's clients, for the nightly catch-up)
//    FinCom Bridge 2.1.5 (plan items 10-12, migration-35-bridge-control): the beat also carries its self-watch,
//    reqs:{day, last:{kind, ms, at}, longest:{kind, ms, at}, over20, n} and readStopped:{by: self|fincom, reason, at}|null
//    (kept in info.beat and its info.bridges entry), and the answer carries readStop:{by:"fincom", reason, at}|null
//    (Stop reading from FinCom, for this computer or all of the firm's), readResume:true once after a Resume, and
//    release (the owner's rule of 05-Oct-2026, migration 54): {newest:true, allowed:true, held:[versions], version?} (the
//    newest version goes to every computer by itself, except those the owner held or withdrew) or {version, allowed:true,
//    rollback:true} (the owner's "Roll back to <version>"). Without
//    migration-35 none of the three is said. Older bridges ignore them. Round 2 (migration-34): the beat also carries
//    allowlist:{measured, hash} (every Tally request on the bridge's allow-list timed, and which list); kept with the
//    beat and, for the pilot computer, as evidence on the release (approval waits for measured)
//   {kind:"support", note, zip}                      -> the Connector's log and details for FinCom support
//   FinCom Bridge 2.1.4 as rebuilt on 02-Oct-2026 (migration-32-sync-safety; without it these answer as before, no lease):
//   {kind:"lease_take", company, ttl}                -> {held:false, lease:{until}} | {held:true, holder:{bridge, computer, until}}:
//                                                       only one bridge reads or posts a company at a time (renewed by taking
//                                                       it again); {noLease:true} when the cloud keeps none
//   {kind:"lease_release", company}                  -> the lease given back by its holder
//   {kind:"ledger_list", company, ledgers:[[guid, masterId, alterId, name, group, storedOpening, gstin, pan, openingChanged, state?, deducteeType? (2.3.1)]],
//    renamed?:[[guid, from, to]], deleted?:[[guid, name]], groups?:[[name, parent]], last, round?, complete?, rowsRead?, seen?:[guid]}
//                                                    -> {added, renamed, deleted, deletesHeld, deletedIgnored, notes}: 2.1.4, the
//                                                       plain ledger list (applyLedgerList): rows added or brought up to date,
//                                                       renamed (old name kept), never removed. 2.1.5 (migration-34): each call
//                                                       is one batch of a read (round) carrying the GUIDs it read (seen); the
//                                                       batch is recorded with them (tally_ledger_round_batch), renames go
//                                                       through tally_ledger_rename (migration-36: the entries follow the
//                                                       name), the rows are upserted, THEN the GUIDs seen are stamped
//                                                       (tally_ledger_round_seen, migration-36), and on the last batch
//                                                       tally_ledgers_mark_gone(book, round) marks what the round did not see
//                                                       (complete round, every batch arrived, the bulk limit, the guard). The
//                                                       bridge's deleted list is ignored for marking (deletedIgnored). Without
//                                                       migration-34, or without a round id, nothing is marked. At most 60
//                                                       calls a minute from one computer (429). next-masters-progress: each
//                                                       batch is also the ledgers' progress (tally_ledger_progress_save: the
//                                                       GUIDs delivered so far of rowsRead, done on the last batch); a last
//                                                       batch with no rows, no GUIDs seen and no groups is an empty list
//                                                       (empty: true, the note EMPTY_LIST_NOTE, kept on the round): ledgers_at
//                                                       is not set
//   {kind:"ledger_changes", company, company_guid, ledgers:[the ledger_list row shape], why: counter | wanted, after?, upto?}
//                                                    -> {ok, ledgers, added, updated, kept}: FinCom Bridge 2.3.1 (masters,
//                                                       applyLedgerChanges): the ledgers created or altered since Tally's
//                                                       master counter last moved, or one an entry uses that FinCom did not
//                                                       have; name (new ledgers), group, GSTIN, PAN, state and opening kept
//                                                       current; nothing marked gone or moved (kept: said for 2.3.2). A GUID
//                                                       FinCom holds under another name: renamed as in Tally (migration 89,
//                                                       tally_ledger_rename_from_tally; changed by the owner's decision of
//                                                       15-Oct-2026: 2.3.2's "a ledger change renames nothing" no longer holds)
//   {kind:"read_guard", company, guid, alter, count} -> {state: ok | needs_baseline, why}: the company's Tally GUID, highest
//                                                       AlterID and the entries read, kept at each read (tally_sync_reads)
//   companies:[{name, gstin, guid}]                  -> the company's Tally GUID kept with its book (tally_sync_cursor)
//   {kind:"posts_take"}                              -> {job: {id, company, payload, ageSec} | null}: the next posting queued in
//                                                       FinCom for this computer (build 199); the beat says how many wait
//   {kind:"post_ok", id}                             -> {post: true} | {post: false, stop: notMain|gone|cancelled|stopped|
//                                                       settled|checking|notYours, error}: asked before each part of a posting is
//                                                       sent (bridge 2.5.15; read only)
//   {kind:"posts_update", id, status, done, message, results, checking} -> how a posting taken by this computer is going
//    FinCom Bridge 2.1.8 (round 15, migration 43: posting by Tally's reply): a result may also carry byReply, vchId, batchEnd,
//    batchN, needsReview, accepted, created, altered, exceptions, ignored, errors, lineError, lastVchId, company, sentAt,
//    secondsReq (stored); the update may carry reqs:[{n, seconds, created, altered, exceptions, ignored, lastVchId}] and
//    secondsTotal (stored in tally_post_jobs.timing). A byReply + ok result is taken: tally_post_id_accept_reply(job, id,
//    vchId | null, batchEnd, batchN) (tally_post_id_accept when 43 is missing); needsReview + accepted: tally_post_id_accept
//    (job, id, lastVchId), unconfirmed (the posting held, done + checking); needsReview without accepted: the id released
//    'needs review: ' + message. The beat's answer carries settings:{postOnly, postBatchBills, postBatchBank, at} (the
//    owner's per-computer posting settings, tally_device_post_settings; null fields without 43) and the beat may carry
//    postOnly, postBatchBills, postBatchBank, settingsAt (the values applied; kept in info.beat and the bridge's entry).
//    The code review of 2.1.8 (docs/reviews/bridge-2.1.8-code-review.md): item states posted / needs_review kept; lineError
//    an array (at most 5 texts of 200); an entry of a batch (batchN > 1) is stamped with vchId alone, never the request's
//    LASTVCHID; an alreadySent refusal (this computer sent it before) is an acceptance kept locked, never released nor
//    rewritten as being checked; a 'failed' update carrying an entry sent with no answer from Tally is stored done
//    FinCom Bridge 2.2.0 (migration 45, docs/recorder-bulk-posting.md 3): the job's last update may carry window {a0, a1,
//    vouchersCreated, mastersCreated, guid} (Tally's ALTVCHID before and after the job, the counts of Tally's replies, the
//    company GUID of the company check): kept per book by tally_post_window_save(firm, job, device, a0, a1, vch, mst, guid),
//    so the gap check counts FinCom's own postings. Each a whole number 0..10^15 (below) and a1 not below a0, else ignored
//    with a log line; saved only after the update's own checks (never for a cancelled, late or settled update); never fails
//    the update. With an acceptance, the job's short lines held before it are re-run (tally_recorder_short_held / _retry)
//   Phase 2, the Tally change recorder (migration 44; without it both answer 503 {notReady}):
//   {kind:"recorder_lines", company, lines:[{line_id, event, saved_at, pc, user, company_guid, object_guid, master_id,
//    alter_id, vch_type, vch_no, vch_date, xml?, ledgers?, save_ms, name?, from?, to?}]} -> {ok, results:[{line_id, state,
//                                                       why}], applied, held, duplicate, stale, failed}: the add-on's lines
//                                                       (at most 500 a call; the bridge marks a line sent only on this answer).
//                                                       next-outbox (migration 63): again ("" | "items" | "ledger", a
//                                                       bridge after 2.3.1) kept; a repeat of a line FinCom has (the same
//                                                       computer, line id and again) is answered state duplicate,
//                                                       already: true, was (the first row's state), never stored again;
//                                                       the answer counts them in already.
//                                                       event: created|altered|deleted|cancelled|imported|ledger_created|
//                                                       ledger_altered|ledger_renamed|ledger_deleted (another: failed here, not
//                                                       stored); next-masterhook (migration 66): master_created|master_altered|
//                                                       master_deleted {master_type (Pay Head, Stock Item or Godown; any other
//                                                       'failed'), name, parent, object_guid, master_id, alter_id} heads only,
//                                                       kept by tally_recorder_masters_save ('kept' / 'duplicate'); xml: the whole <VOUCHER ...>...</VOUCHER> when the add-on can
//                                                       give it, read with parse.js (parseDay) into the days path's vouchers
//                                                       and lines; vch_date yyyymmdd (or yyyy-mm-dd); ledgers [{name, guid}];
//                                                       name (ledger_*), from / to (ledger_renamed); save_ms the delay added
//                                                       to saving. tally_recorder_apply(firm, book, device, lines)
//    migration 45 (docs/recorder-bulk-posting.md 4): a SHORT line, FinCom's own entry (the add-on writes only company_guid,
//    object_guid, master_id, alter_id, fid (or narration carrying "TDSDesk:<id>"), event, saved_at; no xml): the posted XML
//    of its FinCom id is fetched for a created / imported line only (tally_post_xml_for(firm, book, fids): the live,
//    accepted posting of this firm for this book; a short 'altered' line is a person's change: no body, held there) and read
//    with parse.js, the line's GUID and AlterID overriding, into the line's vouchers / lines as a full body
//    (short: true). The database matches it to the posting (tally_post_ids.matched_*) and builds the entry once by GUID; a
//    FinCom id matching no posting is held there. Without 45 the fetch is skipped (the line is held for want of a body)
//    round 20 (migration 47): more than 50 FULL lines in one request (an entry body read from the xml; short lines do not
//    count) go on the pgmq queue tally_recorder as ONE message (tally_recorder_enqueue(firm, book, device, lines)) and are
//    answered at once {ok, queued: n, failed, msg, results: [{line_id, state: "queued" | "failed", why}]}; the database's
//    drain (tally_recorder_drain, pg_cron every 30 s) applies them in order, each line's state then in tally_recorder_lines
//    (Sync activity). 50 or fewer, or short lines only: applied directly as before. Without 47: applied directly
//   the beat's companies may carry altvchid, altmstid, recorderSeen, recorderLastAt (at: the check's time): each company with
//   altvchid is checked (tally_recorder_gap_check) and the answer carries recorder:{company: {gap, missing, needsBaseline?,
//   startRecorded?}}; recorderSeen kept per bridge in info.bridges[id].recorder = {company: {seen, lastAt}}
//   round 19: the beat's change numbers are read in BOTH shapes (beatChanges): FinCom Bridge 2.1.9 sends them top-level only,
//   startPoint {company: {altvchid, altmstid, at, guid}} and changeNumbers {company: {altvchid, altmstid, at, recorderSeen,
//   recorderLastAt}}; 2.1.10 also in companies[] {name, ..., guid, altvchid, altmstid, recorderSeen}. companies[] first, else the
//   top-level fields by name. A company with a GUID and an altvchid gets tally_start_point (once per cold start; the database
//   keeps it once) before the gap check. A zoneless time from the bridge is IST. A failed call is logged with the company and
//   the error (console.error); a function the database lacks is said once per cold start. The beat's answer carries
//   trialTools: true / false (tally_devices.trial_tools, migration 46: the owner's switch "Trial tools on this computer";
//   false without the column); and (round 20, migration 47) recorderSource: addon | alterid | both (tally_devices.
//   recorder_source, the owner's tally_device_recorder_source), left out without the column; and (FinCom Bridge 2.2.2)
//   heldLines: [{line_id, company, company_guid, event, master_id, vch_type, vch_no, vch_date}] this computer's lines held
//   without their entry (heldLinesFor; from 06-Oct-2026 this bridge's only), left out when none; and (06-Oct-2026) refetch:
//   the same fields, at most 20 of this bridge's own held lines whose body is missing or whose GUID is a placeholder
//   (refetchFor), asked of its own Tally again by a bridge built after 2.3.0 and sent as "<line id>:resolved"; left out when none
//   FinCom Bridge 2.3.1 (masters): a recorder line whose body names a ledger the book does not have is held "waiting for the
//   ledger '<name>' from Tally" (ledgerWait); the beat answers ledgersWanted: [{company, company_guid, name}] (at most 20, this
//   bridge's own held lines), and lists such a line in heldLines / refetch only once its ledgers are in (refetch with
//   ledgerAgain: true when its "<line id>:resolved" was the line held so); left out when none. 15-Oct-2026 (the owner's
//   decision, migration 89, autoLedgersFor): ledgersWanted also names, in the room left of the 20, the ledgers the book's live
//   entries use that FinCom's list lacks, for each company this bridge has open; more than 20, or the same names after 3
//   rounds by name: the company in the answer's ledgers instead (the existing full-list wake), at most once in 30 minutes;
//   nothing while reading is paused or stopped
//   {kind:"start_point", company, guid?, altvchid, altmstid, at} -> {set, startVoucher, startMaster, guid, at, state}: the
//                                                       bridge's starting point (reading is prospective), kept once per book
//                                                       and company GUID on tally_sync_cursor (tally_start_point)
//   {kind:"selfcheck", step:"compare", company, company_guid, after, altvchid, entries:[[guid, alter, masterId, yyyymmdd]]}
//                                                    -> {ok, n, missing:[{guid, why: absent | older | deleted, alter, have}], received}:
//                                                       next release, item e (the nightly self-check, migration 65): which of the
//                                                       entries Tally listed (changed since the last good check) FinCom's copy
//                                                       lacks, and the highest AlterID it holds (tally_selfcheck_compare; at most
//                                                       5000 a call, 413 above). Reads only
//   {kind:"selfcheck", step:"record", company, company_guid, night, ran_at, altvchid, altmstid, after, listed, missing, fetched,
//    still, deleted, mastersBehind, stopped, fetchOff, gapDays:[yyyymmdd], since, restored, restoredFrom, sliceFrom, sliceTo}
//                                                    -> {ok, id, result, words, copy}: the check
//                                                       kept in tally_selfchecks with FinCom's own copy check and its plain words
//                                                       (tally_selfcheck_record). Without migration 65 both answer 503 {notReady}
//                                                       and the bridge does not ask again that night; at most 30 calls a minute
//                                                       from one computer (429)
//   FinCom Bridge 2.5.1: the beat's answer carries booksFrom {company: yyyymmdd}, FinCom's first day of the book of each
//   company open in Tally ("" when FinCom has none yet, or the computer's company has another GUID than the book's; left
//   out when no open company is linked, or the beat carries no GUID for a book with a recorded one): the period of the three ledger requests (Tally's own BOOKSFROM only when FinCom
//   has none), so openingsAt is the book's from_date (booksFromFor)
//   FinCom Bridge 2.4.5 (ROUND 102, migration 98): older entries only for a period the person chose in FinCom (tally_period_pulls).
//   The beat's answer carries periodDays [{company, company_guid, day: yyyymmdd, fetch, types}] (at most 3 days in all, 30
//   outside the computer's office hours with periodNight true (ROUND 103: 20:00-08:00 IST and Sunday by default); the
//   year's days not counted first, then the part's days FinCom does not hold whole; none while the computer's reading is
//   paused or stopped); the bridge answers with
//   {kind:"period_heads", company, company_guid, day, via: day|split|bands, n, heads:[[guid, masterId, alterId, type]]}
//                                                    (bridge 2.5.19, B1: "bands" is the day's whole list read in MasterID bands
//                                                    end to end: taken as a whole day, as "day")
//                                                    -> {ok, n, held, done, want:[masterId]} (tally_period_heads), or
//   {kind:"period_heads", company, company_guid, day, upload: true, why, type, words} -> {ok}: the day to be uploaded by hand
//   {kind:"period_entries", company, company_guid, day, vouchers:[the voucher's XML as the entry request kept it], gone, full}
//                                                    -> {ok, stored, stale, held, n, done} (parsed as a Day Book's entries,
//                                                       each dated the day, through tally_period_entries); an entry whose
//                                                       lines do not total zero marks the day to be uploaded by hand
//   {kind:"fast_measure", company, company_guid, result | check: true} -> {ok}: next-fast-measure (migration 148): the
//                                                       fast-read measurement a person ran from the bridge's tray on the
//                                                       company open in Tally (fastmeasure.js keeps only its times, counts and
//                                                       field names); a linked company only, its GUID, its own computer;
//                                                       check: the same checks before the run, nothing kept
//   {kind:"stock", company, company_guid, from, to, at, status, opening?, closing?, readAt?, ms, holdMs, words?} -> {ok}:
//                                                       FinCom Bridge 2.5.2 (migration 134): Tally's answer to that click (the
//                                                       Stock-in-Hand group's opening and closing, a positive stock), or why not
//                                                       (slow: "Tally took too long; type the stock or try again later", busy,
//                                                       notopen, none, failed); kept per book and period (tally_stock_reads)
//   {kind:"ledger_progress", company, company_guid, round, read, of, done, at, why?, tallyOf?} -> {ok}: Connect Tally's step 5, "312 of
//                                                       1,240 ledgers" (tally_ledger_progress_save; the beat's ledgerProgress too).
//                                                       Bridge 2.5.37 (migration 255): a round's end keeps why and Tally's own count
//                                                       (tally_ledger_progress_note)
//   {kind:"make_main", bridge}                        -> this bridge (FinCom Bridge 2.x, its menu) is the main one: only it posts
//   every call of FinCom Bridge 2.x carries bridge:{id, computer, user, mode, runMode, version} (bridgeOf); the beat's
//   answer says makeMain (made the main one on FinCom's Tally page) or notMain (another bridge posts on this computer)
//   any of these with shadow:true (go-bridge: FinCom Bridge 2.0.0 in test mode, beside bridge 1.15.0): compared, never
//                                                       kept, never a posting (shadowCall)
// Or a person signed in to FinCom (Authorization: Bearer, two-step done, a member of the firm), for one of the firm's
// clients, giving the books from files exported from Tally:
//   {kind:"wake", what:"open", client}             -> (2.1.3) a client opened in FinCom: its Tally computer is woken on its
//                                                       own channel ("open", {company}) for one light update
//   {kind:"wake", what:"active"}                   -> (2.1.3) FinCom in use: the nightly catch-up waits 15 quiet minutes
//   {kind:"wake", what:"now", client}              -> (FinCom Bridge 2.5.31; the owner's "Ok" of 16-Dec-2026) Update now
//                                                       for the client's company: the computers tally_want_update wakes
//                                                       (the same rule: cosOf) get want_update_at and info.nowFor[company]
//                                                       in one write; their beat's answer says updateNow:{companies}
//                                                       (updatenow.js). {ok, asked, devices, companies}; a cloud before
//                                                       this answers 400 and FinCom asks tally_want_update instead
//   {kind:"wake", what:"ledgers", client}          -> (2.1.4) a bill's ledger chooser opened with a list older than the last
//                                                       posting: the Tally computer is woken ("ledgers", {company, at}) to
//                                                       read the ledger list; at most one a minute per company ({debounced})
//   {kind:"wake", what:"stock", client, from, to, again?} -> (FinCom Bridge 2.5.2, migration 134; the owner's decision of
//                                                       30-Oct-2026: the stock from Tally ONLY on a person's click of "Bring
//                                                       stock from Tally" / "Ask Tally again") {asked, at} when the client's
//                                                       Tally computer is woken ("stock", {company, from, to, at, again}; the
//                                                       beat's answer carries it too, 10 minutes); {cached, read} when an
//                                                       answer for the book and period is kept and again is not asked; {pending}
//                                                       while a click is on its way (30 s). At most one request per period
//   {kind:"month_days", book, month:"YYYYMM"}      -> (fast-firstopen, 25-Oct-2026) the month's day files as kept in
//                                                       tally-days, in one binary answer (monthpack.js), for the first
//                                                       opening of a client on a computer; a book of another firm: 404
//   {kind:"upload_days", client, company?, days:[{day, gz}]}
//   {kind:"upload_ledgers", client, company?, from, openAsOn, ledgers:[[name, parent, open]], groups?}
//   {kind:"upload_new", client, name, size, from, to} -> (round 20, migration 47) {job, path '<firm>/<job>.xml', bucket
//                                                       'tally-uploads', days}: a tally_jobs row kind upload (total: the
//                                                       period's days; the path, period, size and name on tally_jobs.upload)
//                                                       for the app's resumable (TUS) upload to Storage; 413 over 2 GB; a
//                                                       cloud without 47: 400 'unknown kind' (the app hands the file over the
//                                                       old way)
//   {kind:"upload_done", client, job, path}       -> the file is in Storage (its size checked): the job sealed and the
//                                                       split's first piece queued on tally_work {job, firm, book, upload:
//                                                       {path, size, from, range}}; the worker reads the file by byte ranges
//                                                       and queues the days pieces (uploadPiece); a second call: {already}
//   {kind:"reparse", client, month?}               -> the day books kept in the bucket read again into entries and
//                                                       lines (review of 01-Oct-2026: GSTIN, place of supply, HSN and
//                                                       rate were not kept before); one month a call, owners only;
//                                                       answers {done, next} until next is null
import { createClient } from "jsr:@supabase/supabase-js@2";
import { parseDay, amt, cleanName, d8, dropBankDetails } from "./parse.js";
import { booksItems, parts } from "./postbooks.js";     // migration 251
import { packMonth, monthEnd } from "./monthpack.js";
// 28-Oct-2026 (the owner: "anyone can upload XML or JSON"): a Day Book exported from TallyPrime as JSON, each object read as
// the XML element Tally writes for it (the one rule, shared with the app: server/_shared/tallyjson.js)
import { isJsonText, jsonScanner, elemXml } from "../_shared/tallyjson.js";
import { linkDevice, beatNewOpen, cleanCompany, latestEntryDay, linkPlace, coTrim } from "./linknow.js";   // next-tally-linknow: a company open in Tally is linked at a click
import { gateTrack, checkWindow, busyWhy, peerNear } from "./updategate.js";   // migration 139: the gated rollout of bridge updates
import { beatWrite, beatSaid, SEEN_EVERY_MS } from "./beatwrite.js";   // next-fix-load: a beat's row written only when it says something new, else once a minute
import { updateNowAnswer } from "./updatenow.js";   // bridge 2.5.31: Update now for the company pressed
import { periodPace, speedOf, speedBooks, olderNextMax, fastOn, fastDays } from "./periodpace.js";   // next-fast-entries: 30 days an answer by day to a bridge reading windows
import { stockPosPart } from "./stockpos.js";   // FinCom Bridge 2.5.36 (migration 254): the stock positions
import { parkedPart } from "../_shared/parkedlist.js";   // FinCom Bridge 2.5.39 (migration 259): Tally's parked entries
import { renameRefused } from "./renamerefusal.js";   // FINCOM-CLOUD-STAGING-7: a rename the guard refuses is an answer, not a fault (left out of Sentry)
import { storeFailReport } from "./recorderfail.js";   // migration 225: a recorder line the database could not store goes to Sentry (codes only)
import { cleanFastMeasure, fastMeasurePass } from "./fastmeasure.js";   // next-fast-measure (migration 148): the fast-read measurement
import { servingGate, beatOnly, lineFollows, followAskable, stateTaken } from "./readfollow.js";   // next-link-follow (migration 146): every bridge with the company open serves it
import { startDecision, earliestKnown, booksFromDay, memoAnswers, movedWords, istDay, uuidOfHex, dayOf } from "./bookstart.js";   // next-book-start: a book's start (bookStartFromState)
import { corsFor } from "../_shared/cors.ts";   // the one list of headers for every function (server/_shared/cors.ts)
import { cloudReporter } from "../_shared/sentry.ts";
// next-fix-devlookup (FINCOM-CLOUD-STAGING-8/B/C/9): the gateway's HTML error page as one short line, one more try for a read
import { dbReport, lookupTags, lookupPlan, lookupKey, warmUp, lookupRetryAfter } from "./dbgateway.js";
import { cleanTell, unstartedOf, autoDaysFor, autoKept, due, noUploadAsk, beforeStartWhy, pickupsToSay, headsVia, postedOf, gapItemTake, postedReadFor, laterTake } from "./tellday.js";   // the owner's decision of 24-Nov-2026: say why, and bring the days by itself (migrations 221, 222)
// 23-Oct-2026 (next-fix-tally-link): the one rule for linking a company to a client by itself (server/_shared/tallyname.js)
import { autoLinkFor, autoLinkOrder } from "../_shared/tallyname.js";
import { postSub } from "../_shared/postreasons.js";   // next-no-exceptions: why an entry did not go in, as a stable code
import { attributeBatch } from "../_shared/batchattr.js";   // next-zero-exceptions: a part's parked entries attributed only when Tally's count allows
import { handoverSplit, handoverProof, handoverJudge, companyAlt, altBehind, HANDOVER_MOVED, HANDOVER_REFUSED, HANDOVER_GONE,
  bridgeWatch, firstAway, verAtLeast, payloadNeeds, NEEDS_VERSIONS, needsWords, needsStuck, needsTakenWords, copyWords, unconfirmedWords, noFolderWords, NEEDS_BAD, placeVerdict, ownerOk, ownerNeedOf, missActive, withMiss, HANDOVER_ASK_OWNER, HANDOVER_PLACE,
  placeCheckRead, needLive, withoutOwnerWord, handoverSplitAny, unconfirmedParties, partyKey, copyVerdict, HANDOVER_COPY, HANDOVER_TAKEN,
  firstClear, bookProof, HANDOVER_NO_PROOF, HANDOVER_SILENT, pageAll } from "./handover.js";   // next-handover (the owner's "Yes" of 17-Dec-2026)
import { clientGate, firmGate, viaClient } from "../_shared/firmgate.ts";   // the console's switches: a paused firm, a switched-off company   // error reports to Sentry, staging only, scrubbed (docs/sentry.md)
import { uploadClient } from "./clientof.ts";   // sub-users (286): the client a person's request names

const URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const db = createClient(URL, SERVICE, { auth: { persistSession: false } });
// next-fix-lookup-timeout, round 2: this copy opens its connection to the REST endpoint as it starts, through the same
// client (and so the same fetch and connection pool) the computer-key lookup uses: one tiny read (no row), never awaited
// here, never thrown or logged, with the service key only (no bridge's key), not counted as a lookup. A fresh copy's
// first lookup waits for it (bounded: lookupKey, dbgateway.js)
const warm = warmUp(() => db.from("tally_devices").select("id").limit(0).abortSignal(AbortSignal.timeout(10000)));
// 2.4.0 (the owner's conditions of 08-Oct-2026, docs/sentry.md): the failures logged below also go to Sentry, on the
// staging database only (SUPABASE_URL; the secret FINCOM_SENTRY=off stops it): where in the code, the error's type and
// scrubbed words, its stack, the request's kind and the firm as a hash. Never the request, Tally's XML or any id
const sentry = cloudReporter({ release: "tally-ingest-2.4.0" });
sentry.listen();
// next-fix-devlookup: a gateway's HTML page (the database restarting) is reported as fixed short words with its status and
// code as tags (one issue, not a page per Ray ID), and at most once in 10 minutes from each place of this instance: an
// outage of the database is one report, not one for each of the bridges' calls in it
const gatewayReported = new Map<string, number>();
const fail = (where: string, e: unknown, kind?: unknown, firm?: unknown, tags?: Record<string, string>) => {
  const g = dbReport(e);
  if (!g) return sentry.report(where, e, { kind, firm, ...(tags ? { tags } : {}) });
  const t = Date.now();
  if ((gatewayReported.get(where) || 0) > t - 600000) return;
  gatewayReported.set(where, t);
  if (gatewayReported.size > 200) gatewayReported.clear();
  return sentry.report(where, g.err, { kind, firm, tags: { ...(tags || {}), ...g.tags } });
};
// next-fix-lookup-timeout: when this copy of the function started and how many computer-key lookups it has answered, for
// the report of a lookup that failed (a fresh copy's slow first call to the database told from a database that does not answer)
const ISOLATE_T0 = Date.now();
let lookupsServed = 0;
const MAX_BODY = 25 * 1024 * 1024;          // one request
const MAX_DAY = 60 * 1024 * 1024;           // one day's day book, unzipped
const MAX_UNZIP = 200 * 1024 * 1024;        // all the days of one request, unzipped

const ANON = Deno.env.get("SUPABASE_ANON_KEY")!;
// "*": the Tally bridge (no browser) and the app both call it, and every call carries a device key or a sign-in token
const cors = corsFor(null, { any: true, methods: "POST, OPTIONS" });
const reply = (code: number, body: unknown) => new Response(JSON.stringify(body), { status: code, headers: { ...cors, "Content-Type": "application/json" } });
// reliability audit C2 (11-Nov-2026): the database could not be read (an ERROR, not "no such row"): the caller is told
// FinCom is busy and to come again (503, Retry-After), never that its key is not valid: on 11-Nov-2026 a bridge was
// answered "key is not valid any more. Connect it again" 113 times while the database was down. The bridge takes any
// answer that is not 200 as "not sent, tried again" and keeps its key
const BUSY_WORDS = "FinCom is busy, trying again";
// post_ok (FinCom Bridge 2.5.15): the bridge waits 3 s for the answer, then posts what it holds (the owner's decision). So
// the whole answer, every read of the database included, is given within POST_OK_MS of the request's start; whatever was
// not had by then (the computer's key, its bridge, the posting, the re-send check) is answered post: false with these words,
// never allowed (the fifth review, B1). A refusal before any part was sent: posts_update puts the posting back at once
const POST_OK_MS = 1800;
// migration 203's words (tally_post_job_blocked): a posting whose client was linked to another Tally company since it was made
const POST_LINKED_ELSEWHERE = "The client was linked to another Tally company after this posting was made: check the entries and post again. Nothing more of it was sent to Tally.";
// the link's GUID gone since the posting was stamped (unlinked, or linked again without one): words that fit it
const POST_LINK_GONE = "The client's Tally link changed or was removed after this posting was made: check the entries and post again. Nothing more of it was sent to Tally.";
const POST_OK_UNSURE = "FinCom could not confirm in time that this posting may be sent now, so nothing more is sent now. If none of it was sent on this try, FinCom puts it back for this FinCom Bridge, which tries again shortly; otherwise FinCom judges what reached Tally from this bridge's report.";
// next-fix-post-resume (the owner's "yes to both", 23-Nov-2026): a posting stopped part-way because post_ok could not confirm
// in time is kept taken in these words (their start marks it), then put back for the same bridge by its beat once
// POST_RESUME_MS have passed since (resumePaused), in POST_RESUMED's words (not 203's "Put back for the same FinCom Bridge":
// that start waits 30 s more at the hand-out)
const POST_PAUSED_MARK = "Paused: FinCom's cloud was slow to answer";
const POST_PAUSED = POST_PAUSED_MARK + ", so FinCom Bridge stopped part-way. It carries on with the rest by itself in a few minutes; what it already sent to Tally is never sent again.";
const POST_RESUMED = "Carrying on: FinCom Bridge sends the rest of this posting now; what it already sent to Tally is never sent again.";
const POST_RESUME_MS = 3 * 60 * 1000;
// next-post-resume-2 (the review): five pauses in a row with nothing more sent between them: not put back again, said so
const POST_PAUSES_MAX = 5;
const POST_PAUSE_CAP = "Waiting: FinCom's cloud kept timing out; posting waits \u2014 tell FinCom support. FinCom Bridge stopped this posting part-way " + POST_PAUSES_MAX + " times in a row; what it already sent to Tally is never sent again.";
// paused, but it cannot carry on by itself: what it waits for, in plain words (never "in a few minutes")
const POST_PAUSE_RELEASED = "Waiting for you: FinCom's cloud was slow, so FinCom Bridge stopped this posting part-way, and an entry of it was released since, so it does not carry on by itself. Check it on the Post page; what it already sent to Tally is never sent again.";
// (the third review, item 4) Tally accepted an entry FinCom has not confirmed: the Post page offers "It is in Tally: mark
// posted (Tally id)" for a posting still taken ("Not in Tally - post again" is refused while it is being sent), so the words
// name only that; the Paused mark is kept, so once it is marked posted the posting carries on by itself (resumePaused)
const POST_PAUSE_ACCEPTED = (who: string) => POST_PAUSED_MARK + ", so FinCom Bridge stopped this posting part-way, and Tally accepted " + who + " without FinCom confirming it. Look in Tally's Day Book: if it is there, press \"It is in Tally: mark posted (Tally id)\" on the Post page, and the rest carries on by itself. If it is not there, tell FinCom support; nothing is sent again meanwhile.";
const POST_PAUSE_RESEND = "Waiting: FinCom's cloud was slow, so FinCom Bridge stopped this re-send part-way. It does not carry on by itself: FinCom checks the entries to send again first.";
// next-handover (re-review 2): a posting waiting in the queue for its own bridge, unchanged for HANDOVER_IDLE_MS (the time
// after which another computer of the firm may take it over), is never sent on by that bridge from what it holds: post_ok
// says stop in these words (their mark below), the bridge ends its job "stopped" and reports it (posts_update keeps the
// posting waiting for it), and takes it again with posts_take (which moves the posting's version on, so a take-over read
// before that is never written). Bridges 2.5.15 and later (2.5.18 and 2.5.21 among them) stop on any post: false and take
// a posting FinCom stopped again the same way once it is handed out (jobs.go newPostJob, "stopped")
const POST_OK_IDLE_MARK = "so this FinCom Bridge takes it from the queue again";
const POST_OK_IDLE = "This posting waited in FinCom's queue for 30 minutes or more, " + POST_OK_IDLE_MARK + " before it sends any more of it; nothing more is sent until then.";
const postOkUnsure = () => new Response(JSON.stringify({ ok: true, post: false, stop: "checking", error: POST_OK_UNSURE }), { status: 200, headers: { ...cors, "Content-Type": "application/json" } });
// a read of post_ok cut at what is left of its budget (left: ms); an abort or a throw is an error, as any other (never allowed)
async function postOkInTime(left: () => number, qb: any): Promise<any> {
  const ms = left() - 150;
  if (ms < 50) return { error: { message: "post_ok: out of time" } };
  try { return await qb.abortSignal(AbortSignal.timeout(ms)); } catch (e) { return { error: { message: String((e as Error)?.message || e) } }; }
}
const busyReply = (retryAfter = "30") => new Response(JSON.stringify({ ok: false, busy: true, retry: true, error: BUSY_WORDS }), { status: 503, headers: { ...cors, "Content-Type": "application/json", "Retry-After": retryAfter } });

async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(h)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
function b64bytes(s: string) { const bin = atob(s); const u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u; }
// unzipped a piece at a time, and stopped past a limit (a small file that unzips to gigabytes is refused)
async function gunzip(u: Uint8Array, max: number) {
  const r = new Blob([u as BlobPart]).stream().pipeThrough(new DecompressionStream("gzip")).getReader();
  const parts: Uint8Array[] = []; let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > max) { try { await r.cancel(); } catch { /* */ } throw new Error("A day's day book is larger than FinCom takes in one go."); }
    parts.push(value);
  }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return { text: new TextDecoder("utf-8").decode(all), size: n };
}
async function gzipBytes(u: Uint8Array) {
  const b = await new Response(new Blob([u as BlobPart]).stream().pipeThrough(new CompressionStream("gzip"))).arrayBuffer();
  return new Uint8Array(b);
}
// the body read a piece at a time, whatever the request says its length is
async function readBody(req: Request) {
  if (!req.body) return "";
  const r = req.body.getReader(); const parts: Uint8Array[] = []; let n = 0;
  for (;;) {
    const { done, value } = await r.read();
    if (done) break;
    n += value.length;
    if (n > MAX_BODY) { try { await r.cancel(); } catch { /* */ } throw new Error("too large"); }
    parts.push(value);
  }
  const all = new Uint8Array(n); let o = 0; for (const p of parts) { all.set(p, o); o += p.length; }
  return new TextDecoder("utf-8").decode(all);
}
// what a computer may say about its copy: known fields, of the right kind, nothing else
function cleanState(st: any) {
  const s = (v: unknown, n = 40) => typeof v === "string" ? v.slice(0, n) : "";
  const tr = st && typeof st.trouble === "object" && st.trouble ? { at: s(st.trouble.at), why: s(st.trouble.why, 300) } : null;
  return {
    phase: s(st?.phase, 12), from: s(st?.from, 8), to: s(st?.to, 8), doneTo: s(st?.doneTo, 8), seen: s(st?.seen, 30), bridge: s(st?.bridge, 20), computer: s(st?.computer, 60),
    skipped: (Array.isArray(st?.skipped) ? st.skipped : []).filter((d: unknown) => isDay(d)).slice(0, 400),
    queue: Math.max(0, Math.min(1e6, Math.floor(Number(st?.queue) || 0))), trouble: tr,
  };
}
const isDay = (d: unknown) => typeof d === "string" && /^(19|20)\d\d(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])$/.test(d);
const iso = (d: string) => d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8);
// migration 130: the day before an ISO day, and an ISO day as 31-Mar-2025
const dayBefore = (d: string) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10) - 1)).toISOString().slice(0, 10);
const dmyText = (d: string) => +d.slice(8, 10) + "-" + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][+d.slice(5, 7) - 1] + "-" + d.slice(0, 4);
const pan = (g: unknown) => String(g || "").toUpperCase().slice(2, 12);

// 02-Oct-2026: every bridge FinCom hears from on a computer key, kept in info.bridges by its id: FinCom Bridge 2.x sends
// bridge:{id "go-…", computer, user, mode test|main, runMode, version}; bridge 1.15.0 sends none and is kept as "v1", with
// the computer and Windows user of its hello. The Tally page lists them; the one in tally_devices.main_bridge (set from
// the Tally page or the bridge's menu, migration-22) is the only one given postings. Unset: the bridge not in test mode.
function bridgeOf(dev: any, body: any, shadow: boolean) {
  const s = (v: unknown, n = 80) => typeof v === "string" ? v.slice(0, n) : "";
  const b = body?.bridge && typeof body.bridge === "object" ? body.bridge : null;
  const id = b && /^go-[0-9a-f]{6,32}$/.test(String(b.id || "")) ? String(b.id) : "v1";
  const hello = (dev?.info && typeof dev.info === "object") ? dev.info : {};
  const port = (v: unknown) => { const n = Math.floor(Number(v)); return n > 0 && n <= 65535 ? n : null; };
  return { id, entry: { at: new Date().toISOString(), version: s(body?.version, 40) || s(b?.version, 40),
    computer: s(b?.computer, 60) || (id === "v1" ? s(hello.computer, 60) : ""), user: s(b?.user, 60) || s(body?.windowsUser, 60) || (id === "v1" ? s(hello.user, 60) : ""),
    // FinCom Bridge 2.3.0 (one bridge per Windows user on a shared server): its own local port, its Tally's port and data
    // folder (tally.ini's Data), for the Tally page's "<PC> · <Windows user>" line; null / "" when not said
    port: port(body?.bridgePort ?? b?.port), tallyPort: port(body?.tallyPort), dataFolder: s(body?.dataFolder, 260),
    mode: shadow ? "test" : "main", runMode: ["user", "service", "window"].includes(b?.runMode) ? b.runMode : "",
    tally: !!body?.tally, tallyState: ["open", "busy", "closed"].includes(body?.tallyState) ? body.tallyState : (body?.tally ? "open" : "closed"),
    open: (Array.isArray(body?.open) ? body.open : []).slice(0, 50).map((x: unknown) => coTrim(x)),
    // next-link-follow (migration 146): the companies THIS bridge's own beat says open, each with its Tally GUID
    // ([[name, guid]], at most 50): a bridge is a candidate to read a linked book only with the link's GUID here
    ...cosOf(body),
    // 2.1.5: its request timings, whether it stopped reading, and (round 2) its allow-list state
    reqs: cleanReqs(body?.reqs), readStopped: cleanReadStopped(body?.readStopped), allowlist: cleanAllowlist(body?.allowlist),
    ...tallyRetryOf(body),
    // 2.1.6 (round 11): the companies this bridge posts to (PostOnly); [] when any; absent on an older bridge
    ...(Array.isArray(body?.postOnly) ? { postOnly: cleanPostOnly(body.postOnly) } : {}),
    // 2.1.8 (round 15, migration 43): the posting settings this bridge applied (batch sizes, when), absent on an older bridge
    ...postSettingsApplied(body),
    // phase 2 (migration 44): per company, whether this PC holds the recorder's file and its last line ({company: {seen,
    // lastAt}}), for the app's banner "Tally changes are not being recorded on <PC>"; absent on a bridge that does not say
    ...recorderOf(body),
    // condition 4 (bridge 2.2.0): per company, the methods its 2-second rule switched off (the entry fetch, Tally's change
    // list, month slices), {bodies, B, C}; absent on an older bridge or when none is off
    ...recorderOffOf(body),
    // the owner's decision of 24-Nov-2026 (bridge 2.5.22; migration 221's tally_tell_of reads it): why this bridge reads
    // nothing of a company (skip, numbersWhy: codes only) and the add-on's silence (addonSilent), and the companies the cloud
    // hands no day of for want of a starting point (unstarted, with since); absent when there is nothing to say
    ...cleanTell(body, dev?.info?.bridges?.[id]?.tell, Date.now()),
    // next-fix-payroll-flow: what the bridge says it takes beyond the usual, from a fixed list ("payrollEmployees": a
    // payroll employee created in Tally); absent on a bridge that does not say
    ...capsOf(body),
    // bridge 2.5.27 (exactnames2527.go): names in Tally that carry a hidden character, for the page's warning
    ...hiddenNamesOf(body) } };
}
// [[company, kind, name as shown, name as in Tally]], at most 100, each text at most 200 characters, the kind from a
// fixed list; absent on a bridge that does not say
const HIDDEN_KINDS = ["employee", "payHead", "ledger", "costCategory", "voucherType", "costCentre", "group"];
function hiddenNamesOf(body: any): { hiddenNames?: string[][] } {
  if (!Array.isArray(body?.hiddenNames)) return {};
  const s = (v: unknown) => typeof v === "string" ? v.replace(/\u0000/g, "").slice(0, 200) : "";
  const out: string[][] = [];
  for (const r of body.hiddenNames.slice(0, 100) as any[]) {
    if (Array.isArray(r) && r.length === 4 && HIDDEN_KINDS.includes(r[1]) && s(r[0]) && s(r[2]) && s(r[3])) out.push([s(r[0]), r[1], s(r[2]), s(r[3])]);
  }
  return { hiddenNames: out };
}
const BRIDGE_CAPS = ["payrollEmployees"];
function capsOf(body: any): { caps?: string[] } {
  const c = Array.isArray(body?.caps) ? body.caps : Array.isArray(body?.bridge?.caps) ? body.bridge.caps : null;
  return c ? { caps: BRIDGE_CAPS.filter((k) => c.includes(k)) } : {};
}
function cosOf(body: any): { cos?: string[][] } {
  if (!Array.isArray(body?.companies)) return {};
  const out: string[][] = [];
  for (const c of body.companies.slice(0, 200) as any[]) {
    const n = coTrim(c?.name), g = typeof c?.guid === "string" ? c.guid.trim().toLowerCase().slice(0, 100) : "";
    // migration 203: two open companies of one name are two entries (each its GUID), never one
    if (c?.open === true && n && /^[0-9a-z-]{1,100}$/.test(g) && !out.some((x) => x[0] === String(n).slice(0, 200) && x[1] === g)) out.push([String(n).slice(0, 200), g]);
    if (out.length >= 50) break;
  }
  return { cos: out };
}
// condition 4: recorderBodyFetch / recorderSourceB / recorderSourceC of a 2.2.0 beat, each {company: {off, seconds, at, why}}
// (bridge-go/recorder_probes.go liveBeatOff): company names up to 200, at most 50, off true, seconds a number 0..3600 (to
// 0.1), at up to 30, why up to 300; anything else is not kept
function cleanOffs(x: any) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  const out: Record<string, { off: true; seconds: number; at: string; why: string }> = {};
  for (const [name, v] of Object.entries(x)) {
    if (Object.keys(out).length >= 50) break;
    const o: any = v;
    if (!name || name.length > 200 || !o || typeof o !== "object" || Array.isArray(o) || o.off !== true) continue;
    if (typeof o.seconds !== "number" || !Number.isFinite(o.seconds) || o.seconds < 0 || o.seconds > 3600) continue;
    out[name] = { off: true, seconds: Math.round(o.seconds * 10) / 10, at: typeof o.at === "string" ? o.at.slice(0, 30) : "", why: typeof o.why === "string" ? o.why.slice(0, 300) : "" };
  }
  return Object.keys(out).length ? out : null;
}
function recorderOffOf(body: any) {
  const all: Record<string, unknown> = {};
  for (const [k, f] of [["bodies", "recorderBodyFetch"], ["B", "recorderSourceB"], ["C", "recorderSourceC"]]) { const c = cleanOffs(body?.[f]); if (c) all[k] = c; }
  return Object.keys(all).length ? { recorderOff: all } : {};
}
// phase 2: the companies of a beat that say recorderSeen (a boolean): {company: {seen, lastAt}}, at most 50. Round 19: read
// from either shape of the beat (beatChanges: companies[] first, else the top-level changeNumbers of bridge 2.1.9)
function recorderOf(body: any) {
  const out: Record<string, { seen: boolean; lastAt: string }> = {};
  for (const c of beatChanges(body)) if (typeof c.recorderSeen === "boolean") out[c.name] = { seen: c.recorderSeen, lastAt: c.recorderLastAt };
  return Object.keys(out).length ? { recorder: out } : {};
}
// phase 2: Tally's highest change numbers per company as the beat says them (FinComCompany's ALTVCHID / ALTMSTID). 0 or
// less is unknown (the bridge sends 0 for a value it could not read), never a number: 0 would read as a rewind or set a
// starting point of 0 (review M2); 10^15 or more is past Tally's range
const altOf = (v: unknown) => v === null || v === undefined || v === "" || typeof v === "boolean" || !Number.isFinite(Number(v)) || Number(v) <= 0 || Number(v) >= 1e15 ? null : Math.floor(Number(v));
// round 19: the bridge's times carry no zone (FinCom Bridge writes Windows' local time, IST, "2006-01-02T15:04:05"): only that
// exact form is read as +05:30, never as the cloud's UTC; an ISO time with its zone (Z or +hh:mm) as it says; any other form
// is not read: now (review 46 L3). A time more than 5 minutes ahead of the server's now (a PC clock ahead) is taken as now,
// so a last match is never stamped in the future (review 46 M2)
function atOf(v: unknown) {
  const t = typeof v === "string" ? v.trim().slice(0, 40) : "";
  const ms = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(t) ? Date.parse(t + "+05:30")
    : /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,9})?(Z|[+-]\d\d:\d\d)$/i.test(t) ? Date.parse(t) : NaN;
  return isNaN(ms) || ms > Date.now() + 300000 ? new Date().toISOString() : new Date(ms).toISOString();
}
// round 19: a beat's change numbers per company, in both shapes. FinCom Bridge 2.1.9 sends them top-level only
// (bridge-go/cloud.go beatBody): startPoint {company: {altvchid, altmstid, at, guid, otherGuids?}} and changeNumbers {company:
// {altvchid, altmstid, at, recorderSeen, recorderLastAt}}, its companies[] without them (only the kept companies there). 2.1.10
// also puts {guid, altvchid, altmstid, recorderSeen} in companies[] for every open company. companies[] is read first, else the
// top-level fields by the company's name; the GUID from companies[], else startPoint's, else changeNumbers'. start: the
// bridge's own starting point (startPoint) when it is of that GUID. at: the check's time, changeNumbers' only (2.1.10's
// companies[].at is the company's last update, never the check's: review 46 L2; none: now). At most 50 companies; names cut to 200
type BeatChange = { name: string; altvchid: number | null; altmstid: number | null; at: string; guid: string; recorderSeen?: boolean; recorderLastAt: string; start: { altvchid: number; altmstid: number | null } | null };
// bridge 2.4.0: the beat's recorderState {company: {stuck, stuckSince, stuckDay, ...}} -> the companies with lines FinCom
// could not store (stuck > 0): [{company, n, since (the PC's local time, yyyy-mm-ddThh:mm:ss), day (yyyy-mm-dd)}], 50 at most
function stuckOf(st: any): { company: string; n: number; since: string; day: string }[] {
  const out: { company: string; n: number; since: string; day: string }[] = [];
  for (const [company, v] of Object.entries(st || {}).slice(0, 200)) {
    const x: any = v, n = Math.max(0, Math.min(1e6, Math.floor(Number(x?.stuck) || 0)));
    if (!n) continue;
    const since = typeof x?.stuckSince === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?$/.test(x.stuckSince) ? x.stuckSince : "";
    const day = typeof x?.stuckDay === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x.stuckDay) ? x.stuckDay : "";
    out.push({ company: String(company).slice(0, 200), n, since, day });
  }
  return out.slice(0, 50);
}
function beatChanges(body: any): BeatChange[] {
  const o = (x: any) => x && typeof x === "object" && !Array.isArray(x) ? x : null;
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const cn = o(body?.changeNumbers) || {}, sp = o(body?.startPoint) || {};
  const list = new Map<string, any>();
  for (const c of (Array.isArray(body?.companies) ? body.companies : []).slice(0, 200) as any[]) {
    const name = s(c?.name, 200);
    if (name && !list.has(name)) list.set(name, o(c) || {});
  }
  const names = [...new Set([...list.keys(), ...Object.keys(cn).slice(0, 50), ...Object.keys(sp).slice(0, 50)].map((n) => n.slice(0, 200)).filter(Boolean))];
  const out: BeatChange[] = [];
  for (const name of names) {
    if (out.length >= 50) break;
    const c = list.get(name) || {}, n = o(cn[name]) || {}, p = o(sp[name]);
    const fromList = altOf(c.altvchid) !== null, cur = fromList ? c : n;
    const guid = s(c.guid, 100).trim() || s(p?.guid, 100).trim() || s(n.guid, 100).trim();
    const seenFrom = typeof c.recorderSeen === "boolean" ? c : typeof n.recorderSeen === "boolean" ? n : null;
    const pAlt = p ? altOf(p.altvchid) : null, pGuid = p ? s(p.guid, 100).trim() : "";
    const altvchid = altOf(cur.altvchid);
    if (altvchid === null && pAlt === null && !seenFrom) continue;
    out.push({ name, altvchid, altmstid: altvchid === null ? null : altOf(cur.altmstid), at: s(n.at, 40), guid,
      ...(seenFrom ? { recorderSeen: seenFrom.recorderSeen as boolean } : {}), recorderLastAt: seenFrom ? s(seenFrom.recorderLastAt, 40) : "",
      start: pAlt !== null && (!guid || !pGuid || pGuid === guid) ? { altvchid: pAlt, altmstid: altOf(p.altmstid) } : null });
  }
  return out;
}
// round 19: a failed RPC of the beat is said with words (the company and the error), never swallowed; a function the
// database does not have (a cloud without migration 44) is said once per cold start, not every beat
const missingSaid = new Set<string>();
const missingFn = (m: string) => /could not find the function|function .* does not exist|schema cache|no such function/i.test(m);
function beatFail(fn: string, company: string, e: unknown) {
  const m = String((e as any)?.message ?? e ?? "").slice(0, 300);
  if (missingFn(m)) {
    if (missingSaid.has(fn)) return;
    missingSaid.add(fn);
    fail(fn, m); console.error(`tally-ingest beat: ${fn} is not in the database (migration 44 not run?), first for ${company}: ${m}. Said once until tally-ingest restarts`);
    return;
  }
  fail(fn, m); console.error(`tally-ingest beat: ${fn} failed for ${company}: ${m}`);
}
// round 19: the starting points asked in this run (book and company GUID): tally_start_point keeps it once in the database
// anyway, so it is called once per company per 5 minutes, not every beat (it takes the cursor's lock and writes). Review 46 H1
// (migration 46): its answer says whether the GUID is another company than the book's (otherCompany: needs_baseline, the
// point kept); bookGuid keeps the book's company GUID it answered. A company of another GUID gets no gap check (its numbers
// are not this book's), said once in the log. Asked again after 5 minutes so that the owner's baseline clear (the next call
// records afresh, migration 46) is seen
const startDone = new Map<string, { other: boolean; t: number }>();
const bookGuid = new Map<string, string>();
const otherSaid = new Set<string>();
// review 46 M1: the book of a company, per firm and company, for 5 minutes (not linked: 1 minute). tally_book_for writes
// tally_books (in the Realtime publication) at every call; a client unlinked or relinked is seen by the beat within that time
const bookMemo = new Map<string, { book: string | null; t: number }>();
// reliability audit C4 (11-Nov-2026): lookups of one beat now run side by side; two of them asking the same company's
// book while the first call is still out share that call (bookAsk), so a company is asked once, as when they ran in turn
const bookAsk = new Map<string, Promise<string | null>>();
// next-fix-load: a data call (days, masters, ...) takes the book from here too, kept at most 30 s (UPLOAD_MEMO_MS): a
// first read sends many a minute for one company, and each tally_book_for call was a round trip of its own
const UPLOAD_MEMO_MS = 30000;
async function bookForBeat(firm: string, name: string, maxMs = 300000) {
  const k = firm + "|" + name, m = bookMemo.get(k);
  if (m && Date.now() - m.t < Math.min(maxMs, m.book ? 300000 : 60000)) return m.book;
  let p = bookAsk.get(k);
  if (!p) {
    p = (async () => {
      const book = await bookFor(firm, name);
      if (bookMemo.size > 5000) bookMemo.clear();
      bookMemo.set(k, { book, t: Date.now() });
      return book;
    })().finally(() => { bookAsk.delete(k); });
    bookAsk.set(k, p);
  }
  return await p;
}
// next-link-follow (migration 146; the owner, 08-Nov-2026: "it should connect to both Tally rather than switching"): for
// every linked company this beat says open (at most 200, in one call: tally_read_serving_many), the bridges of the SAME
// firm serving it now (the company open in each one's OWN record under the link's GUID, the link's data location, reading
// not stopped, not test mode, "go-" only). Each book asked at most every 20 s. {company name: {book, serving}}; empty on a
// cloud without 146 (asked again after 10 minutes) or on any error: the beat answers as before
let servingMissing = 0;
let guidFillMissing = 0;     // migration 155 found missing (asked again 10 minutes later)
const servingMemo = new Map<string, { serving: any[]; t: number }>();
async function servingFor(firm: string, b: any): Promise<Map<string, { book: string; serving: any[] }>> {
  const out = new Map<string, { book: string; serving: any[] }>();
  if (Date.now() - servingMissing < 600000) return out;
  try {
    const names: string[] = [];
    for (const c of (Array.isArray(b?.companies) ? b.companies : []).slice(0, 200) as any[]) {
      const n = typeof c?.name === "string" ? c.name.trim().slice(0, 200) : "";
      if (n && c?.open === true && !names.includes(n)) names.push(n);
    }
    const bookOf = new Map<string, string>();
    for (let i = 0; i < names.length; i += 20) {
      const part = names.slice(i, i + 20);
      const got = await Promise.all(part.map(async (n) => { try { return await bookForBeat(firm, n); } catch { return null; } }));
      part.forEach((n, k) => { if (got[k]) bookOf.set(n, String(got[k])); });
    }
    const ask = [...new Set(bookOf.values())].filter((bk) => { const m = servingMemo.get(bk); return !m || Date.now() - m.t >= 20000; });
    if (ask.length) {
      const { data, error } = await db.rpc("tally_read_serving_many", { p_firm: firm, p_books: ask });
      if (error) {
        if (missingFn(String(error.message || "")) || error.code === "PGRST202") { if (!servingMissing) console.log("tally-ingest beat: shared reading: migration 146 is not applied"); servingMissing = Date.now(); return new Map(); }
        fail("read_serving", error); console.log("tally-ingest beat: the bridges serving the books not worked out:", String(error.message || "").slice(0, 200));
      } else {
        if (servingMemo.size > 5000) servingMemo.clear();
        for (const bk of ask) servingMemo.set(bk, { serving: Array.isArray((data as any)?.[bk]) ? (data as any)[bk] : [], t: Date.now() });
      }
    }
    for (const [n, bk] of bookOf) { const m = servingMemo.get(bk); if (m && Date.now() - m.t < 60000) out.set(n, { book: bk, serving: m.serving }); }
  } catch (e) { fail("read_serving", e); console.log("tally-ingest beat: shared reading:", String((e as Error)?.message || e).slice(0, 200)); }
  return out;
}
// migration 146: claim units of work of one book for this bridge (tally_work_claim); the units granted. A cloud without
// 146, or any error: null (the caller keeps its own rule)
async function workClaim(firm: string, book: string, kind: string, units: string[], dev: any, bridge: string, ttl: number): Promise<Set<string> | null> {
  if (!units.length) return new Set();
  const { data, error } = await db.rpc("tally_work_claim", { p_firm: firm, p_book: book, p_kind: kind, p_units: units, p_device: dev.id, p_bridge: bridge, p_ttl: ttl });
  if (error) { if (!missingFn(String(error.message || ""))) fail("work_claim", error); return null; }
  return new Set(((Array.isArray(data) ? data : []) as unknown[]).map((x) => String(x)));
}
// migration 146: "read older entries" for this key: its own switch, or the CURRENT switch of a key of the firm on the
// same computer that has it on (tally_fetch_on), a minute at most; a cloud without 146: its own switch only
const fetchOnMemo = new Map<string, { on: boolean; t: number }>();
async function fetchOnFor(dev: any): Promise<boolean> {
  if ((dev as any).period_fetch === true) return true;
  if (Date.now() - servingMissing < 600000) return false;
  const m = fetchOnMemo.get(dev.id);
  if (m && Date.now() - m.t < 60000) return m.on;
  const { data, error } = await db.rpc("tally_fetch_on", { p_device: dev.id });
  const on = !error && data === true;
  if (fetchOnMemo.size > 5000) fetchOnMemo.clear();
  fetchOnMemo.set(dev.id, { on, t: Date.now() });
  return on;
}
// each company of the beat (either shape) with a GUID and an ALTVCHID: tally_start_point(firm, book, GUID, the bridge's starting
// numbers, else the numbers now) once per 5 minutes (migration 44, 46: kept once per book; another GUID never moves it and is
// answered {needsBaseline, otherCompany} without a gap check), then tally_recorder_gap_check(book,
// device, altvchid, at) (migration 44, 45): compared with what every PC's recorder lines (and the day books read) reached; the
// answer per company {gap, missing (UP TO: an upper bound on the changes not received), needsBaseline, startRecorded}. A company
// without a GUID gets the gap check alone (it records a starting point without the GUID). Never fails the beat
// FinCom Bridge 2.2.2: the lines this computer sent that the cloud holds without their entry (state 'held', received in the
// last 7 days, created / altered / imported, its company still linked to the same book, the entry's month not locked),
// oldest first, at most 200: the bridge asks Tally for each again by its MasterID (else its number) and sends it as
// <line_id>:resolved with Tally's own GUID and body; it uses nothing else of these rows as the entry's. Without the table
// (or on any error) the field is left out: the beat never fails for it
// 06-Oct-2026: only the lines of THIS bridge (the same computer key and the same bridge id, the column bridge): on a shared
// server every Windows user's bridge has its own lines (the owner's rule: no line from another user's session)
// Bridge 2.3.1 (2.2.2 review L-F): a line whose "<line id>:resolved" already reached FinCom is left out, as refetch does
// (a 2.2.1 bridge resolved it and kept no mark, so a later bridge asked Tally again and sent a duplicate ":resolved"); the
// same exception as refetch (2.3.1 H1: the only ":resolved" row held for want of a complete body) keeps it listed
async function heldLinesFor(dev: any, firm: string, bridge: string, version = "", follow?: Map<string, Set<string>>, light?: Light | null) {
  const out = await heldOwnLines(dev, firm, bridge, 200, () => true, "held lines", true, fastBridge(version), follow, light);
  return out.length ? out : null;
}
// 06-Oct-2026 (the owner, NWS144 lines 4, 17 and 18: "the bridge must ask again for held lines of its own user and settle
// them"): refetch, at most 20 of this bridge's own held lines (the same computer key AND the same bridge id) whose entry's
// body is missing (body null, {} or without vouchers) or whose GUID is none or a placeholder ("<company GUID>-00000000"),
// with no "<line id>:resolved" line in FinCom's record yet (2.3.1, review H1: or only one, itself held without a complete body:
// listed once more, see heldOwnLines); the same fields and rules as heldLines (7 days, created /
// altered / imported, the company still linked to the same book, the month not locked, oldest first). A bridge
// built after 2.3.0 asks its own Tally for each again with the allow-listed reads (by MasterID, else by type and number), spaced and
// within its 2-second stop, never during a posting, and sends "<line id>:resolved" with Tally's GUID, AlterID and body,
// which the database applies once and marks the held line 'replaced' (migrations 50-52). An older bridge ignores the
// field. Left out when none or on any error: the beat never fails for it
const REFETCH_MAX = 20;
async function refetchFor(dev: any, firm: string, bridge: string, version = "", follow?: Map<string, Set<string>>, light?: Light | null) {
  const out = await heldOwnLines(dev, firm, bridge, REFETCH_MAX, (r) => {
    const g = String(r?.object_guid ?? "").trim(), b = r?.body;
    const noBody = !b || typeof b !== "object" || !Array.isArray(b.vouchers) || !b.vouchers.length;
    return noBody || !g || /-0{8}$/.test(g);
  }, "refetch", true, fastBridge(version), follow, light);
  return out.length ? out : null;
}
// bridge 2.3.1, part B (masters): ledgersWanted, the ledgers this bridge's own held lines wait for (held with the words
// "waiting for the ledger ..." by ledgerWait, the line itself or its "<line id>:resolved"; the same computer key AND bridge
// id, the last 7 days, the company still linked to the same book) that the book's ledger list still has no row of: at most
// 20 [{company, company_guid, name}], oldest line first. The bridge asks its own Tally for each by its name (one request a
// ledger, FinComLedgerByName) and sends what Tally has as kind ledger_changes; the line is then listed for refetch. Left out
// when none or on any error: the beat never fails for it
const LEDGERS_WANTED_MAX = 20;
async function ledgersWantedFor(dev: any, firm: string, bridge: string, light?: Light | null) {
  try {
    if (!bridge) return null;
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    // next-db-load-2: from the beat's one light read (migration 216); nothing waits for a ledger: nothing to work out
    if (light && !light.waiting) return null;
    const { data, error } = light ? { data: lightPick(light.own, { since }).slice(0, 400), error: null } : await db.from("tally_recorder_lines").select("line_id, company, company_guid, book_id, received_at, bridge, device_id, held_why, payload")
      .eq("firm_id", firm).eq("device_id", dev.id).eq("bridge", bridge).in("state", ["held", "fetching"]).gt("received_at", since).order("received_at", { ascending: true }).limit(400);
    if (error || !Array.isArray(data)) return null;
    const rows = (data as any[]).filter((r) => r && String(r.device_id ?? "") === String(dev.id) && String(r.bridge ?? "") === bridge && Date.parse(String(r.received_at)) > Date.now() - 7 * 86400000 && waitsFor(r).length)
      .sort((a, b) => Date.parse(String(a.received_at)) - Date.parse(String(b.received_at)));
    if (!rows.length) return null;
    const s = (v: unknown, n: number) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "";
    const linked = new Map<string, string | null>(), still = new Map<string, LedgerWaitState | null>(), seen = new Map<string, Record<string, string>>();
    const out: Record<string, string>[] = [];
    for (const r of rows) {
      const company = s(r.company, 200), book = String(r.book_id || "");
      if (!company || !book) continue;
      if (!linked.has(company)) { try { linked.set(company, await bookForBeat(firm, company)); } catch { linked.set(company, null); } }
      if (linked.get(company) !== book) continue;
      if (!still.has(book)) still.set(book, await ledgerWaitState(book, rows.filter((x) => String(x.book_id || "") === book).flatMap(waitsFor)));
      const m = still.get(book);
      if (!m) continue;
      const holdAt = Date.parse(String(r.received_at));
      for (const name of waitsFor(r)) {
        const k = book + "|" + name;
        if (!stillMissing(m, name, holdAt)) continue;
        // re-review M-A: heldAt, the latest hold waiting for it: the bridge asks again unless it asked after that
        const had = seen.get(k);
        if (had) { if (Date.parse(had.heldAt) < holdAt) had.heldAt = new Date(holdAt).toISOString(); continue; }
        const e = { company, company_guid: s(r.company_guid, 100), name, heldAt: new Date(holdAt).toISOString() };
        seen.set(k, e);
        out.push(e);
        if (out.length >= LEDGERS_WANTED_MAX) return out;
      }
    }
    return out.length ? out : null;
  } catch (e) {
    fail("ledgers_wanted", e); console.log("tally-ingest beat: ledgers wanted not read:", String((e as Error)?.message || e).slice(0, 200));
    return null;
  }
}
// The owner's decision of 15-Oct-2026 (migration 89; FinCom Bridge 2.4.4 unchanged, nothing new asked of Tally): the ledgers
// the book's live entries use that FinCom's ledger list does not hold (the "unknown ledger" lines) are fetched by themselves.
// For each company this bridge has open in its Tally (the beat's companies[], open), its book's plan
// (tally_ledger_fetch_plan: the names, matched as the app's Rec.unkGroups matches them - the same name, else without capitals
// and spaces when one ledger has it so, else a name of tally_ledger_aliases) adds names to ledgersWanted ({company,
// company_guid: the beat's GUID of the company, else the book's; name}) in the room the held lines' names leave of the 20;
// the bridge asks Tally for each by name (FinComLedgerByName, at most once in 10 minutes a name, idle only). More than 20
// missing, or the same names after 3 rounds by name: the existing "ledgers" wake instead (the full ledger list; the beat's
// ledgers {company: time}), at most once in 30 minutes a company (the database keeps the state, tally_ledger_fetch). Never
// while the computer's reading is paused in the tray, stopped by the bridge (readStopped) or stopped from FinCom (readStop):
// then the plan is not asked at all. Left out on any error, and without migration 89 (said once): the beat never fails for it
const LEDGER_FETCH_COMPANIES = 20;
let ledgerFetchMissing = 0;     // when migration 89 was found missing (asked again 10 minutes later)
async function autoLedgersFor(firm: string, body: any, have: Record<string, string>[] | null, stopped: boolean) {
  const out = { names: [] as Record<string, string>[], full: [] as string[] };
  if (stopped || Date.now() - ledgerFetchMissing < 600000) return out;
  try {
    const s = (v: unknown, n: number) => typeof v === "string" ? v.trim().slice(0, n) : "";
    const open = new Map<string, string>();
    for (const c of (Array.isArray(body?.companies) ? body.companies : []).slice(0, 200) as any[]) {
      const name = s(c?.name, 200);
      if (name && c?.open === true && !open.has(name)) open.set(name, s(c?.guid, 100));
    }
    const taken = new Set((have || []).map((x) => String(x.company) + "|" + String(x.name)));
    let room = LEDGERS_WANTED_MAX - (have || []).length;
    const books = new Set<string>();
    for (const [company, beatGuid] of [...open].slice(0, LEDGER_FETCH_COMPANIES)) {
      let book: string | null = null;
      try { book = await bookForBeat(firm, company); } catch { book = null; }
      if (!book || books.has(book)) continue;
      books.add(book);
      let guid = beatGuid;
      if (!guid) {
        const { data } = await db.from("tally_sync_cursor").select("company_guid").eq("book_id", book).limit(1);
        guid = s((data as any[] | null)?.[0]?.company_guid, 100);
      }
      if (!guid) continue;     // the bridge asks only for the company it holds under that GUID
      const { data, error } = await db.rpc("tally_ledger_fetch_plan", { p_book: book, p_company: company, p_paused: false, p_room: Math.max(0, room) });
      if (error) {
        const m = String(error.message || "");
        if (missingFn(m)) { if (!ledgerFetchMissing) console.log("tally-ingest beat: the ledgers' automatic fetch is off: migration 89 is not applied"); ledgerFetchMissing = Date.now(); return out; }
        fail("ledger_fetch", error); console.log("tally-ingest beat: the ledgers to fetch not worked out:", company, m.slice(0, 200));
        continue;
      }
      if ((data as any)?.full === true) out.full.push(company);
      for (const n of Array.isArray((data as any)?.names) ? (data as any).names : []) {
        const name = typeof n === "string" ? n : "";
        if (room <= 0) break;
        if (!name || !askableName(name) || taken.has(company + "|" + name)) continue;
        taken.add(company + "|" + name);
        out.names.push({ company, company_guid: guid, name });
        room--;
      }
    }
  } catch (e) {
    fail("ledger_fetch", e); console.log("tally-ingest beat: the ledgers to fetch not worked out:", String((e as Error)?.message || e).slice(0, 200));
  }
  return out;
}
// bridge 2.3.1 (review H1): a ":resolved" row held for want of a complete body: the guard's words (guard-230), or no body
const GUARD_WORDS = "the entry's details from Tally are incomplete";
function heldIncomplete(x: any): boolean {
  if (!["held", "fetching"].includes(String(x?.state || ""))) return false;     // migration 196: being fetched is held's successor
  const b = x?.body, noBody = !b || typeof b !== "object" || !Array.isArray(b.vouchers) || !b.vouchers.length;
  return noBody || String(x?.held_why || "").startsWith(GUARD_WORDS);
}
// FinCom Bridge 2.3.4 (the owner, 08-Oct-2026: "30-day window for lines ended by the slow-company rule: YES"): a held line
// received 7 to 30 days ago is listed too (heldLines / refetch, after the last 7 days' lines) when the slow-company rule
// ended it: its own held words, or those of its only ":resolved" row (held, no body), are the bridge's slow words (2.3.2 /
// 2.3.3: the company marked "entry fetch stopped: over 2 s", or the line's one ask again not answered in time). The bridge
// (2.3.4, its fast entry request) asks it once more. Any other held line keeps the 7 days. No migration: the rows and their
// words are what migrations 44-60 keep
const HELD_SLOW_DAYS = 30;
const SLOW_END_WORDS = ["FinCom does not ask Tally for this company's entries", "Tally did not answer in time for this entry when asked again"];
function slowEnded(why: unknown): boolean { const w = String(why ?? ""); return SLOW_END_WORDS.some((x) => w.includes(x)); }
// 2.3.4 (review M1): those lines go to a bridge of 2.3.4 or later only (the beat's version): an older one has no fast entry
// request (it would ask the slow way, or end the line again at once); it gets its last 7 days' lines as before
// the bridge's version is x.y.z and at least v
function atLeast(version: unknown, v: string): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? "").trim());
  return !!m && newer(m[1] + "." + m[2] + "." + m[3], v) >= 0;
}
function fastBridge(version: unknown): boolean {
  const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(String(version ?? "").trim());
  return !!m && newer(m[1] + "." + m[2] + "." + m[3], "2.3.4") >= 0;
}
// next-link-follow (migration 146; the owner, 08-Nov-2026: "nothing should remain with only the connected person"): follow,
// the books this bridge serves now (readfollow.js servingGate): the held lines of ANOTHER bridge of the firm for those books,
// whose own bridge does not serve the book now (offline, or the company not open there), are listed here too, after this
// bridge's own (the last 7 days; slow-ended ones of 7 to 30 days to a bridge of 2.3.4 or later, as its own), under every
// rule below (a line already resolved, the ledger wait, a locked month, the company still linked to the same book). The
// bridge asks its own Tally by MasterID (else type and number) only for a company it holds under the same GUID, and
// sends "<line id>:resolved", which replaces the held line in its book by its line id (migrations 50-53). Each such line
// is claimed by ONE serving bridge (tally_work_claim, kind held): a person is asked for a Day Book upload only once no
// live bridge with the company open could settle it
// next-db-load-2 (migration 216; staging, 23-Nov-2026: ~25,000 reads of tally_recorder_lines by the beat in under 4 hours,
// up to 2,600 buffers each, nearly all of it bodies and payloads the bridge is never sent): ONE call a heartbeat
// (tally_held_light) brings what heldLines, refetch and ledgersWanted read - this bridge's own held and fetching lines, the
// followed books' held lines, the ":resolved" rows of both - in light columns (a body as "has entries", a payload as its
// waitLedgers: all these rules look at), with a fingerprint. The same fingerprint as the last heartbeat's: the database
// answers {same} and nothing more, and what was worked out from it then is given again (at most 2 minutes, so the 7- and
// 30-day windows, the links and the claims of followed lines move on - a claim, renewed by the database only under half
// its 600 s, so never has under about 180 s left while the bridge beats: migration 216; never while a line waits for a
// ledger, whose list
// the fingerprint does not cover). A cloud without 216 (said once, asked again 10 minutes later) or any error: the reads
// as before
type Light = { fp: string; own: any[]; follow: any[]; resolved: any[]; waiting: boolean; outs: Map<string, { at: number; out: Record<string, unknown>[] }>; err?: boolean };
const LIGHT_KEEP_MS = 120000;
const lightMemo = new Map<string, Light>();
let heldLightMissing = 0;
async function heldLightFor(dev: any, firm: string, bridge: string, follow?: Map<string, Set<string>>): Promise<Light | null> {
  if (!bridge || Date.now() - heldLightMissing < 600000) return null;
  try {
    const books = follow && follow.size ? [...follow.keys()].slice(0, 100) : [];
    const k = firm + "|" + String(dev.id) + "|" + bridge + "|" + books.join(","), m = lightMemo.get(k);
    const { data, error } = await db.rpc("tally_held_light", { p_firm: firm, p_device: dev.id, p_bridge: bridge, p_books: books, p_seen: m ? m.fp : "" });
    if (error) {
      if (missingFn(String(error.message || "")) || (error as any).code === "PGRST202") { if (!heldLightMissing) console.log("tally-ingest beat: the held lines read as before: migration 216 is not applied"); heldLightMissing = Date.now(); }
      else fail("held_light", error);
      return null;
    }
    const d = data as any;
    if (!d || d.ok !== true) return null;
    if (d.same === true) return m && m.fp === d.fp ? m : null;
    if (!Array.isArray(d.own) || !Array.isArray(d.follow) || !Array.isArray(d.resolved)) return null;
    const L: Light = { fp: String(d.fp || ""), own: d.own, follow: d.follow, resolved: d.resolved, outs: new Map(),
      waiting: [...d.own, ...d.follow, ...d.resolved].some((r: any) => waitsFor(r).length > 0) };
    if (lightMemo.size > 2000) lightMemo.clear();
    lightMemo.set(k, L);
    return L;
  } catch (e) { fail("held_light", e); return null; }
}
// the rows a read of tally_recorder_lines would give, from the light snapshot: held or fetching, oldest first (as the reads)
const CAI = ["created", "altered", "imported"];
function lightPick(rows: any[], o: { cai?: boolean; since?: string; books?: string[]; why?: string; ids?: Set<string> }) {
  const t = o.since ? Date.parse(o.since) : -Infinity, w = o.why ? o.why.toLowerCase() : "";
  return rows.filter((r) => ["held", "fetching"].includes(String(r?.state ?? "")) && (!o.cai || CAI.includes(String(r.event ?? ""))) && Date.parse(String(r.received_at)) > t
      && (!o.books || o.books.includes(String(r.book_id ?? ""))) && (!w || String(r.held_why ?? "").toLowerCase().includes(w)) && (!o.ids || o.ids.has(String(r.line_id ?? ""))))
    .sort((a, b) => Date.parse(String(a.received_at)) - Date.parse(String(b.received_at)) || Number(a.id || 0) - Number(b.id || 0))
    .map((r) => ({ ...r }));     // copies: the rules mark rows (_follow, _old, _waits), never the snapshot kept for the next heartbeat
}
async function heldOwnLines(dev: any, firm: string, bridge: string, max: number, want: (r: any) => boolean, what: string, unresolved = false, fast = false, follow?: Map<string, Set<string>>, light?: Light | null) {
  if (!light) return await heldOwnLinesNow(dev, firm, bridge, max, want, what, unresolved, fast, follow, null);
  const fk = follow ? [...follow].map(([b, v]) => b + ":" + [...v].sort().join("+") + ":" + String((follow as any).guid?.get?.(b) ?? "")).sort().join(",") : "";
  const ck = what + "|" + max + "|" + (unresolved ? 1 : 0) + (fast ? 1 : 0) + "|" + fk, c = light.outs.get(ck);
  if (c && !light.waiting && Date.now() - c.at < LIGHT_KEEP_MS) return c.out.map((x) => ({ ...x }));
  light.err = false;
  const out = await heldOwnLinesNow(dev, firm, bridge, max, want, what, unresolved, fast, follow, light);
  if (!light.err) light.outs.set(ck, { at: Date.now(), out: out.map((x) => ({ ...x })) });
  return out;
}
async function heldOwnLinesNow(dev: any, firm: string, bridge: string, max: number, want: (r: any) => boolean, what: string, unresolved: boolean, fast: boolean, follow: Map<string, Set<string>> | undefined, light: Light | null) {
  try {
    if (!bridge) return [];
    const since = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data, error } = light ? { data: lightPick(light.own, { cai: true, since }).slice(0, 400), error: null } : await db.from("tally_recorder_lines").select("line_id, company, company_guid, event, master_id, vch_type, vch_no, vch_date, book_id, received_at, bridge, device_id, object_guid, body, held_why, payload")
      .eq("firm_id", firm).eq("device_id", dev.id).eq("bridge", bridge).in("state", ["held", "fetching"]).in("event", ["created", "altered", "imported"]).gt("received_at", since)
      .order("received_at", { ascending: true }).limit(400);
    if (error || !Array.isArray(data)) return [];
    let rows = (data as any[]).filter((r) => r && String(r.device_id ?? dev.id) === String(dev.id) && String(r.bridge ?? "") === bridge && Date.parse(String(r.received_at)) > Date.now() - 7 * 86400000 && want(r))
      .sort((a, b) => Date.parse(String(a.received_at)) - Date.parse(String(b.received_at)));
    if (follow && follow.size) {
      const since30 = new Date(Date.now() - HELD_SLOW_DAYS * 86400000).toISOString();
      const { data: fd, error: fe } = light ? { data: lightPick(light.follow, { cai: true, since: since30, books: [...follow.keys()].slice(0, 100) }).slice(0, 400), error: null as any } : await db.from("tally_recorder_lines").select("line_id, company, company_guid, event, master_id, vch_type, vch_no, vch_date, book_id, received_at, bridge, device_id, object_guid, body, held_why, payload")
        .eq("firm_id", firm).in("book_id", [...follow.keys()].slice(0, 100)).in("state", ["held", "fetching"]).in("event", ["created", "altered", "imported"]).gt("received_at", since30)
        .order("received_at", { ascending: true }).limit(400);
      if (fe) { fail("held_follow", fe); console.log("tally-ingest beat: " + what + ": the lines of the books read here not read:", String(fe.message || "").slice(0, 200)); }
      else {
        const seen = new Set(rows.map((r) => String(r.line_id || "")));
        for (const r of (fd || []) as any[]) {
          if (!r || !lineFollows(r, follow, dev.id, bridge) || seen.has(String(r.line_id || "")) || String(r.line_id || "").endsWith(":resolved") || !want(r)) continue;
          const t = Date.parse(String(r.received_at));
          if (!(t > Date.now() - 7 * 86400000)) { if (!(unresolved && fast && slowEnded(r.held_why))) continue; r._old = true; }
          seen.add(String(r.line_id || "")); r._follow = true; rows.push(r);
        }
      }
    }
    // 2.3.4: the slow-ended lines of 7 to 30 days ago (kept only below, once their ":resolved" rows are read), after these
    if (unresolved && fast) {
      // 2.3.4 (re-review M3): only the slow-ended lines are read, never the oldest 400 held rows of any kind: the lines
      // whose own held words are the slow words, and the lines whose ":resolved" row carries them (read by their ids)
      const since30 = new Date(Date.now() - HELD_SLOW_DAYS * 86400000).toISOString();
      const cols = "line_id, company, company_guid, event, master_id, vch_type, vch_no, vch_date, book_id, received_at, bridge, device_id, object_guid, body, held_why, payload";
      // 2.3.4 re-review 2 (L-a): created / altered / imported only (a line's ":resolved" row carries its line's event), so
      // held cancels, deletes and other rows never take the slots of the lines listed
      const base = () => db.from("tally_recorder_lines").select(cols).eq("firm_id", firm).eq("device_id", dev.id).eq("bridge", bridge).in("state", ["held", "fetching"]).in("event", ["created", "altered", "imported"]);
      const got: any[] = [];
      let bad = "";
      const ids = new Set<string>();
      for (const w of SLOW_END_WORDS) {
        const { data: d1, error: e1 } = light ? { data: lightPick(light.own, { cai: true, since: since30, why: w }).slice(0, 400), error: null as any } : await base().ilike("held_why", "%" + w + "%").gt("received_at", since30).order("received_at", { ascending: true }).limit(400);
        if (e1) { bad = String(e1.message || ""); break; }
        for (const r of (d1 || []) as any[]) {
          const lid = String(r?.line_id || "");
          if (lid.endsWith(":resolved")) ids.add(lid.slice(0, -":resolved".length)); else got.push(r);
        }
      }
      // the ":resolved" rows read above came with the slow words: their own lines, 60 ids a call
      const need = [...ids].filter((x) => x && !got.some((r) => String(r.line_id) === x));
      for (let i = 0; !bad && i < need.length; i += 60) {
        const { data: d2, error: e2 } = light ? { data: lightPick(light.own, { cai: true, ids: new Set(need.slice(i, i + 60)) }), error: null as any } : await base().in("line_id", need.slice(i, i + 60));
        if (e2) { bad = String(e2.message || ""); break; }
        got.push(...((d2 || []) as any[]));
      }
      if (bad) { fail("held_slow", bad); console.log("tally-ingest beat: " + what + ": the slow-ended lines of the last " + HELD_SLOW_DAYS + " days not read:", bad.slice(0, 200)); }
      else {
        const seen = new Set(rows.map((r) => String(r.line_id || "")));
        const old = got.filter((r) => r && String(r.device_id ?? dev.id) === String(dev.id) && String(r.bridge ?? "") === bridge && ["held", "fetching"].includes(String(r.state ?? "held")) && !String(r.line_id || "").endsWith(":resolved")
          && ["created", "altered", "imported"].includes(String(r.event || "")) && !seen.has(String(r.line_id || ""))
          && Date.parse(String(r.received_at)) > Date.now() - HELD_SLOW_DAYS * 86400000 && Date.parse(String(r.received_at)) <= Date.now() - 7 * 86400000 && want(r))
          .sort((a, b) => Date.parse(String(a.received_at)) - Date.parse(String(b.received_at)));
        const once = new Set<string>();
        for (const r of old) { const k = String(r.line_id); if (once.has(k)) continue; once.add(k); r._old = true; rows.push(r); }
      }
    }
    if (!rows.length) return [];
    if (unresolved && rows.length) {
      // a line whose ":resolved" line already reached FinCom (in any state) is not asked for again. Bridge 2.3.1 (review H1):
      // except when that ":resolved" line is the ONLY one and is itself held for want of a complete body (the cloud guard's
      // words "the entry's details from Tally are incomplete ...", or no body at all): a 2.3.0 bridge's refetch of an item
      // invoice, whose request did not fetch the items' ledger lines. Such a line is listed again, so that a 2.3.1 bridge asks
      // Tally once more and sends "<line id>:resolved" again (the same id: a second row; no migration). Once two ":resolved"
      // rows are here it is never listed again (asked once). When the second comes complete it is applied once and, by 50-53's
      // rules, replaces the held line (by its line id) and the earlier held ":resolved" row (the same GUID at an AlterID not
      // above its own); the earlier one never had a body, so it is never applied
      // 2.3.4 (review L4): every listed line's id (up to 400 of the last 7 days and 400 older), 60 at a time
      const rids = [...new Set(rows.map((r) => String(r.line_id || "") + ":resolved"))];
      // 2.3.1 (2.3.0 review round 3 L2): asked 60 ids at a time (400 in one URL could pass a gateway's limit and fail
      // quietly to an empty list); a failure is logged. 2.3.1 (masters): id, payload and received_at for the ledger wait
      const rs: any[] = [];
      for (let i = 0; i < rids.length; i += 60) {
        const part = new Set(rids.slice(i, i + 60));
        const { data: d, error: re } = light ? { data: light.resolved.filter((x: any) => part.has(String(x?.line_id ?? ""))).map((x: any) => ({ ...x })), error: null as any } : await db.from("tally_recorder_lines").select("id, line_id, state, held_why, body, payload, received_at").eq("firm_id", firm).in("line_id", rids.slice(i, i + 60));
        if (re) { fail("held_resolved", re); console.log("tally-ingest beat: " + what + ": the lines already resolved not read:", String(re.message || "").slice(0, 200)); return []; }
        rs.push(...(d || []));
      }
      const have = new Map<string, any[]>();
      for (const x of (rs || []) as any[]) {
        const k = String(x?.line_id || "");
        if (!have.has(k)) have.set(k, []);
        have.get(k)!.push(x);
      }
      rows = rows.filter((r) => {
        const xs = have.get(String(r.line_id || "") + ":resolved") || [];
        // 2.3.4: a line of 7 to 30 days ago only when the slow-company rule ended it (its own words, or its only ":resolved"
        // row's, held without a body): listed once more; never once a second ":resolved" row is here
        if (r._old) return xs.length === 0 ? slowEnded(r.held_why) : xs.length === 1 && heldIncomplete(xs[0]) && slowEnded(xs[0].held_why);
        // bridge 2.3.1 (masters): the newest ":resolved" line held waiting for a ledger FinCom did not have (and the only one so
        // held): listed again with ledgerAgain once the ledger is in (below), so that the bridge asks Tally for the entry once
        // more and sends "<line id>:resolved" again (the same id), applied then; it replaces both held rows (50-53's rules)
        const newest = xs.slice().sort((a, b) => Number(b?.id || 0) - Number(a?.id || 0) || Date.parse(String(b?.received_at)) - Date.parse(String(a?.received_at)))[0];
        if (newest && ["held", "fetching"].includes(String(newest.state || "")) && waitsFor(newest).length) {
          if (xs.length > 2 || xs.filter((x) => waitsFor(x).length).length > 1) return false;
          r._waits = waitsFor(newest); r._ledgerAgain = true; r._holdAt = Date.parse(String(newest.received_at));
          return true;
        }
        return !xs.length || (xs.length === 1 && heldIncomplete(xs[0]) && !waitsFor(xs[0]).length);
      });
    }
    // bridge 2.3.1 (masters): a line waiting for a ledger FinCom did not have is listed (heldLines, refetch) only once every
    // ledger it waits for is in the book's ledger list; until then the bridge fetches the ledgers (ledgersWanted)
    for (const r of rows) if (!r._waits) r._waits = waitsFor(r);
    const waiting = rows.filter((r) => r._waits.length);
    if (waiting.length) {
      const byBook = new Map<string, string[]>();
      for (const r of waiting) byBook.set(String(r.book_id || ""), [...(byBook.get(String(r.book_id || "")) || []), ...r._waits]);
      const still = new Map<string, LedgerWaitState | null>();
      for (const [b, ns] of byBook) still.set(b, b ? await ledgerWaitState(b, ns) : null);
      rows = rows.filter((r) => {
        if (!r._waits.length) return true;
        const m = still.get(String(r.book_id || ""));
        const holdAt = Number.isFinite(r._holdAt) ? r._holdAt : Date.parse(String(r.received_at));
        return !!m && !r._waits.some((n: string) => stillMissing(m, n, holdAt));
      });
    }
    const books = [...new Set(rows.map((r) => String(r.book_id || "")).filter(Boolean))];
    const locked = new Set<string>();
    if (books.length) {
      const { data: lk, error: le } = await db.from("tally_month_locks").select("book_id, month").in("book_id", books).is("unlocked_at", null);
      if (!le && Array.isArray(lk)) for (const l of lk as any[]) locked.add(String(l.book_id) + "|" + String(l.month || "").slice(0, 7));
    }
    const linked = new Map<string, string | null>();
    const s = (v: unknown, n: number) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "";
    const out: Record<string, unknown>[] = [], cand: { r: any; e: Record<string, unknown> }[] = [];
    for (const r of rows) {
      const lid = s(r.line_id, 80), company = s(r.company, 200), day = s(r.vch_date, 10);
      if (!lid || lid.endsWith(":resolved") || !company || !/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
      if (locked.has(String(r.book_id) + "|" + day.slice(0, 7))) continue;
      if (!linked.has(company)) { try { linked.set(company, await bookForBeat(firm, company)); } catch { linked.set(company, null); } }
      if (!r.book_id || linked.get(company) !== String(r.book_id)) continue;
      // next-link-follow: another bridge's line only when this bridge would ask it (bridge-go applyHeldLines): its company
      // GUID, not empty, the one this beat lists for the company; a MasterID or a type and number to ask Tally by
      if (r._follow && !followAskable(r, follow)) continue;
      cand.push({ r, e: { line_id: lid, company, company_guid: s(r.company_guid, 100), event: s(r.event, 20), master_id: s(r.master_id, 40), vch_type: s(r.vch_type, 60),
        vch_no: s(r.vch_no, 60), vch_date: day.replace(/-/g, ""), ...(r._ledgerAgain ? { ledgerAgain: true } : {}) } });
      if (cand.length >= max) break;
    }
    // each other bridge's line asked of one serving bridge only (tally_work_claim, kind held; 10 minutes, renewed while it is
    // listed again), claimed only now, after every rule above; a line another serving bridge holds is left to it; a cloud
    // that cannot claim: none of them listed
    const byBook = new Map<string, any[]>(), keep = new Set<any>();
    for (const c of cand) if (c.r._follow) byBook.set(String(c.r.book_id), [...(byBook.get(String(c.r.book_id)) || []), c.r]);
    for (const [bk, rs] of byBook) {
      const got = await workClaim(firm, bk, "held", rs.map((r) => String(r.line_id || "")), dev, bridge, 600);
      if (got) for (const r of rs) if (got.has(String(r.line_id || ""))) keep.add(r);
    }
    for (const c of cand) if (!c.r._follow || keep.has(c.r)) out.push(c.e);
    return out;
  } catch (e) {
    if (light) light.err = true;
    fail("held_lines", e); console.log("tally-ingest beat: " + what + " not read:", String((e as Error)?.message || e).slice(0, 200));
    return [];
  }
}
// migration 196 (next-fix-no-held): the book's held lines run again through tally_recorder_line's current rules
// (tally_recorder_held_rerun: idempotent, a line whose state and words stay is not rewritten; a book another session holds is
// left for the next time), once per book in each new isolate (so after every deploy) and then at most every 10 minutes: no line
// stays 'held', and a 'fetching' one (being fetched) is tried again by itself.
// Without the migration (said once; asked again 10 minutes later) or on any error: the beat never fails for it
const HELD_RERUN_MS = 600000;
const heldRerunAt = new Map<string, number>();
let heldRerunMissing = 0;
async function heldRerun(book: string) {
  if (Date.now() - heldRerunMissing < 600000) return;
  const t = heldRerunAt.get(book);
  if (t && Date.now() - t < HELD_RERUN_MS) return;
  if (heldRerunAt.size > 5000) heldRerunAt.clear();
  heldRerunAt.set(book, Date.now());
  try {
    const { data, error } = await db.rpc("tally_recorder_held_rerun", { p_book: book, p_max: 200 });
    if (error) {
      const m = String(error.message || "");
      if (missingFn(m)) { if (!heldRerunMissing) console.log("tally-ingest beat: held lines not run again: migration 196 is not applied"); heldRerunMissing = Date.now(); }
      else { heldRerunAt.delete(book); fail("held_rerun", error); }
      return;
    }
    const d = data as any;
    if (d?.busy === true) { heldRerunAt.delete(book); return; }
    if (Number(d?.settled) > 0) console.log("tally-ingest beat: held lines run again", book, JSON.stringify({ rerun: d.rerun, settled: d.settled, states: d.states }));
    // a line whose run raised: to Sentry, each (the database closes it 'stale' after 7 days of tries, never rolled back for ever)
    for (const x of (Array.isArray(d?.errors) ? d.errors : []).slice(0, 20)) fail("held_rerun_line", new Error("recorder line " + String(x?.id ?? "") + " (" + String(x?.line_id ?? "").slice(0, 80) + "): " + String(x?.error ?? "").slice(0, 200)));
  } catch (e) { heldRerunAt.delete(book); fail("held_rerun", e); }
}
// migration 196 (next-fix-no-held): the candidate search. The add-on's line of a new entry that carries the entry before it's
// MasterID: Tally is asked for MasterID +1 to +5 by GUID (FinComVoucherObject, through the bridge's existing refetch: one request
// each, the answer taken only when its type, number and date are the line's), one candidate a line every 2 minutes, only while
// the beat's typing gate is quiet (lightIdle: 5 s after the last keystroke, Tally not busy). The database keeps the count (3
// rounds of 5 at most; a new round only after the gap check sees a new AlterID). Handed before the refetch, the 20 together.
// Without the migration (said once; asked again 10 minutes later) or on any error: none, the beat never fails for it
let probeMissing = 0, ledgerAsksMissing = 0;
// migration 196: the ledger lines being fetched, brought to an end by Tally's ledgers: their names asked by name (FinComLedgerByName,
// in ledgersWanted) and, for a book whose ledger line waits over an hour with no whole list since, the full list (the existing wake),
// only while the typing gate is quiet. Without the migration or on any error: none
async function ledgerAsksFor(dev: any, firm: string, bridge: string, idle: boolean): Promise<{ names: Record<string, string>[]; full: string[] }> {
  const none = { names: [] as Record<string, string>[], full: [] as string[] };
  if (!idle || !bridge || Date.now() - ledgerAsksMissing < 600000) return none;
  try {
    const { data, error } = await db.rpc("tally_recorder_ledger_asks", { p_firm: firm, p_device: dev.id, p_bridge: bridge, p_idle: idle });
    if (error) { if (missingFn(String(error.message || ""))) ledgerAsksMissing = Date.now(); else fail("ledger_asks", error); return none; }
    const d = data as any, s = (v: unknown, n: number) => typeof v === "string" ? v.trim().slice(0, n) : "";
    return {
      names: (Array.isArray(d?.names) ? d.names : []).map((x: any) => ({ company: s(x?.company, 200), company_guid: s(x?.company_guid, 100), name: s(x?.name, 300) }))
        .filter((x: Record<string, string>) => x.company && x.company_guid && x.name && askableName(x.name)),
      full: (Array.isArray(d?.full) ? d.full : []).map((x: unknown) => s(x, 200)).filter(Boolean),
    };
  } catch (e) { fail("ledger_asks", e); return none; }
}
async function probesFor(dev: any, firm: string, bridge: string, idle: boolean) {
  if (!idle || !bridge || Date.now() - probeMissing < 600000) return [];
  try {
    const { data, error } = await db.rpc("tally_recorder_probe_take", { p_firm: firm, p_device: dev.id, p_bridge: bridge, p_idle: idle, p_max: 3 });
    if (error) {
      const m = String(error.message || "");
      if (missingFn(m)) { if (!probeMissing) console.log("tally-ingest beat: no candidate search: migration 196 is not applied"); probeMissing = Date.now(); }
      else fail("probe_take", error);
      return [];
    }
    return Array.isArray(data) ? (data as any[]).filter((x) => x && typeof x.line_id === "string") : [];
  } catch (e) { fail("probe_take", e); return []; }
}
async function recorderGaps(dev: any, firm: string, bridge: string, changes: BeatChange[]) {
  const out: Record<string, unknown> = {};
  for (const c of changes.filter((c) => c.altvchid !== null || (c.start && c.guid)).slice(0, 20)) {
    let book: string | null = null;
    try { book = await bookForBeat(firm, c.name); } catch (e) { beatFail("tally_book_for", c.name, e); continue; }
    if (!book) continue;
    // migration 110: a second data location of the same company records no starting point or gap
    try { const { data: here, error: pe } = await placeCheck(firm, book, dev.id, bridge); if (!pe && here === false) continue; } catch { /* as before */ }
    await heldRerun(book);     // migration 196
    let started = false;
    const sAlt = c.start ? c.start.altvchid : c.altvchid, sMst = c.start ? c.start.altmstid : c.altmstid, key = book + "|" + c.guid;
    const sd = startDone.get(key);
    if (c.guid && sAlt !== null && !(sd && Date.now() - sd.t < 300000)) {
      try {
        const { data, error } = await db.rpc("tally_start_point", { p_firm: firm, p_book: book, p_guid: c.guid, p_altvch: sAlt, p_altmst: sMst, p_device: dev.id, p_bridge: bridge });
        if (error) beatFail("tally_start_point", c.name, error);
        else {
          const d = data as any;
          if (startDone.size > 5000) startDone.clear();
          startDone.set(key, { other: d?.otherCompany === true, t: Date.now() }); started = d?.set === true;
          if (typeof d?.bookGuid === "string" && d.bookGuid) { if (bookGuid.size > 5000) bookGuid.clear(); bookGuid.set(book, d.bookGuid); }
          if (started) console.log("tally-ingest beat: starting point recorded", c.name, JSON.stringify({ guid: c.guid, startVoucher: (data as any)?.startVoucher, startMaster: (data as any)?.startMaster }));
        }
      } catch (e) { beatFail("tally_start_point", c.name, e); }
    }
    const bg = bookGuid.get(book);
    if (c.guid && (startDone.get(key)?.other === true || (bg && bg !== c.guid))) {
      if (!otherSaid.has(key)) {
        if (otherSaid.size > 5000) otherSaid.clear();
        otherSaid.add(key);
        console.log(`tally-ingest beat: ${c.name}: Tally company GUID ${c.guid} is another company than the book's (${bg || "not known"}): needs_baseline, the starting point kept, no gap check for it (said once)`);
      }
      out[c.name] = { gap: null, missing: 0, needsBaseline: true, otherCompany: true };
      continue;
    }
    if (c.altvchid === null) { if (started) out[c.name] = { gap: null, missing: 0, startRecorded: true }; continue; }
    try {
      const { data, error } = await db.rpc("tally_recorder_gap_check", { p_book: book, p_device: dev.id, p_altvchid: c.altvchid, p_at: atOf(c.at) });
      if (error) { beatFail("tally_recorder_gap_check", c.name, error); continue; }
      const d = data as any;
      out[c.name] = { gap: d?.gap ?? null, missing: d?.missing ?? 0, ...(d?.needsBaseline ? { needsBaseline: true } : {}), ...(d?.startRecorded || started ? { startRecorded: true } : {}) };
    } catch (e) { beatFail("tally_recorder_gap_check", c.name, e); }
  }
  return out;
}
// 2.1.8: the owner's per-computer posting settings as the bridge applied them, said in its beat: postBatchBills /
// postBatchBank (1..500, or null when not a number), settingsAt (a string, cut to 40); nothing kept when none is sent
function postSettingsApplied(b: any) {
  if (!b || typeof b !== "object" || !("postBatchBills" in b || "postBatchBank" in b || "settingsAt" in b)) return {};
  return { postBatchBills: cleanBatch(b.postBatchBills), postBatchBank: cleanBatch(b.postBatchBank), settingsAt: typeof b.settingsAt === "string" ? b.settingsAt.slice(0, 40) : "" };
}
function cleanBatch(v: unknown) {
  if (v === null || v === undefined || v === "" || typeof v === "boolean" || !Number.isFinite(Number(v))) return null;
  return Math.max(1, Math.min(500, Math.floor(Number(v))));
}
// postOnly: an array of company names, strings only, trimmed, each cut to 200, at most 20, blanks dropped
function cleanPostOnly(x: unknown) {
  return (Array.isArray(x) ? x : []).filter((v) => typeof v === "string").map((v) => v.trim().slice(0, 200)).filter(Boolean).slice(0, 20);
}
// round 2 (migration-34): allowlist:{measured, hash} in the beat; anything else is not kept
function cleanAllowlist(x: any) {
  if (!x || typeof x !== "object" || Array.isArray(x)) return null;
  return { measured: x.measured === true, hash: typeof x.hash === "string" ? x.hash.slice(0, 80) : "" };
}
// the bridges heard from, with this one brought up to date: at most 200 (the owner's rule of 05-Oct-2026: no limit by
// user or number of bridges; was 12), none silent for more than 60 days
function bridgesWith(info: any, id: string, entry: any) {
  const old = info?.bridges && typeof info.bridges === "object" ? info.bridges : {};
  const cut = Date.now() - 60 * 86400000;
  const kept = Object.entries({ ...old, [id]: entry }).filter(([, v]: any) => Date.parse(v?.at || "") > cut)
    .sort((a: any, b: any) => String(b[1].at).localeCompare(String(a[1].at))).slice(0, 200);
  return Object.fromEntries(kept);
}
// may this bridge post? The owner's rule of 05-Oct-2026 (migration 54's tally_bridge_may_post): the main-bridge rule holds
// only among ONE Windows user's bridges. The main one chosen (tally_devices.main_bridge) stops only the other bridges of
// its own Windows user on that key; on a key shared by several Windows users (1.15.0's settings carried over), another
// user's main bridge stops nobody. user: this bridge's Windows user (its beat's), else as its line says
const winUser = (v: unknown) => String(v ?? "").trim().toLowerCase();
function mayPost(dev: any, id: string, user?: string) {
  const m = dev?.main_bridge;
  if (!m || m === id) return true;
  const bs = dev?.info?.bridges && typeof dev.info.bridges === "object" ? dev.info.bridges : {};
  if (!bs[m]) return true;
  return winUser(bs[m].user) !== winUser(user !== undefined ? user : bs[id]?.user);
}
// a posting naming no bridge (queued before migration 54) is the key's main bridge's, as before: the main one chosen, else any
function isMain(dev: any, id: string) { return !dev?.main_bridge || dev.main_bridge === id; }
// migration 54 (FinCom Bridge 2.3.0): the owner's "Changes only" for a bridge (tally_bridge_prefs): it reads Tally's changes
// and is never given a posting. False on a cloud without the table
const CHANGES_ONLY = "This bridge is set to changes only in FinCom (Tally page): it reads Tally's changes and never posts.";
async function changesOnly(dev: any, id: string) {
  const { data, error } = await db.from("tally_bridge_prefs").select("changes_only").eq("device_id", dev.id).eq("bridge_id", id).maybeSingle();
  // 2.3.1 (2.3.0 review, cloud Lows): an error is logged (a cloud without the table says nothing, as before)
  if (error && !missingRel(error)) { fail("tally_bridge_prefs", error); console.error("tally-ingest: tally_bridge_prefs (changes only) not read", dev.id, id, String(error.message || "").slice(0, 200)); }
  return !error && data?.changes_only === true;
}
// a cloud without the table or column asked (an older migration): PostgREST's PGRST204/205, PostgreSQL's 42P01/42703
const missingRel = (e: any) => ["PGRST204", "PGRST205", "42P01", "42703"].includes(String(e?.code || "")) || /does not exist|schema cache/i.test(String(e?.message || ""));
// migration 111 (the posting register, next-post-register): tally_post_register_apply(job) after each posts_update, and
// tally_post_register_settle_book(book) after recorder lines and day files (the recorder's TDSDesk tag and the Day Book's
// fincom_id settle needs_review, sent and inferred lines). A cloud without 111: the functions are missing (PGRST202), nothing
// is written and nothing fails; asked again 10 minutes later. Any other error is logged and reported, never thrown: the
// posting, the lines and the days are kept as before whatever the register says
let registerMissingAt = 0;
async function registerCall(fn: string, args: Record<string, unknown>, where: string): Promise<any> {
  if (registerMissingAt && Date.now() - registerMissingAt < 600000) return null;
  try {
    const { data, error } = await db.rpc(fn, args);
    if (error) {
      if (error.code === "PGRST202" || missingFn(String(error.message || ""))) { if (!registerMissingAt) console.log("tally-ingest " + where + ": no posting register in this cloud (migration 111)"); registerMissingAt = Date.now(); return null; }
      fail(fn, error, where); console.error("tally-ingest " + where + ": " + fn, String(error.message || "").slice(0, 200)); return null;
    }
    registerMissingAt = 0;
    return data;
  } catch (e) { fail(fn, e, where); console.error("tally-ingest " + where + ": " + fn, (e as Error).message); return null; }
}
// review M-B (migration 54): a bridge refused postings (not the main one, changes only, test mode) never leaves a posting
// waiting for ever: the computer's waiting postings that no bridge of it may take are moved to its bridge that may post,
// else failed in plain words (tally_post_rescue; never to another computer key). Never fails the call; a cloud without
// the function: as before
async function rescuePosts(dev: any) {
  const { error } = await db.rpc("tally_post_rescue", { p_device: dev.id });
  if (error && error.code !== "PGRST202" && !missingFn(String(error.message || ""))) { fail("tally_post_rescue", error); console.error("tally-ingest: tally_post_rescue", dev.id, error.message); }
}
// the waiting postings this bridge may take: those naming it (tally_post_jobs.target_bridge), and those naming none when it
// is the computer's main bridge; a cloud without migration 54 (no column): every waiting posting of the computer, when main
async function postsFor(dev: any, id: string, main: boolean) {
  // migration 142 (next-tally-link-any-bridge, review 2): the database counts (tally_post_count_for): its own postings only
  // for a company its own beat has open (the beat wrote it above), plus the firm's never-taken postings it may pick up
  // (their bridge lacks the company, this one has it). A cloud without 142: as before
  const n = await countFor(dev, id, main);
  if (n !== null) return n;
  const { data, error } = await db.from("tally_post_jobs").select("id, target_bridge").eq("device_id", dev.id).eq("status", "waiting");
  if (error) {
    if (!main) return 0;
    const { count } = await db.from("tally_post_jobs").select("id", { count: "exact", head: true }).eq("device_id", dev.id).eq("status", "waiting");
    return count || 0;
  }
  return (data || []).filter((j: any) => j.target_bridge === id || (!j.target_bridge && main)).length;
}
// next-fix-post-resume (the owner's "yes to both", 23-Nov-2026): this bridge's postings paused part-way (posts_update:
// POST_PAUSED_MARK, FinCom could not confirm in time) for POST_RESUME_MS and more are put back for this SAME bridge
// (taken_by and target kept; 203's hand-out gives a posting once taken only to the bridge that took it, on its own key),
// so the bridge carries on within minutes, not after the requeue's 2 hours. Only while it is still taken by this bridge,
// not stopped, not cancelled, no re-send list, no entry of it released, 36b's resend guard taking it (asked first, and its
// trigger at the write), and the posting is the version read (row_version). The bridge then sends only the rest: what
// it sent is kept in its results and refused on its own record (posted-ids.json). Anything not had: left as it is
// next-post-resume-2 (the review, item 6): the paused postings are looked for on a beat only while this isolate knows of one
// for that bridge on the computer (pauseNote, from posts_update; forgotten after PAUSE_NOTE_MS), else once every
// POST_RESUME_MS (a pause another isolate stored); never on every beat when none is paused. Kept per computer key AND bridge
// (the third review): two bridges on one key never delay each other
const pausedHere = new Map<string, Map<string, number>>(), sweepAt = new Map<string, number>();
const PAUSE_NOTE_MS = 10 * 60 * 1000, PAUSE_READ = 5;
// how often the paused postings of a bridge no pause here was noted for are looked for (POST_RESUME_MS; a test stand sets less)
const PAUSE_SWEEP_MS = Math.max(1000, Number(Deno.env.get("TALLY_PAUSE_SWEEP_MS") || "") || POST_RESUME_MS);
const pauseKey = (devId: string, bridge: string) => devId + "|" + bridge;
function pauseNote(devId: string, bridge: string, job: string, on: boolean) {
  const key = pauseKey(devId, bridge);
  let m = pausedHere.get(key);
  if (on) { if (!m) pausedHere.set(key, m = new Map()); m.set(job, Date.now()); }
  else if (m) { m.delete(job); if (!m.size) pausedHere.delete(key); }
}
function pauseWanted(key: string) {
  const now = Date.now(), m = pausedHere.get(key);
  if (m) { for (const [k, t] of m) if (now - t > PAUSE_NOTE_MS) m.delete(k); if (m.size) return true; pausedHere.delete(key); }
  return now >= (sweepAt.get(key) ?? 0);
}
async function resumePaused(dev: any, bridge: string) {
  const key = pauseKey(dev.id, bridge);
  if (!/^go-[0-9a-f]{6,32}$/.test(bridge) || !pauseWanted(key)) return;
  sweepAt.set(key, Date.now() + PAUSE_SWEEP_MS);
  const before = new Date(Date.now() - POST_RESUME_MS).toISOString();
  // (the review, item 2) only the paused postings it can act on now (due), the oldest first; each one read is either put
  // back or said to wait (below), so none blocks the others
  const { data, error } = await db.from("tally_post_jobs").select("id, row_version, results, items, resend_only").eq("device_id", dev.id).eq("status", "taken").eq("taken_by", bridge)
    .is("stop_reason", null).like("message", POST_PAUSED_MARK + "%").lt("updated_at", before).order("updated_at", { ascending: true }).limit(PAUSE_READ);
  if (error) { if (!missingRel(error)) console.error("tally-ingest: paused postings not read", dev.id, String(error.message || "").slice(0, 200)); return; }
  if ((data || []).length >= PAUSE_READ) sweepAt.set(key, 0);   // (more may be due: the next beat looks again)
  // a pause noted here that is long due and not among them: settled elsewhere (put back by another isolate, cancelled): forgotten
  { const m = pausedHere.get(key), got = new Set((data || []).map((j: any) => String(j.id)));
    if (m) for (const [k, t] of m) if (Date.now() - t > POST_RESUME_MS + 120000 && !got.has(k)) pauseNote(dev.id, bridge, k, false); }
  // the posting, still as read and still paused, written so (a compare-and-set: anything changed since is left as it is)
  const write = (j: any, d: Record<string, unknown>) => db.from("tally_post_jobs").update({ ...d, updated_at: new Date().toISOString() })
    .eq("id", j.id).eq("device_id", dev.id).eq("status", "taken").eq("taken_by", bridge).is("stop_reason", null).eq("row_version", j.row_version).like("message", POST_PAUSED_MARK + "%").select("id");
  // (the review, item 1) it cannot carry on by itself: the words say what it waits for
  const hold = async (j: any, words: string, why: string) => {
    const { error: hErr } = await write(j, { message: words });
    if (hErr) console.log("tally-ingest: paused posting's words not changed", j.id, String(hErr.message || "").slice(0, 160));
    else { pauseNote(dev.id, bridge, j.id, false); console.log("tally-ingest: paused posting not put back (" + why + ")", j.id); }
  };
  for (const j of (data || []) as any[]) {
    if (typeof j.row_version !== "number") continue;
    if (Array.isArray(j.resend_only) && j.resend_only.length) { await hold(j, POST_PAUSE_RESEND, "a re-send list"); continue; }
    const { data: rel, error: relErr } = await db.from("tally_post_ids").select("job_id").eq("job_id", j.id).not("released_at", "is", null).limit(1);
    if (relErr) continue;
    if ((rel || []).length) { await hold(j, POST_PAUSE_RELEASED, "an entry released"); continue; }
    const { data: who, error: wErr } = await db.rpc("tally_post_job_accepted", { p_job: j.id, p_results: j.results ?? null, p_items: j.items ?? null });
    if (wErr) continue;
    if (who !== null && who !== undefined && who !== "") { await hold(j, s500(POST_PAUSE_ACCEPTED(String(who).slice(0, 200))), "Tally accepted " + String(who).slice(0, 120)); continue; }
    const { data: wrote, error: uErr } = await write(j, { status: "waiting", message: POST_RESUMED });
    if (uErr) console.log("tally-ingest: paused posting not put back", j.id, String(uErr.message || "").slice(0, 160));
    else if (Array.isArray(wrote) && wrote.length) { pauseNote(dev.id, bridge, j.id, false); console.log("tally-ingest: paused posting put back for the same bridge", j.id, bridge); }
  }
}
const s500 = (t: string) => t.slice(0, 500);
// next-handover (the owner's "Yes" of 17-Dec-2026 to "Should another computer of the firm be allowed to post those 879
// entries when it has the same Tally company open?"; handover.js): a posting pinned to the computer that took it (taken_by,
// device_id) and stuck there (no change for HANDOVER_IDLE_MS while that bridge does not serve the company: offline, Tally
// closed or the company not open) may be taken over by a FinCom Bridge of 2.5.33 or later on another computer of the SAME
// firm whose own Tally has the same company open (the link's GUID, the one the posting was stamped with), and only once
// that bridge proved in its Tally that it is the same set of books (handoverProof, handoverJudge: FinComTag, the 2 s stop,
// one request at a time). No migration: the posting is moved by one compare-and-set on what was read (row_version), as
// 142 and 185 move a posting never taken. Words never name a computer or a Windows user
const HANDOVER_IDLE_MS = Math.max(1000, Number(Deno.env.get("TALLY_HANDOVER_IDLE_MS") || "") || 30 * 60000);
// next-any-computer: looked for every minute (was 5): a posting another computer may take goes at once
const HANDOVER_BEAT_MS = Math.max(1000, Number(Deno.env.get("TALLY_HANDOVER_BEAT_MS") || "") || 60000);
// (review M1: a refusal is kept on the posting, timing.handoverMiss; this is only how often the beat looks, per isolate)
const handoverBeatAt = new Map<string, number>();
const HANDOVER_UNABLE_MS = 10 * 60000;   // Tally not looked at for every date: asked again after 10 minutes
const handoverOn = (version: unknown, me: string) => /^go-[0-9a-f]{6,32}$/.test(me) && atLeast(version, "2.5.33");
const HANDOVER_COLS = "id, firm_id, client_id, company, company_guid, device_id, taken_by, target_bridge, status, checking, stop_reason, row_version, results, items, resend_only, first_taken_at, taken_at, updated_at, timing, message, seq";
// next-any-computer (the owner, 18-Dec-2026: "Anyone opening Tally and FinCom can post that entry"): a posting once taken
// and waiting is a candidate at once (no 30 minutes unchanged first): the first computer's bridge serving the company
// still keeps it (handoverGate's "served"), every other computer of the firm with the same company open may take it
async function handoverCandidates(firm: string, dev: any, me: string) {
  // (review of next-any-computer, item 6) the filters applied before the 10 are counted (a page of 50 at a time, at most
  // 500 rows looked at): ten older postings refused to this bridge no longer hide a newer one
  const now = Date.now(), out: any[] = [];
  for (let from = 0; from < 500 && out.length < 10; from += 50) {
    const { data, error } = await db.from("tally_post_jobs").select(HANDOVER_COLS).eq("firm_id", firm).eq("status", "waiting").is("stop_reason", null)
      .neq("device_id", dev.id).not("taken_by", "is", null).neq("taken_by", me).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + 49);
    if (error) { if (!missingRel(error)) console.error("tally-ingest: handover candidates not read", dev.id, String(error.message || "").slice(0, 200)); return out; }
    const rows = (data || []) as any[];
    for (const j of rows) {
      if (out.length >= 10) break;
      if (j && j.device_id && j.device_id !== dev.id && /^go-[0-9a-f]{6,32}$/.test(String(j.taken_by || "")) && j.taken_by !== me && !missActive(j.timing, me, now) && !out.some((x) => x.id === j.id)) out.push(j);
    }
    if (rows.length < 50 || (from > 0 && rows.length > 50)) break;   // (the last page, or a store that ignores the range)
  }
  return out;
}
// review B2: where this bridge reads the company, by the rules FinCom reads a company by (migrations 110, 127): the place's
// state (tally_link_places), the place check, and both computers' data folders (tally_link_loc; the first computer's as its
// last beat said it, else as its place was kept): placeVerdict's "same" | "confirm" | "notused", or "error".
// (re-review 6) read only: tally_link_place_check writes the places (and may set the link's place), so its answer is read
// from the tables here (placeCheckRead); tally_link_loc only reads. (re-review 4) the company's own folder or number is
// known neither from Tally's company list nor from the beat (tally.ini's data root only), so it is never known the same
// (coSame false): the owner is asked whatever the folder
// next-any-computer: copyVerdict's "notused" | "separate" | "same" | "unknown" (or "error"): a separate copy detected only
// asks the owner; "same" and "unknown" move at once (the new bridge looks in its Tally before every part)
async function handoverPlace(firm: string, dev: any, me: string, j: any, pcs: { mine: string; first: string } = { mine: "", first: "" }, out: { loc?: string; okAt?: string } = {}): Promise<string> {
  const { data: tc, error: te } = await db.from("tally_companies").select("book_id").eq("firm_id", firm).eq("company", j.company).maybeSingle();
  if (te || !tc || !tc.book_id) return "error";
  const book = tc.book_id;
  const nl = await db.rpc("tally_link_loc", { p_device: dev.id, p_bridge: me, p_company: j.company });
  const fl = await db.rpc("tally_link_loc", { p_device: j.device_id, p_bridge: j.taken_by, p_company: j.company });
  if (nl.error || fl.error) return "error";
  const loc = nl.data && typeof nl.data === "object" ? String(nl.data.loc || "") : "";
  const lk = await db.from("tally_links").select("data_loc").eq("firm_id", firm).eq("book_id", book).eq("state", "linked").maybeSingle();
  if (lk.error && !missingRel(lk.error)) return "error";
  const check = placeCheckRead(lk.error ? null : lk.data, loc);
  let state = "";
  if (loc) {
    const { data: pl, error: pe } = await db.from("tally_link_places").select("state").eq("firm_id", firm).eq("book_id", book).eq("data_loc", loc).maybeSingle();
    if (pe && !missingRel(pe)) return "error";
    state = String((pl && pl.state) || "");
    // (re-review 2) the owner's word that this place holds the books (migration 241: handover_ok_at; a cloud without it:
    // never remembered, the owner asked for each posting)
    out.loc = loc;
    const ok = await db.from("tally_link_places").select("handover_ok_at").eq("firm_id", firm).eq("book_id", book).eq("data_loc", loc).maybeSingle();
    if (!ok.error && ok.data && ok.data.handover_ok_at) out.okAt = String(ok.data.handover_ok_at);
  }
  let firstFolder = fl.data && typeof fl.data === "object" ? String(fl.data.folder || "") : "";
  if (!firstFolder) {
    const { data: fp } = await db.from("tally_link_places").select("data_folder, state, last_seen").eq("firm_id", firm).eq("book_id", book).eq("device_id", j.device_id).eq("bridge_id", j.taken_by)
      .neq("state", "not_used").order("last_seen", { ascending: false }).limit(1);
    firstFolder = String(((fp || []) as any[])[0]?.data_folder || "");
  }
  void check;   // (the place check is false for a second computer on the same share: never a sign of a copy, re-review 3)
  return copyVerdict({ newState: state, newFolder: nl.data && typeof nl.data === "object" ? nl.data.folder : "", firstFolder, newComputer: pcs.mine, firstComputer: pcs.first });
}
// "" when this bridge may be asked to prove the books for the posting; "owner" (needs: what the owner is asked) when only
// the owner's word on the Post page lets it; else why not
async function handoverGate(firm: string, dev: any, me: string, j: any): Promise<{ why: string; needs?: string[]; place?: string; loc?: string }> {
  const no = (why: string) => ({ why });
  if (!j || j.status !== "waiting" || j.stop_reason || j.checking) return no("state");
  if (j.firm_id !== firm || j.device_id === dev.id || !/^go-[0-9a-f]{6,32}$/.test(String(j.taken_by || "")) || j.taken_by === me) return no("own");
  if (!j.first_taken_at) return no("never");   // (never taken: 142 picks it up)
  const g = String(j.company_guid || "").trim().toLowerCase();
  if (!g) return no("noguid");
  const lg = await db.rpc("tally_post_link_guid", { p_firm: firm, p_client: j.client_id, p_company: j.company });
  if (lg.error) return no("error");
  if (String(lg.data || "").trim().toLowerCase() !== g) return no("relinked");   // the client linked to another company since: never
  // (re-review 1) the bridge holding it took it over and could not start it (handedOver.refused, still running): it cannot
  // post it, so it neither keeps it by serving the company nor needs to be clear: any other computer may take it over
  const hov: any = timingOf(j).handedOver;
  // a bridge with the posting's own ordinary record (handedOver.plain) never takes it over: its record never looks in Tally
  if (hov && Array.isArray(hov.plain) && hov.plain.map(String).includes(me)) return no("plain");
  // (both computers' last beats as stored now: this request's device row may be an earlier read)
  const { data: ds, error: de } = await db.from("tally_devices").select("id, info, version").in("id", [j.device_id, dev.id]);
  if (de) return no("error");
  const rowOf = (x: string) => ((ds || []) as any[]).find((d) => d && d.id === x) || {};
  // (third review, item 2) a take-over its bridge cannot read (that bridge's own beat, at most 3 minutes old, says before
  // 2.5.33) and never started, 30 minutes after the move: that bridge is never handed it (posts_take skips it), so it is
  // as one that refused: any other computer may take it over (looking in Tally first)
  const hb: any = (() => { const r0: any = rowOf(j.device_id); return r0.info && r0.info.bridges && typeof r0.info.bridges === "object" ? r0.info.bridges[j.taken_by] : null; })();
  const incapExpired = !!(hov && hov.bridge === j.taken_by && !hov.started && (j.seq === null || j.seq === undefined) && Date.now() - (Date.parse(String(hov.at || "")) || Date.now()) > HANDOVER_IDLE_MS
    && hb && Date.now() - (Date.parse(String(hb.at || "")) || 0) <= 180000 && !verAtLeast(hb.version, "2.5.33"));
  const holderRefused = incapExpired || !!(hov && hov.refused && hov.refused.bridge === j.taken_by && Date.parse(String(hov.refused.until || "")) > Date.now());
  const sv = holderRefused ? { data: false, error: null } : await db.rpc("tally_bridge_serves", { p_device: j.device_id, p_bridge: j.taken_by, p_company: j.company, p_guid: g });
  if (sv.error) return no("error");
  if (sv.data === true) return no("served");   // the computer that took it has the company open: it posts it
  // next-any-computer (the owner, 18-Dec-2026): no 30 minutes of watching the first bridge and no owner's click for a silent
  // one. The first bridge serving the company (above) keeps it; any other state (off, Tally closed, the company not open,
  // not heard from) lets this bridge take it at once. Safe because this bridge (2.5.33 or later) looks in its own Tally
  // for every entry before every part, the company's lease lets one bridge post to it at a time, and the first bridge
  // (2.5.15 or later) asks post_ok before each part and is answered "moved" (an older one would never hear it: kept)
  // (review of next-any-computer, item 1) at once ONLY when the first bridge is online and clear (firstClear: its own beat
  // at most 2 minutes old and newer than the moment the posting became waiting, answered clearly, Tally not busy, the
  // company not seen open). A silent first computer may post its own copy when it wakes without the internet: only with
  // the owner's click (needs "silent"). A hung or busy Tally there, or a beat not clear: watching, never moved
  const fr = rowOf(j.device_id), fe = fr.info && fr.info.bridges && typeof fr.info.bridges === "object" ? fr.info.bridges[j.taken_by] : null;
  const first = holderRefused ? "away" : firstClear(fe, j.company, g, Date.now(), j.updated_at);
  if (first === "old") return no("old");
  if (first === "watching") return no("watching");
  if (first === "silent" && !verAtLeast((fe && fe.version) || fr.version, "2.5.15")) return no("old");   // (it would never hear "moved")
  const needs: string[] = first === "silent" ? ["silent"] : [];
  // (item 1) the first bridge holding the company's lease (unexpired, not let go): it may be posting now: never
  const book = await handoverBook(firm, j.company);
  if (book === null) return no("error");
  if (book) {
    const ls = await db.from("tally_company_lease").select("holder, until, released_at").eq("book_id", book).eq("holder", j.taken_by).is("released_at", null).gt("until", new Date().toISOString()).limit(1);
    if (ls.error && !missingRel(ls.error)) return no("error");
    if (!ls.error && (ls.data || []).length) return no("leased");
  }
  const lk = await db.rpc("tally_post_linked_ok", { p_firm: firm, p_client: j.client_id, p_company: j.company, p_device: dev.id, p_bridge: me });
  if (lk.error) return no("error");
  if (lk.data !== true) return no("notopen");   // the same GUID not open in this bridge's own Tally (or a second company of the name)
  const bl = await db.rpc("tally_post_job_blocked", { p_job: j.id });
  if (bl.error && !missingFn(String(bl.error.message || ""))) return no("error");
  if (!bl.error && bl.data) return no("blocked");
  const ck = await db.from("tally_post_checks").select("job_id").eq("job_id", j.id).limit(1);
  if (ck.error && !missingRel(ck.error)) return no("error");
  if (!ck.error && (ck.data || []).length) return no("checks");
  // a separate copy of the company (the same GUID): what FinCom can see of it (copyVerdict); detected: the owner's click
  const nr = rowOf(dev.id).info || dev.info, ne = nr && nr.bridges && typeof nr.bridges === "object" ? nr.bridges[me] : null;
  const po: { loc?: string; okAt?: string } = {};
  const place = await handoverPlace(firm, dev, me, j, { mine: String((ne && ne.computer) || ""), first: String((fe && fe.computer) || "") }, po);
  if (place === "error" || place === "notused") return no(place);
  if (place === "separate") needs.push("place");
  // (re-review 2) a place not known the same (copyVerdict "unknown": a drive letter on two computers, two names of a
  // server): a copy made after the last FinCom posting passes any proof in Tally, so the FIRST move into that place needs
  // the owner's one click; the owner's word is kept with the place (tally_link_places.handover_ok_at, migration 241) and
  // later moves into the same place go by themselves. "same" stays automatic
  if (place === "unknown" && !po.okAt) needs.push("place");
  // (re-review 7c) each bridge's own counter (its entry's watch), never the computer's last beat (maybe another bridge's):
  // this company's Tally behind what the first computer last said: an older copy, never
  if (altBehind(companyAlt(ne, g), companyAlt(fe, g))) return no("behind");
  // (re-review 1) the owner's word for 2 hours from its time, and never across a take of the posting since
  if (needs.length && !ownerOk(j.timing, me, needs, Date.now(), j.taken_at)) return { why: "owner", needs, place, loc: po.loc };
  return { why: "", place, loc: po.loc };
}
// the company's book (tally_companies), "" when none, null when not read
async function handoverBook(firm: string, company: string): Promise<string | null> {
  const { data, error } = await db.from("tally_companies").select("book_id").eq("firm_id", firm).eq("company", company).maybeSingle();
  if (error) return missingRel(error) ? "" : null;
  return data && data.book_id ? String(data.book_id) : "";
}
// (item 2) the book's own proof (bookProof): its most recent vouchers FinCom posted (a FinCom mark and a GUID), and the
// last FinCom voucher the read saw deleted; read the same way by posts_take and handover_take. Migration 251: only rows
// Tally's read wrote (an accepted entry FinCom put into its books, source 'fincom', proves nothing of Tally's copy); the
// same in handoverRecord and handoverCloud
async function handoverBookProof(firm: string, company: string) {
  const book = await handoverBook(firm, company);
  if (!book) return { dates: [], present: [], absent: [] };
  const lv = await db.from("tally_vouchers").select("fincom_id, guid, day, narration, cancelled, optional, deleted_at, alter_id").eq("book_id", book).not("fincom_id", "is", null).is("deleted_at", null).neq("source", "fincom")
    .order("alter_id", { ascending: false }).limit(40);
  const dl = await db.from("tally_vouchers").select("fincom_id, guid, day, narration, deleted_at").eq("book_id", book).not("fincom_id", "is", null).not("deleted_at", "is", null).neq("source", "fincom")
    .order("deleted_at", { ascending: false }).limit(5);
  if (lv.error) return { dates: [], present: [], absent: [] };
  // (a deleted FinCom voucher posted again since: live under the same FinCom id: never "absent")
  const dels = dl.error ? [] : (dl.data || []) as any[];
  let liveAgain: any[] = [];
  if (dels.length) {
    const r = await db.from("tally_vouchers").select("fincom_id").eq("book_id", book).in("fincom_id", dels.map((d) => d.fincom_id)).is("deleted_at", null).neq("source", "fincom");
    if (r.error) return bookProof(lv.data || [], []);
    liveAgain = r.data || [];
  }
  return bookProof(((lv.data || []) as any[]).concat(liveAgain.map((x: any) => ({ fincom_id: x.fincom_id }))), dels);
}
// the proof the new computer gives: the posting's own entries (handoverProof), else the book's (handoverBookProof)
// (re-review 2, minor) the book's proof as it was asked of this bridge (timing.handoverProof, kept at the ask for 30
// minutes): handover_take judges against the very same vouchers, so a voucher read in between never refuses it
async function handoverProofFor(firm: string, j: any, full: any, rec: any, me = "") {
  const own = handoverProof(full, rec.ids, rec.reg, rec.book);
  if (own.present.length) return { proof: own, from: "posting" };
  const kept: any = timingOf(j).handoverProof;
  if (me && kept && typeof kept === "object" && kept.bridge === me && Date.now() - (Date.parse(String(kept.at || "")) || 0) < 30 * 60000 && kept.proof && Array.isArray(kept.proof.present) && kept.proof.present.length)
    return { proof: kept.proof, from: "book" };
  const bp = await handoverBookProof(firm, j.company);
  return { proof: bp, from: bp.present.length ? "book" : "" };
}
const timingOf = (j: any) => (j && j.timing && typeof j.timing === "object" ? j.timing : {});
// one write of the posting as read (still waiting, on the computer and bridge read, the version read)
async function handoverWrite(j: any, set: Record<string, unknown>, what: string) {
  let q = db.from("tally_post_jobs").update(set).eq("id", j.id).eq("status", "waiting").is("stop_reason", null).eq("device_id", j.device_id).eq("taken_by", j.taken_by);
  if (typeof j.row_version === "number") q = q.eq("row_version", j.row_version);
  const { error } = await q.select("id");
  if (error) console.log("tally-ingest: handover " + what + " not written", j.id, String(error.message || "").slice(0, 160));
}
// a refusal of this bridge (FinCom's, or its own: review M1), kept on the posting (timing.handoverMiss) until missMs from
// now, with the posting's words when there are any (no computer or Windows user named)
async function handoverRefuse(j: any, me: string, why: string, missMs = HANDOVER_IDLE_MS, say = true) {
  const words = !say ? "" : why === "notused" ? HANDOVER_PLACE(String(j.company || "the company")) : HANDOVER_REFUSED(String(j.company || "the company"), why);
  console.log("tally-ingest: posting not handed over (" + why + ")", j.id, me);
  await handoverWrite(j, { timing: withMiss(timingOf(j), me, Date.now() + missMs), ...(words && String(j.message || "") !== words ? { message: words } : {}) }, "refusal");
}
// review B1/B2: only the owner's word lets this bridge finish the posting: the Post page asks (timing.handoverNeed, the
// words); asked once for a bridge (another bridge's ask of the last 30 minutes is left as it is)
// (re-review 1) an ask made before the posting's last take, or one whose word has run out (2 hours) or was for that ended
// stall, is asked afresh (a new time: the Post page sends the time it showed, and only the current ask's is taken); the
// old word is dropped with it
const HANDOVER_SIX_HOURS = "Still waiting after 6 hours (since ";   // (migration 174's 4a, its words' start)
// the owner's ask's words: a silent first computer (HANDOVER_SILENT); a separate copy detected (HANDOVER_COPY); nothing to
// prove the books with (HANDOVER_NO_PROOF); both a silent computer and the place (HANDOVER_ASK_OWNER)
function handoverAskWords(co: string, needs: string[], place?: string) {
  const k = needs.join();
  return k === "silent" ? HANDOVER_SILENT(co) : k === "place" ? (place === "separate" ? HANDOVER_COPY(co) : place === "unknown" ? HANDOVER_ASK_OWNER(co, needs) : HANDOVER_NO_PROOF(co)) : HANDOVER_ASK_OWNER(co, needs);
}
async function handoverAskOwner(j: any, me: string, needs: string[], place?: string, loc?: string) {
  const t = timingOf(j), n = ownerNeedOf(t), words = handoverAskWords(String(j.company || "the company"), needs, place);
  const live = n && needLive(n, j.taken_at), okOld = !!(t.handoverOk && typeof t.handoverOk === "object") && !ownerOk(t, String(t.handoverOk.bridge || ""), [], Date.now(), j.taken_at);
  // (final review, item 1) the same ask still live (this bridge, the same reasons): its time kept (the Post page's click
  // names it), never asked afresh because the words changed. Migration 174's 4a rewrites a posting's words every minute once
  // it waited 6 hours ("Still waiting after 6 hours ..."): those are left as they are (the Post page asks from the timing),
  // so the two never take turns; any other words: the ask's words written back, nothing else
  if (live && !okOld && n.bridge === me && n.why.join() === needs.join()) {
    const m = String(j.message || "");
    if (m === words || m.startsWith(HANDOVER_SIX_HOURS)) return;
    await handoverWrite(j, { message: words }, "owner's ask (words)");
    return;
  }
  if (live && !okOld && n.bridge !== me && Date.now() - (Date.parse(n.at) || 0) < 30 * 60000) return;
  const { handoverOk: _old, ...rest } = t as any;
  await handoverWrite(j, { timing: { ...rest, handoverNeed: { at: new Date().toISOString(), bridge: me, why: needs, ...(place === "unknown" && loc ? { loc } : {}) } }, message: words }, "owner's ask");
}
// what follows a gate that said no (words for the place and an older copy, the owner asked; nothing else written)
async function handoverNo(j: any, me: string, g: { why: string; needs?: string[]; place?: string; loc?: string }, firm = "") {
  if (g.why === "behind" || g.why === "notused") await handoverRefuse(j, me, g.why);
  else if (g.why === "owner") {
    // (review of next-any-computer, item 2) one click for all: a silent first computer whose posting nothing can prove the
    // books for (not the same folder, no entry of the posting or the book with a Tally GUID): the place asked with it
    const needs = (g.needs || []).slice();
    if (firm && needs.includes("silent") && !needs.includes("place") && g.place !== "same") {
      const rec = await handoverRecord(firm, j), payload = rec && await handoverPayload(j);
      if (rec && payload && !(await handoverProofFor(firm, j, { ...j, payload }, rec)).proof.present.length) needs.push("place");
    }
    await handoverAskOwner(j, me, needs, g.place, g.loc);
  }
}
// what the first computer's record and FinCom's book say of the posting: its ids, the register, the book's vouchers
async function handoverRecord(firm: string, j: any) {
  const ids: any[] = [];
  for (let from = 0; from < 100000; from += 1000) {
    const { data, error } = await db.from("tally_post_ids").select("fincom_id, entry_id, accepted_at, released_at, released_by").eq("job_id", j.id).order("fincom_id").range(from, from + 999);
    if (error) return null;
    ids.push(...(data || []));
    if ((data || []).length < 1000) break;
  }
  // (item 5) every register row (was one read cut at 1000 by PostgREST): a read cut short is no record
  const rg = await pageAll((a: number, b: number) => db.from("tally_post_register").select("fincom_id, entry_id, state, master_id, id_inferred").eq("job_id", j.id).order("fincom_id").order("entry_id").range(a, b), 100000);
  if (rg.cut || (rg.error && !missingRel(rg.error))) return null;
  const reg = rg.error ? [] : rg.rows;
  const book: any[] = [];
  const { data: tc } = await db.from("tally_companies").select("book_id").eq("firm_id", firm).eq("company", j.company).maybeSingle();
  const fids = [...new Set(ids.map((i: any) => String(i.fincom_id || "")).filter(Boolean))];
  if (tc && tc.book_id) for (let i = 0; i < fids.length; i += 200) {
    const r = await pageAll((a: number, b: number) => db.from("tally_vouchers").select("fincom_id, guid, deleted_at").eq("book_id", tc.book_id).in("fincom_id", fids.slice(i, i + 200)).neq("source", "fincom").order("guid").range(a, b), 20000);
    if (r.error) { if (!missingRel(r.error)) return null; break; }
    if (r.cut) return null;
    book.push(...r.rows);
  }
  return { ids, reg, book };
}
// next-any-computer: what FinCom's read of the books (tally_vouchers, tally_lines) says of the posting's entries, for
// handoverSplitAny: the FinCom ids it has (live), and the party lines (day, ledger, amount) of the days of the entries the
// first computer sent with no answer. A read that fails: unchecked (none of those entries is sent)
async function handoverCloud(firm: string, j: any, full: any, rec: any): Promise<{ fids: Set<string>; dal: Set<string>; unchecked: boolean }> {
  const an = (v: unknown) => String(v ?? "").replace(/[^A-Za-z0-9]/g, "");
  const fids = new Set<string>(((rec && rec.book) || []).filter((b: any) => b && b.fincom_id && !b.deleted_at).map((b: any) => an(b.fincom_id)));
  const dal = new Set<string>(), out = { fids, dal, unchecked: false };
  const parties = unconfirmedParties(full, rec.ids, rec.reg) as { day: string; ledger: string; amount: number }[];
  if (!parties.length) return out;
  try {
    const { data: tc, error: te } = await db.from("tally_companies").select("book_id").eq("firm_id", firm).eq("company", j.company).maybeSingle();
    if (te || !tc || !tc.book_id) return { ...out, unchecked: true };
    const days = [...new Set(parties.map((p) => p.day))].slice(0, 60);
    // (item 5) every line of those days, a page at a time (one read was cut at 1000 rows and the check failed open); a
    // read cut short or failed: unchecked, nothing sent with no answer goes
    const want = new Set(parties.map((p) => partyKey(p.day, p.ledger, p.amount)));
    const hit: any[] = [];
    for (const day of days) {
      const ls = await pageAll((a: number, b: number) => db.from("tally_lines").select("guid, day, ledger, amount, id").eq("book_id", tc.book_id).eq("day", day).order("id").range(a, b), 100000);
      if (ls.error || ls.cut) return { ...out, unchecked: true };
      for (const l of ls.rows) if (l && want.has(partyKey(l.day, l.ledger, l.amount))) hit.push(l);
    }
    const guids = [...new Set(hit.map((l) => String(l.guid || "")).filter(Boolean))];
    const live = new Set<string>();
    for (let i = 0; i < guids.length; i += 200) {
      const vs = await pageAll((a: number, b: number) => db.from("tally_vouchers").select("guid, deleted_at").eq("book_id", tc.book_id).in("guid", guids.slice(i, i + 200)).neq("source", "fincom").order("guid").range(a, b), 20000);
      if (vs.error || vs.cut) return { ...out, unchecked: true };
      for (const v of vs.rows) if (v && !v.deleted_at) live.add(String(v.guid));
    }
    for (const l of hit) if (live.has(String(l.guid))) dal.add(partyKey(l.day, l.ledger, l.amount));
    return out;
  } catch (_) { return { ...out, unchecked: true }; }
}
async function handoverPayload(j: any) {
  const { data, error } = await db.from("tally_post_jobs").select("payload").eq("id", j.id).maybeSingle();
  return error || !data ? null : data.payload;
}
// next-any-computer: the posting moved to this bridge in one compare-and-set on what was read (still waiting, not stopped, on
// the computer and bridge read, the version read): only one bridge ever holds it (a second take finds the version moved
// on). timing.handedOver says when, how (proven: entries found in this Tally; taken: at once, nothing to prove) and from
// where (from: the computer key and bridge, so a start that fails on this computer puts it back: posts_update)
async function handoverMove(firm: string, dev: any, me: string, j: any, how: Record<string, unknown>, words: string): Promise<string | null> {
  const at = new Date().toISOString();
  const upd: Record<string, unknown> = { status: "taken", device_id: dev.id, target_bridge: me, taken_by: me, taken_at: at, updated_at: at, seq: null, message: words,
    timing: (() => { const { handoverNeed: _n, handoverMiss: _m, handoverOk: ok, handoverProof: _p, ...t } = timingOf(j) as any;
      // (the owner's word that let it, when one was needed: who and when, kept with the move)
      // (re-review 1) plain: the bridges that hold this posting's own ordinary record (the computer that started it, and
      // any before it): a record that never looks in Tally, so such a bridge is never handed it plainly again
      const prev: any = t.handedOver && typeof t.handedOver === "object" ? t.handedOver : null;
      const plain = [...new Set((prev && Array.isArray(prev.plain) ? prev.plain.map(String) : (prev ? [] : [String(j.taken_by || "")])).filter((x: string) => /^go-[0-9a-f]{6,32}$/.test(x)))].slice(0, 20);
      return { ...t, handedOver: { at, ...how, bridge: me, plain, from: { device: j.device_id, bridge: j.taken_by, target: j.target_bridge ?? null }, ...(ok && ok.by ? { owner: { by: ok.by, at: ok.at, why: ok.why } } : {}) } }; })() };
  let qm = db.from("tally_post_jobs").update(upd).eq("id", j.id).eq("firm_id", firm).eq("status", "waiting").is("stop_reason", null).eq("device_id", j.device_id).eq("taken_by", j.taken_by);
  if (typeof j.row_version === "number") qm = qm.eq("row_version", j.row_version);
  const { data: moved, error } = await qm.select("id");
  return error || !Array.isArray(moved) || !moved.length ? null : at;
}
// the posting as handed to the bridge that took it over (posts_take's and handover_take's job): only what it may send (send)
// and the first computer's results kept as they are (keep); a 2.5.33 bridge then looks in its Tally for every entry it sends
// before every part (handover2533.go, resent2519.go)
async function handoverJob(j: any, payload: any, split: { send: string[]; keep: unknown[] }) {
  let released: unknown[] = [];
  { const { data: rel, error: relErr } = await db.from("tally_post_ids").select("entry_id, fincom_id, released_at, released_by, released_why").eq("job_id", j.id).eq("released_by", "owner");
    if (!relErr) released = (rel || []).filter((r: any) => r.released_at).map((r: any) => ({ id: r.entry_id || r.fincom_id, at: r.released_at, by: r.released_by, why: r.released_why })); }
  const resendOnly = Array.isArray(j.resend_only) ? j.resend_only.filter((x: unknown) => typeof x === "string" && x).slice(0, 5000) : [];
  return { id: j.id, company: j.company, payload, released, guid: String(j.company_guid).trim().toLowerCase(), ...(resendOnly.length ? { resendOnly } : {}),
    handover: { send: split.send, keep: split.keep } };
}
// posts_take, nothing of its own to take: a posting of another computer of the firm this bridge may take.
//   {ask}: the first computer put entries into the books with a Tally id FinCom knows: this bridge proves the books in its
//          Tally first (handover_take; a separate copy lacks them, an older copy still has a deleted one);
//   {job}: (next-any-computer) nothing to prove that way (the first computer put nothing into the books FinCom has a Tally
//          id for): moved to this bridge at once, every entry looked for in its Tally before it goes. Never for a posting
//          moved once before (that computer's Tally may have a record of it: the proof only)
async function handoverAsk(firm: string, dev: any, me: string, ver = ""): Promise<{ ask?: any; job?: any } | null> {
  for (const j of await handoverCandidates(firm, dev, me)) {
    // next-zero-exceptions: a posting whose entries need a newer bridge (a voucher type Tally numbers by hand) is never
    // offered to, nor taken at once by, an older one (before any ask of the owner or any move): a bridge that can, takes it
    if (!(await needsMet(j, ver))) continue;
    const gate = await handoverGate(firm, dev, me, j);
    if (gate.why) { await handoverNo(j, me, gate, firm); continue; }
    const rec = await handoverRecord(firm, j);
    const payload = rec && await handoverPayload(j);
    if (!rec || !payload) continue;
    const full = { ...j, payload };
    const cloud = await handoverCloud(firm, j, full, rec);
    const split = handoverSplitAny(full, rec.ids, rec.reg, cloud);
    if (!split.send.length) continue;   // nothing left to send: settled as it is
    // (review of next-any-computer, item 2) proven in this Tally whenever a proof can be made: the posting's own entries
    // posted with a Tally id, else the book's most recent FinCom vouchers (handoverProofFor). Moved at once with no proof
    // only when the place is the very same folder (copyVerdict "same", never moved before), or with the owner's word
    const own = handoverProof(full, rec.ids, rec.reg, rec.book);
    if (own.present.length) return { ask: { id: j.id, company: j.company, guid: String(j.company_guid).trim().toLowerCase(), proof: own } };
    const direct = gate.place === "same" && !timingOf(j).handedOver;
    if (!direct) {
      const bp = await handoverBookProof(firm, j.company);
      if (bp.present.length) {
        // (re-review 2, minor) kept with the posting, so handover_take judges against the very same set
        await handoverWrite(j, { timing: { ...timingOf(j), handoverProof: { bridge: me, at: new Date().toISOString(), proof: bp } } }, "book proof");
        return { ask: { id: j.id, company: j.company, guid: String(j.company_guid).trim().toLowerCase(), proof: bp } };
      }
      if (!ownerOk(j.timing, me, ["place"], Date.now(), j.taken_at)) { await handoverAskOwner(j, me, ["place"], "noproof"); continue; }
    }
    const at = await handoverMove(firm, dev, me, j, { taken: true, ...(direct ? { place: "same" } : { proof: "none" }), unconfirmed: split.unconfirmed.length, held: split.held.length }, HANDOVER_TAKEN(String(j.company || "the company")));
    if (!at) continue;
    console.log("tally-ingest: posting taken at once by another computer of the firm (nothing to prove)", j.id, me, split.send.length, "to send,", split.keep.length, "kept,", split.unconfirmed.length, "sent with no answer checked,", split.held.length, "held");
    return { job: await handoverJob(j, payload, split) };
  }
  return null;
}
// the beat (2.5.33 or later): a stuck posting this bridge could take over counts as one waiting, so it asks posts_take
// (looked for at most once every HANDOVER_BEAT_MS for a bridge); one only the owner may let go is asked of the owner here
async function handoverWaiting(firm: string, dev: any, me: string, ver = ""): Promise<number> {
  const key = pauseKey(dev.id, me), now = Date.now();
  if (now < (handoverBeatAt.get(key) ?? 0)) return 0;
  handoverBeatAt.set(key, now + HANDOVER_BEAT_MS);
  for (const j of await handoverCandidates(firm, dev, me)) {
    if (!(await needsMet(j, ver))) continue;   // (next-zero-exceptions) not one this bridge may take
    const gate = await handoverGate(firm, dev, me, j);
    if (!gate.why) return 1;
    await handoverNo(j, me, gate, firm);
  }
  return 0;
}
// ---------------------------------------------------------------- next-zero-exceptions: entries that need a newer bridge
// (vouchers[].needs, stamped by the page for a voucher type Tally numbers by hand: app/src/lib/zeroExcGlue.js). The owner's
// rule: if the bridge is off or Tally is not open, the entry stays in Ready to post with a reason; anyone's computer may
// post it. So a posting that needs a newer bridge is (1) never handed to an older one, nor (2) into a separate copy of the
// company: migration 248 checks both in the take itself (tally_post_take_for: the bridge's version from its beat, the
// link's data place), so nothing is skipped before nor handed back after; (3) says why (needsSay, words only); and (4) is
// taken by any bridge that can, once one has the linked books open (142's pick-up; needsTake for one whose bridge cannot
// take it: older, gone, or without the linked books, oldest first, every page; never one a bridge took before)
const NEEDS_PAGE = 200, NEEDS_MAX = 2000;
async function needsMet(j: any, ver: string): Promise<boolean> {
  const p = await handoverPayload(j), nd = p ? payloadNeeds(p) : "";
  return !nd || verAtLeast(ver, nd);
}
// the link of a company: its GUID and data place (null: not read, or no link)
async function linkOf(firm: string, company: string, memo: Map<string, any>): Promise<{ guid: string; loc: string } | null> {
  if (memo.has(company)) return memo.get(company);
  let out: { guid: string; loc: string } | null = null;
  const { data: tc, error: te } = await db.from("tally_companies").select("book_id").eq("firm_id", firm).eq("company", company).maybeSingle();
  if (!te && !(tc && tc.book_id)) out = { guid: "", loc: "" };
  else if (!te && tc && tc.book_id) {
    const { data: lk, error: le } = await db.from("tally_links").select("company_guid, data_loc").eq("firm_id", firm).eq("book_id", tc.book_id).eq("state", "linked").maybeSingle();
    if (!le) out = { guid: String((lk && lk.company_guid) || ""), loc: String((lk && lk.data_loc) || ""), firm } as any;
  }
  memo.set(company, out);
  return out;
}
// a bridge has the linked books open now: the company by the link's GUID (146's tally_bridge_serves) and, when the link
// knows one, its data place (tally_link_loc), as 142's tally_post_pickable_ok asks
// (a company with no link record: by its name, as 142's left join leaves it; a link read that failed: not known, no)
async function booksHere(devId: string, bridge: string, company: string, lk: { guid: string; loc: string } | null): Promise<boolean> {
  if (!lk) return false;
  const sv = await db.rpc("tally_bridge_serves", { p_device: devId, p_bridge: bridge, p_company: company, p_guid: lk.guid || null });
  if (sv.error || sv.data !== true) return false;
  if (!lk.loc) return true;
  return (await placeOf(lk, devId, bridge, company)) === "ok";
}
// (final review of 9c60e3a37, item 1) the linked data place as a bridge reads it, by migration 248's own rule
// (tally_post_place: "ok" | "copy" | "unconfirmed": a shared UNC folder from any computer, the link's folder on the
// computer key it was made from, renamed or not); a cloud without 248: the location itself, as 142 compares it
async function placeOf(lk: any, devId: string, bridge: string, company: string): Promise<string> {
  if (!lk || !lk.loc) return "ok";
  if (lk.firm && await has248()) {
    const r = await db.rpc("tally_post_place", { p_firm: lk.firm, p_company: company, p_device: devId, p_bridge: bridge });
    return r.error ? "" : String(r.data || "");
  }
  const lc = await db.rpc("tally_link_loc", { p_device: devId, p_bridge: bridge, p_company: company });
  return !lc.error && !!lc.data && String(lc.data.loc || "") === lk.loc ? "ok" : "unconfirmed";
}
// a bridge of the firm, of the version needed, heard within 3 minutes, with the linked books open (L2: then the posting's
// own words are the real reason, never "Needs FinCom Bridge")
async function capableOpen(firm: string, company: string, nv: string, lk: any, memo: Map<string, boolean>): Promise<boolean> {
  const k = company + "|" + nv;
  if (memo.has(k)) return memo.get(k) as boolean;
  let yes = false;
  const { data: ds } = await db.from("tally_devices").select("id, info, revoked").eq("firm_id", firm);
  for (const d of (ds || []) as any[]) {
    if (yes || !d || d.revoked) continue;
    const bs = (d.info && d.info.bridges) || {};
    for (const id of Object.keys(bs)) {
      const b = bs[id] || {};
      if (!/^go-[0-9a-f]{6,32}$/.test(id) || !verAtLeast(String(b.version || ""), nv) || Date.now() - (Date.parse(String(b.at || "")) || 0) > 180000) continue;
      if (await booksHere(d.id, id, company, lk)) { yes = true; break; }
    }
  }
  memo.set(k, yes);
  return yes;
}
// words only (never decides a take: migration 248's tally_post_take_for does): the waiting postings that need a newer
// bridge which this bridge's computer holds, or which it has the company open for (the firm's never-taken ones), say why
// (L2: the Needs words only when no bridge that can has the linked books open, else the real reason stays; L4: one this
// computer's bridge started: update the bridge there; the final review's item 4: "a separate copy" only when the company
// is open here from another data folder, never when it is simply not open: waitingWords says that). At most once a
// minute a bridge; a read that fails is logged and reported, and nothing else changes
const needsSayAt = new Map<string, number>();
async function needsSay(firm: string, dev: any, me: string, ver: string) {
  const key = pauseKey(dev.id, me), now = Date.now();
  if (now < (needsSayAt.get(key) ?? 0)) return;
  needsSayAt.set(key, now + WAIT_WORDS_MS);
  const links = new Map<string, any>(), open = new Map<string, boolean>(), seen = new Set<string>();
  try {
    for (const nv of NEEDS_VERSIONS) {
      for (let from = 0; from < NEEDS_MAX; from += NEEDS_PAGE) {
        const { data, error } = await db.from("tally_post_jobs").select("id, device_id, target_bridge, taken_by, first_taken_at, company, message, payload").eq("firm_id", firm).eq("status", "waiting")
          .contains("payload", { vouchers: [{ needs: nv }] }).or("device_id.eq." + dev.id + ",taken_by.is.null").order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + NEEDS_PAGE - 1);
        if (error) throw new Error("postings that need a newer bridge not read: " + String(error.message || "").slice(0, 200));
        const rows = (data || []) as any[];
        for (const x of rows) {
          if (!x || seen.has(String(x.id))) continue;
          seen.add(String(x.id));
          const nd = payloadNeeds(x.payload) || nv, c = String(x.company || ""), lk = await linkOf(firm, c, links);
          let w = "";
          if (!verAtLeast(ver, nd)) w = x.device_id === dev.id && x.taken_by && x.first_taken_at ? needsTakenWords(nd) : !(await capableOpen(firm, c, nd, lk, open)) ? needsWords(nd) : "";
          else if (x.device_id === dev.id && x.target_bridge === me && lk && lk.loc) {
            const sv = await db.rpc("tally_bridge_serves", { p_device: dev.id, p_bridge: me, p_company: c, p_guid: lk.guid || null });
            // ("a separate copy" only when this very computer opens another folder; another computer FinCom cannot confirm: said so)
            if (!sv.error && sv.data === true) { const pl = await placeOf(lk, dev.id, me, c); w = pl === "copy" ? copyWords(c) : pl === "unconfirmed" ? (await noFolder(dev.id, me, c) ? noFolderWords(c) : unconfirmedWords(c)) : ""; }
          }
          if (w && String(x.message || "") !== w) await db.from("tally_post_jobs").update({ message: w }).eq("id", x.id).eq("status", "waiting");
        }
        if (rows.length < NEEDS_PAGE) break;
      }
    }
  } catch (e) {
    console.error("tally-ingest: the words of postings that need a newer bridge not written", dev.id, String((e as Error)?.message || e).slice(0, 200));
    fail("needs words", e, "posts_take", firm);
  }
}
// a cloud without 248 only: the waiting postings that need a version this bridge does not have, its own computer's and the
// firm's never-taken ones, oldest first, put in p_skip; false: not known (a read failed, or more than the skip carries)
async function skipNeeds(firm: string, dev: any, ver: string, skip: string[]): Promise<boolean> {
  for (const nv of NEEDS_VERSIONS) {
    if (verAtLeast(ver, nv)) continue;
    for (let from = 0; from < NEEDS_MAX; from += NEEDS_PAGE) {
      const { data, error } = await db.from("tally_post_jobs").select("id").eq("firm_id", firm).eq("status", "waiting").contains("payload", { vouchers: [{ needs: nv }] })
        .or("device_id.eq." + dev.id + ",taken_by.is.null").order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + NEEDS_PAGE - 1);
      if (error) { console.error("tally-ingest: (no migration 248) postings that need a newer bridge not read; none handed out now", dev.id, String(error.message || "").slice(0, 200)); fail("needs skip", error, "posts_take", firm); return false; }
      for (const x of (data || []) as any[]) if (x && !skip.includes(String(x.id))) { if (skip.length >= 1000) return false; skip.push(String(x.id)); }
      if ((data || []).length < NEEDS_PAGE) break;
    }
  }
  return true;
}
// migration 248 there (its tally_post_needs_ok): looked for once an isolate; missing, said loudly (deploy 248 first).
// (248 reads the bridge's version from its last beat, so an update or a downgrade counts from its next beat: accepted)
let needs248: boolean | null = null;
// (248 review F2) kept only when known: true after an answer, false when the function is missing; any other error is
// not kept, and that call goes as without 248 (skipNeeds: fails closed)
async function has248(): Promise<boolean> {
  if (needs248 !== null) return needs248;
  const { error } = await db.rpc("tally_post_needs_ok", { p_job: "00000000-0000-0000-0000-000000000000", p_device: "00000000-0000-0000-0000-000000000000", p_bridge: "" });
  if (!error) return (needs248 = true);
  if (error.code === "PGRST202" || missingFn(String(error.message || ""))) {
    needs248 = false;
    console.error("tally-ingest: migration 248 not run: a posting whose entries need a newer FinCom Bridge is not kept from an older one (run 248)"); fail("migration 248", new Error("migration 248 not run"), "posts_take");
    return false;
  }
  console.error("tally-ingest: whether migration 248 is there not known now; this call keeps such postings from an older bridge itself", String(error.message || "").slice(0, 200));
  return false;
}
// the bridge reports no real folder for the company (Tally's "Data:"): its words say so
async function noFolder(devId: string, bridge: string, company: string): Promise<boolean> {
  const r = await db.rpc("tally_link_loc", { p_device: devId, p_bridge: bridge, p_company: company });
  return !r.error && !!r.data && !r.data.folder;
}
// (4): postings queued for a bridge that cannot take them (needsStuck), moved to this one when it may post them: it has
// the linked books open (booksHere) and no check waits on the posting. Oldest first, a page at a time, so a firm with many
// is never starved. One compare-and-set on what was read (still waiting, the same computer, bridge and taker): no posting
// is ever held by two bridges. Returns how many it could take (count only: the beat's posts) or moved (take)
async function needsTake(firm: string, dev: any, me: string, ver: string, take: boolean): Promise<number> {
  if (!NEEDS_VERSIONS.some((nv) => verAtLeast(ver, nv))) return 0;
  const seen = new Set<string>(), heardOf = new Map<string, any>(), links = new Map<string, any>(), mine = new Map<string, boolean>();
  let n = 0;
  for (const nv of NEEDS_VERSIONS) {
    if (!verAtLeast(ver, nv)) continue;
    for (let from = 0; from < NEEDS_MAX; from += NEEDS_PAGE) {
      const { data, error } = await db.from("tally_post_jobs").select("id, firm_id, device_id, target_bridge, company, status, taken_by, taken_at, first_taken_at, attempts, resend_only, checking, timing, payload")
        .eq("firm_id", firm).eq("status", "waiting").is("taken_by", null).is("first_taken_at", null).contains("payload", { vouchers: [{ needs: nv }] }).order("created_at", { ascending: true }).order("id", { ascending: true }).range(from, from + NEEDS_PAGE - 1);
      if (error) break;
      const rows = (data || []) as any[];
      for (const j of rows) {
        if (!j || seen.has(String(j.id)) || (j.target_bridge === me && j.device_id === dev.id)) continue;
        seen.add(String(j.id));
        if (!heardOf.has(j.device_id)) { const { data: d } = await db.from("tally_devices").select("id, info").eq("id", j.device_id).maybeSingle(); heardOf.set(j.device_id, d && d.info && d.info.bridges ? d.info.bridges : {}); }
        const c = String(j.company || ""), lk = await linkOf(firm, c, links);
        if (!lk) continue;
        if (!mine.has(c)) mine.set(c, await booksHere(dev.id, me, c, lk));
        if (!mine.get(c)) continue;
        const heard = heardOf.get(j.device_id)[j.target_bridge] || null;
        // (the bridge it names: asked whether it has the linked books only when it is new enough)
        const there = heard && heard.version && verAtLeast(String(heard.version), payloadNeeds(j.payload) || nv) ? await booksHere(j.device_id, j.target_bridge, c, lk) : false;
        if (!needsStuck(j, heard, ver, there)) continue;
        const { data: ck, error: ce } = await db.from("tally_post_checks").select("job_id").eq("job_id", j.id).limit(1);
        if ((ce && !missingRel(ce)) || (ck || []).length) continue;
        if (!take) { n++; continue; }
        // (never taken: taken_by, taken_at and first_taken_at all empty, so migration 228/248's take hands it to this bridge)
        const { data: mv, error: me2 } = await db.from("tally_post_jobs").update({ device_id: dev.id, target_bridge: me, message: "Moved to a computer of the firm whose FinCom Bridge numbers voucher types Tally numbers by hand and has the linked company open." })
          .eq("id", j.id).eq("status", "waiting").eq("device_id", j.device_id).eq("target_bridge", j.target_bridge).is("taken_by", null).is("taken_at", null).is("first_taken_at", null).select("id");
        if (!me2 && (mv || []).length) { console.log("tally-ingest: a posting that needs FinCom Bridge", payloadNeeds(j.payload), "moved from a bridge that cannot take it", j.id, me); n++; }
      }
      if (rows.length < NEEDS_PAGE) break;
    }
  }
  return n;
}
const needsBeatAt = new Map<string, number>();
async function needsWaiting(firm: string, dev: any, me: string, ver: string): Promise<number> {
  const key = pauseKey(dev.id, me), now = Date.now();
  if (now < (needsBeatAt.get(key) ?? 0)) return 0;
  needsBeatAt.set(key, now + HANDOVER_BEAT_MS);
  return await needsTake(firm, dev, me, ver, false);
}
// a posting this computer no longer holds because it moved to another computer of the firm: the words ("" when not)
async function handoverMovedWords(id: string, firm: string, devId: string, q?: (qb: any) => Promise<any>): Promise<string> {
  const qb = db.from("tally_post_jobs").select("device_id, timing").eq("id", id).eq("firm_id", firm).maybeSingle();
  const r: any = q ? await q(qb) : await qb;
  return !r.error && r.data && r.data.device_id !== devId && r.data.timing && r.data.timing.handedOver ? HANDOVER_GONE : "";
}
// next-posting-never-stuck (C1; the owner, 23-Nov-2026: "warnings say just 'Tally is closed'", no computer or Windows user
// named): a posting waiting for this bridge while its beat says Tally is closed, or the company is not open in its Tally,
// says so, instead of the requeue's 2-hour "restart FinCom Bridge on that computer" (migration 174) or resumePaused's
// "Carrying on". Words only (a compare-and-set on the words read): status, bridge and the rest unchanged. They start "Not
// posted yet: ", so migration 142/203's gate words replace them as before; once the company is open the bridge takes the
// posting and its own words follow. Read at most once a minute for a bridge (TALLY_WAIT_WORDS_MS shortens it on a test stand)
const WAIT_WORDS_MS = Math.max(1000, Number(Deno.env.get("TALLY_WAIT_WORDS_MS") || "") || 60000);
const waitWordsAt = new Map<string, number>();
const WAIT_TWO_H = "No word from the FinCom Bridge on this posting for 2 hours";
const waitWords = (state: "closed" | "notOpen", company: string) => (state === "closed" ? "Not posted yet: Tally is closed. Open Tally and " + company
  : "Not posted yet: " + company + " is not open in Tally. Open Tally and " + company) + ".";
const waitOwn = (m: string) => /^Not posted yet: (Tally is closed\. Open Tally and |.+ is not open in Tally\. Open Tally and ).+\.$/.test(m);
async function waitingWords(dev: any, bridge: string, entry: any) {
  if (!/^go-[0-9a-f]{6,32}$/.test(bridge)) return;
  const key = pauseKey(dev.id, bridge), now = Date.now();
  if (now < (waitWordsAt.get(key) ?? 0)) return;
  waitWordsAt.set(key, now + WAIT_WORDS_MS);
  const closed = String(entry?.tallyState || (entry?.tally ? "open" : "closed")) === "closed";
  const open = new Set(((Array.isArray(entry?.open) ? entry.open : []) as unknown[]).map((x) => String(x || "").trim().replace(/\s+/g, " ").toLowerCase()));
  // (review of 76d6c030e: this bridge's postings chosen in the query, before the limit: taken by it, or never taken and
  // meant for it; bridge is a checked go- id above)
  const { data, error } = await db.from("tally_post_jobs").select("id,company,message,taken_by,target_bridge,row_version").eq("device_id", dev.id).eq("status", "waiting").is("stop_reason", null)
    .or(`taken_by.eq.${bridge},and(taken_by.is.null,target_bridge.eq.${bridge})`).limit(50);
  if (error) { if (!missingRel(error)) console.error("tally-ingest: waiting postings' words not read", dev.id, String(error.message || "").slice(0, 200)); return; }
  for (const j of (data || []) as any[]) {
    if ((j.taken_by || j.target_bridge) !== bridge) continue;
    const m = String(j.message || ""), co = String(j.company || "").trim();
    if (!co || !(m.startsWith(WAIT_TWO_H) || m === POST_RESUMED || waitOwn(m))) continue;
    const st = closed ? "closed" : open.has(co.replace(/\s+/g, " ").toLowerCase()) ? "" : "notOpen";
    if (!st) continue;   // open there: the bridge takes it; its own words follow
    const words = s500(waitWords(st, co));
    if (words === m) continue;
    const { error: uErr } = await db.from("tally_post_jobs").update({ message: words }).eq("id", j.id).eq("device_id", dev.id).eq("status", "waiting").is("stop_reason", null).eq("message", m).select("id");
    if (uErr) console.log("tally-ingest: waiting posting's words not changed", j.id, String(uErr.message || "").slice(0, 160));
  }
}
// tally_post_count_for (migration 142); null on a cloud without it (asked again after 10 minutes) or on an error
let countMissing = 0;
async function countFor(dev: any, id: string, main: boolean): Promise<number | null> {
  if (Date.now() - countMissing < 600000) return null;
  const { data, error } = await db.rpc("tally_post_count_for", { p_device: dev.id, p_bridge: id, p_main: main });
  if (error) { if (error.code === "PGRST202" || missingFn(String(error.message || ""))) countMissing = Date.now(); return null; }
  return Number(data) || 0;
}
// migration 55 (the owner's decision B, 05-Oct-2026): the checks "Not in Tally - post again" asks of this bridge (its
// computer's postings that name it, or name none when it is the main one): the company, the entry and its voucher. A cloud
// without 55 (or any error): none, as before
async function checksFor(dev: any, id: string, main: boolean) {
  try {
    const { data, error } = await db.rpc("tally_post_checks_for", { p_device: dev.id, p_bridge: id, p_main: main });
    return !error && Array.isArray(data) ? data.slice(0, 20) : [];
  } catch (_) { return []; }
}


// FinCom Bridge 2.1.5's self-watch in its beat (plan item 10): the last request, the longest today (kind and
// milliseconds), how many took over 20 s and how many there were; and whether it stopped reading (by itself, or told to
// from FinCom). Known fields only, of the right kind, cut to length; anything else is not kept
function cleanReqs(r: any) {
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const int = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0));
  const one = (x: any) => x && typeof x === "object" && !Array.isArray(x) ? { kind: s(x.kind, 40), ms: int(x.ms, 3600000), at: s(x.at, 30) } : null;
  return { day: s(r.day, 10), last: one(r.last), longest: one(r.longest), over20: int(r.over20, 1e6), n: int(r.n, 1e9) };
}
// bridge 2.3.1 (the owner's last change): a request not answered in time and when the bridge tries again by itself
// (tallyRetry {words, at, next, tries}); the bridge never stops reading by itself any more. Kept on the bridge's entry and
// the beat for the Tally page's plain words; absent when the background requests go as normal (or an older bridge)
function cleanTallyRetry(x: any) {
  if (!x || typeof x !== "object" || typeof x.words !== "string" || !x.words.trim()) return null;
  const t = (v: unknown) => typeof v === "string" ? v.slice(0, 30) : "";
  return { words: x.words.slice(0, 200), at: t(x.at), next: t(x.next), tries: Math.max(0, Math.min(1e6, Math.floor(Number(x.tries) || 0))) };
}
// release-240 re-review M2-r: the beat's recorderWaitStarts, checked: a reason from a fixed set, a company of at most 200
// characters (only for "queue"), an ISO time; at most 50
const waitStartsOf = (b: any): { recorderWaitStarts?: { reason: string; company?: string; since: string }[] } => {
  if (!Array.isArray(b?.recorderWaitStarts)) return {};
  const out: { reason: string; company?: string; since: string }[] = [];
  for (const x of b.recorderWaitStarts as unknown[]) {
    if (out.length >= 50) break;
    if (!x || typeof x !== "object") continue;
    const e = x as Record<string, unknown>, reason = typeof e.reason === "string" ? e.reason : "", since = typeof e.since === "string" ? e.since : "";
    if (!["earlier", "blind", "queue"].includes(reason) || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(since)) continue;
    if (reason === "queue") {
      const company = typeof e.company === "string" ? e.company : "";
      if (!company || company.length > 200) continue;
      out.push({ reason, company, since });
    } else out.push({ reason, since });
  }
  return out.length ? { recorderWaitStarts: out } : {};
};
const tallyRetryOf = (b: any) => { const r = cleanTallyRetry(b?.tallyRetry); return r ? { tallyRetry: r } : {}; };
// 2.4.0 review MEDIUM (next-renumber): entries Tally may have renumbered that the bridge did not read again
// (renumberAlerts [{company, words, n, more, from, type, at}], the last 7 days, renumber.go): kept on the beat so FinCom
// shows each as a "Needs you" item ("Upload the Day Book from <date>"); absent when none (or an older bridge)
function cleanRenumberAlerts(x: any) {
  if (!Array.isArray(x)) return null;
  const t = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const out = x.filter((a: any) => a && typeof a === "object" && !Array.isArray(a) && t(a.company, 200).trim() && t(a.words, 300).trim()).slice(0, 20).map((a: any) => ({
    company: t(a.company, 200), words: noUploadAsk(t(a.words, 300), ""), n: Math.max(0, Math.min(1e6, Math.floor(Number(a.n)) || 0)), more: a.more === true,
    from: /^[0-9]{8}$/.test(String(a.from ?? "")) ? String(a.from) : "", type: t(a.type, 60), at: t(a.at, 30) }));
  return out.length ? out : null;
}
const renumberAlertsOf = (b: any) => { const r = cleanRenumberAlerts(b?.renumberAlerts); return r ? { renumberAlerts: r } : {}; };
function cleanReadStopped(x: any) {
  if (!x || typeof x !== "object" || !["self", "fincom"].includes(x.by)) return null;
  return { by: x.by as string, reason: typeof x.reason === "string" ? x.reason.slice(0, 300) : "", at: typeof x.at === "string" ? x.at.slice(0, 30) : "" };
}
const VERSION = /^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,4}$/;
const newer = (a: string, b: string) => { const x = a.split(".").map(Number), y = b.split(".").map(Number); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
// migration-35: what the beat tells this bridge about Stop reading / Resume (tally_read_stops) and the staged release
// (tally_bridge_releases), and the evidence of a pilot it records. out: added to the answer; info: added to the
// device's info (readStop for the app, readResumeSeen: the last resume passed to each bridge). Without the migration
// (its tables unknown), or if they cannot be read, nothing is said: the bridge keeps what it had
async function bridgeControl(dev: any, firm: string, me: { id: string; entry: any }, prevInfo: any) {
  const out: Record<string, unknown> = {}, info: Record<string, unknown> = {};
  try {
    const now = Date.now(), at = new Date(now).toISOString();
    // (next-speed: the owner's rollbacks asked with the other three, side by side; read only when the releases were)
    const [st, rs, rl, rbq] = await Promise.all([
      db.from("tally_read_stops").select("id, device_id, reason, stopped_at").eq("firm_id", firm).eq("action", "stop").is("cleared_at", null),
      // a resume is passed on for a week (a computer off for longer reads again when it comes back only if it was not stopped)
      db.from("tally_read_stops").select("id, device_id, stopped_at").eq("firm_id", firm).eq("action", "resume").gt("stopped_at", new Date(now - 7 * 86400000).toISOString()),
      db.from("tally_bridge_releases").select("*").eq("firm_id", firm),
      db.from("tally_bridge_rollbacks").select("version, set_at").eq("firm_id", firm).is("cleared_at", null)]);
    const mine = (r: any) => !r?.device_id || r.device_id === dev.id;
    if (!st.error && !rs.error) {
      // the newest stop for this computer or for all of the firm's
      const live = (st.data || []).filter(mine).sort((a: any, b: any) => Number(b.id) - Number(a.id))[0];
      const readStop = live ? { by: "fincom", reason: String(live.reason || "").slice(0, 300), at: String(live.stopped_at || "") } : null;
      out.readStop = readStop; info.readStop = readStop;
      // Resume pressed since this bridge last heard: readResume once (each bridge on the computer once)
      const seenAll = prevInfo?.readResumeSeen && typeof prevInfo.readResumeSeen === "object" ? prevInfo.readResumeSeen : {};
      const top = Math.max(0, ...(rs.data || []).filter(mine).map((r: any) => Number(r.id) || 0));
      if (top > (Number(seenAll[me.id]) || 0)) {
        if (!readStop) out.readResume = true;       // stopped again since: the stop stands
        const keep = Object.entries({ ...seenAll, [me.id]: top }).sort((a: any, b: any) => b[1] - a[1]).slice(0, 20);
        info.readResumeSeen = Object.fromEntries(keep);
      }
    }
    const rows = rl.error ? [] : (rl.data || []).filter((r: any) => VERSION.test(String(r?.version || "")));
    if (!rl.error) {
      // the owner's rule of 05-Oct-2026 (migration 54): no pilot, no approval. The newest version goes to every computer
      // by itself ({newest, allowed}: the newest on FinCom's signed list, latest.json; version: the newest a row names
      // that is not held, for an older bridge that needs one named), except the versions the firm's owner HELD or
      // withdrew (held); the owner's "Roll back to <version>" (tally_bridge_rollbacks, not cleared) instead names that
      // version as a rollback. A cloud without migration 54 (no tally_bridge_rollbacks): no rollback
      const blocked = (r: any) => !!(r.held_at || r.withdrawn_at);
      const held = [...new Set(rows.filter(blocked).map((r: any) => String(r.version)))].sort(newer);
      const free = rows.filter((r: any) => !blocked(r)).sort((a: any, b: any) => newer(b.version, a.version))[0];
      const rb = rbq.error ? null : (rbq.data || []).filter((x: any) => VERSION.test(String(x?.version || ""))).sort((a: any, b: any) => String(b.set_at || "").localeCompare(String(a.set_at || "")))[0];
      out.release = rb ? { version: rb.version, allowed: true, rollback: true } : { newest: true, allowed: true, held, ...(free ? { version: free.version } : {}) };
    }
    if (rows.length) {
      // the pilot computer beating on the version during its pilot: evidence for approval (at most one write each
      // 5 minutes), and a stop by itself on it (approval is then refused)
      const v = String(me.entry?.version || "");
      const pr = rows.find((r: any) => r.version === v && r.pilot_device === dev.id && r.pilot_started_at && !r.approved_at);
      if (pr) {
        const upd: Record<string, unknown> = {};
        if (!pr.pilot_seen_at || now - (Date.parse(pr.pilot_last_seen_at || "") || 0) >= 300000) {
          upd.pilot_last_seen_at = at; upd.pilot_beats = (Number(pr.pilot_beats) || 0) + 1;
          if (!pr.pilot_seen_at) upd.pilot_seen_at = at;
        }
        const self = me.entry?.readStopped;
        const since = Date.parse(self?.at || "");
        if (self?.by === "self" && !pr.pilot_self_stop && (isNaN(since) || since >= Date.parse(pr.pilot_started_at))) upd.pilot_self_stop = { reason: self.reason, at: self.at || at };
        // round 2 (migration-34): the pilot's allow-list state, whenever it changes (approval waits for measured)
        const al = me.entry?.allowlist;
        if (al && (pr.pilot_allowlist_measured !== al.measured || String(pr.pilot_allowlist_hash || "") !== al.hash)) { upd.pilot_allowlist_measured = al.measured; upd.pilot_allowlist_hash = al.hash; }
        if (Object.keys(upd).length) {
          const write = () => db.from("tally_bridge_releases").update(upd).eq("firm_id", firm).eq("version", v).eq("pilot_device", dev.id).is("approved_at", null);
          let { error } = await write();
          // a cloud with migration-35 but not 34 (no pilot_allowlist_* columns): the other evidence still written
          if (error && "pilot_allowlist_measured" in upd && /pilot_allowlist/i.test(error.message)) {
            delete upd.pilot_allowlist_measured; delete upd.pilot_allowlist_hash;
            if (Object.keys(upd).length) ({ error } = await write());
          }
          if (error) { fail("pilot_evidence", error); console.error("tally-ingest pilot evidence", error.message); }
        }
      }
    }
  } catch (e) { fail("bridge_control", e); console.error("tally-ingest bridge control", (e as Error).message); }
  return { out, info };
}
// migration 139 (the owner's requirement of 04-Nov-2026: an update never hangs a computer or anyone's Tally): the newest
// version's release is allowed only while the bridge is idle with Tally, at its own time to look for an update, and holds
// its computer's one slot of 10 minutes (tally_bridge_update_gate; server/tally-cloud/updategate.js). A cloud without
// 139 (or no gate version set): the release as before; any other error: not allowed this time (the bridge looks again
// at its next time)
async function gatedRelease(firm: string, dev: any, me: { id: string; entry: any }, prevInfo: any, beat: any, ug: any, posts: number, rel: any) {
  if (!rel || !rel.newest || rel.rollback) return rel;
  const now = Date.now(), win = checkWindow(ug, now);
  const busy = !beat ? "no beat" : posts > 0 ? "a posting or a check waits for this computer" : busyWhy(beat, ug, now);
  let why = busy || (win.at ? "" : "not its time to look for an update (next " + win.next + ")");
  try {
    if (!why && !win.known) {
      // its time not known: it gives way to another bridge of the computer near its own known time
      const [tg, ps] = await Promise.all([db.from("tally_bridge_update_target").select("version").eq("id", 1).maybeSingle(),
        db.from("tally_devices").select("id, info").eq("firm_id", firm).neq("id", dev.id)]);
      if (!tg.error && tg.data?.version && !ps.error) why = peerNear(ps.data || [], String(prevInfo?.computer || me.entry?.computer || ""), String(tg.data.version), now);
    }
    const { data, error } = await db.rpc("tally_bridge_update_gate", { p_firm: firm, p_device: dev.id, p_computer: String(me.entry?.computer || prevInfo?.computer || "").slice(0, 60),
      p_version: String(beat?.version || me.entry?.version || ""), p_ready: !why,
      p_why: why || (win.known ? "its time to look for an update (" + win.check + ")" : "its time to look not known: a 10-minute slot") });
    if (error) {
      if (/tally_bridge_update_gate|tally_bridge_update_target|PGRST202|42883|42P01|schema cache|does not exist/i.test(String(error.message) + " " + String((error as any).code || ""))) return rel;
      fail("update_gate", error); console.error("tally-ingest update gate", error.message);
      return { ...rel, allowed: false };
    }
    if (!data || typeof data !== "object" || (data as any).gate === false) return rel;
    return { ...rel, allowed: (data as any).allowed === true };
  } catch (e) { fail("update_gate", e); return { ...rel, allowed: false }; }
}
// a support pack (the bridge's log, or its install log) for FinCom support; readable only by the platform's admins
async function supportPack(firm: string, dev: any, body: any) {
  const zip = typeof body.zip === "string" ? b64bytes(body.zip) : new Uint8Array();
  if (!zip.length || zip.length > 9 * 1024 * 1024) return reply(413, { ok: false, error: "The support pack is empty or too large." });
  // at most five a day from one computer
  const today = new Date().toISOString().slice(0, 10);
  const { data: had } = await db.storage.from("tally-support").list(`${firm}/${dev.id}`, { limit: 100, search: today });
  if ((had || []).length >= 5) return reply(429, { ok: false, error: "This computer has sent five support packs today already; FinCom support has them." });
  const path = `${firm}/${dev.id}/${new Date().toISOString().replace(/[:.]/g, "-")}.zip`;
  const up = await db.storage.from("tally-support").upload(path, zip, { contentType: "application/zip" });
  if (up.error) throw new Error("storage: " + up.error.message);
  console.log("tally-ingest support pack", path, String(body.note || "").slice(0, 200));
  return reply(200, { ok: true, path });
}
// final review M3: {kind: "own_key", oldKey, bridge}: the bridge, given a new computer key by its member's FinCom page,
// moves its identity from the old key (shared with another Windows user's bridge) to the new one. The old key must be a
// key of the same firm, not removed, that FinCom knows; the database checks the rest (tally_bridge_own_key_move: the id
// bound to the old key under that Windows user, the new key made by a member within 15 minutes, nothing else on it)
// next-fix-bridge-rekey (staging 14-Dec-2026, NWS144 · NW144\Monu): "NW144\Monu" and "Monu" are one Windows login (one side
// may say no computer or domain); two with a domain each are the same only when equal; null when either is not said
function sameWinUser(a: unknown, b: unknown): boolean | null {
  const x = winUser(a), y = winUser(b);
  if (!x || !y) return null;
  if (x.includes("\\") && y.includes("\\")) return x === y;
  return x.split("\\").pop() === y.split("\\").pop();
}
async function ownKey(dev: any, firm: string, body: any) {
  const me = body?.bridge && typeof body.bridge === "object" ? body.bridge : {};
  const bid = String(me.id || ""), oldKey = String(body.oldKey || "").trim();
  if (!/^go-[0-9a-f]{6,32}$/.test(bid)) return reply(400, { ok: false, error: "Not a FinCom Bridge id." });
  if (!/^fcd_[0-9a-f]{48}$/.test(oldKey)) return reply(400, { ok: false, error: "The old computer key is missing." });
  const { data: old } = await db.from("tally_devices").select("id, firm_id, revoked, info").eq("key_hash", await sha256(oldKey)).maybeSingle();
  // migration 115 (the owner, 27-Oct-2026: the bridge follows the FinCom login using it): an old key of ANOTHER firm, with
  // a switch a member of this firm who may write asked for (tally_bridge_follow_ask): the old firm's binding released and
  // its key removed when no other bridge uses it (its data kept). Without 115, or not asked: refused as before
  if (old && !old.revoked && old.firm_id !== firm && old.id !== dev.id) {
    const { data, error } = await db.rpc("tally_bridge_follow_move", { p_bridge: bid, p_from: old.id, p_to: dev.id, p_user: String(me.user || "").slice(0, 120) });
    if (!error) { console.log("tally-ingest: bridge follows login", bid, old.id, "->", dev.id, JSON.stringify(data)); return reply(data && (data as any).ok === false ? 409 : 200, data); }
    if (error.code !== "PGRST202" && !missingFn(String(error.message || ""))) return reply(500, { ok: false, error: error.message });
  }
  if (!old || old.revoked || old.firm_id !== firm || old.id === dev.id) return reply(403, { ok: false, error: "Not moved: the old computer key is not a key of this firm that FinCom knows." });
  // next-fix-bridge-rekey: the Windows user FinCom has for this bridge on the old key (its hello or a heartbeat named it).
  // None yet: said as it is, never as "another Windows user's" (staging 14-Dec-2026: a key handed over 20 s after the first,
  // before any heartbeat, was refused as another user's for the very same login). The same login written another way
  // ("Monu" / "NW144\Monu"): the move is asked with the name FinCom has, so the database's check compares like with like
  const had = old?.info?.bridges && typeof old.info.bridges === "object" ? old.info.bridges[bid] : null;
  const hadUser = had && typeof had.user === "string" ? had.user : "";
  if (!winUser(hadUser)) return reply(409, { ok: false, moved: false, error: "Not moved: FinCom has not yet heard which Windows user this bridge works for on the old computer key; it is asked again when the bridge next connects." });
  // (review) written another way only on the SAME computer: "PC-OTHER\\madeup" on PC-OTHER is not "madeup" on PC-MADEUP
  const pc = (v: unknown) => String(v ?? "").trim().toLowerCase();
  const samePc = !!pc(had?.computer) && pc(had?.computer) === pc(me.computer);
  const asUser = winUser(hadUser) === winUser(me.user) || (samePc && sameWinUser(hadUser, me.user) === true) ? hadUser : String(me.user || "");
  const { data, error } = await db.rpc("tally_bridge_own_key_move", { p_bridge: bid, p_from: old.id, p_to: dev.id, p_user: asUser.slice(0, 120) });
  if (error) return (error.code === "PGRST202" || missingFn(String(error.message || ""))) ? reply(409, { ok: false, error: "FinCom's cloud is not ready for this yet (migration 54)." }) : reply(500, { ok: false, error: error.message });
  console.log("tally-ingest: own_key", bid, old.id, "->", dev.id, JSON.stringify(data));
  return reply(data && (data as any).ok === false ? 409 : 200, data);
}
// FinCom Bridge 2.5.16: {kind: "key_check", bridge: {id, user}}, read only, answered before the id is bound: whether this
// computer key already holds this bridge id (tally_bridge_ids, migration 54: bound to this computer) and, when its beat
// named a Windows user for it, the same user. {ok, known}. The service's first start of 2.5.16 asks it before it takes
// over the link to FinCom kept in its earlier settings; known: false and it is connected again by the person
async function keyCheck(dev: any, firm: string, body: any) {
  const me = body?.bridge && typeof body.bridge === "object" ? body.bridge : {};
  const bid = String(me.id || "");
  if (!/^go-[0-9a-f]{6,32}$/.test(bid)) return reply(400, { ok: false, error: "Not a FinCom Bridge id." });
  const { data, error } = await db.from("tally_bridge_ids").select("device_id").eq("bridge_id", bid).eq("firm_id", firm);
  if (error) return missingRel(error) ? reply(409, { ok: false, notReady: true, error: "FinCom's cloud is not ready for this yet (migration 54)." }) : busyReply();
  const bound = (data || []).some((r: any) => r.device_id === dev.id);
  const seen = dev?.info?.bridges && typeof dev.info.bridges === "object" ? dev.info.bridges[bid] : null;
  // (the security review of 2.5.16, L5) the same Windows user, as this key's beats recorded it for that id: none recorded
  // (or none said now) is not the same: the person connects FinCom again
  const sameUser = !!seen && !!seen.user && !!me.user && winUser(seen.user) === winUser(me.user);
  return reply(200, { ok: true, known: bound && sameUser });
}
// (L5) at most 30 key_check calls an hour for one computer key: counted in the database (auth_rate_hit, migration 112:
// one count across the function's running copies, the key's id hashed); where that is not there, in this running copy
const rateAt = new Map<string, number[]>();
async function rateOk(bucket: string, id: string, max: number) {
  try {
    const { data, error } = await db.rpc("auth_rate_hit", { p_bucket: bucket, p_key: await sha256(bucket + ":" + id), p_max: max, p_window_s: 3600 });
    if (!error) return data === true;
    console.log("tally-ingest " + bucket + ": the limit is counted in this running copy only:", String(error.message || "").slice(0, 200));
  } catch (e) { console.log("tally-ingest " + bucket + ": the limit is counted in this running copy only:", String((e as Error)?.message || e).slice(0, 200)); }
  const k = bucket + ":" + id, now = Date.now(), had = (rateAt.get(k) || []).filter((t) => now - t < 3600000);
  if (had.length >= max) { rateAt.set(k, had); return false; }
  had.push(now); rateAt.set(k, had);
  return true;
}
const keyCheckAllowed = (devId: string) => rateOk("tally-key-check", devId, 30);
// migration 269 (the download with its one-time code, F1/F2): a computer with no key yet trades the code in its file name
// for a computer key. No key or sign-in: at most 20 tries an hour from one address; the code itself is 128 bits, used once,
// 10 minutes (tally_install_token_claim). The answer never says whose firm it is
async function claimInstall(req: Request, b: any) {
  const ip = ((req.headers.get("x-forwarded-for") || "").split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "").slice(0, 64);
  if (!(await rateOk("tally-claim-install", ip || "none", 20))) return reply(429, { ok: false, error: "Too many tries from this network. Try again in an hour." });
  const { data, error } = await db.rpc("tally_install_token_claim", { p_token: String(b?.token || "").trim().toLowerCase().slice(0, 64), p_name: String(b?.name || "").replace(/[\u0000-\u001f\u007f<>"'`\\]/g, "").trim().slice(0, 60),
    p_info: { ip, version: String(b?.version || "").slice(0, 40) } });
  if (error) { fail("claim_install", error); console.error("tally-ingest claim_install", String(error.message || "").slice(0, 200)); return busyReply(); }
  if (!data || data.ok !== true) return reply(200, { ok: false, reason: String(data?.reason || "expired") });
  console.log("tally-ingest: a computer connected by its download", String(data.device_id || ""));
  return reply(200, { ok: true, key: data.key, url: URL.replace(/\/+$/, "") + "/functions/v1/tally-ingest" });
}
// migration 269 (F1, F5, F6): the download code, Disconnect, Reconnect, Reconnect all; as the person (their firm and role
// are checked by the functions too)
const CONNECT_FN: Record<string, string> = { mint_install: "tally_install_token_mint", pause: "tally_link_pause", resume: "tally_link_resume", resume_all: "tally_link_resume_all" };
async function connectCall(asUser: any, body: any) {
  const book = String(body?.book || "");
  if ((body.kind === "pause" || body.kind === "resume") && !/^[0-9a-f-]{36}$/i.test(book)) return reply(400, { ok: false, error: "Say which company." });
  const { data, error } = await asUser.rpc(CONNECT_FN[body.kind], body.kind === "pause" || body.kind === "resume" ? { p_book: book } : {});
  if (error) {
    if (error.code === "PGRST202" || missingFn(String(error.message || ""))) return reply(409, { ok: false, notReady: true, error: "FinCom's cloud is not ready for this yet (migration 269)." });
    return reply(error.code === "42501" ? 403 : 409, { ok: false, error: error.code === "42501" ? "Only the firm's owner or staff can do this." : String(error.message || "").slice(0, 300) });
  }
  // (this running copy's books remembered for the beats: asked afresh, so a Disconnect stops at once here; the database
  // hands nothing out for a disconnected book whatever another copy remembers: tally_period_next_paced, migration 269)
  if (body.kind !== "mint_install") { bookMemo.clear(); }
  return reply(200, { ok: true, ...(data && typeof data === "object" ? data : {}) });
}
// a bridge makes itself the main one (its menu: Switch to main bridge): from now on the others on this key do not post
async function makeMain(dev: any, id: string) {
  if (id === "v1") return reply(400, { ok: false, error: "Only FinCom Bridge 2.x can be made the main bridge from its menu." });
  const { error } = await db.from("tally_devices").update({ main_bridge: id, main_set_at: new Date().toISOString(), main_set_by: null }).eq("id", dev.id);
  if (error) return reply(409, { ok: false, error: /main_bridge/.test(error.message) ? "FinCom's cloud is not ready to choose a main bridge yet (migration-22)." : error.message });
  console.log("tally-ingest: main bridge", dev.id, id);
  return reply(200, { ok: true, main: id });
}

// posts_update's rules for an entry Tally accepted (used by posts_update and, 2.5.16, by shadowCall): see posts_update
const postFid = (v: string) => String(v || "").replace(/[^A-Za-z0-9]/g, "");
// migration 199 (next-fix-posttimeout, 18-Nov-2026): the entries of one report kept (results, items). It was 5000: a posting
// of more (the queue takes 8 MB, some 7,000 bills or 25,000 bank lines) had its later entries dropped from every report, so
// they stayed "waiting" for ever. 25000: the most one posting can hold
const POST_MAX = 25000;
// the first entry of a list for each id in letters and digits (what .find(fid(x.id) === a) gave), found once
const firstByFid = (list: any[]) => { const m = new Map<string, any>(); for (const x of list || []) { const k = postFid(x && x.id); if (!m.has(k)) m.set(k, x); } return m; };
// migration 199: a report's acceptances stamped in one call (tally_post_id_accept_many: each exactly as tally_post_id_accept or
// tally_post_id_accept_reply stamps it), in parts of 2000; a cloud without 199: null, and the caller stamps them one by one
async function stampMany(job: string, list: any[]): Promise<{ zero: string[] } | null> {
  const zero: string[] = [];
  for (let i = 0; i < list.length; i += 2000) {
    const { data, error } = await db.rpc("tally_post_id_accept_many", { p_job: job, p_list: list.slice(i, i + 2000) });
    if (error) {
      if (i === 0 && /tally_post_id_accept_many|could not find|does not exist|schema cache/i.test(String(error.message || ""))) return null;
      throw new Error(error.message);
    }
    for (const z of ((data as any)?.zero || [])) zero.push(String(z));
  }
  return { zero };
}
// migration 200 (the owner, 18-Nov-2026: a posting never stays held): a posting held for checking (done, checking) is settled
// by the evidence at once: read back in Tally -> posted; not seen by its bridge AND FinCom has read every change in Tally since
// -> released and sent again once (tally_post_settle_resend); else checked again by itself; contradictions named for a person.
// Best effort here (the cron runs it every minute too); a cloud without 200: null, nothing changes. The answer's register:
// the caller lets the posting register follow (its own statement)
let settleMissingAt = 0;
async function settleItself(job: string, where: string): Promise<any> {
  if (!job || (settleMissingAt && Date.now() - settleMissingAt < 600000)) return null;
  try {
    const { data, error } = await db.rpc("tally_post_settle_itself", { p_job: job });
    if (error) {
      if (error.code === "PGRST202" || missingFn(String(error.message || ""))) { settleMissingAt = Date.now(); return null; }
      fail("tally_post_settle_itself", error, where); console.error("tally-ingest " + where + ": tally_post_settle_itself", String(error.message || "").slice(0, 200)); return null;
    }
    settleMissingAt = 0;
    const out: any = data && typeof data === "object" ? { ...(data as any) } : data;
    // entries proven not in Tally: handed back to the bridge in their own call (the change of status runs the register's
    // trigger); refused or failing, the posting stays held and the cron hands them back on its next run
    if (out && out.resend === true) {
      const { data: rs, error: re } = await db.rpc("tally_post_settle_resend", { p_job: job });
      if (re) { fail("tally_post_settle_resend", re, where); console.error("tally-ingest " + where + ": tally_post_settle_resend", String(re.message || "").slice(0, 200)); }
      else if (rs && (rs as any).resent === true) { out.resent = true; out.status = "waiting"; }
    }
    return out;
  } catch (e) { console.error("tally-ingest " + where + ": tally_post_settle_itself", String((e as Error).message || "").slice(0, 200)); return null; }
}
const postAcceptedMsg = (m: string) => (/\b(CREATED|ALTERED)\b/i.test(m) && (/\b(LASTVCHID|VCHID|MASTERID|voucher(?: no\.?| number| id)?)\D{0,6}[1-9]\d*/i.test(m) || /\b(CREATED|ALTERED)\b\D{0,4}[1-9]\d*/i.test(m) || /cannot be found/i.test(m)))
  || /replied '(created|altered)'/i.test(m);
const postAcceptedRes = (r: any) => r.alreadySent === true || (!(r.refused === true && r.postOnly === true) && !(r.needsReview === true && r.accepted !== true)
  && !!(r.ok || r.accepted || r.held || r.created > 0 || r.altered > 0 || r.lastVchId || r.vchNumber || r.masterId || r.guid || postAcceptedMsg(r.message) || postAcceptedMsg(r.reason)));
const postBatchN = (r: any) => Math.floor(Number(r && r.batchN) || 0);
const postVchOf = (r: any) => r.alreadySent === true ? (postBatchN(r) === 1 ? String(r.vchId || "") : "")
  : postBatchN(r) > 1 ? String(r.vchId || "")     // an entry of a batch: its words name the request's LASTVCHID, not its own id
  : String(r.vchId || r.lastVchId || r.vchNumber || r.masterId || ((String(r.message || "") + " " + String(r.reason || "")).match(/\b(?:LASTVCHID|VCHID|MASTERID|voucher(?: no\.?| number)?)\D{0,6}([1-9]\d*)/i) || [])[1] || "");
// FinCom Bridge 2.5.16 (the 2.5.15 review's low): a posts_update from a bridge in test mode is refused, but only after the
// acceptances it reports for a posting of this firm are stamped (tally_post_id_accept), as posts_update does before
// every early answer: an entry Tally took is never freed and sent again because the bridge went to test mode
async function stampShadowAcceptances(firm: string, body: any) {
  const id = String(body?.id || "").slice(0, 64);
  if (!id) return;
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const rs = (Array.isArray(body.results) ? body.results : []).slice(0, POST_MAX).filter((r: any) => r && typeof r === "object" && s(r.id, 200)).map((r: any) => ({
    id: s(r.id, 200), ok: !!r.ok, accepted: !!r.accepted, held: !!r.held, alreadySent: !!r.alreadySent, refused: !!r.refused, postOnly: !!r.postOnly, needsReview: !!r.needsReview,
    created: Math.max(0, Math.floor(Number(r.created) || 0)), altered: Math.max(0, Math.floor(Number(r.altered) || 0)), lastVchId: s(r.lastVchId, 30), vchId: s(r.vchId, 30),
    vchNumber: s(r.vchNumber, 60), masterId: s(r.masterId, 30), guid: s(r.guid, 100), wrongCompany: s(r.wrongCompany, 200), message: s(r.message, 1000), reason: s(r.reason, 500), batchN: Math.max(0, Math.min(500, Math.floor(Number(r.batchN) || 0))) }));
  const acc = rs.filter(postAcceptedRes);
  if (!acc.length) return;
  const { data: fj } = await db.from("tally_post_jobs").select("firm_id").eq("id", id).maybeSingle();
  if (!fj || fj.firm_id !== firm) return;
  // migration 199: in one call; before it, one by one as before
  try { if (await stampMany(id, acc.map((r: any) => ({ id: postFid(r.id), vch: postVchOf(r) })))) return await postToBooks(firm, id, acc.map((r: any) => r.id), acc); }
  catch (e) { fail("tally_post_id_accept", e, "posts_update"); console.error("tally_post_id_accept_many (shadow)", (e as Error).message); return; }
  for (const r of acc) {
    const { error } = await db.rpc("tally_post_id_accept", { p_job: id, p_id: postFid(r.id), p_vch: postVchOf(r) });
    if (error && !/tally_post_id_accept|schema cache|does not exist/i.test(error.message)) { fail("tally_post_id_accept", error, "posts_update"); console.error("tally_post_id_accept (shadow)", error.message); }
  }
  await postToBooks(firm, id, acc.map((r: any) => r.id), acc);     // migration 251
}
// go-bridge: a call from FinCom Bridge 2.0.0 in test mode ("shadow"). It runs beside bridge 1.15.0 with the same computer
// key to be compared with it, so nothing it sends may change what 1.15.0 keeps:
//   - postings: never handed to it (only one bridge may ever post);
//   - heartbeat: noted apart (info.shadow), the device's own heartbeat, version and "Update now" left to 1.15.0;
//   - days: each compared with the day kept in the cloud (1.15.0's): same / differ / new; nothing stored;
//   - companies, ledgers, groups, state: answered, nothing stored.
async function shadowCall(dev: any, firm: string, body: any) {
  const kind = String(body.kind || "");
  if (kind === "posts_take" || kind === "posts_update" || kind === "post_check" || kind === "post_ok") {
    if (kind === "posts_take") await rescuePosts(dev);   // review M-B: a posting for this bridge before it went to test mode is not left waiting
    if (kind === "posts_update") await stampShadowAcceptances(firm, body);   // 2.5.16: its acceptances stamped first
    return reply(403, { ok: false, error: "A bridge in test mode does not post." });
  }
  if (kind === "support") return await supportPack(firm, dev, body);
  if (kind === "make_main") return await makeMain(dev, bridgeOf(dev, body, true).id);
  if (kind === "hello") {
    const { data: f } = await db.from("firms").select("name").eq("id", firm).maybeSingle();
    return reply(200, { ok: true, firm: f?.name || "", device: dev.name, shadow: true });
  }
  if (kind === "beat") {
    const s = (v: unknown, n = 80) => typeof v === "string" ? v.slice(0, n) : "";
    const shadow = { at: new Date().toISOString(), version: s(body.version, 40), tally: !!body.tally, updating: !!body.updating,
      open: (Array.isArray(body.open) ? body.open : []).slice(0, 50).map((x: unknown) => s(x, 200)) };
    // read and written together, so 1.15.0's own heartbeat in between is not lost
    const { data: cur } = await db.from("tally_devices").select("info").eq("id", dev.id).maybeSingle();
    const prev = (cur?.info && typeof cur.info === "object") ? cur.info : {};
    const me = bridgeOf(dev, body, true);
    // migration-35: Stop reading / Resume / release apply to a bridge in test mode too
    const ctl = await bridgeControl(dev, firm, me, prev);
    // migration 139: a bridge in test mode is never let through by the gate (no beat of its own is kept)
    if ((ctl.out as any).release) (ctl.out as any).release = await gatedRelease(firm, dev, me, prev, null, null, 0, (ctl.out as any).release);
    // a bridge 2.0.0 in test mode sends no name of its own: it is kept in info.shadow only, never in bridge 1.15.0's place
    const info = me.id === "v1" ? { ...prev, ...ctl.info, shadow } : { ...prev, ...ctl.info, shadow, bridges: bridgesWith(prev, me.id, me.entry) };
    await db.from("tally_devices").update({ info }).eq("id", dev.id);
    if (me.id !== "v1") await rescuePosts(dev);   // review M-B: a bridge now in test mode does not post: its postings are not left waiting
    const tok = dev.wake_token;
    const wake = tok ? { url: URL.replace(/^http/, "ws").replace(/\/+$/, "") + "/realtime/v1/websocket", key: ANON, topic: "tb-" + tok } : null;
    // made the main bridge on FinCom's Tally page: the bridge switches itself over (and 1.15.0 is refused postings already)
    return reply(200, { ok: true, updateNow: false, posts: 0, wake, shadow: true, makeMain: me.id !== "v1" && dev.main_bridge === me.id, ...ctl.out });
  }
  if (kind === "companies") {
    const { data: have } = await db.from("tally_companies").select("company, client_id").eq("firm_id", firm);
    const linked = new Map((have || []).map((r: any) => [r.company, !!r.client_id]));
    const links: Record<string, boolean> = {};
    for (const c of (Array.isArray(body.companies) ? body.companies : []).slice(0, 200)) { const raw = String(c?.name || "").slice(0, 300), n = coTrim(raw); if (n) { links[n] = !!linked.get(n); links[raw] = links[n]; } }
    return reply(200, { ok: true, links, shadow: true });
  }
  const book = await bookFor(firm, String(body.company || ""));
  if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
  if (kind === "days") {
    const done: string[] = [], same: string[] = [], differ: string[] = [], fresh: string[] = [], bad: { day: string; error: string }[] = [];
    for (const d of (Array.isArray(body.days) ? body.days : []).slice(0, 62) as any[]) {
      if (!isDay(d?.day)) continue;
      let text = "";
      try {
        if (typeof d.b64 === "string") text = new TextDecoder("utf-8").decode(b64bytes(d.b64));
        else text = (await gunzip(b64bytes(d.gz), MAX_DAY)).text;
      } catch (e) { bad.push({ day: d.day, error: String((e as Error)?.message || e).slice(0, 200) }); continue; }
      done.push(d.day);
      const { data: blob } = await db.storage.from("tally-days").download(`${firm}/${book}/${d.day.slice(0, 6)}/${d.day}.xml.gz`);
      if (!blob) { fresh.push(d.day); continue; }
      const kept = (await gunzip(new Uint8Array(await blob.arrayBuffer()), MAX_DAY)).text;
      (kept === text ? same : differ).push(d.day);
    }
    if (differ.length) console.log("tally-ingest shadow: days differ from the kept copy", book, differ.slice(0, 10).join(","));
    return reply(200, { ok: true, done, bad, same, differ, new: fresh, shadow: true });
  }
  return reply(200, { ok: true, shadow: true });
}
// go-bridge: the connection history of a computer for the last 24 hours (FinCom: Settings, Tally Bridge), worked out from
// its heartbeats: a gap of three missed beats or more (the bridge offline from - to), each change of Tally's state
// (open / busy / closed), and the companies opened and closed in Tally. Kept in tally_devices.info (no table of its own)
function beatHistory(prev: any, beat: any) {
  const now = Date.parse(beat.at), day = 24 * 3600 * 1000;
  const h = (Array.isArray(prev.history) ? prev.history : []).filter((e: any) => e && Date.parse(e.to || e.at) > now - day);
  const last = prev.beat && typeof prev.beat === "object" ? prev.beat : null;
  if (!last || !last.at) h.push({ kind: "bridge", state: "online", at: beat.at });
  else {
    const every = Math.max(10, Math.min(600, Number(last.every) || 60)) * 1000;
    if (now - Date.parse(last.at) > 3 * every + 30000) h.push({ kind: "bridge", state: "offline", at: last.at, to: beat.at });
    const was = last.tallyState || (last.tally ? "open" : "closed");
    if (was !== beat.tallyState) h.push({ kind: "tally", state: beat.tallyState, at: beat.at, was });
    const before = new Set(Array.isArray(last.open) ? last.open : []), nowOpen = new Set(beat.open);
    for (const c of nowOpen) if (!before.has(c)) h.push({ kind: "company", state: "open", name: c, at: beat.at });
    for (const c of before) if (!nowOpen.has(c)) h.push({ kind: "company", state: "closed", name: c, at: beat.at });
  }
  return h.slice(-300);
}
// migration 110 (next-link-record): the same company (its GUID) can be open in two data locations (a copied data folder
// keeps the GUID: docs/tally-72-proof.md); FinCom applies data only from the place the client's link record reads
// (tally_link_place_check: the first place after a link, or the one an owner chose). Data from another place: refused,
// kept as "the same company in two places" for a person to choose; nothing of it applied. A cloud without 110: as before
// next-fix-load: tally_link_place_check upserts its place row at every call; one answer per book, computer and bridge is
// kept UPLOAD_MEMO_MS on this copy (an owner's choice of place is followed within 30 s); errors are never kept
const placeMemo = new Map<string, { data: boolean; t: number }>();
async function placeCheck(firm: string, book: string, device: string, bridge: string): Promise<{ data: any; error: any }> {
  const k = [firm, book, device, bridge].join("|"), m = placeMemo.get(k);
  if (m && Date.now() - m.t < UPLOAD_MEMO_MS) return { data: m.data, error: null };
  const { data, error } = await db.rpc("tally_link_place_check", { p_firm: firm, p_book: book, p_device: device, p_bridge: bridge });
  if (!error && typeof data === "boolean") { if (placeMemo.size > 5000) placeMemo.clear(); placeMemo.set(k, { data, t: Date.now() }); }
  return { data, error };
}
// next-fix-load: last_seen written by this copy (per computer), beside the row's own: a call writes it once a minute at most
const seenMemo = new Map<string, number>();
function seenDue(dev: any, now = Date.now()) {
  const at = Math.max(Date.parse(String(dev?.last_seen || "")) || 0, seenMemo.get(String(dev?.id)) || 0);
  if (seenMemo.size > 5000) seenMemo.clear();
  return now - at >= SEEN_EVERY_MS;
}
async function otherPlace(firm: string, book: string, dev: any, body: any) {
  const { data, error } = await placeCheck(firm, book, dev.id, bridgeOf(dev, body, false).id);
  if (error || data !== false) return null;
  return { ok: false, otherPlace: true, error: "FinCom reads this company from another data location (the same company in two places). Nothing from here is applied until a person chooses on the Tally page." };
}
// migration 127 (the owner, 28-Oct-2026: "I don't want false alarms at all"): a place counts as a second place only once
// entries came from it; the latest day of these days with an entry in it is kept with the place (tally_link_place_seen).
// After the place check (which makes the place). A cloud without 127: nothing (the function is missing), never fails
async function lastEntryDay(daysIn: unknown): Promise<string> {
  return await latestEntryDay(daysIn, async (d: any) => typeof d.b64 === "string" ? new TextDecoder("utf-8").decode(b64bytes(d.b64)) : typeof d.gz === "string" ? (await gunzip(b64bytes(d.gz), MAX_DAY)).text : "");
}
async function placeSeen(firm: string, book: string, dev: any, body: any) {
  try {
    const d = await lastEntryDay(body?.days);
    if (!d) return;
    const { error } = await db.rpc("tally_link_place_seen", { p_firm: firm, p_book: book, p_device: dev.id, p_bridge: bridgeOf(dev, body, false).id, p_last: d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8) });
    if (error && !missingFn(String(error.message || "")) && error.code !== "PGRST202") console.error("tally-ingest tally_link_place_seen", String(error.message || "").slice(0, 200));
  } catch (e) { console.error("tally-ingest placeSeen", (e as Error).message); }
}
async function bookFor(firm: string, company: string) {
  // the name trimmed as the beat trims it (coTrim): the list holds it so, and the bridge may send Tally's chr(4) or spaces
  const { data, error } = await db.rpc("tally_book_for", { p_firm: firm, p_company: coTrim(company) });
  if (error) throw new Error(error.message);
  return data as string | null;
}

// a day's entries and lines as tally_ingest_day takes them. Ledger and party names are cleaned (migration-23: no line
// breaks; other spaces kept as Tally has them), as the masters are, so an entry meets its ledger's opening in every report
const dayVouchers = (r: any) => r.vouchers.map((v: any) => ({ guid: v.guid, alter: v.alter, type: v.type, no: v.no, party: cleanName(v.party), narr: v.narr, cancel: v.cancel, opt: v.opt, ...(v.nonAcc ? { nonAcc: v.nonAcc } : {}), gstin: v.gstin, pos: v.pos, ref: v.ref, refDate: v.refDate, cmp: v.cmp, fid: v.fid ?? null,   // fid (migration 37): the TDSDesk id from the full narration
  ...partA(v), ...(v.gst ? { gst: v.gst } : {}), ...(v.tdsx ? { tdsx: v.tdsx } : {}),   // bridge 2.4.2 (migration 72): the entry's GST type, only when the text carried it; 2.4.3 (migration 73): the TDS challan and references, likewise
  ...(Array.isArray(v.salpay) ? { salpay: v.salpay.slice(0, 5000).map((x: any) => ({ n: x.n, ledger: cleanName(String(x.ledger || "")), employee: cleanName(String(x.employee || "")), amt: x.amt, date: x.date })) } : {}) }));   // 2.4.4 (migration 74): the salary paid to each employee, only from an entry with bank details
// bridge 2.3.1 part A (migration 57): the rest of the entry, read by parse.js the same way on both paths (the days path and
// the recorder's entry body): the e-invoice and e-way bill, the items, cost centres, bank and TDS details, due dates given
// as dates, and the accuracy checks' plain words (none: []). Names cleaned as every other name. A voucher a parser without
// part A read (none of these keys) carries none of them: the database then keeps what it has (never blanked)
function partA(v: any): Record<string, unknown> {
  if (!Array.isArray(v?.items)) return {};
  const nm = (x: any) => ({ ...x, ledger: cleanName(String(x.ledger || "")) });
  return { irn: v.irn || "", ackNo: v.ackNo || "", ackDate: v.ackDate || "", eway: v.eway || "",
    items: v.items.map((x: any) => ({ ...x, item: cleanName(String(x.item || "")) })), costs: (v.costs || []).map(nm), banks: (v.banks || []).map(nm),
    tds: (v.tds || []).map((x: any) => ({ ...nm(x), party: cleanName(String(x.party || "")) })), dues: (v.dues || []).map(nm), checks: Array.isArray(v.checks) ? v.checks : [] };
}
const dayLines = (r: any) => r.lines.map((l: any[]) => [l[0], cleanName(l[1]), ...l.slice(2)]);
// a list of [name, parent] (ledgers or groups) with the names cleaned (migration-23); "Primary" as a parent is none. Two
// that are one once cleaned are kept once: the one with a parent, else the one already clean
function cleanPairs(list: unknown, max: number) {
  const by = new Map<string, { n: string; p: string; clean: boolean }>();
  for (const x of (Array.isArray(list) ? list : []).slice(0, max) as any[]) {
    const raw = String(x?.[0] || "").slice(0, 300), n = cleanName(raw), p = cleanName(String(x?.[1] || "").slice(0, 300)).replace(/^\W*Primary$/i, "");
    if (!n) continue;
    const had = by.get(n), clean = raw === n;
    if (!had || (!had.p && p) || (!!had.p === !!p && clean && !had.clean)) by.set(n, { n, p, clean });
  }
  return Array.from(by.values()).map((x) => [x.n, x.p]);
}
// FinCom Bridge 2.1.4 (rebuilt): the lease on a company and the rewind guard (migration-32-sync-safety). A cloud without
// the migration answers as before: no lease (the bridge goes on as it did), no guard
const notReady = (m: string) => /tally_lease|tally_sync_guard|does not exist|schema cache/i.test(m);
async function bridgeSafety(dev: any, firm: string, body: any) {
  const book = await bookFor(firm, String(body.company || ""));
  if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
  const me = bridgeOf(dev, body, false);
  if (body.kind === "lease_take") {
    const ttl = Math.max(30, Math.min(900, Math.floor(Number(body.ttl) || 120)));
    const args = { p_firm: firm, p_book: book, p_holder: me.id, p_device: dev.id, p_ttl: ttl, p_info: { computer: me.entry.computer, user: me.entry.user, version: me.entry.version } };
    // migration 55 (decision D): the lease's purpose (post / read): a posting finding a read records "want to post", the
    // reader yields on its renewal; a bridge that says none (older), or a cloud without 55: the 6-argument call as before
    const purpose = body.purpose === "post" || body.purpose === "read" ? body.purpose : null;
    let { data, error } = purpose ? await db.rpc("tally_lease_take", { ...args, p_purpose: purpose }) : await db.rpc("tally_lease_take", args);
    if (error && purpose && (error.code === "PGRST202" || missingFn(String(error.message || "")))) ({ data, error } = await db.rpc("tally_lease_take", args));
    if (error) return notReady(error.message) ? reply(200, { ok: true, noLease: true }) : reply(500, { ok: false, error: error.message });
    return reply(200, data);
  }
  if (body.kind === "lease_release") {
    const { data, error } = await db.rpc("tally_lease_release", { p_firm: firm, p_book: book, p_holder: me.id });
    if (error) return notReady(error.message) ? reply(200, { ok: true, noLease: true }) : reply(500, { ok: false, error: error.message });
    return reply(200, data);
  }
  // read_guard
  const n = (v: unknown) => v == null || v === "" || isNaN(Number(v)) ? null : Math.max(0, Math.floor(Number(v)));
  const { data, error } = await db.rpc("tally_sync_guard", { p_firm: firm, p_book: book, p_guid: String(body.guid || "").slice(0, 100) || null,
    p_alter: n(body.alter), p_count: n(body.count), p_device: dev.id, p_bridge: me.id });
  if (error) return notReady(error.message) ? reply(200, { ok: true, state: "ok", noGuard: true }) : reply(500, { ok: false, error: error.message });
  return reply(200, data);
}
// FinCom Bridge 2.1.4 (02-Oct-2026): the plain ledger list read by Update now (and after a posting with a new ledger,
// and when a bill's ledger chooser asks for it). Applied without removing anything and without touching entries:
//   rows [guid, masterId, alterId, name, group, storedOpening, gstin, pan, openingChanged]: a ledger not in the copy is
//     added with its stored opening; one there (by its Tally GUID, else by name) takes its group, GSTIN, PAN, GUID and
//     AlterID; its opening only when Tally's stored opening changed since the bridge last read it (openingChanged)
//   renamed [guid, from, to]: the row renamed (found by GUID, else by the old name), the old name kept in before_clean
//     (migration-31: {renamed: [{from, at}]}); the row's entries take the new name when the bridge sends their days
//     again. A row with the new name already there: the old row is marked deleted, the other takes the GUID
//   seen [guid]: the GUIDs the bridge read in this batch (migration-34): counted on the round first, stamped on the rows
//     after the upsert (migration-36: so a first round stamps rows that had no GUID yet); on the last batch the cloud
//     marks the live rows with a GUID the round did not see (tally_ledgers_mark_gone), never removed
//   deleted [guid, name]: ignored for marking (counted in deletedIgnored; a bridge before the seen contract)
//   groups [name, parent]: upserted (none removed)
// Without migration-32 (no tally_guid / deleted_at): renames by name, nothing fails. Without migration-34: nothing
// is marked, said in the notes. Without migration-31: renames without the history.
const ledgerListAt = new Map<string, number[]>();
function ledgerListAllowed(devId: string) {
  const now = Date.now(), had = (ledgerListAt.get(devId) || []).filter((t) => now - t < 60000);
  if (had.length >= 60) { ledgerListAt.set(devId, had); return false; }
  had.push(now); ledgerListAt.set(devId, had);
  return true;
}
const colCache = new Map<string, { ok: boolean; at: number }>();
async function hasCols(table: string, cols: string) {
  const k = table + ":" + cols, c = colCache.get(k);
  if (c && Date.now() - c.at < 300000) return c.ok;
  const { error } = await db.from(table).select(cols).limit(1);
  const ok = !error;
  colCache.set(k, { ok, at: Date.now() });
  return ok;
}
async function selectIn(cols: string, book: string, field: string, vals: string[]) {
  const out: any[] = [];
  for (let i = 0; i < vals.length; i += 150) {
    const { data, error } = await db.from("tally_ledgers").select(cols).eq("book_id", book).in(field, vals.slice(i, i + 150));
    if (error) throw new Error(error.message);
    out.push(...(data || []));
  }
  return out;
}
// bridge 2.3.1 (parts A and B): the party's deductee type (TDSDEDUCTEETYPE, a ledger master field; the owner asked for it
// with the TDS details) is the 11th column of a ledger_list / ledger_changes row, kept in tally_ledgers.tds_deductee_type
// (migration 57: text, not null, default ''). Absent (a row of 10 columns): left as it is; "" clears it
const DTYPE = "tds_deductee_type";
function deducteeType(l: any): string | null {
  return Array.isArray(l) && l.length > 10 ? String(l[10] ?? "").trim().slice(0, 100) : null;
}
// bridge 2.4.3 (migration 73): a ledger's TDS settings are the 12th, 13th and 14th columns of a ledger_list / ledger_changes
// row: the nature of payment (TDSRATENAME), the special rate ("" : none) and the lower-deduction certificates ([[nature,
// from, to, section, certificate, rate, limit]]). Absent (a row of 11 columns: a bridge before 2.4.3, or a row a 2.4.2
// round left in its outbox): left as they are; sent blank: as Tally has them
const TDSCOLS = "tds_nature, tds_special_rate, tds_ldc";
function ledTds(l: any): { tds_nature: string; tds_special_rate: string; tds_ldc: string[][] } | null {
  if (!Array.isArray(l) || l.length < 14) return null;
  const ldc = (Array.isArray(l[13]) ? l[13] : []).slice(0, 50).filter((c: any) => Array.isArray(c))
    .map((c: any) => [0, 1, 2, 3, 4, 5, 6].map((i) => { const v = String(c[i] ?? "").slice(0, i === 0 ? 200 : 60).trim(); return (i === 1 || i === 2) ? d8(v) : v; }));   // (review 243 L3) from, to as yyyymmdd
  return { tds_nature: String(l[11] ?? "").trim().slice(0, 200), tds_special_rate: String(l[12] ?? "").trim().slice(0, 20), tds_ldc: ldc };
}
// bridge 2.4.4 (migration 74): a pay head's PAYTYPE, PAYSTATTYPE, ITCOMPONENT and FORPAYROLL are the 15th to 18th columns of a
// ledger_list / ledger_changes row ("Not Applicable" sent as ""; FORPAYROLL "Yes" or ""). Absent (a row of 14 columns: a
// bridge before 2.4.4, or a row a 2.4.3 round left in its outbox): left as they are; sent blank: as Tally has them
const PAYCOLS = "pay_type, pay_stat_type, it_component, for_payroll";
function ledPay(l: any): { pay_type: string; pay_stat_type: string; it_component: string; for_payroll: boolean } | null {
  if (!Array.isArray(l) || l.length < 18) return null;
  const t = (v: unknown) => String(v ?? "").replace(/[\x00-\x1f\x7f]/g, "").trim().slice(0, 100);
  return { pay_type: t(l[14]), pay_stat_type: t(l[15]).replace(/^not applicable$/i, ""), it_component: t(l[16]), for_payroll: /^yes$/i.test(t(l[17])) };
}
// the ledgers upserted; refused for want of 57's column (the cloud's update out before 57 ran, the column check cached):
// the same rows again without it, and the check remembered as "not there"; likewise 73's columns
async function upsertLedgers(rows: Record<string, unknown>[]) {
  let { error } = await db.from("tally_ledgers").upsert(rows, { onConflict: "book_id,name" });
  if (error && rows.some((r) => "pay_type" in r) && /pay_type|pay_stat_type|it_component|for_payroll/.test(String(error.message || ""))) {
    colCache.set("tally_ledgers:" + PAYCOLS, { ok: false, at: Date.now() });
    rows = rows.map(({ pay_type: _a, pay_stat_type: _b, it_component: _c, for_payroll: _d, ...r }) => r);
    ({ error } = await db.from("tally_ledgers").upsert(rows, { onConflict: "book_id,name" }));
  }
  if (error && rows.some((r) => "tds_nature" in r) && /tds_nature|tds_special_rate|tds_ldc/.test(String(error.message || ""))) {
    colCache.set("tally_ledgers:" + TDSCOLS, { ok: false, at: Date.now() });
    ({ error } = await db.from("tally_ledgers").upsert(rows.map(({ tds_nature: _a, tds_special_rate: _b, tds_ldc: _c, ...r }) => r), { onConflict: "book_id,name" }));
  }
  if (error && rows.some((r) => DTYPE in r) && String(error.message || "").includes(DTYPE)) {
    colCache.set("tally_ledgers:" + DTYPE, { ok: false, at: Date.now() });
    ({ error } = await db.from("tally_ledgers").upsert(rows.map(({ [DTYPE]: _drop, tds_nature: _a, tds_special_rate: _b, tds_ldc: _c, ...r }) => r), { onConflict: "book_id,name" }));
  }
  return error;
}
// Migration 130 (bridge 2.5.0, the owner's decision of 30-Oct-2026): the openings' guards. A bridge that read the ledgers
// with no period sent each ledger's opening as at the Gateway's CURRENT period (book 3d36a836); 2.5.0 reads them with the
// books' first year as the period and says so (openingsAt, yyyymmdd). (a) after a complete round, a trial-balance list or
// a trial balance uploaded as opening balances: when the book's openings would not add up to nil (beyond Rs 1), the stored
// stay, the incoming are held (tally_openings_held) and one alert says so; (c) a book whose stored openings tie takes
// changed openings only from a dated round: an undated round (a bridge before 2.5.0) never changes them. Without
// migration 130 (the function deployed before the file ran) everything goes as before, said in the notes
const OPEN_SRC = { round: "the bridge's ledger read", changes: "the bridge's ledger changes" };
const has130 = () => hasCols("tally_openings_held", "id, stage, openings_at");
const openingsAtOf = (b: any) => isDay(b?.openingsAt) ? iso(String(b.openingsAt)) : null;
async function openingsCandidate(book: string, rows: [string, number][]) {
  const { data, error } = await db.rpc("tally_openings_candidate", { p_book: book, p_rows: rows });
  if (error) throw new Error(error.message);
  return data as { stored: number; nonzero: number; storedTies: boolean; candidate: number; candidateTies: boolean; changed: number };
}
async function openingsHold(book: string, source: string, round: string | null, at: string | null, rows: [string, number][], stage: "held" | "kept", diff: number) {
  const { data, error } = await db.rpc("tally_openings_hold", { p_book: book, p_source: source, p_round: round, p_openings_at: at, p_rows: rows, p_stage: stage, p_diff: diff });
  if (error) throw new Error(error.message);
  return data;
}
const inrText = (n: number) => { const a = Math.abs(Math.round(n * 100) / 100), [i, d] = a.toFixed(2).split("."); const g = i.length > 3 ? i.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," + i.slice(-3) : i; return g + "." + d + (n < 0 ? " Dr" : n > 0 ? " Cr" : ""); };
// next-masters-progress: the words of an empty ledger list (the answer's notes, the round's note; the Tally page reads them)
const EMPTY_LIST_NOTE = "Tally gave an empty list for this company";
async function applyLedgerList(firm: string, book: string, body: any, dev?: any, me?: { id: string; entry: any }) {
  const s = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  const m32 = await hasCols("tally_ledgers", "tally_guid, alter_id, deleted_at");
  const m31 = await hasCols("tally_ledgers", "before_clean");
  const m28 = await hasCols("tally_ledgers", "gstin, pan");
  const m40 = await hasCols("tally_ledgers", "state");            // migration 40: Tally's LEDSTATENAME (the bridge's 10th column)
  const m57 = await hasCols("tally_ledgers", DTYPE);              // migration 57: the party's deductee type (the 11th column, 2.3.1)
  const m73 = await hasCols("tally_ledgers", TDSCOLS);            // migration 73: the TDS settings (the 12th to 14th columns, 2.4.3)
  const m74 = await hasCols("tally_ledgers", PAYCOLS);            // migration 74: the pay-head fields (the 15th to 18th columns, 2.4.4)
  const notes: string[] = [];
  const out = { ok: true, ledgers: 0, added: 0, renamed: 0, deleted: 0, deletesHeld: 0, deletedIgnored: 0, groups: 0, round: "", notes };
  const now = new Date().toISOString();
  const cols = "name, parent" + (m32 ? ", tally_guid, deleted_at" : "") + (m31 ? ", before_clean" : "");
  // the rows: one per clean name
  const seen = new Set<string>();
  const rows = (Array.isArray(body.ledgers) ? body.ledgers : []).slice(0, 5000).map((l: any) => ({
    guid: s(l?.[0], 100).trim(), alter: Math.max(0, Math.floor(Number(l?.[2]) || 0)), name: cleanName(s(l?.[3], 300)),
    parent: cleanName(s(l?.[4], 300)).replace(/^\W*Primary$/i, ""), open: Math.round(amt(l?.[5]) * 100) / 100,
    gstin: s(l?.[6], 15).trim().toUpperCase(), pan: s(l?.[7], 10).trim().toUpperCase(), oc: !!Number(l?.[8]), state: s(l?.[9], 60).trim(), dtype: deducteeType(l), tds: ledTds(l), pay: ledPay(l) }))
    .filter((r: any) => r.name && !seen.has(r.name) && seen.add(r.name));
  out.ledgers = rows.length;
  // 0. migration-34: this call is one batch of a read of the whole list (round); the bridge says whether the read is
  // complete, how many GUIDs it read in the round (rowsRead) and which it read in this batch (seen, passed as sent:
  // the cloud adds the batches up against rowsRead). The batch is recorded first; the answer tells whether
  // migration-34 is there (m34): then renames go through its function, never direct updates
  const round = s(body.round, 80).trim();
  const complete = body.complete === true;
  const rowsRead = body.rowsRead === null || body.rowsRead === undefined || body.rowsRead === "" || !Number.isFinite(Number(body.rowsRead)) ? null : Math.max(0, Math.floor(Number(body.rowsRead)));
  const seenIn = (Array.isArray(body.seen) ? body.seen : []).slice(0, 50000).map((g: any) => s(g, 100).trim());
  let m34: boolean | null = null;
  let roundSeen: number | null = null;     // the GUIDs the round has delivered so far (tally_ledger_round_batch's seen)
  const missing34 = (e: any) => !!e && /could not find|does not exist|schema cache|tally_ledger_round_batch|tally_ledgers_mark_gone|tally_ledger_rename/i.test(String(e.message || ""));
  if (round) {
    const { data: rb, error } = await db.rpc("tally_ledger_round_batch", { p_book: book, p_round: round, p_rows: rows.length, p_rows_read: rowsRead, p_complete: complete, p_device: dev?.id ?? null, p_bridge: me?.id ?? null, p_seen: seenIn });
    if (error && missing34(error)) { m34 = false; notes.push("round not recorded: migration-34 (tally_ledger_rounds) is not applied"); }
    else if (error) throw new Error(error.message);
    else { m34 = true; out.round = round; const n = Number(rb?.seen); if (rb && Number.isFinite(n) && n >= 0) roundSeen = Math.floor(n); }
  }
  // 1. groups (added or changed; none removed), and every group's parent for the chains
  const grpIn = cleanPairs(body.groups, 20000);
  for (let i = 0; i < grpIn.length; i += 1000) {
    const { error } = await db.from("tally_groups").upsert(grpIn.slice(i, i + 1000).map((g: any) => ({ book_id: book, firm_id: firm, name: g[0], parent: g[1] })), { onConflict: "book_id,name" });
    if (error) throw new Error(error.message);
  }
  out.groups = grpIn.length;
  // 1b. bridge 2.4.3 (migration 73): the natures of payment, added or brought up to date by their Tally GUID (none removed)
  if (Array.isArray(body.natures) && body.natures.length) {
    const nat = body.natures.slice(0, 2000).filter((x: any) => Array.isArray(x)).map((x: any) => [s(x[0], 100).trim(), Math.max(0, Math.floor(Number(x[1]) || 0)), Math.max(0, Math.floor(Number(x[2]) || 0)),
      cleanName(s(x[3], 200)), (Array.isArray(x[4]) ? x[4] : []).slice(0, 20).filter((c: any) => Array.isArray(c)).map((c: any) => [0, 1, 2, 3, 4, 5, 6, 7].map((i) => i === 0 ? d8(s(c[i], 30)) : s(c[i], 30).trim()))]);   // (review 243 L3) APPLICABLEFROM as yyyymmdd
    const { data, error } = await db.rpc("tally_ingest_natures", { p_book: book, p_natures: nat });
    if (error && (["PGRST202", "42883"].includes(String(error.code || "")) || /could not find the function public\.tally_ingest_natures/i.test(String(error.message || "")))) notes.push("natures of payment not kept: migration 73 is not applied");
    else if (error) throw new Error(error.message);
    else (out as any).natures = Math.max(0, Math.floor(Number(data) || 0));
  }
  const { data: allG, error: eg } = await db.from("tally_groups").select("name, parent").eq("book_id", book);
  if (eg) throw new Error(eg.message);
  // group names met whatever their capitals (Tally names the group "Cash-in-hand"; migration-33)
  const up = new Map((allG || []).map((g: any) => [String(g.name).toLowerCase(), g.parent || ""]));
  const chain = (p: string) => { const c: string[] = []; while (p && c.length < 30 && !c.some((x) => x.toLowerCase() === p.toLowerCase())) { c.push(p); p = up.get(p.toLowerCase()) || ""; } return c; };
  // a row renamed (or, the new name being taken by another row, marked deleted and its GUID left to that row)
  const history = (row: any, entry: Record<string, unknown>) => {
    const b = row?.before_clean && typeof row.before_clean === "object" ? row.before_clean : {};
    return { ...b, renamed: [...(Array.isArray(b.renamed) ? b.renamed : []), entry].slice(-20) };
  };
  const rename = async (guid: string, from: string, to: string) => {
    // migration-34: by GUID in SQL (refused with a note when the new name is another GUID's; merged when it is a row
    // with no GUID, the guard keeping a row with entries); the old way only on a cloud without it
    if (m34 !== false) {
      const { data, error } = await db.rpc("tally_ledger_rename", { p_book: book, p_guid: guid || null, p_from: from, p_to: to });
      if (!error) {
        m34 = true;
        if (data?.renamed || data?.merged) out.renamed++;
        if (data?.refused || data?.merged) notes.push(String(data.note || "").slice(0, 300));
        return;
      }
      if (/trial balance|rolled back/i.test(String(error.message || ""))) {
        // migration-36: the rename was rolled back (the trial balance would not tie, or the book's does not); said,
        // the batch goes on, and the next round asks again (the GUID is still under the old name)
        notes.push(("rename " + from + " -> " + to + " not made: " + String(error.message || "")).slice(0, 300));
        if (!renameRefused(error)) fail("ledger_rename", error); console.log("tally-ingest ledger_list: rename rolled back", book, from, "->", to, String(error.message || "").slice(0, 200));
        return;
      }
      if (!missing34(error)) throw new Error(error.message);
      m34 = false;
    }
    let row: any = null;
    if (m32 && guid) row = (await selectIn(cols, book, "tally_guid", [guid]))[0] || null;
    if (!row && from) row = (await selectIn(cols, book, "name", [from])).find((r: any) => !m32 || !r.tally_guid || r.tally_guid === guid) || null;
    if (!row || row.name === to) return;
    const other = (await selectIn(cols, book, "name", [to]))[0];
    if (other) {
      if (!m32 || (other.tally_guid && other.tally_guid !== guid)) { notes.push("rename " + row.name + " -> " + to + ": that name is another ledger's; left"); return; }
      const upd: Record<string, unknown> = { deleted_at: now, tally_guid: null };
      if (m31) upd.before_clean = history(row, { from: row.name, to, at: now, merged: true, guid });
      const { error } = await db.from("tally_ledgers").update(upd).eq("book_id", book).eq("name", row.name);
      if (error) throw new Error(error.message);
    } else {
      const upd: Record<string, unknown> = { name: to };
      if (m31) upd.before_clean = history(row, { from: row.name, at: now });
      const { error } = await db.from("tally_ledgers").update(upd).eq("book_id", book).eq("name", row.name);
      if (error) throw new Error(error.message);
    }
    out.renamed++;
  };
  // 2. renames first, so the rows below meet their ledger under its new name
  const ren = (Array.isArray(body.renamed) ? body.renamed : []).slice(0, 5000)
    .map((x: any) => ({ guid: s(x?.[0], 100).trim(), from: cleanName(s(x?.[1], 300)), to: cleanName(s(x?.[2], 300)) })).filter((r: any) => r.from && r.to && r.from !== r.to);
  for (const r of ren) await rename(r.guid, r.from, r.to);
  // 3. the rows (made above)
  if (m32) {
    // a GUID the copy holds under another name: a rename the bridge did not send (its first list, or an older copy)
    const byGuid = await selectIn(cols, book, "tally_guid", rows.map((r: any) => r.guid).filter(Boolean));
    const want = new Map(rows.map((r: any) => [r.guid, r.name]));
    for (const g of byGuid) if (want.get(g.tally_guid) && want.get(g.tally_guid) !== g.name) await rename(g.tally_guid, g.name, want.get(g.tally_guid) as string);
  }
  // a GUID still held by another row (a rename that could not be made): not given to a second row
  const owner = new Map<string, string>(m32 ? (await selectIn(cols, book, "tally_guid", rows.map((r: any) => r.guid).filter(Boolean))).map((g: any) => [g.tally_guid, g.name]) : []);
  const have = new Map((await selectIn(cols, book, "name", rows.map((r: any) => r.name))).map((r: any) => [r.name, r]));
  const base = (r: any) => {
    const c = chain(r.parent);
    const o: Record<string, unknown> = { book_id: book, firm_id: firm, name: r.name, parent: r.parent, chain: c, primary_group: c.length ? c[c.length - 1] : "" };
    if (m28) { o.gstin = r.gstin || null; o.pan = r.pan || null; }
    if (m40 && r.state) o.state = r.state;      // absent or empty: left as it is
    if (m57 && r.dtype !== null) o[DTYPE] = r.dtype;   // 2.3.1: sent (blank too): as Tally has it; absent: left as it is
    if (m73 && r.tds) Object.assign(o, r.tds);          // 2.4.3: likewise the TDS settings
    if (m74 && r.pay) Object.assign(o, r.pay);          // 2.4.4: likewise the pay-head fields
    if (m32) { o.tally_guid = r.guid && (!owner.has(r.guid) || owner.get(r.guid) === r.name) ? r.guid : null; o.alter_id = r.alter; o.deleted_at = null; }
    return o;
  };
  // migration 130: the openings go through the guards: this batch's are staged (a dated round's every row, an undated one's
  // new ledgers and changed openings, as before) and settled on the round's last batch; a new ledger waits at nil until then
  const g130 = await has130();
  const openingsAt = openingsAtOf(body);
  const stRound = round || ("single-" + crypto.randomUUID());
  // 30-Oct-2026 (book 3d36a836): 2.5.0 read the openings as at the Tally company's own books-from (1-Apr-2024) while
  // FinCom's copy of the book begins later (1-Apr-2025): openings as at another day are never taken (they would leave
  // out the year between); the stored stay, said in the notes, until a read as at the copy's own first day
  let openDateWrong = false;
  // bridge 2.5.13: no first day known anywhere (FinCom's book has none, Tally gives no BOOKSFROM): the ledgers come without
  // their openings (openingsUnknown, the bridge's words in openingsWhy): no opening is staged, settled or written from it
  const openUnknown = body?.openingsUnknown === true;
  if (openUnknown) { openDateWrong = true; notes.push("openings not taken: " + (typeof body?.openingsWhy === "string" && body.openingsWhy.trim() ? body.openingsWhy.trim().slice(0, 200) : "the books' first day is not known")); }
  if (g130 && openingsAt && !openUnknown) {
    const { data: bk } = await db.from("tally_books").select("from_date").eq("book_id", book).maybeSingle();
    const from = bk?.from_date ? String(bk.from_date).slice(0, 10) : null;
    if (from && from !== openingsAt) { openDateWrong = true; notes.push("openings as at " + openingsAt + " not taken: FinCom's books of this company begin on " + from + "; the stored openings stay"); }
  }
  if (g130 && !openDateWrong) {
    const cands = rows.filter((r: any) => openingsAt || !have.has(r.name) || r.oc).map((r: any) => [r.name, r.open] as [string, number]);
    if (cands.length) {
      const { error } = await db.rpc("tally_openings_stage", { p_book: book, p_round: stRound, p_source: OPEN_SRC.round, p_openings_at: openingsAt, p_rows: cands });
      if (error) throw new Error(error.message);
    }
  } else if (openingsAt && !g130) notes.push("openings as at " + openingsAt + " taken without the guards: migration 130 is not applied");
  const fresh = rows.filter((r: any) => !have.has(r.name)).map((r: any) => ({ ...base(r), open: g130 || openUnknown ? 0 : r.open, open_sent: g130 || openUnknown ? 0 : r.open }));
  const opened = g130 || openUnknown ? [] : rows.filter((r: any) => have.has(r.name) && r.oc).map((r: any) => ({ ...base(r), open: r.open, open_sent: r.open }));
  const plain = rows.filter((r: any) => have.has(r.name) && (g130 || openUnknown || !r.oc)).map(base);
  for (const set of [fresh, opened, plain]) {
    for (let i = 0; i < set.length; i += 1000) {
      const error = await upsertLedgers(set.slice(i, i + 1000));
      if (error) throw new Error(error.message);
    }
  }
  out.added = fresh.length;
  await endStaleAliases(book, rows);     // review H2: the full ledger list proves aliases stale too (migration 59)
  // 3b. migration-36: the GUIDs this batch read are stamped on the rows NOW, after the upsert (which gave a row its GUID
  // when it had none): a first round on a copy whose rows had no GUID yet stamps every row, so the last batch's
  // tally_ledgers_mark_gone finds nothing unseen and logs no 'held' burst. Before 36, tally_ledger_round_batch stamped
  // before the upsert and missed them all. A cloud with 34 but not 36: the batch stamped as before, said in the notes
  if (round && m34 !== false && seenIn.length) {
    const { error } = await db.rpc("tally_ledger_round_seen", { p_book: book, p_round: round, p_seen: seenIn });
    if (error && /tally_ledger_round_seen|could not find|does not exist|schema cache/i.test(String(error.message || ""))) notes.push("seen stamped by the batch before the upsert: migration-36 (tally_ledger_round_seen) is not applied");
    else if (error) throw new Error(error.message);
  }
  // 4. deletions: marked, never removed, and only by tally_ledgers_mark_gone(book, round) on the last batch of a round
  // (migration-34): the cloud marks the live ledgers with a GUID the round did not see, when the round is complete and
  // every batch arrived, within the bulk limit, each row past the guard. The bridge's deleted list is ignored for
  // marking (an older bridge, or sent alongside): counted and said. Without migration-34, or with no round id (a
  // bridge before 2.1.5), nothing is marked; the next complete round decides by itself
  const del = (Array.isArray(body.deleted) ? body.deleted : []).slice(0, 50000);
  if (del.length) {
    out.deletedIgnored = del.length;
    notes.push("the deleted list (" + del.length + ") is ignored: marking goes by the GUIDs the round saw");
    console.log("tally-ingest ledger_list: deleted list ignored", book, del.length);
  }
  const noMark = (why: string) => { notes.push("nothing marked: " + why); console.log("tally-ingest ledger_list: nothing marked", book, why); };
  if (m34 === false) noMark("migration-34 not applied (tally_ledgers_mark_gone)");
  else if (!round) noMark("the bridge sent no round id (bridge before 2.1.5)");
  else if (body.last === true) {
    const { data, error } = await db.rpc("tally_ledgers_mark_gone", { p_book: book, p_round: round });
    if (error && missing34(error)) { m34 = false; noMark("migration-34 not applied (tally_ledgers_mark_gone)"); }
    else if (error) throw new Error(error.message);
    else {
      out.deleted = Math.max(0, Math.floor(Number(data?.marked) || 0));
      out.deletesHeld = Math.max(0, Math.floor(Number(data?.held) || 0));
      if (data?.note) notes.push("round " + round + ": " + String(data.note).slice(0, 300));
      // migration 131: too many missing at once are not marked; they wait "to confirm" (one alert in the bell and on the
      // Tally page: Confirm / Keep). Said in the reply (toConfirm: the hold) and the log, so the bridge's round is not
      // taken as having marked them
      if (data?.pending) {
        (out as Record<string, unknown>).toConfirm = String(data.pending).slice(0, 40);
        console.log("tally-ingest ledger_list: held to confirm", book, round, out.deletesHeld);
      }
    }
  }
  // migration 130: the round's openings settled on its last batch (a complete round; a call with no round at once):
  // taken when they add up to nil and the round may change them; else held, with one alert, or kept
  if (g130 && !openDateWrong && (!round || (body.last === true && complete))) {
    const { data, error } = await db.rpc("tally_openings_settle", { p_book: book, p_round: stRound, p_source: OPEN_SRC.round, p_openings_at: openingsAt });
    if (error) throw new Error(error.message);
    (out as any).openings = data?.settled ?? null;
    if (data?.settled === "held") notes.push("openings held: they do not add up to nil (" + inrText(Number(data.difference) || 0) + "); the stored openings stay");
    if (data?.settled === "kept") notes.push("openings kept: an undated read never changes openings that add up to nil");
  }
  // round 64: the list's time on the book (tally_books.ledgers_at), as the trial balance's "ledgers" call sets it, on the
  // last batch of a round (or a call with no round, a bridge before 2.1.5): the app sees that the ledgers came (Ledgers.watch,
  // Connect Tally's step 5)
  // next-masters-progress: a last batch with no ledger rows, no GUIDs seen (this batch and the round) and no groups is an
  // empty list (Tally answered for another company, or for none): it is never taken as the company's masters having
  // come, so ledgers_at stays; the answer and the round say so (tally_ledger_rounds.note, which the Tally page reads)
  const final = body.last === true || !round;
  const empty = final && !rows.length && !grpIn.length && !seenIn.length && !(Number(rowsRead) > 0) && !(Number(roundSeen) > 0);
  if (empty) {
    notes.push(EMPTY_LIST_NOTE);
    (out as Record<string, unknown>).empty = true;
    console.log("tally-ingest ledger_list: an empty list", book, round);
    if (round && m34) {
      const { error } = await db.from("tally_ledger_rounds").update({ note: EMPTY_LIST_NOTE + "; ledgers_at not set" }).eq("book_id", book).eq("round_id", round);
      if (error) notes.push("the round's note not kept: " + String(error.message || "").slice(0, 160));
    }
  } else if (final) {
    const { error } = await db.from("tally_books").update({ ledgers_at: now }).eq("book_id", book);
    if (error) notes.push("ledgers_at not set: " + String(error.message || "").slice(0, 160));
  }
  // next-masters-progress (the owner: "reading masters does not have progress bar"): every batch of a round is the ledgers'
  // progress for the Tally page, whichever read sent it (Update now, the nightly run, Import ledgers): the GUIDs delivered
  // so far of the round's rowsRead, done on the last batch. A round the bridge itself reports (Import ledgers, 2.4.5's
  // ledger_progress) is never put back: tally_ledger_progress_save keeps a done round done and never lowers its count
  if (round) {
    const read = empty ? 0 : roundSeen !== null ? roundSeen : final ? rowsRead : null;
    if (read !== null) {
      const of = empty ? 0 : Math.max(read, rowsRead ?? 0);
      const { error } = await db.rpc("tally_ledger_progress_save", { p_book: book, p_round: round.slice(0, 64), p_read: Math.min(read, 10000000), p_of: Math.min(of, 10000000), p_done: final && (complete || empty), p_device: dev?.id ?? null });
      if (error && !missingFn(String(error.message || ""))) notes.push("progress not kept: " + String(error.message || "").slice(0, 160));
    }
  }
  // 5. the year's openings worked out again (a ledger added, an opening or a group changed)
  if (fresh.length || opened.length || body.last) {
    const { error } = await db.rpc("tally_year_openings", { p_book: book });
    if (error) notes.push("year openings: " + error.message);
  }
  if (!m31 && out.renamed) notes.push("renamed without the old name kept: migration-31 (before_clean) is not applied");
  console.log("tally-ingest ledger_list", book, JSON.stringify({ ...out, notes: notes.slice(0, 5) }));
  return reply(200, out);
}
// ---------------------------------------------------------------------------------------------------------------------
// FinCom Bridge 2.4.5 (ROUND 102; the owner's decisions of 21-Oct-2026; migration 98): older entries ONLY for a period the
// person chose in FinCom (Books › From Tally, or Connect Tally after step 6): a financial year, or Apr-Sep / Oct-Mar once
// the year is counted at more than 20,000 vouchers; never a blanket fetch. The cloud holds the queue: each beat's answer
// names at most 3 days (tally_period_next per open company of this computer, its GUID the beat's, else the book's). Nothing
// while the computer's reading is paused in the tray or stopped (by the bridge or from FinCom). A cloud without 98: said
// once, nothing listed, the beat as before
let periodMissing = 0;
// review 245 R2: null (the key left out of the answer: the bridge keeps what it reads) when it could not be worked out; a
// list, empty when paused, stopped or done (the bridge then stops at once)
// ROUND 103 (the owner's decision of 21-Oct-2026, evening): outside the computer's office hours (India's time; from
// period_night_from to period_night_to, and all Sunday when period_night_sunday; 20:00-08:00 and Sunday by default, the
// owner's per computer on the Tally page, migration 98) up to 30 days an answer, else 3. The same hour twice: no night hours
function periodNightNow(dev: any, now = Date.now()): boolean {
  const ist = new Date(now + 5.5 * 3600e3), h = ist.getUTCHours(), sun = ist.getUTCDay() === 0;
  const hr = (v: unknown, d: number) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= 23 ? n : d; };
  const from = hr(dev?.period_night_from, 20), to = hr(dev?.period_night_to, 8), sunday = dev?.period_night_sunday === undefined || dev?.period_night_sunday === null ? true : dev.period_night_sunday === true;
  if (sunday && sun) return true;
  if (from === to) return false;
  return from < to ? h >= from && h < to : h >= from || h < to;
}
// review 245 R15 (L5): the lists of days a computer is handed, at most one every PERIOD_LIST_MIN_MS (the bridge's early night
// beat is its own setting; the cloud keeps its own limit): false when this computer was handed one a moment ago (the key
// is then left out: the bridge keeps what it reads). A database without tally_period_gate (an earlier copy of 98): true;
// any other fault: false (nothing listed this beat)
const PERIOD_LIST_MIN_MS = 5000;
async function periodGate(device: string): Promise<boolean> {
  try {
    const { data, error } = await db.rpc("tally_period_gate", { p_device: device, p_min_ms: PERIOD_LIST_MIN_MS });
    if (error) {
      if (missingFn(String(error.message || ""))) return true;
      fail("period_gate", error);
      return false;
    }
    return data === true;
  } catch (e) {
    fail("period_gate", e);
    return false;
  }
}
// migration 133: a cloud without it says nothing of the upload check (asked again after 10 minutes)
let checkMissing = 0;
// migration 135: a cloud without it hands the check's days out by 133's tally_check_next (asked again after 10 minutes)
let openMissing = 0;
// a split of a day being checked: Tally's six standard voucher types (the check's days carry no list of the book's own)
const CHECK_TYPES = ["Sales", "Purchase", "Receipt", "Payment", "Journal", "Contra"];
const chosenOf = (d: any) => typeof d?.chosenAt === "string" && !isNaN(Date.parse(d.chosenAt)) ? { chosenAt: d.chosenAt.slice(0, 60) } : {};
// FinCom Bridge 2.5.1 (book 3d36a836, 30-Oct-2026): FinCom's first day of the book of each company the beat says open in
// Tally (tally_books.from_date as yyyymmdd; "" when FinCom has none yet; next-book-start: set when it has none, or a wanted earlier day, bookStartFromState), {company: day}; at most 200 companies. The
// bridge dates its three ledger requests (FinComLedgers, FinComLedgerChanges, FinComLedgerByName) from it when it is on
// or after Tally's own books-from, and from Tally's BOOKSFROM only when FinCom has none: a Tally whose books begin a year
// before FinCom's copy never sends openings as at that earlier day. Review of 2.5.1: (R1, as review 245 R3) a computer
// whose company of that name has another GUID than the book's recorded one (a restored or test copy) is answered "";
// one whose beat carries no GUID yet, for a book with a recorded GUID, is left out (the bridge keeps the day it has);
// (R2) the books' days and GUIDs read in one query each, both at once, each book's kept five minutes. null when no open
// company is linked
const fromMemo = new Map<string, { d: string; g: string; t: number }>();
async function booksFromFor(firm: string, body: any): Promise<Record<string, string> | null> {
  const open = new Map<string, string>();
  for (const c of (Array.isArray(body?.companies) ? body.companies : []).slice(0, 200) as any[]) {
    const name = typeof c?.name === "string" ? c.name.trim().slice(0, 200) : "";
    if (name && c?.open === true && !open.has(name)) open.set(name, typeof c?.guid === "string" ? c.guid.trim().slice(0, 100).toLowerCase() : "");
  }
  // review round 3: the books looked up 20 at a time (bookForBeat, memoised five minutes); an open company with no book
  // (not linked, or no longer) is answered "" (the bridge forgets a day it held for it)
  const bookOf = new Map<string, string>(), none: string[] = [];
  const names = [...open.keys()];
  for (let i = 0; i < names.length; i += 20) {
    const part = names.slice(i, i + 20);
    const got = await Promise.all(part.map(async (name) => { try { return await bookForBeat(firm, name); } catch { return undefined; } }));
    part.forEach((name, k) => { const b = got[k]; if (b) bookOf.set(name, b); else if (b === null) none.push(name); });
  }
  if (!bookOf.size && !none.length) return null;
  const now = Date.now();
  const ask = [...new Set(bookOf.values())].filter((b) => { const m = fromMemo.get(b); return !m || now - m.t >= 300000; });
  if (ask.length) {
    const [{ data: bk, error }, { data: cur, error: ce }] = await Promise.all([
      db.from("tally_books").select("book_id, from_date, state").in("book_id", ask),
      db.from("tally_sync_cursor").select("book_id, company_guid").in("book_id", ask)]);
    if (error || ce) { console.log("tally-ingest beat: the books' first days not read:", String((error || ce)?.message || "").slice(0, 160)); return null; }   // left out: the bridge keeps the day it has
    const dayOf = new Map<string, string>(), guidOf = new Map<string, string>();
    for (const r of (bk || []) as any[]) {
      const f = r?.from_date ? String(r.from_date).slice(0, 10) : "";
      // next-book-start: a wanted earlier day (tally_books.state.fincomWant, bookStartFromState) in place of the start
      dayOf.set(String(r.book_id), /^\d{4}-\d{2}-\d{2}$/.test(f) ? booksFromDay(f, r?.state && typeof r.state === "object" ? String(r.state.fincomWant || "") : "") : "");
    }
    for (const r of (cur || []) as any[]) { const g = typeof r?.company_guid === "string" ? r.company_guid.trim().toLowerCase() : ""; if (g) guidOf.set(String(r.book_id), g); }
    if (fromMemo.size > 5000) fromMemo.clear();
    for (const b of ask) fromMemo.set(b, { d: dayOf.get(b) ?? "", g: guidOf.get(b) ?? "", t: now });
  }
  const out: Record<string, string> = {};
  for (const name of none) out[name] = "";
  for (const [name, book] of bookOf) {
    const m = fromMemo.get(book), beatGuid = open.get(name) || "";
    if (!m) continue;
    if (m.g && !beatGuid) continue;                    // the computer's company not known by its GUID yet: left out
    out[name] = m.g && beatGuid !== m.g ? "" : m.d;    // another company of that name: "", never the book's day
  }
  return Object.keys(out).length ? out : null;
}
// next-link-follow (migration 146): claim {dev, bridge, shared}: a company in shared (served by this bridge with others,
// tally_read_serving) gets its days by claim (tally_days_claim: 98's and 135's own order and rules, the days another
// bridge holds left out, the rest held for this bridge 5 minutes): two bridges read different days of one book at once
let daysClaimMissing = 0;
let heldFrontMissing = 0, heldHeadsMissing = 0;     // migration 158 (tally_held_front / tally_held_delete_by_heads) not applied
let gapFrontMissing = 0;                             // migration 160 (tally_gap_front) not applied
let dayRetryMissing = 0;                             // migration 197 (tally_period_retry_days / tally_period_day_stop) not applied
// bridge 2.5.16 (migration 197): a book's days held for their 24 hours after Tally was too slow for them (yyyymmdd); none
// when 197 is not applied (asked again after 10 minutes) or the read fails
async function dayRetryHeld(book: string): Promise<Set<string>> {
  const out = new Set<string>();
  if (Date.now() - dayRetryMissing < 600000) return out;
  try {
    const { data, error } = await db.rpc("tally_period_retry_days", { p_book: book });
    if (error) { if (missingFn(String(error.message || ""))) dayRetryMissing = Date.now(); return out; }
    for (const d of Array.isArray(data) ? data : []) if (isDay(String(d))) out.add(String(d));
  } catch { /* none held then */ }
  return out;
}
let gapIdleMissing = 0;                              // migration 182 (tally_gap_front with p_idle) not applied
// next-fix-gap-after-post (the owner, 13-Nov-2026: reads may go while people work, as long as nobody feels them): a light
// read is handed out only when the beat shows the bridge's typing gate quiet and FinCom saw no typing for 5 s, or 60 s when
// the bridge's last request took more than 0.3 s (reqs.last.ms); never while reading is paused or Tally is busy. Typing, as
// today's bridge says it: a day refused for it (pickups [{company, state: "refused", code: "typing", at}], pickack.go; a
// refusal older than 2 minutes is stale: the bridge keeps it up to 30), and a run waiting for it (keepWait.reason
// "userInTally", cleared when the run goes on). An older-entries day's waiting words ("someone is working in Tally",
// daypull.go) stay until that company's next day starts, so they count only beside a fresh refusal of the same company.
// Fail safe: a beat without pickups, periodPull or the last request's time is never idle. Today's bridge keeps its own
// typing gate on top (DayPullIdleSec, 60 s by default)
const TYPING_STALE_MS = 120000;
function lightIdle(b: any, prevInfo: any, now = Date.now()): { idle: boolean; typingAt: string | null; quietMs: number } {
  const t = (v: unknown) => typeof v === "string" && !isNaN(Date.parse(v)) ? Date.parse(v) : NaN;
  const key = (v: unknown) => typeof v === "string" ? v.trim().toLowerCase().split(/\s+/).join(" ") : "";     // (the bridge's companyKey)
  const pick = Array.isArray(b?.pickups) ? b.pickups : null;
  const cos = b?.periodPull && typeof b.periodPull === "object" && b.periodPull.companies && typeof b.periodPull.companies === "object" ? b.periodPull.companies : null;
  // the fresh typing refusals, by company: when each was refused (never ahead of now)
  const fresh = new Map<string, number>();
  for (const x of (pick || []).slice(0, 50) as any[]) {
    const at = Math.min(now, t(x?.at));
    if (x?.state === "refused" && x?.code === "typing" && at > now - TYPING_STALE_MS) fresh.set(key(x?.company), Math.max(fresh.get(key(x?.company)) || 0, at));
  }
  let at = Math.max(t(prevInfo?.typingAt) || 0, ...fresh.values());
  const waits = cos ? Object.entries(cos).some(([k, c]: [string, any]) => typeof c?.waiting === "string" && /someone is working in tally/i.test(c.waiting) && fresh.has(key(k))) : false;
  if (waits || b?.keepWait?.reason === "userInTally") at = now;
  // bridge 2.5.16: seconds since the last key or click its own look saw in Tally (lastKeySec, the bridge's own running
  // clock: the moment is worked out here, so a computer whose clock is wrong never misleads)
  // (null or absent: no key seen by this bridge; Number(null) would read as "a key just now")
  const kv = b?.lastKeySec, ks = typeof kv === "number" ? kv : NaN, lk = Number.isFinite(ks) && ks >= 0 && ks < 1e7 ? now - Math.floor(ks) * 1000 : NaN;
  if (lk > at) at = lk;
  const typingAt = at > 0 ? new Date(at).toISOString() : null;
  const ms = Number(b?.reqs?.last?.ms), known = !!pick && !!cos && b?.reqs?.last && Number.isFinite(ms) && ms >= 0;
  const quiet = at > 0 ? now - at : Infinity;
  const idle = !!known && !b?.paused && b?.tallyState !== "busy" && quiet >= (ms <= 300 ? 5000 : 60000);
  // next-speed: how long Tally has been left alone, only when idle (0 otherwise): the older entries' pace (periodPace)
  return { idle, typingAt, quietMs: idle ? quiet : 0 };
}
// fast-entries-on: a book's busiest known day (entries Tally counted for a day: tally_period_days.tally_n, tally_days.n),
// kept 10 minutes; 0 when none is known or the read fails (fastDays then hands out today's daytime 3)
const busiestMemo = new Map<string, { t: number; n: number }>();
const BUSIEST_MS = Math.max(0, Number(Deno.env.get("TALLY_BUSIEST_MS") || "") || 600000);     // (the tests shorten both)
const FAST_FLAG_MS = Math.min(60000, Number(Deno.env.get("TALLY_FAST_FLAG_MS") || "") || 60000);
async function busiestDayOf(book: string): Promise<number> {
  const m = busiestMemo.get(book);
  if (m && Date.now() - m.t < BUSIEST_MS) return m.n;
  let n = 0;
  try {
    const [a, b] = await Promise.all([
      db.from("tally_period_days").select("tally_n").eq("book_id", book).not("tally_n", "is", null).order("tally_n", { ascending: false }).limit(1),
      db.from("tally_days").select("n").eq("book_id", book).not("n", "is", null).order("n", { ascending: false }).limit(1)]);
    for (const r of [...(a.error ? [] : a.data || []), ...(b.error ? [] : b.data || [])] as any[]) n = Math.max(n, Math.floor(Number(r?.tally_n ?? r?.n)) || 0);
  } catch { n = 0; }
  if (busiestMemo.size > 5000) busiestMemo.clear();
  busiestMemo.set(book, { t: Date.now(), n });
  return n;
}
// fast-entries-on (the owner's "Ok" of 22-Dec-2026: the 30-days read for every firm): the beat answer's fastEntries, which
// switches the bridge's window read (2.5.41 applyFastEntries). Console flag tally.fast_entries (migration 270, default on):
// its default_on is the global switch, a firm rule with value false turns one firm off (an ended rule counts for nothing).
// Read at most once a minute; no row, or the read fails: false (the safe side)
const FAST_FLAG = "tally.fast_entries";
let fastFlag: { t: number; on: boolean; off: { firm: string; until: string | null }[] } | null = null;
async function fastEntriesFor(firm: string): Promise<boolean> {
  if (!fastFlag || Date.now() - fastFlag.t >= FAST_FLAG_MS) {
    try {
      const [f, r] = await Promise.all([
        db.from("feature_flags").select("default_on").eq("key", FAST_FLAG).maybeSingle(),
        db.from("feature_flag_rules").select("target_id, until").eq("flag_key", FAST_FLAG).eq("scope", "firm").eq("value", false)]);
      if (f.error || r.error) throw new Error(String((f.error || r.error)?.message || ""));
      fastFlag = { t: Date.now(), on: (f.data as any)?.default_on === true, off: ((r.data || []) as any[]).map((x) => ({ firm: String(x?.target_id || ""), until: x?.until ? String(x.until) : null })) };
    } catch (e) {
      console.log("tally-ingest beat: the fast read's switch not read (fastEntries false):", String((e as Error)?.message || e).slice(0, 200));
      fastFlag = { t: Date.now(), on: false, off: [] };
    }
  }
  return fastFlag.on && !fastFlag.off.some((x) => x.firm === firm && (x.until === null || Date.parse(x.until) > Date.now()));
}
async function periodDaysFor(firm: string, body: any, stopped: boolean, max = 3, night = max > 3, markCheck = false, claim?: { dev: any; bridge: string; shared: Set<string> }, idle = false, capFast = markCheck): Promise<Record<string, unknown>[] | null> {
  const out: Record<string, unknown>[] = [];
  max = Math.max(1, Math.min(30, Math.floor(Number(max) || 3)));
  const allMax = max;     // fast-entries-on: max is lowered per book below for a window-reading bridge
  let unsure = false;
  if (stopped) return out;
  if (Date.now() - periodMissing < 600000) return null;
  try {
    const s = (v: unknown, n: number) => typeof v === "string" ? v.trim().slice(0, n) : "";
    // a company this bridge cannot start a day of (no starting point: its beat entry has no ALTVCHID/ALTMSTID and the
    // beat's startPoint none, or it refused one a moment ago with noStart) is left out of this beat: the bridge holds a
    // listed day as its current one, so that day held every other book's (head of the line). Listed again once its beat
    // has the numbers, or 10 minutes after the refusal (so a company is never left out for good)
    // (a bridge that sends the numbers for any company sends them for each one it has them for: one without the key has
    // none; an older bridge sending none for any is left as before: tellday.js unstartedOf, the same rule the bridge's
    // tell records, so the page says why instead of nothing)
    const key = (v: unknown) => coName(coTrim(v));
    const unstarted = unstartedOf(body);
    const open = new Map<string, string>();
    const cosIn = (Array.isArray(body?.companies) ? body.companies : []).slice(0, 200) as any[];
    for (const c of cosIn) {
      const name = s(c?.name, 200);
      if (unstarted.has(key(name))) continue;
      if (name && c?.open === true && !open.has(name)) open.set(name, s(c?.guid, 100));
    }
    // the owner's decision of 24-Nov-2026 (migration 222): the days FinCom needs are queued by itself (tally_autoday_queue,
    // once a book per 10 minutes), before the book's days are handed out; a company left out for want of its starting
    // point is queued too (its days wait, and its line says why). The days FinCom queued by itself go only to a bridge of
    // 2.5.16 or later serving the book (by claim); a cloud without 222: as before
    const bridgeVer = claim?.dev ? bridgeVersionOf(claim.dev, claim.bridge, body) : body?.version;
    const newBridge = autoDaysFor(bridgeVer);
    // migration 227 (the independent review's F3): whether this bridge reads the "posted" mark (2.5.23 or later)
    const postedBridge = postedReadFor(bridgeVer);
    for (const c of [...unstarted.values()].slice(0, 20)) {
      let book: string | null = null;
      try { book = await bookForBeat(firm, c.name); } catch { book = null; }
      if (book) await autodayQueue(book);
    }
    const books = new Set<string>();
    for (const [company, beatGuid] of [...open].slice(0, 20)) {
      if (out.length >= allMax) break;
      let book: string | null = null;
      try { book = await bookForBeat(firm, company); } catch { book = null; }
      if (!book || books.has(book)) continue;
      books.add(book);
      // review 245 R3: the book's own recorded company GUID; a computer whose company of that name has another GUID (a
      // restored or test copy) is never handed the book's days
      let recorded = "";
      try { recorded = await bookGuidOf(book); } catch { unsure = true; continue; }
      if (recorded && beatGuid && recorded.toLowerCase() !== beatGuid.toLowerCase()) continue;
      const guid = recorded || beatGuid;
      if (!guid) continue;     // the bridge asks only for the company it holds under that GUID
      // fast-entries-on (periodpace.js fastDays): a bridge that may read windows (capFast: see the beat) joins this book's
      // listed days into one request, so its days in this answer (every source below: held deletes, gaps, checks, the
      // period, older years) are kept to about 3,000 heads by its busiest known day
      max = capFast ? Math.min(allMax, out.length + fastDays(await busiestDayOf(book))) : allMax;
      await autodayQueue(book);
      // migration 222: whether this answer may carry the days FinCom queued by itself (a cloud without it: always)
      const autoOn = autodayOn();
      // bridge 2.5.16 (migration 197): the days held for their 24 hours are never handed out; the lists are asked for that
      // many more days so the held ones never fill the answer
      const held = await dayRetryHeld(book), more = held.size, skipped = new Set<string>();
      // (the code review's L5: a held day a list handed back was stamped as handed out: its last real hand-out kept)
      const isHeld = (d: string) => { if (!held.has(d)) return false; skipped.add(d); return true; };
      const unstamp = async () => {
        if (!skipped.size) return;
        const days = [...skipped].map(iso); skipped.clear();
        try { const { error } = await db.rpc("tally_period_unstamp", { p_book: book, p_days: days }); if (error && !missingFn(String(error.message || ""))) fail("period_unstamp", error); } catch (e) { fail("period_unstamp", e); }
      };
      // review 245 R12 / R15 (L4): at night every company's call says so (p_night: the pace for the status line), and it is
      // asked only for the days left of the answer, so every day it stamps as handed out is handed out
      // next-fast-entries: the pace said is the computer's own hours (night), not the answer's size (a fast bridge by day
      // is handed 30 and still called "day")
      // next-fast-delete (migration 158): a day with a held delete this bridge sent (no entry GUID on the line) goes FIRST,
      // before the period's days (which fill a 3-day answer), once per day per 3 minutes (tally_held_front): its whole-day
      // list applies the delete at once (tally_held_delete_by_heads). A cloud without 158: as before (asked again in 10 min)
      if (claim && Date.now() - heldFrontMissing >= 600000 && out.length < max) {
        const { data: hf, error: he } = await db.rpc("tally_held_front", { p_book: book, p_device: claim.dev.id, p_bridge: claim.bridge, p_max: max - out.length });
        if (he) { if (missingFn(String(he.message || ""))) heldFrontMissing = Date.now(); else fail("held_front", he); }
        for (const d of Array.isArray(hf) ? hf as any[] : []) {
          if (out.length >= max) break;
          const day = String(d?.day || "");
          if (!isDay(day) || !laterTake(out, company, day, isHeld)) continue;
          out.push({ company, company_guid: guid, day, fetch: true, types: CHECK_TYPES, ...chosenOf(d), ...(markCheck ? { check: true } : {}), kind: "check" });
        }
        if (out.length >= max) { await unstamp(); continue; }
      }
      // next-gap-autoread (migration 160): the recorder's gap (Tally's number ahead of FinCom's) open 2 minutes, nothing of
      // the book held, no posting of its company waiting: its days (newest first, each at most once per 15 minutes) next,
      // before the period's days, read by the bridge itself as check days (the same whole-day read: no new Tally request);
      // a read that matches closes the gap ("checked against Tally"), one that shows a missing entry brings it in. A cloud
      // without 160: as before (asked again in 10 minutes)
      // next-fix-gap-after-post (migration 182): whether nobody would feel a read now (p_idle, lightIdle): the light reads
      // (a posting's read back, a gap's older days, the recount, the retry after a 2 s stop) go only then, one at a time,
      // paced by the cloud; a cloud without 182: 160's call (asked again in 10 minutes)
      if (Date.now() - gapFrontMissing >= 600000 && out.length < max) {
        const idle182 = Date.now() - gapIdleMissing >= 600000;
        let { data: gf, error: ge } = await db.rpc("tally_gap_front", idle182 ? { p_book: book, p_max: max - out.length, p_idle: idle } : { p_book: book, p_max: max - out.length });
        if (idle182 && ge && missingFn(String(ge.message || ""))) {
          gapIdleMissing = Date.now();
          ({ data: gf, error: ge } = await db.rpc("tally_gap_front", { p_book: book, p_max: max - out.length }));
        }
        if (ge) { if (missingFn(String(ge.message || ""))) gapFrontMissing = Date.now(); else fail("gap_front", ge); }
        // migration 227 (the owner's "fix bridge hold", 03-Dec-2026): a posted day's read back carries "posted" (the post's own
        // time, postedOf). tally_gap_front marks EVERY 'post' light day it hands (the one-off under 222's hold, and an
        // ordinary hand-out, which 197's hold, read here a moment before the call, may still cover). The independent review
        // (F3, F4; tellday.js gapItemTake): the mark goes only to a bridge of 2.5.23 or later, and only then passes 197's
        // hold (read once, as the owner wants; a stop of it counts no try when it was handed while held: 227's
        // posted_try_at); an older bridge gets the item exactly as before 227 (no mark; 197's hold leaves it out and
        // unstamps it), so it is never charged a try for a day it would refuse; a day already in the answer gets the mark.
        // The second review (finding 1): a marked item's day is taken out of `skipped` (tally_held_front may have noted it)
        // and the later sources leave it alone (laterTake: a day already in the answer is not looked up in 197's hold), so
        // tally_period_unstamp never rewrites the asked_at tally_gap_front stamped with posted_try_at in this beat. Known
        // limit (migration 227's header): the check's days (tally_days_claim / tally_check_next_open, their own
        // transaction) may list that day again and stamp asked_at afresh; no call takes the days to leave out
        for (const d of Array.isArray(gf) ? gf as any[] : []) {
          if (out.length >= max) break;
          const day = String(d?.day || "");
          if (!isDay(day)) continue;
          const take = gapItemTake(out, company, day, postedOf(d), postedBridge, isHeld, skipped);
          if (!take) continue;
          out.push({ company, company_guid: guid, day, fetch: true, types: CHECK_TYPES, ...chosenOf(d), ...(markCheck ? { check: true } : {}), kind: "check", ...(take.posted ? { posted: take.posted } : {}) });
        }
        if (out.length >= max) { await unstamp(); continue; }
      }
      const byClaim = !!claim && claim.shared.has(company) && Date.now() - daysClaimMissing >= 600000;
      const dArgs = byClaim ? { p_firm: firm, p_book: book, p_device: claim!.dev.id, p_bridge: claim!.bridge } : null;
      // the owner's decision of 24-Nov-2026 (migration 222): the check's days (held lines' days, possible deletes, future
      // lines on their day, the person's) go BEFORE the period's, so a stuck line's day never waits behind a year of older
      // days; a cloud without 222: after them, as before
      const checkDays = async () => {
        // 30-Oct-2026 (the owner: an upload that differs from Tally is found and corrected; migration 133): the uploaded days
        // to check against Tally, in the room left of the answer, through the same older-entries path (no new Tally request)
        // migration 222 (the SQL builder, 24-Nov-2026): FinCom's new days (delete, future, retry) go only by claim (tally_days_claim:
        // a bridge serving the book). next-fix-checkdays-1231: a book nobody serves by 146's rules (its link has no Tally GUID
        // yet) still gets the person's and the held / gap days by the plain list with p_auto false (222's own rule for an old
        // bridge), as its period days go; it got no check day at all, so its held days waited for ever
        if (out.length < max && Date.now() - checkMissing >= 600000) {
          // (asked for the room left plus this company's days already listed, so a day of both never leaves the room empty)
          // 30-Oct-2026 (migration 135, the owner's "Check for changes in Tally"): tally_check_next_open, 133's own rule except
          // that a "Bring books from Tally" stopped before the person's press no longer holds the check; a cloud without 135:
          // 133's tally_check_next as before (asked again after 10 minutes)
          const cArgs = { p_book: book, p_max: Math.min(30, max - out.length + out.filter((x) => x.company === company).length + more) };
          let got: any = null, claimed = false;
          if (byClaim && Date.now() - daysClaimMissing >= 600000) {
            got = await rpcAuto("tally_days_claim", { ...dArgs, p_kind: "check", p_max: cArgs.p_max, p_night: false }, newBridge);
            if (got.error && missingFn(String(got.error.message || ""))) { daysClaimMissing = Date.now(); got = null; } else claimed = true;
          }
          if (!got && Date.now() - openMissing >= 600000) {
            got = await rpcAuto("tally_check_next_open", cArgs, false);     // (never claimed: FinCom's new days left out)
            if (got.error && missingFn(String(got.error.message || ""))) { if (!openMissing) console.log("tally-ingest beat: the check's days by 133's rule: migration 135 is not applied"); openMissing = Date.now(); got = null; }
          }
          if (!got) got = await db.rpc("tally_check_next", cArgs);
          const { data: cd, error: ce } = got;
          if (ce) {
            if (missingFn(String(ce.message || ""))) { if (!checkMissing) console.log("tally-ingest beat: the upload check is off: migration 133 is not applied"); checkMissing = Date.now(); }
            else { fail("check_next", ce); console.log("tally-ingest beat: the days to check not worked out:", company, String(ce.message || "").slice(0, 200)); }
          } else {
            const rows = (Array.isArray(cd) ? cd as any[] : []).filter((d) => isDay(String(d?.day || "")));
            // bridge 2.5.10: a day queued by Bring missing days (tally_check_days.source 'fill') is handed out as kind fill,
            // any other as check (one read of the days' sources, only when there are days; not read: check)
            // the owner's decision of 24-Nov-2026: a day FinCom queued by itself (held, delete, gap, future) only by claim to a
            // bridge of 2.5.16 or later (tellday.js autoKept); a person's day (upload, check, fill) as before
            const srcs = await checkSourcesOf(book, rows.map((d) => String(d.day)));
            for (const d of rows) {
              if (out.length >= max) break;
              const day = String(d?.day || "");
              if (!autoKept(srcs.get(day), { autoOn, newBridge, claimed })) continue;
              if (!laterTake(out, company, day, isHeld)) continue;
              // next-fast-entries (review 7): to a fast bridge a check day says so (its speed counts the period's own days only)
              out.push({ company, company_guid: guid, day, fetch: true, types: CHECK_TYPES, ...chosenOf(d), ...(markCheck ? { check: true } : {}), kind: srcs.get(day) === "fill" ? "fill" : "check" });
            }
          }
        }
      };
      if (autoOn) await checkDays();
      if (out.length >= max) { await unstamp(); continue; }     // (review of fbaad9811: no room left: the period's days not claimed)
      // next-read-gaps (the review of e644d0cac, 1): migration 238 leaves the days 197 holds out of the period's list, so it is
      // asked for the room left only (asking `more` for them would fill the room with days the beat then drops, stamped
      // asked but never handed out). 238 puts its reserved days to fetch first, so the room never drops them either
      const pMax = Math.min(30, max - out.length);
      let { data, error } = byClaim ? await db.rpc("tally_days_claim", { ...dArgs, p_kind: "period", p_max: pMax, p_night: night })
        : await db.rpc("tally_period_next_paced", { p_book: book, p_max: pMax, p_night: night });
      if (byClaim && error && missingFn(String(error.message || ""))) {
        daysClaimMissing = Date.now();
        ({ data, error } = await db.rpc("tally_period_next_paced", { p_book: book, p_max: pMax, p_night: night }));
      }
      if (error && missingFn(String(error.message || ""))) {
        // a database with an earlier copy of 98 (no tally_period_next_paced): as before
        // review (6): its pace comes from p_max: by day at most 3 (a fast bridge's day never recorded as night), only what fits
        ({ data, error } = await db.rpc("tally_period_next", { p_book: book, p_max: olderNextMax(max - out.length, night) }));
      }
      if (error) {
        const m = String(error.message || "");
        if (missingFn(m) || /tally_period/i.test(m) && /does not exist/i.test(m)) { if (!periodMissing) console.log("tally-ingest beat: older entries are off: migration 98 is not applied"); periodMissing = Date.now(); return null; }
        fail("period_next", error); console.log("tally-ingest beat: the days of the period not worked out:", company, m.slice(0, 200));
        unsure = true; continue;     // review 245 R5: that company left out; the others go on
      }
      for (const d of Array.isArray(data) ? data as any[] : []) {
        if (out.length >= max) break;
        if (!isDay(String(d?.day || "")) || !laterTake(out, company, String(d.day), isHeld)) continue;
        // review 245 R1: "&", "<" and ">" pass (the bridge escapes the request); never a quote mark or a control character
        const types = (Array.isArray(d?.types) ? d.types : []).filter((t: unknown) => typeof t === "string" && t.length > 0 && t.length <= 60 && t === t.trim() && !/["\u0000-\u001f\u007f]/.test(t)).slice(0, 40);
        // 30-Oct-2026 (migration 133): the choice time travels with the day (the bridge's stop names it; without it a stop
        // never reached FinCom, so the page could not say "stopped", and only a fresh choice clears the bridge's stop)
        // bridge 2.5.10: what the day is handed out for (the bridge's pick-up acknowledgement names it; an older bridge
        // ignores it)
        out.push({ company, company_guid: guid, day: String(d.day), fetch: d?.fetch === true, types, ...chosenOf(d), kind: "period" });
      }
      if (!autoOn) await checkDays();
      await unstamp();
    }
  } catch (e) {
    fail("period_next", e); console.log("tally-ingest beat: the days of the period not worked out:", String((e as Error)?.message || e).slice(0, 200));
    return null;
  }
  // nothing listed while one company's days could not be worked out: the key left out (the bridge keeps the day it reads)
  return unsure && out.length === 0 ? null : out;
}
// bridge 2.5.10: why each of a book's check days was queued (tally_check_days.source by yyyymmdd: 'fill' is Bring missing
// days, handed out as kind fill); none when not read (the kind is check then, and the day is taken as FinCom's own)
async function checkSourcesOf(book: string, days: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!days.length) return out;
  try {
    const { data, error } = await db.from("tally_check_days").select("day, source").eq("book_id", book).in("day", days.slice(0, 30).map(iso));
    if (error) return out;
    for (const r of (data || []) as any[]) out.set(String(r.day || "").slice(0, 10).replace(/-/g, ""), String(r?.source || ""));
  } catch { /* none known */ }
  return out;
}
// the owner's decision of 24-Nov-2026 (migration 222): tally_autoday_queue(book) queues the days FinCom needs by itself
// (stuck lines' days, possible deletes, future-dated lines on their day, the period started, the days of an unlinked book
// parked). Once a book per 10 minutes from the beat (the sweep every 15 minutes does the rest); never fails the beat. A
// cloud without 222: not asked (again after 10 minutes), and the days are handed out as before
// (review of fbaad9811: three states. "unknown" until a call answers: the hand-out as before; "on" only after one
// tally_autoday_queue answered; "off" when the cloud has no 222, for 10 minutes, then unknown again)
let autodayState: "unknown" | "on" | "off" = "unknown", autodayOffAt = 0;
const autodayMemo = new Map<string, number>();
const autodayOn = () => autodayState === "on";
async function autodayQueue(book: string) {
  if (autodayState === "off" && Date.now() - autodayOffAt >= 600000) autodayState = "unknown";
  if (autodayState === "off" || !due(autodayMemo, book)) return;
  try {
    const { error } = await db.rpc("tally_autoday_queue", { p_book: book });
    if (error) {
      if (missingFn(String(error.message || ""))) { console.log("tally-ingest beat: the days are not queued by themselves: migration 222 is not applied"); autodayState = "off"; autodayOffAt = Date.now(); }
      else fail("autoday_queue", error);
    } else autodayState = "on";
  } catch (e) { fail("autoday_queue", e); }
}
// migration 222: tally_autoday_pickup(p_book, p_day, p_code) for each pick-up word (pickupsToSay); never fails the beat. A
// cloud without 222: not asked (again after 10 minutes)
let pickupMissing = 0;
async function autodayPickups(list: { book: string; day: string; code: string }[]) {
  if (!list.length || Date.now() - pickupMissing < 600000) return;
  await Promise.all(list.map(async (x) => {
    try {
      const { error } = await db.rpc("tally_autoday_pickup", { p_book: x.book, p_day: x.day, p_code: x.code });
      if (error) { if (missingFn(String(error.message || ""))) pickupMissing = Date.now(); else fail("autoday_pickup", error); }
    } catch (e) { fail("autoday_pickup", e); }
  }));
}
// review of fbaad9811 (HIGH): an older bridge never CLAIMS FinCom's own days (it would hold them 5 minutes and drop them):
// 222's tally_days_claim and tally_check_next_open take p_auto (false: none of FinCom's own days listed). A cloud whose
// functions do not take it yet: the call without it (asked again after 10 minutes), the days then left out here (autoKept)
let pAutoMissing = 0;
async function rpcAuto(name: string, args: Record<string, unknown>, auto: boolean): Promise<any> {
  if (autodayOn() && Date.now() - pAutoMissing >= 600000) {
    const r = await db.rpc(name, { ...args, p_auto: auto });
    if (!(r.error && missingFn(String(r.error.message || "")))) return r;
    pAutoMissing = Date.now();
  }
  return await db.rpc(name, args);
}
// the version of the bridge this beat is from (its own beat's, else its record's)
function bridgeVersionOf(dev: any, bridge: string, body: any): string {
  const v = typeof body?.version === "string" && body.version ? body.version : typeof body?.bridge?.version === "string" ? body.bridge.version : "";
  return v || String(dev?.info?.bridges?.[bridge]?.version || "");
}
// bridge 2.5.10 (the owner's request of 08-Nov-2026): each book's days as the bridge took them from this answer, said in
// its next beat: started (when, the first day) or refused (a known reason's code and the bridge's fixed words). Kept on
// the computer's beat (info.beat.pickups) for the page's "Started at 10:42 IST on <login>'s Tally" / "Not started: <words>":
// cleaned (anything else dropped), merged with the beat before (a computer with two bridges keeps both's), each kept 2
// hours from when it was last said, at most 20 (the newest)
const PICK_KINDS = ["period", "check", "fill"];
// review of 2.5.10 (6): the words are FinCom's own for each code (the bridge's pickack.go pickWords, word for word); the
// bridge's text is never kept; and each is matched to its book (the page matches by book, never by name)
const PICK_WORDS: Record<string, string> = {
  tallyClosed: "Tally is not open on this computer",
  paused: "background reading is paused in the FinCom Bridge tray icon",
  readingStopped: "reading from Tally is stopped from FinCom for this computer",
  posting: "a posting into Tally goes first; reading follows by itself",
  saving: "a save made in Tally goes to FinCom first; reading follows by itself",
  typing: "someone is working in Tally; reading starts once Tally has been left alone for a minute",
  retryWait: "Tally did not answer in time lately; FinCom Bridge waits before asking again",
  noStart: "the company's starting point is not recorded yet; it is recorded at the next read",
  slow: "this company's entries are not asked (finding one took longer than 2 seconds)",
  notOpen: "the company is not open in this login's Tally",
  otherLogin: "the company is open in another Windows login's Tally, not in this one's",
  tallyBusy: "Tally is busy; reading starts once it is free",
  held: "Tally is held for a moment (just opened, or FinCom is reading it); reading follows by itself",
  notAnswering: "Tally's window is not answering",
  earlier: "Tally is still on an earlier request; reading follows by itself",
  stoppedHere: "single days are not read from this Tally until FinCom Bridge restarts",
  otherCompany: "the company open in Tally here is another copy than the book's (its GUID differs)",
  stopped: "Tally was too slow for this company; FinCom tries again by itself",
  queued: "other days are being read first, one day at a time; this follows by itself",
  // bridge 2.5.16 (migration 197)
  dayRetry: "Tally was slow for this day; FinCom tries it again by itself",
};
const PICK_CODES = Object.keys(PICK_WORDS);
const ISO_T = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/;
async function pickupsOf(b: any, prevInfo: any, bridge: string, bookOf: (company: string) => Promise<string | null | undefined>, now = Date.now()) {
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const t = (v: unknown) => ISO_T.test(s(v, 40)) && !isNaN(Date.parse(s(v, 40))) ? s(v, 40) : "";
  const seen = new Date(now).toISOString();
  const got: any[] = [];
  for (const x of (Array.isArray(b?.pickups) ? b.pickups : []).slice(0, 20) as any[]) {
    if (!x || typeof x !== "object" || Array.isArray(x)) continue;
    const company = coTrim(x.company), guid = s(x.guid, 100).trim(), kind = PICK_KINDS.includes(x.kind) ? x.kind : "", takenAt = t(x.takenAt);
    const state = x.state === "started" || x.state === "refused" ? x.state : "";
    if (!company || !kind || !takenAt || !state) continue;
    const day = isDay(String(x.day || "")) ? String(x.day) : "";
    const e: Record<string, unknown> = { company, guid, kind, chosenAt: t(x.chosenAt), takenAt, state, day, login: s(x.login, 60).replace(/[\u0000-\u001f\u007f<>]/g, ""), bridge, seen };
    if (state === "started") {
      const pu = t(x.pickedUtc);
      if (!pu) continue;
      e.pickedUtc = pu; e.pickedAt = t(x.pickedAt) || pu;
    } else {
      if (!PICK_CODES.includes(x.code)) continue;
      e.code = x.code; e.words = PICK_WORDS[x.code]; e.at = t(x.at);
    }
    got.push(e);
  }
  // each one's book (bookForBeat, memoised): "" when the company is not linked
  const books = new Map<string, string>();
  for (const e of got) {
    const c = String(e.company);
    if (!books.has(c)) { let bk = ""; try { bk = String((await bookOf(c)) || ""); } catch { bk = ""; } books.set(c, bk); }
    e.book = books.get(c) || "";
  }
  const key = (e: any) => [e.bridge, String(e.company).toLowerCase(), String(e.guid).toLowerCase(), e.kind].join("|");
  const by = new Map<string, any>();
  const before = (prevInfo?.beat && Array.isArray(prevInfo.beat.pickups)) ? prevInfo.beat.pickups : [];
  for (const e of before) if (e && typeof e === "object" && Date.parse(String(e.seen || "")) > now - 7200000) by.set(key(e), e);
  // this bridge's own: what it says now (a hand-out it no longer says is dropped); another bridge's: kept as it was
  for (const k of [...by.keys()]) if (by.get(k).bridge === bridge) by.delete(k);
  for (const e of got) {
    const old = by.get(key(e));
    if (!old || String(old.takenAt) <= String(e.takenAt)) by.set(key(e), e);
  }
  return [...by.values()].sort((x, y) => String(y.seen).localeCompare(String(x.seen)) || String(y.takenAt).localeCompare(String(x.takenAt))).slice(0, 20);
}
// the book's recorded company GUID (tally_sync_cursor), "" when none is recorded yet
async function bookGuidOf(book: string): Promise<string> {
  const { data, error } = await db.from("tally_sync_cursor").select("company_guid").eq("book_id", book).limit(1);
  if (error) throw new Error("the book's company GUID could not be read: " + String(error.message || "").slice(0, 160));     // never let a call through unchecked
  const g = (data as any[] | null)?.[0]?.company_guid;
  return typeof g === "string" ? g.trim().slice(0, 100) : "";
}
// at most 300 older-entries calls a minute from one computer (heads, entries, progress)
const periodAt = new Map<string, number[]>();
function periodAllowed(devId: string) {
  const now = Date.now(), had = (periodAt.get(devId) || []).filter((t) => now - t < 60000);
  if (had.length >= 300) { periodAt.set(devId, had); return false; }
  had.push(now); periodAt.set(devId, had);
  return true;
}
// a day's heads from Tally (its count, by FinComDayHeads), or the day to be uploaded by hand
// the period_heads list's kind: "split" (partial: one voucher type at a time) or "day" (whole: one go, or bridge 2.5.19's
// MasterID bands end to end); anything else is taken as a whole day, as before
let heads5Missing = 0;     // migration 222's 5-argument tally_check_heads found missing (asked again 10 minutes later)
function periodHeadsVia(v: unknown): "split" | "day" {
  return v === "split" ? "split" : "day";
}

async function periodHeads(book: string, body: any, device = "", bridge = "") {
  const day = String(body?.day || "");
  if (!isDay(day)) return reply(400, { ok: false, error: "not a day" });
  if (body?.upload === true) {
    const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
    const why = ["over2s", "dates", "shape", "toomany", "entries", "payroll"].includes(String(body.why)) ? String(body.why) : "other";
    const { data, error } = await db.rpc("tally_period_upload", { p_book: book, p_day: iso(day), p_why: why, p_type: s(body.type, 100), p_words: noUploadAsk(s(body.words, 300), "").slice(0, 300) });     // (a day given up: 222's words promise nothing)
    if (error) return periodError(error);
    return reply(200, { ok: !!(data as any)?.ok, ...((data as any)?.ok ? {} : { error: String((data as any)?.error || "not kept") }) });
  }
  const raw = Array.isArray(body?.heads) ? body.heads : null;
  if (!raw || raw.length > 100000) return reply(400, { ok: false, error: "the day's list is not a list" });
  // exactly four columns a head: the GUID, MasterID, AlterID and voucher type (anything more is never passed on)
  const heads = raw.filter((h: unknown) => Array.isArray(h) && typeof h[0] === "string" && h[0].length > 0 && h[0].length <= 100)
    .map((h: any[]) => [h[0], Math.max(0, Math.floor(Number(h[1]) || 0)), Math.max(0, Math.floor(Number(h[2]) || 0)), typeof h[3] === "string" ? h[3].slice(0, 100) : ""]);
  // 30-Oct-2026 (migration 133): a day of an upload being checked against Tally: the check's want (entries Tally has that
  // the upload lacks or holds at another AlterID; FinCom's entries Tally no longer lists are removed on a second whole list),
  // with the period's own count kept as well when the day is one of the period chosen
  // bridge 2.5.19 (B1, the owner's approval of 23-Nov-2026): a heavy day read in MasterID bands (FinComDayHeadsPart) comes
  // as via "bands": the bands cover the day end to end, so it is the day's whole list and closes the day as "day" does;
  // only "split" (one voucher type at a time) is partial. The database keeps both as "day" (tally_period_heads and
  // tally_check_heads take anything but "split" as whole: no SQL change)
  // migration 222 (B.6, the delete guards): a day read in bands is a whole list only when its bands (bridge 2.5.22's
  // body.bands, [[from, to], ...], the last to null) run from 1 end to end with no hole (bandsWhole, 222's own rule): only
  // then the held deletes and the period's count take it as whole; the check gets 'bands' with its bands as they came
  // (222's 5-argument tally_check_heads decides there). Bands without their ranges (bridges 2.5.19-2.5.21): today's
  // mapping, a whole day, so a heavy day still closes (the SQL builder's second round of 222)
  const { via, bands } = headsVia(body?.via, body?.bands, heads) as { via: "day" | "split"; bands: number[][] | null };
  // next-fast-delete (migration 158): a whole-day list of a day being checked first applies the held deletes it proves (the
  // line's MasterID, number and type name one live entry, whose GUID Tally makes from that MasterID, and the list has
  // neither; the line this computer's bridge's own, in the last 10 minutes, the entry held before it): the entry leaves
  // FinCom on this list, not a second one a minute on. Never fails the call
  if (via === "day" && heads.length > 0 && device && bridge && Date.now() - heldHeadsMissing >= 600000) {
    try {
      const { data: hd, error: he } = await db.rpc("tally_held_delete_by_heads", { p_book: book, p_day: iso(day), p_heads: heads, p_device: device, p_bridge: bridge });
      if (he) { if (missingFn(String(he.message || ""))) heldHeadsMissing = Date.now(); else fail("held_delete_by_heads", he); }
      else if (Number((hd as any)?.removed) > 0) console.log("tally-ingest period_heads: held deletes applied on the day's list", book, day, (hd as any).removed);
    } catch (e) { fail("held_delete_by_heads", e); }
  }
  let ck: any = null, ce: any = null;
  if (bands && Date.now() - heads5Missing >= 600000) {
    ({ data: ck, error: ce } = await db.rpc("tally_check_heads", { p_book: book, p_day: iso(day), p_heads: heads, p_via: "bands", p_bands: bands }));
    if (ce && missingFn(String(ce.message || ""))) { heads5Missing = Date.now(); ck = null; ce = null; }
  }
  if (!ck && !ce) ({ data: ck, error: ce } = await db.rpc("tally_check_heads", { p_book: book, p_day: iso(day), p_heads: heads, p_via: via }));
  if (ce && !missingFn(String(ce.message || ""))) return periodError(ce);
  if (!ce && (ck as any)?.mine === true) {
    const c = ck as any;
    if (c.ok !== true) return reply(200, { ok: false, error: String(c.error || "not kept") });
    const { data: pd, error: pe } = await db.rpc("tally_period_heads", { p_book: book, p_day: iso(day), p_heads: heads, p_via: via });
    const per = !pe && (pd as any)?.ok === true ? pd as any : null;
    const want = [...new Set([...(Array.isArray(c.want) ? c.want : []), ...(body?.fetch === true && per && Array.isArray(per.want) ? per.want : [])].map(String))];
    const n = Number(c.n) || heads.length;
    gstWant(book);
    // bridge 2.5.16 (migration 197): a list read one voucher type at a time never closes the day (it may lack a type)
    return reply(200, { ok: true, n, held: Math.max(0, n - want.length), done: via === "day" && c.done === true && (!per || per.done === true), want, ...(via === "split" ? { partial: true } : {}) });
  }
  const { data, error } = await db.rpc("tally_period_heads", { p_book: book, p_day: iso(day), p_heads: heads, p_via: via });
  if (error) return periodError(error);
  const d = (data || {}) as any;
  if (d.ok !== true) return reply(200, { ok: false, error: String(d.error || "not kept") });
  gstWant(book);     // next-cloud-gst: the day's heads kept (deleted entries marked): the 3B queued
  return reply(200, { ok: true, n: d.n, held: d.held, done: via === "day" && d.done === true, want: body?.fetch === true && Array.isArray(d.want) ? d.want.map(String) : [], ...(via === "split" ? { partial: true } : {}) });
}
function periodError(error: any) {
  const m = String(error?.message || "");
  if (missingFn(m)) return reply(503, { ok: false, notReady: true, error: "The cloud does not take older entries yet (migration 98)." });
  throw new Error(m);
}
// ROUND 103 (1b): the bridge stopped reading older entries of this book (a day's list over 2 s, or Tally's window held
// over 2 s): nothing more is listed until the person chooses again; the one quiet line asks for the Day Book
async function periodStop(book: string, body: any) {
  const day = String(body?.day || "");
  if (!isDay(day)) return reply(400, { ok: false, error: "not a day" });
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const why = ["over2s", "window"].includes(String(body?.why)) ? String(body.why) : "other";
  // review 103: the choice the bridge was reading (an older stop never stops a newer choice)
  const chosen = typeof body?.chosenAt === "string" && !isNaN(Date.parse(body.chosenAt)) ? body.chosenAt.slice(0, 40) : "";
  if (!chosen) return reply(400, { ok: false, error: "no choice" });
  // (24-Nov-2026: the bridge's words never ask for an upload here: FinCom brings the day by itself)
  const words = noUploadAsk(s(body?.words, 300), "FinCom tries again by itself.").slice(0, 300);
  const { data, error } = await db.rpc("tally_period_stop", { p_book: book, p_day: iso(day), p_why: why, p_words: words, p_chosen_at: chosen });
  if (error) return periodError(error);
  // migration 133: the upload check stops with it (one rule: Tally is not asked again until the person presses Resume)
  const { error: ce } = await db.rpc("tally_check_stop", { p_book: book, p_day: iso(day), p_why: why, p_words: words, p_chosen_at: chosen });
  if (ce && !missingFn(String(ce.message || ""))) fail("check_stop", ce);
  console.log("tally-ingest period_stop: older entries stopped by the bridge", book, day, why);
  return reply(200, { ok: !!(data as any)?.ok });
}
// bridge 2.5.16 (migration 197; the owner's YES of 13-Nov-2026): Tally was too slow for one day (its list or an entry over
// the 2 s stop, or Tally's window held 2 s): only that day stops, for 24 hours; the other days go on; on the 3rd day it
// fails the day is marked to upload (its words). Without 197: 503 notReady (the bridge then stops the period as before)
async function periodDayStop(book: string, body: any) {
  const day = String(body?.day || "");
  if (!isDay(day)) return reply(400, { ok: false, error: "not a day" });
  // (split: a day read type by type, held only; dates: Tally did not apply the date, a failed day as a slow one)
  const why = ["over2s", "window", "dates", "split"].includes(String(body?.why)) ? String(body.why) : "other";
  const { data, error } = await db.rpc("tally_period_day_stop", { p_book: book, p_day: iso(day), p_why: why });
  if (error) {
    if (missingFn(String(error.message || ""))) return reply(503, { ok: false, notReady: true, error: "The cloud does not hold a slow day for later yet (migration 197)." });
    throw new Error(String(error.message || ""));
  }
  const d = (data || {}) as any;
  console.log("tally-ingest period_day_stop: one day held for later", book, day, why, d.fails);
  return reply(200, { ok: d.ok === true, fails: Number(d.fails) || 0, upload: d.upload === true, retryAt: String(d.retryAt || ""), ...(d.upload === true ? { words: noUploadAsk(String(d.words || "").slice(0, 300), "FinCom tries it again by itself.") } : {}) });
}
// the entries FinCom lacked, as FinComVoucherObject's answers kept them (the bridge's strip): read as a Day Book's entries
// (parse.js), never a salary payment's bank details, each dated the day (another date: refused whole, nothing stored), each
// whose ledger lines total zero (else not stored, and the day is to be uploaded by hand), then tally_period_entries
const MONS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// 24-Nov-2026: a day of a month locked in FinCom: 222 reads it again once the month is unlocked; never "upload"
const LOCKED_TAIL = "Unlock the month; FinCom then reads this day by itself.";     // (222's words: it reads the day again once unlocked)
const PERIOD_ENTRY_WORDS = (d: string) => "FinCom could not read " + d.slice(6, 8) + "-" + MONS[Number(d.slice(4, 6)) - 1] + "-" + d.slice(0, 4) + " from Tally by itself.";     // (222's words for a day given up)
// migration 133: 98's tally_period_entries with each entry it brings in logged ("Today from Tally"); a cloud without 133: 98's
async function periodEntriesRpc(args: Record<string, unknown>) {
  const r = await db.rpc("tally_period_entries_logged", args);
  return r.error && missingFn(String(r.error.message || "")) ? await db.rpc("tally_period_entries", args) : r;
}
// FinCom Bridge 2.5.12 (migration 154): the entries of the day the bridge holds (Tally keeps them in a form it cannot read,
// or larger than FinCom takes), said with the day's LAST period_entries ([] when none): [{guid, masterId, alterId, type,
// why}], cleaned; null when the call says nothing of them (an older bridge, or more of the day's entries still to come)
function heldOf(body: any): Record<string, unknown>[] | null {
  if (!Array.isArray(body?.held)) return null;
  const s = (v: unknown, n: number) => typeof v === "string" || typeof v === "number" ? String(v).replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n) : "";
  const out: Record<string, unknown>[] = [];
  for (const h of body.held.slice(0, 100) as any[]) {
    const guid = s(h?.guid, 100);
    if (!/^[A-Za-z0-9._:-]{1,100}$/.test(guid) || out.some((x) => x.guid === guid)) continue;
    const mid = s(h?.masterId, 18).replace(/\D/g, ""), alter = Number(h?.alterId);
    out.push({ guid, masterId: mid, alterId: Number.isInteger(alter) && alter >= 0 && alter < 1e15 ? alter : null, type: s(h?.type, 60), why: s(h?.why, 300) });
  }
  return out;
}
const HELD_WORDS = (d: string, n: number) => (n === 1 ? "1 entry" : n + " entries") + " on " + d.slice(6, 8) + "-" + MONS[Number(d.slice(4, 6)) - 1] + " could not be read yet. FinCom tries again by itself.";
// the day's held entries kept (tally_period_hold: the day open, tried again by itself; the manual step after 3 tries); a
// cloud without migration 154: the day marked to be uploaded by hand with plain words (never taken as done)
async function periodHold(book: string, day: string, held: Record<string, unknown>[], version: string) {
  const { data, error } = await db.rpc("tally_period_hold", { p_book: book, p_day: iso(day), p_held: held, p_version: version });
  if (!error) return (data || {}) as any;
  if (!missingFn(String(error.message || ""))) { fail("period_hold", error); return { ok: false }; }
  if (!held.length) return { ok: true, held: 0 };
  const words = (held.length === 1 ? "1 entry" : held.length + " entries") + " on " + day.slice(6, 8) + "-" + MONS[Number(day.slice(4, 6)) - 1] + " could not be read from Tally by itself.";     // (given up: 222's words)
  await db.rpc("tally_period_upload", { p_book: book, p_day: iso(day), p_why: "held", p_type: "", p_words: words });
  return { ok: true, held: held.length, manual: true, words, upload: words };
}
async function periodEntries(book: string, body: any) {
  const day = String(body?.day || "");
  if (!isDay(day)) return reply(400, { ok: false, error: "not a day" });
  const held = heldOf(body), version = String(body?.version || body?.bridge?.version || "").slice(0, 40);
  const xs = (Array.isArray(body?.vouchers) ? body.vouchers : []).filter((x: unknown) => typeof x === "string").slice(0, 500) as string[];
  if (xs.some((x) => x.length > MAX_RECORDER_XML)) return reply(400, { ok: false, error: "an entry's XML is larger than FinCom takes" });
  const r = parseDay(dropBankDetails(xs.join("\n")));
  // review 245 R1: an entry Tally gave that is no accounting entry (no ledger line: a stock journal, a delivery note) is
  // kept by FinCom as seen at its AlterID, so its day can end; one with another date stays refused below
  const parsed = new Set(dayVouchers(r).map((v: any) => v.guid));
  const seen: Record<string, number> = {};
  for (const x of xs) {
    const g = (x.match(/<GUID[^>]*>\s*([^<]{1,100}?)\s*<\/GUID>/) || [])[1];
    const a = Number((x.match(/<ALTERID[^>]*>\s*(\d{1,15})\s*</) || [])[1] || 0);
    const dt = ((x.match(/<DATE[^>]*>\s*(\d{8})\s*</) || [])[1] || "");
    if (g && !parsed.has(g) && dt === day) seen[g] = a;
  }
  const gone = (Array.isArray(body?.gone) ? body.gone : []).map((m: unknown) => String(m).replace(/\D/g, "")).filter((m: string) => m.length > 0 && m.length <= 18).slice(0, 2000);
  if (r.dates.some((x: string) => x !== day)) return reply(400, { ok: false, error: "an entry of another date (" + r.dates.filter((x: string) => x !== day).slice(0, 3).join(", ") + ")" });
  const lines = dayLines(r);
  const good: any[] = [], bad: string[] = [];
  for (const v of dayVouchers(r)) {
    const vl = lines.filter((l: any[]) => l[0] === v.guid);
    const sum = Math.round(vl.reduce((a: number, l: any[]) => a + (Number(l[2]) || 0), 0) * 100) / 100;
    if (!v.cancel && !v.nonAcc && (vl.length < 2 || Math.abs(sum) > 0.01)) { bad.push(v.guid); continue; }
    good.push({ ...v, day: iso(day), full: body?.full === true });
  }
  const keep = new Set(good.map((v) => v.guid));
  const pArgs = { p_book: book, p_day: iso(day), p_vouchers: good, p_lines: lines.filter((l: any[]) => keep.has(l[0])), p_seen: seen, p_gone: gone };
  // 30-Oct-2026 (migration 133): a day of an upload being checked: FinCom's copy corrected to Tally (added / updated), the
  // answer the check's; the period's count of the day kept as well when it is one of the period chosen
  const { data: ck, error: ce } = await db.rpc("tally_check_entries", { p_book: book, p_day: iso(day), p_vouchers: good, p_lines: pArgs.p_lines, p_seen: seen });
  if (ce && !missingFn(String(ce.message || ""))) return periodError(ce);
  if (!ce && (ck as any)?.mine === true) {
    const c = ck as any;
    if (c.ok === true && !c.locked){ await periodEntriesRpc(pArgs); gstWant(book); }     // (a day not of the period: refused there in words, nothing done)
    if (bad.length) console.log("tally-ingest period_entries (upload check): " + bad.length + " entr" + (bad.length === 1 ? "y" : "ies") + " not taken (lines do not total zero)", book, day);
    if (c.ok !== true) return reply(200, { ok: false, locked: c.locked === true, error: String(c.error || "not stored") });
    if (c.locked === true) return reply(200, { ok: true, stored: 0, locked: true, upload: noUploadAsk(String(c.upload || PERIOD_ENTRY_WORDS(day)), LOCKED_TAIL) });
    const hk = held ? await periodHold(book, day, held, version) : null;
    return reply(200, { ok: true, stored: c.stored, added: c.added, updated: c.updated, done: c.done === true && !(held && held.length), ...(bad.length ? { notTaken: bad.length } : {}),
      ...(held && held.length ? { held: held.length, heldWords: String(hk?.words || HELD_WORDS(day, held.length)) } : {}) });
  }
  const { data, error } = await periodEntriesRpc(pArgs);
  if (error) return periodError(error);
  const d = (data || {}) as any;
  if (bad.length) {
    console.log("tally-ingest period_entries: " + bad.length + " entr" + (bad.length === 1 ? "y" : "ies") + " not taken (lines do not total zero): the day to be uploaded", book, day);
    await db.rpc("tally_period_upload", { p_book: book, p_day: iso(day), p_why: "entries", p_type: "", p_words: PERIOD_ENTRY_WORDS(day) });
  }
  if (d.ok !== true) return reply(200, { ok: false, locked: d.locked === true, error: String(d.error || "not stored"), ...(bad.length ? { upload: PERIOD_ENTRY_WORDS(day) } : {}) });
  // a month locked in FinCom: the day is not fetched again; the one quiet line asks for it to be uploaded once unlocked
  if (d.locked === true) return reply(200, { ok: true, stored: 0, locked: true, upload: noUploadAsk(String(d.upload || PERIOD_ENTRY_WORDS(day)), LOCKED_TAIL) });
  if ((Number(d.stored) || 0) > 0) gstWant(book);
  // 2.5.12 (migration 154): the day's held entries: the day stays open (never done while one is held), tried again by itself
  const hk = held && !bad.length ? await periodHold(book, day, held, version) : null;
  if (held && held.length) console.log("tally-ingest period_entries: " + held.length + " entr" + (held.length === 1 ? "y" : "ies") + " held, the day stays open", book, day, hk?.manual ? "(the manual step)" : "");
  return reply(200, { ok: true, stored: d.stored, stale: d.stale, held: d.held, n: d.n, done: d.done === true && !(held && held.length), ...(bad.length ? { notTaken: bad.length, upload: PERIOD_ENTRY_WORDS(day) } : {}),
    ...(held && held.length ? { heldEntries: held.length, heldWords: String(hk?.words || HELD_WORDS(day, held.length)) } : {}),
    ...(hk?.upload ? { upload: noUploadAsk(String(hk.upload)) } : {}) });
}
// the ledger read's progress (Connect Tally step 5)
async function ledgerProgress(book: string, dev: any, body: any) {
  const n = (v: unknown) => Math.max(0, Math.min(10000000, Math.floor(Number(v) || 0)));
  const { error } = await db.rpc("tally_ledger_progress_save", { p_book: book, p_round: typeof body?.round === "string" ? body.round.slice(0, 64) : "", p_read: n(body?.read), p_of: n(body?.of), p_done: body?.done === true, p_device: dev.id });
  if (error) return periodError(error);
  // bridge 2.5.37 (migration 255): a round's end keeps why it failed (which list came back empty, the head of Tally's
  // answer) and Tally's own ledger count (tallyOf; the bridge itself re-reads by MasterID the ledgers its read missed).
  // Without 251 (said once, asked again 10 minutes later) or on any error: the progress as before
  if (body?.done === true && Date.now() - progressNoteMissing > 600000) {
    const why = typeof body?.why === "string" ? body.why.trim().slice(0, 300) : "";
    const tallyOf = Number.isFinite(Number(body?.tallyOf)) && Number(body.tallyOf) > 0 ? n(body.tallyOf) : null;
    const { error: e2 } = await db.rpc("tally_ledger_progress_note", { p_book: book, p_round: typeof body?.round === "string" ? body.round.slice(0, 64) : "", p_why: why || null, p_tally_of: tallyOf });
    if (e2 && missingFn(String(e2.message || ""))) { if (!progressNoteMissing) console.log("tally-ingest ledger_progress: why and Tally's count not kept: migration 255 is not applied"); progressNoteMissing = Date.now(); }
    else if (e2) fail("ledger_progress_note", e2);
  }
  return reply(200, { ok: true });
}
let progressNoteMissing = 0;
async function ledgerProgressFromBeat(firm: string, dev: any, body: any) {
  if (Date.now() - periodMissing < 600000) return;
  for (const p of (Array.isArray(body?.ledgerProgress) ? body.ledgerProgress : []).slice(0, 5) as any[]) {
    try {
      const company = typeof p?.company === "string" ? p.company.slice(0, 200) : "";
      if (!company || p?.done === true) continue;     // a round's end goes by its own call
      const pg = typeof p?.company_guid === "string" ? p.company_guid.trim() : "";
      // (the bridge carries only a progress noted in its last 2 minutes: a round cut off is not made current again)
      const book = await bookForBeat(firm, company);
      if (!book) continue;
      const rg = await bookGuidOf(book);
      if (rg && rg.toLowerCase() !== pg.toLowerCase()) continue;     // a same-named copy's progress (or one with no GUID) is never kept
      const n = (v: unknown) => Math.max(0, Math.min(10000000, Math.floor(Number(v) || 0)));
      const { error } = await db.rpc("tally_ledger_progress_save", { p_book: book, p_round: typeof p?.round === "string" ? p.round.slice(0, 64) : "", p_read: n(p?.read), p_of: n(p?.of), p_done: false, p_device: dev.id });
      if (error && missingFn(String(error.message || ""))) { periodMissing = Date.now(); return; }
    } catch { /* never fails the beat */ }
  }
}
// the beat's tally.ini report and the older entries' state, cleaned (kept in info.beat for the Tally page and Help & support)
function tallyIniOf(b: any) {
  if (!Array.isArray(b?.tallyIni)) return {};
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const st = ["added", "already", "notadded", "usertdl-no", "failed", "refused", "unreadable", "missing", "shared"];   // bridge 2.5.16: "shared" (a tally.ini every user shares: left as it is)
  // bridge 2.5.3: TallyPrime's connection in the file ("enabled; Tally needs one restart", "already", "cannot write",
  // "unreadable") and the port it names
  // bridge 2.5.4: "off; shared by every user of this computer, not changed", and the plain words (connectWhy)
  const cs = ["enabled; Tally needs one restart", "already", "cannot write", "unreadable", "off; shared by every user of this computer, not changed"];
  return { tallyIni: b.tallyIni.slice(0, 10).map((x: any) => ({ path: s(x?.path, 260), state: st.includes(x?.state) ? x.state : "other", why: s(x?.why, 300), at: s(x?.at, 40), checkedAt: s(x?.checkedAt, 40),
    ...(cs.includes(x?.connect) ? { connect: x.connect } : {}), ...(Number(x?.serverPort) > 0 ? { serverPort: Math.min(65535, Math.floor(Number(x.serverPort))) } : {}),
    ...(s(x?.connectWhy, 300) ? { connectWhy: s(x.connectWhy, 300) } : {}) })) };
}
// bridge 2.5.3: a port's reason, and the beat's tallyWhy (anything else dropped)
const PORT_REASONS = ["open", "busy", "closed", "not answering", "owner unknown", "another user", "another bridge", "not Tally"];
// bridge 2.5.8: what Tally's last answer to the company list named on a port (never: not asked since the bridge started)
const PORT_LISTS = ["named", "empty", "emptyHeld", "kept", "never"];
// bridge 2.5.4: "connection off" (this login's Tally runs but takes no connection; the fix in tallyConnectSay)
const TALLY_WHY = ["not answering", "connection off", "owner unknown", "another user", "no Tally running in this login"];
// bridge 2.5.11: why this login's TallyPrime is open but takes no connection, its details (the beat's tallyOff): the reason
// (a known one), the running tally.exe's folder name and the tally.ini's (a name only: no path), which tally.ini it reads,
// "TallyPrime acts as", its port and the port it should listen on, when that file changed and when the Tally started (ISO
// times only) and whether it changed after, who holds the port (a known kind; another user's short name, 40 letters at
// most), this login's own port, the last port its Tally answered on and when, and (true only) shared / unwritable /
// iniUnsure; anything else dropped. bridge 2.5.11: tallyConnectSay up to 300 letters (the administrator's words)
const OFF_REASONS = ["reopen", "lost", "mode", "clash", "program", "closed"];
const OFF_INI = ["programFiles", "virtualStore", "exeFolder", "none"];
const OFF_MODES = ["Both", "Server", "Client", "None"];
const OFF_HELD = ["otherUser", "tally", "program"];
function tallyOffOf(b: any) {
  const x = b?.tallyOff;
  if (!x || typeof x !== "object" || Array.isArray(x) || !OFF_REASONS.includes(x.reason)) return null;
  // (a name only: the last part of a path sent by mistake, never the path)
  const nm = (v: unknown) => typeof v === "string" ? (v.split(/[\\/]/).pop() || "").replace(/[:*?"<>|\x00-\x1f]/g, "").trim().slice(0, 60) : "";
  const port = (v: unknown) => Number.isInteger(v) && (v as number) > 0 && (v as number) <= 65535 ? v as number : 0;
  const t = (v: unknown) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(v) && !isNaN(Date.parse(v)) ? v : "";
  const o: any = { reason: x.reason, folder: nm(x.folder), iniKind: OFF_INI.includes(x.iniKind) ? x.iniKind : "none", iniFolder: nm(x.iniFolder),
    mode: OFF_MODES.includes(x.mode) ? x.mode : "", port: port(x.port), want: port(x.want), iniAfterStart: x.iniAfterStart === true };
  // (2.5.11 review 2 and 4: the computer's logins share the settings; this login may not write the file; a VirtualStore
  // copy there that Windows did not say this Tally reads)
  for (const k of ["shared", "unwritable", "iniUnsure"]) if (x[k] === true) o[k] = true;
  if (t(x.iniAt)) o.iniAt = t(x.iniAt);
  if (t(x.startedAt)) o.startedAt = t(x.startedAt);
  if (OFF_HELD.includes(x.heldBy)) { o.heldBy = x.heldBy; if (x.heldBy === "otherUser" && nm(x.heldUser)) o.heldUser = nm(x.heldUser).slice(0, 40); }
  if (port(x.ownPort)) o.ownPort = port(x.ownPort);
  if (port(x.lastPort)) { o.lastPort = port(x.lastPort); if (t(x.lastAt)) o.lastAt = t(x.lastAt); }
  return o;
}
// bridge 2.5.10 (the owner: "Bridge should work every time except when Tally itself is unavailable"): why the bridge's
// last run ended and when it ran again (it says so for 6 hours): when (ISO times only), a known reason, the exit code, the
// kind of its last log line (a known kind, never the line); anything else dropped. Kept on the beat and, for the page's
// "FinCom Bridge restarted itself at HH:MM after …" once the bridge stops saying it, on the computer (info.lastStop)
const STOP_WHYS = ["exit", "panic", "stall", "hang", "sleep", "unclean", "notRunning"];
const STOP_LOGS = ["heartbeat", "posting", "olderEntries", "recorder", "update", "ledgers", "company", "watchdog", "start", "tally", "other"];
function lastStopOf(b: any) {
  const x = b?.lastStop;
  if (!x || typeof x !== "object" || Array.isArray(x) || !STOP_WHYS.includes(x.why)) return null;
  const t = (v: unknown) => typeof v === "string" && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(v) && !isNaN(Date.parse(v)) ? v : "";
  const at = t(x.at), back = t(x.back);
  if (!at || !back) return null;
  const code = Number.isInteger(x.code) && Math.abs(x.code) <= 4294967295 ? x.code : 0;
  return { at, back, why: x.why, ...(code ? { code } : {}), ...(STOP_LOGS.includes(x.log) ? { log: x.log } : {}) };
}
// bridge 2.5.4: why a bridge did or did not update (the beat's update: the last look, its words, the version offered,
// whether it is being put in place or looked for now, NoAutoUpdate, the next look); anything else dropped
function updateOf(b: any) {
  const u = b?.update;
  if (!u || typeof u !== "object" || Array.isArray(u)) return {};
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const ver = (x: unknown) => typeof x === "string" && /^\d+\.\d+\.\d+$/.test(x) ? x : "";
  const v = ver(u.offered);
  // FinCom Bridge 2.5.15 (item 5): the update it could not put in place: the version, the version it runs, the step
  // (download, sha, signature, apply), why (300 letters at most), when, how many looks; anything else dropped
  const f = u.failed && typeof u.failed === "object" && !Array.isArray(u.failed) && ver(u.failed.version) ? u.failed : null;
  const failed = f ? { version: ver(f.version), from: ver(f.from), step: ["download", "sha", "signature", "apply"].includes(f.step) ? f.step : "other", words: s(f.words, 300),
    at: s(f.at, 40), tries: Math.max(0, Math.min(10000, Math.floor(Number(f.tries)) || 0)) } : null;
  return { update: { checked: s(u.checked, 40), message: s(u.message, 200), offered: v, applying: u.applying === true, checking: u.checking === true,
    noAutoUpdate: u.noAutoUpdate === true, next: s(u.next, 40), ...(failed ? { failed } : {}) } };
}
// next-fix-read-any-bridge (07-Nov-2026, staging; bridge 2.5.5): an Update now that waited on a computer (someone working in
// Tally, a posting, FinCom reading) said nothing for up to 30 minutes. The bridge now says why its run waits: a known reason,
// its plain words (300 letters at most), since when (an ISO time only), and an update queued behind it; anything else dropped
// bridge 2.5.31: also "backoff" (Tally left alone after a failure, until when: an ISO time) and "upload" (what was read going
// to the cloud); a press of Update now ends either at once
const KEEP_WAITS = ["userInTally", "tallyYoung", "fincomReading", "posting", "stopped", "other", "backoff", "upload"];
function keepWaitOf(b: any) {
  const w = b?.keepWait;
  if (!w || typeof w !== "object" || Array.isArray(w) || !KEEP_WAITS.includes(w.reason)) return {};
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const since = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(s(w.since, 40)) ? s(w.since, 40) : "";
  const until = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(s(w.until, 40)) ? s(w.until, 40) : "";
  return { keepWait: { reason: w.reason, words: s(w.words, 300), since, ...(until ? { until } : {}), ...(s(w.queued, 300) ? { queued: s(w.queued, 300) } : {}) } };
}
// ROUND 103 (1d): the tray's old-days test (read only), its last result as the bridge says it: the company, the line
// ("0.21 s / 0.34 s / 0.18 s · no freeze", or the reason it stopped), each day's time; nothing else kept
function oldDaysTestOf(b: any) {
  const o = b?.oldDaysTest;
  if (!o || typeof o !== "object") return {};
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const n = (v: unknown) => Math.max(0, Math.min(1e7, Math.floor(Number(v) || 0)));
  return { oldDaysTest: { company: s(o.company, 200), at: s(o.at, 40), line: s(o.line, 300), stopped: s(o.stopped, 300), state: s(o.state, 12),
    results: (Array.isArray(o.results) ? o.results : []).slice(0, 3).map((r: any) => ({ day: s(r?.day, 8), ms: n(r?.ms), holdMs: n(r?.holdMs), rows: n(r?.rows), stopped: s(r?.stopped, 40) })) } };
}
function periodPullOf(b: any, speed: { book: string; perMin: number }[] = []) {
  const p = b?.periodPull;
  if (!p || typeof p !== "object") return {};
  const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  const up = (Array.isArray(p.uploadDays) ? p.uploadDays : []).slice(0, 50).map((x: any) => ({ company: s(x?.company, 200), day: s(x?.day, 8), words: noUploadAsk(s(x?.words, 300), "") }));     // (days given up: no promise, as 222)
  // next-fast-entries: a fast bridge's own speed per book (speedBooksFor: matched by the book's company GUID), for the
  // page's "about N min left" while this beat is fresh; nothing from a bridge with the switch off
  return { periodPull: { uploadDays: up, ...(speed.length ? { speed } : {}) } };
}
// next-fast-entries (review of 0de692f49, 1 and 7): the speeds of a bridge whose fast read is on, each as its book
async function speedBooksFor(firm: string, b: any): Promise<{ book: string; perMin: number }[]> {
  const sp = speedOf(b);
  if (!sp.length) return [];
  return await speedBooks(sp, (name: string) => bookForBeat(firm, name), (book: string) => bookGuidOf(book));
}
// Bridge 2.4.4 (the owner's decisions of 12-Oct-2026; migration 74): {kind:"employees", company, company_guid, employees:
// [[guid, MasterID, AlterID, name, group, category, employee group 1/0, PAN, joined yyyymmdd, left yyyymmdd, designation]],
// complete: true, upto} -> {ok, employees}: the payroll's employees (FinComEmployees: payroll rows only; the bridge drops every
// other cost centre), added or brought up to date by their Tally GUID; a complete list marks the employees it no longer names
// gone (never removed). Without migration 74: {ok: false} (the bridge sends it again later). Only these eleven columns are
// read: anything else in a row is ignored
async function applyEmployees(book: string, body: any) {
  const s = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  const rows = (Array.isArray(body.employees) ? body.employees : []).slice(0, 50000).filter((x: any) => Array.isArray(x))
    .map((x: any) => [s(x[0], 100).trim(), Math.max(0, Math.floor(Number(x[1]) || 0)), Math.max(0, Math.floor(Number(x[2]) || 0)), cleanName(s(x[3], 200)), cleanName(s(x[4], 200)),
      s(x[5], 200).trim(), Number(x[6]) === 1 ? 1 : 0, s(x[7], 10).trim().toUpperCase(), d8(s(x[8], 20)), d8(s(x[9], 20)), s(x[10], 100).trim()])
    .filter((x: any[]) => x[0] && x[3]);
  const complete = body.complete === true;
  const { data, error } = await db.rpc("tally_ingest_employees", { p_book: book, p_rows: rows, p_complete: complete });
  if (error && (["PGRST202", "42883"].includes(String(error.code || "")) || /could not find the function public\.tally_ingest_employees/i.test(String(error.message || "")))) {
    console.log("tally-ingest employees: migration 74 is not applied", book);
    return reply(200, { ok: false, error: "the employees are not kept yet: migration 74 is not applied" });
  }
  if (error) throw new Error(error.message);
  console.log("tally-ingest employees", book, JSON.stringify({ rows: rows.length, written: data, complete }));
  return reply(200, { ok: true, employees: Math.max(0, Math.floor(Number(data) || 0)) });
}
// Bridge 2.3.1, part B (the owner's scope of 06-Oct-2026, masters): {kind:"ledger_changes", company, company_guid, ledgers:
// [[guid, masterId, alterId, name, group, opening, gstin, pan, openingChanged, state, deducteeType]] (the ledger list's row shape, at most
// 2000), why: "counter" (the ledgers created or altered since Tally's master counter last moved; after, upto: the AlterID
// span) | "wanted" (a ledger an entry uses that FinCom did not have)} -> {ok, ledgers, added, updated, kept:[words]}. Keeps
// name, group, GSTIN, PAN, state and opening balance current and nothing else: a new ledger is added (its group's chain from
// the groups FinCom has); a ledger FinCom has (by Tally's GUID, else by its name) gets GSTIN, PAN, state (when Tally gives one),
// AlterID and, when Tally's opening is not the one it last sent (open_sent), the opening. Never marks a ledger gone or brings
// one back, never moves a ledger to another group, never adds or changes a group (2.3.2): a ledger in another group than
// FinCom's keeps FinCom's group and is said in kept (the bridge logs it). A GUID FinCom has under another name is renamed as
// in Tally (changed by the owner's decision of 15-Oct-2026, migration 89; it replaces 2.3.2's "a ledger change renames
// nothing"): tally_ledger_rename's cascade and trial-balance check, the old name kept as an alias, all or nothing; refused,
// nothing changes, the case held with words (tally_ledger_rename_holds) and said in kept, and 2.3.1's alias keeps the entries
// applying under FinCom's name; a cloud without 89 keeps the name and 2.3.1's alias, as before. A row older than FinCom's (a lower AlterID) changes nothing. No round, no seen list, no deleted list.
// The openings of the year are worked out again when a ledger is added or its opening changes. At most 60 calls a minute
// from one computer (shared with ledger_list). No migration of its own (the columns of 28, 32 and 40, each used when there);
// the 11th column, the party's deductee type, goes to 57's tds_deductee_type when 57 is there
async function applyLedgerChanges(firm: string, book: string, body: any) {
  const s = (v: unknown, n: number) => String(v ?? "").slice(0, n);
  const m32 = await hasCols("tally_ledgers", "tally_guid, alter_id, deleted_at");
  const m28 = await hasCols("tally_ledgers", "gstin, pan");
  const m40 = await hasCols("tally_ledgers", "state");
  const m57 = await hasCols("tally_ledgers", DTYPE);
  const m73 = await hasCols("tally_ledgers", TDSCOLS);
  const m74 = await hasCols("tally_ledgers", PAYCOLS);
  const why = body.why === "wanted" ? "wanted" : "counter";
  const kept: string[] = [];
  const out = { ok: true, ledgers: 0, added: 0, updated: 0, kept };
  const seen = new Set<string>();
  const rows = (Array.isArray(body.ledgers) ? body.ledgers : []).slice(0, 2000).map((l: any) => ({
    guid: s(l?.[0], 100).trim(), alter: Math.max(0, Math.floor(Number(l?.[2]) || 0)), name: cleanName(s(l?.[3], 300)),
    parent: cleanName(s(l?.[4], 300)).replace(/^\W*Primary$/i, ""), open: Math.round(amt(l?.[5]) * 100) / 100,
    gstin: s(l?.[6], 15).trim().toUpperCase(), pan: s(l?.[7], 10).trim().toUpperCase(), state: s(l?.[9], 60).trim(), dtype: deducteeType(l), tds: ledTds(l), pay: ledPay(l) }))
    .filter((r: any) => r.name && !seen.has(r.name) && seen.add(r.name));
  out.ledgers = rows.length;
  if (!rows.length) return reply(200, out);
  const { data: allG, error: eg } = await db.from("tally_groups").select("name, parent").eq("book_id", book);
  if (eg) throw new Error(eg.message);
  const up = new Map((allG || []).map((g: any) => [String(g.name).toLowerCase(), g.parent || ""]));
  const chain = (p: string) => { const c: string[] = []; while (p && c.length < 30 && !c.some((x) => x.toLowerCase() === p.toLowerCase())) { c.push(p); p = up.get(p.toLowerCase()) || ""; } return c; };
  const cols = "name, parent, open, open_sent" + (m32 ? ", tally_guid, alter_id" : "");
  const byGuid = new Map<string, any>(m32 ? (await selectIn(cols, book, "tally_guid", rows.map((r: any) => r.guid).filter(Boolean))).map((g: any) => [String(g.tally_guid), g]) : []);
  const byName = new Map<string, any>((await selectIn(cols, book, "name", rows.map((r: any) => r.name))).map((g: any) => [String(g.name), g]));
  const fresh: Record<string, unknown>[] = [], opened: Record<string, unknown>[] = [], plain: Record<string, unknown>[] = [];
  const aliases: Record<string, unknown>[] = [];
  // migration 130 (c): a book whose stored openings tie takes no opening from an undated read (a bridge before 2.5.0): a new
  // ledger is added at nil and a changed opening left; what was sent is kept (tally_openings_held, stage kept)
  // (review of 2.5.0: the book's sum is asked only when an opening would change, once a call)
  let keepOpenV: boolean | null = null;
  // 30-Oct-2026: changes read as at another day than FinCom's first day of the book never change an opening
  // (2.5.1: the words name both days, and the kept openings are recorded with the day they were read as at)
  let bookFrom = "";
  const wrongDay = async () => { const at = openingsAtOf(body); if (!at || !(await has130())) return false; const { data: bk } = await db.from("tally_books").select("from_date").eq("book_id", book).maybeSingle(); bookFrom = bk?.from_date ? String(bk.from_date).slice(0, 10) : ""; return !!bookFrom && bookFrom !== at; };
  const keepOpenFor = async () => keepOpenV ??= (await wrongDay()) || (!openingsAtOf(body) && await has130() && (await openingsCandidate(book, [])).storedTies);
  const keptOpen: [string, number][] = [];
  for (const r of rows) {
    const g = r.guid ? byGuid.get(r.guid) : undefined;
    let have = g || byName.get(r.name);
    if (!have) {
      const c = chain(r.parent);
      const keepOpen = r.open !== 0 && await keepOpenFor();
      const o: Record<string, unknown> = { book_id: book, firm_id: firm, name: r.name, parent: r.parent, chain: c, primary_group: c.length ? c[c.length - 1] : "", open: keepOpen ? 0 : r.open, open_sent: keepOpen ? 0 : r.open };
      if (keepOpen) keptOpen.push([r.name, r.open]);
      if (m28) { o.gstin = r.gstin || null; o.pan = r.pan || null; }
      if (m40 && r.state) o.state = r.state;
      if (m57 && r.dtype !== null) o[DTYPE] = r.dtype;
      if (m73 && r.tds) Object.assign(o, r.tds);
      if (m74 && r.pay) Object.assign(o, r.pay);
      if (m32) { o.tally_guid = r.guid || null; o.alter_id = r.alter; }
      fresh.push(o);
      continue;
    }
    if (m32 && have.alter_id !== null && have.alter_id !== undefined && Number(have.alter_id) > r.alter) continue;   // FinCom has a newer one
    // the owner's decision of 15-Oct-2026 (migration 89; replaces 2.3.2's "a ledger change renames nothing"): the same Tally
    // GUID under a new name, no other ledger of FinCom's with that name: FinCom's ledger renamed as in Tally
    // (tally_ledger_rename_from_tally: tally_ledger_rename's cascade and trial-balance check, the old name kept as an alias,
    // all or nothing). Refused (the trial balance would change): nothing changed, held with words in the database, said here,
    // and 2.3.1's alias below keeps the entries applying under FinCom's name. Without migration 89: 2.3.1's alias, as before
    let renamed = false;
    if (have.name !== r.name && g !== undefined && r.guid && !byName.has(r.name)) {
      const { data: rn, error: re } = await db.rpc("tally_ledger_rename_from_tally", { p_book: book, p_guid: r.guid, p_from: have.name, p_to: r.name });
      if (!re && (rn as any)?.renamed === true) {
        kept.push(("'" + have.name + "' renamed to '" + r.name + "' as in Tally (the owner's decision of 15-Oct-2026): its entries follow, the trial balance unchanged; the old name kept as an alias").slice(0, 300));
        console.log("tally-ingest ledger_changes: renamed as in Tally", book, JSON.stringify({ from: have.name, to: r.name, guid: r.guid, lines: (rn as any)?.lines ?? null }));
        have = { ...have, name: r.name };
        byName.set(r.name, have);
        renamed = true;
      } else if (re && missingFn(String(re.message || ""))) {
        kept.push(("'" + have.name + "' is named '" + r.name + "' in Tally now: not renamed (migration 89 is not applied; the name stays)").slice(0, 300));
      } else {
        const why = re ? "it could not be made: " + String(re.message || "").slice(0, 120) : String((rn as any)?.words || (rn as any)?.note || "refused");
        kept.push(("'" + have.name + "' is named '" + r.name + "' in Tally now: not renamed (" + why + "); nothing was changed").slice(0, 300));
        if (re && !renameRefused(re)) fail("ledger_rename", re);
        console.log("tally-ingest ledger_changes: rename from Tally not made, held", book, have.name, "->", r.name, why.slice(0, 200));
      }
    }
    if (have.name !== r.name) {
      if (!(g !== undefined && r.guid && !byName.has(r.name))) kept.push(("'" + have.name + "' is named '" + r.name + "' in Tally now: that name is another ledger's in FinCom (the name stays)").slice(0, 300));
      // 2.3.1 (the owner's decision of 06-Oct-2026, migration 59): the same Tally GUID under a new name not renamed: recorded,
      // so an entry using the new name is applied under FinCom's ledger without asking Tally again. Only by GUID, and only
      // when no other ledger of FinCom's has the new name
      if (!renamed && g !== undefined && r.guid && !byName.has(r.name)) {
        // review H2: a fetch by this very name (why "wanted") confirms the GUID; the counter's sighting records it unconfirmed
        const at = new Date().toISOString();
        aliases.push({ book_id: book, firm_id: firm, tally_name: r.name, fincom_name: have.name, tally_guid: r.guid, seen_at: at, ended_at: null, confirmed_at: why === "wanted" ? at : null });
      }
    }
    if (String(have.parent || "") !== r.parent) kept.push(("'" + have.name + "' is in the group '" + (r.parent || "Primary") + "' in Tally, '" + (have.parent || "Primary") + "' in FinCom: the move is left for 2.3.2 (the group stays)").slice(0, 300));
    if (m32 && g === undefined && have.tally_guid && r.guid && have.tally_guid !== r.guid) kept.push(("'" + have.name + "' has another Tally GUID in FinCom: its fields are brought up to date, the GUID stays").slice(0, 300));
    const c = chain(String(have.parent || ""));
    const o: Record<string, unknown> = { book_id: book, firm_id: firm, name: have.name, parent: have.parent ?? "", chain: c, primary_group: c.length ? c[c.length - 1] : "" };
    if (m28) { o.gstin = r.gstin || null; o.pan = r.pan || null; }
    if (m40 && r.state) o.state = r.state;
    if (m57 && r.dtype !== null) o[DTYPE] = r.dtype;
    if (m73 && r.tds) Object.assign(o, r.tds);
    if (m74 && r.pay) Object.assign(o, r.pay);
    if (m32) { o.alter_id = r.alter; if (!have.tally_guid && r.guid && !byGuid.has(r.guid)) o.tally_guid = r.guid; }
    const was = have.open_sent ?? have.open, sent = was === null || was === undefined ? null : Math.round(Number(was) * 100) / 100;
    if ((sent === null || sent !== r.open) && await keepOpenFor()) { keptOpen.push([have.name, r.open]); plain.push(o); }
    else if (sent === null || sent !== r.open) opened.push({ ...o, open: r.open, open_sent: r.open });
    else plain.push(o);
  }
  // one upsert per shape (the same keys in every row of a call)
  const shape = (o: Record<string, unknown>) => Object.keys(o).sort().join(",");
  for (const set of [fresh, opened, plain]) {
    const groups = new Map<string, Record<string, unknown>[]>();
    for (const o of set) groups.set(shape(o), [...(groups.get(shape(o)) || []), o]);
    for (const g of groups.values()) {
      for (let i = 0; i < g.length; i += 1000) {
        const error = await upsertLedgers(g.slice(i, i + 1000));
        if (error) throw new Error(error.message);
      }
    }
  }
  out.added = fresh.length; out.updated = opened.length + plain.length;
  await endStaleAliases(book, rows);     // review H2: before the new ones are recorded
  if (aliases.length) {
    const { error } = await db.from("tally_ledger_aliases").upsert(aliases, { onConflict: "book_id,tally_name" });
    if (error) { fail("ledger_changes", error); console.log("tally-ingest ledger_changes: the new names not recorded (migration 59):", book, String(error.message || "").slice(0, 200)); }
    else for (const a of aliases) kept.push(("entries using '" + a.tally_name + "' are applied under '" + a.fincom_name + "' (FinCom's name, not renamed)").slice(0, 300));
  }
  if (keptOpen.length) {
    const at = openingsAtOf(body);
    await openingsHold(book, OPEN_SRC.changes, null, at || null, keptOpen, "kept", 0);
    kept.push((at ? keptOpen.length + " opening(s) as at " + at + " not taken: FinCom's books of this company begin on " + bookFrom
      : keptOpen.length + " opening(s) not taken: an undated read never changes openings that add up to nil (FinCom Bridge 2.5.0 reads them as at the books' beginning)").slice(0, 300));
  }
  if (fresh.length || opened.length) {
    const { error } = await db.rpc("tally_year_openings", { p_book: book });
    if (error) kept.push(("year openings: " + error.message).slice(0, 300));
  }
  console.log("tally-ingest ledger_changes", book, why, JSON.stringify({ ...out, after: body.after ?? null, upto: body.upto ?? null, kept: kept.slice(0, 5) }));
  return reply(200, out);
}
// Migration 45: the posting window of a job's last posts_update, {a0, a1, vouchersCreated, mastersCreated, guid}: whole numbers
// 0..10^15 (below), a1 not below a0; anything else ignored with a log line. guid: the company GUID the bridge read in its
// company check (the review's M1: the gap check counts a window only for the book's own company GUID). Saved only after the
// update's own checks passed (the review's L8: never for a cancelled job, a late or a settled update). Never fails the
// update (a cloud without 45: skipped)
const WIN_MAX = 1e15;
const winNum = (v: unknown) => typeof v === "number" && Number.isInteger(v) && v >= 0 && v < WIN_MAX ? v : typeof v === "string" && /^\d{1,15}$/.test(v) && Number(v) < WIN_MAX ? Number(v) : null;
async function postWindow(firm: string, dev: any, job: string, w: any) {
  const a0 = winNum(w?.a0), a1 = winNum(w?.a1), vch = winNum(w?.vouchersCreated ?? 0), mst = winNum(w?.mastersCreated ?? 0);
  if (!w || typeof w !== "object" || a0 === null || a1 === null || vch === null || mst === null || a1 < a0) {
    console.log("tally-ingest posts_update: posting window ignored (whole numbers 0..10^15, a1 not below a0)", job, JSON.stringify(w).slice(0, 200));
    return;
  }
  try {
    const guid = typeof w.guid === "string" ? w.guid.trim().slice(0, 100) : typeof w.companyGuid === "string" ? w.companyGuid.trim().slice(0, 100) : "";
    const { data, error } = await db.rpc("tally_post_window_save", { p_firm: firm, p_job: job, p_device: dev.id, p_a0: a0, p_a1: a1, p_vch: vch, p_mst: mst, p_guid: guid || null });
    if (error) { if (!/could not find|does not exist|schema cache|no such function/i.test(String(error.message || ""))) { fail("posting_window", error); console.log("tally-ingest posts_update: posting window", job, String(error.message || "").slice(0, 200)); } return; }
    if ((data as any)?.ok === false) { fail("posting_window", String((data as any)?.error || "")); console.log("tally-ingest posts_update: posting window not kept", job, String((data as any)?.error || "").slice(0, 200)); }
  } catch (e) { fail("posting_window", e); console.log("tally-ingest posts_update: posting window", job, (e as Error).message); }
}
// Phase 2 (migration 44): the recorder's lines. Each line is cleaned (strings cut, known events only, the voucher's XML
// read with parse.js into the days path's shape: [{guid, alter, type, no, party, narr, cancel, opt, gstin, pos, ref,
// refDate, cmp, fid, day}] and [[guid, ledger, amount, hsn, rate, bills]]), then tally_recorder_apply stores every line
// and applies it once (the same change from two computers: 'duplicate'). A line with no GUID is held there, never a new row
// review 47/48 L5: a database error's own text goes to the function's log only; the caller gets plain words
function dbFail(where: string, error: any, words: string) {
  fail(where, error); console.error("tally-ingest " + where + ":", String(error?.code || ""), String(error?.message || error || "").slice(0, 500));
  return new Error(words);
}
const RECORDER_EVENTS = new Set(["created", "altered", "deleted", "cancelled", "imported", "ledger_created", "ledger_altered", "ledger_renamed", "ledger_deleted"]);
// next-masterhook (migration 66): the add-on's master forms (Pay Head, Stock Item, Godown: the ones it hooks, proven on real
// TallyPrime 7.1), HEADS ONLY: kept in tally_recorder_masters by tally_recorder_masters_save, never applied to the books, never
// with a body. Review L3 of 2.4.0 part 2: a Unit or Employee line (not hooked, not proven) is refused, 'failed' with words
const MASTER_EVENTS = new Set(["master_created", "master_altered", "master_deleted"]);
const MASTER_TYPES = new Set(["Pay Head", "Stock Item", "Godown"]);
function cleanMasterLine(x: any, me: { id: string }): { line?: Record<string, unknown>; bad?: string } {
  const s = (v: unknown, n: number) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "";
  const mt = s(x?.master_type, 40);
  if (!MASTER_TYPES.has(mt)) return { bad: "unknown master type: " + (mt || "(none)") };
  const alterN = Number(x?.alter_id), alter = x?.alter_id !== null && x?.alter_id !== "" && Number.isInteger(alterN) && alterN >= 0 && alterN < 1e15 ? alterN : null;
  const at = Date.parse(s(x?.saved_at, 40));
  return { line: { line_id: s(x?.line_id, 80), event: s(x?.event, 40), master_type: mt, name: cleanName(s(x?.name, 300)) || null, parent: cleanName(s(x?.parent, 300)) || null,
    object_guid: s(x?.object_guid, 100) || null, master_id: s(x?.master_id, 40), alter_id: alter, saved_at: isNaN(at) ? null : new Date(at).toISOString(),
    pc: s(x?.pc, 60), user: s(x?.user, 60), company_guid: s(x?.company_guid, 100), bridge: me.id } };
}
const MAX_RECORDER_LINES = 500, MAX_RECORDER_XML = 2 * 1024 * 1024, QUEUE_OVER = 50;
// 2.4.1: an ISO time the bridge sent (not more than 5 minutes ahead of now), else ""
function bridgeTime(v: unknown): string {
  const t = typeof v === "string" ? v.trim().slice(0, 40) : "";
  if (!/^\d{4}-\d\d-\d\dT\d\d:\d\d(:\d\d(\.\d{1,9})?)?(Z|[+-]\d\d:\d\d)$/i.test(t)) return "";
  const ms = Date.parse(t);
  return isNaN(ms) || ms > Date.now() + 300000 ? "" : new Date(ms).toISOString();
}
const notReady44 = (e: any) => !!e && /tally_recorder_apply|tally_start_point|could not find|does not exist|schema cache/i.test(String(e.message || ""));
function cleanRecorderLine(x: any, me: { id: string }): { line?: Record<string, unknown>; bad?: string } {
  const s = (v: unknown, n: number) => typeof v === "string" || typeof v === "number" ? String(v).trim().slice(0, n) : "";
  const event = s(x?.event, 40);
  if (!RECORDER_EVENTS.has(event)) return { bad: "unknown event: " + (event || "(none)") };
  const alterN = Number(x?.alter_id), alter = x?.alter_id !== null && x?.alter_id !== "" && Number.isInteger(alterN) && alterN >= 0 && alterN < 1e15 ? alterN : null;
  const d8 = s(x?.vch_date, 10).replace(/-/g, ""), day = isDay(d8) ? iso(d8) : null;
  const at = Date.parse(s(x?.saved_at, 40)), ms = Number(x?.save_ms);
  const ledgers = (Array.isArray(x?.ledgers) ? x.ledgers : []).slice(0, 50).map((l: any) => Array.isArray(l) ? { guid: s(l[0], 100), name: cleanName(s(l[1], 300)) } : { guid: s(l?.guid, 100), name: cleanName(s(l?.name, 300)) }).filter((l: any) => l.guid || l.name);
  const line: Record<string, unknown> = { line_id: s(x?.line_id, 80), event, saved_at: isNaN(at) ? null : new Date(at).toISOString(), pc: s(x?.pc, 60), user: s(x?.user, 60),
    company_guid: s(x?.company_guid, 100), bridge: me.id, object_guid: s(x?.object_guid, 100) || null, master_id: s(x?.master_id, 40), alter_id: alter,
    vch_type: s(x?.vch_type, 60), vch_no: s(x?.vch_no, 60), vch_date: day, ledgers, save_ms: Number.isFinite(ms) && ms >= 0 && ms < 3.6e6 ? Math.round(ms * 1000) / 1000 : null };
  if (event.startsWith("ledger_")) { line.name = cleanName(s(x?.name, 300)) || null; line.from = cleanName(s(x?.from, 300)) || null; line.to = cleanName(s(x?.to, 300)) || null; }
  // re-review M-B (06-Oct-2026): a cancel without an AlterID carries Tally's voucher counter at the time of the cancel (the
  // bridge's vch_counter, from FinComCompany): kept in the payload (vchCounter), migration 57 cancels again only a body of
  // that GUID at or below it. Never on a delete (always deleted again) nor with an AlterID
  const vc = Number(x?.vch_counter);
  if (event === "cancelled" && alter === null && typeof x?.vch_counter === "number" && Number.isInteger(vc) && vc > 0 && vc < 1e15) line.vchCounter = vc;
  const xml = typeof x?.xml === "string" ? x.xml : "";
  // migration 45: a short line (FinCom's own entry): its FinCom id as fid, or the text after "TDSDesk:" in the narration it
  // carries (the rule of parse.js); an id outside [A-Za-z0-9._-]{1,80} is none
  const fidRaw = s(x?.fid, 120), narr = s(x?.narration, 1000);
  // FinCom Bridge 2.2.2 (second review L-C): lineFid, a FinCom id the line carries that is NOT the entry's (a voucher copied
  // from one FinCom posted): kept as it is, and then no fid is ever taken from the narration's "TDSDesk:<id>"
  const lineFidRaw = s(x?.lineFid, 120), lineFid = /^[A-Za-z0-9._-]{1,80}$/.test(lineFidRaw) ? lineFidRaw : "";
  const fid = /^[A-Za-z0-9._-]{1,80}$/.test(fidRaw) ? fidRaw : (lineFid ? "" : ((narr.match(/TDSDesk:([A-Za-z0-9._-]{1,80})/) || [])[1] || ""));
  if (lineFid) line.lineFid = lineFid;
  if (fid && !event.startsWith("ledger_")) { line.fid = fid; if (!xml) line.short = true; }
  // migration 111: Tally's REMOTEGUID of the entry when a line carries it (kept as sent, in the payload): the posting register's
  // second key besides the TDSDesk tag (the bridge of today sends none; nothing else reads it)
  const rg = s(x?.remoteGuid ?? x?.remote_guid, 120);
  if (/^[A-Za-z0-9._-]{1,120}$/.test(rg) && !event.startsWith("ledger_")) line.remoteGuid = rg;
  // bridge 2.2.2 (migration 51): the add-on's ids did not belong together (idsMismatch, the add-on's GUID as lineGuid, for
  // information only), and the bridge's plain reason when the line goes without the entry's body (heldWhy)
  if (x?.idsMismatch === true) line.idsMismatch = true;
  const lg = s(x?.lineGuid, 100); if (lg) line.lineGuid = lg;
  const hw = noUploadAsk(s(x?.heldWhy, 300)).slice(0, 300); if (hw) line.heldWhy = hw;     // (24-Nov-2026: never an ask for an upload)
  // bridge 2.3.0 review H1: a cancel / delete the bridge's own Tally does not show happened there (guidHeld): kept held,
  // never resolved from FinCom's record (guidsFromRecord)
  if (x?.guidHeld === true && (event === "deleted" || event === "cancelled")) line.guidHeld = true;
  // next-outbox (migration 63): a bridge after 2.3.1 sends "again" on every line ("" on a first send, "items" / "ledger" on
  // a deliberate resend of a ":resolved" line): kept as sent (in the payload too); the database answers a repeat of the
  // same line id and marker "already have", never storing it twice. An older bridge sends no key: none is added
  if (typeof x?.again === "string") line.again = s(x.again, 20);
  // 2.4.1: the bridge's own clock when it read the line (received_at) kept in the payload (tally-ingest dropped it before)
  const ra = bridgeTime(x?.received_at);
  if (ra) line.received_at = ra;
  line.payload = { ...line, xmlBytes: xml.length || undefined };
  if (xml && ["created", "altered", "imported"].includes(event)) {
    if (xml.length > MAX_RECORDER_XML) return { bad: "the entry's XML is larger than FinCom takes (" + xml.length + " characters)" };
    const r = parseDay(xml);
    // the days path's shape, each voucher with its own date (Tally's, from the XML); the line's own voucher (its GUID) and
    // that voucher's lines alone: the rest of the add-on's XML is never stored with the line (review L1)
    const og = line.object_guid as string | null;
    line.vouchers = og ? r.vouchers.filter((v: any) => v?.guid === og).map((v: any) => ({ ...dayVouchers({ vouchers: [v] })[0], day: isDay(v.date) ? iso(v.date) : day })) : [];
    // 2.2.2 (second review L-C): a copied FinCom id (lineFid) is not the entry's, from the body's narration either
    if (lineFid && !fid) line.vouchers = (line.vouchers as any[]).map((v: any) => ({ ...v, fid: null }));
    // bridge 2.3.1 (the owner's decision of 06-Oct-2026: "let blanks through for every field the 2.3.1 request fetches in
    // full; keep the guard only for lines from a bridge older than 2.3.1 that did not ask for the field"): the bridge marks a
    // line "full": true only when its body is the answer to its 2.3.1 entry request (FinComVoucherByMaster / ByNumber), whose
    // fetch has the party GSTIN, place of supply, ref, ref date, company GSTIN and the lines' HSN and rate. Its voucher goes
    // "full": true, so migration 56's keep passes it as sent (a blank is Tally's) and 56's repair skips it. Never guessed from
    // the body: no marker (a 2.3.0 bridge, the add-on's own XML), no "full" (56 keeps). The Day Book path never marks
    if (x?.full === true) line.vouchers = (line.vouchers as any[]).map((v: any) => ({ ...v, full: true }));
    line.lines = og ? dayLines(r).filter((l: any) => Array.isArray(l) && l[0] === og) : [];
    // guard-230 (review: bridge 2.3.x reads an entry's body with ALLLEDGERENTRIES only; an item invoice's sales or purchase
    // ledger may sit only under ALLINVENTORYENTRIES' ACCOUNTINGALLOCATIONS, so such a body would come without it): the body
    // is accepted only when the line's voucher has at least 2 ledger lines adding up to 0 (parse.js keeps Tally's signed
    // AMOUNTs, Dr negative, so a whole entry sums to 0) within 0.01. Else the body is not sent (vouchers [], lines []) and
    // the line is held for want of its body (migrations 50-51) with these words as heldWhy (in the payload too). A
    // cancelled voucher with no lines is kept as before. The Day Book upload (days) is read as before and settles it
    const bv = (line.vouchers as any[])[0], bl = line.lines as any[];
    // round 64: an entry with no accounting effect in Tally (an order, a delivery note: parse.js nonAccounting) is taken as it
    // is, marked not in the books (opt): its lines need not total zero
    if (bv && !(bv.cancel && !bl.length) && !bv.nonAcc) {
      const sum = Math.round(bl.reduce((a: number, l: any) => a + (Number(l[2]) || 0), 0) * 100) / 100;
      if (bl.length < 2 || Math.abs(sum) > 0.01) {
        const why = "the entry's details from Tally are incomplete (" + (bl.length < 2 ? "fewer than two ledger lines came"
          : hasInventory(xml, og as string) ? "its lines do not add up: an item invoice's sales or purchase ledger may not have come" : "its lines do not add up")
          + "): FinCom reads this day from Tally again by itself to settle it";
        console.log("tally-ingest recorder_lines: body not taken (" + bl.length + " lines, sum " + sum + ")", line.line_id, og);
        line.vouchers = []; line.lines = []; line.heldWhy = why;
        (line.payload as Record<string, unknown>).heldWhy = why;
      } else if (Array.isArray(bv.checks) && bv.checks.length) {
        // bridge 2.3.1, the owner's rule after review (06-Oct-2026): an entry is HELD only when its ledger lines do not total
        // zero (the balance guard above). Every other mismatch (item taxable value plus tax against the ledger lines, the
        // per-item tax FinCom works out, bill-wise or cost centres against their line) APPLIES the entry as Tally has it and
        // keeps the plain words for a person: tally_vouchers.check_notes (migration 57, from the voucher's checks) and the
        // line's payload (checkNotes, shown in Sync activity). GST on freight or packing has no item line, and round-off or
        // discounts make the worked-out tax differ: holding would keep valid invoices out
        console.log("tally-ingest recorder_lines: applied with notes for checking", line.line_id, og, bv.checks);
        (line.payload as Record<string, unknown>).checkNotes = bv.checks.slice(0, 20);
      }
    }
  }
  return { line };
}
// guard-230: the voucher element of this GUID (else the whole XML) carries inventory entries
function hasInventory(xml: string, guid: string): boolean {
  let el = xml;
  const m = new RegExp("<GUID(?:\\s[^>]*)?>\\s*" + guid.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\s*</GUID>").exec(xml);
  if (m) {
    const a = xml.lastIndexOf("<VOUCHER ", m.index), z = xml.indexOf("</VOUCHER>", m.index);
    if (a >= 0 && z > a) el = xml.slice(a, z);
  }
  return /<(?:ALL)?INVENTORYENTRIES\.LIST[\s>]/.test(el);
}
// Bridge 2.3.1, part B (the owner's scope of 06-Oct-2026: "If an entry uses a ledger FinCom does not have, fetch the ledger
// first, then apply the entry"). A recorder line whose entry body (read from the add-on's or Tally's XML; never a short line,
// FinCom's own posting) names a ledger the book's ledger list has no row of (by its clean name, else the same name in other
// capitals; a row marked gone counts as had) is not applied: its body is not sent (vouchers [], lines []) and the database
// holds it for want of its body (migrations 50-51) with the words "waiting for the ledger '<name>' from Tally" (heldWhy, in
// the payload too, with the names as waitLedgers). The beat names those ledgers (ledgersWanted); the bridge asks its own
// Tally for each by name and sends it (kind ledger_changes); once every ledger is in, the beat lists the line for refetch and
// the bridge sends the entry again ("<line id>:resolved"), applied then. The balance guard (guard-230) goes first: a body it
// held is not looked at. A book with no ledger list yet holds nothing (every name would be unknown); a ledger list that
// cannot be read holds nothing (as before 2.3.1). No migration
const LEDGER_WAIT = "waiting for the ledger";
function ledgerWaitWords(names: string[]): string {
  const q = names.slice(0, 5).map((n) => "'" + n + "'").join(", ") + (names.length > 5 ? " and " + (names.length - 5) + " more" : "");
  return ((names.length === 1 ? LEDGER_WAIT + " " : LEDGER_WAIT + "s ") + q + " from Tally (FinCom does not have " + (names.length === 1 ? "it" : "them")
    + " yet; the bridge fetches " + (names.length === 1 ? "it" : "them") + ", then the entry is applied)").slice(0, 300);
}
// the names of these the book's ledger list has no row of (exact clean name, else the same name in other capitals); null
// when the list cannot be read or the book has none yet (then nothing is held)
// re-review M-A (06-Oct-2026): an alias never maps an entry by itself. A held line's name is no longer missing only when it
// is in the ledger list, or when a fetch by that name made AFTER the line was held (the alias's confirmed_at above the hold)
// gave the alias's GUID. Missing (and so wanted again by name) otherwise: every use of an alias has its own fetch
type LedgerWaitState = { raw: Set<string>; al: Map<string, { fincom: string; at: number }> };
async function ledgerWaitState(book: string, names: string[]): Promise<LedgerWaitState | null> {
  const raw = await ledgersMissingRaw(book, names);
  if (!raw) return null;
  return { raw, al: raw.size ? await ledgerAliases(book, [...raw]) : new Map() };
}
function stillMissing(m: LedgerWaitState, name: string, holdAt: number): boolean {
  if (!m.raw.has(name)) return false;
  const a = m.al.get(name);
  return !(a && Number.isFinite(holdAt) && a.at > holdAt);
}
// bridge 2.3.1 (the owner's decision of 06-Oct-2026, migration 59): a ledger renamed in Tally and fetched for an unknown name.
// The names of these that Tally gave to a ledger FinCom holds under another name (tally_ledger_aliases: same Tally GUID,
// recorded by ledger_changes), each with FinCom's name, when FinCom's ledger is still in the book's list. An entry using
// such a name is applied under FinCom's ledger and never waits for it. Empty on any error (a cloud without 59: as before)
async function ledgerAliases(book: string, names: string[]): Promise<Map<string, { fincom: string; at: number }>> {
  const out = new Map<string, { fincom: string; at: number }>();
  try {
    const want = [...new Set(names.filter(Boolean))].slice(0, 2000);
    const rows: any[] = [];
    for (let i = 0; i < want.length; i += 150) {
      const { data, error } = await db.from("tally_ledger_aliases").select("tally_name, fincom_name, confirmed_at, ended_at").eq("book_id", book).in("tally_name", want.slice(i, i + 150));
      if (error) { fail("renamed_ledgers", error); console.log("tally-ingest: the renamed ledgers not read (migration 59):", book, String(error.message || "").slice(0, 200)); return out; }
      rows.push(...(data || []));
    }
    // review H2 (06-Oct-2026): only a valid alias: confirmed by a fetch by its name (confirmed_at) and not ended (ended_at).
    // An unconfirmed or ended one: the entry is held and the ledger fetched by its name (which confirms it, or brings a new
    // ledger of that name)
    const pairs = rows.filter((r: any) => r?.confirmed_at && !r?.ended_at).map((r: any) => [String(r?.tally_name || ""), String(r?.fincom_name || ""), Date.parse(String(r.confirmed_at))] as [string, string, number])
      .filter(([a, b, t]) => a && b && a !== b && Number.isFinite(t));
    if (!pairs.length) return out;
    const gone = await ledgersMissingRaw(book, pairs.map(([, b]) => b));
    if (!gone) return out;
    for (const [a, b, t] of pairs) if (!gone.has(b)) out.set(a, { fincom: b, at: t });
  } catch (e) {
    fail("renamed_ledgers", e); console.log("tally-ingest: the renamed ledgers not read:", book, String((e as Error)?.message || e).slice(0, 200));
  }
  return out;
}
// a line's entry under FinCom's ledger names (the aliases above): the ledger lines' names, the party, and the ledger / party
// named in its details; amounts, dates and everything else untouched (the lines total what they did)
function mapLedgerNames(l: Record<string, any>, al: Map<string, string>): string[] {     // al: Tally's name -> FinCom's
  const used = new Set<string>();
  const m = (n: unknown) => { const k = String(n ?? ""); if (al.has(k)) { used.add(k); return al.get(k)!; } return n; };
  l.lines = (l.lines as any[]).map((x: any) => Array.isArray(x) && al.has(String(x[1] ?? "")) ? [x[0], m(x[1]), ...x.slice(2)] : x);
  l.vouchers = (l.vouchers as any[]).map((v: any) => {
    if (!v || typeof v !== "object") return v;
    const o: Record<string, any> = { ...v, party: m(v.party) };
    for (const k of ["items", "costs", "banks", "tds", "dues"]) {
      if (Array.isArray(v[k])) o[k] = v[k].map((x: any) => x && typeof x === "object" ? { ...x, ...("ledger" in x ? { ledger: m(x.ledger) } : {}), ...("party" in x ? { party: m(x.party) } : {}) } : x);
    }
    return o;
  });
  return [...used];
}
// review H2 (06-Oct-2026): the aliases these ledger rows prove stale end (ended_at; kept, never removed): one whose GUID is
// seen under another name (renamed again), one whose name is seen with another GUID (a new ledger of that name). Nothing
// fails without migration 59
async function endStaleAliases(book: string, rows: { guid: string; name: string }[]) {
  try {
    const gs = [...new Set(rows.map((r) => r.guid).filter(Boolean))].slice(0, 2000), ns = [...new Set(rows.map((r) => r.name).filter(Boolean))].slice(0, 2000);
    if (!gs.length && !ns.length) return;
    const have: any[] = [];
    for (const [col, vals] of [["tally_guid", gs], ["tally_name", ns]] as [string, string[]][]) {
      for (let i = 0; i < vals.length; i += 150) {
        const { data, error } = await db.from("tally_ledger_aliases").select("tally_name, fincom_name, tally_guid, ended_at").eq("book_id", book).in(col, vals.slice(i, i + 150));
        if (error) return;
        have.push(...(data || []));
      }
    }
    const byGuid = new Map(rows.filter((r) => r.guid).map((r) => [r.guid, r.name])), byName = new Map(rows.filter((r) => r.name).map((r) => [r.name, r.guid]));
    const end = [...new Set(have.filter((a: any) => !a?.ended_at && (
      // 15-Oct-2026 (migration 89): an old name kept for a ledger renamed as in Tally points at the GUID's name now: kept
      (byGuid.has(String(a.tally_guid)) && byGuid.get(String(a.tally_guid)) !== String(a.tally_name) && byGuid.get(String(a.tally_guid)) !== String(a.fincom_name ?? "")) ||
      (byName.has(String(a.tally_name)) && byName.get(String(a.tally_name)) && byName.get(String(a.tally_name)) !== String(a.tally_guid)))).map((a: any) => String(a.tally_name)))];
    for (let i = 0; i < end.length; i += 150) {
      const { error } = await db.from("tally_ledger_aliases").update({ ended_at: new Date().toISOString() }).eq("book_id", book).in("tally_name", end.slice(i, i + 150));
      if (error) { fail("ledger_aliases", error); console.log("tally-ingest: stale ledger aliases not ended:", book, String(error.message || "").slice(0, 200)); return; }
    }
    if (end.length) console.log("tally-ingest: ledger aliases ended (renamed again, or the name now another ledger's):", book, JSON.stringify(end.slice(0, 10)));
  } catch (e) {
    fail("ledger_aliases", e); console.log("tally-ingest: stale ledger aliases not read:", book, String((e as Error)?.message || e).slice(0, 200));
  }
}
async function ledgersMissingRaw(book: string, names: string[]): Promise<Set<string> | null> {
  try {
    const want = [...new Set(names.filter(Boolean))].slice(0, 2000);
    if (!want.length) return new Set();
    const { data: any1, error: e1 } = await db.from("tally_ledgers").select("name").eq("book_id", book).limit(1);
    if (e1 || !Array.isArray(any1) || !any1.length) return null;
    const have = new Set((await selectIn("name", book, "name", want)).map((r: any) => String(r.name)));
    const miss = want.filter((n) => !have.has(n));
    for (const n of miss.slice(0, 20)) {
      const { data, error } = await db.from("tally_ledgers").select("name").eq("book_id", book).ilike("name", n.replace(/[\\%_]/g, (c) => "\\" + c)).limit(1);
      if (error) return null;
      if (Array.isArray(data) && data.length) have.add(n);
    }
    return new Set(miss.filter((n) => !have.has(n)));
  } catch (e) {
    fail("entry_ledgers", e); console.log("tally-ingest: the ledger list not read for the ledgers an entry uses:", book, String((e as Error)?.message || e).slice(0, 200));
    return null;
  }
}
async function ledgerWait(book: string, send: Record<string, any>[]) {
  const look = send.filter((l) => l.short !== true && !l.heldWhy && Array.isArray(l.vouchers) && l.vouchers.length && Array.isArray(l.lines) && l.lines.length);
  if (!look.length) return;
  const st = await ledgerWaitState(book, look.flatMap((l) => (l.lines as any[]).map((x: any) => String(x?.[1] ?? ""))));
  if (!st || !st.raw.size) return;
  // 2.3.1 (migration 59): a name Tally gave to a ledger FinCom holds under another name: the entry goes under FinCom's
  // ledger (said in the payload as renamedLedgers, the note for 2.3.2), never a second ledger. Re-review M-A: only an entry
  // that comes again for its own hold (its ":resolved") after a fetch by that name made since the hold gave the alias's
  // GUID; any other entry naming it is held and the ledger fetched by its name (each use its own fetch)
  const holds = await ledgerHoldTimes(book, look.map((l) => String(l.line_id || "")).filter((id) => id.endsWith(":resolved")).map((id) => id.slice(0, -9)));
  for (const l of look) {
    const id = String(l.line_id || ""), holdAt = id.endsWith(":resolved") ? (holds.get(id.slice(0, -9)) ?? NaN) : NaN;
    const use = new Map<string, string>();
    for (const n of new Set((l.lines as any[]).map((x: any) => String(x?.[1] ?? "")))) {
      const a = st.al.get(n);
      if (st.raw.has(n) && a && !stillMissing(st, n, holdAt)) use.set(n, a.fincom);
    }
    if (!use.size) continue;
    const used = mapLedgerNames(l, use);
    if (!used.length) continue;
    const ren = Object.fromEntries(used.map((n) => [n, use.get(n)]));
    console.log("tally-ingest recorder_lines: ledger renamed in Tally (confirmed by a fetch for this hold), applied under FinCom's name", l.line_id, JSON.stringify(ren));
    l.payload = { ...(l.payload || {}), renamedLedgers: ren };
  }
  const miss = new Set([...st.raw]);
  for (const l of look) {
    const all = [...new Set((l.lines as any[]).map((x: any) => String(x?.[1] ?? "")).filter((n) => miss.has(n)))];
    // review L4 (06-Oct-2026): a name a TDL string cannot hold (the bridge's ledNameOK: a quote mark, a control character,
    // over 200 characters) can never be asked from Tally by its name: said in plain words, never named in ledgersWanted
    const bad = all.filter((n) => !askableName(n)), names = all.filter(askableName).slice(0, 10);
    if (!all.length) continue;
    const why = bad.length
      ? ("the ledger " + bad.slice(0, 3).map((n) => "'" + n + "'").join(", ") + " is not in FinCom and cannot be fetched from Tally by its name (a quote mark or a line break in it): press Update now for the ledger list to settle it").slice(0, 300)
      : ledgerWaitWords(names);
    console.log("tally-ingest recorder_lines: " + why, l.line_id, l.object_guid);
    l.vouchers = []; l.lines = []; l.heldWhy = why;
    l.payload = { ...(l.payload || {}), heldWhy: why, ...(bad.length ? { unaskableLedgers: bad.slice(0, 10) } : { waitLedgers: names }) };
  }
}
// re-review M-A: when each line was last held waiting for a ledger (its own row or an earlier ":resolved" of it), by line id
async function ledgerHoldTimes(book: string, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const want = [...new Set(ids.filter(Boolean))].slice(0, 400);
  if (!want.length) return out;
  try {
    const all = want.flatMap((id) => [id, id + ":resolved"]);
    for (let i = 0; i < all.length; i += 60) {
      const { data, error } = await db.from("tally_recorder_lines").select("line_id, received_at, held_why").eq("book_id", book).in("line_id", all.slice(i, i + 60));
      if (error) return out;
      for (const r of (data || []) as any[]) {
        if (!String(r?.held_why || "").startsWith(LEDGER_WAIT)) continue;
        const base = String(r.line_id || "").replace(/:resolved$/, ""), t = Date.parse(String(r.received_at));
        if (Number.isFinite(t) && t > (out.get(base) ?? -Infinity)) out.set(base, t);
      }
    }
  } catch (e) {
    fail("ledger_holds", e); console.log("tally-ingest: the holds for a ledger not read:", book, String((e as Error)?.message || e).slice(0, 200));
  }
  return out;
}
// review L4: a name the bridge can ask Tally for (its ledNameOK: trimmed, 1-200 characters, no quote mark, no control character)
function askableName(n: string): boolean {
  return !!n && n === n.trim() && [...n].length <= 200 && !n.includes('"') && !/[\x00-\x1f\x7f]/.test(n);
}
// the ledgers a held line waits for (its payload's waitLedgers), when its words say so
function waitsFor(r: any): string[] {
  if (!String(r?.held_why || "").startsWith(LEDGER_WAIT)) return [];
  const w = r?.payload && typeof r.payload === "object" ? r.payload.waitLedgers : null;
  return Array.isArray(w) ? w.map((n: any) => String(n || "").slice(0, 300)).filter(Boolean).slice(0, 10) : [];
}
// next-renumber (the owner's decision of 08-Oct-2026, "renumbering yes"): a voucher inserted or deleted in Tally, of a type
// that renumbers, makes Tally renumber every later voucher of that type with no line for them and no AlterID moved (tally-versions
// P9r, runs 37734533866 and 37754251128). FinCom Bridge asks here which entries FinCom holds of that type from that date on, reads
// each again from Tally by its MasterID (FinComVoucherObject, the approved entry request) and sends those Tally renumbered as
// altered recorder lines. READ-ONLY: this firm's book of that company only (bookFor), that voucher type exactly, not deleted, from
// the date on; on that date only those numbered from the given number up (the series' prefix and suffix set aside: a number not
// comparable is listed); the given MasterID left out; in date and number order; at most `limit` (500 at most), `more` when there
// were more. The MasterID: the one a Tally GUID carries ("<company GUID>-<MasterID in hex>"), else the latest recorder line of
// the book under that GUID; an entry with neither is counted (unknown), not listed: it cannot be asked for by MasterID
const RENUMBER_MAX = 500;
function renumNumCmp(a: string, b: string): number | null {
  a = String(a || "").trim(); b = String(b || "").trim();
  if (!a || !b) return null;
  if (a === b) return 0;
  const dig = (c: string) => c >= "0" && c <= "9";
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  while (i > 0 && dig(a[i - 1])) i--;
  const ra = a.slice(i), rb = b.slice(i);
  let j = 0;
  while (j < ra.length && j < rb.length && ra[ra.length - 1 - j] === rb[rb.length - 1 - j]) j++;
  while (j > 0 && dig(ra[ra.length - j])) j--;
  const da = ra.slice(0, ra.length - j), db_ = rb.slice(0, rb.length - j);
  if (!/^[0-9]{1,18}$/.test(da) || !/^[0-9]{1,18}$/.test(db_)) return null;
  const x = BigInt(da), y = BigInt(db_);
  return x < y ? -1 : x > y ? 1 : 0;
}
// release-240 security review S-M1: "selfcheck" and "renumber_list" answer a computer only for a company IT named: in its
// own last heartbeat (the beat's open companies or company list, or any of its bridges' entries), or one it has sent
// recorder lines for before (that book, this device). Nothing stored for it: what the device row already keeps.
async function deviceNamed(dev: any, book: string, company: string): Promise<boolean> {
  const k = (x: unknown) => String(x ?? "").trim().toLowerCase();
  const want = k(company);
  if (!want) return false;
  const info = (dev && dev.info) || {}, names: unknown[] = [];
  const take = (b: any) => {
    if (!b || typeof b !== "object") return;
    for (const x of Array.isArray(b.open) ? b.open : []) names.push(typeof x === "string" ? x : x?.name);
    for (const c of Array.isArray(b.companies) ? b.companies : []) names.push(typeof c === "string" ? c : c?.name);
  };
  take(info.beat);
  for (const b of Object.values(info.bridges || {})) take(b);
  if (names.some((x) => k(x) === want)) return true;
  const { data, error } = await db.from("tally_recorder_lines").select("id").eq("book_id", book).eq("device_id", dev.id).limit(1);
  if (error) { fail("device_named", error); return false; }
  return (data || []).length > 0;
}

async function renumberList(book: string, body: any) {
  const vt = String(body.vtype ?? "").trim().slice(0, 60), from = String(body.from ?? "").trim();
  if (!vt) return reply(400, { ok: false, error: "renumber_list: no voucher type" });
  if (!/^[0-9]{8}$/.test(from)) return reply(400, { ok: false, error: "renumber_list: no date (yyyymmdd)" });
  const day = from.slice(0, 4) + "-" + from.slice(4, 6) + "-" + from.slice(6, 8);
  const no = String(body.no ?? "").trim().slice(0, 60), skip = /^[0-9]{1,18}$/.test(String(body.mid ?? "")) ? String(body.mid) : "";
  const cg = /^[0-9A-Za-z-]{1,100}$/.test(String(body.company_guid ?? "")) ? String(body.company_guid).toLowerCase() : "";
  const lim = Math.max(1, Math.min(RENUMBER_MAX, Number.isInteger(Number(body.limit)) && Number(body.limit) > 0 ? Number(body.limit) : RENUMBER_MAX));
  const cols = "guid, day, vno, alter_id";
  const { data: same, error: e1 } = await db.from("tally_vouchers").select(cols).eq("book_id", book).eq("vtype", vt).eq("day", day).is("deleted_at", null).order("vno").limit(5000);
  if (e1) throw dbFail("renumber_list", e1, "The cloud could not list the entries just now; the bridge asks again.");
  const { data: later, error: e2 } = await db.from("tally_vouchers").select(cols).eq("book_id", book).eq("vtype", vt).gt("day", day).is("deleted_at", null).order("day").order("vno").limit(lim + 50);
  if (e2) throw dbFail("renumber_list", e2, "The cloud could not list the entries just now; the bridge asks again.");
  const midOf = new Map<string, string>();
  const rows = [...((same || []) as any[]).filter((r) => { const k = no ? renumNumCmp(String(r.vno || ""), no) : null; return k === null || k >= 0; }), ...((later || []) as any[])];
  const need: string[] = [];
  for (const r of rows) {
    const g = String(r.guid || ""), m = /^(.+)-([0-9a-fA-F]{8})$/.exec(g);
    if (m && cg && m[1].toLowerCase() === cg && parseInt(m[2], 16) > 0) midOf.set(g, String(parseInt(m[2], 16)));
    else need.push(g);
  }
  for (let i = 0; i < need.length; i += 100) {
    const { data: ls, error } = await db.from("tally_recorder_lines").select("id, object_guid, master_id").eq("book_id", book).in("object_guid", need.slice(i, i + 100)).order("id", { ascending: false }).limit(2000);
    if (error) throw dbFail("renumber_list", error, "The cloud could not list the entries just now; the bridge asks again.");
    for (const l of (ls || []) as any[]) {
      const g = String(l.object_guid || ""), m = String(l.master_id || "");
      if (!midOf.has(g) && /^[0-9]{1,18}$/.test(m) && Number(m) > 0) midOf.set(g, m);
    }
  }
  const d8 = (d: string) => String(d || "").slice(0, 10).replace(/-/g, "");
  const listed: any[] = []; let unknown = 0;
  const sorted = rows.map((r, k) => ({ r, k })).sort((a, b) => {
    if (a.r.day !== b.r.day) return String(a.r.day) < String(b.r.day) ? -1 : 1;
    const c = renumNumCmp(String(a.r.vno || ""), String(b.r.vno || ""));
    return c !== null && c !== 0 ? c : a.k - b.k;
  });
  for (const { r } of sorted) {
    const g = String(r.guid || ""), mid = midOf.get(g);
    if (!mid) { unknown++; continue; }
    if (mid === skip) continue;
    listed.push({ mid, guid: g, day: d8(r.day), no: String(r.vno || ""), alter: Number(r.alter_id || 0) });
  }
  const more = listed.length > lim || (later || []).length > lim + 49;
  return reply(200, { ok: true, entries: listed.slice(0, lim), more, unknown });
}
// the owner's answer of 24-Nov-2026 (an earlier year is never added or read by itself; the page offers "Add 2025-26"): a
// held line dated before the book's first day (tally_books.from_date, read at most every 5 minutes) never says FinCom
// brings that day by itself (tellday.js beforeStartWhy); the book's first day not read: the words as they are
const firstDayMemo = new Map<string, { d: string; t: number }>();
async function beforeStartWords(book: string, send: Record<string, unknown>[]) {
  if (!send.some((l: any) => l.heldWhy)) return;
  let m = firstDayMemo.get(book);
  if (!m || Date.now() - m.t >= 300000) {
    try {
      const { data, error } = await db.from("tally_books").select("from_date").eq("book_id", book).maybeSingle();
      if (error) return;
      m = { d: (data as any)?.from_date ? String((data as any).from_date).slice(0, 10) : "", t: Date.now() };
      if (firstDayMemo.size > 5000) firstDayMemo.clear();
      firstDayMemo.set(book, m);
    } catch { return; }
  }
  for (const l of send as any[]) {
    const w = typeof l.heldWhy === "string" ? l.heldWhy : "";
    const x = w ? beforeStartWhy(w, l.vch_date, m.d) : w;
    if (x === w) continue;
    l.heldWhy = x;
    if (l.payload && typeof l.payload === "object" && "heldWhy" in l.payload) l.payload.heldWhy = x;
  }
}
async function recorderLines(dev: any, firm: string, book: string, body: any) {
  const me = bridgeOf(dev, body, false);
  const company = String(body.company || "").slice(0, 200);
  const given = (Array.isArray(body.lines) ? body.lines : []).slice(0, MAX_RECORDER_LINES);
  const results: { line_id: string; state: string; why: string | null }[] = new Array(given.length);
  const send: Record<string, unknown>[] = [], at: number[] = [];
  const masters: Record<string, unknown>[] = [], mat: number[] = [];
  given.forEach((x: any, i: number) => {
    if (MASTER_EVENTS.has(String(x?.event ?? "").trim())) {
      const m = cleanMasterLine(x, me);
      if (m.bad) results[i] = { line_id: String(x?.line_id ?? "").slice(0, 80), state: "failed", why: m.bad };
      else { masters.push({ ...m.line, company }); mat.push(i); }
      return;
    }
    const c = cleanRecorderLine(x, me);
    if (c.bad) results[i] = { line_id: String(x?.line_id ?? "").slice(0, 80), state: "failed", why: c.bad };
    else { send.push({ ...c.line, company }); at.push(i); }
  });
  if (masters.length) await keepMasters(firm, book, dev, masters, mat, results);
  if (send.length) await shortBodies(firm, book, send);
  if (send.length) await ledgerWait(book, send);     // bridge 2.3.1 (masters): an entry naming a ledger FinCom does not have waits for it
  const found = send.length ? await guidsFromRecord(book, send, String(dev?.id || ""), me.id) : new Map<string, string>();     // bridge 2.3.0: cancel/delete GUID
  if (send.length) await beforeStartWords(book, send);     // the owner, 24-Nov-2026: an earlier year is never read by itself
  // round 20 (migration 47): more than 50 FULL lines (an entry body read from the add-on's XML; short lines' bodies built from
  // the posting do not count) go on the queue as ONE message and are answered {queued: n} at once; the database's drain
  // (pg_cron every 30 s) applies them in order and Sync activity shows each line's state. Round 21 (review 47/48 H1): ONE
  // call, tally_recorder_send(..., queue), which also queues a small request while the book has a queued message not applied
  // yet (a later request never overtakes it: per book in order); else it applies them at once as before. A cloud without
  // 47: tally_recorder_apply directly (said in the log)
  const full = send.filter((l: any) => Array.isArray(l.vouchers) && l.short !== true).length;
  if (send.length) {
    let data: any = null, error: any = null, via = "send";
    ({ data, error } = await db.rpc("tally_recorder_send", { p_firm: firm, p_book: book, p_device: dev.id, p_lines: send, p_queue: full > QUEUE_OVER }));
    if (error && /tally_recorder_send|could not find|does not exist|schema cache/i.test(String(error.message || ""))) {
      console.log("tally-ingest recorder_lines: no queue in this cloud (migration 47): " + send.length + " lines applied directly", book);
      via = "apply";
      ({ data, error } = await db.rpc("tally_recorder_apply", { p_firm: firm, p_book: book, p_device: dev.id, p_lines: send }));
    }
    if (error && notReady44(error)) return reply(503, { ok: false, notReady: true, error: "The cloud does not take recorder lines yet (migration 44)." });
    if (error) throw dbFail("recorder_lines " + via, error, "The cloud could not store these recorder lines just now; send them again.");
    // stored now: queued for the 3B at once; queued for the drain (pg_cron every 30 s): queued with its message, and not
    // taken while that message waits (gst_calc_held): the 3B is worked out once the drain has applied these lines
    if (full) gstWant(book, data && typeof data.queued === "number" && Number(data.msg) > 0 ? Number(data.msg) : null);
    if (data && typeof data.queued === "number") {
      send.forEach((l: any, k: number) => { results[at[k]] = { line_id: String(l.line_id ?? ""), state: "queued", why: null, ...(found.has(String(l.line_id ?? "")) ? { guid: found.get(String(l.line_id ?? "")) } : {}) }; });
      const failed = results.filter((r) => r?.state === "failed").length;
      console.log("tally-ingest recorder_lines queued", book, JSON.stringify({ n: send.length, full, failed, msg: data.msg ?? null, behind: data.behind ?? 0 }));
      if (send.some((l: any) => l.fid || l.remoteGuid)) await registerCall("tally_post_register_settle_book", { p_book: book }, "recorder_lines");
      return reply(200, { ok: true, queued: send.length, failed, msg: data.msg ?? null, ...(data.behind ? { behind: data.behind } : {}), results });
    }
    ((data as any)?.results || []).forEach((r: any, k: number) => {
      if (k >= at.length) return;
      const lid = String(r?.line_id ?? send[k].line_id ?? "");
      results[at[k]] = { line_id: lid, state: String(r?.state || "failed"), why: r?.why ?? null, ...(found.has(lid) ? { guid: found.get(lid) } : {}),
        // migration 63: a repeat of a line FinCom has (the same computer, line id and marker): not stored again
        ...(r?.already === true ? { already: true, was: String(r?.was || "") } : {}) };
    });
    // migration 225: lines the database answered 'failed' with a SQLSTATE (the rest of the request went in): one report a request,
    // codes and constraint names only; the bridge sends those lines again by itself
    const nf = storeFailReport((data as any)?.results);
    if (nf) { fail("recorder_lines " + via + " line", nf.err, "recorder_lines", firm); console.error("tally-ingest recorder_lines: " + nf.n + " line(s) not stored", book, nf.err.message); }
  }
  // migration 111: a line carrying a FinCom id (the narration's TDSDesk:<id>) or a REMOTEGUID settles the register's lines of this book
  if (send.some((l: any) => l.fid || l.remoteGuid)) await registerCall("tally_post_register_settle_book", { p_book: book }, "recorder_lines");
  const out: Record<string, unknown> = { ok: true, results };
  for (const k of ["applied", "fetching", "held", "duplicate", "stale", "failed", "kept"]) out[k] = results.filter((r) => r?.state === k).length;
  out.already = results.filter((r: any) => r?.already === true).length;     // migration 63: of the duplicates, repeats of lines FinCom had
  if (out.held || out.failed) console.log("tally-ingest recorder_lines", book, JSON.stringify({ n: results.length, held: out.held, failed: out.failed, why: results.filter((r) => r && r.state !== "applied" && r.state !== "duplicate").slice(0, 3).map((r) => r.why) }));
  return reply(200, out);
}
// next-masterhook (migration 66): the master lines of one call kept (heads only); a cloud without 66 answers them 'failed'
// with words (the voucher and ledger lines of the call go on as before)
async function keepMasters(firm: string, book: string, dev: any, masters: Record<string, unknown>[], mat: number[], results: { line_id: string; state: string; why: string | null }[]) {
  const { data, error } = await db.rpc("tally_recorder_masters_save", { p_firm: firm, p_book: book, p_device: dev.id, p_lines: masters });
  const none = (why: string) => masters.forEach((m, k) => { results[mat[k]] = { line_id: String(m.line_id ?? ""), state: "failed", why }; });
  if (error && /tally_recorder_masters_save|could not find|does not exist|schema cache/i.test(String(error.message || ""))) {
    console.log("tally-ingest recorder_lines: " + masters.length + " master line(s) not kept: no migration 66 in this cloud", book);
    return none("FinCom does not keep master lines yet (migration 66)");
  }
  if (error) { fail("recorder_masters", error, "recorder_lines"); console.error("tally-ingest recorder_lines masters:", String(error?.message || "").slice(0, 300)); return none("FinCom could not keep this master line just now"); }
  if ((data as any)?.ok === false) return none(String((data as any)?.error || "not kept").slice(0, 200));
  ((data as any)?.results || []).forEach((r: any, k: number) => {
    if (k < mat.length) results[mat[k]] = { line_id: String(r?.line_id ?? masters[k].line_id ?? ""), state: String(r?.state || "failed"), why: r?.why ?? null };
  });
}
// FinCom Bridge 2.3.0 (cancel/delete GUID): a real TallyPrime 7.1 writes no GUID on a voucher's delete or cancel line (the
// add-on's Before/After Delete / Cancel Object), and the bridge sends one only when Tally (a cancel, asked by its MasterID) or
// its own record gave it. For such a line without a GUID, FinCom's own record: the book's recorder lines under the same
// company GUID and MasterID that ended applied or duplicate and came WITH Tally's entry under their GUID (body.vouchers
// holding it): never a placeholder (...-00000000), never a line whose ids did not belong together (idsMismatch), never the
// GUID a MasterID makes on its own (an entry that came by import or sync keeps another GUID). Exactly one GUID found: the line
// goes on with it (the bridge's heldWhy dropped; payload.guidFrom), and the answer's result carries guid. Else the line goes
// as sent: the database holds it with words. No migration: tally_recorder_lines is read through the API. Never fails the call
// Review H1 (2.3.0): every Windows user's Tally on a computer writes into one shared recorder folder, so another user's
// bridge reads a line made in a copy of the company in that user's Tally. FinCom's record is therefore only the earlier
// lines sent by the SAME computer key (device_id) and the SAME bridge (its id, the column bridge) as this call; a line the
// bridge held because its own Tally does not show the cancel / delete (guidHeld) is never resolved here
async function guidsFromRecord(book: string, send: Record<string, any>[], device: string, bridge: string) {
  const found = new Map<string, string>();
  const want = send.filter((l) => (l.event === "deleted" || l.event === "cancelled") && !l.object_guid && l.guidHeld !== true && /^[0-9]{1,10}$/.test(String(l.master_id || "")) && Number(l.master_id) > 0 && l.company_guid);
  if (!want.length || !device || !bridge) return found;
  try {
    // 2.3.1 (2.3.0 review, cloud Lows): the company GUID is in the query (case ignored, as below; a GUID of other characters is
    // never looked up), the MasterIDs asked 100 at a time, so another company's newer rows under the same MasterID never push
    // this company's out of a read's 2,000 rows
    const data: any[] = [];
    const cgs = [...new Set(want.map((l) => String(l.company_guid).toLowerCase()))].filter((g) => /^[0-9a-z-]{1,100}$/.test(g));
    for (const cg of cgs) {
      const mids = [...new Set(want.filter((l) => String(l.company_guid).toLowerCase() === cg).map((l) => String(l.master_id)))].slice(0, 500);
      for (let i = 0; i < mids.length; i += 100) {
        const { data: d, error } = await db.from("tally_recorder_lines").select("id, object_guid, master_id, company_guid, state, event, body, payload, device_id, bridge")
          .eq("book_id", book).eq("device_id", device).eq("bridge", bridge).ilike("company_guid", cg).in("master_id", mids.slice(i, i + 100)).in("state", ["applied", "duplicate"]).in("event", ["created", "altered", "imported"]).order("id", { ascending: false }).limit(2000);
        if (error || !Array.isArray(d)) { fail("cancel_delete_guid", error || "not a list"); console.log("tally-ingest recorder_lines: cancel/delete GUID: FinCom's record not read", book, String(error?.message || "").slice(0, 200)); return found; }
        data.push(...d);
      }
    }
    for (const l of want) {
      const gs = new Map<string, number | string>();
      // the lines BEFORE it in this same call that carry Tally's entry under their GUID (an alteration and its delete sent
      // together): as the stored ones
      for (const e of send) {
        if (e === l) break;
        const g = String(e.object_guid || "");
        if (!["created", "altered", "imported"].includes(String(e.event)) || String(e.master_id || "") !== String(l.master_id)) continue;
        if (String(e.company_guid || "").toLowerCase() !== String(l.company_guid).toLowerCase() || !g || /-0{8}$/.test(g) || e.idsMismatch === true) continue;
        if (Array.isArray(e.vouchers) && e.vouchers.some((v: any) => v?.guid === g) && !gs.has(g)) gs.set(g, "sent with it (" + String(e.line_id || "") + ")");
      }
      for (const r of data as any[]) {
        const g = String(r?.object_guid || "");
        if (String(r?.device_id || "") !== device || String(r?.bridge || "") !== bridge) continue;     // review H1: this computer key's and this bridge's only
        if (String(r?.master_id || "") !== String(l.master_id) || String(r?.company_guid || "").toLowerCase() !== String(l.company_guid).toLowerCase()) continue;
        if (!g || /-0{8}$/.test(g) || r?.payload?.idsMismatch === true || String(r?.payload?.idsMismatch || "").toLowerCase() === "true") continue;
        if (!(Array.isArray(r?.body?.vouchers) && r.body.vouchers.some((v: any) => v?.guid === g))) continue;     // Tally's entry came with it
        if (!gs.has(g)) gs.set(g, Number(r.id));
      }
      const lid = String(l.line_id || ""), verb = l.event === "deleted" ? "delete" : "cancel";
      if (gs.size !== 1) {
        console.log("tally-ingest recorder_lines: cancel/delete GUID: line " + lid + ", " + verb + " of mid " + l.master_id + ": " + (gs.size ? gs.size + " different GUIDs in FinCom's record: not told" : "not in FinCom's record") + "; held", book);
        continue;
      }
      const [g, rid] = [...gs.entries()][0];
      const made = String(l.company_guid) + "-" + Number(l.master_id).toString(16).padStart(8, "0");
      l.object_guid = g; delete l.heldWhy;
      const src = typeof rid === "number" ? "recorder line " + rid : "the line " + rid.replace(/^sent with it \(|\)$/g, "") + " sent with it";
      const pl = { ...(l.payload || {}), object_guid: g, guidFrom: "FinCom's copy: " + src };
      delete (pl as any).heldWhy; l.payload = pl;
      found.set(lid, g);
      console.log("tally-ingest recorder_lines: cancel/delete GUID: line " + lid + ", " + verb + " of mid " + l.master_id + ": GUID from FinCom's record (" + src + "): " + g +
        (g.toLowerCase() === made.toLowerCase() ? "; the GUID its MasterID makes agrees" : "; not the GUID its MasterID makes"), book);
    }
  } catch (e) {
    fail("cancel_delete_guid", e); console.log("tally-ingest recorder_lines: cancel/delete GUID: FinCom's record not read", book, String((e as Error)?.message || e).slice(0, 200));
  }
  return found;
}
// migration 45: the short lines' entries from FinCom's own posted XML (tally_post_xml_for: the live, accepted posting of
// each FinCom id for this firm and book), read with parse.js as a day book is, the line's GUID and AlterID overriding (the
// posted XML has none: Tally gives them), its voucher number when the XML has none; dated by the XML, else by the line.
// A FinCom id with no posting gets no body (the database holds the line with its words). Without 45: skipped
const xesc = (v: string) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
function withIds(xml: string, guid: string, alter: number | null) {
  const open = xml.match(/<VOUCHER\b[^>]*>/);
  if (!open || open.index === undefined) return "";
  let body = xml.slice(open.index + open[0].length).replace(/<GUID>[^<]*<\/GUID>/g, "").replace(/<ALTERID>[^<]*<\/ALTERID>/g, "");
  const head = open[0].replace(/\sREMOTEID="[^"]*"/g, "");
  body = "<GUID>" + xesc(guid) + "</GUID>" + (alter !== null ? "<ALTERID>" + alter + "</ALTERID>" : "") + body;
  const out = xml.slice(0, open.index) + head + body;
  return out.indexOf("</VOUCHER>") >= 0 ? out : "";
}
// The review's H2: only a short line of FinCom's own CREATION (created / imported) is built from the posting; a short 'altered'
// line is a person's change in Tally after the posting, so the posted XML is not its content: no body, the database holds it
// ('changed in Tally after posting') and the gap check counts it as not received until a full line or a Day Book brings it
async function shortBodies(firm: string, book: string, send: Record<string, any>[]) {
  const want = send.filter((l) => l.short === true && l.fid && l.object_guid && ["created", "imported"].includes(String(l.event)));
  if (!want.length) return;
  const { data, error } = await db.rpc("tally_post_xml_for", { p_firm: firm, p_book: book, p_fids: [...new Set(want.map((l) => String(l.fid)))].slice(0, 1000) });
  if (error) { if (!/could not find|does not exist|schema cache|no such function/i.test(String(error.message || ""))) { fail("posted_xml", error); console.log("tally-ingest recorder_lines: posted XML", book, String(error.message || "").slice(0, 200)); } return; }
  const byFid = new Map<string, string>();
  for (const p of ((data as any)?.posts || []) as any[]) if (p && typeof p.fid === "string" && typeof p.xml === "string" && p.xml.length <= MAX_RECORDER_XML) byFid.set(p.fid, p.xml);
  let unread = 0;
  for (const l of want) {
    const xml = byFid.get(String(l.fid));
    if (!xml) continue;
    const og = String(l.object_guid), r = parseDay(withIds(xml, og, typeof l.alter_id === "number" ? l.alter_id : null));
    const vs = r.vouchers.filter((v: any) => v?.guid === og);
    if (!vs.length) { unread++; continue; }
    l.vouchers = vs.map((v: any) => { const d = dayVouchers({ vouchers: [v] })[0]; return { ...d, no: d.no || l.vch_no || "", day: isDay(v.date) ? iso(v.date) : l.vch_date }; });
    l.lines = dayLines(r).filter((x: any) => Array.isArray(x) && x[0] === og);
  }
  if (unread) console.log("tally-ingest recorder_lines: posted XML not readable for " + unread + " short line(s)", book);
}
// The review's M6: a short line that reached the cloud before its posting's acceptance was held 'FinCom id <id> matches no
// posting of this firm'. After posts_update stamps the acceptance: tally_recorder_short_held(firm, job) gives those lines (the
// stored line, its row and book), their bodies are built from the posted XML as for any short line, and
// tally_recorder_short_retry(firm, book, lines) re-runs the same rows. Never fails the update (a cloud without it: skipped)
async function retryHeldShort(firm: string, job: string) {
  try {
    const { data, error } = await db.rpc("tally_recorder_short_held", { p_firm: firm, p_job: job });
    if (error) { if (!/could not find|does not exist|schema cache|no such function/i.test(String(error.message || ""))) console.log("tally-ingest posts_update: held short lines", job, String(error.message || "").slice(0, 200)); return; }
    const byBook = new Map<string, Record<string, any>[]>();
    for (const x of (((data as any)?.lines || []) as any[])) {
      if (!x || typeof x.book !== "string" || !x.line || typeof x.line !== "object") continue;
      const l = { ...x.line, row: x.row, short: true };
      byBook.set(x.book, [...(byBook.get(x.book) || []), l]);
    }
    for (const [book, lines] of byBook) {
      await shortBodies(firm, book, lines);
      const { data: r, error: e2 } = await db.rpc("tally_recorder_short_retry", { p_firm: firm, p_book: book, p_lines: lines.map((l) => ({ row: l.row, line_id: l.line_id, vouchers: l.vouchers || [], lines: l.lines || [] })) });
      if (e2) console.log("tally-ingest posts_update: held short lines", job, String(e2.message || "").slice(0, 200));
      else if ((Number((r as any)?.applied) || 0) > 0) gstWant(book);
      if (!e2) console.log("tally-ingest posts_update: held short lines retried", book, JSON.stringify({ applied: (r as any)?.applied, held: (r as any)?.held, skipped: (r as any)?.skipped }));
    }
  } catch (e) { console.log("tally-ingest posts_update: held short lines", job, (e as Error).message); }
}
// Migration 251 (the owner's decision of 19-Dec-2026): an entry Tally accepted goes into FinCom's books at once, not when
// its day is read back. Only the entries THIS report newly accepted (fids, never one Tally created in another company);
// those FinCom's books hold already (a live row of the FinCom id, or Tally's own row) are skipped before anything is read.
// Each is read from its POSTED XML (tally_post_xml_for: the live, accepted posting of each FinCom id) with parse.js as a
// Day Book is read (withIds: Tally's GUID when the reply gave one, else fincom:<id>; its voucher number from the reply when
// the XML has none) and written by tally_post_books_put, one call per 200 entries of the book (one lock, each day's totals
// rebuilt once), which checks the acceptance, a complete read of the day since, the month lock and a filed GST month
// again. An entry that fails is reported and the others go on. Never fails the update; a cloud without 251: skipped
async function postToBooks(firm: string, job: string, fids: string[], results: any[]) {
  const want = [...new Set(fids.map((f) => postFid(f)).filter(Boolean))].sort();
  if (!want.length) return;
  try {
    const { data: j, error: je } = await db.from("tally_post_jobs").select("company").eq("id", job).eq("firm_id", firm).maybeSingle();
    if (je || !j) return;
    const book = await handoverBook(firm, String(j.company || ""));
    if (!book) return;
    // the posted XML of each, 1000 ids a call (tally_post_xml_for's limit)
    const posts: any[] = [];
    for (let i = 0; i < want.length; i += 1000) {
      const { data, error } = await db.rpc("tally_post_xml_for", { p_firm: firm, p_book: book, p_fids: want.slice(i, i + 1000) });
      if (error) { if (missingFn(String(error.message || ""))) return; fail("post_books", error); continue; }     // the next part goes on
      for (const p of (((data as any)?.posts || []) as any[])) if (p && typeof p.xml === "string" && p.xml.length <= MAX_RECORDER_XML && (p.fincomId || p.fid)) posts.push(p);
    }
    // the ones the books hold already: skipped (every page read, in order)
    const held = new Set<string>();
    const ids = [...new Set(posts.map((p) => String(p.fincomId || p.fid)))].sort();
    for (let i = 0; i < ids.length; i += 200) {
      const r = await pageAll((a: number, b: number) => db.from("tally_vouchers").select("fincom_id, source, deleted_at").eq("book_id", book).in("fincom_id", ids.slice(i, i + 200)).order("guid").range(a, b), 20000);
      if (r.error || r.cut) { if (r.error && !missingRel(r.error)) fail("post_books", r.error); continue; }     // not read: the put checks again
      for (const v of r.rows) if (v && v.fincom_id && (v.source !== "fincom" || !v.deleted_at)) held.add(String(v.fincom_id));
    }
    // postbooks.js: the rules (wrongCompany never, held skipped, the reply's GUID and number), each read as a Day Book is
    const items = booksItems(posts, results, held, (xml: string, guid: string) => {
      const r = parseDay(withIds(xml, guid, 0));
      const v = r.vouchers.find((x: any) => x?.guid === guid);
      if (!v || !isDay(v.date)) return null;
      return { voucher: { ...dayVouchers({ vouchers: [v] })[0], day: iso(v.date) }, lines: dayLines(r).filter((x: any) => Array.isArray(x) && x[0] === guid) };
    });
    let wrote = 0;
    for (const part of parts(items, 200)) {
      const { data: put, error: pe } = await db.rpc("tally_post_books_put", { p_firm: firm, p_book: book, p_items: part });
      if (pe) {
        if (missingFn(String(pe.message || ""))) return;
        fail("post_books", pe); console.log("tally-ingest posts_update: into the books", job, String(pe.message || "").slice(0, 200));
        continue;     // the next part goes on
      }
      wrote += Number((put as any)?.written) || 0;
      for (const x of (((put as any)?.results || []) as any[])) if (x && x.error) { fail("post_books", String(x.error)); console.log("tally-ingest posts_update: into the books", job, x.fid, String(x.error).slice(0, 200)); }
    }
    if (wrote) { gstWant(book); console.log("tally-ingest posts_update: " + wrote + " accepted entries into the books", book, job); }
  } catch (e) { fail("post_books", e); console.log("tally-ingest posts_update: into the books", job, (e as Error).message); }
}
// the bridge's starting point (the owner's change of 04-Oct: reading is prospective): kept once per book and company GUID
async function startPoint(dev: any, firm: string, book: string, body: any) {
  // altOf: 0 or less is unknown, never a starting point (review M2); 10^15 or more is past Tally's range (review L9)
  const altvch = altOf(body.altvchid), altmst = altOf(body.altmstid);
  if (altvch === null) return reply(400, { ok: false, error: "altvchid (Tally's highest voucher AlterID, more than 0) is needed" });
  const { data, error } = await db.rpc("tally_start_point", { p_firm: firm, p_book: book, p_guid: String(body.guid || body.company_guid || "").slice(0, 100) || null,
    p_altvch: altvch, p_altmst: altmst, p_device: dev.id, p_bridge: bridgeOf(dev, body, false).id });
  if (error && notReady44(error)) return reply(503, { ok: false, notReady: true, error: "The cloud does not keep a starting point yet (migration 44)." });
  if (error) throw new Error(error.message);
  return reply(200, data);
}
// Next release, item e (docs/selfcheck-requests-for-approval.md, migration 65): the bridge's nightly self-check. "compare":
// the entries Tally listed above the last good check ([guid, alter, ...], at most 5000), answered with those FinCom's copy
// lacks; "record": the result kept in tally_selfchecks with the cloud's own check of its copy and the words for the Tally
// page. Numbers and texts are cut to size here and checked again in the database. A cloud without 65: 503 {notReady}
// at most 30 selfcheck calls a minute from one computer (two a company a night are what a bridge sends)
const selfCheckAt = new Map<string, number[]>();
function selfCheckAllowed(devId: string) {
  const now = Date.now(), had = (selfCheckAt.get(devId) || []).filter((t) => now - t < 60000);
  if (had.length >= 30) { selfCheckAt.set(devId, had); return false; }
  had.push(now); selfCheckAt.set(devId, had);
  return true;
}
const notReady65 = (e: { message?: string } | null) => !!e && /tally_selfcheck|schema cache|does not exist|Could not find the function/i.test(String(e.message || ""));
async function selfCheck(dev: any, firm: string, book: string, body: any) {
  const step = body.step === "compare" || body.step === "record" ? body.step : "";
  if (!step) return reply(400, { ok: false, error: "step: compare or record" });
  if (!selfCheckAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent thirty nightly checks in the last minute; try again in a minute." });
  const whole = (v: unknown, max: number) => { const n = Number(v); return Number.isInteger(n) && n >= 0 && n <= max ? n : null; };
  const text = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
  if (step === "compare") {
    if (!Array.isArray(body.entries)) return reply(400, { ok: false, error: "entries: a list of [guid, alter, masterId, date]" });
    if (body.entries.length > 5000) return reply(413, { ok: false, error: "At most 5000 entries a call." });
    const entries = body.entries.filter((x: unknown) => Array.isArray(x) && typeof x[0] === "string" && x[0].trim())
      .map((x: any[]) => [x[0].trim().slice(0, 100), whole(x[1], 1e15 - 1)]);
    const { data, error } = await db.rpc("tally_selfcheck_compare", { p_book: book, p_entries: entries });
    if (error && notReady65(error)) return reply(503, { ok: false, notReady: true, error: "FinCom's cloud does not keep the nightly check yet (migration 65)." });
    if (error) throw dbFail("selfcheck_compare", error, "The cloud could not compare the nightly check just now; the bridge asks again.");
    return reply(200, data);
  }
  const me = bridgeOf(dev, body, false);
  const r: Record<string, unknown> = { company: text(body.company, 200), company_guid: text(body.company_guid, 100), night: /^\d{8}$/.test(String(body.night || "")) ? String(body.night) : "",
    ran_at: text(body.ran_at, 40), altvchid: whole(body.altvchid, 1e15 - 1), altmstid: whole(body.altmstid, 1e15 - 1), after: whole(body.after, 1e15 - 1),
    listed: whole(body.listed, 1e6), missing: whole(body.missing, 1e6), fetched: whole(body.fetched, 1e6), still: whole(body.still, 1e6), deleted: whole(body.deleted, 1e6),
    mastersBehind: whole(body.mastersBehind, 1e15 - 1), stopped: text(body.stopped, 300), fetchOff: text(body.fetchOff, 300),
    gapDays: (Array.isArray(body.gapDays) ? body.gapDays : []).filter((d: unknown) => typeof d === "string" && /^\d{8}$/.test(d)).slice(0, 400),
    since: /^\d{8}$/.test(String(body.since || "")) ? String(body.since) : "",
    // 2.4.0 review: Tally restored from a backup (its counter below the mark: the bridge reset its mark) and the night to
    // re-check from; the month slice a check covered (more changes than one list may carry)
    restored: body.restored === true, restoredFrom: /^\d{8}$/.test(String(body.restoredFrom || "")) ? String(body.restoredFrom) : "",
    sliceFrom: /^\d{8}$/.test(String(body.sliceFrom || "")) ? String(body.sliceFrom) : "", sliceTo: /^\d{8}$/.test(String(body.sliceTo || "")) ? String(body.sliceTo) : "" };
  const { data, error } = await db.rpc("tally_selfcheck_record", { p_firm: firm, p_book: book, p_device: dev.id, p_bridge: me.id, p_r: r });
  if (error && notReady65(error)) return reply(503, { ok: false, notReady: true, error: "FinCom's cloud does not keep the nightly check yet (migration 65)." });
  if (error) throw dbFail("selfcheck_record", error, "The cloud could not record the nightly check just now; the bridge asks again.");
  console.log("tally-ingest selfcheck", book, (data as any)?.result, String((data as any)?.words || "").slice(0, 200));
  return reply(200, data);
}
// a few days of the day book (each gzipped), into a book: stored, and read into entries, lines and ready totals
async function ingestDays(firm: string, book: string, daysIn: unknown, check = false) {
  const r = await ingestDaysRaw(firm, book, daysIn);
  if (check && !r.error) await checkQueue(book, r.done);
  if (!r.error && r.done.length) gstWant(book);
  return r.error ? reply(400, { ok: false, error: r.error }) : reply(200, { ok: true, done: r.done, bad: r.bad, ...(r.locked.length ? { locked: r.locked } : {}) });
}
// 30-Oct-2026 (the owner: "if anyone uploads any books and there is any difference.. it should find out the difference in
// tally and correct it"; migration 133): the days of a person's upload, once read into FinCom, are queued to be checked
// against Tally's own day lists by the Tally computer (idle only, the older-entries path). Never fails the upload; a cloud
// without 133: nothing queued
async function checkQueue(book: string, days: string[]) {
  const ds = (days || []).filter(isDay);
  if (!ds.length) return;
  try {
    const { error } = await db.rpc("tally_check_queue", { p_book: book, p_days: ds.map(iso), p_source: "upload" });
    if (error && !missingFn(String(error.message || ""))) fail("check_queue", error);
  } catch (e) { fail("check_queue", e); }
}
// next-cloud-gst (migration 153): a book's entries stored, its client's GSTR-3B is queued to be worked out again in the
// cloud (gst-run). Never fails the ingest; a cloud without 153: nothing queued
function gstWant(book: string, after: number | null = null) {
  // not waited on (EdgeRuntime.waitUntil keeps it going after the reply), and given up after 2 s: never slows an ingest
  const p = (async () => {
    try {
      const { error } = await db.rpc("gst_calc_want_book", { p_book: book, p_why: after ? "queued" : "books", p_after: after }).abortSignal(AbortSignal.timeout(2000));
      if (error && !missingFn(String(error.message || ""))) console.log("tally-ingest gst_calc_want_book: " + String(error.message || "").slice(0, 200), book);
    } catch (e) { console.log("tally-ingest gst_calc_want_book: " + String((e as Error)?.message || e).slice(0, 200), book); }
  })();
  const rt = (globalThis as any).EdgeRuntime;
  if (rt && typeof rt.waitUntil === "function") rt.waitUntil(p);
  return p;
}
// migration 44 (review M3): a day of a month the owner locked is refused by tally_ingest_day (nothing stored, nothing
// marked). It is answered under `locked` [{day, why}], never under `done`, and logged as kept, not applied: the file stays
// in the bucket and a re-read after the unlock applies it. It also goes in `bad` (locked: true, with the words) so a bridge
// that knows only done / bad drops it with a log line instead of sending it again for ever
type LockedDay = { day: string; why: string };
function lockedDay(dayAns: any, day: string, book: string, locked: LockedDay[], bad: { day: string; error: string; locked?: boolean }[]) {
  const why = String(dayAns?.refused || "month locked").slice(0, 300);
  console.log("tally-ingest day of a locked month kept, not applied (held until the owner unlocks it and the day is read again): " + why, book, day);
  locked.push({ day, why });
  bad.push({ day, error: why, locked: true });
}
// next-read-gaps (18-Dec-2026, the read-gap scorecard): a Day Book is never trusted to REMOVE an entry the day's own newest
// whole list names (FinComDayHeads, the list the period counts by, tally_period_days.heads, and the check reads by,
// tally_check_days.heads; a list read type by type, "split", is no whole list). Staging: 220 entries on 60 days of 7 books
// were marked deleted by tally_ingest_day's "second empty read" although Tally's whole list of that very day, taken between
// the two Day Book reads (once a minute before the second), still named them; their days then counted short. Such a day
// now goes as a short read (what came is kept, nothing marked: p_n is the file's entries plus the listed ones it lacks) and
// is queued for a check of its own (tally_check_queue, source 'delete', handed out like FinCom's other own days): the
// whole-list path removes an entry only when two whole lists lack it, and brings back one FinCom lacks. One read of each
// list for the batch (the cloud's own tables: no Tally request, nothing asked of the computer). The lists not read (an
// error): the days as before, said in the log (a day left short later is read again by the period: migration 238)
// (the review of e644d0cac, 5: the newest whole list is trusted however old it is. An entry really deleted in Tally since
// that list still goes: the day's 'delete' check lists it again, and its whole-list path removes what two lists lack)
let dayListsMissing = 0;
type DayLists = Map<string, Set<string>> & { checks?: Map<string, any> };
async function dayLists(book: string, days: string[]): Promise<DayLists | null> {
  const out: DayLists = new Map<string, Set<string>>();
  const ds = [...new Set(days.filter(isDay))];
  if (!ds.length || Date.now() - dayListsMissing < 600000) return out;
  try {
    const isos = ds.map(iso);
    const [pd, cd] = await Promise.all([
      db.from("tally_period_days").select("day, heads, via, counted_at").eq("book_id", book).in("day", isos).not("heads", "is", null),
      // (the check's rows whatever their state: queueListedDays reads their source and whether they are open, review 3)
      db.from("tally_check_days").select("day, heads, via, listed_at, source, done_at, upload_at").eq("book_id", book).in("day", isos)]);
    const err = pd.error || cd.error;
    if (err) {
      if (missingFn(String(err.message || "")) || /does not exist|schema cache/i.test(String(err.message || ""))) { dayListsMissing = Date.now(); return out; }
      console.log("tally-ingest days: the day lists not read (the days go as before):", String(err.message || "").slice(0, 200), book);
      return null;
    }
    const newest = new Map<string, { at: number; heads: any[] }>();
    const take = (rows: any[], col: string) => {
      for (const x of rows || []) {
        const day = String(x?.day || "").slice(0, 10).replace(/-/g, ""), at = Date.parse(String(x?.[col] || ""));
        if (!isDay(day) || !Array.isArray(x?.heads) || x?.via === "split" || !Number.isFinite(at)) continue;
        const was = newest.get(day);
        if (!was || at > was.at) newest.set(day, { at, heads: x.heads });
      }
    };
    take(pd.data as any[], "counted_at"); take(cd.data as any[], "listed_at");
    out.checks = new Map((cd.data as any[] || []).map((x: any) => [String(x?.day || "").slice(0, 10).replace(/-/g, ""), x]));
    for (const [day, l] of newest) out.set(day, new Set(l.heads.filter((h: unknown) => Array.isArray(h) && typeof h[0] === "string" && h[0]).map((h: any[]) => String(h[0]))));
  } catch (e) {
    console.log("tally-ingest days: the day lists not read (the days go as before):", String((e as Error)?.message || e).slice(0, 200), book);
    return null;
  }
  return out;
}
const PERSON_SOURCES = new Set(["upload", "check", "fill"]);
async function queueListedDays(book: string, days: string[], by: Map<string, any>) {
  try {
    const groups = new Map<string, string[]>();
    for (const d of days) {
      const r = by.get(d);
      if (r && !r.done_at && !r.upload_at) continue;                                  // its check is open: left to it
      const src = r && PERSON_SOURCES.has(String(r.source || "")) ? String(r.source) : "delete";
      groups.set(src, [...(groups.get(src) || []), iso(d)]);
    }
    for (const [src, ds] of groups) {
      const { error } = await db.rpc("tally_check_queue", { p_book: book, p_days: ds, p_source: src });
      if (error && !missingFn(String(error.message || ""))) fail("check_queue", error);
    }
  } catch (e) { fail("check_queue", e); }
}
async function ingestDaysRaw(firm: string, book: string, daysIn: unknown): Promise<{ done: string[]; bad: { day: string; error: string; locked?: boolean }[]; locked: LockedDay[]; error?: string }> {
  const days = (Array.isArray(daysIn) ? daysIn : []).slice(0, 62);
  const done: string[] = [], locked: LockedDay[] = [];
  let unzipped = 0, fidDays = false;
  const bad: { day: string; error: string; locked?: boolean }[] = [];
  // next-read-gaps: the days' newest whole lists, once for the batch (null: not read, the days go as before)
  const lists = await dayLists(book, (days as any[]).map((d) => String(d?.day || "")));
  const listed: string[] = [];
  for (const d of days as any[]) {
    if (!isDay(d?.day) || (typeof d?.gz !== "string" && typeof d?.b64 !== "string")) continue;
    // a day sent as text (b64, the bridge from 1.14.0) is packed here; one sent packed (gz) is opened to be read
    let gz: Uint8Array, z: { text: string; size: number };
    try {
      if (typeof d.b64 === "string") {
        const raw = b64bytes(d.b64);
        if (raw.length > Math.min(MAX_DAY, MAX_UNZIP - unzipped)) throw new Error("A day's day book is larger than FinCom takes in one go.");
        z = { text: new TextDecoder("utf-8").decode(raw), size: raw.length };
        gz = await gzipBytes(raw);
      } else {
        gz = b64bytes(d.gz);
        z = await gunzip(gz, Math.min(MAX_DAY, MAX_UNZIP - unzipped));
      }
    } catch (e) { bad.push({ day: d.day, error: String((e as Error)?.message || e).slice(0, 200) }); continue; }
    unzipped += z.size;
    // 2.4.4 (review 244 H1): never a salary payment's bank details in the bucket, whatever bridge sent the day
    const clean = dropBankDetails(z.text);
    if (clean !== z.text) { z = { text: clean, size: z.size }; gz = await gzipBytes(new TextEncoder().encode(clean)); }
    const r = parseDay(z.text);
    // every entry of a day is dated that day; anything else means the file is not what it says
    if (r.dates.some((x: string) => x !== d.day)) return { done, bad, locked, error: "The day book for " + d.day + " has entries of other dates (" + r.dates.filter((x: string) => x !== d.day).slice(0, 3).join(", ") + ")." };
    const path = `${firm}/${book}/${d.day.slice(0, 6)}/${d.day}.xml.gz`;
    const up = await db.storage.from("tally-days").upload(path, gz, { upsert: true, contentType: "application/gzip" });
    if (up.error) throw new Error("storage: " + up.error.message);
    // migration 39: the bridge says when it positively read the day and Tally listed no entries (empty: true): the cloud
    // then marks the day's entries deleted; without the flag an empty file is a short read (nothing marked, migration 38).
    // A cloud without 39 has no p_empty: the 7-argument call as before
    // migration 38/39's short-read guard works only against the bridge's OWN count of the day (d.n, counted in the text it
    // kept): with the parsed count alone (r.n) the two could never differ. The parsed count is used when the bridge sends none
    // 2.3.1 (migration-50 review L7): the entries the reader leaves out by its rule (no GUID; no ledger lines and not a cancelled
    // document with a number: an inventory-only Stock Journal, a Delivery Note) are taken off the bridge's count: they are in the
    // file, not missing, so such a day is no longer a short read after every bridge store; a voucher not read at all still is
    const nSent = Number.isInteger(Number(d.n)) && Number(d.n) >= 0 && Number(d.n) <= 100000 && d.n !== null && d.n !== "" ? Number(d.n) : null;
    const nBridge = nSent === null ? null : Math.max(0, nSent - (Number.isInteger(r.skipped) ? r.skipped : 0));
    if (nBridge !== null && r.n < nBridge) console.log("tally-ingest day " + d.day + ": parsed " + r.n + " of the bridge's " + nBridge + " entries (short read: the cloud marks nothing)", book);
    const dayArgs = { p_book: book, p_day: iso(d.day), p_vouchers: dayVouchers(r), p_lines: dayLines(r), p_n: nBridge ?? r.n, p_alter: r.alterMax, p_bytes: gz.length };
    // next-read-gaps: the entries the day's newest whole list names that this file lacks (every GUID in the file counts,
    // an entry the reader leaves out by rule too); with any, a read that would mark (empty, or its count met) goes short
    const named = lists?.get(d.day);
    let lacks = 0;
    if (named && named.size) {
      const inFile = new Set([...z.text.matchAll(/<GUID[^>]*>\s*([^<]{1,100}?)\s*<\/GUID>/g)].map((m) => m[1]));
      for (const g of named) if (!inFile.has(g)) lacks++;
    }
    const nIn = dayArgs.p_vouchers.length;
    const marks = d.empty === true || (nIn > 0 && nIn >= dayArgs.p_n);
    const guarded = lacks > 0 && marks;
    if (guarded) {
      dayArgs.p_n = nIn + lacks;
      listed.push(d.day);
      console.log("tally-ingest day " + d.day + ": the day's whole list names " + lacks + " entries this Day Book lacks: kept as a short read (nothing marked deleted), the day checked against Tally", book);
    }
    let { data: dayAns, error } = d.empty === true && !guarded ? await db.rpc("tally_ingest_day", { ...dayArgs, p_empty: true }) : await db.rpc("tally_ingest_day", dayArgs);
    if (error && d.empty === true && /p_empty|tally_ingest_day.*(schema cache|does not exist)/i.test(String(error.message || ""))) ({ data: dayAns, error } = await db.rpc("tally_ingest_day", dayArgs));   // only "no such 8-argument function", never any other error
    if (error) throw new Error(error.message);
    if ((dayAns as any)?.locked === true) { lockedDay(dayAns, d.day, book, locked, bad); continue; }
    if ((dayAns as any)?.empty) console.log("tally-ingest day empty (the bridge vouched for it): " + String((dayAns as any).marked || 0) + " marked deleted", book, d.day);
    // migration 38 (item 9): a short read (no entries, or fewer than the bridge counted) upserted what came and marked nothing; said in the log
    if ((dayAns as any)?.refused) console.log("tally-ingest day " + String((dayAns as any).refused) + ": nothing marked deleted", book, String((dayAns as any).day || ""));
    done.push(d.day);
    if (!fidDays && (r.vouchers || []).some((v: any) => v && v.fid)) fidDays = true;
  }
  // next-read-gaps: the days kept short against their whole list, checked against Tally (never fails the ingest). The
  // review of e644d0cac (3): tally_check_queue resets a day already queued, so a day whose check is still open is left to
  // it (that check lists the day anyway; a day read often, today, still finishes), and a day a person queued (upload, check,
  // fill) keeps its source: it is opened again as that person's check, never turned into FinCom's own 'delete' day
  if (listed.length) await queueListedDays(book, listed, lists?.checks || new Map());
  // migration 111: a Day Book entry with a FinCom id (tally_vouchers.fincom_id) settles the register's lines of this book
  if (fidDays) await registerCall("tally_post_register_settle_book", { p_book: book }, "days");
  return { done, bad, locked };
}
// the day books already kept in the bucket, read again with today's parser: one month a call (a year is 12 calls), so
// no call runs long. Nothing is asked of the computer with Tally; the files are the ones it sent
async function reparseMonth(firm: string, book: string, monthIn: unknown) {
  const r = await reparseMonthRaw(firm, book, monthIn);
  gstWant(book);
  return reply(200, { ok: true, ...r });
}
async function keptMonths(firm: string, book: string) {
  const { data: months, error } = await db.storage.from("tally-days").list(`${firm}/${book}`, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (error) throw new Error("storage: " + error.message);
  return (months || []).map((m: any) => String(m.name)).filter((m: string) => /^\d{6}$/.test(m)).sort();
}
async function reparseMonthRaw(firm: string, book: string, monthIn: unknown) {
  const base = `${firm}/${book}`;
  const { data: months, error: e1 } = await db.storage.from("tally-days").list(base, { limit: 1000, sortBy: { column: "name", order: "asc" } });
  if (e1) throw new Error("storage: " + e1.message);
  const all = (months || []).map((m: any) => String(m.name)).filter((m: string) => /^\d{6}$/.test(m)).sort();
  const month = /^\d{6}$/.test(String(monthIn || "")) ? String(monthIn) : all[0];
  if (!month) return { done: [] as string[], bad: [] as { day: string; error: string; locked?: boolean }[], locked: [] as LockedDay[], next: null, months: 0 };
  const { data: files, error: e2 } = await db.storage.from("tally-days").list(`${base}/${month}`, { limit: 100, sortBy: { column: "name", order: "asc" } });
  if (e2) throw new Error("storage: " + e2.message);
  const done: string[] = [], bad: { day: string; error: string; locked?: boolean }[] = [], locked: LockedDay[] = [];
  for (const f of files || []) {
    const day = String(f.name).slice(0, 8);
    if (!isDay(day) || !/\.xml\.gz$/.test(f.name)) continue;
    const { data: blob, error: e3 } = await db.storage.from("tally-days").download(`${base}/${month}/${f.name}`);
    if (e3 || !blob) { bad.push({ day, error: "could not read the kept file" }); continue; }
    const gz = new Uint8Array(await blob.arrayBuffer());
    let z: { text: string; size: number };
    try { z = await gunzip(gz, MAX_DAY); } catch (e) { bad.push({ day, error: String((e as Error)?.message || e).slice(0, 200) }); continue; }
    const r = parseDay(z.text);
    if (r.dates.some((x: string) => x !== day)) { bad.push({ day, error: "entries of other dates" }); continue; }
    const { data: dayAns, error } = await db.rpc("tally_ingest_day", { p_book: book, p_day: iso(day),
      p_vouchers: dayVouchers(r), p_lines: dayLines(r), p_n: r.n, p_alter: r.alterMax, p_bytes: gz.length });
    if (error) throw new Error(error.message);
    if ((dayAns as any)?.locked === true) { lockedDay(dayAns, day, book, locked, bad); continue; }
    // migration 38 (item 9): a short read (no entries, or fewer than the bridge counted) upserted what came and marked nothing; said in the log
    if ((dayAns as any)?.refused) console.log("tally-ingest day " + String((dayAns as any).refused) + ": nothing marked deleted", book, String((dayAns as any).day || ""));
    done.push(day);
  }
  const next = all.find((m: string) => m > month) || null;
  return { month, done, bad, ...(locked.length ? { locked } : {}), next, months: all.length };
}
// review of 01-Oct-2026: each ledger's group and Tally's groups, kept without touching openings or entries; each ledger's
// chain up to its primary group is worked out here. A ledger not in the copy yet is added with a nil opening
async function applyGroups(firm: string, book: string, ledIn: unknown, grpIn: unknown) {
  const groups = cleanPairs(grpIn, 20000), leds = cleanPairs(ledIn, 100000);
  for (let i = 0; i < groups.length; i += 1000) {
    const { error } = await db.from("tally_groups").upsert(groups.slice(i, i + 1000).map((g: any) => ({ book_id: book, firm_id: firm, name: g[0], parent: g[1] })), { onConflict: "book_id,name" });
    if (error) throw new Error(error.message);
  }
  const { data: allG, error: eg } = await db.from("tally_groups").select("name, parent").eq("book_id", book);
  if (eg) throw new Error(eg.message);
  // group names met whatever their capitals (migration-33)
  const up = new Map((allG || []).map((g: any) => [String(g.name).toLowerCase(), g.parent || ""]));
  const chain = (p: string) => { const out: string[] = []; while (p && out.length < 30 && !out.some((x) => x.toLowerCase() === p.toLowerCase())) { out.push(p); p = up.get(p.toLowerCase()) || ""; } return out; };
  for (let i = 0; i < leds.length; i += 1000) {
    const rows = leds.slice(i, i + 1000).map((l: any) => { const c = chain(l[1]); return { book_id: book, firm_id: firm, name: l[0], parent: l[1], chain: c, primary_group: c.length ? c[c.length - 1] : "" }; });
    const { error } = await db.from("tally_ledgers").upsert(rows, { onConflict: "book_id,name" });
    if (error) throw new Error(error.message);
  }
  const { error: eo } = await db.rpc("tally_year_openings", { p_book: book });
  if (eo) throw new Error(eo.message);
  return { ledgers: leds.length, groups: groups.length };
}
// who sent a full list (migration-33 keeps it with each ledger the list marks deleted): the bridge's computer, or the
// person who uploaded the file
type ListFrom = { source: string; by?: string; device?: string; bridge?: string; computer?: string; user?: string; file?: string };
// declare (migration-34): the sender says the list is complete and how many ledgers it holds; only then may the list mark
// the ledgers missing from it. The bridge's trial-balance list ("ledgers") never declares it
async function ingestLedgers(book: string, body: any, firm?: string, from?: ListFrom, declare?: { complete: boolean; count: number | null }) {
  if (!isDay(body.from) || !isDay(body.openAsOn)) return reply(400, { ok: false, error: "from and openAsOn are dates (yyyymmdd)" });
  // review of 01-Oct-2026: a copy that starts later than the book's own (the bridge keeping 2026-27 where the year 2025-26
  // came from files) must not move the book's start: that would take away the earlier entries. The groups are kept;
  // the openings and entries stay as they are
  const { data: bk } = await db.from("tally_books").select("from_date, firm_id").eq("book_id", book).maybeSingle();
  // migration 130 (b) (the owner's decision of 30-Oct-2026): a trial balance used as opening balances must be as on the day
  // before the books begin (the book's start; a book with none: the day before the upload's own first day). Refused with
  // plain words otherwise; nothing changed
  if (from?.source === "upload_ledgers") {
    const start = bk?.from_date ? String(bk.from_date).slice(0, 10) : iso(body.from);
    const want = dayBefore(start);
    if (iso(body.openAsOn) !== want) {
      return reply(400, { ok: false, refused: "date", error: "This trial balance is as on " + dmyText(iso(body.openAsOn)) + ", but the opening balances of these books are as on " +
        dmyText(want) + " (the day before they begin on " + dmyText(start) + "). In Tally, open the Trial Balance as on " + dmyText(want) + ", export it and upload it again; nothing was changed." });
    }
  }
  if (bk && bk.from_date && iso(body.from) > String(bk.from_date)) {
    const { count } = await db.from("tally_vouchers").select("guid", { count: "exact", head: true }).eq("book_id", book).lt("day", iso(body.from));
    if ((count || 0) > 0) {
      const g = await applyGroups(String(firm || bk.firm_id), book, (Array.isArray(body.ledgers) ? body.ledgers : []).map((l: any) => [l?.[0], l?.[1]]), body.groups);
      console.log("tally-ingest ledgers kept", book, body.from, "book from", bk.from_date, count);
      return reply(200, { ok: true, ...g, kept: "the copy in the cloud starts on " + bk.from_date + " and has " + count + " entries before " + iso(body.from) + ": its openings and entries are kept; the groups are taken" });
    }
  }
  // the names cleaned (migration-23); the same name sent twice is taken once. Two masters that are one once cleaned both go
  // (tally_ingest_ledgers adds their openings into one ledger)
  const seen = new Set<string>();
  const led = (Array.isArray(body.ledgers) ? body.ledgers : []).slice(0, 100000)
    .map((l: any) => [String(l?.[0] || "").slice(0, 300), String(l?.[1] || "").slice(0, 300), String(Math.round(amt(l?.[2]) * 100) / 100)])
    .filter((l: any) => l[0] && !seen.has(l[0]) && seen.add(l[0])).map((l: any) => [cleanName(l[0]), cleanName(l[1]), l[2]]).filter((l: any) => l[0]);
  // the groups (bridge 1.14.7 on): [[name, parent]]; a primary group's parent is empty. Without them the groups kept
  // before stay as they are
  const groups = cleanPairs(body.groups, 20000);
  // migration 130 (a): a trial balance (or masters list) used as the opening balances must itself add up to nil (within
  // Rs 1): a trial balance leaves out the ledgers with a nil balance, so its own total is the books' (review of 2.5.0: a
  // correct file must be able to replace wrong stored openings). Else the stored openings stay, the ledgers and groups are
  // taken at nil (applyGroups), the incoming openings are held and one alert says so (one a day for the same difference)
  let heldOut: { held: number; words: string; g: any } | null = null;
  let masterHeld: { held: number; words: string } | null = null;
  if (await has130()) {
    const sum = new Map<string, number>();
    for (const l of led) sum.set(l[0], Math.round(((sum.get(l[0]) || 0) + Number(l[2])) * 100) / 100);
    const inc = [...sum.entries()] as [string, number][];
    // review of 2.5.0, round 2: a list that changes no stored opening is not judged; round 3: the app's masters upload
    // (declared complete by the caller) is judged as any other list, by its own total (its rows carry every ledger)
    const c = await openingsCandidate(book, inc);
    const total = Math.round(inc.reduce((a, x) => a + x[1], 0) * 100) / 100;
    if (c.changed > 0 && Math.abs(total) > 1) {
      const src = from?.source === "upload_ledgers" ? (from?.file ? "the file " + String(from.file).slice(0, 80) : declare?.complete ? "a ledger masters file uploaded" : "a trial balance uploaded") : "the bridge's trial balance";
      const g = await applyGroups(String(firm || bk?.firm_id), book, led.map((l: any) => [l[0], l[1]]), body.groups);
      const id = Number(await openingsHold(book, src, null, iso(body.openAsOn), inc, "held", total));
      const words = "Opening balances from " + src + " do not add up to nil: " + inrText(total) + ". The opening balances FinCom had stay; the ledgers and groups are taken.";
      console.log("tally-ingest ledgers: openings held", book, JSON.stringify({ held: id, difference: total, source: from?.source }));
      heldOut = { held: id, words, g };
      // a trial balance uploaded as opening balances is refused with the words; the bridge's trial balance goes on to its
      // GSTIN and PAN below (its openings held); a masters list (review of 2.5.0, round 4) goes through as before with the
      // openings FinCom holds in place of its own, so its ledgers, the ones it no longer lists and its record are taken
      if (from?.source === "upload_ledgers" && !declare?.complete) return reply(409, { ok: false, held: id, refused: "nil", error: words, ...g });
      if (declare?.complete) {
        const have = new Map((await selectIn("name, open, open_sent", book, "name", led.map((l: any) => l[0]))).map((r: any) => [String(r.name), r]));
        for (const l of led) { const h: any = have.get(l[0]); l[2] = String(h ? Number(h.open_sent ?? h.open ?? 0) : 0); }
        heldOut = null; masterHeld = { held: id, words };
      }
    }
  }
  // migration-33: the list is add-only (a ledger missing from it marked deleted, never removed) and kept with who sent it;
  // a cloud without migration-33 takes the call without p_list
  const args = { p_book: book, p_from: iso(body.from), p_open_as_on: iso(body.openAsOn), p_ledgers: led, p_groups: groups };
  const list = { source: "full list", ...(from || {}), file: from?.file || (typeof body.file === "string" ? body.file.slice(0, 200) : undefined) };
  // migration-34: a list declared complete goes with p_complete and p_count (a cloud without 34 takes it undeclared: nothing marked)
  let data: any = null, error: any = null;
  if (heldOut) data = { ok: true, held: heldOut.held, kept: heldOut.words, ...heldOut.g };
  else if (declare?.complete) ({ data, error } = await db.rpc("tally_ingest_ledgers_g", { ...args, p_list: list, p_complete: true, p_count: declare.count }));
  if (!heldOut && (!declare?.complete || (error && /p_complete|p_count|tally_ingest_ledgers_g|could not find|does not exist|schema cache/i.test(error.message)))) ({ data, error } = await db.rpc("tally_ingest_ledgers_g", { ...args, p_list: list }));
  if (error && /p_list|tally_ingest_ledgers_g|could not find|does not exist|schema cache/i.test(error.message)) ({ data, error } = await db.rpc("tally_ingest_ledgers_g", args));
  if (error) throw new Error(error.message);
  // FinCom Bridge 2.1.2 on: each ledger's GSTIN and PAN ([name, group, opening, gstin, pan]), for matching a bill's supplier
  // to its ledger (migration-28; an older cloud without it just leaves them out)
  const ids = (Array.isArray(body.ledgers) ? body.ledgers : []).slice(0, 100000)
    .filter((l: any) => Array.isArray(l) && l[0] && (l[3] || l[4]))
    .map((l: any) => [cleanName(String(l[0]).slice(0, 300)), String(l[3] || "").toUpperCase().slice(0, 15), String(l[4] || "").toUpperCase().slice(0, 10)]);
  let idsOut: any = null;
  if (ids.length) {
    const r = await db.rpc("tally_ingest_ledger_ids", { p_book: book, p_ids: ids });
    idsOut = r.error ? { idsError: /tally_ingest_ledger_ids|does not exist|schema cache/i.test(r.error.message) ? "migration-28 not applied" : r.error.message } : { ids: r.data?.ids };
  }
  return reply(200, { ok: true, ...data, ...(idsOut || {}), ...(masterHeld ? { held: masterHeld.held, kept: masterHeld.words } : {}) });
}
// ---------- fast-sync (migration-13): the work done by the server, from a queue (pgmq tally_work), so it finishes even
// when the browser that handed it over is closed. A piece is {job, firm, book, days:[{day, gz}]} (a part of a day book),
// {job, firm, book, month} (a month of the kept day books read again) or {job, firm, book, upload: {...}} (a byte range of a
// Day Book uploaded to Storage: uploadPiece, round 20). A piece that fails is seen again after its
// time is up (VT seconds) and tried up to 5 times; then the job says what failed. Done pieces are archived (kept).
// Run by: the hand-over itself (in the background, after answering) and the database's timer every 30 seconds.
const VT = Number(Deno.env.get("TALLY_WORK_VT") || 240), TRIES = 5;      // seconds a piece is hidden while worked on (tests: shorter)
// deno-lint-ignore no-explicit-any
const later = (p: Promise<unknown>) => { const er = (globalThis as any).EdgeRuntime; if (er && typeof er.waitUntil === "function") er.waitUntil(p); else p.catch(() => {}); };
// A stopped job stays stopped: tally_job_step (migration 13) sets the status from done/total on every step, so a piece that
// was already running when another piece stopped the job (a Fatal, or 5 tries) would turn "failed" back into "running" and the
// job would never end. The stop leaves its own entry in bad (no day); a later step that finds it puts "failed" back.
async function jobStep(job: string, units: number, bad: unknown[], failed?: string) {
  const { error } = await db.rpc("tally_job_step", { p_job: job, p_done: units, p_bad: bad || [], p_failed: failed || null });
  if (error) { fail("job_step", error); console.error("tally-ingest job step", job, error.message); return; }
  if (failed) return;
  const { data: j } = await db.from("tally_jobs").select("status, bad").eq("id", job).maybeSingle();
  // deno-lint-ignore no-explicit-any
  if (j && j.status !== "failed" && Array.isArray(j.bad) && j.bad.some((b: any) => b && typeof b === "object" && !b.day && b.error)) {
    const { error: e2 } = await db.from("tally_jobs").update({ status: "failed" }).eq("id", job).neq("status", "failed");
    if (e2) { fail("job_step", e2); console.error("tally-ingest job step (kept stopped)", job, e2.message); }
  }
}
// review 47/48 M4, M5, L2: a piece that can never succeed (another file, an entry too large, a Storage that ignores Range):
// the job stops at once with these words, no 5 tries
class Fatal extends Error {}
async function workPiece(m: any) {
  const job = String(m?.job || ""), firm = String(m?.firm || ""), book = String(m?.book || "");
  if (!job || !firm || !book) return;
  if (Array.isArray(m.days)) {
    const r = await ingestDaysRaw(firm, book, m.days);
    if (r.error) throw new Error(r.error);
    await checkQueue(book, r.done);     // migration 133: the upload's days checked against Tally
    if (r.done.length) gstWant(book);
    await jobStep(job, r.done.length + r.bad.length, r.bad);
  } else if (/^\d{6}$/.test(String(m.month || ""))) {
    const r = await reparseMonthRaw(firm, book, m.month);
    gstWant(book);
    await jobStep(job, 1, r.bad || []);
  } else if (m.upload && typeof m.upload === "object") {
    await uploadPiece(job, firm, book, m.upload);
  }
}
// ---------- round 20 (migration 47): a Day Book uploaded to Storage (bucket tally-uploads, '<firm>/<job>.xml', by the app's
// resumable upload) is split into days HERE, from the queue, a piece of a few MB at a time, so the page can be closed.
// A piece {job, firm, book, upload: {path, size, from, range: {from, to}, enc, tail, tailAt, pend, seen, late, ext, top}}
// reads the bytes [from, from + PIECE) of the stored file (Range), decodes them (UTF-16LE with or without the BOM, UTF-8 with
// or without; a range end inside a character is moved back to the character's start), and cuts the text into vouchers with
// the browser's own rule (TCloudUp.split, src/js/49-tally-cloud.js: /<VOUCHER\b[\s\S]*?<\/VOUCHER>/, the first <DATE>, inside
// the period only). The text after the last whole voucher (a voucher cut at the range end) is carried in the next piece's
// message ("tail"). A Day Book is in date order, so the vouchers of the latest date met so far are carried too ("pend": its
// day may go on in the next range) and every earlier day is complete: it becomes the browser's day file
// ("<ENVELOPE><BODY><DATA>" + each voucher in <TALLYMESSAGE> + "</DATA></BODY></ENVELOPE>"), packed and queued as the existing
// days pieces ({days: [{day, gz}]}, at most 31 days or 4 MB a piece, as the browser's hand-over). The last piece queues
// the rest and every day of the period with no entry (an empty file, as the browser sends). A file NOT in date order: a
// voucher of a day already queued marks that day "late"; after the last piece a second pass reads again the byte ranges
// where the late days' vouchers were ("ext": per day, the range boundaries around them) and queues each late day WHOLE
// (the job's total grows by those days). Progress: tally_job_step on the job (done counts the days read by tally_ingest_day).
// Each piece logs the time of its own work (decoding, cutting, building and packing; not the waits for Storage or the queue).
const UPLOAD_BUCKET = "tally-uploads", UPLOAD_MAX = 2 * 1024 * 1024 * 1024;
const PIECE = Math.max(65536, Math.min(16 * 1024 * 1024, Math.floor(Number(Deno.env.get("TALLY_UPLOAD_PIECE")) || 4 * 1024 * 1024)));
const MAX_CARRY = 6 * 1024 * 1024;            // characters a piece's message may carry (an open day, a cut voucher; review M5: was 24 M)
// review M5: the cut voucher carried into the next piece; an entry longer than this stops the job with words
const MAX_TAIL = Math.max(65536, Math.floor(Number(Deno.env.get("TALLY_UPLOAD_MAX_TAIL")) || 2 * 1024 * 1024));
const addDay = (d: string, n: number) => new Date(Date.UTC(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8) + n)).toISOString().slice(0, 10).replace(/-/g, "");
const realDay = (d: unknown) => isDay(d) && addDay(d as string, 0) === d;
function periodDays(from: string, to: string) { const out: string[] = []; for (let d = from; d <= to && out.length <= 4000; d = addDay(d, 1)) out.push(d); return out; }
function bytesB64(u: Uint8Array) { let s = ""; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode(...u.subarray(i, i + 0x8000)); return btoa(s); }
// [from, to] of a stored upload (Supabase Storage answers a Range with 206 and Content-Range "bytes a-b/size"); null: not there.
// Review M4: never the whole object into memory. A server that ignores the Range (200: a proxy, a CDN, another backend):
// from the start only, at most the bytes asked are read from the stream and the rest cancelled; from further on it cannot be
// read in pieces at all (Fatal, with words). Review L5: Storage's own error text goes to the log only
async function storageRange(path: string, from: number, to: number): Promise<{ bytes: Uint8Array; size: number } | null> {
  const r = await fetch(URL.replace(/\/+$/, "") + "/storage/v1/object/authenticated/" + UPLOAD_BUCKET + "/" + path.split("/").map(encodeURIComponent).join("/"),
    { headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, Range: "bytes=" + from + "-" + to } });
  const total = (h: string | null) => Number(((h || "").match(/\/(\d+)\s*$/) || [])[1] || 0);
  if (r.status === 404 || r.status === 400) { await r.body?.cancel(); return null; }
  if (r.status === 416) { await r.body?.cancel(); return { bytes: new Uint8Array(0), size: total(r.headers.get("content-range")) }; }
  if (!r.ok) {
    fail("storage", "storage " + r.status); console.error("tally-ingest storage", r.status, path, (await r.text().catch(() => "")).slice(0, 300));
    throw new Error("FinCom's storage answered " + r.status + " for the uploaded Day Book; it is tried again.");
  }
  const want = to - from + 1;
  if (r.status === 206) {
    const all = new Uint8Array(await r.arrayBuffer());
    return { bytes: all.length > want ? all.subarray(0, want) : all, size: total(r.headers.get("content-range")) || from + all.length };
  }
  const size = Number(r.headers.get("content-length") || 0);
  if (from > 0 || !r.body || !size) {
    await r.body?.cancel();
    throw new Fatal("FinCom's storage did not answer the byte range asked (it sent the whole file), so the Day Book cannot be read in pieces: tell FinCom's support.");
  }
  const out = new Uint8Array(Math.min(want, size)), rd = r.body.getReader();
  let got = 0;
  while (got < out.length) {
    const { done, value } = await rd.read();
    if (done || !value) break;
    const k = Math.min(value.length, out.length - got);
    out.set(value.subarray(0, k), got); got += k;
  }
  await rd.cancel().catch(() => {});
  return { bytes: out.subarray(0, got), size };
}
// the bytes of whole characters only (a range end inside a character moves back to its start)
function wholeChars(b: Uint8Array, enc: string) {
  if (enc === "utf-16le") {
    let c = b.length & ~1;
    if (c >= 2) { const u = b[c - 2] | (b[c - 1] << 8); if (u >= 0xD800 && u <= 0xDBFF) c -= 2; }        // a surrogate pair cut in two
    return c;
  }
  let k = b.length - 1, back = 0;
  while (k >= 0 && (b[k] & 0xC0) === 0x80 && back < 3) { k--; back++; }
  if (k < 0) return b.length;
  const need = b[k] >= 0xF0 ? 4 : b[k] >= 0xE0 ? 3 : b[k] >= 0xC0 ? 2 : 1;
  return k + need > b.length ? k : b.length;
}
// 28-Oct-2026: a JSON Day Book's object not yet whole, carried to the next piece: an account number, IFSC or "favouring" whose
// value is whole in it is emptied (as dropBankDetails does once the voucher is whole); the JSON stays valid
const dropJsonBank = (t: string) => /accountnumber|ifscode|paymentfavouring/i.test(t) ? t.replace(/"(accountnumber|ifscode|paymentfavouring)"(\s*:\s*)"(?:[^"\\]|\\.)*"/gi, '"$1"$2""') : t;
const dayXml = (vs: string[]) => "<ENVELOPE><BODY><DATA>" + vs.map((v) => "<TALLYMESSAGE>" + v + "</TALLYMESSAGE>").join("") + "</DATA></BODY></ENVELOPE>";
async function uploadPiece(job: string, firm: string, book: string, u: any) {
  const t0 = performance.now(); let wait = 0;
  const timed = async <T>(p: PromiseLike<T>): Promise<T> => { const t = performance.now(); try { return await p; } finally { wait += performance.now() - t; } };
  const rf = String(u?.range?.from || ""), rt = String(u?.range?.to || ""), path = String(u?.path || ""), late = u?.pass === "late";
  if (!path || !realDay(rf) || !realDay(rt)) throw new Error("the upload's piece is incomplete (path, period)");
  // review L2: only the job's own file, '<firm>/<job>.xml' (the path upload_new issued), is ever read
  if (path !== firm + "/" + job + ".xml") throw new Fatal("This upload's piece names another file than its job's; it is not read.");
  const from = Math.max(0, Math.floor(Number(u.from) || 0)), size0 = Math.floor(Number(u.size) || 0);
  const end = late ? Math.min(Math.floor(Number(u.end) || 0), size0) : size0;
  const got = from < end ? await timed(storageRange(path, from, Math.min(end, from + PIECE) - 1)) : { bytes: new Uint8Array(0), size: size0 };
  if (!got) {
    // 2.4.4 (review 244 R2-M2): the file is removed once its last piece is queued; this piece run again after that queued
    // its work already
    const { data: jr } = await timed(db.from("tally_jobs").select("upload").eq("id", job).maybeSingle());
    const at = String((jr as any)?.upload?.at || "");
    if (at && at !== (late ? "late:" : "main:") + from) { console.log("tally-ingest upload piece", job, "ran again after its file was removed: its work was queued already (" + at + ")"); return; }
    throw new Error("The uploaded Day Book is not in FinCom's storage any more (" + path + ").");
  }
  const bytes = got.bytes;
  let enc = String(u.enc || "");
  if (!enc) {
    if (bytes[0] === 0xFE && bytes[1] === 0xFF) throw new Error("The file is UTF-16 big-endian, which Tally does not write: export the Day Book from Tally again.");
    enc = (bytes[0] === 0xFF && bytes[1] === 0xFE) || (bytes.length > 1 && bytes[1] === 0 && bytes[0] !== 0) ? "utf-16le" : "utf-8";
  }
  const isLast = from + bytes.length >= end;
  const cut = isLast ? bytes.length : wholeChars(bytes, enc);
  if (!isLast && cut === 0) throw new Error("a piece of the upload holds no whole character");
  const nextFrom = from + cut;
  const tail0 = typeof u.tail === "string" ? u.tail : "", tailLen = tail0.length, tailAt0 = Number.isFinite(Number(u.tailAt)) ? Number(u.tailAt) : from;
  // only the very start of the file may hold the BOM (dropped); elsewhere U+FEFF is text
  const fresh = new TextDecoder(enc, { ignoreBOM: from > 0 }).decode(bytes.subarray(0, cut));
  // 28-Oct-2026: a JSON Day Book (told at its first piece; a late pass reads it again from its start): its objects cut out
  // whole by the scanner (its state carried from piece to piece, as the XML's cut voucher is), each as Tally's XML element
  const fmt = String(u.fmt || "") || (from === 0 && isJsonText(fresh) ? "json" : "xml");
  const js = fmt === "json" ? jsonScanner(u.js && typeof u.js === "object" ? { ...u.js, buf: tail0 } : null) : null;
  const jsCarried = js ? js.carried() : 0;
  const jsRaw: string[] = js ? js.push(fresh) : [];
  // the first object cut out began in the carried part (at tailAt0) when one was carried; every other in this piece
  const jsEls = jsRaw.map((t, i) => ({ x: elemXml(t), carried: i === 0 && jsCarried > 0 })).filter((e) => /^<VOUCHER[\s>]/.test(e.x));
  const jsAt = new Map<number, boolean>(); let jsLen = 0;
  for (const e of jsEls) { jsAt.set(jsLen, e.carried); jsLen += e.x.length; }
  const text = js ? jsEls.map((e) => e.x).join("") : tail0 + fresh;
  const pend: Record<string, string[]> = (u.pend && typeof u.pend === "object") ? u.pend : {};
  const seen = new Set<string>(Array.isArray(u.seen) ? u.seen : []), lateDays = new Set<string>(Array.isArray(u.late) ? u.late : []), only = new Set<string>(Array.isArray(u.only) ? u.only : []);
  const ext: Record<string, number[]> = (u.ext && typeof u.ext === "object") ? u.ext : {};
  let top = String(u.top || ""), lastEnd = 0, n = 0, m: RegExpExecArray | null;
  const re = /<VOUCHER\b[\s\S]*?<\/VOUCHER>/g;
  while ((m = re.exec(text))) {
    lastEnd = re.lastIndex;
    const v = m[0], d = (v.match(/<DATE>(\d{8})<\/DATE>/) || [])[1];
    if (!d || d < rf || d > rt) continue;
    n++;
    if (late) { if (only.has(d)) (pend[d] = pend[d] || []).push(dropBankDetails(v)); continue; }
    const at = js ? (jsAt.get(m.index) ? tailAt0 : from) : m.index < tailLen ? tailAt0 : from, e = ext[d];
    ext[d] = e ? [Math.min(e[0], at), Math.max(e[1], nextFrom)] : [at, nextFrom];
    if (seen.has(d)) { lateDays.add(d); continue; }
    (pend[d] = pend[d] || []).push(dropBankDetails(v));   // 2.4.4 (review 244 R2-M2): never a salary payment's bank details queued
    if (d > top) top = d;
  }
  // the text after the last whole voucher: from a voucher's start (cut at the range end), else its last characters
  const k = text.slice(lastEnd).search(/<VOUCHER\b/);
  const tailStart = k >= 0 ? lastEnd + k : Math.max(lastEnd, text.length - 16);
  // 2.4.4 (review 244 R3-L1): the cut voucher carried in the next piece's message (kept in the queue's archive) without the
  // bank details; a tag cut at the range end is whole again when the voucher is re-joined, and cleaned then. A JSON Day
  // Book carries its scanner's state instead (the object not yet whole), its bank details dropped once it is whole
  const jsState = js ? js.state() : null;
  const tail = js ? dropJsonBank(String(jsState!.buf || "")) : dropBankDetails(text.slice(tailStart)), tailAt = js ? (jsCarried && !jsRaw.length ? tailAt0 : from) : tailStart < tailLen ? tailAt0 : from;
  // the days complete now: every day before the latest met (a Day Book is in date order); at the end, all
  const emit = late ? (isLast ? [...only].sort() : []) : Object.keys(pend).filter((d) => isLast || d < top).sort();
  const files: { day: string; vs: string[] }[] = emit.map((d) => ({ day: d, vs: pend[d] || [] }));
  for (const d of emit) delete pend[d];
  if (!late) {
    for (const d of emit) seen.add(d);
    if (isLast) for (const d of periodDays(rf, rt)) if (!seen.has(d)) { files.push({ day: d, vs: [] }); seen.add(d); }
  }
  if (tail.length > MAX_TAIL) throw new Fatal("An entry in the Day Book (near byte " + tailAt + ") is larger than FinCom reads (" + Math.round(tail.length / 1024) + " K characters, at most " + Math.round(MAX_TAIL / 1024) + " K): check that entry in Tally, then upload again.");
  let carry = tail.length; for (const d in pend) for (const v of pend[d]) carry += v.length;
  if (carry > MAX_CARRY) throw new Fatal("A day of the Day Book is larger than FinCom reads in one piece (" + Math.round(carry / 1048576) + " M characters): upload a shorter period.");
  // a file not in date order: the late days are read again whole after this (a second pass over the ranges their vouchers
  // were in); the job's total grows by them in the same step that queues the last piece's work, so the job is not done
  // before they are. Review M3: this piece's day files and its next piece are handed over in ONE call (tally_upload_advance,
  // migration 47), queued only while the job's cursor is this piece's own ('main:<from>' / 'late:<from>'), and the cursor
  // moved to the next piece's in the same transaction: a piece run again (killed before its message was archived) queues
  // nothing twice and raises the total once
  const lt = !late && isLast ? [...lateDays].sort() : [];
  const msgs: Record<string, unknown>[] = [];
  let batch: { day: string; gz: string }[] = [], bsize = 0, queued = 0;
  const flush = () => { if (batch.length) { msgs.push({ job, firm, book, days: batch }); queued += batch.length; batch = []; bsize = 0; } };
  for (const f of files) {
    const gz = bytesB64(await gzipBytes(new TextEncoder().encode(dayXml(f.vs))));
    if (batch.length && (bsize + gz.length > 4e6 || batch.length >= 31)) flush();
    batch.push({ day: f.day, gz }); bsize += gz.length;
  }
  flush();
  let next: Record<string, unknown> | null = null;
  if (!isLast) next = { ...u, from: nextFrom, enc, fmt, js: jsState ? { ...jsState, buf: "" } : undefined, tail, tailAt, pend, seen: [...seen], late: [...lateDays].sort(), ext, top };
  else if (lt.length) {
    // a JSON Day Book's late days are read again from its start (an object's place in the file is known only from there)
    const a = js ? 0 : Math.min(...lt.map((d) => ext[d][0])), b = js ? size0 : Math.max(...lt.map((d) => ext[d][1]));
    next = { path, size: size0, range: { from: rf, to: rt }, enc, fmt, pass: "late", from: a, end: b, only: lt, pend: {}, tail: "", tailAt: a };
    console.log("tally-ingest upload not in date order: " + lt.length + " day(s) read again whole", job, lt.slice(0, 10).join(","));
  }
  if (next) msgs.push({ job, firm, book, upload: next });
  const at = (late ? "late:" : "main:") + from, nextAt = next ? ((next.pass === "late" ? "late:" : "main:") + next.from) : "end";
  const { data: adv, error: advErr } = await timed(db.rpc("tally_upload_advance", { p_job: job, p_at: at, p_next: nextAt, p_msgs: msgs, p_late: lt.length }));
  if (advErr) throw dbFail("upload piece " + job, advErr, "The upload's next part could not be queued just now; it is tried again.");
  if ((adv as any)?.moved === false) {
    console.log("tally-ingest upload piece", job, at, "ran again: its work was queued already (" + (adv as any)?.at + ")");
    // 2.4.4 (review 244 R3-M1): the last piece killed after its advance and before the file's removal: removed now
    if ((adv as any)?.at === "end") { const { error: rmErr } = await timed(db.storage.from(UPLOAD_BUCKET).remove([path])); if (rmErr) console.error("tally-ingest upload file not removed", job, rmErr.message); }
    return;
  }
  await timed(jobStep(job, 0, []));
  // 2.4.4 (review 244 R2-M2): the uploaded Day Book itself (it may hold employees' bank details) is not kept once every piece
  // of it is queued: its days are cut, cleaned and queued; nothing reads the file after the last piece
  if (nextAt === "end") {
    const { error: rmErr } = await timed(db.storage.from(UPLOAD_BUCKET).remove([path]));
    if (rmErr) { fail("storage", rmErr); console.error("tally-ingest upload file not removed", job, rmErr.message); }
  }
  console.log("tally-ingest upload piece", job, "from", from, cut, "bytes", "work", (performance.now() - t0 - wait).toFixed(1), "ms", "vouchers", n, "days", queued, late ? "late pass" : "", isLast ? "last" : "");
}
async function work(budgetMs: number) {
  const until = Date.now() + budgetMs; let n = 0;
  while (Date.now() < until) {
    const { data, error } = await db.rpc("tally_work_read", { p_vt: VT, p_n: 1 });
    if (error) throw new Error(error.message);
    const x = (data || [])[0];
    if (!x) break;
    try { await workPiece(x.message); await db.rpc("tally_work_done", { p_msg: x.msg_id }); n++; }
    catch (e) {
      const why = String((e as Error)?.message || e).slice(0, 300);
      fail("work", why); console.error("tally-ingest work", x.msg_id, x.read_ct, why);
      const fatal = e instanceof Fatal;
      if (fatal || x.read_ct >= TRIES) {
        await db.rpc("tally_work_done", { p_msg: x.msg_id }); if (x.message?.job) await jobStep(String(x.message.job), 0, [{ error: why }], fatal ? why : "Stopped after " + TRIES + " tries: " + why);
        // 2.4.4 (review 244 R2-M2): an upload whose piece failed for good is not read again: its file (it may hold employees'
        // bank details) is not kept either; the job's own path only
        if (x.message?.upload && x.message?.job && x.message?.firm) {
          const { error: rmErr } = await db.storage.from(UPLOAD_BUCKET).remove([String(x.message.firm) + "/" + String(x.message.job) + ".xml"]);
          if (rmErr) console.error("tally-ingest upload file not removed", x.message.job, rmErr.message);
        }
      }
    }
  }
  return n;
}
// round 64 (the owner's GB TEXCOAT, 16-Oct-2026: 3 uploads, 560 days held, every page empty): a book filled only by Day Book
// uploads had no start (tally_books.from_date) nor openings date (open_as_on), and every report asks for the start
// (tally_pick). An upload sets them when the book has none: from = the upload's first day, openings as on the day before
// (Tally's ledger openings are as at the books' beginning). A start already there is never moved (a bridge's later
// "ledgers" call cannot move it forward either: ingestLedgers keeps it when entries lie before). Never fails the upload
async function bookStartFromUpload(book: string, from: string) {
  if (!book || !realDay(from)) return;
  try {
    const { data: bk, error } = await db.from("tally_books").select("from_date, open_as_on").eq("book_id", book).maybeSingle();
    if (error || !bk) { if (error) console.log("tally-ingest upload_done: the book's start not read", book, String(error.message || "").slice(0, 160)); return; }
    const t = new Date(Date.UTC(+from.slice(0, 4), +from.slice(4, 6) - 1, +from.slice(6, 8) - 1)).toISOString().slice(0, 10);
    if (!bk.from_date) {
      const { error: e1 } = await db.from("tally_books").update({ from_date: iso(from), ...(bk.open_as_on ? {} : { open_as_on: t }) }).eq("book_id", book).is("from_date", null);
      if (e1) console.log("tally-ingest upload_done: the book's start not set", book, String(e1.message || "").slice(0, 160));
      else console.log("tally-ingest upload_done: the book's start set from the upload", book, iso(from), bk.open_as_on ? "" : "openings as on " + t);
    } else if (!bk.open_as_on) {
      const f = String(bk.from_date).slice(0, 10), d = new Date(f + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() - 1);
      const { error: e2 } = await db.from("tally_books").update({ open_as_on: d.toISOString().slice(0, 10) }).eq("book_id", book).is("open_as_on", null);
      if (e2) console.log("tally-ingest upload_done: the openings date not set", book, String(e2.message || "").slice(0, 160));
    }
  } catch (e) { console.log("tally-ingest upload_done: the book's start not set", book, String((e as Error)?.message || e).slice(0, 160)); }
}
// next-book-start (08-Nov-2026): a book filled only by a bridge's period entries and ledger-list rounds had no start nor
// openings date (only an openings file or an upload set them), so the browser and tally_pick ignored it, its entries shown
// nowhere. The rules are in bookstart.js: the start is the earliest day known (the bridge's reported start, the first entry
// and day held, the day just stored, the first day Tally counted entries on for a chosen older period; never a round's
// openingsAt); a book with none gets it; a book with one has it moved EARLIER only, never later: with a ledger round dated
// that day (just before the round is taken: openings and start change together), else once the days between are all
// fetched (one bell line); meanwhile the day is wanted (returned: the "state" call keeps it in tally_books.state.fincomWant
// and booksFromFor answers it, so the bridge's next round is dated it). One update each, guarded in the database (from_date
// is null / later than the new day); booksFromFor's memo of the book dropped on a change. A book is looked at again after
// 5 minutes, or at once when a call brings a day earlier than its start or a dated round. Never fails the call
const startMemo = new Map<string, { from: string; want: string; t: number }>();
async function bookStartFromState(book: string, o: { stateFrom?: string; day?: string; openingsAt?: string } = {}): Promise<string> {
  if (!book) return "";
  const m = startMemo.get(book), day = dayOf(o.day || ""), sf = dayOf(o.stateFrom || ""), at = dayOf(o.openingsAt || "");
  if (m && memoAnswers(m, o, Date.now())) return m.want;   // (a round dated another day than the start always looks)
  const memo = (from: string, want = "") => {
    if ((m?.want || "") !== want) fromMemo.delete(book);
    if (startMemo.size > 5000) startMemo.clear();
    startMemo.set(book, { from, want, t: Date.now() });
    return want;
  };
  try {
    const { data: bk, error } = await db.from("tally_books").select("from_date, open_as_on, state, firm_id, client_id, company").eq("book_id", book).maybeSingle();
    if (error || !bk) { if (error) console.log("tally-ingest: the book's start not read", book, String(error.message || "").slice(0, 160)); return m?.want || ""; }
    const was = dayOf(bk.from_date ? String(bk.from_date) : "");
    const first = (t: string, q?: (x: any) => any) => { let x = db.from(t).select("day").eq("book_id", book); if (q) x = q(x); return x.order("day", { ascending: true }).limit(1); };
    // the first day Tally counted entries on (tally_period_days, migration 98; without it: none)
    const [{ data: v, error: ve }, { data: d, error: de }, { data: c }] = await Promise.all([first("tally_vouchers"), first("tally_days"), first("tally_period_days", (x) => x.gt("tally_n", 0))]);
    if (ve || de) { console.log("tally-ingest: the book's first day not read", book, String((ve || de)?.message || "").slice(0, 160)); return m?.want || ""; }
    const from = o.stateFrom !== undefined ? sf : dayOf(bk.state && typeof bk.state === "object" ? String((bk.state as any).from || "") : "");
    const b: any = { fromDate: was, openAsOn: bk.open_as_on, stateFrom: from, firstVoucher: (v as any)?.[0]?.day, firstDay: (d as any)?.[0]?.day,
      firstCounted: (c as any)?.[0]?.day, day, openingsAt: at };
    const known = earliestKnown(b);
    if (was && known && known < was && at !== known) {
      // the days between still to count or to bring (as tally_period_next: not counted, or Tally's entries not all held),
      // and still to count (tally_n null: an earlier day may yet turn up); without migration 98: none
      const gap = () => db.from("tally_period_days").select("day").eq("book_id", book).gte("day", iso(known)).lt("day", iso(was));
      const [{ data: pend, error: pe }, { data: unc, error: ue }] = await Promise.all([
        gap().or("tally_n.is.null,and(tally_n.gt.0,done_at.is.null,upload_at.is.null)").limit(1), gap().is("tally_n", null).limit(1)]);
      const has = (rows: unknown, err: any) => err ? !/does not exist|schema cache|PGRST/i.test(String(err.message || "")) : Array.isArray(rows) && rows.length > 0;
      b.gapPending = has(pend, pe); b.gapUncounted = has(unc, ue);
    }
    const r = startDecision(b);
    const said = "(state from " + (from || "none") + ", first known " + (known || "none") + (at ? ", openings as at " + at : "") + ")";
    if (r.kind === "none") return memo(was);
    if (r.kind === "wait") return memo(was, r.want);
    if (r.kind === "move") {
      const mv = r.move!;
      const { data: up, error: e2 } = await db.from("tally_books").update({ from_date: mv.from_date, open_as_on: mv.open_as_on }).eq("book_id", book).gt("from_date", mv.from_date).select("book_id");
      if (e2) { console.log("tally-ingest: the book's start not moved", book, String(e2.message || "").slice(0, 160)); return m?.want || ""; }
      memo(mv.from_date.replace(/-/g, "")); fromMemo.delete(book);
      if (!Array.isArray(up) || !up.length) return "";   // moved by another call meanwhile
      console.log("tally-ingest: the book's start moved earlier", book, mv.was, "->", mv.from_date, "openings as on " + mv.open_as_on, r.withRound ? "with the ledger round's openings" : "openings still as at " + mv.was, said);
      if (r.withRound) return "";
      // the bell (migration 47's tally_alerts, as migration 130's held openings): one line, on the day of the move
      const { error: ae } = await db.from("tally_alerts").insert({ firm_id: bk.firm_id, client_id: bk.client_id, book_id: book, device_id: uuidOfHex(await sha256("tally_book_start:" + book + ":" + mv.from_date)),
        kind: "summary", day: istDay(Date.now()), words: movedWords(String(bk.company || ""), mv), data: { bookStartMoved: { from: mv.from_date, was: mv.was }, openingsAt: mv.was } });
      if (ae && !/duplicate|23505/i.test(String(ae.message || "") + String((ae as any).code || ""))) console.log("tally-ingest: the start's bell line not kept", book, String(ae.message || "").slice(0, 160));
      return "";
    }
    const patch = r.patch!;
    const { error: e1 } = await db.from("tally_books").update(patch).eq("book_id", book).is("from_date", null);
    if (e1) { console.log("tally-ingest: the book's start not set", book, String(e1.message || "").slice(0, 160)); return ""; }
    fromMemo.delete(book); startMemo.delete(book);
    console.log("tally-ingest: the book's start set", book, patch.from_date, patch.open_as_on ? "openings as on " + patch.open_as_on : "", said);
    return "";
  } catch (e) { console.log("tally-ingest: the book's start not set", book, String((e as Error)?.message || e).slice(0, 160)); return m?.want || ""; }
}
// a person hands over work: a day book (its days, a part at a time) or the kept day books to be read again
async function queueJob(firm: string, client: string, book: string, user: string, body: any, isOwner: () => Promise<boolean>) {
  if (body.kind === "job_new") {
    const total = Math.max(0, Math.min(5000, Math.floor(Number(body.total) || 0)));
    const { data, error } = await db.from("tally_jobs").insert({ firm_id: firm, client_id: client, book_id: book, kind: "daybook", total, created_by: user, message: String(body.name || "").slice(0, 200) }).select("id").single();
    if (error) throw new Error(error.message);
    return reply(200, { ok: true, job: data.id });
  }
  if (body.kind === "stage_days") {
    const { data: j } = await db.from("tally_jobs").select("id, firm_id, client_id, kind, status").eq("id", String(body.job || "")).maybeSingle();
    if (!j || j.firm_id !== firm || j.client_id !== client || j.kind !== "daybook") return reply(404, { ok: false, error: "No such job for this client." });
    const days0 = (Array.isArray(body.days) ? body.days : []).filter((d: any) => isDay(d?.day) && typeof d?.gz === "string").slice(0, 62).map((d: any) => ({ day: d.day, gz: d.gz }));
    // 2.4.4 (review 244 R3-L1): a day the browser hands over is queued (and archived) without employees' bank details
    const days: { day: string; gz: string }[] = [];
    for (const d of days0) {
      try {
        const z = await gunzip(b64bytes(d.gz), MAX_DAY), clean = dropBankDetails(z.text);
        days.push(clean === z.text ? d : { day: d.day, gz: bytesB64(await gzipBytes(new TextEncoder().encode(clean))) });
      } catch (_) { days.push(d); }    // not a day it can open: queued as before, refused where it is read
    }
    if (days.length) { const { error } = await db.rpc("tally_work_send", { p_msg: { job: j.id, firm, book, days } }); if (error) throw new Error(error.message); }
    if (body.last) {
      const { data: cur } = await db.from("tally_jobs").select("done, total").eq("id", j.id).single();
      await db.from("tally_jobs").update({ sealed: true, updated_at: new Date().toISOString(), ...(cur && cur.done >= cur.total ? { status: "done" } : {}) }).eq("id", j.id);
    }
    later(work(110000));
    return reply(200, { ok: true, queued: days.length });
  }
  // round 20 (migration 47): a Day Book through Storage. upload_new: the job (kind upload, its total the period's days) and
  // the path the app's resumable upload writes to; the period, size and name kept on the job (tally_jobs.upload). A cloud
  // without 47 answers 'unknown kind' (the app then hands the file over the old way)
  if (body.kind === "upload_new") {
    const from = String(body.from || ""), to = String(body.to || ""), size = Number(body.size), name = String(body.name || "").slice(0, 200);
    if (!realDay(from) || !realDay(to) || from > to || periodDays(from, to).length > 3700) return reply(400, { ok: false, error: "Give the Day Book's period: from and to as yyyymmdd, from not after to." });
    if (!Number.isInteger(size) || size <= 0) return reply(400, { ok: false, error: "Give the file's size in bytes." });
    if (size > UPLOAD_MAX) return reply(413, { ok: false, error: "The file is larger than 2 GB; export the Day Book in two parts." });
    const id = crypto.randomUUID(), path = `${firm}/${id}.xml`, total = periodDays(from, to).length;
    const { error } = await db.from("tally_jobs").insert({ id, firm_id: firm, client_id: client, book_id: book, kind: "upload", total, created_by: user, message: name, upload: { path, from, to, size, name } });
    // review L4: only the errors that mean 'no kind upload here' (the kind check, the upload column missing); any other is a 500
    if (error && (["42703", "PGRST204"].includes(String((error as any).code || "")) || /tally_jobs_kind_check/.test(String(error.message || "")))) {
      console.log("tally-ingest upload_new: the cloud does not take uploads yet (migration 47)", String(error.message || "").slice(0, 160));
      return reply(400, { ok: false, error: "unknown kind: this cloud does not take Day Book uploads yet (migration 47)" });
    }
    if (error) throw dbFail("upload_new", error, "The upload could not be started just now; try again.");
    return reply(200, { ok: true, job: id, path, bucket: UPLOAD_BUCKET, days: total });
  }
  // 17-Oct-2026 (staging: a 170 MB Day Book refused by Storage with 413; its job stayed 'queued', sealed false, for ever):
  // upload_fail {job, reason}: the browser could not put the file in Storage (or start the job). The job (kind upload, this
  // client's, not sealed) is marked failed with the reason; whatever of its file is in Storage is removed (the job's own
  // path only). A sealed job is never touched (answered 'already'). A later upload_done of the same job (the browser goes
  // on with the same upload) starts it as before
  if (body.kind === "upload_fail") {
    const { data: j } = await db.from("tally_jobs").select("id, firm_id, client_id, kind, sealed, upload").eq("id", String(body.job || "")).maybeSingle();
    const up = (j as any)?.upload;
    if (!j || j.firm_id !== firm || j.client_id !== client || j.kind !== "upload" || !up || typeof up.path !== "string") return reply(404, { ok: false, error: "No such upload for this client." });
    if (j.sealed) return reply(200, { ok: true, job: j.id, already: true });
    const why = String(body.reason || "").replace(/\s+/g, " ").trim().slice(0, 240) || "the file could not be sent";
    const { error } = await db.from("tally_jobs").update({ status: "failed", message: ("Not sent to FinCom's cloud: " + why).slice(0, 300), updated_at: new Date().toISOString() })
      .eq("id", j.id).eq("sealed", false);
    if (error) throw dbFail("upload_fail", error, "The upload's state could not be kept just now.");
    const { error: rmErr } = await db.storage.from(UPLOAD_BUCKET).remove([up.path]);
    if (rmErr) console.log("tally-ingest upload_fail: the file not removed", j.id, String(rmErr.message || "").slice(0, 160));
    console.log("tally-ingest upload_fail", j.id, why.slice(0, 160));
    return reply(200, { ok: true, job: j.id, failed: true });
  }
  // upload_done: the file is in Storage; the job sealed and its first piece queued (once: a second call changes nothing)
  if (body.kind === "upload_done") {
    const { data: j } = await db.from("tally_jobs").select("id, firm_id, client_id, book_id, kind, sealed, total, upload").eq("id", String(body.job || "")).maybeSingle();
    const up = (j as any)?.upload;
    if (!j || j.firm_id !== firm || j.client_id !== client || j.kind !== "upload" || !up || typeof up.path !== "string") return reply(404, { ok: false, error: "No such upload for this client." });
    if (body.path !== undefined && String(body.path) !== up.path) return reply(409, { ok: false, error: "That is not this upload's file." });
    if (j.sealed) return reply(200, { ok: true, job: j.id, already: true });
    const head = await storageRange(up.path, 0, 0);
    if (!head || !head.size) return reply(404, { ok: false, error: "The Day Book is not in FinCom's storage yet: finish the upload first." });
    if (Number(up.size) && head.size !== Number(up.size)) {
      // 2.4.4 (review 244 R3-M1): that file is not read; it is not kept either (it may hold employees' bank details)
      const { error: rmErr } = await db.storage.from(UPLOAD_BUCKET).remove([up.path]);
      if (rmErr) console.error("tally-ingest upload file not removed", j.id, rmErr.message);
      return reply(409, { ok: false, error: "The stored file is " + head.size + " bytes, not the " + up.size + " the upload began with: upload it again." });
    }
    // review M2: one conditional update (where not sealed, returning): only the call that sealed it queues the split. Review
    // M3: the job's cursor starts at the first piece ('main:0'). Review L3: the job's own book, never the company linked now
    const { data: won, error: se } = await db.from("tally_jobs").update({ sealed: true, status: "running", updated_at: new Date().toISOString(), upload: { ...up, at: "main:0" } })
      .eq("id", j.id).eq("sealed", false).select("id");
    if (se) throw dbFail("upload_done", se, "The upload could not be started just now; try again.");
    if (!Array.isArray(won) || !won.length) return reply(200, { ok: true, job: j.id, already: true });
    const jb = String((j as any).book_id || book);
    if (jb !== book) console.log("tally-ingest upload_done: the company is linked to another book now; the job's book kept", j.id, jb, book);
    const { error } = await db.rpc("tally_work_send", { p_msg: { job: j.id, firm, book: jb, upload: { path: up.path, size: head.size, from: 0, range: { from: up.from, to: up.to } } } });
    if (error) {
      await db.from("tally_jobs").update({ sealed: false, status: "queued" }).eq("id", j.id);
      throw dbFail("upload_done", error, "The upload could not be queued just now; try again.");
    }
    console.log("tally-ingest upload_done: the split queued", j.id, up.path, head.size, "bytes", up.from + "-" + up.to);
    await bookStartFromUpload(jb, String(up.from || ""));
    later(work(110000));
    return reply(200, { ok: true, job: j.id, queued: true, size: head.size, days: j.total });
  }
  if (body.kind === "reparse_queue") {
    if (!(await isOwner())) return reply(403, { ok: false, error: "Only the firm's owner can read the kept day books again." });
    const months = await keptMonths(firm, book);
    const { data, error } = await db.from("tally_jobs").insert({ firm_id: firm, client_id: client, book_id: book, kind: "reparse", total: months.length, sealed: true, created_by: user, status: months.length ? "queued" : "done" }).select("id").single();
    if (error) throw new Error(error.message);
    for (const month of months) { const { error: e2 } = await db.rpc("tally_work_send", { p_msg: { job: data.id, firm, book, month } }); if (e2) throw new Error(e2.message); }
    later(work(110000));
    return reply(200, { ok: true, job: data.id, months: months.length });
  }
  return null;
}

// a person signed in to FinCom giving the books from files exported from Tally (the day book part by part, the trial
// balance): the same cloud copy a connected computer sends, so everyone in the firm works on the same books
// FinCom Bridge 2.1.3 reads Tally only after an event. A client opened in FinCom wakes the computer that keeps its Tally
// company, on that computer's own Realtime channel (Realtime's broadcast API: no table, function or SQL is needed); the
// time is also kept in tally_devices.info (opened, activityAt) for the heartbeat's answer, the fallback when the channel
// is down. "active": FinCom in use (a page says so every few minutes at most), so the nightly catch-up waits.
// The owner's rule of 05-Oct-2026 (#14, as migration 54's tally_want_update): "open" and "ledgers" wake the company's own
// computer (tally_companies.device_id), every computer key of the firm (not removed) one of whose bridges has the
// company open, and the caller's own keys (created_by): each user's bridge on a shared server is its own key
const coName = (v: unknown) => String(v ?? "").trim().replace(/\s+/g, " ").toLowerCase();
function openOn(d: any) {
  const bs = d?.info?.bridges && typeof d.info.bridges === "object" ? d.info.bridges : {}, out = new Set<string>();
  for (const b of Object.values(bs) as any[]) for (const o of Array.isArray(b?.open) ? b.open : []) out.add(coName(o));
  return out;
}
let nowForMissing = 0;   // bridge 2.5.31: a cloud without migration 232 (tally_now_for_add): asked again after 10 minutes
async function wakeFor(firm: string, body: any, userId = "") {
  if (body.what === "stock") return await stockWake(firm, body, userId);   // 2.5.2 (migration 134)
  const what = body.what === "open" ? "open" : body.what === "active" ? "active" : body.what === "ledgers" ? "ledgers" : body.what === "now" ? "now" : "";
  if (!what) return reply(400, { ok: false, error: "Say what: open, active, ledgers or now." });
  const at = new Date().toISOString();
  let links: { company: string; device_id: string }[] = [];
  if (what === "open" || what === "ledgers" || what === "now") {
    const { data } = await db.from("tally_companies").select("company, device_id").eq("firm_id", firm).eq("client_id", String(body.client || ""));
    links = ((data || []) as any[]).filter((r: any) => r.device_id || r.company);
    if (!links.length) return reply(200, { ok: true, woken: 0, ...(what === "ledgers" || what === "now" ? { asked: 0, notLinked: true } : {}), ...(what === "now" ? { devices: 0 } : {}) });
  }
  const { data: all } = await db.from("tally_devices").select("*").eq("firm_id", firm);
  // the companies of this client a key is woken for: its own (the company's computer), those open there, all for the caller's own key
  const cosOf = (d: any) => { const o = openOn(d), mine = !!userId && d.created_by === userId;
    return [...new Set(links.filter((r) => r.device_id === d.id || mine || o.has(coName(r.company))).map((r) => r.company))]; };
  const devs = what === "active" ? (all || []) : (all || []).filter((d: any) => cosOf(d).length > 0);
  let woken = 0;
  // FinCom Bridge 2.5.31 (the owner's "Ok" of 16-Dec-2026): Update now for this client's company. The computers
  // tally_want_update (migration 54) wakes, by the same rule (cosOf), are asked in one write each: want_update_at (as the
  // database function sets it; the beat tells the bridge once) and info.nowFor, the companies pressed (updatenow.js). An
  // older FinCom's press still to be told is kept as every company (NOW_ALL), never narrowed to this one
  if (what === "now") {
    // the independent review of 2.5.31: only nowFor (and nowPress, a person's press) are merged into the computer's record,
    // in one UPDATE with the row locked (migration 232, tally_now_for_add): a heartbeat written meanwhile is never
    // overwritten, and two presses keep both companies. A cloud without 232: want_update_at alone, as tally_want_update
    // sets it (the bridge then reads every company open, as before 2.5.31)
    let asked = 0;
    const told = new Set<string>();
    for (const d of (devs || []).filter((x: any) => !x.revoked)) {
      const cos = cosOf(d);
      let ok = false, answered = false;
      if (Date.now() - nowForMissing >= 600000) {
        const { data, error } = await db.rpc("tally_now_for_add", { p_firm: firm, p_device: d.id, p_companies: cos, p_at: at, p_press: body.press === true });
        if (error) { if (missingFn(String(error.message || ""))) nowForMissing = Date.now(); else console.log("tally-ingest wake now:", String(error.message || "").slice(0, 160)); }
        else { answered = true; ok = !!(data && (data as any).ok === true); }   // ok false (no such computer): not asked, not counted
      }
      if (!ok && !answered) { const { error: ue } = await db.from("tally_devices").update({ want_update_at: at }).eq("id", d.id); ok = !ue; }
      if (ok) { asked++; cos.forEach((c) => told.add(c)); }
    }
    return reply(200, { ok: true, asked, devices: asked, companies: [...told].sort() });
  }
  // 2.1.4: a bill's ledger chooser opened with a list older than the last posting: the computer reads the ledger list
  // ("ledgers", {company, at}); the time kept in info.ledgers for the heartbeat's answer. At most one a minute per
  // company here; the bridge itself reads at most once every few minutes
  if (what === "ledgers") {
    // round 64: asked, the computers told to read the list (in their record, which their next beat reads, and woken now
    // where they listen): Connect Tally's step 5 stops at once, with the reason, when none was
    let debounced = 0, asked = 0;
    for (const d of (devs || []).filter((x: any) => !x.revoked)) {
      const prev = (d.info && typeof d.info === "object") ? d.info : {};
      const led: Record<string, string> = {};
      for (const [k, v] of Object.entries((prev.ledgers && typeof prev.ledgers === "object") ? prev.ledgers : {})) if (Date.parse(String(v)) > Date.now() - 3600000) led[k] = String(v);
      const mineCos = cosOf(d), cos = mineCos.filter((c) => !(led[c] && Date.parse(led[c]) > Date.now() - 60000));
      debounced += mineCos.length - cos.length;
      if (!cos.length) continue;
      cos.forEach((c) => { led[c] = at; });
      const { error: ue } = await db.from("tally_devices").update({ info: { ...prev, ledgers: led, activityAt: at } }).eq("id", d.id);
      if (!ue) asked++;
      if (d.wake_token) for (const c of cos) if (await broadcast("tb-" + d.wake_token, "ledgers", { company: c, at })) woken++;
    }
    return reply(200, { ok: true, woken, debounced, asked });
  }
  for (const d of (devs || []).filter((x: any) => !x.revoked)) {
    const prev = (d.info && typeof d.info === "object") ? d.info : {};
    const opened: Record<string, string> = {};
    for (const [k, v] of Object.entries((prev.opened && typeof prev.opened === "object") ? prev.opened : {})) if (Date.parse(String(v)) > Date.now() - 3600000) opened[k] = String(v);
    const cos = what === "open" ? cosOf(d) : [];
    cos.forEach((c) => { opened[c] = at; });
    await db.from("tally_devices").update({ info: { ...prev, opened, activityAt: at } }).eq("id", d.id);
    if (d.wake_token) for (const c of cos) if (await broadcast("tb-" + d.wake_token, "open", { company: c, at })) woken++;
  }
  return reply(200, { ok: true, woken });
}
// FinCom Bridge 2.5.2 (migration 134; the owner's decision of 30-Oct-2026, "1"): the stock from Tally ONLY when a person
// clicks "Bring stock from Tally" (again: "Ask Tally again") on the Financial statements' stock panel. The click is kept per
// book and period (tally_stock_ask: at most one request per period; a kept answer is given back without asking Tally; a click
// on its way, 60 s, is not doubled), then ONE computer is woken: one whose bridge says the company is open, the company's
// own (tally_companies.device_id) first among them: "stock" {company, from,
// to, at, again} on its channel, info.stock for its beat's answer (10 minutes; the bridge keeps the clicks it took on
// disk, so it never takes one twice). Its bridge asks Tally once (2 s at most) and answers {kind:"stock"} (stockAnswer).
// No computer at all: said at once, nothing recorded
// a real day (20260230 is not one: the day must come back the same from the calendar)
const stockD8 = (v: unknown) => { const x = String(v ?? ""); if (!isDay(x)) return ""; const t = new Date(Date.UTC(+x.slice(0, 4), +x.slice(4, 6) - 1, +x.slice(6, 8)));
  return t.toISOString().slice(0, 10) === iso(x) ? x : ""; };
function stockRead(r: any) {
  if (!r || typeof r !== "object") return null;
  const n = (v: unknown) => v === null || v === undefined || v === "" ? null : Number(v);
  return { status: String(r.status || ""), words: String(r.words || ""), opening: n(r.opening), closing: n(r.closing), readAt: r.read_at || null, askedAt: r.asked_at || null,
    from: String(r.period_from || "").replace(/-/g, ""), to: String(r.period_to || "").replace(/-/g, "") };
}
let stockMissing = 0;
async function stockWake(firm: string, body: any, userId = "") {
  const from = stockD8(body.from), to = stockD8(body.to), again = body.again === true;
  if (!from || !to || from > to) return reply(400, { ok: false, error: "Say the period: from and to (yyyymmdd)." });
  const { data: linked } = await db.from("tally_companies").select("company, device_id").eq("firm_id", firm).eq("client_id", String(body.client || ""));
  const links = ((linked || []) as any[]).filter((r: any) => r.company);
  if (!links.length) return reply(200, { ok: true, asked: false, notLinked: true, error: "This client is not linked to a Tally company yet." });
  let company = "", book: string | null = null;
  for (const l of links) { const b = await bookFor(firm, String(l.company)); if (b) { company = String(l.company); book = b; break; } }
  if (!book) return reply(200, { ok: true, asked: false, noBook: true, error: "FinCom has no books from Tally for this client yet." });
  if (Date.now() - stockMissing < 600000) return reply(200, { ok: false, notSetUp: true, error: "Bringing the stock from Tally is not set up in FinCom's cloud yet." });
  const { data: all } = await db.from("tally_devices").select("*").eq("firm_id", firm);
  const live = ((all || []) as any[]).filter((x: any) => !x.revoked), own = links.find((l: any) => String(l.company) === company)?.device_id || null;
  const isOpen = (d: any) => openOn(d).has(coName(company));
  // only a computer whose bridge says the company is open (a bridge without it open does not answer a click)
  const one = live.find((d: any) => d.id === own && isOpen(d)) || live.find(isOpen) || null;
  if (!one) {
    // no computer to ask: a kept answer is still given back (nothing is asked of Tally), else said at once
    const { data: kept } = await db.from("tally_stock_reads").select("*").eq("book_id", book).eq("period_from", iso(from)).eq("period_to", iso(to)).maybeSingle();
    if (kept && (kept as any).status === "ok" && !again) return reply(200, { ok: true, asked: false, cached: true, book, read: stockRead(kept) });
    return reply(200, { ok: true, asked: false, noComputer: true, error: "No computer has this company open in Tally just now: open it in Tally on the computer with FinCom Bridge, then click again." });
  }
  const { data: a, error } = await db.rpc("tally_stock_ask", { p_firm: firm, p_book: book, p_from: iso(from), p_to: iso(to), p_again: again, p_user: userId || null });
  if (error) {
    if (missingFn(String(error.message || ""))) { stockMissing = Date.now(); return reply(200, { ok: false, notSetUp: true, error: "Bringing the stock from Tally is not set up in FinCom's cloud yet." }); }
    throw new Error(error.message);
  }
  if (!a || a.ok !== true) return reply(400, { ok: false, error: String(a?.error || "The period could not be asked.") });
  if (a.ask !== true) return reply(200, { ok: true, asked: false, cached: a.cached === true, pending: a.pending === true, book, read: stockRead(a.row) });
  const at = String(a.at), ask = { from, to, at, again };
  let woken = 0, told = 0;
  for (const d of [one]) {
    const prev = (d.info && typeof d.info === "object") ? d.info : {};
    const st: Record<string, unknown> = {};
    for (const [k, v] of Object.entries((prev.stock && typeof prev.stock === "object") ? prev.stock : {})) if (Date.parse(String((v as any)?.at)) > Date.now() - 3600000) st[k] = v;
    st[company] = ask;
    const { error: ue } = await db.from("tally_devices").update({ info: { ...prev, stock: st, activityAt: new Date().toISOString() } }).eq("id", d.id);
    if (!ue) told++;
    if (d.wake_token && await broadcast("tb-" + d.wake_token, "stock", { company, ...ask })) woken++;
  }
  return reply(200, { ok: true, asked: true, at, book, woken, told, read: stockRead(a.row) });
}
// FinCom Bridge 2.5.36 (migration 254): the stock positions' switch, per computer (tally_stock_positions_on, set by
// service_role only; no row: off, the default). The heartbeat answers stockPos: true only while the row is there; a cloud
// without the table answers nothing (off), and does not ask again for 10 minutes
let stockPosMissing = 0;
async function stockPosOnFor(device: string) {
  if (Date.now() - stockPosMissing < 600000) return false;
  const { data, error } = await db.from("tally_stock_positions_on").select("device_id").eq("device_id", device).maybeSingle();
  if (error) { stockPosMissing = Date.now(); return false; }
  return !!data;
}
// FinCom Bridge 2.5.39 (migration 259): the companies this computer has open whose books hold entries Tally set aside with
// an exceptions reply and have no list of Tally's parked entries today (nor a "can't list" within 7 days): the heartbeat
// names them (parkedAsk); the bridge reads Tally's list at most once a company a day. Asked of the database at most every
// 30 minutes a computer; a cloud without 259 answers nothing, and does not ask again for 10 minutes. Never fails the beat
let parkedMissing = 0;
const parkedMemo = new Map<string, { t: number; names: string[] }>();
async function parkedAskFor(firm: string, dev: any, body: any): Promise<string[]> {
  try {
    if (Date.now() - parkedMissing < 600000) return [];
    const k = firm + "|" + String(dev?.id || ""), m = parkedMemo.get(k);
    if (m && Date.now() - m.t < 1800000) return m.names;
    const byBook = new Map<string, string>();
    for (const c of (Array.isArray(body?.companies) ? body.companies : []).slice(0, 50) as any[]) {
      const name = typeof c?.name === "string" ? c.name.trim().slice(0, 200) : "";
      if (!name || c?.open !== true) continue;
      let book: string | null = null;
      try { book = await bookForBeat(firm, name); } catch { book = null; }
      if (book && !byBook.has(book)) byBook.set(book, name);
    }
    let names: string[] = [];
    if (byBook.size) {
      const { data, error } = await db.rpc("tally_parked_wanted", { p_firm: firm, p_books: [...byBook.keys()] });
      if (error) {
        if (missingFn(String(error.message || ""))) { parkedMissing = Date.now(); return []; }
        throw new Error(error.message);
      }
      names = (Array.isArray(data) ? data : []).map((b: unknown) => byBook.get(String(b)) || "").filter(Boolean);
    }
    if (parkedMemo.size > 5000) parkedMemo.clear();
    parkedMemo.set(k, { t: Date.now(), names });
    return names;
  } catch (e) {
    fail("parked_ask", e); console.log("tally-ingest beat: parked entries' ask not worked out:", String((e as Error)?.message || e).slice(0, 200));
    return [];
  }
}
// the bridge's answer to a click (kind "stock"): checked, then kept against that click (tally_stock_answer)
async function stockAnswer(firm: string, book: string, body: any) {
  const from = stockD8(body.from), to = stockD8(body.to), at = typeof body.at === "string" ? body.at.slice(0, 40) : "";
  const status = String(body.status || ""), STATUSES = ["ok", "slow", "busy", "notopen", "none", "failed"];
  if (!from || !to || !at || !STATUSES.includes(status)) return reply(400, { ok: false, error: "Not a stock answer FinCom takes." });
  const fig = (v: unknown) => typeof v === "number" && isFinite(v) && Math.abs(v) < 1e15 ? Math.round(v * 100) / 100 : null;
  const opening = fig(body.opening), closing = fig(body.closing), readAt = typeof body.readAt === "string" && !isNaN(Date.parse(body.readAt)) ? new Date(body.readAt).toISOString() : null;
  if (status === "ok" && (opening === null || closing === null || !readAt)) return reply(400, { ok: false, error: "A stock answer without its figures." });
  const int = (v: unknown) => Math.max(0, Math.min(600000, Math.floor(Number(v) || 0)));
  const { data, error } = await db.rpc("tally_stock_answer", { p_firm: firm, p_book: book, p_from: iso(from), p_to: iso(to), p_at: at, p_status: status,
    p_opening: status === "ok" ? opening : null, p_closing: status === "ok" ? closing : null, p_read_at: status === "ok" ? readAt : null, p_ms: int(body.ms), p_hold: int(body.holdMs),
    p_words: typeof body.words === "string" ? body.words.slice(0, 300) : "" });
  if (error) {
    if (missingFn(String(error.message || ""))) return reply(409, { ok: false, notSetUp: true, error: "Bringing the stock from Tally is not set up in FinCom's cloud yet." });
    throw new Error(error.message);
  }
  if (!data || data.ok !== true) return reply(409, { ok: false, unknown: data?.unknown === true, error: String(data?.error || "not taken") });
  return reply(200, { ok: true });
}
async function broadcast(topic: string, event: string, payload: Record<string, unknown>) {
  try {
    const r = await fetch(URL.replace(/\/+$/, "") + "/realtime/v1/api/broadcast", { method: "POST", headers: { apikey: SERVICE, Authorization: "Bearer " + SERVICE, "Content-Type": "application/json" },
      body: JSON.stringify({ messages: [{ topic, event, payload, private: false }] }) });
    return r.ok;
  } catch (_) { return false; }
}

// fast-firstopen (the owner, 25-Oct-2026: "start faster first open"): {kind:"month_days", book, month:"YYYYMM"} from a
// member of the book's firm -> the month's day files as kept in the bucket, in one answer (monthpack.js: a list of
// {day, at, n} and each day's gzip bytes). A client opened for the first time on a computer fetched every day file
// itself (Leads Insurance: 560 requests of the storage API, each checked against its policies; 2.5 minutes on the
// owner's line, staging 24-Oct); now one request a month, the files read here eight at a time. Each day's at is
// tally_days.at, so the browser takes a day only when it is the version tally_days_list gave it (else fetches that day)
async function monthDays(firm: string, body: any) {
  const book = String(body?.book || ""), ym = String(body?.month || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(book) || !/^\d{4}(0[1-9]|1[0-2])$/.test(ym)) return reply(400, { ok: false, error: "Bad request" });
  const { data: bk, error: be } = await db.from("tally_books").select("book_id").eq("book_id", book).eq("firm_id", firm).maybeSingle();
  if (be) throw new Error(be.message);
  if (!bk) return reply(404, { ok: false, error: "No such book in this firm." });
  const { data: rows, error } = await db.from("tally_days").select("day, at").eq("book_id", book).eq("firm_id", firm)
    .gte("day", ym.slice(0, 4) + "-" + ym.slice(4, 6) + "-01").lte("day", monthEnd(ym)).order("day");
  if (error) throw new Error(error.message);
  const list = (rows || []) as { day: string; at: string }[], out: { day: string; at: string; gz: Uint8Array | null }[] = new Array(list.length);
  let next = 0;
  const one = async () => {
    while (next < list.length) {
      const i = next++, d = String(list[i].day).replace(/-/g, "");
      const { data: blob } = await db.storage.from("tally-days").download(`${firm}/${book}/${ym}/${d}.xml.gz`);
      out[i] = { day: d, at: list[i].at, gz: blob ? new Uint8Array(await blob.arrayBuffer()) : null };
    }
  };
  await Promise.all(Array.from({ length: Math.min(8, list.length) }, one));
  return new Response(packMonth(out), { status: 200, headers: { ...cors, "Content-Type": "application/octet-stream", "Cache-Control": "no-store" } });
}

// next-tally-linknow (28-Oct-2026; the owner: "FinCom should not deny. If I click, it should link it."). On staging the
// owner's Link on "Salesify Marketing LLP 2026-27" (Get companies, the bridge on NWS144) was refused five times by
// tally_company_link ("no computer has reported … yet", 13:11:03-13:12:05 UTC): tally_companies was written only by the
// bridge's "companies" message, every 5 minutes (bridge-go cloud.go CloudLinksSec), the row came at 13:16:08.
// registerOpenFromBeat: the companies a beat says open that the firm's list lacks get their row (device, last seen) at
// once; nothing is linked here (the "companies" message still links by itself when certain). Only when the beat's open
// list changed, or every 5 minutes per device; never fails the beat
const beatRegAt = new Map<string, number>();
async function registerOpenFromBeat(firm: string, dev: any, beat: any, prevInfo: any) {
  try {
    const was = JSON.stringify((prevInfo && prevInfo.beat && Array.isArray(prevInfo.beat.open)) ? prevInfo.beat.open : []), now = JSON.stringify(beat.open || []);
    if (!(beat.open || []).length && !(beat.companies || []).some((c: any) => c && c.open)) return;
    if (was === now && Date.now() - (beatRegAt.get(dev.id) || 0) < 300000) return;
    beatRegAt.set(dev.id, Date.now());
    if (beatRegAt.size > 5000) beatRegAt.clear();
    const { data: have, error } = await db.from("tally_companies").select("company").eq("firm_id", firm);
    if (error) return;
    const fresh = beatNewOpen(beat, new Set(((have || []) as any[]).map((r) => String(r.company))));
    if (!fresh.length) return;
    const at = new Date().toISOString();
    const { error: ie } = await db.from("tally_companies").upsert(fresh.map((company) => ({ firm_id: firm, company, device_id: dev.id, last_seen: at })), { onConflict: "firm_id,company", ignoreDuplicates: true });
    if (ie) console.error("tally-ingest beat: companies not registered", dev.id, String(ie.message || "").slice(0, 200));
    else console.log("tally-ingest beat: companies registered", dev.id, JSON.stringify(fresh));
  } catch (e) { console.error("tally-ingest beat: registerOpenFromBeat", (e as Error).message); }
}
// {kind:"link_now", company, client, bridge} from the firm's owner or staff (the gate above): the company as this browser's
// own FinCom Bridge returned it (Get companies). Registered for the device of the CALLER'S firm that runs that bridge
// (info.bridges has its id), else one whose beat has the company open; none: refused in plain words (connect this
// computer first). Then linked as the person (tally_company_link with their sign-in: every guard of the link record
// stays: the GSTIN of another PAN, the same company linked to another client, two data locations)
async function linkNow(firm: string, body: any, asUser: any, userId: string) {
  const company = cleanCompany(body.company), client = String(body.client || "");
  if (!company) return reply(400, { ok: false, error: "Say which Tally company." });
  if (!client) return reply(400, { ok: false, error: "Say which client." });
  const { data: cl } = await db.from("clients").select("id, deleted").eq("firm_id", firm).eq("id", client).maybeSingle();
  if (!cl || cl.deleted) return reply(404, { ok: false, error: "No such client in this firm." });
  const { data: devs, error: de } = await db.from("tally_devices").select("id, firm_id, revoked, info").eq("firm_id", firm);
  if (de) throw new Error(de.message);
  const { data: row } = await db.from("tally_companies").select("company, device_id").eq("firm_id", firm).eq("company", company).maybeSingle();
  let device = row ? String(row.device_id || "") : "";
  if (!row) {
    const d = linkDevice(((devs || []) as any[]).filter((x) => x.firm_id === firm), String(body.bridge || ""), company);
    if (!d) return reply(409, { ok: false, noDevice: true, error: "FinCom Bridge on this computer is not connected to your firm yet, so FinCom cannot take " + company + " from it. Press Connect this computer, then Link again." });
    device = String(d.id);
    const { error: ie } = await db.from("tally_companies").upsert({ firm_id: firm, company, device_id: device, last_seen: new Date().toISOString() }, { onConflict: "firm_id,company", ignoreDuplicates: true });
    if (ie) throw new Error(ie.message);
    console.log("tally-ingest link_now: registered", firm, device, company, userId);
  }
  const { error: le } = await asUser.rpc("tally_company_link", { p_company: company, p_client: client });
  if (le) return reply(409, { ok: false, error: String(le.message || "Could not link it.") });
  await fillLinkPlace(firm, company, ((devs || []) as any[]).find((x) => String(x.id) === device), String(body.bridge || ""));
  return reply(200, { ok: true, linked: true, company, client, device, registered: !row });
}

// next-tally-connectfix (finding 6; staging: only 3 of 7 links had them): the link's Windows user and Tally port, from
// the device's beat when known (linkPlace, linknow.js), written only where the link has none yet; never fails the link
async function fillLinkPlace(firm: string, company: string, dev: any, bridge: string) {
  try {
    const at = linkPlace(dev, bridge, company);
    if (!at.user && !at.port) return;
    const { data: bk } = await db.from("tally_companies").select("book_id").eq("firm_id", firm).eq("company", company).maybeSingle();
    if (!bk || !bk.book_id) return;
    const { data: ln } = await db.from("tally_links").select("windows_user, tally_port").eq("firm_id", firm).eq("book_id", bk.book_id).maybeSingle();
    if (!ln) return;
    const set: Record<string, unknown> = {};
    if (!ln.windows_user && at.user) set.windows_user = at.user;
    if (!ln.tally_port && at.port) set.tally_port = at.port;
    if (!Object.keys(set).length) return;
    const { error } = await db.from("tally_links").update(set).eq("firm_id", firm).eq("book_id", bk.book_id).is(set.windows_user ? "windows_user" : "tally_port", null);
    if (error) console.error("tally-ingest link_now: place not kept", String(error.message || "").slice(0, 200));
  } catch (e) { console.error("tally-ingest link_now: place", (e as Error).message); }
}

async function handoverOwnerOk(firm: string, body: any, uid: string, role: string) {
  if (role !== "owner") return reply(403, { ok: false, error: "Only the firm's owner can let another computer finish this posting." });
  const id = String(body?.id || "").slice(0, 64);
  const { data: j, error } = await db.from("tally_post_jobs").select(HANDOVER_COLS).eq("id", id).eq("firm_id", firm).maybeSingle();
  if (error) return reply(500, { ok: false, error: "The posting could not be read; try again." });
  if (!j || j.status !== "waiting" || j.stop_reason) return reply(409, { ok: false, error: "This posting is no longer waiting; nothing was changed." });
  const t = timingOf(j), need = ownerNeedOf(t);
  if (!need || !need.why.length || !needLive(need, j.taken_at)) return reply(409, { ok: false, error: "FinCom is not asking about this posting now; nothing was changed." });
  // (re-review 1) the ask the page showed (its time) must be the one asked now: an earlier ask (another stall, or asked
  // again since) is never answered by this click
  if (String(body?.at || "") !== need.at) return reply(409, { ok: false, error: "FinCom asks about this posting afresh; look at it again on the Post page. Nothing was changed." });
  const at = new Date().toISOString();
  const words = ("The owner let another computer of the firm finish this posting. It goes once that computer has checked in Tally that it holds the same books; each entry is looked for in Tally first.").slice(0, 500);
  let q = db.from("tally_post_jobs").update({ timing: { ...t, handoverOk: { by: uid, at, bridge: need.bridge, why: need.why, needAt: need.at } }, message: words })
    .eq("id", j.id).eq("firm_id", firm).eq("status", "waiting").is("stop_reason", null).eq("device_id", j.device_id).eq("taken_by", j.taken_by);
  if (typeof j.row_version === "number") q = q.eq("row_version", j.row_version);
  const { data: done, error: ue } = await q.select("id");
  if (ue || !Array.isArray(done) || !done.length) return reply(409, { ok: false, error: "The posting changed meanwhile; nothing was changed. Try again." });
  console.log("tally-ingest: the owner let another computer finish a posting", j.id, need.why.join(","));
  // (re-review 2) the owner's word for a place not known the same: kept with that place of the company's book
  // (tally_link_places.handover_ok_at/by, migration 241), so later moves into the same place go by themselves. A cloud
  // without 241: not kept (the owner is asked again next time), the click still counts for this posting
  const nloc = t.handoverNeed && typeof t.handoverNeed === "object" ? String((t.handoverNeed as any).loc || "") : "";
  if (nloc && need.why.includes("place")) {
    const book = await handoverBook(firm, j.company);
    if (book) {
      const { error: pe } = await db.from("tally_link_places").update({ handover_ok_at: at, handover_ok_by: uid }).eq("firm_id", firm).eq("book_id", book).eq("data_loc", nloc).neq("state", "not_used").select("data_loc");
      if (pe) console.log("tally-ingest: the owner's word for the place not kept (migration 241?)", j.id, String(pe.message || "").slice(0, 160));
    }
  }
  return reply(200, { ok: true, at });
}
async function userUpload(req: Request, auth: string) {
  const asUser = createClient(URL, ANON, { global: { headers: { Authorization: auth } }, auth: { persistSession: false } });
  const { data: who } = await asUser.auth.getUser();
  const user = who?.user;
  if (!user) return reply(401, { ok: false, error: "Sign in to FinCom again." });
  const { data: mfaOk } = await asUser.rpc("mfa_ok");
  if (mfaOk !== true) return reply(403, { ok: false, error: "Finish the two-step sign-in first." });
  const { data: m } = await db.from("members").select("firm_id, active, role").eq("user_id", user.id).maybeSingle();
  if (!m || !m.active) return reply(403, { ok: false, error: "This account is not part of a firm." });
  const firm = m.firm_id as string;
  let body: any;
  try { body = JSON.parse(await readBody(req)); } catch (e) { return (e as Error).message === "too large" ? reply(413, { ok: false, error: "Too much in one go; send fewer days at a time." }) : reply(400, { ok: false, error: "Bad request" }); }
  // security fix batch 1 (27-Oct-2026, verify-browser-known.md item 5): only what reads (month_days, wake) is open to a
  // member who may only look; every kind below writes the firm's books (links a company, makes or feeds a job, overwrites
  // day files, ledgers, install logs) and is the owner's or staff's alone, as the database's can_write()
  if (body?.kind !== "month_days" && body?.kind !== "wake" && m.role !== "owner" && m.role !== "staff")
    return reply(403, { ok: false, error: "Only the firm's owner or staff can upload books or link Tally." });
  // sub-users (PLAN §2): only a client given to this person, named by the request or through its book (everything below
  // reads and writes with the service role). The bridge's own calls (a device key) never come here
  {
    const { client: cid, clash } = await uploadClient(body, async (book) => {
      const { data, error } = await db.from("tally_books").select("client_id").eq("book_id", book).eq("firm_id", firm).maybeSingle();
      if (error) throw new Error(error.message);
      return data && data.client_id ? String(data.client_id) : null;
    }, async (job) => {
      const { data, error } = await db.from("tally_jobs").select("client_id").eq("id", job).eq("firm_id", firm).maybeSingle();
      if (error) throw new Error(error.message);
      return data && data.client_id ? String(data.client_id) : null;
    });
    if (clash) return reply(400, { ok: false, error: "That Tally company or upload is not this client's." });
    const cg = await clientGate(viaClient(db), user.id, cid);
    if (cg) return reply(cg.status, { ok: false, reason: cg.reason, error: cg.error });
  }
  // an install log dropped on FinCom's Tally page (the bridge could not send it: not connected yet), for FinCom support
  if (body.kind === "install_log") {
    const text = typeof body.text === "string" ? body.text : "";
    if (!text.trim() || text.length > 2 * 1024 * 1024) return reply(413, { ok: false, error: "The install log is empty or larger than 2 MB." });
    const today = new Date().toISOString().slice(0, 10);
    const { data: had } = await db.storage.from("tally-support").list(`${firm}/web`, { limit: 100, search: today });
    if ((had || []).length >= 10) return reply(429, { ok: false, error: "Ten install logs were sent today already; FinCom support has them." });
    const path = `${firm}/web/${new Date().toISOString().replace(/[:.]/g, "-")}-install.log`;
    const up = await db.storage.from("tally-support").upload(path, new TextEncoder().encode(text), { contentType: "text/plain" });
    if (up.error) return reply(500, { ok: false, error: "The install log could not be kept: " + up.error.message });
    console.log("tally-ingest install log from the web", path, user.id, String(body.name || "").slice(0, 100));
    return reply(200, { ok: true, path });
  }
  if (body.kind === "wake") return await wakeFor(firm, body, user.id);
  // fast-firstopen (25-Oct-2026): a month of a book's day files in one answer (read only; before anything below, which
  // may link a company)
  if (body.kind === "month_days") return await monthDays(firm, body);
  // console phase 1b (migration 118): a paused firm uploads nothing, nor does a company FinCom switched off (the service
  // role skips can_write(), so it is asked here); reading (month_days, wake) and the install log for support stay open
  const gate = await firmGate(viaClient(db), firm, body.client ? String(body.client) : null);
  if (gate) return reply(gate.status, { ok: false, reason: gate.reason, error: gate.error });
  // next-tally-linknow: Link / Add as client on a company this browser's own FinCom Bridge returned (Get companies), linked
  // at once, also before the bridge's own report reached FinCom
  if (body.kind === "link_now") return await linkNow(firm, body, asUser, user.id);
  if (Object.hasOwn(CONNECT_FN, String(body.kind))) return await connectCall(asUser, body);
  // review of 8880c3ee6 (B1/B2): the owner's one word on the Post page for a posting FinCom asked about (timing.handoverNeed:
  // the computer that started it not heard from, or the other computer's Tally not proven to be the same place): kept on the
  // posting with who and when (timing.handoverOk), for that bridge and what was asked; only then is it handed over (the books
  // are still proven in Tally first)
  if (body.kind === "handover_ok") return await handoverOwnerOk(firm, body, user.id, m.role);
  const clientId = String(body.client || "");
  const { data: cl } = await db.from("clients").select("id, name, tally_name, gstin, deleted").eq("firm_id", firm).eq("id", clientId).maybeSingle();
  if (!cl || cl.deleted) return reply(404, { ok: false, error: "No such client in this firm." });
  // the client's Tally company in the cloud: the one linked to it, or one made for it now, named as in Tally
  const { data: tcs } = await db.from("tally_companies").select("company, last_seen").eq("firm_id", firm).eq("client_id", clientId);
  let company = ((tcs || []).sort((a: any, b: any) => String(b.last_seen || "").localeCompare(String(a.last_seen || "")))[0] || {} as any).company as string | undefined;
  if (!company && (body.kind === "reparse" || body.kind === "reparse_queue" || body.kind === "stage_days")) return reply(404, { ok: false, error: "This client has no Tally company in the cloud yet." });
  if (!company) {
    company = String(body.company || cl.tally_name || cl.name || "").trim().slice(0, 200);
    if (!company) return reply(400, { ok: false, error: "Give the client's company name as in Tally (Client setup)." });
    const { data: other } = await db.from("tally_companies").select("client_id").eq("firm_id", firm).eq("company", company).maybeSingle();
    if (other && other.client_id && other.client_id !== clientId) return reply(409, { ok: false, error: "The Tally company " + company + " is linked to another client." });
    const { error } = await db.from("tally_companies").upsert({ firm_id: firm, company, client_id: clientId, ...(cl.gstin ? { gstin: cl.gstin } : {}), linked_at: new Date().toISOString(), linked_by: user.id }, { onConflict: "firm_id,company" });
    if (error) throw new Error(error.message);
  }
  const book = await bookFor(firm, company);
  if (!book) return reply(409, { ok: false, error: "The Tally company " + company + " cannot take this client's books (its GSTIN is another PAN's)." });
  try {
    const q = await queueJob(firm, clientId, book, user.id, body, async () => {
      const { data: me } = await db.from("members").select("role").eq("user_id", user.id).eq("firm_id", firm).maybeSingle();
      return !!me && me.role === "owner";
    });
    if (q) return q;
    if (body.kind === "upload_days") return await ingestDays(firm, book, body.days, true);
    // migration-34: a person's list marks missing ledgers only when the app declares it complete with the count it parsed
    // (a Master.xml; the app's trial-balance upload never declares it)
    if (body.kind === "upload_ledgers") return await ingestLedgers(book, body, undefined, { source: "upload_ledgers", by: user.id },
      body.complete === true ? { complete: true, count: Number.isInteger(body.count) ? body.count : null } : undefined);
    if (body.kind === "reparse") {
      const { data: me } = await db.from("members").select("role").eq("user_id", user.id).eq("firm_id", firm).maybeSingle();
      if (!me || me.role !== "owner") return reply(403, { ok: false, error: "Only the firm's owner can read the kept day books again." });
      return await reparseMonth(firm, book, body.month);
    }
    return reply(400, { ok: false, error: "unknown kind" });
  } catch (e) {
    fail("upload", e, body?.kind, firm); console.error("tally-ingest upload", body?.kind, (e as Error).message);
    return reply(500, { ok: false, error: (e as Error).message });
  }
}

Deno.serve(sentry.wrap(async (req) => {
  const reqT0 = Date.now();   // (post_ok's budget is counted from here)
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { ok: false, error: "POST only" });
  // the database's timer: the queue's pieces (migration-13); its key is kept in the vault
  const workKey = (req.headers.get("x-fincom-work") || "").trim();
  if (workKey) {
    const { data: okKey, error: keyErr } = await db.rpc("tally_work_key_ok", { p_key: workKey });
    // the key could not be checked (the database did not answer): busy, the timer comes again in 30 s
    if (keyErr) { fail("work_key", keyErr); console.error("tally-ingest: the work key could not be checked:", String(keyErr.message || "").slice(0, 200)); return busyReply(); }
    if (okKey !== true) return reply(401, { ok: false, error: "not allowed" });
    try { return reply(200, { ok: true, done: await work(100000) }); } catch (e) { fail("work", e); console.error("tally-ingest work", (e as Error).message); return reply(500, { ok: false, error: (e as Error).message }); }
  }
  const key = (req.headers.get("x-fincom-device") || "").trim();
  const auth = req.headers.get("authorization") || "";
  // migration 269: claim_install comes with no computer key (only small bodies are looked at; the request is read from a copy)
  const clen = Number(req.headers.get("content-length") || 0);
  if (!key && clen > 0 && clen <= 4096) {
    let b: any = null;
    try { b = JSON.parse(await req.clone().text()); } catch (_e) { /* not a claim: as before */ }
    if (b && b.kind === "claim_install") return await claimInstall(req, b);
  }
  if (!key && /^Bearer\s+\S+/.test(auth)) {
    if (Number(req.headers.get("content-length") || 0) > MAX_BODY) return reply(413, { ok: false, error: "Too much in one go; send fewer days at a time." });
    return userUpload(req, auth);
  }
  if (!/^fcd_[0-9a-f]{48}$/.test(key)) return reply(401, { ok: false, error: "This computer is not connected to FinCom. Connect it from FinCom: Settings, Tally connection." });
  const len = Number(req.headers.get("content-length") || 0);
  if (len > MAX_BODY) return reply(413, { ok: false, error: "Too much in one go; send fewer days at a time." });
  // every column: wake_token is there from migration-13 on, and the heartbeat works without it
  // next-fix-devlookup: a read, so asked once more after a short wait when the gateway answered its error page or the
  // connection was lost (readRetry: never for a statement timeout or any other answer of the database); its error as one
  // short line (the status and the page's title, never the page); one more try only while time is left (a try cut off by
  // its limit included). next-fix-lookup-timeout (FINCOM-CLOUD-STAGING-E): the time allowed by the call's kind and by
  // whether a lookup has been answered on this copy yet (lookupPlan, dbgateway.js): post_ok 0.9 s always; a warm copy 3 s
  // (a first try of 2.2 s, one more); a fresh copy waits for its warm-up and makes one long try: 4.5 s for calls the
  // bridge waits 10 s or more for, 3 s for any other (ledger progress waits 5 s; an unknown kind). The kind only picks the
  // budget. The key is looked up on every call as before (nothing kept between calls): a revoked or unpaired key is
  // refused on its next call
  // the body is read first (its errors answered after the key's lookup, as before): post_ok's lookup has its own, shorter budget
  let body: any; let bodyErr: Response | null = null;
  try { body = JSON.parse(await readBody(req)); } catch (e) { bodyErr = (e as Error).message === "too large" ? reply(413, { ok: false, error: "Too much in one go; send fewer days at a time." }) : reply(400, { ok: false, error: "Bad request" }); }
  const isPostOk = !bodyErr && body?.kind === "post_ok";
  const postOkLeft = () => POST_OK_MS - (Date.now() - reqT0);
  const keyHash = await sha256(key);
  const freshCopy = lookupsServed === 0;
  const { data: dev, error: devErr, tries: devTries } = await lookupKey((signal: AbortSignal) => db.from("tally_devices").select("*").eq("key_hash", keyHash).abortSignal(signal).maybeSingle(),
    lookupPlan(isPostOk ? "post_ok" : body?.kind, freshCopy), warm);
  // the lookup FAILED (a database error is not "no such key"): busy, asked again; the 401 below only when the database
  // answered and holds no such key, or holds it revoked
  if (devErr) {
    const lt = lookupTags({ tries: devTries, served: freshCopy ? 0 : 1, ageMs: Date.now() - ISOLATE_T0, warmDone: warm.done });
    fail("device_lookup", devErr, isPostOk ? "post_ok" : undefined, undefined, lt);
    console.error("tally-ingest: the computer key could not be looked up:", String(devErr.code || ""), String(devErr.message || "").slice(0, 200), "(tries " + devTries + ", " + lt.isolate + " copy, warm-up " + lt.warm_up + ", " + (Date.now() - reqT0) + " ms)");
    return isPostOk ? postOkUnsure() : busyReply(lookupRetryAfter(freshCopy && Date.now() - ISOLATE_T0 < 30000));
  }
  lookupsServed++;
  if (!dev || dev.revoked) return reply(401, { ok: false, error: "This computer's key is not valid any more. Connect it again from FinCom." });
  if (bodyErr) return bodyErr;
  const firm = dev.firm_id as string;
  // a company's name as the beat keeps it (coTrim: Tally's chr(4), spaces, CR/LF off its ends) on every call that names one,
  // so the call finds the book, the computer's own companies and the posting checks the beat's names were kept under
  if (body && typeof body === "object" && typeof body.company === "string") body.company = coTrim(body.company);
  // final review M3 (migration 54): the bridge moves itself to its new computer key. This call comes with the NEW key; its
  // body holds the OLD key the bridge id is bound to: only a program holding both keys can ask (a member alone cannot move
  // a bridge, and no owner is needed for one's own). Answered before the id is bound to the new key
  // FinCom Bridge 2.5.16: the service's first start asks, read only, whether the link it carries over is this
  // computer's own, before the bridge id is bound to the key (keyCheck)
  if (body?.kind === "key_check") {
    if (!(await keyCheckAllowed(String(dev.id)))) return reply(429, { ok: false, error: "This computer key has asked thirty times in the last hour; try again later." });
    try { return await keyCheck(dev, firm, body); } catch (e) { fail("key_check", e, "key_check", firm); console.error("tally-ingest key_check", (e as Error).message); return busyReply(); }
  }
  if (body?.kind === "own_key") {
    try { return await ownKey(dev, firm, body); } catch (e) { fail("own_key", e, "own_key", firm); console.error("tally-ingest own_key", (e as Error).message); return reply(500, { ok: false, error: (e as Error).message }); }
  }
  // migration 54 (review M3): a bridge id ("go-…", which the bridge reports itself) belongs to the first computer key that
  // reported it (tally_bridge_ids); another key naming it (an id copied from another Windows user's settings) is refused,
  // and nothing it says is kept. A cloud without the function: as before
  let boundOwn = "";     // 2.3.1: the bridge id the bind just found this computer's own (its idRefused, if any, was cleared there)
  // next-fix-postok (staging 23-Nov-2026: a posting stopped "could not confirm in time" while each round trip took ~0.35 s):
  // post_ok's two reads of the posting (its bridge's Changes only, the posting's row) are asked here, beside the binding
  // below, each cut at what is left of the budget. All three are read only for the answer and each must be had before
  // post: true (post_ok below awaits them in the same order as before), so nothing is allowed that was not allowed before;
  // the answer takes three round trips one after another (the key, these together, the link's GUID), not five
  const postOkPre = isPostOk && body?.shadow !== true ? (() => {
    const meP = bridgeOf(dev, body, false).id, idP = String(body.id || "").slice(0, 64);
    return {
      co: postOkInTime(postOkLeft, db.from("tally_bridge_prefs").select("changes_only").eq("device_id", dev.id).eq("bridge_id", meP).maybeSingle()),
      q: postOkInTime(postOkLeft, db.from("tally_post_jobs").select("status, checking, stop_reason, taken_by, target_bridge, resend_only, firm_id, client_id, company, company_guid, updated_at").eq("id", idP).eq("device_id", dev.id).maybeSingle()),
    };
  })() : null;
  {
    const bid = body?.bridge && typeof body.bridge === "object" ? String(body.bridge.id || "") : "";
    if (/^go-[0-9a-f]{6,32}$/.test(bid)) {
      // Fix 2c: the words (naming the computer and Windows user the id belongs to) go to the bridge, which shows them in
      // its tray; the database keeps them on this computer's line and one bell alert for the owners
      let bound: any = null, be: any = null;
      try {
        const bq = db.rpc("tally_bridge_bind", { p_device: dev.id, p_bridge: bid });
        ({ data: bound, error: be } = await (isPostOk ? bq.abortSignal(AbortSignal.timeout(Math.max(1, postOkLeft() - 300))) : bq));
      } catch (e) { be = { message: String((e as Error)?.message || e) }; }
      if (isPostOk && be && be.code !== "PGRST202" && !missingFn(String(be.message || ""))) return postOkUnsure();   // (post_ok: not had in time)
      // 2.3.1 (2.3.0 review round 1 L1): only a cloud without the function (PGRST202) goes on unchecked; any other error
      // refuses the call (the bridge asks again) and is logged, never passes as "own"
      if (be && be.code !== "PGRST202" && !missingFn(String(be.message || ""))) {
        fail("tally_bridge_bind", be, undefined, firm); console.error("tally-ingest: tally_bridge_bind", dev.id, bid, String(be.message || "").slice(0, 200));
        return reply(503, { ok: false, error: "FinCom's cloud could not check this bridge just now; it asks again by itself." });
      }
      if (!be && bound && typeof bound === "object" && bound.own === false) {
        console.error("tally-ingest: bridge id of another computer", dev.id, bid);
        return reply(409, { ok: false, idRefused: true, error: String(bound.words || "This computer key cannot use bridge " + bid + ". Ask the firm's owner.").slice(0, 400) });
      }
      if (!be && bound && typeof bound === "object" && bound.own === true) boundOwn = bid;
    }
  }
  // go-bridge (FinCom Bridge 2.0.0 in test mode, beside bridge 1.15.0 on the same computer and key): compared, never kept
  if (body?.shadow === true) {
    try { return await shadowCall(dev, firm, body); } catch (e) { fail("shadow", e, body?.kind, firm); console.error("tally-ingest shadow", body?.kind, (e as Error).message); return reply(500, { ok: false, error: (e as Error).message }); }
  }
  const seen = { last_seen: new Date().toISOString() } as Record<string, unknown>;
  if (body.version) seen.version = String(body.version).slice(0, 40);
  const verNew = !!body.version && String(body.version).slice(0, 40) !== String(dev.version || "");
  // post_ok is read only and answered within its budget: none of the writes below (the beats keep last_seen)
  // next-speed (the speed plan, #3): a beat writes them while its first look-ups (only reads, which never read them) are
  // asked, side by side (seenWrite, awaited there before anything else is written); every other call waits for them here
  let seenWrite: Promise<void> = Promise.resolve();
  if (!isPostOk) {
    seenWrite = (async () => {
      // FinCom Bridge 2.5.12 (migration 154): a computer whose bridge was updated tries every held entry of the firm again
      if (verNew && dev.version) {
        const { error } = await db.rpc("tally_period_held_release", { p_firm: firm, p_version: String(body.version).slice(0, 40) });
        if (error && !missingFn(String(error.message || ""))) fail("period_held_release", error);
      }
      if (body.kind === "hello" && body.info && typeof body.info === "object") {
        // kept beside the heartbeat and history (it used to replace them)
        const i = body.info, prev = (dev.info && typeof dev.info === "object") ? dev.info : {};
        seen.info = { ...prev, computer: String(i.computer || "").slice(0, 60), user: String(i.user || "").slice(0, 60) };
        // next-fix-bridge-rekey (staging 14-Dec-2026): the bridge this hello just bound to this key (boundOwn) is kept on its
        // line at once (who it is: computer, Windows user, version, port), not only from its first heartbeat up to 30 s
        // later. In that gap FinCom did not know the bridge (tally_bridge_whose: neither this firm's nor another's), so the
        // page made it a second computer key, and the bridge's move to that key was refused as "another Windows user's".
        // A line FinCom already has for it is left as it is (its heartbeat keeps it)
        const bs = prev.bridges && typeof prev.bridges === "object" ? prev.bridges : {};
        if (boundOwn && !bs[boundOwn]) {
          const e = bridgeOf(dev, body, body?.shadow === true).entry;
          (seen.info as Record<string, unknown>).bridges = { ...bs, [boundOwn]: { at: e.at, version: e.version, computer: e.computer, user: e.user, port: e.port, mode: e.mode, runMode: e.runMode } };
        }
      }
      // next-fix-load (staging OOM 22-Dec-2026): a beat writes last_seen with its own info (one PATCH, not two; beatWrite);
      // any other call at most once a minute a computer unless it is a hello or a new version (the 3-minute "online" holds)
      if (body.kind === "beat" || !(body.kind === "hello" || verNew || seenDue(dev))) return;
      seenMemo.set(String(dev.id), Date.now());
      await db.from("tally_devices").update(seen).eq("id", dev.id);
    })();
    seenWrite.catch(() => {});     // (its error is met where it is awaited, never an unhandled one)
    if (body.kind !== "beat") await seenWrite;
  }

  try {
    switch (body.kind) {
      case "hello": {
        const { data: f } = await db.from("firms").select("name").eq("id", firm).maybeSingle();
        return reply(200, { ok: true, firm: f?.name || "", device: dev.name });
      }
      case "beat": {
        // every few minutes from the bridge (1.14.1): is Tally open, which companies, when each was last updated and
        // how many days wait to be sent. FinCom's clients list shows a light from it. Nothing of the books is in it
        const b = body || {};
        const s = (v: unknown, n = 80) => typeof v === "string" ? v.slice(0, n) : "";
        // reliability audit C4 (11-Nov-2026): three lookups that do not depend on each other, asked side by side instead of
        // one after another (the same calls, the same answers; the beat's time is taken first, as before)
        const beatAt = new Date().toISOString();
        const prevInfo = ((dev as any).info && typeof (dev as any).info === "object") ? (dev as any).info : {};
        const me = bridgeOf(dev, body, false);
        // next-speed (the speed plan, #3): the computer's last_seen written (seenWrite, above) and Stop reading / the version
        // it may install (bridgeControl, below: its own reads, and the pilot's evidence) beside these reads, which need neither
        const [speedBooks, pickups, co, ctl] = await Promise.all([
          speedBooksFor(firm, b),
          // bridge 2.5.10: the days as the bridge took them (pickupsOf); none from an older bridge
          pickupsOf(b, prevInfo, me.id, (c: string) => bookForBeat(firm, c)),
          // migration 54: switched to changes only by an owner (said on the bridge's line and to the bridge)
          changesOnly(dev, me.id),
          // migration-35: Stop reading from FinCom, Resume, the version it may install (and the pilot's evidence)
          bridgeControl(dev, firm, me, prevInfo),
          seenWrite]);
        // migration 203 (the final review): the beat names the bridge that sent it, so a posting's words are read only from
        // its own bridge's beat (tally_post_elsewhere_why)
        const beat = { at: beatAt, bridge: me.id, tally: !!b.tally, updating: !!b.updating, dailyAt: s(b.dailyAt, 5), lastRun: s(b.lastRun, 8),
          // next-tally-connectfix: a company's name trimmed of spaces and CR/LF (staging: one came with "\r\n\r\n" at its end)
          open: (Array.isArray(b.open) ? b.open : []).slice(0, 50).map((x: unknown) => coTrim(x)),
          // bridge 1.14.9: each Tally port as the bridge sees it (open, another user's, how many companies, the error)
          ports: (Array.isArray(b.ports) ? b.ports : []).slice(0, 20).map((p: any) => ({ port: Math.max(0, Math.min(65535, Math.floor(Number(p?.port) || 0))), ok: !!p?.ok, skipped: !!p?.skipped,
            n: Math.max(0, Math.min(1000, Math.floor(Number(p?.n) || 0))), error: s(p?.error, 120),
            // bridge 2.5.3: why the port stands as it does, and whether Windows did not say whose Tally it is
            ...(PORT_REASONS.includes(p?.reason) ? { reason: p.reason } : {}), ...(p?.owner === "unknown" ? { owner: "unknown" } : {}),
            // bridge 2.5.8: when Tally last answered the company list on this port, and what it named
            ...(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/.test(p?.askedAt) ? { askedAt: p.askedAt } : {}), ...(PORT_LISTS.includes(p?.list) ? { list: p.list } : {}) })),
          // bridge 2.5.3: why none of the user's Tallys answers ("" when one does), and the person's words after FinCom
          // switched on Tally's connection in tally.ini
          ...(TALLY_WHY.includes(b.tallyWhy) ? { tallyWhy: b.tallyWhy } : {}), ...(s(b.tallyConnectSay, 300) ? { tallyConnectSay: s(b.tallyConnectSay, 300) } : {}),
          // bridge 2.5.11: why this login's Tally takes no connection, its details (only with tallyWhy "connection off")
          ...(b.tallyWhy === "connection off" && tallyOffOf(b) ? { tallyOff: tallyOffOf(b) } : {}),
          companies: (Array.isArray(b.companies) ? b.companies : []).slice(0, 200).map((c: any) => ({ name: coTrim(c?.name), open: !!c?.open, at: s(c?.at, 30), phase: s(c?.phase, 12),
            waiting: Math.max(0, Math.min(1e6, Math.floor(Number(c?.waiting) || 0))), lastRead: s(c?.lastRead, 30),
            // 2.4.5: the company's GUID as the bridge holds it (the ledger progress of a bridge not holding it yet is matched by it)
            ...(typeof c?.guid === "string" && c.guid ? { guid: s(c.guid, 100) } : {}),
            // phase 2 (migration 44): Tally's highest change numbers and the recorder's state, when the bridge says them
            ...(altOf(c?.altvchid) !== null ? { altvchid: altOf(c?.altvchid), altmstid: altOf(c?.altmstid) } : {}),
            ...(typeof c?.recorderSeen === "boolean" ? { recorderSeen: c.recorderSeen, recorderLastAt: s(c?.recorderLastAt, 40) } : {}),
            // bridge 2.5.13: the books' first day is known nowhere (the ledgers come without their openings): the bridge's words
            ...(s(c?.booksFromWhy, 200) ? { booksFromWhy: s(c.booksFromWhy, 200) } : {}),
            // next-fix-linkedguid: open only in a Tally a posting would not use (another Windows user's, or one whose owner
            // Windows cannot tell): its port and why, never a GUID (migration 203's tally_post_linked_why_for says it)
            ...(c?.openElsewhere && ["owner unknown", "other user"].includes(c.openElsewhere.why) && Number.isInteger(c.openElsewhere.port) && c.openElsewhere.port > 0 && c.openElsewhere.port < 65536
              ? { openElsewhere: { port: c.openElsewhere.port, why: c.openElsewhere.why } } : {}) })),
          // go-bridge: Tally open / busy (open, slow to answer) / closed, and how often the beat comes (2.0: 30 s; 1.15.0: 60 s)
          tallyState: ["open", "busy", "closed"].includes(b.tallyState) ? b.tallyState : (b.tally ? "open" : "closed"), busySince: s(b.busySince, 30),
          every: Math.max(10, Math.min(600, Math.floor(Number(b.every) || 60))), version: s(body.version, 40),
          // FinCom Bridge 2.1.3: background reading paused in its tray, since when Tally has not answered, the hour of the
          // nightly catch-up, the last read from Tally, and that it reads Tally only after an event
          paused: !!b.paused, notAnsweringSince: s(b.notAnsweringSince, 30), nightlyAt: s(b.nightlyAt, 5), lastRead: s(b.lastRead, 30), events: !!b.events,
          // FinCom Bridge 2.1.5 (migration-35): its request timings, and whether it stopped reading (by itself, or from FinCom);
          // round 2 (migration-34): its allow-list state
          reqs: cleanReqs(b.reqs), readStopped: cleanReadStopped(b.readStopped), allowlist: cleanAllowlist(b.allowlist),
          // FinCom Bridge 2.1.6 (round 11): the companies this computer posts to (PostOnly); [] when any; absent on an older bridge
          ...(Array.isArray(b.postOnly) ? { postOnly: cleanPostOnly(b.postOnly) } : {}),
          // FinCom Bridge 2.1.8 (round 15, migration 43): the posting settings it applied (postBatchBills, postBatchBank, settingsAt)
          ...postSettingsApplied(b),
          // FinCom Bridge 2.3.0: the Windows user it works for, its own local port, its Tally's port and data folder
          // bridge 2.3.1 (review H1): why this computer's changes wait (its own Tally lists its companies too slowly), in plain words
          ...(s(b.recorderWaitWords, 300) ? { recorderWaitWords: s(b.recorderWaitWords, 300) } : {}),
          // bridge 2.4.0 (release-240 re-review M2): when that wait began, an ISO time only (the "changes wait" notice is keyed on it)
          ...(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)$/.test(s(b.recorderWaitSince, 40)) ? { recorderWaitSince: s(b.recorderWaitSince, 40) } : {}),
          // release-240 re-review M2-r: each reason's start [{reason, company?, since}]: earlier | blind | queue, a company of
          // at most 200 characters, an ISO time; at most 50; anything else dropped
          ...waitStartsOf(b),
          // bridge 2.3.1 (the owner's last change): a request not answered in time, and when it tries again by itself
          ...tallyRetryOf(b),
          // 2.4.0 review MEDIUM (next-renumber): the renumbering alerts, for "Needs you"
          ...renumberAlertsOf(b),
          // bridge 2.4.0 (next-outbox; the coordinator, 08-Oct-2026: nothing lost, shown): per company, the lines FinCom answered
          // 'failed' RecorderFailedTries times or more, kept on the PC and sent every 30 minutes: [{company, n, since, day}]
          ...(b.recorderState && typeof b.recorderState === "object" ? { recorderStuck: stuckOf(b.recorderState) } : {}),
          // FinCom Bridge 2.4.5: each tally.ini and what the bridge did with FinCom's add-on line in it (Help & support:
          // "User TDL = No" left alone), and the older entries being read (per company the day and its phase; the days to upload)
          ...tallyIniOf(b), ...periodPullOf(b, speedBooks), ...oldDaysTestOf(b), ...updateOf(b),
          // FinCom Bridge 2.5.15 (item 4, review L1): posting paused because its record of posted entries cannot be read, in
          // the bridge's own words (what to do included; 600 letters at most); none when it can be read
          ...(typeof b.postedRecord === "string" && b.postedRecord.trim() ? { postedRecord: b.postedRecord.slice(0, 600) } : {}),
          // FinCom Bridge 2.5.16: postings whose progress file on the computer cannot be read ([{id, since}], 20 at most)
          ...(Array.isArray(b.postsUnreadable) && b.postsUnreadable.length ? { postsUnreadable: b.postsUnreadable.slice(0, 20).map((x: any) => ({ id: String(x?.id || "").slice(0, 64), since: String(x?.since || "").slice(0, 40) })) } : {}),
          // next-fix-read-any-bridge (bridge 2.5.5): why its run waits before reading Tally, and an Update now queued behind it
          ...keepWaitOf(b),
          // bridge 2.5.10: why its last run ended, when it ran again (lastStopOf)
          ...(lastStopOf(b) ? { lastStop: lastStopOf(b) } : {}),
          // bridge 2.5.16: when a key or click was last seen in Tally (the page tells typing from a stuck bridge)
          ...(typeof b.lastKeySec === "number" && Number.isFinite(b.lastKeySec) && b.lastKeySec >= 0 && b.lastKeySec < 1e7 ? { lastKeyAt: new Date(Date.now() - Math.floor(b.lastKeySec) * 1000).toISOString() } : {}),
          // bridge 2.5.16: this login's Tally listens on a port its tally.ini does not name ({port, iniPort, words})
          ...(b.tallyPortNotSaved && typeof b.tallyPortNotSaved === "object" && Number(b.tallyPortNotSaved.port) > 0 ? { tallyPortNotSaved: { port: Math.min(65535, Math.floor(Number(b.tallyPortNotSaved.port))), iniPort: Math.max(0, Math.min(65535, Math.floor(Number(b.tallyPortNotSaved.iniPort) || 0))), words: s(b.tallyPortNotSaved.words, 400) } } : {}),
          windowsUser: s(b.windowsUser, 60), bridgePort: Math.max(0, Math.min(65535, Math.floor(Number(b.bridgePort) || 0))), tallyPort: Math.max(0, Math.min(65535, Math.floor(Number(b.tallyPort) || 0))), dataFolder: s(b.dataFolder, 260) };
        if (pickups.length) (beat as any).pickups = pickups;
        // migration 222: each new pick-up word of this bridge for a check day, told to tally_autoday_pickup (a 2 s stop holds
        // the day back 1 h, 3 h, then 24 h; "started" clears it; any other word is kept as the day's last why)
        await autodayPickups(pickupsToSay(pickups, prevInfo?.beat?.pickups, me.id));
        if (co) (me.entry as any).changesOnly = true;
        // review of 8880c3ee6 (B1): heard on end since, and when each company (or Tally busy) was last seen open, kept with
        // this bridge's entry: a posting it took is handed over by itself only after it said Tally closed or the company
        // not open for 30 minutes on end (handover.js firstAway); a gap in its beats starts that again
        // (re-review 5, 7c) with the beat's ports (why each stands as it does) and companies (each GUID's Tally counter)
        try { (me.entry as any).watch = bridgeWatch(prevInfo?.bridges?.[me.id], me.entry, Date.now(), Number(b.every) || 60, b); } catch (_) { /* (none: never away) */ }
        // migration 139: the gate's record of this bridge (its requests' last change, its start as seen here)
        const ug = gateTrack(prevInfo, beat, Date.now());
        const info = { ...prevInfo, ...ctl.info, beat, history: beatHistory(prevInfo, beat), bridges: bridgesWith(prevInfo, me.id, me.entry), updGate: ug };
        // next-fix-gap-after-post (migration 182): when typing was last seen, and whether a light read may go now
        const quiet = lightIdle(b, prevInfo);
        if (quiet.typingAt) (info as any).typingAt = quiet.typingAt;
        // bridge 2.5.10 (review 5): the computer's first heartbeat of India's day (migration 149 says a stop only of a computer
        // that had been beating earlier that day)
        { const today = istDay(Date.now()), df = (prevInfo as any).dayFirst;
          (info as any).dayFirst = df && typeof df === "object" && df.day === today && typeof df.at === "string" ? { day: today, at: df.at } : { day: today, at: beat.at }; }
        // bridge 2.5.10: the newest last stop said by a bridge of this computer, kept after the bridge stops saying it
        { const ls = (beat as any).lastStop, was = (prevInfo as any).lastStop;
          if (ls && !(was && typeof was === "object" && String(was.back || "") >= ls.back)) (info as any).lastStop = { ...ls, bridge: me.id }; }
        // 2.3.1 (2.3.0 review, cloud Lows): the computer's row was read before the bind; a refusal of THIS bridge's id that
        // the bind has just cleared (the id is this computer's own again) is not written back. Another bridge's is kept
        if (boundOwn && boundOwn === me.id && (info as any).idRefused?.bridge === me.id) delete (info as any).idRefused;
        // build 197: someone pressed Update now on another computer: the bridge is told in this answer, once. Bridge 2.5.31
        // (the owner's "Ok" of 16-Dec-2026): {companies} when every press since it was last told named its company
        // (updatenow.js; an older bridge reads the object as true: every company), else plain true as before
        const want = (dev as any).want_update_at, sent = (dev as any).want_sent_at;
        const updateNow = !!want && (!sent || Date.parse(want) > Date.parse(sent));
        const updateNowSaid = updateNow ? updateNowAnswer(want, sent, (prevInfo as any).nowFor, (prevInfo as any).nowPress) : false;
        // next-fix-load: the row (and last_seen) written only when the beat says something new, or before the stored one
        // would be over a minute old at this bridge's next beat (beatWrite); the 3-minute "online" windows and the gaps
        // the history and the update gate count (75 s at least) never see a skipped beat
        if (updateNow || verNew || (info as any).dayFirst?.day !== (prevInfo as any).dayFirst?.day || (prevInfo as any).idRefused && !(info as any).idRefused
          || beatWrite(prevInfo, info, me.id, Date.now(), beat.every, ctl.info)) {
          await db.from("tally_devices").update(updateNow ? { ...seen, info, want_sent_at: want } : { ...seen, info }).eq("id", dev.id);
        }
        // migration 155 (the owner, 10-Nov-2026: a link belongs to the company and the firm, never to a person or a bridge): a
        // linked company this bridge's own record lists open, whose link has no Tally GUID yet, takes the GUID from it (never
        // over one; never one another linked book holds), so every bridge that opens it serves it. A cloud without 155: off
        // (review B3: not waited for; never fails the beat. Kept alive after the answer by later(): EdgeRuntime.waitUntil.
        // The names are matched as coTrim keeps them, the same rule in the function; look-alikes are never filled)
        if ((me.entry as any)?.cos?.length && Date.now() - guidFillMissing >= 600000) {
          later(Promise.resolve(db.rpc("tally_link_guid_fill", { p_firm: firm, p_device: dev.id, p_bridge: me.id })).then(({ data: gf, error: ge }: any) => {
            if (ge) { if (missingFn(String(ge.message || ""))) guidFillMissing = Date.now(); else console.log("tally-ingest beat: the links' GUIDs not filled:", String(ge.message || "").slice(0, 160)); }
            else if (Number(gf) > 0) console.log("tally-ingest beat: a link's Tally GUID filled from the bridge's record", dev.id, me.id, Number(gf));
          }).catch((e: unknown) => console.log("tally-ingest beat: the links' GUIDs not filled:", String((e as Error)?.message || e).slice(0, 160))));
        }
        // next-tally-linknow: the companies this beat says open that the firm's list lacks are registered now (they were
        // only by the "companies" message, every 5 minutes): a click on Link works within a beat of Tally opening it
        await registerOpenFromBeat(firm, dev, beat, prevInfo);
        // 02-Oct-2026: a new last read, a read going on, or Tally's state changed: passed on at once on the firm's
        // broadcast channel (FinCom's pages listen: Live.joinTally), so "read 17:43" / "Reading now…" changes at once
        // instead of when a page next looks at tally_devices. Only the times and states, nothing of the books or keys
        const pb = (prevInfo.beat && typeof prevInfo.beat === "object") ? prevInfo.beat : {};
        if (beatSaid(pb, prevInfo.readStop) !== beatSaid(beat, (info as any).readStop)) {
          await broadcast("fincom-tally-" + firm, "beat", { device: dev.id, beat: { at: beat.at, every: beat.every, lastRead: beat.lastRead, updating: beat.updating, tallyState: beat.tallyState,
            tally: beat.tally, paused: beat.paused, notAnsweringSince: beat.notAnsweringSince, busySince: beat.busySince, open: beat.open,
            companies: beat.companies.map((c: any) => ({ name: c.name, open: c.open, at: c.at, phase: c.phase, waiting: c.waiting, lastRead: c.lastRead })),
            bridge: me.id, reqs: beat.reqs, readStopped: beat.readStopped, readStop: (info as any).readStop ?? null, postOnly: (beat as any).postOnly ?? null,
            postBatchBills: (beat as any).postBatchBills ?? null, postBatchBank: (beat as any).postBatchBank ?? null, settingsAt: (beat as any).settingsAt ?? null,
            // bridge 2.3.1: a request not answered in time and when it tries again by itself (null: as normal)
            tallyRetry: (beat as any).tallyRetry ?? null, recorderStuck: (beat as any).recorderStuck ?? null,
            // next-fix-read-any-bridge: why an Update now waits on this computer (null: it does not)
            keepWait: (beat as any).keepWait ?? null,
            // bridge 2.5.10: the days as the bridge took them (the page's "Started at …" / "Not started: …"); [] when none
            pickups: (beat as any).pickups ?? [],
            // bridge 2.5.10: why its last run ended and when it ran again (null: nothing to say)
            lastStop: (beat as any).lastStop ?? null } });
        }
        // 2.1.8 (round 15, migration 43): the owner's per-computer posting settings (tally_device_post_settings), read from the
        // device's row: postOnly (null = no restriction, [] = any company, else the names), the batch sizes, and when they were
        // set. On a cloud without the columns every field is null; the beat never fails for them
        const settings = { postOnly: Array.isArray((dev as any).post_only) ? (dev as any).post_only : null, postBatchBills: cleanBatch((dev as any).post_batch_bills), postBatchBank: cleanBatch((dev as any).post_batch_bank),
          at: typeof (dev as any).post_settings_at === "string" ? (dev as any).post_settings_at : null };
        // migration 54: only the postings this bridge may take (for it, or naming none when it is the main bridge); none when changes only
        const may = mayPost(dev, me.id, (me.entry as any).user);
        if (co || !may) await rescuePosts(dev);
        // migration 55: a check waiting for this bridge counts as work too (the bridge then asks posts_take, which carries it)
        // (final review M1: the checks of the postings this bridge took or is named in; with no record, only the key's main bridge)
        if (!co && may) await resumePaused(dev, me.id);   // next-fix-post-resume: counted (and taken) at once below
        if (!co && may) await waitingWords(dev, me.id, me.entry);   // next-posting-never-stuck (C1): what a waiting posting waits for
        let posts = co ? 0 : await postsFor(dev, me.id, may && isMain(dev, me.id)) + (may ? (await checksFor(dev, me.id, isMain(dev, me.id))).length : 0);
        // next-handover: a stuck posting of another computer this bridge (2.5.33) may take over: asked for with posts_take
        if (!co && may && !posts && handoverOn(me.entry.version, me.id)) { try { posts += await handoverWaiting(firm, dev, me.id, String(me.entry.version || "")); } catch (_) { /* (the beat never fails for it) */ } }
        // next-zero-exceptions: a posting that needs this bridge's version, stuck on a bridge that cannot take it: asked for too
        if (!co && may && !posts) { try { posts += await needsWaiting(firm, dev, me.id, String(body?.version || me.entry.version || "")); } catch (_) { /* (the beat never fails for it) */ } }
        // migration 139: the newest version only while idle with Tally, at its time, in its computer's slot
        if ((ctl.out as any).release) (ctl.out as any).release = await gatedRelease(firm, dev, me, prevInfo, beat, ug, posts, (ctl.out as any).release);
        // fast-sync (bridge 1.15.0): the computer's own Realtime channel, where the database wakes it the moment a
        // posting is queued or an update asked for (migration-13); the heartbeat stays the fallback
        const tok = (dev as any).wake_token;
        const wake = tok ? { url: URL.replace(/^http/, "ws").replace(/\/+$/, "") + "/realtime/v1/websocket", key: ANON, topic: "tb-" + tok } : null;
        // 2.1.3: clients opened in FinCom in the last 10 minutes (the bridge reads each at most once every few minutes),
        // and when FinCom was last used for this computer: a client opened, Update now, a posting
        const opened: Record<string, string> = {};
        for (const [k, v] of Object.entries((prevInfo.opened && typeof prevInfo.opened === "object") ? prevInfo.opened : {})) if (Date.parse(String(v)) > Date.now() - 600000) opened[k] = String(v);
        // 2.1.4: ledger lists asked for in the last 10 minutes (the ledger chooser), the fallback for the wake-up channel
        const ledgers: Record<string, string> = {};
        for (const [k, v] of Object.entries((prevInfo.ledgers && typeof prevInfo.ledgers === "object") ? prevInfo.ledgers : {})) if (Date.parse(String(v)) > Date.now() - 600000) ledgers[k] = String(v);
        // 2.5.2 (migration 134): a person's click for the stock in the last 10 minutes, the fallback for the wake-up channel
        // (the bridge takes each click once, by its time)
        const stock: Record<string, unknown> = {};
        for (const [k, v] of Object.entries((prevInfo.stock && typeof prevInfo.stock === "object") ? prevInfo.stock : {})) {
          const x = v as any;
          if (x && Date.parse(String(x.at)) > Date.now() - 600000) stock[k] = { from: String(x.from || ""), to: String(x.to || ""), at: String(x.at), again: x.again === true };
        }
        // reliability audit C4: the last posting's time and the recorder's check (below) are asked side by side
        const [{ data: lastJob }, recorder] = await Promise.all([
          db.from("tally_post_jobs").select("updated_at").eq("device_id", dev.id).order("updated_at", { ascending: false }).limit(1),
          recorderGaps(dev, firm, me.id, beatChanges(b))]);
        const activityAt = [prevInfo.activityAt, want, lastJob && lastJob[0] && lastJob[0].updated_at].filter((x) => x && !isNaN(Date.parse(String(x))))
          .map((x) => new Date(String(x)).toISOString()).sort().pop() || "";
        // phase 2 (migration 44): a PC without the add-on - the change numbers compared with the recorder's lines. Round 19: read
        // from both shapes of the beat (companies[] first, else the top-level startPoint / changeNumbers of 2.1.9), the
        // starting point recorded first (tally_start_point, once): recorderGaps, asked above
        // round 19 (migration 46): the owner's switch "Trial tools on this computer" (tally_devices.trial_tools); a cloud
        // without the column answers false
        const trialTools = (dev as any).trial_tools === true;
        const stockPos = await stockPosOnFor(String(dev.id));   // 2.5.36 (migration 254): off unless switched on for this computer
        const parkedAsk = await parkedAskFor(firm, dev, b);   // 2.5.39 (migration 259): Tally's parked entries, once a company a day
        // round 20 (migration 47): where this computer's changes come from (the owner's tally_device_recorder_source): addon,
        // alterid or both; left out when the cloud has no column (the bridge keeps its own default)
        const rs = (dev as any).recorder_source, recorderSource = rs === "addon" || rs === "alterid" || rs === "both" ? rs : null;
        // next-link-follow (migration 146): the bridges serving each open linked book now. A book served only by others: none of
        // its older days here (gate.others); a book this bridge serves: its days and other bridges' held lines by claim
        // (gate.shared, gate.follow); a book nobody serves by 146's rules, or no 146: as before
        const gate = servingGate(await servingFor(firm, b), dev.id, me.id);
        const bRead = gate.others.size ? beatOnly(b, (n: string) => !gate.others.has(n)) : b;
        // FinCom Bridge 2.2.2: the lines held without their entry, asked of Tally again by the bridge (left out when none)
        // 06-Oct-2026: this bridge's own held lines without their entry's body or with a placeholder GUID, at most 20
        // bridge 2.3.1 (masters): the ledgers this bridge's held lines wait for, fetched by the bridge before the entry
        // reliability audit C4: the held lines and then the refetch (one after the other: both claim lines), beside them
        // the ledgers wanted and the older-entries switch (fetchOnFor, explained below): reads that depend on neither
        // next-db-load-2 (migration 216): the three from one light read of the held lines
        const light = await heldLightFor(dev, firm, me.id, gate.follow);
        const [[heldLines, refetch], held, periodFetch] = await Promise.all([
          (async () => {
            const h = await heldLinesFor(dev, firm, me.id, me.entry.version, gate.follow, light);
            return [h, await refetchFor(dev, firm, me.id, me.entry.version, gate.follow, light)] as const;
          })(),
          ledgersWantedFor(dev, firm, me.id, light),
          fetchOnFor(dev)]);
        // migration 196: the candidate search's asks first, then the refetch, 20 together (the bridge takes 20)
        const probes = await probesFor(dev, firm, me.id, quiet.idle);
        const refetchAll = probes.length ? [...probes, ...(refetch || [])].slice(0, 20) : refetch;
        // 15-Oct-2026 (migration 89): the ledgers the live entries use that FinCom lacks, in the room left of the 20, or the
        // full ledger list ("ledgers", as the ledger chooser asks it); nothing while reading is paused or stopped
        const auto = await autoLedgersFor(firm, bRead, held, !!beat.paused || !!beat.readStopped || !!(info as any).readStop);
        // migration 196: the ledger lines' own names, and their books' full lists (the wake below)
        const la = await ledgerAsksFor(dev, firm, me.id, quiet.idle);
        for (const c of la.full) if (!auto.full.includes(c)) auto.full.push(c);
        const wk = new Set([...(held || []), ...auto.names].map((x) => x.company + "|" + x.name));
        const wantedAll = [...(held || []), ...auto.names, ...la.names.filter((x) => !wk.has(x.company + "|" + x.name))].slice(0, LEDGERS_WANTED_MAX), ledgersWanted = wantedAll.length ? wantedAll : null;
        // FinCom Bridge 2.4.5 (migration 98): the days of the period the person chose (never while reading is paused or stopped),
        // and the ledger read's progress the beat carries (in case a ledger_progress call was lost)
        // ROUND 103 (1c): only on a computer whose owner switched reading older entries on (tally_devices.period_fetch,
        // migration 98; off by default and on a cloud without the column): else an empty list and periodFetch false
        // next-book-start: ON by default from migration 147 (the owner's decision of 08-Nov-2026: the column's default true, every
        // key nobody switched turned on); the column stays the one switch the page and migrations 133, 135-137 read.
        // next-link-follow (migration 146): a key nobody ever switched (period_fetch_at null) that is off also takes the switch
        // of a key of the firm on the same computer that has it on (tally_fetch_on); a key a person turned off stays off
        // (periodFetch: asked above, with the held lines)
        // ROUND 103 (evening): outside this computer's office hours up to 30 days an answer (the bridge reads day after day
        // while Tally is idle and asks again when they are done); the switch above still wins
        const periodNight = periodFetch && periodNightNow(dev);
        const periodStopped = !!beat.paused || !!beat.readStopped || !!(info as any).readStop;
        // review 245 R15 (L5): at most one list of days every 5 s a computer (an empty list while stopped is never held)
        // next-fast-entries (periodpace.js): a bridge whose beat says its fast read is on (FastEntries) is handed up to 30 days
        // by day too; every other bridge as before (3 by day, 30 at night). next-auto-read (periodpace.js catchUp): by day a
        // bridge whose Tally has been left alone a minute or more (lightIdle quiet) with no posting waiting is handed 30 and
        // the answer says periodNight while it lists days (a default bridge reads a wide list only then); the database's
        // pace stays the hours' (p_night)
        const pace = periodPace(periodNight, b, quiet.quietMs, posts > 0);     // next-auto-read: idle by day, no posting: the night's size
        const fastEntries = await fastEntriesFor(firm);   // fast-entries-on: the bridge's window read, the console's switch
        // fast-entries-on (review): the per-book cap is decided here, not by the bridge's report alone. A 2.5.41 bridge applies
        // this answer's fastEntries BEFORE its periodDays (bridge-go/cloud.go), and its switch is not kept over a restart, so
        // a beat saying fast off can still be read as windows: every bridge of 2.5.41 or later is capped, and any bridge
        // whose beat says fast on (the FastEntries setting by hand, older ones too)
        const capFast = fastOn(b) || atLeast(me.entry.version, "2.5.41");
        const periodDays = !periodFetch ? [] : periodStopped || await periodGate(dev.id) ? await periodDaysFor(firm, bRead, periodStopped, pace.max, pace.night, fastOn(b), { dev, bridge: me.id, shared: gate.shared }, quiet.idle, capFast) : null;
        await ledgerProgressFromBeat(firm, dev, b);
        // bridge 2.5.1: FinCom's first day of each open company's book (the period of the ledger requests; booksFromFor)
        let booksFrom: Record<string, string> | null = null;
        try { booksFrom = await booksFromFor(firm, b); } catch (e) { console.log("tally-ingest beat: the books' first days not worked out:", String((e as Error)?.message || e).slice(0, 200)); }
        // next-link-follow (migration 146): a book's full ledger list asked of one of its serving bridges at a time (kind
        // masters, 10 minutes), and only by a bridge of 2.5.3 or later (one that brings the list); a company not shared, or an
        // older bridge: as before
        if (auto.full.length && gate.shared.size && atLeast(me.entry.version, "2.5.3")) {
          const sv = await servingFor(firm, b), keepFull: string[] = [];
          for (const c of auto.full) {
            const x = gate.shared.has(c) ? sv.get(c) : null;
            if (!x) { keepFull.push(c); continue; }
            const got = await workClaim(firm, x.book, "masters", ["full"], dev, me.id, 600);
            if (!got || got.has("full")) keepFull.push(c);
          }
          auto.full.splice(0, auto.full.length, ...keepFull);
        }
        if (auto.full.length) { const at = new Date().toISOString(); for (const c of auto.full) ledgers[c] = at; console.log("tally-ingest beat: the full ledger list asked", dev.id, JSON.stringify(auto.full)); }
        return reply(200, { ok: true, updateNow: updateNowSaid, posts: posts || 0, wake, opened, ledgers, ...(Object.keys(stock).length ? { stock } : {}), activityAt, settings, trialTools, ...(stockPos ? { stockPos: true } : {}), ...(parkedAsk.length ? { parkedAsk } : {}), ...(recorderSource ? { recorderSource } : {}), ...(Object.keys(recorder).length ? { recorder } : {}), ...(heldLines ? { heldLines } : {}), ...(refetchAll ? { refetch: refetchAll } : {}), ...(ledgersWanted ? { ledgersWanted } : {}), ...(periodDays ? { periodDays } : {}), ...(booksFrom ? { booksFrom } : {}), periodFetch, periodNight: periodNight || (pace.catchUp && !!periodDays?.length), fastEntries, ...(co ? { notMain: true, changesOnly: true, error: CHANGES_ONLY } : may ? {} : { notMain: true }), ...ctl.out });
      }
      case "make_main": return await makeMain(dev, bridgeOf(dev, body, false).id);
      case "posts_take": {
        const meB = bridgeOf(dev, body, false), meT = meB.id;
        // review M-B: refused, but a posting that was for this bridge is moved to the one that may post (or failed in words) first
        if (!mayPost(dev, meT, (meB.entry as any).user)) { await rescuePosts(dev); return reply(403, { ok: false, notMain: true, error: "Another bridge of the same Windows user is the main bridge on this computer now (chosen in FinCom); this one reads only and does not post." }); }
        if (await changesOnly(dev, meT)) { await rescuePosts(dev); return reply(403, { ok: false, notMain: true, changesOnly: true, error: CHANGES_ONLY }); }
        // migration 54: only a posting naming this bridge, or naming none when it is the key's main bridge (#7: on a key
        // shared with another Windows user whose bridge is the main one, this bridge takes only its own); an older cloud: as before
        const main = isMain(dev, meT);
        // (re-review 1, minor; third review, speed) a posting moved to this bridge that it may not be handed now is left
        // waiting and skipped, that one only (migration 242's p_skip): held from it after a refusal (handedOver.refused), or
        // a take-over this bridge cannot read (before 2.5.33, or not asking with handover) that it never started. Its other
        // postings, and the take-over asks, go on as ever. A cloud without 242: none of its postings this time (as before)
        const capable = body?.handover === true && handoverOn(body?.version || (meB.entry as any).version, meT);
        let skip: string[] = [];
        {
          const { data: hw, error: hwe } = await db.from("tally_post_jobs").select("id, timing, seq").eq("device_id", dev.id).eq("status", "waiting").eq("target_bridge", meT).limit(200);
          const nowH = Date.now();
          if (!hwe) skip = ((hw || []) as any[]).filter((x) => {
            const h: any = x && x.timing && typeof x.timing === "object" ? x.timing.handedOver : null;
            if (!h || h.bridge !== meT) return false;
            if (h.refused && h.refused.bridge === meT && Date.parse(String(h.refused.until || "")) > nowH) return true;
            return !capable && !h.started && (x.seq === null || x.seq === undefined);
          }).map((x) => String(x.id)).slice(0, 100);
        }
        // next-zero-exceptions: a posting with entries that need a newer bridge (a voucher type Tally numbers by hand,
        // vouchers[].needs), or the linked data place, is handed only to a bridge that has them: migration 248's take checks
        // it (always the four-argument take, so its check is there). A bridge that has them first takes those stuck on a
        // bridge that cannot (needsTake)
        const myVer = String(body?.version || (meB.entry as any).version || "");
        // (final review of 9c60e3a37, item 2) a cloud without 248: such postings this bridge may not take are named in p_skip
        // (as before 248); the read failing there hands nothing out this time (logged, reported), never fails open
        if (!(await has248()) && !(await skipNeeds(firm, dev, myVer, skip))) return reply(200, { ok: true, job: null });
        try { await needsTake(firm, dev, meT, myVer, true); } catch (e) { console.error("tally-ingest: postings needing a newer bridge not looked for", dev.id, String((e as Error)?.message || e).slice(0, 200)); fail("needs take", e, "posts_take", firm); }
        let { data, error } = await db.rpc("tally_post_take_for", { p_device: dev.id, p_bridge: meT, p_main: main, p_skip: skip });
        if (skip.length && error && (error.code === "PGRST202" || missingFn(String(error.message || "")))) return reply(200, { ok: true, job: null, held: skip[0] });
        // (a cloud without 242: the three-argument take, as before)
        if (!skip.length && error && (error.code === "PGRST202" || missingFn(String(error.message || "")))) ({ data, error } = await db.rpc("tally_post_take_for", { p_device: dev.id, p_bridge: meT, p_main: main }));
        if (error && (error.code === "PGRST202" || missingFn(String(error.message || "")))) ({ data, error } = main ? await db.rpc("tally_post_take", { p_device: dev.id }) : { data: [], error: null });
        if (error) throw new Error(error.message);
        const j = (data || [])[0];
        if (!j) await needsSay(firm, dev, meT, myVer);   // (words only: why such a posting still waits)
        // round 7 (F2): the ids of this posting an owner released (Not in Tally) travel with it, so the bridge sends them
        // once and does not mark them accepted from its memory of a first send; none on a cloud without migration 36b
        let released: unknown[] = [];
        // final review M1 / L2 (migrations 54, 55): handed back after this bridge's "not found": the entries to send again,
        // and only those (resend_only); the bridge sends nothing else of the posting
        const resendOnly = j && Array.isArray(j.resend_only) ? j.resend_only.filter((x: unknown) => typeof x === "string" && x).slice(0, 5000) : [];
        if (j) {
          const { data: rel, error: relErr } = await db.from("tally_post_ids").select("entry_id, fincom_id, released_at, released_by, released_why").eq("job_id", j.id).eq("released_by", "owner");
          if (!relErr) released = (rel || []).filter((r: any) => r.released_at).map((r: any) => ({ id: r.entry_id || r.fincom_id, at: r.released_at, by: r.released_by, why: r.released_why }));
        }
        // migration 55 (decision B): the checks waiting for this bridge travel with it ([] on a cloud without 55). Final review
        // M1: only those of the postings it took (or is named in); a posting with no record, only for the key's main bridge
        const checks = await checksFor(dev, meT, main);
        // migration 203 (the owner's rule: only into the linked company, by its GUID): the posting carries the linked GUID
        // stamped as it was queued (a cloud without 203: none; the bridge then waits and sends nothing, linkguid.go)
        const cg = typeof (j as any)?.company_guid === "string" ? String((j as any).company_guid).trim().toLowerCase() : "";
        // next-handover: nothing of its own: a stuck posting of another computer of the firm this bridge (2.5.33, asking with
        // handover) may take over once it proves the books in its Tally (handover_take)
        // next-any-computer: or one taken at once (nothing to prove): handed out as this bridge's posting, with what it may send
        // (only a bridge that asks with handover, 2.5.33 or later, reads that and looks in Tally before every part)
        // (review of next-any-computer, item 3) a posting moved to this bridge whose answer never reached it (it has not
        // reported on it since: seq still null, as handoverMove left it) is handed out again as the take-over it is (handover
        // {send, keep}, looked for in Tally before every part), never as an ordinary posting sent blind. A bridge that
        // cannot read that (before 2.5.33, or not asking with handover) is not handed it: it goes back in the queue
        if (j) {
          const hr = await db.from("tally_post_jobs").select(HANDOVER_COLS + ", seq").eq("id", j.id).maybeSingle();
          const hx: any = !hr.error && hr.data ? hr.data : null, hov: any = hx && hx.timing && typeof hx.timing === "object" ? hx.timing.handedOver : null;
          if (hov && hov.bridge === meT && hx.device_id === dev.id && !hov.started && (hx.seq === null || hx.seq === undefined)) {
            const fail = async (why: string) => {
              await db.from("tally_post_jobs").update({ status: "waiting", message: s500("Waiting: this posting moved to this computer, but " + why + "; asked again shortly.") }).eq("id", hx.id).eq("status", "taken").eq("device_id", dev.id).eq("taken_by", meT);
              return reply(200, { ok: true, job: null, ...(checks.length ? { checks } : {}) });
            };
            // (the pre-check above leaves such a posting waiting; this only when it was handed out regardless)
            if (!(body?.handover === true && handoverOn(body?.version || (meB.entry as any).version, meT))) return await fail("its FinCom Bridge must be 2.5.33 or later to finish it");
            const rec = await handoverRecord(firm, hx), payload = rec && await handoverPayload(hx);
            if (!rec || !payload) return await fail("FinCom could not read it just now");
            { const nd = payloadNeeds(payload); if (nd && !verAtLeast(String(body?.version || (meB.entry as any).version || ""), nd)) return await fail("its FinCom Bridge must be " + nd + " or later to finish it"); }
            const full = { ...hx, payload };
            const split = handoverSplitAny(full, rec.ids, rec.reg, await handoverCloud(firm, hx, full, rec));
            console.log("tally-ingest: a taken-over posting handed out again as a take-over", hx.id, meT, split.send.length, "to send");
            return reply(200, { ok: true, job: { ...(await handoverJob(hx, payload, split)), released }, ...(checks.length ? { checks } : {}) });
          }
        }
        let ask: any = null;
        if (!j && body?.handover === true && handoverOn(body?.version || (meB.entry as any).version, meT)) {
          let got: { ask?: any; job?: any } | null = null;
          try { got = await handoverAsk(firm, dev, meT, myVer); } catch (e) { console.error("tally-ingest: handover not looked for", dev.id, String((e as Error)?.message || e).slice(0, 200)); }
          if (got && got.job) return reply(200, { ok: true, job: got.job, ...(checks.length ? { checks } : {}) });
          ask = got && got.ask ? got.ask : null;
        }
        return reply(200, { ok: true, job: j ? { id: j.id, company: j.company, payload: j.payload, released, ...(Number.isFinite(Date.parse(String((j as any).created_at || ""))) ? { ageSec: Math.max(0, Math.floor((Date.now() - Date.parse(String((j as any).created_at))) / 1000)) } : {}), ...(/^[0-9a-z-]{1,100}$/.test(cg) ? { guid: cg } : {}), ...(resendOnly.length ? { resendOnly } : {}) } : null, ...(checks.length ? { checks } : {}), ...(ask ? { handover: ask } : {}) });
      }
      case "handover_take": {
        // next-handover: the bridge looked in its Tally for the proof's entries (FinComTag, one date at a time, the 2 s stop):
        // found [{id, guid, masterId}] (FinCom's mark, not cancelled) on the dates looked. Every gate again, the proof again
        // from what FinCom holds now, judged here (handoverJudge); the same books: the posting moves to this bridge in one
        // compare-and-set (still waiting, on the computer and bridge read, the version read), with what it may send (send)
        // and the first computer's results kept as they are (keep). Anything else: not moved, in words
        const meH = bridgeOf(dev, body, false), me = meH.id;
        if (!handoverOn(body?.version || (meH.entry as any).version, me) || !mayPost(dev, me, (meH.entry as any).user) || await changesOnly(dev, me)) return reply(403, { ok: false, notMain: true, error: "This FinCom Bridge does not take over postings." });
        const id = String(body.id || "").slice(0, 64);
        const { data: j, error: je } = await db.from("tally_post_jobs").select(HANDOVER_COLS).eq("id", id).eq("firm_id", firm).maybeSingle();
        if (je) return reply(500, { ok: false, error: "The posting could not be read; asked again later." });
        if (!j) return reply(200, { ok: false, why: "gone", error: "This posting is no longer in FinCom." });
        // review M1: a refusal of the bridge's own (before it looked: this computer has its own record of the posting, the
        // company open under another name, Tally not answering; or its own judgement of what it found) is kept on the
        // posting (timing.handoverMiss), so posts_take does not offer it the same posting again and again
        if (body?.same !== true && body?.local === true) {
          const unable = String(body?.why || "") === "unable";
          if (j.status === "waiting" && j.device_id !== dev.id) await handoverRefuse(j, me, unable ? "unable" : "local", unable ? HANDOVER_UNABLE_MS : HANDOVER_IDLE_MS, false);
          return reply(200, { ok: false, why: unable ? "unable" : "local", error: "Not taken over: this computer did not take it; asked again later." });
        }
        const gate = await handoverGate(firm, dev, me, j);
        if (gate.why) {
          await handoverNo(j, me, gate, firm);
          const words = gate.why === "behind" ? HANDOVER_REFUSED(j.company, gate.why) : gate.why === "notused" ? HANDOVER_PLACE(j.company)
            : gate.why === "owner" ? handoverAskWords(j.company, gate.needs || [], gate.place) : "Not taken over: the posting or the company changed; asked again later.";
          return reply(200, { ok: false, why: gate.why, error: words });
        }
        const rec = await handoverRecord(firm, j), payload = rec && await handoverPayload(j);
        if (!rec || !payload) return reply(500, { ok: false, error: "The posting could not be read; asked again later." });
        // next-zero-exceptions: entries that need a newer bridge (a voucher type Tally numbers by hand) are never taken over by an older one
        { const nd = payloadNeeds(payload); if (nd && !verAtLeast(String(body?.version || (meH.entry as any).version || ""), nd)) return reply(200, { ok: false, why: "version", error: "Not taken over: this posting needs FinCom Bridge " + nd + " or later on this computer." }); }
        const full = { ...j, payload }, proof = (await handoverProofFor(firm, j, full, rec, me)).proof;
        const found = (Array.isArray(body.found) ? body.found : []).slice(0, 5000).map((f: any) => ({ id: String(f?.id || "").slice(0, 200), guid: String(f?.guid || "").slice(0, 100), masterId: String(f?.masterId || "").slice(0, 30) }));
        const verdict = handoverJudge(proof, found, (Array.isArray(body.looked) ? body.looked : []).slice(0, 50).map(String));
        if (!verdict.ok) {
          // (review M1: "unable" kept too, for a shorter time: the same posting is not offered again at once)
          await handoverRefuse(j, me, verdict.why, verdict.why === "unable" ? HANDOVER_UNABLE_MS : HANDOVER_IDLE_MS, verdict.why !== "unable");
          return reply(200, { ok: false, why: verdict.why, error: verdict.why === "unable" ? "Tally was not looked at for every date; asked again later." : HANDOVER_REFUSED(j.company, verdict.why) });
        }
        // the bridge's own judgement holds too: one that did not find the same books is never handed the posting
        if (body?.same !== true) {
          await handoverRefuse(j, me, "local", HANDOVER_IDLE_MS, false);
          return reply(200, { ok: false, why: "local", error: "Not taken over: this computer did not find the same books." });
        }
        // next-any-computer: an entry the first computer sent with no answer goes too, once FinCom's read of the books has no
        // trace of it (handoverSplitAny); every entry is looked for in this Tally before every part
        const split = handoverSplitAny(full, rec.ids, rec.reg, await handoverCloud(firm, j, full, rec));
        if (!split.send.length) return reply(200, { ok: false, why: "nothing", error: "Nothing of this posting is left to send." });
        const at = await handoverMove(firm, dev, me, j, { proven: verdict.n, unconfirmed: split.unconfirmed.length, held: split.held.length }, HANDOVER_MOVED(j.company));
        if (!at) return reply(200, { ok: false, why: "changed", error: "Not taken over: the posting changed meanwhile; asked again later." });
        console.log("tally-ingest: posting handed over to another computer of the firm", j.id, me, "proven by", verdict.n, "entries;", split.send.length, "to send,", split.keep.length, "kept");
        return reply(200, { ok: true, job: await handoverJob(j, payload, split) });
      }
      case "post_ok": {
        // FinCom Bridge 2.5.15 (item 1, the owner's approval of 13-Nov-2026): asked by the bridge before it sends each part of
        // a posting it took from this queue to Tally. Read only: is the posting still this bridge's, and not stopped,
        // cancelled or settled? {ok, post: true} or {ok, post: false, stop: code, error: words}. The bridge sends nothing
        // when told post: false, and reports as usual (posts_update: stored, stamped, then told to stop). With no answer
        // within 3 s it posts what it holds (the owner's decision: "Then go ahead"), so (the fifth review, B1) the whole
        // answer is given within POST_OK_MS (1.8 s) of the request's start, each read below cut at what is left: anything not
        // had in time, or not had at all, is answered post: false (POST_OK_UNSURE), never allowed. Such a refusal before any
        // part was sent puts the posting back for this bridge at once (posts_update, on the bridge's report)
        const meOB = bridgeOf(dev, body, false), meO = meOB.id;
        const no = (stop: string, error: string) => reply(200, { ok: true, post: false, stop, error });
        // a read of the database cut at what is left of the budget (an abort or a throw: an error, as any other)
        const inTime = (qb: any): Promise<any> => postOkInTime(postOkLeft, qb);
        if (!mayPost(dev, meO, (meOB.entry as any).user)) return no("notMain", "Another bridge of the same Windows user is the main bridge on this computer now (chosen in FinCom); this one does not post.");
        // (next-fix-postok) the two reads asked beside the binding, above (the same reads, the same bridge and posting)
        const co: any = await (postOkPre ? postOkPre.co : inTime(db.from("tally_bridge_prefs").select("changes_only").eq("device_id", dev.id).eq("bridge_id", meO).maybeSingle()));
        if (co.error && !missingRel(co.error)) { console.error("tally-ingest: post_ok changes only not read", dev.id, String(co.error.message || "").slice(0, 200)); return postOkUnsure(); }
        if (!co.error && co.data?.changes_only === true) return no("notMain", CHANGES_ONLY);
        const id = String(body.id || "").slice(0, 64);
        let q: any = await (postOkPre ? postOkPre.q : inTime(db.from("tally_post_jobs").select("status, checking, stop_reason, taken_by, target_bridge, resend_only, firm_id, client_id, company, company_guid, updated_at").eq("id", id).eq("device_id", dev.id).maybeSingle()));
        // a cloud without 203 (company_guid): read without it; without 174 (stop_reason) or 54 (target_bridge, resend_only): without them
        if (q.error && /company_guid/.test(String(q.error.message || ""))) q = await inTime(db.from("tally_post_jobs").select("status, checking, stop_reason, taken_by, target_bridge, resend_only").eq("id", id).eq("device_id", dev.id).maybeSingle());
        if (q.error && /stop_reason|taken_by|target_bridge|resend_only/.test(String(q.error.message || ""))) q = await inTime(db.from("tally_post_jobs").select("status, checking").eq("id", id).eq("device_id", dev.id).maybeSingle());
        if (q.error) { console.error("tally-ingest: post_ok posting not read", id, String(q.error.message || "").slice(0, 200)); return postOkUnsure(); }
        const j = q.data;
        if (!j) return no("gone", (await handoverMovedWords(id, firm, dev.id, inTime).catch(() => "")) || "This posting is no longer in FinCom.");
        if (j.status === "cancelled") return no("cancelled", "This posting was cancelled in FinCom.");
        if (j.stop_reason) return no("stopped", String(j.stop_reason).slice(0, 400));
        if (["done", "failed"].includes(j.status) && !j.checking) return no("settled", "This posting is settled in FinCom (" + j.status + ").");
        // (review L2) held for checking (done, checking): an owner may release or post it again meanwhile: nothing more is
        // sent, unless it was handed back to send some entries again (resend_only)
        if (j.status === "done" && j.checking && !(Array.isArray(j.resend_only) && j.resend_only.length)) return no("checking", "This posting is held for checking in FinCom; nothing more is sent until an owner settles it.");
        if ((j.target_bridge && j.target_bridge !== meO) || (j.taken_by && /^go-/.test(String(j.taken_by)) && j.taken_by !== meO)) return no("notYours", "This posting was taken by another FinCom Bridge; only that bridge may post it.");
        // next-handover (re-review 2): waiting in the queue for this bridge, unchanged for the take-over's time: taken again
        // first (posts_take moves its version on), never sent on from what this bridge holds
        if (j.status === "waiting" && j.taken_by === meO && Date.parse(String(j.updated_at || "")) <= Date.now() - HANDOVER_IDLE_MS) return no("retake", POST_OK_IDLE);
        // migration 200 (never twice): a posting with a re-send list whose entries were released but not handed back yet (held
        // for checking), or one of them posted again in another posting since: nothing more is sent. (The fourth and fifth
        // reviews) its answer not had (an error, no such function, not within the budget): refused, never allowed
        if (Array.isArray(j.resend_only) && j.resend_only.length) {
          const r: any = await inTime(db.rpc("tally_post_resend_ok", { p_job: id }));
          const why: unknown = r.data, wErr: any = r.error;
          if (wErr) {
            console.error("tally-ingest: post_ok tally_post_resend_ok", id, String(wErr?.message || wErr).slice(0, 200));
            return postOkUnsure();
          }
          if (typeof why === "string" && why) return no("checking", why.slice(0, 400));
        }
        // migration 203 (the owner's rule: only into the linked company, by its GUID): the posting stamped with the linked GUID
        // while the client's link now names another (or none): nothing more is sent (203's tally_post_job_blocked words);
        // the link's GUID not had in time: refused, never allowed
        if (j.company_guid) {
          const g: any = await inTime(db.rpc("tally_post_link_guid", { p_firm: j.firm_id, p_client: j.client_id, p_company: j.company }));
          if (g.error) { console.error("tally-ingest: post_ok tally_post_link_guid", id, String(g.error?.message || g.error).slice(0, 200)); return postOkUnsure(); }
          const now = String(g.data || "").trim().toLowerCase();
          if (now !== String(j.company_guid).trim().toLowerCase()) return no("stopped", now ? POST_LINKED_ELSEWHERE : POST_LINK_GONE);
        }
        return reply(200, { ok: true, post: true });
      }
      case "post_check": {
        // migration 55 (decision B): the bridge looked in Tally for an entry of an uncertain posting ("Not in Tally - post
        // again"): found (the voucher found), notseen (not in that company on that day) or unable (Tally not asked). The
        // database decides; it never releases on a report (a member confirms "not there" after looking)
        const meCB = bridgeOf(dev, body, false), meC = meCB.id;
        if (!mayPost(dev, meC, (meCB.entry as any).user)) return reply(403, { ok: false, notMain: true, error: "Another bridge of the same Windows user is the main bridge on this computer now (chosen in FinCom); this one reads only and does not post." });
        if (await changesOnly(dev, meC)) return reply(403, { ok: false, notMain: true, changesOnly: true, error: CHANGES_ONLY });
        const result = String(body.result || "");
        // the owner's rule (a duplicate entry must never be possible from this button): notseen (Tally answered for that
        // company and has no such voucher on that day) never releases; only a member's confirm does (the database).
        // "notfound" (an earlier word) is taken as notseen
        if (!["found", "notseen", "notfound", "unable"].includes(result)) return reply(400, { ok: false, error: "The check's result is found, notseen or unable." });
        const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
        // final review M1: the database answers only the bridge that took the posting (or is named in it); p_main (the
        // key's main bridge) counts only for a posting with no record of its bridge
        const { data, error } = await db.rpc("tally_post_check_report", { p_check: Math.max(0, Math.floor(Number(body.check) || 0)), p_device: dev.id, p_bridge: meC, p_main: isMain(dev, meC),
          p_company: s(body.company, 200), p_result: result, p_vch: s(body.vch, 60), p_master: s(body.master, 30), p_words: s(body.words, 500) });
        if (error) return (error.code === "PGRST202" || missingFn(String(error.message || ""))) ? reply(409, { ok: false, error: "FinCom's cloud is not ready for this yet (migration 55)." }) : reply(500, { ok: false, error: error.message });
        // migration 200: the posting settled by this evidence at once; released and handed back (resent): the bridge takes
        // it again at once (postcheck.go reads resent), as after a member's confirm
        const cr: any = data;
        if (cr && cr.job && ["found", "notseen"].includes(String(cr.state || ""))) {
          const se = await settleItself(String(cr.job), "post_check");
          if (se && se.register === true) await registerCall("tally_post_register_apply", { p_job: String(cr.job) }, "post_check");
          if (se && se.resent === true) return reply(200, { ...cr, resent: true, settled: String(se.status || "") });
        }
        return reply(200, data);
      }
      case "posts_update": {
        const meUB = bridgeOf(dev, body, false), meU = meUB.id;
        // (third review MED 2, migration 174) a bridge that may no longer post (not the main one now) is refused as before,
        // but only after this report's acceptances are stamped (below: a posting of this firm, its own ids), so a Cancel and a
        // new posting never send again what Tally took
        let refused: Response | null = null;
        if (!mayPost(dev, meU, (meUB.entry as any).user)) refused = reply(403, { ok: false, notMain: true, error: "Another bridge of the same Windows user is the main bridge on this computer now (chosen in FinCom); this one reads only and does not post." });
        // migration 54: a posting for another bridge is never reported by this one (a cloud without the column: as before).
        // A bridge switched to changes only still reports a posting it took before the switch
        if (!refused) {
          const { data: tj, error: te } = await db.from("tally_post_jobs").select("target_bridge").eq("id", String(body.id || "")).eq("device_id", dev.id).maybeSingle();
          if (te && !missingRel(te)) { fail("posts_update_target", te, "posts_update"); console.error("tally-ingest: posts_update target check not read", dev.id, String(body.id || "").slice(0, 60), String(te.message || "").slice(0, 200)); }     // 2.3.1: logged
          // second review M3: answered after this report's acceptances are stamped (below), never before
          if (!te && tj?.target_bridge && tj.target_bridge !== meU) refused = reply(403, { ok: false, error: "This posting is for another bridge on this computer; this one does not report it." });
        }
        // FinCom Bridge 2.5.15 (review L3): post_ok's own rule: a posting another FinCom Bridge took (taken_by) is never
        // reported by this one; answered cancelled (after this report's acceptances are stamped, below), so this bridge
        // stops its copy. A cloud without the column: as before
        if (!refused) {
          const { data: tk, error: tke } = await db.from("tally_post_jobs").select("taken_by").eq("id", String(body.id || "")).eq("device_id", dev.id).maybeSingle();
          if (!tke && tk?.taken_by && /^go-/.test(String(tk.taken_by)) && tk.taken_by !== meU) refused = reply(200, { ok: false, cancelled: true, notYours: true, error: "This posting was taken by another FinCom Bridge; only that bridge may post it." });
        }
        const st = ["taken", "running", "done", "failed"].includes(body.status) ? body.status : "running";
        // next-any-computer (re-review 1): a posting this bridge took over that it could not start (newPostJob's refusal: no
        // result) is NEVER put back to the computer it came from (that one's own record never looks in Tally, and this
        // bridge may have sent part of it before it went quiet). Kept with this bridge, never stored "failed":
        //   - "already has its own record" and this bridge is not one of the posting's plain holders (handedOver.plain): its
        //     record is the take-over's own (it keeps the handover payload, looks in Tally first): handed out plainly from
        //     now on (handedOver.started), so it resumes that record;
        //   - anything else (posting switched off there; or its record is the posting's own ordinary one): held from this
        //     bridge for 30 minutes (handedOver.refused, handoverMiss), not handed to it meanwhile; it cannot post it, so
        //     another computer of the firm with the company open may take it over (looking in Tally first)
        if (!refused && st === "failed" && /^The Tally computer could not start this posting: /.test(String(body.message || "")) && !(Array.isArray(body.results) && body.results.length)) {
          const { data: hj } = await db.from("tally_post_jobs").select("id, status, taken_by, timing, row_version, seq, company").eq("id", String(body.id || "")).eq("device_id", dev.id).maybeSingle();
          const ho: any = hj && hj.timing && typeof hj.timing === "object" ? hj.timing.handedOver : null;
          if (hj && hj.status === "taken" && hj.taken_by === meU && ho && ho.bridge === meU) {
            const own = /already has its own record of this posting/.test(String(body.message || ""));
            const plainHolder = Array.isArray(ho.plain) && ho.plain.map(String).includes(meU);
            const until = Date.now() + HANDOVER_IDLE_MS;
            const why = String(body.message).slice(49, 300);
            const set: Record<string, unknown> = own && !plainHolder
              ? { status: "waiting", timing: { ...hj.timing, handedOver: { ...ho, started: true } }, message: s500("Waiting: the computer it moved to carries on from its own record of it (it looks in Tally before each part).") }
              : { status: "waiting", timing: withMiss({ ...hj.timing, handedOver: { ...ho, refused: { bridge: meU, until: new Date(until).toISOString(), why } } }, meU, until),
                  message: s500("Not posted yet: the computer it moved to could not start it (" + why + "). Fix that there, or open " + String(hj.company || "the company") + " in Tally on another computer of the firm with FinCom Bridge: it takes it over, looking in Tally first.") };
            let q = db.from("tally_post_jobs").update(set).eq("id", hj.id).eq("status", "taken").eq("device_id", dev.id).eq("taken_by", meU);
            if (typeof hj.row_version === "number") q = q.eq("row_version", hj.row_version);
            const { data: pd, error: pe } = await q.select("id");
            if (!pe && Array.isArray(pd) && pd.length) { console.log("tally-ingest: a taken-over posting not started there:", own && !plainHolder ? "carries on from its own record" : "held from that bridge", hj.id, meU); return reply(200, { ok: true, putBack: true, ...(own && !plainHolder ? { resume: true } : { held: true }) }); }
          }
        }
        const s = (v: unknown, n: number) => typeof v === "string" ? v.slice(0, n) : "";
        const int = (v: unknown, max: number) => Math.max(0, Math.min(max, Math.floor(Number(v)) || 0));
        const secs = (v: unknown) => Math.max(0, Math.min(86400 * 30, Math.round((Number(v) || 0) * 1000) / 1000));
        const REPLY_KEYS = ["byReply", "vchId", "batchEnd", "batchN", "needsReview", "exceptions", "ignored", "errors", "lineError", "company", "sentAt", "secondsReq", "alreadySent"];
        // the review of 2.1.8 (finding 8): the bridge's lineError is an array of Tally's LINEERROR texts: at most 5, each cut to 200; a lone text is one
        const lineErrs = (v: unknown) => (Array.isArray(v) ? v : typeof v === "string" ? [v] : []).filter((x) => typeof x === "string" && x).slice(0, 5).map((x) => String(x).slice(0, 200));
        const results = (Array.isArray(body.results) ? body.results : []).slice(0, POST_MAX).map((r: any) => ({ id: s(r?.id, 200), ok: !!r?.ok, verified: r?.verified === true ? true : r?.verified === false ? false : null,
          message: s(r?.message, 1000), vchNumber: s(r?.vchNumber, 60), vchType: s(r?.vchType, 100), guid: s(r?.guid, 100), masterId: s(r?.masterId, 30), vchDate: s(r?.vchDate, 8),
          optional: !!r?.optional, alreadyThere: !!r?.alreadyThere, kind: s(r?.kind, 10), state: s(r?.state, 12), reason: s(r?.reason, 500),
          // bridge 2.1.4: Tally checked for the same party, bill no., date and amount at the moment of posting: already
          // there (with its voucher), or the check could not be made (nothing posted)
          already: !!r?.already, checkFailed: !!r?.checkFailed, vchNo: s(r?.vchNo, 60),
          // rebuilt 2.1.4: sent when Tally stopped answering and being looked for by its FinCom id (state "unknown":
          // "Checking whether it reached Tally"); its FinCom id already in Tally; the company's GUID not the one held
          outcomeUnknown: !!r?.outcomeUnknown, sameId: !!r?.sameId, guidMismatch: !!r?.guidMismatch,
          // bridge 2.1.6 (round 5): Tally replied CREATED / ALTERED with a voucher id (lastVchId) but the entry is not
          // confirmed yet: ok false, accepted true, state unknown. Only a confirmed entry has ok true
          accepted: !!r?.accepted, lastVchId: s(r?.lastVchId, 30), acceptedAt: s(r?.acceptedAt, 40),
          // bridge 2.1.5 (round 7): an entry of a partly made batch not found yet by its tag: held, never sent again, looked for
          held: !!r?.held,
          // the 2.1.5 bridge's counts of Tally's reply, and the company Tally put the entry into when not the one asked
          created: Math.max(0, Math.floor(Number(r?.created) || 0)), altered: Math.max(0, Math.floor(Number(r?.altered) || 0)), wrongCompany: s(r?.wrongCompany, 200),
          // round 11 bridge: a plain refusal (PostOnly: this computer posts to one company only): never an acceptance, the id released
          refused: !!r?.refused, postOnly: !!r?.postOnly,
          // bridge 2.5.31 (next-auto-finish, review of 4aaba78a6): Tally set it aside in its Import Exceptions (parked), the
          // number the bridge gave it (numberGiven) and why it gave none (numberWhy): kept, FinCom's resend rule reads them.
          // (third review M2) kept only when the bridge sent them (never false for a key it did not send), and the posting
          // bridge's version on each result (bridgeVer): migration 234, the bank page and payroll read "older than 2.5.31" from it
          ...(r?.parked === true ? { parked: true } : {}), ...(r?.numberGiven === true || r?.numberGiven === 1 || r?.numberGiven === "true" ? { numberGiven: true } : {}),
          ...(typeof r?.numberWhy === "string" && r.numberWhy.trim() ? { numberWhy: s(r.numberWhy, 300) } : {}),
          // bridge 2.5.34: how Tally numbers the entry's voucher type as the bridge read it for that send (numberMethod), kept only when sent
          ...(typeof r?.numberMethod === "string" && r.numberMethod.trim() ? { numberMethod: s(r.numberMethod, 60) } : {}),
          // bridge 2.5.34 (re-review F2): held back by the bridge, never sent to Tally (a number no read of Tally gives): kept only when sent
          ...(r?.notSent === true ? { notSent: true } : {}),
          ...(typeof body?.version === "string" && /^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(body.version) ? { bridgeVer: body.version } : {}),
          // 2.1.8 (round 15, migration 43): posting by Tally's reply: byReply (ok decided by the reply's counts), vchId (Tally's
          // exact voucher id when the request held this voucher alone), batchEnd / batchN (the request's LASTVCHID and size),
          // needsReview (Tally created something with exceptions, or nothing), the reply's counts, the line in error, the
          // company Tally answered for, when it was sent and how long the request took. Kept only when the bridge sends them
          ...(REPLY_KEYS.some((k) => r && typeof r === "object" && k in r) ? { byReply: !!r?.byReply, vchId: s(r?.vchId, 30), batchEnd: s(r?.batchEnd, 30), batchN: int(r?.batchN, 500), needsReview: !!r?.needsReview,
            exceptions: int(r?.exceptions, 1e6), ignored: int(r?.ignored, 1e6), errors: int(r?.errors, 1e6), lineError: lineErrs(r?.lineError), company: s(r?.company, 200), sentAt: s(r?.sentAt, 40), secondsReq: secs(r?.secondsReq),
            // the review of 2.1.8 (finding 5): this computer sent the entry before (its own record): a refusal that is an acceptance, kept locked
            alreadySent: !!r?.alreadySent } : {}),
          // next-fix-linkedguid: where it went, the Tally port and the company's name there (the bridge sends both); Tally
          // created nothing of its request (refusedByTally: failed in Tally's words, never needs review)
          ...(r && typeof r === "object" && "port" in r ? { port: int(r?.port, 65535), company: s(r?.company, 200), refusedByTally: !!r?.refusedByTally } : {}) }));
        // next-no-exceptions: each entry that did not go in carries why, as one stable code (server/_shared/postreasons.js:
        // Refused / Held in Import Exceptions / Stuck waiting and the exact cause), the same the page and the register use
        // next-zero-exceptions (item 3): one entry's exception never marks its batch-mates as set aside (_shared/batchattr.js)
        { const un = attributeBatch(results); if (un) console.log("tally-ingest posts_update: entries of a part Tally made only partly not counted as set aside", String(body.id || "").slice(0, 64), un); }
        results.forEach((x: any) => { if (!x.ok && x.kind !== "master" && (x.message || x.reason || (x.lineError || []).length)) x.sub = postSub(x); });
        // 2.1.8: the bridge's request timings of the posting, for tally_post_jobs.timing (migration 43; dropped on an older cloud)
        const reqs = Array.isArray(body.reqs) ? body.reqs.slice(0, 1000).map((x: any) => ({ n: int(x?.n, 500), seconds: secs(x?.seconds), created: int(x?.created, 1e6), altered: int(x?.altered, 1e6), exceptions: int(x?.exceptions, 1e6), ignored: int(x?.ignored, 1e6), lastVchId: s(x?.lastVchId, 30) })) : null;
        // FinCom Bridge 2.5.15 (item 1): the parts it sent while this cloud could not be reached (its check before each part
        // had no answer in 3 s: the owner's "Then go ahead"), kept with the timing and logged
        const offlineSends = int(body.offlineSends, 1e6);
        // next-fix-linkedguid: the port and the company (its name in Tally, the GUID it was posted by, and where that GUID
        // came from: fincom / computer) the bridge posts to, kept with the timing
        const where = int(body.port, 65535) || body.tallyCompany ? { port: int(body.port, 65535), tallyCompany: s(body.tallyCompany, 200), companyGuid: s(body.companyGuid, 100), guidFrom: s(body.guidFrom, 10) } : null;
        const timing = reqs || body.secondsTotal !== undefined || offlineSends || where ? { reqs: reqs || [], secondsTotal: secs(body.secondsTotal), ...(offlineSends ? { offlineSends } : {}), ...(where ? { where } : {}) } : null;
        if (offlineSends) console.log("tally-ingest posts_update: parts sent while FinCom's cloud could not be reached", String(body.id || "").slice(0, 64), offlineSends);
        // 02-Oct-2026: each entry's state as the bridge sees it (waiting / sending / sent / in_tally / failed, with why)
        // notfound (migration 37): checked and not in Tally; posted / needs_review (bridge 2.1.8, by Tally's reply; the review's finding 3)
        const STATES = ["waiting", "sending", "sent", "in_tally", "failed", "unknown", "notfound", "posted", "needs_review"];
        const items = Array.isArray(body.items) ? body.items.slice(0, POST_MAX).map((x: any) => ({ id: s(x?.id, 200), kind: s(x?.kind, 10),
          state: STATES.includes(x?.state) ? x.state : "waiting", reason: s(x?.reason, 500),
          // bridge 2.1.4: a failed item that was not posted because the same bill is in Tally (with its voucher), or
          // because Tally could not be checked first
          ...(x?.already ? { already: true, guid: s(x?.guid, 100), vchNo: s(x?.vchNo, 60), vchDate: s(x?.vchDate, 8) } : {}), ...(x?.checkFailed ? { checkFailed: true } : {}),
          ...(x?.outcomeUnknown ? { outcomeUnknown: true } : {}), ...(x?.postOnly ? { postOnly: true, refused: true } : {}) })) : null;
        // a posting cancelled in FinCom, or gone: the bridge is told, and stops waiting for Tally
        const id = String(body.id || "");
        // migration 174 (item 3): the posting's version (row_version, moved on by every update of the row) is read with it,
        // and the final write below is a compare-and-set on it: an owner's settlement made while this report was being
        // worked on is never written over; a lost race reads the posting again and merges again. With it: stop_reason (174,
        // item 2: posting into Tally stopped for the client while its bridge held the posting), taken_by / taken_at and
        // resend_only (a posting back in the queue its own bridge reports on). A cloud without 174: read and written as before
        const readCur = async () => {
          let q = await db.from("tally_post_jobs").select("status, checking, seq, results, items, row_version, stop_reason, taken_by, taken_at, resend_only, message, timing").eq("id", id).eq("device_id", dev.id).maybeSingle();
          // (next-post-resume-2: message and timing, for the pauses; a cloud without timing: read without them, as before)
          if (q.error && /timing/.test(q.error.message)) q = await db.from("tally_post_jobs").select("status, checking, seq, results, items, row_version, stop_reason, taken_by, taken_at, resend_only").eq("id", id).eq("device_id", dev.id).maybeSingle();
          if (q.error && /row_version|stop_reason/.test(q.error.message)) q = await db.from("tally_post_jobs").select("status, checking, seq, results, items").eq("id", id).eq("device_id", dev.id).maybeSingle();
          // seq (migration 36b) may be missing on an older cloud: read without it then
          if (q.error && /seq/.test(q.error.message)) q = await db.from("tally_post_jobs").select("status, checking, results, items").eq("id", id).eq("device_id", dev.id).maybeSingle();
          return q.data;
        };
        let cur: any = await readCur();
        // round 7 (F4, H1): an update never goes back in time. The bridge numbers its updates per posting (seq): a lower
        // one is late and ignored. A posting finished (done or failed, nothing being checked) takes no bridge update at
        // all: what is there (an owner's settlement among it) stands
        const seq = body.seq === undefined || body.seq === null || !Number.isFinite(Number(body.seq)) ? null : Math.floor(Number(body.seq));
        // the answers that end a report with nothing written (asked again after a lost race, on the posting read again)
        const endNow = (c: any) => {
          if (!c) return reply(200, { ok: false, gone: true, error: "This posting is no longer in FinCom." });
          if (c.status === "cancelled") { pauseNote(dev.id, meU, id, false); return reply(200, { ok: false, cancelled: true, error: "This posting was cancelled in FinCom." }); }
          if (seq !== null && typeof c.seq === "number" && seq < c.seq) return reply(200, { ok: true, stale: true, seq: c.seq });
          // next-fix-first-read (07-Nov-2026, staging): ... and cancelled too, so the bridge stops its own copy (bridge 2.5.5
          // stops a job only on cancelled or gone). A posting failed here ("did not finish after 5 tries") lived on in the
          // computer, resumed by itself and waiting for Tally, and held that computer's ledger read behind it. Nothing of
          // the row changes: a done posting stays done, its results as they are (the bridge's cancel leaves a done job done)
          if (["done", "failed"].includes(c.status) && !c.checking) return reply(200, { ok: true, stale: true, settled: true, status: c.status, cancelled: true });
          // migration 174: a posting handed back to send some entries again (resend_only, a check's "not in Tally") takes no
          // report of the copy before it (its acceptances are stamped above all the same); it is taken again by posts_take.
          // (A posting another bridge took cannot be reported here: the target check above refuses it)
          // (second review M1) only while it has not been taken since (taken_at empty, as the hand-back leaves it); taken
          // and put back after that: a requeued posting of this bridge, taken back below
          if (c.status === "waiting" && Array.isArray(c.resend_only) && c.resend_only.length && !c.taken_at) return reply(200, { ok: true, stale: true, status: "waiting", handedBack: true });
          return null;
        };
        // 03-Oct-2026 (round 4): an entry Tally accepted is never stored as failed. An acceptance is ok, accepted (bridge
        // 2.1.6), a voucher id (lastVchId) / voucher number / master id / GUID, or CREATED / ALTERED with a voucher id in
        // Tally's words ("CREATED 0" is not one). The fault of the day: Tally replied CREATED with LASTVCHID 26298, the
        // bridge reported the posting failed, and the sync freed the id (a duplicate risk). Here: the id of EVERY accepted
        // entry is stamped accepted_at on tally_post_ids (migration 36b: the sync then never frees it; before it, the
        // function is missing and the stamp is skipped) and never released; and, per entry (round 5, C2), an accepted
        // entry not confirmed (verified not true, its state neither in_tally nor sent) is stored unknown (checking) and
        // holds the posting open: stored 'done' with checking = true, never failed while such an entry is in it, and
        // NEVER 'running' or 'taken' (the real-books fault of 03-Oct, job 3b03cc5e: parked 'running', tally_post_requeue
        // moved it back to 'waiting' after 30 minutes and the bridge sent it again: a second copy in Tally. The requeue
        // never looks at 'done'; the app treats a job with checking as still going on). A verified entry holds nothing:
        // a posting with one verified and one plainly refused entry is failed, as before.
        const fid = postFid;
        // Tally's words with a voucher id, or the 2.1.5 bridge's own ("Tally replied 'created', but the entry cannot be
        // found in '…'": that build sent no voucher id; it is the build on NWS144)
        const acceptedMsg = postAcceptedMsg;
        // 2.1.8: a needsReview result WITHOUT accepted (Tally created nothing) is never an acceptance, whatever its counts or words
        // (finding 5) an alreadySent refusal (this computer sent the entry before, on its own record) is an acceptance: locked, never released
        const acceptedRes = postAcceptedRes;
        const accepted = new Set<string>(results.filter((r: any) => r.id && acceptedRes(r)).map((r: any) => fid(r.id)));
        // the voucher id to stamp: the exact one (vchId); lastVchId only when the result is not an entry of a batch (finding 4: the
        // bridge puts the request's LASTVCHID on every entry of a batch, and a batch end is never an entry's voucher id); an
        // alreadySent refusal gives vchId alone, and only when its request held one voucher (never an inferred id)
        const batchN = postBatchN;
        const vchOf = postVchOf;
        if (items) for (const x of items as any[]) if (x.id && !x.postOnly && (x.state === "failed" || x.state === "notfound") && acceptedMsg(x.reason)) accepted.add(fid(x.id));
        // the accepted entries not confirmed: the ones that hold the posting
        // migration 199: each entry's result and item found once (a .find per entry was 20,000 x 20,000 on a big posting)
        const itemBy = firstByFid((items || []) as any[]), resBy = firstByFid(results as any[]);
        const itemOf = (a: string) => itemBy.get(a), resOf = (a: string) => resBy.get(a);
        const unconfirmed = new Set<string>();
        for (const a of accepted) {
          const r0 = resOf(a), x0 = itemOf(a);
          // 2.1.8: an entry posted by Tally's reply (byReply + ok) is taken: it never holds the posting open (tally_post_result_taken, migration 43)
          // (finding 5) an alreadySent refusal holds nothing open and is never rewritten as being checked: it is kept as it came
          const confirmed = (r0 && r0.verified === true) || (r0 && r0.byReply === true && r0.ok === true) || (r0 && r0.alreadySent === true) || ["in_tally", "sent"].includes(String((r0 && r0.state) || "")) || ["in_tally", "sent"].includes(String((x0 && x0.state) || ""));
          if (!confirmed) unconfirmed.add(a);
        }
        let heldOpen = false;
        if (unconfirmed.size) {
          // L4: Tally created it in another company: the voucher IS in Tally (held, never sent again), the words say so
          const wrong = (r: any) => r && r.wrongCompany ? "Tally created it in " + r.wrongCompany + " instead; an owner marks it posted or releases it" : "";
          for (const r of results as any[]) if (unconfirmed.has(fid(r.id)) && !r.ok) { r.state = "unknown"; r.outcomeUnknown = true; r.reason = s(wrong(r) || r.reason || "Tally accepted it; being checked", 500); if (wrong(r)) r.message = s(wrong(r) + ". " + r.message, 1000); }
          if (items) for (const x of items as any[]) if (unconfirmed.has(fid(x.id)) && (x.state === "failed" || x.state === "notfound")) {
            const w = wrong(resOf(fid(x.id)));
            x.state = "unknown"; x.reason = s(w || "Tally accepted it (" + (x.reason || "the bridge reported it failed") + "); being checked", 500); x.outcomeUnknown = true; }
          heldOpen = st === "failed";
        }
        // H1: an owner's settlement of an entry (Mark posted, Not in Tally: byOwner on the result and item, migration 36b)
        // is never written over by the bridge: per entry id, the owner's stands, and one the bridge no longer names stays
        // (R1) unless the bridge's entry is newer than the owner's stamp (byOwnerAt): the bridge sent the entry once more
        // after the owner's release and reports what Tally said now (its acceptedAt, or the report's updatedAt)
        // (the sixth review) and FinCom's own settlement by itself (200/202: byItself, "In Tally" found by FinCom's read-back
        // or recheck, or "needs review"): it stands unless Tally accepted the entry again after it (the bridge's acceptedAt
        // newer than byItselfAt); the bridge's kept result of an entry it never sent again ("sent, no answer") never undoes it
        const ownerOf = (list: any[]) => (Array.isArray(list) ? list : []).filter((x) => x && (x.byOwner === true || x.byItself === true) && x.id);
        const when = (v: unknown) => { const t = Date.parse(String(v || "")); return Number.isFinite(t) ? t : 0; };
        const bridgeAt = (x: any) => when(x && x.acceptedAt) || when(body.updatedAt);
        const newer = (x: any, o: any) => o.byOwner === true ? !!bridgeAt(x) && bridgeAt(x) > when(o.byOwnerAt) : when(x && x.acceptedAt) > when(o.byItselfAt);
        const merge = (mine: any[], theirs: any[]) => {
          const by = new Map(theirs.map((x) => [fid(x.id), x]));
          const out = mine.map((x) => { const o = by.get(fid(x.id)); return o && !newer(x, o) ? o : x; });
          const mineIds = new Set(mine.map((m) => fid(m.id)));
          for (const x of theirs) if (!mineIds.has(fid(x.id))) out.push(x);
          return out;
        };
        // the row to write, from the posting as read (cur): merged with the owner's settlements and the entries kept; built
        // again on the posting read again after a lost race (migration 174)
        const build = async (cur: any) => {
        let mergedResults = merge(results as any[], ownerOf(cur.results)), mergedItems = items ? merge(items as any[], ownerOf(cur.items)) : null;
        // final review M1 / L2: a posting handed back to send only some entries again (resend_only): the bridge reports those;
        // every other entry's result stands as it was (never rewritten as missing)
        {
          const { data: ro, error: roErr } = await db.from("tally_post_jobs").select("resend_only").eq("id", id).eq("device_id", dev.id).maybeSingle();
          if (!roErr && Array.isArray(ro?.resend_only) && ro.resend_only.length) {
            const keepOld = (mine: any[], old: any[]) => { const ids = new Set(mine.map((m) => fid(m.id))); return mine.concat((Array.isArray(old) ? old : []).filter((x) => x && x.id && !ids.has(fid(x.id)))); };
            mergedResults = keepOld(mergedResults, cur.results);
            if (mergedItems) mergedItems = keepOld(mergedItems, cur.items);
          }
        }
        let stale = false;
        // the review of 2.1.8 (finding 2, the cloud half): a 'failed' update that carries an entry sent with no answer from Tally
        // (outcomeUnknown, or sent / state sent, not ok) is stored done: the posting never goes to 'failed' while an entry may be
        // in Tally (tally_post_ids_sync would free its id, and Post again could double it). The bridge sends done too
        const noAnswer = st === "failed" && (results as any[]).some((r) => !r.ok && (r.outcomeUnknown === true || r.sent === true || r.state === "sent") && !accepted.has(fid(r.id)));
        let status = heldOpen || noAnswer ? "done" : st;
        // done or failed never goes back to running or taken (a late update of the bridge while the posting is being checked)
        let checking = heldOpen || !!body.checking;
        // (R2) a posting held for checking (done + checking) keeps that while the bridge is still sending running updates
        if (["done", "failed"].includes(cur.status) && ["running", "taken"].includes(status)) { status = cur.status; stale = true; checking = !!cur.checking; }
        const row: Record<string, unknown> = { status, done: Math.max(0, Math.floor(Number(body.done) || 0)), message: s(body.message, 500), results: mergedResults, checking, updated_at: new Date().toISOString() };
        if (heldOpen) row.message = s("Posted, not yet confirmed: Tally accepted " + unconfirmed.size + (unconfirmed.size === 1 ? " entry" : " entries") + " the bridge reported failed; held for checking, not posted again. " + s(body.message, 300), 500);
        if (mergedItems) row.items = mergedItems;
        if (seq !== null) row.seq = seq;
        // next-post-resume-2: the pauses in a row (posts_update below) kept with the timing the bridge reports
        const pz = cur && cur.timing && typeof cur.timing === "object" && typeof cur.timing.pauses === "number" ? { pauses: cur.timing.pauses, pauseDone: cur.timing.pauseDone, pauseSeq: cur.timing.pauseSeq } : null;
        // next-handover: the move to another computer of the firm stays with the timing (the Post page says so)
        // (review of 8880c3ee6: and the owner's ask and word, and the refusals kept, while it waits)
        // (re-review 1) the owner's ask and word are dropped: this report is the posting's own bridge's (this computer), back
        const ho = cur && cur.timing && typeof cur.timing === "object" && ["handedOver", "handoverMiss"].some((k) => cur.timing[k])
          ? Object.fromEntries(["handedOver", "handoverMiss"].filter((k) => cur.timing[k]).map((k) => [k, cur.timing[k]])) : null;
        if (timing) row.timing = pz || ho ? { ...timing, ...(pz || {}), ...(ho || {}) } : timing;
        else if (cur && cur.timing && typeof cur.timing === "object" && (cur.timing.handoverNeed || cur.timing.handoverOk)) row.timing = withoutOwnerWord(cur.timing);
        return { row, status, stale };
        };
        // F3: the posting's ids read once; only an id not yet stamped is stamped, only one not yet released is released
        // (the bridge reports every few seconds). Not readable (an older cloud): every one, as before
        let known: any[] | null = null;
        if (accepted.size || (items || []).some((x: any) => x.state === "failed" || x.state === "notfound") || (results as any[]).some((r) => r.needsReview)) {
          // migration 199: read in pages of 1000 (PostgREST answers 1000 rows at most: a posting of more had its later ids
          // stamped again on every report)
          let all: any[] = [], idErr: any = null;
          for (let from = 0; from < 100000; from += 1000) {
            const { data: page, error } = await db.from("tally_post_ids").select("fincom_id, entry_id, accepted_at, released_at").eq("job_id", id).order("fincom_id").range(from, from + 999);
            if (error) { idErr = error; break; }
            const rows = page || [];
            all = all.concat(rows);
            if (rows.length < 1000 || (from > 0 && rows.length && all.length > from + 1000)) break;   // the last page (or a store that ignores the range: all at once)
          }
          if (!idErr) known = all;
        }
        // migration 199: the first id row named by either spelling, found once
        const rowBy = new Map<string, any>();
        for (const r of known || []) for (const k of [fid(r.fincom_id), fid(r.entry_id)]) if (!rowBy.has(k)) rowBy.set(k, r);
        const rowOf = (a: string) => known ? rowBy.get(a) : undefined;
        // the id of every accepted entry is stamped (tally_post_id_accept, migration 36b: the sync then never frees it);
        // before 36b the function is missing and the stamp is skipped. Stamped 0 (36b matches the tag's spelling, the
        // bridge's and FinCom's entry id; none of the posting's ids is this one) is said in the log. Only a posting of this
        // computer (cur: read by its key), or (second review M3) one of this firm that moved to another key or bridge
        // (re-pairing, a hand-back to the bridge that checked): tally_post_id_accept stamps only this posting's own ids
        let stampOk = !!cur && !refused;
        if (!stampOk && accepted.size) {
          const { data: fj } = await db.from("tally_post_jobs").select("firm_id").eq("id", id).maybeSingle();
          stampOk = !!fj && fj.firm_id === firm;
        }
        // migration 199: the entries to stamp worked out first, then stamped in one call (tally_post_id_accept_many); a cloud
        // without 199, or that call failing, stamps them one by one as before (never fewer: what Tally took is never forgotten)
        const toStamp: string[] = [];
        if (stampOk) for (const a of accepted) {
          const k = rowOf(a);
          // stamped already and not released: nothing to do; released (by the owner, as history): stamped again, so that
          // a new acceptance after a Retry clears the release (36b judges by its own clock and the posting's taken_at)
          if (known && k && k.accepted_at && !k.released_at) continue;
          toStamp.push(a);
        }
        let many: { zero: string[] } | null = null;
        if (toStamp.length) {
          try {
            many = await stampMany(id, toStamp.map((a) => {
              const r0 = resOf(a) || {}, x0 = itemOf(a) || {};
              return r0.byReply === true && r0.ok === true ? { id: a, reply: true, vchId: r0.vchId || null, batchEnd: r0.batchEnd || null, batchN: r0.batchN || null }
                : { id: a, vch: r0.alreadySent === true ? vchOf(r0) : (vchOf(r0) || vchOf(x0)) };
            }));
          } catch (e) { fail("tally_post_id_accept", e, "posts_update"); console.error("tally_post_id_accept_many", (e as Error).message); many = null; }
          if (many) for (const z of many.zero) console.warn("tally_post_id_accept_many: stamped 0 for " + z + " in posting " + id + ": no id of the posting matches");
        }
        if (!many) for (const a of toStamp) {
          const r0 = resOf(a) || {}, x0 = itemOf(a) || {};
          // 2.1.8 (migration 43): an entry posted by Tally's reply is stamped with the reply (the exact voucher id when the
          // request held it alone, the request's LASTVCHID and size): tally_post_id_accept_reply; on a cloud without 43 the
          // function is missing ('Could not find the function', as missing34 reads it) and the plain stamp is used
          let accData: unknown = null, accErr: any = null, fnName = "tally_post_id_accept";
          if (r0.byReply === true && r0.ok === true) {
            fnName = "tally_post_id_accept_reply";
            ({ data: accData, error: accErr } = await db.rpc("tally_post_id_accept_reply", { p_job: id, p_id: a, p_vch: r0.vchId || null, p_batch_end: r0.batchEnd || null, p_batch_n: r0.batchN || null }));
            if (accErr && /tally_post_id_accept_reply|could not find|does not exist|schema cache/i.test(String(accErr.message || ""))) fnName = "tally_post_id_accept";
          }
          if (fnName === "tally_post_id_accept") ({ data: accData, error: accErr } = await db.rpc("tally_post_id_accept", { p_job: id, p_id: a, p_vch: r0.alreadySent === true ? vchOf(r0) : (vchOf(r0) || vchOf(x0)) }));
          if (accErr && !/tally_post_id_accept|schema cache|does not exist/i.test(accErr.message)) { fail("tally_post_id_accept", accErr, "posts_update"); console.error(fnName, accErr.message); }
          else if (!accErr && accData && typeof accData === "object" && (accData as any).stamped === 0) console.warn(fnName + ": stamped 0 for " + a + " (" + s(r0.id || x0.id, 60) + ") in posting " + id + ": no id of the posting matches");
        }
        // migration 174 (review B2): the stamps above come before every answer below, the early ones too (cancelled, late,
        // settled, handed back): an entry Tally took is never forgotten because the posting changed in FinCom meanwhile
        if (refused) return refused;
        // the row to write on the posting as read (cur), or the answer that ends the report
        const SENT_STATES = ["sending", "sent", "in_tally", "unknown", "posted", "needs_review"];
        const prepare = async (c: any): Promise<{ end?: Response; row?: Record<string, unknown>; status?: string; stale?: boolean; stopped?: string; putBack?: any }> => {
          // next-handover: a posting that moved to another computer of the firm: this one is told so, nothing written
          if (!c) { const w = await handoverMovedWords(id, firm, dev.id).catch(() => ""); if (w) return { end: reply(200, { ok: false, gone: true, moved: true, error: w }) }; }
          const end = endNow(c); if (end) return { end };
          const b: any = await build(c);
          // 174 (review B2): a posting back in the queue (the cron's requeue) its own bridge reports on (this computer, its
          // target bridge, the target check above): taken back by that bridge, its report merged and written as any other
          if (c.status === "waiting") {
            if (/^go-[0-9a-f]{6,32}$/.test(meU)) b.row.taken_by = meU;
            if (!c.taken_at) b.row.taken_at = new Date().toISOString();
          }
          // (the fifth review, B1) post_ok could not confirm in time (POST_OK_UNSURE) before the bridge's FIRST part of this try:
          // the bridge ended its job "stopped" (reported as taken, its words with it) and sent nothing. When this report and
          // the posting's ids show nothing of it sent on this try (a re-send list: those entries alone; else every entry, and
          // nothing ever stamped accepted), the posting is put back for the same bridge at once (taken_by and the list kept,
          // nothing else changed), so it is sent once FinCom answers, not after the requeue's 30 minutes. Anything else: as
          // before (stored; the requeue and the checks judge it).
          // next-fix-post-resume (the owner's "yes to both", 23-Nov-2026): stopped so PART-WAY (a part sent on this try or
          // an earlier one), its own bridge holding it, no re-send list, and 36b's resend guard taking it: kept taken, said
          // as paused (POST_PAUSED); this bridge's beat puts it back for this same bridge a few minutes later
          // (resumePaused), and the bridge sends only the rest: what it sent is kept in its results and refused on its own
          // record (posted-ids.json, sentBeforeRefusal; bridge-go/postresume_test.go)
          const msg0 = String(body.message || "");
          // next-post-resume-2 (the review, item 3): a late repeat of the stopped report after the put-back (still waiting for
          // this bridge, not stopped): the put-back stands, its words kept, whatever they say now (POST_RESUMED, or 203's gate
          // since: the third review); the report's entries merged as any other
          // (next-handover, re-review 2) and post_ok's "take it from the queue again" (POST_OK_IDLE): kept waiting for this
          // bridge, which takes it again with posts_take
          if (c.status === "waiting" && c.taken_by === meU && !c.stop_reason && st === "taken"
            && /^Stopped by FinCom before part \d+ of \d+ was sent: /.test(msg0) && (msg0.includes("could not confirm in time") || msg0.includes(POST_OK_IDLE_MARK))) {
            b.row.status = "waiting"; b.status = "waiting"; b.row.message = String(c.message);
            return b;
          }
          // (final review, item 4) the same "take it from the queue again" report, late, on the posting this same bridge took
          // again since (taken, not yet running): put back to waiting for this bridge (taken_by kept), so it is taken at once
          // and not left taken until the 2-hour requeue; 36b's resend guard refusing it: stored as reported (putBack)
          if (c.status === "taken" && c.taken_by === meU && /^go-[0-9a-f]{6,32}$/.test(meU) && !c.stop_reason && st === "taken"
            && /^Stopped by FinCom before part \d+ of \d+ was sent: /.test(msg0) && msg0.includes(POST_OK_IDLE_MARK)) {
            b.putBack = { status: b.row.status, message: b.row.message, bstatus: b.status };
            b.row.status = "waiting"; b.status = "waiting";
            b.row.message = s("Put back for the same FinCom Bridge: it takes it from the queue again before it sends any more of it.", 500);
            return b;
          }
          const stopAt = !c.stop_reason && ["taken", "running"].includes(c.status) && st === "taken" && msg0.includes("could not confirm in time") ? /^Stopped by FinCom before part (\d+) of \d+ was sent: /.exec(msg0) : null;
          if (stopAt) {
            const only = Array.isArray(c.resend_only) && c.resend_only.length ? new Set((c.resend_only as unknown[]).map(String)) : null;
            const ours = (x: any) => !only || (x && only.has(String(x.id || "")));
            const sentAny = (r: any) => r && (r.ok === true || r.sent === true || r.outcomeUnknown === true || r.accepted === true || r.held === true || SENT_STATES.includes(String(r.state || "")));
            const prior = only ? [] : ([] as any[]).concat(Array.isArray(c.results) ? c.results : [], Array.isArray(c.items) ? c.items : []);   // (a re-send list: its earlier tries judged already)
            // (the posting's ids in pages of 1000: PostgREST answers 1000 rows at most)
            let ids0: any[] = [], idsErr: any = null;
            for (let from = 0; stopAt[1] === "1" && from < 100000; from += 1000) {
              const { data: pg, error: pe } = await db.from("tally_post_ids").select("fincom_id, entry_id, accepted_at").eq("job_id", id).order("fincom_id").range(from, from + 999);
              if (pe) { idsErr = pe; break; }
              ids0 = ids0.concat(pg || []);
              if ((pg || []).length < 1000 || (from > 0 && ids0.length > from + 1000)) break;
            }
            const stamped = !!idsErr || ids0.some((r: any) => r && r.accepted_at && (!only || only.has(String(r.entry_id || "")) || only.has(String(r.fincom_id || ""))));
            const anySent = stopAt[1] !== "1" || accepted.size > 0 || stamped || (results as any[]).filter(ours).some(sentAny) || prior.some(sentAny)
              || ((items || []) as any[]).filter(ours).some((x) => !x || String(x.state || "waiting") !== "waiting");
            // (the sixth review) and only when 36b's resend guard will take it: the row as merged, asked first
            // (tally_post_job_accepted: an entry Tally accepted that is not confirmed, on the posting as it would be written);
            // an error, or anything named: not put back (stored as before). The write below falls back the same way
            let guardOk = false;
            const mine = /^go-[0-9a-f]{6,32}$/.test(meU) && c.taken_by === meU;
            if (!anySent || (mine && !only)) {
              const { data: who, error: wErr } = await db.rpc("tally_post_job_accepted", { p_job: id, p_results: b.row.results ?? null, p_items: b.row.items ?? null });
              guardOk = !wErr && (who === null || who === undefined || who === "");
              if (!guardOk) console.log("tally-ingest posts_update: not put back (Tally accepted " + String(who || wErr?.message || "?").slice(0, 120) + ")", id);
            }
            if (!anySent && guardOk) {
              b.putBack = { status: b.row.status, message: b.row.message, bstatus: b.status };
              b.row.status = "waiting";
              b.row.message = s("Put back for the same FinCom Bridge: FinCom could not confirm in time that it may be sent, so the bridge sent nothing of it; it is sent once FinCom answers.", 500);
              b.status = "waiting";
              return b;
            }
            if (anySent && guardOk && mine && !only) {
              // next-post-resume-2 (the review, items 3 and 4): pauses in a row, counted with the timing (pauses; the done
              // count and seq of the last pause). A repeat of the same report (its seq not past the last pause's): the same
              // pause, not counted again. More sent since the last pause: a new run, from 1. At POST_PAUSES_MAX: not
              // paused (never put back by itself again), said plainly
              const t0: any = c.timing && typeof c.timing === "object" ? c.timing : {};
              const doneNow = Math.max(0, Math.floor(Number(body.done) || 0));
              const repeat = seq !== null && typeof t0.pauseSeq === "number" && seq <= t0.pauseSeq;
              const runN = repeat ? Math.max(1, Number(t0.pauses) || 1) : typeof t0.pauseDone === "number" && doneNow <= t0.pauseDone ? (Number(t0.pauses) || 0) + 1 : 1;
              b.row.timing = { ...((b.row.timing as any) || t0), pauses: runN, pauseDone: repeat ? t0.pauseDone : doneNow, pauseSeq: repeat ? t0.pauseSeq : seq };
              if (runN >= POST_PAUSES_MAX) {
                b.row.message = s(POST_PAUSE_CAP, 500);
                console.log("tally-ingest posts_update: paused " + runN + " times in a row; not put back by itself again", id);
                return b;
              }
              b.row.message = s(POST_PAUSED, 500);
              console.log("tally-ingest posts_update: paused part-way (FinCom could not confirm in time); carried on for the same bridge in a few minutes", id);
              return b;
            }
          }
          // 174 (review H1): posting into Tally was stopped for the client (unlinked, stopped, earlier years) while its bridge
          // held the posting: this report is stored and stamped, then the bridge is told to stop. Nothing of it sent: failed
          // with the reason; anything that may be in Tally: held (done, being checked) for an owner, its ids kept. A posting
          // the bridge finished (done, nothing to check) is stored as it is
          // (third review HIGH 1) also once the cron held it for checking (done, checking; the flag kept): told to stop
          if (c.stop_reason && (["waiting", "taken", "running"].includes(c.status) || (c.status === "done" && c.checking)) && !(b.row.status === "done" && !b.row.checking)) {
            const rs = (Array.isArray(b.row.results) ? b.row.results : []) as any[], xs = (Array.isArray(b.row.items) ? b.row.items : []) as any[];
            // (second review M2) failed only when the bridge says taken, every item still waiting, no result of it or before it
            // says sent or accepted, and no id of the posting was ever stamped accepted; anything else is held for checking
            const sentRes = (r: any) => r && (r.ok === true || r.sent === true || r.outcomeUnknown === true || r.accepted === true || r.held === true || SENT_STATES.includes(String(r.state || "")));
            const prior = ([] as any[]).concat(Array.isArray(c.results) ? c.results : [], Array.isArray(c.items) ? c.items : []);
            let everAccepted = false;
            { const { data: ids0, error: idsErr } = await db.from("tally_post_ids").select("accepted_at").eq("job_id", id);
              everAccepted = !!idsErr || (ids0 || []).some((r: any) => r && r.accepted_at); }
            const anySent = st !== "taken" || accepted.size > 0 || everAccepted || rs.some(sentRes) || prior.some(sentRes)
              || xs.some((x) => !x || String(x.state || "waiting") !== "waiting");
            const why = s(String(c.stop_reason), 400);
            if (anySent) { b.row.status = "done"; b.row.checking = true; b.row.message = s("Stopped: " + why + " Part of it may be in Tally already: held for checking, not posted again; an owner marks it posted or releases it.", 500); }
            else { b.row.status = "failed"; b.row.checking = false; b.row.message = s(why + " The FinCom Bridge stopped it before any of it reached Tally.", 500); }
            b.status = b.row.status; b.stopped = why;
          }
          return b;
        };
        let { end: end0, row, status, stale, stopped, putBack } = await prepare(cur);
        if (end0) return end0;
        // migration 174 (item 3): written only while the posting is still the version read (row_version); none changed it
        // since, else read again, the guards and the merge done again on what is there now (an owner's settlement kept),
        // five times at most (then 409: the bridge reports again on its next turn)
        for (let round = 0; ; round++) {
          const ver = cur && typeof cur.row_version === "number" ? cur.row_version : null;
          const upd = (r: Record<string, unknown>) => { let qq = db.from("tally_post_jobs").update(r).eq("id", id).eq("device_id", dev.id).neq("status", "cancelled"); if (ver !== null) qq = qq.eq("row_version", ver); return qq.select("id"); };
          let { data: wrote, error } = await upd(row!);
          // (the sixth review) a put-back refused by 36b's resend guard (P0001): written as it would have been ('taken', the
          // bridge's words), never a 500
          if (error && putBack && row && row.status === "waiting" && (error.code === "P0001" || /not sent to Tally again/.test(String(error.message || "")))) {
            console.log("tally-ingest posts_update: put-back refused by the resend guard; stored as reported", id, String(error.message || "").slice(0, 160));
            const r0: Record<string, unknown> = row;
            r0.status = putBack.status; r0.message = putBack.message; status = putBack.bstatus; putBack = null;
            ({ data: wrote, error } = await upd(r0));
          }
          // before migration-36b there is no seq column, before migration-24 no items column: the rest is kept as before
          if (error && "timing" in row! && /timing/.test(error.message)) { delete row!.timing; ({ data: wrote, error } = await upd(row!)); }
          if (error && "seq" in row! && /seq/.test(error.message)) { delete row!.seq; ({ data: wrote, error } = await upd(row!)); }
          if (error && items && /items/.test(error.message)) { delete row!.items; ({ data: wrote, error } = await upd(row!)); }
          // migration 199 (never stuck; staging 17-Nov-2026: a status change cancelled by the statement timeout ~470 times, the
          // posting frozen at its last stored report): the report's entries are stored WITHOUT the change of status or checking
          // (nothing the status guards and the sync judge is changed; the acceptances are stamped above), and the bridge is
          // told to report again (not 200: it keeps the report and sends it again, the status change with it)
          if (error && /statement timeout|canceling statement/i.test(String(error.message || "")) && cur && (row!.status !== cur.status || !!row!.checking !== !!cur.checking)) {
            const lite: Record<string, unknown> = { ...row, status: cur.status, checking: !!cur.checking };
            const { data: w2, error: e2 } = await upd(lite);
            if (!e2 && Array.isArray(w2) && w2.length) {
              fail("posts_update", error, "posts_update"); console.error("tally-ingest posts_update: the change of status timed out; the entries stored without it", id, cur.status, "->", row!.status);
              return reply(503, { ok: false, retry: true, error: "FinCom stored this report's entries; the posting's status follows with the next report." });
            }
          }
          if (error) throw new Error(error.message);
          if (ver === null || (Array.isArray(wrote) && wrote.length > 0)) break;
          if (round >= 4) return reply(409, { ok: false, busy: true, error: "This posting changed in FinCom while this report came in; report again." });
          console.log("tally-ingest posts_update: the posting changed since it was read; read again", id, "round", round + 1);
          cur = await readCur();
          let end1: Response | undefined;
          ({ end: end1, row, status, stale, stopped, putBack } = await prepare(cur));
          if (end1) return end1;
        }
        // next-post-resume-2: this isolate knows of the computer's paused posting (resumePaused looks for it on the beats)
        pauseNote(dev.id, meU, id, !!row && String(row.message || "").startsWith(POST_PAUSED_MARK));
        // migration 45: the posting window (Tally's change numbers before and after the job), saved only now: after the update's
        // own checks (not cancelled, not late, not settled) and its row stored (the review's L8)
        if (body.window !== undefined && body.window !== null) await postWindow(firm, dev, id, body.window);
        // migration 45 (the review's M6): short lines held before this acceptance reached the cloud are applied now
        if (accepted.size) await retryHeldShort(firm, id);
        // migration 251: the entries Tally accepted go into FinCom's books now, not when the day is read back
        if (toStamp.length) await postToBooks(firm, id, toStamp, results as any[]);
        // migration 37 (item 7): an entry refused or not found in Tally releases its id (tally_post_id_release: job, id,
        // why), per entry, so Post again is offered for it alone. On the states after the guard above: never an unknown
        // entry, never one Tally accepted. Before migration 37 the function is missing: skipped
        // 2.1.8 (migration 43): a needsReview result without accepted (Tally created nothing) releases its id with the reason
        // 'needs review: ' + the bridge's message, once (its item, failed, is not released again below)
        const releasedNow = new Set<string>();
        for (const r of results as any[]) {
          if (!r.id || r.needsReview !== true || r.accepted === true || accepted.has(fid(r.id))) continue;
          const k = rowOf(fid(r.id));
          if (known && k && k.released_at) continue;
          releasedNow.add(fid(r.id));
          const { error: relErr } = await db.rpc("tally_post_id_release", { p_job: id, p_id: r.id, p_why: ("needs review: " + String(r.message || r.reason || r.lineError || "")).slice(0, 500) });
          if (relErr && !/tally_post_id_release|schema cache|does not exist/i.test(relErr.message)) { fail("tally_post_id_release", relErr, "posts_update"); console.error("tally_post_id_release", relErr.message); }
        }
        for (const x of (items || []) as any[]) {
          if (!x.id || !(x.state === "failed" || x.state === "notfound") || accepted.has(fid(x.id)) || releasedNow.has(fid(x.id))) continue;
          const k = rowOf(fid(x.id));
          if (known && k && k.released_at) continue;
          const { error: relErr } = await db.rpc("tally_post_id_release", { p_job: id, p_id: x.id, p_why: String(x.reason || x.state).slice(0, 500) });
          if (relErr && !/tally_post_id_release|schema cache|does not exist/i.test(relErr.message)) { fail("tally_post_id_release", relErr, "posts_update"); console.error("tally_post_id_release", relErr.message); }
        }
        // migration 111: the posting register follows this update (Tally's reply by the proof's rule: one voucher CREATED 1 with
        // LASTVCHID, or a batch with CREATED = sent and no exceptions -> in_tally; anything else -> needs_review for every voucher of
        // that request); the answer keeps its shape, the register's states only logged
        const regAns = await registerCall("tally_post_register_apply", { p_job: id }, "posts_update");
        if (regAns && (regAns as any).changed) console.log("tally-ingest posts_update: posting register", id, JSON.stringify((regAns as any).states || {}));
        // migration 200: a report that leaves the posting held for checking: settled by the evidence at once (what FinCom's
        // read-back of Tally holds is posted now, the rest checked by itself); the answer to the bridge is as before
        if (row && row.status === "done" && row.checking === true) {
          const se = await settleItself(id, "posts_update");
          if (se && se.register === true) await registerCall("tally_post_register_apply", { p_job: id }, "posts_update");
        }
        // 174 (review H1): stored and stamped; now the bridge stops its copy (bridge 2.5.5 stops a job on cancelled)
        if (stopped) return reply(200, { ok: false, cancelled: true, stopped: true, status, error: stopped });
        return reply(200, stale ? { ok: true, stale: true, status } : { ok: true });
      }
      case "companies": {
        const list = (Array.isArray(body.companies) ? body.companies : []).slice(0, 200)
          .map((c: any) => ({ name: coTrim(String(c?.name || "")), sent: String(c?.name || "").slice(0, 300), gstin: String(c?.gstin || "").trim().toUpperCase().slice(0, 15), guid: String(c?.guid || "").trim().slice(0, 100) })).filter((c: any) => c.name);
        const { data: have } = await db.from("tally_companies").select("company, client_id, linked_at, gstin, device_id, book_id").eq("firm_id", firm);
        // migration 269: a company the firm disconnected is said not linked (the bridge reads and posts nothing of it); a cloud without 269: none
        const { data: pz, error: pze } = await db.from("tally_links").select("book_id").eq("firm_id", firm).eq("state", "linked").not("paused_at", "is", null);
        const pausedBooks = new Set(pze ? [] : (pz || []).map((r: any) => String(r.book_id)));
        const pausedCo = new Set((have || []).filter((r: any) => r.book_id && pausedBooks.has(String(r.book_id))).map((r: any) => r.company));
        const known = new Map((have || []).map((r: any) => [r.company, r.client_id]));
        const unlinked = new Set((have || []).filter((r: any) => !r.client_id && r.linked_at).map((r: any) => r.company));   // unlinked by a person: left so
        const { data: clients } = await db.from("clients").select("id, name, gstin, pan, deleted").eq("firm_id", firm);
        // the clients linked to a company already (a company of the same name or GSTIN is not moved to them by itself)
        const taken = new Set((have || []).filter((r: any) => r.client_id).map((r: any) => String(r.client_id)));
        const links: Record<string, boolean> = {};
        let others: any[] | null = null;   // next-link-choose: the firm's other companies, for autoLinkFor (read once, when needed)
        // (migration 269 review) linked in an order the report's order never changes: by GSTIN, then name, then PAN
        for (const c of autoLinkOrder(list, clients || [], taken)) {
          // migration 110 (next-link-record): a company renamed in Tally (the GUID of a linked company under a new name,
          // from the data location FinCom reads) takes over that link and its books once the old name has not been
          // reported for 15 minutes (tally_link_follow); a cloud without 110 answers an error, and nothing changes
          if (c.guid && !known.get(c.name)) {
            const { data: fol, error: folErr } = await db.rpc("tally_link_follow", { p_firm: firm, p_company: c.name, p_guid: c.guid, p_device: dev.id, p_bridge: bridgeOf(dev, body, false).id });
            if (!folErr && typeof fol === "string" && fol) { known.set(c.name, fol); taken.add(fol); }
          }
          let client = known.get(c.name) || null, auto = false;
          if (!client && !unlinked.has(c.name)) {
            // 23-Oct-2026: linked by itself only when it is certain (autoLinkFor): the same GSTIN, or the client's NAME equal
            // once the period and Pvt Ltd / LLP / & / case are taken off, one client only, not linked to another company, no
            // other PAN. It was "exactly one client has this Tally name": a Tally name left over from the Add client form
            // linked VMS EVENTS PRIVATE LIMITED (2024-25) to Salesify Marketing LLP on staging (linked_by empty). Anything
            // else is offered to a person (the client's Tally card, Add client's Pick from Tally)
            // next-link-choose (11-Nov-2026: a client linked by itself to an empty copy of its company while the real one
            // was open too): never when another of the firm's companies (listed, or in this report) looks alike or has the
            // same GSTIN: two candidates, a person chooses
            if (!others) {
              // (the Tally page's pool, companyRows: a company no client has whose computer was removed or moved away
              // does not count; one in this report always does)
              const { data: devs } = await db.from("tally_devices").select("id, revoked, info").eq("firm_id", firm);
              const live = new Set((devs || []).filter((d: any) => !d.revoked && !(d.info?.movedAway && d.info.movedAway.revoked !== false)).map((d: any) => String(d.id)));
              const gone = (r: any) => !r.client_id && !!r.device_id && (devs || []).length > 0 && !live.has(String(r.device_id));
              others = [...(have || []).filter((r: any) => !gone(r) || list.some((o: any) => o.name === r.company)).map((r: any) => ({ company: r.company, gstin: r.gstin, client: r.client_id })),
                ...list.map((o: any) => ({ company: o.name, gstin: o.gstin, client: known.get(o.name) || "" }))];
            }
            const m = autoLinkFor({ name: c.name, gstin: c.gstin }, clients || [], taken, others);
            if (m) { client = m.client.id; auto = true; taken.add(String(client)); }
          }
          // a GSTIN is recorded when the computer knows it (the company open in Tally); never wiped by a report without one
          await db.from("tally_companies").upsert({ firm_id: firm, company: c.name, ...(c.gstin ? { gstin: c.gstin } : {}), device_id: dev.id, last_seen: new Date().toISOString(),
            ...(auto ? { client_id: client, linked_at: new Date().toISOString() } : {}) }, { onConflict: "firm_id,company" });
          links[c.name] = !!client && !pausedCo.has(c.name);
          // the bridge looks its link up by the name exactly as it sent it (with Tally's chr(4) or spaces): that key too
          if (c.sent !== c.name) links[c.sent] = links[c.name];
          // rebuilt 2.1.4: the company's Tally GUID kept with its book; another GUID marks it needs_baseline (no migration-32: skipped)
          if (client && c.guid) {
            const book = await bookFor(firm, c.name);
            if (book) await db.rpc("tally_sync_guard", { p_firm: firm, p_book: book, p_guid: c.guid, p_alter: null, p_count: null, p_device: dev.id, p_bridge: bridgeOf(dev, body, false).id });
          }
        }
        return reply(200, { ok: true, links });
      }
      case "days": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); await placeSeen(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        return await ingestDays(firm, book, body.days);
      }
      case "ledgers": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        const me = bridgeOf(dev, body, false);
        return await ingestLedgers(book, body, firm, { source: "bridge ledgers", device: dev.id, bridge: me.id, computer: me.entry.computer, user: me.entry.user });
      }
      case "ledger_list": {
        // at most 60 ledger_list calls a minute from one computer (a rogue key cannot bloat the rounds)
        if (!ledgerListAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent sixty ledger lists in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        // next-book-start: before the round, so a round dated the book's wanted earlier day moves the start with its openings
        await bookStartFromState(book, { openingsAt: isDay(body.openingsAt) ? String(body.openingsAt) : "" });
        return await applyLedgerList(firm, book, body, dev, bridgeOf(dev, body, false));
      }
      case "ledger_changes": {
        // bridge 2.3.1 (masters): the ledgers created or altered since Tally's master counter last moved, or one an entry uses
        if (!ledgerListAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent sixty ledger lists in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        return await applyLedgerChanges(firm, book, body);
      }
      case "employees": {
        // bridge 2.4.4 (migration 74): the payroll's employees, read again when Tally's master counter moved; the whole list
        if (!ledgerListAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent sixty ledger lists in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        return await applyEmployees(book, body);
      }
      case "period_heads": case "period_entries": case "ledger_progress": case "period_stop": case "period_day_stop": {
        // FinCom Bridge 2.4.5 (migration 98): older entries for the period the person chose; the ledger read's progress
        if (!periodAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent too many older-entries calls in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, String(body.company || "")))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this Tally company in its own heartbeat; FinCom answers it only for its own companies." });
        // review 245 R3: the company's GUID must be the book's recorded one (a same-named copy never writes into the book)
        const recorded = await bookGuidOf(book), sent = typeof body.company_guid === "string" ? body.company_guid.trim() : "";
        // (a bridge holding no GUID for the name yet is refused too when the book has one: never a same-named copy's write;
        // the bridge notes the GUID at its company check, before any ledger read, so this is rare and only hides the bar)
        if (recorded && sent.toLowerCase() !== recorded.toLowerCase()) return reply(409, { ok: false, otherGuid: true, error: "This Tally company's GUID is not the one FinCom keeps for this client's books." });
        if (body.kind === "ledger_progress") return await ledgerProgress(book, dev, body);
        if (body.kind === "period_stop") return await periodStop(book, body);
        if (body.kind === "period_day_stop") return await periodDayStop(book, body);
        if (body.kind === "period_heads") return await periodHeads(book, body, String(dev.id), bridgeOf(dev, body, false).id);   // 158: only the lines of this computer and bridge
        const stored = await periodEntries(book, body);
        // next-book-start: after the entries are stored, the day just sent counted when they were taken
        await bookStartFromState(book, { day: stored.status === 200 ? String(body.day || "") : "" });
        return stored;
      }
      case "parked_list": {
        // FinCom Bridge 2.5.39 (migration 259): Tally's parked entries of one company (its marks and error types only), or
        // "Tally can't list parked entries here"; from the computer that named the company in its own heartbeat, its GUID
        // the book's. Kept and logged; nothing is sent, resent or settled by it
        if (!periodAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent too many calls in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, String(body.company || "")))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this Tally company in its own heartbeat; FinCom answers it only for its own companies." });
        const recorded = await bookGuidOf(book), sent = typeof body.company_guid === "string" ? body.company_guid.trim() : "";
        if (recorded && sent.toLowerCase() !== recorded.toLowerCase()) return reply(409, { ok: false, otherGuid: true, error: "This Tally company's GUID is not the one FinCom keeps for this client's books." });
        const pk = parkedPart(body);
        if (!pk) return reply(400, { ok: false, error: "Not a list of Tally's parked entries FinCom takes." });
        const { data, error } = await db.rpc("tally_parked_put", { p_firm: firm, p_book: book, p_day: pk.day, p_ok: pk.ok, p_why: pk.why, p_form: pk.form, p_items: pk.rows, p_more: pk.more, p_read_at: pk.readAt, p_unmarked: pk.unmarked });
        if (error) {
          if (missingFn(String(error.message || ""))) return reply(409, { ok: false, notSetUp: true, error: "Keeping Tally's parked entries is not set up in FinCom's cloud yet." });
          throw new Error(error.message);
        }
        if (!data || data.ok !== true) return reply(409, { ok: false, error: String(data?.error || "not taken") });
        parkedMemo.delete(firm + "|" + String(dev.id));   // (the independent review) this computer's ask only, worked out again at its next beat
        console.log("tally-ingest parked_list:", JSON.stringify({ book, ok: pk.ok, kept: data.kept, unmarked: pk.unmarked, held: data.held, seen: data.seen }));
        return reply(200, { ok: true, kept: data.kept, held: data.held, seen: data.seen });
      }
      case "stock_positions": {
        // FinCom Bridge 2.5.36 (migration 254): a part of a day's stock positions, from the computer that named the company
        // in its own heartbeat, its GUID the book's (as "stock" below)
        if (!periodAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent too many calls in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, String(body.company || "")))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this Tally company in its own heartbeat; FinCom answers it only for its own companies." });
        const recorded = await bookGuidOf(book), sent = typeof body.company_guid === "string" ? body.company_guid.trim() : "";
        if (recorded && sent.toLowerCase() !== recorded.toLowerCase()) return reply(409, { ok: false, otherGuid: true, error: "This Tally company's GUID is not the one FinCom keeps for this client's books." });
        const sp = stockPosPart(body);
        if (!sp) return reply(400, { ok: false, error: "Not a part of the stock positions FinCom takes." });
        const { data, error } = await db.rpc("tally_stock_positions_put", { p_firm: firm, p_book: book, p_as_of: sp.asOf, p_part: sp.part, p_rows: sp.rows });
        if (error) {
          if (missingFn(String(error.message || ""))) return reply(409, { ok: false, notSetUp: true, error: "Keeping the stock positions is not set up in FinCom's cloud yet (migration 254 not run)." });
          throw new Error(error.message);
        }
        if (!data || data.ok !== true) return reply(409, { ok: false, error: String(data?.error || "not taken") });
        return reply(200, { ok: true, kept: data.kept, skipped: data.skipped });
      }
      case "stock": {
        // FinCom Bridge 2.5.2 (migration 134): Tally's answer to a person's click for the stock (stockAnswer)
        if (!periodAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent too many calls in the last minute; try again in a minute." });
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, String(body.company || "")))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this Tally company in its own heartbeat; FinCom answers it only for its own companies." });
        const recorded = await bookGuidOf(book), sent = typeof body.company_guid === "string" ? body.company_guid.trim() : "";
        if (recorded && sent.toLowerCase() !== recorded.toLowerCase()) return reply(409, { ok: false, otherGuid: true, error: "This Tally company's GUID is not the one FinCom keeps for this client's books." });
        return await stockAnswer(firm, book, body);
      }
      case "fast_measure": {
        // next-fast-measure (migration 148): the fast-read measurement a person ran from the bridge's tray, on the company
        // open in Tally (the owner's decision of 08-Nov-2026: a real client company, ZZ TEST too): a company LINKED to a
        // client of this firm, from the computer that named it in its own heartbeat, its GUID the book's. {check: true}
        // (the bridge asks before it asks Tally anything): the same checks, nothing kept
        if (!periodAllowed(String(dev.id))) return reply(429, { ok: false, error: "This computer has sent too many calls in the last minute; try again in a minute." });
        const co = String(body.company || "");   // as every other kind names its book
        if (!co) return reply(400, { ok: false, error: "No company named." });
        const book = await bookForBeat(firm, co, UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet: link it on the Tally page, then measure again." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, co))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this company in its own heartbeat; FinCom keeps the measurement only from the computer that has it open." });
        const recorded = await bookGuidOf(book), sent = typeof body.company_guid === "string" ? body.company_guid.trim() : "";
        if (!sent || (recorded && sent.toLowerCase() !== recorded.toLowerCase())) return reply(409, { ok: false, otherGuid: true, error: "This Tally company's GUID is not the one FinCom keeps for this client's books." });
        if (body.check === true) return reply(200, { ok: true, linked: true });
        const r = cleanFastMeasure(body.result);
        if (!r) return reply(400, { ok: false, error: "Not a fast-read measurement." });
        const { error } = await db.from("tally_fast_measures").insert({ firm_id: firm, book_id: book, device_id: dev.id, measured_at: r.at, bridge: r.bridge, tally_version: r.tallyVersion,
          pass: fastMeasurePass(r), worst_ms: r.worstMs, worst_hold_ms: r.worstHoldMs, compared: r.compared, differ: r.differ, line: r.line.slice(0, 400), result: { ...r, company: co.slice(0, 200) } });   // the book's company, for the page
        if (error) {
          const m = String(error.message || "");
          if (/tally_fast_measures/i.test(m) && /does not exist|schema cache/i.test(m)) return reply(503, { ok: false, error: "FinCom is not set up for the fast-read measurement yet (migration 148)." });
          throw new Error(m);
        }
        return reply(200, { ok: true });
      }
      case "groups": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        return reply(200, { ok: true, ...(await applyGroups(firm, book, body.ledgers, body.groups)) });
      }
      case "state": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        const st = cleanState(body.state && typeof body.state === "object" ? body.state : {});
        // next-fix-company-check: a bridge not serving the book while another does (its old copy would hide the serving
        // bridge's state and trouble): answered ok, nothing kept. Without 146 or on an error: kept, as before
        {
          const { data: serving, error: se } = await db.rpc("tally_read_serving", { p_firm: firm, p_book: book });
          if (!se && !stateTaken(serving, dev.id, bridgeOf(dev, body, false).id)) return reply(200, { ok: true, kept: false, why: "another FinCom Bridge has this company open in its Tally; its state is kept" });
        }
        // next-book-start: the book's start when it has none or an earlier one is known; a wanted earlier day kept with the
        // state (fincomWant) for booksFromFor
        const want = await bookStartFromState(book, { stateFrom: st.from });
        const { error } = await db.rpc("tally_ingest_state", { p_book: book, p_state: want ? { ...st, fincomWant: want } : st });
        if (error) throw new Error(error.message);
        return reply(200, { ok: true });
      }
      case "selfcheck": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, String(body.company || "")))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this Tally company in its own heartbeat; FinCom answers it only for its own companies." });
        return await selfCheck(dev, firm, book, body);
      }
      case "recorder_lines": case "start_point": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        return body.kind === "recorder_lines" ? await recorderLines(dev, firm, book, body) : await startPoint(dev, firm, book, body);
      }
      case "renumber_list": {
        const book = await bookForBeat(firm, String(body.company || ""), UPLOAD_MEMO_MS);
        if (!book) return reply(409, { ok: false, notLinked: true, error: "This Tally company is not linked to a FinCom client yet." });
        { const elsewhere = await otherPlace(firm, book, dev, body); if (elsewhere) return reply(409, elsewhere); }
        if (!(await deviceNamed(dev, book, String(body.company || "")))) return reply(403, { ok: false, notMine: true, error: "This computer has not named this Tally company in its own heartbeat; FinCom answers it only for its own companies." });
        return await renumberList(book, body);
      }
      case "support": return await supportPack(firm, dev, body);
      case "lease_take": case "lease_release": case "read_guard": return await bridgeSafety(dev, firm, body);
      default:
        return reply(400, { ok: false, error: "unknown kind" });
    }
  } catch (e) {
    // next-fix-load: a failed beat still keeps last_seen (once a minute, as other calls), so an overloaded database never shows a live bridge offline
    if (body?.kind === "beat" && seenDue(dev)) { seenMemo.set(String(dev.id), Date.now()); try { await db.from("tally_devices").update(seen).eq("id", dev.id); } catch (_) { /* the beat's own error is the one said */ } }
    fail("tally_ingest", e, body?.kind, firm); console.error("tally-ingest", body?.kind, (e as Error).message);
    return reply(500, { ok: false, error: (e as Error).message });
  }
}));
