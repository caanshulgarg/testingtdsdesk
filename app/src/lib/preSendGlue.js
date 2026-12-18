// The check before anything goes to Tally, wired to the page (next-no-exceptions): Bridge.post (src/js/24) asks
// globalThis.FCPreSend, which loads this file on the first posting (its own chunk: nothing added to the first file but
// the stub in bridgeOff.js). FinCom's copy of the client's Tally ledgers (Ledgers, src/js/58), read again from FinCom's
// cloud only when something is missing and the cloud's list changed (Ledgers.load cloudOnly: never a read of Tally),
// Tally's payroll employees when the books hold them, and the LEDGER master FinCom already sends (ledgerMasterXml).
/* global Ledgers, ledgerMasterXml, S */
import { preSend, createdWords } from "./preSend.js";
import { groupGuess } from "./tallyLacks.js";
export { postReason } from "./postReasons.js";
export let last = null;   // the last check: {mapped, created, results, ms} (tests, the posting's note)
const employeesOf = (cid) => { try { const b = S.books, p = b && b.cid === cid && b.payroll; return p && Array.isArray(p.employees) ? p.employees.filter((e) => e && e.name && !e.group && !e.gone) : null; } catch (e) { return null; } };
export async function run(payload, co, refused) {
  if (!co || typeof Ledgers !== "object") return payload;
  const cid = co.id, emp = /<EMPLOYEENAME>/.test(JSON.stringify(payload.vouchers || [])) ? employeesOf(cid) : null;
  const r = await preSend(payload, { ledgers: Ledgers.list(cid), employees: emp,
    refresh: async () => { await Ledgers.load(cid, { cloudOnly: true }); return Ledgers.list(cid); },
    masterXml: typeof ledgerMasterXml === "function" ? ledgerMasterXml : null, groupGuess });
  last = r; r.note = createdWords(r.created);
  if (Array.isArray(refused)) refused.push(...r.results);
  return r.payload;
}
