// node tests/run_hidden_names.mjs - bridge 2.5.27 (next-fix-exact-names): a master's name in Tally with a hidden
// character (a line break pasted from Excel at its end, a tab, extra spaces, a no-break space). Made-up names only.
//   1. the warning's words (app/src/lib/hiddenNames.js): the owner's sentence word for word; each kind's Alter menu;
//      Tally's own reserved-name marker alone is no warning; a plain name none
//   2. the Payroll page's list (payrollPost.js hiddenNamesOf): from the posting bridge (this computer's status, or the
//      cloud's heartbeat copy), this client's Tally company only, payroll kinds only; nothing said: none
//   3. the JavaScript twin of the bridge's check (tallyPayroll.js validatePayrollXml): a name as Tally holds it
//      (&#13;&#10;, &#9;, &#4;) taken in a name, refused in the narration and as a raw control character
import fs from "node:fs";
import * as HN from "../app/src/lib/hiddenNames.js";
import * as TPost from "../app/src/lib/payrollPost.js";
import * as TP from "../app/src/lib/tallyPayroll.js";

let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

console.log("1. the warning's words");
ok(HN.hiddenNameWords("employee", "Made Up Singh", "Made Up Singh\r\n") ===
  "In Tally, “Made Up Singh” has a hidden line break at the end of its name. FinCom posts it exactly as Tally has it; to tidy it, retype the name in Tally (Alter › Employee).",
  "a line break at the end: the owner's sentence");
ok(/has a hidden tab inside its name\. .*\(Alter › Pay Head\)\.$/.test(HN.hiddenNameWords("payHead", "Basic Made Up", "Basic\tMade Up")), "a tab inside a pay head's name");
ok(/has two spaces together in its name\..*\(Alter › Ledger\)/.test(HN.hiddenNameWords("ledger", "Made Up Payable", "Made Up  Payable")), "two spaces in a ledger's name");
ok(/has a space at the end of its name and a no-break space in its name\./.test(HN.hiddenNameWords("costCategory", "Made Up Cat", "Made Up Cat ")), "a space at the end and a no-break space, both said");
ok(/a hidden line break at the start of its name/.test(HN.hiddenNameWords("employee", "Made Up Two", "\nMade Up Two")), "a line break at the start");
ok(HN.hiddenNameWords("costCategory", "Primary Cost Category", "\u0004 Primary Cost Category") === "", "Tally's reserved-name marker alone: no warning");
ok(/line break at the end/.test(HN.hiddenNameWords("costCategory", "Primary Cost Category", "\u0004 Primary Cost Category\r\n")), "a reserved name with a line break too: warned");
ok(HN.hiddenNameWords("employee", "Made Up Three", "Made Up Three") === "", "a plain name: no warning");
ok(HN.hiddenWhat("").length === 0 && HN.hiddenWhat(null).length === 0, "nothing: nothing");

console.log("2. the Payroll page's list");
const beat = [["ZZ Made Up Co", "employee", "Made Up Singh", "Made Up Singh\r\n"], ["ZZ Made Up Co", "payHead", "Basic Made Up", "Basic Made Up\t"],
  ["ZZ Made Up Co", "group", "Made Up Group", "Made Up Group "], ["ZZ Other Co", "employee", "Made Up Other", "Made Up Other\r\n"],
  ["ZZ Made Up Co", "costCategory", "Primary Cost Category", "\u0004 Primary Cost Category"], ["bad"], null];
const co = { id: "c1", name: "Made Up Client", tallyName: "ZZ Made Up Co" };
const local = { Bridge: { st: { version: "2.5.27", state: "ok", hiddenNames: beat }, cfg: () => ({}) } };
const h = TPost.hiddenNamesOf(co, local);
ok(h.length === 2 && h[0].kind === "employee" && h[0].name === "Made Up Singh" && /line break at the end/.test(h[0].words) && h[1].kind === "payHead",
  "this computer's bridge: the company's employee and pay head (no group, no other company, no reserved marker): " + h.map((x) => x.kind + ":" + x.name).join(", "));
const viaCloud = { TCloud: { on: () => true, has: () => true, postThrough: () => ({ version: "2.5.27", id: "go-abc123", hiddenNames: beat }) } };
ok(TPost.hiddenNamesOf(co, viaCloud).length === 2, "the cloud's copy of the posting bridge's heartbeat: the same two");
ok(TPost.hiddenNamesOf(co, { Bridge: { st: { version: "2.5.26", state: "ok" }, cfg: () => ({}) } }).length === 0, "an older bridge that says nothing: no warning");
ok(TPost.hiddenNamesOf({ id: "c2", name: "Another" }, local).length === 0, "another client's company: none");
ok(HN.hiddenNamesFor(beat, "zz made up co", null).length === 3, "every kind when not limited (case of the company folded)");
const page = fs.readFileSync(new URL("../app/src/screens/payroll/Payroll.jsx", import.meta.url), "utf8");
ok(/hidden = TPost\.hiddenNamesOf\(co\)/.test(page) && /data-hidden-names=\{hidden\.length\}/.test(page) && !/hidden\.length > 0 && <div className="pr-need"/.test(page),
  "the Payroll page lists them as a warning (pr-warn), never as a need that holds the post");

console.log("3. the bridge's check in JavaScript");
const x = fs.readFileSync(new URL("./fixtures/payroll_voucher.xml", import.meta.url), "utf8");
ok(TP.validatePayrollXml(x).length === 0, "the fixture as it is");
const exact = x.replace("<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>Rohan Madeup&#13;&#10;</EMPLOYEENAME>")
  .replace("<PARTYLEDGERNAME>Salary Payable</PARTYLEDGERNAME>", "<PARTYLEDGERNAME>Salary&#9;Payable</PARTYLEDGERNAME>")
  .replace("<LEDGERNAME>Salary Payable</LEDGERNAME>", "<LEDGERNAME>Salary&#9;Payable</LEDGERNAME>")   // 2.5.30: the party line names it as the party
  .replace("<CATEGORY>Primary Cost Category</CATEGORY>", "<CATEGORY>&#4; Primary Cost Category&#160;</CATEGORY>");
ok(exact !== x && TP.validatePayrollXml(exact).length === 0, "names as Tally holds them (&#13;&#10;, &#9;, &#4;, &#160;): taken " + (TP.validatePayrollXml(exact)[0] || ""));
ok(TP.validatePayrollXml(x.replace("(3 employees)", "(3&#13;&#10;employees)")).length === 1, "a line break in the narration: refused");
ok(TP.validatePayrollXml(x.replace("<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>Rohan Madeup\r\n</EMPLOYEENAME>")).length === 1, "a raw line break in a name: refused");
ok(TP.validatePayrollXml(x.replace("<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>Rohan\u00a0Madeup</EMPLOYEENAME>")).length === 1, "a no-break space typed into a name (not as Tally's reference): refused, as before");
ok(TP.validatePayrollXml(x.replace("<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>Rohan Madeup&#7;</EMPLOYEENAME>")).length === 1, "another control character in a name: refused");
ok(TP.validatePayrollXml(x.replace("<EMPLOYEENAME>Rohan Madeup</EMPLOYEENAME>", "<EMPLOYEENAME>&#13;&#10;</EMPLOYEENAME>")).length === 1, "a name of a line break only: refused");

console.log(fails ? "\n" + fails + " of " + n + " FAILED" : "\nall " + n + " passed");
process.exit(fails ? 1 : 0);
