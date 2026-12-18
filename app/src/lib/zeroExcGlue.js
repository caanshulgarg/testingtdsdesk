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
// preferred), those entries alone (the rest go their usual way); none: waits in Ready to post with the setup's link.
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
    const others = TCloud.postTargets().map((r) => ({ id: r.id, version: r.version, label: label(r), online: !!r.online, open: TCloud.hasOpen(r, company), may: owner || TCloud.isOwn(r) }));
    return { strict, current: cur ? { id: cur.id, version: cur.version, label: label(cur) } : null, others };
  } catch (e) { return { strict, current: null, others: [] }; }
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

// payload in, payload out; held entries pushed to refused (gate: true, never held: true: they are no earlier posting's).
// Entries that need a bridge that numbers by hand go through it on their own (a posting of their own, its results added
// to refused); every other entry goes its usual way. payload._routed: a posting this file made (not routed again)
export async function run(payload, co, refused, viaCloud) {
  if (!co || !(payload.vouchers || []).length) return payload;
  const br = bridgesFor(co, viaCloud), f = factsOf(co, payload, br.strict);
  f.taken = await numbersTaken(co, payload.vouchers, typeof TCloud === "object" && TCloud.rpc ? (n, a) => TCloud.rpc(n, a) : null, f.unique);
  const r = gate(payload, f);
  last = r;
  if (Array.isArray(refused)) refused.push(...r.results);
  if (r.warnings.length && typeof toast === "function") toast(r.warnings.length + " entr" + (r.warnings.length === 1 ? "y" : "ies") + " sent with a note: " + r.warnings[0].message);
  let out = r.payload;
  if (!r.needs.size || payload._routed) return out;
  const href = await setupLinkOf(), go = new Map();
  r.needs.forEach((n, id) => go.set(id, Object.assign({ n }, route({ need: n, current: br.current, others: br.others, href, why: n.why }))));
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
  const word = (t) => "Sent through FinCom Bridge on " + (Array.from(go.values()).find((g) => g.via === t).label || "another computer of the firm") + ": it numbers voucher types Tally numbers by hand.";
  // every entry goes there: the posting's target
  if (away.size === out.vouchers.length && targets.size === 1) { const t = Array.from(targets)[0]; if (typeof toast === "function") toast(word(t)); return Object.assign({}, out, { target: t }); }
  // only those entries: a posting of their own through that bridge (first, with the posting's masters), the rest as usual
  for (const t of targets) {
    const mine = out.vouchers.filter((v) => away.has(v.id) && go.get(v.id).via === t);
    let sub = null;
    try { sub = await Bridge.post(Object.assign({}, out, { vouchers: mine, target: t, _routed: true })); } catch (e) { sub = { results: mine.map((v) => ({ id: v.id, ok: false, gate: true, message: "Not sent: " + ((e && e.message) || "the posting through the other computer did not start") + "." })) }; }
    const res = [].concat((sub && sub.results) || []);
    (refused || []).push(...res.filter((x) => x && !/^led:/.test(String(x.id))));
    const madeOk = new Set(res.filter((x) => x && x.ok).map((x) => String(x.id)));
    out = Object.assign({}, out, { masters: (out.masters || []).filter((m) => !madeOk.has(String(m.id))) });
    if (typeof toast === "function") toast(word(t));
  }
  return Object.assign({}, out, { vouchers: out.vouchers.filter((v) => !away.has(v.id)) });
}
export { atLeast };
