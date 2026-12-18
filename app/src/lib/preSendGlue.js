// The check before anything goes to Tally, wired to the page (next-no-exceptions): Bridge.post (src/js/24) asks
// globalThis.FCPreSend, which loads this file on the first posting (its own chunk: nothing added to the first file but
// the stub in bridgeOff.js). FinCom's copy of the client's Tally ledgers (Ledgers, src/js/58), read again from FinCom's
// cloud only when something is missing and the cloud's list changed (Ledgers.load cloudOnly: never a read of Tally),
// Tally's payroll employees when the books hold them, and the LEDGER master FinCom already sends (ledgerMasterXml).
/* global Ledgers, ledgerMasterXml, S */
import { preSend, createdWords, toxml } from "./preSend.js";
import { groupGuess } from "./tallyLacks.js";
export { postReason } from "./postReasons.js";
export let last = null;
/* global PostGate, toast */
export const lastResortWord = (n) => "FinCom made ledger " + n + " under Indirect Expenses; move it if needed.";
// the notes of the ledgers made as a last resort, and each voucher naming one carries its note (note: shown with the entry)
function lastResortNotes(r) {
  const lr = r.created.filter((c) => c.lastResort);
  if (!lr.length) return [];
  r.payload.vouchers = r.payload.vouchers.map((v) => { const ns = lr.filter((c) => S0(v.xml).includes(">" + toxml(c.name) + "<")); return ns.length ? Object.assign({}, v, { note: ns.map((c) => lastResortWord(c.name)).join(" ") }) : v; });
  return lr.map((c) => lastResortWord(c.name));
}
const S0 = (v) => (v == null ? "" : String(v));   // the last check: {mapped, created, results, ms} (tests, the posting's note)
const employeesOf = (cid) => { try { const b = S.books, p = b && b.cid === cid && b.payroll; return p && Array.isArray(p.employees) ? p.employees.filter((e) => e && e.name && !e.group && !e.gone) : null; } catch (e) { return null; } };
export async function run(payload, co, refused) {
  if (!co || typeof Ledgers !== "object") return payload;
  const cid = co.id, emp = /<EMPLOYEENAME>/.test(JSON.stringify(payload.vouchers || [])) ? employeesOf(cid) : null;
  const r = await preSend(payload, { ledgers: Ledgers.list(cid), employees: emp,
    refresh: async () => { await Ledgers.load(cid, { cloudOnly: true }); return Ledgers.list(cid); },
    masterXml: typeof ledgerMasterXml === "function" ? ledgerMasterXml : null, groupGuess });
  last = r; r.note = createdWords(r.created);
  if (Array.isArray(refused)) refused.push(...r.results);
  // (the owner, 18-Dec-2026: "we can create ledgers also, there should not be any ledger exist problem") a ledger this
  // check found truly missing is created in the same posting without the "Create and post" question: PostGate is told
  // they are approved (with any it already holds for this company); a master the page itself adds is still asked about
  if (r.created.length && typeof PostGate === "object" && PostGate.approve) {
    const a = PostGate.ok, held = a && Date.now() < a.until ? Array.from(a.names) : [];
    PostGate.approve(held.concat(r.created.map((c) => c.name)), payload.company);
  }
  // a ledger put under Indirect Expenses for want of anything better: said on the page, and kept on the entries naming it
  r.notes = lastResortNotes(r);
  if (r.notes.length && typeof toast === "function") toast(r.notes.join(" "));
  return r.payload;
}
