/* @react-lazy: begin 99-pending-suppliers.js (the React app loads this file with Deductees and Client setup only: app/src/screens/Parties.jsx, Settings.jsx; build.py react_parts) */
/* ================================================================== */
/* The bill desk's waiting bills' new suppliers                        */
/* ================================================================== */
// Moved here whole from src/js/99-bill-suppliers.js (next-fix-audit-all: the app's first file, which that file is in, at
// its size budget, tests/run_legacy_room.py). Only Deductees (screens/Parties.jsx) and Client setup (screens/Settings.jsx)
// call these, and both screens' files import this one, so they are here whenever they are called.
// Suppliers on bills still waiting for review, not yet in the supplier list (review item 8): shown in Client setup as
// "new, not yet approved" so PAN, payment type and amounts credited earlier can be filled before the first approval
// (which is what makes the yearly limit right on that first bill).
// next-fix-freezes-6 (Client setup › Company with 750 new suppliers: 7-12 s a drawing at a 4x slower CPU): each supplier's
// Tally ledger (supplierInTally) went through every ledger's GSTIN and PAN and made the set of every ledger name again;
// the books' ledgers are keyed once a call here (supplierTallyIndex), each supplier then a few lookups, the same answers
// (the first ledger in the same order). Nothing is kept past the call; supplierInTally uses it only while S.books is the
// books it was made from
function supplierTallyIndex(){
  const b = S.books || {}, info = b.ledInfo || {}, ix = {books: S.books, g: new Map(), gi: new Map(), p: new Map(), k: new Map()};
  const first = (m, k, v) => { if (!m.has(k)) m.set(k, v); };
  Object.entries(b.gstins || {}).forEach(([n, g]) => first(ix.g, String(g).toUpperCase(), n));
  Object.entries(info).forEach(([n, m]) => { first(ix.gi, String((m && m.gstin) || "").toUpperCase(), n); first(ix.p, String((m && m.pan) || "").toUpperCase(), n); });
  new Set([].concat(Object.keys(info), Object.keys(b.gstins || {}), Object.keys(b.map || {}), Object.keys((b.tb || {}).led || {})))
    .forEach(l => first(ix.k, typeof ledgerKey === "function" ? ledgerKey(l) : l.toLowerCase(), l));
  return ix;
}
function pendingSuppliers(cid){
  cid = cid || S.coId;
  const out = new Map();
  let tix = null;
  Object.values(D(cid).entries || {}).forEach(e => {
    if (e.status !== "draft" || !e.x || !String(e.x.vendorName || "").trim() || findParty(e.x, cid)) return;
    const pan = effectivePan(e.x), key = pan ? "pan:" + pan : "name:" + norm(e.x.vendorName);
    const k = out.get(key) || {key, name: e.x.vendorName, pan: pan || "", gstin: e.x.vendorGstin || "", natureId: e.natureId || "", ledgerName: e.partyLedger || "", tally: supplierInTally(e.x, tix || (tix = supplierTallyIndex())), bills: 0, total: 0};
    k.bills++; k.total = r2(k.total + num(e.x.total));
    out.set(key, k);
  });
  return Array.from(out.values()).sort((a, b) => a.name.localeCompare(b.name));
}
// save a supplier from a waiting bill into the list (the same shape approval makes)
function addPendingSupplier(key, cid){
  cid = cid || S.coId;
  const k = pendingSuppliers(cid).find(p => p.key === key);
  if (!k) return null;
  const id = k.pan ? "p-" + k.pan : "p-" + slug(k.name) + "-" + Date.now().toString(36);
  const party = {id, name: k.name, pan: k.pan, gstin: k.gstin, ledgerName: k.ledgerName, natureDefault: k.natureId && k.natureId !== "none" ? k.natureId : "", expenseLedger: "", ldcRate: "", ldcValidTo: "", ytd: {}};
  // the ledger of a bill still waiting is FinCom's guess until a person confirms it (Suppliers) or approves a bill
  if (k.ledgerName && typeof partyChoiceSet === "function") partyChoiceSet(party, k.ledgerName, "guessed");
  D(cid).parties[id] = party;
  Store.saveParty(cid, party);
  return party;
}
if (typeof globalThis === "object") Object.assign(globalThis, {pendingSuppliers, addPendingSupplier, supplierTallyIndex});
/* @react-lazy: end */
