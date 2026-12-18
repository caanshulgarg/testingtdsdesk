// node run_sales_number_taken.mjs - an invoice whose number Tally already has on another entry of the same voucher type is
// held before sending (src/js/26-sales-invoice.js salesNumberTaken, next-no-exceptions; the review of d022969f8): only by
// this run's read of the copy; never an entry a person said is not this invoice's; the numbers compared whole (zeros and
// separators kept, case aside); the words "held so it isn't set aside — renumber, or press Send anyway"; Send anyway
// (dupNoOk) lets it go. Made-up invoices; the function run as the page has it.
import { readFileSync } from "node:fs";
import vm from "node:vm";
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const src = readFileSync(new URL("../src/js/26-sales-invoice.js", import.meta.url), "utf8");
const fn = src.slice(src.indexOf("function salesNumberTaken("), src.indexOf("// next-fix-sales-upload (item 4)"));
const sl = { copySeen: [{ number: "INV/26-27/0439", date: "20261101", party: "Sample Directorate", type: "Sales UP", guid: "g-439" }, { number: "CN-7", date: "20261101", party: "X", type: "Credit Note" }], cfg: {} };
const ctx = { SL: () => sl, normInvNo: (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), salesVt: (x) => x.type, fmtDate: (d) => d.split("-").reverse().join("-"), mapInvoice: () => {},
  salesNotOf: (v) => v.notTally || [], salesTallyKey: (x) => String(x.guid || [x.date, x.type, x.number].join("|")) };
vm.createContext(ctx); vm.runInContext(fn + "; this.salesNumberTaken = salesNumberTaken;", ctx);
const inv = (id, number, type, o = {}) => Object.assign({ id, status: "ready", x: { number, type } }, o);
const list = [inv("a", "INV/26-27/0439", "Sales UP"), inv("b", "INV/26-27/0500", "Sales UP"), inv("c", "CN-7", "Sales UP"), inv("d", "INV/26-27/439", "Sales UP"), inv("e", "inv/26-27/0439", "Sales UP")];
const n = ctx.salesNumberTaken(list);
ok(n === 2 && list[0].status === "review" && list[4].status === "review", "the same number (letter case aside): held (" + n + ")");
ok(list[3].status === "ready", "INV/26-27/439 is not INV/26-27/0439 (the zero kept): sent");
ok(list[0].postError === "Not sent: Tally already has an entry numbered INV/26-27/0439 (Sales UP, Sample Directorate, 01-11-2026); FinCom held this one so it isn't set aside \u2014 renumber, or press Send anyway.", "said plainly: " + list[0].postError);
ok(list[1].status === "ready" && list[2].status === "ready", "a new number, and a number Tally has only on another voucher type: sent");
const l2 = [inv("f", "INV/26-27/0439", "Sales UP", { notTally: ["g-439"] }), inv("g", "INV/26-27/0439", "Sales UP", { dupNoOk: "INV/26-27/0439" })];
ok(ctx.salesNumberTaken(l2) === 0 && l2.every((v) => v.status === "ready"), "Not this Tally entry (salesNotOf), and Send anyway: not held");
sl.copySeen = null; const l3 = [inv("h", "INV/26-27/0439", "Sales UP")]; ok(ctx.salesNumberTaken(l3) === 0 && l3[0].status === "ready", "no read of the copy in this run: nothing held");
const caller = src.slice(src.indexOf("const salesCheckSafe"), src.indexOf("function salesNumberTaken("));
ok(/SL\(\)\.copySeen = null;\s*\/\/[^\n]*\n\s*try \{ yield salesCheckTally/.test(caller) && /catch \(e\)\{ SL\(\)\.copySeen = null;/.test(caller), "the copy's read is forgotten before each run's check, and when the check fails");
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed"); process.exit(fails ? 1 : 0);
