// node tests/run_payroll_vchno.mjs - bridge 2.5.31: app/src/lib/tallyPayroll.js validatePayrollXml in step with the bridge's
// payrollVoucherShape: an optional VOUCHERNUMBER right after PARTYLEDGERNAME (where Tally's own export puts it), plain
// text of 1 to 50 letters; anywhere else, empty, too long or with a line break: refused. Made-up fixture only.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const { validatePayrollXml } = await import(pathToFileURL(path.join(HERE, "..", "app", "src", "lib", "tallyPayroll.js")).href);
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const x = fs.readFileSync(path.join(HERE, "fixtures", "payroll_voucher.xml"), "utf8");
const at = (no) => x.replace("</PARTYLEDGERNAME>\n", "</PARTYLEDGERNAME>\n<VOUCHERNUMBER>" + no + "</VOUCHERNUMBER>\n");
const okOf = (v) => { const r = validatePayrollXml(v); return Array.isArray(r) ? r.length === 0 : !!(r && r.ok !== false && !r.error); };
const why = (v) => JSON.stringify(validatePayrollXml(v));
ok(okOf(x), "the fixture without a number (" + why(x) + ")");
for (const no of ["1", "PAY/0100", "SAL &amp; WAGES-12", "9".repeat(50)]) ok(okOf(at(no)), "taken: " + no + " (" + why(at(no)) + ")");
for (const [w, v] of [["empty", at("")], ["51 letters", at("9".repeat(51))], ["a line break", at("1\n2")], ["markup", at("<B>1</B>")],
  ["after the type", x.replace("</VOUCHERTYPENAME>\n", "</VOUCHERTYPENAME>\n<VOUCHERNUMBER>1</VOUCHERNUMBER>\n")],
  ["twice", at("1").replace("<VOUCHERNUMBER>1</VOUCHERNUMBER>\n", "<VOUCHERNUMBER>1</VOUCHERNUMBER>\n<VOUCHERNUMBER>2</VOUCHERNUMBER>\n")]]) ok(!okOf(v), "refused: " + w);
console.log(fails ? "\nFAILED: " + fails : "\nPASSED");
process.exit(fails ? 1 : 0);
