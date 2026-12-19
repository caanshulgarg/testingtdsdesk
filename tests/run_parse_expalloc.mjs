// node run_parse_expalloc.mjs - bridge 2.5.36 (the owner's decision of 19-Dec-2026: "Approved, read expense allocation lines
// too"): FinCom's reader (server/tally-cloud/parse.js, unchanged) reads a sale whose lines Tally keeps under its items'
// expense allocations as bridge 2.5.36 keeps it (made-up entries, bridge-go/testdata/expalloc2536/*-stripped.xml, written by
// the Go test TestExpAlloc2536StrippedGolden):
//   1. its lines total zero, each expense ledger once (its total over the items), the sales ledger per item as before;
//   2. no check says the lines do not add up, and the items' taxable value is their own (GST unchanged);
//   3. 2.5.35's body (the allocation lines out) is what did not add up.
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { parseDay } from "../server/tally-cloud/parse.js";
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TD = path.join(HERE, "..", "bridge-go", "testdata", "expalloc2536");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const J = (x) => JSON.stringify(x);
const r2 = (x) => Math.round(x * 100) / 100;
const text = (n) => fs.readFileSync(path.join(TD, n + "-stripped.xml"), "utf8");
const sum = (p) => r2(p.lines.reduce((t, l) => t + l[2], 0));
const of = (p, n) => r2(p.lines.filter((l) => l[1] === n).reduce((t, l) => t + l[2], 0));

for (const [n, want] of [["sale-alloc", {"ZZ Freight Outward": 500, "ZZ Packing": 300, "ZZ Trading Co": -11340}], ["sale-repeat", {"ZZ Freight Outward": 500, "ZZ Trading Co": -11025}]]) {
  const p = parseDay(text(n)), v = p.vouchers[0];
  ok(p.vouchers.length === 1 && v, n + ": one entry read");
  ok(sum(p) === 0, n + ": its lines total zero: " + sum(p));
  ok(!(v.checks || []).some((c) => /add up|do not agree|taxable|does not match|not checked/i.test(c)), n + ": no check said: " + J(v.checks));
  for (const [led, a] of Object.entries(want)) ok(of(p, led) === a && p.lines.filter((l) => l[1] === led).length === 1, n + ": " + led + " once, " + a + ": " + of(p, led));
  ok(of(p, "ZZ Sales 5%") === 10000 && p.lines.filter((l) => l[1] === "ZZ Sales 5%").length === 2, n + ": the sales ledger per item as before");
  const g = n === "sale-repeat" ? 262.5 : 270; ok(of(p, "ZZ Output CGST 2.5%") === g && of(p, "ZZ Output SGST 2.5%") === g, n + ": GST lines as Tally gives them");
}
const old = text("sale-alloc").replace(/<ALLLEDGERENTRIES\.LIST><LEDGERNAME>ZZ (Freight Outward|Packing)<\/LEDGERNAME>.*?<\/ALLLEDGERENTRIES\.LIST>/g, "");
const po = parseDay(old);
ok(sum(po) === -800, "2.5.35's body without the allocation lines did not total zero: " + sum(po));

console.log(fails ? fails + " failed" : "all passed");
process.exit(fails ? 1 : 0);
