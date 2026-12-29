// node tests/run_nightchecks_large.mjs - a large client's night (next-fix-night-mem-1229): Leads Brand Connect (11,606
// entries, 1,096 bank lines with no bill) went over the edge function's limit every night (546 WORKER_RESOURCE_LIMIT):
// each bank line looked through every entry of the books, twice. Made-up books only, built from a fixed seed:
//   1. the answers are the same as before the change (the whole run's output, hashed; the hash taken with the old code)
//   2. the books' entries are looked through once a run, not once per bank line (books.isSale counted)
import { createHash } from "node:crypto";
import { run } from "../server/_shared/nightchecks.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; if (!c) { fails++; console.log("  FAIL " + w); } else if (process.env.VERBOSE) console.log("  ok   " + w); };

let seed = 7;
const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648, pick = (xs) => xs[Math.floor(rnd() * xs.length)];
const TODAY = "20261122", d = (m, day) => "2026" + String(m).padStart(2, "0") + String(day).padStart(2, "0"), iso = (s) => s.slice(0, 4) + "-" + s.slice(4, 6) + "-" + s.slice(6, 8);
const CRED = ["Alpha Paper Mart", "Beta Steel Co", "Gamma Packaging", "Delta Freight", "Sample Hardware"], DEBT = ["Sample Retail", "Omega Stores", "Kappa Mart", "Zeta Bazaar"];
const under = { "HDFC Bank": "Bank Accounts", "Purchase": "Purchase Accounts", "Sales": "Sales Accounts", "Car Loan": "Secured Loans", "Rent": "Indirect Expenses" };
CRED.forEach((c) => { under[c] = "Sundry Creditors"; }); DEBT.forEach((c) => { under[c] = "Sundry Debtors"; });
const groups = { "Bank Accounts": "Current Assets", "Sundry Creditors": "Current Liabilities", "Sundry Debtors": "Current Assets", "Indirect Expenses": "", "Secured Loans": "Loans (Liability)" };
const AMTS = [12500, 26500, 48000, 99000, 150000, 7800.5];
const vs = [];
let id = 0;
const V = (date, type, ent, party) => vs.push({ id: "v" + (++id), date, type, no: String(id), ref: "", party, narr: "entry", ent: ent.map(([l, a]) => ({ l, a })) });
for (let i = 0; i < 3000; i++) {
  const m = 4 + Math.floor(rnd() * 7), day = 1 + Math.floor(rnd() * 28), a = pick(AMTS), k = rnd();
  if (k < 0.35) { const p = pick(CRED); V(d(m, day), "Purchase", [["Purchase", -a], [p, a]], p); }
  else if (k < 0.7) { const p = pick(DEBT); V(d(m, day), "Sales", [[p, -a], ["Sales", a]], p); }
  else if (k < 0.85) { const p = pick(CRED); V(d(m, day), "Payment", [[p, -a], ["HDFC Bank", a]], p); }
  else { const p = pick(DEBT); V(d(m, day), "Receipt", [["HDFC Bank", -a], [p, a]], p); }
}
for (let m = 6; m <= 10; m++) V(d(m, 5), "Payment", [["Car Loan", -23456], ["HDFC Bank", 23456]], "Car Loan");   // an EMI
const rows = [];
for (let i = 0; i < 400; i++) {
  const out = rnd() < 0.5, p = out ? pick(CRED) : pick(DEBT), a = rnd() < 0.2 ? 23456 : pick(AMTS) + (rnd() < 0.2 ? 3 : 0), named = rnd();
  const narr = named < 0.4 ? "UPI/" + p.toUpperCase() + "/" + i : named < 0.7 ? "NEFT " + p.split(" ")[0].toUpperCase() + " PAYMENT " + i : "IMPS/" + i;
  rows.push({ id: "r" + i, acct: "a1", sid: "s1", date: iso(d(11, 1 + (i % 20))), narr, debit: out ? a : 0, credit: out ? 0 : a, ledger: "", state: "attention", dec: named < 0.4 ? { name: p.toUpperCase(), mode: "UPI" } : undefined });
}
let saleCalls = 0;
const isSale = (v) => { saleCalls++; return /SALES?\b|CREDIT NOTE/i.test(v.type) && !/PURCHASE/i.test(v.type); };
const isPurchase = (v) => /PURCHASE|DEBIT NOTE/i.test(v.type);
const inp = { today: TODAY, books: { vouchers: vs, under, groups, map: {}, gstin: {}, isSale, isPurchase }, ledgers: Object.keys(under), bills: [], twob: [], bank: { accounts: [{ id: "a1", ledger: "HDFC Bank", name: "HDFC", last4: "2231" }], rows },
  rules: [], prior: [], ledgersFor: {}, salary: [], challans: [], open: {} };

const t0 = Date.now(), r = run(inp), ms = Date.now() - t0;
const bankF = r.findings.filter((f) => f.kind === "bank_no_bill"), st = {};
bankF.forEach((f) => { st[f.state] = (st[f.state] || 0) + 1; });
const emi = bankF.filter((f) => (f.evidence || []).concat(f.candidates || []).some((c) => /^emi:/.test(c.ref))).length;
if (process.env.VERBOSE) console.log("  " + vs.length + " entries, " + bankF.length + " bank lines, states " + JSON.stringify(st) + ", EMI " + emi + ", isSale calls " + saleCalls + ", " + ms + " ms");
ok(bankF.length >= 300 && st.resolved > 0 && st.you > 0 && st.ask > 0 && emi > 0, "the made-up client has bank lines of every kind (resolved, needs you, ask, an EMI)");
// taken with the code before the change (origin/staging-next c67bfe908): the same findings and entries, to the character
const HASH = "77ac802a3421d2db";
// (next-asks-norepeat-1229) the group fields each finding now carries (fp, pk, gk, gn, gtext) left out: every state,
// evidence, candidate and entry is still the same to the character
const NEW = new Set(["fp", "pk", "gk", "gn", "gtext"]);
const got = createHash("sha256").update(JSON.stringify(r, (k, v) => (NEW.has(k) ? undefined : v))).digest("hex").slice(0, 16);
ok(got === HASH, "the same answers as before the change (got " + got + ")");
// the edge function's CPU limit is about 2 s a client: the night's checks of this client well inside it
ok(ms < 1500, "the checks of 3,005 entries and 400 bank lines in " + ms + " ms (under 1.5 s)");
ok(r.findings.filter((f) => f.state === "ask" && f.facts.gk).every((f) => f.facts.gn >= 1 && f.facts.gtext), "every question tonight has its group's key and words");
// before: every bank line asked isSale of every entry (400 x 3,005); now once per entry (and a little for the checks)
ok(saleCalls <= 5 * vs.length, "the entries looked through once a run, not once per bank line (isSale called " + saleCalls + " times for " + vs.length + " entries)");

console.log(fails ? fails + " of " + n + " failed" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
