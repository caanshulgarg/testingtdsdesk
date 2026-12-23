// node tests/acc_check_test.mjs - next-accuracy-checks: the checks before posting (app/src/lib/accCheck.js) on made-up
// entries: a. GST rate, b. IGST vs CGST + SGST (SEZ / export), c. TDS section and rate (never the 206AA higher rate),
// d. a supplier's bill number again in the year; the one-click fix of the tax heads keeps the entry adding up.
import path from "path"; import { fileURLToPath } from "url";
const HERE = path.dirname(fileURLToPath(import.meta.url)), SRC = process.env.SRC || path.join(HERE, "..");
const A = await import(path.join(SRC, "app/src/lib/accCheck.js"));
const Z = await import(path.join(SRC, "app/src/lib/zeroExc.js"));
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const line = (n, a) => "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>" + n + "</LEDGERNAME>\n<ISDEEMEDPOSITIVE>" + (a < 0 ? "Yes" : "No") + "</ISDEEMEDPOSITIVE>\n<AMOUNT>" + a.toFixed(2) + "</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n";
const vch = (o) => '<VOUCHER VCHTYPE="' + (o.type || "Purchase") + '" ACTION="Create">\n<DATE>' + (o.date || "20261110") + "</DATE>\n" + (o.ref ? "<REFERENCE>" + o.ref + "</REFERENCE>\n" : "") +
  "<PARTYLEDGERNAME>" + o.party + "</PARTYLEDGERNAME>\n" + (o.gstin ? "<PARTYGSTIN>" + o.gstin + "</PARTYGSTIN>\n" : "") + (o.pos ? "<PLACEOFSUPPLY>" + o.pos + "</PLACEOFSUPPLY>\n" : "") + (o.reg ? "<GSTREGISTRATIONTYPE>" + o.reg + "</GSTREGISTRATIONTYPE>\n" : "") +
  "<NARRATION>x | TDSDesk:" + (o.tag || o.id) + "</NARRATION>\n" + o.lines.map(([n, a]) => line(n, a)).join("") + "</VOUCHER>\n";
const CLIENT = "07AAACM1234A1Z5";       // Delhi (made up)
const sub = (r, id) => r.holds.filter((h) => h.id === id).map((h) => h.sub).concat(r.warns.filter((w) => w.id === id).map((w) => "w:" + w.sub));

console.log("a. GST rate (B2: 1, 6 and 7.5 are rates)");
let r = A.check([{ id: "a1", xml: vch({ id: "a1", party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", lines: [["Demo Supplier", 1170], ["Purchase", -1000], ["Input CGST", -85], ["Input SGST", -85]] }) }],
  { clientGstin: CLIENT, entryOf: () => ({ items: [{ hsn: "8471", rate: 17 }] }) });
ok(sub(r, "a1").includes("acc_gst_rate") && /17%/.test(r.holds[0].words), "an item at 17% (no GST rate): held (" + r.holds.map((h) => h.words) + ")");
r = A.check([{ id: "a2", xml: vch({ id: "a2", party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", lines: [["Demo Supplier", 1120], ["Purchase", -1000], ["Input CGST", -60], ["Input SGST", -60]] }) }],
  { clientGstin: CLIENT, entryOf: () => ({ items: [{ hsn: "84713010", rate: 12 }] }), hsnRate: new Map([["8471", { rate: 18, n: 9 }]]) });
ok(!r.holds.length && sub(r, "a2").includes("w:acc_gst_rate_usual"), "12% where the client's books have the HSN at 18%: a warning, not a hold");
ok([1, 6, 7.5, 0.1].every((x) => A.GST_RATES.includes(x)) && !A.GST_RATES.includes(17), "1%, 6%, 7.5% are GST rates; 17% is not");
r = A.check([{ id: "a3", xml: vch({ id: "a3", party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", lines: [["Demo Supplier", 1060], ["Purchase", -1000], ["Input CGST", -30], ["Input SGST", -30]] }) }], { clientGstin: CLIENT, entryOf: () => ({ items: [{ hsn: "9963", rate: 6 }, { hsn: "9954", rate: 1 }] }) });
ok(!r.holds.length, "items at 6% and 1%: not held");

console.log("b. IGST or CGST + SGST (B1: a purchase only warns, a sale holds only when FinCom knows it all; no fix)");
r = A.check([{ id: "b1", xml: vch({ id: "b1", party: "Demo Mumbai Supplier", gstin: "27AAAAA2222A1Z2", lines: [["Demo Mumbai Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]] }) },
  { id: "b2", xml: vch({ id: "b2", party: "Demo Delhi Hotel", gstin: "07AAAAA3333A1Z3", lines: [["Demo Delhi Hotel", 1180], ["Hotel Stay", -1000], ["Input IGST", -180]] }) },
  { id: "b3", xml: vch({ id: "b3", party: "Demo Delhi Supplier", gstin: "07AAAAA3333A1Z3", lines: [["Demo Delhi Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]] }) },
  { id: "b4", xml: vch({ id: "b4", type: "Sales", party: "Demo SEZ Buyer", gstin: "07AAAAA4444A1Z4", reg: "SEZ", pos: "Delhi", lines: [["Demo SEZ Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) },
  { id: "b5", xml: vch({ id: "b5", type: "Sales", party: "Demo Overseas Buyer", pos: "Other Countries", lines: [["Demo Overseas Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) },
  { id: "b6", xml: vch({ id: "b6", type: "Sales", party: "Demo Buyer", gstin: "07AAAAA5555A1Z5", pos: "Haryana", lines: [["Demo Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) },
  { id: "b7", xml: vch({ id: "b7", type: "Sales", party: "Demo Local Buyer", gstin: "07AAAAA5555A1Z5", reg: "Regular", pos: "Delhi", lines: [["Demo Local Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) },
  { id: "b8", xml: vch({ id: "b8", type: "Sales", party: "Demo Unknown Buyer", gstin: "07AAAAA5555A1Z5", pos: "Delhi", lines: [["Demo Unknown Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) },
  { id: "b9", xml: vch({ id: "b9", type: "Sales", party: "Demo SEZ Buyer", gstin: "07AAAAA4444A1Z4", reg: "SEZ", lines: [["Demo SEZ Buyer", -1180], ["Sales", 1000], ["Output CGST", 90], ["Output SGST", 90]] }) }],
  { clientGstin: CLIENT });
ok(sub(r, "b1").join() === "w:acc_gst_type" && sub(r, "b2").join() === "w:acc_gst_type", "a purchase whose heads disagree with the GSTINs (another state's supplier, a hotel's IGST): a warning only");
ok(!r.holds.some((h) => h.fix) && !("swapHeads" in A), "no one-click fix of the heads, anywhere");
ok(!sub(r, "b3").length, "Delhi to Delhi with CGST + SGST: nothing");
ok(!sub(r, "b4").length && !sub(r, "b5").length && !sub(r, "b6").length, "IGST to an SEZ buyer in the client's state, an export, a sale to another state: nothing");
ok(sub(r, "b7").join() === "acc_gst_type", "IGST to a Regular buyer, place of supply the client's own state: held");
ok(sub(r, "b8").join() === "w:acc_gst_type", "the same with the buyer's registration type not known: a warning (it may be an SEZ)");
ok(sub(r, "b9").join() === "w:acc_gst_type", "CGST + SGST to an SEZ buyer: a warning");
console.log("c. TDS (B3: never re-judged where FinCom worked it out; the rate only warns)");
const rule = (s) => ({ "194C": { rateInd: 1, rateOth: 2, single: 30000, limit: 100000 }, "194J": { rateInd: 2, rateOth: 2, single: 0, limit: 50000 } })[s] || null;
const tdsV = (id, tds, led) => ({ id, xml: vch({ id, type: "Journal", party: "Demo Contractor", lines: [["Demo Contractor", 100000 - tds], ["Contract Charges", -100000], [led || "TDS 194C Payable", tds]] }) });
r = A.check([tdsV("c1", 1000), tdsV("c2", 2000), tdsV("c3", 2000, "TDS u/s 194 J")], { rule, entryOf: (id) => ({ panKind: "oth", natureSection: id === "c3" ? "194C" : "" }) });
ok(sub(r, "c1").join() === "w:acc_tds_rate" && !r.holds.some((h) => h.id === "c1"), "194C at 1% for a company (2%): a warning, never a hold (labour only, certificates)");
ok(!sub(r, "c2").length, "194C at 2% for a company: nothing");
ok(sub(r, "c3").join() === "acc_tds_section", "the TDS ledger 'TDS u/s 194 J' for a payment set as 194C: held (the house parser reads 194 J)");
ok(["TDS 194C Payable", "TDS u/s 194 J", "194-IA", "TDS on Rent 94I", "TDS Payable"].map(A.ledSection).join() === "194C,194J,194IA,194I,", "the house section parser (LedCheck.section)");
r = A.check([tdsV("c3b", 2000, "TDS Payable Misc")], { rule, secOf: () => "194J", entryOf: () => ({ panKind: "oth", natureSection: "194C" }) });
ok(sub(r, "c3b").join() === "acc_tds_section", "   the page's own parser (Ledgers.secOf: Tally's nature of payment) is asked first");
r = A.check([tdsV("c4", 1000)], { rule, entryOf: () => ({ panKind: "" }) });
ok(!r.holds.length && !r.warns.length, "no PAN: no 206AA higher-rate check (the owner, 20-Dec-2026)");
r = A.check([tdsV("c5", 1000, "TDS 194J Payable")], { rule, entryOf: () => ({ panKind: "oth", natureSection: "194C", tdsByFinCom: true }) });
ok(!r.holds.length && !r.warns.length, "TDS FinCom worked out on the bill: no section or rate check at all");
r = A.check([tdsV("c5b", 1000)], { rule, entryOf: () => ({ panKind: "oth", hasLdc: true }) });
ok(!r.warns.some((w) => w.sub === "acc_tds_rate"), "a lower-deduction certificate FinCom knows: no rate warning");
r = A.check([{ id: "c5c", xml: vch({ id: "c5c", type: "Purchase", party: "Demo Contractor", gstin: "07AAAAA1111A1Z1", lines: [["Demo Contractor", 117000], ["Contract Charges", -100000], ["Input CGST", -9000], ["Input SGST", -9000], ["TDS 194C Payable", 1000]] }) }], { clientGstin: CLIENT, rule, entryOf: () => ({ panKind: "ind" }) });
ok(!r.warns.some((w) => w.sub === "acc_tds_rate"), "the rate on the value before GST (1% of ₹1,000.00 with ₹180 GST: right)");
r = A.check([{ id: "c6", xml: vch({ id: "c6", type: "Journal", party: "Demo Contractor", lines: [["Demo Contractor", 9900], ["Contract Charges", -10000], ["TDS 194C Payable", 100]] }) }], { rule, entryOf: () => ({ panKind: "ind" }), yearPaid: () => 20000 });
ok(sub(r, "c6").join() === "w:acc_tds_threshold", "₹10,000 to a contractor paid ₹200 this year: under 194C's limits, a warning");
r = A.check([{ id: "c7", xml: vch({ id: "c7", type: "Journal", party: "Demo Landlord", lines: [["Demo Landlord", 90000], ["Office Rent", -100000], ["TDS 194C Payable", 10000]] }) }], { rule, entryOf: () => ({ panKind: "ind" }) });
ok(sub(r, "c7").includes("w:acc_tds_nature"), "Office Rent with 194C: a warning (reads like 194I)");

console.log("d. a supplier's bill again in the year");
const bill = (id, ref, date, type) => ({ id, xml: vch({ id, type, party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", ref, date, lines: [["Demo Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]] }) });
const seen = new Map([["07AAAAA1111A1Z1|2026-27|INV/77", { words: "in Tally (Purchase 12 01-06-2026)", tag: "old1" }]]);
r = A.check([bill("d1", "inv / 77", "20261110"), bill("d2", "INV/77", "20270415"), bill("d3", "A-1", "20261110"), bill("d4", "a-1", "20261111"), bill("d6", "INV-77", "20261110"), bill("d7", "INV77", "20261110")], { clientGstin: CLIENT, billsSeen: seen });
ok(sub(r, "d1").join() === "acc_dup_bill" && /in Tally/.test(r.holds[0].words), "'inv / 77' against Tally's INV/77 of the same year (case and spaces only): held");
ok(!sub(r, "d2").length, "the same number next year: nothing");
ok(!sub(r, "d3").length && sub(r, "d4").join() === "acc_dup_bill", "twice in one posting: the second held");
ok(!sub(r, "d6").length && !sub(r, "d7").length, "INV-77 and INV77 are not INV/77 (separators kept)");
r = A.check([bill("d5", "INV/77", "20261110")], { clientGstin: CLIENT, billsSeen: new Map([["07AAAAA1111A1Z1|2026-27|INV/77", { words: "x", tag: "d5" }]]) });
ok(!r.holds.length, "Tally's copy of this very entry (FinCom's tag): not a duplicate");
r = A.check([bill("d8", "INV/77", "20261110", "Debit Note")], { clientGstin: CLIENT, billsSeen: seen });
ok(!r.holds.length, "a debit note carrying the bill's number: not a duplicate");
r = A.check([bill("d9", "INV/77", "20261110")], { clientGstin: CLIENT, billsSeen: seen, entryOf: () => ({ notDuplicate: true }) });
ok(!r.holds.length, "a bill marked 'not a duplicate' in FinCom: not held");

console.log("a. the live rules (next-tax-use): warnings by the entry's date, never a hold");
const TR = await import(path.join(SRC, "app/src/lib/taxRates.js"));
const liveRule = (code, rate, from, to, n) => ({ code, item: code, value: { rate_pct: rate, verified: true, notification: n, hsn_text: code }, effective_from: from, effective_to: to || null, status: "active" });
TR.reset(); await TR.load(async (a) => a === "gst" ? [liveRule("8471", 18, "2025-09-22", null, "9/2025-CT(R)"), liveRule("8471", 18, "2017-07-01", "2025-09-21"), liveRule("2402", 28, "2025-09-22", "2026-01-31"), liveRule("2402", 40, "2026-02-01", null, "19/2025-CT(R)")] : []);
const L = (id, date, items, lines) => A.check([{ id, xml: vch({ id, date, party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", lines: lines || [["Demo Supplier", 1120], ["Purchase", -1000], ["Input CGST", -60], ["Input SGST", -60]] }) }], { clientGstin: CLIENT, entryOf: () => ({ items }) });
r = L("l1", "20261110", [{ hsn: "84713010", rate: 12 }]);
ok(!r.holds.length && sub(r, "l1").join() === "w:acc_gst_rate_live" && /GST on 84713010 is 18% from 22-09-2025 \(Notification 9\/2025-CT\(R\)\)/.test(r.warns[0].words), "12% on 8471 in Nov-2026: the live rate said (" + r.warns.map((w) => w.words) + ")");
r = L("l2", "20261110", [{ hsn: "", rate: 28 }], [["Demo Supplier", 1280], ["Purchase", -1000], ["Input CGST", -140], ["Input SGST", -140]]);
ok(!r.holds.length && sub(r, "l2").includes("w:acc_gst_rate_date") && /not in force on 10-11-2026/.test(r.warns[0].words), "28% in Nov-2026: not in force that day, a warning (" + r.warns.map((w) => w.words) + ")");
r = L("l3", "20250901", [{ hsn: "", rate: 28 }], [["Demo Supplier", 1280], ["Purchase", -1000], ["Input CGST", -140], ["Input SGST", -140]]);
ok(!sub(r, "l3").length, "28% in Sep-2025 (before 22-09-2025): nothing said");
r = L("l4", "20251015", [{ hsn: "24021010", rate: 28 }], [["Demo Supplier", 1280], ["Purchase", -1000], ["Input CGST", -140], ["Input SGST", -140]]);
ok(!sub(r, "l4").length, "28% on cigarettes in Oct-2025 (their rate to 31-01-2026): nothing said");
r = L("l5", "20261110", [], [["Demo Supplier", 1120], ["Purchase", -1000], ["Input CGST", -60], ["Input SGST", -60]]);
ok(sub(r, "l5").includes("w:acc_gst_rate_usual"), "GST at 12% of the taxable value, no items, Nov-2026: not a rate in force, a warning");
TR.reset();

console.log("speed");
const many = []; for (let i = 0; i < 1000; i++) many.push(bill("s" + i, "S" + i, "20261110"));
const t0 = performance.now(); A.check(many, { clientGstin: CLIENT, billsSeen: seen }); const ms = performance.now() - t0;
ok(ms < 200, "1,000 entries in " + ms.toFixed(1) + " ms");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
