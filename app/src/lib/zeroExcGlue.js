// The zero-exceptions gate wired to the page (next-zero-exceptions): Bridge.post (src/js/24) asks globalThis.FCZeroExc
// right after the ledger check (preSendGlue.js), which loads this file on the first posting (its own chunk: the first
// files carry only the stub in bridgeOff.js). Every fact comes from what FinCom already holds on the page or in its cloud:
//   the client's Tally ledgers (Ledgers, src/js/58), Tally's payroll employees and pay heads (Payroll.data(), when the
//   books read them), the posting register's records and the postings' results (how Tally numbers a voucher type:
//   numberingSeen), the bridges the firm's computers run (TCloud.bridgesHeard: version, company open, who may use it),
//   and, only for entries that carry a voucher number, ONE read of FinCom's cloud copy for those numbers (migration 245's
//   tally_voucher_numbers_taken; a cloud without it: tally_vouchers_in for the entries' own dates, at most 31 days; else
//   not judged). Never a Tally request, never once an entry.
// An entry whose voucher type may be numbered by hand and that carries no number needs FinCom Bridge 2.5.34: the posting
// goes through another computer of the firm whose bridge has it (one the poster may post through, with the company
// open); with none, the entry waits in Ready to post with "Waiting: needs FinCom Bridge 2.5.34 on <computer>" and the
// setup's link. Nothing is ever sent for Tally to set aside.
/* global Ledgers, S, TCloud, PostReg, CloudJobs, Payroll, Bridge, pcCap, tallyPcLabel, postOwner, toast */
import { gate, route, numberingSeen, MANUAL_NEEDS, atLeast } from "./zeroExc.js";
import { addPostReasonsFirst, reasonText } from "../../../server/_shared/postreasons.js";
export let last = null;

// the page's words for what this check holds (never in the register: nothing was sent)
addPostReasonsFirst([
  { sub: "needs_bridge", main: "waiting", src: "^Waiting: needs FinCom Bridge [0-9.]+", words: (m, x) => reasonText(x).replace(/^Waiting: /, "Not sent yet: "), fix: "Install the newer FinCom Bridge on that computer (Tally page › Install); the entry then posts by itself.", action: "install_bridge" },
  { sub: "number_twice", main: "refused", src: "^Not sent: another entry of this posting already carries voucher no", words: (m, x) => reasonText(x).replace(/^Not sent: /, "").replace(/\. Give[\s\S]*$/, "."), fix: "Give one of them its own number, then send again.", action: "edit_entry" },
  { sub: "already_in_tally", main: "refused", src: "^Not sent: Tally already has this same entry", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Nothing to send: mark it In Tally.", action: "accept_in_tally" },
  { sub: "bill_allocation", main: "refused", src: "^Not sent: (the bills? of|a bill of) ", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Correct the bill allocation of the entry, then send again.", action: "edit_entry" },
  { sub: "master_missing_held", main: "refused", src: "^Not sent: Tally (doesn.t have|has no) (employee|pay head|cost centre|cost category|stock item|godown|unit|voucher type) ", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Create it in Tally (or choose one Tally has in FinCom), then send again.", action: "edit_entry" },
  { sub: "held_before_send", main: "refused", src: "^Not sent: (the entry (has no real date|does not add up)|the party's (GSTIN|state)|the place of supply|the party .{1,200} regular GST|voucher type .{1,200}(switched off|numbered by hand)|the Tally company open is not)", words: (m, x) => reasonText(x).replace(/^Not sent: /, ""), fix: "Correct what it names, then send again. Nothing was sent to Tally.", action: "edit_entry" },
]);

const lc = (s) => String(s == null ? "" : s).normalize("NFC").toLowerCase().replace(/\s+/g, " ").trim();
const ymd = (d) => (/^\d{8}$/.test(d) ? d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8) : d);
const fyOf = (d) => { const y = +d.slice(0, 4), m = +d.slice(4, 6); const s = m >= 4 ? y : y - 1; return [s + "0401", s + 1 + "0331"]; };

// the voucher numbers the entries carry, looked for in FinCom's copy: Map("type|number" -> {date, party, tag}) | null
export async function numbersTaken(co, vouchers, rpc) {
  const want = [];
  for (const v of vouchers) {
    const x = String(v.xml || ""), no = (/<VOUCHERNUMBER>([^<]*)<\/VOUCHERNUMBER>/.exec(x) || [])[1], d = (/<DATE>(\d{8})<\/DATE>/.exec(x) || [])[1];
    const t = (/^\s*<VOUCHER\b[^>]*\bVCHTYPE="([^"]*)"/.exec(x) || /<VOUCHERTYPENAME>([^<]*)</.exec(x) || [])[1];
    if (no && no.trim() && d && t) want.push({ type: t.replace(/&amp;/g, "&"), number: no.replace(/&amp;/g, "&").trim(), date: d });
  }
  if (!want.length) return new Map();
  if (typeof rpc !== "function") return null;
  const tagOf = (n) => ((/TDSDesk:([A-Za-z0-9._-]+)/.exec(String(n || "")) || [])[1] || "");
  const put = (m, r) => m.set(lc(r.type) + "|" + lc(r.number), { date: String(r.date || "").replace(/-/g, ""), party: r.party || "", tag: r.tag || tagOf(r.narration) });
  try {
    const rows = await rpc("tally_voucher_numbers_taken", { p_client: co.id, p_pairs: want.slice(0, 5000) });
    if (Array.isArray(rows)) { const m = new Map(); rows.forEach((r) => r && !/^yes$/i.test(String(r.cancelled || "")) && !/^yes$/i.test(String(r.optional || "")) && put(m, r)); return m; }
  } catch (e) { if (!/42883|PGRST202|tally_voucher_numbers_taken|does not exist|schema cache/i.test(String((e && e.message) || e))) return null; }
  // a cloud without 245: the entries' own dates and 7 days either side, inside their year (at most 45 days in all); a
  // number used further away is not judged (m.partial)
  const ds = want.map((w) => w.date).sort(), fy = fyOf(ds[0]), shift = (d, n) => new Date(Date.parse(ymd(d)) + n * 86400000).toISOString().slice(0, 10).replace(/-/g, "");
  let from = shift(ds[0], -7), to = shift(ds[ds.length - 1], 7);
  if (fyOf(ds[ds.length - 1])[0] !== fy[0]) return null;
  if (from < fy[0]) from = fy[0];
  if (to > fy[1]) to = fy[1];
  if ((Date.parse(ymd(to)) - Date.parse(ymd(from))) / 86400000 > 45) return null;
  try {
    const rows = await rpc("tally_vouchers_in", { p_client: co.id, p_from: ymd(from), p_to: ymd(to), p_ledger: null, p_types: Array.from(new Set(want.map((w) => w.type))) });
    const m = new Map(); [].concat(rows || []).forEach((r) => r && !/^yes$/i.test(String(r.cancelled || "")) && !/^yes$/i.test(String(r.optional || "")) && r.number && put(m, r));
    m.partial = true;
    return m;
  } catch (e) { return null; }
}

// the facts of one client, from what the page holds
function factsOf(co, payload) {
  const cid = co.id, f = { company: payload.company || co.postTo || co.tallyName || "", noNumberAll: co.vchNumbering === "tally" };
  try { f.ledgers = Ledgers.list(cid); } catch (e) { f.ledgers = null; }
  // (the books' first day is Tally's BOOKSFROM, which Bridge.post checks from the bridge's own company list; FinCom's book
  // start, tally_books.from_date, is NOT it: staging's Tally took entries of Feb-2026 into a company FinCom's book starts in
  // Apr-2026, so it is never used to hold an entry)
  try {
    const b = S.books, p = b && b.cid === cid && typeof Payroll === "object" ? Payroll.data() : null;
    const emps = p && (p.employees || []).filter((e) => e && e.name && !e.group && !e.gone).map((e) => e.name);
    f.employees = emps && emps.length ? emps : null;
    const heads = p && Object.keys(p.heads || {});
    f.payHeads = heads && heads.length ? heads : null;
  } catch (e) { /* not judged */ }
  try {
    const rows = typeof PostReg === "object" && PostReg.by[cid] ? PostReg.by[cid].rows || [] : [];
    const res = [];
    (typeof CloudJobs === "object" ? CloudJobs.list || [] : []).forEach((j) => { if (j && j.client_id === cid) [].concat(j.results || []).forEach((r) => r && r.numberMethod && res.push({ vchType: r.vchType, numberMethod: r.numberMethod, at: j.updated_at || j.created_at })); });
    const seen = numberingSeen(rows, res);
    // a person's own word for the client (co.vchMethods: {type: "tally" | "manual"}, e.g. "Tally numbers Payment by
    // itself"), else what FinCom saw
    const said = co.vchMethods && typeof co.vchMethods === "object" ? new Map(Object.entries(co.vchMethods).map(([k, v]) => [lc(k), String(v || "")])) : null;
    f.numbering = (t) => (said && said.get(lc(t))) || seen(t);
  } catch (e) { f.numbering = () => ""; }
  return f;
}

// the bridge that would post (the cloud's target, or this computer's), and the firm's others
// (the firm's computers as FinCom's cloud lists them: read once if this page never read them, at most 3 s; nothing known
// at all -> null: the gate cannot tell, and the posting goes as before, said in last.unknown)
async function bridgesFor(co, viaCloud) {
  const label = (r) => { try { return pcCap(tallyPcLabel(r.device)); } catch (e) { return "the Tally computer"; } };
  if (!viaCloud) return { current: typeof Bridge === "object" && Bridge.st && Bridge.st.version ? { id: "local", version: Bridge.st.version, label: "this computer" } : null, others: [] };
  try {
    if (TCloud.pane && !TCloud.pane.onceAt && !(TCloud.pane.devices || []).length && typeof TCloud.refreshPane === "function")
      await Promise.race([TCloud.refreshPane({ soon: true }).catch(() => null), new Promise((r) => setTimeout(r, 3000))]);
  } catch (e) { /* as known */ }
  try {
    const company = TCloud.companyOf(co.id), cur = TCloud.postThrough(co), owner = typeof postOwner === "function" && postOwner();
    const others = TCloud.postTargets().map((r) => ({ id: r.id, version: r.version, label: label(r), online: !!r.online, open: TCloud.hasOpen(r, company), may: owner || TCloud.isOwn(r), device: r.device && r.device.id }));
    return { current: cur ? { id: cur.id, version: cur.version, label: label(cur) } : null, others };
  } catch (e) { return { current: null, others: [] }; }
}
let setupHref = null;
async function setupLinkOf() {
  if (setupHref !== null) return setupHref;
  try { const r = await fetch("assets/bridge-go/latest.json", { cache: "no-store" }); const m = r && r.ok ? await r.json() : null; setupHref = m && m.setup && m.setup.url ? String(m.setup.url) : ""; } catch (e) { setupHref = ""; }
  return setupHref;
}

// payload in, payload out; held entries pushed to refused. payload.target: another computer's bridge takes the posting
export async function run(payload, co, refused, viaCloud) {
  if (!co || !(payload.vouchers || []).length) return payload;
  // the posting register not read on this page yet (a posting made from elsewhere): read once, at most 3 s
  try { if (typeof PostReg === "object" && !PostReg.by[co.id] && typeof PostReg.load === "function" && /<VOUCHER\b/.test(String((payload.vouchers[0] || {}).xml || "")) && !/<VOUCHERNUMBER>/.test(String(payload.vouchers[0].xml)))
    await Promise.race([PostReg.load(co.id).catch(() => null), new Promise((r) => setTimeout(r, 3000))]); } catch (e) { /* as known */ }
  const f = factsOf(co, payload);
  f.taken = await numbersTaken(co, payload.vouchers, typeof TCloud === "object" && TCloud.rpc ? (n, a) => TCloud.rpc(n, a) : null);
  const r = gate(payload, f);
  last = r;
  if (Array.isArray(refused)) refused.push(...r.results);
  let out = r.payload;
  if (r.needs.size) {
    const br = await bridgesFor(co, viaCloud), need = MANUAL_NEEDS;
    const why = Array.from(new Set(Array.from(r.needs.values()).map((n) => n.why))).slice(0, 2).join("; ");
    const go = !br.current && !br.others.length ? { via: "current", unknown: true } : route({ need, current: br.current, others: br.others, href: await setupLinkOf(), why });
    if (go.unknown) r.needs.forEach((n, id) => r.unknown.set(id, (r.unknown.get(id) || []).concat("the posting bridge's version")));
    else if (go.wait) {
      const ids = new Set(r.needs.keys());
      ids.forEach((id) => (refused || []).push({ id, ok: false, held: true, sub: "needs_bridge", message: go.wait }));
      out = Object.assign({}, out, { vouchers: out.vouchers.filter((v) => !ids.has(v.id)) });
    } else if (go.via !== "current") {
      out = Object.assign({}, out, { target: go.via });
      if (typeof toast === "function") toast("Sent through FinCom Bridge on " + (go.label || "another computer of the firm") + ": it numbers voucher types Tally numbers by hand (needs " + need + ").");
    }
  }
  if (r.fixed.length && typeof console === "object") console.log("zero-exceptions: fixed before sending", r.fixed.length, "in", r.ms, "ms");
  return out;
}
export { atLeast };
