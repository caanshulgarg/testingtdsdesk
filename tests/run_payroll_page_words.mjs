// node tests/run_payroll_page_words.mjs - what the Payroll page SHOWS for a month already in Tally (Tally Payroll) whose
// salary kept changed since (the review of next-payroll-posts, items 1 and 2), made-up employees only: the page's own
// component (app/src/screens/payroll/PostedSay.jsx), bundled with esbuild and rendered with react-dom/server
//   - the same people, one amount changed: the difference said on its own line, never hidden behind "none left"
//   - one person replaced by another: the newcomer said as not in Tally, the one gone said as in Tally only
//   - nothing changed: the one account line, no difference line
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
const HERE = path.dirname(fileURLToPath(import.meta.url)), APP = path.join(HERE, "..", "app");
const req = createRequire(path.join(APP, "package.json"));
const esbuild = req("esbuild");
let fails = 0, n = 0;
const ok = (c, w) => { n++; console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };

const dir = fs.mkdtempSync(path.join(os.tmpdir(), "pr-words-")), out = path.join(dir, "say.cjs");
const entry = path.join(dir, "entry.jsx");
fs.writeFileSync(entry, 'import { renderToStaticMarkup } from "react-dom/server"; import PostedSay from ' + JSON.stringify(path.join(APP, "src/screens/payroll/PostedSay.jsx")) + ';\nexport const html = (p) => renderToStaticMarkup(<PostedSay {...p} />);\n');
await esbuild.build({ entryPoints: [entry], bundle: true, format: "cjs", platform: "node", jsx: "automatic", outfile: out, nodePaths: [path.join(APP, "node_modules")], logLevel: "error" });
const { html } = req(out);
const text = (h) => h.replace(/<[^>]+>/g, "\n").split("\n").map((x) => x.trim()).filter(Boolean);
const emp = (name, net) => ({ name, amount: -net, heads: [{ head: "Gross Pay", earn: true, amount: -net }] });
const part = (es) => ({ ok: true, state: "posted", created: 1, part: 1, parts: 1, employees: es.length, employeesIn: es });
const vch = (es) => [{ id: "p1", employees: es }];

console.log("1. the same headcount, an amount changed");
{
  const h = html({ total: 2, past: [part([emp("Made Up A", 100), emp("Made Up B", 200)])], now: vch([emp("Made Up A", 100), emp("Made Up B", 250)]), label: "Oct 2026" }), t = text(h);
  ok(t.some((x) => /Made Up B’s net is ₹200 in Tally, ₹250 on the sheet now/.test(x)) && /data-not-in-tally/.test(h), "B's new net is said on its own line: " + t.join(" / "));
  ok(!t.some((x) => /none left/.test(x)), "never \"none left\" while the sheet and Tally differ");
}
console.log("2. one replaced by another");
{
  const h = html({ total: 2, past: [part([emp("Made Up A", 100), emp("Made Up B", 200)])], now: vch([emp("Made Up A", 100), emp("Made Up C", 300)]), label: "Oct 2026" }), t = text(h);
  ok(t.some((x) => /Not in Tally for Oct 2026: Made Up C/.test(x)), "C, on the sheet now, said as not in Tally: " + t.join(" / "));
  ok(t.some((x) => /In Tally for Oct 2026 but no longer on the sheet: Made Up B/.test(x)) && /data-gone-from-sheet/.test(h), "B, in Tally only, said");
  const h3 = html({ total: 2, past: [part([emp("Made Up A", 100), emp("Made Up B", 200), emp("Made Up D", 50)])], now: vch([emp("Made Up A", 100), emp("Made Up B", 200)]), label: "Oct 2026" }), t3 = text(h3);
  ok(t3.some((x) => /no longer on the sheet: Made Up D/.test(x)) && !t3.some((x) => /3 posted to Tally; none left/.test(x)), "removed from the sheet: said, never \"2 employees: 3 posted\": " + t3.join(" / "));
}
console.log("3. nothing changed");
{
  const h = html({ total: 2, past: [part([emp("Made Up A", 100), emp("Made Up B", 200)])], now: vch([emp("Made Up A", 100), emp("Made Up B", 200)]), label: "Oct 2026" }), t = text(h);
  ok(t.length === 1 && t[0] === "2 employees: 2 posted to Tally; none left." && !/data-not-in-tally|data-gone-from-sheet/.test(h), "one line: " + t.join(" / "));
}
fs.rmSync(dir, { recursive: true, force: true });
console.log(fails ? fails + " of " + n + " FAILED" : "all " + n + " passed");
process.exit(fails ? 1 : 0);
