// next-fix-stuck-postings (UX wave 2, the last part; the audit: tally_post_jobs rows "waiting" for 10 to 17 days while the
// client's FinCom Bridge was off, never failed, nobody told). The sweep: a posting still waiting for Tally more than 6 hours
// that no FinCom Bridge ever took is failed in plain words, and the firm gets ONE line in the bell per client and sweep
// ("N entries for <client> were not posted: Tally could not be reached since …"). The page shows the posting under Post to
// Tally › Errors with Send again (the existing Retry: tally_post_enqueue with the posting's id, the same posting again).
// Runs in assistant-night (handler.ts): before the daily "remind" timer (the whole cloud), in each client's night run (that
// client), and as the timer-only action "post_sweep". Plain JavaScript, shared with the Node tests. No new column, status
// or SQL: status 'failed' and message are the requeue's own (migration 13, 174: tally_post_requeue fails a posting the
// same way after 5 tries); the bell line is migration 47's tally_alerts kind 'summary', as tally-ingest's book-start line
// and mis-run's notices write it.
// Safe:
//   - only a posting NEVER handed to a bridge: status waiting, no taken_by, taken_at, first_taken_at (174: set by every
//     take, never cleared), no seq, no stop flag, not held for checking. A posting once taken (put back to its bridge, a
//     Retry after a take) is the requeue's (its 6-hour words): part of it may be in Tally, so it is never failed here;
//   - the update carries the same conditions (one UPDATE a batch; each row is judged as it is when written): a bridge
//     that takes it first (tally_post_take_for: status waiting only, row locked) wins and the sweep leaves it; once
//     failed, the hand-out never gives it to a bridge (it takes waiting postings only), so a bridge that comes back
//     cannot post it, nor twice. A Retry or a "Post now" (migration 228) in between moves updated_at / confirmed_at: left;
//   - twice: a failed posting is not waiting, so a second sweep finds nothing and writes nothing (no second bell line).
//     The bell line's key (device_id: a hash of the postings failed, as tally-ingest's book-start line) makes the same
//     line once even if it is written again.
export const SWEEP_MS = 6 * 3600000;
export const JOB_WORDS = "Tally could not be reached for over 6 hours (FinCom Bridge off, or the company not open in Tally), so this was not posted. Send it again once both are on.";
// next-fix-tally-audit (TALLY-01): the real reason, from the facts the Tally page and tally_post_linked_ok go by: the link's
// Tally company (tally_post_link_guid: none until an owner chooses), its pause (tally_post_link_paused), and the firm's
// computers' last beats (tally_devices.info.beat: when, and which companies are open). The old words only when none of
// these explains it (or they cannot be read). Never sent again by itself: the person's Send again, as before.
// TALLY-04: a posting once taken that nothing settles: every entry in Tally by the posting register -> done (24 hours
// quiet); quiet for 7 days -> failed, with how many are in Tally and the real reason (the register then shows each entry
// not finished as needing a look, as the requeue's own fail after 5 tries does). Nothing is marked posted that the
// register does not already hold as in Tally, and nothing is handed to a bridge.
export const OFF_MS = 10 * 60000, DONE_MS = 24 * 3600000, STUCK_MS = 7 * 24 * 3600000;
const nm = (x) => String(x || "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().toLowerCase();
// facts {company, guid (null: no Tally company; undefined: not known), paused, devs: [{at, open: [names], cos: [{name, open}]}]}
// -> {code: nolink | paused | off | closed | other, last?} | null (nothing known explains it)
export function causeOf(f, now) {
  if (!f) return null;
  if (f.guid === null) return { code: "nolink" };
  if (f.paused === true) return { code: "paused" };
  if (!Array.isArray(f.devs)) return null;
  const on = f.devs.filter((d) => now - (t(d && d.at) || 0) <= OFF_MS);
  if (!on.length) { const last = Math.max(0, ...f.devs.map((d) => t(d && d.at) || 0)); return { code: "off", last: last || null }; }
  const c = nm(f.company);
  const open = on.some((d) => (Array.isArray(d.open) ? d.open : []).some((x) => nm(x) === c) || (Array.isArray(d.cos) ? d.cos : []).some((x) => x && x.open !== false && nm(x.name) === c));
  if (!open) return { code: "closed" };
  // (next-fix-tally-1228) open by name, but every one the beats give a GUID for is another company of that name: the
  // bridge takes a posting by the linked GUID only (tally_post_linked_ok), so it never would. A beat without GUIDs: not known
  const lg = (x) => String(x || "").trim().toLowerCase();
  let unknown = false; const guids = [];
  for (const d of on) {
    if (Array.isArray(d.cos)) { for (const x of d.cos) if (x && x.open !== false && nm(x.name) === c) { if (x.guid) guids.push(lg(x.guid)); else unknown = true; } }
    else if ((Array.isArray(d.open) ? d.open : []).some((x) => nm(x) === c)) unknown = true;
  }
  return typeof f.guid === "string" && f.guid && !unknown && guids.length && !guids.includes(lg(f.guid)) ? { code: "other" } : null;
}
// the reason in plain words (never a computer's name)
export function whyWords(c, co) {
  if (!c) return "";
  if (c.code === "nolink") return "the company isn't linked to a Tally company yet: an owner must choose it on the Tally page";
  if (c.code === "paused") return "posting into " + co + " is paused on the Tally page: an owner resumes it there";
  if (c.code === "closed") return "the company " + co + " was not open in Tally";
  if (c.code === "other") return "the company " + co + " open in Tally was not the one linked to this client (another Tally company of the same name): an owner checks the link on the Tally page";
  return "the Tally computer was off (FinCom Bridge off" + (c.last ? ", last heard " + istWhen(c.last) : "") + ")";
}
// the posting's words (the first part is what the Post page and the shared reasons read: postreasons.js posting_blocked,
// company_not_open, bridge_off)
export function jobWords(c, co) {
  if (!c) return JOB_WORDS;
  if (c.code === "nolink" || c.code === "paused") return ("Posting into Tally is not allowed for this posting now: " + whyWords(c, co) + ". Nothing was posted; send it again after that.").slice(0, 500);
  if (c.code === "closed") return ("Not posted: for over 6 hours the company " + co + " was not open in Tally on any computer with FinCom Bridge. Send it again once it is open.").slice(0, 500);
  if (c.code === "other") return ("Not posted: for over 6 hours " + whyWords(c, co) + ". Send it again once the linked company is open.").slice(0, 500);
  return ("Not posted: for over 6 hours " + whyWords(c, co) + ". Send it again once it is on with " + co + " open in Tally.").slice(0, 500);
}
// the facts of one posting's company (read once a sweep per client, company and computer); null when the link cannot be read
async function factsOf(rest, j, cache, anyDevice) {
  const k = [j.firm_id, j.client_id, j.company, anyDevice ? "" : j.device_id || ""].join("|");
  if (!cache.has(k)) cache.set(k, (async () => {
    const a = { p_firm: j.firm_id, p_client: j.client_id, p_company: j.company }, f = { company: j.company };
    try { const g = await rest("/rest/v1/rpc/tally_post_link_guid", { method: "POST", body: JSON.stringify(a) }); f.guid = g ? String(g) : null; } catch { return null; }
    try { f.paused = (await rest("/rest/v1/rpc/tally_post_link_paused", { method: "POST", body: JSON.stringify(Object.assign({ p_guid: f.guid }, a)) })) === true; } catch { /* not known */ }
    try {
      const d = await rest("/rest/v1/tally_devices?select=id,at:info->beat->>at,open:info->beat->open,cos:info->beat->companies&firm_id=eq." + enc(j.firm_id) + "&revoked=not.is.true");
      f.devs = (Array.isArray(d) ? d : []).filter((x) => x && (anyDevice || !j.device_id || x.id === j.device_id));
    } catch { /* not known */ }
    return f;
  })());
  return cache.get(k);
}
// quiet since: the last thing that happened to the posting (made, taken, a person's Post now, an entry accepted or released)
export const quietSince = (j, ids) => Math.max(t(j.created_at) || 0, t(j.taken_at) || 0, t(j.first_taken_at) || 0, t(j.confirmed_at) || 0,
  ...[].concat(ids || []).map((i) => Math.max(t(i && i.accepted_at) || 0, t(i && i.released_at) || 0)));
export const isQuiet = (j, ids, now, ms = STUCK_MS) => now - quietSince(j, ids) > ms;
const COLS = "id,firm_id,client_id,company,device_id,status,n,created_at,updated_at,taken_by,taken_at,first_taken_at,seq,stop_reason,checking,message";
const enc = encodeURIComponent;
const t = (x) => { const v = Date.parse(x || ""); return Number.isFinite(v) ? v : null; };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
// "11-Dec-2026 14:05 IST"
export function istWhen(ms) {
  const d = new Date(ms + 5.5 * 3600000), p = (n) => String(n).padStart(2, "0");
  return p(d.getUTCDate()) + "-" + MON[d.getUTCMonth()] + "-" + d.getUTCFullYear() + " " + p(d.getUTCHours()) + ":" + p(d.getUTCMinutes()) + " IST";
}
export const istDay = (ms) => new Date(ms + 5.5 * 3600000).toISOString().slice(0, 10);
// since when the posting has waited: its making, a person's Retry (updated_at) or "Post now" (confirmed_at), the latest
export const waitStart = (j) => Math.max(t(j.created_at) || 0, t(j.updated_at) || 0, t(j.confirmed_at) || 0) || null;
// a posting the sweep fails: waiting more than 6 hours and never in a bridge's hands
export function isStale(j, now) {
  if (!j || j.status !== "waiting") return false;
  if (j.taken_by || j.taken_at || j.first_taken_at || (j.seq !== null && j.seq !== undefined) || j.stop_reason || j.checking === true) return false;
  if (/^Started on /.test(String(j.message || ""))) return false;   // a held posting's words (174): never over them
  if (j.access_held_at) return false;   // held for an Admin (289): the Admin's Send or Cancel, never "Tally could not be reached"
  const w = waitStart(j);
  return !!w && now - w > SWEEP_MS;
}
// one line a client: [{firm_id, client_id, ids, n, since}] (n: the entries, the posting's own count, else 1 a posting)
export function noticesOf(failed, beats = {}) {
  const by = new Map();
  for (const j of failed) {
    const k = j.firm_id + "|" + j.client_id;
    if (!by.has(k)) by.set(k, { firm_id: j.firm_id, client_id: j.client_id, ids: [], n: 0, since: null, cause: j.cause || null, company: j.company });
    const g = by.get(k), w = waitStart(j), b = j.device_id ? t(beats[j.device_id]) : null;
    g.ids.push(j.id); g.n += Math.max(1, Number(j.n) || 0);
    // the bridge's last word when it is older than the wait (it was off before the posting was made), else the wait's start
    const s = b && w && b < w ? b : w;
    if (s && (g.since === null || s < g.since)) g.since = s;
  }
  return [...by.values()].map((g) => { const o = Object.assign(g, { ids: g.ids.sort() }); if (!o.cause) { delete o.cause; delete o.company; } return o; });
}
export function noticeWords(g, client) {
  const who = client || "this client";
  if (g.cause) return (g.n === 1 ? "1 entry for " + who + " was not posted: " : g.n + " entries for " + who + " were not posted: ") + whyWords(g.cause, g.company) + ". Send " + (g.n === 1 ? "it" : "them") + " again on Post to Tally " +
    (g.cause.code === "off" ? "once that computer is on with the company open in Tally." : g.cause.code === "closed" ? "once the company is open in Tally." : "after that.");
  return (g.n === 1 ? "1 entry for " + who + " was not posted" : g.n + " entries for " + who + " were not posted") +
    ": Tally could not be reached since " + (g.since ? istWhen(g.since) : "more than 6 hours ago") + ". Send " + (g.n === 1 ? "it" : "them") + " again on Post to Tally once FinCom Bridge is on and the company is open in Tally.";
}
async function hex(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}
const uuidOfHex = (h) => h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20, 32);
// (289) only a posting not held for an Admin
const HELD_ONLY = "&access_held_at=is.null";
// the first of the reads this cloud answers (a column it lacks: the next one); found(i): which one
async function readFirst(tries, read, found) {
  for (let i = 0; ; i++) {
    try { const r = await read(tries[i]); found(i); return r; } catch (e) { if (!missingCol(e) || i === tries.length - 1) throw e; }
  }
}
const missingCol = (e) => /confirmed_at|access_held_at|42703|PGRST204|schema cache|does not exist/i.test(String((e && e.message) || e));

// rest(path, init?): PostgREST as the service role (assistant-night's own), throwing on an error answer.
// scope: {firm, client} for one client's night run; none: the whole cloud (at most `limit` postings a run, oldest first)
// the bell's line, once (its key: a hash of the postings it names)
async function bell(rest, now, groups, names, what, words) {
  let notices = 0;
  for (const g of groups) {
    const key = uuidOfHex(await hex((what === "post_bridge_off" ? "tally_post_bridge_off:" : what + ":") + g.firm_id + ":" + g.client_id + ":" + g.ids.join(",")));
    try {
      await rest("/rest/v1/tally_alerts", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ firm_id: g.firm_id, client_id: g.client_id, book_id: null, device_id: key,
        kind: "summary", day: istDay(now), words: words(g, names[g.firm_id + "|" + g.client_id]),
        data: { what, jobs: g.ids, n: g.n, since: g.since ? new Date(g.since).toISOString() : null } }) });
      notices++;
    } catch (e) { if (/duplicate|23505|409/i.test(String((e && e.message) || e) + String((e && e.status) || ""))) continue; console.log("post sweep: the bell line not kept", g.firm_id, g.client_id, String((e && e.message) || e).slice(0, 160)); }
  }
  return notices;
}
// the clients' names (by firm: a client's id is its firm's own)
async function namesOf(rest, groups) {
  const names = {};
  for (const f of [...new Set(groups.map((g) => g.firm_id))]) {
    try {
      const cs = await rest("/rest/v1/clients?select=id,name&firm_id=eq." + enc(f) + "&id=in.(" + [...new Set(groups.filter((g) => g.firm_id === f).map((g) => g.client_id))].map((c) => enc('"' + String(c).replace(/"/g, "") + '"')).join(",") + ")");
      (Array.isArray(cs) ? cs : []).forEach((c) => { if (c && c.name) names[f + "|" + c.id] = String(c.name); });
    } catch { /* the line says "this client" */ }
  }
  return names;
}
const many = (k, one, more) => k === 1 ? one : more;
// every row of a read, a page of 1000 at a time (PostgREST answers 1000 rows at most: one read with a larger limit is cut
// at 1000; handover.js pageAll): the rows, or null when there were more than max (the caller leaves the posting alone)
export async function allRows(rest, path, max = 50000) {
  const out = [];
  for (let off = 0; ; off += 1000) {
    if (off >= max) return null;
    const r = await rest(path + "&order=fincom_id.asc&limit=1000&offset=" + off);
    if (!Array.isArray(r)) return null;
    out.push(...r);
    if (r.length < 1000) return out;
  }
}
// TALLY-04: postings once taken, waiting, that nothing settles (see the top). Each posting is read with its ids, its
// register rows and its open checks; written by one compare-and-set on what was read (row_version), so a bridge or a
// person that acts meanwhile wins
async function settleTaken({ rest, now, scope, cache, limit = 100 }) {
  const out = { settled: 0, stuck: [] };
  let rows;
  const read = (c) => rest("/rest/v1/tally_post_jobs?select=id,firm_id,client_id,company,device_id,status,n,created_at,updated_at,taken_by,taken_at,first_taken_at,seq,stop_reason,checking,message,row_version,resend_only" + c +
      "&status=eq.waiting&first_taken_at=not.is.null&stop_reason=is.null&checking=not.is.true&created_at=lt." + enc(new Date(now - DONE_MS).toISOString()) +
      (scope ? "&firm_id=eq." + enc(scope.firm) + "&client_id=eq." + enc(scope.client) : "") + "&order=created_at.asc&limit=" + limit);
  let held = true;   // migration 289's access_held_at (held for an Admin): never judged here; a cloud without it: as before
  try { rows = await readFirst([[",confirmed_at", HELD_ONLY], [",confirmed_at", ""], ["", ""]], ([c, h]) => read(c + h), (i) => { held = i === 0; }); }
  catch (e) { console.log("post sweep: taken postings not read", String((e && e.message) || e).slice(0, 160)); return out; }
  for (const j of Array.isArray(rows) ? rows : []) {
    if (!j || j.status !== "waiting" || !j.first_taken_at || j.stop_reason || j.checking === true || typeof j.row_version !== "number") continue;
    if (/^Started on /.test(String(j.message || ""))) continue;   // a held posting's words (174): its own way forward
    if (j.access_held_at) continue;   // held for an Admin (289): the Admin's Send or Cancel
    const q = "?job_id=eq." + enc(j.id);
    let ids, reg, chk;
    try {
      [ids, reg, chk] = await Promise.all([allRows(rest, "/rest/v1/tally_post_ids" + q + "&select=fincom_id,accepted_at,released_at"),
        allRows(rest, "/rest/v1/tally_post_register" + q + "&select=fincom_id,state"),
        rest("/rest/v1/tally_post_checks" + q + "&state=in.(waiting,notseen,confirmed)&resent=not.is.true&select=id&limit=1")]);
    } catch { continue; }
    // (a read cut short, or a posting larger than the pages read: never judged on part of it)
    if (!ids || !reg || !ids.length || (Array.isArray(chk) && chk.length)) continue;   // an entry being checked: the checks settle it
    const st = new Map(reg.map((r) => [r.fincom_id, r.state]));
    const inT = ids.filter((i) => !i.released_at && st.get(i.fincom_id) === "in_tally").length;
    const owed = (Array.isArray(j.resend_only) && j.resend_only.length > 0) || ids.some((i) => i.released_at);
    const guard = "/rest/v1/tally_post_jobs?id=eq." + enc(j.id) + "&status=eq.waiting&stop_reason=is.null&checking=not.is.true&row_version=eq." + j.row_version + (held ? HELD_ONLY : "") + "&select=id";
    const write = async (body) => {
      let done = false;
      try { const got = await rest(guard, { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify(Object.assign(body, { updated_at: new Date(now).toISOString() })) }); done = Array.isArray(got) && got.length > 0; } catch { return false; }
      // (review of 5ae77d64f, 3) the posting register judged in the same step: its lines needs_review / in_tally before the
      // sweep returns, so a Retry or Post right after is refused by tally_post_register_retry_guard (the status trigger does
      // it for a posting of 2,000 entries or fewer; a larger one waited for the register's worker)
      if (done) { try { await rest("/rest/v1/rpc/tally_post_register_apply", { method: "POST", body: JSON.stringify({ p_job: j.id }) }); } catch (e) { console.log("post sweep: the register not judged now (its worker follows)", j.id, String((e && e.message) || e).slice(0, 160)); } }
      return done;
    };
    if (!owed && inT === ids.length && isQuiet(j, ids, now, DONE_MS)) {
      if (await write({ status: "done", checking: false, message: "Settled on " + istWhen(now) + ": all " + ids.length + " " + many(ids.length, "entry is", "entries are") + " in Tally (FinCom's posting register shows each one); nothing was sent again." })) out.settled++;
      continue;
    }
    if (!isQuiet(j, ids, now)) continue;
    const cause = causeOf(await factsOf(rest, j, cache, true), now), left = ids.length - inT;
    const msg = ("Stopped waiting on " + istWhen(now) + " (nothing happened since " + istWhen(quietSince(j, ids)) + "): " + inT + " of " + ids.length + " " + many(ids.length, "entry is", "entries are") + " in Tally; the other " + left + " " + many(left, "was", "were") + " not finished: " +
      (cause ? whyWords(cause, j.company) : "no computer of the firm with FinCom Bridge finished it") + ". Look in Tally before you send " + many(left, "it", "them") + " again: mark posted what is there, then send the rest again.").slice(0, 500);
    if (await write({ status: "failed", message: msg })) out.stuck.push(Object.assign({}, j, { n: left, cause, quiet: quietSince(j, ids) }));
  }
  return out;
}

// rest(path, init?): PostgREST as the service role (assistant-night's own), throwing on an error answer.
// scope: {firm, client} for one client's night run; none: the whole cloud (at most `limit` postings a run, oldest first)
/** @param {{ rest: (path: string, init?: any) => Promise<any>, now?: number, scope?: { firm: string, client: string } | null, limit?: number }} o */
export async function sweep({ rest, now = Date.now(), scope = null, limit = 500 }) {
  const cut = new Date(now - SWEEP_MS).toISOString();
  const where = "status=eq.waiting&taken_by=is.null&taken_at=is.null&first_taken_at=is.null&seq=is.null&stop_reason=is.null&created_at=lt." + enc(cut) +
    (scope ? "&firm_id=eq." + enc(scope.firm) + "&client_id=eq." + enc(scope.client) : "");
  // confirmed_at (migration 228) and access_held_at (289: held for an Admin, never failed here) when this cloud has them
  let conf = true, held = true;
  const rows = await readFirst([[",confirmed_at", HELD_ONLY], [",confirmed_at", ""], ["", ""]],
    ([c, h]) => rest("/rest/v1/tally_post_jobs?select=" + COLS + c + "&" + where + h + "&order=created_at.asc&limit=" + limit), (i) => { held = i === 0; conf = i < 2; });
  const stale = (Array.isArray(rows) ? rows : []).filter((j) => isStale(j, now));
  const failed = [], cache = new Map();
  // each posting's reason (TALLY-01), then one update per reason and 100 postings
  for (const j of stale) j.cause = causeOf(await factsOf(rest, j, cache, false), now);
  // the same conditions in the update itself (and the wait read again: a Retry or Post now since the read moves it)
  const guard = "status=eq.waiting&taken_by=is.null&taken_at=is.null&first_taken_at=is.null&seq=is.null&stop_reason=is.null&checking=not.is.true&created_at=lt." + enc(cut) + (held ? HELD_ONLY : "") +
    "&and=" + enc("(or(updated_at.is.null,updated_at.lt.\"" + cut + "\")" + (conf ? ",or(confirmed_at.is.null,confirmed_at.lt.\"" + cut + "\")" : "") + ")");
  const byWords = new Map();
  for (const j of stale) { const w = jobWords(j.cause, j.company); if (!byWords.has(w)) byWords.set(w, []); byWords.get(w).push(j); }
  for (const [words, js] of byWords) {
    for (let i = 0; i < js.length; i += 100) {
      const part = js.slice(i, i + 100);
      const got = await rest("/rest/v1/tally_post_jobs?id=in.(" + part.map((j) => enc(j.id)).join(",") + ")&" + guard + "&select=id",
        { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "failed", message: words, updated_at: new Date(now).toISOString() }) });
      const ok = new Set((Array.isArray(got) ? got : []).map((x) => x && x.id));
      part.forEach((j) => { if (ok.has(j.id)) failed.push(j); });
    }
  }
  // TALLY-04: the postings once taken
  const tk = await settleTaken({ rest, now, scope, cache });
  let notices = 0;
  if (failed.length) {
    // when each bridge was last heard (tally_devices.info.beat.at, kept by tally-ingest), for "off since"
    const devs = [...new Set(failed.map((j) => j.device_id).filter(Boolean))];
    let beats = {};
    if (devs.length) {
      try { const d = await rest("/rest/v1/tally_devices?select=id,at:info->beat->>at&id=in.(" + devs.map(enc).join(",") + ")"); (Array.isArray(d) ? d : []).forEach((x) => { if (x && x.at) beats[x.id] = x.at; }); }
      catch { beats = {}; }
    }
    const groups = noticesOf(failed, beats);
    notices += await bell(rest, now, groups, await namesOf(rest, groups), "post_bridge_off", noticeWords);
  }
  if (tk.stuck.length) {
    const groups = noticesOf(tk.stuck.map((j) => Object.assign({}, j, { created_at: new Date(j.quiet).toISOString(), updated_at: null, confirmed_at: null })), {});
    notices += await bell(rest, now, groups, await namesOf(rest, groups), "post_stuck", (g, client) => (g.n === 1 ? "1 entry for " + (client || "this client") + " was" : g.n + " entries for " + (client || "this client") + " were") +
      " not finished in Tally since " + (g.since ? istWhen(g.since) : "a week ago") + ": " + (g.cause ? whyWords(g.cause, g.company) : "no computer of the firm with FinCom Bridge finished them") + ". Look in Tally on Post to Tally before you send " + (g.n === 1 ? "it" : "them") + " again.");
  }
  return { ok: true, looked: stale.length, failed: failed.length, notices, settled: tk.settled, stuck: tk.stuck.length };
}
