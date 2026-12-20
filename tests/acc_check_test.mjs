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

console.log("a. GST rate");
let r = A.check([{ id: "a1", xml: vch({ id: "a1", party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", lines: [["Demo Supplier", 1170], ["Purchase", -1000], ["Input CGST", -85], ["Input SGST", -85]] }) }],
  { clientGstin: CLIENT, entryOf: () => ({ items: [{ hsn: "8471", rate: 17 }] }) });
ok(sub(r, "a1").includes("acc_gst_rate") && /17%/.test(r.holds[0].words), "an item at 17% (no GST rate): held (" + r.holds.map((h) => h.words) + ")");
r = A.check([{ id: "a2", xml: vch({ id: "a2", party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", lines: [["Demo Supplier", 1120], ["Purchase", -1000], ["Input CGST", -60], ["Input SGST", -60]] }) }],
  { clientGstin: CLIENT, entryOf: () => ({ items: [{ hsn: "84713010", rate: 12 }] }), hsnRate: new Map([["8471", { rate: 18, n: 9 }]]) });
ok(!r.holds.length && sub(r, "a2").includes("w:acc_gst_rate_usual"), "12% where the client's books have the HSN at 18%: a warning, not a hold");
ok(A.GST_RATES.join() === "0,0.1,0.25,1.5,3,5,12,18,28,40", "the legal set");

console.log("b. IGST or CGST + SGST");
r = A.check([{ id: "b1", xml: vch({ id: "b1", party: "Demo Mumbai Supplier", gstin: "27AAAAA2222A1Z2", lines: [["Demo Mumbai Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]] }) },
  { id: "b2", xml: vch({ id: "b2", party: "Demo Delhi Supplier", gstin: "07AAAAA3333A1Z3", lines: [["Demo Delhi Supplier", 1180], ["Purchase", -1000], ["Input IGST", -180]] }) },
  { id: "b3", xml: vch({ id: "b3", party: "Demo Delhi Supplier", gstin: "07AAAAA3333A1Z3", lines: [["Demo Delhi Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]] }) },
  { id: "b4", xml: vch({ id: "b4", type: "Sales", party: "Demo SEZ Buyer", gstin: "07AAAAA4444A1Z4", reg: "SEZ", lines: [["Demo SEZ Buyer", -1180], ["Sales", 1000], ["Output CGST", 90], ["Output SGST", 90]] }) },
  { id: "b5", xml: vch({ id: "b5", type: "Sales", party: "Demo Overseas Buyer", pos: "Other Countries", lines: [["Demo Overseas Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) },
  { id: "b6", xml: vch({ id: "b6", type: "Sales", party: "Demo Buyer", gstin: "07AAAAA5555A1Z5", pos: "Haryana", lines: [["Demo Buyer", -1180], ["Sales", 1000], ["Output IGST", 180]] }) }],
  { clientGstin: CLIENT, taxLedgers: { igst: "Input IGST", cgst: "Input CGST", sgst: "Input SGST" } });
ok(sub(r, "b1").join() === "acc_gst_type" && r.holds.find((h) => h.id === "b1").fix, "Maharashtra supplier, Delhi client, CGST + SGST: held, with the fix");
ok(sub(r, "b2").join() === "acc_gst_type", "Delhi supplier, Delhi client, IGST: held");
ok(!sub(r, "b3").length, "Delhi to Delhi with CGST + SGST: nothing");
ok(sub(r, "b4").join() === "acc_gst_type" && /SEZ/.test(r.holds.find((h) => h.id === "b4").words), "a sale to an SEZ with CGST + SGST: held (IGST)");
ok(!sub(r, "b5").length && !sub(r, "b6").length, "export with IGST; a sale with place of supply in another state with IGST: nothing");
const fx = r.holds.find((h) => h.id === "b2").fix, x2 = A.swapHeads(vch({ id: "b2", party: "Demo Delhi Supplier", gstin: "07AAAAA3333A1Z3", lines: [["Demo Delhi Supplier", 1180.01], ["Purchase", -1000], ["Input IGST", -180.01]] }), fx, { igst: "Input IGST", cgst: "Input CGST", sgst: "Input SGST" });
const v2 = Z.readVoucher(x2);
ok(v2.lines.map((l) => l.name + ":" + l.amt).join() === "Demo Delhi Supplier:118001,Purchase:-100000,Input CGST:-9000,Input SGST:-9001" && v2.lines.reduce((a, l) => a + l.amt, 0) === 0, "the fix: IGST split to CGST + SGST, the paisa on SGST, adds up (" + v2.lines.map((l) => l.name + ":" + l.amt) + ")");
ok(A.check([{ id: "b2", xml: x2 }], { clientGstin: CLIENT }).holds.length === 0, "   and the mended entry passes");

console.log("c. TDS");
const rule = (s) => ({ "194C": { rateInd: 1, rateOth: 2, single: 30000, limit: 100000 }, "194J": { rateInd: 2, rateOth: 2, single: 0, limit: 50000 } })[s] || null;
const tdsV = (id, tds, led) => ({ id, xml: vch({ id, type: "Journal", party: "Demo Contractor", lines: [["Demo Contractor", 100000 - tds], ["Contract Charges", -100000], [led || "TDS 194C Payable", tds]] }) });
r = A.check([tdsV("c1", 1000), tdsV("c2", 2000), tdsV("c3", 2000, "TDS 194J Payable")], { rule, entryOf: (id) => ({ panKind: "oth", natureSection: id === "c3" ? "194C" : "" }) });
ok(sub(r, "c1").join() === "acc_tds_rate", "194C at 1% for a company (2%): held (" + (r.holds[0] || {}).words + ")");
ok(!sub(r, "c2").length, "194C at 2% for a company: nothing");
ok(sub(r, "c3").join() === "acc_tds_section", "the TDS ledger's 194J for a payment set as 194C: held");
r = A.check([tdsV("c4", 1000)], { rule, entryOf: () => ({ panKind: "" }) });
ok(!r.holds.length && !r.warns.length, "no PAN: no 206AA higher-rate check (the owner, 20-Dec-2026)");
r = A.check([tdsV("c5", 1000)], { rule, entryOf: () => ({ panKind: "ind", tdsByFinCom: true }) });
ok(!r.holds.length, "TDS FinCom worked out on the bill (limits, certificates): not checked again");
r = A.check([{ id: "c6", xml: vch({ id: "c6", type: "Journal", party: "Demo Contractor", lines: [["Demo Contractor", 9900], ["Contract Charges", -10000], ["TDS 194C Payable", 100]] }) }], { rule, entryOf: () => ({ panKind: "ind" }), yearPaid: () => 20000 });
ok(sub(r, "c6").join() === "w:acc_tds_threshold", "₹10,000 to a contractor paid ₹200 this year: under 194C's limits, a warning");
r = A.check([{ id: "c7", xml: vch({ id: "c7", type: "Journal", party: "Demo Landlord", lines: [["Demo Landlord", 90000], ["Office Rent", -100000], ["TDS 194C Payable", 10000]] }) }], { rule, entryOf: () => ({ panKind: "ind" }) });
ok(sub(r, "c7").includes("w:acc_tds_nature"), "Office Rent with 194C: a warning (reads like 194I)");

console.log("d. a supplier's bill again in the year");
const bill = (id, ref, date) => ({ id, xml: vch({ id, party: "Demo Supplier", gstin: "07AAAAA1111A1Z1", ref, date, lines: [["Demo Supplier", 1180], ["Purchase", -1000], ["Input CGST", -90], ["Input SGST", -90]] }) });
const seen = new Map([["07AAAAA1111A1Z1|2026-27|INV77", { words: "in Tally (Purchase 12 01-06-2026)", tag: "old1" }]]);
r = A.check([bill("d1", "INV/0077", "20261110"), bill("d2", "inv-77", "20270415"), bill("d3", "A-1", "20261110"), bill("d4", "a1", "20261111")], { clientGstin: CLIENT, billsSeen: seen });
ok(sub(r, "d1").join() === "acc_dup_bill" && /in Tally/.test(r.holds[0].words), "INV/0077 against Tally's INV77 of the same year: held");
ok(!sub(r, "d2").length, "the same number next year: nothing");
ok(!sub(r, "d3").length && sub(r, "d4").join() === "acc_dup_bill", "twice in one posting: the second held");
r = A.check([Object.assign(bill("d5", "INV77", "20261110"), {})], { clientGstin: CLIENT, billsSeen: new Map([["07AAAAA1111A1Z1|2026-27|INV77", { words: "x", tag: "d5" }]]) });
ok(!r.holds.length, "Tally's copy of this very entry (FinCom's tag): not a duplicate");

console.log("speed");
const many = []; for (let i = 0; i < 1000; i++) many.push(bill("s" + i, "S" + i, "20261110"));
const t0 = performance.now(); A.check(many, { clientGstin: CLIENT, billsSeen: seen }); const ms = performance.now() - t0;
ok(ms < 200, "1,000 entries in " + ms.toFixed(1) + " ms");
console.log(fails ? fails + " failed" : "all passed"); process.exit(fails ? 1 : 0);
