// node run_presend.mjs - the check before anything goes to Tally (app/src/lib/preSend.js, next-no-exceptions), made-up
// names only:
//   1. a name written differently (case, spaces, punctuation, &/and, M/s, Pvt Ltd/Private Limited, a renamed ledger's old
//      name, a short "SUSPENS") goes with Tally's exact name, and NEVER creates a near-same ledger;
//   2. two of Tally's ledgers alike: held back with both names, nothing guessed, nothing sent for it;
//   3. a ledger truly missing is created first in the same posting: Suspense A/c, the group its name tells, Sundry
//      Debtors / Creditors by the party's role, Indirect Expenses only as a last resort (said so); a master the posting
//      already carries is not added twice;
//   4. FinCom's copy read again only when something is missing; a ledger the fresh copy has is not created;
//   5. XML escaping kept (&amp;, character references); payroll employees mapped to Tally's spelling;
//   6. speed: 1,000 entries against 5,000 ledgers, measured (no check vs the check), and no refresh when all exist.
import { preSend, nameKey, masterIndex, resolveName, groupFor, toxml } from "../app/src/lib/preSend.js";
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const mx = ({ name, group }) => '<LEDGER NAME="' + toxml(name) + '" ACTION="Create">\n<NAME.LIST>\n<NAME>' + toxml(name) + "</NAME>\n</NAME.LIST>\n<PARENT>" + toxml(group) + "</PARENT>\n</LEDGER>\n";
const guess = (n) => (/\brent\b/i.test(n) ? "Indirect Expenses" : /\btds\b/i.test(n) ? "Duties & Taxes" : "");
const vch = (id, type, party, others) => ({ id, xml: '<VOUCHER VCHTYPE="' + type + '" ACTION="Create">\n<DATE>20261101</DATE>\n<VOUCHERTYPENAME>' + type + "</VOUCHERTYPENAME>\n<PARTYLEDGERNAME>" + toxml(party) + "</PARTYLEDGERNAME>\n" +
  [party].concat(others).map((n, i) => "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>" + toxml(n) + "</LEDGERNAME>\n<AMOUNT>" + (i ? "100.00" : "-100.00") + "</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n").join("") + "</VOUCHER>\n" });
const LEDGERS = [{ name: "Alpha Traders Private Limited", group: "Sundry Creditors" }, { name: "Beta & Sons", group: "Sundry Debtors" }, { name: "Gamma Co.", group: "Sundry Debtors" },
  { name: "HDFC Sample Bank", group: "Bank Accounts" }, { name: "Suspense", group: "Suspense A/c" }, { name: "Délta Décor", group: "Sundry Creditors" }, { name: "Omega Supplies", group: "Sundry Creditors", was: ["Omega Supply Co"] },
  { name: "Kappa Pvt Ltd", group: "Sundry Debtors" }, { name: "K.A.P.P.A. Private Limited", group: "Sundry Debtors" }, { name: "Sales 5%", group: "Sales Accounts" }, { name: "Sales 12%", group: "Sales Accounts" }];
const ledgersOf = (xml) => Array.from(xml.matchAll(/<(?:PARTY)?LEDGERNAME>([^<]*)</g)).map((m) => m[1]);

// 1. normalised matches go with Tally's exact name; nothing created
{
  const p = { company: "Sample Co", masters: [], vouchers: [
    vch("v1", "Payment", "ALPHA TRADERS PVT. LTD.", ["HDFC Sample Bank"]), vch("v2", "Receipt", "M/s Beta and Sons", ["hdfc  sample bank"]),
    vch("v3", "Sales", "GAMMA CO", ["Sales 5%"]), vch("v4", "Payment", "SUSPENS", ["HDFC Sample Bank"]), vch("v5", "Payment", "Delta Decor".replace("e", "é").replace("Decor", "Décor"), ["HDFC Sample Bank"]),
    vch("v6", "Payment", "Omega Supply Co", ["HDFC Sample Bank"]), vch("v7", "Sales", "Gamma Co.", ["Sales 12%"])] };
  const r = await preSend(p, { ledgers: LEDGERS, masterXml: mx, groupGuess: guess });
  const L = r.payload.vouchers.map((v) => ledgersOf(v.xml));
  ok(r.created.length === 0 && r.payload.masters.length === 0, "nothing created for names Tally has, written differently (created " + JSON.stringify(r.created) + ")");
  ok(L[0][0] === "Alpha Traders Private Limited" && L[0][2] === "HDFC Sample Bank", "Pvt. Ltd. -> Tally's Private Limited: " + L[0][0]);
  ok(L[1][0] === "Beta &amp; Sons" && L[1][2] === "HDFC Sample Bank", "M/s, 'and' for '&', case and spaces -> Beta &amp; Sons, HDFC Sample Bank: " + L[1].join(" | "));
  ok(L[2][0] === "Gamma Co." && L[2][2] === "Sales 5%", "a missing dot -> Gamma Co.; Sales 5% untouched: " + L[2].join(" | "));
  ok(L[3][0] === "Suspense", "SUSPENS -> Tally's one suspense ledger (no second suspense ledger): " + L[3][0]);
  ok(L[4][0] === toxml("Délta Décor"), "accents kept as character references: " + L[4][0]);
  ok(L[5][0] === "Omega Supplies", "a renamed ledger's old name -> its name now: " + L[5][0]);
  ok(r.payload.vouchers[6] === p.vouchers[6], "an entry with Tally's exact names is sent untouched (the same object)");
  ok(r.mapped.length >= 6 && r.results.length === 0, "the mapping is said (" + r.mapped.length + " names), nothing held");
}
// 1b. never a near-duplicate: names that only look alike stay two (Sales 5% vs Sales 12%), a name whose key differs is created, not mapped
{
  ok(nameKey("Sales 5%") !== nameKey("Sales 12%") && nameKey("Alpha Traders Pvt Ltd") === nameKey("ALPHA TRADERS PRIVATE LIMITED") && nameKey("M/s. Beta & Sons") === nameKey("beta and sons"), "the key: only case, spaces, punctuation, &/and, M/s, Pvt/Ltd");
  const ix = masterIndex(LEDGERS);
  ok(resolveName(ix, "Kappa Private Limited").ambiguous === true, "two of Tally's ledgers alike (Kappa Pvt Ltd, K.A.P.P.A. Private Limited): ambiguous, never guessed");
  const r = await preSend({ masters: [], vouchers: [vch("a1", "Sales", "KAPPA PVT LTD.", ["Sales 5%"]), vch("a2", "Sales", "Gamma Co.", ["Sales 5%"])] }, { ledgers: LEDGERS, masterXml: mx });
  ok(r.payload.vouchers.length === 1 && r.payload.vouchers[0].id === "a2" && r.results.length === 1 && r.results[0].id === "a1" && /Kappa Pvt Ltd/.test(r.results[0].message) && /K\.A\.P\.P\.A\. Private Limited/.test(r.results[0].message) && r.created.length === 0,
    "the ambiguous entry held back with both of Tally's names, the other sent: " + (r.results[0] || {}).message);
}
// 3. a truly missing ledger: created first, its group by name and role
{
  const p = { masters: [{ id: "led:Already Coming", xml: mx({ name: "Already Coming", group: "Sundry Creditors" }) }], vouchers: [
    vch("m1", "Sales", "New Customer One", ["Sales 5%"]), vch("m2", "Purchase", "New Supplier One", ["Sales 5%"]), vch("m3", "Payment", "New Vendor Two", ["HDFC Sample Bank"]),
    vch("m4", "Journal", "Office Rent Delhi", ["Zeta Widgets"]), vch("m5", "Payment", "Already Coming", ["HDFC Sample Bank"]), vch("m6", "Payment", "TDS on Contract 194C", ["HDFC Sample Bank"])] };
  const r = await preSend(p, { ledgers: LEDGERS.filter((l) => l.name !== "Suspense"), masterXml: mx, groupGuess: guess });
  const g = Object.fromEntries(r.created.map((c) => [c.name, c.group + (c.lastResort ? "!" : "")]));
  ok(g["New Customer One"] === "Sundry Debtors" && g["New Supplier One"] === "Sundry Creditors" && g["New Vendor Two"] === "Sundry Creditors", "parties: Sundry Debtors (sale), Sundry Creditors (purchase, payment): " + JSON.stringify(g));
  ok(g["Office Rent Delhi"] === "Indirect Expenses" && g["TDS on Contract 194C"] === "Duties & Taxes", "the group its name tells (groupGuess)");
  ok(g["Zeta Widgets"] === "Indirect Expenses!", "Indirect Expenses only as a last resort, marked so");
  ok(!("Already Coming" in g) && r.payload.masters.filter((m) => /Already Coming/.test(m.xml)).length === 1, "a master the posting already carries is not added twice");
  ok(r.payload.masters.length === 1 + r.created.length && r.payload.masters.slice(1).every((m) => /^<LEDGER NAME=/.test(m.xml) && /^led:/.test(m.id)), "the new ledgers go as LEDGER masters in the same posting, ahead of the vouchers");
  const s = await preSend({ masters: [], vouchers: [vch("s1", "Payment", "SUSPENS", ["HDFC Sample Bank"])] }, { ledgers: LEDGERS.filter((l) => l.name !== "Suspense"), masterXml: mx });
  ok(s.created.length === 1 && s.created[0].group === "Suspense A/c", "no suspense ledger in Tally: SUSPENS created under Suspense A/c");
}
// 4. the copy read again only when something is missing
{
  let calls = 0;
  const fresh = LEDGERS.concat([{ name: "Made In Tally Today", group: "Sundry Creditors" }]);
  const r = await preSend({ masters: [], vouchers: [vch("f1", "Payment", "MADE IN TALLY TODAY", ["HDFC Sample Bank"])] }, { ledgers: LEDGERS, masterXml: mx, refresh: async () => { calls++; return fresh; } });
  ok(calls === 1 && r.created.length === 0 && ledgersOf(r.payload.vouchers[0].xml)[0] === "Made In Tally Today", "missing in the copy, there after reading it again: used, not created (refresh " + calls + ")");
  calls = 0;
  await preSend({ masters: [], vouchers: [vch("f2", "Payment", "Gamma Co.", ["HDFC Sample Bank"])] }, { ledgers: LEDGERS, masterXml: mx, refresh: async () => { calls++; return fresh; } });
  ok(calls === 0, "everything there: no refresh, nothing asked of anyone");
  const e = await preSend({ masters: [], vouchers: [vch("f3", "Payment", "Anything", ["X"])] }, { ledgers: [], masterXml: mx });
  ok(e.payload.vouchers[0].xml === vch("f3", "Payment", "Anything", ["X"]).xml && !e.created.length, "the copy empty or unknown: sent as it was (Tally decides)");
}
// 5. payroll employees to Tally's spelling
{
  const x = '<VOUCHER VCHTYPE="Payroll" ACTION="Create">\n<CATEGORYENTRY.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>demo  person</EMPLOYEENAME>\n</EMPLOYEEENTRIES.LIST>\n<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>New Joiner</EMPLOYEENAME>\n</EMPLOYEEENTRIES.LIST>\n</CATEGORYENTRY.LIST>\n<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>HDFC Sample Bank</LEDGERNAME>\n</ALLLEDGERENTRIES.LIST>\n</VOUCHER>\n';
  const r = await preSend({ masters: [], vouchers: [{ id: "p1", xml: x }] }, { ledgers: LEDGERS, employees: [{ name: "Demo Person" }], masterXml: mx });
  const r2 = await preSend({ masters: [], vouchers: [{ id: "p2", xml: x.replace("HDFC Sample Bank", "Basic Pay Made Up") }] }, { ledgers: LEDGERS, employees: [{ name: "Demo Person" }], masterXml: mx });
  ok(!r2.created.length && !r2.payload.masters.length, "a payroll voucher's pay head missing from the copy: never created as a plain ledger");
  ok(/<EMPLOYEENAME>Demo Person<\/EMPLOYEENAME>/.test(r.payload.vouchers[0].xml) && /<EMPLOYEENAME>New Joiner</.test(r.payload.vouchers[0].xml) && !r.results.length, "an employee written differently -> Tally's spelling; one the copy lacks is the payroll page's own check (not held here)");
}
// 6. speed: 1,000 entries, 5,000 ledgers
{
  const big = []; for (let i = 0; i < 5000; i++) big.push({ name: "Sample Party " + i + " Private Limited", group: "Sundry Creditors" });
  big.push({ name: "HDFC Sample Bank", group: "Bank Accounts" });
  const vs = []; for (let i = 0; i < 1000; i++) vs.push(vch("b" + i, i % 2 ? "Payment" : "Receipt", i % 10 === 0 ? "SAMPLE PARTY " + i + " PVT LTD" : "Sample Party " + i + " Private Limited", ["HDFC Sample Bank"]));
  const now = () => performance.now();
  // before: the posting as it went (the payload copied as Bridge.post does), no check
  let t = now(); for (let k = 0; k < 5; k++) Object.assign({}, { masters: [], vouchers: vs.map((v) => v) }); const before = (now() - t) / 5;
  let calls = 0; masterIndex(big);    // the index is built once per list (kept while the list is the same)
  t = now(); let r; for (let k = 0; k < 5; k++) r = await preSend({ masters: [], vouchers: vs }, { ledgers: big, masterXml: mx, refresh: async () => { calls++; return big; } }); const after = (now() - t) / 5;
  const big2 = big.slice(); t = now(); await preSend({ masters: [], vouchers: vs }, { ledgers: big2, masterXml: mx }); const cold = now() - t;
  console.log("  speed: 1,000 entries, 5,001 ledgers: before (no check) " + before.toFixed(2) + " ms, after " + after.toFixed(2) + " ms a posting (index kept), " + cold.toFixed(2) + " ms with the index built");
  ok(r.mapped.length === 100 && !r.created.length && calls === 0, "100 names mapped, none created, no refresh");
  ok(after < 150 && cold < 300, "the check stays small: " + after.toFixed(1) + " ms (index kept), " + cold.toFixed(1) + " ms (index built)");
  // linear: twice the entries, about twice the time (not the square)
  const vs2 = vs.concat(vs.map((v) => Object.assign({}, v, { id: v.id + "x" }))); t = now(); for (let k = 0; k < 5; k++) await preSend({ masters: [], vouchers: vs2 }, { ledgers: big, masterXml: mx }); const after2 = (now() - t) / 5;
  ok(after2 < after * 3.5 + 5, "2,000 entries take about twice 1,000 (" + after2.toFixed(1) + " vs " + after.toFixed(1) + " ms): O(n)");
}
ok(groupFor("Suspence", { party: true, type: "Payment" }).group === "Suspense A/c", "groupFor: a suspense name -> Suspense A/c");
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed");
process.exit(fails ? 1 : 0);
