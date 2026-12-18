// node run_sales_number_taken.mjs - an invoice whose number Tally already has on another entry of the same voucher type is
// never sent (src/js/26-sales-invoice.js salesNumberTaken, next-no-exceptions): held in review, said plainly; a number of a
// different type (a credit note) or one Tally does not have goes. Made-up invoices; the function run as the page has it.
import { readFileSync } from "node:fs";
import vm from "node:vm";
let fails = 0; const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const src = readFileSync(new URL("../src/js/26-sales-invoice.js", import.meta.url), "utf8");
const fn = src.slice(src.indexOf("function salesNumberTaken("), src.indexOf("// next-fix-sales-upload (item 4)"));
const sl = { copySeen: [{ number: "INV/26-27/0439", date: "20261101", party: "Sample Directorate", type: "Sales UP" }, { number: "CN-7", date: "20261101", party: "X", type: "Credit Note" }] };
const ctx = { SL: () => sl, normInvNo: (s) => String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""), salesVt: (x) => x.type, fmtDate: (d) => d.split("-").reverse().join("-"), mapInvoice: () => {} };
vm.createContext(ctx); vm.runInContext(fn + "; this.salesNumberTaken = salesNumberTaken;", ctx);
const inv = (id, number, type) => ({ id, status: "ready", x: { number, type } });
const list = [inv("a", "INV/26-27/0439", "Sales UP"), inv("b", "INV/26-27/0500", "Sales UP"), inv("c", "CN-7", "Sales UP"), inv("d", "inv 26-27 0439", "Sales UP")];
const n = ctx.salesNumberTaken(list);
ok(n === 2 && list[0].status === "review" && list[3].status === "review", "the number Tally has on another invoice (any spelling): held (" + n + ")");
ok(/^Not sent: Tally already has Sales UP no\. INV\/26-27\/0439 for Sample Directorate dated 01-11-2026, a different entry\./.test(list[0].postError), "said plainly: " + list[0].postError);
ok(list[1].status === "ready" && list[2].status === "ready", "a new number, and a number Tally has only on another voucher type: sent");
sl.copySeen = []; const l2 = [inv("e", "INV/26-27/0439", "Sales UP")]; ok(ctx.salesNumberTaken(l2) === 0 && l2[0].status === "ready", "no copy read: nothing held (as before)");
console.log(fails ? "\n" + fails + " FAILED" : "\nall passed"); process.exit(fails ? 1 : 0);
