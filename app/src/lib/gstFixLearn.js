// GST bulk fix (next-bulkfix-1229; the owner, 29-Dec-2026: "it should work even without sending to tally and our ml system
// should study this and don't show this type of mistake again"). The rules of GST › What to fix › "Tax type does not
// match the place of supply" bulk fix, kept apart from the screen (app/src/screens/gst/BulkFix.jsx) so they are tested
// alone (tests/run_gst_bulkfix.mjs). No globals: every input is passed in.
//   classify(row, voucher, o): what FinCom can do with one flagged invoice -
//     manual  the month's return filed, an e-invoice (IRN) made, a credit note too late (s.34(2)), or both IGST and
//             CGST + SGST on one invoice: never changed here, the reason said;
//     auto    the buyer's GSTIN gives the state: the place of supply is wrong (Tally's differs from the GSTIN's and the tax
//             fits the GSTIN's state) -> that state; else the tax is wrong -> IGST for another state, CGST + SGST for the
//             client's own (same total);
//     choice  no GSTIN: the state is only what Tally's place of supply says, so a person says which is wrong (one choice for
//             all ticked, per row if need be).
//   learnt(fixes, byId, party): the fixes people made before for the party (b.gstPosFix: tax, or a place of supply set over
//     Tally's), the commonest and how sure it is (Laplace: (n + 1) / (all + 2); 48 alike and none other is 98%).
//   gstLearntPos: the place of supply learnt for a party with no GSTIN, only at 98%+ and with the owner's GST switch on
//     (co.gstAutofix, off by default; not the bank's mlAutofill), for FinCom's own new sales (src/js/25 isInterState).
//   example(...): one labelled example for ml_examples (task gst_fix, migration 297): per client; the shared model never
//     reads it (server/ml-nightly/train.py reads only its own tasks).
export const SURE = 0.98;
const n = (x) => Number(x) || 0;
const r2 = (x) => Math.round(n(x) * 100) / 100;
export const stateOfGstin = (g) => { const s = String(g || "").toUpperCase(); return /^\d{2}[A-Z0-9]{13}$/.test(s) && !/^(97|99)/.test(s) ? s.slice(0, 2) : ""; };

// o: {own: the registration's state code, filed: the month's GSTR-1 or 3B filed, irn: the voucher's IRN, late: a late credit
// note, gstin: the buyer's GSTIN (the entry's or its ledger's), tally: Tally's place of supply as a code}
export function classify(r, o) {
  const i = Math.abs(n(r.igst)) > 0.005, cs = Math.abs(n(r.cgst)) + Math.abs(n(r.sgst)) > 0.005, own = String(o.own || "");
  const man = (why) => ({ cls: "manual", why });
  if (o.filed) return man("The return for this month is filed: correct it by an amendment in a later return.");
  if (o.irn) return man("E-invoice (IRN) already made: the IRP will not take a changed tax. Cancel the IRN (within 24 hours) or issue a credit note.");
  if (o.late) return man("Credit note issued after 30 November of the next year: re-enter it in Tally as a financial credit note.");
  if (i && cs) return man("Both IGST and CGST + SGST on one invoice: keep the one the states call for, in Tally.");
  if (!own || (!i && !cs)) return man("FinCom cannot tell the client's state for this invoice.");
  const gs = stateOfGstin(o.gstin), tp = String(o.tally || ""), fits = (st) => (cs ? st === own : st !== own);
  if (gs) {
    if (tp && tp !== gs && fits(gs)) return { cls: "auto", kind: "pos", pos: gs, over: tp };
    return { cls: "auto", kind: "tax", to: gs === own ? "cs" : "igst" };
  }
  // no GSTIN: the tax wrong (keep the place of supply), or the place of supply wrong (keep the tax: CGST + SGST means the
  // client's own state; IGST means another state, which a person picks)
  const pc = String(r.posCode || tp || "");
  return { cls: "choice", taxTo: pc === own ? "cs" : "igst", posTo: cs ? own : "", over: tp };
}

// the tax as a short line: "CGST 9% ₹76.20 + SGST 9% ₹76.20", "IGST 18% ₹152.40"
const inr = (v) => "₹" + r2(v).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const SLABS = [0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40];
export function taxText(t, rate) {
  // (the rate only when it is a GST rate: a tax that does not fit one is its own check)
  const I = n(t.igst), C = n(t.cgst), S = n(t.sgst), rt = SLABS.includes(n(rate)) ? n(rate) : 0;
  if (I > 0.005 && C + S <= 0.005) return "IGST " + (rt ? rt + "% " : "") + inr(I);
  if (C + S > 0.005 && I <= 0.005) return "CGST " + (rt ? rt / 2 + "% " : "") + inr(C) + " + SGST " + (rt ? rt / 2 + "% " : "") + inr(S);
  return (I ? "IGST " + inr(I) + " + " : "") + "CGST " + inr(C) + " + SGST " + inr(S);
}
// the tax after the fix, as the return will take it (gst3b.js GSTR.taxFix: the same total, the same split): to "cs" per
// rate line (parts, when given), halves on the absolute value, a line's odd paisa to CGST on the 1st, 3rd, ... odd line and
// to SGST on the 2nd, 4th, ...; the invoice is the sum of its lines
export function taxAfter(t, to, parts) {
  const tot = (x) => r2(n(x.igst) + n(x.cgst) + n(x.sgst));
  if (to === "igst") return { igst: tot(t), cgst: 0, sgst: 0 };
  let odd = 0;
  const sw = (a) => { const p = Math.round(Math.abs(a) * 100), h = Math.floor(p / 2), sg = a < 0 ? -1 : 1, big = ((h + (p % 2)) / 100) * sg || 0, small = (h / 100) * sg || 0;
    return p % 2 && odd++ % 2 ? [small, big] : [big, small]; };
  const L = parts && parts.length && Math.abs(parts.reduce((a, p) => a + tot(p), 0) - tot(t)) < 0.005 ? parts.map((p) => sw(tot(p))) : [sw(tot(t))];
  return { igst: 0, cgst: r2(L.reduce((a, x) => a + x[0], 0)), sgst: r2(L.reduce((a, x) => a + x[1], 0)) };
}

// what was fixed for one entry, as a key: "tax:igst", "tax:cs", "pos:27"; "" for none. FinCom's own (learnt) fixes are not
// people's and are never learnt from
export function fixKey(f) {
  if (!f || f.auto) return "";
  if (f.tax && /^(igst|cs)$/.test(f.tax.to) && !f.tax.auto) return "tax:" + f.tax.to;
  if (f.over && /^\d{2}$/.test(String(f.pos || ""))) return "pos:" + f.pos;
  return "";
}
export function learnt(fixes, byId, party) {
  if (!party) return null;
  const c = {};
  let all = 0;
  Object.keys(fixes || {}).forEach((id) => { const v = byId.get(id), k = fixKey(fixes[id]); if (!v || !k || v.party !== party) return; c[k] = (c[k] || 0) + 1; all++; });
  const top = Object.keys(c).sort((a, b) => c[b] - c[a])[0];
  return top ? { key: top, n: c[top], all, p: (c[top] + 1) / (all + 2) } : null;
}
// the learnt fix as this row's choice: "tax" or "pos" (with the state), or null when it does not fit the row
export function learntChoice(L, c) {
  if (!L || !c) return null;
  if (L.key.startsWith("tax:")) return (c.cls === "choice" ? c.taxTo : c.kind === "tax" ? c.to : "") === L.key.slice(4) ? { pick: "tax" } : null;
  const st = L.key.slice(4);
  if (c.cls === "choice") return !c.posTo || c.posTo === st ? { pick: "pos", pos: st } : null;
  return c.kind === "pos" && c.pos === st ? { pick: "pos", pos: st } : null;
}
// may FinCom apply it by itself: the owner's GST switch on (co.gstAutofix), 98% sure, it fits the row, and the entry's
// own record (f: b.gstPosFix[id]) does not say an automatic fix of it was undone (noAuto)
export const autoOk = (co, L, c, f) => !!(co && co.gstAutofix && L && L.p >= SURE && !(f && f.noAuto) && learntChoice(L, c));

// the place of supply learnt for a party with no GSTIN (prevention: FinCom's own new sales use it), only when sure
export function learntPos(fixes, byId, party, co) {
  const L = learnt(fixes, byId, party);
  return co && co.gstAutofix && L && L.p >= SURE && L.key.startsWith("pos:") ? L.key.slice(4) : "";
}

// one labelled example (ml_examples, migration 297: task gst_fix). label: what was done; suggested: what FinCom offered
export function example(o) {
  return {
    eid: o.eid, client_id: String(o.cid), task: "gst_fix", item_ref: "entry:" + o.id, event: o.event, label: o.label || null,
    suggested: o.suggested || null, suggested_by: o.by || "rule", suggested_p: o.p == null ? null : Math.round(o.p * 1e4) / 1e4, is_human: o.human !== false,
    decided_at: new Date().toISOString(), undoes: o.undoes || undefined,
    features: { party: String(o.party || "").slice(0, 80), gstin_state: o.gs || "", own: o.own || "", tally_pos: o.tally || "", charged: o.charged || "", b2b: !!o.gs, amt: r2(o.amt) },
  };
}
export const eid = (id) => "gf" + Date.now().toString(36) + Math.random().toString(36).slice(2, 7) + String(id || "").slice(-12);
