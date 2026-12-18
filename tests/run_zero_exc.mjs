// node run_zero_exc.mjs - the zero-exceptions gate (app/src/lib/zeroExc.js, zeroExcGlue.js; server/_shared/batchattr.js;
// next-zero-exceptions, the owner: "I don't want held-for-exception type of mistakes in the system"). Made-up names only.
// Every reason Tally sets an entry aside is caught before sending and fixed by itself or held in plain words:
//   1. the entry adds up to the paisa (ledger and stock lines; a line's own amount, never a bill's or cost centre's);
//   2. bill allocations: a kind Tally knows, a name, adding up to the line;
//   3. the voucher type there and active; a type Tally may number by hand with no number: needs Bridge 2.5.34 (routed);
//      a type FinCom saw Tally number: none needed; the client's "Leave numbers to Tally": as said, unless known Manual;
//   4. a number twice in the posting, a number Tally has in the type this year (another entry: held; the same entry by
//      FinCom's mark: not sent again); Send anyway lets it go; not read: not judged;
//   5. the date: real, not before the books begin, not in a closed period;
//   6. employee, pay head, cost centre, cost category, stock item, godown, unit: judged only with the full list; a master
//      the posting itself creates counts;
//   7. GST: a GSTIN that is one (check digit), a regular party with no GSTIN, state / place of supply in Tally's spelling
//      (fixed), a missing place of supply on a GST entry taken from the GSTIN;
//   8. the XML's own text: a raw "&", a stray "<", a control character: fixed;
//   9. the company not the linked GUID: nothing sent;
//  10. routing by bridge capability: this bridge, another computer of the firm, or waiting in Ready to post with the
//      setup's link; never an older bridge;
//  11. numbering seen from the register and the results (latest word; the bridge's own read first);
//  12. batch replies: one entry's exception never parks its batch-mates (batchattr.js);
//  13. the numbers read once a posting from FinCom's copy (migration 245, else the entries' own dates, else not judged);
//  14. the page reasons: each held line reads as Refused or Waiting, never as an Import Exception;
//  15. the wiring (Bridge.post asks the gate after the ledger check; CloudPost.run takes the chosen bridge);
//  16. speed: 1,000 entries under 30 ms, no Tally request.
import { readFileSync } from "node:fs";
import { gate, readVoucher, gstinOk, stateName, route, numberingSeen, cleanXml, lacks } from "../app/src/lib/zeroExc.js";
import { attributeBatch, BATCH_UNSURE } from "../server/_shared/batchattr.js";
import { postReason } from "../server/_shared/postreasons.js";
import { preSend, toxml } from "../app/src/lib/preSend.js";
import { numbersTaken } from "../app/src/lib/zeroExcGlue.js";   // (the page loads it before any posting's results: its reasons first)
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

// a made-up voucher: lines [[ledger, amount(+cr/-dr as Tally signs), extra xml]]
const V = (id, o = {}) => {
  const type = o.type || "Payment", lines = o.lines || [["Sample Supplier", "-100.00"], ["Sample Bank", "100.00", "<BANKALLOCATIONS.LIST>\n<AMOUNT>100.00</AMOUNT>\n</BANKALLOCATIONS.LIST>\n"]];
  return { id, xml: '<VOUCHER VCHTYPE="' + type + '" ACTION="Create" OBJVIEW="Accounting Voucher View">\n<DATE>' + (o.date || "20261101") + "</DATE>\n<VOUCHERTYPENAME>" + type + "</VOUCHERTYPENAME>\n" +
    (o.no != null ? "<VOUCHERNUMBER>" + o.no + "</VOUCHERNUMBER>\n" : "") + (o.head || "") + "<NARRATION>" + (o.narr || "Made-up | TDSDesk:" + id) + "</NARRATION>\n" +
    (o.party ? "<PARTYLEDGERNAME>" + o.party + "</PARTYLEDGERNAME>\n" : "") +
    lines.map(([n, a, x]) => "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>" + n + "</LEDGERNAME>\n<ISDEEMEDPOSITIVE>" + (+a < 0 ? "Yes" : "No") + "</ISDEEMEDPOSITIVE>\n<AMOUNT>" + a + "</AMOUNT>\n" + (x || "") + "</ALLLEDGERENTRIES.LIST>\n").join("") + (o.tail || "") + "</VOUCHER>\n", ...(o.item || {}) };
};
const L = [{ name: "Sample Supplier", group: "Sundry Creditors" }, { name: "Sample Bank", group: "Bank Accounts" }, { name: "Sample Customer", group: "Sundry Debtors", gstin: "27AAPFU0939F1ZV" },
  { name: "Sales Local", group: "Sales Accounts" }, { name: "Output CGST", group: "Duties & Taxes" }, { name: "Output SGST", group: "Duties & Taxes" }, { name: "Output IGST", group: "Duties & Taxes" }];
const auto = () => "tally";
const F = (extra = {}) => Object.assign({ company: "ZZ Test Co", ledgers: L, numbering: auto, taken: new Map() }, extra);
const one = (v, f) => gate({ company: "ZZ Test Co", masters: [], vouchers: [v] }, f || F());
const heldSub = (r) => (r.results[0] || {}).sub || "";

// 1. balanced
ok(!one(V("b1")).results.length, "a balanced entry goes");
let r = one(V("b2", { lines: [["Sample Supplier", "-100.00"], ["Sample Bank", "99.99"]] }));
ok(heldSub(r) === "unbalanced" && /differ by ₹0\.01/.test(r.results[0].message) && !r.payload.vouchers.length, "a paisa off: held, said (" + (r.results[0] || {}).message + ")");
r = one(V("b3", { lines: [["Sample Supplier", "-100.00", "<BILLALLOCATIONS.LIST>\n<NAME>B-1</NAME>\n<BILLTYPE>New Ref</BILLTYPE>\n<AMOUNT>-100.00</AMOUNT>\n</BILLALLOCATIONS.LIST>\n<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n<COSTCENTREALLOCATIONS.LIST>\n<NAME>Sample Centre</NAME>\n<AMOUNT>-100.00</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n</CATEGORYALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] }));
ok(!r.results.length, "a line's bill and cost centre amounts are not counted again");
const inv = V("b4", { type: "Sales", party: "Sample Customer", lines: [["Sample Customer", "-118.00"], ["Output CGST", "9.00"], ["Output SGST", "9.00"]],
  tail: "<ALLINVENTORYENTRIES.LIST>\n<STOCKITEMNAME>Sample Widget</STOCKITEMNAME>\n<BILLEDQTY> 2 Nos</BILLEDQTY>\n<AMOUNT>100.00</AMOUNT>\n<BATCHALLOCATIONS.LIST>\n<GODOWNNAME>Main Location</GODOWNNAME>\n</BATCHALLOCATIONS.LIST>\n<ACCOUNTINGALLOCATIONS.LIST>\n<LEDGERNAME>Sales Local</LEDGERNAME>\n<AMOUNT>100.00</AMOUNT>\n</ACCOUNTINGALLOCATIONS.LIST>\n</ALLINVENTORYENTRIES.LIST>\n", head: "<PLACEOFSUPPLY>Maharashtra</PLACEOFSUPPLY>\n" });
ok(!one(inv).results.length, "an item invoice adds up with its stock lines (their accounting allocation not counted twice)");

// 2. bills
r = one(V("c1", { lines: [["Sample Supplier", "-100.00", "<BILLALLOCATIONS.LIST>\n<NAME>B-1</NAME>\n<BILLTYPE>Against Ref</BILLTYPE>\n<AMOUNT>-100.00</AMOUNT>\n</BILLALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] }));
ok(heldSub(r) === "bill_allocation" && /Agst Ref/.test(r.results[0].message), "a bill of a kind Tally does not know: held");
r = one(V("c2", { lines: [["Sample Supplier", "-100.00", "<BILLALLOCATIONS.LIST>\n<NAME></NAME>\n<BILLTYPE>Agst Ref</BILLTYPE>\n<AMOUNT>-100.00</AMOUNT>\n</BILLALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] }));
ok(heldSub(r) === "bill_allocation" && /no bill name/.test(r.results[0].message), "an Agst Ref with no bill name: held");
r = one(V("c3", { lines: [["Sample Supplier", "-100.00", "<BILLALLOCATIONS.LIST>\n<NAME>B-1</NAME>\n<BILLTYPE>Agst Ref</BILLTYPE>\n<AMOUNT>-60.00</AMOUNT>\n</BILLALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] }));
ok(heldSub(r) === "bill_allocation" && /add up to ₹60\.00/.test(r.results[0].message), "bills not adding up to the line: held");
ok(!one(V("c4", { lines: [["Sample Supplier", "-100.00", "<BILLALLOCATIONS.LIST>\n<BILLTYPE>On Account</BILLTYPE>\n<AMOUNT>-100.00</AMOUNT>\n</BILLALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] })).results.length, "On Account needs no name");

// 3. voucher type and numbering
const vts = new Map([["payment", { name: "Payment", method: "Automatic", active: true }], ["old receipt", { name: "Old Receipt", method: "Automatic", active: false }], ["hand payment", { name: "Hand Payment", method: "Manual", active: true }]]);
r = one(V("d1", { type: "Petty Payment" }), F({ voucherTypes: vts }));
ok(heldSub(r) === "missing_voucher_type", "a voucher type Tally lacks (full list known): held");
r = one(V("d2", { type: "Old Receipt" }), F({ voucherTypes: vts }));
ok(heldSub(r) === "voucher_type_inactive", "an inactive voucher type: held");
r = one(V("d3", { type: "Hand Payment" }), F({ voucherTypes: vts }));
ok(!r.results.length && r.needs.get("d3") && r.needs.get("d3").version === "2.5.34" && /numbered by hand/.test(r.needs.get("d3").why), "Manual, no number: needs Bridge 2.5.34");
r = one(V("d4", { type: "Hand Payment", no: "HP-7" }), F({ voucherTypes: vts }));
ok(!r.results.length && !r.needs.size, "Manual with its own number: goes, needs nothing");
r = one(V("d5", { type: "Contra" }), F({ numbering: () => "" }));
ok(r.needs.get("d5") && /does not know yet/.test(r.needs.get("d5").why), "a type FinCom never saw Tally number: needs 2.5.34 (never guessed)");
ok(!one(V("d6", { type: "Contra" }), F({ numbering: () => "tally" })).needs.size, "a type FinCom saw Tally number: needs nothing");
ok(!one(V("d7", { type: "Contra" }), F({ numbering: () => "", noNumberAll: true })).needs.size, "the client's \"Leave numbers to Tally\": as said");
r = one(V("d8", { type: "Contra" }), F({ numbering: () => "manual", noNumberAll: true }));
ok(heldSub(r) === "voucher_no_missing" && /numbered by hand/.test(r.results[0].message), "Leave numbers to Tally, but the type is known Manual: held, said");

// 4. numbers
r = gate({ company: "ZZ", vouchers: [V("e1", { type: "Sales", no: "INV-1", party: "Sample Customer", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }), V("e2", { type: "Sales", no: "inv-1", party: "Sample Customer", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] })] }, F());
ok(r.payload.vouchers.length === 1 && r.results[0].id === "e2" && r.results[0].sub === "number_twice", "the same number twice in one posting: the second held");
const taken = new Map([["sales|inv-9", { date: "20261031", party: "Someone Else", tag: "" }], ["sales|inv-10", { date: "20261101", party: "Sample Customer", tag: "e4" }]]);
r = one(V("e3", { type: "Sales", no: "INV-9", party: "Sample Customer", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }), F({ taken }));
ok(heldSub(r) === "number_taken" && /Tally already has an entry numbered INV-9 \(Sales, Someone Else, 31-10-2026\)/.test(r.results[0].message), "a number Tally has this year on another entry (another date too): held, said");
ok(postReason(r.results[0]).main === "refused" && postReason(r.results[0]).sub === "number_taken", "  read as Refused, number taken");
r = one(V("e4", { type: "Sales", no: "INV-10", party: "Sample Customer", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }), F({ taken }));
ok(heldSub(r) === "already_in_tally", "the same entry already in Tally (its FinCom mark): not sent again");
r = one(V("e5", { type: "Sales", no: "INV-9", party: "Sample Customer", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]], item: { dupNoOk: "INV-9" } }), F({ taken }));
ok(!r.results.length, "Send anyway for that number: goes");
r = one(V("e6", { type: "Sales", no: "INV-9", party: "Sample Customer", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }), F({ taken: null }));
ok(!r.results.length && r.unknown.get("e6").includes("voucher number"), "the copy not read: not judged, said in unknown");

// 5. dates
ok(heldSub(one(V("f1", { date: "20260231" }))) === "date_out_of_period", "no real date (31-Feb): held");
r = one(V("f2", { date: "20250331" }), F({ booksFrom: "20250401" }));
ok(heldSub(r) === "before_books" && postReason(r.results[0]).sub === "before_books", "before the books begin: held (Refused, before books)");
r = one(V("f3", { date: "20261015" }), F({ locks: [{ from: "20261001", to: "20261031" }] }));
ok(heldSub(r) === "closed_period" && postReason(r.results[0]).sub === "closed_period", "in a closed period: held");

// a payroll voucher as FinCom builds it (PaySlip view: the employees at the voucher's top, the payable one ledger line)
const slip = (id, o = {}) => ({ id, xml: '<VOUCHER VCHTYPE="Payroll" ACTION="Create" OBJVIEW="PaySlip Voucher View">\n<DATE>20261130</DATE>\n<VOUCHERTYPENAME>Payroll</VOUCHERTYPENAME>\n<CATEGORYENTRY.LIST>\n<CATEGORY>Primary Cost Category</CATEGORY>\n' +
  "<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>Sample Person A</EMPLOYEENAME>\n<AMOUNT>-" + (o.emp || "540.25") + "</AMOUNT>\n<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Basic Pay</PAYHEADNAME>\n<AMOUNT>-600.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>PF</PAYHEADNAME>\n<AMOUNT>59.75</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n</EMPLOYEEENTRIES.LIST>\n</CATEGORYENTRY.LIST>\n" +
  "<ALLLEDGERENTRIES.LIST>\n<LEDGERNAME>Salary Payable</LEDGERNAME>\n<ISDEEMEDPOSITIVE>No</ISDEEMEDPOSITIVE>\n<AMOUNT>" + (o.pay || "540.25") + "</AMOUNT>\n</ALLLEDGERENTRIES.LIST>\n</VOUCHER>\n" });
ok(!one(slip("p1"), F({ employees: ["Sample Person A"], payHeads: ["Basic Pay", "PF"] })).results.length, "a payroll voucher (PaySlip view) adds up with its employees' amounts");
ok(heldSub(one(slip("p2", { pay: "540.00" }))) === "unbalanced", "  the payable a paisa off the employees: held");
ok(/pay heads of employee “Sample Person A”/.test((one(slip("p3", { emp: "541.00", pay: "541.00" })).results[0] || {}).message || ""), "  an employee's pay heads not adding up to the employee: held, said");

// 6. masters other than ledgers
const pay = V("g1", { type: "Payroll", lines: [["Salary Payable", "-50.00"], ["Basic Pay", "50.00", "<CATEGORYENTRY.LIST>\n<CATEGORY>Employees</CATEGORY>\n<EMPLOYEEENTRIES.LIST>\n<EMPLOYEENAME>Sample Person A</EMPLOYEENAME>\n<AMOUNT>50.00</AMOUNT>\n<PAYHEADALLOCATIONS.LIST>\n<PAYHEADNAME>Basic Pay</PAYHEADNAME>\n<AMOUNT>50.00</AMOUNT>\n</PAYHEADALLOCATIONS.LIST>\n</EMPLOYEEENTRIES.LIST>\n</CATEGORYENTRY.LIST>\n"]] });
r = one(pay, F({ employees: ["Sample Person B"], payHeads: ["Basic Pay"] }));
ok(heldSub(r) === "missing_employee" && /employee “Sample Person A”/.test(r.results[0].message), "an employee Tally lacks (full list): held, said (the cost centre Tally would name)");
ok(postReason(r.results[0]).main === "refused", "  read as Refused, never an Import Exception");
ok(!one(pay, F({ employees: ["Sample Person A"], payHeads: ["Basic Pay"] })).results.length, "the employee and pay head there: goes");
ok(heldSub(one(pay, F({ employees: ["Sample Person A"], payHeads: ["HRA"] }))) === "missing_pay_head", "a pay head Tally lacks: held");
r = one(pay, F({ employees: null }));
ok(!r.results.length && r.unknown.get("g1").includes("employee"), "no list of employees: not judged, said");
r = gate({ company: "ZZ", masters: [{ id: "cc", xml: '<COSTCENTRE NAME="Sample Person A" ACTION="Create">\n</COSTCENTRE>\n' }], vouchers: [pay] }, F({ employees: [], payHeads: ["Basic Pay"] }));
ok(!r.results.length, "an employee the same posting creates first: counts");
const ccv = V("g2", { lines: [["Sample Supplier", "-100.00", "<CATEGORYALLOCATIONS.LIST>\n<CATEGORY>Projects</CATEGORY>\n<COSTCENTREALLOCATIONS.LIST>\n<NAME>Site 9</NAME>\n<AMOUNT>-100.00</AMOUNT>\n</COSTCENTREALLOCATIONS.LIST>\n</CATEGORYALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] });
ok(heldSub(one(ccv, F({ costCentres: ["Site 1"], costCategories: ["Projects"] }))) === "missing_cost_centre", "a cost centre Tally lacks: held");
ok(heldSub(one(ccv, F({ costCentres: ["Site 9"], costCategories: ["Primary"] }))) === "missing_cost_category", "a cost category Tally lacks: held");
ok(heldSub(one(inv, F({ stockItems: ["Other Widget"] }))) === "missing_stock_item", "a stock item Tally lacks: held");
ok(heldSub(one(inv, F({ stockItems: ["Sample Widget"], godowns: ["Store 2"] }))) === "missing_godown", "a godown Tally lacks: held");
ok(heldSub(one(inv, F({ stockItems: ["Sample Widget"], godowns: ["Main Location"], units: ["Kgs"] }))) === "missing_unit", "a unit Tally lacks: held");
ok(!one(inv, F({ stockItems: ["Sample Widget"], godowns: ["Main Location"], units: ["Nos"] })).results.length, "item, godown and unit there: goes");

// 7. GST
ok(gstinOk("27AAPFU0939F1ZV") && !gstinOk("27AAPFU0939F1ZX") && !gstinOk("27AAPFU0939F1Z") && gstinOk("0717UNO00157UNT") === gstinOk("0717UNO00157UNT"), "the GSTIN's check digit");
r = one(V("h1", { type: "Sales", party: "Sample Customer", head: "<PARTYGSTIN>27AAPFU0939F1ZX</PARTYGSTIN>\n", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }));
ok(heldSub(r) === "gst_details" && postReason(r.results[0]).main === "refused", "an invalid GSTIN: held (Refused)");
r = one(V("h2", { type: "Sales", party: "Walk In", head: "<GSTREGISTRATIONTYPE>Regular</GSTREGISTRATIONTYPE>\n", lines: [["Walk In", "-10.00"], ["Sales Local", "10.00"]] }), F({ ledgers: L.concat([{ name: "Walk In", group: "Sundry Debtors" }]) }));
ok(heldSub(r) === "gst_details" && /regular GST registration with no GSTIN/.test(r.results[0].message), "a regular registration with no GSTIN: held");
r = one(V("h3", { type: "Sales", party: "Sample Customer", head: "<STATENAME>Tamilnadu</STATENAME>\n<PLACEOFSUPPLY>Orissa</PLACEOFSUPPLY>\n", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }));
ok(!r.results.length && /<STATENAME>Tamil Nadu<\/STATENAME>/.test(r.payload.vouchers[0].xml) && /<PLACEOFSUPPLY>Odisha<\/PLACEOFSUPPLY>/.test(r.payload.vouchers[0].xml), "a state written another way: Tally's spelling, by itself");
r = one(V("h4", { type: "Sales", party: "Sample Customer", head: "<PLACEOFSUPPLY>Atlantis</PLACEOFSUPPLY>\n", lines: [["Sample Customer", "-10.00"], ["Sales Local", "10.00"]] }));
ok(!r.results.length && /<PLACEOFSUPPLY>Maharashtra<\/PLACEOFSUPPLY>/.test(r.payload.vouchers[0].xml), "a place of supply Tally does not know: the party's GSTIN's state");
r = one(V("h5", { type: "Sales", party: "Walk In", head: "<PLACEOFSUPPLY>Atlantis</PLACEOFSUPPLY>\n", lines: [["Walk In", "-10.00"], ["Sales Local", "10.00"]] }), F({ ledgers: L.concat([{ name: "Walk In", group: "Sundry Debtors" }]) }));
ok(heldSub(r) === "gst_details", "  and with no GSTIN to take it from: held");
r = one(V("h6", { type: "Sales", party: "Sample Customer", lines: [["Sample Customer", "-118.00"], ["Sales Local", "100.00"], ["Output IGST", "18.00"]] }));
ok(!r.results.length && /<PLACEOFSUPPLY>Maharashtra<\/PLACEOFSUPPLY>/.test(r.payload.vouchers[0].xml) && r.fixed.some((x) => x.what === "PLACEOFSUPPLY"), "a GST entry with no place of supply: taken from the party's GSTIN (the ledger's)");
ok(stateName("Andhra Pradesh (New)") === "Andhra Pradesh" && stateName("Not Applicable") === "Not Applicable" && stateName("Narnia") === "", "Tally's state names");

// 8. the XML's own text
r = one(V("i1", { party: "Sample Supplier", narr: "Tom & Jerry <5 kg \u0007 TDSDesk:i1" }));
ok(!r.results.length && /Tom &amp; Jerry &lt;5 kg  TDSDesk/.test(r.payload.vouchers[0].xml) && r.fixed.some((x) => x.what === "text"), "a raw &, a stray < and a control character: fixed by itself");
ok(cleanXml("A &amp; B &#4; &#x41; &lt;") === "A &amp; B &#4; &#x41; &lt;", "  entities already there are kept");

// 9. the linked company
r = gate({ company: "ZZ", vouchers: [V("j1"), V("j2")] }, F({ linkedGuid: "guid-a", guid: "guid-b" }));
ok(r.results.length === 2 && !r.payload.vouchers.length && r.results.every((x) => x.sub === "company_not_linked"), "the company open is not the linked GUID: nothing sent");
ok(postReason(r.results[0]).sub === "held_before_send" || postReason(r.results[0]).main === "refused", "  read as Refused");

// 10. routing
const href = "https://example.test/FinComBridge-Setup-2.5.34.exe";
ok(route({ current: { id: "a", version: "2.5.34", label: "Computer A1" }, others: [] }).via === "current", "this bridge has 2.5.34: through it");
let g = route({ current: { id: "a", version: "2.5.30", label: "Computer A1" }, others: [{ id: "b", version: "2.5.34", label: "Computer B2", online: true, open: true, may: true }], href });
ok(g.via === "b" && g.label === "Computer B2", "an older bridge here, 2.5.34 on another computer of the firm with the company open: through that one");
g = route({ current: { id: "a", version: "2.5.30", label: "Computer A1" }, others: [{ id: "b", version: "2.5.34", label: "Computer B2", online: true, open: false, may: true }, { id: "c", version: "2.5.35", label: "Computer C3", online: false, open: true, may: true }, { id: "d", version: "2.5.34", label: "Computer D4", online: true, open: true, may: false }], href, why: "voucher type “Payment” is numbered by hand in Tally" });
ok(g.wait && /^Waiting: needs FinCom Bridge 2\.5\.34 on Computer A1 \(it has 2\.5\.30\)/.test(g.wait) && g.wait.includes(href) && /stays in Ready to post/.test(g.wait), "none with the company open, online and allowed: waits, says the computer, the version and the link");
ok(postReason({ message: g.wait }).main !== "exception", "  never read as an Import Exception");
ok(!route({ current: { id: "a", version: "2.5.16" }, others: [] }).via, "an older bridge alone: never sent to it");

// 11. numbering seen
const ns = numberingSeen([{ vch_type: "Payment", state: "in_tally", kind: "bank", changed_at: "2026-12-01" }, { vch_type: "Contra", state: "needs_review", sub_code: "exception_no_reason", vch_no: null, changed_at: "2026-12-14" },
  { vch_type: "Receipt", state: "in_tally", kind: "bank", changed_at: "2026-12-01" }, { vch_type: "Receipt", state: "needs_review", sub_code: "exception_no_reason", changed_at: "2026-12-14" }, { vch_type: "Sales", state: "in_tally", kind: "sales", vch_no: "S-1", changed_at: "2026-12-01" }],
  [{ vchType: "Payment", numberMethod: "Manual", at: "2026-11-01" }]);
ok(ns("payment") === "manual", "the bridge's own read wins over the register");
ok(ns("contra") === "manual" && ns("receipt") === "manual", "set aside with no word and no number: Manual (the latest word)");
ok(ns("sales") === "" && ns("journal") === "", "sent with its own number: proves nothing; never seen: not known");

// 12. batch replies
const part = (id, o) => Object.assign({ id, kind: "voucher", ok: false, sentAt: "2026-12-18T10:00:00Z", batchEnd: "500", batchN: 3, created: 1, altered: 0, exceptions: 1, errors: 0, ignored: 0, message: "Tally's reply: created 1 of 3, exceptions 1", parked: true, needsReview: true }, o);
let rs = [part("k1"), part("k2"), part("k3")];
ok(attributeBatch(rs) === 3 && rs.every((x) => !x.parked && x.batchUnsure && x.message.includes(BATCH_UNSURE)), "Tally excepted 1 of 3 and the bridge parked all 3: none kept as parked");
ok(postReason(rs[0]).sub === "partial_batch", "  read as a partial batch (FinCom looks for each in Tally), not 'set aside'");
rs = [part("m1", { ok: true, parked: undefined }), part("m2", { ok: true, parked: undefined }), part("m3")];
ok(attributeBatch(rs) === 0 && rs[2].parked === true, "the read back found the 2 Tally made: the 1 left stays parked");
rs = [part("n1", { created: 0, exceptions: 2, batchN: 2 }), part("n2", { created: 0, exceptions: 2, batchN: 2 })];
ok(attributeBatch(rs) === 0 && rs.every((x) => x.parked), "Tally excepted every entry sent: all parked, as said");
rs = [part("p1", { batchN: 1, exceptions: 1, created: 0 })];
ok(attributeBatch(rs) === 0 && rs[0].parked, "an entry alone in its request: as the bridge said");
const ing = readFileSync(new URL("../server/tally-cloud/index.ts", import.meta.url), "utf8");
ok(/attributeBatch\(results\)[\s\S]{0,400}x\.sub = postSub\(x\)/.test(ing) && /import \{ attributeBatch \} from "\.\.\/_shared\/batchattr\.js"/.test(ing), "tally-ingest attributes each posting's results before keeping them (and before their reason codes)");

// 13. the numbers read once a posting
const calls = [];
const vs = [V("q1", { type: "Sales", no: "INV-9", date: "20261101" }), V("q2", { type: "Sales", no: "INV-11", date: "20261105" }), V("q3")];
let m = await numbersTaken({ id: "cl1" }, vs, async (n, a) => { calls.push([n, a]); return [{ type: "Sales", number: "INV-9", date: "20261031", party: "Someone", tag: "" }, { type: "Sales", number: "INV-11", date: "20261001", cancelled: "Yes" }]; });
ok(calls.length === 1 && calls[0][0] === "tally_voucher_numbers_taken" && calls[0][1].p_pairs.length === 2 && m.get("sales|inv-9") && !m.get("sales|inv-11"), "one read (245) for the numbered entries only; a cancelled one does not count");
calls.length = 0;
m = await numbersTaken({ id: "cl1" }, vs, async (n, a) => { calls.push([n, a]); if (n === "tally_voucher_numbers_taken") throw { message: "PGRST202 function not found" }; return [{ type: "Sales", number: "INV-9", date: "20261101", narration: "x TDSDesk:q1" }]; });
ok(calls.length === 2 && calls[1][0] === "tally_vouchers_in" && calls[1][1].p_from === "2026-10-25" && calls[1][1].p_to === "2026-11-12" && m.partial && m.get("sales|inv-9").tag === "q1", "a cloud without 245: the entries' own dates and 7 days either side (said partial)");
m = await numbersTaken({ id: "cl1" }, [V("q4", { type: "Sales", no: "A", date: "20260401" }), V("q5", { type: "Sales", no: "B", date: "20261201" })], async (n) => { if (n === "tally_voucher_numbers_taken") throw { message: "PGRST202" }; return []; });
ok(m === null, "  more than 45 days in all: not judged (null)");
ok((await numbersTaken({ id: "cl1" }, [V("q6")], async () => { throw new Error("never"); })).size === 0, "no numbered entry: no read at all");

// 14 & 15. the wiring
const b24 = readFileSync(new URL("../src/js/24-tally-bridge.js", import.meta.url), "utf8"), b51 = readFileSync(new URL("../src/js/51-tally-queue.js", import.meta.url), "utf8"), off = readFileSync(new URL("../app/src/lib/bridgeOff.js", import.meta.url), "utf8");
ok(/FCPreSend\(payload, coP, refused\);\n\s*if \(!viaZoho && typeof FCZeroExc == "function"\) payload = await FCZeroExc\(payload, coP, refused, viaCloud\);/.test(b24), "Bridge.post: the gate right after the ledger check, for every area");
ok(/\{inRun, target: payload\.target\}/.test(b24) && /const target = \(opt && opt\.target\) \|\|/.test(b51), "the bridge chosen by the gate is the posting's target");
ok(/FCZeroExc: zeroRun/.test(off) && /import\("\.\/zeroExcGlue\.js"\)/.test(off), "the gate is its own chunk, loaded on the first posting (a stub only in the first files)");
ok(lacks().length >= 4 && lacks().some((x) => /numbering method/.test(x.fact)), "the facts FinCom lacks are listed");

// with preSend first: a missing ledger and a missing employee both before sending
const mx = ({ name, group }) => '<LEDGER NAME="' + toxml(name) + '" ACTION="Create">\n<PARENT>' + group + "</PARENT>\n</LEDGER>\n";
const p0 = { company: "ZZ", masters: [], vouchers: [V("s1", { type: "Payment", party: "New Sample Vendor Pvt Ltd", lines: [["New Sample Vendor Pvt Ltd", "-100.00"], ["Sample Bank", "100.00", "<BANKALLOCATIONS.LIST>\n<AMOUNT>100.00</AMOUNT>\n</BANKALLOCATIONS.LIST>\n"]] })] };
const ps = await preSend(p0, { ledgers: L, masterXml: mx });
r = gate(ps.payload, F());
ok(ps.created.length === 1 && !r.results.length && r.payload.masters.length === 1, "preSend creates the missing party ledger first; the gate then lets the entry go");

// the glue on the page: the facts from the page's globals, the route, the words (made-up client, bridges, computers)
{
  const { run } = await import("../app/src/lib/zeroExcGlue.js");
  const dev = (id) => ({ id });
  const rows = [{ id: "go-old", version: "2.5.30", device: dev("d1"), online: true, open: ["ZZ Co"] }, { id: "go-new", version: "2.5.34", device: dev("d2"), online: true, open: ["ZZ Co"] }];
  let toastSaid = "";
  Object.assign(globalThis, {
    Ledgers: { list: () => L }, S: { books: null }, PostReg: { by: { c1: { rows: [{ vch_type: "Payment", state: "in_tally", kind: "bank", changed_at: "2026-12-01" }] } } }, CloudJobs: { list: [] },
    pcCap: (s) => s, tallyPcLabel: (d) => "Computer " + d.id.toUpperCase(), postOwner: () => false, toast: (w) => { toastSaid = w; },
    fetch: async () => ({ ok: true, json: async () => ({ setup: { url: "https://example.test/FinComBridge-Setup-2.5.34.exe" } }) }),
    TCloud: { rpc: async () => [], companyOf: () => "ZZ Co", postThrough: () => rows[0], postTargets: () => rows, hasOpen: (r, c) => r.open.includes(c), isOwn: (r) => r.id === "go-new" } });
  const co = { id: "c1", postTo: "ZZ Co" }, refused = [];
  let p = await run({ company: "ZZ Co", masters: [], vouchers: [V("u1", { type: "Contra" }), V("u2", { type: "Payment" })] }, co, refused, true);
  ok(p.target === "go-new" && p.vouchers.length === 2 && !refused.length && /Computer D2/.test(toastSaid), "a Contra never seen numbered by Tally, this computer's bridge 2.5.30: the posting goes through 2.5.34 on Computer D2 (the poster's own), said");
  globalThis.TCloud.isOwn = () => false;
  refused.length = 0;
  p = await run({ company: "ZZ Co", masters: [], vouchers: [V("u3", { type: "Contra" }), V("u4", { type: "Payment" })] }, co, refused, true);
  ok(!p.target && p.vouchers.length === 1 && p.vouchers[0].id === "u4" && refused.length === 1 && refused[0].id === "u3" && refused[0].held && /^Waiting: needs FinCom Bridge 2\.5\.34 on Computer D1 \(it has 2\.5\.30\)/.test(refused[0].message) && /FinComBridge-Setup-2\.5\.34\.exe/.test(refused[0].message),
    "no other bridge the poster may use: the Contra waits (Ready to post) with the computer, its version and the setup link; the Payment (Tally numbers it) goes");
  ok(postReason(refused[0]).main === "waiting" && postReason(refused[0]).sub === "needs_bridge", "  read as waiting (stays in Ready to post), never a tab of problems");
  refused.length = 0;
  p = await run({ company: "ZZ Co", masters: [], vouchers: [V("u7", { type: "Contra" })] }, Object.assign({}, co, { vchMethods: { contra: "tally" } }), refused, true);
  ok(p.vouchers.length === 1 && !refused.length && !p.target, "the client's own word (Tally numbers Contra itself): goes through this computer's bridge");
  rows[0].version = "2.5.34"; refused.length = 0;
  p = await run({ company: "ZZ Co", masters: [], vouchers: [V("u5", { type: "Contra" })] }, co, refused, true);
  ok(!p.target && p.vouchers.length === 1 && !refused.length, "this computer's bridge is 2.5.34: through it, nothing held");
  refused.length = 0;
  p = await run({ company: "ZZ Co", masters: [], vouchers: [V("u6", { lines: [["Sample Supplier", "-100.00"], ["Sample Bank", "90.00"]] })] }, co, refused, true);
  ok(!p.vouchers.length && refused[0].sub === "unbalanced", "an entry that does not add up never leaves the page");
}

// 16. speed
const many = []; for (let i = 0; i < 1000; i++) many.push(V("z" + i, { type: i % 2 ? "Sales" : "Payment", no: i % 2 ? "INV-" + i : null, party: "Sample Supplier", lines: [["Sample Supplier", "-100.00", "<BILLALLOCATIONS.LIST>\n<NAME>B" + i + "</NAME>\n<BILLTYPE>New Ref</BILLTYPE>\n<AMOUNT>-100.00</AMOUNT>\n</BILLALLOCATIONS.LIST>\n"], ["Sample Bank", "100.00"]] }));
const big = new Map(); for (let i = 0; i < 20000; i++) big.set("sales|old-" + i, { date: "20261101" });
gate({ company: "ZZ", vouchers: many.slice(0, 50) }, F({ taken: big }));
let best = Infinity; for (let k = 0; k < 5; k++) { const t0 = performance.now(); gate({ company: "ZZ", vouchers: many }, F({ taken: big, employees: ["A"], costCentres: ["B"] })); best = Math.min(best, performance.now() - t0); }
ok(best < 30, "1,000 entries in " + best.toFixed(1) + " ms (< 30 ms), no Tally request");
ok(readVoucher(many[1].xml).no === "INV-1", "readVoucher reads the number");

console.log(fails ? "\n" + fails + " FAILED" : "\nall passed"); process.exit(fails ? 1 : 0);
