// next-fix-audit-bank (22-Nov-2026): the bank lines' checks (src/js/22-bank-guards.js, marked @react-lazy): kept out of
// legacy.js (its size budget, tests/run_stability.py) and loaded with the first file, since a posting, a client's bank
// page opened from anywhere and an upload from the inbox or the assistant all use them
import "../../../src/js/22-bank-guards.js";
// next-fix-bank-salary: a payment of salary matched to the client's payroll (src/js/22-bank-salary.js, marked @react-lazy):
// its own file (the first file is at its budget), fetched once by the one loader, bankSalaryReady (true when in, false
// when it could not be fetched). bankSalaryWant(wait), what suggestAll (src/js/22) asks first: the file fetched, then its
// own bankSalWant (the client's books opened, and the lines suggested again when what was missing comes)
// A failed fetch is tried again at most once a minute, and three times a session. A caller awaits the file at most 3 s
// (src/js/22): one that came later is taken as not awaited (wait false), so the lines are suggested again when it comes
let salP = null, salFail = 0, salAt = 0;
const salReady = () => salP || (salFail >= 3 || Date.now() - salAt < 60000 ? Promise.resolve(false)
  : (salP = import("../../../src/js/22-bank-salary.js").then(() => true, () => { salP = null; salFail++; salAt = Date.now(); return false; })));
globalThis.bankSalaryReady = salReady;
globalThis.bankSalaryWant = (wait) => { const had = typeof bankSalaryMatch === "function", t = Date.now(); return salReady().then((ok) => ok && bankSalWant(wait && Date.now() - t < 2900, had)); };
