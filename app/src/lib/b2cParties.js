// The party ledgers the B2C summary switches are offered for, worked out only by the screens that show them (taken out
// of GSTR in src/js/12 by next-gst-fixhere, so the program every page loads does not grow; nothing in the GST figures
// reads them):
//   - b2cSumParties: the parties with B2C summaries among their sales (the party ledger's switch, or a sale marked or
//     numbered as a range): GST › What to fix offers their credit and debit notes "This adjusts B2C summaries";
//   - b2cParties: the party ledgers of sales with no GSTIN (the Ledgers tab offers them the switch); next-fix-b2cs-gstin:
//     and those with a GSTIN (a payment gateway's) with a sale that is a B2C summary by its own rule (a range, or marked).
/* global Books, GSTR */
export function b2cSumParties(b) {
  const fx = b.gstPosFix || {}, m = b.map || {}, out = new Set(Object.keys(m).filter((k) => m[k] && m[k].b2cSum));
  (b.vouchers || []).forEach((v) => {
    if (!v.party || v.cancel || out.has(v.party) || !Books.isSale(v) || /NOTE/i.test(v.type)) return;
    const f = (fx[v.id] || {}).b2cs; if (f && typeof f === "object" ? f.on : GSTR.noRange(v.no || v.ref)) out.add(v.party);
  });
  return out;
}
export function b2cParties(b) {
  const g = b.gstins || {}, fx = b.gstPosFix || {}, out = new Set();
  (b.vouchers || []).forEach((v) => {
    if (!v.party || v.cancel || out.has(v.party) || !Books.isSale(v)) return;
    if ((!v.gstin && !g[v.party]) || ((fx[v.id] || {}).b2cs || {}).on || GSTR.noRange(v.no || v.ref)) out.add(v.party);
  });
  return out;
}
