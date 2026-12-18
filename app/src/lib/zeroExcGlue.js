// The zero-exceptions gate wired to the page (next-zero-exceptions): Bridge.post (src/js/24) asks globalThis.FCZeroExc
// right after the ledger check (preSendGlue.js), which loads this file on the first posting (its own chunk: the first
// files carry only the stub in bridgeOff.js). The rule: hold only what is certain to be set aside; otherwise send. Every
// fact is what the page already holds; NOTHING here waits for a read:
//   the client's Tally ledgers (Ledgers, src/js/58), Tally's payroll employees and pay heads (Payroll.data(), when the
//   books read them), how Tally numbers a voucher type (the client's own setting co.vchMethods, Client setup › Tally;
//   else the bridge's own report on earlier results, numberMethod, and Tally's "Voucher No. is missing" in the posting
//   register: numberingSeen), the bridges the firm's computers run (TCloud.bridgesHeard, as already read: version,
//   company open, who may use it). Only when an entry carries a number of a type known to prevent duplicates: ONE read
//   of FinCom's cloud copy (migration 245's tally_voucher_numbers_taken), stopped at 1.5 s; no answer, or a cloud
//   without 245: not judged (sent). Never a Tally request, never once an entry.
// A type known to be numbered by hand, with no number: only through a bridge that numbers it (2.5.31+, 2.5.34
// preferred), those entries alone, queued as a posting of their own and never waited for (the rest posted at once, each
// posting with the masters its own entries need); none: waits in Ready to post with the setup's link.
// The firm runs 2.5.34 somewhere (strict): a type of no known numbering goes through such a bridge when one can take it.
/* global Ledgers, S, TCloud, PostReg, CloudJobs, Payroll, Bridge, pcCap, tallyPcLabel, postOwner, toast */
import { gate, route, numberingSeen, unxml, MANUAL_NEEDS, atLeast } from "./zeroExc.js";
import { addPostReasonsFirst, reasonText } from "../../../server/_shared/postreasons.js";
export let last = null;

// the page's words for what this check holds (never in the register: nothing was sent)
addPostReasonsFirst([
  { sub: "needs_bridge", main: "waiting", src: "^Waiting: needs FinCom Bridge [0-9.]+", words: (m, x) => reasonText(x).replace(/^Waiting: /, "Not sent yet: "), fix: "Install the newer FinCom Bridge on that computer (Tally page › Install); the entry then posts by itself.", action: "install_bridge" },
  { sub: "number_twice", main: "refused", src: "^Not sent: another entry of this posting already carries voucher no", words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. Give[\s\S]*$/, "."), fix: "Give one of them its own number, then send again.", action: "edit_entry" },
  { sub: "bill_allocation", main: "refused", src: "^Not sent: (the bills? of|a bill of) ", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Correct the bill allocation of the entry, then send again.", action: "edit_entry" },
  { sub: "master_missing_held", main: "refused", src: "^Not sent: Tally (doesn.t have|has no) (employee|pay head|cost centre|cost category|stock item|godown|unit|voucher type) ", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Create it in Tally (or choose one Tally has in FinCom), then send again.", action: "edit_entry" },
  { sub: "held_before_send", main: "refused", src: "^Not sent: (the entry (has no real date|does not add up)|the party's (GSTIN|state)|the place of supply|the party .{1,200} regular GST|voucher type .{1,200}(switched off|numbered by hand))", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Correct what it names, then send again. Nothing was sent to Tally.", action: "edit_entry" },
]);

const lc = (s) => String(s == null ? "" : s).normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const RPC_MS = 1500;
const within = (p, ms) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("timeout")), ms))]);

// the voucher numbers the entries carry, of the types known to prevent duplicates, looked for in FinCom's copy:
// Map("type|number" -> {date, party, tag}) | null (not read: not judged)
export async function numbersTaken(co, vouchers, rpc, unique) {
  const want = [];
  for (const v of vouchers) {
    const x = String(v.xml || ""), no = (/<VOUCHERNUMBER>([^<]*)<\/VOUCHERNUMBER>/.exec(x) || [])[1], d = (/<DATE>(\d{8})<\/DATE>/.exec(x) || [])[1];
    const t = (/^\s*<VOUCHER\b[^>]*\bVCHTYPE="([^"]*)"/.exec(x) || /<VOUCHERTYPENAME>([^<]*)</.exec(x) || [])[1];
    if (no && no.trim() && d && t && (!unique || unique(unxml(t)))) want.push({ type: unxml(t), number: unxml(no).trim(), date: d });
  }
  if (!want.length) return new Map();
  if (typeof rpc !== "function") return null;
  try {
    const rows = await within(rpc("tally_voucher_numbers_taken", { p_client: co.id, p_pairs: want.slice(0, 5000) }), RPC_MS);
    if (!Array.isArray(rows)) return null;
    const m = new Map();
    rows.forEach((r) => { if (r && r.number && !/^yes$/i.test(String(r.cancelled || "")) && !/^yes$/i.test(String(r.optional || ""))) m.set(lc(r.type) + "|" + lc(r.number), { date: String(r.date || "").replace(/-/g, ""), party: r.party || "", tag: r.tag || "" }); });
    return m;
  } catch (e) { return null; }   // no answer in 1.5 s, or a cloud without 245: not judged
}

// the firm's bridges as the page last read them (never read here): the one that would post, and the others
function bridgesFor(co, viaCloud) {
  const label = (r) => { try { return pcCap(tallyPcLabel(r.device)); } catch (e) { return "the Tally computer"; } };
  let all = [];
  try { all = typeof TCloud === "object" && TCloud.bridgesHeard ? TCloud.bridgesHeard().filter((r) => r && r.go && !r.old) : []; } catch (e) { all = []; }
  const strict = all.some((r) => r.version && atLeast(r.version, MANUAL_NEEDS));
  if (!viaCloud) return { strict, current: typeof Bridge === "object" && Bridge.st && Bridge.st.version ? { id: "local", version: Bridge.st.version, label: "this computer" } : null, others: [] };
  try {
    const company = TCloud.companyOf(co.id), cur = TCloud.postThrough(co), owner = typeof postOwner === "function" && postOwner();
    const at = linkPlace(co, company), guidOpen = (r) => !!r && TCloud.hasOpen(r, company) && sameBooks(r, at, company);
    // (final review of 9c60e3a37) the linked data place by the cloud's own rule (migration 248's tally_post_place)
    const linked = at && at.device ? all.find((r) => r.device && r.device.id === at.device) : null;
    const others = TCloud.postTargets().map((r) => { const g = guidOpen(r), pl = g ? placeOf(r, at) : "";
      return { id: r.id, version: r.version, label: label(r), online: !!r.online, open: g && pl === "ok", place: pl, may: owner || TCloud.isOwn(r) }; });
    // (final review 3) the poster's own bridge too: counted as able only with the linked company open, from the linked place
    const row = cur ? all.find((r) => r.id === cur.id) || cur : null;
    return { strict, linkedLabel: linked ? label(linked) : "the linked computer", company, current: cur ? { id: cur.id, version: guidOpen(row) && placeOf(row, at) === "ok" ? cur.version : "", label: label(cur) } : null, others };
  } catch (e) { return { strict, current: null, others: [] }; }
}

// (final review 3) the linked company: a computer is chosen only when its beat has the company of the link's GUID open
// (the link record of THIS company, not the client's first). Its data place is not judged here: tally_link_places keeps
// one row a place, its computer and Windows user the last reporter's, so the page cannot tell which computers read it;
// FinCom's cloud checks it where the take happens (migration 248, as 142's pick-up), and moves a posting whose computer
// reads another place to one that reads the linked one (tally-ingest needsTake). The words then say it waits for that.
// Not known (no link record read, a beat without its companies): not chosen
const eqi = (a, b) => lc(a) === lc(b) && lc(a) !== "";
// (no link record for this company, the records read: by the company's name, as the cloud's own checks leave such a company)
function linkPlace(co, company) {
  try {
    if (typeof LinkRec !== "object" || !LinkRec.forClient || !Array.isArray(LinkRec.st.rows)) return null;
    const known = LinkRec.st.guid && company ? LinkRec.st.guid[typeof LinkRec.key === "function" ? LinkRec.key(company) : lc(company)] : "";
    const rec = LinkRec.forClient(co.id).find((r) => r && r.state === "linked" && r.company_guid && (eqi(r.company_name, company) || (known && lc(r.company_guid) === lc(known)))) || null;
    if (!rec) return { none: true };
    // (a record from before 127 kept no folder: the folder its place recorded)
    const pl = [].concat(LinkRec.st.places || []).find((x) => x && x.book_id === rec.book_id && x.data_loc === rec.data_loc);
    return { guid: lc(rec.company_guid), loc: rec.data_loc || "", folder: rec.data_folder || (pl && pl.data_folder) || "", device: rec.device_id || "", computer: rec.computer || "" };
  } catch (e) { return null; }
}
// the place as migration 248's tally_post_place judges it: "ok" (no place known; the linked computer and folder; the link's
// UNC folder from any computer; the link's folder on the computer key it was made from, renamed or not), "copy" (the same
// computer, another folder), "unconfirmed" (another computer on a local path or a mapped drive, or no folder known)
const fkey = (f) => (typeof LinkRec === "object" && LinkRec.folderKey ? LinkRec.folderKey(f) : "");
// (248 review F1) a UNC folder is shared only on a real host: never \\?\, \\.\, localhost, 127.*, ::1, nor the computer's
// own name (those are this computer's own disk: the same computer is needed), as migration 248's tally_post_place
export function sharedOn(lf, r, at) {
  if (!lf || !lf.startsWith("\\\\")) return false;
  const host = lf.slice(2).split("\\")[0];
  return !!host && !["?", ".", "localhost", "::1", "[::1]"].includes(host) && !/^127\./.test(host) && host !== lc(r && r.computer) && host !== lc(at && at.computer);
}
export function placeOf(r, at) {
  if (!at || at.none || !at.loc) return "ok";
  const f = fkey(r && r.dataFolder), lf = fkey(at.folder), sameKey = !!at.device && !!(r && r.device) && r.device.id === at.device;
  if (f && f === lf && (eqi(r.computer, at.computer) || sharedOn(lf, r, at) || sameKey)) return "ok";
  if (!f) return "nofolder";
  if (f && (sameKey || eqi(r && r.computer, at.computer))) return "copy";
  return "unconfirmed";
}
export function sameBooks(r, at, company) {
  if (!at || !r) return false;
  if (at.none) return true;
  const cs = ((((r.device || {}).info || {}).beat || {}).companies) || [];
  return cs.some((c) => c && eqi(c.name, company) && lc(c.guid) === at.guid);
}
// the client's own word on its voucher types (Client setup › Tally numbering): {type: "tally" | "manual" | "manual-unique"}
export const methodsOf = (co) => { const m = new Map(); try { Object.entries((co && co.vchMethods) || {}).forEach(([k, v]) => { if (k && v) m.set(lc(k), String(v)); }); } catch (e) { /* none */ } return m; };
function factsOf(co, payload, strict) {
  const cid = co.id, f = { company: payload.company || co.postTo || co.tallyName || "", noNumberAll: co.vchNumbering === "tally", billNumbers: co.vchNumbering !== "tally", strict };
  try { f.ledgers = Ledgers.list(cid); } catch (e) { f.ledgers = null; }
  try {
    const b = S.books, p = b && b.cid === cid && typeof Payroll === "object" ? Payroll.data() : null;
    const emps = p && (p.employees || []).filter((e) => e && e.name && !e.group && !e.gone).map((e) => e.name);
    f.employees = emps && emps.length ? emps : null;
    const heads = p && Object.keys(p.heads || {});
    f.payHeads = heads && heads.length ? heads : null;
  } catch (e) { /* not judged */ }
  const said = methodsOf(co);
  let seen = () => "";
  try {
    const rows = typeof PostReg === "object" && PostReg.by && PostReg.by[cid] ? PostReg.by[cid].rows || [] : [];
    const res = [];
    (typeof CloudJobs === "object" ? CloudJobs.list || [] : []).forEach((j) => { if (j && j.client_id === cid) [].concat(j.results || []).forEach((r) => r && r.numberMethod && res.push({ vchType: r.vchType, numberMethod: r.numberMethod, at: j.updated_at || j.created_at })); });
    seen = numberingSeen(rows, res);
  } catch (e) { /* the client's word only */ }
  f.numbering = (t) => { const w = said.get(lc(t)); return w ? (/^manual/.test(w) ? "manual" : w) : seen(t); };
  f.unique = (t) => said.get(lc(t)) === "manual-unique";
  return f;
}
let setupHref = null;
async function setupLinkOf() {
  if (setupHref !== null) return setupHref;
  try { const r = await within(fetch("assets/bridge-go/latest.json", { cache: "no-store" }), RPC_MS); const m = r && r.ok ? await r.json() : null; setupHref = m && m.setup && m.setup.url ? String(m.setup.url) : ""; } catch (e) { setupHref = ""; }
  return setupHref;
}

// the masters a posting's entries need: a master is needed when an entry (or a needed master: a ledger's group, say)
// names it in its XML; one no entry names (or whose name is not read) is kept with the main posting only. Each computer's
// posting carries the masters its own entries need (computers may hold separate copies of the company): never dropped
// because another computer reported making them
const textsOf = (xml) => { const o = new Set(); String(xml || "").replace(/>([^<>]+)</g, (m, t) => { o.add(lc(unxml(t))); return m; }); return o; };
const masterName = (m) => { const x = /^\s*(?:<[A-Z.]+\b[^>]*>\s*)*?<[A-Z.]+\b[^>]*\bNAME="([^"]*)"/.exec(String((m && m.xml) || "")); return x ? lc(unxml(x[1])) : ""; };
export function mastersFor(masters, vouchers, all) {
  const list = [].concat(masters || []), want = new Set();
  const close = (seed, keep) => {
    const names = new Set(), out = new Set();
    seed.forEach((v) => textsOf(v.xml).forEach((t) => names.add(t)));
    for (let grew = true; grew;) { grew = false; for (const m of list) { const n = masterName(m); if (n && !out.has(m) && names.has(n)) { out.add(m); textsOf(m.xml).forEach((t) => names.add(t)); grew = true; } } }
    out.forEach((m) => keep.add(m));
    return out;
  };
  close(vouchers || [], want);
  // the main posting (all: every entry of the press): also the masters no entry of it needs
  if (all) { const any = close(all, new Set()); list.forEach((m) => { if (!any.has(m)) want.add(m); }); }
  return list.filter((m) => want.has(m));
}

// the plain reason on a line that waits for a bridge that numbers by hand (the owner's rule: never waiting silently)
export const needsWords = (v) => "Needs FinCom Bridge " + v + " or later \u2014 open Tally and FinCom on a computer that has it, or update the bridge on this computer.";
// the entries routed to another computer's bridge: queued there as a posting of their own (one request to FinCom's cloud),
// never waited for: each stays in Ready to post as held by that posting, with the plain reason, and is marked from that
// posting's result when it comes (postReconcile, src/js/59). Never sent twice: an entry an earlier posting holds is
// followed there (the cloud's dupes, migration 184)
export async function queueOnly(cid, sub, t, said) {
  const co = (typeof S === "object" && S.companies ? S.companies[cid] : null) || null;
  if (typeof TCloud.linkIfLocal === "function") await TCloud.linkIfLocal(t);
  const id = CloudPost.uuid(), trow = ((TCloud.bridgesHeard && TCloud.bridgesHeard()) || []).find((x) => x && x.id === t);
  const vouchers = typeof vchNoMark === "function" ? vchNoMark(co, sub.vouchers) : sub.vouchers;
  const r = await TCloud.rpc("tally_post_enqueue_to", { p_id: id, p_client: cid, p_payload: { masters: sub.masters || [], vouchers, ledger: sub.ledger || "" }, p_target: t, p_device: trow && trow.device ? trow.device.id : null });
  const ids = sub.vouchers.map((v) => String(v.id));
  if (r && !r.ok && r.notAllowed) return ids.map((x) => ({ id: x, ok: false, notAllowed: true, message: r.error || "Choose the Tally company this client may post to (Client setup \u203a Tally)." }));
  const dup = new Map([].concat((r && r.dupes) || []).map((d) => [String(d.id), d]));
  if (!(r && r.none && dup.size) && (!r || !r.ok)) throw { message: r && r.error ? (typeof postCloudSay === "function" ? postCloudSay(r.error) : r.error) : "The entries could not be queued" };
  const own = r.none ? "" : id, out = [];
  for (const x of ids) {
    const d = dup.get(x), job = d ? d.job : own;
    if (!job) { out.push({ id: x, ok: false, gate: true, message: "Not sent: the posting through the other computer did not start." }); continue; }
    if (typeof postMarkNew === "function") postMarkNew(cid, [x], job);
    out.push(Object.assign({ id: x, ok: false, held: true, routed: !d, job, status: "waiting", message: d ? "Already in an earlier posting (it stays queued there until its result is marked here); not sent twice." : said }, d && d.job !== own ? { fromJob: d.job } : {}));
  }
  try { if (typeof CloudJobs === "object" && CloudJobs.load) CloudJobs.load(true); } catch (e) { /* read on its next turn */ }
  return out;
}
// CloudPost.run (src/js/51) with a posting the gate split (payload._away: {bridge: [entry ids]}, after every other check
// of Bridge.post, the new ledgers confirmed): those entries queued at once through their bridge, each with the masters
// it needs, and the rest posted as usual, at once, never waiting on them
export async function splitRun(self, orig, cid, payload, onProgress, onChecked, opt) {
  const away = payload._away || {}, said = payload._awayWords || {}, all = payload.vouchers || [];
  const awayIds = new Set([].concat(...Object.values(away)).map(String)), rest = all.filter((v) => !awayIds.has(String(v.id)));
  const base = Object.assign({}, payload); delete base._away; delete base._awayWords;
  const routed = Promise.all(Object.entries(away).map(async ([t, ids]) => {
    const set = new Set(ids.map(String)), mine = all.filter((v) => set.has(String(v.id)));
    if (!mine.length) return [];
    try { return await queueOnly(cid, Object.assign({}, base, { vouchers: mine, masters: mastersFor(payload.masters, mine) }), t, said[t] || ""); }
    catch (e) { return mine.map((v) => ({ id: v.id, ok: false, gate: true, message: "Not sent: " + String((e && e.message) || "the posting through the other computer did not start").replace(/\.$/, "") + "." })); }
  })).then((a) => [].concat(...a));
  const main = Object.assign({}, base, { vouchers: rest, masters: mastersFor(payload.masters, rest, all) });
  if (!rest.length && !main.masters.length) { const res = await routed; return { ok: true, company: payload.company, results: res, viaCloud: true, job: { id: (res.find((x) => x.job) || {}).job || "", status: "waiting", message: "" } }; }
  let out;
  try { out = await orig.call(self, cid, main, onProgress, onChecked, opt); } finally { await routed.catch(() => []); }
  out.results = [].concat(out.results || []).concat(await routed);
  return out;
}
// installed once this file is in (the first posting): CloudPost.run follows payload._away, every other posting as before
export function wrapQueue() {
  if (typeof CloudPost !== "object" || !CloudPost || typeof CloudPost.run !== "function" || CloudPost.run.zeroExc) return;
  const orig = CloudPost.run;
  CloudPost.run = function (cid, payload, onProgress, onChecked, opt) { return payload && payload._away ? splitRun(this, orig, cid, payload, onProgress, onChecked, opt) : orig.call(this, cid, payload, onProgress, onChecked, opt); };
  CloudPost.run.zeroExc = true;
}
try { wrapQueue(); } catch (e) { /* no queue on this page: nothing split */ }

// payload in, payload out; held entries pushed to refused (gate: true, never held: true: they are no earlier posting's).
// Entries that need a bridge that numbers by hand go through it on their own (a posting of their own, queued in FinCom's
// cloud and never waited for: CloudPost.run's wrap above); every other entry goes its usual way, at once
export async function run(payload, co, refused, viaCloud) {
  if (!co || !(payload.vouchers || []).length) return payload;
  const br = bridgesFor(co, viaCloud), f = factsOf(co, payload, br.strict);
  f.taken = await numbersTaken(co, payload.vouchers, typeof TCloud === "object" && TCloud.rpc ? (n, a) => TCloud.rpc(n, a) : null, f.unique);
  const r = gate(payload, f);
  last = r;
  if (Array.isArray(refused)) refused.push(...r.results);
  if (r.warnings.length && typeof toast === "function") toast(r.warnings.length + " entr" + (r.warnings.length === 1 ? "y" : "ies") + " sent with a note: " + r.warnings[0].message);
  let out = r.payload;
  if (!r.needs.size) return out;
  const href = await setupLinkOf(), go = new Map();
  // (a computer whose Tally has only a separate copy of the company is never chosen, and the reason says so)
  // (final review of 9c60e3a37) a computer of the version with the company open, but not from the linked place: said why
  const refusedAt = (br.others || []).filter((r) => r.online && r.may && r.place && r.place !== "ok");
  const placeWhy = refusedAt.map((r) => r.place === "copy" ? r.label + " has a separate copy of " + br.company + " open (another data folder on that computer)"
    : r.place === "nofolder" ? "FinCom Bridge on " + r.label + " can't tell which folder Tally's data is in (it reports Data:) \u2014 so it can't confirm it is the linked data"
    : "this company is linked to its data on " + br.linkedLabel + "; " + r.label + " opens it from a folder FinCom can't confirm is the same data, so it isn't posted there").join("; ");
  r.needs.forEach((n, id) => go.set(id, Object.assign({ n }, route({ need: n, current: br.current, others: br.others, href, why: n.why + (placeWhy ? " (" + placeWhy + ")" : "") }))));
  // an entry an earlier posting still waiting holds (the cloud follows that posting, never queues it twice) on a bridge
  // that does not number by hand: it waits, said (the cloud never hands it to that bridge either: tally-ingest posts_take)
  try {
    const verOf = new Map((TCloud.bridgesHeard() || []).map((b) => [b.id, b.version]));
    (CloudJobs.list || []).forEach((j) => { if (!j || j.client_id !== co.id || j.status !== "waiting" || !j.target_bridge) return;
      const v = verOf.get(j.target_bridge); [].concat(j.entry_ids || []).forEach((id) => { const g = go.get(String(id)); if (g && !g.send && !(v && atLeast(v, g.n.version))) go.set(String(id), Object.assign({}, g, { wait: "Waiting: needs FinCom Bridge " + g.n.version + " on the computer of an earlier posting that holds this entry (" + g.n.why + "). Install it there, or remove that posting; nothing was sent." })); }); });
  } catch (e) { /* no earlier postings read */ }
  const ids = (k) => new Set(Array.from(go).filter(([, g]) => k(g)).map(([id]) => id));
  // a type numbered by hand and no bridge that numbers it: waits (certain to be set aside otherwise)
  const wait = ids((g) => !!g.wait);
  wait.forEach((id) => (refused || []).push({ id, ok: false, gate: true, sub: "needs_bridge", message: go.get(id).wait }));
  // the rest stamped with the version they need (the cloud never hands them to an older bridge: tally-ingest posts_take)
  const stamp = (v) => (go.has(v.id) && !go.get(v.id).send && !go.get(v.id).wait ? Object.assign({}, v, { needs: go.get(v.id).n.version }) : v);
  out = Object.assign({}, out, { vouchers: out.vouchers.filter((v) => !wait.has(v.id)).map(stamp) });
  const away = ids((g) => g.via && g.via !== "current"), targets = new Set(Array.from(away).map((id) => go.get(id).via));
  if (!away.size) return out;
  const labelOf = (t) => Array.from(go.values()).find((g) => g.via === t).label || "another computer of the firm";
  const word = (t) => "Sent through FinCom Bridge on " + labelOf(t) + ": it numbers voucher types Tally numbers by hand.";
  // every entry goes there: the posting's target
  if (away.size === out.vouchers.length && targets.size === 1) { const t = Array.from(targets)[0]; if (typeof toast === "function") toast(word(t)); return Object.assign({}, out, { target: t }); }
  // only those entries: a posting of their own through that bridge, queued and not waited for (CloudPost.run's wrap);
  // the rest posted at once as usual. The split is made after Bridge.post's other checks (new ledgers confirmed)
  wrapQueue();
  const _away = {}, _awayWords = {};
  away.forEach((id) => { const t = go.get(id).via; (_away[t] = _away[t] || []).push(id); });
  targets.forEach((t) => {
    const need = Array.from(away).map((id) => go.get(id)).filter((g) => g.via === t).reduce((m, g) => (!m || atLeast(g.n.version, m) ? g.n.version : m), "");
    // (chosen only where the cloud's take accepts it: the version, the company of the link's GUID, the linked place)
    _awayWords[t] = "Sent on its own through FinCom Bridge " + need + " or later on " + labelOf(t) + ", which numbers voucher types Tally numbers by hand: it posts there by itself.";
    if (typeof toast === "function") toast(word(t));
  });
  return Object.assign({}, out, { _away, _awayWords });
}
export { atLeast };
