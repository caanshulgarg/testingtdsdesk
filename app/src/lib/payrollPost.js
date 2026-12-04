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

export const NEED = "2.5.18";
export const OLD_BRIDGE = "Install FinCom Bridge " + NEED + " to post Tally Payroll";
export const CHANGED = "Changed since last night. Run again.";
/* global S, CO, Bridge, TCloud, Cloud, Payroll, tallyVia */
// the app's globals (legacy.js declares them with const: names in the page's global scope, not properties of window),
// read when used; the tests hand in their own (env.g)
const G = {
  get S() { return typeof S === "object" ? S : undefined; }, get CO() { return typeof CO === "function" ? CO : undefined; },
  get Bridge() { return typeof Bridge === "object" ? Bridge : undefined; }, get TCloud() { return typeof TCloud === "object" ? TCloud : undefined; },
  get Cloud() { return typeof Cloud === "object" ? Cloud : undefined; }, get Payroll() { return typeof Payroll === "object" ? Payroll : undefined; },
  get tallyVia() { return typeof tallyVia === "function" ? tallyVia : undefined; }, fetch: (...a) => fetch(...a),
};
const P = (x) => Math.round((Number(x) || 0) * 100);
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
export function postingBridge(co, g = G) {
  try {
    const T = g.TCloud, viaCloud = !!(co && T && typeof T.has === "function" && (typeof T.on !== "function" || T.on()) && T.has(co.id));
    if (viaCloud && typeof T.postThrough === "function") {
      const t = T.postThrough(co);
      return t ? { version: String(t.version || ""), where: [t.computer, t.user].filter(Boolean).join(" · "), id: t.id ? "bridge:" + String(t.id) : "", cloud: true } : { version: "", where: "", id: "", cloud: true };
    }
    // (sixth review) one key for the computer on both paths: the bridge's own id (go-<install id>, as the cloud hears it)
    const st = (g.Bridge && g.Bridge.st) || {}, c = g.Bridge && typeof g.Bridge.cfg === "function" ? g.Bridge.cfg() || {} : {}, bid = String(st.bridgeId || c.bridgeId || "");
    return { version: String(st.version || ""), where: "this computer", id: bid ? "bridge:" + bid : "" };
  } catch (e) { return { version: "", where: "" }; }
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
// o: {co, ym, rows, date, pay (Payroll.data()), ledgers (the client's Tally ledger names), books (S.books), payable (the
// night entry's party, when it names one), skip (employees already in Tally in parts accepted as they are), partNo,
// parts (the numbering of the rest)} -> {vouchers, missing (sheet heads with no pay head picked), problems (plain words:
// what Tally lacks, what the bridge could not take), payable}
export function prepare(o) {
  const co = o.co || {}, pay = o.pay || {}, heads = pay.heads || {};
  const emps = (pay.employees || []).filter((e) => e && e.name && !e.group && !e.gone);
  const { plan, missing } = TP.payHeadPlan(o.rows || [], heads, co.payHeadPlan || {});
  // the ledger picked on Payroll; else the one the night's entry names; else one named like salary payable
  const L = o.ledgers || [], payable = co.payrollPayable && L.includes(co.payrollPayable) ? co.payrollPayable : o.payable && L.includes(o.payable) ? o.payable : payableOf(co, L);
  const read = emps.length > 0 || Object.keys(heads).length > 0;
  const no = o.partNo || ((i) => i + 1);
  // (212's approval) a client whose FinCom id has no letter or digit has no mark of its own: never the shared one; said
  // first, and nothing is posted
  const noMark = !tpClient(co.id);
  const out = TP.payrollVouchers({ id: "dc-tp-" + o.ym, idOf: (i) => (noMark ? "dc-tp-" + o.ym + "-none-p" + (o.idNo || no)(i) : voucherIdOf(o.ym, (o.idNo || no)(i) - 1, co.id)), date: o.date || lastDay(o.ym), label: monLabel(o.ym), type: co.payrollVchType || "Payroll",
    payable, rows: o.rows || [], plan, employees: emps, skip: o.skip, partNo: o.partNo, parts: o.parts });
  let problems = out.problems.filter((p) => !/^Pick the pay head for /.test(p));
  if (!read) problems = ["FinCom has not read this company’s payroll from Tally yet (its employees and pay heads). Open the company in Tally and read the books again"];
  if (!payable && (o.ledgers || []).length) problems = problems.filter((p) => p !== "Pick the salary payable ledger").concat(["Tally has no salary payable ledger FinCom can tell (a ledger named like “Salary Payable”). Create it in Tally, or pick it on Payroll"]);
  const there = payrollInTally(o.ym, pay, o.books);
  if (there.unknown.length) problems = ["FinCom’s copy of the books does not have the payroll entr" + (there.unknown.length === 1 ? "y" : "ies") + " of " + monLabel(o.ym) + " Tally has (" + named(there.unknown) + ") yet. Read the books again, so FinCom can tell whether it posted " + (there.unknown.length === 1 ? "it" : "them")].concat(problems);
  if (there.length) problems = ["Tally already has a payroll entry for " + monLabel(o.ym) + " that FinCom did not post (" + named(there) + "). Check it in Tally: FinCom does not post the month twice"].concat(problems);
  if (noMark) problems = ["This client’s FinCom id has no letter or digit, so FinCom cannot mark its payroll in Tally. Ask FinCom support"].concat(problems);
  return { vouchers: missing.length || problems.length ? [] : out.vouchers, missing, problems, payable, plan };
}

// ---------------------------------------------------------------- Tally's answer, in plain words
const MASTER = [[/employee/i, "employee", "Create it in Tally (Payroll › Employee)"], [/pay\s*head/i, "pay head", "Create it in Tally (Payroll › Pay Head)"],
  [/voucher\s*type/i, "voucher type", "Create a Payroll voucher type in Tally, or pick the one this company uses"], [/cost\s*category/i, "cost category", "Create it in Tally"],
  [/ledger/i, "ledger", "Create it in Tally"]];
export function plainPayrollWhy(msg, plainWhy) {
  const m = String(msg || "");
  if (/not one payroll voucher|FinComPayrollImport/i.test(m)) return "FinCom Bridge refused it: the voucher was not exactly the payroll shape it takes. Nothing was sent to Tally.";
  if (/does not exist|not found|could not find|no such|missing/i.test(m)) {
    for (const [re, what, fix] of MASTER) if (re.test(m)) {
      const n = (m.match(/['"“‘]([^'"”’]{1,200})['"”’]/) || [])[1];
      return "Tally has no " + what + (n ? " “" + n + "”" : " named in the voucher") + ". " + fix + ", then Approve again.";
    }
  }
  return typeof plainWhy === "function" ? plainWhy(m) : m.replace(/^Failed:\s*/i, "") || "Not posted.";
}
export function partWords(r) {
  const w = partWords0(r);
  // (ninth review) a part numbered after a retired one: its FinCom id in Tally's Day Book is not "part i"
  return r.id && r.part && partNoOf(r.id) !== Number(r.part) ? w.replace(/\s*$/, "") + " (in Tally’s Day Book: TDSDesk:" + r.id + ")" : w;
}
function partWords0(r) {
  const of = r.parts > 1 ? "Part " + r.part + " of " + r.parts + ": " : "";
  if (r.ok && r.existed) return of + "already in Tally (not sent again).";
  if (r.ok && r.unconfirmed) return of + "sent before as exactly this from that computer (not sent again); Tally has not confirmed it yet. FinCom checks it in Tally’s copy of the books once they are read again.";
  if (r.ok) { const n = Number(r.created) || 0; return of + (n ? "Tally created " + n + " payroll voucher" + (n === 1 ? "" : "s") : String(r.msg || "In Tally")) + (r.tallyId ? " (voucher id " + r.tallyId + ")" : "") + "."; }
  if (r.state === "sent" && r.onWay) return of + "on its way to Tally (sent before; not sent again). " + String(r.msg || "");
  if (r.state === "sent") return of + "queued for the Tally computer. " + String(r.msg || "It posts by itself.");
  return of ? of + "not posted. " + String(r.msg || "") : String(r.msg || "Not posted.");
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
  if (x.held) return { ok: false, state: "sent", msg: String(x.message || "").slice(0, 300), job: x.job || (out && out.job && out.job.id) || "" };
  if (x.alreadySent === true || (x.notAnswered === true && x.jobId)) {
    const job = String((x.notAnswered ? x.jobId : x.sentJob) || x.jobId || (out && out.job && out.job.id) || ""), msg = String(x.message || "").replace(/^Failed:\s*/i, "").slice(0, 300);
    return job ? { ok: false, state: "sent", onWay: true, msg, job } : { ok: true, state: "posted", unconfirmed: true, tallyId: "", created: null, msg };
  }
  return { ok: false, state: "failed", msg: why(x.message || x.word).slice(0, 400), said: String(x.message || "").slice(0, 300) };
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
async function postOne(co, company, e, v, A, g, progress, before) {
  const at = () => new Date().toISOString(), xml = TP.payrollVoucherXml(v), via = postingBridge(co, g);
  // the earlier send FinCom has on record: unanswered, or settled as not in Tally's copy (a copy behind Tally: the bridge's
  // own check by FinCom's id then says it is there, and it is this very XML only when the record says so)
  const was = A.Drafts.get(co.id, v.id), prevSent = unanswered(was) || (was && was.sent && was.sent.answered === "gone" && was.sent.xml) ? Object.assign({}, was.sent) : null;
  const stop = (msg, extra) => { const res = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net, ok: false, state: "failed", msg }, extra || {}); res.words = partWords(res); return res; };
  // (fifth to seventh reviews) a part sent before goes again only through the computer that sent it (its own record of
  // what it sent is the bridge's only guard), unanswered or settled "not in Tally" alike, and a computer FinCom cannot
  // name (no id on record, or none now) waits; another computer only once its day was read from Tally after the send and
  // the id was not there (dayGone)
  if (prevSent && !(prevSent.answered === "gone" && prevSent.dayGone) && (!prevSent.via || !via.id || prevSent.via !== via.id))
    return stop("Part " + v.part + " was sent through " + (prevSent.where || "another computer") + " and its answer never came; it goes again only through that computer. Open FinCom Bridge there, or wait for Tally’s copy of the books to show it.");
  // (sixth to eighth reviews) a part proven not in Tally is never sent under its id again: Approve retires it and posts
  // its people under fresh part numbers (above), so nothing here needs releasing
  const d = draftOf(co, e, v, A, at);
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
  let r = resultOf(x, out, A, (m) => plainPayrollWhy(m, (s) => A.plainWhy(s, co.id)));
  // (fifth review) the posting computer's own record (alreadySent) counts only for a byte-identical resend: else that
  // computer sent other contents under this id, and nothing more is sent
  if (!r.ok && r.state === "sent" && r.onWay !== undefined && x && x.alreadySent === true && !(prevSent && prevSent.xml === xml)) r = { ok: false, state: "failed", msg: "", existed: false, otherSend: true };
  else if (r.ok && r.unconfirmed && !(prevSent && prevSent.xml === xml)) r = { ok: false, state: "failed", msg: "", otherSend: true };
  if (r.otherSend) {
    r = { ok: false, state: "failed", msg: (via.where ? via.where : "The posting computer") + " sent part " + v.part + " before with other contents than the part built now (its own record says so). Check that part in Tally (Day Book) before anything more is posted: FinCom sends nothing that could pay someone twice.", said: String((x && x.message) || "").slice(0, 300) };
    d.sent = { xml: prevSent ? prevSent.xml : null, at: prevSent ? prevSent.at : at(), via: via.id, where: via.where, unknown: true };
  } else if (r.ok && r.existed && !(prevSent && prevSent.xml === xml)) {
    r = { ok: false, state: "failed", msg: "Tally already has part " + v.part + " under FinCom’s id from an earlier send FinCom has no record of. Check that part in Tally (Day Book) before anything more is posted: FinCom sends nothing that could pay someone twice.", said: String((x && (x.message || x.word)) || "").slice(0, 300) };
    d.sent = { xml: prevSent ? prevSent.xml : null, at: prevSent ? prevSent.at || at() : at(), via: via.id, where: via.where, unknown: true };
  } else d.sent.answered = r.ok ? "ok" : r.state === "failed" && r.said && x && x.message ? "refused" : "";
  if (r.job && !d.job) d.job = r.job;
  r.at = at();
  d.results[v.id] = r; d.state = r.ok ? "posted" : r.state === "sent" ? "posting" : "failed";
  const res = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net }, r);
  res.words = partWords(res);
  await A.Drafts.save(co.id, d, "Tally Payroll: " + res.words);
  return res;
}
const NOT_READY = "FinCom’s cloud is not ready for this yet: the earlier posting of this part cannot be withdrawn there, so FinCom does not post it again. Try again after FinCom’s next update.";
// (ninth review) a retired part's earlier posting withdrawn in the cloud's queue (tally_post_withdraw, migration 212):
// never retried, requeued, handed out or queued again -> {job} | {busy} | {wait} | {error} | {} (no posting in the cloud)
async function withdrawOld(g, cid, d, company) {
  if (!(g.TCloud && typeof g.TCloud.rpc === "function" && g.Cloud && typeof g.Cloud.api === "function")) return {};
  const J = await partJob(g, cid, d.id, company, (((d.results || {})[d.id]) || {}).job || d.job);
  if (!J) return {};
  // (tenth review) a posting a bridge took and never answered for this part (failed only by the queue's requeue): that
  // computer may still send it when it comes back; never retired meanwhile
  if (J.takenBy && !J.answered) return { wait: "Part " + (d.part || partNoOf(d.id)) + ": the Tally computer that took it has not reported; open FinCom Bridge there first, then Approve again." };
  let k = null;
  try { k = await g.TCloud.rpc("tally_post_withdraw", { p_job: J.id, p_id: d.id, p_why: "retired by Daily Check: not in Tally's copy of " + ((d.sent || {}).dayGone || "its day") + " read after the send" }); }
  catch (err) { const m = errWords(err); if (/PGRST202|tally_post_withdraw|does not exist|schema cache/i.test(m)) return { wait: NOT_READY }; return { error: m.slice(0, 160) }; }
  // (tenth review) a cloud without migration 212 (or its second step): wait, never retire with no guard in the queue
  if (k && k.ok === false && /cannot withdraw an entry yet/.test(String(k.error || ""))) return { wait: NOT_READY };
  if (k && k.busy) return { busy: true };
  if (!k || k.ok === false) return { error: String((k && k.error) || "no answer").slice(0, 160) };
  return { job: J.id };
}
// (seventh review) the cloud's posting that sent a part: its job id on record (the bridge's sentJob, else the draft's),
// else the newest posting of this client's company holding its FinCom id (tally_post_ids) whose result is not the
// bridge's "already sent". -> {id, status} | null
export async function partJob(g, cid, id, company, known) {
  try {
    let ids = known ? [String(known)] : [];
    if (!ids.length) ids = Array.from(new Set(((await g.Cloud.api("tally_post_ids?select=job_id,created_at&client_id=eq." + encodeURIComponent(cid) + "&fincom_id=eq." + encodeURIComponent(id) + "&order=created_at.desc&limit=20")) || []).map((r) => String(r.job_id))));
    if (!ids.length) return null;
    const js = ((await g.Cloud.api("tally_post_jobs?select=id,status,company,results,created_at,taken_by&id=in.(" + ids.map(encodeURIComponent).join(",") + ")")) || []).filter((j) => j && (known || !company || j.company === company));
    const said = (j) => [].concat(j.results || []).find((x) => x && x.id === id) || {};
    js.sort((a, b) => String(b.created_at || "").localeCompare(String(a.created_at || "")));
    const j = js.find((x) => !said(x).alreadySent) || js[0];
    return j ? { id: String(j.id), status: String(j.status || ""), takenBy: String(j.taken_by || ""), answered: !![].concat(j.results || []).find((x) => x && x.id === id && !x.byOwner && !x.withdrawn) } : null;
  } catch (x) { return null; }
}
async function holdNext(co, e, v, A) {
  const was = A.Drafts.get(co.id, v.id);
  if (was && ((((was.results || {})[v.id]) || {}).ok || unanswered(was))) return;      // in Tally, or its send not answered: as it is
  const at = () => new Date().toISOString(), d = draftOf(co, e, v, A, at);
  d.state = "waiting"; d.results = Object.assign({}, d.results, { [v.id]: { ok: false, state: "waiting", msg: "", at: at() } });
  await A.Drafts.save(co.id, d, "Tally Payroll: part " + v.part + " of " + v.parts + " to post next");
}

// ---------------------------------------------------------------- a part in Tally that is not the part built now
const xun = (s) => String(s).replace(/&(amp|lt|gt|quot|apos);/g, (m, k) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[k]);
const fold = (s) => String(s || "").toUpperCase().split(/\s+/).filter(Boolean).join(" ");
// a saved voucher's XML (the builder's own shape) read back: its type, payable, category, net and employees
export function readVoucherXml(x) {
  const s = String(x || ""), one = (re) => xun((s.match(re) || [])[1] || ""), employees = [];
  const re = /<EMPLOYEEENTRIES\.LIST>\n<EMPLOYEENAME>([^<]*)<\/EMPLOYEENAME>\n<AMOUNT>([^<]*)<\/AMOUNT>\n([\s\S]*?)<\/EMPLOYEEENTRIES\.LIST>/g;
  let m;
  while ((m = re.exec(s))) {
    const heads = []; const hr = /<PAYHEADNAME>([^<]*)<\/PAYHEADNAME>\n<ISDEEMEDPOSITIVE>(?:Yes|No)<\/ISDEEMEDPOSITIVE>\n<AMOUNT>([^<]*)<\/AMOUNT>/g; let h;
    while ((h = hr.exec(m[3]))) heads.push({ head: xun(h[1]), amount: Number(h[2]) });
    employees.push({ name: xun(m[1]), amount: Number(m[2]), heads });
  }
  return { type: one(/VCHTYPE="([^"]*)"/), payable: one(/<LEDGERNAME>([^<]*)<\/LEDGERNAME>/), category: one(/<CATEGORY>([^<]*)<\/CATEGORY>/), net: Number(one(/<ALLLEDGERENTRIES\.LIST>[\s\S]*?<AMOUNT>([^<]*)<\/AMOUNT>/)) || 0, employees };
}
const fpOf = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; } return h.toString(36) + ":" + s.length; };
// (review 6 low 10e) paise shown as two figures (₹19,999.50, never ₹19,999.5)
const rsx = (p) => "₹" + (Math.abs(p) / 100).toLocaleString("en-IN", { minimumFractionDigits: Math.round(Math.abs(p)) % 100 ? 2 : 0, maximumFractionDigits: 2 });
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
export async function readMonth(cid, ym, days, g = G) {
  try {
    const ds = Array.from(new Set(days)).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)), byBook = new Map();
    Array.from(new Set(ds.concat([lastDay(ym)]))).forEach((d) => { const b = bookFor(g, cid, d); if (b) byBook.set(b, (byBook.get(b) || []).concat(ds.includes(d) ? [d] : [])); });
    if (!byBook.size || !g.Cloud || typeof g.Cloud.api !== "function") return null;
    const books = Array.from(byBook.keys()), B = "&book_id=in.(" + books.map(encodeURIComponent).join(",") + ")", re = tagRe(ym, cid);
    const [vs, ...dr] = await Promise.all([g.Cloud.api("tally_vouchers?select=guid,alter_id,vno,narration,cancelled,optional,deleted_at,book_id" + B + "&narration=like." + encodeURIComponent("*TDSDesk:dc-tp-" + ym + "-*"))]
      .concat(books.filter((b) => byBook.get(b).length).map((b) => g.Cloud.api("tally_days?select=day,at&book_id=eq." + encodeURIComponent(b) + "&day=in.(" + byBook.get(b).join(",") + ")"))));
    const parts = {}, live = [], dayAt = {};
    dr.forEach((rows) => (rows || []).forEach((r) => { if (r && r.day) dayAt[String(r.day).slice(0, 10)] = String(r.at || ""); }));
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
// o.gone (review 6 #4, the Payroll page only): a part the books hold cancelled or optional is said ({found: false, deleted:
// true}), as readMonth says it, so it never counts as in Tally
export function localMonth(ym, pay, b, cid, o) {
  const re = tagRe(ym, cid), parts = {}, allocs = (pay && pay.allocs) || [];
  ((b && b.vouchers) || []).forEach((v) => { const m = v && String(v.narr || "").match(re); if (!m) return;
    if (v.cancel || v.opt) { if (o && o.gone && !parts[m[1]]) parts[m[1]] = { found: false, deleted: true, narr: String(v.narr || "") }; return; }
    parts[m[1]] = { found: true, no: String(v.no || ""), narr: String(v.narr || ""), employees: heads3(allocs.filter((a) => a && String(a.guid) === String(v.id)).map((a) => ({ centre: a.employee, ledger: a.head, amount: a.amt }))) }; });
  return { dayAt: {}, parts };
}
export const figs = (emps) => (emps || []).map((e) => fold(e.name) + ":" + (e.heads || []).map((h) => fold(h.head) + "=" + P(h.amount)).sort().join(",")).sort().join("|");
const live3 = async (g, job) => { if (!job) return false; try { const j = ((await g.Cloud.api("tally_post_jobs?select=id,status&id=eq." + encodeURIComponent(job))) || [])[0]; return !!j && ["waiting", "taken", "running"].includes(j.status); } catch (x) { return true; } };
const partNoOf = tpPartNo;
// "sent before" from the posting computer's own record, with no Tally id: not known to be in Tally
export const unconfirmedR = (r) => !!(r && r.ok && r.unconfirmed && !String(r.tallyId || "").trim());
// the drafts the owner said are not in Tally (a sent_check answered "Not in Tally: offer it again"), as the night reads them
export const retriedOf = (prior) => new Set((prior || []).filter((p) => p && p.kind === "sent_check" && p.state === "resolved" && !p.undone && ((p.evidence || [])[0] || {}).t === "retry").map((p) => String(p.key)));
const dayOf = (d, built, ym) => String((((d && d.vouchers) || [])[0] || {}).date || (built && built.date) || lastDay(ym)).slice(0, 10);
// drafts: the month's drafts (changed in place, saved; a part in Tally with no draft gets one); built: {id: the part
// built now}; o: {forJournal, now, readMonth, pay, books, prior}
export async function settleParts(co, e, drafts, built, A, g = G, o = {}) {
  const ym = String((e.voucher || {}).period || String(e.dedupe || "").replace(/^payroll:/, "")), now = o.now == null ? Date.now() : o.now, at = () => new Date(now).toISOString(), waits = [];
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
    const r = (d.results || {})[d.id] || {}, unc = unconfirmedR(r), open = unanswered(d) || unc, wasOk = !!r.ok && !unc, t = parts[d.id];
    if ((t && t.found) || d.retiredBy) continue;
    if (!open && !(wasOk && o.forJournal) && !(wasOk && t && t.deleted)) continue;
    // (seventh review) a send whose answer was lost carries no posting id: the cloud's posting holding its FinCom id
    const job = r.job || d.job || (open ? ((await partJob(g, co.id, d.id, o.company)) || {}).id : "");
    if (open && await live3(g, job)) { waits.push("On its way to Tally (part " + (d.part || 1) + "): wait for it to finish."); continue; }
    if (!copy) { if (open || o.forJournal) waits.push("FinCom could not read Tally’s copy of the books to settle part " + (d.part || "") + ". Read the books again, then try again."); continue; }
    const sentAt = [(d.sent && d.sent.at) || "", r.at || ""].sort().pop(), day = dayOf(d, built[d.id], ym);
    if (!freshAfter(copy.dayAt[day], sentAt)) { if (open || o.forJournal) waits.push("Part " + (d.part || "") + " was sent to Tally at " + String(sentAt).slice(0, 16).replace("T", " ") + " and Tally’s copy of " + day + " is older than this send. Read the books again (FinCom Bridge on the Tally computer brings them in), then try again."); continue; }
    // (sixth review) sent before, the day read since, the id still not in Tally: the owner checks Tally first (Needs you)
    const ver = String(r.at || "-");
    if (unc && !retried.has("sent:" + e.dedupe + ":" + ver)) { waits.push("Not confirmed in Tally: part " + (d.part || "") + " was sent before (the posting computer says so) but is not in Tally’s copy read since. Check Tally (Day Book), then answer it on Needs you."); continue; }
    d.sent = Object.assign({}, d.sent || {}, { answered: "gone", dayGone: day, goneAt: at() });
    d.results = Object.assign({}, d.results, { [d.id]: { ok: false, state: "failed", msg: "Not in Tally (read from Tally)", said: "not in Tally", at: at() } });
    d.state = "failed";
    await A.Drafts.save(co.id, d, "Tally Payroll: part " + (d.part || "") + " is not in Tally (its day read from Tally after it was sent)");
  }
  return { waits, drafts };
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
// e: the night's payroll entry (night_entries row); env (tests, the page): {g, A, recheck, rpc, books, pay, prior, seen,
// progress, jobs, accept (the owner accepts the parts in Tally as they are)}. Returns {ok, words, proof, queued} or
// {ok: false, why, install?, problems?, proof?, stuck?, canAccept?}
export async function approveTallyPayroll(e, env = {}) {
  const g = env.g || G, cid = e.client_id, ym = String((e.voucher || {}).period || ""), ev = e.voucher || {};
  const no = (why, extra) => Object.assign({ ok: false, why }, extra || {});
  if (!/^\d{6}$/.test(ym)) return no("This payroll entry names no month. Run again.");
  const co = env.co || (typeof g.CO === "function" ? g.CO(cid) : null);
  if (!co) return no("This client is not open here.");
  const A = env.A || await import("./asstEntries.js");
  const rpc = env.rpc || ((fn, args) => g.Cloud.api("rpc/" + fn, { method: "POST", body: args || {} }));
  // 1. may it be posted, and by a bridge that knows the payroll voucher
  const gate = A.postGate(co);
  if (!gate.ok) return no(gate.why);
  const br = postingBridge(co, g);
  if (!bridgeOk(br.version)) return no(OLD_BRIDGE + ".", { install: true, version: br.version, where: br.where });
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
  const p = prepare(base);
  if (p.missing.length) return no("Pick the Tally pay head for " + p.missing.map(TP.keyWords).join(", ") + " on Payroll first.", { problems: p.problems });
  if (p.problems.length) return no("Not posted: " + p.problems[0] + (p.problems.length > 1 ? " (and " + (p.problems.length - 1) + " more on Payroll)" : "") + ".", { problems: p.problems });
  const xmls = p.vouchers.map(TP.payrollVoucherXml);
  if (env.seen && env.seen.join("") !== xmls.join("")) return no("The salary kept with the books is not the sheet shown here. Keep this sheet with the books; Daily Check checks it again tonight.");
  const gross = p.vouchers.reduce((s, v) => s + P(v.gross), 0), net = p.vouchers.reduce((s, v) => s + P(v.net), 0);
  if (ev.kind === "tallyPayroll") {
    if (P(ev.gross) !== gross || P(ev.net) !== net || (ev.party && ev.party !== p.payable) || p.vouchers.some((v) => v.payable !== p.payable)) return no(CHANGED);
  } else {
    const lines = ev.lines || [], dr = lines.reduce((s, l) => s + P(l.dr), 0), cr = lines.filter((l) => l.ledger === ev.party).reduce((s, l) => s + P(l.cr), 0);
    if (dr !== gross || cr !== net) return no(CHANGED);
  }
  // (fourth, fifth reviews) the month's parts settled from Tally itself first (above): every part in Tally by its FinCom
  // id, with or without a draft; a send never answered only from a copy read after it
  {
    const st = await settleParts(co, e, mine, Object.fromEntries(p.vouchers.map((v) => [v.id, v])), A, g, { readMonth: env.readMonth, now: env.now, pay, books: b, prior, company });
    if (st.waits.length) return no(st.waits[0]);
    st.drafts.forEach((d) => { if (!mine.includes(d)) mine.push(d); });
  }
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
  if (differs.length || reuse) {
    const kept = inTally.map((d) => ({ d, x: readVoucherXml(sentXmlOf(d)), no: nPart(d) }));
    const skip = kept.flatMap((k) => k.x.employees.map((x) => x.name)), used = new Set(kept.map((k) => k.no));
    const keptNet = kept.reduce((s, k) => s + P(k.x.net), 0), keptGross = kept.reduce((s, k) => s + P(((k.d.vouchers || [])[0] || {}).gross), 0);
    const onSheet = new Set(p.vouchers.flatMap((v) => v.employees.map((x) => fold(x.name))));
    let rest = null, canWhy = "";
    const nowNet = new Map(p.vouchers.flatMap((v) => v.employees.map((x) => [fold(x.name), P(x.amount)])));
    if (!skip.every((nm) => onSheet.has(fold(nm)))) canWhy = "someone in that part is no longer on the sheet";
    else if (kept.some((k) => k.x.employees.some((x) => nowNet.get(fold(x.name)) !== P(x.amount)))) canWhy = "the parts in Tally have other amounts than the sheet";
    else {
      const all = skip.length >= onSheet.size;
      const r0 = all ? { vouchers: [], problems: [], missing: [] } : prepare(Object.assign({}, base, { skip }));
      const freeNo = (k, u) => { const out = []; for (let i = 1; out.length < k; i++) if (!u.has(i)) out.push(i); return out; };
      const nos = freeNo(r0.vouchers.length, used), idn = freeNo(r0.vouchers.length, new Set(Array.from(usedIds).concat(Array.from(used))));
      const r1 = all || !r0.vouchers.length ? r0 : prepare(Object.assign({}, base, { skip, partNo: (i) => nos[i], idNo: (i) => idn[i], parts: kept.length + r0.vouchers.length }));
      const rg = r1.vouchers.reduce((s, v) => s + P(v.gross), 0), rn = r1.vouchers.reduce((s, v) => s + P(v.net), 0);
      if (r1.problems.length || r1.missing.length) canWhy = r1.problems[0] || "a pay head to pick";
      else if (keptNet + rn !== net || keptGross + rg !== gross) canWhy = "the parts in Tally have other amounts than the sheet";
      else rest = r1.vouchers;
    }
    // (third review) what was accepted is kept as a fingerprint of the differences (each employee's amounts by pay head
    // among them): anything else differing since is asked again
    const changes = !differs.length ? [] : differs.map((d) => (differs.length > 1 || inTally.length > 1 || p.vouchers.length > 1 ? "part " + nPart(d) + ": " : "") + partChanges(readVoucherXml(sentXmlOf(d)), p.vouchers, cmpId(d)).join("; ") + oldNote(d));
    const fp = fpOf(changes.join("|") + "#" + (rest || []).map(TP.payrollVoucherXml).join(""));
    const accepted = env.accept || differs.every((d) => d.accepted && d.accepted.fp === fp);
    if (!differs.length && !rest) return no("FinCom cannot post the rest of " + monLabel(ym) + " in new parts (" + canWhy + "). Nothing was sent.");
    if (!accepted || !rest) {
      const label = differs.length === 1 ? "Part " + nPart(differs[0]) : "Parts " + differs.map(nPart).join(" and ");
      return no(label + " in Tally differs from the sheet now: " + changes.join(". ") + ". " + (rest ? "On Payroll you can accept " + label.toLowerCase() + " as it is in Tally and post the rest." : "Correct it in Tally or on the sheet first (" + canWhy + "); FinCom posts nothing until they agree."),
        { stuck: true, canAccept: !!rest, changes });
    }
    // (third review) the month's new count of parts on the parts kept too, so the night counts the month done
    const total = kept.length + rest.length;
    for (const k of kept) {
      const d = k.d, dif = differs.includes(d), fresh = dif && !(d.accepted && d.accepted.fp === fp);
      if (!fresh && Number(d.parts) === total) continue;
      if (fresh) d.accepted = { by: A.me(), at: new Date().toISOString(), fp };
      d.parts = total;
      await A.Drafts.save(co.id, d, "Tally Payroll: part " + nPart(d) + (fresh ? " accepted as it is in Tally" : " of " + total));
    }
    plan = kept.map((k) => ({ id: k.d.id, part: k.no, parts: kept.length + rest.length, employees: k.x.employees, net: k.x.net, kept: true })).concat(rest).sort((a, c) => a.part - c.part);
    // the retired parts say so (and the parts that replace them); a part never sent that is not in the plan now goes
    const nowIds = new Set(plan.map((v) => v.id)), by = rest.map((v) => v.id);
    for (const d of mine) {
      if (retired.includes(d) && !d.retiredBy) {
        // (ninth review) its earlier posting in the cloud's queue is withdrawn first (migration 212), so no Retry, requeue or
        // other page can send the old id again; a posting still being sent: on its way, nothing retired yet. A cloud
        // without 212: wait (tenth review)
        const wd = await withdrawOld(g, co.id, d, company);
        if (wd.busy) return no("On its way to Tally (part " + nPart(d) + "): wait for it to finish.");
        if (wd.wait) return no(wd.wait);
        if (wd.error) return no("FinCom could not withdraw the earlier posting of part " + nPart(d) + " in its cloud (" + wd.error + "). Nothing was sent.");
        d.retiredBy = { at: new Date().toISOString(), by: A.me ? A.me() : "", why: "not in Tally’s copy of " + (d.sent.dayGone || "its day") + " read after the send", withdrawn: wd.job || "" }; d.replacedBy = by; d.state = "failed";
        await A.Drafts.save(co.id, d, "Tally Payroll: part " + nPart(d) + " (" + d.id + ") retired, not in Tally; posted again as " + by.join(", ")); }
      else if (!nowIds.has(d.id) && !d.sent && !d.retiredBy && !d.removed && !(((d.results || {})[d.id]) || {}).ok) { d.removed = true; await A.Drafts.save(co.id, d, "Tally Payroll: part " + nPart(d) + " not needed in the new split"); }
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
  try { const c = await rpc("entry_claim", { p_id: e.id }); if (c && c.ok === false) return no(c.why || "This entry is not ready."); }
  catch (x) { return no(errWords(x) || "This entry is not ready."); }
  // (review 4) the entry read again after the claim: made again meanwhile (the running month's update after a save), it
  // is not what was checked: released, nothing posted, said ("Updated to the salary kept now; check and approve.")
  {
    const again = env.again || await import("../screens/daily/again.js");
    const moved = await again.stillAsChecked(e, env.entryOf || ((id) => g.Cloud.api("night_entries?select=id,voucher&id=eq." + encodeURIComponent(id)).then((r) => (r || []).find((x) => x && x.id === id) || null)));
    if (moved) { await rpc("entry_release", { p_id: e.id, p_why: moved.slice(0, 200) }).catch(() => null); return no(moved); }
  }
  // 4. each voucher alone, in order; a refusal stops the rest; each answer saved straight away (above)
  const proof = [];
  for (const v of plan) {
    if (done.has(v.id)) { const r = Object.assign({ id: v.id, part: v.part, parts: v.parts, employees: v.employees.length, net: v.net }, done.get(v.id)); r.words = partWords(r); proof.push(r); continue; }
    const after = todo.filter((x) => x.part > v.part), last = after[after.length - 1], hold = last ? () => holdNext(co, e, last, A) : null;
    const res = await postOne(co, company, e, v, A, g, env.progress, hold);
    proof.push(res);
    if (res.state === "failed") break;
    if (hold) await hold();
  }
  // 5. the proof, and the decision
  const failed = proof.find((r) => r.state === "failed") || (proof.length < plan.length ? { words: "Not all parts were sent." } : null);
  if (failed) {
    await rpc("entry_release", { p_id: e.id, p_why: String(failed.words || "").slice(0, 200) }).catch(() => null);
    return no(failed.words, { proof });
  }
  await rpc("entry_approved", { p_id: e.id, p_work_ref: plan[0].id });
  return { ok: true, proof, queued: proof.some((r) => r.state === "sent"), words: proof.map((r) => r.words).join(" ") };
}

// ---------------------------------------------------------------- every employee accounted for (the owner, 30-Nov-2026)
// After a Post press, one plain sentence: how many of the month's employees were posted, are on their way, were already
// in Tally, and how many are left and exactly why (the part that stopped, or what stopped them all)
const many = (k, w) => k + " " + w + (k === 1 ? "" : "s");
// o.open (review 5): the parts as they stand while not all are in Tally: never "none left" while a part is on its way
export function accountWords(total, res, o) {
  const proof = (res && res.proof) || [], cnt = (f) => proof.filter(f).reduce((s, r) => s + (Number(r.employees) || 0), 0);
  const posted = cnt((r) => r.ok && !r.existed && !r.unconfirmed && !r.kept), already = cnt((r) => r.ok && (r.existed || r.kept)), unc = cnt((r) => r.ok && r.unconfirmed && !r.existed);
  const onWay = cnt((r) => !r.ok && r.state === "sent"), left = Math.max(0, (Number(total) || 0) - posted - already - unc - onWay);
  const failed = proof.find((r) => r.state === "failed");
  const why = String((failed && failed.words) || (res && !res.ok && res.why) || "not in the parts sent").replace(/^Not posted:\s*/, "").trim();
  const got = [posted && posted + " posted to Tally", onWay && onWay + " on their way (queued for the Tally computer)", unc && unc + " sent before (Tally has not confirmed " + (unc === 1 ? "it" : "them") + " yet)", already && already + " already in Tally"].filter(Boolean);
  const tail = !left ? (o && o.open && onWay ? "" : "none left.") : (got.length ? left + " not posted yet: " : "none posted yet: ") + why;
  return many(Number(total) || 0, "employee") + ": " + (got.length ? got.join(", ") + (tail ? "; " : ".") : "") + tail;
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
// (review 5) a Tally Payroll part in Tally's books whose figures are not the ones FinCom built from the salaries saved: who
// is in Tally and not on the sheet, who is on the sheet and not in Tally, whose pay head differs ("" when the same).
// built / inT: [{name, heads: [{head, amount}]}] (readVoucherXml's, localMonth's)
export function booksDifferWords(built, inT, label) {
  const by = (xs) => new Map((xs || []).map((e) => [fold(e.name), e])), a = by(built), b = by(inT);
  const cut = (xs) => xs.slice(0, 5).join(", ") + (xs.length > 5 ? " and " + (xs.length - 5) + " more" : "");
  const extra = Array.from(b.values()).filter((e) => !a.has(fold(e.name))).map((e) => e.name), missing = Array.from(a.values()).filter((e) => !b.has(fold(e.name))).map((e) => e.name), changed = [];
  a.forEach((e, k) => {
    const t = b.get(k); if (!t) return;
    const hs = new Map(), at = (h) => { const q = fold(h.head); if (!hs.has(q)) hs.set(q, { head: h.head, mine: 0, tally: 0 }); return hs.get(q); };
    (e.heads || []).forEach((h) => { at(h).mine += P(h.amount); });
    (t.heads || []).forEach((h) => { at(h).tally += P(h.amount); });
    const d = Array.from(hs.values()).find((x) => x.mine !== x.tally);
    if (d) changed.push(e.name + "’s " + d.head + " is " + rsx(d.tally) + " in Tally, " + rsx(d.mine) + " in the salaries saved");
  });
  const is = (xs) => (xs.length === 1 ? " is" : " are");
  const bits = [extra.length ? cut(extra) + is(extra) + " in Tally, not on the sheet" : "", missing.length ? cut(missing) + is(missing) + " on the sheet, not in Tally" : "", changed.length ? cut(changed) : ""].filter(Boolean);
  return bits.length ? "Tally has the " + label + " payroll voucher, but its figures differ from the salaries saved: " + bits.join("; ") + "." : "";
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
export async function proofOf(cid, ym, A) {
  try {
    const ds = ((await A.Drafts.load(cid)) || []).filter((d) => d && !d.removed && d.dedupe === dedupeOf(ym) && /^dc-tp-/.test(String(d.id || "")));
    return ds.sort((a, b) => String(a.id).localeCompare(String(b.id), "en", { numeric: true })).map((d, i) => { const x = sentXmlOf(d), emp = x ? readVoucherXml(x).employees : [];
      const r = Object.assign({ id: d.id, part: Number(d.part) || i + 1, parts: Number(d.parts) || ds.length, employees: emp.length || (((d.vouchers || [])[0]) || {}).employees || 0, employeesIn: emp }, (d.results || {})[d.id] || {}); r.words = partWords(r); return r; });
  } catch (e) { return []; }
}
