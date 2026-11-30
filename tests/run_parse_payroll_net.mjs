// node run_parse_payroll_net.mjs - bridge 2.5.22 (the owner's approval of 30-Nov-2026: "Yes, it should keep net amount"):
// FinCom's reader (server/tally-cloud/parse.js, unchanged) reads a pay slip as bridge 2.5.22 keeps it (made-up entries,
// bridge-go/testdata/paynet2522/*-stripped.xml, written by the Go test TestPayNet2522StrippedGolden):
//   1. a pay slip whose payable Tally keeps as the party only: its lines total zero (2.5.21's body, the pay heads alone,
//      did not: "its lines do not add up to zero");
//   2. a pay slip with Tally's own payable line: the same lines as before, once;
//   3. the employees' nets kept beside are not read as lines or cost centres (each employee's amount per pay head stays
//      the pay heads' cost centres, as before).
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parseDay } from "../server/tally-cloud/parse.js";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TD = path.join(HERE, "..", "bridge-go", "testdata", "paynet2522");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
const r2 = (x) => Math.round(x * 100) / 100;
const text = (n) => fs.readFileSync(path.join(TD, n + "-stripped.xml"), "utf8");
const sum = (p) => r2(p.lines.reduce((t, l) => t + l[2], 0));

for (const n of ["party-only", "payable-line"]) {
  const p = parseDay(text(n)), v = p.vouchers[0];
  ok(p.vouchers.length === 1 && v, n + ": one entry read");
  ok(sum(p) === 0, n + ": its lines total zero: " + sum(p));
  ok(!(v.checks || []).some((c) => /do not add up to zero/.test(c)), n + ": no balance check said: " + J(v.checks));
  ok(p.lines.length === 6 && p.lines.filter((l) => l[1] === "Staff Salary Payable").length === 1 && p.lines.find((l) => l[1] === "Staff Salary Payable")[2] === 53201.08,
    n + ": the pay heads and the payable once: " + J(p.lines.map((l) => [l[1], l[2]])));
  ok((v.costs || []).every((c) => c.ledger !== "Staff Salary Payable") && (v.costs || []).length === 8, n + ": the cost centres are the pay heads' only (" + (v.costs || []).length + ")");
  ok((v.costs || []).some((c) => c.ledger === "Basic Pay" && c.centre === "D'Souza & Sons <Contract> \"R\"" && c.amt === -15000.33), n + ": a name with special characters read as Tally gives it");
}
// 2.5.21's body of the party-only slip (the nets and the party's line out): what FinCom held as not adding up
const old = text("party-only").replace(/<ALLLEDGERENTRIES\.LIST><LEDGERNAME>Staff Salary Payable<\/LEDGERNAME>.*?<\/ALLLEDGERENTRIES\.LIST>/, "").replace(/<CATEGORYENTRY\.LIST>.*?<\/CATEGORYENTRY\.LIST>/, "");
const po = parseDay(old);
ok(sum(po) === -53201.08 && po.vouchers[0].checks.some((c) => /do not add up to zero/.test(c)), "2.5.21's body did not total zero: " + sum(po));

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
