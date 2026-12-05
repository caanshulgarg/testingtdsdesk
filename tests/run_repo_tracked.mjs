// next-fix-block2s (review of 9cdb9ce10, low 6): a checkout's app/node_modules (a folder, or a link to another
// checkout's) is never tracked: `npm ci` in a checkout that has the link's target would wipe the shared folder
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
let fails = 0;
const ok = (c, w) => { console.log((c ? "  ok   " : "  FAIL ") + w); if (!c) fails++; };
const git = (...a) => { try { return execFileSync("git", a, { cwd: ROOT, encoding: "utf8" }).trim(); } catch (e) { return "\u0000" + String(e.status); } };
const tracked = git("ls-files", "--", "app/node_modules");
ok(tracked === "", "app/node_modules is not tracked (" + JSON.stringify(tracked.slice(0, 80)) + ")");
const ign = git("check-ignore", "--no-index", "-q", "app/node_modules");
ok(ign === "", "app/node_modules is ignored, a link as well as a folder (" + JSON.stringify(ign) + ")");
console.log(fails ? "\nFAILED: " + fails : "\nall passed");
process.exit(fails ? 1 : 0);
