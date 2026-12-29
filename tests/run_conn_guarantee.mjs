// node tests/run_conn_guarantee.mjs - the owner's Tally connection checklist, the cloud's and the page's half
// (docs/TALLY-ACCEPTANCE.md; the bridge's half is bridge-go/connaccept_test.go). No network, no browser, no Tally.
//   R1  a company opened or closed in a Tally that stays open is broadcast to the pages at once (beatSaid changes)
//   R2  a page shown again after its tab was hidden (reads paused) never judges a live bridge "offline" from the old read
//   R4  the posting line: "keep Tally and <company> open" while it goes; after it stopped part-way, how many are left,
//       that they go by themselves when the company is open again, the unanswered one looked for first (never twice)
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = process.env.CONN_ROOT || path.join(here, "..");
let bad = 0;
const ok = (c, m) => { if (c) console.log("PASS " + m); else { bad++; console.log("FAIL " + m); } };

// R1
const { beatSaid } = await import(pathToFileURL(path.join(ROOT, "server/tally-cloud/beatwrite.js")).href);
const beat = (open, cos) => ({ tallyState: "open", open, companies: cos });
ok(beatSaid(beat(["A Co"], [{ name: "A Co", open: true }, { name: "B Co", open: false }]), null) !== beatSaid(beat(["A Co", "B Co"], [{ name: "A Co", open: true }, { name: "B Co", open: true }]), null),
  "R1: a second company opened in an open Tally is broadcast at once");
ok(beatSaid(beat(["A Co"], [{ name: "A Co", open: true }]), null) !== beatSaid(beat([], [{ name: "A Co", open: false }]), null),
  "R1: a company closed in an open Tally is broadcast at once");
ok(beatSaid(beat(["B Co", "A Co"], [{ name: "A Co", open: true }]), null) === beatSaid(beat(["A Co", "B Co"], [{ name: "A Co", open: true }]), null),
  "R1: the same companies in another order broadcast nothing");

// R2: TStale.clock from src/js/49-tally-cloud.js, as the page runs it
const src = fs.readFileSync(path.join(ROOT, "src/js/49-tally-cloud.js"), "utf8");
const a = src.indexOf("const TStale = {"), b = src.indexOf("\n};", a);
let now = 1e12;
const ctx = { Date: { now: () => now }, setTimeout: () => 0, clearTimeout: () => {}, tallyHm: () => "", pollOk: () => true };
vm.createContext(ctx);
vm.runInContext(src.slice(a, b + 3) + "\nthis.TStale = TStale;", ctx);
const T = ctx.TStale;
T.ok("light");
const readAt = now;
now += 20000;
ok(T.clock(now) === now, "R2: while the computers are read every 30 s, the state is judged now");
now += 10 * 60000; // the tab hidden for 10 minutes: no read
ok(T.clock(now) === readAt, "R2: a page shown again judges by its last read until the next one (no false offline)");
T.ok("light");
ok(T.clock(now) === now, "R2: the next read judges now again (a bridge really gone turns red)");

// R4
const { postingNotices } = await import(pathToFileURL(path.join(ROOT, "app/src/lib/postingNotice.js")).href);
const items = Array.from({ length: 96 }, () => ({ state: "posted" })).concat([{ state: "unknown" }, { state: "waiting" }, { state: "waiting" }, { state: "waiting" }]);
const t = Date.now();
const stopped = postingNotices([{ id: "j1", company: "LEADS TEST PVT LTD", n: 100, done: 97, status: "done", checking: true, items, taken_by: "go-1", updated_at: new Date(t).toISOString() }], { bridge: "go-1", user: "" }, t);
ok(stopped.length === 1 && stopped[0].kind === "stopped" && /stopped at 96 of 100/.test(stopped[0].text) && /The 3 entries left go to Tally by themselves once LEADS TEST PVT LTD is open again/.test(stopped[0].text) && /1 entry sent without Tally's answer is looked for in Tally first, never sent twice/.test(stopped[0].text),
  "R4: a posting stopped at 96 of 100 says the 3 left go by themselves and the 1 unanswered is looked for first: " + (stopped[0] || {}).text);
const going = postingNotices([{ id: "j2", company: "LEADS TEST PVT LTD", n: 100, done: 40, status: "running", items: items.slice(0, 40).concat([{ state: "sending" }]), taken_by: "go-1" }], { bridge: "go-1", user: "" }, t);
ok(going.length === 1 && going[0].kind === "going" && /Keep Tally and LEADS TEST PVT LTD open until it finishes/.test(going[0].text), "R4: a posting going says keep Tally and the company open: " + (going[0] || {}).text);
ok(postingNotices([{ id: "j3", company: "X", n: 5, status: "running", items: [], taken_by: "go-2", created_by: "u2" }], { bridge: "go-1", user: "u1" }, t).length === 0,
  "R4: another person's posting is not shown on this person's screen");
ok(postingNotices([{ id: "j4", company: "X", n: 5, status: "running", items: [], taken_by: "go-2", created_by: "u1" }], { bridge: "", user: "u1" }, t).length === 1,
  "R4: the person who queued it sees it too");
ok(postingNotices([{ id: "j6", company: "X", n: 5, status: "done", checking: true, stop_reason: "unlinked", message: "Stopped: X was unlinked", items: [{ state: "posted" }, { state: "waiting" }], taken_by: "go-1", updated_at: new Date(t).toISOString() }], { bridge: "go-1" }, t).length === 0,
  "R4: a posting FinCom itself stopped (unlinked) never says the rest goes by itself");
ok(postingNotices([{ id: "j7", company: "X", n: 5, status: "done", items: [{ state: "posted" }, { state: "waiting" }], taken_by: "go-1", updated_at: new Date(t).toISOString() }], { bridge: "go-1" }, t).length === 0,
  "R4: a posting settled (not held for checking) says nothing");
ok(postingNotices([{ id: "j5", company: "X", n: 5, status: "done", items: Array.from({ length: 5 }, () => ({ state: "posted" })), taken_by: "go-1" }], { bridge: "go-1" }, t).length === 0,
  "R4: a posting finished whole shows nothing");
if (bad) { console.log(bad + " failed"); process.exit(1); }
console.log("all passed");
