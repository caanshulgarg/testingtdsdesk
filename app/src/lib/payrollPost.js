// Approve for a Tally Payroll company (next-payroll, docs/PAYROLL.md 4.3; bridge 2.5.18, FinComPayrollImport): the month's
// salary posted as Tally's own payroll voucher, the way Daily Check posts its journals (data.js approveJournal):
//   1. may it be posted here: the client's posting company and Tally connected (asstEntries postGate), and the bridge
//      that posts it 2.5.18 or later (an older bridge has no FinComPayrollImport): else "Install FinCom Bridge 2.5.18"
//   2. the second check: the night's entry is still what the books make (again.js recheck: the sheet kept with the books,
//      nothing booked since), the vouchers made again from the books now, every employee and pay head one Tally has
//      (the payroll FinCom read from Tally: Payroll.data(); no new Tally request), the bridge's own rules met, the same
//      gross and net as the night's entry, and (on the Payroll page) the very vouchers the person was shown
//   3. the claim (migration 208 entry_claim: ready -> approving, one person at a time), so two people never post it twice
//   4. each voucher in a posting of its own (Bridge.post: the bridge here or the cloud's queue; the bridge posts a payroll
//      voucher alone too), its draft kept with the client's books (asstEntries Drafts, "dc-tp-<yyyymm>-<client>-p<n>", the night's
//      dedupe), the bridge's own check by FinCom's id against posting twice
//   5. the proof: Tally's answer for each voucher (created, with its voucher id) or Tally's refusal in plain words; then
//      entry_approved, or entry_release so it can be tried again
// Loaded only with the Payroll page or an Approve of a payroll entry (a lazy chunk).
import * as TP from "./tallyPayroll.js";
import { monLabel, inr } from "./payrollSheet.js";
import { sheetMonth, earningHead, notSalaryHeadName } from "../../../server/_shared/nightchecks.js";
import { partsIn, tpPrefix, tpIdRe, tpClient, tpPartNo, tpOld } from "../../../server/_shared/tpparts.js";
import { linesOf } from "../../../server/_shared/dailyjournals.js";
import { hiddenNamesFor } from "./hiddenNames.js";
import { leftOutOf, keyOf as loKey, fpOf as vFp } from "../../../server/_shared/payrollleftout.js";

// (next-payroll-xml) 2.5.30: the payroll voucher carries the salary payable's party line, as Tally took it by XML import;
// a bridge of 2.5.18 to 2.5.29 refuses that voucher before it reaches Tally (its pin takes the older shape only), so
// nothing goes to an older bridge: the page says to install 2.5.30
export const NEED = "2.5.30";
export const OLD_BRIDGE = "Install FinCom Bridge " + NEED + " from the Tally page, then press Post again";
export const CHANGED = "Changed since last night. Run again.";
/* global S, CO, Bridge, TCloud, Cloud, Payroll, tallyVia, tallyUpdateNow, canWrite */
// the app's globals (legacy.js declares them with const: names in the page's global scope, not properties of window),
// read when used; the tests hand in their own (env.g)
const G = {
  get S() { return typeof S === "object" ? S : undefined; }, get CO() { return typeof CO === "function" ? CO : undefined; },
  get Bridge() { return typeof Bridge === "object" ? Bridge : undefined; }, get TCloud() { return typeof TCloud === "object" ? TCloud : undefined; },
  get Cloud() { return typeof Cloud === "object" ? Cloud : undefined; }, get Payroll() { return typeof Payroll === "object" ? Payroll : undefined; },
  get tallyVia() { return typeof tallyVia === "function" ? tallyVia : undefined; }, fetch: (...a) => fetch(...a),
  get tallyUpdateNow() { return typeof tallyUpdateNow === "function" ? tallyUpdateNow : undefined; },
  get canWrite() { return typeof canWrite === "function" ? canWrite : undefined; },
  get PcName() { return typeof PcName === "object" ? PcName : undefined; },
  get document() { return typeof document === "object" ? document : undefined; }, now: () => Date.now(),
};
const P = (x) => Math.round((Number(x) || 0) * 100);
const cap1 = (w) => String(w || "").charAt(0).toUpperCase() + String(w || "").slice(1);
const vkey = (v) => String(v || "").split(".").map((x) => String(parseInt(x, 10) || 0).padStart(3, "0")).join(".");
export const bridgeOk = (v) => !!String(v || "").trim() && vkey(v) >= vkey(NEED);
const errWords = (x) => String((x && x.message) || x || "").replace(/^.*?ERROR:\s*/, "");
const iso = (d) => { const t = String(d || "").replace(/-/g, ""); return /^\d{8}$/.test(t) ? t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6, 8) : ""; };
export const lastDay = (ym) => ym.slice(0, 4) + "-" + ym.slice(4, 6) + "-" + String(new Date(Date.UTC(+ym.slice(0, 4), +ym.slice(4, 6), 0)).getUTCDate()).padStart(2, "0");
export const voucherIdOf = (ym, i, cid) => tpPrefix(ym, cid) + (i + 1);   // dc-tp-<yyyymm>-<client>-p<n> (tpparts.js)
export const dedupeOf = (ym) => "payroll:" + ym;

// ---------------------------------------------------------------- the bridge that will post it
// (review 2) the bridge that will post it, as Bridge.post routes it (src/js/24-tally-bridge.js, B11): every posting goes
// through the cloud's queue when the client's books are in FinCom's cloud (TCloud.has), also with a bridge on this
// computer, so the bridge asked is the one the queue hands it to (TCloud.postThrough); straight to the bridge here only
// when the cloud is not there for this client
// next-fix-no-names: where a part went, as a page says it: the bridge's computer by its label ("Computer 2", "this
// computer"), found by the bridge's id kept with it; else the name kept ("PC · login", from before) said by its label too.
// What is kept (where) stays as it always was
export function whereSay(x, g = G) {
  const w = String((x && x.where) || ""), id = String((x && (x.via || x.id)) || "").replace(/^bridge:/, ""), N = g.PcName;
  if (!N) return w;
  try { const r = id && g.TCloud && g.TCloud.bridgesHeard ? g.TCloud.bridgesHeard().find((b) => b.id === id) : null; if (r && r.device) return N.label(r.device.id); } catch (e) { /* not read yet */ }
  return !w || w === "this computer" ? w : N.ofHost(w.split(" · ")[0]);
}
// next-fix-pay-checking (staging 15-Dec-2026: "Checking which computer will post…" for good): whether a posting of this
// client goes through FinCom's cloud. Bridge.post (src/js/24, B11) reads the client's books in the cloud first when this
// page has not (TCloud.status) and then goes through the cloud's queue when they are there; so the page does the same:
// the books read and there (TCloud.has), or not read yet while the client's company is linked on one of the firm's
// computers (tally_companies). Books read and none there: not the cloud's route, as Bridge.post decides
export function viaCloudFor(co, T) {
  if (!co || !T || typeof T.has !== "function" || (typeof T.on === "function" && !T.on())) return false;
  if (T.has(co.id)) return true;
  const s = T.st && T.st[co.id], p = T.pane || {};
  return !(s && Array.isArray(s.books)) && Array.isArray(p.companies) && p.companies.some((c) => c && c.client_id === co.id && c.company && c.device_id);
}
export function postingBridge(co, g = G) {
  try {
    const T = g.TCloud, viaCloud = viaCloudFor(co, T);
    if (viaCloud && typeof T.postThrough === "function") {
      const t = T.postThrough(co);
      return t ? { version: String(t.version || ""), where: [t.computer, t.user].filter(Boolean).join(" · "), id: t.id ? "bridge:" + String(t.id) : "", cloud: true, caps: [].concat(t.caps || []), hiddenNames: [].concat(t.hiddenNames || []) } : { version: "", where: "", id: "", cloud: true, caps: [], hiddenNames: [] };
    }
    // (sixth review) one key for the computer on both paths: the bridge's own id (go-<install id>, as the cloud hears it)
    const st = (g.Bridge && g.Bridge.st) || {}, c = g.Bridge && typeof g.Bridge.cfg === "function" ? g.Bridge.cfg() || {} : {}, bid = String(st.bridgeId || c.bridgeId || "");
    return { version: String(st.version || ""), where: "this computer", id: bid ? "bridge:" + bid : "", caps: [].concat(st.caps || []), hiddenNames: [].concat(st.hiddenNames || []), up: st.state === "ok" };
  } catch (e) { return { version: "", where: "", failed: String((e && e.message) || e || "") }; }
}
// (next-fix-payroll-flow, the owner 09-Dec-2026: "asked to update the bridge" with 2.5.24 posting) what FinCom knows of the
// bridge that will post: {state: "ok" | "old" | "unknown" | "none", version, where, words}. "old" only when that bridge is
// known and older than NEED; not heard yet (the computers not read, or no version given): "unknown", never "update"; the
// cloud's queue with no bridge to take it: "none", in the cloud's own no-target words
// bridge 2.5.27 (exactnames2527.go): the payroll masters of this client's Tally company whose name in Tally carries a
// hidden character (a line break at its end, a tab, extra spaces), each {kind, name, exact, words}; a warning only: the
// bridge posts each exactly as Tally has it. [] when the posting bridge says none (or is older)
export const PAYROLL_KINDS = ["employee", "payHead", "ledger", "costCategory", "voucherType"];
export function hiddenNamesOf(co, g = G, kinds = PAYROLL_KINDS) {
  try {
    const list = postingBridge(co, g).hiddenNames || [];
    if (!co || !list.length) return [];
    const names = [co.postTo, co.tallyName, co.name].map((x) => String(x || "").trim()).filter(Boolean);
    for (const n of names) { const r = hiddenNamesFor(list, n, kinds); if (r.length) return r; }
    return [];
  } catch (e) { return []; }
}
export const CHECKING = "Checking which computer will post…";
// next-fix-pay-checking: how long the page says "Checking…" at most before it says why in plain words (with Check again)
export const SETTLE_MS = 8000;
export const CHECK_AGAIN = "Check again";
// why the posting bridge is not known, in plain words (never a computer's name or a Windows login: an error's own words go
// through PcName.scrub): "" while it may still come (not settled yet and nothing failed). o.settled: the computers and the
// books were asked (or SETTLE_MS went by); o.page: the Payroll page, which has Check again (Daily Check's Approve has not)
function notKnownWhy(co, br, g, o) {
  const T = g.TCloud, p = (T && T.pane) || null, company = (() => { try { return (T && T.companyOf && T.companyOf(co && co.id)) || (co && (co.postTo || co.tallyName || co.name)) || "this company"; } catch (e) { return (co && co.name) || "this company"; } })();
  const page = !!(o && o.page), again = page ? " Press " + CHECK_AGAIN + "." : " Try again in a minute.";
  const sc = (x) => { const t = String(x || "").replace(/[.\s]+$/, ""); try { const N = g.PcName; return N && typeof N.scrub === "function" ? String(N.scrub(t)) : t; } catch (e) { return t; } };
  const on = !!(T && (typeof T.on !== "function" || T.on()));
  if (on && p && p.err && !Array.isArray(p.devices)) return "FinCom could not read the firm’s computers just now (" + sc(p.err) + "), so it cannot tell which one will post." + again;
  if (!(o && o.settled)) return "";
  if (br.failed) return "FinCom could not work out which computer will post " + company + " (" + sc(br.failed) + ")." + again;
  if (!on) return "FinCom’s cloud is not connected on this page, and no FinCom Bridge answers on this computer." + again;
  if (br.cloud && p && !Array.isArray(p.devices)) return "FinCom has not been able to read the firm’s computers yet, so it cannot tell which one will post " + company + "." + again;
  if (!br.cloud) return "FinCom’s cloud has no copy of " + company + "’s books yet, and no FinCom Bridge answers on this computer. Open " + company + " in Tally on the Tally computer with FinCom Bridge running, then " + (page ? "press " + CHECK_AGAIN : "post again") + ".";
  return "FinCom cannot tell yet which computer will post " + company + "." + again;
}
export function bridgeState(co, g = G, o = {}) {
  const br = postingBridge(co, g), v = String(br.version || "").trim();
  if (v) return Object.assign({}, br, bridgeOk(v) ? { state: "ok", words: "" } : { state: "old", words: OLD_BRIDGE + " (" + (whereSay(br, g) || "the posting computer") + " has " + v + ", " + NEED + " is needed)" });
  // (review 7) a bridge that is there (the cloud's posting target, or this computer's bridge answering) but names no
  // version: one from before versions were said, so older than NEED; never left on "Checking…"
  if ((br.cloud && br.id) || (!br.cloud && br.up)) return Object.assign({}, br, { state: "old", words: OLD_BRIDGE + " (" + (whereSay(br, g) || "the posting computer") + " has an older bridge, " + NEED + " is needed)" });
  try {
    const T = g.TCloud, pane = T && T.pane;
    if (br.cloud && pane && pane.devices && !br.id) {
      const company = T.companyOf ? T.companyOf(co.id) : "";
      if (typeof T.noTargetWords === "function") return Object.assign({}, br, { state: "none", words: T.noTargetWords(company || (co && co.name) || "this company") });
    }
  } catch (e) { /* not read yet */ }
  const why = notKnownWhy(co, br, g, o);
  if (why) return Object.assign({}, br, { state: "none", words: why, retry: true });
  return Object.assign({}, br, { state: "unknown", words: CHECKING });
}
// next-fix-pay-checking: what the page needs to know the posting bridge, asked when it is not known: the client's books in
// the cloud (TCloud.status: not read yet, or none there) and the firm's computers (TCloud.refreshPane: never read, or the
// last read failed; a background read, {soon: true}, joining one going on); o.force (Check again): both asked again, a
// full read. Never waits longer than o.limit (SETTLE_MS): a read that does not answer leaves the page saying why, never
// "Checking…" for good. One ask a client at a time (the one going on is returned). o.timed (the page's own ask every
// 20 s): not while the tab is hidden, and after each ask that did not make it known, the next waits twice as long (20 s,
// 40 s ... at most 5 minutes). true: all asked answered in time (and nothing failed)
// (review F1) what holds a JOURNAL's Post back for the posting bridge: only a bridge known to be missing (state "none"
// without retry); one not known yet is said beside the button (retry), never holding the journal back
export const journalBridgeWait = (br) => (br && br.state === "none" && !br.retry ? String(br.words || "") : "");
export const ASK_MS = 20000, ASK_MAX_MS = 5 * 60000;
export const asks = { by: new Map(), back: new Map() };
export function ensureBridgeKnown(co, o = {}, g = G) {
  const T = g.TCloud, force = !!(o && o.force), now = typeof g.now === "function" ? g.now() : Date.now();
  if (!co || !T || (typeof T.on === "function" && !T.on())) return Promise.resolve(false);
  const cid = co.id, run = asks.by.get(cid);
  if (run) return run;
  if (!force && o && o.timed) {
    const d = g.document;
    if (d && d.visibilityState === "hidden") return Promise.resolve(false);
    const b = asks.back.get(cid);
    if (b && now < b.next) return Promise.resolve(false);
  }
  const jobs = [], p = T.pane;
  try {
    if (typeof T.status === "function" && (force || !(typeof T.has === "function" && T.has(cid)))) jobs.push(Promise.resolve().then(() => T.status(cid, force)));
    if (typeof T.refreshPane === "function" && p && (force || !Array.isArray(p.devices) || p.err)) jobs.push(Promise.resolve().then(() => T.refreshPane(force ? undefined : { soon: true })));
  } catch (e) { return Promise.resolve(false); }
  if (!jobs.length) { asks.back.delete(cid); return Promise.resolve(true); }
  const pr = (async () => {
    let timer = null;
    const late = new Promise((r) => { timer = setTimeout(() => r(false), Number(o && o.limit) || SETTLE_MS); });
    const r = await Promise.race([Promise.allSettled(jobs).then((xs) => xs.every((x) => x.status === "fulfilled")), late]);
    clearTimeout(timer);
    const s = T.st && T.st[cid], known = r && !(T.pane && T.pane.err) && !!(s && Array.isArray(s.books) && !s.err);
    if (known) asks.back.delete(cid);
    else { const b = asks.back.get(cid), wait = b ? Math.min(b.wait * 2, ASK_MAX_MS) : ASK_MS; asks.back.set(cid, { wait, next: (typeof g.now === "function" ? g.now() : Date.now()) + wait }); }
    return known;
  })().finally(() => { if (asks.by.get(cid) === pr) asks.by.delete(cid); });
  asks.by.set(cid, pr);
  return pr;
}
// the FinCom Bridge setup this site hands out (assets/bridge-go/latest.json, as the Tally page reads it)
export async function setupLink(fetchFn = G.fetch) {
  try {
    const r = await fetchFn("assets/bridge-go/latest.json", { cache: "no-store" });
    const m = r && r.ok ? await r.json() : null, s = m && m.setup;
    if (!s || !s.url) return null;
    const file = String(s.url).split("/").pop();
    return { file, version: String(s.version || ""), href: "assets/bridge-go/" + file + (s.sha256 ? "?v=" + String(s.sha256).slice(0, 12) : "") };
  } catch (e) { return null; }
}

// ---------------------------------------------------------------- the month's vouchers, and what Tally must have first
export const monthRows = (b, ym) => ((b && b.salary) || []).filter((r) => sheetMonth(r) === ym);
export const payData = (g = G) => { try { return typeof g.Payroll === "object" && g.Payroll ? g.Payroll.data() : {}; } catch (e) { return {}; } };
export function payableOf(co, ledgers) {
  const l = ledgers || [];
  return co && co.payrollPayable && l.includes(co.payrollPayable) ? co.payrollPayable : l.find((x) => /salar(y|ies).*payable|payable.*salar/i.test(x)) || "";
}
// the voucher types a payroll voucher can be entered with (the Payroll page's picker): Tally's own "Payroll" and every
// type the books' payroll entries carry
export function vchTypesOf(pay, b) {
  const t = new Set(["Payroll"]);
  Object.values((pay && pay.vouchers) || {}).forEach((v) => { if (v && v.type && /payroll|salary|pay\s*slip/i.test(v.type)) t.add(String(v.type)); });
  ((b && b.vouchers) || []).forEach((v) => { if (v && /payroll/i.test(String(v.type || ""))) t.add(String(v.type)); });
  return Array.from(t).sort((a, c) => (a === "Payroll" ? -1 : c === "Payroll" ? 1 : a.localeCompare(c)));
}
// (review B1) a payroll entry already in Tally for the month that FinCom did not post (no TDSDesk:dc-tp-<yyyymm>- in its
// narration): Tally's payroll read (Payroll.data(): the entries with pay-head allocations) and the books' payroll-type
// vouchers. Posting would book the month twice: refused, with the entry named. (re-review 1) only an entry paying an
// earning counts: one touching only the employer's contributions, gratuity and the like is not salary. (re-review 6) the
// narration from the books, else from Tally's payroll read; an entry whose narration FinCom has neither way is unknown
// (read the books again), never called one FinCom did not post
export function payrollInTally(ym, pay, b) {
  const tag = "TDSDesk:dc-tp-" + ym + "-", V = new Map(((b && b.vouchers) || []).filter((v) => v && v.id).map((v) => [String(v.id), v])), out = [], unknown = [];
  const inMonth = (d) => String(d || "").replace(/-/g, "").slice(0, 6) === ym, heads = (pay && pay.heads) || {};
  const earn = (h) => earningHead(h, (heads[h] || {}).type || "");
  const seen = new Set(), add = (id, day, type, no, narr) => {
    if (seen.has(id)) return; seen.add(id);
    const x = { id, day: String(day || "").replace(/-/g, ""), type, no };
    if (narr == null) unknown.push(x); else if (!String(narr).includes(tag)) out.push(x);
  };
  const pv = (pay && pay.vouchers) || {};
  ((pay && pay.allocs) || []).forEach((a) => { if (!a || !inMonth(a.day) || !earn(a.head)) return; const v = V.get(String(a.guid)), h = pv[a.guid] || {};
    add(String(a.guid), a.day, h.type || (v && v.type) || "", h.no || (v && v.no) || "", v && v.narr != null ? v.narr : h.narr != null ? h.narr : null); });
  V.forEach((v, id) => { if (!v.cancel && !v.opt && /payroll/i.test(String(v.type || "")) && inMonth(v.date) && (v.ent || []).some((e) => e.a < 0 && (heads[e.l] ? earn(e.l) : !notSalaryHeadName(e.l) && !/payable/i.test(e.l)))) add(id, v.date, v.type, v.no, v.narr || ""); });
  out.unknown = unknown;
  return out;
}
const dmy = (d) => (/^\d{8}$/.test(d) ? d.slice(6, 8) + "-" + d.slice(4, 6) + "-" + d.slice(0, 4) : d);
const named = (xs) => xs.slice(0, 2).map((x) => [x.type, x.no ? "no. " + x.no : "", dmy(x.day)].filter(Boolean).join(" ")).join("; ") + (xs.length > 2 ? "; and " + (xs.length - 2) + " more" : "");
// (next-fix-payroll-flow) the sheet's employees that are not employees in Tally's payroll, as FinCom read them (names
// compared without case, spaces or punctuation: tallyPayroll's own key). {known: false} when FinCom has no list of Tally's
// employees yet: nothing is held back for it (Tally answers). No saved sheet-to-Tally employee mapping exists to consult
const nkey = (s) => String(s || "").toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
export function employeesCheck(rows, pay) {
  const emps = ((pay && pay.employees) || []).filter((e) => e && e.name && !e.group && !e.gone), have = new Set(emps.map((e) => nkey(e.name)));
  if (!emps.length) return { known: false, missing: [] };
  const missing = [];
  (rows || []).forEach((r) => { const n = String((r && r.name) || "").trim(); if (n && !have.has(nkey(n)) && !missing.includes(n)) missing.push(n); });
  return { known: true, missing };
}
// o: {co, ym, rows, date, pay (Payroll.data()), ledgers (the client's Tally ledger names), books (S.books), payable (the
// night entry's party, when it names one), skip (employees already in Tally in parts accepted as they are), partNo,
// parts (the numbering of the rest)} -> {vouchers, missing (sheet heads with no pay head picked), problems (plain words:
// what Tally lacks, what the bridge could not take), payable}
export function prepare(o0) {
  // (next-payroll-easy) the employees Tally already has a payroll entry for this month, left out on the Payroll page
  // (co.payrollLeftOut: payrollleftout.js), are not in the voucher, as the night's builder leaves them out; Tally's entries
  // passed over (theirs, and those included anyway) are no "payroll entry FinCom did not post"
  const ph = ((o0.pay || {}).heads) || {};
  const lo = leftOutOf(o0.co, o0.ym, { vouchers: ((o0.books || {}).vouchers) || [], allocs: ((o0.pay || {}).allocs) || [], earn: (h) => earningHead(h, (ph[h] || {}).type || "") }), o = lo.names.size ? Object.assign({}, o0, { rows: (o0.rows || []).filter((r) => !lo.names.has(loKey(r && r.name))) }) : o0;
  const co = o.co || {}, pay = o.pay || {}, heads = pay.heads || {};
  const emps0 = (pay.employees || []).filter((e) => e && e.name && !e.group && !e.gone);
  // (next-fix-payroll-flow) Tally's employees not read yet (its pay heads are): the sheet's names go as they are, and
  // Tally answers for any it lacks (said plainly: refusalWords)
  const empUnknown = !emps0.length && Object.keys(heads).length > 0;
  const emps = empUnknown ? Array.from(new Set((o.rows || []).map((r) => String((r && r.name) || "").trim()).filter(Boolean))).map((name) => ({ name })) : emps0;
  // (next-fix-payroll-redesign) the pay heads of the Payroll page's step 2 table (co.payrollLines: in Tally a pay head is a
  // ledger, so the one table serves the voucher and the journal), before the earlier picks (co.payHeadPlan)
  const lines = linesOf(co), { plan, missing } = TP.payHeadPlan(o.rows || [], heads, Object.assign({}, co.payHeadPlan || {}, lines));
  // a head the table puts on a ledger that is no pay head of Tally's: asked for (never quietly another pay head instead)
  Object.keys(plan).forEach((k) => { if (lines[k] && !(lines[k] in heads)) { delete plan[k]; missing.push(k); } });
  // the ledger picked on Payroll (the table's net line, else the earlier pick); else the one the night's entry names; else one
  // named like salary payable
  const L = o.ledgers || [], payable = lines.net && L.includes(lines.net) ? lines.net : co.payrollPayable && L.includes(co.payrollPayable) ? co.payrollPayable : o.payable && L.includes(o.payable) ? o.payable : payableOf(co, L);
  const read = emps0.length > 0 || Object.keys(heads).length > 0;
  const no = o.partNo || ((i) => i + 1);
  // (212's approval) a client whose FinCom id has no letter or digit has no mark of its own: never the shared one; said
  // first, and nothing is posted
  const noMark = !tpClient(co.id);
  const out = TP.payrollVouchers({ id: "dc-tp-" + o.ym, idOf: (i) => (noMark ? "dc-tp-" + o.ym + "-none-p" + (o.idNo || no)(i) : voucherIdOf(o.ym, (o.idNo || no)(i) - 1, co.id)), date: o.date || lastDay(o.ym), label: monLabel(o.ym), type: co.payrollVchType || "Payroll",
    payable, rows: o.rows || [], plan, employees: emps, skip: o.skip, partNo: o.partNo, parts: o.parts });
  let problems = out.problems.filter((p) => !/^Pick the pay head for /.test(p));
  if (!read) problems = ["FinCom has not read this company’s payroll from Tally yet (its employees and pay heads). Open the company in Tally and read the books again"];
  if (!payable && (o.ledgers || []).length) problems = problems.filter((p) => p !== "Pick the salary payable ledger").concat(["Tally has no salary payable ledger FinCom can tell (a ledger named like “Salary Payable”). Create it in Tally, or pick it on Payroll"]);
  const there0 = payrollInTally(o.ym, pay, o.books), there = there0.filter((x) => !lo.vouchers.has(String(x.id)));
  there.unknown = there0.unknown.filter((x) => !lo.vouchers.has(String(x.id)));
  if (there.unknown.length) problems = ["FinCom’s copy of the books does not have the payroll entr" + (there.unknown.length === 1 ? "y" : "ies") + " of " + monLabel(o.ym) + " Tally has (" + named(there.unknown) + ") yet. Read the books again, so FinCom can tell whether it posted " + (there.unknown.length === 1 ? "it" : "them")].concat(problems);
  if (there.length) problems = ["Tally already has a payroll entry for " + monLabel(o.ym) + " that FinCom did not post (" + named(there) + "). Check it in Tally: FinCom does not post the month twice"].concat(problems);
  // (re-review S3) one carrying someone besides those left out or included: named, so the person knows who
  lo.partial.filter((x) => x.uncovered.length && there.some((t) => String(t.id) === x.vid)).forEach((x) => { problems = ["Tally’s payroll voucher " + (x.no || x.vid) + " for " + monLabel(o.ym) + " also carries " + x.uncovered.join(", ") + ", who " + (x.uncovered.length === 1 ? "is" : "are") + " not left out or included here: FinCom does not post the month while it could book " + (x.uncovered.length === 1 ? "them" : "them") + " twice. Check that voucher in Tally"].concat(problems); });
  if (noMark) problems = ["This client’s FinCom id has no letter or digit, so FinCom cannot mark its payroll in Tally. Ask FinCom support"].concat(problems);
  return { vouchers: missing.length || problems.length ? [] : out.vouchers, missing, problems, payable, plan,
    // (next-fix-payroll-flow) the pre-check: employees Tally's payroll lacks, and (a warning only) pay heads never set up for
    // an employee Tally has
    employees: Object.assign(employeesCheck(o.rows, pay), { gaps: emps0.length ? payHeadGaps(out.vouchers.flatMap((v) => v.employees), pay) : [] }), leftOut: lo.out };
}
// ---------------------------------------------------------------- not booked twice (next-payroll-easy)
// (the owner, 15-Dec-2026: a test voucher typed in Tally for November would have doubled one employee's salary) the
// entries Tally's day book already has for the month that FinCom did not post and that name an employee on the sheet:
//   - a payroll voucher (Tally's payroll read: its employees by pay head): one entry a person on the sheet it carries,
//     {name (as on the sheet), vid, no, type, day, amount (their earnings in it), emps (EVERY employee it carries, as Tally
//     names them), kind: "payroll"}; FinCom leaves those people out (payrollleftout.js) unless included anyway
//   - (review of d43c2619a) a journal crediting the salary payable that names employees on the sheet (its cost centres,
//     else its narration, the longest name first: "Amit" never inside a matched "Amit Kumar"): one entry a journal,
//     {vid, no, type, day, amount (its credit to the payable), names, kind: "journal"}. Never left out by FinCom: a journal
//     naming one employee may carry everyone's salary, so the month waits for the person's answer
export function dupGuard(o) {
  const ym = o.ym, pay = o.pay || {}, b = o.books || {}, payable = String(o.payable || ""), heads = pay.heads || {}, out = [];
  const sheet = new Map(); (o.rows || []).forEach((r) => { const k = loKey(r && r.name); if (k && !sheet.has(k)) sheet.set(k, String(r.name).trim()); });
  if (!sheet.size) return out;
  const V = new Map(((b && b.vouchers) || []).filter((v) => v && v.id).map((v) => [String(v.id), v]));
  const inMonth = (d) => String(d || "").replace(/-/g, "").slice(0, 6) === ym;
  // the month's payroll entries FinCom did not post (payrollInTally: an earning paid in them), by employee
  const there = payrollInTally(ym, pay, b), ids = new Set(there.map((x) => String(x.id)));
  const per = new Map(), carries = new Map();
  ((pay.allocs) || []).forEach((a) => { if (!a || !ids.has(String(a.guid)) || !inMonth(a.day)) return; const g = String(a.guid), k = loKey(a.employee);
    if (k) { const c = carries.get(g) || new Map(); if (!c.has(k)) c.set(k, String(a.employee).trim()); carries.set(g, c); }
    if (!sheet.has(k)) return;
    const key = g + "|" + k, e = per.get(key) || { vid: g, k, earn: 0 };
    if (earningHead(a.head, (heads[a.head] || {}).type || "")) e.earn += -(Number(a.amt) || 0);
    per.set(key, e); });
  per.forEach((e) => { const x = there.find((t) => String(t.id) === e.vid) || {};
    out.push({ name: sheet.get(e.k), vid: e.vid, no: String(x.no || ""), type: String(x.type || "Payroll"), day: String(x.day || ""), amount: Math.round(Math.abs(e.earn) * 100) / 100,
      emps: Array.from((carries.get(e.vid) || new Map()).values()), fp: vFp(V.get(e.vid)), kind: "payroll" }); });
  // a journal to the salary payable naming employees on the sheet (not FinCom's own: TDSDesk: in its narration)
  const words = (t) => " " + String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim() + " ";
  const longest = Array.from(sheet.entries()).sort((x, y) => words(y[1]).length - words(x[1]).length);
  if (payable) V.forEach((v, id) => {
    if (v.cancel || v.opt || ids.has(id) || !inMonth(v.date) || /payroll/i.test(String(v.type || "")) || String(v.narr || "").includes("TDSDesk:")) return;
    const cr = (v.ent || []).filter((e) => e && e.l === payable && Number(e.a) > 0).reduce((s, e) => s + Number(e.a), 0);
    if (!cr) return;
    const centres = new Set(((pay.allocs) || []).filter((a) => a && String(a.guid) === id).map((a) => loKey(a.employee)));
    let narr = words(v.narr);
    const names = [];
    longest.forEach(([k, name]) => { const w = words(name);
      if (centres.has(k)) { names.push(name); return; }
      if (w.trim() && narr.includes(w)) { names.push(name); narr = narr.split(w).join(" | "); } });
    if (names.length) out.push({ vid: id, no: String(v.no || ""), type: String(v.type || "Journal"), day: String(v.date || "").replace(/-/g, ""), amount: Math.round(cr * 100) / 100, names, fp: vFp(v), kind: "journal" });
  });
  return out;
}
const MON3 = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const monShort = (ym) => (/^\d{6}$/.test(String(ym || "")) ? MON3[Number(ym.slice(4, 6)) - 1] + " " + ym.slice(0, 4) : String(ym || ""));
const rupees = (a) => "₹" + Number(a).toLocaleString("en-IN", { maximumFractionDigits: 2 });
// "Arun Mehta already has a payroll entry in Tally for Nov 2026 (voucher 11, ₹1,03,500)"; a journal: the question,
// "Tally has a salary journal for Nov 2026 (journal 7, ₹5,00,000) naming Amit Kumar. Is this month's salary already in it?"
export function dupWords(d, ym) {
  if (d.kind === "journal") return "Tally has a salary journal for " + monShort(ym) + " (" + [d.no ? "journal " + d.no : d.type, d.amount ? rupees(d.amount) : ""].filter(Boolean).join(", ") + ") naming " + (d.names || []).join(", ") + ". Is this month’s salary already in it?";
  return d.name + " already has a payroll entry in Tally for " + monShort(ym) + " (" + [d.no ? "voucher " + d.no : d.type, d.amount ? rupees(d.amount) : ""].filter(Boolean).join(", ") + ")";
}
// ---------------------------------------------------------------- Tally's answer, in plain words
const MASTER = [[/employee/i, "employee", "Create it in Tally (Payroll › Employee)"], [/pay\s*head/i, "pay head", "Create it in Tally (Payroll › Pay Head)"],
  [/voucher\s*type/i, "voucher type", "Create a Payroll voucher type in Tally, or pick the one this company uses"], [/cost\s*category/i, "cost category", "Create it in Tally"],
  [/ledger/i, "ledger", "Create it in Tally"]];
// (next-fix-payroll-flow, the owner 09-Dec-2026) Tally's refusal, said as one: a reply that created nothing and carries
// Tally's exception text ("Tally's reply: created 0 of 1, exceptions 1: Cost Centre 'X' does not exist!") is "Tally
// refused", never "reply incomplete". A cost centre missing on a payroll voucher is an employee Tally's payroll lacks.
// -> "" when the message is no such refusal
export const EMP_FIX = "In Tally create the employee (Gateway of Tally › Create › Payroll Masters: Employee), then press Post again.";
export const empMissingWords = (n) => "Employee “" + n + "” is not in Tally's payroll. " + EMP_FIX;
export const empsMissingWords = (ns) => ns.length === 1 ? empMissingWords(ns[0]) : "Employees " + ns.slice(0, 8).map((n) => "“" + n + "”").join(", ") + (ns.length > 8 ? " and " + (ns.length - 8) + " more" : "") + " are not in Tally's payroll. In Tally create each employee (Gateway of Tally › Create › Payroll Masters: Employee), then press Post again.";
const unent = (s) => String(s || "").replace(/&apos;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
export function refusedCentres(msg) {
  const out = [], re = /Cost\s*Cent(?:re|er)\s*['"‘“]([\s\S]{1,200}?)['"’”]\s*does\s*not\s*exist/gi; let m;      // (review) lazy: "D'Souza" whole
  const s = unent(msg);
  while ((m = re.exec(s))) if (!out.includes(m[1].trim())) out.push(m[1].trim());
  return out;
}
// (the coordinator's finding on a real refusal, 09-Dec-2026) Tally says "Cost Centre 'X' does not exist!" also for an
// employee it HAS when a pay head in the voucher was never set up for them (their salary details): so a cost centre named
// is an employee missing only when FinCom's read of Tally's employees does not have it. ctx: {pay (Payroll.data()),
// employees ([{name, heads: [{head, amount}]}]: the voucher's)}
const SHORT = (h, pay) => { const t = String((((pay && pay.heads) || {})[h] || {}).stat || "") + " " + h;
  return /provident|\bpf\b|pf account/i.test(t) ? "PF" : /state insurance|\besic?\b/i.test(t) ? "ESI" : /professional/i.test(t) ? "professional tax" : /income\s*tax|\btds\b/i.test(t) ? "TDS" : h; };
export const shortHead = (h, pay) => SHORT(h, pay);   // "PF", "ESI", "professional tax", "TDS", else the pay head
const rsP = (a) => "₹" + Math.abs(Number(a) || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 });
// each employee of the voucher in Tally whose pay heads include one Tally never allocated to them (tally_cost_allocs: centre
// = employee, ledger = pay head): [{name, heads: [{head, amount}], history}] (history: any payroll entry of theirs at all)
export function payHeadGaps(employees, pay) {
  const al = (pay && pay.allocs) || [], by = new Map();
  al.forEach((a) => { const k = nkey(a && a.employee); if (!k) return; if (!by.has(k)) by.set(k, new Set()); by.get(k).add(String(a.head || "").toUpperCase().trim()); });
  const out = [];
  (employees || []).forEach((e) => { const had = by.get(nkey(e.name)), heads = (e.heads || []).filter((h) => !(had && had.has(String(h.head || "").toUpperCase().trim())));
    if (heads.length) out.push({ name: e.name, heads: heads.map((h) => ({ head: h.head, amount: h.amount })), history: !!had }); });
  return out;
}
export function gapWords(g, pay) {
  if (!g.history) return g.name + " has no payroll entry in Tally yet. Check that their salary details in Tally (Alter › Employee › Payroll Info) have " + g.heads.map((h) => SHORT(h.head, pay)).filter((x, i, a) => a.indexOf(x) === i).join(", ") + ", or Tally may refuse them.";
  const one = g.heads.map((h) => h.head + " " + rsP(h.amount)).join(", "), short = g.heads.map((h) => SHORT(h.head, pay)).filter((x, i, a) => a.indexOf(x) === i), sh = short.join(" and ");
  const pf = short.includes("PF") ? " / PF details" : "";
  // (next-fix-payroll-xml) what FinCom knows, said as that: Tally's past payroll entries, never its salary details
  return g.name + " has " + one + " on the sheet, but none of their past payroll entries in Tally has " + sh + ". If their salary details in Tally (Alter › Employee › Payroll Info" + pf + ") lack " + sh + ", Tally may refuse them: add it there, or remove it from the sheet.";
}
// a cost centre Tally named: an employee FinCom's copy of Tally lacks (said so, with the way to create them), else Tally's
// own words, plainly. (next-fix-payroll-xml, 11-Dec-2026) Tally's "Cost Centre 'X' does not exist!" for an employee
// FinCom's copy HAS is never read as a pay head (PF ...) missing for them: Tally did not say that. A pay head is said
// missing only when Tally names it (plainPayrollWhy, MASTER)
export function centreWords(names, ctx) {
  const pay = ctx && ctx.pay, emps = ((pay && pay.employees) || []).filter((e) => e && e.name && !e.group && !e.gone), have = new Set(emps.map((e) => nkey(e.name)));
  const q = (ns) => ns.map((n) => "“" + n + "”").join(", ");
  const tallySaid = (ns) => "Tally said: Cost Centre " + ns.map((n) => "'" + n + "'").join(", ") + " does not exist.";
  if (!emps.length) return tallySaid(names) + " FinCom has not read this company’s employees from Tally, so it can’t tell whether " + (names.length === 1 ? "that is an employee" : "they are employees") + " in Tally’s payroll. Check in Tally (Payroll › Employee), then press Post again.";
  // next-fix-pay-checking (staging 15-Dec-2026: the month's part 1 without "X", Tally still said "Cost Centre 'X' does not
  // exist!"): a name Tally gave that is not in the voucher sent is not about the employees sent; leaving it out again
  // never helps, and it is said so
  const sent = ctx && Array.isArray(ctx.employees) && ctx.employees.length ? new Set(ctx.employees.map((e) => nkey(e && e.name))) : null;
  const outside = sent ? names.filter((n) => !sent.has(nkey(n))) : [];
  const head = outside.length ? [tallySaid(outside) + " " + q(outside) + (outside.length === 1 ? " was" : " were") + " not in the voucher FinCom sent, so Tally refused it for how " + q(outside) + (outside.length === 1 ? " is" : " are") + " set up in Tally itself, not for the employees sent: leaving them out again does not help. In Tally open " + q(outside) + " (Alter › Payroll Masters › Employee): check the name (an extra space or a line break at its end), that the employee is active, and that no pay head or the salary payable ledger allocates to them; then post again."] : [];
  names = names.filter((n) => !outside.includes(n));
  const missing = names.filter((n) => !have.has(nkey(n))), there = names.filter((n) => have.has(nkey(n)));
  const w = head.concat([missing.length ? empsMissingWords(missing) : ""]);
  if (there.length) w.push(tallySaid(there) + " FinCom’s copy of Tally has " + q(there) + " as " + (there.length === 1 ? "an employee" : "employees") + " in Tally’s payroll, so Tally refused the voucher as it was sent, not for a missing employee.");
  return w.filter(Boolean).join(" ");
}
// (review 3) a refusal only when Tally created and altered nothing and counted errors or exceptions (the bridge's
// replyLine: "created C of N[, altered A][, errors E][, exceptions X][, ignored I]: <LINEERROR> | ..."); (next-fix-payroll-
// xml) with no LINEERROR at all ("created 0 of 1, exceptions 1") it is a refusal too, said as one: never "reply incomplete"
export function refusalWords(msg, x, ctx) {
  const s = unent(msg).replace(/^Failed:\s*/i, "").trim();
  const m = s.match(/created\s+(\d+)\s+of\s+\d+((?:,\s*(?:altered|errors|exceptions|ignored)\s+\d+)*)\s*(?::\s*([\s\S]+))?$/i);
  const cnt = (k) => { const a = m && m[2].match(new RegExp(k + "\\s+(\\d+)", "i")); return a ? Number(a[1]) : x && x[k] != null && x[k] !== "" ? Number(x[k]) || 0 : 0; };
  const created = m ? Number(m[1]) : x && x.created != null && x.created !== "" ? Number(x.created) : NaN;
  if (created !== 0 || cnt("altered") > 0 || !(cnt("errors") > 0 || cnt("exceptions") > 0)) return "";
  const said = m ? String(m[3] || "").trim() : s.replace(/^Tally's reply:[^:]*:\s*/i, "").trim();
  if (/^Tally's reply:/i.test(said)) return "";
  if (!said) return "Tally refused it: it created nothing (" + ["errors", "exceptions"].filter((k) => cnt(k) > 0).map((k) => k + " " + cnt(k)).join(", ") + ") and gave no reason.";
  const cc = refusedCentres(said);
  if (cc.length) return "Tally refused it. " + centreWords(cc, ctx);
  return "Tally refused it: " + said;
}
// (next-payroll-xml, review) the bridge's own refusal of the payroll voucher at its shape check (its pin: 2.5.18 on,
// "FinCom Bridge refused to send this (it is not a request FinCom builds): the payroll posting is not one payroll voucher
// exactly as FinCom builds it; nothing was sent to Tally"; or the allow-list's words for it). The bridge refuses it before
// anything is noted or sent (sendImport: nothing reached Tally, its notes forgotten), so the id is free. Never a reply of
// Tally's: no created/errors/exceptions counted, no "Tally's reply", not refusedByTally, not held, sent or unanswered
const PIN_SAID = /FinCom Bridge refused to send this \(it is not a request FinCom builds\): the payroll posting is not one payroll voucher|is not on the bridge's allow-list of requests to Tally \([^)]*the payroll posting is not one payroll voucher/i;
export function bridgeShapeRefusal(x) {
  if (!x || x.ok === true || x.held || x.alreadySent || x.notAnswered || x.already || x.refusedByTally === true || x.accepted === true || x.needsReview === true || x.readBack) return false;
  const m = String(x.message || x.reason || "");
  if (!PIN_SAID.test(m) || !/nothing was sent to Tally/i.test(m) || /Tally's reply|created\s+\d+\s+of|<IMPORTRESULT>|LINEERROR/i.test(m)) return false;
  return ["created", "altered", "errors", "exceptions", "ignored"].every((k) => x[k] == null || x[k] === "" || Number(x[k]) === 0) && !String(x.vchId || x.lastVchId || x.tallyId || "").trim();
}
// next-auto-finish (the owner, 16-Dec-2026: "payroll entry should not wait for tally update.. it should go at any cost"):
// Tally's own reply for the part's request (one entry in it) says it made nothing: created 0 and altered 0, with errors or
// exceptions counted (exceptions: set aside in Tally's Import Exceptions, not in the books) and nothing ignored, no voucher
// id. Definitively not in Tally: the id is released at once, no day read. A send with no answer, or a reply that made or
// may have made something, is never this (settleParts: the day read after the send)
// bridge 2.5.31 appends why it gave no voucher number to the reply line ("Tally numbers Payroll by hand; FinCom could not work
// out the next number: <why>." or "FinCom sent no voucher number for Payroll, and <why>."): read apart from Tally's words
// (second review F5) and "Tally numbers X by hand; FinCom could not place the number in the entry."
const NUM_TAIL = /\s*(?:Tally numbers .{1,120}? by hand; FinCom could not (?:work out the next number: |place the number in the entry)|FinCom sent no voucher number for )[\s\S]*$/;
const replyOf = (x) => unent(String((x && (x.message || x.reason)) || "")).replace(NUM_TAIL, "");
export const numberWhyOf = (x) => String((x && x.numberWhy) || ((unent(String((x && (x.message || x.reason)) || "")).match(NUM_TAIL) || [""])[0])).trim().slice(0, 300);
export function madeNothing(x) {
  if (!x || x.ok === true || x.held || x.alreadySent || x.notAnswered || x.outcomeUnknown || x.already || x.alreadyThere || x.existed || alreadyIn(x)) return false;
  if (String(x.vchId || x.tallyId || "").trim()) return false;
  const m = replyOf(x).match(/created\s+(\d+)\s+of\s+(\d+)((?:,\s*(?:altered|errors|exceptions|ignored)\s+\d+)*)/i);
  const n = (k) => { if (x[k] !== null && x[k] !== undefined && x[k] !== "") return Number(x[k]); if (!m) return NaN; if (k === "created") return Number(m[1]); const a = m[3].match(new RegExp(k + "\\s+(\\d+)", "i")); return a ? Number(a[1]) : 0; };
  if ((x.batchN != null && x.batchN !== "" && Number(x.batchN) !== 1) || (m && Number(m[2]) !== 1)) return false;
  return n("created") === 0 && n("altered") === 0 && !(n("ignored") > 0) && (n("errors") > 0 || n("exceptions") > 0);
}
// set aside in Tally's Import Exceptions (exceptions counted, no line error): sent again under a fresh part id at once
// (the bridge's own mark, else its rule: exceptions with no error and no line of Tally's words after the counts)
// review F4 (16-Dec-2026): a missing ledger or master named, or a number the bridge gave: Tally holds that copy in its Import
// Exceptions and accepting it books it, so it is never the kind sent again (only "Voucher No. is missing", no number)
// (second review F2/F4, as the bank page and migration 234) a master "not found" / "could not find" too; numberGiven as the
// text "true"; words given as an object read as its JSON
const MISSING_MASTER = /does\s*not\s*exist|referenced master|not\s*found|could\s*not\s*find/i;
const wordsOf = (v) => [].concat(v === undefined || v === null ? [] : v).map((e) => (e && typeof e === "object" ? JSON.stringify(e) : String(e)));
// (third review LOW 3 / LOW 4) the bridge's number tail read apart before the master pattern (replyOf); numberGiven 1 as given
export const givenOf = (x) => !!x && (x.numberGiven === true || x.numberGiven === 1 || /^(true|1)$/i.test(String(x.numberGiven).trim()));
export const heldKindOf = (x) => !!x && (givenOf(x) || MISSING_MASTER.test(wordsOf(x.lineError).concat(wordsOf(x.tally_words), [replyOf(x)]).join(" ")));
// (third review M1, as the bank page's bankResendKind and migration 234) Tally's words allow a fresh send only when EVERY word
// segment is "Voucher No. is missing" (or there are none)
const VNO_SEG = /^voucher\s*(?:no\.?|number)\s*(?:is\s*)?missing\s*[.!]*$/i;
const afterCounts = (m) => String(m || "").replace(/^[\s\S]*?created \d+ of \d+(?:,\s*[a-z]+\s+\d+)*\s*:?/i, "");
const otherWordsOf = (x) => wordsOf(x.lineError).concat(wordsOf(x.tally_words), [afterCounts(replyOf(x))]).join(" | ").split(/\s*(?:\||;|\n)\s*/).map((g) => g.trim()).filter((g) => g && !VNO_SEG.test(g));
export const resendWordsOk = (x) => !!x && !otherWordsOf(x).length;
// (third review M2) older than 2.5.31, one rule with the bank page and migration 234: the posting bridge's version when kept,
// else sent before 2.5.31's commit (16-Dec-2026 12:38:26 UTC, commit 565f2c447); neither known: not older. (the review that
// passed) a full ISO time with a zone only, its date as written (no 30 February): as migration 234 and the bank page
export const NUMBERS_AT = "2026-12-16T12:38:26Z";
const ISO_AT = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):[0-5]\d:[0-5]\d(\.\d{1,9})?(Z|[+-](0\d|1[0-4]):[0-5]\d)$/;
function isoAt(at) {
  const a = String(at || "").trim(), m = a.match(ISO_AT); if (!m) return 0;
  const d = new Date(0); d.setUTCFullYear(+m[1], +m[2] - 1, +m[3]);
  return d.getUTCFullYear() === +m[1] && d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? Date.parse(a.replace(/(\.\d{3})\d+/, "$1")) || 0 : 0;
}
export function olderBridge(ver, sentAt) {
  const v = String(ver || "").trim();
  if (/^\d{1,4}\.\d{1,4}\.\d{1,6}$/.test(v)) return vkey(v) < vkey(NUMBERS_FROM);
  const t = isoAt(sentAt); return !!t && t < Date.parse(NUMBERS_AT);
}
// the marks an answer Tally made nothing of leaves on the part's send (postPart): Tally's other words, the number given, the
// send time and the posting bridge's version (the result's own, else the one it was posted through)
export function madeNothingMarks(x, via) {
  const ow = otherWordsOf(x || {});
  return Object.assign({ bridgeVer: String((x && x.bridgeVer) || (via && via.version) || ""), sentAt: String((x && x.sentAt) || "") },
    ow.length && exceptedOf(x) ? { otherWords: true, words: ow.join("; ").slice(0, 300) } : {}, givenOf(x) ? { numberGiven: true } : {});
}
// all the marks a send's answer leaves (postOne), from Tally's answer itself: also those Approve reads again from the cloud's
// own answer for a part set aside before its draft kept them (review C)
export function sendMarksOf(x, via) {
  const nw = numberWhyOf(x || {}), taken = (((replyOf(x || {}) + " " + [].concat((x && x.lineError) || []).join(" ")).match(/Voucher Number\s*['‘’"]([^'‘’"]{1,60})['‘’"]\s*already exists/i)) || [])[1];
  return Object.assign(madeNothingMarks(x, via), heldKindOf(x) && !givenOf(x) ? { missingMaster: true } : {}, nw ? { numberWhy: nw } : {},
    String((x && x.vchNumber) || "").trim() ? { vchNumber: String(x.vchNumber).slice(0, 60) } : {}, taken ? { numberTaken: taken } : {});
}
// a send set aside before its draft kept the marks of Tally's answer (none of them, not even the send time or version keys)
export const unmarkedSend = (s) => !!s && !("bridgeVer" in s) && !("sentAt" in s) && !s.numberWhy && !s.otherWords && !s.numberGiven && !s.missingMaster && !String(s.numberTaken || "").trim() && !String(s.vchNumber || "").trim();
export const parkedOf = (x) => { if (!x || heldKindOf(x)) return false; if (x.parked === true) return true; const m = replyOf(x);
  if (Number(x.errors) > 0 || /errors\s+[1-9]|LINEERROR/i.test(m) || /created\s+\d+\s+of\s+\d+[^:]*:\s*\S/i.test(m)) return false;
  return Number(x.exceptions) > 0 || /exceptions\s+[1-9]/i.test(m); };
export const PARKED_WARN = "Leave the copy Tally set aside in its Import Exceptions as it is: do not accept it there by hand, or the salary is booked twice.";
// review of cd839fdce (3): while the Payroll page shows "Deleted in Tally – post again" (whose words say to delete the copies,
// or to accept only one), "leave the copy as it is" would contradict it: said softer there, the same rule kept
const MASTER_ACCEPT = "Create it in Tally and accept the copy there;";
const MASTER_SOFT = "Create it in Tally, then either accept only ONE copy in Tally’s Import Exceptions and delete the others, or delete them all and use ‘Deleted in Tally – post again’;";
export const PARKED_SOFT = "Never accept a copy Tally set aside by hand and also post again here, or the salary is booked twice.";
export function softParked(x) {
  const f = (t) => (typeof t === "string" ? t.split(PARKED_WARN).join(PARKED_SOFT).split(MASTER_ACCEPT).join(MASTER_SOFT) : t);
  if (!x || typeof x !== "object") return f(x);
  return Object.assign({}, x, "why" in x ? { why: f(x.why) } : {}, "words" in x ? { words: f(x.words) } : {}, Array.isArray(x.proof) ? { proof: x.proof.map((r) => (r && typeof r === "object" ? Object.assign({}, r, { words: f(r.words) }) : r)) } : {});
}
// any exception counted: Tally may hold a set-aside copy (the warning is said then, with or without errors)
const exceptedOf = (x) => !!x && (Number(x.exceptions) > 0 || /exceptions\s+[1-9]/i.test(replyOf(x)));
// (review of 4aaba78a6) at most ONE fresh send of a part Tally set aside, and only when a voucher number can be given now:
// a payroll voucher carries no REMOTEID, so every set-aside copy someone accepts in Tally is the salary booked again.
// Sent again only through a bridge of 2.5.31 or later (it numbers a voucher of a type numbered by hand), when the first
// send could not be numbered for a reason a read of Tally's books settles (o.booksRead: the Payroll page had them read),
// or went through an older bridge that never tried. Never a part that is itself such a send again, never one Tally set
// aside with a number, never for a reason no read settles. -> {ok} | {ok: false, why, needRead?}
export const NUMBERS_FROM = "2.5.31";
const SOLVABLE = /not known on this computer yet|Update now|nightly read|change number|has not read yet|has changes the copy/i;
// next-fix-payroll-stuck, review C: a send set aside before its draft kept those marks (unmarkedSend) takes them from the
// cloud's own answer for it (o.said: partJob's answer); with none (o.saidErr: the cloud not readable just now) FinCom says
// it cannot tell what Tally said, and never sends it again by itself
export function parkedResendOk(d, br, o = {}) {
  let s = (d && d.sent) || {};
  const part = (d && (d.part || partNoOf(d.id))) || 1, ver = String((br && br.version) || "").trim(), cp = o.copies > 1 ? " Tally holds " + o.copies + " set-aside copies of this month there now." : "";
  const head = "Tally set part " + part + " aside in its Import Exceptions, so it is not in the books", tail = " " + PARKED_WARN + cp;
  if (o.isResend) { const w0 = String(s.numberWhy || "").trim(); return { ok: false, why: head + " again after FinCom sent it once more. FinCom does not send it a third time" + (w0 ? " (no voucher number could be given: " + w0 + ")" : "") + "." + tail }; }
  if (unmarkedSend(s)) {
    if (!o.said) return { ok: false, why: head + ". It was sent before FinCom kept Tally’s words for a part set aside, and " + (o.saidErr ? "FinCom could not read Tally’s answer for it from FinCom’s cloud just now" : "FinCom’s cloud holds no answer from Tally for it")
      + ", so FinCom cannot tell what Tally said about it and does not send it again by itself: it could be set aside again." + tail };
    s = Object.assign({}, s, sendMarksOf(o.said));
  }
  const w = String(s.numberWhy || "").trim();
  if (!ver || vkey(ver) < vkey(NUMBERS_FROM)) return { ok: false, why: head + ": it went with no voucher number. FinCom Bridge " + (ver || "") + " on the Tally computer is older than " + NUMBERS_FROM + ", which gives the number, so FinCom does not send it again yet; it goes again once that computer has FinCom Bridge " + NUMBERS_FROM + " (from the Tally page)." + tail };
  // Tally said the voucher number is taken ("Voucher Number '7' already exists!"): not a reason a books read settles
  if (String(s.numberTaken || "").trim()) return { ok: false, why: head + ": Tally says voucher number " + s.numberTaken + " already exists there. FinCom does not send it again by itself: it would be set aside again." + tail };
  // review F4: a missing ledger or master named, or a number given: never sent again by itself
  if (s.missingMaster) return { ok: false, why: head + ": Tally names a ledger or other master it does not have. " + MASTER_ACCEPT + " FinCom does not send it again." + cp };
  if (s.numberGiven && !String(s.vchNumber || "").trim()) return { ok: false, why: head + " although FinCom Bridge gave it a voucher number, so a number is not what Tally lacked. FinCom does not send it again by itself: it would be set aside again." + tail };
  if (String(s.vchNumber || "").trim()) return { ok: false, why: head + " although it had voucher number " + s.vchNumber + ", so a number is not what Tally lacked. FinCom does not send it again by itself: it would be set aside again." + tail };
  // (third review M1) Tally named something else beside (or instead of) a missing voucher number: never again by itself
  if (s.otherWords) return { ok: false, why: head + ": Tally said " + (s.words ? "“" + s.words + "”" : "something other than a missing voucher number") + ", which a voucher number does not settle. FinCom does not send it again by itself: it would be set aside again." + tail };
  // a send whose bridge version and time are both unknown: whether a number was tried cannot be told (never "not needed")
  if (!w && !String(s.bridgeVer || "").trim() && !String(s.sentAt || "").trim()) return { ok: false, why: head + ". FinCom cannot tell from Tally’s answer whether FinCom Bridge tried to give it a voucher number, so it does not send it again by itself: it could be set aside again." + tail };
  if (!w) return olderBridge(s.bridgeVer, s.sentAt) ? { ok: true } : { ok: false, why: head + ", though no voucher number was needed for it. FinCom does not send it again by itself: it would be set aside again." + tail };
  if (SOLVABLE.test(w)) return o.booksRead ? { ok: true } : { ok: false, needRead: true, why: head + ": FinCom Bridge could not give it a voucher number yet (" + w + "). FinCom has Tally’s books read, then sends it again by itself, once." + tail };
  return { ok: false, why: head + ": no voucher number can be given for it (" + w + "). FinCom does not send it again by itself: it would be set aside again." + tail };
}
// ---------------------------------------------------------------- next-payroll-post-again: "Deleted in Tally – post again"
// A part Tally set aside in its Import Exceptions stops Approve (parkedStop: a third copy, a missing master, a number given,
// an old draft whose answer is unknown) and FinCom never sends it again by itself. The way out, as the Bank page's two steps
// (src/js/96 bankHeldFreeOk, src/js/98 PostReg.release / confirmHeld), with no new Tally request and no new SQL:
//   1. a member who may post says the month's set-aside copies were deleted from Tally's Import Exceptions ("Deleted in
//      Tally – post again", a reason required): kept on the newest copy's draft (postAgain: who, when, why, the copies it
//      covers, their days), and FinCom asks the Tally computer to read those days again at once (askDay, forced: 234's
//      tally_post_day_again, the same day read FinCom asks after a send)
//   2. that fresh check: Tally's day read AFTER the word and after every copy's held reply (tally_days, or 235's read that
//      found the day the same; times compared with Date.parse) without FinCom's id of any copy in it. A copy found there
//      (accepted in Tally after all): said plainly, nothing sent. A bridge check by FinCom's id (55's tally_post_checks)
//      cannot do this for payroll: a set-aside payroll copy has no Tally voucher id to look up (lastVchId 0), and 212 refuses
//      a check of a withdrawn part, so the day read is the check
//   3. then "I deleted it from Tally's Import Exceptions and Tally does not have it – post again" (a reason required) after
//      that read: the release. Approve honours it ONCE: the parkedStop lets one fresh send go under a new part id (marked
//      used, with the ids it sends, before anything is sent); the new draft says who released it, when, and which copies it
//      replaces. A copy set aside again stops as before (a new word is needed). A release asked before a held reply, a
//      release whose copies are not every copy now, a read not after the word: never counts
//   4. a copy Tally set aside for a missing master: sent only when FinCom's read of Tally now has that master (an employee:
//      Tally's employees, with their pay heads set up; a ledger; a pay head), else not sent, said plainly
// copies: the month's sends that are not in Tally and whose answer is in (set aside, refused, settled not in Tally, retired)
export const RELEASED_WARN = " If a copy is still in Tally’s Import Exceptions after all, do not accept it there: delete it, or the salary is booked twice.";
export const againCopiesOf = (mine) => (mine || []).filter((d) => d && !d.removed && d.sent && !(((d.results || {})[d.id]) || {}).ok && (!!d.retiredBy || ["gone", "refused"].includes(d.sent.answered)));
// b8c2f6f8c (09-Dec-2026) kept Tally's reply words (x.reason too) on a payroll draft's result; sends before the next day: partial
const ASIDE_WORDS_FROM = Date.parse("2026-12-10T00:00:00Z");
const tms = (x) => { const t = Date.parse(String(x || "")); return Number.isFinite(t) ? t : 0; };
// the held reply's time: Tally's answer to the send (kept as sent.answeredAt when the send is settled not in Tally since this
// change), else the latest FinCom knows of the send, its answer and its settling (never earlier than the send)
export const heldAtOf = (d) => { const s = (d && d.sent) || {}; return Math.max(tms(s.at), s.answeredAt ? tms(s.answeredAt) : Math.max(tms(s.goneAt), tms(((((d && d.results) || {})[d && d.id]) || {}).at))); };
const dayOfD = (d, ym) => String((((d && d.vouchers) || [])[0] || {}).date || (d && d.sent && d.sent.dayGone) || lastDay(ym)).slice(0, 10);
// marked set aside (its draft or its last words): the step is offered for these even before a press stopped
const asideMarked = (d) => !!(d && d.sent && (d.sent.parked || d.sent.excepted || d.sent.missingMaster)) || exceptedOf({ message: (((d && d.results) || {})[d && d.id] || {}).said });
// review of cd839fdce (LOW): what the last release sent, only as far as FinCom knows it. A release is marked used BEFORE
// anything is sent, so a page closed in between leaves it used with nothing sent: "sent" only when the new part's draft says
// it went; "nothing was sent" only when FinCom's cloud holds no posting of it either (posted: {id: true | false}, againLoad's
// read; unknown: said as unknown, with where to look)
function usedWords(last, mine, posted) {
  const ids = (last.usedFor || []).map(String), when = String(last.usedAt || "").slice(0, 16).replace("T", " ") + " UTC", p = posted || {};
  const went = ids.filter((i) => (mine || []).some((d) => d && d.id === i && d.sent));
  if (ids.length && went.length === ids.length) return "The last “post again” was used: FinCom sent " + ids.join(", ") + " for it, once. ";
  if (ids.length && !went.length && ids.every((i) => p[i] === false)) return "The last “post again” was used up (" + when + "), but that press stopped before anything was sent: FinCom has no record of sending " + ids.join(", ") + " and FinCom’s cloud holds no posting of " + (ids.length === 1 ? "it" : "them") + ", so nothing was sent for it. ";
  const inCloud = ids.filter((i) => p[i] === true && !went.includes(i));
  return "The last “post again” was used up (" + when + "), and that press stopped: " + (inCloud.length ? "FinCom’s cloud holds a posting of " + inCloud.join(", ") + " but FinCom has no answer from Tally for it" : "FinCom cannot tell whether " + ids.filter((i) => !went.includes(i)).join(", ") + " went to Tally") + ". Look for it in Tally’s Day Book and Import Exceptions before anything more is posted. ";
}
// -> {step: "none" | "ask" | "checking" | "seen" | "notseen" | "released", copies, anchor, rel, days, readAt, found, aside, words}
// copy: readMonth's answer (null: not read). o.now: ms; o.posted: whether FinCom's cloud holds a posting of each part the
// last release was used for ({id: true | false}; againLoad)
export function againOf(mine, copy, ym, o = {}) {
  const cs = againCopiesOf(mine);
  if (!cs.length) return { step: "none", copies: [] };
  const anchor = cs.slice().sort((a, b) => tms(b.sent.at) - tms(a.sent.at) || String(b.id).localeCompare(String(a.id), "en", { numeric: true }))[0];
  const rel = anchor.postAgain || null, ids = cs.map((d) => d.id), held = Math.max(...cs.map(heldAtOf)), parts = (n) => (n.length === 1 ? "FinCom’s id " : "FinCom’s ids ") + n.map((d) => d.id).join(", ");
  const days = Array.from(new Set(cs.map((d) => dayOfD(d, ym)))).sort(), aside = cs.filter(asideMarked).length;
  const base = { copies: cs, anchor, rel, days, aside, ids };
  const asked = !!rel && !rel.usedAt && !rel.voidAt && tms(rel.at) > held && ids.every((i) => (rel.copies || []).includes(i));
  const last = cs.map((d) => d.postAgain).filter((x) => x && x.usedAt).sort((a, b) => tms(b.usedAt) - tms(a.usedAt))[0];
  if (!asked) return Object.assign(base, { step: "ask", used: !!last, words: (rel && rel.voidAt && !rel.usedAt ? "The last “post again” was not used: " + String(rel.voidWhy || "FinCom found a change in its cloud after its read of Tally").replace(/\.?$/, ".") + " "
    : last && !(rel && !rel.usedAt) ? usedWords(last, mine, o.posted) : rel && !(tms(rel.at) > held) ? "The earlier word was given before Tally’s last answer, so it does not count. " : "")
    + "FinCom sent " + (cs.length === 1 ? "this month once" : "this month " + cs.length + " times") + " and none of " + (cs.length === 1 ? "it is" : "them is") + " in Tally’s books (" + parts(cs) + "). If Tally holds " + (cs.length === 1 ? "that copy" : "those copies") + " in its Import Exceptions, delete " + (cs.length === 1 ? "it" : "them all") + " there (do not accept " + (cs.length === 1 ? "it" : "them") + "), then press ‘Deleted in Tally – post again’. FinCom then checks Tally’s day again and sends one fresh copy only if Tally does not have it." });
  const found = cs.filter((d) => copy && copy.parts && copy.parts[d.id] && copy.parts[d.id].found);
  if (found.length) return Object.assign(base, { step: "seen", found, words: "Tally has " + found.map((d) => "part " + (d.part || partNoOf(d.id)) + " (" + d.id + ", voucher no. " + (copy.parts[d.id].no || "?") + ")").join(" and ")
    + " in its books: a copy set aside was accepted in Tally, not deleted. Nothing was sent. Check that voucher in Tally (Day Book). If Tally’s Import Exceptions still hold other copies of " + monLabel(ym) + ", delete the other copies there (do not accept them: the salary is in the books already); FinCom sends nothing more for " + monLabel(ym) + " that could book the salary twice." });
  const reads = days.map((dy) => tms(copy && copy.dayAt && copy.dayAt[dy])), readAt = reads.length && reads.every((t) => t > tms(rel.at) && t > held) ? new Date(Math.min(...reads)).toISOString() : "";
  // never silent: 10 minutes after the word with no read, what FinCom waits for and what to check on the Tally computer
  const long = (o.now == null ? Date.now() : o.now) - tms(rel.at) >= STALL_MS;
  if (!readAt) return Object.assign(base, { step: "checking", words: "You said the copies were deleted from Tally’s Import Exceptions (" + (rel.by || "a member") + "). FinCom asked the Tally computer to read Tally’s " + days.map(dayWordsOf).join(", ")
    + " again and waits for that read: nothing is sent until it shows Tally does not have " + (cs.length === 1 ? "the copy" : "any of the copies") + "." + (copy ? "" : " FinCom could not read its copy of Tally just now; it tries again by itself.")
    + (long ? " That read has not come in for over " + Math.round(STALL_MS / 60000) + " minutes: check that FinCom Bridge is running on the Tally computer with this company open in Tally. FinCom goes on by itself once it has read that day." : "") });
  if (!rel.confirmedAt || !(tms(rel.confirmedAt) > tms(rel.readAt)) || !(tms(rel.readAt) > tms(rel.at)) || !(tms(rel.readAt) > held))
    return Object.assign(base, { step: "notseen", readAt, words: "FinCom read Tally’s " + days.map(dayWordsOf).join(", ") + " after your word (" + readAt.slice(0, 16).replace("T", " ") + " UTC): Tally does not have " + (cs.length === 1 ? "the copy" : "any of the " + cs.length + " copies") + " in its books. If you deleted " + (cs.length === 1 ? "it" : "them") + " from Tally’s Import Exceptions, press ‘I deleted it from Tally’s Import Exceptions and Tally does not have it – post again’: FinCom sends one fresh copy, once" + (cs.length === 1 ? "" : " (delete every copy still there first: all " + cs.length + ")") + ". The other way out: press nothing here and accept only ONE copy in Tally’s Import Exceptions" + (cs.length === 1 ? "" : ", deleting the others") + ". Never accept a copy there and also press here, or the salary is booked twice." });
  return Object.assign(base, { step: "released", readAt: rel.readAt, words: "Released by " + (rel.confirmedBy || "a member") + ": Tally does not have " + (cs.length === 1 ? "the copy" : "the copies") + " (read " + String(rel.readAt).slice(0, 16).replace("T", " ") + " UTC). The next Post sends one fresh copy, once." });
}
const dayWordsOf = (day) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(day || "")); return m ? m[2] + "-" + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[1]) - 1] : String(day || ""); };
// the Payroll page's two steps. againLoad: the month's drafts and Tally's day read now -> againOf's answer (o.readMonth: tests)
const monthDrafts = async (cid, ym, A) => ((await A.Drafts.load(cid, true)) || []).filter((d) => d && !d.removed && d.dedupe === dedupeOf(ym) && /^dc-tp-/.test(String(d.id || "")));
export async function againLoad(co, ym, A, g = G, o = {}) {
  const mine = await monthDrafts(co.id, ym, A), cs = againCopiesOf(mine);
  if (!cs.length) return { step: "none", copies: [] };
  const days = Array.from(new Set(cs.map((d) => dayOfD(d, ym))));
  const copy = await (o.readMonth ? o.readMonth(co.id, ym, days) : readMonth(co.id, ym, days, g));
  // review of cd839fdce (LOW): the last release used up and its new part's draft not sent: does FinCom's cloud hold a posting of it
  const posted = {}, usedFor = Array.from(new Set(cs.flatMap((d) => (d.postAgain && d.postAgain.usedAt && d.postAgain.usedFor) || [])));
  for (const i of usedFor.filter((x) => !mine.some((d) => d.id === x && d.sent))) {
    try { if (g.Cloud && typeof g.Cloud.api === "function") posted[i] = ((await g.Cloud.api("tally_post_ids?select=job_id&client_id=eq." + encodeURIComponent(co.id) + "&fincom_id=eq." + encodeURIComponent(i) + "&limit=1")) || []).length > 0; } catch (x) { /* unknown: said so */ }
  }
  const st = againOf(mine, copy, ym, { now: o.now, posted });
  // still checking: the day asked again (once in 5 minutes a day: askDay's own rule), so the wait ends by itself
  if (st.step === "checking" && o.ask !== false) await (o.askDay || ((c, ds) => askDay(g, c, ds, o.now == null ? Date.now() : o.now)))(co.id, st.days).catch(() => null);
  return st;
}
// a save FinCom's cloud did not take: the page's list of drafts holds the draft as it was (Drafts.save puts the copy it was
// given in the list, marked dirty, and a dirty draft is never replaced by a reload), so nothing unsaved is read as kept
const undoSave = (co, A, was) => { try { const m = A.Drafts.by && A.Drafts.by[co.id]; if (m && was && was.id) m[was.id] = was; } catch (x) { /* only the page's list */ } };
// step 1, "Deleted in Tally – post again": a member who may post (the Post button's own rule), a reason required. Kept on
// the newest copy's draft with who, when and the copies it covers; the copies' days asked of the Tally computer at once
export async function againAsk(co, ym, A, why, g = G, o = {}) {
  const w = String(why || "").trim().slice(0, 400);
  if (!w) return { ok: false, why: "Say what you did in Tally (kept with your name and the time)." };
  if (typeof g.canWrite === "function" && !g.canWrite()) return { ok: false, why: "Only the owner or staff can post." };
  const mine = await monthDrafts(co.id, ym, A), cs = againCopiesOf(mine);
  if (!cs.length) return { ok: false, why: "FinCom has no copy of " + monLabel(ym) + " that Tally set aside or does not have: nothing to post again." };
  const st = againOf(mine, null, ym, o), now = new Date(o.now == null ? Date.now() : o.now).toISOString();
  // re-review of fa249c976: worked on a copy, the page's own draft changed only once FinCom's cloud took it
  const a = Object.assign({}, st.anchor, { postAgain: { at: now, by: A.me ? A.me() : "", why: w, copies: st.ids, days: st.days, was: st.anchor.postAgain && st.anchor.postAgain.usedAt ? { at: st.anchor.postAgain.at, usedAt: st.anchor.postAgain.usedAt, usedFor: st.anchor.postAgain.usedFor } : undefined } });
  const saved = await A.Drafts.save(co.id, a, "Tally Payroll: “Deleted in Tally – post again” (" + w + "): " + st.ids.join(", ") + "; FinCom reads Tally’s " + st.days.join(", ") + " again before anything is sent");
  if (saved === false) { undoSave(co, A, st.anchor); return { ok: false, why: "Not kept: FinCom’s cloud did not take it. Nothing was sent; try again." }; }
  await (o.askDay || ((c, ds) => askDay(g, c, ds, Date.parse(now), { force: true })))(co.id, st.days).catch(() => null);
  return { ok: true, words: "Kept. FinCom asked the Tally computer to read Tally’s " + st.days.map(dayWordsOf).join(", ") + " again; nothing is sent until that read shows Tally does not have the copies." };
}
// step 2, "I deleted it from Tally's Import Exceptions and Tally does not have it – post again": only after the check said
// not seen (a day read after the word); the read it rests on kept, with who and when
export async function againConfirm(co, ym, A, why, g = G, o = {}) {
  const w = String(why || "").trim().slice(0, 400);
  if (!w) return { ok: false, why: "Say what you did in Tally (kept with your name and the time)." };
  if (typeof g.canWrite === "function" && !g.canWrite()) return { ok: false, why: "Only the owner or staff can post." };
  const st = await againLoad(co, ym, A, g, Object.assign({}, o, { ask: false }));
  if (st.step !== "notseen") return { ok: false, step: st.step, why: st.step === "seen" || st.step === "checking" ? st.words : "Not released: " + (st.words || "nothing to post again.") };
  const now = new Date(o.now == null ? Date.now() : o.now).toISOString();
  if (!(Date.parse(now) > Date.parse(st.readAt))) return { ok: false, why: "Not released: the read of Tally is not older than this confirmation. Try again in a moment." };
  const a = Object.assign({}, st.anchor, { postAgain: Object.assign({}, st.anchor.postAgain, { confirmedAt: now, confirmedBy: A.me ? A.me() : "", confirmedWhy: w, readAt: st.readAt }) });
  const saved = await A.Drafts.save(co.id, a, "Tally Payroll: “I deleted it from Tally’s Import Exceptions and Tally does not have it – post again” (" + w + "): Tally’s read of " + st.days.join(", ") + " at " + st.readAt + " has none of " + st.ids.join(", "));
  if (saved === false) { undoSave(co, A, st.anchor); return { ok: false, why: "Not kept: FinCom’s cloud did not take it. Nothing was sent; try again." }; }
  return { ok: true, words: "Released: the next Post sends one fresh copy, once." };
}
// the masters Tally named missing in its words: [{kind: "centre" | "ledger" | "payhead" | "other", name}]
export function missingMastersOf(text) {
  const s = unent(String(text || "")), out = [], add = (k, n) => { n = String(n || "").trim(); if (n && !out.some((x) => x.name === n && x.kind === k)) out.push({ kind: k, name: n }); };
  const kindOf = (w) => /cost\s*cent|employee/i.test(w) ? "centre" : /pay\s*head/i.test(w) ? "payhead" : /ledger/i.test(w) ? "ledger" : "other";
  let m; const a = /((?:Cost\s*Cent(?:re|er)|Employee|Pay\s*Head|Ledger|Group|Cost\s*Category|Voucher\s*Type|Unit|Stock\s*Item|Godown)?)\s*['"‘“]([^'"’”]{1,200})['"’”]\s*(?:does\s*not\s*exist|not\s*found|is\s*missing|could\s*not\s*be\s*found)/gi;
  while ((m = a.exec(s))) add(kindOf(m[1] || ""), m[2]);
  const b = /could\s*not\s*find\s*(Cost\s*Cent(?:re|er)|Employee|Pay\s*Head|Ledger|[A-Za-z ]{0,20}?)\s*['"‘“]([^'"’”]{1,200})['"’”]/gi;
  while ((m = b.exec(s))) add(kindOf(m[1] || ""), m[2]);
  return out;
}
// (4) a release's send only when every master Tally named for a copy is in FinCom's read of Tally now. names: [{kind,
// name, part}]; ctx: {pay, ledgers, vouchers (the parts to send)} -> {why: "" (all there) | the plain words why not, notes:
// what FinCom cannot see and says with the send (an employee Tally has now whose salary details FinCom cannot read)}
export function againMastersWhy(names, ctx) {
  const notes = [], why = againMasters0(names, ctx, notes);
  return { why, notes };
}
function againMasters0(names, ctx, notes) {
  const pay = (ctx && ctx.pay) || {}, emps = (pay.employees || []).filter((e) => e && e.name && !e.group && !e.gone), have = new Set(emps.map((e) => nkey(e.name)));
  const led = new Set(((ctx && ctx.ledgers) || []).map(nkey)), heads = new Set(Object.keys(pay.heads || {}).map(nkey));
  const sent = ((ctx && ctx.vouchers) || []).flatMap((v) => v.employees || []), inV = new Map(sent.map((e) => [nkey(e.name), e]));
  for (const x of names || []) {
    const k = nkey(x.name), was = "When part " + x.part + " was set aside, Tally said " + ({ centre: "Cost Centre", ledger: "Ledger", payhead: "Pay Head", other: "" }[x.kind] || "") + (x.kind === "other" ? "" : " ") + "‘" + x.name + "’ does not exist";
    const tail = " Nothing was sent. Your word that the copies were deleted stays: press Post again once it is done, and the one fresh copy goes then.";
    if (x.kind === "centre") {
      if (!inV.has(k)) continue;       // not in the voucher sent now: Tally has nothing to say about them this time
      if (!emps.length) return was + ". FinCom has not read Tally’s employees, so it cannot tell whether “" + x.name + "” is there now. Read Tally’s latest (Post reads it first), then press Post again." + tail;
      if (!have.has(k)) return was + ", and Tally’s employees as FinCom read them now still do not have “" + x.name + "”. " + EMP_FIX.replace(/, then press Post again\.$/, ".") + tail;
      // Tally says "does not exist" also for an employee it has whose salary details lack a pay head in the voucher: FinCom
      // cannot read salary details, so it says what it can see, with the send
      const gap = payHeadGaps([inV.get(k)], pay)[0];
      if (gap && !notes.some((n) => n.includes("“" + x.name + "”"))) notes.push(was + "; Tally has “" + x.name + "” as an employee now. " + gapWords(gap, pay));
      continue;
    }
    if (x.kind === "ledger" && led.has(k)) continue;
    if (x.kind === "payhead" && heads.has(k)) continue;
    if (x.kind === "other" && (led.has(k) || heads.has(k) || have.has(k))) continue;
    return was + ", and FinCom’s read of Tally now still does not have it. Create it in Tally, then press Post again." + tail;
  }
  return "";
}
// what to say for it, by the posting bridge's version (br: postingBridge): an older one refused the new shape (install
// 2.5.30); a 2.5.30 one refused a voucher saved in the older shape (FinCom builds it afresh: Post again); not known: both
export function shapeRefusalWords(br) {
  const v = String((br && br.version) || "").trim(), none = "; nothing was sent to Tally.";
  if (v && !bridgeOk(v)) return OLD_BRIDGE + ". The posting computer’s FinCom Bridge (" + v + ") is older and refused this payroll voucher" + none;
  if (v) return "The posting computer’s FinCom Bridge refused this payroll voucher: it was built in FinCom’s older shape" + none + " FinCom builds it again in the shape Tally takes: press Post again.";
  return "The FinCom Bridge on the posting computer refused this payroll voucher" + none + " If that bridge is older than " + NEED + ": " + OLD_BRIDGE + ".";
}
export function plainPayrollWhy(msg, plainWhy, ctx) {
  const m = String(msg || "");
  { const r = refusalWords(m, undefined, ctx); if (r) return r; }
  // (next-payroll-xml) the voucher is checked against the bridge's own rules before it is offered, so the bridge's
  // refusal of its shape is an older bridge (2.5.29 or before) on the posting computer
  if (/not one payroll voucher|FinComPayrollImport/i.test(m)) return shapeRefusalWords(ctx && ctx.bridge);
  if (/does not exist|not found|could not find|no such|missing/i.test(m)) {
    for (const [re, what, fix] of MASTER) if (re.test(m)) {
      const n = (m.match(/['"“‘](.{1,200}?)['"”’]\s*(?:does not exist|not found|is missing|could not be found)/i) || m.match(/['"“‘]([^'"”’]{1,200})['"”’]/) || [])[1];
      return "Tally has no " + what + (n ? " “" + n + "”" : " named in the voucher") + ". " + fix + ", then Approve again.";
    }
  }
  return typeof plainWhy === "function" ? plainWhy(m) : m.replace(/^Failed:\s*/i, "") || "Not posted.";
}
export function partWords(r, ctx) {
  const w = partWords0(r, ctx);
  // (ninth review) a part numbered after a retired one: its FinCom id in Tally's Day Book is not "part i"
  return r.id && r.part && partNoOf(r.id) !== Number(r.part) ? w.replace(/\s*$/, "") + " (in Tally’s Day Book: TDSDesk:" + r.id + ")" : w;
}
function partWords0(r, ctx) {
  const of = r.parts > 1 ? "Part " + r.part + " of " + r.parts + ": " : "";
  if (r.ok && r.existed) return of + "already in Tally (not sent again).";
  if (r.ok && r.unconfirmed) return of + "sent before as exactly this from that computer (not sent again); Tally has not confirmed it yet. FinCom checks it in Tally’s copy of the books once they are read again.";
  if (r.ok) { const n = Number(r.created) || 0; return of + (n ? "Tally created " + n + " payroll voucher" + (n === 1 ? "" : "s") : String(r.msg || "In Tally")) + (r.tallyId ? " (voucher id " + r.tallyId + ")" : "") + "."; }
  if (r.state === "sent" && r.onWay) return of + "on its way to Tally (sent before; not sent again). " + String(r.msg || "");
  if (r.state === "sent") return of + "queued for the Tally computer. " + String(r.msg || "It posts by itself.");
  if (r.parked && r.msg) return (of ? of + "not posted. " + r.msg : r.msg) + " " + PARKED_WARN;
  // (next-fix-payroll-flow) a part saved earlier with the "reply incomplete" words while Tally had refused it: Tally's words
  const ref = refusalWords(r.said || "", r, ctx);
  const msg = (ref || String(r.msg || "")) + (r.excepted ? " " + PARKED_WARN : "");
  return of ? of + "not posted. " + msg : msg || "Not posted.";
}

// ---------------------------------------------------------------- one voucher, in a posting of its own
// Bridge.post's answer for the voucher -> the part's result. (review 6) as the bank path takes them (src/js/24, 59):
// already in Tally (the bridge found FinCom's id there: "already", "alreadyThere", "Already in Tally (voucher no. …)") is
// in Tally; held back by the resend guard (alreadySent) or a job whose answer never came here (notAnswered) with its job is
// on its way, settled from that job. (re-review 2) the resend guard's answer with no job to follow: posted without Tally's
// voucher id, so the 24-hour rule applies ("pending", then "Not confirmed in Tally": Needs you), never failed or silent
const alreadyIn = (x) => !!x && (x.already === true || (x.ok === true && (x.alreadyThere === true || x.existed === true)) || (!x.ok && /^Already in Tally \(voucher no\./i.test(String(x.message || ""))));
export function resultOf(x, out, A, why) {
  if (!x) return { ok: false, state: "failed", msg: out && out.notAllowed ? "Not allowed." : "Tally did not answer for this voucher." };
  if (alreadyIn(x)) return { ok: true, state: "posted", existed: true, created: 0, tallyId: A.tallyIdOf(x) || String(x.vchNumber || x.vchNo || "") || ((String(x.message || "").match(/voucher no\.\s*([^)\s]+)/i) || [])[1] || ""), msg: String(x.message || x.word || "Already in Tally").slice(0, 200) };
  if (x.ok) return { ok: true, state: "posted", existed: false, created: x.created == null ? null : Number(x.created), tallyId: A.tallyIdOf(x), msg: String(x.word || "In Tally").slice(0, 200) };
  if (x.held && !refusalWords(String(x.message || x.reason || ""), x)) return { ok: false, state: "sent", msg: String(x.message || "").slice(0, 300), job: x.job || (out && out.job && out.job.id) || "" };
  if (x.alreadySent === true || (x.notAnswered === true && x.jobId)) {
    const job = String((x.notAnswered ? x.jobId : x.sentJob) || x.jobId || (out && out.job && out.job.id) || ""), msg = String(x.message || "").replace(/^Failed:\s*/i, "").slice(0, 300);
    return job ? { ok: false, state: "sent", onWay: true, msg, job } : { ok: true, state: "posted", unconfirmed: true, tallyId: "", created: null, msg };
  }
  const said = String(x.message || x.reason || x.word || "");
  return { ok: false, state: "failed", msg: why(said).slice(0, 400), said: said.slice(0, 300), refused: refusalWords(said, x) ? refusedCentres(said) : [] };
}
// the draft of a part (dc-tp-<yyyymm>-<n>), kept with the client's books: the voucher exactly as built (its XML, the proof
// of what each part holds: review B2) and how many parts the month has (the night counts the month done only with all)
function draftOf(co, e, v, A, at) {
  const d = A.Drafts.get(co.id, v.id) || { id: v.id, from: "daily", kind: "tallyPayroll", created: at(), by: A.me() };
  return Object.assign(d, { dedupe: e.dedupe, night_entry: e.id, parts: v.parts, part: v.part, title: "Tally Payroll " + monLabel(String(e.voucher.period)) + (v.parts > 1 ? ", part " + v.part + " of " + v.parts : ""),
    vouchers: [{ id: v.id, kind: "tallyPayroll", type: v.type, date: v.date, narration: v.narration, category: v.category, employees: v.employees.length, gross: v.gross, net: v.net, xml: TP.payrollVoucherXml(v) }], removed: false });
}
// (re-review 5; third review) the order of the saves, so that the cloud's settle (migration 208 asst_draft_state: the
// month's LATEST draft) is not left with a posted part latest while another part is still to go: the part saved "posting"
// (the XML sent kept in d.sent, never overwritten until its answer is saved), the last part still to go saved "waiting",
// the posting, the part's answer saved straight away, then the last part still to go saved "waiting" again (one save's
// window). (third review) a part whose earlier send was never answered is sent again only as the very same XML; when
// Tally says it already has the part (FinCom's id there), it counts as done only when FinCom's record of that earlier send
// is the XML being sent: else Tally holds a part FinCom cannot vouch for, and nothing more is sent
export const sentXmlOf = (d) => String((d && d.sent && d.sent.answered === "ok" && d.sent.xml) || ((((d || {}).vouchers || [])[0]) || {}).xml || "");
export const unanswered = (d) => !!(d && d.sent && !d.sent.answered);
async function postOne(co, company, e, v, A, g, progress, before, pay, mark) {
  const ctx = { pay: pay || payData(g), employees: v.employees };
  const at = () => new Date().toISOString(), xml = TP.payrollVoucherXml(v), via = postingBridge(co, g);
  // the earlier send FinCom has on record: unanswered, or settled as not in Tally's copy (a copy behind Tally: the bridge's
  // own check by FinCom's id then says it is there, and it is this very XML only when the record says so)
  const was = A.Drafts.get(co.id, v.id), prevSent = unanswered(was) || (was && was.sent && was.sent.answered === "gone" && was.sent.xml) ? Object.assign({}, was.sent) : null;
  // next-fix-exact-rewrite (review 1): the draft's earlier send as it is NOW: Drafts.get hands the live object, which draftOf
  // and the send below change before the answer is read
  const wasXml = was && was.sent ? String(was.sent.xml || "") : null, wasSent = was && was.sent ? Object.assign({}, was.sent) : null;
  const stop = (msg, extra) => { const res = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net, ok: false, state: "failed", msg }, extra || {}); res.words = partWords(res); return res; };
  // (fifth to seventh reviews) a part sent before goes again only through the computer that sent it (its own record of
  // what it sent is the bridge's only guard), unanswered or settled "not in Tally" alike, and a computer FinCom cannot
  // name (no id on record, or none now) waits; another computer only once its day was read from Tally after the send and
  // the id was not there (dayGone)
  if (prevSent && !(prevSent.answered === "gone" && prevSent.dayGone) && (!prevSent.via || !via.id || prevSent.via !== via.id))
    return stop("Part " + v.part + " was sent through " + (whereSay(prevSent, g) || "another computer") + " and its answer never came; it goes again only through that computer. Open FinCom Bridge there, or wait for Tally’s copy of the books to show it.");
  // (sixth to eighth reviews) a part proven not in Tally is never sent under its id again: Approve retires it and posts
  // its people under fresh part numbers (above), so nothing here needs releasing
  const d = draftOf(co, e, v, A, at);
  if (mark && !d.releasedBy) Object.assign(d, mark);
  d.state = "posting"; d.sent = { xml, at: at(), via: via.id, where: via.where };
  d.results = Object.assign({}, d.results, { [v.id]: { ok: false, state: "sent", msg: "", at: at() } });
  await A.Drafts.save(co.id, d, "pressed Approve (Tally Payroll): " + v.employees.length + " employees, net " + v.net.toFixed(2) + " to " + company + (v.parts > 1 ? ", part " + v.part + " of " + v.parts : ""));
  if (before) await before();
  let out = null, x = null, kept = null;
  try {
    // (seventh review) the posting's id kept the moment the cloud's queue takes it (CloudPost.run tells it first), so a
    // lost answer still leaves the posting to follow and to release
    out = await g.Bridge.post({ company, client: co.id, masters: [], vouchers: [{ id: v.id, xml }] }, (pj) => {
      if (pj && pj.job && d.job !== pj.job) { d.job = pj.job; kept = A.Drafts.save(co.id, d, "Tally Payroll: part " + v.part + " queued in FinCom’s cloud (posting " + String(pj.job).slice(0, 8) + ")").catch(() => false); }
      try { progress && progress(v, pj); } catch (err) { /* only words */ } });
    x = [].concat((out && out.results) || []).find((r) => r && r.id === v.id) || null;
  } catch (err) {
    // (eighth review) the queue's own refusal can come back as a piece of its SQL: said in plain words
    const m = errWords(err);
    x = { id: v.id, ok: false, message: /PL\/pgSQL|::jsonb|jsonb_|coalesce\(|tally_post_|duplicate key|violates|SQL statement/i.test(m) ? "FinCom’s cloud did not queue part " + v.part + ": an earlier posting of it is still held there. Nothing was sent; open Post to Tally to see that posting, or try again later." : m || "The posting did not go through." };
  }
  if (kept) await kept;
  if (out && out.job && out.job.id) d.job = out.job.id;
  // next-fix-exact-rewrite (15-Dec-2026): the cloud kept this part's id in an EARLIER posting (fromJob: built before,
  // perhaps with other employees) and did not queue the part built now. That posting's answer, or its waiting, is never
  // taken as the answer to this XML (a refusal of an employee left out since was shown as the new part's): unless FinCom's
  // record of the earlier send is this very XML, the part is not sent, said so, and the draft keeps its earlier send
  const from = x && (x.fromJob || x.earlier) ? String(x.fromJob || x.earlier) : "";
  if (from && wasXml !== xml) {
    const said = String((x && (x.message || x.word)) || "").replace(/^Failed:\s*/i, "").slice(0, 300), p = "part " + v.part;
    const msg = "Part " + v.part + " was not sent: FinCom’s cloud still holds an earlier posting of " + p + " (posting " + from.slice(0, 8) + "), made before the part built now, so the part built now was not queued. " +
      (x.ok ? "Tally has " + p + " from that earlier posting, with the employees it held then. Check that part in Tally (Day Book) before anything more is posted: FinCom sends nothing that could pay someone twice."
        : x.held ? "That earlier posting is still waiting to go to Tally with what it held then. Cancel it on Post to Tally, then Approve again."
          : "Tally’s answer to it was for the employees it held then, not for the part built now (kept on the draft, not shown as this part’s). Approve again.");
    const r0 = { ok: false, state: "failed", msg, said: "", earlierSaid: said, refused: [], heldBy: from, earlierOk: !!(x && x.ok), earlierHeld: !!(x && x.held), job: from, at: at() }; // never Tally's words for the part built now
    if (wasSent) d.sent = wasSent; else delete d.sent;
    d.results[v.id] = r0; d.state = "failed";
    const res0 = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net }, r0);
    res0.words = partWords(res0, ctx);
    await A.Drafts.save(co.id, d, "Tally Payroll: " + res0.words);
    return res0;
  }
  let r = resultOf(x, out, A, (m) => plainPayrollWhy(m, (s) => A.plainWhy(s, co.id), ctx));
  // next-fix-pay-checking: the names Tally refused that are not in this voucher (the page never offers to leave them out)
  if (r.refused && r.refused.length) { const inV = new Set(v.employees.map((e) => nkey(e.name))), outV = r.refused.filter((n) => !inV.has(nkey(n))); if (outV.length) r.notInVoucher = outV; }
  // (fifth review) the posting computer's own record (alreadySent) counts only for a byte-identical resend: else that
  // computer sent other contents under this id, and nothing more is sent
  if (!r.ok && r.state === "sent" && r.onWay !== undefined && x && x.alreadySent === true && !(prevSent && prevSent.xml === xml)) r = { ok: false, state: "failed", msg: "", existed: false, otherSend: true };
  else if (r.ok && r.unconfirmed && !(prevSent && prevSent.xml === xml)) r = { ok: false, state: "failed", msg: "", otherSend: true };
  if (r.otherSend) {
    r = { ok: false, state: "failed", msg: (via.where ? cap1(whereSay(via, g)) : "The posting computer") + " sent part " + v.part + " before with other contents than the part built now (its own record says so). Check that part in Tally (Day Book) before anything more is posted: FinCom sends nothing that could pay someone twice.", said: String((x && x.message) || "").slice(0, 300) };
    d.sent = { xml: prevSent ? prevSent.xml : null, at: prevSent ? prevSent.at : at(), via: via.id, where: via.where, unknown: true };
  } else if (r.ok && r.existed && !(prevSent && prevSent.xml === xml)) {
    r = { ok: false, state: "failed", msg: "Tally already has part " + v.part + " under FinCom’s id from an earlier send FinCom has no record of. Check that part in Tally (Day Book) before anything more is posted: FinCom sends nothing that could pay someone twice.", said: String((x && (x.message || x.word)) || "").slice(0, 300) };
    d.sent = { xml: prevSent ? prevSent.xml : null, at: prevSent ? prevSent.at || at() : at(), via: via.id, where: via.where, unknown: true };
  } else {
    d.sent.answered = r.ok ? "ok" : r.state === "failed" && r.said && x && x.message ? "refused" : "";
    // next-fix-exact-rewrite (review 2): a plain refusal (the bridge's refusedByTally: Tally made nothing and said errors)
    // frees the id on the bridge's record and in the cloud, so the part may go again under it (free); one Tally answered with
    // an exception (needs review, accepted) or with no such word keeps it held: settled from Tally's copy (settleParts)
    if (d.sent.answered === "refused" && x.refusedByTally === true && x.accepted !== true && x.needsReview !== true) d.sent.free = true;
    // (next-payroll-xml, review) the bridge refused it at its own shape check: nothing reached Tally, so the id is free and
    // the part simply goes again once it can (never the retire route); said by the posting bridge's version
    if (d.sent.answered === "refused" && bridgeShapeRefusal(x)) { d.sent.free = true; r.bridgeRefused = true; r.msg = shapeRefusalWords(via).slice(0, 400); }
    // (next-payroll-easy) a refusal that keeps the id held: said, so the Payroll page takes the retire route for the rest
    // bridge 2.5.34 (re-review F2): the bridge held the part back, never sent (a type Tally numbers by hand and a number no
    // read of Tally gives: numberWhy): nothing reached Tally, so the id is free; said plainly, never the retire or day-read route
    if (!r.ok && x && x.notSent === true && String(x.numberWhy || "").trim()) {
      const nw = String(x.numberWhy).trim().slice(0, 300);
      d.sent.free = true; d.sent.answered = "notSent"; delete r.idHeld; r.notSent = true; r.numberWhy = nw;
      r.msg = ("Not sent to Tally: " + nw.replace(/[\s:;.]*set the next number in Tally[.!]?$/i, "") + ". Set the next number in Tally, then Approve again.").slice(0, 400);
    }
    if (d.sent.answered === "refused" && !d.sent.free) r.idHeld = true;
    // next-auto-finish (the owner, 16-Dec-2026): Tally said it made nothing of this part's request (madeNothing): not in
    // Tally, settled at once (gone, its day named: Approve retires the id and posts the part's people under a fresh one),
    // never held for a day read. Set aside in Import Exceptions: Approve sends it again in the same press (once)
    if (!r.ok && !d.sent.free && madeNothing(x)) {
      const park = parkedOf(x), exc = exceptedOf(x), nw = numberWhyOf(x), ym0 = String((e.voucher || {}).period || "");
      d.sent = Object.assign({}, d.sent, { answered: "gone", dayGone: /^\d{4}-\d{2}-\d{2}/.test(String(v.date || "")) ? String(v.date).slice(0, 10) : lastDay(ym0), goneAt: at(), madeNothing: true }, sendMarksOf(x, via),
        park ? { parked: true } : {}, exc ? { excepted: true } : {});
      delete r.idHeld; r.madeNothing = true;
      if (exc) r.excepted = true;
      if (park) {
        r.parked = true; r.numberWhy = nw;
        r.msg = ("Tally set part " + v.part + " aside in its Import Exceptions, so it is not in the books" + (nw ? " (no voucher number could be given: " + nw + ")" : "") + ".").slice(0, 400);
      }
    }
  }
  if (r.job && !d.job) d.job = r.job;
  r.at = at();
  d.results[v.id] = r; d.state = r.ok ? "posted" : r.state === "sent" ? "posting" : "failed";
  const res = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net }, r);
  res.words = partWords(res, ctx);
  await A.Drafts.save(co.id, d, "Tally Payroll: " + res.words);
  return res;
}
const NOT_READY = "FinCom’s cloud is not ready for this yet: the earlier posting of this part cannot be withdrawn there, so FinCom does not post it again. Try again after FinCom’s next update.";
// (ninth review) a retired part's earlier posting withdrawn in the cloud's queue (tally_post_withdraw, migration 212):
// never retried, requeued, handed out or queued again -> {job} | {busy} | {wait} | {error} | {} (no posting in the cloud)
async function withdrawOld(g, cid, d, company) {
  if (!(g.TCloud && typeof g.TCloud.rpc === "function" && g.Cloud && typeof g.Cloud.api === "function")) return {};
  // re-review of fa249c976: read strictly: a failed read is never "no posting" (the part would be retired with nothing withdrawn)
  const J = await partJob(g, cid, d.id, company, (((d.results || {})[d.id]) || {}).job || d.job, { strict: true });
  if (!J) return {};
  if (J.error) return { error: "FinCom could not read that posting just now: " + J.error };
  // (tenth review) a posting a bridge took and never answered for this part (failed only by the queue's requeue): that
  // computer may still send it when it comes back; never retired meanwhile
  if (J.takenBy && !J.answered) return { wait: "Part " + (d.part || partNoOf(d.id)) + ": the Tally computer that took it has not reported; open FinCom Bridge there first, then Approve again." };
  let k = null;
  try { k = await g.TCloud.rpc("tally_post_withdraw", { p_job: J.id, p_id: d.id, p_why: "retired by Daily Check: not in Tally's copy of " + ((d.sent || {}).dayGone || "its day") + " read after the send" }); }
  catch (err) { const m = errWords(err); if (/PGRST202|tally_post_withdraw|does not exist|schema cache/i.test(m)) return { wait: NOT_READY }; return { error: m.slice(0, 160) }; }
  // (tenth review) a cloud without migration 212 (or its second step): wait, never retire with no guard in the queue
  if (k && k.ok === false && /cannot withdraw an entry yet/.test(String(k.error || ""))) return { wait: NOT_READY };
  if (k && k.busy) return { busy: true, why: String(k.error || "").slice(0, 300) };
  if (!k || k.ok === false) return { error: String((k && k.error) || "no answer").slice(0, 160) };
  return { job: J.id };
}
// (seventh review) the cloud's posting that sent a part: its job id on record (the bridge's sentJob, else the draft's),
// else the newest posting of this client's company holding its FinCom id (tally_post_ids) whose result is not the
// bridge's "already sent". -> {id, status, excepted, answer} | null (no posting of it in the cloud); with o.strict a failed
// read is {error} (review A: never taken as "no posting", which a caller could read toward sending). answer: Tally's own
// answer for the part in that posting (never the owner's or a withdrawal's row), else null
export async function partJob(g, cid, id, company, known, o = {}) {
  try {
    let ids = known ? [String(known)] : [];
    // o.any (next-fix-payroll-aside-1229 review 1): every posting of the id is read too; excepted when ANY of them says so
    if (!ids.length || o.any) ids = Array.from(new Set(ids.concat(((await g.Cloud.api("tally_post_ids?select=job_id,created_at&client_id=eq." + encodeURIComponent(cid) + "&fincom_id=eq." + encodeURIComponent(id) + "&order=created_at.desc&limit=20")) || []).map((r) => String(r.job_id)))));
    if (!ids.length) return null;
    const all = ((await g.Cloud.api("tally_post_jobs?select=id,status,company,results,created_at,taken_by&id=in.(" + ids.map(encodeURIComponent).join(",") + ")")) || []).filter((j) => j && ((known && String(j.id) === String(known)) || !company || j.company === company));
    const js = known && all.some((j) => String(j.id) === String(known)) ? all.filter((j) => String(j.id) === String(known)) : all;
    const said = (j) => [].concat(j.results || []).find((x) => x && x.id === id) || {};
    js.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const j = js.find((x) => !said(x).alreadySent) || js[0];
    if (!j) return null;
    const rows = [].concat(j.results || []).filter((x) => x && x.id === id), answer = rows.find((x) => !x.byOwner && !x.withdrawn) || null;
    const anyExc = o.any && all.some((x) => [].concat(x.results || []).some((y) => y && y.id === id && exceptedOf(y)));
    return { id: String(j.id), status: String(j.status || ""), takenBy: String(j.taken_by || ""), answered: !!answer, excepted: exceptedOf(said(j)) || rows.some(exceptedOf) || anyExc, answer };
  } catch (x) { return o.strict ? { error: String(errWords(x) || "no answer").slice(0, 160) } : null; }
}
// review of cd839fdce (1): the copies a release replaces, read again in FinCom's cloud right before the one fresh send. The
// day read the release rests on is not repeated, and after it FinCom's cloud may have sent an old copy again by itself (200's
// hand-back, 202's recheck) or a member pressed Retry: booked then (bridge 2.5.31 gives it a number), it is not in that read.
// So each copy's postings (every one holding its FinCom id, and the ones its draft names), read strictly: a posting still
// going (waiting, taken, running); one that moved after the read; Tally's answer in one that created or altered a voucher
// (or a member's Mark posted); its id row matched by FinCom's read-back of Tally (matched_at) or naming a voucher of Tally's
// reply (reply_vch); a posting of it made, or Tally accepting it (accepted_at), after Tally's day was read. Tally stamps
// accepted_at on a set-aside copy's own answer too (staging, 17-Dec-2026: p1-p3 all have it). Re-review of fa249c976: those
// server stamps are compared with the day read's own time (the cloud's, tally_days), never with the browser's held time:
// anything Tally booked before that read is in the read itself.
// -> {why: "" (none) | the plain words why nothing is sent, retry: true when FinCom's cloud could not be read (the release
// stays: nothing is known against it)}
export async function againMovedWhy(g, cid, copies, readAt) {
  const enc = encodeURIComponent, rd = tms(readAt), live = ["waiting", "taken", "running"];
  if (!(g && g.Cloud && typeof g.Cloud.api === "function")) return { why: "FinCom could not read its cloud to check the copies once more before sending.", retry: true };
  if (!rd) return { why: "FinCom does not know when Tally’s day was read for your “post again”.", retry: true };
  for (const d of copies || []) {
    const pn = d.part || partNoOf(d.id), who = "Part " + pn + " (" + d.id + ")";
    let rows, jobs;
    try {
      rows = [].concat((await g.Cloud.api("tally_post_ids?select=job_id,created_at,accepted_at,matched_at,reply_vch&client_id=eq." + enc(cid) + "&fincom_id=eq." + enc(d.id) + "&order=created_at.desc&limit=50")) || []).filter(Boolean);
      const ids = Array.from(new Set([d.job, (((d.results || {})[d.id]) || {}).job, (d.retiredBy || {}).withdrawn].concat(rows.map((r) => r.job_id)).filter(Boolean).map(String)));
      jobs = ids.length ? [].concat((await g.Cloud.api("tally_post_jobs?select=id,status,results,created_at,updated_at&id=in.(" + ids.map(enc).join(",") + ")")) || []).filter(Boolean) : [];
    } catch (x) { return { why: "FinCom could not read " + who.toLowerCase() + " in its cloud just now (" + String(errWords(x) || "no answer").slice(0, 120) + "), so it cannot check that the cloud did not send it again after Tally’s day was read.", retry: true }; }
    const say = (w) => ({ why: who + ": " + w });
    for (const r of rows) {
      if (r.matched_at || String(r.reply_vch || "").trim()) return say("FinCom’s cloud has " + (r.matched_at ? "matched it in Tally’s books" : "a reply from Tally naming a voucher for it") + ", so Tally may have it after all.");
      if (tms(r.accepted_at) > rd) return say("Tally accepted a posting of it after Tally’s day was read, so Tally may have it now.");
      if (tms(r.created_at) > rd) return say("FinCom’s cloud posted it again after Tally’s day was read.");
    }
    for (const j of jobs) {
      if (live.includes(String(j.status || ""))) return say("FinCom’s cloud is sending it to Tally again right now.");
      const said = [].concat(j.results || []).filter((x) => x && x.id === d.id && !x.withdrawn);
      if (said.some((x) => x.ok === true || Number(x.created) > 0 || Number(x.altered) > 0)) return say("Tally created or altered a voucher in a posting of it, so Tally may have it now.");
      if (tms(j.updated_at) > rd) return say("its posting in FinCom’s cloud changed after Tally’s day was read.");
    }
  }
  return { why: "" };
}
async function holdNext(co, e, v, A, extra) {
  const was = A.Drafts.get(co.id, v.id);
  if (was && ((((was.results || {})[v.id]) || {}).ok || unanswered(was))) return;      // in Tally, or its send not answered: as it is
  const at = () => new Date().toISOString(), d = Object.assign(draftOf(co, e, v, A, at), extra || {});
  d.state = "waiting"; d.results = Object.assign({}, d.results, { [v.id]: { ok: false, state: "waiting", msg: "", at: at() } });
  await A.Drafts.save(co.id, d, "Tally Payroll: part " + v.part + " of " + v.parts + " to post next");
}

// ---------------------------------------------------------------- a part in Tally that is not the part built now
const xun = (s) => String(s).replace(/&(amp|lt|gt|quot|apos);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[k]);
const fold = (s) => String(s || "").toUpperCase().split(/\s+/).filter(Boolean).join(" ");
// a saved voucher's XML (the builder's own shape) read back: its type, payable, category, net and employees
export function readVoucherXml(x) {
  const s = String(x || ""), one = (re) => xun((s.match(re) || [])[1] || ""), employees = [];
  // (next-fix-payroll-xml) both shapes: 2.5.26's (sort orders; the payable the voucher's party, no ledger line) and the
  // earlier one (a draft saved before it: the payable's ledger line with the net)
  const re = /<EMPLOYEEENTRIES\.LIST>\n<EMPLOYEENAME>([^<]*)<\/EMPLOYEENAME>\n(?:<EMPLOYEESORTORDER>\d+<\/EMPLOYEESORTORDER>\n)?<AMOUNT>([^<]*)<\/AMOUNT>\n([\s\S]*?)<\/EMPLOYEEENTRIES\.LIST>/g;
  let m;
  while ((m = re.exec(s))) {
    const heads = []; const hr = /<PAYHEADNAME>([^<]*)<\/PAYHEADNAME>\n<ISDEEMEDPOSITIVE>(?:Yes|No)<\/ISDEEMEDPOSITIVE>\n(?:<PAYHEADSORTORDER>\d+<\/PAYHEADSORTORDER>\n)?<AMOUNT>([^<]*)<\/AMOUNT>/g; let h;
    while ((h = hr.exec(m[3]))) heads.push({ head: xun(h[1]), amount: Number(h[2]) });
    employees.push({ name: xun(m[1]), amount: Number(m[2]), heads });
  }
  // (next-payroll-xml) 2.5.30's: the payable's party line (LEDGERENTRIES.LIST) with the net; any of the three read the same
  const line = Number(one(/<(?:ALL)?LEDGERENTRIES\.LIST>[\s\S]*?<AMOUNT>([^<]*)<\/AMOUNT>/)) || 0;
  return { type: one(/VCHTYPE="([^"]*)"/), payable: one(/<PARTYLEDGERNAME>([^<]*)<\/PARTYLEDGERNAME>/) || one(/<LEDGERNAME>([^<]*)<\/LEDGERNAME>/), category: one(/<CATEGORY>([^<]*)<\/CATEGORY>/),
    net: line || -Math.round(employees.reduce((t, e) => t + Math.round((Number(e.amount) || 0) * 100), 0)) / 100, employees };
}
const fpOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36) + ":" + s.length; };
const rsx = (p) => "₹" + (Math.abs(p) / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
// (re-review 4) exactly what changed since the part went to Tally: the payable, the voucher type, an employee's pay heads
// (a pay head picked again), cost category, amounts, or an employee no longer on the sheet
export function partChanges(was, now, id) {
  const out = [], cur = new Map(), v0 = now[0] || {};
  now.forEach((v) => v.employees.forEach((e) => cur.set(fold(e.name), { v, e })));
  if (v0.payable && was.payable !== v0.payable) out.push("the salary payable ledger (" + was.payable + " in Tally, " + v0.payable + " now)");
  if (v0.type && was.type !== v0.type) out.push("the voucher type (" + was.type + " in Tally, " + v0.type + " now)");
  was.employees.forEach((we) => {
    const c = cur.get(fold(we.name));
    if (!c) { out.push(we.name + " is no longer on the sheet"); return; }
    const hk = (hs) => hs.map((h) => fold(h.head)).sort().join("|"), hv = (hs) => hs.map((h) => fold(h.head) + "=" + P(h.amount)).sort().join("|");
    if (P(c.e.amount) !== P(we.amount)) out.push(we.name + "’s net (" + rsx(P(we.amount)) + " in Tally, " + rsx(P(c.e.amount)) + " now)");
    else if (hk(we.heads) !== hk(c.e.heads)) out.push(we.name + "’s pay heads (" + we.heads.map((h) => h.head).join(", ") + " in Tally; " + c.e.heads.map((h) => h.head).join(", ") + " now: a pay head picked again)");
    else if (hv(we.heads) !== hv(c.e.heads)) { const now2 = new Map(c.e.heads.map((h) => [fold(h.head), P(h.amount)])); out.push(we.name + "’s amounts by pay head (" + we.heads.filter((h) => now2.get(fold(h.head)) !== P(h.amount)).map((h) => h.head + " " + rsx(P(h.amount)) + " in Tally, " + rsx(now2.get(fold(h.head)) || 0) + " now").join("; ") + ")"); }
    if (c.v.category !== was.category) out.push(we.name + "’s cost category (" + was.category + " in Tally, " + c.v.category + " now)");
  });
  // (fourth review) who joined the part and who is now in another part, by name
  const inWas = new Set(was.employees.map((e) => fold(e.name))), same = id ? now.find((v) => v.id === id) : null;
  if (same) {
    const inNow = new Set(same.employees.map((e) => fold(e.name)));
    const joined = same.employees.filter((e) => !inWas.has(fold(e.name))).map((e) => e.name);
    const moved = was.employees.filter((e) => !inNow.has(fold(e.name)) && cur.has(fold(e.name))).map((e) => e.name + " (now part " + cur.get(fold(e.name)).v.part + ")");
    if (joined.length) out.push("joined this part now: " + joined.slice(0, 4).join(", ") + (joined.length > 4 ? " and " + (joined.length - 4) + " more" : ""));
    if (moved.length) out.push("in another part now: " + moved.slice(0, 4).join(", ") + (moved.length > 4 ? " and " + (moved.length - 4) + " more" : ""));
  } else if (id && !out.length) out.push("this part is no longer made (its employees are in other parts now)");
  if (!out.length) out.push("the employees in it");
  return out.length > 6 ? out.slice(0, 6).concat(["and " + (out.length - 6) + " more"]) : out;
}

// ---------------------------------------------------------------- the month's parts, settled from Tally itself
// (fourth to sixth reviews) bridge 2.5.18 does not look for FinCom's id in Tally before posting: its only guard is the
// posting computer's own record of what it sent (alreadySent). So a part is never sent again on a guess:
//   - every TDSDesk:dc-tp-<yyyymm>-<n> in Tally's copy (one read for the month, the client's book; else the books and the
//     payroll read here) is in Tally, with or without a draft: its employees and amounts against what was sent (or the
//     part built now) -> the same: in Tally; other figures: in Tally as Tally has it (the change named, accepting offered)
//   - a part sent and never answered, or "sent before" with no Tally id (unconfirmed), not in the copy: settled only when
//     the part's own day was read from Tally after the send (tally_days.at at least FRESH_MS after it: tally_books.days_at
//     moves with any day); else it waits ("Tally's copy is older than this send"). Never answered: "not posted" (may go
//     again through any computer, the day read marked: dayGone, released so the sending computer's record lets it go once
//     more). Unconfirmed: "Not confirmed in Tally" until the owner says "Not in Tally:
//     offer it again" (sent_check), then not posted and released (the same computer sends it once more). The same for a
//     journal instead, and for a part once answered in Tally and deleted since
//   - a posting of the part still running in the cloud's queue: waited for
export const FRESH_MS = 5 * 60000;
export const freshAfter = (readAt, sentAt) => { const r = Date.parse(String(readAt || "")), s = Date.parse(String(sentAt || "")); return isFinite(r) && isFinite(s) && r >= s + FRESH_MS; };
const tagRe = (ym, cid) => tpIdRe(ym, cid);
const heads3 = (rows) => { const by = new Map(); rows.forEach((a) => { const k = String(a.centre || ""); if (!k) return; if (!by.has(k)) by.set(k, { name: k, amount: 0, heads: [] }); const e = by.get(k), x = Math.round(Number(a.amount) * 100) / 100; e.heads.push({ head: String(a.ledger || ""), amount: x }); e.amount = Math.round((e.amount + x) * 100) / 100; }); return Array.from(by.values()); };
// readMonth(cid, ym, days) -> null (cannot read) | {dayAt: {yyyy-mm-dd: when that day was last read from Tally}, parts:
// {id: {found: true, no, narr, employees} | {found: false, deleted}}}
// (seventh review) the book that holds a day: of the client's books in the cloud (tally_status, a split Tally's earlier
// years among them), the one beginning latest on or before it (March's payroll approved in April: last year's book)
export function bookFor(g, cid, day) {
  const s = g.TCloud && g.TCloud.st && g.TCloud.st[cid], d8 = String(day || "").replace(/-/g, "").slice(0, 8), f8 = (b) => String(b.from || "").replace(/-/g, "").slice(0, 8);
  const bs = (s && Array.isArray(s.books) ? s.books : []).filter((b) => b && b.book && /^\d{8}$/.test(f8(b)) && f8(b) <= d8).sort((a, b) => f8(b).localeCompare(f8(a)));
  if (bs.length) return String(bs[0].book);
  const bk = g.TCloud && typeof g.TCloud.book === "function" ? g.TCloud.book(cid) : null;
  return bk && bk.book ? String(bk.book) : "";
}
// next-fix-payroll-stuck (staging 17-Dec-2026: "checking Tally's 30-Nov" for good although the Tally computer had read it):
// a day read that finds Tally the same as FinCom's copy uploads nothing, so tally_days.at keeps the day's last upload. The
// cloud says when each day was last known to match Tally (migration 235's tally_days_read_at: the upload, or a whole-day
// read that found it the same); the later time counts, only for the book read for that day. A cloud without 235, or a
// failed ask: tally_days alone, as before (the read never fails for it)
async function sameReads(g, byBook, dayAt) {
  const pairs = Array.from(byBook.entries()).filter(([, ds]) => ds.length);
  if (!pairs.length || !g.TCloud || typeof g.TCloud.rpc !== "function") return;
  try {
    const want = new Set(pairs.flatMap(([b, ds]) => ds.map((d) => b + "|" + d)));
    const rows = await g.TCloud.rpc("tally_days_read_at", { p_books: pairs.map(([b]) => b).slice(0, 8), p_days: Array.from(new Set(pairs.flatMap(([, ds]) => ds))).slice(0, 62) });
    (Array.isArray(rows) ? rows : []).forEach((r) => {
      const d = String((r && r.day) || "").slice(0, 10), t = Date.parse(String((r && r.at) || ""));
      if (!want.has(String(r.book_id) + "|" + d) || !isFinite(t)) return;
      if (!(Date.parse(dayAt[d] || "") >= t)) dayAt[d] = String(r.at);
    });
  } catch (x) { /* a cloud without migration 235: tally_days alone */ }
}
export async function readMonth(cid, ym, days, g = G) {
  try {
    const ds = Array.from(new Set(days)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)), byBook = new Map();
    Array.from(new Set(ds.concat([lastDay(ym)]))).forEach((d) => { const b = bookFor(g, cid, d); if (b) byBook.set(b, (byBook.get(b) || []).concat(ds.includes(d) ? [d] : [])); });
    if (!byBook.size || !g.Cloud || typeof g.Cloud.api !== "function") return null;
    const books = Array.from(byBook.keys()), B = "&book_id=in.(" + books.map(encodeURIComponent).join(",") + ")", re = tagRe(ym, cid);
    const [vs, ...dr] = await Promise.all([g.Cloud.api("tally_vouchers?select=guid,alter_id,vno,narration,cancelled,optional,deleted_at,book_id" + B + "&source=neq.fincom&narration=like." + encodeURIComponent("*TDSDesk:dc-tp-" + ym + "-*"))]
      .concat(books.filter((b) => byBook.get(b).length).map((b) => g.Cloud.api("tally_days?select=day,at&book_id=eq." + encodeURIComponent(b) + "&day=in.(" + byBook.get(b).join(",") + ")"))));
    const parts = {}, live = [], dayAt = {};
    dr.forEach((rows) => (rows || []).forEach((r) => { if (r && r.day) dayAt[String(r.day).slice(0, 10)] = String(r.at || ""); }));
    await sameReads(g, byBook, dayAt);
    (vs || []).forEach((v) => { const m = String((v && v.narration) || "").match(re); if (!m) return;
      if (!v.deleted_at && !v.cancelled && !v.optional) { parts[m[1]] = { found: true, no: String(v.vno || ""), narr: String(v.narration || ""), guid: v.guid, alter: v.alter_id, employees: [] }; live.push(m[1]); }
      else if (!parts[m[1]]) parts[m[1]] = { found: false, deleted: true }; });
    for (let i = 0; i < live.length; i += 40) {
      const ids = live.slice(i, i + 40), byGuid = new Map(ids.map((id) => [parts[id].guid, parts[id]]));
      const al = (await g.Cloud.api("tally_cost_allocs?select=guid,alter_id,ledger,centre,amount&gone_at=is.null" + B + "&guid=in.(" + ids.map((id) => encodeURIComponent('"' + parts[id].guid + '"')).join(",") + ")")) || [];
      byGuid.forEach((p, guid) => { p.employees = heads3(al.filter((a) => a && a.guid === guid && (a.alter_id == null || p.alter == null || Number(a.alter_id) === Number(p.alter)))); });
    }
    return { dayAt, parts };
  } catch (x) { return null; }
}
// the same from the books and the payroll read here (no read time: never trusted to say a part is not in Tally)
export function localMonth(ym, pay, b, cid) {
  const re = tagRe(ym, cid), parts = {}, allocs = (pay && pay.allocs) || [];
  ((b && b.vouchers) || []).forEach((v) => { const m = v && !v.cancel && !v.opt && String(v.narr || "").match(re); if (!m) return;
    parts[m[1]] = { found: true, no: String(v.no || ""), narr: String(v.narr || ""), employees: heads3(allocs.filter((a) => a && String(a.guid) === String(v.id)).map((a) => ({ centre: a.employee, ledger: a.head, amount: a.amt }))) }; });
  return { dayAt: {}, parts };
}
const figs = (emps) => (emps || []).map((e) => fold(e.name) + ":" + (e.heads || []).map((h) => fold(h.head) + "=" + P(h.amount)).sort().join(",")).sort().join("|");
const live3 = async (g, job) => { if (!job) return false; try { const j = ((await g.Cloud.api("tally_post_jobs?select=id,status&id=eq." + encodeURIComponent(job))) || [])[0]; return !!j && ["waiting", "taken", "running"].includes(j.status); } catch (x) { return true; } };
const partNoOf = tpPartNo;
// "sent before" from the posting computer's own record, with no Tally id: not known to be in Tally
export const unconfirmedR = (r) => !!(r && r.ok && r.unconfirmed && !String(r.tallyId || "").trim());
// the drafts the owner said are not in Tally (a sent_check answered "Not in Tally: offer it again"), as the night reads them
export const retriedOf = (prior) => new Set((prior || []).filter((p) => p && p.kind === "sent_check" && p.state === "resolved" && !p.undone && ((p.evidence || [])[0] || {}).t === "retry").map((p) => String(p.key)));
// a day (yyyy-mm-dd) as the owner reads it: "30-Nov"
const dayWords = (day) => { const m = /^\d{4}-(\d{2})-(\d{2})/.exec(String(day || "")); return m ? m[2] + "-" + ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][Number(m[1]) - 1] : String(day || ""); };
// next-fix-payroll-stuck: when FinCom began waiting for a send's day ("client|part id|send time" -> ms), and the words once
// that wait is long: what FinCom waits for, that nothing goes twice, what to check on the Tally computer
const WAITING = new Map();
export const STALL_MS = 10 * 60000;
export const stallWords = (part, day) => "Part " + part + ": FinCom asked the Tally computer to read Tally’s " + dayWords(day) + " again and that read has not come in yet. "
  + "Nothing is sent again until it has, so the salary is never posted twice. Check that FinCom Bridge is running on the Tally computer with this company open in Tally. FinCom goes on by itself once it has read that day.";
const dayOf = (d, built, ym) => String((((d && d.vouchers) || [])[0] || {}).date || (built && built.date) || lastDay(ym)).slice(0, 10);
// drafts: the month's drafts (changed in place, saved; a part in Tally with no draft gets one); built: {id: the part
// built now}; o: {forJournal, now, readMonth, pay, books, prior}
export async function settleParts(co, e, drafts, built, A, g = G, o = {}) {
  const ym = String((e.voucher || {}).period || String(e.dedupe || "").replace(/^payroll:/, "")), now = o.now == null ? Date.now() : o.now, at = () => new Date(now).toISOString(), waits = [], checking = [], asked = [];
  const mine = drafts.filter((x) => x && /^dc-tp-/.test(String(x.id || "")) && x.dedupe === e.dedupe && !x.removed), retried = retriedOf(o.prior);
  const days = [lastDay(ym)].concat(mine.map((d) => dayOf(d, built[d.id], ym)), Object.values(built).map((v) => String(v.date || "").slice(0, 10)));
  const copy = (await (o.readMonth ? o.readMonth(co.id, ym, days) : readMonth(co.id, ym, days, g))) || null;
  const local = localMonth(ym, o.pay, o.books, co.id), parts = Object.assign({}, local.parts, (copy || {}).parts || {});
  const nParts = Math.max(Object.keys(built).length, ...Object.values(parts).filter((p) => p.found).map((p) => partsIn(p.narr)));
  const found = async (d, t, id) => {
    const r = (d && d.results || {})[id] || {};
    if (o.forJournal) waits.push("Part " + partNoOf(id) + " of the Tally Payroll voucher is in Tally (voucher no. " + (t.no || "?") + "). Delete it in Tally first, or post this month as Tally Payroll: a journal would book that salary twice.");
    if (r.ok && !unconfirmedR(r)) return;
    if (!d) { d = { id, from: "daily", kind: "tallyPayroll", created: at(), by: A.me ? A.me() : "", dedupe: e.dedupe, night_entry: e.id, part: partNoOf(id), parts: nParts || partNoOf(id), vouchers: [{ id, kind: "tallyPayroll", date: lastDay(ym) }], removed: false }; drafts.push(d); }
    const ref = (d.sent && d.sent.xml) || (built[id] ? TP.payrollVoucherXml(built[id]) : ""), rv = ref ? readVoucherXml(ref) : null;
    const same = !!rv && figs(rv.employees) === figs(t.employees);
    const asTally = same ? ref : TP.payrollVoucherXml({ id, type: (rv && rv.type) || "Payroll", date: (((d.vouchers || [])[0]) || {}).date || lastDay(ym), payable: (rv && rv.payable) || "", category: (rv && rv.category) || "", narration: "as in Tally",
      employees: t.employees, net: -t.employees.reduce((s, x) => s + P(x.amount), 0) / 100 });
    d.sent = Object.assign({}, d.sent || {}, { xml: asTally, at: (d.sent && d.sent.at) || "", answered: "ok", fromTally: !same });
    d.results = Object.assign({}, d.results, { [id]: { ok: true, state: "posted", tallyId: t.no || "in Tally", existed: true, msg: same ? "In Tally (read from Tally)" : "In Tally with other figures than FinCom sent (read from Tally)", at: at() } });
    d.state = "posted";
    await A.Drafts.save(co.id, d, "Tally Payroll: part " + partNoOf(id) + " found in Tally" + (same ? "" : " with other figures"));
  };
  // every part in Tally (by its FinCom id), with or without a draft. (eighth review) a part retired as not in Tally that
  // is in Tally after all: everything stops, the owner checks Tally (its people were posted again in other parts)
  for (const [id, t] of Object.entries(parts)) {
    if (!t.found) continue;
    const d = mine.find((x) => x.id === id);
    if (d && d.retiredBy) { waits.push("Part " + (d.part || partNoOf(id)) + " (" + id + ") was set aside as not in Tally, but Tally has it now (voucher no. " + (t.no || "?") + "), and its people were posted again in " + ((d.replacedBy || []).join(", ") || "other parts") + ". Check Tally (Day Book) and delete one of them: FinCom posts nothing more for this month until then."); continue; }
    await found(d, t, id);
  }
  for (const d of mine) {
    // next-fix-exact-rewrite (review 2): a part whose earlier send Tally refused, or that an earlier posting held (heldBy),
    // keeps its FinCom id held (the bridge's record and the cloud's list of ids may count it sent): it is settled from
    // Tally's copy like an unanswered send, and once its day was read 5 minutes after that send without it, retired
    // below and its people posted under a fresh part id (never sent under the held id again)
    const r = (d.results || {})[d.id] || {}, unc = unconfirmedR(r), held = !r.ok && ((!!r.heldBy && !r.earlierOk && !r.earlierHeld) || !!(d.sent && d.sent.answered === "refused" && !d.sent.free)), open = unanswered(d) || unc || held, wasOk = !!r.ok && !unc, t = parts[d.id];
    if ((t && t.found) || d.retiredBy) continue;
    if (!open && !(wasOk && o.forJournal) && !(wasOk && t && t.deleted)) continue;
    // (seventh review) a send whose answer was lost carries no posting id: the cloud's posting holding its FinCom id
    const job = r.job || d.job || (open ? ((await partJob(g, co.id, d.id, o.company)) || {}).id : "");
    if (open && await live3(g, job)) { waits.push("On its way to Tally (part " + (d.part || 1) + "): wait for it to finish."); continue; }
    if (!copy) { if (open || o.forJournal) waits.push("FinCom could not read Tally’s copy of the books to settle part " + (d.part || "") + ". Read the books again, then try again."); continue; }
    // the held part's send time is its earlier send's (d.sent.at), never the answer's (r.at: a later press's)
    const sentAt = held ? String((d.sent && d.sent.at) || r.at || "") : [(d.sent && d.sent.at) || "", r.at || ""].sort().pop(), day = dayOf(d, built[d.id], ym);
    // next-auto-finish (the owner, 16-Dec-2026: "how one remembers.. it should automatically comes"): never "press Update
    // now, then Post". FinCom asks the Tally computer for that one day (askDay: the day read FinCom already asks after a
    // posting) once the send is 5 minutes old, and says it is checking; the press (Payroll, Daily Check) carries on by
    // itself once that read is in, and the cloud asks the day again by itself with no page open (migration 234)
    if (!freshAfter(copy.dayAt[day], sentAt) && (held || open)) {
      const due = (Date.parse(sentAt) || now) + FRESH_MS, mins = Math.max(2, Math.ceil((due - now) / 60000) + 1);
      if (now >= due) asked.push(day);
      // next-fix-payroll-stuck: never silent. FinCom notes when it began waiting for this send's day; 10 minutes on (or 10 after the
      // day was due, whichever is later) with no read, it says plainly what it waits for and what to check, and goes on by itself
      const wk = co.id + "|" + d.id + "|" + sentAt, from = WAITING.get(wk) == null ? (WAITING.set(wk, now), now) : WAITING.get(wk);
      checking.push(due);
      waits.push(now >= Math.max(due, from) + STALL_MS ? stallWords(d.part || 1, day)
        : "Part " + (d.part || 1) + ": FinCom is checking Tally’s " + dayWords(day) + " and will send it again by itself (about " + mins + " minutes).");
      continue; }
    if (!freshAfter(copy.dayAt[day], sentAt)) { if (o.forJournal) waits.push("Part " + (d.part || "") + " was sent to Tally at " + String(sentAt).slice(0, 16).replace("T", " ") + " and Tally’s copy of " + day + " is older than this send. Read the books again (FinCom Bridge on the Tally computer brings them in), then try again."); continue; }
    // (sixth review) sent before, the day read since, the id still not in Tally: the owner checks Tally first (Needs you)
    const ver = String(r.at || "-");
    if (unc && !retried.has("sent:" + e.dedupe + ":" + ver)) { waits.push("Not confirmed in Tally: part " + (d.part || "") + " was sent before (the posting computer says so) but is not in Tally’s copy read since. Check Tally (Day Book), then answer it on Needs you."); continue; }
    // next-fix-payroll-stuck: a send Tally answered with an exception (set aside in its Import Exceptions) keeps that mark
    // when it is settled as not in Tally, so Approve counts it as a set-aside copy (never sent beyond its one fresh send)
    const exc0 = !!(d.sent && !d.sent.parked && !d.sent.excepted && exceptedOf({ message: r.said }));
    // (review A) and says what that rests on: Tally's own words for the send read now ("said"), or none known ("none")
    d.sent = Object.assign({}, d.sent || {}, { answered: "gone", dayGone: day, goneAt: at(), asideFrom: String(r.said || "").trim() ? "said" : "none" }, exc0 ? { excepted: true } : {},
      // (next-payroll-post-again) when Tally's answer came, kept before the result is replaced: a word given after it counts
      r.at && !(d.sent && d.sent.answeredAt) && !unanswered(d) ? { answeredAt: String(r.at) } : {});
    d.results = Object.assign({}, d.results, { [d.id]: held ? { ok: false, state: "failed", msg: "FinCom checked Tally’s " + dayWords(day) + ": the earlier send is not there. It goes again as a new entry.", said: "not in Tally", at: at() }
      : { ok: false, state: "failed", msg: "Not in Tally (read from Tally)", said: "not in Tally", at: at() } });
    d.state = "failed";
    await A.Drafts.save(co.id, d, "Tally Payroll: part " + (d.part || "") + " is not in Tally (its day read from Tally after it was sent)");
  }
  // the day(s) to read now (sends at least 5 minutes old): asked once a 5 minutes a day, never a whole-year read
  if (asked.length) await (o.askDay || ((c, ds) => askDay(g, c, ds, now)))(co.id, Array.from(new Set(asked))).catch(() => null);
  // checking: every wait is a day being checked (the press waits and carries on by itself); retryAt: when to look again
  return { waits, drafts, copy, checking: waits.length > 0 && checking.length === waits.length, retryAt: checking.length ? Math.max(now + 15000, Math.min(...checking)) : 0 };
}
// next-auto-finish: one day of a client's books read again from Tally now (FinCom's read back after a posting: the same day
// read, no new kind of Tally request; migration 234's tally_post_day_again re-marks it). A cloud without 233: the Tally
// computer's Update now once (asked by FinCom, never by the person). At most once in 5 minutes for a client's day
const ASKED = new Map();
// (next-payroll-post-again) o.force: a person's word asks the day now, whenever it was last asked (the cloud's own 5-minute
// rule still holds there)
export async function askDay(g, cid, days, now = Date.now(), o = {}) {
  const fresh = days.filter((d) => o.force || !(ASKED.get(cid + "|" + d) > now - FRESH_MS));
  if (!fresh.length) return { skipped: true };
  fresh.forEach((d) => ASKED.set(cid + "|" + d, now));
  try {
    if (g.TCloud && typeof g.TCloud.rpc === "function") { const r = await g.TCloud.rpc("tally_post_day_again", { p_client: cid, p_days: fresh }); if (r && r.ok !== false) return { asked: fresh, via: "day" }; }
  } catch (x) { /* a cloud without migration 234: Update now below */ }
  try { if (typeof g.tallyUpdateNow === "function") { g.tallyUpdateNow(cid); return { asked: fresh, via: "update" }; } } catch (x) { /* nothing more */ }
  return { asked: [] };
}

// ---------------------------------------------------------------- Approve
// the client's findings from last night (the owner's ledger picks, the drafts said not in Tally), as Daily Check reads
// them: the second check needs them to make the very entry the night made (re-review 3)
export async function priorOf(cid, g = G) {
  try {
    const r = await g.Cloud.api("night_findings?select=client_id,kind,key,state,evidence,undone_at&client_id=eq." + encodeURIComponent(cid) + "&state=in.(ask,you,resolved)");
    return (Array.isArray(r) ? r : []).map((f) => ({ cid: f.client_id, kind: f.kind, key: f.key, state: f.state, evidence: f.evidence || [], undone: !!f.undone_at }));
  } catch (e) { return []; }
}
// (next-fix-payroll-redesign) the month in two: the employees to post now (part 1..k) and those held back for Tally (parts
// k+1..), each its own voucher and part id, numbered "part i of n" across both, so the night counts the month done only with
// all of them. base: prepare's input; full: prepare(base); names: Tally's names held back. -> {part, rest, why}
const sameNames = (a, b) => { const x = Array.from(new Set((a || []).map(fold))).sort(), y = Array.from(new Set((b || []).map(fold))).sort(); return x.length === y.length && x.every((n, i) => n === y[i]); };
// (next-payroll-easy) o.each: each employee held back a part of their own (Tally refused them one by one: each posted with
// its own Post now once put right in Tally), numbered after part 1..k in the order of the month's voucher
export function splitMonth(base, full, names, o = {}) {
  const all = (full.vouchers || []).flatMap((v) => v.employees.map((x) => x.name)), ex = new Set((names || []).map(fold));
  const held = all.filter((n) => ex.has(fold(n))), keep = all.filter((n) => !ex.has(fold(n)));
  if (!held.length) return { why: "None of these employees is in this month's voucher. Nothing was sent." };
  if (!keep.length) return { why: "Every employee is held back: nobody is left to post now." };
  const groups = o.each ? held.filter((n, i) => held.findIndex((x) => fold(x) === fold(n)) === i).map((h) => all.filter((n) => fold(n) !== fold(h))) : [keep];
  const a0 = prepare(Object.assign({}, base, { skip: held })), bs = groups.map((sk) => prepare(Object.assign({}, base, { skip: sk })));
  const bad = bs.find((b0) => b0.problems.length);
  if (a0.problems.length || bad || a0.missing.length) return { why: "Not posted: " + (a0.problems[0] || (bad && bad.problems[0]) || "a pay head to pick") + "." };
  const k = a0.vouchers.length, n = k + bs.reduce((t, b0) => t + b0.vouchers.length, 0);
  const part = prepare(Object.assign({}, base, { skip: held, parts: n })).vouchers;
  let at = k;
  const rest = groups.flatMap((sk, gi) => { const off = at; at += bs[gi].vouchers.length; return prepare(Object.assign({}, base, { skip: sk, parts: n, partNo: (i) => off + i + 1 })).vouchers; });
  const sum = (vs, f) => vs.reduce((s, v) => s + P(v[f]), 0);
  if (sum(part, "net") + sum(rest, "net") !== sum(full.vouchers, "net") || sum(part, "gross") + sum(rest, "gross") !== sum(full.vouchers, "gross")) return { why: "The two parts do not add up to the month. Nothing was sent." };
  return { part, rest, held, keep };
}
// (next-fix-pay-stale, 14-Dec-2026: the owner re-uploaded November's sheet; Post said "Changed since last night. Run
// again.") what differs between the month's entry in FinCom's cloud (ev: made from an earlier sheet) and the vouchers made
// from the salary kept now, in plain words ("" when the figures are the same). n: the employees on the sheet kept now
export function entryDiff(ev, vouchers, n) {
  ev = ev || {}; const vs = vouchers || [], tp = ev.kind === "tallyPayroll", f = (c) => inr(c / 100), out = [];
  const gross = vs.reduce((s, v) => s + P(v.gross), 0), net = vs.reduce((s, v) => s + P(v.net), 0), pay = String((vs[0] || {}).payable || "");
  const eg = tp ? P(ev.gross) : (ev.lines || []).reduce((s, l) => s + P(l.dr), 0), en = tp ? P(ev.net) : (ev.lines || []).filter((l) => l.ledger === ev.party).reduce((s, l) => s + P(l.cr), 0);
  if (eg !== gross) out.push("gross " + f(eg) + " in FinCom’s copy, " + f(gross) + " on the sheet kept now");
  if (en !== net) out.push("net " + f(en) + " in FinCom’s copy, " + f(net) + " on the sheet kept now");
  if (tp && n != null && Number(ev.n) && Number(ev.n) !== n) out.push(ev.n + " employees in FinCom’s copy, " + n + " on the sheet kept now");
  if (tp && ev.party && pay && ev.party !== pay) out.push("salary payable " + ev.party + " in FinCom’s copy, " + pay + " now");
  return out.join("; ");
}
export const staleWords = (ym, diff) => "Not posted: FinCom’s copy of " + monLabel(ym) + " was made from an earlier salary sheet" + (diff ? " (" + diff + ")" : "") + ". Nothing was sent to Tally.";
// next-fix-paystale2 (staging 16-Dec-2026, a client's November: part 2 sent, Tally answered "created 0 of 1, exceptions 1"
// with no clean refusal; the sheet changed since; every press said "part of Nov 2026 is already in Tally, on its way, or
// waiting for Tally" and nothing happened) the month's earlier parts settled from Tally first, by the very rules Approve
// uses (settleParts): a part in Tally's day book is in Tally; one sent and not in a day read 5 minutes after its send is
// marked not in Tally (Approve then retires it and posts its people under a fresh id). -> {waits, readAfter (when the
// day must have been read after, for the parts still open), settled}. Nothing open: nothing read
export async function settleMonth(co, ym, A, g = G, o = {}) {
  const ds = ((await A.Drafts.load(co.id, true)) || []).filter((d) => d && !d.removed && d.dedupe === dedupeOf(ym) && /^dc-tp-/.test(String(d.id || "")));
  const open = (d) => { const r = (d.results || {})[d.id] || {}; return !r.ok && !d.retiredBy && (unanswered(d) || (d.sent && d.sent.answered === "refused" && !d.sent.free) || unconfirmedR(r)); };
  if (!ds.some(open)) return { waits: [], readAfter: 0, settled: false };
  const sentAt = ds.filter(open).map((d) => Date.parse(String((d.sent && d.sent.at) || ((d.results || {})[d.id] || {}).at || "")) || 0).reduce((a, b) => Math.max(a, b), 0);
  const e = o.entry || (await loadEntry(co.id, ym, g)) || { id: "", dedupe: dedupeOf(ym), voucher: { period: ym } };
  const st = await settleParts(co, e, ds, {}, A, g, { readMonth: o.readMonth, pay: o.pay || payData(g), books: o.books || (g.S && g.S.books) || {}, prior: o.prior || await priorOf(co.id, g), company: A.postCompany ? A.postCompany(co) : "" });
  return { waits: st.waits, readAfter: sentAt ? sentAt + FRESH_MS : 0, settled: !st.waits.length, checking: !!st.checking, retryAt: st.retryAt || 0 };
}
// a part of the month in Tally, on its way, or held back waiting for Tally (its drafts): the month's entry is never made
// again then (what is in Tally was posted from the entry as it is)
export async function monthOut(cid, ym, A) {
  const ds = ((await A.Drafts.load(cid, true)) || []).filter((d) => d && !d.removed && d.dedupe === dedupeOf(ym) && /^dc-tp-/.test(String(d.id || "")));
  // (16-Dec-2026, staging: part 2 of an old split, held back, was later sent whole and found not in Tally ("gone") or retired:
  // its stale heldBack mark kept the month locked) a part settled as not in Tally, or retired, holds nothing back any more
  const settledOut = (d) => !!d.retiredBy || !!(d.sent && d.sent.answered === "gone" && d.sent.dayGone);
  return ds.some((d) => { const r = (d.results || {})[d.id] || {}; if (!r.ok && settledOut(d)) return false; return r.ok || r.state === "sent" || unanswered(d) || !!d.heldBack; });
}
// e: the night's payroll entry (night_entries row); env (tests, the page): {g, A, recheck, rpc, books, pay, prior, seen,
// progress, jobs, accept (the owner accepts the parts in Tally as they are)}. Returns {ok, words, proof, queued} or
// {ok: false, why, install?, problems?, proof?, stuck?, canAccept?}
export async function approveTallyPayroll(e, env = {}) {
  // (review 4) never while employees are being created (and the other way round: createEmployees)
  if (flight.what) return { ok: false, why: FLIGHT_WORDS[flight.what], busy: true };
  flight.what = "approve";
  try { return await approveTallyPayroll0(e, env); } finally { flight.what = ""; }
}
async function approveTallyPayroll0(e, env = {}) {
  const g = env.g || G, cid = e.client_id, ym = String((e.voucher || {}).period || ""), ev = e.voucher || {};
  const no = (why, extra) => Object.assign({ ok: false, why }, extra || {});
  let monthCopy = null;
  if (!/^\d{6}$/.test(ym)) return no("This payroll entry names no month. Run again.");
  const co = env.co || (typeof g.CO === "function" ? g.CO(cid) : null);
  if (!co) return no("This client is not open here.");
  const A = env.A || await import("./asstEntries.js");
  const rpc = env.rpc || ((fn, args) => g.Cloud.api("rpc/" + fn, { method: "POST", body: args || {} }));
  // 1. may it be posted, and by a bridge that knows the payroll voucher
  const gate = A.postGate(co);
  if (!gate.ok) return no(gate.why);
  // next-fix-pay-checking (review F3): this client's books not read on this page yet: asked first (and the computers, when
  // not read), so the bridge is known when it can be
  try { const T = g.TCloud, s0 = T && T.st && T.st[cid]; if (T && (typeof T.on !== "function" || T.on()) && !(s0 && Array.isArray(s0.books))) await ensureBridgeKnown(co, {}, g); } catch (x) { /* said below */ }
  const br = bridgeState(co, g);
  if (br.state === "old") return no(OLD_BRIDGE + ".", { install: true, version: br.version, where: br.where });
  // (next-fix-payroll-flow) a bridge FinCom has not heard from yet is not called old: nothing is sent until it is known
  if (br.state !== "ok") return no(br.state === "none" ? br.words : CHECKING + " FinCom has not heard yet from the FinCom Bridge that posts for this company. Open FinCom Bridge on the Tally computer, wait a minute, then press Approve again.", { unknown: true, where: br.where });
  const company = A.postCompany(co);
  { const why = TP.companyProblem(company); if (why) return no(why + "."); }
  // 2. the second check: the night's builder again on the books here (again.js recheck), the month's own parts left out
  // (review B3: a part already in Tally is what is being finished, not salary booked since)
  const drafts = (await A.Drafts.load(cid, true)) || [];
  const mine = drafts.filter((d) => d && /^dc-tp-/.test(String(d.id || "")) && d.dedupe === e.dedupe && !d.removed);
  const ledgers = ((await A.clientLedgers(co, true)) || []).map((l) => l.name);
  const prior = env.prior || await priorOf(cid, g);
  const recheck = env.recheck || (await import("../screens/daily/again.js")).recheck;
  const why1 = await recheck(e, Object.assign({ prior, drafts: drafts.filter((d) => !mine.includes(d)), ledgers }, env.jobs ? { jobs: env.jobs } : {}, env.now != null ? { now: env.now } : {}, env.bookId != null ? { bookId: env.bookId } : {}));
  if (why1) return no(why1);
  const b = env.books || (g.S && g.S.books) || {}, pay = env.pay || payData(g);
  // (review 3) the payable ledger is the one the night's entry names (the Payroll page's pick, else the one certain by
  // name); a night entry naming none takes the one found now
  const base = { co, ym, rows: monthRows(b, ym), date: iso(ev.date), pay, ledgers, books: b, payable: ev.kind === "tallyPayroll" ? ev.party : "" };
  let p = prepare(base);
  if (p.missing.length) return no("Pick the Tally pay head for " + p.missing.map(TP.keyWords).join(", ") + " on Payroll first.", { problems: p.problems });
  if (p.problems.length) return no("Not posted: " + p.problems[0] + (p.problems.length > 1 ? " (and " + (p.problems.length - 1) + " more on Payroll)" : "") + ".", { problems: p.problems });
  let xmls = p.vouchers.map(TP.payrollVoucherXml);
  const gross = p.vouchers.reduce((s, v) => s + P(v.gross), 0), net = p.vouchers.reduce((s, v) => s + P(v.net), 0);
  if (ev.kind === "tallyPayroll") {
    if (P(ev.gross) !== gross || P(ev.net) !== net || (ev.party && ev.party !== p.payable) || p.vouchers.some((v) => v.payable !== p.payable)) return no(staleWords(ym, entryDiff(ev, p.vouchers)), { changed: true });
  } else {
    const lines = ev.lines || [], dr = lines.reduce((s, l) => s + P(l.dr), 0), cr = lines.filter((l) => l.ledger === ev.party).reduce((s, l) => s + P(l.cr), 0);
    if (dr !== gross || cr !== net) return no(staleWords(ym, entryDiff(ev, p.vouchers)), { changed: true });
  }
  // (next-fix-payroll-redesign, the Payroll page's "Post the other M employees now, these N later") the employees Tally will
  // refuse (env.exclude, Tally's names) left out of a voucher of its own, part 1; they are the month's last part, kept as a
  // draft "waiting for Tally" (heldBack) before anything is sent, so the month is never counted done without them, and posted
  // later as their own voucher under their own part id (env.rest). Only while no part of the month is in Tally or on its way
  let waitRest = null;
  if (env.exclude && env.exclude.length) {
    if (mine.some((d) => { const r = ((d.results || {})[d.id]) || {}; return r.ok || r.state === "sent" || unanswered(d); })) return no("Part of " + monLabel(ym) + " is already in Tally or on its way, so FinCom does not split it now. Post the rest as it stands.");
    const sp = splitMonth(base, p, env.exclude, { each: !!env.each });
    if (sp.why) return no(sp.why);
    p = Object.assign({}, p, { vouchers: sp.part }); xmls = p.vouchers.map(TP.payrollVoucherXml); waitRest = sp.rest;
  }
  if (env.seen && env.seen.join("") !== xmls.join("")) return no("The salary kept with the books is not the sheet shown here. Keep this sheet with the books; Daily Check checks it again tonight.");
  // (fourth, fifth reviews) the month's parts settled from Tally itself first (above): every part in Tally by its FinCom
  // id, with or without a draft; a send never answered only from a copy read after it
  {
    const st = await settleParts(co, e, mine, Object.fromEntries(p.vouchers.map((v) => [v.id, v])), A, g, { readMonth: env.readMonth, now: env.now, pay, books: b, prior, company });
    if (st.waits.length) return no(st.waits[0], st.checking ? { checking: true, retryAt: st.retryAt } : {});
    st.drafts.forEach((d) => { if (!mine.includes(d)) mine.push(d); });
    monthCopy = st.copy || null;
  }
  // next-payroll-post-again: a member's "Deleted in Tally – post again", checked by a day read after it and confirmed after
  // that read (againOf), lets ONE fresh send through the set-aside stops below; never on the re-run after a part was set
  // aside in this press (env.parkedAgain), never a release already used
  const rel0 = env.parkedAgain ? null : againOf(mine, monthCopy, ym, { now: env.now }), rel = rel0 && rel0.step === "released" ? rel0 : null, noWords = [];
  let relNotes = [];
  // a part already in Tally is not sent again; one on its way is waited for
  const done = new Map(), byId = new Map(p.vouchers.map((v, i) => [v.id, xmls[i]])), inTally = [];
  for (const d of mine) {
    const r = (d.results || {})[d.id] || {};
    if (r.ok) { inTally.push(d); done.set(d.id, r); continue; }
    if (r.state === "sent" && (r.job || d.job)) {
      let live = true;
      try { const j = ((await g.Cloud.api("tally_post_jobs?select=id,status&id=eq." + encodeURIComponent(r.job || d.job))) || [])[0]; live = !!j && ["waiting", "taken", "running"].includes(j.status); } catch (x) { live = true; }
      if (live) return no("On its way to Tally: wait for it to finish.");
    }
  }
  // (review B2) a part in Tally counts only when it is the very part built now (its saved XML, byte for byte). (re-review 4)
  // one that is not: what changed is said exactly; the owner may accept the parts in Tally as they are and post the rest,
  // only when the rest can be built without anyone in those parts and the parts add up to the night's entry
  // (eighth review) a part proven not in Tally (its day read from Tally at least 5 minutes after the send, its id not
  // there, no posting of it running: settleParts' dayGone) is RETIRED: never sent under that id again (neither the
  // posting computer's record nor the cloud's list of ids would let it go, and nothing needs releasing). Its people are
  // posted under fresh part numbers (the next ids of the month no posting has used), the parts' "part i of n" counted
  // again as when parts in Tally are accepted; the old draft says it was retired and by which parts it was replaced
  let plan = p.vouchers;
  const nPart = (d) => Number(d.part) || tpPartNo(d.id) || 0;
  // (212's approval) a month half-posted across the release that put the client in the mark: a part in Tally under its
  // older id (dc-tp-<yyyymm>-<n>) with the very people and amounts of part n built now is that part, in Tally
  for (const d of inTally) {
    if (!tpOld(d.id)) continue;
    const i = p.vouchers.findIndex((x) => !tpOld(x.id) && tpPartNo(x.id) === tpPartNo(d.id));
    if (i < 0 || figs(readVoucherXml(sentXmlOf(d)).employees) !== figs(readVoucherXml(xmls[i]).employees)) continue;
    p.vouchers[i] = Object.assign({}, p.vouchers[i], { id: d.id }); xmls[i] = sentXmlOf(d); byId.set(d.id, xmls[i]);
  }
  const oldNote = (d) => tpOld(d.id) ? " (in Tally under its older id " + d.id + ", from before FinCom put the client in the payroll mark: the same part " + tpPartNo(d.id) + ", safe to accept as it is in Tally)" : "";
  const cmpId = (d) => tpOld(d.id) ? ((p.vouchers.find((x) => tpPartNo(x.id) === tpPartNo(d.id)) || {}).id || d.id) : d.id;
  const differs = inTally.filter((d) => sentXmlOf(d) !== byId.get(d.id));
  const retired = mine.filter((d) => !(((d.results || {})[d.id]) || {}).ok && (d.retiredBy || (d.sent && d.sent.answered === "gone" && d.sent.dayGone)));
  const usedIds = new Set(retired.concat(inTally).map((d) => partNoOf(d.id)));
  const reuse = p.vouchers.some((v) => !done.has(v.id) && usedIds.has(partNoOf(v.id)) && !inTally.some((d) => d.id === v.id));
  // (review of 1eca3c7b2) "Post these N" posts only the employees held back: never the whole month when nothing of it is in Tally
  if (env.rest && !(differs.length || reuse)) return no("Nothing of " + monLabel(ym) + " is in Tally yet, so FinCom does not post only these employees. Nothing was sent: post the month as it stands.");
  // (next-payroll-easy) "Post now" for some of the employees held back for Tally: the others held back stay out of the new
  // part, their own parts (numbers, ids, amounts) kept for them, and the month stays open for them
  const othersHeld = env.rest ? mine.filter((d) => d.heldBack && !d.removed && !d.retiredBy && !((((d.results || {})[d.id]) || {}).ok)).map((d) => { const x = readVoucherXml(sentXmlOf(d)); return { d, x, names: x.employees.map((y) => y.name) }; })
    .filter((h) => h.names.length && !h.names.some((n) => env.rest.some((m) => fold(m) === fold(n)))) : [];
  // (review of 4aaba78a6) a part Tally set aside goes again under a fresh id at most once, and only when it can be numbered now
  // (re-check of 62e410ddf) "set aside": any exception counted (parked, or with errors too): Tally may hold a copy of it
  // next-fix-payroll-stuck (staging 17-Dec-2026): a part sent before the set-aside marks existed (no sent.parked nor
  // sent.excepted) and settled as not in Tally counts as set aside when the cloud's own answer for it says exceptions (its
  // posting: the one retiring it withdrew, else the part's own): never a third or fourth copy into Import Exceptions
  // review A: that answer read strictly. Settled before the marks (its words already "not in Tally") and the cloud not
  // readable just now, or holding no answer from Tally for it (posted straight through the Tally computer): FinCom cannot
  // tell whether Tally set it aside, so it stops and sends nothing (never guessed toward sending). A part settled since
  // (asideFrom: its own words read then), or answered with the marks kept (madeNothing with them): its draft says it
  const legacyAside = new Set(), jobOf = new Map();
  const partJobOf = async (d, known) => { if (!jobOf.has(d.id)) jobOf.set(d.id, await partJob(g, co.id, d.id, company, known, { strict: true, any: true })); return jobOf.get(d.id); };
  for (const d of mine) {
    const r0 = ((d.results || {})[d.id]) || {};
    if (!d.sent || d.sent.parked || d.sent.excepted || r0.ok || !(d.retiredBy || d.sent.answered === "gone")) continue;
    if (exceptedOf({ message: r0.said })) { legacyAside.add(d.id); continue; }
    // (review 3) a retired part a member's release already covered (its copy confirmed deleted, the fresh copy sent): not asked again
    if (d.retiredBy && mine.some((o) => o.releasedBy && (o.releasedBy.replaces || []).includes(d.id))) continue;
    // next-fix-payroll-aside-1229: a draft sent (or made: a later send under the same id replaces sent.at) before 10-Dec-2026
    // kept only part of Tally's reply, so its settle's words ("said" or "none") cannot show an exception: read as settled
    // before the marks. No time known: the same
    const ts = (d.log || []).map((x) => tms(x && x.at)).concat(tms(d.sent.at)).filter(Boolean), af = ts.length && Math.min(...ts) >= ASIDE_WORDS_FROM ? d.sent.asideFrom : "";
    if (af === "said" || (d.sent.madeNothing && "bridgeVer" in d.sent)) continue;
    const j = await partJobOf(d, (d.retiredBy && d.retiredBy.withdrawn) || r0.job || d.job), pn = d.part || partNoOf(d.id);
    if (j && j.excepted) { legacyAside.add(d.id); continue; }
    const was = "Part " + pn + " (" + d.id + ") was sent to Tally before FinCom kept whether Tally set a part aside in its Import Exceptions, and ";
    if (j && j.error && (d.retiredBy || d.sent.dayGone)) { if (rel) { noWords.push(pn); continue; } return no(was + "FinCom could not read Tally’s answer to it from FinCom’s cloud just now. Nothing was sent: press Post again in a few minutes.", { parkedStop: true }); }
    // only a RETIRED part (proven not in Tally: retired, or its day read; its people go again under a fresh id) stops here
    if (af === "none" || !(d.retiredBy || d.sent.dayGone)) continue;      // settled since with no answer from Tally at all: as before
    if (!j || !j.answer) { if (rel) { legacyAside.add(d.id); noWords.push(pn); continue; } return no(was + "FinCom cannot tell what Tally said about it: FinCom’s cloud holds no answer from Tally for it. Nothing was sent: FinCom does not send this month again by itself, so the salary is never booked twice. Check Tally’s Import Exceptions on the Tally computer before anything more is posted: if a copy of this month is there, delete it (do not accept it), then press ‘Deleted in Tally – post again’.", { parkedStop: true, unknownAside: true }); }
  }
  const aside = (d) => !!(d && d.sent && (d.sent.parked || d.sent.excepted)) || !!(d && legacyAside.has(d.id));
  const parkedCopies = mine.filter(aside).length, warnTail = parkedCopies ? " " + PARKED_WARN + (parkedCopies > 1 ? " Tally holds " + parkedCopies + " set-aside copies of this month there." : "") : "";
  {
    const copies = parkedCopies;
    for (const d of retired) {
      if (rel || d.retiredBy || !aside(d)) continue;
      // review C: a send set aside before its draft kept Tally's marks: the cloud's own answer for it, read strictly
      const j = unmarkedSend(d.sent) ? await partJobOf(d, (((d.results || {})[d.id]) || {}).job || d.job) : null;
      const isResend = mine.some((o) => o !== d && aside(o) && (o.replacedBy || []).includes(d.id));
      const k = parkedResendOk(d, br, { booksRead: !!env.booksRead, copies, isResend, said: (j && !j.error && j.answer) || null, saidErr: (j && j.error) || "" });
      // next-payroll-post-again: the one copy sent for a member's word, set aside again: said so, and the way out again
      if (!k.ok && isResend && d.releasedBy) return no("Tally set part " + (d.part || partNoOf(d.id)) + " (" + d.id + ") aside in its Import Exceptions again: it was the one fresh copy FinCom sent after " + (d.releasedBy.by || "a member") + " said the earlier copies were deleted there. FinCom sends one copy for each such word and sent no more."
        + " If you delete this copy from Tally’s Import Exceptions too, press ‘Deleted in Tally – post again’ once more; else accept it in Tally (create what Tally asks for first). " + PARKED_WARN + (copies > 1 ? " Tally holds " + copies + " set-aside copies of this month there now." : ""), { parkedStop: true, copies });
      if (!k.ok) return no(k.why, { parkedStop: true, needRead: !!k.needRead, copies });
    }
    // next-payroll-post-again: the release's own checks. The bridge must give the voucher number (2.5.31), and every master
    // Tally named missing for a copy must be in FinCom's read of Tally now (Tally's words for each copy: its draft's marks,
    // else the cloud's own answer for it, read strictly)
    if (rel) {
      const ver = String((br && br.version) || "").trim(), stay = " Nothing was sent. Your word that the copies were deleted stays: once that is done, press Post again and the one fresh copy goes then.";
      if (!ver || vkey(ver) < vkey(NUMBERS_FROM)) return no("Not sent yet: FinCom Bridge " + (ver ? ver + " " : "") + "on the Tally computer is older than " + NUMBERS_FROM + ", which gives the voucher number Tally lacked for the copies set aside. Install FinCom Bridge " + NUMBERS_FROM + " or later there (from the Tally page)." + stay, { parkedStop: true, again: true });
      const names = [];
      for (const d of rel.copies) {
        const s0 = d.sent || {}, pn = d.part || partNoOf(d.id);
        let words = [s0.words || "", (((d.results || {})[d.id]) || {}).said || ""].join(" | ");
        if (s0.missingMaster || unmarkedSend(s0) || s0.otherWords) {
          const j = await partJobOf(d, (d.retiredBy && d.retiredBy.withdrawn) || (((d.results || {})[d.id]) || {}).job || d.job);
          if (j && j.answer) words += " | " + wordsOf(j.answer.lineError).concat(wordsOf(j.answer.tally_words), [String(j.answer.message || j.answer.reason || "")]).join(" | ");
          else if (s0.missingMaster) return no("When part " + pn + " was set aside, Tally named a master it did not have, and FinCom " + (j && j.error ? "could not read Tally’s words for it from FinCom’s cloud just now, so it cannot check that the master is in Tally now. Nothing was sent: press Post again in a few minutes; your word that the copies were deleted stays."
            : "has no record of which one, so it cannot check that the master is in Tally now. Create in Tally what that copy named (its words were in Tally’s Import Exceptions), then press Post again: FinCom does not send it while it cannot tell. Nothing was sent."), { parkedStop: true, again: true });
          else if (!noWords.includes(pn)) noWords.push(pn);
        }
        const ms = missingMastersOf(words);
        if (s0.missingMaster && !ms.length) return no("When part " + pn + " was set aside, Tally named a master it did not have, but FinCom cannot tell which from Tally’s words, so it cannot check that it is in Tally now. Nothing was sent.", { parkedStop: true, again: true });
        ms.forEach((x) => names.push(Object.assign({ part: pn }, x)));
      }
      const am = againMastersWhy(names, { pay, ledgers, vouchers: p.vouchers });
      if (am.why) return no(am.why, { parkedStop: true, again: true, againMissing: true });
      relNotes = am.notes;
    }
  }
  if (differs.length || reuse) {
    const kept = inTally.map((d) => ({ d, x: readVoucherXml(sentXmlOf(d)), no: nPart(d) }));
    const skip = kept.flatMap((k) => k.x.employees.map((x) => x.name)), used = new Set(kept.map((k) => k.no));
    const exNet = (waitRest || []).reduce((s, v) => s + P(v.net), 0) + othersHeld.reduce((s, h) => s + P(h.x.net), 0), exGross = (waitRest || []).reduce((s, v) => s + P(v.gross), 0) + othersHeld.reduce((s, h) => s + P((((h.d.vouchers || [])[0]) || {}).gross), 0);
    const keptNet = kept.reduce((s, k) => s + P(k.x.net), 0), keptGross = kept.reduce((s, k) => s + P(((k.d.vouchers || [])[0] || {}).gross), 0);
    const onSheet = new Set(p.vouchers.flatMap((v) => v.employees.map((x) => fold(x.name))));
    let rest = null, canWhy = "";
    const nowNet = new Map(p.vouchers.flatMap((v) => v.employees.map((x) => [fold(x.name), P(x.amount)])));
    if (!skip.every((nm) => onSheet.has(fold(nm)))) canWhy = "someone in that part is no longer on the sheet";
    else if (kept.some((k) => k.x.employees.some((x) => nowNet.get(fold(x.name)) !== P(x.amount)))) canWhy = "the parts in Tally have other amounts than the sheet";
    else {
      const all = skip.length >= onSheet.size;
      // next-fix-exact-rewrite (review 2): the employees held back for Tally (the Payroll page's split) stay out of the new
      // parts too, and their part keeps its own number and id
      const exNames = (waitRest ? waitRest.flatMap((v) => v.employees.map((x) => x.name)) : []).concat(othersHeld.flatMap((h) => h.names)), skip2 = skip.concat(exNames);
      const restNos = (waitRest || []).map((v) => Number(v.part) || 0).concat(othersHeld.map((h) => nPart(h.d))), restIds = (waitRest || []).map((v) => partNoOf(v.id)).concat(othersHeld.map((h) => partNoOf(h.d.id)));
      const r0 = all ? { vouchers: [], problems: [], missing: [] } : prepare(Object.assign({}, base, { skip: skip2 }));
      const freeNo = (k, u) => { const out = []; for (let i = 1; out.length < k; i++) if (!u.has(i)) out.push(i); return out; };
      const nos = freeNo(r0.vouchers.length, new Set(Array.from(used).concat(restNos))), idn = freeNo(r0.vouchers.length, new Set(Array.from(usedIds).concat(Array.from(used), restNos, restIds)));
      const r1 = all || !r0.vouchers.length ? r0 : prepare(Object.assign({}, base, { skip: skip2, partNo: (i) => nos[i], idNo: (i) => idn[i], parts: kept.length + r0.vouchers.length + restNos.length }));
      const rg = r1.vouchers.reduce((s, v) => s + P(v.gross), 0), rn = r1.vouchers.reduce((s, v) => s + P(v.net), 0);
      if (r1.problems.length || r1.missing.length) canWhy = r1.problems[0] || "a pay head to pick";
      else if (keptNet + rn !== net - exNet || keptGross + rg !== gross - exGross) canWhy = "the parts in Tally have other amounts than the sheet";
      else rest = r1.vouchers;
    }
    // (third review) what was accepted is kept as a fingerprint of the differences (each employee's amounts by pay head
    // among them): anything else differing since is asked again
    const changes = !differs.length ? [] : differs.map((d) => (differs.length > 1 || inTally.length > 1 || p.vouchers.length > 1 ? "part " + nPart(d) + ": " : "") + partChanges(readVoucherXml(sentXmlOf(d)), p.vouchers, cmpId(d)).join("; ") + oldNote(d));
    const fp = fpOf(changes.join("|") + "#" + (rest || []).map(TP.payrollVoucherXml).join(""));
    // (next-fix-payroll-redesign) "Post these N": accepted when what is left is exactly the employees held back for Tally
    const restOk = !!(env.rest && rest && rest.length) && sameNames(rest.flatMap((v) => v.employees.map((x) => x.name)), env.rest);
    const accepted = env.accept || restOk || differs.every((d) => d.accepted && d.accepted.fp === fp);
    if (env.rest && !restOk) return no("What is left to post for " + monLabel(ym) + " is not exactly the employees waiting (" + env.rest.join(", ") + "). Nothing was sent.");
    if (!differs.length && !rest) return no("FinCom cannot post the rest of " + monLabel(ym) + " in new parts (" + canWhy + "). Nothing was sent.");
    if (!accepted || !rest) {
      const label = differs.length === 1 ? "Part " + nPart(differs[0]) : "Parts " + differs.map(nPart).join(" and ");
      return no(label + " in Tally differs from the sheet now: " + changes.join(". ") + ". " + (rest ? "On Payroll you can accept " + label.toLowerCase() + " as it is in Tally and post the rest." : "Correct it in Tally or on the sheet first (" + canWhy + "); FinCom posts nothing until they agree."),
        { stuck: true, canAccept: !!rest, changes });
    }
    // (third review) the month's new count of parts on the parts kept too, so the night counts the month done
    const total = kept.length + rest.length + othersHeld.length;
    for (const k of kept) {
      const d = k.d, dif = differs.includes(d), fresh = dif && !(d.accepted && d.accepted.fp === fp);
      if (!fresh && Number(d.parts) === total) continue;
      if (fresh) d.accepted = { by: A.me(), at: new Date().toISOString(), fp };
      d.parts = total;
      await A.Drafts.save(co.id, d, "Tally Payroll: part " + nPart(d) + (fresh ? " accepted as it is in Tally" : " of " + total));
    }
    plan = kept.map((k) => ({ id: k.d.id, part: k.no, parts: total, employees: k.x.employees, net: k.x.net, kept: true })).concat(rest).sort((a, c) => a.part - c.part);
    // the retired parts say so (and the parts that replace them); a part never sent that is not in the plan now goes
    const nowIds = new Set(plan.map((v) => v.id)), by = rest.map((v) => v.id);
    // (ninth review) each retired part's earlier posting in the cloud's queue is withdrawn first (migration 212), so no Retry,
    // requeue or other page can send the old id again; a posting still being sent: on its way, nothing retired yet. A cloud
    // without 212: wait (tenth review). Review of cd839fdce (5): EVERY copy withdrawn before ANY is saved as retired (a
    // withdrawal already made stays: 212's withdraw is safe twice, and the next press withdraws the rest)
    const toRetire = mine.filter((d) => retired.includes(d) && !d.retiredBy), wds = new Map();
    for (const d of toRetire) {
      const wd = await withdrawOld(g, co.id, d, company);
      // (next-payroll-post-again) the cloud's own reason when it is not a posting still going (a check of Tally of its own not
      // settled yet): what FinCom waits for, said plainly, never "on its way" (review of cd839fdce: never "settles by itself")
      if (wd.busy) return no(wd.why && !/still being sent/i.test(wd.why) ? "Part " + nPart(d) + " (" + d.id + "): FinCom’s cloud cannot set its earlier posting aside yet (" + wd.why.replace(/\.?\s*$/, "") + "). FinCom waits for a check of Tally that FinCom Bridge makes on the Tally computer. Nothing was sent, and nothing will be sent twice. Check that FinCom Bridge is running on the Tally computer with this company open in Tally, then press Post again." : "On its way to Tally (part " + nPart(d) + "): wait for it to finish.");
      if (wd.wait) return no(wd.wait);
      if (wd.error) return no("FinCom could not withdraw the earlier posting of part " + nPart(d) + " in its cloud (" + wd.error + "). Nothing was sent.");
      wds.set(d, wd);
    }
    for (const d of toRetire) {
      d.retiredBy = { at: new Date().toISOString(), by: A.me ? A.me() : "", why: "not in Tally’s copy of " + (d.sent.dayGone || "its day") + " read after the send", withdrawn: wds.get(d).job || "" }; d.replacedBy = by; d.state = "failed";
      await A.Drafts.save(co.id, d, "Tally Payroll: part " + nPart(d) + " (" + d.id + ") retired, not in Tally; posted again as " + by.join(", "));
    }
    for (const d of mine) {
      if (toRetire.includes(d)) continue;
      if (!nowIds.has(d.id) && !d.sent && !d.retiredBy && !d.removed && !(((d.results || {})[d.id]) || {}).ok && !othersHeld.some((h) => h.d === d)) { d.removed = true; await A.Drafts.save(co.id, d, "Tally Payroll: part " + nPart(d) + " not needed in the new split"); }
    }
  }
  const todo = plan.filter((v) => !done.has(v.id));
  // (third review) a part sent before whose answer never came (the page closed, the answer lost) goes again only as the
  // very XML sent then: else what is in Tally under that id may not be the part built now
  for (const v of todo) {
    const d = drafts.find((x) => x && x.id === v.id);
    if (!unanswered(d) || d.sent.xml === TP.payrollVoucherXml(v)) continue;
    const ch = d.sent.xml ? partChanges(readVoucherXml(d.sent.xml), plan.filter((x) => !x.kept), v.id) : [];
    return no("Part " + v.part + " was sent to Tally before and FinCom never had Tally’s answer" + (d.sent.xml ? "; the sheet has changed since: " + ch.join("; ") : d.sent.unknown ? ": Tally has a part under FinCom’s id FinCom has no record of" : "") + ". Check part " + v.part + " in Tally (Day Book) first: FinCom sends nothing that could pay someone twice.", { stuck: true, canAccept: false, unconfirmed: v.id });
  }
  // 3. the claim (a part already in Tally is not left the latest draft: the last part to go saved "waiting" first)
  if (done.size && todo.length) await holdNext(co, e, todo[todo.length - 1], A);
  // (next-payroll-easy) each held-back part says who is in it and Tally's words for them (env.heldWhy: {name: words})
  const whyOf = (v) => { const w = {}; v.employees.forEach((x) => { const t = (env.heldWhy || {})[x.name] || Object.entries(env.heldWhy || {}).find(([k]) => fold(k) === fold(x.name))?.[1]; if (t) w[x.name] = String(t).slice(0, 600); }); return w; };
  const heldOf = (v, all) => ({ heldBack: Object.assign({ by: A.me ? A.me() : "", at: new Date().toISOString(), names: all ? waitRest.flatMap((u) => u.employees.map((x) => x.name)) : v.employees.map((x) => x.name) }, env.heldWhy ? { why: whyOf(v) } : {}) });
  const holdRest = waitRest && waitRest.length ? () => holdNext(co, e, waitRest[waitRest.length - 1], A, heldOf(waitRest[waitRest.length - 1], !env.each)) : null;
  try { const c = await rpc("entry_claim", { p_id: e.id }); if (c && c.ok === false) return no(c.why || "This entry is not ready."); }
  catch (x) { return no(errWords(x) || "This entry is not ready."); }
  // (review 4) the entry read again after the claim: made again meanwhile (the running month's update after a save), it
  // is not what was checked: released, nothing posted, said ("Updated to the salary kept now; check and approve.")
  {
    const again = env.again || await import("../screens/daily/again.js");
    const moved = await again.stillAsChecked(e, env.entryOf || ((id) => g.Cloud.api("night_entries?select=id,voucher&id=eq." + encodeURIComponent(id)).then((r) => (r || []).find((x) => x && x.id === id) || null)));
    if (moved) { await rpc("entry_release", { p_id: e.id, p_why: moved.slice(0, 200) }).catch(() => null); return no(moved); }
  }
  // next-payroll-post-again: the release used up BEFORE anything is sent (honoured once, whatever happens next): who, when,
  // and the new parts it sends; each new part's draft says who released it, when, and which copies it replaces
  let relMark = null;
  const fresh = rel ? todo.filter((v) => !v.kept && !rel.ids.includes(v.id)) : [];
  if (rel && fresh.length) {
    const back = async (why) => { await rpc("entry_release", { p_id: e.id, p_why: String(why).slice(0, 200) }).catch(() => null); return no(why, { parkedStop: true, again: true }); };
    // review of cd839fdce (2): the release read again after the claim: another page (a second tab) may have used it, or it
    // was confirmed again, since this page read it; then it is not the release checked here, and nothing is sent
    const all = (await A.Drafts.load(co.id, true)) || [], loadErr = A.Drafts.err && A.Drafts.err[co.id];
    const cur = all.find((x) => x && x.id === rel.anchor.id), pa = (cur && cur.postAgain) || {};
    if (loadErr || !cur) return back("FinCom could not read your “post again” from its cloud once more before sending, so it sent nothing. Check the connection to FinCom’s cloud, then press Post again.");
    if (pa.usedAt || pa.voidAt || !pa.confirmedAt || pa.confirmedAt !== (rel.rel || {}).confirmedAt)
      return back(pa.usedAt ? "Your “post again” was already used, on another page or by another member (" + (pa.usedBy || "a member") + ", " + String(pa.usedAt).slice(0, 16).replace("T", " ") + " UTC" + ((pa.usedFor || []).length ? ", for " + pa.usedFor.join(", ") : "") + "). Nothing more was sent: it is honoured once only."
        : "Your “post again” changed on another page since this page read it. Nothing was sent: open Payroll again and look at what it says now.");
    rel.anchor = cur;
    // review of cd839fdce (1): the copies it replaces read again in FinCom's cloud: one the cloud sent again since the read
    const mv = await againMovedWhy(g, co.id, rel.copies, (rel.rel || {}).readAt), moved = mv.why;
    if (moved && mv.retry) return back(moved + " Nothing was sent; your “post again” stays. Press Post again in a few minutes.");
    if (moved) {
      cur.postAgain = Object.assign({}, cur.postAgain, { voidAt: new Date().toISOString(), voidWhy: moved });
      await A.Drafts.save(co.id, cur, "Tally Payroll: “post again” not used: " + moved);
      return back(moved + " Nothing was sent: FinCom does not send a fresh copy while Tally may have one. Look in Tally’s Day Book and Import Exceptions for " + monLabel(ym) + " first: if a copy is in the books, there is nothing more to post; if Tally holds copies in its Import Exceptions, delete them all there and press ‘Deleted in Tally – post again’ once more.");
    }
    const a = rel.anchor, now0 = new Date().toISOString(), who = A.me ? A.me() : "";
    a.postAgain = Object.assign({}, a.postAgain, { usedAt: now0, usedBy: who, usedFor: fresh.map((v) => v.id) });
    const okSave = await A.Drafts.save(co.id, a, "Tally Payroll: “Deleted in Tally – post again” used: " + fresh.map((v) => v.id).join(", ") + " goes once, in place of " + rel.ids.join(", "));
    if (okSave === false) { await rpc("entry_release", { p_id: e.id, p_why: "post again not recorded" }).catch(() => null); return no("FinCom could not record that your “post again” is being used, so it sent nothing (it is honoured once only). Check the connection to FinCom’s cloud, then press Post again.", { parkedStop: true, again: true }); }
    relMark = { releasedBy: { at: a.postAgain.confirmedAt, by: a.postAgain.confirmedBy || "", why: a.postAgain.confirmedWhy || "", word: { at: a.postAgain.at, by: a.postAgain.by || "", why: a.postAgain.why || "" }, readAt: a.postAgain.readAt, usedAt: now0, usedBy: who, replaces: rel.ids.slice(), from: a.id } };
  }
  const relNote = relMark ? " Sent once after " + (relMark.releasedBy.by || "a member") + " said the set-aside copies (" + rel.ids.join(", ") + ") were deleted from Tally’s Import Exceptions and FinCom’s read of Tally confirmed it does not have them." + (noWords.length ? " FinCom had no words from Tally for part " + Array.from(new Set(noWords)).join(", ") + ", so it could not check the masters Tally needed for " + (noWords.length === 1 ? "it" : "them") + "." : "") + (relNotes.length ? " " + relNotes.join(" ") : "") : "";
  // 4. each voucher alone, in order; a refusal stops the rest; each answer saved straight away (above)
  // (review of 1eca3c7b2) the employees held back are written "waiting for Tally" only once the entry is claimed, and taken
  // away again on every path where no voucher of part 1 went (a refusal, an error, a throw); kept, with their part id, as soon
  // as any part-1 voucher is in Tally or on its way
  const proof = [], sent1 = () => proof.some((r) => r && !done.has(r.id) && (r.ok || r.state === "sent"));
  const dropHeld = async () => { if (!waitRest) return; for (const v of waitRest) { const d = A.Drafts.get(co.id, v.id); if (d && !d.removed && !d.sent && !(((d.results || {})[d.id]) || {}).ok) { d.removed = true; await A.Drafts.save(co.id, d, "Tally Payroll: the split was not posted"); } } };
  try {
    if (holdRest) { for (const v of waitRest.slice(0, -1)) await holdNext(co, e, v, A, env.each || env.heldWhy ? heldOf(v) : { heldBack: { at: new Date().toISOString() } }); await holdRest(); }
    for (const v of plan) {
      if (done.has(v.id)) { const r = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net }, done.get(v.id)); r.words = partWords(r); proof.push(r); continue; }
      const after = todo.filter((x) => x.part > v.part), last = after[after.length - 1], hold = last ? () => holdNext(co, e, last, A) : null;
      const res = await postOne(co, company, e, v, A, g, env.progress, hold || holdRest, pay, relMark && fresh.includes(v) ? relMark : null);
      proof.push(res);
      if (res.state === "failed") break;
      if (hold) await hold(); else if (holdRest) await holdRest();
    }
  } finally {
    if (waitRest && !sent1()) await dropHeld().catch(() => null);
  }
  // 5. the proof, and the decision
  const failed = proof.find((r) => r.state === "failed") || (proof.length < plan.length ? { words: "Not all parts were sent." } : null);
  if (failed) {
    await rpc("entry_release", { p_id: e.id, p_why: String(failed.words || "").slice(0, 200) }).catch(() => null);
    // next-auto-finish (the owner, 16-Dec-2026: "it should go at any cost"): Tally set the part aside in its Import
    // Exceptions (made nothing): sent again in this same press under a fresh part id (its old id released above: retired,
    // its posting withdrawn), with a voucher number where the bridge (2.5.31) can give one. Once: set aside again, the
    // reason and the one fix are said, nothing more is sent. Never for a split press (exclude/rest: the Payroll page's own)
    if (failed.parked && !env.parkedAgain && !env.exclude && !env.rest) {
      const r2 = await approveTallyPayroll0(e, Object.assign({}, env, { parkedAgain: failed }));
      // r2 stopped before sending anything (parkedStop: not sendable again now): its words alone, never "sent it again"
      if (r2.parkedStop) return Object.assign({}, r2, { proof: (r2.proof || []).length ? r2.proof : [failed] });
      const head = failed.words.replace(/\s*$/, "").replace(/\s*Leave the copy Tally set aside[^]*$/, "") + " FinCom sent it again as a new entry, with a voucher number.";
      const again = !r2.ok && (r2.proof || []).find((x) => x && x.parked);
      return r2.ok ? Object.assign({}, r2, { words: head + " " + (r2.words || "") + " " + PARKED_WARN }) : Object.assign({}, r2, again ? { why: parkedAgainWhy(again, failed), parkedAgain: true } : { why: head + " " + (r2.why || "") });
    }
    // part of part 1 went: the employees held back stay "waiting for Tally" under their own part
    return no(failed.words, Object.assign({ proof }, waitRest && sent1() ? { partial: true, waiting: waitRest.flatMap((v) => v.employees.map((x) => x.name)) } : {}));
  }
  if (waitRest) {
    // the month is not done: its entry is ready again, for the employees held back
    const names = waitRest.flatMap((v) => v.employees.map((x) => x.name));
    await rpc("entry_release", { p_id: e.id, p_why: ("Posted all but " + names.length + " employee" + (names.length === 1 ? "" : "s") + ", waiting for Tally: " + names.join(", ")).slice(0, 200) }).catch(() => null);
    return { ok: true, partial: true, waiting: names, proof, queued: proof.some((r) => r.state === "sent"), words: proof.map((r) => r.words).join(" ") + relNote + (relMark ? RELEASED_WARN : warnTail) };
  }
  if (othersHeld.length) {
    // (next-payroll-easy) some of the month's employees still held back for Tally: the month is not done, its entry ready again
    const names = othersHeld.flatMap((h) => h.names);
    await rpc("entry_release", { p_id: e.id, p_why: ("Posted all but " + names.length + " employee" + (names.length === 1 ? "" : "s") + ", waiting for Tally: " + names.join(", ")).slice(0, 200) }).catch(() => null);
    return { ok: true, partial: true, waiting: names, proof, queued: proof.some((r) => r.state === "sent"), words: proof.map((r) => r.words).join(" ") + relNote + (relMark ? RELEASED_WARN : warnTail) };
  }
  await rpc("entry_approved", { p_id: e.id, p_work_ref: plan[0].id });
  return { ok: true, proof, queued: proof.some((r) => r.state === "sent"), words: proof.map((r) => r.words).join(" ") + relNote + (relMark ? RELEASED_WARN : warnTail) };
}

// next-auto-finish: set aside again after the fresh send: one plain line why, and what FinCom does about it by itself (the
// owner, 16-Dec-2026: "there should be minimum to nil that should be done in tally": nothing is asked of the person in
// Tally, and a customer's own Tally settings are never changed). The bridge (2.5.31) numbers a voucher only from a copy of
// the books as Tally has them now: the Payroll page has Tally's books read (Update now, by FinCom) and sends it again once
function parkedAgainWhy(p2, p1) {
  const why = String((p2 && p2.numberWhy) || (p1 && p1.numberWhy) || "").trim();
  return "Tally set part " + ((p2 && p2.part) || (p1 && p1.part) || 1) + " aside again in its Import Exceptions after FinCom sent it once more, so it is not in the books" + (why ? " (no voucher number could be given: " + why + ")" : "") +
    ". FinCom does not send it a third time. Tally holds 2 set-aside copies of it there. " + PARKED_WARN;
}
// ---------------------------------------------------------------- every employee accounted for (the owner, 30-Nov-2026)
// After a Post press, one plain sentence: how many of the month's employees were posted, are on their way, were already
// in Tally, and how many are left and exactly why (the part that stopped, or what stopped them all)
const many = (k, w) => k + " " + w + (k === 1 ? "" : "s");
export function accountWords(total, res) {
  const proof = (res && res.proof) || [], cnt = (f) => proof.filter(f).reduce((s, r) => s + (Number(r.employees) || 0), 0);
  const posted = cnt((r) => r.ok && !r.existed && !r.unconfirmed && !r.kept), already = cnt((r) => r.ok && (r.existed || r.kept)), unc = cnt((r) => r.ok && r.unconfirmed && !r.existed);
  const onWay = cnt((r) => !r.ok && r.state === "sent"), left = Math.max(0, (Number(total) || 0) - posted - already - unc - onWay);
  const failed = proof.find((r) => r.state === "failed");
  const why = String((failed && failed.words) || (res && !res.ok && res.why) || "not in the parts sent").replace(/^Not posted:\s*/, "").trim();
  const got = [posted && posted + " posted to Tally", onWay && onWay + " on their way (queued for the Tally computer)", unc && unc + " sent before (Tally has not confirmed " + (unc === 1 ? "it" : "them") + " yet)", already && already + " already in Tally"].filter(Boolean);
  return many(Number(total) || 0, "employee") + ": " + (got.length ? got.join(", ") + "; " : "") + (!left ? "none left." : (got.length ? left + " not posted yet: " : "none posted yet: ") + why);
}
// a month in Tally, then the salary kept changed: who on the sheet now is not in the parts in Tally, and whose net differs
// ("" when nothing). past: the parts with employeesIn (read from the XML each part was sent as); now: the parts built now
export function notInTallyWords(past, now, label) {
  const inT = new Map();
  (past || []).filter((r) => r && r.ok).forEach((r) => (r.employeesIn || []).forEach((e) => inT.set(fold(e.name), e)));
  if (!inT.size) return "";
  const emps = (now || []).flatMap((v) => v.employees || []);
  const missing = emps.filter((e) => !inT.has(fold(e.name))).map((e) => e.name);
  const changed = emps.filter((e) => inT.has(fold(e.name)) && P(e.amount) !== P(inT.get(fold(e.name)).amount)).map((e) => e.name + "’s net is " + inr(Math.abs(inT.get(fold(e.name)).amount)) + " in Tally, " + inr(Math.abs(e.amount)) + " on the sheet now");
  if (!missing.length && !changed.length) return "";
  const cut = (xs) => xs.slice(0, 5).join(", ") + (xs.length > 5 ? " and " + (xs.length - 5) + " more" : "");
  return [missing.length ? "Not in Tally for " + label + ": " + cut(missing) + " (on the sheet now, not in the payroll voucher posted)" : "",
    changed.length ? "Different in Tally for " + label + ": " + cut(changed) : ""].filter(Boolean).join(". ") + ".";
}
// (review) the other way: who is in the parts in Tally but no longer on the sheet ("" when nobody). FinCom changes nothing
// in Tally for it
export function goneWords(past, now, label) {
  const onSheet = new Set((now || []).flatMap((v) => (v.employees || []).map((e) => fold(e.name)))), seen = new Set(), gone = [];
  (past || []).filter((r) => r && r.ok).forEach((r) => (r.employeesIn || []).forEach((e) => { const k = fold(e.name); if (!onSheet.has(k) && !seen.has(k)) { seen.add(k); gone.push(e.name); } }));
  if (!gone.length || !onSheet.size) return "";
  return "In Tally for " + label + " but no longer on the sheet: " + gone.slice(0, 5).join(", ") + (gone.length > 5 ? " and " + (gone.length - 5) + " more" : "") + ". Nothing was changed in Tally.";
}
// a payroll journal in Tally (FinCom's id in its narration), then the salary kept changed: the difference said ("" when
// the same gross). v: the voucher as the books hold it ({ent: [{l, a}]}, debits below nought); gross: the salary kept now
export function journalAfterWords(v, gross, nEmp, label) {
  const dr = ((v && v.ent) || []).filter((e) => Number(e.a) < 0).reduce((s, e) => s - P(e.a), 0), d = P(gross) - dr;
  if (!v || !d) return "";
  return "The payroll journal in Tally for " + label + " has gross " + inr(dr / 100) + "; the salary kept now is " + inr(P(gross) / 100) + " (" + many(nEmp, "employee") + "): " +
    (d > 0 ? inr(d / 100) + " of it is not in Tally." : "Tally has " + inr(-d / 100) + " more than the salary kept now.");
}

// the night's payroll entry for the month (Daily Check, migration 206/208's night_entries; RLS: the firm's own), or null
export async function loadEntry(cid, ym, g = G) {
  try {
    if (!(g.Cloud && typeof g.Cloud.on === "function" && g.Cloud.on())) return null;
    const r = await g.Cloud.api("night_entries?select=id,client_id,finding_id,source,dedupe,work_ref,voucher,reason,why,evidence,checks,state,updated_at&client_id=eq." + encodeURIComponent(cid) +
      "&source=eq.payroll&dedupe=eq." + encodeURIComponent(dedupeOf(ym)) + "&state=in.(ready,approving,approved)&order=updated_at.desc&limit=1");
    return (r || [])[0] || null;
  } catch (e) { return null; }
}
// what the month's drafts say Tally answered (the proof of an earlier Approve), part by part
export async function proofOf(cid, ym, A, pay) {
  try {
    const ds = ((await A.Drafts.load(cid)) || []).filter((d) => d && !d.removed && d.dedupe === dedupeOf(ym) && /^dc-tp-/.test(String(d.id || "")));
    return ds.sort((a, b) => String(a.id).localeCompare(String(b.id), "en", { numeric: true })).map((d, i) => { const x = sentXmlOf(d), rv = x ? readVoucherXml(x) : null, emp = rv ? rv.employees : [];
      const r = Object.assign({ id: d.id, part: Number(d.part) || i + 1, parts: Number(d.parts) || ds.length, employees: emp.length || (((d.vouchers || [])[0]) || {}).employees || 0, gross: Number((((d.vouchers || [])[0]) || {}).gross) || 0, net: Math.abs(Number((((d.vouchers || [])[0]) || {}).net) || (rv ? Number(rv.net) : 0) || 0), employeesIn: emp, heldBack: !!d.heldBack, retired: !!d.retiredBy, heldWhy: (d.heldBack && d.heldBack.why) || {} }, (d.results || {})[d.id] || {}); r.words = partWords(r, { pay: pay || payData(), employees: emp }); return r; });
  } catch (e) { return []; }
}

// ---------------------------------------------------------------- employees Tally's payroll lacks, created (next-fix-payroll-flow)
// The owner's OK of 09-Dec-2026: FinCom may create a missing payroll employee in Tally (that one master kind only). Each
// goes as one Import Masters request (a COSTCENTRE: name, parent, category, FORPAYROLL; tallyPayroll employeeMasterXml)
// through the same posting route as every master (Bridge.post: the poster's own bridge, the cloud's queue, one request in
// flight there), only by a bridge that says it takes them (EMP_CAP in its caps: bridge 2.5.18 refuses any object but a
// VOUCHER, LEDGER or GROUP, post.go cannotSend). Then Tally's employees are read again.
export const EMP_CAP = "payrollEmployees";
export const EMP_NO_BRIDGE = "FinCom Bridge cannot create employees in Tally yet (a bridge update brings it). Meanwhile create them in Tally: Gateway of Tally › Create › Payroll Masters: Employee.";
// the employee group and cost category the sheet's other employees have in Tally (the most common), else none and Primary
export function employeeHome(rows, pay) {
  const by = new Map(((pay && pay.employees) || []).filter((e) => e && e.name && !e.group && !e.gone).map((e) => [nkey(e.name), e])), cnt = new Map();
  (rows || []).forEach((r) => { const e = by.get(nkey(r && r.name)); if (!e) return; const k = JSON.stringify([String(e.parent || ""), String(e.category || "")]); cnt.set(k, (cnt.get(k) || 0) + 1); });
  const top = Array.from(cnt.entries()).sort((a, b) => b[1] - a[1])[0];
  const [parent, category] = top ? JSON.parse(top[0]) : ["", ""];
  return { parent, category: category || TP.CATEGORY };
}
export const canCreateEmployees = (co, g = G) => { const b = bridgeState(co, g); return b.state === "ok" && (b.caps || []).includes(EMP_CAP); };
// (review 4) one thing at a time on Payroll: an Approve and a Create never run together ("" | "approve" | "create")
export const flight = { what: "" };
export const FLIGHT_WORDS = { approve: "Posting to Tally now: wait for it to finish.", create: "Creating employees in Tally now: wait for it to finish." };
// the employees sent to be created whose request is still waiting for the posting computer (never sent again meanwhile)
const heldEmp = new Map();
export const heldEmployees = (cid) => Array.from(heldEmp.entries()).filter(([k]) => k.startsWith(cid + ":")).map(([, v]) => v.name);
// (review 6) Tally's employees read again (the books' payroll read from FinCom's cloud): the books' copy replaced only by
// a read that has employees. -> {ok, employees: [names]} | {ok: false}
export async function rereadEmployees(g = G) {
  try {
    const b = g.S && g.S.books, P = g.Payroll;
    if (!(b && P && typeof P.into === "function" && b.payroll && b.payroll.book)) return { ok: false };
    const x = {}; await P.into(x, b.payroll.book);
    if (!(x.payroll && (x.payroll.employees || []).length)) return { ok: false };
    b.payroll = x.payroll;
    return { ok: true, employees: x.payroll.employees.filter((e) => e && !e.group && !e.gone).map((e) => e.name) };
  } catch (e) { return { ok: false }; }
}
// -> {ok, created: [names], there: [names already payroll employees], refused: [{name, why}], waiting: [names], words}
export async function createEmployees(co, names, env = {}) {
  const g = env.g || G, A = env.A || await import("./asstEntries.js");
  // (review 5) one a name, by the same key the check uses (case, spaces, punctuation folded)
  const seenK = new Set(), list = [];
  (names || []).forEach((n0) => { const n = String(n0 || "").trim(), k = nkey(n); if (n && k && !seenK.has(k)) { seenK.add(k); list.push(n); } });
  const no = (words) => ({ ok: false, created: [], refused: [], waiting: [], words });
  if (!list.length) return no("No employee to create.");
  if (flight.what) return no(FLIGHT_WORDS[flight.what]);
  const gate = A.postGate(co);
  if (!gate.ok) return no(gate.why);
  if (!canCreateEmployees(co, g)) return no(EMP_NO_BRIDGE);
  const home = env.home || employeeHome(env.rows, env.pay || payData(g)), masters = [], refused = [], waiting = [], created = [], there = [];
  const idOf = (n) => "dc-te-" + (tpClient(co.id) || "none") + "-" + nkey(n).slice(0, 60);
  list.forEach((n) => {
    if (heldEmp.has(co.id + ":" + idOf(n))) { waiting.push(n); return; }      // (review 4) sent already, waiting: not again
    const x = TP.employeeMasterXml(n, home); if (x.why) refused.push({ name: n, why: x.why }); else masters.push({ id: idOf(n), name: n, xml: x.xml });
  });
  const exists = [];
  if (masters.length) {
    flight.what = "create";
    let out = null;
    try { out = await g.Bridge.post({ company: A.postCompany(co), client: co.id, masters: masters.map((m) => ({ id: m.id, xml: m.xml })), vouchers: [] }); }
    catch (e) { out = { results: masters.map((m) => ({ id: m.id, ok: false, message: errWords(e) || "The request did not go through." })) }; }
    finally { flight.what = ""; }
    masters.forEach((m) => {
      const x = [].concat((out && out.results) || []).find((r) => r && r.id === m.id);
      const said = String((x && (x.message || x.reason || x.word)) || "");
      if (x && x.held) { heldEmp.set(co.id + ":" + m.id, { name: m.name, at: Date.now() }); waiting.push(m.name); }
      else if (x && x.ok && !x.existed && !x.already && !/already exists/i.test(said)) created.push(m.name);
      else if (x && (x.ok || /already exists/i.test(said))) exists.push(m.name);       // (review 5) decided by the read below
      else refused.push({ name: m.name, why: !x ? "Tally did not answer for this employee." : (refusalWords(said, x) || said || "Tally did not create it.").replace(/^Tally refused it[:.]\s*/, "") });
    });
  }
  // Tally's employees read again, so the check above the button is Tally's own list
  const rr = created.length || exists.length || heldEmp.size ? await rereadEmployees(g) : { ok: false };
  if (rr.ok) { const have = new Set(rr.employees.map(nkey)); Array.from(heldEmp.entries()).forEach(([k, v]) => { if (have.has(nkey(v.name))) heldEmp.delete(k); });
    exists.forEach((n) => (have.has(nkey(n)) ? there : refused).push(have.has(nkey(n)) ? n : { name: n, why: "Tally already has “" + n + "”, but not as a payroll employee (a cost centre of another kind). Rename one of them in Tally, or make it an employee there" })); }
  else exists.forEach((n) => refused.push({ name: n, why: "Tally says “" + n + "” already exists; FinCom could not read Tally’s employees again to tell whether it is a payroll employee. Read Tally’s employees again" }));
  const words = [created.length ? "Created " + created.length + " employee" + (created.length === 1 ? "" : "s") + " in Tally (" + created.join(", ") + ")." : "",
    there.length ? "Already in Tally’s payroll: " + there.join(", ") + "." : "",
    waiting.length ? "Sent to Tally, waiting for the posting computer: " + waiting.join(", ") + " (not sent again)." : "",
    refused.length ? "Not created: " + refused.map((r) => r.name + " (" + String(r.why).replace(/[.!\s]+$/, "") + ")").join("; ") + "." : ""].filter(Boolean).join(" ");
  return { ok: !refused.length && !waiting.length, created, there, refused, waiting, words };
}
