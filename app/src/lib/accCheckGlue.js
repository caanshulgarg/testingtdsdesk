// The accuracy checks before posting (lib/accCheck.js) wired to the page (next-accuracy-checks): Bridge.post (src/js/24)
// asks globalThis.FCAccCheck after the ledger check and the zero-exceptions gate; this file loads on the first posting (its
// own chunk: the first files carry only the stub in bridgeOff.js). Every fact is what the page already holds: FinCom's
// entries (bills, sales invoices), its copy of the client's Tally ledgers (Ledgers), the client's Tally books when they are
// open or already read (ClosedP.booksOf: the same read the closed-period question makes, never a Tally request) and the
// TDS rules (rules()). A hold is asked once at the press: Hold (default), the fix where there is one, or Post anyway
// (owners only, written to the firm's activity log). Warnings: one line on the page. Nothing held silently.
/* global S, Ledgers, ClosedP, TDSTally, rules, CO, D, askConfirm, esc, toast, postOwner, auditEvent */
import { check, swapHeads, fyOf, refKey, taxKind } from "./accCheck.js";
import { nameKey } from "./preSend.js";
import { addPostReasonsFirst, reasonText } from "../../../server/_shared/postreasons.js";
export let last = null;

export const WORDS = "Not sent (check before posting): ";
addPostReasonsFirst([
  { sub: "acc_check", main: "refused", src: "^Not sent \\(check before posting\\): ", words: (m, x) => reasonText(x).replace(/^Not sent \(check before posting\): /, ""), fix: "Correct the entry as it says (or, an owner, post it anyway), then post again. Nothing was sent to Tally.", action: "edit_entry" },
]);

const low = (x) => String(x == null ? "" : x).normalize("NFC").toLowerCase().trim();
const OLD = (s) => String(s || "").toUpperCase().replace(/[\s-]/g, "");
const panKind = (p) => (/^[A-Z]{3}[PH][A-Z][0-9]{4}[A-Z]$/.test(p) ? "ind" : /^[A-Z]{5}[0-9]{4}[A-Z]$/.test(p) ? "oth" : "");

// the facts of a posting, from what the page holds
export async function factsOf(co, payload) {
  const cid = co.id, led = new Map();
  try { (Ledgers.list(cid) || []).forEach((l) => l && l.name && led.set(low(l.name), l)); } catch (e) { /* none: names only */ }
  const info = (n) => led.get(low(n)) || null;
  const ents = (((S.data || {})[cid] || {}).entries) || {}, sales = S.sales && S.sales.cid === cid ? S.sales.list || [] : [];
  let rl = []; try { rl = typeof rules === "function" ? rules() : []; } catch (e) { rl = []; }
  const ruleBy = (sec) => { const hit = rl.filter((r) => r && OLD(r.old) === sec); if (!hit.length) return null;
    // one old section can be several payments (194J: professional 10%, technical 2%): the lowest rate, so a hold is certain
    return { rateInd: Math.min(...hit.map((r) => +r.rateInd || 0)), rateOth: Math.min(...hit.map((r) => +r.rateOth || 0)), single: Math.max(...hit.map((r) => +r.single || 0)), limit: Math.max(...hit.map((r) => +r.limit || 0)) }; };
  const entryOf = (id) => {
    const e = ents[id];
    if (e && e.x) {
      const r = e.natureId && e.natureId !== "none" ? rl.find((z) => z.id === e.natureId) : null, pan = String(e.x.vendorPan || String(e.x.vendorGstin || "").slice(2, 12) || "").toUpperCase();
      return { items: (e.x.items || []).map((i) => ({ hsn: i.hsn || "", rate: i.gstRate })), partyGstin: e.x.vendorGstin || "", natureSection: r ? OLD(r.old) : "", tdsByFinCom: !!e.snapshot, panKind: panKind(pan) };
    }
    const v = sales.find((s) => s && String(s.id) === String(id));
    return v && v.x ? { items: (v.x.items || []).map((i) => ({ hsn: i.hsn || "", rate: i.gstRate })), partyGstin: v.x.customerGstin || "" } : null;
  };
  // the client's Tally books, as already read (the closed-period question reads the same, once a minute at most)
  let b = null; try { b = typeof ClosedP === "object" && ClosedP.booksOf ? await ClosedP.booksOf(co) : null; } catch (e) { b = null; }
  const vs = (b && Array.isArray(b.vouchers) && b.vouchers) || [];
  const hsnRate = new Map(), billsSeen = new Map(), paid = new Map(), cnt = new Map();
  for (const v of vs) {
    if (!v || v.cancel || v.opt) continue;
    const tg = (String(v.narr || "").match(/TDSDesk:([A-Za-z0-9._-]+)/) || [])[1] || "";
    for (const l of v.ent || []) {
      const h = String(l.h || "").replace(/\D/g, "").slice(0, 4);
      if (h && l.gr != null) { const k = h + "|" + l.gr; cnt.set(k, (cnt.get(k) || 0) + 1); }
      // the year's credits to a party (its bills), for the TDS limits
      if (v.party && low(l.l) === low(v.party) && l.a > 0) { const k = low(v.party) + "|" + fyOf(v.date); paid.set(k, (paid.get(k) || 0) + Math.round(l.a * 100)); }
    }
    if (/purchase|debit note/i.test(v.type || "") && refKey(v.ref)) {
      const g = String(v.gstin || (info(v.party) || {}).gstin || "").toUpperCase(), k = (g || nameKey(v.party)) + "|" + fyOf(v.date) + "|" + refKey(v.ref);
      if (!billsSeen.has(k)) billsSeen.set(k, { tag: tg, words: "in Tally (" + [v.type, v.no, v.date ? v.date.slice(6, 8) + "-" + v.date.slice(4, 6) + "-" + v.date.slice(0, 4) : ""].filter(Boolean).join(" ") + ")" });
    }
  }
  cnt.forEach((n, k) => { const [h, r] = k.split("|"), o = hsnRate.get(h); if (!o || n > o.n) hsnRate.set(h, { rate: +r, n }); });
  // FinCom's other bills of the year (approved or posted; never one marked "not a duplicate", deleted or a duplicate)
  Object.values(ents).forEach((o) => {
    if (!o || !o.x || !refKey(o.x.invoiceNo) || o.notDuplicate || ["deleted", "duplicate", "draft"].includes(o.status)) return;
    const d = String(o.x.invoiceDate || "").replace(/-/g, ""), k = (String(o.x.vendorGstin || "").toUpperCase() || nameKey(o.partyLedger || o.x.vendorName)) + "|" + fyOf(d) + "|" + refKey(o.x.invoiceNo);
    if (!billsSeen.has(k)) billsSeen.set(k, { id: o.id, tag: o.id, words: "in FinCom (" + (o.x.vendorName || "a bill") + ", " + (o.x.invoiceDate || "") + ")" });
  });
  const g = co.gst || {}, tl = {};
  ["igst", "cgst", "sgst"].forEach((k) => { const n = g[k], l = n && info(n); if (l && taxKind(l.name, l) === k) tl[k] = l.name; });
  return { clientGstin: String(co.gstin || "").toUpperCase(), ledgerInfo: info, entryOf, rule: ruleBy, hsnRate, billsSeen, taxLedgers: tl,
    sectionOfNature: typeof TDSTally === "object" && TDSTally.sectionOf ? (n) => TDSTally.sectionOf(n) : null,
    yearPaid: vs.length ? (party, date) => paid.get(low(party) + "|" + fyOf(date)) || 0 : null };
}

// the one question at the press: each held entry, Hold / the fix / Post anyway (owners). -> Map(id -> "hold" | "fix" | "post")
async function ask(holds, payload) {
  const own = typeof postOwner === "function" && postOwner(), e = typeof esc === "function" ? esc : (t) => String(t);
  if (typeof askConfirm !== "function") return new Map();
  const no = (id) => { const v = (payload.vouchers || []).find((x) => x.id === id), m = String((v && v.xml) || "").match(/<VOUCHERNUMBER>([^<]*)</); return m ? "no. " + m[1] : ""; };
  const by = new Map(); holds.forEach((h) => (by.get(h.id) || by.set(h.id, []).get(h.id)).push(h));
  const ids = Array.from(by.keys());
  const opt = (v, t, on) => '<option value="' + v + '"' + (on ? " selected" : "") + ">" + e(t) + "</option>";
  const r = await askConfirm({ title: "Check before posting: " + ids.length + (ids.length === 1 ? " entry needs" : " entries need") + " a look", ok: "Go on", wide: true,
    body: '<div data-acc-holds="' + ids.length + '">' + ids.map((id, i) => { const hs = by.get(id), fx = hs.find((h) => h.fix);
      return '<div class="acc-hold" data-acc-sub="' + e(hs[0].sub) + '" style="margin:0 0 10px"><p style="margin:0 0 4px"><b>' + e(no(id) || "Entry " + id) + "</b>: " + hs.map((h) => e(h.words) + ' <span class="note">' + e(h.todo) + "</span>").join(" ") + "</p>" +
        '<select data-acc-pick="' + i + '">' + opt("hold", "Hold it (nothing is sent)", true) + (fx ? opt("fix", fx.fix.label + " and post", false) : "") + (own ? opt("post", "Post anyway (written to the activity log)", false) : "") + "</select></div>"; }).join("") +
      (own ? "" : '<p class="note" data-acc-owner-only="">Only an owner can post an entry anyway.</p>') + "</div>",
    read: () => ids.map((id, i) => { const el = document.querySelector('#confirmBox [data-acc-pick="' + i + '"]'); return (el && el.value) || "hold"; }) });
  const out = new Map();
  if (r && r.ok) ids.forEach((id, i) => out.set(id, (r.data || [])[i] || "hold"));
  return out;
}

export async function run(payload, co, refused) {
  if (!co || !(payload.vouchers || []).length) return payload;
  const f = await factsOf(co, payload), r = check(payload.vouchers, f);
  last = Object.assign({ facts: f }, r);
  if (r.warns.length && typeof toast === "function") toast(r.warns.length + " entr" + (r.warns.length === 1 ? "y" : "ies") + " sent with a note: " + r.warns[0].words);
  if (!r.holds.length) return payload;
  const pick = await ask(r.holds, payload), held = new Set(), fixed = new Map(), anyway = [];
  const by = new Map(); r.holds.forEach((h) => (by.get(h.id) || by.set(h.id, []).get(h.id)).push(h));
  by.forEach((hs, id) => {
    const p = pick.get(id) || "hold", fx = hs.find((h) => h.fix);
    // the fix mends only its own check: any other hold on the entry still holds it unless posted anyway
    if (p === "fix" && fx && hs.every((h) => h.fix)) fixed.set(id, fx.fix);
    else if (p === "post" && typeof postOwner === "function" && postOwner()) anyway.push({ id, subs: hs.map((h) => h.sub) });
    else { held.add(id); refused.push({ id, ok: false, held: true, gate: true, sub: "acc_check", accSub: hs[0].sub, message: WORDS + hs.map((h) => h.words + " " + h.todo).join(" ") }); }
  });
  if (anyway.length && typeof auditEvent === "function") try { auditEvent("post_anyway_check", JSON.stringify({ company: payload.company, entries: anyway.slice(0, 20) }), co.id); } catch (e) { /* the posting goes on */ }
  return Object.assign({}, payload, { vouchers: payload.vouchers.filter((v) => !held.has(v.id)).map((v) => (fixed.has(v.id) ? Object.assign({}, v, { xml: swapHeads(v.xml, fixed.get(v.id), f.taxLedgers, f.ledgerInfo) }) : v)) });
}
