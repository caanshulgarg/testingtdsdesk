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
  const w = waitStart(j);
  return !!w && now - w > SWEEP_MS;
}
// one line a client: [{firm_id, client_id, ids, n, since}] (n: the entries, the posting's own count, else 1 a posting)
export function noticesOf(failed, beats = {}) {
  const by = new Map();
  for (const j of failed) {
    const k = j.firm_id + "|" + j.client_id;
    if (!by.has(k)) by.set(k, { firm_id: j.firm_id, client_id: j.client_id, ids: [], n: 0, since: null });
    const g = by.get(k), w = waitStart(j), b = j.device_id ? t(beats[j.device_id]) : null;
    g.ids.push(j.id); g.n += Math.max(1, Number(j.n) || 0);
    // the bridge's last word when it is older than the wait (it was off before the posting was made), else the wait's start
    const s = b && w && b < w ? b : w;
    if (s && (g.since === null || s < g.since)) g.since = s;
  }
  return [...by.values()].map((g) => Object.assign(g, { ids: g.ids.sort() }));
}
export function noticeWords(g, client) {
  const who = client || "this client";
  return (g.n === 1 ? "1 entry for " + who + " was not posted" : g.n + " entries for " + who + " were not posted") +
    ": Tally could not be reached since " + (g.since ? istWhen(g.since) : "more than 6 hours ago") + ". Send " + (g.n === 1 ? "it" : "them") + " again on Post to Tally once FinCom Bridge is on and the company is open in Tally.";
}
async function hex(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(b), (x) => x.toString(16).padStart(2, "0")).join("");
}
const uuidOfHex = (h) => h.slice(0, 8) + "-" + h.slice(8, 12) + "-" + h.slice(12, 16) + "-" + h.slice(16, 20) + "-" + h.slice(20, 32);
const missingCol = (e) => /confirmed_at|42703|PGRST204|schema cache|does not exist/i.test(String((e && e.message) || e));

// rest(path, init?): PostgREST as the service role (assistant-night's own), throwing on an error answer.
// scope: {firm, client} for one client's night run; none: the whole cloud (at most `limit` postings a run, oldest first)
/** @param {{ rest: (path: string, init?: any) => Promise<any>, now?: number, scope?: { firm: string, client: string } | null, limit?: number }} o */
export async function sweep({ rest, now = Date.now(), scope = null, limit = 500 }) {
  const cut = new Date(now - SWEEP_MS).toISOString();
  const where = "status=eq.waiting&taken_by=is.null&taken_at=is.null&first_taken_at=is.null&seq=is.null&stop_reason=is.null&created_at=lt." + enc(cut) +
    (scope ? "&firm_id=eq." + enc(scope.firm) + "&client_id=eq." + enc(scope.client) : "");
  // confirmed_at (migration 228) when this cloud has it
  let conf = true, rows;
  try { rows = await rest("/rest/v1/tally_post_jobs?select=" + COLS + ",confirmed_at&" + where + "&order=created_at.asc&limit=" + limit); }
  catch (e) { if (!missingCol(e)) throw e; conf = false; rows = await rest("/rest/v1/tally_post_jobs?select=" + COLS + "&" + where + "&order=created_at.asc&limit=" + limit); }
  const stale = (Array.isArray(rows) ? rows : []).filter((j) => isStale(j, now));
  const failed = [];
  // the same conditions in the update itself (and the wait read again: a Retry or Post now since the read moves it)
  const guard = "status=eq.waiting&taken_by=is.null&taken_at=is.null&first_taken_at=is.null&seq=is.null&stop_reason=is.null&checking=not.is.true&created_at=lt." + enc(cut) +
    "&and=" + enc("(or(updated_at.is.null,updated_at.lt.\"" + cut + "\")" + (conf ? ",or(confirmed_at.is.null,confirmed_at.lt.\"" + cut + "\")" : "") + ")");
  for (let i = 0; i < stale.length; i += 100) {
    const part = stale.slice(i, i + 100);
    const got = await rest("/rest/v1/tally_post_jobs?id=in.(" + part.map((j) => enc(j.id)).join(",") + ")&" + guard + "&select=id",
      { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ status: "failed", message: JOB_WORDS, updated_at: new Date(now).toISOString() }) });
    const ok = new Set((Array.isArray(got) ? got : []).map((x) => x && x.id));
    part.forEach((j) => { if (ok.has(j.id)) failed.push(j); });
  }
  if (!failed.length) return { ok: true, looked: stale.length, failed: 0, notices: 0 };
  // when each bridge was last heard (tally_devices.info.beat.at, kept by tally-ingest), for "off since"
  const devs = [...new Set(failed.map((j) => j.device_id).filter(Boolean))];
  let beats = {};
  if (devs.length) {
    try { const d = await rest("/rest/v1/tally_devices?select=id,at:info->beat->>at&id=in.(" + devs.map(enc).join(",") + ")"); (Array.isArray(d) ? d : []).forEach((x) => { if (x && x.at) beats[x.id] = x.at; }); }
    catch { beats = {}; }
  }
  const groups = noticesOf(failed, beats);
  // the clients' names (by firm: a client's id is its firm's own)
  const names = {};
  for (const f of [...new Set(groups.map((g) => g.firm_id))]) {
    try {
      const cs = await rest("/rest/v1/clients?select=id,name&firm_id=eq." + enc(f) + "&id=in.(" + [...new Set(groups.filter((g) => g.firm_id === f).map((g) => g.client_id))].map((c) => enc('"' + String(c).replace(/"/g, "") + '"')).join(",") + ")");
      (Array.isArray(cs) ? cs : []).forEach((c) => { if (c && c.name) names[f + "|" + c.id] = String(c.name); });
    } catch { /* the line says "this client" */ }
  }
  let notices = 0;
  for (const g of groups) {
    const key = uuidOfHex(await hex("tally_post_bridge_off:" + g.firm_id + ":" + g.client_id + ":" + g.ids.join(",")));
    try {
      await rest("/rest/v1/tally_alerts", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ firm_id: g.firm_id, client_id: g.client_id, book_id: null, device_id: key,
        kind: "summary", day: istDay(now), words: noticeWords(g, names[g.firm_id + "|" + g.client_id]),
        data: { what: "post_bridge_off", jobs: g.ids, n: g.n, since: g.since ? new Date(g.since).toISOString() : null } }) });
      notices++;
    } catch (e) { if (/duplicate|23505|409/i.test(String((e && e.message) || e) + String((e && e.status) || ""))) continue; console.log("post sweep: the bell line not kept", g.firm_id, g.client_id, String((e && e.message) || e).slice(0, 160)); }
  }
  return { ok: true, looked: stale.length, failed: failed.length, notices };
}
