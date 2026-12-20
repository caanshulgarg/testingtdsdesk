// No entry silent (next-fix-popup, 20-Dec-2026; the owner: "No entry should remain silent.."). One notice for the whole
// firm, whatever page is open: every entry of the posting register (tally_post_register, the firm's own rows by its read
// policy; no new SQL) that is not in Tally yet: refused, held (needs review), and those queued or with the bridge for more
// than an hour. Grouped by client and reason, each with Fix now (that client's posting page, its Fix and post pop-up).
// Shown in the bell (src/js/63-alerts.js reads window.fcNotInTally) and on Home (screens/Today.jsx). A lazy chunk, loaded by
// the bell once signed in. Pure parts: notInTally, groupsOf (tests/not_in_tally_test.mjs).
/* global TCloud, S, render, openCompany, goState, openBooks, AlertClear */
import { subWords } from "./problemTable.js";
import { postSub } from "../../../server/_shared/postreasons.js";

export const HOUR = 3600000;
const ms = (v) => Date.parse(String(v || "")) || 0;
// the posting page an entry is fixed on
export function pageOf(g) {
  const k = String((g && g.kind) || "");
  if (k === "bank") return "bank";
  if (k === "sales") return "sales";
  if (/^dc-tp-/.test(String((g && (g.entry_id || g.fincom_id)) || ""))) return "payroll";
  return "bills";   // bills, journals, notes and other vouchers: Purchase › Post to Tally
}
// the reason in a code: the register's own (migration 240), else by its state
// (a row written before migration 240's trigger: from Tally's words, by the same table)
export const reasonOf = (g) => String(g.sub_code || "") || (String(g.tally_words || "").trim() ? postSub({ tally_words: g.tally_words, state: g.state }) : g.state === "queued" ? "not_sent_yet" : g.state === "sent" ? "no_answer" : "tally_said");
// not in Tally yet: refused or held; queued or with the bridge for more than an hour. Closed (a duplicate an owner closed,
// or deleted from FinCom's list), in Tally, released (ready to post again): not
export function notInTally(rows, now = Date.now()) {
  return (rows || []).filter((g) => g && !g.closed_at && (
    g.state === "refused" || g.state === "needs_review" ||
    ((g.state === "queued" || g.state === "sent") && now - (ms(g.sent_at) || ms(g.queued_at) || ms(g.changed_at)) > HOUR)));
}
// by client: [{cid, n, page (where most of them are), reasons: [[code, n]], ids}], the most first
export function groupsOf(rows, now = Date.now()) {
  const m = new Map();
  notInTally(rows, now).forEach((g) => {
    const cid = String(g.client_id || ""), x = m.get(cid) || m.set(cid, { cid, n: 0, pages: new Map(), reasons: new Map(), ids: [] }).get(cid);
    x.n++; x.ids.push(String(g.fincom_id));
    const p = pageOf(g); x.pages.set(p, (x.pages.get(p) || 0) + 1);
    const r = reasonOf(g); x.reasons.set(r, (x.reasons.get(r) || 0) + 1);
  });
  return Array.from(m.values()).map((x) => ({ cid: x.cid, n: x.n, ids: x.ids, page: Array.from(x.pages.entries()).sort((a, b) => b[1] - a[1])[0][0],
    pages: Array.from(x.pages.entries()), reasons: Array.from(x.reasons.entries()).sort((a, b) => b[1] - a[1]) })).sort((a, b) => b.n - a.n);
}
export const reasonWords = (rs) => rs.map(([k, n]) => subWords(k) + " " + n).join(", ");

// ---- the firm's rows, read at most every 5 minutes (when the bell or Home is drawn)
const NI = { rows: null, at: 0, fat: 0, busy: false };
export function load(force) {
  if (NI.busy || typeof TCloud !== "object" || !TCloud.on || !TCloud.on()) return;
  // (a forced read, the bell opened: at most once in 30 s)
  if (force ? Date.now() - NI.fat < 30000 : Date.now() - NI.at < 300000) return;
  if (force) NI.fat = Date.now();
  NI.busy = true;
  TCloud.restAll("tally_post_register?select=client_id,fincom_id,entry_id,kind,state,sub_code,tally_words,queued_at,sent_at,changed_at,closed_at&closed_at=is.null&state=in.(queued,sent,refused,needs_review)")
    .then((rows) => { NI.rows = [].concat(rows || []); if (typeof render === "function") render(); })
    .catch(() => { /* the next look */ })
    .finally(() => { NI.busy = false; NI.at = Date.now(); });
}
export const groups = () => { load(); return NI.rows ? groupsOf(NI.rows) : []; };
// a client's posting page, and its Fix and post pop-up with everything open there (parts/NotThrough.jsx reads __fpAsk)
export async function goFix(cid, page) {
  try { if (S.coId !== cid || S.view !== "company") await openCompany(cid); } catch (e) { /* the page says why */ }
  globalThis.__fpAsk = { cid, page, at: Date.now() };
  if (page === "bills" && typeof goState === "function") goState("ready", "bills");
  else if (page === "payroll") { try { if (typeof openBooks === "function") await openBooks(cid); } catch (e) { /* */ } S.view = "company"; S.tab = "books"; S.booksTab = "payroll"; }
  else { S.view = "company"; S.tab = page; }
  if (S.notThrough) S.notThrough = null;
  if (typeof render === "function") render();
}
const nameOf = (cid) => ((typeof S === "object" && S.companies && S.companies[cid]) || {}).name || "A client";
// the bell's items, one a client
export function alerts() {
  return groups().map((x) => ({
    key: "notin:" + x.cid, sev: "warn", cid: x.cid, selfClear: true,
    // (a new entry, or another reason, makes it a new notification: one cleared never hides a later one)
    fp: typeof AlertClear === "object" && AlertClear.fp ? AlertClear.fp(["notin:" + x.cid].concat(x.ids)) : "notin:" + x.cid + ":" + x.ids.join(","),
    text: nameOf(x.cid) + ": " + x.n + (x.n === 1 ? " entry" : " entries") + " not in Tally yet — " + reasonWords(x.reasons) + ".",
    fix: "Fix now opens the posting page with the reason and the fix of each.",
    act: { label: "Fix now", run: () => goFix(x.cid, x.page) }
  }));
}
globalThis.fcNotInTally = alerts;
globalThis.fcNotInTallyGroups = groups;
globalThis.fcNotInTallyGo = goFix;
globalThis.fcNotInTallyLoad = load;
globalThis.fcSubWords = subWords;
