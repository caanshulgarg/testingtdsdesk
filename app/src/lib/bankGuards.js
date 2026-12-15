// next-fix-audit-bank (22-Nov-2026): the bank lines' checks (src/js/22-bank-guards.js, marked @react-lazy): kept out of
// legacy.js (its size budget, tests/run_stability.py) and loaded with the first file, since a posting, a client's bank
// page opened from anywhere and an upload from the inbox or the assistant all use them
import "../../../src/js/22-bank-guards.js";
// next-fix-bank-salary: a payment of salary matched to the client's payroll (src/js/22-bank-salary.js, marked @react-lazy):
// its own file (the first file is at its budget), fetched once by the one loader, bankSalaryReady (true when in, false
// when it could not be fetched). bankSalaryWant(wait), what suggestAll (src/js/22) asks first: the file fetched, then its
// own bankSalWant (the client's books opened, and the lines suggested again when what was missing comes)
let salP = null;
const salReady = () => salP || (salP = import("../../../src/js/22-bank-salary.js").then(() => true, () => { salP = null; return false; }));
globalThis.bankSalaryReady = salReady;
globalThis.bankSalaryWant = (wait) => { const had = typeof bankSalaryMatch === "function"; return salReady().then((ok) => ok && bankSalWant(wait, had)); };
